import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar } from '../src/sim/cars.js';
import { carWinter, stepOneCar, sightOf, paneClear } from '../src/sim/carWinter.js';
import { SCENARIOS } from '../src/scenarios.js';

/**
 * What a driver sees out of a frosted car in the winter yard (sim/carWinter.js sightOf), as the
 * scene has it (?scenario=winterMorning): the sight stayed at 0.06..0.12 in the cars left running
 * (no heater on with no one in them: a car left running to warm up has its heater on, as its
 * driver leaves it), and a car that stood the night in the garage had the night's snow on its glass.
 */
const sc = SCENARIOS.winterMorning;
const W = sc.weather;
const ENV = { Tamb: W.ambient, RH: W.humidity, wind: W.windSpeed, clear: 1, sunEl: 6, solar: 60, snowRate: 0, snowCover: W.snowCover };
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

test('a car left running to warm up: its heater on; the screen clears over a few minutes, the mist does not come back', () => {
  const params = sc.objects.find((o) => o.type === 'car' && o.params.heater === 'on').params;
  const c = newCar(params);
  carWinter(c, ENV);
  c.running = true;
  const sight = {};
  let mistBack = 0;
  for (let t = 0; t <= 900; t += 0.5) {
    c.engineT = Math.max(c.engineT ?? 0, 75); // (its engine kept warm: it idles)
    stepOneCar(c, 0.5, ENV);
    if (t % 60 === 0) sight[t] = sightOf(c);
    if (t > 360) mistBack = Math.max(mistBack, mean(c.winter.panes.ws.mist));
  }
  assert.ok(sight[0] < 0.1, `white with frost at first (${sight[0].toFixed(2)})`);
  assert.ok(sight[120] < 0.4, `not at once (${sight[120].toFixed(2)} after 2 minutes)`);
  assert.ok(sight[360] > 0.5, `half clear within six minutes (${sight[360].toFixed(2)})`);
  assert.ok(sight[900] > 0.8, `clear in a quarter of an hour (${sight[900].toFixed(2)})`);
  for (let t = 60; t <= 900; t += 60) assert.ok(sight[t] >= sight[t - 60] - 0.02, `clearing all along (${t} s)`);
  assert.ok(mistBack < 0.05, `the inside stays clear with the heater on (${mistBack.toFixed(3)})`);
  // the van left idling, its heater not set: on as well
  const van = newCar(sc.objects.find((o) => o.type === 'car' && o.params.powertrain === 'diesel').params);
  carWinter(van, ENV);
  assert.ok(van.winter.heater, 'the idling van’s heater on');
  const off = newCar({ ...params, heater: 'off' });
  carWinter(off, ENV);
  assert.ok(!off.winter.heater, 'unless set off');
});

test('with the heater off and someone breathing in it, the mist comes back on the cleared glass', () => {
  const c = newCar({ frost: 'none' });
  carWinter(c, ENV);
  for (const P of Object.values(c.winter.panes)) P.mist.fill(0);
  c.seats[0].who = { name: 'driver' };
  if (c.seats[1]) c.seats[1].who = { name: 'passenger' };
  for (let t = 0; t < 600; t += 1) stepOneCar(c, 1, ENV);
  const m = mean(c.winter.panes.ws.mist);
  assert.ok(m > 0.1 || paneClear(c, 'ws') < 0.9, `two people's breath mists it (${m.toFixed(3)})`);
});

test('a car that stood the night in the garage: none of the night’s snow on its glass', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({ world: sc.world, weather: sc.weather, objects: sc.objects.filter((o) => o.type === 'garage' || (o.type === 'car' && o.params.frost === 'none')) });
  sim.advance(0.5, 4000);
  const c = sim.world.cars[0];
  assert.ok(c.winter, 'its winter state');
  assert.equal(mean(c.winter.panes.ws.snow), 0, 'no snow on its screen');
  assert.ok(sightOf(c) > 0.9, `it sees out (${sightOf(c).toFixed(2)})`);
});
