// WP-CITYFILES1 (FEAT-489 stage 1; the showcase audit's G9): the pieces the city's rooms are furnished with are a file
// (public/library/tables/room-pieces.json, read by src/files/roomPieces.js), no longer world/gen/city/furnish.js's code.
// Each piece made the same as the code made it (furnish.js at 903960510, read from git): every piece of every city
// building's stored furniture in every scene file (as voxels and as bodies), each piece with its defaults and other
// arguments, and every room of every kind of building furnished from its plan for several seeds (the packer and the
// rooms' recipes are still code: what they place must not change).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import './scenes.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { furnishFrom, furnishData } from '../src/world/gen/city/furnish.js';
import { ROOM_PIECES, roomPiece } from '../src/files/roomPieces.js';
import { cityFabric, planOf } from '../src/world/gen/city/cityBuildingIds.js';

const ROOT = new URL('../', import.meta.url);
const REV = '903960510';
const PATH = 'src/world/gen/city/furnish.js';
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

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

test('the room pieces: the file holds every piece the code made but the chairs (the chair model file\'s)', () => {
  const src = execFileSync('git', ['show', `${REV}:${PATH}`], { cwd: new URL('.', ROOT), encoding: 'utf8' });
  const names = src.match(/const PIECES = \{([^}]*)\}/)[1].split(',').map((s) => s.trim()).filter(Boolean);
  assert.deepEqual([...ROOM_PIECES].sort(), names.filter((n) => n !== 'armchair' && n !== 'chairPiece').sort());
  const now = readFileSync(new URL(PATH, ROOT), 'utf8');
  for (const n of ROOM_PIECES) assert.ok(!new RegExp(`const ${n} = \\(`).test(now), `${n}: no longer made in furnish.js`);
  assert.throws(() => roomPiece('noSuchPiece'), /no piece/);
});

test('the room pieces: each made as the code made it, with its defaults and other arguments', async () => {
  const OLD = await oldModule(REV, PATH);
  const col = [0.4, 0.5, 0.6];
  const makes = [
    ['sofa', col], ['sofa', col, 1.4], ['sofa', col, 1.73], ['bookshelf'], ['bookshelf', 0.8], ['bookshelf', 1.2, 2.2], ['tv'], ['lamp'], ['wardrobe'],
    ['bed', 1.4, col], ['bed', 0.9, [0.4, 0.4, 0.5]], ['bed', 1.53, col], ['hospitalBed'], ['nightstand'], ['desk'], ['desk', 1.4, 0.7], ['desk', 1.0, 0.5],
    ['desk', 1.4, 0.8, true], ['desk', 1.2, 0.65, false], ['counter', 0.6], ['counter', 2.37], ['stove'], ['fridge'], ['bath'], ['shower'], ['basin'], ['toilet'],
    ['towel'], ['shelf', 1.2, 'paper', [0.9, 0.88, 0.8]], ['shelf', 3.1, 'plastic', col], ['lockers', 2.0], ['lockers', 3.0], ['blackboard', 2.6], ['mailboxes'],
    ['bench'], ['bench', 2.1], ['plant'], ['washer'], ['coatRack'], ['hoseRack', 2.0], ['bunk'], ['rugPiece', 2.2, 1.6, col], ['coffeeTable'], ['wardCurtain'],
    ['tablePiece', 1.6, 0.9, col], ['tablePiece', 3.3, 1.1, [0.5, 0.4, 0.3]], ['armchair'], ['chairPiece', 'wooden'], ['chairPiece', 'office'], ['chairPiece', 'armchair', 0.8],
  ];
  for (const make of makes) {
    for (const [q, X, Z] of [[0, 0, 0], [1, 2.5, -1.25], [2, -3.1, 4.7], [3, 0.35, 7.05]]) {
      const placed = [[make, q, X, Z]];
      for (const bodies of [false, true]) for (const f of [0, 2.8]) {
        assert.deepEqual(plain(furnishFrom(placed, { f, bodies })), plain(OLD.furnishFrom(placed, { f, bodies })), `${JSON.stringify(make)} q ${q} f ${f} bodies ${bodies}`);
      }
    }
  }
});

test('the scenes\' city buildings: their stored furniture made as the code made it, room by room', async () => {
  const OLD = await oldModule(REV, PATH);
  const B = cityBuildings();
  let rooms = 0;
  const used = new Set();
  for (const { scene, p } of B) {
    for (const [id, placed] of Object.entries(p.furniture?.rooms ?? {})) {
      rooms++;
      for (const [make] of placed) used.add(make[0]);
      for (const bodies of [false, true]) {
        assert.deepEqual(plain(furnishFrom(placed, { f: 2.8, bodies })), plain(OLD.furnishFrom(placed, { f: 2.8, bodies })), `${scene} ${p.file} ${id} bodies ${bodies}`);
      }
    }
  }
  assert.ok(B.length >= 200 && rooms >= 100, `${B.length} city buildings, ${rooms} furnished rooms`);
  assert.ok(used.size >= 20, `pieces used: ${[...used]}`);
});

test('every kind of building furnished from its plan as the code furnished it (the rooms\' recipes and the packer)', async () => {
  const OLD = await oldModule(REV, PATH);
  for (const kind of ['apartments', 'offices', 'shop', 'house', 'school', 'hospital', 'police', 'fire']) {
    for (const [width, depth, floors, mixed] of [[20, 14, 3, false], [12, 10, 2, false], [32, 18, 4, true]]) {
      const P = planOf(cityFabric({ kind, width, depth, floors, floorH: 3.2, mixed }));
      for (const seed of [1, 7, 4242]) {
        assert.deepEqual(plain(furnishData(P, seed)), plain(OLD.furnishData(P, seed)), `${kind} ${width}x${depth}x${floors}${mixed ? ' mixed' : ''} seed ${seed}`);
      }
    }
  }
});
