import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld } from '../src/sim/createSimulation.js';
import { GROWTH, grownSize, TREE_KINDS } from '../src/models/treeKinds.js';
import { scatter, VEG_MIXES, FORESTS } from '../src/models/vegetation.js';
import { scatterSize } from '../src/models/crownForm.js';
import { expandVegetation, treeRoom } from '../src/models/voxelizer.js';
import { treeFootOf, groundUnder, footGround, TREE_FOOT } from '../src/models/treeFoot.js';
import { overLeaves } from '../src/render/treeOver.js';
import { MATERIALS } from '../src/sim/materials.js';
import { readFileSync } from 'node:fs';

/**
 * FEAT-295: the terrain's own (scattered) trees grow each to its species' heights (models/treeKinds.js GROWTH),
 * none held at one height: not by the scatter, and not by the world's top (a crown past it is drawn there,
 * models/voxelizer.js overTop, render/treeOver.js). FEAT-217's rest: trees in composite objects counted by
 * treeRoom; on a steep slope a trunk's downhill side not in the air.
 */
const box = (w, d) => [-w / 2, -d / 2, w / 2, d / 2];
const all = () => true;
const at = (x, z) => ({ x: x + 50, z: z + 50 });
const LEAF = new Set(['leaves', 'needles']);

test('the scattered trees: each in its species’ range, the old ones near its full height, none at one cap', () => {
  for (const [mix, kinds] of Object.entries(VEG_MIXES)) {
    for (const age of [10, 60, 300]) {
      const v = { trees: 'mix: ' + mix, treeDensity: 8, treeAge: age, ageSpread: 0.5, vegSeed: 7 };
      const trees = scatter(v, all, box(60, 60), at).filter((o) => o.type === 'tree');
      assert.ok(trees.length > 20, `${mix} at ${age}: trees (${trees.length})`);
      // (ages from treeAge × (1 - spread) to treeAge × (1 + spread): VEG_PARAMS ageSpread)
      const lo = Math.max(1, age * 0.5), hi = age * 1.5;
      const tops = {};
      for (const t of trees) {
        const k = t.params.species;
        assert.ok(kinds.some(([n]) => n === k), `${mix}: ${k} is of the mix`);
        const H = t.params.height;
        assert.ok(H <= GROWTH[k].max + 1e-9, `${k} ${H} m within its greatest ${GROWTH[k].max} m`);
        // (each its own size about its age's, AAA-8: × the scatter's range, src/files/rules/crowns.json form.scatter)
        const V = scatterSize(k, t.params.seed).height;
        assert.ok(H >= Math.min(GROWTH[k].max, grownSize(k, lo).height * V) - 0.01 && H <= grownSize(k, hi).height * V + 0.01, `${k} at ${age} y: ${H} m in its range for those ages`);
        tops[k] = Math.max(tops[k] ?? 0, H);
      }
      // an old stand: each of its species near its own full height (not held at one height for all)
      if (age === 300) for (const [k, H] of Object.entries(tops)) assert.ok(H > 0.9 * GROWTH[k].max, `${mix}: the oldest ${k} ${H} m of its ${GROWTH[k].max}`);
    }
  }
  // (every kind a forest plants has its growth in the file)
  for (const F of Object.values(FORESTS)) for (const [k] of VEG_MIXES[F.trees.slice(5)]) assert.ok(GROWTH[k] && TREE_KINDS[k], k);
});

test('pasture’s wood: its trees in their species’ ranges, the tallest past the world’s top it is raised to', () => {
  const sc = JSON.parse(readFileSync(new URL('../public/examples/scenes/pasture/pasture.scene.json', import.meta.url), 'utf8')).scene;
  const objs = expandVegetation(sc.objects, sc.world.h);
  const trees = objs.filter((o) => o.type === 'tree' && o.generated && GROWTH[o.params.species].max > 5);
  assert.ok(trees.length > 20);
  const by = {};
  for (const t of trees) {
    assert.ok(t.params.height <= GROWTH[t.params.species].max, `${t.params.species} ${t.params.height}`);
    by[t.params.species] = Math.max(by[t.params.species] ?? 0, t.params.height);
  }
  // (not all at one height: the species' tallest apart)
  const tops = Object.values(by);
  assert.ok(Math.max(...tops) - Math.min(...tops) > 2, `the species' tallest: ${JSON.stringify(by)}`);
  // its world raised within the budget only (12 → 16.25 m), the tallest still past it: drawn there (next test)
  const room = treeRoom(sc.world, objs);
  assert.ok(room.cut && room.size[1] < room.need, `world ${room.size[1]} m, the tallest to ${room.need.toFixed(1)} m`);
});

/** A tree's drawn crown: its leaf voxels and the leaves past the top (render/trees.js build's) → its top, m. */
function drawnTop(w, t) {
  const leaves = [];
  let spare = -1, hi = -1;
  const yOf = (i) => Math.floor(i / w.nx) % w.ny;
  for (let i = 0; i < w.mat.length; i++) {
    if (!w.mat[i] || w.owner[i] !== t.owner) continue;
    hi = Math.max(hi, yOf(i));
    if (LEAF.has(MATERIALS[w.mat[i]].name)) leaves.push(i);
    else if (spare < 0 || yOf(i) > yOf(spare)) spare = i;
  }
  const over = overLeaves(w, t.over, leaves, spare);
  for (const o of over) assert.ok(o.i >= 0 && w.owner[o.i] === t.owner, 'each tied to a voxel of its own tree');
  return { top: Math.max((hi + 1) * w.h, ...over.map((o) => o.c[1] + w.h / 2)), over: over.length };
}

test('a crown past the world’s top: drawn there, the tree to its full height (not cut flat at the top)', () => {
  const sc = {
    world: { size: [24, 10, 24], h: 0.5, ground: 'grass', fitTrees: false },
    objects: [{ type: 'vegetation', params: { shape: 'ellipse', width: 20, depth: 20, trees: 'mix: broadleaf', treeDensity: 3, treeAge: 200, ageSpread: 0.2, vegSeed: 3 }, x: 12, z: 12 }],
  };
  const w = buildWorld(sc).world;
  assert.equal(w.size[1], 10);
  assert.ok(w.treeRoom.cut, 'the trees reach past the top');
  const tops = [];
  for (const t of w.trees) {
    const foot = treeFootOf(t)[1];
    const { top, over } = drawnTop(w, t);
    const H = Math.max(...t.segs.map((s) => Math.max(s.a[1], s.b[1]))) - foot;
    assert.ok(over > 0, `${t.species}: leaves past the top`);
    assert.ok(top > w.size[1] + 3 && top - foot > 0.8 * H, `${t.species}: drawn to ${top.toFixed(1)} m (its skeleton ${H.toFixed(1)} m over its foot ${foot})`);
    tops.push(top);
  }
  assert.ok(Math.max(...tops) - Math.min(...tops) > 1, `not one height: ${tops.map((v) => v.toFixed(1))}`);
  // (within the world, as it was: a world tall enough has none past its top)
  const W = buildWorld({ ...sc, world: { ...sc.world, size: [24, 40, 24] } }).world;
  assert.ok(W.trees.every((t) => !t.over), 'none past the top of a world tall enough');
});

test('treeRoom counts the trees inside composite objects', () => {
  const ws = { size: [20, 8, 20], h: 0.5 };
  const tree = { type: 'tree', params: { species: 'spruce', height: 20, seed: 2 }, x: 1, z: 0, y: 2 };
  const plain = treeRoom(ws, [{ ...tree, x: 10, z: 10, y: 2 }]);
  const inside = treeRoom(ws, [{ type: 'group', x: 10, z: 10, y: 0, children: [{ type: 'group', x: -1, z: 0, y: 0, children: [tree] }] }]);
  assert.ok(Math.abs(plain.need - 22.5) < 1e-9, `a tree of its own: ${plain.need}`);
  assert.ok(Math.abs(inside.need - plain.need) < 1e-9, `the same tree two groups down: ${inside.need}`);
  assert.equal(inside.size[1], plain.size[1]);
});

test('a tree on a steep slope: its trunk’s downhill side on the ground, not a voxel or two up', () => {
  // a steep hill's side (4 m over 2 m: from 2.75 to 4.75 m out of its middle), trees along it
  const sc = {
    world: { size: [24, 12, 24], h: 0.25, ground: 'soil' },
    objects: [
      { type: 'terrain', params: { width: 24, depth: 24, base: 1, surface: 'grass', edge: 0, areas: [{ name: 'Hill', x: 0, z: 0, width: 10, depth: 10, height: 4, slope: 2.5, noise: 0, surface: 'grass' }] }, x: 12, z: 12 },
      ...[0, 1, 2, 3, 4].map((k) => ({ type: 'tree', params: { species: 'oak', height: 6, crownRadius: 2, trunkRadius: 0.45, seed: 3 + k }, x: 12 + 3.2 + 0.25 * k, z: 12 + (k - 2) * 2.5, y: 'auto' })),
    ],
  };
  const w = buildWorld(sc).world;
  let sloped = 0;
  for (const t of w.trees) {
    const f = treeFootOf(t);
    const cx = Math.floor(f[0] / w.h), cz = Math.floor(f[2] / w.h);
    const n = Math.ceil(0.45 / w.h), reach = (0.45 / w.h + 0.5) ** 2;
    let lo = Infinity, hi = -Infinity;
    for (let dz = -n; dz <= n; dz++)
      for (let dx = -n; dx <= n; dx++) {
        if (dx * dx + dz * dz > reach) continue;
        const g = groundUnder(w, (cx + dx + 0.5) * w.h, (cz + dz + 0.5) * w.h);
        if (g == null) continue;
        lo = Math.min(lo, g);
        hi = Math.max(hi, g);
      }
    if (hi - lo >= w.h) sloped++;
    // (the lowest ground its trunk covers is where it stands: nothing of air under its downhill side)
    assert.ok(Math.abs(f[1] - lo) < w.h * 0.51 || f[1] - lo > TREE_FOOT.maxSink - w.h, `foot ${f[1]} on the lowest ground under it ${lo} (highest ${hi})`);
  }
  assert.ok(sloped >= 3, `trees on the slope (${sloped})`);
  // footGround: the lowest, but not further down than maxSink under the middle (a cliff's edge)
  const col = (x, z) => (x === 5 ? 10 : x === 6 ? 9.75 : x === 4 ? 1 : 10);
  assert.equal(footGround(col, 5, 5, 0.3, 0.25), 10 - Math.floor(TREE_FOOT.maxSink / 0.25) * 0.25);
  assert.equal(footGround(col, 6, 5, 0.1, 0.25), 9.75, 'a thin trunk: its own column');
});
