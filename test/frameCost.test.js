import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { View } from '../src/render/view.js';

test('the fire light: its sums over the awake blocks of the air are the sums over all of it', () => {
  const sim = createSimulation({
    world: { size: [10, 4, 10], h: 0.2, ground: 'soil' },
    objects: [{ type: 'crate', params: {}, x: 5, z: 5, rotation: 0 }],
    weather: { windSpeed: 2 },
  });
  const w = sim.world;
  sim.step(0.05);
  sim.ignite([5, 0.6, 5], 0.4);
  for (let k = 0; k < 60; k++) sim.step(0.1);
  assert.ok(w.asleep > 0 && w.blockAct, 'some of it asleep');
  const fast = {};
  View.prototype.fireSums.call(null, w, [], fast);
  const all = {};
  View.prototype.fireSums.call(null, { ...w, flame: w.flame, anx: w.anx, any: w.any, anz: w.anz, NA: w.NA, ah: w.ah, blockAct: null }, [], all);
  assert.ok(all.s > 1, `flames (${all.s})`);
  for (const k of ['sx', 'sy', 'sz', 's', 'sq']) assert.ok(Math.abs(fast[k] - all[k]) <= 1e-6 * Math.max(1, Math.abs(all[k])), `${k}: ${fast[k]} vs ${all[k]}`);
});

test('what woke, with the air on the GPU (no spans of the air step): the same blocks as with them', async () => {
  const { updateActivity } = await import('../src/sim/activity.js');
  const { deriveWeather } = await import('../src/sim/weather.js');
  const make = () => {
    const s = createSimulation({
      world: { size: [12, 4, 12], h: 0.2, ground: 'soil' },
      objects: [{ type: 'crate', params: {}, x: 5, z: 5, rotation: 0 }],
      weather: { windSpeed: 3 },
    });
    s.step(0.05);
    s.ignite([5, 0.6, 5], 0.4);
    for (let k = 0; k < 80; k++) s.step(0.05);
    return s;
  };
  const a = make();
  const b = make();
  assert.ok(a.world.asleep > 0.2 && a.world.spansNow, 'part of it asleep; the air step left its spans');
  assert.deepEqual(Array.from(a.world.blockAct), Array.from(b.world.blockAct));
  b.world.spansNow = null; // (as the GPU solver leaves it)
  a.thermoSteps++;
  b.thermoSteps++;
  a.thermoDt = b.thermoDt = 0.05;
  const D = deriveWeather(a.weather);
  updateActivity(a, D);
  updateActivity(b, D);
  assert.deepEqual(Array.from(b.world.blockAct), Array.from(a.world.blockAct));
  assert.equal(b.world.activeCount, a.world.activeCount);
});
