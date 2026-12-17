// FEAT-200 (PLAN3 GX): the world draws its vehicles from their 📦 objects' files, moved by their rig files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadObjectFiles, objectModel, objectFile, readObjectGlb } from '../src/render/objectFiles.js';
import { readObjectFiles, checkObjectFile, FILE_OBJECT_RECIPES } from '../src/objects/fileObjects.js';
import { rigsOfObject } from '../src/rig/rigFiles.js';
import { readFileSync } from 'node:fs';

const JET = 'example-jet-detailed';
await loadObjectFiles([JET, 'example-rocket-truck', 'example-tank']);

test('a file read once: a geometry a region (its own points and bounds), its look; its pieces by name', () => {
  const F = objectFile(JET);
  assert.ok(F.levels.length >= 2, 'its levels of detail read');
  const R = F.levels[0].regions;
  assert.ok(R.length > 10);
  assert.ok(R.every((r) => r.geometry.boundingSphere.radius > 0 && r.geometry.boundingSphere.radius < 12));
  assert.equal(F.pieceOf.get('Canopy'), 'Canopy');
  assert.equal(F.pieceOf.get('Rocket 3 2'), 'Rocket 3');
  // (a builder's look kept: its render/materials.js kind and options)
  assert.equal(R.find((r) => r.name === 'Fuselage').look.kind, 'paint');
  assert.equal(R.find((r) => r.name === 'Canopy').look.kind, 'glass');
});

test('a copy: pieces in their pivots (turning about the file’s hinge), levels, a tint, its own materials', () => {
  const M = objectModel(JET, { unique: true, apart: ['Wing L'], tint: { kind: 'paint', from: '#7a8590', to: '#3a5a3a' } });
  const canopy = M.nodes.get('canopy');
  assert.deepEqual(canopy.position.toArray(), [2.5, 2.33, 0]);
  assert.equal(M.pieces.get('Canopy').parent, canopy);
  // the canopy's glass stays where it is drawn at rest, and swings up about its back edge
  M.group.updateMatrixWorld(true);
  const box = () => new THREE.Box3().setFromObject(M.pieces.get('Canopy'));
  const b0 = box();
  assert.ok(b0.min.x > 2.3 && b0.max.x < 4.8, `${b0.min.x}..${b0.max.x}`);
  canopy.rotation.z = 0.6;
  M.group.updateMatrixWorld(true);
  assert.ok(box().max.y > b0.max.y + 0.3, 'swung up');
  // the paint tinted, the glass not; the wing's paint its own
  const wing = M.meshesOf('Wing L')[0].material, body = M.meshesOf('Fuselage')[0].material;
  assert.notEqual(wing, body);
  assert.ok(body.color.g > body.color.r, 'green paint');
  // its levels: fewer triangles, the merged one drawn whole
  const tris = () => {
    let n = 0;
    M.group.traverse((m) => m.isMesh && m.visible && m.parent.visible && (n += m.geometry.index.count / 3));
    return n;
  };
  const t0 = tris();
  M.setLevel(1);
  assert.ok(tris() < t0 * 0.6, 'level 1');
  M.setLevel(2);
  assert.ok(tris() < t0 * 0.2, 'level 2');
  assert.ok(M.pieces.get('(whole)'), 'its materials merged: drawn whole');
  M.setLevel(0);
  assert.equal(tris(), t0);
  M.dispose();
});

test('the jet as the world draws it: its parts, rockets, flaps and canopy from the file and its rig file', async () => {
  const { buildJetMesh, shadeJetPart } = await import('../src/render/jetMesh.js');
  const j = buildJetMesh('#7a8590', 4);
  assert.deepEqual(Object.keys(j.parts).sort(), ['engine', 'fin', 'tail', 'wingL', 'wingR']);
  assert.equal(j.racks.length, 8);
  assert.deepEqual(j.racks.map((r) => r.visible), [true, true, true, true, false, false, false, false]);
  assert.equal(j.flaps.length, 2);
  j.pose({ canopy: 1, flaps: 0.3 });
  assert.ok(Math.abs(j.model.nodes.get('canopy').rotation.z - 0.6632) < 1e-6);
  assert.equal(j.flaps[0].rotation.z, 0.3);
  // a wing hurt: its pieces (the wing and its flap) darken, the fuselage not
  const body = j.model.meshesOf('Fuselage')[0].material.color.r;
  shadeJetPart(j.parts.wingL, 1, 0.6);
  const [w] = j.model.meshesOf('Wing L');
  assert.ok(w.material.color.r < w.material.userData.base.r * 0.5);
  assert.equal(j.model.meshesOf('Fuselage')[0].material.color.r, body);
  j.parts.wingL.visible = false;
  assert.equal(j.model.pieces.get('Flap L').visible, false, 'its flap goes with it');
  j.dispose();
});

test('the rocket truck as the world draws it: the pod round and up on the file’s pivots, its tubes emptied, its wheels', async () => {
  const { buildRocketTruckMesh } = await import('../src/rig/rocketTruckMesh.js');
  const m = buildRocketTruckMesh({ bodyColor: '#806040' });
  const turntable = m.model.nodes.get('turntable'), cradle = m.model.nodes.get('cradle');
  assert.equal(cradle.parent, turntable, 'the cradle rides the turntable');
  assert.deepEqual(turntable.position.toArray(), [-1.9, 1.4, 0]);
  const box = new THREE.Box3().setFromObject(m.group);
  assert.ok(box.max.x - box.min.x > 6.5 && box.max.x - box.min.x < 7.5 && box.min.y > -0.05, 'in the car frame, on its wheels');
  m.animate({ rl: { pod: 0.5, el: 0.8, rockets: 4 }, spinR: 1, x: 0, y: 0, z: 5 }, 0);
  assert.deepEqual([turntable.rotation.y, cradle.rotation.z], [0.5, 0.8]);
  const tube = (k) => m.model.meshesOf(`Tube ${k}`)[0].material;
  assert.notEqual(tube(1), tube(3), 'two fired: their tubes emptied');
  assert.equal(tube(3), tube(6));
  const wheels = m.group.children.filter((n) => /^wheel/.test(n.name));
  assert.equal(wheels.length, 6);
  assert.ok(wheels.every((w) => w.rotation.z === -1));
  assert.ok(m.paint && m.paint.color.getHexString() !== '5e6448', 'its paint tinted');
  m.dispose();
});

test('the tank as the world draws it: turret, gun and recoil on the file’s pivots, its wheels and shoes running, the still track far off', async () => {
  const { buildTankMesh } = await import('../src/rig/tankMesh.js');
  const m = buildTankMesh({});
  assert.equal(m.gun.parent, m.turret, 'the gun rides the turret');
  assert.equal(m.trackWheels.length, 18, 'seven road wheels, a sprocket and an idler a side');
  assert.ok(m.trackWheels.every((w) => w.g.parent === m.group), 'the running gear off the springs');
  const box = new THREE.Box3().setFromObject(m.group);
  assert.ok(box.max.x - box.min.x > 9 && box.min.y > -0.05 && box.max.y < 3.2, 'in the car frame (the gun forward), on its tracks');
  m.animate({ td: { turret: 1, gunEl: 0.05, track: [0.7, 0.7] }, x: 0, y: 0, z: 5 }, 0);
  assert.equal(m.turret.rotation.y, 1, '(a big change set, not turned)');
  assert.ok(Math.abs(m.trackWheels[0].g.rotation.z + 0.7 / m.trackWheels[0].r) < 1e-9);
  assert.ok(m.shoes.visible && !m.model.pieces.get('Tracks').visible, 'near: the shoes run round');
  m.model.setLevel(1);
  assert.equal(m.model.level, 1);
  m.dispose();
});

test('the files that are their own source are good: valid, rigged, their levels made, in the index', async () => {
  const index = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8')).items;
  for (const R of FILE_OBJECT_RECIPES) {
    const { entry, files } = await readObjectFiles(R.id);
    assert.deepEqual(checkObjectFile(entry, files, { index, rigs: rigsOfObject(R.id) }), [], R.id);
  }
  // and a broken one is said
  const { entry, files } = await readObjectFiles(JET);
  const bad = checkObjectFile({ ...entry, pieces: [...entry.pieces, { name: 'Ghost', regions: [999] }] }, files.filter((f) => f.name !== 'lod2.glb'), { index: [] });
  assert.ok(bad.some((b) => /Ghost/.test(b)) && bad.some((b) => /lod2/.test(b)) && bad.some((b) => /index/.test(b)), bad.join('; '));
  assert.throws(() => readObjectGlb(new Uint8Array(8)));
});
