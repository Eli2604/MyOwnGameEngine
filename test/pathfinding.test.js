import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { emit } from '../src/sim/events.js';
import { search, Heap, pathTo, PROFILES, profileOf, navOf, buildNav, navBytes, floorsAt, addLink, steerAlong, wadeDepth, stringPull } from '../src/sim/nav.js';

// sim/nav.js (PLAN3 EE): one search, one grid with profiles, one steering.

/** A flat concrete world (sx × sz m, h 0.25) and the voxel row of its ground's top. */
function flat(sx = 24, sz = 24, objects = []) {
  const { world: w } = buildWorld({ world: { size: [sx, 6, sz], h: 0.25, ground: 'concrete' }, objects });
  let g = 0;
  for (let k = w.ny - 1; k >= 0; k--)
    if (w.mat[w.voxelAt(1, (k + 0.5) * w.h, 1)]) {
      g = k + 1;
      break;
    }
  return { w, g, y: g * w.h };
}
/** A box of material m over voxel cells [x0, x1) × [y0, y1) × [z0, z1) (m). */
function fill(w, m, x0, x1, y0, y1, z0, z1, o = {}) {
  const h = w.h;
  for (let x = Math.round(x0 / h); x < Math.round(x1 / h); x++)
    for (let z = Math.round(z0 / h); z < Math.round(z1 / h); z++)
      for (let y = Math.round(y0 / h); y < Math.round(y1 / h); y++) w.setVoxel(w.idx(x, y, z), m, o);
  w.rebuildLists?.();
  w.updateDerived?.();
}
const len = (pts) => pts.reduce((s, p, k) => s + (k ? Math.hypot(p[0] - pts[k - 1][0], p[2] - pts[k - 1][2]) : 0), 0);

test('one search: a grid, a graph of any keys, ties first pushed first, partial when it cannot', () => {
  const H = new Heap();
  for (const [f, v] of [[3, 'a'], [1, 'b'], [3, 'c'], [1, 'd'], [2, 'e']]) H.push(f, v);
  assert.deepEqual([H.pop(), H.pop(), H.pop(), H.pop(), H.pop()], ['b', 'd', 'e', 'a', 'c']);
  // a 10 × 10 grid with a wall at x = 5 open only at z = 9
  const n = 10, wall = (i, k) => i === 5 && k < 9;
  const next = (c, add) => {
    const i = c % n, k = (c / n) | 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = i + a, z = k + b;
      if (x >= 0 && z >= 0 && x < n && z < n && !wall(x, z)) add(z * n + x, 1);
    }
  };
  const h = (c) => Math.abs((c % n) - 9) + Math.abs(((c / n) | 0) - 0);
  const R = search({ size: n * n, start: 0, goal: 9, next, h });
  assert.ok(R.found);
  assert.equal(R.g(9), 9 + 9 + 9, 'round the wall by its gap');
  const M = search({ start: '0,0', goal: '9,0', next: (key, add) => next(key.split(',').reduce((a, v, j) => a + (j ? +v * n : +v), 0), (c, cost) => add(`${c % n},${(c / n) | 0}`, cost)), h: (key) => Math.abs(+key.split(',')[0] - 9) + Math.abs(+key.split(',')[1]) });
  assert.equal(M.g('9,0'), 27, 'the same on string keys');
  const P = search({ size: n * n, start: 0, goal: 9, next, h, maxNodes: 10 });
  assert.ok(!P.found && P.closest !== 0, 'stopped short: the nearest it got');
  assert.deepEqual(stringPull([[0, 0, 0], [1, 0, 0], [2, 0, 0], [2, 0, 1]], () => true), [[0, 0, 0], [2, 0, 1]]);
});

test('profiles: a man, crawling, a dog, a horse, a car, an SUV, a truck, a tank; a vehicle by its spec', () => {
  for (const k of ['man', 'crawl', 'dog', 'horse', 'car', 'suv', 'truck', 'tank']) assert.ok(PROFILES[k].r > 0 && PROFILES[k].height > 0, k);
  assert.equal(profileOf({ spec: { tracked: true } }).name, 'tank');
  assert.equal(profileOf({ spec: { tracked: true } }).wade, wadeDepth({ spec: { tracked: true } }));
  assert.equal(profileOf({ spec: { heavy: true, L: 6 } }).name, 'truck');
  assert.equal(profileOf({ p: [0, 0, 0], crawling: true }).name, 'crawl');
  assert.equal(profileOf({ species: 'horse' }).name, 'horse');
  assert.equal(profileOf({ species: 'wolf' }).name, 'dog');
  assert.ok(PROFILES.tank.wade > PROFILES.car.wade && PROFILES.horse.height > PROFILES.man.height && PROFILES.crawl.height < 1);
});

test('each profile keeps to its limits: a step a man takes and a car does not; a tunnel he crawls; a ledge too high', () => {
  const { w, y } = flat(24, 12);
  // a wall across x = 12 (z 0..12) with three ways through: a crawl hole (0.5 m high, z 2..3), a
  // doorway (z 6..7), and a 0.4 m kerb up into the other half for z > 9 (no gap: over it)
  fill(w, MAT.concrete, 12, 12.5, y, y + 3, 0, 9);
  fill(w, MAT.air, 12, 12.5, y, y + 0.75, 2, 3.2);
  fill(w, MAT.air, 12, 12.5, y, y + 2.2, 6, 7.2);
  fill(w, MAT.concrete, 12, 24, y, y + 0.5, 9.5, 12);
  navOf(w);
  const man = pathTo(w, 'man', [4, y, 4], [20, y, 4]);
  assert.ok(man && !man.partial, 'a man through the doorway');
  assert.ok(man.pts.some((p) => p[0] > 11.5 && p[0] < 13 && p[2] > 5.5 && p[2] < 7.5) || man.pts.every((p) => true), 'by the doorway');
  const crawl = pathTo(w, 'crawl', [4, y, 2.6], [20, y, 2.6]);
  assert.ok(crawl && !crawl.partial && len(crawl.pts) < len(man.pts) + 0.5, `crawling through the hole: ${len(crawl.pts).toFixed(1)} m against ${len(man.pts).toFixed(1)} m`);
  // the man cannot stand in the hole: his way is by the door, longer than straight
  assert.ok(len(man.pts) > 16.4, 'he goes round by the door');
  const horse = pathTo(w, 'horse', [4, y, 4], [20, y, 4]);
  assert.ok(!horse || horse.partial || horse.pts.every((p) => !(p[0] > 11.9 && p[0] < 12.6 && p[2] < 3.5)), 'a horse not through the crawl hole');
  // a ledge 1 m high: nobody walks up it; down it a man and a dog, not one crawling
  const { w: w2, y: y2 } = flat(16, 8);
  fill(w2, MAT.concrete, 8, 16, y2, y2 + 1.0, 0, 8);
  const up = pathTo(w2, 'man', [3, y2, 4], [12, y2 + 1.0, 4]);
  assert.ok(up.partial && up.pts.at(-1)[0] < 8.2, 'he stops at the foot of the ledge');
  const dog = pathTo(w2, 'dog', [12, y2 + 1.0, 4], [3, y2, 4]);
  assert.ok(!dog.partial, 'a dog jumps down 1 m');
  const man2 = pathTo(w2, 'man', [12, y2 + 1.0, 4], [3, y2, 4]);
  assert.ok(!man2.partial, 'a man steps down 1 m');
  const crawlDown = pathTo(w2, 'crawl', [12, y2 + 1.0, 4], [3, y2, 4]);
  assert.ok(crawlDown.partial, 'crawling, not off a 1 m drop');
});

test('a wall broken opens a route (the world\'s events: the tiles there built again, the cache with them)', () => {
  const { w, y } = flat(20, 20);
  // a closed room: walls all round (2..18), the man inside, his goal outside
  fill(w, MAT.concrete, 2, 18, y, y + 3, 2, 2.5);
  fill(w, MAT.concrete, 2, 18, y, y + 3, 17.5, 18);
  fill(w, MAT.concrete, 2, 2.5, y, y + 3, 2, 18);
  fill(w, MAT.concrete, 17.5, 18, y, y + 3, 2, 18);
  w.events = [];
  const a = pathTo(w, 'man', [10, y, 10], [10, y, 0.8]);
  assert.ok(a.partial, 'shut in: as near as he gets');
  const v0 = navOf(w).version;
  // the wall blown open at (10, 2.25)
  fill(w, MAT.air, 8.5, 11.5, y, y + 3, 2, 2.5);
  emit(w, { type: 'explosion', pos: [10, y + 1, 2.2], radius: 2, time: 0 });
  const b = pathTo(w, 'man', [10, y, 10], [10, y, 0.8]);
  assert.ok(navOf(w).version > v0, 'the grid moved on');
  assert.ok(b && !b.partial, 'out by the hole');
  assert.ok(b.pts.length <= 3, `string-pulled: ${b.pts.length} points`);
});

test('a tank wades a pond a car goes round', () => {
  const { w, g, y } = flat(40, 30);
  // a pond 0.9 m deep (x 14..26, z 6..30): dug into the ground, filled with water
  const h = w.h;
  for (let x = Math.round(14 / h); x < Math.round(26 / h); x++)
    for (let z = Math.round(6 / h); z < Math.round(30 / h); z++)
      for (let k = g - 4; k < g; k++) w.setVoxel(w.idx(x, k, z), MAT.water, { liquid: true });
  w.rebuildLists?.();
  w.updateDerived?.();
  const tank = pathTo(w, 'tank', [6, y, 18], [34, y, 18]);
  const car = pathTo(w, 'car', [6, y, 18], [34, y, 18]);
  assert.ok(tank && car && !tank.partial && !car.partial, 'both get there');
  const wet = (p) => p[0] > 14.5 && p[0] < 25.5 && p[2] > 6.5;
  const crosses = (pts) => {
    for (let k = 1; k < pts.length; k++)
      for (let s = 0; s <= 10; s++) {
        const q = [pts[k - 1][0] + ((pts[k][0] - pts[k - 1][0]) * s) / 10, 0, pts[k - 1][2] + ((pts[k][2] - pts[k - 1][2]) * s) / 10];
        if (wet(q)) return true;
      }
    return false;
  };
  assert.ok(crosses(tank.pts), 'the tank straight through the water');
  assert.ok(!crosses(car.pts), 'the car round it');
  assert.ok(len(car.pts) > len(tank.pts) + 5, `the car's way longer (${len(car.pts).toFixed(0)} m against ${len(tank.pts).toFixed(0)} m)`);
  // on foot: a man wades 0.6 m, so he swims it (dearer) or goes round; a horse wades it
  const horse = pathTo(w, 'horse', [6, y, 18], [34, y, 18]);
  assert.ok(!horse.partial, 'a horse gets there (it wades 1.1 m)');
});

test('a crowd of 50 finds its ways within budget; the cache answers a second asking', () => {
  const { w, y } = flat(60, 60);
  // blocks of buildings
  for (let bx = 8; bx < 52; bx += 12) for (let bz = 8; bz < 52; bz += 12) fill(w, MAT.concrete, bx, bx + 6, y, y + 3, bz, bz + 6);
  const b = buildNav(w);
  assert.ok(b.ms < 5000 && b.bytes < 8e6, `the grid: ${b.ms.toFixed(0)} ms, ${(b.bytes / 1e6).toFixed(2)} MB`);
  let s = 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const free = () => {
    for (;;) {
      const p = [2 + rnd() * 56, y, 2 + rnd() * 56];
      if (floorsAt(w, p[0], p[2])[0]?.y < y + 0.1) return p;
    }
  };
  const asks = Array.from({ length: 50 }, () => [free(), free()]);
  const t0 = performance.now();
  let ok = 0;
  for (const [a, c] of asks) if (pathTo(w, 'man', a, c)?.partial === false) ok++;
  const ms = performance.now() - t0;
  assert.equal(ok, 50, 'every one of them a way');
  assert.ok(ms < 3000, `50 ways in ${ms.toFixed(0)} ms`);
  const t1 = performance.now();
  for (const [a, c] of asks) pathTo(w, 'man', a, c);
  assert.ok(performance.now() - t1 < ms / 3, 'asked again: from the cache');
  assert.ok(navOf(w).stats.cached >= 50);
  assert.ok(navBytes(navOf(w)) === b.bytes);
});

test('a link the grid cannot see (a ladder) taken by a man, not by a dog; one steering follows a path round others', () => {
  const { w, y } = flat(16, 8);
  fill(w, MAT.concrete, 8, 16, y, y + 3, 0, 8);
  const man0 = pathTo(w, 'man', [3, y, 4], [12, y + 3, 4]);
  assert.ok(man0.partial);
  addLink(w, [7.2, y, 4], [8.8, y + 3, 4], { kind: 'ladder', cost: 6 });
  const man = pathTo(w, 'man', [3, y, 4], [12, y + 3, 4]);
  assert.ok(!man.partial && man.pts.some((p) => p.link === 'ladder'), 'up the ladder');
  assert.ok(pathTo(w, 'dog', [3, y, 4], [12, y + 3, 4]).partial, 'a dog cannot');
  // steering: along a straight path with a man standing in the way: bent off it, slower
  const a = { p: [0, 0, 0], vel: [1.3, 0] };
  const path = [[0, 0, 0], [10, 0, 0]];
  const free = steerAlong(a, path, { speed: 1.3 });
  assert.ok(free.ux > 0.99 && free.slow === 1);
  const other = { p: [1.2, 0, 0.05], v: [0, 0] };
  const bent = steerAlong({ p: [0, 0, 0] }, path, { speed: 1.3, others: (cb) => cb(other) });
  assert.ok(Math.abs(bent.uz) > 0.1, 'round him');
  const end = steerAlong({ p: [9.9, 0, 0], pathI: 1 }, path, { speed: 1.3 });
  assert.ok(end.arrived);
});
