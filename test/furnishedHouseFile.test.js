// The furnished house from its file (FEAT-200, PLAN3 HI group 5): its parts voxelized at their real thickness, its
// furniture its layout's pieces placed as bodies (models/buildingFile.js buildingFurniture), as the scene says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPrims, buildingFurniture, buildingIgnite } from '../src/models/buildingFile.js';
import { FURNISHED_HOUSE_FILE } from '../src/world/gen/building/furnishedHouseDesign.js';
import { MODELS } from '../src/models/index.js';

const ctx = (o = {}) => ({ furnished: true, books: true, lamps: true, seed: 1, ...o });

test('its furniture: the code’s pieces where they stood, the books by the ctx, none unfurnished', () => {
  const F = buildingFurniture(FURNISHED_HOUSE_FILE, ctx());
  assert.equal(F.length, 169);
  const sofa = F.find((f) => f.kind === 'sofa');
  assert.deepEqual(sofa.p.map((v) => Math.round(v * 1e4) / 1e4), [-2.2, 0.1, -3.2]);
  const shelves = F.filter((f) => f.kind === 'bookshelf');
  assert.deepEqual(shelves.map((f) => Math.round(f.yaw * 1e4) / 1e4), [1.5708, 1.5708, -1.5708]);
  const tv = F.find((f) => f.kind === 'tv');
  assert.ok(Math.abs(tv.yaw - Math.PI) < 1e-4);
  assert.ok(buildingFurniture(FURNISHED_HOUSE_FILE, ctx({ books: false })).length < F.length, 'no books on the shelves');
  assert.equal(buildingFurniture(FURNISHED_HOUSE_FILE, ctx({ furnished: false })).length, 0);
  const out = MODELS.furnishedHouse.build({ furnished: true, books: true, lamps: true, seed: 1 }, { h: 0.1 });
  assert.equal(out.furniture.length, 169);
  assert.deepEqual(out.ignite.p.map((v) => Math.round(v * 1e4) / 1e4), [-2.2, 0.57, -3]);
  assert.deepEqual(buildingIgnite(FURNISHED_HOUSE_FILE).materials, ['foam', 'fabric']);
});

test('its parts: brick walls, concrete slab and roof, timber floor on pine joists, plaster, glass; the finishes', () => {
  const P = buildingPrims(FURNISHED_HOUSE_FILE, 0.1);
  const mats = new Set(P.filter((p) => p.mode !== 'finish').map((p) => p.material));
  for (const m of ['brick', 'concrete', 'pine', 'wood', 'plaster', 'glass', 'stone', 'steel', 'fabric']) assert.ok(mats.has(m), m);
  const fin = new Set(P.filter((p) => p.mode === 'finish').map((p) => p.finish));
  assert.deepEqual([...fin].sort(), ['floorTiles', 'plaster', 'timberPlanks']);
});
