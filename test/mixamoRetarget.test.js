// FEAT-369 (WP-SOURCES3): a Mixamo skeleton's animation as a clip of our rig. A small synthetic skeleton with Mixamo's
// names (as three's FBXLoader leaves them: mixamorigHips; and as exported: mixamorig:Hips), its bones given rest turns of
// their own (as an FBX's are, unlike a BVH's), an AnimationClip of quaternion tracks: the left thigh swung 30° forward,
// the left shin 30° back, the right forearm bent forward. Its map (src/files/rules/skeletonMaps.json) finds the joints;
// the retarget gives our bones those directions; the clip is local-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { clipPose, solve, REST } from '../src/operator/rig.js';
import { MOCAP_BONES } from '../src/rig/videoMocap.js';
import { bareName, detectSkeleton, rolesByMap, motionFromSkeleton, retargetMotion } from '../src/rig/skeletonMotion.js';
import MAPS from '../src/files/rules/skeletonMaps.json' with { type: 'json' };

// the skeleton's joints in its rest pose (world, cm, Y up, facing +Z, his left +X), and parents
const P = {
  Hips: [0, 100, 0], Spine: [0, 110, 0], Spine1: [0, 120, 0], Spine2: [0, 130, 0], Neck: [0, 148, 0], Head: [0, 158, 0],
  LeftShoulder: [5, 142, 0], LeftArm: [17, 142, 0], LeftForeArm: [45, 142, 0], LeftHand: [72, 142, 0],
  RightShoulder: [-5, 142, 0], RightArm: [-17, 142, 0], RightForeArm: [-45, 142, 0], RightHand: [-72, 142, 0],
  LeftUpLeg: [9, 95, 0], LeftLeg: [9, 52, 0], LeftFoot: [9, 9, 0], LeftToeBase: [9, 1, 12],
  RightUpLeg: [-9, 95, 0], RightLeg: [-9, 52, 0], RightFoot: [-9, 9, 0], RightToeBase: [-9, 1, 12],
};
const PAR = {
  Hips: null, Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck',
  LeftShoulder: 'Spine2', LeftArm: 'LeftShoulder', LeftForeArm: 'LeftArm', LeftHand: 'LeftForeArm',
  RightShoulder: 'Spine2', RightArm: 'RightShoulder', RightForeArm: 'RightArm', RightHand: 'RightForeArm',
  LeftUpLeg: 'Hips', LeftLeg: 'LeftUpLeg', LeftFoot: 'LeftLeg', LeftToeBase: 'LeftFoot',
  RightUpLeg: 'Hips', RightLeg: 'RightUpLeg', RightFoot: 'RightLeg', RightToeBase: 'RightFoot',
};

/** The skeleton: each bone a rest turn of its own (a seeded one), its local offset in its parent's turned frame. */
function skeleton(prefix = 'mixamorig') {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const W = {}, B = {}, bones = [];
  for (const n of Object.keys(P)) {
    const b = new THREE.Bone();
    b.name = prefix + n;
    const p = PAR[n];
    const qL = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 0.8, rnd() * 0.8, rnd() * 0.8));
    W[n] = (p ? W[p].clone() : new THREE.Quaternion()).multiply(qL);
    b.quaternion.copy(qL);
    const off = new THREE.Vector3(...P[n]).sub(p ? new THREE.Vector3(...P[p]) : new THREE.Vector3());
    if (p) off.applyQuaternion(W[p].clone().invert());
    b.position.copy(off);
    if (p) B[p].add(b);
    B[n] = b;
    bones.push(b);
  }
  return { bones, W };
}

/** A track turning a bone by R (world) at frame 1 of 3 (0, 0.1, 0.2 s), its parents still: local' = W_p⁻¹ R W_p qL. */
function clipOf(sk, prefix, turns) {
  const tracks = [];
  for (const [n, R] of Object.entries(turns)) {
    const b = sk.bones.find((x) => x.name === prefix + n);
    const Wp = PAR[n] ? sk.W[PAR[n]] : new THREE.Quaternion();
    const q1 = Wp.clone().invert().multiply(R).multiply(Wp).multiply(b.quaternion);
    tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, [0, 0.1, 0.2], [...b.quaternion.toArray(), ...q1.toArray(), ...b.quaternion.toArray()]));
  }
  tracks.push(new THREE.VectorKeyframeTrack(`${prefix}Hips.position`, [0, 0.2], [0, 100, 0, 0, 100, 50]));
  return new THREE.AnimationClip('mixamo.com', 0.2, tracks);
}

test('Mixamo\'s names: the prefix as exported and as FBXLoader leaves it; the skeleton told; its map finds every joint', () => {
  assert.equal(bareName('mixamorig:LeftArm', 'mixamo'), 'LeftArm');
  assert.equal(bareName('mixamorig1:LeftArm', 'mixamo'), 'LeftArm');
  assert.equal(bareName('mixamorigLeftArm', 'mixamo'), 'LeftArm');
  assert.equal(detectSkeleton(Object.keys(P).map((n) => 'mixamorig:' + n)), 'mixamo');
  assert.equal(detectSkeleton(Object.keys(P)), null, 'Mixamo\'s names without its prefix: not taken as Mixamo (its licence)');
  assert.equal(detectSkeleton(['mixamorig:Hips', 'mixamorig:Head']), null, 'too few of its names');
  const joints = Object.keys(P).map((n) => ({ name: 'mixamorig:' + n }));
  const { map, missing } = rolesByMap(joints, 'mixamo');
  assert.deepEqual(missing, []);
  assert.equal(joints[map.hips].name, 'mixamorig:Hips');
  assert.equal(joints[map.shoulderL].name, 'mixamorig:LeftArm', 'the upper arm starts at the shoulder (not LeftShoulder, the collarbone)');
  assert.equal(joints[map.kneeR].name, 'mixamorig:RightLeg');
  assert.equal(joints[map.toeL].name, 'mixamorig:LeftToeBase');
  assert.equal(MAPS.skeletons.mixamo.bones.Hips, 'hips');
  assert.equal(rolesByMap(joints, 'nope'), null);
});

const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR', upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', thighL: 'hips', shinL: 'thighL', footL: 'shinL' };
const eul = (k) => new THREE.Quaternion().setFromEuler(new THREE.Euler(k[1], k[2], k[3], 'XYZ'));

test('a Mixamo animation retargeted onto our rig by its map: the limbs as the clip has them, its own rest turns notwithstanding; local-only', () => {
  const prefix = 'mixamorig';
  const sk = skeleton(prefix);
  const ax = (x, y, z, deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z), THREE.MathUtils.degToRad(deg));
  // (his left thigh swung 30° forward: -30° about +X turns down (-Y) towards +Z; the right forearm 90° about up: out (-X) to forward (+Z))
  const clip = clipOf(sk, prefix, { LeftUpLeg: ax(1, 0, 0, -30), RightForeArm: ax(0, 1, 0, 90) });
  const m = motionFromSkeleton(sk.bones, clip);
  assert.equal(m.skeleton, 'mixamo');
  assert.equal(m.frames.length, 7, '0.2 s at 30 a second');
  assert.equal(m.joints[0].channels.length, 6);
  assert.equal(m.joints[1].parent, 0);
  // the bind row gives the rest pose back (positions: the offsets alone)
  assert.ok(m.bind.slice(0, 3).every((v) => Math.abs(v) < 1e-9));
  const s = solve(clipPose('_rest', 0));
  const restLocal = Object.fromEntries(MOCAP_BONES.map((n) => [n, s[n].clone()]));
  const r = retargetMotion(m, { rest: REST, restLocal });
  assert.equal(r.skeleton, 'mixamo');
  assert.equal(r.licence, 'Mixamo');
  assert.equal(r.localOnly, true);
  // our skeleton posed by the keys at the middle frame (0.1 s)
  const k = r.bones.thighL.keys.findIndex((x) => Math.abs(x[0] - 0.5) < 0.05);
  assert.ok(k >= 0, 'a key at the middle');
  const G = {}, X = {};
  for (const n of MOCAP_BONES) {
    const p = PARENT[n];
    G[n] = (p ? G[p].clone() : new THREE.Quaternion()).multiply(restLocal[n].clone().multiply(eul(r.bones[n].keys[k])));
    X[n] = p ? X[p].clone().add(REST[n].clone().sub(REST[p]).applyQuaternion(G[p])) : REST.hips.clone();
  }
  const dir = (a, c) => X[c].clone().sub(X[a]).normalize();
  const near = (v, w, msg) => assert.ok(v.dot(new THREE.Vector3(...w).normalize()) > 0.99, `${msg}: ${v.toArray().map((x) => x.toFixed(2))}`);
  near(dir('thighL', 'shinL'), [0, -Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)], 'the left thigh 30° forward');
  near(dir('shinL', 'footL'), [0, -Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)], 'the left shin with it (its knee straight)');
  near(dir('thighR', 'shinR'), [0, -1, 0], 'the right leg straight down');
  near(dir('foreArmR', 'handR'), [0, 0, 1], 'the right forearm forward (the elbow bent)');
  near(dir('upperArmL', 'foreArmL'), [1, 0, 0], 'the left arm out to his left (a T-pose)');
  assert.ok(r.root.every((x) => x[1] === 0 && x[3] === 0), 'in place');
  const t = retargetMotion(m, { rest: REST, restLocal, travel: true });
  assert.ok(t.root[t.root.length - 1][3] > 0.2, 'with its travel: the hips on ahead');
});

test('the same clip as exported (mixamorig:) and without an animation: refused with why', () => {
  const sk = skeleton('mixamorig:');
  const m = motionFromSkeleton(sk.bones, clipOf(sk, 'mixamorig:', { LeftUpLeg: new THREE.Quaternion() }));
  assert.equal(m.skeleton, 'mixamo');
  assert.throws(() => motionFromSkeleton(sk.bones, null), /no animation/);
  assert.throws(() => motionFromSkeleton([], new THREE.AnimationClip('x', 1, [])), /no skeleton/);
  // a skeleton of other names: read by name (bvhNames.json), not local-only by itself
  const other = skeleton('');
  const r = retargetMotion(motionFromSkeleton(other.bones, clipOf(other, '', { LeftUpLeg: new THREE.Quaternion() })), { rest: REST, restLocal: Object.fromEntries(MOCAP_BONES.map((n) => [n, solve(clipPose('_rest', 0))[n].clone()])) });
  assert.equal(r.skeleton, null);
  assert.equal(r.localOnly, false);
});
