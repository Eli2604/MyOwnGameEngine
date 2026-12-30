/**
 * Wet skin from sweat, rain or a shower (FEAT-379 stage 2, WP-BODYSCULPT2; the user: "wet body due to sweat, or rain/water
 * shower which drips off"; docs/engine/people/body.md "Body hair and wet skin"). Built on the body weather
 * (sim/bodyWeather.js: per region wet and sweat, the rain from above and the wind's side, the drying by the air, the sweat by
 * his effort and heat): what this adds to it, stepped in stepBodyWeather.
 *
 *  - **A shower** (`env.shower`, mm/h as the rain: indoors, no sky needed): the water from above, on what faces up most
 *    (the head, the shoulders' top), a little on the sides from the spray.
 *  - **The water running down** (`runoff`): what a region holds over `hold` runs on to the region below it (the head to the
 *    neck and the chin, the chest to the belly and on to the thighs, the upper arm to the forearm and the elbow, the hand to
 *    the fingertips…: the rules' `flow`); the sweat over `sweat.run` too (the brow's off the chin). Where it leaves him (the
 *    chin, the elbows, the fingertips) it drips: `st.dripAt` drops a second at each site, which render/bodyWeatherFx.js
 *    dripsFrom drops from his bones there; the total raises his `st.drip`.
 *  - **Drying** is the body weather's own (the air's vapour deficit, wind and sun), so it dries over time as before.
 * The look (render/bodySkin.js, both paths): darker and glossier, the sweat in beads over `sweat.bead`, the water in
 * rivulets over `hold`, the body hair clumped. Numbers: src/files/rules/bodyWet.json. Pure (no three.js).
 *
 *   BODY_WET                        the rules
 *   DRIP_SITES                      ['chin', 'elbowL', 'elbowR', 'fingersL', 'fingersR']
 *   showerOn(st, rate, dt)          the shower's water from above (rate mm/h) for dt s
 *   runoff(st, dt)                  the water and the sweat over their hold run down for dt s; → st.dripAt (drops a second)
 *   wetBody(st, v), sweatBody(st, v)  every region's wet (sweat: by where he sweats) set to v (0..1), its version stepped
 *   bodyWetTest(st, o, dt)          faces.html's test: { shower (mm/h or true), effort, heat (0..1) } stepped dt s in its air
 */
import RULES from '../files/rules/bodyWet.json' with { type: 'json' };
import { BW, BW_REGIONS, REGION_GEO, stepBodyWeather } from './bodyWeather.js';

export const BODY_WET = RULES;
export const DRIP_SITES = RULES.sites;
// (its regions counted when first used: sim/bodyWeather.js imports this module, so nothing of it is read as it loads)
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The flow table as indices: per region [[to (region index, or -1 - site index, or null: lost), share]]. */
function flowOf(R) {
  if (R._flow) return R._flow;
  const F = BW_REGIONS.map((r) =>
    (R.flow[r] ?? []).map(([to, s]) => {
      const i = BW_REGIONS.indexOf(to);
      if (i >= 0) return [i, s];
      const k = R.sites.indexOf(to);
      return [k >= 0 ? -1 - k : null, s];
    }),
  );
  Object.defineProperty(R, '_flow', { value: F, enumerable: false });
  return F;
}

/** The shower's water from above (rate: mm/h, as the rain's) for dt s: each region's catch its share facing up and the spray. */
export function showerOn(st, rate, dt, R = RULES) {
  if (!(rate > 0) || !(dt > 0)) return st;
  const m = st.m, NR = BW_REGIONS.length;
  for (let i = 0; i < NR; i++) {
    const c = REGION_GEO[i].up * R.shower.up + R.shower.side;
    m[i * 4] = Math.min(1, m[i * 4] + BW.wetK * rate * c * dt);
    // (a shower washes the sweat off with it)
    m[i * 4 + 3] = Math.max(0, m[i * 4 + 3] - BW.wetK * rate * c * dt);
  }
  return st;
}

let _out = null;
/**
 * The water (wet over `hold`) and the sweat (over `sweat.run`) run down for dt s: each region's excess × runK a second moves on
 * by the rules' flow (top down, so a step carries it one region on); what reaches a drip site drips there. → st.dripAt
 * ({ site: drops a second }, eased), the most of it raising st.drip.
 */
export function runoff(st, dt, R = RULES) {
  if (!(dt > 0)) return st;
  const m = st.m, F = flowOf(R), NR = BW_REGIONS.length;
  _out ??= new Float32Array(NR * 2);
  const site = new Float32Array(R.sites.length);
  const k = 1 - Math.exp(-R.runK * dt);
  _out.fill(0);
  for (let i = 0; i < NR; i++) {
    const wet = m[i * 4], sw = m[i * 4 + 3];
    // (under the water he stands in (st.inWater: its line, m over his soles): nothing runs off, it is soaked)
    const G = REGION_GEO[i], wl = st.inWater ?? 0;
    const kk = k * (wl > 0 ? 1 - clamp01((wl - G.lo) / Math.max(0.01, G.hi - G.lo)) : 1);
    _out[i * 2] = Math.max(0, wet - R.hold) * kk;
    _out[i * 2 + 1] = Math.max(0, sw - R.sweat.run) * kk;
  }
  for (let i = 0; i < NR; i++) {
    const ow = _out[i * 2], os = _out[i * 2 + 1];
    if (ow + os <= 0) continue;
    m[i * 4] -= ow;
    m[i * 4 + 3] -= os;
    for (const [to, s] of F[i]) {
      if (to == null) continue;
      if (to >= 0) {
        m[to * 4] = Math.min(1, m[to * 4] + ow * s);
        m[to * 4 + 3] = Math.min(1, m[to * 4 + 3] + os * s);
      } else site[-1 - to] += (ow + os) * s;
    }
  }
  const D = R.drips;
  const e = 1 - Math.exp(-dt / D.tau);
  const at = (st.dripAt ??= Object.fromEntries(R.sites.map((s) => [s, 0])));
  let most = 0;
  R.sites.forEach((s, j) => {
    const want = Math.min(D.max, (site[j] / dt) * D.per);
    at[s] += (want - at[s]) * e;
    if (at[s] < 1e-3) at[s] = 0;
    most += at[s];
  });
  if (most > (st.drip ?? 0)) st.drip = most;
  return st;
}

/** Every region's wet set to v (0..1). */
export function wetBody(st, v) {
  const w = clamp01(+v || 0);
  for (let i = 0; i < BW_REGIONS.length; i++) st.m[i * 4] = w;
  st.version = (st.version ?? 0) + 1;
  return st;
}
/** Sweat on the head region only (the forehead's beads), 0..1 × where it sweats (the brow). */
export function sweatHead(st, v) {
  const w = clamp01(+v || 0);
  const i = 0; // 'head'
  st.m[i * 4 + 3] = clamp01(w * (REGION_GEO[i]?.sw ?? 0.7) * 1.15);
  st.version = (st.version ?? 0) + 1;
  return st;
}
/** Every region's sweat set to v (0..1) × where he sweats (REGION_GEO.sw: the back, the armpits, the chest, the brow most). */
export function sweatBody(st, v) {
  const w = clamp01(+v || 0);
  for (let i = 0; i < BW_REGIONS.length; i++) st.m[i * 4 + 3] = clamp01(w * REGION_GEO[i].sw * 1.15);
  st.version = (st.version ?? 0) + 1;
  return st;
}
/**
 * faces.html's wet test for dt s: o { shower (mm/h; true: the rules' rate), effort 0..1 (his exertion: the sweat by his heat),
 * heat 0..1 (the air from the test's T to its hotT) }: the body weather stepped standing, in no rain (the shower, the runoff,
 * the sweat and the drying all its own).
 */
export function bodyWetTest(st, o = {}, dt = 0, R = RULES) {
  if (!(dt > 0)) return st;
  const T = R.test.T + (R.test.hotT - R.test.T) * clamp01(+o.heat || 0);
  const shower = o.shower === true ? R.test.shower : Math.max(0, +o.shower || 0);
  const env = { T, RH: R.test.RH, sun: 0, rain: 0, snow: 0, wind: [0, 0], gust: 0, open: 0, water: 0, puddle: 0, snowDepth: 0, ground: null, shower };
  return stepBodyWeather(st, env, { speed: 0, stance: 'stand', yaw: 0, exert: clamp01(+o.effort || 0) }, dt);
}
