/**
 * How well a person sees (FEAT-460, WP-SIGHT; src/files/rules/eyeSight.json; docs/engine/people/eyes.md "Sight"): one number,
 * 1 sharp .. 0 blind, his looks' own (looks.sight, the 👁 eyes pane's slider, the Rig's) or, left out, his age's (presbyopia and
 * the lens clouding from the mid-forties, faster after 60; a child's eyes sharp). The same number draws his eyes (the lens's
 * haze over the pupil, the arcus ring, a blind eye's milky white, the pupil slower and less: operator/faceAnim.js,
 * operator/eyeLife.js, operator/garment.js, render/tslFace.js) and is his sight in the game (ai/perception.js senses: his range,
 * the detail he makes out, his time to notice; blind, he sees nothing and goes by his ears). Pure: no three.js.
 *
 *   EYE_SIGHT                   the rules
 *   sightValue(v)               → a sight as kept (0..1, 3 decimals), or undefined (none: by his age)
 *   sightByAge(a)               → the sight his stored age gives (none: 1)
 *   sightOf(looks, body)        → his sight: looks.sight, else his age's (his body's skin age if it has its own, else his looks')
 *   yearsOfLooks(looks, body)   → his years (null: none)
 *   eyeLookOf(sight, years)     → { haze, arcus } his eyes drawn by it (0..1; arcus × the ring's mix)
 *   pupilSight(sight)           → { tau, swing }: the pupil's time constants × tau, its swing about the base × swing
 *   sightSenses(sight)          → { range, blind, hearing, react, acuity }: his senses' factors (ai/perception.js)
 *   agentSight(a)               → an agent's sight: a.sight, else his looks'
 */
import SIGHT from '../files/rules/eyeSight.json' with { type: 'json' };
import { yearsOf, AGE_MAX } from './ageYears.js';

export const EYE_SIGHT = SIGHT;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r3 = (x) => +x.toFixed(3) + 0;
/** The curve's amount at x ([x, amount] knots, straight between them, flat outside: sim/ageLook.js curveAt's rule). */
function at(K, x) {
  if (!Array.isArray(K) || !K.length || !Number.isFinite(x)) return 0;
  if (x <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (x <= K[i][0]) {
      const [x0, y0] = K[i - 1], [x1, y1] = K[i];
      return y0 + ((y1 - y0) * (x - x0)) / Math.max(1e-9, x1 - x0);
    }
  return K[K.length - 1][1];
}

/** A sight as kept in his looks: 0..1 (3 decimals); anything else undefined (his age's). */
export function sightValue(v) {
  if (v === null || v === undefined || v === '') return undefined;
  const x = +v;
  return Number.isFinite(x) ? r3(clamp(x, 0, 1)) : undefined;
}
/** His years from his stored age (sim/ageLook.js storedAgeOf's rule: his body's skin age if it has its own, else his looks'); none: null. */
export function yearsOfLooks(looks, body) {
  const s = body?.layers?.skin?.age;
  const a = Number.isFinite(s) ? s : Number.isFinite(looks?.age) ? looks.age : null;
  return a == null ? null : yearsOf(clamp(a, -10, AGE_MAX));
}
/** The sight a stored age gives (1 - the rules' loss at his years); none: 1. */
export function sightByAge(a, R = SIGHT) {
  if (!Number.isFinite(a)) return 1;
  return r3(clamp(1 - at(R.age.loss, yearsOf(clamp(a, -10, AGE_MAX))), 0, 1));
}
/** His sight: his looks' own (looks.sight), else his age's. */
export function sightOf(looks, body, R = SIGHT) {
  const own = sightValue(looks?.sight);
  if (own !== undefined) return own;
  const y = yearsOfLooks(looks, body);
  return y == null ? 1 : r3(clamp(1 - at(R.age.loss, y), 0, 1));
}
/** His eyes drawn by his sight (and his years, for the arcus): { haze 0..1, arcus 0..mix }. */
export function eyeLookOf(sight, years = null, R = SIGHT) {
  const loss = 1 - clamp(Number.isFinite(sight) ? sight : 1, 0, 1), L = R.look;
  const haze = r3(clamp(at(L.haze, loss), 0, 1));
  const ar = Math.max(years == null ? 0 : at(L.arcusAge, years), at(L.arcusLoss, loss));
  return { haze, arcus: r3(clamp(ar, 0, 1) * L.arcus.mix) };
}
/** The pupil of his eyes: { tau (× its time constants: slower), swing (× its swing about the base: less) }. */
export function pupilSight(sight, R = SIGHT) {
  const loss = 1 - clamp(Number.isFinite(sight) ? sight : 1, 0, 1);
  return { tau: 1 + R.pupil.slow * loss, swing: 1 - R.pupil.less * loss };
}
/** His senses by his sight: { range (× his sight range), blind, hearing (×), react (× his time to notice), acuity (× a target's size) }. */
export function sightSenses(sight, R = SIGHT) {
  const s = clamp(Number.isFinite(sight) ? sight : 1, 0, 1), loss = 1 - s, G = R.game;
  const blind = s < G.blindBelow;
  return { range: blind ? 0 : at(G.range, s), blind, hearing: 1 + G.hearing * loss, react: 1 + G.react * loss, acuity: at(G.acuity, s) };
}
/** An agent's sight: his own (a.sight: a scene's, a test's), else his looks' (sightOf). */
export function agentSight(a) {
  const own = sightValue(a?.sight);
  return own !== undefined ? own : a?.looks ? sightOf(a.looks, a.body) : 1;
}
