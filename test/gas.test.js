import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { CANISTERS, throwCanister, gasAt, stepGasExposure } from '../src/sim/gas.js';
import { toggleDoor } from '../src/sim/doors.js';
import { SquadAI } from '../src/ai/squad.js';

/** A field 12 × 4 × 12 m; `room`: a closed concrete room (x 3..7, z 3..7) with a door in its +x wall. */
function field({ wind = 0, room = false, doorOpen = false } = {}) {
  const w = new World({ size: [12, 4, 12], h: 0.2, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.soil, { anchored: true });
  if (room)
    for (let z = 15; z <= 35; z++)
      for (let y = 1; y <= 13; y++)
        for (let x = 15; x <= 35; x++) {
          const shell = x === 15 || x === 35 || z === 15 || z === 35 || y === 13;
          if (!shell) continue;
          const door = x === 35 && z >= 23 && z <= 27 && y <= 10;
          w.setVoxel(w.idx(x, y, z), MAT.concrete, { anchored: true });
          if (door) w.doorTag[w.idx(x, y, z)] = 1;
        }
  w.rebuildLists();
  if (room) {
    const vox = [];
    for (let z = 23; z <= 27; z++) for (let y = 1; y <= 10; y++) vox.push(w.idx(35, y, z));
    w.doors.push({ name: 'door', voxels: vox, glass: [], owner: -1, open: false, center: [7.1, 1, 5], n: vox.length });
  }
  const sim = new Simulation(w, { ...defaultWeather(), windSpeed: wind, windDir: 0 });
  if (room && doorOpen) toggleDoor(sim, 0, true);
  return sim;
}
const run = (sim, t) => {
  const end = sim.world.time + t;
  while (sim.world.time < end) sim.step(sim.dt);
};
const total = (w) => (w.gas ? w.gas.reduce((s, v) => s + v, 0) : 0);
/** Where the gas is, on average (x). */
const centroidX = (sim) => {
  const w = sim.world;
  let m = 0;
  let mx = 0;
  for (let a = 0; a < w.NA; a++) {
    if (!w.gas[a]) continue;
    m += w.gas[a];
    mx += w.gas[a] * ((a % w.anx) + 0.5) * w.ah;
  }
  return mx / m;
};

test('gas: a canister puts out its agent over its burn; in a closed room it stays (less what breaks down)', () => {
  const sim = field({ room: true });
  const w = sim.world;
  throwCanister(w, 'gas', [5, 0.4, 5], [0, 0, 0]);
  run(sim, CANISTERS.gas.fuse + CANISTERS.gas.burn + 2);
  const made = CANISTERS.gas.rate * CANISTERS.gas.burn;
  const t = total(w);
  assert.ok(t > made * 0.85 && t < made * 1.02, `${(t * 1000).toFixed(1)} g of ${(made * 1000).toFixed(0)} g`);
  assert.ok(gasAt(sim, [9.5, 1.5, 5]) < 0.01, 'none outside the closed room');
  assert.ok(gasAt(sim, [5, 1.5, 5]) > 5, `in the room: ${gasAt(sim, [5, 1.5, 5]).toFixed(1)} mg/m³`);
  // you see it: white smoke with it
  assert.ok(w.smoke[sim.airCellAt(5, 1, 5)] > 0);
});

test('gas: the open door lets it out; the wind carries it off downwind', () => {
  const open = field({ room: true, doorOpen: true });
  throwCanister(open.world, 'gas', [6, 0.4, 5], [0, 0, 0]);
  run(open, 25);
  assert.ok(gasAt(open, [8, 1.0, 5]) > 0.5, `outside the open door: ${gasAt(open, [8, 1.0, 5]).toFixed(2)} mg/m³`);
  const still = field();
  const windy = field({ wind: 4 });
  for (const s of [still, windy]) throwCanister(s.world, 'gas', [4, 0.4, 6], [0, 0, 0]);
  run(still, 12);
  run(windy, 12);
  assert.ok(centroidX(windy) > centroidX(still) + 1.5, `downwind: ${centroidX(windy).toFixed(1)} m vs ${centroidX(still).toFixed(1)} m in still air`);
});

test('gas: a man in the cloud coughs, aims worse, is put out of it; one with his mask on is not', () => {
  const sim = field({ room: true });
  const w = sim.world;
  throwCanister(w, 'gas', [5, 0.4, 5], [0, 0, 0]);
  run(sim, 12);
  // (two men standing in it: their breathing, step by step as the simulation does it)
  const bare = { p: [5, 0.2, 4.5], yaw: 0, health: 100, kit: {} };
  // (masked before it was thrown, as a team does; and one who only has his mask with him)
  const masked = { p: [5, 0.2, 5.5], yaw: 0, health: 100, kit: { mask: true }, maskOn: true };
  const carrying = { p: [5.5, 0.2, 5], yaw: 0, health: 100, kit: { mask: true } };
  w.enemies.push(bare, masked, carrying);
  for (let t = 0; t < 20; t += 0.1) {
    w.time += 0.1;
    stepGasExposure(sim, 0.1);
  }
  assert.ok(bare.gasK > 1.5 && bare.gasDose > 8, `unmasked: dose ${bare.gasDose.toFixed(1)}, ×${bare.gasK.toFixed(2)}`);
  assert.ok(bare.stunnedUntil > w.time, 'out of the fight');
  assert.ok(w.events.some((e) => e.type === 'cough'), 'coughing');
  assert.equal(carrying.maskOn, true, 'he pulled his mask on');
  assert.ok(carrying.gasDose < bare.gasDose * 0.5, 'and breathed less of it');
  assert.ok((masked.gasK ?? 1) < 1.2, `masked: ×${(masked.gasK ?? 1).toFixed(2)}`);
});

test('gas: a squad man\'s throw of tear gas or smoke goes out as a canister', () => {
  const sent = [];
  const sq = { time: 10, host: { canister: (m, kind, from, vel) => sent.push({ kind, from, vel }), grenade: () => sent.push({ kind: 'frag' }) } };
  for (const kind of ['gas', 'smoke', undefined]) {
    const m = { p: [0, 0, 0], yaw: 0, throwAt: 9, throwTarget: [10, 0, 0], throwKind: kind };
    SquadAI.prototype.release.call(sq, m, null);
  }
  assert.deepEqual(sent.map((s) => s.kind), ['gas', 'smoke', 'frag']);
  assert.ok(sent[0].vel[0] > 0 && sent[0].vel[1] > 0, 'thrown towards the target, up');
});

test('gas: an elite man runs to a canister that lands by him, picks it up and throws it back at its thrower; a regular does not', async () => {
  const { stepThrowBack, returnCanister, THROW_BACK, nearCanister } = await import('../src/sim/gas.js');
  const thrower = { p: [20, 0, 2], side: 'red', name: 'red' };
  const elite = { p: [2, 0, 2], side: 'blue', skill: 'elite', name: 'elite', health: 100 };
  const regular = { p: [3.5, 0, 1], side: 'blue', skill: 'regular', name: 'regular', health: 100 };
  const w = { time: 0, events: [], noises: [], enemies: [thrower, elite, regular], projectiles: [] };
  const sim = { world: w, ai: null };
  throwCanister(w, 'gas', [20, 1.5, 2], [-8, 2, 0], thrower);
  const g = w.projectiles[0];
  // (where it came down: by them)
  Object.assign(g, { p: [3, 0.2, 2.5], v: [0, 0, 0], resting: true, fuse: 0, burning: true, burnLeft: 25 });
  let back = null;
  for (let t = 0; t < 4 && !back; t += 0.05) {
    w.time += 0.05;
    stepThrowBack(sim, 0.05);
    back = w.events.find((e) => e.type === 'canisterReturned');
  }
  assert.ok(w.events.some((e) => e.type === 'throwBack' && e.name === 'elite'), 'the elite man goes for it');
  assert.ok(back && back.name === 'elite', 'and throws it back');
  assert.ok(!regular.throwBack, 'the regular does not');
  assert.ok(!g.resting && g.v[0] > 5 && g.v[1] > 3, 'lobbed back towards the thrower');
  // where the lob comes down (no drag): at the thrower, 17 m off
  const t = (g.v[1] + Math.sqrt(g.v[1] ** 2 + 2 * 9.81 * (g.p[1] - 0.2))) / 9.81;
  const land = g.p[0] + g.v[0] * t;
  assert.ok(Math.abs(land - thrower.p[0]) < 1.5, `it comes down by him (x ${land.toFixed(1)})`);
  assert.ok(elite.health < 100, 'a burning one burns his hand a little');
  assert.equal(g.by, elite, 'his now');
  assert.ok(g.burnLeft > 0, 'still burning: its gas goes out where it lands next');
  // you: E by one throws it the way you look (Shift: kicked, low and short)
  Object.assign(g, { p: [5, 0.2, 5], v: [0, 0, 0], resting: true });
  assert.equal(nearCanister(w, [5.5, 0, 5]), g);
  returnCanister(w, g, null, [5, 0, 9], 'kick', [5, 0, 4.5]);
  assert.ok(g.v[2] === THROW_BACK.kick && g.v[1] < 3 && g.p[1] < 0.5, 'kicked: low along the ground');
});
