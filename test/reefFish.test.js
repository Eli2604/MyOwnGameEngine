import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import { waterColumn } from '../src/sim/seaLife.js';
import { emitSound } from '../src/ai/perception.js';

// FEAT-281. The user, 2026-12-24 (?scenario=reef): "The fish is stuck in the corner of the scene." The open water's
// schools (its seaLife area, z 30..70) were put at random spots of it and kept to 12 m round them: one in the
// scene's far corner (73, 55), the other at the reef's edge; none over the reef. Now the area reaches over the
// reef, its schools start inside it (away from its edges) and roam 30 m (schoolRoam).

test('the reef\'s schools start inside the water, spread over the reef and scatter from a splash', () => {
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('reef'))), noFire: true });
  const w = sim.world;
  w.eye = [45.5, 15.5, 18];
  sim.step(1 / 30);
  const open = w.marine.schools.filter((s) => s.n >= 60);
  assert.ok(open.length >= 3, `the open water's schools (${open.length})`);
  for (const s of open) {
    assert.ok(s.home[0] > 8 && s.home[0] < w.size[0] - 8 && s.home[2] > 8 && s.home[2] < w.size[2] - 8, `started inside, not in a corner (${s.home.map((v) => v.toFixed(0))})`);
  }
  const overReef = new Set(), xs = [];
  for (let i = 0; i < 30 * 60; i++) {
    sim.step(1 / 30);
    for (const s of open) {
      if (s.c[2] < 41 && s.c[2] > 14) overReef.add(s);
      xs.push(s.c[0]);
    }
  }
  assert.ok(overReef.size >= 2, `${overReef.size} schools came over the reef`);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 20, 'spread along the coast');
  const s = open[0];
  const col = waterColumn(w, s.c[0], s.c[2]);
  const before = s.scatters ?? 0;
  emitSound(w, { pos: [s.c[0] + 1.5, col.surface, s.c[2]], loudness_dB: 112, kind: 'splash', source: null });
  for (let i = 0; i < 30 * 2; i++) sim.step(1 / 30);
  assert.ok((s.scatters ?? 0) > before, 'scattered from the splash');
});
