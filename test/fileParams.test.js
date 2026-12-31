// An object file's parameter list (FEAT-227, src/objects/fileParams.js): the editor's panel and the assistant read an
// object's controls from its file's `params` (a placed 📦 object, type 'imported'), MODELS[type].params kept for the
// objects made in code; a pose parameter moves its pieces, a shape one makes a new file. And the simulation's files
// read before a world builds (FEAT-226, src/files/simFiles.js): the furniture pieces and the kit's tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { fileParamsOf, paramSpecs, setParam, posePieces, posedPoint, shapeFile } from '../src/objects/fileParams.js';

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
};
globalThis.localStorage ??= memory();

const entry = (id) => JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
const CRANE = 'machines/harbour/sts-crane';
const near = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);

test('FEAT-226: the simulation\'s files are in before anything that imports them runs', async () => {
  const { simFile, SIM_FILES } = await import('../src/files/simFiles.js');
  for (const name of Object.keys(SIM_FILES)) assert.ok(simFile(name), name);
  assert.throws(() => simFile('nope'), /no file/);
  const { piece, PIECE_KINDS, CHAIR_KINDS } = await import('../src/files/furniturePieces.js');
  assert.deepEqual(PIECE_KINDS, Object.keys(simFile('furniturePieces').pieces));
  assert.equal(CHAIR_KINDS.office.frame, 'steel');
  // (the chair's kinds the file's: the chair's model file reads them there, its kinds its options; WP-MODELFILES5)
  const { MODELS } = await import('../src/models/index.js');
  assert.deepEqual(MODELS.chair.params.kind.options, Object.keys(CHAIR_KINDS));
  const sofa = piece('sofa', { width: 2.4 });
  assert.equal(sofa.seats.length, 3);
  assert.equal(piece('bed', { width: 0.9 }).label, 'Bed');
  assert.equal(piece('bookshelf', { seed: 7 }).items.length > 10, true);
  const K = await import('../src/ai/agentKit.js');
  assert.equal(K.ARMOUR_LAYERS, simFile('kit').armourLayers);
  assert.equal(K.HEADGEAR.greatHelm.view, 0.45);
});

test('FEAT-227: the crane\'s file has its parameters, its pose ones among them; the panel\'s list reads them after its model\'s', async () => {
  const E = entry(CRANE);
  const P = fileParamsOf(E);
  for (const k of ['trolley', 'lift', 'boom']) assert.equal(P[k]?.role, 'pose', k);
  for (const k of ['gauge', 'span', 'height', 'outreach', 'backreach']) assert.equal(P[k]?.role, 'shape', k);
  const { MODELS } = await import('../src/models/index.js');
  const node = { type: 'imported', params: { id: CRANE, name: E.name, scale: 1, fileParams: { trolley: 40 } } };
  const L = paramSpecs(node, MODELS.imported, E);
  const keys = L.map((p) => p.key);
  assert.ok(keys.includes('scale') && keys.includes('trolley'), keys.join());
  assert.ok(keys.indexOf('scale') < keys.indexOf('trolley'), 'the model\'s first');
  const t = L.find((p) => p.key === 'trolley');
  assert.deepEqual([t.from, t.role, t.value, t.spec.min, t.spec.max, t.spec.label], ['file', 'pose', 40, -20, 70, 'Trolley position (m past the waterside rail)']);
  assert.equal(L.find((p) => p.key === 'gauge').value, 26);
  // (a model made in code: MODELS[type].params as before, nothing of a file)
  const W = paramSpecs({ type: 'wall', params: { length: 4 } }, MODELS.wall, null);
  assert.deepEqual(W.map((p) => p.key), Object.keys(MODELS.wall.params));
  assert.ok(W.every((p) => p.from === 'model'));
});

test('FEAT-227: a pose parameter moves its pieces (the trolley along the boom, the boom about its hinge), kept in the scene', () => {
  const E = entry(CRANE);
  const node = { type: 'imported', params: { id: CRANE } };
  assert.deepEqual(posePieces(E, {}), {}, 'at the file\'s values nothing moves');
  const r = setParam(node, 'trolley', 32, null, E);
  assert.deepEqual([r.role, r.value, node.params.fileParams.trolley, node.params.id], ['pose', 32, 32, CRANE]);
  assert.equal(setParam(node, 'trolley', 500, null, E).value, 70, 'clamped to its range');
  assert.match(setParam(node, 'trolley', 'far', null, E).error, /number/);
  const T = posePieces(E, { trolley: 32 });
  assert.deepEqual(Object.keys(T).sort(), ['Spreader', 'Trolley']);
  assert.ok(near(posedPoint(T, 'Trolley', [0, 30, 20]), [0, 30, 30]));
  assert.ok(near(posedPoint(T, 'Portal', [1, 2, 3]), [1, 2, 3]), 'the portal stays');
  // (the spreader on its ropes: per the file's "=$height - 4 - $liftFloor" metres a unit, 20 here)
  assert.ok(near(posedPoint(posePieces(E, { lift: 0.65 }), 'Spreader', [0, 10, 0]), [0, 12, 0]));
  // (the boom raised about its hinge at [0, 31.2, 2], axis -x: its tip goes up, the trolley and spreader with it)
  const B = posePieces(E, { boom: Math.PI / 2 });
  assert.ok(near(posedPoint(B, 'Boom', [0, 31.2, 12]), [0, 41.2, 2], 1e-6));
  assert.ok(B.Trolley && B.Spreader);
});

test('FEAT-227: a shape parameter makes a new file (a file laid from its parameters); a maker\'s mesh waits for its maker', () => {
  const B = entry('props/lights/bronze-brazier');
  const node = { type: 'imported', params: { id: B.id } };
  // (a layout file's own parameters are the placement's unless it says: the brazier's sized where it stands)
  assert.equal(fileParamsOf(B).height.role, 'place');
  const S = { ...B, params: { ...B.params, height: { ...B.params.height, role: 'shape' } } };
  const r = setParam(node, 'height', 1.2, null, S);
  assert.equal(r.role, 'shape');
  assert.equal(r.file.params.height.value, 1.2);
  assert.notEqual(r.file.id, B.id);
  assert.ok(r.file.id.startsWith(`${B.id}-`), r.file.id);
  assert.equal(node.params.id, r.file.id, 'the placement names the new file');
  assert.deepEqual(r.file.design, { from: 'params', of: B.id, params: { height: 1.2 } });
  assert.equal(shapeFile(S, { height: 1.2 }).id, r.file.id, 'the same values, the same file');
  assert.equal(shapeFile(r.file, { height: 1.3 }).design.of, B.id, 'a new file of a new file: of the first');
  assert.equal(B.params.height.value, 0.95, 'the old file as it was');
  // (the crane: a mesh its maker made; a shape value is its maker's to make)
  const C = entry(CRANE);
  assert.match(setParam({ params: { id: CRANE } }, 'gauge', 30, null, C).error, /maker/);
  assert.equal(shapeFile(C, { gauge: 30 }).params.gauge.value, 30);
});

test('FEAT-227: the assistant describes a placed file\'s parameters and sets its pose ones', async () => {
  const { registerEntries, normalizeEntry } = await import('../src/objects/modelLibrary.js');
  registerEntries([normalizeEntry(entry(CRANE))]);
  const { Editor } = await import('../src/editor/editor.js');
  const { defaultWeather } = await import('../src/sim/weather.js');
  let S = { name: 'Crane', world: { size: [80, 50, 80], h: 0.5, ground: 'soil' }, objects: [{ type: 'imported', params: { id: CRANE, name: 'Crane', scale: 1 }, x: 40, z: 40, rotation: 0 }] };
  const W = { ...defaultWeather(), time: 12 };
  const ctx = { get scene() { return S; }, weather: () => W, weatherHere: () => W, applyWeather() {}, load(d) { delete d.weather; S = d; }, restart() {}, state: { running: false }, view: {}, sim: null, place: () => S };
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, { ctx, sel: -1, undo: [], redo: [], mode: 'edit', terrainMode: { quickRestore: () => false, k: -1 }, select(i) { ed.sel = i; } });
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  const api = new AssistantApi(ed, { storage: memory(), fetchText: async () => '' });
  const d = await api.call('describe', { id: 0 });
  assert.equal(d.params.trolley.file, 'pose');
  assert.deepEqual([d.params.trolley.value, d.params.trolley.min, d.params.trolley.max], [22, -20, 70]);
  assert.equal(d.params.gauge.file, 'shape');
  assert.ok('scale' in d.params, 'its model\'s too');
  const r = await api.call('setParams', { id: 0, params: { trolley: 30, gauge: 20 }, apply: true });
  assert.match(JSON.stringify(r), /trolley = 30/);
  assert.match(JSON.stringify(r), /gauge: a shape parameter/);
  assert.equal(S.objects[0].params.fileParams.trolley, 30);
  assert.equal((await api.call('describe', { id: 0 })).params.trolley.value, 30);
  // (the tool's description says so)
  const { TOOLS } = await import('../src/editor/assistantTools.js');
  assert.match(TOOLS.find((t) => t.name === 'setParams').description, /a file’s too/);
});
