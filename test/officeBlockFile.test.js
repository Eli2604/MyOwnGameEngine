// The office block from its file (FEAT-200, PLAN3 HI group 5: buildings/office-block, world/gen/building/officeBlockDesign.js):
// its points the plan's, its door named, locked and styled from its `door` point, its furniture its layout's pieces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_BLOCK, OFFICE_BLOCK_FILE, doorsOf } from '../src/models/officeBlockFile.js';
import { OFFICE_PLAN, officeWindows, planDoors } from '../src/world/gen/building/officeBlockDesign.js';
import { buildingRig, buildingFurniture } from '../src/models/buildingFile.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';

const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-3);

test('its file’s points and spaces are its plan’s (what the office scene and script read)', () => {
  assert.ok(buildingRig(OFFICE_BLOCK_FILE), 'the file is read');
  assert.deepEqual(OFFICE_BLOCK.vents, OFFICE_PLAN.vents);
  assert.ok(near(OFFICE_BLOCK.labDoor, OFFICE_PLAN.labDoor) && near(OFFICE_BLOCK.entrance, OFFICE_PLAN.entrance) && near(OFFICE_BLOCK.desk, OFFICE_PLAN.desk));
  assert.deepEqual(OFFICE_BLOCK.rooms, OFFICE_PLAN.rooms);
  const W = officeWindows();
  assert.equal(OFFICE_BLOCK.windows.length, W.length);
  OFFICE_BLOCK.windows.forEach((q, i) => assert.ok(near([q.x, q.y, q.z, q.w, q.h, q.rot], [W[i].x, W[i].y, W[i].z, W[i].w, W[i].h, W[i].rot]), `window ${i}`));
  const D = planDoors();
  assert.equal(doorsOf().length, D.length);
  doorsOf().forEach((d, i) => assert.ok(d.along === D[i].along && d.storey === D[i].storey && near([d.x, d.z, d.w, d.y0], [D[i].x, D[i].z, D[i].w, D[i].y0]), `opening ${i}`));
});

test('built from its file: the lab’s locked security door, its parts’ materials, the timber floor, its furniture when furnished', () => {
  const sim = createSimulation({ name: 'office', world: { size: [30, 10, 18], h: 0.25 }, noFire: true, objects: [{ type: 'officeBlock', params: { furnished: true }, x: 15, z: 9, y: 'auto' }] });
  const w = sim.world;
  assert.equal(w.doors.length, 1);
  const d = w.doors[0];
  assert.equal(d.name, 'Lab door');
  assert.ok(d.locked && d.style === 'security' && d.voxels.length > 0, 'locked, a security door, its voxels');
  const seen = new Set();
  for (let k = 0; k < w.solidCount; k++) seen.add(w.mat[w.solids[k]]);
  for (const m of ['concrete', 'plaster', 'steel', 'wood']) assert.ok(seen.has(MAT[m]), m);
  // the upper floor: timber (its boards over its battens), the slab under it concrete (the ground's top 0.25, as the office scene's)
  const u = OFFICE_BLOCK.floors[1] + 0.25;
  assert.equal(w.mat[w.voxelAt(15.1, u - 0.1, 9.1)], MAT.wood, 'a timber floor upstairs');
  assert.equal(w.mat[w.voxelAt(15.1, u - 0.4, 9.1)], MAT.concrete, 'on a concrete slab');
  // the outer walls one voxel (25 cm) on this grid, painted
  const fin = [];
  for (let k = 0; k < w.solidCount; k++) if (w.finish?.[w.solids[k]]) fin.push(k);
  assert.ok(fin.length > 6000, `its walls painted (${fin.length})`);
  const kinds = new Set(w.furniture.map((f) => f.kind));
  for (const k of ['labBench', 'labShelf', 'flask', 'beaker', 'reagent', 'monitor', 'desk', 'chair', 'wardrobe']) assert.ok(kinds.has(k), k);
  assert.equal(w.furniture.length, 146);
  assert.equal(buildingFurniture(OFFICE_BLOCK_FILE, {}).length, 0, 'none unless furnished');
});
