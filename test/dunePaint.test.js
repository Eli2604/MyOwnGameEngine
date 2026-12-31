import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField, newArea, SURFACE_KEYS } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, decodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { DUNE_SURFACES, DUNE_SURFACE_KEYS } from '../src/world/gen/terrain/dunePaint.js';
import { CHARACTERS } from '../src/world/gen/terrain/terrainCharacter.js';
import { groundSampler, TOOLS } from '../src/editor/terrainMode.js';
import { duneField, marramCover } from '../src/world/gen/terrain/dunes.js';

/**
 * Dunes drawn with the terrain editor: the Dunes brush and the dune area shape the Dunes scene's
 * own dunes (rows, blow-out, paths), paint their material (sand, pebbles, black sand, white sand,
 * desert) and put their marram tufts down where the terrain builds; erase takes them away.
 */
const flat = (over = {}) =>
  resolveParams(MODELS.terrain, {
    width: 40, depth: 40, base: 2, surface: 'grass', areas: [],
    ...over,
  });

test('the Dunes tool, the dune area character and the materials exist', () => {
  assert.ok(TOOLS.some(([k]) => k === 'dune'), 'a Dunes tool in the Terrain mode');
  assert.ok(CHARACTERS.includes('dune'), 'the dune area character');
  for (const k of ['sand', 'pebbles', 'blackSand', 'whiteSand', 'desert']) assert.ok(DUNE_SURFACE_KEYS.includes(k), k);
  for (const k of DUNE_SURFACE_KEYS) assert.ok(SURFACE_KEYS.includes(k), `${k} is a terrain surface`);
  assert.equal(DUNE_SURFACES.pebbles, 'Pebbles (shingle beach)');
});

test('a dune area: ridges over the ground, its material painted, marram tufts with it', () => {
  const p = flat({
    areas: [
      newArea({ name: 'Dunes', shape: 'rectangle', x: 0, z: 0, width: 30, depth: 26, height: 0, slope: 2, surface: 'keep', character: 'dune', duneSurface: 'sand', duneRows: 3, duneHeight: 1.4, duneBlowout: true, dunePaths: 1, duneMarram: 0.5 }),
    ],
  });
  const H = 0.5;
  const F = terrainField(p, H);
  const g = groundSampler(F);
  let hi = -Infinity, lo = Infinity;
  for (let x = -12; x <= 12; x += 1) for (let z = -11; z <= 11; z += 1) (hi = Math.max(hi, g(x, z))), (lo = Math.min(lo, g(x, z)));
  assert.ok(hi > 2 + 0.3, `the dunes rise: ${(hi - 2).toFixed(2)} m`);
  assert.ok(lo < 2 + 0.15, 'and their feet are near the ground');
  const seen = new Set();
  for (let c = 0; c < F.surf.length; c++) seen.add(SURFACE_KEYS[F.surf[c]]);
  assert.ok(seen.has('sand'), [...seen].join());
  const out = MODELS.terrain.build(p, { h: H });
  const tufts = out.shore?.marram ?? [];
  assert.ok(tufts.length > 20, `${tufts.length} marram tufts`);
  assert.ok(tufts.every((q) => Number.isFinite(q[1]) && q[3] > 0.3), 'each a tuft on the ground');
  // (none in the blow-out at -0.42 × half: the middle of the first row there is bare)
  const blowX = -0.42 * 15;
  assert.ok(!tufts.some((q) => Math.abs(q[0] - blowX) < 0.6 && q[2] > -13 && q[2] < -9), 'bare in the blow-out');
  // (an area with no marram: no tufts)
  const p0 = flat({ areas: [{ ...p.areas[0], duneMarram: 0 }] });
  assert.equal(MODELS.terrain.build(p0, { h: H }).shore, undefined);
});

test('the Dunes brush: ridges and material in the layer, saved and read back, marram from it', () => {
  const p = flat();
  const g = groundSampler(terrainField(p, 0.5));
  const D = layerFor(p);
  const r = applyStroke(D, { tool: 'dune', points: [[-4, 0], [4, 0]], radius: 9, falloff: 0.6, rows: 3, height: 1.6, dir: 0, blowout: true, paths: 1, marram: 0.6, surface: 'pebbles', seed: 5 }, g);
  assert.ok(r.size > 200, `${r.size} cells`);
  assert.equal(D.dunes.length, 1);
  const R = D.dunes[0];
  assert.equal(R.surface, 'pebbles');
  assert.ok(R.area > 50, `${R.area} m²`);
  p.layer = encodeLayer(D);
  assert.equal(decodeLayer(JSON.parse(JSON.stringify(p.layer))).dunes[0].surface, 'pebbles');
  const F = terrainField(p, 0.5);
  const g2 = groundSampler(F);
  let hi = -Infinity;
  for (let x = -10; x <= 10; x += 1) for (let z = -10; z <= 10; z += 1) hi = Math.max(hi, g2(x, z));
  assert.ok(hi > 2 + 0.3, `the dunes rise: ${(hi - 2).toFixed(2)} m`);
  const seen = new Set();
  for (let c = 0; c < F.surf.length; c++) seen.add(SURFACE_KEYS[F.surf[c]]);
  assert.ok(seen.has('pebbles'), [...seen].join());
  const out = MODELS.terrain.build(p, { h: 0.5 });
  const tufts = out.shore?.marram ?? [];
  assert.ok(tufts.length > 5, `${tufts.length} marram tufts from the brush`);
  // (erased: the layer's dunes gone, no tufts, no ridges)
  const D2 = layerFor(p);
  applyStroke(D2, { tool: 'erase', points: [[0, 0]], radius: 20, strength: 1, falloff: 0 }, g2);
  assert.equal(D2.dunes.length, 0, 'erased dunes dropped');
  const p2 = { ...p, layer: encodeLayer(D2) };
  const out2 = MODELS.terrain.build(p2, { h: 0.5 });
  assert.equal(out2.shore, undefined, 'no tufts after erase');
  assert.ok(Math.abs(groundSampler(terrainField(p2, 0.5))(0, 0) - 2) < 0.06, 'ground back at its base');
});

test('each material is painted by the Dunes brush, and the field has a blow-out, paths and marram cover', () => {
  const p = flat();
  const g = groundSampler(terrainField(p, 0.5));
  for (const surface of DUNE_SURFACE_KEYS) {
    const D = layerFor(p);
    applyStroke(D, { tool: 'dune', points: [[8, 8]], radius: 5, surface, rows: 2, height: 1.2, marram: 0.5, seed: 2 }, g);
    assert.ok(D.surfaces.includes(surface), `${surface} painted`);
    assert.ok(D.dunes[0].area > 10, `${surface}: ${D.dunes[0].area} m²`);
  }
  // (the same dunes as the Dunes scene: world/gen/terrain/dunes.js)
  const o = { dunes: 24, rows: 3, duneHeight: 1.4, seed: 3, blowout: { along: -4, width: 4, row: 0 }, paths: [{ along: 2, width: 1.4 }] };
  let blowPt = null, pathPt = null, crestPt = null;
  for (let s1 = 0; s1 <= 24; s1 += 0.25)
    for (let a = -10; a <= 10; a += 0.25) {
      const d = duneField(s1, a, o);
      if (!blowPt && d.blow > 0.5) blowPt = [s1, a];
      if (!pathPt && d.path > 0.5) pathPt = [s1, a];
      if (!crestPt && marramCover(d) > 0.5) crestPt = [s1, a];
    }
  assert.ok(blowPt && pathPt && crestPt, 'a blow-out, a path, a crest with marram');
  assert.equal(marramCover(duneField(...blowPt, o)), 0, 'bare in the blow-out');
  assert.equal(marramCover(duneField(...pathPt, o)), 0, 'bare on a path');
  assert.ok(marramCover(duneField(...crestPt, o)) > 0.5, 'marram on the crest away from them');
});
