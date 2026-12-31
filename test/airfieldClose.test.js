import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import PAVED from '../src/files/rules/pavedGround.json' with { type: 'json' };
import { AirportsRenderer, AIRPORT_SURFACES, runwayPaint } from '../src/render/airports.js';
import { roadMarkStrips, ROUTE_FILES } from '../src/render/routeProps.js';
import { PBR, PBR_LAYERS } from '../src/render/pbr.js';
import { streetLayer } from '../src/render/worldSurface.js';
import { SURFACES } from '../src/world/gen/terrain/terrain.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';
import { aircraftOf } from '../src/world/transport/air/aircraft.js';
import { wantObjectFile, objectFile } from '../src/render/objectFiles.js';
import { kindGeometry } from '../src/render/routeTraffic.js';
import { lod } from '../src/render/lod.js';
import { FAMILY_OBJECTS } from '../src/render/carBodies.js';
import { airportLayout } from '../src/world/transport/air/layout.js';
import { worldTransitRoutes } from '../src/world/transport/routes/transitRoutes.js';

/**
 * FEAT-302 (WP-CLOSE): the airfield (?project=airfield) close up. Its paved ground (runway, taxiways, apron, stands, the
 * landside road and the terrain's paving) in the material library's scanned asphalt and concrete (assets/textures/, CC0),
 * their markings painted over them, not tiling from afar on the tiers that hex-tile the ground; every vehicle and prop it
 * draws from its library object at its rung of the object's ladder; and the list of what has no library object.
 */
const url = (p) => new URL(`../${p}`, import.meta.url);
const SCENE = JSON.parse(readFileSync(url('public/examples/scenes/airfield/airfield.scene.json'), 'utf8')).scene;
const MANIFEST = JSON.parse(readFileSync(url('assets/textures/manifest.json'), 'utf8'));
const libEntry = (id) => url(`public/library/objects/${id}/entry.json`);
const entry = (id) => JSON.parse(readFileSync(libEntry(id), 'utf8'));
const terrain = SCENE.objects.find((o) => o.type === 'terrain');

test('the airfield’s paved ground in the library’s scanned asphalt and concrete (CC0, kept in the repo), its paint over it', () => {
  // the airport's layers: each a scanned set of the manifest, its licence CC0, its files there
  assert.deepEqual(Object.keys(AIRPORT_SURFACES).sort(), ['apron', 'runway', 'stand', 'taxiway']);
  for (const [k, S] of Object.entries(AIRPORT_SURFACES)) {
    assert.ok(['asphalt', 'concrete'].includes(S.layer), `${k}: ${S.layer}`);
    assert.ok(PBR[S.layer] !== undefined, `${k}: a layer of the library`);
    const M = MANIFEST[S.layer];
    assert.ok(M && /^(ph|acg):/.test(M.src), `${k}: scanned (Poly Haven or ambientCG): ${M?.src}`);
    assert.equal(M.license, 'CC0 1.0');
    for (const f of ['albedo.jpg', 'nh.jpg', 'arm.jpg']) assert.ok(existsSync(url(`assets/textures/${S.layer}/${f}`)), `${S.layer}/${f}`);
    assert.equal(S.scale, 1, 'at the scan’s real size (no stretched texture close up)');
  }
  assert.ok(existsSync(url('assets/textures/LICENSE')), 'the licence file kept with them');
  assert.equal(AIRPORT_SURFACES.runway.layer, 'asphalt');
  assert.equal(AIRPORT_SURFACES.apron.layer, 'concrete');

  // drawn: each paved layer the library's PBR material of its layer, the paint the library's paint over them
  const R = new AirportsRenderer(new THREE.Group());
  R.build({ objectTree: SCENE.objects });
  const mesh = (k) => R.statics.find((o) => o.name === `airport ${k}`);
  for (const [k, S] of Object.entries(AIRPORT_SURFACES)) {
    assert.ok(mesh(k), k);
    assert.equal(mesh(k).material.userData.pbr, S.layer, `${k} drawn in the scanned ${S.layer}`);
  }
  const mark = mesh('mark');
  assert.equal(mark.material.userData.matKind, 'paint');
  const offs = ['apron', 'stand', 'taxiway', 'runway', 'mark'].map((k) => mesh(k).material.polygonOffsetUnits);
  assert.deepEqual(offs, offs.slice().sort((a, b) => b - a), 'each layer over the one below, the paint on top');
  // the paint: white and yellow, both there
  const col = mark.geometry.attributes.color;
  const hexes = new Set();
  for (let i = 0; i < col.count; i++) hexes.add(new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)).getHexString());
  assert.ok(hexes.has(new THREE.Color(PAVED.airport.paint.white).getHexString()) && hexes.has(new THREE.Color(PAVED.airport.paint.yellow).getHexString()));

  // the runway's paint: threshold stripes at both ends, aiming points, the dashed centre line, two side stripes
  const r = worldTransitRoutes({ objectTree: SCENE.objects }).find((q) => q.mode === 'air');
  const AP = airportLayout(r.stops[0], r);
  const rw = AP.runways[0];
  const P = runwayPaint(rw);
  const T = PAVED.airport.runway;
  const C = T.centre;
  const dashes = Math.floor((rw.length - 2 * C.margin + C.gap) / (C.dash + C.gap));
  assert.equal(P.length, 2 * T.threshold.stripes + 4 + dashes + 2);

  // the terrain under it: its asphalt (the runway, the taxiways, the landside road) drawn in the scanned asphalt, its paving
  // (under the apron) in the scanned paving, by worldSurface.js streetLayer from the voxels' colour
  const used = terrain.params.layer.surfaces;
  assert.ok(used.includes('asphalt') && used.includes('paving'));
  const lay = (name) => {
    const c = SURFACES[name].color.map((v) => Math.round(v * 255));
    return streetLayer(PBR.concrete, c[0], c[1], c[2], 1, 0);
  };
  assert.equal(lay('asphalt'), PBR.asphalt);
  assert.equal(lay('paving'), PBR.paving);
  for (const n of ['asphalt', 'paving', 'gravel']) assert.ok(MANIFEST[n]?.license === 'CC0 1.0', `${n} scanned`);

  // the landside road's markings: a dashed centre line, two edge lines inside the road
  const road = terrain.params.layer.routes.find((q) => q.kind === 'road');
  const E = { points: [road.points[0], road.points.at(-1)], width: road.width, lanes: road.lanes };
  const S = roadMarkStrips(E);
  const centre = S.filter((s) => Math.abs(s.a[1] - road.points[0][1]) < 1e-6);
  assert.ok(centre.length > 10, 'dashed');
  const edge = S.filter((s) => Math.abs(Math.abs(s.a[1] - road.points[0][1]) - (road.width / 2 - PAVED.road.edge - PAVED.road.line / 2)) < 1e-6);
  assert.ok(edge.length > 10, 'edge lines both sides');
  assert.equal(centre.length + edge.length, S.length);
});

test('their detail by distance: the scanned asphalt and concrete hex-tiled (no repeat from afar) on every tier that tiles the ground so', () => {
  for (const n of ['asphalt', 'concrete']) assert.equal(PBR_LAYERS[PBR[n]].hex, 2, n);
  // (the shader's test: hexL > 0.5 and uPbrHex × hexL > 0.75; uPbrHex 1 with hex, 0.5 with hexGround)
  for (const tier of ['ultra', 'high', 'medium', 'low']) {
    const Q = QUALITY_PRESETS[tier];
    const u = Q.hex ? 1 : Q.hexGround ? 0.5 : 0;
    assert.ok(u * 2 > 0.75, `${tier}: hex-tiled`);
  }
  assert.ok(QUALITY_PRESETS.ultra.macro && QUALITY_PRESETS.medium.macro, 'the large-scale variation and the far blend');
});

test('every vehicle and prop the airfield draws resolves to its library object, the aircraft at their rung of its ladder', async () => {
  // the props: its placed objects
  for (const o of SCENE.objects.filter((q) => q.type === 'imported')) assert.ok(existsSync(libEntry(o.params.id)), o.params.id);
  // the aircraft its lines fly: the airliner, the detailed helicopter (its medium-resolution object, not the plain one)
  const kinds = [...new Set(SCENE.transport.lines.map((l) => l.vehicle.kind))].sort();
  assert.deepEqual(kinds, ['helicopter', 'plane']);
  assert.equal(aircraftOf('plane').object, 'vehicles/air/airliner');
  assert.equal(aircraftOf('helicopter').object, 'vehicles/air/helicopter-detailed');
  for (const k of kinds) {
    const id = aircraftOf(k).object;
    const E = entry(id);
    assert.ok(E.lod?.levels?.length >= 2 && E.lod.thresholds.length === E.lod.levels.length, `${id}: a ladder`);
    await wantObjectFile(id);
    const F = objectFile(id);
    assert.equal(F.levels.length, E.lod.levels.length + 1);
    // each rung its own geometry, finer nearer
    const tris = F.levels.map((_, lv) => kindGeometry({ object: id }, lv).index.count / 3);
    assert.ok(tris[0] > tris[1] && tris[1] > tris[2], `${id}: ${tris}`);
    // the renderer's rung by its size on the screen: full close up, the middle further, the coarsest far off
    const R = new AirportsRenderer(new THREE.Group());
    const at = (d) => {
      lod.begin([d, 0, 0]);
      return R.levelOf({ id: `${k}-${d}`, kind: k, x: 0, z: 0 }, 0);
    };
    assert.equal(at(20), 0);
    assert.equal(at((F.radius * 858) / ((E.lod.thresholds[0] + E.lod.thresholds[1]) / 2)), 1);
    assert.equal(at(5000), F.levels.length - 1);
    assert.equal(R.meshOf(k, 1).geometry.index.count / 3, tris[1], 'drawn from that rung');
    assert.ok(!R.meshOf(k, 1).userData.plain);
    lod.begin(null);
  }
  // the travellers' cars, the buses, the stations' shelters and boards, the departure boards, the far airport's terminal
  const ids = [FAMILY_OBJECTS.sedan, FAMILY_OBJECTS.bus, ROUTE_FILES.shelter, ROUTE_FILES.station, ROUTE_FILES.sign, PAVED.airport.terminal];
  const board = readFileSync(url('src/render/transit.js'), 'utf8').match(/const BOARD_OBJECT = '([^']+)'/)[1];
  for (const id of [...ids, board]) assert.ok(existsSync(libEntry(id)), id);
  // Eastholm (laid out by its parameters): the library's terminal, not a box
  const R = new AirportsRenderer(new THREE.Group());
  R.build({ objectTree: SCENE.objects });
  assert.ok(R.statics.some((o) => o.name === `object:${PAVED.airport.terminal}`));
  assert.ok(!R.statics.some((o) => o.geometry?.type === 'BoxGeometry'), 'no terminal box');
});

test('what the airfield draws with no library object: listed, each with why', () => {
  const L = PAVED.noObject;
  assert.ok(Array.isArray(L) && L.length >= 4);
  for (const q of L) assert.ok(q.what && q.why, JSON.stringify(q));
  const text = L.map((q) => q.what).join(' | ');
  for (const w of ['runways', 'markings', 'rails', 'dashed line']) assert.ok(text.includes(w), w);
  // the rails: the library has a sleeper but no rail
  assert.ok(existsSync(libEntry('props/rail/sleeper')));
  assert.ok(!existsSync(libEntry('props/rail/rail')));
  // and nothing that resolves is listed
  const resolved = [aircraftOf('plane').object, aircraftOf('helicopter').object, PAVED.airport.terminal, FAMILY_OBJECTS.sedan, FAMILY_OBJECTS.bus, ...SCENE.objects.filter((q) => q.type === 'imported').map((o) => o.params.id)];
  for (const id of resolved) assert.ok(!JSON.stringify(L).includes(id), id);
});
