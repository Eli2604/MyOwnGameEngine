// The city's buildings from files (FEAT-200, FEAT-205, PLAN3 HI: world/gen/city/cityBuildingDesign.js writes one a parameter
// set, its storeys' modules stored once as pieces shared by every set in buildings/city/parts/; library/models/cityBuilding.json
// builds only from it): its doors, furniture and rooms its plan's, its pieces shared, a band of a tall one's floors in
// its place, no fabric made in code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { MODELS } from '../src/models/index.js';
import { cityBuildingDesign, cityBuildingFileFor, cityBuildingFileId, CITY_PARTS } from '../src/world/gen/city/cityBuildingDesign.js';
import { cityFileOf } from '../src/world/gen/city/cityFiles.js';
import { buildingRig } from '../src/models/buildingFile.js';
import { floorPlan } from '../src/world/gen/city/plan.js';

const DEF = Object.fromEntries(Object.entries(MODELS.cityBuilding.params).map(([k, v]) => [k, v.value]));
const build = (p, h) => {
  const W = p.width, D = p.depth, F = (p.floorTo || p.floors) - (p.floorFrom ?? 0);
  const size = [Math.ceil((W + 6) / h) * h, Math.ceil((F * (p.floorH ?? 2.8) + 6) / h) * h, Math.ceil((D + 6) / h) * h];
  return createSimulation({ name: 'c', world: { size, h, ground: 'concrete' }, noFire: true, objects: [{ type: 'cityBuilding', params: p, x: size[0] / 2, z: size[2] / 2 }] }).world;
};
const count = (w, m) => {
  let n = 0;
  for (let k = 0; k < w.solidCount; k++) if (w.mat[w.solids[k]] === MAT[m]) n++;
  return n;
};

test('a block of flats: its storeys share their pieces (one facade and one inside for the upper floors), stored in the shared parts', () => {
  const { main, pieces } = cityBuildingDesign({ kind: 'apartments', width: 14, depth: 10, floors: 4 });
  assert.ok(pieces.every((S) => S.id.startsWith(CITY_PARTS)), 'its pieces in buildings/city/parts/');
  const of = (n) => [...new Set(pieces.filter((S) => S.id.startsWith(`${CITY_PARTS}${n}-`)).map((S) => S.id))];
  assert.equal(of('facade').length, 2, `a ground floor's facade and the upper floors' (${of('facade')})`);
  assert.equal(of('inside').length, 2, 'a ground floor’s inside and the upper floors’');
  const placed = (id) => main.layout.parts.filter((L) => L.object === id).length;
  assert.deepEqual(of('facade').map(placed).sort(), [1, 3], 'the upper floors’ facade placed three times');
  assert.ok(main.layout.parts.some((L) => L.object.startsWith(`${CITY_PARTS}window-`) && L.repeat?.at?.length > 1), 'a row of windows one entry, repeated along its wall');
  assert.ok(Array.isArray(main.plan.levels) && main.plan.levels.length === 4, 'its plan in its file');
});

test('two sets of one storey height and footprint share their stair, slab, roof, facade and inside pieces', () => {
  const a = cityBuildingDesign({ kind: 'apartments', width: 14, depth: 10, floors: 3 });
  const b = cityBuildingDesign({ kind: 'apartments', width: 14, depth: 10, floors: 5 });
  const ids = (d, n) => new Set(d.pieces.filter((S) => S.id.startsWith(`${CITY_PARTS}${n}-`)).map((S) => S.id));
  for (const n of ['stair', 'slab', 'roof', 'facade', 'inside']) assert.deepEqual(ids(a, n), ids(b, n), n);
});

test('its file builds the plan’s doors (open or shut), furniture and seats; walls, glass and stairs; none without it', async () => {
  const p = { ...DEF, kind: 'apartments', width: 16, depth: 12, floors: 3, detail: 'full', seed: 4 };
  assert.equal(cityFileOf(p), null, 'no file for it yet');
  assert.throws(() => build(p, 0.2), /no file for buildings\/city\//, 'not built without its file (no fabric in code)');
  const id = await cityBuildingFileFor(p);
  assert.equal(id, cityBuildingFileId(p));
  assert.equal(cityFileOf(p), id, 'its file now');
  const w = build(p, 0.2);
  const P = floorPlan({ id: 'b', ...p });
  const leaves = P.levels.flatMap((L) => L.doors.filter((d) => d.kind !== 'open'));
  assert.equal(w.doors.length, leaves.length, 'a door of the world for every door of its plan with a leaf');
  assert.ok(w.doors.every((d) => d.voxels.length > 0), 'every door its leaf’s voxels');
  assert.ok(w.doors.some((d) => d.startOpen) && w.doors.some((d) => !d.startOpen), 'a flat’s inner doors open, its front door shut');
  assert.deepEqual(buildingRig(id).plan.levels.map((L) => L.rooms.length), P.levels.map((L) => L.rooms.length), 'its plan the generator’s');
  assert.ok(w.furniture.length > 30 && w.seats.length > 5, `${w.furniture.length} pieces, ${w.seats.length} seats`);
  for (const m of ['brick', 'concrete', 'plaster', 'glass', 'wood']) assert.ok(count(w, m) > 0, m);
});

test('a band of a tall building’s floors stands on its ground, its stairs portals up and down', async () => {
  const p = { ...DEF, kind: 'offices', width: 20, depth: 14, floors: 5, mixed: true, detail: 'full', floorFrom: 2, floorTo: 4, upTo: 'up', downTo: 'down', seed: 2 };
  await cityBuildingFileFor(p);
  const w = build(p, 0.2);
  const P = floorPlan({ id: 'b', ...p });
  assert.equal(w.doors.length, P.levels.slice(2, 4).flatMap((L) => L.doors.filter((d) => d.kind !== 'open')).length);
  assert.deepEqual(w.portals.map((q) => q.to).sort(), ['down', 'up']);
  assert.ok(count(w, 'concrete') > 10000, `${count(w, 'concrete')} concrete: two storeys of slab, core walls and stairs`);
});

test('a shell on the city’s metre grid: its walls, windows, door out and roof; no floors inside', async () => {
  const p = { ...DEF, kind: 'house', width: 8, depth: 8, floors: 2, detail: 'shell', seed: 5 };
  await cityBuildingFileFor(p);
  const w = build(p, 1);
  assert.equal(w.doors.length, 1, 'its front door');
  for (const m of ['brick', 'tiles', 'concrete']) assert.ok(count(w, m) > 0, m);
});

test('the Port city’s buildings name their files, and the library has every one', async () => {
  const { diskScene } = await import('../src/files/sceneKeys.js');
  const { cityBuildingsOf } = await import('../src/world/gen/city/cityFiles.js');
  const all = cityBuildingsOf(diskScene('portCity'));
  assert.ok(all.length > 100);
  for (const p of all) {
    assert.ok(p.file, 'its file named');
    assert.equal(p.file, cityBuildingFileId(p), 'its file its set’s');
    assert.ok(buildingRig(p.file)?.plan, `${p.file} in the library, with its plan`);
  }
});
