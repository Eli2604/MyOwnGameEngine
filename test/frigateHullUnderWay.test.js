import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENARIOS, cloneScene, zoneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { FrigateDrawing, frigateParts } from '../src/render/frigate.js';
import { getUnderWay } from '../src/vehicles/ship/frigateWorld.js';

/*
 * FEAT-241 (2): the ship leaving for open water lost her hull's planking at the bow and stern. Her hull's drawing
 * follows her voxels at her berth (render/frigate.js FrigateHullDrawing); under way they are taken up
 * (frigateWorld.js getUnderWay). The drawing was told so (render/frigateSail.js) only after it had been brought
 * up to them that frame: a fifth of her parts found their voxels gone and were taken away for good.
 */

test('getting under way: none of her hull\'s parts lost with her voxels; far off her hull still drawn whole, its bounds round it', async () => {
  await frigateParts();
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  const w = sim.world;
  sim.step(sim.dt);
  const F = w.frigates[0];
  const d = new FrigateDrawing(F.pr, w);
  new THREE.Group().add(d.group);
  for (let k = 0; k < 10; k++) d.update(0.05);
  assert.ok(d.hull.bound, 'tied to her voxels at her berth');
  const parts = d.hull.parts.list;
  assert.ok(parts.length > 1000);
  assert.equal(parts.filter((p) => p.state.gone).length, 0);
  assert.ok(getUnderWay(sim, F));
  for (const dt of [0.05, 0.25, 0.05]) d.update(dt);
  assert.equal(d.hull.bound, false, 'no longer following her voxels');
  const gone = parts.filter((p) => p.state.gone);
  assert.equal(gone.length, 0, `${gone.length} parts lost getting under way (${[...new Set(gone.map((p) => p.name))].slice(0, 6)})`);
  // under way and far off (the ship's lowest level): every hull mesh but the fine detail drawn, every vertex in its bounds
  for (let k = 0; k < 20; k++) {
    sim.step(sim.dt);
    d.update(0.05);
  }
  d.setLevel(2);
  for (const m of d.hull.meshes) {
    if (!m.userData.detail) assert.ok(m.visible, `${m.name} drawn far off`);
    const g = m.geometry;
    if (m.isInstancedMesh) continue;
    g.computeBoundingSphere();
    const S = m.boundingSphere ?? g.boundingSphere;
    const P = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i += 7) assert.ok(S.distanceToPoint(v.fromBufferAttribute(P, i)) < 1e-3, `${m.name}: a vertex outside its bounds`);
  }
  assert.equal(parts.filter((p) => p.state.gone).length, 0);
});
