// The simulation core (PLAN3 DZ): one event queue read through cursors, the simulation's own random
// stream, ids per world, "0 means auto" params.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventList, cursor, worldCursor, emit, trimEvents, recent, MAX, KEEP } from '../src/sim/events.js';
import { World } from '../src/sim/world.js';

test('events: a cursor never misses or repeats an event across trims, a clear, a splice and a world swap', () => {
  const w = new World({ size: [0.4, 0.4, 0.4], h: 0.1 });
  assert.ok(w.events instanceof EventList);
  const owner = {};
  const got = [];
  let n = 0;
  const push = (k) => {
    for (let i = 0; i < k; i++) w.events.push({ type: 'e', n: n++ });
  };
  const read = () => {
    for (const e of cursor(owner, 'test').read(w)) got.push(e.n);
  };
  push(5);
  read();
  push(3);
  trimEvents(w, 1); // (a stage's trim: the cursor read none of the 3 trimmed yet... 2 of them are lost)
  read();
  assert.deepEqual(got, [0, 1, 2, 3, 4, 7], 'a trim past unread events: the kept ones, none twice');
  assert.equal(cursor(owner, 'test').missed, 2);
  push(4);
  read();
  w.events.splice(0, w.events.length - 2); // (the dragon stage's old splice)
  push(2);
  read();
  w.events.length = 0; // (a stage emptying it)
  push(1);
  read();
  assert.deepEqual(got, [0, 1, 2, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14], 'in order, each once');
  // the list bounds itself: past MAX down to KEEP, a cursor that reads each step loses nothing
  const before = got.length;
  for (let i = 0; i < MAX * 2; i++) {
    push(1);
    if (i % 7 === 0) read();
  }
  read();
  assert.ok(w.events.length <= MAX && w.events.length >= KEEP - 1, `bounded (${w.events.length})`);
  assert.equal(got.length - before, MAX * 2, 'every event read once');
  for (let i = 1; i < got.length; i++) assert.equal(got[i] > got[i - 1], true);
  // a new world: the cursor starts on its list (from its start; 'now': only new events)
  const w2 = new World({ size: [0.4, 0.4, 0.4], h: 0.1 });
  emit(w2, { type: 'built', n: -1 });
  assert.deepEqual(cursor(owner, 'test').read(w2).map((e) => e.n), [-1]);
  const late = cursor(owner, 'late', { from: 'now' });
  assert.equal(late.read(w2).length, 0);
  emit(w2, { type: 'x', n: -2 });
  assert.deepEqual(late.read(w2).map((e) => e.n), [-2]);
  assert.deepEqual(late.read(w2), []);
  // a plain array (a test's or a stage's world) upgraded on first read; `w.events = []` starts again
  const pw = { events: [{ type: 'a' }] };
  assert.equal(cursor(pw, 'p').read().length, 1);
  assert.ok(pw.events instanceof EventList);
  pw.events = [];
  pw.events.push({ type: 'b' });
  assert.deepEqual(cursor(pw, 'p').read().map((e) => e.type), ['b']);
  // the HUD's helper: the last few that pass, oldest first
  assert.deepEqual(recent(w2, 2).map((e) => e.n), [-1, -2]);
  // an event pushed while the consumer is reading comes next read, not lost
  const c3 = cursor({}, 'live');
  c3.read(w2);
  emit(w2, { n: 1 });
  for (const e of c3.read(w2)) if (e.n === 1) emit(w2, { n: 2 });
  assert.deepEqual(c3.read(w2).map((e) => e.n), [2]);
  // a film moving between its places: each place's events on from where it left them (worldCursor)
  const film = {}, A = { events: [] }, B = { events: [] };
  const at = (w) => worldCursor(film, w, 'watch', { from: 'now' }).read(w).map((e) => e.n);
  emit(A, { n: 'a0' });
  assert.deepEqual(at(A), []);
  emit(A, { n: 'a1' });
  emit(B, { n: 'b0' });
  assert.deepEqual(at(B), []);
  emit(A, { n: 'a2' });
  emit(B, { n: 'b1' });
  assert.deepEqual(at(A), ['a1', 'a2'], 'back in A: what happened there while away');
  assert.deepEqual(at(B), ['b1']);
});

/* ------------------------------------------------------------------ random streams */

import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { seedSim, seedRandom, simRandom, mulberry32, parkMiller, lcg, xorshift32, lcgOn, randomState, setRandomState } from '../src/sim/rng.js';
import { initCars } from '../src/sim/cars.js';
import { FlameRenderer } from '../src/render/flames.js';
import { SmokeRenderer } from '../src/render/smoke.js';
import { RainRenderer } from '../src/render/rain.js';

const RSCENE = () => ({
  world: { size: [24, 5, 24], h: 0.25, ground: 'grass' },
  weather: { ambient: 15, windSpeed: 4, windDir: 40 },
  fireStarts: [{ p: [8, 0.5, 8], radius: 0.8 }],
  objects: [
    { type: 'couch', params: {}, x: 8, z: 8, rotation: 0 },
    { type: 'squad', params: { unit: 'Alpha', side: 'red' }, x: 16, z: 16 },
    { type: 'squad', params: { unit: 'Bravo', side: 'blue' }, x: 4, z: 20 },
    { type: 'animal', params: { kind: 'rabbit', count: 4 }, x: 18, z: 6 },
    { type: 'car', params: {}, x: 6, z: 18, rotation: 0 },
  ],
});

/** The scene stepped n times; between the steps `between(sim)` (the renderer's and the audio's draws). */
function runScene(n, between, seed = 4242) {
  seedSim(seed);
  const sim = createSimulation(RSCENE());
  initCars(sim.world);
  for (let k = 0; k < n; k++) {
    sim.step(sim.dt);
    between?.(sim, k);
  }
  return worldPrint(sim);
}

/** What the world is (its voxels' heat and matter, the air, every agent's and car's place and state), as numbers. */
function worldPrint(sim) {
  const w = sim.world;
  const out = [];
  const arr = (a) => {
    let h = 0;
    for (let i = 0; i < a.length; i++) h = (h * 31 + Math.round(a[i] * 1e6)) % 2147483647;
    out.push(h);
  };
  arr(w.temp), arr(w.mat), arr(w.airT), arr(w.smoke), arr(w.fuel ?? []);
  for (const e of w.enemies) out.push(...e.p, e.yaw ?? 0, e.health ?? 0, e.dead ? 1 : 0, e.state ?? '');
  for (const a of w.animals ?? []) out.push(...(a.p ?? []), a.yaw ?? 0, a.mode ?? '');
  for (const c of w.cars ?? []) out.push(c.x, c.y, c.z, c.yaw);
  out.push(w.events.length, sim.stats.burning);
  return out;
}

test('random: the simulation draws from its own stream; what the renderer and the audio draw in between changes nothing', () => {
  const rnd = Math.random;
  try {
    const quiet = runScene(60);
    let fx = null;
    const busy = runScene(60, (sim, k) => {
      // (sparks, grain, voices: Math.random, the browser's own; and the render layers updated)
      for (let i = 0; i < 1 + (k % 13) * 37; i++) Math.random();
      if (!fx) {
        const scene = new THREE.Scene();
        fx = { flames: new FlameRenderer(scene, 500), smoke: new SmokeRenderer(scene), rain: new RainRenderer(scene, 50) };
        fx.flames.setWorld(sim.world);
        fx.smoke.setWorld(sim.world);
      }
      fx.flames.update(1 / 60, 800);
      fx.smoke.update(800, 0.5);
      fx.rain.update(1 / 60, sim.world, { ...sim.weather, rain: 5 });
    });
    assert.ok(quiet.length > 20);
    assert.deepEqual(busy, quiet, 'the same world');
    // (and Math.random swapped for another generator altogether: still the same)
    Math.random = () => 0.5;
    const fixed = runScene(60);
    assert.deepEqual(fixed, quiet, 'the same world with Math.random fixed');
    // (the stream does matter: another seed, another world)
    assert.notDeepEqual(runScene(60, null, 4243), quiet, 'another seed: another world');
  } finally {
    Math.random = rnd;
  }
});

test('random: the stream is saved and restored; seedRandom seeds both and restore() gives both back', () => {
  seedSim(7);
  simRandom();
  const st = randomState();
  const a = [simRandom(), simRandom()];
  setRandomState(st);
  assert.deepEqual([simRandom(), simRandom()], a);
  const before = randomState();
  const r = seedRandom(3);
  const x = simRandom();
  const m = Math.random();
  r.restore();
  assert.deepEqual(randomState(), before);
  seedRandom(3).restore;
  assert.equal(simRandom(), x, 'seedRandom(3): the simulation stream from 3');
  assert.notEqual(m, x, 'Math.random a stream of its own');
});

test('random: the shared generators give the numbers the local copies gave', () => {
  // (mulberry32, as ai/flight.js, ai/crews/crew.js, world/gen/city/layout.js... had it)
  const mul = (seed) => {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const pm = (seed) => {
    let s = Math.floor(seed * 9973) % 2147483647 || 1;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  };
  const lc = (seed) => {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };
  const xs = (seed) => {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
  };
  for (const seed of [0, 1, 7, 12345, 0.37, 2 ** 31 + 5]) {
    const pairs = [[mul(seed), mulberry32(seed >>> 0 || 1)], [pm(seed), parkMiller(seed)], [lc(seed), lcg((seed * 2654435761) >>> 0 || 1)], [xs(seed), xorshift32(seed)]];
    for (const [a, b] of pairs) for (let k = 0; k < 50; k++) assert.equal(b(), a(), `seed ${seed}`);
  }
  const M1 = { seed: 99 }, M2 = { seed: 99 };
  for (let k = 0; k < 20; k++) {
    M1.seed = (M1.seed * 1103515245 + 12345) & 0x7fffffff;
    assert.equal(lcgOn(M2), M1.seed / 0x7fffffff);
  }
});

/* ------------------------------------------------------------------ id counters */

import { idState, resetIds, idCounter } from '../src/sim/ids.js';
import { saveSnapshot, loadSnapshot } from '../src/sim/snapshot.js';
import { Body } from '../src/physics/body.js';
import { Sphere } from '../src/physics/shapes.js';

test('ids: a game loaded into a fresh page gives ids after the loaded ones, never one of them again', async () => {
  seedRandom(21);
  const a = createSimulation(RSCENE());
  initCars(a.world);
  for (let k = 0; k < 10; k++) a.step(a.dt);
  const made = [new Body({ shape: new Sphere(0.1), mass: 1 }), new Body({ shape: new Sphere(0.1), mass: 1 })];
  const saved = await saveSnapshot({ sim: a }, { scene: 'test' });
  const at = idState();
  assert.ok(at.body >= made[1].id && at.shape >= made[1].shape.id, 'the counters as they were');
  // a fresh page: every counter back to its start; the save read back into a new world
  resetIds();
  assert.equal(idCounter('body').n, 0);
  const b = createSimulation(RSCENE());
  initCars(b.world);
  await loadSnapshot(saved, { sim: b });
  for (const [k, n] of Object.entries(at)) assert.ok(idCounter(k).n >= n, `${k}: ${idCounter(k).n} ≥ ${n}`);
  const fresh = new Body({ shape: new Sphere(0.1), mass: 1 });
  assert.ok(fresh.id > made[1].id && fresh.shape.id > made[1].shape.id, 'new ids past the loaded ones');
});

/* ------------------------------------------------------------------ "0 means auto" params */

import { MODELS, defaultParams } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import { floorBand } from '../src/world/gen/city/cityFiles.js';

test('params: "0 means auto" read as auto: every model with such a param the same with its defaults filled in (as main.js does) or left out; no NaN', () => {
  const print = (world) => {
    let h = 0, bad = 0;
    for (const a of [world.temp, world.mat]) for (let i = 0; i < a.length; i++) (Number.isFinite(a[i]) ? 0 : bad++), (h = (h * 31 + Math.round(a[i] * 1e3)) % 2147483647);
    return [h, bad, world.solidCount, world.enemies.length, (world.animals ?? []).length, (world.cars ?? []).length, (world.heaters ?? []).length];
  };
  // (the models with a param whose default is 0: "auto", "none", "its top"...; every model is built with its defaults in test/scenes.test.js)
  const zeroAuto = Object.keys(MODELS).filter((t) => Object.values(MODELS[t].params ?? {}).some((q) => q?.value === 0));
  assert.ok(zeroAuto.length > 20, `${zeroAuto.length} models`);
  for (const type of zeroAuto) {
    const build = (params) => print(buildScene({ world: { size: [10, 8, 10], h: 0.1 }, objects: [{ type, x: 5, z: 5, params }] }).world);
    const a = build({}), b = build(defaultParams(type));
    assert.equal(a[1], 0, `${type}: no NaN`);
    assert.deepEqual(b, a, `${type}: the same with its defaults filled in`);
  }
  // (a city building's band of floors: floorTo 0 is its top, the band never empty)
  assert.deepEqual(floorBand({ floorFrom: 3, floorTo: 0 }, 8), [3, 8]);
  assert.deepEqual(floorBand({ floorFrom: 3 }, 8), [3, 8]);
  assert.deepEqual(floorBand({ floorFrom: 2, floorTo: 5 }, 8), [2, 5]);
  assert.deepEqual(floorBand({ floorFrom: 9, floorTo: 0 }, 8), [7, 8]);
});
