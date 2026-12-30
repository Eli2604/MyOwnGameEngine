import RULES from '../files/rules/wingVortex.json' with { type: 'json' };
import WASH from '../files/rules/wingWash.json' with { type: 'json' };
import { flyerBeat } from './flyerLift.js';
// (a bird's wings, sim/animals.js birdWing: handed in by sim/simulation.js, not imported: animals.js through air.js made an
// import cycle for pages that load a vehicle first)
let birdWing = () => null;
/** Hand in sim/animals.js birdWing (sim/simulation.js does at load). */
export function useBirdWing(f) {
  birdWing = f;
}
import { surfaceY } from './ground.js';
import { windProfile } from './wind.js';

/**
 * A flyer's trailing vortices in cruise (FEAT-364, WP-WASH3). A wing carrying its weight W = m g at V sheds two
 * counter-rotating vortices from its tips, rolled up b0 = (π / 4) span apart, with the circulation Γ0 = W / (ρ V b0)
 * (Kutta-Joukowski); between them the air goes down, outside them up. The pair sinks under its own induction at
 * w0 = Γ0 / (2π b0) (its time scale t0 = b0 / w0), each a Lamb-Oseen vortex (v = Γ / 2πr · (1 − e^(−r² / rc²))),
 * the circulation decaying as e^(−t / (decay t0)); near the ground its mirror images slow the sinking and spread
 * the pair apart; the weather's wind carries it. Lower still (within RULES.ground.sepH b0, WP-WASH4) the boundary
 * layer under each vortex separates into a secondary vortex of the opposite sign, held by it where the simulations
 * find it (Holzäpfel & Steen 2007), and the primary moves as a point vortex under it and all the images (groundStep): the primary stops sinking, climbs back a little and spreads (the rebound). In cruise
 * far from the ground the pair links up (the Crow instability, RULES.crow: a sinusoidal displacement along the trail
 * growing as e^(0.83 t / t0) from the air's turbulence, till the lines touch and the trail pinches into rings that
 * then decay faster: crowStep). The dragon gliding at 20 m/s leaves Γ ~ 140 m²/s sinking at
 * ~2.6 m/s; a gull ~0.7 m²/s; a sparrow too little to count. The numbers: src/files/rules/wingVortex.json.
 *
 * The trail is a list of segment pairs (w.vortex.segs), one shed by each cruising flyer every RULES.every s (V ·
 * every long), at most RULES.maxSegments alive (the oldest dropped), from at most RULES.maxFlyers flyers (the
 * strongest): nothing at all while nothing flies on. Felt by the air grid as the wings' downwash is
 * (sim/wingAir.js): written into the awake cells each air step (stirVortexAir, sim/air.js: the grid's smoke and gas
 * swirl with it; at most RULES.grid.maxVisits cells looked at a step, the newest segments first), and added on read
 * by airAt (sim/airAt.js) wherever a segment is not written in already (cells asleep, outside the grid, over the
 * budget, the air on the GPU): so the dust (sim/groundDust.js), the sand (sim/sand.js) and the snow drift
 * (sim/snowDrift.js washDrift, its footprints: vortexSpots) feel it too.
 *
 *   trailPair(m, span, V)         { b0, gamma0, w0, t0, rc, tau, life } of a flyer of m kg, span m, at V m/s
 *   trailSources(w)               the flyers shedding a trail now [{ ref, p, v, V, mass, span, pair }]
 *   crossVel(V, i, rc)            a point vortex's velocity from the others and their images (the ground, the middle)
 *   groundStep(s, h, dt)          the rebound: a segment's primary moved near the ground by its secondary vortex
 *   crowStep(s, h, dt)            the Crow instability's growth and link; the segment's spacing and height in the air
 *   stepWingVortex(sim, dt)       each step (sim/simulation.js): the segments shed, sunk, spread, rebounded, linked,
 *                                 drifted, decayed
 *   vortexAt(w, p, out, skip)     the trail's air at p added into out [x, y, z] (skip: the segments written)
 *   stirVortexAir(w, into)        each air step (sim/air.js): into the awake cells' vx, vy, vz (with the air on the
 *                                 GPU into its pushed velocity, sim/gpu/airPush.js)
 *   addVortexAir(w, p, o, a)      airAt's hook: into its { vx, vy, vz, speed } (a: its cell, −1 outside)
 *   vortexSpots(w)                the trail's footprints near the ground (sim/snowDrift.js washDrift)
 */
export const VORTEX = RULES;
const TWO_PI = Math.PI * 2;
const GR = RULES.grid;

/** The trailing pair of a flyer of m kg, span m across, at V m/s (null when too slow or weightless). */
export function trailPair(m, span, V) {
  if (!(m > 0) || !(span > 0) || !(V >= RULES.minV)) return null;
  const b0 = RULES.loadFactor * span;
  const gamma0 = (m * RULES.g) / (RULES.rho * V * b0);
  const w0 = gamma0 / (TWO_PI * b0);
  const t0 = b0 / w0;
  return { b0, gamma0, w0, t0, rc: RULES.core * span, tau: RULES.decay * t0, life: Math.min(RULES.maxLife, RULES.life * t0) };
}

/** The pair's sinking (down, m/s) and spreading (each vortex out, m/s) at circulation G, b apart, h over the ground (with its images). */
export function pairMotion(G, b, h) {
  const k = G / TWO_PI;
  if (!Number.isFinite(h)) return { sink: k / b, spread: 0 };
  const q = b * b + 4 * h * h;
  return { sink: Math.max(0, k * (1 / b - b / q)), spread: Math.max(0, k * (1 / (2 * h) - (2 * h) / q)) };
}

const GRD = RULES.ground;
const CROW = RULES.crow;
const CROW_COS = Math.cos((CROW.angle * Math.PI) / 180), CROW_SIN = Math.sin((CROW.angle * Math.PI) / 180);

/**
 * The velocity (m/s, [lateral, up]) at vortex i of the right half's point vortices V ([y, z, Γ]: y out from the
 * pair's middle, z over the ground) from all the others and their mirror images (in the ground: z → −z, −Γ; in the
 * middle plane: y → −y, −Γ; in both: Γ), each a Lamb-Oseen core rc. A Γ > 0 on the right turns its inboard side
 * down (the pair sinks).
 */
export function crossVel(V, i, rc, out = [0, 0]) {
  const y = V[i][0], z = V[i][1];
  out[0] = out[1] = 0;
  const rc2 = rc * rc;
  for (let j = 0; j < V.length; j++) {
    const [yj, zj, Gj] = V[j];
    for (let m = 0; m < 4; m++) {
      if (m === 0 && j === i) continue;
      const sy = m & 1 ? -yj : yj, sz = m & 2 ? -zj : zj;
      const G = m === 1 || m === 2 ? -Gj : Gj;
      const dy = y - sy, dz = z - sz;
      const r2 = dy * dy + dz * dz;
      if (r2 < 1e-12) continue;
      const k = (G / (TWO_PI * r2)) * (1 - Math.exp(-r2 / rc2));
      out[0] -= k * dz;
      out[1] += k * dy;
    }
  }
  return out;
}

const _u0 = [0, 0];
/** Where the secondary vortex stands by a primary y out, z up (rules `ground`: outboard by out z, at z z). */
function placeSecondary(Q, y, z, rc) {
  Q[0] = y + GRD.out * z;
  Q[1] = Math.max(rc, GRD.z * z);
}

/**
 * Near the ground (FEAT-364, WP-WASH4): the primary (its half-spacing b / 2, its height h) moved for dt s as a point
 * vortex under its partner, its secondary vortex (s.sec, rolled up when the boundary layer under it separates, held
 * by it where the simulations find it: Holzäpfel & Steen 2007) and all their images (rules `ground`): it stops
 * sinking, climbs back a little and spreads (its rebound). → its new { y, z }; s.sec's place kept with it.
 */
export function groundStep(s, h, dt) {
  const S2 = s.sec;
  const P = [s.b / 2, h, s.G];
  const Q = [0, 0, -S2.G];
  const V = [P, Q];
  let left = dt;
  for (let n = 0; n < GRD.maxSub && left > 1e-9; n++) {
    placeSecondary(Q, P[0], P[1], s.rc);
    crossVel(V, 0, s.rc, _u0);
    const u = Math.max(Math.hypot(_u0[0], _u0[1]), 1e-6);
    const st = n === GRD.maxSub - 1 ? left : Math.min(left, (GRD.sub * P[1]) / u);
    P[0] = Math.max(s.rc, P[0] + _u0[0] * st);
    P[1] = Math.max(s.rc, P[1] + _u0[1] * st);
    left -= st;
  }
  placeSecondary(Q, P[0], P[1], s.rc);
  S2.y = Q[0];
  S2.z = Q[1];
  return { y: P[0], z: P[1] };
}

/** The secondary vortex the ground rolls up under a primary h m over it (rules `ground`), its circulation rolling up from 0. */
function secondary(s, h) {
  const Q = [0, 0];
  placeSecondary(Q, s.b / 2, h, s.rc);
  return { y: Q[0], z: Q[1], G: 0, age: 0 };
}

/** A segment's circulation at its age: the pair's own decay, once linked into rings the rings' faster one. */
function gammaAt(s) {
  return s.tl != null ? s.Gl * Math.exp(-(s.age - s.tl) / (CROW.ringDecay * s.t0)) : s.G0 * Math.exp(-s.age / s.tau);
}

/**
 * The Crow instability (rules `crow`) for dt s at height h: far from the ground the amplitude grows as
 * e^(growth t / t0) till the lines touch (linked: rings, the amplitude held); the segment's spacing and height in
 * the air (s.bA, s.yA) by its place along the trail (s.ph).
 */
export function crowStep(s, h, dt) {
  if (s.tl == null) {
    if (!s.sec && h > CROW.minH * s.b0) s.A *= Math.exp((CROW.growth * dt) / s.t0);
    if (s.A * CROW_COS >= CROW.link * Math.max(0, s.b / 2 - s.rc)) {
      s.tl = s.age;
      s.Gl = s.G;
    }
  }
  const c = Math.cos(s.ph);
  s.bA = Math.max(2 * s.rc, s.b - 2 * s.A * CROW_COS * c);
  s.yA = Math.max(s.gy + s.rc, s.c[1] - s.A * CROW_SIN * c);
}

/** How far round a segment its swirl is felt (m). */
import { reachOf, vortexAt, stirVortexAir, addVortexAir, vortexSpots } from './wingVortexAir.js';
export { vortexAt, stirVortexAir, addVortexAir, vortexSpots };

// each flyer's last place and time (its speed)
const LAST = new WeakMap();
function velOf(ref, p, now) {
  const L = LAST.get(ref);
  LAST.set(ref, { p: p.slice(), t: now });
  if (!L || !(now > L.t) || now - L.t > 1) return null;
  const dt = now - L.t;
  return [(p[0] - L.p[0]) / dt, (p[1] - L.p[1]) / dt, (p[2] - L.p[2]) / dt];
}

/** The flyers shedding a trail now: the dragons and phoenixes in the air, the birds cruising (RULES.birdAnims), the strongest few. */
export function trailSources(w) {
  const now = w.time ?? 0;
  const out = [];
  const add = (ref, p, v, mass, span) => {
    const V = Math.hypot(v[0], v[1], v[2]);
    const pair = trailPair(mass, span, V);
    if (pair && pair.gamma0 >= RULES.minGamma) out.push({ ref, p, v, V, mass, span, pair });
  };
  for (const [list, kind] of [[w.dragons, 'dragon'], [w.phoenixes, 'phoenix']]) {
    for (const o of list ?? []) {
      const b = flyerBeat(w, o, kind);
      if (!b?.airborne) {
        if (b) LAST.delete(o);
        continue;
      }
      const v = velOf(o, b.p, now);
      if (v) add(o, b.p, v, b.mass, (WASH.kinds[kind]?.span ?? 2) * (kind === 'dragon' ? o.k ?? 1 : 1));
    }
  }
  for (const a of w.animals ?? []) {
    if (!a.air || !a.p || !RULES.birdAnims.includes(a.anim)) continue;
    const B = birdWing(a);
    if (!B) continue;
    add(a, a.p, a.vel ?? velOf(a, a.p, now) ?? [0, 0, 0], B.kg, B.span);
  }
  if (out.length > RULES.maxFlyers) {
    out.sort((x, y) => y.pair.gamma0 - x.pair.gamma0);
    out.length = RULES.maxFlyers;
  }
  return out;
}

function stateOf(w) {
  return (w.vortex ??= { segs: [], t: 0, gatherT: 0, M: null, cells: [], stirT: -1e9, box: null });
}

/** A new segment pair shed by a flyer: centred behind it along its way, its tips b0 apart. */
function shed(w, f) {
  const P = f.pair;
  const h = Math.hypot(f.v[0], f.v[2]);
  const d = h > 1e-6 ? [f.v[0] / h, 0, f.v[2] / h] : [1, 0, 0];
  const L = Math.max(0.2, h * RULES.every);
  const c = [f.p[0] - d[0] * L * 0.5, f.p[1], f.p[2] - d[2] * L * 0.5];
  // (the Crow instability's seed by the air's turbulence, its phase by its place along the trail)
  const wind = w.windNow ? Math.hypot(w.windNow[0], w.windNow[1]) : 0;
  const A = P.b0 * Math.min(CROW.seedMax, CROW.seed + CROW.seedWind * wind);
  const ph = (TWO_PI * (c[0] * d[0] + c[2] * d[2])) / (CROW.lambdaB * P.b0);
  return { c, d, L, b: P.b0, b0: P.b0, G0: P.gamma0, G: P.gamma0, rc: P.rc, tau: P.tau, t0: P.t0, life: P.life, age: 0, gy: surfaceY(w, c[0], c[2], 0), written: false, sec: null, A, ph, tl: null, Gl: 0, bA: P.b0, yA: c[1] };
}

/** Each step: the cruising flyers shed their segments (every RULES.every s), the trail sinks, spreads, drifts and decays. */
export function stepWingVortex(sim, dt) {
  const w = sim.world ?? sim;
  if (!w || !(dt > 0)) return;
  const V = w.vortex;
  const flying = w.dragons?.length || w.phoenixes?.length || w.animals?.length;
  if (!flying && !V?.segs.length) return;
  const S = stateOf(w);
  const segs = S.segs;
  // the trail: sunk by its own induction (its images near the ground slowing it, spreading it; low enough, the
  // ground's secondary vortex turning it back up), linking up far from the ground (Crow), drifted, decayed
  const wind = w.windNow;
  let keep = 0;
  for (const s of segs) {
    s.age += dt;
    s.G = gammaAt(s);
    if (s.age > s.life || s.G < RULES.fadeGamma) continue;
    s.gy = surfaceY(w, s.c[0], s.c[2], s.gy);
    let h = Math.max(s.rc, s.c[1] - s.gy);
    if (!s.sec && h < GRD.sepH * s.b0) s.sec = secondary(s, h);
    if (s.sec) {
      s.sec.age += dt;
      const a2 = s.sec.age / s.t0;
      s.sec.G = GRD.secShare * s.G * (1 - Math.exp(-a2 / GRD.grow)) * Math.exp(-a2 / GRD.secDecay);
      const P = groundStep(s, h, dt);
      s.b = 2 * P.y;
      h = P.z;
      s.c[1] = s.gy + h;
    } else {
      const m = pairMotion(s.G, s.b, h);
      s.c[1] = Math.max(s.gy + s.rc, s.c[1] - m.sink * dt);
      s.b += 2 * m.spread * dt;
    }
    crowStep(s, h, dt);
    if (wind) {
      const k = windProfile(h);
      s.c[0] += wind[0] * k * dt;
      s.c[2] += wind[1] * k * dt;
    }
    segs[keep++] = s;
  }
  segs.length = keep;
  // the flyers shedding, every RULES.every s
  S.gatherT += dt;
  if (flying && S.gatherT >= RULES.every) {
    S.gatherT = 0;
    for (const f of trailSources(w)) segs.push(shed(w, f));
    if (segs.length > RULES.maxSegments) segs.splice(0, segs.length - RULES.maxSegments);
  }
  // (the box round them all: airAt passes by at once outside it)
  if (!segs.length) {
    S.box = null;
    return;
  }
  const B = (S.box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  for (const s of segs) {
    const r = (s.R = reachOf(s)) + Math.max(s.b / 2 + s.A, s.sec?.y ?? 0) + s.L;
    s.rad = r;
    for (let k = 0; k < 3; k++) {
      B[k] = Math.min(B[k], s.c[k] - r);
      B[k + 3] = Math.max(B[k + 3], s.c[k] + r);
    }
  }
}
