// FEAT-201: the flyers' lift in the world's own flight (sim/flyerLift.js): the world's dragons, phoenixes and
// helicopters in the same physics as on the Rig's stage (sim/flightEnv.js), the world's wind on them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { seedRandom } from '../src/sim/rng.js';
import { stepFlyerLift, flyerState } from '../src/sim/flyerLift.js';

/** A dragon in the air over a big flat field, in a wind of U m/s (blowing along +x), its own AI and its flight stepped. */
function dragonIn(U, secs = 6, o = {}) {
  seedRandom(1);
  const sim = createSimulation({ world: { size: [120, 3, 120], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: { start: 'fly' }, x: 60, z: 60, rotation: 90 }], noFire: true });
  sim.weather = { ...(sim.weather ?? {}), windSpeed: U, windDir: 0 };
  if (o.off) sim.world.flyerLift = false;
  const d = sim.world.dragons[0];
  const dt = 0.05;
  for (let i = 0; i < secs / dt; i++) {
    sim.world.time += dt;
    sim.dragonAI.step(dt);
    stepFlyerLift(sim, dt);
  }
  return { sim, d, S: flyerState(d) };
}

test('a dragon in the world: a breeze it holds its line against, a storm blows it off downwind; its lift holds its weight', () => {
  const calm = dragonIn(0), breeze = dragonIn(10), storm = dragonIn(32), off = dragonIn(32, 6, { off: true });
  assert.ok(calm.S && calm.S.out.state === 'holds', `calm: ${calm.S?.out.state}`);
  assert.ok(calm.S.out.lift > 0 && Math.abs(calm.S.out.lift / (calm.S.out.need * 9.81) - 3000 * calm.d.k ** 3) / (3000 * calm.d.k ** 3) < 0.6, `its lift about its weight (${calm.S.out.lift.toFixed(0)} N)`);
  assert.ok(Math.hypot(calm.S.v[0], calm.S.v[2]) < 0.5, 'no drift in calm air');
  assert.equal(breeze.S.out.state, 'holds', 'a 10 m/s breeze: held');
  assert.ok(breeze.S.v[0] < 2, `a little drift (${breeze.S.v[0].toFixed(2)} m/s)`);
  assert.equal(storm.S.out.state, 'blown', 'a 32 m/s storm: blown');
  assert.ok(storm.S.v[0] > 3 && storm.d.p[0] - off.d.p[0] > 10, `blown downwind ${(storm.d.p[0] - off.d.p[0]).toFixed(1)} m against its twin left alone`);
  assert.equal(flyerState(off.d), null, 'w.flyerLift false: left to its own code');
});

test('a helicopter in the world: hovering it holds a breeze, its rotor’s lift its own mass’s weight', () => {
  seedRandom(1);
  const sim = createSimulation({ world: { size: [80, 12, 80], h: 1, ground: 'soil' }, objects: [{ type: 'helicopter', params: { mission: 'hover', fromX: 40, fromZ: 10, altitude: 15, soldiers: 0 }, x: 40, z: 40, rotation: 0 }], noFire: true });
  sim.weather = { ...(sim.weather ?? {}), windSpeed: 8, windDir: 0 };
  for (let i = 0; i < 120; i++) sim.step(0.05);
  const h = sim.world.helis[0].ai;
  const S = flyerState(h);
  assert.ok(S, 'stepped in its flight');
  assert.ok(S.airborne && h.mode === 'hover', 'hovering');
  assert.equal(S.out.state, 'holds');
  assert.ok(Math.abs(S.out.lift - h.mass * 9.81) < 0.2 * h.mass * 9.81, `its lift ${S.out.lift.toFixed(0)} N for ${h.mass} kg`);
});
