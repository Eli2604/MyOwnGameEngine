import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { defaultWeather } from '../src/sim/weather.js';
import { hydrostatic, hingeMoment, heldVolume, capacity, sloshOmega, formDrag } from '../src/sim/waterForce.js';
import { waterStirAt } from '../src/sim/stirrers.js';
import { SCENARIOS } from '../src/scenarios.js';

/** PLAN3 FL: water with weight and force (sim/waterForce.js). */
const still = { ...defaultWeather(), windSpeed: 0, ambient: 15, rain: 0 };
const world = (size, objects, o = {}) => createSimulation({ world: { size, h: o.h ?? 0.25, ground: o.ground ?? 'concrete' }, weather: still, noFire: true, objects });
const piece = (kind, x, z, y = 'auto', params = {}) => ({ type: 'furniturePiece', params: { kind, ...params }, x, z, y });
const run = (sim, s, dt = 1 / 30, each = null) => {
  for (let k = 0; k < Math.round(s / dt); k++) {
    sim.step(dt);
    each?.(k * dt);
  }
};

test('the laws: hydrostatic force ∝ depth², its moment about a top hinge, a tilted container holds less, the slosh', () => {
  // a face 1 m wide in 1 m of water: ½ρgd² = 4.9 kN; twice as deep, four times the force
  assert.ok(Math.abs(hydrostatic(1, 0, 1) - 4905) < 1);
  assert.ok(Math.abs(hydrostatic(2, 0, 1) / hydrostatic(1, 0, 1) - 4) < 1e-9, 'four times at twice the depth');
  assert.ok(Math.abs(hydrostatic(2, 0, 3) / hydrostatic(2, 0, 1) - 3) < 1e-9, 'by its width');
  assert.equal(hydrostatic(1.5, 1.5, 2), 0, 'the same water both sides: nothing');
  // about the top of a face as high as the water: ρgb·d³/3 (the centre of pressure two thirds down)
  assert.ok(Math.abs(hingeMoment(1, 1, 1) - (1000 * 9.81) / 3) < 1);
  // a round bucket tilted θ holds πR²(H − R·tanθ) (its surface at the low lip)
  const S = { R: 0.15, H: 0.3 };
  assert.ok(Math.abs(heldVolume(S, [0, 1, 0]) - capacity(S)) < 1e-9);
  const th = 0.3;
  const want = Math.PI * 0.15 ** 2 * (0.3 - 0.15 * Math.tan(th));
  assert.ok(Math.abs(heldVolume(S, [Math.sin(th), Math.cos(th), 0]) / want - 1) < 0.02, 'tilted: πR²(H − R·tanθ)');
  assert.equal(heldVolume(S, [0, -1, 0]), 0, 'upside down: none');
  assert.ok(heldVolume({ hw: 0.2, hd: 0.4, H: 0.3 }, [Math.sin(1.2), Math.cos(1.2), 0]) < 0.2 * capacity({ hw: 0.2, hd: 0.4, H: 0.3 }));
  // a bucket's water sloshes at ~1.7 Hz; a broad trough's slower
  const f = sloshOmega(0.15, 0.25) / (2 * Math.PI);
  assert.ok(f > 1.4 && f < 2, `bucket slosh ${f.toFixed(2)} Hz`);
  assert.ok(sloshOmega(1, 0.5) < sloshOmega(0.15, 0.25));
  assert.ok(Math.abs(formDrag(2, 0.5) - 0.5 * 1000 * 1.05 * 0.5 * 4) < 1e-6);
});

test('a bucket under a spout fills and gets heavier by what was poured; full, it runs over', () => {
  const sim = world([5, 3, 5], [piece('bucket', 2.5, 2.5)], { h: 0.1 });
  const w = sim.world;
  run(sim, 0.1);
  const P = w.furniture[0];
  const dry = P.body.mass;
  assert.ok(dry > 1.5 && dry < 6, `a wooden bucket of ${dry.toFixed(1)} kg`);
  const c = P.body.shapeToWorld([0, 0, 0]);
  w.spouts = [{ p: [c[0], 1.2, c[2]], v: [0, -0.3, 0], Q: 0.0005 }]; // half a litre a second
  run(sim, 20);
  const C = P.container;
  assert.equal(w.spouts[0].stream.kind, 'container', 'the stream lands in its mouth');
  assert.ok(Math.abs(C.V - 0.01) < 0.0006, `10 l poured in 20 s: ${(C.V * 1000).toFixed(2)} l`);
  assert.ok(Math.abs(P.body.mass - dry - 10) < 0.6, `heavier by the water: ${(P.body.mass - dry).toFixed(2)} kg`);
  // full (~18 l), the rest runs over onto the floor
  run(sim, 30);
  assert.ok(Math.abs(C.V - capacity(C.spec)) < 1e-4, 'full to the brim');
  assert.ok(w.puddles?.total > 0.003, 'what ran over is water on the floor');
});

test('a tipping trough fills, goes over, pours out and swings back: again and again', () => {
  const sim = world([5, 3, 5], [piece('tipTrough', 2.5, 2.5, 1.0)], { h: 0.1 });
  const w = sim.world;
  run(sim, 0.1);
  const P = w.furniture[0];
  const c = P.body.shapeToWorld([0, 0, 0]);
  w.spouts = [{ p: [c[0], 2.0, c[2]], v: [0, -0.3, 0], Q: 0.004 }];
  let tips = 0, was = 1, most = 0; // (was: upright since its last tip)
  run(sim, 60, 1 / 60, () => {
    const up = P.body.R[4];
    if (up > 0.95) was = 1;
    else if (was && up < 0.65) (tips++, (was = 0));
    most = Math.max(most, P.container.V);
  });
  assert.ok(P.container.poured > 0.05, `poured out ${(P.container.poured * 1000).toFixed(0)} l`);
  assert.ok(tips >= 2, `tipped ${tips} times in a minute`);
  assert.ok(most < capacity(P.container.spec), 'it goes over before it is full');
  assert.ok(P.hinge && !P.hinge.broken, 'on its axle');
});

test('a water wheel turns faster in a faster stream (undershot); an overshot wheel is turned by its buckets\' water', () => {
  const rpm = (flow) => {
    const sim = world([24, 6, 8], [{ type: 'waterWheel', params: { kind: 'undershot', flow, raceLength: 14 } , x: 9, z: 4 }], { ground: 'grass' });
    run(sim, 45);
    const m = sim.world.mills[0];
    return { rpm: Math.abs(m.rpm), v: m.water, imm: m.immersion };
  };
  const slow = rpm(120), fast = rpm(360);
  assert.ok(slow.imm > 0.05 && fast.imm > slow.imm, `its paddles in the race (${slow.imm.toFixed(2)}, ${fast.imm.toFixed(2)} m)`);
  assert.ok(slow.rpm > 0.5, `turning in 120 l/s: ${slow.rpm.toFixed(1)} rpm`);
  assert.ok(fast.rpm > slow.rpm * 1.3, `faster in 360 l/s: ${fast.rpm.toFixed(1)} rpm against ${slow.rpm.toFixed(1)}`);
  assert.ok(fast.v > slow.v, 'the race runs faster');
  const sim = world([24, 8, 8], [{ type: 'waterWheel', params: { kind: 'overshot', flow: 30, load: 400 }, x: 9, z: 4 }], { ground: 'grass' });
  run(sim, 30);
  const m = sim.world.mills[0];
  assert.equal(sim.world.spouts[0].stream.kind, 'wheel', 'the flume pours onto it');
  assert.ok(Math.abs(m.rpm) > 3 && Math.abs(m.rpm) < 30, `overshot: ${m.rpm.toFixed(1)} rpm`);
  assert.ok(m.waterKg > 5, `${m.waterKg.toFixed(0)} kg of water in its buckets`);
  assert.ok(m.waterTorque * m.omega > 0, 'the water\'s weight drives it the way it turns');
});

test('a hose\'s jet pushes a crate along and knocks a man over', () => {
  const sim = world([16, 5, 9], [{ type: 'hoseJet', params: { from: 1, elevation: -6 }, x: 3, z: 3 }, piece('crate', 7, 3), { type: 'hoseJet', params: { from: 1, elevation: 0, height: 1.25 }, x: 3, z: 6.5 }, { type: 'actor', params: { act: 'sit', delay: 999 }, x: 7.5, z: 6.5 }]);
  const w = sim.world;
  const b = w.furniture[0].body;
  run(sim, 0.1);
  const x0 = b.pos[0];
  run(sim, 4);
  assert.ok(b.pos[0] - x0 > 1, `the crate shoved ${(b.pos[0] - x0).toFixed(2)} m along the jet`);
  assert.ok(w.waterForceStats.jet.hits > 50, 'drops hit it');
  assert.ok(w.waterForceStats.jet.knocked >= 1, 'the man knocked off his feet');
  assert.ok(w.enemies[0].gearWet, 'and wet');
});

test('a sluice held by the water behind it; let go, the reservoir surges out and carries the crates off', () => {
  const sim = world([32, 6, 16], [{ type: 'sluice', params: { openAt: 4, length: 12, width: 9, depth: 1.6, wallHeight: 2, gateWidth: 2.4 }, x: 14, z: 8 }, piece('crate', 16.5, 10), piece('crate', 17, 6)]);
  const w = sim.world;
  run(sim, 1);
  const S = w.sluices[0];
  assert.ok(!S.open, 'shut');
  // 1.6 m of water on a leaf 2.4 m wide: ½ρgbd² ≈ 30 kN
  assert.ok(Math.abs(S.force - hydrostatic(1.6, 0, S.width)) < 2000, `${(S.force / 1000).toFixed(1)} kN on its leaf`);
  const V0 = w.puddles.total;
  assert.ok(V0 > 120, `${V0.toFixed(0)} m³ behind it`);
  const c0 = w.furniture.map((P) => P.body.pos.slice());
  run(sim, 14);
  assert.ok(S.open && S.angle > 0.2, `let go and pushed open (${S.angle.toFixed(2)} rad)`);
  assert.ok(S.up < 1.4, 'the reservoir falls');
  const moved = w.furniture.map((P, k) => Math.hypot(P.body.pos[0] - c0[k][0], P.body.pos[2] - c0[k][2]));
  assert.ok(moved.every((d) => d > 1), `the crates carried off (${moved.map((d) => d.toFixed(1)).join(', ')} m)`);
  // the surge's current is the one current: what floats in it reads its flow
  const U = waterStirAt(w, 17, 8, [0, 0]);
  assert.ok(Number.isFinite(U[0]) && Math.hypot(U[0], U[1]) < 2 * Math.sqrt(9.81 * 2), 'the sheet\'s current, no faster than its waves');
});

test('the showcase scene builds: its wheels, spouts, containers and sluice', () => {
  const sim = createSimulation({ ...SCENARIOS.waterWorks });
  const w = sim.world;
  run(sim, 1);
  assert.equal(w.mills.length, 2);
  assert.equal(w.sluices.length, 1);
  assert.ok(w.spouts.length >= 5);
  assert.ok(w.containers.length >= 4);
  assert.ok(w.spouts.filter((S) => S.stream?.kind === 'container').length >= 3, 'the pump, the pipe and the trough\'s spout each pour into theirs');
  assert.equal(w.spouts.find((S) => S.kind === 'flume').stream.kind, 'wheel');
});
