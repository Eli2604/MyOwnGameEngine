import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/files/sceneKeys.js';
import { followCity } from '../src/world/gen/city/cityFollow.js';
import { layerFor, encodeLayer } from '../src/world/gen/terrain/terrainLayer.js';
import { setRailLine, railLine } from '../src/world/transport/rail/line.js';
import RULES from '../src/files/rules/cityRules.json' with { type: 'json' };

/**
 * A baked city following more of its terrain's edits (FEAT-269, WP-PORTROUTES: src/world/gen/city/cityFollow.js): a
 * block's area turned or resized, its buildings turned and spread with it; a street redrawn, its pavements painted
 * along its new line and its trees with it; the station's rail routes moved, the scene's line's tracks in the place
 * with them (and the line the trains run by: src/world/transport/rail/line.js setRailLine).
 */
const copy = (o) => JSON.parse(JSON.stringify(o));
const scene = () => copy(diskScene('portCity'));
const terrainOf = (zd) => zd.objects.find((o) => o.type === 'terrain' && o.baked === 'city');
const near = (a, b, what, tol = 0.03) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < tol), `${what}: ${a} not ${b}`);

test('a block\'s area turned a quarter: its buildings turned about its middle, their own turn with it; followed again, nothing', () => {
  const S = scene(), zd = S.zones.city;
  followCity(zd);
  const T = terrainOf(zd), W = T.params.width, D = T.params.depth;
  const A = T.params.areas.find((a) => a.block && a.block.buildings.length >= 3);
  const ids = new Set(A.block.buildings);
  const L = zd.city.layout;
  const c = [A.x + W / 2, A.z + D / 2];
  const was = L.buildings.filter((b) => ids.has(b.id)).map((b) => ({ b, x: b.x, z: b.z, rot: b.rotation ?? 0, o: zd.objects.find((q) => q.type === 'cityBuilding' && q.x === b.x && q.z === b.z) }));
  A.rotation = 90;
  const r = followCity(zd);
  assert.deepEqual([r.blocks, r.turned, r.buildings], [1, 1, ids.size]);
  for (const q of was) {
    // (turned 90°, the voxelizer's way: (x, z) from the middle to (z, −x))
    const want = [c[0] + (q.z - c[1]), c[1] - (q.x - c[0])];
    near([q.b.x, q.b.z], want, `${q.b.id} in the layout`);
    near([q.o.x, q.o.z], want, `${q.b.id} placed`);
    assert.equal(q.o.rotation, (q.rot + 90) % 360, `${q.b.id} turned`);
  }
  const B = L.blocks.find((b) => b.id === A.block.id);
  assert.equal(B.rot, 90);
  near([B.rect[2] - B.rect[0], B.rect[3] - B.rect[1]], [A.depth, A.width], 'the block\'s rect its turned bounds');
  assert.equal(followCity(zd).blocks, 0, 'followed: nothing more');
});

test('a block\'s area made wider: its buildings spread across it, none made bigger', () => {
  const S = scene(), zd = S.zones.city;
  followCity(zd);
  const T = terrainOf(zd), W = T.params.width;
  const A = T.params.areas.find((a) => a.block && a.block.buildings.length >= 3);
  const L = zd.city.layout;
  const bs = L.buildings.filter((b) => A.block.buildings.includes(b.id));
  const cx = A.x + W / 2;
  const was = bs.map((b) => ({ b, x: b.x, w: b.rect[2] - b.rect[0] }));
  A.width *= 1.5;
  const r = followCity(zd);
  assert.equal(r.turned, 1);
  for (const q of was) {
    assert.ok(Math.abs(q.b.x - (cx + (q.x - cx) * 1.5)) < 0.03, `${q.b.id} spread`);
    assert.ok(Math.abs(q.b.rect[2] - q.b.rect[0] - q.w) < 0.03, `${q.b.id} its own size`);
  }
});

test('an avenue redrawn 3 m south: its pavements painted along it, the old ones ground again, its trees with it', () => {
  const S = scene(), zd = S.zones.city;
  followCity(zd);
  const T = terrainOf(zd);
  let D = layerFor(T.params);
  const R = D.routes.find((q) => q.id.endsWith('-avenue-1'));
  const trees = zd.objects.filter((o) => o.type === 'tree');
  const before = trees.map((o) => [o.x, o.z]);
  R.points = R.points.map(([x, z]) => [x, z + 3]);
  T.params.layer = encodeLayer(D);
  const r = followCity(zd);
  assert.equal(r.pavements, 1);
  assert.ok(r.trees >= 2, `${r.trees} trees moved`);
  const movedTrees = trees.filter((o, i) => o.z !== before[i][1]);
  for (const o of movedTrees) assert.ok(Math.abs(o.z - before[trees.indexOf(o)][1] - 3) < 0.03, 'each 3 m south with it');
  D = layerFor(T.params);
  const A = RULES.roads.avenue, z0 = R.points[1][1], x = (R.points[1][0] + R.points[2][0]) / 2;
  const at = (zz) => D.surfaces[D.surf[Math.floor((x - D.x0) / D.cell) + D.nx * Math.floor((zz - D.z0) / D.cell)] - 1] ?? 'ground';
  assert.equal(at(z0), RULES.bake.surfaces.road, 'its carriageway');
  assert.equal(at(z0 + A.width / 2 + A.pavement - 0.5), RULES.bake.surfaces.pavement, 'its pavement, south');
  assert.equal(at(z0 - 3 - A.width / 2 - A.pavement + 0.5), 'ground', 'the old pavement, north, ground again');
  assert.deepEqual([followCity(zd).pavements, followCity(zd).trees], [0, 0], 'followed: nothing more');
});

test('the station\'s rail routes moved 2 m: the scene\'s line\'s tracks in the city with them, the trains\' line too', () => {
  const S = scene(), zd = S.zones.city;
  const o = { railways: S.railways, key: 'city' };
  followCity(zd, o);
  const T = terrainOf(zd);
  const D = layerFor(T.params);
  for (const R of D.routes.filter((q) => /-rail-[AB]$/.test(q.id))) R.points = R.points.map(([x, z]) => [x, z + 2]);
  T.params.layer = encodeLayer(D);
  const A = S.railways.portLine.tracks.find((t) => t.id === 'A@city');
  const X = S.railways.portLine.tracks.find((t) => t.id === 'X@city');
  const far = S.railways.portLine.tracks.find((t) => t.id === 'A@railway');
  const a0 = A.points.map((p) => p.slice()), x0 = X.points.map((p) => p.slice()), f0 = copy(far.points);
  const r = followCity(zd, o);
  assert.ok(r.tracks >= A.points.length, `${r.tracks} points`);
  A.points.forEach((p, i) => near(p, [a0[i][0], a0[i][1], a0[i][2] + 2], `A@city ${i}`));
  X.points.forEach((p, i) => near(p, [x0[i][0], x0[i][1], x0[i][2] + 2], `X@city ${i}`));
  assert.deepEqual(far.points, f0, 'another place\'s tracks stay');
  assert.equal(followCity(zd, o).tracks, 0, 'followed: nothing more');
  setRailLine(S.railways.portLine);
  near(railLine().tracks.find((t) => t.id === 'A@city').points[0], A.points[0], 'the trains\' line');
  setRailLine(null);
  near(railLine().tracks.find((t) => t.id === 'A@city').points[0], a0[0], 'the copy again');
});
