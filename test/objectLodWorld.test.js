import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { ModelStore, modelStore } from '../src/objects/modelStore.js';
import { saveDesign, startMesh, saveLod } from '../src/objects/library.js';
import { unregisterEntry, libraryEntries, normalizeEntry } from '../src/objects/modelLibrary.js';
import { PropsRenderer } from '../src/render/props.js';
import { lod } from '../src/render/lod.js';
import { F_HIDDEN } from '../src/sim/world.js';

installFakeDom();

const settle = async (ok, ms = 4000) => {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
};
const trisOf = (drawing) => drawing.drawn.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3, 0);
const shown = (drawing) => [0, 1, 2].map((k) => drawing.groups[k]?.visible ?? false);

test('the world renderer loads LOD levels and switches them by screen size; collision and hit zones do not change', async () => {
  const S = new ModelStore();
  const E0 = await saveDesign(S, startMesh('sphere'), { name: 'LOD sphere' });
  const zone = { id: 'core', name: 'Core', shape: 'sphere', center: [0, 0.5, 0], size: [0.5, 0.5, 0.5], multiplier: 2, hp: 50, effect: 'none' };
  const E = await S.save(normalizeEntry({ ...E0, hitZones: [zone], kg: 7 }));
  const R = await saveLod(S, E.id, { count: 2, thresholds: [80, 30] });
  const shape = JSON.stringify(R.shape), collision = JSON.stringify(R.collision), zones = JSON.stringify(R.hitZones);
  assert.equal(R.lod.levels.length, 2);
  const fullTris = R.shape.tris;
  const lv1Tris = R.lod.levels[0].triangles, lv2Tris = R.lod.levels[1].triangles;
  assert.ok(lv2Tris < lv1Tris && lv1Tris < fullTris, 'the levels are simpler');

  // the shared library and a world with hidden voxels under the object
  const shared = modelStore();
  for (const f of await S.files(R.id)) await shared.db.put('files', `${R.id}/${f.name}`, f.data);
  await shared.save(R);
  const { MAT } = await import('../src/sim/materials.js');
  const material = R.parts?.[0]?.material ?? 'sandstone';
  const world = {
    solidCount: 1,
    solids: [0],
    mat: [MAT[material] ?? Object.values(MAT)[0]],
    flags: [F_HIDDEN],
    coords: () => [0, 0, 0],
    center: () => [0, 0.5, 0],
    h: 0.05,
    heaters: [],
    lines: [],
    debris: [],
    pieceOf: new Map(),
    char: [0],
    temp: [0],
    skin: [0],
  };
  const worldState = JSON.stringify({ mat: world.mat, flags: world.flags, solids: world.solids });

  const scene = new THREE.Scene();
  const props = new PropsRenderer(scene);
  const pr = { type: 'statueMesh', imported: R.id, p: [0, 0, 0], materials: [material], radius: 3 };
  world.props = [pr];
  props.world = world;
  props.drawings = [];
  props.lodItems = [];
  props.place(pr);
  const it = props.lodItems[0];
  const d = it.o.userData.drawing;
  assert.ok(d, 'a StatueDrawing draws the object');
  await settle(() => d.ready && d.drawnByLevel[0]);
  assert.equal(trisOf(d), fullTris, 'level 0 starts with the full mesh');
  assert.deepEqual(shown(d), [true, false, false], 'only the full level is shown');

  // far away: a small screen size picks level 2; its file loads and becomes the drawn mesh
  lod.begin([0, 0, 100], 1000);
  props.updateLod();
  const farSize = it.state.size;
  assert.ok(farSize > 0 && farSize < R.lod.thresholds[1], `small on screen (${farSize.toFixed(2)} px)`);
  await settle(() => d.active === 2 && d.drawnByLevel[2]);
  assert.equal(d.wantLod, 2);
  assert.equal(trisOf(d), lv2Tris, 'level 2 mesh is drawn');
  assert.deepEqual(shown(d), [false, false, true], 'only the level 2 group is shown');

  // near: a large screen size goes back to the full mesh
  lod.begin([0, 0, 1], 1000);
  props.updateLod();
  assert.ok(it.state.size > R.lod.thresholds[0], `large on screen (${it.state.size.toFixed(2)} px)`);
  assert.equal(d.active, 0, 'switches back to level 0 by screen size');
  assert.deepEqual(shown(d), [true, false, false], 'only the full mesh is shown');
  assert.equal(trisOf(d), fullTris);

  // middle distance: a screen size halfway between the thresholds picks level 1
  lod.begin([0, 0, 100 * (farSize / 50)], 1000);
  props.updateLod();
  assert.ok(Math.abs(it.state.size - 50) < 1 && it.state.size > R.lod.thresholds[1] && it.state.size < R.lod.thresholds[0], `mid size ${it.state.size.toFixed(2)} px`);
  await settle(() => d.active === 1);
  assert.equal(d.wantLod, 1);
  assert.equal(trisOf(d), lv1Tris, 'level 1 mesh is drawn');
  assert.deepEqual(shown(d), [false, true, false], 'only the level 1 group is shown');

  // collision, shape and hit zones stay those of the full object
  const after = await S.get(R.id);
  assert.equal(JSON.stringify(after.shape), shape, 'shape and collision cells unchanged');
  assert.equal(JSON.stringify(after.collision), collision, 'collision settings unchanged');
  assert.equal(JSON.stringify(after.hitZones), zones, 'hit zones unchanged');
  assert.equal(JSON.stringify({ mat: world.mat, flags: world.flags, solids: world.solids }), worldState, 'simulation voxels unchanged');
  for (const e of libraryEntries()) unregisterEntry(e.id);
  await S.remove(R.id);
});
