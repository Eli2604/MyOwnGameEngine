import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ModelStore } from '../src/objects/modelStore.js';
import { unregisterEntry } from '../src/objects/modelLibrary.js';
import { parseModel, MODEL_EXT } from '../src/models/meshTools.js';
import { parseXYZ, parseLAS, meshPoints } from '../src/objects/pointCloud.js';
import { cloudFromGeometry, cloudMesh } from '../src/objects/scan.js';
import { edgeStats } from '../src/objects/design.js';

const fx = (f) => readFileSync(fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url)));

test('importing the new formats from tiny files: STL, PLY (with colours), FBX; each a library entry of the right size', async () => {
  assert.deepEqual(MODEL_EXT, ['glb', 'gltf', 'obj', 'fbx', 'ply', 'stl']);
  const S = new ModelStore();
  for (const [f, mat] of [['box.stl', null], ['box.ply', null], ['box.fbx', 'wood']]) {
    const [{ entry: E }] = await S.importFiles([{ name: f, data: fx(f) }]);
    assert.deepEqual(E.shape.size.map((v) => +v.toFixed(3)), [1, 1, 1], `${f}: 1 m`);
    assert.ok(E.shape.count > 100, `${f}: solid`);
    assert.equal(E.parts.length, 1);
    if (mat) assert.equal(E.parts[0].material, mat, `${f}: its material guessed from its name`);
    assert.equal(E.main, f);
    unregisterEntry(E.id);
  }
  // a PLY's colours read
  const ply = await parseModel([{ name: 'box.ply', data: fx('box.ply') }]);
  let col = null;
  ply.traverse((o) => o.isMesh && (col = o.geometry.getAttribute('color')));
  // (three.js reads them into linear colour: red still far above green)
  assert.ok(col && col.getX(0) > 0.4 && col.getX(0) > col.getY(0) * 5, `red (${col?.getX(0)}, ${col?.getY(0)})`);
  // a PLY of points only: a point cloud, not a model
  const pts = await parseModel([{ name: 'sphere-pts.ply', data: fx('sphere-pts.ply') }]);
  assert.ok(pts.userData.pointCloud);
  await assert.rejects(S.importFiles([{ name: 'sphere-pts.ply', data: fx('sphere-pts.ply') }]), /point cloud/);
});

test('point clouds read from PLY, XYZ and LAS (colours, z up turned y up) and meshed', async () => {
  const pts = await parseModel([{ name: 'sphere-pts.ply', data: fx('sphere-pts.ply') }]);
  const fromPly = cloudFromGeometry(pts.userData.pointCloud);
  assert.equal(fromPly.pos.length, 800 * 3);
  const xyz = parseXYZ(fx('sphere.xyz').toString());
  assert.equal(xyz.pos.length, 800 * 3);
  assert.equal(xyz.col.length, 800 * 3, 'its colours');
  assert.ok(xyz.col.every((v) => v >= 0 && v <= 1));
  const las = parseLAS(fx('sphere.las'));
  assert.equal(las.pos.length, 800 * 3);
  // the same points (relative to the first: LAS keeps survey coordinates), y up
  for (const i of [0, 100, 799])
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(las.pos[i * 3 + k] - (xyz.pos[i * 3 + k] - xyz.pos[k])) < 2e-3, `point ${i} axis ${k}`);
  assert.ok(Math.abs(las.col[0] - 60000 / 65535) < 1e-6, 'its colours (16 bit)');
  // a compressed one is refused
  const laz = Buffer.from(fx('sphere.las'));
  laz[104] |= 0x80;
  assert.throws(() => parseLAS(laz), /LAZ/);
  // meshed (800 points: a coarse grid) to one closed piece
  const M = cloudMesh(meshPoints(xyz, { res: 24 }));
  assert.ok(M.idx.length > 300);
  assert.ok(edgeStats(M).closed, 'closed');
  assert.equal(M.col.length, M.pos.length);
  assert.equal(M.regions[0].name, 'Scan');
});

test('an imported model made sculptable keeps its textures: its uv and each region’s map through sculpting, saving and export (GLB and OBJ with its .mtl)', async () => {
  // (three.js's glTF loader reads an embedded image through self.URL: node's; the image itself is not decoded here)
  globalThis.self ??= globalThis;
  const THREE = await import('three');
  const { fromGeometry } = await import('../src/objects/design.js');
  const { writeGlb, writeObj } = await import('../src/objects/glb.js');
  const { loadDesign, saveDesign } = await import('../src/objects/library.js');
  const { MeshSculpt } = await import('../src/objects/sculptMesh.js');
  const { mtlMaps } = await import('../src/objects/textures.js');
  // a textured crate as a .glb from elsewhere (its uv seams kept, a PNG in it)
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  const crate = fromGeometry(new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), { weld: false });
  crate.regions = [{ name: 'Crate', color: '#ffffff', material: 'wood' }];
  crate.texture = { name: 'crate.png', mime: 'image/png', data: png };
  const key = (p, u, i) => `${p[i * 3].toFixed(4)},${p[i * 3 + 1].toFixed(4)},${p[i * 3 + 2].toFixed(4)}|${u[i * 2].toFixed(4)},${u[i * 2 + 1].toFixed(4)}`;
  const want = new Set(Array.from({ length: crate.pos.length / 3 }, (_, i) => key(crate.pos, crate.uv, i)));
  const S = new ModelStore();
  const [{ entry: E }] = await S.importFiles([{ name: 'crate.glb', data: writeGlb(crate, { name: 'crate' }) }]);
  assert.equal(E.source, 'imported');
  const L = await loadDesign(S, E.id);
  const m = L.mesh;
  assert.ok(m.uv, 'its uv kept');
  assert.equal(m.uv.length / 2, m.pos.length / 3);
  assert.deepEqual([...m.regions[0].map.data], [...png], 'its region’s map: the PNG in the file');
  assert.equal(m.regions[0].map.mime, 'image/png');
  // (its uv as the file had them, read the right way up: every vertex's place and uv one of the crate's;
  // stood on its base by its entry: half a metre up)
  const up = Float32Array.from(m.pos, (v, i) => (i % 3 === 1 ? v - 0.5 : v));
  for (let i = 0; i < m.pos.length / 3; i++) assert.ok(want.has(key(up, m.uv, i)), `vertex ${i}: ${key(up, m.uv, i)}`);
  // sculpted: its vertices keep their uv, split edges take their ends' (each twin its own)
  const Sc = new MeshSculpt(m);
  const nf = m.idx.length;
  Sc.begin();
  for (let k = 0; k < 40; k++) Sc.stroke({ kind: 'pull', radius: 0.4, strength: 0.9 }, { p: [0.5, 0.6, 0.1], n: [1, 0, 0] });
  Sc.end();
  assert.ok(m.idx.length > nf, 'faces split (made fine under the brush, then where it stretched them)');
  assert.equal(m.uv.length / 2, m.pos.length / 3, 'a uv a vertex after splitting');
  for (let i = 0; i < m.uv.length; i++) assert.ok(m.uv[i] >= -1e-6 && m.uv[i] <= 1 + 1e-6);
  // saved (designed now) and read back: the map in its .glb, the uv with it
  const E2 = await saveDesign(S, m, { entry: L.entry });
  assert.equal(E2.source, 'designed');
  // (but listed and labelled where it came from: not "Designed")
  const { categoryOf } = await import('../src/objects/library.js');
  assert.equal(E2.design.imported, 'crate.glb', 'its file kept');
  assert.equal(categoryOf(E2), 'Imported files');
  const L2 = await loadDesign(S, E2.id);
  assert.deepEqual([...L2.mesh.regions[0].map.data], [...png], 'the map kept in the .glb written');
  // (welded back: the twins that agree in place and uv one vertex; a box's corners may share both)
  assert.ok(L2.mesh.pos.length <= m.pos.length && L2.mesh.pos.length > m.pos.length * 0.8, 'its vertices back (welded)');
  assert.equal(L2.mesh.idx.length, m.idx.length, 'its faces');
  const u0 = new Set(Array.from({ length: m.pos.length / 3 }, (_, i) => key(m.pos, m.uv, i)));
  for (let i = 0; i < L2.mesh.pos.length / 3; i++) assert.ok(u0.has(key(L2.mesh.pos, L2.mesh.uv, i)), 'its uv as sculpted');
  // exported: the OBJ's .mtl names the map
  const { obj, mtl } = writeObj(L2.mesh, { name: 'crate' });
  assert.equal(Object.values(mtlMaps(mtl))[0], 'crate.png');
  assert.ok(obj.split('\n').some((l) => l.startsWith('vt ')));
  unregisterEntry(E2.id);
});
