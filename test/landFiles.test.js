// The lands are land files (FEAT-200 stage 7, WP-MODELFILES7): model files of shape `land`, their ground and features a
// file per parameter set and voxel size (public/library/lands/generated/), baked by tools/authoring/landFiles.mjs from
// their generators (tools/authoring/lands/), laid by src/world/gen/terrain/landFile.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { MODELS, resolveParams } from '../src/models/index.js';
import { MODEL_DEFS } from '../src/files/modelFiles.js';
import { LAND_FILES, landFile, landFileId, landFileNear, sceneLandIds } from '../src/files/landFiles.js';
import { LANDS, placements, bakeLand, comparePrims } from '../tools/authoring/landFiles.mjs';

const ROOT = new URL('../', import.meta.url);
const LAND_MODELS = ['island', 'campIsland', 'beach', 'seaRocks', 'wreckCoast', 'fantasyLand'];

test('the lands: model files of shape land, no generator left in src/models', () => {
  for (const m of LAND_MODELS) {
    assert.equal(MODEL_DEFS[m]?.shape?.kind, 'land', `${m}: its model file, shape land`);
    assert.ok(MODELS[m]?.land, `${m}: a land model`);
    assert.equal(MODELS[m].label, MODEL_DEFS[m].label);
    assert.ok(LANDS[m], `${m}: the authoring tool bakes it`);
  }
  for (const f of ['island', 'islandFall', 'campIsland', 'beach', 'seaRocks', 'wreckCoast', 'fantasyIsland'])
    assert.ok(!existsSync(new URL(`src/models/${f}.js`, ROOT)), `src/models/${f}.js: moved to tools/authoring/lands/`);
});

test('every placement in the scenes has its land file, and the file is read', () => {
  for (const m of LAND_MODELS)
    for (const c of placements(m)) {
      const id = landFileId(m, resolveParams(MODELS[m], c.params), c.h);
      assert.ok(LAND_FILES.includes(id), `${m} in ${c.scene}: ${id} listed (node tools/authoring/landFiles.mjs ${m})`);
      assert.ok(landFile(id), `${m} in ${c.scene}: ${id} read`);
    }
  const S = JSON.parse(readFileSync(new URL('public/examples/scenes/cenote/cenote.scene.json', ROOT), 'utf8'));
  assert.deepEqual(sceneLandIds(S).length, 1, 'the cenote scene reads one land file (its island)');
});

test('a land laid from its file is what its generator built (the cenote scene\'s island, a beach, a coast)', async () => {
  const cases = [
    ['island', placements('island').find((c) => c.scene === 'cenote')],
    ['beach', { params: { length: 24, depth: 30, seaLevel: 1.5, offshore: 4, seed: 3 }, h: 0.25 }],
    ['seaRocks', placements('seaRocks')[0]],
  ];
  for (const [m, c] of cases) {
    const G = await LANDS[m].gen();
    const p = resolveParams(MODELS[m], c.params);
    const rng = (s) => () => ((s.v = (s.v * 1664525 + 1013904223) >>> 0), s.v / 4294967296);
    const want = G.build(p, { h: c.h, rng: rng({ v: 99 }) });
    const got = MODELS[m].build(p, { h: c.h, rng: rng({ v: 99 }) });
    assert.equal(comparePrims(want.prims, got.prims), null, `${m}: the same prims`);
    const { prims: _a, ...wb } = want;
    const { prims: _b, ...gb } = got;
    assert.deepEqual(JSON.parse(JSON.stringify(gb)), JSON.parse(JSON.stringify(wb)), `${m}: the same records`);
    if (m === 'island') {
      assert.equal(got.cenotes?.length, 1, 'the island\'s cenote: its record');
      assert.equal(got.prims.filter((q) => q.shape === 'custom').length, 2, 'its carves made again from its record');
    }
  }
});

test('a parameter set with no file lays nothing and says what to run; another voxel size takes the nearest file', async () => {
  const p = resolveParams(MODELS.island, { width: 31 });
  assert.match(MODELS.island.fileStatus(p, 0.25), /needs a bake.*node tools\/authoring\/landFiles\.mjs island/);
  assert.equal(MODELS.island.build(p, { h: 0.25 }).prims.length, 0);
  const c = placements('island').find((q) => q.scene === 'cenote');
  const q = resolveParams(MODELS.island, c.params);
  assert.equal(landFileNear(landFileId('island', q, 0.2)), landFileId('island', q, 0.25), 'a finer world: the file made at 0.25 m');
  assert.match(MODELS.island.fileStatus(q, 0.2), /another voxel size/);
  // (the bake for it: the authoring tool, the same prims laid again from what it would write)
  const B = await bakeLand('island', { width: 31 }, 0.5);
  assert.ok(B.bin.length > 0 && B.id.startsWith('island/'));
});
