/**
 * "Rig this" (FEAT-7, WP-ASSISTRIG): a skeleton template fitted to a model's mesh, the assistant's rigModel
 * (editor/assistantRigTools.js), through the engine's own fitters:
 *
 *   - a person: objects/humanFit.js fitHuman (its landmarks from its shape: the head, the shoulders, the hips, the
 *     knees, the feet) and humanWeights (each vertex to its nearest bones' capsules, by distance);
 *   - a four-legged animal: objects/rigFit.js fitQuadruped (its long way the body, its feet in four, its neck and
 *     head ahead, its tail behind) and rigWeights.
 *
 *   templateOf(pos)                    'human' when it stands tall (its height ≥ humanTall × its longest side
 *                                      across), else 'quadruped'
 *   fitTemplate(pos, o)                { kind, rig, frame (its vertices in the bones' frame), weights, check }
 *   fitCheck(frame, bones, weights)    { bones, inside, outside: [names], weights: { min, max }, ok }: each bone
 *                                      within the mesh's bounds (grown by insideMargin of its size), each vertex's
 *                                      weights summing to 1
 *
 * pos: xyz of the mesh in its entry's frame (y up, standing). The numbers: src/files/rules/assistRig.json
 * (template). No DOM, no three.js: test/assistRig.test.js.
 */
import RULES from '../files/rules/assistRig.json' with { type: 'json' };
import { fitQuadruped, rigWeights, turnY, RIG_LIKE } from './rigFit.js';
import { fitHuman, toHumanFrame, humanWeights, personHeight } from './humanFit.js';

export const RIG_TEMPLATE_RULES = RULES.template;
/** The templates rigModel fits (auto: templateOf picks). */
export const RIG_TEMPLATES = ['auto', 'human', 'quadruped'];

/** The bounds of xyz points: { min, max }. */
export function boundsOf(pos) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k + 2 < pos.length; k += 3) {
    for (let a = 0; a < 3; a++) {
      const v = pos[k + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  return { min, max };
}

/** A person (it stands tall) or a four-legged animal (it is long), from the mesh's bounds. */
export function templateOf(pos, rules = RIG_TEMPLATE_RULES) {
  const { min, max } = boundsOf(pos);
  const h = max[1] - min[1], across = Math.max(max[0] - min[0], max[2] - min[2]);
  if (!(h > 0)) throw new Error('The mesh has no height to fit a skeleton to.');
  return h >= rules.humanTall * across ? 'human' : 'quadruped';
}

/** Each bone inside the mesh's bounds (grown by insideMargin of its size), each vertex's weights summing to 1. */
export function fitCheck(frame, bones, weights, rules = RIG_TEMPLATE_RULES) {
  const { min, max } = boundsOf(frame);
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const m = rules.insideMargin * size;
  const outside = [];
  for (const [name, p] of Object.entries(bones)) {
    if (![0, 1, 2].every((a) => p[a] >= min[a] - m && p[a] <= max[a] + m)) outside.push(name);
  }
  let lo = Infinity, hi = -Infinity;
  const W = weights.weight;
  for (let k = 0; k < W.length; k += 4) {
    const s = W[k] + W[k + 1] + W[k + 2] + W[k + 3];
    if (s < lo) lo = s;
    if (s > hi) hi = s;
  }
  const n = Object.keys(bones).length;
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const sums = { min: r4(lo), max: r4(hi) };
  return { bones: n, inside: n - outside.length, outside, weights: sums, ok: !outside.length && Math.abs(lo - 1) <= rules.weightTolerance && Math.abs(hi - 1) <= rules.weightTolerance };
}

/**
 * A template fitted to a mesh. o: { kind: 'auto' | 'human' | 'quadruped', forward ('+x' … : where its head looks;
 * else found), height (m: its size then; a person else as it is if a person's height, else 1.75 m), like (an
 * animal's gait: horse, deer, cattle, sheep) }. → { kind, rig, frame, weights, check }.
 */
export function fitTemplate(pos, o = {}) {
  const kind = !o.kind || o.kind === 'auto' ? templateOf(pos) : o.kind;
  if (kind === 'human') {
    const rig = fitHuman(pos, { forward: o.forward || undefined, height: o.height > 0 ? o.height : personHeight(pos) });
    const frame = toHumanFrame(pos, rig);
    const weights = humanWeights(frame, rig);
    return { kind, rig, frame, weights, check: fitCheck(frame, rig.bones, weights) };
  }
  if (kind === 'quadruped') {
    const rig = fitQuadruped(pos, { forward: o.forward || undefined, height: o.height > 0 ? o.height : undefined, like: RIG_LIKE.includes(o.like) ? o.like : undefined });
    const frame = turnY(pos, rig.yaw).map((v) => v * rig.scale);
    const weights = rigWeights(frame, rig);
    return { kind, rig, frame, weights, check: fitCheck(frame, rig.bones, weights) };
  }
  throw new Error(`kind: one of ${RIG_TEMPLATES.join(', ')}.`);
}
