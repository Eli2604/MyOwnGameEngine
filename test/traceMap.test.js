// FEAT-197 (PLAN3 GT): the trace maps' core: the chart, splats, soaking, runs, spreading, drying,
// washing, sand sticking, the layers (skin, cloth, hair, glasses), the fold to the masks, the LOD tiers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TraceMap, TR_CHART, TR_REGIONS, chartOf, chartPoint, regionAt, traceLayout, traceTiers, TR_QUALITY, fromHead, toHead, inLens, FLUIDS, THROWS, proxyHit } from '../src/sim/traceMap.js';

const SHIRT = ['neck', 'chest', 'belly', 'back', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR'];
const steps = (m, s) => {
  for (let i = 0; i < s * 10; i++) m.step(0.1);
};

test('the chart: a point of the bind pose round trips through its tile; the tiles do not overlap', () => {
  for (let r = 0; r < TR_REGIONS.length; r++) {
    for (const [u, v] of [[0.3, 0.2], [0.5, 0.5], [0.8, 0.9]]) {
      const { p } = chartPoint(r, u, v);
      const [u2, v2] = chartOf(p, r);
      assert.ok(Math.abs(u2 - u) < 1e-6 && Math.abs(v2 - v) < 1e-6, `${TR_REGIONS[r]} ${u},${v} → ${u2},${v2}`);
    }
  }
  const N = 64, seen = new Uint8Array(N * N);
  for (const C of TR_CHART) {
    const [x, y, w, h] = C.tile.map((k) => Math.round(k * N));
    for (let iy = y; iy < y + h; iy++) for (let ix = x; ix < x + w; ix++) {
      assert.equal(seen[iy * N + ix], 0, `${C.name} overlaps`);
      seen[iy * N + ix] = 1;
    }
  }
  // the head's tile is the largest (the face's runs)
  const area = (C) => C.tile[2] * C.tile[3];
  assert.ok(TR_CHART.every((C) => area(C) <= area(TR_CHART[0])));
  // regions found again from points on them
  assert.equal(TR_REGIONS[regionAt([0, 1.3, 0.16])], 'chest');
  assert.equal(TR_REGIONS[regionAt([0, 1.3, -0.16])], 'back');
  assert.equal(TR_REGIONS[regionAt([0.12, 0.3, 0.08])], 'shinL');
  assert.equal(TR_REGIONS[regionAt(fromHead([0, 0.03, 0.1]))], 'head');
});

test('the layers: cloth only where he wears it, hair above the hairline, the glasses on the lenses', () => {
  const L = traceLayout(64, { cloth: SHIRT, hair: true, glasses: true });
  const count = [0, 0, 0, 0];
  for (let g = 0; g < L.T; g++) if (L.mask[g]) count[(g / L.NN) | 0]++;
  assert.ok(count[0] > 3500, 'skin everywhere');
  assert.ok(count[1] > 500 && count[1] < count[0], 'the shirt');
  assert.ok(count[2] > 100, 'his hair');
  assert.ok(count[3] > 8 && count[3] < 200, 'the lenses');
  const bare = traceLayout(64, { hair: false });
  assert.equal(bare.mask.subarray(bare.NN).reduce((a, b) => a + b, 0), 0, 'nothing over bare skin');
  assert.ok(inLens([0.0345, 0.0215, 0.1]) && !inLens([0, 0.09, 0.1]));
});

test('a splat soaks into cloth and spreads along the weave; on skin it runs down and drips', () => {
  const m = new TraceMap(64, { cloth: SHIRT, hair: false });
  const chest = [0.02, 1.3, 0.15];
  m.splat(1, chest, { fluid: 'wine', amount: 1, radius: 0.03 });
  const s0 = m.stats().layers[1].stain;
  steps(m, 6);
  const r = m.read(1, chest);
  assert.ok(r.wet > 0.25, `soaked: ${r.wet}`);
  assert.ok(r.stain > 0.2, 'stained');
  assert.ok(m.stats().layers[1].stain > s0 * 1.3, `spread: ${s0} → ${m.stats().layers[1].stain}`);
  // (by gravity: more below where it landed than above it; and no more water than was thrown: none made by the wicking)
  const gm = new TraceMap(128, { cloth: SHIRT, hair: false });
  gm.splat(1, chest, { fluid: 'wine', amount: 2, radius: 0.03 });
  steps(gm, 6);
  const dn = gm.read(1, [0.02, 1.25, 0.15]), up = gm.read(1, [0.02, 1.35, 0.15]);
  assert.ok(dn.stain + dn.wet > (up.stain + up.wet) * 1.5, `down ${dn.stain + dn.wet} up ${up.stain + up.wet}`);
  let wsum = 0;
  for (let g = m.L.NN; g < 2 * m.L.NN; g++) wsum += m.W[g];
  const big = new TraceMap(64, { cloth: SHIRT, hair: false });
  big.splat(1, chest, { fluid: 'wine', amount: 1, radius: 0.03 });
  steps(big, 0.4);
  let w0 = 0;
  for (let g = big.L.NN; g < 2 * big.L.NN; g++) w0 += big.W[g] + big.F[g];
  assert.ok(wsum < w0 * 1.6, `the wet spread, not made: ${w0.toFixed(1)} → ${wsum.toFixed(1)}`);
  // skin (a bare forearm): runs down below where it landed, drips off
  const k = new TraceMap(64, { hair: false });
  const cheek = fromHead([0.05, -0.02, 0.085]);
  k.splat(0, cheek, { fluid: 'blood', amount: 1.5, radius: 0.02 });
  steps(k, 4);
  const below = k.read(0, fromHead([0.05, -0.1, 0.075]));
  assert.ok(below.stain > 0.02, `a run below: ${below.stain}`);
  const above = k.read(0, fromHead([0.05, 0.06, 0.09]));
  assert.equal(above.stain, 0, 'nothing runs up');
});

test('drying: wet goes, from the edges first; the stain stays, darker as it dries, until washed', () => {
  const m = new TraceMap(32, { cloth: SHIRT, hair: false });
  const p = [0, 1.25, 0.15];
  m.splat(1, p, { fluid: 'blood', amount: 1, radius: 0.05 });
  steps(m, 20);
  const wet20 = m.read(1, p).wet;
  m.env.dry = 4;
  steps(m, 400);
  const r = m.read(1, p);
  assert.ok(r.wet < wet20 * 0.5, `dried: ${wet20} → ${r.wet}`);
  assert.ok(r.stain > 0.2, 'the stain stays');
  assert.ok(r.dry > 0.9, `dry: ${r.dry}`);
  m.wash({ k: 0.9 });
  m.wash({ k: 0.9 });
  assert.ok(m.read(1, p).stain < r.stain * 0.5, 'washed');
});

test('mud cakes and flakes off; sand sticks to wet and mud, not to dry, and falls off as it dries', () => {
  const m = new TraceMap(32, { hair: false });
  const shin = [0.12, 0.3, 0.06], dryShin = [-0.12, 0.3, 0.06];
  m.splat(0, shin, { fluid: 'mud', amount: 1, radius: 0.05 });
  m.splat(0, shin, { fluid: 'sand', amount: 1, radius: 0.05 });
  m.splat(0, dryShin, { fluid: 'sand', amount: 1, radius: 0.05 });
  assert.ok(m.read(0, shin).sand > 0.3, 'sticks to the mud');
  assert.ok(m.read(0, dryShin).sand < 0.15, 'bounces off dry skin');
  const mud0 = m.read(0, shin).mud;
  steps(m, 600);
  assert.ok(m.read(0, shin).mud < mud0, 'flaking');
  // wet and sand, no mud: falls off as it dries
  const w = new TraceMap(32, { hair: false });
  const arm = [0.27, 1.25, 0.08];
  w.splat(0, arm, { fluid: 'water', amount: 1, radius: 0.04 });
  w.splat(0, arm, { fluid: 'sand', amount: 1, radius: 0.04 });
  const s0 = w.read(0, arm).sand;
  assert.ok(s0 > 0.4);
  steps(w, 400);
  assert.ok(w.read(0, arm).sand < s0 * 0.3, 'fallen off as it dried');
});

test('rain wets what faces up and into the wind; wading washes below the line', () => {
  const m = new TraceMap(32, { hair: false });
  for (let i = 0; i < 100; i++) (m.rain(20, [0, 0], 0.1)), m.step(0.1);
  // (by bands of the head's tile: its top against its lowest)
  const band = (v0, v1) => {
    const [x0, y0, w, h] = m.L.tex[0];
    let s = 0;
    for (let iy = Math.floor(v0 * h); iy < Math.ceil(v1 * h); iy++) for (let ix = 0; ix < w; ix++) {
      const g = (y0 + iy) * m.N + x0 + ix;
      s += m.W[g] + m.F[g];
    }
    return s;
  };
  assert.ok(band(0.8, 1) > band(0, 0.2) * 2, `the head's top before under the chin: ${band(0.8, 1)} vs ${band(0, 0.2)}`);
  const k = new TraceMap(32, { hair: false });
  k.splat(0, [0.12, 0.3, 0.06], { fluid: 'mud', amount: 1, radius: 0.06 });
  k.splat(0, [0, 1.3, 0.15], { fluid: 'mud', amount: 1, radius: 0.06 });
  k.wash({ below: 0.6, k: 0.9 });
  assert.ok(k.read(0, [0.12, 0.3, 0.06]).mud < 0.2, 'below the water line: washed');
  assert.ok(k.read(0, [0, 1.3, 0.15]).mud > 0.4, 'above it: kept');
});

test('cost: only the texels with something going on are stepped; a clean map costs nothing', () => {
  const m = new TraceMap(64, { cloth: SHIRT });
  steps(m, 10);
  assert.equal(m.cost.texels, 0);
  m.throwFluid(THROWS.wineInFace);
  steps(m, 10);
  assert.ok(m.cost.texels / m.cost.steps < 1500, `per step ${m.cost.texels / m.cost.steps}`);
  // encode: only what changed (a clear only what had something on it, written clean again)
  const out = new Uint8Array(64 * 2 * 64 * 5 * 4); // (2N × 5N: four layers and the extras)
  m.encode(out);
  m.clear();
  const nc = m.encode(out);
  assert.ok(nc > 0 && nc < m.L.T / 4, `cleared: ${nc} of ${m.L.T}`);
  assert.ok(out.every((x) => x === 0), 'clean');
  m.splat(0, [0, 1.3, 0.15], { fluid: 'water', amount: 1, radius: 0.02 });
  const n = m.encode(out);
  assert.ok(n > 0 && n < 200, `changed only: ${n}`);
});

test('the fold to the masks: a region\'s wet, mud and stain tint when the map is freed', () => {
  const m = new TraceMap(32, { cloth: SHIRT });
  m.splat(1, [0, 1.3, 0.15], { fluid: 'blood', amount: 1.5, radius: 0.1 });
  steps(m, 2);
  const { m: masks, stain } = m.regions();
  const chest = TR_REGIONS.indexOf('chest');
  assert.ok(masks[chest * 4] > 0.1, 'wet');
  assert.ok(stain[chest * 4 + 3] > 0.05, 'stained');
  assert.ok(stain[chest * 4] > stain[chest * 4 + 1] * 3, 'red');
  assert.equal(masks[TR_REGIONS.indexOf('footL') * 4], 0);
});

test('the LOD tiers: maps for the nearest within the near distance, masks to the middle, nothing far', () => {
  const q = TR_QUALITY.medium;
  const t = traceTiers([2, 30, 4, 1, 3.5, 22, 60], q);
  assert.deepEqual([...t], [2, 0, 1, 2, 2, 1, 0]);
  assert.equal([...traceTiers([1, 1, 1, 1], q)].filter((x) => x === 2).length, q.max);
  assert.equal(traceTiers([50], q, [0])[0], 2, 'the Rig\'s figure always');
  assert.deepEqual([...traceTiers([1, 2], TR_QUALITY.lowest)], [1, 1], 'lowest: no maps');
  assert.ok(TR_QUALITY.ultra.N > TR_QUALITY.medium.N && TR_QUALITY.ultra.near > TR_QUALITY.medium.near);
});

test('the proxy: a drop at his face meets the lens, his skin, his hair; one at his chest his shirt', () => {
  const cov = { cloth: SHIRT, hair: true, glasses: true };
  const hit = (from, at) => {
    const d = at.map((x, i) => x - from[i]), l = Math.hypot(...d);
    return proxyHit(from, d.map((x) => x / l), cov);
  };
  assert.equal(hit(fromHead([0.0345, 0.02, 0.5]), fromHead([0.0345, 0.02, 0])).layer, 3, 'the lens');
  assert.equal(hit(fromHead([0, -0.07, 0.5]), fromHead([0, -0.07, 0])).layer, 0, 'the mouth: skin');
  assert.equal(hit(fromHead([0, 0.14, 0.5]), fromHead([0, 0.1, 0])).layer, 2, 'the fringe: hair');
  assert.equal(hit([0, 1.3, 1], [0, 1.3, 0]).layer, 1, 'the chest: the shirt');
  assert.equal(hit([0.12, 0.3, 1], [0.12, 0.3, 0]).layer, 0, 'a bare shin: skin');
  assert.ok(Object.keys(FLUIDS).length >= 10);
});
