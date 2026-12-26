/**
 * Body hair (FEAT-379 stage 2, WP-BODYSCULPT2; the user: "body arms, breast, oksel, .. hairgrowth"; docs/engine/people/body.md
 * "Body hair and wet skin"): how much grows on the arms, the chest (and the line down the belly), the armpits, the legs and
 * the back, by sex, age and a growth setting (0 none or shaved, 1 full). Kept with the body (its layers' skin: `hair`, the
 * growth; none: his sex's own), so the Rig saves it in the agent's file; drawn as a density and a strand look on the skin
 * (render/bodySkin.js, both paths: the uniforms uBH, uBH2 operator/sculptLayers.js sets). Numbers:
 * src/files/rules/bodyHair.json. Pure (no three.js).
 *
 *   BODY_HAIR                        the rules
 *   BH_REGIONS                       ['arms', 'chest', 'armpits', 'legs', 'back']
 *   bodyHairAmounts({ sex, years, growth })  → { arms, chest, armpits, legs, back } (0..1 each)
 *   bodyHairVec(o)                   → [arms, chest, armpits, legs, back, growth, 0, 0]: the uniforms' order (uBH, uBH2)
 *   growthOf(B)                      → a body's growth (0..1: its own, or its sex's default)
 *   setBodyHair(B, g)                → the body with its growth set (null: back to its sex's)
 *   personGrowth(rnd, sex)           → a growth drawn in the rules' range for a person by seed (rnd: () => 0..1)
 */
import RULES from '../files/rules/bodyHair.json' with { type: 'json' };
import { normalizeBody } from './body.js';
import { yearsOf } from './ageYears.js';

export const BODY_HAIR = RULES;
export const BH_REGIONS = RULES.regions;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const sexKey = (s) => (s === 'female' || s === 'woman' ? 'female' : 'male');
/** A piecewise line through [[x, y], …] at x (clamped at its ends). */
export function lineAt(P, x) {
  if (!P?.length) return 1;
  if (x <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) if (x <= P[i][0]) return P[i - 1][1] + ((P[i][1] - P[i - 1][1]) * (x - P[i - 1][0])) / (P[i][0] - P[i - 1][0]);
  return P[P.length - 1][1];
}

/** How much grows in each region (0..1): sex 'male' | 'female', years (none: 30), growth 0..1 (none: the sex's default). */
export function bodyHairAmounts({ sex = 'male', years = 30, growth = null } = {}, R = RULES) {
  const k = sexKey(sex);
  const g = clamp01(Number.isFinite(growth) ? growth : R.growth[k]);
  const y = Number.isFinite(years) ? years : 30;
  const a = lineAt(R.age, y);
  const out = {};
  for (const r of R.regions) out[r] = r3(clamp01(R.sexes[k][r] * g * a * (R.late[r] ? lineAt(R.late[r], y) : 1)));
  return out;
}
/** The amounts in the uniforms' order: uBH (arms, chest, armpits, legs), uBH2 (back, growth, 0, 0). */
export function bodyHairVec(o = {}, R = RULES) {
  const A = bodyHairAmounts(o, R);
  const k = sexKey(o.sex);
  const g = clamp01(Number.isFinite(o.growth) ? o.growth : R.growth[k]);
  return [A.arms, A.chest, A.armpits, A.legs, A.back, r3(g), 0, 0];
}
/** A body's sex for its hair ('female': a woman's skeleton). */
const sexOfBody = (B) => (B?.preset === 'woman' ? 'female' : 'male');
/** A body's growth: its own (layers.skin.hair) or its sex's default. */
export function growthOf(B, R = RULES) {
  const h = B?.layers?.skin?.hair;
  return Number.isFinite(h) ? h : R.growth[sexOfBody(B)];
}
/** The body with its hair's growth set (0..1; null: its sex's default). → the body (normalized). */
export function setBodyHair(B, g) {
  const base = B ?? { preset: 'average' };
  const L = base.layers ? structuredClone(base.layers) : { skin: {} };
  L.skin = { ...(L.skin ?? {}) };
  if (g == null || !Number.isFinite(+g)) delete L.skin.hair;
  else L.skin.hair = r3(clamp01(+g));
  return normalizeBody({ ...base, layers: L }) ?? { preset: base.preset ?? 'average' };
}
/** A person's growth by seed: within the rules' range for the sex (rnd: () => 0..1). */
export function personGrowth(rnd, sex, R = RULES) {
  const [a, b] = R.person[sexKey(sex)];
  return r3(a + (b - a) * rnd());
}
/** The uniforms' values for a figure: B his body, age his looks' stored age (sim/ageYears.js; none: his skin's, else 30 years). */
export function bodyHairOfBody(B, age = null, R = RULES) {
  const a = Number.isFinite(age) ? age : B?.layers?.skin?.age;
  return bodyHairVec({ sex: sexOfBody(B), years: Number.isFinite(a) ? yearsOf(a) : 30, growth: growthOf(B, R) }, R);
}
