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
 * Each such part is moved every frame by the rigid motion that best puts it back on the skin:
 * points spread over it (KIT_SAMPLES of its own vertices) are taken where the chest carries them,
 * back to the rest figure (the chest's skinning matrix undone), and skinned as a vertex of the
 * torso there would be (the same weights, the same bones' matrices: setBody's maps included); the
 * part is turned and moved by the least-squares fit of the carried points onto the skinned ones
 * (Horn's quaternion: the rotation the dominant eigenvector of his 4×4 matrix). Two end anchors
 * (a swing about the middle, as it first was) left the pack's bottom 8-10 cm off a kneeling or
 * riding man's back over the clips' whole loops; the fit over the whole pack halves the worst. The
 * correction goes into the part's own matrix (its position, quaternion and scale untouched: the
 * code that puts it on, takes it off, fits it to a body or drops it sees what it set), and only
 * while the part is on the bone it is worn from. Nothing is allocated per frame.
 *
 *   followKit(fig, weightsAt)   after the figure's pose is final (operator/rig.js update)
 *   kitAnchors(part)            [a, b] in the part's own space (cached; for the tests)
 *   kitSamples(part)            the points fitted, in the part's own space (cached)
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

/** How many of a part's vertices are fitted (spread evenly through them). */
export const KIT_SAMPLES = 32;
/** m: a fitted point this much further from his trunk than the nearest weighs e⁻¹ as much (the contact's depth). */
export const KIT_CONTACT = 0.06;
/** The least weight of a point (the far side of the pack: it still keeps the fit from tipping). */
export const KIT_FAR = 0.15;
/** The points of a part the fit is made on: KIT_SAMPLES of its shown vertices, in its own space (cached). */
export function kitSamples(part) {
  const A = kitAnchors(part);
  const U = part.userData;
  if (U.kitSamples && U.kitSamplesKey === U.kitAnchorsKey) return U.kitSamples;
  const all = [];
  _Pi.copy(part.matrixWorld).invert();
  part.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
    for (let p = o; p && p !== part; p = p.parent) if (!p.visible) return;
    _W.multiplyMatrices(_Pi, o.matrixWorld);
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) all.push(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(_W));
  });
  const S = [];
  const step = Math.max(1, Math.floor(all.length / KIT_SAMPLES));
  for (let i = 0; i < all.length && S.length < KIT_SAMPLES; i += step) S.push(all[i]);
  if (A) S.push(A[0].clone(), A[1].clone());
  U.kitSamples = S.length >= 3 ? S : null;
  U.kitSamplesKey = U.kitAnchorsKey;
  return U.kitSamples;
}
const _c = Array.from({ length: KIT_SAMPLES + 2 }, () => new THREE.Vector3());
const _t = Array.from({ length: KIT_SAMPLES + 2 }, () => new THREE.Vector3());
const _N = new Float64Array(16), _e = new Float64Array(4), _e2 = new Float64Array(4);
const _wt = new Float64Array(KIT_SAMPLES + 2).fill(1);
/**
 * The rotation that best takes the points c (about their centroid cc) onto t (about tc), into q:
 * Horn (1987), the dominant eigenvector of N by power iteration (shifted to be positive), from the identity.
 */
function fitRotation(n, cc, tc, q) {
  let Sxx = 0, Sxy = 0, Sxz = 0, Syx = 0, Syy = 0, Syz = 0, Szx = 0, Szy = 0, Szz = 0;
  for (let i = 0; i < n; i++) {
    const wi = _wt[i];
    const ax = (_c[i].x - cc.x) * wi, ay = (_c[i].y - cc.y) * wi, az = (_c[i].z - cc.z) * wi;
    const bx = _t[i].x - tc.x, by = _t[i].y - tc.y, bz = _t[i].z - tc.z;
    Sxx += ax * bx; Sxy += ax * by; Sxz += ax * bz;
    Syx += ay * bx; Syy += ay * by; Syz += ay * bz;
    Szx += az * bx; Szy += az * by; Szz += az * bz;
  }
  const N = _N;
  N[0] = Sxx + Syy + Szz; N[1] = Syz - Szy; N[2] = Szx - Sxz; N[3] = Sxy - Syx;
  N[5] = Sxx - Syy - Szz; N[6] = Sxy + Syx; N[7] = Szx + Sxz;
  N[10] = -Sxx + Syy - Szz; N[11] = Syz + Szy;
  N[15] = -Sxx - Syy + Szz;
  N[4] = N[1]; N[8] = N[2]; N[12] = N[3]; N[9] = N[6]; N[13] = N[7]; N[14] = N[11];
  let shift = 0;
  for (let i = 0; i < 16; i++) shift += Math.abs(N[i]);
  for (let i = 0; i < 4; i++) N[i * 5] += shift;
  const e = _e, e2 = _e2;
  e[0] = 1; e[1] = e[2] = e[3] = 0;
  for (let it = 0; it < 40; it++) {
    let l = 0;
    for (let r = 0; r < 4; r++) {
      e2[r] = N[r * 4] * e[0] + N[r * 4 + 1] * e[1] + N[r * 4 + 2] * e[2] + N[r * 4 + 3] * e[3];
      l += e2[r] * e2[r];
    }
    l = Math.sqrt(l) || 1;
    let d = 0;
    for (let r = 0; r < 4; r++) (d += Math.abs(e2[r] / l - e[r])), (e[r] = e2[r] / l);
    if (d < 1e-9) break;
  }
  // (Horn's quaternion is (w, x, y, z))
  return q.set(e[1], e[2], e[3], e[0]).normalize();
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
  const S = kitSamples(part);
  if (!S) return;
  // where the chest carries its points (the part's own matrix, without last frame's correction);
  // back to the rest figure (the chest's skinning undone), then skinned as the torso there
  _L.compose(part.position, part.quaternion, part.scale);
  _W.multiplyMatrices(P.matrixWorld, _L);
  const n = S.length;
  _m0.set(0, 0, 0);
  _m1.set(0, 0, 0);
  const R = (U.kitContact ??= { key: null, r: new Float64Array(n), w: new Float64Array(n) });
  for (let i = 0; i < n; i++) {
    _c[i].copy(S[i]).applyMatrix4(_W);
    _a.copy(_c[i]).applyMatrix4(Kc_i);
    skinPoint(fig, _a, weightsAt, _t[i]);
    R.r[i] = Math.hypot(_a.x, _a.z);
  }
  // each point by how near it lies to the trunk at rest (its distance from the figure's upright axis):
  // the side of the pack that bears on his back leads the fit, its far side follows (a rigid pack
  // pressed onto a bent back sits on what it touches, not on an average of all of it)
  if (R.key !== U.kitSamplesKey || R.w.length !== n) {
    let rMin = Infinity;
    for (let i = 0; i < n; i++) rMin = Math.min(rMin, R.r[i]);
    if (R.w.length !== n) R.w = new Float64Array(n);
    for (let i = 0; i < n; i++) R.w[i] = KIT_FAR + (1 - KIT_FAR) * Math.exp(-(((R.r[i] - rMin) / KIT_CONTACT) ** 2));
    R.key = U.kitSamplesKey;
  }
  let sw = 0;
  for (let i = 0; i < n; i++) {
    const wi = R.w[i];
    _wt[i] = wi;
    _m0.addScaledVector(_c[i], wi);
    _m1.addScaledVector(_t[i], wi);
    sw += wi;
  }
  _m0.multiplyScalar(1 / sw);
  _m1.multiplyScalar(1 / sw);
  // the rigid move that best takes the carried points onto the skinned: turned about their middle, then moved
  fitRotation(n, _m0, _m1, _q);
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
