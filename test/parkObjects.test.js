import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PARK_LAYOUTS } from '../src/files/parkLayouts.js';
import { normalizeEntry, registerEntries, unregisterEntry, getEntry } from '../src/objects/modelLibrary.js';
import { importedBuild } from '../src/models/importedObject.js';
import { MAT } from '../src/sim/materials.js';
import { CITY_PROP_FILES } from '../src/render/cityProps.js';
import { sceneEntryIds, sceneEntriesReady, loadSceneEntries, entriesOf } from '../src/objects/sceneEntries.js';
import { fetchEntries, projectSource } from '../src/objects/projectLibrary.js';
import { ModelStore, memoryBackend } from '../src/objects/modelStore.js';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { VoxelRenderer } from '../src/render/voxels.js';
import { WorldSurface } from '../src/render/worldSurface.js';

/**
 * WP-PARKS2 (FEAT-479): the parks' library objects draw as themselves, not as the missing-model sign (a magenta and
 * black checkered cube, models/importedObject.js missing). Every object a park file names (public/library/parks/) is a
 * library object whose files are there, whose mesh has a material on every part and whose parts are made of known
 * materials, and that builds (its voxels) once its entry is known; the props a park's benches, lamps and bins are drawn
 * from (render/cityProps.js) are there with their pieces. And the page knows a scene's library objects before it builds
 * it (objects/sceneEntries.js): a browser that had not kept the library (the bench's) stood the Port city's park shrubs
 * and flower beds as checkered cubes till it had read every entry; a place built ahead in a worker is sent them.
 */
const LIB = new URL('../public/library/objects/', import.meta.url);
const INDEX = JSON.parse(readFileSync(new URL('index.json', LIB), 'utf8'));
const IDS = new Set(INDEX.items.map((x) => x.id));
const entryFile = (id) => new URL(`${id}/entry.json`, LIB);
const readEntry = (id) => JSON.parse(readFileSync(entryFile(id), 'utf8'));

/** A .glb's JSON chunk. */
function glbJson(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, 'a glb');
  const len = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + len).toString('utf8'));
}

/** Every library object the park files name: { id: [where] }. */
function parkObjectIds() {
  const out = new Map();
  for (const [name, L] of Object.entries(PARK_LAYOUTS))
    for (const it of L.items ?? []) {
      if (!it.object) continue;
      if (!out.has(it.object)) out.set(it.object, []);
      out.get(it.object).push(`${name}: ${it.role}`);
    }
  return out;
}

test('the park files: three, and they name library objects', () => {
  assert.deepEqual(Object.keys(PARK_LAYOUTS).sort(), ['large', 'medium', 'small']);
  const ids = parkObjectIds();
  assert.ok(ids.has('nature/plants/shrub') && ids.has('nature/plants/flower-bed'), 'shrubs and flower beds in every size');
  assert.ok(ids.size >= 10, `the park kit too (${[...ids.keys()].join(', ')})`);
});

test('every object a park file names is a library object that loads with its materials', () => {
  for (const [id, where] of parkObjectIds()) {
    const at = `${id} (${where.join('; ')})`;
    assert.ok(IDS.has(id), `${at}: in the library's index`);
    assert.ok(existsSync(entryFile(id)), `${at}: its entry.json`);
    const E = readEntry(id);
    assert.equal(E.id, id, `${at}: its entry's id`);
    // its files: each the entry lists on the disk; its main mesh a glb with a material on every primitive
    for (const f of E.files ?? []) assert.ok(existsSync(new URL(`${id}/${f.name}`, LIB)), `${at}: its ${f.name}`);
    for (const l of E.lod?.levels ?? []) assert.ok(existsSync(new URL(`${id}/${l.file}`, LIB)), `${at}: its level ${l.file}`);
    const J = glbJson(readFileSync(new URL(`${id}/${E.main ?? 'object.glb'}`, LIB)));
    assert.ok(J.materials?.length, `${at}: its mesh has materials`);
    for (const m of J.meshes ?? []) for (const p of m.primitives) assert.ok(p.material != null && J.materials[p.material], `${at}: ${m.name} has its material`);
    // its parts of known materials (each burns, chars and breaks as it is made: sim/materials.js)
    assert.ok(E.parts?.length, `${at}: its parts`);
    for (const q of E.parts) assert.ok(MAT[q.material] != null, `${at}: ${q.name}'s material ${q.material} is known`);
    // its shape: what it is built from (without it, and not known, the missing sign)
    assert.ok(E.shape?.n && E.shape.cells, `${at}: its shape's cells`);
    // known to the world, it builds as itself at the city's metre and close up
    registerEntries([normalizeEntry(E)], { quiet: true });
    for (const h of [1, 0.2]) {
      const B = importedBuild({ id }, h);
      assert.ok(!B.missing, `${at}: built as itself at ${h} m, not the missing sign`);
      assert.ok(B.prims.length && B.prims.every((p) => p.material == null || MAT[p.material] != null), `${at}: its voxels of known materials at ${h} m`);
      assert.ok(B.props?.length, `${at}: its mesh drawn over them at ${h} m`);
    }
    unregisterEntry(id);
    // not known (a browser that has not read it yet): the missing sign (what the bench showed)
    assert.ok(importedBuild({ id }, 1).missing, `${at}: unknown, the missing sign`);
  }
});

test('the props a park\'s lamps, bins and benches are drawn from are there with their pieces', () => {
  const pieces = { lamp: ['Post', 'Lens'], bin: ['Bin'], bench: ['Slats', 'Ends'] };
  for (const [k, want] of Object.entries(pieces)) {
    const id = CITY_PROP_FILES[k];
    assert.ok(IDS.has(id), `${id}: in the index`);
    const E = readEntry(id);
    const J = glbJson(readFileSync(new URL(`${id}/${E.main ?? 'object.glb'}`, LIB)));
    assert.ok(J.materials?.length, `${id}: its materials`);
    const names = new Set((E.parts ?? []).map((q) => String(q.name).replace(/^object \/ /, '')));
    for (const w of want) assert.ok(names.has(w), `${id}: its piece ${w}`);
  }
});

/** A fetch of the project's library from the disk (as the page fetches library/objects/<id>/entry.json). */
const diskFetch = (seen = []) => async (url) => {
  const path = decodeURIComponent(String(url).replace(/^library\/objects\//, ''));
  seen.push(path);
  const f = new URL(path, LIB);
  if (!existsSync(f)) return { ok: false, status: 404, json: async () => ({}) };
  const bytes = () => {
    const b = readFileSync(f);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(f, 'utf8')), arrayBuffer: async () => bytes() };
};

test('a scene\'s library objects known before it is built: the Port city\'s park shrubs and flower beds (WP-PARKS2)', async () => {
  const S = JSON.parse(readFileSync(new URL('../public/examples/scenes/portCity/portCity.scene.json', import.meta.url), 'utf8')).scene;
  const ids = sceneEntryIds(S);
  assert.ok(ids.includes('nature/plants/shrub') && ids.includes('nature/plants/flower-bed'), 'its zones\' park objects found');
  assert.ok(ids.length < 80, `a few dozen at most (${ids.length})`);
  // (deep: in a child and in a place)
  const nested = { objects: [{ type: 'box', children: [{ type: 'imported', params: { id: 'props/park/slide' } }] }, { type: 'place', key: 'p', objects: [{ type: 'imported', params: { id: 'props/park/swing-set' } }] }] };
  assert.deepEqual(sceneEntryIds(nested).sort(), ['props/park/slide', 'props/park/swing-set']);
  // not known: not ready; read (their entry.json only), known quietly, ready, and they build as themselves
  for (const id of ids) unregisterEntry(id);
  const city = { zones: { city: S.zones.city } };
  assert.equal(sceneEntriesReady(city), false, 'not known yet');
  const seen = [];
  const got = await loadSceneEntries(city, { fetch: diskFetch(seen) });
  assert.ok(got.includes('nature/plants/shrub') && got.includes('nature/plants/flower-bed'), 'read');
  assert.ok(seen.every((p) => p.endsWith('/entry.json')), 'their entry.json only, no mesh');
  assert.equal(sceneEntriesReady(city), true, 'ready');
  const shrub = S.zones.city.objects.find((o) => o.type === 'imported' && o.params.id === 'nature/plants/shrub');
  assert.ok(!importedBuild(shrub.params, S.zones.city.world.h).missing, 'the shrub built as itself');
  // asked once: not again (one the project has not got stays as the browser's library has it)
  const again = [];
  await loadSceneEntries(city, { fetch: diskFetch(again) });
  assert.equal(again.length, 0, 'not read again');
  const lost = { objects: [{ type: 'imported', params: { id: 'nowhere/not-an-object' } }] };
  assert.deepEqual(await loadSceneEntries(lost, { fetch: diskFetch() }), [], 'one not in the project: none');
  assert.equal(sceneEntriesReady(lost), true, 'and not waited on again');
  // a worker is sent them (without their pictures): a description's own
  const sent = entriesOf({ objects: [shrub] });
  assert.deepEqual(sent.map((e) => e.id), ['nature/plants/shrub']);
  assert.ok(sent[0].shape?.cells && !('thumb' in sent[0]), 'its shape, not its picture');
  assert.doesNotThrow(() => structuredClone(sent), 'sendable to a worker');
});

test('one the browser\'s library made known meanwhile is kept (an object edited here is not put back)', async () => {
  const id = 'props/park/picnic-table';
  const mine = { ...normalizeEntry(readEntry(id)), name: 'my edited table' };
  unregisterEntry(id);
  const scene = { objects: [{ type: 'imported', params: { id } }] };
  // (the browser's copy comes in while the project's is read)
  const slow = diskFetch();
  const F = async (url) => {
    registerEntries([mine], { quiet: true });
    return slow(url);
  };
  // (asked afresh: a module's memory of asked ids is per page; this id was not asked above)
  await loadSceneEntries(scene, { fetch: F });
  assert.equal(getEntry(id).name, 'my edited table', 'kept as edited');
  assert.equal((await fetchEntries([id], { fetch: diskFetch() }))[0].id, id, 'the project\'s read by its id');
});

test('the Park city (480 m, its file made by tools/authoring/makeCity.mjs parkcity): a large, a medium and a small park, each a link', async () => {
  const { namedPlace } = await import('../src/world/namedPlace.js');
  const { parkGround } = await import('../src/world/gen/city/parks.js');
  const RULES = JSON.parse(readFileSync(new URL('../src/files/rules/parkCity.json', import.meta.url), 'utf8'));
  const F = JSON.parse(readFileSync(new URL('../public/examples/scenes/parkCity/parkCity.scene.json', import.meta.url), 'utf8'));
  const z = F.scene.zones[RULES.zone];
  assert.deepEqual(z.world.size.filter((_, k) => k !== 1), [RULES.size, RULES.size], '480 × 480 m');
  const parks = z.city.layout.parks;
  assert.deepEqual(parks.map((p) => p.size).sort(), ['large', 'medium', 'small'], 'one of each size');
  for (const s of ['large', 'medium', 'small']) {
    const P = namedPlace(F.scene, `park-${s}`);
    assert.ok(P && P.zone === RULES.zone && P.camera && P.target, `&place=park-${s}`);
  }
  // (its ground baked: a terrain; a rect area (a pitch, a court) painted by its rect, parks.js parkGround)
  assert.ok(z.objects.some((o) => o.type === 'terrain' && o.baked === 'city'), 'baked');
  const large = parks.find((p) => p.size === 'large');
  const rects = parkGround(large.plan).filter((g) => g.shape === 'rect');
  assert.ok(rects.length > 1 && rects.every((g) => g.rect?.length === 4), 'its rects each with its rect');
  // its parks' library objects: each one a park file names, each built as itself once known
  const placed = z.objects.filter((o) => o.type === 'imported' && o.park != null);
  const named = parkObjectIds();
  assert.ok(placed.length > 30 && placed.every((o) => named.has(o.params.id)), `${placed.length} park objects, each one a park file names`);
  for (const id of new Set(placed.map((o) => o.params.id))) {
    registerEntries([normalizeEntry(readEntry(id))], { quiet: true });
    assert.ok(!importedBuild({ id }, z.world.h).missing, `${id} built as itself`);
  }
  // every building its file named; those the library has not got made by the page as it opens (world/gen/city/cityFiles.js
  // loadCityFiles: not written, WP-PARKS2), the most of them
  const { cityBuildingFileId } = await import('../src/world/gen/city/cityBuildingDesign.js');
  const b = z.objects.filter((o) => o.type === 'cityBuilding');
  assert.ok(b.length > 100 && b.every((o) => o.params.file === cityBuildingFileId(o.params)), `${b.length} buildings, each its file named`);
  const fresh = new Set(b.map((o) => o.params.file).filter((id) => !IDS.has(id)));
  assert.ok(fresh.size <= 70, `${fresh.size} building files made by the page`);
});

test('a scene\'s library objects read ahead draw their meshes: their files found with no entry kept in the browser (WP-PARKS3)', async () => {
  // (the Port city in a fresh browser: the shrubs and flower beds known (read ahead for the scene) but not kept in the
  // browser's store; their meshes asked for found no files (the store listed them by its kept entry), and render/statue.js
  // showed their bare voxels: flat pale blocks on the lawn where the plants stood)
  const ids = ['nature/plants/shrub', 'nature/plants/flower-bed'];
  for (const id of ids) unregisterEntry(id);
  const seen = [];
  const F = diskFetch(seen);
  registerEntries(await fetchEntries(ids, { fetch: F }), { quiet: true });
  for (const id of ids) {
    const E = getEntry(id);
    const want = E.files.map((f) => f.name);
    // before the project's index is read (no remote source yet): from where its entry was read
    const early = new ModelStore(memoryBackend());
    const got = await early.files(id);
    assert.deepEqual(got.map((f) => f.name), want, `${id}: its files before the project's source is set`);
    const main = got.find((f) => f.name === (E.main ?? 'object.glb'));
    assert.ok(glbJson(Buffer.from(main.data)).meshes?.length, `${id}: its mesh`);
    assert.ok(seen.some((p) => p === `${id}/${E.main ?? 'object.glb'}`), `${id}: its mesh fetched from the project's folder`);
    // the project's source set, its entry not yet kept here (the library's 1 100 entries still being read): by the registry's entry
    const later = new ModelStore(memoryBackend());
    later.setRemote(projectSource(INDEX.items, { fetch: F }));
    assert.deepEqual((await later.files(id)).map((f) => f.name), want, `${id}: its files with the project's source and no kept entry`);
    // its LOD files too (render/statue.js lod levels)
    for (const L of E.lod?.levels ?? []) assert.ok(want.includes(L.file), `${id}: its LOD file ${L.file}`);
  }
  // one neither kept nor known: no files (the missing sign's case, unchanged)
  assert.deepEqual(await new ModelStore(memoryBackend()).files('nowhere/not-an-object'), []);
});

/** A lawn (h 1 m, as the city's) with one library object stood on it; its surface meshed (all of it fine). */
function lawnWith(id) {
  const objects = id ? [{ type: 'imported', params: { id }, x: 14, z: 14, y: 0 }] : [];
  const w = createSimulation({ world: { size: [28, 8, 28], h: 1, ground: 'grass' }, objects, noFire: true }).world;
  const S = new WorldSurface(new THREE.Scene());
  S.setWorld(w);
  S.setVisible(true);
  for (let k = 0; k < 50 && !S.ready; k++) S.update(0);
  for (let k = 0; k < 50 && S.chunks.some((c) => c.dirty); k++) S.update(k);
  const meshes = S.batches.filter((b) => b.mesh).map((b) => (b.mesh.updateMatrixWorld(true), (b.mesh.material.side = THREE.DoubleSide), b.mesh));
  return { w, meshes };
}
/** The surface straight down at (x, z): { y, col } (its height, the colour of its vertex there) or null. */
function surfaceAt(meshes, x, z) {
  const hit = new THREE.Raycaster(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0)).intersectObjects(meshes, false)[0];
  if (!hit) return null;
  const c = hit.object.geometry.attributes.color.array, k = hit.face.a * 3;
  return { y: hit.point.y, col: [c[k], c[k + 1], c[k + 2]] };
}

test('no hole in the lawn under a park\'s plants: the ground under their hidden voxels drawn, in its own colour (WP-PARKS4)', () => {
  // (a placed library object is its hidden voxels with its mesh drawn over them, render/statue.js. The cubes took a hidden
  // voxel for solid: the turf under it and the soil under that were left out, and the lawn showed the sky through holes the
  // shape of the shrubs' and flower beds' bottom voxels; the smooth surface coloured the turf there by the plant's leaves)
  const bare = lawnWith(null);
  for (const id of parkObjectIds().keys()) {
    registerEntries([normalizeEntry(readEntry(id))], { quiet: true });
    const { w, meshes } = lawnWith(id);
    const under = [];
    for (let z = 1; z < w.nz - 1; z++)
      for (let x = 1; x < w.nx - 1; x++)
        for (let y = 1; y < w.ny; y++) {
          const i = w.idx(x, y, z);
          if (!w.mat[i]) continue;
          if (w.flags[i] & F_HIDDEN && w.mat[i - w.nx] && !(w.flags[i - w.nx] & F_HIDDEN)) under.push([x, y - 1, z, i - w.nx]);
          break;
        }
    assert.ok(under.length, `${id}: stands on the lawn, its hidden voxels on the turf`);
    const V = new VoxelRenderer(new THREE.Scene());
    V.setWorld(w);
    V.update(0);
    const drawn = new Set(V.visible.subarray(0, V.count));
    for (const [x, y, z, i] of under) {
      assert.ok(drawn.has(i), `${id}: the turf at ${x}, ${z} drawn by the cubes, not a hole`);
      const a = surfaceAt(meshes, x + 0.5, z + 0.5), b = surfaceAt(bare.meshes, x + 0.5, z + 0.5);
      assert.ok(a && Math.abs(a.y - (y + 1) * w.h) < 0.1, `${id}: the smooth surface over the turf at ${x}, ${z} (${a?.y})`);
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(a.col[c] - b.col[c]) < 1e-3, `${id}: the turf at ${x}, ${z} in its own colour (${a.col} against ${b.col})`);
    }
    unregisterEntry(id);
  }
});

test('land round the box: its ground carried on past the sides, no gap under the land\'s ring (WP-PARKS4)', () => {
  // (a ground one voxel thick (the page's small ground while a scene file opens): read as empty past the sides, its surface
  // was rounded down to the box's bottom a voxel in from the edge, under the land round it at its top: sky-blue gaps)
  const w = createSimulation({ world: { size: [8, 4, 8], h: 0.25, ground: 'soil' }, objects: [], noFire: true }).world;
  const tops = (land) => {
    const S = new WorldSurface(new THREE.Scene());
    S.setLandAround(land);
    S.setWorld(w);
    S.setVisible(true);
    for (let k = 0; k < 50 && !S.ready; k++) S.update(0);
    const P = [];
    for (const b of S.batches) if (b.mesh) P.push(...b.mesh.geometry.attributes.position.array);
    const edge = [];
    for (let i = 0; i < P.length; i += 3) if (P[i] <= 1e-3 || P[i] >= 8 - 1e-3 || P[i + 2] <= 1e-3 || P[i + 2] >= 8 - 1e-3) edge.push(P[i + 1]);
    return { edge, xs: [Math.min(...P.filter((_, i) => i % 3 === 0)), Math.max(...P.filter((_, i) => i % 3 === 0))] };
  };
  const open = tops(false);
  assert.ok(open.edge.every((y) => y < 0.2), 'no land round it: the box closed, its ground rounded off at the sides (as before)');
  const land = tops(true);
  assert.ok(land.edge.length && land.edge.every((y) => Math.abs(y - 0.25) < 1e-3), `land round it: the ground level to the box's sides (${[...new Set(land.edge)]})`);
  assert.deepEqual(land.xs, [0, 8], 'and not past them');
});
