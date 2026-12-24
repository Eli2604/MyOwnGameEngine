/**
 * A clip's poses keyed by the assistant (FEAT-7, WP-ASSISTRIG): the keys a model writes from a short description
 * ("wave the right hand twice over 2 s": the upper arm raised, the forearm swung out and back at 0.5, 1, 1.5 s),
 * checked before editor/assistantAuthoring.js keyClip (op setKeys, and setKey) puts them in the clip:
 *
 *   clampRot(rot, lim)                 a turn (degrees about x, y, z) clamped into a joint's [min, max] per axis:
 *                                      { rot, over: [{ axis, from, to }] }
 *   checkKeys(keys, { length, bones })  each key { bone, t, rot } checked: an unknown bone or a time outside the
 *                                      clip refused (the call fails, naming them and the bones there are), each turn
 *                                      clamped to its joint's limits → { keys: [{ bone, t, u, rot }], clamped }
 *
 * The limits: src/files/rules/assistRig.json (limits; a key's turn over the base pose, as ai/customAnims.js keys
 * it). No DOM, no three.js: test/assistRig.test.js.
 */
import RULES from '../files/rules/assistRig.json' with { type: 'json' };

export const CLIP_LIMITS = Object.fromEntries(Object.entries(RULES.limits).filter(([k]) => k !== '_'));
/** The bones a clip's keys turn (ai/customAnims.js; editor/assistantTools.js CLIP_BONES the same). */
export const KEY_BONES = Object.keys(CLIP_LIMITS);

const AXES = ['x', 'y', 'z'];

/** A turn (degrees about x, y, z) clamped into a joint's limits (3 [min, max] pairs; none: as it is). */
export function clampRot(rot, lim) {
  if (!Array.isArray(rot) || rot.length !== 3 || !rot.every(Number.isFinite)) throw new Error('rot: [x°, y°, z°], three numbers.');
  const out = [...rot], over = [];
  if (lim) {
    for (let a = 0; a < 3; a++) {
      const [lo, hi] = lim[a];
      const v = Math.min(hi, Math.max(lo, rot[a]));
      if (v !== rot[a]) over.push({ axis: AXES[a], from: rot[a], to: v });
      out[a] = v;
    }
  }
  return { rot: out, over };
}

/** Keys checked: unknown bones and times outside the clip refused, turns clamped to the joints' limits. */
export function checkKeys(keys, { length, bones = KEY_BONES, limits = CLIP_LIMITS } = {}) {
  if (!Array.isArray(keys) || !keys.length) throw new Error('keys: [{ bone, t, rot: [x°, y°, z°] }, …], one at least.');
  if (!(length > 0)) throw new Error('The clip has no length.');
  const unknown = [...new Set(keys.map((k) => k?.bone).filter((b) => !bones.includes(b)))];
  if (unknown.length) throw new Error(`No bone ${unknown.map((b) => `"${b}"`).join(', ')}: the bones are ${bones.join(', ')}.`);
  const late = keys.filter((k) => !Number.isFinite(k.t) || k.t < 0 || k.t > length + 1e-6);
  if (late.length) throw new Error(`t: 0 to ${length} s, the clip's length (not ${late.map((k) => k.t).join(', ')}).`);
  const out = [], clamped = [];
  for (const k of keys) {
    const c = clampRot(k.rot, limits[k.bone]);
    for (const o of c.over) clamped.push({ bone: k.bone, t: k.t, ...o });
    out.push({ bone: k.bone, t: k.t, u: Math.min(1, k.t / length), rot: c.rot });
  }
  return { keys: out, clamped };
}
