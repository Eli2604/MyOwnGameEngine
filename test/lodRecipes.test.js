// FEAT-199 (PLAN3 GS): levels of detail defined up front: each level's recipe (method, params, from, locked,
// drop, materials) kept in the entry; an edit of the full mesh remakes the unlocked levels and marks the locked
// ones stale; a level edited by hand or imported; the Levels node in the Objects outliner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { saveDesign, startMesh, saveLod, remakeLod, saveLevelMesh, setLevelRecipe, importLevelFile, loadLodMesh, loadDesign } from '../src/objects/library.js';
import { normalizeLod, normalizeLodSpec, LOD_METHODS } from '../src/objects/lod.js';
import { makeLevelMesh, dropSmallParts, mergeMaterials, billboardMesh } from '../src/objects/lodMake.js';
import { mergeMeshes, meshBounds, triangleCount, cloneMesh } from '../src/objects/design.js';
import { writeGlb } from '../src/objects/glb.js';
import { unregisterEntry, libraryEntries } from '../src/objects/modelLibrary.js';
import { mountObjectsPanel } from '../src/objects/panel.js';

const doc = installFakeDom();
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const scaled = (m, k) => {
  const c = cloneMesh(m);
  for (let i = 0; i < c.pos.length; i++) c.pos[i] *= k;
  return c;
};
const fileBytes = async (S, id, name) => (await S.files(id)).find((f) => f.name === name)?.data;

test('a recipe per level: old entries read as decimate; hand-made and imported ones are locked', () => {
  const old = normalizeLod({ thresholds: [80, 20], levels: [{ file: 'lod1.glb', triangles: 100 }, { file: 'lod2.glb', triangles: 40 }] });
  assert.deepEqual(old.levels.map((l) => l.method), ['decimate', 'decimate']);
  assert.equal(old.levels[0].params.ratio, 0.5);
  assert.equal(old.levels[1].params.ratio, 0.4, 'the old fixed ratios (50 %, then 20 % of the full) as a share of the level before');
  assert.deepEqual(old.levels.map((l) => [l.from, l.locked]), [[0, false], [1, false]]);
  assert.equal(normalizeLodSpec({ method: 'hand' }, 1).locked, true);
  assert.equal(normalizeLodSpec({ method: 'import', locked: false }, 1).locked, true);
  assert.equal(normalizeLodSpec({ method: 'nope', from: 9, drop: 3, materials: -2 }, 1).method, 'decimate');
  const s = normalizeLodSpec({ method: 'quad', params: { faces: 3 }, from: 9, drop: 3 }, 1);
  assert.deepEqual([s.params.faces, s.from, s.drop], [8, 1, 0.5]);
  assert.equal(normalizeLodSpec({ method: 'voxel' }, 1).params.voxel, null, 'no size: made for about 40 % of its faces');
  const st = normalizeLod({ levels: [{ file: 'a.glb', stale: true }, { file: 'b.glb', method: 'hand', stale: true }] });
  assert.deepEqual(st.levels.map((l) => !!l.stale), [false, true], 'only a locked level is stale');
  for (const k of Object.keys(LOD_METHODS)) assert.ok(LOD_METHODS[k].label);
});

test('the makers: small pieces dropped, materials merged, a billboard', async () => {
  const big = startMesh('box');
  const small = scaled(startMesh('box'), 0.05);
  for (let i = 0; i < small.pos.length; i += 3) small.pos[i] += 2;
  const both = mergeMeshes(big, small);
  const n = triangleCount(both);
  const dropped = dropSmallParts(both, 0.1);
  assert.equal(triangleCount(dropped), triangleCount(big), 'the small box is dropped');
  const three = cloneMesh(big);
  three.regions = [{ name: 'a', color: '#ff0000' }, { name: 'b', color: '#ee1100' }, { name: 'c', color: '#0000ff' }];
  three.reg = three.reg.map((_, t) => t % 3);
  const merged = mergeMaterials(three, 2);
  assert.equal(new Set(merged.reg).size, 2, 'at most 2 materials');
  const bb = billboardMesh(big, 2);
  assert.ok(triangleCount(bb) <= 8 && triangleCount(bb) >= 4, 'two crossed cards');
  const B = meshBounds(bb), A = meshBounds(big);
  assert.ok(Math.abs(B.size[1] - A.size[1]) < 1e-6, 'as tall as the object');
  const dec = await makeLevelMesh(both, normalizeLodSpec({ method: 'decimate', params: { ratio: 0.5 }, drop: 0.1 }, 0));
  assert.ok(triangleCount(dec) < n);
  assert.equal(await makeLevelMesh(both, normalizeLodSpec({ method: 'hand' }, 0)), null);
});

test('saveLod by recipes; remakeLod after an edit of the full mesh: the unlocked remade, the locked stale', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('sphere'), { name: 'Ball' });
  const full = triangleCount((await loadDesign(S, E.id)).mesh);
  const R = await saveLod(S, E.id, { levels: [{ method: 'decimate', params: { ratio: 0.4 } }, { method: 'decimate', params: { ratio: 0.5 }, locked: true }, { method: 'billboard', from: 0 }], thresholds: [60, 20, 5] });
  const L = normalizeLod(R.lod);
  assert.deepEqual(L.levels.map((l) => l.method), ['decimate', 'decimate', 'billboard']);
  assert.ok(L.levels[0].triangles < full && L.levels[1].triangles < L.levels[0].triangles);
  assert.ok(L.levels[2].triangles <= 8, 'the billboard is a few cards');
  assert.equal(L.levels[1].locked, true);
  // (Generate again with the same count: their own recipes)
  const again = normalizeLod((await saveLod(S, E.id, { count: 3 })).lod);
  assert.deepEqual(again.levels.map((l) => l.method), ['decimate', 'decimate', 'billboard']);
  // the full mesh edited (twice its size): the unlocked levels follow it; the locked one stays, stale
  const L1 = await fileBytes(S, E.id, 'lod2.glb');
  const big = scaled((await loadDesign(S, E.id)).mesh, 2);
  const E2 = await saveDesign(S, big, { entry: await S.get(E.id) });
  assert.equal(normalizeLod(E2.lod).levels.length, 3, 'saving the full mesh keeps the levels');
  const R2 = await remakeLod(S, E.id);
  const L2 = normalizeLod(R2.lod);
  const h = async (k) => meshBounds(await loadLodMesh(S, R2, k)).size[1];
  assert.ok((await h(1)) > 1.8 * meshBounds(startMesh('sphere')).size[1], 'LOD 1 made again from the bigger mesh');
  assert.ok((await h(3)) > 1.8 * meshBounds(startMesh('sphere')).size[1], 'the billboard too');
  assert.equal(L2.levels[1].stale, true, 'the locked level is marked stale');
  assert.equal(L2.levels[0].stale, undefined);
  assert.deepEqual(await fileBytes(S, E.id, 'lod2.glb'), L1, 'its file is kept');
  // unlocked: made again, no longer stale
  const R3 = await setLevelRecipe(S, E.id, 2, { locked: false });
  assert.equal(normalizeLod(R3.lod).levels[1].stale, undefined);
  const R4 = await setLevelRecipe(S, E.id, 2, { method: 'voxel', params: { voxel: 0.25 } });
  const l4 = normalizeLod(R4.lod).levels[1];
  assert.equal(l4.method, 'voxel');
  assert.ok(l4.triangles > 0);
  assert.notDeepEqual(await fileBytes(S, E.id, 'lod2.glb'), L1, 'made again by its new recipe');
  for (const e of libraryEntries()) unregisterEntry(e.id);
});

test('a level by hand and from a file: locked, kept when the levels are made again', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('sphere'), { name: 'Ball' });
  await saveLod(S, E.id, { count: 2 });
  const box = startMesh('box');
  const H = await saveLevelMesh(S, E.id, 1, box);
  const lh = normalizeLod(H.lod).levels[0];
  assert.deepEqual([lh.method, lh.locked, lh.triangles], ['hand', true, triangleCount(box)]);
  const bytes = await fileBytes(S, E.id, 'lod1.glb');
  const R = await remakeLod(S, E.id);
  assert.deepEqual(await fileBytes(S, E.id, 'lod1.glb'), bytes, 'the hand-made level kept');
  assert.equal(normalizeLod(R.lod).levels[0].stale, true);
  // a third level from a .glb file
  const glb = writeGlb(startMesh('cylinder'), { name: 'far' });
  const I = await importLevelFile(S, E.id, 3, [{ name: 'far.glb', data: glb }]);
  const L = normalizeLod(I.lod);
  assert.equal(L.levels.length, 3);
  assert.deepEqual([L.levels[2].method, L.levels[2].locked, L.levels[2].file], ['import', true, 'lod3.glb']);
  assert.equal(L.thresholds.length, 3);
  for (const e of libraryEntries()) unregisterEntry(e.id);
});

test('the Objects panel: the Levels node, a level edited as the mesh, the levels remade after an edit', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('sphere'), { name: 'Ball' });
  await saveLod(S, E.id, { count: 2 });
  const root = doc.createElement('div');
  doc.body.append(root);
  const P = mountObjectsPanel(root, { store: S, objectId: E.id, lodDelay: 0 });
  await P.ready;
  await wait(30);
  const list = P.el.list;
  for (const id of ['objLevel-0', 'objLevel-1', 'objLevel-2', 'objLevelEye-1', 'objLevelLock-1', 'objLevelAdd']) assert.ok(list.querySelector(`[data-id="${id}"]`), id);
  assert.match(list.querySelector('[data-id="objLevel-1"]').textContent, /LOD 1 · [\d,.]+ · decimate · < 90 px/);
  // the eye shows the level on the stage
  list.querySelector('[data-id="objLevelEye-2"]').click();
  assert.equal(P.previewLevel(), 2);
  // LOD 1 picked: it is the mesh being edited
  const t1 = normalizeLod((await S.get(E.id)).lod).levels[0].triangles;
  list.querySelector('[data-id="objLevel-1"]').click();
  await wait(60);
  assert.equal(P.doc().level, 1);
  assert.equal(triangleCount(P.doc().mesh), t1);
  assert.equal(P.active(), 'lod');
  assert.ok(P.el.props.querySelector('[data-id="objLodMethod-1"]'), 'its recipe controls');
  assert.ok(P.el.props.querySelector('[data-id="objLodEditFull"]'));
  // an edit of the level: saved to its file, as hand-made and locked
  P.applyMesh(startMesh('box'), 'edit');
  await P.flush();
  const after = normalizeLod((await S.get(E.id)).lod).levels[0];
  assert.deepEqual([after.method, after.locked, after.triangles], ['hand', true, triangleCount(startMesh('box'))]);
  const full = (await loadDesign(S, E.id)).mesh;
  assert.ok(triangleCount(full) > triangleCount(startMesh('box')), 'the full mesh untouched');
  // back to the full mesh; an edit of it: LOD 2 (unlocked) remade, LOD 1 (hand-made) stale
  await P.editLevel(0);
  assert.equal(P.doc().level, 0);
  assert.equal(triangleCount(P.doc().mesh), triangleCount(full));
  const lod2 = await fileBytes(S, E.id, 'lod2.glb');
  P.applyMesh(scaled(P.doc().mesh, 1.5), 'edit');
  await P.flush();
  await wait(30);
  if (P.lodWork()) await P.lodWork();
  const L = normalizeLod((await S.get(E.id)).lod);
  assert.equal(L.levels.length, 2, 'the levels are not dropped');
  assert.equal(L.levels[0].stale, true);
  assert.notDeepEqual(await fileBytes(S, E.id, 'lod2.glb'), lod2, 'LOD 2 made again');
  assert.match(list.querySelector('[data-id="objLevel-1"]').textContent, /stale/);
  // a recipe changed from the LOD tab: LOD 2 a billboard
  const m = P.el.props.querySelector('[data-id="objLodMethod-2"]');
  m.value = 'billboard';
  m.dispatch('change');
  await wait(60);
  assert.equal(normalizeLod((await S.get(E.id)).lod).levels[1].method, 'billboard');
  // a voxel remesh of no size given: about 40 % of the faces it is made from, not more than the full mesh
  m.value = 'voxel';
  m.dispatch('change');
  await wait(300);
  const v = normalizeLod((await S.get(E.id)).lod).levels[1];
  assert.equal(v.method, 'voxel');
  assert.ok(v.triangles < triangleCount(full), `voxel level ${v.triangles} faces`);
  // + Level
  list.querySelector('[data-id="objLevelAdd"]').click();
  await wait(60);
  assert.equal(normalizeLod((await S.get(E.id)).lod).levels.length, 3);
  for (const e of libraryEntries()) unregisterEntry(e.id);
  P.el.list.remove();
  root.remove();
});
