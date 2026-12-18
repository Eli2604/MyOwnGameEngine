import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costOf, budget, budgetScale } from './costBudget.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { hailstone, hailStrike } from '../src/sim/ballistics.js';
import { HAIL, shelterAt } from '../src/sim/hail.js';
import { HailRenderer } from '../src/render/hail.js';
import { hailKnock, hailSurface } from '../src/audio/physics.js';
import { deriveWeather } from '../src/sim/weather.js';
import { cloudLayer } from '../src/sim/clouds.js';

const run = (sim, s) => {
  const end = sim.world.time + s;
  while (sim.world.time < end) sim.step(sim.dt);
};
const count = (w, name) => {
  let n = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.mat[i] === MAT[name] && !(w.flags[i] & 2)) n++;
  }
  return n;
};

test('a hailstone: its terminal velocity and energy by its size; what it does to each stuff', () => {
  const pea = hailstone(0.005), grape = hailstone(0.025), golf = hailstone(0.045), tennis = hailstone(0.065), big = hailstone(0.1);
  assert.ok(pea.v > 7 && pea.v < 11 && pea.E < 0.01);
  assert.ok(golf.v > 24 && golf.v < 32 && golf.E > 10 && golf.E < 30, `golf ${golf.v.toFixed(1)} m/s ${golf.E.toFixed(1)} J`);
  assert.ok(big.v > 36 && big.v < 46 && big.E > 250, `10 cm: ${big.v.toFixed(1)} m/s ${big.E.toFixed(0)} J`);
  assert.ok(pea.v < grape.v && grape.v < golf.v && golf.v < tennis.v && tennis.v < big.v);
  const always = () => 0;
  // glass: a golf ball breaks it, a grape-sized stone bounces
  assert.equal(hailStrike('glass', 'glass', golf.E, always).outcome, 'break');
  assert.equal(hailStrike('glass', 'glass', grape.E, always).outcome, 'bounce');
  // roof tiles: golf ball; a car's skin dents; concrete and brick only bounce it, whatever its size
  assert.equal(hailStrike('concrete', 'tiles', golf.E, always).outcome, 'break');
  assert.equal(hailStrike('steel', 'steel', golf.E, always).outcome, 'dent');
  assert.equal(hailStrike('steel', 'steel', grape.E, always).outcome, 'bounce');
  for (const s of [pea, golf, big]) {
    assert.equal(hailStrike('concrete', 'concrete', s.E, always).outcome, 'bounce');
    assert.equal(hailStrike('brick', 'brick', s.E, always).outcome, 'bounce');
  }
  // leaves shred even under small hail; thin wood cracks under big
  assert.equal(hailStrike('wood', 'leaves', grape.E, always).outcome, 'shred');
  const wd = hailStrike('wood', 'pine', big.E, always);
  assert.equal(wd.outcome, 'crack');
  assert.ok(wd.crack > 0.3);
  assert.equal(hailStrike('wood', 'pine', pea.E, always).outcome, 'bounce');
  // a bigger stone bursts into ice on a hard face; soft ground takes it (a thud)
  assert.ok(hailStrike('concrete', 'concrete', golf.E, always).burst);
  assert.equal(hailStrike('earth', 'soil', golf.E, always).outcome, 'thud');
  // the weather: hail falls from a storm cloud; its rate and size derived
  const W = { ...deriveWeather({ ambient: 20, humidity: 0.9, rain: 0, hail: 18, hailSize: 40, windSpeed: 0, windDir: 0, fog: 0, sunshine: 0.5, season: 'summer' }) };
  assert.ok(Math.abs(W.hailRate - 18 / 3600) < 1e-9 && Math.abs(W.hailSize - 0.04) < 1e-9);
  assert.equal(cloudLayer({ hail: 5, sunshine: 1 }).kind, 'storm');
});

test('small hail bounces, lies white and melts with time and warmth', () => {
  const sim = createSimulation({ world: { size: [6, 3, 6], h: 0.2, ground: 'grass' }, weather: { ambient: 3, humidity: 0.9, rain: 0, hail: 30, hailSize: 7, windSpeed: 0, sunshine: 0.1, snowSpeed: 20 }, objects: [], noFire: true });
  const w = sim.world;
  run(sim, 20);
  assert.ok(w.snow, 'a layer');
  const mean = () => w.snow.depth.reduce((a, b) => a + b, 0) / w.snow.depth.length;
  const d1 = mean();
  // 30 mm/h × 20 s × 20 (snowSpeed) = 3.3 mm of water: ~5 mm of pellets at 650 kg/m³, less what melted at 3 °C
  assert.ok(d1 > 0.002, `${(d1 * 1000).toFixed(1)} mm lying`);
  assert.ok(w.snow.rho.some((r) => r > 400), 'dense: pellets, not fresh snow');
  // the pellets did nothing else (too small to hurt)
  assert.equal(w.hailState.broke, 0);
  // it stops; the afternoon warms: it melts
  sim.weather.hail = 0;
  sim.weather.ambient = 18;
  sim.weather.sunshine = 0.8;
  run(sim, 180);
  const d2 = mean();
  assert.ok(d2 < d1 * 0.3, `${(d1 * 1000).toFixed(1)} → ${(d2 * 1000).toFixed(2)} mm`);
});

test('large hail breaks the glass and dents the car, not the concrete', () => {
  const sim = createSimulation({
    world: { size: [16, 5, 10], h: 0.2, ground: 'grass' },
    weather: { ambient: 20, humidity: 0.9, rain: 0, hail: 50, hailSize: 60, windSpeed: 0, sunshine: 0.1 },
    objects: [
      { type: 'greenhouse', params: { length: 4, width: 2.5, height: 2 }, x: 4, z: 5 },
      { type: 'wall', params: { length: 3, height: 1, thickness: 1, material: 'concrete' }, x: 9, z: 5 },
      { type: 'car', params: {}, x: 13, z: 5, rotation: 90 },
    ],
    noFire: true,
  });
  const w = sim.world;
  const g0 = count(w, 'glass'), c0 = count(w, 'concrete');
  run(sim, 30);
  const H = w.hailState;
  assert.ok(H.thrown > 0 && H.struck > 10);
  assert.ok(count(w, 'glass') < g0 - 3, `glass ${g0} → ${count(w, 'glass')}`);
  assert.equal(count(w, 'concrete'), c0, 'the concrete stands');
  let crack = 0;
  for (let k = 0; k < w.solidCount; k++) if (w.mat[w.solids[k]] === MAT.concrete) crack = Math.max(crack, w.crack[w.solids[k]]);
  assert.equal(crack, 0, 'not even cracked');
  const car = w.cars?.[0];
  assert.ok(car && car.hailDents > 0 && car.dents.length > 0, `dents ${car?.hailDents}`);
  // what it did is seen and heard: the strikes' events
  assert.ok(w.events.some((e) => e.type === 'hailImpact' && e.outcome === 'break' && e.cls === 'glass'));
  assert.ok(w.events.some((e) => e.type === 'hailImpact' && e.outcome === 'dent'));
});

test('people under big hail run for a roof and stay under it; struck while out', () => {
  const sim = createSimulation({
    world: { size: [16, 5, 12], h: 0.2, ground: 'grass' },
    weather: { ambient: 20, humidity: 0.9, rain: 0, hail: 40, hailSize: 50, windSpeed: 0, sunshine: 0.1 },
    objects: [
      { type: 'tiledShed', params: { length: 4, depth: 3, height: 2.3 }, x: 4, z: 6, rotation: 90 },
      { type: 'enemy', params: { count: 2, spread: 1 }, x: 11, z: 6 },
    ],
    noFire: true,
  });
  const w = sim.world;
  const men = w.enemies;
  assert.equal(men.length, 2);
  assert.ok(men.every((e) => !shelterAt(w, e.p)), 'out in the open at first');
  run(sim, 25);
  assert.ok(men.every((e) => e.hailShelter), 'each has a roof to go to');
  const under = men.filter((e) => shelterAt(w, e.p));
  assert.ok(under.length >= 1, `${under.length} of 2 under the roof: ${men.map((e) => e.p.map((v) => v.toFixed(1)).join(',')).join(' | ')}`);
  assert.ok(men.some((e) => e.state === 'flee'));
  // it stops: they come out again (no shelter wanted)
  sim.weather.hail = 0;
  run(sim, 2);
  assert.ok(men.every((e) => !e.hailShelter));
});

test('no NaN: every size and stuff, the renderer, the sound recipes', () => {
  for (const D of [0, 0.001, 0.005, 0.02, 0.05, 0.1, 0.2]) {
    const s = hailstone(D);
    for (const k of ['m', 'v', 'E']) assert.ok(Number.isFinite(s[k]) && s[k] >= 0);
    for (const M of MATERIALS.slice(1)) {
      const R = hailStrike('concrete', M.name, s.E, Math.random);
      assert.ok(Number.isFinite(R.p) && Number.isFinite(R.crack) && Number.isFinite(R.keep));
      for (const x of Object.values(R.fx)) assert.ok(Number.isFinite(x) && x >= 0);
      const K = hailKnock(hailSurface(M.name, M.density), s.E, D);
      assert.ok(Number.isFinite(K.f) && Number.isFinite(K.level) && K.level >= 0);
    }
  }
  const sim = createSimulation({ world: { size: [8, 4, 8], h: 0.2, ground: 'soil' }, weather: { ambient: 15, hail: 20, hailSize: 30, rain: 0 }, objects: [], noFire: true });
  run(sim, 3);
  const R = new HailRenderer({ add() {} }, 800);
  for (let k = 0; k < 120; k++) R.update(1 / 60, sim.world, sim.weather, [4, 1.7, 4]);
  assert.ok(R.s.length > 10, `${R.s.length} stones drawn`);
  for (const s of R.s) assert.ok(s.p.every(Number.isFinite) && s.v.every(Number.isFinite));
  assert.ok(R.s.some((s) => s.bounces > 0 || s.rest > 0), 'some have struck and bounced');
});

test('cost: the statistical hail on the hailstorm yard, and the stones drawn round the eye', async () => {
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const sc = cloneScene(SCENARIOS.hailstorm);
  const sim = createSimulation(sc);
  const w = sim.world;
  let ms = 0, ticks = 0, last = -1;
  for (let t = 0; t < 12; t += sim.dt) {
    sim.step(sim.dt);
    if (w.hailState && w.hailState.ms !== last) {
      ms += w.hailState.ms;
      ticks++;
      last = w.hailState.ms;
    }
  }
  const perTick = ms / Math.max(1, ticks);
  const R = new HailRenderer({ add() {} }, 1500);
  sim.weather.hailSize = 8; // (pellets: the most stones)
  sim.weather.hail = 40;
  sim.step(sim.dt);
  for (let k = 0; k < 60; k++) R.update(1 / 60, w, sim.weather, [16, 1.7, 12]);
  const perFrame = costOf(() => R.update(1 / 60, w, sim.weather, [16, 1.7, 12]), { n: 20, rounds: 5 });
  console.log(`  hail: ${perTick.toFixed(2)} ms a tick (every ${HAIL.tick} s: ${(perTick / HAIL.tick).toFixed(1)} ms a simulated second), ${w.hailState.thrown} stones a tick thrown; ${R.s.length} drawn, ${perFrame.toFixed(2)} ms a frame`);
  // (the tick's own clock is the simulation's, w.hailState.ms: its mean against the budget scaled to the machine now)
  assert.ok(perTick < budget(40), `${perTick} ms a tick (budget ${budget(40).toFixed(1)})`);
  assert.ok(perFrame < budget(8), `${perFrame} ms a frame (budget ${budget(8).toFixed(1)})`);
});

test('hail breaks the tempered panes too: the rear window under big stones, a side window struck by a wind-driven one (they burst whole, as in a crash)', async () => {
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const { hailOnTempered, HAIL_TEMPERED } = await import('../src/sim/crashGlass.js');
  const sc = cloneScene(SCENARIOS.hailstorm);
  // (a heavy storm, 50 mm/h of 70 mm stones: a rear window is a small target, and at the scene's 10 mm/h its first hit
  // comes anywhere from 8 to past 60 s by the seed; at 50 it is hit within seconds whatever the seed)
  Object.assign(sc.weather, { hailSize: 70, windSpeed: 12, hail: 50 });
  const sim = createSimulation(sc);
  const w = sim.world;
  for (let t = 0; t < 25 && !(w.cars ?? []).some((c) => c.rearWindow); t += sim.dt) sim.step(sim.dt);
  const c = w.cars.find((q) => q.rearWindow);
  assert.ok(c, 'a rear window burst by 70 mm stones within 25 s');
  assert.ok((w.shards ?? []).some((q) => q.kind === 'cube'), 'its cubes on the ground');
  // a side window: below the threshold never, a tennis ball's often, then gone (once)
  const d = w.cars.find((q) => !q.sideWindows?.FL) ?? w.cars[0];
  assert.equal(hailOnTempered(sim, d, 'FL', HAIL_TEMPERED.E0 - 1, () => 0), null);
  assert.equal(hailOnTempered(sim, d, 'FL', 80, () => 0.3), 'burst');
  assert.equal(d.sideWindows.FL, 'burst');
  assert.equal(hailOnTempered(sim, d, 'FL', 80, () => 0), null, 'not twice');
});

test('the rain water’s field lies on the ground under a parked car, never on its hidden voxels (the blue-grey sheets round the hailstorm’s cars)', async () => {
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const { PuddleField } = await import('../src/sim/rainPuddles.js');
  const sim = createSimulation(cloneScene(SCENARIOS.hailstorm));
  const w = sim.world;
  // (laid out before the cars' own set is made, as it can be in the browser; the cars drawn as their shaped bodies)
  delete w.carOwners;
  w.cars = null;
  const P = new PuddleField(w, 0);
  for (const e of w.objectTree.filter((q) => q.rec.type === 'car')) {
    const [x, , z] = [e.rec.x, 0, e.rec.z];
    for (let dx = -1.5; dx <= 1.5; dx += 0.5)
      for (let dz = -0.6; dz <= 0.6; dz += 0.3) {
        const c = Math.floor((x + dx) / w.h) + w.nx * Math.floor((z + dz) / w.h);
        assert.ok(P.base[c] < 0.5, `the water's bed under the car at ${(x + dx).toFixed(1)}, ${(z + dz).toFixed(1)}: ${P.base[c].toFixed(2)} m`);
        assert.equal(P.catchRain[c], 0, 'dry under it');
      }
  }
});

test('rain on a parked car drawn as its shaped body runs off it: no water standing on its hidden voxels (the blue-grey squares round the hailstorm’s cars)', async () => {
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const sim = createSimulation(cloneScene(SCENARIOS.hailstorm));
  const w = sim.world;
  w.carShapes = true; // (as render/cars.js has it: their voxels hidden under their shaped bodies)
  for (let t = 0; t < 40; t += sim.dt) sim.step(sim.dt);
  let high = 0, cols = 0;
  for (const c of w.cars) {
    for (let x = c.x - 2; x <= c.x + 2; x += w.h)
      for (let z = c.z - 0.8; z <= c.z + 0.8; z += w.h) {
        const k = Math.floor(x / w.h) + w.nx * Math.floor(z / w.h);
        cols++;
        if (w.runoff[k] > 0 && w.runoffY && (w.runoffY[k] + 1) * w.h > 0.5) high++;
      }
  }
  assert.ok(cols > 100);
  assert.equal(high, 0, `${high} columns with water standing up on a car`);
});
