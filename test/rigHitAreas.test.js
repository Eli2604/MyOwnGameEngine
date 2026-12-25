// FEAT-317: the Rig's View › Hit areas drawn for every kind: the soldier's on his bones, a dog's on its bones, the
// tank's (zones the kind's own drawing does not know) as one mesh per zone in its frame; one switch (the item's
// View › Zones), not hidden by Overlays › Boxes and not put back off when the view is applied again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { BONES, ZONES, showZones, figureZoneMeshes } = await import('../src/operator/rig.js');
const { creatureHitZones } = await import('../src/rig/creatureHitZones.js');
const { CREATURE_ZONES } = await import('../src/models/creatureZones.js');
const { buildDog, poseDog } = await import('../src/render/dogs.js');
const { zoneOverlay, zoneMeshesOf } = await import('../src/rig/zoneOverlay.js');
const { maskView } = await import('../src/rig/viewToggles.js');
const { RigBench } = await import('../src/rig/rigBench.js');

test('FEAT-317: the human: a mesh per hit zone on its bone, drawn over him when shown', () => {
  const bones = {};
  const root = new THREE.Group();
  for (const [name] of BONES) root.add((bones[name] = new THREE.Object3D()));
  const meshes = figureZoneMeshes(bones);
  assert.equal(meshes.length, ZONES.length, 'one per zone');
  assert.ok(meshes.every((m, i) => m.parent === bones[ZONES[i].bone] && m.isMesh && m.scale.x > 0 && m.userData.zone === ZONES[i]));
  showZones(true);
  assert.ok(meshes.every((m) => m.material.visible && m.material.depthTest === false), 'drawn, over his body');
  showZones(false);
  assert.ok(meshes.every((m) => !m.material.visible));
});

test('FEAT-317: a dog: a mesh per zone on its bones', () => {
  const F = buildDog('shepherd');
  const scene = new THREE.Scene();
  scene.add(F.group ?? F.root ?? F);
  poseDog(F, { anim: 'stand', speed: 0 }, 0, 0.05);
  scene.updateMatrixWorld(true);
  const Z = creatureHitZones(F, 0.6);
  const ks = new Set(Z.group.children.map((m) => m.userData.zone.k));
  for (const z of CREATURE_ZONES) if (z.k !== 'tail' || ks.has('tail')) assert.ok(ks.has(z.k), `${z.k} drawn`);
  assert.ok(Z.group.children.every((m) => m.isMesh && m.material.depthTest === false));
});

test('FEAT-317: the tank: a mesh per zone of its 📦 entry, in its frame', () => {
  const E = JSON.parse(fs.readFileSync(new URL('../public/library/objects/vehicles/military/tank/entry.json', import.meta.url), 'utf8'));
  assert.ok(E.hitZones.length >= 2);
  const O = zoneOverlay(E.hitZones);
  assert.equal(O.meshes.length, E.hitZones.length);
  const frame = new THREE.Group();
  frame.position.set(5, 0, 2);
  O.place(frame);
  O.group.updateMatrixWorld(true);
  const m = O.meshes[0];
  const w = m.getWorldPosition(new THREE.Vector3());
  assert.ok(Math.abs(w.x - (5 + E.hitZones[0].center[0])) < 1e-6, 'in its frame');
  assert.ok(Math.abs(m.scale.x - E.hitZones[0].size[0]) < 1e-6, 'its size');
  O.light(E.hitZones[1].id);
  assert.ok(O.meshes[1].material.opacity > O.meshes[0].material.opacity, 'the one lit');
  O.set([]);
  assert.equal(zoneMeshesOf(O.group).length, 0);
});

test('FEAT-317: the cause: Hit areas on is not hidden by Boxes off, and the view applied again keeps it on', () => {
  assert.equal(maskView({ zones: true, physics: true }, { boxes: false }).zones, true);
  const was = globalThis.document;
  const ctx = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, set fillStyle(v) {} };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  try {
    const scene = new THREE.Scene();
    const bench = new RigBench({ scene, camera: new THREE.PerspectiveCamera(), renderer: null });
    const root = new THREE.Group();
    scene.add(root);
    let own = null;
    bench.setTarget({ item: 'tank', kind: 'parts', root: () => root, ownZones: (on) => (own = on) });
    bench.setOverlays({ boxes: false, ik: true, bones: true });
    bench.setView({ zones: true });
    assert.equal(own, true, 'the figure’s own zones shown');
    bench.setOverlays({ boxes: true, ik: true, bones: true });
    assert.equal(own, true, 'an overlay switched: still on');
    bench.setZones([{ id: 'hull', name: 'Hull', shape: 'box', center: [0, 1, 0], size: [4, 1, 2] }, { id: 'turret', name: 'Turret', shape: 'sphere', center: [0, 2, 0], size: [1, 1, 1] }]);
    bench.update(1 / 30);
    assert.equal(bench.drawn().zones, 2, 'a mesh per zone drawn');
    assert.equal(zoneMeshesOf(bench.extra.group).length, 2);
  } finally {
    globalThis.document = was;
  }
});
