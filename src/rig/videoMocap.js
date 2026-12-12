/**
 * Motion capture from a video (FEAT-3): the person MediaPipe's Pose Landmarker found in each frame
 * (33 world landmarks, metres, the hips' midpoint the origin) turned into a clip of our own rig's
 * keys (ai/customAnims.js: bones' turns over the '_rest' pose, XYZ Euler; the root's height).
 *
 *   const frames = await trackVideo(file)                       // rig/videoMocapRun.js (the browser)
 *   const { length, bones, root } = retarget(frames, { rest: REST, restLocal: restLocalOf(A.clips._rest) })
 *
 * The method (ours; Kalidokit, MIT, was read for the idea only):
 *  - MediaPipe's axes (x the image's right, y down, z away from the camera) to ours (y up, the figure
 *    facing +z, +x his left): a person facing the camera faces the figure's way.
 *  - Each landmark's track: its gaps (not seen, low visibility) filled between what was seen, then
 *    smoothed (a Gaussian over the frames).
 *  - Each bone's turn in the figure's frame: the bind pose's bone frames are the figure's own (rig.js
 *    builds the bones unturned), so a bone's world turn takes its bind direction (to its child joint)
 *    onto the direction seen, its twist from a second direction (the hips' line, the shoulders', the
 *    ears'; an arm's or leg's from the plane its elbow or knee bends in). The forearm, hand, shin and
 *    foot only swing from their parent (the hinge is the parent's twist). The spine and neck are
 *    halfway between what is below and above them.
 *  - A bone's local turn L = parent's world turn⁻¹ · its own; its key = rest⁻¹ · L (the clip plays its
 *    keys over the '_rest' clip's pose: operator/animAdjust.js multiplies the key onto it).
 *  - The root: only its height (MediaPipe's world landmarks have no travel): the hips as high over
 *    the lower ankle as the person's, scaled by our leg's length to theirs. The clip stays in place.
 */
import * as THREE from 'three';

/** MediaPipe's pose landmarks (the ones used). */
export const LM = {
  nose: 0, earL: 7, earR: 8, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16,
  pinkyL: 17, pinkyR: 18, indexL: 19, indexR: 20, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28,
  heelL: 29, heelR: 30, toeL: 31, toeR: 32,
};
export const MOCAP_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'upperArmL', 'foreArmL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'];
const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR', upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', thighL: 'hips', shinL: 'thighL', footL: 'shinL' };
/** A head held level: the nose this much below the line from the ears' midpoint forward (its bind direction). */
const HEAD_FWD = new THREE.Vector3(0, -0.27, 1).normalize();
/** Under this bend (rad) an elbow's or knee's plane is not trusted: the limb swings from its parent instead. */
const MIN_BEND = 0.2;

const V = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(a[0], a[1], a[2]));
const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);

/** One MediaPipe world landmark in our axes. */
export const toOurs = (p) => new THREE.Vector3(p.x, -p.y, -p.z);

/** The turn taking the frame (d0, a0) onto (d, a): d exactly, a as near as it can (its part across d). */
export function frameTurn(d0, a0, d, a) {
  const F = (dd, aa) => {
    const e1 = dd.clone().normalize();
    const e2 = aa.clone().addScaledVector(e1, -aa.dot(e1));
    if (e2.lengthSq() < 1e-10) return null;
    e2.normalize();
    return new THREE.Matrix4().makeBasis(e1, e2, new THREE.Vector3().crossVectors(e1, e2));
  };
  const A = F(d0, a0), B = F(d, a);
  if (!A || !B) return new THREE.Quaternion().setFromUnitVectors(d0.clone().normalize(), d.clone().normalize());
  return new THREE.Quaternion().setFromRotationMatrix(B.multiply(A.transpose()));
}
/** The world turn of a bone that swings from its parent's (pq): its bind direction d0 onto d. */
const swing = (pq, d0, d) => new THREE.Quaternion().setFromUnitVectors(d0.clone().applyQuaternion(pq).normalize(), d.clone().normalize()).multiply(pq);
const angle = (a, b) => a.angleTo(b);

/** The bind pose's directions and twist axes of each bone (rest: rig.js REST, the joints' positions). */
export function bindFrames(rest) {
  const R = (k) => V(rest[k]);
  const B = {};
  const up = new THREE.Vector3(0, 1, 0), left = new THREE.Vector3(1, 0, 0), fwd = new THREE.Vector3(0, 0, 1);
  B.hips = { d: R('spine').sub(R('hips')), a: R('thighL').sub(R('thighR')) };
  B.chest = { d: R('neck').sub(R('chest')), a: R('upperArmL').sub(R('upperArmR')) };
  B.head = { d: HEAD_FWD.clone(), a: left.clone() };
  for (const s of ['L', 'R']) {
    const S = R('upperArm' + s), E = R('foreArm' + s), W = R('hand' + s);
    const du = E.clone().sub(S), dl = W.clone().sub(E);
    B['upperArm' + s] = { d: du, a: new THREE.Vector3().crossVectors(du, dl), bent: angle(du, dl) };
    B['foreArm' + s] = { d: dl };
    B['hand' + s] = { d: dl.clone() };
    const H = R('thigh' + s), K = R('shin' + s), A = R('foot' + s);
    const dt = K.clone().sub(H), ds = A.clone().sub(K);
    B['thigh' + s] = { d: dt, a: new THREE.Vector3().crossVectors(dt, ds), bent: angle(dt, ds) };
    B['shin' + s] = { d: ds };
    B['foot' + s] = { d: fwd.clone() };
  }
  B.up = up;
  return B;
}

/** The bones' world turns for one frame's landmarks (P: 33 Vector3, our axes). */
export function worldTurns(P, B) {
  const G = {};
  const hipM = mid(P[LM.hipL], P[LM.hipR]), shM = mid(P[LM.shoulderL], P[LM.shoulderR]);
  const torso = shM.clone().sub(hipM);
  G.hips = frameTurn(B.hips.d, B.hips.a, torso, P[LM.hipL].clone().sub(P[LM.hipR]));
  G.chest = frameTurn(B.chest.d, B.chest.a, torso, P[LM.shoulderL].clone().sub(P[LM.shoulderR]));
  G.spine = G.hips.clone().slerp(G.chest, 0.5);
  const earM = mid(P[LM.earL], P[LM.earR]);
  G.head = frameTurn(B.head.d, B.head.a, P[LM.nose].clone().sub(earM), P[LM.earL].clone().sub(P[LM.earR]));
  G.neck = G.chest.clone().slerp(G.head, 0.5);
  const limb = (upper, lower, end, parent, J0, J1, J2, endDir) => {
    const du = P[J1].clone().sub(P[J0]), dl = P[J2].clone().sub(P[J1]);
    const b = B[upper];
    // (the twist from the plane it bends in, when it bends enough to tell, in the bind pose and now)
    G[upper] = b.bent > MIN_BEND && angle(du, dl) > MIN_BEND ? frameTurn(b.d, b.a, du, new THREE.Vector3().crossVectors(du, dl)) : swing(G[parent], b.d, du);
    G[lower] = swing(G[upper], B[lower].d, dl);
    G[end] = endDir ? swing(G[lower], B[end].d, endDir) : G[lower].clone();
  };
  for (const s of ['L', 'R']) {
    const hand = mid(P[LM['index' + s]], P[LM['pinky' + s]]).sub(P[LM['wrist' + s]]);
    limb('upperArm' + s, 'foreArm' + s, 'hand' + s, 'chest', LM['shoulder' + s], LM['elbow' + s], LM['wrist' + s], hand.lengthSq() > 1e-6 ? hand : null);
    const foot = P[LM['toe' + s]].clone().sub(P[LM['heel' + s]]);
    limb('thigh' + s, 'shin' + s, 'foot' + s, 'hips', LM['hip' + s], LM['knee' + s], LM['ankle' + s], foot.lengthSq() > 1e-6 ? foot : null);
  }
  return G;
}

/** The '_rest' clip's local turns at its start (a THREE.AnimationClip): { bone: Quaternion }. */
export function restLocalOf(clip) {
  const out = {};
  for (const b of MOCAP_BONES) {
    const tr = clip?.tracks?.find((x) => x.name === b + '.quaternion');
    out[b] = tr ? new THREE.Quaternion().fromArray(Array.from(tr.createInterpolant().evaluate(0))) : new THREE.Quaternion();
  }
  return out;
}

/** Each bone's key (XYZ Euler, rad) over the rest pose, from the world turns. */
export function keysOf(G, restLocal) {
  const out = {};
  const e = new THREE.Euler();
  for (const b of MOCAP_BONES) {
    const p = PARENT[b];
    const L = p ? G[p].clone().invert().multiply(G[b]) : G[b].clone();
    const r = restLocal[b] ? (restLocal[b].isQuaternion ? restLocal[b] : new THREE.Quaternion().fromArray(restLocal[b])) : new THREE.Quaternion();
    e.setFromQuaternion(r.clone().invert().multiply(L), 'XYZ');
    out[b] = [e.x, e.y, e.z];
  }
  return out;
}

/**
 * The landmarks' tracks cleaned: frames: [{ t, world: [33 { x, y, z, visibility }] } | { t, world: null }]
 * → [{ t, P: [33 Vector3 in our axes] }] (gaps filled from the nearest frames seen; smoothed over
 * sigma frames). null when the person is seen in fewer than 2 frames.
 */
export function cleanTracks(frames, { minVisibility = 0.3, sigma = 1.5 } = {}) {
  const n = frames.length;
  const seen = frames.map((f) => !!f.world);
  if (seen.filter(Boolean).length < 2) return null;
  const tracks = [];
  for (let j = 0; j < 33; j++) {
    const pts = frames.map((f) => (f.world && (f.world[j].visibility ?? 1) >= minVisibility ? toOurs(f.world[j]) : null));
    // (a landmark never seen well enough: its frames as they are, where the person was found)
    if (!pts.some(Boolean)) for (let i = 0; i < n; i++) pts[i] = frames[i].world ? toOurs(frames[i].world[j]) : null;
    const known = pts.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
    for (let i = 0; i < n; i++) {
      if (pts[i]) continue;
      const a = known.filter((k) => k < i).pop(), b = known.find((k) => k > i);
      pts[i] = a === undefined ? pts[b].clone() : b === undefined ? pts[a].clone() : pts[a].clone().lerp(pts[b], (i - a) / (b - a));
    }
    tracks.push(gauss(pts, sigma));
  }
  return frames.map((f, i) => ({ t: f.t, P: tracks.map((tr) => tr[i]) }));
}
function gauss(pts, sigma) {
  if (!(sigma > 0)) return pts;
  const r = Math.ceil(sigma * 2.5), w = [];
  for (let k = -r; k <= r; k++) w.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  return pts.map((_, i) => {
    const s = new THREE.Vector3();
    let W = 0;
    for (let k = -r; k <= r; k++) {
      const q = pts[i + k];
      if (!q) continue;
      s.addScaledVector(q, w[k + r]);
      W += w[k + r];
    }
    return s.multiplyScalar(1 / W);
  });
}

/** Angles unwrapped along the keys (no jump of 2π between neighbours: Catmull-Rom would spin through it). */
function unwrap(keys) {
  for (let i = 1; i < keys.length; i++)
    for (let c = 1; c < 4; c++) {
      let d = keys[i][c] - keys[i - 1][c];
      while (d > Math.PI) (keys[i][c] -= 2 * Math.PI), (d -= 2 * Math.PI);
      while (d < -Math.PI) (keys[i][c] += 2 * Math.PI), (d += 2 * Math.PI);
    }
  return keys;
}

/**
 * The clip's keys from the tracked frames. o: { rest (rig.js REST), restLocal ({ bone: Quaternion
 * or [x, y, z, w] }), keysPerSecond (15), sigma (1.5 frames), faceForward (true: the person turned
 * to face +z, by the hips' mean heading), mirror (false: a selfie camera's mirrored picture put
 * right), restHipsY (0.95: the '_rest' pose's hips height) }.
 * → { length (s), bones: { bone: { amp: 1, keys: [[u, x, y, z]] } }, root: [[u, 0, dy, 0, 0, 0, 0]], frames, seen }
 * or null when nobody was found.
 */
export function retarget(frames, o = {}) {
  const { rest, restLocal = {}, keysPerSecond = 15, sigma = 1.5, faceForward = true, mirror = false, restHipsY = 0.95 } = o;
  const clean = cleanTracks(frames, { sigma });
  if (!clean) return null;
  if (mirror) for (const f of clean) for (const p of f.P) p.x = -p.x;
  // (a mirrored picture also swaps the sides: his left seen as his right)
  if (mirror) for (const f of clean) for (const [l, r] of Object.keys(LM).filter((k) => k.endsWith('L')).map((k) => [LM[k], LM[k.slice(0, -1) + 'R']])) [f.P[l], f.P[r]] = [f.P[r], f.P[l]];
  if (faceForward) {
    let sx = 0, sz = 0;
    for (const f of clean) {
      const a = f.P[LM.hipL].clone().sub(f.P[LM.hipR]);
      // (facing: his left turned a quarter to the right about up)
      sx += -a.z;
      sz += a.x;
    }
    const yaw = Math.atan2(sx, sz);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    for (const f of clean) for (const p of f.P) p.applyQuaternion(q);
  }
  const B = bindFrames(rest);
  const t0 = clean[0].t, t1 = clean[clean.length - 1].t;
  const length = Math.max(0.1, Math.min(30, t1 - t0));
  // (our leg against theirs: the hips' height scaled)
  const ourLeg = V(rest.thighL).distanceTo(V(rest.shinL)) + V(rest.shinL).distanceTo(V(rest.footL));
  const legs = clean.map((f) => ['L', 'R'].map((s) => f.P[LM['hip' + s]].distanceTo(f.P[LM['knee' + s]]) + f.P[LM['knee' + s]].distanceTo(f.P[LM['ankle' + s]])).reduce((a, b) => a + b) / 2).sort((a, b) => a - b);
  const theirLeg = legs[legs.length >> 1] || ourLeg;
  const k = ourLeg / theirLeg;
  const ankleY = V(rest.footL).y, hipJointY = V(rest.thighL).y, hipsOver = V(rest.hips).y - hipJointY;
  const nKeys = Math.max(2, Math.round(length * keysPerSecond) + 1);
  const bones = Object.fromEntries(MOCAP_BONES.map((b) => [b, { amp: 1, keys: [] }]));
  const root = [];
  let j = 0;
  for (let i = 0; i < nKeys; i++) {
    const u = i / (nKeys - 1), t = t0 + u * (t1 - t0);
    while (j < clean.length - 2 && clean[j + 1].t <= t) j++;
    const a = clean[j], b = clean[Math.min(j + 1, clean.length - 1)];
    const w = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    const P = a.P.map((p, m) => p.clone().lerp(b.P[m], w));
    const keys = keysOf(worldTurns(P, B), restLocal);
    for (const bn of MOCAP_BONES) bones[bn].keys.push([u, ...keys[bn]]);
    const hip = mid(P[LM.hipL], P[LM.hipR]);
    const low = Math.min(P[LM.ankleL].y, P[LM.ankleR].y);
    const y = ankleY + k * (hip.y - low) + hipsOver;
    root.push([u, 0, Math.max(-0.9, Math.min(0.5, y - restHipsY)), 0, 0, 0, 0]);
  }
  for (const bn of MOCAP_BONES) unwrap(bones[bn].keys);
  return { length, bones, root, frames: frames.length, seen: frames.filter((f) => f.world).length };
}
