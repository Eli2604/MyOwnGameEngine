import { timeOf } from './clock.js';
import { weatherAt } from './weatherZones.js';
import { pressCavity, startPlunge, waterBody, floodedAt } from './waterBody.js';
import { startAct } from './acts.js';
import { physOf, fatOf } from './bodyDesign.js';
import { groundTop } from './groundContact.js';
import { CENOTE } from '../models/cenote.js';

/**
 * A cenote's weather and its people (PLAN3 EZ; models/cenote.js builds it: world.cenotes).
 *
 * Nothing here is a water of its own: the pool is the sea's (sim/waterBody.js waterAt), a jump is the
 * shared plunge (startPlunge: the splash and crown, the cavity, the air taken down as bubbles), a
 * drip's ring and a pour's foot press the one wave field (pressCavity), the mist is a weather zone
 * (sim/weatherZones.js; the one media pass draws it and the sun's shafts in it), the drops off the
 * rim fall as the eaves' do (w.drips: render/rain.js), the sun is the clock's (sim/clock.js timeOf).
 *
 * Each cenote's state (C.wx), stepped CENOTE_WX.hz times a second:
 *  - store (mm): the rain the table round the rim holds (its soil, the moss, the roots): filled by
 *    the rain, let go over CENOTE_WX.drain s: the drips after the rain has stopped (drip, l/s);
 *  - run (l/s): what runs off the table into the shaft while it rains (the rain on the table within
 *    CENOTE_WX.reach m of the rim, less what the table takes up): thin pours over the lip at its low
 *    places (the streams) and down the wall by the stair;
 *  - wet (0..1): the walls, wetted by the rain and the pours, drying in the sun and a dry air;
 *  - mist (0..1): the humid air of the shaft: more with the air's humidity, after rain on rock the
 *    sun warms, in the morning's cool, in the rain itself; it is the zone's fog (C.zone.params.fog);
 *  - sun: the sun in the shaft now (sunInCenote): how much of its disc reaches the water, where its
 *    patch lies on the pool and on its floor (the caustics there), its strength under the clouds.
 * w.drips: where drops fall from now, [{ x, y, z, to, rate (kg/s) }] (the tips of the roots and
 * vines, the lip).
 *
 *   cenoteSites(C)            the roots and vines on its walls and the lip's low places (seeded: the
 *                             simulation's drips and the renderer's meshes are the same sites)
 *   sunInCenote(C, sunDir)    { lit (0..1), spot [x, z], floor [x, z], r, elevation }
 *   stepCenotes(sim, dt)      every step (sim/simulation.js)
 *   cenoteAt(w, p)            the cenote whose shaft or passage p is in (or null)
 *   jumpIn(sim, e, C, o)      a man's act: to the rim, the jump, the plunge, the swim to the stair, up it again
 *   caveDive(sim, e, C, o)    a diver's act: down the stair, under, through the passage to the sea and back
 */
export const CENOTE_WX = {
  hz: 10, // steps a second
  reach: 2.5, // m of the table beyond the rim that drains into the shaft
  hold: 6, // mm of rain the table holds
  take: 0.6, // the share of the rain it takes up while it has room
  drain: 240, // s: what it holds drips out (1/e)
  dripShare: 0.6, // of what it lets go, the share that drips into the shaft (the rest soaks away, dries)
  wetIn: 45, // s: the walls wet through in a shower (1/e)
  dry: 900, // s: they dry (1/e) in a dry air with the sun on them; several times slower in the shaft's damp
  mistT: 40, // s: the mist follows what makes it (1/e)
  rings: 8, // rings pressed into the wave field a second at most (the drips' and the pours' feet)
  sites: 40, // roots and vines round the rim
  streams: 8, // low places of the lip where the water pours over
};
const TAU = Math.PI * 2;
const hash = (k, s) => {
  const v = Math.sin(k * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * What hangs from the rim and where the water comes over it: { hangers: [{ a (its bearing), x, z, top,
 * len, kind ('root' | 'vine'), thick, tip [x, y, z] }], streams: [{ a, x, z, top, w (its share) }] }.
 * Nothing hangs over the stair.
 */
export function cenoteSites(C) {
  if (C._sites) return C._sites;
  const seed = C.seed ?? 1;
  const stairA = Math.atan2(-C.dir[2], -C.dir[0]);
  const clearOf = (a) => {
    let d = Math.abs(a - stairA) % TAU;
    if (d > Math.PI) d = TAU - d;
    return d > Math.atan2(CENOTE.stair / 2 + 0.9, C.r);
  };
  const drop = C.rim - C.sea;
  const hangers = [];
  for (let k = 0; k < CENOTE_WX.sites; k++) {
    const a = ((k + 0.8 * hash(k, seed)) / CENOTE_WX.sites) * TAU;
    if (!clearOf(a)) continue;
    const root = k % 4 === 0;
    // (a root goes for the water: down to it and into it; a vine a metre or three)
    const len = root ? drop + (hash(k, seed + 1) < 0.6 ? 0.4 : -0.3 - 1.2 * hash(k, seed + 2)) : 0.9 + 2.4 * hash(k, seed + 3) ** 1.5;
    const r = C.r - 0.12 - 0.2 * hash(k, seed + 4);
    const x = C.c[0] + Math.cos(a) * r, z = C.c[2] + Math.sin(a) * r;
    const top = C.rim - 0.05;
    hangers.push({ a, x, z, top, len, kind: root ? 'root' : 'vine', thick: root ? 0.016 + 0.022 * hash(k, seed + 5) : 0.009, tip: [x, Math.max(C.sea, top - len), z], seed: hash(k, seed + 6) });
  }
  const streams = [];
  let sum = 0;
  for (let k = 0; k < CENOTE_WX.streams; k++) {
    let a = ((k + 0.7 * hash(k, seed + 20)) / CENOTE_WX.streams) * TAU;
    if (!clearOf(a)) a += 0.6;
    const wgt = 0.4 + hash(k, seed + 21);
    sum += wgt;
    streams.push({ a, x: C.c[0] + Math.cos(a) * (C.r - 0.05), z: C.c[2] + Math.sin(a) * (C.r - 0.05), top: C.rim, w: wgt });
  }
  for (const s of streams) s.w /= sum;
  return (C._sites = { hangers, streams });
}

/** The area two circles (radii a and b, their middles d apart) share. */
function lens(a, b, d) {
  if (d >= a + b) return 0;
  if (d <= Math.abs(a - b)) return Math.PI * Math.min(a, b) ** 2;
  const x = (d * d + a * a - b * b) / (2 * d), y = (d * d + b * b - a * a) / (2 * d);
  return a * a * Math.acos(x / a) + b * b * Math.acos(y / b) - d * Math.sqrt(Math.max(0, a * a - x * x));
}

/**
 * The sun in the shaft: its light comes in through the opening (a disc C.r wide at the rim) and
 * falls as that disc along its rays onto the water (the pool reaches C.rBelow under the lip); what
 * of it misses the water lies on the wall. sunDir: towards the sun (unit). Returns { lit (the share
 * of the sun's disc that reaches the water, 0..1), spot [x, z] (its middle on the water), floor [x,
 * z] (on the pool's floor: bent into the water by Snell's law, n 1.333), r, elevation (°) }.
 */
export function sunInCenote(C, sunDir) {
  const el = (Math.asin(Math.max(-1, Math.min(1, sunDir[1]))) * 180) / Math.PI;
  const out = { lit: 0, spot: [C.c[0], C.c[2]], floor: [C.c[0], C.c[2]], r: C.r, elevation: el };
  if (!(sunDir[1] > 0.02)) return out;
  const hz = Math.hypot(sunDir[0], sunDir[2]);
  const k = (C.rim - C.sea) / sunDir[1];
  out.spot = [C.c[0] - sunDir[0] * k, C.c[2] - sunDir[2] * k];
  out.lit = lens(C.r, C.rBelow, hz * k) / (Math.PI * C.r * C.r);
  // into the water: sin θ' = sin θ / 1.333 (θ from the vertical)
  const sT = hz / 1.333, tT = sT / Math.sqrt(Math.max(1e-6, 1 - sT * sT));
  const d = (C.sea - C.floor) * tT, ux = hz > 1e-6 ? sunDir[0] / hz : 0, uz = hz > 1e-6 ? sunDir[2] / hz : 0;
  out.floor = [out.spot[0] - ux * d, out.spot[1] - uz * d];
  return out;
}

/** The cenote whose shaft p stands in or whose passage p is under (its water's own: the pool, the flooded cave), or null. */
export function cenoteAt(w, p) {
  for (const C of w.cenotes ?? []) {
    if (Math.hypot(p[0] - C.c[0], p[2] - C.c[2]) < C.rBelow + 0.5) return C;
    if (p[1] < C.sea && inPassage(C, p[0], p[2])) return C;
  }
  return null;
}
/** Is (x, z) over the cenote's passage (within its width of its middle line)? */
export function inPassage(C, x, z, margin = 0.3) {
  const P = C.path, hw = C.width / 2 + margin;
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][0], az = P[i - 1][2], bx = P[i][0] - ax, bz = P[i][2] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
    if (Math.hypot(x - ax - bx * t, z - az - bz * t) < hw) return true;
  }
  return false;
}

function init(C) {
  const S = cenoteSites(C);
  return (C.wx = {
    store: C.store0 ?? 0, run: 0, drip: 0, wet: C.wet0 ?? 0, mist: 0.15, acc: 0, ring: 0, t: 0,
    sun: { lit: 0, spot: [C.c[0], C.c[2]], floor: [C.c[0], C.c[2]], r: C.r, elevation: 0, strength: 0 },
    drips: S.hangers.map((h) => ({ x: h.tip[0], y: h.tip[1], z: h.tip[2], to: C.sea, rate: 0, kind: h.kind })),
    streams: S.streams.map((s) => ({ ...s, flow: 0 })),
  });
}

/** Every step: each cenote's weather (CENOTE_WX.hz times a second), its mist's zone, the drops off its rim (w.drips). */
export function stepCenotes(sim, dt) {
  const w = sim.world;
  const L = w.cenotes;
  if (!L?.length) return;
  let changed = false;
  for (const C of L) {
    const S = C.wx ?? init(C);
    S.acc += dt;
    const step = 1 / CENOTE_WX.hz;
    if (S.acc < step) continue;
    const T = S.acc;
    S.acc = 0;
    S.t += T;
    changed = true;
    const W = weatherAt(w, sim.weather ?? {}, C.c[0], C.c[2]);
    const rain = Math.max(0, W.rain ?? 0); // mm/h
    const hum = Math.max(0, Math.min(1, W.humidity ?? 0.5));
    const clk = timeOf(sim);
    // the rain on the table: taken up while there is room, the rest runs to the shaft
    const area = Math.PI * ((C.r + CENOTE_WX.reach) ** 2 - C.r ** 2); // m²: 1 mm on it is `area` litres
    const fell = (rain / 3600) * T; // mm
    const took = Math.min(fell * CENOTE_WX.take, Math.max(0, CENOTE_WX.hold - S.store));
    S.store += took;
    const run = ((fell - took) * area) / T; // l/s
    S.run += (run - S.run) * Math.min(1, T / 4);
    const out = S.store * (1 - Math.exp(-T / CENOTE_WX.drain));
    S.store -= out;
    S.drip = (out * area * CENOTE_WX.dripShare) / T; // l/s
    // the walls: wet in a shower, drying slowly in the shaft's damp (faster with the sun on them)
    const sun = sunInCenote(C, clk.sunDir);
    const shine = Math.max(0, Math.min(1, W.sunshine ?? 1)) * clk.daylight;
    sun.strength = sun.lit * shine;
    S.sun = sun;
    if (rain > 0.3) S.wet += (1 - S.wet) * Math.min(1, (T / CENOTE_WX.wetIn) * Math.min(3, rain / 4));
    else S.wet *= Math.exp((-T / CENOTE_WX.dry) * (0.25 + 1.5 * (1 - hum)) * (1 + 2 * sun.strength));
    // the mist: the damp air of the shaft; the wet rock steaming in the sun after a shower; the cool of the morning; the rain's own
    const morning = clk.elevation > -6 && clk.elevation < 18 ? 1 - Math.abs(clk.elevation - 6) / 12 : 0;
    const want = Math.min(1, 0.12 + 0.5 * Math.max(0, hum - 0.55) / 0.45 + 0.35 * S.wet * (0.3 + 0.7 * shine) + 0.25 * Math.max(0, morning) * hum + 0.3 * Math.min(1, rain / 12));
    S.mist += (want - S.mist) * Math.min(1, T / CENOTE_WX.mistT);
    if (C.zone) {
      C.zone.params.fog = 0.03 + 0.42 * S.mist;
      C.zone.params.shafts = shine;
    }
    // the drops: off the tips of what hangs (a root's more than a vine's), what the table lets go and a share of the run
    const n = S.drips.length || 1;
    const each = (S.drip + 0.15 * S.run) / n; // l/s = kg/s
    for (const d of S.drips) d.rate = each * (d.kind === 'root' ? 1.6 : 0.8);
    for (const s of S.streams) s.flow = S.run * 0.85 * s.w; // l/s over the lip there
    // their rings on the pool, the pours' feet: pressed into the one wave field (a few a second)
    S.ring += T * Math.min(CENOTE_WX.rings, (S.drip + S.run) * 40);
    let guard = 4;
    while (S.ring >= 1 && guard-- > 0) {
      S.ring -= 1;
      const k = Math.floor(hash(S.t * 31.7, C.seed ?? 1) * (n + S.streams.length));
      const pour = k >= n ? S.streams[k - n] : null;
      if (pour && !(pour.flow > 0.002)) continue;
      const q = pour ? [pour.x, C.sea, pour.z] : [S.drips[k].x, C.sea, S.drips[k].z];
      if (!pour && !(S.drips[k].rate > 1e-6)) continue;
      pressCavity(w, q, pour ? { R: 0.12 + 0.4 * Math.sqrt(pour.flow), H: 0.02 + 0.05 * Math.sqrt(pour.flow) } : { R: 0.05, H: 0.012 });
    }
  }
  if (changed || !w.drips) {
    const D = (w.drips ??= []);
    D.length = 0;
    for (const C of L) for (const d of C.wx?.drips ?? []) if (d.rate > 1e-6 && d.y > d.to + 0.05) D.push(d);
  }
}

/* ------------------------------------------------------------------ its people (sim/acts.js: models/actor.js) */

const G = 9.81;
const SWIM_Y = 0.5; // (ai/swim.js: lying along the surface, his feet this far under it)
const floorY = (w, x, z, y) => groundTop(w, x, z, y + 1.2)?.y ?? y;
const done = (A) => (A.t = 1e9);
/** A step that swims him along the surface to a point (the swim clip), then ends. */
function swimTo(C, to, speed = 0.7) {
  return {
    anim: 'swim',
    dur: 1e8,
    during: (sim, e, A, dt) => {
      const q = typeof to === 'function' ? to() : to;
      const dx = q[0] - e.p[0], dz = q[2] - e.p[2], d = Math.hypot(dx, dz);
      if (d < 0.25) return done(A);
      const s = Math.min(d, speed * dt);
      // (up to the surface first if he is under it: a metre a second)
      const y = Math.min(C.sea - SWIM_Y, Math.max(e.p[1], C.floor) + 1.0 * dt);
      e.p = [e.p[0] + (dx / d) * s, y, e.p[2] + (dz / d) * s];
      e.yaw = Math.atan2(dx, dz);
      e.moving = true;
      e.speed = speed;
      e.swimming = true;
    },
    end: (sim, e) => {
      e.moving = false;
    },
  };
}
/** Out of the water up the stair to a point on the table (walking: the steps are a voxel high). */
const upStair = (C, to) => [
  { to: C.stairFoot, anim: 'walk', max: 12, begin: (sim, e) => ((e.swimming = false), (e.gearWet = 1)) },
  { to: C.stairTop, anim: 'stairsUp', max: 20 },
  { to, anim: 'walk', max: 20 },
];

/**
 * The jump from the rim (PLAN3 EZ): he walks to the edge, gathers and leaps out over the pool; from
 * there it is the shared plunge (sim/waterBody.js startPlunge: his fall, the splash and crown by his
 * speed, the cavity and its rings, the air he takes down, his way back up: stepped with the flung
 * men's, sim/thrown.js stepPlunges); up, he swims to the stair and climbs out. o: { from (where he
 * stands on the rim; default C.jump), speed (m/s out), up (m/s) }.
 */
export function jumpIn(sim, e, C, o = {}) {
  const w = sim.world;
  const at = o.from ?? C.jump;
  const dx = C.c[0] - at[0], dz = C.c[2] - at[2], d = Math.hypot(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  const back = [at[0] - ux * 1.6, at[1], at[2] - uz * 1.6];
  const steps = [
    { to: back, anim: 'walk', max: 30 },
    { anim: 'idle', dur: o.wait ?? 0.8, begin: (s, m) => (m.yaw = Math.atan2(ux, uz)) },
    // the run-up: three steps to the edge
    { to: at, run: true, max: 4 },
    {
      anim: 'jump',
      dur: 30,
      begin: (s, m, A) => {
        A.v = [ux * (o.speed ?? 3.2), o.up ?? 2.6, uz * (o.speed ?? 3.2)];
        A.plunged = false;
        m.yaw = Math.atan2(ux, uz);
        m.airborne = true;
      },
      during: (s, m, A, dt) => {
        if (A.plunged) {
          // (in the water: sim/thrown.js stepPlunges has him; up and slowed, the plunge is over)
          if (!m.plunge) return done(A);
          if (m.plunge.entered && m.anim !== 'treadWater') m.anim = 'treadWater';
          return;
        }
        A.v[1] -= G * dt;
        m.p = [m.p[0] + A.v[0] * dt, m.p[1] + A.v[1] * dt, m.p[2] + A.v[2] * dt];
        // over the water and falling: the plunge takes him from here (it falls the rest of the way first)
        const W = A.v[1] < 0 ? waterBody(w, m.p[0], m.p[2], { flow: false }) : null;
        if (W && W.depth > 0.9 && m.p[1] > W.surface) {
          m.plunge = startPlunge(w, { p: [m.p[0], m.p[1] + 0.875, m.p[2]], v: A.v.slice(), mass: m.mass ?? (m.body ? physOf(m.body).mass : 80), fat: fatOf(m), kitLift: 0, flat: 1, source: m });
          A.plunged = !!m.plunge;
          if (A.plunged) (A.jumps = (C.jumps = (C.jumps ?? 0) + 1)), (C.lastJump = { t: w.time ?? 0, p: [m.p[0], W.surface, m.p[2]], by: m });
        }
        // (he missed the water: onto the rock, the act over)
        const fy = floorY(w, m.p[0], m.p[2], m.p[1]);
        if (!A.plunged && A.v[1] < 0 && m.p[1] <= fy) (m.p[1] = fy), done(A);
      },
      end: (s, m) => {
        m.airborne = false;
        m.plunge = null;
        m.submerged = 0;
        m.swimming = true;
      },
    },
    swimTo(C, C.stairLow),
    ...upStair(C, back),
  ];
  return startAct(sim, e, 'jumpIn', steps);
}

/**
 * The dive through the passage (PLAN3 EZ): down the stair into the pool, out to its middle, under
 * (duckDive), along the passage's middle line on his fins to the sea (finKick; his breath let go as
 * a scuba diver's: e.breathOut, sim/waterBody.js breathOut: under the rock its bubbles gather on
 * the roof), up for a look round, and back the same way. o: { speed (m/s), rest (s at the sea end) }.
 */
export function caveDive(sim, e, C, o = {}) {
  const speed = o.speed ?? 0.9;
  const P = C.path;
  const line = C.floor + (C.roof - C.floor) * 0.45; // his body's line in the passage
  const under = (to, rev) => ({
    anim: 'finKick',
    dur: 1e8,
    begin: (s, m, A) => {
      A.i = rev ? P.length - 1 : 0;
      m.diving = true;
    },
    during: (s, m, A, dt) => {
      const w = s.world;
      let q = P[A.i];
      while (q && Math.hypot(q[0] - m.p[0], q[2] - m.p[2]) < 0.5) q = P[(A.i += rev ? -1 : 1)];
      if (!q) return done(A);
      const dx = q[0] - m.p[0], dz = q[2] - m.p[2], d = Math.hypot(dx, dz) || 1;
      const st = Math.min(d, speed * dt);
      const y = m.p[1] + Math.max(-0.7 * dt, Math.min(0.7 * dt, line - SWIM_Y - m.p[1]));
      m.p = [m.p[0] + (dx / d) * st, y, m.p[2] + (dz / d) * st];
      m.yaw = Math.atan2(dx, dz);
      m.moving = true;
      m.speed = speed;
      // under the rock the water's top is the roof (his bubbles gather there); in the pool and the sea, the surface
      const roofed = !waterBody(w, m.p[0], m.p[2], { flow: false }) && !!floodedAt(w, m.p[0], m.p[2])?.cave;
      const top = roofed ? C.roof : C.sea;
      const head = m.p[1] + SWIM_Y;
      m.submerged = Math.max(0, C.sea - head);
      m.underDepth = m.submerged;
      m.breathOut = { kind: 'scuba', effort: 0.6, depth: Math.max(0.05, top - head), surface: top };
      if (roofed) (A.roofed = (A.roofed ?? 0) + st), (m.inPassage = true);
      else m.inPassage = false;
    },
    end: (s, m, A) => {
      if ((A.roofed ?? 0) > C.length * 0.6) C.dives = (C.dives ?? 0) + 1;
      A.roofed = 0;
    },
  });
  const rise = {
    anim: 'surfacing',
    dur: 1e8,
    during: (s, m, A, dt) => {
      m.p[1] = Math.min(C.sea - SWIM_Y, m.p[1] + 0.6 * dt);
      m.submerged = Math.max(0, C.sea - (m.p[1] + SWIM_Y));
      if (m.p[1] >= C.sea - SWIM_Y - 1e-3) done(A);
    },
    end: (s, m) => {
      m.breathOut = null;
      m.submerged = 0;
      m.underDepth = 0;
      m.diving = false;
      m.moving = false;
    },
  };
  const tread = (dur) => ({ anim: 'treadWater', dur, begin: (s, m) => (m.p[1] = C.sea - 1.45), end: (s, m) => (m.p[1] = C.sea - SWIM_Y) });
  const duck = { anim: 'duckDive', dur: 1.2, during: (s, m, A, dt) => (m.p[1] -= 0.8 * dt) };
  const home = e.actor?.home?.slice() ?? e.p.slice();
  const steps = [
    { to: C.stairTop, anim: 'walk', max: 30 },
    { to: C.stairFoot, anim: 'stairsDown', max: 20 },
    { to: C.stairLow, anim: 'walk', max: 10 },
    swimTo(C, [C.c[0], C.sea, C.c[2]]),
    duck,
    under(P[P.length - 1], false),
    rise,
    tread(o.rest ?? 6),
    duck,
    under(P[0], true),
    rise,
    swimTo(C, C.stairLow),
    ...upStair(C, home),
  ];
  return startAct(sim, e, 'caveDive', steps);
}
