import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, decodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { groundSampler } from '../src/editor/terrainMode.js';
import { stepRivers } from '../src/sim/river.js';
import { stepWaterForce } from '../src/sim/waterForce.js';
import { flowAt } from '../src/sim/stirrers.js';
import { lockStage, stepReaches } from '../src/sim/pathReaches.js';
import { readFileSync } from 'node:fs';

/**
 * A path's water held by its structures (FEAT-235 W3, sim/pathReaches.js): a gate shut raises its
 * reach upstream and lets the one below run down; let go, a jet through it and the levels converge;
 * a weir holds its reach at its crest and spills over it; a wheel's rpm follows the path's flow; a
 * lock's keeper fills and empties its chamber.
 */
const H = 0.2;
/** A 40 × 16 m terrain with a stone channel along x (−18 … 18 at z 0; the world's x 2 … 38), structures on it. */
function scene(structures = [], stroke = {}) {
  const tp = { width: 40, depth: 16, base: 2, surface: 'grass', areas: [] };
  const p = resolveParams(MODELS.terrain, tp);
  const D = layerFor(p);
  applyStroke(D, { tool: 'river', kind: 'channel', name: 'Leat', points: [[-18, 0], [18, 0]], width: 3, depth: 0.8, flow: 1.2, base: 2, lining: 'stone', bankHeight: 0.6, ...stroke }, groundSampler(terrainField(p, H)));
  tp.layer = encodeLayer(D);
  const id = decodeLayer(tp.layer).rivers[0].id;
  const sim = createSimulation({ world: { size: [40, 8, 16], h: H }, weather: { ambient: 15, windSpeed: 0, rain: 0 }, noFire: true, objects: [{ type: 'terrain', x: 20, z: 8, params: tp }, ...structures.map(([type, s, params]) => ({ type, params, onPath: { path: id, s } }))] });
  return { sim, w: sim.world, r: sim.world.rivers[0] };
}
function run(sim, T, dt = 0.05) {
  for (let s = 0; s < T - 1e-9; s += dt) {
    stepRivers(sim, dt);
    if (sim.world.sluices?.length) stepWaterForce(sim, dt);
    sim.world.time += dt;
  }
}
const lv = (r, i) => r.reach.R[i].level;

/** The water's surface at (x, z) in the world (the top of its water voxels), or null. */
const surf = (w, x, z) => flowAt(w, x, z).surface;

test('a gate shut on a path: its reach rises behind it, the one below runs down, nothing through it', () => {
  const { sim, w, r } = scene([['sluice', 18, { openAt: 0, latch: 400 }]]);
  run(sim, 0.3);
  assert.equal(r.reach.list.length, 1, 'the path cut in two at its gate');
  const k = r.reach.list[0].k;
  assert.ok(Math.abs(r.stations[k].p[0] - 20.1) < 0.6, `its station at the gate (${r.stations[k].p[0]})`);
  const up0 = lv(r, 0), dn0 = lv(r, 1), s0 = surf(w, 10, 8.1);
  run(sim, 12);
  assert.ok(lv(r, 0) > up0 + 0.2, `upstream risen: ${up0.toFixed(2)} → ${lv(r, 0).toFixed(2)} m`);
  assert.ok(lv(r, 0) <= r.reach.R[0].top + 1e-9, 'no higher than its banks');
  assert.ok(lv(r, 1) < dn0 - 0.1, `downstream run down: ${dn0.toFixed(2)} → ${lv(r, 1).toFixed(2)} m`);
  assert.ok(surf(w, 10, 8.1) >= s0 + 0.2 - 1e-6, `the water voxels risen with it (${s0} → ${surf(w, 10, 8.1)})`);
  assert.equal(r.v[k], 0, 'no current through the shut gate');
  assert.ok(Math.abs(flowAt(w, 19.4, 8.1).v[0]) < 0.12, `still water at its face (${flowAt(w, 19.4, 8.1).v[0].toFixed(2)} m/s)`);
});

test('the gate let go: a jet through its gap by the head, then the levels converge and the stream runs on', () => {
  const { sim, w, r } = scene([['sluice', 18, { openAt: 25, latch: 400 }]]);
  run(sim, 25.5);
  const k = r.reach.list[0].k, head = lv(r, 0) - lv(r, 1);
  assert.ok(w.sluices[0].open && head > 0.6, `let go with ${head.toFixed(2)} m of head`);
  run(sim, 1.5);
  const jet = r.v[k];
  assert.ok(jet > 1.5, `a jet through it: ${jet.toFixed(2)} m/s`);
  assert.ok(flowAt(w, 21, 8.1).v[0] > 0.8, `fast below it (${flowAt(w, 21, 8.1).v[0].toFixed(2)} m/s)`);
  run(sim, 30);
  assert.ok(Math.abs(lv(r, 0) - lv(r, 1)) < 0.12, `the levels converged: ${lv(r, 0).toFixed(2)} / ${lv(r, 1).toFixed(2)} m`);
  assert.ok(r.v[k] < jet * 0.6 && r.v[k] > 0.1, `the jet slowed to the stream (${r.v[k].toFixed(2)} m/s)`);
  const R1 = r.reach.R[1];
  assert.ok(Math.abs(R1.qout - 1.2) < 0.25, `the path's flow out at its end again (${R1.qout.toFixed(2)} m³/s)`);
});

test('a weir holds its reach at its crest and spills over it', () => {
  const { sim, w, r } = scene([['weir', 18, { height: 1.0 }]], { flow: 0.6 });
  run(sim, 0.3);
  const crest = w.weirs[0].crest;
  assert.ok(lv(r, 0) >= crest - 1e-9, 'its reach starts at its crest');
  run(sim, 90);
  const head = lv(r, 0) - crest;
  const want = (0.6 / (1.7 * 3)) ** (2 / 3);
  assert.ok(Math.abs(head - want) < 0.06, `over its crest by ${head.toFixed(3)} m (${want.toFixed(3)} for 0.6 m³/s)`);
  assert.ok(Math.abs(r.reach.R[0].qout - 0.6) < 0.06, `it spills what comes in (${r.reach.R[0].qout.toFixed(3)} m³/s)`);
  assert.ok(r.v[r.reach.list[0].k] > 0.5, 'the water going over its crest');
  assert.ok(lv(r, 1) < crest, 'below it, lower');
});

test('an undershot wheel on a path turns with the path\'s flow at its axle', () => {
  const rpm = (flow) => {
    const { sim, w } = scene([['waterWheel', 18, { radius: 0.8, width: 1.2, paddleDepth: 0.3, load: 20 }]], { flow });
    run(sim, 20);
    const m = w.mills[0];
    return { rpm: m.rpm, water: m.water, path: m.path };
  };
  const a = rpm(0.6), b = rpm(1.8);
  assert.ok(a.path, 'the wheel knows its path');
  assert.ok(a.rpm > 0.5, `turning at ${a.rpm.toFixed(2)} rpm in 0.6 m³/s (the water ${a.water.toFixed(2)} m/s)`);
  assert.ok(b.rpm > a.rpm * 1.6, `faster in 1.8 m³/s: ${b.rpm.toFixed(2)} rpm`);
});

test('a lock on a path: its keeper fills and empties its chamber between the two reaches', () => {
  // (the path falling 0.8 m in the middle: the lock's 12 m chamber across the step)
  const { sim, w, r } = scene([['canalLock', 18, { length: 12, cycle: 8, paddles: 0.6 }]], { points: [[-18, 0], [-3, 0], [3, 0], [18, 0]], level: 0, fall: 0.8, wp: [{}, { level: 0 }, { level: -0.8 }, {}], width: 3, flow: 0.4 });
  run(sim, 0.3);
  assert.equal(r.reach.list.length, 2, 'cut into three by its two gates');
  const L = r.reach.locks[0];
  assert.ok(L, 'its lock found');
  const seen = [];
  const at = {};
  for (let t = 0; t < 200 && (L.cycles ?? 0) < 2; t += 0.5) {
    run(sim, 0.5);
    if (seen[seen.length - 1] !== lockStage(L)) {
      seen.push(lockStage(L));
      at[lockStage(L)] = { chamber: L.chamber.level, upper: L.up.up.level, lower: L.dn.dn.level, upOpen: w.sluices.find((g) => /upper/.test(g.label)).open, dnOpen: w.sluices.find((g) => /lower/.test(g.label)).open };
    }
  }
  assert.deepEqual(seen.slice(0, 6), ['emptying', 'lowerOpen', 'filling', 'upperOpen', 'emptying', 'lowerOpen'], seen.join(' → '));
  const U = at.upperOpen, D = at.lowerOpen;
  assert.ok(Math.abs(U.chamber - U.upper) < 0.05 && U.upOpen && !U.dnOpen, `full to the upper level (${U.chamber.toFixed(2)} / ${U.upper.toFixed(2)}), only its upper gate open`);
  assert.ok(Math.abs(D.chamber - D.lower) < 0.05 && D.dnOpen, `down to the lower level (${D.chamber.toFixed(2)} / ${D.lower.toFixed(2)})`);
  assert.ok(U.upper - D.lower > 0.4, `a lift of ${(U.upper - D.lower).toFixed(2)} m`);
  assert.ok(L.cycles >= 2, `${L.cycles} cycles`);
});

test('the cost of a path\'s reaches per step (a gate, a weir: the levels every river tick)', () => {
  const { sim, w, r } = scene([['sluice', 10, { openAt: 5, latch: 400 }], ['weir', 26, { height: 0.9 }]]);
  run(sim, 6);
  const N = 400;
  const t0 = performance.now();
  run(sim, N * 0.05);
  const ms = (performance.now() - t0) / N;
  console.log(`path reaches: ${(ms * 1000).toFixed(0)} µs a step (rivers and the water force; ${r.reach.R.length} reaches, ${r.stations.length} stations)`);
  assert.ok(ms < 3, `${ms.toFixed(2)} ms a step`);
  // the reaches alone: once a river tick (0.25 s)
  const t1 = performance.now();
  for (let i = 0; i < 2000; i++) stepReaches(sim, r, 0.25);
  const us = ((performance.now() - t1) / 2000) * 1000;
  console.log(`the reaches alone: ${us.toFixed(1)} µs a river tick (${(us / 5).toFixed(1)} µs a 0.05 s step)`);
  assert.ok(us < 200, `${us.toFixed(0)} µs a tick`);
  void w;
});

test('the waterWorks scene rebuilt on water paths: its wheels on its races, its pond and gate, pumps and tip frame as before', () => {
  const S = JSON.parse(readFileSync(new URL('../public/examples/scenes/waterWorks/waterWorks.scene.json', import.meta.url), 'utf8')).scene;
  const T = S.objects.find((o) => o.type === 'terrain');
  const paths = decodeLayer(T.params.layer).rivers;
  // (and the overshot wheel's leat on its bank, FEAT-325; the pond's feed race on a bank of its own)
  assert.deepEqual(paths.map((r) => [r.id, r.kind]), [['head-race', 'race'], ['tail-race', 'race'], ['wheel-leat', 'channel']]);
  assert.deepEqual(decodeLayer(S.objects.filter((o) => o.type === 'terrain')[1].params.layer).rivers.map((r) => [r.id, r.kind]), [['pond-feed', 'race']]);
  const wheels = S.objects.filter((o) => o.type === 'waterWheel');
  assert.deepEqual(wheels.map((o) => [o.params.kind, o.onPath?.path]), [['undershot', 'head-race'], ['overshot', 'tail-race']], 'each wheel linked to its race');
  assert.ok(!JSON.stringify(S).includes('raceLength'), 'no race of its own left');
  const sim = createSimulation({ ...S, noFire: true });
  const w = sim.world;
  assert.deepEqual(w.mills.map((m) => [m.kind, m.path]), [['undershot', 'head-race'], ['overshot', 'tail-race']]);
  assert.deepEqual(w.sluices.map((g) => [g.label, g.latch, !!g.reclose]), [['sluice gate', 25000, true]], 'the flushing gate of its pond');
  assert.equal(w.reservoirsPending?.length ?? w.reservoirs?.length, 1, 'its pond');
  assert.deepEqual(w.spouts.map((s) => s.kind).sort(), ['flume', 'flume', 'flume', 'pipe', 'pipe', 'pump'], 'the overshot\'s flume, the pond\'s, the cistern\'s (FEAT-325, WP-WATER3), the pump and the pipes');
  assert.equal(w.waterJets.length, 2, 'the two hoses');
  run(sim, 12, 1 / 30);
  const [u, o] = w.mills;
  assert.ok(u.rpm > 2 && u.immersion > 0.1, `the undershot turned by its race: ${u.rpm.toFixed(1)} rpm (${u.water.toFixed(2)} m/s)`);
  assert.ok(Math.abs(o.rpm) > 3, `the overshot by its flume: ${o.rpm.toFixed(1)} rpm`);
});
