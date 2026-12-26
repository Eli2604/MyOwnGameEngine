import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { crashWatch, crashOccupants, stepOccupants, exitSequence, CRASH_DV, EJECT_DV } from '../src/sim/occupants.js';
import { carExitPose, EXIT_U, CAR_WORK } from '../src/operator/rig.js';
import { newCar } from '../src/sim/cars.js';
import { defaultParams } from '../src/models/index.js';

test('getting in: he walks to the door, opens it, sits, pulls it shut; then he drives', () => {
  const sim = createSimulation({ world: { size: [40, 4, 24], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'suv', params: { side: 'blue', crewMen: 1, crewBoard: 'walk in', lap: [[12, 0, 6], [12, 6, 6]] }, x: 10, z: 12 }] });
  const w = sim.world;
  let phases = [], maxOpen = 0, door = null;
  while (w.time < 20 && !w.events.some((e) => e.type === 'boarded')) {
    sim.step(sim.dt);
    const m = w.enemies[0];
    if (m?.boarding && phases.at(-1) !== m.boarding.phase) phases.push(m.boarding.phase);
    const c = w.cars?.[0];
    if (c?.parts) for (const [id, st] of Object.entries(c.parts)) if (id.startsWith('door') && st.open > maxOpen) (maxOpen = st.open), (door = id);
  }
  // (the clip's phases, FEAT-328: the SUV of parts has no door of a shaped body, so it plays the clip's plain tracks by them)
  assert.deepEqual(phases, ['walk', 'reach', 'open', 'step', 'leg1', 'sit', 'leg2', 'close', 'settle'], 'in order');
  assert.ok(maxOpen > 1, `the door swung open (${maxOpen.toFixed(2)} rad)`);
  assert.equal(door, 'doorFL', "the driver's door");
  const c = w.cars[0];
  assert.ok(c.parts.doorFL.open < 0.01, 'and shut again');
  assert.equal(c.seats.find((s) => s.drive).who, w.enemies[0], 'at the wheel');
  const x0 = c.x;
  for (let t = 0; t < 4; t += sim.dt) sim.step(sim.dt);
  assert.ok(Math.abs(c.x - x0) > 1, 'and away');
});

// a car going along +x (yaw 0) at u, then what happens to its speed
const fakeCar = (seats) => ({ x: 0, z: 0, y: 0.6, yaw: 0, spec: { L: 4.6, W: 1.9 }, params: {}, seats, label: 'car', load: 0 });
function run(c, speeds, dt = 0.05) {
  const sim = { world: { time: 0, events: [], shards: [] }, ai: null };
  let crash = null;
  for (const u of speeds) {
    c.x += u * dt;
    sim.world.time += dt;
    crash = crashWatch(sim, c, dt) ?? crash;
  }
  return { crash, sim };
}

test('a crash is a sudden loss of speed, not a hard stop', () => {
  const brake = run(fakeCar([]), [...Array(20).fill(12), ...Array.from({ length: 30 }, (_, k) => Math.max(0, 12 - 8 * 0.05 * k))]);
  assert.equal(brake.crash, null, 'braking hard (8 m/s²)');
  const wall = run(fakeCar([]), [...Array(20).fill(12), 6, 1, 0, 0, 0]);
  assert.ok(wall.crash && wall.crash.dv > CRASH_DV, `into a wall (${wall.crash?.dv?.toFixed(1)})`);
  assert.ok(wall.sim.world.events.some((e) => e.type === 'crash'));
});

test('the people in a crash: belted, held (hurt only by a hard one); unbelted, hurt; in a hard one through the windscreen', () => {
  const sim = { world: { time: 0, events: [], shards: [] }, ai: null };
  const belted = { health: 100, belted: true }, loose = { health: 100, belted: false }, back = { name: 'thrown', health: 100, belted: false };
  const c = fakeCar([{ at: [0.3, 0.9, -0.4], drive: true, who: belted }, { at: [0.3, 0.9, 0.4], who: loose }]);
  crashOccupants(sim, c, { dv: 5, u0: 10, dir: 1 });
  assert.equal(belted.health, 100, 'a light one: the belt holds him');
  assert.ok(!loose.ejected && !(loose.injuries ?? []).some((q) => q.ais >= 2), 'into the dash at 5 m/s: bruised at most');
  // a hard one: the SUV's cabin, the man in its passenger seat thrown out as a body (sim/bodyRagdoll.js)
  const c2 = Object.assign(newCar({}, { suv: true }), { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, label: 'car' });
  c2.seats[0].who = { health: 100, belted: true };
  c2.seats[1].who = back;
  crashOccupants(sim, c2, { dv: EJECT_DV + 3, u0: 12, dir: 1 });
  assert.ok(back.ejected && back.body?.bones, 'thrown out, a ragdoll');
  assert.ok(back.body.v0[0] > 7, `on at the car's Δv against it (${back.body.v0[0].toFixed(1)} m/s)`);
  assert.equal(c2.seats[1].who, null, 'out of his seat');
  assert.ok(sim.world.shards.length > 50, 'the windscreen burst');
  assert.equal(c2.windscreen, 'shattered', 'a body through it: shattered');
  assert.ok(sim.world.events.some((e) => e.type === 'ejected'));
  // he flies, lands, slides, comes to rest (on open flat ground: no voxel world)
  const S = { world: Object.assign(sim.world, { enemies: [back], cars: [c2] }), ai: null };
  let t = 0, landed = false;
  while (!back.body.still && t < 15) {
    stepOccupants(S, 1 / 60);
    S.world.time += 1 / 60;
    landed ||= back.ejected?.landed;
    t += 1 / 60;
  }
  assert.ok(landed && back.body.still, 'down and still');
  assert.ok(back.p[0] > 5, `metres on (${back.p[0].toFixed(1)} m)`);
  assert.ok(back.health < 60 && back.injuries.length > 2, `hurt (${back.health.toFixed(0)}: ${back.injuries.map((q) => q.what).join(', ')})`);
});

test('getting out: the door opened from inside, out and up, turned back and pushed shut', () => {
  const sim = createSimulation({ world: { size: [40, 4, 24], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'suv', params: { side: 'blue', crewMen: 1 }, x: 10, z: 12 }] });
  const w = sim.world;
  for (let t = 0; t < 1; t += sim.dt) sim.step(sim.dt);
  const c = w.cars[0], m = c.seats.find((s) => s.drive).who;
  assert.ok(m, 'a man at the wheel');
  let done = null;
  assert.ok(exitSequence(c, m, { done: (x) => (done = x) }));
  const phases = [];
  let maxOpen = 0, minY = 9, maxY = -9;
  while (m.alighting && w.time < 10) {
    sim.step(sim.dt);
    if (m.alighting && phases.at(-1) !== m.alighting.phase) phases.push(m.alighting.phase);
    maxOpen = Math.max(maxOpen, c.parts.doorFL.open);
    assert.equal(m.anim === 'carExit' || !m.alighting, true);
  }
  assert.deepEqual(phases, ['reach', 'open', 'leg2', 'stand', 'leg1', 'step', 'close', 'release']);
  assert.ok(maxOpen > 1, `the door opened (${maxOpen.toFixed(2)})`);
  assert.ok(c.parts.doorFL.open < 0.01, 'and shut again');
  assert.equal(c.seats.find((s) => s.drive).who, null, 'the seat free');
  assert.equal(done, m, 'its end called');
  assert.ok(w.events.some((e) => e.type === 'alighted'));
  // he stands outside the driver's door (the car's left), not in the seat
  const lz = (m.p[0] - c.x) * Math.sin(c.yaw) + (m.p[2] - c.z) * Math.cos(c.yaw);
  assert.ok(lz < -(c.spec.W / 2), `beside the car (${lz.toFixed(2)} m off its middle)`);
});

test('the getting-out clip: seated, then standing, a hand out to the door each end', () => {
  assert.ok(CAR_WORK.carExit);
  const a = carExitPose(0.1), b = carExitPose(0.5), z = carExitPose(0.95);
  assert.ok(a.hipsPos[1] < -0.4, 'seated while the door opens');
  assert.ok(!z.hipsPos || z.hipsPos[1] > -0.1, 'on his feet at the end');
  assert.ok(a.lTW[0] > 0.4, 'his left hand out to the inside handle');
  assert.ok(z.rTW[2] > 0.3, 'his right hand on the door, pushing it');
  assert.ok(b && EXIT_U.open < EXIT_U.out);
});

test('the SUV as the editor builds it (every param, mass 0: by its size): his getting in hands off to him seated, nothing NaN', () => {
  // (the editor fills in the model's params, mass 0 among them: taken as 0 kg, the SUV had no mass and
  // went to NaN on the first step with him in, and he with it: he vanished as he sat down, suvTrack)
  const params = { ...defaultParams('suv'), side: 'blue', crewMen: 1, crewBoard: 'walk in', belts: 'off', lap: [[12, 0, 6], [12, 6, 6]] };
  const sim = createSimulation({ world: { size: [40, 4, 24], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'suv', params, x: 10, z: 12 }] });
  const w = sim.world;
  const c = () => w.cars[0];
  while (w.time < 20 && !w.events.some((e) => e.type === 'boarded')) sim.step(sim.dt);
  assert.ok(c().spec.mass > 1000, `its mass its own (${c().spec.mass} kg)`);
  for (let t = 0; t < 3; t += sim.dt) {
    sim.step(sim.dt);
    const m = w.enemies[0];
    assert.ok([c().x, c().y, c().z, c().yaw].every(Number.isFinite), `the car where it is (t ${w.time.toFixed(2)})`);
    assert.ok(m.p.every(Number.isFinite), `and he in it (t ${w.time.toFixed(2)})`);
  }
  const m = w.enemies[0];
  assert.equal(c().seats.find((s) => s.drive).who, m, 'at the wheel');
  assert.equal(m.anim, 'carDrive', 'his hands on it');
  assert.ok(Math.hypot(m.p[0] - c().x, m.p[2] - c().z) < 2, 'seated in it');
});
