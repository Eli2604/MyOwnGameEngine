import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GlassDrops, GLASS } from '../src/sim/glassDrops.js';

test('rain on a pane: beads gather and grow, the heavy ones run down leaving trails', () => {
  const g = new GlassDrops();
  for (let k = 0; k < 1200; k++) g.step(0.25, 10, 0.25);
  assert.ok(g.drops.length > 50, `beads (${g.drops.length})`);
  const big = Math.max(...g.drops.map((d) => d.r));
  assert.ok(big > 0.0015, `grown by merging (${(big * 1000).toFixed(2)} mm)`);
  assert.ok(g.ran > 0, `drops ran off the bottom (${g.ran})`);
  // the running ones go down, and leave beads behind them
  let moved = 0;
  for (let k = 0; k < 40; k++) {
    const d = g.drops.find((q) => q.run > 0);
    if (!d) {
      g.step(0.25, 10, 0.25);
      continue;
    }
    const y0 = d.y;
    g.step(0.1, 0);
    if (d.y !== y0) moved++;
  }
  assert.ok(moved > 0, 'a running drop moved down the pane');
});

test('a sloping pane holds bigger beads than an upright one', () => {
  const up = new GlassDrops({ slope: 90 }), lean = new GlassDrops({ slope: 25 });
  for (let k = 0; k < 1200; k++) {
    up.step(0.25, 10, 0.3);
    lean.step(0.25, 10, 0.3);
  }
  const sitting = (g) => Math.max(...g.drops.filter((d) => !d.run).map((d) => d.r));
  assert.ok(lean.ran < up.ran, `fewer run off the sloping pane (${lean.ran} vs ${up.ran})`);
  assert.ok(sitting(lean) > sitting(up), `bigger beads sit on it (${(sitting(lean) * 1000).toFixed(2)} vs ${(sitting(up) * 1000).toFixed(2)} mm)`);
});

test('after the rain the pane dries: the small beads first, then all', () => {
  const g = new GlassDrops();
  for (let k = 0; k < 400; k++) g.step(0.25, 10, 0.25);
  const n0 = g.drops.length, w0 = g.water();
  for (let k = 0; k < 600; k++) g.step(1, 0, 0, 2e-6);
  assert.ok(g.drops.length < n0 / 2 && g.water() < w0, `drying (${n0} → ${g.drops.length})`);
  for (let k = 0; k < 3000; k++) g.step(1, 0, 0, 2e-6);
  assert.equal(g.drops.length, 0, 'dry');
  assert.ok(GLASS.max > 0);
});
