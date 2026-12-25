import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { puddleSheet } from '../src/render/rainPuddles.js';
import SHEET from '../src/files/rules/waterSheet.json' with { type: 'json' };

// FEAT-298. The user, 2026-12-24 (?scenario=waterWorks): "the wheels you still see voxels"; "the physics of
// the gate is wrong, and the flowing water is very slow check the fps of it".

const make = () => createSimulation({ ...JSON.parse(JSON.stringify(diskScene('waterWorks'))), noFire: true });

test('the water wheels\' piers, flume and trestles: hidden voxels, drawn as their own boxes with the wheel', () => {
  const w = make().world;
  assert.ok(w.mills?.length >= 2);
  for (const m of w.mills) {
    assert.ok(m.frame?.length >= 2, `${m.label}: its frame`);
    for (const b of m.frame) for (let k = 0; k < 3; k++) assert.ok(b.max[k] > b.min[k]);
    let shown = 0;
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      if (w.owner[i] === m.owner && !(w.flags[i] & F_HIDDEN)) shown++;
    }
    assert.equal(shown, 0, `${m.label}: no voxels drawn`);
  }
});

test('the sluice: let go by the water\'s push past its latch, swings open and settles without flapping, shuts as the pond runs down; the sheet steps often while it runs, cheaply', () => {
  const sim = make();
  const w = sim.world, S = w.sluices[0], dt = 1 / 60;
  let opened = null, forceAt = 0, om = 0, shutAfter = null, ms = 0, n = 0, v0 = null, vers = 0;
  for (let i = 0; i < 60 * 80 && shutAfter == null; i++) {
    const t = performance.now();
    sim.tick(dt, { rate: 1, maxSteps: 1 });
    ms += performance.now() - t;
    n++;
    if (!S.open && opened == null) assert.ok(S.force <= S.latch * 1.02, 'held while the push is under the latch');
    if (S.open && opened == null) (opened = w.time), (forceAt = S.force), (v0 = w.puddles.version);
    if (opened != null && w.time - opened < 3 && w.time - opened > 2) vers = w.puddles.version - v0;
    if (opened != null && S.open && w.time - opened > 2) om = Math.max(om, Math.abs(S.omega));
    if (opened != null && !S.open) shutAfter = w.time - opened;
  }
  assert.ok(opened != null, 'let go');
  assert.ok(forceAt >= S.latch * 0.98, `let go at ${(forceAt / 1000).toFixed(1)} kN (latch ${S.latch / 1000})`);
  assert.ok(om < 0.8, `swung at most ${om.toFixed(2)} rad/s once open (it flapped at 2.5)`);
  assert.ok(shutAfter != null && shutAfter > 10, `shut again after ${shutAfter?.toFixed(1)} s`);
  assert.ok(vers >= SHEET.hzRunning * 2 * 0.8, `the surge's sheet stepped ${vers} times in 2 s`);
  // (the step's time in node: the world, its air, its water and all: a budget, not a measurement)
  assert.ok(ms / n < 30, `a step ${(ms / n).toFixed(1)} ms`);
  const MAX = 80000;
  const out = { pos: new Float32Array(MAX * 3), depth: new Float32Array(MAX), flow: new Float32Array(MAX * 3), cover: new Float32Array(MAX), index: new Uint32Array(MAX * 6) };
  const t = performance.now();
  for (let k = 0; k < 5; k++) puddleSheet(w.puddles, out, MAX);
  assert.ok((performance.now() - t) / 5 < 15, 'the sheet drawn anew in a few ms');
});
