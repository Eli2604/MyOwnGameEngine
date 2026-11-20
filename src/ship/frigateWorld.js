import { Frigate } from './frigateSim.js';
import { Crew } from './crew.js';
import { KEEL_Y, KEEL_DEPTH, stemX, sternX, railY, halfBreadth } from './frigateLayout.js';
import { seaWaves } from '../sim/waveSpray.js';
import { hullSprayBoat, pushSpray } from '../sim/hullSpray.js';
import { launchVoxel } from '../sim/vessels.js';
import { MATERIALS, MAT } from '../sim/materials.js';
import { emitSound } from '../ai/perception.js';
import { deckBoxes } from './frigateDecks.js';
import { Pilot } from './frigatePilot.js';

/**
 * The frigate in the simulation's world (src/ship/frigateSim.js): every 'frigate' prop
 * (models/frigate.js) gets a ship, stepped with the world's weather (its wind, its sea's waves:
 * sim/waveSpray.js seaWaves), the sea bed under her (the voxels), the camera's distance (w.eye:
 * cloth sails near it). On w.frigates: [{ pr, ship }]; the drawing follows it
 * (src/render/frigateSail.js).
 *
 * Where her voxels are: her hull's voxels stay where the place built them (the decks you walk);
 * so in the world she is held there, as moored fore and aft, by a soft spring on her place and
 * heading (ship.hold): she heaves, rolls and pitches to the waves and the guns, swings a little,
 * but does not sail off from under her decks. To sail she gets under way (getUnderWay): her voxels
 * taken up with their state, her decks a walk body that sails, heels and pitches with her
 * (src/ship/frigateDecks.js); warpToBerth brings her back and puts them down again. sailDemo has
 * a sailing master (src/ship/frigatePilot.js) take her round the bay and home.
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
  const W = sim.weather ?? {};
  const spec = w.sea ? seaWaves(w, W) : null;
  const t = w.waveTime ? w.waveTime() : w.time ?? 0;
  for (const F of w.frigates) {
    const ship = F.ship;
    // her crew at their work first (src/ship/crew.js: what they haul, push and fire moves her controls)
    F.crew?.step(dt);
    ship.step(dt, {
      wind: { speed: W.windSpeed ?? 0, dir: W.windDir ?? 0 },
      waves: spec?.Hs > 0 ? spec : null,
      t,
      level: F.level,
      floor: F.floor,
      eye: w.eye,
      hooks: F.hooks,
    });
    if (spec && w.sea && !F.noSpray) frigateSpray(w, F, dt, spec, t);
    if (F.body) moveDecks(w, F);
    if (F.mode === 'warping') warp(sim, F);
    if (F.demo) stepDemo(sim, F, dt);
    for (const e of ship.fx) {
      if (e.id <= F.seen) continue;
      if (e.kind === 'muzzle') {
        emitSound(w, { pos: e.p, loudness_dB: 150, kind: 'explosion' });
        w.events?.push({ type: 'cannon', pos: e.p.slice(), time: w.time ?? 0, name: `the frigate fires (${e.gun})` });
      } else if (e.kind === 'sediment') emitSound(w, { pos: e.p, loudness_dB: 90, kind: 'impact' });
      else if (e.kind === 'strike') w.events?.push({ type: 'roundShot', pos: e.p.slice(), time: w.time ?? 0, name: `round shot strikes (${e.broke ?? 0} broken)` });
    }
    F.seen = ship.fxId;
  }
}

/** A ship for a frigate prop: at its place, held to its voxels. */
export function addFrigate(sim, pr, opts = {}) {
  const w = sim.world;
  const level = w.sea?.level ?? pr.p[1];
  const ship = new Frigate({ x: pr.p[0], z: pr.p[2], heading: pr.heading ?? 0, level, sails: opts.sails ?? pr.params?.sails ?? 'furled' });
  ship.hold = opts.free ? null : { x: pr.p[0], z: pr.p[2], yaw: pr.heading ?? 0, period: 25 };
  const F = { pr, ship, level, seen: 0, owner: pr.owner ?? -99, mode: 'berth', berth: { x: pr.p[0], z: pr.p[2], yaw: pr.heading ?? 0 } };
  F.floor = (x, z) => floorAt(w, x, z, level, F.owner);
  F.hooks = worldHooks(sim, F);
  pr.ship = ship;
  // her crew (src/ship/crew.js), and the scene's routine for them unless the prop says not
  const cp = pr.params ?? {};
  if (opts.crew !== false && cp.crew !== 0) {
    F.crew = new Crew(ship, { size: opts.crew ?? cp.crew ?? 50, seed: (pr.seed ?? 7) | 0 || 7, pace: cp.gunPace ?? 1 });
    // (the crew's routine waits while the sailing master has her: sailDemo, F.demo)
    F.demoOpts = { seaward: seaward(F, ship), anchor: 'bower.starboard', paused: () => !!F.demo || F.mode !== 'berth' };
    if ((opts.crewDemo ?? cp.crewDemo) !== false) F.crewDemo = F.crew.order('demo', null, F.demoOpts);
  }
  // (the app's way to start the sailing master's turn round the bay: ui/frigateOrders.js)
  F.startDemo = (o) => sailDemo(sim, F, o);
  (w.frigates ??= []).push(F);
  return F;
}

/** Her side to seaward: the one with the deeper water a cable's length off (her guns fired that way). */
export function seaward(F, ship) {
  const at = (z) => {
    const p = ship.toWorld([0, 0, z]);
    return F.floor(p[0], p[2]);
  };
  return at(120) <= at(-120) ? 'port' : 'starboard';
}

/** The sea bed's height at (x, z): the first voxel down from the sea's level (not her own); off the grid, deep water. */
export function floorAt(w, x, z, level, own = -99, deep = 30) {
  const h = w.h;
  const ix = Math.floor(x / h), iz = Math.floor(z / h);
  if (!w.mat || ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return level - deep;
  for (let iy = Math.min(w.ny - 1, Math.floor(level / h)); iy >= 0; iy--) {
    const i = w.idx(ix, iy, iz);
    if (w.mat[i] && w.owner[i] !== own) return (iy + 1) * h;
  }
  // (the grid's floor: the bottom of the world)
  return 0;
}

// ------------------------------------------------------------------ her shot in the world

/** Energy (J) a metre of a material takes to break through (oak ~0.4 MJ: an 18-pounder at 400 m/s goes through ~1.5 m of it). */
export function breakEnergy(M) {
  const rho = Math.max(50, M?.density ?? 700);
  return 4e5 * (rho / 700) ** 1.15;
}

const GROUND = new Set(['soil', 'quarrySand', 'grass', 'beachSand', 'sand', 'gravel', 'mud', 'tephra', 'water'].map((n) => MAT[n]).filter((v) => v != null));

/** The world's side of her shot: what is in its way, what it breaks, its splashes. */
export function worldHooks(sim, F) {
  const w = sim.world;
  const own = F.owner;
  const hit = (p0, p1) => {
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
    const sp = Math.hypot(ball.v[0], ball.v[1], ball.v[2]);
    const d = ball.v.map((x) => x / (sp || 1));
    let E = 0.5 * ball.m * sp * sp;
    const E0 = E;
    const h = w.h;
    const step = h / 3;
    let broke = 0;
    let mat = w.mat[H.i];
    let cur = -1;
    for (let t = 0; t < 12; t += step) {
      const q = [H.p[0] + d[0] * t, H.p[1] + d[1] * t, H.p[2] + d[2] * t];
      if (q[0] < 0 || q[1] < 0 || q[2] < 0 || q[0] >= w.size[0] || q[1] >= w.size[1] || q[2] >= w.size[2]) break;
      const i = w.voxelAt(q[0], q[1], q[2]);
      if (i === cur) continue;
      cur = i;
      if (i < 0 || !w.mat[i] || w.owner[i] === own) {
        if (broke > 0) {
          // through: on with what it has left
          const keep = Math.sqrt(Math.max(0, E / E0));
          ball.p = q;
          ball.v = ball.v.map((x) => x * keep);
          w.structureDirty = true;
          w.listDirty = true;
          impactRec(w, { p: q, n: d, kind: 'exit', mat, id: ball.from });
          return { through: keep > 0.15, broke, mat };
        }
        continue;
      }
      const m = w.mat[i];
      mat = m;
      // (the ground: it digs in)
      if (GROUND.has(m)) break;
      const cost = breakEnergy(MATERIALS[m]) * h * (w.dens?.[i] || 1);
      if (E < cost) {
        if (MATERIALS[m]?.brittle && w.crack) w.crack[i] = Math.max(w.crack[i], 0.7);
        break;
      }
      E -= cost;
      const s = Math.min(40, 0.02 * Math.sqrt(2 * E / ball.m) + 6);
      const jit = () => (sim.rand ? sim.rand() : Math.random()) - 0.5;
      if (h <= 0.3) launchVoxel(w, i, [(d[0] + jit() * 0.4) * s, (d[1] + 0.25 + jit() * 0.4) * s, (d[2] + jit() * 0.4) * s]);
      else w.clearVoxel(i);
      broke++;
    }
    if (broke) {
      w.structureDirty = true;
      w.listDirty = true;
    }
    impactRec(w, { p: H.p, n: H.n, kind: 'apfsds', mat, id: ball.from, ground: GROUND.has(mat) });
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
 * (src/ship/frigateDecks.js); the spring that held her over them let go. The drawing stops
 * following the voxels (it keeps its last look). What is lost under way: fire and damage on
 * board (no voxels to burn or break: round shot passes through her, a fire aboard waits for her
 * berth), and the hold's ballast as voxels (her ballast is in her simulated mass).
 */
export function getUnderWay(sim, F) {
  if (F.mode === 'underWay') return false;
  const w = sim.world;
  if (F.mode === 'berth') stashVoxels(w, F);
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

/** Warping: her anchors weighed first, then towed at a walking pace to her berth, held there, turned to her heading; in: berthed. */
function warp(sim, F) {
  const s = F.ship;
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

function berthed(sim, F) {
  const w = sim.world;
  restoreVoxels(w, F);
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
  F.stash = { idx: Int32Array.from(idx), data, arrays };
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
    for (let j = 0; j < S.idx.length; j++) for (let q = 0; q < n; q++) a[S.idx[j] * n + q] = d[j * n + q];
  }
  F.stash = null;
  w.listDirty = true;
  w.structureDirty = true;
  w.geomVersion++;
}

// ------------------------------------------------------------------ the demonstration

/**
 * A turn round the bay and home: she gets under way, lets go an anchor and rides to it, then the
 * sailing master (src/ship/frigatePilot.js) weighs it, has her cast off the wind by her boats, sets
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
  const s = F.ship;
  const a = ((sim.weather?.windDir ?? 0) * Math.PI) / 180;
  // (the wind's way (u) and across it (n): the marks laid out across the wind, a little down it)
  const u = [Math.cos(a), Math.sin(a)], n = [-Math.sin(a), Math.cos(a)];
  const at = (down, across) => [F.berth.x + u[0] * down + n[0] * across, F.berth.z + u[1] * down + n[1] * across];
  F.demo = { pilot: null, phase: 'sailing', t: 0, rest, warp };
  // (the scene's routine stands its men down now, before the master's first order: crew.js DemoTask)
  if (F.crewDemo && !F.crewDemo.done) F.crewDemo.update();
  // his orders through her crew (src/ship/frigatePilot.js crewHands): the men act them out
  const crew = opts.crew === false ? null : F.crew ?? null;
  if (!crew && s.anchors['bower.starboard'].state === 'stowed') s.letGo('bower.starboard', { scope: 30 });
  const pilot = new Pilot(s, { route: [at(0, reach), at(0.45 * reach, -0.9 * reach)], anchorAt: [F.berth.x, F.berth.z], ride, scope: 30, crew, letGo: true });
  F.demo.pilot = pilot;
  w0(sim).events?.push({ type: 'frigate', time: w0(sim).time ?? 0, name: 'the frigate makes a turn round the bay' });
  return pilot;
}
const w0 = (sim) => sim.world;

function stepDemo(sim, F, dt) {
  const D = F.demo;
  D.t += dt;
  if (D.phase === 'sailing') {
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
