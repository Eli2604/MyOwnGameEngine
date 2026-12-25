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

/*
 * FEAT-304: no scene draws a coded car where a library one exists. Every car and SUV of every scene is drawn from
 * its 📦 file (public/library/objects/vehicles/…) standing too, its voxels hidden under it: before, a parked SUV
 * that never moved (rainyYard's) was drawn as its voxels' boxes.
 */
const SCENES = 'public/examples/scenes';
const objectsOf = (s) => s.scene?.objects ?? s.objects ?? [];

test('every car and SUV of every scene is drawn standing from a library file that exists', () => {
  const seen = [];
  for (const dir of fs.readdirSync(SCENES)) {
    const f = path.join(SCENES, dir, `${dir}.scene.json`);
    if (!fs.existsSync(f)) continue;
    const s = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const o of objectsOf(s)) {
      if (o.type !== 'car' && o.type !== 'suv') continue;
      const c = newCar(o.params ?? {}, { suv: o.type === 'suv', kind: o.type });
      const id = carFileOf(c);
      assert.ok(drawnStanding(c), `${dir}: its ${o.type} drawn from its file standing too`);
      assert.ok(fs.existsSync(`public/library/objects/${id}/entry.json`), `${dir}: its ${o.type}'s file ${id} in the library`);
      seen.push(`${dir}:${o.type}`);
    }
  }
  assert.ok(seen.includes('rainyYard:suv'), 'rainyYard\'s SUV among them');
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
