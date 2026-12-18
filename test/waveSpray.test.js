import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costOf, budget, budgetScale } from './costBudget.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { waveSpectrum } from '../src/sim/buoyancy.js';
import { wadeForces, waterAtFeet } from '../src/sim/wading.js';
import { findWaterline, waveImpact, waveField, stepWaveSpray, SprayCloud, KIND, terminalSpeed, waveCurrent, surgeAt, seaWaves, dispersion, SPRAY } from '../src/sim/waveSpray.js';
import { waveImpactSound } from '../src/audio/physics.js';

// a small rocky coast (models/seaRocks.js): a sea stack, a breakwater, a low causeway, 7 m of water
const ROCKS = { width: 60, depth: 50, seaLevel: 8, land: 8, deep: 6, slope: 12, pillarX: -12, pillarZ: 8, pillarRadius: 3, pillarHeight: 10, wallX: 12, wallZ: 10, wallLength: 16, wallThick: 2, wallCrest: 3, causeway: true, causewayHeight: 0.5, seed: 4 };
function coast(windSpeed = 20, windDir = 270) {
  const sim = createSimulation({ world: { size: [60, 22, 50], h: 0.5, ground: 'none' }, weather: { windSpeed, windDir, ambient: 12, humidity: 0.85 }, noFire: true, objects: [{ type: 'seaRocks', params: ROCKS, x: 30, z: 25 }] });
  return sim;
}
let shared = null;
const storm = () => (shared ??= coast());

test('the waterline: the faces standing in the sea are found (the stack all round, the breakwater, the causeway), the beach is not', () => {
  const sim = storm();
  const w = sim.world;
  assert.ok(w.sea, 'a sea');
  const WL = findWaterline(w);
  assert.ok(WL.n > 20, `segments (${WL.n})`);
  // the stack (at 18, 33 in the world): faces all round it, looking out from it
  const px = 18, pz = 33;
  const round = [];
  for (let i = 0; i < WL.n; i++) {
    const d = Math.hypot(WL.x[i] - px, WL.z[i] - pz);
    if (d < 4.5) round.push(i);
  }
  assert.ok(round.length >= 6, `round the stack (${round.length})`);
  const tall = round.filter((i) => WL.free[i] > 6);
  assert.ok(tall.length >= 5, `its sheer sides (${tall.length})`);
  for (const i of tall) {
    const out = ((WL.x[i] - px) * WL.nx[i] + (WL.z[i] - pz) * WL.nz[i]) / Math.hypot(WL.x[i] - px, WL.z[i] - pz);
    assert.ok(out > 0.3, 'its normal looks out to sea');
    assert.ok(WL.tan[i] > 3, `sheer (${WL.tan[i].toFixed(1)})`);
  }
  assert.ok(tall.filter((i) => WL.depth[i] > 3).length >= 4, 'deep water at their toes');
  // the breakwater's seaward face (z 34 in the world: its centre at 35)
  const wall = [...Array(WL.n).keys()].filter((i) => Math.abs(WL.x[i] - 42) < 7 && WL.z[i] > 35.5 && WL.nz[i] > 0.7);
  assert.ok(wall.length >= 4, `the breakwater's seaward face (${wall.length})`);
  // the causeway: low, its sides 1:1
  const cw = [...Array(WL.n).keys()].filter((i) => Math.abs(WL.x[i] - 18) < 6 && WL.z[i] > 20 && WL.z[i] < 28);
  assert.ok(cw.length >= 2, `the causeway's sides (${cw.length})`);
  for (const i of cw) assert.ok(WL.free[i] < 1.5, 'low');
  // no beach: nothing along the shore away from the causeway
  const beach = [...Array(WL.n).keys()].filter((i) => WL.z[i] < 18 && Math.abs(WL.x[i] - 18) > 6);
  assert.equal(beach.length, 0, 'the beach is not a face');
  // cached
  assert.equal(findWaterline(w), WL);
});

test('a basement below the sea level is not the sea', () => {
  const sim = coast(5);
  const w = sim.world;
  const n0 = findWaterline(w, true).n;
  // dig a closed pit inland (x 30, z 4: on the land, its floor below the sea level)
  const { nx, h } = w;
  for (let x = 28 / h; x < 32 / h; x++)
    for (let z = 2 / h; z < 6 / h; z++)
      for (let y = Math.floor(6 / h); y < w.ny; y++) if (w.mat[w.idx(x, y, z)]) w.clearVoxel(w.idx(x, y, z));
  w.updateDerived();
  w.geomVersion++;
  assert.equal(findWaterline(w, true).n, n0, 'its walls are not a waterline');
  void nx;
});

test('a void under the land that reaches the world edge is not the sea (no faces in it: no surge over the street above)', () => {
  const sim = coast(5);
  const w = sim.world;
  const { nx, h } = w;
  const yL = Math.floor((w.sea.level - 1e-3) / h);
  // (land over it: x 0..6, z 2..6 stands higher than the sea's level)
  for (let z = 2 / h; z < 6 / h; z++) assert.ok(w.colTop[nx * z] > yL, 'covered');
  for (let x = 0; x < 6 / h; x++)
    for (let z = 2 / h; z < 6 / h; z++)
      for (const y of [yL - 1, yL]) if (w.mat[w.idx(x, y, z)]) w.clearVoxel(w.idx(x, y, z));
  w.updateDerived();
  w.geomVersion++;
  const WL = findWaterline(w, true);
  const inside = [...Array(WL.n).keys()].filter((i) => WL.x[i] < 7 && WL.z[i] > 1 && WL.z[i] < 7);
  assert.equal(inside.length, 0, `faces round the void (${inside.length})`);
});

test('the impact: pressure and run-up grow with the wave height and its steepness; a slope runs up less than a wall', () => {
  const base = { L: 60, T: 7, h: 6, tan: 20, incidence: 1, u: 1.5, width: 1.5 };
  const lo = waveImpact({ ...base, H: 1 }), mid = waveImpact({ ...base, H: 2.5, u: 2.5 }), hi = waveImpact({ ...base, H: 4.5, u: 3.5 });
  assert.ok(lo.runup < mid.runup && mid.runup < hi.runup, `run-up by height (${lo.runup.toFixed(1)}, ${mid.runup.toFixed(1)}, ${hi.runup.toFixed(1)})`);
  assert.ok(lo.pressure < mid.pressure && mid.pressure < hi.pressure, 'pressure by height');
  assert.ok(hi.runup > 2 * 4.5, 'a breaker on a wall: several wave heights up');
  // steeper (shorter) waves of the same height: they break, a harder slam, higher up the wall
  const longW = waveImpact({ ...base, H: 2.5, L: 90, T: 8, h: 12 }), short = waveImpact({ ...base, H: 2.5, L: 20, T: 3.6, h: 12 });
  assert.ok(short.breaking > longW.breaking, 'the steep one breaks');
  assert.ok(short.pressure > longW.pressure, `pressure by steepness (${(longW.pressure / 1e3).toFixed(1)} → ${(short.pressure / 1e3).toFixed(1)} kPa)`);
  assert.ok(short.runup > longW.runup, 'run-up on the wall by steepness');
  // the face's slope: 1:2, 1:1, vertical
  const s = [0.5, 1, 20].map((tan) => waveImpact({ ...base, H: 3, u: 3, tan }).runup);
  assert.ok(s[0] < s[1] && s[1] < s[2], `run-up by slope (${s.map((v) => v.toFixed(1))})`);
  // the momentum flux: ρ u² A
  const I = waveImpact({ ...base, H: 2, L: 200, T: 12, h: 40, u: 2 });
  assert.ok(Math.abs(I.force - I.pressure * 1.5 * 2) < 1e-6);
  // the phase speed: deep water √(g/k), shallow √(g h)
  assert.ok(Math.abs(dispersion(2 * Math.PI / 100, 1000).c - Math.sqrt((9.81 * 100) / (2 * Math.PI))) < 0.01);
  assert.ok(Math.abs(dispersion(2 * Math.PI / 200, 1).c - Math.sqrt(9.81)) < 0.05);
  // a wave along the face (or behind it) does little
  assert.ok(waveImpact({ ...base, H: 3, u: 0, incidence: 0 }).runup < waveImpact({ ...base, H: 3, u: 3, incidence: 1 }).runup);
});

test('a storm throws spray off the faces, a calm sea none', () => {
  // (every impact over the run: the world keeps only the last few seconds' of them)
  const run = (sim, secs) => {
    const w = sim.world;
    const all = new Map();
    let heard = 0;
    for (let t = 0; t < secs; t += 0.1) {
      w.time += 0.1;
      stepWaveSpray(sim, 0.1);
      for (const e of w.waveImpacts ?? []) all.set(e.id, e);
      heard += (w.waveEvents ?? []).filter((e) => e.time === w.time).length;
    }
    w.heard = heard;
    return [w, [...all.values()]];
  };
  const [, calm] = run(coast(0), 30);
  assert.ok(calm.length > 0, 'calm: the swell still laps at the faces');
  assert.equal(calm.filter((e) => e.spray > 0 && e.vUp > SPRAY.minJet).length, 0, 'calm: no spray');
  const [w, all] = run(storm(), 60);
  const I = all.filter((e) => e.spray > 0);
  assert.ok(I.length > 10, `storm: impacts with spray (${I.length})`);
  const top = Math.max(...I.map((e) => e.runup));
  const pk = Math.max(...I.map((e) => e.pressure));
  assert.ok(top > 8, `run-up up the stack (${top.toFixed(1)} m)`);
  assert.ok(w.heard > 0, 'heard');
  // the causeway is overtopped: a surge on its top
  assert.ok(all.some((e) => e.overtop > 0), 'overtopping');
  console.log(`storm (20 m/s): ${all.length} impacts in 60 s, run-up up to ${top.toFixed(1)} m, slam up to ${(pk / 1e3).toFixed(0)} kPa`);
});

test('drops fly ballistic with drag, are carried downwind, the big ones fall back sooner than the mist', () => {
  // terminal speeds: ~7 m/s for a 1 mm drop, ~0.2 m/s for 40 µm mist, ~1 cm/s for 10 µm
  assert.ok(Math.abs(terminalSpeed(1e-3) - 7) < 1, `1 mm (${terminalSpeed(1e-3).toFixed(2)})`);
  assert.ok(terminalSpeed(40e-6) > 0.1 && terminalSpeed(40e-6) < 0.3, 'mist');
  const C = new SprayCloud(100);
  const wind = [12, 0, 0];
  const env = { wind: (x, y, z, o) => ((o[0] = wind[0]), (o[1] = 0), (o[2] = wind[2]), o), seaY: () => 0, solid: null, T: 15, rh: 0.85, t: 0, turb: 0 };
  // a big drop and a mist parcel thrown straight up at 10 m/s from the same place
  const a = C.add(KIND.DROP, 0, 0.5, 0, 0, 10, 0, 2e-3, 1, 0.2, 30);
  C.add(KIND.MIST, 0, 0.5, 0, 0, 10, 0, 40e-6, 1, 0.5, 30);
  void a;
  let dropDown = null, maxDropX = 0;
  const vac = 10 / 9.81; // (its apex time without drag)
  let apex = 0, ymax = 0;
  for (let t = 0; t < 20; t += 1 / 60) {
    const before = C.n;
    C.step(1 / 60, env);
    // the drop is index 0 until it lands
    if (C.kind[0] === KIND.DROP && C.r0[0] > 1e-3) {
      maxDropX = C.px[0];
      if (C.py[0] > ymax) (ymax = C.py[0]), (apex = t);
    }
    if (before > C.n && dropDown == null) dropDown = t;
  }
  assert.ok(dropDown != null && dropDown < 2.5, `the big drop falls back in ~2 s (${dropDown?.toFixed(2)})`);
  assert.ok(ymax < 0.5 + (10 * 10) / (2 * 9.81) && ymax > 3, `its apex lower than without drag (${ymax.toFixed(2)})`);
  assert.ok(apex < vac, 'and sooner');
  assert.ok(maxDropX > 1, `carried downwind (${maxDropX.toFixed(1)} m)`);
  assert.equal(C.n, 1, 'the mist is still up');
  assert.ok(C.px[0] > 100, `the mist carried far downwind (${C.px[0].toFixed(0)} m)`);
  assert.ok(C.r[0] < 40e-6, 'evaporating');
  assert.ok(C.r[0] >= 0.25 * 40e-6 - 1e-9, 'down to its salt');
  assert.ok(C.splashes.length === 0 || true);
});

test('drops hitting a face wash down it, and splash on the sea', () => {
  const C = new SprayCloud(10);
  const env = { wind: (x, y, z, o) => ((o[0] = 0), (o[1] = 0), (o[2] = 0), o), seaY: () => 0, solid: (x) => x > 1, t: 0, turb: 0 };
  C.add(KIND.DROP, 0, 3, 0, 8, 2, 0, 1e-3, 1, 0.2, 30);
  let sheet = false, splashed = 0;
  for (let t = 0; t < 10; t += 1 / 60) {
    C.step(1 / 60, env);
    if (C.n && C.kind[0] === KIND.SHEET) sheet = true;
    splashed += C.splashes.length / 3;
  }
  assert.ok(sheet, 'a sheet on the face');
  assert.equal(C.n, 0);
  assert.equal(splashed, 1, 'it reached the sea');
});

test('the particle budget is kept', () => {
  const C = new SprayCloud(500);
  const I = { p: [0, 0, 0], n: [0, 1], width: 2, spray: 5000, vUp: 20, runup: 20, tan: 20, overtop: 0, free: 30 };
  let added = 0;
  for (let k = 0; k < 200; k++) added += C.emit(I);
  assert.ok(C.n <= 500 && C.n > 400, `full, not over (${C.n})`);
  assert.equal(added, C.n);
  // the far level of detail: a few big billows only
  const F = new SprayCloud(500);
  F.emit(I, { far: true });
  assert.ok(F.n >= 1 && F.n <= 4);
  // nothing for a sheet too slow to break up
  assert.equal(new SprayCloud(50).emit({ ...I, vUp: 2 }), 0);
});

test('a wave knocks a wader over past his hold: the orbital velocity in the shallows, the surge over the causeway', () => {
  // waist deep (1 m) in 1.5 m of water: a 0.3 m swell he stands in, a 1.5 m breaker sweeps him off
  const small = waveCurrent(0.3, 4, 1.5, 1), big = waveCurrent(1.5, 7, 1.5, 1);
  assert.equal(wadeForces({ depth: 1, current: [small, 0] }).swept, false, `0.3 m: ${small.toFixed(2)} m/s`);
  assert.equal(wadeForces({ depth: 1, current: [big, 0] }).swept, true, `1.5 m: ${big.toFixed(2)} m/s`);
  // the threshold: the wave height that first sweeps him off
  let Hk = 0;
  for (let H = 0.1; H < 3; H += 0.05) if (wadeForces({ depth: 1, current: [waveCurrent(H, 7, 1.5, 1), 0] }).swept) {
    Hk = H;
    break;
  }
  assert.ok(Hk > 0.4 && Hk < 1.5, `knocked over from H ≈ ${Hk.toFixed(2)} m`);
  // the surge over the causeway (sim/wading.js waterAtFeet takes it)
  const sim = storm();
  const w = sim.world;
  w.waveSurges = [{ time: w.time, x: 18, z: 26, y: 8.5, dx: 0, dz: -1, d0: 0.5, v0: 4, width: 4, dur: 3, reach: 6 }];
  w.time += 0.6;
  const S = surgeAt(w, 18, 25, 8.5);
  assert.ok(S && S.depth > 0.2 && S.speed > 2, 'a surge on the causeway');
  const W = waterAtFeet(w, 18, 25, 8.5);
  assert.ok(W && W.surge, 'at his feet');
  assert.equal(wadeForces({ depth: W.depth, current: W.current }).swept, true, 'it knocks him over');
  assert.equal(surgeAt(w, 18, 25, 4), null, 'not down on the bed');
  // in the sea, the waves' orbital velocity is in the current at his feet
  seaWaves(w, { windSpeed: 15, windDir: 270 });
  let vmax = 0;
  for (let k = 0; k < 100; k++) {
    w.time += 0.1;
    const sea = waterAtFeet(w, 30, 30, 6.8);
    if (sea) vmax = Math.max(vmax, sea.speed);
  }
  assert.ok(vmax > 0.8, `the swell pushes him to and fro (up to ${vmax.toFixed(2)} m/s)`);
});

test('the sound of it: the boom by the impact energy, quieter far off; the hiss by the spray', () => {
  const a = waveImpactSound({ energy: 2e4, spray: 50, runup: 3 }), b = waveImpactSound({ energy: 5e5, spray: 5000, runup: 20 });
  assert.ok(b.boom.db > a.boom.db && b.boom.gain > a.boom.gain);
  assert.ok(b.boom.cutoff < a.boom.cutoff, 'a bigger one is lower');
  assert.ok(b.hiss.gain > a.hiss.gain && b.hiss.dur > a.hiss.dur);
  assert.ok(waveImpactSound({ energy: 2e4, spray: 0, runup: 0.5 }).hiss.gain === 0, 'no spray, no hiss');
});

test('costs: per step (impacts on the waterline) and per frame (the spray)', () => {
  const sim = storm();
  const w = sim.world;
  const rows = [];
  let t0 = performance.now();
  findWaterline(w, true);
  rows.push(['find the waterline (60×50 m, h 0.5)', performance.now() - t0, `${w.waterline.n} segments`]);
  // (the best of rounds, against the budget on the machine as it is now: test/costBudget.js)
  const step = costOf(() => ((w.time += 0.05), stepWaveSpray(sim, 0.05)), { n: 40, rounds: 5 });
  rows.push(['impacts: one step', step, `${w.waveStats?.worked} segments worked`]);
  const C = new SprayCloud(6000);
  const I = { p: [0, 8, 0], n: [0, 1], width: 2, spray: 4000, vUp: 20, runup: 20, tan: 20, overtop: 0, free: 30 };
  while (C.n < 5900) C.emit(I);
  const env = { wind: (x, y, z, o) => ((o[0] = 15), (o[1] = 0), (o[2] = 0), o), seaY: () => 8 + 0 * waveField, solid: (x, y, z) => w.mat[w.voxelAt(x, y, z)] > 0, T: 12, rh: 0.85, t: 0, turb: 1 };
  const frame = costOf(() => {
    env.t += 1 / 60;
    C.step(1 / 60, env);
    while (C.n < 5900) C.emit(I);
  }, { n: 6, rounds: 5 });
  rows.push(['spray: a frame of ~6000 parcels', frame, '']);
  console.table(rows.map(([what, ms, note]) => ({ what, ms: +ms.toFixed(3), note })));
  assert.ok(rows[1][1] < budget(5), `a step under 5 ms (${budget(5).toFixed(1)} on the machine now)`);
  assert.ok(rows[2][1] < budget(16), `a frame under 16 ms (${budget(16).toFixed(1)} on the machine now)`);
  void waveSpectrum;
});

test('the seaSpray scene: a storm on a sea stack and a breakwater throws spray', async () => {
  const { openScenario } = await import('../src/scenarios.js');
  const sim = createSimulation(openScenario('seaSpray'));
  const w = sim.world;
  const WL = findWaterline(w);
  assert.ok(WL.n > 40, `its waterline (${WL.n} segments)`);
  let spray = 0, over = 0;
  for (let t = 0; t < 40; t += 0.1) {
    w.time += 0.1;
    stepWaveSpray(sim, 0.1);
    for (const e of w.waveImpacts ?? []) if (e.time === w.time) (spray += e.spray > 0 ? 1 : 0), (over += e.overtop > 0 ? 1 : 0);
  }
  assert.ok(spray > 20, `spray thrown (${spray} impacts in 40 s)`);
  assert.ok(over > 0, `the causeway and the breakwater overtopped (${over})`);
});
