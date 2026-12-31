// WP-AUDITPORT5 (FEAT-484, FEAT-486; the showcase audit's G2, G5, G6, G13, G14): the signpost, the landing stage and the
// rope model files of shapes (the stage's moored boat placeRowBoat's), the tree growth marker a model file of records, the
// veranda, greenhouse, tiled shed and garage `entry` model files, and the village props one `entry` model file whose file
// is named by its kind (`idOf`), laid by its kind's parameters (`kinds`, `@clamped`), `bare` for the cobbles, a kind with
// no file and the hitched cart (the ground prop's build). Each built the same as the code it replaced (models/
// landingStage.js, treeGrowth.js, rope.js, villageProp.js and buildingFile.js fileBuilding at 54ffdfa0d, read from git):
// their parameters, their builds for their defaults, each parameter changed in turn, the kinds crossed and every
// placement of every scene file that places them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import './scenes.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { modelDef } from '../src/files/modelFiles.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildingPrims, buildingIgnite, buildingLights } from '../src/models/buildingFile.js';

const ROOT = new URL('../', import.meta.url);
const REV = '54ffdfa0d';

/** Every object of every scene file (its places', children's and zones' too) of these types, with its scene. */
function placements(types) {
  const out = [];
  const dir = new URL('public/examples/scenes/', ROOT);
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of readdirSync(new URL(`${d.name}/`, dir))) {
      if (!f.endsWith('.scene.json')) continue;
      const S = JSON.parse(readFileSync(new URL(`${d.name}/${f}`, dir), 'utf8'));
      const walk = (x) => {
        if (Array.isArray(x)) return x.forEach(walk);
        if (!x || typeof x !== 'object') return;
        if (types.includes(x.type) && (x.params == null || typeof x.params === 'object')) out.push({ scene: d.name, o: x });
        for (const v of Object.values(x)) walk(v);
      };
      walk(S);
    }
  }
  return out;
}

/** Parameter sets: the defaults, each parameter at each option (or its min, max and a middle value, or flipped, or a text changed and emptied). */
function variants(M, base = resolveParams(M, {})) {
  const out = [base];
  for (const [k, S] of Object.entries(M.params)) {
    if (Array.isArray(S.options)) for (const o of S.options) out.push({ ...base, [k]: o });
    else if (typeof S.value === 'boolean') out.push({ ...base, [k]: !S.value });
    else if (typeof S.value === 'number') for (const x of [S.min, S.max, (S.min + S.max) / 2 + (S.step ?? 0)]) if (Number.isFinite(x)) out.push({ ...base, [k]: x });
    else if (typeof S.value === 'string') out.push({ ...base, [k]: `${S.value}x` }, { ...base, [k]: '' });
  }
  return out;
}

const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

/** The same build: its JSON, and each custom prim's test (a cut hull) on a grid over its bounds. */
function sameBuild(a, b, what) {
  assert.deepEqual(plain(a), plain(b), what);
  (a.prims ?? []).forEach((q, i) => {
    if (typeof q.test !== 'function') return;
    const r = b.prims[i], [mn, mx] = q.bounds;
    for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4; v++) for (let w = 0; w <= 4; w++) {
      const P = [mn[0] + ((mx[0] - mn[0]) * u) / 4, mn[1] + ((mx[1] - mn[1]) * v) / 4, mn[2] + ((mx[2] - mn[2]) * w) / 4];
      assert.equal(q.test(...P), r.test(...P), `${what}: prim ${i}'s test at ${P}`);
    }
  });
}

/** Model M built as OLD for each set at each voxel size. */
function compare(name, M, OLD, sets, hs = [0.1, 0.25]) {
  assert.ok(M?.fromFile, `${name}: from its file`);
  assert.deepEqual(M.params, OLD.params, `${name}: its parameters`);
  assert.equal(M.label, OLD.label, `${name}: its label`);
  for (const P of sets) for (const h of hs) sameBuild(M.build({ ...P }, { h }), OLD.build({ ...P }, { h }), `${name} ${JSON.stringify(P)} h ${h}`);
}

test('the signpost: a model file of shapes, built as models/landingStage.js signpost for every placement and parameter', async () => {
  const { signpost: OLD } = await oldModule(REV, 'src/models/landingStage.js');
  const M = MODELS.signpost;
  const sets = variants(OLD, resolveParams(OLD, { to: 'harbour', label: 'To the harbour' }));
  sets.push(...variants(OLD));
  const P = placements(['signpost']);
  for (const { o } of P) sets.push(resolveParams(OLD, o.params ?? {}));
  compare('signpost', M, OLD, sets, [0.1, 0.25, 0.4]);
  const scenes = new Set(P.map((q) => q.scene));
  assert.ok(P.length >= 28 && ['fantasy', 'portCity'].every((s) => scenes.has(s)) /* the intro is a patch over the Fantasy world since WP-VARIANTPLACES: its signposts are Fantasy's */, `${P.length} signposts in ${[...scenes]}`);
});

test('the landing stage: a model file of shapes, its moored boat placeRowBoat\'s, built as models/landingStage.js', async () => {
  const { landingStage: OLD } = await oldModule(REV, 'src/models/landingStage.js');
  const M = MODELS.landingStage;
  const sets = [...variants(OLD), ...variants(OLD, resolveParams(OLD, { boatTo: 'isle', boatLabel: 'A boat to the isle' }))];
  for (const length of [3, 3.5, 4, 7.5, 11, 20]) for (const boatTo of ['', 'isle']) sets.push(resolveParams(OLD, { length, boatTo, sea: 1.15, seed: 7 }));
  const P = placements(['landingStage']);
  for (const { o } of P) sets.push(resolveParams(OLD, o.params ?? {}));
  compare('landingStage', M, OLD, sets);
  assert.ok(P.length >= 1, 'placed in a scene');
  const b = M.build(resolveParams(M, { boatTo: 'isle' }), { h: 0.1 });
  assert.ok(b.floats.length === 1 && b.portals.length === 1 && b.prims.some((q) => q.float === 0), 'its boat: a float, a portal, its prims tied to it');
});

test('the tree growth marker: a model file of records, its record the placement\'s parameters', async () => {
  const { default: OLD } = await oldModule(REV, 'src/models/treeGrowth.js');
  const M = MODELS.treeGrowth;
  assert.equal(M.about, modelDef('treeGrowth').about);
  const sets = [...variants(OLD), { ivy: 1 }, {}];
  for (const { o } of placements(['treeGrowth'])) sets.push(resolveParams(OLD, o.params ?? {}), { ...(o.params ?? {}) });
  compare('treeGrowth', M, OLD, sets);
});

test('the rope: a model file of shapes by its kind, built as models/rope.js', async () => {
  const { default: OLD } = await oldModule(REV, 'src/models/rope.js');
  const M = MODELS.rope;
  const sets = [];
  for (const kind of ['fastrope', 'zipline', 'rappel', 'span']) {
    const base = resolveParams(OLD, { kind });
    sets.push(...variants(OLD, base));
    for (const structure of [true, false]) for (const height of [2.5, 3, 3.5, 8, 40]) for (const length of [2, 9, 45]) sets.push({ ...base, structure, height, length, drop: 6, span: 12 });
  }
  // (what the code read with a default when the placement left it out: the span's line and slack)
  sets.push({ kind: 'span', height: 4, span: 10, structure: true }, { kind: 'zipline', height: 7, drop: 4, span: 12 });
  for (const { o } of placements(['rope'])) sets.push(resolveParams(OLD, o.params ?? {}));
  compare('rope', M, OLD, sets);
});

test('the veranda, greenhouse, tiled shed and garage: entry model files, built as models/buildingFile.js fileBuilding', async () => {
  // (its old source with today's helpers, oldModule's way; a copy of the whole module would read its files into a store of its own)
  const src = execFileSync('git', ['show', `${REV}:src/models/buildingFile.js`], { cwd: fileURLToPath(ROOT), encoding: 'utf8', maxBuffer: 1 << 26 });
  const body = src.match(/export function fileBuilding\(id, label, about = ''\) \{[\s\S]*?\n\}\r?\n/)[0].replace('export ', '');
  const fileBuilding = new Function('buildingPrims', 'buildingIgnite', 'buildingLights', `${body}; return fileBuilding;`)(buildingPrims, buildingIgnite, buildingLights);
  const files = { veranda: ['buildings/veranda', 'Veranda (deck, back wall, roof; open at the front)'], greenhouse: ['buildings/greenhouse', 'Greenhouse (glass on a timber frame)'], tiledShed: ['buildings/tiled-shed', 'Shed with a tiled roof (open front)'], garage: ['buildings/garage', 'Garage'] };
  for (const [name, [id, label]] of Object.entries(files)) {
    const OLD = fileBuilding(id, label);
    assert.equal(MODELS[name].about, OLD.about, `${name}: its about`);
    assert.equal(MODELS[name].file, id);
    compare(name, MODELS[name], OLD, [{}], [0.1, 0.2, 0.25]);
  }
  for (const { o } of placements(Object.keys(files))) assert.ok(MODELS[o.type].build(o.params ?? {}, { h: 0.1 }).prims.length > 0, `${o.type}: its prims`);
});

test('the village props: one entry model file by kind, built as models/villageProp.js for every kind, parameter and placement', async () => {
  const OLDM = await oldModule(REV, 'src/models/villageProp.js');
  const OLD = OLDM.default;
  const M = MODELS.villageProp;
  const D = modelDef('villageProp');
  assert.deepEqual(D.kinds, plain(OLDM.VILLAGE_PROP_PARAMS), 'its kinds\' parameters: the file\'s `kinds`');
  assert.deepEqual(M.params.kind.options, OLDM.PROP_KINDS, 'its kinds');
  const sets = [...variants(OLD)];
  for (const kind of [...OLDM.PROP_KINDS, 'landing']) {
    const base = resolveParams(OLD, { kind });
    sets.push(...variants(OLD, base));
    // (each kind's own ranges: the counts past their kind's max, the logs, a length off the fence's bays, a count not a number)
    for (const count of [0, 1, 2, 3, 4, 5, 6, 7, 2.6, 'x']) sets.push({ ...base, count });
    for (const length of [1, 1.3, 1.9, 2.5, 4, 5.1, 17.3, 60, 75]) sets.push({ ...base, length });
    for (const logs of [-3, 0, 41.6, 84, 90]) sets.push({ ...base, logs });
    sets.push({ ...base, lids: 'nope', load: 'hay', stripes: 'blue', tint: '#c8a070' }, { ...base, tint: 'not a colour' });
    // (the parameters given alone, as a placement may: its kind's own defaults then)
    sets.push({ kind }, { kind, count: 3, seed: 2 }, { kind, length: 3 });
  }
  for (const round of [0, 8, 12, 80]) sets.push(resolveParams(OLD, { kind: 'cart', moves: 'hitched', round }));
  sets.push({ kind: 'cart', moves: 'hitched' }, { kind: 'cobbles', pts: [[0, 0], [3, 1], [6, 0]], half: 0.8 }, { kind: 'cobbles' });
  const P = placements(['villageProp']);
  for (const { o } of P) sets.push(resolveParams(OLD, o.params ?? {}));
  compare('villageProp', M, OLD, sets);
  const scenes = new Set(P.map((q) => q.scene));
  assert.ok(['fantasy', 'beeMeadow', 'aviary', 'petYard'].every((s) => scenes.has(s)) /* the intro: a patch over the Fantasy world since WP-VARIANTPLACES */, `placed in ${[...scenes]}`);
  // (its file by its kind: what the editor's file status shows)
  assert.equal(M.fileStatus({ kind: 'well' }), 'props/village/well');
});

test('the code models are gone; src/models keeps none of them', () => {
  for (const f of ['landingStage', 'treeGrowth', 'rope', 'villageProp']) assert.ok(!existsSync(new URL(`src/models/${f}.js`, ROOT)), `models/${f}.js is gone`);
  assert.ok(!/export function fileBuilding/.test(readFileSync(new URL('src/models/buildingFile.js', ROOT), 'utf8')), 'fileBuilding is gone');
  for (const m of ['signpost', 'landingStage', 'treeGrowth', 'veranda', 'greenhouse', 'tiledShed', 'garage', 'rope', 'villageProp']) assert.ok(MODELS[m]?.fromFile && modelDef(m), `${m}: a model file`);
});
