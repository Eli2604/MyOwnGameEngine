import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { fireGun, TANK } from '../src/sim/tankDynamics.js';
import { rippleAt, POD, podAim, rocketRange } from '../src/sim/launchers.js';

function range(objects, size = [90, 10, 60]) {
  const sim = createSimulation({ world: { size, h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, objects });
  sim.step(sim.dt);
  return sim;
}
const run = (sim, s) => {
  for (let k = 0; k < s / sim.dt; k++) sim.step(sim.dt);
};
const solid = (w, x0, x1, y0, y1, z0, z1) => {
  let n = 0;
  for (let x = x0; x < x1; x += w.h) for (let y = y0; y < y1; y += w.h) for (let z = z0; z < z1; z += w.h) if (w.mat[w.voxelAt(x, y, z)]) n++;
  return n;
};

test('the tank on its tracks: it gets going, tops out, turns on the spot', () => {
  const sim = range([{ type: 'tank', params: {}, x: 10, z: 30, y: 'auto' }], [200, 10, 60]);
  const c = sim.world.cars[0];
  assert.equal(c.spec.dyn, 'tracked');
  c.player = true;
  c.input = { throttle: 1, brake: 0, steer: 0 };
  run(sim, 6);
  const kmh6 = c.u * 3.6;
  assert.ok(kmh6 > 25 && kmh6 < 50, `6 s: ${kmh6.toFixed(0)} km/h`);
  run(sim, 14);
  assert.ok(c.u * 3.6 <= 70.5, `tops out (${(c.u * 3.6).toFixed(0)} km/h)`);
  // to a stop, then a pivot
  c.input = { throttle: 0, brake: 1, steer: 0 };
  while (c.u > 0.1) sim.step(sim.dt);
  c.input = { throttle: 0, brake: 0, steer: 1 };
  const y0 = c.yaw, x0 = c.x;
  run(sim, 5);
  assert.ok(Math.abs(c.yaw - y0) > 1.5, `turned ${(((c.yaw - y0) * 180) / Math.PI).toFixed(0)}° on the spot`);
  assert.ok(Math.abs(c.x - x0) < 1, 'without going anywhere');
});

test('62 t through a brick wall: it crushes it and goes on; the gun fires, its shell bursts in what it hits', () => {
  const sim = range([
    { type: 'tank', params: {}, x: 10, z: 30, y: 'auto' },
    { type: 'wall', params: { length: 6, height: 2, thickness: 0.4, material: 'brick' }, x: 40, z: 30, y: 'auto', rotation: 90 },
    { type: 'wall', params: { length: 6, height: 3, thickness: 1, material: 'concrete' }, x: 80, z: 12, y: 'auto', rotation: 90 },
  ]);
  const w = sim.world, c = w.cars[0];
  c.player = true;
  c.input = { throttle: 1, brake: 0, steer: 0 };
  run(sim, 8);
  assert.ok(c.x > 48, `through the wall (x ${c.x.toFixed(1)})`);
  assert.ok(c.damage < 0.2, 'hardly marked');
  c.input = { throttle: 0, brake: 1, steer: 0 };
  run(sim, 4);
  // the turret round to the bunker, the gun fired
  const before = solid(w, 79, 81.5, 0.3, 3, 9, 15);
  const target = [80, 1.5, 12];
  for (let k = 0; k < 200; k++) {
    const rel = Math.atan2(-(target[2] - c.z), target[0] - c.x) - c.yaw - c.td.turret;
    c.td.turretIn = Math.max(-1, Math.min(1, rel * 4));
    sim.step(sim.dt);
  }
  c.td.turretIn = 0;
  const r = fireGun(sim, c);
  assert.ok(r?.round, 'it fired');
  // (its round flies, sim/tankGun.js: at 70 m it is there within the step)
  run(sim, 1);
  const hit = r.round.shot.hitAt;
  assert.ok(hit, 'it hit');
  assert.ok(Math.hypot(hit[0] - 80, hit[2] - 12) < 3, `on the bunker (${hit.map((v) => v.toFixed(1))})`);
  assert.ok(solid(w, 79, 81.5, 0.3, 3, 9, 15) < before, 'the shell broke its wall');
  assert.equal(fireGun(sim, c), null, `loading (${TANK.reload} s)`);
});

test('the rocket truck: the pod laid, a ripple of six, one after another', () => {
  const sim = range([{ type: 'rocketTruck', params: {}, x: 15, z: 30, y: 'auto' }], [90, 10, 60]);
  const w = sim.world, c = w.cars[0];
  assert.ok(c.rl);
  assert.ok(rippleAt(c, [c.x + 200, c.y, c.z - 60]));
  const times = [];
  let maxEl = 0;
  for (let k = 0; k < 30 / sim.dt; k++) {
    sim.step(sim.dt);
    maxEl = Math.max(maxEl, c.rl.el);
    for (const e of w.events) if (e.type === 'rocketLaunch' && !times.includes(e.time)) times.push(e.time);
    w.events.length = 0;
  }
  assert.equal(times.length, POD.rockets, `six (${times.length})`);
  for (let k = 1; k < times.length; k++) assert.ok(times[k] - times[k - 1] >= POD.rate - 0.25, 'one after another');
  // (raised to what its rockets' flight needs for 200 m and 60 m across: low, they are fast; down again after)
  const want = podAim(c, [c.x + 200, c.y, c.z - 60]).el;
  assert.ok(want > 0.01 && maxEl >= want - 0.01, `the pod raised (${maxEl.toFixed(3)} for ${want.toFixed(3)})`);
  assert.ok(Math.abs(rocketRange(want, 3.6) - Math.hypot(200, 60)) < 3, 'that elevation puts them there');
  assert.ok(Math.abs(c.rl.pod) > 0.1, 'and turned to its aim');
  assert.equal(c.rl.rockets, 0);
});

test('the naval launcher: a missile out of each canister in turn, at its angle', () => {
  const sim = range([{ type: 'navalLauncher', params: { every: 4 }, x: 20, z: 20, y: 'auto' }]);
  const w = sim.world;
  let launches = 0, missile = null;
  for (let k = 0; k < 24 / sim.dt; k++) {
    sim.step(sim.dt);
    for (const e of w.events) if (e.type === 'missileLaunch') launches++;
    w.events.length = 0;
    missile ??= w.projectiles.find((g) => g.missile);
  }
  assert.equal(launches, 4, 'its four canisters');
  assert.equal(w.navalLaunchers[0].left, 0);
  assert.ok(missile, 'a missile flew');
});
