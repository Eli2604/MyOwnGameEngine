// AAA-12, trees close up: the bark's parallax relief by species, the growths going with the tree (char, fall),
// ivy out along the limbs, the litter and the roots on a slope, the mosses over the days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { treeGrowth, trunkLine, growthLife, fallPlace, groundAt, limbChains, onSeg } from '../src/sim/treeDetail.js';
import { fellTree } from '../src/sim/trees.js';
import { mossStep, stepMoss, mossOf, MOSS } from '../src/sim/mossLife.js';
import { trunkAt } from '../src/sim/giantSpider.js';
import { barkRelief, barkPom, barkLookUniforms, setBarkTier, setBarkMoss, BARK_U, BARK_LOOK_GLSL, BARK_LOOK_HEAD } from '../src/render/barkLook.js';
import CLOSE from '../src/files/rules/treeClose.json' with { type: 'json' };
import CROWNS from '../src/files/rules/crowns.json' with { type: 'json' };

const SUMMER = { windSpeed: 1, ambient: 20, season: 'summer', time: 12, rain: 0, sunshine: 1, humidity: 0.6 };
const OBJECTS = [
  { type: 'oakTree', params: { height: 12, trunkRadius: 0.4, seed: 3 }, x: 9, z: 10 },
  { type: 'treeGrowth', params: { ivy: 1, climber: 'ivy', fungi: 1, moss: 1, lichen: 1, nest: 0, ants: 1 }, x: 9.2, z: 10 },
];
const wood = () => createSimulation({ world: { size: [20, 16, 20], h: 0.25, ground: 'grass' }, weather: SUMMER, noFire: true, objects: OBJECTS });
const oakOf = (sim) => sim.world.trees.find((t) => t.kind === 'oak');
// (a fresh record of the same tree: the growths are cached on the record)
const fresh = (t) => ({ ...t, segs: t.segs });

test('the bark’s relief close up: marched by species, deepest in an oak’s furrows and a pine’s plates, a birch’s bands shallow', () => {
  const oak = barkRelief('oak'), birch = barkRelief('birch'), pine = barkRelief('pine'), beech = barkRelief('beech');
  assert.equal(oak.look, 'furrowed');
  assert.equal(birch.look, 'peeling');
  assert.equal(pine.look, 'plated');
  for (const r of [oak, birch, pine, beech]) assert.ok(r.depth > 0, `${r.look} has a relief`);
  assert.ok(oak.depth > birch.depth && pine.depth > birch.depth && birch.depth > beech.depth, 'furrows and plates deep, bands shallow, a beech near flat');
  // the material carries the look's depth; the tier its reach and steps (none on the lowest)
  assert.equal(barkLookUniforms('oak', 'oak').uBarkLook.value.w, oak.depth);
  assert.equal(barkLookUniforms('oak', 'birch').uBarkLook.value.w, birch.depth);
  assert.equal(barkLookUniforms('bamboo', 'bamboo').uBarkLook.value.w, 0);
  const tiers = ['ultra', 'high', 'medium', 'low', 'lowest'].map(barkPom);
  for (let k = 1; k < tiers.length; k++) assert.ok(tiers[k].reach <= tiers[k - 1].reach && tiers[k].steps <= tiers[k - 1].steps);
  assert.deepEqual(tiers[4], { reach: 0, steps: 0, scan: 0 });
  for (let k = 1; k < tiers.length; k++) assert.ok(tiers[k].scan <= tiers[k - 1].scan && tiers[k].scan >= tiers[k].reach, 'the scan as far as the parallax at least');
  assert.ok(tiers[1].reach > 0 && tiers[1].steps >= 8);
  setBarkTier('high');
  assert.equal(BARK_U.uBarkPom.value.x, tiers[1].reach);
  assert.equal(BARK_U.uBarkPom.value.y, tiers[1].steps);
  setBarkTier('medium');
  // the shader: the relief by look, the ray marched into it, the pattern read where it meets it
  assert.match(BARK_LOOK_HEAD, /float tdRelief\(vec3 P, float id, float up\)/);
  assert.match(BARK_LOOK_GLSL, /tdRelief\(P \+ dir \* d, id, vTreeUp\)/);
  assert.match(BARK_LOOK_GLSL, /P \+= dir \* d;/);
});

test('the growths go with the tree: each on its own part of the bark, gone as it chars', () => {
  const sim = wood();
  const G = treeGrowth(oakOf(sim), sim.world);
  const t = oakOf(sim);
  assert.equal(growthLife(0), 1);
  assert.equal(growthLife(CLOSE.growths.charGone), 0);
  assert.ok(growthLife(CLOSE.growths.charGone / 2) > 0.4 && growthLife(CLOSE.growths.charGone / 2) < 0.6);
  const all = [...G.brackets, ...G.pads, ...G.lichen, ...G.climber.leaves, ...G.climber.stems];
  assert.ok(all.length > 20);
  for (const g of all) assert.ok(g.si >= 0 && g.si < t.segs.length, 'each growth knows its segment');
  // a growth sits on (or by) its own segment: its height within that segment's span
  for (const u of G.lichen) {
    const s = t.segs[u.si];
    assert.ok(u.p[1] >= Math.min(s.a[1], s.b[1]) - 0.05 && u.p[1] <= Math.max(s.a[1], s.b[1]) + 0.05);
  }
});

test('a felled tree’s growths lie with its fallen trunk; none left standing where it stood', () => {
  const sim = wood();
  const t = oakOf(sim);
  const G = treeGrowth(t, sim.world);
  const T = trunkLine(t);
  const cutRow = Math.round((T.base + 0.6) / sim.world.h);
  assert.ok(fellTree(sim, t, cutRow, [T.foot[0] - 6, T.base + 1, T.foot[2]]));
  const F = t.fall;
  const up = G.lichen.filter((u) => u.p[1] > F.cutY + 0.5);
  assert.ok(up.length > 3);
  for (const u of up) {
    const q = fallPlace(u.p, F, 1);
    // (lying: low, and along the fall away from the stump, the way the trunk went)
    assert.ok(q[1] < F.cutY + T.r0 * 2 + 0.6, `a lichen ${u.p[1].toFixed(2)} m up lies low (${q[1].toFixed(2)})`);
    const along = Math.hypot(q[0] - F.pivot[0], q[2] - F.pivot[2]);
    assert.ok(Math.abs(along - (u.p[1] - F.cutY)) < T.r0 * 2 + 0.6, 'as far out along the ground as it was up the trunk');
    assert.ok(q[0] > F.pivot[0] - 0.6, 'the way it fell (away from the blast)');
  }
  // below the cut it stays on the stump
  const low = [0.2, F.cutY - 0.1, 0.3];
  assert.deepEqual(fallPlace(low, F, 1), low);
  // halfway over: between standing and lying
  const u = up[0], half = fallPlace(u.p, F, 0.5);
  assert.ok(half[1] < u.p[1] && half[1] > fallPlace(u.p, F, 1)[1]);
});

test('ivy runs out along the limbs, not only up the bole', () => {
  const sim = wood();
  const t = oakOf(sim);
  const T = trunkLine(t);
  const chains = limbChains(t, T);
  assert.ok(chains.length > 0, 'the oak has limbs off its trunk');
  const G = treeGrowth(t, sim.world);
  assert.ok(G.climber.limbs > 0, 'the ivy took to the limbs');
  const stems = G.climber.stems.filter((s) => s.limb);
  const leaves = G.climber.leaves.filter((l) => l.limb);
  assert.ok(stems.length > 0 && leaves.length > 10);
  let out = 0;
  for (const s of stems)
    for (const p of s.pts) {
      const seg = t.segs[p[5]];
      assert.ok(seg && !seg.trunk, 'on a limb segment');
      // (on its bark: its distance from the segment's axis its radius, give or take)
      const d = [seg.b[0] - seg.a[0], seg.b[1] - seg.a[1], seg.b[2] - seg.a[2]];
      const L = Math.hypot(...d);
      const v = [p[0] - seg.a[0], p[1] - seg.a[1], p[2] - seg.a[2]];
      const f = Math.max(0, Math.min(1, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (L * L)));
      const r = Math.hypot(v[0] - d[0] * f, v[1] - d[1] * f, v[2] - d[2] * f);
      assert.ok(Math.abs(r - (seg.r + (((seg.r1 ?? seg.r) - seg.r) * f))) < 0.03, 'on the limb’s bark');
      const c = trunkAt(T, Math.min(T.top, p[1]));
      if (Math.hypot(p[0] - c.x, p[2] - c.z) > c.r + 0.4) out++;
    }
  assert.ok(out > 3, 'out along the limbs, away from the bole');
  // onSeg: on top at 0, round the side at π/2
  const s = { a: [0, 0, 0], b: [2, 0, 0], r: 0.1 };
  assert.deepEqual(onSeg(s, 0.5, 0).n.map((x) => +x.toFixed(6)), [0, 1, 0]);
  assert.ok(Math.abs(onSeg(s, 0.5, Math.PI / 2).p[1]) < 1e-9);
});

test('on a slope the litter, the roots, the mushrooms and the ants’ ground run sit on the ground', () => {
  const sim = wood();
  const w = sim.world;
  const t = oakOf(sim);
  const T = trunkLine(t);
  const base = T.base;
  // the ground made a valley across x, its sides sloping 0.3, the oak at its bottom (its foot's ground kept), its own voxels untouched
  const owners = new Set(w.trees.map((q) => q.owner));
  const plane = (x) => base + 0.3 * Math.abs(x - T.foot[0]);
  const ground = w.mat[w.idx(Math.floor(T.foot[0] / w.h) + 8, 0, Math.floor(T.foot[2] / w.h))];
  for (let cz = 0; cz < w.nz; cz++)
    for (let cx = 0; cx < w.nx; cx++) {
      const top = Math.round(plane((cx + 0.5) * w.h) / w.h);
      for (let y = 0; y < w.ny; y++) {
        const i = w.idx(cx, y, cz);
        if (owners.has(w.owner[i]) && w.mat[i]) continue;
        w.mat[i] = y < top ? ground : 0;
        if (y < top) w.owner[i] = -1;
      }
    }
  const G = treeGrowth(fresh(t), w);
  const tol = w.h * 0.6;
  assert.ok(G.litter.length > 50);
  let wasOff = 0;
  for (const l of G.litter) {
    assert.ok(Math.abs(l.y - plane(l.x)) < tol, `a leaf at x ${l.x.toFixed(2)} lies on the ground (${l.y.toFixed(2)} against ${plane(l.x).toFixed(2)})`);
    // (off the valley's bottom by more than the span the slope is read over; within its steps of a voxel over the span)
    if (Math.abs(l.x - T.foot[0]) > 1.75) assert.ok(l.n[1] > 0.9 && Math.abs(l.n[0] + (Math.sign(l.x - T.foot[0]) * 0.3) / Math.hypot(0.3, 1)) < 0.15, `along the slope (${(l.x - T.foot[0]).toFixed(2)}, ${(l.z - T.foot[2]).toFixed(2)}: ${l.n.map((v) => v.toFixed(2))})`);
    if (Math.abs(base - plane(l.x)) > 0.4) wasOff++;
  }
  assert.ok(wasOff > 10, 'level ground would have left many floating or buried');
  for (const r of G.roots) {
    const x = T.foot[0] + Math.cos(r.a) * (G.R + r.len);
    assert.ok(Math.abs(r.gy - plane(x)) < tol, 'a root’s end into the ground there');
  }
  for (const u of G.mushrooms) assert.ok(Math.abs(u.p[1] - 0.005 - plane(u.p[0])) < tol);
  if (G.trail) for (const p of G.trail.pts.filter((q) => q[4] === 1)) assert.ok(Math.abs(p[1] - 0.004 - plane(p[0])) < tol);
  // no world: level, as before
  assert.equal(groundAt(null, 3, 3, 1.25), 1.25);
});

test('the mosses grow over wet days and dry and shrink over dry ones, at the rules’ rate', () => {
  const M = { cover: 1, water: 0.5 };
  // a wet week: soaked in hours, spreading slowly
  mossStep(M, { rain: 4, humidity: 0.95, ambient: 12 }, 6 * 3600);
  assert.ok(M.water > 0.8, 'wet within hours');
  const c0 = M.cover;
  for (let d = 0; d < 10; d++) mossStep(M, { rain: 3, humidity: 0.95, ambient: 12 }, 86400);
  assert.ok(M.cover > c0 + 0.2 && M.cover < c0 + 10 * MOSS.growPerDay + 1e-9, `grown slowly (${c0.toFixed(2)} → ${M.cover.toFixed(2)})`);
  // a drought: dry in a couple of days, shrinking over weeks, never under min
  const c1 = M.cover;
  for (let d = 0; d < 3; d++) mossStep(M, { rain: 0, humidity: 0.35, ambient: 25 }, 86400);
  assert.ok(M.water < 0.15, 'dried out');
  for (let d = 0; d < 60; d++) mossStep(M, { rain: 0, humidity: 0.35, ambient: 25 }, 86400);
  assert.ok(M.cover < c1 - 0.3 && M.cover >= MOSS.min);
  // frozen: it holds its water
  const w0 = M.water;
  mossStep(M, { rain: 5, humidity: 1, ambient: -5 }, 86400);
  assert.equal(M.water, w0);
  // in the sim: once a second, on the world; and the material takes it
  const sim = wood();
  sim.weather.rain = 3;
  sim.weather.humidity = 0.95;
  for (let k = 0; k < 48; k++) stepMoss(sim, 3600);
  const W = mossOf(sim.world);
  assert.ok(W.water > 0.8 && W.cover > MOSS.start.cover);
  setBarkMoss(W);
  assert.equal(BARK_U.uBarkMoss.value.x, W.cover);
  // (the world's where a tree has none of its own: WP-TREES3)
  assert.match(BARK_LOOK_GLSL, /mossCW\.x/);
  assert.match(BARK_LOOK_GLSL, /: uBarkMoss;/);
  setBarkMoss({ cover: 1, water: 0.5 });
});

test('photo-real close up: each look’s scanned CC0 bark and the families’ scanned leaf cards, in the repo at 1K with their sources', async () => {
  const fs = await import('node:fs');
  const sharp = (await import('sharp')).default;
  const { barkScan } = await import('../src/render/barkLook.js');
  const { LEAF_SCANS } = await import('../src/render/trees.js');
  const M = JSON.parse(fs.readFileSync('assets/textures/manifest.json', 'utf8'));
  for (const [look, layer] of Object.entries(CLOSE.scans.layer)) {
    assert.ok(M[layer] && /^CC0/.test(M[layer].license) && M[layer].url, `${layer}: its source and licence in the manifest`);
    for (const file of ['albedo.jpg', 'nh.jpg']) {
      const meta = await sharp(`assets/textures/${layer}/${file}`).metadata();
      assert.ok(meta.width <= 1024 && meta.height <= 1024, `${layer}/${file} at 1K in the repo`);
    }
    const S = barkScan(look);
    assert.equal(S.layer, layer);
    assert.equal(S.uniforms.uBarkScan.value.z, CLOSE.scans.mix[look]);
  }
  assert.ok(new Set(Object.values(CLOSE.scans.layer)).size >= 6, 'an oak’s, a beech’s, a birch’s, a pine’s, a plane’s, a maple’s');
  assert.ok(barkLookUniforms('oak', 'birch').uBarkScanN, 'the material carries its scan');
  assert.match(BARK_LOOK_GLSL, /tdScan\(uBarkScanN, P \+ dir \* d/, 'the parallax marches the scan’s height');
  const L = JSON.parse(fs.readFileSync('assets/textures/leaves/manifest.json', 'utf8'));
  for (const fam of LEAF_SCANS) {
    assert.ok(L[fam] && /^CC0/.test(L[fam].license) && /ambientcg/.test(L[fam].url), `${fam}: its leaf set's source and licence`);
    const meta = await sharp(`assets/textures/leaves/${fam}.png`).metadata();
    assert.deepEqual([meta.width, meta.height], L[fam].size, `${fam}: the card's size`);
    assert.equal(meta.channels, 4, 'with its leaves cut out');
  }
  assert.ok(fs.readFileSync('assets/CREDITS.md', 'utf8').includes('assets/textures/leaves/oak.png'), 'in the credits');
});

test('the twigs and small branches sway with their clumps: the leaves stay on them', async () => {
  const { clumpSway, TREE_WIND_GLSL } = await import('../src/render/trees.js');
  // the bark's wind as the leaves': the one field, the bark by each of its points, a card by its middle
  assert.match(TREE_WIND_GLSL(false), /tdClump\(tClumpP, uBase, uHt, uTime\)/);
  assert.match(TREE_WIND_GLSL(true), /tdClump\(instanceMatrix\[3\]\.xyz, uBase, uHt, uTime\)/);
  const base = [0, 0, 0], ht = 12, t = 3.7, wind = 0.8;
  // a twig's tip where a card's middle is: the same offset (the field is one, not per card)
  const tip = [2.31, 8.4, -1.07];
  assert.deepEqual(clumpSway(tip, base, ht, t, wind), clumpSway([...tip], base, ht, t, wind));
  // smooth across the cells: a millimetre along a twig moves it by a hair, not a jump to another clump's beat
  const K = CROWNS.light.wind;
  let worst = 0;
  for (let x = 0.5; x < 4; x += 0.001) {
    const a = clumpSway([x, 8, 1.2], base, ht, t, wind), b = clumpSway([x + 0.001, 8, 1.2], base, ht, t, wind);
    worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  }
  assert.ok(worst < K.amp * 0.02, `continuous (${worst})`);
  // the clumps still apart: two points a few cells off move differently
  const p = clumpSway([3, 9, 0.5], base, ht, t, wind), q = clumpSway([3, 9, 0.5 + 4 * K.cell], base, ht, t, wind);
  assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-3);
  // the bole and the roots stay put
  assert.deepEqual(clumpSway([0, 5, 0], base, ht, t, wind).map((v) => Math.abs(v)), [0, 0, 0]);
  assert.deepEqual(clumpSway([1.2, 0.1, 0], base, ht, t, wind).map((v) => Math.abs(v)), [0, 0, 0]);
});
