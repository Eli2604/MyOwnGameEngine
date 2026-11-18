import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld } from '../src/sim/createSimulation.js';
import { EnemyAI } from '../src/ai/enemies.js';

// ai/enemies.js findPath walks a 0.4 m lattice through its start. Its cells were keyed by rounding
// the absolute coordinates: from a start half a step off the 0.4 m grid (z = 2.2: 5.5 steps) two
// neighbours fell into one cell, the second taken for seen, and a path missed a doorway it fitted
// through. Keyed by the offset from the start, every start finds its way.
test('a path through a 1 m doorway from any start (the lattice keyed from its start)', () => {
  const sc = {
    world: { size: [12, 4, 12], h: 0.2, ground: 'concrete' },
    objects: [
      { type: 'wall', params: { length: 5, height: 3, thickness: 0.2 }, x: 3, z: 6 },
      { type: 'wall', params: { length: 5, height: 3, thickness: 0.2 }, x: 9, z: 6 },
    ],
  };
  const { world } = buildWorld(sc);
  const ai = new EnemyAI({ world, airCellAt: () => -1 });
  let n = 0;
  for (const sz of [2.0, 2.1, 2.2, 2.3])
    for (let sx = 5.0; sx < 7.0; sx += 0.1) {
      const p = ai.path([sx, 0.2, sz], [6, 0.2, 10], 4000);
      assert.ok(p && Math.hypot(p.at(-1)[0] - 6, p.at(-1)[2] - 10) < 0.7, `from ${sx.toFixed(2)}, ${sz}: through the doorway`);
      n++;
    }
  assert.ok(n >= 80);
});
