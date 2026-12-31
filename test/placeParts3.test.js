// WP-PLACEPARTS3 (FEAT-491 stage 3; the showcase audit's C1): the village houses. Their fixed geometry was already
// library files (FEAT-200 HI: buildings/village/<kind>, buildings/stone-house, buildings/cottage, a file a house kind, and
// the roofs' pieces buildings/parts/village/pantile, board, ridge-tile), drawn by render/villageDrawing.js; the generator
// they were made from, render/villageHouse.js, is gone from src/ and read from git by tools/authoring/makeVillageHouses.mjs
// (as makeChurchParts.mjs reads the church). Here: every house file's stored layout is what the old code makes, to the
// bit; each house drawn from its file is the old code's drawing mesh by mesh (its meshes in order, materials, shadows,
// vertex counts, positions within the pipeline's quantisation, tints, glow; each instanced shape's triangles and every
// tile's, shingle's and ridge piece's place, turn, size and tint; every corner's normal the old triangles creased at 36° as
// the file's drawing creases them, at most 2 % of corners tipped by the quantisation); and src/ builds no house in code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { REV, VILLAGE_HOUSE_FILES, VILLAGE_SHAPE_FILES, oldVillageHouse, oldHouseDrawing, fileHouseDrawing, compareHouseDrawings, sameLayout, houseParams } from '../tools/authoring/makeVillageHouses.mjs';
import { VILLAGE_KINDS } from '../src/render/villageDrawing.js';

const ROOT = new URL('../', import.meta.url);

test('the village house files: a file a house kind and the roofs\' three pieces, each in the library', () => {
  assert.deepEqual(VILLAGE_SHAPE_FILES.sort(), ['buildings/parts/village/board', 'buildings/parts/village/pantile', 'buildings/parts/village/ridge-tile']);
  assert.ok(VILLAGE_HOUSE_FILES.length >= 9, `${VILLAGE_HOUSE_FILES.length} houses`);
  for (const id of [...VILLAGE_HOUSE_FILES, ...VILLAGE_SHAPE_FILES]) {
    const E = JSON.parse(readFileSync(new URL(`public/library/objects/${id}/entry.json`, ROOT), 'utf8'));
    assert.equal(E.id, id);
    assert.ok(existsSync(new URL(`public/library/objects/${id}/object.glb`, ROOT)), `${id}: its mesh`);
  }
  // (the model offers every one of them by its `file`)
  const M = JSON.parse(readFileSync(new URL('public/library/models/villageHouse.json', ROOT), 'utf8'));
  assert.deepEqual([...M.params.file.options].sort(), [...VILLAGE_HOUSE_FILES].sort());
});

test(`the house files are what the code at ${REV} makes: their stored layout to the bit`, async () => {
  for (const id of VILLAGE_HOUSE_FILES) assert.ok(await sameLayout(id), `${id}: its drawing's pieces, tints, marks and roof pieces`);
});

test('each house drawn from its file is the old code\'s drawing, mesh by mesh', async () => {
  let houses = 0;
  for (const id of VILLAGE_HOUSE_FILES) {
    const a = await oldHouseDrawing(id), b = await fileHouseDrawing(id);
    assert.ok(a.parts && b.parts, `${id}: drawn both ways`);
    const { bad, stats } = compareHouseDrawings(a, b, id);
    assert.deepEqual(bad, [], `${id}: as the old code drew it`);
    assert.equal(b.meshes.length, a.meshes.length);
    assert.ok(stats.merged >= 8 && stats.corners > 5000, `${id}: ${stats.merged} merged meshes, ${stats.corners} corners`);
    // (a roof of tiles or shingles: its pieces instanced, hundreds of them; thatch: panels of its own)
    if (houseParams(id).roof !== 'thatch') assert.ok(stats.instanced >= 2 && stats.instances > 200, `${id}: ${stats.instances} roof pieces`);
    assert.ok(stats.maxPos <= 2e-3, `${id}: ${stats.maxPos} m at most`);
    assert.equal(b.parts.list.length, a.parts.list.length, `${id}: its parts`);
    // (the file keeps the parts in order, the instanced ones after the rest: what a part follows renumbered so)
    const order = [...a.parts.list.filter((p) => !p.inst), ...a.parts.list.filter((p) => p.inst)];
    const at = new Map(order.map((p, k) => [p.id, k]));
    const what = (p, follow) => [p.inst ? '' : p.name, p.mat, !!p.detail, follow, p.inst ?? null];
    assert.deepEqual(b.parts.list.map((p) => what(p, p.follow)), order.map((p) => what(p, p.follow == null ? null : at.get(p.follow))), `${id}: the parts' names, materials, detail, what they follow and shapes in order`);
    const dt = Math.max(...order.map((p, k) => Math.max(...p.tint.map((v, c) => Math.abs(v - b.parts.list[k].tint[c])))));
    assert.ok(dt <= 2e-4, `${id}: the parts' tints (${dt} off)`);
    assert.deepEqual(b.parts.marks.map((m) => m.kind), a.parts.marks.map((m) => m.kind), `${id}: the decals' marks`);
    houses++;
  }
  assert.equal(houses, VILLAGE_HOUSE_FILES.length);
});

test('the comparison sees a difference: a tile moved, a tint changed', async () => {
  const id = VILLAGE_HOUSE_FILES[0];
  const a = await oldHouseDrawing(id), b = await fileHouseDrawing(id);
  const inst = b.meshes.find((m) => m.isInstancedMesh);
  const M = new (inst.matrix.constructor)();
  inst.getMatrixAt(3, M);
  M.elements[12] += 0.01;
  inst.setMatrixAt(3, M);
  const merged = b.meshes.find((m) => !m.isInstancedMesh);
  merged.geometry.attributes.color.array[0] += 0.05;
  const { bad } = compareHouseDrawings(a, b, id);
  assert.ok(bad.some((s) => s.includes('instances') && s.includes('m off')), 'the tile');
  assert.ok(bad.some((s) => s.includes('tints')), 'the tint');
});

test('src/ builds no village house in code: the generator read from git, the scenes\' houses their files', async () => {
  assert.ok(!existsSync(new URL('src/render/villageHouse.js', ROOT)), 'render/villageHouse.js gone from src/');
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(new URL(`${d.name}/`, dir)) : /\.(m?js)$/.test(d.name) ? [new URL(d.name, dir)] : []));
  for (const f of walk(new URL('src/', ROOT))) assert.ok(!/villageHouse\.js['"]/.test(readFileSync(f, 'utf8')), `${f.pathname}: imports no villageHouse.js`);
  const D = readFileSync(new URL('src/world/gen/building/villageHouseDesign.js', ROOT), 'utf8');
  assert.ok(!/from '[^']*render\//.test(D), 'the house design imports nothing from render/');
  // (a house is drawn from its file: no file, nothing drawn)
  assert.ok(VILLAGE_KINDS.house({ file: VILLAGE_HOUSE_FILES[0] })?.parts, 'drawn from its file');
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(VILLAGE_KINDS.house({}), null, 'no file: nothing');
  } finally {
    console.warn = warn;
  }
  // (the old generator still made from git: the same house for the same seed)
  const { buildHouse } = await oldVillageHouse();
  const p = houseParams(VILLAGE_HOUSE_FILES[0]);
  assert.equal(buildHouse(p, 7).parts.list.length, buildHouse(p, 7).parts.list.length);
});
