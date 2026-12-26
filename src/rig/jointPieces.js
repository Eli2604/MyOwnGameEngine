import * as THREE from 'three';

/**
 * A 📦 object's pieces moved by its rig file's joints (FEAT-243: the container crane's gantry, trolley and hoist, as the
 * terminal drives them; any rig whose joints name the pieces they carry). A joint: { parent, type: 'slide' | (a turn),
 * axis: 'x' | 'y' | 'z' | [x, y, z], pivot (a turn's, the object's frame), pieces: [names] }. Its value: a slide's
 * offset from where the object has the piece (m), a turn's angle (rad). An animation's `keys`: { joint: [[t, value],
 * …] } (s), linear between them, held at its ends: what the Rig plays for it.
 *
 *   sampleKeys(keys, t)               → { joint: value } at t
 *   keyedAnimations(rig)              → its animations with keys ([{ id, name, length, keys }])
 *   bindJointNodes(group, joints)     → { nodes } its joints' groups in the object drawn with them (objectModel's joints)
 *   poseJointNodes(B, values)         each set by its value (a slide from its rest, a turn about its pivot)
 *   jointPoser(rig, group)            → (anim, t) => its keyed animation played (looped), else at rest; null: no joints
 */
const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const axisOf = (a) => (Array.isArray(a) ? a : AX[a] ?? AX.x);

export function sampleKeys(keys, t) {
  const out = {};
  for (const [j, K] of Object.entries(keys ?? {})) {
    if (!Array.isArray(K) || !K.length) continue;
    if (t <= K[0][0]) out[j] = K[0][1];
    else if (t >= K[K.length - 1][0]) out[j] = K[K.length - 1][1];
    else
      for (let i = 1; i < K.length; i++)
        if (t <= K[i][0]) {
          const [t0, v0] = K[i - 1], [t1, v1] = K[i];
          out[j] = v0 + ((v1 - v0) * (t - t0)) / Math.max(1e-9, t1 - t0);
          break;
        }
  }
  return out;
}

export function keyedAnimations(rig) {
  return (rig?.animations ?? []).filter((a) => a?.keys && Object.keys(a.keys).length).map((a) => ({ id: a.id, name: a.name ?? a.id, length: a.length ?? Math.max(...Object.values(a.keys).map((K) => K.at(-1)?.[0] ?? 0)), keys: a.keys }));
}

const _a = new THREE.Vector3();
/**
 * Its joints' nodes in the object as drawn with them (render/objectFiles.js objectModel(id, { joints }): a group a joint,
 * named as the joint, its pieces in it, nested by the joints' parents): each its rest place.
 */
export function bindJointNodes(group, joints) {
  const nodes = [];
  for (const [id, J] of Object.entries(joints ?? {})) {
    if (!J?.pieces?.length) continue;
    let o = null;
    group.traverse((q) => {
      if (!o && q !== group && q.name === id && !q.isMesh) o = q;
    });
    if (o) nodes.push({ id, J, o, rest: o.position.clone(), restQ: o.quaternion.clone() });
  }
  return { nodes };
}

/** Its joints set by their values: a slide along its axis from its rest, a turn about its axis (at its pivot). */
export function poseJointNodes(B, values = {}) {
  for (const { id, J, o, rest, restQ } of B.nodes) {
    const v = values[id] ?? 0;
    const ax = _a.fromArray(axisOf(J.axis)).normalize();
    if (J.type === 'slide') {
      o.position.copy(rest).addScaledVector(ax, v);
      o.quaternion.copy(restQ);
    } else {
      o.position.copy(rest);
      o.quaternion.setFromAxisAngle(ax, v).premultiply(restQ);
    }
  }
}

/** A rig item's poser (the Rig's stand-in, rig/standIn.js): its keyed animation by its id at t (looped), else at rest. */
export function jointPoser(rig, group) {
  const B = bindJointNodes(group, rig?.joints);
  if (!B.nodes.length) return null;
  const A = keyedAnimations(rig);
  return (anim, t) => {
    const a = A.find((x) => x.id === anim || x.name === anim);
    poseJointNodes(B, a ? sampleKeys(a.keys, a.length > 0 ? t % a.length : 0) : {});
    return a?.id ?? null;
  };
}
