import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CetaceanRenderer, cetaceanLook, cetWaveAt, CET_BONES } from '../src/render/cetaceans.js';
import { SeaLifeRenderer, RAY_SEGS, SEA_TUNING } from '../src/render/seaLife.js';
import { seaPoses } from '../scripts/creatureFigures/seaGolden.mjs';

// FEAT-208 (c), PLAN3 HM: the dolphins and the whales on a spine of bones carrying their swimming wave (was the vertex
// shader's): a whale one skinned draw (its pectorals on their pivots' bones; were three), the nearest dolphins on
// skeletons of their own, the rest of the pod one instanced draw; the rays' wings on bones, all the rays one skinned draw.
// (scripts/creatureFigures/cmpCetaceanSkin.mjs, cmpRaySkin.mjs: against the shaders' waves.)
test('a whale and the nearest dolphins on their spines, the wave on the bones', async () => {
  await cetaceanLook('dolphin');
  await cetaceanLook('whale');
  const R = new CetaceanRenderer(new THREE.Group());
  const ds = [0, 1, 2, 3, 4].map((i) => ({ p: [i * 3, -2, 0], yaw: 0, pitch: 0, roll: 0, len: 2.6, ph: 1 + i, amp: 1, turnRate: 0 }));
  const wh = { p: [80, -6, 0], yaw: 0, pitch: 0, roll: 0, len: 14, ph: 2, mode: 'swim', arch: 0.5, pec: 0 };
  const world = { time: 0, marine: { pods: [{ c: [6, -2, 0], n: 5, members: ds }], whales: [wh] }, splashFx: [] };
  R.update(world, 0, 1 / 30, new THREE.Vector3(0, 0, 4));
  const W = R.whales.get(wh);
  assert.ok(W.mesh.isSkinnedMesh && W.root.children.filter((o) => o.isMesh).length === 1, 'one draw a whale');
  assert.equal(W.mesh.skeleton.bones.length, CET_BONES + 2);
  assert.equal(W.b.pecL.parent.isBone, true, 'a pectoral under the spine');
  // (the tail's bone where the wave has it: the shader's cDyF at its aS)
  const tail = W.bones[CET_BONES - 1], [, dy] = cetWaveAt(1.04, [2, 0.8, 0, 0.5]);
  assert.ok(Math.abs(tail.position.y - dy) < 1e-9);
  // (the nearest three skinned, the other two instanced)
  assert.equal(R.stats.dolphinsSkinned, 3);
  assert.equal(R.dolphins.count, 2);
  assert.deepEqual(R.near.map((D) => D.root.position.x), [0, 3, 6]);
});

test('the rays: their wings on bones, all of them one skinned mesh', async () => {
  let r = null;
  await seaPoses(SeaLifeRenderer, 12, (x) => (r = x));
  const { mesh, rays } = r.rays;
  assert.ok(mesh.isSkinnedMesh && rays.length >= 1);
  assert.equal(mesh.skeleton.bones.length, rays.length * (2 * RAY_SEGS + 1));
  const F = rays[0];
  // (its wing's tip where the ripple has it at its phase)
  const R = SEA_TUNING.ray, tip = F.b['wingL' + RAY_SEGS], x = tip.userData.x0;
  assert.ok(Math.abs(tip.position.y - Math.sin(F.ph - x * R.rippleWave) * R.rippleAmp * x * x) < 1e-9);
  assert.ok(F.b.wingR1 && F.b.ray0);
});
