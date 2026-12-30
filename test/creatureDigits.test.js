// FEAT-202, WP-CREATUREDIGITS: the creatures' own code poses their rig files' digits up close and skins their meshes to
// them (render/creatureDigits.js; src/files/rules/creatureDigits.json): a dog's and a big cat's toes spread and flex with
// the step, a horse's and a deer's pastern and coffin joint flex at contact and lift, a bird's wing digits fold and spread
// with the beat; the far rungs as they were and nothing done there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildDog, poseDog, poseDogDigits } from '../src/render/dogs.js';
import { buildAnimal, mergeCreature, poseAnimal, poseAnimalDigits } from '../src/render/animals.js';
import { CREATURE_DIGITS, creatureRung, digitsActive, DIGIT_COST } from '../src/render/creatureDigits.js';
import { rigFile } from '../src/rig/rigFiles.js';
import { normalizeDetail } from '../src/rig/rigDetail.js';
import { LIVE } from '../src/render/quality.js';

const rootOf = (o) => {
  while (o.parent) o = o.parent;
  return o;
};
/** A skinned mesh's vertices where its skeleton puts them (world). */
function skinned(m) {
  rootOf(m).updateMatrixWorld(true);
  m.skeleton.update();
  const P = m.geometry.attributes.position, out = [], v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) out.push(m.getVertexPosition(i, v).clone().applyMatrix4(m.matrixWorld));
  return out;
}
const most = (a, b) => a.reduce((m, p, i) => Math.max(m, p.distanceTo(b[i])), 0);
const meshes = (F) => F.merged.filter((m) => m.isSkinnedMesh);
const snap = (F) => meshes(F).map(skinned);
const moved = (A, B) => Math.max(...A.map((a, i) => most(a, B[i])));
// (the largest turn of a digit bone of its own (a bird's rays are its wingbeat's too))
const turned = (F) => F.digits.ids.filter((id) => !F.digits.digits[id].add).flatMap((id) => F.digits.digits[id].bones).filter(Boolean).reduce((m, b) => Math.max(m, 2 * Math.acos(Math.min(1, Math.abs(b.quaternion.w)))), 0);
const N = (f, id) => normalizeDetail(rigFile(f).rigs[id]);

test('the rules: a rung by distance a kind, no eye far, the whole poses only near', () => {
  const k = LIVE.creatureLod ?? 1;
  for (const kind of ['dog', 'cat', 'bird', 'hoof']) {
    const R = CREATURE_DIGITS.rungs[kind];
    assert.ok(R.close < R.near && R.near < R.figure, kind);
    assert.equal(creatureRung(kind, R.close * k * 0.5), 0);
    assert.equal(creatureRung(kind, (R.close + R.near) * 0.5 * k), 1);
    assert.equal(creatureRung(kind, R.figure * k * 2), 3);
  }
  assert.equal(creatureRung('dog', null), 2, 'no eye: the figure rung (nothing done)');
  assert.equal(CREATURE_DIGITS.wholeFarthest, 'near');
});

test('a dog: a bone a joint of its rig file, its paws skinned to its toes, its dewclaws posed', () => {
  const F = buildDog('shepherd', 1);
  const D = N('animals', 'dog');
  assert.deepEqual(F.digits.ids.slice().sort(), Object.keys(D.digits).sort(), 'every digit of animals.rig.json dog');
  let joints = 0;
  for (const id of F.digits.ids) {
    const x = F.digits.digits[id];
    assert.equal(x.bones.length, D.digits[id].joints.length, id);
    assert.ok(x.bones.every((b) => b.isBone), id);
    joints += x.bones.length;
  }
  assert.equal(joints, 34);
  // (each paw's mesh skinned: its front on its toes)
  const paws = [...F.digits.byHost.keys()].filter((h) => h.userData.digitSkin);
  assert.equal(paws.length, 4, 'four paws skinned (a dewclaw has no shape on the leg)');
  for (const h of paws) {
    const S = h.userData.digitSkin, n = h.geometry.attributes.position.count;
    assert.ok(S.count > n * 0.2 && S.count < n * 0.85, `a paw's front on its toes (${S.count}/${n})`);
    for (let i = 0; i < n; i++) assert.ok(Math.abs(S.w[i * 2] + S.w[i * 2 + 1] - 1) < 1e-6, 'weights add to one');
  }
  // (the outer toes spread most, either side)
  const sides = F.digits.ids.filter((id) => F.digits.digits[id].d.role === 'toe' && F.digits.digits[id].leg === 'LF').map((id) => F.digits.digits[id].side);
  assert.ok(Math.min(...sides) < -0.9 && Math.max(...sides) > 0.9);
});

test('a dog far off: exactly as its meshes were made, nothing done a frame; up close its toes move with the step', () => {
  const F = buildDog('shepherd', 1);
  mergeCreature(F);
  const rest = snap(F);
  const d = { anim: 'stand', speed: 1.4, p: [0, 0, 0] };
  for (const dist of [40, 80, null]) {
    poseDogDigits(F, d, dist, 0.016);
    assert.equal(moved(rest, snap(F)), 0, `at ${dist} m: as made`);
    assert.equal(digitsActive(F, creatureRung('dog', dist)), false);
  }
  const s0 = DIGIT_COST.steps;
  poseDogDigits(F, d, 60, 0.016);
  assert.equal(DIGIT_COST.steps, s0, 'far: not stepped');
  // up close, walking: the toes turned (spread, pushed off or curled) and the paws' skin with them, a few cm at most
  // (against the same frame with its digits at their bind: the legs' own swing left out)
  const seen = new Set();
  let m = 0;
  for (let i = 0; i < 40; i++) {
    poseDog(F, d, i * 0.05, 0.05);
    poseDogDigits(F, d, 80, 0);
    const bind = snap(F);
    poseDogDigits(F, d, 1.5, 0);
    seen.add(Math.round(turned(F) * 100));
    if (i % 8 === 0) m = Math.max(m, moved(bind, snap(F)));
  }
  assert.ok(seen.size > 5, 'the toes change through the stride');
  assert.ok(m > 0.002 && m < 0.08, `the paws' skin moved ${m} m`);
  // asleep: curled
  poseDogDigits(F, { anim: 'lie', asleep: true, speed: 0, p: [0, 0, 0] }, 1.5, 0);
  const c = poseDogDigits(F, { anim: 'lie', asleep: true, speed: 0, p: [0, 0, 0] }, 1.5, 0);
  assert.equal(c, 34);
  // back far: put back at the bind once
  poseDogDigits(F, d, 80, 0);
  assert.equal(turned(F), 0);
});

test('a dog near: its paws held whole at the stand pose (set once), not stepped', () => {
  const F = buildDog('shepherd', 1);
  mergeCreature(F);
  const R = CREATURE_DIGITS.rungs.dog, k = LIVE.creatureLod ?? 1, near = (R.close + R.near) * 0.5 * k;
  assert.equal(poseDogDigits(F, { anim: 'stand', speed: 0, p: [0, 0, 0] }, near, 0.016), 0, 'no joint stepped at near');
  assert.ok(turned(F) > 0, 'held at the stand pose');
});

test('a big cat: its claws sheathed standing, out to pounce', () => {
  const F = buildAnimal('tiger', undefined, 1);
  assert.ok(F.digits, 'a tiger has its toes');
  assert.equal(F.digits.kind, 'cat');
  mergeCreature(F);
  const claw = F.digits.digits[F.digits.ids.find((id) => F.digits.digits[id].d.role === 'toe')];
  const last = claw.bones.at(-1);
  poseAnimalDigits(F, { species: 'tiger', anim: 'stand', speed: 0, p: [0, 0, 0] }, 2, 0);
  const sheathed = last.quaternion.clone();
  poseAnimalDigits(F, { species: 'tiger', anim: 'pounce', speed: 0, p: [0, 0, 0] }, 2, 0);
  assert.ok(last.quaternion.angleTo(sheathed) > 1, 'the claw turned out by over a radian');
});

test('a bird: its toes on its toe meshes, the alula on the panel\'s leading edge, the major digit on the rays; its wing digits fold and spread with the beat', () => {
  const F = buildAnimal('crow', undefined, 1);
  assert.ok(F.digits);
  const D = F.digits.digits;
  const toes = F.digits.ids.filter((id) => D[id].d.kind === 'toe');
  assert.equal(toes.length, 8);
  assert.equal(new Set(toes.map((id) => D[id].host)).size, 8, 'each toe its own mesh');
  for (const w of F.wings) {
    const VB = w.handM.userData.vertexBones, al = VB.bones.length - 1;
    assert.ok(VB.bones[al].name.startsWith('alula'));
    assert.ok([...VB.of].filter((x) => x === al).length >= 2, 'the alula has vertices');
  }
  const major = F.digits.ids.filter((id) => D[id].d.role === 'major');
  for (const id of major) assert.ok(D[id].bones.every((b) => b && b.name.startsWith('ray')), id);
  mergeCreature(F);
  const ray = D[major[0]].bones[0];
  const fly = (ph) => {
    const a = { species: 'crow', anim: 'flap', air: true, speed: 8, p: [0, 0, 0] };
    F.phase = ph;
    poseAnimal(F, a, 0, 0);
    F.phase = ph;
    poseAnimalDigits(F, a, 1.5, 0);
    return ray.quaternion.clone();
  };
  F.digits.cur = {};
  const down = fly(0.5), up = fly(0); // (cos 0 = 1: the upstroke)
  assert.ok(F.flapping, 'flapping');
  assert.ok(down.angleTo(up) > 0.1, 'the major digit swept back on the upstroke');
});

test('a horse and a deer: the pastern and coffin bones under bone 3, the hooves skinned to them, out of F.b', () => {
  for (const sp of ['horse', 'deer']) {
    const F = buildAnimal(sp, undefined, 1, {});
    assert.ok(F.T.hoof, sp);
    const names = F.T.hoof.bones.map((b) => b.name);
    assert.deepEqual(names.sort(), ['LF3coffin', 'LF3pastern', 'LH3coffin', 'LH3pastern', 'RF3coffin', 'RF3pastern', 'RH3coffin', 'RH3pastern']);
    for (const n of names) {
      assert.ok(!F.b[n], `${n} not posed by the gait`);
      assert.ok(F.skeleton.bones.some((b) => b.name === n), `${n} in the skeleton`);
    }
    assert.ok(F.T.hoof.skin.hide.moved > 100 && F.T.hoof.skin.plain.moved > 100, `${sp}: hide and hooves on them`);
    // (the weights still add to one)
    const W = F.T.hoof.skin.hide.skinWeight;
    for (let i = 0; i < W.length; i += 4) assert.ok(Math.abs(W[i] + W[i + 1] + W[i + 2] + W[i + 3] - 1) < 1e-4);
    // far off: as made; up close: the hoof folds as the leg lifts
    const rest = snap(F);
    poseAnimalDigits(F, { species: sp, anim: 'stand', speed: 0, p: [0, 0, 0] }, 200, 0);
    assert.equal(moved(rest, snap(F)), 0, `${sp} far: as made`);
    const pastern = F.skeleton.bones.find((b) => b.name === 'LF3pastern');
    let lifted = 0, stance = 0;
    for (let i = 0; i < 20; i++) {
      const a = { species: sp, anim: 'move', speed: 2.5, p: [0, 0, 0], gaitPh: i / 20 };
      poseAnimal(F, a, 0, 0);
      poseAnimalDigits(F, a, 3, 0);
      if (F.legF.LF > 0.5) lifted = Math.max(lifted, pastern.rotation.x);
      else if (F.legS.LF >= 0) stance = Math.min(stance, pastern.rotation.x);
    }
    assert.ok(lifted > 0.1, `${sp}: the pastern folds back as the hoof lifts (${lifted})`);
    assert.ok(stance < -0.03, `${sp}: let down under the weight (${stance})`);
  }
});

test('the quality\'s cap only lowers it: figureLadder.digits 0 poses nothing', () => {
  const F = buildDog('shepherd', 1);
  mergeCreature(F);
  const FL = LIVE.figureLadder;
  try {
    LIVE.figureLadder = { ...(FL ?? {}), digits: 0 };
    F.digits.key = null;
    assert.equal(poseDogDigits(F, { anim: 'stand', speed: 0, p: [0, 0, 0] }, 1, 0), 0);
    assert.equal(turned(F), 0);
  } finally {
    LIVE.figureLadder = FL;
    F.digits.key = null;
  }
});
