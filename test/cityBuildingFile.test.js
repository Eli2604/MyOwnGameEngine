// The city's buildings from files (FEAT-200, PLAN3 HI group 5: models/cityBuildingDesign.js writes one a parameter set,
// its storeys' modules stored once as pieces; models/cityBuilding.js builds from it when it is there): the same doors,
// furniture and rooms as the code's, its pieces shared by its storeys, a band of a tall one's floors in its place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { cityBuildingDesign, cityBuildingFileFor, cityBuildingFileId } from '../src/models/cityBuildingDesign.js';
import { cityFileOf } from '../src/models/cityBuilding.js';

const build = (p, h) => {
  const W = p.width, D = p.depth, F = (p.floorTo || p.floors) - (p.floorFrom ?? 0);
  const size = [Math.ceil((W + 6) / h) * h, Math.ceil((F * (p.floorH ?? 2.8) + 6) / h) * h, Math.ceil((D + 6) / h) * h];
  return createSimulation({ name: 'c', world: { size, h, ground: 'concrete' }, noFire: true, objects: [{ type: 'cityBuilding', params: p, x: size[0] / 2, z: size[2] / 2 }] }).world;
};
const doorsOf = (w) => w.doors.map((d) => `${d.name}${d.startOpen ? ' (open)' : ''}`).sort();
const has = (w, m) => {
  for (let k = 0; k < w.solidCount; k++) if (w.mat[w.solids[k]] === MAT[m]) return true;
  return false;
};

test('a block of flats: its storeys share their pieces (one facade and one inside for the upper floors)', () => {
  const { main, pieces } = cityBuildingDesign({ kind: 'apartments', width: 14, depth: 10, floors: 4 });
  const ids = pieces.map((S) => S.id.split('-').slice(-2).join('-'));
  assert.equal(ids.filter((n) => /facade/.test(n)).length, 2, `a ground floor's facade and the upper floors' (${ids})`);
  assert.equal(ids.filter((n) => /inside/.test(n)).length, 2, 'a ground floor’s inside and the upper floors’');
  const placed = (n) => main.layout.parts.filter((L) => L.object.endsWith(`-${n}`)).length;
  assert.equal(placed('facade-1'), 3, 'the upper floors’ facade placed three times');
  assert.ok(main.layout.parts.some((L) => L.object === 'buildings/parts/pane' && L.repeat?.at?.length > 1), 'a row of windows one entry, repeated along its wall');
});

test('its file builds what the code built: the same doors (names, open or shut), furniture, seats; walls, glass and stairs', async () => {
  const p = { kind: 'apartments', width: 16, depth: 12, floors: 3, detail: 'full', seed: 4 };
  assert.equal(cityFileOf(p), null, 'no file for it yet: the code’s');
  const code = build(p, 0.2);
  const id = await cityBuildingFileFor(p);
  assert.equal(id, cityBuildingFileId(p));
  assert.equal(cityFileOf(p), id, 'its file now');
  const file = build(p, 0.2);
  assert.deepEqual(doorsOf(file), doorsOf(code));
  assert.ok(file.doors.every((d) => d.voxels.length > 0), 'every door its leaf’s voxels');
  assert.equal(file.furniture.length, code.furniture.length);
  assert.equal(file.seats.length, code.seats.length);
  for (const m of ['brick', 'concrete', 'plaster', 'glass', 'wood']) assert.ok(has(file, m), m);
});

test('a band of a tall building’s floors stands on its ground, its stairs and slabs as the code’s', async () => {
  const p = { kind: 'offices', width: 20, depth: 14, floors: 5, mixed: true, detail: 'full', floorFrom: 2, floorTo: 4, seed: 2 };
  const code = build(p, 0.2);
  await cityBuildingFileFor(p);
  const file = build(p, 0.2);
  assert.deepEqual(doorsOf(file), doorsOf(code));
  assert.equal(file.furniture.length, code.furniture.length);
  // (its slab over the band's top floor whole; over the ground floor of the band round the core)
  const count = (w, m) => {
    let n = 0;
    for (let k = 0; k < w.solidCount; k++) if (w.mat[w.solids[k]] === MAT[m]) n++;
    return n;
  };
  const c = count(code, 'concrete'), f = count(file, 'concrete');
  assert.ok(Math.abs(f - c) / c < 0.12, `its concrete near the code’s (${f} vs ${c})`);
});

test('a shell on the city’s metre grid: its walls, windows, door out and roof; no floors inside', async () => {
  const p = { kind: 'house', width: 8, depth: 8, floors: 2, detail: 'shell', seed: 5 };
  await cityBuildingFileFor(p);
  const w = build(p, 1);
  assert.equal(w.doors.length, 1, 'its front door');
  for (const m of ['brick', 'tiles', 'concrete']) assert.ok(has(w, m), m);
});
