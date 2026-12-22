import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { TopBar, MODULES, SCENE_MODES, moduleOf, selectionText } from '../src/editor/topBar.js';

installFakeDom();
const text = (n) => n.textContent.replace(/\s+/g, ' ').trim();

test("the editor's top bar, top row: the brand, then the modules Scene, Rig, Groups, Objects and Story, each with its selection and its picker", () => {
  const bar = new TopBar();
  assert.equal(bar.el.id, 'modebar');
  const [top, tools] = bar.el.children;
  assert.ok(top.classList.contains('top') && tools.classList.contains('tools'), 'two levels');
  assert.equal(top.querySelector('.brand').textContent, 'World editor');
  const mods = top.querySelectorAll('.module');
  assert.deepEqual(mods.map((m) => m.dataset.module), ['scene', 'rig', 'groups', 'objects', 'vehicles', 'story']);
  assert.deepEqual(MODULES.map((m) => m.key), ['scene', 'rig', 'groups', 'objects', 'vehicles', 'story']);
  for (const m of mods) {
    assert.ok(m.querySelector('.mname'), 'its name');
    assert.ok(m.querySelector('.msel').textContent.endsWith('▾'), 'its selection with a drop-down');
  }
  assert.equal(text(mods[0].querySelector('.mname')), '🌍 Scene:');
  assert.equal(text(mods[1].querySelector('.mname')), '🦴 Rig:');
  assert.equal(text(mods[2].querySelector('.mname')), '👥 Groups:');
  assert.equal(text(mods[3].querySelector('.mname')), '📦 Objects:');
  assert.equal(text(mods[4].querySelector('.mname')), '🚗 Vehicles:');
  assert.equal(text(mods[5].querySelector('.mname')), '📖 Story:');
  // no mode buttons in the top row: they are the Scene's tools
  assert.equal(top.querySelectorAll('[data-mode]').length, 0);
});

test('the second row: the active module’s tools; the Scene’s are ▶ Play, ✎ Edit world and ⛰ Terrain (Patrols and Movie join them)', () => {
  const bar = new TopBar();
  const rows = bar.toolsEl.querySelectorAll('.toolrow');
  assert.deepEqual(rows.map((r) => r.dataset.tools), ['scene', 'rig', 'groups', 'objects', 'vehicles', 'story']);
  assert.deepEqual(rows.map((r) => r.hidden), [false, true, true, true, true, true], 'the Scene active at first');
  assert.deepEqual(bar.tools('scene').querySelectorAll('[data-mode]').map((b) => b.dataset.mode), ['play', 'edit', 'terrain']);
  assert.deepEqual(bar.tools('scene').querySelectorAll('[data-mode]').map((b) => b.textContent), SCENE_MODES.map((m) => m[1]));
  assert.deepEqual(SCENE_MODES.map((m) => m[1]), ['▶ Play', '✎ Edit world', '⛰ Terrain']);
  // a panel's toggle (editor/patrolPanel.js, cinemaPanel.js) goes with them
  const b = document.createElement('button');
  b.textContent = '◇ Patrols';
  bar.tools('scene').append(b);
  assert.equal(bar.tools('scene').children.at(-1), b);
  // the Rig active: its tools shown, the Scene's hidden; its name lit
  bar.setMode('rig');
  assert.deepEqual(rows.map((r) => r.hidden), [true, false, true, true, true, true]);
  assert.ok(bar.mods.rig.box.classList.contains('on'));
  assert.ok(!bar.mods.scene.box.classList.contains('on'));
  bar.setMode('groups');
  assert.deepEqual(rows.map((r) => r.hidden), [true, true, false, true, true, true]);
  bar.setMode('objects');
  assert.deepEqual(rows.map((r) => r.hidden), [true, true, true, false, true, true]);
  bar.setMode('vehicles');
  assert.deepEqual(rows.map((r) => r.hidden), [true, true, true, true, false, true]);
  bar.setMode('story');
  assert.deepEqual(rows.map((r) => r.hidden), [true, true, true, true, true, false]);
  // a mode of the world: the Scene, its button lit
  bar.setMode('edit');
  assert.deepEqual(rows.map((r) => r.hidden), [false, true, true, true, true, true]);
  assert.deepEqual(bar.tools('scene').querySelectorAll('[data-mode]').map((b) => b.classList.contains('on')), [false, true, false]);
  assert.equal(bar.el.dataset.active, 'scene');
});

test('the modes belong to their module: play, edit, terrain and the camp to the Scene', () => {
  assert.deepEqual(['play', 'edit', 'terrain', 'camp', 'rig', 'groups', 'objects', 'vehicles', 'story'].map(moduleOf), ['scene', 'scene', 'scene', 'scene', 'rig', 'groups', 'objects', 'vehicles', 'story']);
});

test('the selection labels: set, shown (shortened), read back; clicks go to the module, the picker and the mode', () => {
  const calls = [];
  const bar = new TopBar({ onModule: (k) => calls.push(['module', k]), onPick: (k, at) => calls.push(['pick', k, at.dataset.pick]), onMode: (m) => calls.push(['mode', m]) });
  bar.setSelection('scene', 'Squad on a range');
  bar.setSelection('rig', 'Dragon');
  bar.setSelection('story', 'The castle gate');
  assert.equal(text(bar.mods.scene.pick), 'Squad on a range ▾');
  assert.equal(text(bar.mods.rig.pick), 'Dragon ▾');
  assert.equal(text(bar.mods.story.pick), 'The castle gate ▾');
  assert.equal(bar.selection('rig'), 'Dragon');
  bar.setSelection('rig', 'Jet');
  assert.equal(text(bar.mods.rig.pick), 'Jet ▾', 'updated');
  assert.ok(bar.mods.rig.pick.title.startsWith('Jet · '), 'said in full in its tooltip');
  const long = 'A very long scene name that would not fit in the bar';
  bar.setSelection('scene', long);
  assert.ok(text(bar.mods.scene.pick).length < long.length);
  assert.equal(selectionText(long).length, 28);
  assert.equal(selectionText(''), '—');
  bar.mods.story.name.click();
  bar.mods.rig.pick.click();
  bar.tools('scene').querySelector('[data-mode="terrain"]').click();
  assert.deepEqual(calls, [['module', 'story'], ['pick', 'rig', 'rig'], ['mode', 'terrain']]);
});
