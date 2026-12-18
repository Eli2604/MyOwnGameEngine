import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoxes, areaAt, borderCrossing, openEdge, shiftPoint, carryCar, areaSchedule, areasToDrop, nearSteps, worldBytes, gapTo } from '../src/sim/areas.js';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { groundAt } from '../src/sim/ground.js';
import { hardIn } from '../src/sim/cars.js';
import { QUALITY_LEVELS, QUALITY_PRESETS, LIVE } from '../src/render/quality.js';

// the Port city's three areas side by side (the Port city's file), a building's inside and a place under deck
const zones = {
  harbour: { origin: [0, 2, 0], world: { size: [240, 46, 140] } },
  highway: { origin: [240, 8, 0], world: { size: [400, 16, 80] } },
  city: { origin: [640, 9, -110], world: { size: [300, 29, 300] } },
  'city-b0': { indoor: true, within: 'city', world: { size: [12, 10, 16] } },
  below: { world: { size: [32, 4, 17] } },
};

test('the areas of a world: the zones in the open with an origin, not the insides', () => {
  const A = areaBoxes(zones);
  assert.deepEqual(A.map((a) => a.name), ['harbour', 'highway', 'city']);
  assert.deepEqual(A[1].max, [640, 24, 80]);
  assert.equal(areaAt(A, [250, 0, 40]).name, 'highway');
  assert.equal(areaAt(A, [100, 0, 40], 'harbour'), null);
  assert.equal(gapTo(A[2], [600, 0, 40]), 40);
  assert.equal(gapTo(A[2], [700, 0, 40]), 0);
});

test('a border crossed once a few cm past it, into the area beside; the edge of the world holds', () => {
  const A = areaBoxes(zones);
  assert.equal(borderCrossing(A, 'harbour', [239.9, 3, 40]), null, 'still in the harbour');
  assert.equal(borderCrossing(A, 'harbour', [240.02, 3, 40]), null, 'on the line: not yet');
  const c = borderCrossing(A, 'harbour', [240.1, 3, 40]);
  assert.deepEqual(c, { to: 'highway', d: [240, 6, 0] });
  // (just over, in the highway's frame: not straight back again)
  assert.equal(borderCrossing(A, 'highway', [239.99, 3, 40]), null);
  assert.equal(borderCrossing(A, 'highway', [239.9, 3, 40]).to, 'harbour');
  // past the harbour's west edge: nothing there, no crossing; its north edge (z 140) on the highway's side: none either
  assert.equal(borderCrossing(A, 'harbour', [-0.5, 3, 40]), null);
  assert.equal(openEdge(A, 'harbour', [-0.5, 3, 40]), null);
  assert.equal(openEdge(A, 'harbour', [240.2, 3, 40]), 'highway');
  assert.equal(openEdge(A, 'highway', [300, 3, 90]), null, 'past the highway’s side: the sea, no area');
  // a gap of a few metres between two (the isle's places: the Fantasy world's file) bridged: into the other once nearer to it
  const G = areaBoxes({ island: { origin: [0, 0, 0], world: { size: [68, 22, 62] } }, village: { origin: [70, 1, 48], world: { size: [32, 11, 30] } } });
  assert.equal(openEdge(G, 'island', [68.5, 0, 55]), 'village');
  assert.equal(borderCrossing(G, 'island', [68.9, 0, 55]), null, 'still nearer the island');
  assert.deepEqual(borderCrossing(G, 'island', [69.2, 0, 55]), { to: 'village', d: [70, 1, 48] });
  assert.equal(borderCrossing(G, 'village', [69.2, 0, 55]), null, 'and not straight back');
  assert.equal(borderCrossing(G, 'village', [68.8, 0, 55]).to, 'island');
  assert.equal(openEdge(G, 'island', [68.5, 0, 20]), null, 'beside the village, not by it: the edge holds');
});

test('an area handed over keeps the player where he is in the world, his motion and what he carries', () => {
  const A = areaBoxes(zones);
  const here = A[0];
  const player = { pos: { x: 240.1, y: 2.5, z: 40 }, vel: [1.4, 0, 0.2], yaw: -1.2, held: ['extinguisher'] };
  const before = [player.pos.x + here.origin[0], player.pos.y + here.origin[1], player.pos.z + here.origin[2]];
  const c = borderCrossing(A, 'harbour', before);
  shiftPoint(player.pos, c.d);
  const next = A.find((a) => a.name === c.to);
  assert.deepEqual([player.pos.x + next.origin[0], player.pos.y + next.origin[1], player.pos.z + next.origin[2]].map((v) => +v.toFixed(6)), before.map((v) => +v.toFixed(6)));
  assert.deepEqual(player.vel, [1.4, 0, 0.2], 'his velocity is the same in either frame');
  assert.equal(player.yaw, -1.2);
  assert.deepEqual(player.held, ['extinguisher']);
  assert.deepEqual(shiftPoint([1, 2, 3], [1, 1, 1]), [0, 1, 2]);
});

test('a car driven across: out of the area it leaves (its voxels cleared there), into the next with its motion and people', () => {
  const from = new World({ size: [10, 4, 10], h: 1 });
  const to = new World({ size: [10, 4, 10], h: 1 });
  // (its voxels: owner 3)
  for (const [x, y, z] of [[8, 1, 5], [9, 1, 5]]) from.setVoxel(from.idx(x, y, z), MAT.steel, { owner: 3 });
  from.owner[from.idx(8, 1, 5)] = 3;
  from.owner[from.idx(9, 1, 5)] = 3;
  const driver = { name: 'you' };
  const car = { isCar: true, owner: 3, body: { cells: 2 }, x: 9.9, y: 1, z: 5, x0: 2, z0: 5, vx: 12, vz: 0.5, wz: 0.1, yaw: 0.05, seats: [{ who: driver }], running: true };
  from.cars = [car];
  const cleared = [];
  carryCar(car, from, to, [10, 0.5, 0], (i) => (cleared.push(i), from.clearVoxel(i)));
  assert.deepEqual(from.cars, []);
  assert.deepEqual(to.cars, [car]);
  assert.equal(cleared.length, 2, 'its two voxels gone from where it was');
  assert.ok(Math.abs(car.x + 0.1) < 1e-9 && car.y === 0.5 && car.z === 5, 'the same place in the next frame');
  assert.equal(car.vx, 12);
  assert.equal(car.wz, 0.1);
  assert.equal(car.seats[0].who, driver);
  assert.ok(car.carried && car.body === null && car.owner === -1 && car.world === to);
});

test('past an open edge the ground and what is hard are the next area’s (w.beyond), the edge of the world otherwise', () => {
  const a = new World({ size: [10, 6, 10], h: 1 });
  const b = new World({ size: [10, 6, 10], h: 1 });
  for (let x = 0; x < 10; x++) for (let z = 0; z < 10; z++) {
    a.setVoxel(a.idx(x, 0, z), MAT.concrete);
    for (let y = 0; y < 2; y++) b.setVoxel(b.idx(x, y, z), MAT.concrete); // (one metre higher, its origin 1 m lower: the same level)
  }
  b.setVoxel(b.idx(3, 2, 5), MAT.concrete); // (a block in the way)
  a.rebuildLists();
  b.rebuildLists();
  assert.equal(groundAt(a, 10.5, 5), null, 'no area beyond: nothing');
  assert.equal(hardIn(a, 10.5, 5, 1.2, 2), 'edge');
  a.beyond = (x, z) => (x >= 10 ? { world: b, d: [10, -1, 0] } : null);
  const g = groundAt(a, 10.5, 5);
  assert.equal(g.y, 1, 'the next area’s floor, in this one’s frame');
  assert.equal(hardIn(a, 10.5, 5, 1.2, 2), null, 'open: on into it');
  assert.equal(hardIn(a, 13.5, 5, 1.2, 2.5), 'concrete', 'its block in the way');
  assert.equal(hardIn(a, -0.5, 5, 1.2, 2), 'edge', 'the other side: the edge of the world');
});

test('the rate schedule: the nearest neighbours drawn in full within the tier’s budget, the near ones run, the far parked', () => {
  const A = areaBoxes(zones);
  const T = QUALITY_PRESETS.medium.areas;
  // standing on the harbour's quay by the highway's start
  let s = areaSchedule(A, 'harbour', [230, 6, 40], T);
  assert.equal(s.get('highway').draw, 'full');
  assert.equal(s.get('highway').run, T.simHz);
  assert.equal(s.get('city').draw, 'coarse', '400 m off: coarse');
  assert.equal(s.get('city').run, 0, 'parked');
  assert.ok(!s.has('harbour'));
  // the lowest tier: none in full, none running
  s = areaSchedule(A, 'harbour', [230, 6, 40], QUALITY_PRESETS.lowest.areas);
  assert.equal(s.get('highway').draw, 'coarse');
  assert.equal(s.get('highway').run, 0);
  // far off: the stand-in
  s = areaSchedule(A, 'city', [2600, 6, 40], T);
  assert.equal(s.get('harbour').draw, 'proxy');
  // (full kept a little past fullNear: no flicker on its line)
  const prev = areaSchedule(A, 'harbour', [230, 6, 40], T);
  const at = [240 - T.fullNear * 1.05, 6, 40];
  assert.equal(areaSchedule(A, 'harbour', at, T).get('highway').draw, 'coarse');
  assert.equal(areaSchedule(A, 'harbour', at, T, prev).get('highway').draw, 'full');
  // the budget: two near ones, one full on medium, two on high
  const two = areaBoxes({ ...zones, quay: { origin: [-40, 2, 0], world: { size: [40, 10, 140] } } });
  const full = (t) => [...areaSchedule(two, 'harbour', [100, 6, 40], QUALITY_PRESETS[t].areas).values()].filter((q) => q.draw === 'full').length;
  assert.equal(full('medium'), 1);
  assert.equal(full('high'), 2);
});

test('a neighbour near runs at its rate, one step a frame at most', () => {
  let acc = 0;
  let steps = 0;
  let most = 0;
  for (let f = 0; f < 600; f++) {
    const r = nearSteps(acc, 1 / 60, 2);
    acc = r.acc;
    steps += r.steps;
    most = Math.max(most, r.steps);
  }
  assert.ok(steps >= 19 && steps <= 20, `${steps} steps in 10 s at 2 a second`);
  assert.equal(most, 1);
  // a slow frame owes no more than one
  assert.equal(nearSteps(0, 2, 8).steps, 1);
  assert.equal(nearSteps(0.5, 1 / 60, 0).steps, 0, 'parked');
});

test('memory within the budget: the farthest parked areas let go first, never one kept or near', () => {
  const E = [
    { name: 'a', gap: 50, bytes: 300e6, keep: true },
    { name: 'b', gap: 800, bytes: 200e6 },
    { name: 'c', gap: 1500, bytes: 300e6 },
    { name: 'd', gap: 120, bytes: 300e6 },
  ];
  assert.deepEqual(areasToDrop(E, 1200e6, 200), [], 'within it: none');
  assert.deepEqual(areasToDrop(E, 800e6, 200), ['c']);
  assert.deepEqual(areasToDrop(E, 400e6, 200), ['c', 'b'], 'still over: what is near stays');
  const w = new World({ size: [4, 2, 4], h: 0.5 });
  assert.ok(worldBytes(w) > 0);
});

test('the tiers: one table, fewer areas in full, nearer, less memory going down', () => {
  assert.ok(LIVE.areas, 'read at run time (render/quality.js LIVE)');
  let prev = null;
  for (const L of QUALITY_LEVELS) {
    const T = QUALITY_PRESETS[L].areas;
    for (const k of ['full', 'fullNear', 'coarseFar', 'simNear', 'simHz', 'memMB', 'dropFar']) assert.ok(Number.isFinite(T[k]), `${L}.${k}`);
    if (prev) for (const k of ['full', 'fullNear', 'coarseFar', 'simNear', 'simHz', 'memMB']) assert.ok(T[k] <= prev[k], `${L}.${k} no more than the tier above`);
    prev = T;
  }
  assert.equal(QUALITY_PRESETS.medium.areas.memMB * 0.6e6, 600e6, 'medium (the laptop): the worlds built ahead as before (sim/prebuild.js maxBytes)');
});

test('the area you walk into made ahead, a step a frame: its trees and grass, its sea; the area left kept as built (PLAN3 FU)', async () => {
  const THREE = await import('three');
  const { TreeRenderer } = await import('../src/render/trees.js');
  const { Ocean } = await import('../src/render/ocean.js');
  const lawn = (n) => {
    const w = new World({ size: [n, 4, n], h: 1 });
    for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) w.setVoxel(w.idx(x, 0, z), MAT.grass);
    w.rebuildLists();
    w.sea = { level: 0.5, box: [0, 0, 0, 0] };
    return w;
  };
  const a = lawn(30);
  const b = lawn(40);
  const T = new TreeRenderer(new THREE.Group());
  T.keep = 1;
  T.setWorld(a);
  const mine = T.items.slice();
  assert.ok(mine.length > 0, 'its grass in patches');
  // (made ahead off the scene: nothing of it drawn yet, the area you are in as it was)
  let frames = 0;
  while (!T.prepare(b, 0.01)) frames++;
  assert.ok(frames > 1, 'a step a frame, not at once');
  assert.deepEqual(T.items, mine);
  assert.ok(T.group.children.every((m) => mine.some((it) => it.meshes.includes(m)) || T.fur.meshes.includes(m)));
  const made = T.kept.get(b);
  T.setWorld(b);
  assert.equal(T.world, b);
  assert.equal(T.items, made.items, 'shown as made, not built again');
  assert.ok(made.items.every((it) => it.meshes.every((m) => m.parent === T.group)));
  // (the area left kept built, hidden; walking back it is shown as it was)
  assert.ok(T.kept.has(a) && mine.every((it) => it.meshes.every((m) => m.parent !== T.group)));
  T.setWorld(a);
  assert.deepEqual(T.items, mine);
  // the sea: its mesh and depth made ahead, taken by build; its mesh kept by its size
  const O = new Ocean();
  O.build(a, Math.hypot(...a.size));
  const meshA = O.mesh.geometry;
  let k = 0;
  while (!O.prepare(b, Math.hypot(...b.size), 0, 0.01)) k++;
  const depth = O.ahead.B.depthTex;
  O.dispose();
  O.build(b, Math.hypot(...b.size));
  assert.equal(O.depthTex, depth, 'its depth as made ahead');
  assert.equal(O.uniforms.uDepthTex.value, depth);
  assert.equal(O.depthOnly.length, 40 * 40);
  O.dispose();
  O.build(a, Math.hypot(...a.size));
  assert.equal(O.mesh.geometry, meshA, 'the mesh of an area of that size kept');
});

test('a coarse chunk sent fine and made coarse where it is meshed: the topmost solid of each 2³, upper layer first (PLAN3 FU)', async () => {
  const { coarseSamples } = await import('../src/render/mesher.js');
  const n = [3, 2, 4];
  const fn = [6, 4, 8];
  const fine = new Uint8Array(fn[0] * fn[1] * fn[2]);
  let seed = 7;
  for (let k = 0; k < fine.length; k++) fine[k] = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 5 === 0 ? 1 + (seed % 7) : 0;
  const D = coarseSamples(fine, fn, n);
  for (let z = 0, k = 0; z < n[2]; z++)
    for (let y = 0; y < n[1]; y++)
      for (let x = 0; x < n[0]; x++, k++) {
        let m = 0;
        for (const dy of [1, 0]) for (const dz of [0, 1]) for (const dx of [0, 1]) m ||= fine[2 * x + dx + fn[0] * (2 * y + dy) + fn[0] * fn[1] * (2 * z + dz)];
        assert.equal(D[k], m);
      }
});

test('the Port city’s kerb: the highway rises to the city’s level at its end, walked up shallow steps, driven up as a slope (PLAN3 FU)', async () => {
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { CITY_RAMP, HIGHWAY, CITY, SEA_Y, LAND } = await import('../src/models/portCoast.js');
  const { smoothGround } = await import('../src/sim/cars.js');
  const W = createSimulation({ ...cloneScene(SCENARIOS.portCity), zone: 'highway' }).world;
  const oy = HIGHWAY.origin[1];
  const city = SEA_Y + LAND + 1; // (the city's streets: a voxel over its ground layer, at the land's level)
  assert.equal(CITY.origin[1] + 2, city, 'the city’s streets a metre over the land, as the railway keeps them');
  const at = (u, z = 20) => groundAt(W, u + 0.5, z + 0.5).y + oy;
  assert.equal(at(CITY_RAMP.u0 - 4), SEA_Y + LAND, 'the highway at the land’s level');
  assert.equal(at(HIGHWAY.size[0] - 1), city, 'its end level with the city’s edge');
  // walked: no step over a few cm on the way up
  let last = at(CITY_RAMP.u0 - 2);
  for (let u = CITY_RAMP.u0 - 2; u < HIGHWAY.size[0]; u += 0.25) {
    const y = groundAt(W, u, 20.5).y + oy;
    assert.ok(y - last < 0.2, `a step of ${(y - last).toFixed(2)} m at ${u}`);
    last = y;
  }
  // driven: the voxels' metre smoothed into a slope
  let prev = smoothGround(W, CITY_RAMP.u1 - 4, 20.5, 5).y;
  for (let u = CITY_RAMP.u1 - 4; u < CITY_RAMP.u1 + 4; u += 0.25) {
    const y = smoothGround(W, u, 20.5, 5).y;
    assert.ok(y - prev < 0.35, `a wheel's step of ${(y - prev).toFixed(2)} m at ${u}`);
    prev = y;
  }
});

test('a thing in flight carried over the border flies on in the area beyond, in its frame; at the world’s edge it is gone (PLAN3 FU)', async () => {
  const { stepProjectiles } = await import('../src/sim/explosions.js');
  const a = new World({ size: [10, 6, 10], h: 1 });
  const b = new World({ size: [10, 6, 10], h: 1 });
  a.projectiles = [{ type: 'stone', p: [9.7, 3, 5], v: [12, 1, 0], resting: false }, { type: 'stone', p: [0.2, 3, 5], v: [-12, 1, 0], resting: false }];
  b.projectiles = [];
  a.beyond = (x, z) => (x >= 10 ? { name: 'b', world: b, d: [10, 0.5, 0] } : null);
  stepProjectiles({ world: a }, 0.05);
  assert.equal(a.projectiles.length, 0, 'both out of this area: one carried on, one off the edge of the world');
  assert.equal(b.projectiles.length, 1);
  const g = b.projectiles[0];
  assert.ok(g.p[0] >= 0 && g.p[0] < 1 && Math.abs(g.p[1] - 2.5) < 0.2 && g.p[2] === 5, 'in the next area’s frame: ' + g.p.map((v) => v.toFixed(2)));
  assert.equal(g.v[0], 12, 'with its motion');
  assert.equal(g.area, 'b');
  stepProjectiles({ world: b }, 0.05);
  assert.ok(g.p[0] > 0.5, 'and flies on there');
});

test('a surface shown again hashes its chunks against the voxels a share a frame, not all in one (PLAN3 FU)', async () => {
  const THREE = await import('three');
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const w = new World({ size: [64, 8, 64], h: 1 });
  for (let x = 0; x < 64; x++) for (let z = 0; z < 64; z++) w.setVoxel(w.idx(x, 0, z), MAT.concrete);
  w.rebuildLists();
  const s = new WorldSurface(new THREE.Group());
  s.setWorld(w);
  s.setVisible(true);
  for (let k = 0; k < 200 && !s.ready; k++) s.update(0);
  assert.ok(s.ready && s.chunks.length > 4);
  w.setVoxel(w.idx(40, 1, 40), MAT.concrete);
  w.rebuildLists();
  w.geomVersion++;
  s.hashMs = 0; // (one chunk a frame)
  s.lastHash = -1e9;
  s.findDirty(null, 1e6);
  assert.equal(s.hashQ.i, 1, 'one chunk this frame');
  let frames = 1;
  while (s.hashQ) (s.findDirty(null, 1e6), frames++);
  assert.equal(frames, s.chunks.length, 'the rest on the next frames');
  assert.equal(s.version, w.geomVersion);
  assert.ok(s.chunks.some((c) => c.dirty), 'the chunk that changed to be meshed again');
});
