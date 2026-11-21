import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { deriveWeather } from '../src/sim/weather.js';
import { initCars, boardCar, stepCars } from '../src/sim/cars.js';
import { startEngine, setMode } from '../src/sim/carPhysics.js';
import { driveTo } from '../src/ai/carDriver.js';
import { stepOccupants, EJECT_DV } from '../src/sim/occupants.js';
import { stepThrownMen } from '../src/sim/thrown.js';
import { crashDamage, CRASH_HARM } from '../src/sim/suvParts.js';

/**
 * Crashes (sim/occupants.js crashWatch, sim/suvParts.js crashDamage): the SUV track's ram into the
 * wall as the browser runs it (a step a frame, 1/60 s: the crash's pulse over several steps), a
 * light bump, the belted, a tank.
 */
const LONG = { timeout: 10 * 60 * 1000 };
const FRAME = 1 / 60;

test('the SUV track: the ram into the wall throws the unbelted driver out through the windscreen, kills the engine', LONG, () => {
  const sim = createSimulation(cloneScene(SCENARIOS.suvTrack));
  const w = sim.world;
  const D = deriveWeather(sim.weather);
  // (what moves only, a step a frame as in the browser: the heat and the air are not what this is about)
  const step = () => {
    sim.motionStep(FRAME, D);
    w.time += FRAME;
  };
  const events = [];
  let crash = null;
  while (w.time < 40 && !crash) {
    step();
    for (const e of w.events.splice(0)) {
      events.push(e);
      if (e.type === 'crash' && e.dv >= EJECT_DV) crash = e;
    }
  }
  assert.ok(crash, `a hard crash (${events.filter((e) => e.type === 'crash').map((e) => e.dv.toFixed(1)).join(', ') || 'none'})`);
  // (at the speed its ram waypoint asks for, 16 m/s: it no longer eases off for its line in)
  assert.ok(crash.u0 > 14, `into the wall at ${crash.u0.toFixed(1)} m/s`);
  const c = w.cars[0];
  const m = w.enemies.find((e) => e.ejected || e.thrown) ?? w.enemies[0];
  assert.ok(w.events.concat(events).some((e) => e.type === 'ejected') || m.ejected, 'the driver thrown out');
  assert.ok(!c.seats.some((s) => s.who === m), 'not in his seat');
  assert.equal(c.windscreen, 'shattered');
  assert.ok(m.body?.bones && !m.body.still, 'a ragdoll as he flies (sim/bodyRagdoll.js)');
  assert.ok(c.wreck?.engine && c.dead && !c.running, `the engine dead (${JSON.stringify(c.wreck && { crush: c.wreck.crush, wheels: c.wreck.wheels })})`);
  // he comes down, outside it; the car stays where it stopped
  const at = [c.x, c.z];
  for (let t = 0; t < 6; t += FRAME) step();
  assert.ok(m.ejected?.landed || !m.ejected, 'he has come down');
  const lx = (m.p[0] - c.x) * Math.cos(c.yaw) - (m.p[2] - c.z) * Math.sin(c.yaw);
  const lz = (m.p[0] - c.x) * Math.sin(c.yaw) + (m.p[2] - c.z) * Math.cos(c.yaw);
  assert.ok(Math.abs(lx) > c.spec.L / 2 - 0.3 || Math.abs(lz) > c.spec.W / 2, `out of the car (${lx.toFixed(1)}, ${lz.toFixed(1)} in its frame)`);
  assert.ok((m.health ?? 100) < 70, `hurt (${(m.health ?? 100).toFixed(0)})`);
  // into the wall at ~40 km/h, unbelted: dead or critically hurt, his injuries by body part
  const states = ['dead', 'critical'];
  assert.ok(states.includes(m.body.state), `${m.body.state}: ${(m.injuries ?? []).map((q) => q.what).join(', ')}`);
  assert.ok(new Set(m.injuries.map((q) => q.region)).size >= 3, 'injured in several body regions');
  assert.ok(Math.hypot(c.x - at[0], c.z - at[1]) < 0.5, 'the car has not driven on');
});

/** A plain car on flat ground, a brick wall across its way at x = 30; a man at its wheel (belted or not). */
function wallRun({ belted = true, type = 'car' } = {}) {
  const sim = createSimulation({
    world: { size: [44, 4, 20], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true,
    objects: [{ type, params: {}, x: 8, z: 10 }, { type: 'wall', params: { length: 8, height: 1.6, thickness: 0.6, material: 'brick' }, x: 30, y: 'auto', z: 10, rotation: 90 }],
  });
  const w = sim.world;
  const [c] = initCars(w);
  const m = { name: 'driver', p: [c.x, 0, c.z], health: 100, belted };
  w.enemies.push(m);
  boardCar(c, m, 0);
  const run = (T, until = () => false) => {
    for (let t = 0; t < T && !until(); t += FRAME) {
      stepCars(sim, FRAME);
      stepOccupants(sim, FRAME);
      if (w.enemies.some((e) => e.thrown)) stepThrownMen(sim, FRAME);
      w.time += FRAME;
    }
  };
  return { sim, w, c, m, run };
}
const crashes = (w) => w.events.filter((e) => e.type === 'crash');

test('a light bump: dented, still drivable (slower, pulling)', LONG, () => {
  const { w, c, m, run } = wallRun();
  driveTo(c, [31, 0, 10], { speed: 5, direct: true, through: true });
  run(12, () => crashes(w).length > 0 && w.time > 0);
  run(0.5);
  const [k] = crashes(w);
  assert.ok(k && k.dv < CRASH_HARM.engine, `a crash, a light one (${k?.dv?.toFixed(1)})`);
  assert.ok(c.wreck && !c.wreck.engine && !c.dead, 'the engine lives');
  assert.ok(c.seats[0].who === m, 'he stays in');
  // backed off it under its own power (your hands on it: walk/carDrive.js sets c.input so)
  const x0 = c.x;
  c.player = true;
  setMode(c, 'R');
  c.input = { throttle: 0.6, brake: 0, steer: 0, handbrake: false };
  run(4);
  assert.ok(x0 - c.x > 3, `it drives (back ${(x0 - c.x).toFixed(1)} m)`);
  assert.ok(c.wreck.vmax < Infinity && c.wreck.pull !== 0, 'slower, pulling');
});

test('a hard one, belted: he stays in, hurt little; the engine dead, the AI gives up', LONG, () => {
  const { w, c, m, run } = wallRun({ belted: true });
  driveTo(c, [31, 0, 10], { speed: 14, direct: true, through: true });
  run(12, () => crashes(w).length > 0);
  run(0.5);
  const [k] = crashes(w);
  assert.ok(k && k.dv >= CRASH_HARM.engine, `a hard crash (${k?.dv?.toFixed(1)})`);
  assert.ok(c.seats[0].who === m && !m.ejected, 'held in his seat by the belt');
  assert.ok(m.health > 60, `hurt little (${m.health.toFixed(0)})`);
  assert.ok(c.wreck.engine && c.dead && !c.running && c.wreck.airbags, 'the engine dead; the airbags out');
  assert.ok(c.drive?.done && c.drive.failed, 'the driver gave up');
  const x0 = c.x;
  run(4);
  assert.ok(Math.abs(c.x - x0) < 0.3, 'it does not move');
  assert.equal(startEngine(c), false, 'it will not start');
  assert.match(c.why, /crash/);
});

test('crash harm by Δv: a tank hardly notices; a corner hit bends the wheel there', () => {
  const tank = { x: 0, z: 0, y: 0, yaw: 0, spec: { tracked: true, L: 7, W: 3.5 } };
  crashDamage(tank, { dv: 12, dir: 1 });
  assert.ok(!tank.wreck.engine && tank.wreck.wheels.every((v) => v === 0) && !tank.dead, 'the tank runs on');
  const car = { x: 0, z: 0, y: 0, yaw: 0, spec: { L: 4.5, W: 1.8, H: 1.45 }, running: true, crank: 0, input: { throttle: 1, brake: 0, steer: 0 } };
  // (its front right corner: +z is its right)
  crashDamage(car, { dv: 7, dir: 1, hit: { p: [2.2, 0.5, 0.85] } });
  assert.equal(car.wreck.wheels[1], 1, 'the front right wheel bent');
  assert.ok(!car.wreck.engine && car.wreck.radiator, 'the radiator holed, the engine alive');
  assert.ok(car.wreck.pull < 0 && car.wreck.vmax < 20, 'pulls to the right, slower');
});
