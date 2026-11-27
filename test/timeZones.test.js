import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { timeRateAt, zonePhysics } from '../src/sim/timeZones.js';
import { shoot } from '../src/sim/wounds.js';
import { PhysicsWorld, Box } from '../src/physics/index.js';
import { SCENARIOS } from '../src/scenarios.js';

const zone = (rate, c = [0, 0, 0], width = 8, edge = 1) => ({ params: { shape: 'sphere', width, height: width, depth: width, edge, rate }, c, across: [1, 0, 0] });

test('the rate at a point: 1 outside, the zone\'s inside, smooth across its edge', () => {
  const w = { timeZones: [zone(0.25)] };
  assert.equal(timeRateAt(w, [10, 0, 0]), 1);
  assert.equal(timeRateAt(w, [0, 0, 0]), 0.25);
  let last = 1;
  for (let x = 5; x >= 2; x -= 0.05) {
    const r = timeRateAt(w, [x, 0, 0]);
    assert.ok(Math.abs(r - last) < 0.06, `no jump at ${x.toFixed(2)} (${last} → ${r})`);
    last = r;
  }
  w.timeZones[0].fade = 0;
  assert.equal(timeRateAt(w, [0, 0, 0]), 1, 'faded out: none');
});

test('a body crossing the edge of a slow zone slows smoothly, no jump in its speed; in stasis it stands', () => {
  const w = { timeZones: [zone(0.25, [6, 0, 0], 6, 1.5)] };
  const pw = new PhysicsWorld({ gravity: [0, 0, 0], substeps: 1, fixedDt: 1 / 60, timing: false });
  const b = pw.createBody({ shape: new Box(0.1, 0.1, 0.1), position: [0, 0, 0], density: 500 });
  b.linearDamping = 0;
  b.vel[0] = 2;
  zonePhysics(pw, w);
  const xs = [];
  for (let i = 0; i < 240; i++) {
    pw.step(1 / 60);
    xs.push(b.pos[0]);
  }
  const sp = xs.slice(1).map((x, i) => (x - xs[i]) * 60);
  let jump = 0;
  for (let i = 1; i < sp.length; i++) jump = Math.max(jump, Math.abs(sp[i] - sp[i - 1]));
  assert.ok(jump < 0.12, `its speed changes smoothly (largest change a step ${jump.toFixed(3)} m/s)`);
  assert.ok(Math.min(...sp) < 0.6 && Math.min(...sp) > 0.4, `a quarter of its speed inside (${Math.min(...sp).toFixed(2)})`);
  // stasis: held where it is
  w.timeZones[0].params.rate = 0;
  const x0 = b.pos[0];
  for (let i = 0; i < 30; i++) pw.step(1 / 60);
  assert.ok(Math.abs(b.pos[0] - x0) < 1e-3, 'held in stasis');
});

const scene = (objects, size = [14, 8, 10]) => ({
  world: { size, h: 0.2, ground: 'concrete' },
  weather: { ambient: 15, humidity: 0.5, windSpeed: 0, rain: 0 },
  objects,
});

test('a round into a slow zone crawls through it, seen; in stasis it hangs; out of it, a shot again', () => {
  const sim = createSimulation(scene([{ type: 'timeZone', params: { shape: 'sphere', width: 6, rate: 0.025, edge: 0.5 }, x: 7, z: 5, y: -1.7 }]));
  const w = sim.world;
  const r = shoot(sim, [1, 1.3, 5], [1, 0, 0], { range: 12 });
  assert.ok(r?.crawl, 'its way ends at the zone');
  const g = w.projectiles.find((q) => q.type === 'round');
  assert.ok(g && g.p[0] > 3.8 && g.p[0] < 4.8, `at the edge (${g?.p})`);
  const x0 = g.p[0];
  for (let i = 0; i < 4; i++) sim.step(0.05);
  const moved = g.p[0] - x0;
  assert.ok(moved > 0.5 && moved < 8, `crawling (${moved.toFixed(2)} m in 0.5 s, not 450)`);
  w.timeZones[0].params.rate = 0;
  w.zoneAir = null;
  const x1 = g.p[0];
  for (let i = 0; i < 10; i++) sim.step(0.05);
  assert.equal(g.p[0], x1, 'hung in stasis');
  // the zone gone: on at full speed (the rest of its way at once)
  const tr = w.tracers.length;
  w.timeZones = undefined;
  sim.step(0.05);
  assert.ok(!w.projectiles.includes(g), 'gone on');
  assert.ok(w.tracers.length > tr, 'its way out as a shot');
});

test('a grenade in stasis does not go off; its fuse is held', () => {
  const sim = createSimulation(scene([{ type: 'timeZone', params: { shape: 'sphere', width: 6, rate: 0, edge: 0.5 }, x: 7, z: 5, y: -1 }]));
  sim.throwGrenade([7, 2, 5], [0, 0, 0], 8e5, 0.5);
  for (let i = 0; i < 40; i++) sim.step(0.05);
  const g = sim.world.projectiles[0];
  assert.ok(g, 'still there');
  assert.equal(g.fuse, 0.5);
  assert.equal(g.p[1], 2, 'hanging');
});

test('a fire burns slower in a slow zone, not at all in stasis', () => {
  const pile = { type: 'woodPile', params: { arrangement: 'stack', logs: 8, logLength: 0.8, logRadius: 0.08, stones: false, kindling: true }, x: 7, z: 5, ignite: true };
  const burnt = (rate) => {
    const sim = createSimulation(scene([pile, ...(rate == null ? [] : [{ type: 'timeZone', params: { shape: 'sphere', width: 5, rate, edge: 0.5 }, x: 7, z: 5, y: -1.5 }])]));
    // (the heat its burning released: MJ)
    let E = 0;
    for (let t = 0; t < 30; t += 0.2) {
      sim.step(0.2);
      E += (sim.stats.hrr * 0.2) / 1e6;
    }
    return E;
  };
  const plain = burnt(null), slow = burnt(0.25), still = burnt(0);
  assert.ok(plain > 0.1, `it burns (${plain.toFixed(2)} MJ)`);
  assert.ok(slow < plain * 0.6, `slower (${slow.toFixed(2)} of ${plain.toFixed(2)} MJ)`);
  assert.ok(still < plain * 0.02, `frozen (${still.toFixed(3)} MJ)`);
});

test('a guard in a slow zone runs at its rate; held in stasis', () => {
  const sim = createSimulation(scene([{ type: 'timeZone', params: { shape: 'sphere', width: 6, rate: 0, edge: 0.5 }, x: 7, z: 5, y: -1 }, { type: 'enemy', params: { count: 1, spread: 0, patrol: 'route', patrolWidth: 4, patrolDepth: 1 }, x: 7, z: 5 }]));
  const e = sim.world.enemies[0];
  sim.step(0.05);
  assert.equal(e.timeRate, 0);
  const p0 = e.p.slice();
  for (let i = 0; i < 40; i++) sim.step(0.05);
  assert.deepEqual(e.p, p0, 'held where he was');
  sim.world.timeZones[0].params.rate = 0.25;
  sim.step(0.05);
  assert.ok(Math.abs(e.timeRate - 0.25) < 1e-6);
});

test('the timeLab scene: each bubble round its props; the stasis comes on, the jet’s drops hang; the guard walks through the slow one', () => {
  assert.ok(SCENARIOS.timeLab);
  const sim = createSimulation(SCENARIOS.timeLab);
  const w = sim.world;
  assert.equal(w.timeZones.length, 4, 'a stasis, a slow bubble with its deep core, a fast one');
  // each prop in its bubble (the fires low and at their flames' top; the maple's crown; the rifle's line; the guard's route at his hips)
  const at = (p) => timeRateAt({ timeZones: w.timeZones.map((Z) => ({ ...Z, fade: 1 })) }, p);
  for (const y of [0.4, 1.4]) {
    assert.equal(at([8, y, 8.5]), 0, `the stasis fire at ${y} m`);
    assert.ok(Math.abs(at([18, y, 10]) - 0.25) < 0.01, `the slow fire at ${y} m (${at([18, y, 10])})`);
    assert.ok(Math.abs(at([28.5, y, 7]) - 2) < 0.01, `the fast fire at ${y} m (${at([28.5, y, 7])})`);
  }
  for (const p of [[30, 2.6, 9], [30, 4, 9], [31.4, 3.4, 9], [28.6, 3.4, 9]]) assert.ok(at(p) > 1.9, `the maple's crown at ${p} (${at(p)})`);
  const muzzle = [w.gunRests[0].p[0], w.gunRests[0].p[1], w.gunRests[0].p[2]], aim = w.gunRests[0].aims[0];
  let slowest = 1, inSlow = 0;
  for (let k = 0; k <= 50; k++) {
    const r = at(muzzle.map((v, a) => v + (aim[a] - v) * (k / 50)));
    slowest = Math.min(slowest, r);
    if (r < 0.6) inSlow++;
  }
  assert.ok(slowest < 0.01 && inSlow > 20, `the rifle's line through the slow bubble and its core (slowest ${slowest}, ${inSlow} of 51 points slow)`);
  const route = w.enemies[0].area.corners;
  const mid = [(route[0][0] + route[1][0]) / 2, route[0][1] + 1, (route[0][2] + route[1][2]) / 2];
  assert.ok(Math.abs(at(mid) - 0.25) < 0.01, `the guard's route through the slow bubble's middle (${at(mid)})`);
  assert.ok(Math.max(at([route[0][0], route[0][1] + 1, route[0][2]]), at([route[1][0], route[1][1] + 1, route[1][2]])) > 0.6, 'and out to its edge');
  assert.equal(w.enemies[0].hearing, 0, 'deaf to the rifle (else he goes to see, and off his round)');
  // the stasis off till 6 s: the fire burns; then on, the jet's drops hung where they enter
  assert.equal(timeRateAt(w, [8, 0.6, 8.5]), 1, 'the stasis not on yet');
  for (let i = 0; i < 70; i++) sim.step(0.1);
  assert.equal(timeRateAt(w, [8, 0.6, 8.5]), 0, 'the stasis on');
  const hung = w.waterDrops.filter((d) => timeRateAt(w, d.p) < 0.05);
  assert.ok(hung.length > 3, `the fountain's drops hang in the stasis (${hung.length})`);
  // the guard on his round in the slow bubble, not gone off to look
  assert.ok(w.enemies[0].timeRate < 0.6, `the guard slowed (${w.enemies[0].timeRate})`);
  assert.ok(Math.abs(w.enemies[0].p[2] - 8.6) < 0.6, `on his route (${w.enemies[0].p})`);
});
