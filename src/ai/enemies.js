import { stepRound, lookMaxOf } from '../sim/neckTurn.js';
import { passable, plantCost } from '../sim/undergrowth.js';
import { voiceOf, vocalState } from '../audio/voice.js';
import { findSigns, followSigns, readable, hasSigns } from '../sim/tracking.js';
import { trackOrderStep, sceneTrackStep } from './tracker.js';
import { safeToWade } from '../sim/wading.js';
// (the noises a man makes moving: his own side's are nothing to look into)
const PEOPLE_NOISE = new Set(['footstep', 'creak', 'rustle', 'snap', 'swish', 'chop', 'slosh', 'bark', 'bubbles']);
import { raiseAlarm } from '../sim/alarms.js';
import { sightLine, perceive, senses, hears, eyeOf, beamsIn, wildCall, isDark, nightSightOf, NIGHT_EAR, noticePatch } from './perception.js';
import { patchOf, patchShow } from '../sim/bubblePatches.js';
import { stepLight } from './flashlight.js';
import { seeThrough } from './glass.js';
import { indoorsAt } from '../sim/surveil.js';
import { MATERIALS } from '../sim/materials.js';
import { groundAt } from '../sim/ground.js';
import { clothAhead } from '../sim/clothCut.js';
import { waterAt as waterBodyAt } from '../sim/waterBody.js';
import { toggleDoor } from '../sim/doors.js';
import { touchDoor, leanOn, followDoor } from '../sim/handContacts.js';
import { startDoorWalk, stepDoorWalk, pastDoor } from '../sim/doorWalk.js';
import { hitZone, wound, shoot } from '../sim/wounds.js';
import { drillHit } from '../sim/formations.js';
import { dangers, pickRoll, startRoll, stepRoll, worthRolling } from './evade.js';
import { impact, groundMaterial, bodyLanding } from '../sim/impact.js';
import { nextLeg, areaGoal, holdAt, paceOf, leashHolds, insideZone, outside } from './patrol.js';
import { clockHours } from '../sim/clock.js';
import { sideOf, hostile, PLAYER_SIDE } from './sides.js';
import { applyKit } from './loadout.js';
import { zoneHazard } from '../sim/zoneBodies.js';
import { STILL } from '../sim/timeZones.js';
import { steerBodies } from '../sim/bodies.js';
import { walkLattice } from '../sim/nav.js';
import { simRandom } from '../sim/rng.js';
import { tipPace } from '../sim/darts.js';
import { shieldAbsorb } from './bookMagic.js';
import { bargeBlocked, bargeSlowK, canBarge, sheetAhead } from '../sim/crush.js';
import { FAILURE } from '../sim/failure.js';

/**
 * Enemies: people in the building who do not want to be found.
 *
 *  - They walk on the voxel world (paths over the floors and stairs, step-up
 *    and drop limits), and their paths avoid hot and burning places: a cell's
 *    cost rises with the gas temperature and flames.
 *  - They see the player when there is a line of sight that is not blocked by
 *    walls or thick smoke, and hear noises (breaking glass, blasts, impacts,
 *    doors, the bow) within a range that depends on how loud they are.
 *  - Patrol → investigate noises → when they spot the player they use the
 *    room: they pick something flammable (paper, fabric, upholstery, wood,
 *    cables...) in a place that will draw the player in, light it, shout and
 *    pull back to hide. They flee from heat and smoke.
 *  - Heat, flames (they catch fire), arrows, blasts and falling debris hurt them.
 *  - Light: in the dark, a spot lit up by your lamp that they can see (and that no
 *    torch explains) makes them come and look; so does seeing the beam itself.
 *  - Doors: their paths go through doors they can open (not locked ones). They
 *    open a closed door when they reach it and mostly close it behind them.
 *  - A phoenix out of its cell (ai/phoenix.js): they see it by its own light, shout,
 *    and shoot at it when they do not see you.
 *  - Bubbles boiling up on the water (sim/waterBody.js, PLAN3 EO: a diver's breath, yours): a guard
 *    looking at that part of the surface notices the patch (ai/perception.js noticePatch: its size,
 *    how long it shows, the light, the surface, his alertness) and goes to the bank to look, his team
 *    told; seen again, he fires at it; he follows the diver's trail of patches as it moves on.
 */
const EYE = 1.6;
const R = 0.25;
// (his body's probes: his middle and a body's radius each way)
const PROBES = [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]];
const SPEED = 1.3;
const RUN = 2.6;
/** The deepest water a guard's route wades (m): deeper (a river's channel) it goes round, or not at all. */
const WADE_MAX = 0.6;
/**
 * Watching bubbles (PLAN3 EO): forgotten after `forget` s without a patch; a new bank to stand on once the trail moved `regoal` m;
 * fired at within `shoot` m; seen again (the burst's go-ahead) after a gap in his sight of it, or after `confirm` s watching
 * it without one (a guard standing still on the bank sees it all along: it never left his sight to be seen again).
 */
const PATCH_WATCH = { forget: 15, regoal: 4, shoot: 28, confirm: 1 };
const FUELS = new Set(['paper', 'fabric', 'foam', 'wood', 'cable', 'grass', 'leaves', 'twigs', 'deadWood', 'plastic', 'shingles']);

/** A man's floor (ai/enemies.js floorAt): sim/ground.js's rules, the vehicles stood on. */
const MAN_FLOOR = { through: 'plants', depth: 3, load: 250, from: 0 };

export class EnemyAI {
  constructor(sim) {
    this.sim = sim;
    this.player = null; // set each frame by the walk-through: { p: [x,y,z] feet, head }
    this.heardUpTo = 0;
    sim.hitEnemy = (p, type, g) => this.hit(p, type, g);
  }

  get world() {
    return this.sim.world;
  }

  solidAt(x, y, z) {
    const w = this.world;
    const i = w.voxelAt(x, y, z);
    if (i < 0 || w.mat[i] === 0) return !!w.ice && w.ice.seaBears(w, x, y, z, 250);
    // water is no floor; frozen over and thick enough to bear them well, its ice is
    if (MATERIALS[w.mat[i]].fluidity >= 0.95) return !!w.ice && w.ice.bearsAt(w, i, 250);
    // leaves and twigs: pushed aside, not a wall (sim/undergrowth.js; a bough is)
    if (passable(w, i)) return false;
    // planning a route: a door that can be opened is no wall
    if (this.passDoors && w.doorTag[i] && !w.doors[w.doorTag[i] - 1].locked) return false;
    // planning a run (a flight): a thin wall he can shoulder through at it is no wall (FEAT-363, sim/crush.js canBarge)
    if (this.passSheets && canBarge(w, i, this.passSheets.mass, this.passSheets.v)) return false;
    return true;
  }

  /**
   * The water standing over the ground at height y at (x, z): { depth, surface } (a lake's, a
   * river's, a flooded room's voxels; the open sea round an island or a ship), or null. Ice that
   * bears them is ground, not water (ai/squad.js wades and swims by it: ai/swim.js).
   */
  waterAt(x, z, y) {
    const w = this.world, h = w.h;
    // (the one water body, sim/ground.js waterAt, from his feet: up to the water's top over him)
    const W = waterBodyAt(w, x, z, { flow: false, puddles: false, from: y + h * 0.5 });
    let surface = W ? W.surface : -Infinity;
    // (a ship section's own sea, round her hull: not the water body's, sim/water.js)
    const s = w.sea;
    if (s?.ship && !w.vacuum && y < s.level) {
      const [x0, z0, x1, z1] = s.box ?? [0, 0, 0, 0];
      const i = w.voxelAt(x, y + h * 0.5, z);
      if (!(x > x0 && x < x1 && z > z0 && z < z1) && !(i >= 0 && w.mat[i] !== 0)) surface = Math.max(surface, s.level);
    }
    const depth = surface - y;
    return depth > 0.02 ? { depth, surface } : null;
  }

  /**
   * The highest step up a man takes in his stride: 0.45 m, or a voxel where the world is coarser
   * than that (the ground of a big place, 0.5 m voxels: a slope in steps of a voxel, not a wall).
   */
  stepUp() {
    return Math.max(0.45, this.world.h * 1.1);
  }

  /**
   * The floor under (x, z) within 3 m under `from` (null: none): sim/ground.js groundAt as a man
   * stands (a vehicle's roof, a tree's bough, a walk body's floor, ice that bears 250 kg; not the
   * leaves, twigs and tall grass he pushes through, nor a door he would open while planning).
   */
  floorAt(x, z, from) {
    const w = this.world, h = w.h;
    if (x < 0 || z < 0 || x >= w.size[0] || z >= w.size[2]) return null;
    const o = this.passDoors ? (this._floorDoorOpts ??= { ...MAN_FLOOR, skip: (i) => !!this.world.doorTag[i] && !this.world.doors[this.world.doorTag[i] - 1].locked }) : MAN_FLOOR;
    // (as his old search: by half voxels from `from` down while above from - 3 m, each a quarter voxel lower)
    o.from = from - h * 0.25;
    o.depth = (Math.ceil(6 / h) - 1) * h * 0.5 - 1e-9;
    return groundAt(w, x, z, o)?.y ?? null;
  }

  blocked(x, z, y) {
    const w = this.world;
    if (x < R || z < R || x > w.size[0] - R || z > w.size[2] - R) return true;
    // (a gravity zone he would float or be pinned in: not that way, sim/zoneBodies.js)
    if (w.gravityZones && zoneHazard(w, [x, y, z])) return true;
    // (from over the highest step he takes: in a coarse world the next voxel of ground up is a step, not a wall)
    const lo = w.h * 1.1 > 0.45 ? this.stepUp() + 0.05 : 0.45;
    for (let hy = y + lo; hy <= y + EYE + 0.15; hy += w.h)
      for (const [dx, dz] of PROBES) if (this.solidAt(x + dx, hy, z + dz)) return true;
    return false;
  }

  /**
   * Does something solid lie across the straight step from (x0, z0) to (x1, z1) on a floor at y, swept by his body's
   * probes (blocked's: his middle and a body's radius each way), at a knee's and a chest's height (failure.json
   * walk.crossHeights)? Looked at every three quarters of a voxel: a one-voxel sheet (plasterboard on a 0.1 m grid) that
   * blocked's probes miss at two lattice points, or its end he would brush going by (FEAT-363). A door he could open, a
   * sheet he could shoulder on a planned run are not (solidAt).
   */
  crosses(x0, z0, x1, z1, y) {
    const h = this.world.h, d = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.ceil(d / (h * 0.75));
    for (let k = 1; k < n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      for (const [dx, dz] of PROBES) for (const hy of FAILURE.walk.crossHeights) if (this.solidAt(x + dx, y + hy, z + dz)) return true;
    }
    return false;
  }

  /** How unpleasant is it to stand here (heat, flames, smoke)? 0 = fine. */
  hazard(x, y, z) {
    const w = this.world;
    const a = this.sim.airCellAt(x, y + 1.2, z);
    if (a < 0) return 0;
    // (tear gas: kept out of, unless they have their masks on: sim/gas.js)
    const gas = w.gas && !this.masked ? Math.min(4, (w.gas[a] / w.ah ** 3) * 1e6 * 0.4) : 0;
    return Math.max(0, (w.airT[a] - 45) / 25) + w.flame[a] * 25 + Math.min(3, (w.smoke[a] / w.ah ** 3) * 2000) + gas;
  }

  /**
   * A* over a 0.4 m grid on the floors, avoiding hazards. Returns a list of points or null. o.run { mass, v }: a run
   * (a flight) planned through the thin walls he can shoulder through at that speed (sim/crush.js canBarge).
   */
  path(from, to, maxNodes = 2500, o = null) {
    this.passDoors = true;
    this.passSheets = o?.run ?? null;
    try {
      return this.findPath(from, to, maxNodes);
    } finally {
      this.passDoors = false;
      this.passSheets = null;
    }
  }

  findPath(from, to, maxNodes) {
    // (the man's fine lattice and its one A*: sim/nav.js walkLattice; his floor, his body, the
    // water he keeps out of, what a step costs him are his: the heat, the smoke, the plants, wading)
    const w = this.world;
    // (the water at a point looked up once for both the keep and the cost)
    let wk = null, wv = null;
    const wetAt = (x, z, y) => {
      if (!(w.sea || w.rivers?.length)) return null;
      const k = x + ',' + z + ',' + y;
      if (k !== wk) (wk = k), (wv = this.waterAt(x, z, y));
      return wv;
    };
    // (on a fine grid a one-voxel sheet can fall between his points' probes: each step looked along for it, FEAT-363)
    const WK = FAILURE.walk;
    const cross = w.h < WK.crossFinerThan ? (x0, z0, x1, z1, y) => this.crosses(x0, z0, x1, z1, y) : null;
    return walkLattice(from, to, {
      step: 0.4,
      cross,
      maxNodes,
      stepUp: this.stepUp(),
      drop: 1.2,
      floorAt: (x, z, f) => this.floorAt(x, z, f),
      blocked: (x, z, y) => this.blocked(x, z, y),
      keep: (x, z, y) => {
        // (water whose current would sweep him off: not crossed, sim/wading.js)
        if (w.rivers?.length && !safeToWade(w, x, z, y)) return false;
        // (standing water: waded only where it is shallow, and walked round if they can; over
        // the waist, not on their round: a river is not forded, its banks are kept to)
        const wet = wetAt(x, z, y);
        return !(wet && wet.depth > WADE_MAX && !w.rivers?.length); // (running water: safeToWade has it)
      },
      // (thick undergrowth costs: it slows them, sim/undergrowth.js; water by its depth)
      cost: (x, y, z) => {
        const wet = wetAt(x, z, y);
        return this.hazard(x, y, z) + (w.trees?.length ? plantCost(w, x, y, z) : 0) + (wet ? 2 + 10 * wet.depth : 0);
      },
    });
  }

  /** Line of sight from a to b, voxel by voxel (ai/sight.js): blocked by solids and thick smoke. */
  sees(a, b, range = 22) {
    if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > range) return false;
    return this.sightLine(a, b);
  }

  /** The line from an eye to a point: walls (not doors he could open, planning) and thick smoke block it (ai/perception.js). */
  sightLine(a, b) {
    const w = this.world;
    return sightLine(w, a, b, { airCellAt: (x, y, z) => this.sim.airCellAt(x, y, z), door: this.passDoors ? (i) => w.doorTag[i] && !w.doors[w.doorTag[i] - 1].locked : null }).clear;
  }

  /**
   * What an eye makes out along a line, through glass as it is (ai/glass.js: dirty, frosted,
   * misted, a blind or a curtain, the light either side): { clear, trans, glass }. For noticing
   * (perceive); `sightLine` stays the plain test (a shot, a path).
   */
  seeLine(a, b) {
    const w = this.world;
    return seeThrough(w, a, b, { airCellAt: (x, y, z) => this.sim.airCellAt(x, y, z), indoors: (p) => indoorsAt(this.sim, p), door: this.passDoors ? (i) => w.doorTag[i] && !w.doors[w.doorTag[i] - 1].locked : null });
  }

  /**
   * Does guard e notice the player (ai/perception.js: his eye, his senses: 22 m by default and his
   * experience; over a moment, sooner close; a light on shows you from further in the dark)?
   */
  spots(e, pl, dt) {
    const w = this.world;
    const r = perceive(e, pl, dt, { now: w.time, eye: eyeOf(e), at: pl.head, prof: senses(e, 'guard'), los: (a, b) => this.seeLine(a, b), world: w, darkCounts: true, beams: beamsIn(w) });
    return r.seen;
  }

  /**
   * A guard's light (ai/flashlight.js): on where it is dark round him (night, a cellar, the power
   * cut; not under a lamp) unless he has night vision (kit.nvg) or is told to keep dark
   * (e.noLight, flashlight: false). It lights what he looks at (he sees by it: beamsIn) and shows
   * him from far off. Looked at once a second; the beam follows his eyes every step.
   */
  guardLight(e, head, dt) {
    const w = this.world;
    if (w.time >= (e.lightCheckT ?? -Infinity)) {
      e.lightCheckT = w.time + 1;
      e.inDark = isDark(w, head);
      e.wantLight = !e.noLight && e.flashlight !== false && nightSightOf(e) == null && e.inDark;
    }
    if (!e.wantLight && !e.lightOn && !e.torchOut && !e.torchAct) return;
    stepLight(e, !!e.wantLight, dt);
  }

  /**
   * The guards of one post (one group in the scene: the same patrol) go as a team, as soldiers
   * do: one leads, the others follow in file along the way he went, ~3.5 m apart (not
   * bunched: one burst, one grenade would get them all), and when the leader goes to look at
   * something the others hold back at that distance and cover him. Each for himself when
   * shot at, fleeing, or seeing you (they fire from where they are).
   */
  teamOf(e) {
    if (!this.teams || this.teamsN !== this.world.enemies.length) {
      this.teamsN = this.world.enemies.length;
      this.teams = new Map();
      for (const g of this.world.enemies) {
        if ((g.squad && !g.guard) || g.civilian || g.boatPatrol) continue;
        // the same patrol area; or (no area) posted within 4 m of one of the team
        const near = !g.area && [...this.teams].find(([k, t]) => k.startsWith('@') && t.some((o) => Math.hypot(o.home[0] - g.home[0], o.home[2] - g.home[2]) < 4 && Math.abs(o.home[1] - g.home[1]) < 1.5));
        const key = g.area ? JSON.stringify(g.area.corners.map((c) => c.map((v) => Math.round(v * 2)))) : near ? near[0] : `@${g.home.map((v) => v.toFixed(1)).join(',')}`;
        if (!this.teams.has(key)) this.teams.set(key, []);
        this.teams.get(key).push(g);
        g.teamKey = key;
      }
    }
    return this.teams.get(e.teamKey) ?? [e];
  }

  /**
   * Every guard team is a fire team, the same agents as the soldiers (ai/squad.js): the
   * leader is its commander, then a gunner and riflemen, under a call sign. While nothing is
   * going on they patrol here (in file, doors, the round); once the team sees you, hears
   * something or is sent to look, the squad AI has them (cover, bounds, radio, grenades),
   * and they come back here when it is over. Heat, fire and a dragon still make them run.
   */
  enlist() {
    const w = this.world;
    if (this.enlistedN === w.enemies.length) return;
    this.enlistedN = w.enemies.length;
    // (an actor is no guard: sim/acts.js has him, library/models/actor.json; nor a city's resident: src/world/life/life.js)
    // (nor the helmsman of a boat on patrol: sim/boatPatrol.js has him; nor a man of a formation: sim/formations.js,
    // its drill his orders; 139 of them in squads of four took half a second a step, PLAN3 EM)
    const free = w.enemies.filter((g) => !g.squad && !g.actor && !g.catapultCrew && !g.throwPair && !g.fightPair && !g.wallRunner && !g.clothWalk && !g.civilian && !g.boatPatrol && !g.drill);
    if (!free.length) return;
    for (const g of free) g.guard = true;
    this.teams = null;
    const used = new Set(w.enemies.filter((g) => g.unit).map((g) => g.unit));
    const CALL = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet', 'Kilo', 'Lima'];
    const done = new Set();
    for (const g of free) {
      const team = this.teamOf(g);
      if (done.has(team)) continue;
      done.add(team);
      let unit = team.find((m) => m.unit)?.unit;
      if (!unit) {
        unit = CALL.find((c) => !used.has(c)) ?? `Team ${used.size + 1}`;
        used.add(unit);
      }
      const roles = new Set(team.filter((m) => m.squad).map((m) => m.squad));
      let n = 0;
      for (const m of team) {
        if (m.squad) continue;
        const role = ['CMD', 'MG', 'R1', 'R2'].find((r) => !roles.has(r)) ?? (n++ % 2 ? 'R2' : 'R1');
        roles.add(role);
        m.squad = role;
        // guards: the leader has seen action, the others are regulars or fresh; no plates
        m.skill ??= role === 'CMD' ? 'veteran' : n % 3 === 2 ? 'recruit' : 'regular';
        m.armour ??= false;
        m.unit = unit;
        m.guardCtl = true;
        // (a loadout from the scene, library/models/enemy.json: his load sets his pace on patrol too, ai/loadout.js)
        if (m.kit) applyKit(m);
      }
    }
  }

  /**
   * A follower's place at a halt (ai/patrol.js `halt`): n spots on a ring of 4 m round the leader,
   * evenly round it, half a step either side of the way he came (none straight ahead or behind:
   * the file is not walked through him); a spot in deep water or in something solid moves round
   * the ring till it is clear. Each follower, in the file's order, takes the free one nearest him.
   * Kept for the halt (leader.holdT0).
   */
  haltSpot(leader, e, rank, n) {
    if (e.halt?.t0 === leader.holdT0 && e.halt.leader === leader) return e.halt.p;
    let H = leader.haltRing;
    if (!H || H.t0 !== leader.holdT0) {
      const a0 = leader.holdYaw ?? leader.yaw ?? 0;
      const R0 = 4, m = Math.max(1, n);
      const pts = [];
      for (let i = 0; i < m; i++)
        for (let k = 0; k < 8; k++) {
          const a = a0 + (2 * Math.PI * (i + 0.5)) / m + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4 / m);
          const x = leader.p[0] + Math.sin(a) * R0, z = leader.p[2] + Math.cos(a) * R0;
          const y = this.floorAt(x, z, leader.p[1] + 1);
          if (y == null || this.blocked(x, z, y)) continue;
          const wet = this.waterAt(x, z, y);
          if (wet && wet.depth > 0.2) continue;
          pts.push([x, y, z]);
          break;
        }
      H = leader.haltRing = { t0: leader.holdT0, pts, taken: new Set() };
    }
    let best = -1;
    H.pts.forEach((q, i) => {
      if (H.taken.has(i)) return;
      if (best < 0 || Math.hypot(q[0] - e.p[0], q[2] - e.p[2]) < Math.hypot(H.pts[best][0] - e.p[0], H.pts[best][2] - e.p[2])) best = i;
    });
    if (best >= 0) H.taken.add(best);
    e.halt = { t0: leader.holdT0, leader, p: best >= 0 ? H.pts[best].slice() : leader.p.slice() };
    return e.halt.p;
  }

  /** Where a follower should be: on the leader's track, gap metres behind him. */
  trailPoint(leader, gap) {
    const tr = leader.trail;
    if (!tr?.length) return null;
    let d = Math.hypot(leader.p[0] - tr[tr.length - 1][0], leader.p[2] - tr[tr.length - 1][2]);
    for (let k = tr.length - 1; k > 0; k--) {
      const s = Math.hypot(tr[k][0] - tr[k - 1][0], tr[k][2] - tr[k - 1][2]);
      if (d + s >= gap) return tr[k - 1].slice();
      d += s;
    }
    return tr[0].slice();
  }

  step(dt) {
    const w = this.world;
    const pl = this.player;
    // new noises since last time
    const noises = w.noises.filter((e) => e.time >= this.heardUpTo && !wildCall(e)); // (not the wild's calls: ai/perception.js)
    this.heardUpTo = w.time;
    if (w.noises.length > 200) w.noises.splice(0, w.noises.length - 100);
    this.enlist();
    const dtAll = dt;
    for (const e of w.enemies) {
      // (in a time zone: his own step, sim/timeZones.js; held in stasis. Afloat in a gravity zone: sim/zoneBodies.js has him)
      const dt = e.timeRate === undefined ? dtAll : dtAll * e.timeRate;
      if (e.zoneFloat || dt < dtAll * STILL) continue;
      if (e.dead || (e.squad && !e.guard)) continue; // a soldiers' fire team has only its squad AI (ai/squad.js)
      if (e.rope) continue; // on a rope or a cable: ai/rope.js has him
      if (e.mount) continue; // on a horse, in a howdah: sim/mounts.js has him (and drops him when he is thrown)
      if (e.gateTask || e.actTask || e.actor || e.catapultCrew || e.boarding || e.alighting || e.throwBack || e.tkHeld || e.ejected) continue; // (getting into a car, thrown from one: sim/occupants.js) a sentry gone to work the gate (sim/gates.js has him till it is down again); an act of his own (sim/acts.js)
      if (e.climber || e.throwPair || e.fightPair || e.wallRunner || e.clothWalk) continue; // (a fight pair: sim/closeCombat.js stepFightPairs; a man on his round through cloth: sim/clothCut.js)
      if (e.bodyCtl) continue; // (alight: running, then rolling: sim/bodyHarm.js has him) // (a scene's climber, a sparring pair: sim/climbers.js, sim/thrown.js have them, their place and facing too)
      // a combat roll under way (ai/evade.js): carried along it (one the dragon's snatch started, it carries him itself)
      if (e.trav && (!e.squad || e.guardCtl)) {
        if (e.trav.ext) continue;
        if (!e.trav.roll) e.trav = null; // (a vault the squad AI had him in when it let him go)
        else {
          const kind = e.trav.kind;
          if (stepRoll(e, dt, (x, z) => this.floorAt(x, z, e.p[1] + 0.5)) && !e.dead) bodyLanding(this.sim, e, { speed: kind === 'diveProne' ? 3.2 : 2.4, roll: true, name: 'a roll' });
          continue;
        }
      }
      e.timer = (e.timer ?? 0) - dt;
      e.lureCooldown = (e.lureCooldown ?? 10 + simRandom() * 10) - dt;
      e.repath = (e.repath ?? 0) - dt;
      const head = [e.p[0], e.p[1] + EYE, e.p[2]];
      // --- hurt by heat and flames, catch fire
      const a = this.sim.airCellAt(e.p[0], e.p[1] + 1, e.p[2]);
      if (a >= 0) {
        const T = w.airT[a];
        if (T > 60) this.damage(e, ((T - 60) / 12) * dt);
      }
      // (catching fire, his clothes burning, the harm of it, his run and his roll: sim/bodyHarm.js)
      if (e.onFire > 0) e.state = 'flee';
      if (e.dead) continue;
      if ((e.stunnedUntil ?? 0) > w.time) {
        e.moving = e.aiming = false;
        continue;
      }
      // --- his light: in the dark a guard without night vision has his torch on (a team's men: ai/squad.js)
      if (!e.squad && !e.civilian) this.guardLight(e, head, dt);
      // --- senses
      // (you are not an enemy to a guard on your side: a blue team on its patrol, ai/sides.js)
      const seesPlayer = pl && hostile(sideOf(e), PLAYER_SIDE) && this.spots(e, pl, dt);
      if (seesPlayer) {
        e.lastSeen = pl.p.slice();
        if (!e.alerted) {
          e.alerted = true;
          w.events.push({ type: 'shout', pos: head, time: w.time, name: 'enemy', voice: voiceOf(e), vs: vocalState(e) });
          // (an alarm of his side near: he raises it: sim/alarms.js)
          if (w.alarms?.length) raiseAlarm(w, e);
        }
      }
      // on a bike (sim/cars.js boardCar: the bike carries him, its rider's lap or yours steers it):
      // no walking patrol, no route on foot (the motocross riders found each other's tyre tracks
      // and planned a walk after them every step: half the scene's time)
      if (e.onBike) continue;
      // a lit spot in the dark where nothing should be lit: someone is there with a lamp
      const L = this.lamp;
      if (L && (w.dark || isDark(w)) && w.time - L.time < 0.6 && !seesPlayer && !['lure', 'retreat', 'flee', 'engage'].includes(e.state) && !((e.lightCooldown ?? 0) > w.time)) {
        const sq = e.guard ? this.sim.squadFor?.(e.unit) : null;
        if (sq && this.suspiciousLight(e, head, L)) {
          // a guard tells his team: the commander sends two to look
          e.lightCooldown = w.time + 8;
          if (!sq.threat && !sq.inv) sq.investigate(L.spot, 'a light');
        } else if (!sq && this.suspiciousLight(e, head, L)) {
          e.lightCooldown = w.time + 8;
          if (e.state !== 'investigate') w.events.push({ type: 'lightSeen', pos: head, time: w.time, name: 'enemy', voice: voiceOf(e), vs: vocalState(e) });
          e.state = 'investigate';
          e.goal = L.spot.slice();
          e.goal[1] = e.p[1];
          e.repath = 0;
        }
      }
      // bubbles boiling up on the water: someone under it (PLAN3 EO)
      e.bubbleShot = null;
      if (!seesPlayer && (w.bubblePatches?.length || e.bubbleWatch) && !['lure', 'retreat', 'flee'].includes(e.state)) this.watchWater(e, head, dt);
      // a fresh trail under his feet, not his own side's: he follows it to see who made it (the tracking core, FEAT-338:
      // sim/tracking.js; what he reads, his skill tree's Tracking; a man without a tree the trodden grass, sim/trails.js)
      if (!e.guard && w.time >= (e.trailT ?? 0) && !['investigate', 'lure', 'retreat', 'flee', 'chase', 'attack'].includes(e.state) && hasSigns(w) && readable(e).length) {
        e.trailT = w.time + 1.5;
        const ignore = (s) => s == null || s === e || (typeof s === 'object' && !hostile(sideOf(e), sideOf(s)));
        const t = findSigns(this.sim, e, e.p, { r: 2, ignore });
        if (t) {
          const f = followSigns(this.sim, e, t.p, { ignore, reach: 30 });
          e.state = 'investigate';
          e.goal = (f?.p ?? t.p).slice();
          e.goal[1] = e.p[1];
          e.repath = 0;
          w.events.push({ type: 'trailFound', pos: t.p.slice(), age: t.age, time: w.time, name: 'enemy', source: t.source ?? 'trail' });
        }
      }
      for (const n of e.guard ? [] : noises) { // a guard team hears as a squad (ai/squad.js)
        // heard (ai/perception.js): through walls less; where it was only roughly; far off, not worth a look
        if (['lure', 'retreat', 'flee'].includes(e.state) || n.kind === 'enemy' || n.kind === 'dragon' || n.source === e) continue;
        // (the footsteps of his own side's men: nothing to look into)
        if (PEOPLE_NOISE.has(n.kind) && n.source && typeof n.source === 'object' && !hostile(sideOf(e), sideOf(n.source))) continue;
        const prof = senses(e, 'guard');
        if (e.inDark) prof.hearing *= NIGHT_EAR; // (in the dark he listens the more)
        const heard = hears(e, n, { at: [e.p[0], e.p[1] + 1.6, e.p[2]], prof, solid: (x, y, z) => this.solidAt(x, y, z) });
        if (heard && heard.d <= prof.investigate) {
          e.state = 'investigate';
          e.goal = (this.blocked(heard.p[0], heard.p[2], e.p[1]) ? n.p : heard.p).slice();
          e.repath = 0;
          // an explosion: they run there, and search the place for a while
          if (n.kind === 'explosion') {
            e.urgent = true;
            e.searchAt = n.p.slice();
            e.searchUntil = w.time + 20;
          }
        }
      }
      // a grenade by him, a rocket coming, your rounds cracking past, a dragon on him: a roll out of it
      if (!e.squad || e.guardCtl) this.dodge(e);
      if (e.trav) continue;
      // --- danger first: get out of heat and smoke
      const hz = this.hazard(...e.p);
      let dragon = null;
      if (hz > 1) {
        e.state = 'flee';
        if (e.repath <= 0) {
          e.goal = this.coolerSpot(e.p);
          e.repath = 1.5;
          e.route = e.goal ? this.path(e.p, e.goal, 1200, { run: this.runOf(e) }) : null;
        }
      } else if ((dragon = this.sim.dragonAI?.threat(e.p))) {
        // a dragon close by: run (away from it, into cover if there is some)
        if (e.state !== 'flee' || e.repath <= 0) {
          if (e.state !== 'flee') w.events.push({ type: 'shout', pos: head, time: w.time, name: 'enemy', voice: voiceOf(e), vs: vocalState(e) });
          e.state = 'flee';
          e.goal = this.awayFrom(e.p, dragon, 10);
          e.repath = 1.5;
          e.route = this.path(e.p, e.goal, 1200, { run: this.runOf(e) });
        }
      } else if (e.hailShelter) {
        // big hail (sim/hail.js): run for the roof it found, and stay under it while it falls
        if (e.state !== 'flee') w.events.push({ type: 'shout', pos: head, time: w.time, name: 'hail', voice: voiceOf(e), vs: vocalState(e) });
        e.state = 'flee';
        if (Math.hypot(e.hailShelter[0] - e.p[0], e.hailShelter[2] - e.p[2]) < 0.4) e.goal = e.route = null;
        else if (e.repath <= 0 || !e.goal) {
          e.goal = e.hailShelter.slice();
          e.repath = 1.5;
          e.route = this.path(e.p, e.goal, 1200, { run: this.runOf(e) });
        }
      } else if (e.refuge && (e.refuge.until ?? Infinity) > w.time && !e.coverQuake) {
        // nature's forces (sim/nature.js): out of the buildings in a quake, up from a tsunami, away from a tornado
        if (e.state !== 'flee') w.events.push({ type: 'shout', pos: head, time: w.time, name: e.refuge.why ?? 'run', voice: voiceOf(e), vs: vocalState(e) });
        e.state = 'flee';
        if (Math.hypot(e.refuge.p[0] - e.p[0], e.refuge.p[2] - e.p[2]) < 0.6) e.goal = e.route = null;
        else if (e.repath <= 0 || !e.goal) {
          e.goal = e.refuge.p.slice();
          e.repath = 1.5;
          e.route = this.path(e.p, e.goal, 1200, { run: this.runOf(e) });
        }
      } else if (e.state === 'flee' && !(e.onFire > 0)) e.state = 'patrol';
      // his own tracking order (WP-TRACK2, ai/tracker.js): on the signs he was set on till they end or he finds whom he is after
      // (the scene's, library/models/enemy.json Tracking: whom, after how long; taken up when his signs are near)
      if (e.trackSpec && !e.trackOrder) sceneTrackStep(this, e);
      if (e.trackOrder && e.state !== 'flee' && trackOrderStep(this, e, dt, seesPlayer && (e.trackOrder.target == null || e.trackOrder.target === 'player' || !!e.trackOrder.target?.isPlayer))) continue;
      // a guard's team in action (a threat, or something to look into): the squad AI has him
      if (e.guard) {
        const sq = this.sim.squadFor?.(e.unit);
        // the guards' own trick, in a fight too: one of them slips off to light something that
        // draws you in (not the commander, unless he is alone), then pulls back and rejoins
        if (sq?.threat && seesPlayer && e.lureCooldown <= 0 && !['flee', 'lure', 'retreat'].includes(e.state)) {
          const team = this.teamOf(e).filter((g) => !g.dead);
          if ((e.squad !== 'CMD' || team.length === 1) && !team.some((g) => g.state === 'lure')) {
            const fuel = this.lureSpot(e, pl);
            if (fuel) {
              e.guardCtl = true;
              e.path = null;
              e.state = 'lure';
              e.fuel = fuel;
              e.goal = fuel.stand;
              e.repath = 0;
            } else e.lureCooldown = 5;
          }
        }
        // (a drawn patrol's leash, ai/patrol.js: too far out of it, he breaks off and goes back)
        if (sq && (sq.threat || sq.inv) && !['flee', 'lure', 'retreat'].includes(e.state) && !leashHolds(e, sq.threat ?? sq.inv?.p)) {
          if (e.guardCtl) {
            e.guardCtl = false;
            e.route = e.goal = e.follow = e.fuel = null;
            e.path = null;
            e.aiming = false;
          }
          e.state = sq.threat ? 'engage' : 'investigate';
          // (for the record: where he is going, and whether it is in a hurry)
          const inv = !sq.threat && sq.inv?.men.includes(e);
          e.goal = inv ? (e.cover ?? sq.inv.p).slice() : null;
          e.urgent = inv && !!sq.inv.urgent;
          const tr = (e.trail ??= []);
          const last = tr[tr.length - 1];
          if (!last || Math.hypot(last[0] - e.p[0], last[2] - e.p[2]) > 0.25) {
            tr.push(e.p.slice());
            if (tr.length > 120) tr.shift();
          }
          continue;
        }
        if (!e.guardCtl) {
          // over: back to the patrol (from wherever the fight left him)
          e.guardCtl = true;
          e.path = null;
          e.state = e.state === 'flee' ? 'flee' : 'patrol';
          e.goal = null;
          e.urgent = false;
          e.repath = 0;
          e.trail = [e.p.slice()];
        }
      }
      // --- decide
      if (e.state !== 'flee') {
        if (seesPlayer && !e.guard && e.lureCooldown <= 0 && e.state !== 'lure' && e.state !== 'retreat') {
          const fuel = this.lureSpot(e, pl);
          if (fuel) {
            e.state = 'lure';
            e.fuel = fuel;
            e.goal = fuel.stand;
            e.repath = 0;
          }
        }
        if (seesPlayer && e.state === 'patrol') {
          // keep away from the player
          const d = Math.hypot(pl.p[0] - e.p[0], pl.p[2] - e.p[2]);
          if (d < 8) {
            e.state = 'retreat';
            e.goal = this.awayFrom(e.p, pl.p, 10);
            e.repath = 0;
          }
        }
        // in a team: the leader decides where it goes; the others follow in file
        const team = this.teamOf(e);
        const leader = team.find((g) => !g.dead);
        const rank = team.filter((g) => !g.dead).indexOf(e);
        e.follow = null;
        if (rank > 0 && leader && ['patrol', 'investigate'].includes(e.state) && !['flee', 'retreat'].includes(leader.state) && !e.leashBack) {
          const gap = 3.5 * rank;
          const dl = Math.hypot(leader.p[0] - e.p[0], leader.p[2] - e.p[2]);
          e.follow = leader;
          e.state = leader.state === 'investigate' ? 'investigate' : 'patrol';
          e.urgent = leader.urgent;
          // (out of the patrol's area, the leader in it: after a pursuit, or behind a leader who
          // ran back in on the leash: not to hold out there, but to go to him, into it)
          const astray = !!e.area && e.state === 'patrol' && !this.inArea(e, e.p) && this.inArea(e, leader.p);
          // a halt on the round (ai/patrol.js `halt`): while the leader holds there, a ring of
          // sentries round him, each facing out (every other one down on a knee, resting)
          const stop = leader.holdLeg != null && leader.area?.mode === 'route' ? leader.area.stops?.[leader.holdLeg] : null;
          const spot = stop?.halt && e.state === 'patrol' && !astray && !leader.moving ? this.haltSpot(leader, e, rank, team.filter((g) => !g.dead).length - 1) : null;
          if (spot) {
            if (Math.hypot(spot[0] - e.p[0], spot[2] - e.p[2]) < 0.7) {
              e.goal = null;
              e.route = null;
              e.watch = [spot[0] + (spot[0] - leader.p[0]) * 2, spot[1], spot[2] + (spot[2] - leader.p[2]) * 2];
              e.holdStance = rank % 2 ? 'aim' : 'crouch';
            } else if (e.repath <= 0 || !e.route?.length) {
              e.goal = spot.slice();
              e.route = this.path(e.p, spot, 1500);
              e.repath = 2;
              e.watch = null;
            }
          } else if (dl <= gap + 0.3 && !astray) {
            // far enough behind: hold here, watching where he is going (covering him); the last
            // of three or more, the rear guard, watches the way they came
            const n = team.filter((g) => !g.dead).length;
            e.goal = null;
            e.route = null;
            e.watch = rank === n - 1 && n > 2 ? [2 * e.p[0] - leader.p[0], e.p[1], 2 * e.p[2] - leader.p[2]] : leader.goal ?? leader.p;
          } else if (e.repath <= 0 || !e.route?.length) {
            const tp = astray ? leader.p.slice() : this.trailPoint(leader, gap) ?? leader.p.slice();
            e.goal = tp;
            e.route = this.path(e.p, tp, 1500);
            e.repath = 1;
            e.watch = null;
          }
        }
        // the leader turning back the way they came, into the man behind him: the file turns
        // round (the last becomes the point, takes the way on; he falls in behind)
        if (rank === 0 && e.route?.length && ['patrol', 'investigate'].includes(e.state)) {
          const back = team.find((g) => g !== e && !g.dead && g.follow === e && Math.hypot(g.p[0] - e.p[0], g.p[2] - e.p[2]) < 4.5);
          const t = e.route[Math.min(1, e.route.length - 1)];
          if (back) {
            const ax = t[0] - e.p[0];
            const az = t[2] - e.p[2];
            const bx = back.p[0] - e.p[0];
            const bz = back.p[2] - e.p[2];
            const la = Math.hypot(ax, az);
            const lb = Math.hypot(bx, bz);
            if (la > 0.05 && lb > 0.05 && (ax * bx + az * bz) / (la * lb) > 0.6) {
              team.splice(team.indexOf(back), 1);
              team.unshift(back);
              back.follow = null;
              back.state = e.state;
              back.urgent = e.urgent;
              back.goal = e.goal;
              back.timer = e.timer;
              back.leg = e.leg;
              back.legDir = e.legDir; // (there and back: the way along it; ai/patrol.js)
              back.sweepI = e.sweepI;
              back.route = this.path(back.p, e.goal);
              back.repath = 3;
              back.trail = [back.p.slice()];
              e.goal = null;
              e.route = null;
            }
          }
        }
        // (WP-GROUPFLOW5: his group's graph has him go to a point or hold where he is: sim/groupFlows.js e.flowGo, on his
        // patrol and leading it; the file behind him follows as ever)
        const fg = e.state === 'patrol' && !e.follow ? e.flowGo : null;
        if (fg?.kind === 'hold') {
          e.goal = null;
          e.route = null;
          e.timer = 1;
        } else if (fg?.kind === 'move' && fg.to) {
          if (!e.goal || Math.hypot(e.goal[0] - fg.to[0], e.goal[2] - fg.to[2]) > 0.5) {
            e.goal = fg.to.slice();
            e.repath = 0;
          }
          e.timer = Math.max(e.timer, 1);
        } else if (e.state === 'patrol' && !e.follow && (!e.goal || e.timer <= 0)) {
          // (a leg of a drawn path that takes long, through thick undergrowth, over a bridge: planned
          // again, not skipped (a skipped one could leave the next across a river); given up only
          // after a few tries)
          if (e.goal && e.area?.mode === 'route' && e.area.stops && (e.legTries = (e.legTries ?? 0) + 1) < 5) e.timer = 30;
          else {
            e.goal = this.patrolGoal(e);
            e.timer = 6 + simRandom() * 6;
            e.legTries = 0;
          }
          e.repath = 0;
        }
        if (e.repath <= 0 && e.goal) {
          // (a leg at a run, his drawn path's: planned through the thin walls he can shoulder at that pace, as a flight
          // is; at a walk round them, his planner seeing them, FEAT-363 stage 4)
          const v = SPEED * (e.state === 'patrol' ? paceOf(e) : 1) * (e.speedFactor ?? 1) * (e.paceK?.walk ?? 1);
          e.route = this.path(e.p, e.goal, undefined, v >= FAILURE.body.bargeSpeed ? { run: { mass: e.mass ?? 80, v } } : null);
          e.repath = e.state === 'lure' ? 2 : 3;
        }
      }
      // --- arrived?
      const atGoal = !e.follow && e.goal && Math.hypot(e.goal[0] - e.p[0], e.goal[2] - e.p[2]) < 0.7;
      if (atGoal) {
        if (e.state === 'lure' && e.fuel) {
          // light it, shout to draw the player in, then pull back
          this.sim.ignite(e.fuel.p, 0.35);
          this.sim.addTorch(e.fuel.p, 4000, 12, 0.15);
          w.events.push({ type: 'enemyFire', pos: e.fuel.p, time: w.time, name: 'enemy' });
          w.noises.push({ p: e.fuel.p.slice(), loud: 25, time: w.time, kind: 'enemy' });
          e.lureCooldown = 40 + simRandom() * 20;
          e.state = 'retreat';
          e.goal = this.awayFrom(e.p, e.fuel.p, 10, pl?.p);
          e.fuel = null;
          e.repath = 0;
        } else if (e.state === 'investigate' && e.urgent && w.time < e.searchUntil) {
          // searching round the place of the blast
          const s = e.searchAt;
          const a = simRandom() * Math.PI * 2;
          const rr = 1 + simRandom() * 3.5;
          e.goal = [s[0] + Math.cos(a) * rr, e.p[1], s[2] + Math.sin(a) * rr];
          e.repath = 0;
        } else if (e.state === 'investigate' || e.state === 'retreat') {
          // back to the patrol area after a short look around
          e.state = 'patrol';
          e.urgent = false;
          e.timer = 3 + simRandom() * 3;
        } else if (e.state === 'patrol' && e.area?.mode === 'route' && !e.flowGo) {
          // a guard round: straight on to the next corner (a drawn path's waypoint may hold him
          // a while first, looking round, crouched; the end of a one-way path for good: ai/patrol.js)
          if (holdAt(e, e.area, w.time, clockHours(this.sim.weather))) e.timer = Math.max(e.timer, 1);
          else {
            e.goal = this.patrolGoal(e);
            e.timer = 30;
            e.legTries = 0;
            e.repath = 0;
          }
        }
      }
      // --- they fire back while they see you (or the escaped phoenix); otherwise walk along the route (limping if a leg is hit)
      const bird = !seesPlayer && e.state !== 'flee' ? this.sim.phoenixAI?.seenBy(head) : null;
      if (bird && !e.sawBird) w.events.push({ type: 'shout', pos: head, time: w.time, name: 'enemy', voice: voiceOf(e), vs: vocalState(e) });
      e.sawBird = !!bird;
      e.aiming = (seesPlayer && this.fireAt(e, pl, dt)) || (!!bird && this.fireAt(e, bird, dt)) || !!e.bubbleShot;
      // (on patrol: the pace of the drawn path's leg, or running back on the leash: ai/patrol.js)
      const pace = e.state === 'patrol' ? paceOf(e) : ((e.pace = null), 1);
      if (e.state !== 'patrol' || e.moving) e.holdStance = null;
      // (held at a waypoint of his round, standing easy: a hand on a wall or a railing beside him, if there is one:
      // sim/handContacts.js leanOn, AAA-23 stage 3; it lets go by itself as he walks on)
      if (e.state === 'patrol' && !e.moving && !e.aiming && e.holdLeg != null && !e.holdStance && !e.seated) leanOn(w, e);
      // (a door he pushed open: his hand kept on its leaf as it swings, till it stops or he has gone through:
      // sim/handContacts.js followDoor, AAA-23 stage 4)
      if (e.doorTouch) followDoor(w, e);
      const running = e.state === 'flee' || e.state === 'retreat' || (e.state === 'investigate' && e.urgent);
      // (his load: ai/loadout.js, with a loadout from the scene)
      // (a dart's tip in him: slowed by its share, a stumble now and then, sim/darts.js tipPace, FEAT-240)
      if (!e.aiming) this.move(e, dt, (running ? RUN : SPEED) * pace * (e.speedFactor ?? 1) * (running ? e.paceK?.run ?? 1 : e.paceK?.walk ?? 1) * (e.tips ? tipPace(e, w.time) : 1));
      this.closeBehind(e);
      const tr = (e.trail ??= []);
      const last = tr[tr.length - 1];
      if (!last || Math.hypot(last[0] - e.p[0], last[2] - e.p[2]) > 0.25) {
        tr.push(e.p.slice());
        if (tr.length > 120) tr.shift();
      }
      if (e.follow && !e.moving && !e.aiming && e.watch) {
        const want = Math.atan2(e.watch[0] - e.p[0], e.watch[2] - e.p[2]);
        let dy = want - e.yaw;
        while (dy > Math.PI) dy -= 2 * Math.PI;
        while (dy < -Math.PI) dy += 2 * Math.PI;
        e.yaw += Math.max(-3 * dt, Math.min(3 * dt, dy));
      }
      // (FEAT-360: what he is told to look at, past his head's, his small twist's and his eyes' reach: standing, he steps
      // round to face it; walking, his path's heading wins: sim/neckTurn.js stepRound)
      else if (!e.aiming) {
        const who = e.lookAtWho && !e.lookAtWho.gone && Array.isArray(e.lookAtWho.p) ? e.lookAtWho.p : null;
        const at = Array.isArray(e.lookAt) ? e.lookAt : who ? [who[0], who[1] + 1.6, who[2]] : null;
        if (at || e.stepTurn) stepRound(e, at, dt, lookMaxOf(e.looks?.face));
      }
    }
    // (no two bodies in one place: the shared step after everyone has moved, sim/bodies.js stepBodies)
  }

  /** Threatened (ai/evade.js dangers): roll out of it if he can (a guard on patrol, an enemy on his own). */
  dodge(e) {
    const w = this.world;
    if (e.trav || e.dead || (e.stunnedUntil ?? 0) > w.time) return false;
    for (const t of dangers(w, e)) {
      if (!worthRolling(e, t, simRandom, w.time)) continue;
      const pick = pickRoll(e, t, { solid: (x, y, z) => this.solidAt(x, y, z), floor: (x, z) => this.floorAt(x, z, e.p[1] + 0.5) });
      if (!pick) continue;
      startRoll(e, pick, w.time, { why: t.kind });
      e.aiming = false;
      if (t.kind === 'fire' && !e.alerted) {
        // shot at: he knows someone is there
        e.alerted = true;
        w.events.push({ type: 'shout', pos: [e.p[0], e.p[1] + EYE, e.p[2]], time: w.time, name: 'enemy', voice: voiceOf(e), vs: vocalState(e) });
      }
      return true;
    }
    return false;
  }

  /** Would a step to (x, z) take e into someone else's body? */
  crowded(e, x, z) {
    const pl = this.player;
    for (const o of this.world.enemies) {
      // (the men of his file waiting on him stand aside as he goes by, and he past his leader standing at a
      // halt: a file on a narrow bridge is no wall to itself)
      if (o === e || o.dead || o.follow === e || (e.follow === o && !o.moving)) continue;
      if (Math.abs(o.p[1] - e.p[1]) > 1.2) continue;
      const dn = Math.hypot(o.p[0] - x, o.p[2] - z);
      if (dn < 0.7 && dn < Math.hypot(o.p[0] - e.p[0], o.p[2] - e.p[2])) return true;
    }
    if (pl && Math.abs(pl.p[1] - e.p[1]) < 1.2) {
      const dn = Math.hypot(pl.p[0] - x, pl.p[2] - z);
      if (dn < 0.7 && dn < Math.hypot(pl.p[0] - e.p[0], pl.p[2] - e.p[2])) return true;
    }
    return false;
  }

  /** His run as a barge sees it: { mass, v } (failure.json body's mass when he has none; the AI's run). */
  runOf(e) {
    return { mass: e.mass ?? 80, v: RUN * (e.speedFactor ?? 1) * (e.paceK?.run ?? 1) };
  }

  move(e, dt, speed) {
    const route = e.route;
    e.moving = false;
    // (through a door by its handle at a walk, FEAT-456 WP-SKILLDOOR: sim/doorWalk.js has him till he is through; then
    // the route's points behind him dropped)
    if (e.doorWalk) {
      const plan = e.doorWalk;
      const r = stepDoorWalk(this.sim, e, dt, { open: (k) => (this.useDoor(k, true), this.world.doors[k]?.open), close: (k) => this.useDoor(k, false) });
      if (!r.done) return;
      if (route?.length) route.splice(0, Math.min(route.length - 1, pastDoor(this.world, plan, route)));
      // (left open: closed behind him as before when he is clear of it, most of the time, without the clip)
      e.openedDoor = r.left ? plan.k : -1;
      if (r.failed) e.repath = 0;
      return;
    }
    if (!route || !route.length) return;
    // (just through a wall: the speed it left him, a moment: sim/crush.js bargeBlocked)
    if (e.bargeSlow) speed *= bargeSlowK(e, this.world.time);
    let target = route[0];
    while (route.length > 1 && Math.hypot(target[0] - e.p[0], target[2] - e.p[2]) < 0.25) {
      route.shift();
      target = route[0];
    }
    const dx = target[0] - e.p[0];
    const dz = target[2] - e.p[2];
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return;
    // (in a gravity zone: a long stride in the light, slowed in the heavy, pinned: sim/zoneBodies.js)
    // (round the others on his way: sim/bodies.js steerBodies, the city crowd's velocity obstacles)
    // (cloth hanging in his way: drawn aside with a hand at a walk, barged through at a run, a tent's wall slit: sim/clothCut.js)
    if (this.world.lines?.length) speed *= clothAhead(this.sim, e, dt, { speed, yaw: Math.atan2(dx, dz) });
    const bent = steerBodies(this.world, e, dx / d, dz / d, speed, route[route.length - 1]);
    const s = Math.min(d, speed * dt * (e.gravGait ?? 1) * (bent ? bent[2] : 1));
    const nx = e.p[0] + (bent ? bent[0] : dx / d) * s;
    const nz = e.p[2] + (bent ? bent[1] : dz / d) * s;
    if (this.crowded(e, nx, nz)) return;
    const fy = this.floorAt(nx, nz, e.p[1] + 0.5);
    // (a one-voxel sheet can fall between blocked's probes, a body's radius apart: it is looked for along his step,
    // FEAT-363; at a run a little further, to shoulder it; a walker as far as his body's radius past his step, not past
    // the point he is making for: he stops short of it and plans again, round it)
    const ux = (nx - e.p[0]) / (s || 1), uz = (nz - e.p[2]) / (s || 1);
    const running = speed >= FAILURE.body.bargeSpeed;
    const sheet = sheetAhead(this.world, e.p, [ux, uz], running ? s + 0.35 : Math.min(d, s + FAILURE.walk.stopReach)) >= 0;
    if (sheet || fy === null || fy - e.p[1] > this.stepUp() || this.blocked(nx, nz, fy)) {
      // a thin wall in his way at a run (plasterboard, a pane, a 2 cm partition): shouldered through by the one
      // failure rule (sim/crush.js bargeBlocked: a hole his size, slower by its work, the event wallBroken); a
      // walker stops at it and goes round
      const B = fy !== null && fy - e.p[1] <= this.stepUp() ? bargeBlocked(this.sim, e, sheet ? [ux, uz] : [dx / d, dz / d], speed) : null;
      if (B?.through) {
        e.yaw = Math.atan2(dx, dz);
        e.moving = true;
        return;
      }
      // (a sheet he shouldered and that held, or one he has just tried: he stops at it and tries again; a walker
      // stops at it and plans again: his planner sees it now, walkLattice cross)
      if (sheet) {
        if ((B && !B.through) || !running) e.repath = 0;
        return;
      }
      // a closed door in the way: open it (unless it is locked)
      const k = this.doorAhead(e, nx, nz, dx / d, dz / d);
      // (at a walk, not alerted: up to it, his hand on its handle, pushed or pulled open by his side, walked through,
      // closed behind him or left: sim/doorWalk.js, FEAT-456; in a hurry he shoves it open as before)
      if (k >= 0 && !running && e.state !== 'flee' && !e.aiming && startDoorWalk(this.sim, e, k, { rand: simRandom })) return;
      if (k >= 0) {
        this.useDoor(k, true);
        e.openedDoor = k;
        touchDoor(this.world, k, e); // (his hand on it as he pushes it open: sim/handContacts.js, AAA-23)
        e.doorWait = 0.4; // the time it takes to push it open
        return;
      }
      // (the next point of his route, close by and clear itself, the way to it clipping an edge (a
      // step down off the side of a deck, a corner): he is there in that stride (a coarse place: its
      // voxels wider than the route's steps, no wall lies between two of them)
      if (this.world.h * 1.1 > 0.45 && d < 0.6 && target[1] != null && target[1] - e.p[1] <= this.stepUp() && e.p[1] - target[1] <= 1.2 && !this.blocked(target[0], target[2], target[1])) {
        e.p = [target[0], target[1], target[2]];
        e.yaw = Math.atan2(dx, dz);
        e.moving = true;
        e.walkPhase = (e.walkPhase ?? 0) + d * 4;
        return;
      }
      e.repath = 0; // something changed (a door closed, debris): plan again
      return;
    }
    if (e.doorWait > 0) {
      e.doorWait -= dt;
      return;
    }
    // (a step down eased as slowly as he falls there: the moon's pull, a slow drop)
    e.p = [nx, e.p[1] + (fy - e.p[1]) * Math.min(1, dt * 10 * (e.gravK !== undefined && fy < e.p[1] ? Math.sqrt(e.gravK) : 1)), nz];
    e.yaw = Math.atan2(dx, dz);
    e.moving = true;
    e.walkPhase = (e.walkPhase ?? 0) + s * 4;
  }

  /**
   * A guard watching the water (PLAN3 EO): the patches of bubbles boiling up on it (sim/waterBody.js
   * w.bubblePatches) of anyone not on his side, noticed only where he looks (ai/perception.js
   * noticePatch), looked at four times a second. Noticed: a shout, his team told (or he goes himself)
   * to the bank nearest it to look; the trail followed as the diver moves on (his newest patch);
   * seen again while he watches (or alerted already), he fires at it (fireAt, aimed just under the
   * surface; e.bubbleShot while he does). Forgotten after PATCH_WATCH.forget s without a patch of his.
   */
  watchWater(e, head, dt) {
    const w = this.world;
    e.bubbleLookT = (e.bubbleLookT ?? 0) + dt;
    const W0 = e.bubbleWatch;
    if (e.bubbleLookT >= 0.25) {
      const step = e.bubbleLookT;
      e.bubbleLookT = 0;
      const prof = senses(e, 'guard');
      const ctx = { now: w.time, eye: head, prof, world: w, beams: beamsIn(w), los: (a, b) => this.sightLine(a, b) };
      for (const P of w.bubblePatches ?? []) {
        if (!this.foreignBubbles(e, P.src)) continue;
        const r = noticePatch(e, P, step, ctx);
        if (!r.seen) continue;
        // (one trail at a time: another diver's patches noticed, but the one he watches kept while it is fresh)
        const cur = e.bubbleWatch;
        if (cur && cur.src !== P.src && w.time - cur.t < 3) continue;
        const was = cur?.src === P.src ? cur : null;
        e.bubbleWatch = was ?? { src: P.src, since: w.time, seenN: 0 };
        // (seen again: after a gap, or watched steadily for confirm s since he first saw it or last counted it)
        if (was && (w.time - was.t > 0.5 || w.time - (was.n0 ?? was.since) >= PATCH_WATCH.confirm)) (was.seenN++, (was.n0 = w.time));
        e.bubbleWatch.at = r.at;
        e.bubbleWatch.t = w.time;
        const seenBefore = (e.bubbleSeen ??= new Set()).has(P.src ?? P.id);
        if (!was && !seenBefore) {
          e.bubbleSeen.add(P.src ?? P.id);
          w.events.push({ type: 'bubblesSeen', pos: r.at.slice(), time: w.time, name: 'enemy' });
          w.events.push({ type: 'shout', pos: head, time: w.time, name: 'enemy' });
          (w.bubbleLog ??= []).push({ t: w.time, who: e.name ?? 'a guard', text: 'notices bubbles on the water', at: r.at.slice() });
        }
        break;
      }
    }
    const B = e.bubbleWatch;
    if (!B) return;
    // the trail: his newest patch, as long as it shows
    const P = patchOf(w, B.src);
    if (P && patchShow(P, w.time) > 0.1 && Math.hypot(P.x - B.at[0], P.z - B.at[2]) > 0.3) B.at = [P.x, P.s, P.z];
    if (w.time - B.t > PATCH_WATCH.forget) {
      e.bubbleWatch = null;
      if (e.lookAt === B.look) e.lookAt = null;
      return;
    }
    // eyes on it
    B.look = B.at;
    e.lookAt = B.at;
    // to the bank nearest it (his team sent, if he has one), again as it moves on
    if (!B.goal || Math.hypot(B.goal[0] - B.at[0], B.goal[2] - B.at[2]) > PATCH_WATCH.regoal) {
      B.goal = B.at.slice();
      const sq = e.guard ? this.sim.squadFor?.(e.unit) : null;
      if (sq) {
        if (!sq.threat) sq.investigate(this.bankNear(e, B.at), 'bubbles in the water');
      } else {
        e.state = 'investigate';
        e.goal = this.bankNear(e, B.at);
        e.goal[1] = e.p[1];
        e.repath = 0;
      }
    }
    // seen again (or he is alerted already) and fresh: a burst into it, just under the surface
    const fresh = P && patchShow(P, w.time) * (1 - (P.hide ?? 0)) > 0.15 && w.time - B.t < 1;
    // (fired here: a guard team's man in contact is the team's to move, not this loop's)
    if (fresh && (B.seenN >= 1 || e.alerted) && Math.hypot(B.at[0] - e.p[0], B.at[2] - e.p[2]) < PATCH_WATCH.shoot) {
      const T = { p: [B.at[0], B.at[1] - 1.5, B.at[2]], head: B.at, moving: false };
      if (this.fireAt(e, T, dt)) {
        e.bubbleShot = T;
        if (!B.fired) (w.bubbleLog ??= []).push({ t: w.time, who: e.name ?? 'a guard', text: 'fires into the bubbles', at: B.at.slice() });
        B.fired = true;
      }
    }
  }

  /** Bubbles not of his own side's (a diver of his, his own): the player's (the walk-through's bubbleSrc), a hostile man's, or nobody known. */
  foreignBubbles(e, src) {
    if (src == null) return true;
    if (src === e) return false;
    if (this.player && src === this.player.bubbleSrc) return hostile(sideOf(e), PLAYER_SIDE);
    if (this.world.enemies.includes(src)) return hostile(sideOf(e), sideOf(src));
    return true;
  }

  /** The dry ground nearest the water at `at`, along the way from e to it (where he can stand and look). */
  bankNear(e, at) {
    const dx = at[0] - e.p[0], dz = at[2] - e.p[2];
    const L = Math.hypot(dx, dz);
    if (L < 0.5) return e.p.slice();
    let best = e.p.slice();
    for (let s = 0; s <= L; s += 0.5) {
      const x = e.p[0] + (dx * s) / L, z = e.p[2] + (dz * s) / L;
      const W = waterBodyAt(this.world, x, z, { flow: false, puddles: false });
      if (W && W.depth > WADE_MAX) break;
      best = [x, e.p[1], z];
    }
    return best;
  }

  /** Can e see the spot the lamp lights up, and is it a place that should be dark? */
  suspiciousLight(e, head, L) {
    const w = this.world;
    const s = L.spot;
    const d = Math.hypot(s[0] - head[0], s[1] - head[1], s[2] - head[2]);
    if (d > 18) return false;
    // a spot lit anyway (a lamp, a fire, a flood light, the day) is no strange light
    if (!isDark(w, s)) return false;
    // torches light their surroundings anyway
    for (const ht of w.heaters) if (ht.light && ht.on && Math.hypot(ht.pos[0] - s[0], ht.pos[1] - s[1], ht.pos[2] - s[2]) < 2.5) return false;
    // the spot is on the player (lighting your own feet does not count as a strange light)
    const pl = this.player;
    if (pl && Math.hypot(pl.p[0] - s[0], pl.p[2] - s[2]) < 0.8) return false;
    // they look at it (a little in front of the surface, towards them)
    const k = 0.2 / Math.max(0.2, d);
    const p = [s[0] + (head[0] - s[0]) * k, s[1] + (head[1] - s[1]) * k, s[2] + (head[2] - s[2]) * k];
    return this.sees(head, p);
  }

  /** A closed, unlocked door right in front of e (moving along dx, dz), or -1. */
  doorAhead(e, nx, nz, dx, dz) {
    const w = this.world;
    for (let ahead = 0; ahead <= 0.6; ahead += w.h)
      for (const hy of [0.8, 1.3])
        for (const side of [0, R, -R]) {
          const i = w.voxelAt(nx + dx * ahead - dz * side, e.p[1] + hy, nz + dz * ahead + dx * side);
          if (i < 0 || !w.mat[i] || !w.doorTag[i]) continue;
          const k = w.doorTag[i] - 1;
          const door = w.doors[k];
          if (!door.open && !door.locked) return k;
        }
    return -1;
  }

  /** Close the door e came through once e is clear of it (most of them do; nobody else in the doorway). */
  closeBehind(e) {
    const k = e.openedDoor;
    if (k === undefined || k < 0) return;
    const d = this.world.doors[k];
    if (!d.open) {
      e.openedDoor = -1;
      return;
    }
    const clear = (p) => Math.hypot(p[0] - d.center[0], p[2] - d.center[2]) > 1.3;
    if (!clear(e.p)) return;
    e.openedDoor = -1;
    if (simRandom() > 0.8) return; // left open
    if (this.world.enemies.some((o) => !o.dead && !clear(o.p))) return;
    if (this.player && !clear(this.player.p)) return;
    this.useDoor(k, false);
  }

  /** Open / close a door. Its sound is theirs: the others do not come to look. */
  useDoor(k, open) {
    const w = this.world;
    if (!toggleDoor(this.sim, k, open)) return;
    const n = w.noises[w.noises.length - 1];
    if (n?.kind === 'door') n.kind = 'enemy';
  }

  /** Next place to walk to on patrol: around home, a random spot in the area, or the next corner of the round. */
  patrolGoal(e) {
    const a = e.area;
    if (!a) return [e.home[0] + (simRandom() - 0.5) * 12, e.home[1], e.home[2] + (simRandom() - 0.5) * 12];
    const c = a.corners;
    if (a.mode === 'route') {
      // (in order: round, there and back, or one way: ai/patrol.js)
      e.leg = nextLeg(e, a);
      // (a drawn path's waypoints are at the height of where it starts: over rising or falling
      // ground, the ground's height there, within 3 m of it either way)
      const q = c[e.leg].slice();
      const fy = this.floorAt(q[0], q[2], q[1] + 3) ?? this.floorAt(q[0], q[2], q[1]);
      if (fy != null) q[1] = fy;
      return q;
    }
    // a drawn area (any polygon): a random spot in it, or the next of its sweep
    if (a.poly) return areaGoal(e, a);
    // a random point in the (possibly rotated) rectangle
    const u = simRandom();
    const v = simRandom();
    return [0, 1, 2].map((k) => c[0][k] + (c[1][k] - c[0][k]) * u + (c[3][k] - c[0][k]) * v);
  }

  /** Is p inside the enemy's patrol area (or near home)? */
  inArea(e, p) {
    const a = e.area;
    if (!a) return Math.hypot(p[0] - e.home[0], p[2] - e.home[2]) < 8;
    const z = insideZone(a, p);
    if (z !== null) return z; // (a drawn area or zone: ai/patrol.js)
    // (a route of fewer than four points, no zone: near its path, as near home; it read a corner it has not: FEAT-480)
    if (!(a.corners?.length >= 4)) return outside(a, p) < 8;
    const [c0, c1, , c3] = a.corners;
    const ux = c1[0] - c0[0];
    const uz = c1[2] - c0[2];
    const vx = c3[0] - c0[0];
    const vz = c3[2] - c0[2];
    const dx = p[0] - c0[0];
    const dz = p[2] - c0[2];
    const s = (dx * ux + dz * uz) / (ux * ux + uz * uz || 1);
    const t = (dx * vx + dz * vz) / (vx * vx + vz * vz || 1);
    return s >= -0.05 && s <= 1.05 && t >= -0.05 && t <= 1.05;
  }

  /** Something flammable, reachable, that will draw the player in (not on top of them). */
  lureSpot(e, pl) {
    const w = this.world;
    let best = null;
    let bs = Infinity;
    const h = w.h;
    for (let k = 0; k < w.solidCount; k += 3) {
      const i = w.solids[k];
      const M = MATERIALS[w.mat[i]];
      if (!FUELS.has(M.name) || w.expo[i] === 0 || w.flags[i] & 8) continue;
      const c = w.center(...w.coords(i));
      const de = Math.hypot(c[0] - e.p[0], c[2] - e.p[2]);
      if (de > 12 || Math.abs(c[1] - e.p[1]) > 2.5) continue;
      const dp = Math.hypot(c[0] - pl.p[0], c[2] - pl.p[2]);
      if (dp < 3) continue;
      const score = de + 0.7 * Math.abs(dp - 7);
      if (score < bs) {
        bs = score;
        best = c;
      }
    }
    if (!best) return null;
    // a place to stand next to it
    for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [0.5, 0.5], [-0.5, -0.5]]) {
      const x = best[0] + dx;
      const z = best[2] + dz;
      const y = this.floorAt(x, z, best[1] + 1);
      if (y !== null && !this.blocked(x, z, y)) return { p: best, stand: [x, y, z] };
    }
    void h;
    return null;
  }

  awayFrom(p, from, dist, also) {
    let best = null;
    let bs = -Infinity;
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2;
      const x = p[0] + Math.cos(ang) * dist;
      const z = p[2] + Math.sin(ang) * dist;
      const y = this.floorAt(x, z, p[1] + 1);
      if (y === null || this.blocked(x, z, y)) continue;
      const s = Math.hypot(x - from[0], z - from[2]) + (also ? 0.5 * Math.hypot(x - also[0], z - also[2]) : 0) - this.hazard(x, y, z) * 5;
      if (s > bs) {
        bs = s;
        best = [x, y, z];
      }
    }
    return best ?? p;
  }

  coolerSpot(p) {
    let best = null;
    let bh = this.hazard(...p);
    for (let r = 1.5; r <= 9; r += 2.5)
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        const x = p[0] + Math.cos(ang) * r;
        const z = p[2] + Math.sin(ang) * r;
        const y = this.floorAt(x, z, p[1] + 1);
        if (y === null || this.blocked(x, z, y)) continue;
        const hz = this.hazard(x, y, z);
        if (hz < bh) {
          bh = hz;
          best = [x, y, z];
        }
      }
    return best;
  }

  damage(e, amount) {
    if (e.dead) return;
    // (his shield bubble takes it first: ai/bookMagic.js)
    amount = this.sim.magicHost ? shieldAbsorb(this.sim.magicHost(), e, amount) : amount;
    if (!(amount > 0)) return;
    e.health -= amount;
    if (e.health <= 0) {
      e.dead = true;
      e.health = 0;
      this.world.events.push({ type: 'enemyDown', pos: e.p.slice(), time: this.world.time, name: 'enemy', voice: voiceOf(e) });
      // his body falling: ~1 m for its middle, ~4.4 m/s onto what is there (sim/impact.js: the thud)
      if (!e.held && !e.thrown) impact(this.sim ?? this.world, { pos: e.p.slice(), normal: [0, 1, 0], mass: 85, velocity: [0, -4.4, 0], materials: ['flesh', groundMaterial(this.world, e.p)], radius: 0.25, contactTime: 0.12, target: 'ground', kind: 'fall', name: 'a body falling', effects: { damage: false, crush: false } });
    }
  }

  /** A projectile at p: did it hit someone? */
  hit(p, type, g) {
    for (const e of this.world.enemies) {
      if (e.dead) continue;
      if (Math.abs(p[0] - e.p[0]) > 0.45 || Math.abs(p[2] - e.p[2]) > 0.45) continue;
      if (type === 'arrow') {
        // (not its archer, nor his formation's (loosed over their heads); not the man it glanced off)
        if (g && (g.by === e || g.skip === e || (g.by?.mount && g.by.mount === e.mount) || (g.by?.formation && g.by.formation === e.formation))) continue;
        // where it lands decides what it does (head, torso, an arm, a leg)
        const zone = hitZone(e, p);
        if (!zone) continue;
        // a man of a formation: his shield first, by its angle and its stuff (sim/formations.js)
        if (e.formation && g) {
          const s = drillHit(this.sim, e, g, p);
          if (s === 'glance') continue;
          if (s) return true;
        }
        // (a bolt, a thrown dagger, hand axe or spear wounds as its kind: sim/wounds.js WEAPONS; his own shield meets it there)
        const mk = g?.missile && g.missile !== 'arrow' && g.missile !== 'pilum' && g.missile !== 'stone' ? g.missile : 'arrow';
        const sp = g?.v ? Math.hypot(g.v[0], g.v[1], g.v[2]) : null;
        wound(this.sim, e, zone, mk, p, g?.v ?? [0, 0, 1], sp ? { v: sp, E: 0.5 * (g.mass ?? 0.065) * sp * sp } : {});
        if (!g?.plain && (zone === 'torso' || zone === 'head')) e.onFire = 10; // the burning rag
        if (!e.formation) e.state = 'flee';
        return true;
      }
      if (Math.hypot(p[0] - e.p[0], p[2] - e.p[2]) < 0.35 && p[1] > e.p[1] && p[1] < e.p[1] + 1.85) {
        this.damage(e, 200);
        e.state = 'flee';
        return true;
      }
    }
    return false;
  }

  /**
   * Firing at the player (or another target: { p, head, moving }): short bursts while they can see it and still have the use
   * of their arms; less accurate further away, when they are wounded, or running.
   * Returns true while aiming (they stand still to shoot).
   */
  fireAt(e, pl, dt) {
    const w = this.world;
    if (e.canFire === false || e.dead || e.loadout === 'unarmed' || e.weapon === 'fists' || ['lure', 'flee'].includes(e.state)) return false; // (unarmed: no gun to fire, ai/melee.js)
    const d = Math.hypot(pl.head[0] - e.p[0], pl.head[2] - e.p[2]);
    if (d > 28) return false;
    e.yaw = Math.atan2(pl.p[0] - e.p[0], pl.p[2] - e.p[2]);
    e.fireCd = (e.fireCd ?? 0.6 + simRandom()) - dt;
    if (e.fireCd > 0) return true;
    e.burst = (e.burst ?? 3) - 1;
    e.fireCd = e.burst > 0 ? 0.12 : 1.4 + simRandom() * 1.6;
    if (e.burst <= 0) e.burst = 3;
    const muzzle = [e.p[0] + Math.sin(e.yaw) * 0.5, e.p[1] + 1.45, e.p[2] + Math.cos(e.yaw) * 0.5];
    const target = [pl.p[0], pl.p[1] + 1.2, pl.p[2]];
    // (blinded, dizzy, coughing in dust: sim/senses.js e.dulled.aim)
    const spread = 0.025 + d * 0.003 + (e.bleed ? 0.04 : 0) + (pl.moving ? 0.03 : 0) + (e.dulled?.aim ?? 0);
    const dir = [0, 1, 2].map((k) => target[k] - muzzle[k] + (simRandom() - 0.5) * 2 * spread * d);
    e.flashUntil = w.time + 0.06;
    const hit = shoot(this.sim, muzzle, dir, { shooter: e, player: this.player });
    if (hit?.player) w.playerHits.push({ zone: hit.zone, time: w.time, from: muzzle });
    return true;
  }

  /** A blast: hurts everyone in range. */
  blast(center, radius) {
    for (const e of this.world.enemies) {
      const d = Math.hypot(center[0] - e.p[0], center[1] - (e.p[1] + 1), center[2] - e.p[2]);
      if (d < radius * 1.5) this.damage(e, 160 * (1 - d / (radius * 1.5)));
    }
  }

  /** Falling / flying debris near someone. */
  debrisHits() {
    const w = this.world;
    for (const e of w.enemies) {
      if (e.dead || e.inCar?.spec?.tracked) continue; // (under armour: what flies off a wall it drives through does not reach its crew)
      for (const d of w.debris) {
        if (d.flake || d.hitEnemy || d.fromWall) continue; // (a toppling wall's: sim/collapse.js sweeps them against the men)
        const v = Math.hypot(...d.v);
        if (v < 3) continue;
        if (Math.hypot(d.p[0] - e.p[0], d.p[2] - e.p[2]) < 0.35 && d.p[1] > e.p[1] && d.p[1] < e.p[1] + 1.8) {
          const m = MATERIALS[d.mat].density * d.dens * w.h ** 3;
          this.damage(e, Math.min(100, (0.5 * m * v * v) / 8));
          d.hitEnemy = true;
          // (sim/impact.js: the blow staggers or knocks him down, and is heard: the fragment on flesh)
          if (!e.dead) impact(this.sim ?? w, { pos: d.p.slice(), mass: m, velocity: d.v.slice(), materials: [MATERIALS[d.mat].name, 'flesh'], radius: w.h * 0.4, target: e, zone: 'torso', kind: 'debris', name: 'debris', effects: { damage: false, crush: false } });
        }
      }
    }
  }
}
