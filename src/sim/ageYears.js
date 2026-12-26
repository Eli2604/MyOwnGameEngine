/**
 * A person's age in years (FEAT-355, WP-HEADEDIT; FEAT-360, WP-FACELAB: 0 to 150 years): the looks keep the age as a share
 * on the adult line (ai/agents.js LOOKS.age, the body's skin age: `adult[0]` years at 0, `adult[1]` at 1, as before, so an
 * agent's file and every reader keep their meaning), below 0 for a child, above 1 past `adult[1]`; every slider, read-out
 * and assistant input shows or takes whole years, `from` .. `to`. One line, src/files/rules/ageYears.json. Pure.
 *
 *   AGE_YEARS                 the rules
 *   AGE_MIN, AGE_MAX          the stored share at `from` and at `to` (below 0, above 1)
 *   yearsOf(a)                → years (a whole number, within from..to) for a stored age (none: null)
 *   ageOf(years)              → the stored age for years (within from..to)
 *   ageInput(v)               → the stored age for an assistant's input: years, or (≤ inputMax) the old 0..1 share
 *   childOf(a)                → how much a child (1 at `from`, 0 from adult[0] on): what the body would read
 *   yearsSlider(label)        → { min, max, step, label } for a slider in years
 */
import AGE_YEARS from '../files/rules/ageYears.json' with { type: 'json' };

export { AGE_YEARS };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const span = (R) => R.adult[1] - R.adult[0];

/** The stored age for years, on the adult line (not clamped). */
const share = (years, R) => (years - R.adult[0]) / span(R);
export const AGE_MIN = share(AGE_YEARS.from, AGE_YEARS);
export const AGE_MAX = share(AGE_YEARS.to, AGE_YEARS);

/** Years for a stored age (whole years, within from..to). */
export function yearsOf(a, R = AGE_YEARS) {
  if (!Number.isFinite(a)) return null;
  return clamp(Math.round(R.adult[0] + span(R) * a) + 0, R.from, R.to); // (+ 0: never -0)
}
/** The stored age for years (callers round it to 3 decimals: a year is 0.015 of it, so whole years come back). */
export function ageOf(years, R = AGE_YEARS) {
  if (!Number.isFinite(years)) return null;
  return share(clamp(years, R.from, R.to), R);
}
/** An assistant's age: years (> inputMax), or the old share 0..1. → the stored age, or null. */
export function ageInput(v, R = AGE_YEARS) {
  const x = +v;
  if (v === null || v === undefined || v === '' || !Number.isFinite(x)) return null;
  return x <= R.inputMax ? clamp(x, 0, 1) : ageOf(x, R);
}
/** How much a child (1 at from, 0 at adult[0] and after). */
export function childOf(a, R = AGE_YEARS) {
  if (!Number.isFinite(a) || a >= 0) return 0;
  const y = R.adult[0] + span(R) * a;
  return clamp((R.adult[0] - y) / Math.max(1e-6, R.adult[0] - R.from), 0, 1);
}
/** A slider in years. */
export const yearsSlider = (label = 'Age (years)', R = AGE_YEARS) => ({ min: R.from, max: R.to, step: R.step, label });
