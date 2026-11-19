import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { crashWatch, crashOccupants, stepOccupants, CRASH_DV, EJECT_DV } from '../src/sim/occupants.js';
import { stepThrownMen } from '../src/sim/thrown.js';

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
  assert.deepEqual(phases, ['walk', 'reach', 'open', 'sit', 'close'], 'in order');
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
  const belted = { health: 100, belted: true }, loose = { health: 100, belted: false }, back = { health: 100, belted: false };
  const c = fakeCar([{ at: [0.3, 0.9, -0.4], drive: true, who: belted }, { at: [0.3, 0.9, 0.4], who: loose }]);
  crashOccupants(sim, c, { dv: 5, u0: 10, dir: 1 });
  assert.equal(belted.health, 100, 'a light one: the belt holds him');
  assert.ok(loose.health < 100 && !loose.ejected, 'into the dash');
  const c2 = fakeCar([{ at: [0.3, 0.9, -0.4], drive: true, who: { health: 100, belted: true } }, { at: [0.3, 0.9, 0.4], who: back }]);
  crashOccupants(sim, c2, { dv: EJECT_DV + 2, u0: 12, dir: 1 });
  assert.ok(back.ejected, 'thrown out');
  assert.ok(back.thrown.v[0] > 8, `on at the car's speed (${back.thrown.v[0].toFixed(1)})`);
  assert.equal(c2.seats[1].who, null, 'out of his seat');
  assert.ok(sim.world.shards.length > 50, 'the windscreen burst');
  assert.equal(c2.windscreen, 'shattered', 'a body through it: shattered');
  assert.ok(sim.world.events.some((e) => e.type === 'ejected'));
  // he flies, lands, slides, comes to rest
  let t = 0, landed = false;
  // (his body as a thrown man's, sim/thrown.js, on open flat ground: limp till he is up)
  const S = { world: Object.assign(sim.world, { enemies: [back], cars: [], h: 0.25, voxelAt: () => -1, mat: [] }), ai: null };
  assert.ok(back.thrown && back.limp, 'a body in the air, limp');
  while (back.ejected && t < 10) {
    stepOccupants(S, 0.02);
    stepThrownMen(S, 0.02);
    S.world.time += 0.02;
    landed ||= back.ejected?.landed;
    t += 0.02;
  }
  assert.ok(landed && !back.ejected, 'down and still');
  assert.ok(back.p[0] > 5, `metres on (${back.p[0].toFixed(1)} m)`);
  assert.ok(back.health < 80, 'hurt');
});
