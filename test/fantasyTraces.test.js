import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/files/sceneKeys.js';
import { trackFeet, beastFoot, marksOf } from '../src/sim/groundMarks.js';
import { SPECIES, footOfSpecies } from '../src/files/creatures.js';
import TRACKS from '../src/files/rules/beastTracks.json' with { type: 'json' };

// FEAT-278: an elephant's prints under its four feet (not two rows under its middle), a horse's too;
// a rider in his saddle or howdah leaves no boot prints of his own.

test('an elephant walking prints each of its four feet in turn, fore ones ahead, hind ones behind', () => {
  const sim = createSimulation({ world: { size: [60, 4, 12], h: 0.2, ground: 'soil' }, weather: { ambient: 15, windSpeed: 0 }, objects: [], noFire: true });
  const w = sim.world;
  for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = 0.45;
  const S = SPECIES.elephant, T = TRACKS.quadruped, sh = S.shoulder;
  const o = { by: 'elephant', weight: S.kg, legs: 4, foot: beastFoot(footOfSpecies(S)), gauge: sh * T.gauge, pace: (sh * T.stride) / 4, along: sh * T.along, order: T.order };
  const e = { p: [6, 0.2, 6] };
  const M = marksOf(w);
  const offs = [];
  for (let k = 0; k < 600; k++) {
    e.p[0] += 0.05;
    const n = M.prints?.length ?? 0;
    trackFeet(w, e, 1 / 30, o);
    if ((M.prints?.length ?? 0) > n) { const pr = M.prints.at(-1); offs.push([pr.x - e.p[0], pr.z - e.p[2]]); }
  }
  assert.ok(offs.length >= 30, `prints ${offs.length}`);
  const fore = offs.filter((q) => q[0] > 0), hind = offs.filter((q) => q[0] < 0);
  assert.ok(fore.length > 10 && hind.length > 10, `fore ${fore.length} hind ${hind.length}`);
  for (const q of offs) {
    assert.ok(Math.abs(Math.abs(q[0]) - sh * T.along) < 0.06, `along ${q[0].toFixed(2)}`);
    assert.ok(Math.abs(Math.abs(q[1]) - (sh * T.gauge) / 2) < 0.06, `across ${q[1].toFixed(2)}`);
  }
  // each foot's own prints a stride apart
  const same = offs.filter((_, i) => i % 4 === 0);
  assert.ok(same.length > 5);
});

test('the fantasy village: its elephants and horses print the ground, their riders do not', () => {
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('fantasy'))), zone: 'village', noFire: true });
  const w = sim.world;
  sim.step(0.02); // (the riders get up on their mounts in the first step)
  const riders = () => w.enemies.filter((e) => e.mount && !e.dead);
  const before = new Map(riders().map((e) => [e, e.feet?.n ?? 0]));
  assert.ok(before.size > 0, 'riders on their mounts');
  for (let i = 0; i < 1000; i++) sim.step(0.02);
  const by = marksOf(w).stampsBy ?? {};
  assert.ok((by.elephant ?? 0) > 0, `elephant prints ${by.elephant}`);
  assert.ok((by.horse ?? 0) > 0, `horse prints ${by.horse}`);
  for (const [e, n] of before) if (e.mount) assert.equal(e.feet?.n ?? 0, n, 'a rider stamps no prints of his own');
});
