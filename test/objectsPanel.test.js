import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { TopBar } from '../src/editor/topBar.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { unregisterEntry, libraryEntries } from '../src/objects/modelLibrary.js';
import { mountObjectsPanel, openNewObject, OBJECT_SECTIONS } from '../src/objects/panel.js';
import { saveDesign, startMesh } from '../src/objects/library.js';
import { meshVolume } from '../src/objects/design.js';
import { openOverlay, setOverlaySection, closeOverlays } from '../src/ui/overlay.js';
import { rigBoxes, overlaps } from '../src/rig/layout.js';

const doc = installFakeDom();

test('the 📦 Objects module: after Groups in the bar; its sections; the lifecycle (its panels and overlays hidden in the other modules, back on return); edits autosaved; export, place', async () => {
  const T = new TopBar();
  doc.body.append(T.el);
  assert.equal(T.mods.objects.name.textContent, '📦 Objects:');
  assert.deepEqual(T.top.querySelectorAll('.module').map((m) => m.dataset.module), ['scene', 'rig', 'groups', 'objects', 'vehicles', 'story']); // (🚗 Vehicles: the HUD editor, 2026-12-22)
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
  assert.deepEqual(T.tools('objects').querySelectorAll('[data-section]').map((b) => b.textContent), ['Model', 'Materials', 'Hair', 'Head', 'Textures & UV', 'Physics', 'LOD', 'Import/Export', 'Place']);
  assert.deepEqual(OBJECT_SECTIONS.map((s) => s[0]), ['shape', 'edit', 'sculpt', 'modifiers', 'materials', 'groom', 'head', 'uv', 'physics', 'lod', 'io', 'place']);
  assert.equal(P.doc().entry.name, 'Block');
  assert.ok(P.doc().mesh, 'its mesh read');
  assert.equal(P.el.list.querySelectorAll('[data-region]').length, 1, 'its regions in the left dock');
  // the section's panel only, in the right dock
  // (Model: its steps, start & combine, edit, sculpt, in a row over the step shown)
  T.tools('objects').querySelector('[data-section="model"]').click();
  assert.equal(P.active(), 'shape');
  P.el.props.querySelector('[data-id="objStep-sculpt"]').click();
  assert.equal(P.active(), 'sculpt');
  assert.ok(T.tools('objects').querySelector('[data-section="model"]').classList.contains('on'), 'Model is the tab of its steps');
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
  // its sharp edges: the crease angle kept with it
  P.setCrease(20);
  assert.equal(P.crease(), 20);
  await P.flush();
  assert.equal((await S.get(E.id)).design.crease, 20);
  const saved = await S.get(E.id);
  assert.ok(Math.abs(saved.shape.size[0] - 1) < 0.01 && saved.rev > E.rev, 'autosaved, its shape made again');
  // Materials: the region made of steel
  T.tools('objects').querySelector('[data-section="materials"]').click();
  P.el.props.querySelector('[data-id="objPaint"]').click();
  assert.equal(P.brush.kind, 'paint');
  const sel = P.el.props.querySelector('[data-id="objRegMat-0"]');
  sel.value = 'steel';
  sel.dispatch('change');
  P.el.props.querySelector('[data-id="objFill"]').click();
  await P.flush();
  assert.deepEqual((await S.get(E.id)).parts.map((p) => p.material), ['steel'], 'filled with its material');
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
  // Import: a compact dialog of its own, not the properties view (FEAT-256)
  assert.equal(P.el.props.querySelector('[data-id="objImport"]'), null, 'not in the properties view');
  assert.ok(P.el.props.querySelector('[data-id="objIoImport"]'));
  const dlg = P.openImport();
  assert.ok(dlg.panel.className.includes('compact'));
  for (const id of ['objImport', 'objCloud', 'objPhoto']) assert.ok(dlg.panel.querySelector(`[data-id="${id}"]`), id);
  assert.equal(P.openImport(), dlg, 'one at a time');
  dlg.close();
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
  assert.ok(ov.panel.className.includes('compact'), 'a small dialog (FEAT-256)');
  const q = (id) => ov.panel.querySelector(`[data-id="${id}"]`);
  q('noName').value = 'Rock';
  q('noName').dispatch('input');
  q('noCreate').click();
  assert.deepEqual(made, { name: 'Rock', from: 'sphere' });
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

test('Physics › its parts (FEAT-165): faces picked in Edit made a part, given a role and its forces, kept with the object', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Palm' });
  const box = doc.createElement('div');
  doc.body.append(box);
  const P = mountObjectsPanel(box, { store: S, objectId: E.id });
  await P.ready;
  P.section('physics');
  const q = (id) => P.el.props.querySelector(`[data-id="${id}"]`);
  q('objKind').value = 'plant';
  q('objKind').dispatch('change');
  await new Promise((r) => setTimeout(r, 0));
  await P.flush();
  assert.equal((await S.get(E.id)).kind, 'plant');
  // its region picked in the outliner: given the role leaves, then hit vital
  P.el.list.querySelector('[data-region="0"]').click();
  q('objPartRole-0').value = 'leaves';
  q('objPartRole-0').dispatch('change');
  assert.equal(P.doc().mesh.regions[0].phys.role, 'leaves');
  assert.equal(P.doc().mesh.regions[0].phys.wind, 'flutter');
  assert.equal(P.doc().mesh.regions[0].phys.hit, 'weak');
  q('objPartHit-0').value = 'vital';
  q('objPartHit-0').dispatch('change');
  assert.equal(P.doc().mesh.regions[0].phys.hit, 'vital');
  P.undo();
  assert.equal(P.doc().mesh.regions[0].phys.hit, 'weak', 'one step of the undo');
  await P.flush();
  const saved = await S.get(E.id);
  assert.equal(saved.parts[0].phys.role, 'leaves', 'kept with the object');
  assert.equal(saved.kind, 'plant');
});

test('Undo takes back an object’s settings too (its wind, its kind), in order with its mesh’s edits; Ctrl+Z not lost to a drop-down', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Palm' });
  const box = doc.createElement('div');
  doc.body.append(box);
  const P = mountObjectsPanel(box, { store: S, objectId: E.id });
  await P.ready;
  P.section('physics');
  const q = (id) => P.el.props.querySelector(`[data-id="${id}"]`);
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    await P.flush();
  };
  q('objWind').value = 'height';
  q('objWind').dispatch('change');
  await settle();
  assert.equal((await S.get(E.id)).wind?.leaves, 'height');
  P.undo();
  await settle();
  assert.equal((await S.get(E.id)).wind, undefined, 'undone: still again');
  P.redo();
  await settle();
  assert.equal((await S.get(E.id)).wind?.leaves, 'height', 'redone');
});
