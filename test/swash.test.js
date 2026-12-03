// The swash (docs/TODO.md, dunes 2026-12-02): the breaking wave, its run-up and its backwash one
// surface; the same wave's phase on the sea and on the sand; the water drawing back, the sand drying.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swashAt, swashThick, swashLeft, swashFrontAt, swashGroup, swashGroupAt, swashJit, shoreWave, seaFloor, SWASH_RUN, shoalFactor, floorAt } from '../src/sim/seaState.js';
import { groundElevation, elevByte, ELEV } from '../src/render/ocean.js';

test('one wave, one swash: it starts as the crest reaches the waterline, runs up and draws back under the still level', () => {
  assert.ok(Math.abs(swashFrontAt(0) + SWASH_RUN.down) < 1e-9, 'it starts from the run-down');
  assert.ok(Math.abs(swashFrontAt(SWASH_RUN.up) - 1) < 1e-9, 'at its reach when the uprush ends');
  assert.ok(Math.abs(swashFrontAt(0.99999) + SWASH_RUN.down) < 1e-3, 'back under the still level when the next comes');
  for (let p = 0.02; p < SWASH_RUN.up; p += 0.02) assert.ok(swashFrontAt(p) > swashFrontAt(p - 0.02));
  for (let p = SWASH_RUN.up + 0.02; p < 1; p += 0.02) assert.ok(swashFrontAt(p) < swashFrontAt(p - 0.02), 'drawing back, not vanishing');
  // the same wave count: a crest (phase 3π/2 + 2πn) at the waterline is the swash's phase 0
  const Tp = 6, x = 12, z = 7;
  for (const t of [3.1, 17.4, 55]) {
    const u = t / Tp + swashJit(x, z);
    const S = swashAt(x, z, t, 0.3, Tp);
    assert.ok(Math.abs(((u - 0.75) % 1 + 1) % 1 - S.ph) < 1e-9);
  }
});

test('the waves come in groups; the swash of each its own reach, the sea\'s wave as high', () => {
  const g = Array.from({ length: 200 }, (_, n) => swashGroup(n));
  assert.ok(Math.min(...g) >= 0.7 && Math.max(...g) <= 1.3);
  const mean = g.reduce((a, b) => a + b) / g.length;
  assert.ok(Math.abs(mean - 1) < 0.06, `mean ${mean}`);
  for (let n = 0; n < 20; n++) assert.ok(Math.abs(swashGroupAt(n + 0.75) - swashGroup(n)) < 1e-9, 'each crest its own wave');
  // continuous from crest to crest (no step in the sea's surface)
  for (let u = 0; u < 20; u += 0.01) assert.ok(Math.abs(swashGroupAt(u + 0.01) - swashGroupAt(u)) < 0.03);
});

test('the sheet: thin at its front, deeper behind, under the sand past it; the sand drying after', () => {
  assert.ok(swashThick(0.001, 0.1, 0.1) < 0.01 && swashThick(0.1, 0.1, 0.1) > 0.05 && swashThick(1, 0.1, 0.1) === 0.1);
  assert.ok(swashThick(-0.01, 0.1, 0.1) < 0, 'past the front: under the sand');
  assert.ok(swashThick(0.1, 0.9, 0.1) < swashThick(0.1, 0.1, 0.1), 'thinner as it drains');
  // a point on the sand: under it, then left (the time since growing), then under the next one
  const Tp = 6, R = 0.3, x = 3, z = 4, e = 0.05;
  let under = 0, left = 0, last = 0, grew = true;
  for (let t = 0; t < 60; t += 0.05) {
    const L = swashLeft(x, z, e, t, R, Tp);
    if (L === 0) under++;
    else if (Number.isFinite(L)) {
      left++;
      if (last > 0 && L < last - 1e-9 && L > 0.2) grew = false;
    }
    last = L;
  }
  assert.ok(under > 0 && left > 0 && grew, `${under} under, ${left} drying`);
});

test('no waves on the sand at the waterline: the sea there does not rise over the beach and sink under it', () => {
  assert.equal(shoalFactor(0, 1.7, 5.8), 0);
  assert.ok(shoalFactor(0.05, 1.7, 5.8) < 0.03);
});

test('the shore\'s wave in the simulation has the same wave count (heightAt, the boats)', () => {
  const nx = 40, nz = 40, ny = 20, h = 0.5;
  const mat = new Uint8Array(nx * ny * nz);
  // a beach rising along z
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { const top = Math.round(2 + z * 0.15); for (let y = 0; y <= top; y++) mat[x + nx * (y + ny * z)] = 1; }
  const w = { nx, ny, nz, h, mat, sea: { level: 5 } };
  const SF = seaFloor(w, 5, 5);
  const W = shoreWave(SF, { Hs: 1, Tp: 5 }, 10, 3, 2);
  assert.ok(W && W.m > 0);
  const T = floorAt(SF, SF.time, 10, 3);
  assert.ok(Math.abs(W.phase / (2 * Math.PI) - ((T + 2) / 5 + swashJit(10, 3))) < 1e-9, 'its wave count: the travel time, the time, the crests wandering');
});

test('the ground\'s height over the still sea for the swash: terraces smoothed into a slope, water as its depth', () => {
  const nx = 60, nz = 4, ny = 20, h = 0.25;
  const mat = new Uint8Array(nx * ny * nz);
  const colTop = new Int16Array(nx * nz);
  const level = 2;
  // a 1:12 beach of steps a voxel high: the top rises a voxel every 12 columns along x
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { const top = 6 + Math.floor(x / 12); colTop[x + nx * z] = top; for (let y = 0; y <= top; y++) mat[x + nx * (y + ny * z)] = 1; }
  const raw = new Float32Array(nx * nz), fine = new Float32Array(nx * nz);
  for (let c = 0; c < nx * nz; c++) { const d = level - (colTop[c] + 1) * h; raw[c] = Math.max(0, d); fine[c] = Math.max(0, d); }
  const E = groundElevation({ nx, ny, nz, h, mat, colTop }, raw, fine, level);
  // on land it rises steadily, not in steps
  let worst = 0;
  for (let x = 14; x < 46; x++) worst = Math.max(worst, Math.abs(E[x + 1 + nx] - E[x + nx] - h / 12));
  assert.ok(worst < 0.02, `steps smoothed (${worst.toFixed(4)} m off the slope a column)`);
  assert.equal(elevByte(ELEV[0] - 1), 0);
  assert.equal(elevByte(ELEV[1] + 1), 255);
});
