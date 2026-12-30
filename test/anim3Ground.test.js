// WP-ANIM3 (round 295, AAA-23): the dogs, the cats and the small animals (rabbit, squirrel, mouse, the big cats) with
// their paws on uneven ground (a slope, a step) like the people and the big beasts; every quadruped's legs' joint
// ranges kept beside its joints in its own rig file (public/examples/rigs/*.rig.json jointRanges), read from there by
// the solver (rig/beastGround.js beastLimits, partedLimits; the rules keep only a fallback for a kind with none); and
// the feet fitted by the figure's rung of detail, not by a Graphics switch (groundIK.json lod; operator/groundIK.js
// feetFitAt): on at the close rungs, off at the far ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GROUND_IK_RULES, feetFitAt, setGroundIKSetting } from '../src/operator/groundIK.js';
import { groundBeast, groundParted, beastLimits, partedLimits, rangesFrom } from '../src/rig/beastGround.js';
import { buildBeast, poseBeast, BEAST_SPECIES } from '../src/render/beasts.js';
import { buildDog, poseDog } from '../src/render/dogs.js';
import { buildAnimal, poseAnimal } from '../src/render/animals.js';
import { ikHandles } from '../src/rig/beastClips.js';
import { rigOf } from '../src/rig/rigFiles.js';

const LEGS = ['LF', 'RF', 'LH', 'RH'];
/** The animals of parts and where their ranges are: [key, rig file, rig id]. */
const PARTED = [['dog', 'animals', 'dog'], ['cat', 'animals', 'parted'], ['mouse', 'animals', 'mouse'], ['tiger', 'tiger', null], ['leopard', 'leopard', null], ['lion', 'lion', null], ['rabbit', 'rabbit', null], ['squirrel', 'squirrel', null]];

/** A plane through (0, 0, 0) rising `deg` towards dir (x, z). */
function slope(deg, dir = [0, 1]) {
  const t = Math.tan((deg * Math.PI) / 180);
  const n = new THREE.Vector3(-t * dir[0], 1, -t * dir[1]).normalize();
  return { y: (x, z) => t * (x * dir[0] + z * dir[1]), probe: (x, z) => ({ y: t * (x * dir[0] + z * dir[1]), n: n.toArray(), kind: 'ground' }) };
}
/** A level floor with a step up of h m ahead of z0 (+z: the way the animal faces). */
function step(h, z0 = 5) {
  const y = (x, z) => (z > z0 ? h : 0);
  return { y, probe: (x, z) => ({ y: y(x, z), n: [0, 1, 0], kind: 'block' }) };
}
const hinge = (q) => {
  let a = 2 * Math.atan2(q.x, q.w);
  if (a > Math.PI) a -= 2 * Math.PI;
  return a;
};
const ball = (q) => 2 * Math.acos(Math.min(1, Math.abs(q.w)));

/** An animal of parts on ground P, posed and fitted for a while (rung its level of detail): its paws' heights over it against its standing ones. */
function standOn(F, P, pose, rung = 0, frames = 40) {
  pose(0);
  F.root.position.set(5, 0, 5);
  F.root.updateMatrixWorld(true);
  const legs = ikHandles(F).filter((h) => F.legs?.[h.id]);
  const rest = Object.fromEntries(legs.map((h) => [h.id, h.end.getWorldPosition(new THREE.Vector3()).y - F.root.position.y]));
  F.root.position.set(5, P.y(5, 5 - 1e-6), 5);
  F.root.updateMatrixWorld(true);
  let changed = false;
  for (let i = 0; i < frames; i++) {
    pose(i);
    F.root.updateMatrixWorld(true);
    changed = groundParted(F, { anim: 'stand', speed: 0 }, P.probe, 1 / 60, rung) || changed;
  }
  F.root.updateMatrixWorld(true);
  return { legs, rest, changed };
}
const overOf = (h, P) => {
  const p = h.end.getWorldPosition(new THREE.Vector3());
  return p.y - P.y(p.x, p.z);
};
/** Each leg's top and low within its own rig's range, or within the clip's own where the clip has it past that. */
function inRanges(F, key, label) {
  const LIM = partedLimits(key);
  for (const id of LEGS) {
    const L = F.legs[id], J = LIM[id], c = F._gik.clip[id];
    const t = L.top.rotation.x, l = L.low.rotation.x;
    const tlo = Math.min(J.top[0], c[0]), thi = Math.max(J.top[1], c[0]), llo = Math.min(J.low[0], c[1]), lhi = Math.max(J.low[1], c[1]);
    assert.ok(t >= tlo - 1e-6 && t <= thi + 1e-6, `${label} ${id} top ${t.toFixed(3)} within [${tlo}, ${thi}]`);
    assert.ok(l >= llo - 1e-6 && l <= lhi + 1e-6, `${label} ${id} low ${l.toFixed(3)} within [${llo}, ${lhi}]`);
  }
}

/** Its legs' length (the left fore leg's top to its paw, standing). */
function legLenOf(F, pose) {
  pose(0);
  F.root.updateMatrixWorld(true);
  const h = ikHandles(F).find((x) => x.id === 'LF');
  return h.chain[0].getWorldPosition(new THREE.Vector3()).y - h.end.getWorldPosition(new THREE.Vector3()).y;
}
const dog = () => {
  const F = buildDog('shepherd', 1);
  assert.ok(F, 'the dog\'s figure read');
  return [F, (i) => poseDog(F, { anim: 'stand', speed: 0 }, i / 60, 1 / 60)];
};
const animal = (sp) => () => {
  const F = buildAnimal(sp, undefined, 1, { seed: 0.5 });
  assert.ok(F?.legs, `the ${sp}'s figure read`);
  const a = { species: sp, anim: 'stand', speed: 0, p: [5, 0, 5], yaw: 0 };
  return [F, (i) => poseAnimal(F, a, i / 60, 1 / 60)];
};

for (const [label, make, key, tol] of [['a dog', dog, 'dog', 0.015], ['a cat', animal('cat'), 'cat', 0.01], ['a rabbit', animal('rabbit'), 'rabbit', 0.01], ['a squirrel', animal('squirrel'), 'squirrel', 0.008], ['a tiger', animal('tiger'), 'tiger', 0.03]]) {
  test(`${label} on a 15° slope and on a step: each paw on the ground within ${tol * 100} cm, its legs within its own ranges`, () => {
    // (a slope up ahead)
    let [F, pose] = make();
    const S = slope(15);
    const r1 = standOn(F, S, pose);
    assert.ok(r1.changed && r1.legs.length === 4, 'fitted');
    for (const h of r1.legs) {
      const over = overOf(h, S);
      assert.ok(Math.abs(over - r1.rest[h.id]) < tol, `${label} slope ${h.id} paw ${(over * 100).toFixed(1)} cm over it (standing ${(r1.rest[h.id] * 100).toFixed(1)})`);
    }
    assert.ok(F._gik.pitch > 0.05, `its body pitched up the slope (${F._gik.pitch.toFixed(2)})`);
    inRanges(F, key, label);
    // (a step up under its fore paws: a quarter of its legs' length)
    [F, pose] = make();
    const P = step(0.25 * legLenOf(F, pose));
    const r2 = standOn(F, P, pose);
    for (const h of r2.legs) {
      const over = overOf(h, P);
      assert.ok(Math.abs(over - r2.rest[h.id]) < tol, `${label} step ${h.id} paw ${(over * 100).toFixed(1)} cm over it (standing ${(r2.rest[h.id] * 100).toFixed(1)})`);
    }
    inRanges(F, key, label + ' (step)');
  });
}

test('the mouse is fitted too (the rules\' parted.kinds), not while it sniffs up on its hind legs', () => {
  assert.ok(GROUND_IK_RULES.parted.kinds.includes('mouse'));
  const [F, pose] = animal('mouse')();
  const { changed } = standOn(F, slope(15), pose);
  assert.ok(changed, 'fitted');
  inRanges(F, 'mouse', 'the mouse');
  const [G] = animal('mouse')();
  poseAnimal(G, { species: 'mouse', anim: 'sniff', speed: 0, p: [5, 0, 5] }, 0, 1 / 60);
  let n = 0;
  assert.equal(groundParted(G, { anim: 'sniff', speed: 0 }, (x, z) => (n++, slope(15).probe(x, z)), 1 / 60, 0), false);
  assert.equal(n, 0, 'no probe');
});

test('every quadruped\'s rig file has a range beside each of its leg joints', () => {
  // (the skinned beasts: <leg>0 a ball, <leg>1 and <leg>2 hinges about x)
  for (const sp of BEAST_SPECIES) {
    const J = rigOf(sp).jointRanges;
    assert.ok(J, `${sp}: jointRanges in its own rig file`);
    for (const leg of LEGS) {
      assert.equal(J[leg + '0']?.type, 'ball', `${sp} ${leg}0: a ball`);
      assert.ok(J[leg + '0'].cone > 0 && J[leg + '0'].cone < 1.6, `${sp} ${leg}0: its cone`);
      for (const i of [1, 2]) {
        const j = J[leg + i];
        assert.equal(j?.type, 'hinge', `${sp} ${leg}${i}: a hinge`);
        assert.deepEqual(j.axis, [1, 0, 0]);
        assert.ok(j.lower < 0 + 1e-9 && j.upper > 0 - 1e-9 && j.lower < j.upper, `${sp} ${leg}${i}: its rest inside [${j.lower}, ${j.upper}]`);
      }
    }
    for (const [l, r] of [['LF', 'RF'], ['LH', 'RH']]) for (const i of [0, 1, 2]) assert.deepEqual({ ...J[l + i] }, { ...J[r + i] }, `${sp}: ${r}${i} as ${l}${i}`);
  }
  // (the animals of parts: <leg>top and <leg>low hinges, <leg>paw its pitch and roll)
  for (const [key, file, id] of PARTED) {
    const J = rigOf(file, id).jointRanges;
    assert.ok(J, `${key}: jointRanges in ${file}.rig.json${id ? '#' + id : ''}`);
    for (const leg of LEGS) {
      for (const p of ['top', 'low']) {
        const j = J[leg + p];
        assert.equal(j?.type, 'hinge', `${key} ${leg}${p}: a hinge`);
        assert.ok(j.lower <= 0 && j.upper >= 0 && j.lower < j.upper, `${key} ${leg}${p}: its rest inside`);
      }
      const w = J[leg + 'paw'];
      assert.equal(w?.type, 'paw');
      assert.ok(w.pitch[0] < 0 && w.pitch[1] > 0 && w.roll[0] < 0 && w.roll[1] > 0, `${key} ${leg}paw: pitch and roll each way`);
    }
    // (the fore elbow folds the paw forward (−), the stifle back (+))
    assert.ok(J.LFlow.lower < -1 && J.LFlow.upper < 0.5, `${key}: the elbow folds forward`);
    assert.ok(J.LHlow.upper > 1 && J.LHlow.lower > -0.5, `${key}: the stifle folds back`);
  }
  // (by species: the elephant's legs stiffer than the deer's, the fox's the most supple; the lion stiffer than the leopard)
  const b1 = (s) => rigOf(s).jointRanges.LF1;
  assert.ok(b1('elephant').upper - b1('elephant').lower < b1('deer').upper - b1('deer').lower);
  assert.ok(b1('fox').lower <= b1('deer').lower);
  const top = (s) => rigOf(s).jointRanges.LFtop;
  assert.ok(top('lion').upper < top('leopard').upper);
});

test('a model\'s ranges come from its own rig file, not a shared table; a kind with none takes the fallback\'s, and says so', () => {
  // (the skinned beasts: each its own; the deer, the cattle and the fox no longer the horse's)
  for (const sp of BEAST_SPECIES) {
    const L = beastLimits(sp), J = rigOf(sp).jointRanges;
    assert.deepEqual(rangesFrom(sp), { rig: sp, own: true }, `${sp}: from its own file`);
    for (const leg of LEGS) {
      assert.equal(L[leg][0].cone, J[leg + '0'].cone);
      assert.deepEqual([L[leg][1].lo, L[leg][1].hi], [J[leg + '1'].lower, J[leg + '1'].upper], `${sp} ${leg}1`);
      assert.deepEqual([L[leg][2].lo, L[leg][2].hi], [J[leg + '2'].lower, J[leg + '2'].upper], `${sp} ${leg}2`);
    }
  }
  for (const sp of ['deer', 'cattle', 'fox']) assert.notDeepEqual(beastLimits(sp).F[1], beastLimits('horse').F[1], `${sp}: its elbow not the horse's`);
  // (the animals of parts: their own rig's)
  for (const [key, file, id] of PARTED) {
    const L = partedLimits(key), J = rigOf(file, id).jointRanges;
    assert.deepEqual(rangesFrom('parted:' + key), { rig: id && file === 'animals' ? `animals#${id}` : key, own: true }, `${key}: from its own rig`);
    for (const leg of LEGS) {
      assert.deepEqual(L[leg].top, [J[leg + 'top'].lower, J[leg + 'top'].upper]);
      assert.deepEqual(L[leg].low, [J[leg + 'low'].lower, J[leg + 'low'].upper]);
      assert.deepEqual(L[leg].paw, { pitch: J[leg + 'paw'].pitch, roll: J[leg + 'paw'].roll });
    }
  }
  assert.notDeepEqual(partedLimits('dog'), partedLimits('cat'), 'a dog\'s not the cat\'s');
  assert.notDeepEqual(partedLimits('lion'), partedLimits('tiger'));
  // (the rules keep no ranges of their own, only the fallbacks)
  const B = GROUND_IK_RULES.beasts.joints, Pt = GROUND_IK_RULES.parted;
  assert.equal(B.fore1, undefined);
  assert.equal(B.hind1, undefined);
  assert.equal(B.cone, undefined);
  assert.equal(Pt.joints, undefined);
  assert.equal(Pt.paw.pitch, undefined);
  assert.equal(Pt.paw.roll, undefined);
  // (a kind with no ranges of its own: the fallback's, marked so)
  assert.deepEqual(beastLimits('unicorn'), beastLimits(B.fallback));
  assert.deepEqual(rangesFrom('unicorn'), { rig: B.fallback, own: false });
  assert.deepEqual(partedLimits('wolverine'), partedLimits('cat'));
  assert.deepEqual(rangesFrom('parted:wolverine'), { rig: Pt.fallback, own: false });
});

test('the solver never bends a leg past its own joint\'s range (a steep slope, a high step)', () => {
  // (a deer and cattle on 28°: each joint within its own rig's range, or the clip's own)
  for (const sp of ['deer', 'cattle', 'fox', 'elephant']) {
    const F = buildBeast(sp, undefined, 1, { seed: 0.3 });
    assert.ok(F, `the ${sp}'s figure`);
    const a = { species: sp, anim: 'stand', speed: 0, p: [5, 0, 5], yaw: 0, pitch: 0 };
    const P = slope(28, [1, 0]);
    F.root.position.set(5, P.y(5, 5), 5);
    for (let i = 0; i < 40; i++) {
      poseBeast(F, a, i / 60, 1 / 60);
      F.root.updateMatrixWorld(true);
      groundBeast(F, a, P.probe, 1 / 60);
    }
    const L = beastLimits(sp);
    for (const id of LEGS) {
      const lim = L[id], c = F._gik.clip[id];
      const b0 = ball(F.b[id + '0'].quaternion), b1 = hinge(F.b[id + '1'].quaternion), b2 = hinge(F.b[id + '2'].quaternion);
      assert.ok(b0 <= Math.max(lim[0].cone, c[0]) + 1e-4, `${sp} ${id}0 ${b0.toFixed(2)} within its cone`);
      assert.ok(b1 >= Math.min(lim[1].lo, c[1]) - 1e-4 && b1 <= Math.max(lim[1].hi, c[1]) + 1e-4, `${sp} ${id}1 ${b1.toFixed(2)} within its own`);
      assert.ok(b2 >= Math.min(lim[2].lo, c[2]) - 1e-4 && b2 <= Math.max(lim[2].hi, c[2]) + 1e-4, `${sp} ${id}2 ${b2.toFixed(2)} within its own`);
    }
  }
  // (a dog, a cat and a lion on 30° and on a step of half their legs' length: held at their ranges, never past)
  for (const [label, make, key] of [['dog', dog, 'dog'], ['cat', animal('cat'), 'cat'], ['lion', animal('lion'), 'lion']]) {
    let [F, pose] = make();
    standOn(F, slope(30), pose);
    inRanges(F, key, label + ' 30°');
    [F, pose] = make();
    standOn(F, step(0.5 * legLenOf(F, pose)), pose);
    inRanges(F, key, label + ' step');
  }
});

test('fitted by the rung of detail, not a Graphics switch: on at the close rungs, off at the far ones', () => {
  const lod = GROUND_IK_RULES.lod;
  assert.ok(lod && Number.isInteger(lod.people) && Number.isInteger(lod.beasts) && Number.isInteger(lod.parted), 'the rungs in the rules');
  // (people: render/enemies.js's four levels; the animals: animalLod's three)
  for (const [family, far] of [['people', 3], ['beasts', 2], ['parted', 2]]) {
    assert.equal(feetFitAt(0, family), true, `${family}: on at the nearest rung`);
    assert.equal(feetFitAt(far, family), false, `${family}: off at the farthest rung (${far})`);
    for (let r = 0; r <= far; r++) assert.equal(feetFitAt(r, family), r <= lod[family], `${family} rung ${r}`);
    assert.equal(feetFitAt(null, family), false, 'no rung: none');
  }
  // (the Graphics setting no longer decides the feet: off or on, the rung does)
  for (const mode of ['off', 'on', 'auto']) {
    setGroundIKSetting(mode);
    assert.equal(feetFitAt(0, 'parted'), true, `${mode}: near, fitted`);
    assert.equal(feetFitAt(2, 'parted'), false, `${mode}: far, not`);
  }
  setGroundIKSetting('auto');
  // (a dog near is fitted; the same dog at a far rung is not probed at all)
  const S = slope(15);
  let [F, pose] = dog();
  assert.ok(standOn(F, S, pose, 0).changed, 'near: fitted');
  [F, pose] = dog();
  let n = 0;
  const far = standOn(F, { ...S, probe: (x, z) => (n++, S.probe(x, z)) }, pose, 2, 10);
  assert.equal(far.changed, false, 'far: the clip as it is');
  assert.equal(n, 0, 'far: no probe');
  // (a beast by its F.lodRung, as render/animals.js sets it)
  for (const [rung, want] of [[0, true], [2, false]]) {
    const B = buildBeast('deer', undefined, 1, { seed: 0.3 });
    B.lodRung = rung;
    const a = { species: 'deer', anim: 'stand', speed: 0, p: [5, 0, 5], yaw: 0, pitch: 0 };
    poseBeast(B, a, 0, 1 / 60);
    B.root.updateMatrixWorld(true);
    assert.equal(groundBeast(B, a, slope(15).probe, 1 / 60), want, `a deer at rung ${rung}`);
  }
});
