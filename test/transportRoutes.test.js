import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRoute, emptyLayer, encodeLayer, decodeLayer, applyStroke, ROUTE_KINDS } from '../src/world/gen/terrain/terrainLayer.js';
import { routeNet } from '../src/world/transport/routes/routeNet.js';
import { addLine, placeStation } from '../src/editor/transitTools.js';
import { makeService, stepService } from '../src/world/transport/routes/service.js';
import { MODE_OF_KIND, routeStops, snapToRoute, stopPlace, addStop, stationsOf, pointAt, nearestOn, polyline, normalizeStop } from '../src/world/transport/routes/routes.js';

/**
 * The one route record (FEAT-236 SR2, FEAT-238 RT1; world/transport/routes/routes.js): every kind's mode, vehicles and stops;
 * old records read into it; stations snapped onto a route keep their names and places through save and load.
 */
const ground = () => 0;

test('one record for every kind: its mode, its vehicles, its stops; sea and air routes are kinds of the list', () => {
  assert.ok(ROUTE_KINDS.includes('sea') && ROUTE_KINDS.includes('air'));
  const rail = normalizeRoute({ kind: 'railway', name: 'Coast line', points: [[0, 0], [100, 0]] });
  assert.equal(rail.mode, 'rail');
  assert.deepEqual(rail.vehicles, ['train']);
  assert.deepEqual(rail.stops, []);
  const sea = normalizeRoute({ kind: 'sea', name: 'Ferry', points: [[0, 0], [400, 0]], vehicles: ['ferry', 'bus', 'boat'] });
  assert.equal(sea.mode, 'sea');
  assert.deepEqual(sea.vehicles, ['ferry', 'boat'], 'only the kinds its mode takes');
  const air = normalizeRoute({ kind: 'air', points: [[0, 0], [9000, 0]] });
  assert.equal(air.mode, 'air');
  assert.equal(air.altitude, 900);
  assert.equal(air.name, 'Air 1');
  const road = normalizeRoute({ kind: 'road', points: [[0, 0], [1, 1]] });
  assert.equal(road.mode, 'road');
  assert.deepEqual(road.vehicles, ['bus']);
  for (const k of ROUTE_KINDS) assert.ok(MODE_OF_KIND[k], k);
});

test('an old record (saved before the transport fields) reads into the new shape; its old station becomes stops at its ends', () => {
  const old = { id: 'route-main', name: 'Main', kind: 'highway', points: [[0, 0], [60, 0], [60, 80]], width: 10, station: 'bus' };
  const r = normalizeRoute(old);
  assert.equal(r.kind, 'road');
  assert.equal(r.mode, 'road');
  assert.deepEqual(r.stops, [], 'nothing written into it');
  const st = routeStops(r);
  assert.deepEqual(st.map((q) => [q.kind, q.s]), [['busStop', 0], ['busStop', 140]]);
  assert.ok(st.every((q) => q.legacy));
  // (the old route-net station still there, no stop drawn twice)
  const net = routeNet([old]);
  assert.equal(net.stations.length, 2);
  // a layer saved before: decoded, every route in the new shape
  const D = emptyLayer({ width: 200, depth: 200 });
  D.routes.push(old);
  const L = encodeLayer(D);
  const back = decodeLayer(JSON.parse(JSON.stringify(L)));
  assert.equal(back.routes[0].mode, 'road');
  assert.deepEqual(back.routes[0].stops, []);
});

test('the geometry along a route: a point s m along it, its left, the nearest point to a place', () => {
  const r = normalizeRoute({ kind: 'railway', points: [[0, 0], [100, 0], [100, 50]] });
  assert.equal(polyline(r).length, 150);
  const p = pointAt(r, 120, 2);
  assert.ok(Math.abs(p.x - 102) < 1e-9 && Math.abs(p.z - 20) < 1e-9, 'heading +z (south): its left is +x (east)');
  const q = nearestOn(r, 30, -4);
  assert.deepEqual([q.s, q.lat], [30, 4], 'north of an eastward line: its left');
  const back = pointAt(r, q.s, q.lat);
  assert.ok(Math.abs(back.x - 30) < 1e-9 && Math.abs(back.z + 4) < 1e-9);
  const loop = normalizeRoute({ kind: 'sea', loop: true, points: [[0, 0], [100, 0], [100, 100]] });
  assert.ok(Math.abs(polyline(loop).length - (200 + Math.hypot(100, 100))) < 1e-9, 'a loop closed');
  assert.ok(Math.abs(pointAt(loop, polyline(loop).length + 10).x - 10) < 1e-9, 'round again');
});

test('a station snaps to the nearest route of its mode within reach, keeps its name, and goes with the route through save, load and laying it again', () => {
  const D = emptyLayer({ width: 300, depth: 300 });
  applyStroke(D, { tool: 'route', kind: 'road', name: 'High Street', points: [[-100, 0], [100, 0]], width: 8 }, ground);
  applyStroke(D, { tool: 'route', kind: 'railway', name: 'Coast line', points: [[-100, 40], [100, 40]] }, ground);
  // a click 5 m off the road's edge, near the railway too but nearer the road
  const hit = snapToRoute(D.routes, 20, 9);
  assert.equal(hit.route.name, 'High Street');
  assert.equal(hit.s, 120);
  assert.equal(snapToRoute(D.routes, 20, 9, 6, 'rail')?.route.name ?? null, null, 'out of the railway’s reach');
  assert.equal(snapToRoute(D.routes, 20, 35, 6, 'rail').route.name, 'Coast line');
  assert.equal(snapToRoute(D.routes, 20, 90), null, 'too far from any');
  const k = D.routes.indexOf(hit.route);
  D.routes[k] = addStop(hit.route, { name: 'Market Square', kind: 'busStop', s: hit.s, lat: hit.lat, dwell: 25 });
  D.routes[k] = addStop(D.routes[k], { name: 'Town Hall', s: 30 });
  const r = D.routes[k];
  assert.deepEqual(r.stops.map((q) => [q.name, q.kind, q.s, q.dwell]), [['Town Hall', 'busStop', 30, 20], ['Market Square', 'busStop', 120, 25]]);
  assert.ok(Math.abs(hit.lat + 7) < 1e-9, 'south of an eastward road: its right, kept within the platform’s edge (half width + 3)');
  // saved and loaded: the names, ids and places kept
  const back = decodeLayer(JSON.parse(JSON.stringify(encodeLayer(D))));
  const rb = back.routes.find((q) => q.name === 'High Street');
  assert.deepEqual(rb.stops, r.stops);
  const at = stopPlace(rb, rb.stops[1]);
  assert.deepEqual([at.x, at.z], [20, 7]);
  // the scene's stations by id, with their routes
  const S = stationsOf(back.routes);
  assert.equal(S.get(r.stops[1].id).stop.name, 'Market Square');
  assert.equal(S.get(r.stops[1].id).route.name, 'High Street');
  // laid again (its line drawn anew, shorter): its stations kept, clamped onto it
  applyStroke(back, { tool: 'route', kind: 'road', name: 'High Street', points: [[-100, 0], [0, 0]], width: 8 }, ground);
  const again = back.routes.find((q) => q.name === 'High Street');
  assert.deepEqual(again.stops.map((q) => [q.name, q.s]), [['Town Hall', 30], ['Market Square', 100]]);
  // the route net draws them as stops (a bus stop, at the route's node nearest)
  const net = routeNet(back.routes);
  assert.deepEqual(net.stations.map((q) => [q.name, q.kind]).sort(), [['Market Square', 'bus'], ['Town Hall', 'bus']]);
});

test('a stop kept clean: its kind one of its mode, its platforms and dwell in range, a sea route’s and an air route’s stops', () => {
  const sea = normalizeRoute({ kind: 'sea', points: [[0, 0], [500, 0]], stops: [{ name: 'North pier', kind: 'pier', s: 0 }, { name: 'Harbour', kind: 'busStop', s: 900, platforms: 99 }] });
  assert.deepEqual(sea.stops.map((q) => [q.name, q.kind, q.s, q.platforms]), [['North pier', 'pier', 0, 1], ['Harbour', 'pier', 500, 64]]);
  const air = normalizeRoute({ kind: 'air', points: [[0, 0], [20000, 0]], stops: [{ name: 'Gatwick', kind: 'airport', s: 0, platforms: 12 }] });
  assert.equal(air.stops[0].kind, 'airport');
  assert.equal(air.stops[0].platforms, 12, 'an airport’s gates');
  assert.equal(normalizeStop({}, 2).name, 'Bus stop 3');
  // two stops of one id: the second gets its own
  const dup = normalizeRoute({ kind: 'road', points: [[0, 0], [100, 0]], stops: [{ id: 'a', name: 'A', s: 10 }, { id: 'a', name: 'B', s: 20 }] });
  assert.notEqual(dup.stops[0].id, dup.stops[1].id);
  // a sea or an air route changes no ground
  const D = emptyLayer({ width: 100, depth: 100 });
  applyStroke(D, { tool: 'route', kind: 'sea', points: [[-40, 0], [40, 0]] }, () => 0);
  assert.ok(D.dh.every((v) => v === 0) && D.surf.every((v) => !v));
  assert.equal(D.routes[0].mode, 'sea');
  assert.equal(routeNet(D.routes).edges.length, 0, 'no way for the cars');
});

test('the Station tool’s line: through a route’s stations in their order, its timetable, saved with the scene and run', () => {
  let r = normalizeRoute({ kind: 'railway', name: 'Metro 1', points: [[0, 0], [3000, 0]] });
  r = addStop(r, { name: 'Central', kind: 'metroStation', s: 0 });
  r = addStop(r, { name: 'Docks', kind: 'metroStation', s: 3000 });
  r = addStop(r, { name: 'Museum', kind: 'metroStation', s: 1400 });
  const scene = { objects: [] };
  assert.equal(addLine(scene, [r], 'nope'), null);
  const line = addLine(scene, [r], r.id, { vehicle: 'metro', every: 4, first: '06:00', last: '23:56', capacity: 900 });
  assert.deepEqual(line.stops.map((q) => q.station), r.stops.map((q) => q.id), 'in their order along it');
  assert.equal(line.name, 'Metro 1 line');
  assert.deepEqual(line.vehicle, { kind: 'metro', capacity: 900, speed: 16 });
  assert.equal(scene.transport.lines.length, 1);
  const back = JSON.parse(JSON.stringify(scene));
  const svc = makeService({ routes: [r], transport: back.transport, t: 6 * 3600 - 60 });
  stepService(svc, 30 * 60);
  assert.ok(svc.log.filter((e) => e.what === 'arrive' && e.station === r.stops[2].id).length >= 5, 'metros in at Docks');
  // an old route's station at its ends: a line through them too
  const old = normalizeRoute({ kind: 'road', name: 'Old road', station: 'bus', points: [[0, 0], [500, 0]] });
  assert.equal(addLine(scene, [old], old.id).stops.length, 2);
});

test('the Station tool: a click beside a route puts a named station on it, one undo step; far from any, nothing', () => {
  const D = emptyLayer({ width: 200, depth: 200 });
  applyStroke(D, { tool: 'route', kind: 'railway', name: 'Coast line', points: [[-90, 0], [90, 0]] }, ground);
  const ob = { type: 'terrain', params: { width: 200, depth: 200, layer: encodeLayer(D) } };
  const scene = { objects: [ob] };
  let snaps = 0, built = 0, said = '';
  const tm = {
    ed: { ctx: { scene }, snapshot: () => snaps++, rebuild: () => built++ },
    cur: () => ({ ob, p: ob.params }),
    hint: (t) => (said = t),
    refresh: () => {},
    station: { kind: 'railStation', name: 'Seaview', platforms: 2, dwell: 40, pick: 0, stop: 0, line: {} },
  };
  assert.equal(placeStation(tm, [10, 40]), null);
  assert.match(said, /No route near/);
  assert.equal(snaps, 0);
  const q = placeStation(tm, [10, 3]);
  assert.equal(q.name, 'Seaview');
  assert.equal(q.kind, 'railStation');
  assert.equal(q.s, 100);
  assert.equal(snaps, 1);
  assert.equal(built, 1);
  // (a bus stop asked for on a railway: the railway's own kind; its name made)
  tm.station.kind = 'busStop';
  const q2 = placeStation(tm, [-50, -1]);
  assert.equal(q2.kind, 'railStation');
  assert.match(q2.name, /Coast line railway station 2/);
  const kept = decodeLayer(ob.params.layer).routes[0].stops;
  assert.deepEqual(kept.map((x) => x.name), [q2.name, 'Seaview'], 'in the terrain’s layer, in order along the route');
});
