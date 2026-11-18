import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { foliageAt, SEASON_DAY, rustleOf, crownOf } from '../src/sim/foliage.js';

// a little wood: an oak, an apple, a maple and a pine on grass
function wood(season, windSpeed = 2) {
  const sc = {
    world: { size: [60, 12, 30], h: 0.25, ground: 'grass' },
    weather: { season, windSpeed, windDir: 0 },
    objects: [
      { type: 'tree', params: { species: 'oak', height: 7, crownRadius: 2.6, seed: 1 }, x: 8, z: 8 },
      { type: 'tree', params: { species: 'apple', height: 4, crownRadius: 1.8, seed: 2 }, x: 20, z: 8 },
      { type: 'tree', params: { species: 'maple', height: 6, crownRadius: 2.2, seed: 3 }, x: 8, z: 20 },
      { type: 'tree', params: { species: 'pine', height: 6, crownRadius: 1.4, seed: 4 }, x: 20, z: 20 },
    ],
  };
  return createSimulation(sc);
}
const tree = (sim, kind) => sim.world.trees.find((t) => t.kind === kind);

test('the calendar: bare in winter, fresh in spring, full in summer, turned in autumn; evergreens keep theirs', () => {
  for (const k of ['oak', 'maple', 'birch', 'apple']) {
    assert.ok(foliageAt(k, SEASON_DAY.summer).leaf > 0.95, `${k} full in summer`);
    assert.ok(foliageAt(k, SEASON_DAY.summer).autumn < 0.05);
    assert.ok(foliageAt(k, 330).autumn > 0.8, `${k} turned late autumn`);
  }
  assert.ok(foliageAt('maple', 20).leaf < 0.05, 'a maple bare in winter');
  assert.ok(foliageAt('oak', 20).leaf > 0.1 && foliageAt('oak', 20).leaf < 0.3, 'an oak keeps some dead leaves');
  assert.ok(foliageAt('apple', 120).flower > 0.8, 'an apple in blossom');
  assert.ok(foliageAt('apple', 196).flower === 0);
  assert.deepEqual(foliageAt('pine', 20).leaf, 1);
  // a maple goes red, a birch yellow
  const m = foliageAt('maple', 310).colour, b = foliageAt('birch', 300).colour;
  assert.ok(m[0] > 2 * m[1], 'maple red');
  assert.ok(b[0] > 0.7 && b[1] > 0.6 && b[2] < 0.3, 'birch yellow');
});

test('each tree in the scene follows its kind through the season', () => {
  const sim = wood('winter', 1);
  sim.step(sim.dt);
  assert.ok(tree(sim, 'maple').foliage.leaf < 0.05);
  assert.equal(tree(sim, 'pine').foliage.leaf, 1);
  const spring = wood('spring', 1);
  spring.step(spring.dt);
  assert.ok(tree(spring, 'apple').foliage.flower > 0.5, 'the apple in blossom');
});

test('autumn sheds: a gale strips the turned leaves, they fall and lie round the trees', () => {
  const sim = wood('autumn', 2);
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  const calm = sim.world.litter.shed;
  const before = tree(sim, 'maple').foliage.leaf;
  sim.weather.windSpeed = 15;
  for (let k = 0; k < 60; k++) sim.step(sim.dt);
  const L = sim.world.litter;
  assert.ok(L.shed > calm + 1000, `the gale strips leaves (${calm} → ${L.shed})`);
  assert.ok(tree(sim, 'maple').foliage.leaf < before - 0.05, 'fewer on the maple');
  assert.ok(L.flying.length + L.ground.length > 50);
  // calm again: they come down, near enough the trees, on the ground
  sim.weather.windSpeed = 0;
  for (let k = 0; k < 150; k++) sim.step(sim.dt);
  assert.ok(L.ground.length > 30, `lying (${L.ground.length})`);
  const high = L.ground.filter((q) => q.p[1] > 0.6);
  assert.ok(high.length < L.ground.length * 0.1, `on the ground (${high.length} high: ${high.slice(0, 3).map((q) => q.p.map((v) => v.toFixed(2))).join(' ')})`);
});

test('a green summer tree holds its leaves in a breeze; leaves lying are whirled up by a strong wind', () => {
  const sim = wood('summer', 4);
  for (let k = 0; k < 30; k++) sim.step(sim.dt);
  assert.ok(sim.world.litter.shed < 50, `a breeze takes few (${sim.world.litter.shed})`);
  // lay some dry leaves out and blow
  const L = sim.world.litter;
  for (let i = 0; i < 200; i++) L.ground.push({ p: [12 + (i % 20) * 0.3, 0.26, 12 + Math.floor(i / 20) * 0.3], v: [0, 0, 0], kind: 'leaf', colour: [0.7, 0.4, 0.1], size: 0.07, spin: [0, 0, 0], ph: i, age: 0, wet: 0 });
  sim.weather.windSpeed = 14;
  for (let k = 0; k < 40; k++) sim.step(sim.dt);
  assert.ok((L.whirled ?? 0) > 10, `whirled up (${L.whirled})`);
  // wet leaves stick
  const wet = wood('summer', 14);
  wet.step(wet.dt);
  const W = wet.world.litter;
  for (let i = 0; i < 200; i++) W.ground.push({ p: [12 + (i % 20) * 0.3, 0.26, 12], v: [0, 0, 0], kind: 'leaf', colour: [0.7, 0.4, 0.1], size: 0.07, spin: [0, 0, 0], ph: i, age: 0, wet: 1 });
  for (let k = 0; k < 40; k++) wet.step(wet.dt);
  assert.ok((W.whirled ?? 0) < (L.whirled ?? 0) / 3, `wet ones stick (${W.whirled} vs ${L.whirled})`);
});

test('spring rain and wind beat the apple blossom off: petals', () => {
  const sim = wood('spring', 9);
  sim.weather.rain = 1;
  for (let k = 0; k < 40; k++) sim.step(sim.dt);
  const petals = [...sim.world.litter.flying, ...sim.world.litter.ground].filter((q) => q.kind === 'petal');
  assert.ok(petals.length > 5, `petals (${petals.length})`);
});

test('the rustle: louder near the trees and in the wind', () => {
  const sim = wood('autumn', 3);
  sim.step(sim.dt);
  const c = crownOf(tree(sim, 'oak')).c;
  const near = rustleOf(sim.world, [c[0] + 3, 1.7, c[2]], { windSpeed: 3 });
  const far = rustleOf(sim.world, [29, 1.7, 29], { windSpeed: 3 });
  assert.ok(near.leaves > far.leaves, 'nearer is louder');
  assert.ok(near.autumn > 0.5);
});
