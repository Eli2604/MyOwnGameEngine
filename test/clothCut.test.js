import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCloth, makeMeshCloth, stepNet, stepLines, addNet, sweepCut, cutAlong, cellSides, cellWhole, clothHit, roundThroughLines, strokeThroughLines, slideRings, drawnOpen, boxOf, envOf, CLOTH_TIERS, LINE_TIERS, CLOTHS, WHY } from '../src/sim/lines.js';
import { bladeStroke, clothAhead, clothInWay, tugCloth, stepClothWorld, bladeOf, CLOTH_ACT } from '../src/sim/clothCut.js';
import { drapeGarment, LiveCloth, bodyCapsules } from '../src/sim/clothDrape.js';
import { CLIP_OBJECT_RULES } from '../src/sim/clipObjects.js';
import { templateGarment, CLOTH_MATERIALS } from '../src/sim/clothPattern.js';
import { QUALITY_PRESETS, TIER_SECTIONS } from '../src/render/quality.js';
import { MODELS } from '../src/models/index.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from './scenes.js';

const settle = (N, n, env = { floor: 0 }) => {
  for (let i = 0; i < n; i++) stepNet(N, 1 / 60, env);
};
const finite = (a) => {
  for (let k = 0; k < a.length; k++) if (!Number.isFinite(a[k])) return false;
  return true;
};
const count = (N, why) => N.why.reduce((s, v) => s + (v === why ? 1 : 0), 0);
const curtain = (o = {}) => makeCloth({ material: 'linen', origin: [-0.6, 2.2, 0], u: [1, 0, 0], v: [0, -1, 0], width: 1.2, height: 2.0, spacing: 0.1, pinTop: 'all', ...o });

test("a blade's stroke is the surface its edge sweeps: a slit of no width (the cells along it keep their two sides), not a swath", () => {
  const N = curtain();
  settle(N, 40);
  // the blade through the cloth (hilt this side, tip beyond), drawn down from 1.9 m to 0.5 m between two columns
  const x = -0.6 + 5.5 * N.dx;
  const n = sweepCut(N, [x, 1.9, -0.2], [x, 1.9, 0.25], [x, 0.5, -0.2], [x, 0.5, 0.25]);
  assert.ok(n > 20, `parted ${n}`);
  // only what crosses the stroke: no column of the cloth (a down constraint) went
  for (let c = N.downStart; c < N.downStart + N.cols * (N.rows - 1); c++) assert.ok(!N.broken[c], 'no thread down the cloth is cut by a stroke down it');
  assert.equal(count(N, WHY.cut), n);
  // the cells along the slit: their left and right sides there (12), top and bottom gone: two halves, each hanging from its side
  let halves = 0;
  for (let j = 0; j < N.rows - 1; j++) {
    const m = cellSides(N, 5, j);
    if ((m & 15) === 12) halves++;
    assert.ok(!(m & 16) && !(m & 32), 'cut, not burnt, not torn');
    if (cellSides(N, 3, j) !== 15) assert.fail('the cloth beside the slit is whole');
  }
  assert.ok(halves >= 12, `${halves} cells slit`);
  // the same stroke as a radius (the old way) takes the threads down it too
  const M = curtain();
  settle(M, 40);
  cutAlong(M, [x, 1.9, 0], [x, 0.5, 0], 'blade', 0.06);
  let down = 0;
  for (let c = M.downStart; c < M.downStart + M.cols * (M.rows - 1); c++) down += M.broken[c];
  assert.ok(down > 5, 'a radius takes more than the stroke');
  // the slit opens when something goes through it: its two edges part, the rest of the cloth holds
  const body = { p: [x, 0, -1], r: 0.27, h: 1.8, m: 80, v: [0, 1.3] };
  const env = { floor: 0, bodies: [body] };
  for (let i = 0; i < 50; i++) {
    body.p[2] += 1.3 / 60;
    stepNet(N, 1 / 60, env);
  }
  const k = 5 + 10 * N.cols;
  const gap = Math.hypot(N.x[(k + 1) * 3] - N.x[k * 3], N.x[(k + 1) * 3 + 1] - N.x[k * 3 + 1], N.x[(k + 1) * 3 + 2] - N.x[k * 3 + 2]);
  assert.ok(gap > N.dx * 2, `the slit pulled open ${gap.toFixed(2)} m`);
  assert.ok(finite(N.x));
  // a chain is not a blade's to cut; a rope is (the world's nets, each by its box)
  const w = { lines: [curtain()], events: [] };
  const r = strokeThroughLines(w, [0, 1.6, -0.2], [0, 1.6, 0.3], [0, 1.0, -0.2], [0, 1.0, 0.3]);
  assert.ok(r.cut > 5 && r.nets.length === 1);
  assert.equal(strokeThroughLines(w, [5, 1.6, -0.2], [5, 1.6, 0.3], [5, 1.0, -0.2], [5, 1.0, 0.3]).cut, 0, 'a stroke elsewhere cuts nothing');
});

test("a round leaves a hole where it went through (kept in the cloth's own grid), weakening the threads round it; the cloth stays whole", () => {
  const N = curtain();
  settle(N, 40);
  const w = { lines: [N], events: [], lineTier: 'high' };
  const H = clothHit(N, [0.13, 1.21, -2], [0.13, 1.21, 2]);
  assert.ok(H && Math.abs(H.pos[2]) < 0.05 && H.u >= 0 && H.u <= 1, 'where the path meets the cloth');
  const v0 = N.version;
  assert.equal(roundThroughLines(w, [0.13, 1.21, -2], [0, 0, 1], 4), 1);
  assert.equal(N.holes.length, 1);
  assert.ok(Math.abs(N.holes[0].i * N.dx - 0.73) < 0.02 && Math.abs(N.holes[0].j * N.dy - (2.2 - 1.21)) < 0.03, `the hole at ${(N.holes[0].i * N.dx).toFixed(2)}, ${(N.holes[0].j * N.dy).toFixed(2)} of the cloth`);
  assert.ok(N.version > v0, 'drawn again');
  assert.ok(cellWhole(N, H.i, H.j), 'the cell is still cloth: a hole, not a missing square');
  let weak = 0;
  for (let c = 0; c < N.nc; c++) if (N.dmg[c] > 0.3) weak++;
  assert.ok(weak > 0 && weak < 12, `${weak} threads weakened round it`);
  assert.equal(roundThroughLines(w, [3, 1.2, -2], [0, 0, 1], 4), 0, 'a miss');
  // no more than the tier keeps
  for (let i = 0; i < 60; i++) roundThroughLines(w, [-0.5 + (i % 10) * 0.1, 0.5 + Math.floor(i / 10) * 0.2, -2], [0, 0, 1], 4);
  assert.ok(N.holes.length <= CLOTH_TIERS.high.holes);
});

test("limbs and hands as capsules; a curtain's rings run along its rail after a hand and it stays gathered", () => {
  // a capsule pushes cloth out of itself (two-way with a mass)
  const N = curtain();
  settle(N, 40);
  const cap = { a: [0, 1.6, 0.02], b: [0, 0.9, 0.02], r: 0.1, m: 20 };
  const env = { floor: 0, capsules: [cap] };
  settle(N, 30, env);
  for (let k = 0; k < N.n; k++) {
    const y = N.x[k * 3 + 1];
    if (y < 0.95 || y > 1.55) continue;
    assert.ok(Math.hypot(N.x[k * 3] - cap.a[0], N.x[k * 3 + 2] - cap.a[2]) > cap.r - 0.02, 'no point inside the capsule');
  }
  assert.ok(N.push?.size, 'felt by what pushes');
  // a curtain on a rail: 1.6 times the cloth, in pleats; its first ring tied to the rail's end
  const sim = createSimulation({ world: { size: [10, 4, 10], h: 0.2, ground: 'soil' }, objects: [{ type: 'curtain', params: { kind: 'single', width: 1.6 }, x: 5, z: 5 }], noFire: true });
  const w = sim.world;
  const C = w.lines.find((M) => M.rail);
  assert.ok(C && C.rail.rings.length >= 5 && C.rail.rings[0].fixed, 'on its rings');
  const span0 = C.rail.rings.at(-1).s - C.rail.rings[0].s;
  assert.ok(Math.abs(span0 - 1.6) < 0.05, `hung over ${span0.toFixed(2)} m of rail`);
  assert.ok((C.cols - 1) * C.dx > 1.6 * 1.5, 'cut fuller than its rail');
  for (let i = 0; i < 180; i++) stepLines(sim, 1 / 60);
  assert.ok(Math.abs(C.rail.rings.at(-1).s - C.rail.rings[0].s - span0) < 0.02, 'hanging in its pleats, its rings stay where they are');
  assert.equal(drawnOpen(C), 0);
  // a hand takes its free edge and carries it to the fixed end
  const k = C.cols - 1 + Math.round(0.9 / C.dy) * C.cols;
  const hand = { p: [C.x[k * 3], C.x[k * 3 + 1], C.x[k * 3 + 2]] };
  C.pins.set(k, { at: hand, fixed: false, strength: 0, kind: 'hand', F: 0, last: null });
  const u = C.rail.u;
  for (let i = 0; i < 90; i++) {
    hand.p = [hand.p[0] - u[0] * 0.016, hand.p[1], hand.p[2] - u[2] * 0.016];
    stepLines(sim, 1 / 60);
  }
  C.pins.delete(k);
  const open = drawnOpen(C);
  assert.ok(open > 0.5, `drawn ${open.toFixed(2)} open`);
  for (let i = 0; i < 240; i++) stepLines(sim, 1 / 60);
  assert.ok(drawnOpen(C) > open - 0.1, `let go, it stays gathered: ${drawnOpen(C).toFixed(2)}`);
  for (let q = 1; q < C.rail.rings.length; q++) assert.ok(C.rail.rings[q].s > C.rail.rings[q - 1].s, 'the rings in their order');
  assert.equal(count(C, WHY.load), 0, 'nothing torn by it');
  assert.equal(slideRings(C), false, 'at rest');
});

test('a vehicle is a box: it carries a curtain before it and over it; its mirror, a snag, catches the cloth and rips it or takes it off its rings', () => {
  const N = curtain({ origin: [-1.2, 2.3, 0], width: 2.4, height: 2.2, pinTop: 3, pinStrength: 120 });
  settle(N, 60);
  // (heading along +z: sim/lines.js boxes: half [along, up, across])
  const car = { c: [0, 0.75, -3.2], yaw: 0, half: [2.1, 0.7, 0.9], v: [0, 6], m: 1400 };
  const env = { floor: 0, boxes: [car] };
  let inside = 0;
  for (let i = 0; i < 80; i++) {
    car.c[2] += 6 / 60;
    stepNet(N, 1 / 60, env);
    for (let k = 0; k < N.n; k++) {
      const dx = Math.abs(N.x[k * 3] - car.c[0]), dy = Math.abs(N.x[k * 3 + 1] - car.c[1]), dz = Math.abs(N.x[k * 3 + 2] - car.c[2]);
      if (dx < 0.88 && dy < 0.68 && dz < 2.08) inside++;
    }
  }
  assert.equal(inside, 0, 'no cloth inside the car');
  assert.ok(finite(N.x));
  let over = 0;
  for (let k = 0; k < N.n; k++) if (N.x[k * 3 + 2] > 0.3) over++;
  assert.ok(over > 20, `carried along by it: ${over} points`);
  // a snag passing through a hanging cloth: it catches (a pin that follows it), and as it goes on the cloth rips or comes off
  const M = curtain({ pinStrength: 150 });
  settle(M, 60);
  const snag = { p: [0, 1.2, -0.6], v: [0, 0, 5], r: 0.06, name: "a car's mirror" };
  const e2 = { floor: 0, snags: [snag] };
  for (let i = 0; i < 90; i++) {
    snag.p[2] += 5 / 60;
    stepNet(M, 1 / 60, e2);
  }
  const ev = M.events.map((e) => e.type);
  assert.ok(ev.includes('clothSnagged'), 'caught on it');
  assert.ok(ev.includes('clothTorn') || ev.includes('clothPinPulled') || ev.includes('clothOffSnag'), `and pulled: ${[...new Set(ev)].join()}`);
  assert.ok(count(M, WHY.load) > 0 || M.pins.size < M.cols, 'ripped, or off its rings');
  assert.ok(finite(M.x));
  // a still snag does not catch a cloth that hangs still beside it
  const S = curtain();
  settle(S, 60);
  settle(S, 60, { floor: 0, snags: [{ p: [0, 1.2, 0.02], r: 0.06 }] });
  assert.ok(!S.events.some((e) => e.type === 'clothSnagged'), 'a drift is not a catch');
});

test('hanging cloth by distance and budget: simulated near while the points last, swaying past that, still far off; taut cloth only while stirred', () => {
  // the one table (render/quality.js): the lines' and the hanging cloth's tiers
  assert.equal(CLOTH_TIERS.high, QUALITY_PRESETS.high.hangCloth);
  assert.equal(LINE_TIERS.low, TIER_SECTIONS.lines.low);
  for (const [a, b] of [['ultra', 'high'], ['high', 'medium'], ['medium', 'low'], ['low', 'lowest']]) {
    assert.ok(CLOTH_TIERS[a].sim > CLOTH_TIERS[b].sim && CLOTH_TIERS[a].sway > CLOTH_TIERS[b].sway && CLOTH_TIERS[a].points > CLOTH_TIERS[b].points && CLOTH_TIERS[a].sub >= CLOTH_TIERS[b].sub, `${a} over ${b}`);
  }
  const w = { lines: [], events: [], lineTier: 'medium', eye: [0, 1.5, 0], time: 0 };
  const sim = { world: w, weather: { windSpeed: 3, windDir: 0 } };
  const at = (z, o = {}) => addNet(w, curtain({ origin: [-0.6, 2.2, z], ...o }));
  const near = at(4), mid = at(40), far = at(200), calm = at(6, { calm: true });
  // (a cloth just hung settles wherever it is, in the time the step has for it: past that)
  for (let i = 0; i < 240; i++) stepLines(sim, 1 / 60);
  assert.equal(near.lod, 'sim');
  assert.equal(mid.lod, 'sway');
  assert.equal(far.lod, 'still');
  assert.ok(far.frozen);
  assert.equal(calm.lod, 'sway', 'taut cloth is not simulated while nothing touches it');
  const moved = (N) => N._moved;
  const m0 = [moved(near), moved(mid), moved(far), moved(calm)];
  for (let i = 0; i < 30; i++) stepLines(sim, 1 / 60);
  assert.ok(moved(near) > m0[0] && moved(mid) === m0[1] && moved(far) === m0[2] && moved(calm) === m0[3], 'only the near one stepped');
  assert.equal(w.lineStats.clothSim, 1);
  assert.equal(w.lineStats.clothSway, 2);
  assert.equal(w.lineStats.clothStill, 1);
  // a cut stirs it: simulated for a while, then swaying again
  cutAlong(mid, [-0.3, 1.5, 40], [0.3, 1.5, 40]);
  stepLines(sim, 1 / 60);
  assert.equal(mid.lod, 'sim', 'stirred');
  for (let i = 0; i < 300; i++) stepLines(sim, 1 / 60);
  assert.equal(mid.lod, 'sway');
  // somebody at a taut cloth: his to part
  w.enemies = [{ p: [0, 0, 5.6], solid: { r: 0.27, m: 80, v: [0, 1] } }];
  stepLines(sim, 1 / 60);
  assert.equal(calm.lod, 'sim');
  w.enemies = [];
  // the budget: more cloth near than the tier steps at once: the nearest simulated, the rest sway
  const w2 = { lines: [], events: [], lineTier: 'lowest', eye: [0, 1.5, 0], time: 0 };
  const sim2 = { world: w2, weather: { windSpeed: 3, windDir: 0 } };
  for (let q = 0; q < 6; q++) addNet(w2, curtain({ origin: [-0.6, 2.2, 1 + q * 0.8] })).stir = 0;
  for (let i = 0; i < 4; i++) stepLines(sim2, 1 / 60); // (the lowest tier's cloth steps 20 times a second)
  assert.ok(w2.lineStats.clothPoints <= CLOTH_TIERS.lowest.points, `${w2.lineStats.clothPoints} points stepped`);
  assert.ok(w2.lineStats.clothSim >= 1 && w2.lineStats.clothSway >= 4, JSON.stringify(w2.lineStats));
  assert.equal(w2.lines[0].lod, 'sim', 'the nearest');
  assert.equal(w2.lines[0].sub, CLOTH_TIERS.lowest.sub, 'its small steps the tier’s');
});

test('cloth placed in scenes (library/models/curtain.json, tent.json …: the cloth works): curtains, a tent, a stall, a banner, a flag, a tarpaulin: hung as cut, nothing rips as it settles', () => {
  for (const k of ['curtain', 'tent', 'marketStall', 'banner', 'flag', 'tarpaulin', 'clothWalker']) assert.ok(MODELS[k]?.build && MODELS[k].label, k);
  const sim = createSimulation({
    world: { size: [30, 7, 20], h: 0.2, ground: 'soil' },
    weather: { windSpeed: 4, windDir: 30 },
    objects: [
      { type: 'curtain', params: {}, x: 4, z: 4 },
      { type: 'curtain', params: { kind: 'strips' }, x: 8, z: 4 },
      { type: 'curtain', params: { kind: 'beads', width: 1 }, x: 11, z: 4 },
      { type: 'banner', params: {}, x: 14, z: 4 },
      { type: 'flag', params: {}, x: 17, z: 4 },
      { type: 'marketStall', params: {}, x: 6, z: 12 },
      { type: 'tent', params: {}, x: 14, z: 12 },
      { type: 'tarpaulin', params: {}, x: 22, z: 12 },
    ],
    noFire: true,
  });
  const w = sim.world;
  w.eye = [14, 2, 8];
  w.lineTier = 'ultra';
  const cloths = w.lines.filter((N) => N.type === 'cloth');
  const by = (name) => cloths.filter((N) => N.name === name);
  assert.equal(cloths.length, 13);
  // the pair on its rail, in pleats; the strips and the beads: strands side by side, nothing of them missing
  assert.equal(by('the left curtain').length + by('the right curtain').length, 2);
  for (const N of [...by('the left curtain'), ...by('the right curtain')]) assert.ok(N.rail && N.draw && !N.wall && N.look.kind === 'plain');
  const strips = by('the strip curtain')[0], beads = by('the bead curtain')[0];
  assert.ok(strips.strips && strips.material === 'pvc' && beads.strips && beads.material === 'beads');
  let slitCells = 0;
  for (let j = 2; j < strips.rows - 1; j++) for (let i = 0; i < strips.cols - 1; i++) if ((cellSides(strips, i, j) & 15) === 12) slitCells++;
  assert.ok(slitCells > 50, `${slitCells} cells between the strips (their halves drawn: no gap)`);
  assert.equal(count(strips, WHY.cut) + count(strips, WHY.load), 0, 'cut as made, not by a blade');
  // the banner's swallowtail, the flag's hoist
  const ban = by('the banner')[0];
  assert.ok(ban.cell0.some((c) => !c) && ban.pins.size === ban.cols, 'its tail cut out, hung all along its bar');
  assert.equal(by('the flag')[0].pins.size, by('the flag')[0].rows, 'its hoist on the halyard');
  // the tent: one sheet over the ridge, staked; gable, flaps; walls a man does not push through
  const wall = by("the tent's wall")[0], flaps = by("the tent's door flap");
  assert.ok(wall.wall && wall.calm && !wall.draw && flaps.length === 2 && flaps.every((N) => !N.wall && N.draw));
  let top = -Infinity, foot = Infinity;
  for (let k = 0; k < wall.n; k++) (top = Math.max(top, wall.x[k * 3 + 1])), (foot = Math.min(foot, wall.x[k * 3 + 1]));
  assert.ok(top - foot > 2.4 && top - foot < 2.8, `over its ridge: ${(top - foot).toFixed(2)} m high`);
  assert.ok([...wall.pins.values()].filter((P) => P.kind === 'stake').length >= 6, 'staked');
  // the awning: sloped, a valance; the tarpaulin over its load (still boxes)
  assert.ok(by("the stall's awning")[0].calm && by('the tarpaulin')[0].boxes.length === 1);
  assert.equal(w.snags.length, 1, "the nail in the stall's post");
  // settled in a wind: nothing torn, nothing off its rings or stakes, all of it where it was hung
  const pins0 = cloths.map((N) => N.pins.size);
  for (let i = 0; i < 300; i++) stepLines(sim, 1 / 60);
  cloths.forEach((N, q) => {
    assert.ok(finite(N.x), N.name);
    assert.equal(count(N, WHY.load), 0, `${N.name}: nothing ripped`);
    assert.equal(N.pins.size, pins0[q], `${N.name}: on its ${N.hung}`);
    const B = boxOf(N, true);
    assert.ok(B[1] > 0.15 && B[4] < 6, `${N.name}: between ${B[1].toFixed(2)} and ${B[4].toFixed(2)} m`);
  });
  assert.ok(!w.events.some((e) => e.type === 'clothTorn' || e.type === 'clothPinPulled'), 'no word of a rip');
  const hem = by('the left curtain')[0];
  assert.ok(boxOf(hem)[1] < 1.3, `the curtain hangs down from its rail, blown out by the wind (not lying on the rail): its hem at ${boxOf(hem)[1].toFixed(2)} m`);
  // the tarpaulin lies over its load, not in it
  const tarp = by('the tarpaulin')[0], Bx = tarp.boxes[0];
  for (let k = 0; k < tarp.n; k++) {
    const dx = Math.abs(tarp.x[k * 3] - Bx.c[0]), dy = tarp.x[k * 3 + 1] - Bx.c[1], dz = Math.abs(tarp.x[k * 3 + 2] - Bx.c[2]);
    assert.ok(!(dx < Bx.half[2] - 0.02 && dz < Bx.half[0] - 0.02 && Math.abs(dy) < Bx.half[1] - 0.02), 'no point of it inside the load');
  }
});

test('a man at cloth in his way: at a walk his hand draws the curtain aside, a tent wall he cuts his way through; without a blade he shoulders it', () => {
  const sim = createSimulation({
    world: { size: [24, 5, 16], h: 0.2, ground: 'soil' },
    objects: [
      { type: 'curtain', params: {}, x: 6, z: 8 },
      { type: 'tent', params: {}, x: 14, z: 8 },
      { type: 'clothWalker', params: { x1: 0, z1: 6, pace: 1.3, wait: 30, dress: 'soldier', blade: false, then: 'once' }, x: 6, z: 5 },
      { type: 'clothWalker', params: { x1: 0, z1: 7.6, pace: 1.3, wait: 30, dress: 'soldier', blade: true, then: 'once' }, x: 14.9, z: 4.2 },
    ],
    noFire: true,
  });
  const w = sim.world;
  w.eye = [10, 2, 8];
  w.lineTier = 'high';
  const [a, b] = w.enemies.filter((e) => e.clothWalk);
  assert.ok(a && b && a.guardCtl && !bladeOf(a) && bladeOf(b) === 'knife');
  const curtains = w.lines.filter((N) => N.rail), wall = w.lines.find((N) => N.wall && N.name === "the tent's wall");
  const seen = { draw: false, cut: false, drawClip: false, cutClip: false, stood: 0 };
  const zb = [];
  for (let i = 0; i < 60 * 12; i++) {
    const z0 = b.p[2], cutting = b.clothAct?.kind === 'cut';
    sim.step(1 / 60);
    if (cutting && b.clothAct?.kind === 'cut') zb.push(Math.abs(b.p[2] - z0));
    if (a.clothAct?.kind === 'draw') (seen.draw = true), (seen.drawClip ||= a.anim === 'curtainAside');
    if (b.clothAct?.kind === 'cut') (seen.cut = true), (seen.cutClip ||= b.anim === 'clothSlash');
  }
  assert.ok(seen.draw && seen.drawClip, 'he drew the curtain aside (its clip)');
  assert.ok(Math.max(...curtains.map(drawnOpen)) > 0.2, `the curtain left gathered: ${curtains.map((N) => drawnOpen(N).toFixed(2))}`);
  assert.ok(a.p[2] > 10.5, `through it: z ${a.p[2].toFixed(2)}`);
  assert.equal(curtains.reduce((s, N) => s + count(N, WHY.load) + count(N, WHY.cut), 0), 0, 'the curtain whole');
  assert.ok(seen.cut && seen.cutClip, 'he cut his way through (its clip)');
  assert.ok(zb.length > 60 && Math.max(...zb) < 1e-3, 'standing while he cuts');
  assert.ok(count(wall, WHY.cut) > 30, `the wall slit: ${count(wall, WHY.cut)} threads`);
  assert.ok(b.p[2] > 11, `through both walls: z ${b.p[2].toFixed(2)}`);
  const names = w.events.filter((e) => e.type === 'clothAct' || e.type === 'clothSlit').map((e) => e.name);
  assert.ok(names.some((n) => /draws .* aside/.test(n)) && names.some((n) => /cuts his way through/.test(n)) && names.some((n) => /slit from head height/.test(n)), names.join('; '));
  // what he does by what he is and how he goes (the same asked by ai/squad.js and ai/enemies.js as they move a man)
  const flap = w.lines.find((N) => N.name === "the tent's door flap");
  const B = boxOf(flap);
  const man = (o = {}) => ({ p: [B[0] + 0.6, a.p[1], (B[2] + B[5]) / 2], yaw: -Math.PI / 2, name: 'He', ...o });
  const m1 = man();
  assert.ok(clothInWay(w, m1)?.N === flap);
  // (FEAT-456 WP-SKILLDOOR: he stands while his hand draws it aside, then steps through: clipObjects.json curtain)
  assert.equal(clothAhead(sim, m1, 1 / 60, { speed: 1.3 }), CLIP_OBJECT_RULES.curtain.standPace);
  assert.equal(m1.clothAct.kind, 'draw');
  assert.equal(m1.clothClip.clip, 'curtainAside');
  const m2 = man();
  assert.equal(clothAhead(sim, m2, 1 / 60, { speed: 3.4 }), CLOTH_ACT.barge.pace, 'at a run he barges through');
  assert.ok(!m2.clothAct);
  const back = w.lines.find((N) => N.name === "the tent's back wall"), Bb = boxOf(back);
  const m3 = { p: [Bb[0] - 0.5, a.p[1], (Bb[2] + Bb[5]) / 2], yaw: Math.PI / 2, name: 'He' };
  assert.equal(clothAhead(sim, m3, 1 / 60, { speed: 1.3 }), CLOTH_ACT.barge.wall, 'no blade: he shoulders the wall, slowly');
  const m4 = { p: m3.p.slice(), yaw: m3.yaw, name: 'He', kit: { primary: 'rifle' } };
  assert.equal(clothAhead(sim, m4, 1 / 60, { speed: 1.3 }), 0, 'a soldier: his knife out, he stands and cuts');
  assert.equal(m4.clothAct.kind, 'cut');
});

test("the fighting's strokes: a sword's cut through a banner in its way; the stroke given to the man it lands on in his own frame; your pull takes a curtain off its rings", () => {
  const sim = createSimulation({
    world: { size: [12, 5, 12], h: 0.2, ground: 'soil' },
    objects: [
      { type: 'banner', params: { pole: 2.6, height: 2.0, tail: 'straight' }, x: 6, z: 6 },
      { type: 'curtain', params: { kind: 'single', width: 1.4, ringStrength: 25 }, x: 3, z: 6 },
    ],
    noFire: true,
  });
  const w = sim.world;
  for (let i = 0; i < 60; i++) stepLines(sim, 1 / 60);
  const ban = w.lines.find((N) => N.name === 'the banner');
  const B = boxOf(ban);
  const g = B[1] - 0.4;
  const knight = { p: [(B[0] + B[3]) / 2, g, B[2] - 0.75], yaw: 0, kit: { primary: 'longsword' }, name: 'the knight' };
  assert.equal(bladeOf(knight), 'longsword');
  const foe = { p: [knight.p[0], g, knight.p[2] + 1.5], yaw: Math.PI, looks: { cloth: 'x' } };
  w.enemies.push(foe);
  const r = bladeStroke(sim, knight, 'cut', { target: foe });
  assert.ok(r.cut > 5 && r.nets[0] === ban, `the banner cut: ${r.cut}`);
  assert.equal(r.wear, 1);
  assert.equal(foe.clothCutN, 1);
  // (he faces the knight: the knight's right is his left (+x of his own frame), the blow comes down across his front)
  const S = foe.clothCuts[0];
  assert.ok(S.a0[2] > 0.5 && S.a0[2] < 1.4 && S.a0[1] > S.a1[1] && S.a0[0] > 0 && S.a1[0] < 0, `in his own frame: ${S.a0.map((v) => v.toFixed(2))} → ${S.a1.map((v) => v.toFixed(2))}`);
  assert.ok(w.events.some((e) => e.type === 'clothStroke' && e.blade === 'longsword'));
  // a thrust: a short rip where the point goes in
  const ban2 = count(ban, WHY.cut);
  bladeStroke(sim, { ...knight, p: [knight.p[0] + 0.25, g, knight.p[2] + 0.1] }, 'thrust', {});
  assert.ok(count(ban, WHY.cut) > ban2 && count(ban, WHY.cut) - ban2 < r.cut, 'a thrust rips less than a cut');
  // bare hands: grab the curtain and haul: off its rings (25 N each here), or ripped
  const cur = w.lines.find((N) => N.rail), Bc = boxOf(cur);
  const me = { p: [(Bc[0] + Bc[3]) / 2, g, Bc[2] - 0.6], yaw: 0, name: 'You', isPlayer: true };
  const rings = cur.pins.size;
  assert.equal(tugCloth(sim, me), cur);
  assert.ok([...cur.pins.values()].some((P) => P.kind === 'hand'));
  for (let i = 0; i < 90; i++) {
    w.time += 1 / 60;
    stepClothWorld(sim, 1 / 60);
    stepLines(sim, 1 / 60);
  }
  assert.ok(![...cur.pins.values()].some((P) => P.kind === 'hand'), 'let go');
  assert.ok(cur.pins.size < rings || count(cur, WHY.load) > 0, `off its rings (${rings} → ${cur.pins.size}) or ripped`);
});

test('the clothes on the people are nets of the one line simulation: a cloak moves with the wind, tethered; a blade cuts it', () => {
  const D = drapeGarment(templateGarment('cloak'));
  const C = new LiveCloth(D);
  const caps = bodyCapsules().map((c) => ({ a: c.a, b: c.b, r: c.r }));
  for (let k = 0; k < 40; k++) C.step(1 / 30, D.pos, caps, [0, 0, -6, 0.5], { iters: 4, mat: CLOTH_MATERIALS.wool });
  const N = C.net;
  assert.ok(N && N.type === 'cloth' && N.mesh && N.n === C.pts.length && N.n < D.n, `a net of ${N.n} of its ${D.n} points`);
  assert.ok(N.M.strength === CLOTHS.wool.strength && Math.abs(N.M.gsm - CLOTH_MATERIALS.wool.weight) < 1e-9, 'its cloth from the shared table, its weight the garment’s');
  assert.ok(finite(C.pos));
  let back = 0;
  for (const i of C.act) back += C.pos[i * 3 + 2] - D.pos[i * 3 + 2];
  assert.ok(back / C.active < -0.02, `blown back ${(back / C.active).toFixed(3)} m`);
  // his limbs are capsules of the solver: no live point inside one
  for (const i of C.act)
    for (const c of caps) {
      const ab = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]], ap = [C.pos[i * 3] - c.a[0], C.pos[i * 3 + 1] - c.a[1], C.pos[i * 3 + 2] - c.a[2]];
      const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
      // (but where its tether holds it nearer: a cloak's neck on his shoulders)
      const far = Math.hypot(C.pos[i * 3] - D.pos[i * 3], C.pos[i * 3 + 1] - D.pos[i * 3 + 1], C.pos[i * 3 + 2] - D.pos[i * 3 + 2]) > D.live[i] * 0.35 - 1e-3;
      assert.ok(far || Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t) > c.r - 0.004, 'outside his limbs');
    }
  // a cut across his back at waist height (in the garment's own frame: x to his left, z ahead): the triangles it passes through gone
  const tris = D.idx.length / 3;
  const n = C.cut([-0.5, 1.05, -0.05], [-0.5, 1.05, -0.6], [0.5, 0.95, -0.05], [0.5, 0.95, -0.6], D.pos);
  assert.ok(n > 6 && n < tris / 3, `${n} of ${tris} triangles cut through`);
  assert.equal(C.index().length, (tris - n) * 3);
  let parted = 0;
  for (let c = 0; c < N.structEnd; c++) parted += N.broken[c];
  assert.ok(parted > 4, `${parted} of its net's edges parted`);
  assert.equal(C.cut([-0.5, 3, 0], [-0.5, 3, -0.6], [0.5, 3, 0], [0.5, 3, -0.6], D.pos), 0, 'a stroke over his head cuts nothing');
  // it still moves, what was cut hangs freer, never past its tether
  const before = Float32Array.from(C.pos);
  for (let k = 0; k < 40; k++) C.step(1 / 30, D.pos, caps, [0, 0, -6, 0.5], { iters: 4, mat: CLOTH_MATERIALS.wool });
  assert.ok(finite(C.pos));
  let moved = 0;
  for (let i = 0; i < D.n; i++) {
    moved = Math.max(moved, Math.abs(C.pos[i * 3 + 1] - before[i * 3 + 1]));
    assert.ok(Math.hypot(C.pos[i * 3] - D.pos[i * 3], C.pos[i * 3 + 1] - D.pos[i * 3 + 1], C.pos[i * 3 + 2] - D.pos[i * 3 + 2]) <= D.live[i] * 0.35 + 1e-4, 'within its tether');
  }
  assert.ok(moved > 0.002, 'the cut cloth settles anew');
  // a mesh of any cloth: edges soft when pushed (it folds), hard when pulled
  const sq = makeMeshCloth({ pos: [0, 1, 0, 0.1, 1, 0, 0, 0.9, 0, 0.1, 0.9, 0], edges: [0, 1, 0, 2, 1, 3, 2, 3, 1, 2], rest: [0.1, 0.1, 0.1, 0.1, Math.SQRT2 * 0.1], bends: [], bendRest: [], tris: [0, 2, 1, 1, 2, 3], free: [0, 0, 1, 1], material: 'silk' });
  settle(sq, 60, {});
  assert.ok(Math.abs(Math.hypot(sq.x[6] - sq.x[0], sq.x[7] - sq.x[1], sq.x[8] - sq.x[2]) - 0.1) < 0.004, 'it hangs at its length');
});

test('the showcase (clothMarket): stalls, curtains, a tent, banners and a washing line; men on their rounds; what it costs a step by tier', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.clothMarket));
  const w = sim.world;
  const cloths = w.lines.filter((N) => N.type === 'cloth');
  assert.ok(cloths.length >= 20, `${cloths.length} cloths`);
  // (5: the four men of the market and the Pirate (from a picture), WP-SHELLWORLD's walker: without his shell in the
  // local library he walks as the stand-in figure; the sim is the same either way)
  assert.equal(w.enemies.filter((e) => e.clothWalk).length, 5);
  assert.ok(sim.spawn.knife, 'you start with a knife');
  const pts = cloths.reduce((s, N) => s + N.n, 0);
  w.eye = SCENARIOS.clothMarket.view.camera.slice();
  const cost = {};
  for (const tier of ['ultra', 'medium', 'lowest']) {
    w.lineTier = tier;
    let ms = 0, most = 0, n = 0;
    for (let i = 0; i < 240; i++) {
      sim.step(1 / 60);
      if (i < 60) continue;
      ms += w.lineStats.ms;
      most = Math.max(most, w.lineStats.clothPoints);
      n++;
    }
    cost[tier] = { ms: +(ms / n).toFixed(2), points: most, ...Object.fromEntries(['clothSim', 'clothSway', 'clothStill', 'clothLate'].map((k) => [k, w.lineStats[k]])) };
    assert.ok(most <= 2 * CLOTH_TIERS[tier].points + 2400, `${tier}: at most its budget stepped (and what the men stir: a tent's walls, the curtains they go through): ${most}`);
  }
  console.log(`clothMarket: ${cloths.length} cloths, ${pts} points; the lines' step by tier: ${JSON.stringify(cost)}`);
  assert.ok(cost.lowest.points < cost.ultra.points, 'less cloth simulated at once on the lowest tier');
  assert.ok(cost.lowest.clothSway + cost.lowest.clothStill > cost.ultra.clothSway + cost.ultra.clothStill, 'more of it only sways or is still');
  for (const N of cloths) assert.ok(finite(N.x), N.name);
  // the men got somewhere, and the cloth in their way was dealt with
  const acts = w.events.filter((e) => e.type === 'clothAct').map((e) => e.kind);
  assert.ok(acts.includes('draw') || acts.includes('cut'), `acts: ${acts.join()}`);
});
