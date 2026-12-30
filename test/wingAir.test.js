// FEAT-364 (WP-WINGWASH2): the wings' push written into the air grid's own cells (sim/wingAir.js), not counted twice
// by airAt (sim/airAt.js), bounded and decaying; the grid's smoke carried by it; the snow blown by a wash the way its
// air goes (sim/snowDrift.js washDrift).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { wingSources, stepWingWash, WING } from '../src/sim/wingWash.js';
import { stirWingAir, wingCarried, wingLive, wingMarkR } from '../src/sim/wingAir.js';
import { stepShake, airShakeAt } from '../src/sim/shake.js';
import { airAt } from '../src/sim/airAt.js';
import { washDrift, stepSnowDrift } from '../src/sim/snowDrift.js';
import { surfaceY } from '../src/sim/ground.js';

const G = WING.grid;

function field(surface = null, size = 40, weather = {}) {
  const sim = createSimulation({
    world: { size: [size, 8, size], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0, ...weather },
    noFire: true,
    objects: surface ? [{ type: 'terrain', params: { width: size, depth: size, base: 0.5, surface, snow: 0.3, areas: [] }, x: size / 2, z: size / 2 }] : [],
  });
  const w = sim.world;
  w.time = 0;
  return { sim, w, fake: { world: w, weather: { windSpeed: 0, windDir: 0, rain: 0, sunshine: 0.8, ambient: weather.ambient ?? 18 } } };
}
const dragonAt = (w, x, z, alt) => ({ p: [x, surfaceY(w, x, z, 0) + alt, z], mode: 'air', flapPhase: 0.3, flapAmp: 1, k: 1, health: 600 });
/** The air laid still (as stepAir lays it in a calm), every cell awake, and the wings' push written. */
function stir(w) {
  w.vx.fill(0);
  w.vy.fill(0);
  w.vz.fill(0);
  w.airAwake?.fill(1);
  stirWingAir(w);
}
function withDragon(alt = 3) {
  const F = field(null, 40);
  F.w.dragons = [dragonAt(F.w, 20, 20, alt)];
  F.w.time = 0.1;
  stepWingWash(F.fake, 0.1);
  stepShake({ world: F.w, rand: Math.random }, 0.2);
  F.w.dragons = [];
  return F;
}

test("the dragon's wash is written into the air grid's cells: out along the ground, down under it; airAt counts it once", () => {
  const F = withDragon(3);
  const { w } = F;
  assert.equal(w.wingSrc.length, 1);
  stir(w);
  const s = w.wingSrc[0];
  const gy = s.p[1];
  // the cells 9 m out from under it, half a metre up: blowing outward in the grid itself
  const p = [s.p[0] + 9, gy + 0.5, s.p[2]];
  const a = Math.floor(p[0] / w.ah) + w.anx * (Math.floor(p[1] / w.ah) + w.any * Math.floor(p[2] / w.ah));
  assert.ok(w.vx[a] > 3, `the grid's own cell blows out (${w.vx[a].toFixed(2)} m/s)`);
  assert.ok(wingCarried(w, a), 'the cell is marked as carrying it');
  // under the disc: down
  const b = Math.floor(s.p[0] / w.ah) + w.anx * (Math.floor((gy + 1.5) / w.ah) + w.any * Math.floor(s.p[2] / w.ah));
  assert.ok(w.vy[b] < -2, `down under it (${w.vy[b].toFixed(2)} m/s)`);
  // airAt: the push once (as the field's alone), not twice
  const push = airShakeAt(w, p, [0, 0, 0])[0];
  const got = airAt(w, p).vx;
  assert.ok(Math.abs(got - push) < 0.25 * push, `airAt ${got.toFixed(2)} ≈ the push ${push.toFixed(2)} (not twice)`);
  // where nothing is written (the marks cleared, the cells still): airAt adds the field's push on read
  w.wingAir.M.fill(0);
  w.vx.fill(0);
  w.vy.fill(0);
  w.vz.fill(0);
  assert.ok(Math.abs(airAt(w, p).vx - push) < 0.05 * push, 'read where not written');
  // a sleeping cell does not carry it (airAt lays the weather on it and adds the push)
  w.airAwake ??= new Uint8Array(w.NA);
  stir(w);
  assert.ok(wingCarried(w, a));
  w.airAwake[a] = 0;
  assert.ok(!wingCarried(w, a));
});

test("bounded: a source's push in a cell at most maxU, nothing beyond its reach; its cells woken round it", () => {
  const F = withDragon(2);
  const { w } = F;
  const s = w.wingSrc[0];
  w.wingSrc = [{ ...s, air: { ...s.air, vi: 400 } }];
  stir(w);
  let max = 0;
  for (const a of w.wingAir.cells) max = Math.max(max, Math.hypot(w.vx[a], w.vy[a], w.vz[a]));
  assert.ok(max <= G.maxU + 1e-6 && max > G.maxU * 0.9, `at most maxU (${max.toFixed(2)})`);
  const reach = Math.min(7 * s.air.R, G.reach);
  for (const a of w.wingAir.cells) {
    const ax = a % w.anx, az = Math.floor(a / (w.anx * w.any));
    const r = Math.hypot((ax + 0.5) * w.ah - s.p[0], (az + 0.5) * w.ah - s.p[2]);
    assert.ok(r <= reach + 1e-6, 'within its reach');
  }
  assert.ok(wingMarkR(s) >= reach - 1e-9);
});

test('decaying: a source gone keeps pushing for hold s, then fades as e^(−t / fade); then nothing is left marked', () => {
  const F = withDragon(3);
  const { w } = F;
  const s = w.wingSrc[0];
  const p = [s.p[0] + 9, s.p[1] + 0.5, s.p[2]];
  const a = Math.floor(p[0] / w.ah) + w.anx * (Math.floor(p[1] / w.ah) + w.any * Math.floor(p[2] / w.ah));
  stir(w);
  const v0 = w.vx[a];
  w.wingSrc = [];
  w.time += G.hold * 0.5;
  stir(w);
  assert.ok(Math.abs(w.vx[a] - v0) < 1e-6, 'held');
  w.time += G.hold * 0.5 + G.fade * Math.LN2;
  stir(w);
  assert.ok(Math.abs(w.vx[a] / v0 - 0.5) < 0.02, `half after fade ln 2 (${(w.vx[a] / v0).toFixed(3)})`);
  w.time += 10 * G.fade;
  stir(w);
  assert.equal(w.vx[a], 0);
  assert.equal(wingLive(w).length, 0);
  assert.equal(w.wingAir.cells.length, 0);
  assert.equal(w.wingAir.seen.size, 0);
});

test("the grid's smoke is carried out by the wash (stepAir's advection), not in still air", () => {
  const run = (wash) => {
    const F = withDragon(3);
    const { sim, w } = F;
    const s = w.wingSrc[0];
    if (!wash) w.wingSrc = [];
    // a puff of smoke 6 m out from under it, a metre up
    const x = s.p[0] + 6, y = s.p[1] + 1, z = s.p[2];
    const a0 = Math.floor(x / w.ah) + w.anx * (Math.floor(y / w.ah) + w.any * Math.floor(z / w.ah));
    w.smoke[a0] = 1;
    for (let i = 0; i < 20; i++) sim.step(0.05);
    let m = 0, mx = 0;
    for (let a = 0; a < w.NA; a++) {
      const k = w.smoke[a];
      if (!(k > 1e-6)) continue;
      m += k;
      mx += k * ((a % w.anx) + 0.5) * w.ah;
    }
    return m > 0 ? mx / m - s.p[0] : 0;
  };
  const still = run(false), blown = run(true);
  assert.ok(blown > still + 1, `the smoke's middle out from under it: ${blown.toFixed(2)} m with the wash, ${still.toFixed(2)} without`);
});

test('the snow under a wash blows the way its air goes (read from the grid): scoured under it, banked round it, its mass kept', () => {
  const F = field('snow', 40, { ambient: -6 });
  const { w } = F;
  const S = w.snow;
  assert.ok(S?.depth, 'a snow field');
  F.fake.weather.ambient = -6;
  w.dragons = [dragonAt(w, 20, 20, 2)];
  w.time = 0.1;
  stepWingWash(F.fake, 0.1);
  stepShake({ world: w, rand: Math.random }, 0.2);
  stir(w);
  const total = () => {
    let m = 0;
    for (let j = 0; j < S.depth.length; j++) m += S.depth[j] * S.rho[j];
    return m * S.sh * S.sh;
  };
  const ring = (r0, r1) => {
    let d = 0, n = 0;
    for (let j = 0; j < S.depth.length; j++) {
      if (!S.cover[j]) continue;
      const x = ((j % S.sx) + 0.5) * S.sh, z = (Math.floor(j / S.sx) + 0.5) * S.sh;
      const r = Math.hypot(x - 20, z - 20);
      if (r >= r0 && r < r1) (d += S.depth[j]), n++;
    }
    return d / n;
  };
  const m0 = total();
  const under0 = ring(4, 9), far0 = ring(17, 19);
  const moved = washDrift(F.fake, 1, -8);
  assert.ok(moved.length > 0, 'it moved snow');
  assert.ok(ring(4, 9) < under0 - 1e-4, `scoured under it (${under0.toFixed(4)} → ${ring(4, 9).toFixed(4)} m)`);
  assert.ok(Math.abs(total() - m0) < 1e-6 * m0, 'its mass kept');
  assert.ok(Math.abs(ring(17, 19) - far0) < 1e-9 || ring(17, 19) >= far0, 'none taken far out');
  // in a thaw nothing blows; with the weather calm the sweep still draws the wash's snow blowing
  assert.equal(washDrift(F.fake, 1, 1).length, 0);
  stepSnowDrift(F.fake, 1.5, { clear: 0.5 });
  assert.ok(S.drift.moving > 0, 'drawn blowing (render/snowDrift.js reads S.drift.active)');
});

// FEAT-364 (WP-WASH4): with the air on the GPU the wings' push is written into the GPU grid (the velocity its kernel
// adds to the cells, sim/gpu/airPush.js), as the CPU writes it into vx, vy, vz: bounded, decaying, cleared once gone.
import { gpuAirPush } from '../src/sim/gpu/airPush.js';
import { packWorld, airStepParams, packParams, unpackParams, F as GF, FLAG_SUCK } from '../src/sim/gpu/airLayout.js';
import { emuVelocity } from '../src/sim/gpu/airEmulation.js';

test("with the air on the GPU the wings' push goes into the GPU grid: its velocity kernel adds what the CPU writes", () => {
  const F = withDragon(3);
  const { w } = F;
  // the CPU's push (into vx, vy, vz)
  stir(w);
  const cpu = [Float32Array.from(w.vx), Float32Array.from(w.vy), Float32Array.from(w.vz)];
  // the GPU's: the same push into w.airPush (3 a cell), the cells marked as carrying it, the kernel told to add it
  const P = gpuAirPush(w);
  assert.ok(P && w.airPushOn);
  let most = 0, diff = 0;
  for (let a = 0; a < w.NA; a++)
    for (let k = 0; k < 3; k++) {
      most = Math.max(most, Math.abs(cpu[k][a]));
      diff = Math.max(diff, Math.abs(P[a * 3 + k] - cpu[k][a]));
    }
  assert.ok(most > 3 && diff < 1e-3 * most, `the same push (off by ${diff.toExponential(2)} of ${most.toFixed(2)} m/s)`);
  const s = w.wingSrc[0];
  const a = Math.floor((s.p[0] + 9) / w.ah) + w.anx * (Math.floor((s.p[1] + 0.5) / w.ah) + w.any * Math.floor(s.p[2] / w.ah));
  assert.ok(wingCarried(w, a), 'marked: airAt does not add it again there');
  // the GPU's velocity kernel (its JS emulation, the GPU's layout): the cell's velocity with the push minus without
  const W = { ambient: 18, fog: 0 }, D = { windX: 0, windZ: 0, rainFrac: 0, rh: 0.6 };
  const kernel = () => {
    const b = packWorld(w);
    const Pm = unpackParams(packParams(airStepParams(w, W, D, 0.05, b.tables)));
    emuVelocity(Pm, b);
    return { b, flags: Pm.flags };
  };
  const on = kernel();
  assert.ok(on.flags & FLAG_SUCK, 'the kernel adds the pushed velocity');
  w.airPushOn = false;
  const off = kernel();
  assert.ok(!(off.flags & FLAG_SUCK));
  w.airPushOn = true;
  const vx = (r) => r.b.fields[GF.VX * w.NA + a];
  assert.ok(Math.abs(vx(on) - vx(off) - P[a * 3]) < 1e-3 * Math.abs(P[a * 3]) + 1e-4, `the GPU grid's cell blows out with it (${(vx(on) - vx(off)).toFixed(2)} m/s)`);
  assert.ok(vx(on) - vx(off) > 3);
  // bounded as on the CPU: no cell pushed past maxU (one source)
  for (let c = 0; c < w.NA; c++) assert.ok(Math.hypot(P[c * 3], P[c * 3 + 1], P[c * 3 + 2]) <= G.maxU * (1 + 1e-5) + 1e-4, `cell ${c} pushed past maxU`);
  // decaying: held, faded, then gone: the push cleared, the kernel adds nothing
  w.wingSrc = [];
  w.time += G.hold + G.fade;
  gpuAirPush(w);
  assert.ok(w.airPushOn, 'fading');
  let left = 0;
  for (let c = 0; c < w.NA; c++) left = Math.max(left, Math.abs(P[c * 3]));
  assert.ok(left > 0 && left < 0.5 * most, `fading (${left.toFixed(2)} m/s)`);
  w.time += 20 * G.fade;
  gpuAirPush(w);
  assert.ok(!w.airPushOn && P.every((v) => v === 0), 'gone: cleared');
  assert.ok(!(airStepParams(w, W, D, 0.05, packWorld(w).tables).flags & FLAG_SUCK));
});

test('a world with nothing flying makes no GPU push (the air on the GPU as before)', () => {
  const F = field(null, 20);
  assert.equal(gpuAirPush(F.w), null);
  assert.equal(F.w.airPush, undefined);
  assert.ok(!(airStepParams(F.w, { ambient: 18, fog: 0 }, { windX: 0, windZ: 0, rainFrac: 0, rh: 0.6 }, 0.05, packWorld(F.w).tables).flags & FLAG_SUCK));
});
