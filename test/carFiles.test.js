import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { newCar, initCars } from '../src/sim/cars.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { CarRenderer, drawnStanding, carFileOf } from '../src/render/cars.js';
import { SUV_OBJECT } from '../src/rig/suvMesh.js';
import { TANK_OBJECT } from '../src/rig/tankMesh.js';
import { ROCKET_TRUCK_OBJECT } from '../src/rig/rocketTruckMesh.js';
import { BIKE_OBJECTS } from '../src/rig/motorcycleMesh.js';
import { VEHICLE_TYPES } from '../src/sim/cars.js';

/*
 * FEAT-304: no scene draws a coded car where a library one exists. Every car and SUV of every scene is drawn from
 * its 📦 file (public/library/objects/vehicles/…) standing too, its voxels hidden under it: before, a parked SUV
 * that never moved (rainyYard's) was drawn as its voxels' boxes.
 */
const SCENES = 'public/examples/scenes';
const objectsOf = (s) => s.scene?.objects ?? s.objects ?? [];

test('every vehicle of every scene (car, SUV, tank, rocket truck, bike) is drawn standing from a library file that exists', () => {
  const seen = [];
  for (const dir of fs.readdirSync(SCENES)) {
    const f = path.join(SCENES, dir, `${dir}.scene.json`);
    if (!fs.existsSync(f)) continue;
    const s = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const o of objectsOf(s)) {
      if (!VEHICLE_TYPES.includes(o.type)) continue;
      const c = newCar(o.params ?? {}, { suv: o.type === 'suv', kind: o.type });
      const id = carFileOf(c);
      assert.ok(drawnStanding(c), `${dir}: its ${o.type} drawn from its file standing too`);
      assert.ok(fs.existsSync(`public/library/objects/${id}/entry.json`), `${dir}: its ${o.type}'s file ${id} in the library`);
      seen.push(`${dir}:${o.type}`);
    }
  }
  assert.ok(seen.includes('rainyYard:suv'), 'rainyYard\'s SUV among them');
  for (const v of ['armourRange:tank', 'armourRange:rocketTruck', 'motocross:motorcycle']) assert.ok(seen.includes(v), `${v} among them`);
});

test('a parked SUV that never moved is drawn from its file, its voxels hidden under it; gone, they are shown again', async () => {
  await loadObjectFiles([SUV_OBJECT]);
  const sim = createSimulation({ world: { size: [40, 5, 12], h: 0.2 }, weather: { ambient: 15, windSpeed: 0 }, objects: [{ type: 'suv', params: { side: 'blue', crewMen: 0 }, x: 6, z: 6, rotation: 0 }] });
  const w = sim.world;
  const c = initCars(w)[0];
  assert.equal(c.spec?.dyn, 'multibody');
  const R = new CarRenderer(new THREE.Group());
  R.setWorld(w);
  R.update(0);
  const m = R.items.get(c);
  assert.ok(m && !m.shaped, 'standing: its mesh from luxury-suv');
  if (w.listDirty) w.rebuildLists();
  const cells = [];
  for (let k = 0; k < w.solidCount; k++) if (w.owner[w.solids[k]] === c.owner) cells.push(w.solids[k]);
  assert.ok(cells.length > 50 && cells.every((i) => w.flags[i] & F_HIDDEN), 'its voxels hidden under it');
  assert.ok(Math.abs(m.group.position.x - c.x) < 1e-9 && Math.abs(m.group.position.z - c.z) < 1e-9);
  R.drop(c, m);
  assert.ok(cells.every((i) => !(w.flags[i] & F_HIDDEN)), 'its mesh gone: its voxels drawn again');
});

/*
 * FEAT-304 (WP-CARS3): a tank, a rocket truck, a motorcycle and a bicycle that never moved were drawn as their voxels' boxes
 * while the world was held (the editor's stage modes: no step takes their voxels up as their bodies, sim/cars.js stepCars):
 * armourRange's tank and rocket truck, motocross's parked bike. Now drawn from their library files standing too, their
 * voxels hidden under them; once the world steps, the same mesh drawn on, its body moving as before.
 */
const held = [
  ['tank', {}, TANK_OBJECT],
  ['rocketTruck', { fireEvery: 0 }, ROCKET_TRUCK_OBJECT],
  ['motorcycle', { kind: 'motorcycle' }, BIKE_OBJECTS.motorcycle],
  ['motorcycle', { kind: 'bicycle' }, BIKE_OBJECTS.bicycle],
];
for (const [type, params, file] of held)
  test(`a ${params.kind ?? type} that never moved is drawn from ${file}, its voxels hidden under it; stepped, the same mesh drawn on`, async () => {
    await loadObjectFiles([file]);
    const sim = createSimulation({ world: { size: [40, 6, 16], h: 0.2 }, weather: { ambient: 15, windSpeed: 0 }, objects: [{ type, params, x: 10, z: 8, rotation: 0 }] });
    const w = sim.world;
    const c = initCars(w)[0];
    assert.equal(carFileOf(c), file);
    assert.ok(drawnStanding(c));
    const R = new CarRenderer(new THREE.Group());
    R.setWorld(w);
    R.update(0);
    const m = R.items.get(c);
    assert.ok(m && !m.shaped && !c.body, 'held: its mesh from its file, no body yet');
    if (w.listDirty) w.rebuildLists();
    const cells = [];
    for (let k = 0; k < w.solidCount; k++) if (w.owner[w.solids[k]] === c.owner) cells.push(w.solids[k]);
    assert.ok(cells.length > 10 && cells.every((i) => w.flags[i] & F_HIDDEN), 'its voxels hidden under it');
    sim.step(sim.dt);
    R.update(sim.dt);
    assert.ok(c.body?.hidden, 'stepped: its voxels its hidden body (sim/cars.js stepCars)');
    assert.equal(R.items.get(c), m, 'the same mesh drawn on');
  });
