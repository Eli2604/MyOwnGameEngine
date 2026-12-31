// WP-VARIANTPLACES (FEAT-493, the showcase audit's C4): a world that is another world plus a little is a variant of it,
// its base's id and its differences (files/scenePatch.js), not a copy of the base's file: the intro on the Fantasy world,
// heliBattle on the carrier world, region on the Port city world. Each opens exactly as the copy it replaced (read from
// git at REV, the last commit with the copies): its places, objects, terrain and settings, to their key order. The
// patch reads back as what it was made from; the editor's save of a variant writes only its differences; export
// (scripts/scenes.mjs) writes the variants as they are and check reads them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import './scenes.js';
import { scenePatch, applyScenePatch } from '../src/files/scenePatch.js';
import { readSceneFile, toSceneFile, sceneFileText, sceneOfFile, applyAt, variantOf, resolveVariant, isWorldVariant, placeBaseOf } from '../src/files/sceneFile.js';
import { diskScene, diskSceneFile, diskSceneKeys } from '../src/files/sceneKeys.js';
import { liftPlaces } from '../src/models/composite.js';
import { convertSceneTeams } from '../src/models/groupExpand.js';
import { graphSceneGroups } from '../src/ai/groupGraphs.js';

/** The last commit with the whole copies (integrate-dec24 before WP-VARIANTPLACES wrote them as variants: the intro with its film's sound, WP-PAGESCENES). */
const REV = 'a1de0646a';
const ROOT = new URL('../', import.meta.url);
const PATH = (id) => `public/examples/scenes/${id}/${id}.scene.json`;
const WORLDS = [
  ['intro', 'fantasy'],
  ['heliBattle', 'carrier'],
  ['region', 'portCity'],
];
const copy = (v) => JSON.parse(JSON.stringify(v));
const text = (v) => JSON.stringify(v);
const oldText = (id) => execFileSync('git', ['show', `${REV}:${PATH(id)}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
const diskText = (id) => readFileSync(new URL(PATH(id), ROOT), 'utf8');
/** A scene as the page opens it (its places lifted out of their objects). */
const opened = (sc) => liftPlaces(copy(sc));
/** The copy with its base's camp patrols and cavalry made groups, as WP-GROUPGRAPH4 made them in the base's file (ids by the base), with their graphs (in place). */
const asGroups = (sc, base) => (convertSceneTeams(sc, { prefix: base }), graphSceneGroups(sc), sc);

/* ------------------------------------------------------------------ the patch */

test('a patch reads back as what it was made from: keys taken away, nulls, $ keys, key order, arrays edited, a place renamed', () => {
  const big = (n) => ({ world: { size: [n, 10, n] }, objects: Array.from({ length: 40 }, (_, i) => ({ type: i % 3 ? 'tree' : 'cityBuilding', x: i, z: n, params: { seed: i, name: `thing ${i} of a place sized ${n}` } })) });
  const a = { name: 'A', weather: { ambient: 17, fetch: 10, clouds: -1 }, zones: { city: big(300), harbour: big(80), lake: { world: { size: [1, 1, 1] }, objects: [] } }, list: [1, 2, 3, 4, 5], keep: { a: 1 } };
  const b = copy(a);
  b.name = 'B';
  delete b.weather.fetch; // a key gone
  b.weather.clouds = null; // a null kept as a value
  b.zones.portCity = copy(a.zones.city); // the city renamed and moved
  b.zones.portCity.objects[4].x = 99;
  b.zones.portCity.objects.splice(7, 2);
  b.zones.portCity.objects.splice(20, 0, { type: 'tree', x: -1, z: -1 });
  delete b.zones.city;
  delete b.zones.harbour;
  b.list = [0, 1, 3, 4, 5, 6];
  b.odd = { $seq: 1, inner: { $value: null } }; // what looks like a patch, written as a value
  b.order = 1;
  const reordered = { order: b.order, ...b }; // the keys in another order
  for (const want of [b, reordered, {}, { ...a, zones: {} }]) {
    const p = scenePatch(a, want);
    assert.equal(text(applyScenePatch(a, p)), text(want), 'read back to its key order');
  }
  const p = scenePatch(a, b);
  assert.equal(p.zones.portCity.$from, 'city', 'the renamed place from its base sibling');
  assert.equal(p.zones.harbour, null, 'a place taken away');
  assert.ok(text(p).length < text(b).length / 2, 'smaller than the whole');
  assert.equal(scenePatch(a, copy(a)), undefined, 'the same: no patch');
  assert.equal(text(a), text(applyScenePatch(a, undefined)));
  // (the base itself not changed)
  const a0 = text(a);
  applyScenePatch(a, p);
  assert.equal(text(a), a0);
  assert.throws(() => applyScenePatch({ x: {} }, { y: { $from: 'nowhere' } }), /does not have/);
});

/* ------------------------------------------------------------------ the three worlds */

// the films' event sounds, added to the intro's patch since WP-PAGESCENES2 (round 487): not in the copy it replaced
const noEvents = (s) => {
  if (!s?.film?.sound?.events) return s;
  const c = structuredClone(s);
  delete c.film.sound.events;
  return c;
};

for (const [id, base] of WORLDS) {
  test(`${id}: a world on ${base}, opening exactly as the copy it replaced (its places, objects, terrain, settings)`, async () => {
    const old = readSceneFile(oldText(id));
    assert.ok(!old.base && old.scene, `${id} at ${REV}: the whole copy`);
    const read = readSceneFile(diskText(id));
    assert.equal(read.base, base, 'its base named');
    assert.ok(isWorldVariant(read) && !read.scene && read.patch, 'its differences, no scene of its own');
    assert.equal(placeBaseOf(read), null, 'its own key (not its base’s)');
    // the file's own: its name, words and start
    for (const k of ['id', 'name', 'description', 'start']) assert.deepEqual(read.file[k], old.file[k], k);
    const was = opened(asGroups(old.scene, base));
    const now = noEvents(diskScene(id));
    // settings: every key of the scene but its places
    assert.deepEqual(Object.keys(now), Object.keys(was), 'its keys, in order');
    for (const k of Object.keys(was)) if (k !== 'zones') assert.equal(text(now[k]), text(was[k]), `${id}: ${k}`);
    // places: the same, in the same order, each with the same world, terrain and objects
    assert.deepEqual(Object.keys(now.zones ?? {}), Object.keys(was.zones ?? {}), 'its places, in order');
    for (const [z, zd] of Object.entries(was.zones ?? {})) {
      const nz = now.zones[z];
      assert.equal(text(nz.world), text(zd.world), `${id} › ${z}: its world`);
      const terrain = (q) => (q.objects ?? []).filter((o) => o.type === 'terrain');
      assert.equal(text(terrain(nz)), text(terrain(zd)), `${id} › ${z}: its terrain`);
      assert.equal((nz.objects ?? []).length, (zd.objects ?? []).length, `${id} › ${z}: its objects counted`);
      assert.equal(text(nz.objects), text(zd.objects), `${id} › ${z}: its objects`);
      assert.equal(text(nz), text(zd), `${id} › ${z}: the whole place`);
    }
    assert.equal(text(now), text(was), `${id}: the whole world, to its key order`);
    // the page's path (sceneOfFile, its base fetched) the same as the node's
    const load = async (k) => readSceneFile(diskText(k));
    assert.equal(text(noEvents(opened(await sceneOfFile(read, load)))), text(was), `${id}: opened as the page opens it`);
    // its file as if whole (the tests' walk over its objects)
    assert.equal(text(noEvents(diskSceneFile(id).scene)), text(old.scene));
    assert.ok(diskText(id).length < oldText(id).length / 2, `${id}: ${diskText(id).length} bytes, the copy ${oldText(id).length}`);
  });
}

test("heliBattle's place (the camp's attack) opens as before: a place variant on a world on another", async () => {
  const read = readSceneFile(diskText('heliBattleCamp'));
  assert.equal(placeBaseOf(read), 'heliBattle');
  const load = async (k) => readSceneFile(diskText(k));
  const was = opened(applyAt(asGroups(readSceneFile(oldText('heliBattle')).scene, 'carrier'), read.at));
  assert.equal(text(opened(await sceneOfFile(read, load))), text(was));
});

test('the worlds on another are scenes of their own in the index (extends), their places are not', () => {
  const index = JSON.parse(readFileSync(new URL('public/examples/scenes/index.json', ROOT), 'utf8')).projects;
  const keys = diskSceneKeys();
  for (const [id, base] of WORLDS) {
    const e = index.find((q) => q.id === id);
    assert.equal(e.extends, base, `${id} on ${base}`);
    assert.equal(e.base, undefined, `${id}: not a place of ${base}`);
    assert.ok(keys.includes(id), `${id}: a scene of its own`);
    assert.equal(e.bytes, Buffer.byteLength(diskText(id).replace(/\r\n/g, '\n')), `${id}: its bytes (as written, LF)`);
    assert.deepEqual(JSON.parse(readFileSync(new URL(`public/examples/scenes/${id}/project.json`, ROOT), 'utf8')).uses, [base]);
  }
  assert.equal(index.find((q) => q.id === 'heliBattleCamp').base, 'heliBattle');
});

/* ------------------------------------------------------------------ saving a variant */

test('a variant saved writes only its differences: places and objects added, taken away and changed; a place variant unchanged its at alone', () => {
  const baseScene = diskSceneFile('carrier').scene;
  const edited = diskScene('heliBattle');
  edited.zones.lake.objects.push({ type: 'tree', x: 3, z: 4, params: { species: 'oak', height: 7 } });
  delete edited.zones.spaceship;
  edited.zones.extra = { name: 'Extra', world: { size: [10, 4, 10] }, objects: [] };
  edited.weather.ambient = 3;
  const file = toSceneFile(edited, { id: 'heliBattle', start: { as: 'environment' } });
  const v = variantOf(file, 'carrier', baseScene);
  assert.equal(v.base, 'carrier');
  assert.equal(v.scene, undefined, 'no copy of its base');
  assert.ok(v.patch.zones.spaceship === null && v.patch.zones.extra && v.patch.weather.ambient === 3);
  assert.ok(sceneFileText(v).length < sceneFileText(file).length / 3, 'its differences only');
  const back = readSceneFile(sceneFileText(v));
  assert.equal(text(resolveVariant(baseScene, back)), text(readSceneFile(sceneFileText(file)).scene), 'reads back as saved');
  // a place variant left as it opened: its base and its at, no patch
  const fantasy = diskSceneFile('fantasy').scene;
  const at = { zone: 'catacombs' };
  const place = variantOf(toSceneFile(applyAt(fantasy, at), { id: 'catacombs' }), 'fantasy', fantasy, at);
  assert.deepEqual(place.at, at);
  assert.equal(place.patch, undefined, 'nothing changed: no patch');
  // changed: its at kept and its change on top
  const moved = applyAt(fantasy, at);
  moved.zones.catacombs.objects = moved.zones.catacombs.objects.slice(1);
  const pv = variantOf(toSceneFile(moved, { id: 'catacombs' }), 'fantasy', fantasy, at);
  assert.ok(pv.patch && pv.at.zone === 'catacombs');
  assert.equal(text(resolveVariant(fantasy, readSceneFile(sceneFileText(pv)))), text(readSceneFile(sceneFileText(toSceneFile(moved, { id: 'catacombs' }))).scene));
});

test("the editor's save of a variant: its file only its differences from its base (fileMenu fileOf), a copy of it whole", async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const mem = new Map();
  globalThis.localStorage ??= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { SceneFiles } = await import('../src/editor/fileMenu.js');
  let scene = diskScene('heliBattle');
  const ed = { mode: 'play', setMode() {}, open(desc) { scene = desc; }, toggleMenu() {}, versionKey: () => 'test', state: () => JSON.stringify(scene) };
  ed.ctx = { get scene() { return scene; }, weather: () => scene.weather ?? {}, state: { voxelScale: 1, scenario: 'heliBattle' }, files: { playMovie: () => false } };
  const F = new SceneFiles(ed);
  const baseScene = diskSceneFile('carrier').scene;
  F.cur = { ...F.cur, id: 'heliBattle', base: 'carrier', baseScene, at: null, start: { as: 'environment', walk: false } };
  scene.zones.lake.objects.push({ type: 'tree', x: 1, z: 2, params: { species: 'pine', height: 9 } });
  const f = F.fileOf();
  assert.equal(f.base, 'carrier');
  assert.equal(f.scene, undefined);
  assert.ok(f.patch.zones.lake, 'the lake’s new tree in its differences');
  assert.equal(text(opened(resolveVariant(baseScene, readSceneFile(sceneFileText(f))))), text(opened(scene)), 'reads back as the editor has it');
  const whole = F.fileOf(undefined, { whole: true });
  assert.ok(whole.scene && !whole.base, 'whole: the scene itself');
});

/* ------------------------------------------------------------------ export and check */

test('export writes the worlds on another as they are, and check reads them', async () => {
  const { exampleFiles, validateExamples } = await import('../scripts/scenes.mjs');
  const all = await exampleFiles();
  for (const [id, base] of WORLDS) {
    const ex = all.find((e) => e.id === id);
    assert.equal(ex.file.base, base, `${id}: written as a world on ${base}`);
    assert.deepEqual(ex.file, JSON.parse(diskText(id)), `${id}: the file as export writes it`);
  }
  const { errors } = await validateExamples();
  assert.deepEqual(errors, [], 'the example files read as they should');
});
