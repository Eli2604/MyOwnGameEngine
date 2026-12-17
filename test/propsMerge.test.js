import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { campPowerDrawing } from '../src/render/campPower.js';
import { PropsRenderer } from '../src/render/props.js';
import { countDraws } from '../src/render/mergeStatic.js';
import { loadObjectFiles, worldObjectFiles } from '../src/render/objectFiles.js';

// (the drones on their pads drawn from their file, read first as main.js does)
await loadObjectFiles(worldObjectFiles());

// campNight's draws cut (PLAN3 GK, ENG-90): the drone camp's and the solar park's parts and the deck's fittings
// merged into a mesh a material; what is lit, switched or turning kept as it was; the level of detail as before.

const camp = {
  type: 'droneCamp', p: [0, 0, 0], grid: 'camp', desk: [1, 0, 0], monitors: 6,
  pads: [[4, 0.12, 4], [-4, 0.12, 4], [4, 0.12, -4], [-4, 0.12, -4]], drones: 4, mast: [6, 0, -6],
  jammers: [{ p: [-6, 0, 6], kind: 'gnss' }, { p: [-6, 0, -6], kind: 'radio' }],
  lamps: [[-1.5, 5.2, -8], [-1.5, 5.2, 8], [7, 5.2, 0.2], [-8, 5.2, -2.6]], panel: [-1.2, 0, 3.4], ring: 9.6,
};
const meshes = (n) => {
  const out = [];
  n.traverse((o) => o.isMesh && out.push(o));
  return out;
};

test('the drone camp: ~a mesh a material, its lit parts as they were, its detail still hidden by the level', () => {
  const d = campPowerDrawing(camp, null);
  const all = meshes(d.group);
  const draws = countDraws(d.group);
  // (was 1 + 6×2 + 2 stands + 3 chair + 3 map + 4×2 lamps + 4×12 drones + 51 mast + 2×5 jammers = 138)
  assert.ok(draws < 50, `${draws} draws`);
  assert.ok(d.leds.length > 0, 'the drones drawn from their file, their lights');
  for (const m of [...d.screens, ...d.lamps, ...d.leds, ...d.jamLeds, d.beacon]) assert.ok(all.includes(m), 'a lit part kept, a mesh of its own');
  assert.ok(all.some((m) => m.userData.merged >= 10), 'the mast or the drones merged');
  // the level of detail: the detail and the fine parts still hidden as nodes
  d.level = 0;
  for (const o of d.detail) o.visible = false;
  for (const o of d.fine) o.visible = false;
  const far = countDraws(d.group);
  assert.ok(far < draws && far > 0, `far ${far} of ${draws}`);
  // the beacon still blinks on its own material
  d.world = { power: { camp: { ops: true, lights: true, night: true } } };
  d.update(0.3);
  assert.ok(d.beacon.material.emissiveIntensity > 0);
  assert.equal(d.lamps[0].material.emissiveIntensity, 3, 'the floodlights lit');
});

test('the deck’s fittings: a radar array and a mast a few draws, the array still turning', () => {
  const scene = new THREE.Scene();
  const R = new PropsRenderer(scene);
  R.world = { props: [] };
  R.drawings = [];
  R.lodItems = [];
  R.place({ type: 'radarArray', p: [0, 10, 0], w: 4, h: 1.6 });
  R.place({ type: 'mast', p: [5, 10, 0], h: 8 });
  R.place({ type: 'wires', p: [0, 0, 20], n: 4, w: 16 });
  const [radar, mast, wires] = R.group.children;
  assert.ok(countDraws(radar) <= 3, `radar ${countDraws(radar)} draws (was 10)`);
  assert.ok(countDraws(mast) <= 4, `mast ${countDraws(mast)} draws (was 41)`);
  assert.ok(countDraws(wires) <= 2, `wires ${countDraws(wires)} draws (was 12)`);
  const spin = R.spin[0].o;
  assert.ok(radar.children.includes(spin), 'the turning part kept as a node');
  assert.equal(meshes(spin).length, 2, 'its face and elements: a mesh a material, turning with it');
  const a = spin.rotation.y;
  R.update(0.5);
  assert.notEqual(spin.rotation.y, a, 'it turns');
  assert.ok(meshes(mast).every((m) => m.castShadow), 'the shadow kept');
});

test('a jet on a deck drawn beside you: a mesh a look of material, darkened as one by its char', async () => {
  const { VehicleRenderer } = await import('../src/render/vehicles.js');
  // (the jet drawn from its 📦 object's file: read first, as main.js does)
  const { loadObjectFiles } = await import('../src/render/objectFiles.js');
  await loadObjectFiles([(await import('../src/render/jetMesh.js')).JET_OBJECT]);
  const { sameLook } = await import('../src/render/mergeStatic.js');
  const w = { vehicles: [{ type: 'jet', base: [0, 0, 0], owner: 7, color: '#7a8590', rockets: 4 }], solidCount: 2, solids: [0, 1], owner: [7, 7], mat: [1, 1], char: [0, 0] };
  const draws = (merge) => {
    const g = new THREE.Group();
    const R = new VehicleRenderer(g);
    R.mergeParts = merge;
    R.setWorld(w);
    R.update(0);
    return { g, R, n: countDraws(g) };
  };
  const plain = draws(false), merged = draws(true);
  // (its file draws a mesh a region: ~30 where its builder drew ~50; merged, ~10)
  assert.ok(merged.n * 2.5 < plain.n && plain.n <= 34, `${merged.n} draws, ${plain.n} not merged`);
  // its char darkens every part
  w.char = [1, 1];
  merged.R.update(1);
  const cols = meshes(merged.g).filter((m) => m.visible && m.material.color && m.material.userData.base).map((m) => m.material.color.r / (m.material.userData.base.r || 1));
  assert.ok(cols.length && cols.every((k) => k < 0.25), 'darkened by its char');
  w.char = [0, 0];
  // two library materials alike look the same; another colour does not
  const { matUnique } = await import('../src/render/materials.js');
  const a = matUnique('paint', { color: 0x7a8590, rough: 0.6 }), b = matUnique('paint', { color: 0x7a8590, rough: 0.6 }), c = matUnique('paint', { color: 0x7a8591, rough: 0.6 });
  assert.equal(sameLook(a), sameLook(b));
  assert.notEqual(sameLook(a), sameLook(c));
});
