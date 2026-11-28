import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ModelStore } from '../src/editor/modelStore.js';
import { unregisterEntry } from '../src/models/modelLibrary.js';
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
