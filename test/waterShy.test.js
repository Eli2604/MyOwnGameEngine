import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepAnimals } from '../src/sim/animals.js';
import { emitSound } from '../src/ai/perception.js';
import { SPECIES } from '../src/files/creatures.js';
import { MAT } from '../src/sim/materials.js';
import { depthAt, dryWay, dryGoal, bankSteer } from '../src/sim/waterShy.js';
import { MONKEY, canopyOf, spawnTroop, stepMonkeys } from '../src/sim/monkeys.js';

/**
 * Afraid of water (sim/waterShy.js; PLAN3 BY): a meadow with a river across it
 * (x 28..34, 0.75 m of water over its bed), the animals stepped by themselves.
 */
const RIVER = [28, 34];
function meadow(objects = [], size = [64, 8, 40]) {
  const sim = createSimulation({ world: { size, h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects });
  const w = sim.world;
  // the ground raised three voxels (the grass's own stuff); the river: its bed left down there, 0.75 m of water in it
  const grass = w.mat[w.idx(2, 0, 2)];
  for (let z = 0; z < w.nz; z++)
    for (let x = 0; x < w.nx; x++) {
      const river = x >= Math.round(RIVER[0] / w.h) && x < Math.round(RIVER[1] / w.h);
      for (let y = 1; y <= 3; y++) w.setVoxel(w.idx(x, y, z), river ? MAT.water : grass);
    }
  w.rebuildLists();
  w.updateDerived();
  sim.ai?.invalidate?.();
  return sim;
}
const DT = 0.1;
function run(sim, secs, each) {
  const w = sim.world;
  for (let t = 0; t < secs; t += DT) {
    w.time = (w.time ?? 0) + DT;
    w.noises = (w.noises ?? []).filter((n) => w.time - n.time < 2);
    stepAnimals(sim, DT);
    each?.(t);
  }
}
const depth = (sim, p) => depthAt(sim, p[0], p[2], p[1]).depth;

// (first: alone in its process this is what it costs; after the other tests' worlds the same steps time several times slower)
test('the cost: a flock at the bank a step, bounded', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'sheep', count: 12, range: 14, seed: 3 }, x: 23, z: 20, y: 'auto' }]);
  const w = sim.world;
  run(sim, 2);
  emitSound(w, { pos: [8, 2, 20], loudness_dB: 150, kind: 'gunshot' });
  const N = 300;
  const t0 = performance.now();
  run(sim, N * DT, (t) => {
    if (Math.round(t / DT) % 30 === 0) emitSound(w, { pos: [8, 2, 20], loudness_dB: 150, kind: 'gunshot' });
  });
  const ms = (performance.now() - t0) / N;
  assert.ok(ms < 1.5, `${ms.toFixed(3)} ms a step for 12 sheep fleeing along a river`);
});

test('the river is there: dry banks, water deeper than a paddle between them', () => {
  const sim = meadow();
  assert.equal(depth(sim, [10, 1, 20]), 0);
  assert.ok(depth(sim, [31, 1, 20]) > 0.6, `the river ${depth(sim, [31, 1, 20]).toFixed(2)} m deep`);
  assert.equal(dryWay(sim, [10, 1.5, 20], [20, 1.5, 20], 0.15), true);
  assert.equal(dryWay(sim, [20, 1.5, 20], [40, 1.5, 20], 0.15), false, 'no dry way over it');
  // a goal cast round a spot on the bank: on this side of the water, the way to it dry
  const y = sim.ai.floorAt(26, 20, 3);
  for (let k = 0; k < 40; k++) {
    const g = dryGoal(sim, [26, y, 20], [27, y, 20], 2, 12, 0.15);
    if (g) assert.ok(g[0] < RIVER[0] + 0.3 && depth(sim, g) <= 0.15, `a dry goal (${g[0].toFixed(1)})`);
  }
  // steered at the water: turned along the bank; the side kept
  const a = { p: [27.3, y, 20] };
  const st = bankSteer(sim, a, [1, 0], 0.15, 1.5);
  assert.ok(st.wet && !st.stuck && Math.abs(st.dir[0]) < 0.6, `along the bank (${st.dir.map((q) => q.toFixed(2))})`);
  const side = a.bankSide;
  assert.equal(bankSteer(sim, a, [1, 0], 0.15, 1.5).dir[1] > 0, st.dir[1] > 0);
  assert.equal(a.bankSide, side);
});

test('the species: the water-shy say how deep; what swims does not', () => {
  for (const sp of ['cat', 'rabbit', 'squirrel', 'mouse', 'sheep', 'lion', 'leopard']) assert.ok(SPECIES[sp].waterShy > 0 && SPECIES[sp].waterShy < 0.5, sp);
  for (const sp of ['tiger', 'deer', 'horse', 'elephant', 'boar', 'fox']) assert.equal(SPECIES[sp].waterShy, undefined, sp);
  for (const S of Object.values(MONKEY.species)) assert.ok(S.waterShy > 0 && S.waterShy < 0.2);
});

test('sheep by a river: their days keep them dry; frightened at it they flee along the bank, not through it', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'sheep', count: 6, range: 14, seed: 3 }, x: 22, z: 20, y: 'auto' }]);
  const w = sim.world;
  run(sim, 1);
  const flock = w.animals.filter((a) => a.species === 'sheep');
  assert.equal(flock.length, 6);
  let wettest = 0;
  const wet = () => {
    for (const a of flock) wettest = Math.max(wettest, depth(sim, a.p));
  };
  run(sim, 90, wet);
  assert.ok(wettest <= SPECIES.sheep.waterShy + 0.05, `grazing: no deeper than a paddle (${wettest.toFixed(2)} m)`);
  for (const a of flock) assert.ok(a.p[0] < RIVER[0] + 0.5, 'on their own bank');
  // a shot from the west: away from it is the river
  const z0 = flock.reduce((s, a) => s + a.p[2], 0) / 6;
  let along = 0, calls = 0;
  const at0 = flock.map((a) => a.p.slice());
  emitSound(w, { pos: [8, 2, z0], loudness_dB: 150, kind: 'gunshot' });
  run(sim, 14, (t) => {
    wet();
    if (t < 6 && Math.round(t / DT) % 20 === 0) emitSound(w, { pos: [8, 2, z0], loudness_dB: 150, kind: 'gunshot' });
  });
  flock.forEach((a, k) => (along = Math.max(along, Math.abs(a.p[2] - at0[k][2]))));
  for (const a of flock) {
    calls += a.bankCalls ?? 0;
    assert.ok(a.p[0] < RIVER[0] + 0.5, `not over the river (x ${a.p[0].toFixed(1)})`);
    assert.ok(a.p.every(Number.isFinite));
  }
  assert.ok(wettest <= SPECIES.sheep.waterShy + 0.05, `fleeing: still dry (${wettest.toFixed(2)} m)`);
  assert.ok(along > 3, `along the bank (${along.toFixed(1)} m)`);
  assert.ok(calls >= 1 && w.events.some((e) => e.type === 'bankCall'), 'checked at the edge, and called');
});

test('deer swim it: frightened at the river they go through', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'deer', count: 4, range: 10, seed: 2 }, x: 23, z: 20, y: 'auto' }]);
  const w = sim.world;
  run(sim, 1);
  let through = 0;
  run(sim, 25, (t) => {
    if (t < 12 && Math.round(t / DT) % 20 === 0) emitSound(w, { pos: [8, 2, 20], loudness_dB: 150, kind: 'gunshot' });
    for (const a of w.animals) if (depth(sim, a.p) > 0.3 || a.p[0] > RIVER[1]) through++;
  });
  assert.ok(through > 0, 'into the water, or over it');
});

test('monkeys: no way on the ground over the river, no foot in the water; the troop keeps its bank', () => {
  // (a pair facing each other over the river within the ground's 9 m: its way cut. Before AAA-8 the count was met by
  // chance: a way on the dry bank cut by an old oak's low branch)
  const trees = [[18, 14], [22, 20], [19, 25], [25, 16], [26.5, 23], [39, 15], [41, 21], [38, 26], [35, 23]];
  const sim = meadow(trees.map(([x, z], k) => ({ type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2.2, seed: k + 1 }, x, z, y: 'auto' })));
  const w = sim.world;
  const shy = MONKEY.species.macaque.waterShy;
  const T = spawnTroop(sim, { at: [22, 2, 20], species: 'macaque', count: 6, range: 24, seed: 4 });
  const G = T.G;
  const feet = G.nodes.filter((n) => n.kind === 'foot');
  assert.ok(feet.length >= 6 && feet.some((n) => n.p[0] > RIVER[1]) && feet.some((n) => n.p[0] < RIVER[0]), 'trees on both banks');
  assert.ok(G.blocked > 0, `${G.blocked} ways on the ground cut by the river`);
  for (const n of feet)
    for (const e of G.adj[n.id]) {
      if (e.kind !== 'ground') continue;
      const m = G.nodes[e.to];
      assert.ok(n.p[0] < RIVER[0] === m.p[0] < RIVER[0], 'no ground link over the river');
    }
  assert.ok(feet.some((n) => n.bank), 'a foot on the bank looks over the water');
  // (without the fear: the same trees linked over it)
  const G0 = canopyOf(w, [22, 2, 20], 24, (x, z, ref) => sim.ai.floorAt(x, z, ref + 1.5) ?? ref);
  assert.ok(G0.adj.flat().filter((e) => e.kind === 'ground').length > G.adj.flat().filter((e) => e.kind === 'ground').length);
  // their days, a fright among them: on the ground only on dry ground
  let wettest = 0;
  for (let t = 0; t < 120; t += DT) {
    w.time += DT;
    if (Math.abs(t - 60) < DT / 2) T.mode = 'ground', (T.modeUntil = w.time + 30);
    stepMonkeys(sim, DT);
    for (const m of T.members) {
      const g = sim.ai.floorAt(m.p[0], m.p[2], m.p[1] + 0.5) ?? 0;
      if (m.p[1] - g < 0.4) wettest = Math.max(wettest, depth(sim, m.p));
    }
  }
  assert.ok(wettest <= shy + 0.03, `no monkey on the ground in the water (${wettest.toFixed(2)} m)`);
});
