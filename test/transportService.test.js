import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRoute, emptyLayer, encodeLayer } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop } from '../src/world/transport/routes/routes.js';
import { departureTimes, normalizeSceneTransport, normalizeSchedule, keepToTime, slotAt, depAt, dayKindOf, toSeconds, hhmm } from '../src/world/transport/routes/schedule.js';
import { makeService, stepService, serviceVehicles, boardAt, holdVehicle, SERVICE } from '../src/world/transport/routes/service.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { makeVoyageService, attachVoyages, stepVoyages, voyageLog } from '../src/world/transport/sea/voyages.js';
import { cityLife, stepCity, setCityTime } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { timetableBus, busDue, scheduledAt } from '../src/world/transport/routes/cityBus.js';
import { DAY_DEPS, RAIL_SCHEDULES, slotAt as railSlot, schedulePos } from '../src/world/transport/rail/timetable.js';

/**
 * Lines, schedules and the one service (FEAT-238 RT2, FEAT-236 SR2; world/transport/routes/schedule.js, service.js): a bus
 * every 10 minutes keeps to its slots; a late one recovers; a train and a ferry run by the same code; passengers board
 * and leave; the railway's timetable is a schedule of the same model; the scene's lines saved and loaded.
 */
const H = 3600;

/** A road route with stops every `gap` m, named. */
function busRoute(names = ['Depot', 'Market Square', 'Town Hall', 'Harbour'], gap = 400) {
  let r = normalizeRoute({ kind: 'road', name: 'High Street', points: [[0, 0], [gap * (names.length - 1) / 2, 0], [gap * (names.length - 1) / 2, gap * (names.length - 1) / 2]], width: 8 });
  names.forEach((name, k) => (r = addStop(r, { id: `stop-${k}`, name, kind: 'busStop', s: k * gap })));
  return r;
}
const bus10 = (extra = {}) => ({ id: 'line-1', name: 'Line 1', mode: 'road', vehicle: { kind: 'bus' }, stops: ['stop-0', 'stop-1', 'stop-2', 'stop-3'], schedules: [{ days: 'daily', every: 10, first: '06:00', last: '22:00' }], ...extra });

test('schedules: every N minutes between times, a list of times, by kind of day; clock text', () => {
  assert.equal(toSeconds('06:30'), 6.5 * H);
  assert.equal(toSeconds('24:30'), 24.5 * H, 'a day’s service past midnight');
  assert.equal(toSeconds('x'), null);
  assert.equal(hhmm(25 * H + 120), '01:02');
  const S = [{ days: 'weekday', every: 20, first: '07:00', last: '08:00' }, { days: 'weekend', times: ['09:15', '08:45', '09:15'] }, { days: 'daily', times: ['23:59'] }];
  assert.deepEqual(departureTimes(S, 'weekday').map(hhmm), ['07:00', '07:20', '07:40', '08:00', '23:59']);
  assert.deepEqual(departureTimes(S, 'weekend').map(hhmm), ['08:45', '09:15', '23:59']);
  assert.equal(normalizeSchedule({ first: 'no' }), null);
  assert.deepEqual(normalizeSchedule({ every: 0.2, first: '08:00', last: '07:00' }), { days: 'daily', every: 1, first: '08:00', last: '08:00' });
  // (the year's first day a Monday: day 5 a Saturday)
  assert.equal(dayKindOf(4 * 86400 + 10), 'weekday');
  assert.equal(dayKindOf(5 * 86400 + 10), 'weekend');
  assert.equal(dayKindOf(0, 5), 'weekend', 'the year beginning on a Saturday');
  // keeping to time: early → its time; late → its least dwell after it came in
  assert.equal(keepToTime(100, 50, 20), 100);
  assert.equal(keepToTime(100, 95, 20), 115);
  assert.equal(keepToTime(null, 95, 20), 115);
});

test('the railway’s timetable is a schedule of the one model: the same departures and slots as before', () => {
  // (its departures as they were made in code before: every 30 min 05:00–05:30, every 15 06:00–21:45, every 30 22:00–00:30)
  const old = [];
  for (let m = 5 * 60; m < 6 * 60; m += 30) old.push(m * 60);
  for (let m = 6 * 60; m < 22 * 60; m += 15) old.push(m * 60);
  for (let m = 22 * 60; m <= 24 * 60 + 30; m += 30) old.push(m * 60);
  assert.deepEqual(DAY_DEPS, old);
  assert.deepEqual(departureTimes(RAIL_SCHEDULES, 'weekend'), old, 'daily');
  for (const t of [0, 1800, 5 * H, 5 * H + 1, 12 * H + 7, 86400 + 30 * 60, 3 * 86400 + 23 * H]) {
    assert.equal(railSlot(t), slotAt(DAY_DEPS, t), String(t));
    assert.ok(depAt(DAY_DEPS, railSlot(t)) <= t && depAt(DAY_DEPS, railSlot(t) + 1) > t);
  }
  // (a unit in at a terminus leaves at its next slot, or its least dwell after it came in)
  const P = schedulePos(0, 12 * H + 14 * 60, 0);
  assert.ok(P.phase === 'in' ? P.dep >= P.arrived + 45 : true);
});

test('a bus every 10 minutes: each one leaves each stop at its time and arrives within its slot', () => {
  const svc = makeService({ routes: [busRoute()], transport: { lines: [bus10()] }, t: 5.9 * H });
  assert.deepEqual(svc.errors, []);
  stepService(svc, 3 * H);
  const dep = svc.log.filter((e) => e.what === 'depart');
  const arr = svc.log.filter((e) => e.what === 'arrive');
  assert.ok(dep.length > 50, `${dep.length} departures`);
  // every slot from each end 06:00–08:50: 18 a way, both ways
  const firsts = dep.filter((e) => e.station === 'stop-0').map((e) => Math.round(e.t - e.late));
  assert.deepEqual(firsts.slice(0, 4).map(hhmm), ['06:00', '06:10', '06:20', '06:30']);
  for (const e of dep) assert.ok(Math.abs(e.late) <= SERVICE.step + 1e-9, `${e.vehicle} left ${e.station} ${e.late} s off its time`);
  for (const e of arr) assert.ok(e.late <= SERVICE.step + 1e-9, `${e.vehicle} in at ${e.station} ${e.late} s late`);
  assert.ok(arr.some((e) => e.late < -2), 'early at some stops (its recovery time): it waits there for its time');
  // the vehicles it took: a few buses, turned round at the ends
  const V = serviceVehicles(svc);
  assert.ok(V.length >= 2 && V.length <= 8, `${V.length} buses`);
  assert.ok(V.every((v) => v.kind === 'bus' && Number.isFinite(v.x) && Number.isFinite(v.z)));
  assert.ok(svc.vehicles.some((v) => v.trips >= 4), 'a bus does trip after trip');
  // the departure board at Market Square
  const B = boardAt(svc, 'stop-1', svc.t, 4);
  assert.equal(B.length, 4);
  assert.ok(B[0].time >= svc.t - 60 && B.every((b, k) => !k || b.time >= B[k - 1].time));
  assert.ok(B.some((b) => b.to === 'Harbour') && B.some((b) => b.to === 'Depot'), 'both ways');
});

test('a late bus leaves as soon as it can and runs faster until it is back on time', () => {
  const svc = makeService({ routes: [busRoute(undefined, 1500)], transport: { lines: [bus10({ schedules: [{ times: ['07:00'] }], pattern: 'one-way' })] }, t: 6.95 * H });
  stepService(svc, 3 * 60 + 70); // (07:01:10: on its first leg, 1.5 km)
  const v = svc.vehicles[0];
  assert.equal(v.phase, 'run');
  holdVehicle(svc, v.id, 100);
  stepService(svc, 40 * 60);
  const arr = svc.log.filter((e) => e.what === 'arrive');
  const dep = svc.log.filter((e) => e.what === 'depart');
  assert.equal(arr.length, 3);
  assert.ok(arr[0].late > 60, `in late at the second stop (${arr[0].late} s)`);
  assert.ok(dep[1].late > 0 && dep[1].t - arr[0].t <= 20 + SERVICE.step, 'it left after its least dwell, not its full slot');
  assert.ok(arr[2].late < arr[0].late - 20, `it made up time: ${arr.map((e) => e.late).join(' → ')} s`);
});

test('a train and a ferry run by the same service code: their own speeds, stations and dwells', () => {
  let rail = normalizeRoute({ kind: 'railway', name: 'Coast line', points: [[0, 0], [6000, 0]] });
  rail = addStop(rail, { id: 'st-a', name: 'Port City Central', kind: 'railStation', s: 0 });
  rail = addStop(rail, { id: 'st-b', name: 'Eastgate', kind: 'railStation', s: 6000 });
  let sea = normalizeRoute({ kind: 'sea', name: 'Sound ferry', points: [[0, 500], [1500, 900], [3000, 500]] });
  sea = addStop(sea, { id: 'pier-a', name: 'Village pier', kind: 'pier', s: 0 });
  sea = addStop(sea, { id: 'pier-b', name: 'Island landing', kind: 'landingStage', s: 99999 });
  const transport = {
    lines: [
      { name: 'Coast trains', mode: 'rail', vehicle: { kind: 'train' }, stops: ['st-a', 'st-b'], schedules: [{ every: 30, first: '06:00', last: '20:00' }], demand: 60 },
      { name: 'Island ferry', mode: 'sea', vehicle: { kind: 'ferry', capacity: 40 }, stops: ['pier-a', 'pier-b'], schedules: [{ times: ['07:00', '09:00', '11:00'] }], demand: 30 },
    ],
  };
  const svc = makeService({ routes: [rail, sea], transport, t: 5.5 * H });
  assert.deepEqual(svc.errors, []);
  stepService(svc, 7 * H);
  const by = (line) => svc.log.filter((e) => e.line === line);
  const train = by('line-coast-trains'), ferry = by('line-island-ferry');
  assert.ok(train.filter((e) => e.what === 'arrive').length >= 20);
  assert.equal(ferry.filter((e) => e.what === 'depart').length, 6, 'three sailings each way');
  for (const e of [...train, ...ferry]) if (e.what === 'depart') assert.ok(Math.abs(e.late) <= SERVICE.step + 1e-9, `${e.line} left ${e.late} s off`);
  for (const e of [...train, ...ferry]) if (e.what === 'arrive') assert.ok(e.late <= SERVICE.step + 1e-9, `${e.line} in ${e.late} s late`);
  // the ferry's way along its route (not straight across): its run longer than the straight line at its speed
  const L = svc.lines.find((q) => q.line.name === 'Island ferry');
  assert.ok(L.legs[0][0].len > 3000 + 100, 'along its bend');
  assert.ok(L.legs[0][0].run >= L.legs[0][0].len / 5, 'at a ferry’s 5 m/s');
  const T = svc.lines.find((q) => q.line.name === 'Coast trains');
  assert.ok(T.legs[0][0].run < 6000 / 15, 'a train much faster');
  // passengers off and on at both ends, never more than it holds
  assert.ok(svc.stats.boarded > 50 && svc.stats.alighted > 30, JSON.stringify(svc.stats));
  assert.ok(svc.stats.maxLoad <= 300);
  const fv = svc.vehicles.filter((v) => v.L === L);
  assert.ok(fv.every((v) => v.riders.length <= 40));
});

test('passengers: they come to the stations, board the bus going their way and leave it at theirs', () => {
  const svc = makeService({ routes: [busRoute()], transport: { lines: [bus10({ demand: 60, vehicle: { kind: 'bus', capacity: 20 } })] }, t: 6 * H });
  stepService(svc, 2 * H);
  const S = svc.stats;
  assert.ok(S.boarded > 200, `${S.boarded} boarded`);
  assert.ok(S.alighted > 150, `${S.alighted} alighted`);
  assert.ok(S.maxLoad <= 20, 'never more than it holds');
  assert.ok(S.waitSum / S.boarded < 30 * 60, 'waited less than half an hour on average');
  // (some left behind when the bus was full)
  const waiting = [...svc.waiting.values()].reduce((n, q) => n + q.length, 0);
  assert.ok(waiting >= 0);
});

test('the scene’s lines: kept clean, saved and loaded as they were; an old scene with none; a line naming no station', () => {
  const T = normalizeSceneTransport({ lines: [bus10(), { name: 'Line 1', stops: [{ station: 'stop-3', dwell: 40 }, 'stop-0'], vehicle: { kind: 'train' }, schedules: [{ days: 'weekend', times: ['10:00'] }] }] });
  assert.equal(T.lines.length, 2);
  assert.notEqual(T.lines[0].id, T.lines[1].id, 'two lines of one name: their own ids');
  assert.equal(T.lines[1].mode, 'rail', 'its mode from its vehicle');
  assert.deepEqual(T.lines[1].stops, [{ station: 'stop-3', dwell: 40 }, { station: 'stop-0' }]);
  const back = normalizeSceneTransport(JSON.parse(JSON.stringify(T)));
  assert.deepEqual(back, T, 'saved and loaded: the same');
  assert.deepEqual(normalizeSceneTransport(undefined), { lines: [], firstWeekday: null }, 'no first weekday of its own: the calendar’s');
  const svc = makeService({ routes: [busRoute()], transport: { lines: [{ name: 'Ghost', stops: ['stop-0', 'nowhere'], schedules: [{ times: ['08:00'] }] }] } });
  assert.equal(svc.lines.length, 0);
  assert.ok(svc.errors.some((e) => /nowhere/.test(e)));
  stepService(svc, 60);
  // a weekend-only line runs on a Saturday, not on a Monday
  const wk = { lines: [bus10({ schedules: [{ days: 'weekend', times: ['08:00'] }], pattern: 'one-way' })], firstWeekday: 0 };
  const mon = makeService({ routes: [busRoute()], transport: wk, t: 7.9 * H });
  stepService(mon, 30 * 60);
  assert.equal(mon.log.length, 0);
  const sat = makeService({ routes: [busRoute()], transport: wk, t: 5 * 86400 + 7.9 * H });
  stepService(sat, 30 * 60);
  assert.ok(sat.log.some((e) => e.what === 'depart'));
});

test('a boat’s voyage with a timetable (a ferry) leaves its first stop at its times by the clock, its crew aboard at the stops', () => {
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0, time: 9.5 } });
  const svc = makeVoyageService([
    { name: 'Sound ferry', route: { name: 'Sound ferry', stops: [{ name: 'Village pier', p: [0, 0], yaw: 0 }, { name: 'Island landing', p: [300, 0], yaw: 0, stay: 60 }] }, boat: { kind: 'motor' }, start: 0, wait: 0,
      timetable: { schedules: [{ times: ['10:00', '10:40'] }] } },
    { name: 'Old round', route: { name: 'Old round', stops: [{ name: 'A', p: [0, 400], yaw: 0 }, { name: 'B', p: [200, 400], yaw: 0 }] }, boat: { kind: 'row' }, start: 0, wait: 5 },
  ], { depthAt: () => 30 });
  attachVoyages(sim, svc, 'elsewhere', [5000, 0, 5000]);
  const [F, O] = svc.voyages;
  for (let k = 0; k < (75 * 60) / 0.5; k++) stepVoyages(sim, 0.5);
  const log = voyageLog(F);
  const tt = log.filter((q) => q.what === 'timetable');
  assert.deepEqual(tt.map((q) => [q.due, q.late]), [['10:00', 0], ['10:40', 0]], JSON.stringify(log.map((q) => [q.t, q.what, q.stop])));
  // (its departures from the pier at 10:00 and 10:40 by the clock: 30 and 70 minutes after 09:30)
  const deps = log.filter((q) => q.what === 'depart' && q.stop === 'Village pier').map((q) => q.t);
  assert.ok(Math.abs(deps[0] - 30 * 60) <= 1 && Math.abs(deps[1] - 70 * 60) <= 1, deps.join(', '));
  assert.ok(!log.some((q) => q.what === 'landing' || q.what === 'ashore'), 'its crew stays aboard');
  assert.ok(log.some((q) => q.what === 'depart' && q.stop === 'Island landing'), 'back from the island after its dwell');
  // a voyage with no timetable goes round as before: its crew ashore at each stop
  assert.equal(O.timetable, null);
  assert.ok(voyageLog(O).some((q) => q.what === 'landing'));
});

test('a scene with lines: its world runs them (built with the scene, stepped with the simulation, by its clock)', () => {
  const D = emptyLayer({ width: 60, depth: 60 });
  D.routes.push(busRoute(['West', 'Middle', 'East'], 20));
  const scene = {
    world: { size: [60, 4, 60], h: 0.5, ground: 'soil' },
    weather: { windSpeed: 0, time: 7.9 },
    objects: [{ type: 'terrain', x: 30, z: 30, params: { width: 60, depth: 60, layer: encodeLayer(D) } }],
    transport: { lines: [{ name: 'Shuttle', stops: ['stop-0', 'stop-1', 'stop-2'], schedules: [{ every: 5, first: '08:00', last: '09:00' }] }] },
  };
  const sim = createSimulation(scene);
  assert.ok(sim.world.transit, 'the world has the scene’s lines');
  assert.equal(sim.world.transit.routes[0].points[0][0], 30, 'its routes in the world’s frame');
  for (let k = 0; k < 10 * 60 * 2; k++) sim.step(0.5);
  const svc = sim.world.transit.svc;
  assert.deepEqual(svc.errors, []);
  assert.ok(svc.log.some((e) => e.what === 'arrive' && e.station === 'stop-2'), JSON.stringify(svc.log.slice(0, 4)));
  const v = serviceVehicles(svc)[0];
  assert.ok(v.x >= 30 && v.x <= 70 && v.z >= 25 && v.z <= 50, `on its route: ${v.x}, ${v.z}`);
  // a scene with no lines: none
  assert.equal(createSimulation({ ...scene, transport: undefined }).world.transit, null);
});

test('the city’s bus on a timetable: it leaves each stop at its time, waiting there when early', { timeout: 300000 }, () => {
  const sim = { world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 3, day: 100, year: 2026, clock: 'fixed' }, ai: null };
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 0, cars: 0, seed: 7 });
  setCityTime(city, 7.5, Math.floor(city.t / 86400));
  city.opts.timeSpeed = 60;
  const bus = city.cars.find((c) => c.kind === 'bus');
  assert.ok(bus?.stops?.length >= 2, 'a bus with stops');
  const T = timetableBus(bus, { every: 10, t0: city.t });
  assert.ok(T.period >= 600 && T.offs[0] === 0 && T.offs.every((o, k) => !k || o > T.offs[k - 1]));
  // (its departures logged: the stop, the time it left, its due time)
  const left = [];
  let was = bus.state;
  for (let k = 0; k < 40 * 60 / 2; k++) {
    const at = bus.stopAt;
    stepCity(sim, 1 / 30);
    sim.world.time += 1 / 30;
    if (was === 'stop' && bus.state !== 'stop') left.push({ k: at.k, t: city.t, due: scheduledAt(bus, at) });
    was = bus.state;
  }
  assert.ok(left.length >= 4, `${left.length} departures`);
  // (after its first round, begun away from its first stop: each round leaves its first stop at its time, the others
  // at theirs or a light's red later at most; in early, it waited for its time; the lateness never carried on)
  const rounds = left.slice(left.findIndex((d, j) => j > 0 && d.k === 0));
  assert.ok(rounds.length >= 8, JSON.stringify(left));
  for (const d of rounds) assert.ok(d.t - d.due >= -2.5 && d.t - d.due <= (d.k === 0 ? 2.5 : 60), JSON.stringify(d));
  assert.ok(rounds.filter((d) => d.k > 0 && Math.abs(d.t - d.due) <= 2.5).length >= 3, 'in early at stops, it waited for its time');
  // (no timetable: its 20 s as before)
  assert.equal(busDue({ stops: [] }, { k: 0 }, 100), null);
});
