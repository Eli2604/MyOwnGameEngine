import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { deriveWeather } from '../src/sim/weather.js';
import { startEngine, setMode, carToWorld } from '../src/sim/carPhysics.js';
import { smoothGround } from '../src/sim/cars.js';
import { wheelLift } from '../src/render/cars.js';
import { CLIMB } from '../src/sim/tankCrush.js';
import { houseFileFor } from '../src/models/houseGenerator.js';

/**
 * One engine for every vehicle (PLAN3 DV): the same collision, damage and ground contact for a car
 * on the rigid-body core, the SUV, a tank, whatever scene they are in (docs/engine/vehicles.md "One
 * vehicle physics path").
 */
const LONG = { timeout: 10 * 60 * 1000 };
const FRAME = 1 / 60;

/** A scene, its motion stepped only (the heat and the air are not what these are about). */
function scene(desc) {
  const sim = createSimulation({ weather: { windSpeed: 0 }, noFire: true, ...desc });
  sim.step(sim.dt);
  const D = deriveWeather(sim.weather);
  const run = (s, each) => {
    for (let t = 0; t < s; t += FRAME) {
      sim.motionStep(FRAME, D);
      sim.world.time += FRAME;
      each?.();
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
const crashes = (w) => w.events.filter((e) => e.type === 'crash');
/** The voxels of an object (its owner) in the cells it was built in, now. */
function cellsOf(w, owner) {
  const out = [];
  for (let k = 0; k < w.solidCount; k++) if (w.owner[w.solids[k]] === owner && w.mat[w.solids[k]]) out.push(w.solids[k]);
  return out;
}

test('two cars head on: they meet (no passing through), crumple, are damaged and stop', LONG, () => {
  const { w, run } = scene({
    world: { size: [60, 4, 12], h: 0.25, ground: 'soil' },
    objects: [
      { type: 'car', params: { bodyColor: '#7a1d1d' }, x: 15, z: 6, rotation: 0 },
      { type: 'car', params: { bodyColor: '#2f5fa8' }, x: 45, z: 6, rotation: 180 },
    ],
  });
  const [a, b] = w.cars;
  let gap = Infinity;
  run(5, () => {
    drive(a, 0.9);
    drive(b, 0.9);
    gap = Math.min(gap, Math.abs(b.x - a.x));
  });
  assert.ok(gap > (a.spec.L + b.spec.L) / 2 - 1.2, `they did not pass through each other (closest ${gap.toFixed(2)} m)`);
  for (const c of [a, b]) {
    assert.ok(c.wreck?.crush > 0.05, `${c.params.bodyColor} crumpled (${c.wreck?.crush})`);
    assert.ok(c.damage > 0.02, `${c.params.bodyColor} damaged (${c.damage.toFixed(3)})`);
  }
  assert.ok(crashes(w).length >= 2, 'a crash each');
  assert.ok(b.x > a.x, 'still on their own sides');
});

test('a car on the core into a parked SUV (its own model): it does not pass through, both are hurt', LONG, () => {
  const { w, run } = scene({
    world: { size: [60, 4, 12], h: 0.25, ground: 'soil' },
    objects: [
      { type: 'car', params: { bodyColor: '#7a1d1d' }, x: 12, z: 6, rotation: 0 },
      { type: 'suv', params: {}, x: 32, z: 6, y: 'auto', rotation: 90 },
    ],
  });
  const car = w.cars.find((c) => !c.spec.dyn);
  const suv = w.cars.find((c) => c.spec.dyn === 'multibody');
  const x0 = suv.x, z0 = suv.z;
  let gap = Infinity;
  run(5, () => {
    drive(car, 1);
    gap = Math.min(gap, suv.x - car.x);
  });
  assert.ok(gap > car.spec.L / 2 + suv.spec.W / 2 - 1.2, `the car stopped at the SUV's side (closest ${gap.toFixed(2)} m)`);
  assert.ok(car.damage > 0.01 && suv.damage > 0.005, `both damaged (${car.damage.toFixed(3)}, ${suv.damage.toFixed(3)})`);
  assert.ok(Math.hypot(suv.x - x0, suv.z - z0) > 0.05, 'the SUV shoved');
});

test('a car into a concrete parapet: the car crumples, the parapet is broken where it struck', LONG, () => {
  const { w, run } = scene({
    world: { size: [60, 4, 12], h: 0.25, ground: 'soil' },
    objects: [
      { type: 'car', params: { bodyColor: '#2f5fa8' }, x: 8, z: 6, rotation: 0 },
      { type: 'wall', params: { length: 6, height: 0.9, thickness: 0.3, material: 'concrete' }, x: 40, z: 6, y: 'auto', rotation: 90 },
    ],
  });
  const c = w.cars[0];
  const k = w.objectTree.findIndex((e) => e?.rec?.type === 'wall');
  const before = cellsOf(w, k);
  run(6, () => drive(c, 1));
  const left = before.filter((i) => w.owner[i] === k && w.mat[i]).length;
  assert.ok(crashes(w).some((e) => e.dv > 8), `a hard crash (${crashes(w).map((e) => e.dv.toFixed(1))})`);
  assert.ok(c.wreck?.crush > 0.2, `the car crumpled (${c.wreck?.crush})`);
  assert.ok(left < before.length - 3, `the parapet broken (${before.length} → ${left} voxels)`);
  assert.ok(left > before.length * 0.6, 'not all of it');
});

test('no vehicle sinks into the road: the wheels are drawn where the tyres meet it, braking hard on the springs', LONG, () => {
  const { w, run } = scene({
    world: { size: [80, 4, 12], h: 0.25, ground: 'soil' },
    objects: [{ type: 'car', params: { bodyColor: '#e8e8e4', length: 5.5, width: 2.1, height: 2.6, mass: 2200, cargo: 900 }, x: 8, z: 6, rotation: 0 }],
  });
  const c = w.cars[0];
  let worstBody = 0, worstDrawn = 0, braking = false;
  run(9, () => {
    if (c.u > 16) braking = true;
    if (braking) c.input = { throttle: 0, brake: 1, steer: 0 };
    else drive(c, 1);
    const S = c.spec;
    [[S.wheelX, -S.track / 2], [S.wheelX, S.track / 2], [-S.wheelX, -S.track / 2], [-S.wheelX, S.track / 2]].forEach(([lx, lz], q) => {
      const p = carToWorld(c, [lx, 0, lz]);
      const g = smoothGround(w, p[0], p[2], c.y + 1);
      if (!g) return;
      worstBody = Math.min(worstBody, p[1] - g.y);
      worstDrawn = Math.min(worstDrawn, p[1] + wheelLift(c.core.wheels[q].gap) - g.y);
    });
  });
  assert.ok(braking, 'it got up to speed and braked');
  assert.ok(worstBody < -0.02, `the chassis dips on its springs (${worstBody.toFixed(3)} m)`);
  // (the soil gives a few centimetres under a loaded tyre: its rut, sim/groundContact.js)
  assert.ok(worstDrawn > -0.06, `the wheels drawn on the road, not in it (${worstDrawn.toFixed(3)} m)`);
});

test('a car crushed under a tank: one flattened body, nothing of it left in the air; the walls it broke stay broken', LONG, () => {
  const { w, run } = scene({
    world: { size: [70, 10, 30], h: 1, ground: 'soil' },
    objects: [
      { type: 'tank', params: {}, x: 8, z: 15, y: 'auto' },
      { type: 'car', params: { bodyColor: '#7a8a96' }, x: 24, z: 15, rotation: 90 },
      { type: 'wall', params: { length: 6, height: 2, thickness: 0.4, material: 'brick' }, x: 45, z: 15, y: 'auto', rotation: 90 },
    ],
  });
  const t = w.cars.find((c) => c.spec.tracked);
  const car = w.cars.find((c) => c !== t);
  const k = w.objectTree.findIndex((e) => e?.rec?.type === 'wall');
  const before = cellsOf(w, k);
  const standing = () => before.filter((i) => w.owner[i] === k && w.mat[i]).length;
  let least = before.length, back = 0;
  run(14, () => {
    drive(t, 0.5);
    const n = standing();
    if (n > least) back = Math.max(back, n - least);
    least = Math.min(least, n);
  });
  assert.ok(car.crushed?.flat > 0.5, `crushed flat (${JSON.stringify(car.crushed)})`);
  // its own voxels: none flying, none left lying apart from it
  assert.ok(!w.debris.some((d) => d.owner === car.owner), 'none of its voxels thrown loose');
  for (const q of w.carParts ?? []) assert.ok(q.p[1] < (car.y ?? 0) + 0.6, `a part of it at ${q.p.map((v) => v.toFixed(1))} lies on the ground`);
  // the wall: broken out, and what broke never came back into its cells
  assert.ok(t.x > 47, `the tank went through the wall (x ${t.x.toFixed(1)})`);
  assert.ok(least < before.length * 0.8, `the wall broken (${before.length} → ${least})`);
  assert.ok(back <= 1, `its broken pieces did not come back into the wall (${back})`);
});

/** A tank driven straight at a house (its file written by the house generator: PLAN3 HI): how far it got, and the house. */
async function throughHouse(params) {
  const file = await houseFileFor({ width: 7, depth: 5, storeys: 1, roofMaterial: 'tiles', windowsPerSide: 2, furnished: true, chimney: false, ...params });
  const { w, run } = scene({
    world: { size: [70, 10, 30], h: 1, ground: 'soil' },
    objects: [
      { type: 'tank', params: {}, x: 8, z: 15, y: 'auto' },
      { type: 'house', params: { file }, x: 32, z: 15, y: 'auto', rotation: 0 },
    ],
  });
  const t = w.cars[0];
  const k = w.objectTree.findIndex((e) => e?.rec?.type === 'house');
  const cells0 = cellsOf(w, k);
  const n0 = cells0.length;
  let minU = Infinity, maxY = 0, u0 = 0;
  run(16, () => {
    drive(t, 0.6);
    if (t.x > 18 && t.x < 24) u0 = Math.max(u0, t.u);
    if (t.x > 26 && t.x < 38) minU = Math.min(minU, t.u);
    maxY = Math.max(maxY, t.y);
  });
  return { t, n0, n: cells0.filter((i) => w.owner[i] === k && w.mat[i]).length, minU, u0, maxY, w };
}

test('a tank drives through a light brick house: its walls broken out, the roof down, slowed and riding over the rubble', LONG, async () => {
  const { t, n0, n, minU, u0, maxY } = await throughHouse({ wallMaterial: 'brick', wallThickness: 0.25 });
  assert.ok(t.x > 42, `through it and out the far side (x ${t.x.toFixed(1)}, ${t.td.blocked ? 'blocked' : ''})`);
  assert.ok(t.td.rammed > 10, `walls broken out (${t.td.rammed} voxels)`);
  assert.ok(n < n0 * 0.85, `the house came down round it (${n0} → ${n})`);
  assert.ok(minU < 0.75 * u0, `slowed by what it pushed (${u0.toFixed(2)} → ${minU.toFixed(2)} m/s)`);
  // (over the rubble and what stood inside its back wall, on this 1 m grid: since PLAN3 HI the house's
  // file has its window frames (uPVC), curtains and sofa, each a whole voxel here, and the tank's back
  // rides up on what is left of them in a heap (3.9 m; 2.8 m before HI); not up its walls as a stair
  // to the roof: 8.75 m before PLAN3 DC)
  assert.ok(maxY < 0.97 + 3 * CLIMB + 0.3, `riding over the rubble, not up its walls (${maxY.toFixed(2)})`);
});

test('a tank is stopped by a heavy concrete house', LONG, async () => {
  const { t } = await throughHouse({ wallMaterial: 'concrete', wallThickness: 0.5, width: 9, depth: 7, storeys: 2 });
  assert.ok(t.td.blocked, 'blocked at its wall');
  assert.ok(t.x < 30, `it stalled at the wall (x ${t.x.toFixed(1)})`);
});
