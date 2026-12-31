import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { getEntry, unregisterEntry, registerEntries } from '../src/objects/modelLibrary.js';
import { buildScene } from '../src/models/voxelizer.js';
import { importedParams, embedDef } from '../src/models/importedObject.js';
import { primitive, voxelBlock, meshVolume, meshBounds, edgeStats, transformMesh, cloneMesh, PRIMITIVE_KEYS, fromObject3D, triangleCount, creasedMesh, weldExact, toGeometry } from '../src/objects/design.js';
import { MeshSculpt } from '../src/objects/sculptMesh.js';
import { booleanMesh, booleanAsync, CSG_WORKER } from '../src/objects/csg.js';
import { writeGlb, writeObj, writeStl } from '../src/objects/glb.js';
import { saveDesign, loadDesign, startMesh, duplicateObject, renameObject, deleteObject, objectMenu, uniqueName } from '../src/objects/library.js';
import { sphereCloud, meshPoints } from '../src/objects/pointCloud.js';
import { maskFromImage, bleedSubject, latheMask, traceOutline, simplifyLoop, extrudeOutline, luminanceDepth, estimateDepth, reliefMesh } from '../src/objects/photo.js';
import { objectState, holds } from '../src/story/story.js';
import { brushMove } from '../src/sim/bodySculpt.js';

test('the primitives: closed, welded, each about 1 m across; a voxel block', () => {
  for (const k of PRIMITIVE_KEYS) {
    const m = primitive(k);
    const B = meshBounds(m);
    assert.ok(Math.max(...B.size) > 0.9 && Math.max(...B.size) < 1.1, `${k}: ${B.size}`);
    if (k !== 'plane') {
      assert.ok(edgeStats(m).closed, `${k} closed`);
      assert.ok(meshVolume(m) > 0, `${k} outward`);
    }
  }
  const v = voxelBlock(8, 1);
  assert.ok(edgeStats(v).closed);
  assert.ok(Math.abs(meshVolume(v) - 1) < 1e-6);
  assert.equal(triangleCount(v), 6 * 8 * 8 * 2);
});

test('the object library: new (designed, kept as a .glb with its shape), read back, duplicated, renamed, deleted; the picker by heading with a search', async () => {
  const S = new ModelStore();
  const m = startMesh('box');
  m.regions.push({ name: 'Lid', color: '#336699', material: 'steel' });
  for (let t = 0; t < 40; t++) m.reg[t] = 1;
  const E = await saveDesign(S, m, { name: 'Crate', design: { from: 'box' } });
  assert.equal(E.source, 'designed');
  assert.equal(E.main, 'object.glb');
  assert.deepEqual(E.parts.map((p) => p.material), ['wood', 'steel']);
  assert.ok(E.shape.count > 100, 'its shape in cells');
  assert.ok(getEntry(E.id), 'known to the world');
  const L = await loadDesign(S, E.id);
  assert.equal(L.mesh.pos.length, m.pos.length, 'the same vertices back');
  assert.equal(L.mesh.idx.length, m.idx.length);
  assert.deepEqual(L.mesh.regions.map((r) => [r.name, r.material]), [['Body', 'wood'], ['Lid', 'steel']]);
  // saved again: its revision up (the drawn mesh's cache)
  const E2 = await saveDesign(S, L.mesh, { entry: L.entry });
  assert.equal(E2.rev, E.rev + 1);
  const D = await duplicateObject(S, E.id);
  assert.equal(D.name, 'Crate (copy)' /* WP-DUPLICATE: files/duplicate.js copyName */);
  assert.equal((await S.files(D.id)).length, 1, 'its files copied');
  assert.equal(await renameObject(S, D.id, 'crate'), null, 'a name taken');
  assert.equal((await renameObject(S, D.id, 'Barrel')).name, 'Barrel');
  assert.equal(uniqueName(await S.list(), 'Barrel'), 'Barrel 2');
  const menu = objectMenu(await S.list());
  assert.deepEqual(menu.map((h) => h.heading), ['Designed']);
  assert.deepEqual(menu[0].entries.map((e) => e.name), ['Barrel', 'Crate']);
  assert.deepEqual(objectMenu(await S.list(), 'steel bar')[0].entries.map((e) => e.name), ['Barrel'], 'by name and material');
  await deleteObject(S, D.id);
  assert.equal((await S.list()).length, 1);
  assert.equal(getEntry(D.id), null);
  unregisterEntry(E.id);
});

test('a coarse mesh made fine under the brush before a dab: a dent of many vertices, none of its faces folded over; undo brings the coarse mesh back', async () => {
  const THREE = await import('three');
  const { fromGeometry } = await import('../src/objects/design.js');
  // (a crate of two faces a side, its faces' uv seams kept: an imported low-poly model)
  const m = fromGeometry(new THREE.BoxGeometry(1, 1, 1, 2, 2, 2), { weld: false });
  const n0 = m.idx.length;
  const S = new MeshSculpt(m);
  S.begin();
  for (let k = 0; k < 6; k++) S.stroke({ kind: 'push', radius: 0.3, strength: 0.8 }, { p: [0.05, 0.05, 0.5], n: [0, 0, 1] });
  S.end();
  assert.ok(m.idx.length > n0 * 4, `refined under the brush (${n0 / 3} → ${m.idx.length / 3} faces)`);
  let moved = 0, folded = 0;
  for (let i = 0; i < m.pos.length; i += 3) if (m.pos[i + 2] < 0.49 && m.pos[i + 2] > 0.2 && Math.abs(m.pos[i]) < 0.45 && Math.abs(m.pos[i + 1]) < 0.45) moved++;
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t] * 3, m.idx[t + 1] * 3, m.idx[t + 2] * 3];
    const cz = (m.pos[a + 2] + m.pos[b + 2] + m.pos[c + 2]) / 3;
    if (cz < 0.2 || Math.abs((m.pos[a] + m.pos[b] + m.pos[c]) / 3) > 0.4 || Math.abs((m.pos[a + 1] + m.pos[b + 1] + m.pos[c + 1]) / 3) > 0.4) continue;
    const u = [0, 1, 2].map((k) => m.pos[b + k] - m.pos[a + k]), v = [0, 1, 2].map((k) => m.pos[c + k] - m.pos[a + k]);
    if (u[0] * v[1] - u[1] * v[0] < -1e-9) folded++;
  }
  assert.ok(moved > 12, `the dent: ${moved} vertices in`);
  assert.equal(folded, 0, `${folded} faces of the dent folded over`);
  assert.ok(edgeStats({ pos: m.pos, idx: m.idx }).closed, 'not torn: closed');
  assert.equal(m.uv.length / 2, m.pos.length / 3, 'a uv a vertex');
  S.undo();
  assert.equal(m.idx.length, n0, 'undone: the coarse mesh');
});

test('sculpting a primitive with the body’s brushes changes it (symmetry mirrors it, stretched faces split); undo restores it, redo brings it back', () => {
  // (the shared move: one function for the body and any mesh)
  assert.deepEqual(brushMove('pull', [0, 0, 0], [0, 1, 0], [0, 0, 0], [0, 1, 0], 0.01, 0.5, 1, null, null), [0, 0.01, 0]);
  const m = primitive('sphere');
  const before = m.pos.slice();
  const S = new MeshSculpt(m);
  S.begin();
  for (let k = 0; k < 12; k++) S.stroke({ kind: 'pull', radius: 0.18, strength: 0.9, mirror: true }, { p: [0.3, 0.1, 0.39], n: [0.6, 0.2, 0.78] });
  const split = S.end();
  assert.ok(split > 0, `stretched faces split (${split})`);
  assert.ok(m.pos.length > before.length, 'more vertices where it was pulled');
  // (pulled out on both sides: the stroke and its mirror)
  let far = [0, 0];
  for (let i = 0; i < m.pos.length; i += 3) {
    const r = Math.hypot(m.pos[i], m.pos[i + 1], m.pos[i + 2]);
    if (m.pos[i] > 0.1) far[0] = Math.max(far[0], r);
    if (m.pos[i] < -0.1) far[1] = Math.max(far[1], r);
  }
  assert.ok(far[0] > 0.56 && far[1] > 0.56, `pulled out, both sides (${far.map((v) => v.toFixed(3))})`);
  assert.ok(meshVolume(m) > 0.53, 'it grew');
  // smooth, inflate, flatten, crease, pinch, grab all move it
  for (const kind of ['smooth', 'inflate', 'flatten', 'crease', 'pinch', 'push']) {
    const p0 = m.pos.slice();
    S.begin();
    const ch = S.stroke({ kind, radius: 0.15, strength: 0.6 }, { p: [0, 0.5, 0], n: [0, 1, 0] });
    S.end();
    assert.ok(ch.size > 0 && m.pos.some((v, i) => v !== p0[i]), kind);
  }
  S.begin();
  S.stroke({ kind: 'grab', radius: 0.2, strength: 1 }, { p: [0, -0.5, 0], n: [0, -1, 0], d: [0, -0.2, 0] });
  S.end();
  assert.ok(meshBounds(m).min[1] < -0.6, 'grabbed down');
  // a mask: where it is, the brush does not reach
  S.begin();
  S.stroke({ kind: 'mask', radius: 0.3, strength: 1 }, { p: [-0.5, 0, 0], n: [-1, 0, 0] });
  S.end();
  const p1 = m.pos.slice();
  S.begin();
  S.stroke({ kind: 'push', radius: 0.1, strength: 1 }, { p: [-0.5, 0, 0], n: [-1, 0, 0] });
  S.end();
  assert.ok(m.pos.every((v, i) => Math.abs(v - p1[i]) < 1e-3), 'masked');
  // undo all the way: as it was
  while (S.undo());
  assert.equal(m.pos.length, before.length);
  assert.ok(m.pos.every((v, i) => v === before[i]), 'undone');
  assert.ok(S.redo());
  assert.ok(m.pos.length > before.length, 'redone');
  // a region painted
  const p = primitive('box');
  p.regions.push({ name: 'Iron band', color: '#444444', material: 'steel' });
  const P = new MeshSculpt(p);
  P.begin();
  const tr = P.stroke({ kind: 'paint', radius: 0.2, region: 1 }, { p: [0, 0.5, 0], n: [0, 1, 0] });
  P.end();
  assert.ok(tr.size > 10 && p.reg.some((r) => r === 1), 'faces painted');
});

test('booleans: a box minus a sphere at its corner loses an eighth of the sphere; add and intersect', () => {
  const a = primitive('box', { detail: 0.5 });
  const b = primitive('sphere', { detail: 0.4 });
  b.regions = [{ name: 'Cut', color: '#ff0000', material: 'stone' }];
  transformMesh(b, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, 0.5, 0.5, 1]);
  const vs = meshVolume(b);
  const sub = booleanMesh(a, b, 'subtract');
  assert.ok(Math.abs(meshVolume(sub) - (1 - vs / 8)) < 0.01, `subtract: ${meshVolume(sub).toFixed(4)} ≈ ${(1 - vs / 8).toFixed(4)}`);
  assert.deepEqual(sub.regions.map((r) => r.name), ['Body', 'Cut'], 'the cut’s walls its own region');
  assert.ok(sub.reg.some((r) => r === 1));
  assert.deepEqual(meshBounds(sub).size.map((v) => +v.toFixed(3)), [1, 1, 1]);
  assert.ok(Math.abs(meshVolume(booleanMesh(a, b, 'add')) - (1 + (vs * 7) / 8)) < 0.015, 'add');
  assert.ok(Math.abs(meshVolume(booleanMesh(a, b, 'intersect')) - vs / 8) < 0.01, 'intersect');
  // sculptable after (welded)
  const S = new MeshSculpt(sub);
  S.begin();
  assert.ok(S.stroke({ kind: 'pull', radius: 0.2, strength: 0.5 }, { p: [-0.5, -0.2, 0], n: [-1, 0, 0] }).size > 0);
  S.end();
});

test('booleans on a big mesh: only the faces where they meet enter the BSP (the same result, far quicker); run off the thread where there are workers, with progress', async () => {
  const a = primitive('sphere', { detail: 1.25 });
  a.regions[0].map = { name: 'skin.png', mime: 'image/png', data: new Uint8Array([1, 2, 3]) };
  const b = primitive('box', { size: 0.3, detail: 0.5 });
  b.regions = [{ name: 'Cut', color: '#ff0000', material: 'stone' }];
  transformMesh(b, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.45, 0.1, 0, 1]);
  assert.ok(triangleCount(a) > 6000, `a big mesh (${triangleCount(a)} faces)`);
  for (const op of ['subtract', 'add', 'intersect']) {
    let inTree = 0;
    const t0 = performance.now();
    const fast = booleanMesh(a, b, op, { onProgress: (f, what) => (inTree ||= +(/trees of ([\d,.\s]+) and/.exec(what)?.[1] ?? '0').replace(/\D/g, '')) });
    const t1 = performance.now();
    const slow = booleanMesh(a, b, op, { prefilter: false });
    const t2 = performance.now();
    assert.ok(Math.abs(meshVolume(fast) - meshVolume(slow)) < 1e-6, `${op}: the same volume (${meshVolume(fast).toFixed(6)} / ${meshVolume(slow).toFixed(6)})`);
    assert.equal(triangleCount(fast) > 0, triangleCount(slow) > 0);
    if (op === 'subtract') {
      assert.deepEqual(meshBounds(fast).size.map((v) => +v.toFixed(4)), meshBounds(slow).size.map((v) => +v.toFixed(4)), 'the same bounds');
      assert.ok(inTree > 0 && inTree < triangleCount(a) / 10, `few of its faces in the tree (${inTree} of ${triangleCount(a)})`);
      assert.ok(t1 - t0 < (t2 - t1) / 2, `quicker (${(t1 - t0).toFixed(0)} ms against ${(t2 - t1).toFixed(0)} ms)`);
    }
  }
  // (node: no workers, so on this thread; the regions' maps put back on the result either way)
  assert.equal(CSG_WORKER.on, typeof Worker !== 'undefined');
  const said = [];
  const R = await booleanAsync(a, b, 'subtract', { onProgress: (f, what) => said.push([f, what]) });
  assert.ok(Math.abs(meshVolume(R) - meshVolume(booleanMesh(a, b, 'subtract'))) < 1e-9);
  assert.equal(R.regions[0].map?.name, 'skin.png', 'its texture kept');
  assert.ok(said.length >= 3 && said[said.length - 1][0] === 1, 'its progress, to the end');
});

test('export: GLB out and back in (the same vertices and faces), OBJ and STL', async () => {
  const m = primitive('torus');
  m.regions.push({ name: 'Rim', color: '#aa0000', material: 'rubber' });
  for (let t = 0; t < 300; t++) m.reg[t] = 1;
  const glb = writeGlb(m, { name: 'Ring' });
  assert.equal(new TextDecoder().decode(glb.subarray(0, 4)), 'glTF');
  const gltf = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
  const back = fromObject3D(gltf.scene);
  assert.equal(back.pos.length / 3, m.pos.length / 3, 'vertices');
  assert.equal(back.idx.length / 3, m.idx.length / 3, 'faces');
  assert.equal(back.regions.length, 2, 'a primitive a region');
  assert.ok(Math.abs(meshVolume(back) - meshVolume(m)) < 1e-4);
  const { obj, mtl } = writeObj(m, { name: 'ring' });
  assert.equal(obj.split('\n').filter((l) => l.startsWith('v ')).length, m.pos.length / 3);
  assert.equal(obj.split('\n').filter((l) => l.startsWith('f ')).length, m.idx.length / 3);
  assert.ok(/newmtl Rim/.test(mtl));
  const stl = writeStl(m);
  assert.equal(new DataView(stl.buffer).getUint32(80, true), m.idx.length / 3);
  assert.equal(stl.length, 84 + 50 * (m.idx.length / 3));
});

test('sharp edges: a box’s faces have flat normals after export and import (GLB, OBJ); a sphere stays smooth; a cut’s edges are split; welded back to sculpt', async () => {
  const box = primitive('box');
  const C = creasedMesh(box, 35);
  assert.ok(C.pos.length > box.pos.length, 'its edges’ vertices split');
  assert.equal(C.idx.length, box.idx.length);
  // each face's corners: the face's own normal (flat)
  const flat = (pos, idx, nrm, what) => {
    let worst = 1;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n);
      for (const q of [a, b, c]) worst = Math.min(worst, (n[0] * nrm[q] + n[1] * nrm[q + 1] + n[2] * nrm[q + 2]) / l);
    }
    assert.ok(worst > 0.9999, `${what}: flat (worst ${worst})`);
  };
  flat(C.pos, C.idx, C.nrm, 'creased');
  // out as a .glb and back in by three.js's loader: its normals as written
  const glb = writeGlb(box, { name: 'Crate' });
  const gltf = await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
  let geo = null;
  gltf.scene.traverse((o) => o.isMesh && (geo ??= o.geometry));
  flat(geo.getAttribute('position').array, geo.index.array, geo.getAttribute('normal').array, 'GLB read back');
  // the OBJ's vn lines: one a corner's normal, flat
  const { obj } = writeObj(box, { name: 'crate' });
  const L = obj.split('\n');
  const V = L.filter((l) => l.startsWith('v ')).flatMap((l) => l.split(' ').slice(1, 4).map(Number));
  const N = L.filter((l) => l.startsWith('vn ')).flatMap((l) => l.split(' ').slice(1, 4).map(Number));
  const F = L.filter((l) => l.startsWith('f ')).flatMap((l) => l.split(' ').slice(1).map((q) => +q.split('/')[0] - 1));
  flat(V, F, N, 'OBJ');
  // smooth off (180): one vertex a place, its normals rounded over the edges
  assert.equal(writeObj(box, { name: 'b', crease: 180 }).obj.split('\n').filter((l) => l.startsWith('v ')).length, box.pos.length / 3);
  // a sphere: no edge sharp, nothing split
  const sp = primitive('sphere');
  assert.equal(creasedMesh(sp, 35).pos.length, sp.pos.length);
  // a boolean's cut: its rim split, the faces on either side flat across it
  const T = primitive('sphere', { size: 0.6, detail: 0.5 });
  transformMesh(T, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.35, 0.35, 0.35, 1]);
  const cut = booleanMesh(primitive('box'), T, 'subtract');
  const Cc = creasedMesh(cut, 35);
  assert.ok(Cc.pos.length > cut.pos.length * 1.05, 'the cut’s rim and the box’s edges split');
  // the drawn geometry: normals as split, its positions mapped back to the mesh's
  const g = toGeometry(cut, { crease: 35 });
  assert.equal(g.getAttribute('position').count, Cc.pos.length / 3);
  assert.equal(g.userData.src.length, Cc.pos.length / 3);
  // welded back: the sculpt's mesh again
  const back = weldExact(fromObject3D(gltf.scene));
  assert.equal(back.pos.length, box.pos.length, 'one vertex a place again');
  assert.ok(edgeStats(back).closed);
});

test('sculpt layers on an object (the body’s mechanism): named, each a strength; undo; kept in its entry and its .glb; folded into the base', async () => {
  const m = primitive('sphere');
  const S = new MeshSculpt(m);
  const p0 = m.pos.slice();
  S.layersOn('Bumps');
  assert.ok(m.base && m.base.length === m.pos.length, 'its base: the surface so far');
  const hit = { p: [0, 0.5, 0], n: [0, 1, 0] };
  // the vertex nearest the dab
  let top = 0;
  for (let i = 0; i < m.pos.length / 3; i++) if (m.pos[i * 3 + 1] > m.pos[top * 3 + 1]) top = i;
  S.begin();
  for (let k = 0; k < 6; k++) S.stroke({ kind: 'pull', radius: 0.2, strength: 0.6 }, hit);
  S.end();
  const up1 = m.pos[top * 3 + 1] - p0[top * 3 + 1];
  assert.ok(up1 > 0.03, `pulled out by the layer (${up1.toFixed(3)})`);
  assert.ok(Math.abs(m.base[top * 3 + 1] - p0[top * 3 + 1]) < 1e-6, 'the base not moved');
  // its strength: 0 off, 2 twice
  S.setStrength(0, 0);
  assert.ok(Math.abs(m.pos[top * 3 + 1] - p0[top * 3 + 1]) < 1e-5, 'off: the base again');
  S.setStrength(0, 2);
  const up2 = m.pos[top * 3 + 1] - p0[top * 3 + 1];
  assert.ok(Math.abs(up2 / up1 - 2) < 0.05, `twice (${(up2 / up1).toFixed(3)})`);
  S.setStrength(0, 1.5);
  S.setStrength(0, 1);
  // a second layer: pushed in elsewhere
  S.addLayer('Dents');
  assert.equal(S.layers.active, 1);
  S.begin();
  for (let k = 0; k < 4; k++) S.stroke({ kind: 'push', radius: 0.15, strength: 0.5 }, { p: [0.5, 0, 0], n: [1, 0, 0] });
  S.end();
  const J = S.layersJSON();
  assert.deepEqual(J.layers.map((l) => [l.name, l.k]), [['Bumps', 1], ['Dents', 1]]);
  assert.ok(J.layers.every((l) => l.d.length > 10), 'each layer’s lattice kept, sparse and coded');
  // undo: the stroke, the new layer, the strength drag (one step), back to as pulled
  const withDents = m.pos.slice();
  assert.ok(S.undo() && S.undo());
  assert.equal(S.layers.layers.length, 1, 'the second layer undone');
  assert.ok(S.undo(), 'the strength drag: one step');
  assert.ok(Math.abs(m.pos[top * 3 + 1] - p0[top * 3 + 1] - up1) < 1e-5, 'as before the drag');
  assert.equal(S.layers.layers[0].k, 1);
  assert.ok(S.redo() && S.redo() && S.redo());
  assert.equal(S.layers.layers.length, 2);
  let worst = 0;
  for (let i = 0; i < m.pos.length; i++) worst = Math.max(worst, Math.abs(m.pos[i] - withDents[i]));
  assert.ok(worst < 1e-5, `redone as it was (${worst})`);
  // the base itself (★ Base): its own sculpt under the layers
  S.setActive(-1);
  const b0 = m.base[top * 3 + 1];
  S.begin();
  S.stroke({ kind: 'pull', radius: 0.2, strength: 0.6 }, hit);
  S.end();
  assert.ok(m.base[top * 3 + 1] > b0 + 0.005, 'the base sculpted');
  // kept: its layers on its entry, its base in its .glb; read back, the same layers
  const store = new ModelStore();
  const E = await saveDesign(store, m, { name: 'Layered', design: { from: 'sphere', layers: S.layersJSON() } });
  const L = await loadDesign(store, E.id);
  assert.ok(L.mesh.base, 'its base read back from the .glb');
  const S2 = new MeshSculpt(L.mesh, { layers: L.entry.design.layers });
  assert.equal(S2.layers.layers.length, 2);
  assert.deepEqual(S2.layers.layers.map((l) => l.name), ['Bumps', 'Dents']);
  const near = (M, p) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < M.pos.length / 3; i++) {
      const d = Math.hypot(M.pos[i * 3] - p[0], M.pos[i * 3 + 1] - p[1], M.pos[i * 3 + 2] - p[2]);
      if (d < bd) (bd = d), (best = i);
    }
    return best;
  };
  const t2 = near(L.mesh, [m.pos[top * 3], m.pos[top * 3 + 1], m.pos[top * 3 + 2]]);
  const was = L.mesh.pos[t2 * 3 + 1];
  S2.setStrength(0, 0);
  assert.ok(L.mesh.pos[t2 * 3 + 1] < was - 0.02, 'its first layer dialled out after reading it back');
  // folded into the base: no layers after, the surface as it showed
  const shown = L.mesh.pos.slice();
  S2.bakeLayers();
  assert.equal(S2.layers, null);
  assert.equal(L.mesh.base, undefined);
  assert.deepEqual([...L.mesh.pos], [...shown]);
  unregisterEntry(E.id);
});

test('a point cloud of a sphere meshes to a closed surface of the right radius, coloured from its points', () => {
  const C = sphereCloud(20000, 1, [0.2, 1.5, -0.3], 0.004);
  const M = meshPoints(C, { res: 48 });
  const n = M.pos.length / 3;
  let sum = 0, worst = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(M.pos[i * 3] - 0.2, M.pos[i * 3 + 1] - 1.5, M.pos[i * 3 + 2] + 0.3);
    sum += d;
    worst = Math.max(worst, Math.abs(d - 1));
  }
  assert.ok(Math.abs(sum / n - 1) < 0.02, `its radius ${(sum / n).toFixed(4)}`);
  assert.ok(worst < 0.05, `no vertex far off (${worst.toFixed(4)})`);
  const mesh = { pos: M.pos, idx: M.idx };
  assert.ok(edgeStats(mesh).closed, 'closed');
  assert.ok(Math.abs(meshVolume(mesh) - (4 / 3) * Math.PI) < 0.1, 'outward, its volume');
  assert.equal(M.col.length, M.pos.length, 'colours');
  // bounded: decimated past maxTris
  const D = meshPoints(C, { res: 64, maxTris: 8000 });
  assert.ok(D.idx.length / 3 <= 8000, `decimated (${D.idx.length / 3})`);
});

/** A vase on a light background: 128 × 160, its half width r(y). */
function vasePhoto() {
  const w = 128, h = 160;
  const data = new Uint8ClampedArray(w * h * 4);
  const r = (y) => 20 + 14 * Math.sin(((y - 20) / 120) * Math.PI * 1.5);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data.set(y >= 20 && y < 140 && Math.abs(x + 0.5 - 64) < r(y) ? [180, 90, 40, 255] : [240, 240, 240, 255], (y * w + x) * 4);
  return { img: { data, w, h }, r };
}

test('a photo traced to a silhouette: a vase’s outline lathed (its radius at each height), closed and textured; extruded', () => {
  const { img, r } = vasePhoto();
  const M = maskFromImage(img);
  const L = latheMask(M, img.w, img.h, { height: 1.2 });
  assert.ok(edgeStats(L).closed, 'closed');
  assert.ok(meshVolume(L) > 0, 'outward');
  assert.ok(Math.abs(meshBounds(L).size[1] - 1.2) < 1e-6, 'its height');
  const k = 1.2 / 120;
  for (const y of [30, 60, 90, 130]) {
    const want = r(y) * k, at = (139.5 - y) * k;
    const near = L.profile.reduce((b, q) => (Math.abs(q[1] - at) < Math.abs(b[1] - at) ? q : b));
    assert.ok(Math.abs(near[0] - want) < 0.015, `row ${y}: radius ${near[0].toFixed(3)} ≈ ${want.toFixed(3)}`);
  }
  assert.equal(L.uv.length / 2, L.pos.length / 3, 'uv on every vertex');
  assert.ok(L.uv.every((v) => v >= 0 && v <= 1));
  // the texture read inside the subject all the way round (the seam took the photo's background)
  let outside = 0;
  for (let i = 0; i < L.uv.length / 2; i++) {
    const x = Math.floor(L.uv[i * 2] * img.w), y = Math.floor((1 - L.uv[i * 2 + 1]) * img.h);
    for (const dx of [-1, 0, 1]) if (!M[y * img.w + Math.min(img.w - 1, Math.max(0, x + dx))]) outside++;
  }
  assert.equal(outside, 0, `${outside} texture reads at or past the subject's edge`);
  // no ridges: the profile's radius changes smoothly from row to row (the mask's whole-pixel steps smoothed)
  const rs = L.profile.slice(1, -1).map((q) => q[0]);
  let kink = 0;
  for (let i = 1; i < rs.length - 1; i++) kink = Math.max(kink, Math.abs(rs[i + 1] - 2 * rs[i] + rs[i - 1]));
  assert.ok(kink < 0.4 * k, `the radius bends ${(kink / k).toFixed(2)} px a row at most`);
  // the texture: the subject's colour bled past its edge, the background far off as it was
  const T = bleedSubject(img, M);
  const px = (I, x, y) => Array.from(I.data.slice((y * I.w + x) * 4, (y * I.w + x) * 4 + 3));
  const edgeX = Math.ceil(64 + r(80));
  assert.deepEqual(px(T, edgeX + 2, 80), [180, 90, 40], 'just past the edge: the vase’s colour');
  assert.deepEqual(px(T, 2, 80), [240, 240, 240], 'far off: the background');
  const loop = simplifyLoop(traceOutline(M, img.w, img.h), 0.8);
  assert.ok(loop.length > 8 && loop.length < 80, `a simplified outline (${loop.length})`);
  const E = extrudeOutline(loop, img.w, img.h, { height: 1.2, depth: 0.1 });
  assert.ok(edgeStats(E).closed && meshVolume(E) > 0);
  assert.ok(Math.abs(meshBounds(E).size[2] - 0.1) < 1e-6);
});

test('one photo to a relief: without the depth model, a luminance heightfield; a panel and a closed slab', async () => {
  const { img } = vasePhoto();
  const d = await estimateDepth(img, { useModel: true }); // (node: no window, the fallback)
  assert.equal(d.source, 'luminance');
  assert.equal(d.depth.length, img.w * img.h);
  const D = luminanceDepth(img);
  assert.ok(D[0] > D[80 * img.w + 64], 'the bright background nearer than the dark vase');
  const R = reliefMesh(d.depth, img.w, img.h, { width: 1, relief: 0.1, grid: 64 });
  assert.equal(R.pos.length / 3, 51 * 64, 'a grid of heights');
  const B = meshBounds(R);
  assert.ok(Math.abs(B.size[0] - 1) < 1e-6 && Math.abs(B.size[1] - 1.25) < 1e-6 && Math.abs(B.size[2] - 0.1) < 1e-3);
  const S = reliefMesh(d.depth, img.w, img.h, { width: 1, relief: 0.1, slab: true, grid: 64 });
  assert.ok(edgeStats(S).closed && meshVolume(S) > 0, 'a closed slab');
  assert.deepEqual(S.regions.map((q) => q.name), ['Relief', 'Back']);
});

test('placed in a scene: an imported object of its library id, its voxels its regions’ materials; the scene keeps a copy (built without the library), else a missing sign named after it; the Story sees it', async () => {
  const S = new ModelStore();
  const m = startMesh('box');
  m.regions.push({ name: 'Iron', color: '#444444', material: 'steel' });
  for (let t = 0; t < m.reg.length; t++) if (t % 2) m.reg[t] = 0;
  const half = cloneMesh(m);
  // its top half steel
  const E = await saveDesign(S, m, { name: 'Strongbox' });
  const params = importedParams(E);
  assert.equal(params.id, E.id);
  assert.equal(params.name, 'Strongbox');
  assert.ok(params.def?.shape?.cells, 'a copy of its shape, small enough');
  const scene = (p) => ({ world: { size: [6, 4, 6], h: 0.1 }, objects: [{ type: 'imported', x: 3, z: 3, params: p }] });
  const { world } = buildScene(scene(params));
  let n = 0;
  for (let i = 0; i < world.mat.length; i++) if (world.owner[i] === 0 && world.mat[i]) n++;
  assert.ok(n > 500, `its voxels (${n})`);
  assert.ok(world.props.some((q) => q.type === 'statueMesh' && q.imported === E.id), 'its mesh drawn over them');
  // the Story: by its name
  const st = objectState(world, 'strongbox');
  assert.equal(st.placed, 1);
  assert.equal(st.voxels, n);
  assert.ok(holds({ object: 'Strongbox', state: 'present' }, {}, { object: (q) => objectState(world, q) }));
  assert.ok(!holds({ object: 'Strongbox', state: 'destroyed' }, {}, { object: (q) => objectState(world, q) }));
  // not in the library: the scene's copy stands in, the same voxels
  unregisterEntry(E.id);
  const w2 = buildScene(scene(JSON.parse(JSON.stringify(params)))).world;
  let n2 = 0;
  for (let i = 0; i < w2.mat.length; i++) if (w2.owner[i] === 0 && w2.mat[i]) n2++;
  assert.equal(n2, n, 'built from its copy');
  // no copy either: the missing sign (its name kept with it)
  const w3 = buildScene(scene({ id: E.id, name: 'Strongbox', scale: 1 })).world;
  let pink = 0;
  for (let i = 0; i < w3.mat.length; i++) if (w3.owner[i] === 0 && w3.mat[i]) pink++;
  assert.ok(pink > 0 && pink < n, 'a small checkered cube');
  // a big one is kept by id only
  assert.equal(embedDef({ ...E, shape: { ...E.shape, cells: 'x'.repeat(60000) } }), null);
  registerEntries([E]);
  assert.ok(half.pos.length);
  unregisterEntry(E.id);
});
