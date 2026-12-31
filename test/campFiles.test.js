// WP-E (FEAT-200, code-to-files): the drone camp's bastions and tents are library objects (props/military/*, made by
// git e0001b44:scripts/makeCampFiles.mjs), the camp lays them out by its radius and gate (since FEAT-485, WP-AUDITPORT2: its layout
// file props/military/drone-camp under library/models/droneCamp.json), their voxels hidden and drawn over by
// render/villageDrawing.js (kind 'camp', instanced), each copy tied to its voxels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScene } from '../src/models/voxelizer.js';
import { buildingRig, buildingDrawing, CAMP_FILES, CAMP_LAYOUT, BUILDING_FILES } from '../src/models/buildingFile.js';
import { layoutParts, layoutContext } from '../src/rig/rigLayout.js';
import { VillageDrawing } from '../src/render/villageDrawing.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { F_HIDDEN } from '../src/sim/world.js';

/** The camp file laid for a radius, gate, drones and jammers: its parts as the old campLayout gave them ({ object, inst, name, at, rot (°) }). */
const campCtx = (radius, gate, drones = 4, jammers = 2) => layoutContext(buildingRig(CAMP_LAYOUT).params, { radius, gate, drones, jammers });
const campLayout = (...a) => ({ parts: layoutParts(buildingRig(CAMP_LAYOUT), campCtx(...a)).map((q) => ({ ...q, at: q.position, rot: q.rotation.map((r) => (r * 180) / Math.PI) })) });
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
  for (const q of L.parts.filter((x) => x.inst === 'commandTent' || x.inst === 'crewTent')) {
    const S = shape(q.object);
    // (its turn about y from its matrix: a turn past 90° reads as x and z turned by 180° in Euler angles)
    const yaw = Math.atan2(q.matrix[8], q.matrix[0]);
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
  assert.equal(pr.params.file, CAMP_LAYOUT);
  const D = buildingDrawing(pr.params.file, pr.params.ctx);
  assert.equal(D.insts.filter((q) => q.inst.startsWith('bastion')).length / 4, cells.length, 'a bastion: its liner, top, mesh and coils');
  const d = new VillageDrawing(pr, w);
  assert.ok(d.stats.instanced >= 4 + 6 + 6, `${d.stats.instanced} instanced meshes`);
  // (a draw a piece's drawn part, instanced over the camp: the bastion 4, the tents 12, the small pieces 14)
  assert.ok(d.stats.drawCalls <= 32, `${d.stats.drawCalls} draws`);
  assert.ok(d.parts.list.every((q) => !q.state.gone), 'all standing');
});

test('the camp file laid again for another radius or gate (one file, FEAT-485)', () => {
  const D = buildingDrawing(CAMP_LAYOUT, campCtx(12, 180));
  const cells = D.insts.filter((q) => q.inst.startsWith('bastion')).length / 4;
  assert.ok(cells > Math.round((2 * Math.PI * 9) / 1.1), `${cells} cells round 12 m`);
});

test('WP-E: the camp small pieces are files too (desk, pads, mast foot, jammers, panel, poles, sandbags), laid at the old prims spots', () => {
  const small = CAMP_FILES.slice(3);
  assert.equal(small.length, 7);
  for (const id of small) assert.ok(buildingRig(id)?.layout?.points?.origin, `${id}: its maker's origin`);
  const L = campLayout(9, 90, 4, 3);
  const count = (inst) => L.parts.filter((q) => q.inst === inst).length;
  assert.equal(count('desk'), 1);
  assert.equal(count('pad'), 4);
  assert.equal(count('jammer'), 3);
  assert.equal(count('lampPole'), 4);
  for (const k of ['mast', 'panel', 'sandbags']) assert.equal(count(k), 1, k);
  // the camp built: the old prims' materials there (the desk's wood, the pads' concrete, the sandbags' sand), all hidden,
  // the desk's top at the old box (0.7 to 0.78 m over the ground, x 2.2 to 3.0)
  const w = camp({ jammers: 3 }, 0.1);
  const h = w.h;
  let wood = 0, sand = 0, shown = 0, topOk = true;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    const m = w.mat[i];
    if (m !== MAT.wood && m !== MAT.quarrySand && m !== MAT.concrete) continue;
    if (!(w.flags[i] & F_HIDDEN)) shown++;
    if (m === MAT.quarrySand) sand++;
    if (m === MAT.wood) {
      wood++;
      const y = (Math.floor(i / w.nx) % w.ny) * h;
      if (y < 0.6 || y > 0.8) topOk = false;
    }
  }
  assert.ok(wood > 100 && topOk, `the desk's top: ${wood} voxels`);
  assert.ok(sand >= 500 && sand <= 800, `sandbags: ${sand} voxels`);
  assert.equal(shown, 0, 'drawn by their files, not as voxels');
  const pr = w.props.find((p) => p.type === 'village' && p.kind === 'camp');
  assert.deepEqual(pr.params.ctx, { radius: 9, gate: 90, gateGap: 2.2, drones: 4, jammers: 3, kit: true });
});
