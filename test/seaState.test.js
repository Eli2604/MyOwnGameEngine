// The sea by its floor, the wind and the moon (sim/seaState.js, PLAN3 CX): the wind's fetch,
// waves shoaling and breaking in shallow water, turning to face the shore, and the tide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchLimited, shoal, shoalFactor, breakerType, refract, speeds, tideAt, seaFloor, shoreWave } from '../src/sim/seaState.js';
import { waveSpectrum } from '../src/sim/buoyancy.js';
import { createSimulation } from '../src/sim/createSimulation.js';

test('the wind and its fetch: a short fetch holds the sea lower and shorter', () => {
  const open = fetchLimited(10, Infinity), lake = fetchLimited(10, 10), pond = fetchLimited(10, 0.5);
  assert.ok(lake.Hs < open.Hs * 0.35 && lake.Tp < open.Tp * 0.5, `10 m/s over 10 km: Hs ${lake.Hs.toFixed(2)} m, Tp ${lake.Tp.toFixed(1)} s (open sea ${open.Hs.toFixed(2)} m, ${open.Tp.toFixed(1)} s)`);
  assert.ok(Math.abs(lake.Hs - 0.51) < 0.05, 'JONSWAP: ~0.5 m');
  assert.ok(pond.Hs < lake.Hs && pond.Tp < lake.Tp);
  // the weather's spectrum takes it
  const sp = waveSpectrum({ windSpeed: 10, fetch: 10 });
  assert.ok(Math.abs(sp.Hs - lake.Hs) < 0.01 && sp.Tp < 3.5, `the sea's spectrum: Hs ${sp.Hs.toFixed(2)}, Tp ${sp.Tp.toFixed(1)}`);
  assert.equal(waveSpectrum({ windSpeed: 10 }).Hs, waveSpectrum({ windSpeed: 10, fetch: 0 }).Hs, 'no fetch given: the open sea as before');
});

test('waves shoal in shallow water (lower at middle depths, then higher, shorter and slower) and break at ~0.78 of the depth', () => {
  const T = 8;
  const at = (h) => shoal(1, T, h, 0.02);
  const deep = at(200), mid = at(12), shallow = at(2), surf = at(0.8);
  assert.ok(Math.abs(deep.Ks - 1) < 0.01, 'deep water: as it was');
  assert.ok(mid.Ks < 0.96, `middle depths: a little lower (Ks ${mid.Ks.toFixed(2)})`);
  assert.ok(shallow.H > 1.15 && !shallow.broken, `2 m deep: higher (${shallow.H.toFixed(2)} m)`);
  assert.ok(shallow.L < deep.L * 0.4 && shallow.c < deep.c * 0.4, `shorter (${shallow.L.toFixed(0)} m) and slower (${shallow.c.toFixed(1)} m/s)`);
  assert.ok(shallow.steep > deep.steep * 2, 'steeper');
  assert.ok(surf.broken && Math.abs(surf.H / 0.8 - surf.gamma) < 1e-6 && surf.gamma > 0.7 && surf.gamma < 1, `0.8 m deep: broken, H = ${surf.gamma.toFixed(2)}·h`);
  // the one rule the boats and the drawn sea go by
  assert.equal(shoalFactor(200, 1, T), 1);
  assert.ok(shoalFactor(2, 1, T) > 1.15 && Math.abs(shoalFactor(0.5, 1, T) - 0.39) < 1e-6 && shoalFactor(0.01, 1, T) < 0.02 && shoalFactor(0, 1, T) === 0, 'none on the sand at the waterline (the swash takes over)');
});

test('breaking: spilling on a gentle beach, plunging on a steeper one, surging up a steep face', () => {
  assert.equal(breakerType(0.01, 2, 6).type, 'spilling');
  assert.equal(breakerType(0.08, 1, 10).type, 'plunging');
  assert.equal(breakerType(0.5, 0.5, 12).type, 'surging');
});

test('refraction: the crests turn to face the shore as it shallows', () => {
  const th0 = (40 * Math.PI) / 180;
  const a = refract(th0, 8, 10), b = refract(th0, 8, 2);
  assert.ok(a.theta < th0 && b.theta < a.theta, `40° out at sea, ${((a.theta * 180) / Math.PI).toFixed(0)}° in 10 m, ${((b.theta * 180) / Math.PI).toFixed(0)}° in 2 m`);
  assert.ok(b.Kr < 1, 'the rays spread: a little lower');
  // over a real floor: a beach along x (the sea to −z) with a headland: the crests (lines of equal
  // travel time to the shore) run along the depth contours, the wave runs in towards the shore
  const sim = createSimulation({ world: { size: [30, 6, 30], h: 0.5, ground: 'soil' }, weather: { windSpeed: 8 }, noFire: true, objects: [
    { type: 'terrain', params: { width: 30, depth: 30, base: 1, surface: 'sand', areas: [
      { name: 'Shore', shape: 'rectangle', x: 0, z: 15, width: 40, depth: 60, height: 3, slope: 20, profile: 'linear', surface: 'sand' },
    ] }, x: 15, z: 15 }] });
  const w = sim.world;
  w.sea = { level: 3.5, box: [0, 0, 0, 0] };
  const SF = seaFloor(w, 5);
  const S = shoreWave(SF, { Hs: 1, Tp: 5 }, 15, 1, 0);
  assert.ok(S && S.m > 0, 'in the shallows: the shore\'s wave');
  assert.ok(S.dir[1] > 0.9, `running in to the shore (+z): dir ${S.dir.map((v) => v.toFixed(2))}`);
  const near = shoreWave(SF, { Hs: 1, Tp: 5 }, 15, 9, 0);
  assert.ok(near.H > 0 && near.k > S.k * 1.2, `shorter nearer the shore (k ${S.k.toFixed(2)} → ${near.k.toFixed(2)})`);
});

test('the tide follows the moon and the sun: two highs a lunar day, springs at new and full moon, neaps at the quarters', () => {
  const W = { year: 2026, latitude: 51.5, longitude: 0, utcOffset: 0, tideRange: 4 };
  // a day's tides, every 10 minutes
  const day = (d) => {
    const eta = [];
    for (let t = 0; t < 25; t += 1 / 6) eta.push(tideAt({ ...W, day: d }, t).eta);
    let highs = 0;
    for (let k = 1; k < eta.length - 1; k++) if (eta[k] > eta[k - 1] && eta[k] >= eta[k + 1]) highs++;
    return { range: Math.max(...eta) - Math.min(...eta), highs };
  };
  // springs and neaps: the moon's age (sim/sky.js) and the range over a month
  const month = [];
  for (let d = 95; d < 125; d++) month.push({ d, ...day(d), spring: tideAt({ ...W, day: d }, 12).spring });
  const sp = month.reduce((a, b) => (b.spring > a.spring ? b : a)), np = month.reduce((a, b) => (b.spring < a.spring ? b : a));
  assert.ok(sp.range > 2 * np.range, `springs ${sp.range.toFixed(2)} m (day ${sp.d}), neaps ${np.range.toFixed(2)} m (day ${np.d})`);
  assert.ok(sp.range > 3 && sp.range < 5.5, `the spring range is the scene's (4 m): ${sp.range.toFixed(2)}`);
  assert.ok(sp.highs >= 2, `two high waters a day at springs (${sp.highs})`);
  // the high water comes ~50 minutes later each day (the moon's day)
  const highAt = (d) => {
    let best = -9, at = 0;
    for (let t = 0; t < 14; t += 1 / 60) {
      const e = tideAt({ ...W, day: d, tideDiurnal: 0 }, t).eta;
      if (e > best) (best = e), (at = t);
    }
    return at;
  };
  const lag = (highAt(sp.d + 1) - highAt(sp.d)) * 60;
  assert.ok(lag > 30 && lag < 70, `the next day's high ${lag.toFixed(0)} min later`);
  assert.equal(tideAt({ ...W, tideRange: 0, day: 100 }, 12).eta, 0, 'no range: no tide');
});

test('in the simulation: the sea\'s level rises and falls with the tide, and what floats with it', () => {
  const sim = createSimulation({ world: { size: [20, 6, 20], h: 0.5, ground: 'soil' }, weather: { windSpeed: 2, day: 107, time: 6 }, noFire: true, objects: [
    { type: 'terrain', params: { width: 20, depth: 20, base: 1, surface: 'sand', level: 1.5, sea: true, tideRange: 4, fetch: 20, areas: [
      { name: 'Shore', shape: 'rectangle', x: 0, z: 10, width: 40, depth: 20, height: 3, slope: 14, profile: 'linear', surface: 'sand' },
    ] }, x: 10, z: 10 }] });
  const w = sim.world;
  assert.ok(w.sea && w.sea.tideRange === 4 && w.sea.fetch === 20, "the terrain's sea, its tidal range and fetch (the Terrain editor's)");
  const mean = w.sea.level; // (the terrain's base water level, in the world)
  const levels = [];
  for (let t = 6; t <= 18.01; t += 1) {
    sim.weather.time = t;
    sim.step(sim.dt);
    sim.step(1.01);
    levels.push(w.sea.level);
  }
  const lo = Math.min(...levels), hi = Math.max(...levels);
  assert.ok(hi - lo > 2.5, `low ${lo.toFixed(2)} m, high ${hi.toFixed(2)} m over the day`);
  assert.ok(Math.abs(w.sea.level0 - mean) < 1e-9 && lo < mean && hi > mean, "about the scene's mean level");
  assert.equal(sim.weather.fetch, 20, "the wind's fetch over it");
  assert.ok(w.seaFloor && Math.abs(w.seaFloor.level - w.sea.level) <= w.h * 0.5 + 1e-6, 'the sea floor field follows the level');
  void speeds;
});
