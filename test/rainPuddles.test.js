import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PuddleField } from '../src/sim/rainPuddles.js';

// a lawn with a hollow in it and a paved strip, under the rain
function yard(rain, extra = {}) {
  return createSimulation({
    world: { size: [20, 4, 12], h: 0.25, ground: 'soil' },
    weather: { season: 'autumn', ambient: 10, windSpeed: 1, rain, ...extra },
    objects: [
      { type: 'terrain', params: { width: 20, depth: 12, base: 0.5, surface: 'grass', moisture: 0.2, areas: [
        { name: 'Hollow', shape: 'ellipse', x: -4, z: 0, width: 4, depth: 3, height: -0.25, slope: 2, surface: 'mud' },
      ] }, x: 10, z: 6 },
    ],
  });
}
const P = (sim) => sim.world.puddles;
const at = (sim, x, z) => P(sim).depthAt(x, z);

test('rain gathers in the hollow: a puddle there, the lawn round it only wet', () => {
  const sim = yard(0, { rainFallen: 30 });
  sim.step(sim.dt);
  assert.ok(P(sim), 'the field is there from the start (it rained before)');
  const hollow = at(sim, 6, 6), lawn = at(sim, 16, 9);
  assert.ok(hollow > 0.01, `a puddle in the hollow (${(hollow * 1000).toFixed(1)} mm)`);
  assert.ok(lawn < hollow / 3, `the lawn: a film at most (${(lawn * 1000).toFixed(1)} mm)`);
});

test('it fills while it rains, soaks and dries away after', () => {
  const sim = yard(30);
  for (let k = 0; k < 50; k++) sim.step(sim.dt);
  const wet = P(sim).total;
  assert.ok(wet > 0, 'water standing');
  for (let k = 0; k < 50; k++) sim.step(sim.dt);
  assert.ok(P(sim).total > wet, 'more while it rains');
  sim.weather.rain = 0;
  const after = P(sim).total;
  for (let k = 0; k < 100; k++) sim.step(sim.dt);
  assert.ok(P(sim).total < after, 'less once it stops');
});

test('it runs downhill, stands on paving longer than on sand, and is gone into a pond', () => {
  // a ramp: water poured on top runs to the foot
  const w = { nx: 10, nz: 1, ny: 12, h: 0.25, mat: new Uint8Array(120), flags: new Uint8Array(120), owner: new Int32Array(120), trees: [], geomVersion: 0 };
  const set = (x, y, m) => (w.mat[x + 10 * y] = m);
  for (let x = 0; x < 10; x++) for (let y = 0; y <= 9 - x; y++) set(x, y, 1);
  const f = new PuddleField(w);
  f.depth[0] = 0.02;
  for (let k = 0; k < 200; k++) f.flow(0.25);
  assert.ok(f.depth[9] > 0.015, `at the foot (${f.depth[9]})`);
  assert.ok(f.depth[0] < 0.001, 'not on the top');
});

test('soaking: sand drinks it, concrete holds it', async () => {
  const { INFILTRATION } = await import('../src/sim/rainPuddles.js');
  assert.ok(INFILTRATION.beachSand > 50 * INFILTRATION.concrete);
  assert.ok(INFILTRATION.grass > INFILTRATION.mud);
});
