// An island group from its place on Earth (FEAT-474, WP-GEOISLANDS): scripts/islandsFromPlace.mjs and
// src/world/gen/geo/. The --mock run (a made-up island group, no network, no pictures) end to end, and the parts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as S from '../scripts/islandsFromPlace.mjs';
import * as GF from '../src/world/gen/geo/geoFrame.js';
import * as GO from '../src/world/gen/geo/geoOsm.js';
import * as GL from '../src/world/gen/geo/geoLand.js';
import * as GB from '../src/world/gen/geo/geoBuilt.js';
import { decodeLayer, normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { terrainField, terrainAt } from '../src/world/gen/terrain/terrain.js';

const R0 = S.readRules();

test('the frame: lat/lon to metres and back, the tiles, the terrarium heights', () => {
  const F = GF.makeFrame([-52.45, -61.5, -51.0, -57.65], R0);
  const [x, z] = F.toXZ(-51.7, -57.85);
  const [la, lo] = F.toLatLon(x, z);
  assert.ok(Math.abs(la + 51.7) < 1e-9 && Math.abs(lo + 57.85) < 1e-9);
  assert.ok(x > 0 && z < 0, 'Stanley lies east and north of the middle: x > 0, z < 0 (z runs south)');
  assert.ok(F.bounds[2] - F.bounds[0] > 250000 && F.bounds[3] - F.bounds[1] > 150000, 'the Falklands ~ 265 × 160 km');
  assert.equal(GF.terrariumHeight(128, 0, 0), 0);
  assert.equal(GF.terrariumHeight(128, 100, 128), 100.5);
  const T = GF.tileRange([-52.45, -61.5, -51.0, -57.65], 10);
  assert.ok(T.count > 20 && T.count <= R0.sources.terrain.maxTiles, `${T.count} far tiles`);
  const ring = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  assert.ok(GF.simplify(ring, 1).length >= 4, 'a closed ring keeps its shape');
  assert.deepEqual(GF.clipLine([[-5, 5], [15, 5]], [0, 0, 10, 10]), [[[0, 5], [10, 5]]]);
});

test('the places: presets, the default (the Falklands), a latitude and longitude, the biome by latitude', () => {
  const d = GF.placeOf({}, R0);
  assert.equal(d.preset, 'falklands');
  assert.equal(d.biome, 'subpolar');
  assert.equal(GF.placeOf({ preset: 'fiji' }, R0).biome, 'tropical');
  assert.equal(GF.placeOf({ preset: 'scilly' }, R0).biome, 'temperate');
  const p = GF.placeOf({ lat: -17.6, lon: 177.4, radius: 20 }, R0);
  assert.equal(p.biome, 'tropical');
  assert.ok(p.bbox[2] - p.bbox[0] > 0.3);
  assert.throws(() => GF.placeOf({ preset: 'atlantis' }, R0));
  assert.throws(() => GF.placeOf({ lat: 10, lon: 10, radius: 999 }, R0));
  assert.throws(() => S.parseArgs(['--preset', 'fiji', '--lat', '3']));
  assert.deepEqual(S.parseArgs(['--lat', '-51.7', '--lon', '-57.9', '--radius', '12']).lat, -51.7);
});

test('the Overpass queries: bounded, out geom, the region cut into tiles', () => {
  const q = GO.regionQuery([-52, -60, -51.5, -59], R0);
  assert.match(q, /\(-52,-60,-51.5,-59\)/);
  assert.match(q, /out geom;$/);
  assert.match(q, /route"="ferry/);
  assert.match(GO.focusQuery([-51.72, -57.9, -51.68, -57.8], R0), /building/);
  assert.ok(GO.queryTiles(R0.presets.falklands.bbox, R0).length >= 2, 'the Falklands in more than one light query');
  assert.equal(GO.coverClass({ natural: 'heath' }, R0), 'heath');
  assert.equal(GO.coverClass({ natural: 'wetland', wetland: 'mangrove' }, R0), 'mangrove');
  assert.equal(GO.coverClass({ highway: 'primary' }, R0), null);
});

test('the cover by climate: the rules hold', () => {
  const sp = R0.biomes.subpolar, tr = R0.biomes.tropical;
  assert.equal(GL.classifyNode({ h: 300, slope: 40, sea: 2000, exposure: 0, noise: 0.5 }, sp), 'rock');
  assert.equal(GL.classifyNode({ h: 10, slope: 2, sea: 80, exposure: 0, noise: 0.1 }, sp), 'tussac');
  assert.ok(!Object.values(sp.classes).some((c) => c.veg?.trees && c.veg.trees !== 'none' && c !== sp.classes.forest && c !== sp.classes.orchard), 'the subpolar rules plant no trees (only OSM\'s woods)');
  assert.equal(GL.classifyNode({ h: 200, slope: 15, sea: 3000, exposure: 0.5, noise: 0.2 }, tr), 'rainforest');
  assert.equal(GL.classifyNode({ h: 8, slope: 3, sea: 100, exposure: -0.5, noise: 0.1 }, tr), 'palms');
  assert.equal(GL.seaClass(3, 500, tr), 'coral');
  assert.equal(GL.seaClass(5, 500, sp), 'kelp');
});

test('a house from a footprint: the nearest library house, or a library building scaled', () => {
  const lib = S.readLibrary(R0);
  assert.equal(lib.missing.length, 0, `missing: ${lib.missing}`);
  for (const b of Object.values(lib.big)) assert.ok(b.w > 1 && b.w < 80, 'the footprints in metres (quantised bounds read)');
  const sq = (w, d) => [[0, 0], [w, 0], [w, d], [0, d], [0, 0]];
  const h = GB.houseOf({ poly: sq(6, 5), kind: 'house' }, lib, R0);
  assert.equal(h.type, 'house');
  assert.ok(h.fit >= R0.towns.fit[0] && h.fit <= R0.towns.fit[1]);
  const c = GB.houseOf({ poly: sq(30, 14), kind: 'church' }, lib, R0);
  assert.equal(c.type, 'imported');
  assert.equal(c.params.id, 'buildings/church');
  assert.equal(GB.houseOf({ poly: sq(2, 2), kind: 'house' }, lib, R0), null, 'too small: left out');
});

test('the --mock run end to end: every step passes, the scene is an ordinary region scene', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geo-islands-'));
  try {
    const lines = [];
    const r = await S.runPipeline({ mock: true, pictures: false, shots: false, out: dir }, { log: (t) => lines.push(t) });
    assert.ok(r.ok, lines.join('\n'));
    assert.equal(r.record.steps.length, 8);
    assert.deepEqual(r.record.steps.map((s) => s.id), ['place', 'heights', 'osm', 'terrain', 'towns', 'ports', 'routes', 'scene']);
    const scene = JSON.parse(fs.readFileSync(path.join(dir, 'islands.scene.json'), 'utf8'));
    const project = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
    assert.equal(scene.format, 'fireSim.scene');
    assert.equal(project.start.scene, 'islands.scene.json');
    const sc = scene.scene;
    assert.ok(sc.attribution.some((a) => a.includes('© OpenStreetMap contributors')));
    assert.ok(sc.zones[sc.startZone], 'the start place is a zone');
    const Z = Object.values(sc.zones);
    assert.ok(Z.some((z) => z.geo.kind === 'focus') && Z.some((z) => z.geo.kind === 'far'));
    // (places side by side: no two overlap)
    const rects = Z.map((z) => z.geo.rect);
    for (let a = 0; a < rects.length; a++)
      for (let b = a + 1; b < rects.length; b++) {
        const A = rects[a], B = rects[b];
        const ov = Math.min(A[2], B[2]) - Math.max(A[0], B[0]) > 0.5 && Math.min(A[3], B[3]) - Math.max(A[1], B[1]) > 0.5;
        assert.ok(!ov, `places ${a} and ${b} overlap`);
      }
    let houses = 0, boats = 0, sea = 0, routes = 0;
    for (const z of Z) {
      const T = z.objects[0];
      assert.equal(T.type, 'terrain');
      const D = decodeLayer(T.params.layer);
      assert.ok(D, 'its layer reads');
      assert.ok(Math.abs(D.nx * D.cell - T.params.width) < 0.01 && Math.abs(D.nz * D.cell - T.params.depth) < 0.01, 'the layer covers the terrain');
      assert.ok(D.surfaces.length >= 1 && D.vegs.length >= 1, 'surfaces and vegetation painted');
      for (const [k, rt] of (T.params.layer.routes ?? []).entries()) (normalizeRoute(rt, k), routes++);
      if (T.params.sea) (sea++, assert.equal(T.params.level, 0), assert.equal(z.origin[1], -T.params.base, 'the sea at the world\'s 0'));
      for (const o of z.objects.slice(1)) {
        // (the fly-through's film camera, FEAT-478: not a library object, it starts outside the town)
        if (o.type === 'camera') continue;
        if (o.type === 'house' || o.type === 'villageHouse') houses++;
        if (o.type === 'imported' && o.params.id.startsWith('ships/boats/')) boats++;
        const id = o.params.file ?? o.params.id;
        // (a footprint's own house file, WP-ISLANDS3: a --mock run writes it to its own folder, never the project's)
        const own = r.record.houseFiles.ids.includes(id);
        assert.ok(fs.existsSync(path.join(own ? r.record.houseFiles.root : S.ROOT, 'public/library/objects', ...id.split('/'), 'entry.json')), `${id} in the library`);
        assert.ok(o.x >= 0 && o.z >= 0 && o.x <= T.params.width && o.z <= T.params.depth, 'objects inside their place');
      }
    }
    assert.ok(houses >= 20, `${houses} houses`);
    assert.ok(r.record.houseFiles.ids.length >= 1 && r.record.houseFiles.root.startsWith(dir), 'the mock\'s house files in its own folder');
    assert.ok(Z.some((z) => z.proxy.houses?.b?.length), 'a focus tile\'s town in its far rung');
    assert.ok(boats >= 1, `${boats} boats`);
    assert.ok(sea >= 1 && routes >= 5);
    assert.equal(sc.transport.lines.length, 1, 'the mock\'s ferry run by a line');
    assert.equal(sc.transport.lines[0].stops.length, 2);
    // (the engine's terrain builds it: the start place's ground where the town stands is over the sea)
    const start = sc.zones[sc.startZone];
    const T = start.objects[0].params;
    const F = terrainField(T, 2);
    const h = start.objects.find((o) => o.type === 'house');
    assert.ok(h, 'a house in the start place');
    const at = terrainAt(T, 2, h.x - T.width / 2, h.z - T.depth / 2, F);
    assert.ok(at.y > T.base, `the ground under a house (${at.y}) over the sea (${T.base})`);
    const seaZone = Z.find((z) => z.geo.kind === 'focus' && z.objects[0].params.sea);
    const SF = terrainField(seaZone.objects[0].params, 2);
    assert.ok(SF.fluid.some((v) => Number.isFinite(v)), 'the sea in a focus place by the coast');
    // (WP-ISLANDS2: each place's far rung a heightfield; the region's sea bed, deeper than the base, round the places)
    for (const z of Z) assert.ok(z.proxy.field?.nx >= 2 && z.proxy.field.palette.length >= 1, `${z.name}: its far rung's field`);
    const A = sc.archipelago;
    assert.ok(A?.field?.nx >= 2 && A.field.h, 'the scene\'s sea bed field');
    assert.ok(A.zones.length >= 1 && A.zones.every((q) => q.box[2] > q.box[0] && q.floor < 0), 'the focus tiles with sea as shelves');
    void F;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the layout: focus tiles under the focus areas, far places on the same lattice, cut round them', () => {
  const R = { ...R0, focus: { ...R0.focus, tile: 600 }, far: { ...R0.far, tile: 3000, cell: 100, minLandShare: 0 } };
  const L = GL.layoutPlaces([0, 0, 6000, 6000], [{ rect: [1000, 1000, 2200, 2200] }], () => 1, R);
  assert.ok(L.focusTiles.length >= 4);
  const area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
  const total = L.focusTiles.reduce((s, r) => s + area(r), 0) + L.farRects.reduce((s, r) => s + area(r), 0);
  assert.ok(Math.abs(total - 36e6) < 1, 'the region covered once');
});

test('offline: the mock never asks the network', async () => {
  const net = new S.Net(R0, fs.mkdtempSync(path.join(os.tmpdir(), 'geo-net-')), () => {}, true);
  await assert.rejects(() => net.get('https://example.invalid/x'), /offline/);
});
