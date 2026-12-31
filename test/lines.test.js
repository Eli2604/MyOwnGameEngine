import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeLine, makeCloth, stepNet, catenaryParam, catenaryPoints, maxTension, lengthNow, cutNear, cutAlong, LINE_KINDS, piecesOf, clothPoint, cellWhole, stepLines, addNet, envOf, sagPoints, sagOfSlack, roundThroughLines } from '../src/sim/lines.js';
import { lineOfRope, syncRopeLines, pullDown } from '../src/ai/ropeLines.js';

// PLAN3 EG: one line simulation (sim/lines.js) for ropes, cables, chains, cords and hanging cloth.

const settle = (N, steps, env = { floor: -100 }) => {
  for (let i = 0; i < steps; i++) stepNet(N, 1 / 60, env);
};

test("a hanging rope's catenary against the formula (sag, the tension at the supports)", () => {
  const S = 8, L = 10;
  const N = makeLine({ kind: 'manila', points: [[0, 5, 0], [S, 5, 0]], length: L, seg: 0.2, pins: [{ s: 0, at: [0, 5, 0] }, { s: 'end', at: [S, 5, 0] }] });
  for (let k = 0; k < N.n; k++) {
    const t = k / (N.n - 1);
    N.x.set([t * S, 5 - 2 * Math.sin(Math.PI * t), 0], k * 3);
    N.px.set([t * S, 5 - 2 * Math.sin(Math.PI * t), 0], k * 3);
  }
  N.damp = 3;
  settle(N, 1200);
  const a = catenaryParam(S, 0, L);
  const sag = a * (Math.cosh(S / (2 * a)) - 1);
  const mid = 5 - N.x[(N.n >> 1) * 3 + 1];
  assert.ok(Math.abs(mid - sag) < 0.02 * sag, `sag ${mid.toFixed(3)} against ${sag.toFixed(3)}`);
  // the tension at a support: w·a·cosh(S/2a) (w = its weight a metre)
  const w = LINE_KINDS.manila.kgm * 9.81;
  const T = w * a * Math.cosh(S / (2 * a));
  assert.ok(Math.abs(maxTension(N) - T) < 0.06 * T, `T ${maxTension(N).toFixed(1)} against ${T.toFixed(1)}`);
  // and the static shape agrees with itself: its points' length is L
  const P = catenaryPoints([0, 5, 0], [S, 5, 0], L, 200);
  let len = 0;
  for (let k = 1; k < P.length; k++) len += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1], P[k][2] - P[k - 1][2]);
  assert.ok(Math.abs(len - L) < 0.01, `catenaryPoints length ${len}`);
  assert.ok(Math.abs(5 - P[100][1] - sag) < 1e-3);
  // the parabola for small sag: √(3·l·slack/8)
  assert.ok(Math.abs(sagOfSlack(10, 0.1) - Math.sqrt(0.375)) < 1e-9);
  assert.equal(sagPoints([0, 0, 0], [2, 0, 0], 0.5, 4)[2][1], -0.5);
});

test('a steel cable against a nylon rope (and a dynamic climbing rope) under the same load: the stretch by EA', () => {
  const stretch = (kind) => {
    const M = makeLine({ kind, points: [[0, 3, 0], [0, 1, 0]], pins: [{ s: 0, at: [0, 3, 0] }], loads: [{ s: 'end', kg: 80 }] });
    M.damp = 3;
    settle(M, 600);
    return { e: lengthNow(M) / M.length - 1, T: maxTension(M) };
  };
  const nylon = stretch('nylon'), wire = stretch('wire'), dyn = stretch('dynamic');
  const W = 80 * 9.81;
  // nylon: ~W/EA (1.9 %); steel ~0.02 %; a dynamic rope ~8 % (its static elongation at 80 kg)
  assert.ok(Math.abs(nylon.e - W / LINE_KINDS.nylon.EA) < 0.15 * (W / LINE_KINDS.nylon.EA), `nylon ${nylon.e}`);
  assert.ok(wire.e < 0.001, `wire ${wire.e}`);
  assert.ok(nylon.e > 50 * wire.e);
  assert.ok(dyn.e > 0.06 && dyn.e < 0.1, `dynamic ${dyn.e}`);
  // the tension at the anchor: the load and the rope's own weight
  assert.ok(Math.abs(nylon.T - W) < 0.05 * W);
});

test('a chain: a blade does not cut it, bolt cutters do; a shot at a link weakens it and it breaks there under load', () => {
  const C = makeLine({ kind: 'chain', points: [[0, 3, 0], [0, 1, 0]], pins: [{ s: 0, at: [0, 3, 0] }] });
  assert.equal(cutNear(C, [0, 2, 0], 'blade'), false);
  assert.equal(C.dmg.reduce((a, b) => a + b, 0), 0);
  assert.equal(C.events.at(-1).type, 'lineCutFailed');
  assert.equal(cutNear(C, [0, 2, 0], 'boltCutter'), true);
  assert.equal(piecesOf(C).length, 2);
  // a fibre rope parts at a blade's stroke; a steel cable is only nicked by it
  const R = makeLine({ kind: 'manila', points: [[0, 3, 0], [0, 1, 0]] });
  assert.equal(cutAlong(R, [-0.1, 2, 0], [0.1, 2, 0], 'blade'), 1);
  const Wr = makeLine({ kind: 'wire', points: [[0, 3, 0], [0, 1, 0]] });
  assert.equal(cutAlong(Wr, [-0.1, 2, 0], [0.1, 2, 0], 'blade'), 0);
  assert.equal(cutNear(Wr, [0, 2, 0], 'cutter'), true);
  // a chain hit by two rounds at one link, then loaded past what is left of it: it breaks at that link
  const H = makeLine({ kind: 'chain', points: [[0, 3, 0], [0, 1, 0]], pins: [{ s: 0, at: [0, 3, 0] }], loads: [{ s: 'end', kg: 2500 }] });
  const hit = cutNear(H, [0, 1.6, 0], 'round');
  assert.equal(hit, false);
  cutNear(H, [0, 1.6, 0], 'round', 0.05);
  // (a whole 10 mm chain holds 2.5 t: 24.5 kN of 63)
  settle(H, 120);
  assert.ok(H.parted >= 1, 'the shot link gave way');
  const ev = H.events.find((e) => e.type === 'lineParted');
  assert.ok(Math.abs(ev.pos[1] - 1.6) < 0.25, `broke at ${ev.pos[1]}`);
});

test('a rope parts at its breaking load (once, at its weakest point), its ends whip back', () => {
  // (the load put on slowly: dropped on it, it pulls twice its weight and more)
  const B = makeLine({ kind: 'cord', points: [[0, 3, 0], [0, 2, 0]], pins: [{ s: 0, at: [0, 3, 0] }], loads: [{ s: 'end', kg: 200 }] });
  B.damp = 60;
  settle(B, 120);
  assert.ok(!B.parted, `200 kg: ${maxTension(B)} N of ${LINE_KINDS.cord.breakN}`);
  const B2 = makeLine({ kind: 'cord', points: [[0, 3, 0], [0, 2, 0]], pins: [{ s: 0, at: [0, 3, 0] }], loads: [{ s: 'end', kg: 300 }] });
  settle(B2, 30);
  assert.equal(B2.parted, 1);
  const e = B2.events.find((x) => x.type === 'lineParted');
  assert.equal(e.why, 'load');
  assert.ok(e.whip > 1);
  // a steel cable parting under a heavy load whips back dangerously, its ends frayed
  const S = makeLine({ kind: 'wireThin', points: [[0, 3, 0], [0, 2, 0]], pins: [{ s: 0, at: [0, 3, 0] }], loads: [{ s: 'end', kg: 130 }] });
  settle(S, 30);
  const f = S.events.find((x) => x.type === 'lineParted');
  assert.ok(f?.fray, 'the wire frays');
});

test('steel weakens when hot, a fibre rope burns through', () => {
  const env = { floor: -100, tempAt: () => 700 };
  const W = makeLine({ kind: 'wireThin', points: [[0, 3, 0], [0, 2, 0]], pins: [{ s: 0, at: [0, 3, 0] }], loads: [{ s: 'end', kg: 80 }] });
  W.damp = 60;
  settle(W, 120, { floor: -100 });
  assert.ok(!W.parted, 'cold it holds 80 kg');
  settle(W, 600, env);
  assert.ok(W.parted >= 1, 'hot (700 °C) it does not');
  const R = makeLine({ kind: 'manila', points: [[0, 3, 0], [0, 2, 0]], pins: [{ s: 0, at: [0, 3, 0] }] });
  settle(R, 600, { floor: -100, tempAt: () => 600 });
  assert.ok(R.parted >= 1, 'manila burns through');
  const C = makeLine({ kind: 'chain', points: [[0, 3, 0], [0, 2, 0]], pins: [{ s: 0, at: [0, 3, 0] }] });
  settle(C, 600, { floor: -100, tempAt: () => 600 });
  assert.ok(!C.parted, 'a chain does not burn');
  assert.ok(C.heat[0] > 500, 'it glows');
});

test('an anchored rappel: the rope from its anchor on the roof, over the edge, down the wall; thrown as a coil it falls and runs out; a man on it holds it taut above him', () => {
  // a roof 8 m up from x < 10 (the drop on +x)
  // (and a chimney on it, the rope slung round it)
  const solid = (x, y, z) => (x < 10 && y < 8) || y < 0 || (Math.abs(x - 8.5) < 0.25 && Math.abs(z - 5) < 0.25 && y < 9);
  const w = { time: 0, events: [], ropes: [], enemies: [] };
  const sim = { world: w, solid };
  const m = { p: [9.4, 8, 5], yaw: 0 };
  const rope = { id: 'r1', kind: 'rappel', top: [10, 8, 5], bottom: [10.08, 0, 5], out: [1, 0], owner: m, lowered: true, anchor: { p: [8.7, 8.5, 5], kind: 'structure', what: 'chimney', sling: true } };
  w.ropes.push(rope);
  const N = lineOfRope(sim, rope);
  assert.ok(w.lines.includes(N));
  assert.ok(N.length >= 30, 'the kit length');
  // the coil leaves his hands: at first all of it is up by him
  const low0 = Math.min(...Array.from({ length: N.n }, (_, k) => N.x[k * 3 + 1]));
  assert.ok(low0 > 8, 'a coil in his hands');
  for (let i = 0; i < 240; i++) {
    w.time += 1 / 60;
    syncRopeLines(sim, []);
    stepLines(sim, 1 / 60);
  }
  // it has fallen and run out: down to the ground, its foot by the wall, the rest piled there
  const ys = Array.from({ length: N.n }, (_, k) => N.x[k * 3 + 1]);
  assert.ok(Math.min(...ys) < 0.1, `reaches the ground ${Math.min(...ys)}`);
  // from the anchor to the edge: pinned there
  assert.ok(Math.hypot(N.x[0] - 8.7, N.x[1] - 8.5) < 1e-6);
  const e = Math.round(N.edgeS / N.seg);
  assert.ok(Math.abs(N.x[e * 3] - 10.03) < 0.05 && Math.abs(N.x[e * 3 + 1] - 8.03) < 0.05, 'over the edge protector');
  // no point inside the roof
  for (let k = 1; k < N.n; k++) assert.ok(!solid(N.x[k * 3], N.x[k * 3 + 1], N.x[k * 3 + 2]), `point ${k} in the wall`);
  // a man on it, half way down: the rope taut from the edge to his harness (tension ~ his weight)
  m.p = [10.56, 4, 5];
  m.rope = { rope, kind: 'rappel', phase: 'down', s: 4.0 };
  for (let i = 0; i < 60; i++) {
    syncRopeLines(sim, [m]);
    stepLines(sim, 1 / 60);
  }
  // (taut: the straight way from the edge to his harness, ~3.12 m, not the 4 m he has come down, FEAT-242)
  const run = Math.hypot(10.56 - 10.03, 4.95 - 8.03);
  assert.ok(Math.abs(m.rope.lineS - N.edgeS - run) < 0.05, `taut to him: ${(m.rope.lineS - N.edgeS).toFixed(2)} of rope for ${run.toFixed(2)} m`);
  const k = N.riderPins[0];
  assert.ok(Math.abs(N.x[k * 3 + 1] - 4.95) < 0.05, 'held at his harness');
  // (no slack: every point between the edge and him on the straight line between them)
  for (let q = e + 1; q < k; q++) {
    const t = (q - e) / (k - e), y = 8.03 + (4.95 - 8.03) * t, x = 10.03 + (10.56 - 10.03) * t;
    assert.ok(Math.hypot(N.x[q * 3] - x, N.x[q * 3 + 1] - y) < 0.06, `point ${q} on the straight: off it by ${Math.hypot(N.x[q * 3] - x, N.x[q * 3 + 1] - y).toFixed(3)}`);
  }
  // pulled down: off the anchor, it falls; out of the world's ropes
  m.rope = null;
  pullDown(sim, rope);
  assert.ok(!w.ropes.includes(rope));
  for (let i = 0; i < 300; i++) stepLines(sim, 1 / 60);
  const top = Math.max(...Array.from({ length: N.n }, (_, q) => N.x[q * 3 + 1]));
  assert.ok(top < 8.2, `it has come off the roof's edge: ${top}`);
});

test('a curtain parted by a body walking through it, swinging back; cut by a blade along the stroke; holed by a round; torn when pulled hard', () => {
  const cur = makeCloth({ material: 'cotton', origin: [-0.6, 2.2, 0], u: [1, 0, 0], v: [0, -1, 0], width: 1.2, height: 2.0, pinTop: 'all' });
  const body = { p: [0, 0, -1], r: 0.27, h: 1.8, m: 80, v: [0, 1.4] };
  const env = { floor: 0, bodies: [body] };
  settle(cur, 60, env);
  let most = 0;
  for (let i = 0; i < 90; i++) {
    body.p[2] += 1.4 / 60;
    stepNet(cur, 1 / 60, env);
    // (the cloth's middle at chest height, pushed ahead of him and then over him)
    for (let k = 0; k < cur.n; k++) if (Math.abs(cur.x[k * 3 + 1] - 1.2) < 0.15 && Math.abs(cur.x[k * 3]) < 0.15) most = Math.max(most, cur.x[k * 3 + 2]);
  }
  assert.ok(most > 0.25, `pushed aside ${most}`);
  // nowhere inside his capsule
  for (let k = 0; k < cur.n; k++) {
    const y = cur.x[k * 3 + 1];
    if (y > 0.1 && y < 1.5) assert.ok(Math.hypot(cur.x[k * 3] - body.p[0], cur.x[k * 3 + 2] - body.p[2]) > 0.25, 'not inside him');
  }
  assert.ok(cur.push?.size, 'the push felt by him');
  // past it, it swings back
  body.p = [0, 0, 5];
  settle(cur, 300, env);
  const hem = clothPoint(cur, cur.cols >> 1, cur.rows - 1);
  assert.ok(Math.abs(hem[2]) < 0.15, `back ${hem[2]}`);
  // a blade's stroke down it: cut along it, the cells there gone
  // (the blade's edge swept down through it, in its plane)
  const cut = cutAlong(cur, [0.01, 2.0, 0], [0.01, 0.8, 0], 'blade', 0.05);
  assert.ok(cut > 5, `cut ${cut}`);
  const i = Math.round((0.61) / cur.dx);
  let open = 0;
  for (let j = 0; j < cur.rows - 1; j++) if (!cellWhole(cur, i - 1, j) || !cellWhole(cur, i, j)) open++;
  assert.ok(open > 5);
  // a round through it: a hole
  const w = { lines: [cur], events: [] };
  const v0 = cur.version;
  assert.equal(roundThroughLines(w, [-0.3, 0.6, -2], [0, 0, 1], 5), 1);
  assert.ok(cur.version > v0);
  // a hard pull (a man grabbing it and hauling): it tears or comes off its rail
  const sheet = makeCloth({ material: 'silk', origin: [0, 2, 0], width: 0.6, height: 0.8, pinTop: 'all', pinStrength: 40 });
  settle(sheet, 30, { floor: 0 });
  const hold = { p: [0.3, 1.2, 0] };
  const k = (sheet.cols >> 1) + (sheet.rows - 1) * sheet.cols;
  sheet.pins.set(k, { at: hold, fixed: false, strength: 0, kind: 'hand', F: 0 });
  for (let s = 0; s < 120; s++) {
    hold.p = [0.3, 1.2 - s * 0.03, s * 0.01];
    stepNet(sheet, 1 / 60, { floor: -10 });
  }
  const evs = sheet.events.map((e) => e.type);
  assert.ok(evs.includes('clothTorn') || evs.includes('clothPinPulled'), evs.join());
});

test('cost: a 30 m rope and a garment step in well under a millisecond', () => {
  const L = makeLine({ kind: 'static', points: [[0, 20, 0], [0, 0, 0]], length: 30, pins: [{ s: 0, at: [0, 20, 0] }] });
  const C = makeCloth({ material: 'cotton', origin: [0, 2, 0], width: 0.6, height: 0.8, pinTop: 3 });
  settle(L, 120, { floor: 0, windOn: true, wind: [4, 0, 0] });
  settle(C, 120, { floor: 0, windOn: true, wind: [4, 0, 0] });
  const t0 = performance.now();
  for (let i = 0; i < 120; i++) {
    L.asleep = false;
    stepNet(L, 1 / 60, { floor: 0, windOn: true, wind: [4, 0, 0] });
    stepNet(C, 1 / 60, { floor: 0, windOn: true, wind: [4, 0, 0] });
  }
  const ms = (performance.now() - t0) / 120;
  assert.ok(ms < 1.5, `${ms.toFixed(3)} ms a step`);
  // far from the camera: frozen
  const w = { lines: [], events: [], eye: [500, 0, 0], lineTier: 'medium' };
  addNet(w, L);
  stepLines({ world: w }, 1 / 60);
  assert.ok(L.frozen);
});

test('the washing line (library/models/clothesline.json): the wash as cloth on its sagging line, pushed aside by a man walking through, its pegs on the line', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { SCENARIOS, cloneScene } = await import('./scenes.js');
  const sim = createSimulation({ ...cloneScene(SCENARIOS.carrier), zone: 'garden' });
  const w = sim.world;
  const line = w.lines.find((N) => N.type === 'line');
  const wash = w.lines.filter((N) => N.type === 'cloth');
  assert.ok(line && wash.length >= 4, `${wash.length} pieces of wash`);
  for (let i = 0; i < 120; i++) stepLines(sim, 1 / 60);
  // the line sags under the wash (its ends on the posts)
  const mid = line.x[(line.n >> 1) * 3 + 1], end = line.x[1];
  assert.ok(end - mid > 0.08 && end - mid < 0.4, `sag ${(end - mid).toFixed(3)}`);
  assert.ok(wash.every((N) => [...N.pins.values()].some((P) => P.kind === 'peg')), 'pegged');
  // a man walks through the towel (across the line, at a walk)
  const towel = wash[1];
  const k = (towel.cols >> 1) + (towel.rows >> 1) * towel.cols;
  const c = [towel.x[k * 3], 0, towel.x[k * 3 + 2]];
  const g = envOf(sim).ground(c[0], c[2] - 1.2, 1.5) ?? 0;
  const man = { p: [c[0], g, c[2] - 1.2], dead: false };
  man.solid = { r: 0.27, m: 80, v: [0, 1.3] };
  w.enemies.push(man);
  let most = 0;
  for (let i = 0; i < 110; i++) {
    man.p[2] += 1.3 / 60;
    stepLines(sim, 1 / 60);
    most = Math.max(most, towel.x[k * 3 + 2] - c[2]);
  }
  assert.ok(most > 0.2, `the towel pushed aside ${most.toFixed(2)} m`);
  assert.ok([...towel.pins.values()].some((P) => P.kind === 'peg'), 'still on its pegs');
});
