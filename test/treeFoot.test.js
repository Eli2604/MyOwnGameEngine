import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, createSimulation } from '../src/sim/createSimulation.js';
import { grownSize } from '../src/sim/treeKinds.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { regroundTerrain } from '../src/world/gen/terrain/terrainRebuild.js';
import { groundSampler } from '../src/editor/terrainMode.js';
import { treeFootOf, groundUnder, liftTrees, setTreesDown } from '../src/models/treeFoot.js';
import { treeRoom } from '../src/models/voxelizer.js';
import { MAT } from '../src/sim/materials.js';
import { F_FALLING } from '../src/sim/world.js';

/**
 * FEAT-217: a tree grows to its kind's full height (no cap but the world's top, raised for it), its
 * foot stays on the ground as it grows (under another tree's crown too), follows the ground when a
 * brush lowers or raises it, and does not hang in the air when the ground under it goes.
 */
const copy = (o) => JSON.parse(JSON.stringify(o));
const topOf = (t) => Math.max(...t.segs.map((s) => Math.max(s.a[1], s.b[1])));
const treeOf = (w, oi) => w.trees.find((t) => t.owner === oi);

/** Its lowest voxel stands on ground (a solid not of a tree) right under it, nothing of air between. */
function standsOnGround(w, t) {
  const f = treeFootOf(t);
  const cx = Math.floor(f[0] / w.h), cz = Math.floor(f[2] / w.h);
  const trees = new Set(w.trees.map((q) => q.owner));
  // (its lowest voxel in that column)
  let low = 0;
  while (low < w.ny && !(w.mat[w.idx(cx, low, cz)] && w.owner[w.idx(cx, low, cz)] === t.owner)) low++;
  const under = w.idx(cx, low - 1, cz);
  return low >= 1 && !!w.mat[under] && !trees.has(w.owner[under]) && Math.abs(f[1] - groundUnder(w, f[0], f[2])) < w.h * 0.51;
}

test('a tree grows past the old 16 m to its kind’s full height: the world raised for it', () => {
  const g = grownSize('spruce', 400);
  assert.ok(g.height > 30, `a full-grown spruce (${g.height.toFixed(1)} m)`);
  assert.ok(MODELS.tree.params.height.max >= 50, 'the tree’s height not held at 16 m');
  const sc = {
    world: { size: [16, 12, 16], h: 0.5, ground: 'soil' },
    objects: [{ type: 'tree', params: { species: 'spruce', height: +g.height.toFixed(2), crownRadius: +g.crownRadius.toFixed(2), trunkRadius: +g.trunkRadius.toFixed(3), seed: 3 }, x: 8, z: 8, y: 'auto' }],
  };
  const w = buildWorld(sc).world;
  const t = treeOf(w, 0);
  assert.ok(w.size[1] > g.height, `the world’s top raised to ${w.size[1]} m`);
  assert.equal(w.treeRoom.cut, false);
  assert.ok(topOf(t) > 0.9 * g.height, `its top at ${topOf(t).toFixed(1)} m`);
  // its voxels up there, not cut at the old top
  let hi = 0;
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i] && w.owner[i] === 0) hi = Math.max(hi, Math.floor(i / w.nx) % w.ny);
  assert.ok(hi * w.h > 0.9 * g.height, `its voxels up to ${(hi * w.h).toFixed(1)} m`);
  assert.ok(standsOnGround(w, t), 'on the ground');
  // (a scene that says so keeps its size; the room has a limit, said when a tree is past it)
  assert.equal(buildWorld({ ...sc, world: { ...sc.world, fitTrees: false } }).world.size[1], 12);
  const big = treeRoom({ size: [400, 10, 400], h: 0.25 }, sc.objects);
  assert.ok(big.size[1] < g.height && big.cut, 'a huge world raised only within the budget, and the cut said');
});

test('its foot stays on the ground as it grows, under another tree’s crown too (the wildlife copse)', () => {
  for (const age of [8, 25, 60, 200]) {
    const g = grownSize('oak', age);
    const sc = {
      world: { size: [24, 10, 24], h: 0.25, ground: 'grass' },
      objects: [
        // a big tree first, its crown over the spot where the young one comes
        { type: 'tree', params: { species: 'oak', height: 12, crownRadius: 5, seed: 2 }, x: 12, z: 12, y: 'auto' },
        { type: 'tree', params: { species: 'oak', height: +g.height.toFixed(2), crownRadius: +g.crownRadius.toFixed(2), trunkRadius: +g.trunkRadius.toFixed(3), seed: 5 }, x: 14.5, z: 12, y: 'auto' },
      ],
    };
    const w = buildWorld(sc).world;
    const t = treeOf(w, 1);
    const f = treeFootOf(t);
    assert.ok(f[1] < w.h * 1.6, `age ${age}: its foot at ${f[1].toFixed(2)} m, on the ground layer`);
    assert.ok(standsOnGround(w, t), `age ${age}: on the ground`);
    assert.ok(topOf(t) - f[1] > 0.5 * g.height, `age ${age}: as tall as it has grown (${(topOf(t) - f[1]).toFixed(1)} of ${g.height.toFixed(1)} m)`);
  }
});

/** A terrain with a tree on it (y 'auto') and the scene with a stroke on the terrain. */
const TS = {
  world: { size: [20, 10, 20], h: 0.25, ground: 'soil' },
  objects: [
    { type: 'terrain', params: { width: 20, depth: 20, base: 1, surface: 'grass', areas: [] }, x: 10, z: 10 },
    { type: 'tree', params: { species: 'birch', height: 6, crownRadius: 2, seed: 4 }, x: 10, z: 10, y: 'auto' },
  ],
};
function strokeAt(w, sc, tool) {
  const o = sc.objects[0];
  const before = copy(o.params);
  const p = resolveParams(MODELS.terrain, o.params);
  const D = layerFor(p);
  applyStroke(D, { tool, points: [[0, 0]], radius: 2.5, strength: 1.5, falloff: 0.3 }, groundSampler(terrainField(p, w.h)));
  o.params.layer = encodeLayer(D);
  return regroundTerrain(w, w.objectTree[0].rec === o ? o : { ...w.objectTree[0].rec, params: o.params }, 0, before, { nOwn: 2 });
}

test('a brush lowering or raising the ground under a tree: the tree follows it, as a whole rebuild puts it', () => {
  for (const tool of ['lower', 'raise']) {
    const sc = copy(TS);
    const w = buildWorld(sc).world;
    const f0 = treeFootOf(treeOf(w, 1))[1];
    assert.ok(standsOnGround(w, treeOf(w, 1)), `${tool}: on the ground first`);
    const r = strokeAt(w, sc, tool);
    assert.ok(r.ok, `${tool}: laid in part (${r.why ?? ''})`);
    const t = treeOf(w, 1);
    const f1 = treeFootOf(t)[1];
    assert.ok(tool === 'lower' ? f1 < f0 - 0.2 : f1 > f0 + 0.2, `${tool}: its foot from ${f0} to ${f1}`);
    assert.ok(r.trees?.some((q) => q.owner === 1 && q.dy), `${tool}: said moved`);
    assert.ok(standsOnGround(w, t), `${tool}: on the ground after`);
    // as the whole scene built again puts it
    const W = buildWorld(sc).world;
    assert.ok(Math.abs(treeFootOf(treeOf(W, 1))[1] - f1) < w.h * 0.51, `${tool}: where a rebuild puts it (${treeFootOf(treeOf(W, 1))[1]} vs ${f1})`);
    assert.equal(w.origins[1][1], W.origins[1][1], `${tool}: its origin too`);
  }
});

test('the ground under a tree gone: it does not hang in the air', () => {
  // (in the editor: a stroke with no ground left under it at all, no ground layer: the tree taken away)
  const sc = copy(TS);
  sc.world.ground = 'none';
  const w = buildWorld(sc).world;
  assert.ok(treeOf(w, 1), 'a tree first');
  // the terrain's voxels in its column and round it cleared, as a pit dug through everything
  const f = treeFootOf(treeOf(w, 1));
  const cx = Math.floor(f[0] / w.h), cz = Math.floor(f[2] / w.h);
  for (let z = cz - 6; z <= cz + 6; z++)
    for (let x = cx - 6; x <= cx + 6; x++)
      for (let y = 0; y < w.ny; y++) {
        const i = w.idx(x, y, z);
        if (w.mat[i] && w.owner[i] === 0) w.clearVoxel(i);
      }
  assert.equal(groundUnder(w, f[0], f[2]), null, 'nothing under it');
  const r = setTreesDown(w, liftTrees(w, [cx, cz, cx, cz]));
  assert.deepEqual(r, [{ owner: 1, removed: true }], 'taken away');
  assert.equal(treeOf(w, 1), undefined);
  let left = 0;
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i] && w.owner[i] === 1) left++;
  assert.equal(left, 0, 'none of its voxels left hanging');
  // (in the running world: what held it gone, its voxels let go and fall: sim/simulation.js checkSupport)
  const sim = createSimulation(copy(TS));
  const W = sim.world;
  const g = treeFootOf(treeOf(W, 1));
  const gx = Math.floor(g[0] / W.h), gz = Math.floor(g[2] / W.h);
  for (let z = gz - 6; z <= gz + 6; z++)
    for (let x = gx - 6; x <= gx + 6; x++)
      for (let y = 1; y < W.ny; y++) {
        const i = W.idx(x, y, z);
        if (W.mat[i] && W.owner[i] === 0) W.clearVoxel(i);
      }
  for (let k = 0; k < 30; k++) sim.step();
  let falling = 0, still = 0;
  for (let i = 0; i < W.mat.length; i++) {
    if (!W.mat[i] || W.owner[i] !== 1) continue;
    if (W.flags[i] & F_FALLING) falling++;
    else if (Math.floor(i / W.nx) % W.ny > Math.round(g[1] / W.h) + 2) still++;
  }
  void MAT;
  assert.ok(falling > 0 || still === 0, `its voxels fall (${falling} falling, ${still} still up)`);
});
