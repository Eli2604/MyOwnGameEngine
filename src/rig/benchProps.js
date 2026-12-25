/**
 * Other objects on the Rig's bench, animated with the item in its clips (FEAT-316): a man and a crate, so that he picks
 * it up. Saved with the rig (its rig file's `benchProps` and `propTracks`: rig/rigFiles.js RIG_EDIT_KEYS):
 *
 *   benchProps: [{ id, object (a 📦 library id), label, at: [x, y, z] (m, the item's frame), rot: [x, y, z] (deg),
 *                  scale, grip: { L: [x, y, z], R: [x, y, z] } (its grip points, in its own frame) }]
 *   propTracks: { <animation id>: { <prop id>: { keys: [{ t, at, rot }], events: [{ t, type: grab | release, bone }] } } }
 *
 * Its transform is keyed in the clip (keys, interpolated); a grab attaches it to a carrier (the hands: between both,
 * or one hand, the chest, the hips: rigLayout.json benchProps.carriers) where it is at that moment, and it follows the
 * carrier until a release (then it stays where it was let go, or goes on to its keys after). The hands' IK targets
 * are its grip points: reached for from benchProps.reach s before the grab, let go as long after the release.
 *
 *   BP                                                   the rules (rigLayout.json benchProps)
 *   normalizeBenchProp(p, k), defaultGrips(shape)
 *   addBenchProp(def, { object, label, at, rot, shape }) → def;  removeBenchProp(def, id) → def
 *   setBenchProp(def, id, patch) → def
 *   keyProp(def, anim, id, t, { at, rot }) → def;  unkeyProp(def, anim, id, t) → def
 *   propEvent(def, anim, id, { t, type, bone }) → def;  removePropEvent(def, anim, id, t) → def
 *   propTrack(def, anim, id) → { keys, events }
 *   propPose(def, anim, id, t, carrier) → { at, q: [x, y, z, w], held: bone | null }   (the world = the item's frame)
 *   gripTargets(def, anim, id, t, carrier) → { L, R, w } | null   (the hands' IK targets on its grip points)
 *       carrier(bone, t) → { p: [x, y, z], q: [x, y, z, w] } | null: a carrier's frame at t (the stage's bones; a test's)
 *   handsFrame(L, R, up?) → { p, q }: the frame between two hands (x from the left hand to the right, y up)
 *
 * Pure (three.js's math only; no DOM).
 */
import * as THREE from 'three';
import NAV from '../files/rules/rigLayout.json' with { type: 'json' };

export const BP = NAV.benchProps;
const D2R = Math.PI / 180;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const v3 = (a, d = [0, 0, 0]) => (Array.isArray(a) && a.length === 3 && a.every((x) => Number.isFinite(+x)) ? a.map((x) => +x) : d.slice());
const clone = (o) => JSON.parse(JSON.stringify(o ?? null));
const idOf = (s) => String(s ?? '').split('/').pop().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'object';

/** Its grip points by default: on its two sides (x), at gripHeight of its height, inset a little (its shape's box). */
export function defaultGrips(shape = null) {
  const min = v3(shape?.min, [-0.25, 0, -0.25]), max = v3(shape?.max, [0.25, 0.5, 0.25]);
  const y = r4(min[1] + (max[1] - min[1]) * BP.gripHeight), z = r4((min[2] + max[2]) / 2);
  return { L: [r4(max[0] - BP.inset), y, z], R: [r4(min[0] + BP.inset), y, z] };
}

export function normalizeBenchProp(p = {}, k = 0) {
  const object = String(p.object ?? '').trim();
  return {
    id: String(p.id ?? '').trim() || `${idOf(object)}-${k + 1}`,
    object,
    label: String(p.label ?? p.name ?? '').trim() || object.split('/').pop() || `Object ${k + 1}`,
    at: v3(p.at, BP.place),
    rot: v3(p.rot),
    scale: Number.isFinite(+p.scale) && +p.scale > 0 ? +p.scale : 1,
    grip: { L: v3(p.grip?.L, defaultGrips().L), R: v3(p.grip?.R, defaultGrips().R) },
  };
}
const propsOf = (def) => (Array.isArray(def?.benchProps) ? def.benchProps.map(normalizeBenchProp) : []);

export function addBenchProp(def = {}, { object, label, at, rot, shape, id } = {}) {
  if (!object) throw new Error('Which object? (a 📦 library object)');
  const list = propsOf(def);
  if (list.length >= BP.max) throw new Error(`At most ${BP.max} objects on the bench.`);
  let pid = id ?? `${idOf(object)}-1`, n = 2;
  while (list.some((p) => p.id === pid)) pid = `${idOf(object)}-${n++}`;
  list.push(normalizeBenchProp({ id: pid, object, label, at, rot, grip: defaultGrips(shape) }, list.length));
  return { ...def, benchProps: list };
}
export function removeBenchProp(def = {}, id) {
  const tracks = clone(def.propTracks ?? {});
  for (const a of Object.values(tracks)) delete a[id];
  return { ...def, benchProps: propsOf(def).filter((p) => p.id !== id), propTracks: tracks };
}
export function setBenchProp(def = {}, id, patch = {}) {
  const list = propsOf(def);
  const k = list.findIndex((p) => p.id === id);
  if (k < 0) throw new Error(`No object “${id}” on the bench.`);
  list[k] = normalizeBenchProp({ ...list[k], ...patch, id }, k);
  return { ...def, benchProps: list };
}

/** Its track in a clip: { keys (by time), events (by time) }. */
export function propTrack(def, anim, id) {
  const T = def?.propTracks?.[anim]?.[id] ?? {};
  const keys = (Array.isArray(T.keys) ? T.keys : []).map((k) => ({ t: Math.max(0, +k.t || 0), at: v3(k.at), rot: v3(k.rot) })).sort((a, b) => a.t - b.t);
  const events = (Array.isArray(T.events) ? T.events : []).filter((e) => e && (e.type === 'grab' || e.type === 'release')).map((e) => ({ t: Math.max(0, +e.t || 0), type: e.type, ...(e.type === 'grab' ? { bone: BP.carriers.includes(e.bone) ? e.bone : 'hands' } : {}) })).sort((a, b) => a.t - b.t);
  return { keys, events };
}
function withTrack(def, anim, id, fn) {
  if (!propsOf(def).some((p) => p.id === id)) throw new Error(`No object “${id}” on the bench.`);
  if (!anim) throw new Error('Which clip? (pick an animation first)');
  const tracks = clone(def.propTracks ?? {});
  tracks[anim] ??= {};
  tracks[anim][id] = fn(propTrack(def, anim, id));
  return { ...def, propTracks: tracks };
}
const near = (a, b) => Math.abs(a - b) < 1e-3;
export const keyProp = (def, anim, id, t, { at, rot } = {}) =>
  withTrack(def, anim, id, (T) => ({ ...T, keys: [...T.keys.filter((k) => !near(k.t, t)), { t: r4(t), at: v3(at), rot: v3(rot) }].sort((a, b) => a.t - b.t) }));
export const unkeyProp = (def, anim, id, t) => withTrack(def, anim, id, (T) => ({ ...T, keys: T.keys.filter((k) => !near(k.t, t)) }));
export const propEvent = (def, anim, id, { t, type, bone = 'hands' } = {}) => {
  if (type !== 'grab' && type !== 'release') throw new Error('An event is a grab or a release.');
  return withTrack(def, anim, id, (T) => ({ ...T, events: [...T.events.filter((e) => !near(e.t, t)), { t: r4(t), type, ...(type === 'grab' ? { bone: BP.carriers.includes(bone) ? bone : 'hands' } : {}) }].sort((a, b) => a.t - b.t) }));
};
export const removePropEvent = (def, anim, id, t) => withTrack(def, anim, id, (T) => ({ ...T, events: T.events.filter((e) => !near(e.t, t)) }));

/* ---------------- posing ---------------- */
const qOfRot = (rot) => new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R));
const M = (p, q) => new THREE.Matrix4().compose(new THREE.Vector3(...p), q.isQuaternion ? q : new THREE.Quaternion(...q), new THREE.Vector3(1, 1, 1));
const out = (m, held = null) => {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  m.decompose(p, q, s);
  return { at: p.toArray().map(r4), q: q.toArray().map(r4), held };
};
/** Its keyed transform at t (no keys: where it was put), as a matrix; from: an implicit first key ({ t, m }). */
function keyed(P, keys, t, from = null) {
  const K = keys.map((k) => ({ t: k.t, p: new THREE.Vector3(...k.at), q: qOfRot(k.rot) }));
  if (from) {
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    from.m.decompose(p, q, s);
    K.unshift({ t: from.t, p, q });
    while (K.length > 1 && K[1].t <= from.t) K.splice(1, 1);
  }
  if (!K.length) return M(P.at, qOfRot(P.rot));
  if (t <= K[0].t) return M(K[0].p.toArray(), K[0].q);
  for (let i = 0; i < K.length - 1; i++) {
    const a = K[i], b = K[i + 1];
    if (t <= b.t) {
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return M(a.p.clone().lerp(b.p, u).toArray(), a.q.clone().slerp(b.q, u));
    }
  }
  const z = K.at(-1);
  return M(z.p.toArray(), z.q);
}
const frameM = (f) => (f ? M(f.p, f.q) : null);
/** Its pose at t: keyed, or held by its carrier since the last grab (as it was then), or left where it was released. */
export function propPose(def, anim, id, t, carrier) {
  const P = propsOf(def).find((p) => p.id === id);
  if (!P) return null;
  const { keys, events } = propTrack(def, anim, id);
  let m = null, held = null, since = -Infinity;
  // (walk its events up to t: each grab holds it as it is then; each release leaves it there)
  let cur = { from: null };
  for (const e of events) {
    if (e.t > t) break;
    if (e.type === 'grab' && !held) {
      const base = keyed(P, keys, e.t, cur.from);
      const C = frameM(carrier?.(e.bone, e.t));
      if (!C) continue;
      held = { bone: e.bone, off: C.clone().invert().multiply(base), t: e.t };
    } else if (e.type === 'release' && held) {
      const C = frameM(carrier?.(held.bone, e.t));
      const m0 = C ? C.multiply(held.off) : keyed(P, keys, e.t, cur.from);
      cur = { from: { t: e.t, m: m0 } };
      since = e.t;
      held = null;
    }
  }
  if (held) {
    const C = frameM(carrier?.(held.bone, t));
    m = C ? C.multiply(held.off) : keyed(P, keys, held.t, cur.from);
    return out(m, held.bone);
  }
  m = keyed(P, keys, t, cur.from && since <= t ? cur.from : null);
  return out(m, null);
}

/** The hands' IK targets on its grip points at t, and how much (0..1: reaching for it before the grab, letting go after). */
export function gripTargets(def, anim, id, t, carrier) {
  const P = propsOf(def).find((p) => p.id === id);
  if (!P) return null;
  const { events } = propTrack(def, anim, id);
  // (the hands' grabs only)
  const spans = [];
  let open = null;
  for (const e of events) {
    if (e.type === 'grab' && !open && (e.bone === 'hands' || e.bone === 'handL' || e.bone === 'handR')) open = { a: e.t, b: Infinity, bone: e.bone };
    else if (e.type === 'release' && open) (open.b = e.t), spans.push(open), (open = null);
  }
  if (open) spans.push(open);
  let w = 0, bone = null;
  for (const s of spans) {
    const k = t < s.a ? 1 - (s.a - t) / BP.reach : t > s.b ? 1 - (t - s.b) / BP.reach : 1;
    if (k > w) (w = Math.max(0, Math.min(1, k))), (bone = s.bone);
  }
  if (w <= 0) return null;
  const pose = propPose(def, anim, id, t, carrier);
  const m = M(pose.at, pose.q).multiply(new THREE.Matrix4().makeScale(P.scale, P.scale, P.scale));
  const at = (g) => new THREE.Vector3(...g).applyMatrix4(m).toArray().map(r4);
  return { L: bone === 'handR' ? null : at(P.grip.L), R: bone === 'handL' ? null : at(P.grip.R), w: r4(w) };
}

/** The frame between two hands: at their middle, x from the left hand to the right, y as near up as it can. */
export function handsFrame(L, R, up = [0, 1, 0]) {
  const a = new THREE.Vector3(...L), b = new THREE.Vector3(...R);
  const x = b.clone().sub(a);
  const p = a.clone().add(b).multiplyScalar(0.5).toArray();
  if (x.lengthSq() < 1e-10) return { p, q: [0, 0, 0, 1] };
  x.normalize();
  const y = new THREE.Vector3(...up).addScaledVector(x, -x.dot(new THREE.Vector3(...up)));
  if (y.lengthSq() < 1e-10) y.set(0, 0, 1);
  y.normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  return { p, q: q.toArray() };
}
