/**
 * A person's age in years (FEAT-355, WP-HEADEDIT): the looks keep age 0..1 (ai/agents.js LOOKS.age, the body's skin age),
 * every slider, read-out and assistant input shows or takes years. One line, src/files/rules/ageYears.json: `from` years at 0,
 * `to` at 1. Pure.
 *
 *   AGE_YEARS                 the rules
 *   yearsOf(a)                → years (a whole number) for a stored age 0..1 (none: null)
 *   ageOf(years)              → the stored age 0..1 for years (clamped to from..to)
 *   ageInput(v)               → the stored age for an assistant's input: years, or (≤ inputMax) the old 0..1 share
 *   yearsSlider(label)        → { min, max, step, label } for a slider in years
 */
import AGE_YEARS from '../files/rules/ageYears.json' with { type: 'json' };

export { AGE_YEARS };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Years for a stored age 0..1. */
export function yearsOf(a, R = AGE_YEARS) {
  if (!Number.isFinite(a)) return null;
  return Math.round(R.from + (R.to - R.from) * clamp(a, 0, 1));
}
/** The stored age 0..1 for years (2 decimals at most kept by the callers that round). */
export function ageOf(years, R = AGE_YEARS) {
  if (!Number.isFinite(years)) return null;
  return clamp((years - R.from) / (R.to - R.from), 0, 1);
}
/** An assistant's age: years (> inputMax), or the old share 0..1. → the stored age, or null. */
export function ageInput(v, R = AGE_YEARS) {
  const x = +v;
  if (v === null || v === undefined || v === '' || !Number.isFinite(x)) return null;
  return x <= R.inputMax ? clamp(x, 0, 1) : ageOf(x, R);
}
/** A slider in years. */
export const yearsSlider = (label = 'Age (years)', R = AGE_YEARS) => ({ min: R.from, max: R.to, step: R.step, label });
