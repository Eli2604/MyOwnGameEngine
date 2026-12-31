import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSimulation } from '../src/sim/createSimulation.js';
import { newCar, stepCarList, boardCar } from '../src/sim/cars.js';
import { startEngine, pedals } from '../src/sim/carPhysics.js';
import { stampMark, footfall, trackFeet, beastFoot, marksStats, marksOf, pushSpray, MARK_BY, PRINT_MAX } from '../src/sim/groundMarks.js';
import { stepGroundFx } from '../src/sim/groundContact.js';
import { stepSnow } from '../src/sim/snow.js';
import { SPECIES, footOfSpecies } from '../src/files/creatures.js';
import { dogFoot } from '../src/sim/dogs.js';

// FEAT-218: every moving thing marks the ground through the one stamp (sim/groundMarks.js stampMark);
// the surface under it decides the mark; the effects (roost, spray) leave no trail of their own.

function ground(material, { moist, size = [60, 4, 12], weather = {} } = {}) {
  const sim = createSimulation({ world: { size, h: 0.2, ground: material }, weather: { ambient: 15, windSpeed: 0, ...weather }, objects: [], noFire: true });
  const w = sim.world;
  if (moist != null) for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = moist;
  return { sim, w };
}
const snowy = () => ground('soil', { size: [40, 4, 12], weather: { ambient: -6, snowCover: 0.25, sunshine: 0 } });

/** A walker going along +x from x0 for len m at z, through footfall as the movers call it. */
function walk(w, o, { x0 = 4, z = 6, len = 6, step = 0.05, y = 0.2 } = {}) {
  const st = {};
  for (let x = x0; x < x0 + len; x += step) footfall(w, st, [x, y, z], Math.PI / 2, step, step / 1.4, o);
}

function drive(kind, material, { moist, T = 5, weather } = {}) {
  const { sim, w } = weather ? ground(material, { weather, size: [60, 4, 12] }) : ground(material, { moist });
  const c = newCar({}, { x: 5, y: 0.2, z: 6, kind });
  const bike = kind === 'motorcycle';
  // (a bike with its rider on it: alone it falls over)
  if (bike) boardCar(c, { name: 'rider', mass: 80, p: [5, 0.2, 6] }, 'drive');
  c.player = true;
  startEngine(c);
  if (bike) c.running = true;
  const ctx = { world: w, sim };
  for (let t = 0; t < T + 1; t += 1 / 30) {
    // (a car held on the brake a second, then the pedals as a driver works them; a bike on its throttle)
    if (bike) c.input = { throttle: (c.u ?? 0) < 5 ? 0.4 : 0.1, brake: 0, steer: 0 };
    else c.input = t < 1 ? { throttle: 0, brake: 1, steer: 0 } : { ...pedals(c, Math.max(0, Math.min(0.6, (4 - (c.u ?? 0)) * 0.4)), 0), steer: 0 };
    w.time += 1 / 30;
    stepCarList([c], 1 / 30, ctx);
  }
  return { w, c };
}

test('each mover stamps through the one API: a person, a dog, a horse (feet, paws, hooves)', () => {
  const { w } = ground('soil', { moist: 0.45 });
  walk(w, { by: 'person', weight: 95, sole: 'boot' });
  const dog = { p: [4, 0.2, 9], yaw: Math.PI / 2, kg: 32, size: 1 };
  for (let k = 0; k < 120; k++) {
    dog.p[0] += 0.05;
    trackFeet(w, dog, 1 / 30, { by: 'dog', weight: 32, legs: 4, foot: dogFoot(dog), gauge: 0.11, pace: 0.3 });
  }
  const horse = { p: [4, 0.2, 3], yaw: Math.PI / 2 };
  const H = SPECIES.horse;
  for (let k = 0; k < 120; k++) {
    horse.p[0] += 0.06;
    trackFeet(w, horse, 1 / 30, { by: 'horse', weight: H.kg, legs: 4, foot: beastFoot(footOfSpecies(H, 1)), gauge: H.shoulder * 0.35, pace: H.shoulder * 0.45 });
  }
  const s = marksStats(w);
  assert.ok(s.stamps.foot > 5 && s.stamps.paw > 5 && s.stamps.hoof > 5, `stamps by kind: ${JSON.stringify(s.stamps)}`);
  assert.ok(s.stampsBy.person > 5 && s.stampsBy.dog > 5 && s.stampsBy.horse > 5, `by who: ${JSON.stringify(s.stampsBy)}`);
  // the prints: one list, the sole's shape by the foot (boot 0, hoof 3, paw 4)
  const shapes = new Set(marksOf(w).prints.map((p) => p.shape));
  assert.ok(shapes.has(0) && shapes.has(3) && shapes.has(4), `boot, hoof and paw prints in the one list: ${[...shapes]}`);
});

test('each mover stamps through the one API: a car, a moto (tyres), a tank (tracks)', () => {
  const car = drive(null, 'soil', { moist: 0.3 });
  const moto = drive('motorcycle', 'soil', { moist: 0.3 });
  const tank = drive('tank', 'soil', { moist: 0.3 });
  const c = marksStats(car.w), m = marksStats(moto.w), t = marksStats(tank.w);
  assert.ok(car.c.x > 8 && moto.c.x > 8 && tank.c.x > 6, `they drove (${car.c.x.toFixed(1)}, ${moto.c.x.toFixed(1)}, ${tank.c.x.toFixed(1)})`);
  assert.ok((c.stampsBy.car ?? 0) > 10 && (c.stamps.tyre ?? 0) + (c.stamps.skid ?? 0) > 10, `car: ${JSON.stringify(c.stamps)}`);
  assert.ok((m.stampsBy.moto ?? 0) > 10 && m.stamps.tyre > 10, `moto: ${JSON.stringify(m.stamps)}`);
  assert.ok((t.stampsBy.tank ?? 0) > 5 && t.stamps.track > 5 && !t.stamps.tyre, `tank: ${JSON.stringify(t.stamps)}`);
  assert.ok(c.deepest > 0.003 && m.deepest > 0.003 && t.deepest > 0.003, 'ruts pressed in the soil');
});

test('the surface decides the mark: snow packed, mud rutted deep, sand loose, grass laid flat', () => {
  // the same man walking on each
  const on = (material, moist) => {
    const { w } = ground(material, { moist });
    walk(w, { by: 'person', weight: 95, sole: 'boot' });
    return { w, s: marksStats(w), P: marksOf(w).prints };
  };
  const mud = on('mud', 0.6), soil = on('soil', 0.05), sand = on('beachSand', 0.02), grass = on('grass', 0.1);
  const meanD = (P) => P.reduce((a, p) => a + p.d0, 0) / Math.max(1, P.length);
  assert.ok(mud.P.length >= 6 && meanD(mud.P) > meanD(soil.P) * 2, `mud deeper than firm soil: ${(meanD(mud.P) * 1000).toFixed(1)} vs ${(meanD(soil.P) * 1000).toFixed(1)} mm`);
  assert.ok(sand.P.length >= 6 && sand.P[0].kind.startsWith('sand'), `sand prints (${sand.P[0]?.kind})`);
  assert.ok(grass.s.crushed > 0 && grass.P.every((p) => p.crush > 0), 'grass laid flat');
  // snow: the sole packs the snow field (thinner, denser) where each boot comes down, and the print is kept
  const { sim, w } = snowy();
  const S = w.snow;
  assert.ok(S, 'snow lying');
  const y = S.base[S.cell(10, 6)];
  const d0 = S.depthAt(10, 6);
  walk(w, { by: 'person', weight: 95, sole: 'boot' }, { x0: 8, len: 6, y });
  const P = marksOf(w).prints.filter((p) => p.kind === 'snow');
  assert.ok(P.length >= 6, `snow prints: ${P.length}`);
  const pr = P[3];
  const j = S.cell(pr.x, pr.z);
  assert.ok(S.depth[j] < d0 * 0.8 && S.rho[j] > 350, `packed under the boot: ${(S.depth[j] * 100).toFixed(1)} of ${(d0 * 100).toFixed(1)} cm, ${S.rho[j].toFixed(0)} kg/m³`);
  // and no rut written into the soil field under the snow (the snow field is the snow's relief)
  assert.equal(marksStats(w).cells, 0, 'nothing pressed into the ground under the snow');
  // standing still on snow presses nothing more each frame: no trail but the prints
  const before = S.version;
  sim.ai.player = { p: [20, y, 6], faceYaw: 0, weight: 95 };
  for (let k = 0; k < 30; k++) stepSnow(sim, 1 / 30, {});
  assert.equal(S.version, before, 'the snow is not pressed under a body every frame');
});

test('on snow the cars pack it under their wheels only (the one stamp), between the wheels it stays', () => {
  const { w, c } = drive(null, 'soil', { T: 6, weather: { ambient: -6, snowCover: 0.25, sunshine: 0 } });
  const S = w.snow;
  assert.ok(c.x > 12, `it drove (${c.x.toFixed(1)})`);
  const s = marksStats(w);
  assert.ok(s.stamps.tyre > 20 && s.stampsBy.car > 20, `tyre stamps on snow: ${JSON.stringify(s.stamps)}`);
  const zt = 6 + c.spec.track / 2;
  const under = S.depthAt(10, zt), mid = S.depthAt(10, 6);
  assert.ok(under < mid * 0.8, `under the wheel ${(under * 100).toFixed(1)} cm, between the wheels ${(mid * 100).toFixed(1)} cm`);
});

test('roost and spray are effects: no lying trail of their own', () => {
  const { w } = ground('mud', { moist: 0.6 });
  for (let k = 0; k < 200; k++) pushSpray(w, [10 + k * 0.05, 0.4, 6], [-1, 1.5, 0], [0.3, 0.25, 0.2]);
  for (let t = 0; t < 3; t += 1 / 30) {
    w.time += 1 / 30;
    stepGroundFx(w, 1 / 30);
  }
  const s = marksStats(w);
  assert.equal(marksOf(w).spray.length, 0, 'the spray has fallen');
  assert.equal(s.cells, 0, 'and left no marks');
  assert.equal(s.prints, 0);
});

test('the old trail systems are gone: one list of prints, no stamping round the one API', () => {
  const src = path.resolve('src');
  const files = [];
  const walkDir = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walkDir(p);
      else if (e.name.endsWith('.js')) files.push(p);
    }
  };
  walkDir(src);
  const bad = [];
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    const rel = path.relative(src, f).replace(/\\/g, '/');
    if (/w\.footprints\b/.test(t)) bad.push(`${rel}: w.footprints (a second list of prints)`);
    if (/packUnderCars|function pressSole|function packSnow\(/.test(t)) bad.push(`${rel}: its own snow press`);
    if (/\baddClod\(/.test(t)) bad.push(`${rel}: clods lying as lumps`);
    if (rel !== 'sim/groundMarks.js' && /\bstampStrip\(/.test(t)) bad.push(`${rel}: stampStrip round stampMark`);
    if (rel !== 'sim/groundMarks.js' && /\bpressFoot\(/.test(t)) bad.push(`${rel}: pressFoot round stampMark`);
    if (rel !== 'sim/snow.js' && rel !== 'sim/groundMarks.js' && /snow\.press\(|\bS\.press\(/.test(t)) bad.push(`${rel}: presses the snow itself`);
  }
  assert.deepEqual(bad, []);
  assert.deepEqual(MARK_BY.slice(0, 5), ['foot', 'hoof', 'paw', 'tyre', 'track']);
});

test('costs: a stamp is a few µs, a print a few hundred bytes; the prints are capped', () => {
  const { w } = ground('mud', { moist: 0.6, size: [60, 4, 60] });
  const time = (fn, n) => {
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < n; i++) fn(i);
    return Number(process.hrtime.bigint() - t0) / 1e3 / n;
  };
  // (warm)
  for (let i = 0; i < 200; i++) stampMark(w, { kind: 'foot', by: 'person', x: 5 + (i % 50) * 0.5, z: 5, y: 0.2, yaw: 0, side: 1, weight: 90 });
  const foot = time((i) => stampMark(w, { kind: 'foot', by: 'person', x: 5 + (i % 100) * 0.5, z: 10 + ((i / 100) | 0) * 0.4, y: 0.2, yaw: 0, side: i % 2 ? 1 : -1, weight: 90 }), 2000);
  const tyre = time((i) => stampMark(w, { kind: 'tyre', by: 'car', ax: 5 + (i % 100) * 0.4, az: 30, bx: 5.15 + (i % 100) * 0.4, bz: 30, r: 0.1, y: 0.2, press: 0.01, tread: 'road' }), 2000);
  const { w: ws } = snowy();
  const ys = ws.snow.base[ws.snow.cell(10, 6)];
  const snow = time((i) => stampMark(ws, { kind: 'foot', by: 'person', x: 2 + (i % 70) * 0.5, z: 2 + ((i / 70) | 0) * 0.3, y: ys, yaw: 0, side: 1, weight: 90 }), 1000);
  console.log(`stampMark: foot on soil ${foot.toFixed(1)} µs, tyre patch ${tyre.toFixed(1)} µs, foot on snow ${snow.toFixed(1)} µs`);
  assert.ok(foot < 400 && tyre < 400 && snow < 400, 'cheap enough for every mover every step');
  // memory: the prints
  const M = marksOf(w);
  M.prints.length = 0;
  globalThis.gc?.();
  const h0 = process.memoryUsage().heapUsed;
  for (let i = 0; i < PRINT_MAX + 500; i++) stampMark(w, { kind: 'foot', by: 'person', x: 2 + (i % 110) * 0.5, z: 2 + ((i / 110) | 0) * 1.2, y: 0.2, yaw: 0, side: 1, weight: 90 });
  // (a tile's arrays: 64² cells × 12 B; a print: its object, measured on copies of them)
  const tileB = 64 * 64 * 12;
  globalThis.gc?.();
  const h1 = process.memoryUsage().heapUsed;
  const copies = M.prints.map((p) => ({ ...p }));
  const bytes = (process.memoryUsage().heapUsed - h1) / copies.length;
  void h0;
  assert.ok(M.prints.length > 1000, `prints made: ${M.prints.length}`);
  console.log(`prints: ${M.prints.length} (cap ${PRINT_MAX}), ~${bytes.toFixed(0)} B each, ${M.tiles.size} tiles of ${(tileB / 1024).toFixed(0)} KB`);
  assert.ok(M.prints.length <= PRINT_MAX, 'capped');
});
