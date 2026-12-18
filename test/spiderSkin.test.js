import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { seedSim, seedRandom } from '../src/sim/rng.js';
import { GiantSpiderRenderer, LEG_SLOTS, SPIDER_FIGURE } from '../src/render/giantSpider.js';
import { partFigure } from '../src/render/partFigures.js';

// FEAT-208 (c), PLAN3 HM: the giant spider's legs a skeleton, a bone a segment (8 legs × 4, the palps 2 × 2), drawn as
// one skinned mesh (was an InstancedMesh a kind of segment); each bone from its joint to the next as the sim solves
// them. (scripts/creatureFigures/cmpSpiderSkin.mjs: every vertex within 0.55 µm of the instances'.)
test('its legs one skinned mesh on a bone a segment, each from the joint to the next', () => {
  partFigure(SPIDER_FIGURE);
  seedSim(5);
  seedRandom(5);
  const sim = createSimulation({ world: { size: [26, 12, 24], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'giantSpider', params: { cocoons: 0, lair: false, state: 'ground', seed: 3 }, x: 9.5, z: 10.2, y: 'auto' }] });
  const R = new GiantSpiderRenderer(new THREE.Group());
  for (let k = 0; k < 40; k++) sim.step(sim.dt);
  const S = sim.world.giantSpiders[0];
  S.goal = [18, S.p[1], 18];
  S.state = 'hunt';
  for (let k = 0; k < 30; k++) sim.step(sim.dt);
  const eye = new THREE.Vector3(S.p[0] + 6, S.p[1] + 2, S.p[2]);
  R.update(sim.world, 1, sim.dt, eye);
  const it = [...R.items.values()][0];
  assert.ok(it.legs.isSkinnedMesh && it.skeleton.bones.length === 36 && LEG_SLOTS.length === 36);
  // (a femur: from the coxa's end to the knee, a tibia from the knee to the ankle)
  const p = new THREE.Vector3(), y = new THREE.Vector3();
  S.legs.forEach((L, j) => {
    for (const [s, a, b] of [[1, L.coxa, L.knee], [2, L.knee, L.ankle], [3, L.ankle, L.foot]]) {
      const M = it.bones[j * 4 + s].matrixWorld;
      p.setFromMatrixPosition(M);
      y.setFromMatrixColumn(M, 1);
      assert.ok(p.distanceTo(new THREE.Vector3(...a)) < 1e-6 && y.distanceTo(new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])) < 1e-6, `leg ${j} segment ${s}`);
    }
  });
  // (its draws near: the carapace's and the abdomen's shells, the chelicerae, the fangs, the eyes, the legs: 6, were 9)
  assert.equal(it.stats.calls, 6);
  R.update(sim.world, 1.1, sim.dt, new THREE.Vector3(S.p[0] + 80, S.p[1] + 2, S.p[2]));
  assert.equal(it.legs.geometry, R.shared.legSkin[1], 'far: the lighter legs');
  assert.equal(it.stats.calls, 3);
});
