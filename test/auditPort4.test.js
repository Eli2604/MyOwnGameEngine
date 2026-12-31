// WP-AUDITPORT4 (FEAT-490; the showcase audit's G1, G3, G4, G10): the generators kept in code by the user's decision as thin
// model files (public/library/models/tree.json, climbRock.json, vegetation.json: their labels and parameter lists, their builds
// named makers, models/recordModel.js) and their numbers in rules files read once by the generators (src/files/rules/trees.json,
// climbRock.json, vegetation.json, terrain.json). Every value as before, to the bit: each compared with the code it replaced
// (models/tree.js, treeObjects.js, climbRock.js, vegetation.js and world/gen/terrain/terrain.js at 2e9045b34, read from git):
// every tree kind at several ages, seeds and voxel sizes; climbing rocks over kinds, grades, reliefs, surfaces, seeds and
// sizes (their spec, bounds, field and holds); the vegetation's mixes, forests, crop fields and flowers scattered; the
// terrain's surfaces, area fields, defaults and parameters, and a terrain of every surface built.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODELS, resolveParams } from '../src/models/index.js';
import { TREE_OBJECTS } from '../src/models/treeObjects.js';
import { TREE_KINDS, grownSize } from '../src/sim/treeKinds.js';
import * as ROCK from '../src/models/climbRock.js';
import * as VEG from '../src/models/vegetation.js';
import * as TER from '../src/world/gen/terrain/terrain.js';
import { MODEL_DEFS } from '../src/files/modelFiles.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';

const ROOT = new URL('../', import.meta.url);
const REV = '2e9045b34';
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));
const rngOf = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
// (the editor shows the parameters in their order: their names' order kept)
const keysDeep = (o) => Object.keys(o ?? {});

/** The decimal numbers left in a module's code (its comments and strings taken out; a draw centred, rng() - 0.5, and 1.0 and 0.0 not counted). */
function decimalsIn(path) {
  const src = readFileSync(new URL(path, ROOT), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, "''");
  return (src.match(/(?<![\w.])\d*\.\d+\b/g) ?? []).filter((d) => !['0.5', '1.0', '0.0'].includes(d)).length;
}

test('the tree: a model file of its parameters, its build the maker treeBuild; every kind, age, seed and voxel size as before', async (t) => {
  const OLD = (await oldModule(REV, 'src/models/tree.js')).default;
  const M = MODELS.tree;
  assert.ok(M.fromFile && MODEL_DEFS.tree?.shape?.kind === 'records', 'tree: from its model file');
  assert.equal(M.label, OLD.label);
  assert.deepEqual(M.params, OLD.params, 'its parameters');
  assert.deepEqual(keysDeep(M.params), keysDeep(OLD.params), 'in their order');
  let n = 0;
  const t0 = { old: 0, now: 0 };
  for (const species of Object.keys(TREE_KINDS)) {
    const D = TREE_KINDS[species].defaults ?? {};
    const sizes = [{ ...D }, ...[3, 25, 90].map((age) => ({ ...grownSize(species, age) }))];
    sizes.forEach((size, i) => {
      for (const seed of [1, 7 + i]) {
        const P = resolveParams(M, { species, ...size, seed, varied: (seed + i) % 2, deadBranches: i, bloom: i === 2 ? 0.6 : -1 });
        for (const h of [0.1, 0.25, 0.5, 1]) {
          let a = performance.now();
          const now = M.build({ ...P }, { h, rng: rngOf(seed * 13 + i) });
          t0.now += performance.now() - a;
          a = performance.now();
          const was = OLD.build({ ...P }, { h, rng: rngOf(seed * 13 + i) });
          t0.old += performance.now() - a;
          assert.deepEqual(plain(now), plain(was), `${species} ${JSON.stringify(size)} seed ${seed} h ${h}`);
          n++;
        }
      }
    });
  }
  assert.ok(n >= 25 * 4 * 2 * 4, `${n} trees`);
  // (the cost: a rules read once at the module's load; the builds' times side by side, for the record)
  t.diagnostic(`trees built: ${n}; ${t0.now.toFixed(0)} ms now, ${t0.old.toFixed(0)} ms before`);
  assert.ok(decimalsIn('src/models/tree.js') <= 3, `decimals left in tree.js: ${decimalsIn('src/models/tree.js')}`);
});

test("the trees' palette (oakTree, pineTree …): the same parameters and builds as before", async () => {
  const { TREE_OBJECTS: OLD } = await oldModule(REV, 'src/models/treeObjects.js', { siblings: ['src/models/tree.js'] });
  assert.deepEqual(Object.keys(TREE_OBJECTS), Object.keys(OLD));
  for (const [k, O] of Object.entries(OLD)) {
    const M = TREE_OBJECTS[k];
    assert.equal(M.label, O.label);
    assert.deepEqual(M.params, O.params, `${k}: its parameters`);
    assert.equal(MODELS[k], M, `${k}: registered`);
    const P = resolveParams(O, {});
    for (const h of [0.25, 0.5]) assert.deepEqual(plain(M.build({ ...P }, { h, rng: rngOf(5) })), plain(O.build({ ...P }, { h, rng: rngOf(5) })), `${k} h ${h}`);
  }
});

test('the climbing rock: a model file, its build the maker climbRockBuild; its tables and every rock as before', async () => {
  const OLD = await oldModule(REV, 'src/models/climbRock.js');
  const M = MODELS.climbRock;
  assert.ok(M.fromFile && MODEL_DEFS.climbRock?.shape?.kind === 'records');
  assert.equal(M.label, OLD.default.label);
  assert.deepEqual(M.params, OLD.default.params);
  assert.deepEqual(keysDeep(M.params), keysDeep(OLD.default.params));
  for (const k of ['ROCK_KINDS', 'GRADES', 'HOLD_COLOURS', 'GYM_GRADES', 'SIT_START', 'SLOPER', 'HOLD_KIND', 'CLIMB_ROCK_FILE']) assert.deepEqual(ROCK[k], OLD[k], k);
  const sets = [];
  for (const kind of Object.keys(OLD.ROCK_KINDS))
    for (const grade of Object.keys(OLD.GRADES))
      for (const [relief, surface] of [['plain', 'rock'], ['natural', 'rock'], ['plain', 'gym']])
        for (const seed of [1, 4, 9]) sets.push({ kind, grade, relief, surface, seed, width: 2 + seed, height: 3 + seed * 0.8, routes: 1 + (seed % 5), volumes: seed % 3, belay: seed > 4 ? 'top rope' : 'none' });
  sets.push({ lean: 45, surface: 'gym', routes: 4, seed: 3 }, { lean: 16, surface: 'gym', belay: 'lead', seed: 2 }, { lean: -20, relief: 'natural', spacing: 0.3 }, { depth: 5, spacing: 0.6, seed: 11 }, { topRope: 'top rope', topOut: true });
  let n = 0;
  for (const given of sets) {
    const P = resolveParams(OLD.default, given);
    const now = M.build({ ...P }, { h: 0.25 }), was = OLD.default.build({ ...P });
    assert.deepEqual(now.climbRocks, was.climbRocks, `spec ${JSON.stringify(given)}`);
    const [a, b] = [now.prims[0], was.prims[0]];
    assert.deepEqual({ ...a, test: null }, { ...b, test: null }, `prim ${JSON.stringify(given)}`);
    // (its field: the custom prim's test and the SDF on a grid over its bounds)
    const sn = ROCK.rockSDF(now.climbRocks[0].spec), sw = OLD.rockSDF(was.climbRocks[0].spec);
    const [lo, hi] = a.bounds;
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 9; j++)
        for (let k = 0; k < 7; k++) {
          const x = lo[0] + ((hi[0] - lo[0]) * (i + 0.37)) / 9, y = lo[1] + ((hi[1] - lo[1]) * (j + 0.41)) / 9, z = lo[2] + ((hi[2] - lo[2]) * (k + 0.29)) / 7;
          assert.equal(sn(x, y, z), sw(x, y, z));
          assert.equal(a.test(x, y, z), b.test(x, y, z));
        }
    n++;
  }
  assert.ok(n >= 108, `${n} rocks`);
  // (their holds: a plain cliff, a natural overhang, a slab, a gym's steep wall; each kind of feature in them)
  for (const given of [{ kind: 'cliff', width: 2.5, height: 3 }, { kind: 'overhang', relief: 'natural', width: 3, height: 3.5, seed: 2 }, { kind: 'slab', grade: 'easy', width: 2, height: 3, seed: 5 }, { surface: 'gym', lean: 30, width: 3, height: 3.5, routes: 2, volumes: 1, seed: 6 }]) {
    const S = ROCK.rockSpec(given), W = OLD.rockSpec(given);
    assert.deepEqual(S, W);
    const hn = ROCK.extractHolds(S), hw = OLD.extractHolds(W);
    assert.deepEqual(hn.holds, hw.holds, `holds ${JSON.stringify(given)}`);
    assert.ok(hn.holds.length > 5);
    assert.deepEqual(ROCK.holdsNear(hn, [0, 1.5, 0], 0.8).map((q) => q.id), OLD.holdsNear(hw, [0, 1.5, 0], 0.8).map((q) => q.id));
  }
  assert.equal(ROCK.sloperShare(33), OLD.sloperShare(33));
  assert.ok(decimalsIn('src/models/climbRock.js') <= 3, `decimals left in climbRock.js: ${decimalsIn('src/models/climbRock.js')}`);
});

test("the vegetation: its patch a model file, its tables and the scatter's numbers a rules file; every mix scattered as before", async () => {
  const OLD = await oldModule(REV, 'src/models/vegetation.js');
  const M = MODELS.vegetation;
  assert.ok(M.fromFile && MODEL_DEFS.vegetation?.shape?.kind === 'records');
  assert.equal(M.label, OLD.default.label);
  assert.deepEqual(M.params, OLD.default.params, "the patch's parameters");
  assert.deepEqual(keysDeep(M.params), keysDeep(OLD.default.params));
  assert.deepEqual(M.build(resolveParams(M, {}), { h: 0.25 }), OLD.default.build());
  for (const k of ['VEG_MIXES', 'SHRUB_MIXES', 'FORESTS', 'CROP_FIELDS', 'VEG_PARAMS', 'VEG_KEYS', 'FLOWER_COLOURS']) assert.deepEqual(VEG[k], OLD[k], k);
  assert.deepEqual(keysDeep(VEG.VEG_PARAMS), keysDeep(OLD.VEG_PARAMS));
  const ell = (a, b) => (x, z) => ((x - 10) / a) ** 2 + ((z - 8) / b) ** 2 <= 1;
  const at = (x, z) => ({ x: x * 0.98 + z * 0.17 + 3, z: -x * 0.17 + z * 0.98 - 2 });
  const settings = [
    ...Object.keys(OLD.VEG_MIXES).map((m, i) => ({ trees: `mix: ${m}`, treeDensity: 3 + i, treeAge: 20 + 9 * i, ageSpread: (i % 5) / 4, vegSeed: i + 1 })),
    ...Object.keys(OLD.SHRUB_MIXES).map((m, i) => ({ shrubs: 10 + i, shrubKind: `mix: ${m}`, vegSeed: 3 + i })),
    ...Object.values(OLD.FORESTS).map((F, i) => ({ ...F, vegSeed: 11 + i, webs: 2, stones: 1.5, stoneSize: 0.8 })),
    ...Object.values(OLD.CROP_FIELDS).map((F) => ({ ...F, cornRowAngle: 30 })),
    ...Object.keys(OLD.FLOWER_COLOURS).map((c, i) => ({ flowers: 2 + i, flowerColor: c, vegSeed: 20 + i })),
    { flowers: 3, flowerColor: 'wildflowers', mushrooms: 0.4, grassTufts: 2, deadWood: 4, webs: 3 },
    { trees: 'oak', treeDensity: 60, shrubs: 80, vegSeed: 4 },
    { trees: 'pine', treeDensity: 5, deadWood: 6, stones: 4, mushrooms: 1.2 },
  ];
  for (const v of settings)
    for (const [inside, box] of [[ell(9, 7), [1, 1, 19, 15]], [() => true, [0, 0, 24, 12]]])
      for (const opts of [{}, { max: 300, maxCover: 500, maxFlowers: 400 }])
        assert.deepEqual(VEG.scatter(v, inside, box, at, opts), OLD.scatter(v, inside, box, at, opts), JSON.stringify(v));
  const box = [0, 0, 18, 14], r = () => rngOf(3);
  assert.deepEqual(VEG.sowRows(8, 25, ell(8, 6), box, at, r()), OLD.sowRows(8, 25, ell(8, 6), box, at, r()));
  for (const p of [{ shape: 'ellipse', width: 6, depth: 4 }, { shape: 'rectangle', width: 6, depth: 4 }]) for (const [x, z] of [[2.9, 0.1], [2.5, 1.9], [0, 2.1]]) assert.equal(VEG.patchInside(p)(x, z), OLD.patchInside(p)(x, z));
});

test("the terrain: its tables, area fields, defaults and parameters a rules file; a terrain of every surface built as before", async () => {
  const OLD = await oldModule(REV, 'src/world/gen/terrain/terrain.js', { siblings: ['src/models/vegetation.js'] });
  for (const k of ['SURFACES', 'SURFACE_KEYS', 'AREA_PARAMS', 'PLACE_AREA', 'DEFAULT_AREAS']) assert.deepEqual(TER[k], OLD[k], k);
  assert.deepEqual(keysDeep(TER.AREA_PARAMS), keysDeep(OLD.AREA_PARAMS), "the area's fields in their order");
  assert.deepEqual(keysDeep(TER.SURFACES), keysDeep(OLD.SURFACES));
  const M = MODELS.terrain, O = OLD.default;
  assert.equal(M.label, O.label);
  assert.equal(M.about, O.about);
  assert.equal(M.ground, O.ground);
  assert.deepEqual(M.params, O.params, "the terrain's parameters");
  assert.deepEqual(keysDeep(M.params), keysDeep(O.params));
  for (let m = 0; m <= 1; m += 0.05) assert.deepEqual(TER.grassColor(m), OLD.grassColor(m));
  for (const [x, z] of [[0.3, 1.7], [12.5, -4.2], [-30, 8]]) assert.equal(TER.roughness(x, z, 7), OLD.roughness(x, z, 7));
  // (a terrain of every surface, an area each, with the characters' and the vegetation's fields left at their defaults; a
  // pond in grass, a dune with marram, wildlife, a feathered edge, the sea)
  const keys = OLD.SURFACE_KEYS;
  const areas = keys.map((surface, i) => TER.newArea({ name: surface, surface, x: -24 + (i % 8) * 7, z: -14 + Math.floor(i / 8) * 7, width: 6, depth: 5, height: (i % 3) - 1, slope: 1.5, noise: 0.2 * (i % 2), level: 0.4, snow: 0.5, feather: i % 4 ? 0 : 1.5, profile: ['smooth', 'linear', 'dome'][i % 3], mode: i % 5 ? 'add' : 'level' }));
  areas.push(TER.newArea({ name: 'Pond', x: 20, z: 12, width: 6, depth: 5, height: -1.2, surface: 'water', level: -0.2 }));
  areas.push(TER.newArea({ name: 'Dunes', x: -20, z: 14, width: 10, depth: 8, height: 0.5, surface: 'desert', character: 'dune', duneMarram: 0.8, wildlife: 'butterfly, fish', wildlifeDensity: 4 }));
  for (const [surface, sea] of [['grass', false], ['sand', true], ['snow', false]])
    for (const h of [0.25, 0.5]) {
      const P = resolveParams(O, { width: 60, depth: 40, surface, sea, tall: 0.4, edge: surface === 'snow' ? 3 : 0, areas: plain(areas), seed: 3 });
      assert.deepEqual(TER.terrainField(P, h), OLD.terrainField(P, h), `field ${surface} h ${h}`);
      const now = M.build(plain(P), { h }), was = O.build(plain(P), { h });
      const fns = (b) => Object.fromEntries(Object.entries(b).filter(([, v]) => typeof v !== 'function'));
      assert.deepEqual(fns(now), fns(was), `build ${surface} h ${h}`);
      for (const k of ['snow', 'snowKeep']) {
        assert.equal(typeof now[k], typeof was[k], k);
        if (now[k]) for (const [x, z] of [[0, 0], [-24, -14], [10, 5], [29, 19]]) assert.equal(now[k](x, z), was[k](x, z));
      }
      assert.deepEqual(TER.areaSwarms(P), OLD.areaSwarms(P));
    }
  // (a new terrain: its areas its own, each with an id)
  const o = M.create({ type: 'terrain', params: {} });
  assert.equal(o.params.areas.length, OLD.DEFAULT_AREAS.length);
  assert.ok(o.params.areas.every((a) => a.id && a !== TER.DEFAULT_AREAS[0]));
});

test('the rules files are what the generators read (once, at load)', async () => {
  const read = (n) => JSON.parse(readFileSync(new URL(`src/files/rules/${n}.json`, ROOT), 'utf8'));
  const T = read('trees'), C = read('climbRock'), V = read('vegetation'), R = read('terrain');
  assert.deepEqual(ROCK.ROCK_KINDS, C.kinds);
  assert.deepEqual(ROCK.HOLD_KIND, C.holdKinds);
  assert.ok(T.form && T.pine && T.branching && T.ancientOak, 'trees.json: its forms');
  assert.deepEqual(VEG.FORESTS, V.forests);
  assert.deepEqual(TER.SURFACES, R.surfaces);
  for (const f of ['src/models/tree.js', 'src/models/climbRock.js']) assert.ok(!/^export default/m.test(readFileSync(new URL(f, ROOT), 'utf8')), `${f}: no model object of its own (its model file's)`);
});
