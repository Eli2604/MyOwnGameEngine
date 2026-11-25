import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepAnimals } from '../src/sim/animals.js';
import { stepMonkeys } from '../src/sim/monkeys.js';
import { emitSound } from '../src/ai/perception.js';
import { SPECIES } from '../src/models/animal.js';
import { SCENARIOS } from '../src/scenarios.js';
import { depthAt } from '../src/sim/waterShy.js';

/**
 * The scene that stages the water-shy animals at a bank (?scenario=riverBank; sim/waterShy.js):
 * its stream is there between dry banks, its animals start on the west bank, and driven east
 * (a shot from the west, as the man walking that side does) they stop at the edge and call, and
 * none sets a foot in deeper than a paddle.
 */
const SC = SCENARIOS.riverBank;

test('the river bank scene: a stream between dry banks, the flock on the west one', () => {
  assert.ok(SC, 'the scene');
  const sim = createSimulation({ world: SC.world, weather: { ...SC.weather, windSpeed: 0 }, noFire: true, objects: SC.objects.filter((o) => o.type !== 'enemy') });
  const d = (x, z) => depthAt(sim, x, z, 2).depth;
  assert.ok(d(24.5, 14) > 0.4, `the stream deep (${d(24.5, 14).toFixed(2)} m)`);
  assert.ok(d(19, 14) === 0 && d(29, 14) === 0, 'its banks dry');
  const shy = (sim.world.animals ?? []).filter((a) => SPECIES[a.species]?.waterShy != null);
  assert.ok(shy.length >= 8, `${shy.length} water-shy animals`);
  for (const a of shy) assert.ok(a.p[0] < 22.5, `${a.species} on the west bank (x ${a.p[0].toFixed(1)})`);
  // the camera on the east bank looks over the stream at them
  const [cx, , cz] = SC.view.camera, [tx, , tz] = SC.view.target;
  assert.ok(cx > 26.5 && tx < 22.5, 'the view from the east bank');
  assert.ok(Math.hypot(cx - tx, cz - tz) < 14, 'near enough to see them');
});

test('driven to it, they stop at the edge and call; none goes in', () => {
  const sim = createSimulation({ world: SC.world, weather: { ...SC.weather, windSpeed: 0 }, noFire: true, objects: SC.objects.filter((o) => o.type !== 'enemy') });
  const w = sim.world;
  const shy = w.animals.filter((a) => SPECIES[a.species]?.waterShy != null);
  const monkeys = w.monkeys ?? [];
  let wettest = 0;
  const DT = 0.1;
  for (let t = 0; t < 30; t += DT) {
    w.time = (w.time ?? 0) + DT;
    w.noises = (w.noises ?? []).filter((n) => w.time - n.time < 2);
    if (t > 2 && t < 14 && Math.round(t / DT) % 25 === 0) emitSound(w, { pos: [8, 2, 14], loudness_dB: 150, kind: 'gunshot' });
    stepAnimals(sim, DT);
    stepMonkeys(sim, DT);
    for (const a of shy) wettest = Math.max(wettest, depthAt(sim, a.p[0], a.p[2], a.p[1]).depth / (SPECIES[a.species].waterShy * (a.size ?? 1) + 0.05));
  }
  const calls = (w.events ?? []).filter((e) => e.type === 'bankCall');
  const kinds = new Set(calls.map((e) => e.species));
  assert.ok(calls.length >= 3, `${calls.length} calls at the bank`);
  assert.ok(kinds.size >= 2, `more than one kind called (${[...kinds]})`);
  for (const e of calls) assert.ok(e.pos[0] > 19 && e.pos[0] < 23.3, `at the west edge (its shelving shallows) (x ${e.pos[0].toFixed(1)})`);
  assert.ok(wettest <= 1, `none deeper than it will wade (${wettest.toFixed(2)} of its limit)`);
  for (const a of shy) assert.ok(a.p[0] < 23.3, `${a.species} still on its bank`);
  for (const m of monkeys) assert.ok(m.p[0] < 23.3 || m.p[1] > 3, 'a monkey on its bank (or up a tree)');
});
