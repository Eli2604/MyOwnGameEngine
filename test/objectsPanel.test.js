import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { TopBar } from '../src/editor/topBar.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { unregisterEntry, libraryEntries } from '../src/models/modelLibrary.js';
import { mountObjectsPanel, openNewObject, OBJECT_SECTIONS } from '../src/objects/panel.js';
import { saveDesign, startMesh } from '../src/objects/library.js';
import { meshVolume } from '../src/objects/design.js';
import { openOverlay, setOverlaySection, closeOverlays } from '../src/ui/overlay.js';
import { rigBoxes, overlaps } from '../src/rig/layout.js';

const doc = installFakeDom();

test('the 📦 Objects module: after Groups in the bar; its sections; the lifecycle (its panels and overlays hidden in the other modules, back on return); edits autosaved; booleans, export, place', async () => {
  const T = new TopBar();
  doc.body.append(T.el);
  assert.equal(T.mods.objects.name.textContent, '📦 Objects:');
  assert.deepEqual(T.top.querySelectorAll('.module').map((m) => m.dataset.module), ['scene', 'rig', 'groups', 'objects', 'story']);
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Block' });
  const box = doc.createElement('div');
  doc.body.append(box);
  T.setActive('objects');
  const downloads = [];
  let placed = null;
  const P = mountObjectsPanel(box, { toolbar: T.tools('objects'), store: S, objectId: E.id, download: (name, data) => downloads.push([name, data.length]), place: (q) => (placed = q) });
  await P.ready;
  T.own('objects', P.el.list, P.el.props);
  assert.deepEqual(T.tools('objects').querySelectorAll('[data-section]').map((b) => b.textContent), ['Shape', 'Edit', 'Sculpt', 'Materials', 'Textures & UV', 'Physics', 'Import/Export', 'Place']);
  assert.deepEqual(OBJECT_SECTIONS.map((s) => s[0]), ['shape', 'edit', 'sculpt', 'materials', 'uv', 'physics', 'io', 'place']);
  assert.equal(P.doc().entry.name, 'Block');
  assert.ok(P.doc().mesh, 'its mesh read');
  assert.equal(P.el.list.querySelectorAll('[data-region]').length, 1, 'its regions in the left dock');
  // the section's panel only, in the right dock
  T.tools('objects').querySelector('[data-section="sculpt"]').click();
  assert.equal(P.active(), 'sculpt');
  assert.equal(P.el.props.querySelectorAll('.panel').length, 1);
  assert.ok(P.el.props.querySelector('[data-id="objBrush-crease"]'), 'the body’s brushes');
  P.el.props.querySelector('[data-id="objBrush-inflate"]').click();
  assert.equal(P.brush.kind, 'inflate');
  // sculpt layers: started, a second one, kept on its entry when saved
  P.el.props.querySelector('[data-id="objLayersOn"]').click();
  assert.ok(P.doc().sculpt.layers, 'layers on');
  P.el.props.querySelector('[data-id="objLayerAdd"]').click();
  assert.equal(P.el.props.querySelectorAll('[data-layer]').length, 3, 'two layers and the base');
  await P.flush();
  assert.deepEqual((await S.get(E.id)).design.layers.layers.map((l) => l.name), ['Layer 1', 'Layer 2']);
  P.el.props.querySelector('[data-id="objLayersBake"]').click();
  assert.equal(P.doc().sculpt.layers, null, 'folded into the base');
  // an overlay of the Objects' and its panels: hidden in the others, back on return
  setOverlaySection('objects', 'sculpt');
  const ov = openOverlay({ title: 'Something of the Objects’', dock: 'left' });
  const visible = () => doc.body.querySelectorAll('.ov-back').filter((b) => !b.hidden);
  for (const k of ['rig', 'groups', 'story', 'scene']) {
    T.setActive(k);
    assert.equal(T.rows.objects.hidden, true, `${k}: not the Objects' sections`);
    assert.equal(P.el.list.hidden, true, `${k}: not its outliner`);
    assert.equal(P.el.props.hidden, true);
    assert.equal(visible().length, 0, `${k}: none of its overlays`);
  }
  T.setActive('objects');
  assert.equal(T.rows.objects.hidden, false);
  assert.equal(P.el.list.hidden, false, 'back as it was');
  assert.equal(visible()[0], ov.back);
  closeOverlays();
  // Shape: a boolean, applied (and undone)
  T.tools('objects').querySelector('[data-section="shape"]').click();
  const v0 = meshVolume(P.doc().mesh);
  P.el.props.querySelector('[data-id="objBoolApply"]').click();
  assert.ok(meshVolume(P.doc().mesh) < v0 - 0.01, 'a sphere cut from its corner');
  P.undo();
  assert.ok(Math.abs(meshVolume(P.doc().mesh) - v0) < 1e-6, 'undone');
  P.el.props.querySelector('[data-id="objStart-cylinder"]').click();
  assert.ok(Math.abs(meshVolume(P.doc().mesh) - 0.78) < 0.02, 'started again from a cylinder');
  // its sharp edges: the crease angle kept with it
  const cr = P.el.props.querySelector('[data-id="objCrease"]');
  cr.value = '20';
  cr.dispatch('input');
  assert.equal(P.crease(), 20);
  await P.flush();
  assert.equal((await S.get(E.id)).design.crease, 20);
  const saved = await S.get(E.id);
  assert.ok(Math.abs(saved.shape.size[0] - 1) < 0.01 && saved.rev > E.rev, 'autosaved, its shape made again');
  // Materials: a region added, made of steel
  T.tools('objects').querySelector('[data-section="materials"]').click();
  assert.equal(P.brush.kind, 'paint');
  P.el.props.querySelector('[data-id="objRegAdd"]').click();
  const sel = P.el.props.querySelector('[data-id="objRegMat-1"]');
  sel.value = 'steel';
  sel.dispatch('change');
  P.el.props.querySelector('[data-id="objFill"]').click();
  await P.flush();
  assert.deepEqual((await S.get(E.id)).parts.map((p) => p.material), ['steel'], 'filled with the new region: its material');
  // Physics: collision and weight
  T.tools('objects').querySelector('[data-section="physics"]').click();
  const kg = P.el.props.querySelector('[data-id="objKg"]');
  kg.value = '12';
  kg.dispatch('change');
  await P.flush();
  assert.equal((await S.get(E.id)).kg, 12);
  // Export
  T.tools('objects').querySelector('[data-section="io"]').click();
  for (const id of ['objExportGlb', 'objExportObj', 'objExportStl']) P.el.props.querySelector(`[data-id="${id}"]`).click();
  assert.deepEqual(downloads.map((d) => d[0]), ['Block.glb', 'Block.obj', 'Block.mtl', 'Block.stl']);
  assert.ok(downloads.every((d) => d[1] > 20), `each written (${downloads.map((d) => d[1])})`);
  // Place
  T.tools('objects').querySelector('[data-section="place"]').click();
  P.el.props.querySelector('[data-id="objPlace"]').click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(placed?.id, E.id);
  for (const e of libraryEntries()) unregisterEntry(e.id);
  T.el.remove();
  box.remove();
});

test('+ New object…: its name and what it starts from', () => {
  let made = null;
  const ov = openNewObject({ onCreate: (q) => (made = q) });
  const q = (id) => ov.panel.querySelector(`[data-id="${id}"]`);
  q('noName').value = 'Rock';
  q('noName').dispatch('input');
  q('noFrom').value = 'voxels';
  q('noFrom').dispatch('change');
  q('noCreate').click();
  assert.deepEqual(made, { name: 'Rock', from: 'voxels' });
  closeOverlays();
});

test('the layout rule in the Objects: at 1280×720 and 1920×1080, in every section, no two panels overlap', () => {
  for (const [w, h] of [[1280, 720], [1920, 1080]])
    for (const [section] of OBJECT_SECTIONS)
      for (const fold of [false, true]) {
        // (no strip of its own: the docks and the view)
        const B = rigBoxes(w, h, { section: 'agent', fold });
        const list = Object.entries(B).filter(([k, b]) => b && k !== 'view');
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert.ok(!overlaps(list[i][1], list[j][1]), `${w}×${h} ${section}: ${list[i][0]} over ${list[j][0]}`);
        assert.ok(B.view.w >= 300, 'the object has room');
        assert.equal(B.strip, null);
      }
});
