// AAA-8 (WP-CROWNS): a forest's crowns each of its own size, shape and lean; a broadleaf's crown as clumps on limbs
// with sky between them; the crown's levels by tier and the impostor's cross-fade; the crown shading itself.
// src/models/crownForm.js, src/models/tree.js, src/render/crowns.js, src/render/forestCost.js, src/render/impostors.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FORM, formOf, clumpKind, scatterSize, shapeOf, crownClumps, leanPoints } from '../src/models/crownForm.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { grownSize } from '../src/models/treeKinds.js';
import { scatter } from '../src/models/vegetation.js';
import { crownBox, crownShade, CROWNS, setCrownTier } from '../src/render/crowns.js';
import { crownLevels } from '../src/render/forestCost.js';
import { impostorFade, impostorSwitch, onImpostor, ageClassOf, IMPOSTOR } from '../src/render/impostors.js';
import { QUALITY_LEVELS } from '../src/render/quality.js';

const rngOf = (seed) => {
  let s = seed * 7919 + 17;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 4294967296);
};
const grow = (species, size, seed, h = 0.25) => MODELS.tree.build(resolveParams(MODELS.tree, { species, ...size, seed }), { h, rng: rngOf(seed), y: 0 });
const leafBalls = (b) => b.prims.filter((q) => q.shape === 'sphere' && q.mode === 'fill' && (q.material === 'leaves' || q.material === 'needles'));
const sd = (a) => {
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length) / m;
};

test('the kinds’ form numbers: in range, every clump kind varied', () => {
  for (const k of Object.keys(FORM.kinds)) {
    const K = formOf(k);
    assert.ok(K.lean >= 0 && K.lean < 0.2 && K.shift >= 0 && K.shift < 0.5, k);
    assert.ok(K.aspect[0] > 0.4 && K.aspect[0] <= K.aspect[1] && K.base[0] <= K.base[1], k);
  }
  for (const k of FORM.clumps.kinds) assert.ok(formOf(k), `${k}: a clump kind is varied`);
  assert.equal(formOf('palm'), null);
  assert.ok(clumpKind('oak') && clumpKind('beech') && !clumpKind('spruce') && !clumpKind('birch'));
  const C = FORM.clumps;
  assert.ok(C.min < C.max && C.spacing >= 1 && C.gap > 0 && C.gap < 0.5 && C.shellIn > 0 && C.shellIn < 1);
});

test('sizes vary within a forest: no two trees of one kind and age alike', () => {
  const v = { trees: 'mix: broadleaf', treeDensity: 4, treeAge: 70, ageSpread: 0, vegSeed: 3 };
  const objs = scatter(v, () => true, [0, 0, 60, 60], (x, z) => ({ x, z })).filter((o) => o.type === 'tree');
  const by = {};
  for (const o of objs) (by[o.params.species] ??= []).push(o.params);
  let kinds = 0;
  for (const [k, L] of Object.entries(by)) {
    if (L.length < 6 || !formOf(k)) continue;
    kinds++;
    // (one age for all: before, every tree of a kind the same height and crown)
    assert.ok(sd(L.map((p) => p.height)) > 0.05, `${k}: heights vary`);
    assert.ok(sd(L.map((p) => p.crownRadius / p.height)) > 0.06, `${k}: crowns broad and narrow`);
  }
  assert.ok(kinds >= 2, 'kinds checked');
  // (the size by the seed alone, within the scatter's ranges)
  for (let s = 1; s < 50; s++) {
    const z = scatterSize('oak', s);
    assert.deepEqual(z, scatterSize('oak', s));
    assert.ok(z.height >= FORM.scatter.height[0] && z.height <= FORM.scatter.height[1] && z.crown >= FORM.scatter.crown[0] && z.crown <= FORM.scatter.crown[1]);
  }
  assert.deepEqual(scatterSize('palm', 5), { height: 1, crown: 1 });
});

test('placed by hand: exactly its kind’s form at rest; scattered (a forest’s, varied): its own lean and shape', () => {
  const g = grownSize('oak', 60);
  const trunkTop = (b) => b.tree.skeleton.filter((q) => q.trunk).reduce((m, q) => (q.b[1] > m[1] ? q.b : m), [0, -1, 0]);
  const off = (b) => Math.hypot(trunkTop(b)[0], trunkTop(b)[2]);
  const placed = [1, 2, 3, 4, 5, 6].map((s) => grow('oak', g, s));
  for (const b of placed) assert.ok(off(b) < 1e-9, 'a placed tree stands straight: no seeded lean');
  const sc = [1, 2, 3, 4, 5, 6].map((s) => grow('oak', { ...g, varied: 1 }, s));
  assert.ok(sc.filter((b) => off(b) > 0.02).length >= 3, 'scattered trees lean their own ways');
  // the params' default is placed; a forest's scatter marks its own
  assert.equal(MODELS.tree.params.varied.value, 0);
  const forest = scatter({ trees: 'mix: broadleaf', treeDensity: 4, treeAge: 70, ageSpread: 0, vegSeed: 3 }, () => true, [0, 0, 40, 40], (x, z) => ({ x, z })).filter((o) => o.type === 'tree');
  assert.ok(forest.length > 5 && forest.every((o) => o.params.varied === 1), 'a forest’s trees are varied');
});

test('a forest’s crowns of their own shape: lean, width and spread by the seed', () => {
  const g = grownSize('beech', 70);
  const shapes = [];
  for (let s = 1; s <= 12; s++) {
    // (a forest's: scattered, varied by its seed; models/vegetation.js marks them)
    const b = grow('beech', { ...g, varied: 1 }, s);
    const L = leafBalls(b);
    const box = crownBox(L.map((q) => q.c));
    shapes.push({ w: box.rh, h: box.rv, top: Math.max(...L.map((q) => q.c[1] + q.r)), base: Math.min(...L.map((q) => q.c[1] - q.r)), cx: box.c[0], cz: box.c[2] });
    // (its stem upright at its foot, its top leaning within the kind's lean: its trunk's top off its foot by ≤ lean × H × (y/H)²)
    const trunk = b.tree.skeleton.filter((q) => q.trunk);
    const t = trunk[trunk.length - 1];
    assert.ok(Math.hypot(t.b[0], t.b[2]) <= Math.tan(formOf('beech').lean) * t.b[1] ** 2 / g.height + 1e-6, `seed ${s}: the stem's lean`);
    assert.ok(Math.hypot(trunk[0].a[0], trunk[0].a[2]) < 1e-9, 'its foot where it stands');
  }
  assert.ok(sd(shapes.map((q) => q.w / q.h)) > 0.06, 'crowns broad and tall');
  assert.ok(sd(shapes.map((q) => q.base)) > 0.06, 'their bases at their own heights');
  assert.ok(shapes.some((q) => Math.hypot(q.cx, q.cz) > 0.4), 'a crown off its stem');
  // (a shape by the rng: the same rng the same shape)
  assert.deepEqual(shapeOf('oak', rngOf(4), 0.5), shapeOf('oak', rngOf(4), 0.5));
});

test('a broadleaf crown is clumps with sky between them, its limbs reaching into them', () => {
  const env = { base: 6, top: 20, radius: 6, shape: 'round', shift: [0, 0] };
  const cl = crownClumps(env, rngOf(9), 0.6);
  assert.ok(cl.length >= FORM.clumps.minClumps && cl.length <= FORM.clumps.maxClumps + 1, `${cl.length} clumps`);
  // (apart: at least spacing × the larger's radius; of their own sizes)
  for (let i = 0; i < cl.length; i++)
    for (let j = i + 1; j < cl.length; j++) {
      const d = Math.hypot(...[0, 1, 2].map((e) => cl[i].c[e] - cl[j].c[e]));
      if (cl[j].c[1] < env.base + (env.top - env.base) * 0.85 || cl[i].c[1] < env.base + (env.top - env.base) * 0.85)
        assert.ok(d >= FORM.clumps.spacing * Math.max(cl[i].r, cl[j].r) - 1e-9 || i === cl.length - 1 || j === cl.length - 1, `clumps ${i}, ${j} ${d.toFixed(2)} m apart`);
    }
  assert.ok(sd(cl.map((q) => q.r)) > 0.08, 'clumps of their own sizes');
  assert.ok(Math.max(...cl.map((q) => q.c[1])) > env.base + (env.top - env.base) * 0.8, 'up to the top');
  assert.ok(Math.min(...cl.map((q) => q.c[1])) < env.base + (env.top - env.base) * 0.35, 'down to its base');
  // a grown oak: rays through its crown, some through sky (holes), most through leaves
  for (const species of ['oak', 'beech', 'maple']) {
    const b = grow(species, grownSize(species, 70), 7);
    const L = leafBalls(b);
    const box = crownBox(L.map((q) => q.c));
    let sky = 0, all = 0;
    for (let u = -0.7; u <= 0.7001; u += 0.1)
      for (let v = -0.7; v <= 0.7001; v += 0.1) {
        // (a ray along x through the crown at (y, z))
        const y = box.c[1] + v * box.rv, z = box.c[2] + u * box.rh;
        all++;
        if (!L.some((q) => Math.hypot(q.c[1] - y, q.c[2] - z) < q.r)) sky++;
      }
    assert.ok(sky / all > 0.1 && sky / all < 0.6, `${species}: ${sky} of ${all} rays through sky`);
    // the limbs reach into the clumps: every leaf ball at the end of a branch or twig
    const ends = b.tree.skeleton.filter((q) => !q.trunk).map((q) => q.b);
    for (const q of L) assert.ok(ends.some((e) => Math.hypot(e[0] - q.c[0], e[1] - q.c[1], e[2] - q.c[2]) < 1e-6), `${species}: a leaf ball on a branch's end`);
    // and the trunk forks into limbs: several branches start at its top
    const trunk = b.tree.skeleton.filter((q) => q.trunk);
    const top = trunk[trunk.length - 1].b;
    const limbs = b.tree.skeleton.filter((q) => !q.trunk && Math.hypot(q.a[0] - top[0], q.a[2] - top[2]) < 0.05 && Math.abs(q.a[1] - top[1]) < 0.6);
    assert.ok(limbs.length >= 3, `${species}: ${limbs.length} limbs from the fork`);
  }
});

test('building is deterministic per seed', () => {
  for (const species of ['oak', 'beech', 'spruce', 'birch']) {
    const g = grownSize(species, 50);
    assert.deepEqual(grow(species, g, 11), grow(species, g, 11), species);
    assert.notDeepEqual(leafBalls(grow(species, g, 11)).map((q) => q.c), leafBalls(grow(species, g, 12)).map((q) => q.c), species);
  }
  assert.deepEqual(crownClumps({ base: 3, top: 10, radius: 3, shape: 'ovoid' }, rngOf(2)), crownClumps({ base: 3, top: 10, radius: 3, shape: 'ovoid' }, rngOf(2)));
});

test('a tree bends its lean’s way: upright at its foot, its top lean × H off; each point once', () => {
  const top = [0, 8, 0], low = [0, 2, 0], foot = [0, 0, 0];
  assert.equal(leanPoints([top, top, low, foot], 0.1, Math.PI / 2, 8), 3);
  assert.ok(Math.abs(top[0]) < 1e-12 && Math.abs(top[2] - Math.tan(0.1) * 8) < 1e-12 && top[1] === 8, 'the top');
  assert.ok(Math.abs(low[2] - Math.tan(0.1) * 8 / 16) < 1e-12, 'a quarter up: a sixteenth as far');
  assert.deepEqual(foot, [0, 0, 0]);
  assert.equal(leanPoints([top], 0, 1, 8), 0);
});

test('the crown shades itself: its middle and underside darker than its sunny top', () => {
  const box = crownBox([[0, 4, 0], [3, 7, 0], [-3, 7, 0], [0, 10, 3], [0, 7, -3]]);
  assert.deepEqual(box.c, [0, 7, 0]);
  const L = CROWNS.light;
  const mid = crownShade([0, 7, 0], box), edge = crownShade([3, 7, 0], box), top = crownShade([0, 10, 0], box), under = crownShade([0, 4, 0], box);
  assert.ok(Math.abs(mid - L.aoMin) < 1e-9, 'the middle at aoMin');
  assert.equal(edge, 1);
  assert.equal(top, 1);
  assert.ok(under < top && Math.abs(under - (1 - L.under)) < 1e-9, 'the underside');
  assert.equal(crownBox([]), null);
});

test('the crown’s levels exist at every tier: cards, fewer cards, impostor dissolving in', () => {
  let last = null;
  for (const t of QUALITY_LEVELS) {
    const V = crownLevels(t);
    assert.ok(V.near > 0 && V.mid[0] === V.near && V.mid[1] === V.far && V.far > V.near * 2 && V.whole > V.far, `${t}: ${JSON.stringify(V)}`);
    assert.ok(V.midShare > 0 && V.midShare < 1, `${t}: fewer cards by the switch`);
    if (last) assert.ok(V.far < last.far && V.near <= last.near, `${t}: nearer on the lower tier`);
    last = V;
    // the fade: none short of the switch, steps up to whole
    const s = impostorSwitch(t);
    assert.equal(impostorFade(s * 0.99, t), 1 / IMPOSTOR.fadeSteps);
    assert.ok(impostorFade(s * 1.01, t) > 0 && impostorFade(s * 1.01, t) < 1);
    assert.equal(impostorFade(V.whole, t), 1);
    let prev = 0;
    for (let d = s; d <= V.whole * 1.2; d += s * 0.01) {
      const f = impostorFade(d, t);
      assert.ok(f >= prev, 'never back');
      prev = f;
    }
    assert.ok(onImpostor(s * 1.01, t));
  }
});

test('a tree in the fade band: its cards and its impostor both; past it the impostor alone', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { TreeRenderer } = await import('../src/render/trees.js');
  const sim = createSimulation({ world: { size: [12, 14, 10], h: 0.25, ground: 'soil' }, weather: { ambient: 15 }, objects: [{ type: 'tree', params: { species: 'oak', height: 9, crownRadius: 2.6 }, x: 6, z: 5 }], noFire: true });
  const R = new TreeRenderer(new THREE.Group());
  R.setWorld(sim.world);
  const key = 'oak-' + ageClassOf('oak', 9);
  R.impostors.manifest = { atlases: { [key]: { file: 'x.webp', frames: IMPOSTOR.frames, cell: IMPOSTOR.cell, sizeK: 1.1, centreK: 0.5 } } };
  R.impostors.textures.set(key, new THREE.DataTexture(new Uint8Array(4), 1, 1));
  setCrownTier('medium');
  const s = impostorSwitch('medium');
  R.update(0, [6, 4, -s * (1 + IMPOSTOR.fade * 0.4)]);
  const m = [...R.impostors.meshes.values()][0];
  assert.ok(R.batches[0].leaf.count > 0, 'in the band: its cards');
  assert.equal(R.impostors.stats().triangles, 2, 'and its impostor');
  const f = m.geometry.attributes.aFade.array[0];
  assert.ok(f > 0 && f < 1, `dissolving in (${f})`);
  R.update(1, [6, 4, -s * (1 + IMPOSTOR.fade) * 1.3]);
  assert.equal(R.batches[0].leaf.count, 0, 'past it: no cards');
  assert.equal(m.geometry.attributes.aFade.array[0], 1, 'the impostor whole');
  // (its cards’ light: darker inside the crown, every card within aoMin..1)
  const it = R.items.find((q) => !q.grass);
  const ao = [...it.ao.slice(0, it.n)];
  assert.ok(Math.min(...ao) >= CROWNS.light.aoMin * (1 - CROWNS.light.under) - 1e-6 && Math.max(...ao) === 1, 'cards shaded within range');
  assert.ok(ao.filter((a) => a < 0.9).length > ao.length * 0.05, 'some cards in the crown’s shade');
});
