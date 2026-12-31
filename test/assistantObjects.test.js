// PLAN3 GE (FEAT-60): the assistant's tools for the 📦 Objects (editor/assistantObjects.js) through the one tool
// table and AssistantApi: each edit previewed (nothing changes, the stage shown the result), applied as one undo
// step (the editor's undo puts the mesh back); the lists against the module's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { mountObjectsPanel, OBJECT_SECTIONS } from '../src/objects/panel.js';
import { saveDesign, startMesh, splitObject, meshOfHeightBands } from '../src/objects/library.js';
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
  const canvas = { width: 640, height: 480, toDataURL: () => PNG };
  const camera = { position: { set() {} } };
  const controls = { target: { set() {} }, update() {} };
  const st = { panel: P, tools: views, canvas, camera, controls, frame() {}, previewMesh: async (m) => shown.push(m ? m.idx.length / 3 : null) };
  const ed = { undo: [], redo: [], doUndo() { const e = this.undo.pop(); e.undo(); this.redo.push(e); }, doRedo() { const e = this.redo.pop(); e.redo(); this.undo.push(e); } };
  const api = new AssistantApi(ed, { objects: st });
  return { S, E, P, api, ed, shown, st };
}

test('palm split: merged mesh becomes trunk and leaves with plant physics', async () => {
  const S = new ModelStore();
  const palm = await saveDesign(S, startMesh('sphere'), { name: 'Palm tree', source: 'imported' });
  const result = await splitObject(S, palm.id, { regions: [0] });
  assert.equal(result.children.length, 2);
  const trunk = await S.get(result.children.find((c) => c.name === 'Trunk').id);
  const leaves = await S.get(result.children.find((c) => c.name === 'Leaves').id);
  assert.equal(trunk.parentId, palm.id);
  assert.equal(leaves.parentId, palm.id);
  assert.equal(trunk.kind, 'plant');
  assert.equal(leaves.kind, 'plant');
  assert.equal(trunk.parts[0].phys.role, 'trunk');
  assert.equal(leaves.parts[0].phys.role, 'leaves');
  assert.equal(leaves.parts[0].phys.wind, 'flutter');
  assert.equal(leaves.wind.leaves, 'parts');
});

test('object physics: hit zones round-trip on the entry', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Armoured box' });
  const saved = await S.save({ ...E, hitZones: [{
    id: 'engine',
    name: 'Engine',
    shape: 'box',
    center: [0.5, 0.3, 0],
    size: [0.3, 0.2, 0.2],
    multiplier: 2,
    hp: 120,
    effect: 'fire',
    linkedPart: 'Engine',
  }] });
  assert.equal(saved.hitZones[0].name, 'Engine');
  assert.equal(saved.hitZones[0].effect, 'fire');
  assert.equal(saved.hitZones[0].multiplier, 2);
  const again = await S.get(E.id);
  assert.equal(again.hitZones[0].linkedPart, 'Engine');
});

test('FEAT-181: regions split into linked subobjects with independent physics', async () => {
  const S = new ModelStore();
  const m = startMesh('box');
  m.regions = [{ name: 'Chassis', color: '#777777', material: 'steel', phys: { role: 'body', wind: 'none', stiffness: 1, hit: 'armour' } },
    { name: 'Wheel', color: '#222222', material: 'rubber', phys: { role: 'wheel', wind: 'none', stiffness: 1, hit: 'weak' } }];
  m.reg = new Uint8Array(m.idx.length / 3);
  for (let t = 0; t < m.reg.length; t++) m.reg[t] = t % 2 ? 1 : 0;
  const parent = await saveDesign(S, m, { name: 'Car' });
  const result = await splitObject(S, parent.id, { regions: [0, 1] });
  assert.equal(result.children.length, 2);
  const chassis = await S.get(result.children[0].id);
  const wheel = await S.get(result.children[1].id);
  assert.equal(chassis.parentId, parent.id);
  assert.equal(wheel.parentId, parent.id);
  assert.equal(chassis.parts[0].material, 'steel');
  assert.equal(wheel.parts[0].material, 'rubber');
  assert.equal(chassis.parts[0].phys.role, 'body');
  assert.equal(wheel.parts[0].phys.role, 'wheel');
  assert.equal(chassis.name, 'Chassis');
  assert.equal(wheel.name, 'Wheel');
  const again = await S.get(parent.id);
  assert.equal(again.children.length, 2);
});

test('the Objects’ tools: in the table and a group, their lists the module’s own, picked by their words', () => {
  const names = ['getObject', 'objectPicture', 'setObjectView', 'editMesh', 'previewBoolean', 'importTexture', 'setMaterialLayers', 'splitObject', 'proposePieceSplit', 'setObjectPieces', 'objectRig', 'saveObjectRig', 'makeObjectRigGroup', 'promotePiece', 'absorbObject', 'setObjectPhysics', 'unwrapUV', 'remesh', 'quadRemesh', 'paintObjectHair'];
  for (const n of names) assert.ok(TOOLS.some((t) => t.name === n), n);
  // (HJ: the pieces, textures and physics a group of their own, objectParts: look + objects a small window)
  assert.deepEqual([...TOOL_GROUPS.objects.tools, ...TOOL_GROUPS.objectParts.tools].sort(), [...names].sort());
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

test('objectPicture and proposePieceSplit with seen: the picture names the pieces, their material and physics', async () => {
  const { P, api, E } = await setup();
  const pic = await api.call('objectPicture', {});
  assert.ok(pic.image?.startsWith('data:'), JSON.stringify(pic).slice(0, 200));
  assert.equal(pic.object, 'Crate');
  assert.ok(Array.isArray(pic.regions) && pic.regions.length >= 1);
  assert.equal(pic.regions[0].index, 0);
  assert.ok(Array.isArray(pic.regions[0].center));
  const seen = [{ region: 0, name: 'Glass', material: 'glass', phys: { role: 'glass', hit: 'weak' }, tags: ['light'] }];
  const r = await api.call('proposePieceSplit', { seen, apply: true });
  assert.ok(r.applied, JSON.stringify(r));
  const saved = await P.store.get(E.id);
  const piece = saved.pieces.find((p) => p.name === 'Glass');
  assert.ok(piece, `pieces: ${JSON.stringify(saved.pieces)}`);
  assert.equal(piece.material, 'glass');
  assert.equal(piece.phys.role, 'glass');
  assert.ok(piece.tags.includes('light'));
});

test('FEAT-211: a piece’s use for its rig set from the assistant; objectRig reads the rig its pieces make', async () => {
  const { P, api } = await setup();
  const r = await api.call('setObjectPieces', { use: { piece: 0, use: 'cloth', pin: 'top' }, apply: true });
  assert.ok(r.applied, JSON.stringify(r).slice(0, 300));
  const saved = await P.store.get(P.doc().entry.id);
  assert.equal(saved.pieces[0].rig.use, 'cloth');
  assert.equal(saved.pieces[0].rig.pin, 'top');
  // (getObject lists each piece's use and rig)
  const g = await api.call('getObject', {});
  assert.equal(g.object.pieces[0].use, 'cloth');
  assert.equal(g.object.pieces[0].rig.pin, 'top');
  // (the rig the pieces prepare: a cloth part pinned to the body)
  const rig = await api.call('objectRig', {});
  const cloth = rig.parts?.find((p) => p.use === 'cloth');
  assert.ok(cloth, JSON.stringify(rig).slice(0, 300));
  assert.equal(cloth.pin, 'top');
  assert.equal(cloth.pinTo, 'body', 'pinned to the body bone');
  assert.ok(rig.bones?.some((b) => b.name === 'body'), 'the body bone');
  assert.match(rig.summary, /cloth/);
  // (a use not known is refused, and nothing changes)
  const bad = await api.call('setObjectPieces', { use: { piece: 0, use: 'nope' }, apply: true });
  assert.match(bad.error, /one of rigid, pivot, cloth/);
  const same = await P.store.get(P.doc().entry.id);
  assert.equal(same.pieces[0].rig.use, 'cloth');
});

test('FEAT-211 (WP-HEADHINT): the assistant saves the object’s rig file and makes its group, as the Objects panel’s buttons do', async () => {
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; };
  if (!globalThis.localStorage) globalThis.localStorage = mem();
  if (globalThis.window && !globalThis.window.localStorage) globalThis.window.localStorage = globalThis.localStorage;
  const { keptRigFile } = await import('../src/rig/rigFiles.js');
  const { loadGroups } = await import('../src/ai/groups.js');
  for (const n of ['saveObjectRig', 'makeObjectRigGroup']) {
    const T = TOOLS.find((t) => t.name === n);
    assert.equal(T?.kind, 'view', `${n}: done when called`);
    assert.ok(TOOL_GROUPS.objectParts.tools.includes(n), `${n} in objectParts`);
  }
  assert.ok(pickToolGroups('save the rig file of the crate').includes('objectParts'));
  const { P, api } = await setup();
  await api.call('setObjectPieces', { use: { piece: 0, use: 'cloth', pin: 'top' }, apply: true });
  const r = await api.call('saveObjectRig', {});
  assert.ok(r && !r.error, r?.error);
  assert.equal(r.object, 'Crate');
  assert.equal(r.file, 'crate.rig.json');
  assert.equal(r.downloaded, false, 'not downloaded unless asked');
  assert.match(r.rig, /^crate#/);
  assert.match(r.summary, /cloth/);
  assert.ok(keptRigFile('crate'), 'kept in this browser');
  assert.equal(P.doc().rigFile, 'crate');
  const g = await api.call('makeObjectRigGroup', {});
  assert.ok(g && !g.error, g?.error);
  assert.equal(g.group, 'Crate group');
  assert.equal(g.members[0].count, 3);
  assert.equal(g.members[0].rig, r.rig, 'its members carry the saved rig');
  const kept = loadGroups().find((q) => q.name === 'Crate group');
  assert.ok(kept, 'in the 👥 Groups library');
  assert.equal(kept.members[0].object, P.doc().entry.id);
});

test('FEAT-211 (WP-HEADHINT): proposePieceSplit says what work each piece starts (a head’s face, hair’s groom, a part of the rig)', async () => {
  const { P, api } = await setup();
  const seen = [{ region: 0, name: 'Head' }];
  // (previewed: its summary says what each piece starts)
  const p = await api.call('proposePieceSplit', { seen });
  assert.ok(p.preview, JSON.stringify(p).slice(0, 300));
  assert.match(p.summary, /Head \[creature part, skin, skin:head\]/);
  assert.match(p.summary, /Starts: Head: styling the face .*\(§Head\), animation expressions and speech/);
  const r = await api.call('proposePieceSplit', { seen, apply: true });
  assert.ok(r.applied, JSON.stringify(r).slice(0, 300));
  const saved = await P.store.get(P.doc().entry.id);
  assert.ok(saved.pieces[0].tags.includes('skin:head'), JSON.stringify(saved.pieces[0]));
  assert.ok(!(saved.tags ?? []).includes('skin') && !(saved.tags ?? []).includes('head'), 'the object is not tagged skin');
});

test('FEAT-422 (WP-HAIRZONE6): paintObjectHair grows a beard painted on a bare sphere (a bust with no hair piece), saved with it; undone', async () => {
  const { P, api, ed } = await setup();
  assert.ok(pickToolGroups('grow a beard on the statue').includes('objectParts'), 'its group picked by its words');
  const r = await api.call('paintObjectHair', { object: 'Ball', zone: 'beardZone', base: 'beard', props: { len: 0.02, thick: 1.5, root: '#1a1008' }, strokes: [{ at: 'chin' }, { at: 'jawL' }], apply: true });
  assert.ok(r.applied, JSON.stringify(r).slice(0, 300));
  assert.match(r.summary, /beardZone/);
  const saved = await P.store.get(P.doc().entry.id);
  const z = saved.groom?.zones?.beardZone;
  assert.ok(z?.mask, 'the zone’s mask saved with the object');
  assert.equal(z.base, 'beard');
  assert.equal(z.len, 0.02);
  assert.equal(z.thick, 1.5);
  assert.equal(saved.groom.object, true);
  assert.ok(r.triangles > 0 && r.cells > 0, 'triangles grow it');
  // (a spot not known, or a built-in region's own properties: refused, nothing changed)
  const bad = await api.call('paintObjectHair', { object: 'Ball', strokes: [{ at: 'nowhere' }], apply: true });
  assert.ok(bad.error, 'an unknown spot refused');
  const bad2 = await api.call('paintObjectHair', { object: 'Ball', zone: 'beard', props: { len: 0.03 }, strokes: [{ at: 'chin' }], apply: true });
  assert.match(bad2.error ?? '', /groom region/);
  // (undone: the object as it was, no zone)
  ed.doUndo();
  await new Promise((res) => setTimeout(res, 20));
  assert.ok(!P.doc().entry.groom?.zones?.beardZone, 'undone');
});
