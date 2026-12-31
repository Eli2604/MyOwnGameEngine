import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { emitSound } from '../src/ai/perception.js';
import { predatorThreat, courageOf, levelAt, hurtAnimal } from '../src/sim/fear.js';
import { SPECIES } from '../src/files/creatures.js';

/** A meadow with no wind (the tiger comes straight on: the stalk round to downwind is test/animals.test.js's). */
function meadow(objects = [], { size = [80, 8, 40], fire = false } = {}) {
  return createSimulation({ world: { size, h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: !fire, objects });
}
const yAt = (sim, x, z) => sim.ai.floorAt(x, z, 2) ?? 0.25;
const tigerAt = (x, z, o = {}) => ({ type: 'animal', params: { species: 'tiger', hunts: true, hunger: 0.5, range: 10, seed: 1, ...o }, x, z });

/** Step till done() or T s; each(t) before every step. */
function run(sim, T, each, done) {
  for (let t = 0; t < T; t += sim.dt) {
    each?.(t);
    sim.step(sim.dt);
    if (done?.()) return t;
  }
  return T;
}

test('a predator’s courage: hungrier bolder, hurt less; a shot near it frightens it more than a shout', () => {
  const S = SPECIES.tiger;
  const fed = { hunger: 0.1 }, starving = { hunger: 1 };
  assert.ok(courageOf(starving, S) > courageOf(fed, S) + 0.5);
  const hurt = { hunger: 0.5, health: 340, p: [0, 0, 0] };
  const c0 = courageOf(hurt, S);
  hurtAnimal({ time: 0, events: [] }, hurt, 170);
  assert.ok(courageOf(hurt, S) < c0 - 0.6, 'hurt: less bold');
  // a rifle's crack at 20 m: ~131 dB at it
  assert.ok(Math.abs(levelAt({ p: [20, 0, 0], dB: 157 }, [0, 0, 0]) - 131) < 1);
  const w = { time: 0, noises: [], events: [], enemies: [], heaters: [] };
  const sim = { world: w, stats: { hrr: 0 }, ai: {} };
  const a = { p: [0, 0, 0], hunger: 0.5 };
  emitSound(w, { pos: [20, 0, 0], loudness_dB: 157, kind: 'gunshot' });
  const shot = predatorThreat(sim, a, null, []);
  w.noises = [];
  w.events.push({ type: 'shout', pos: [10, 1.6, 0], time: 0 });
  const shout = predatorThreat(sim, a, null, []);
  assert.ok(shot.score > courageOf(a, S) && shout.score < courageOf(a, S), `shot ${shot.score.toFixed(2)}, shout ${shout.score.toFixed(2)}, courage ${courageOf(a, S).toFixed(2)}`);
});

test('a tiger attacks a man standing in the open', () => {
  const sim = meadow([tigerAt(62, 20)]);
  const w = sim.world;
  const T = w.animals[0];
  const y = yAt(sim, 25, 20);
  const man = { p: [25, y, 20], home: [25, y, 20], health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true, civilian: true };
  w.enemies.push(man);
  let charged = false;
  run(sim, 60, () => (man.p = man.home.slice()), () => {
    charged ||= T.huntPhase === 'charge';
    return man.health < 60 || man.dead;
  });
  assert.ok(charged, 'charged');
  assert.ok(man.health < 60 || man.dead, `bitten (${man.health.toFixed(0)})`);
  assert.ok(!w.events.some((e) => e.type === 'animalScared'), 'nothing scared it');
});

test('a tiger turns away from a man with a torch: backs off snarling, circles, and comes again from another side once it is out', () => {
  const sim = meadow([tigerAt(62, 20)]);
  const w = sim.world;
  const T = w.animals[0];
  const y = yAt(sim, 25, 20);
  const P = { p: [25, y, 20], isPlayer: true, torch: true };
  w.playerHits = [];
  let snarled = false, minD = Infinity, scared = null;
  run(sim, 40, () => (sim.ai.player = P), () => {
    snarled ||= T.anim === 'snarl';
    minD = Math.min(minD, Math.hypot(T.p[0] - P.p[0], T.p[2] - P.p[2]));
    scared ??= T.scared ? { side: Math.atan2(T.p[0] - P.p[0], T.p[2] - P.p[2]) } : null;
    return false;
  });
  const ev = w.events.find((e) => e.type === 'animalScared');
  assert.ok(ev && ev.by === 'torch', `scared by the torch (${ev?.by})`);
  assert.ok(snarled, 'backed off snarling');
  assert.ok(minD > 3, `kept off (${minD.toFixed(1)} m)`);
  assert.ok(!w.playerHits.some((h) => h.weapon === 'bite'), 'no bite');
  // the torch out: it comes on again, from where it has got round to
  P.torch = false;
  let side = null;
  run(sim, 90, () => (sim.ai.player = P), () => {
    if (!T.scared && side == null && (T.huntPhase === 'stalk' || T.huntPhase === 'charge') && (T.tries ?? 0) >= 1) side = Math.atan2(T.p[0] - P.p[0], T.p[2] - P.p[2]);
    return w.playerHits.some((h) => h.weapon === 'bite');
  });
  let dA = Math.abs((side ?? scared.side) - scared.side);
  if (dA > Math.PI) dA = 2 * Math.PI - dA;
  assert.ok(side != null && dA > 0.6, `again from another side (${((dA * 180) / Math.PI).toFixed(0)}°)`);
  assert.ok(w.playerHits.some((h) => h.weapon === 'bite'), 'and bit you');
});

test('a gunshot turns a charging tiger', () => {
  const sim = meadow([tigerAt(62, 20)]);
  const w = sim.world;
  const T = w.animals[0];
  const y = yAt(sim, 25, 20);
  const P = { p: [25, y, 20], isPlayer: true };
  w.playerHits = [];
  run(sim, 40, () => (sim.ai.player = P), () => T.huntPhase === 'charge');
  assert.equal(T.huntPhase, 'charge');
  emitSound(w, { pos: [P.p[0], P.p[1] + 1.5, P.p[2]], loudness_dB: 157, kind: 'gunshot', source: P });
  let maxD = 0;
  run(sim, 6, () => (sim.ai.player = P), () => {
    maxD = Math.max(maxD, Math.hypot(T.p[0] - P.p[0], T.p[2] - P.p[2]));
    return false;
  });
  assert.ok(T.scared || w.events.some((e) => e.type === 'animalScared' && e.by === 'shot'), 'scared by the shot');
  assert.ok(!w.playerHits.some((h) => h.weapon === 'bite'), 'no bite');
});

test('a tiger keeps away from a burning area round a man', () => {
  const sim = meadow([tigerAt(62, 20), { type: 'woodPile', params: { arrangement: 'teepee', logs: 6, logLength: 1, logRadius: 0.08, moisture: 0.08, stones: false }, x: 27, z: 20, y: 'auto', ignite: true }], { fire: true, size: [70, 8, 40] });
  const w = sim.world;
  const T = w.animals[0];
  const y = yAt(sim, 25, 20);
  const P = { p: [25, y, 20], isPlayer: true };
  w.playerHits = [];
  let minD = Infinity;
  run(sim, 30, () => (sim.ai.player = P), () => {
    minD = Math.min(minD, Math.hypot(T.p[0] - P.p[0], T.p[2] - P.p[2]));
    return false;
  });
  const ev = w.events.find((e) => e.type === 'animalScared');
  assert.ok(ev && (ev.by === 'fire' || ev.by === 'flame'), `scared by the fire (${ev?.by})`);
  assert.ok(!w.playerHits.some((h) => h.weapon === 'bite') && minD > 4, `kept off (${minD.toFixed(1)} m)`);
});

test('a soldier who sees a tiger coming at his comrade shoots at it: hurt, it runs', () => {
  const sim = meadow([tigerAt(62, 20)]);
  const w = sim.world;
  const T = w.animals[0];
  const y = yAt(sim, 25, 20);
  const man = { p: [25, y, 20], home: [25, y, 20], health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true, civilian: true };
  const guard = { p: [24, y, 23], home: [24, y, 23], health: 100, yaw: 0, state: 'patrol', side: 'blue', guardCtl: true };
  w.enemies.push(man, guard);
  run(sim, 60, () => {
    man.p = man.home.slice();
    guard.p = guard.home.slice();
  }, () => !!T.scared && T.scared.phase === 'flee');
  assert.ok(w.events.some((e) => e.type === 'shot' && e.by === 'ai'), 'he fired');
  assert.ok(T.hurtT != null || w.events.some((e) => e.type === 'animalScared'), 'it was hit or frightened');
  assert.ok(T.scared, 'it turned');
  assert.ok(man.health > 40, `his comrade lives (${man.health.toFixed(0)})`);
});

test('small animals flee a fire and come out again when it is out', () => {
  const sim = meadow([
    { type: 'animal', params: { species: 'rabbit', count: 3, range: 6, seed: 3 }, x: 30, z: 20 },
    { type: 'animal', params: { species: 'mouse', count: 2, range: 2, seed: 2 }, x: 33, z: 18 },
    { type: 'animal', params: { species: 'pigeon', count: 5, range: 8, seed: 4 }, x: 28, z: 22 },
  ]);
  const w = sim.world;
  run(sim, 2);
  assert.ok(w.animals.every((a) => !a.fear && !a.air), 'at peace');
  const fireAt = [31, yAt(sim, 31, 20) + 0.5, 20];
  const before = w.animals.map((a) => Math.hypot(a.p[0] - fireAt[0], a.p[2] - fireAt[2]));
  // a fire (a flame burning 12 s) among them
  sim.addTorch(fireAt, 30000, 12, 0.4);
  let fled = new Set(), hidden = new Set(), flew = new Set();
  run(sim, 10, null, () => {
    for (const a of w.animals) {
      if (a.fear) fled.add(a);
      if (a.hidden) hidden.add(a);
      if (a.air) flew.add(a);
    }
    return false;
  });
  const rabbits = w.animals.filter((a) => a.species === 'rabbit'), mice = w.animals.filter((a) => a.species === 'mouse'), birds = w.animals.filter((a) => a.species === 'pigeon');
  assert.ok(rabbits.every((a) => fled.has(a)), 'the rabbits fled');
  assert.ok(mice.every((a) => hidden.has(a)), 'the mice into their nest');
  assert.ok(birds.every((a) => flew.has(a)), 'the birds lifted off');
  const after = rabbits.map((a) => Math.hypot(a.p[0] - fireAt[0], a.p[2] - fireAt[2]));
  assert.ok(after.every((d, i) => d > 8), `the rabbits away from it (${after.map((d) => d.toFixed(0))} m)`);
  // out (12 s), and quiet a while: they come out again, about their day
  run(sim, 45);
  assert.ok(w.heaters.every((h) => h.until <= w.time), 'the fire is out');
  assert.ok(mice.every((a) => !a.hidden) || mice.some((a) => a.act?.kind === 'nest'), 'the mice out of the nest');
  assert.ok(rabbits.every((a) => !a.fear), 'the rabbits calm again');
  assert.ok(before.length === w.animals.length);
});
