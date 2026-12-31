// 📦 Objects › Import/Export: ⤓ Export rigged .glb (with its moves) for a rigged object only (objects/riggedGlb.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { TopBar } = await import('../src/editor/topBar.js');
const { ModelStore } = await import('../src/objects/modelStore.js');
const { unregisterEntry, libraryEntries, normalizeEntry } = await import('../src/objects/modelLibrary.js');
const { mountObjectsPanel } = await import('../src/objects/panel.js');
const { saveDesign, startMesh } = await import('../src/objects/library.js');
const { fitQuadruped } = await import('../src/objects/rigFit.js');
const { readGlb } = await import('../src/objects/glb.js');

const doc = installFakeDom();

test('the rigged export: offered for a rigged object, not for a still one; a skinned .glb with its moves downloaded', async () => {
  const T = new TopBar();
  doc.body.append(T.el);
  const S = new ModelStore();
  const still = await saveDesign(S, startMesh('box'), { name: 'Crate' });
  const E0 = await saveDesign(S, startMesh('box', { size: 1.4 }), { name: 'Beast' });
  // (a box's skeleton: crude, but a rig; placed with its base at the origin)
  const pos = Float32Array.from(startMesh('box', { size: 1.4 }).pos, (v, k) => (k % 3 === 1 ? v + 0.7 : v));
  const E = await S.save(normalizeEntry({ ...E0, rig: fitQuadruped(pos, { forward: '+z' }) }));
  const box = doc.createElement('div');
  doc.body.append(box);
  T.setActive('objects');
  const downloads = [];
  const P = mountObjectsPanel(box, { toolbar: T.tools('objects'), store: S, objectId: still.id, download: (name, data) => downloads.push([name, data]) });
  await P.ready;
  T.tools('objects').querySelector('[data-section="io"]').click();
  assert.equal(P.el.props.querySelector('[data-id="objExportRigged"]'), null, 'a still object: no rigged export');
  await P.select(E.id);
  P.section('io');
  assert.ok(P.el.props.querySelector('[data-id="objExportRigged"]'), 'a rigged one: offered');
  const r = await P.exportRigged();
  assert.ok(r, 'exported');
  assert.equal(downloads.at(-1)[0], 'Beast.glb');
  const { json } = readGlb(downloads.at(-1)[1]);
  assert.equal(json.skins.length, 1);
  assert.ok(json.animations.length >= 10, `its moves (${json.animations.length})`);
  assert.equal(json.scenes[0].extras.fireSim.name, 'Beast');
  for (const e of libraryEntries()) unregisterEntry(e.id);
  T.el.remove();
  box.remove();
});
