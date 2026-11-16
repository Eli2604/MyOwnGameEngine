import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS } from '../src/scenarios.js';
import { toggleDoor } from '../src/sim/doors.js';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { defaultWeather } from '../src/sim/weather.js';
import { stepFlameWind, relight, FLAME_HOLDS } from '../src/sim/flameWind.js';
import { airAt } from '../src/sim/airAt.js';

/** A small temple (to keep the test quick), the wind on its great door. */
function temple({ windSpeed = 6, windDir = 0, airPressure = true } = {}) {
  return createSimulation({
    world: { size: [26, 9, 17], h: 0.2, ground: 'soil', airPressure },
    weather: { ...defaultWeather(), ambient: 12, windSpeed, windDir },
    objects: [{ type: 'temple', params: { length: 10, width: 6, height: 4, doorHeight: 3, niches: 1 }, x: 14, z: 8.5 }],
    noFire: true,
  });
}
const run = (sim, t) => {
  const end = sim.world.time + t;
  while (sim.world.time < end) sim.step(sim.dt);
};
const candles = (sim) => sim.world.heaters.filter((h) => h.kind === 'candle');
// the niches are in the side walls: a candle more than the hall's half width (3 m) from its middle line
const inNiche = (h) => Math.abs(h.pos[2] - 8.5) > 3;

test('temple: the great door shut, the candles burn on', () => {
  const sim = temple();
  run(sim, 8);
  const c = candles(sim);
  assert.ok(c.length >= 8, `${c.length} candles`);
  const out = c.filter((h) => !h.on);
  assert.equal(out.length, 0, `out: ${out.map((h) => h.pos.map((v) => v.toFixed(1)).join(',')).join(' ')}`);
});

test('temple: the great door opened into the wind, the candles in the draught go out, those in the niches stay lit', () => {
  const sim = temple();
  run(sim, 2);
  const k = sim.world.doors.findIndex((d) => d.name === 'great door');
  assert.ok(k >= 0, 'the temple has a great door');
  toggleDoor(sim, k, true);
  run(sim, 8);
  const c = candles(sim);
  const stream = c.filter((h) => !inNiche(h));
  const niche = c.filter(inNiche);
  assert.ok(niche.length >= 2 && stream.length >= 6);
  const streamOut = stream.filter((h) => !h.on).length;
  assert.ok(streamOut >= stream.length * 0.75, `${streamOut} of ${stream.length} in the stream out`);
  assert.ok(niche.every((h) => h.on), `niches: ${niche.map((h) => (h.on ? 'lit' : 'out')).join(' ')}`);
  // the events say so (the renderer and the sound hear of it)
  assert.ok(sim.world.events.some((e) => e.type === 'flameOut' && e.cause === 'wind'));
});

test('temple: without the pressure solve the open door makes no draught through the hall (the old flat 12 %)', () => {
  const sim = temple({ airPressure: false });
  run(sim, 2);
  toggleDoor(sim, sim.world.doors.findIndex((d) => d.name === 'great door'), true);
  run(sim, 6);
  const out = candles(sim).filter((h) => !h.on).length;
  assert.ok(out <= 2, `${out} candles out`);
});

test('flame wind: a candle goes out above its limit, stays lit below it, and can be lit again', () => {
  const w = new World({ size: [4, 2, 4], h: 0.1, ambient: 15 });
  w.rebuildLists();
  const sim = new Simulation(w, defaultWeather());
  const ht = { pos: [2, 1, 2], power: 80, radius: 0.01, height: 0.05, light: true, label: 'candle', kind: 'candle', on: true };
  w.heaters.push(ht);
  const blow = (v) => {
    for (let a = 0; a < w.NA; a++) {
      w.vx[a] = v;
      w.vy[a] = 0;
      w.vz[a] = 0;
    }
    for (let i = 0; i < 20; i++) stepFlameWind(sim, 0.1);
  };
  blow(0.5 * FLAME_HOLDS.candle);
  assert.equal(ht.on, true, 'half its limit: lit');
  assert.ok(Math.abs(airAt(w, ht.pos).vx - 0.5) < 1e-6, 'the air at the wick');
  blow(1.3 * FLAME_HOLDS.candle);
  assert.equal(ht.on, false, 'past its limit: out');
  assert.equal(ht.out, 'wind');
  blow(0);
  relight(sim, ht);
  assert.equal(ht.on, true);
  assert.equal(ht.power, 80, 'burning as before');
  // a torch takes a wind that puts a candle out
  const torch = { pos: [1, 1, 1], power: 1500, radius: 0.05, height: 0.35, light: true, label: 'torch', on: true };
  w.heaters.push(torch);
  blow(5);
  assert.equal(torch.on, true, 'a torch in 5 m/s');
});

test('temple scenario: it builds, with its doors, candles and the pressure solve', () => {
  const sc = SCENARIOS.temple;
  assert.ok(sc.world.airPressure);
  assert.equal(sc.objects[0].type, 'temple');
});
