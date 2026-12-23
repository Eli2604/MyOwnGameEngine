// WP-E (FEAT-200, code-to-files): the drone camp's bastions and tents are library objects (props/military/*, made by
// scripts/makeCampFiles.mjs), the camp (models/droneCamp.js) lays them out by its radius and gate, their voxels hidden
// and drawn over by render/villageDrawing.js (kind 'camp', instanced), each copy tied to its voxels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScene } from '../src/models/voxelizer.js';
import { buildingRig, buildingDrawing, CAMP_FILES, BUILDING_FILES } from '../src/models/buildingFile.js';
import { campFile, campLayout } from '../src/models/droneCamp.js';
import { VillageDrawing } from '../src/render/villageDrawing.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { F_HIDDEN } from '../src/sim/world.js';

const camp = (params = {}, h = 0.5) => buildScene({ world: { size: [24, 10, 24], h }, objects: [{ type: 'droneCamp', params, x: 12, z: 12, rotation: 0 }] }).world;

test('the camp pieces are files: a HESCO cell, the command and crew tents (drawn parts with their looks, voxel parts hidden)', () => {
  for (const id of CAMP_FILES) {
    assert.ok(BUILDING_FILES.includes(id), `${id}: read before a scene`);
    const E = buildingRig(id);
    assert.ok(E, id);
    const tags = E.parts.map((p) => p.tags ?? []);
    assert.ok(tags.some((t) => t.includes('hidden')), `${id}: voxels`);
    assert.ok(tags.filter((t) => t.includes('drawn')).every((t) => t.some((x) => x.startsWith('look:'))), `${id}: each drawn part has its look`);
  }
  const B = buildingRig(CAMP_FILES[0]);
  assert.ok(Math.abs(B.shape.size[1] - 1.37) < 0.01, 'a MIL 1 cell is 1.37 m high');
  for (const n of ['Liner', 'Mesh', 'Fill top']) assert.ok(B.parts.some((p) => p.name.endsWith(n)), n);
  const T = buildingRig(CAMP_FILES[1]);
  for (const n of ['Canvas', 'Frame', 'Guy ropes', 'Windows', 'Door']) assert.ok(T.parts.some((p) => p.name.endsWith(n)), n);
});

test('the camp laid from them: a ring of cells with the gate open, the tents inside it, their voxels hidden (earth, canvas)', () => {
  const L = campLayout(9, 90);
  const cells = L.parts.filter((q) => q.inst === 'bastion');
  const n = Math.round((2 * Math.PI * 9) / 1.1);
  assert.ok(cells.length < n && cells.length >= n - 5, `${cells.length} cells of ${n}: the gate's gap`);
  // the gate east (+x): no cell there; one west
  assert.ok(!cells.some((q) => q.at[0] > 8.5 && Math.abs(q.at[2]) < 1.5));
  assert.ok(cells.some((q) => q.at[0] < -8.5 && Math.abs(q.at[2]) < 1));
  assert.equal(L.parts.filter((q) => q.inst === 'commandTent').length, 1);
  assert.equal(L.parts.filter((q) => q.inst === 'crewTent').length, 2);
  // the tents (with their stakes) clear of the cells' inner faces
  const shape = (id) => buildingRig(id).shape;
  for (const q of L.parts.filter((x) => x.inst !== 'bastion')) {
    const S = shape(q.object);
    const yaw = (q.rot[1] * Math.PI) / 180;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = (sx * S.size[0]) / 2, z = (sz * S.size[2]) / 2;
      const wx = q.at[0] + Math.cos(yaw) * x + Math.sin(yaw) * z, wz = q.at[2] - Math.sin(yaw) * x + Math.cos(yaw) * z;
      assert.ok(Math.hypot(wx, wz) < 9 - 0.55, `${q.name}: its corner at ${Math.hypot(wx, wz).toFixed(2)} m`);
    }
  }
  // built: the earth anchored and hidden, the canvas hidden fabric as wet as the camp says
  const w = camp({ tentMoisture: 0.2 });
  let soil = 0, fabric = 0, wet = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.mat[i] === MAT.soil && w.flags[i] & F_HIDDEN) soil++;
    if (w.mat[i] === MAT.fabric && w.flags[i] & F_HIDDEN) (fabric++, (wet += w.moist?.[i] ?? 0));
  }
  assert.ok(soil >= cells.length * 6, `earth ${soil} voxels`);
  assert.ok(fabric > 300, `canvas ${fabric} voxels`);
  assert.ok(!w.moist || wet / fabric > 0.15, 'the canvas as wet as the camp says');
  assert.ok(MATERIALS[MAT.fabric]);
  // the drawing: its file's instances, one draw a piece's part, each copy tied to its voxels
  const pr = w.props.find((p) => p.type === 'village' && p.kind === 'camp');
  assert.ok(pr, 'a camp drawing');
  const D = buildingDrawing(pr.params.file, {});
  assert.equal(D.insts.filter((q) => q.inst.startsWith('bastion')).length / 4, cells.length, 'a bastion: its liner, top, mesh and coils');
  const d = new VillageDrawing(pr, w);
  assert.ok(d.stats.instanced >= 4 + 6 + 6, `${d.stats.instanced} instanced meshes`);
  assert.ok(d.stats.drawCalls < 30, `${d.stats.drawCalls} draws`);
  assert.ok(d.parts.list.every((q) => !q.state.gone), 'all standing');
});

test('the camp file is made again for another radius or gate (and once a pair)', () => {
  const a = campFile(9, 90), b = campFile(12, 180);
  assert.notEqual(a, b);
  assert.equal(campFile(9, 90), a);
  const D = buildingDrawing(b, {});
  const cells = D.insts.filter((q) => q.inst.startsWith('bastion')).length / 4;
  assert.ok(cells > Math.round((2 * Math.PI * 9) / 1.1), `${cells} cells round 12 m`);
});
