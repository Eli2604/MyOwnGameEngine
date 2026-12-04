/**
 * The wind at a point: one place for "how does the air move here".
 *
 * The weather gives the wind 2 m over open ground: `windSpeed` (m/s) and `windDir` (degrees, the way it
 * blows TOWARDS: 0 +x, 90 +z). Where the simulation runs its air (sim/air.js: the grid's velocity,
 * sheltered in the lee, faster over the tops and through the gaps, the fans and hoses, a rotor's wash,
 * a blast's wind: sim/airAt.js) that is the wind; elsewhere it is the weather's, by the height
 * (a power law over land, the log profile over the sea) and, when asked, with its gusts.
 *
 *   windAt(sim, x, y, z, out?, o?) → out { vx, vy, vz, speed, inside (in the air's grid) }
 *       o.above   the height over the ground or the sea the profile is for (default y)
 *       o.sea     the profile over the sea (its roughness 0.2 mm) instead of over land
 *       o.gusts   the weather's gusts (a smooth ±15 %, ±30 % when it is changeable) by time and place
 *       o.air     false: the weather's only (not the air's grid)
 *   weatherWind(W, out?)   the weather's 2 m wind as a vector [x, 0, z] (m/s)
 *   windHeading(W)         the unit way it blows towards [x, z]
 *   windProfile(h, sea?)   × the 2 m wind at height h (over land at most × 1.3: as the air model lays it on)
 *   gustAt(W, t, x, z)     × the wind of the weather's gusts there and then
 */
import { airAt } from './airAt.js';

export const SEA_Z0 = 2e-4; // m, the sea's roughness length
const LOG_SEA_2 = Math.log(2 / SEA_Z0);

/** The wind's height profile (× the 2 m wind): a power law over land (≤ 1.3), the log profile over the sea. */
export function windProfile(height, sea = false) {
  if (sea) return Math.log(Math.max(0.2, height) / SEA_Z0) / LOG_SEA_2;
  const p = Math.pow(Math.max(height, 0.05) / 2, 0.2);
  return p > 1.3 ? 1.3 : p;
}

/** The unit way the weather's wind blows towards, [x, z]. */
export function windHeading(W) {
  const a = ((W?.windDir ?? 0) * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
}

/** The weather's wind 2 m over open ground as a vector [x, 0, z] (m/s). */
export function weatherWind(W, out = [0, 0, 0]) {
  const U = W?.windSpeed ?? 0;
  if (!(U > 0)) {
    out[0] = out[1] = out[2] = 0;
    return out;
  }
  const a = ((W.windDir ?? 0) * Math.PI) / 180;
  out[0] = Math.cos(a) * U;
  out[1] = 0;
  out[2] = Math.sin(a) * U;
  return out;
}

/**
 * The weather's gusts: × the wind at (x, z) at time t (s). Smooth (a few seconds a gust), travelling
 * with the wind, the same for everything there (a flag, a flame, a bullet feel the same gust); ±15 %,
 * ±30 % when the weather is changeable. No random draw (a query never moves the simulation's stream).
 */
export function gustAt(W, t, x = 0, z = 0) {
  const k = W?.vary === 'changeable' ? 0.3 : 0.15;
  const [ux, uz] = windHeading(W);
  const s = x * ux + z * uz; // (along the wind: a gust blows on down it)
  const U = Math.max(1, W?.windSpeed ?? 0);
  const ph = t - s / U;
  const g = 0.6 * Math.sin(0.9 * ph + 0.05 * (x * uz - z * ux)) + 0.4 * Math.sin(0.37 * ph + 1.3);
  return 1 + k * g;
}

const P = [0, 0, 0];
/** The wind at (x, y, z) (the world's metres): see the top of the file. */
export function windAt(sim, x, y, z, out = {}, o = {}) {
  const w = sim?.world;
  out.inside = false;
  out.vx = out.vy = out.vz = 0;
  if (o.air !== false && w?.vx) {
    P[0] = x;
    P[1] = y;
    P[2] = z;
    airAt(w, P, out);
  }
  if (!out.inside) {
    const W = sim?.weather;
    const U = W?.windSpeed ?? 0;
    if (U > 0) {
      const a = ((W.windDir ?? 0) * Math.PI) / 180;
      const f = U * windProfile(o.above ?? y, !!o.sea) * (o.gusts ? gustAt(W, w?.time ?? 0, x, z) : 1);
      out.vx += Math.cos(a) * f;
      out.vz += Math.sin(a) * f;
    }
  }
  out.speed = Math.hypot(out.vx, out.vy, out.vz);
  return out;
}
