import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildAnimal, mergeCreature, poseAnimal, animalFiguresReady } from '../src/render/animals.js';
import { bonesOf, ikHandles, saveClip, removeClip, clipFor, _resetClipCache } from '../src/rig/beastClips.js';
import { animalPoser } from '../src/rig/standIn.js';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

// FEAT-208 (c), PLAN3 HM: a bird's hand a bone a ray (render/animals.js birdBones), the hand's panel skinned on them
// (each station's vertices its ray's), bent up under the air on the downstroke; its wings keyable, a 'wingbeat' clip
// played by the wingbeat's phase. (scripts/creatureFigures/cmpBirdRays.mjs: with the bend off every vertex where the
// rigid hand had it.)
const world = (F) => {
  F.root.updateMatrixWorld(true);
  const m = F.merged.find((q) => q.material.userData?.feather || q.geometry.attributes.aFeat);
  m.skeleton.update();
  const v = new THREE.Vector3();
  return { m, at: (j) => m.getVertexPosition(j, v).applyMatrix4(m.matrixWorld).clone() };
};

test('its hand a bone a ray, the panel on them, bent up on the downstroke', async () => {
  await animalFiguresReady(['crow']);
  const F = buildAnimal('crow', undefined, 1, {});
  mergeCreature(F);
  const w = F.wings[0];
  assert.equal(w.rays.length, 11);
  const B = bonesOf(F);
  for (const n of ['shoulderL', 'handL', 'rayL0', 'rayL10', 'shoulderR', 'rayR10', 'body', 'head', 'tail']) assert.ok(B[n], n);
  // (each ray under the one before, from the hand's panel)
  assert.equal(w.rays[0].parent, w.handM);
  for (let i = 1; i < 11; i++) assert.equal(w.rays[i].parent, w.rays[i - 1]);
  // (its wings as chains in the Rig, shoulder to tip)
  const H = ikHandles(F).filter((h) => /^wing/.test(h.id));
  assert.deepEqual(H.map((h) => h.id), ['wingL', 'wingR']);
  assert.equal(H[0].end, w.rays[10]);
  // the downstroke (the beat's phase past its top): the tip above where the rigid hand has it
  const { m } = world(F);
  const SI = m.geometry.attributes.skinIndex;
  const tipBone = m.skeleton.bones.indexOf(w.rays[10]);
  const tips = [];
  for (let j = 0; j < SI.count; j++) if (SI.getX(j) === tipBone) tips.push(j);
  assert.ok(tips.length >= 5, 'the tip station on its ray');
  const d = { species: 'crow', anim: 'flap', air: true, speed: 8, p: [0, 0, 0], yaw: 0 };
  F.phase = 0.5; // (cos(2π·phase) = −1: the downstroke's middle)
  poseAnimal(F, d, 1, 0);
  const bent = world(F);
  const yBent = tips.reduce((s, j) => s + bent.at(j).y, 0) / tips.length;
  for (const r of w.rays) r.rotation.set(0, 0, 0);
  const rigid = world(F);
  const yRigid = tips.reduce((s, j) => s + rigid.at(j).y, 0) / tips.length;
  assert.ok(yBent > yRigid + 0.005, `bent up: ${yBent} vs ${yRigid}`);
  // on the ground the hand is rigid
  poseAnimal(F, { species: 'crow', anim: 'stand', speed: 0, p: [0, 0, 0], yaw: 0 }, 2, 0.05);
  for (const r of w.rays) assert.equal(r.rotation.z, 0);
});

test('a wingbeat clip plays on its wings by the wingbeat’s phase', async () => {
  await animalFiguresReady(['crow']);
  const F = buildAnimal('crow', undefined, 1, {});
  mergeCreature(F);
  _resetClipCache();
  // (the left shoulder raised high at the clip's middle, layered over the beat)
  const up = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.2).toArray();
  const zero = [0, 0, 0, 1];
  saveClip(F.clipKey, { id: 'wingbeat', len: 1, loop: true, blend: 'layer', weight: 1, keys: [{ t: 0, q: { shoulderL: zero } }, { t: 0.5, q: { shoulderL: up } }, { t: 1, q: { shoulderL: zero } }] });
  try {
    assert.ok(clipFor(F.clipKey, 'wingbeat'));
    const d = { species: 'crow', anim: 'flap', air: true, speed: 8, p: [0, 0, 0], yaw: 0 };
    // (its phase after the step 0.5: the clip's middle whatever the world's time)
    for (const t of [3.1, 17.4]) {
      F.phase = 0.5;
      poseAnimal(F, d, t, 0);
      assert.ok(F.wings[0].shoulder.quaternion.angleTo(new THREE.Quaternion(...up)) < 0.03, `at t ${t}`); // (its keys kept to 4 places)
    }
    F.phase = 0;
    poseAnimal(F, d, 3.1, 0);
    assert.ok(F.wings[0].shoulder.quaternion.angleTo(new THREE.Quaternion()) < 0.03);
  } finally {
    removeClip(F.clipKey, 'wingbeat');
    _resetClipCache();
  }
});

test('in the Rig a bird flies on the spot: its wings beat', async () => {
  await animalFiguresReady(['crow']);
  const F = buildAnimal('crow', undefined, 1, {});
  mergeCreature(F);
  const pose = animalPoser(F, 'crow', 0.3, poseAnimal);
  const q0 = F.wings[0].shoulder.quaternion.clone();
  let most = 0;
  for (let k = 0; k < 20; k++) {
    pose({ anim: 'fly', speed: 0 }, k / 30, 1 / 30);
    most = Math.max(most, F.wings[0].shoulder.quaternion.angleTo(q0));
  }
  assert.ok(F.flapping && most > 0.3, `beating: ${most}`);
});
