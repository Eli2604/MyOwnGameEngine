import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { gaitOf, gaitsOf, smellRange, sense } from '../src/sim/animals.js';
import { emitSound } from '../src/ai/perception.js';
import animalModel from '../src/models/animal.js';

test('their gaits by speed, by species', () => {
  for (const sp of ['cat', 'tiger', 'leopard', 'lion']) {
    const G = gaitsOf(sp);
    assert.deepEqual([0, G.walk, G.trot, G.run].map((v) => gaitOf(sp, v)), ['stand', 'walk', 'trot', 'run'], sp);
  }
  const Q = gaitsOf('squirrel');
  assert.deepEqual([gaitOf('squirrel', Q.walk), gaitOf('squirrel', Q.run)], ['walk', 'bound']);
  const R = gaitsOf('rabbit');
  assert.deepEqual([gaitOf('rabbit', R.walk), gaitOf('rabbit', R.trot), gaitOf('rabbit', R.run)], ['hop', 'hop', 'run']);
  // a tiger runs faster than a house cat
  assert.ok(gaitsOf('tiger').run > gaitsOf('cat').run);
});

test('the model: how many, a tiger’s hunting; no voxels', () => {
  const b = animalModel.build({ species: 'rabbit', count: 5, range: 10 });
  assert.equal(b.prims.length, 0);
  assert.equal(b.animals.length, 5);
  assert.ok(animalModel.build({ species: 'tiger', hunts: true }).animals[0].hunts);
  assert.ok(!animalModel.build({ species: 'cat', hunts: true }).animals[0].hunts, 'a house cat does not hunt men');
  assert.equal(animalModel.build({ species: 'cat', coat: 'ginger' }).animals[0].coat, 'ginger');
});

test('a cat smells a man downwind of him farther than upwind', () => {
  const cat = { p: [0, 0, 0], species: 'cat' };
  const man = { p: [-15, 0, 0] };
  const down = smellRange(cat, man, [4, 0]); // (the wind from him to the cat: +x)
  const up = smellRange(cat, man, [-4, 0]);
  assert.ok(down > 20 && up < 5, `downwind ${down.toFixed(0)} m, upwind ${up.toFixed(0)} m`);
  // (sensed: downwind at 15 m it has him by his smell; upwind it does not)
  const mock = (windDir) => ({ world: { time: 0, noises: [], enemies: [] }, weather: { windSpeed: 4, windDir }, ai: { player: { p: man.p } } });
  assert.equal(sense(mock(0), cat)?.how, 'smell');
  assert.equal(sense(mock(180), cat), null);
});

function meadow(objects = [], weather = { windSpeed: 0 }, size = [70, 12, 40]) {
  return createSimulation({ world: { size, h: 0.25, ground: 'grass' }, weather, noFire: true, objects });
}
const yAt = (sim, x, z) => sim.ai.floorAt(x, z, 2) ?? 0.25;

test('a rabbit flees a man coming close, to cover, zigzagging', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'rabbit' }, x: 30, z: 20 }, { type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2.5, seed: 2 }, x: 48, z: 22, y: 'auto' }]);
  const w = sim.world;
  const r = w.animals[0];
  const y = yAt(sim, 5, 20);
  const P = { p: [5, y, 20], isPlayer: true };
  let fled = false, maxV = 0, turns = 0, lastYaw = null;
  for (let t = 0; t < 22; t += sim.dt) {
    if (P.p[0] < 28) P.p = [P.p[0] + 1.4 * sim.dt, y, 20];
    sim.ai.player = P;
    sim.step(sim.dt);
    if (r.fear) fled = true;
    maxV = Math.max(maxV, r.speed);
    if (r.speed > 3) {
      if (lastYaw != null && Math.abs(r.yaw - lastYaw) > 0.5) turns++;
      lastYaw = r.yaw;
    }
  }
  assert.ok(fled, 'frightened');
  assert.ok(maxV > 6, `ran (${maxV.toFixed(1)} m/s)`);
  assert.ok(turns >= 2, `zigzagging (${turns} turns)`);
  assert.ok(Math.hypot(r.p[0] - P.p[0], r.p[2] - P.p[2]) > 10, `away from him (${r.p.map((v) => v.toFixed(1))})`);
  assert.ok(Math.hypot(r.p[0] - 48, r.p[2] - 22) < 2.5, 'under the tree');
});

test('a squirrel goes up a tree when scared, and sits on a branch', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'squirrel' }, x: 30, z: 20 }, { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 3, seed: 1 }, x: 34, z: 20, y: 'auto' }]);
  const w = sim.world;
  const q = w.animals[0];
  const y0 = yAt(sim, 30, 20);
  const P = { p: [18, y0, 20], isPlayer: true };
  let up = false;
  for (let t = 0; t < 10; t += sim.dt) {
    if (P.p[0] < 26) P.p = [P.p[0] + 1.5 * sim.dt, y0, 20];
    sim.ai.player = P;
    sim.step(sim.dt);
    if (q.anim === 'climb') up = true;
  }
  assert.ok(up, 'it climbed');
  assert.ok(q.p[1] > y0 + 1.5, `up the tree (${q.p[1].toFixed(1)} m)`);
  assert.ok(Math.hypot(q.p[0] - 34, q.p[2] - 20) < 3, 'in the tree');
  assert.ok(['perch', 'cling'].includes(q.tree?.phase), `sitting there (${q.tree?.phase})`);
});

test('a tiger set to hunt stalks a man from downwind, charges, pounces and bites', () => {
  // the wind blows towards -x: the tiger (at x 66) upwind of the man (at x 30) circles round to his west
  const sim = meadow([{ type: 'animal', params: { species: 'tiger', hunts: true }, x: 66, z: 36 }], { windSpeed: 4, windDir: 180 }, [90, 8, 72]);
  const w = sim.world;
  const T = w.animals[0];
  const y = yAt(sim, 30, 36);
  const man = { p: [30, y, 36], home: [30, y, 36], health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true };
  w.enemies.push(man);
  let stalked = false, downwind = null, pounced = false, maxV = 0;
  while (w.time < 200 && !man.dead) {
    sim.step(sim.dt);
    if (T.anim === 'stalk') stalked = true;
    // (where it was when it broke into its charge: downwind of him, west)
    if (T.huntPhase === 'charge' && downwind == null) downwind = T.p[0] < man.p[0] - 3;
    if (T.anim === 'pounce') pounced = true;
    maxV = Math.max(maxV, T.speed);
  }
  assert.ok(stalked, 'stalked him');
  assert.ok(downwind, 'came round downwind of him');
  assert.ok(maxV > 10, `charged (${maxV.toFixed(1)} m/s)`);
  assert.ok(pounced, 'pounced');
  assert.ok(man.dead || man.health < 50, `bitten (${man.health.toFixed(0)})`);
  assert.ok(w.noises.some((n) => n.kind === 'roar'), 'roared as it charged');
});

test('a tiger hunting you bites you (your hits)', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'tiger', hunts: true }, x: 30, z: 20 }]);
  const w = sim.world;
  const y = yAt(sim, 20, 20);
  const P = { p: [20, y, 20], isPlayer: true };
  let bitten = false;
  w.playerHits = [];
  for (let t = 0; t < 20 && !bitten; t += sim.dt) {
    sim.ai.player = P;
    sim.step(sim.dt);
    bitten = w.playerHits.some((h) => h.weapon === 'bite');
  }
  assert.ok(bitten);
});

test('a shot scatters them: the rabbits to cover, the squirrel up its tree, the cat away', () => {
  const sim = meadow([
    { type: 'animal', params: { species: 'rabbit', count: 4, range: 12, seed: 3 }, x: 30, z: 20 },
    { type: 'animal', params: { species: 'squirrel' }, x: 26, z: 18 },
    { type: 'animal', params: { species: 'cat' }, x: 33, z: 22 },
    { type: 'tree', params: { species: 'oak', height: 8, crownRadius: 3, seed: 1 }, x: 22, z: 16, y: 'auto' },
  ]);
  const w = sim.world;
  for (let t = 0; t < 1; t += sim.dt) sim.step(sim.dt);
  const at = [30, yAt(sim, 30, 20), 20];
  const before = w.animals.map((a) => Math.hypot(a.p[0] - at[0], a.p[2] - at[2]));
  assert.ok(w.animals.every((a) => !a.fear && !a.tree), 'at peace');
  emitSound(w, { pos: at, loudness_dB: 157, kind: 'gunshot', source: { p: at } });
  sim.step(sim.dt);
  assert.ok(w.animals.every((a) => a.fear || a.tree), 'all frightened');
  for (let t = 0; t < 4; t += sim.dt) sim.step(sim.dt);
  const after = w.animals.map((a) => Math.hypot(a.p[0] - at[0], a.p[2] - at[2]));
  const moved = after.filter((d, i) => d > before[i] + 1.5 || w.animals[i].tree).length;
  assert.ok(moved >= w.animals.length - 1, `scattered (${moved} of ${w.animals.length})`);
  assert.ok(w.animals.find((a) => a.species === 'squirrel').tree, 'the squirrel up the tree');
});

test('a house cat jumps up onto a crate', () => {
  const sim = meadow([{ type: 'animal', params: { species: 'cat' }, x: 30, z: 20 }, { type: 'crate', params: { size: 0.8 }, x: 32, z: 20, y: 'auto' }]);
  const w = sim.world;
  const c = w.animals[0];
  sim.step(sim.dt);
  const y0 = c.p[1];
  c.act = { kind: 'up', goal: [32, y0 + 0.8, 20], speed: 0.9, then: 'sit', stay: 10, until: w.time + 40 };
  let jumped = false;
  for (let t = 0; t < 8; t += sim.dt) {
    sim.step(sim.dt);
    if (c.anim === 'jump') jumped = true;
  }
  assert.ok(jumped, 'it jumped');
  assert.ok(c.p[1] > y0 + 0.5, `on top (${(c.p[1] - y0).toFixed(2)} m up)`);
});
