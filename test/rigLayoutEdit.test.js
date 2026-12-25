// PLAN3 HH (`rigTuning`, FEAT-206 R3): the layout edited by hand (the Rig workbench's Layout section: add, move,
// undo, save, reload) and by the assistant (getRigLayout, editRigLayout: on the train's rig and on a building's
// library object), and the operations under both (rig/rigLayoutEdit.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { rigFile, rigOf, keptRigFile } from '../src/rig/rigFiles.js';
import { layoutParts, layoutPoints, readParts } from '../src/rig/rigLayout.js';
import { addPart, updatePart, removePart, setRepeat, setItem, moveItem, placeAlong, spotOf, layoutSummary, layoutBounds, rigLayoutMethods, rigLayoutPlans } from '../src/rig/rigLayoutEdit.js';
import { toolNamed, pickToolGroups, TOOL_GROUPS } from '../src/editor/assistantTools.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const findAttr = (n, k, v) => (n.getAttribute?.(k) === v ? n : [...(n.children ?? [])].reduce((a, c) => a ?? findAttr(c, k, v), null));
const HOUSE = { spaces: { kitchen: { type: 'room', min: [0, 0, 0], max: [4, 3, 4] }, hall: { type: 'room', min: [4, 0, 0], max: [10, 3, 4] } } };

test('the operations: each gives a new layout (the one given kept), and says why when it cannot', () => {
  const L0 = { parts: [] };
  const L1 = addPart(L0, { object: 'buildings/parts/window', at: [1, 1, 0] });
  assert.equal(L0.parts.length, 0);
  assert.equal(L1.parts[0].id, 'window');
  const L2 = addPart(L1, { object: 'buildings/parts/window' });
  assert.equal(L2.parts[1].id, 'window-2', 'a free id');
  assert.throws(() => addPart(L1, { at: [0, 0, 0] }), /library object/);
  const L3 = setRepeat(L2, 'window', { axis: 'x', count: '$bays', spacing: 2 });
  assert.equal(layoutParts(L3, { bays: 4 }).filter((p) => p.id === 'window').length, 4);
  assert.throws(() => setRepeat(L3, 'window', { axis: 'w', count: 2 }), /axis/);
  assert.equal(setRepeat(L3, 'window', null).parts[0].repeat, undefined, 'its repeat taken off');
  assert.deepEqual(updatePart(L3, 'window', { mirror: ['z', 'q'], when: '!shop' }).parts[0].mirror, ['z']);
  assert.equal(removePart(L3, 'window-2').parts.length, 1);
  assert.throws(() => removePart(L3, 'nope'), /No part “nope”/);
  const L4 = setItem(L3, 'point', 'hearth', { type: 'heater', at: [2, 0, 2], power: 4000 });
  assert.equal(L4.points.hearth.power, 4000);
  assert.throws(() => setItem(L3, 'point', 'x', { at: [0, 0, 0] }), /type/);
  assert.throws(() => setItem(L3, 'point', 'x', { type: 'seat', at: [0, 0, 0], frame: 'nope' }), /no frame/);
  assert.deepEqual(moveItem(L4, 'point:hearth', { by: [1, 0, 0] }).points.hearth.at, [3, 0, 2]);
  assert.deepEqual(moveItem(L4, 'window', { at: [5, 1, 0], rot: [0, 90, 0] }).parts[0].rot, [0, 90, 0]);
  assert.throws(() => moveItem(L4, 'nothing', { at: [0, 0, 0] }), /Nothing called/);
  assert.equal(setItem(L4, 'point', 'hearth', null).points.hearth, undefined);
});

test('words for places: a room’s floor middle, a side’s middle (bow, port, south …); a row along a side, on storeys', () => {
  assert.deepEqual(spotOf(HOUSE, 'kitchen'), [2, 0, 2]);
  assert.deepEqual(layoutBounds(HOUSE), { min: [0, 0, 0], max: [10, 3, 4] });
  assert.deepEqual(spotOf(HOUSE, 'south'), [5, 0, 4]);
  assert.deepEqual(spotOf(HOUSE, 'the bow'), [10, 0, 2]);
  assert.deepEqual(spotOf(HOUSE, 'port'), [5, 0, 0]);
  assert.equal(spotOf(HOUSE, 'attic'), null);
  const L = placeAlong(HOUSE, { object: 'buildings/parts/window', side: 'south', spacing: 2, storeys: 2, storeyHeight: 3 });
  const W = layoutParts(L).filter((p) => p.object === 'buildings/parts/window');
  assert.equal(W.length, 5 * 2, 'every 2 m along 10 m, 1 m in from the ends, on both storeys');
  assert.deepEqual([...new Set(W.map((w) => w.position[2]))], [4], 'on the south wall');
  assert.deepEqual([...new Set(W.map((w) => w.position[1]))].sort(), [1, 4]);
  assert.deepEqual(W.filter((w) => w.position[1] === 1).map((w) => w.position[0]), [1, 3, 5, 7, 9]);
  const N = layoutParts(placeAlong(HOUSE, { object: 'w', side: 'north', spacing: 3 })).filter((p) => p.object === 'w');
  assert.ok(N.every((w) => w.position[2] === 0 && Math.abs(Math.abs(w.rotation[1]) - Math.PI) < 1e-9 || Math.abs(w.matrix[0] + 1) < 1e-9), 'faces out to the north');
  assert.throws(() => placeAlong(HOUSE, { object: 'w', side: 'up' }), /side/);
  const S = layoutSummary(L);
  assert.equal(S.parts[0].copies, 10);
  assert.deepEqual(S.spaces, ['kitchen (room)', 'hall (room)']);
});

test('the assistant’s tools: in their own group, small; read and edit the train’s layout and a building’s', async () => {
  assert.deepEqual(TOOL_GROUPS.layout.tools, ['getRigLayout', 'editRigLayout']);
  assert.equal(toolNamed('editRigLayout').kind, 'edit');
  for (const q of ['put a window every 2 m along the south wall on both storeys', 'add a seat at the bow', 'mark an ignite point in the kitchen']) assert.ok(pickToolGroups(q).includes('layout'), q);
  const T = { lib: {}, o: { storage: memStorage() } };
  const get = (a) => rigLayoutMethods.getRigLayout.call(T, a);
  // (no target: the workbench's item, else the layouts there are)
  const none = await get({});
  assert.ok(none.targets.includes('train#emu'));
  globalThis.__rigWorkbenchPanel = { id: 'vehicles/rail/train-car' };
  assert.equal((await get()).target, 'train#emu');
  delete globalThis.__rigWorkbenchPanel;
  const edit = (a) => rigLayoutPlans.editRigLayout(a, T);
  // the train
  const g = await get({ target: 'train#emu' });
  assert.equal(g.target, 'train#emu');
  assert.deepEqual(g.parts.map((p) => p.id), ['body', 'cabFront', 'cabBack', 'pantograph', 'doorLeaf']);
  assert.equal(g.parts.find((p) => p.id === 'doorLeaf').copies, 8);
  let r = await edit({ target: 'train#emu', op: 'addPoint', type: 'seat', near: 'bow', by: [-1, 0.45, 0], id: 'driver' });
  assert.match(r.summary, /seat “driver”/);
  assert.deepEqual(T.lib['train#emu'].layout.points.driver.at.map((v) => +v.toFixed(2)), [9, 0.45, 0], 'a metre in from its head (its bounds)');
  r = await edit({ target: 'train#emu', op: 'setRepeat', id: 'doorLeaf', repeat: { axis: 'x', at: [-5.2, 0, 5.2] } });
  assert.equal(layoutParts(T.lib['train#emu'].layout, {}).filter((p) => p.id === 'doorLeaf').length, 12);
  r = await edit({ target: 'train#emu', op: 'movePart', id: 'pantograph', by: [1, 0, 0] });
  assert.deepEqual(readParts(T.lib['train#emu'].layout.parts).find((p) => p.id === 'pantograph').at, [1, 0, 0]);
  await edit({ target: 'train#emu', op: 'removePart', id: 'pantograph' });
  assert.equal((await get({ target: 'train#emu' })).parts.length, 4, 'read back from its edits');
  await edit({ target: 'train#emu', op: 'removePoint', id: 'driver' });
  await assert.rejects(edit({ target: 'train#emu', op: 'addPoint', type: 'seat', near: 'attic' }), /No place “attic”/);
  assert.equal(rigOf('train', 'emu').layout.points, undefined, 'its rig file as it was: the edits are kept apart');
  // a building's library object (its entry's layout: the cottage's has its origin, fire and drawing points since HI): rooms, a row of windows, a seat, an ignite point
  const B = 'buildings/cottage';
  assert.deepEqual((await get({ target: B })).parts, []);
  const before = (await get({ target: B })).points;
  await edit({ target: B, op: 'setItem', kind: 'space', id: 'kitchen', data: HOUSE.spaces.kitchen });
  await edit({ target: B, op: 'setItem', kind: 'space', id: 'hall', data: HOUSE.spaces.hall });
  r = await edit({ target: B, op: 'placeAlong', part: { object: 'buildings/parts/window', into: 'Walls' }, side: 'south', spacing: 2, storeys: 2 });
  assert.match(r.summary, /every 2 m along the south side on 2 storeys/);
  await edit({ target: B, op: 'addPoint', type: 'ignite', near: 'kitchen', id: 'stove', data: { power: 3000 } });
  await edit({ target: B, op: 'addPart', part: { object: 'buildings/parts/door', into: 'Walls' }, near: 'south', id: 'frontDoor' });
  const L = T.lib[`object:${B}`].layout;
  assert.equal(layoutParts(L).filter((p) => p.into === 'Walls').length, 11);
  assert.deepEqual(layoutPoints(L, 'ignite').find((p) => p.name === 'stove').position, [2, 0, 2]);
  assert.equal(L.points.stove.power, 3000);
  const S = await get({ target: B });
  assert.deepEqual(S.points, { ...before, ignite: [...(before.ignite ?? []), 'stove@2,0,2'] });
  assert.deepEqual(S.problems, []);
  await assert.rejects(edit({ target: B, op: 'fly' }), /op:/);
});

test('the workbench’s Layout: the train’s layout shown on the stage, a part added and moved, undone, saved into its file, read again', async () => {
  installFakeDom();
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  const storage = memStorage();
  const shown = [];
  // (its kind as the stage gives it, rig/stage.js kindOfItem: a machine ('parts'). Without it the panel takes a person,
  // and since FEAT-273 a person has no Layout: docs/engine/editor/rig.md, the Rig workbench's layouts per kind)
  const kindOf = () => 'parts';
  const P = mountRigWorkbenchPanel({ storage, itemId: 'vehicles/rail/train-car', kindOf, onLayout: (L, ctx) => shown.push([L, ctx]) });
  P.show('layout');
  assert.equal(P.fileOf().file, 'train');
  assert.ok(findAttr(P.panel, 'data-id', 'wbLayout'));
  assert.ok(findAttr(P.panel, 'data-part', 'doorLeaf'), 'its parts listed');
  assert.equal(shown.at(-1)[0].parts.length, 5, 'drawn on the stage');
  P.layoutContext = { cabFront: true };
  P.addLayoutPart({ object: 'vehicles/rail/train-pantograph', id: 'pan2', at: [3, 0, 0] });
  assert.equal(P.layout().parts.length, 6);
  P.moveLayout('part:pan2', { at: [4, 0, 0], rot: [0, 90, 0] });
  assert.deepEqual(P.layout().parts.at(-1).at, [4, 0, 0]);
  assert.equal(shown.at(-1)[0].parts.at(-1).at[0], 4, 'the stage drew it again');
  P.setLayoutRepeat('pan2', { axis: 'x', count: 2, spacing: 5 });
  P.setLayoutItem('point', 'guard', { type: 'seat', at: [-9, 0.8, 0], pose: 'sit' });
  assert.ok(findAttr(P.panel, 'data-point', 'guard'));
  // (picked: by the gizmo or its ◎, its row marked)
  P.pickLayout('point:guard');
  assert.equal(findAttr(P.panel, 'data-ref', 'point:guard').getAttribute('data-picked'), '1');
  assert.equal(findAttr(P.panel, 'data-ref', 'part:body').getAttribute('data-picked'), null);
  // (its common fields: type, at, rot, frame)
  P.setLayoutItem('frame', 'cab', { at: [9, 0, 0] });
  P.setLayoutItem('point', 'guard', { type: 'station', at: [-0.5, 0.8, 0], rot: [0, 180, 0], frame: 'cab', pose: 'sit' });
  assert.deepEqual(layoutPoints(P.layout(), null, {}).find((q) => q.name === 'guard').position.map((v) => +v.toFixed(3)), [8.5, 0.8, 0]);
  P.undoLayout();
  P.undoLayout();
  P.undoLayout();
  assert.equal(P.layout().points?.guard, undefined, 'one step back: the seat');
  P.undoLayout();
  assert.equal(P.layout().parts.at(-1).repeat, undefined, 'and its repeat');
  P.redoLayout();
  assert.equal(P.layout().parts.at(-1).repeat.count, 2);
  assert.equal(P.removeLayoutPart('nope'), null, 'refused with its reason');
  assert.match(P.status, /No part “nope”/);
  const file = await P.saveToFile({ download: false });
  assert.deepEqual(file.rigs.emu.layout.parts.at(-1).at, [4, 0, 0], 'saved into its rig file');
  assert.equal(keptRigFile('train', storage).rigs.emu.layout.parts.length, 6, 'kept in this browser');
  // read again: a new workbench on the same storage
  const Q = mountRigWorkbenchPanel({ storage, itemId: 'vehicles/rail/train-car', kindOf });
  Q.show('layout');
  assert.equal(Q.layout().parts.at(-1).id, 'pan2');
  assert.equal(Q.layout().parts.at(-1).repeat.count, 2);
  // the gizmo's move and delete come through the same calls
  Q.moveLayout('part:pan2', { by: [1, 0, 0] });
  assert.deepEqual(Q.layout().parts.at(-1).at, [5, 0, 0]);
  Q.removeLayoutRef('part:pan2');
  assert.equal(Q.layout().parts.length, 5);
  P.openSection('tuning');
  assert.equal(shown.at(-1)[0], null, 'off the stage in another section');
  assert.equal(rigFile('train').rigs.emu.layout.parts.length, 5, 'the built-in file (no storage) as shipped');
});

test('the gizmos: the train’s frames, points and parts drawn as their copies; one picked, moved by the gizmo into its frame, deleted', async () => {
  const THREE = await import('three');
  const { layoutGizmos } = await import('../src/rig/layoutGizmos.js');
  const dom = { addEventListener() {}, removeEventListener() {}, style: {}, ownerDocument: { addEventListener() {}, removeEventListener() {} }, getRootNode() { return this.ownerDocument; }, setPointerCapture() {}, releasePointerCapture() {}, clientWidth: 100, clientHeight: 100, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const moves = [], gone = [];
  const L = { ...rigOf('train', 'emu').layout, frames: { roof: { at: [0, 3.9, 0] } }, points: { look: { type: 'lookout', frame: 'roof', at: [2, 0, 0] } } };
  const G = layoutGizmos({ scene, camera, dom, onMove: (r, m) => moves.push([r, m]), onDelete: (r) => gone.push(r) });
  G.show(L, { cabFront: true, cabBack: false, pantograph: true });
  const picks = G.picks();
  for (const r of ['frame:roof', 'point:look', 'part:body', 'part:cabFront', 'part:pantograph', 'part:doorLeaf']) assert.ok(picks.includes(r), r);
  assert.ok(!picks.includes('part:cabBack'), 'under its condition');
  assert.equal(G.group.children.filter((c) => c.userData.layoutRef === 'part:doorLeaf').length, 8, 'each copy drawn');
  assert.equal(G.select('point:look'), 'point:look');
  // (the gizmo moved it a metre along x: the place written back in its frame)
  const proxy = G.proxy;
  proxy.position.set(3, 3.9 + 0.5, 0);
  proxy.updateMatrixWorld(true);
  // (the end of a drag)
  G.commitDrag();
  assert.deepEqual(moves.at(-1), ['point:look', { at: [3, 0.5, 0], rot: [0, 0, 0] }], 'in its frame (the roof’s)');
  G.select('part:cabFront');
  proxy.position.set(1, 0, 0);
  proxy.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  proxy.updateMatrixWorld(true);
  G.commitDrag();
  assert.deepEqual(moves.at(-1), ['part:cabFront', { at: [1, 0, 0], rot: [0, 90, 0] }]);
  G.select('point:look');
  G.deleteSelected();
  assert.deepEqual(gone, ['point:look']);
  G.hide();
  assert.equal(G.group.visible, false);
  assert.deepEqual(G.picks(), []);
});
