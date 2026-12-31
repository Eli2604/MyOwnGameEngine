import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { buildScene } from '../src/models/voxelizer.js';
import { buildingRig, buildingDrawing } from '../src/models/buildingFile.js';
import { MODELS } from '../src/models/index.js';
import { modelDef } from '../src/files/modelFiles.js';
// (the village props one model file since FEAT-486, WP-AUDITPORT5: its kinds' files and parameters and a placement's context read from it, library/models/villageProp.json)
const VP = modelDef('villageProp');
const VILLAGE_PROP_PARAMS = VP.kinds;
const VILLAGE_PROP_FILES = Object.fromEntries(Object.keys(VP.kinds).map((k) => [k, `props/village/${k}`]));
const propCtx = (kind, p = {}) => MODELS.villageProp.build({ ...p, kind }, { h: 0.1 }).props[0].params.ctx;
import { VillageDrawing } from '../src/render/villageDrawing.js';
import { toSceneFile, sceneFileText, readSceneFile } from '../src/files/sceneFile.js';

// The village's props as files (FEAT-200, PLAN3 HN; the user's decisions of 2026-12-19): one file a prop, its
// per-placement parameters declared in it and in the model's type, set by the editor and the assistant, kept in the
// scene file and read back when it opens; its layout lays them out (a count, lids, a load, a fence's length).

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}
globalThis.localStorage ??= memory();

/** An editor of the real Editor's commands over a little scene (as test/assistant.test.js's). */
async function makeApi() {
  const { Editor } = await import('../src/editor/editor.js');
  const { defaultWeather } = await import('../src/sim/weather.js');
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  let S = { name: 'Props test', world: { size: [20, 6, 20], h: 0.25, ground: 'soil' }, objects: [{ type: 'crate', params: {}, x: 3, z: 3, rotation: 0 }] };
  let W = { ...defaultWeather(), time: 12 };
  const ctx = {
    get scene() {
      return S;
    },
    weather: () => W,
    weatherHere: () => W,
    applyWeather() {},
    load(d) {
      W = Object.assign(defaultWeather(), d.weather ?? {});
      delete d.weather;
      S = d;
    },
    restart() {},
    state: { running: false },
    view: {},
    sim: null,
    place: () => S,
  };
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, { ctx, sel: -1, undo: [], redo: [], mode: 'edit', rigAgent: 'Foot soldier', rigKind: 'human', terrainMode: { quickRestore: () => false, k: -1 }, select(i) { ed.sel = i; } });
  return { ed, api: new AssistantApi(ed, { storage: memory(), fetchText: async () => '' }) };
}

/** What a scene draws for its village prop: each part's material, tint and triangles (instances placed). */
function drawn(scene) {
  const { world } = buildScene(JSON.parse(JSON.stringify(scene)));
  const pr = world.props.find((p) => p.type === 'village');
  const d = new VillageDrawing(pr, world);
  return d.parts.list.map((q) => [q.mat, q.tint.map((v) => +v.toFixed(6)), q.inst ? Array.from(q.matrix.elements, (v) => +v.toFixed(6)) : q.geos.flatMap((g) => Array.from(g.attributes.position.array.slice(0, 9), (v) => +v.toFixed(6)))]);
}

test('each prop file declares its parameters, as the model’s type does', () => {
  for (const [kind, file] of Object.entries(VILLAGE_PROP_FILES)) {
    const E = buildingRig(file);
    assert.ok(E, `${file} read`);
    assert.deepEqual(Object.keys(E.params ?? {}).sort(), Object.keys(VILLAGE_PROP_PARAMS[kind]).sort(), `${kind}: its parameters`);
    for (const [k, s] of Object.entries(E.params)) assert.ok('value' in s && s.label, `${kind}.${k}: a value and a label`);
  }
});

test('a prop placed by the assistant with its parameters is saved in the scene file and drawn the same when it is opened', async () => {
  const { ed, api } = await makeApi();
  const P = await api.call('placeObject', { type: 'villageProp', x: 10, z: 10, rotation: 30, params: { kind: 'barrel', count: 3, lids: 'off', tint: '#c8a070' }, apply: true });
  assert.ok(P.applied, P.error);
  const id = ed.ctx.scene.objects.length - 1;
  const D = await api.call('describe', { id });
  const params = D.params ?? D.object?.params;
  assert.ok(params, 'describe gives its parameters');
  assert.deepEqual(params.lids.options, ['as made', 'on', 'off'], 'describe lists the lids’ options');
  assert.equal(params.lids.value, 'off');
  assert.equal(params.count.value, 3);
  // saved and opened again
  const text = sceneFileText(toSceneFile(ed.ctx.scene));
  const back = readSceneFile(text).scene;
  const ob = back.objects.at(-1);
  assert.deepEqual([ob.params.kind, ob.params.count, ob.params.lids, ob.params.tint], ['barrel', 3, 'off', '#c8a070'], 'its parameters in the scene file');
  const only = (s) => ({ ...s, objects: s.objects.filter((o) => o.type === 'villageProp') });
  const a = drawn(only(ed.ctx.scene)), b = drawn(only(back));
  assert.ok(a.length > 0);
  assert.deepEqual(b, a, 'the same drawing when the scene is opened again');
  // its parameters what makes it: three barrels, every lid off, the tint on every part
  const D3 = buildingDrawing(VILLAGE_PROP_FILES.barrel, propCtx('barrel', { count: 3, lids: 'off' }));
  assert.ok(D3.pieces.some((q) => q.name === 'inside') && !D3.pieces.some((q) => q.name === 'head'), 'lids off: no heads, the water inside');
  const plain = drawn({ ...only(ed.ctx.scene), objects: [{ ...ob, params: { ...ob.params, tint: '#ffffff' } }] });
  assert.ok(a.every((q, i) => q[1].every((v, k) => v <= plain[i][1][k] + 1e-6)) && a.some((q, i) => q[1][2] < plain[i][1][2] - 0.01), 'tinted');
});

test('setParams changes a placed prop’s parameters (clamped to its file’s), kept in the scene and drawn by them', async () => {
  const { ed, api } = await makeApi();
  await api.call('placeObject', { type: 'villageProp', x: 10, z: 10, params: { kind: 'fence', length: 4 }, apply: true });
  const id = ed.ctx.scene.objects.length - 1;
  const only = () => ({ ...ed.ctx.scene, objects: [ed.ctx.scene.objects[id]] });
  const four = drawn(only());
  const S = await api.call('setParams', { id, params: { length: 9.5 }, apply: true });
  assert.ok(S.applied, S.error);
  assert.equal(ed.ctx.scene.objects[id].params.length, 9.5);
  const nine = drawn(only());
  // (a post every 1.25 m or so: 4 m is three bays, four posts; 9.5 m is eight bays, nine posts)
  const posts = (d) => d.filter((q) => q[0] === 'bark').length;
  assert.equal(posts(four), 4);
  assert.equal(posts(nine), 9);
  const back = readSceneFile(sceneFileText(toSceneFile(ed.ctx.scene))).scene;
  assert.equal(back.objects[id].params.length, 9.5, 'kept in the scene file');
  assert.deepEqual(drawn({ ...back, objects: [back.objects[id]] }), nine, 'drawn the same when opened');
  // a crate's count beyond its file's: clamped
  await api.call('setParams', { id, params: { kind: 'crate', count: 5 }, apply: true });
  const five = drawn(only());
  await api.call('setParams', { id, params: { count: 9 }, apply: true });
  assert.ok(ed.ctx.scene.objects[id].params.count <= 6, 'the type’s range');
  assert.deepEqual(drawn(only()), five, 'the file has five crates at most');
});
