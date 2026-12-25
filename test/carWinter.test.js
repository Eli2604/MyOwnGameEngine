import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar, initCars } from '../src/sim/cars.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { plumeMist, exhaustOf, stepEngineHeat, tailpipe } from '../src/sim/exhaust.js';
import { carToWorld, startEngine } from '../src/sim/carPhysics.js';
import {
  carWinter, stepOneCar, paneClear, sightOf, scrape, pourWater, setHeater, setRearHeat, blindSpeed, WINTER_GRID,
} from '../src/sim/carWinter.js';
import { washer, setWipers, stepWipersOf } from '../src/sim/carWipers.js';
import { loadObjectFiles, worldObjectFiles } from '../src/render/objectFiles.js';
import '../src/render/cars.js';

// (the vehicles drawn from their library files, FEAT-200: read first, as main.js does before a scene opens)
await loadObjectFiles(worldObjectFiles());

const NIGHT = { Tamb: -4, RH: 0.85, wind: 1, clear: 1, sunEl: -20, solar: 0, snowRate: 0 };
const MORNING = { ...NIGHT, sunEl: 4 };
const run = (c, s, env, dt = 5) => {
  for (let t = 0; t < s; t += dt) stepOneCar(c, dt, env);
  return c;
};
/** A car left out overnight (frost: none at the start, the night does it). */
const nightCar = (env = NIGHT, params = {}) => {
  const c = newCar({ frost: 'none', ...params });
  carWinter(c, env);
  return run(c, 8 * 3600, env, 10);
};
const rowClear = (c, pane, r) => {
  const P = c.winter.panes[pane];
  let s = 0;
  for (let q = 0; q < P.nu; q++) s += P.clear[q + P.nu * r];
  return s / P.nu;
};
/** Its inside wiped dry (what is tested is the outside). */
const dry = (c) => {
  for (const P of Object.values(c.winter.panes)) P.mist.fill(0);
  return c;
};
const sitIn = (c) => {
  c.seats[0].who = { name: 'driver' };
};

/* ------------------------------------------------------------------ the plume */

test('the plume shows by the air: thick white in a frost, next to nothing in mild dry air, some in damp', () => {
  const warm = { Tex: 90 };
  const frost = plumeMist(-8, 0.8, warm), mild = plumeMist(16, 0.4, warm), damp = plumeMist(10, 0.95, warm);
  assert.ok(frost > 0.6, `frost ${frost}`);
  assert.ok(mild < 0.05, `mild ${mild}`);
  assert.ok(damp > mild + 0.1 && damp < frost, `damp ${damp}`);
  // a cold engine's wetter, cooler gas shows more, even in mild air
  assert.ok(plumeMist(16, 0.4, { Tex: 40, lw: 0.004 }) > mild + 0.1);
  // and the colder, the more
  assert.ok(plumeMist(-15, 0.8, warm) >= frost && frost > plumeMist(2, 0.8, warm));
  // a raw morning just above freezing (winterPass: 0.5 °C, 92 %): a warm car's gas at the pipe's mouth
  // shows plainly (mixed by density, the shrinking hot gas lost its vapour: 0.16, never seen)
  assert.ok(plumeMist(0.5, 0.92, { Tex: 0.5 + 89 }) > 0.45);
});

test('a cold engine fumes more than a warm one; a rev puffs; a diesel under load is dark', () => {
  const c = newCar({});
  c.running = true;
  c.engineT = -5;
  const cold = { ...exhaustOf(c, -5) };
  c.engineT = 85;
  const warm = { ...exhaustOf(c, -5) };
  assert.ok(cold.water > warm.water * 1.5, `cold ${cold.water} warm ${warm.water}`);
  assert.ok(cold.Tex < warm.Tex);
  // idle: ~0.2 g/s of water, ~2 kW
  assert.ok(warm.water > 1e-4 && warm.water < 5e-4 && warm.heat > 1000 && warm.heat < 5000, JSON.stringify(warm));
  // a blip of the throttle
  c.rpm = 800;
  exhaustOf(c, -5);
  c._exhDt = 0.1;
  c.rpm = 2200;
  assert.ok(exhaustOf(c, -5).puff > 0.5);
  // a diesel: idle grey, under load black and much more of it
  const d = newCar({ powertrain: 'diesel' });
  d.running = true;
  d.engineT = 80;
  const idle = { ...exhaustOf(d, 0) };
  d.loadK = 1;
  d.power = 60e3;
  const load = { ...exhaustOf(d, 0) };
  assert.ok(load.dark > idle.dark + 0.4 && load.soot > idle.soot * 10, `idle ${idle.dark} ${idle.soot} load ${load.dark} ${load.soot}`);
  // a petrol's soot is next to none
  c.loadK = 1;
  c.power = 60e3;
  c.engineT = 85;
  assert.ok(exhaustOf(c, 0).soot < load.soot / 20);
  // an EV gives off nothing
  const ev = newCar({ powertrain: 'electric' });
  ev.running = true;
  assert.equal(exhaustOf(ev, 0).water, 0);
});

test('the engine warms up over minutes idling and cools off stopped', () => {
  const c = newCar({});
  c.running = true;
  c.engineT = -5;
  for (let t = 0; t < 600; t += 1) stepEngineHeat(c, 1, -5, exhaustOf(c, -5).fuel * 43e6 * 0.3);
  assert.ok(c.engineT > 25 && c.engineT < 90, `after 10 min idling ${c.engineT}`);
  c.running = false;
  const T = c.engineT;
  for (let t = 0; t < 3600; t += 5) stepEngineHeat(c, 5, -5, 0);
  assert.ok(c.engineT < T - 15, `after an hour stopped ${c.engineT}`);
});

/* ------------------------------------------------------------------ into the air: the garage */

function idling(door) {
  const objects = [{ type: 'car', params: { frost: 'none' }, x: 6, z: 6, rotation: 0 }];
  if (door) objects.push({ type: 'garage', params: { length: 6.4, width: 3.2, height: 2.4, door }, x: 5.9, z: 6, rotation: 0 });
  const sim = createSimulation({ world: { size: [16, 4, 12], h: 0.2 }, weather: { ambient: -2, humidity: 0.8, windSpeed: 1, windDir: 0 }, objects });
  const c = initCars(sim.world)[0];
  c.keepRunning = true;
  startEngine(c);
  c.engineT = 20;
  for (let t = 0; t < 120; t += 0.1) sim.step(0.1);
  const w = sim.world;
  // the air round the car, in the garage's room
  let smoke = 0, steam = 0, T = 0, o2 = 0, n = 0;
  for (let x = 3.6; x <= 8.2; x += w.ah)
    for (let y = 0.3; y <= 2.0; y += w.ah)
      for (let z = 5; z <= 7; z += w.ah) {
        const a = w.airIdx(Math.floor(x / w.ah), Math.floor(y / w.ah), Math.floor(z / w.ah));
        smoke += w.smoke[a];
        steam += w.steam[a];
        T += w.airT[a];
        o2 += w.o2[a];
        n++;
      }
  return { c, smoke, steam, T: T / n, o2: o2 / n, w };
}

test('an idling car fills a closed garage with its fumes; in the open they drift off', () => {
  const open = idling(null);
  const shut = idling('shut');
  assert.ok(open.c.running && shut.c.running, 'running');
  assert.ok(open.c.exhaust?.on && open.c.exhaust.mist > 0.3, `the plume in the frost ${open.c.exhaust?.mist}`);
  assert.ok(shut.steam > open.steam * 2, `steam: shut ${shut.steam} open ${open.steam}`);
  assert.ok(shut.T > open.T + 0.5, `warmer: shut ${shut.T} open ${open.T}`);
  assert.ok(shut.smoke > open.smoke, `fumes: shut ${shut.smoke} open ${open.smoke}`);
  assert.ok(shut.o2 < open.o2, `oxygen: shut ${shut.o2} open ${open.o2}`);
  // and its tailpipe is where the car's rear is
  const p = carToWorld(shut.c, tailpipe(shut.c).at);
  assert.ok(p[0] < shut.c.x - 1.5);
});

/* ------------------------------------------------------------------ frost, snow */

test('a clear freezing night frosts its glass and body over; a cloudy one does not', () => {
  const clear = nightCar();
  const cloudy = nightCar({ ...NIGHT, clear: 0 });
  assert.ok(paneClear(clear, 'ws') < 0.1, `clear night ${paneClear(clear, 'ws')}`);
  assert.ok(clear.winter.panes.ws.T[50] < NIGHT.Tamb - 2, 'the glass below the air');
  assert.ok(clear.winter.bodyFrost > 0.5);
  assert.ok(paneClear(cloudy, 'ws') > 0.8, `cloudy night ${paneClear(cloudy, 'ws')}`);
  // a mild night: nothing
  assert.ok(paneClear(nightCar({ ...NIGHT, Tamb: 6 }), 'ws') > 0.8);
  // the driver sees nothing through it
  assert.ok(sightOf(clear) < 0.1);
  assert.ok(blindSpeed(sightOf(clear)) < 3);
  assert.equal(blindSpeed(1), Infinity);
});

test('snow falling on a parked car lies on its roof, bonnet and glass', () => {
  const env = { ...NIGHT, clear: 0, snowRate: 3 / 3600 };
  const c = newCar({ frost: 'none' });
  carWinter(c, env);
  run(c, 4 * 3600, env, 10);
  const S = c.winter.surf;
  assert.ok(S.roof.d > 0.05 && S.bonnet.d > 0.03, `roof ${S.roof.d} bonnet ${S.bonnet.d}`);
  assert.ok(paneClear(c, 'ws') < 0.3, `screen ${paneClear(c, 'ws')}`);
});

/* ------------------------------------------------------------------ clearing it */

test('the heater clears the screen from the vents outwards; the mist inside clears; the rear window clears in lines', () => {
  const c = nightCar();
  sitIn(c);
  c.running = true;
  c.engineT = 70;
  setRearHeat(c, true);
  const P = c.winter.panes.ws;
  let sawBand = false;
  for (let t = 0; t < 900; t += 1) {
    stepOneCar(c, 1, MORNING);
    if (rowClear(c, 'ws', 0) > 0.8 && rowClear(c, 'ws', P.nv - 1) < 0.2) sawBand = true;
  }
  assert.ok(sawBand, 'the foot of the screen cleared while its top was still frosted');
  assert.ok(paneClear(c, 'ws') > 0.85, `in the end clear ${paneClear(c, 'ws')}`);
  assert.ok(c.winter.Tc > 12, `the cabin warmed ${c.winter.Tc}`);
  // the heated rear window: its lines clear before the glass between them
  const d = nightCar();
  d.running = true;
  setRearHeat(d, true);
  let lines = false;
  for (let t = 0; t < 600; t += 1) {
    stepOneCar(d, 1, MORNING);
    const on = rowClear(d, 'rear', 1), off = rowClear(d, 'rear', 2);
    if (on > 0.7 && off < 0.4) lines = true;
  }
  assert.ok(lines, 'clear lines with frost between them');
  // a cold engine's heater blows cold air: little clears
  const e = nightCar();
  sitIn(e);
  e.running = true;
  e.engineT = -4;
  e.spec.engine = null; // (its coolant held cold)
  run(e, 120, MORNING, 1);
  assert.ok(paneClear(e, 'ws') < 0.2, `cold heater ${paneClear(e, 'ws')}`);
});

test('the heater left on holds the cabin at its set point (PLAN3 DI: a thermostat; it went on to 45 °C)', () => {
  // (defrosting, until the screen is clear, it holds the cabin 8 °C warmer)
  for (const [set, lo, hi] of [[undefined, 19, 23.5], [26, 24, 28.5]]) {
    const c = nightCar(NIGHT, set ? { cabinT: set, heater: 'on' } : { heater: 'on' });
    sitIn(c);
    c.running = true;
    let top = -99, late = -99;
    for (let t = 0; t < 1800; t++) {
      c.engineT = 88; // (a warm engine, its coolant held by its own thermostat)
      stepOneCar(c, 1, MORNING);
      top = Math.max(top, c.winter.Tc);
      if (t > 1200) late = Math.max(late, c.winter.Tc);
    }
    assert.ok(paneClear(c, 'ws') > 0.85, `the screen cleared (${paneClear(c, 'ws').toFixed(2)})`);
    assert.ok(c.winter.Tc > lo && c.winter.Tc < hi && late < hi, `set ${set ?? 21}: the cabin ${c.winter.Tc.toFixed(1)} °C after 30 min (at most ${late.toFixed(1)} in the last 10)`);
    assert.ok(top < hi + 8.5, `never hot (${top.toFixed(1)} °C at most, defrosting)`);
  }
});

test('breath mists the glass inside a cold car; the heater clears it', () => {
  const env = { ...MORNING, clear: 0, Tamb: 2, RH: 0.9 };
  const c = newCar({ frost: 'none' });
  carWinter(c, env);
  run(c, 3600, env, 10);
  c.seats[0].who = { name: 'a' };
  c.seats[1].who = { name: 'b' };
  run(c, 600, env, 2);
  const P = c.winter.panes.ws;
  const mist = P.mist.reduce((s, x) => s + x, 0) / P.mist.length;
  assert.ok(mist > 0.25, `misted ${mist}`);
  c.running = true;
  c.engineT = 70;
  setHeater(c, true);
  run(c, 400, env, 1);
  const after = P.mist.reduce((s, x) => s + x, 0) / P.mist.length;
  assert.ok(after < mist * 0.3, `cleared ${after}`);
});

test('wipers with winter washer fluid clear frost; water sprayed on freezing glass freezes again', () => {
  const cold = { ...MORNING, Tamb: -8 };
  const c = dry(nightCar({ ...NIGHT, Tamb: -8 }));
  const before = paneClear(c, 'ws');
  washer(c, 3);
  setWipers(c, true);
  for (let t = 0; t < 20; t += 0.05) (stepOneCar(c, 0.05, cold), stepWipersOf(c, 0.05));
  assert.ok(paneClear(c, 'ws') > before + 0.4, `washer fluid ${before} → ${paneClear(c, 'ws')}`);
  // plain water in the washer: it glazes the screen
  const d = dry(nightCar({ ...NIGHT, Tamb: -8 }, { screenwash: 'water' }));
  washer(d, 3);
  setWipers(d, true);
  for (let t = 0; t < 20; t += 0.05) (stepOneCar(d, 0.05, cold), stepWipersOf(d, 0.05));
  setWipers(d, false);
  for (let t = 0; t < 20; t += 0.05) (stepOneCar(d, 0.05, cold), stepWipersOf(d, 0.05));
  const ice = d.winter.panes.ws.ice.reduce((s, x) => s + x, 0);
  assert.ok(ice > 5, `glazed ${ice}`);
  assert.ok(paneClear(d, 'ws') < paneClear(c, 'ws'));
  // dry wipers on hard frost barely touch it
  const e = nightCar({ ...NIGHT, Tamb: -8 });
  setWipers(e, true);
  for (let t = 0; t < 6; t += 0.05) (stepOneCar(e, 0.05, cold), stepWipersOf(e, 0.05));
  assert.ok(paneClear(e, 'ws') < 0.4);
});

test('a scraper clears a patch; warm water poured over the frost melts it, then it glazes over', () => {
  const c = dry(nightCar());
  const P = c.winter.panes.ws;
  scrape(c, 'ws', 0.3, 0.5, 0.12, 1);
  const i = Math.floor(0.3 * P.nu) + P.nu * Math.floor(0.5 * P.nv);
  assert.ok(P.clear[i] > 0.85, `the patch ${P.clear[i]}`);
  assert.ok(paneClear(c, 'ws') < 0.3, 'only the patch');
  // the whole screen, stroke by stroke: the driver sees again
  for (let v = 0.95; v > 0; v -= 0.15) for (let u = 0; u <= 1; u += 0.05) scrape(c, 'ws', u, v, 0.11, 0.3);
  assert.ok(sightOf(c) > 0.75, `scraped ${sightOf(c)}`);
  // warm water down the middle of the rear window
  const d = dry(nightCar());
  pourWater(d, 'rear', 3, 50);
  const R = d.winter.panes.rear;
  const mid = Math.floor(R.nu / 2) + R.nu * 4;
  assert.ok(R.clear[mid] > 0.6, `melted ${R.clear[mid]}`);
  assert.ok(R.wet[mid] > 0);
  run(d, 600, { ...MORNING, Tamb: -6 }, 1);
  assert.ok(R.ice[mid] > 0.1, `glazed over ${R.ice[mid]}`);
});

test('snow slides off the roof onto the screen on a hard stop, blows off at speed; the engine melts the bonnet\'s', () => {
  const env = { ...MORNING, clear: 0 };
  const c = newCar({ frost: 'none', snowOnCar: 0.1 });
  carWinter(c, env);
  setRearHeat(c, false);
  const ws0 = c.winter.panes.ws.snow.reduce((s, x) => s + x, 0);
  // driving at 10 m/s, then braked at 7 m/s²
  c.vx = c.u = 10;
  stepOneCar(c, 0.1, env);
  c.vx = c.u = 9.3;
  stepOneCar(c, 0.1, env);
  assert.ok(c.winter.surf.roof.d < 0.05, `roof ${c.winter.surf.roof.d}`);
  assert.ok(c.winter.panes.ws.snow.reduce((s, x) => s + x, 0) > ws0 + 0.5, 'onto the windscreen');
  assert.ok(c.winter.events.some((e) => e.kind === 'forward'));
  // at motorway speed it blows off
  const d = newCar({ frost: 'none', snowOnCar: 0.1 });
  carWinter(d, env);
  d.vx = d.u = 30;
  for (let t = 0; t < 60; t += 0.5) stepOneCar(d, 0.5, env);
  assert.ok(d.winter.surf.roof.d < 0.03 && d.winter.surf.boot.d < 0.03, `blown ${d.winter.surf.roof.d}`);
  assert.ok(d.winter.events.some((e) => e.kind === 'blown'));
  // a warm engine melts the bonnet's snow before the boot's
  const e = newCar({ frost: 'none', snowOnCar: 0.08 });
  carWinter(e, env);
  e.engineT = 80;
  run(e, 2400, env, 2);
  assert.ok(e.winter.surf.bonnet.d < e.winter.surf.boot.d - 0.015, `bonnet ${e.winter.surf.bonnet.d} boot ${e.winter.surf.boot.d}`);
});

test('the grids are what the drawing expects', () => {
  const c = nightCar();
  for (const [k, [nu, nv]] of Object.entries(WINTER_GRID)) assert.equal(c.winter.panes[k].clear.length, nu * nv);
});

test('the winter morning (?scenario=winterMorning): frosted cars; the driver clears his glass and starts it', async () => {
  const { openScenario } = await import('./scenes.js');
  const { defaultParams } = await import('../src/models/index.js');
  const sc = openScenario('winterMorning');
  for (const o of sc.objects) o.params = { ...defaultParams(o.type), ...o.params };
  const sim = createSimulation(sc);
  for (let t = 0; t < 45; t += 0.1) sim.step(0.1);
  const [blue, white, red] = sim.world.cars;
  assert.ok(sightOf(red) < 0.1, `the red car stands frosted ${sightOf(red)}`);
  assert.ok(blue.running && white.running && !red.running);
  assert.ok(paneClear(blue, 'ws') > paneClear(red, 'ws') + 0.4, `scraped ${paneClear(blue, 'ws')}`);
  assert.ok(blue.exhaust?.on && blue.exhaust.mist > 0.5, 'its plume in the frost');
  const man = sim.world.enemies.find((e) => e.civilian);
  assert.ok(man && (man.anim === 'scrapeGlass' || man.inCar === blue), `the driver ${man?.anim}`);
  // (in his own clothes, a coat and a scarf, not a soldier's kit: browser check round 5)
  assert.ok(man.outfit?.id === 'civilian' && man.kit.armour === 'none' && !man.kit.helmet && /coat/.test(JSON.stringify(man.looks.cloth)), 'the driver dressed for a winter morning');
});

test('the car\'s snow: no box of its voxels round a parked car, no slab on a roof; the cushions on its shaped body', async () => {
  const THREE = await import('three');
  const { CarRenderer } = await import('../src/render/cars.js');
  const { F_HIDDEN } = await import('../src/sim/world.js');
  const { stepSnowDrift, DRIFT } = await import('../src/sim/snowDrift.js');
  const { snowCushion } = await import('../src/render/carWinter.js');
  const { winterPanels } = await import('../src/sim/carWinter.js');
  const { defaultParams } = await import('../src/models/index.js');
  // a parked car on a snowfield, a strong wind blowing the snow at it
  const sim = createSimulation({
    world: { size: [24, 5, 12], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0, ambient: -5 },
    noFire: true,
    objects: [{ type: 'terrain', params: { width: 24, depth: 12, base: 0.5, surface: 'snow', snow: 0.3 }, x: 12, z: 6 }, { type: 'car', params: { ...defaultParams('car'), bodyColor: '#2f5fa8', snowOnCar: 0 }, x: 14, y: 'auto', z: 6, rotation: 0 }],
  });
  // (snowOnCar 0: bare at the start, not under the night's snow off the field round it, so what the wind lays is measured)
  const w = sim.world;
  const c = initCars(w)[0];
  // its voxels hidden under its shaped body; and still when the body is built again at another tier
  // (they were shown again then: a dark-blue box of its voxels round the car, frosted at its edges)
  const R = new CarRenderer(new THREE.Group(), { assets: {} });
  R.setWorld(w);
  R.update(0.1);
  const hidden = () => {
    if (w.listDirty) w.rebuildLists();
    let n = 0, h = 0;
    for (let k = 0; k < w.solidCount; k++) if (w.owner[w.solids[k]] === c.owner) (n++, w.flags[w.solids[k]] & F_HIDDEN && h++);
    return [n, h];
  };
  let [n, h] = hidden();
  assert.ok(n > 100 && h === n, `hidden under its body (${h} of ${n})`);
  w.time = 1;
  R.setQuality({ carBody: R.detail === 2 ? 1 : 2 });
  for (let k = 0; k < 4; k++) (w.time += 0.6), R.update(0.1);
  [n, h] = hidden();
  assert.equal(h, n, `after a tier change, still hidden (${h} of ${n})`);
  // a gale blowing the snow at it: some on its roof, bonnet and boot, not a slab (it was up to 40 cm)
  w.snow.rho.fill(150);
  const fake = { world: w, weather: { windSpeed: 16, windDir: 270, ambient: -5, rain: 0 } };
  for (let t = 0; t < 120; t++) (w.time += 1), stepSnowDrift(fake, 1, { clear: 0.3 });
  const W = c.winter;
  for (const id of ['roof', 'bonnet', 'boot']) assert.ok(W.surf[id].d <= DRIFT.carMax + 1e-9, `${id}: ${(W.surf[id].d * 100).toFixed(1)} cm, no slab`);
  // each cushion on the shaped body's own top: within its outline, at its line's height
  const P = winterPanels(c);
  for (const id of ['roof', 'bonnet', 'boot']) {
    const g = P[id];
    const { pos } = snowCushion(g, 16);
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      // (the body's height and half width there: its line between its samples)
      const L = g.line, k = Math.max(1, L.findIndex((q) => q[0] >= x));
      const a = L[Math.min(k, L.length - 1) - 1], b = L[Math.min(k, L.length - 1)];
      const f = b[0] > a[0] ? Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))) : 0;
      const ly = a[1] + (b[1] - a[1]) * f, hw = a[2] + (b[2] - a[2]) * f;
      assert.ok(x >= g.o[0] - 1e-6 && x <= g.o[0] + g.eu[0] + 1e-6 && Math.abs(z) <= hw + 1e-6, `${id}: within the body's outline`);
      assert.ok(Math.abs(y - ly) < 0.06, `${id}: on the body's line (${(y - ly).toFixed(3)} m off)`);
    }
  }
});

test('the winter morning: the driver walks to his car on the ground (not 0.3 m under it) and reaches it', async () => {
  const { openScenario } = await import('./scenes.js');
  const { defaultParams } = await import('../src/models/index.js');
  const sc = openScenario('winterMorning');
  for (const o of sc.objects) o.params = { ...defaultParams(o.type), ...o.params };
  const sim = createSimulation(sc);
  sim.step(0.1);
  const blue = sim.world.cars[0];
  const man = sim.world.enemies.find((e) => e.civilian);
  const from = man.p.slice();
  let walked = 0, worst = 0, best = Infinity;
  for (let t = 0; t < 30; t += 0.1) {
    const q = man.p.slice();
    sim.step(0.1);
    if (man.anim === 'walk') {
      walked += Math.hypot(man.p[0] - q[0], man.p[2] - q[2]);
      // (the yard's top: one 0.2 m layer of soil; his feet on it as he walks)
      worst = Math.max(worst, Math.abs(man.p[1] - 0.2));
    }
    best = Math.min(best, Math.hypot(man.p[0] - blue.x, man.p[2] - blue.z));
  }
  assert.ok(Math.abs(from[1] - 0.2) < 0.05, `placed on the ground (${from[1].toFixed(2)})`);
  assert.ok(walked > 3, `he walked (${walked.toFixed(1)} m)`);
  assert.ok(worst < 0.05, `his feet on the ground as he walks (${worst.toFixed(2)} m off)`);
  assert.ok(best < 2, `he reached his car (${best.toFixed(2)} m from it)`);
});
