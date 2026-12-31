// WP-CABLEUX (round 342, FEAT-394, the user's browser check): the 🔌 Cable tool links objects by
// clicking them. The sub navigation keeps only the button; the tool's settings are in Properties
// (a "Cable tool" folder) while it is on; a click on an object makes an attach node hooked to it, a
// click on the ground or terrain a point node; Enter or a double click finishes; the finished cable
// is selected with the new cable's settings in its own parameters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import RULES from '../src/files/rules/cableTool.json' with { type: 'json' };
import { CableTool, PICK_KINDS, HOOK_TYPES, pickKindFor, isDoubleClick, newCableOptions, isGroundTarget } from '../src/editor/cableTool.js';
import { cableLinks } from '../src/editor/cablePanel.js';
import { CABLE_NODE_KINDS } from '../src/objects/cableSources.js';
import { normalizeCableNode } from '../src/models/cable.js';
import { toSceneFile, sceneFileText, readSceneFile } from '../src/files/sceneFile.js';
import * as CORE from '../src/objects/cablePick.js';

installFakeDom();

/** A fake editor: two crates, a terrain and the ground; voxel i is owned by object i (3: nobody). */
function setup() {
  const h = 0.25;
  const crate = { type: 'crate', params: { name: 'Crate A', width: 1, height: 1, depth: 1 }, x: 2, z: 2, y: 0, rotation: 0 };
  const pole = { type: 'crate', params: { name: 'Pole B', width: 1, height: 1, depth: 1 }, x: 6, z: 2, y: 0, rotation: 0 };
  const terrain = { type: 'terrain', params: { name: 'Ground' }, x: 0, z: 0, y: 0, rotation: 0 };
  const scene = { name: 'Link', world: { size: [16, 10, 12], h }, objects: [crate, pole, terrain] };
  const world = { h, owner: [0, 1, 2, -1], mat: [1, 1, 1, 1], coords: (i) => [i * 4, 2, 8], center: (x, y, z) => [x * h, y * h, z * h] };
  let nextHit = null;
  const listeners = {};
  const canvas = { style: {}, addEventListener: (t, f) => (listeners[t] = f) };
  const view = { root: new THREE.Group(), renderer: { domElement: canvas }, pick: () => nextHit };
  const sceneTools = document.createElement('div');
  const ed = {
    ctx: { view, scene, sim: { world } },
    mode: 'edit',
    sceneTools,
    palette: { hidden: false },
    hints: [],
    snapshots: 0,
    redraws: 0,
    rebuilt: 0,
    sel: 5,
    setHint(t) { this.hints.push(t); },
    entries: () => scene.objects.map((node, i) => ({ node, parent: -1, end: i + 1 })),
    snapshot() { this.snapshots++; },
    selectNode(n) { this.selected = n; },
    rebuild() { this.rebuilt++; },
    redrawProps() { this.redraws++; },
    select(i) { this.sel = i; this.redrawProps(); },
    setMode: async (m) => (ed.mode = m),
  };
  const tool = new CableTool(ed);
  // a pick on voxel v at a world point
  const aim = (v, point) => (nextHit = point ? { point, voxel: v, normal: [0, 1, 0] } : null);
  let t = 0;
  const click = (v, point, { dt = 1000, x = 100 + t / 10, y = 100 } = {}) => {
    aim(v, point);
    t += dt;
    return tool.click({ clientX: x, clientY: y, timeStamp: t });
  };
  return { ed, tool, scene, crate, pole, terrain, aim, click, listeners };
}

/** A fake lil-gui: folders and controllers recorded. */
function fakeGui() {
  const all = [];
  const make = (title) => {
    const f = { name: title, folders: [], ctrls: [] };
    f.addFolder = (t) => {
      const c = make(t);
      f.folders.push(c);
      return c;
    };
    f.add = (obj, prop, ...args) => {
      const c = {
        obj, prop, args, label: prop, hidden: false, shown: obj[prop],
        name(n) { this.label = n; return this; },
        onChange(fn) { this.change = fn; return this; },
        onFinishChange(fn) { this.finishChange = fn; return this; },
        disable() { this.disabled = true; return this; },
        updateDisplay() { this.shown = obj[prop]; return this; },
        show(on = true) { this.hidden = !on; return this; },
      };
      f.ctrls.push(c);
      all.push(c);
      return c;
    };
    f.title = (t) => (f.heading = t);
    return f;
  };
  const gui = make('Properties');
  gui.all = all;
  return gui;
}

test('the sub navigation keeps only the 🔌 Cable button: no node kind, hook or load fields in the bar', () => {
  const { ed, tool } = setup();
  assert.equal(tool.bar.children.length, 1, 'the bar holds one element');
  assert.equal(tool.bar.children[0], tool.btn);
  assert.ok(tool.btn.textContent.includes('🔌 Cable'));
  for (const cls of ['.cableKind', '.cableHook', '.cableLoad']) assert.equal(ed.sceneTools.querySelector(cls), null, `${cls} is not in the sub navigation`);
  assert.equal(ed.sceneTools.querySelectorAll('select').length, 0);
  assert.equal(ed.sceneTools.querySelectorAll('input').length, 0);
  assert.equal(tool.kindSel, undefined);
  assert.equal(tool.hookSel, undefined);
  assert.equal(tool.loadInp, undefined);
});

test('the button is lit while the tool is on; starting clears the selection and redraws Properties', async () => {
  const { ed, tool } = setup();
  await tool.start();
  assert.ok(tool.active);
  assert.ok(tool.btn.classList.contains('on'));
  assert.equal(ed.sel, -1, 'nothing selected: the gizmo out of the way');
  assert.ok(ed.redraws >= 1);
  assert.equal(ed.palette.hidden, true);
  const before = ed.redraws;
  tool.cancel();
  assert.ok(!tool.active);
  assert.ok(!tool.btn.classList.contains('on'));
  assert.ok(ed.redraws > before, 'Properties go back to the selection when the tool stops');
});

test('auto node kind: attach on an object, point on the ground, terrain or nothing', () => {
  assert.deepEqual(PICK_KINDS, ['auto', ...CABLE_NODE_KINDS]);
  assert.equal(RULES.defaults.nodeKind, 'auto');
  const crate = { type: 'crate' };
  assert.equal(pickKindFor('auto', crate), 'attach');
  assert.equal(pickKindFor('auto', { type: 'terrain' }), 'point');
  assert.equal(pickKindFor('auto', null), 'point');
  assert.ok(isGroundTarget(null) && isGroundTarget({ type: 'terrain' }) && !isGroundTarget(crate));
  // the other kinds stay as options
  for (const k of CABLE_NODE_KINDS) assert.equal(pickKindFor(k, crate), k);
});

test('click object A, then object B, Enter: one cable between them, hooked to both, selected, one undo step', async () => {
  const { ed, tool, scene, crate, pole, click } = setup();
  await tool.start();
  assert.equal(click(0, [2.4, 0.5, 2.0]), true);
  assert.equal(click(1, [5.6, 0.5, 2.0]), true);
  assert.equal(tool.nodes.length, 2);
  assert.deepEqual(tool.nodes.map((n) => n.attach?.object), [0, 1], 'attach nodes on A and B');
  assert.deepEqual(tool.nodes.map((n) => n.hook?.type), ['object', 'object']);
  assert.deepEqual(tool.nodes[0].point, [2.4, 0.5, 2.0], 'at the point that was clicked');
  tool.key({ code: 'Enter' });
  const cable = scene.objects.find((o) => o.type === 'cable');
  assert.ok(cable, 'a cable scene object');
  assert.equal(cable.cable.strands[0].path.length, 2);
  assert.equal(ed.selected, cable, 'the finished cable is selected');
  assert.equal(ed.snapshots, 1, 'one undo step');
  assert.equal(ed.rebuilt, 1);
  assert.ok(!tool.active, 'the tool is off after finishing');
  assert.deepEqual(cableLinks(scene, cable), [crate.params.name, pole.params.name], 'Properties show what it links');
});

test('a click on the ground or terrain makes a point node anchored there', async () => {
  const { tool, click } = setup();
  await tool.start();
  click(3, [1, 0, 1]);
  click(2, [4, 0, 4]);
  assert.deepEqual(tool.nodes.map((n) => n.attach), [undefined, undefined]);
  assert.deepEqual(tool.nodes.map((n) => n.hook?.type), ['anchor', 'anchor']);
  assert.deepEqual(tool.nodes[1].point, [4, 0, 4]);
  // nothing picked (the sky): no node, the click still taken by the tool
  assert.equal(click(-1, null), true);
  assert.equal(tool.nodes.length, 2);
});

test('a double click finishes the cable without a second node at the same place', async () => {
  const { ed, tool, scene, click } = setup();
  await tool.start();
  click(0, [2.4, 0.5, 2.0], { x: 50, y: 50 });
  click(1, [5.6, 0.5, 2.0], { x: 300, y: 80 });
  // the second click of the double click: inside the rules' time and distance
  click(1, [5.6, 0.5, 2.0], { dt: RULES.doubleClick.ms - 50, x: 300 + RULES.doubleClick.px - 2, y: 80 });
  const cable = scene.objects.find((o) => o.type === 'cable');
  assert.ok(cable, 'finished by the double click');
  assert.equal(cable.cable.strands[0].path.length, 2);
  assert.equal(ed.selected, cable);
});

test('a double click with fewer than two nodes adds nothing and does not finish', async () => {
  const { tool, scene, click } = setup();
  await tool.start();
  click(0, [2.4, 0.5, 2.0], { x: 50, y: 50 });
  click(0, [2.4, 0.5, 2.0], { dt: 100, x: 51, y: 50 });
  assert.equal(tool.nodes.length, 1);
  assert.ok(tool.active);
  assert.equal(scene.objects.filter((o) => o.type === 'cable').length, 0);
});

test('isDoubleClick: within the rules\' milliseconds and pixels only', () => {
  const { ms, px } = RULES.doubleClick;
  const a = { t: 1000, x: 10, y: 10 };
  assert.equal(isDoubleClick(a, { t: 1000 + ms, x: 10, y: 10 }), true);
  assert.equal(isDoubleClick(a, { t: 1000 + ms + 1, x: 10, y: 10 }), false);
  assert.equal(isDoubleClick(a, { t: 1001, x: 10 + px + 1, y: 10 }), false);
  assert.equal(isDoubleClick(null, a), false);
});

test('Backspace removes the last node, Esc cancels with no cable', async () => {
  const { tool, scene, click } = setup();
  await tool.start();
  click(0, [2.4, 0.5, 2.0]);
  click(1, [5.6, 0.5, 2.0]);
  tool.key({ code: 'Backspace' });
  assert.equal(tool.nodes.length, 1);
  tool.key({ code: 'Escape' });
  assert.ok(!tool.active);
  assert.equal(tool.nodes.length, 0);
  assert.equal(scene.objects.filter((o) => o.type === 'cable').length, 0);
  // Enter with one node: no cable either
  await tool.start();
  click(0, [2.4, 0.5, 2.0]);
  tool.key({ code: 'Enter' });
  assert.equal(scene.objects.filter((o) => o.type === 'cable').length, 0);
});

test('the Properties "Cable tool" folder: node kind, hook, load only for a load hook, the new cable\'s settings', async () => {
  const { tool } = setup();
  await tool.start();
  const gui = fakeGui();
  tool.folder(gui);
  const titles = gui.folders.map((f) => f.name);
  assert.ok(titles.includes('Cable tool'));
  assert.ok(titles.includes('New cable'));
  const props = (f) => gui.folders.find((q) => q.name === f).ctrls.map((c) => c.prop);
  // (WP-CABLES4: toPart, an attach node on the part clicked)
  assert.deepEqual(props('Cable tool'), ['path', 'nodeKind', 'hookType', 'hookLoad', 'followCurve', 'edgeMode', 'allEdges', 'toPart']);
  assert.deepEqual(props('New cable'), ['kind', 'profile', 'material', 'diameter', 'slack']);
  const kindCtrl = gui.all.find((c) => c.prop === 'nodeKind');
  assert.deepEqual(kindCtrl.args[0], PICK_KINDS);
  assert.deepEqual(gui.all.find((c) => c.prop === 'hookType').args[0], HOOK_TYPES);
  const load = gui.all.find((c) => c.prop === 'hookLoad');
  assert.equal(load.hidden, true, 'the load is hidden for a non-load hook');
  tool.setHookType('load');
  assert.equal(load.hidden, false, 'shown for a load hook');
  // a change in Properties goes through the tool's API
  kindCtrl.change('surface');
  assert.equal(tool.nodeKind, 'surface');
  // the actions: finish, remove the last node, cancel
  assert.equal(gui.ctrls.length, 3);
});

test('the tool API (setNodeKind, setHookType, setHookLoad) still works and drives the clicks', async () => {
  const { tool, click } = setup();
  await tool.start();
  tool.setNodeKind('bogus');
  assert.equal(tool.nodeKind, 'auto', 'an unknown kind is ignored');
  tool.setNodeKind('point');
  click(0, [2.4, 0.5, 2.0]);
  assert.equal(tool.nodes[0].attach, undefined, 'point on an object when point is asked for');
  tool.setHookType('load');
  tool.setHookLoad(42);
  click(3, [1, 0, 1]);
  assert.equal(tool.nodes[1].hook.type, 'load');
  assert.equal(tool.nodes[1].hook.load, 42);
  tool.setHookLoad(-3);
  assert.equal(tool.hookLoad, RULES.defaults.hookLoad);
  tool.setNodeKind('auto');
  tool.setHookType('auto');
  click(1, [5.6, 0.5, 2.0]);
  assert.equal(tool.nodes[2].attach.object, 1);
});

test('the new cable gets its profile, material, kind, diameter and slack from the tool, and keeps them in the scene file', async () => {
  const { tool, scene, click } = setup();
  await tool.start();
  Object.assign(tool.style, { kind: 'wire', profile: 'flat', material: 'steel', diameter: 0.02, slack: 0.5 });
  click(0, [2.4, 0.5, 2.0]);
  click(1, [5.6, 0.5, 2.0]);
  const cable = tool.finish();
  assert.equal(cable.params.kind, 'wire');
  assert.equal(cable.params.profile, 'flat');
  assert.equal(cable.params.material, 'steel');
  assert.equal(cable.params.diameter, 0.02);
  assert.equal(cable.params.slack, 0.5);
  const read = readSceneFile(sceneFileText(toSceneFile(scene, {})));
  const saved = read.scene.objects.find((o) => o.type === 'cable');
  assert.deepEqual(saved, normalizeCableNode(cable), 'saved and read as the same cable');
  assert.equal(saved.cable.strands[0].path[0].attach.object, 0);
  assert.equal(saved.cable.strands[0].path[1].attach.object, 1);
});

test('newCableOptions: unknown values left out, numbers clamped to the rules\' ranges', () => {
  const o = newCableOptions({ kind: 'nope', profile: 'square', material: 'gold', diameter: 5, slack: -1 });
  assert.equal(o.kind, undefined);
  assert.equal(o.profile, undefined);
  assert.equal(o.material, undefined);
  assert.equal(o.diameter, RULES.ranges.diameter[1]);
  assert.equal(o.slack, RULES.ranges.slack[0]);
  assert.equal(newCableOptions({ diameter: 'x' }).diameter, RULES.defaults.diameter);
});

test('hover: the object under the cursor boxed, the ground not; the next segment previewed from the last node', async () => {
  const { tool, aim, click } = setup();
  await tool.start();
  aim(0, [2.4, 0.5, 2.0]);
  let H = tool.hoverAt({ clientX: 10, clientY: 10 });
  assert.equal(H.kind, 'attach');
  assert.equal(H.index, 0);
  assert.equal(tool.hoverBox.visible, true, 'the object is boxed');
  assert.equal(tool.hoverGroup.children.length, 1, 'only the node marker before the first node');
  aim(2, [4, 0, 4]);
  H = tool.hoverAt({ clientX: 20, clientY: 10 });
  assert.equal(H.kind, 'point');
  assert.equal(tool.hoverBox.visible, false, 'terrain is not boxed');
  click(0, [2.4, 0.5, 2.0]);
  aim(1, [5.6, 0.5, 2.0]);
  tool.hoverAt({ clientX: 30, clientY: 10 });
  assert.equal(tool.hoverGroup.children.length, 2, 'the marker and the preview segment');
  const line = tool.hoverGroup.children.find((c) => c.isLine);
  assert.equal(line.material.color.getHex(), new THREE.Color(RULES.hover.previewColour).getHex());
  tool.cancel();
  assert.equal(tool.hoverGroup.children.length, 0);
  assert.equal(tool.hoverBox.visible, false);
});

test('the picking is the shared core\'s (objects/cablePick.js, WP-OBJCABLE): the scene tool re-exports it and keeps its path in a CablePicker', () => {
  assert.equal(pickKindFor, CORE.pickKindFor);
  assert.equal(isDoubleClick, CORE.isDoubleClick);
  assert.equal(isGroundTarget, CORE.isGroundTarget);
  assert.equal(CORE.PICK_RULES, RULES, 'the same rules file');
  const P = new CORE.CablePicker();
  assert.equal(P.doubleClick({ timeStamp: 0, clientX: 0, clientY: 0 }), false);
  assert.equal(P.doubleClick({ timeStamp: RULES.doubleClick.ms - 1, clientX: 1, clientY: 0 }), true, 'a second click soon and near');
  assert.equal(P.lastClick, null, 'its stamp cleared');
  assert.ok(P.add({ point: [0, 0, 0] }) && !P.add({ point: [0, 0, 0] }) && P.add({ point: [3, 4, 0] }), 'a node on the last is not added');
  assert.equal(P.summary(), '2 nodes, 5.00 m');
  assert.ok(P.canFinish);
  assert.deepEqual(['Escape', 'Enter', 'NumpadEnter', 'Backspace', 'Delete', 'KeyA'].map((code) => CORE.pickKeyAction({ code })), ['cancel', 'finish', 'finish', 'removeLast', 'removeLast', null]);
});

test('the tool\'s UI numbers are in src/files/rules/cableTool.json', () => {
  assert.equal(RULES.format, 'fireSim.cableTool');
  assert.ok(RULES.doubleClick.ms > 0 && RULES.doubleClick.px > 0);
  assert.match(RULES.hover.objectColour, /^#[0-9a-f]{6}$/i);
  assert.match(RULES.hover.previewColour, /^#[0-9a-f]{6}$/i);
  for (const k of CABLE_NODE_KINDS) assert.match(RULES.nodes.colours[k], /^#[0-9a-f]{6}$/i);
  for (const k of ['hookLoad', 'diameter', 'slack']) assert.equal(RULES.ranges[k].length, 3);
});
