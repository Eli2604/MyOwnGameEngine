import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grownSize, TREE_KINDS } from '../src/models/treeKinds.js';
import { scatter, VEG_MIXES, patchInside } from '../src/models/vegetation.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';

test('trees grow with their age: taller, broader, thicker; towards their kind’s greatest', () => {
  for (const k of ['oak', 'spruce', 'kapok', 'dwarfPine']) {
    const a = grownSize(k, 5), b = grownSize(k, 40), c = grownSize(k, 400);
    assert.ok(a.height < b.height && b.height < c.height, k);
    assert.ok(a.crownRadius < c.crownRadius && a.trunkRadius < c.trunkRadius, k);
  }
  assert.ok(grownSize('kapok', 300).height > 35, 'a rainforest giant');
  assert.ok(grownSize('dwarfPine', 300).height < 4, 'krummholz stays low');
  assert.ok(TREE_KINDS.treeFern && TREE_KINDS.larch && TREE_KINDS.juniper);
});

test('the scatter: as many as the density says, inside the outline, of its kinds, the same each time', () => {
  const inside = patchInside({ shape: 'rectangle', width: 40, depth: 30 });
  const box = [-20, -15, 20, 15];
  const at = (x, z) => ({ x, z });
  const v = { trees: 'mix: conifers', treeDensity: 4, treeAge: 30, flowers: 1, stones: 2, stoneSize: 0.5, vegSeed: 3 };
  const out = scatter(v, inside, box, at);
  const trees = out.filter((o) => o.type === 'tree');
  assert.ok(Math.abs(trees.length - 48) < 12, `~48 trees on 1200 m² at 4 per 100 m² (${trees.length})`);
  for (const t of trees) {
    assert.ok(Math.abs(t.x) <= 20 && Math.abs(t.z) <= 15);
    assert.ok(VEG_MIXES.conifers.some(([k]) => k === t.params.species), t.params.species);
  }
  assert.ok(out.filter((o) => o.type === 'boulder').length > 10, 'stones');
  const bed = out.find((o) => o.type === 'flowerBed');
  assert.ok(Math.abs(bed.params.points.length - 1200) < 60, 'a flower a m²');
  assert.deepEqual(scatter(v, inside, box, at), out, 'the same scatter for the same seed');
  // an older stand is taller
  const old = scatter({ ...v, treeAge: 120, ageSpread: 0 }, inside, box, at).filter((o) => o.type === 'tree');
  const young = scatter({ ...v, treeAge: 10, ageSpread: 0 }, inside, box, at).filter((o) => o.type === 'tree');
  const mean = (L) => L.reduce((s, o) => s + o.params.height, 0) / L.length;
  assert.ok(mean(old) > 2 * mean(young));
});

test('a terrain area’s vegetation in a scene: its trees, flowers and stones; the scene’s own objects keep their places', () => {
  const sim = createSimulation({
    world: { size: [40, 14, 30], h: 0.4, ground: 'soil' },
    weather: { windSpeed: 1 },
    objects: [
      { type: 'terrain', params: { width: 40, depth: 30, base: 0.5, surface: 'grass', areas: [{ name: 'Wood', shape: 'ellipse', x: -6, z: 0, width: 20, depth: 18, height: 0, slope: 0, surface: 'grass', trees: 'mix: temperate', treeDensity: 3, treeAge: 25, flowers: 2, flowerColor: 'yellow', stones: 3, vegSeed: 2 }] }, x: 20, z: 15 },
      { type: 'crate', params: { size: 1 }, x: 35, z: 25, y: 'auto' },
    ],
  });
  const w = sim.world;
  assert.equal(w.objectTree[1].rec.type, 'crate', 'its own objects first, as they were');
  assert.ok(w.trees.length > 4, `trees (${w.trees.length})`);
  for (const t of w.trees) assert.ok(VEG_MIXES.temperate.some(([k]) => k === t.kind));
  assert.ok(w.flowers.length > 300, `flowers (${w.flowers.length})`);
  assert.ok(w.flowers.every((f) => f.p[1] > 0.5), 'on the ground');
  let rock = 0;
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i] === MAT.hillRock) rock++;
  assert.ok(rock > 5, 'stones');
});
