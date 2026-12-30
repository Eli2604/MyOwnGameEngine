// AAA-23 stage 2 (WP-ANIM2): hands that reach what they touch. The contact hook (sim/handContacts.js: e.handTouch),
// a hand's palm put on a bar top within 1 cm with the elbow, the wrist and the shoulder in their ranges, eased on and
// off without a jump, a door pushed open, a contact let go when it is not held, none far off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { REST, BONES } from '../src/operator/rig.js';
import { handReach, palmPoint, HAND_REACH_RULES } from '../src/operator/handReach.js';
import { setGroundIKSetting } from '../src/operator/groundIK.js';
import { jointReport } from '../src/operator/jointLimits.js';
import { touchHand, touchBar, touchDoor, touchRail, liveTouch, letGo } from '../src/sim/handContacts.js';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';

const KEEP = /^(root|hips|spine|chest|neck|head|upperArm|foreArm|hand|thigh|shin|foot)[LR]?$/;

/** A person's skeleton in the rest pose (his arms hanging), the clip a reset to it. */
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
const run = (f, frames, dt = 1 / 60, each = null) => {
  for (let i = 0; i < frames; i++) {
    f.clip();
    handReach(f, dt);
    f.group.updateMatrixWorld(true);
    each?.(i);
  }
};
const inRange = (f, sides = ['L', 'R']) => {
  const J = jointReport(f.bones);
  for (const s of sides) {
    assert.ok(J['elbow' + s].over < 0.5, `elbow ${s} within its range (${J['elbow' + s].value.toFixed(1)}°, ${J['elbow' + s].over.toFixed(1)}° over)`);
    assert.ok(J['wrist' + s].over < 0.5 && J['wrist' + s].twistOver < 0.5, `wrist ${s} within its range (swing ${J['wrist' + s].value.toFixed(1)}°, twist ${J['wrist' + s].twist.toFixed(1)}°)`);
    assert.ok(J['shoulder' + s].over < 0.5 && J['shoulder' + s].twistOver < 0.5, `shoulder ${s} within its range`);
  }
};

test('the contact hook: held while it is set again, let go by itself, none for the dead', () => {
  const e = { p: [0, 0, 0], yaw: 0 };
  touchHand(e, 'L', [0.2, 1, 0.5], [0, 2, 0], 'bar', 10, 0.25);
  assert.deepEqual(e.handTouch.L.n, [0, 1, 0], 'its normal made unit');
  assert.equal(liveTouch(e, 10.2), e.handTouch);
  assert.equal(liveTouch(e, 10.3), null, 'not set again: let go');
  touchHand(e, 'R', [0, 1, 0.5], [0, 0, -1], 'door', 0, 1);
  letGo(e, 'R');
  assert.equal(liveTouch(e, 0.5), null);
  touchHand(e, 'R', [0, 1, 0.5], [0, 0, -1], 'door', 0, 1);
  e.dead = true;
  assert.equal(liveTouch(e, 0.5), null, 'the dead touch nothing');
});

test('leaning at the bar: his left palm on the counter\'s top within 1 cm, palm down, the elbow, wrist and shoulder in range', () => {
  setGroundIKSetting('on');
  for (const yaw of [0, 1.1]) {
    const f = person(5, 0.3, 5, yaw);
    const e = { p: [5, 0.3, 5], yaw };
    // (the counter 1.06 m over his feet, found ahead of him: a world of one counter's top)
    const top = 0.3 + 1.06;
    const c = touchBar(null, e, top);
    assert.ok(c && Math.abs(c.p[1] - top) < 1e-9, 'the bar\'s contact on its top');
    f.handTouch = liveTouch(e, 0);
    run(f, 40);
    const p = palmPoint(f, 'L');
    const d = p.distanceTo(new THREE.Vector3(...c.p));
    assert.ok(d < 0.01, `the palm ${(d * 100).toFixed(2)} cm off the bar's point (yaw ${yaw})`);
    // (the palm down on it: his left palm is its bone's −x)
    const palm = new THREE.Vector3(-1, 0, 0).applyQuaternion(f.bones.handL.getWorldQuaternion(new THREE.Quaternion()));
    // (as flat as the wrist's range lets it with the forearm down to the counter)
    assert.ok(palm.y < -0.8, `palm down (${palm.y.toFixed(2)})`);
    inRange(f);
    assert.ok(f.handReach.L.w === 1 && f.handReach.R.w === 0, 'the left hand only');
    // (his right hand as the clip has it)
    const g = person(5, 0.3, 5, yaw);
    g.group.updateMatrixWorld(true);
    for (const n of ['upperArmR', 'foreArmR', 'handR']) assert.ok(f.bones[n].quaternion.angleTo(g.bones[n].quaternion) < 1e-6, `${n} as the clip has it (the chest turned a little: it goes with it)`);
    assert.ok(f.bones.handR.getWorldPosition(new THREE.Vector3()).distanceTo(g.bones.handR.getWorldPosition(new THREE.Vector3())) < 0.1, 'the right hand near the clip\'s');
  }
});

test('a counter found ahead of him in a voxel world: its near edge, at its height', () => {
  // (a floor at 1 m, a counter 1.05 m high from z = 2.5 on: 5 cm voxels)
  const w = new World({ size: [4, 2.4, 4], h: 0.05 });
  const h = w.h;
  const put = (x, y, z, m) => w.setVoxel(w.idx(Math.floor(x / h), Math.floor(y / h), Math.floor(z / h)), MAT[m]);
  for (let x = 0; x < 4; x += h)
    for (let z = 0; z < 4; z += h) {
      for (let y = 0; y < 1; y += h) put(x + h / 2, y + h / 2, z + h / 2, 'soil');
      if (z >= 2.5 - 1e-6) for (let y = 1; y < 2.05 - 1e-6; y += h) put(x + h / 2, y + h / 2, z + h / 2, 'wood');
    }
  w.rebuildLists();
  w.updateDerived();
  w.time = 4;
  const e = { p: [2, 1, 2], yaw: 0 };
  const c = touchBar(w, e);
  assert.ok(c, 'the counter found');
  assert.ok(Math.abs(c.p[1] - 2.05) < 0.01, `on its top (${c.p[1].toFixed(3)})`);
  assert.ok(Math.abs(c.p[2] - (2.5 + HAND_REACH_RULES.bar.inset)) < 0.051, `its near edge, the hand in from it (${c.p[2].toFixed(3)})`);
  assert.ok(Math.abs(c.p[0] - (2 + HAND_REACH_RULES.bar.side)) < 1e-9, 'to his left');
  assert.equal(c.until, 4 + HAND_REACH_RULES.bar.hold);
  // (facing away from it: none)
  const e2 = { p: [2, 1, 2], yaw: Math.PI };
  assert.equal(touchBar(w, e2), null, 'no counter ahead: none');
});

test('eased on and off: no jump in the hand, the clip\'s own pose where it is off', () => {
  setGroundIKSetting('on');
  const f = person();
  const e = { p: [5, 0, 5], yaw: 0 };
  const clipH = f.bones.handL.getWorldPosition(new THREE.Vector3());
  let prev = clipH.clone(), maxStep = 0, frames = 0, t = 0;
  const watch = () => {
    const p = f.bones.handL.getWorldPosition(new THREE.Vector3());
    maxStep = Math.max(maxStep, p.distanceTo(prev));
    prev = p;
  };
  for (let i = 0; i < 40; i++) {
    t += 1 / 60;
    touchBar(null, e, 1.06);
    e.handTouch.L.until = t + 0.25;
    f.handTouch = liveTouch(e, t);
    f.clip();
    handReach(f, 1 / 60);
    f.group.updateMatrixWorld(true);
    watch();
    if (f.handReach.L.w < 1) frames = i + 1;
  }
  const blend = HAND_REACH_RULES.kinds.bar.in;
  assert.ok(Math.abs(frames - Math.ceil(blend * 60)) <= 1, `eased in over ${frames} frames`);
  // (the hand goes from his side to the counter over the blend, smoothstepped: at its fastest 1.5 × the mean, no step)
  const way = f.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH);
  assert.ok(maxStep < (2 * way) / frames, `at most ${(maxStep * 100).toFixed(2)} cm a frame (${(way * 100).toFixed(0)} cm in ${frames})`);
  // (the first frame barely moves: no pop as it starts)
  // let go (the contact not set again): back to the clip's own over its `out`
  maxStep = 0;
  for (let i = 0; i < 40; i++) {
    t += 1 / 60;
    f.handTouch = liveTouch(e, t);
    f.clip();
    handReach(f, 1 / 60);
    f.group.updateMatrixWorld(true);
    watch();
  }
  assert.ok(maxStep < (2 * way) / Math.ceil(HAND_REACH_RULES.kinds.bar.out * 60), `out: at most ${(maxStep * 100).toFixed(2)} cm a frame`);
  assert.equal(f.handTouch, null);
  assert.ok(f.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH) < 1e-6, 'off: the clip\'s pose');
});

test('the first frames of the blend: the hand moves off the clip\'s smoothly (no step at the start)', () => {
  setGroundIKSetting('on');
  const f = person();
  const e = { p: [5, 0, 5], yaw: 0 };
  const clipH = f.bones.handL.getWorldPosition(new THREE.Vector3());
  touchBar(null, e, 1.06);
  f.handTouch = liveTouch(e, 0);
  run(f, 1);
  const d1 = f.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH);
  assert.ok(d1 < 0.005, `the first frame ${(d1 * 100).toFixed(2)} cm off the clip's`);
});

test('pushing a door open: his right palm on its face at the handle, the normal towards him, in range', () => {
  setGroundIKSetting('on');
  // (a door across x at z = 6 (its voxels 5 cm, 0.9 m wide, 2 m high), he before it at z = 5.6, facing it, as he stops at it)
  const h = 0.05, nx = 200, ny = 60;
  const voxels = [];
  for (let x = 91; x < 109; x++) for (let y = 0; y < 40; y++) voxels.push(x + nx * (y + ny * 120));
  const w = { h, nx, ny, time: 7, coords: (i) => [i % nx, Math.floor(i / nx) % ny, Math.floor(i / (nx * ny))], doors: [{ center: [5, 1, 6.025], voxels }] };
  const e = { p: [5, 0, 5.6], yaw: 0 };
  const c = touchDoor(w, 0, e);
  assert.ok(c && c.kind === 'door' && e.handTouch.R === c, 'his right hand on it');
  assert.deepEqual(c.n, [0, 0, -1], 'its face towards him');
  assert.ok(c.p[0] < 5, 'the handle on his right (−x as he faces +z)');
  const f = person(5, 0, 5.6, 0, 'walk');
  f.handTouch = liveTouch(e, 7);
  run(f, 30);
  const d = palmPoint(f, 'R').distanceTo(new THREE.Vector3(...c.p));
  assert.ok(d < 0.01, `the palm ${(d * 100).toFixed(2)} cm off the door's handle`);
  const palm = new THREE.Vector3(1, 0, 0).applyQuaternion(f.bones.handR.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(palm.z > 0.8, `palm to the door (${palm.toArray().map((v) => v.toFixed(2))})`);
  inRange(f, ['R']);
});

test('far off (not the nearest level of detail, a far rung of the people\'s ladder) or a skipped clip: the clip as it is', () => {
  setGroundIKSetting('on');
  const f = person();
  const e = { p: [5, 0, 5], yaw: 0 };
  touchBar(null, e, 1.06);
  f.handTouch = liveTouch(e, 0);
  const clipH = f.bones.handL.getWorldPosition(new THREE.Vector3());
  f.motionNear = false;
  run(f, 10);
  assert.ok(f.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH) < 1e-9, 'far: none');
  f.motionNear = true;
  f.shown = 'die';
  run(f, 10);
  assert.ok(f.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH) < 1e-9, 'dying: none');
  f.shown = 'drinkBar';
  // (by his rung, not the Graphics setting (WP-REACH): the figure rung and beyond none, whatever the setting)
  f.rung = HAND_REACH_RULES.lod.maxRung + 1;
  run(f, 10);
  assert.ok(f.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH) < 1e-9, 'a far rung: none');
  f.rung = null;
  setGroundIKSetting('on');
});

test('leaning on a ship\'s railing: his left hand closed round its top, in range', () => {
  setGroundIKSetting('on');
  // (a railing 1.0 m high, 0.45 m before him)
  const e = { p: [0, 0, 0], yaw: 0 };
  const c = touchRail({ time: 2 }, e, [0.15, 1.0, 0.45]);
  assert.ok(c.kind === 'rail' && e.handTouch.L === c);
  const f = person(0, 0, 0, 0, 'idle');
  f.handTouch = liveTouch(e, 2);
  run(f, 30);
  const d = palmPoint(f, 'L').distanceTo(new THREE.Vector3(...c.p));
  assert.ok(d < 0.01, `the palm ${(d * 100).toFixed(2)} cm off the rail`);
  assert.equal(f.ikHand?.L, HAND_REACH_RULES.kinds.rail.hand, 'the fingers closed round it');
  inRange(f, ['L']);
});
