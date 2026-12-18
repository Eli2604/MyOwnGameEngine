import * as THREE from 'three';
import { cullSkinned } from './culling.js';

/**
 * Bones placed by code in their rig root's frame (FEAT-208, PLAN3 HM): the dragon's, the snakes', the kraken's arms.
 * Each frame the code that poses a creature sets each bone's place in its root's frame (userData.R: the spine from the
 * trail, a leg by its IK, a wing by its beat); then
 *   bonesLocal(list)      each bone's matrix relative to its parent bone (a rigid, keyable one's also as its
 *                         position and quaternion, its rest the place the code gave it: a clip plays over that)
 *   (a clip played on them: rig/beastClips.js playClip, by their position and quaternion)
 *   bonesFromLocal(list)  their places again down the chain, after a clip turned some
 *   bonesWorld(list, root)  their world matrices for the skin (root's × place)
 * A rigid bone (rigBone(…, true)) is keyable: its place a turn and a move, no scale. Another one (a leaf) may carry a
 * stretch or a bend in its matrix (a shin reaching, a wing's ray bent by the air).
 *   skinParts(parts, skeleton, parent) the parts placed on bones (each wholly on one) as one skinned mesh a material
 */
const ONE = new THREE.Vector3(1, 1, 1);
const _s = new THREE.Vector3();

/** A bone (parent first: a bone or the rig's root), placed in the root's frame by userData.R. */
export function rigBone(name, parent, rigid = false) {
  const b = new THREE.Bone();
  b.name = name;
  b.matrixAutoUpdate = rigid;
  b.userData.R = new THREE.Matrix4();
  b.userData.Ri = null; // (its place's inverse, for its children: kept while it has bones under it)
  b.userData.rest = new THREE.Vector3();
  parent.add(b);
  if (parent.isBone) parent.userData.Ri ??= new THREE.Matrix4();
  return b;
}

/** Each bone's matrix from its place, relative to its parent bone (parents first in the list). */
export function bonesLocal(list) {
  for (let i = 0; i < list.length; i++) {
    const b = list[i], U = b.userData, P = b.parent;
    if (P.isBone) b.matrix.multiplyMatrices(P.userData.Ri, U.R);
    else b.matrix.copy(U.R);
    if (U.Ri) U.Ri.copy(U.R).invert();
    if (b.matrixAutoUpdate) {
      b.matrix.decompose(b.position, b.quaternion, _s);
      U.rest.copy(b.position);
    }
  }
}

/** Their places again from their matrices, down the chain (a rigid one's from its position and quaternion). */
export function bonesFromLocal(list) {
  for (let i = 0; i < list.length; i++) {
    const b = list[i], U = b.userData, P = b.parent;
    if (b.matrixAutoUpdate) b.matrix.compose(b.position, b.quaternion, ONE);
    if (P.isBone) U.R.multiplyMatrices(P.userData.R, b.matrix);
    else U.R.copy(b.matrix);
    if (U.Ri) U.Ri.copy(U.R).invert();
  }
}

/** Their world matrices: the root's × their place. */
export function bonesWorld(list, root) {
  const W = root.matrixWorld;
  for (let i = 0; i < list.length; i++) list[i].matrixWorld.multiplyMatrices(W, list[i].userData.R);
}

const _n = new THREE.Matrix3();
/**
 * Parts carried each wholly by one bone, as skinned meshes: one a material (in the order the parts come, so a part's
 * vertices keep their order within it). parts: [{ mesh, bone (its index in the skeleton), bake (Matrix4: the part's
 * shape in its bone's frame) }]. The meshes are added to parent. extra: attributes of their own carried too (a phoenix's
 * feathers' aSeed: copied as they are); each mesh drawn in its first part's render order. → [SkinnedMesh]
 */
export function skinParts(parts, skeleton, parent, { pad = 0.05, extra = [] } = {}) {
  const groups = new Map();
  for (const q of parts) {
    const m = q.mesh.material;
    if (!groups.has(m)) groups.set(m, []);
    groups.get(m).push(q);
  }
  const out = [];
  for (const [mat, list] of groups) {
    let nv = 0, ni = 0;
    const names = ['position', 'normal', 'uv', 'color', ...extra].filter((a) => list.some((q) => q.mesh.geometry.attributes[a]));
    const size = Object.fromEntries(names.map((a) => [a, list.find((q) => q.mesh.geometry.attributes[a]).mesh.geometry.attributes[a].itemSize]));
    for (const q of list) {
      const g = q.mesh.geometry;
      nv += g.attributes.position.count;
      ni += g.index ? g.index.count : g.attributes.position.count;
    }
    const A = Object.fromEntries(names.map((a) => [a, new Float32Array(nv * size[a])]));
    const I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
    const sI = new Uint16Array(nv * 4), sW = new Float32Array(nv * 4);
    let v0 = 0, i0 = 0, cast = false, recv = false;
    const p = new THREE.Vector3();
    for (const q of list) {
      const g = q.mesh.geometry, n = g.attributes.position.count, M = q.bake;
      _n.getNormalMatrix(M);
      for (const a of names) {
        const src = g.attributes[a], dst = A[a], w = size[a];
        if (!src) continue; // (left 0, as a missing attribute reads)
        for (let i = 0; i < n; i++) {
          if (a === 'position' || a === 'normal') {
            p.fromBufferAttribute(src, i);
            if (a === 'position') p.applyMatrix4(M);
            else p.applyMatrix3(_n).normalize();
            dst[(v0 + i) * 3] = p.x, dst[(v0 + i) * 3 + 1] = p.y, dst[(v0 + i) * 3 + 2] = p.z;
          } else for (let c = 0; c < w; c++) dst[(v0 + i) * w + c] = src.getComponent(i, c);
        }
      }
      for (let i = 0; i < n; i++) (sI[(v0 + i) * 4] = q.bone), (sW[(v0 + i) * 4] = 1);
      const flip = M.determinant() < 0;
      const idx = g.index ? g.index.array : null, m = idx ? idx.length : n;
      for (let k = 0; k < m; k += 3) {
        const a = idx ? idx[k] : k, b = idx ? idx[k + 1] : k + 1, c = idx ? idx[k + 2] : k + 2;
        I[i0 + k] = v0 + a;
        I[i0 + k + 1] = v0 + (flip ? c : b);
        I[i0 + k + 2] = v0 + (flip ? b : c);
      }
      v0 += n;
      i0 += m;
      cast ||= q.mesh.castShadow;
      recv ||= q.mesh.receiveShadow;
    }
    const geo = new THREE.BufferGeometry();
    for (const a of names) geo.setAttribute(a, new THREE.BufferAttribute(A[a], size[a]));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4));
    const sm = new THREE.SkinnedMesh(geo, mat);
    sm.castShadow = cast;
    sm.receiveShadow = recv;
    sm.renderOrder = list[0].mesh.renderOrder;
    sm.bind(skeleton, new THREE.Matrix4());
    parent.add(sm);
    cullSkinned(sm, { pad });
    out.push(sm);
  }
  return out;
}

/*
 * A skeleton solved flat (FEAT-208, PLAN3 HM: the apes' and the monkeys' bones, each set in the figure's own frame by
 * its pose's solve each frame) made keyable as a hierarchy: a clip by keys (rig/beastClips.js playClip) turns each
 * bone under its parent, so a keyed shoulder carries the arm. Its proxies F.b hold each bone's turn and place under
 * its parent (flatToLocal), a clip plays on them, the flat bones are set again from them down the chain
 * (localToFlat). With no clip nothing of this runs: the solve's bones are drawn as they were.
 *   flatRig(names, parentOf)   → { b: { name → proxy }, list: [{ o, i, p }] } (parents first; p -1 for the root)
 *   flatToLocal(R, bones)      the proxies from the flat bones (each one's rest its place now: a layer keeps it)
 *   localToFlat(R, bones)      the flat bones from the proxies
 */
export function flatRig(names, parentOf) {
  const index = new Map(names.map((n, i) => [n, i]));
  const b = {}, list = [];
  const added = new Set();
  const add = (i) => {
    if (added.has(i)) return;
    const pn = parentOf(names[i]);
    const p = pn != null && index.has(pn) ? index.get(pn) : -1;
    if (p >= 0) add(p);
    const o = new THREE.Object3D();
    o.name = names[i];
    o.userData.rest = new THREE.Vector3();
    b[names[i]] = o;
    list.push({ o, i, p });
    added.add(i);
  };
  names.forEach((_, i) => add(i));
  return { b, list };
}
const _fq = new THREE.Quaternion();
export function flatToLocal(R, bones) {
  for (const { o, i, p } of R.list) {
    const B = bones[i];
    if (p < 0) {
      o.position.copy(B.position);
      o.quaternion.copy(B.quaternion);
    } else {
      const P = bones[p];
      _fq.copy(P.quaternion).invert();
      o.position.subVectors(B.position, P.position).applyQuaternion(_fq);
      o.quaternion.multiplyQuaternions(_fq, B.quaternion);
    }
    o.userData.rest.copy(o.position);
  }
}
export function localToFlat(R, bones) {
  for (const { o, i, p } of R.list) {
    const B = bones[i];
    if (p < 0) {
      B.position.copy(o.position);
      B.quaternion.copy(o.quaternion);
    } else {
      const P = bones[p];
      B.position.copy(o.position).applyQuaternion(P.quaternion).add(P.position);
      B.quaternion.multiplyQuaternions(P.quaternion, o.quaternion);
    }
  }
}
