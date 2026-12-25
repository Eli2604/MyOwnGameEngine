import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { addCar } from '../src/world/transport/routes/traffic.js';
import { addAgent, moveAgent, avoidCrowd, AVOID } from '../src/world/life/crowd.js';

/**
 * The city's people on foot round each other and round the cars standing still (PLAN3 AJ,
 * src/world/life/crowd.js: steering in moveAgent, the overlaps undone in avoidCrowd).
 */
const sim = { world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 11, day: 100, year: 2026, clock: 'fixed' }, ai: null };
const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 0, cars: 0, seed: 7, buses: false });
const S = city.S;
/** A long straight road: its first point, its direction and its normal. */
const E = [...S.edges].sort((a, b) => b.len - a.len)[0] ?? S.edges[0];
const A = S.nodes[E.a];
const along = (s, off = 0) => [A.x + E.ux * s - E.uz * off, A.z + E.uz * s + E.ux * off];

/** Everyone a step (dt s of the clock), as the city's step: each moves, then the overlaps undone. */
function step(agents, dt = 0.1) {
  city.t += dt;
  let there = 0;
  for (const a of agents) if (a.goal ? moveAgent(a, dt) : true) there++;
  avoidCrowd(city);
  return there;
}
function closest(agents) {
  let m = Infinity;
  for (let i = 0; i < agents.length; i++)
    for (let j = i + 1; j < agents.length; j++) m = Math.min(m, Math.hypot(agents[i].p[0] - agents[j].p[0], agents[i].p[2] - agents[j].p[2]));
  return m;
}
/** In the car itself (its length and width, his radius round it)? */
function inCar(c, a, m = AVOID.r * 0.8) {
  const dx = a.p[0] - c.x, dz = a.p[2] - c.z;
  const u = dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw), v = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw);
  return Math.abs(u) < c.len / 2 + m && Math.abs(v) < c.w / 2 + m;
}
const clear = () => {
  for (const a of city.agents ?? []) a.gone = true;
  city.agents = [];
  for (const c of city.cars) c.gone = true;
  city.cars = [];
};

test('a parked car across their way: they go round it, not through it, and get there', () => {
  clear();
  assert.ok(E.len > 40, `a long road: ${E.len}`);
  const c = addCar(city, null, { kind: 'car' });
  const m = along(E.len / 2);
  Object.assign(c, { x: m[0], z: m[1], yaw: Math.atan2(-E.uz, E.ux) });
  const men = [-0.6, 0, 0.5].map((off, k) => {
    const p = along(E.len / 2 - 12 - k, off);
    const a = addAgent(city, { p: [p[0], S.y, p[1]], speed: 1.4, name: `walker ${k}` });
    a.goal = along(E.len / 2 + 12, off * 0.5);
    return a;
  });
  let through = 0, done = false, minD = Infinity;
  for (let k = 0; k < 600 && !done; k++) {
    done = step(men) === men.length;
    for (const a of men) if (inCar(c, a)) through++;
    minD = Math.min(minD, closest(men));
  }
  assert.ok(done, `they got there: ${men.map((a) => a.p.map((v) => v.toFixed(1)))}`);
  assert.equal(through, 0, 'never through the car');
  assert.ok(minD > 2 * AVOID.r - 0.08, `nor through each other: ${minD.toFixed(2)} m`);
});

test('two groups meeting head on pass each other without overlapping, and get there', () => {
  clear();
  const s0 = E.len / 2 - 10, s1 = E.len / 2 + 10;
  const men = [];
  for (let k = 0; k < 8; k++) {
    const off = ((k % 4) - 1.5) * 0.7;
    const east = k < 4;
    const p = along(east ? s0 - Math.floor(k / 4) : s1, off);
    const a = addAgent(city, { p: [p[0], S.y, p[1]], speed: 1.3 + (k % 3) * 0.1, name: `m${k}` });
    a.goal = along(east ? s1 : s0, off);
    men.push(a);
  }
  let minD = Infinity, done = false, k = 0;
  for (; k < 900 && !done; k++) {
    done = step(men) === men.length;
    minD = Math.min(minD, closest(men));
  }
  assert.ok(done, `all there after ${k} steps`);
  assert.ok(minD > 2 * AVOID.r - 0.08, `never overlapping: closest ${minD.toFixed(2)} m`);
  assert.ok(k * 0.1 < 20 / 1.3 * 2, `not held up for long: ${(k * 0.1).toFixed(0)} s for 20 m`);
});

test('many to one goal: they crowd round it and stop there (none walking on the spot); the cost of a step', () => {
  clear();
  const g = along(E.len / 2);
  const men = [];
  for (let k = 0; k < 20; k++) {
    const p = along(E.len / 2 - 8 + (k % 5) * 0.9, Math.floor(k / 5) * 0.9 - 1.4);
    const a = addAgent(city, { p: [p[0], S.y, p[1]], speed: 1.4, name: `c${k}` });
    a.goal = g.slice();
    men.push(a);
  }
  let done = false, k = 0, ms = 0;
  for (; k < 400 && !done; k++) {
    const t0 = performance.now();
    done = step(men) === men.length;
    ms += performance.now() - t0;
  }
  assert.ok(done, `all settled: ${men.filter((a) => a.goal).length} still going`);
  assert.ok(closest(men) > 2 * AVOID.r - 0.08, `apart: ${closest(men).toFixed(2)}`);
  assert.ok(men.every((a) => a.anim !== 'walk'), 'standing, not walking on the spot');
  assert.ok(ms / k < 2, `a step of 20 agents: ${(ms / k).toFixed(3)} ms`);
});
