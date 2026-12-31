/**
 * The human figure's volume-keeping skinning (FEAT-494, WP-SKINNING; written from Kavan, Collins, Žára, O'Sullivan,
 * "Geometric skinning with approximate dual quaternion blending", ACM TOG 2008).
 *
 * Linear blend skinning (three's own: the bones' matrices summed by the weights) loses volume where a vertex's bones turn
 * apart: a forearm twisted half a turn collapses to a line between the wrist's two bones (the candy wrapper), a bent elbow
 * or knee pinches. Here each bone's matrix is a unit dual quaternion (its turn and its shift) and those are blended and
 * normalised: a blend of rigid moves is a rigid move, the limb keeps its radius. Each quaternion is flipped to the
 * hemisphere of the vertex's first influence first (the antipodality fix: q and -q are the same turn, summed they cancel).
 *
 * **Scale.** A bone's matrix A (3×3) is split as A = R·K: R its turn (A's columns orthonormalised, Gram-Schmidt) and
 * K = Rᵀ·A the stretch left (identity for a bone not scaled). The vertex is first stretched by the weights' sum of the K
 * (linearly, in the bind pose, as the paper's two-phase skinning), then moved by the blended dual quaternion: exact for
 * one bone whatever its scale, exact DQS where no bone is scaled. Normals and tangents are turned by the blended turn
 * only (a scaled bone's normal not re-shaped by its stretch: the figure's bones are not scaled today).
 *
 * **The blend.** Pure dual quaternions round a bent joint outward a little (the joint bulge); each vertex is drawn as
 * linear and dual quaternion mixed: the rules' `blend` (src/files/rules/skinning.json), or the joint's own where its
 * corrective reaches (its share c below): a wrist all dual quaternion (its twist), an elbow 0.8.
 *
 * **Correctives.** For each main joint (shoulder, elbow, wrist, hip, knee; the rules' `figure` table) the bend angle and
 * the direction it bends to (in the parent's bind frame, from the bones' matrices) each frame; a vertex weighted to
 * the joint's child bone and its parent (c = 4·w_child·w_parent, 1 at an even blend) moves along its rest normal before
 * skinning by c × min(1, angle/full) × (inner·s on the side bent to, outer·(-s) on the side away; s its normal's share
 * along the bend): the crease drawn in rather than the two sides passing through each other, the elbow's point and the
 * kneecap kept. A uniform's worth of numbers a joint, no weights baked: it reads the skin weights the vertex has.
 *
 * **Where the numbers live.** In the skeleton's own bone texture, after its bones (three's layout, sized here with room:
 * `dqRoom`): the end of the texture holds the switch, the blend, a bone→joint table and each joint's four texels. So every
 * program that skins with that skeleton reads them (his body, his head, his garments, his body hair, his shadow's depth
 * and the velocity pass's previous bones, render/velocity.js prevBones copying the whole texture) and so does every CPU
 * skinning of his (skinPoint, skinMatrix: his cloth's anchors, his garments, his hit marks, three's getVertexPosition) —
 * one switch, no shader variant per tier, nothing to pass to each material. A skeleton without them (its last texel's w
 * not DQ_MAGIC) is skinned linearly, as before, to the bit. On WebGPU render/tslSkinDQ.js reads the same (WP-DQGPU).
 *
 * **Twist (WP-DQGPU).** No twist bones: a joint's child bone is a segment, and each of a vertex's influences of it is
 * turned about the segment's line by the joint's twist (jointTwist: the end bone's about the segment, or the segment's
 * own about its parent; the rules' `twist`) × its share at the vertex's place along it, before the blend (dqTwist).
 *
 *   SKINNING                     the rules (src/files/rules/skinning.json)
 *   DQ_MAGIC                     the header's mark
 *   dqRoom(skel)                 the bone texture made with room for the state (before the first draw)
 *   figureJoints(skel, names)    the joint table for a skeleton (bone indices from the rules' `figure`)
 *   writeSkinState(skel, J, on)  this frame's state into its bone texture (on: 0 linear, 1 the rules' blend)
 *   dqSkeleton(skel, on)         all three for a figure's skeleton: its update() writes the state after the bones (on(): 0/1)
 *   skinPoint(bm, idx, w, p, n, out)   a point skinned as the shader does (bm: skeleton.boneMatrices)
 *   skinVertexAt(bm, si, sw, P, N, i, S)  vertex i of flat arrays skinned into S[i*3..] (his cloth's anchors, his garments)
 *   skinMatrix(bm, idx, w, out)  the 4×4 the shader's blend amounts to at a vertex (no corrective: hit marks)
 *   dqSkinPatch(shader)          the GLSL (three's skinning chunks kept, the blend after them): patchShader's fn
 *   dqSkinMaterial(m)            patchShader(m, 'dqSkin', dqSkinPatch)
 *   dqDepthMaterials()           his shadow's depth and distance materials, skinned the same way
 *   dqShadow(mesh)               a mesh of his (a garment) given them
 *   jointTwist(bm, J)            a joint's twist now about its segment (rad)
 *   JOINT_TEXELS                 texels a joint takes in the state (4)
 */
import * as THREE from 'three';
import SKIN_RULES from '../files/rules/skinning.json' with { type: 'json' };
import { patchShader } from '../render/shaderPatch.js';

export const SKINNING = SKIN_RULES;
export const DQ_MAGIC = 7331;

/* ------------------------------------------------------------------ the state in the bone texture */

/** Texels a joint takes in the state: its bend, its corrective's numbers, its twist's segment and its twist's ramp. */
export const JOINT_TEXELS = 4;
/** Texels the state takes for a skeleton of nb bones and nj joints. */
const stateTexels = (nb, nj) => 1 + Math.ceil(nb / 4) + JOINT_TEXELS * nj;

/**
 * The skeleton's bone texture made with room for the state at its end (three's computeBoneTexture's layout, a bigger
 * square when the bones fill it). Call before the first draw; a second call keeps it. → whether it has room.
 */
export function dqRoom(skel, nj = Object.keys(SKINNING.figure).length) {
  const nb = skel.bones.length, need = nb * 4 + stateTexels(nb, nj);
  if (skel.boneTexture && skel.boneTexture.image.width ** 2 >= need) return true;
  let size = Math.max(4, Math.ceil(Math.sqrt(need) / 4) * 4);
  const data = new Float32Array(size * size * 4);
  data.set(skel.boneMatrices.subarray(0, Math.min(skel.boneMatrices.length, nb * 16)));
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  skel.boneTexture?.dispose();
  skel.boneMatrices = data;
  skel.boneTexture = tex;
  return true;
}

/**
 * The joints of a skeleton by the rules' `figure` table: [{ name, kind, parent, child, endBone }] with bone indices
 * (a joint whose bones it lacks left out).
 */
export function figureJoints(skel, table = SKINNING.figure) {
  const at = (n) => (n == null ? -1 : skel.bones.findIndex((b) => b.name === n));
  const out = [];
  for (const [name, [kind, p, c, e]] of Object.entries(table)) {
    const parent = at(p), child = at(c);
    if (parent < 0 || child < 0 || !SKINNING.joints[kind]) continue;
    // (the child's rest direction in the bind frame: to its end bone, or on along the parent's line)
    const pos = (i) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(skel.boneInverses[i]).invert());
    const end = at(e), d0 = end >= 0 ? pos(end).sub(pos(child)) : pos(child).sub(pos(parent));
    // (the twist's segment: the child bone from this joint to the next, bind space; none without an end bone)
    const start = pos(child), len = end >= 0 ? pos(end).distanceTo(start) : 0;
    out.push({ name, kind, parent, child, end, d0: d0.normalize(), start, len, R: SKINNING.joints[kind] });
  }
  return out;
}

const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _d1 = new THREE.Vector3(), _f = new THREE.Vector3(), _zero = new THREE.Vector3();

/**
 * A joint's bend now: { angle, flex (unit, the parent's bind frame: the way the child turned to) } from the bones'
 * matrices (bm: boneMatrices, the bones' world × inverse bind) and the child's rest direction (J.d0, figureJoints).
 */
export function jointBend(bm, J, out = { angle: 0, flex: new THREE.Vector3() }) {
  const _d0 = J.d0;
  // (the child's turn relative to its parent, both in the bind frame: Rpᵀ·Rc of their matrices' turns)
  quatOf(bm, J.parent * 16, _qp);
  quatOf(bm, J.child * 16, _q);
  _q.premultiply(_qp.invert());
  _d1.copy(_d0).applyQuaternion(_q);
  const c = Math.max(-1, Math.min(1, _d0.dot(_d1)));
  out.angle = Math.acos(c);
  _f.copy(_d1).addScaledVector(_d0, -c);
  if (_f.lengthSq() > 1e-12) out.flex.copy(_f.normalize());
  else out.flex.set(0, 0, 0);
  return out;
}
/**
 * A joint's twist now (rad, -π..π): the turn about its segment's rest direction (J.d0, bind frame) of the bone the
 * rules' twist is of relative to the one before it (of 'end': the end bone about the child, the hand about the forearm;
 * 'own': the child about the parent, the upper arm about the chest): the twist part of the swing-twist split of
 * their relative turn (its quaternion's part along the axis). 0 for a joint without twist or an end bone.
 */
export function jointTwist(bm, J) {
  const T = J.R.twist;
  if (!T || J.end < 0 || !(J.len > 0)) return 0;
  const [a, b] = T.of === 'own' ? [J.parent, J.child] : [J.child, J.end];
  quatOf(bm, a * 16, _qp);
  quatOf(bm, b * 16, _q);
  _q.premultiply(_qp.invert());
  const s = _q.x * J.d0.x + _q.y * J.d0.y + _q.z * J.d0.z;
  let th = 2 * Math.atan2(s, _q.w);
  if (th > Math.PI) th -= 2 * Math.PI;
  else if (th < -Math.PI) th += 2 * Math.PI;
  return th;
}
function quatOf(bm, o, q) {
  const R = gramSchmidt(bm, o, _R);
  _m.set(R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, 0, 0, 0, 1);
  return q.setFromRotationMatrix(_m);
}
const _R = new Float64Array(9);

/**
 * This frame's state into the skeleton's bone texture (after its bones; three uploads it with them). J: figureJoints;
 * on 0 (linear: the texture's header says so, every program skins as three does) or 1 (the rules' blends).
 */
export function writeSkinState(skel, J, on, bend = jointBend) {
  const bm = skel.boneMatrices, T = bm.length / 4, nb = skel.bones.length;
  const tab = Math.ceil(nb / 4);
  if (T < nb * 4 + stateTexels(nb, J.length)) return false;
  const tx = (t, a, b, c, d) => {
    const o = t * 4;
    bm[o] = a, bm[o + 1] = b, bm[o + 2] = c, bm[o + 3] = d;
  };
  tx(T - 1, on ? 1 : 0, SKINNING.blend, tab, DQ_MAGIC);
  // (the bone→joint table: 4 bones a texel, -1 none)
  for (let k = 0; k < tab; k++) tx(T - 2 - k, -1, -1, -1, -1);
  J.forEach((j, n) => (bm[(T - 2 - (j.child >> 2)) * 4 + (j.child & 3)] = n));
  const J0 = T - 2 - tab, b = { angle: 0, flex: new THREE.Vector3() };
  J.forEach((j, n) => {
    if (on) bend(bm, j, b);
    else (b.angle = 0), b.flex.set(0, 0, 0);
    const o = J0 - JOINT_TEXELS * n;
    tx(o, b.flex.x, b.flex.y, b.flex.z, Math.min(1, b.angle / j.R.full));
    tx(o - 1, j.R.inner, j.R.outer, j.R.blend, j.parent);
    // (the twist spread along the segment: the turn at a vertex t of the way along it (0..1) is α + β·t, about the
    // segment's line through its start; α, β its twist × the rules' shares, less the whole of it where 'own')
    const W = j.R.twist, th = on && W ? jointTwist(bm, j) : 0, il = j.len > 0 ? 1 / j.len : 0;
    const al = W ? th * (W.root - (W.of === 'own' ? 1 : 0)) : 0, be = W ? th * (W.tip - W.root) : 0;
    const s = j.start ?? _zero;
    tx(o - 2, s.x, s.y, s.z, al);
    tx(o - 3, j.d0.x * il, j.d0.y * il, j.d0.z * il, be);
  });
  // (each bone's turn and stretch once, for the CPU's skinning of every vertex: blendAt)
  const C = (BONE_CACHE.get(bm)?.length === nb * 13 ? BONE_CACHE.get(bm) : new Float64Array(nb * 13));
  for (let i = 0; i < nb; i++) boneTurn(bm, i * 16, C, i * 13);
  BONE_CACHE.set(bm, C);
  if (skel.boneTexture) skel.boneTexture.needsUpdate = true;
  return true;
}
const BONE_CACHE = new WeakMap();
/** A bone's quaternion (C[c..c+3]) and stretch K = Rᵀ·A (C[c+4..c+12], K[col*3+row]) from its matrix at bm[o]. */
function boneTurn(bm, o, C, c) {
  gramSchmidt(bm, o, _Ri);
  quatOfR(_Ri, _qi);
  for (let i = 0; i < 4; i++) C[c + i] = _qi[i];
  for (let k = 0; k < 3; k++) for (let r = 0; r < 3; r++) C[c + 4 + k * 3 + r] = _Ri[r * 3] * bm[o + k * 4] + _Ri[r * 3 + 1] * bm[o + k * 4 + 1] + _Ri[r * 3 + 2] * bm[o + k * 4 + 2];
}

/**
 * A figure's skeleton made to carry the state (before its first draw): room in its bone texture, its joints, and its
 * update() (three's renderer calls it once a frame, the CPU skinning before it reads) writing the state after the
 * bones, the switch on(): 1 or 0. → skel.
 */
export function dqSkeleton(skel, on) {
  if (skel.dqJoints) return skel;
  dqRoom(skel);
  skel.dqJoints = figureJoints(skel);
  const boneUpdate = skel.update.bind(skel);
  skel.update = () => {
    boneUpdate();
    writeSkinState(skel, skel.dqJoints, on() ? 1 : 0);
  };
  return skel;
}

/* ------------------------------------------------------------------ the math (the GLSL below mirrors it line for line) */

/** A bone matrix's 3×3 (column-major at bm[o..]) orthonormalised (R columns, row-major out: R[c*3+r]). */
function gramSchmidt(bm, o, R) {
  let ax = bm[o], ay = bm[o + 1], az = bm[o + 2];
  let l = Math.hypot(ax, ay, az) || 1;
  ax /= l, ay /= l, az /= l;
  let bx = bm[o + 4], by = bm[o + 5], bz = bm[o + 6];
  const d = bx * ax + by * ay + bz * az;
  bx -= d * ax, by -= d * ay, bz -= d * az;
  l = Math.hypot(bx, by, bz) || 1;
  bx /= l, by /= l, bz /= l;
  R[0] = ax, R[1] = ay, R[2] = az;
  R[3] = bx, R[4] = by, R[5] = bz;
  R[6] = ay * bz - az * by, R[7] = az * bx - ax * bz, R[8] = ax * by - ay * bx;
  return R;
}
/** Quaternion [x,y,z,w] of an orthonormal R (columns c0 R[0..2], c1 R[3..5], c2 R[6..8]); Shepperd's branches. */
function quatOfR(R, q) {
  // (Rrc = R[c*3+r])
  const r00 = R[0], r11 = R[4], r22 = R[8], tr = r00 + r11 + r22;
  const r21 = R[5], r12 = R[7], r02 = R[6], r20 = R[2], r10 = R[1], r01 = R[3];
  let s;
  if (tr > 0) s = Math.sqrt(tr + 1) * 2, q[0] = (r21 - r12) / s, q[1] = (r02 - r20) / s, q[2] = (r10 - r01) / s, q[3] = 0.25 * s;
  else if (r00 > r11 && r00 > r22) s = Math.sqrt(1 + r00 - r11 - r22) * 2, q[0] = 0.25 * s, q[1] = (r01 + r10) / s, q[2] = (r02 + r20) / s, q[3] = (r21 - r12) / s;
  else if (r11 > r22) s = Math.sqrt(1 + r11 - r00 - r22) * 2, q[0] = (r01 + r10) / s, q[1] = 0.25 * s, q[2] = (r12 + r21) / s, q[3] = (r02 - r20) / s;
  else s = Math.sqrt(1 + r22 - r00 - r11) * 2, q[0] = (r02 + r20) / s, q[1] = (r12 + r21) / s, q[2] = 0.25 * s, q[3] = (r10 - r01) / s;
  return q;
}

const B = { r: new Float64Array(4), d: new Float64Array(4), K: new Float64Array(9), a: 0, off: new Float64Array(3), on: false, M: new Float64Array(64), A: [null, null, null, null], O: [0, 0, 0, 0] };
const _qi = new Float64Array(4), _Ri = new Float64Array(9), _one = new Float64Array(13);

/**
 * Influence k's matrix turned about its joint's segment by the twist's share at p (bind space; WP-DQGPU): M·X with X the
 * turn by α + β·t (t: p's place along the segment, 0..1) about the segment's line, read from the state as the shaders
 * read it (the segment's start and its direction over its length, the joint's α and β). → whether it turned.
 */
function twistInto(bm, T, J0, bone, p, M, o) {
  const jt = bm[(T - 2 - (bone >> 2)) * 4 + (bone & 3)];
  if (!(jt >= 0)) return false;
  const c = (J0 - JOINT_TEXELS * jt - 2) * 4, d = c - 4;
  const cx = bm[c], cy = bm[c + 1], cz = bm[c + 2];
  const t = Math.min(1, Math.max(0, (p[0] - cx) * bm[d] + (p[1] - cy) * bm[d + 1] + (p[2] - cz) * bm[d + 2]));
  const f = bm[c + 3] + bm[d + 3] * t;
  if (f === 0) return false;
  const l = Math.hypot(bm[d], bm[d + 1], bm[d + 2]);
  const ax = bm[d] / l, ay = bm[d + 1] / l, az = bm[d + 2] / l, co = Math.cos(f), s = Math.sin(f), u = 1 - co;
  // (Rodrigues: R = cos·I + sin·[a]× + (1 - cos)·a aᵀ, row-major Rrc)
  const R = _Ri;
  R[0] = co + u * ax * ax, R[1] = u * ax * ay - s * az, R[2] = u * ax * az + s * ay;
  R[3] = u * ay * ax + s * az, R[4] = co + u * ay * ay, R[5] = u * ay * az - s * ax;
  R[6] = u * az * ax - s * ay, R[7] = u * az * ay + s * ax, R[8] = co + u * az * az;
  // (X = [R | c - R c]; M·X: its 3×3 times R, its shift plus its 3×3 times c - R c)
  const ex = cx - (R[0] * cx + R[1] * cy + R[2] * cz), ey = cy - (R[3] * cx + R[4] * cy + R[5] * cz), ez = cz - (R[6] * cx + R[7] * cy + R[8] * cz);
  const A = _tw, ob = bone * 16;
  for (let e = 0; e < 16; e++) A[e] = bm[ob + e];
  for (let j = 0; j < 3; j++)
    for (let r = 0; r < 3; r++) M[o + j * 4 + r] = A[r] * R[j] + A[4 + r] * R[3 + j] + A[8 + r] * R[6 + j];
  for (let r = 0; r < 3; r++) M[o + 12 + r] = A[r] * ex + A[4 + r] * ey + A[8 + r] * ez + A[12 + r];
  return true;
}
const _tw = new Float64Array(16), _tc = new Float64Array(13);

/**
 * The vertex's blend (into B): the header's switch, its 4 influences' matrices (B.A[k] at B.O[k]: the bone's in bm, or
 * its copy in B.M turned by its joint's twist at p where the switch is on; p null: none), the stretch K, the dual quaternion (r, d) normalised, its mix
 * a with linear, and the corrective offset off (bind space; n its rest normal, null: none). idx, w: its 4 bones and weights.
 */
function blendAt(bm, idx, w, n, p = null) {
  const T = bm.length / 4, h = (T - 1) * 4, M = B.M;
  for (let k = 0; k < 4; k++) (B.A[k] = bm), (B.O[k] = idx[k] * 16);
  // (a negative weight, a rigid part's mark (operator/rigidSkin.js), linear)
  B.on = bm[h + 3] === DQ_MAGIC && bm[h] > 0 && !(Math.min(w[0], w[1], w[2], w[3]) < 0);
  B.off[0] = B.off[1] = B.off[2] = 0;
  if (!B.on) return B;
  const tab = bm[h + 2], J0 = T - 2 - tab;
  B.r.fill(0), B.d.fill(0), B.K.fill(0);
  let q0x = 0, q0y = 0, q0z = 0, q0w = 0, cMax = 0, jb = 0;
  const C = BONE_CACHE.get(bm) ?? _one;
  for (let k = 0; k < 4; k++) {
    const wk = w[k];
    if (!(wk > 0)) continue;
    let o = idx[k] * 16, c0 = idx[k] * 13, Ck = C, Mk = bm;
    if (p && twistInto(bm, T, J0, idx[k], p, M, k * 16)) (Mk = B.A[k] = M), (o = B.O[k] = k * 16), boneTurn(M, o, (Ck = _tc), (c0 = 0));
    else if (C === _one) boneTurn(bm, o, C, (c0 = 0));
    for (let i = 0; i < 4; i++) _qi[i] = Ck[c0 + i];
    if (q0w === 0 && q0x === 0 && q0y === 0 && q0z === 0) (q0x = _qi[0]), (q0y = _qi[1]), (q0z = _qi[2]), (q0w = _qi[3]);
    // (antipodality: to the first influence's hemisphere)
    const sg = _qi[0] * q0x + _qi[1] * q0y + _qi[2] * q0z + _qi[3] * q0w < 0 ? -wk : wk;
    const [x, y, z, ww] = _qi, tx = Mk[o + 12], ty = Mk[o + 13], tz = Mk[o + 14];
    B.r[0] += sg * x, B.r[1] += sg * y, B.r[2] += sg * z, B.r[3] += sg * ww;
    // (d = ½ (t,0)·q)
    B.d[0] += sg * 0.5 * (ww * tx + ty * z - tz * y);
    B.d[1] += sg * 0.5 * (ww * ty + tz * x - tx * z);
    B.d[2] += sg * 0.5 * (ww * tz + tx * y - ty * x);
    B.d[3] += sg * -0.5 * (tx * x + ty * y + tz * z);
    // (K = Rᵀ A: K[c*3+r] = dot(R col r, A col c))
    for (let e = 0; e < 9; e++) B.K[e] += wk * Ck[c0 + 4 + e];
    // (the corrective of the joint this bone is the child of)
    const jt = bm[(T - 2 - (idx[k] >> 2)) * 4 + (idx[k] & 3)];
    if (jt >= 0) {
      const A = (J0 - JOINT_TEXELS * jt) * 4, Bt = (J0 - JOINT_TEXELS * jt - 1) * 4;
      let wp = 0;
      for (let m = 0; m < 4; m++) if (idx[m] === bm[Bt + 3]) wp += w[m];
      const c = Math.min(1, 4 * wk * wp);
      if (c > 0) {
        if (c > cMax) (cMax = c), (jb = bm[Bt + 2]);
        if (n) {
          const s = n[0] * bm[A] + n[1] * bm[A + 1] + n[2] * bm[A + 2];
          const m = c * bm[A + 3] * (s > 0 ? bm[Bt] * s : -bm[Bt + 1] * s);
          B.off[0] += m * n[0], B.off[1] += m * n[1], B.off[2] += m * n[2];
        }
      }
    }
  }
  const l = Math.hypot(B.r[0], B.r[1], B.r[2], B.r[3]) || 1;
  for (let i = 0; i < 4; i++) (B.r[i] /= l), (B.d[i] /= l);
  const base = bm[h + 1];
  B.a = base + (jb - base) * cMax;
  return B;
}
/** v turned by unit quaternion r. */
function rot(r, x, y, z, out) {
  const [qx, qy, qz, qw] = r;
  const cx = qy * z - qz * y + qw * x, cy = qz * x - qx * z + qw * y, cz = qx * y - qy * x + qw * z;
  out[0] = x + 2 * (qy * cz - qz * cy);
  out[1] = y + 2 * (qz * cx - qx * cz);
  out[2] = z + 2 * (qx * cy - qy * cx);
  return out;
}
const _o = new Float64Array(3);
/** The blend's dual quaternion applied to p (after its stretch): into out. */
function dqApply(p0, p1, p2, out) {
  const K = B.K, r = B.r, d = B.d;
  const sx = K[0] * p0 + K[3] * p1 + K[6] * p2, sy = K[1] * p0 + K[4] * p1 + K[7] * p2, sz = K[2] * p0 + K[5] * p1 + K[8] * p2;
  rot(r, sx, sy, sz, out);
  out[0] += 2 * (r[3] * d[0] - d[3] * r[0] + (r[1] * d[2] - r[2] * d[1]));
  out[1] += 2 * (r[3] * d[1] - d[3] * r[1] + (r[2] * d[0] - r[0] * d[2]));
  out[2] += 2 * (r[3] * d[2] - d[3] * r[2] + (r[0] * d[1] - r[1] * d[0]));
  return out;
}

/**
 * A point skinned as his programs skin it (bind space in, the skeleton's space out: three's bindMatrix and its inverse
 * left to the caller, identity on his meshes): linear where the texture's header says off (three's sum, to the bit),
 * else the twist spread along the limbs (its matrices turned at p), the corrective, the stretch, the dual quaternion and
 * its mix with linear. n: the rest normal (null: no corrective).
 */
export function skinPoint(bm, idx, w, p, n, out = [0, 0, 0]) {
  blendAt(bm, idx, w, n, p);
  const px = p[0] + B.off[0], py = p[1] + B.off[1], pz = p[2] + B.off[2];
  let x = 0, y = 0, z = 0;
  for (let k = 0; k < 4; k++) {
    const wk = w[k];
    if (!(wk > 0)) continue;
    const M = B.A[k], o = B.O[k];
    x += wk * (M[o] * px + M[o + 4] * py + M[o + 8] * pz + M[o + 12]);
    y += wk * (M[o + 1] * px + M[o + 5] * py + M[o + 9] * pz + M[o + 13]);
    z += wk * (M[o + 2] * px + M[o + 6] * py + M[o + 10] * pz + M[o + 14]);
  }
  if (B.on && B.a > 0) {
    dqApply(px, py, pz, _o);
    const a = B.a;
    x += (_o[0] - x) * a, y += (_o[1] - y) * a, z += (_o[2] - z) * a;
  }
  out[0] = x, out[1] = y, out[2] = z;
  return out;
}

const _vi = [0, 0, 0, 0], _vw = [0, 0, 0, 0], _vp = [0, 0, 0], _vn = [0, 0, 0], _vo = [0, 0, 0];
/**
 * Vertex i of flat arrays (si, sw: 4 a vertex; P, N: 3 a vertex, N may be null or short: no corrective) skinned as his
 * programs skin it, into S[i*3..i*3+2] (bind space in, the skeleton's out). For his cloth's anchors and live garments.
 */
export function skinVertexAt(bm, si, sw, P, N, i, S) {
  for (let k = 0; k < 4; k++) (_vi[k] = si[i * 4 + k]), (_vw[k] = sw[i * 4 + k]);
  _vp[0] = P[i * 3], _vp[1] = P[i * 3 + 1], _vp[2] = P[i * 3 + 2];
  const hasN = N && N.length >= i * 3 + 3;
  if (hasN) (_vn[0] = N[i * 3]), (_vn[1] = N[i * 3 + 1]), (_vn[2] = N[i * 3 + 2]);
  skinPoint(bm, _vi, _vw, _vp, hasN ? _vn : null, _vo);
  S[i * 3] = _vo[0], S[i * 3 + 1] = _vo[1], S[i * 3 + 2] = _vo[2];
}

/**
 * The 4×4 (column-major array of 16) the blend amounts to at a vertex, the corrective left out: linear's sum mixed
 * with the dual quaternion's rigid move × its stretch (both linear in the point, so the mix is a matrix). p: the vertex's
 * bind place, for the twist along the limbs (null: left out). For undoing the skinning at a hit (operator/traceFig.js
 * bindOfHit).
 */
export function skinMatrix(bm, idx, w, out = new Float64Array(16), p = null) {
  out.fill(0);
  blendAt(bm, idx, w, null, p);
  for (let k = 0; k < 4; k++) {
    const wk = w[k];
    if (!(wk > 0)) continue;
    for (let e = 0; e < 16; e++) out[e] += wk * B.A[k][B.O[k] + e];
  }
  if (!B.on || !(B.a > 0)) return out;
  const a = B.a, col = new Float64Array(3);
  for (let c = 0; c < 4; c++) {
    if (c < 3) {
      const K = B.K;
      rot(B.r, K[c * 3], K[c * 3 + 1], K[c * 3 + 2], col);
    } else {
      dqApply(0, 0, 0, col);
    }
    for (let r = 0; r < 3; r++) out[c * 4 + r] += (col[r] - out[c * 4 + r]) * a;
  }
  return out;
}

/**
 * three's SkinnedMesh.applyBoneTransform (its getVertexPosition's skinning: hair roots, kit fitting, the brushes, the
 * clippings) the same way where the mesh's skeleton carries the state; three's own elsewhere, untouched.
 */
const THREE_APPLY = THREE.SkinnedMesh.prototype.applyBoneTransform;
const _idx = [0, 0, 0, 0], _w = [0, 0, 0, 0], _p = [0, 0, 0], _n = [0, 0, 0], _bv = new THREE.Vector4();
function applyBoneTransformDQ(index, target) {
  const bm = this.skeleton?.boneMatrices, T = bm ? bm.length / 4 : 0;
  if (!bm || bm[(T - 1) * 4 + 3] !== DQ_MAGIC || !(bm[(T - 1) * 4] > 0)) return THREE_APPLY.call(this, index, target);
  const g = this.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, na = g.attributes.normal;
  for (let k = 0; k < 4; k++) (_idx[k] = si.getComponent(index, k)), (_w[k] = sw.getComponent(index, k));
  _bv.set(target.x, target.y, target.z, 1).applyMatrix4(this.bindMatrix);
  _p[0] = _bv.x, _p[1] = _bv.y, _p[2] = _bv.z;
  if (na) _n[0] = na.getX(index), _n[1] = na.getY(index), _n[2] = na.getZ(index);
  skinPoint(bm, _idx, _w, _p, na ? _n : null, _p);
  return target.set(_p[0], _p[1], _p[2]).applyMatrix4(this.bindMatrixInverse);
}
if (!THREE.SkinnedMesh.prototype.applyBoneTransform.dq) {
  applyBoneTransformDQ.dq = true;
  THREE.SkinnedMesh.prototype.applyBoneTransform = applyBoneTransformDQ;
}

/* ------------------------------------------------------------------ the GLSL */

/** After three's skinning_pars_vertex: the state's texels and the blend (mirrors blendAt, dqApply). */
export const DQ_PARS = /* glsl */ `
#ifdef USE_SKINNING
struct DqS{vec4 r;vec4 d;mat3 K;float a;vec3 off;float on;};
vec4 dqTx(highp sampler2D t,int j){int s=textureSize(t,0).x;return texelFetch(t,ivec2(j%s,j/s),0);}
mat4 dqBone(highp sampler2D t,float i){int j=int(i)*4;return mat4(dqTx(t,j),dqTx(t,j+1),dqTx(t,j+2),dqTx(t,j+3));}
vec4 dqQuat(mat3 R){float tr=R[0][0]+R[1][1]+R[2][2],s;
 if(tr>0.){s=sqrt(tr+1.)*2.;return vec4(R[1][2]-R[2][1],R[2][0]-R[0][2],R[0][1]-R[1][0],.25*s*s)/s;}
 if(R[0][0]>R[1][1]&&R[0][0]>R[2][2]){s=sqrt(1.+R[0][0]-R[1][1]-R[2][2])*2.;return vec4(.25*s*s,R[1][0]+R[0][1],R[2][0]+R[0][2],R[1][2]-R[2][1])/s;}
 if(R[1][1]>R[2][2]){s=sqrt(1.+R[1][1]-R[0][0]-R[2][2])*2.;return vec4(R[1][0]+R[0][1],.25*s*s,R[2][1]+R[1][2],R[2][0]-R[0][2])/s;}
 s=sqrt(1.+R[2][2]-R[0][0]-R[1][1])*2.;return vec4(R[2][0]+R[0][2],R[2][1]+R[1][2],.25*s*s,R[0][1]-R[1][0])/s;}
vec3 dqRot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec3 dqApply(DqS b,vec3 p){vec3 s=b.K*p;return dqRot(b.r,s)+2.*(b.r.w*b.d.xyz-b.d.w*b.r.xyz+cross(b.r.xyz,b.d.xyz));}
DqS dqBlend(highp sampler2D t,mat4 M0,mat4 M1,mat4 M2,mat4 M3,vec4 si,vec4 sw,vec3 n){
 DqS b;b.r=vec4(0.);b.d=vec4(0.);b.K=mat3(0.);b.a=0.;b.off=vec3(0.);b.on=0.;
 int T=textureSize(t,0).x*textureSize(t,0).x;vec4 h=dqTx(t,T-1);
 if(h.w!=${DQ_MAGIC}.||h.x<=0.||min(min(sw.x,sw.y),min(sw.z,sw.w))<0.)return b;
 int J0=T-2-int(h.z);vec4 q0=vec4(0.);float cMax=0.,jb=0.;
 for(int k=0;k<4;k++){float w=sw[k];if(w<=0.)continue;
  mat4 M=k==0?M0:k==1?M1:k==2?M2:M3;mat3 A=mat3(M);
  vec3 c0=normalize(A[0]),c1=normalize(A[1]-dot(A[1],c0)*c0);mat3 R=mat3(c0,c1,cross(c0,c1));
  vec4 q=dqQuat(R);if(dot(q0,q0)==0.)q0=q;float sg=dot(q,q0)<0.?-w:w;vec3 tt=M[3].xyz;
  b.r+=sg*q;b.d+=sg*.5*vec4(q.w*tt+cross(tt,q.xyz),-dot(tt,q.xyz));b.K+=w*(transpose(R)*A);
  int bi=int(si[k]+.5);vec4 tb=dqTx(t,T-2-bi/4);float jt=tb[bi-bi/4*4];
  if(jt>=0.){int j=int(jt+.5);vec4 jA=dqTx(t,J0-${JOINT_TEXELS}*j),jB=dqTx(t,J0-${JOINT_TEXELS}*j-1);
   float wp=dot(vec4(equal(si,vec4(jB.w))),sw);float c=min(1.,4.*w*wp);
   if(c>0.){if(c>cMax){cMax=c;jb=jB.z;}float s=dot(n,jA.xyz);b.off+=c*jA.w*(s>0.?jB.x*s:-jB.y*s)*n;}}}
 float l=max(length(b.r),1e-8);b.r/=l;b.d/=l;b.a=mix(h.y,jb,cMax);b.on=1.;return b;}
void dqTwist(highp sampler2D t,inout mat4 M0,inout mat4 M1,inout mat4 M2,inout mat4 M3,vec4 si,vec4 sw,vec3 p){
 int T=textureSize(t,0).x*textureSize(t,0).x;vec4 h=dqTx(t,T-1);
 if(h.w!=${DQ_MAGIC}.||h.x<=0.||min(min(sw.x,sw.y),min(sw.z,sw.w))<0.)return;
 int J0=T-2-int(h.z);
 for(int k=0;k<4;k++){if(sw[k]<=0.)continue;int bi=int(si[k]+.5);float jt=dqTx(t,T-2-bi/4)[bi-bi/4*4];if(jt<0.)continue;
  int j=int(jt+.5);vec4 c=dqTx(t,J0-${JOINT_TEXELS}*j-2),d=dqTx(t,J0-${JOINT_TEXELS}*j-3);
  float f=c.w+d.w*clamp(dot(p-c.xyz,d.xyz),0.,1.);if(f==0.)continue;
  vec3 a=normalize(d.xyz);float co=cos(f),s=sin(f);
  mat3 R=co*mat3(1.)+s*mat3(0.,a.z,-a.y,-a.z,0.,a.x,a.y,-a.x,0.)+(1.-co)*mat3(a*a.x,a*a.y,a*a.z);
  mat4 X=mat4(vec4(R[0],0.),vec4(R[1],0.),vec4(R[2],0.),vec4(c.xyz-R*c.xyz,1.));
  if(k==0)M0=M0*X;else if(k==1)M1=M1*X;else if(k==2)M2=M2*X;else M3=M3*X;}}
#endif`;

/** After three's skinbase_vertex: the vertex's blend (dqS), from the bones three read. */
export const DQ_BASE = /* glsl */ `
#ifdef USE_SKINNING
vec3 dqPb=(bindMatrix*vec4(position,1.)).xyz;
dqTwist(boneTexture,boneMatX,boneMatY,boneMatZ,boneMatW,skinIndex,skinWeight,dqPb);
DqS dqS=dqBlend(boneTexture,boneMatX,boneMatY,boneMatZ,boneMatW,skinIndex,skinWeight,normal);
#endif`;
/** Round three's skinnormal_vertex: the rest normal and tangent kept, turned by the blend after. */
export const DQ_NORMAL_BEFORE = /* glsl */ `
#ifdef USE_SKINNING
vec3 dqN0=objectNormal;
#ifdef USE_TANGENT
vec3 dqT0=objectTangent;
#endif
#endif`;
export const DQ_NORMAL_AFTER = /* glsl */ `
#ifdef USE_SKINNING
if(dqS.a>0.){mat3 dqBm=mat3(bindMatrix),dqBi=mat3(bindMatrixInverse);
 objectNormal=mix(objectNormal,dqBi*dqRot(dqS.r,dqBm*dqN0),dqS.a);
 #ifdef USE_TANGENT
 objectTangent=mix(objectTangent,dqBi*dqRot(dqS.r,dqBm*dqT0),dqS.a);
 #endif
}
#endif`;
/**
 * Round three's skinning_vertex: the corrective before (the rest point), the blend after. The two marks are where
 * render/velocity.js puts its previous frame's same blend (VEL_CHUNKS.dq_pre, dq_post) when it hooks the program.
 */
export const DQ_MARK_PRE = '/*dqSkinPre*/', DQ_MARK_POST = '/*dqSkinPost*/';
export const DQ_POS_BEFORE = /* glsl */ `
#ifdef USE_SKINNING
transformed+=dqS.off;vec3 dqP0=transformed;
${DQ_MARK_PRE}
#endif`;
export const DQ_POS_AFTER = /* glsl */ `
#ifdef USE_SKINNING
if(dqS.a>0.)transformed=mix(transformed,(bindMatrixInverse*vec4(dqApply(dqS,(bindMatrix*vec4(dqP0,1.)).xyz),1.)).xyz,dqS.a);
${DQ_MARK_POST}
#endif`;

const swap = (src, inc, before, after) => {
  if (!src.includes(inc)) throw new Error('[dqSkin] anchor missing: ' + inc);
  return src.replace(inc, before + '\n' + inc + '\n' + after);
};
/**
 * The GLSL into a program (patchShader's fn): three's own skinning chunks kept as they are (render/velocity.js finds
 * them by their text), the blend put round them. A program without skinning keeps it all under USE_SKINNING.
 */
export function dqSkinPatch(sh) {
  let v = sh.vertexShader;
  v = swap(v, '#include <skinning_pars_vertex>', '', DQ_PARS);
  v = swap(v, '#include <skinbase_vertex>', '', DQ_BASE);
  if (v.includes('#include <skinnormal_vertex>')) v = swap(v, '#include <skinnormal_vertex>', DQ_NORMAL_BEFORE, DQ_NORMAL_AFTER);
  v = swap(v, '#include <skinning_vertex>', DQ_POS_BEFORE, DQ_POS_AFTER);
  sh.vertexShader = v;
}
/** patchShader(m, 'dqSkin', dqSkinPatch): m skins with the volume-keeping blend where its skeleton says so. */
export function dqSkinMaterial(m) {
  return patchShader(m, 'dqSkin', dqSkinPatch);
}
let DEPTH = null;
/** His shadow's materials (customDepthMaterial, customDistanceMaterial), skinned as he is drawn: one pair for all figures. */
export function dqDepthMaterials() {
  if (DEPTH) return DEPTH;
  const depth = dqSkinMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  const distance = dqSkinMaterial(new THREE.MeshDistanceMaterial());
  depth.name = 'dqSkin:depth';
  distance.name = 'dqSkin:distance';
  return (DEPTH = { depth, distance });
}
/** A skinned mesh of his (a garment) casting its shadow skinned as it is drawn (WP-DQGPU): dqDepthMaterials on it. → m. */
export function dqShadow(m) {
  const D = dqDepthMaterials();
  m.customDepthMaterial = D.depth;
  m.customDistanceMaterial = D.distance;
  return m;
}
