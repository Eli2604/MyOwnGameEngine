import * as THREE from 'three';

/**
 * The kit worn on the back and the front of the torso kept on it when the back bends (the report:
 * "the rider's backpack and slung rifle float above his back when he bends to the bars").
 *
 * What hangs on the chest bone (the pack and all on it, the carbine across the back, a rifle put
 * on the back, the flame trooper's tanks, the grenades on the carrier, the diver's tank) and the
 * long gun on the weapon bone while it is slung (the clips' sling / sling2 pose) are rigid on that
 * bone. The skin under them is not: operator/rig.js skins the torso by its height (trunk: the hips
 * below 0.98 m, the spine, the chest above 1.28 m, blended between), so a back bent forward (a
 * rider reaching for the bars, operator/rig.js reachFor; crouching; prone; a vault) folds the skin
 * between those bones while a 45 cm pack, its bottom down by the hips, swings out with the chest
 * alone: 15 cm off his back on the bike, the slung rifle further.
 *
 * Each such part is moved every frame by the least that puts it back on the skin: two anchors at
 * either end of its long axis are taken where the chest carries them, back to the rest figure
 * (the chest's skinning matrix undone), and skinned as a vertex of the torso there would be (the
 * same weights, the same bones' matrices: setBody's maps included); the part is turned (swing, no
 * twist) so its axis lies along the skinned anchors and moved so its middle is theirs. The
 * correction goes into the part's own matrix (its position, quaternion and scale untouched: the
 * code that puts it on, takes it off, fits it to a body or drops it sees what it set), and only
 * while the part is on the bone it is worn from. Nothing is allocated per frame.
 *
 *   followKit(fig, weightsAt)   after the figure's pose is final (operator/rig.js update)
 *   kitAnchors(part)            [a, b] in the part's own space (cached; for the tests)
 */
const _K = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
const _Ki = new THREE.Matrix4(), _L = new THREE.Matrix4(), _W = new THREE.Matrix4(), _Pi = new THREE.Matrix4();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _ca = new THREE.Vector3(), _cb = new THREE.Vector3();
const _m0 = new THREE.Vector3(), _m1 = new THREE.Vector3(), _u0 = new THREE.Vector3(), _u1 = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _p = new THREE.Vector3();
const _box = new THREE.Box3(), _bb = new THREE.Box3();
const _ID = new THREE.Quaternion();
/** rad: the back's bend (the spine's and the chest's own turns) under which nothing is moved. */
export const KIT_STILL = 0.04;
/** Switched off (the tests: what it was before), the parts are left rigid on their bones. */
export const KIT_FOLLOW = { on: true };
/** m: the weapon bone this near its slung place (A.slungPos / slung2Pos): the gun on it is worn. */
export const SLUNG_NEAR = [0.03, 0.1];

/** (each part's matrix: its own, then the correction while it is on the bone it is worn from) */
function kitUpdateMatrix() {
  this.matrix.compose(this.position, this.quaternion, this.scale);
  const F = this.userData.kitFix;
  if (F && F.on && this.parent === F.parent) this.matrix.premultiply(F.m);
  this.matrixWorldNeedsUpdate = true;
}

/** The two ends of a part's long axis (its meshes' box, in its own space; 80% of the way out). */
export function kitAnchors(part) {
  let key = 0;
  part.traverse((o) => {
    if (o.isMesh && o.visible) key = (key * 31 + o.id + 1) % 1e9;
  });
  const U = part.userData;
  if (U.kitAnchors && U.kitAnchorsKey === key) return U.kitAnchors;
  _box.makeEmpty();
  part.updateMatrixWorld(true);
  _Pi.copy(part.matrixWorld).invert();
  part.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
    // (only what shows: a hidden child's box would stretch the axis)
    for (let p = o; p && p !== part; p = p.parent) if (!p.visible) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    _bb.copy(o.geometry.boundingBox).applyMatrix4(_W.multiplyMatrices(_Pi, o.matrixWorld));
    _box.union(_bb);
  });
  let A = null;
  if (!_box.isEmpty()) {
    const c = _box.getCenter(new THREE.Vector3()), s = _box.getSize(new THREE.Vector3());
    const k = s.x >= s.y && s.x >= s.z ? 'x' : s.y >= s.z ? 'y' : 'z';
    const a = c.clone(), b = c.clone();
    a[k] -= 0.4 * s[k];
    b[k] += 0.4 * s[k];
    A = [a, b];
  }
  U.kitAnchors = A;
  U.kitAnchorsKey = key;
  return A;
}

/** A rest-figure point skinned as the torso's skin there is (weightsAt(y): [[bone name, w], ...]). */
function skinPoint(fig, a, weightsAt, out) {
  const W = weightsAt(a.y);
  out.set(0, 0, 0);
  let sum = 0;
  for (let i = 0; i < W.length && i < 4; i++) {
    const [name, w] = W[i];
    if (!(w > 0)) continue;
    const K = kOf(fig, name, _K[i]);
    out.addScaledVector(_p.copy(a).applyMatrix4(K), w);
    sum += w;
  }
  return sum > 0 ? out.multiplyScalar(1 / sum) : out.copy(a);
}
/** A bone's skinning matrix (rest figure space to the world): its world matrix times its bind inverse. */
function kOf(fig, name, M) {
  const i = fig.boneIndex[name];
  return M.multiplyMatrices(fig.bones[name].matrixWorld, fig.skel.boneInverses[i]);
}

/**
 * The correction of one part worn from bone P (carried rigidly with the chest), by weight w (0..1):
 * set in part.userData.kitFix (bone-local, premultiplied into its matrix).
 */
function fixPart(fig, part, P, w, weightsAt, Kc_i) {
  const U = part.userData;
  if (!U.kitHooked) {
    U.kitHooked = true;
    part.updateMatrix = kitUpdateMatrix;
  }
  const F = (U.kitFix ??= { m: new THREE.Matrix4(), on: false, parent: null });
  F.parent = P;
  F.on = false;
  if (!(w > 0.001)) return;
  const A = kitAnchors(part);
  if (!A) return;
  // where the chest carries the anchors (the part's own matrix, without last frame's correction)
  _L.compose(part.position, part.quaternion, part.scale);
  _W.multiplyMatrices(P.matrixWorld, _L);
  _ca.copy(A[0]).applyMatrix4(_W);
  _cb.copy(A[1]).applyMatrix4(_W);
  // back to the rest figure (the chest's skinning undone), then skinned as the torso there
  _a.copy(_ca).applyMatrix4(Kc_i);
  _b.copy(_cb).applyMatrix4(Kc_i);
  skinPoint(fig, _a, weightsAt, _ta);
  skinPoint(fig, _b, weightsAt, _tb);
  // the least rigid move from the carried anchors to the skinned: swing about the middle, then shift
  _m0.copy(_ca).add(_cb).multiplyScalar(0.5);
  _m1.copy(_ta).add(_tb).multiplyScalar(0.5);
  _u0.copy(_cb).sub(_ca);
  _u1.copy(_tb).sub(_ta);
  if (_u0.lengthSq() < 1e-8 || _u1.lengthSq() < 1e-8) _q.identity();
  else _q.setFromUnitVectors(_u0.normalize(), _u1.normalize());
  if (w < 1) {
    _q.slerpQuaternions(_ID, _q, w);
    _m1.lerp(_m0, 1 - w);
  }
  if (_m0.distanceToSquared(_m1) < 1e-8 && Math.abs(_q.w) > 1 - 1e-9) return;
  // world: T(m1) R T(-m0); in the bone's frame: P⁻¹ · that · P
  _W.makeRotationFromQuaternion(_q);
  _s.copy(_m0).applyQuaternion(_q);
  _W.setPosition(_m1.x - _s.x, _m1.y - _s.y, _m1.z - _s.z);
  _Pi.copy(P.matrixWorld).invert();
  F.m.multiplyMatrices(_Pi, _W).multiply(P.matrixWorld);
  F.on = true;
}

/** The figure's worn kit put back on its skin for this frame's pose (see above). weightsAt: operator/rig.js trunk. */
export function followKit(fig, weightsAt) {
  const B = fig.bones;
  if (!B?.chest || !fig.skel) return;
  if (!fig.boneIndex) {
    fig.boneIndex = {};
    fig.skel.bones.forEach((b, i) => (fig.boneIndex[b.name] = i));
  }
  const ang = (q) => 2 * Math.acos(Math.min(1, Math.abs(q.w)));
  const still = !KIT_FOLLOW.on || ang(B.spine.quaternion) + ang(B.chest.quaternion) < KIT_STILL;
  // the weapon bone: its gun worn while it is in a slung place (the clips' sling / sling2)
  let wSlung = 0;
  const A = fig.A;
  if (A?.slungPos && A?.slung2Pos) {
    const d = Math.min(B.weapon.position.distanceTo(A.slungPos), B.weapon.position.distanceTo(A.slung2Pos));
    wSlung = 1 - Math.min(1, Math.max(0, (d - SLUNG_NEAR[0]) / (SLUNG_NEAR[1] - SLUNG_NEAR[0])));
  }
  if (!still) {
    B.root.updateMatrixWorld(true);
    _Ki.copy(kOf(fig, 'chest', _K[3])).invert();
  }
  let changed = !still;
  for (const [P, w] of [[B.chest, 1], [B.weapon, wSlung]])
    for (const part of P.children) {
      if (part.isBone || part.userData.zone || part.userData.anatomy) continue;
      if (still) {
        if (part.userData.kitFix?.on) (part.userData.kitFix.on = false), (changed = true);
        continue;
      }
      fixPart(fig, part, P, w, weightsAt, _Ki);
    }
  // (the corrections into the parts' matrices now: whoever reads them before the render sees them)
  if (changed) B.chest.updateMatrixWorld(true);
}
