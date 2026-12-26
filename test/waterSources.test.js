import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import { MODELS } from '../src/models/index.js';
import { pathEndingAt, spoutFlow } from '../src/sim/waterForce.js';

// FEAT-325. The user, 2026-12-24 (?scenario=waterWorks): "how is the water modeled to go into the square walled
// building? There is no hose or river on the terrain/in the editor?!" The pond is fed by a flume from a race on the
// terrain, the overshot wheel's flume by a leat; each water a thing in the editor.

const make = () => createSimulation({ ...JSON.parse(JSON.stringify(diskScene('waterWorks'))), noFire: true });
/** s seconds of the world's time stepped. */
const run = (sim, s) => {
  const t = sim.world.time + s;
  while (sim.world.time < t - 1e-6) sim.tick(1 / 30, { rate: 1, maxSteps: 1 });
};
/** m³ of the sheet's water over a pond's box. */
function pondVolume(w, r) {
  const P = w.puddles;
  let V = 0;
  for (let cz = Math.floor(r.min[1] / P.h); cz <= Math.floor(r.max[1] / P.h); cz++)
    for (let cx = Math.floor(r.min[0] / P.h); cx <= Math.floor(r.max[0] / P.h); cx++) V += P.depth[cx + P.nx * cz] * P.h * P.h;
  return V;
}
const inside = (r, p) => p[0] > r.min[0] - 0.3 && p[0] < r.max[0] + 0.3 && p[2] > r.min[1] - 0.3 && p[2] < r.max[1] + 0.3;

test('the pond gains water only from its feed: the flume carrying the feed race\'s water, up to its own flow', () => {
  const sim = make();
  const w = sim.world;
  const G = w.sluices[0];
  G.latch = Infinity; // (held shut: the pond's level is what comes in, nothing let out)
  run(sim, 0.5);
  const pond = w.ponds[0];
  const race = w.rivers.find((r) => r.id === 'pond-feed');
  assert.ok(race, 'the feed race: a water path of the terrain');
  // its one feed: a flume whose head is at the race's end, its lip over the pond, shut while the gate is open
  const feeds = w.spouts.filter((S) => S.stream && inside(pond, S.stream.p));
  assert.equal(feeds.length, 1, 'one stream lands in the pond');
  const F = feeds[0];
  assert.equal(F.kind, 'flume');
  assert.equal(F.source, race, 'it takes the race\'s water');
  assert.equal(F.sluice, G, 'its pond\'s flushing gate');
  assert.ok(!w.spouts.some((S) => S !== F && S.feed && inside(pond, S.p)), 'no stream of the pond\'s own (its refill 0)');
  // the race dry: nothing comes in
  race.flow = 0;
  run(sim, 0.2);
  let V0 = pondVolume(w, pond);
  run(sim, 5);
  const dry = pondVolume(w, pond) - V0;
  assert.ok(dry < 0.05, `the race dry, the pond gains ${dry.toFixed(3)} m³`);
  assert.equal(F.Qnow, 0);
  // the race running: what it brings, up to the flume's own flow (1600 l/s)
  for (const [Q, want] of [[0.6, 0.6], [3, 1.6]]) {
    race.flow = Q;
    run(sim, 0.5);
    V0 = pondVolume(w, pond);
    run(sim, 5);
    const got = pondVolume(w, pond) - V0;
    assert.ok(Math.abs(F.Qnow - want) < 1e-9, `the flume carries ${F.Qnow} m³/s`);
    assert.ok(Math.abs(got - want * 5) < want * 5 * 0.25, `the race at ${Q} m³/s: the pond gains ${got.toFixed(2)} m³ in 5 s (${(want * 5).toFixed(1)})`);
  }
});

test('the wheels take their water from the terrain\'s paths: the undershot the head race\'s current, the overshot\'s flume the leat\'s', () => {
  const sim = make();
  const w = sim.world;
  run(sim, 0.5);
  const [u, o] = w.mills;
  assert.equal(u.path, 'head-race');
  const leat = w.rivers.find((r) => r.id === 'wheel-leat');
  const fl = w.spouts.find((S) => S.kind === 'flume' && S.stream?.kind === 'wheel');
  assert.equal(fl.stream.mill, o);
  assert.equal(fl.source, leat, 'the overshot\'s flume at the leat\'s end');
  assert.ok(Math.abs(fl.Qnow - leat.flow) < 1e-9, 'it carries the leat\'s flow');
  run(sim, 8);
  assert.ok(Math.abs(o.rpm) > 3, `the overshot turns by it: ${o.rpm.toFixed(1)} rpm`);
  // the leat shut at its spring: the flume dry, its buckets no longer filled
  leat.flow = 0;
  run(sim, 0.2);
  assert.equal(fl.Qnow, 0);
});

test('a flume alone: its own flow; at a path\'s end: the path\'s, up to its own', () => {
  const f = MODELS.flume.build({ length: 3, height: 2, width: 1, flow: 500, speed: 0.9 }, { h: 0.25 });
  const S = f.spouts[0];
  assert.deepEqual([S.kind, S.Q, S.feed, S.head], ['flume', 0.5, true, [0, 2, 0]]);
  assert.ok(f.prims.length >= 4, 'its trough and trestles');
  const r = { flow: 0.2, Qout: 0.2, stations: [{ p: [-5, 2.1, 0] }, { p: [0.4, 2.1, 0] }] };
  assert.equal(pathEndingAt([r], S.head), r);
  assert.equal(pathEndingAt([r], [4, 2, 0]), null, 'not at its end');
  assert.equal(pathEndingAt([r], [0, 5, 0]), null, 'not at its height');
  assert.equal(spoutFlow({ ...S, source: null }), 0.5);
  assert.equal(spoutFlow({ ...S, source: r }), 0.2);
  assert.equal(spoutFlow({ ...S, source: { ...r, Qout: 2 } }), 0.5);
  // the wheel's flume: its head flumeLength upstream of the axle
  const o = MODELS.waterWheel.build({ kind: 'overshot', radius: 1.3, flumeLength: 4 }, { h: 0.25 });
  assert.equal(o.spouts[0].head[0], -4);
});
