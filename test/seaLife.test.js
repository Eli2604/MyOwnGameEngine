import { test } from 'node:test';
import { reefTerrain } from '../src/world/gen/terrain/reef.js';
import assert from 'node:assert/strict';
import { costOf, budget, budgetScale } from './costBudget.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepSea, waterColumn, bedKind } from '../src/sim/seaLife.js';
import { emitSound } from '../src/ai/perception.js';
import { shoot } from '../src/sim/wounds.js';
const seaLifeModel = (await import('../src/models/fileModel.js')).fileModel('seaLife');
import { seed } from './seed.js';

/**
 * A stretch of reef coast (world/gen/terrain/reef.js reefTerrain, its reef's own life off: land in the north, the shallows with
 * rocks, deep water in the south) and its sea life. The sea life alone is stepped (stepSea) with
 * the world's clock: the rest of the world has nothing to do here.
 */
function reef(params = {}) {
  const sim = createSimulation({
    world: { size: [60, 12, 50], h: 0.4, ground: 'none' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'terrain', params: reefTerrain({ width: 60, depth: 50, seaLevel: 8.5, land: 10, shallows: 16, deep: 7.5, slope: 10, life: 0 }), x: 30, z: 25 },
      { type: 'seaLife', params: { width: 60, depth: 40, kind: 'reef', ...params }, x: 30, z: 30 },
    ],
  });
  stepSea(sim, sim.dt);
  return sim;
}
const run = (sim, T, each) => {
  for (let t = 0; t < T; t += sim.dt) {
    sim.world.time += sim.dt;
    if (each?.(t) === false) return t;
    stepSea(sim, sim.dt);
  }
  return T;
};
/** A spot of water at least `min` deep, nearest to p: { x, z, c }. */
function deepSpot(w, p, min) {
  let best = null;
  for (let z = 1; z < w.size[2]; z += 1)
    for (let x = 1; x < w.size[0]; x += 1) {
      const c = waterColumn(w, x, z);
      if (!c || c.depth < min) continue;
      const d = Math.hypot(x - p[0], z - p[2]);
      if (!best || d < best.d) best = { x, z, c, d };
    }
  return best;
}

test('the model: an area of sea life by its kind (a harbour sparser than a reef)', () => {
  const r = seaLifeModel.build({ width: 60, depth: 60, kind: 'reef' }).seaLife[0];
  const h = seaLifeModel.build({ width: 60, depth: 60, kind: 'harbour' }).seaLife[0];
  assert.ok(r.schools > h.schools && r.coral > 0 && h.coral === 0 && h.sharks === 0, `reef ${r.schools} schools, harbour ${h.schools}`);
});

test('kelp and the other plants are only under water, each on its own bed and depth', () => {
  const sim = reef();
  const w = sim.world;
  const P = w.marine.plants;
  assert.ok(P.kelp.length > 10 && P.seagrass.length > 50 && P.coral.length > 10 && P.wrack.length > 10, `kelp ${P.kelp.length}, seagrass ${P.seagrass.length}, coral ${P.coral.length}, wrack ${P.wrack.length}`);
  for (const k of P.kelp) {
    const c = waterColumn(w, k.p[0], k.p[2]);
    assert.ok(c && c.depth >= 1.6, `kelp in ${c?.depth.toFixed(2)} m of water`);
    assert.ok(Math.abs(k.p[1] - c.bed) < 0.01 && k.p[1] + k.h < c.surface, 'from the bed, under the surface');
  }
  for (const g of P.seagrass) assert.equal(bedKind(waterColumn(w, g.p[0], g.p[2]).mat), 'sand');
  for (const g of P.wrack) assert.equal(bedKind(waterColumn(w, g.p[0], g.p[2]).mat), 'rock');
  for (const k of [...P.coral, ...P.seagrass, ...P.wrack]) assert.ok(waterColumn(w, k.p[0], k.p[2]), 'under water');
  // (none on the land)
  const sea = w.sea.level;
  assert.ok([...P.kelp, ...P.seagrass, ...P.coral, ...P.wrack].every((k) => k.p[1] < sea), 'all below the sea level');
});

test('a shark circles a swimmer, closing in, then bites him', () => {
  const sim = reef({ schools: 0, octopi: 0 });
  const w = sim.world;
  const S = w.marine.sharks[0];
  assert.ok(S, 'a shark');
  const q = deepSpot(w, [S.p[0] + 12, 0, S.p[2]], 4);
  const P = { p: [q.x, q.c.surface - 1.3, q.z], isPlayer: true, swimming: true };
  w.playerHits = [];
  let circled = 0, fin = false, minR = Infinity, bit = false;
  run(sim, 90, () => {
    sim.ai.player = P;
    if (S.mode === 'circle') {
      circled += sim.dt;
      fin ||= S.fin;
      minR = Math.min(minR, S.circ.r);
    }
    bit = w.playerHits.some((h) => h.weapon === 'bite' && h.shark);
    return !bit;
  });
  assert.ok(circled > 4, `circled him (${circled.toFixed(1)} s)`);
  assert.ok(fin, 'its fin up at the surface');
  assert.ok(minR < 4.5, `closing in (${minR.toFixed(1)} m)`);
  assert.ok(bit, 'bit him');
});

test('a hard splash, and a round into the water, drive a circling shark off', () => {
  for (const how of ['splash', 'shot']) {
    const sim = reef({ schools: 0, octopi: 0 });
    const w = sim.world;
    const S = w.marine.sharks[0];
    const q = deepSpot(w, [S.p[0] + 12, 0, S.p[2]], 4);
    const P = { p: [q.x, q.c.surface - 1.3, q.z], isPlayer: true, swimming: true };
    w.playerHits = [];
    // till it circles close
    run(sim, 60, () => {
      sim.ai.player = P;
      return !(S.mode === 'circle' && S.circ.r < 7);
    });
    assert.equal(S.mode, 'circle', how);
    const d0 = Math.hypot(S.p[0] - P.p[0], S.p[2] - P.p[2]);
    if (how === 'splash') emitSound(w, { pos: [P.p[0], q.c.surface, P.p[2]], loudness_dB: 112, kind: 'splash', source: { p: P.p } });
    else {
      // a round from the shore into the water by it
      const from = [P.p[0], q.c.surface + 2, P.p[2] - 4];
      shoot(sim, from, [S.p[0] - from[0], S.p[1] - from[1], S.p[2] - from[2]], { player: null });
    }
    let veered = false, maxD = 0;
    run(sim, 6, () => {
      sim.ai.player = P;
      veered ||= S.mode === 'veer';
      maxD = Math.max(maxD, Math.hypot(S.p[0] - P.p[0], S.p[2] - P.p[2]));
    });
    assert.ok(veered, `${how}: it veered off`);
    assert.ok(maxD > d0 + 8, `${how}: away from him (${d0.toFixed(1)} → ${maxD.toFixed(1)} m)`);
    assert.ok(!w.playerHits.some((h) => h.shark), `${how}: no bite`);
  }
});

test('a school of fish scatters from a swimmer and comes together again', () => {
  // (seeded: the simulation's stream is seeded from Math.random at load, src/sim/rng.js; where the
  // school wanders, and so whether the swimmer gets in among it, changed from run to run)
  seed(1);
  const sim = reef({ sharks: 0, octopi: 0 });
  const w = sim.world;
  const s = w.marine.schools[0];
  assert.ok(s && s.n >= 20, 'a school');
  run(sim, 3);
  assert.ok(s.spread < 1.3, `together (${s.spread.toFixed(2)})`);
  // a swimmer swims at it
  const P = { p: [s.c[0] - 8, s.c[1] - 0.8, s.c[2]], isPlayer: true, swimming: true };
  let maxSpread = 0;
  run(sim, 8, () => {
    const dx = s.c[0] - P.p[0], dz = s.c[2] - P.p[2], L = Math.hypot(dx, dz) || 1;
    if (L > 0.5) P.p = [P.p[0] + (dx / L) * 1.6 * sim.dt, s.c[1] - 0.6, P.p[2] + (dz / L) * 1.6 * sim.dt];
    sim.ai.player = P;
    maxSpread = Math.max(maxSpread, s.spread);
  });
  assert.ok(s.scatters >= 1 && maxSpread > 2, `scattered (spread ${maxSpread.toFixed(2)})`);
  // he swims off: they come together again
  sim.ai.player = null;
  run(sim, 25);
  assert.ok(s.spread < 1.4, `together again (${s.spread.toFixed(2)})`);
});

test('an octopus on the rocks, its colour gone to the bed, jets away in a cloud of ink when disturbed', () => {
  const sim = reef({ sharks: 0, schools: 0, octopi: 1 });
  const w = sim.world;
  const o = w.marine.octopi[0];
  w.marine.inks.length = 0;
  run(sim, 6);
  assert.ok(o.camo > 0.9 && o.mode !== 'jet', `blending in (camo ${o.camo.toFixed(2)})`);
  const at = o.p.slice();
  const c = waterColumn(w, at[0], at[2]);
  // a diver comes down to it
  const P = { p: [at[0] + 6, Math.max(c.bed, c.surface - 1.3), at[2]], isPlayer: true, swimming: c.depth > 1.3, submerged: 1 };
  let jetted = false;
  run(sim, 8, () => {
    if (Math.hypot(P.p[0] - at[0], P.p[2] - at[2]) > 1) P.p[0] -= 1.2 * sim.dt;
    P.p[1] = Math.max(c.bed + 0.6, P.p[1] - 0.8 * sim.dt);
    sim.ai.player = P;
    jetted ||= o.mode === 'jet';
  });
  assert.ok(jetted, 'jetted');
  assert.ok(w.marine.inks.some((k) => Math.hypot(k.p[0] - at[0], k.p[2] - at[2]) < 2.5), 'ink where it was');
  assert.ok(Math.hypot(o.p[0] - at[0], o.p[2] - at[2]) > 2.5, `away (${Math.hypot(o.p[0] - at[0], o.p[2] - at[2]).toFixed(1)} m)`);
  sim.ai.player = null;
  run(sim, 10);
  assert.ok(o.camo > 0.8, 'pale to the bed again');
});

test('the cost: the reef’s sea life a step, with you and the camera on it', () => {
  const sim = reef();
  const w = sim.world;
  const s = w.marine.schools[0];
  w.eye = [s.c[0], s.c[1] + 3, s.c[2] - 10];
  run(sim, 2);
  // (the best of rounds of 120 steps, against the budget on the machine as it is now: test/costBudget.js)
  const ms = costOf(() => run(sim, 120 * sim.dt), { rounds: 5 }) / 120;
  const fish = w.marine.schools.reduce((a, q) => a + q.n, 0);
  assert.ok(ms < budget(1.0), `${ms.toFixed(3)} ms (budget ${budget(1.0).toFixed(2)}, ×${budgetScale().toFixed(2)} the idle machine's) a step for ${fish} fish in ${w.marine.schools.length} schools, ${w.marine.sharks.length} shark, ${w.marine.octopi.length} octopuses`);
});

test('a near-only area’s life: its files asked for and waited on from the start, each read once (FEAT-223: the reef and the harbour said ready, then files: false when the eye came near)', async () => {
  const THREE = await import('three');
  const { seaFilesWanted } = await import('../src/sim/seaFiles.js');
  const { SeaLifeRenderer, SEA_CREATURES_FIGURE } = await import('../src/render/seaLife.js');
  const { CetaceanRenderer, cetaceanLook } = await import('../src/render/cetaceans.js');
  const { FISH_FIGURE } = await import('../src/render/fishLook.js');
  const { partFigureSettled } = await import('../src/objects/figureCache.js');
  const { figureFile } = await import('../src/objects/figureFile.js');
  const { fileModel } = await import('../src/render/fileModels.js');
  // a painted reef far from the eye: nothing laid out yet (sim/seaLife.js spawnNear), its areas known
  const w = { seaSpawns: [{ kind: 'reef', box: [0, 0, 40, 40], near: 30, schools: 2, crabs: 3, dolphins: 2 }] };
  assert.deepEqual(seaFilesWanted(w), { fish: true, creatures: true, dolphins: true, whales: false });
  const sea = new SeaLifeRenderer(new THREE.Group()), cet = new CetaceanRenderer(new THREE.Group());
  assert.equal(sea.filesReady(w), true, 'node reads the figures at once');
  assert.ok(partFigureSettled(FISH_FIGURE) && partFigureSettled(SEA_CREATURES_FIGURE), 'asked for before the life is laid');
  assert.equal(cet.filesReady(w), false, 'the dolphin’s look asked for and waited on, none laid yet');
  // asked again and again (every frame, each status): one read
  assert.equal(cetaceanLook('dolphin'), cetaceanLook('dolphin'), 'one load of the look');
  await cetaceanLook('dolphin');
  assert.equal(cet.filesReady(w), true, 'in');
  assert.equal(fileModel('creatures/sea/dolphin'), fileModel('creatures/sea/dolphin'), 'one read of its model');
  assert.equal(figureFile(FISH_FIGURE), figureFile(FISH_FIGURE), 'one read of the fish figure');
  // a world without sea areas waits on none of them
  assert.equal(cet.filesReady({}), true);
  assert.equal(sea.filesReady({}), true);
});
