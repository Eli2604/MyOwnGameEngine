/**
 * A bullet's flight: drag, gravity and the wind (exterior ballistics; pure, test/bulletFlight.test.js).
 * The shot itself stays a hitscan (sim/wounds.js shoot); this gives it the curve a long shot has:
 *
 *  - The round slows by its drag, a = −k·|v − wind|·(v − wind), k = ρ·Cd / (2·BC) with the
 *    ballistic coefficient BC (kg/m²: a G1 BC in lb/in² × 703) and a drag coefficient of ~0.5
 *    above the speed of sound, ~0.25 below it (a G1 projectile's, roughly). A 7.62 mm match round
 *    (BC 0.45) from a marksman rifle at 830 m/s keeps ~560 m/s at 500 m and drops ~2.5 m below
 *    its bore line there; the wind pushes it aside in proportion to the time it lags behind a
 *    flight in a vacuum (the lag rule: drift = wind × (t − R/v₀)).
 *  - The rifle is zeroed (ZERO, m: its sight's line crosses the round's path there); held on a
 *    target at another range the round lands above or below the point of aim: holdAt(range).
 *  - chordDir: the direction from the muzzle to where the flight is at the range of what is hit
 *    along the line of sight, so a hitscan along it lands where the curved round would (used for
 *    the marksman's long shots: walk/arms.js, ai/soldier.js aimPoint).
 *  - flyRound: the path itself, sampled in time (the bullet cam follows a visible round along it:
 *    cinema/followCam.js; the hit is still the hitscan's).
 *  - The world's wind: sim/weather.js windSpeed (m/s), windDir (degrees, towards: 0 +x, 90 +z).
 */

/** Per weapon: muzzle velocity (m/s, sim/wounds.js BALLISTICS), mass (kg), G1 BC (lb/in²), zero (m). */
export const ROUNDS = {
  rifle: { v: 910, kg: 0.004, bc: 0.27, zero: 100 },
  carbine: { v: 880, kg: 0.004, bc: 0.25, zero: 100 },
  secondary: { v: 400, kg: 0.008, bc: 0.14, zero: 50 },
  mg: { v: 850, kg: 0.0095, bc: 0.4, zero: 300 },
  marksman: { v: 830, kg: 0.0113, bc: 0.45, zero: 100 },
  pistol: { v: 330, kg: 0.008, bc: 0.15, zero: 25 },
  shotgun: { v: 400, kg: 0.032, bc: 0.05, zero: 25 },
};
export const RHO = 1.2, C_SOUND = 343, GRAV = 9.81;

const roundOf = (weapon) => ROUNDS[weapon] ?? ROUNDS.rifle;
const kOf = (R, v) => (RHO * (v > C_SOUND * 1.05 ? 0.5 : v < C_SOUND * 0.95 ? 0.25 : 0.42)) / (2 * R.bc * 703.07);

/** The world's wind as a vector (m/s), from the weather. */
export function windVec(weather) {
  const U = weather?.windSpeed ?? 0;
  if (!(U > 0)) return [0, 0, 0];
  const a = ((weather.windDir ?? 0) * Math.PI) / 180;
  return [Math.cos(a) * U, 0, Math.sin(a) * U];
}

/**
 * The flight from `from` along `dir` (unit or not) at the weapon's muzzle velocity (× o.velK):
 * { pts: [[x, y, z, t, speed]], tof } until o.range m downrange (along dir, flat) or o.tMax s.
 * o.wind: [x, y, z] m/s; o.dt: the step (s); o.every: keep one point every that many steps.
 */
export function flyRound(weapon, from, dir, o = {}) {
  const R = roundOf(weapon);
  const L = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = [dir[0] / L, dir[1] / L, dir[2] / L];
  const v0 = R.v * (o.velK ?? 1);
  const wind = o.wind ?? [0, 0, 0];
  const range = o.range ?? 1000, tMax = o.tMax ?? 6, dt = o.dt ?? 0.002, every = o.every ?? 5;
  const p = from.slice();
  const v = [d[0] * v0, d[1] * v0, d[2] * v0];
  const pts = [[p[0], p[1], p[2], 0, v0]];
  let t = 0, i = 0;
  const hd = Math.hypot(d[0], d[2]) || 1;
  const down = () => ((p[0] - from[0]) * d[0] + (p[2] - from[2]) * d[2]) / hd;
  while (t < tMax) {
    const rv = [v[0] - wind[0], v[1] - wind[1], v[2] - wind[2]];
    const s = Math.hypot(rv[0], rv[1], rv[2]);
    const k = kOf(R, s);
    for (let c = 0; c < 3; c++) v[c] -= k * s * rv[c] * dt;
    v[1] -= GRAV * dt;
    for (let c = 0; c < 3; c++) p[c] += v[c] * dt;
    t += dt;
    i++;
    const sp = Math.hypot(v[0], v[1], v[2]);
    if (i % every === 0) pts.push([p[0], p[1], p[2], t, sp]);
    if (down() >= range || sp < 30) {
      if (i % every) pts.push([p[0], p[1], p[2], t, sp]);
      break;
    }
  }
  return { pts, tof: t };
}

/**
 * At a range (m, flat), fired level: { t (s), v (m/s), drop (m below the bore line), drift (m, to
 * the wind's side: o.cross, the crosswind m/s, + to the right) }.
 */
export function dropAt(weapon, range, o = {}) {
  const cross = o.cross ?? 0;
  const F = flyRound(weapon, [0, 0, 0], [0, 0, -1], { range, velK: o.velK, wind: [cross, 0, 0], every: 1, dt: o.dt ?? 0.001 });
  const last = F.pts[F.pts.length - 1];
  // (the last step a little past the range: back to it)
  const over = -last[2] - range;
  const sp = last[4];
  return { t: F.tof - over / Math.max(sp, 1), v: sp, drop: -last[1], drift: last[0] };
}

/** The sight's line held on a target at range: how far the round lands above (+) or below it (m), zeroed at R.zero. */
export function holdAt(weapon, range, o = {}) {
  const R = roundOf(weapon);
  const z = o.zero ?? R.zero;
  const dz = dropAt(weapon, z, o).drop;
  const dr = dropAt(weapon, range, o).drop;
  // (the bore tilted up so the path crosses the sight's line at the zero; the sight 6 cm over the bore)
  const s = 0.06;
  return ((dz + s) / z) * range - dr - s;
}

/**
 * The direction to hand to the hitscan for a round aimed along dir at something `range` m off:
 * the line of sight bent by the round's fall below it (holdAt) and the wind's push across it.
 */
export function chordDir(weapon, dir, range, o = {}) {
  const L = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = [dir[0] / L, dir[1] / L, dir[2] / L];
  if (!(range > 1)) return d;
  const wind = o.wind ?? [0, 0, 0];
  const hl = Math.hypot(d[0], d[2]) || 1;
  const right = [-d[2] / hl, 0, d[0] / hl];
  const cross = wind[0] * right[0] + wind[2] * right[2];
  const rise = holdAt(weapon, range, { velK: o.velK, zero: o.zero });
  const drift = cross ? dropAt(weapon, range, { velK: o.velK, cross }).drift : 0;
  const q = [d[0] * range + right[0] * drift, d[1] * range + rise, d[2] * range + right[2] * drift];
  const l = Math.hypot(q[0], q[1], q[2]);
  return [q[0] / l, q[1] / l, q[2] / l];
}

/** The time a round takes to `range` m (s). */
export const timeTo = (weapon, range, o = {}) => dropAt(weapon, range, o).t;
