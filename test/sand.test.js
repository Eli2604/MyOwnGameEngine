import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation, buildWorld } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { stepSand, sandAt, sandFlux, sandThreshold, frictionSpeed, thresholdWind, SAND } from '../src/sim/sand.js';
import { PuddleField } from '../src/sim/rainPuddles.js';
import { MATERIALS } from '../src/sim/materials.js';
import { campIslandLayout } from '../tools/authoring/lands/campIsland.js';
import { CAMP_ISLAND_TERRAIN, CAMP_ISLAND_CENTRE } from './campIslandFrame.mjs';
import { beachGround } from '../tools/authoring/lands/beach.js';

const LONG = { timeout: 10 * 60 * 1000 };

// a flat field of dry sand (20 × 10 m), optionally a crate standing on it
function field(objects = [], h = 0.25) {
  const sim = createSimulation({
    world: { size: [20, 4, 10], h, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'terrain', params: { width: 20, depth: 10, base: 0.5, surface: 'sand', areas: [] }, x: 10, z: 5 }, ...objects],
  });
  const w = sim.world;
  const fake = { world: w, weather: { windSpeed: 0, windDir: 0, rain: 0, sunshine: 0.8, ambient: 18 } };
  return { sim, w, fake };
}
const run = (fake, s, wind) => {
  Object.assign(fake.weather, wind);
  for (let t = 0; t < s; t++) stepSand(fake, 1);
};

test('the physics: Bagnold\'s threshold for fine dry sand, the flux rising steeply above it', () => {
  const ut = sandThreshold();
  assert.ok(ut > 0.2 && ut < 0.25, `u*t ${ut.toFixed(3)} m/s`);
  const U = thresholdWind(2);
  assert.ok(U > 5 && U < 6.5, `the wind at 2 m that lifts it: ${U.toFixed(2)} m/s`);
  assert.equal(sandFlux(frictionSpeed(U * 0.98)), 0, 'under it: nothing');
  assert.equal(sandFlux(frictionSpeed(4)), 0);
  const q = (u) => sandFlux(frictionSpeed(u));
  assert.ok(q(7) > 0);
  // steeper than the cube of the wind above the threshold (Lettau–Lettau)
  assert.ok(q(10) / q(7) > (10 / 7) ** 3, `q(10)/q(7) = ${(q(10) / q(7)).toFixed(2)}`);
  assert.ok(q(14) / q(10) > (14 / 10) ** 3);
  // a strong wind: some hundredths of a kg per metre a second (Bagnold's measures)
  assert.ok(q(12) > 0.01 && q(12) < 0.1, `q(12 m/s) ${q(12).toFixed(4)} kg/m/s`);
  // damp sand needs more; wet none
  assert.ok(sandFlux(frictionSpeed(9), 0.05) < sandFlux(frictionSpeed(9), 0));
  assert.equal(sandFlux(frictionSpeed(20), SAND.wetStop), 0);
});

test('dry sand: still under the threshold, blowing above it, more in a stronger wind', () => {
  const { w, fake } = field();
  run(fake, 60, { windSpeed: 4.5, windDir: 0 });
  assert.ok(w.sand.cols.length > 2000, `sand columns (${w.sand.cols.length})`);
  assert.equal(w.sand.moving, 0, 'a breeze: nothing moves');
  assert.ok(w.sand.cols.every((c) => w.sand.drift[c] === 0), 'nothing drifts');
  run(fake, 5, { windSpeed: 8 });
  const s8 = sandAt(w, 10, 5);
  assert.ok(s8 && !s8.wet && s8.q > 0, 'a fresh wind: it moves');
  assert.ok(w.sand.moving > w.sand.cols.length * 0.8, 'all over the field');
  run(fake, 2, { windSpeed: 13 });
  assert.ok(sandAt(w, 10, 5).q > s8.q * 4, `13 m/s: far more (${sandAt(w, 10, 5).q.toFixed(4)} vs ${s8.q.toFixed(4)})`);
});

test('wet sand does not move: in the rain, after it until it dries', () => {
  const { w, fake } = field();
  w.puddles = new PuddleField(w, 0);
  run(fake, 5, { windSpeed: 12, rain: 4 });
  assert.equal(w.sand.moving, 0, 'raining: none moves');
  assert.ok(sandAt(w, 10, 5).wet);
  // the rain stops: still wet a while, then it dries (sun, wind) and blows again
  run(fake, 300, { rain: 0 });
  assert.equal(w.sand.moving, 0, 'five minutes on: still damp');
  run(fake, 3600, {});
  assert.ok(!sandAt(w, 10, 5).wet && sandAt(w, 10, 5).q > 0, 'an hour on: dry, blowing again');
});

test('the beach model: a wet strand by the sea that stays, the dry sand above it blowing; dunes with marram, driftwood', () => {
  const sim = createSimulation({
    world: { size: [24, 6, 30], h: 0.25, ground: 'none' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'beach', params: { length: 24, depth: 30, seaLevel: 1.5, offshore: 4, seed: 3 }, x: 12, z: 15 }],
  });
  const w = sim.world;
  assert.ok(w.sea, 'a sea');
  const fake = { world: w, weather: { windSpeed: 12, windDir: 270, rain: 0, sunshine: 0.8 } }; // (onshore: towards −z)
  run(fake, 3, {});
  const F = w.sand;
  let strand = 0, dry = 0, dryMoving = 0, strandMoving = 0;
  for (const c of F.cols) {
    if (F.strand[c]) {
      strand++;
      if (F.q[c] > 0) strandMoving++;
    } else {
      dry++;
      if (F.q[c] > 0) dryMoving++;
    }
  }
  assert.ok(strand > 200 && dry > 200, `strand ${strand}, dry ${dry}`);
  assert.equal(strandMoving, 0, 'the strand is wet: the wind does not lift it');
  assert.ok(dryMoving > dry * 0.3, `the dry sand blows (${dryMoving} of ${dry})`);
  // the strand at the waterline, the dry sand above it
  const zw = 15 + 15 - 4; // (the waterline: its depth's edge less the offshore)
  assert.ok(sandAt(w, 12, zw - 1.5)?.strand, 'by the water: the strand');
  assert.ok(sandAt(w, 12, zw - 7) && !sandAt(w, 12, zw - 7).strand, 'up the beach: dry');
  const count = (name) => {
    let n = 0;
    for (let i = 0; i < w.N; i++) if (w.mat[i] && MATERIALS[w.mat[i]].name === name) n++;
    return n;
  };
  assert.ok(count('grass') > 30, 'marram on the dunes');
  // driftwood is drawn logs, not voxels (render/shore.js driftLog; models/voxelizer.js puts it in w.shore.drift)
  assert.ok((w.shore?.drift?.length ?? 0) >= 1, 'driftwood');
});

test('sand drifts up in the lee of what stands in the wind, over time', () => {
  // a crate in the middle of the field, the wind along +x
  const { w, fake } = field([{ type: 'crate', params: { size: 1.0 }, x: 10, z: 5, y: 'auto' }]);
  const at = (x, z) => w.sand.drift[Math.floor(x / w.h) + w.nx * Math.floor(z / w.h)];
  run(fake, 1800, { windSpeed: 12, windDir: 0 });
  const lee = (at(11.2, 5) + at(11.7, 5) + at(12.2, 5)) / 3; // (just behind it)
  const open = (at(5, 2) + at(5.5, 2) + at(6, 2)) / 3; // (upwind, off to the side: the open field)
  const front = at(9.4, 5); // (against its windward face)
  assert.ok(lee > 0.01, `half an hour: ${(lee * 100).toFixed(1)} cm in its lee`);
  assert.ok(lee > open + 0.01, `more than in the open (${(open * 100).toFixed(2)} cm)`);
  assert.ok(front > open, 'and piled against its face');
  // the shelter: the wind behind it a fraction of the open's
  assert.ok(sandAt(w, 11.5, 5).shelter < 0.5 && sandAt(w, 5, 2).shelter === 1);
  // the upwind edge of the field is scoured
  assert.ok(at(0.3, 5) < 0, 'the windward edge: scoured');
});

test('a drift a voxel deep becomes a voxel of sand', () => {
  const { w, fake } = field([{ type: 'crate', params: { size: 1.0 }, x: 10, z: 5, y: 'auto' }], 0.25);
  run(fake, 2, { windSpeed: 12, windDir: 0 });
  const c = Math.floor(11.4 / w.h) + w.nx * Math.floor(5 / w.h);
  const y0 = w.sand.y[c];
  // (a drift a voxel deep over a patch: no slope to slide down)
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) w.sand.drift[c + dx + w.nx * dz] = w.h * 1.01;
  run(fake, 1, {});
  assert.ok(Math.abs(w.sand.y[c] - y0 - w.h) < 1e-6, 'the column a voxel higher');
  assert.equal(MATERIALS[w.mat[w.sand.top[c]]].name, 'beachSand');
});

test('the camp island: a sandy beach on its south shore, the wet strand by the sea, dry sand and dunes above it', LONG, () => {
  const T = CAMP_ISLAND_TERRAIN;
  const L = campIslandLayout(T);
  assert.ok(T.beach !== false && L.beach, 'the beach on');
  // its profile: the strand just over the sea, the dry beach higher, the dunes higher still
  assert.ok(beachGround(2, 0).y < 0.25 && beachGround(7, 0).y > 0.25 && beachGround(12.5, 0).y > 1);
  const { world: w } = buildWorld({ ...cloneScene(SCENARIOS.carrier), zone: 'camp' });
  const fake = { world: w, weather: { windSpeed: 11, windDir: 270, rain: 0, sunshine: 0.8 } }; // (onshore on the south shore)
  stepSand(fake, 1);
  const F = w.sand;
  const [CX, CZ] = CAMP_ISLAND_CENTRE;
  let strand = 0, dry = 0, blowing = 0;
  for (const c of F.cols) {
    const lx = ((c % w.nx) + 0.5) * w.h - CX, lz = (((c / w.nx) | 0) + 0.5) * w.h - CZ;
    const b = L.beach.at(lx, lz);
    if (!b || b.w < 1 || b.s > L.beach.total) continue;
    if (F.strand[c]) strand++;
    else {
      dry++;
      if (F.q[c] > 0) blowing++;
    }
  }
  assert.ok(strand > 300, `the wet strand (${strand} columns)`);
  assert.ok(dry > 300, `the dry beach and dunes (${dry} columns)`);
  assert.ok(blowing > dry * 0.2, `a stiff onshore wind blows its dry sand (${blowing})`);
  // marram on the dunes and driftwood on the beach (within the beach)
  let grass = 0, wood = 0;
  for (let c = 0; c < w.nx * w.nz; c++) {
    const lx = ((c % w.nx) + 0.5) * w.h - CX, lz = (((c / w.nx) | 0) + 0.5) * w.h - CZ;
    const b = L.beach.at(lx, lz);
    if (!b || b.w < 1 || b.s > L.beach.total) continue;
    const cx = c % w.nx, cz = (c / w.nx) | 0;
    for (let y = 0; y < w.ny; y++) {
      const m = w.mat[cx + w.nx * (y + w.ny * cz)];
      if (!m) continue;
      const name = MATERIALS[m].name;
      if (name === 'grass') grass++;
      if (name === 'wood') wood++;
    }
  }
  assert.ok(grass > 100, `marram tufts (${grass})`);
  // (driftwood is drawn logs, not voxels: w.shore.drift)
  const logs = w.shore?.drift?.length ?? 0;
  assert.ok(logs >= 1, `driftwood (${logs} logs)`);
});
