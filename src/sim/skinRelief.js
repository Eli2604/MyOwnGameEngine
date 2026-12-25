/**
 * What shows through the skin (FEAT-378 the hands, FEAT-379 the bodies: one approach for both, WP-HANDSCULPT and
 * WP-BODYSCULPT): how much of the bones under it, the tendons and the veins, from the fat over them (0 lean .. 1 plump),
 * the muscle, age, warmth and effort. Pure (no three.js); the numbers are src/files/rules/skinRelief.json.
 *
 *   reliefOf({ fat, muscle, age, warm, effort }, rules)  → { veins, tendons, bones } (bones < 0: dimples over them)
 *   RELIEF_KEYS                                          ['veins', 'tendons', 'bones']
 *   RELIEF_RULES                                         the rules file (the shaders' live weights for warmth and effort)
 *
 * The shaders draw it (the hands: operator/handShader.js on WebGL, render/tslHand.js on WebGPU): the veins a raised,
 * bluish ridge along their paths, the tendons fine ridges, the bones' heads (the knuckles) a rise or, plump, a dimple.
 */
import RULES from '../files/rules/skinRelief.json' with { type: 'json' };

export const RELIEF_RULES = RULES;
export const RELIEF_KEYS = ['veins', 'tendons', 'bones'];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const num = (x, d) => (Number.isFinite(x) ? x : d);

/** How much shows through the skin (each in its rules' range): the fat's leanness, the muscle, age, warmth and effort weighed. */
export function reliefOf(o = {}, rules = RULES) {
  const fat = clamp(num(o.fat, 0.4), 0, 1);
  const x = { lean: 1 - fat, muscle: clamp(num(o.muscle, 0), 0, 1), age: clamp(num(o.age, 0), 0, 1), warm: clamp(num(o.warm, 0), 0, 1), effort: clamp(num(o.effort, 0), 0, 1) };
  const out = {};
  for (const k of RELIEF_KEYS) {
    const R = rules[k];
    let v = R.base;
    for (const w of ['lean', 'muscle', 'age', 'warm', 'effort']) v += (R[w] ?? 0) * x[w];
    out[k] = +clamp(v, R.range[0], R.range[1]).toFixed(3);
  }
  return out;
}
