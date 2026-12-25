// AAA-23 stage 1 (WP-ANIM1): full-body IK on uneven ground. A person standing on a 20° slope (across it and facing up
// it), with one foot up a step (a voxel world's, through its ground probe), eased on and off without a jump, held
// with A10's foot locking, skipped far off; a horse on a slope, its four hooves on it and its body pitched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { REST, BONES } from '../src/operator/rig.js';
import { groundFit, groundProbeOf, setGroundIKSetting, groundIKNow, GROUND_IK_RULES } from '../src/operator/groundIK.js';
import { groundBeast } from '../src/rig/beastGround.js';
import { jointReport } from '../src/operator/jointLimits.js';
import { FootLock } from '../src/operator/motionMatch.js';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { buildBeast, poseBeast } from '../src/render/beasts.js';

const SOLE = new THREE.Vector3(0, -0.07, 0.04);
const KEEP = /^(root|hips|spine|chest|neck|head|upperArm|foreArm|hand|thigh|shin|foot)[LR]?$/;

/** A person's skeleton in the rest pose (standing on his level floor at the group's origin), the clip a reset to it. */
function person(x = 5, y = 0, z = 5, yaw = 0) {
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
  const f = { group, bones, shown: 'idle', motionNear: true, bent: [] };
  // (the mixer's pose again: every bone as the clip (rest) has it)
  f.clip = () => {
    for (const [name, parent] of BONES) {
      const b = bones[name];
      if (!b) continue;
      b.quaternion.identity();
      b.position.copy(REST[name]).sub(parent ? REST[parent] : new THREE.Vector3());
    }
    f.bent.length = 0;
    f.ikHips = null;
    group.updateMatrixWorld(true);
  };
  return f;
}
const soleOf = (f, s) => f.bones['foot' + s].localToWorld(SOLE.clone());
const footOf = (f, s) => f.bones['foot' + s].getWorldPosition(new THREE.Vector3());
const hipsOf = (f) => f.bones.hips.getWorldPosition(new THREE.Vector3());
/** A plane through (0, 0, 0) rising `deg` towards dir (x, z). */
function slope(deg, dir = [1, 0]) {
  const t = Math.tan((deg * Math.PI) / 180);
  const n = new THREE.Vector3(-t * dir[0], 1, -t * dir[1]).normalize();
  return { y: (x, z) => t * (x * dir[0] + z * dir[1]), probe: (x, z) => ({ y: t * (x * dir[0] + z * dir[1]), n: n.toArray(), kind: 'ground' }), n };
}
const run = (f, frames, dt = 1 / 60, each = null) => {
  for (let i = 0; i < frames; i++) {
    f.clip();
    groundFit(f, dt);
    f.group.updateMatrixWorld(true);
    each?.(i);
  }
};

test('the rules: on by tier (high, medium up), the setting over it', () => {
  setGroundIKSetting('auto');
  assert.equal(groundIKNow(GROUND_IK_RULES, { name: 'high' }), true);
  assert.equal(groundIKNow(GROUND_IK_RULES, { name: 'low' }), false);
  assert.equal(groundIKNow(GROUND_IK_RULES, {}), false, 'no tier yet (node): off');
  setGroundIKSetting('on');
  assert.equal(groundIKNow(GROUND_IK_RULES, { name: 'low' }), true);
  setGroundIKSetting('off');
  assert.equal(groundIKNow(GROUND_IK_RULES, { name: 'ultra' }), false);
  setGroundIKSetting('on');
});

for (const [label, dir, yaw] of [['across it (the ground rising to his left)', [1, 0], 0], ['facing up it', [0, 1], 0]]) {
  test(`standing on a 20° slope ${label}: both soles on the ground within 1 cm, the hips down to the lower foot, the knees and ankles in range`, () => {
    setGroundIKSetting('on');
    const P = slope(20, dir);
    const f = person(5, P.y(5, 5), 5, yaw);
    f.groundProbe = P.probe;
    const restHips = hipsOf(f).y;
    run(f, 30);
    for (const s of ['L', 'R']) {
      const p = soleOf(f, s);
      // (as far over the ground, along its normal, as the clip has it over his level floor: 3 cm)
      const over = (p.y - P.y(p.x, p.z)) * P.n.y;
      assert.ok(Math.abs(over - 0.03) < 0.01, `${s} sole ${(over * 100).toFixed(1)} cm over the slope`);
    }
    // (across it, his right (downhill) foot lower than his root's ground: the hips lowered for it; facing up it, his
    // soles a little ahead of his root, on higher ground: the hips kept, raised at most maxRise)
    if (dir[0]) assert.ok(hipsOf(f).y < restHips - 0.02, `hips lowered ${((restHips - hipsOf(f).y) * 100).toFixed(1)} cm`);
    else assert.ok(Math.abs(hipsOf(f).y - restHips) <= GROUND_IK_RULES.human.maxRise + 1e-6, 'hips kept');
    const J = jointReport(f.bones);
    for (const s of ['L', 'R']) {
      assert.ok(J['knee' + s].over < 0.5, `knee ${s} within its range (${J['knee' + s].value.toFixed(1)}°)`);
      assert.ok(J['ankle' + s].over < 0.5 && J['ankle' + s].rollOver < 0.5, `ankle ${s} within its range (${J['ankle' + s].value.toFixed(1)}°, roll ${J['ankle' + s].roll.toFixed(1)}°)`);
    }
    // (the knees forward, not back)
    for (const s of ['L', 'R']) {
      const k = f.bones['shin' + s].getWorldPosition(new THREE.Vector3()), t = f.bones['thigh' + s].getWorldPosition(new THREE.Vector3()), a = footOf(f, s);
      const mid = t.clone().add(a).multiplyScalar(0.5);
      assert.ok(k.z - mid.z > -0.005, `knee ${s} forward`);
    }
    if (dir[0]) assert.ok(f.groundIK.roll > 0, 'the pelvis rolled: his left (uphill) hip up');
    else assert.ok(f.groundIK.lean > 0, 'leant into the slope ahead');
  });
}

/** A level floor at 1 m with a step of concrete 15 cm high from x ≥ 5.05 (a voxel world, 5 cm voxels). */
function stepWorld() {
  const w = new World({ size: [8, 2, 8], h: 0.05 });
  const h = w.h;
  const put = (x, y, z, m) => w.setVoxel(w.idx(Math.floor(x / h), Math.floor(y / h), Math.floor(z / h)), MAT[m]);
  for (let x = 0; x < 8; x += h)
    for (let z = 0; z < 8; z += h) {
      for (let y = 0; y < 1; y += h) put(x + h / 2, y + h / 2, z + h / 2, y + h >= 1 ? 'grass' : 'soil');
      if (x >= 5.05 - 1e-6) for (let y = 1; y < 1.15 - 1e-6; y += h) put(x + h / 2, y + h / 2, z + h / 2, 'concrete');
    }
  w.rebuildLists();
  w.updateDerived();
  return w;
}

test('a step: his left foot up on it (a voxel world\'s floor, level), the right on the floor, the hips where they were', () => {
  setGroundIKSetting('on');
  const w = stepWorld();
  const f = person(5, 1, 5);
  f.groundProbe = groundProbeOf(w);
  assert.equal(groundProbeOf(w), f.groundProbe, 'one probe per world');
  const restHips = hipsOf(f).y;
  run(f, 30);
  const L = soleOf(f, 'L'), R = soleOf(f, 'R');
  assert.ok(Math.abs(L.y - 1.18) < 0.01, `left sole on the step (${L.y.toFixed(3)})`);
  assert.ok(Math.abs(R.y - 1.03) < 0.01, `right sole on the floor (${R.y.toFixed(3)})`);
  assert.ok(Math.abs(hipsOf(f).y - restHips) < 0.045, 'the hips kept (raised at most maxRise)');
  const J = jointReport(f.bones);
  assert.ok(J.kneeL.value > 15 && J.kneeL.over < 0.5, `the left knee bent (${J.kneeL.value.toFixed(1)}°)`);
  // (the step's floor is level: the foot turned to it as far as the ankle bends (the rig's joint.ankle: 20° up from the
  // shin), the heel a little up off the step with the knee over the toes)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(f.bones.footL.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(up.y > 0.98 && J.ankleL.over < 0.5, `the sole near level on the step (${((Math.acos(up.y) * 180) / Math.PI).toFixed(1)}°)`);
  // walked off the step's edge the other way: the right foot down a step, the hips lowered for it
  const g = person(5.1, 1.15, 5);
  g.groundProbe = groundProbeOf(w);
  const h0 = hipsOf(g).y;
  run(g, 30);
  assert.ok(Math.abs(soleOf(g, 'R').y - 1.03) < 0.01, 'right sole down on the floor');
  assert.ok(h0 - hipsOf(g).y > 0.1, `hips lowered ${((h0 - hipsOf(g).y) * 100).toFixed(1)} cm`);
});

test('eased on and off over the blend: no jump in the feet, the clip\'s pose where it is off', () => {
  setGroundIKSetting('on');
  const P = slope(20, [1, 0]);
  const f = person(5, P.y(5, 5), 5);
  f.groundProbe = P.probe;
  f.motionNear = false;
  run(f, 5);
  const clipL = footOf(f, 'L');
  assert.equal(f.groundIK?.stats.probes ?? 0, 0);
  f.motionNear = true;
  const prev = { L: footOf(f, 'L'), R: footOf(f, 'R') };
  let maxStep = 0, frames = 0;
  const watch = () => {
    for (const s of ['L', 'R']) {
      const p = footOf(f, s);
      maxStep = Math.max(maxStep, p.distanceTo(prev[s]));
      prev[s] = p;
    }
  };
  run(f, 30, 1 / 60, (i) => {
    watch();
    if (f.groundIK.w < 1) frames = i + 1;
  });
  const blend = GROUND_IK_RULES.human.blend;
  assert.ok(Math.abs(frames - Math.ceil(blend * 60)) <= 1, `eased in over ${frames} frames`);
  assert.ok(maxStep < 0.012, `at most ${(maxStep * 100).toFixed(2)} cm a frame`);
  // off again (far, or a clip it does not fit): back to the clip's own over the blend
  f.motionNear = false;
  maxStep = 0;
  run(f, 30, 1 / 60, watch);
  assert.ok(maxStep < 0.012, `out: at most ${(maxStep * 100).toFixed(2)} cm a frame`);
  assert.ok(footOf(f, 'L').distanceTo(clipL) < 1e-6, 'off: the clip\'s pose');
});

test('far off (not the nearest level of detail) or a clip it does not fit: no probes, the clip as it is', () => {
  setGroundIKSetting('on');
  const P = slope(20, [1, 0]);
  let n = 0;
  const f = person(5, P.y(5, 5), 5);
  f.groundProbe = (x, z) => (n++, P.probe(x, z));
  f.motionNear = false;
  const before = footOf(f, 'L');
  run(f, 20);
  assert.equal(n, 0, 'no probe');
  assert.ok(footOf(f, 'L').distanceTo(before) < 1e-9);
  f.motionNear = true;
  f.shown = 'proneAim';
  run(f, 20);
  assert.equal(n, 0, 'a clip not of the rules\': none');
  f.shown = 'idle';
  run(f, 20);
  assert.ok(n > 0 && n <= 4, `near: probed (${n}), a planted foot's probe kept`);
});

test('with A10\'s foot locking: a locked foot stays where it came down, on the ground, while his body goes on down the slope', () => {
  setGroundIKSetting('on');
  const P = slope(15, [0, 1]);
  const f = person(5, P.y(5, 5), 5);
  f.groundProbe = P.probe;
  const lock = new FootLock(f);
  f.motion = { lock };
  const dt = 1 / 60;
  let held = null, drift = 0;
  for (let i = 0; i < 40; i++) {
    // (his root on down the slope, as a step carries him; both feet down: held where they came down, higher up)
    f.group.position.z -= 0.15 * dt;
    f.group.position.y = P.y(5, f.group.position.z);
    f.clip();
    lock.step(dt, { L: true, R: true });
    groundFit(f, dt);
    f.group.updateMatrixWorld(true);
    const p = soleOf(f, 'L');
    if (i > 15) {
      held ??= p.clone();
      drift = Math.max(drift, p.distanceTo(held));
    }
  }
  assert.ok(drift < 0.01, `held on the slope (${(drift * 100).toFixed(2)} cm)`);
  const p = soleOf(f, 'L');
  assert.ok(Math.abs((p.y - P.y(p.x, p.z)) * P.n.y - 0.03) < 0.01, `on the ground where it is held (${(((p.y - P.y(p.x, p.z)) * P.n.y) * 100).toFixed(1)} cm)`);
  assert.ok(f.group.position.z < 4.9, 'his body gone on');
});

test('a horse on a slope: its four hooves on it, its body pitched up it', () => {
  setGroundIKSetting('on');
  const F = buildBeast('horse', 'chestnut', 1, { seed: 0.2 });
  assert.ok(F, 'the horse\'s figure file read');
  const a = { species: 'horse', anim: 'stand', speed: 0, p: [5, 0, 5], yaw: 0, pitch: 0 };
  // (its hooves' heights over its level floor, standing)
  poseBeast(F, a, 0, 1 / 60);
  F.root.updateMatrixWorld(true);
  const ids = ['LF', 'RF', 'LH', 'RH'];
  const rest = Object.fromEntries(ids.map((id) => [id, F.b[id + '3'].getWorldPosition(new THREE.Vector3()).y]));
  const P = slope(15, [0, 1]);
  F.root.position.set(5, P.y(5, 5), 5);
  const probe = P.probe;
  for (let i = 0; i < 40; i++) {
    poseBeast(F, a, i / 60, 1 / 60);
    F.root.updateMatrixWorld(true);
    groundBeast(F, a, probe, 1 / 60);
  }
  F.root.updateMatrixWorld(true);
  for (const id of ids) {
    const p = F.b[id + '3'].getWorldPosition(new THREE.Vector3());
    const over = p.y - P.y(p.x, p.z);
    assert.ok(Math.abs(over - rest[id]) < 0.03, `${id} hoof ${(over * 100).toFixed(1)} cm over the slope (standing ${(rest[id] * 100).toFixed(1)})`);
  }
  assert.ok(F._gik.pitch > 0.15, `its body pitched up the slope (${F._gik.pitch.toFixed(2)} rad)`);
  const front = F.b.LF3.getWorldPosition(new THREE.Vector3()).y, hind = F.b.LH3.getWorldPosition(new THREE.Vector3()).y;
  assert.ok(front > hind + 0.2, 'its forefeet higher than its hind feet');
  // far off (its feet planted only near: F.footLock false): none
  const G = buildBeast('horse', 'chestnut', 1, { seed: 0.2 });
  G.footLock = false;
  G.root.position.copy(F.root.position);
  let n = 0;
  poseBeast(G, a, 0, 1 / 60);
  assert.equal(groundBeast(G, a, (x, z) => (n++, probe(x, z)), 1 / 60), false);
  assert.equal(n, 0);
});
