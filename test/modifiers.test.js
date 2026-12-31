import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { saveDesign, startMesh, loadDesign, BASE_FILE, DESIGN_FILE } from '../src/objects/library.js';
import { primitive, meshBounds, edgeStats, meshVolume } from '../src/objects/design.js';
import { MODIFIERS, MODIFIER_KINDS, normalizeModifier, normalizeStack, editStack, evaluateStack, applyModifier, StackCache, meshKey, stackActive, describeModifier, mirrorMod, subdivideMod, solidifyMod, weldMod, displaceMod, smoothMod, arrayMod } from '../src/objects/modifiers.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import { stackFraming, framedWithin, stackEditSays } from '../src/objects/modifierPanel.js';
import { unregisterEntry, libraryEntries } from '../src/objects/modelLibrary.js';

const doc = installFakeDom();
const box = () => primitive('box', { size: 1, detail: 0.25 });
const closed = (m) => edgeStats(m).closed;

test('modifiers: normalized from anything, the stack edited by actions', () => {
  const m = normalizeModifier({ kind: 'array', count: 999, axis: 'q', gap: '0.2' });
  assert.equal(m.count, MODIFIERS.array.params.count.max);
  assert.equal(m.axis, 'x');
  assert.equal(m.gap, 0.2);
  assert.equal(m.on, true);
  assert.ok(m.id.startsWith('array-'));
  assert.equal(normalizeModifier({ kind: 'nope' }), null);
  assert.equal(normalizeModifier({ kind: 'boolean', object: 'obj-1' }).tool, 'object', 'a boolean given an object uses it as its tool');
  assert.deepEqual(normalizeStack([{ kind: 'weld' }, { kind: 'x' }, null]).map((x) => x.kind), ['weld']);
  const twin = normalizeStack([{ kind: 'weld', id: 'a' }, { kind: 'smooth', id: 'a' }]);
  assert.notEqual(twin[0].id, twin[1].id, 'ids made unique');

  let S = editStack([], { action: 'add', modifier: { kind: 'mirror' } });
  S = editStack(S, { action: 'add', modifier: { kind: 'subdivide', levels: 2 } });
  S = editStack(S, { action: 'add', modifier: { kind: 'bevel' }, at: 0 });
  assert.deepEqual(S.map((x) => x.kind), ['bevel', 'mirror', 'subdivide']);
  S = editStack(S, { action: 'move', index: 0, by: 1 });
  assert.deepEqual(S.map((x) => x.kind), ['mirror', 'bevel', 'subdivide']);
  S = editStack(S, { action: 'move', id: S[2].id, to: 0 });
  assert.deepEqual(S.map((x) => x.kind), ['subdivide', 'mirror', 'bevel']);
  S = editStack(S, { action: 'set', index: 0, modifier: { levels: 3, kind: 'weld' } });
  assert.equal(S[0].levels, 3);
  assert.equal(S[0].kind, 'subdivide', 'its kind is not changed by set');
  S = editStack(S, { action: 'toggle', index: 1 });
  assert.equal(S[1].on, false);
  assert.match(describeModifier(S[1]), /off/);
  S = editStack(S, { action: 'remove', index: 2 });
  assert.equal(S.length, 2);
  assert.throws(() => editStack(S, { action: 'remove', index: 7 }), /No modifier 7/);
  assert.throws(() => editStack(S, { action: 'add', modifier: { kind: 'spin' } }), /No modifier kind/);
  assert.equal(stackActive(S), true);
  assert.equal(stackActive([{ kind: 'weld', on: false }]), false);
  assert.deepEqual(editStack(S, { action: 'clear' }), []);
});

test('modifiers: each kind leaves a closed box closed, and does what it says', async () => {
  const B = box();
  const V = meshVolume(B);
  for (const kind of MODIFIER_KINDS) {
    if (kind === 'remesh') continue; // (below, coarse)
    const mod = normalizeModifier({ kind, ...(kind === 'boolean' ? { at: [0.5, 0.5, 0.5] } : {}) });
    const { mesh, steps } = await evaluateStack(B, [mod]);
    assert.equal(steps[0].error, undefined, `${kind}: ${steps[0].error}`);
    assert.ok(closed(mesh), `${kind} keeps it closed`);
    assert.equal(mesh.reg.length, mesh.idx.length / 3, `${kind}: a region a face`);
  }
  // array: three in a row along x, gap 0.05
  const A = arrayMod(B, { count: 3, axis: 'x', gap: 0.05 });
  assert.ok(Math.abs(meshBounds(A).size[0] - 3.1) < 1e-5);
  assert.ok(Math.abs(meshVolume(A) - 3 * V) < 1e-4);
  // mirror: an off-centre box mirrored (cut at 0: its far half only; the two halves joined at the plane)
  const off = primitive('box', { size: 1, detail: 0.25 });
  for (let i = 0; i < off.pos.length; i += 3) off.pos[i] += 0.3;
  const M = mirrorMod(off, { axis: 'x', bisect: true, weld: 0.001 });
  assert.ok(closed(M), 'mirrored halves are one closed surface');
  assert.ok(Math.abs(meshBounds(M).size[0] - 1.6) < 1e-5);
  assert.ok(Math.abs(meshVolume(M) - 1.6) < 1e-3);
  // subdivide: four faces for one; Loop shrinks a box towards a ball, flat does not
  const sm = subdivideMod(B, { levels: 1, smooth: true }), fl = subdivideMod(B, { levels: 1, smooth: false });
  assert.equal(sm.idx.length, B.idx.length * 4);
  assert.ok(meshVolume(sm) < V - 0.01);
  assert.ok(Math.abs(meshVolume(fl) - V) < 1e-5);
  // solidify: a plane made a closed slab its thickness
  const P = primitive('plane', { size: 1, detail: 0.25 });
  const So = solidifyMod(P, { thickness: 0.1, offset: -1 });
  assert.ok(closed(So));
  assert.ok(Math.abs(meshVolume(So) - 0.1) < 1e-4, 'its volume: the plane × its thickness');
  assert.ok(Math.abs(meshBounds(So).max[1]) < 1e-6, 'offset −1: the copy below, the surface where it was');
  // weld: a box's faces pulled apart (a vertex per corner per face) are one again
  const soup = { ...B, pos: new Float32Array(B.idx.length * 3), idx: Uint32Array.from({ length: B.idx.length }, (_, i) => i), uv: null, col: null };
  for (let i = 0; i < B.idx.length; i++) soup.pos.set(B.pos.subarray(B.idx[i] * 3, B.idx[i] * 3 + 3), i * 3);
  const Wd = weldMod(soup, { distance: 0.001 });
  assert.ok(Wd.pos.length < soup.pos.length / 3);
  assert.ok(closed(Wd));
  // displace: moved along its normals by the noise (its seed changes it); smooth: pulled in
  const S1 = subdivideMod(B, { levels: 2, smooth: false });
  const d1 = displaceMod(S1, { map: 'noise', strength: 0.05, scale: 0.2, seed: 1, along: 'normal' });
  const d2 = displaceMod(S1, { map: 'noise', strength: 0.05, scale: 0.2, seed: 2, along: 'normal' });
  assert.notEqual(meshKey(d1), meshKey(d2));
  assert.ok(closed(d1), 'twins moved together: no cracks');
  assert.throws(() => displaceMod({ ...S1, uv: null }, { map: 'texture' }), /no uv/);
  assert.ok(meshVolume(smoothMod(S1, { iterations: 3, factor: 0.5 })) < meshVolume(S1));
});

test('modifiers: a coarse voxel remesh is closed; a step that would make too many faces is passed over', async () => {
  const R = await evaluateStack(box(), [normalizeModifier({ kind: 'remesh', voxel: 0.1 })]);
  assert.equal(R.steps[0].error, undefined);
  assert.ok(closed(R.mesh));
  const big = await evaluateStack(box(), [normalizeModifier({ kind: 'subdivide', levels: 4 }), normalizeModifier({ kind: 'smooth' })], { maxFaces: 5000 });
  assert.match(big.steps[0].error, /would make/);
  assert.equal(big.steps[1].error, undefined, 'the next one goes on from what was before it');
  const bad = await evaluateStack(box(), [normalizeModifier({ kind: 'boolean', tool: 'object', object: 'missing' })]);
  assert.match(bad.steps[0].error, /not loaded/);
  assert.equal(bad.mesh.idx.length, box().idx.length, 'a failed step leaves the mesh as it was');
});

test('modifiers: off ones skipped, steps cached by the base and the modifiers before', async () => {
  const B = box();
  const cache = new StackCache();
  const S = normalizeStack([{ kind: 'subdivide', levels: 2 }, { kind: 'displace', strength: 0.03 }, { kind: 'weld', on: false }]);
  const a = await evaluateStack(B, S, { cache });
  assert.deepEqual(a.steps.map((s) => !!s.cached), [false, false, false]);
  assert.equal(a.steps[2].off, true);
  const b = await evaluateStack(B, S, { cache });
  assert.deepEqual(b.steps.slice(0, 2).map((s) => s.cached), [true, true]);
  assert.equal(b.mesh, a.mesh);
  const c = await evaluateStack(B, editStack(S, { action: 'set', index: 1, modifier: { strength: 0.05 } }), { cache });
  assert.deepEqual(c.steps.slice(0, 2).map((s) => !!s.cached), [true, false], 'only what changed is made again');
  const moved = box();
  moved.pos[0] += 0.01;
  const d = await evaluateStack(moved, S, { cache });
  assert.equal(d.steps[0].cached, undefined, 'another base: made again');
  assert.equal((await evaluateStack(B, [])).mesh, B, 'no stack: the base itself');
});

test('modifiers: applied into the base, the rest of the stack kept', async () => {
  const B = box();
  const S = normalizeStack([{ kind: 'array', count: 2 }, { kind: 'subdivide', levels: 1, smooth: false }]);
  const R = await applyModifier(B, S, 0);
  assert.equal(R.mesh.idx.length, B.idx.length * 2);
  assert.deepEqual(R.stack.map((m) => m.kind), ['subdivide']);
  const full = await evaluateStack(B, S);
  const after = await evaluateStack(R.mesh, R.stack);
  assert.equal(meshKey(after.mesh), meshKey(full.mesh), 'the same result as before it was applied');
});

test('modifiers: saved with the object (the result as its .glb, the base beside it), read back to edit', async () => {
  const S = new ModelStore();
  const base = startMesh('box');
  const modifiers = normalizeStack([{ kind: 'array', count: 2, gap: 0.5 }]);
  const out = (await evaluateStack(base, modifiers)).mesh;
  const E = await saveDesign(S, out, { name: 'Twin', design: { from: 'box', modifiers }, base });
  assert.deepEqual(E.files.map((f) => f.name).slice(0, 2), [DESIGN_FILE, BASE_FILE], 'the result first: what the world reads');
  assert.deepEqual(E.design.modifiers.map((m) => m.kind), ['array']);
  const world = await loadDesign(S, E.id);
  const edit = await loadDesign(S, E.id, { base: true });
  assert.ok(Math.abs(meshBounds(world.mesh).size[0] - 2.5) < 1e-4, 'the world: the result');
  assert.ok(Math.abs(meshBounds(edit.mesh).size[0] - 1) < 1e-4, 'the editor: the base');
  assert.equal(edit.mesh.regions[0].name, world.mesh.regions[0].name);
  // saved again without a base (a split, a piece promoted): the stack is baked in, not applied twice
  const again = await saveDesign(S, world.mesh, { entry: E });
  assert.equal(again.design.modifiers, undefined);
  assert.equal(again.files.some((f) => f.name === BASE_FILE), false);
  assert.ok(Math.abs(meshBounds((await loadDesign(S, E.id, { base: true })).mesh).size[0] - 2.5) < 1e-4);
  for (const e of libraryEntries()) unregisterEntry(e.id);
});

test('the Objects panel Modifiers step: add, edit, reorder, toggle, apply; shown on the stage, saved', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Crate' });
  const root = doc.createElement('div');
  doc.body.append(root);
  const meshes = [];
  const P = mountObjectsPanel(root, { store: S, objectId: E.id, onMesh: (D, what) => meshes.push(what) });
  await P.ready;
  P.section('modifiers');
  assert.equal(P.active(), 'modifiers');
  const props = P.el.props;
  const q = (id) => props.querySelector(`[data-id="${id}"]`);
  q('objModKind').value = 'array';
  q('objModAdd').click();
  assert.deepEqual(P.modifiers.stack().map((m) => m.kind), ['array']);
  assert.ok(q('objMod-0-count'), 'its values are fields');
  q('objMod-0-count').value = '2';
  q('objMod-0-count').dispatch('change');
  assert.equal(P.modifiers.stack()[0].count, 2);
  await P.modifiers.run();
  const base = P.doc().mesh;
  const shown = P.modifierView();
  assert.ok(shown && shown.mesh !== base, 'the stage shows the result here');
  assert.equal(shown.mesh.idx.length, base.idx.length * 2);
  assert.ok(meshes.includes('modifiers'), 'the stage was told');
  P.section('sculpt');
  assert.equal(P.modifierView(), null, 'Sculpt shows the mesh under the stack');
  P.section('modifiers');
  q('objModKind').value = 'subdivide';
  q('objModAdd').click();
  q('objMod-1-up').click();
  assert.deepEqual(P.modifiers.stack().map((m) => m.kind), ['subdivide', 'array']);
  q('objMod-0-on').checked = false;
  q('objMod-0-on').dispatch('change');
  assert.equal(P.modifiers.stack()[0].on, false);
  await P.flush();
  const saved = await S.get(E.id);
  assert.deepEqual(saved.design.modifiers.map((m) => m.kind), ['subdivide', 'array']);
  assert.ok(saved.files.some((f) => f.name === BASE_FILE));
  assert.ok(Math.abs(meshBounds((await loadDesign(S, E.id)).mesh).size[0] - meshBounds(base).size[0] * 2 - 0.05) < 1e-3, 'saved for the world: the result');
  // opened again: the base to edit, the stack with it
  await P.select(E.id);
  assert.equal(P.doc().mesh.idx.length, base.idx.length);
  assert.equal(P.modifiers.stack().length, 2);
  // applied: into the mesh, out of the stack
  P.section('modifiers');
  await P.modifiers.apply(1);
  assert.equal(P.doc().mesh.idx.length, base.idx.length * 2);
  assert.equal(P.modifiers.stack().length, 0);
  await P.flush();
  for (const e of libraryEntries()) unregisterEntry(e.id);
});

test('the assistant: editMesh op modifier adds to the stack, applies one into the mesh; getObject lists it', async () => {
  const { objectPlans } = await import('../src/editor/assistantObjects.js');
  const B = box();
  const T = { obj: { mesh: B, entry: { design: {} }, name: 'Crate' } };
  let r = await objectPlans.editMesh({ op: 'modifier', modifier: { kind: 'array', count: 2 } }, T);
  assert.match(r.summary, /Array \(2 along x\)/);
  assert.equal(T.obj.mesh.idx.length, B.idx.length, 'the mesh itself unchanged');
  assert.deepEqual(T.obj.modifiers.map((m) => m.kind), ['array']);
  await objectPlans.editMesh({ op: 'modifier', action: 'add', modifier: { kind: 'weld' } }, T);
  await objectPlans.editMesh({ op: 'modifier', action: 'move', index: 1, modifier: { to: 0 } }, T);
  assert.deepEqual(T.obj.entry.design.modifiers.map((m) => m.kind), ['weld', 'array']);
  r = await objectPlans.editMesh({ op: 'modifier', action: 'apply', index: 1 }, T);
  assert.equal(T.obj.mesh.idx.length, B.idx.length * 2, 'applied: in the mesh');
  assert.deepEqual(T.obj.modifiers, []);
});

test('the Modifiers step in the Objects undo: an edit, a removal and an apply undone and redone (FEAT-143)', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Crate' });
  const root = doc.createElement('div');
  doc.body.append(root);
  const P = mountObjectsPanel(root, { store: S, objectId: E.id });
  await P.ready;
  P.section('modifiers');
  const q = (id) => P.el.props.querySelector(`[data-id="${id}"]`);
  const kinds = () => P.modifiers.stack().map((m) => m.kind);
  q('objModKind').value = 'array';
  q('objModAdd').click();
  q('objMod-0-count').value = '5';
  q('objMod-0-count').dispatch('change');
  q('objModKind').value = 'weld';
  q('objModAdd').click();
  assert.deepEqual(kinds(), ['array', 'weld']);
  // a removal undone: the modifier back, as it was
  q('objMod-0-remove').click();
  assert.deepEqual(kinds(), ['weld']);
  P.undo();
  assert.deepEqual(kinds(), ['array', 'weld'], 'the removed one is back');
  assert.equal(P.modifiers.stack()[0].count, 5, 'with its values');
  P.redo();
  assert.deepEqual(kinds(), ['weld']);
  P.undo();
  // a value's change undone
  P.undo();
  assert.deepEqual(kinds(), ['array']);
  P.undo();
  assert.equal(P.modifiers.stack()[0].count, 3, 'the count as it was before the change');
  P.redo();
  P.redo();
  assert.deepEqual(kinds(), ['array', 'weld']);
  assert.equal(P.modifiers.stack()[0].count, 5);
  // an apply: the mesh and the stack come back together in one step
  const base = P.doc().mesh.idx.length;
  await P.modifiers.apply(0);
  assert.equal(P.doc().mesh.idx.length, base * 5, 'applied into the mesh');
  assert.deepEqual(kinds(), ['weld']);
  P.undo();
  assert.equal(P.doc().mesh.idx.length, base, 'the mesh as it was');
  assert.deepEqual(kinds(), ['array', 'weld'], 'and the applied modifier back in the stack');
  P.redo();
  assert.equal(P.doc().mesh.idx.length, base * 5);
  assert.deepEqual(kinds(), ['weld']);
  // a new change after an undo: nothing left to redo (neither the stack nor the mesh)
  P.undo();
  q('objMod-1-remove')?.click?.();
  assert.deepEqual(kinds(), ['array']);
  P.redo();
  assert.deepEqual(kinds(), ['array'], 'a new change drops the redo');
  assert.equal(P.doc().mesh.idx.length, base, 'the apply not redone over it');
  await P.flush();
  for (const e of libraryEntries()) unregisterEntry(e.id);
});

test('the stage frames the stack’s result: a long array stays on screen (FEAT-143)', () => {
  const B = { min: [-0.5, 0.2, -0.5], max: [0.5, 1.2, 0.5] };
  const R = { min: [-0.5, 0.2, -0.5], max: [9.5, 1.2, 0.5] };
  const F = stackFraming(B, R);
  assert.deepEqual(F.min, [-0.5, 0, -0.5], 'stood on the floor: y from the base’s lowest point');
  assert.deepEqual(F.max, [9.5, 1, 0.5]);
  assert.deepEqual(F.center, [4.5, 0.5, 0]);
  assert.ok(F.framed);
  const only = stackFraming(B);
  assert.deepEqual(only.size, [1, 1, 1]);
  assert.ok(!framedWithin(F, only), 'the array grew out of the view: framed again');
  assert.ok(framedWithin(only, F), 'a shorter one fits in the view as framed: the orbit kept');
  assert.ok(!framedWithin(F, null));
});

test('the stack edits in words, for the undo', () => {
  const S = normalizeStack([{ kind: 'array' }, { kind: 'mirror' }]);
  assert.equal(stackEditSays({ action: 'add', modifier: { kind: 'bevel' } }, S), `Added ${MODIFIERS.bevel.label}`);
  assert.equal(stackEditSays({ action: 'remove', index: 1 }, S), `Took out ${MODIFIERS.mirror.label}`);
  assert.equal(stackEditSays({ action: 'toggle', index: 0, on: false }, S), `Turned ${MODIFIERS.array.label} off`);
  assert.equal(stackEditSays({ action: 'set', index: 0, modifier: { count: 4 } }, S), `Changed ${MODIFIERS.array.label}`);
  assert.equal(stackEditSays({ action: 'clear' }, S), 'Cleared the modifier stack');
});
