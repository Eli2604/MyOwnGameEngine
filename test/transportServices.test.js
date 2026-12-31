import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop, polyline } from '../src/world/transport/routes/routes.js';
import { calendarFirstWeekday, firstWeekdayOf, dayKindOf, hhmm } from '../src/world/transport/routes/schedule.js';
import { makeService, stepService, serviceVehicles, boardAt } from '../src/world/transport/routes/service.js';
import { routeNetwork, networkWay } from '../src/world/transport/routes/network.js';
import { timetableBus, busTimetableOf, nextBusAt, busDue } from '../src/world/transport/routes/cityBus.js';
import { ferryVoyages, ferryLaunch } from '../src/world/transport/routes/ferryVoyages.js';
import { boardPlaces, boardText, boardTuning } from '../src/world/transport/routes/boards.js';
import { stationBoards } from '../src/world/transport/routes/routing.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { makeVoyageService, attachVoyages, stepVoyages, voyageLog, nextDeparture } from '../src/world/transport/sea/voyages.js';
import { TRANSIT_LOOKS, lookOf } from '../src/render/transit.js';
import { readFileSync } from 'node:fs';

/**
 * WP-TR2, the services (FEAT-236, FEAT-238): the first day by the calendar; the way over the route network between two
 * routes; the city's buses on an hourly timetable from the scene; a ferry line sailed by the voyages' boats; departure
 * boards as signs; the tram, the ferry and the board from the library, their numbers in transit.rig.json.
 */
const H = 3600, DAY = 86400;

test('the first day by the calendar: the year’s 1 January’s weekday, unless the scene sets its own', () => {
  assert.equal(calendarFirstWeekday(2026), 3, '1 January 2026: a Thursday');
  assert.equal(calendarFirstWeekday(2028), 5, '1 January 2028: a Saturday');
  assert.equal(firstWeekdayOf({}, 2026), 3);
  assert.equal(firstWeekdayOf({ firstWeekday: null }, 2026), 3);
  assert.equal(firstWeekdayOf({ firstWeekday: 0 }, 2026), 0, 'the scene’s own');
  // 3 January 2026 is a Saturday: a weekend-only line runs then, by the calendar
  assert.equal(dayKindOf(2 * DAY + 10, calendarFirstWeekday(2026)), 'weekend');
  const r = bus();
  const line = { id: 'w', name: 'W', mode: 'road', stops: ['a', 'b'], pattern: 'one-way', schedules: [{ days: 'weekend', times: ['08:00'] }] };
  const sat = makeService({ routes: [r], transport: { lines: [line] }, t: 2 * DAY + 7.9 * H, year: 2026 });
  stepService(sat, 1800);
  assert.ok(sat.log.some((e) => e.what === 'depart'), 'Saturday 3 January: it runs');
  const fri = makeService({ routes: [r], transport: { lines: [line] }, t: 1 * DAY + 7.9 * H, year: 2026 });
  stepService(fri, 1800);
  assert.equal(fri.log.length, 0, 'Friday 2 January: it does not');
});

function bus() {
  let r = normalizeRoute({ kind: 'road', name: 'Main', points: [[0, 0], [400, 0]], width: 8 });
  r = addStop(r, { id: 'a', name: 'A', kind: 'busStop', s: 10 });
  r = addStop(r, { id: 'b', name: 'B', kind: 'busStop', s: 390 });
  return r;
}

test('the way over the route network: two roads that cross, a road drawn up to another, none that meet', () => {
  let A = normalizeRoute({ id: 'ra', kind: 'road', name: 'East road', points: [[0, 0], [200, 0]], width: 8 });
  let B = normalizeRoute({ id: 'rb', kind: 'road', name: 'North road', points: [[100, -100], [100, 100]], width: 8 });
  A = addStop(A, { id: 'west', name: 'West', kind: 'busStop', s: 10 });
  B = addStop(B, { id: 'north', name: 'North', kind: 'busStop', s: 190 });
  const net = routeNetwork([A, B], { mode: 'road' });
  const way = networkWay(net, { route: A, s: 10 }, { route: B, s: 190 });
  const len = polyline({ points: way }).length;
  assert.ok(Math.abs(len - 180) < 0.5, `along the roads through their crossing: ${len.toFixed(1)} m (straight: ${Math.hypot(90, 90).toFixed(1)})`);
  assert.ok(way.some(([x, z]) => Math.abs(x - 100) < 0.01 && Math.abs(z) < 0.01), 'through the crossing');
  // the service's leg between them goes that way too
  const svc = makeService({ routes: [A, B], transport: { lines: [{ id: 'x', name: 'X', mode: 'road', stops: ['west', 'north'], pattern: 'one-way', schedules: [{ times: ['08:00'] }] }] }, t: 7.9 * H });
  assert.ok(Math.abs(svc.lines[0].legs[0][0].len - 180) < 0.5);
  stepService(svc, 600);
  assert.ok(svc.log.some((e) => e.what === 'arrive' && e.station === 'north'));
  // a road drawn up to another's line (its end 6 m short): joined there
  const C = normalizeRoute({ id: 'rc', kind: 'road', name: 'Spur', points: [[50, 106], [50, 300]], width: 6 });
  const D = normalizeRoute({ id: 'rd', kind: 'road', name: 'Ring', points: [[0, 100], [200, 100]], width: 6 });
  const net2 = routeNetwork([C, D], { mode: 'road' });
  const w2 = networkWay(net2, { route: C, s: 100 }, { route: D, s: 190 });
  assert.ok(w2 && Math.abs(polyline({ points: w2 }).length - (100 + 6 + 140)) < 0.5);
  // two roads that never meet: no way (the service then goes straight)
  const E = normalizeRoute({ id: 're', kind: 'road', name: 'Far', points: [[0, 500], [100, 500]], width: 6 });
  assert.equal(networkWay(routeNetwork([A, E], { mode: 'road' }), { route: A, s: 5 }, { route: E, s: 5 }), null);
  // on one loop route: the shorter way round
  const L = normalizeRoute({ id: 'rl', kind: 'road', name: 'Loop', points: [[0, 0], [100, 0], [100, 100], [0, 100]], width: 6, loop: true });
  const w3 = networkWay(routeNetwork([L], { mode: 'road' }), { route: L, s: 390 }, { route: L, s: 10 });
  assert.ok(Math.abs(polyline({ points: w3 }).length - 20) < 0.5, 'round past its first point');
});

test('the city’s buses hourly from the scene: departures on the hour from its first, none at night; its ETA waits for them', () => {
  assert.equal(busTimetableOf(true), null);
  const tt = busTimetableOf({ every: 60, first: '06:00', last: '23:00' });
  assert.deepEqual(tt, { every: 60, t0: 6 * H, first: 6 * H, last: 23 * H });
  // a bus round a 2 km loop, three stops
  const c = { loopLen: 2000, stops: [0, 700, 1400].map((at, k) => ({ at, k })) };
  timetableBus(c, tt);
  assert.equal(c.timetable.period, 3600);
  const st0 = c.stops[0];
  assert.equal(nextBusAt(c, st0, 6.2 * H), 7 * H, 'the next on the hour');
  assert.equal(nextBusAt(c, st0, 23.5 * H), DAY + 6 * H, 'none after 23:00: the next morning’s first');
  assert.ok(nextBusAt(c, c.stops[1], 6.2 * H) > 7 * H, 'a later stop: its time on that round');
  // in at its first stop at 06:50: it leaves at 07:00; in at 23:30, the next morning at 06:00
  assert.equal(busDue(c, st0, 6 * H + 50 * 60), 7 * H);
  assert.equal(busDue(c, st0, 23.5 * H), DAY + 6 * H);
  // the Port city's file says so
  const S = JSON.parse(readFileSync(new URL('../public/examples/scenes/portCity/portCity.scene.json', import.meta.url), 'utf8'));
  for (const z of ['city', 'city2']) assert.deepEqual(busTimetableOf(S.scene.zones[z].city.buses), tt, z);
});

/** A sea route with two piers 600 m apart, and an hourly ferry line between them, there and back. */
function ferryScene(extra = {}) {
  let r = normalizeRoute({ id: 'sound', kind: 'sea', name: 'The Sound', points: [[0, 0], [600, 0]], vessel: 'motor' });
  r = addStop(r, { id: 'pier-v', name: 'Village pier', kind: 'pier', s: 0, dwell: 60 });
  r = addStop(r, { id: 'pier-i', name: 'Island pier', kind: 'pier', s: 600, dwell: 60 });
  const line = { id: 'ferry', name: 'Sound ferry', mode: 'sea', vehicle: { kind: 'ferry' }, stops: ['pier-v', 'pier-i'], pattern: 'there-and-back', schedules: [{ every: 60, first: '10:00', last: '12:00' }], ...extra };
  return { routes: [r], transport: { lines: [line] } };
}

test('a boat line sailed by the voyages’ boats: one at each end, each leaving the end it is at on the hour', () => {
  // (a line of ferries is the 40 m ferry's, afloat: test/ferryAfloat.test.js, WP-FERRY; a boat line the launch's)
  assert.equal(ferryVoyages(ferryScene()).specs.length, 0, 'a ferry line not theirs');
  const T = ferryScene({ vehicle: { kind: 'boat' } });
  const F = ferryVoyages(T);
  assert.deepEqual(F.lines, ['ferry']);
  assert.equal(F.specs.length, 2);
  const [a, b] = F.specs;
  assert.equal(a.start, 0);
  assert.equal(b.start, 1, 'the second at the far end');
  assert.deepEqual(a.timetable.ends, [0, 1]);
  assert.equal(a.timetable.group, 'ferry');
  assert.equal(a.seaRoute.loop, false, 'there and back along the drawn route');
  assert.deepEqual(a.stops.map((s) => [s.station, s.kind]), [['pier-v', 'pier'], ['pier-i', 'pier']]);
  const L = ferryLaunch();
  assert.equal(a.boat.kind, 'motor');
  assert.equal(a.boat.length, L.boat.length);
  assert.equal(L.boat.length, 7, 'the rig file’s launch');
  // a road line is not theirs
  assert.equal(ferryVoyages({ routes: [bus()], transport: { lines: [{ id: 'b', name: 'B', mode: 'road', stops: ['a', 'b'], schedules: [{ times: ['08:00'] }] }] } }).specs.length, 0);
  // sailed off stage from 09:50: each leaves its end at 10:00, then the other end at 11:00 (no slot taken twice)
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0, time: 9 + 50 / 60, year: 2026 } });
  const svc = makeVoyageService(F.specs, { depthAt: () => 30 });
  attachVoyages(sim, svc, 'elsewhere', [5000, 0, 5000]);
  for (let k = 0; k < (80 * 60) / 0.5; k++) stepVoyages(sim, 0.5);
  const [Va, Vb] = svc.voyages;
  assert.equal(Va.line, 'ferry');
  const due = (V) => voyageLog(V).filter((q) => q.what === 'timetable').map((q) => [q.stop, q.due]);
  assert.deepEqual(due(Va), [['Village pier', '10:00'], ['Island pier', '11:00']], JSON.stringify(voyageLog(Va).map((q) => [q.t, q.what, q.stop])));
  assert.deepEqual(due(Vb), [['Island pier', '10:00'], ['Village pier', '11:00']]);
  assert.equal(nextDeparture({ schedules: [{ days: 'weekend', times: ['10:00'] }] }, 0, 2026), 2 * DAY + 10 * H, 'by the calendar: Saturday 3 January');
});

test('the service with a line the voyages run: its trips on the boards, no vehicle of its own, the boats shown in their place', () => {
  const T = ferryScene();
  const svc = makeService({ ...T, t: 9.5 * H, voyageLines: ['ferry'] });
  stepService(svc, 20 * 60);
  assert.equal(svc.vehicles.length, 0);
  const board = boardAt(svc, 'pier-v');
  assert.equal(hhmm(board[0].time), '10:00');
  stepService(svc, 30 * 60);
  assert.equal(svc.vehicles.length, 0, 'none at its times either');
  assert.equal(hhmm(boardAt(svc, 'pier-v')[0].time), '11:00', 'the 10:00 gone from the board after it');
  svc.voyageBoats = [{ id: 'ferry-ferry-1', line: 'ferry', pos: [300, 0], heading: 0.3, phase: 'underway', cruise: 3.2, route: { stops: [] }, stop: 0 }];
  const V = serviceVehicles(svc);
  assert.equal(V.length, 1);
  assert.equal(V[0].voyage, true);
  assert.equal(V[0].heading, -0.3, 'a voyage’s yaw as the service’s heading');
  // the same line run by the service itself (no voyages: the editor's preview): a vehicle of its own
  const own = makeService({ ...T, t: 9.5 * H });
  stepService(own, 40 * 60);
  assert.ok(own.vehicles.length >= 1);
});

test('departure boards as signs: one by each station, beside its route, facing across it; its screen’s text', () => {
  const r = bus();
  const svc = makeService({ routes: [r], transport: { lines: [{ id: 'l', name: '7', mode: 'road', stops: ['a', 'b'], schedules: [{ every: 15, first: '08:00', last: '09:00' }] }] }, t: 7.9 * H });
  const B = boardTuning();
  assert.equal(B.rows, 4);
  const P = boardPlaces(svc, B);
  assert.equal(P.length, 2);
  const pa = P.find((q) => q.station === 'a');
  assert.ok(Math.abs(pa.x - (10 + B.along)) < 1e-6, 'along the route from its stop');
  assert.ok(Math.abs(Math.abs(pa.z) - (B.setback + 4)) < 1e-6, 'beside the road (its half width and the setback)');
  assert.ok(Math.abs(Math.cos(pa.yaw)) < 1e-6, 'its screens face across an east–west road');
  const boards = stationBoards(svc, svc.t, B.rows);
  const text = boardText(boards.find((q) => q.station === 'a'), svc.t);
  assert.equal(text.title, 'A');
  assert.equal(text.clock, '07:54');
  assert.deepEqual(text.rows.map((q) => [q.time, q.line, q.to, q.status]).slice(0, 2), [['08:00', '7', 'B', 'on time'], ['08:15', '7', 'B', 'on time']]);
  assert.deepEqual(boardText({ name: 'X', rows: [{ time: '08:00', line: '7', to: 'B', expected: '08:03', delay: 3 }] }, 8 * H).rows[0].status, '+3 min');
  // (no board at an airport's gate)
  const air = normalizeRoute({ kind: 'air', name: 'Airway', points: [[0, 0], [5000, 0]] });
  assert.equal(boardPlaces(makeService({ routes: [addStop(air, { id: 'ap', name: 'AP', kind: 'airport', s: 0 })], transport: {} }), B).length, 0);
});

test('the tram, the ferry and the board from the library, their numbers in transit.rig.json', () => {
  assert.equal(TRANSIT_LOOKS.tram, 'tram');
  assert.equal(TRANSIT_LOOKS.ferry, 'ferry');
  const tram = lookOf('tram'), ferry = lookOf('ferry');
  assert.equal(tram.sections, 3);
  assert.equal(tram.object, 'vehicles/rail/tram');
  assert.equal(ferry.draught, 1.8);
  assert.equal(ferry.object, 'ships/ships/ferry');
  const read = (id) => JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
  const t = read('vehicles/rail/tram'), f = read('ships/ships/ferry'), b = read('props/signs/departure-board');
  assert.ok(Math.abs(t.shape.size[0] - tram.length) < 0.2, 'a section as long as its rig says');
  assert.ok(Math.abs(f.shape.size[0] - ferry.length) < 0.2);
  assert.equal(f.physics.environment, 'sea');
  assert.deepEqual(b.pieces.map((p) => p.name), ['Posts', 'Housing', 'Screen']);
  for (const E of [t, f, b]) assert.equal(E.source, 'designed', 'own geometry');
});
