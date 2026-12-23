// One engine for the ground (PLAN3 DT): the ground's marks (sim/groundMarks.js: ruts, tracks,
// prints, weathering) and the dust raised off it as a volume (sim/groundDust.js), shared by
// every scene, and their renderers (render/groundMarks.js, render/groundDust.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stampStrip, rutAt, markAt, marksStats, footfall, stepMarks, treadAt, marksOf, stampBody, MARK_CELL } from '../src/sim/groundMarks.js';
import { raiseDust, stepDust, dustStats, dustAt, roost, setDustTier, setDustFocus, DUST_TIERS } from '../src/sim/groundDust.js';
import { snapshotGraph, readGraph } from '../src/sim/snapshot.js';

/** A flat world of one ground (h 0.2 m), its voxels' moisture set if given. */
function ground(material, { moist, size = [24, 4, 16], weather = {} } = {}) {
  const sim = createSimulation({ world: { size, h: 0.2, ground: material }, weather: { ambient: 15, windSpeed: 0, ...weather }, objects: [], noFire: true });
  const w = sim.world;
  if (moist != null) for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = moist;
  return { sim, w };
}
/** The field's height (m) along a line at z from x0 to x1, a cell a sample. */
function profile(w, z, x0, x1) {
  const out = [];
  for (let x = x0; x < x1; x += MARK_CELL) {
    const m = markAt(w, x, z);
    out.push(m ? m.berm - m.d : 0);
  }
  return out;
}
/** The strongest period (m) of a profile (autocorrelation over 0.08–0.4 m). */
function period(p) {
  const mean = p.reduce((a, b) => a + b, 0) / p.length;
  const q = p.map((v) => v - mean);
  let best = 0, bestK = 0;
  for (let k = 2; k <= 8; k++) {
    let s = 0;
    for (let i = 0; i + k < q.length; i++) s += q[i] * q[i + k];
    if (s > best) (best = s), (bestK = k);
  }
  return bestK * MARK_CELL;
}

test('a strip pressed into soil: a rut with its tread, the pushed soil in berms beside it', () => {
  const { w } = ground('soil');
  const r = stampStrip(w, { ax: 4, az: 8, bx: 14, bz: 8, r: 0.32, y0: 0.2, kind: 'soil', press: 0.03, tread: 'grouser', amp: 0.02, loose: 0.7, bermW: 0.3 });
  assert.ok(r.pressed > 0.1, `pressed ${r.pressed.toFixed(3)} m³`);
  assert.ok(rutAt(w, 9, 8) > 0.02, `the rut ${(rutAt(w, 9, 8) * 100).toFixed(1)} cm`);
  const S = marksStats(w);
  assert.ok(S.berm > 0.005, `berms ${(S.berm * 100).toFixed(1)} cm`);
  assert.ok((markAt(w, 9, 8 + 0.45)?.berm ?? 0) > 0.003, 'heaped beside it');
  assert.equal(markAt(w, 9, 10), null, 'nothing a metre off');
  // the tank's grousers every 0.18 m along it; a motocross knob's every 0.1 m
  const pt = profile(w, 8, 6, 12);
  assert.ok(Math.abs(period(pt) - 0.2) < 0.051, `grousers: period ${period(pt).toFixed(2)} m`);
  const B = ground('soil').w;
  stampStrip(B, { ax: 4, az: 8, bx: 14, bz: 8, r: 0.055, y0: 0.2, kind: 'soil', press: 0.02, tread: 'knobby', amp: 0.01 });
  const pk = profile(B, 8 - 0.025, 6, 12);
  assert.ok(Math.abs(period(pk) - 0.1) < 0.051, `knobs: period ${period(pk).toFixed(2)} m`);
  assert.ok(treadAt('grouser', 0.05, 0) > 0 && treadAt('grouser', 0.15, 0) < 0.5, 'a bar, then the gap between the shoes');
});

test('a pivot turn heaps the torn soil on the outside; passes deepen a rut; braking ripples it', () => {
  const { w } = ground('soil');
  stampStrip(w, { ax: 6, az: 8, bx: 10, bz: 8, r: 0.32, y0: 0.2, kind: 'soil', press: 0.02, dig: 0.02, side: 1, sideK: 1, loose: 0.8, bermW: 0.35 });
  const left = markAt(w, 8, 8 - 0.45)?.berm ?? 0, right = markAt(w, 8, 8 + 0.45)?.berm ?? 0;
  assert.ok(right > left * 2, `outside ${(right * 100).toFixed(1)} cm, inside ${(left * 100).toFixed(1)} cm`);
  // passes
  const B = ground('mud').w;
  const d = [];
  for (let k = 0; k < 3; k++) {
    stampStrip(B, { ax: 4, az: 8, bx: 14, bz: 8, r: 0.1, y0: 0.2, kind: 'mud', press: 0.03, add: 0.01 });
    d.push(rutAt(B, 9, 8));
  }
  assert.ok(d[2] > d[0] + 0.015, `deeper each pass: ${d.map((v) => (v * 100).toFixed(1)).join(' → ')} cm`);
  // braking bumps: the rut's depth rippling ~0.85 m along it
  const C = ground('soil').w;
  for (let k = 0; k < 4; k++) stampStrip(C, { ax: 4, az: 8, bx: 14, bz: 8, r: 0.06, y0: 0.2, kind: 'soil', press: 0.02, add: 0.006, bumps: 1 });
  const p = [];
  for (let x = 6; x < 10; x += 0.05) p.push(rutAt(C, x, 8));
  assert.ok(Math.max(...p) > Math.min(...p) * 1.4, `bumps: ${(Math.min(...p) * 100).toFixed(1)}–${(Math.max(...p) * 100).toFixed(1)} cm`);
});

test('feet: a print a stride, left and right; deeper in dry sand than in soil; a runner on his toes; scuffed turning; grass laid flat', () => {
  const walk = (material, { speed = 1.4, turn = 0, moist } = {}) => {
    const { w } = ground(material, { moist });
    const st = {};
    const p = [4, 0.2, 8];
    let dir = Math.PI / 2;
    const dt = 1 / 30;
    for (let t = 0; t < 4; t += dt) {
      dir += turn * dt;
      const d = speed * dt;
      p[0] += Math.sin(dir) * d;
      p[2] += Math.cos(dir) * d;
      footfall(w, st, p, dir, d, dt, { weight: 85, sole: 'boot' });
    }
    return w.groundMarks?.prints ?? [];
  };
  const sand = walk('beachSand', { moist: 0 });
  assert.ok(sand.length >= 6 && sand.length <= 10, `prints a stride apart: ${sand.length} in 5.6 m`);
  assert.ok(sand.every((p, k) => k === 0 || p.side === -sand[k - 1].side), 'left, right, left');
  const soil = walk('soil', { moist: 0.05 });
  const mean = (P) => P.reduce((a, p) => a + p.d0, 0) / Math.max(1, P.length);
  assert.ok(mean(sand) > 0.01 && mean(sand) > mean(soil) * 3, `sand ${(mean(sand) * 100).toFixed(1)} cm, soil ${(mean(soil) * 100).toFixed(2)} cm`);
  const run = walk('beachSand', { speed: 5, moist: 0 });
  assert.ok(run.every((p) => p.toe > p.heel), 'running: the toe deeper than the heel');
  assert.ok(sand.every((p) => p.heel >= p.toe), 'walking: the heel strikes deepest');
  const turning = walk('soil', { turn: 3, moist: 0.05 });
  assert.ok(turning.some((p) => p.scuff > 0.3), 'turning on it: scuffed');
  const grass = walk('grass');
  assert.ok(grass.length > 4 && grass.every((p) => p.crush > 0), 'on grass: the blades laid flat in the sole’s shape');
  // on rock nothing
  assert.equal(walk('hillRock').length, 0);
});

test('weathering: the rain fills a rut and it soaks away; the wind smooths sand; mud prints fill in', () => {
  const { w } = ground('soil');
  stampStrip(w, { ax: 4, az: 8, bx: 14, bz: 8, r: 0.15, y0: 0.2, kind: 'soil', press: 0.05 });
  for (let t = 1; t <= 600; t++) {
    w.time = t;
    stepMarks(w, 1, null, { rain: 20 });
  }
  assert.ok((markAt(w, 9, 8)?.water ?? 0) > 0.005, `water in the rut: ${((markAt(w, 9, 8)?.water ?? 0) * 1000).toFixed(1)} mm`);
  // dry sand in a gale: the prints and ruts smoothed over within minutes
  const S = ground('beachSand', { moist: 0 }).w;
  stampStrip(S, { ax: 4, az: 8, bx: 14, bz: 8, r: 0.15, y0: 0.2, kind: 'sand', press: 0.04 });
  const st = {};
  for (let k = 0; k < 40; k++) footfall(S, st, [4 + k * 0.05, 0.2, 6], Math.PI / 2, 0.05, 1 / 30, { weight: 85 });
  const d0 = rutAt(S, 9, 8), p0 = S.groundMarks.prints.length;
  assert.ok(p0 > 0);
  for (let t = 1; t <= 600; t++) {
    S.time = t;
    stepMarks(S, 1, null, { wind: 14 });
  }
  assert.ok(rutAt(S, 9, 8) < d0 * 0.2, `smoothed: ${(d0 * 100).toFixed(1)} → ${(rutAt(S, 9, 8) * 100).toFixed(2)} cm`);
  assert.ok(S.groundMarks.prints.length < p0, 'the prints blown over');
  // the same sand in a calm keeps them
  const C = ground('beachSand', { moist: 0 }).w;
  stampStrip(C, { ax: 4, az: 8, bx: 14, bz: 8, r: 0.15, y0: 0.2, kind: 'sand', press: 0.04 });
  const c0 = rutAt(C, 9, 8);
  for (let t = 1; t <= 600; t++) {
    C.time = t;
    stepMarks(C, 1, null, { wind: 3 });
  }
  assert.ok(rutAt(C, 9, 8) > c0 * 0.95, 'a calm: kept');
});

test('a body falling on sand leaves its dent; a thrown man in the dojo on grass lays it flat', () => {
  const { w } = ground('beachSand', { moist: 0 });
  stampBody(w, { x: 10, z: 8, yaw: 0, weight: 80, impact: 3 });
  assert.ok(rutAt(w, 10, 8) > 0.004, `a dent ${(rutAt(w, 10, 8) * 100).toFixed(1)} cm`);
  const G = ground('grass').w;
  stampBody(G, { x: 10, z: 8, yaw: 0, weight: 80, impact: 3 });
  assert.ok((markAt(G, 10, 8)?.crush ?? 0) > 0.5, 'grass flattened');
});

test('dust: raised, carried downwind by the air, mixing out, settling onto the marked ground; its colour the ground’s', () => {
  const { sim, w } = ground('soil', { size: [40, 6, 20], weather: { windSpeed: 4, windDir: 0 } });
  // a rut to settle on, downwind
  stampStrip(w, { ax: 10, az: 10, bx: 30, bz: 10, r: 0.6, y0: 0.2, kind: 'soil', press: 0.01 });
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  const wind = w.windNow;
  assert.ok(wind && Math.hypot(wind[0], wind[1]) > 1, `the wind ${wind}`);
  raiseDust(w, [12, 0.8, 10], 0.05, { color: [0.4, 0.3, 0.2], r: 0.6 });
  const s0 = dustStats(w);
  assert.ok(s0.kg > 0.04, `aloft ${s0.kg.toFixed(3)} kg`);
  const x0 = centroid(w);
  for (let t = 0; t < 3; t += sim.dt) stepDust(w, sim.dt);
  const x1 = centroid(w);
  const dx = (x1[0] - x0[0]) * Math.sign(wind[0]) + (x1[1] - x0[1]) * Math.sign(wind[1]);
  assert.ok(dx > 2, `carried ${dx.toFixed(1)} m downwind`);
  const s1 = dustStats(w);
  assert.ok(s1.cells > s0.cells * 1.5, `spread: ${s0.cells} → ${s1.cells} cells`);
  for (let t = 0; t < 20; t += sim.dt) stepDust(w, sim.dt);
  const s2 = dustStats(w);
  assert.ok(s2.kg < s0.kg * 0.6, `settled and gone: ${s0.kg.toFixed(3)} → ${s2.kg.toFixed(3)} kg`);
  assert.ok(s2.laid > 0.001, `laid on the ground ${(s2.laid * 1000).toFixed(1)} g`);
  assert.ok(marksStats(w).dusted > 0, 'a film of it on the rut');
  // its colour the soil's (paler)
  const B = ground('soil').w;
  raiseDust(B, [10, 0.8, 8], 0.02, { color: [0.4, 0.3, 0.2] });
  const a = dustAt(B, [10, 0.8, 8]);
  assert.ok(a.rho > 0 && a.color[0] > a.color[2] && a.color[0] > 0.4, `its colour ${a.color.map((v) => v.toFixed(2))}`);
});
function centroid(w) {
  const D = w.groundDust;
  let sx = 0, sz = 0, s = 0;
  for (let i = 0; i < D.rho.length; i++) {
    const r = D.rho[i];
    if (!r) continue;
    const x = i % D.nx, z = Math.floor(i / (D.nx * D.ny));
    sx += r * (D.ox + (x + 0.5) * D.cell);
    sz += r * (D.oz + (z + 0.5) * D.cell);
    s += r;
  }
  return [sx / s, sz / s];
}

test('the box: by tier, kept round the eye; what leaves it is let go', () => {
  const { w } = ground('soil', { size: [120, 6, 120] });
  setDustTier(w, 'low');
  setDustFocus(w, [20, 2, 20]);
  assert.equal(w.groundDust, undefined, 'no box until dust is raised');
  raiseDust(w, [20, 1, 20], 0.01);
  assert.equal(w.groundDust.cell, DUST_TIERS.low.cell);
  stepDust(w, 0.05);
  const st = dustStats(w);
  assert.ok(st.box[0] < 20 && st.box[3] > 20 && st.box[2] < 20 && st.box[5] > 20, 'round the eye');
  setDustFocus(w, [90, 2, 90]);
  stepDust(w, 0.05);
  const st2 = dustStats(w);
  assert.ok(st2.box[0] < 90 && st2.box[3] > 90, 'it follows');
  assert.equal(raiseDust(w, [10, 1, 10], 0.01), 0, 'dust raised far off the box: not kept');
  setDustTier(w, 'ultra');
  assert.ok(w.groundDust.nx * w.groundDust.cell > DUST_TIERS.low.n[0] * DUST_TIERS.low.cell, 'more room on a better tier');
});

test('wheels: a car on dry soil raises dust and throws a roost of clods that land and are gone (no lying trail, FEAT-218); on mud a spray instead, no dust', async () => {
  const { newCar, stepCarList } = await import('../src/sim/cars.js');
  const { startEngine, pedals } = await import('../src/sim/carPhysics.js');
  const run = (material, moist) => {
    const { sim, w } = ground(material, { moist, size: [60, 4, 12] });
    const c = newCar({}, { x: 5, y: 0.2, z: 6 });
    c.player = true;
    startEngine(c);
    const ctx = { world: w, sim };
    let clods = 0, spray = 0, dust = 0;
    for (let t = 0; t < 4; t += 1 / 30) {
      c.input = { ...pedals(c, t > 1 ? 1 : 0, t > 1 ? 0 : 1), steer: 0 };
      stepCarList([c], 1 / 30, ctx);
      sim.step(1 / 30);
      clods = Math.max(clods, w.debris.filter((d) => d.clod).length);
      spray = Math.max(spray, w.groundMarks?.spray.length ?? 0);
      dust = Math.max(dust, dustStats(w).kg);
    }
    return { clods, spray, dust, w };
  };
  const dry = run('soil', 0.03);
  assert.ok(dry.dust > 1e-4, `dust aloft ${(dry.dust * 1000).toFixed(1)} g`);
  const mud = run('mud', 0.6);
  assert.ok(mud.spray > 10, `mud thrown: ${mud.spray}`);
  assert.ok(mud.dust < dry.dust * 0.2, 'no dust off mud');
  // a roost thrown by hand: clods flying back, landing and gone: an effect leaves no line of lumps (at most a scuff through the one stamp)
  const { sim, w } = ground('soil', { moist: 0.03 });
  roost(w, { x: 10, y: 0.25, z: 8, fx: -1, fz: 0, v: 6, m3: 4e-4, color: [0.4, 0.3, 0.2], kind: 'soil', dt: 1 / 30 });
  const n = w.debris.filter((d) => d.clod).length;
  assert.ok(n >= 10, `clods: ${n}`);
  for (let t = 0; t < 3; t += 1 / 30) sim.step(1 / 30);
  assert.equal(w.debris.filter((d) => d.clod).length, 0, 'all landed');
  const ms = marksStats(w);
  assert.ok(ms.berm < 0.002, `no lumps lying behind the wheel (${(ms.berm * 1000).toFixed(1)} mm)`);
  assert.ok((ms.stamps.scuff ?? 0) <= n && Object.keys(ms.stamps).every((k) => k === 'scuff'), `only scuffs through stampMark: ${JSON.stringify(ms.stamps)}`);
});

test('kept with the world: the marks and their prints go into a save and come back', () => {
  const { w } = ground('beachSand', { moist: 0 });
  stampStrip(w, { ax: 4, az: 8, bx: 14, bz: 8, r: 0.15, y0: 0.2, kind: 'sand', press: 0.04 });
  footfall(w, {}, [5, 0.2, 6], 0, 2, 1 / 30, { weight: 85 });
  const M = marksOf(w);
  const { root } = readGraph(snapshotGraph({ marks: M }));
  const R = root.marks;
  assert.equal(R.tiles.size, M.tiles.size);
  const [k, T] = [...M.tiles][0];
  assert.deepEqual(Array.from(R.tiles.get(k).dh), Array.from(T.dh));
  assert.equal(R.prints.length, M.prints.length);
});

test('drawn: the field near the eye as tiles, the prints as instances, the dust as slices with its own shadow', async () => {
  const THREE = await import('three');
  const { GroundMarksRenderer, MARKS_TIERS } = await import('../src/render/groundMarks.js');
  const { GroundDustRenderer } = await import('../src/render/groundDust.js');
  const { w } = ground('beachSand', { moist: 0, size: [120, 4, 20] });
  stampStrip(w, { ax: 4, az: 8, bx: 110, bz: 8, r: 0.15, y0: 0.2, kind: 'sand', press: 0.04 });
  const st = {};
  for (let k = 0; k < 60; k++) footfall(w, st, [4 + k * 0.1, 0.2, 6], Math.PI / 2, 0.1, 1 / 30, { weight: 85 });
  const R = new GroundMarksRenderer(new THREE.Group());
  R.setWorld(w);
  R.setTier('low');
  R.update([10, 2, 8]);
  const near = R.stats.tiles;
  assert.ok(near > 3, `tiles drawn: ${near}`);
  assert.ok(near * 3.2 < MARKS_TIERS.low.radius * 2 * 3, 'only those near the eye (not the whole 106 m of it)');
  assert.ok(R.prints.geometry.instanceCount > 3, `prints drawn: ${R.prints.geometry.instanceCount}`);
  R.setTier('ultra');
  R.update([10, 2, 8]);
  assert.ok(R.stats.tiles > near, 'further on a better tier');
  // the dust: a cloud; the sun from +x: its far side (−x) in its own shadow
  setDustFocus(w, [30, 2, 14]);
  stepDust(w, 0.05);
  raiseDust(w, [30, 1.2, 10], 0.2, { r: 1.5, color: [0.5, 0.4, 0.3] });
  const D = new GroundDustRenderer(new THREE.Group());
  D.setWorld(w);
  const cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 500);
  cam.position.set(30, 3, 25);
  cam.lookAt(30, 1, 10);
  D.update(cam, 1 / 30, { sunDir: new THREE.Vector3(1, 0.3, 0) });
  assert.ok(D.stats.cells > 20 && D.mesh.visible, `cells uploaded ${D.stats.cells}`);
  const G = w.groundDust;
  const at = (x) => D.sunData[Math.floor((x - G.ox) / G.cell) + G.nx * (Math.floor((1.2 - G.oy) / G.cell) + G.ny * Math.floor((10 - G.oz) / G.cell))];
  assert.ok(at(28.5) < at(31.5), `shadowed side ${at(28.5)} < sunlit side ${at(31.5)}`);
});
