/**
 * A person's skeleton fitted to a mesh of the library (FEAT-166: a person from a picture, the shell TRELLIS made of
 * it), so the Rig's clips play on it: the operator's bones (operator/rig.js BONES, by the same names: hips, spine,
 * chest, neck, head, upperArmR … footL; no weapon, bag or drone), at the places this mesh has them. An entry's rig
 * (objects/modelLibrary.js, as objects/rigFit.js keeps a four-legged one's):
 *
 *   { kind: 'human', like: 'person', forward ('+x' | '-x' | '+z' | '-z': where it looks, in its entry's frame), yaw
 *     (rad: turns its frame to the bones', its face along +z), scale (× its entry's size), height, width, depth (m, as
 *     fitted), from ('photo': its joints from the picture it was made from; 'shape': from its vertices alone),
 *     bones: { name: [x, y, z] } (the bones' frame: x its left, y up, z where it looks; the feet on y = 0),
 *     ends: { headTop, handTipR, handTipL, toeR, toeL } (where the head, the hands and the feet end) }
 *
 * The fit:
 *  - its joints from the photo it was made from (MediaPipe's Pose Landmarker, as rig/videoMocap.js uses it on a video:
 *    objects/photoPose.js), lifted onto the mesh by its front view (the photo's subject over the mesh's front, matched
 *    by height) and the mesh's depth at each joint (the middle of the nearest layer of it, seen from the front);
 *  - else, or where the photo did not see a joint: its own vertices (the feet on the ground, the knees in the legs'
 *    slabs, the arms by what stands out beside the shoulders) with the body's proportions (the operator's: 1.79 m);
 *  - a joint seen on one side only: the other side's, mirrored (symmetry).
 * Its skin weights (humanWeights): each vertex to the bones whose segments are nearest it (a segment's distance less its
 * limb's girth: a torso's side goes with the torso, not the arm against it); a leg's only below the hips and on its own
 * side, an arm's only on its own side.
 *
 * No three.js here: node tests it (test/humanFit.test.js). The figure is render/fittedPerson.js's.
 */

/** Its bones (the operator's, by name: operator/rig.js BONES), parents first; their index is the skin's. */
export const HUMAN_BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'upperArmL', 'foreArmL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'];
export const HUMAN_PARENT = { root: null, hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR', upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', thighL: 'hips', shinL: 'thighL', footL: 'shinL' };
/** Where a chain ends (the last bone's far end): kept in rig.ends. */
export const HUMAN_ENDS = ['headTop', 'handTipR', 'handTipL', 'toeR', 'toeL'];

/**
 * The Rig's clips it plays (render/fittedPerson.js: the operator's clips, unarmed, on its bones): id → { label, len (s:
 * one loop, as baked: operator/rig.js CLIPS), clip (the operator's clip it is) }.
 */
export const HUMAN_CLIPS = {
  stand: { label: 'Stand (as fitted)', len: 2, clip: null },
  idle: { label: 'Idle', len: 2.4, clip: 'idle' },
  walk: { label: 'Walk', len: 1.1, clip: 'walk' },
  run: { label: 'Run', len: 0.66, clip: 'run' },
  crouch: { label: 'Crouch', len: 2.2, clip: 'crouch' },
  jump: { label: 'Jump', len: 1.1, clip: 'jump' },
  talk: { label: 'Talk', len: 3, clip: 'talk' },
  stretch: { label: 'Stretch', len: 7.2, clip: 'stretch' },
  signalHalt: { label: 'Signal: halt', len: 1.6, clip: 'signalHalt' },
  sitGround: { label: 'Sit on the ground', len: 6, clip: 'sitGround' },
  sitChair: { label: 'Sit on a chair', len: 6, clip: 'sitChair' },
  crawl: { label: 'Crawl', len: 2, clip: 'crawl' },
  hit: { label: 'Hit', len: 0.6, clip: 'hit' },
  die: { label: 'Die', len: 1.45, clip: 'die' },
};

/** The operator's rest (operator/rig.js BONES' places, his arms down at his sides instead of on the rifle): 1.79 m. */
export const STATURE = 1.79;
const OP = {
  root: [0, 0, 0], hips: [0, 0.97, 0], spine: [0, 1.1, 0], chest: [0, 1.28, 0], neck: [0, 1.47, 0.005], head: [0, 1.6, 0.01], headTop: [0, 1.79, 0],
  upperArmL: [0.215, 1.42, 0.0], foreArmL: [0.255, 1.135, -0.02], handL: [0.275, 0.865, 0.0], handTipL: [0.28, 0.69, 0.02],
  thighL: [0.1, 0.95, 0], shinL: [0.115, 0.52, 0.045], footL: [0.125, 0.1, 0], toeL: [0.13, 0.025, 0.17],
};
for (const k of Object.keys(OP)) if (/L$/.test(k)) OP[k.slice(0, -1) + 'R'] = [-OP[k][0], OP[k][1], OP[k][2]];

const YAW = { '+z': 0, '-z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 };
const r3 = (v) => v.map((x) => Math.round(x * 1000) / 1000);
const ok3 = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(+x));
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mid3 = (a, b) => lerp3(a, b, 0.5);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Points turned about y by yaw (radians), as THREE.Matrix4().makeRotationY(yaw) turns them (objects/rigFit.js turnY). */
export function turnY(pos, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const out = new Float32Array(pos.length);
  for (let k = 0; k < pos.length; k += 3) {
    out[k] = c * pos[k] + s * pos[k + 2];
    out[k + 1] = pos[k + 1];
    out[k + 2] = -s * pos[k] + c * pos[k + 2];
  }
  return out;
}

function bounds(P) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < P.length; k += 3) for (let a = 0; a < 3; a++) (mn[a] = Math.min(mn[a], P[k + a])), (mx[a] = Math.max(mx[a], P[k + a]));
  return { mn, mx };
}

/**
 * Which way a standing person looks (in its entry's frame): '+x' | '-x' | '+z' | '-z'. Its shoulders are its wide way
 * (it looks across them); its feet point the way it looks (its toes stand out ahead of its ankles, its heels hardly
 * behind).
 */
export function facingOf(pos) {
  const { mn, mx } = bounds(pos);
  const H = mx[1] - mn[1];
  // (its wide way at the chest and shoulders: x or z)
  let wx = [Infinity, -Infinity], wz = [Infinity, -Infinity];
  for (let k = 0; k < pos.length; k += 3) {
    const y = pos[k + 1] - mn[1];
    if (y < 0.6 * H || y > 0.85 * H) continue;
    wx = [Math.min(wx[0], pos[k]), Math.max(wx[1], pos[k])];
    wz = [Math.min(wz[0], pos[k + 2]), Math.max(wz[1], pos[k + 2])];
  }
  const across = wx[1] - wx[0] >= wz[1] - wz[0] ? 0 : 2; // (its shoulders along x: it looks along z)
  const ax = across === 0 ? 2 : 0;
  // its feet (the lowest) against its shins (a little higher): the toes are ahead
  let f = [Infinity, -Infinity], s = [Infinity, -Infinity];
  for (let k = 0; k < pos.length; k += 3) {
    const y = pos[k + 1] - mn[1], u = pos[k + ax];
    if (y < 0.04 * H) f = [Math.min(f[0], u), Math.max(f[1], u)];
    else if (y > 0.1 * H && y < 0.2 * H) s = [Math.min(s[0], u), Math.max(s[1], u)];
  }
  const ahead = Number.isFinite(f[1] + s[1]) ? f[1] - s[1] - (s[0] - f[0]) : 0;
  return (ahead >= 0 ? '+' : '-') + (ax === 0 ? 'x' : 'z');
}

/**
 * The middle of the mesh at (x, y) seen from its front (+z): its vertices within r of that line, from the frontmost back
 * by at most thick (a limb's thickness: an arm held in front of the body is the arm's, not the body's). → z, or NaN
 * (nothing there).
 */
export function depthAt(P, x, y, r, thick = Infinity) {
  let z0 = Infinity, z1 = -Infinity;
  const r2 = r * r;
  for (let k = 0; k < P.length; k += 3) {
    const dx = P[k] - x, dy = P[k + 1] - y;
    if (dx * dx + dy * dy <= r2) (z0 = Math.min(z0, P[k + 2])), (z1 = Math.max(z1, P[k + 2]));
  }
  if (!(z1 >= z0)) return NaN;
  return z1 - Math.min(z1 - z0, thick) / 2;
}
/** The mesh's mean of axis a (0 x, 2 z) over the vertices within r of (x, y) seen from the front (a slab's middle), or d. */
function meanNear(P, x, y, r, a, d) {
  let s = 0, c = 0;
  for (let k = 0; k < P.length; k += 3) if ((P[k] - x) ** 2 + (P[k + 1] - y) ** 2 <= r * r) (s += P[k + a]), c++;
  return c ? s / c : d;
}

/**
 * Its joints from its vertices alone (in the bones' frame, its feet on y = 0, looking along +z), its proportions the
 * operator's where nothing tells: → { name: [x, y, z] } (HUMAN_BONES and HUMAN_ENDS).
 */
function shapeJoints(P, H, cx, cz) {
  const n = P.length / 3;
  const B = {};
  const at = (name) => {
    const o = OP[name];
    return [cx + (o[0] * H) / STATURE, (o[1] * H) / STATURE, cz + (o[2] * H) / STATURE];
  };
  for (const name of [...HUMAN_BONES, ...HUMAN_ENDS]) B[name] = at(name);
  B.root = [cx, 0, cz];
  // the trunk and head: on its middle line, each at the middle of its slab's depth
  for (const name of ['hips', 'spine', 'chest', 'neck', 'head']) {
    const z = depthAt(P, cx, B[name][1], 0.05 * H);
    if (Number.isFinite(z)) B[name][2] = z;
  }
  B.headTop = [cx, H, B.head[2]];
  // the feet: what is near the ground, on each side
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    let xs = 0, c = 0, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2];
      if (y > 0.05 * H || sg * (x - cx) <= 0) continue;
      xs += x;
      c++;
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    if (c) {
      const fx = xs / c;
      B['foot' + s] = [fx, 0.056 * H, z0 + 0.25 * (z1 - z0)];
      B['toe' + s] = [fx, 0.014 * H, z1];
      // (the hip joint: under its hips, out by its stance, as far as hips are wide)
      const hx = cx + sg * Math.min(0.07 * H, Math.max(0.045 * H, 0.8 * Math.abs(fx - cx)));
      B['thigh' + s] = [hx, B['thigh' + s][1], B.hips[2]];
      // (the knee: in the leg's slab at its height, half way down)
      const ky = B['thigh' + s][1] + (B['foot' + s][1] - B['thigh' + s][1]) * 0.506;
      const kx0 = (hx + fx) / 2;
      const kx = meanNear(P, kx0, ky, 0.05 * H, 0, kx0);
      const kz = depthAt(P, kx, ky, 0.03 * H, 0.1 * H);
      B['shin' + s] = [kx, ky, Number.isFinite(kz) ? kz : B['shin' + s][2]];
    }
  }
  // the arms: what stands out beside its shoulders (and is no lower than a hand hangs); its tip the furthest of it
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    const S = B['upperArm' + s];
    const sz = depthAt(P, S[0], S[1] - 0.03 * H, 0.04 * H, 0.14 * H);
    if (Number.isFinite(sz)) S[2] = sz;
    let tip = null, td = 0;
    for (let k = 0; k < n; k++) {
      const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2];
      if (sg * (x - cx) < 0.115 * H || y < 0.38 * H || y > 0.95 * H) continue;
      const d = (x - S[0]) ** 2 + (y - S[1]) ** 2 + (z - S[2]) ** 2;
      if (d > td) (td = d), (tip = [x, y, z]);
    }
    // (too short to be an arm: as the operator's hang)
    if (!tip || Math.sqrt(td) < 0.25 * H) continue;
    const E = lerp3(S, tip, 0.39), W = lerp3(S, tip, 0.76);
    for (const [name, p] of [['foreArm' + s, E], ['hand' + s, W]]) {
      const z = depthAt(P, p[0], p[1], 0.03 * H, 0.07 * H);
      B[name] = [p[0], p[1], Number.isFinite(z) ? z : p[2]];
    }
    B['handTip' + s] = tip;
  }
  return B;
}

/** MediaPipe's pose landmarks (the 33's indices: rig/videoMocap.js LM) the fit reads. */
export const PHOTO_LM = { nose: 0, earL: 7, earR: 8, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16, pinkyL: 17, pinkyR: 18, indexL: 19, indexR: 20, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28, heelL: 29, heelR: 30, toeL: 31, toeR: 32 };

/**
 * The photo's joints lifted onto the mesh (its bones' frame, looking along +z: the photo was taken from its front). photo:
 * { lm: [33 { x, y (0..1 of the image's width and height), visibility }], box: [u0, v0, u1, v1] (the subject's bounds in
 * the image, 0..1), aspect (the image's width / height) }. The photo's subject over the mesh's front: matched by height,
 * centred. Each joint's depth: the middle of the mesh's nearest layer there. → { joints: { name: [x, y, z] } (those seen),
 * seen (how many of the landmarks used) }, or null (no person in it).
 */
export function liftPhoto(P, photo, o = {}) {
  const lm = photo?.lm;
  if (!Array.isArray(lm) || lm.length < 33) return null;
  const minVis = o.minVis ?? 0.5;
  const { mn, mx } = bounds(P);
  const H = mx[1] - mn[1];
  const asp = photo.aspect > 0 ? photo.aspect : 1;
  let [u0, v0, u1, v1] = Array.isArray(photo.box) && photo.box.length === 4 ? photo.box : [0, 0, 1, 1];
  if (!(v1 > v0 && u1 > u0)) return null;
  // (image units: the height 1, the width the aspect; metres per unit from the subject's height against the mesh's)
  const k = H / (v1 - v0);
  const cxI = ((u0 + u1) / 2) * asp, cxM = (mn[0] + mx[0]) / 2;
  const to = (p) => [cxM + (p.x * asp - cxI) * k, mn[1] + (v1 - p.y) * k];
  const seen = {};
  let used = 0;
  for (const [name, i] of Object.entries(PHOTO_LM)) {
    const q = lm[i];
    const p = Array.isArray(q) ? { x: q[0], y: q[1], visibility: q[2] } : q;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || (p.visibility ?? 1) < minVis) continue;
    seen[name] = to(p);
    used++;
  }
  // (its left and right as they stand: a person facing the camera has its left on the image's right, +x)
  const swap = (a, b) => {
    const t = seen[a];
    if (seen[b] === undefined) delete seen[a];
    else seen[a] = seen[b];
    if (t === undefined) delete seen[b];
    else seen[b] = t;
  };
  if (seen.shoulderL && seen.shoulderR && seen.shoulderL[0] < seen.shoulderR[0]) for (const n of Object.keys(PHOTO_LM)) if (/L$/.test(n)) swap(n, n.slice(0, -1) + 'R');
  if (used < 6 || !(seen.shoulderL || seen.shoulderR) || !(seen.hipL || seen.hipR)) return null;
  const J = {};
  const depth = (xy, r, thick) => {
    const z = depthAt(P, xy[0], xy[1], r * H, thick * H);
    return [xy[0], xy[1], z];
  };
  const put = (name, xy, r = 0.03, thick = 0.07) => {
    if (!xy) return;
    const p = depth(xy, r, thick);
    if (Number.isFinite(p[2])) J[name] = p;
  };
  for (const s of ['L', 'R']) {
    put('upperArm' + s, seen['shoulder' + s], 0.04, 0.14);
    put('foreArm' + s, seen['elbow' + s]);
    put('hand' + s, seen['wrist' + s]);
    const tip = seen['index' + s] && seen['pinky' + s] ? mid3([...seen['index' + s], 0], [...seen['pinky' + s], 0]) : seen['index' + s] ?? seen['pinky' + s];
    // (the fingertips: past the knuckles by half the hand)
    if (tip && seen['wrist' + s]) put('handTip' + s, [tip[0] + 0.5 * (tip[0] - seen['wrist' + s][0]), tip[1] + 0.5 * (tip[1] - seen['wrist' + s][1])], 0.025);
    put('thigh' + s, seen['hip' + s], 0.05, 0.12);
    put('shin' + s, seen['knee' + s], 0.04, 0.1);
    // (the foot from the front: where across and how high its ankle is; how far forward, and its toes, the shape's: its
    // column takes in the whole foot's length)
    if (seen['ankle' + s]) J['foot' + s] = [seen['ankle' + s][0], seen['ankle' + s][1], NaN];
    if (seen['toe' + s]) J['toe' + s] = [seen['toe' + s][0], NaN, NaN];
  }
  // (the hips: between its hip joints, a little over them; the shoulders' middle: the top of the chest)
  const hipL = J.thighL, hipR = J.thighR, shL = J.upperArmL, shR = J.upperArmR;
  if (hipL && hipR && shL && shR) {
    const hm = mid3(hipL, hipR), sm = mid3(shL, shR);
    const up = (t) => lerp3(hm, sm, t);
    // (the operator's: hip joints 0.95, hips 0.97, spine 1.1, chest 1.28, shoulders 1.42, neck 1.47: over 0.47 m)
    for (const [name, t] of [['hips', 0.043], ['spine', 0.32], ['chest', 0.70], ['neck', 1.11]]) {
      const p = up(t);
      const z = depthAt(P, p[0], p[1], 0.05 * H);
      J[name] = [p[0], p[1], Number.isFinite(z) ? z : p[2]];
    }
    if (seen.earL && seen.earR) {
      const e = mid3([...seen.earL, 0], [...seen.earR, 0]);
      const z = depthAt(P, e[0], e[1], 0.04 * H);
      // (the head's bone a little under the ears: the operator's at 1.6, his ears about 1.63)
      J.head = [e[0], e[1] - 0.017 * H, Number.isFinite(z) ? z : J.neck[2]];
    }
  }
  return { joints: J, seen: used };
}

/**
 * Fit a person's skeleton to a mesh's vertices (pos: xyz in its entry's frame, y up, standing). o: { forward ('+x' … :
 * where it looks; else found: facingOf), height (m: its size then; else as it is), photo (liftPhoto's: its joints from
 * the picture) }. → its rig (see above).
 */
export function fitHuman(pos, o = {}) {
  const n0 = pos.length / 3;
  if (n0 < 32) throw new Error('Too few vertices to fit a skeleton to.');
  const forward = YAW[o.forward] != null ? o.forward : facingOf(pos);
  const yaw = YAW[forward];
  let P = turnY(pos, yaw);
  let { mn, mx } = bounds(P);
  const H0 = mx[1] - mn[1];
  if (!(H0 > 1e-6)) throw new Error('It has no height to fit a person to.');
  const scale = o.height > 0 ? o.height / H0 : 1;
  const floor = mn[1];
  // (its feet on y = 0)
  for (let k = 0; k < P.length; k += 3) {
    P[k] *= scale;
    P[k + 1] = (P[k + 1] - mn[1]) * scale;
    P[k + 2] *= scale;
  }
  ({ mn, mx } = bounds(P));
  const H = mx[1];
  // (its middle: across, the middle of its legs' slab; front to back, its waist's)
  const cx = meanNear(P, (mn[0] + mx[0]) / 2, 0.3 * H, 0.2 * H, 0, (mn[0] + mx[0]) / 2);
  const cz = depthAt(P, cx, 0.6 * H, 0.06 * H);
  const B = shapeJoints(P, H, cx, Number.isFinite(cz) ? cz : (mn[2] + mx[2]) / 2);
  let from = 'shape';
  const lifted = o.photo ? liftPhoto(P, o.photo) : null;
  if (lifted) {
    from = 'photo';
    const J = lifted.joints;
    // a joint seen on one side only: the other's, mirrored about its middle line
    const mirror = (p) => [2 * B.hips[0] - p[0], p[1], p[2]];
    for (const name of [...HUMAN_BONES, ...HUMAN_ENDS]) {
      const m = /^(.*)([LR])$/.exec(name);
      if (J[name]) B[name] = J[name].map((v, a) => (Number.isFinite(v) ? v : B[name][a]));
      else if (m && J[m[1] + (m[2] === 'L' ? 'R' : 'L')] && !/^(handTip|toe)/.test(name)) B[name] = mirror(J[m[1] + (m[2] === 'L' ? 'R' : 'L')]).map((v, a) => (Number.isFinite(v) ? v : B[name][a]));
    }
    B.headTop = [B.head[0], H, B.head[2]];
  }
  // (each foot under its own knee; the root under the hips, on the ground)
  B.root = [B.hips[0], 0, B.hips[2]];
  let w = 0;
  for (let k = 0; k < P.length; k += 3) if (Math.abs(P[k + 1] - B.chest[1]) < 0.05 * H) w = Math.max(w, Math.abs(P[k] - cx));
  const bones = {};
  for (const name of HUMAN_BONES) bones[name] = r3(B[name]);
  const ends = {};
  for (const name of HUMAN_ENDS) ends[name] = r3(B[name]);
  return {
    kind: 'human',
    like: 'person',
    forward,
    yaw,
    scale: Math.round(scale * 1e4) / 1e4,
    height: Math.round(H * 1000) / 1000,
    width: Math.round(2 * (w || 0.1 * H) * 1000) / 1000,
    depth: Math.round((mx[2] - mn[2]) * 1000) / 1000,
    // (the soles' height in its entry's frame: its mesh in the bones' frame is turned, scaled and set down by it × scale)
    floor: Math.round(floor * 1e4) / 1e4,
    from,
    ...(lifted ? { seen: lifted.seen } : {}),
    bones,
    ends,
    // (the photo's pose, kept: fitted again from it, its joints dragged)
    ...(lifted ? { photo: compactPhoto(o.photo) } : {}),
  };
}

/**
 * Legs under a skirt or a gown (FEAT-495, WP-GOWN2): the shell has no legs of its own to fit (a cone of cloth), so its
 * hips, knees and ankles are put by her proportions (L: rules, shares of her height less the heel: hips, knees, ankles;
 * hipHalf, ankleHalf: their half spread across), lifted by her heel, and each ankle at the leg the shell shows near the
 * floor when it shows one (a visible ankle, a leg through a slit: the points at the ankles' height on that side, while
 * they spread no wider than maxSpread of her height, not a hem). rig: fitHuman's; P: its points in the bones' frame
 * (toHumanFrame). o: { heel (m) }. → a new rig ({ legs: 'skirt', seenAnkles }).
 */
export function legsUnderSkirt(rig, P, L, o = {}) {
  const H = rig.height, heel = Math.max(0, +o.heel || 0), body = H - heel;
  const B = Object.fromEntries(Object.entries(rig.bones).map(([k, v]) => [k, v.slice()]));
  const ends = Object.fromEntries(Object.entries(rig.ends).map(([k, v]) => [k, v.slice()]));
  const cx = B.hips[0], cz = B.hips[2];
  // (her left the side its thighs were fitted on; none apart: +x)
  const sL = Math.sign(B.thighL[0] - B.thighR[0]) || 1;
  const yHip = L.hips * body + heel, yKnee = L.knees * body + heel, yAnkle = L.ankles * body + heel;
  // the ankles the shell shows: its points at their height each side, while not a hem's spread
  const band = L.ankleBand * body;
  const sides = { L: [], R: [] };
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < P.length; k += 3) {
    if (Math.abs(P[k + 1] - yAnkle) > band) continue;
    lo = Math.min(lo, P[k]);
    hi = Math.max(hi, P[k]);
    ((P[k] - cx) * sL >= 0 ? sides.L : sides.R).push(P[k]);
  }
  const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;
  const seen = hi - lo <= L.maxSpread * body && sides.L.length >= 3 && sides.R.length >= 3;
  const ax = {
    L: seen ? mean(sides.L) : cx + sL * L.ankleHalf * body,
    R: seen ? mean(sides.R) : cx - sL * L.ankleHalf * body,
  };
  if (B.hips[1] < yHip || B.hips[1] > yHip + 0.1 * body) B.hips[1] = yHip + L.hipsOver * body;
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? sL : -sL;
    B['thigh' + s] = [cx + sg * L.hipHalf * body, yHip, cz];
    B['shin' + s] = [(B['thigh' + s][0] + ax[s]) / 2, yKnee, cz + L.kneeFwd * body];
    B['foot' + s] = [ax[s], yAnkle, cz];
    // (on a heel the foot pitched down to the ball: its toe on the floor ahead)
    ends['toe' + s] = [ax[s], Math.min(L.toeY * body, yAnkle), cz + L.toe * body];
  }
  const bones = Object.fromEntries(Object.entries(B).map(([k, v]) => [k, r3(v)]));
  bones.root = r3([B.hips[0], 0, B.hips[2]]);
  return { ...rig, bones, ends: Object.fromEntries(Object.entries(ends).map(([k, v]) => [k, r3(v)])), legs: 'skirt', seenAnkles: seen };
}

/** Vertices of its entry's frame in its bones' frame (turned by its yaw, scaled, set down on y = 0): as fitHuman reads them. */
export function toHumanFrame(pos, rig) {
  const P = turnY(pos, rig.yaw ?? 0);
  const s = rig.scale ?? 1, f = rig.floor ?? 0;
  for (let k = 0; k < P.length; k += 3) {
    P[k] *= s;
    P[k + 1] = (P[k + 1] - f) * s;
    P[k + 2] *= s;
  }
  return P;
}

/** How tall it is made when nothing says: as it is if a person's height (1.2 to 2.3 m), else 1.75 m (TRELLIS's are 1 unit). */
export function personHeight(pos) {
  let y0 = Infinity, y1 = -Infinity;
  for (let k = 1; k < pos.length; k += 3) (y0 = Math.min(y0, pos[k])), (y1 = Math.max(y1, pos[k]));
  const H = y1 - y0;
  return H >= 1.2 && H <= 2.3 ? 0 : 1.75;
}

/** A person's rig made whole (an entry's), or null. */
export function normalizeHuman(r) {
  if (!r || r.kind !== 'human' || !r.bones || typeof r.bones !== 'object') return null;
  for (const b of HUMAN_BONES) if (!ok3(r.bones[b])) return null;
  const pos = (v, d) => (Number.isFinite(+v) && +v > 0 ? +v : d);
  const bones = Object.fromEntries(HUMAN_BONES.map((b) => [b, r.bones[b].map(Number)]));
  const ends = {};
  const fallback = {
    headTop: [bones.head[0], pos(r.height, 1.75), bones.head[2]],
    handTipR: lerp3(bones.foreArmR, bones.handR, 1.5),
    handTipL: lerp3(bones.foreArmL, bones.handL, 1.5),
    toeR: [bones.footR[0], 0.02, bones.footR[2] + 0.15],
    toeL: [bones.footL[0], 0.02, bones.footL[2] + 0.15],
  };
  for (const e of HUMAN_ENDS) ends[e] = ok3(r.ends?.[e]) ? r.ends[e].map(Number) : fallback[e];
  return {
    kind: 'human',
    like: 'person',
    forward: YAW[r.forward] != null ? r.forward : '+z',
    yaw: Number.isFinite(+r.yaw) ? +r.yaw : YAW[r.forward] ?? 0,
    scale: pos(r.scale, 1),
    height: pos(r.height, 1.75),
    width: pos(r.width, 0.45),
    depth: pos(r.depth, 0.3),
    floor: Number.isFinite(+r.floor) ? +r.floor : 0,
    from: r.from === 'photo' ? 'photo' : 'shape',
    ...(Number.isFinite(+r.seen) ? { seen: +r.seen } : {}),
    bones,
    ends,
    ...(photoOk(r.photo) ? { photo: r.photo } : {}),
  };
}

/** A photo's pose as kept: its landmarks as [x, y, visibility], rounded. */
function compactPhoto(p) {
  const r4 = (v) => (Number.isFinite(+v) ? Math.round(+v * 1e4) / 1e4 : 0);
  return {
    lm: p.lm.map((q) => (Array.isArray(q) ? q : [q?.x, q?.y, q?.visibility ?? 1]).slice(0, 3).map(r4)),
    box: (Array.isArray(p.box) && p.box.length === 4 ? p.box : [0, 0, 1, 1]).map(r4),
    aspect: p.aspect > 0 ? r4(p.aspect) : 1,
  };
}
/** A photo's pose as kept (objects/photoPose.js normalizePhotoPose's): 33 landmarks [x, y, visibility], its box. */
const photoOk = (p) => !!p && Array.isArray(p.lm) && p.lm.length === 33 && p.lm.every((q) => Array.isArray(q) && q.length === 3) && Array.isArray(p.box) && p.box.length === 4;

/** Distance from p to the segment a–b. */
function segD(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const t = L > 1e-12 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / L)) : 0;
  return Math.hypot(a[0] + ab[0] * t - p[0], a[1] + ab[1] * t - p[1], a[2] + ab[2] * t - p[2]);
}

/** Its bones' segments for the skin: { bone, a, b, r (its girth: × the height), side ('L' | 'R' | null), leg }. */
export function humanSegments(rig) {
  const B = rig.bones, E = rig.ends;
  const S = [
    { bone: 'hips', a: B.hips, b: B.spine, r: 0.08 },
    { bone: 'spine', a: B.spine, b: B.chest, r: 0.08 },
    { bone: 'chest', a: B.chest, b: B.neck, r: 0.085 },
    { bone: 'neck', a: B.neck, b: B.head, r: 0.035 },
    { bone: 'head', a: B.head, b: E.headTop, r: 0.05 },
  ];
  for (const s of ['L', 'R']) {
    S.push(
      { bone: 'upperArm' + s, a: B['upperArm' + s], b: B['foreArm' + s], r: 0.026, side: s },
      { bone: 'foreArm' + s, a: B['foreArm' + s], b: B['hand' + s], r: 0.022, side: s },
      { bone: 'hand' + s, a: B['hand' + s], b: E['handTip' + s], r: 0.02, side: s },
      // (the hips' round the top of each leg: its seat)
      { bone: 'hips', a: B.hips, b: B['thigh' + s], r: 0.07, side: s, leg: true },
      { bone: 'thigh' + s, a: B['thigh' + s], b: B['shin' + s], r: 0.045, side: s, leg: true },
      { bone: 'shin' + s, a: B['shin' + s], b: B['foot' + s], r: 0.032, side: s, leg: true },
      { bone: 'foot' + s, a: B['foot' + s], b: E['toe' + s], r: 0.025, side: s, leg: true },
    );
  }
  return S;
}

/**
 * The skin weights of vertices (pos: xyz in the bones' frame: turned by its yaw, scaled, its feet on y = 0) for a
 * person's rig: → { index: Uint16Array (4 a vertex, HUMAN_BONES' order), weight: Float32Array (4 a vertex, summing to 1) }.
 */
export function humanWeights(pos, rig) {
  const B = rig.bones;
  const H = rig.height ?? 1.75;
  const BI = Object.fromEntries(HUMAN_BONES.map((b, k) => [b, k]));
  const segs = humanSegments(rig).map((s) => ({ ...s, r: s.r * H }));
  const cx = B.hips[0];
  const legTop = Math.max(B.thighL[1], B.thighR[1]) + 0.04 * H;
  const n = pos.length / 3;
  const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
  const soft = (0.015 * H) ** 2;
  const p = [0, 0, 0];
  const best = [];
  for (let k = 0; k < n; k++) {
    p[0] = pos[k * 3];
    p[1] = pos[k * 3 + 1];
    p[2] = pos[k * 3 + 2];
    const side = p[0] >= cx ? 'L' : 'R';
    best.length = 0;
    for (const s of segs) {
      if (s.side && s.side !== side) continue;
      if (s.leg && p[1] > legTop) continue;
      // (an arm's: not under its hips, its hand hanging by the thigh is the hand's, the thigh the thigh's)
      const d = Math.max(0, segD(p, s.a, s.b) - s.r);
      best.push([s.bone, d]);
    }
    best.sort((a, b) => a[1] - b[1]);
    const w = {};
    for (const [bone, d] of best.slice(0, 3)) w[bone] = (w[bone] ?? 0) + 1 / (d * d + soft) ** 2;
    const list = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = list.reduce((s, [, v]) => s + v, 0) || 1;
    list.forEach(([bone, v], j) => {
      index[k * 4 + j] = BI[bone];
      weight[k * 4 + j] = v / sum;
    });
  }
  return { index, weight };
}

/** How much of it goes with each part (a check): { head, trunk, arms, legs } shares of its vertices. */
export function humanSummary(w) {
  const n = w.index.length / 4;
  const part = (b) => (/^(head|neck)$/.test(b) ? 'head' : /^(hips|spine|chest|root)$/.test(b) ? 'trunk' : /Arm|^hand/.test(b) ? 'arms' : 'legs');
  const out = { head: 0, trunk: 0, arms: 0, legs: 0 };
  for (let k = 0; k < n; k++) out[part(HUMAN_BONES[w.index[k * 4]])]++;
  for (const k of Object.keys(out)) out[k] = Math.round((out[k] / Math.max(1, n)) * 100) / 100;
  return out;
}

/** A person's rig in a line (the Objects' Motion, the Rig's lists). */
export function describeHuman(rig) {
  return `Rigged as a person (${rig.height.toFixed(2)} m; its joints ${rig.from === 'photo' ? 'from the photo it was made from' : 'from its shape'}): the Rig’s clips play on it`;
}

/* ------------------------------------------------------------------ playing the operator's clips on it */

/**
 * Each bone's turn from its own rest to the operator's (render/fittedPerson.js: its world turn is the operator's
 * times this): the bone's direction (to its child joint) taken onto the operator's. opRest: { name: [x, y, z] } (the
 * operator's REST). → { name: [x, y, z, w] } (quaternions).
 */
export function restTurns(rig, opRest) {
  const B = rig.bones;
  const to = { hips: 'spine', spine: 'chest', chest: 'neck', neck: 'head', upperArmR: 'foreArmR', foreArmR: 'handR', upperArmL: 'foreArmL', foreArmL: 'handL', thighR: 'shinR', shinR: 'footR', thighL: 'shinL', shinL: 'footL' };
  const out = {};
  for (const name of HUMAN_BONES) {
    let pair = null;
    if (to[name]) pair = [[B[name], B[to[name]]], [opRest[name], opRest[to[name]]]];
    else if (/^hand[LR]$/.test(name)) pair = [[B['foreArm' + name.slice(-1)], B[name]], [opRest['foreArm' + name.slice(-1)], opRest[name]]];
    out[name] = pair ? fromTo(sub(pair[0][1], pair[0][0]), sub(pair[1][1], pair[1][0])) : [0, 0, 0, 1];
  }
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** The least turn taking direction u onto v: a quaternion [x, y, z, w] (as THREE.Quaternion.setFromUnitVectors). */
export function fromTo(u, v) {
  const lu = Math.hypot(...u), lv = Math.hypot(...v);
  if (!(lu > 1e-9 && lv > 1e-9)) return [0, 0, 0, 1];
  const a = u.map((x) => x / lu), b = v.map((x) => x / lv);
  let r = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + 1;
  let q;
  if (r < 1e-6) {
    r = 0;
    q = Math.abs(a[0]) > Math.abs(a[2]) ? [-a[1], a[0], 0, r] : [0, -a[2], a[1], r];
  } else q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], r];
  const l = Math.hypot(...q);
  return q.map((x) => x / l);
}
