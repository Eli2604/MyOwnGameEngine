/**
 * His clip read for the objects on the Rig's bench (FEAT-316, WP-BENCHOBJ): where his hands are at any time of it,
 * without playing it through first, and the moment they come to an object's grip points (the grab's moment).
 *
 *   ownClipCarrier(clip, length?) → carrier(bone, t) | null
 *       a person's own clip (ai/customAnims.js: ik.handL / ik.handR keys [[phase, x, y, z, w]] in his figure's
 *       frame, the item's frame on the bench): his hands where its keys put them; null when it pins no hand
 *   sampledCarrier(root, clip, { bones, base }) → carrier(bone, t)
 *       any clip (a three.js AnimationClip) on a copy of his skeleton (root: the figure's bone tree; bones: the
 *       carriers' bone names { handL, handR, chest, hips }; base: the root's parent in the item's frame, a Matrix4): set to
 *       t and read, his own bones untouched
 *   firstCarrier(...carriers) → carrier: the first that has the bone at t
 *   grabMoment(def, anim, id, carrier, { from, to, step }) → { t, d } | null
 *       the time in [from, to] his hands come nearest its grip points (as it is keyed then, not held), and how far
 *       they are then (m); BP.reachTol: near enough to grab
 *
 * Pure (three.js's math only; no DOM).
 */
import * as THREE from 'three';
import { BP, propPose, handsFrame } from './benchProps.js';
import { evalKeys } from '../operator/animAdjust.js';

const r4 = (v) => Math.round(v * 1e4) / 1e4;

/** A person's own clip: its hand keys read at t (phase t / length). */
export function ownClipCarrier(clip, length = null) {
  const L = clip?.ik?.handL?.keys ?? [], R = clip?.ik?.handR?.keys ?? [];
  if (!L.length && !R.length) return null;
  const len = Math.max(1e-3, +(length ?? clip.length) || 1);
  const loops = !!clip.loop;
  const at = (K, u) => (K.length ? evalKeys(K, u, loops, [0, 0, 0, 0]).slice(0, 3).map(r4) : null);
  return (bone, t) => {
    const u = loops ? (((t / len) % 1) + 1) % 1 : Math.max(0, Math.min(1, t / len));
    const l = at(L, u), r = at(R, u);
    if (bone === 'handL') return l ? { p: l, q: [0, 0, 0, 1] } : null;
    if (bone === 'handR') return r ? { p: r, q: [0, 0, 0, 1] } : null;
    if (bone === 'hands') return l && r ? handsFrame(l, r) : null;
    return null;
  };
}

/** Any clip on a copy of his skeleton: the carriers' frames at t in the root's parent frame (the item's). */
export function sampledCarrier(root, clip, { bones = { handL: 'handL', handR: 'handR', chest: 'chest', hips: 'hips' }, base = null } = {}) {
  if (!root || !clip) return () => null;
  const copy = root.clone(true);
  const holder = new THREE.Group();
  holder.add(copy);
  // (where the root's parent sits in his figure: base, the matrix from it to the item's frame; else at its origin)
  if (base) (holder.matrixAutoUpdate = false), holder.matrix.copy(base);
  const byName = {};
  copy.traverse((o) => o.name && (byName[o.name] ??= o));
  const mixer = new THREE.AnimationMixer(copy);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const cache = new Map();
  const frames = (t) => {
    const k = Math.round(t * 120);
    if (cache.has(k)) return cache.get(k);
    mixer.setTime(Math.max(0, Math.min(clip.duration - 1e-5, t)));
    holder.updateMatrixWorld(true);
    const F = {};
    for (const [c, n] of Object.entries(bones)) {
      const b = byName[n];
      if (!b) continue;
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      b.matrixWorld.decompose(p, q, s);
      F[c] = { p: p.toArray().map(r4), q: q.toArray().map(r4) };
    }
    if (F.handL && F.handR) F.hands = handsFrame(F.handL.p, F.handR.p);
    if (cache.size > 2000) cache.clear();
    cache.set(k, F);
    return F;
  };
  return (bone, t) => frames(t)[bone] ?? null;
}

export const firstCarrier = (...cs) => (bone, t) => {
  for (const c of cs) {
    const f = c?.(bone, t);
    if (f) return f;
  }
  return null;
};

/** The moment his hands come nearest its grip points over [from, to] (its keyed pose: before it is held). */
export function grabMoment(def, anim, id, carrier, { from = 0, to = null, step = BP.sampleStep } = {}) {
  const P = (def?.benchProps ?? []).find((p) => p.id === id);
  if (!P || !carrier) return null;
  const end = to ?? (def.animations ?? []).find((a) => a.id === anim)?.length ?? 1;
  const keyed = { ...def, propTracks: { ...(def.propTracks ?? {}), [anim]: { ...(def.propTracks?.[anim] ?? {}), [id]: { keys: def.propTracks?.[anim]?.[id]?.keys ?? [], events: [] } } } };
  let best = null;
  for (let t = from; t <= end + 1e-6; t += Math.max(1e-3, step)) {
    const L = carrier('handL', t), R = carrier('handR', t);
    if (!L && !R) continue;
    const pose = propPose(keyed, anim, id, t, null);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pose.at), new THREE.Quaternion(...pose.q), new THREE.Vector3(P.scale, P.scale, P.scale));
    let d = 0, n = 0;
    if (L) (d += new THREE.Vector3(...P.grip.L).applyMatrix4(m).distanceTo(new THREE.Vector3(...L.p))), n++;
    if (R) (d += new THREE.Vector3(...P.grip.R).applyMatrix4(m).distanceTo(new THREE.Vector3(...R.p))), n++;
    d /= n;
    if (!best || d < best.d - 1e-9) best = { t: r4(t), d: r4(d) };
  }
  return best;
}
