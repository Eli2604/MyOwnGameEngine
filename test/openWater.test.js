// Ponds and rivers in the weather (sim/openWater.js, PLAN3 CX): evaporation by the sun, the
// warmth, the wind and the dry air; rain and run-off raise them; a river over its banks floods the
// low ground beside it and drains back; the water is conserved apart from evaporation and rain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT, MATERIALS } from '../src/sim/materials.js';
import { evaporationRate, stepOpenWater } from '../src/sim/openWater.js';
import { deriveWeather, defaultWeather } from '../src/sim/weather.js';

const SUMMER_NOON = { ambient: 28, humidity: 0.35, windSpeed: 4, sunshine: 1, rain: 0, season: 'summer', day: 190, time: 13 };
const GREY = { ambient: 9, humidity: 0.85, windSpeed: 1, sunshine: 0.2, rain: 0, season: 'autumn', day: 290, time: 10 };

/** A pond in a hollow of a grassy lawn (h = 0.1 m). */
function pond(weather) {
  return createSimulation({
    world: { size: [6, 1.6, 6], h: 0.1, ground: 'soil' },
    weather: { ...weather },
    noFire: true,
    objects: [{ type: 'terrain', params: { width: 6, depth: 6, base: 0.5, surface: 'grass', shell: 0.5, areas: [
      { name: 'Slope', shape: 'ellipse', x: 0, z: 0, width: 9, depth: 9, height: -0.3, slope: 3, profile: 'linear', surface: 'keep' },
      { name: 'Pond', shape: 'ellipse', x: 0, z: 0, width: 2.6, depth: 2.6, height: -0.4, slope: 0.2, surface: 'water', level: -0.42 },
    ] }, x: 3, z: 3 }],
  });
}
/** kg of water in the voxels and on its way to becoming voxels (w.runoff). */
function water(w) {
  // (over the grid, not w.solids: after a step the list is stale (listDirty, made again at the next step's start), the
  // water that flowed this step in cells the list does not have yet, and the cells it left still in it)
  let kg = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] === MAT.water) kg += w.fuel[i];
  kg *= 1000 * w.h ** 3;
  for (const r of w.runoff) kg += r;
  return kg;
}
const surfaceArea = (w) => {
  let n = 0;
  for (let c = 0; c < w.nx * w.nz; c++) {
    const y = w.colTop[c];
    if (y >= 0 && w.mat[(c % w.nx) + w.nx * (y + w.ny * Math.floor(c / w.nx))] === MAT.water) n++;
  }
  return n * w.h * w.h;
};

test('evaporation off open water: by the sun, the warmth, the wind and how dry the air is', () => {
  const E = (W0) => {
    const W = { ...defaultWeather(), ...W0 };
    return evaporationRate(W, deriveWeather(W)) * 3600; // mm/h
  };
  const noon = E(SUMMER_NOON), grey = E(GREY), calm = E({ ...SUMMER_NOON, windSpeed: 0 }), humid = E({ ...SUMMER_NOON, humidity: 0.95 });
  assert.ok(noon > 0.4 && noon < 1.5, `a summer noon: ${noon.toFixed(2)} mm/h`);
  assert.ok(grey < 0.12, `a grey autumn day: ${grey.toFixed(3)} mm/h`);
  assert.ok(calm < noon && humid < noon, `less without the wind (${calm.toFixed(2)}) and in damp air (${humid.toFixed(2)})`);
  assert.equal(E({ ...SUMMER_NOON, rain: 5 }), 0, 'none while it rains');
  assert.ok(E({ ...GREY, time: 2 }) <= grey, 'by night less (no sun)');
});

test('a pond evaporates in the sun and rises in the rain', () => {
  // the sun: an hour of a summer noon, in steps of ten minutes
  const sim = pond(SUMMER_NOON);
  sim.step(sim.dt);
  const w = sim.world;
  const A = surfaceArea(w);
  assert.ok(A > 3, `the pond's surface: ${A.toFixed(1)} m²`);
  const kg0 = water(w);
  const D = deriveWeather(sim.weather);
  for (let k = 0; k < 6; k++) stepOpenWater(sim, 600, D);
  const lost = kg0 - water(w);
  const expect = evaporationRate(sim.weather, D) * A * 3600;
  assert.ok(lost > 0.6 * expect && lost < 1.4 * expect, `lost ${lost.toFixed(2)} kg in an hour (${((lost / A) * 1).toFixed(2)} mm; the rate says ${expect.toFixed(2)} kg)`);
  assert.ok(Math.abs(w.waterLedger.evaporated - lost) < 0.05 * lost + 0.01, 'in the ledger');
  // the rain: a downpour of 60 mm/h for three minutes over the pond and the lawn round it
  const wet = pond({ ...GREY, rain: 60 });
  const ww = wet.world;
  wet.step(wet.dt);
  const before = water(ww);
  for (let k = 0; k < 180 / wet.dt; k++) wet.step(wet.dt);
  const gained = water(ww) - before;
  const onPond = (60 / 3600) * 180 * surfaceArea(ww);
  assert.ok(gained > onPond * 0.8, `it rose: +${gained.toFixed(1)} kg (the rain on it alone ${onPond.toFixed(1)} kg)`);
  assert.ok((ww.waterLedger.toPond ?? 0) > 0, `the lawn's run-off ran into it (${ww.waterLedger.toPond.toFixed(1)} kg)`);
});

test('a river over its banks floods the low ground beside it, and drains back when the flood has passed', () => {
  // a channel along x across a flood plain sloping gently down to it; a flash flood from upstream
  // (a tributary: 6 l/s into the middle of it for four minutes); it runs out over the world's edge
  const sim = createSimulation({
    world: { size: [8, 1.4, 3], h: 0.1, ground: 'soil' },
    weather: { ...GREY },
    noFire: true,
    objects: [{ type: 'terrain', params: { width: 8, depth: 3, base: 0.5, surface: 'grass', shell: 0.5, areas: [
      { name: 'Plain', shape: 'rectangle', x: 0, z: 0, width: 20, depth: 4, height: -0.15, slope: 1.5, profile: 'linear', surface: 'keep' },
      { name: 'River', shape: 'rectangle', x: 0, z: 0, width: 20, depth: 0.6, height: -0.3, slope: 0.05, surface: 'water', level: -0.3 },
    ] }, x: 4, z: 1.5 }],
  });
  const w = sim.world;
  sim.step(sim.dt);
  const zc = w.nz / 2;
  const band = () => {
    let river = 0, plain = 0;
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      if (w.mat[i] !== MAT.water) continue;
      const z = Math.floor(i / (w.nx * w.ny));
      if (Math.abs(z + 0.5 - zc) <= 3) river += w.fuel[i];
      else plain += w.fuel[i];
    }
    river *= 1000 * w.h ** 3;
    plain *= 1000 * w.h ** 3;
    const P = w.puddles;
    for (let c = 0; c < w.nx * w.nz; c++) {
      const z = Math.floor(c / w.nx);
      const r = w.runoff[c] + (P ? P.depth[c] * 1000 * w.h * w.h : 0);
      if (Math.abs(z + 0.5 - zc) <= 3) river += r;
      else plain += r;
    }
    return { river, plain };
  };
  const b0 = band();
  w.leaks.push({ p: [4, 0.35, 1.5], rate: 6, acc: 0 });
  let peak = 0;
  for (let k = 0; k < 240 / sim.dt; k++) {
    sim.step(sim.dt);
    if (k % 25 === 0) peak = Math.max(peak, band().plain);
  }
  const b1 = band();
  assert.ok(b1.river > b0.river * 1.1, `the river rose: ${b0.river.toFixed(0)} → ${b1.river.toFixed(0)} kg`);
  assert.ok(peak > 20, `over its banks: ${peak.toFixed(0)} kg on the flood plain`);
  // the flood passes
  w.leaks.length = 0;
  for (let k = 0; k < 300 / sim.dt; k++) sim.step(sim.dt);
  const b2 = band();
  assert.ok(b2.plain < peak * 0.3, `the flood plain drained: ${peak.toFixed(0)} → ${b2.plain.toFixed(0)} kg`);
  assert.ok(b2.river < b1.river, `the river fell back: ${b1.river.toFixed(0)} → ${b2.river.toFixed(0)} kg`);
  assert.ok(w.waterLedger.offEdge > 0, 'out over the edge downstream');
});

test('water is conserved: the puddles, the run-off, the pond, the ground taking it up; only evaporation and what runs out leave', () => {
  // it rained before (80 mm: standing and running); a summer noon dries it
  const sim = pond({ ...SUMMER_NOON, rainFallen: 80 });
  const w = sim.world;
  sim.step(sim.dt);
  const moist0 = Float32Array.from(w.moist);
  const held = () => {
    let kg = 0;
    for (let i = 0; i < w.N; i++) {
      const m = w.mat[i];
      if (!m || m === MAT.water) continue;
      const M = MATERIALS[m];
      const massFrac = M.combustible ? M.residue + (1 - M.residue) * w.fuel[i] : 1;
      kg += (w.moist[i] - moist0[i]) * M.density * w.dens[i] * w.h ** 3 * Math.max(0.05, massFrac);
    }
    for (const i of w.waterList) kg += w.waterIn[i];
    return kg;
  };
  const P = w.puddles;
  const total = () => {
    const L = w.waterLedger;
    let sheet = 0;
    for (const d of P.depth) sheet += d;
    return water(w) + sheet * 1000 * w.h * w.h + held() + L.soaked + L.evaporated + L.offEdge + L.toSea + L.boiled - L.rain;
  };
  const t0 = total();
  for (let k = 0; k < 120 / sim.dt; k++) sim.step(sim.dt);
  const t1 = total();
  const scale = water(w);
  assert.ok(Math.abs(t1 - t0) < 0.002 * scale + 0.05, `the balance: ${t0.toFixed(2)} → ${t1.toFixed(2)} kg (of ${scale.toFixed(0)} kg)`);
  assert.ok(w.waterLedger.evaporated > 0 && w.waterLedger.soaked > 0, `it dried and soaked away meanwhile: ${JSON.stringify(w.waterLedger)}`);
});
