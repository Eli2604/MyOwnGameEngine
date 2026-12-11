// PLAN3 GE (FEAT-60): the assistant's tools for the 📦 Objects (editor/assistantObjects.js) through the one tool
// table and AssistantApi: each edit previewed (nothing changes, the stage shown the result), applied as one undo
// step (the editor's undo puts the mesh back); the lists against the module's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { mountObjectsPanel, OBJECT_SECTIONS } from '../src/objects/panel.js';
import { saveDesign, startMesh } from '../src/objects/library.js';
import { meshVolume, edgeStats } from '../src/objects/design.js';
import { AssistantApi } from '../src/editor/assistantApi.js';
import { TOOLS, TOOL_GROUPS, OBJECT_SECTION_KEYS, OBJECT_VIEWS, EDIT_OPS, pickToolGroups, mcpTools } from '../src/editor/assistantTools.js';
import { EDIT_OPS as API_OPS } from '../src/editor/assistantObjects.js';

const doc = installFakeDom();
// (a 1×1 PNG, red)
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

async function setup() {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Crate' });
  await saveDesign(S, startMesh('sphere'), { name: 'Ball' });
  const box = doc.createElement('div');
  doc.body.append(box);
  const P = mountObjectsPanel(box, { store: S, objectId: E.id });
  await P.ready;
  const shown = [];
  const views = { state: { view: 'shaded' }, VIEW_MODES: Object.fromEntries(OBJECT_VIEWS.map((k) => [k, k])), setView(k) { this.state.view = k; }, tool() {} };
  const st = { panel: P, tools: views, previewMesh: async (m) => shown.push(m ? m.idx.length / 3 : null) };
  const ed = { undo: [], redo: [], doUndo() { const e = this.undo.pop(); e.undo(); this.redo.push(e); }, doRedo() { const e = this.redo.pop(); e.redo(); this.undo.push(e); } };
  const api = new AssistantApi(ed, { objects: st });
  return { S, E, P, api, ed, shown, st };
}

test('the Objects’ tools: in the table and a group, their lists the module’s own, picked by their words', () => {
  const names = ['getObject', 'setObjectView', 'editMesh', 'previewBoolean', 'importTexture', 'setMaterialLayers', 'unwrapUV'];
  for (const n of names) assert.ok(TOOLS.some((t) => t.name === n), n);
  assert.deepEqual(TOOL_GROUPS.objects.tools, names);
  assert.deepEqual(OBJECT_SECTION_KEYS, OBJECT_SECTIONS.map((s) => s[0]));
  assert.deepEqual(EDIT_OPS, API_OPS);
  assert.ok(pickToolGroups('bevel the crate and put rust on its edges').includes('objects'));
  const M = mcpTools().find((t) => t.name === 'editMesh');
  assert.equal(M.annotations.readOnlyHint, false);
  assert.ok(M.inputSchema.properties.apply, 'an edit: apply or preview');
});

test('editMesh, previewBoolean, unwrapUV: previewed (nothing changed, shown on the stage), applied as one undo step, undone', async () => {
  const { P, api, ed, shown } = await setup();
  const v0 = meshVolume(P.doc().mesh);
  const f0 = P.doc().mesh.idx.length / 3;
  // a preview
  const p = await api.call('editMesh', { op: 'extrude', select: { facing: 'up' }, amount: 0.3 });
  assert.ok(p.preview && !p.error, JSON.stringify(p).slice(0, 300));
  assert.equal(P.doc().mesh.idx.length / 3, f0, 'nothing changed');
  assert.ok(shown.at(-1) > f0, 'the result shown on the stage');
  assert.ok(p.changes.some((c) => c.path === 'faces'), 'its faces listed among the changes');
  // applied
  const a = await api.call('applyPreview', { previewId: p.previewId });
  assert.ok(a.applied, JSON.stringify(a));
  assert.equal(shown.at(-1), null, 'the preview cleared');
  assert.ok(meshVolume(P.doc().mesh) > v0 + 0.25, 'its top pulled up 0.3 m');
  assert.equal(ed.undo.length, 1, 'one undo step');
  ed.doUndo();
  assert.ok(Math.abs(meshVolume(P.doc().mesh) - v0) < 1e-6, 'undone');
  ed.doRedo();
  assert.ok(meshVolume(P.doc().mesh) > v0 + 0.25, 'redone');
  ed.doUndo();
  // edge bevels: closed, a little smaller
  const b = await api.call('editMesh', { op: 'bevelEdges', select: { all: true }, amount: 0.05, apply: true });
  assert.ok(b.applied, JSON.stringify(b));
  assert.ok(edgeStats(P.doc().mesh).closed, 'closed');
  assert.ok(meshVolume(P.doc().mesh) < v0 - 0.005 && meshVolume(P.doc().mesh) > v0 - 0.03, `bevelled (${meshVolume(P.doc().mesh)})`);
  ed.doUndo();
  // nothing picked: why
  const none = await api.call('editMesh', { op: 'extrude', select: { box: { min: [5, 5, 5], max: [6, 6, 6] } } });
  assert.match(none.error, /Nothing picked/);
  // a boolean: a box cut out of its corner, sized on one axis
  const c = await api.call('previewBoolean', { op: 'subtract', tool: 'box', at: [0.5, 0.5, 0.5], size: [0.4, 0.2, 0.4] });
  assert.ok(c.preview, JSON.stringify(c));
  assert.equal(P.boolean.op, 'subtract', 'the stage’s ghost set to the tool');
  assert.deepEqual(P.boolean.at, [0.5, 0.5, 0.5]);
  const ca = await api.call('applyPreview', { previewId: c.previewId });
  assert.ok(ca.applied);
  assert.ok(Math.abs(meshVolume(P.doc().mesh) - (v0 - 0.2 * 0.1 * 0.2)) < 0.004, `the corner cut (${meshVolume(P.doc().mesh)})`);
  // the uv
  const u = await api.call('unwrapUV', { kind: 'box', apply: true });
  assert.ok(u.applied && P.doc().mesh.uv, JSON.stringify(u));
  ed.doUndo();
  assert.equal(P.doc().mesh.uv, null, 'its uv taken back');
});

test('importTexture, setMaterialLayers, setObjectView, getObject: a region’s slot and stack (unwrapped first), the sim material apart; the view', async () => {
  const { P, api, ed, st } = await setup();
  const t = await api.call('importTexture', { region: 0, slot: 'normal', image: PNG, slotRepeat: [4, 4], apply: true });
  assert.ok(t.applied, JSON.stringify(t));
  const r = P.doc().mesh.regions[0];
  assert.ok(P.doc().mesh.uv, 'unwrapped first');
  assert.equal(r.maps.normal.mime, 'image/png');
  assert.ok(r.maps.normal.data.length > 20);
  assert.deepEqual(r.tex.slots.normal.repeat, [4, 4], 'its own tiling');
  const mat = r.material;
  const L = await api.call('setMaterialLayers', { layers: [{ kind: 'paint', name: 'Blue', color: '#2050a0' }, { kind: 'rust', mask: { strokes: [[0, 0, 0.5, 0.1, 1]] } }] });
  assert.ok(L.preview, JSON.stringify(L));
  assert.equal(P.doc().mesh.regions[0].layers, undefined, 'a preview: none yet');
  await api.call('applyPreview', { previewId: L.previewId });
  assert.deepEqual(P.doc().mesh.regions[0].layers.map((l) => l.kind), ['paint', 'rust']);
  assert.equal(P.doc().mesh.regions[0].layers[1].mask.src, 'edge', 'rust’s preset: edge wear');
  assert.equal(P.doc().mesh.regions[0].layers[1].mask.strokes.length, 1, 'its painted dab');
  assert.equal(P.doc().mesh.regions[0].material, mat, 'its sim material apart');
  const s = await api.call('setMaterialLayers', { set: { Blue: { opacity: 0.5, mask: { src: 'noise' } } }, add: [{ kind: 'moss' }], remove: ['Rust'], apply: true });
  assert.ok(s.applied, JSON.stringify(s));
  assert.deepEqual(P.doc().mesh.regions[0].layers.map((l) => [l.name, l.opacity, l.mask.src]), [['Blue', 0.5, 'noise'], ['Moss', 1, 'slope']]);
  const bad = await api.call('setMaterialLayers', { remove: ['Nope'] });
  assert.match(bad.error, /No layer "Nope"/);
  ed.doUndo();
  assert.deepEqual(P.doc().mesh.regions[0].layers.map((l) => l.kind), ['paint', 'rust'], 'undone');
  // the view; another object by its name
  const v = await api.call('setObjectView', { view: 'xray', section: 'materials' });
  assert.equal(st.tools.state.view, 'xray');
  assert.equal(P.active(), 'materials');
  const g = await api.call('getObject', { object: 'Ball' });
  assert.equal(g.object.name, 'Ball', JSON.stringify(g).slice(0, 200));
  assert.equal(P.doc().entry.name, 'Ball', 'opened in the Objects');
  assert.ok(g.library.some((e) => e.name === 'Crate'));
  void v;
});
