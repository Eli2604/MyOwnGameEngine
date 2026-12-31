/**
 * Scene files (PLAN3 DH): the format (src/files/sceneFile.js) read and written back the same, the
 * libraries a file takes with it, the bake (src/sim/bake.js: the world built from it the same as
 * built afresh; stale once the scene changes or the engine's bake version does), and the built-in
 * scenes as files (each in its example project, public/examples/scenes/<id>/, scripts/scenes.mjs): each the
 * same as its scene in code, each building the same world.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SCENARIOS, SCENARIO_ALIASES, cloneScene, openScenario } from './scenes.js';
import { SCENE_FORMAT, SCENE_VERSION, toSceneFile, readSceneFile, sceneFileText, sceneOfFile, startOf, hasMovie, pickLibrary, mergeLibrary, sceneFileName, applyAt } from '../src/files/sceneFile.js';
import { BAKE_VERSION, bakeKey, bakePlaces, bakeScene, bakeSceneFile, readBake, takeBaked, bakeFile, readBakeFile, unpackPlace, BakeStore, hashText } from '../src/sim/bake.js';
import { gzip } from '../src/sim/snapshot.js';
import { buildWorld, createSimulation } from '../src/sim/createSimulation.js';
import { liftPlaces } from '../src/models/composite.js';
import { defaultParams } from '../src/models/index.js';
import { seedRandom } from '../src/sim/rng.js';
import { loadCityFiles } from '../src/world/gen/city/cityFiles.js';
import { exampleFiles } from '../scripts/scenes.mjs';

const DIR = new URL('../public/examples/scenes/', import.meta.url);
const readExample = async (id) => readSceneFile(await readFile(new URL(`${id}/${id}.scene.json`, DIR), 'utf8'));

/** A small scene with what a scene can hold: a terrain with its brush layer, weather, a movie, zones. */
function sample() {
  return {
    name: 'Test yard',
    description: 'A yard to test the files with.',
    world: { size: [12, 6, 10], h: 0.2, ground: 'soil' },
    weather: { ambient: 14, humidity: 0.6, windSpeed: 3, windDir: 45, rain: 0, fog: 0, time: 17.5, clock: 'running' },
    timeScale: 2,
    view: { camera: [6, 8, 14], target: [6, 0, 5] },
    walkStart: { p: [2, null, 2], yaw: 0.5 },
    objects: [
      { type: 'terrain', params: { width: 12, depth: 10, layer: 'v1:abc', seed: 3 }, x: 6, z: 5 },
      { type: 'tree', params: { species: 'oak', height: 4, crownRadius: 1.5, seed: 2 }, x: 3, z: 3, y: 'auto' },
      { type: 'woodPile', params: { arrangement: 'teepee', logs: 5 }, x: 8, z: 6, ignite: true },
      { type: 'camera', params: { name: 'Cam A' }, x: 1, z: 9, y: 2 },
    ],
    movie: { version: 2, active: 0, sequences: [{ name: 'Shot', clips: [{ camera: 'Cam A', start: 0, dur: 5 }] }] },
  };
}

/* ------------------------------------------------------------------ the format */

test('a scene saved as a file and read back is the same scene', () => {
  const sc = sample();
  const f = toSceneFile(sc, { start: { as: 'edit' } });
  assert.equal(f.format, SCENE_FORMAT);
  assert.equal(f.version, SCENE_VERSION);
  assert.equal(f.name, 'Test yard');
  const text = sceneFileText(f);
  const r = readSceneFile(text);
  assert.deepEqual(r.scene, sc);
  assert.deepEqual(r.start, { as: 'edit', walk: false });
  assert.equal(r.legacy, false);
  // saved again: the same text (a file saved twice does not change)
  assert.equal(sceneFileText(toSceneFile(r.scene, { start: r.start })), text);
});

test('what the page adds as it runs is not saved; the weather as it is now is', () => {
  const sc = { ...cloneScene(SCENARIOS.carrier), voxelScale: 1.5 };
  sc.zone = 'lake';
  sc.world = sc.zones.lake.world;
  sc.objects = sc.zones.lake.objects;
  const f = toSceneFile(sc, { weather: { ambient: 3 } });
  assert.equal(f.scene.voxelScale, undefined);
  assert.equal(f.scene.zone, undefined);
  assert.equal(f.scene.world, undefined, 'a world of places keeps its places only');
  assert.equal(f.scene.weather.ambient, 3);
  // (its places in objects kept there, not again as zones: FEAT-220)
  assert.deepEqual(Object.keys(f.scene.zones), Object.keys(SCENARIOS.carrier.zones).filter((k) => SCENARIOS.carrier.zones[k].type !== 'place'));
});

test('an old export (a bare scene) opens; what is not a scene file does not', () => {
  const r = readSceneFile(JSON.stringify(sample()));
  assert.equal(r.legacy, true);
  assert.deepEqual(r.scene, sample());
  assert.throws(() => readSceneFile('{ nope'), /not JSON/);
  assert.throws(() => readSceneFile(JSON.stringify({ hello: 1 })), /Not a scene file/);
  assert.throws(() => readSceneFile(JSON.stringify({ format: SCENE_FORMAT, version: SCENE_VERSION + 1, scene: sample() })), /newer scene file/);
  assert.throws(() => readSceneFile(JSON.stringify({ format: SCENE_FORMAT, version: 1, scene: { name: 'x' } })), /no world/);
});

test('how a file starts: its own start, else the film for a film and the place for the rest', () => {
  assert.deepEqual(startOf({ start: { as: 'movie' } }), { as: 'movie', walk: false });
  assert.deepEqual(startOf({ start: { as: 'environment', walk: true, zone: 'lake' } }), { as: 'environment', walk: true, zone: 'lake' });
  assert.deepEqual(startOf({ start: { as: 'nonsense' }, scene: { intro: {} } }), { as: 'movie', walk: false });
  assert.deepEqual(startOf({ scene: sample() }), { as: 'environment', walk: false });
  assert.equal(hasMovie(sample()), true);
  assert.equal(hasMovie(SCENARIOS.squadRange), false);
  assert.equal(hasMovie(SCENARIOS.intro), true);
  assert.equal(sceneFileName('Tea by the lake: Winter!'), 'tea-by-the-lake-winter.scene.json');
});

test('a file takes the library entries it uses, and they merge into the editor’s', () => {
  const sc = sample();
  sc.objects.push({ type: 'agentGroup', params: { group: 'g-1', def: { name: 'Night watch', members: [{ agent: 'Sentry', count: 2 }] } }, x: 5, z: 5 });
  const lib = {
    agents: [{ name: 'Sentry', kind: 'human' }, { name: 'Unused', kind: 'dog' }, { name: 'Officer', kind: 'human' }],
    groups: [{ id: 'g-1', name: 'Night watch', members: [{ agent: 'Sentry' }, { agent: 'Officer' }] }, { id: 'g-2', name: 'Other' }],
    stories: [{ id: 's1', name: 'Yard story', nodes: [{ kind: 'scene', scene: 'yard' }] }, { id: 's2', nodes: [{ scene: 'carrier' }] }],
    clips: { clips: {}, overrides: {}, disciplines: {} },
    partClips: { clips: { 'car:door': { id: 'car:door', cues: [{ sound: 'doorSlam', t: 0.2 }] } }, limits: {} },
    animSets: {},
  };
  const L = pickLibrary(sc, lib, { id: 'yard' });
  assert.deepEqual(L.agents.map((a) => a.name), ['Sentry', 'Officer'], 'the agents it names and its groups name');
  assert.deepEqual(L.groups.map((g) => g.id), ['g-1']);
  assert.deepEqual(L.stories.map((s) => s.id), ['s1'], 'the stories that play it');
  assert.equal(L.clips, undefined, 'an empty clip library is left out');
  assert.ok(L.partClips.clips['car:door'], 'the part clips edited, with their sound cues');
  const f = readSceneFile(sceneFileText(toSceneFile(sc, { library: L })));
  const M = mergeLibrary({ agents: [{ name: 'Sentry', kind: 'dog' }], groups: [], stories: [] }, f.library);
  assert.equal(M.agents.length, 2);
  assert.equal(M.agents.find((a) => a.name === 'Sentry').kind, 'human', "the file's entry replaces one of its name");
  assert.equal(M.groups.length, 1);
  assert.ok(M.partClips.clips['car:door']);
});

/* ------------------------------------------------------------------ the bake */

/** A world's fingerprint: what it holds (its voxels and their state, what is in it), hashed. */
function fingerprint(world) {
  const parts = [];
  for (const k of Object.keys(world).sort()) {
    const v = world[k];
    if (ArrayBuffer.isView(v)) parts.push(`${k}:${v.constructor.name}:${v.length}:${hashText(Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('latin1'))}`);
    else if (Array.isArray(v)) parts.push(`${k}:[${v.length}]`);
    else if (v === null || typeof v !== 'object') parts.push(`${k}=${String(v)}`);
  }
  return parts.join('\n');
}

test('a baked place builds the same world as a build, and runs the same', () => {
  const sc = cloneScene(SCENARIOS.squadRange);
  const raw = bakeScene(sc, { id: 'squadRange' });
  const bake = readBake(raw);
  assert.equal(bake.meta.version, BAKE_VERSION);
  assert.equal(bake.meta.places.length, 1);
  const [{ desc }] = bakePlaces(sc);
  seedRandom(7);
  const fresh = buildWorld(desc);
  const baked = takeBaked(bake, desc);
  assert.ok(baked, 'the bake holds it');
  assert.ok(baked.world._carNav !== undefined, "the drivers' map baked with it");
  delete baked.world._carNav;
  delete baked.world.navDirty;
  assert.equal(fingerprint(baked.world), fingerprint(fresh.world));
  assert.deepEqual(baked.ignitions, fresh.ignitions);
  assert.deepEqual(baked.spawn, fresh.spawn);
  // a second take is a copy of its own (the first one's simulation does not change it)
  const again = takeBaked(bake, desc);
  assert.notEqual(again.world.mat, baked.world.mat);
  // the simulation from it runs as from a build
  const steps = (built) => {
    seedRandom(3);
    const s = createSimulation(cloneScene(SCENARIOS.squadRange), built);
    for (let i = 0; i < 5; i++) s.step(s.dt);
    return hashText(Buffer.from(s.world.temp.buffer).toString('latin1'));
  };
  assert.equal(steps(takeBaked(bake, desc)), steps(null));
});

test('a bake is stale once the scene changes, the voxels do, or the engine’s bake version', async () => {
  const sc = cloneScene(SCENARIOS.tankDuel);
  const bake = readBake(bakeScene(sc));
  const [{ desc }] = bakePlaces(sc);
  assert.ok(takeBaked(bake, desc));
  // an object moved: another key, the bake not used
  const moved = cloneScene(sc);
  moved.objects[0].x += 1;
  const [{ desc: d2 }] = bakePlaces(moved);
  assert.notEqual(bakeKey(d2), bakeKey(desc));
  assert.equal(takeBaked(bake, d2), null);
  // finer voxels (the quality setting)
  const [{ desc: d3 }] = bakePlaces(sc, { voxelScale: 1.5 });
  assert.equal(takeBaked(bake, d3), null);
  // another air temperature to start at
  const warm = cloneScene(sc);
  warm.weather = { ...warm.weather, ambient: (warm.weather?.ambient ?? 15) + 5 };
  assert.equal(takeBaked(bake, bakePlaces(warm)[0].desc), null);
  // a bake of another engine version
  const old = readBake(bakeScene(sc));
  old.stale = true;
  assert.equal(takeBaked(old, desc), null);
  const tampered = bakeScene(sc);
  const n = new DataView(tampered.buffer).getUint32(8, true);
  const meta = JSON.parse(new TextDecoder().decode(tampered.subarray(12, 12 + n)));
  assert.equal(meta.version, BAKE_VERSION);
  const text = JSON.stringify({ ...meta, version: BAKE_VERSION + 1 });
  assert.equal(text.length, n, '(same length: written over in place)');
  tampered.set(new TextEncoder().encode(text), 12);
  assert.equal(readBake(tampered).stale, true);
  assert.equal(takeBaked(readBake(tampered), desc), null);
  // the keys carry the version: an old bake's keys are not this engine's
  assert.ok(bakeKey(desc).startsWith(`${BAKE_VERSION}-`));
  // as a file (each place gzipped on its own) and back
  const gz = await bakeFile(bakeScene(sc));
  assert.equal(readBake(gz).meta.pack, 'gzip');
  const back = await readBakeFile(gz);
  assert.ok(takeBaked(back, desc));
  // the store: a hit, a miss
  const S = new BakeStore();
  S.set(back);
  assert.ok(S.take(desc));
  assert.equal(S.take(d2), null);
  assert.deepEqual([S.stats.hits, S.stats.misses], [1, 1]);
});

test('a world of places bakes its start place, or every place', () => {
  const sc = cloneScene(SCENARIOS.officeMovie);
  const start = bakePlaces(sc);
  assert.equal(start.length, 1);
  assert.equal(start[0].place, sc.startZone ?? Object.keys(sc.zones)[0]);
  const all = bakePlaces(sc, { places: 'all' });
  assert.equal(all.length, Object.keys(sc.zones).length);
  const bake = readBake(bakeScene(sc, { places: 'all' }));
  for (const { desc } of all) assert.ok(takeBaked(bake, desc), `${desc.zone} baked`);
  // the key the page computes as it loads the place (main.js: the scene, its zone current)
  const live = liftPlaces(JSON.parse(JSON.stringify(sc)));
  const z = live.startZone;
  Object.assign(live, { zone: z, world: live.zones[z].world, objects: live.zones[z].objects, voxelScale: 1 });
  for (const o of live.objects) o.params = { ...defaultParams(o.type), ...(o.params ?? {}) };
  assert.equal(bakeKey(live), bakeKey(start[0].desc));
});

test('a file\'s bake keeps each place packed: the start unpacked as it is read, another as it is wanted (ENG-20)', async () => {
  const sc = cloneScene(SCENARIOS.officeMovie);
  const all = bakePlaces(sc, { places: 'all' });
  assert.ok(all.length >= 2, 'a world of places');
  const file = await bakeSceneFile(sc, { places: 'all' });
  // the same places, packed, as the bake made in memory then packed
  const viaRaw = readBake(await bakeFile(bakeScene(sc, { places: 'all' })));
  const B = readBake(file);
  assert.equal(B.meta.pack, 'gzip');
  assert.deepEqual(B.meta.places.map((p) => [p.place, p.key, p.size]), viaRaw.meta.places.map((p) => [p.place, p.key, p.size]));
  assert.equal(B.entries.size, 0, 'read: nothing unpacked');
  // read as a file: its start place unpacked, no other
  const start = bakePlaces(sc)[0].desc;
  const R = await readBakeFile(file);
  assert.equal(R.meta.start, bakeKey(start));
  assert.deepEqual([...R.entries.keys()], [bakeKey(start)]);
  assert.ok(takeBaked(R, start), 'the start taken');
  // another place: packed (not taken, built as ever) until it is wanted
  const other = all.find((p) => bakeKey(p.desc) !== bakeKey(start)).desc;
  const S = new BakeStore();
  S.set(R);
  assert.ok(S.has(other), 'it holds it');
  assert.equal(S.take(other), null, 'packed still');
  assert.equal(await S.want(other), true);
  const w = S.take(other);
  assert.ok(w, 'unpacked, taken');
  seedRandom(7);
  assert.equal(w.world.mat.length, buildWorld(other).world.mat.length);
  // at most rules/sceneBake.json unpacked: the least recently wanted let go, unpacked again when wanted
  const keys = all.map((p) => bakeKey(p.desc));
  for (const k of keys) await unpackPlace(R, k, 1);
  assert.deepEqual([...R.entries.keys()], keys.slice(-1));
  assert.equal(await unpackPlace(R, keys[0], 1), true);
  assert.deepEqual([...R.entries.keys()], [keys[0]]);
  // asked twice at once: unpacked once
  const R2 = readBake(file);
  const [a, b] = await Promise.all([unpackPlace(R2, keys[1]), unpackPlace(R2, keys[1])]);
  assert.ok(a && b);
  assert.deepEqual(R2.unpacked, [keys[1]]);
  // a stale bake unpacks nothing; a key it does not hold: false
  assert.equal(await unpackPlace(R2, 'nope'), false);
  // an older file (gzipped whole) still reads, every place unpacked
  const old = await readBakeFile(await gzip(bakeScene(sc, { places: 'all' })));
  assert.equal(old.entries.size, all.length);
  // a bake file packed again is itself
  assert.equal(await bakeFile(file), file);
});

/* ------------------------------------------------------------------ the built-in scenes as files */

test('every scene in code has its file, the same as the code (node scripts/scenes.mjs export)', async () => {
  const all = await exampleFiles();
  assert.equal(all.length, Object.keys(SCENARIOS).length + Object.keys(SCENARIO_ALIASES).length);
  const index = JSON.parse(await readFile(new URL('index.json', DIR), 'utf8'));
  assert.deepEqual(index.projects.map((e) => e.id).sort(), all.map((e) => e.id).sort());
  for (const ex of all) {
    const text = await readFile(new URL(`${ex.id}/${ex.id}.scene.json`, DIR), 'utf8');
    assert.deepEqual(JSON.parse(text), ex.file, `${ex.id}: the file differs from the code: node scripts/scenes.mjs export`);
  }
});

test('every scene file opens as the scene the code opens (a variant: its place, weather, camera)', async () => {
  for (const id of Object.keys(SCENARIOS)) {
    const r = await readExample(id);
    const sc = liftPlaces(await sceneOfFile(r, readExample));
    // (a film's script is the file's own: the intro's, the office raid's; PLAN3 DO; the table reads it with the rest, PLAN3 HE (d))
    if (SCENARIOS[id].intro || SCENARIOS[id].officeMovie) assert.ok(sc.film?.beats?.length, `${id}: its film in its file`);
    assert.deepEqual(sc, cloneScene(SCENARIOS[id]), id);
  }
  for (const id of Object.keys(SCENARIO_ALIASES)) {
    const r = await readExample(id);
    assert.ok(r.base, `${id} is a variant`);
    const sc = liftPlaces(await sceneOfFile(r, readExample));
    assert.deepEqual(sc, openScenario(id), id);
  }
  assert.deepEqual(applyAt(SCENARIOS.carrier, { zone: 'nowhere' }), JSON.parse(JSON.stringify(SCENARIOS.carrier)));
});

test('every scene file builds the same world as its scene in code', async () => {
  const counts = (w) => [w.solidCount, w.enemies?.length ?? 0, w.dogs?.length ?? 0, w.animals?.length ?? 0, w.doors?.length ?? 0, w.heaters?.length ?? 0];
  for (const id of Object.keys(SCENARIOS)) {
    if (SCENARIOS[id].page) continue;
    const file = await sceneOfFile(await readExample(id), readExample);
    // (its city buildings' files read first, as the page reads them before it builds (main.js load: world/gen/city/cityFiles.js
    // loadCityFiles); a set the library has not got made in memory as the page makes it: the Park city's 59 are not
    // written (9.3 MB, WP-PARKS2), so built without this it stopped on its first. WP-PARKS3)
    await loadCityFiles(file);
    const fromCode = bakePlaces(cloneScene(SCENARIOS[id]))[0].desc;
    const fromFile = bakePlaces(file)[0].desc;
    assert.equal(bakeKey(fromFile), bakeKey(fromCode), `${id}: the same description to build`);
    seedRandom(11);
    const a = buildWorld(fromCode).world;
    seedRandom(11);
    const b = buildWorld(fromFile).world;
    assert.deepEqual(counts(b), counts(a), `${id}: voxels, people, animals, doors, heaters`);
    assert.equal(hashText(Buffer.from(b.mat.buffer).toString('latin1')), hashText(Buffer.from(a.mat.buffer).toString('latin1')), `${id}: the same voxels`);
  }
});

/* ------------------------------------------------------------------ the editor's File menu */

test("the editor's files: unsaved changes asked about, saved into the file, a file opened and started as it says", async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const mem = new Map();
  globalThis.localStorage ??= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { SceneFiles } = await import('../src/editor/fileMenu.js');
  let scene = cloneScene(SCENARIOS.squadRange);
  let walks = 0;
  const played = [];
  const ed = {
    mode: 'play',
    setMode(m) {
      this.mode = m;
    },
    open(desc) {
      scene = desc;
    },
    toggleMenu() {},
    versionKey: () => 'test',
    state: () => JSON.stringify(scene),
    cinema: { play: () => played.push('cinema') },
  };
  ed.ctx = { get scene() { return scene; }, weather: () => scene.weather ?? {}, state: { voxelScale: 1, scenario: 'squadRange' }, files: { bakes: new BakeStore(), startWalk: () => walks++, playMovie: () => false } };
  const F = new SceneFiles(ed);
  ed.files = F;
  F.markSaved();
  assert.equal(F.isDirty(), false);
  F.changed();
  assert.equal(F.isDirty(), false, 'changed and back: the text is the same');
  scene.objects[0].x += 1;
  assert.equal(F.isDirty(), true);
  assert.equal(F.mark(), '• ');
  assert.equal(await F.confirmLeave(async () => 'cancel'), false, 'Cancel: it stays open');
  assert.equal(await F.confirmLeave(async () => 'discard'), true, "Don't save: on");
  // Save into its file (a File System Access handle)
  let written = null;
  F.cur = { ...F.cur, name: 'range.scene.json', handle: { name: 'range.scene.json', createWritable: async () => ({ write: async (d) => (written = d), close: async () => {} }) } };
  assert.equal(await F.confirmLeave(async () => 'save'), true, 'Save: saved, then on');
  assert.ok(written, 'written into its file');
  assert.equal(F.isDirty(), false);
  const back = readSceneFile(written);
  assert.deepEqual(back.scene.objects, JSON.parse(JSON.stringify(scene.objects)));
  // its start: a change to save
  F.setStart('movie');
  assert.equal(F.dirty, true);
  assert.equal(F.fileOf().start.as, 'movie');
  // a file opened: started as it says (opened to edit; played walking; its movie)
  await F.openRead(readSceneFile(sceneFileText(toSceneFile(sample(), { start: { as: 'edit' } }))), { name: 'yard.scene.json' });
  assert.equal(scene.name, 'Test yard');
  assert.equal(ed.mode, 'edit');
  assert.equal(F.isDirty(), false);
  assert.equal(F.cur.name, 'yard.scene.json');
  await F.openRead(readSceneFile(sceneFileText(toSceneFile(sample(), { start: { as: 'environment', walk: true } }))), { name: 'yard.scene.json' });
  assert.equal(ed.mode, 'play');
  assert.equal(walks, 1, 'walking in it');
  await F.openRead(readSceneFile(sceneFileText(toSceneFile(sample(), { start: { as: 'movie' } }))), { name: 'yard.scene.json', as: 'movie' });
  assert.deepEqual(played, ['cinema'], 'its movie played');
  // opened with its bake: the store has it, and it holds the scene's start
  const raw = bakeScene(sample());
  await F.openRead(readSceneFile(sceneFileText(toSceneFile(sample()))), { name: 'yard.scene.json', bake: readBake(raw) });
  assert.ok(ed.ctx.files.bakes.has(bakePlaces(sample())[0].desc));
  assert.equal(F.fileOf().bake.version, BAKE_VERSION, 'the file names its bake');
});
