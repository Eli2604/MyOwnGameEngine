import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepFoliage, MAX_GROUND } from '../src/sim/foliage.js';
import { stepSand } from '../src/sim/sand.js';
import { windShelter, SHELTER } from '../src/sim/windShelter.js';

/**
 * What the wind carries across a place (sim/windShelter.js, sim/foliage.js, sim/sand.js; the snow's
 * own: test/snowDrift.test.js): dry leaves blown along the ground till something stops them (a
 * wall's foot, a corner, the lee), piling there; sand blown off a beach carried on across a road.
 */

test('the lee of a wall: slow behind it for some ten heights, the open wind beyond', () => {
  const sim = createSimulation({ world: { size: [30, 5, 10], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'wall', params: { length: 8, height: 1.25, thickness: 0.3, material: 'concrete' }, x: 8, z: 5, rotation: 90 }] });
  const w = sim.world;
  const f = windShelter(w, 1, 0);
  const at = (x, z) => f[Math.floor(x / w.h) + w.nx * Math.floor(z / w.h)];
  assert.ok(at(8.6, 5) < 0.3, `right behind it: ${at(8.6, 5)}`);
  assert.ok(at(12, 5) > at(8.6, 5) && at(12, 5) < 0.9, `further on: ${at(12, 5)}`);
  assert.ok(at(8 + SHELTER.lee * 1.25 + 1, 5) > 0.97, 'some ten heights on: the open wind');
  assert.equal(at(4, 5), 1, 'upwind: the open wind');
  assert.equal(at(12, 0.5), 1, 'beside it: the open wind');
});

test('dry leaves blown across the ground pile up in a corner, against its walls, not through them', () => {
  // two walls meeting at (16, 9): one across x (along z), one along x; the wind blows into the corner
  const sim = createSimulation({
    world: { size: [24, 5, 12], h: 0.25, ground: 'grass' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'wall', params: { length: 8, height: 1.25, thickness: 0.3, material: 'concrete' }, x: 16, z: 5, rotation: 90 },
      { type: 'wall', params: { length: 8.6, height: 1.25, thickness: 0.3, material: 'concrete' }, x: 12.2, z: 9, rotation: 0 }, // (to past the other's end: no gap at the corner)
    ],
  });
  const w = sim.world;
  const L = (w.litter = { flying: [], ground: [], shed: 0, seed: 7 });
  const y0 = (w.colTop[Math.floor(4 / w.h) + w.nx * Math.floor(4 / w.h)] + 1) * w.h;
  for (let i = 0; i < 300; i++) L.ground.push({ p: [3 + (i % 20) * 0.25, y0 + 0.03, 2.5 + Math.floor(i / 20) * 0.25], v: [0, 0, 0], kind: 'leaf', colour: [0.7, 0.4, 0.1], size: 0.07, spin: [0, 0, 0], ph: i, age: 0, wet: 0 });
  const fake = { world: w, weather: { windSpeed: 13, windDir: 25, rain: 0, ambient: 10, season: 'autumn' } };
  for (let k = 0; k < 1800; k++) {
    w.time = (w.time ?? 0) + 0.05;
    stepFoliage(fake, 0.05);
  }
  const all = [...L.ground, ...L.flying];
  assert.ok(all.length <= MAX_GROUND && all.length >= 280, `kept (${all.length})`);
  assert.ok((L.whirled ?? 0) > 100, `whirled up and carried (${L.whirled})`);
  // (none lying in a wall; most kept on its windward side: a few lifted high enough go over it)
  const inWall = L.ground.filter((q) => w.mat[w.idx(Math.floor(q.p[0] / w.h), Math.floor((q.p[1] - 0.02) / w.h), Math.floor(q.p[2] / w.h))]);
  assert.equal(inWall.length, 0, 'none in a wall');
  const near = all.filter((q) => q.p[0] < 16.2 && q.p[2] < 9.2);
  assert.ok(near.length > all.length * 0.75, `stopped by the walls: ${near.length} of ${all.length} on their side`);
  const corner = L.ground.filter((q) => q.p[0] > 12 && q.p[2] > 6);
  assert.ok(corner.length > all.length * 0.4, `piled in the corner: ${corner.length} of ${all.length}`);
  const start = L.ground.filter((q) => q.p[0] < 8.5 && q.p[2] < 6.5);
  assert.ok(start.length < all.length * 0.3, `few left where they lay (${start.length})`);
  // a pile: those come to rest on others lie higher
  const maxY = Math.max(...corner.map((q) => q.p[1]));
  assert.ok(maxY > y0 + 0.08, `a pile (${(maxY - y0).toFixed(3)} m high)`);
});

test('sand blown off a beach is carried on across the road beside it, not stopped at the sand\'s edge', () => {
  const sim = createSimulation({
    world: { size: [24, 4, 8], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'terrain', params: { width: 24, depth: 8, base: 0.5, surface: 'sand', areas: [{ name: 'Road', shape: 'rectangle', x: 2, z: 0, width: 4, depth: 8, height: 0, slope: 0, surface: 'paving' }] }, x: 12, z: 4 }],
  });
  const w = sim.world;
  const fake = { world: w, weather: { windSpeed: 11, windDir: 0, rain: 0, sunshine: 0.8, ambient: 18 } };
  for (let t = 0; t < 120; t++) stepSand(fake, 1);
  const F = w.sand;
  const col = (x, z) => Math.floor(x / w.h) + w.nx * Math.floor(z / w.h);
  // the road: x 12..16 (paving); its far side, past the first column
  assert.ok(!F.sand[col(14, 4)], 'the road is not sand');
  assert.ok(F.drift[col(12.2, 4)] > 0, 'a skin on its first column');
  assert.ok(F.drift[col(14.5, 4)] > 0, `carried on across it (${F.drift[col(14.5, 4)]})`);
  assert.ok(F.skin?.size > 10, 'the skin carried on');
});
