// WP-AUDITPORT3 (FEAT-488; the showcase audit's G11): the Port city's coast out of code. models/portCoast.js is gone:
// the sea-only coast a model file of records (public/library/models/portLand.json), the land drawn round the places a
// heightmap (public/library/lands/portCoast.land.json, made by tools/authoring/landMaps.mjs from the surface function,
// now the authoring tool's: tools/authoring/lands/portCoast.js), its numbers read from the coast's file by every reader
// (src/files/coastFile.js). Each compared with the module it replaced, read from git at 2e9045b34: the records for every
// placement and a sweep of windows round the ramp, the land's heights on its grid, the railway's fence posts, and every
// constant as its readers see it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { MODELS, resolveParams } from '../src/models/index.js';
import { SHAPE_RULES, SHAPE_MAKERS } from '../src/models/shapeModel.js';
import { RULE_FILES } from '../src/models/recordModel.js';
import * as COAST from '../src/files/coastFile.js';
import { landMap } from '../src/files/landMaps.js';
import { makeArchipelago } from '../src/world/gen/terrain/archipelago.js';
import { coastRoads } from '../src/world/gen/port/coastBake.js';
import { placeTracks, TRACK_Z, railLine } from '../src/world/transport/rail/line.js';
import { RAILWAY_LEN } from '../src/world/transport/rail/plan.js';
import { diskScene, diskSceneFile } from '../src/files/sceneKeys.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';

const ROOT = new URL('../', import.meta.url);
const REV = '2e9045b34';
const OLD = await oldModule(REV, 'src/models/portCoast.js');
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

/** Every portLand of a scene's file (its zones' objects and their children). */
function placements(scene) {
  // (its file as if whole: a world on another, FEAT-493, read with its base's)
  const S = diskSceneFile(scene);
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    if (x.type === 'portLand') out.push(x);
    for (const v of Object.values(x)) walk(v);
  };
  walk(S);
  return out;
}

test('the sea-only coast: a model file of records, the same parameters and the same records as models/portCoast.js portLand', () => {
  const M = MODELS.portLand;
  const O = OLD.portLand;
  assert.ok(M?.fromFile, 'from its file');
  assert.equal(M.label, O.label);
  assert.deepEqual(M.params, O.params, 'its parameters (the editor\'s knobs)');
  const sets = [];
  // (every placement of the Port city's: the five places' coast objects, all seaOnly)
  const placed = placements('portCity');
  assert.equal(placed.length, 5);
  for (const o of placed) {
    assert.equal(o.params.seaOnly, true);
    sets.push(resolveParams(O, o.params));
  }
  // (each parameter at its ends and a middle value)
  const base = resolveParams(O, { seaOnly: true });
  sets.push(base);
  for (const [k, S] of Object.entries(O.params)) if (typeof S.value === 'number') for (const x of [S.min, S.max, (S.min + S.max) / 2 + S.step]) sets.push({ ...base, [k]: x });
  // (windows round the ramp up to the city: on it, across its ends, beside it, through the highway's edges)
  for (const wx of [0.5, 240.5, 500, 615, 617.5, 618, 625, 629.5, 630, 630.5, 640.5, 700]) for (const wz of [-120, -10, 0.5, 40, 79.5, 80.5]) for (const width of [2, 12, 40, 400]) for (const depth of [2, 80]) sets.push({ ...base, wx, wy: 9, wz, width, depth });
  let ramps = 0;
  for (const P of sets) for (const h of [0.25, 0.5, 1]) {
    const want = plain(O.build({ ...P, seaOnly: true }, { h }));
    assert.deepEqual(plain(M.build({ ...P }, { h })), want, `${JSON.stringify(P)} h ${h}`);
    // (seaOnly off: the sea and the ramp here too; its voxels the authoring tool's, coastLand)
    assert.deepEqual(plain(M.build({ ...P, seaOnly: false }, { h })), want, `seaOnly off ${JSON.stringify(P)} h ${h}`);
    if (want.walkBodies) ramps++;
  }
  assert.ok(ramps > 100, `${ramps} builds with the ramp's walk boxes`);
  assert.ok(!existsSync(new URL('src/models/portCoast.js', ROOT)), 'models/portCoast.js is gone');
});

test('the voxel coast is the authoring tool\'s: coastLand builds what portLand built, its surface the old one', async () => {
  const T = await import('../tools/authoring/lands/portCoast.js');
  for (const P of [{ wx: 0.5, wy: 3, wz: 0.5, width: 60, depth: 140 }, { wx: 420.5, wy: 9, wz: 0.5, width: 60, depth: 80 }, { wx: 1300.5, wy: 5, wz: -124.5, width: 80, depth: 60 }])
    for (const h of [1, 2]) assert.deepEqual(plain(T.coastLand.build(resolveParams(OLD.portLand, P), { h })), plain(OLD.portLand.build(resolveParams(OLD.portLand, P), { h })), JSON.stringify(P));
  for (let x = -300; x <= 2100; x += 13) for (let z = -720; z <= 260; z += 11) assert.deepEqual(T.portSurface(x, z), OLD.portSurface(x, z), `${x}, ${z}`);
});

test('the land drawn round the places: the heightmap is the coast\'s function on its grid, the floor beyond it', () => {
  const L = landMap('portCoast');
  assert.ok(L, 'public/library/lands/portCoast.land.json read');
  const head = JSON.parse(readFileSync(new URL('public/library/lands/portCoast.land.json', ROOT), 'utf8'));
  assert.equal(head.from, 'tools/authoring/lands/portCoast.js');
  const drawn = OLD.LANDS.portCoast.drawn;
  // (every grid point, every 3rd row and column: within half its centimetre step, as float32)
  let n = 0, worst = 0;
  for (let k = 0; k < L.nz; k += 3)
    for (let i = 0; i < L.nx; i += 3) {
      const x = L.origin[0] + i * L.cell, z = L.origin[1] + k * L.cell;
      worst = Math.max(worst, Math.abs(L.height(x, z) - Math.max(head.floor, drawn(x, z))));
      n++;
    }
  assert.ok(n > 600000, `${n} points`);
  assert.ok(worst <= 0.005 + 1e-5, `the heights within ${worst} m`);
  // (beyond the grid the coast's sea floor, its deepest: the old function's there too)
  for (const [x, z] of [[-2000, 0], [3000, 0], [500, -2500], [500, 2000], [2600, 900]]) {
    assert.equal(L.height(x, z), head.floor);
    assert.equal(drawn(x, z), head.floor, `the function at ${x}, ${z}`);
  }
});

test('the archipelago draws the map where it drew the function: the same ground round the Port city', () => {
  const spec = diskScene('portCity').archipelago;
  assert.deepEqual(spec.lands, ['portCoast']);
  const A = makeArchipelago(spec);
  // (its sums are maxima: the ground without the land, then the land over it)
  const B = makeArchipelago({ ...spec, lands: [] });
  const drawn = OLD.LANDS.portCoast.drawn;
  let worst = 0;
  for (let x = -900; x <= 2600; x += 17) for (let z = -1300; z <= 1000; z += 19) worst = Math.max(worst, Math.abs(A.heightAt(x, z) - Math.max(B.heightAt(x, z), drawn(x, z))));
  assert.ok(worst <= 0.0051, `within ${worst} m`);
});

test('the railway\'s fences stand where they stood: their posts on the map\'s whole metres', () => {
  const L = landMap('portCoast');
  const P = COAST.RAIL_PLACES.railway;
  const zc = (TRACK_Z.A + TRACK_Z.B) / 2 - P.origin[2];
  let n = 0;
  for (const s of [-1, 1])
    for (let u = 1; u <= RAILWAY_LEN - 1; u += 3) {
      const z = zc + s * 13;
      const a = OLD.portSurface(P.origin[0] + u, P.origin[2] + z).y, b = L.height(P.origin[0] + u, P.origin[2] + z);
      assert.equal(b < -1 ? null : Math.round(COAST.SEA_Y + b - P.origin[1]), a < -1 ? null : Math.round(OLD.SEA_Y + a - P.origin[1]), `post at ${u}, ${z}`);
      n++;
    }
  assert.ok(n >= 400);
});

test('the coast\'s numbers: the file\'s, the same as the module\'s, read so by every reader', async () => {
  for (const k of ['SEA_Y', 'LAND', 'HARBOUR', 'HIGHWAY', 'CITY', 'RAILWAY', 'CITY2', 'RAIL_PLACES', 'QUAY_Z', 'CITY_SHORE', 'CITY_ENTRY', 'ROAD_Z', 'HW', 'HW_HALF', 'CROSS', 'SLIP', 'K', 'YARD', 'BLOCKS', 'CRANE_RAILS', 'GATE_X', 'ROAD_BAND', 'TRACKS', 'TRACK_END', 'CITY_RAMP'])
    assert.deepEqual(COAST[k], OLD[k], k);
  const file = JSON.parse(readFileSync(new URL('public/examples/scenes/portCity/coast.json', ROOT), 'utf8'));
  assert.equal(COAST.SEA_Y, file.seaY);
  assert.deepEqual(COAST.HW, file.hw);
  // (the model file's: its `@rule` coast)
  assert.equal(RULE_FILES.coast(), COAST.COAST);
  // (the bake's roads: coastBake.js as it was, with the module, against it now)
  const OB = await oldModule(REV, 'src/world/gen/port/coastBake.js', { siblings: ['src/models/portCoast.js'] });
  for (const key of ['harbour', 'highway', 'railway', 'city']) assert.deepEqual(plain(coastRoads(key)), plain(OB.coastRoads(key)), `${key}'s roads`);
  // (the railway's places: its tracks in their frames, its models' rules, a car on its track)
  for (const place of ['city', 'railway', 'city2']) assert.deepEqual(plain(placeTracks(place)), plain(OLD.placeTracks(place)), `${place}'s tracks`);
  const R = SHAPE_RULES.railBridge();
  assert.deepEqual([R.railway, R.seaY, R.land], [OLD.RAILWAY.origin, OLD.SEA_Y, OLD.LAND]);
  assert.deepEqual(SHAPE_RULES.railPlaces(), { city: true, city2: true, railway: true });
  const t = railLine().tracks.find((q) => q.place === 'railway');
  const pose = SHAPE_MAKERS.trainCarPose(t, 10);
  assert.ok(pose.origin.every(Number.isFinite) && pose.origin[0] > 0 && pose.origin[0] < OLD.RAILWAY.size[0], 'a car on the railway, in its frame');
  // (no module of the engine reads the old one; the readers read the file)
  const walk = (d) => readdirSync(new URL(d, ROOT), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : e.name.endsWith('.js') ? [`${d}${e.name}`] : []));
  for (const f of walk('src/')) assert.ok(!/from '[^']*models\/portCoast\.js'/.test(readFileSync(new URL(f, ROOT), 'utf8')), `${f} imports models/portCoast.js`);
  for (const f of ['src/world/gen/port/coastBake.js', 'src/models/shapeModel.js', 'src/render/rail.js', 'src/world/transport/rail/line.js', 'src/models/recordModel.js'])
    assert.match(readFileSync(new URL(f, ROOT), 'utf8'), /from '[./]*files\/coastFile\.js'/, f);
});
