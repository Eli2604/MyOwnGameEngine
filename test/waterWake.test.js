import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { wakeField, wakeBody, stepWake, waveSpeed, wakeHalfAngle, bowWave, legSplash, armSplash, wheelSheet, wakeAt, stepWaterFx, WAKE } from '../src/sim/waterWake.js';
import { wade } from '../src/sim/wading.js';

const deg = (r) => (r * 180) / Math.PI;

/** A tank of still water `depth` deep (land where wall(x, z)); a body driven along +x at V for a while. */
function drive(V, depth, { beam = 0.35, len = 0.35, wall = null } = {}) {
  const w = { time: 0 };
  const F = wakeField(w);
  F.depthAt = (_, x, z) => (wall?.(x, z) ? null : { depth, surface: 0 });
  w.wakeFocus = [0, 0];
  const dt = 1 / 60, T = Math.min(7, 26 / V);
  let x = -14;
  for (let t = 0; t < T; t += dt) {
    w.time = t;
    wakeBody(w, { p: [x, 0, 0], v: [V, 0], depth, beam, length: len });
    stepWake(w, dt);
    x += V * dt;
  }
  return { w, F, x };
}

/** The V's half angle (deg) D m behind the body: the outermost the water stirs (> 4 mm) at that distance. */
function armAngle(F, x, D) {
  const i = Math.floor((x - D - F.x0) / F.cell);
  let edge = 0;
  for (let j = 0; j < F.n; j++) {
    const z = F.z0 + (j + 0.5) * F.cell;
    if (z > 0.3 && Math.abs(F.eta[i + F.n * j]) > 0.004) edge = Math.max(edge, z);
  }
  return deg(Math.atan2(edge, D));
}

/** Its bow wave: the highest the water stands just ahead of it. */
function bowOf(F, x) {
  const j = Math.floor(-F.z0 / F.cell);
  let m = -1;
  for (let i = Math.floor((x - F.x0) / F.cell); i < Math.floor((x + 1.5 - F.x0) / F.cell); i++) m = Math.max(m, F.eta[i + F.n * j]);
  return m;
}

test('the V behind a body faster than the waves: its half angle asin(c/V), narrower the faster and the shallower', () => {
  const at = (V, h) => {
    const { F, x } = drive(V, h);
    return armAngle(F, x, 6);
  };
  const a4 = at(4, 0.4), a6 = at(6, 0.4), a4s = at(4, 0.1);
  const m4 = deg(wakeHalfAngle(4, 0.4, true)), m6 = deg(wakeHalfAngle(6, 0.4, true)), m4s = deg(wakeHalfAngle(4, 0.1, true));
  assert.ok(a6 < a4, `faster, narrower (${a4.toFixed(1)}° at 4 m/s, ${a6.toFixed(1)}° at 6)`);
  assert.ok(a4s < a4, `shallower, narrower (${a4s.toFixed(1)}° in 0.1 m, ${a4.toFixed(1)}° in 0.4)`);
  for (const [a, m] of [[a4, m4], [a6, m6], [a4s, m4s]]) assert.ok(Math.abs(a - m) < 0.35 * m + 2, `near the Mach angle (${a.toFixed(1)}° against ${m.toFixed(1)}°)`);
  // Havelock's angle: Kelvin's 19.47° in deep water, opening towards Fh = 1, asin(1/Fh) past it
  assert.ok(Math.abs(deg(wakeHalfAngle(2, 10)) - 19.47) < 0.01);
  assert.ok(deg(wakeHalfAngle(2.8, 1)) > 40);
  assert.ok(Math.abs(deg(wakeHalfAngle(6, 1)) - deg(Math.asin(Math.sqrt(9.81) / 6))) < 1e-6);
  // slower than the waves: no V, rings out ahead of it
  assert.equal(wakeHalfAngle(1.2, 0.4, true), Math.PI / 2);
  assert.ok(waveSpeed(0.1) < waveSpeed(0.2) && waveSpeed(5) === waveSpeed(WAKE.hDisp));
});

test('the bow wave: higher the faster, no higher than the depth allows; the trough behind', () => {
  const b3 = bowOf(drive(3, 0.4).F, drive(3, 0.4).x);
  const r4 = drive(4, 0.4), b4 = bowOf(r4.F, r4.x);
  const s4 = drive(4, 0.1), bs = bowOf(s4.F, s4.x);
  assert.ok(b4 > b3 && b3 > 0.02, `faster, higher (${b3.toFixed(3)} → ${b4.toFixed(3)} m)`);
  assert.ok(bs < b4, `shallow water: lower (${bs.toFixed(3)} m)`);
  assert.ok(bowWave({ V: 4, depth: 0.1 }) <= 0.06 + 1e-9);
  assert.ok(bowWave({ V: 2, depth: 1 }) < bowWave({ V: 4, depth: 1 }));
  assert.equal(bowWave({ V: 0, depth: 1 }), 0);
  // the water drawn down behind him
  const j = Math.floor(-r4.F.z0 / r4.F.cell), i = Math.floor((r4.x - 0.4 - r4.F.x0) / r4.F.cell);
  let lo = 0;
  for (let k = -2; k <= 1; k++) lo = Math.min(lo, r4.F.eta[i + k + r4.F.n * j]);
  assert.ok(lo < -0.01, `a trough behind (${lo.toFixed(3)} m)`);
  // a car through a ford: a bigger bow wave than a man's
  const car = drive(5, 0.5, { beam: 1.8, len: 4.2 });
  assert.ok(bowOf(car.F, car.x + 2.1) > b4, 'a car pushes up more');
});

test('the waves spread and reflect a little off a bank, dying on it', () => {
  const ring = (wallAt) => {
    const w = { time: 0 };
    const F = wakeField(w);
    F.depthAt = (_, x) => (x > wallAt ? null : { depth: 0.4, surface: 0 });
    w.wakeFocus = [0, 0];
    // a bump let go at x = 0
    wakeBody(w, { p: [0, 0, 0], v: [0.3, 0], depth: 0.4, beam: 0.6, length: 0.6 });
    stepWake(w, 1 / 60);
    for (let j = 0; j < F.n; j++)
      for (let i = 0; i < F.n; i++) {
        const x = F.x0 + (i + 0.5) * F.cell, z = F.z0 + (j + 0.5) * F.cell;
        F.eta[i + F.n * j] = F.wet[i + F.n * j] ? 0.1 * Math.exp(-(x * x + z * z) / 0.18) : 0;
        F.vel[i + F.n * j] = 0;
      }
    // the probe at x = 2: out (the first pass), and back off the bank (the second)
    const pi = Math.floor((2 - F.x0) / F.cell), pj = Math.floor(-F.z0 / F.cell);
    let first = 0, second = 0;
    const c = waveSpeed(0.4);
    for (let t = 0; t < 7; t += 1 / 60) {
      w.time = t;
      // (someone stirring far off keeps it live)
      wakeBody(w, { p: [-15, 0, 15], v: [0.2, 0], depth: 0.4, beam: 0.1, length: 0.1 });
      stepWake(w, 1 / 60);
      const e = Math.abs(F.eta[pi + F.n * pj]);
      if (t < (2 + 1) / c) first = Math.max(first, e);
      else if (t > (2 * wallAt - 2 - 0.5) / c && t < (2 * wallAt - 2 + 1.5) / c) second = Math.max(second, e);
    }
    return { first, second };
  };
  const R = ring(4);
  assert.ok(R.first > 0.005, `the ring passes (${R.first.toFixed(4)} m)`);
  assert.ok(R.second > 0.03 * R.first, `some comes back (${(R.second / R.first).toFixed(2)})`);
  assert.ok(R.second < 0.6 * R.first, `most dies on the bank (${(R.second / R.first).toFixed(2)})`);
});

test('splashes by speed: a walk none, a run more and higher, a sprint most; arms swimming; wheels a sheet', () => {
  assert.equal(legSplash(1.0, 0.3), null, 'a walk');
  const j = legSplash(2.5, 0.3), r = legSplash(5, 0.3);
  assert.ok(j && r && r.S > j.S && r.vUp > j.vUp && r.kg > j.kg, 'a run throws more, higher');
  assert.ok(legSplash(5, 0.05).S < r.S, 'ankle deep less');
  assert.ok(legSplash(5, 1.0) == null || legSplash(5, 1.0).S < r.S, 'waist deep: his legs push through');
  assert.equal(armSplash(0.1), null, 'treading water');
  assert.ok(armSplash(1.2).S > armSplash(0.6).S);
  assert.equal(wheelSheet(0.8, 0.3), null, 'creeping through');
  assert.ok(wheelSheet(8, 0.3).kg > wheelSheet(3, 0.3).kg && wheelSheet(8, 0.3).vUp > wheelSheet(3, 0.3).vUp);
  assert.ok(wheelSheet(5, 0.3, 0.6).kg > wheelSheet(5, 0.3, 0.25).kg, 'a track wider than a tyre');
});

// a ford across the world (z 4..8), still water 0.4 m deep
function ford() {
  const sim = createSimulation({ world: { size: [20, 4, 12], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  let g = 0;
  for (let k = w.ny - 1; k >= 0; k--)
    if (w.mat[w.voxelAt(10, (k + 0.5) * w.h, 6)]) {
      g = k + 1;
      break;
    }
  for (let x = 0; x < w.nx; x++) for (let z = 16; z < 32; z++) for (let y = g; y < g + 2; y++) w.setVoxel(w.idx(x, y, z), MAT.water, { liquid: true });
  w.rebuildLists?.();
  w.updateDerived?.();
  return { sim, w, floor: g * w.h };
}

test('a man running through the ford: his bow wave and wake on the water, his feet splashing; walking quietly no splash', () => {
  const { w, floor } = ford();
  w.time = 0;
  const run = { p: [3, floor, 6], v: [4, 0] }, dt = 1 / 60;
  let crowns = 0;
  for (let t = 0; t < 2.5; t += dt) {
    w.time = t;
    const n0 = w.splashFx?.length ?? 0;
    wade(w, run, dt);
    stepWaterFx({ world: w }, dt);
    crowns += Math.max(0, (w.splashFx?.length ?? 0) - n0);
    run.p[0] += run.v[0] * dt;
  }
  assert.ok(w.wake?.placed, 'the field made');
  assert.ok(wakeAt(w, run.p[0] + 0.3, 6) > 0.02, `a bow wave ahead of him (${wakeAt(w, run.p[0] + 0.3, 6).toFixed(3)} m)`);
  // his wake spreading behind, off to the side of his line
  let side = 0;
  for (let x = run.p[0] - 5; x < run.p[0] - 1; x += 0.25) side = Math.max(side, Math.abs(wakeAt(w, x, 7)));
  assert.ok(side > 0.003, `his wake reaches 1 m to the side (${side.toFixed(4)} m)`);
  assert.ok(crowns >= 5, `his feet splash (${crowns})`);
  // walking: no splashes
  const quiet = ford().w;
  quiet.time = 0;
  const walk = { p: [3, floor, 6], v: [1, 0] };
  for (let t = 0; t < 2; t += dt) {
    quiet.time = t;
    wade(quiet, walk, dt);
    walk.p[0] += dt;
  }
  assert.equal((quiet.splashFx ?? []).filter((f) => f.wade).length, 0, 'a walk throws none');
});

test('a car through the ford: a sheet of spray off each side; a car on dry land and nobody in the water cost nothing', () => {
  const { w } = ford();
  w.time = 0;
  const car = { x: 2, y: 0.5, z: 6, spec: { L: 4.2, W: 1.8 } };
  w.cars = [car];
  const dt = 1 / 60;
  for (let t = 0; t < 1.5; t += dt) {
    w.time = t;
    stepWaterFx({ world: w }, dt);
    car.x += 6 * dt;
  }
  const sheets = (w.waveImpacts ?? []).filter((e) => e.wheel);
  assert.ok(sheets.length >= 4, `sheets off its wheels (${sheets.length})`);
  assert.ok(w.wake?.placed && wakeAt(w, car.x + 2.2, 6) > 0.05, 'its bow wave');
  // dry: no field at all
  const dry = createSimulation({ world: { size: [12, 3, 12], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [] }).world;
  dry.cars = [{ x: 2, y: 0.5, z: 6, spec: {} }];
  for (let t = 0; t < 1; t += dt) {
    dry.time = t;
    stepWaterFx({ world: dry }, dt);
    dry.cars[0].x += 5 * dt;
    wade(dry, { p: [6, 0.5, 6], v: [3, 0] }, dt);
  }
  assert.ok(dry.wake == null, 'no field');
  // and once the movers are gone the field stops, then is let go
  for (let t = 0; t < WAKE.free + 1; t += 0.1) stepWaterFx({ world: w }, 0.1);
  assert.ok(w.wake == null, 'let go');
});
