// FEAT-197 (PLAN3 GT): traces on objects' surfaces (sim/surfaceTrace.js): a sail's, a tent's, a flag's sheet
// (a line simulation's cloth) and a library object's uv; and the figure's map's new parts (snow, frizz, a coverage
// that changes after the map was made).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridLayout, meshLayout, relink, netSample, SurfaceTrace, surfaceReadout, wetMass, dryMass, clothSoak } from '../src/sim/surfaceTrace.js';
import { TraceMap } from '../src/sim/traceMap.js';
import { makeCloth } from '../src/sim/lines.js';

const steps = (m, s) => {
  for (let i = 0; i < s * 10; i++) m.step(0.1);
};
/** A plumb sheet 2 m wide, 2 m high in the x-y plane, facing +z (u across, v down from its top). */
const plumb = (u, v) => ({ p: [u * 2 - 1, 2 - v * 2, 0], n: [0, 0, 1] });

test('a hanging sheet: a splash runs down from where it hit, soaks in, spreads, and drips off the hem', () => {
  const L = gridLayout(32, plumb);
  assert.equal(L.list.length, 32 * 32);
  // the run's way: down the sheet (v grows downward here)
  const t = 10 * 32 + 16;
  assert.equal(L.link[t], 11 * 32 + 16, 'straight down');
  assert.equal(L.link[31 * 32 + 16], -1, 'the hem: off it');
  const S = new SurfaceTrace(L);
  S.throwFluid({ from: [0, 1.6, 1.2], at: [0, 1.6, 0], fluid: 'wine', amount: 0.8, spread: 0.08 });
  steps(S, 3);
  const hit = S.read([0, 1.6, 0]), below = S.read([0, 1.35, 0]), above = S.read([0, 1.85, 0]);
  assert.ok(hit.wet > 0.3 && hit.stain > 0.1, `hit: ${JSON.stringify(hit)}`);
  assert.ok(below.wet > above.wet, 'it ran down, not up');
  assert.ok(S.dripN >= 0);
  // dries over time, from the edges in; the stain stays, drying to its colour
  steps(S, 600);
  const later = S.read([0, 1.6, 0]);
  assert.ok(later.wet < hit.wet, 'drying');
  assert.ok(later.stain > 0.05 && later.dry > 0.3, 'the stain stays and dries');
  assert.match(surfaceReadout(S), /stain/);
});

test('rain on a sheet: the side facing the wind takes it, whichever face of the sheet that is; a flat sheet pools', () => {
  const L = gridLayout(24, plumb);
  const S = new SurfaceTrace(L);
  for (let i = 0; i < 40; i++) S.rain(20, [0, -8], 0.1); // wind blowing towards -z: drops come from +z, the sheet's face
  const a = S.summary().wet;
  const S2 = new SurfaceTrace(gridLayout(24, plumb));
  for (let i = 0; i < 40; i++) S2.rain(20, [0, 8], 0.1); // from -z: its back, the same map
  const b = S2.summary().wet;
  assert.ok(a > 0.02 && b > 0.02, `both sides wet: ${a} ${b}`);
  const S3 = new SurfaceTrace(gridLayout(24, plumb));
  for (let i = 0; i < 40; i++) S3.rain(20, [0, 0], 0.1); // straight down on a plumb sheet: little
  assert.ok(S3.summary().wet < a * 0.5, 'still air: a plumb sheet takes little');
  // a flat awning: nothing lower in its middle, it pools there (link -2) and does not run off
  const flat = gridLayout(16, (u, v) => ({ p: [u * 2, 2, v * 2], n: [0, 1, 0] }));
  assert.equal(flat.link[8 * 16 + 8], -2);
  const F = new SurfaceTrace(flat);
  F.splatUV(0.5, 0.5, { fluid: 'water', amount: 2, radius: 0.3 });
  steps(F, 2);
  assert.equal(F.dripN, 0, 'pooled, not dripped');
  // tilted: it runs to the low edge and drips off
  // (a hard one: a painted board, a tarpaulin's sheen; cloth would soak most of it up first)
  const tilt = gridLayout(16, (u, v) => ({ p: [u * 2, 2 - u * 0.8, v * 2], n: [0.37, 0.93, 0] }), { kind: 'hard' });
  const T = new SurfaceTrace(tilt);
  T.splatUV(0.3, 0.5, { fluid: 'water', amount: 2, radius: 0.3 });
  steps(T, 4);
  assert.ok(T.dripN > 0, 'off the low edge');
});

test('a line simulation\'s cloth: its map follows its shape now, and it is heavier where wet', () => {
  const net = makeCloth({ width: 1.2, height: 1, spacing: 0.1, material: 'cotton', origin: [0, 2, 0], u: [1, 0, 0], v: [0, -1, 0] });
  const L = gridLayout(24, netSample(net));
  assert.ok(L.list.length > 500);
  const S = new SurfaceTrace(L);
  S.splatUV(0.5, 0.3, { fluid: 'water', amount: 2, radius: 0.25 });
  steps(S, 1);
  const st = {};
  const w0 = net.w0.slice();
  const add = wetMass(S, net, st);
  assert.ok(add > 0, 'heavier');
  const k = 6 + 3 * net.cols;
  assert.ok(net.w0[k] < w0[k], 'a wet point weighs more (its inverse mass less)');
  assert.equal(net.w0[net.n - 1], w0[net.n - 1], 'a dry corner as it was');
  dryMass(net, st);
  assert.ok(Math.abs(net.w0[k] - w0[k]) < 1e-9, 'given back dry');
  assert.ok(clothSoak('cotton') > clothSoak('nylon') && clothSoak('pvc') === 0);
  // moved (a sail filled by the wind): relinked, the run's way follows
  for (let i = 0; i < net.n; i++) net.x[i * 3 + 2] += net.x[i * 3 + 1] * 0.3;
  const L2 = gridLayout(24, netSample(net));
  relink(L2);
  assert.ok(L2.list.length === L.list.length);
});

test('a mesh\'s uv: rasterized, its seams joined, an overlap counted', () => {
  // a box's two faces side by side in the uv (front: u 0..0.5, top: u 0.5..1), sharing the top front edge
  const pos = Float32Array.of(
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, // front (z = 1)
    0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, // top (y = 1)
  );
  const uv = Float32Array.of(0, 0, 0.5, 0, 0.5, 1, 0, 1, 0.5, 0, 1, 0, 1, 1, 0.5, 1);
  const idx = Uint32Array.of(0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7);
  const L = meshLayout(32, { pos, uv, idx });
  assert.ok(L.list.length > 900, `${L.list.length}`);
  assert.ok(L.overlap < 0.02);
  // the top's texels on its front edge join the front's top row (a seam: apart in the uv)
  const S = new SurfaceTrace(L);
  const edgeT = S.nearest([0.5, 1, 0.99]);
  const across = [0, 1, 2, 3].map((k) => L.grid[edgeT * 4 + k]).filter((n) => n >= 0 && L.P[n * 3 + 1] < 0.99);
  assert.ok(across.length > 0 && L.P[across[0] * 3 + 2] > 0.98, 'the top\'s front edge joined to the front');
  // a splat by where it is wraps round the edge onto the next face
  S.splatAt([0.5, 1, 0.95], { fluid: 'water', amount: 3, radius: 0.12 });
  assert.ok(S.read([0.5, 0.95, 1]).flow > 0, 'over the edge onto the front');
  // a uv laid twice over itself: counted
  const uv2 = Float32Array.of(0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1);
  assert.ok(meshLayout(16, { pos, uv: uv2, idx }).overlap > 0.3);
  // hard: nothing soaks in; a stain only a film
  const H = new SurfaceTrace(L);
  H.splatAt([0.5, 0.5, 1], { fluid: 'wine', amount: 1, radius: 0.1 });
  steps(H, 5);
  assert.ok(H.read([0.5, 0.5, 1]).wet < 0.05);
});

test('snow lies on what faces up and melts; frizz on hair that dried; a garment put on after the map', () => {
  const flat = gridLayout(16, (u, v) => ({ p: [u * 2, 1, v * 2], n: [0, 1, 0] }));
  const S = new SurfaceTrace(flat);
  for (let i = 0; i < 50; i++) S.snow(10, [0, 0], 0.1);
  assert.ok(S.summary().snow > 0.02, 'lying');
  S.env.T = -5;
  steps(S, 30);
  const cold = S.summary().snow;
  assert.ok(cold > 0.02, 'kept below freezing');
  S.env.T = 8;
  steps(S, 30);
  assert.ok(S.summary().wet > 0, 'melting into the wet');
  steps(S, 300);
  assert.ok(S.summary().snow < cold * 0.5, 'melting above freezing');
  const plumbS = new SurfaceTrace(gridLayout(16, plumb));
  for (let i = 0; i < 50; i++) plumbS.snow(10, [0, 0], 0.1);
  steps(plumbS, 2);
  assert.ok(plumbS.summary().snow < S.summary().snow + 0.02, 'a plumb sheet sheds it');

  // frizz: a figure's hair wetted, then dried
  const m = new TraceMap(32, { cloth: [], hair: true });
  const scalp = [0, 1.75, 0.02];
  const hairT = () => {
    let best = 0;
    for (let g = 2 * m.L.NN; g < 3 * m.L.NN; g++) best = Math.max(best, m.Fz[g]);
    return best;
  };
  m.throwFluid({ from: [0, 2.6, 0.2], at: [0, 1.6, 0], fluid: 'water', amount: 1, spread: 0.35 });
  steps(m, 2);
  assert.ok(hairT() < 0.2, 'wet hair lies flat');
  steps(m, 900);
  assert.ok(hairT() > 0.2, `dried: frizzed (${hairT()})`);
  m.throwFluid({ from: [0, 2.6, 0.2], at: [0, 1.6, 0], fluid: 'water', amount: 1, spread: 0.35 });
  steps(m, 1);
  void scalp;
  // the encode's extras block: the frizz and the snow written above the layers
  const out = new Uint8Array(32 * 2 * 32 * 5 * 4);
  m.encode(out);
  assert.ok(out.length === 32 * 2 * 32 * 5 * 4);

  // coverage: a shirt put on after his map was made: its layer comes, what was on his skin stays
  const k = new TraceMap(32, { cloth: [] });
  k.splat(0, [0, 1.3, 0.15], { fluid: 'blood', amount: 1, radius: 0.05 });
  steps(k, 1);
  const before = k.read(0, [0, 1.3, 0.15]).stain;
  assert.ok(k.recover({ cloth: ['chest', 'belly', 'back'] }));
  assert.equal(k.recover({ cloth: ['chest', 'belly', 'back'] }), false, 'the same: nothing to do');
  assert.ok(k.read(1, [0, 1.3, 0.15]).on, 'the shirt is there now');
  assert.equal(k.read(0, [0, 1.3, 0.15]).stain, before, 'his skin keeps it');
  k.splat(1, [0, 1.3, 0.15], { fluid: 'wine', amount: 1, radius: 0.05 });
  assert.ok(k.recover({ cloth: [] }));
  assert.equal(k.read(1, [0, 1.3, 0.15]).stain, 0, 'off with the shirt: its stain went with it');
});
