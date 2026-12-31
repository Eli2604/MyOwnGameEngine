import { templeObject } from '../tools/authoring/templeObject.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS } from './scenes.js';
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
  const { SCENARIOS, cloneScene } = await import('./scenes.js');
  const P = cloneScene(SCENARIOS.fantasy).zones.temple;
  assert.ok(P.world.airPressure);
  const t = P.objects.find((o) => o.type === 'temple');
  const kinds = new Set(t.children.map((c) => c.type));
  for (const k of ['candle', 'candelabra', 'brazier', 'spiderWeb']) assert.ok(kinds.has(k), k);
  // the old link opens it there
  const { SCENARIO_ALIASES } = await import('./scenes.js');
  assert.ok(!SCENARIOS.temple, 'no scene of its own');
  void SCENARIO_ALIASES;
});

test('temple: a grenade blows a way through the front wall; two through the thick side wall; a column whose foot is blown away comes down', async () => {
  const { explode } = await import('../src/sim/explosions.js');
  const { MAT } = await import('../src/sim/materials.js');
  const { F_BROKEN } = await import('../src/sim/world.js');
  const sim = createSimulation({
    world: { size: [26, 9, 17], h: 0.2, ground: 'soil' },
    weather: { ...defaultWeather(), ambient: 12 },
    // (the tests' hall: its file, buildings/temple-hall, has a niche a side, at x 14.6..15.6 from 1.6 m up: beside where it is shot)
    objects: [{ type: 'temple', params: { length: 10, width: 6, height: 4, doorHeight: 3, niches: 1, cobwebs: false }, x: 14, z: 8.5 }],
    noFire: true,
  });
  const w = sim.world;
  run(sim, 0.5);
  // a way through a wall: the air in a box round the place joined from its one face to its other (a
  // flood fill, voxel to voxel: a ragged hole round what is left of the wall, not one straight line; the
  // masonry over the breach comes down into it and lies either side of it, sim/collapse.js)
  const through = ([x0, y0, z0], [x1, y1, z1], axis) => {
    const h = w.h;
    const [a0, b0, c0] = [x0, y0, z0].map((v) => Math.round(v / h - 0.5));
    const [a1, b1, c1] = [x1, y1, z1].map((v) => Math.round(v / h - 0.5));
    const lo = [a0, b0, c0][axis], hi = [a1, b1, c1][axis];
    const seen = new Set(), q = [];
    const free = (x, y, z) => x >= a0 && x <= a1 && y >= b0 && y <= b1 && z >= c0 && z <= c1 && !w.mat[w.idx(x, y, z)];
    for (let x = a0; x <= a1; x++) for (let y = b0; y <= b1; y++) for (let z = c0; z <= c1; z++) if ([x, y, z][axis] === lo && free(x, y, z)) q.push([x, y, z]), seen.add(`${x},${y},${z}`);
    while (q.length) {
      const c = q.pop();
      if (c[axis] === hi) return true;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const n = [c[0] + dx, c[1] + dy, c[2] + dz], k = n.join();
        if (!seen.has(k) && free(...n)) seen.add(k), q.push(n);
      }
    }
    return false;
  };
  // the front wall: x 8.4..9.0 (L 5, T 0.6; its voxels 8.5..9.1), beside the door (z 7.1..9.9), at z 10.6
  // (the box 1.4 m wide round the blast: since a blast's blocks fly as bits at coarse voxels, FEAT-242 (9), none land back
  // in the breach, the masonry over it comes down and the breach's ragged hole lies a little to the side of where it hit)
  const front = () => through([8.3, 0.9, 9.9], [9.3, 1.7, 11.3], 0);
  assert.equal(front(), false);
  explode(sim, [9.25, 0.9, 10.6], 8e5, { name: 'grenade' });
  run(sim, 3);
  assert.ok(front(), 'one grenade: a way through the front wall');
  // the side wall, 1.2 m: z 11.5..12.7 (W 3; its voxels 11.5..12.7); a grenade against its inner face, then another
  // (2.4 m wide: the masonry over the breach lands in its middle, so the ways through are round it)
  const side = () => through([12.8, 0.9, 11.3], [15.2, 1.7, 12.9], 2);
  assert.equal(side(), false);
  explode(sim, [14, 0.8, 11.3], 8e5, { name: 'grenade' });
  run(sim, 3);
  const afterOne = side();
  explode(sim, [14, 0.8, 11.3], 8e5, { name: 'grenade' });
  run(sim, 3);
  assert.ok(side(), `the side wall: through after two grenades (after one: ${afterOne})`);
  // a column (the first row inside: x 14 - 5 + 2.2 = 11.2, z 8.5 - 1.4 = 7.1)
  const col = [11.2, 7.1];
  // its own stone still in place up there, not rubble landed there (F_BROKEN: the roof slab it carried
  // comes down too, and its pieces, falling together, land on each other in a stack up to what is left)
  const topLayers = () => {
    let n = 0;
    for (let y = 3.6; y < 4.4; y += 0.2)
      for (let x = col[0] - 0.3; x < col[0] + 0.3; x += 0.2)
        for (let z = col[1] - 0.3; z < col[1] + 0.3; z += 0.2) {
          const i = w.voxelAt(x, y, z);
          if (w.mat[i] === MAT.ashlar && !(w.flags[i] & F_BROKEN)) n++;
        }
    return n;
  };
  const before = topLayers();
  assert.ok(before > 0);
  explode(sim, [col[0] + 0.4, 0.9, col[1]], 8e5, { name: 'grenade' });
  run(sim, 6);
  assert.ok(topLayers() < before * 0.5, `the column came down: its top ${before} → ${topLayers()} voxels`);
});
