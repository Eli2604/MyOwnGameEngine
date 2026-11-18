import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudLayer, cloudDensity, sunThroughClouds } from '../src/sim/clouds.js';
import { zoneWeight, weatherAt } from '../src/sim/weatherZones.js';
import { createSimulation } from '../src/sim/createSimulation.js';

const shadowShare = (L, sun) => {
  let s = 0, n = 0;
  for (let x = 0; x < 6000; x += 60) for (let z = 0; z < 6000; z += 60) (s += sunThroughClouds(L, x, 0, z, sun) < 0.6 ? 1 : 0), n++;
  return s / n;
};
const SUN = [0.4, 0.8, 0.3].map((v, _, a) => v / Math.hypot(...a));

test('clouds: their shadows cover about as much of the ground as the clouds the sky', () => {
  for (const cover of [0.2, 0.5, 0.8]) {
    const L = cloudLayer({ clouds: cover, cloudKind: 'cumulus', windSpeed: 5 }, 0);
    const s = shadowShare(L, SUN);
    assert.ok(Math.abs(s - cover) < 0.22, `cover ${cover}: shadow on ${(s * 100).toFixed(0)}% of the ground`);
  }
  // a clear sky casts none; an overcast one shades it all
  assert.equal(shadowShare(cloudLayer({ clouds: 0 }, 0), SUN), 0);
  assert.ok(shadowShare(cloudLayer({ clouds: 1, cloudKind: 'stratus' }, 0), SUN) > 0.9);
  // with no cover given: from the sunshine
  assert.ok(cloudLayer({ sunshine: 0.2 }).cover > cloudLayer({ sunshine: 1 }).cover);
  assert.equal(cloudLayer({ rain: 12 }).kind, 'storm');
});

test('the clouds drift with the wind, and their shadows with them', () => {
  const W = { clouds: 0.5, windSpeed: 8, windDir: 0 };
  const a = cloudLayer(W, 0), b = cloudLayer(W, 60);
  const dx = b.drift[0] - a.drift[0];
  assert.ok(dx > 8 * 60, `aloft faster than at the ground (${dx.toFixed(0)} m in a minute)`);
  // the field one minute on, moved by the drift: the same shape further downwind
  for (const [x, z] of [[100, 200], [900, 50], [2500, 3100]]) assert.ok(Math.abs(cloudDensity(b, x - dx, z) - cloudDensity(a, x, z)) < 1e-6);
  // no sun, no shadow
  assert.equal(sunThroughClouds(a, 0, 0, 0, [0, -0.3, 0.95]), 1);
});

const zone = (params, c = [50, 0, 50]) => ({ params: { width: 40, depth: 20, edge: 6, rain: -1, fog: -1, windSpeed: -1, fogHeight: 8, ...params }, c, across: [1, 0, 0] });

test('a weather zone: its settings inside, the world’s outside, blended over its edge', () => {
  const Z = zone({ rain: 15, fog: 0.8 });
  assert.equal(zoneWeight(Z, 50, 50), 1);
  assert.equal(zoneWeight(Z, 50, 70), 0);
  const mid = zoneWeight(Z, 67, 50);
  assert.ok(mid > 0 && mid < 1, `blended at its edge (${mid.toFixed(2)})`);
  const w = { weatherZones: [Z] };
  const base = { rain: 0, fog: 0, windSpeed: 4 };
  assert.equal(weatherAt(w, base, 50, 50).rain, 15);
  assert.equal(weatherAt(w, base, 50, 50).windSpeed, 4, 'what it leaves (-1) stays the world’s');
  assert.equal(weatherAt(w, base, 0, 0).rain, 0);
});

test('a shower over one hill: rain and puddles there, the rest of the world dry', () => {
  const sim = createSimulation({
    world: { size: [40, 4, 20], h: 0.25, ground: 'soil' },
    weather: { rain: 0, windSpeed: 1, ambient: 12 },
    objects: [
      { type: 'terrain', params: { width: 40, depth: 20, base: 0.5, surface: 'mud', areas: [] }, x: 20, z: 10 },
      { type: 'weatherZone', params: { width: 14, depth: 14, edge: 2, rain: 40 }, x: 10, z: 10 },
    ],
  });
  for (let k = 0; k < 150; k++) sim.step(sim.dt);
  const w = sim.world;
  assert.ok(w.weatherZones?.length === 1);
  assert.ok(w.rainField, 'the rain per column');
  assert.ok(w.puddles, 'water on the ground');
  const wet = w.puddles.depthAt(10, 10), dry = w.puddles.depthAt(32, 10);
  assert.ok(wet > 0.0001, `under the shower (${(wet * 1000).toFixed(2)} mm)`);
  assert.equal(dry, 0, 'dry beyond it');
});

test('a cold zone: on a rainy day it snows there and the snow lies; beside it only rain', () => {
  const sim = createSimulation({
    world: { size: [40, 4, 20], h: 0.25, ground: 'soil' },
    weather: { rain: 10, windSpeed: 0, ambient: 8, snowSpeed: 20 },
    objects: [
      { type: 'terrain', params: { width: 40, depth: 20, base: 0.5, surface: 'soil', areas: [] }, x: 20, z: 10 },
      { type: 'weatherZone', params: { width: 14, depth: 14, edge: 2, temperature: -6 }, x: 10, z: 10 },
    ],
  });
  for (let k = 0; k < 100; k++) sim.step(sim.dt);
  const w = sim.world;
  assert.ok(w.zoneDT, 'the zone’s own temperature');
  assert.ok(w.snow, 'snow falls');
  const S = w.snow;
  const at = (x, z) => S.depth[Math.floor(x / S.sh) + S.sx * Math.floor(z / S.sh)];
  assert.ok(at(10, 10) > 0.001, `snow lying in the cold (${(at(10, 10) * 100).toFixed(2)} cm)`);
  assert.equal(at(32, 10), 0, 'none beside it');
  assert.equal(weatherAt(w, sim.weather, 10, 10).ambient, -6);
});
