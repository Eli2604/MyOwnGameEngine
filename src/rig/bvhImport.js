import * as THREE from 'three';
import NAMES from '../files/rules/bvhNames.json' with { type: 'json' };
import { retarget, LM } from './videoMocap.js';

/**
 * A BVH file's motion as a clip of our rig (FEAT-340, AAA A10; the Rig's + New clip › From a BVH file). For clips the
 * user brings: no data pack is shipped (decision D9).
 *
 *   const bvh = parseBVH(text)                                   // its joints and frames
 *   const r = retargetBVH(bvh, { rest: REST, restLocal })       // → { length, bones, root, map, … } (ai/customAnims.js keys)
 *
 * The retargeting is the video capture's (rig/videoMocap.js retarget, FEAT-3), shared: the BVH's joints are posed
 * (forward kinematics, its channels in their order, degrees) and their points become the landmarks MediaPipe would
 * have given (the shoulders, elbows, wrists, hips, knees, ankles, heels and toes; the nose and ears from the head's
 * turn), from which retarget takes each bone's direction and twist onto ours. So the BVH's own rest pose (a T-pose,
 * an A-pose, its bones' own axes) does not matter: only where its joints are. The rest-pose correction is in its axes
 * and size: up from its hips to its head and its left from its right hip to its left in its bind pose (a Z-up or a
 * -Z-facing file comes out standing and facing our way), its size from its legs against ours. The joints are found
 * by name (src/files/rules/bvhNames.json: Mixamo's, CMU's, Blender's and the common ones).
 *
 * The clip is in place (no travel) unless o.travel: then the hips' travel over the ground goes into its root keys
 * (figure space, scaled to our size; turned as the clip is turned to face ahead).
 *
 * A skeleton from another file (rig/skeletonMotion.js, FEAT-369: a Mixamo FBX) comes as the same { joints, frames,
 * frameTime } with bvh.bind, its bind pose's row (its bones' rest turns: a BVH's is all zeros), and o.jointMap, its joints
 * for our roles by its skeleton's map (src/files/rules/skeletonMaps.json) instead of by name. Points fixed to a joint
 * (the ears, the toes' fallback) turn with it as it turns from its bind pose.
 */

/** The text of a .bvh → { joints: [{ name, parent, offset, channels, at, end }], frames: [[…]], frameTime }. */
export function parseBVH(text) {
  const tok = String(text).split(/\s+/).filter(Boolean);
  let i = 0;
  const next = () => tok[i++];
  const want = (w) => {
    const t = next();
    if (t?.toUpperCase() !== w.toUpperCase()) throw new Error(`BVH: "${w}" expected, "${t}" found (word ${i})`);
  };
  want('HIERARCHY');
  const joints = [];
  let ch = 0;
  const num = () => {
    const v = parseFloat(next());
    if (!Number.isFinite(v)) throw new Error(`BVH: a number expected (word ${i})`);
    return v;
  };
  function joint(parent) {
    const name = next();
    want('{');
    const J = { name, parent, offset: [0, 0, 0], channels: [], at: ch, end: null };
    joints.push(J);
    const me = joints.length - 1;
    for (;;) {
      const t = next();
      if (t === undefined) throw new Error('BVH: the hierarchy ends early');
      const T = t.toUpperCase();
      if (T === 'OFFSET') J.offset = [num(), num(), num()];
      else if (T === 'CHANNELS') {
        const n = parseInt(next(), 10);
        for (let k = 0; k < n; k++) J.channels.push(next());
        J.at = ch;
        ch += n;
      } else if (T === 'JOINT') joint(me);
      else if (T === 'END') {
        next(); // (Site)
        want('{');
        want('OFFSET');
        J.end = [num(), num(), num()];
        want('}');
      } else if (T === '}') break;
      else throw new Error(`BVH: "${t}" not understood in joint ${name}`);
    }
  }
  const r = next();
  if (r?.toUpperCase() !== 'ROOT') throw new Error('BVH: ROOT expected');
  joint(-1);
  want('MOTION');
  want('Frames:');
  const n = parseInt(next(), 10);
  want('Frame');
  want('Time:');
  const frameTime = num();
  const frames = [];
  for (let f = 0; f < n; f++) {
    const row = new Array(ch);
    for (let k = 0; k < ch; k++) row[k] = num();
    frames.push(row);
  }
  if (!(n > 0)) throw new Error('BVH: no frames');
  return { joints, frames, frameTime: frameTime > 0 ? frameTime : 1 / 30 };
}

const AX = { X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1) };
const _q = new THREE.Quaternion();
/**
 * One frame posed (row: its channel values; null: the bind pose): each joint's world position and turn, and its end
 * site's position. → { P: [Vector3], Q: [Quaternion], E: [Vector3 | null] }
 */
export function poseBVH(bvh, row = null) {
  const P = [], Q = [], E = [];
  bvh.joints.forEach((J, j) => {
    const lp = new THREE.Vector3(...J.offset), lq = new THREE.Quaternion();
    if (row)
      J.channels.forEach((c, k) => {
        const v = row[J.at + k], a = c[0].toUpperCase();
        if (/position$/i.test(c)) lp.setComponent('XYZ'.indexOf(a), J.offset['XYZ'.indexOf(a)] + v);
        else lq.multiply(_q.setFromAxisAngle(AX[a], THREE.MathUtils.degToRad(v)));
      });
    const pp = J.parent >= 0 ? P[J.parent] : new THREE.Vector3(), pq = J.parent >= 0 ? Q[J.parent] : new THREE.Quaternion();
    P[j] = lp.applyQuaternion(pq).add(pp);
    Q[j] = pq.clone().multiply(lq);
    E[j] = J.end ? new THREE.Vector3(...J.end).applyQuaternion(Q[j]).add(P[j]) : null;
  });
  return { P, Q, E };
}

const norm = (s) => String(s).toLowerCase().replace(/^.*:/, '').replace(/[\s_.\-]/g, '');
/** The BVH's joints for our roles (rules: src/files/rules/bvhNames.json): { role: joint index }; missing: the roles not found. */
export function mapJoints(bvh, names = NAMES) {
  const map = {}, missing = [];
  const by = bvh.joints.map((J) => norm(J.name));
  for (const [role, list] of Object.entries(names.roles)) {
    const want = list.map(norm);
    const j = by.findIndex((n) => want.includes(n));
    if (j >= 0) map[role] = j;
    else if (!/^(toe|neck)/.test(role)) missing.push(role);
  }
  return { map, missing };
}

/**
 * The BVH's motion retargeted onto our rig. o: { rest (rig.js REST), restLocal (the '_rest' clip's local turns),
 * travel (false: in place), keysPerSecond (its frame rate, at most 30), names (the role names) }.
 * → { length, bones, root, frames, seen, map, scale, travel } (ai/customAnims.js keys over the rest pose).
 */
export function retargetBVH(bvh, o = {}) {
  const { rest, restLocal = {}, travel = false, names = NAMES } = o;
  const { map, missing } = o.jointMap ? { map: o.jointMap, missing: [] } : mapJoints(bvh, names);
  if (missing.length) throw new Error(`BVH: no joint for ${missing.join(', ')} (src/files/rules/bvhNames.json names them)`);
  // its axes and size from its bind pose: up from the hips to the head, left from the right hip to the left
  const B = poseBVH(bvh, bvh.bind ?? null);
  const up = B.P[map.head].clone().sub(B.P[map.hips]).normalize();
  const left = B.P[map.hipL].clone().sub(B.P[map.hipR]);
  left.addScaledVector(up, -left.dot(up)).normalize();
  const fwd = new THREE.Vector3().crossVectors(left, up).normalize();
  const leg = (s) => B.P[map['hip' + s]].distanceTo(B.P[map['knee' + s]]) + B.P[map['knee' + s]].distanceTo(B.P[map['ankle' + s]]);
  const V = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(a[0], a[1], a[2]));
  const ourLeg = V(rest.thighL).distanceTo(V(rest.shinL)) + V(rest.shinL).distanceTo(V(rest.footL));
  const scale = ourLeg / Math.max(1e-6, (leg('L') + leg('R')) / 2);
  /** A BVH point into ours (metres, our axes). */
  const ours = (p) => new THREE.Vector3(p.dot(left), p.dot(up), p.dot(fwd)).multiplyScalar(scale);
  /** A point fixed to joint j (ours: x his left, y up, z ahead, m), as the frame has the joint. */
  const on = (F, j, x, y, z) => F.P[j].clone().add(left.clone().multiplyScalar(x).addScaledVector(up, y).addScaledVector(fwd, z).multiplyScalar(1 / scale).applyQuaternion(F.Q[j].clone().multiply(B.Q[j].clone().invert())));
  // (the hands' and feet's directions in the bind pose: a wrist's from its elbow; a toe from its ankle, the heel under the ankle at the toe's height)
  const toeOf = (F, s) => (map['toe' + s] !== undefined ? F.P[map['toe' + s]] : F.E[map['ankle' + s]] ?? on(F, map['ankle' + s], 0, -0.06, 0.15));
  const bindDir = {}, heelDrop = {};
  for (const s of ['L', 'R']) {
    const d = B.P[map['wrist' + s]].clone().sub(B.P[map['elbow' + s]]).normalize();
    bindDir[s] = [d.dot(left), d.dot(up), d.dot(fwd)];
    heelDrop[s] = toeOf(B, s).clone().sub(B.P[map['ankle' + s]]).dot(up) * scale;
  }
  const frames = [], hips = [];
  bvh.frames.forEach((row, f) => {
    const F = poseBVH(bvh, row);
    const P = Array.from({ length: 33 }, () => new THREE.Vector3());
    for (const s of ['L', 'R']) {
      P[LM['shoulder' + s]] = ours(F.P[map['shoulder' + s]]);
      P[LM['elbow' + s]] = ours(F.P[map['elbow' + s]]);
      P[LM['wrist' + s]] = ours(F.P[map['wrist' + s]]);
      const [dx, dy, dz] = bindDir[s];
      P[LM['index' + s]] = P[LM['pinky' + s]] = ours(on(F, map['wrist' + s], dx * 0.08, dy * 0.08, dz * 0.08));
      P[LM['hip' + s]] = ours(F.P[map['hip' + s]]);
      P[LM['knee' + s]] = ours(F.P[map['knee' + s]]);
      P[LM['ankle' + s]] = ours(F.P[map['ankle' + s]]);
      P[LM['heel' + s]] = ours(on(F, map['ankle' + s], 0, heelDrop[s], 0));
      P[LM['toe' + s]] = ours(toeOf(F, s));
    }
    const h = map.head;
    P[LM.earL] = ours(on(F, h, 0.075, 0.08, 0));
    P[LM.earR] = ours(on(F, h, -0.075, 0.08, 0));
    P[LM.nose] = ours(on(F, h, 0, 0.053, 0.1));
    const o0 = P[LM.hipL].clone().add(P[LM.hipR]).multiplyScalar(0.5);
    hips.push(o0);
    // (as MediaPipe gives them: its axes, the hips' midpoint the origin; rig/videoMocap.js toOurs turns them back)
    frames.push({ t: f * bvh.frameTime, world: P.map((p) => ({ x: p.x - o0.x, y: -(p.y - o0.y), z: -(p.z - o0.z), visibility: 1 })) });
  });
  const kps = Math.min(30, Math.max(1, Math.round(1 / bvh.frameTime)));
  const r = retarget(frames, { rest, restLocal, keysPerSecond: o.keysPerSecond ?? kps, sigma: 0, faceForward: true, restHipsY: V(rest.hips).y });
  if (!r) throw new Error('BVH: too few frames');
  if (travel) {
    // (the hips' travel over the ground, turned as retarget turned the clip to face ahead)
    let sx = 0, sz = 0;
    for (const f of frames) {
      const a = f.world[LM.hipL], b = f.world[LM.hipR];
      sx += -(-(a.z - b.z));
      sz += a.x - b.x;
    }
    const yaw = Math.atan2(sx, sz), c = Math.cos(-yaw), sn = Math.sin(-yaw);
    const T = (u) => {
      const x = u * (hips.length - 1), i = Math.min(hips.length - 2, Math.floor(x)), w = x - i;
      const p = hips[Math.max(0, i)].clone().lerp(hips[Math.min(hips.length - 1, i + 1)], hips.length > 1 ? w : 0).sub(hips[0]);
      return [p.x * c + p.z * sn, -p.x * sn + p.z * c];
    };
    for (const k of r.root) {
      const [x, z] = T(k[0]);
      k[1] = x;
      k[3] = z;
    }
  }
  return { ...r, map, scale, travel: !!travel };
}
