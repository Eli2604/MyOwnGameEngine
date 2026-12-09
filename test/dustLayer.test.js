// Dust, sand and snow settled on things (PLAN3 EW): sim/dustLayer.js (the live layer: laid, blown, wiped,
// trodden, washed, what it hides), its hooks in the shared modules (the dust volume, the feet, a blast),
// render/settleCover.js (the baked cover in the material library's shared patch), render/dustLayer.js
// (the live layer drawn), the torn webs, the catacomb scene.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import {
  addDustCover, layPending, stepDustLayer, gustDust, wipeDust, stepOnDust, blastDustLayer, depositLayer, dustRay, layerAt,
  uncovered, dustLayerStats, setDustLayerTier, setSettleCover, patchCover, LAYER_KINDS, DUST_LAYER_TIERS,
} from '../src/sim/dustLayer.js';
import { dustStats, raiseDust, stepDust } from '../src/sim/groundDust.js';
import { footfall } from '../src/sim/groundMarks.js';
import { blast } from '../src/sim/blast.js';
import { tearWebs, stepWebSway } from '../src/sim/webs.js';
import { webGeometry } from '../src/render/webs.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import { mat, matUnique } from '../src/render/materials.js';
import { SETTLE_UNIFORMS, SETTLE_GLSL, setSettleUniforms } from '../src/render/settleCover.js';
import { DustLayerRenderer } from '../src/render/dustLayer.js';
import { SCENARIOS } from '../src/scenarios.js';
import { MODELS } from '../src/models/index.js';

/** A room (a box of stone, its roof on or off) with a block (an altar) in it, a patch of dust over it all. */
function room({ roof = true, mm = 2, weather = {}, kind = 'dust' } = {}) {
  const objects = [
    { type: 'wall', params: { length: 6, height: 2.6, thickness: 0.4, material: 'concrete' }, x: 5, z: 2 },
    { type: 'wall', params: { length: 6, height: 2.6, thickness: 0.4, material: 'concrete' }, x: 5, z: 8 },
  ];
  const sim = createSimulation({ world: { size: [10, 4, 10], h: 0.1, ground: 'concrete' }, weather: { ambient: 15, windSpeed: 0, ...weather }, objects, noFire: true });
  const w = sim.world;
  // the block: 1 × 0.6 m, its top at 1.0 m; the roof a slab over the room
  const fill = (x0, y0, z0, x1, y1, z1, m) => {
    for (let x = Math.round(x0 / w.h); x < Math.round(x1 / w.h); x++)
      for (let y = Math.round(y0 / w.h); y < Math.round(y1 / w.h); y++)
        for (let z = Math.round(z0 / w.h); z < Math.round(z1 / w.h); z++) w.setVoxel(w.idx(x, y, z), m, { anchored: true });
  };
  const stone = w.mat[w.idx(1, 0, 1)];
  fill(4.5, 0.1, 4.7, 5.5, 1.0, 5.3, stone);
  if (roof) fill(2, 2.6, 2, 8, 2.8, 8, stone);
  w.rebuildLists();
  w.updateDerived();
  const P = addDustCover(w, { min: [2.2, 2.2], max: [7.8, 7.8], y0: 0, y1: 1.2, mm, kind });
  return { sim, w, P };
}
const sum = (P) => {
  let s = 0;
  for (let k = 0; k < P.t.length; k++) if (P.base[k] === P.base[k]) s += P.t[k];
  return s;
};

test('the quality table has the settled layer by tier: finer and nearer up the ladder', () => {
  let last = null;
  for (const L of QUALITY_LEVELS) {
    const T = QUALITY_PRESETS[L].dustLayer;
    assert.ok(T && T.cell > 0 && T.hz > 0 && T.near > 0 && T.cells > 0 && T.puffs > 0, L);
    assert.equal(DUST_LAYER_TIERS[L], T);
    if (last) {
      assert.ok(T.cell >= last.cell && T.near <= last.near && T.cells <= last.cells, `${L} no finer than the tier above`);
    }
    last = T;
  }
});

test('a patch lies on the tops it covers: the floor and the block, none under the block; thicker in the corners than in the open', () => {
  const { w, P } = room();
  const bases = new Set();
  for (let k = 0; k < P.base.length; k++) if (P.base[k] === P.base[k]) bases.add(P.base[k].toFixed(2));
  assert.ok(bases.has('0.10') && [...bases].some((b) => +b > 0.9 && +b < 1.1), `floor and block tops: ${[...bases]}`);
  // on the block's top ~ the laid mm, the floor by a wall (still) thicker than out in the middle
  assert.ok(Math.abs(layerAt(w, 5, 1.0, 5) - 2) < 1.2, `on the block: ${layerAt(w, 5, 1.0, 5)}`);
  // (the row along the wall against a row out in the room, x 3..4: a mean over the noise)
  const row = (z) => {
    let s = 0;
    for (let x = 3; x < 4; x += 0.05) s += layerAt(w, x, 0.1, z);
    return s / 20;
  };
  const byWall = row(2.36), mid = row(5);
  assert.ok(byWall > mid * 1.1, `by the wall ${byWall} > open ${mid}`);
  // a roof off: under the sky, thinner (the wind and the rain take it), the sky marked
  const open = room({ roof: false });
  const k = Math.floor((3.5 - open.P.x0) / open.P.cell) + open.P.nx * Math.floor((5 - open.P.z0) / open.P.cell);
  assert.equal(open.P.open[k], 1);
  assert.ok(open.P.t[k] < P.t[Math.floor((3.5 - P.x0) / P.cell) + P.nx * Math.floor((5 - P.z0) / P.cell)]);
});

test('a breath blown on it: the spot it strikes cleared, the dust carried a little way and lifted as a cloud; too far off it does nothing', () => {
  const { w, P } = room();
  const before = sum(P);
  const at0 = layerAt(w, 5, 1.0, 5);
  // from 0.4 m over the block, down and forward at it, for 0.7 s
  for (let i = 0; i < 21; i++) gustDust(w, { p: [5, 1.4, 4.85], dir: [0, -0.94, 0.34], speed: 16, r0: 0.012, dt: 1 / 30 });
  const at1 = layerAt(w, 5, 1.0, 5);
  assert.ok(at1 < at0 * 0.3, `cleared where it strikes: ${at0.toFixed(2)} -> ${at1.toFixed(3)} mm`);
  // what moved mostly lies again (a share of it lifted, some off the edge onto the floor)
  const after = sum(P);
  assert.ok(after < before && after > before * 0.97, `most of it still lies: ${before.toFixed(1)} -> ${after.toFixed(1)}`);
  // the fines in the shared dust volume and as puffs for the particles
  assert.ok(w.dustLayer.puffs.length > 0 && w.dustLayer.lifted > 0, 'lifted, puffs');
  assert.ok(dustStats(w).kg > 0, `in the volume: ${JSON.stringify(dustStats(w))}`);
  // ... and from 1.5 m off: nothing moves
  const far = room();
  const s0 = sum(far.P);
  for (let i = 0; i < 21; i++) gustDust(far.w, { p: [5, 2.5, 4.4], dir: [0, -1, 0.4], speed: 16, r0: 0.012, reach: 3, dt: 1 / 30 });
  assert.equal(sum(far.P), s0);
});

test('the jet sways a web in it', () => {
  const { w } = room();
  w.webs = [{ p: [5, 1.2, 5.1], n: [1, 0, 0], kind: 'tangle', radius: 0.2, radials: 10, turns: 6, seed: 1, ok: true, anchors: [] }];
  gustDust(w, { p: [5, 1.2, 4.8], dir: [0, 0, 1], speed: 16, r0: 0.012, dt: 0.1 });
  assert.ok(w.webs[0].air[2] > 0.3, `the web's air: ${w.webs[0].air}`);
});

test('a hand wiped across it: the stroke bare, a ridge at its end, a little lifted', () => {
  const { w, P } = room();
  const ridge0 = layerAt(w, 5.35, 1.0, 5);
  const took = wipeDust(w, [4.75, 1.0, 5], [1, 0, 0], { r: 0.07, len: 0.5 });
  assert.ok(took > 0);
  assert.ok(layerAt(w, 4.95, 1.0, 5) < 0.4, `the stroke: ${layerAt(w, 4.95, 1.0, 5)}`);
  assert.ok(layerAt(w, 5.25, 1.0, 5) > ridge0, 'a ridge where it ended');
  assert.ok(w.dustLayer.lifted > 0);
  void P;
});

test('a ray finds the layer where you look; a foot leaves a print in it and a puff', () => {
  const { w, P } = room();
  const hit = dustRay(w, [5, 1.6, 4.4], [0, -0.7, 0.71], 1.5);
  assert.ok(hit && hit.patch === P && Math.abs(hit.p[1] - 1.0) < 0.05, 'hits the block top');
  const t0 = layerAt(w, 3.5, 0.1, 5);
  assert.ok(stepOnDust(w, 3.5, 0.1, 5, 0, 1.4));
  assert.ok(layerAt(w, 3.5, 0.1, 5) < t0 * 0.6, 'pressed under the sole');
  // through the shared feet (sim/groundMarks.js footfall)
  const o = room();
  const st = {};
  for (let k = 0; k < 12; k++) footfall(o.w, st, [3 + k * 0.1, 0.1, 5], Math.PI / 2, 0.1, 0.07, { weight: 80 });
  assert.ok(sum(o.P) < sum(room().P), 'the walker trod it');
});

test('a blast blows it off round it (the shared blast), a wind under the sky moves it, a still room keeps it', () => {
  const { sim, w, P } = room();
  const s0 = sum(P);
  blastDustLayer(w, [5, 0.4, 3.5], 4e5);
  assert.ok(layerAt(w, 5, 0.1, 3.3) < 0.5 && sum(P) < s0, 'cleared near it');
  void sim;
  // through sim/blast.js
  const b = room();
  const t0 = layerAt(b.w, 4, 0.1, 4);
  blast(b.sim, [4, 0.3, 4], 4e5, { voxels: false, flash: false });
  assert.ok(layerAt(b.w, 4, 0.1, 4) < t0 * 0.5, 'the shared blast hooks it');
  // wind: under the sky a stiff one takes it; in the roofed room the same weather does nothing
  const windy = { windSpeed: 9, windDir: 0 };
  const out = room({ roof: false, weather: windy });
  const ins = room({ weather: windy });
  const o0 = sum(out.P), i0 = sum(ins.P);
  for (let k = 0; k < 40; k++) {
    stepDustLayer({ world: out.w, weather: out.sim.weather }, 0.1);
    stepDustLayer({ world: ins.w, weather: { ...ins.sim.weather, windSpeed: 0 } }, 0.1);
  }
  assert.ok(sum(out.P) < o0 * 0.995, `the wind took some: ${o0.toFixed(1)} -> ${sum(out.P).toFixed(1)}`);
  assert.equal(sum(ins.P).toFixed(3), i0.toFixed(3));
});

test('rain washes what is under the sky; snow falls on an open patch and melts in the warm', () => {
  const out = room({ roof: false });
  const k = Math.floor((3.5 - out.P.x0) / out.P.cell) + out.P.nx * Math.floor((5 - out.P.z0) / out.P.cell);
  const t0 = out.P.t[k];
  for (let i = 0; i < 50; i++) stepDustLayer({ world: out.w, weather: { rain: 10, ambient: 12 } }, 0.2);
  assert.ok(out.P.t[k] < t0 * 0.8, `washed: ${t0} -> ${out.P.t[k]}`);
  const snow = room({ roof: false, kind: 'snow', mm: 0 });
  for (let i = 0; i < 50; i++) stepDustLayer({ world: snow.w, weather: { rain: 3, ambient: -4 } }, 0.2);
  const d = snow.P.t[k];
  assert.ok(d > 0.05, `snow lies on it: ${d}`);
  for (let i = 0; i < 50; i++) stepDustLayer({ world: snow.w, weather: { rain: 0, ambient: 6 } }, 0.2);
  assert.ok(snow.P.t[k] < d, 'it melts');
});

test('dust raised and settling out of the air lays on the layer (the shared volume)', () => {
  const { w, P } = room();
  const s0 = sum(P);
  raiseDust(w, [5, 1.3, 5], 0.05, { v: [0, 0.2, 0], r: 0.3 });
  for (let i = 0; i < 200; i++) stepDust(w, 0.1);
  assert.ok(sum(P) > s0, 'more lies after it settled');
  depositLayer(w, 3.5, 0.1, 5, 0.5, 0.2);
  assert.ok(layerAt(w, 3.5, 0.1, 5) > 0.5);
});

test('what it hides shows as it is cleared: a share uncovered, an event once', () => {
  const { w, P } = room();
  P.under.push({ label: 'A map', x0: 4.85, z0: 4.9, x1: 5.15, z1: 5.1, found: false, share: 0 });
  assert.equal(uncovered(P, 0), 0);
  for (let n = 0; n < 4; n++) for (let i = 0; i < 21; i++) gustDust(w, { p: [5, 1.35, 4.85], dir: [0, -0.94, 0.34], speed: 16, r0: 0.012, dt: 1 / 30 });
  for (const [x0, z] of [[4.8, 4.93], [4.8, 5.0], [4.8, 5.07]]) wipeDust(w, [x0, 1.0, z], [1, 0, 0], { r: 0.05, len: 0.45, cloth: true });
  stepDustLayer({ world: w, weather: {} }, 0.5);
  assert.ok(uncovered(P, 0) > 0.45, `uncovered ${uncovered(P, 0)}`);
  assert.equal(w.events.filter((e) => e.type === 'dustRevealed').length, 1);
  stepDustLayer({ world: w, weather: {} }, 0.5);
  assert.equal(w.events.filter((e) => e.type === 'dustRevealed').length, 1, 'once');
});

test('a tier change resamples the grid and keeps what lies; the cost of a step and a breath', () => {
  const { w, P } = room();
  const mean0 = dustLayerStats(w).mm;
  setDustLayerTier(w, 'ultra');
  assert.ok(Math.abs(P.cell - DUST_LAYER_TIERS.ultra.cell) < 0.005);
  assert.ok(Math.abs(dustLayerStats(w).mm - mean0) < mean0 * 0.1);
  setDustLayerTier(w, 'low');
  assert.ok(Math.abs(dustLayerStats(w).mm - mean0) < mean0 * 0.1);
  // the costs (logged for the docs; bounded loosely for a slow machine)
  const costs = {};
  for (const L of QUALITY_LEVELS) {
    const r = room();
    setDustLayerTier(r.w, L);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) stepDustLayer({ world: r.w, weather: { windSpeed: 0 } }, 0.25);
    const t1 = performance.now();
    for (let i = 0; i < 20; i++) gustDust(r.w, { p: [5, 1.4, 4.85], dir: [0, -0.94, 0.34], speed: 16, r0: 0.012, dt: 1 / 30 });
    costs[L] = { cells: dustLayerStats(r.w).cells, stepMs: +((t1 - t0) / 20).toFixed(3), gustMs: +((performance.now() - t1) / 20).toFixed(3) };
  }
  console.log('dust layer costs', JSON.stringify(costs));
  assert.ok(costs.medium.gustMs < 20 && costs.medium.stepMs < 20);
});

test('the baked cover: the scene\'s, a patch\'s own mean; the shared patches take it (library, PBR, voxels)', () => {
  const { w, P } = room();
  setSettleCover(w, { amount: 0.7 });
  assert.equal(w.dustLayer.cover.amount, 0.7);
  assert.equal(w.dustLayer.cover.fromSnow, false, 'the shared snow cover only when a scene asks');
  assert.equal(setSettleCover(w, { kind: 'snow', fromSnow: true }).fromSnow, true);
  setSettleCover(w, { kind: 'dust', fromSnow: false, amount: 0.7 });
  assert.ok(patchCover(P) > 0.9, 'a patch 2 mm thick reads as covered');
  setSettleUniforms({ kind: 'sand', amount: 0.5, rects: [{ x0: 1, z0: 2, x1: 3, z1: 4, y0: 0, y1: 1, cover: 0.8, live: 1 }] });
  assert.equal(SETTLE_UNIFORMS.uSetK.value.x, 1);
  assert.equal(SETTLE_UNIFORMS.uSetC.value.w, 0.5);
  assert.equal(SETTLE_UNIFORMS.uSetY.value[0].w, 1);
  assert.equal(SETTLE_UNIFORMS.uSetR.value[1].z, -1, 'the rest of the areas empty');
  assert.match(SETTLE_GLSL, /void settleCover\(/);
  // the library: stone takes it, glass, a mirror, a screen, what glows do not; the option passed
  const U = (m) => m.userData.matU.uMatB.value.w;
  assert.equal(U(mat('stone', { maps: false })), 1);
  assert.equal(U(mat('glass')), 0);
  assert.equal(U(mat('screen')), 0);
  assert.equal(U(mat('ceramic', { emissive: 0xffffff })), 0);
  assert.equal(U(matUnique('wood', { maps: false, settle: 0.3 })), 0.3);
  // the patch's source: the uniforms in the shader, settleCover called, its GLSL once (a guard)
  const m = mat('stone', { maps: false });
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <lights_physical_fragment>' };
  m.onBeforeCompile(sh, null);
  assert.ok(sh.uniforms.uSetC === SETTLE_UNIFORMS.uSetC && /settleCover\(diffuseColor/.test(sh.fragmentShader) && /#ifndef SET_COVER/.test(sh.fragmentShader));
});

test('the live layer drawn: a strip mesh over its tops, its thickness uploaded; near live, far baked', () => {
  const { w, P } = room();
  const R = new DustLayerRenderer(null);
  R.setTier('medium');
  R.setWorld(w);
  R.update([5, 1.7, 3.5], 1 / 60, {});
  const it = R.items.get(P);
  assert.ok(it && it.mesh.visible, 'drawn live close by');
  const cells = dustLayerStats(w).cells;
  const verts = it.mesh.geometry.attributes.position.count;
  assert.ok(verts >= cells * 2 && verts <= cells * 4 + 8, `strips: ${verts} vertices for ${cells} cells`);
  assert.ok(it.data.some((v) => v > 100), 'its thickness uploaded');
  assert.equal(SETTLE_UNIFORMS.uSetY.value[0].w, 1, 'its area: the live layer, nothing baked under it');
  // far off: hidden, its area baked with its own cover
  R.update([5, 1.7, -40], 1 / 60, {});
  assert.equal(it.mesh.visible, false);
  assert.equal(SETTLE_UNIFORMS.uSetY.value[0].w, 0);
  assert.ok(SETTLE_UNIFORMS.uSetY.value[0].z > 0.5);
  // a change re-uploads
  const v0 = R.stats.uploads;
  wipeDust(w, [4.75, 1.0, 5], [1, 0, 0], {});
  R.update([5, 1.7, 3.5], 1 / 60, {});
  assert.ok(R.stats.uploads > v0);
  R.dispose();
});

test('a web brushed tears: the half pushed broken off, its strands left loose, swinging further', () => {
  const web = { p: [1, 1, 1], n: [1, 0, 0], kind: 'orb', radius: 0.3, radials: 12, turns: 8, seed: 3, ok: true, anchors: [0, 1, 2, 3, 4, 5].map((k) => ({ a: (k / 6) * Math.PI * 2, r: 0.33, p: [1, 1, 1] })) };
  const whole = webGeometry(web);
  const w = { webs: [web], events: [], time: 5 };
  assert.equal(tearWebs(w, [1, 1, 0.6], 0.3, 0.9), 1);
  assert.ok(web.torn && web.tornAt === 5 && Math.abs(web.tornDir[2] - 1) < 1e-6);
  const torn = webGeometry(web);
  assert.ok(torn.pos.length < whole.pos.length && torn.pos.length > 0, 'some of it left');
  assert.ok(Math.max(...torn.sway) > 1, 'loose ends');
  web.air = [0, 0, 0.5];
  const s = stepWebSway(web, 2, 0);
  assert.ok(s[1] < -0.02, 'it hangs lower');
});

test('the catacomb scene: the crypt under thick dust, the map on the altar, the webs, a model of its own', () => {
  const sc = SCENARIOS.catacombAltar;
  assert.ok(sc && sc.objects.some((o) => o.type === 'dustyAltar') && MODELS.dustyAltar);
  const sim = createSimulation({ ...sc, noFire: true });
  const w = sim.world;
  assert.ok(w.dustCoversPending?.length === 2 && w.webs?.length >= 8 && w.props.some((p) => p.type === 'dustMap'));
  const L = layPending(w);
  assert.equal(L.patches.length, 2);
  assert.ok(L.cover.amount > 0.5);
  const crypt = L.patches[0];
  assert.equal(crypt.under.length, 1);
  const U = crypt.under[0];
  const top = w.props.find((p) => p.type === 'dustMap').p[1];
  assert.ok(layerAt(w, (U.x0 + U.x1) / 2, top, (U.z0 + U.z1) / 2) > 1, 'the map under thick dust');
  assert.equal(uncovered(crypt, 0), 0);
  // the steps and the dais under it too: several heights in the crypt's patch
  const h = new Set();
  for (let k = 0; k < crypt.base.length; k++) if (crypt.base[k] === crypt.base[k]) h.add(crypt.base[k].toFixed(1));
  assert.ok(h.size >= 5, `floor, steps, dais, altar, stands: ${[...h]}`);
  assert.ok(LAYER_KINDS.dust.opaque > 0);
});
