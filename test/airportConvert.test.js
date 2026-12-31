import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { airportsToConvert, convertAirport, convertSceneAirports, CONVERT } from '../src/world/gen/airport/airportConvert.js';
import { airportLayout } from '../src/world/transport/air/layout.js';
import { decodeLayer } from '../src/world/gen/terrain/terrainLayer.js';

/**
 * A procedural airport converted into objects (FEAT-269, WP-CITY; world/gen/airport/airportConvert.js): its layout
 * its own and flown as before, its runways, taxiways and apron paved ground, its terminal and parking tower placed
 * library objects with their floors, doors and gates as named points, a landside road with a bus stop and a rail link
 * with its station. The airfield scene is converted (Westfield); Eastholm lies beyond its terrain and stays procedural.
 */
const SCENE = JSON.parse(readFileSync(new URL('../public/examples/scenes/airfield/airfield.scene.json', import.meta.url), 'utf8')).scene;
const entry = (id) => JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
const terrainOf = (S) => S.objects.find((o) => o.type === 'terrain');
const airway = (T) => T.params.layer.routes.find((r) => r.kind === 'air');

/** The airfield as it was: Westfield procedural again (its parameters kept, its own layout dropped). */
function procedural() {
  const S = structuredClone(SCENE);
  S.objects = S.objects.filter((o) => !o.airport);
  const T = terrainOf(S);
  const L = T.params.layer;
  L.routes = L.routes.filter((r) => r.kind === 'air');
  const q = airway(T).stops.find((s) => s.id === 'stop-westfield');
  const { custom, object, ...params } = q.layout;
  q.layout = params;
  return S;
}

test('the airfield scene: Westfield converted, its terminal and parking tower placed, its road and rail link with their stops', () => {
  const T = terrainOf(SCENE);
  const q = airway(T).stops.find((s) => s.id === 'stop-westfield');
  assert.ok(q.layout.custom, 'its layout its own');
  assert.equal(q.layout.object, CONVERT.terminal.object, 'its terminal an object');
  assert.deepEqual(airportsToConvert(T), [], 'nothing left to convert on its terrain (Eastholm lies beyond it)');
  const placed = SCENE.objects.filter((o) => o.airport === 'stop-westfield').map((o) => o.params.id);
  assert.deepEqual(placed, [CONVERT.terminal.object, CONVERT.parking.object]);
  const routes = T.params.layer.routes;
  const road = routes.find((r) => r.id === 'westfield-landside');
  const rail = routes.find((r) => r.id === 'westfield-rail');
  assert.equal(road.kind, 'road');
  assert.equal(road.stops[0].kind, 'busStop');
  assert.equal(rail.kind, 'railway');
  assert.equal(rail.stops[0].kind, 'railStation');
});

test('converting: the same as the scene holds; flown as before; paved ground under its runway, taxiways and apron; once only', () => {
  const S = procedural();
  const T = terrainOf(S);
  const before = airportLayout(airway(T).stops.find((s) => s.id === 'stop-westfield'), airway(T));
  assert.deepEqual(airportsToConvert(T).map((a) => a.stop.id), ['stop-westfield']);
  const out = convertAirport(T, airway(T).id, 'stop-westfield');
  const after = airportLayout(airway(out.terrain).stops.find((s) => s.id === 'stop-westfield'), airway(out.terrain));
  assert.ok(Math.abs(after.heading - before.heading) < 1e-9, 'its heading');
  assert.deepEqual(after.place, before.place, 'its place');
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);
  assert.equal(after.layout.custom.gates.length, before.layout.gates?.length ?? after.layout.custom.gates.length);
  // the scene's own objects and stops are what converting gives
  const scene = SCENE.objects.filter((o) => o.airport);
  assert.deepEqual(out.objects.map((o) => [o.params.id, o.x, o.z, o.rotation]), scene.map((o) => [o.params.id, o.x, o.z, o.rotation]));
  // paved under the runway's middle and the apron's
  const D = decodeLayer(out.terrain.params.layer);
  const at = (x, z) => D.surfaces[-1 + D.surf[Math.floor((x - D.x0) / D.cell) + D.nx * Math.floor((z - D.z0) / D.cell)]];
  const [px, pz] = after.place;
  const h = after.heading;
  const W = ([u, v]) => [px + u * Math.cos(h) + v * Math.sin(h), pz + u * Math.sin(h) - v * Math.cos(h)];
  const r = after.layout.custom.runways[0];
  const mid = W([(r.start[0] + r.end[0]) / 2, (r.start[1] + r.end[1]) / 2]);
  assert.equal(at(mid[0], mid[1]), CONVERT.surfaces.runway, 'the runway paved');
  const apron = after.layout.custom.apron;
  const am = W([(apron[0][0] + apron[1][0]) / 2, (apron[0][1] + apron[2][1]) / 2]);
  assert.ok([CONVERT.surfaces.apron, CONVERT.surfaces.taxiway].includes(at(am[0], am[1])), 'the apron paved');
  const b = before.layout.custom ?? before.layout;
  if (b.runways) assert.ok(near(b.runways[0].start, r.start) && near(b.runways[0].end, r.end), 'its runway where it was');
  // once only
  const S2 = structuredClone(SCENE);
  assert.deepEqual(convertSceneAirports(S2), [], 'a converted airport is not converted again');
  const S3 = procedural();
  assert.deepEqual(convertSceneAirports(S3), ['Westfield']);
  assert.equal(S3.objects.filter((o) => o.airport).length, 2);
});

test('the terminal and the parking tower: walkable floors, doors and gates as named points', () => {
  const E = entry(CONVERT.terminal.object);
  const P = E.layout.points;
  const of = (t) => Object.values(P).filter((p) => p.type === t).length;
  assert.ok(of('gate') >= 6, 'its gates');
  assert.ok(Object.keys(P).some((k) => k.startsWith('door')), 'its doors');
  assert.ok(Object.keys(P).some((k) => k.startsWith('checkin')), 'its check-in desks');
  assert.ok(Object.keys(P).some((k) => k.startsWith('shop')), 'its shops');
  assert.ok(Object.values(E.layout.boxes).some((b) => b.type === 'floor'), 'its floors');
  for (const p of Object.values(P)) assert.equal(p.at.length, 3);
  const K = entry(CONVERT.parking.object);
  assert.ok(Object.values(K.layout.boxes).filter((b) => b.type === 'floor').length >= 5, 'its decks');
  assert.ok(Object.values(K.layout.boxes).some((b) => b.type === 'ramp'), 'its ramps');
  assert.ok(K.layout.points.entry && K.layout.points.exit, 'its way in and out');
});
