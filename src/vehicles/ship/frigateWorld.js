import { Frigate } from './frigateSim.js';
import { Crew } from '../../ai/crews/crew.js';
import { crewFromGroup } from '../../ai/crews/crewGroups.js';
import { KEEL_Y, KEEL_DEPTH, stemX, sternX, railY, halfBreadth } from './frigateLayout.js';
import { seaWaves } from '../../sim/waveSpray.js';
import { hullSprayBoat, pushSpray } from '../../sim/hullSpray.js';
import { launchVoxel } from '../../sim/vessels.js';
import { penetrator, PEN_OPEN, PEN_STOP } from '../../sim/tankGun.js';
import { MATERIALS, MAT } from '../../sim/materials.js';
import { stepChunkFire } from '../../physics/chunkFire.js';
import { emitSound } from '../../ai/perception.js';
import { deckBoxes } from './frigateDecks.js';
import { Pilot } from '../../ai/commanders/sailingMaster.js';
import { shipToWorld, worldToShip, pointVelocity, makeHullBody } from '../../physics/floating/hullDynamics.js';
import { hullStruck } from './damage.js';
import { stepBattle, shotThroughRigs } from '../../ai/commanders/battle.js';
import { stepFlungOn } from '../../sim/flung.js';
import './aboard.js'; // (her men's falls on her decks registered with sim/flung.js)
import './register.js'; // (her world step, the shipyards' and the kraken's prey registered with the engine)
import { swellFn } from '../../sim/swells.js';
import { wadFire, stepShipFire } from './fire.js';
import { stepShipParts, arrowAboard, blastAboard } from './parts.js';
import { rateCrew, shipPosts } from '../../ai/crewSkills.js';
import { stepLinks, stepCollisions, stepBoarding, placeFighters, endBoarding, stepAbandon, stepGrounding } from '../../ai/commanders/naval.js';
import { captainOrder } from '../../ai/commanders/battle.js';
import { friends } from '../../ai/nations.js';
import { landMap } from '../../files/landMaps.js';
import { simRandom } from '../../sim/rng.js';
import { windHeading, gustAt } from '../../sim/wind.js';
import { shotThroughSails, sailNetTier } from './sails.js';

/**
 * The frigate in the simulation's world (src/vehicles/ship/frigateSim.js): every 'frigate' prop
 * (library/models/frigate.json) gets a ship, stepped with the world's weather (its wind, its sea's waves:
 * sim/waveSpray.js seaWaves), the sea bed under her (the voxels), the camera's distance (w.eye:
 * cloth sails near it). On w.frigates: [{ pr, ship }]; the drawing follows it
 * (src/render/frigateSail.js).
 *
 * Where her voxels are: her hull's voxels stay where the place built them (the decks you walk);
 * so in the world she is held there, as moored fore and aft, by a soft spring on her place and
 * heading (ship.hold): she heaves, rolls and pitches to the waves and the guns, swings a little,
 * but does not sail off from under her decks. To sail she gets under way (getUnderWay): her voxels
 * taken up with their state, her decks a walk body that sails, heels and pitches with her
 * (src/vehicles/ship/frigateDecks.js); warpToBerth brings her back and puts them down again. sailDemo has
 * a sailing master (src/ai/commanders/sailingMaster.js) take her round the bay and home.
 *
 * What she does to the world:
 *  - her hull in the waves: bow spray, the seas on her sides, slams, her wake (sim/hullSpray.js,
 *    through an adapter: her hull as a float's body);
 *  - her round shot: a splash where it falls in (a column of water), skipping off the sea at a
 *    grazing angle; striking the voxels as solid shot: breaking through what its energy takes it
 *    through (the voxels thrown on ahead of it), stopping in what it cannot; the boom heard;
 *  - her anchor striking the sea bed: a puff of sediment (drawn), the thud heard.
 */

export function stepFrigates(sim, dt) {
  const w = sim.world;
  if (!(dt > 0)) return;
  if (!w._frigateScan) {
    w._frigateScan = true;
    for (const pr of w.props ?? []) if (pr.type === 'frigate' && !pr.ship) addFrigate(sim, pr);
  }
  if (!w.frigates?.length) return;
  // (arrows and rockets in the air meet her hull while she is under way: sim/explosions.js asks
  // sim.hitEnemy each sub-step; chained to whatever else answers it, put back if replaced)
  if (!sim.hitEnemy?._frigates) {
    const prev = sim.hitEnemy;
    const f = (p, type, g) => (prev ? prev(p, type, g) : false) || missileHitsHer(sim, p, type, g);
    f._frigates = true;
    sim.hitEnemy = f;
  }
  // (the other weapons find her hull under way too: a rifle's round, sim/wounds.js shoot; a tank's
  // round, sim/ordnance.js firstHit and sim/tankGun.js; a grenade's or a shell's burst, sim/explosions.js)
  if (!sim.shipShot) {
    sim.shipShot = (from, d, tMax, weapon) => shipShot(sim, from, d, tMax, weapon);
    sim.shipBlast = (c, r, E, name) => shipBlast(sim, c, r, E, name);
    sim.shipRound = (g, hit, d, m) => shipRound(sim, g, hit, d, m);
  }
  w.shipRay ??= (from, d, L) => shipRay(w, from, d, L);
  const W = sim.weather ?? {};
  const spec = w.sea ? seaWaves(w, W) : null;
  const t = w.waveTime ? w.waveTime() : w.time ?? 0;
  // (ropes between ships, a stem fouled in a side: their pull this step, src/ai/commanders/naval.js)
  for (const F of w.frigates) F.ship.extra = [];
  if (w.shipLinks?.length) stepLinks(w);
  // her sails' cloth (nets of the one line simulation, src/vehicles/ship/sails.js): the tier's sail points shared out over the
  // fleet, the nearest ship to the camera first (the rest sway, far off none: src/vehicles/ship/frigateSim.js)
  // (the tier's: src/files/rules/sailNet.json points, its nets' own points: finer on the better tiers, FEAT-100)
  const clothBudget = { points: sailNetTier(w.lineTier).points };
  let order = w.frigates;
  if (w.eye && w.frigates.length > 1) {
    const d2 = (F) => (F.ship.body.X - w.eye[0]) ** 2 + (F.ship.body.Z - w.eye[2]) ** 2;
    order = w.frigates.slice().sort((a, b) => d2(a) - d2(b));
  }
  for (const F of order) {
    const ship = F.ship;
    // (gone down: she lies where she sank, nothing more to step; her men in the water still swim)
    if (F.wreck) {
      if (F.abandoned) stepAbandon(sim, F, dt);
      continue;
    }
    // her crew at their work first (src/ai/crews/crew.js: what they haul, push and fire moves her controls)
    F.crew?.step(dt);
    ship.step(dt, {
      wind: { speed: W.windSpeed ?? 0, dir: W.windDir ?? 0 },
      waves: spec?.Hs > 0 ? spec : null,
      t,
      level: F.level,
      floor: F.floor,
      // (the kraken's swell under her: she rides it, sim/swells.js)
      swell: w.krakens?.length ? swellFn(w) : null,
      eye: w.eye,
      // (F.clothOff: her sails no cloth however near the camera: a film keeps one ship's cloth at a time, public/examples/scenes/intro/)
      near: F.clothOff ? false : undefined,
      tier: w.lineTier,
      clothBudget,
      // (rain on her canvas, mm/h → 0..1: wet cloth is heavier)
      rain: Math.min(1, (W.rain ?? 0) / 10),
      // (the weather's gust on her: what a gale's peak does to her canvas, sails.js gustTear)
      gust: gustAt(W, w.time ?? 0, ship.body.X, ship.body.Z),
      hooks: F.hooks,
    });
    if (spec && w.sea && !F.noSpray) frigateSpray(w, F, dt, spec, t);
    // (F.lean { side: 1 port | -1 starboard, N }: a steady weight on her rail, a wreck lying over on the rocks: public/examples/scenes/intro/)
    if (F.lean) {
      const z = F.lean.side * 5.4;
      ship.impulse(ship.toWorld([0, 6.2, z]), [0, -F.lean.N * dt, 0]);
    }
    if (F.body) moveDecks(w, F);
    if (F.riders) moveRiders(F);
    // (a fire aboard under way: her stashed voxels burn and cool, stepStashFire)
    if (F.stash?.hot?.size) stepStashFire(sim, F, dt);
    if (F.mode === 'warping') warp(sim, F, dt);
    // (her keel on the rocks or the shore: src/ai/commanders/naval.js)
    if (F.mode !== 'berth') stepGrounding(sim, F);
    if (F.demo) stepDemo(sim, F, dt);
    else if (F.voyage && !F.struck) F.voyage.step(dt);
    // (ordered in to the quay: toQuay)
    if (F.toQuay) stepToQuay(sim, F, dt);
    // the sea battle: her lookout, her captain, her damage (src/ai/commanders/battle.js, src/vehicles/ship/damage.js)
    shotThroughRigs(sim, F);
    stepBattle(sim, F, dt);
    // her fires at sea (src/vehicles/ship/fire.js), her men who went down (src/vehicles/core/aboard.js)
    if (F.fires?.length) stepShipFire(sim, F, dt);
    // her rigging, masts, sails, rudder, load and wreckage piece by piece (src/vehicles/ship/parts.js)
    if (F.mode !== 'berth') stepShipParts(sim, F, dt);
    stepFlungOn(sim, F, dt); // (her men down on her decks: src/vehicles/core/aboard.js through sim/flung.js)
    for (const e of ship.fx) {
      if (e.id <= F.seen) continue;
      if (e.kind === 'muzzle') {
        emitSound(w, { pos: e.p, loudness_dB: 150, kind: 'explosion' });
        w.events?.push({ type: 'cannon', pos: e.p.slice(), time: w.time ?? 0, name: `the frigate fires (${e.gun})` });
        // (its wad: now and then a fire, aboard her or in his side close aboard)
        wadFire(sim, F, e);
      } else if (e.kind === 'sediment') emitSound(w, { pos: e.p, loudness_dB: 90, kind: 'impact' });
      else if (e.kind === 'strike') w.events?.push({ type: 'roundShot', pos: e.p.slice(), time: w.time ?? 0, name: `round shot strikes (${e.broke ?? 0} broken)` });
      // (the capstan's pawls clicking: for the sound, audio/sound.js)
      else if (e.kind === 'pawl' && e.p) w.events?.push({ type: 'capstanPawl', pos: e.p.slice(), n: e.n ?? 1, time: w.time ?? 0 });
    }
    F.seen = ship.fxId;
  }
  // between ships: her stem in his side (a ram), the fights on their decks (src/ai/commanders/naval.js)
  if (w.frigates.length > 1) stepCollisions(sim);
  for (const B of [...(w.boardings ?? [])]) {
    stepBoarding(sim, B, dt);
    placeFighters(B);
    if (B.state !== 'fighting') {
      endBoarding(sim, B);
      if (B.state === 'taken') {
        if (B.def.battle) B.def.battle.state = 'struck';
        (w.prizes ??= []).push(B);
      }
    }
  }
  // (a prize's crew and her prisoners: where they stand)
  for (const B of w.prizes ?? []) placeFighters(B);
}

/** A ship for a frigate prop: at its place, held to its voxels. */
export function addFrigate(sim, pr, opts = {}) {
  const w = sim.world;
  const level = w.sea?.level ?? pr.p[1];
  const ship = new Frigate({ x: pr.p[0], z: pr.p[2], heading: pr.heading ?? 0, level, sails: opts.sails ?? pr.params?.sails ?? 'furled' });
  ship.hold = opts.free ? null : { x: pr.p[0], z: pr.p[2], yaw: pr.heading ?? 0, period: 25 };
  const F = { pr, ship, level, seen: 0, owner: pr.owner ?? -99, mode: 'berth', berth: { x: pr.p[0], z: pr.p[2], yaw: pr.heading ?? 0 } };
  // (her own place: her voxels' grid; where she is now, another place she was carried into: carryFrigate)
  F.home = sim;
  F.sim = sim;
  F.ownerHome = F.owner;
  F.off = [0, 0, 0];
  // (outside her place's grid: the land of the world of places round it, its height over the sea, landBed)
  F.land = landOf(pr);
  F.landAt = F.land ? (x, z) => landBed(F, x, z) : null;
  F.landRock = F.land ? (x, z) => landRock(F, x, z) : null;
  F.floor = (x, z) => floorAt(w, x, z, F.level, F.owner, 30, false, F.landAt);
  // (the bed she can strike: real voxels only, src/ai/commanders/naval.js stepGrounding; off the grid the land's)
  F.bedAt = (x, z) => floorAt(w, x, z, F.level, F.owner, 30, true, F.landAt);
  F.hooks = worldHooks(sim, F);
  pr.ship = ship;
  // her flag (src/ai/nations.js: ships of different flags fight when they meet, src/ai/commanders/battle.js)
  const cp = pr.params ?? {};
  F.nation = opts.nation ?? cp.nation ?? 'spain';
  // (a ship at sea, no voxels of hers: under way from the start; the scene's routine not hers)
  const atSea = cp.hull === false || opts.atSea;
  // her crew (src/ai/crews/crew.js), and the scene's routine for them unless the prop says not
  if (opts.crew !== false && cp.crew !== 0) {
    // (her crew as a group of the 👥 Groups, its men at her stations with its orders: src/ai/crews/crewGroups.js; PLAN3 GO)
    const group = opts.crewGroup ?? cp.crewGroup ?? null;
    F.crew = group ? crewFromGroup(ship, group, { seed: (pr.seed ?? 7) | 0 || 7, pace: cp.gunPace ?? 1, pirate: F.nation === 'pirates' }) : new Crew(ship, { size: opts.crew ?? cp.crew ?? 50, seed: (pr.seed ?? 7) | 0 || 7, pace: cp.gunPace ?? 1, pirate: F.nation === 'pirates' });
    F.crew.owner = F;
    // (the crew's routine waits while the sailing master has her: sailDemo, F.demo)
    F.demoOpts = { seaward: seaward(F, ship), anchor: 'bower.starboard', paused: () => !!F.demo || F.mode !== 'berth' || !!F.battle || !!F.struck };
    // (a group's crew keeps its own orders, not the scene's routine)
    if ((opts.crewDemo ?? cp.crewDemo) !== false && !atSea && !group) F.crewDemo = F.crew.order('demo', null, F.demoOpts);
    // (her crew by their skills: each man a tree and a level, her posts by them: ai/crewSkills.js; a group's: its men's own)
    const lvl = opts.crewLevel ?? cp.crewLevel;
    if (group && F.crew.rated) shipPosts(F);
    else if (lvl && lvl !== 'unrated') {
      rateCrew(F.crew, { level: lvl, seed: (pr.seed ?? 7) | 0 || 7 });
      shipPosts(F);
    }
  }
  // her gear and load (src/vehicles/ship/parts.js), when the scene gives one
  if (cp.cargo || cp.powder != null || cp.shot != null || opts.load) {
    F.load = opts.load ?? { cargo: cp.cargo ? { kind: cp.cargo, kg: cp.cargoKg ?? 0, secured: cp.cargoSecured !== false } : null, powder: cp.powder ?? 6000, shot: cp.shot ?? 30000 };
  }
  if (atSea) {
    getUnderWay(sim, F);
    // cruising: on a course (degrees, as the wind's: where she goes to) until she meets someone
    const c = opts.cruise ?? cp.cruise ?? -1;
    if (c >= 0) {
      cruiseOn(F, c, pr.p);
      // (and already making her way under her sails, not lying still at the start: a wake, a bow wave)
      // (way: m/s, -1 her cruising way for the wind, cruiseWay; 0 from rest: the kraken's scene is timed to that)
      let way = opts.way ?? cp.way ?? 0;
      if (way < 0) way = (opts.sails ?? cp.sails ?? 'furled') === 'furled' ? 0 : cruiseWay(sim.weather?.windSpeed);
      if (way > 0) setWay(ship, way);
    }
  }
  // (the app's way to start the sailing master's turn round the bay: ui/frigateOrders.js)
  F.startDemo = (o) => sailDemo(sim, F, o);
  // (a director's orders to her captain: src/ai/commanders/battle.js captainOrder)
  F.captain = {
    order: (kind, arg) => (kind === 'quay' ? toQuay(sim, F, arg) : captainOrder(sim, F, kind, arg)),
    /** Her enemy: the one she fights, else the nearest ship afloat of another flag (the orders panel's board / ram). */
    enemy: () => {
      if (F.battle?.enemy && !F.battle.enemy.damage?.sunk) return F.battle.enemy;
      let best = null, bd = Infinity;
      for (const G of w.frigates ?? []) {
        if (G === F || G.damage?.sunk || G.wreck || friends(F, G)) continue;
        const d = Math.hypot(G.ship.body.X - F.ship.body.X, G.ship.body.Z - F.ship.body.Z);
        if (d < bd) (bd = d), (best = G);
      }
      return best;
    },
  };
  (w.frigates ??= []).push(F);
  // (her voxels as built: what the shipwrights put back, refillHoles)
  if (!atSea) takePattern(w, F);
  return F;
}

/**
 * Cruising on a course (degrees, as the wind's: where she goes to; from: [x, y, z], where the course starts, her
 * place by default): her sailing master steering for a mark far off along it, under sail (a scene's cruise, and a
 * film's: cinema/vesselActions.js vessel cruise).
 */
export function cruiseOn(F, deg, from = F.ship.toWorld([0, 0, 0])) {
  const a = (deg * Math.PI) / 180;
  F.voyage = new Pilot(F.ship, { route: [[from[0] + Math.cos(a) * 20000, from[2] + Math.sin(a) * 20000]], anchorAt: null, crew: F.crew, phase: 'sail' });
  // (the course she cruises on, and the voyage that keeps it: a film's key on the same course leaves it be)
  F.cruise = { deg, voyage: F.voyage };
  return F.voyage;
}

/** The way (m/s) a frigate makes cruising under plain sail in a wind of U m/s: ~4 kn in a light air, 7-8 in a fresh breeze. */
export function cruiseWay(U = 6) {
  return Math.min(4.5, Math.max(1.5, 0.42 * (U ?? 6)));
}

/** Her way through the water (m/s) along her heading, at once (a ship already under way). */
export function setWay(ship, v) {
  const b = ship.body, R = b.R;
  b.vx = R[0] * v;
  b.vz = R[6] * v;
  if (ship.state) ship.state.speed = v;
}

/** Her side to seaward: the one with the deeper water a cable's length off (her guns fired that way). */
export function seaward(F, ship) {
  const at = (z) => {
    const p = ship.toWorld([0, 0, z]);
    return F.floor(p[0], p[2]);
  };
  return at(120) <= at(-120) ? 'port' : 'starboard';
}

/**
 * The sea bed's height at (x, z): the first voxel down from the sea's level (not her own); off the
 * grid, the land's (land(x, z): the world of places' ground round her place, landBed) or deep water.
 */
export function floorAt(w, x, z, level, own = -99, deep = 30, bedOnly = false, land = null) {
  const h = w.h;
  const ix = Math.floor(x / h), iz = Math.floor(z / h);
  if (!w.mat || ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return land ? land(x, z) : level - deep;
  for (let iy = Math.min(w.ny - 1, Math.floor(level / h)); iy >= 0; iy--) {
    const i = w.idx(ix, iy, iz);
    if (w.mat[i] && w.owner[i] !== own) return (iy + 1) * h;
  }
  // (the grid's floor: the bottom of the world; not a sea bed she can strike: bedOnly)
  return bedOnly ? -Infinity : 0;
}

/**
 * The land round her place (the frigate prop's params: land, a land's name, its heightmap files/landMaps.js;
 * landX, landZ: her place's origin in the land's world): { height(x, z) over the sea (world metres, the map's,
 * FEAT-205 (c)), origin } or null (a scene of its own, or a land with no map: the open sea outside its grid).
 */
export function landOf(pr) {
  const c = pr?.params ?? {};
  const L = landMap(c.land);
  if (!L) return null;
  return { height: L.height, origin: [c.landX ?? 0, 0, c.landZ ?? 0] };
}

/**
 * The land's height under (x, z) of the place she is in now (its frame), from the sea's level
 * there (F.level): her own place's origin and where she has been carried since (F.off).
 */
export function landBed(F, x, z) {
  const o = F.land.origin, d = F.off;
  return F.level + F.land.height(x + o[0] + d[0], z + o[2] + d[2]);
}

/** Rock at (x, z) of the land (off her place's grid, from its map): as tools/authoring/lands/dragonIsle.js fantasyLand lays it (steep or high ground; the shore and the sea bed sand). */
export function landRock(F, x, z) {
  const o = F.land.origin, d = F.off;
  const X = x + o[0] + d[0], Z = z + o[2] + d[2];
  const H = F.land.height;
  const y = H(X, Z);
  if (y < 0.45) return false;
  const slope = Math.max(Math.abs(H(X + 1, Z) - H(X - 1, Z)), Math.abs(H(X, Z + 1) - H(X, Z - 1))) / 2;
  return slope > 1.1 || y > 10.5;
}

// ------------------------------------------------------------------ her shot in the world

/** Energy (J) a metre of a material takes to break through (oak ~0.4 MJ: an 18-pounder at 400 m/s goes through ~1.5 m of it). */
export function breakEnergy(M) {
  const rho = Math.max(50, M?.density ?? 700);
  return 4e5 * (rho / 700) ** 1.15;
}

const GROUND = new Set(['soil', 'quarrySand', 'grass', 'beachSand', 'sand', 'gravel', 'mud', 'tephra', 'water', 'whiteSand', 'blackSand', 'desertSand', 'pebbles'].map((n) => MAT[n]).filter((v) => v != null));

/** The world's side of her shot: what is in its way, what it breaks, its splashes. */
export function worldHooks(sim, F) {
  const w = sim.world;
  const own = F.owner;
  const hit = (p0, p1) => {
    // (another ship under way in the shot's path: her hull, no voxels of hers to meet)
    for (const G of w.frigates ?? []) {
      if (G === F || G.mode === 'berth') continue;
      const H = hullHit(G, p0, p1);
      if (H) return H;
    }
    const h = w.h;
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const L = Math.hypot(d[0], d[1], d[2]);
    if (L < 1e-6) return null;
    const n = Math.ceil(L / (h * 0.5));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const x = p0[0] + d[0] * t, y = p0[1] + d[1] * t, z = p0[2] + d[2] * t;
      if (x < 0 || y < 0 || z < 0 || x >= w.size[0] || y >= w.size[1] || z >= w.size[2]) continue;
      const i = w.voxelAt(x, y, z);
      if (i < 0 || !w.mat[i] || w.owner[i] === own) continue;
      return { p: [x, y, z], n: [-d[0] / L, -d[1] / L, -d[2] / L], i };
    }
    return null;
  };
  const strike = (ball, H) => {
    if (H.ship) return strikeUnderWay(sim, H.ship, ball, H);
    const sp = Math.hypot(ball.v[0], ball.v[1], ball.v[2]);
    const d = ball.v.map((x) => x / (sp || 1));
    const E0 = 0.5 * ball.m * sp * sp;
    const ownerHit = w.owner[H.i];
    const h = w.h;
    let mat = w.mat[H.i];
    // (the engine's energy-budget penetrator, sim/tankGun.js: each voxel's breaking energy paid as
    // it is met, what it breaks thrown on ahead of it)
    const R = penetrator({
      p: H.p, d, budget: E0, step: h / 3, maxLen: 12,
      cellAt: (q) => {
        if (q[0] < 0 || q[1] < 0 || q[2] < 0 || q[0] >= w.size[0] || q[1] >= w.size[1] || q[2] >= w.size[2]) return PEN_STOP;
        const i = w.voxelAt(q[0], q[1], q[2]);
        if (i < 0 || !w.mat[i] || w.owner[i] === own) return PEN_OPEN;
        mat = w.mat[i];
        // (the ground: it digs in)
        return GROUND.has(mat) ? PEN_STOP : i;
      },
      cost: (i) => breakEnergy(MATERIALS[w.mat[i]]) * h * (w.dens?.[i] || 1),
      onBreak: (i, E) => {
        const s = Math.min(40, 0.02 * Math.sqrt((2 * E) / ball.m) + 6);
        const jit = () => (sim.rand ? sim.rand() : simRandom()) - 0.5;
        if (h <= 0.3) launchVoxel(w, i, [(d[0] + jit() * 0.4) * s, (d[1] + 0.25 + jit() * 0.4) * s, (d[2] + jit() * 0.4) * s]);
        else w.clearVoxel(i);
      },
    });
    const E = R.left, broke = R.broken.length;
    if (R.out) {
      // through: on with what it has left
      const keep = Math.sqrt(Math.max(0, E / E0));
      ball.p = R.at;
      ball.v = ball.v.map((x) => x * keep);
      w.structureDirty = true;
      w.listDirty = true;
      impactRec(w, { p: R.at, n: d, kind: 'exit', mat, id: ball.from });
      return { through: keep > 0.15, broke, mat };
    }
    if (R.stopped >= 0 && MATERIALS[w.mat[R.stopped]]?.brittle && w.crack) w.crack[R.stopped] = Math.max(w.crack[R.stopped], 0.7);
    if (broke) {
      w.structureDirty = true;
      w.listDirty = true;
    }
    impactRec(w, { p: H.p, n: H.n, kind: 'apfsds', mat, id: ball.from, ground: GROUND.has(mat) });
    // (a ship at her berth struck in her voxels: her hull, holes, splinters: src/vehicles/ship/damage.js)
    const G = (w.frigates ?? []).find((q) => q !== F && q.mode === 'berth' && q.owner === ownerHit);
    if (G) {
      const q = G.ship.toShip(H.p);
      const a = G.ship.toShip([H.p[0] + d[0], H.p[1] + d[1], H.p[2] + d[2]]);
      hullStruck(sim, G, q, [a[0] - q[0], a[1] - q[1], a[2] - q[2]], E0 - E);
    }
    emitSound(w, { pos: H.p, loudness_dB: 120, kind: 'impact' });
    return { through: false, broke, mat };
  };
  const splash = (e) => {
    // a column of water where it falls in; a lower one where it skips
    const big = e.kind === 'splash';
    const kg = Math.min(220, Math.max(15, (e.E ?? 5e5) / (big ? 5e3 : 1.2e4)));
    // (shot: drawn as a column of water at any range the spray is drawn, render/waveSpray.js emitColumn:
    // ~12 m where it falls in, ~5 m where it skips)
    pushSpray(w, { kind: 'splash', shot: true, p: e.p.slice(), spray: kg, vUp: big ? 20 : 11, r: big ? 0.9 : 0.6, v: [0, 0, 0], energy: e.E ?? 0 });
    w.events?.push({ type: 'splash', pos: e.p.slice(), time: w.time ?? 0, name: big ? 'round shot falls in' : 'round shot skips' });
  };
  return { hit, strike, splash };
}

function impactRec(w, o) {
  const a = (w.tankImpacts ??= []);
  a.push({ ...o, p: o.p.slice(), n: o.n.slice(), t: w.time ?? 0 });
  if (a.length > 16) a.shift();
}

// ------------------------------------------------------------------ her hull in the waves: the spray

/**
 * Her hull for sim/hullSpray.js: a float's body (sim/buoyancy.js's frame: from the keel up,
 * the same axes and rotation) made from hers, its kicks (vx, vy, vz, wr, wp, wy) put back on her.
 */
export function frigateSpray(w, F, dt, spec, t) {
  const ship = F.ship;
  const b = ship.body;
  const H = ship.H;
  const k0 = KEEL_Y - KEEL_DEPTH;
  const A = (F.adapter ??= {
    body: {
      hull: { x0: sternX(0), x1: stemX(0), L: stemX(0) - sternX(0), B: H.Bm, D: railY(0) - k0, half: (x, y) => halfBreadth(x, y + k0), sheer: (x) => railY(x) - k0, keel: () => 0 },
      eq: { draft: -k0 }, rho: 1025, water: 0, Vcap: 0, loads: [], sunk: false, swamped: false, submerged: 1,
    },
    water: { level: F.level, sea: true },
    bottom: F.level - 30,
    label: 'frigate',
    seats: [],
  });
  const a = A.body;
  Object.assign(a, { X: b.X, Y: b.Y, Z: b.Z, yaw: b.yaw, roll: b.roll, pitch: b.pitch, G: [H.G[0], H.G[1] - k0, H.G[2]], M: H.M, addedMass: H.M * 0.8, Iroll: H.mass.roll, Ipitch: H.mass.pitch, tuned: { Kh: H.K.h } });
  a.vx = b.vx;
  a.vy = b.vy;
  a.vz = b.vz;
  a.vel = [b.vx, b.vy, b.vz];
  a.pos = [b.X, b.Y, b.Z];
  // (buoyancy's rates are the same as hers: roll about x, pitch about z, yaw about y)
  a.wr = b.wr;
  a.wp = b.wp;
  a.wy = b.wy;
  A.water.level = F.level;
  A.bottom = F.floor(b.X, b.Z);
  const before = [a.vx, a.vy, a.vz, a.wr, a.wp, a.wy];
  const ctx = { spec, t, whitecap: 0.7 * Math.max(0, Math.min(1, ((spec.U ?? 0) - 9) / 13)), coarse: !ship.near };
  const r = hullSprayBoat(w, A, dt, ctx);
  // the seas' blows on her (tiny on 1,500 t, but hers)
  b.vx += a.vx - before[0];
  b.vy += a.vy - before[1];
  b.vz += a.vz - before[2];
  b.wr += a.wr - before[3];
  b.wp += a.wp - before[4];
  b.wy += a.wy - before[5];
  F.sprayStats = r;
  return r;
}

// ------------------------------------------------------------------ under way and back

/**
 * Under way: her voxels (the decks you walk at her berth) taken up, every one with its state
 * (heat, char, moisture, damage) kept to be put back; her decks a walk body that sails with her
 * (src/vehicles/ship/frigateDecks.js); the spring that held her over them let go. The drawing stops
 * following the voxels (it keeps its last look). What is lost under way: fire and damage on
 * board (no voxels to burn or break: round shot passes through her, a fire aboard waits for her
 * berth), and the hold's ballast as voxels (her ballast is in her simulated mass).
 */
export function getUnderWay(sim, F) {
  if (F.mode === 'underWay') return false;
  const w = sim.world;
  if (F.mode === 'berth') {
    // (not with a fire aboard: it is fought where it is, at her berth, with her voxels)
    const fire = burningAboard(w, F);
    if (fire) {
      F.refused = `a fire aboard (${fire} voxels burning): put it out first`;
      w.events?.push({ type: 'frigate', time: w.time ?? 0, name: `the frigate cannot get under way: ${F.refused}` });
      return false;
    }
    F.refused = null;
    // (her frame at her berth: where each stashed voxel was, for shot and heat while she is away)
    const b = F.ship.body;
    F.berthBody = { X: b.X, Y: b.Y, Z: b.Z, R: b.R.slice() };
    stashVoxels(w, F);
    boardRiders(w, F);
  }
  F.mode = 'underWay';
  F.ship.hold = null;
  if (!F.body) {
    F.body = { id: 'frigate', ship: F.ship, moving: true, boxes: deckBoxes(F.ship.L), origin: [0, 0, 0], yaw: 0 };
    (w.walkBodies ??= []).push(F.body);
  }
  moveDecks(w, F);
  w.events?.push({ type: 'frigate', time: w.time ?? 0, name: 'the frigate gets under way' });
  return true;
}

/**
 * Back to her berth: warped in (as a ship was, with her boats' kedges and the capstan) to where
 * her voxels were, slowly; there her voxels are put back as they were and she is held over them.
 */
export function warpToBerth(sim, F, speed = 0.6) {
  if (F.mode !== 'underWay') return false;
  F.mode = 'warping';
  F.warpSpeed = speed;
  return true;
}

/**
 * Warping: her anchors weighed first, then towed at a walking pace to her berth, held there, turned to her heading; in: berthed.
 * A berth alongside a quay (F.anchorage: a point off it, src/world/transport/sea/shipyard.js gives it): she is not
 * towed in bow first and turned at the wall. Far from her berth or across it, she is towed to the
 * anchorage and her head brought to her berth's there; then (or at once, when she is near and
 * nearly on her heading) she is hauled in sideways on her warps, her heading kept (F.warpIn).
 */
function warp(sim, F, dt = 0) {
  const s = F.ship;
  if (F.anchorage && !Object.values(s.anchors).some((a) => a.state !== 'stowed') && !quayWarp(F, dt)) return;
  const out = Object.values(s.anchors).filter((a) => a.state !== 'stowed');
  if (out.length) {
    // (her men at the capstan, one anchor after the other; without a crew, at the capstan's rate)
    const C = F.crew;
    if (C) {
      if (!C.tasks.some((T) => T.kind === 'weigh' && !T.done)) C.order('weigh', out[0].id);
    } else for (const a of out) if (!(a.hauling > 0)) s.weigh(a.id, 0.6);
    return;
  }
  const p = s.state.position;
  const dx = F.berth.x - p[0], dz = F.berth.z - p[2];
  const d = Math.hypot(dx, dz);
  if (d > 6) {
    const ux = dx / d, uz = dz / d;
    const b = s.body;
    const along = b.vx * ux + b.vz * uz, side = -b.vx * uz + b.vz * ux;
    const want = Math.min(F.warpSpeed ?? 0.6, 0.15 * d);
    // (the warp's pull at her bow, as the capstan heaves on it: up to 150 kN, enough to bring her
    // up against a fresh breeze and its sea on her bare poles; her head comes round to it)
    const fa = Math.max(-1.5e5, Math.min(1.5e5, 2e5 * (want - along)));
    const fs = Math.max(-8e4, Math.min(8e4, -2e5 * side));
    s.hold = null;
    s.tow = { at: [20, 0.5, 0], F: [ux * fa - uz * fs, 0, uz * fa + ux * fs] };
    return;
  }
  s.tow = null;
  s.hold = { ...F.berth, period: 25 };
  let dy = s.body.yaw - F.berth.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  if (d < 0.35 && Math.abs(dy) < 0.03 && s.state.speed < 0.15) berthed(sim, F);
}

/** The warp in to a quay's berth (see warp): false while it goes on, true for the last of it (held at her berth). */
function quayWarp(F, dt) {
  const s = F.ship, A = F.anchorage, B = F.berth;
  const p = s.state.position;
  const yawOff = () => {
    const d = s.body.yaw - B.yaw;
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  };
  let W = F.warpIn;
  if (!W) {
    const near = Math.hypot(B.x - p[0], B.z - p[2]) < 14 && yawOff() < 0.4;
    const d = Math.hypot(A.x - p[0], A.z - p[2]);
    if (!near && d > 6) {
      // (towed to the anchorage, as to a berth in open water)
      const ux = (A.x - p[0]) / d, uz = (A.z - p[2]) / d;
      const b = s.body;
      const along = b.vx * ux + b.vz * uz, side = -b.vx * uz + b.vz * ux;
      const want = Math.min(F.warpSpeed ?? 0.6, 0.15 * d);
      const fa = Math.max(-1.5e5, Math.min(1.5e5, 2e5 * (want - along)));
      const fs = Math.max(-8e4, Math.min(8e4, -2e5 * side));
      s.hold = null;
      s.tow = { at: [20, 0.5, 0], F: [ux * fa - uz * fs, 0, uz * fa + ux * fs] };
      return false;
    }
    s.tow = null;
    if (!near) {
      // (there: her head brought round to her berth's heading before she is hauled in)
      s.hold = { x: A.x, z: A.z, yaw: B.yaw, period: 25 };
      if (!(d < 3 && yawOff() < 0.08 && s.state.speed < 0.3)) return false;
    }
    W = F.warpIn = { from: [p[0], p[2]], u: 0, L: Math.max(1, Math.hypot(B.x - p[0], B.z - p[2])) };
  }
  W.u = Math.min(1, W.u + ((F.warpSpeed ?? 0.6) * dt) / W.L);
  if (W.u < 1) {
    s.tow = null;
    s.hold = { x: W.from[0] + (B.x - W.from[0]) * W.u, z: W.from[1] + (B.z - W.from[1]) * W.u, yaw: B.yaw, period: 25 };
    return false;
  }
  return true;
}

/**
 * Back in her berth at once (a film cut back to the docks: the intro's, cinema/vesselActions.js berth): carried home
 * if she is in another place, put over her berth upright and still, her voxels put back. sim: the
 * place she is in now. False: she was in her berth already.
 */
export function berthAtOnce(sim, F) {
  if (F.mode === 'berth') return false;
  let here = sim;
  if (F.home && here !== F.home) {
    carryFrigate(F, here, F.home, F.off.map((v) => -v));
    here = F.home;
  }
  const s = F.ship;
  const b = makeHullBody(s.H, { x: F.berth.x, z: F.berth.z, level: F.level ?? s.level, yaw: F.berth.yaw });
  Object.assign(s.body, { X: b.X, Y: b.Y, Z: b.Z, yaw: b.yaw, roll: 0, pitch: 0, R: b.R, wr: 0, wy: 0, wp: 0, vy: 0, vx: 0, vz: 0 });
  s.tow = null;
  s.steer?.(null);
  F.warpIn = null;
  berthed(here, F);
  return true;
}

function berthed(sim, F) {
  F.warpIn = null;
  // (in another place: carried home first, main.js followShip does it when you are aboard)
  if (F.home && F.home !== sim) carryFrigate(F, sim, F.home, F.off.map((v) => -v));
  const w = F.home?.world ?? sim.world;
  restoreVoxels(w, F);
  landRiders(F);
  F.mode = 'berth';
  F.ship.hold = { ...F.berth, period: 25 };
  if (F.body) {
    w.walkBodies = (w.walkBodies ?? []).filter((b) => b !== F.body);
    F.body = null;
  }
  w.events?.push({ type: 'frigate', time: w.time ?? 0, name: 'the frigate in her berth' });
}

/** Her decks where she is: her frame's origin, and her whole rotation (heel and pitch as well as heading: sim/walkBodies.js R). */
function moveDecks(w, F) {
  const b = F.ship.body;
  F.ship.toWorld([0, 0, 0], F.body.origin);
  const R = (F.body.R ??= new Array(9));
  for (let k = 0; k < 9; k++) R[k] = b.R[k];
  F.body.yaw = b.yaw;
}

/** Every per-voxel array of the world (its length N or 3·N): what a voxel is. */
function voxelArrays(w) {
  const out = [];
  for (const k of Object.keys(w)) {
    const a = w[k];
    if (ArrayBuffer.isView(a) && !(a instanceof DataView) && (a.length === w.N || a.length === 3 * w.N)) out.push([k, a.length === w.N ? 1 : 3]);
  }
  return out;
}

function stashVoxels(w, F) {
  const idx = [];
  for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === F.owner) idx.push(i);
  const arrays = voxelArrays(w);
  const data = {};
  for (const [k, n] of arrays) {
    const a = w[k];
    const d = new a.constructor(idx.length * n);
    for (let j = 0; j < idx.length; j++) for (let q = 0; q < n; q++) d[j * n + q] = a[idx[j] * n + q];
    data[k] = d;
  }
  F.stash = { idx: Int32Array.from(idx), data, arrays, hot: new Set() };
  // (what is warmer than the air goes on cooling, or burning, while she is away: stepStashFire)
  if (data.temp) for (let j = 0; j < idx.length; j++) if (Math.abs(data.temp[j] - w.ambient) > 3 || data.hrr?.[j] > 0) F.stash.hot.add(j);
  for (const i of idx) w.clearVoxel(i);
  w.listDirty = true;
  w.structureDirty = true;
  w.geomVersion++;
}

function restoreVoxels(w, F) {
  const S = F.stash;
  if (!S) return;
  for (const [k, n] of S.arrays) {
    const a = w[k];
    if (!a) continue;
    const d = S.data[k];
    for (let j = 0; j < S.idx.length; j++) {
      // (shot away while she was out: left empty, a hole)
      if (S.gone?.[j]) continue;
      for (let q = 0; q < n; q++) a[S.idx[j] * n + q] = d[j * n + q];
    }
  }
  F.stash = null;
  if (F.fireHeater) F.fireHeater.until = -1;
  F.fireHeater = null;
  w.listDirty = true;
  w.structureDirty = true;
  w.geomVersion++;
}

// ------------------------------------------------------------------ under way: what rides with her, what hits her

/** How many of her voxels are burning (their heat release over 1 kW): 0 none. */
export function burningAboard(w, F) {
  if (!w.hrr) return 0;
  let n = 0;
  // (every cell: the solids' list may be stale, ~2 ms once)
  for (let i = 0; i < w.N; i++) if (w.hrr[i] > 1000 && w.owner[i] === F.owner && w.mat[i]) n++;
  return n;
}

/**
 * What of her place rides with her (as a train's seats and riders do, src/vehicles/train/aboard.js): the
 * place's ways off her (its portals on her decks: the entry port's boat, where you arrive by it),
 * kept in her frame and moved with her each step; put back where they were at her berth.
 */
function boardRiders(w, F) {
  const s = F.ship;
  const on = (p) => {
    const q = s.toShip(p);
    if (q[0] < sternX(q[1]) - 1 || q[0] > stemX(q[1]) + 1 || q[1] < KEEL_Y || q[1] > railY(q[0]) + 2) return false;
    return Math.abs(q[2]) < halfBreadth(q[0], Math.min(q[1], railY(q[0]) - 0.1)) + 1.5;
  };
  const list = [];
  for (const pt of w.portals ?? []) {
    if (!on(pt.p)) continue;
    list.push({ o: pt, at: pt.p.slice(), local: s.toShip(pt.p) });
    if (pt.arrive?.p) list.push({ o: pt.arrive, at: pt.arrive.p.slice(), local: s.toShip(pt.arrive.p) });
  }
  F.riders = list;
}
function moveRiders(F) {
  for (const R of F.riders) R.o.p = F.ship.toWorld(R.local);
}
function landRiders(F) {
  for (const R of F.riders ?? []) R.o.p = R.at.slice();
  F.riders = null;
}

/** A point (world) inside her hull (her frame: q, filled in), with a margin m. */
function insideHull(F, p, q, m = 0.1) {
  F.ship.toShip(p, q);
  if (q[1] < KEEL_Y - KEEL_DEPTH || q[1] > railY(q[0]) + m) return false;
  const y = Math.min(q[1], railY(q[0]) - 0.05);
  return Math.abs(q[2]) <= halfBreadth(q[0], Math.max(KEEL_Y, y)) + m;
}

/** The first point of a segment (world) in her hull: { p, q (her frame), n, i: -1, ship: F } or null. */
export function hullHit(F, p0, p1) {
  const b = F.ship.body;
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  if (!(L > 1e-6)) return null;
  // (nowhere near her: she is 46 m long)
  const t0 = Math.max(0, Math.min(1, ((b.X - p0[0]) * d[0] + (b.Y - p0[1]) * d[1] + (b.Z - p0[2]) * d[2]) / (L * L)));
  if (Math.hypot(p0[0] + d[0] * t0 - b.X, p0[1] + d[1] * t0 - b.Y, p0[2] + d[2] * t0 - b.Z) > 30) return null;
  const n = Math.ceil(L / 0.2);
  const q = [0, 0, 0];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const p = [p0[0] + d[0] * t, p0[1] + d[1] * t, p0[2] + d[2] * t];
    if (insideHull(F, p, q)) return { p, q: q.slice(), n: [-d[0] / L, -d[1] / L, -d[2] / L], i: -1, ship: F };
  }
  return null;
}

/** Her stashed voxel at a point of her frame (where it was at her berth): its index in the stash, or -1. */
export function stashCell(F, q) {
  const S = F.stash;
  if (!S || !F.berthBody) return -1;
  const W = F.home.world;
  if (!S.at) {
    S.at = new Map();
    for (let j = 0; j < S.idx.length; j++) S.at.set(S.idx[j], j);
    S.gone ??= new Uint8Array(S.idx.length);
  }
  const p = shipToWorld(F.ship.H, F.berthBody, q);
  const i = W.voxelAt(p[0], p[1], p[2]);
  const j = i >= 0 ? S.at.get(i) : undefined;
  return j == null || S.gone[j] ? -1 : j;
}

/**
 * Round shot striking her under way: no voxels of hers in the grid, so through her stashed ones
 * (where they were at her berth, along the shot's way through her frame): each it has the energy
 * for broken (gone from the stash: a hole when she is berthed again), the rest of the energy
 * carried on; the blow on her hull; heard, and listed as a strike.
 */
export function strikeUnderWay(sim, F, ball, H) {
  const w = sim.world;
  const s = F.ship;
  const sp = Math.hypot(ball.v[0], ball.v[1], ball.v[2]);
  const E0 = 0.5 * ball.m * sp * sp;
  let E = E0;
  const dW = ball.v.map((x) => x / (sp || 1));
  // (the shot's way in her frame)
  const a = s.toShip([H.p[0] + dW[0], H.p[1] + dW[1], H.p[2] + dW[2]]);
  const dq = [a[0] - H.q[0], a[1] - H.q[1], a[2] - H.q[2]];
  const h = F.home.world.h;
  const S = F.stash;
  // (the engine's energy-budget penetrator, sim/tankGun.js, through her stashed voxels in her frame)
  let broke = 0;
  const R = penetrator({
    p: H.q, d: dq, budget: E, step: h / 3, maxLen: 14,
    cellAt: (q) => {
      const j = stashCell(F, q);
      return j < 0 ? PEN_OPEN : j;
    },
    cost: (j) => breakEnergy(MATERIALS[S.data.mat[j]]) * h * (S.data.dens?.[j] || 1),
    // (thrown on ahead of it, splinters and planking: the world's debris, sim/vessels.js stepDebris)
    onBreak: (j, left) => {
      if (broke < 14) throwStashed(sim, F, j, dW, Math.min(40, 0.02 * Math.sqrt((2 * left) / ball.m) + 6));
      S.gone[j] = 1;
      broke++;
    },
    // (out through her other side)
    exit: (q, t) => t > 1 && !insideHull(F, s.toWorld(q), [0, 0, 0], 0),
  });
  E = R.left;
  let out = R.out;
  const q = R.at;
  // (a ship with no voxels of her own, at sea from the start: her sides as ~0.45 m of oak each,
  // the way in and, if it gets across her, the way out)
  if (!S?.idx?.length) {
    const shell = breakEnergy(MATERIALS[MAT.oak]) * 0.45;
    E = Math.max(0, E - shell);
    if (out) E = Math.max(0, E - shell);
    if (E <= 0) out = false;
  }
  const keep = out ? Math.sqrt(Math.max(0, E / E0)) : 0;
  // what it did to her: her hull, the sea through it, the splinters among her men (src/vehicles/ship/damage.js)
  {
    const L = Math.hypot(dq[0], dq[1], dq[2]) || 1;
    hullStruck(sim, F, H.q, dq.map((v) => v / L), E0 - E * (out ? 1 : 0));
  }
  // the blow: the momentum it lost, on her at the strike
  const J = (1 - keep) * ball.m * sp;
  s.impulse(H.p, [dW[0] * J, dW[1] * J, dW[2] * J]);
  impactRec(w, { p: H.p, n: H.n, kind: 'apfsds', mat: MAT.oak ?? null, id: ball.from });
  emitSound(w, { pos: H.p, loudness_dB: 125, kind: 'impact' });
  w.events?.push({ type: 'roundShot', pos: H.p.slice(), time: w.time ?? 0, name: `round shot strikes the frigate under way (${broke} broken)` });
  F.hits = (F.hits ?? 0) + 1;
  if (keep > 0.15) {
    ball.p = s.toWorld(q);
    ball.v = ball.v.map((x) => x * keep);
    return { through: true, broke, mat: MAT.oak };
  }
  return { through: false, broke, mat: MAT.oak };
}

/**
 * An arrow or a rocket (sim/explosions.js) meeting her hull under way: it stops there (true). A
 * rocket breaks her stashed voxels within half a metre; it, or a burning arrow, heats those round
 * it to 320 °C: a fire that starts at her berth, with her voxels (nothing burns or cools in the
 * stash while she is away).
 */
export function missileHitsHer(sim, p, type, g) {
  const w = sim.world;
  if (type !== 'arrow' && type !== 'rocket') return false;
  for (const F of w.frigates ?? []) {
    if (F.mode === 'berth' || F.wreck) continue;
    // (an arrow over her: a sail, a man, a line, her deck: src/vehicles/ship/parts.js)
    if (type === 'arrow' && arrowAboard(sim, F, p, g)) {
      F.hits = (F.hits ?? 0) + 1;
      return true;
    }
    if (!F.stash) continue;
    const q = [0, 0, 0];
    if (!insideHull(F, p, q, 0.05)) continue;
    const S = F.stash;
    const hot = type === 'rocket' || !!g?.burning || (g?.burnLeft ?? 25) > 0;
    const h = F.home.world.h;
    const r = type === 'rocket' ? 1.0 : h;
    let broke = 0;
    for (let x = -r; x <= r + 1e-6; x += h)
      for (let y = -r; y <= r + 1e-6; y += h)
        for (let z = -r; z <= r + 1e-6; z += h) {
          const d = Math.hypot(x, y, z);
          if (d > r + 1e-6) continue;
          const j = stashCell(F, [q[0] + x, q[1] + y, q[2] + z]);
          if (j < 0) continue;
          if (type === 'rocket' && d < 0.5) {
            throwStashed(sim, F, j, null, 9);
            S.gone[j] = 1;
            broke++;
          } else if (hot && S.data.temp) {
            // (what it lodges in, or the rocket's burst, catches: alight at once; round it, heated)
            const lit = d < (type === 'rocket' ? 0.8 : h * 0.75);
            heatStashed(F, j, lit ? (MATERIALS[S.data.mat[j]]?.ignitionTemp ?? 300) + 40 : 320);
          }
        }
    if (g) g.hitPos = p.slice();
    w.events?.push({ type: 'frigateHit', pos: p.slice(), time: w.time ?? 0, name: `${type === 'rocket' ? 'a rocket' : hot ? 'a burning arrow' : 'an arrow'} strikes the frigate under way${broke ? ` (${broke} broken)` : ''}` });
    F.hits = (F.hits ?? 0) + 1;
    return true;
  }
  return false;
}

/**
 * Into another place of the world with her (main.js followShip, as main.js followTrain carries a
 * train's car): d = the new place's origin − the old one's (world metres). Everything of hers in
 * the place's frame moved by −d (her body, anchors, shot in flight, berth, the prop, what rides
 * with her), her entries in the old world's lists (frigates, props, walk bodies) moved to the
 * new one's; there she owns no voxels (her stash stays her own place's, put back at her berth).
 */
export function carryFrigate(F, from, to, d) {
  const wf = from.world, wt = to.world;
  const s = F.ship, b = s.body;
  const sh = (p) => {
    if (!p) return;
    p[0] -= d[0];
    p[1] -= d[1];
    p[2] -= d[2];
  };
  b.X -= d[0];
  b.Y -= d[1];
  b.Z -= d[2];
  for (const a of Object.values(s.anchors)) sh(a.p);
  for (const q of s.balls) sh(q.p);
  if (s.hold) (s.hold.x -= d[0]), (s.hold.z -= d[2]);
  F.berth = { ...F.berth, x: F.berth.x - d[0], z: F.berth.z - d[2] };
  if (F.demo?.pilot) {
    const P = F.demo.pilot;
    P.route = P.route.map((m) => [m[0] - d[0], m[1] - d[2]]);
    P.anchorAt = [P.anchorAt[0] - d[0], P.anchorAt[1] - d[2]];
  }
  sh(F.pr.p);
  for (const R of F.riders ?? []) sh(R.at);
  F.off = F.off.map((v, k) => v + d[k]);
  // the lists
  wf.frigates = (wf.frigates ?? []).filter((q) => q !== F);
  (wt.frigates ??= []).push(F);
  wt._frigateScan = true;
  wf.props = (wf.props ?? []).filter((q) => q !== F.pr);
  (wt.props ??= []).push(F.pr);
  // (the one sea: the next place's waves are this one's moved by d, sim/buoyancy.js waveSpectrum; the
  // view sets it too, render/view.js)
  if (wf.seaOrigin && !wt.seaOrigin) wt.seaOrigin = [wf.seaOrigin[0] + d[0], wf.seaOrigin[1] + d[2]];
  if (F.body) {
    wf.walkBodies = (wf.walkBodies ?? []).filter((q) => q !== F.body);
    (wt.walkBodies ??= []).push(F.body);
  }
  // (her voxels: her own place's; elsewhere she owns none, and its owner numbers are others')
  const home = to === F.home;
  F.owner = home ? F.ownerHome : -99;
  F.pr.away = !home;
  F.level = wt.sea?.level ?? F.level - d[1];
  s.level = F.level;
  F.floor = (x, z) => floorAt(wt, x, z, F.level, F.owner, 30, false, F.landAt);
  F.bedAt = (x, z) => floorAt(wt, x, z, F.level, F.owner, 30, true, F.landAt);
  F.hooks = worldHooks(to, F);
  F.sim = to;
  F.adapter = null;
  if (F.body) moveDecks(wt, F);
  wt.events?.push({ type: 'frigate', time: wt.time ?? 0, name: home ? 'the frigate back in her own place' : 'the frigate sails into the place' });
  return F;
}

// ------------------------------------------------------------------ under way: a fire aboard, what a shot throws

/** Her stashed voxel j in her own frame (where it is in her: its cell at her berth). */
function stashedQ(F, j) {
  const W = F.home.world;
  const [x, y, z] = W.coords(F.stash.idx[j]);
  return worldToShip(F.ship.H, F.berthBody, W.center(x, y, z));
}

/** Her stashed voxel j where it is now (world: the place she is in). */
export function stashedAt(F, j, out = [0, 0, 0]) {
  return F.ship.toWorld(stashedQ(F, j), out);
}

/** A stashed voxel heated to T (°C): it, and so its neighbours, stepped by stepStashFire from now on. */
export function heatStashed(F, j, T) {
  const S = F.stash, D = S.data;
  if (!D.temp) return;
  D.temp[j] = Math.max(D.temp[j], T);
  if (D.skin) D.skin[j] = Math.max(D.skin[j], T);
  (S.hot ??= new Set()).add(j);
}

/**
 * A broken stashed voxel thrown out of her into the world she is in (sim/vessels.js's debris, as
 * a voxel launched from the grid): from where it is in her now, with her motion there, along the
 * shot's way d (world; none: out every way) at ~s m/s; still hot or burning as it was.
 */
export function throwStashed(sim, F, j, d, s) {
  const w = sim.world;
  if (!w.debris) return null;
  const D = F.stash.data;
  const q = stashedQ(F, j);
  const p = F.ship.toWorld(q);
  if (p[0] < 0 || p[2] < 0 || p[0] >= w.size[0] || p[2] >= w.size[2] || p[1] < 0) return null;
  const v0 = pointVelocity(F.ship.H, F.ship.body, q);
  const r = () => (sim.rand ? sim.rand() : simRandom()) - 0.5;
  const u = d ?? [r(), 0.5 + r() * 0.5, r()];
  const L = Math.hypot(u[0], u[1], u[2]) || 1;
  const v = [v0[0] + (u[0] / L + r() * 0.4) * s, v0[1] + (u[1] / L + 0.25 + r() * 0.4) * s, v0[2] + (u[2] / L + r() * 0.4) * s];
  const g = (k) => (D[k] ? D[k][j] : 0);
  const piece = {
    p, v, mat: g('mat'), temp: g('temp'), skin: g('skin'), fuel: g('fuel'), moist: g('moist'), melt: g('melt'), char: g('char'), tmax: g('tmax'),
    flags: g('flags') & ~(1 | 2 | 64), dens: g('dens') || 1, owner: -1,
    tint: D.tint ? [D.tint[j * 3], D.tint[j * 3 + 1], D.tint[j * 3 + 2]] : [128, 128, 128], age: 0, origin: -1, meshPiece: false,
  };
  w.debris.push(piece);
  return piece;
}

/**
 * Her stashed voxels as an engine chunk (physics/chunkFire.js): her voxels off the grid, their
 * neighbours as at her berth, where each is now through her frame; only the hot ones stepped, a
 * shot-away one an open face, under her waterline the sea.
 */
function stashChunk(F) {
  const S = F.stash;
  if (S.chunk) return S.chunk;
  const W = F.home.world;
  if (!S.at) {
    S.at = new Map();
    for (let j = 0; j < S.idx.length; j++) S.at.set(S.idx[j], j);
  }
  S.gone ??= new Uint8Array(S.idx.length);
  const n = S.idx.length;
  const nx = W.nx, nxy = W.nx * W.ny;
  const N6 = [1, -1, nx, -nx, nxy, -nxy];
  const nbr = new Int32Array(6 * n).fill(-1);
  for (let j = 0; j < n; j++)
    for (let f = 0; f < 6; f++) {
      const k = S.at.get(S.idx[j] + N6[f]);
      if (k != null) nbr[6 * j + f] = k;
    }
  S.chunk = {
    B: { n, s: S.data },
    h: W.h,
    nbr,
    active: S.hot,
    gone: S.gone,
    toAir: false,
    // (her timbers' faces as the grid's, the flames running along her planking)
    skin: 'grid',
    flameFlux: 25e3,
    place: (j, out) => F.ship.toWorld(stashedQ(F, j), out),
    // (under her waterline: the sea)
    wet: (j) => stashedQ(F, j)[1] < 0.2,
  };
  return S.chunk;
}

/**
 * A fire aboard her under way, on her stashed voxels: the engine's fire on voxels off the grid
 * (physics/chunkFire.js stepChunkFire, as a chunk in flight burns), her way through the air its
 * draught. Her burning is listed (F.fireAboard: voxels, F.fireHRR W) and put into the world she
 * is in as a heater over it, moved with her (its hot air, its smoke). Her berth gets the state as
 * it is: a fire still burning goes on in her voxels there.
 */
export function stepStashFire(sim, F, dt) {
  const S = F.stash, D = S.data;
  if (!D.temp || !D.skin || !D.flags || !S.hot?.size) return;
  const c = stashChunk(F);
  c.speed = F.ship.state?.speed ?? 0;
  const r = stepChunkFire(sim, c, dt);
  const burning = r.burning, hrr = r.q;
  const was = F.fireAboard ?? 0;
  F.fireAboard = burning;
  F.fireHRR = hrr;
  const w = sim.world;
  if (burning && !was) w.events?.push({ type: 'frigateFire', time: w.time ?? 0, name: `fire aboard the frigate under way (${burning} burning)` });
  if (!burning && was) w.events?.push({ type: 'frigateFire', time: w.time ?? 0, name: 'the fire aboard the frigate is out' });
  // (its heat and smoke in the world she is in: a heater over the middle of it, moved with her)
  if (burning && w.heaters) {
    const p = r.mid;
    const inside = p[0] > 0 && p[2] > 0 && p[0] < w.size[0] && p[2] < w.size[2] && p[1] < w.size[1];
    let H = F.fireHeater;
    if (!inside) {
      if (H) H.until = -1;
      F.fireHeater = null;
    } else {
      if (!H || !w.heaters.includes(H)) {
        H = F.fireHeater = { pos: p, power: hrr, radius: 0.4, height: 1.2, on: true, until: (w.time ?? 0) + 1, temporary: true, frigateFire: true };
        w.heaters.push(H);
      }
      H.pos = [p[0], p[1] - 0.4, p[2]];
      H.power = hrr;
      H.until = (w.time ?? 0) + 1;
    }
  } else if (F.fireHeater) {
    F.fireHeater.until = -1;
    F.fireHeater = null;
  }
}

// ------------------------------------------------------------------ the other weapons on her hull under way

/** The nearest of the ships under way a ray meets (world: from, unit d, up to L m): { F, t, p, H } or null. */
export function shipRay(w, from, d, L) {
  let best = null;
  for (const F of w.frigates ?? []) {
    if (F.mode === 'berth' || F.wreck) continue;
    const H = hullHit(F, from, [from[0] + d[0] * L, from[1] + d[1] * L, from[2] + d[2] * L]);
    if (!H) continue;
    const t = Math.hypot(H.p[0] - from[0], H.p[1] - from[1], H.p[2] - from[2]);
    if (!best || t < best.t) best = { F, t, p: H.p, H };
  }
  return best;
}

/**
 * A rifle's (or a pistol's, a machine gun's) round at her hull under way (sim/wounds.js shoot):
 * it lodges in her planking (nothing broken: a ball in oak), the strike heard and listed.
 */
export function shipShot(sim, from, d, tMax, weapon = 'rifle') {
  const w = sim.world;
  const r = shipRay(w, from, d, tMax);
  // (through her canvas on its way: a hole in each sail's net it passes, src/vehicles/ship/sails.js)
  roundThroughSails(w, from, d, r ? r.t ?? Math.hypot(r.p[0] - from[0], r.p[1] - from[1], r.p[2] - from[2]) : tMax);
  if (!r) return null;
  r.F.hits = (r.F.hits ?? 0) + 1;
  r.F.roundsIn = (r.F.roundsIn ?? 0) + 1;
  w.events?.push({ type: 'bulletImpact', pos: r.p.slice(), n: r.H.n.slice(), material: 'oak', surface: 'wood', kind: 'hole', weapon, time: w.time ?? 0, ship: true });
  emitSound(w, { pos: r.p, loudness_dB: 85, kind: 'impact' });
  return r;
}

/** A round's way from `from` along unit d over L m through the sails of the ships near it (their nets, in each one's frame): holes. → how many sails. */
export function roundThroughSails(w, from, d, L, r = 0.006) {
  let n = 0;
  const to = [from[0] + d[0] * L, from[1] + d[1] * L, from[2] + d[2] * L];
  for (const F of w.frigates ?? []) {
    const s = F.ship;
    if (!s || F.wreck || s.clothLod === 'still') continue;
    // (nowhere near her rig: she is 46 m long, her trucks 45 m up)
    const b = s.body, mx = (from[0] + to[0]) / 2 - b.X, mz = (from[2] + to[2]) / 2 - b.Z;
    if (Math.hypot(mx, mz) > L / 2 + 45) continue;
    n += shotThroughSails(s.sails, s.toShip(from), s.toShip(to), r).length;
  }
  return n;
}

/**
 * A tank's round at her hull under way (sim/tankGun.js strike, hit.kind 'ship'): the long rod
 * through her as round shot (strikeUnderWay, its ~4.6 kg at its speed); the HE shell bursting at
 * her side (shipBlast). Returns { through } (the rod flies on with what it has left).
 */
export function shipRound(sim, g, hit, d, mass = 4.6) {
  if (g.kind === 'he') {
    shipBlast(sim, hit.p, 1.1, 1e7, 'a shell');
    return { through: false };
  }
  const ball = { p: hit.p.slice(), v: g.v.slice(), m: mass, from: g.id ?? 'tank' };
  const r = strikeUnderWay(sim, hit.ship, ball, hit.H);
  if (r.through) {
    g.p = ball.p;
    g.v = ball.v;
  }
  return r;
}

/**
 * A burst (a grenade, a shell; sim/explosions.js explode) at c of energy E (J): at a ship under
 * way within reach, her stashed voxels within ~0.25·∛(E/100 kJ) m of it broken and thrown, those
 * round them heated (alight within half again). A rocket's own strike is missileHitsHer's.
 */
export function shipBlast(sim, c, r, E, name = '') {
  const w = sim.world;
  if (name === 'rocket') return 0;
  const rb = Math.min(1.4, 0.25 * Math.cbrt(Math.max(0, E) / 1e5));
  let broke = 0;
  for (const F of w.frigates ?? []) {
    if (F.mode === 'berth' || F.wreck) continue;
    // (her rig: the lines it parts, a mast it breaks, the sails it tears: src/vehicles/ship/parts.js)
    blastAboard(sim, F, c, E);
    if (!F.stash) continue;
    const q = [0, 0, 0];
    if (!insideHull(F, c, q, rb + 0.3)) continue;
    const S = F.stash;
    const h = F.home.world.h;
    const rh = rb * 2;
    let n = 0;
    for (let x = -rh; x <= rh + 1e-6; x += h)
      for (let y = -rh; y <= rh + 1e-6; y += h)
        for (let z = -rh; z <= rh + 1e-6; z += h) {
          const dd = Math.hypot(x, y, z);
          if (dd > rh) continue;
          const j = stashCell(F, [q[0] + x, q[1] + y, q[2] + z]);
          if (j < 0) continue;
          if (dd < rb) {
            if (n < 14) throwStashed(sim, F, j, [x, y, z], 12);
            S.gone[j] = 1;
            n++;
          } else heatStashed(F, j, dd < rb * 1.5 ? (MATERIALS[S.data.mat[j]]?.ignitionTemp ?? 300) + 40 : 200);
        }
    F.ship.impulse(c, [0, -Math.sqrt(Math.max(0, E)) * 2, 0]);
    F.hits = (F.hits ?? 0) + 1;
    broke += n;
    w.events?.push({ type: 'frigateHit', pos: c.slice(), time: w.time ?? 0, name: `${name || 'a burst'} at the frigate under way (${n} broken)` });
  }
  return broke;
}

// ------------------------------------------------------------------ her voxels as built: what a repair puts back

const PATTERN_KEYS = ['mat', 'dens', 'flags', 'moist', 'fuel', 'paint', 'group'];

/**
 * Her voxels as the place built them (F.pattern: each one's cell and what it was: material, tint,
 * density, flags, moisture, fuel, paint), taken once at her berth: what the shipwrights put back
 * where shot broke her (refillHoles). ~3 MB for her ~260,000 voxels; the scan ~10 ms once.
 */
export function takePattern(w, F) {
  if (F.pattern || F.mode !== 'berth' || F.sim !== F.home) return F.pattern ?? null;
  const idx = [];
  for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === F.owner) idx.push(i);
  if (!idx.length) return (F.pattern = null);
  const P = { idx: Int32Array.from(idx), tint: new Uint8Array(idx.length * 3) };
  for (const k of PATTERN_KEYS) {
    const a = w[k];
    if (!a) continue;
    const d = (P[k] = new a.constructor(idx.length));
    for (let j = 0; j < idx.length; j++) d[j] = a[idx[j]];
  }
  for (let j = 0; j < idx.length; j++) for (let c = 0; c < 3; c++) P.tint[j * 3 + c] = w.tint[idx[j] * 3 + c];
  return (F.pattern = P);
}

/** How many of her voxels are missing (shot away; burnt through counts once it has gone): at her berth from the grid, under way from her stash. */
export function missingVoxels(F) {
  return holesOf(F).length;
}

/** Where her missing voxels are (her frame; at most `max` of them, spread over them): the shipwrights' stages go over the side there. */
export function holeSpots(F, max = 200) {
  const list = holesOf(F);
  const W = F.home.world;
  const B = F.mode === 'berth' ? F.ship.body : F.berthBody;
  const out = [];
  const step = Math.max(1, Math.floor(list.length / max));
  for (let k = 0; k < list.length; k += step) {
    const [x, y, z] = W.coords(F.pattern.idx[list[k]]);
    out.push(worldToShip(F.ship.H, B, W.center(x, y, z)));
  }
  return out;
}

function holesOf(F) {
  const P = F.pattern;
  if (!P) return [];
  const out = [];
  if (F.mode === 'berth') {
    const w = F.home.world;
    for (let j = 0; j < P.idx.length; j++) if (!w.mat[P.idx[j]]) out.push(j);
  } else if (F.stash?.gone) {
    const S = F.stash;
    if (!S.at) stashCell(F, [0, 0, 0]);
    for (let j = 0; j < P.idx.length; j++) {
      const k = S.at.get(P.idx[j]);
      if (k != null && S.gone[k]) out.push(j);
    }
  }
  return out;
}

/**
 * The shipwrights' work on her shot holes (src/world/transport/sea/shipyard.js): up to `max` of her missing
 * voxels put back as they were built (new timber: the air's heat, unburnt, uncharred), the
 * nearest to `near` (a point of her frame) first. At her berth into the grid; under way (at
 * anchor, the yard's launch out to her) into her stash. Returns how many.
 */
export function refillHoles(sim, F, max = Infinity, near = null) {
  const P = F.pattern;
  if (!P || !(max > 0)) return 0;
  let list = holesOf(F);
  if (!list.length) return 0;
  const W = F.home.world;
  if (near && list.length > max) {
    const B = F.mode === 'berth' ? F.ship.body : F.berthBody;
    const d = (j) => {
      const [x, y, z] = W.coords(P.idx[j]);
      const q = worldToShip(F.ship.H, B, W.center(x, y, z));
      return (q[0] - near[0]) ** 2 + (q[1] - near[1]) ** 2 + (q[2] - near[2]) ** 2;
    };
    list = list.map((j) => [d(j), j]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  }
  const n = Math.min(max, list.length);
  const amb = W.ambient ?? 15;
  if (F.mode === 'berth') {
    for (let k = 0; k < n; k++) {
      const j = list[k], i = P.idx[j];
      for (const key of PATTERN_KEYS) if (P[key] && W[key]) W[key][i] = P[key][j];
      W.flags[i] &= ~(8 | 16 | 2);
      for (let c = 0; c < 3; c++) W.tint[i * 3 + c] = P.tint[j * 3 + c];
      W.owner[i] = F.owner;
      W.temp[i] = amb;
      W.skin[i] = amb;
      W.char[i] = 0;
      W.hrr[i] = 0;
      W.melt[i] = 0;
      W.crack[i] = 0;
      W.coat[i] = 0;
      if (W.tmax) W.tmax[i] = 0;
    }
    W.listDirty = true;
    W.structureDirty = true;
    W.geomVersion++;
  } else {
    const S = F.stash, D = S.data;
    for (let k = 0; k < n; k++) {
      const j = list[k];
      const s = S.at.get(P.idx[j]);
      S.gone[s] = 0;
      for (const key of PATTERN_KEYS) if (P[key] && D[key]) D[key][s] = P[key][j];
      if (D.tint) for (let c = 0; c < 3; c++) D.tint[s * 3 + c] = P.tint[j * 3 + c];
      if (D.temp) D.temp[s] = amb;
      if (D.skin) D.skin[s] = amb;
      if (D.char) D.char[s] = 0;
      if (D.hrr) D.hrr[s] = 0;
      if (D.flags) D.flags[s] &= ~(8 | 16 | 2);
    }
  }
  F.refilled = (F.refilled ?? 0) + n;
  return n;
}

// ------------------------------------------------------------------ an order: in to the quay by herself

/**
 * Bring her in to a yard's quay by herself (a director's order: F.captain.order('quay', yard), or
 * the yard's Y.bringIn(ship)): her sailing master takes her to the anchorage off the quay's berth
 * (src/ai/commanders/sailingMaster.js: made sail if she lies under bare poles, home to its line, rounded up
 * and anchored there), then she is warped in alongside sideways on her warps (warpToBerth:
 * weighed, quayWarp). Alongside, the yard takes her in hand by itself if she is hurt. Not a ship
 * whose own voxels lie at another berth (they would be put back there): refused. Returns
 * { ok, phase } or { ok: false, reason }.
 */
export function toQuay(sim, F, yard = null) {
  const w = sim.world;
  const Y = yard ?? w.shipyard ?? w.shipyards?.[0] ?? null;
  if (!Y?.quayBerth) return { ok: false, reason: 'no quay here' };
  if (F.wreck) return { ok: false, reason: 'she is a wreck' };
  if (F.aground) return { ok: false, reason: 'she is aground' };
  const Q = Y.quayBerth();
  if (F.stash?.idx?.length && Math.hypot(F.berth.x - Q.x, F.berth.z - Q.z) > 3) return { ok: false, reason: 'her own berth is elsewhere' };
  if (F.mode === 'berth') return { ok: Math.hypot(F.berth.x - Q.x, F.berth.z - Q.z) < 3, phase: 'alongside', reason: 'she lies at her own berth' };
  F.berth = { x: Q.x, z: Q.z, yaw: Q.yaw };
  F.anchorage = { x: Q.anchorage[0], z: Q.anchorage[1] };
  F.demo = null;
  F.toQuay = { yard: Y, phase: F.mode === 'warping' ? 'warping' : 'sailing', t: 0 };
  if (F.mode === 'underWay') {
    const a = Q.anchorage;
    const anchored = Object.values(F.ship.anchors).some((q) => q.state === 'bottom');
    if (anchored && Math.hypot(F.ship.body.X - a[0], F.ship.body.Z - a[1]) < 250) {
      // (at anchor already, near enough: warped in from where she lies)
      F.voyage = null;
      warpToBerth(sim, F, 1.0);
      F.toQuay.phase = 'warping';
    } else {
      F.voyage ??= F.battle?.pilot ?? new Pilot(F.ship, { route: [a.slice()], anchorAt: a.slice(), crew: F.crew });
      F.voyage.goTo([a.slice()], { anchorAt: a.slice() });
    }
  }
  w.events?.push({ type: 'frigate', time: w.time ?? 0, name: 'the frigate is ordered in to the quay' });
  return { ok: true, phase: F.toQuay.phase };
}

function stepToQuay(sim, F, dt) {
  const T = F.toQuay;
  T.t += dt;
  if (T.phase === 'sailing') {
    // (struck, her own sailing master is not stepped by stepFrigates: here)
    if (F.struck && F.voyage) F.voyage.step(dt);
    if (F.voyage?.phase === 'anchored') {
      F.voyage = null;
      warpToBerth(sim, F, 1.0);
      T.phase = 'warping';
    }
  } else if (F.mode === 'berth') {
    F.toQuay = null;
    sim.world.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: 'the frigate alongside the quay' });
  }
}

// ------------------------------------------------------------------ the demonstration

/**
 * A turn round the bay and home: she gets under way, lets go an anchor and rides to it, then the
 * sailing master (src/ai/commanders/sailingMaster.js) weighs it, has her cast off the wind by her boats, sets
 * all plain sail and takes her round two marks across the wind (wearing between them), home to
 * her berth's line downwind of it, rounds her up head to wind and lets go; after `rest` s at
 * anchor she is warped back into her berth.
 *
 *   sailDemo(sim, F, { reach = 90, ride = 20, rest = 30, warp = 1.2 })   -> the Pilot (warp: m/s home)
 *   F.demo: { pilot, phase: 'sailing' | 'resting' | 'warping', t }
 */
export function sailDemo(sim, F, opts = {}) {
  const { reach = 90, ride = 20, rest = 30, warp = 1.2 } = opts;
  if (F.demo) return F.demo.pilot;
  getUnderWay(sim, F);
  // (refused: a fire aboard, F.refused)
  if (F.mode === 'berth') return null;
  const s = F.ship;
  // (the wind's way (u) and across it (n): the marks laid out across the wind, a little down it)
  const u = windHeading(sim.weather), n = [-u[1], u[0]];
  // (alongside a quay: warped off it to her anchorage first, sideways on her warps, before she lets go;
  // his marks and where he comes to anchor again are laid from there: src/world/transport/sea/shipyard.js gives F.anchorage)
  const A = F.anchorage ?? null;
  const O = A ?? F.berth;
  const at = (down, across) => [O.x + u[0] * down + n[0] * across, O.z + u[1] * down + n[1] * across];
  F.demo = { pilot: null, phase: A ? 'warpOff' : 'sailing', t: 0, rest, warp, off: A ? { from: [s.state.position[0], s.state.position[2]], u: 0, L: Math.max(1, Math.hypot(A.x - s.state.position[0], A.z - s.state.position[2])) } : null };
  // (the scene's routine stands its men down now, before the master's first order: crew.js DemoTask)
  if (F.crewDemo && !F.crewDemo.done) F.crewDemo.update();
  // his orders through her crew (src/ai/commanders/sailingMaster.js crewHands): the men act them out
  const crew = opts.crew === false ? null : F.crew ?? null;
  if (!crew && !A && s.anchors['bower.starboard'].state === 'stowed') s.letGo('bower.starboard', { scope: 30 });
  const pilot = new Pilot(s, { route: [at(0, reach), at(0.45 * reach, -0.9 * reach)], anchorAt: [O.x, O.z], ride, scope: 30, crew, letGo: true });
  F.demo.pilot = pilot;
  w0(sim).events?.push({ type: 'frigate', time: w0(sim).time ?? 0, name: 'the frigate makes a turn round the bay' });
  return pilot;
}
const w0 = (sim) => sim.world;

function stepDemo(sim, F, dt) {
  const D = F.demo;
  D.t += dt;
  if (D.phase === 'warpOff') {
    // off the quay sideways, her heading kept (a soft spring on a point that moves out to her anchorage)
    const W = D.off, A = F.anchorage, s = F.ship;
    W.u = Math.min(1, W.u + ((D.warp ?? 1.2) * dt) / W.L);
    s.hold = { x: W.from[0] + (A.x - W.from[0]) * W.u, z: W.from[1] + (A.z - W.from[1]) * W.u, yaw: F.berth.yaw, period: 25 };
    const p = s.state.position;
    if (W.u >= 1 && Math.hypot(A.x - p[0], A.z - p[2]) < 6) {
      s.hold = null;
      D.phase = 'sailing';
      D.t = 0;
    }
  } else if (D.phase === 'sailing') {
    D.pilot.step(dt);
    if (D.pilot.phase === 'anchored') {
      D.phase = 'resting';
      D.t = 0;
    }
  } else if (D.phase === 'resting') {
    if (D.t > D.rest) {
      D.phase = 'warping';
      warpToBerth(sim, F, D.warp);
    }
  } else if (F.mode === 'berth') F.demo = null;
}

/**
 * The place of a world she is in (main.js followShip): zones { name: { origin, world: { size } } },
 * the one she is in now (here), her position p in the world's frame. Still inside the one she is
 * in: it; else the open-air place whose box she has come 2 m into (her own first); in none of
 * them (the open sea between them): the one she is in. Returns its name.
 */
export function shipPlaceAt(zones, here, p, home = null) {
  const inBox = (z, m) => {
    const o = z?.origin;
    if (!o || z.interior || z.indoor) return false;
    const s = z.world?.size ?? [0, 0, 0];
    return p[0] >= o[0] + m && p[0] <= o[0] + s[0] - m && p[2] >= o[2] + m && p[2] <= o[2] + s[2] - m;
  };
  if (inBox(zones[here], 0)) return here;
  if (home && home !== here && inBox(zones[home], 2)) return home;
  for (const [name, z] of Object.entries(zones)) if (name !== here && inBox(z, 2)) return name;
  return here;
}
