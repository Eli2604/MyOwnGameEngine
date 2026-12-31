// Homes, furniture, the train station and traffic lights that the code builds (models/furnishedHouse.js,
// models/furniturePieces.js, render/rail.js, render/cityLife.js, world/gen/city/streets.js) extracted into actual
// 📦 Objects with pieces (their files the source now: objects/fileObjects.js), and the Terrain editor's routes (world/gen/terrain/terrainLayer.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { readObjectFile } from '../scripts/objectFileEdit.mjs';
import { PART_MATERIALS } from '../src/objects/modelLibrary.js';
import { isLightPiece } from '../src/rig/pieceLights.js';
import { emptyLayer, applyStroke, encodeLayer, decodeLayer, normalizeRoute, ROUTE_KINDS, ROUTE_DEFAULTS } from '../src/world/gen/terrain/terrainLayer.js';

const byId = (id) => OBJECT_EXAMPLES.find((e) => e.id === id);
// (their files the source, FEAT-200, PLAN3 HN: the brick house and the furniture read from public/library/objects)
const build = async (id) => {
  const X = byId(id);
  assert.ok(X?.file, `${id}: its file its source`);
  const { mesh, entry } = await readObjectFile(id);
  return { mesh, pieces: entry.pieces, rig: entry.rig };
};
const names = (B) => (B.pieces ?? []).map((p) => p.name);

test('extraction: the brick house is an object with pieces, a hinged door and a kitchen', async () => {
  const B = await build('buildings/brick-house');
  assert.ok(B.mesh.pos.length > 0);
  for (const n of ['Walls', 'Plaster', 'Roof', 'Door', 'Windows', 'Timber', 'Chimney', 'Floor', 'Kitchen']) assert.ok(names(B).includes(n), n);
  const door = B.pieces.find((p) => p.name === 'Door');
  assert.equal(door.phys.role, 'door');
  const piv = B.rig.pivots.find((p) => p.name === 'door');
  assert.ok(piv && piv.role === 'hinge');
});

test('extraction: each piece of furniture is an object with pieces by material; a lamp bulb is a light piece', async () => {
  for (const id of ['furniture/chair', 'furniture/armchair', 'furniture/sofa', 'furniture/coffee-table', 'furniture/dining-table', 'furniture/desk', 'furniture/wardrobe', 'furniture/bookshelf', 'furniture/bed']) {
    const B = await build(id);
    assert.ok(B.mesh.pos.length > 0, id);
    assert.ok((B.pieces ?? []).length >= 1, id);
    for (const p of B.pieces) assert.ok(PART_MATERIALS.includes(p.material), `${id}: ${p.name} material ${p.material}`);
  }
  for (const id of ['furniture/floor-lamp', 'furniture/table-lamp']) {
    const B = await build(id);
    assert.ok(B.pieces.some((p) => isLightPiece(p) && /bulb/i.test(p.name)), `${id}: a light bulb piece`);
    for (const p of B.pieces) assert.ok(PART_MATERIALS.includes(p.material), `${id}: ${p.material}`);
  }
});

test('extraction: the train station is an object with platforms, building, canopies, footbridge and doors', async () => {
  // (its file, FEAT-200: no code builds it)
  const B = (await readObjectFile('buildings/station')).entry;
  assert.ok(B.files.some((f) => f.name === 'object.glb'));
  for (const n of ['Platforms', 'Paving', 'Building', 'Glazing', 'Roofs', 'Canopies', 'Footbridge', 'Ballast', 'Benches', 'Doors']) assert.ok(names(B).includes(n), n);
  assert.ok(B.rig.pivots.some((p) => p.name === 'doorL') && B.rig.pivots.some((p) => p.name === 'doorR'));
  assert.ok(B.hitZones.length >= 3);
});

test('extraction: the traffic signal is an object whose three lamps are light pieces keeping their colours', async () => {
  // (its file the source, FEAT-200: render/cityLife.js draws it)
  const { entry: B } = await readObjectFile('props/signs/traffic-signal');
  for (const n of ['Pole', 'Housing', 'Back board', 'Visors', 'Red Light', 'Amber Light', 'Green Light']) assert.ok(names(B).includes(n), n);
  for (const n of ['Red Light', 'Amber Light', 'Green Light']) {
    const p = B.pieces.find((q) => q.name === n);
    assert.ok(isLightPiece(p), n);
    assert.equal(p.phys.role, 'light', n);
  }
});

test('routes: kinds, defaults and a clean route', () => {
  // (the kinds renamed road, railway, river; an old name read as its new one; sea and air
  // lanes added with the transport model, FEAT-236 SR1 / FEAT-238 RT5)
  assert.deepEqual([...ROUTE_KINDS], ['road', 'railway', 'path', 'river', 'sea', 'air']);
  assert.equal(ROUTE_DEFAULTS.sea.surface, 'water');
  assert.equal(ROUTE_DEFAULTS.road.width, 12);
  assert.equal(ROUTE_DEFAULTS.railway.surface, 'gravel');
  assert.equal(ROUTE_DEFAULTS.river.surface, 'water');
  const r = normalizeRoute({ kind: 'rail', points: [[0, 0], [10, 0]] }, 1);
  assert.equal(r.kind, 'railway');
  assert.equal(r.width, 4);
  assert.equal(r.surface, 'gravel');
  assert.ok(r.id && r.name);
  const bad = normalizeRoute({ kind: 'moon', width: 9999, points: [[0, 0]] }, 0);
  assert.equal(bad.kind, 'road');
  assert.ok(bad.width <= 60);
});

test('routes: laying a highway keeps it in the layer, paints it, and round-trips through save/load', () => {
  const ground = () => 1;
  const D = emptyLayer({ width: 60, depth: 60, level: -0.2 });
  applyStroke(D, { tool: 'route', points: [[-20, 0], [20, 0]], kind: 'highway', width: 12, shoulder: 2, surface: 'paving' }, ground);
  assert.equal(D.routes.length, 1);
  assert.equal(D.routes[0].kind, 'road', 'laid as a highway: a road');
  assert.ok(D.surfaces.includes('paving'));
  // laying the same route again (by name) updates it instead of duplicating it
  applyStroke(D, { tool: 'route', points: [[-20, 2], [20, 2]], kind: 'highway', width: 12, surface: 'paving', name: D.routes[0].name }, ground);
  assert.equal(D.routes.length, 1);
  // a rail line and a canal beside it
  applyStroke(D, { tool: 'route', points: [[-20, -12], [20, -12]], kind: 'rail' }, ground);
  applyStroke(D, { tool: 'route', points: [[-20, 12], [20, 12]], kind: 'canal', depth: 1.2, base: 1 }, ground);
  assert.equal(D.routes.length, 3);
  assert.equal(D.routes[2].kind, 'river');
  const saved = encodeLayer(D);
  assert.ok(saved.routes?.length === 3);
  const back = decodeLayer(saved);
  assert.equal(back.routes.length, 3);
  assert.equal(back.routes[1].kind, 'railway');
  assert.equal(back.routes[1].surface, 'gravel');
  assert.deepEqual(back.routes[0].points, [[-20, 2], [20, 2]]);
});
