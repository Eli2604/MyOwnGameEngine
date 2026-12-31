import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop, stopPlace, polyline, pointAt } from '../src/world/transport/routes/routes.js';
import { seaStopAt, shoreHeading, SEA_STOPS } from '../src/world/transport/sea/seaStops.js';
import { planViaRoute } from '../src/world/transport/sea/drawnRoute.js';
import { makeRoute } from '../src/world/transport/sea/route.js';
import { makeService, stepService, serviceVehicles, boardAt } from '../src/world/transport/routes/service.js';
import { voyageRiders, voyageEta } from '../src/world/transport/routes/voyageLine.js';
import { departures } from '../src/world/transport/routes/routing.js';
import { boardText } from '../src/world/transport/routes/boards.js';
import { ferryVoyages, ferryLaunch } from '../src/world/transport/routes/ferryVoyages.js';
import { isFerryLine, ferryAfloat } from '../src/world/transport/routes/ferryAfloat.js';
import { hhmm } from '../src/world/transport/routes/schedule.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { yearSeconds } from '../src/sim/clock.js';
import { makeVoyageService, attachVoyages, stepVoyages } from '../src/world/transport/sea/voyages.js';

/**
 * WP-SEASTOP (FEAT-236): stops on a drawn sea route with their moor point and heading (the 🚏 Station tool's
 * seaStopAt); the sea planner filling the way between stops where none was drawn (the service's legs, the voyages'
 * planViaRoute); a boat line too big for the 7 m launch sailed by the 40 m ferry; the line's passengers aboard the
 * voyages' boats; a late boat's expected time on the boards.
 */
const H = 3600;

// (a coast: land north of z = 20 (a quay along it), the sea south of it 6 m deep; an island 200 m across at x 300..500, z 80..160)
const island = (x, z) => x > 300 && x < 500 && z > 80 && z < 160;
const depthAt = (x, z) => (z <= 20 || island(x, z) ? -2 : 6);

const seaRoute = (id, points, extra = {}) => normalizeRoute({ id, kind: 'sea', name: id, points, vessel: 'motor', ...extra });

test('a stop on a sea route: its moor point the water alongside the quay clicked, its heading along the shore', () => {
  const r = seaRoute('harbour', [[0, 50], [400, 50]]);
  // (a click on the quay, 32 m off the line: within the sea routes' reach)
  assert.ok(50 - 18 < SEA_STOPS.reach + r.width / 2);
  const q = seaStopAt(r, [100, 18], depthAt);
  assert.ok(q.moor[1] > 20 && q.moor[1] < 24, `moored alongside the quay: ${q.moor}`);
  assert.ok(Math.abs(q.moor[0] - 100) < 4);
  assert.ok(q.moved > 0, 'moved off the land');
  assert.ok(Math.abs(q.heading) < 0.05, `along the shore, the route's way: ${q.heading}`);
  assert.ok(q.lat > 20, 'to the route\'s left (north, −z… here the quay side)');
  // (its place kept relative to the route: stopPlace gives the moor point back, its heading the stop's)
  const R = addStop(r, { id: 'pier-a', name: 'Pier A', kind: 'pier', s: q.s, lat: q.lat, heading: q.heading });
  const P = stopPlace(R, R.stops[0]);
  assert.ok(Math.hypot(P.x - q.moor[0], P.z - q.moor[1]) < 0.01);
  assert.equal(P.heading, q.heading);
  // (kept with the terrain: saved and read back (the layer's route record), moved with its route)
  const D = { routes: [normalizeRoute(JSON.parse(JSON.stringify(R)))] };
  const back = D.routes[0].stops[0];
  assert.equal(back.heading, R.stops[0].heading);
  const moved = { ...D.routes[0], points: D.routes[0].points.map(([x, z]) => [x + 1000, z + 10]) };
  const P2 = stopPlace(moved, back);
  assert.ok(Math.hypot(P2.x - (P.x + 1000), P2.z - (P.z + 10)) < 0.01, 'its moor point moves with its route');
  // (the route drawn the other way: the boat lies along the shore the route's way, heading π)
  const rb = seaRoute('back', [[400, 50], [0, 50]]);
  const qb = seaStopAt(rb, [100, 18], depthAt);
  assert.ok(Math.abs(Math.abs(qb.heading) - Math.PI) < 0.05, `${qb.heading}`);
  // (in open water, no shore near: kept where clicked, along the route)
  const qo = seaStopAt(seaRoute('open', [[0, 300], [400, 300]]), [100, 310], depthAt);
  assert.deepEqual(qo.moor, [100, 310]);
  assert.equal(qo.heading, 0);
  assert.equal(shoreHeading([100, 310], depthAt, 0.7), 0.7);
  // (a road stop has no heading of its own)
  const road = addStop(normalizeRoute({ id: 'rd', kind: 'road', name: 'Rd', points: [[0, 0], [100, 0]] }), { name: 'S', s: 10, heading: 1 });
  assert.equal(road.stops[0].heading, undefined);
});

/** Two harbours each with a short drawn sea route, the island between them: no way drawn from one to the other. */
function twoHarbours(vehicle = { kind: 'ferry' }, extra = {}) {
  let a = seaRoute('west', [[100, 50], [250, 50]]);
  let b = seaRoute('east', [[550, 190], [700, 190]]);
  a = addStop(a, { id: 'pier-w', name: 'West pier', kind: 'pier', s: 0, dwell: 60 });
  a = addStop(a, { id: 'pier-m', name: 'Mid pier', kind: 'pier', s: 150, dwell: 60 });
  b = addStop(b, { id: 'pier-e', name: 'East pier', kind: 'pier', s: 150, dwell: 60 });
  const line = { id: 'isle', name: 'Isle line', mode: 'sea', vehicle, stops: ['pier-w', 'pier-m', 'pier-e'], pattern: 'there-and-back', schedules: [{ every: 60, first: '10:00', last: '12:00' }], ...extra };
  return { routes: [a, b], transport: { lines: [line] } };
}

const overLand = (pts, step = 1) => {
  let bad = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    for (let j = 0; j <= n; j++) if (depthAt(a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n) <= 0) bad++;
  }
  return bad;
};

test('the way between stops where none was drawn: the service\'s legs planned round the island, the drawn one followed', () => {
  const T = twoHarbours();
  // (no sea given: straight across, as before)
  const flat = makeService({ ...T, t: 9 * H });
  const straight = flat.lines[0].legs[0][1].path.points;
  assert.equal(straight.length, 2);
  assert.ok(overLand(straight) > 0, 'the straight way crosses the island');
  // (the world's sea: planned round it)
  const svc = makeService({ ...T, t: 9 * H, depthAt, box: [0, 0, 1000, 1000] });
  const L = svc.lines[0];
  const leg = L.legs[0][1];
  assert.ok(leg.path.points.length > 2);
  assert.equal(overLand(leg.path.points), 0, 'over water only');
  assert.ok(leg.len > Math.hypot(700 - 250, 190 - 50), 'longer than across');
  assert.ok(leg.run >= flat.lines[0].legs[0][1].run, 'and its scheduled run with it');
  // (the drawn leg between two stops of one route: its line)
  assert.deepEqual(L.legs[0][0].path.points.map((p) => p.map(Math.round)), [[100, 50], [250, 50]]);
  // (kept: a service made again plans nothing new)
  const again = makeService({ ...T, t: 9 * H, depthAt, box: [0, 0, 1000, 1000], ways: svc.ways });
  assert.equal(again.ways.size, svc.ways.size);
  // (a leg out of the world's box (a region's line from place to place) is not planned)
  const out = makeService({ ...T, t: 9 * H, depthAt, box: [0, 0, 600, 600] });
  assert.equal(out.lines[0].legs[0][1].path.points.length, 2);
});

test('a moor point off the line: the service\'s station there, its leg from it along the route to the next one', () => {
  let r = seaRoute('harbour', [[0, 50], [400, 50]]);
  const q = seaStopAt(r, [100, 18], depthAt);
  r = addStop(r, { id: 'quay', name: 'Quay', kind: 'port', s: q.s, lat: q.lat, heading: q.heading });
  r = addStop(r, { id: 'buoy', name: 'Buoy', kind: 'anchorage', s: 380 });
  const svc = makeService({ routes: [r], transport: { lines: [{ id: 'l', name: 'L', mode: 'sea', vehicle: { kind: 'ferry' }, stops: ['quay', 'buoy'], schedules: [{ times: ['10:00'] }] }] }, t: 9 * H });
  const st = svc.lines[0].st[0];
  assert.ok(Math.hypot(st.x - q.moor[0], st.z - q.moor[1]) < 0.01, 'at its moor point');
  assert.equal(st.heading, q.heading);
  const pts = svc.lines[0].legs[0][0].path.points;
  assert.ok(Math.hypot(pts[0][0] - q.moor[0], pts[0][1] - q.moor[1]) < 0.01, 'from the moor point');
  assert.ok(Math.abs(pts[1][1] - 50) < 0.01, 'out to the route\'s line');
});

test('the voyages\' boats on stops of several routes: each leg along its drawn route, the planner\'s between them', () => {
  const T = twoHarbours({ kind: 'boat' });
  const F = ferryVoyages(T);
  assert.equal(F.specs.length, 2);
  const spec = F.specs[0];
  assert.equal(spec.seaRoute, undefined);
  assert.deepEqual(spec.route.stops.map((s) => s.station), ['pier-w', 'pier-m', 'pier-e', 'pier-m']);
  assert.deepEqual(spec.route.via.map((r) => r?.id ?? null), ['west', null, null, 'west']);
  const route = makeRoute(spec.route);
  route.via = spec.route.via;
  planViaRoute(route, depthAt, { depth: 0.6 });
  assert.equal(route.legs.length, 4);
  assert.ok(route.legs.every((l) => !l.failed));
  for (const l of route.legs) assert.equal(overLand(l.pts), 0, 'over water');
  // (the drawn leg: on its line; the planned one: round the island)
  assert.ok(route.legs[0].pts.every((p) => Math.abs(p[1] - 50) < 1));
  assert.ok(route.legs[1].length > Math.hypot(450, 140));
});

test('a ferry line\'s boat bigger than the launch: the 40 m ferry, a boat line too big for the launch the ferry\'s', () => {
  const L = ferryLaunch();
  assert.equal(L.boat.length, 7);
  assert.ok(L.places >= 1 && L.boat.places === undefined, 'its places not a boat param');
  const T = twoHarbours({ kind: 'ferry' });
  assert.ok(isFerryLine(T.transport.lines[0]));
  assert.equal(ferryVoyages(T).specs.length, 0, 'a ferry line: the 40 m ferry afloat, not the launches');
  assert.equal(ferryAfloat().length, 40);
  const small = twoHarbours({ kind: 'boat', capacity: L.places });
  assert.ok(!isFerryLine(small.transport.lines[0]));
  assert.equal(ferryVoyages(small).specs.length, 2, 'as many as the launch takes: the launches');
  const big = twoHarbours({ kind: 'boat', capacity: L.places + 30 });
  assert.ok(isFerryLine(big.transport.lines[0]), 'more than a launch takes: a ferry\'s');
  assert.equal(ferryVoyages(big).specs.length, 0);
  // (the service runs it, two ferries there and back, drawn as the library's ferry)
  const svc = makeService({ ...big, t: 9.9 * H });
  assert.equal(svc.lines[0].fleet, 2);
  stepService(svc, 20 * 60);
  const V = serviceVehicles(svc);
  assert.ok(V.length >= 1);
  assert.ok(V.every((v) => v.kind === 'boat' && v.look === 'ferry'));
});

/** A launch line between two piers 600 m apart, its passengers 60 an hour. */
function launchLine() {
  let r = seaRoute('sound', [[0, 300], [600, 300]]);
  r = addStop(r, { id: 'pier-v', name: 'Village pier', kind: 'pier', s: 0, dwell: 60 });
  r = addStop(r, { id: 'pier-i', name: 'Island pier', kind: 'pier', s: 600, dwell: 60 });
  return { routes: [r], transport: { lines: [{ id: 'ferry', name: 'Sound launch', mode: 'sea', vehicle: { kind: 'boat' }, stops: ['pier-v', 'pier-i'], pattern: 'there-and-back', demand: 60, schedules: [{ every: 60, first: '10:00', last: '13:00' }] }] } };
}

test('the line\'s passengers aboard the voyages\' boats: on where they lie, off at their station', () => {
  const T = launchLine();
  const F = ferryVoyages(T);
  const svc = makeService({ ...T, t: 9.5 * H, voyageLines: F.lines });
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0, time: 9.5, year: 2026 } });
  const vs = makeVoyageService(F.specs, { depthAt: () => 30 });
  attachVoyages(sim, vs, 'elsewhere', [5000, 0, 5000]);
  svc.voyageBoats = vs.voyages;
  svc.voyageRate = 1;
  let most = 0;
  for (let k = 0; k < (110 * 60) / 0.5; k++) {
    stepVoyages(sim, 0.5);
    stepService(svc, 0.5);
    svc.voyageT = vs.t;
    voyageRiders(svc);
    for (const v of serviceVehicles(svc)) most = Math.max(most, v.load);
  }
  const cap = svc.lines[0].line.vehicle.capacity;
  assert.ok(svc.stats.boarded > 0, 'boarded');
  assert.ok(svc.stats.alighted > 0, 'and off at the other pier');
  assert.ok(most > 0 && most <= cap, `aboard ${most}, its places ${cap}`);
  const arr = svc.log.filter((e) => e.what === 'arrive' && e.voyage);
  assert.ok(arr.some((e) => e.station === 'pier-i' && e.off > 0), JSON.stringify(arr.slice(0, 6)));
  // (each rider got on going the boat's way: none still aboard for the pier it lies at)
  for (const V of vs.voyages) {
    const B = svc.voyageRiders.get(V.id);
    const at = V.phase === 'underway' ? null : V.route.stops[V.stop].station;
    if (at) assert.ok(B.riders.every((p) => svc.lines[0].st[p.to].id !== at));
  }
});

test('a late boat\'s expected time on the boards, as the trains\'', () => {
  const T = launchLine();
  const svc = makeService({ ...T, t: 9 * H + 50 * 60, voyageLines: ['ferry'] });
  const stops = [{ station: 'pier-v', p: [0, 300], stay: 60 }, { station: 'pier-i', p: [600, 300], stay: 60 }];
  // (one boat lying at the island pier with its 10:00; the other still 3 km out from the village pier at 3.2 m/s)
  const lying = { id: 'b', line: 'ferry', phase: 'aboard', stop: 1, slot: 10 * H, until: 0, cruise: 3.2, pos: [600, 300], route: { stops, legs: [{ length: 600 }, { length: 6000 }] } };
  const late = { id: 'a', line: 'ferry', phase: 'underway', stop: 1, leg: 1, s: 0, cruise: 3.2, pos: [600, 300], route: { stops, legs: [{ length: 600 }, { length: 3000 }] } };
  svc.voyageBoats = [lying, late];
  svc.voyageRate = 1;
  svc.voyageT = 0;
  assert.equal(voyageEta(svc, lying, 'pier-i'), 0);
  assert.ok(Math.abs(voyageEta(svc, late, 'pier-v') - 3000 / 3.2) < 1e-6);
  const v = boardAt(svc, 'pier-v')[0];
  assert.equal(hhmm(v.time), '10:00');
  const due = 9 * H + 50 * 60 + 3000 / 3.2 + 60;
  assert.ok(Math.abs(v.expected - due) < 1e-6, `expected ${hhmm(v.expected)}`);
  const D = departures(svc, 'pier-v')[0];
  assert.equal(D.delay, Math.round((due - 10 * H) / 60));
  assert.equal(D.expected, hhmm(due));
  assert.equal(boardText({ name: 'Village pier', rows: [D] }, svc.t).rows[0].status, `+${D.delay} min`);
  // (the boat lying there with its slot: on time)
  assert.equal(departures(svc, 'pier-i')[0].delay, 0);
  // (the late one's trip kept on the board past its time, while the boat is still to come)
  stepService(svc, 15 * 60);
  const after = boardAt(svc, 'pier-v');
  assert.equal(hhmm(after[0].time), '10:00', 'still shown, late');
  // (on time again: the boat in, the board as scheduled)
  const svc2 = makeService({ ...T, t: 9 * H + 50 * 60, voyageLines: ['ferry'] });
  svc2.voyageBoats = [lying, { ...late, route: { stops, legs: [{ length: 600 }, { length: 600 }] } }];
  svc2.voyageRate = 1;
  svc2.voyageT = 0;
  assert.equal(departures(svc2, 'pier-v')[0].delay, 0);
  void polyline, pointAt;
});

test('a line\'s boat in late leaves for the slot it missed, at the time the boards expected it', () => {
  const T = launchLine();
  const F = ferryVoyages(T);
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0, time: 9 + 50 / 60, year: 2026 } });
  // (the service's clock the voyages': seconds since the year's first midnight)
  const day = yearSeconds(sim.weather) - (9 * H + 50 * 60);
  const svc = makeService({ ...T, t: day + 9 * H + 50 * 60, voyageLines: F.lines });
  const vs = makeVoyageService(F.specs, { depthAt: () => 30 });
  attachVoyages(sim, vs, 'elsewhere', [5000, 0, 5000]);
  // (the first boat crawls: it leaves the village at 10:00 and is not at the island before its 11:00; the second, in at
  // the village by 10:04 and away at its 11:00, comes to the island after 11:00 and takes the slot the first missed)
  const [A, B] = vs.voyages;
  A.cruise = 0.1;
  svc.voyageBoats = vs.voyages;
  svc.voyageRate = 1;
  let seen = null;
  const step = () => {
    stepVoyages(sim, 0.5);
    stepService(svc, 0.5);
    svc.voyageT = vs.t;
    voyageRiders(svc);
  };
  while (svc.t < day + 10 * H + 50 * 60) step();
  seen = boardAt(svc, 'pier-i')[0];
  assert.equal(hhmm(seen.time), '11:00');
  assert.ok(seen.expected > day + 11 * H + 120, `expected late: ${hhmm(seen.expected)}`);
  assert.ok(departures(svc, 'pier-i')[0].delay >= 3, 'shown late on the board');
  while (svc.t < day + 11 * H + 15 * 60) step();
  const left = B.log.filter((q) => q.what === 'timetable' && q.stop === 'Island pier').at(-1);
  assert.equal(left?.due, '11:00', JSON.stringify(B.log.map((q) => [q.what, q.stop, q.due])));
  assert.ok(left.late > 120, 'late');
  const at = left.t - vs.t + svc.t;
  assert.ok(Math.abs(at - seen.expected) < 30, `left ${hhmm(at)}, expected ${hhmm(seen.expected)}`);
  void A;
});

test('the 🚏 Station tool on a sea route: a click on the quay puts a pier there, moored alongside, one undo step', async () => {
  const { emptyLayer, encodeLayer, decodeLayer } = await import('../src/world/gen/terrain/terrainLayer.js');
  const { placeStation } = await import('../src/editor/transitTools.js');
  const D = emptyLayer({ width: 200, depth: 200 });
  D.routes = [seaRoute('harbour', [[-90, 50], [90, 50]])];
  const ob = { type: 'terrain', params: { width: 200, depth: 200, layer: encodeLayer(D) } };
  const scene = { objects: [ob] };
  let snaps = 0, said = '';
  const tm = {
    ed: { ctx: { scene }, snapshot: () => snaps++, rebuild: () => {} },
    cur: () => ({ ob, p: ob.params }),
    hint: (t) => (said = t),
    refresh: () => {},
    sea: { depthAt: () => depthAt },
    station: { kind: 'pier', name: 'Quay pier', platforms: 1, dwell: 60, pick: 0, stop: 0, line: {} },
  };
  // (32 m off the line, on the quay: beyond a road's 8 m, within a sea route's reach)
  const q = placeStation(tm, [10, 18]);
  assert.ok(q, said);
  assert.equal(snaps, 1);
  assert.equal(q.kind, 'pier');
  assert.match(said, /moored at/);
  const kept = decodeLayer(ob.params.layer).routes[0];
  const P = stopPlace(kept, kept.stops[0]);
  assert.ok(P.z > 20 && P.z < 24, `alongside the quay: ${P.x}, ${P.z}`);
  assert.ok(Math.abs(P.heading) < 0.05);
  // (too far from it: nothing)
  assert.equal(placeStation(tm, [10, -60]), null);
  assert.match(said, /No route near/);
});
