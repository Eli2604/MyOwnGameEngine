/**
 * A person's joints within the human range (FEAT-267): the limits read from the human rig file, one source with the
 * ragdoll (public/examples/rigs/human.rig.json): the knees and elbows its hinges (`ragdoll.parts.shinL.joint`: an axis
 * and the lower / upper angle from the rest pose), the hips and shoulders its ball joints (a swing cone about an axis
 * and a twist), and what the ragdoll has no part for, the ankles and wrists, the rig's tuning (`joint.*`, degrees).
 *
 * The figure's bones have no turn in the rest pose (operator/rig.js BONES: each bone's quaternion is the identity
 * there), so a joint's angle is its child's turn in its parent's frame (inv(parent) · child, world quaternions),
 * split into a twist about the joint's axis and the swing off it.
 *
 *   jointLimits()                   { knee: { L, R }, elbow, hip, shoulder (each { axis, lower, upper } or { axis, cone,
 *                                   twist }), ankle: { flex: [dorsi, plantar], roll }, wrist: { swing, twist } } (radians)
 *   jointAngle(pq, cq, axis)        { twist (signed, rad), swing (rad) } of the child's turn (world quaternions) in its parent's
 *   hingeIK(B, s, kind, T, pole, o) a leg or an arm onto T (world) as a hinge bends: the knee or the elbow towards the pole,
 *                                   the bend about the joint's own axis (no sideways bend, no turn of the shin about
 *                                   itself), within its range; the hip's or the shoulder's twist kept within its own by
 *                                   swinging the knee round the line to the target (the hip turned the other way)
 *                                   (no turn of the knee keeps it: the thigh turned back within it, clampBall, the foot
 *                                   short of T; the turn that leaves it nearest, WP-CLIMB2)
 *   clampBall(pq, cq, ball)         a child's turn (world) brought within a ball joint's swing and twist: { q, over }
 *   limitEnd(B, s, kind)            the foot (or the hand) turned back within the ankle's (the wrist's) range
 *   jointReport(B)                  every joint's angle against its range: { name: { value, over } } (degrees)
 *
 * Pure three.js on bones; no DOM.
 */
import * as THREE from 'three';
import { rigOf } from '../rig/rigFiles.js';
import { tuningOf } from '../rig/rigTuning.js';

const D2R = Math.PI / 180;
let LIM = null;
/** The human's joint limits (cached; from the rig file). */
export function jointLimits() {
  if (LIM) return LIM;
  const rig = rigOf('human');
  const P = rig?.ragdoll?.parts ?? {};
  const J = (n) => P[n]?.joint ?? null;
  const T = tuningOf(rig, {}, { group: 'joint' });
  const deg = (v, d) => (v ?? d) * D2R;
  const hinge = (j) => j && { axis: new THREE.Vector3(...j.axis).normalize(), lower: j.lower, upper: j.upper };
  // (a ball joint: its axis the ragdoll's; its swing and twist the ragdoll's, or a person's range where the ragdoll's is
  // narrower than his (joint.hip, joint.shoulder: [swing, twist] in degrees; a ragdoll's cone is round, a hip's is not)
  const ball = (j, w) => j && { axis: new THREE.Vector3(...j.axis).normalize(), cone: Math.max(j.cone, deg(w?.[0], 0)), twist: Math.max(j.twist, deg(w?.[1], 0)), ragdoll: { cone: j.cone, twist: j.twist } };
  LIM = {
    knee: { L: hinge(J('shinL')), R: hinge(J('shinR')) },
    elbow: { L: hinge(J('foreArmL')), R: hinge(J('foreArmR')) },
    hip: { L: ball(J('thighL'), T.hip), R: ball(J('thighR'), T.hip) },
    shoulder: { L: ball(J('upperArmL'), T.shoulder), R: ball(J('upperArmR'), T.shoulder) },
    // (the ankle: flexion about the shin's left-right axis, + toes down (plantar), − toes up (dorsi); roll: inversion and eversion)
    ankle: { axis: new THREE.Vector3(1, 0, 0), flex: [deg(T.ankle?.[0], -20), deg(T.ankle?.[1], 45)], roll: deg(T.ankleRoll, 15) },
    // (the wrist: the hand's swing off the forearm's line, its turn about it)
    wrist: { swing: deg(T.wristSwing, 75), twist: deg(T.wristTwist, 80) },
    // (a knee or an elbow kept this far out of a wall: the limb's thickness, m)
    wallClear: T.wallClear ?? 0.07,
    // (a climber's hips moved at most this far (m) to land a foot his leg cannot reach within the hip's range: operator/rig.js landFeet)
    hipShift: T.hipShift ?? 0.15,
    // (a climber's shoulder drawn out at most this far (m) towards a hold his arm and grip fall short of: operator/rig.js gripOn)
    shoulderReach: T.shoulderReach ?? 0.09,
  };
  return LIM;
}
/** Forget the cached limits (a rig file edited). */
export const resetJointLimits = () => (LIM = null);

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _v = new THREE.Vector3();
/** A child's turn (world quaternion cq) in its parent's frame (pq) about an axis: { twist (signed), swing } (rad). */
export function jointAngle(pq, cq, axis, out = {}) {
  const d = _qa.copy(pq).invert().multiply(cq);
  if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
  const p = axis.x * d.x + axis.y * d.y + axis.z * d.z;
  const tw = _qb.set(axis.x * p, axis.y * p, axis.z * p, d.w);
  const n = Math.hypot(p, d.w);
  if (n < 1e-9) tw.set(0, 0, 0, 1);
  else tw.set(tw.x / n, tw.y / n, tw.z / n, tw.w / n);
  out.twist = 2 * Math.atan2(p / (n || 1), tw.w);
  if (out.twist > Math.PI) out.twist -= 2 * Math.PI;
  const sw = _qc.copy(tw).invert().premultiply(d);
  out.swing = 2 * Math.acos(Math.min(1, Math.abs(sw.w)));
  return out;
}

const wq = (b, q = new THREE.Quaternion()) => b.getWorldQuaternion(q);
const wp = (b, v = new THREE.Vector3()) => b.getWorldPosition(v);
/** A bone's local turn for a world one. */
function setWorld(b, q) {
  const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  b.quaternion.copy(pq.multiply(q));
  b.updateMatrixWorld(true);
}
/** The rotation taking the frame (x0, y0) to (x1, y1) (each two unit vectors, made square). */
function frameTurn(x0, y0, x1, y1) {
  const basis = (x, y) => {
    const X = x.clone().normalize();
    const Y = y.clone().addScaledVector(X, -y.dot(X)).normalize();
    return new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y));
  };
  const A = new THREE.Quaternion().setFromRotationMatrix(basis(x0, y0));
  const B = new THREE.Quaternion().setFromRotationMatrix(basis(x1, y1));
  return B.multiply(A.invert());
}

const NAMES = {
  leg: { up: 'thigh', lo: 'shin', end: 'foot', root: 'hips', hinge: 'knee', ball: 'hip' },
  arm: { up: 'upperArm', lo: 'foreArm', end: 'hand', root: 'chest', hinge: 'elbow', ball: 'shoulder' },
};
/** How many turns of the knee round the line to the target are tried (each way) when the hip's twist is out of range. */
const SWING_TRIES = 12;

/**
 * A leg (kind 'leg': thigh, shin, foot) or an arm ('arm') of side s ('L' | 'R') onto T (world), the knee or elbow
 * towards pole (a world direction): bent about its own hinge axis only, the bend within its range (too close: bent as
 * far as it goes, the end short of T; too far: straight towards it). The knee goes where the pole says unless the hip
 * (the shoulder) would turn further than it can: then the knee is swung round the line from the hip to the target
 * the least way that keeps it in range, and out of a wall (o.wall: { p, n, r }: a point of its face, its normal, the
 * limb's thickness). → { reach (m the end is short of T), bend (rad, the hinge's), twist (the root's) }.
 */
export function hingeIK(B, s, kind, T, pole, o = {}) {
  const N = NAMES[kind];
  const L = jointLimits();
  const H = L[N.hinge][s], Bl = L[N.ball][s];
  const up = B[N.up + s], lo = B[N.lo + s], end = B[N.end + s], root = B[N.root];
  if (!H) return null;
  // (the bones' own lengths and directions in the rest pose: their offsets)
  const dirU = lo.position.clone(), dirL = end.position.clone();
  const a = dirU.length(), b = dirL.length();
  dirU.normalize();
  dirL.normalize();
  const ax = H.axis;
  // (the rest pose's bend about the hinge axis: from the upper bone's line to the lower's)
  const phi0 = Math.atan2(dirU.clone().cross(dirL).dot(ax), dirU.dot(dirL));
  const S = wp(up);
  const sc = S.distanceTo(wp(lo)) / (a || 1); // (the figure's scale)
  const A = a * sc, Bb = b * sc;
  const dir = T.clone().sub(S);
  const d0 = dir.length();
  dir.normalize();
  const dmin = Math.sqrt(Math.max(0, A * A + Bb * Bb - 2 * A * Bb * Math.cos(Math.PI - (phi0 + H.upper))));
  const d = Math.max(dmin + 1e-4, Math.min(d0, A + Bb - 1e-4));
  const c = Math.max(-1, Math.min(1, (A * A + d * d - Bb * Bb) / (2 * A * d)));
  const sn = Math.sqrt(1 - c * c);
  // (the knee's way out from the line to the target: the pole's, else forward)
  let pp = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (pp.lengthSq() < 1e-8) pp = new THREE.Vector3(0, 0, 1).applyQuaternion(wq(root)).addScaledVector(dir, -dir.z);
  pp.normalize();
  const rootQ = wq(root);
  const place = (psi) => {
    const kd = pp.clone().applyAxisAngle(dir, psi);
    const K = S.clone().addScaledVector(dir, A * c).addScaledVector(kd, A * sn);
    const u = K.clone().sub(S).normalize();
    const E = S.clone().addScaledVector(dir, d);
    const l = E.clone().sub(K).normalize();
    // (the hinge's axis: square to the bend's plane, the way that bends it forward; straight: from the knee's way)
    let n = u.clone().cross(l);
    if (n.lengthSq() < 1e-8) n = u.clone().cross(kd).negate();
    n.normalize();
    const phi = Math.atan2(u.clone().cross(l).dot(n), u.dot(l));
    let th = Math.max(H.lower, Math.min(H.upper, phi - phi0));
    // (the hip's (the shoulder's) range: a thigh turned past it is turned back within it, the least way (FEAT-267,
    // WP-CLIMB2: in every frame, the foot short of its hold for it), and the knee bent to bring the foot nearest T)
    const B0 = Bl ? clampBall(rootQ, frameTurn(dirU, ax, u, n), Bl) : { q: frameTurn(dirU, ax, u, n), over: 0 };
    const qU = B0.q;
    let Kc = K;
    if (B0.over > 0) {
      Kc = S.clone().addScaledVector(dirU.clone().applyQuaternion(qU), A);
      const wv = T.clone().sub(Kc).applyQuaternion(qU.clone().invert());
      const pL = dirL.clone().addScaledVector(ax, -dirL.dot(ax)), wP = wv.addScaledVector(ax, -wv.dot(ax));
      if (wP.lengthSq() > 1e-10) th = Math.max(H.lower, Math.min(H.upper, Math.atan2(pL.clone().cross(wP).dot(ax), pL.dot(wP))));
    }
    // (where the end comes: how far short of T, past what the limb's length leaves anyway)
    const Ee = Kc.clone().addScaledVector(dirL.clone().applyAxisAngle(ax, th).applyQuaternion(qU), Bb);
    const miss = Ee.distanceTo(T);
    // (a wall: the knee or the elbow kept its limb's thickness out of it)
    const inWall = o.wall ? Math.max(0, (o.wall.r ?? L.wallClear) - Kc.clone().sub(o.wall.p).dot(o.wall.n)) : 0;
    // (and the end, held short of T by the hip, no deeper behind the face than T is: a heel hook's foot not in the wall)
    const endIn = o.wall && B0.over > 0 ? Math.max(0, Math.min(0, T.clone().sub(o.wall.p).dot(o.wall.n)) - Ee.clone().sub(o.wall.p).dot(o.wall.n)) : 0;
    return { psi, qU, th, tw: B0.over, inWall: inWall + endIn, cost: miss + 10 * (inWall + endIn) };
  };
  let best = place(0);
  if ((best.tw > 0 || best.inWall > 0) && o.turn !== false) {
    const step = Math.PI / SWING_TRIES;
    for (let k = 1; k <= SWING_TRIES; k++)
      for (const sg of [1, -1]) {
        const r = place(sg * k * step);
        if (r.cost < best.cost - 1e-6) best = r;
      }
    // (then finer about the best: halving the step)
    for (let h = step / 2; h > step / 16; h /= 2)
      for (const sg of [1, -1]) {
        const r = place(best.psi + sg * h);
        if (r.cost < best.cost - 1e-6) best = r;
      }
  }
  setWorld(up, best.qU);
  lo.quaternion.setFromAxisAngle(ax, best.th);
  lo.updateMatrixWorld(true);
  return { reach: wp(end).distanceTo(T), bend: phi0 + best.th, twist: best.tw };
}

/**
 * A child's turn (world quaternion cq) brought within a ball joint's range of its parent's (pq): its twist about the
 * joint's axis and its swing off it clamped (Bl: { axis, cone, twist }). → { q (world), over (rad it was past) }.
 */
export function clampBall(pq, cq, Bl) {
  const d = pq.clone().invert().multiply(cq);
  if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
  const ax = Bl.axis;
  const p = ax.x * d.x + ax.y * d.y + ax.z * d.z;
  const n = Math.hypot(p, d.w);
  const tw = n < 1e-9 ? new THREE.Quaternion() : new THREE.Quaternion(ax.x * p / n, ax.y * p / n, ax.z * p / n, d.w / n);
  let twist = 2 * Math.atan2(p / (n || 1), tw.w);
  if (twist > Math.PI) twist -= 2 * Math.PI;
  const sw = d.clone().multiply(tw.clone().invert());
  const swing = 2 * Math.acos(Math.min(1, Math.abs(sw.w)));
  const t2 = Math.max(-Bl.twist, Math.min(Bl.twist, twist)), s2 = Math.min(swing, Bl.cone);
  const over = Math.abs(twist - t2) + (swing - s2);
  if (over < 1e-9) return { q: cq, over: 0 };
  const swAxis = new THREE.Vector3(sw.x, sw.y, sw.z);
  const q = new THREE.Quaternion();
  if (swAxis.lengthSq() > 1e-12 && s2 > 0) q.setFromAxisAngle(swAxis.normalize().multiplyScalar(Math.sign(sw.w) || 1), s2);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(ax, t2));
  return { q: pq.clone().multiply(q), over };
}

/**
 * The foot (kind 'leg') or the hand ('arm') of side s turned back within the ankle's (the wrist's) range of its shin
 * (its forearm), the least turn back: the ankle's flexion clamped, its roll (and a twist about the shin) brought in;
 * the wrist's swing and its twist about the forearm.
 */
export function limitEnd(B, s, kind) {
  const L = jointLimits();
  const lo = B[(kind === 'leg' ? 'shin' : 'foreArm') + s], end = B[(kind === 'leg' ? 'foot' : 'hand') + s];
  const pq = wq(lo), cq = wq(end);
  const d = pq.clone().invert().multiply(cq);
  if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
  // (about which axis it flexes: the ankle the shin's left-right; the wrist: its swing off the forearm's line)
  const ax = kind === 'leg' ? L.ankle.axis : end.position.clone().normalize();
  const p = ax.x * d.x + ax.y * d.y + ax.z * d.z;
  const n = Math.hypot(p, d.w) || 1;
  const tw = new THREE.Quaternion(ax.x * p / n, ax.y * p / n, ax.z * p / n, d.w / n);
  let twist = 2 * Math.atan2(p / n, d.w / n);
  if (twist > Math.PI) twist -= 2 * Math.PI;
  const sw = tw.clone().invert().premultiply(d);
  let swing = 2 * Math.acos(Math.min(1, Math.abs(sw.w)));
  let t2, s2;
  if (kind === 'leg') {
    t2 = Math.max(L.ankle.flex[0], Math.min(L.ankle.flex[1], twist));
    s2 = Math.min(swing, L.ankle.roll);
  } else {
    // (the hand: its turn about the forearm's line, its swing off it)
    t2 = Math.max(-L.wrist.twist, Math.min(L.wrist.twist, twist));
    s2 = Math.min(swing, L.wrist.swing);
  }
  if (Math.abs(t2 - twist) < 1e-6 && Math.abs(s2 - swing) < 1e-6) return false;
  const swAxis = new THREE.Vector3(sw.x, sw.y, sw.z);
  const q = new THREE.Quaternion();
  if (swAxis.lengthSq() > 1e-12 && s2 > 0) q.setFromAxisAngle(swAxis.normalize().multiplyScalar(Math.sign(sw.w) || 1), s2);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(ax, t2));
  end.quaternion.copy(q);
  end.updateMatrixWorld(true);
  return true;
}

/**
 * Every joint's angle against its range (degrees): knees and elbows their flexion (from straight), and how far out of
 * range; hips and shoulders their swing and twist past the ragdoll's; ankles and wrists theirs. { name: { value, over } }.
 */
export function jointReport(B) {
  const L = jointLimits();
  const out = {};
  const r2d = (r) => r / D2R;
  const j = {};
  for (const s of ['L', 'R']) {
    for (const [k, up, lo, end] of [['knee', 'thigh', 'shin', 'foot'], ['elbow', 'upperArm', 'foreArm', 'hand']]) {
      const H = L[k][s];
      const dirU = B[lo + s].position.clone().normalize(), dirL = B[end + s].position.clone().normalize();
      const phi0 = Math.atan2(dirU.clone().cross(dirL).dot(H.axis), dirU.dot(dirL));
      jointAngle(wq(B[up + s]), wq(B[lo + s]), H.axis, j);
      out[k + s] = { value: r2d(phi0 + j.twist), over: r2d(Math.max(0, H.lower - j.twist, j.twist - H.upper)), side: r2d(j.swing) };
    }
    for (const [k, par, ch] of [['hip', 'hips', 'thigh'], ['shoulder', 'chest', 'upperArm']]) {
      const Bl = L[k][s];
      jointAngle(wq(B[par]), wq(B[ch + s]), Bl.axis, j);
      out[k + s] = { value: r2d(j.swing), over: r2d(Math.max(0, j.swing - Bl.cone)), twist: r2d(j.twist), twistOver: r2d(Math.max(0, Math.abs(j.twist) - Bl.twist)) };
    }
    jointAngle(wq(B['shin' + s]), wq(B['foot' + s]), L.ankle.axis, j);
    out['ankle' + s] = { value: r2d(j.twist), over: r2d(Math.max(0, L.ankle.flex[0] - j.twist, j.twist - L.ankle.flex[1])), roll: r2d(j.swing), rollOver: r2d(Math.max(0, j.swing - L.ankle.roll)) };
    jointAngle(wq(B['foreArm' + s]), wq(B['hand' + s]), B['hand' + s].position.clone().normalize(), j);
    out['wrist' + s] = { value: r2d(j.swing), over: r2d(Math.max(0, j.swing - L.wrist.swing)), twist: r2d(j.twist), twistOver: r2d(Math.max(0, Math.abs(j.twist) - L.wrist.twist)) };
  }
  return out;
}
