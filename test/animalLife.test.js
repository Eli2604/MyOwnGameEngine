import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { RHYTHMS, dayParts, activityOf, yearOf, songRate, inWindow, levelAt, moodStep, stepAnimalLife, hasMood, LIFE_EVERY } from '../src/sim/animalLife.js';
import { timeOf } from '../src/sim/clock.js';
import { emitSound } from '../src/ai/perception.js';
import { SPECIES } from '../src/files/creatures.js';
import { TIER_SECTIONS, QUALITY_LEVELS } from '../src/render/quality.js';

const W = (o = {}) => ({ windSpeed: 1, ambient: 14, latitude: 52, longitude: 5, clock: 'running', timeSpeed: 1, ...o });
const parts = (o) => dayParts(timeOf({ weather: W(o) }));
function valley(objects, weather = {}, size = [90, 12, 90]) {
  return createSimulation({ world: { size, h: 0.25, ground: 'grass' }, weather: W(weather), noFire: true, objects });
}
const run = (sim, s) => {
  for (let t = 0; t < s; t += sim.dt) sim.step(sim.dt);
};
const DEER = (o = {}) => ({ type: 'animal', params: { species: 'deer', count: 5, range: 10, seed: 4, ...o }, x: 45, z: 45 });
const WOLF = (x, z, o = {}) => ({ type: 'dog', params: { breed: 'wolf', start: 'wild', pack: 'grey', ...o }, x, z });

test('the parts of the day by the sun: dawn, day, dusk, night', () => {
  const dawn = parts({ day: 80, time: 5.5 });
  assert.ok(dawn.dawn > 0.6 && dawn.dusk === 0, `the equinox at 5:30 is dawn (${JSON.stringify(dawn)})`);
  const noon = parts({ day: 172, time: 13 });
  assert.ok(noon.day > 0.99 && noon.night === 0);
  const dusk = parts({ day: 80, time: 18.4 });
  assert.ok(dusk.dusk > 0.5 && dusk.dawn === 0, `18:24 at the equinox is dusk (${dusk.dusk.toFixed(2)})`);
  const night = parts({ day: 355, time: 1 });
  assert.ok(night.night > 0.99);
  assert.deepEqual(dayParts(timeOf({ weather: { season: 'summer' } })).day, 1, 'no clock: midday');
});

test('each species its own day: deer at dawn and dusk, wolves at dusk and night, owls at night, songbirds by day', () => {
  const dawn = parts({ day: 80, time: 5.5 }), noon = parts({ day: 80, time: 12.5 }), night = parts({ day: 80, time: 1 });
  assert.ok(activityOf(RHYTHMS.deer, dawn) > activityOf(RHYTHMS.deer, noon) + 0.4, 'deer: dawn over midday');
  assert.ok(activityOf(RHYTHMS.wolf, night) > activityOf(RHYTHMS.wolf, noon) + 0.4, 'wolves: night over midday');
  assert.ok(activityOf(RHYTHMS.owl, night) > 0.9 && activityOf(RHYTHMS.owl, noon) < 0.05);
  assert.ok(activityOf(RHYTHMS.songbird, noon) > 0.7 && activityOf(RHYTHMS.songbird, night) === 0);
  assert.ok(activityOf(RHYTHMS.bat, noon) === 0 && activityOf(RHYTHMS.bat, night) > 0.8);
  assert.ok(activityOf(RHYTHMS.cattle, noon) > activityOf(RHYTHMS.cattle, night) + 0.5);
  for (const sp of ['owl', 'bat', 'swallow']) assert.ok(SPECIES[sp]?.kind === 'bird', `${sp} a bird`);
});

test('the dawn chorus: songbirds sing most at dawn, none at night', () => {
  const at = (time) => songRate({ weather: W({ day: 80, time }), world: {} });
  assert.ok(at(5.5) > 2 * at(13), `dawn ${at(5.5).toFixed(2)} vs noon ${at(13).toFixed(2)}`);
  assert.equal(at(1), 0);
});

test('the year: the coat, the windows wrapping the new year, the south half a year on', () => {
  const Y = (day, lat = 52) => yearOf({ weather: W({ day, time: 12, latitude: lat }), world: {} });
  assert.ok(Y(20).coat > 0.95, 'January: the full winter coat');
  assert.ok(Y(200).coat < 0.05, 'July: the summer coat');
  assert.ok(Y(120).coat > 0.05 && Y(120).coat < 0.6 && Y(120).moult > 0.2, 'late April: moulting');
  assert.ok(Y(200, -33).coat > 0.95, 'the south: July is winter');
  assert.equal(Y(280).season, 'autumn');
  assert.ok(inWindow(10, [290, 75]) && inWindow(300, [290, 75]) && !inWindow(150, [290, 75]));
  assert.ok(inWindow(270, RHYTHMS.deer.rut), 'the deer rut in late September');
});

test('deer lie up at midday and graze at dawn; their winter coat; stags roar in the rut', () => {
  const sim = valley([DEER()], { day: 270, time: 13 });
  run(sim, 2);
  const D = sim.world.animals;
  assert.ok(D.every((a) => a.life && a.life.active < 0.5));
  const asleep = D.filter((a) => a.asleep).length;
  assert.ok(asleep >= 3, `most lie up at midday (${asleep} of ${D.length})`);
  assert.ok(D.filter((a) => a.asleep).every((a) => a.anim === 'lie'));
  const dawn = valley([DEER()], { day: 270, time: 5.9 });
  run(dawn, 2);
  assert.equal(dawn.world.animals.filter((a) => a.asleep).length, 0, 'none asleep at dawn');
  assert.ok(dawn.world.animals.every((a) => a.life.graze > 0.6), 'dawn: grazing time');
  assert.ok(dawn.world.animals.every((a) => a.life.rut), 'late September: the rut');
  const winter = valley([DEER()], { day: 15, time: 12 });
  run(winter, 1);
  assert.ok(winter.world.coatSeason > 0.9 && winter.world.animals[0].life.coat > 0.9, 'the winter coat');
  // a stag in the rut roars often (its call: an event for the sound)
  const rut = valley([DEER({ count: 3 })], { day: 270, time: 17.6 });
  run(rut, 90);
  const roars = rut.world.events?.filter((e) => e.type === 'wildCall' && e.call === 'roar').length ?? 0;
  assert.ok(roars >= 1, `the stag roars (${roars})`);
});

test('a sleeping deer wakes to a man close or a shot', () => {
  const sim = valley([DEER({ count: 2 })], { day: 172, time: 13 });
  run(sim, 2);
  const a = sim.world.animals.find((x) => x.asleep);
  assert.ok(a, 'one asleep');
  emitSound(sim.world, { pos: [a.p[0] + 20, 1, a.p[2]], loudness_dB: 160, kind: 'gunshot' });
  run(sim, 0.3);
  assert.equal(a.asleep, false, 'a shot wakes it');
  assert.ok(a.fear, 'and it flees');
});

test('hibernation and migration: an adder gone for the winter, a swallow away; back in their season', () => {
  const objs = [{ type: 'animal', params: { species: 'adder', count: 1, range: 3, seed: 2 }, x: 20, z: 20 }, { type: 'animal', params: { species: 'swallow', count: 2, range: 6, seed: 3 }, x: 30, z: 30 }];
  const winter = valley(objs, { day: 20, time: 12 });
  run(winter, 1);
  assert.ok(winter.world.animals.every((a) => a.dormant), JSON.stringify(winter.world.animals.map((a) => [a.species, a.dormant])));
  assert.equal(winter.world.animals.find((a) => a.species === 'adder').dormant, 'hibernate');
  assert.equal(winter.world.animals.find((a) => a.species === 'swallow').dormant, 'away');
  assert.ok(winter.world.animals.every((a) => a.hidden), 'not drawn');
  const summer = valley(objs, { day: 180, time: 12 });
  run(summer, 1);
  assert.ok(summer.world.animals.every((a) => !a.dormant));
});

test('young are born to the hinds in their season, follow their mothers and grow', () => {
  const sim = valley([DEER({ count: 6 })], { day: 160, time: 8 });
  run(sim, 2);
  const young = sim.world.animals.filter((a) => a.young);
  assert.ok(young.length >= 1, `fawns born (${young.length})`);
  for (const y of young) {
    assert.ok(y.mother && !y.mother.male && y.size < 0.6 * (y.mother.size ?? 1));
    assert.ok(sim.world.herds[y.herdKey].members.includes(y), 'one of the herd');
  }
  const n = sim.world.animals.length;
  run(sim, 2);
  assert.equal(sim.world.animals.length, n, 'one a year each');
});

test('wolves: lie up by day, howl together at night, hunt the deer at dusk; the herd flees them', () => {
  const pack = [WOLF(15, 15), WOLF(17, 15), WOLF(15, 17)];
  const day = valley(pack, { day: 172, time: 13 });
  run(day, 3);
  assert.ok(day.world.dogs.every((d) => d.asleep && d.anim === 'lie'), 'asleep at midday');
  const night = valley(pack, { day: 172, time: 0.5 });
  run(night, 8);
  const howls = night.world.events.filter((e) => e.type === 'wildCall' && e.call === 'howl').length;
  assert.ok(howls >= 3, `the pack howls together (${howls})`);
  assert.ok(night.world.noises.some((n) => n.kind === 'howl') || howls, 'heard');
  const dusk = valley([...pack, DEER({ count: 4 })], { day: 172, time: 21.9 });
  run(dusk, 25);
  const D = dusk.world.dogs;
  assert.ok(D.some((d) => d.hunting), 'they hunt at dusk');
  assert.ok(dusk.world.animals.some((a) => a.fear), 'the deer run');
});

test('wolves keep off from a man', () => {
  const sim = valley([WOLF(40, 40)], { day: 172, time: 0.5 });
  run(sim, 1);
  const d = sim.world.dogs[0];
  sim.ai.player = { p: [44, d.p[1], 40], yaw: 0, isPlayer: true };
  const d0 = Math.hypot(d.p[0] - 44, d.p[2] - 40);
  run(sim, 3);
  assert.ok(Math.hypot(d.p[0] - 44, d.p[2] - 40) > d0 + 3, 'it went off');
});

test('the moods: ears turn and prick to a sound by its side and loudness; a bang flattens them, tucks the tail', () => {
  const sim = valley([{ type: 'dog', params: { breed: 'shepherd', start: 'pet', side: 'blue' }, x: 30, z: 30 }], { day: 172, time: 10 });
  run(sim, 1);
  const d = sim.world.dogs[0];
  d.yaw = 0; // (facing +z)
  assert.ok(hasMood(d));
  // a soft sound to its right (-x … the right of a creature facing +z is -x)
  emitSound(sim.world, { pos: [d.p[0] - 6, d.p[1] + 1, d.p[2] + 2], loudness_dB: 70, kind: 'sound' });
  const M = d.mood;
  for (let i = 0; i < 20; i++) (sim.world.time += 0.05), moodStep(sim, d, sim.world.time, 0.05), (d.anim = 'stand');
  assert.ok(Math.abs(M.earYaw) > 0.5 && Math.sign(M.earYaw) === Math.sign(Math.atan2(-6, 2)), `the ears to it (${M.earYaw.toFixed(2)})`);
  assert.ok(M.prick > 0.3, `pricked (${M.prick.toFixed(2)})`);
  assert.ok(levelAt({ dB: 70, p: [0, 0, 0] }, [10, 0, 0]) === 50);
  // a bang close: fear, the ears flat, the tail tucked, it cowers
  const sim2 = valley([{ type: 'dog', params: { breed: 'shepherd', start: 'pet', side: 'blue' }, x: 30, z: 30 }], { day: 172, time: 10 });
  run(sim2, 1);
  const d2 = sim2.world.dogs[0];
  emitSound(sim2.world, { pos: [d2.p[0] + 3, d2.p[1] + 1, d2.p[2]], loudness_dB: 150, kind: 'gunshot' });
  run(sim2, 1.5);
  {
  const M = d2.mood, d = d2, sim = sim2;
  assert.ok(M.fear > 0.6 && M.flat > 0.5 && M.tuck > 0.5 && M.tail === 'tuck', JSON.stringify({ fear: M.fear, flat: M.flat, tuck: M.tuck }));
  assert.ok(d.cowerT > sim.world.time);
  }
});

test('the moods: a pet wags at you; a barking dog’s hackles and lips; a cat at bay arched and bushed', () => {
  const sim = valley([{ type: 'dog', params: { breed: 'labrador', start: 'pet', side: 'blue' }, x: 30, z: 30 }], { day: 172, time: 10 });
  run(sim, 1);
  const d = sim.world.dogs[0];
  d.asleep = false;
  d.wokeT = sim.world.time;
  sim.ai.player = { p: [d.p[0] + 2, d.p[1], d.p[2]], yaw: 0, isPlayer: true };
  run(sim, 2);
  assert.ok(d.mood.wag > 0.5 && d.mood.tail === 'wag', `wagging (${d.mood.wag.toFixed(2)})`);
  const g = { breed: 'shepherd', p: [10, 0, 10], yaw: 0, anim: 'bark', mode: 'guard' };
  for (let i = 0; i < 30; i++) moodStep(sim, g, i * 0.05, 0.05);
  assert.ok(g.mood.hackles > 0.6 && g.mood.snarl > 0.7 && g.mood.flat > 0.4 && g.mood.tail === 'high', JSON.stringify(g.mood));
  const cat = { species: 'cat', p: [12, 0, 10], yaw: 0, anim: 'snarl', fear: { until: 99, from: [14, 0, 10] } };
  for (let i = 0; i < 30; i++) moodStep(sim, cat, i * 0.05, 0.05);
  assert.ok(cat.mood.arch > 0.6 && cat.mood.hackles > 0.6 && cat.mood.flat > 0.6, JSON.stringify(cat.mood));
  const calm = { species: 'cat', p: [12, 0, 10], yaw: 0, anim: 'lie', asleep: true };
  for (let i = 0; i < 30; i++) moodStep(sim, calm, i * 0.05, 0.05);
  assert.ok(calm.mood.eyes === 0 && calm.mood.droop > 0.6 && calm.mood.hackles < 0.05);
});

test('a dog at a cat: the cat stands at bay, arched, its fur up, hissing', () => {
  const sim = valley([{ type: 'dog', params: { breed: 'shepherd', start: 'pet', side: 'blue' }, x: 30, z: 30 }, { type: 'animal', params: { species: 'cat', coat: 'black', range: 1, seed: 2 }, x: 35, z: 30 }], { day: 172, time: 10, clock: 'fixed' });
  run(sim, 6);
  const cat = sim.world.animals[0], d = sim.world.dogs[0];
  assert.ok(Math.hypot(cat.p[0] - d.p[0], cat.p[2] - d.p[2]) < 3.6, 'the dog went for it');
  assert.equal(cat.anim, 'snarl');
  assert.ok(cat.mood.arch > 0.5 && cat.mood.hackles > 0.5, JSON.stringify(cat.mood));
  assert.ok(sim.world.noises.some((n) => n.kind === 'hiss'));
});

test('a clock standing still keeps only the deep of sleep: a scene at 10 am awake, songbirds asleep at night', () => {
  const day = valley([DEER(), { type: 'animal', params: { species: 'cat', range: 3, seed: 1 }, x: 20, z: 20 }], { day: 172, time: 10, clock: 'fixed' });
  run(day, 2);
  assert.ok(day.world.animals.every((a) => !a.asleep), 'awake at 10 am with the clock fixed');
  const night = valley([{ type: 'animal', params: { species: 'songbird', count: 4, range: 4, seed: 1 }, x: 20, z: 20 }], { day: 80, time: 1, clock: 'fixed' });
  run(night, 3);
  assert.ok(night.world.animals.every((a) => a.asleep || a.air), 'birds roosting at night');
});

test('the scan is cheap and spread: every LIFE_EVERY s', () => {
  const sim = valley([DEER({ count: 8 }), WOLF(10, 10), WOLF(12, 10)], { day: 172, time: 6 });
  run(sim, 1);
  const t0 = sim.world._lifeT;
  stepAnimalLife(sim, sim.dt);
  assert.equal(sim.world._lifeT, t0, 'not again within the interval');
  assert.ok(LIFE_EVERY >= 0.25);
  const n = 200;
  const T = performance.now();
  for (let i = 0; i < n; i++) (sim.world._lifeT = -9), stepAnimalLife(sim, sim.dt);
  const ms = (performance.now() - T) / n;
  assert.ok(ms < 1, `a scan ${ms.toFixed(3)} ms`);
});

test('the tiers: how near the moods, the ear twitches, the hackles and the face are drawn', () => {
  const T = TIER_SECTIONS.animalLife;
  assert.ok(T);
  let last = Infinity;
  for (const L of QUALITY_LEVELS) {
    assert.ok(T[L], L);
    assert.ok(T[L].mood <= last, `${L} no further than the tier over it`);
    last = T[L].mood;
    assert.ok(T[L].twitch <= T[L].mood && T[L].face <= T[L].mood && T[L].hackles <= T[L].mood);
  }
});
