// AAA-23 stage 4 (WP-ANIM4): a rigged door's swinging leaf followed (the hand kept where it took the leaf as it swings:
// the drawn leaf's hinge angle, a city building's door on its physics hinge, or the leaf swung by the rules where
// nothing draws it), the first-person view model's free hand on what you touch (player/view/vmReach.js), the
// shipyard's men on her ladders (their hands on the rungs or the hand ropes, their feet on a steep one's rungs), and an
// IK pose that leaves the hands free not stopping the hand reach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { touchDoor, touchBar, followDoor, doorLeaf, toLeaf, fromLeaf, ladderGrip, ladderFeet, liveTouch, HAND_CONTACT_RULES } from '../src/sim/handContacts.js';
import { vmTouchOf, vmClampReach, stepVmReach, VM_REACH_RULES } from '../src/player/view/vmReach.js';
import { handReach, HAND_REACH_RULES } from '../src/operator/handReach.js';
import { setGroundIKSetting } from '../src/operator/groundIK.js';
import { REST, BONES } from '../src/operator/rig.js';
import { Shipyard } from '../src/world/transport/sea/shipyard.js';

const D = HAND_CONTACT_RULES.door, G = HAND_CONTACT_RULES.ladder;

/** A 0.9 m door across x at z 6 m (5 cm voxels; as test/handReach.test.js's), opened; he stands before it facing +z. */
function doorWorld() {
  const h = 0.05, nx = 200, ny = 60;
  const voxels = [];
  for (let x = 91; x < 109; x++) for (let y = 0; y < 40; y++) voxels.push(x + nx * (y + ny * 120));
  const w = { h, nx, ny, time: 7, coords: (i) => [i % nx, Math.floor(i / nx) % ny, Math.floor(i / (nx * ny))], doors: [{ center: [5, 1, 6.025], voxels, open: true }] };
  return { w, e: { p: [5, 0, 5.6], yaw: 0 } };
}
const near = (a, b, tol, what) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < tol, `${what}: [${a.map((v) => v.toFixed(3))}] vs [${b.map((v) => v.toFixed(3))}]`);
const turnY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

test('a door nothing draws: its leaf measured from its voxels, the hand kept on it as it swings, let go once it stops', () => {
  const { w, e } = doorWorld();
  const L0 = doorLeaf(w, 0);
  near(L0.pivot, [4.55, 0, 6.025], 1e-9, 'the hinge at the low end of its width, mid-thickness, on the floor');
  assert.ok(Math.abs(L0.W - 0.9) < 1e-9);
  const c0 = touchDoor(w, 0, e);
  assert.ok(e.doorTouch && e.doorTouch.k === 0 && e.doorTouch.s === 'R', 'the follow begun with his right hand');
  const p0 = c0.p.slice();
  const r0 = Math.hypot(p0[0] - 4.55, p0[2] - 6.025);
  let last = null;
  for (let t = 7; t <= 7 + D.swing + 1e-9; t += 0.05) {
    w.time = t;
    const c = followDoor(w, e);
    assert.ok(c, `held at ${(t - 7).toFixed(2)} s`);
    assert.ok(Math.abs(Math.hypot(c.p[0] - 4.55, c.p[2] - 6.025) - r0) < 1e-6, 'about the hinge');
    assert.ok(Math.abs(c.p[1] - p0[1]) < 1e-9, 'at the handle\'s height');
    last = c;
  }
  // (swung open by openAngle: the point turned that far about the hinge, its normal with it, square to the leaf)
  const want = turnY([p0[0] - 4.55, 0, p0[2] - 6.025], -D.openAngle);
  near(last.p, [4.55 + want[0], p0[1], 6.025 + want[2]], 1e-3, 'turned with the leaf');
  near(last.n, turnY([0, 0, -1], -D.openAngle), 1e-3, 'its normal with it');
  const along = [Math.cos(-D.openAngle), 0, -Math.sin(-D.openAngle)];
  assert.ok(Math.abs(last.n[0] * along[0] + last.n[2] * along[2]) < 1e-6, 'the normal square to the leaf');
  // (the leaf still: let go after settle)
  for (let t = w.time; t < 7 + D.swing + D.settle + 0.2; t += 0.05) {
    w.time = t;
    followDoor(w, e);
  }
  assert.equal(e.doorTouch, null, 'let go once it stopped');
  assert.equal(liveTouch(e, w.time + D.hold + 0.01), null, 'and the contact gone by itself');
});

test('a drawn door: the hand follows the hinge angle render/doors.js publishes (d.leafDrawn); walked away: let go', () => {
  const { w, e } = doorWorld();
  const d = w.doors[0];
  d.leafDrawn = { pivot: [4.55, 0, 6.025], yaw: 0, slide: 0 };
  const c0 = touchDoor(w, 0, e);
  const q = toLeaf(d.leafDrawn, c0.p);
  for (const yaw of [-0.2, -0.6, -1.1]) {
    d.leafDrawn.yaw = yaw;
    w.time += 0.1;
    const c = followDoor(w, e);
    near(c.p, fromLeaf(d.leafDrawn, q), 1e-9, `on the leaf at ${yaw} rad`);
  }
  // (a sliding leaf run along its width: the hand with it)
  d.leafDrawn.slide = 0.2;
  w.time += 0.1;
  near(followDoor(w, e).p, fromLeaf(d.leafDrawn, q), 1e-9, 'slid with it');
  e.p = [5, 0, 4];
  w.time += 0.1;
  assert.equal(followDoor(w, e), null, 'out of his reach: let go');
  assert.equal(e.doorTouch, null);
});

test('a city building\'s door on its physics hinge (w.cityRig): the hand turned with the leaf\'s body', () => {
  const { w, e } = doorWorld();
  const hinge = [4.55, 0, 6.025];
  const body = { pos: [5, 1, 6.025], quat: [0, 0, 0, 1] };
  w.cityRig = { doors: [{ state: 0, body }] };
  const c0 = touchDoor(w, 0, e);
  const p0 = c0.p.slice();
  for (const a of [-0.3, -0.9, -1.4]) {
    const off = turnY([0.45, 0, 0], a);
    body.pos = [hinge[0] + off[0], 1, hinge[2] + off[2]];
    body.quat = [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
    w.time += 0.1;
    const c = followDoor(w, e);
    const r = turnY([p0[0] - hinge[0], 0, p0[2] - hinge[2]], a);
    near(c.p, [hinge[0] + r[0], p0[1], hinge[2] + r[2]], 1e-9, `about its hinge at ${a} rad`);
  }
});

test('a steep ladder: his feet on its rungs a rung apart, the left on his left; a companion ladder: none; its own rung spacing', () => {
  const Ld = { foot: [0, 0, 0], top: [0, 3, 0.6] };
  const p = [0, 1.1, (1.1 / 3) * 0.6];
  const F = ladderFeet(Ld, p, [0, 1]);
  assert.ok(F, 'feet on a steep ladder');
  for (const s of ['L', 'R']) {
    const y = F[s][1] - G.footUp;
    assert.ok(Math.abs(y / G.step - Math.round(y / G.step)) < 1e-6, `${s} on a rung (${y.toFixed(3)} m)`);
    assert.ok(y <= p[1] + 1e-9, `${s} at or under his feet`);
  }
  assert.ok(Math.abs(Math.abs(F.L[1] - F.R[1]) - G.step) < 1e-6, 'a rung apart');
  assert.ok(F.L[0] > 0 && F.R[0] < 0, 'his left (+x facing +z) on the left');
  assert.ok(F.L[2] < (F.L[1] - G.footUp) / 3 * 0.6, 'back from the rung towards him');
  assert.equal(ladderFeet({ foot: [0, 0, 0], top: [0, 2, 2] }, [0, 1, 1], [0, 1]), null, 'a companion ladder: the treads are the walk\'s');
  const g = ladderGrip({ ...Ld, step: 0.3 }, p, [0, 1]);
  for (const s of ['L', 'R']) assert.ok(Math.abs(g[s].p[1] / 0.3 - Math.round(g[s].p[1] / 0.3)) < 1e-6, `${s} hand on its 0.3 m rungs`);
  const f3 = ladderFeet({ ...Ld, step: 0.3 }, p, [0, 1]);
  for (const s of ['L', 'R']) assert.ok(Math.abs((f3[s][1] - G.footUp) / 0.3 - Math.round((f3[s][1] - G.footUp) / 0.3)) < 1e-6, `${s} foot on its 0.3 m rungs`);
});

test('the shipyard\'s men on her ladders: hands on the rungs and feet on them up a steep one, facing it; the hand ropes on a companion ladder', () => {
  const F = {};
  const yard = { t: 0, onLadder: Shipyard.prototype.onLadder };
  const m = { q: [0, 0, 0], f: [1, 0, 0], on: F };
  const st = { k: 'go', frame: F, pts: [[0, 4, 0.8]], speed: 1, kind: 'climb' };
  Shipyard.prototype.go.call(yard, m, st, 1);
  assert.ok(m.pose.touch?.L && m.pose.touch?.R, 'both hands on it');
  assert.equal(m.pose.touch.L.kind, 'rung');
  assert.ok(m.pose.feet?.L && m.pose.feet?.R, 'his feet on its rungs');
  near(m.f, [0, 0, 1], 1e-9, 'facing it');
  // (going down it: facing it still)
  const m2 = { q: [0, 4, 0.8], f: [1, 0, 0], on: F };
  Shipyard.prototype.go.call(yard, m2, { k: 'go', frame: F, pts: [[0, 0, 0]], speed: 1, kind: 'climb' }, 1);
  near(m2.f, [0, 0, 1], 1e-9, 'facing it going down');
  // (a companion ladder between her decks: the hand ropes, the walk's feet)
  const m3 = { q: [0, 0, 0], f: [0, 0, 1], on: F };
  Shipyard.prototype.go.call(yard, m3, { k: 'go', frame: F, pts: [[0, 2.2, 2.2]], speed: 1, kind: 'ladder' }, 1);
  assert.equal(m3.pose.touch?.L?.kind, 'rail', 'the hand ropes');
  assert.equal(m3.pose.feet, undefined, 'no feet IK on its treads');
  // (on the level: none)
  const m4 = { q: [0, 0, 0], f: [0, 0, 1], on: F };
  Shipyard.prototype.go.call(yard, m4, { k: 'go', frame: F, pts: [[0, 0, 3]], speed: 1, kind: 'walk' }, 1);
  assert.equal(m4.pose.touch, undefined);
});

test('the view model\'s free hand: the left contact first, within its arm, eased on and off by the kind', () => {
  const V = VM_REACH_RULES;
  assert.equal(vmTouchOf({ L: 'l', R: 'r' }), 'l');
  assert.equal(vmTouchOf({ L: null, R: 'r' }), 'r');
  assert.equal(vmTouchOf(null), null);
  const s = V.shoulder;
  const q = vmClampReach([s[0], s[1], s[2] - 2 * V.reach]);
  assert.ok(Math.abs(Math.hypot(q.p[0] - s[0], q.p[1] - s[1], q.p[2] - s[2]) - V.reach) < 1e-9, 'brought within its reach');
  assert.equal(q.far, true, 'twice its reach: too far');
  const inR = [s[0] + 0.1, s[1] + 0.1, s[2] - 0.4];
  assert.deepEqual(vmClampReach(inR).p, inR, 'within reach: as it is');
  const id = (p) => p.slice();
  const S = { w: 0, p: null, kind: null };
  const c = { p: inR, kind: 'door' };
  const K = HAND_REACH_RULES.kinds.door;
  let k = 0;
  for (let t = 0; t < K.in + 0.02; t += 0.01) k = stepVmReach(S, c, id, 0.01, true);
  assert.equal(k, 1, 'on it after the kind\'s in');
  near(S.p, inR, 1e-9, 'reaching the point');
  k = stepVmReach(S, c, id, K.out / 2, false);
  assert.ok(k > 0 && k < 1, 'easing off (aiming, reloading)');
  k = stepVmReach(S, c, id, K.out, false);
  assert.equal(k, 0, 'off after the kind\'s out');
  const S2 = { w: 0, p: null, kind: null };
  assert.equal(stepVmReach(S2, { p: [s[0], s[1], s[2] - 2 * V.reach * V.letGo], kind: 'wall' }, id, 0.5, true), 0, 'out of its arm\'s letGo: not reached');
});

/** A person's skeleton in the rest pose (as test/handReach.test.js's). */
const KEEP = /^(root|hips|spine|chest|neck|head|upperArm|foreArm|hand|thigh|shin|foot)[LR]?$/;
function person(x = 5, y = 0, z = 5, yaw = 0, shown = 'drinkBar') {
  const group = new THREE.Group(), bones = {};
  for (const [name, parent] of BONES) {
    if (!KEEP.test(name) || (parent && !bones[parent])) continue;
    const b = new THREE.Bone();
    b.name = name;
    b.position.copy(REST[name]).sub(parent ? REST[parent] : new THREE.Vector3());
    bones[name] = b;
    (parent ? bones[parent] : group).add(b);
  }
  group.position.set(x, y, z);
  group.rotation.y = yaw;
  const f = { group, bones, shown, motionNear: true, bent: [] };
  f.clip = () => {
    for (const [name, parent] of BONES) {
      const b = bones[name];
      if (!b) continue;
      b.quaternion.identity();
      b.position.copy(REST[name]).sub(parent ? REST[parent] : new THREE.Vector3());
    }
    f.bent.length = 0;
    f.ikHand = null;
    group.updateMatrixWorld(true);
  };
  return f;
}
const run = (f, frames, dt = 1 / 60) => {
  for (let i = 0; i < frames; i++) {
    f.clip();
    handReach(f, dt);
    f.group.updateMatrixWorld(true);
  }
};

test('an IK pose that leaves his hands free (feet on rungs) does not stop the hand reach; one on his hands does', () => {
  setGroundIKSetting('on');
  const e = { p: [5, 0, 5], yaw: 0 };
  touchBar(null, e, 1.06);
  const f = person();
  f.clip();
  const clipH = f.bones.handL.getWorldPosition(new THREE.Vector3());
  f.handTouch = liveTouch(e, 0);
  f.ikPose = { hands: { L: null, R: null } };
  run(f, 20);
  assert.ok(f.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH) < 1e-9, 'an IK pose: his hands left to it');
  f.ikPose = { hands: { L: null, R: null }, feet: { L: new THREE.Vector3(), R: null }, handsFree: true };
  run(f, 30);
  assert.ok(f.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH) > 0.05, 'feet only (handsFree): his hand reaches the bar');
  setGroundIKSetting('auto');
});
