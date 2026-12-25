import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCloth, makeMeshCloth, stepNet, part, seamCloth, clothHeld, frontOf, tearFront, addNet, CLOTHS, TEAR } from '../src/sim/lines.js';
import { addBuiltNets } from '../src/sim/hangingCloth.js';
import { bladeStroke } from '../src/sim/clothCut.js';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { SAIL_NET, sailNetTier, gridOf } from '../src/vehicles/ship/sails.js';

/*
 * PLAN3 GD: a hole or a slit in a cloth of the one line solver (sim/lines.js) widens under its load,
 * thread by thread from its ends (tearFront), faster loaded harder and wet or weak; a seam, a hem, a
 * reef band, a bolt rope stops it (seamCloth); a sail torn right across blows out (vehicles/ship/sails.js).
 */

const D = Math.PI / 180;
const windDirFor = (twa) => (Math.atan2(Math.sin(twa * D), -Math.cos(twa * D)) * 180) / Math.PI;

/** A canvas 2 × 2 m hung from its top, a load of `kg` hung along its foot (a sack's weight spread on it), slit across its middle over `cols`. */
function loadedCanvas(kg, { cols = [8, 9, 10, 11, 12], wet = 0, seams = null } = {}) {
  const N = makeCloth({ material: 'canvas', width: 2, height: 2, spacing: 0.1, pinTop: 'all', touch: false });
  if (seams) seamCloth(N, seams);
  N.force = new Float64Array(N.n * 3);
  for (let i = 0; i < N.cols; i++) N.force[(i + (N.rows - 1) * N.cols) * 3 + 1] = (-kg * 9.81) / N.cols;
  if (wet) N.wetNow = wet;
  // (hung and settled first: nothing tears while it settles)
  for (let k = 0; k < 60; k++) stepNet(N, 1 / 60, {});
  const j = 10;
  for (const i of cols) part(N, N.downStart + i + j * N.cols, 'cut');
  return N;
}
/** Across-the-middle row's down threads gone, as a picture ('-' gone). */
const rowOf = (N, j = 10) => Array.from({ length: N.cols }, (_, i) => (N.broken[N.downStart + i + j * N.cols] ? '-' : '.')).join('');
const goneIn = (N, j = 10) => [...rowOf(N, j)].filter((c) => c === '-').length;
/** Torn across: under half its cloth still hangs from its top (sim/lines.js clothHeld: whole cells side by side). */
const acrossOf = (N) => clothHeld(N).held < 0.6 * clothHeld(N).cells;

test('a slit in a loaded cloth widens thread by thread from its ends, faster the harder it is loaded; a light load leaves it', () => {
  const light = loadedCanvas(60);
  for (let k = 0; k < 60 * 10; k++) stepNet(light, 1 / 60, {});
  assert.equal(goneIn(light), 5, `a light load: the slit as it was cut (${rowOf(light)})`);
  // (its ends found: the threads beside it in line, not the ones above and below it)
  const F = frontOf(light);
  const ends = [...F.c].filter((c) => c >= light.downStart).map((c) => [(c - light.downStart) % light.cols, Math.floor((c - light.downStart) / light.cols)]);
  assert.deepEqual(ends.filter(([, j]) => j === 10).map(([i]) => i).sort((a, b) => a - b), [7, 13], `its ends at columns 7 and 13 (${JSON.stringify(ends)})`);
  const times = {};
  for (const kg of [220, 400]) {
    const N = loadedCanvas(kg);
    const seen = [];
    let t = 0;
    for (; t < 60 * 30 && !acrossOf(N); t++) {
      stepNet(N, 1 / 60, {});
      if (N.tearing) seen.push(goneIn(N));
    }
    times[kg] = t / 60;
    assert.ok(acrossOf(N) && goneIn(N) >= N.cols - 2, `${kg} kg: torn right across, its lower half off it (${rowOf(N)})`);
    // (a thread or two at a time, not all at once)
    assert.ok(seen.length >= 4 && Math.max(...seen.map((g, k) => g - (seen[k - 1] ?? 5))) <= 2, `${kg} kg: thread by thread (${seen.join(' ')})`);
  }
  assert.ok(times[400] < 0.6 * times[220], `faster loaded harder: ${times[220].toFixed(1)} s at 220 kg, ${times[400].toFixed(1)} s at 400 kg`);
  console.log(`a 2 m canvas slit 0.5 m across: torn right across in ${times[220].toFixed(1)} s under 220 kg, ${times[400].toFixed(1)} s under 400 kg; 60 kg: holds`);
});

test('wet or weakened cloth tears sooner; a seam stops a tear, and gives only to its whole strength', () => {
  const t = (o) => {
    const N = loadedCanvas(o.kg ?? 200, o.N);
    if (o.weak) N.weak = o.weak;
    let k = 0;
    for (; k < 60 * 30 && !acrossOf(N); k++) stepNet(N, 1 / 60, {});
    return [k / 60, N];
  };
  const [dry] = t({ N: {} });
  const [wet] = t({ N: { wet: 1 } });
  const [weak] = t({ N: {}, weak: 0.3 });
  console.log(`under 200 kg: torn across in ${dry.toFixed(1)} s dry, ${wet.toFixed(1)} s wet, ${weak.toFixed(1)} s 30 % weaker`);
  assert.ok(wet < 0.8 * dry, `wet canvas tears sooner (${wet.toFixed(1)} s against ${dry.toFixed(1)} s dry)`);
  assert.ok(weak < 0.8 * dry, `old canvas (30 % weaker) tears sooner (${weak.toFixed(1)} s)`);
  // a seam down the cloth either side of the slit: the tear runs to them and stops
  const [, S] = t({ kg: 250, N: { seams: { cols: [4, 16], strength: 2 } } });
  for (let k = 0; k < 60 * 10; k++) stepNet(S, 1 / 60, {});
  assert.equal(rowOf(S), '.....-----------.....', `stopped at the seams (${rowOf(S)})`);
  assert.ok(!S.broken[S.downStart + 4 + 10 * S.cols] && !S.broken[S.downStart + 16 + 10 * S.cols], 'the seams whole');
  assert.ok(S.tough[S.downStart + 4 + 10 * S.cols] === Infinity, 'a seam is never a tear\'s end');
  // (the hems on built cloth: a flag's, an awning's)
  const w = { lines: [] };
  addBuiltNets(w, { cloths: [{ material: 'nylon', origin: [0, 2, 0], width: 1.2, height: 0.8, spacing: 0.1, pinLeft: 'all', seams: { edges: true, strength: 1.5 } }] }, (x, y, z) => [x, y, z], (d) => d, null);
  const fl = w.lines[0];
  assert.ok(fl.tough && fl.tough[0] === Infinity && fl.strength[0] > fl.strength[fl.cols + 1] * 1.4, 'a hemmed flag: its edges stronger, a tear stops there');
});

test('a hole is where a tear starts; the clothes (a cloth of any mesh) tear on the same way', () => {
  const N = makeCloth({ material: 'canvas', width: 2, height: 2, spacing: 0.1, pinTop: 'all', touch: false });
  N.force = new Float64Array(N.n * 3);
  for (let i = 0; i < N.cols; i++) N.force[(i + (N.rows - 1) * N.cols) * 3 + 1] = (-1000 * 9.81) / N.cols;
  for (let k = 0; k < 60; k++) stepNet(N, 1 / 60, {});
  // (a round's hole: the threads of its cell weakened, as sim/lines.js roundThroughLines and vehicles/ship/sails.js leave them)
  for (const c of [10 + 10 * (N.cols - 1), N.downStart + 10 + 10 * N.cols, N.downStart + 11 + 10 * N.cols]) N.dmg[c] = 0.6;
  N._front = undefined;
  for (let k = 0; k < 60 * 20; k++) stepNet(N, 1 / 60, {});
  assert.ok(goneIn(N) > 6, `a hole under a heavy load runs into a tear across (${rowOf(N)})`);
  // a mesh: a grid's points, its edges given (a garment's net: sim/clothDrape.js)
  const n = 15, sp = 0.1, pos = [], edges = [], rest = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push(i * sp, 2 - j * sp, 0);
  const E = (a, b) => (edges.push(a, b), rest.push(Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1])));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = i + j * n;
    if (i < n - 1) E(k, k + 1);
    if (j < n - 1) E(k, k + n);
  }
  const free = pos.filter((_, q) => q % 3 === 0).map((_, k) => (k < n ? 0 : 1));
  const M = makeMeshCloth({ pos, edges, rest, material: 'canvas', free, touch: false });
  M.force = new Float64Array(M.n * 3);
  for (let i = 0; i < n; i++) M.force[(i + (n - 1) * n) * 3 + 1] = (-900 * 9.81) / n;
  for (let k = 0; k < 60; k++) stepNet(M, 1 / 60, {});
  const down = (i, j) => rest.length > 0 && edges.findIndex((_, q) => q % 2 === 0 && edges[q] === i + j * n && edges[q + 1] === i + (j + 1) * n) / 2;
  for (const i of [6, 7, 8]) part(M, down(i, 7), 'cut');
  let gone = 0;
  for (let k = 0; k < 60 * 20; k++) stepNet(M, 1 / 60, {});
  for (let i = 0; i < n; i++) gone += M.broken[down(i, 7)] ? 1 : 0;
  assert.ok(gone > 5, `the mesh's slit widened too (${gone} of ${n} threads across)`);
});

/** A frigate held still in a wind on her beam, all plain sail, her sails stepped near the eye. */
function heldShip(speed, tier) {
  const s = new Frigate({ sails: 'set' });
  s.hold = { x: 0, z: 0, yaw: 0, period: 6 };
  s.braceAll(-0.5, 10);
  const env = { wind: { speed, dir: windDirFor(90) }, near: true, tier };
  for (let k = 0; k < 30 * 8; k++) s.step(1 / 30, env);
  return { s, env };
}
// (the grid with no tier set: the rig file's sail.n; the tiers' own: the last test)
const NS = sailNetTier().grid;
const slitAcross = (net, j = 3) => {
  for (const i of [3, 4]) part(net, net.downStart + i + j * NS, 'cut');
};
const drive = (q) => Math.hypot(q.F[0], q.F[2]);

test('a sail\'s slit holds in a breeze, runs across its cloths in a gale to its bolt ropes, and it blows out: its rags flog, it drives no more', () => {
  const calm = heldShip(12);
  slitAcross(calm.s.sails.mainTopsail.net);
  for (let k = 0; k < 30 * 20; k++) calm.s.step(1 / 30, calm.env);
  assert.equal(calm.s.sails.mainTopsail.net.gone, 2, 'in 12 m/s the slit stays as it was cut');
  const { s, env } = heldShip(22);
  const q = s.sails.mainTopsail;
  const before = drive(q);
  slitAcross(q.net);
  let t = 0, first = null;
  const seen = [];
  for (; t < 30 * 30 && !q.blownOut; t++) {
    s.step(1 / 30, env);
    if (q.net.tearing) (first ??= t / 30), seen.push(q.net.gone);
  }
  assert.ok(q.blownOut, `torn across in ${(t / 30).toFixed(1)} s (${q.net.gone} threads)`);
  assert.ok(seen.length >= 2, `its two ends ran on thread by thread (${seen.join(' ')})`);
  // (stopped at its bolt ropes: the leeches' ropes whole)
  for (const i of [0, NS - 1]) assert.ok(!q.net.broken[q.net.downStart + i + 3 * NS], `the bolt rope at its ${i ? 'lee' : 'weather'} leech whole`);
  for (let k = 0; k < 30 * 4; k++) s.step(1 / 30, env);
  assert.ok(q.rent > 0.6, `what still hangs between its head and its clews: ${((1 - q.rent) * 100).toFixed(0)} %`);
  assert.ok(drive(q) < 0.4 * before, `it drives ${((drive(q) / before) * 100).toFixed(0)} % of what it did`);
  assert.ok(s.sails.mainTopsail.shake > 0.5, `its rags flog (${(q.shake * 100).toFixed(0)} % of it shaking)`);
  console.log(`the main topsail slit 2 cells across in 22 m/s: the tear ran from ${first?.toFixed(1)} s, across in ${(t / 30).toFixed(1)} s; then ${((drive(q) / before) * 100).toFixed(0)} % of its drive`);
  // the far model keeps it when its net goes (far off and back: s.torn)
  const sq = s.sails.mainTopsail;
  sq.lod = 'still';
  s.step(1 / 30, { ...env, near: false });
  assert.ok(sq.torn >= 0.6, `far off it stays torn (${sq.torn.toFixed(2)})`);
});

test('wet canvas splits sooner; a reef band and the foot\'s bolt rope stop a tear down a sail; a round shot\'s hole starts one in a gale, a musket ball\'s does not', () => {
  const run = (U, wet, slit, secs = 25) => {
    const { s, env } = heldShip(U);
    const q = s.sails.mainTopsail;
    q.wet = wet;
    slit(q.net);
    for (let k = 0; k < 30 * secs; k++) s.step(1 / 30, { ...env, rain: wet ? 1 : 0 });
    return q;
  };
  const dry = run(14, 0, slitAcross), wet = run(14, 0.5, slitAcross);
  assert.equal(dry.net.gone, 2, 'dry in 14 m/s it holds');
  assert.ok(wet.blownOut, `wet (${wet.wet.toFixed(2)}) in 14 m/s it splits across (${wet.net.gone} threads)`);
  // a slit down its middle, under its lowest reef band (rows 1–3 of the main topsail's three): down to the foot, up to the band
  const v = run(22, 0, (net) => {
    for (const j of [4, 5]) part(net, 3 + j * (NS - 1), 'cut');
  });
  const across = (j) => v.net.broken[3 + j * (NS - 1)];
  assert.ok(v.net.reefRows.includes(3), `the main topsail's reef bands at rows ${v.net.reefRows}`);
  assert.ok(across(6), 'the tear ran down to the foot');
  assert.ok(!across(3) && !across(7), 'and stopped at the reef band and at the foot\'s bolt rope');
  assert.ok(!v.blownOut, 'down its cloth it has not blown out: its head and its clews still joined');
  // a round shot's hole (its threads as vehicles/ship/sails.js shotThroughSails leaves them: 0.15 + 9 r)
  const hole = (r) => (net) => {
    for (const c of [3 + 3 * (NS - 1), 3 + 4 * (NS - 1), net.downStart + 3 + 3 * NS, net.downStart + 4 + 3 * NS]) net.dmg[c] = Math.min(0.9, 0.15 + 9 * r);
    net._front = undefined;
  };
  const ball = run(22, 0, hole(0.08)), musket = run(22, 0, hole(0.006));
  assert.ok(ball.net.gone >= 4, `a round shot's hole in 22 m/s runs into a tear (${ball.net.gone} threads)`);
  assert.equal(musket.net.gone, 0, 'a musket ball\'s does not');
  assert.ok(TEAR.seedDmg > 0.15 + 9 * 0.006 && CLOTHS.sailcloth.tip > 0, 'its threshold');
});

test('a man\'s blade slits a ship\'s sail (sim/clothCut.js bladeStroke: her nets in her frame)', () => {
  const { s, env } = heldShip(8);
  const q = s.sails.spanker ?? s.sails.jib;
  const net = q.net;
  const k = 3 + 4 * NS, p = s.toWorld([net.x[k * 3], net.x[k * 3 + 1], net.x[k * 3 + 2]]);
  const a = s.toWorld([net.x[(k - 1) * 3], net.x[(k - 1) * 3 + 1], net.x[(k - 1) * 3 + 2]]), b = s.toWorld([net.x[(k - NS) * 3], net.x[(k - NS) * 3 + 1], net.x[(k - NS) * 3 + 2]]);
  const u = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], v = [b[0] - p[0], b[1] - p[1], b[2] - p[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const yaw = Math.atan2(n[0], n[2]);
  const m = { p: [p[0] - Math.sin(yaw) * 0.6, p[1] - 1.0, p[2] - Math.cos(yaw) * 0.6], yaw, name: 'a seaman' };
  const world = { lines: [], frigates: [{ ship: s }], events: [], time: 0 };
  const out = bladeStroke({ world }, m, 'slash', { blade: 'sword', yaw, wear: false, quiet: true });
  assert.ok(out.sails > 0 && net.broken.some((x, c) => x && c < net.structEnd), `the ${q.id} slit (${out.sails} threads)`);
  for (let k2 = 0; k2 < 30 * 2; k2++) s.step(1 / 30, env);
});

test('the cost: six torn sails in a gale', () => {
  const mk = (torn) => {
    const { s, env } = heldShip(22);
    let n = 0;
    if (torn) for (const q of Object.values(s.sails)) if (q.net && n < 6) {
      part(q.net, q.net.downStart + 3 + 4 * NS, 'cut');
      part(q.net, q.net.downStart + 4 + 4 * NS, 'cut');
      part(q.net, 2 + 5 * (NS - 1), 'cut');
      n++;
    }
    return { s, env, n };
  };
  const A = mk(false), B = mk(true);
  let ta = 0, tb = 0, tf = 0;
  const steps = 30 * 20;
  for (let k = 0; k < steps; k++) {
    let t = performance.now();
    A.s.step(1 / 30, A.env);
    ta += performance.now() - t;
    t = performance.now();
    B.s.step(1 / 30, B.env);
    tb += performance.now() - t;
    t = performance.now();
    for (const q of Object.values(B.s.sails)) if (q.net) tearFront(q.net, 0);
    tf += performance.now() - t;
  }
  const nets = Object.values(B.s.sails).filter((q) => q.net).length;
  const blown = Object.values(B.s.sails).filter((q) => q.blownOut).length;
  console.log(`cost in 22 m/s, ${nets} sails stepped: her step ${(ta / steps).toFixed(3)} ms whole, ${(tb / steps).toFixed(3)} ms with ${B.n} slit (${blown} blown out); the tear fronts alone ${((tf / steps) * 1000).toFixed(1)} µs a step for all ${nets} nets`);
  assert.ok(tf / steps < 0.15, 'the fronts a small share of her step');
});

// FEAT-100: the net by the quality tier (src/files/rules/sailNet.json)
test('a sail\'s net is finer on the better tiers: its tier\'s grid, made again at a new tier while whole, kept torn; the same tier steps the same; a slit runs across the finer net and its front is part way across a cell', () => {
  const T = SAIL_NET.tiers;
  assert.equal(T.low.grid, NS, 'low: the net as it was');
  assert.ok(T.lowest.grid <= T.low.grid && T.low.grid <= T.medium.grid && T.medium.grid <= T.high.grid && T.high.grid <= T.ultra.grid && T.ultra.grid > T.low.grid, 'finer up the tiers');
  assert.equal(sailNetTier('no such tier').grid, NS, 'no tier: the rig file\'s');
  const G = T.high.grid;
  const { s, env } = heldShip(10, 'high');
  for (const q of Object.values(s.sails)) if (q.net) assert.equal(q.net.cols, G, `the ${q.id}: ${G} × ${G}`);
  // (a slit in one: kept at its grid when the tier drops; the whole ones made again at the low tier's)
  const top = s.sails.mainTopsail;
  part(top.net, top.net.downStart + (G >> 1) + 5 * G, 'cut');
  for (let k = 0; k < 3; k++) s.step(1 / 30, { ...env, tier: 'low' });
  assert.equal(top.net.cols, G, 'the torn one kept as it is');
  assert.equal(s.sails.mainCourse.net.cols, T.low.grid, 'a whole one at the low tier\'s grid');
  assert.equal(gridOf(s.sails.mainCourse), T.low.grid);
  // the same tier, the same slit: the same steps
  const slit = (net) => {
    const g = net.cols, j = Math.round((3 / 7) * (g - 1));
    for (const i of [(g >> 1) - 1, g >> 1]) part(net, net.downStart + i + j * g, 'cut');
    return j;
  };
  const run = () => {
    const H = heldShip(22, 'high');
    const q = H.s.sails.mainTopsail;
    const j = slit(q.net);
    let t = 0, part0 = 0;
    for (; t < 30 * 30 && !q.blownOut; t++) {
      H.s.step(1 / 30, H.env);
      const P = q.net._tearP;
      if (P) for (let c = 0; c < q.net.structEnd; c++) if (P[c] > 0.05 && P[c] < 0.95 && !q.net.broken[c]) part0++;
    }
    return { q, j, t, part0 };
  };
  const a = run(), b = run();
  assert.deepEqual(Array.from(a.q.net.x), Array.from(b.q.net.x), 'deterministic at its tier');
  assert.equal(a.q.net.gone, b.q.net.gone);
  assert.equal(a.q.net.cols, G);
  assert.ok(a.q.blownOut, `torn across the ${G} × ${G} net in ${(a.t / 30).toFixed(1)} s (${a.q.net.gone} threads)`);
  assert.ok(a.part0 > 0, 'its fronts part way across their cells on the way (drawn: render/hangingCloth.js drawFronts)');
  for (const i of [0, G - 1]) assert.ok(!a.q.net.broken[a.q.net.downStart + i + a.j * G], `stopped at the bolt rope at its ${i ? 'lee' : 'weather'} leech`);
  console.log(`the main topsail at ${G} × ${G} (high), slit 2 cells across in 22 m/s: across in ${(a.t / 30).toFixed(1)} s, ${a.q.net.gone} threads; ${a.part0} steps × fronts part way across a cell`);
});
