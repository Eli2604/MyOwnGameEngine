import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PATCH } from '../src/sim/patches.js';
import { F_HIDDEN } from '../src/sim/world.js';

// WP-FIREFIX: the look bench's feast-fire shot showed the hall's fire as a dark hood with an orange rim. The bench held
// the world the moment the scene was in, before the wood pile's detail patch had had a frame: the coarse pile (25 cm
// voxels, a smoothed cone) was drawn, the flames inside it. The bench now warms the patches round its camera with the
// world held (main.js warmDetail, ui/lookBench.js).

test('a held world: the feast fire\'s patch warms and is shown, its coarse pile hidden, the world\'s clock unmoved', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.feast));
  const w = sim.world;
  const P = sim.patches;
  const f = P.list.find((p) => p.type === 'campfire');
  assert.ok(f, 'the wood pile has a campfire patch');
  // (the bench's camera, lookBench.json feast-fire; the hall's place is the world's frame here)
  const eye = [7.5, 2.2, 8.4];
  const t0 = w.time;
  P.update(eye, PATCH.work);
  assert.ok(f.awake && !f.live, 'awake, not yet shown after one frame');
  assert.ok(P.warming().includes(f), 'listed as warming');
  assert.ok(f.coarseVoxels().some((i) => !(w.flags[i] & F_HIDDEN)), 'its coarse pile still drawn meanwhile (the hood)');
  let frames = 1;
  while (P.warming().length && frames < 600) {
    P.update(eye, PATCH.work);
    frames++;
  }
  assert.equal(P.warming().length, 0, `warm in ${frames} frames`);
  assert.ok(f.live, 'shown');
  assert.ok(f.coarseVoxels().every((i) => w.flags[i] & F_HIDDEN), 'its coarse pile not drawn');
  assert.ok(f.sim.world.flame.some((v) => v > 0.04), 'its own flames burn (what its flames are drawn from)');
  assert.equal(w.time, t0, 'the world itself held');
});

test('the bench warms the detail before its shot is ready; the page hands it warmDetail', () => {
  const ui = readFileSync(new URL('../src/ui/lookBench.js', import.meta.url), 'utf8');
  const held = ui.indexOf('state.running = false');
  const warm = ui.indexOf('ctx.warmDetail()');
  const ready = ui.indexOf('ready: true');
  assert.ok(held > 0 && warm > held && ready > warm, 'held, then warmed, then ready');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /runBench\([^;]*warmDetail/, 'main.js passes warmDetail');
  assert.match(main, /P\.warming\(\)\.length === 0/);
});
