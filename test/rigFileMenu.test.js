// FEAT-314, FEAT-381: the Rig's navigation: the rig file's Load, Save, Export and Import in the sub navigation's
// 📁 Import/Export (as 📦 Objects keeps its; FEAT-314 had them in the 🦴 Rig ▾ picker's File section), recording under Clips › ＋ New clip, the footprints plain to find.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { mountRigWorkbenchPanel } from '../src/rig/rigWorkbenchPanel.js';
import { rigFileActions } from '../src/rig/rigFileMenu.js';
import { rigFile, rigFileText, keptRigFile } from '../src/rig/rigFiles.js';
import { mocapWhyNot } from '../src/rig/rigWorkbench.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m };
};
function mount(itemId, kind) {
  installFakeDom();
  const dock = document.createElement('div');
  document.body.append(dock);
  const rec = [];
  const P = mountRigWorkbenchPanel({
    dock, storage: memStorage(), itemId, kindOf: () => kind,
    mocap: { why: () => mocapWhyNot(kind), record: async (spec) => (rec.push(spec), { id: 'capWalk', length: 2, msg: 'Made from 50 of 50 frames' }) },
  });
  P.setItem(itemId, kind);
  const byAttr = (k, v) => P.panel.querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
  return { P, byAttr, rec };
}

test('FEAT-314 / 381: the rig file in the sub navigation’s Import/Export: load, save, export, import (and back to the built-in)', async () => {
  const { P, byAttr } = mount('dragon', 'dragon');
  const R = rigFileActions(P, { pick: async () => null });
  assert.equal(R.title, 'File · Rig file');
  assert.equal(R.file, 'dragon.rig.json');
  assert.deepEqual(R.items.map((a) => a.id), ['load', 'save', 'export', 'import']);
  // (FEAT-381: not in the Animations: the sub navigation's 📁 Import/Export opens its section, the file named, its buttons)
  P.openSection('animations');
  assert.equal(byAttr('data-id', 'wbRigFile'), null, 'not in the Animations');
  assert.ok(!/Load from the file|Save the rig file/.test(P.panel.textContent));
  const io = P.subnav.querySelectorAll('button').find((b) => b.getAttribute('data-subnav') === 'io');
  assert.ok(io && /Import\/Export/.test(io.textContent), 'its button in the sub navigation');
  io.click();
  assert.equal(P.section, 'io');
  const row = byAttr('data-id', 'wbRigFile');
  assert.ok(row && /dragon\.rig\.json/.test(row.textContent));
  assert.deepEqual(P.panel.querySelectorAll('button').filter((b) => b.getAttribute('data-io')).map((b) => b.getAttribute('data-io')), ['load', 'save', 'export', 'import']);
  // load
  R.items.find((a) => a.id === 'load').run();
  assert.match(P.status, /Loaded dragon\.rig\.json/);
  // import: a file of its own, its rig changed (an animation added): kept in this browser, loaded into the item
  const file = rigFile('dragon');
  const id = Object.keys(file.rigs)[0];
  file.rigs[id] = { ...file.rigs[id], animations: [...(file.rigs[id].animations ?? []), { id: 'bow', name: 'Bow', target: 'object', clip: 'bow', length: 1 }] };
  const R2 = rigFileActions(P, { pick: async () => ({ name: 'my-dragon.rig.json', text: rigFileText(file) }) });
  await R2.items.find((a) => a.id === 'import').run();
  assert.match(P.status, /Imported my-dragon\.rig\.json/);
  assert.ok(P.curRig().animations.some((a) => a.name === 'Bow'), 'its rig in the item');
  assert.ok(keptRigFile('dragon', P.storage), 'kept in this browser');
  assert.ok(rigFileActions(P).items.some((a) => a.id === 'revert'), '↺ the built-in offered');
  P.revertRigFile();
  assert.equal(keptRigFile('dragon', P.storage), null);
  // a file that is not a rig file: said why, nothing changed
  const before = P.curRig().animations.length;
  assert.equal(P.importRigFile('{"kind":"other"}', 'x.json'), null);
  assert.match(P.status, /x\.json: Not a rig file/);
  assert.equal(P.curRig().animations.length, before);
  // save: kept, not downloaded (export downloads)
  const saved = await R.items.find((a) => a.id === 'save').run();
  assert.ok(saved?.rigs);
});

test('FEAT-381: the rig file left the editor’s 🦴 Rig ▾ picker: the workbench’s Import/Export builds it from rigFileActions', () => {
  const ed = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ed, /rigFileActions\(P\)/);
  assert.doesNotMatch(ed, /'data-kind': 'rigFile'/);
  const wb = fs.readFileSync(new URL('../src/rig/rigWorkbenchPanel.js', import.meta.url), 'utf8');
  assert.match(wb, /rigFileActions\(this/);
});

test('FEAT-314: Clips › ＋ New clip: blank, a copy of a clip, or recorded from motion capture (no row of its own)', async () => {
  const { P, byAttr, rec } = mount('human', 'human');
  P.openSection('animations');
  assert.ok(byAttr('data-id', 'wbNewClip'), '＋ New clip');
  assert.ok(!byAttr('data-id', 'wbMocapGo'), 'recording is not a row of its own');
  P.openNewClip(true, { from: 'blank', name: 'Lift' });
  assert.ok(byAttr('data-id', 'wbNewClipForm'));
  await P.createClip();
  assert.ok(P.curRig().animations.some((a) => a.name === 'Lift'));
  const lift = P.curRig().animations.find((a) => a.name === 'Lift');
  P.openNewClip(true, { from: 'clip', source: lift.id, name: 'Lift again' });
  await P.createClip();
  assert.ok(P.curRig().animations.some((a) => a.name === 'Lift again'));
  P.openNewClip(true, { from: 'record', name: 'Walk (captured)', file: { name: 'walk.mp4' } });
  assert.ok(byAttr('data-id', 'wbMocapGo'), '⏺ Record in the form');
  await P.createClip();
  assert.equal(rec[0].name, 'Walk (captured)');
  assert.ok(P.curRig().animations.some((a) => a.clip === 'capWalk'));
  assert.equal(P.newClipOpen, false, 'closed once made');
});

test('FEAT-314: 👣 Footprints live under View (not the left pane): the ground traces switched on there (View › Ground), why not where not', () => {
  const { P, byAttr } = mount('human', 'human');
  P.openSection('animations');
  assert.equal(byAttr('data-id', 'wbFootprints'), null, 'not in the Animations (View is its home)');
  assert.equal(!!P.curItem().view.ground, false);
  P.toggleView('ground');
  assert.equal(P.curItem().view.ground, true, 'View › Ground on');
  P.openSection('view');
  assert.match(P.panel.textContent, /Ground traces \(footprints\)/);
  const stage = fs.readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(stage, /key: 'footprints'/, 'the top bar’s View › Show has it too');
});
