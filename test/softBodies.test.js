import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSoft, addSoft, softVolume, centreOf, pierceSoft, inflate, letGo, stepSoftBodies, jiggle, SOFT_KINDS, icosphere, boxSkin, meshVolume } from '../src/sim/softBodies.js';
import { stepNet, stepLines, roundThroughLines, strokeThroughLines, SOFT_TIERS } from '../src/sim/lines.js';

// PLAN3 FF: soft bodies in the one line simulation (sim/lines.js): closed skins with a volume, a shape, lift; burst and leaks.

const DT = 1 / 60;
const run = (N, steps, env = { floor: 0 }) => {
  for (let i = 0; i < steps; i++) stepNet(N, DT, env);
};
const height = (N) => {
  let a = Infinity, b = -Infinity;
  for (let k = 0; k < N.nSurf; k++) (a = Math.min(a, N.x[k * 3 + 1])), (b = Math.max(b, N.x[k * 3 + 1]));
  return b - a;
};

test('the skins are closed and wound outward (their volume as made)', () => {
  const S = icosphere(2);
  assert.equal(S.pos.length, 162);
  const flat = new Float64Array(S.pos.flat());
  assert.ok(Math.abs(Math.abs(meshVolume(flat, S.tris)) - (4 / 3) * Math.PI) < 0.2, 'an icosphere near the unit sphere');
  const B = boxSkin([0.5, 0.25, 0.4], 0.1, 0);
  assert.ok(Math.abs(Math.abs(meshVolume(new Float64Array(B.pos.flat()), B.tris)) - 0.4) < 0.01, 'a box of its sizes');
  for (const kind of Object.keys(SOFT_KINDS)) {
    const N = makeSoft({ kind, at: [0, 2, 0] });
    assert.ok(softVolume(N) > 0, `${kind}: wound outward`);
    assert.ok(Math.abs(softVolume(N) - N.V0) < 1e-9);
  }
});

test('its volume is kept under pressure: a ball and a water bed dropped keep theirs within a few per cent', () => {
  for (const kind of ['ball', 'waterBed', 'jelly']) {
    const N = makeSoft({ kind, at: [0, 1, 0] });
    let lo = Infinity, hi = 0;
    for (let i = 0; i < 180; i++) {
      stepNet(N, DT, { floor: 0 });
      const v = softVolume(N) / N.V0;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    assert.ok(lo > 0.95 && hi < 1.05, `${kind}: V/V₀ between ${lo.toFixed(3)} and ${hi.toFixed(3)}`);
  }
});

test('a rubber ball bounces (by the pair rubber on soil), a jelly does not', () => {
  const B = makeSoft({ kind: 'ball', at: [0, 1.5, 0] });
  const ys = [];
  for (let i = 0; i < 150; i++) stepNet(B, DT, { floor: 0 }), ys.push(centreOf(B)[1]);
  const lo = ys.findIndex((y, i) => i > 0 && y > ys[i - 1] + 1e-4);
  assert.ok(lo > 0, 'it comes back up');
  const peak = Math.max(...ys.slice(lo));
  assert.ok(peak > 0.35, `its rebound reaches ${peak.toFixed(2)} m from 1.5 m`);
  // squashed as it struck: flatter than round at the bottom of its fall
  const J = makeSoft({ kind: 'jelly', at: [0, 0.6, 0] });
  const jy = [];
  for (let i = 0; i < 150; i++) stepNet(J, DT, { floor: 0 }), jy.push(centreOf(J)[1]);
  assert.ok(Math.max(...jy.slice(60)) < 0.15, 'the jelly stays down');
});

test('a ball squashes as it lands and comes back round', () => {
  const B = makeSoft({ kind: 'ball', at: [0, 2.5, 0] });
  const h0 = height(B);
  let least = h0;
  for (let i = 0; i < 90; i++) stepNet(B, DT, { floor: 0 }), (least = Math.min(least, height(B)));
  assert.ok(least < h0 * 0.97, `squashed to ${(least / h0).toFixed(3)} of its height`);
  run(B, 200);
  assert.ok(height(B) > h0 * 0.93, 'round again (as it rests: a little flat under its weight)');
});

test('a jelly wobbles and comes back to its shape', () => {
  const J = makeSoft({ kind: 'jelly', at: [0, 0.2, 0] });
  run(J, 120);
  // its shape about its middle
  const shape = () => {
    const c = centreOf(J), s = new Float64Array(J.nSurf * 3);
    for (let k = 0; k < J.nSurf; k++) for (let q = 0; q < 3; q++) s[k * 3 + q] = J.x[k * 3 + q] - c[q];
    return s;
  };
  const rest = shape();
  const off = () => {
    const s = shape();
    let d = 0;
    for (let k = 0; k < s.length; k++) d = Math.max(d, Math.abs(s[k] - rest[k]));
    return d;
  };
  // a push on its top (0.3 m/s across)
  const c = centreOf(J);
  for (let k = 0; k < J.nSurf; k++) if (J.x[k * 3 + 1] > c[1]) J.px[k * 3] -= 0.3 * (DT / J.sub);
  let far = 0;
  for (let i = 0; i < 30; i++) stepNet(J, DT, { floor: 0 }), (far = Math.max(far, off()));
  assert.ok(far > 0.002, `it sways (${far.toFixed(4)} m)`);
  run(J, 400);
  assert.ok(off() < far * 0.5, `and settles back (${off().toFixed(4)} m)`);
});

test('a balloon bursts when pierced: a dart, a round, a blade; its rags fall', () => {
  const tools = {
    dart: (N, w) => pierceSoft(w, [N.x[0], N.x[1], N.x[2]], 0.01, 'dart'),
    round: (N, w) => roundThroughLines(w, [-2, centreOf(N)[1], 0], [1, 0, 0], 4, 'round'),
    blade: (N, w) => {
      const c = centreOf(N);
      return strokeThroughLines(w, [c[0] - 0.4, c[1] + 0.3, 0], [c[0] - 0.4, c[1] - 0.3, 0], [c[0] + 0.4, c[1] + 0.3, 0], [c[0] + 0.4, c[1] - 0.3, 0]).cut;
    },
  };
  for (const [name, hit] of Object.entries(tools)) {
    const N = makeSoft({ kind: 'balloon', gas: 'helium', at: [0, 2, 0] });
    const w = { lines: [N] };
    run(N, 5);
    assert.ok(hit(N, w), `${name}: it meets the skin`);
    assert.ok(N.popped, `${name}: burst`);
    assert.ok(N.events.some((e) => e.type === 'softBurst'), `${name}: the bang`);
    run(N, 120);
    assert.ok(centreOf(N)[1] < 1.6, `${name}: its rags fall (no lift)`);
  }
});

test('a balloon blown up too far bursts (its skin past its strength by Laplace)', () => {
  const N = makeSoft({ kind: 'balloon', at: [0, 2, 0] });
  inflate(N, 1.2);
  run(N, 60);
  assert.ok(!N.popped, 'a little more: it holds');
  inflate(N, 2);
  run(N, 60);
  assert.ok(N.popped, 'too far: it bursts');
});

test('buoyancy: a helium balloon rises, one of air falls; tied, it pulls its string taut and leans in the wind', () => {
  const He = makeSoft({ kind: 'balloon', gas: 'helium', at: [0, 2, 0] });
  const Air = makeSoft({ kind: 'balloon', gas: 'air', at: [0, 2, 0] });
  run(He, 90);
  run(Air, 90);
  assert.ok(centreOf(He)[1] > 3, `helium rises (${centreOf(He)[1].toFixed(2)} m)`);
  assert.ok(centreOf(Air)[1] < 1.5, 'air falls');
  // its rise speed near the terminal one (lift against drag: ~1.5–3 m/s)
  const y0 = centreOf(He)[1];
  run(He, 60);
  const v = centreOf(He)[1] - y0;
  assert.ok(v > 1 && v < 3.5, `rising ${v.toFixed(2)} m/s`);
  const T = makeSoft({ kind: 'balloon', gas: 'helium', at: [0, 2.3, 0], string: { length: 1.2, to: [0, 1, 0] } });
  const env = { floor: 0, wind: [3, 0, 0], windOn: true };
  run(T, 300, env);
  const c = centreOf(T);
  assert.ok(Math.hypot(c[0], c[1] - 1) < 1.2 + 0.4, 'held by its string');
  assert.ok(c[1] > 1.3, 'above its knot');
  assert.ok(c[0] > 0.3, `blown downwind (${c[0].toFixed(2)} m)`);
  letGo(T);
  run(T, 120, env);
  assert.ok(centreOf(T)[1] > c[1] + 1.5, 'let go: it rises away');
});

test('a sandbag slumps where it falls and stays slumped', () => {
  const N = makeSoft({ kind: 'sandbag', at: [0, 1, 0] });
  const h0 = height(N);
  run(N, 240);
  const h1 = height(N);
  assert.ok(h1 < h0 * 0.85, `slumped from ${h0.toFixed(3)} to ${h1.toFixed(3)} m`);
  assert.ok(N.slumped > 0, 'its rest shape gave');
  run(N, 240);
  assert.ok(Math.abs(height(N) - h1) < 0.01, 'and stays so');
});

test('holed, a ball and a water bed leak down; a jelly is passed through', () => {
  const B = makeSoft({ kind: 'ball', at: [0, 0.5, 0] });
  const w = { lines: [B], events: [] };
  run(B, 30);
  assert.equal(roundThroughLines(w, [-1, centreOf(B)[1], 0], [1, 0, 0], 2), 1);
  assert.ok(!B.popped && B.holes > 0, 'holed, not burst');
  const sim = { world: w };
  for (let i = 0; i < 300; i++) stepSoftBodies(sim, DT), stepNet(B, DT, { floor: 0 });
  assert.ok(B.fill < 0.9, `let down (${B.fill.toFixed(2)})`);
  const J = makeSoft({ kind: 'jelly', at: [0, 0.2, 0] });
  run(J, 30);
  roundThroughLines({ lines: [J] }, [-1, centreOf(J)[1], 0], [1, 0, 0], 2);
  assert.ok(!J.popped && J.holes === 0, 'the jelly is whole');
});

test('soft bodies meet each other: a ball dropped on the water bed rests on it, the bed dented', () => {
  const bed = makeSoft({ kind: 'waterBed', at: [0, 0.14, 0] });
  const ball = makeSoft({ kind: 'ball', at: [0, 1, 0] });
  const w = { lines: [bed, ball], events: [] };
  const sim = { world: w };
  for (let i = 0; i < 240; i++) {
    stepSoftBodies(sim, DT);
    stepNet(bed, DT, { floor: 0 });
    stepNet(ball, DT, { floor: 0 });
  }
  let top = -Infinity;
  for (let k = 0; k < bed.nSurf; k++) top = Math.max(top, bed.x[k * 3 + 1]);
  assert.ok(centreOf(ball)[1] > 0.2, `the ball rests on the bed (${centreOf(ball)[1].toFixed(2)} m)`);
  assert.ok(Math.abs(softVolume(bed) / bed.V0 - 1) < 0.03, 'the bed keeps its water');
});

test('a body sits on the water bed: it bulges round him and holds him', () => {
  const bed = makeSoft({ kind: 'waterBed', at: [0, 0.14, 0] });
  run(bed, 60);
  const man = { a: [0, 0.6, 0], b: [0, 0.6, 0.0001], r: 0.2, m: 80 };
  let topEdge = 0;
  for (let i = 0; i < 120; i++) {
    man.a[1] = man.b[1] = Math.max(0.3, man.a[1] - 0.005);
    stepNet(bed, DT, { floor: 0, capsules: [man] });
  }
  for (let k = 0; k < bed.nSurf; k++) if (Math.abs(bed.x[k * 3]) > 0.6) topEdge = Math.max(topEdge, bed.x[k * 3 + 1]);
  assert.ok(topEdge > 0.27, `bulged at its ends (${topEdge.toFixed(3)} m)`);
  assert.ok(Math.abs(softVolume(bed) / bed.V0 - 1) < 0.04, 'its water kept');
});

test('level of detail: simulated near, breathing past the tier’s sim, still far off; a free balloon drifts as one there', () => {
  const T = SOFT_TIERS.medium;
  const w = { lines: [], events: [], eye: [0, 1, 0], lineTier: 'medium' };
  const near = addSoft(w, { kind: 'ball', at: [2, 1, 0] });
  const mid = addSoft(w, { kind: 'ball', at: [T.sim + 5, 1, 0] });
  const far = addSoft(w, { kind: 'ball', at: [T.wobble + 10, 1, 0] });
  const fly = addSoft(w, { kind: 'balloon', gas: 'helium', at: [T.sim + 5, 1, 4] });
  fly.flying = true;
  for (const N of w.lines) N.stir = 0;
  const y0 = centreOf(mid)[1], f0 = centreOf(fly)[1];
  for (let i = 0; i < 30; i++) stepLines({ world: w }, DT);
  assert.equal(near.lod, 'sim');
  assert.equal(mid.lod, 'wobble');
  assert.equal(far.lod, 'still');
  assert.equal(centreOf(mid)[1], y0, 'not stepped');
  assert.ok(centreOf(fly)[1] > f0 + 0.1, 'the free one drifts up');
  assert.ok(w.lineStats.softs === 4 && w.lineStats.softSim >= 1);
});

test('fat and muscle jiggle: it swings against the bone’s acceleration, stays within its reach and settles', () => {
  const J = { k: 220, c: 7, max: 0.02 };
  const o = jiggle(J, [0, -40, 0], 1 / 30);
  assert.ok(o[1] > 0, 'it lags behind a sudden drop');
  let peak = 0;
  for (let i = 0; i < 20; i++) peak = Math.max(peak, Math.abs(jiggle(J, [0, 0, 0], 1 / 60)[1]));
  assert.ok(peak <= 0.02 + 1e-9, 'within its reach');
  for (let i = 0; i < 240; i++) jiggle(J, [0, 0, 0], 1 / 60);
  assert.ok(Math.abs(J.o[1]) < 1e-3, 'settled');
});
