// An island group's far houses and its holes (FEAT-474, WP-ISLANDS3): OSM's multipolygons with their holes (an island in
// a lake, a lake in a wood) in the land, the water and the cover; the houses of the settlements outside the focus areas
// at the far LOD (the far rung's walls and gabled roofs); a house file per footprint (its levels, its roof, its walls).
// Made-up small fixtures only (no real data: OSM is ODbL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as GF from '../src/world/gen/geo/geoFrame.js';
import * as GO from '../src/world/gen/geo/geoOsm.js';
import * as GL from '../src/world/gen/geo/geoLand.js';
import * as GB from '../src/world/gen/geo/geoBuilt.js';
import * as GS from '../src/world/gen/geo/geoScene.js';
import * as S from '../scripts/islandsFromPlace.mjs';
import { terrainField, terrainAt } from '../src/world/gen/terrain/terrain.js';
import { farRung, farCost } from '../src/render/farView.js';
import { ProxyRenderer } from '../src/render/proxies.js';
import { houseParams } from '../src/world/gen/building/houseParams.js';
import * as THREE from 'three';

const R = S.readRules();
// (a made-up frame round 0, 0 in open water: a metre is ~1e-5 of a degree there)
const F = GF.makeFrame([-0.01, -0.01, 0.01, 0.01], R);
const ll = ([x, z]) => {
  const [lat, lon] = F.toLatLon(x, z);
  return { lat, lon };
};
const ring = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
const sq = (w, d) => [[0, 0], [w, 0], [w, d], [0, d], [0, 0]];

// (a lake 200 m square with an island 60 m square in it, its outer ring drawn as two ways, as OSM often has it)
const LAKE = ring(-100, -100, 100, 100), ISLE = ring(-30, -30, 30, 30);
const relation = (id, tags, outer, inner) => ({
  type: 'relation',
  id,
  tags: { type: 'multipolygon', ...tags },
  members: [
    { type: 'way', role: 'outer', geometry: outer.slice(0, 3).map(ll) },
    { type: 'way', role: 'outer', geometry: outer.slice(2).map(ll) },
    ...inner.map((r) => ({ type: 'way', role: 'inner', geometry: r.map(ll) })),
  ],
});

test('a multipolygon keeps its holes: the outer ring joined, each inner ring with the outer it is in', () => {
  const f = GO.osmFeatures([relation(1, { natural: 'water', name: 'Made-up Lough' }, LAKE, [ISLE]), relation(2, { natural: 'wood' }, ring(200, -100, 400, 100), [ring(260, -40, 340, 40)])], F, R);
  assert.equal(f.water.length, 1);
  assert.equal(f.water[0].holes.length, 1, 'the island a hole of the lake');
  assert.ok(f.water[0].poly.length >= 5, 'the two outer ways one ring');
  assert.equal(f.cover[0].cls, 'forest');
  assert.equal(f.cover[0].holes.length, 1, 'the wood\'s lake a hole of the wood');
  assert.equal(GO.holeCount(f), 2);
  // (filled: the hole's nodes left out)
  const G = GF.gridOver([-120, -120, 120, 120], 4);
  let n = 0, inIsle = 0;
  GF.fillPolygon(G, f.water[0].poly, (c) => {
    n++;
    const [x, z] = GF.nodeXZ(G, c);
    if (Math.abs(x) < 28 && Math.abs(z) < 28) inIsle++;
  }, f.water[0].holes);
  assert.ok(n > 2000 && inIsle === 0, `${n} nodes of the lake, ${inIsle} in its island`);
  assert.ok(GF.inPolygonHoles(f.water[0].poly, f.water[0].holes, 60, 0) && !GF.inPolygonHoles(f.water[0].poly, f.water[0].holes, 0, 0));
  // (a building's tags for its house file)
  const b = GO.osmFeatures([{ type: 'way', id: 9, tags: { building: 'house', 'building:levels': '2', 'roof:shape': 'hipped', 'roof:material': 'slate', 'building:material': 'wood' }, geometry: ring(500, 0, 510, 7).map(ll) }], F, R).buildings[0];
  assert.equal(b.levels, 2);
  assert.deepEqual(b.roof, { shape: 'hipped', material: 'slate' });
  assert.equal(b.material, 'wood');
  assert.ok(GO.farQuery([0, 0, 0.01, 0.01], R).includes('"building"'));
});

test('a lake with an island in a place\'s land: water round it, the island dry land over it; a wood\'s lake not wood', () => {
  const rect = [-150, -150, 150, 150];
  const far = GF.gridOver([-1000, -1000, 1000, 1000], 100);
  far.h.fill(20);
  const FD = GB.farDistances(far);
  const feat = GO.noFeatures();
  feat.water.push({ id: 'w', kind: 'lake', poly: LAKE, holes: [ISLE], name: 'Made-up Lough' });
  feat.cover.push({ id: 'c', cls: 'forest', poly: ring(-140, -140, 140, 140), holes: [ring(-120, -120, 120, 120)] });
  const P = GL.makePlaceLand(rect, 'focus', { height: () => 20, far, farSea: FD.sea, farLand: FD.land }, feat, R, 'temperate');
  assert.equal(P.areas.length, 1, 'the lake a water area');
  assert.equal(P.stats.isles, 1, 'one island kept');
  const D = P.D;
  const cellAt = (x, z) => Math.floor((x - rect[0]) / D.cell) + D.nx * Math.floor((z - rect[1]) / D.cell);
  assert.equal(D.surf[cellAt(60, 0)], 0, 'the lake left unpainted: its area\'s water shows');
  assert.ok(D.surf[cellAt(0, 0)] > 0, 'the island painted land');
  assert.ok(D.dh[cellAt(0, 0)] > D.dh[cellAt(60, 0)] + 1, 'the island over the lake\'s bed');
  // (the cover: the wood's ring painted forest, its hole (the lake and its bank) not)
  const forest = P.classes.indexOf('forest');
  const node = (x, z) => Math.round((x - P.grid.x0) / P.grid.cell) + P.grid.nx * Math.round((z - P.grid.z0) / P.grid.cell);
  assert.equal(P.cls[node(-130, 0)], forest);
  assert.notEqual(P.cls[node(110, 0)], forest, 'inside the wood\'s hole: not wood');
  // (the engine's terrain built from the zone: water at the lake, dry ground on its island)
  const Z = GS.zoneOf({ ...P, objects: [] }, 'focus001', 'Lake', [rect[0], rect[1]], R);
  const T = Z.objects[0].params;
  const TF = terrainField(T, 2);
  const lake = terrainAt(T, 2, 60, 0, TF), isle = terrainAt(T, 2, 0, 0, TF);
  assert.ok(Number.isFinite(lake.fluid) && lake.surface === 'water', `water on the lake (${lake.surface})`);
  assert.ok(!Number.isFinite(isle.fluid) && isle.surface !== 'water', 'no water on its island');
  // (its ground before the voxels' whole metres: at least water.isleMin over the lake's level)
  const ground = TF.ground[Math.round(0 / 2) + TF.hx + TF.nx * (Math.round(0 / 2) + TF.hz)];
  assert.ok(ground >= lake.fluid + R.water.isleMin - 0.1, `the island's ground (${ground}) over the lake's level (${lake.fluid})`);
});

test('a footprint\'s own house file: levels, roof and walls from OSM\'s tags, else the biome\'s; one file for the same', () => {
  const g = GB.houseFileOf({ kind: 'house', poly: sq(10.2, 7.1), levels: 2, roof: { shape: 'hipped', material: 'slate' }, material: 'wood' }, R, 'temperate');
  assert.equal(g.params.width, 10);
  assert.equal(g.params.depth, 7);
  assert.equal(g.params.storeys, 2);
  assert.equal(g.params.roofPitch, R.houseFiles.roofShapes.hipped);
  assert.equal(g.params.roofMaterial, 'tiles');
  assert.equal(g.params.wallMaterial, 'wood');
  assert.match(g.id, /^buildings\/houses\/house-[0-9a-f]{8}$/);
  // (no tags: the biome's; the Falklands' timber and tin)
  const f = GB.houseFileOf({ kind: 'house', poly: sq(8, 6) }, R, 'subpolar');
  assert.equal(f.params.storeys, 1);
  assert.equal(f.params.wallMaterial, 'wood');
  assert.equal(f.params.roofMaterial, 'metal');
  // (its height over the storey's: 8.4 m less a roof's 2 m → 2 storeys; a flat roof's 5.6 m → 2)
  assert.equal(GB.houseFileOf({ kind: 'house', poly: sq(8, 6), height: 8.4 }, R, 'temperate').params.storeys, 2);
  assert.equal(GB.houseFileOf({ kind: 'house', poly: sq(8, 6), height: 5.6, roof: { shape: 'flat' } }, R, 'temperate').params.roofPitch, R.houseFiles.pitch[0]);
  assert.equal(GB.houseFileOf({ kind: 'church', poly: sq(20, 10) }, R, 'temperate'), null, 'a church stays the library\'s');
  assert.equal(GB.houseFileOf({ kind: 'house', poly: sq(30, 9) }, R, 'temperate'), null, 'past the generator\'s sizes');
  assert.equal(GB.houseFileOf({ kind: 'house', poly: sq(8.1, 6) }, R, 'subpolar').id, f.id, 'rounded: the same file');
  assert.deepEqual(houseParams(g.params), g.params, 'the generator\'s parameters as they are');
  // (the plan: the most used kept, at most max)
  const place = { kind: 'focus', rect: [0, 0, 600, 600], biome: 'subpolar' };
  const at = (x, z, w, d) => sq(w, d).map(([a, b]) => [a + x, b + z]);
  const feat = { buildings: [{ kind: 'house', poly: at(10, 10, 8, 6) }, { kind: 'house', poly: at(40, 10, 8, 6) }, { kind: 'house', poly: at(70, 10, 11, 7) }, { kind: 'church', poly: at(100, 10, 20, 10) }] };
  const plan = GB.houseFilePlan(feat, [place], { ...R, houseFiles: { ...R.houseFiles, max: 1 } });
  assert.equal(plan.wanted, 3);
  assert.equal(plan.files.size, 2);
  assert.deepEqual([...plan.keep], [f.id], 'the most used kept');
  assert.equal(plan.dropped, 1);
});

test('the house files written to a library (a made-up root): the generator\'s file, its index; one there kept', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'geo-housefiles-'));
  try {
    const g = GB.houseFileOf({ kind: 'house', poly: sq(8, 6) }, R, 'subpolar');
    const plan = { files: new Map([[g.id, { params: g.params, n: 1 }]]), keep: new Set([g.id]) };
    const a = await S.writeHouseFiles(plan, root);
    assert.deepEqual([a.written, a.there, a.failed.length], [1, 0, 0]);
    const dir = path.join(root, 'public/library/objects', ...g.id.split('/'));
    const E = JSON.parse(fs.readFileSync(path.join(dir, 'entry.json'), 'utf8'));
    assert.equal(E.id, g.id);
    assert.equal(E.generator.model, 'house');
    assert.equal(E.generator.params.wallMaterial, 'wood');
    assert.ok(E.tags.includes('islands-from-place'));
    assert.ok(fs.existsSync(path.join(dir, 'object.glb')));
    const I = JSON.parse(fs.readFileSync(path.join(root, 'public/library/objects/index.json'), 'utf8'));
    assert.ok(I.items.some((x) => x.id === g.id), 'listed in its index');
    const b = await S.writeHouseFiles(plan, root);
    assert.deepEqual([b.written, b.there], [0, 1]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

/** A made-up far place: 2 km square, land (5 m) on its west half, sea on its east. */
function farPlace() {
  const rect = [0, 0, 2000, 2000];
  const grid = GF.gridOver(rect, 100);
  for (let c = 0; c < grid.h.length; c++) grid.h[c] = GF.nodeXZ(grid, c)[0] < 1000 ? 5 : -5;
  return { kind: 'far', key: 'far001', rect, grid, h: grid.h, datum: 0, base: 10, biome: 'subpolar' };
}

test('the far houses: footprints in a far place at their size and levels, a settled place without filled, on land', () => {
  const P = farPlace();
  const focus = { kind: 'focus', key: 'focus001', rect: [2000, 0, 2600, 600], grid: GF.gridOver([2000, 0, 2600, 600], 100), datum: 0, base: 10, biome: 'subpolar' };
  focus.h = focus.grid.h.fill(3);
  const at = (x, z, w, d) => sq(w, d).map(([a, b]) => [a + x, b + z]);
  const feat = {
    buildings: [{ kind: 'house', poly: at(300, 300, 10, 6), levels: 3 }, { kind: 'house', poly: at(1500, 300, 10, 6) }, { kind: 'house', poly: at(2100, 100, 8, 6) }],
    places: [{ id: 'node/7', name: 'Made-up Hamlet', kind: 'hamlet', at: [600, 1200] }],
  };
  const { byPlace, counts } = GB.makeFarHouses(feat, [focus, P], R);
  assert.equal(counts.fromOsm, 1, 'the footprint on land (the one at sea and the focus tile\'s left out)');
  assert.ok(counts.filled >= 1 && counts.filled <= R.farHouses.fill.hamlet, `${counts.filled} filled round the hamlet`);
  const B = byPlace.get('far001');
  assert.ok(!byPlace.has('focus001'), 'the focus tile\'s houses are its own');
  const [x, z, w, d, , wallH, roofH, y] = B[0];
  assert.deepEqual([x, z, w, d], [305, 303, 10, 6]);
  assert.equal(wallH, GF.r1(3 * R.farHouses.storeyH), 'three levels');
  assert.ok(roofH > 0 && Math.abs(y - 15) < 1e-6, 'its ground in the place\'s frame: 5 m − datum + base');
  assert.ok(B.every((b) => b[0] < 1000 && b[0] >= 0 && b[1] >= 0 && b[1] <= 2000), 'all on the land, inside the place');
  // (the scene's zone carries them, with the biome's colours)
  const H = GS.farHouses({ ...P, farHouses: B }, R);
  assert.equal(H.b.length, B.length);
  assert.deepEqual(H.walls, R.farHouses.colours.subpolar.walls);
  assert.ok(B.every((b) => b[8] < H.walls.length && b[9] < H.roofs.length));
  // (the settlements outside the focus areas asked for, the biggest first)
  const S2 = S.farSettlements({ places: [...feat.places, { id: 'a', kind: 'town', at: [2100, 100] }, { id: 'b', kind: 'village', at: [100, 1900] }] }, [{ rect: focus.rect }], R);
  assert.deepEqual(S2.map((p) => p.id), ['b', 'node/7']);
  assert.equal(S2[0].rect[2] - S2[0].rect[0], 2 * R.towns.radius.village);
});

test('the far rung draws them: walls in the boxes\' mesh, roofs a mesh of gables; their cost', () => {
  const zone = { world: { size: [2000, 40, 2000], h: 10 }, proxy: { color: '#8a8a7a', height: 10, houses: { walls: ['#eeeeee'], roofs: ['#aa2222'], b: [[100, 100, 10, 6, 30, 2.8, 1.7, 15, 0, 0], [200, 100, 8, 6, 0, 5.6, 1.7, 15, 0, 0]] } }, objects: [] };
  const boxes = farRung(zone);
  const gables = boxes.filter((b) => b.shape === 'gable');
  assert.equal(gables.length, 2);
  assert.equal(boxes.length, 1 + 2 + 2, 'the plate, two walls, two roofs');
  assert.ok(Math.abs(gables[0].y - (15 + 2.8)) < 1e-9 && Math.abs(gables[0].rot - Math.PI / 6) < 1e-9);
  assert.deepEqual(farCost(boxes), { draws: 2, triangles: 3 * 12 + 2 * 8 });
  const P = new ProxyRenderer(new THREE.Scene());
  const g = P.farMesh(boxes);
  const roofs = g.children.find((o) => o.name === 'far rung roofs');
  assert.ok(roofs?.isInstancedMesh && roofs.count === 2, 'the roofs one instanced mesh');
  assert.equal(roofs.geometry.attributes.position.count, 24, 'a gable: 8 triangles');
  P.drop({ obj: g });
  assert.ok(P.gable.attributes.position, 'the shared gable kept');
  // (a zone without houses: as before)
  assert.equal(farRung({ ...zone, proxy: { color: '#8a8a7a', height: 10 } }).filter((b) => b.shape).length, 0);
});
