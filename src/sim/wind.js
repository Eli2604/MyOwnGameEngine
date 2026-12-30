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
 *   gustiness(W)           the weather's gustiness 0..1 (its own W.gusts, else a changeable or a steady weather's)
 *   gustShare(W, speed?)   the gust share a man's hair and clothes swell by (0..1: his wind's fourth)
 *   figureWind(W, t, x, z, out?) → [x, y, z, share]: the weather's 2 m wind at a man there and then, with its gusts
 *                          (WP-HAIRWIND: what the scenes' men and human.html's both blow his hair, beard, body hair and
 *                          clothes with: render/bodyWeatherFx.js, ui/humanWind.js)
 * The gusts' numbers in src/files/rules/wind.json.
 */
import { airAt } from './airAt.js';
import WIND_RULES from '../files/rules/wind.json' with { type: 'json' };

export const WIND = WIND_RULES;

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
export function gustAt(W, t, x = 0, z = 0, R = WIND_RULES) {
  const G = R.gusts;
  const k = G.amp * gustiness(W, R);
  const [ux, uz] = windHeading(W);
  const s = x * ux + z * uz; // (along the wind: a gust blows on down it)
  const U = Math.max(G.minSpeed, W?.windSpeed ?? 0);
  const ph = t - s / U;
  const g = G.fast.w * Math.sin(G.fast.f * ph + G.fast.side * (x * uz - z * ux)) + G.slow.w * Math.sin(G.slow.f * ph + G.slow.ph);
  return 1 + k * g;
}

/** The weather's gustiness (0..1): its own (W.gusts: human.html's Gusts slider), else a changeable weather's or a steady one's. */
export function gustiness(W, R = WIND_RULES) {
  const g = W?.gusts;
  if (g != null && Number.isFinite(+g)) return Math.max(0, Math.min(1, +g));
  return W?.vary === 'changeable' ? R.gusts.changeable : R.gusts.steady;
}

/**
 * The gust share a man's hair, beard, body hair and clothes swell by (0..1, the fourth of his wind: sim/hairSwing.js gustK,
 * render/furShade.js FurSpring, the cloth's): by the wind's speed (speed: the wind at him; default the weather's), × the
 * weather's own gustiness over a steady weather's when it gives one (a weather without: as it always was).
 */
export function gustShare(W, speed = W?.windSpeed ?? 0, R = WIND_RULES) {
  const S = R.share;
  let k = Math.min(1, Math.max(0, speed) / S.full) * S.max;
  if (W?.gusts != null && Number.isFinite(+W.gusts)) k *= gustiness(W, R) / R.gusts.steady;
  return Math.max(0, Math.min(1, k));
}

/**
 * (WP-HAIRWIND) The weather's 2 m wind at a man at (x, z) at time t (s), its gusts on it (gustAt): out [x, y, z, share] (m/s
 * world; share gustShare's). The scenes' men (render/bodyWeatherFx.js: his windLocal) and human.html (ui/humanWind.js) the same.
 */
export function figureWind(W, t = 0, x = 0, z = 0, out = [0, 0, 0, 0], R = WIND_RULES) {
  weatherWind(W, out);
  const U = W?.windSpeed ?? 0;
  if (!(U > 0)) {
    out[3] = 0;
    return out;
  }
  const g = gustAt(W, t, x, z, R);
  out[0] *= g;
  out[2] *= g;
  out[3] = gustShare(W, U, R);
  return out;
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
