import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import { MODELS } from '../src/models/index.js';
import { outletFlow, cisternAt } from '../src/sim/cisterns.js';
import { objectEntry } from '../src/models/buildingFile.js';

// FEAT-325, WP-WATER3: a cistern as a flume's source, a visible, editable thing with its water level, feeding the flume
// and emptying or refilling by its rules (its outlet's head, its pipe, its keeper).

const make = (edit) => {
  const sc = JSON.parse(JSON.stringify(diskScene('waterWorks')));
  if (edit) edit(sc.objects.find((o) => o.type === 'cistern'));
  return createSimulation({ ...sc, noFire: true });
};
const run = (sim, s) => {
  const t = sim.world.time + s;
  while (sim.world.time < t - 1e-6) sim.tick(1 / 30, { rate: 1, maxSteps: 1 });
};

test('a cistern alone: its box, floor, outlet and inlet; its outlet\'s flow by its head over the sill', () => {
  const c = MODELS.cistern.build({ length: 3, width: 2, wallHeight: 1.5, plinth: 1, sill: 0.1, depth: 1.2, refill: 20, keeper: true, low: 0.3, high: 1.1 }, { h: 0.25 });
  const C = c.cisterns[0];
  const E = objectEntry('props/water/cistern').cistern;
  assert.deepEqual([C.min, C.max, C.floor, C.top, C.sill], [[-1.5, -1], [1.5, 1], 1, 2.5, 1.1]);
  assert.deepEqual([C.cd, C.area, C.refill, C.keeper], [E.cd, E.area, 0.02, { low: 0.3, high: 1.1 }]);
  assert.ok(C.outlet[0] > 1.5 && C.outlet[1] === 1.1 && C.inlet[0] < -1.5, 'its outlet at its front, its inlet at its back');
  assert.equal(C.depth0, 1.2, 'its water at the start');
  assert.ok(c.prims.length >= 5, 'its plinth, floor, walls and outlet');
  // Q = cd·A·√(2·g·(d − sill))
  const W = { ...C, floor: 0, sill: 0.1, shut: false };
  assert.ok(Math.abs(outletFlow(W, 1.1) - E.cd * E.area * Math.sqrt(2 * 9.81 * 1.0)) < 1e-12);
  assert.equal(outletFlow(W, 0.1), 0, 'dry at the sill');
  assert.equal(outletFlow({ ...W, shut: true }, 1.1), 0, 'shut');
  const at = { ...C, outlet: [2, 1.1, 0] };
  assert.equal(cisternAt([at], [2.3, 1.2, 0.2]), at);
  assert.equal(cisternAt([at], [5, 1.1, 0]), null, 'not at its outlet');
  assert.equal(cisternAt([at], [2, 4, 0]), null, 'not at its height');
});

test('the waterWorks cistern feeds its flume: the flume carries what the outlet passes, up to its own; the cistern empties by it', () => {
  const sim = make((o) => Object.assign(o.params, { refill: 0, keeper: false }));
  const w = sim.world;
  run(sim, 0.5);
  const C = w.cisterns[0];
  const F = w.spouts.find((S) => S.source === C);
  assert.ok(F, 'a flume whose head is at its outlet');
  assert.equal(F.kind, 'flume');
  assert.ok(Math.abs(C.depth - 1.1) < 0.05, `its water at the start ${C.depth.toFixed(3)} m`);
  run(sim, 2);
  assert.equal(F.stream.kind, 'container', 'into the water butt');
  // the flume's own 40 l/s (the outlet could pass more), the cistern down by it
  const d0 = C.depth;
  assert.ok(C.Qout > 0.04 && Math.abs(F.Qnow - 0.04) < 1e-6, `the flume carries ${F.Qnow} m³/s (the outlet ${C.Qout.toFixed(3)})`);
  run(sim, 20);
  const area = (C.max[0] - C.min[0]) * (C.max[1] - C.min[1]);
  const drop = d0 - C.depth;
  assert.ok(Math.abs(drop - (0.04 * 20) / area) < 0.03, `20 s of 40 l/s: down ${drop.toFixed(3)} m (${((0.04 * 20) / area).toFixed(3)})`);
  // the flume wider than its outlet: what the outlet passes (by its head), less as it empties, nothing at the sill
  F.Q = 1;
  run(sim, 1);
  assert.ok(F.Qnow < 0.2 && Math.abs(F.Qnow - C.Qout) < 0.02, `the outlet's flow: ${F.Qnow.toFixed(3)} m³/s`);
  run(sim, 60);
  assert.ok(C.depth - (C.sill - C.floor) < 0.03, `run down to its sill: ${C.depth.toFixed(3)} m`);
  assert.ok(F.Qnow < 0.005, 'the flume dry');
});

test('its keeper shuts the outlet at low water and opens it again when its pipe has filled it to high', () => {
  const sim = make((o) => Object.assign(o.params, { refill: 60, low: 0.8, high: 1, depth: 1.1 }));
  const w = sim.world;
  run(sim, 0.5);
  const C = w.cisterns[0];
  const F = w.spouts.find((S) => S.source === C);
  F.Q = 0.2; // (more than its pipe brings: it empties)
  const seen = [];
  let last = null;
  for (let k = 0; k < 120; k++) {
    run(sim, 1);
    const s = C.shut ? 'shut' : 'open';
    if (s !== last) seen.push([s, +C.depth.toFixed(2)]);
    last = s;
  }
  assert.ok(seen.length >= 3, `open, shut, open: ${JSON.stringify(seen)}`);
  const shut = seen.find((e) => e[0] === 'shut'), reopen = seen.slice(1).find((e) => e[0] === 'open');
  assert.ok(shut[1] <= 0.82, `shut at its low water: ${shut[1]}`);
  assert.ok(reopen[1] >= 0.98, `opened again at its high: ${reopen[1]}`);
  assert.ok(C.Qin === 0.06, 'its pipe');
});
