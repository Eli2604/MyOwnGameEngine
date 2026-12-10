import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { stepFlood } from '../src/sim/water.js';

test('hull flooding accumulates fractional inflow instead of randomly pulsing water voxels', () => {
  const sim = createSimulation({
    world: { size: [4, 3, 4], h: 0.5, ground: 'none' },
    objects: [],
    weather: { windSpeed: 0, rainRate: 0 },
  });
  const w = sim.world;
  w.sea = { level: 1.5, box: [0.5, 0.5, 3.5, 3.5] };
  w.hull = [w.idx(3, 1, 3)];
  sim.rand = () => {
    throw new Error('flood flow must not randomly round its volume');
  };

  for (let i = 0; i < 10; i++) stepFlood(sim, 0.02);
  assert.equal(w.mat.filter((m) => m === MAT.water).length, 0, 'less than one voxel has entered');
  stepFlood(sim, 0.02);
  assert.equal(w.mat.filter((m) => m === MAT.water).length, 1, 'the accumulated flow enters one voxel');
});
