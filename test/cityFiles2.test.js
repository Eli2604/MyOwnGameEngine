// WP-CITYFILES2 (FEAT-489 stage 2; the showcase audit's G9): what a city building's room holds by its kind (its steps, the
// walls it prefers, the colour lists SOFAS and RUGS and the shops' goods) is a file (public/library/tables/room-layouts.json,
// read by src/files/roomLayouts.js), no longer world/gen/city/furnish.js's code; furnish.js the packer that runs a kind's
// steps. Each room furnished the same as the code furnished it (furnish.js at 52acb9be3, read from git): every room of
// every kind of building (the 8 kinds, five sizes, four seeds) as voxels and as bodies, and every stored room of every
// city building in the scene files (its plan furnished anew, and its stored placements placed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import './scenes.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { furnishRoom, furnishFrom, furnishData, roomRng } from '../src/world/gen/city/furnish.js';
import { ROOM_KINDS, roomLayout, roomList, roomInset } from '../src/files/roomLayouts.js';
import { cityFabric, planOf } from '../src/world/gen/city/cityBuildingIds.js';
import { MODEL_DEFAULTS, floorBand } from '../src/world/gen/city/cityFiles.js';

const ROOT = new URL('../', import.meta.url);
const REV = '52acb9be3';
const PATH = 'src/world/gen/city/furnish.js';
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));
const KINDS = ['apartments', 'offices', 'shop', 'house', 'school', 'hospital', 'police', 'fire'];
const SIZES = [[20, 14, 3, false], [12, 10, 2, false], [32, 18, 4, true], [8, 8, 1, false], [40, 24, 6, true]];
const SEEDS = [1, 7, 4242, 99];

/** Every city building of every scene file (its places', children's and zones' too), with its scene. */
function cityBuildings() {
  const out = [];
  const dir = new URL('public/examples/scenes/', ROOT);
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of readdirSync(new URL(`${d.name}/`, dir))) {
      if (!f.endsWith('.scene.json')) continue;
      const S = JSON.parse(readFileSync(new URL(`${d.name}/${f}`, dir), 'utf8'));
      const seen = new Set();
      const walk = (x) => {
        if (!x || typeof x !== 'object' || seen.has(x)) return;
        seen.add(x);
        if (Array.isArray(x)) return x.forEach(walk);
        if (x.type === 'cityBuilding' && x.params && typeof x.params === 'object') out.push({ scene: d.name, p: x.params });
        for (const v of Object.values(x)) walk(v);
      };
      walk(S);
    }
  }
  return out;
}

/** Each room of a plan's floors [lo, hi) furnished by both, as voxels and as bodies, compared. */
function sameRooms(OLD, P, seed, [lo, hi], label) {
  let n = 0;
  for (const L of P.levels) {
    if (L.floor < lo || L.floor >= hi) continue;
    for (const r of L.rooms) {
      const doors = L.doors.filter((d) => d.a === r.id || d.b === r.id);
      for (const bodies of [false, true]) {
        const f = 2.8 * L.floor;
        const a = furnishRoom(r, { f, doors, rng: roomRng(seed, r), bodies });
        const b = OLD.furnishRoom(r, { f, doors, rng: OLD.roomRng(seed, r), bodies });
        assert.deepEqual(plain(a), plain(b), `${label} ${r.id} (${r.kind}) bodies ${bodies}`);
      }
      n++;
    }
  }
  return n;
}

test('the room layouts: the file has every kind the code furnished, its lists the code\'s', () => {
  const src = execFileSync('git', ['show', `${REV}:${PATH}`], { cwd: new URL('.', ROOT), encoding: 'utf8' });
  const kinds = [...src.matchAll(/case '(\w+)':/g)].map((m) => m[1]);
  assert.deepEqual([...ROOM_KINDS].sort(), [...new Set(kinds)].sort());
  const list = (name) => JSON.parse(src.match(new RegExp(`const ${name} = (\\[.*\\]);`))[1]);
  assert.deepEqual(roomList('sofas'), list('SOFAS'));
  assert.deepEqual(roomList('rugs'), list('RUGS'));
  assert.equal(roomInset, 0.12);
  assert.deepEqual(roomLayout('noSuchKind'), []);
  assert.throws(() => roomList('noSuchList'), /no list/);
  const now = readFileSync(new URL(PATH, ROOT), 'utf8');
  assert.ok(!/const SOFAS = |const RUGS = |switch \(room\.kind\)/.test(now), 'the recipes and lists no longer in furnish.js');
});

test('every kind of building furnished from its plan as the code furnished it, room by room, as voxels and as bodies', async () => {
  const OLD = await oldModule(REV, PATH);
  let rooms = 0;
  const kinds = new Set();
  for (const kind of KINDS) {
    for (const [width, depth, floors, mixed] of SIZES) {
      const P = planOf(cityFabric({ kind, width, depth, floors, floorH: 3.2, mixed }));
      for (const L of P.levels) for (const r of L.rooms) kinds.add(r.kind);
      for (const seed of SEEDS) {
        const label = `${kind} ${width}x${depth}x${floors}${mixed ? ' mixed' : ''} seed ${seed}`;
        assert.deepEqual(plain(furnishData(P, seed)), plain(OLD.furnishData(P, seed)), label);
        rooms += sameRooms(OLD, P, seed, [0, P.floors], label);
      }
    }
  }
  assert.ok(rooms >= 1000, `${rooms} rooms`);
  for (const k of ['living', 'bedroom', 'kitchen', 'bathroom', 'office', 'shop']) assert.ok(kinds.has(k), `the plans have ${k} rooms (${[...kinds]})`);
});

test('the scenes\' city buildings: each furnished anew as the code furnished it, its stored rooms placed the same', async () => {
  const OLD = await oldModule(REV, PATH);
  const B = cityBuildings();
  let rooms = 0, stored = 0, asStored = 0;
  for (const { scene, p } of B) {
    const q = { ...MODEL_DEFAULTS(), ...p };
    const label = `${scene} ${p.file ?? ''}`;
    if (p.furniture?.rooms) {
      const P = planOf(cityFabric(q));
      const band = floorBand(q, P.floors);
      const now = plain(furnishData(P, q.seed, band));
      assert.deepEqual(now, plain(OLD.furnishData(P, q.seed, band)), label);
      if (JSON.stringify(now.rooms) === JSON.stringify(plain(p.furniture.rooms))) asStored++;
      rooms += sameRooms(OLD, P, q.seed, band, label);
      for (const [id, placed] of Object.entries(p.furniture.rooms)) {
        stored++;
        for (const bodies of [false, true]) {
          assert.deepEqual(plain(furnishFrom(placed, { f: 2.8, bodies })), plain(OLD.furnishFrom(placed, { f: 2.8, bodies })), `${label} ${id} bodies ${bodies}`);
        }
      }
    }
  }
  assert.ok(B.length >= 200 && stored >= 100 && rooms >= 100, `${B.length} city buildings, ${stored} stored rooms, ${rooms} rooms furnished anew`);
  // (most stored furniture is what the code makes for its plan today: the file's recipes make it too)
  assert.ok(asStored > 0, `${asStored} buildings' stored furniture made again as it is`);
});
