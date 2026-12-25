/**
 * The lips' texture and cracks (FEAT-373, WP-MOUTH): the upright lines of the lips and their fine cracks, opening as the lips
 * stretch (a smile, a wide mouth, the jaw open, a pout) and closing as they relax; chapped lips in cold, dry and windy weather
 * (a person's exposure building out of doors over time and healing indoors): deeper, drier, paler cracks and dry flakes; moist
 * again when he licks them or with lip balm. Pure (no three.js): the skin shader's chunk (operator/faceMakeup.js MK_LIP_TEX,
 * render/tslFace.js its WebGPU port) draws them from the make-up uniform's lips slot (sim/faceMakeup.js MK_LIP), the face's
 * pose (uFA, uFB, uFT) giving the stretch in the shader as lipStretch does here. Its numbers: src/files/rules/lips.json.
 *
 *   LIPS                           the rules
 *   LIP_FIELDS                     the head editor's sliders (the mouth group): lipLines, lipChapped, lipBalm
 *   lipStretch(A, B, T)            → 0..1 how stretched the lips are by the face's pose (faceAnim.js A, B, T)
 *   crackOpen(stretch, chapped)    → 0..1 how open the cracks are
 *   crackShare(chapped)            → the share of the lines that are cracks
 *   createLips()                   → { chap 0..1, moist 0..1 } a person's lips' exposure
 *   lipWant(env)                   → 0..1 the chapping the weather drives out of doors (env: T, RH, wind, indoor)
 *   lipWeatherStep(L, env, dt)     L stepped by the weather over dt s (sim/bodyWeather.js stepBodyWeather) → L
 *   lipLick(L, env)                a lick: moist, a little more chapped in the cold wind → L
 *   lipValues(face, L)             → { lines, chapped, moist } the shader's (his face's settings over his exposure)
 *   lipUniform(face, L, out, slot) the make-up uniform's lips slot (lines, chapped, moist, 0) → out
 */
import LIPS from '../files/rules/lips.json' with { type: 'json' };

export { LIPS };

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

export const LIP_FIELDS = Object.fromEntries(Object.entries(LIPS.fields).map(([k, F]) => [k, { group: 'mouth', label: F.label, min: F.min, max: F.max }]));
export const LIP_KEYS = Object.keys(LIP_FIELDS);

/** How stretched the lips are (0..1) by the face's pose: A (jaw, lidL, lidR, wide), B (browIn, browOut, corner, lipUp), T (tUp, tOut, funnel, press). */
export function lipStretch(A, B, T) {
  const S = LIPS.stretch;
  const jaw = num(A?.[0]), wide = num(A?.[3]), corner = num(B?.[2]), funnel = num(T?.[2]);
  return clamp(S.jaw * Math.max(jaw, 0) + S.wide * Math.max(wide, 0) + S.pucker * Math.max(-wide, 0) + S.smile * Math.max(corner, 0) + S.pout * Math.max(funnel, 0));
}
/** How open the cracks are (0..1): a little at rest, more as the lips stretch and the more chapped they are. */
export function crackOpen(stretch, chapped = 0) {
  const O = LIPS.cracks.open;
  return clamp(O.rest + O.stretch * clamp(stretch) + O.chapped * clamp(chapped));
}
/** The share of the lines that are cracks (more chapped, more of them). */
export const crackShare = (chapped = 0) => clamp(LIPS.cracks.share + LIPS.cracks.chapShare * clamp(chapped));
/** A crack's half-width as a share of the lines' spacing (closed .. open). */
export const crackWidth = (open) => LIPS.cracks.width[0] + (LIPS.cracks.width[1] - LIPS.cracks.width[0]) * clamp(open);

/** A person's lips: how chapped (0..1) and how moist (0..1). */
export const createLips = () => ({ chap: 0, moist: 0 });

const W = LIPS.weather;
/** Is he out of the weather (env.indoor; or under a roof with no wind at him)? */
const indoorOf = (env) => !!env?.indoor || (num(env?.open, 1) <= 0.05 && Math.hypot(num(env?.wind?.[0]), num(env?.wind?.[1])) < 0.3);
/** The chapping the weather drives out of doors (0..1): the cold, the dry air and the wind, weighted. Indoors 0. */
export function lipWant(env = {}) {
  if (indoorOf(env)) return 0;
  const T = num(env.T, 15), RH = num(env.RH, 0.6), wind = Math.hypot(num(env.wind?.[0]), num(env.wind?.[1]));
  const cold = clamp((W.cold[0] - T) / (W.cold[0] - W.cold[1]));
  const dry = clamp((W.dry[0] - RH) / (W.dry[0] - W.dry[1]));
  const wd = clamp(wind / W.wind);
  // (dry or windy air on warm lips does little: the cold makes it bite)
  return clamp(W.w.cold * cold + (W.w.dry * dry + W.w.wind * wd) * (0.35 + 0.65 * cold));
}
/**
 * L ({ chap, moist }) stepped over dt s by the weather (env: T °C, RH 0..1, wind [x, z] m/s, open 0..1, indoor): out of doors
 * towards the weather's chapping over W.build s (healing, slower, where it drives less); indoors healing over W.heal s; the
 * moist drying off (faster in the wind and the dry air, slower indoors). → L.
 */
export function lipWeatherStep(L, env = {}, dt = 0) {
  if (!L || !(dt > 0)) return L;
  const want = lipWant(env), inside = indoorOf(env);
  if (inside) L.chap -= L.chap * Math.min(1, dt / W.heal);
  else if (want > L.chap) L.chap += (want - L.chap) * Math.min(1, dt / W.build);
  else L.chap += (want - L.chap) * Math.min(1, dt / (W.heal * W.healOut));
  L.chap = clamp(L.chap);
  const wind = Math.hypot(num(env.wind?.[0]), num(env.wind?.[1])), RH = num(env.RH, 0.6);
  const rate = inside ? W.dryIndoor : (1 + W.dryWind * wind) * (1 + W.dryAir * clamp(0.6 - RH));
  L.moist = clamp(L.moist - L.moist * Math.min(1, (dt / W.dryS) * rate));
  if (L.moist < 1e-3) L.moist = 0;
  return L;
}
/** A lick: the lips moist; in the cold wind a little more chapped (the spit drying off them). → L. */
export function lipLick(L, env = {}) {
  if (!L) return L;
  L.moist = 1;
  L.chap = clamp(L.chap + W.lickChap * lipWant(env));
  return L;
}

/** The shader's lips: lines (0..2: the rules' base × (1 + lipLines)), chapped (his face's over the weather's, less the balm's), moist. */
export function lipValues(face, L = null) {
  const F = LIPS.fields, v = (k) => clamp(num(face?.[k]), F[k].min, F[k].max);
  const balm = v('lipBalm'), auto = face?.lipAuto !== false;
  const weather = auto && L ? clamp(num(L.chap)) * (1 - balm) : 0;
  return { lines: 1 + v('lipLines'), chapped: clamp(v('lipChapped') + weather), moist: clamp(Math.max(auto && L ? num(L.moist) : 0, 0.8 * balm)) };
}
/** The make-up uniform's lips slot (vec4 slot: lines, chapped, moist, 0) from his face and his exposure. → out. */
export function lipUniform(face, L, out, slot) {
  const V = lipValues(face, L);
  out[slot * 4] = V.lines;
  out[slot * 4 + 1] = V.chapped;
  out[slot * 4 + 2] = V.moist;
  out[slot * 4 + 3] = 0;
  return out;
}
