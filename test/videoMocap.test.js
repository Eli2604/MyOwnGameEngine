import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { REST } from '../src/operator/rig.js';
import { retarget, frameTurn, LM, MOCAP_BONES, bindFrames, worldTurns, keysOf } from '../src/rig/videoMocap.js';

const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR', upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', thighL: 'hips', shinL: 'thighL', footL: 'shinL' };
const q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));

/** Forward kinematics of our skeleton: local turns (bind-relative) → each joint's position and world turn. */
function fk(L, yaw = 0) {
  const G = {}, X = {};
  const top = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  for (const b of MOCAP_BONES) {
    const p = PARENT[b];
    G[b] = (p ? G[p].clone() : top.clone()).multiply(L[b] ?? new THREE.Quaternion());
    X[b] = p ? X[p].clone().add(REST[b].clone().sub(REST[p]).applyQuaternion(G[p])) : REST.hips.clone().applyQuaternion(top);
  }
  return { G, X };
}
/** MediaPipe's 33 world landmarks (its axes, the hips' midpoint the origin) of a posed skeleton. */
function landmarks({ G, X }) {
  const P = Array.from({ length: 33 }, () => new THREE.Vector3());
  const set = (i, v) => P[i].copy(v);
  for (const s of ['L', 'R']) {
    set(LM['shoulder' + s], X['upperArm' + s]);
    set(LM['elbow' + s], X['foreArm' + s]);
    set(LM['wrist' + s], X['hand' + s]);
    const fd = REST['hand' + s].clone().sub(REST['foreArm' + s]).normalize().applyQuaternion(G['hand' + s]);
    const across = new THREE.Vector3(s === 'L' ? 1 : -1, 0, 0).applyQuaternion(G['hand' + s]).multiplyScalar(0.02);
    set(LM['index' + s], X['hand' + s].clone().addScaledVector(fd, 0.08).add(across));
    set(LM['pinky' + s], X['hand' + s].clone().addScaledVector(fd, 0.08).sub(across));
    set(LM['hip' + s], X['thigh' + s]);
    set(LM['knee' + s], X['shin' + s]);
    set(LM['ankle' + s], X['foot' + s]);
    set(LM['heel' + s], X['foot' + s].clone().add(new THREE.Vector3(0, -0.06, -0.05).applyQuaternion(G['foot' + s])));
    set(LM['toe' + s], X['foot' + s].clone().add(new THREE.Vector3(0, -0.06, 0.15).applyQuaternion(G['foot' + s])));
  }
  const head = X.head.clone().add(new THREE.Vector3(0, 0.08, 0).applyQuaternion(G.head));
  set(LM.earL, head.clone().add(new THREE.Vector3(0.075, 0, 0).applyQuaternion(G.head)));
  set(LM.earR, head.clone().add(new THREE.Vector3(-0.075, 0, 0).applyQuaternion(G.head)));
  set(LM.nose, head.clone().add(new THREE.Vector3(0, -0.027, 0.1).applyQuaternion(G.head)));
  const o = P[LM.hipL].clone().add(P[LM.hipR]).multiplyScalar(0.5);
  return P.map((p) => ({ x: p.x - o.x, y: -(p.y - o.y), z: -(p.z - o.z), visibility: 0.99 }));
}
/** The local turns a clip's keys give (key over rest), as fk takes them. */
const fromKeys = (bones, i, restLocal) => Object.fromEntries(MOCAP_BONES.map((b) => [b, restLocal[b].clone().multiply(q(...bones[b].keys[i].slice(1)))]));

const POSE = {
  upperArmR: q(0.3, 0.2, -0.9), foreArmR: q(0, -1.1, 0), handR: q(0.2, 0, 0.1),
  upperArmL: q(-0.5, 0, 0.7), foreArmL: q(0, 0.9, 0), handL: q(0, 0, -0.2),
  thighR: q(-0.7, 0, 0.1), shinR: q(1.0, 0, 0), footR: q(-0.2, 0, 0),
  thighL: q(0.3, 0, -0.05), shinL: q(0.2, 0, 0),
};
const restLocal = Object.fromEntries(MOCAP_BONES.map((b, i) => [b, q(0.05 * Math.sin(i), 0.04 * Math.cos(i), 0.03)]));

test('frameTurn takes one frame onto another (the direction exactly, the twist by the second axis)', () => {
  const R = q(0.4, -0.8, 0.3);
  const d0 = new THREE.Vector3(0, 1, 0), a0 = new THREE.Vector3(1, 0, 0.2);
  const got = frameTurn(d0, a0, d0.clone().applyQuaternion(R), a0.clone().applyQuaternion(R));
  assert.ok(got.angleTo(R) < 1e-6);
});

test('a posed skeleton seen as landmarks comes back: the limbs’ joints where they were (keys over a rest pose)', () => {
  const posed = fk(POSE);
  const frames = [0, 1, 2, 3].map((i) => ({ t: i / 30, world: landmarks(posed) }));
  const r = retarget(frames, { rest: REST, restLocal, sigma: 0, faceForward: false });
  assert.equal(r.seen, 4);
  assert.ok(r.length > 0.09 && r.length < 0.11);
  const back = fk(fromKeys(r.bones, 0, restLocal));
  for (const b of ['foreArmR', 'handR', 'foreArmL', 'handL', 'shinR', 'footR', 'shinL', 'footL', 'head']) {
    const d = back.X[b].distanceTo(posed.X[b]);
    assert.ok(d < 0.02, `${b} off by ${d.toFixed(3)} m`);
  }
  // (the hands' and feet's directions too)
  const dir = (F, b, v) => v.clone().applyQuaternion(F.G[b]);
  assert.ok(dir(back, 'footR', new THREE.Vector3(0, 0, 1)).angleTo(dir(posed, 'footR', new THREE.Vector3(0, 0, 1))) < 0.05);
});

test('the elbow bends about its hinge: the upper arm’s twist from the arm’s plane, the forearm only swings', () => {
  const posed = fk(POSE);
  const B = bindFrames(REST);
  const P = landmarks(posed).map((p) => new THREE.Vector3(p.x, -p.y, -p.z));
  const G = worldTurns(P, B);
  // the elbow's hinge axis (the arm plane's normal) in the bind pose, carried by the upper arm, is the plane's normal now
  const n = B.upperArmR.a.clone().normalize().applyQuaternion(G.upperArmR);
  const now = new THREE.Vector3().crossVectors(P[LM.elbowR].clone().sub(P[LM.shoulderR]), P[LM.wristR].clone().sub(P[LM.elbowR])).normalize();
  assert.ok(n.angleTo(now) < 1e-3);
  const keys = keysOf(G, restLocal);
  assert.equal(Object.keys(keys).length, MOCAP_BONES.length);
});

test('a person turned away and the camera mirrored: faced forward, sides put right; nobody found: null', () => {
  const posed = fk(POSE, 1.2);
  const frames = [0, 1, 2].map((i) => ({ t: i / 30, world: landmarks(posed) }));
  const r = retarget(frames, { rest: REST, restLocal, sigma: 0 });
  const back = fk(fromKeys(r.bones, 0, restLocal));
  const straight = fk(POSE);
  for (const b of ['handR', 'footR', 'handL']) assert.ok(back.X[b].distanceTo(straight.X[b]) < 0.05, b);
  // mirrored: the picture's x flipped; the mirror option undoes it (his right hand is his right hand again)
  const mirrored = frames.map((f) => ({ t: f.t, world: f.world.map((p) => ({ ...p, x: -p.x })) }));
  // (a mirror flips the sides' landmarks too: MediaPipe calls what it sees on the left his left)
  const swapped = mirrored.map((f) => ({ t: f.t, world: f.world.map((p, i) => f.world[swapIdx(i)]) }));
  const m = retarget(swapped, { rest: REST, restLocal, sigma: 0, mirror: true });
  const backM = fk(fromKeys(m.bones, 0, restLocal));
  for (const b of ['handR', 'footR', 'handL']) assert.ok(backM.X[b].distanceTo(straight.X[b]) < 0.05, 'mirrored ' + b);
  assert.equal(retarget([{ t: 0, world: null }, { t: 0.1, world: null }], { rest: REST }), null);
});
const SWAP = (() => {
  const s = Array.from({ length: 33 }, (_, i) => i);
  for (const k of Object.keys(LM)) if (k.endsWith('L')) [s[LM[k]], s[LM[k.slice(0, -1) + 'R']]] = [LM[k.slice(0, -1) + 'R'], LM[k]];
  return s;
})();
const swapIdx = (i) => SWAP[i];

test('gaps and low visibility are filled from the frames around; the root keeps the feet on the ground', () => {
  const posed = fk({});
  const lm = landmarks(posed);
  const frames = [0, 1, 2, 3, 4].map((i) => ({ t: i / 10, world: i === 2 ? null : lm.map((p, j) => (i === 3 && j === LM.wristR ? { ...p, x: 9, visibility: 0.05 } : p)) }));
  const r = retarget(frames, { rest: REST, restLocal: Object.fromEntries(MOCAP_BONES.map((b) => [b, new THREE.Quaternion()])), sigma: 0, keysPerSecond: 10, faceForward: false });
  assert.equal(r.seen, 4);
  // (the wrist seen badly in frame 3 did not throw the arm out)
  const keys = r.bones.foreArmR.keys;
  for (const k of keys) assert.ok(Math.abs(k[1]) + Math.abs(k[2]) + Math.abs(k[3]) < 0.05, 'forearm still');
  // (standing in the bind pose: the hips as high as the rest's, give or take the stance)
  for (const k of r.root) assert.ok(Math.abs(k[2] - (REST.hips.y - 0.95)) < 0.03, `root height ${k[2]}`);
});
