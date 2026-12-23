import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { addAgent, moveAgent, blockGrid, clearLine } from '../src/world/life/crowd.js';

// the city's people on foot who are not residents (src/world/life/crowd.js): round the buildings, not through them
const sim = { world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 11, day: 100, year: 2026, clock: 'fixed' }, ai: null };
const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 0, cars: 0, seed: 7, buses: false });
const O = city.S.O;
const inside = (x, z) => city.layout.buildings.some((b) => {
  const f = b.footprint;
  const xs = f.map((q) => q[0] + O[0]), zs = f.map((q) => q[1] + O[2]);
  return x > Math.min(...xs) + 0.05 && x < Math.max(...xs) - 0.05 && z > Math.min(...zs) + 0.05 && z < Math.max(...zs) - 0.05;
});

test('an agent on foot goes round a building in his way, along the pavements, and gets there', () => {
  assert.ok(!blockGrid(city).none);
  // a building's two sides: from the pavement in front of it to the one behind it (the building between)
  let tried = 0;
  for (const b of city.layout.buildings.slice(0, 40)) {
    const f = b.footprint;
    const x0 = Math.min(...f.map((q) => q[0])) + O[0], x1 = Math.max(...f.map((q) => q[0])) + O[0];
    const z0 = Math.min(...f.map((q) => q[1])) + O[2], z1 = Math.max(...f.map((q) => q[1])) + O[2];
    const cx = (x0 + x1) / 2;
    const from = [cx, city.S.y, z0 - 3], to = [cx, z1 + 3];
    if (inside(from[0], from[2]) || inside(to[0], to[1]) || clearLine(city, [from[0], from[2]], to)) continue;
    tried++;
    const a = addAgent(city, { p: from, speed: 1.5 });
    a.goal = to.slice();
    let there = false, through = 0, walked = 0;
    for (let k = 0; k < 20000 && !there; k++) {
      const p0 = a.p.slice();
      there = moveAgent(a, 0.1);
      walked += Math.hypot(a.p[0] - p0[0], a.p[2] - p0[2]);
      if (inside(a.p[0], a.p[2])) through++;
    }
    assert.ok(there, `${b.id}: got there (${a.p[0].toFixed(1)}, ${a.p[2].toFixed(1)})`);
    assert.equal(through, 0, `${b.id}: never through the building`);
    assert.ok(walked > z1 - z0 + 6, `${b.id}: the way round (${walked.toFixed(0)} m)`);
    if (tried >= 6) break;
  }
  assert.ok(tried >= 3, `${tried} buildings walked round`);
  assert.ok(city.stats.detours >= tried);
});

test('nothing in the way: straight there', () => {
  const S = city.S;
  const E = S.edges[0], A = S.nodes[E.a];
  const p = [A.x + E.ux * 10, S.y, A.z + E.uz * 10], g = [A.x + E.ux * 30, A.z + E.uz * 30];
  const a = addAgent(city, { p, speed: 1.4 });
  a.goal = g;
  let n = 0;
  while (!moveAgent(a, 0.1) && n++ < 1000);
  assert.ok(n < 160, 'straight: 20 m at 1.4 m/s');
});
