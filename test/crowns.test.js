// Grass clumps, crowns grown from their branch graphs, octahedral impostors (FEAT-333, AAA roadmap A9):
// src/render/crowns.js, src/render/impostors.js, src/render/forestCost.js; the numbers src/files/rules/crowns.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CROWNS, grassClump, grassTier, setCrownTier, crownOf, twigsOf, twigIndex, nearestTwig, closestOnSegment, cardTint } from '../src/render/crowns.js';
import { IMPOSTOR, hemiOctEncode, hemiOctDecode, gridFrames, impostorFrames, frameDir, impostorSwitch, onImpostor, ageClassOf, impostorKind, bakePlan } from '../src/render/impostors.js';
import { TREE_KINDS, GROWTH } from '../src/models/treeKinds.js';
import { QUALITY_PRESETS, QUALITY_LEVELS, TIER_SECTIONS } from '../src/render/quality.js';

const G = CROWNS.grass;
const SEASONS = Object.keys(G.season);

test('grass clumps: height, lean and colour within their ranges, by clump, by the ground’s moisture and the season', () => {
  const hs = SEASONS.map((s) => G.season[s].height);
  const ys = SEASONS.map((s) => G.season[s].yellow);
  const hLo = G.height[0] * Math.min(...hs) * G.dry.height;
  const hHi = G.height[1] * Math.max(...hs);
  let n = 0;
  for (const season of SEASONS)
    for (const moisture of [null, 0.05, 0.3, 0.9])
      for (let k = 0; k < 400; k++) {
        const x = (k % 20) * 0.37, z = Math.floor(k / 20) * 0.41;
        const c = grassClump(x, z, k * 13 + 1, { moisture, season, variety: 1 });
        assert.ok(c.height >= hLo - 1e-9 && c.height <= hHi + 1e-9, `height ${c.height}`);
        assert.ok(c.lean >= G.lean[0] - 1e-9 && c.lean <= G.lean[1] + 1e-9, `lean ${c.lean}`);
        assert.ok(c.dry >= 0 && c.dry <= G.dry.share + 1e-9);
        const v = c.mul[1];
        assert.ok(v >= G.tint.value[0] - 1e-9 && v <= G.tint.value[1] + 1e-9, `value ${v}`);
        const y = c.mul[0] / v - 1;
        assert.ok(y >= G.tint.yellow[0] - 1e-9 && y <= G.tint.yellow[1] + Math.max(...ys) + 1e-9, `yellow ${y}`);
        n++;
      }
  assert.ok(n > 1000);
  // a clump's tufts alike, clumps apart: the spread of heights within a clump well under that across clumps
  const within = [], across = [];
  for (let c = 0; c < 60; c++) {
    const x0 = c * G.clumpCell * 3 + 0.1, z0 = 0.1;
    const hs2 = [0, 1, 2, 3].map((k) => grassClump(x0 + k * 0.15, z0 + k * 0.1, c * 10 + k, { variety: 1 }).height);
    within.push(Math.max(...hs2) - Math.min(...hs2));
    across.push(hs2[0]);
  }
  const spread = Math.max(...across) - Math.min(...across);
  const meanWithin = within.reduce((a, b) => a + b) / within.length;
  assert.ok(meanWithin < spread * 0.5, `within a clump ${meanWithin.toFixed(3)}, across ${spread.toFixed(3)}`);
  // dry ground: shorter and towards straw; no variety: every clump alike
  const wet = grassClump(1, 1, 5, { moisture: 0.9, variety: 1 });
  const dry = grassClump(1, 1, 5, { moisture: 0.05, variety: 1 });
  assert.ok(dry.height < wet.height && dry.dry > wet.dry && wet.dry === 0);
  const a = grassClump(0.3, 0.3, 1, { variety: 0 }), b = grassClump(7.3, 4.1, 99, { variety: 0 });
  assert.ok(Math.abs(a.height - b.height) < 1e-9 && Math.abs(a.lean - b.lean) < 1e-9 && Math.abs(a.mul[1] - b.mul[1]) < 1e-9);
  // the tiers: fewer blades and less variety lower down
  for (let k = 1; k < QUALITY_LEVELS.length; k++) {
    const hi = grassTier(QUALITY_LEVELS[k - 1]), lo = grassTier(QUALITY_LEVELS[k]);
    assert.ok(lo.blades <= hi.blades && lo.variety <= hi.variety, QUALITY_LEVELS[k]);
  }
  assert.equal(grassTier('medium').blades, 12, 'medium as before');
});

test('the grass built at the tier: its blades a tuft, each tuft its clump’s height, colour by clump', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { TreeRenderer } = await import('../src/render/trees.js');
  for (const tier of ['ultra', 'low']) {
    setCrownTier(tier);
    const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.25, ground: 'grass' }, weather: { ambient: 15 }, objects: [], noFire: true });
    const R = new TreeRenderer(new THREE.Group());
    R.setWorld(sim.world);
    const grass = R.items.filter((it) => it.grass);
    assert.ok(grass.length, 'grass built');
    const g = grass[0].leafMesh.geometry;
    assert.equal(g.index.count / 3, grassTier(tier).blades * 4, `${tier}: blades × 4 triangles`);
    // the tufts' heights (their matrices' y scale) vary, within the clump ranges
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const ys = [];
    for (let k = 0; k < grass[0].leafMesh.count; k++) {
      grass[0].leafMesh.getMatrixAt(k, m);
      m.decompose(p, q, s);
      ys.push(s.y);
    }
    assert.ok(Math.max(...ys) - Math.min(...ys) > 0.1, `${tier}: heights vary`);
    assert.ok(grass[0].clump.length === grass[0].leaves.length * 4);
  }
  setCrownTier('medium');
});

test('every kind’s crown numbers in range; a card’s colour in its kind’s', () => {
  for (const k of Object.keys(TREE_KINDS)) {
    const C = crownOf(k);
    assert.ok(C.leafSize > 0.3 && C.leafSize < 2 && C.density > 0.2 && C.density <= 2, k);
    assert.ok(C.cluster >= 0 && C.cluster <= 1 && C.reach > 0 && C.along >= 0, k);
    assert.ok(C.value[0] > 0 && C.value[0] <= C.value[1] && C.warm >= 0 && C.warm < 0.3, k);
    for (const [r1, r2] of [[0, 0], [1, 1], [0.5, 0.2]]) {
      const t = cardTint(C, r1, r2);
      assert.ok(t[1] >= C.value[0] - 1e-9 && t[1] <= C.value[1] + 1e-9);
      assert.ok(Math.abs(t[0] - t[1]) <= t[1] * C.warm + 1e-9);
    }
  }
  for (const k of Object.keys(CROWNS.crowns.kinds)) assert.ok(TREE_KINDS[k], `${k}: a kind`);
});

test('a crown grown from its branch graph: its leaf cards lie on its twigs', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { TreeRenderer } = await import('../src/render/trees.js');
  const kinds = ['oak', 'birch', 'maple', 'pine'];
  const sim = createSimulation({ world: { size: [40, 12, 10], h: 0.25, ground: 'soil' }, weather: { ambient: 15 }, objects: kinds.map((species, k) => ({ type: 'tree', params: { species, height: 7, crownRadius: 2.2 }, x: 5 + k * 10, z: 5 })), noFire: true });
  const w = sim.world;
  const R = new TreeRenderer(new THREE.Group());
  R.setWorld(w);
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const it of R.items.filter((q) => !q.grass)) {
    const C = it.crown;
    const twigs = twigsOf(it.t.segs);
    assert.ok(twigs.length > 4, `${it.t.kind}: twigs (${twigs.length})`);
    for (const s of twigs) assert.ok(!s.trunk && !s.dead);
    const I = twigIndex(twigs, 1);
    const dist = (c) => Math.min(...twigs.map((s) => {
      const [q] = closestOnSegment(c, s.a, s.b);
      return Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]);
    }));
    const rest = it.leafMesh.userData.rest;
    let on = 0, all = 0, dCards = 0, dVox = 0;
    for (let j = 0; j < it.leaves.length; j++) {
      const c = w.center(...w.coords(it.leaves[j]));
      const nt = nearestTwig(I, c, 2 * C.reach);
      if (!nt) continue; // (no twig near: the card stays at its voxel)
      dVox += nt.d;
      for (let k = 0; k < it.cards; k++) {
        m.fromArray(rest, (j * it.cards + k) * 16);
        p.setFromMatrixPosition(m);
        const d = dist([p.x, p.y, p.z]);
        all++;
        dCards += d;
        // (on its twig: within its kind's reach, a pine's needle sprays a voxel up or down besides)
        if (d <= C.reach + w.h) on++;
      }
    }
    assert.ok(all > 100, `${it.t.kind}: cards (${all})`);
    assert.ok(on / all > 0.97, `${it.t.kind}: ${on} of ${all} cards on a twig`);
    assert.ok(dCards / all < (dVox / (all / it.cards)) * 0.95, `${it.t.kind}: the cards drawn in to the twigs (${(dCards / all).toFixed(2)} m against the voxels' ${(dVox / (all / it.cards)).toFixed(2)})`);
  }
});

test('the impostor’s view: a direction to its frames, the frame it was pictured from chosen whole', () => {
  const N = IMPOSTOR.frames;
  // round trip on the upper hemisphere
  for (let k = 0; k < 200; k++) {
    const a = (k * 2.39996) % (Math.PI * 2), e = ((k % 17) / 16) * (Math.PI / 2);
    const d = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
    const [u, v] = hemiOctEncode(d);
    assert.ok(Math.abs(u) <= 1 + 1e-9 && Math.abs(v) <= 1 + 1e-9);
    const b = hemiOctDecode(u, v);
    assert.ok(Math.hypot(b[0] - d[0], b[1] - d[1], b[2] - d[2]) < 1e-9, `${d} → ${b}`);
    const F = impostorFrames(d, N);
    assert.equal(F.length, 3);
    assert.ok(Math.abs(F.reduce((s, f) => s + f.w, 0) - 1) < 1e-9);
    for (const f of F) assert.ok(f.w >= -1e-9 && f.i >= 0 && f.j >= 0 && f.i < N && f.j < N);
    // the heaviest frame's direction is near the view (within a cell's diagonal)
    const best = F.reduce((x, y) => (y.w > x.w ? y : x));
    const fd = frameDir(best.i, best.j, N);
    const ang = Math.acos(Math.min(1, fd[0] * d[0] + fd[1] * d[1] + fd[2] * d[2]));
    assert.ok(ang < (Math.PI / (N - 1)) * 1.5, `${ang}`);
  }
  // each frame's own direction: that frame alone
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const F = impostorFrames(frameDir(i, j, N), N);
      const w = F.filter((f) => f.i === i && f.j === j).reduce((s, f) => s + f.w, 0);
      assert.ok(w > 1 - 1e-6, `frame ${i},${j}: ${w}`);
    }
  // below the horizon: as on it; straight down from above: the middle frame
  assert.deepEqual(hemiOctEncode([1, -0.5, 0]), hemiOctEncode([1, 0, 0]));
  const top = impostorFrames([0, 1, 0], N).reduce((x, y) => (y.w > x.w ? y : x));
  assert.deepEqual([top.i, top.j].map((v) => Math.abs(v - (N - 1) / 2) <= 0.5), [true, true]);
  // gridFrames at the square's far edge stays inside
  for (const f of gridFrames(1, 1, N)) assert.ok(f.i <= N - 1 && f.j <= N - 1);
});

test('the impostors’ switch distance by tier: further on the higher tiers, past the cards’ and the bark’s reach', () => {
  let last = Infinity;
  for (const t of QUALITY_LEVELS) {
    const s = impostorSwitch(t);
    assert.ok(s < last, `${t}: ${s}`);
    last = s;
    assert.ok(s > QUALITY_PRESETS[t].leafNear * 2, `${t}: past the full crown (${QUALITY_PRESETS[t].leafNear} m)`);
    assert.ok(s > TIER_SECTIONS.treeDetail[t].bark, `${t}: past the bark's look`);
    // with its hysteresis: on past s, off only a tenth nearer
    assert.equal(onImpostor(s * 1.01, t, false), true);
    assert.equal(onImpostor(s * 0.99, t, false), false);
    assert.equal(onImpostor(s * 0.95, t, true), true);
    assert.equal(onImpostor(s * (1 - IMPOSTOR.hysteresis) * 0.99, t, true), false);
  }
  // age classes and kinds
  assert.equal(ageClassOf('oak', GROWTH.oak.max * 0.2), 'young');
  assert.equal(ageClassOf('oak', GROWTH.oak.max * 0.6), 'grown');
  assert.equal(ageClassOf('oak', GROWTH.oak.max), 'old');
  assert.ok(impostorKind('oak', 10) && !impostorKind('oak', 2) && !impostorKind('shrub', 3));
  const plan = bakePlan();
  assert.equal(plan.length, IMPOSTOR.kinds.length * IMPOSTOR.ageClasses.length);
  for (const e of plan) assert.equal(ageClassOf(e.kind, e.params.height), e.age, `${e.key}: baked within its class`);
});

test('a far tree on its impostor: its batch draws none of its own, the field one quad', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { TreeRenderer } = await import('../src/render/trees.js');
  const sim = createSimulation({ world: { size: [20, 12, 10], h: 0.25, ground: 'soil' }, weather: { ambient: 15 }, objects: [{ type: 'tree', params: { species: 'oak', height: 9, crownRadius: 2.4 }, x: 5, z: 5 }, { type: 'tree', params: { species: 'oak', height: 9, crownRadius: 2.4 }, x: 15, z: 5 }], noFire: true });
  const R = new TreeRenderer(new THREE.Group());
  R.setWorld(sim.world);
  // (an atlas as the bake leaves it, its texture given: no image loaded in node)
  const key = 'oak-' + ageClassOf('oak', 9);
  R.impostors.manifest = { atlases: { [key]: { file: 'x.webp', frames: IMPOSTOR.frames, cell: IMPOSTOR.cell, sizeK: 1.1, centreK: 0.5 } } };
  R.impostors.textures.set(key, new THREE.DataTexture(new Uint8Array(4), 1, 1));
  setCrownTier('medium');
  const near = [5, 4, -20];
  R.update(0, near);
  const leafNear = R.batches[0].leaf.count;
  assert.ok(leafNear > 0 && R.impostors.stats().triangles === 0, 'near: cards, no impostors');
  const far = [5, 4, -impostorSwitch('medium') * 1.5];
  R.update(1, far);
  assert.equal(R.batches[0].leaf.count, 0, 'far: no cards');
  assert.equal(R.batches[0].bark.count, 0, 'far: no bark');
  assert.deepEqual(R.impostors.stats(), { draws: 1, triangles: 4 }, 'two trees, one draw, two triangles each');
  R.update(2, near);
  assert.ok(R.batches[0].leaf.count > 0 && R.impostors.stats().triangles === 0, 'back near: its cards again');
});

test('pasture’s forest at each tier: draws and triangles under the budget', async () => {
  const { expandVegetation } = await import('../src/models/voxelizer.js');
  const { treeCostOf, forestCost } = await import('../src/render/forestCost.js');
  const B = CROWNS.budget;
  const sc = JSON.parse(readFileSync(new URL(`../public/examples/scenes/${B.scene}/${B.scene}.scene.json`, import.meta.url), 'utf8')).scene;
  const objs = expandVegetation(sc.objects, sc.world.h);
  const trees = objs.map((o, k) => [o, k]).filter(([o]) => o.type === 'tree').map(([o, k]) => ({ x: o.x, z: o.z, cost: treeCostOf(o, sc.world.h, k) }));
  assert.ok(trees.length > 20);
  const bench = JSON.parse(readFileSync(new URL('../src/files/rules/lookBench.json', import.meta.url), 'utf8')).shots.find((s) => s.id === B.scene);
  assert.deepEqual(B.camera, bench.camera, 'the bench’s camera');
  let last = Infinity;
  for (const t of QUALITY_LEVELS) {
    const c = forestCost(trees, B.camera, t);
    const L = B.tiers[t];
    assert.ok(c.draws <= L.draws, `${t}: ${c.draws} draws (budget ${L.draws})`);
    assert.ok(c.triangles <= L.triangles, `${t}: ${c.triangles} triangles (budget ${L.triangles})`);
    assert.ok(c.triangles <= last, `${t}: no dearer than the tier above`);
    last = c.triangles;
  }
  // (lowest within budget thanks to the impostors only)
  assert.ok(forestCost(trees, B.camera, 'lowest', { impostors: false }).triangles > B.tiers.lowest.triangles);
});
