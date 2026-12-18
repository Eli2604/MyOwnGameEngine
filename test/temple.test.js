import { templeObject } from '../src/models/temple.js';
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
    objects: [templeObject({ length: 10, width: 6, height: 4, doorHeight: 3, niches: 1 }, { x: 14, z: 8.5 })],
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

test('temple: the great door opened into the wind, the candles in the draught (the front half of the hall) go out, those in the niches stay lit', () => {
  const sim = temple();
  run(sim, 2);
  const k = sim.world.doors.findIndex((d) => d.name === 'great door');
  assert.ok(k >= 0, 'the temple has a great door');
  toggleDoor(sim, k, true);
  run(sim, 8);
  const c = candles(sim);
  // (the draught is strongest from the door to the middle; at the altar the candelabras shelter their own)
  const stream = c.filter((h) => !inNiche(h) && h.pos[0] < 14);
  const niche = c.filter(inNiche);
  assert.ok(niche.length >= 2 && stream.length >= 4);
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

test('the temple stands on the mountain of the Fantasy world: its place keeps the mass of its air; the temple an object of objects (candles, candelabras, braziers, webs)', async () => {
  const { fantasyWorld } = await import('../src/fantasyWorld.js');
  const P = fantasyWorld().zones.temple;
  assert.ok(P.world.airPressure);
  const t = P.objects.find((o) => o.type === 'temple');
  const kinds = new Set(t.children.map((c) => c.type));
  for (const k of ['candle', 'candelabra', 'brazier', 'spiderWeb']) assert.ok(kinds.has(k), k);
  // the old link opens it there
  const { SCENARIO_ALIASES } = await import('../src/scenarios.js');
  assert.ok(!SCENARIOS.temple, 'no scene of its own');
  void SCENARIO_ALIASES;
});

test('temple: a grenade blows a way through the front wall; two through the thick side wall; a column whose foot is blown away comes down', async () => {
  const { explode } = await import('../src/sim/explosions.js');
  const { MAT } = await import('../src/sim/materials.js');
  const sim = createSimulation({
    world: { size: [26, 9, 17], h: 0.2, ground: 'soil' },
    weather: { ...defaultWeather(), ambient: 12 },
    // (the tests' hall: its file, buildings/temple-hall, has a niche a side, at x 14.6..15.6 from 1.6 m up: beside where it is shot)
    objects: [{ type: 'temple', params: { length: 10, width: 6, height: 4, doorHeight: 3, niches: 1, cobwebs: false }, x: 14, z: 8.5 }],
    noFire: true,
  });
  const w = sim.world;
  run(sim, 0.5);
  const through = (a, b) => {
    for (let k = 0; k <= 60; k++) {
      const t = k / 60;
      const i = w.voxelAt(a[0] + (b[0] - a[0]) * t, a[1], a[2] + (b[2] - a[2]) * t);
      if (i >= 0 && w.mat[i]) return false;
    }
    return true;
  };
  // the front wall: x 8.4..9.0 (L 5, T 0.6), beside the door (z 7.1..9.9), at z 10.6
  const front = () => [0.9, 1.1, 1.3].some((y) => [10.4, 10.6, 10.8].some((z) => through([7.8, y, z], [9.6, y, z])));
  assert.equal(front(), false);
  explode(sim, [9.25, 0.9, 10.6], 8e5, { name: 'grenade' });
  run(sim, 3);
  assert.ok(front(), 'one grenade: a way through the front wall');
  // the side wall, 1.2 m: z 11.5..12.7 (W 3); a grenade against its inner face, then another
  const side = () => [0.9, 1.2, 1.5].some((y) => [13.8, 14, 14.2].some((x) => through([x, y, 11.2], [x, y, 13.1])));
  explode(sim, [14, 0.8, 11.3], 8e5, { name: 'grenade' });
  run(sim, 3);
  const afterOne = side();
  explode(sim, [14, 0.8, 11.3], 8e5, { name: 'grenade' });
  run(sim, 3);
  assert.ok(side(), `the side wall: through after two grenades (after one: ${afterOne})`);
  // a column (the first row inside: x 14 - 5 + 2.2 = 11.2, z 8.5 - 1.4 = 7.1)
  const col = [11.2, 7.1];
  const topLayers = () => {
    let n = 0;
    for (let y = 3.6; y < 4.4; y += 0.2) for (let x = col[0] - 0.3; x < col[0] + 0.3; x += 0.2) for (let z = col[1] - 0.3; z < col[1] + 0.3; z += 0.2) if (w.mat[w.voxelAt(x, y, z)] === MAT.ashlar) n++;
    return n;
  };
  const before = topLayers();
  assert.ok(before > 0);
  explode(sim, [col[0] + 0.4, 0.9, col[1]], 8e5, { name: 'grenade' });
  run(sim, 6);
  assert.ok(topLayers() < before * 0.5, `the column came down: its top ${before} → ${topLayers()} voxels`);
});
