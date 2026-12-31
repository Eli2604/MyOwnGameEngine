import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { readGlb, readGlbMesh } from '../src/objects/glbRead.js';
import { compactGlb, weldPositions } from '../src/objects/glbCompact.js';
import { makeCityBuildingFiles, cityBuildingFileId, cityFabric } from '../src/world/gen/city/cityBuildingDesign.js';
import { cityBuildingsOf } from '../src/world/gen/city/cityFiles.js';
import { diskScene, diskSceneFile } from '../src/files/sceneKeys.js';
import { toSceneFile, readSceneFile } from '../src/files/sceneFile.js';
import { liftPlaces } from '../src/models/composite.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { GENERATOR_RUNS } from '../src/world/gen/city/plan.js';
import { citiesSaved } from '../src/world/gen/city/citySaved.js';
import { LIBRARY_SETS, CITY_SCENES } from '../tools/authoring/makeCity.mjs';

/**
 * The city's files (FEAT-220): its building files small (no normals, the same points one, 16-bit indices: objects/
 * glbCompact.js) and every building read back as the generator makes it; the Port city's insides stored once in its
 * scene's file (an older file with both copies reads the same); the buildings' voxel claims kept between builds (the
 * same world built again); the houses' plaster partitions; a city placed in the editor saved with its layout and
 * furniture, read from the file the next time.
 */
const LIB = new URL('../public/library/objects/', import.meta.url);
const copy = (o) => JSON.parse(JSON.stringify(o));
// (as if whole: the region a world on the Port city, FEAT-493, read with its base's)
const sceneFile = (k) => diskSceneFile(k);

/** Every city building's file on the disk: [id]. */
function cityFiles() {
  const out = [];
  const base = new URL('buildings/city/', LIB);
  for (const d of readdirSync(base, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    if (d.name !== 'parts') out.push(`buildings/city/${d.name}`);
    else for (const q of readdirSync(new URL('parts/', base), { withFileTypes: true })) if (q.isDirectory()) out.push(`buildings/city/parts/${q.name}`);
  }
  return out;
}

/** A mesh's triangles region by region: each corner's point, its region's name, colour and material. */
const soup = (m) => m.regions.map((R) => ({ name: R.name, color: R.color, material: R.material, t: Array.from(R.index, (i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]).flat() }));
function sameSoup(a, b, at, eps = 0) {
  assert.equal(a.length, b.length, `${at}: regions`);
  a.forEach((R, r) => {
    const Q = b[r];
    assert.deepEqual([R.name, R.color, R.material], [Q.name, Q.color, Q.material], `${at}: region ${r}`);
    assert.equal(R.t.length, Q.t.length, `${at}: region ${r}'s triangles`);
    for (let i = 0; i < R.t.length; i++) if (Math.abs(R.t[i] - Q.t[i]) > eps) assert.fail(`${at}: region ${r}, corner value ${i}: ${R.t[i]} against ${Q.t[i]}`);
  });
}

test('the city building files are small: no normals, their points welded, 16-bit indices; their entries say their sizes', () => {
  const ids = cityFiles();
  assert.ok(ids.length > 400, `${ids.length} files`);
  let bytes = 0;
  for (const id of ids) {
    const dir = new URL(`${id}/`, LIB);
    const E = JSON.parse(readFileSync(new URL('entry.json', dir), 'utf8'));
    const b = readFileSync(new URL(E.main ?? 'object.glb', dir));
    bytes += b.length;
    const { json } = readGlb(new Uint8Array(b));
    const prims = json.meshes[0].primitives;
    assert.ok(prims.every((p) => p.attributes.NORMAL == null), `${id}: no normals`);
    const n = json.accessors[prims[0].attributes.POSITION].count;
    if (n < 65535) assert.ok(prims.every((p) => json.accessors[p.indices].componentType === 5123), `${id}: 16-bit indices`);
    assert.equal(E.files.find((f) => f.name === (E.main ?? 'object.glb')).size, b.length, `${id}: its size in its entry`);
    // (made small again: nothing more to take out)
    assert.equal(compactGlb(new Uint8Array(b)).length, b.length, `${id}: compact`);
  }
  // (15.7 MB of meshes before FEAT-220)
  assert.ok(bytes < 4.5e6, `${(bytes / 1e6).toFixed(2)} MB`);
});

test('a .glb made small reads back the same triangles; points welded bit for bit, -0 and 0 apart', () => {
  const pos = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, -0, 0, 0, 0, 1, 0]);
  const { pos: P, lists } = weldPositions(pos, [Uint32Array.from([0, 1, 2]), Uint32Array.from([3, 4, 5])]);
  assert.deepEqual(Array.from(P), [0, 0, 0, 1, 0, 0, 0, 1, 0, -0, 0, 0]);
  assert.ok(Object.is(P[9], -0));
  assert.deepEqual(lists.map((L) => Array.from(L)), [[0, 1, 2], [1, 3, 2]]);
});

test('every city building read back as the generator makes it: its entry, and its mesh triangle for triangle', async () => {
  // (the sets the library and the scenes place, as tools/authoring/makeCity.mjs buildings makes them; their files
  // made anew in memory, uncompacted, against the small ones on the disk)
  const sets = new Map();
  const add = (p) => {
    const id = cityBuildingFileId(p);
    if (!sets.has(id)) sets.set(id, cityFabric(p));
  };
  LIBRARY_SETS.forEach(add);
  for (const k of CITY_SCENES) cityBuildingsOf(sceneFile(k)).forEach(add);
  const made = new Set();
  let n = 0;
  for (const [id, p] of sets) {
    for (const F of await makeCityBuildingFiles(p, id, made)) {
      const dir = new URL(`${F.id}/`, LIB);
      assert.ok(existsSync(dir), `${F.id}: on the disk`);
      const E = JSON.parse(readFileSync(new URL('entry.json', dir), 'utf8'));
      if (F.id === id) assert.deepEqual(E.layout, copy(F.entry.layout), `${F.id}: its layout`);
      const mine = readGlbMesh(new Uint8Array(Buffer.from(F.files.find((f) => f.name === 'object.glb').data, 'base64')));
      const disk = readGlbMesh(new Uint8Array(readFileSync(new URL('object.glb', dir))));
      // (a piece is named by its shape to 1e-4: the same piece made again may differ in its last bits)
      sameSoup(soup(mine), soup(disk), F.id, 1e-4);
      n++;
    }
  }
  assert.equal(n, cityFiles().length, 'every file on the disk made by a set');
});

test("the Port city's scene file keeps each inside once; an older file with the lifted copies too reads the same", () => {
  for (const k of ['portCity', 'region']) {
    const F = sceneFile(k);
    const places = Object.entries(F.scene.zones).filter(([, z]) => z?.type === 'place');
    assert.equal(places.length, 0, `${k}: no inside kept twice`);
    const lifted = liftPlaces(copy(F.scene));
    const insides = Object.values(lifted.zones).filter((z) => z.interior);
    assert.ok(insides.length > 100, `${k}: ${insides.length} insides`);
    // (an older file: each inside also a zone, as liftPlaces leaves it)
    const old = copy(lifted);
    assert.deepEqual(liftPlaces(copy(old)), lifted, `${k}: the older file reads the same`);
    // (and written again: once)
    const again = toSceneFile(lifted, { id: k });
    assert.ok(Object.values(again.scene.zones).every((z) => z?.type !== 'place'), `${k}: written once`);
    assert.deepEqual(liftPlaces(readSceneFile(again).scene), lifted, `${k}: read back`);
  }
  assert.ok(readFileSync(new URL('../public/examples/scenes/portCity/portCity.scene.json', import.meta.url)).length < 1.7e6);
});

/** A zone's world: its cells hashed (every array of a cell's), its materials counted. */
function worldOf(scene, zone) {
  const w = createSimulation({ ...copy(scene), zone, noFire: true }).world;
  const N = w.mat.length;
  const arrays = Object.keys(w).filter((k) => ArrayBuffer.isView(w[k]) && w[k].length === N).sort().map((k) => [k, Array.from(w[k])]);
  const mats = {};
  for (let k = 0; k < w.solidCount; k++) {
    const m = MATERIALS[w.mat[w.solids[k]]]?.name;
    mats[m] = (mats[m] ?? 0) + 1;
  }
  return { arrays, mats, solids: w.solidCount };
}

test('a house built again reads its voxels kept and is the same; its rooms walled in plaster within the flat', () => {
  const scene = diskScene('portCity');
  const t0 = performance.now();
  const a = worldOf(scene, 'city-b0');
  const t1 = performance.now();
  const b = worldOf(scene, 'city-b0');
  const t2 = performance.now();
  assert.deepEqual(b.arrays, a.arrays, 'the same world');
  console.log(`city-b0: ${Math.round(t1 - t0)} ms, again ${Math.round(t2 - t1)} ms; ${JSON.stringify(a.mats)}`);
  // (its partitions: a wall within the flat plaster, not the brick of the wall beside it)
  assert.ok(a.mats.plaster > 500, `plaster ${a.mats.plaster}`);
  assert.ok(a.mats.brick > 3000, `brick ${a.mats.brick}`);
});

test('a city placed in the editor saved with its layout and furniture: read from its file, nothing generated', () => {
  const S = {
    name: 'A placed city',
    world: { size: [160, 30, 160], h: 1 },
    objects: [{ type: 'cityStreets', x: 80, z: 80, params: { seed: 3, width: 160, depth: 160 } }],
  };
  const inside = {
    name: 'A placed building',
    world: { size: [26, 12, 20], h: 0.2 },
    objects: [{ type: 'cityBuilding', x: 13, z: 10, params: { kind: 'apartments', width: 14, depth: 10, floors: 3, floorH: 2.8, seed: 5, detail: 'full' } }],
  };
  const fresh = [worldOf(S, undefined), worldOf(inside, undefined)];
  const saved = [toSceneFile(S).scene, toSceneFile(inside).scene];
  const st = saved[0].objects[0].params, bd = saved[1].objects[0].params;
  assert.ok(st.layout?.roads?.edges.length > 4 && st.layout.of, 'the streets: their layout and what it is of');
  assert.ok(bd.furniture?.rooms && Object.keys(bd.furniture.rooms).length > 5 && bd.furniture.of, 'the building: its furniture');
  assert.equal(S.objects[0].params.layout, undefined, 'the scene being edited is not changed');
  const runs = { ...GENERATOR_RUNS };
  const read = [worldOf(saved[0], undefined), worldOf(saved[1], undefined)];
  assert.deepEqual(GENERATOR_RUNS, runs, 'opened from its file: nothing generated');
  assert.deepEqual(read[0].mats, fresh[0].mats, 'the streets the same');
  assert.deepEqual(read[1].arrays, fresh[1].arrays, 'the building the same');
  // (its seed changed after: what was stored is of other params, not read; saved again, stored anew)
  const changed = copy(saved[1]);
  changed.objects[0].params.seed = 6;
  const r0 = GENERATOR_RUNS.rooms;
  worldOf(changed, undefined);
  assert.ok(GENERATOR_RUNS.rooms > r0, 'another seed: furnished anew');
  assert.equal(citiesSaved(changed), 1);
  assert.notEqual(changed.objects[0].params.furniture.of, bd.furniture.of);
});
