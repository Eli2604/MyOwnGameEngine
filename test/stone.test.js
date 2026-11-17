import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { LOUDNESS } from '../src/ai/perception.js';

const run = (sim, t) => {
  const end = sim.world.time + t;
  while (sim.world.time < end) sim.step(sim.dt);
};
const guardRange = (ground) =>
  createSimulation({
    world: { size: [24, 3, 8], h: 0.1, ground },
    objects: [{ type: 'enemy', params: { count: 1, spread: 0 }, x: 6, z: 4 }],
    noFire: true,
  });

test('a stone thrown to land beside a guard: a knock where it lands; he goes to look there', () => {
  const sim = guardRange('stone');
  const w = sim.world;
  const g = w.enemies[0];
  run(sim, 0.5);
  // thrown from far off (20 m), to land 6 m to his side
  sim.throwStone([20, 1.6, 4], [-9, 3.5, 0], 'player');
  run(sim, 2);
  const n = w.noises.find((x) => x.kind === 'stone');
  assert.ok(n, 'heard: a noise where it landed');
  assert.equal(n.dB, LOUDNESS.stoneHard, 'on stone: a knock');
  assert.ok(n.p[0] < 18, `it flew: landed at x ${n.p[0].toFixed(1)}`);
  run(sim, 2);
  assert.equal(g.state, 'investigate', 'he goes to look');
  assert.ok(Math.hypot(g.goal[0] - n.p[0], g.goal[2] - n.p[2]) < 4, 'where it landed (roughly)');
  assert.ok(w.events.some((e) => e.type === 'impact' && e.kind === 'stone'), 'a sound to hear');
});

test('on grass a stone only thuds: quieter', () => {
  const sim = guardRange('grass');
  sim.throwStone([20, 1.6, 4], [-9, 3.5, 0], 'player');
  run(sim, 2);
  const n = sim.world.noises.find((x) => x.kind === 'stone');
  assert.ok(n && n.dB === LOUDNESS.stoneSoft);
});
