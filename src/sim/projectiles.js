/**
 * One step of a body in flight (PLAN3 EF): a rifle round, a shell, a rocket, a missile's coast, a
 * round shot, an arrow, a thrown grenade or stone, a fragment, all integrated the one way.
 *
 *  - Gravity: o.gravity (m/s² down, or a vector: a gravity zone's pull, sim/gravity.js).
 *  - A motor: o.thrust (m/s² along its way).
 *  - The drag, relative to the air (o.wind, m/s: the round drifts downwind), one of
 *      · by shape: dv/dt = −k·|u|·u, k = ρ·C_d(M)·A / (2 m), solved exactly over the step along its
 *        way (u' = u / (1 + k |u| dt)); C_d by its law at its Mach number M: 'G1' or 'G7' (a round
 *        by its ballistic coefficient BC, lb/in²: k = ρ·C_d·π / (8·BC·703)), 'sphere' (a ball:
 *        sphereCd), 'arrow' (a fletched shaft: ~1.5 on its frontal area, mostly the fletching's
 *        skin), or a number; or o.drag.L (m: k = 1/L, a fragment's);
 *      · or a plain decay (o.decay, 1/s: u·e^(−decay·dt)), the simple flight of a heavy round or an
 *        arrow.
 *  - The position: the new velocity over the step (semi-implicit), or with o.mid the step's mean
 *    velocity (a fast piece in big steps: its path's length right).
 *  Penetration and ricochet stay the material's (sim/ballistics.js resolveImpact: by the material and
 *  the angle), the hits the caller's (sim/raycast.js for the voxels on the segment moved).
 *
 *   stepProjectile(b, dt, o)   b { p, v } moved by dt: returns the point it left (the segment's start)
 *   dragK(spec, speed)         k (1/m) of a drag spec at a speed
 *   cdOf(law, M)               the drag coefficient of a law at Mach M
 *   G1, G7                     the standard projectiles' drag tables [[M, C_d], ...]
 *   sphereCd(M)                a sphere's C_d at Mach M
 *
 * Flown on it: sim/ordnance.js stepOrdnance (rounds, rockets, missiles, flares), sim/explosions.js
 * stepProjectiles (grenades, arrows, rockets, stones, spears), sim/fragments.js stepFragments,
 * vehicles/ship/cannon.js stepBall (round shot), sim/tankGun.js (its rounds, dropAt), sim/bulletFlight.js
 * flyRound (the rifle's curve: G1), sim/launchers.js rocketRange.
 */
export const RHO_AIR = 1.2, C_SOUND = 343, GRAV = 9.81;

/** The G1 standard projectile's drag coefficient by Mach number (the Ingalls/Mayevski table as tabulated by the ballistics programs). */
export const G1 = [
  [0, 0.2629], [0.2, 0.2344], [0.4, 0.2104], [0.5, 0.2032], [0.6, 0.2034], [0.7, 0.2165], [0.8, 0.2546],
  [0.9, 0.3415], [0.95, 0.4084], [1.0, 0.4805], [1.05, 0.5427], [1.1, 0.5883], [1.2, 0.6393], [1.3, 0.6589],
  [1.4, 0.6625], [1.5, 0.6573], [1.6, 0.6474], [1.8, 0.621], [2.0, 0.5934], [2.2, 0.5685], [2.4, 0.5481],
  [2.6, 0.5325], [2.8, 0.5211], [3.0, 0.5133], [3.5, 0.504], [4.0, 0.5006],
];
/** The G7 (boat-tailed, long ogive) standard projectile's. */
export const G7 = [
  [0, 0.1198], [0.5, 0.1197], [0.7, 0.1196], [0.8, 0.1242], [0.85, 0.1306], [0.9, 0.1464], [0.95, 0.2054],
  [1.0, 0.3803], [1.05, 0.4043], [1.1, 0.4014], [1.2, 0.3955], [1.3, 0.3884], [1.5, 0.3657], [1.75, 0.3348],
  [2.0, 0.298], [2.5, 0.259], [3.0, 0.2306], [3.5, 0.2101], [4.0, 0.1938],
];
function table(T, M) {
  if (M <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (M <= T[i][0]) {
      const [m0, c0] = T[i - 1], [m1, c1] = T[i];
      return c0 + ((c1 - c0) * (M - m0)) / (m1 - m0);
    }
  return T[T.length - 1][1];
}

/** The drag coefficient of a sphere at Mach M. */
export function sphereCd(M) {
  if (M < 0.6) return 0.47;
  if (M < 1.0) return 0.47 + (M - 0.6) * 0.95;
  if (M < 1.4) return 0.85 + (M - 1.0) * 0.12;
  return Math.max(0.8, 0.9 - (M - 1.4) * 0.08);
}

/** The drag coefficient of a law ('G1', 'G7', 'sphere', 'arrow', or a number) at Mach M. */
export function cdOf(law, M) {
  if (typeof law === 'number') return law;
  if (law === 'G1') return table(G1, M);
  if (law === 'G7') return table(G7, M);
  if (law === 'sphere') return sphereCd(M);
  if (law === 'arrow') return 1.5;
  return 0.47;
}

/**
 * k (1/m) of a drag spec at a speed (m/s): { bc, law ('G1' default, 'G7') } a round by its BC;
 * { m, d (calibre, m) | A (m²), law ('sphere' default) }; { L } (m). c: the speed of sound (343 m/s).
 */
export function dragK(spec, speed) {
  if (!spec) return 0;
  if (spec.L) return 1 / spec.L;
  const M = speed / (spec.c ?? C_SOUND);
  const rho = spec.rho ?? RHO_AIR;
  if (spec.bc) return (rho * cdOf(spec.law ?? 'G1', M) * Math.PI) / (8 * spec.bc * 703.07);
  const A = spec.A ?? (Math.PI * spec.d * spec.d) / 4;
  return (0.5 * rho * cdOf(spec.law ?? 'sphere', M) * A) / spec.m;
}

const NOWIND = [0, 0, 0];
/**
 * b { p, v } a step of dt s on: o { gravity (m/s² down, or a [x, y, z] pull; 9.81), thrust (m/s²
 * along its way), drag (a dragK spec), decay (1/s), wind ([x, y, z] m/s), mid }. Returns the point
 * it left (the segment it moved along is that → b.p).
 */
export function stepProjectile(b, dt, o = {}) {
  const v = b.v, p = b.p;
  const prev = [p[0], p[1], p[2]];
  const v0 = o.mid ? [v[0], v[1], v[2]] : null;
  if (o.thrust) {
    const s = Math.hypot(v[0], v[1], v[2]) || 1;
    for (let c = 0; c < 3; c++) v[c] += (v[c] / s) * o.thrust * dt;
  }
  // the drag, on its speed through the air
  if (o.drag || o.decay) {
    const wd = o.wind ?? NOWIND;
    const u0 = v[0] - wd[0], u1 = v[1] - wd[1], u2 = v[2] - wd[2];
    let f = 1;
    if (o.drag) {
      const s = Math.hypot(u0, u1, u2);
      f = 1 / (1 + dragK(o.drag, s) * s * dt);
    }
    if (o.decay) f *= Math.exp(-o.decay * dt);
    v[0] = u0 * f + wd[0];
    v[1] = u1 * f + wd[1];
    v[2] = u2 * f + wd[2];
  }
  const g = o.gravity ?? GRAV;
  if (typeof g === 'number') v[1] -= g * dt;
  else for (let c = 0; c < 3; c++) v[c] += g[c] * dt;
  if (v0) for (let c = 0; c < 3; c++) p[c] += 0.5 * (v0[c] + v[c]) * dt;
  else for (let c = 0; c < 3; c++) p[c] += v[c] * dt;
  return prev;
}

/**
 * A body in flight out over an open edge of its world, carried on into the area of the world beyond it
 * (B: w.beyond's { name, world, d }, main.js areaBeyond; PLAN3 FU): its points (keys: [x, y, z] in the
 * world's frame) moved into that area's frame, the body put in that world's list `key` ('projectiles',
 * 'tankRounds'), flying on there with its motion. Whether it was (false: no area there, the edge of the
 * world: gone, as before).
 */
export function carryFlying(g, B, key, keys = ['p']) {
  if (!B?.world || !B.d) return false;
  for (const k of keys) {
    const q = g[k];
    if (!Array.isArray(q) || q.length < 3) continue;
    for (let c = 0; c < 3; c++) q[c] -= B.d[c];
  }
  (B.world[key] ??= []).push(g);
  g.carried = (g.carried ?? 0) + 1;
  g.area = B.name;
  return true;
}
