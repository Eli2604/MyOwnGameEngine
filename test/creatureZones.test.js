import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { creatureZoneAt, CREATURE_ZONES } = await import('../src/models/creatureZones.js');
const { creatureHitZones } = await import('../src/rig/creatureHitZones.js');
const { buildAnimal, poseAnimal } = await import('../src/render/animals.js');
const { buildDog, poseDog } = await import('../src/render/dogs.js');

// A four-legged creature's hit zones (models/creatureZones.js): one table, the simulation's and the Rig's.

test('a point on a creature finds its zone: the head forward and high, a leg low, nothing far off', () => {
  const at = [10, 0, 5], sh = 1.6, yaw = Math.PI / 2; // (a horse facing +x)
  assert.equal(creatureZoneAt([10 + 1.0 * sh, 1.05 * sh, 5], at, yaw, sh).k, 'head');
  assert.equal(creatureZoneAt([10 + 0.42 * sh, 0.62 * sh, 5.1], at, yaw, sh).k, 'heart');
  assert.equal(creatureZoneAt([10 - 0.42 * sh, 0.2 * sh, 5], at, yaw, sh).k, 'legs');
  assert.equal(creatureZoneAt([10 - 0.85 * sh, 0.78 * sh, 5], at, yaw, sh).k, 'tail');
  assert.equal(creatureZoneAt([10, 5 * sh, 5], at, yaw, sh), null);
  assert.ok(CREATURE_ZONES.find((z) => z.k === 'head').mult > CREATURE_ZONES.find((z) => z.k === 'legs').mult);
});

test('the Rig draws them on its bones (a horse, a cat, a dog): every zone placed, the head ball at its head, they follow its pose', () => {
  for (const [F, pose, sh] of [
    [buildAnimal('horse'), (F, t) => poseAnimal(F, { species: 'horse', anim: 'walk', speed: 1.5 }, t, 0.05), 1.6],
    [buildAnimal('cat'), (F, t) => poseAnimal(F, { species: 'cat', anim: 'walk', speed: 0.8 }, t, 0.05), 0.25],
    [buildDog('shepherd'), (F, t) => poseDog(F, { anim: 'walk', speed: 1.2 }, t, 0.05), 0.6],
  ]) {
    const scene = new THREE.Scene();
    scene.add(F.group ?? F.root ?? F);
    pose(F, 0);
    scene.updateMatrixWorld(true);
    const Z = creatureHitZones(F, sh);
    scene.add(Z.group);
    const ks = Z.zones.map((z) => z.k);
    for (const k of ['head', 'neck', 'heart', 'belly', 'haunch', 'legs']) assert.ok(ks.includes(k), `${k} placed`);
    const legs = Z.group.children.filter((m) => m.userData.zone.k === 'legs');
    assert.equal(legs.length, 4);
    const head = Z.group.children.find((m) => m.userData.zone.k === 'head').position.clone();
    const heart = Z.group.children.find((m) => m.userData.zone.k === 'heart').position;
    assert.ok(head.y > heart.y, 'the head over the heart');
    const leg0 = legs[0].position.clone();
    pose(F, 0.4);
    scene.updateMatrixWorld(true);
    Z.update();
    assert.ok(legs[0].position.distanceTo(leg0) > 1e-4, 'the leg ball moved with the leg');
    Z.dispose();
  }
});
