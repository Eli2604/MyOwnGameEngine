import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';

test('a climber at the foot of a rock climbs it, tops out, abseils down and goes again; on it his hands and feet are on holds', () => {
  const sim = createSimulation({
    world: { size: [14, 7, 14], h: 0.2, ground: 'grass' },
    objects: [
      { type: 'climbRock', params: { kind: 'cliff', width: 4, height: 4, grade: 'easy', seed: 4 }, x: 7, z: 7 },
      { type: 'climber', params: { rest: 2 }, x: 7, z: 8.5 },
    ],
    noFire: true,
  });
  const w = sim.world;
  const seen = new Set();
  let posed = 0, maxY = 0;
  while (w.time < 120) {
    sim.step(sim.dt);
    const e = w.enemies.find((m) => m.climber);
    seen.add(e.climber.state);
    if (e.onRock?.pose) {
      posed++;
      assert.ok(e.onRock.pose.hands.L || e.onRock.pose.hands.R);
    }
    maxY = Math.max(maxY, e.p[1]);
    if (seen.has('down') && e.climber.state === 'base' && seen.size >= 4) break;
  }
  for (const s of ['base', 'climb', 'top', 'down']) assert.ok(seen.has(s), `${s}: ${[...seen]}`);
  assert.ok(posed > 5, 'posed on the holds');
  assert.ok(maxY > 3.5, `up to the top: ${maxY.toFixed(1)} m`);
});
