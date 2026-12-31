import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { insectWeather, seasonOf, INSECT_TIERS } from '../src/sim/insects.js';
import { emitSound } from '../src/ai/perception.js';
import { MODELS } from '../src/models/index.js';
// (the village props a model file since FEAT-486, WP-AUDITPORT5)
const villageProp = MODELS.villageProp;
import { TIER_SECTIONS, QUALITY_LEVELS } from '../src/render/quality.js';

const SUMMER = { windSpeed: 1, ambient: 24, season: 'summer', time: 11, rain: 0, sunshine: 1 };
const FLOWERS = { type: 'vegetation', params: { shape: 'ellipse', width: 12, depth: 8, trees: 'none', shrubs: 0, flowers: 4, flowerColor: 'mixed', vegSeed: 3 }, x: 10, z: 10 };
const HIVE = { type: 'villageProp', params: { kind: 'hive', count: 1, seed: 1 }, x: 19, z: 10, rotation: -90 };
const DUNG = { type: 'villageProp', params: { kind: 'dung', length: 1.6, seed: 2 }, x: 26, z: 16 };
const COW = { type: 'animal', params: { species: 'cattle', count: 1, range: 2, seed: 8 }, x: 26, z: 6 };

function meadow(objects, weather = {}) {
  return createSimulation({ world: { size: [34, 8, 22], h: 0.25, ground: 'grass' }, weather: { ...SUMMER, ...weather }, noFire: true, objects });
}
const run = (sim, s) => {
  for (let t = 0; t < s; t += sim.dt) sim.step(sim.dt);
  return sim.world.insects;
};

test('the props: a hive’s skeps and their entrances, a dung heap', () => {
  const h = villageProp.build({ kind: 'hive', count: 3, seed: 1 }, { h: 0.1 });
  const L = h.props[0].params.layout;
  assert.equal(L.entrances.length, 3);
  for (const e of L.entrances) assert.ok(e[2] > 0.2 && e[1] > 0.4, 'at the foot of each skep’s front (+z), on the bench');
  assert.ok(h.prims.some((p) => p.material === 'twigs'), 'the skeps of straw (they burn)');
  const d = villageProp.build({ kind: 'dung', length: 2, seed: 2 }, { h: 0.1 });
  assert.equal(d.prims[0].material, 'soil');
});

test('the season by the weather or its day; the day’s share of the bees and the flies', () => {
  assert.equal(seasonOf({ season: 'winter' }), 'winter');
  assert.equal(seasonOf({ day: 200 }), 'summer');
  assert.equal(seasonOf({ day: 200, latitude: -33 }), 'winter');
  const at = (W) => insectWeather({ weather: { ...SUMMER, ...W }, world: { time: 0 } });
  assert.equal(at({}).bees, 1);
  assert.equal(at({ season: 'winter', ambient: -2 }).bees, 0, 'none in winter');
  assert.equal(at({ ambient: 7 }).bees, 0, 'none in the cold');
  assert.equal(at({ rain: 2 }).bees, 0, 'none in rain');
  assert.equal(at({ windSpeed: 10 }).bees, 0, 'none in a strong wind');
  assert.ok(at({ windSpeed: 6 }).bees < 0.7, 'fewer in a breeze');
  assert.equal(at({ time: 23 }).bees, 0, 'none at night');
  const dusk = at({ time: 19.6 }).bees;
  assert.ok(dusk > 0 && dusk < 0.8, `fewer as the sun sinks (${dusk.toFixed(2)})`);
  assert.ok(at({ ambient: 33 }).flies > at({ ambient: 21 }).flies * 1.3, 'more flies in the heat');
  assert.equal(at({ rain: 3 }).flying, 0, 'flies sit in the rain');
});

test('bees go from the hive to the flowers, flower to flower, and come home', () => {
  const sim = meadow([FLOWERS, HIVE]);
  const I = run(sim, 40);
  assert.equal(I.colonies.length, 1);
  const C = I.colonies[0];
  assert.ok(C.want > 20, `a summer day: most foragers out (${C.want})`);
  assert.ok(I.visits > 60, `flowers visited (${I.visits})`);
  assert.ok(I.homecomings > 5, `bees home again (${I.homecomings})`);
  // (the feeding ones on a flower's head)
  const F = sim.world.flowers;
  const feeding = I.bees.filter((b) => b.st === 'feed');
  assert.ok(feeding.length > 3);
  for (const b of feeding) assert.ok(Math.hypot(b.p[0] - F[b.f].p[0], b.p[2] - F[b.f].p[2]) < 0.05, 'on its flower');
  // (within its reach of the hive)
  for (const b of I.bees) assert.ok(Math.hypot(b.p[0] - C.p[0], b.p[2] - C.p[2]) < 50);
});

test('none in winter, in rain or at night; the rain sends those out home', () => {
  for (const W of [{ season: 'winter', ambient: -2 }, { rain: 3 }, { time: 23 }]) {
    const I = run(meadow([FLOWERS, HIVE], W), 20);
    assert.equal(I.bees.length, 0, JSON.stringify(W));
    assert.equal(I.visits, 0);
  }
  const sim = meadow([FLOWERS, HIVE]);
  const I = run(sim, 20);
  assert.ok(I.bees.length > 10);
  sim.weather.rain = 4;
  run(sim, 30);
  assert.equal(I.bees.length, 0, 'all home out of the rain');
});

test('without a hive: bumblebees from a nest by the flowers', () => {
  const I = run(meadow([FLOWERS]), 20);
  assert.ok(I.colonies.length >= 1 && I.colonies.every((c) => c.kind === 'nest'));
  assert.ok(I.bees.length > 0 && I.bees.every((b) => b.bumble));
});

test('flies gather on the dung, the cattle and the dead; more in the heat; sitting in the rain', () => {
  const dead = { type: 'animal', params: { species: 'sheep', dead: true, seed: 3 }, x: 8, z: 18 };
  const count = (W) => {
    const sim = meadow([DUNG, COW, dead], W);
    const I = run(sim, 100);
    const by = (k) => I.flies.filter((f) => f.h?.kind === k).length;
    return { I, sim, dung: by('dung'), cow: by('cattle'), dead: by('dead') };
  };
  const warm = count({ ambient: 22 });
  assert.ok(warm.dung > 15 && warm.cow > 5 && warm.dead > 5, JSON.stringify({ dung: warm.dung, cow: warm.cow, dead: warm.dead }));
  // (round what they are on: close to the heap)
  const D = warm.I.hosts.find((h) => h.kind === 'dung');
  for (const f of warm.I.flies) if (f.h === D && f.st !== 'scatter') assert.ok(Math.hypot(f.p[0] - D.body.c[0], f.p[2] - D.body.c[2]) < 4.5);
  const hot = count({ ambient: 33 });
  assert.ok(hot.dung > warm.dung * 1.25, `more in the heat (${warm.dung} → ${hot.dung})`);
  const cold = count({ season: 'winter', ambient: -1 });
  assert.equal(cold.I.flies.length, 0, 'none in winter');
  const wet = count({ ambient: 22, rain: 3 });
  const sitting = wet.I.flies.filter((f) => f.st === 'sit').length / wet.I.flies.length;
  assert.ok(sitting > 0.7, `sitting in the rain (${sitting.toFixed(2)})`);
});

test('a cow’s tail swats the flies on her hindquarters: they scatter, now and then one is killed', () => {
  const sim = meadow([COW]);
  const I = run(sim, 60);
  const cow = sim.world.animals[0];
  assert.ok(I.swats > 3, `swats (${I.swats})`);
  assert.ok(I.scatters > 5, `scattered (${I.scatters})`);
  assert.ok(Number.isFinite(cow.tailSwish), 'the tail’s swing for the drawing');
  // (during a swat the swing is wide; at rest a gentle sway)
  let wide = 0;
  for (let t = 0; t < 20; t += sim.dt) {
    sim.step(sim.dt);
    if (Math.abs(cow.tailSwish) > 0.6) wide++;
    else assert.ok(cow.swat || Math.abs(cow.tailSwish) <= 0.26);
  }
  assert.ok(wide > 0);
});

test('a man walking through scatters them; a shot sends the bees home and every fly off; lingering at the hive gets you stung', () => {
  const sim = meadow([FLOWERS, HIVE, DUNG]);
  const I = run(sim, 40);
  const D = I.hosts.find((h) => h.kind === 'dung');
  const before = I.scatters;
  const man = { p: [D.body.c[0] - 3, 0.25, D.body.c[2]], health: 100 };
  sim.ai.player = { p: man.p, isPlayer: true };
  for (let t = 0; t < 2; t += sim.dt) {
    man.p[0] += 1.4 * sim.dt * 1.5;
    sim.step(sim.dt);
  }
  assert.ok(I.scatters > before + 3, `walked through the flies (${I.scatters - before})`);
  // a shot: the bees home, the flies off the heap
  emitSound(sim.world, { pos: [D.body.c[0] + 2, 1, D.body.c[2]], loudness_dB: 150, kind: 'gunshot' });
  sim.step(sim.dt);
  sim.step(sim.dt);
  assert.ok(I.bees.filter((b) => b.st === 'home').length > I.bees.length * 0.8, 'the bees home');
  assert.ok(I.flies.filter((f) => f.st === 'scatter').length > 5, 'the flies scattered');
  // stand at the entrance: roused, the guards come at you and sting
  const C = I.colonies[0];
  man.p[0] = C.p[0] + C.dir[0] * 0.8;
  man.p[2] = C.p[2] + C.dir[1] * 0.8;
  sim.world.playerHits = [];
  run(sim, 20);
  assert.ok(C.angryUntil > 0, 'roused');
  assert.ok(I.stings > 0, `stung (${I.stings})`);
  assert.ok(sim.world.playerHits.some((h) => h.weapon === 'sting'), 'your hits: a sting');
});

test('the tiers: budgets from the best to the lowest; the costs bounded', () => {
  for (const k of ['bees', 'flies', 'near', 'mid', 'sim', 'hz']) {
    const v = QUALITY_LEVELS.map((L) => TIER_SECTIONS.insects[L][k]);
    for (let i = 1; i < v.length; i++) assert.ok(v[i] <= v[i - 1], `${k} falls with the tier`);
  }
  assert.ok(INSECT_TIERS.lowest.near === 0 && INSECT_TIERS.lowest.far === 0, 'lowest: specks only, nothing far');
  // the budget kept, the step cheap (a scene with many of both)
  const sim = meadow([FLOWERS, HIVE, { ...HIVE, x: 20, z: 13 }, DUNG, { ...COW, params: { ...COW.params, count: 4, range: 4 } }], { ambient: 33 });
  for (const tier of ['lowest', 'medium']) {
    sim.world.insectTier = tier;
    const I = run(sim, 15);
    const T = INSECT_TIERS[tier];
    assert.ok(I.bees.length <= T.bees + 6, `${tier}: bees ${I.bees.length} ≤ ${T.bees}`);
    assert.ok(I.flies.length <= T.flies + 10, `${tier}: flies ${I.flies.length} ≤ ${T.flies}`);
  }
  const C = sim.world.insectCost;
  assert.ok(C.mean < 2, `a step ${C.mean.toFixed(3)} ms on average`);
  // far from the eye: none out (counted only)
  sim.world.eye = [3000, 0, 3000];
  const I = run(sim, 10);
  assert.ok(I.colonies.every((c) => c.want === 0) && I.hosts.every((h) => h.want === 0));
});
