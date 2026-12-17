import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { CatapultRenderer, CATAPULT_OBJECTS } from '../src/render/catapult.js';
import { campPowerDrawing } from '../src/render/campPower.js';
import { explode } from '../src/sim/explosions.js';

await loadObjectFiles([...CATAPULT_OBJECTS, 'buildings/drone-camp-ground', 'vehicles/air/drone']);

const hiddenOf = (w, owner) => {
  let n = 0, all = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] !== owner) continue;
    all++;
    if (w.flags[i] & F_HIDDEN) n++;
  }
  return { n, all };
};

/** The drawn file's box in the world (its group under a parent placed as the renderer places it). */
const boxOf = (o) => {
  o.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(o);
};

test('the catapult frame drawn from its file over its hidden voxels, where they are', () => {
  const sim = createSimulation({ world: { size: [20, 8, 20], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, objects: [{ type: 'catapult', params: { crew: false }, x: 10, z: 10, rotation: 90 }] });
  const w = sim.world;
  const C = w.catapults[0];
  const R = new CatapultRenderer(new THREE.Group());
  R.setWorld(w);
  const it = R.items[0];
  assert.ok(it.frame.built, 'its frame from its file');
  const { n, all } = hiddenOf(w, C.owner);
  assert.ok(n > all * 0.7, `its frame's voxels hidden (${n} of ${all}; the brazier's shown)`);
  // the file over its voxels: the frame's bounds those of its hidden voxels, within a voxel
  const b = boxOf(R.group);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] !== C.owner || !(w.flags[i] & F_HIDDEN)) continue;
    const c = w.center(...w.coords(i));
    if (Math.hypot(c[0] - C.pile[0], c[2] - C.pile[2]) < 1.2) continue; // (the pile: drawn as bolts)
    for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], c[a])), (hi[a] = Math.max(hi[a], c[a]));
  }
  const f = new THREE.Box3().setFromObject(it.frame.group);
  for (let a = 0; a < 3; a++) {
    assert.ok(Math.abs(f.min.getComponent(a) - lo[a]) < 0.35 && Math.abs(f.max.getComponent(a) - hi[a]) < 0.35, `axis ${a}: file ${f.min.getComponent(a).toFixed(2)}..${f.max.getComponent(a).toFixed(2)}, voxels ${lo[a].toFixed(2)}..${hi[a].toFixed(2)}`);
  }
  void b;
  // a blast at it: the file gives way where its voxels went
  explode(sim, [C.pivot[0], 0.6, C.pivot[2]], 4e5, { name: 'shell' });
  for (let k = 0; k < 20; k++) sim.step(sim.dt);
  R.update(1);
  R.update(2);
  assert.ok(it.frame.dropped > 0, 'its frame drawn open where it was hit');
});

test('the drone camp ground drawn from its file at its defaults; of other params its voxels', () => {
  const camp = (params) => createSimulation({ world: { size: [24, 10, 24], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, objects: [{ type: 'droneCamp', params, x: 12, z: 12 }] });
  const sim = camp({});
  const w = sim.world;
  const pr = w.props.find((p) => p.type === 'droneCamp');
  assert.ok(pr.drawn);
  const d = campPowerDrawing(pr, w);
  assert.ok(d.ground.built, 'its ground from its file');
  const { n, all } = hiddenOf(w, pr.owner);
  assert.ok(n > all * 0.9, `its voxels hidden (${n} of ${all})`);
  assert.equal(d.ground.dropped, 0);
  const other = camp({ radius: 7 });
  const q = other.world.props.find((p) => p.type === 'droneCamp');
  assert.ok(!q.drawn);
  const d2 = campPowerDrawing(q, other.world);
  assert.ok(!d2.ground.built, 'not drawn from the file');
  const h2 = hiddenOf(other.world, q.owner);
  assert.ok(h2.n < h2.all * 0.2, `its voxels shown (${h2.n} hidden of ${h2.all}: the mast's and the poles')`);
});
