// WP-CITYFILES3 (FEAT-489 stage 3; the showcase audit's G9): the city building is a model file, public/library/models/
// cityBuilding.json: an `entry` over its building file, its band of floors the file's `ctx`, its doors' and stairs' portals
// and its spawn `emit`s from its plan's entrance and stair core; what it runs in code (its file's id, read or missing,
// its walls' colour, its rooms furnished) and the city's API are models/cityFiles.js; models/cityBuilding.js is gone.
// Each building built the same as the code built it (models/cityBuilding.js at 26c3ec9b1, read from git): every city
// building of the scene files (portCity, parkCity, region: the Park city's files made in memory, loadCityFiles) and fresh
// ones of the 8 kinds (bands of floors, stairs and doors to other places, colours, the old 'box', stored furniture), their
// prims (what is voxelized), portals, spawn, seats, bodies, fire and plan; a sample voxelized both ways.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import './scenes.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { MODELS } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import * as API from '../src/world/gen/city/cityFiles.js';
import * as MAKERS from '../src/models/cityFiles.js';
// (the city's API world/gen/city/cityFiles.js since WP-CITYFILES4, FEAT-489 stage 4; the model file's makers models/cityFiles.js)
const NOW = { ...API, ...MAKERS };
import { cityBuildingFileFor } from '../src/world/gen/city/cityBuildingDesign.js';
import { modelDef } from '../src/files/modelFiles.js';

const ROOT = new URL('../', import.meta.url);
const REV = '26c3ec9b1';
const PATH = 'src/models/cityBuilding.js';
const SCENES = ['portCity', 'parkCity', 'region'];
const KINDS = ['apartments', 'offices', 'shop', 'house', 'school', 'hospital', 'police', 'fire'];
const scene = (k) => JSON.parse(readFileSync(new URL(`public/examples/scenes/${k}/${k}.scene.json`, ROOT), 'utf8'));
const DEF = () => NOW.MODEL_DEFAULTS();

/** A build made comparable: its functions (a custom prim's tests) named, the rest as it is (shared meshes compared by reference first). */
function norm(v, seen = new Map()) {
  if (typeof v === 'function') return 'fn';
  if (v == null || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  if (seen.has(v)) return seen.get(v);
  if (Array.isArray(v)) {
    const out = [];
    seen.set(v, out);
    for (const x of v) out.push(norm(x, seen));
    return out;
  }
  const out = {};
  seen.set(v, out);
  for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = norm(x, seen);
  return out;
}

/** The same build both ways (or the same error). */
function same(OLD, p, h, label) {
  let a, b, ea, eb;
  try { a = MODELS.cityBuilding.build({ ...p }, { h }); } catch (e) { ea = e; }
  try { b = OLD.default.build({ ...p }, { h }); } catch (e) { eb = e; }
  assert.equal(ea?.message, eb?.message, `${label} h ${h}: the same error`);
  if (ea) return null;
  assert.deepStrictEqual(norm(a), norm(b), `${label} h ${h}`);
  return a;
}

test('the city building is a model file: models/cityBuilding.js gone, its parameters the code\'s', async () => {
  const OLD = await oldModule(REV, PATH);
  assert.ok(!existsSync(new URL(PATH, ROOT)), 'models/cityBuilding.js deleted');
  const M = MODELS.cityBuilding;
  assert.ok(M.fromFile && modelDef('cityBuilding')?.shape?.kind === 'entry', 'an entry model file');
  assert.deepStrictEqual(norm(M.params), norm(OLD.default.params));
  assert.equal(M.label, OLD.default.label);
  assert.deepStrictEqual(DEF(), OLD.MODEL_DEFAULTS());
  // (the API the same: the band of floors, the stored furniture's key, a scene's buildings and files)
  for (const [p, F] of [[{ floorFrom: 3, floorTo: 0 }, 8], [{ floorFrom: 3 }, 8], [{ floorFrom: 2, floorTo: 5 }, 8], [{ floorFrom: 9, floorTo: 0 }, 8], [{ floorFrom: 1.6, floorTo: 2.4 }, 4]])
    assert.deepEqual(NOW.floorBand(p, F), OLD.floorBand(p, F));
  assert.equal(NOW.furnitureOf({ seed: 7 }, 'f', [1, 3]), OLD.furnitureOf({ seed: 7 }, 'f', [1, 3]));
  for (const k of SCENES) {
    const S = scene(k);
    assert.deepStrictEqual(NOW.cityBuildingsOf(S), OLD.cityBuildingsOf(S), k);
    assert.deepStrictEqual(NOW.cityFilesOf(S), OLD.cityFilesOf(S), k);
  }
});

test('the scenes\' city buildings (portCity, parkCity, region) built as the code built them', async () => {
  const OLD = await oldModule(REV, PATH);
  let n = 0, full = 0, shell = 0, portals = 0, stairs = 0, bodies = 0;
  for (const k of SCENES) {
    const S = scene(k);
    // (the Park city's files made in memory, as the page makes them: not on the disk)
    await NOW.loadCityFiles(S);
    assert.ok(NOW.cityFilesReady(S), `${k}: its files read or made`);
    const B = NOW.cityBuildingsOf(S);
    assert.ok(B.length > 0, k);
    const seen = new Set();
    for (const p0 of B) {
      const p = { ...DEF(), ...p0 };
      const key = JSON.stringify(p);
      if (seen.has(key)) continue;
      seen.add(key);
      const label = `${k} ${p.file} ${p.detail} ${p.floorFrom}-${p.floorTo}`;
      // (as both its fileStatus and the code name its file)
      assert.equal(MODELS.cityBuilding.fileStatus(p), OLD.cityFileIdOf(p), label);
      for (const h of p.detail === 'full' ? [0.2] : [0.5, 1]) {
        const a = same(OLD, p, h, label);
        if (!a) continue;
        n++;
        if (p.detail === 'full') full++;
        else shell++;
        portals += (a.portals ?? []).length;
        stairs += (a.portals ?? []).filter((q) => q.label.startsWith('Stairs')).length;
        bodies += (a.furniture ?? []).length;
      }
    }
  }
  assert.ok(n >= 300 && full >= 100 && shell >= 100, `${n} builds: ${full} full, ${shell} shells`);
  assert.ok(portals > 50 && stairs > 0 && bodies > 1000, `${portals} portals (${stairs} stairs), ${bodies} bodies`);
});

test('fresh city buildings of the 8 kinds: bands of floors, doors and stairs to other places, colours, stored furniture', async () => {
  const OLD = await oldModule(REV, PATH);
  const SIZES = [[20, 14, 3, false, 2.8], [12, 10, 2, false, 3.2], [32, 18, 6, true, 3.6], [8, 9, 1, false, 2.8]];
  let n = 0, stairs = 0;
  for (const kind of KINDS) {
    for (const [width, depth, floors, mixed, floorH] of SIZES) {
      const fab = { ...DEF(), kind, width, depth, floors, mixed, floorH, seed: 11 };
      await cityBuildingFileFor(fab);
      const variants = [
        { detail: 'shell', doorTo: 'inside' },
        { detail: 'box', doorTo: 'inside', color: '#a05030' },
        { detail: 'shell' },
        { detail: 'full', exitTo: '..' },
        { detail: 'full', exitTo: '..', bodies: false, seed: 4242 },
        { detail: 'full', floorFrom: 1, floorTo: 3, upTo: 'up', downTo: 'down' },
        { detail: 'full', floorFrom: floors - 1, downTo: 'down', seed: 99 },
        { detail: 'full', floorFrom: 0, floorTo: 1, upTo: 'up', exitTo: '..', color: '#334455' },
      ];
      for (const v of variants) {
        const p = { ...fab, ...v };
        for (const h of p.detail === 'full' ? [0.2, 0.3] : [0.25, 0.5, 1]) {
          const a = same(OLD, p, h, `${kind} ${width}x${depth}x${floors} ${JSON.stringify(v)}`);
          if (a) n++;
          stairs += (a?.portals ?? []).filter((q) => q.label.startsWith('Stairs')).length;
        }
      }
      // (its stored furniture placed: of its file, seed and band, and of another one's, not read)
      const p = { ...fab, detail: 'full' };
      const id = NOW.cityFileOf(p);
      const { furnishData } = await import('../src/world/gen/city/furnish.js');
      const data = furnishData(NOW.cityFileRead(id).plan, p.seed, [0, floors]);
      for (const of of [NOW.furnitureOf(p, id, [0, floors]), 'other:1:0-1', undefined]) {
        n++;
        same(OLD, { ...p, furniture: { ...data, ...(of ? { of } : {}) } }, 0.2, `${kind} ${width}x${depth}x${floors} stored (${of})`);
      }
    }
  }
  assert.ok(n >= 600 && stairs >= 50, `${n} builds, ${stairs} stairs`);
  // (a set with no file: in node an error, both ways)
  assert.throws(() => MODELS.cityBuilding.build({ ...DEF(), width: 43.5, depth: 21.5, floors: 13, kind: 'school' }, { h: 0.5 }), /cityBuilding: no file for/);
  same(OLD, { ...DEF(), width: 43.5, depth: 21.5, floors: 13, kind: 'school' }, 0.5, 'no file');
});

test('a sample voxelized both ways: the same voxels, portals, spawn, seats and bodies', async () => {
  const OLD = await oldModule(REV, PATH);
  const NEW = MODELS.cityBuilding;
  const print = (w) => {
    let x = 0;
    for (const a of [w.mat, w.temp]) for (let i = 0; i < a.length; i++) x = (x * 31 + Math.round(a[i] * 1e3)) % 2147483647;
    return { x, solids: w.solidCount, portals: w.portals, spawn: w.spawn, seats: (w.seats ?? []).length, bodies: (w.bodies ?? w.furniture ?? []).length };
  };
  const cases = [
    [{ kind: 'house', width: 8, depth: 9, floors: 2, floorH: 2.8, detail: 'full', exitTo: '..' }, 0.2, [12, 9, 13]],
    [{ kind: 'shop', width: 12, depth: 10, floors: 2, floorH: 3.2, detail: 'full', floorFrom: 1, downTo: 'down' }, 0.2, [16, 8, 14]],
    [{ kind: 'apartments', width: 20, depth: 14, floors: 3, floorH: 2.8, detail: 'shell', doorTo: 'in' }, 0.5, [26, 14, 20]],
    [{ kind: 'offices', width: 32, depth: 18, floors: 6, floorH: 3.6, mixed: true, detail: 'shell', doorTo: 'in' }, 1, [38, 26, 24]],
  ];
  for (const [given, h, size] of cases) {
    const p = { ...DEF(), seed: 11, ...given };
    await cityBuildingFileFor(p);
    const world = (M) => {
      MODELS.cityBuilding = M;
      try {
        return buildScene({ world: { size, h }, objects: [{ type: 'cityBuilding', x: size[0] / 2, z: size[2] / 2, params: p }] }).world;
      } finally {
        MODELS.cityBuilding = NEW;
      }
    };
    const a = print(world(NEW)), b = print(world(OLD.default));
    assert.ok(a.solids > 1000, `${given.kind}: built (${a.solids} solids)`);
    assert.deepStrictEqual(norm(a), norm(b), `${given.kind} ${given.detail} h ${h}`);
  }
});
