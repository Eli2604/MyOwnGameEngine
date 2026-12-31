// FEAT-201 (PLAN3 GX): the vehicles' hand-coded rams run as scenes, their results recorded: a car into a garden
// wall (sim/cars.js rammed), a tank through a light brick house and stopped by a heavy concrete one, a tank over a
// car and through a brick wall (sim/tankCrush.js). test/vehicleForces.test.js runs the same scenes after the rams
// moved onto the rig files' contacts and force tracks (public/examples/rigs/vehicle.rig.json, tank.rig.json) and
// compares with test/fixtures/vehicleForcesGolden.json, recorded from the old code
// (`node test/vehicleForcesGolden.mjs --write` before the move). Re-recorded 2026-12-23 (WP-219) from the rig files' rams
// after two deliberate changes outside them: a structure standing as built in its spans (HJ, b67ecb3b: more of the
// houses stands) and a tyre's or a track's tread pressed by the vehicle's mass (a15a852e: the car's rut, a few mm).
// Re-recorded 2026-12-25 (WP-BREAK2, FEAT-363 stage 2): brickHouse only, the tank's punch through the house's boards
// by the rule's tough kind (a board bends and splinters: ε 0.12, band 0.1 m, failure.json kinds; was the brittle 0.06 ·
// 0.15), and the board's pieces pushed on ahead of the tank (thrown at 2–2.5× its speed, not left to fall back into
// the hole): the same 128 voxels standing, others of them; the tank 20 µm short of the world's edge.
// Re-recorded 2026-12-26 (WP-STUDS2, FEAT-363): brickHouse only, a sheet's rim each piece's own and no longer than
// where it holds on (sim/crush.js rimOf: the house's board's edges against nothing cost nothing to tear): the same
// 128 voxels standing, others of them.
import { houseFileFor } from '../src/world/gen/building/houseGenerator.js';
import { writeFileSync } from 'node:fs';
import { createSimulation } from '../src/sim/createSimulation.js';
import { deriveWeather } from '../src/sim/weather.js';
import { startEngine, setMode } from '../src/sim/carPhysics.js';
import { F_FALLING } from '../src/sim/world.js';

const FRAME = 1 / 60;
const r6 = (x) => (typeof x === 'number' ? +x.toPrecision(9) : x);
const round = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? r6(v) : v)));

function scene(desc) {
  const sim = createSimulation({ weather: { windSpeed: 0 }, noFire: true, ...desc });
  sim.step(sim.dt);
  const D = deriveWeather(sim.weather);
  const run = (s, each) => {
    for (let t = 0; t < s; t += FRAME) {
      each?.();
      sim.motionStep(FRAME, D);
      sim.world.time += FRAME;
    }
  };
  return { sim, w: sim.world, run };
}
const drive = (c, throttle = 1) => {
  c.player = true;
  if (!c.running) startEngine(c);
  setMode(c, 'D');
  c.input = { throttle, brake: 0, steer: 0 };
};
/** What is built, a fingerprint: the voxels standing, their stuff, their cracks. */
function built(w) {
  let n = 0, h = 0, crack = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] < 0 || w.flags[i] & F_FALLING) continue;
    n++;
    h = (h + w.mat[i] * ((i % 9973) + 1)) % 1e9;
    crack += w.crack[i] ?? 0;
  }
  return { n, h, crack };
}
const car = (c) => ({ x: c.x, z: c.z, u: c.u ?? 0, damage: c.damage, rammed: c.td?.rammed ?? 0, blocked: !!c.td?.blocked, flat: c.crushed?.flat ?? 0 });

function gardenWall() {
  const { w, run } = scene({
    world: { size: [60, 6, 14], h: 0.25, ground: 'soil' },
    objects: [
      { type: 'car', params: {}, x: 12, z: 7, rotation: 0 },
      { type: 'wall', params: { length: 6, height: 1.2, thickness: 0.25, material: 'brick' }, x: 36, z: 7, y: 'auto', rotation: 90 },
    ],
  });
  const c = w.cars[0];
  run(6, () => drive(c, 1));
  return { car: car(c), built: built(w), crashes: w.events.filter((e) => e.type === 'crash').length };
}
// (the houses' files written by the house generator, kept in memory: PLAN3 HI; the generator is not seeded, its files the same each time)
const HOUSE = (params) => houseFileFor({ width: 7, depth: 5, storeys: 1, roofMaterial: 'tiles', windowsPerSide: 2, furnished: true, chimney: false, ...params });
const HOUSES = { brick: await HOUSE({ wallMaterial: 'brick', wallThickness: 0.25 }), concrete: await HOUSE({ wallMaterial: 'concrete', wallThickness: 0.5, width: 9, depth: 7, storeys: 2 }) };
function throughHouse(file) {
  const { w, run } = scene({
    world: { size: [70, 10, 30], h: 1, ground: 'soil' },
    objects: [
      { type: 'tank', params: {}, x: 8, z: 15, y: 'auto' },
      { type: 'house', params: { file }, x: 32, z: 15, y: 'auto', rotation: 0 },
    ],
  });
  const t = w.cars[0];
  run(16, () => drive(t, 0.6));
  return { tank: car(t), built: built(w) };
}
function overCar() {
  const { w, run } = scene({
    world: { size: [70, 10, 30], h: 1, ground: 'soil' },
    objects: [
      { type: 'tank', params: {}, x: 8, z: 15, y: 'auto' },
      { type: 'car', params: { bodyColor: '#7a8a96' }, x: 24, z: 15, rotation: 90 },
      { type: 'wall', params: { length: 6, height: 2, thickness: 0.4, material: 'brick' }, x: 45, z: 15, y: 'auto', rotation: 90 },
    ],
  });
  const t = w.cars.find((c) => c.spec.tracked), c = w.cars.find((q) => q !== t);
  run(14, () => drive(t, 0.5));
  return { tank: car(t), car: car(c), built: built(w) };
}

export function capture() {
  return round({
    gardenWall: gardenWall(),
    brickHouse: throughHouse(HOUSES.brick),
    concreteHouse: throughHouse(HOUSES.concrete),
    overCar: overCar(),
  });
}

if (process.argv.includes('--write')) {
  const G = capture();
  writeFileSync(new URL('./fixtures/vehicleForcesGolden.json', import.meta.url), JSON.stringify(G, null, 1) + '\n');
  console.log('written', JSON.stringify(G));
} else if (process.argv[1]?.endsWith('vehicleForcesGolden.mjs')) {
  console.log(JSON.stringify(capture(), null, 1));
}
