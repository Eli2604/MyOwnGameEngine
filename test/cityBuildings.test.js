import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLayout, ROADS } from '../src/world/gen/city/layout.js';
import { floorPlan, WT } from '../src/world/gen/city/plan.js';
import { cityPlace, interiorPlaces, interiorsNear, INTERIOR_MAX_CELLS } from '../src/world/gen/city/cityPlace.js';
import { MODELS } from '../src/models/index.js';
import { buildWorld, createSimulation } from '../src/sim/createSimulation.js';
import { liftPlaces } from '../src/models/composite.js';
import { EnemyAI } from '../src/ai/enemies.js';
import { MAT } from '../src/sim/materials.js';
import { cityBuildingFileFor } from '../src/world/gen/city/cityBuildingDesign.js';
import { loadCityFiles } from '../src/world/gen/city/cityFiles.js';

// (a building is built from its set's file, FEAT-205: the sets these tests make up are made in memory first, the
// generator's way, tools/authoring/makeCity.mjs; the Port city's are the library's)
const DEF = Object.fromEntries(Object.entries(MODELS.cityBuilding.params).map(([k, v]) => [k, v.value]));
const fileFor = (p) => cityBuildingFileFor({ ...DEF, detail: 'full', seed: 3, mixed: false, ...p });

const SIZE = [400, 400];

test('the layout: the same for a seed, quick, the highway coming in at the west edge on an avenue', () => {
  const t = performance.now();
  const L = cityLayout({ seed: 1, size: SIZE });
  assert.ok(performance.now() - t < 1000, 'quick');
  assert.deepEqual(cityLayout({ seed: 1, size: SIZE }), L);
  assert.notDeepEqual(cityLayout({ seed: 2, size: SIZE }).buildings.map((b) => b.rect), L.buildings.map((b) => b.rect));
  const e = L.roads.edges[L.entry.road];
  assert.equal(e.kind, 'avenue');
  assert.deepEqual(L.entry.p, [0, 200]);
  assert.ok([e.a, e.b].some((n) => L.roads.nodes[n].p[0] === 0 && L.roads.nodes[n].p[1] === 200));
  // the road graph is one: every node reached from the entry
  const adj = new Map(L.roads.nodes.map((n) => [n.id, []]));
  for (const ed of L.roads.edges) {
    adj.get(ed.a).push(ed.b);
    adj.get(ed.b).push(ed.a);
  }
  const seen = new Set([e.a]);
  const q = [e.a];
  while (q.length) for (const n of adj.get(q.shift())) if (!seen.has(n)) (seen.add(n), q.push(n));
  assert.equal(seen.size, L.roads.nodes.length);
  assert.ok(L.roads.edges.some((x) => x.kind === 'street') && L.roads.edges.filter((x) => x.kind === 'avenue').length > 2);
  // what a city has
  const kinds = new Set(L.buildings.map((b) => b.kind));
  for (const k of ['apartments', 'offices', 'house', 'school', 'hospital', 'police', 'fire']) assert.ok(kinds.has(k), k);
  assert.ok(L.parking.length >= 1 && L.parking[0].spaces.length > 10);
  assert.ok(L.blocks.some((b) => b.district === 'centre'));
});

test('the layout: buildings inside their blocks, none overlapping, each reached from a road by its entrance', () => {
  for (const seed of [1, 2, 3]) {
    const L = cityLayout({ seed, size: SIZE });
    assert.ok(L.buildings.length > 60, `seed ${seed}: ${L.buildings.length} buildings`);
    const blocks = new Map(L.blocks.map((b) => [b.id, b]));
    for (const b of L.buildings) {
      const [x0, z0, x1, z1] = b.rect;
      const [bx0, bz0, bx1, bz1] = blocks.get(b.block).rect;
      assert.ok(x0 >= bx0 - 1e-6 && z0 >= bz0 - 1e-6 && x1 <= bx1 + 1e-6 && z1 <= bz1 + 1e-6, `${b.id} in its block`);
      assert.deepEqual(b.footprint, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
      // the entrances: on its front, each its road: the road's line just beyond its pavement
      assert.ok(b.entrances.length >= 1);
      for (const en of b.entrances) {
        assert.equal(en.floor, 0);
        const frontZ = b.facing === 'n' ? z0 : z1;
        assert.ok(Math.abs(en.p[1] - frontZ) < 0.2 && en.p[0] > x0 && en.p[0] < x1, `${b.id}: its entrance on its front`);
        const road = L.roads.edges[en.road];
        const [a, c] = [L.roads.nodes[road.a].p, L.roads.nodes[road.b].p];
        assert.equal(a[1], c[1], 'a road along the front');
        const K = ROADS[road.kind];
        assert.ok(en.p[0] >= Math.min(a[0], c[0]) && en.p[0] <= Math.max(a[0], c[0]), 'the road runs past it');
        const gap = Math.abs(en.p[1] - a[1]) - K.width / 2 - K.pavement;
        assert.ok(gap > -0.1 && gap < 3, `${b.id}: ${gap.toFixed(2)} m from its pavement`);
      }
    }
    for (let i = 0; i < L.buildings.length; i++)
      for (let j = i + 1; j < L.buildings.length; j++) {
        const A = L.buildings[i].rect, B = L.buildings[j].rect;
        const over = Math.min(A[2], B[2]) - Math.max(A[0], B[0]) > 0.01 && Math.min(A[3], B[3]) - Math.max(A[1], B[1]) > 0.01;
        assert.ok(!over, `${L.buildings[i].id} and ${L.buildings[j].id} overlap`);
      }
  }
});

test('the layout: units counted per floor from the floor plans (flats with beds, offices with desks, shops)', () => {
  const L = cityLayout({ seed: 1, size: SIZE });
  let flats = 0, offices = 0, shops = 0;
  for (const b of L.buildings) {
    const P = floorPlan(b);
    assert.equal(b.units.length, P.units.length);
    // every floor of a block has its units (a house's one unit is all its floors)
    if (b.kind !== 'house') for (let f = 0; f < b.floors; f++) assert.ok(b.units.some((u) => u.floor === f), `${b.id} floor ${f}`);
    else assert.equal(b.units.length, 1);
    for (const u of b.units) {
      assert.ok(u.rooms.length >= 1);
      if (u.kind === 'flat' && u.use === 'home') {
        flats++;
        assert.ok(u.beds >= 1, `${u.id}: a bed`);
        for (const k of ['living', 'kitchen', 'bathroom']) assert.ok(u.rooms.some((r) => r.kind === k), `${u.id}: ${k}`);
        if (u.use === 'home') assert.equal(u.beds, u.rooms.filter((r) => r.kind === 'bedroom').length + u.rooms.filter((r) => r.kind === 'living' && r.beds).length);
      }
      if (u.kind === 'office') offices++;
      if (u.kind === 'shop') shops++;
      for (const r of u.rooms) {
        const [x0, z0, x1, z1] = r.rect;
        assert.ok(x0 >= b.rect[0] - 0.01 && x1 <= b.rect[2] + 0.01 && z0 >= b.rect[1] - 0.01 && z1 <= b.rect[3] + 0.01, `${r.id} in ${b.id}`);
      }
    }
    // the apartments: more flats on a wider floor
    if (b.kind === 'apartments' && !b.mixed) assert.ok(b.units.filter((u) => u.floor === 1).length >= Math.max(2, Math.floor(b.width / 12)), `${b.id}: ${b.width} m wide`);
  }
  assert.ok(flats > 200 && offices > 50 && shops > 5, `${flats} flats, ${offices} offices, ${shops} shops`);
  const desks = L.buildings.filter((b) => b.kind === 'offices').flatMap((b) => b.units).reduce((a, u) => a + u.desks, 0);
  assert.ok(desks > 100);
});

/** A building in full detail in a world of its own, and what its people can walk to from its door. */
function walkBuilding(params) {
  const p = { detail: 'full', seed: 3, mixed: false, ...params };
  const sc = { world: { size: [p.width + 4, p.floors * p.floorH + 3, p.depth + 6], h: 0.2, ground: 'concrete' }, objects: [{ type: 'cityBuilding', params: p, x: p.width / 2 + 2, z: p.depth / 2 + 1.5 }] };
  const { world, spawn } = buildWorld(sc);
  const ai = new EnemyAI({ world, airCellAt: () => -1 });
  ai.passDoors = true; // (doors that open are no walls: ai/enemies.js path)
  const st = 0.4;
  const y0 = ai.floorAt(spawn.p[0], spawn.p[2], 1);
  const start = { x: spawn.p[0], y: y0, z: spawn.p[2] };
  const key = (x, z, y) => `${Math.round((x - start.x) / st)},${Math.round((z - start.z) / st)},${Math.round(y / 0.2)}`;
  const seen = new Map([[key(start.x, start.z, start.y), start]]);
  const q = [start];
  // a walk over the floors as ai/enemies.js paths go: 0.4 m steps, up at most 0.45 m, room for his head
  while (q.length) {
    const c = q.pop();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c.x + dx * st, z = c.z + dz * st;
      const y = ai.floorAt(x, z, c.y + 0.5);
      if (y === null || y - c.y > 0.45 || c.y - y > 1.2 || ai.blocked(x, z, y)) continue;
      const k = key(x, z, y);
      if (seen.has(k)) continue;
      const n = { x, y, z };
      seen.set(k, n);
      q.push(n);
    }
  }
  const P = floorPlan(p);
  const [ox, , oz] = world.origins[0];
  const reached = (r, floor) => [...seen.values()].some((c) => c.x - ox > r.rect[0] && c.x - ox < r.rect[2] && c.z - oz > r.rect[1] && c.z - oz < r.rect[3] && Math.abs(c.y - y0 - floor * p.floorH) < 0.6);
  const built = MODELS.cityBuilding.build({ ...MODELS.cityBuilding.params && Object.fromEntries(Object.entries(MODELS.cityBuilding.params).map(([k, v]) => [k, v.value])), ...p }, { h: 0.2 });
  return { world, P, reached, built, ox, oz, p };
}

test('a block of flats in full: every floor and every room reached on foot by its stairs and doors', async () => {
  await fileFor({ kind: 'apartments', width: 24, depth: 14, floors: 4, floorH: 2.8 });
  const { P, reached } = walkBuilding({ kind: 'apartments', width: 24, depth: 14, floors: 4, floorH: 2.8 });
  for (const L of P.levels) {
    for (const r of L.rooms) assert.ok(reached(r, L.floor), `floor ${L.floor}: the ${r.kind} at ${r.rect} reached`);
  }
});

test('a terraced house, an office block, a fire station: every room reached', async () => {
  for (const params of [
    { kind: 'house', width: 8, depth: 10, floors: 3, floorH: 2.8 },
    { kind: 'offices', width: 30, depth: 16, floors: 3, floorH: 3.6, mixed: true },
    { kind: 'fire', width: 24, depth: 16, floors: 2, floorH: 4.0 },
  ]) {
    await fileFor(params);
    const { P, reached } = walkBuilding(params);
    for (const L of P.levels) for (const r of L.rooms) assert.ok(reached(r, L.floor), `${params.kind}: floor ${L.floor} ${r.kind} reached`);
  }
});

test('a building in full: doors between its rooms and onto its stairs, windows in its outer walls, its flats furnished', async () => {
  await fileFor({ kind: 'apartments', width: 24, depth: 14, floors: 3, floorH: 2.8 });
  const { world, P, built, ox, oz, p } = walkBuilding({ kind: 'apartments', width: 24, depth: 14, floors: 3, floorH: 2.8 });
  // a door (sim/doors.js) for every door of the plan with a leaf; the stairs open onto each floor's corridor
  const leaves = P.levels.flatMap((L) => L.doors.filter((d) => d.kind !== 'open'));
  assert.equal(world.doors.length, leaves.length);
  for (const L of P.levels) {
    const stairs = L.rooms.find((r) => r.kind === 'stairs');
    const corr = L.rooms.find((r) => r.kind === 'corridor');
    assert.ok(L.doors.some((d) => d.kind === 'open' && [d.a, d.b].includes(stairs.id) && [d.a, d.b].includes(corr.id)), `floor ${L.floor}: the stairs open onto the corridor`);
    // every room of a flat has a door; every flat a front door off the corridor
    for (const r of L.rooms) assert.ok(L.doors.some((d) => d.a === r.id || d.b === r.id), `${r.kind} ${r.id} has a door`);
    for (const u of P.units.filter((q) => q.floor === L.floor && q.kind === 'flat'))
      assert.ok(L.doors.some((d) => (d.a === corr.id && u.rooms.includes(d.b)) || (d.b === corr.id && u.rooms.includes(d.a))), `${u.id}: its front door`);
  }
  // the inside doors of a flat stand open, its front door is shut
  assert.ok(world.doors.filter((d) => d.startOpen).length > world.doors.length / 2);
  assert.ok(world.doors.some((d) => !d.startOpen));
  // glass in each outer wall, on every floor
  const W = p.width, D = p.depth, h = world.h;
  for (let f = 0; f < p.floors; f++) {
    const y = h + f * p.floorH + 1.5;
    const sides = { front: 0, back: 0, left: 0, right: 0 };
    for (let x = ox - W / 2; x < ox + W / 2; x += h / 2) {
      if (world.mat[world.voxelAt(x, y, oz + D / 2 - WT / 2)] === MAT.glass) sides.front++;
      if (world.mat[world.voxelAt(x, y, oz - D / 2 + WT / 2)] === MAT.glass) sides.back++;
    }
    for (let z = oz - D / 2; z < oz + D / 2; z += h / 2) {
      if (world.mat[world.voxelAt(ox - W / 2 + WT / 2, y, z)] === MAT.glass) sides.left++;
      if (world.mat[world.voxelAt(ox + W / 2 - WT / 2, y, z)] === MAT.glass) sides.right++;
    }
    for (const [s, n] of Object.entries(sides)) assert.ok(n > 0, `floor ${f}: windows at the ${s}`);
  }
  // the furniture: a bed in every bedroom, bookshelves in the living rooms, a kitchen's stove and
  // fridge, a bathroom's toilet; seats for people to sit on
  const items = built.city.items;
  const inRoom = (r, kind) => items.filter((it) => it.room === r.id && it.kind === kind).length;
  for (const L of P.levels)
    for (const r of L.rooms) {
      if (r.kind === 'bedroom') assert.equal(inRoom(r, 'bed'), 1, `a bed in bedroom ${r.id}`);
      if (r.kind === 'living') {
        assert.ok(inRoom(r, 'bookshelf') >= 1, `bookshelves in ${r.id}`);
        assert.ok(inRoom(r, 'sofa') === 1, `a sofa in ${r.id}`);
      }
      if (r.kind === 'kitchen') assert.ok(inRoom(r, 'stove') === 1 && inRoom(r, 'fridge') === 1, `kitchen ${r.id}`);
      if (r.kind === 'bathroom') assert.ok(inRoom(r, 'toilet') === 1 && inRoom(r, 'basin') === 1, `bathroom ${r.id}`);
    }
  assert.ok(world.seats.length >= P.units.filter((u) => u.kind === 'flat').length * 2);
  // what burns: books on the shelves, foam in the sofas and mattresses, wooden frames, fabric (in
  // the voxels, or the furniture's bodies: sim/furniture.js)
  const mats = new Set();
  for (let i = 0; i < world.N; i++) if (world.mat[i]) mats.add(world.mat[i]);
  for (const f of world.furniture ?? []) for (const q of f.def.parts) mats.add(MAT[q.material]);
  // (the sofas, beds, chairs, tables, bookshelves, lamps: bodies, asleep where they stand)
  assert.ok(['sofa', 'bed', 'chair', 'bookshelf', 'bookRow'].every((k) => world.furniture.some((f) => f.kind === k)));
  for (const m of ['books', 'foam', 'fabric', 'wood', 'plaster', 'glass', 'ceramic']) assert.ok(mats.has(MAT[m]), m);
});

test('an office block and a hospital in full: desks as counted, the beds of the wards', async () => {
  for (const params of [
    { kind: 'offices', width: 30, depth: 16, floors: 2, floorH: 3.6 },
    { kind: 'hospital', width: 30, depth: 18, floors: 2, floorH: 3.6 },
  ]) {
    const P = floorPlan({ ...params, seed: 3 });
    await fileFor(params);
    const built = MODELS.cityBuilding.build({ ...params, mixed: false, seed: 3, detail: 'full', color: '', doorTo: '', exitTo: '', floorFrom: 0, floorTo: 0, upTo: '', downTo: '' }, { h: 0.2 });
    const items = built.city.items;
    const desks = P.units.reduce((a, u) => a + u.desks, 0);
    const beds = P.units.reduce((a, u) => a + u.beds, 0);
    assert.equal(items.filter((it) => it.kind === 'desk' && ['office', 'classroom'].includes(it.kindOfRoom)).length, desks);
    assert.equal(items.filter((it) => it.kind === 'bed').length, beds);
    if (params.kind === 'hospital') assert.ok(beds >= 8);
    else assert.ok(desks >= 16);
  }
});

test('the city place: shells in its coarse world, built in time; the insides near the camera, places of their own', async () => {
  let t = performance.now();
  // (the Port city's: its buildings' files are the library's)
  const C = cityPlace({ seed: 7, size: [300, 300], rail: { from: 'e', name: 'Port City Central' } });
  assert.ok(performance.now() - t < 500);
  assert.equal(C.objects.filter((o) => o.type === 'cityBuilding').length, C.layout.buildings.length);
  assert.ok(C.objects.every((o) => o.type !== 'cityBuilding' || o.params.detail === 'shell'));
  assert.ok(C.world.h >= 1 && C.world.size[1] >= Math.max(...C.layout.buildings.map((b) => b.height)));
  const scene = liftPlaces({ zones: { city: { name: 'City', origin: [0, 0, 0], world: C.world, objects: C.objects } }, zone: 'city', startZone: 'city' });
  await loadCityFiles(scene);
  t = performance.now();
  const sim = createSimulation({ ...scene, noFire: true });
  const ms = performance.now() - t;
  assert.ok(ms < 10000, `the city built in ${ms.toFixed(0)} ms`);
  // every building's main door a portal into its inside
  assert.equal(sim.world.portals.length, C.layout.buildings.length);
  for (const pt of sim.world.portals) assert.ok(scene.zones[pt.to]?.within === 'city', pt.to);
  t = performance.now();
  sim.step();
  assert.ok(performance.now() - t < 2000);
  // the insides within 40 m of a camera on the main avenue in the middle: built as their own places
  const near = interiorsNear(scene.zones, 'city', [150, 1.7, 150]);
  assert.ok(near.length >= 3, `${near.length} near`);
  for (const { name } of near.slice(0, 2)) {
    const s = createSimulation({ ...scene, zone: name, noFire: true });
    assert.ok(s.world.N <= INTERIOR_MAX_CELLS * 1.05);
    assert.ok(s.world.portals.some((q) => q.to === 'city'), 'its front door out to the street');
    assert.ok(s.world.doors.length > 3 && s.world.seats.length > 0);
  }
});

test('a tall building inside: bands of floors, their stairs portals up and down', async () => {
  const L = cityLayout({ seed: 1, size: SIZE });
  const tall = { ...L.buildings.find((b) => b.kind === 'offices'), floors: 11, floorH: 3.6, width: 36, depth: 18 };
  const bands = interiorPlaces(tall, 'tower');
  assert.ok(bands.length >= 2);
  const params = bands.map((b) => b.objects[0].params);
  assert.equal(params[0].floorFrom, 0);
  assert.equal(params.at(-1).floorTo, 11);
  for (let k = 1; k < params.length; k++) assert.equal(params[k].floorFrom, params[k - 1].floorTo);
  for (const b of bands) assert.ok(b.world.size.reduce((a, v) => a * v, 1) / b.world.h ** 3 <= INTERIOR_MAX_CELLS * 1.05);
  await fileFor(params[1]);
  const mid = MODELS.cityBuilding.build({ ...params[1], color: '' }, { h: 0.2 });
  assert.deepEqual(mid.portals.map((q) => q.to).sort(), [bands[0].key, bands[2]?.key].filter(Boolean).sort());
  assert.ok(mid.spawn, 'arriving by the stairs');
});

test('the city builder loads in sync (a require: the Port city world was written with it) and takes its call', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(new URL('../src/world/gen/city/', import.meta.url));
  const f = req('./cityPlace.js').cityPlace;
  const C = f({ seed: 7, size: [300, 300], origin: [0, 0, 0], entry: { p: [0, 150] }, h: 1 });
  assert.deepEqual(C.layout.entry.p, [0, 150]);
  assert.equal(C.world.h, 1);
  assert.equal(C.world.ground, undefined, "the ground is the world's");
  // the streets, the car parks, the pavements: all one layer over the ground (no step for a car);
  // the buildings and the trees stand on it
  const st = C.objects.find((o) => o.type === 'cityStreets');
  const built = MODELS.cityStreets.build({ ...st.params, lights: false }, { h: 1 });
  for (const p of built.prims) assert.ok(p.min[1] >= -1e-9 && p.max[1] <= 1 + 1e-9);
  for (const o of C.objects) if (o.type !== 'cityStreets') assert.equal(o.y, 1);
});
