import * as THREE from 'three';
import { riderPoints, bikeToWorld, bikeFrame, MOUNT_T } from '../sim/bikeDynamics.js';

/**
 * A man on a motorcycle or a bicycle put on it (the figures render/enemies.js and render/cars.js
 * draw): his hip joints on the saddle, his hands on the grips where the bars have turned, the balls
 * of his feet on the pegs or on the pedals where the crank has turned them, his left foot on the
 * ground when it is stopped (sim/bikeDynamics.js riderPoints: the bike's own geometry, as
 * rig/motorcycleMesh.js draws it). The clip (operator/rig.js bikeClipPose) gives the rest of him;
 * this pose over it (OperatorFigure.setIKPose: applyIKPose) holds whatever his body's proportions
 * (sim/body.js), however the bike leans, pitches in a wheelie or flies.
 *
 * A target that jumps (the clip changes: the foot down to the ground and back up to its peg, the
 * landing of a vault) is eased there in the bike's frame (RIDE_EASE), not snapped; one that moves
 * with the bike (a pedal going round) is followed exactly.
 *
 *   riderIK(fig, c, s, A, dt) → the IK pose (world points in the figure's parent's frame) or null
 *   dismountPose(c, e, k)     → { p, q, phase }: getting off, k 0..1 (render/enemies.js)
 */
export const RIDE_EASE = 12; // 1/s

const KEYS = [['seat', null], ['hands', 'L'], ['hands', 'R'], ['feet', 'L'], ['feet', 'R']];
const pick = (T, [a, s]) => (s ? T[a]?.[s] : T[a]) ?? null;

export function riderIK(fig, c, s, A, dt = 1 / 30) {
  const T = riderPoints(c, s, A);
  if (!T) {
    fig.rideEase = null;
    return null;
  }
  // (the eased offsets, in the bike's frame: set when the clip changes, decaying to nothing)
  let E = fig.rideEase;
  if (!E || E.c !== c) E = fig.rideEase = { c, anim: A.anim, last: {}, off: {} };
  if (E.anim !== A.anim) {
    for (const k of KEYS) {
      // (not the hands: they are on the grips in every clip, which move only as the bars turn; eased from
      // where they were, they came off the grips by up to 17 cm for a fifth of a second at each change)
      if (k[0] === 'hands') continue;
      const id = k.join(''), p = pick(T, k), was = E.last[id];
      if (p && was) E.off[id] = [was[0] - p[0], was[1] - p[1], was[2] - p[2]];
    }
    E.anim = A.anim;
  }
  const decay = Math.exp(-RIDE_EASE * Math.max(0, dt));
  const parent = fig.group?.parent ?? null;
  const toWorld = (l) => {
    const w = bikeToWorld(c, l);
    const v = new THREE.Vector3(w[0], w[1], w[2]);
    return parent ? parent.localToWorld(v) : v;
  };
  // (reach: his back bent down to the bars when they are further than his arms: operator/rig.js reachFor)
  const out = { seat: null, hands: { L: null, R: null }, feet: { L: null, R: null }, knee: {}, w: T.w, reach: true };
  for (const k of KEYS) {
    const id = k.join(''), p = pick(T, k);
    if (!p) {
      delete E.last[id];
      delete E.off[id];
      continue;
    }
    const o = E.off[id];
    const q = o ? [p[0] + o[0], p[1] + o[1], p[2] + o[2]] : p;
    if (o) {
      for (let i = 0; i < 3; i++) o[i] *= decay;
      if (Math.abs(o[0]) + Math.abs(o[1]) + Math.abs(o[2]) < 1e-3) delete E.off[id];
    }
    E.last[id] = q;
    if (k[1]) out[k[0]][k[1]] = toWorld(q);
    else out[k[0]] = toWorld(q);
  }
  // (the knees' way: a direction in the bike's frame, turned with it)
  const F = bikeFrame(c);
  for (const sd of ['L', 'R']) {
    const d = T.knee[sd];
    const v = new THREE.Vector3(F.f[0] * d[0] + F.u[0] * d[1] + F.r[0] * d[2], F.f[1] * d[0] + F.u[1] * d[1] + F.r[1] * d[2], F.f[2] * d[0] + F.u[2] * d[1] + F.r[2] * d[2]);
    out.knee[sd] = parent ? v.transformDirection(parent.matrixWorld) : v.normalize();
  }
  return out;
}

/** s: getting off (the mount played back: the right leg back over, down beside it on its left). */
export const DISMOUNT_T = 0.8 * MOUNT_T;
/** (the mount clip's first pose: his hips this far from its root, beside the bike: operator/rig.js bikeClipPose) */
const SIDE_HIPS = [0.45, -0.41, 0.02];
const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _Y = new THREE.Vector3(0, 1, 0);
/**
 * Getting off (k 0..1 of DISMOUNT_T), a man e who was on bike c and is now where the sim put him
 * (e.p, beside it): the mount clip back from the saddle (phase 0.7) to beside it (0), the figure's
 * root from the saddle's (tilted with the bike) to where that pose has his hips over e.p (upright,
 * along the bike). { p: [x, y, z], q: THREE.Quaternion, phase }.
 */
export function dismountPose(c, e, k, s = c.seats?.find((q) => q.drive) ?? c.seats?.[0]) {
  const u = k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const a = bikeToWorld(c, [s.at[0], s.at[1] - 0.45, s.at[2]]);
  const F = bikeFrame(c);
  _m.makeBasis(new THREE.Vector3(...F.f), new THREE.Vector3(...F.u), new THREE.Vector3(...F.r));
  _q0.setFromRotationMatrix(_m).multiply(new THREE.Quaternion().setFromAxisAngle(_Y, Math.PI / 2));
  const yaw = (c.yaw ?? 0) + Math.PI / 2;
  _q1.setFromAxisAngle(_Y, yaw);
  const off = new THREE.Vector3(...SIDE_HIPS).applyQuaternion(_q1);
  const b = [e.p[0] - off.x, e.p[1] - off.y, e.p[2] - off.z];
  return { p: a.map((v, i) => v + (b[i] - v) * u), q: _q0.clone().slerp(_q1, u), phase: 0.7 * (1 - k) };
}
