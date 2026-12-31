import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop, VEHICLE_KINDS } from '../src/world/transport/routes/routes.js';
import { hhmm, toSeconds } from '../src/world/transport/routes/schedule.js';
import { makeService, stepService, serviceVehicles, holdVehicle } from '../src/world/transport/routes/service.js';
import { networkOf, lineTable, timeDistance, graphPaths, previewService, departures, stationBoards, liveCounts, moveLineStop, insertLineStop, removeLineStop, registerRoadTraffic, roadTraffic } from '../src/world/transport/routes/routing.js';

/**
 * The routing panel and the assistant's transport tools (FEAT-238 RT4, FEAT-236 SR3): world/transport/routes/routing.js (the
 * network, a line's timetable and its time–distance graph, the preview of a time of day, departure boards, live
 * counts, a line's stations changed, the road traffic's hook), editor/routingPanel.js (the pane, on test/fakeDom.js),
 * editor/assistantTransport.js through the assistant's API (lay a route with stations, make a line, list, departures),
 * render/transit.js's library looks.
 */
installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}
globalThis.localStorage ??= memory();
const H = 3600;

function busRoute(names = ['Depot', 'Market Square', 'Town Hall', 'Harbour'], gap = 400) {
  let r = normalizeRoute({ kind: 'road', name: 'High Street', points: [[0, 0], [(gap * (names.length - 1)) / 2, 0], [(gap * (names.length - 1)) / 2, (gap * (names.length - 1)) / 2]], width: 8 });
  names.forEach((name, k) => (r = addStop(r, { id: `stop-${k}`, name, kind: 'busStop', s: k * gap })));
  return r;
}
function railRoute() {
  let r = normalizeRoute({ kind: 'railway', name: 'Coast Line', points: [[0, 100], [3000, 100]] });
  ['Port', 'Beach', 'Cliffs'].forEach((name, k) => (r = addStop(r, { id: `rail-${k}`, name, kind: 'railStation', s: k * 1500 })));
  return r;
}
const bus10 = (extra = {}) => ({ id: 'line-1', name: 'Line 1', mode: 'road', vehicle: { kind: 'bus' }, stops: ['stop-0', 'stop-1', 'stop-2', 'stop-3'], schedules: [{ days: 'daily', every: 10, first: '06:00', last: '22:00' }], ...extra });

test('the network: routes by mode with their stations, the stations with the lines calling there, the lines in words', () => {
  const N = networkOf([busRoute(), railRoute()], { lines: [bus10()] });
  assert.deepEqual(N.modes.road.map((r) => r.name), ['High Street']);
  assert.deepEqual(N.modes.rail[0].stations.map((q) => q.name), ['Port', 'Beach', 'Cliffs']);
  assert.equal(N.modes.sea.length, 0);
  assert.deepEqual(N.stations.find((q) => q.id === 'stop-1').lines, ['Line 1']);
  assert.deepEqual(N.stations.find((q) => q.id === 'rail-0').lines, []);
  assert.deepEqual(N.lines[0].stations, ['Depot', 'Market Square', 'Town Hall', 'Harbour']);
  assert.equal(N.lines[0].timetable, 'every 10 min 06:00–22:00 (daily)');
  assert.deepEqual(networkOf([busRoute()], { lines: [bus10({ stops: ['stop-0', 'nowhere'] })] }).lines[0].missing, ['nowhere']);
});

test('a line’s timetable as a table: its stations along it, each trip’s times both ways; the time–distance graph', () => {
  const T = lineTable([busRoute()], { lines: [bus10()] }, 'line-1', { day: 0 });
  assert.deepEqual(T.stations.map((s) => s.d), [0, 400, 800, 1200]);
  assert.equal(T.length, 1200);
  assert.equal(T.dirs.length, 2);
  const [there, back] = T.dirs;
  assert.equal(there.trips.length, 97, 'every 10 minutes 06:00–22:00');
  assert.deepEqual(there.order, ['Depot', 'Market Square', 'Town Hall', 'Harbour']);
  assert.deepEqual(back.order, ['Harbour', 'Town Hall', 'Market Square', 'Depot']);
  assert.equal(hhmm(there.trips[0].dep), '06:00');
  for (const q of [...there.trips, ...back.trips]) {
    for (let k = 1; k < q.times.length; k++) assert.ok(q.times[k].arr > q.times[k - 1].dep && q.times[k].dep >= q.times[k].arr, q.id);
  }
  assert.deepEqual(back.trips[0].times.map((s) => s.d), [1200, 800, 400, 0], 'the way back on the same axis');
  // (a weekday-only line on a weekend day: none)
  assert.equal(lineTable([busRoute()], { lines: [bus10({ schedules: [{ days: 'weekday', every: 30, first: '07:00', last: '08:00' }] })] }, 'Line 1', { dayKind: 'weekend' }).dirs[0].trips.length, 0);
  assert.equal(lineTable([busRoute()], { lines: [] }, 'x'), null);
  // the graph: a series a trip, time rising, a flat step at each station (its dwell)
  const G = timeDistance(T);
  assert.equal(G.series.length, 194);
  for (const S of G.series) for (let k = 1; k < S.points.length; k++) assert.ok(S.points[k][0] >= S.points[k - 1][0]);
  assert.ok(G.series[0].points.some((p, k, P) => k && P[k - 1][1] === p[1] && p[0] > P[k - 1][0]), 'a dwell: time on, distance the same');
  assert.equal(G.t0, 6 * H);
  // (drawn: only the trips in the window, scaled to the box)
  const P = graphPaths(G, { w: 300, h: 100, t0: 8 * H, t1: 9 * H });
  assert.ok(P.paths.length >= 12 && P.paths.length <= 20, `${P.paths.length} trips in the hour`);
  assert.deepEqual(P.rows.map((r) => r.y), [0, 33.3, 66.7, 100]);
  assert.deepEqual(P.ticks.map((k) => k.label), ['08:00', '09:00']);
  assert.match(P.paths[0].d, /^M-?[\d.]+ [\d.]+ L/);
  // a loop line: its length the whole way round
  const loop = lineTable([busRoute()], { lines: [bus10({ pattern: 'loop' })] }, 'line-1', { day: 0 });
  assert.equal(loop.dirs.length, 1);
  assert.ok(loop.length > 1200);
  assert.equal(loop.dirs[0].trips[0].times.at(-1).d, loop.length);
});

test('the preview of a time of day: the vehicles where a service running since the morning has them then', () => {
  const routes = [busRoute(undefined, 1500)], transport = { lines: [bus10()] };
  const P = previewService(routes, transport, 8 * H + 7 * 60);
  assert.equal(P.preview, true);
  assert.equal(Math.round(P.t), 8 * H + 7 * 60);
  const S = makeService({ routes, transport, t: 5.9 * H });
  stepService(S, 8 * H + 7 * 60 - S.t);
  const pos = (svc) => serviceVehicles(svc).filter((v) => v.phase !== 'idle').map((v) => `${Math.round(v.x)},${Math.round(v.z)}`).sort();
  assert.ok(pos(P).length >= 2, `${pos(P).length} on the way`);
  assert.deepEqual(pos(P), pos(S));
});

test('departure boards: a station’s next departures, their delay, every station’s board with its place', () => {
  const routes = [busRoute(undefined, 1500)], transport = { lines: [bus10()] };
  const svc = previewService(routes, transport, 8 * H);
  const B = departures(svc, 'Market Square', svc.t, 4);
  assert.equal(B.length, 4);
  for (const r of B) {
    assert.equal(r.line, 'Line 1');
    assert.ok(['Harbour', 'Depot'].includes(r.to));
    assert.equal(r.delay, 0);
    assert.ok(toSeconds(r.time) >= 8 * H - 60);
  }
  assert.deepEqual(departures(svc, 'nowhere'), []);
  // (a bus held five minutes: late on the board)
  const v = svc.vehicles.find((u) => u.phase === 'run' && u.trip.dir === 0 && u.k === 0);
  holdVehicle(svc, v.id, 300);
  stepService(svc, 120);
  const next = v.trip;
  const st = next.L.st[next.ord[1]].id;
  const late = departures(svc, st, svc.t, 6).find((r) => r.vehicle === v.id);
  assert.ok(late && late.delay >= 1, JSON.stringify(late));
  const all = stationBoards(svc);
  assert.equal(all.length, 4);
  assert.ok(all.every((b) => Number.isFinite(b.x) && Number.isFinite(b.z) && b.rows.length));
});

test('live counts: vehicles, on-time share and average delay of the last hour, passengers', () => {
  const svc = makeService({ routes: [busRoute(undefined, 1500)], transport: { lines: [bus10({ demand: 60 })] }, t: 5.9 * H });
  stepService(svc, 2 * H);
  let C = liveCounts(svc);
  assert.ok(C.vehicles >= 2 && C.running >= 1, JSON.stringify(C));
  assert.equal(C.onTime, 1);
  assert.ok(C.avgDelay < 1);
  assert.ok(C.boarded > 0);
  assert.equal(C.byLine[0].line, 'Line 1');
  for (const v of svc.vehicles.filter((u) => u.phase === 'run')) holdVehicle(svc, v.id, 600);
  stepService(svc, 20 * 60);
  C = liveCounts(svc);
  assert.ok(C.onTime < 1 && C.avgDelay > 30, JSON.stringify(C));
  assert.equal(liveCounts(null), null);
});

test('a line’s stations changed: moved, one from another route put in, one taken out (two kept)', () => {
  const T0 = { lines: [bus10()] };
  assert.deepEqual(moveLineStop(T0, 'line-1', 0, 2).lines[0].stops.map((q) => q.station), ['stop-1', 'stop-2', 'stop-0', 'stop-3']);
  assert.deepEqual(insertLineStop(T0, 'line-1', 'rail-0').lines[0].stops.map((q) => q.station).at(-1), 'rail-0');
  assert.deepEqual(insertLineStop(T0, 'line-1', 'rail-0', 1).lines[0].stops[1].station, 'rail-0');
  assert.equal(removeLineStop(T0, 'line-1', 0).lines[0].stops.length, 3);
  assert.equal(removeLineStop({ lines: [bus10({ stops: ['stop-0', 'stop-1'] })] }, 'line-1', 0).lines[0].stops.length, 2);
  assert.equal(moveLineStop(T0, 'nope', 0, 1), null);
  assert.equal(T0.lines[0].stops[0], 'stop-0', 'the scene’s own untouched');
});

test('the routing pane: the network, a board, a line’s stations reordered (one undo step), its table and graph, live counts, the traffic hook', async () => {
  const { mountRoutingPanel } = await import('../src/editor/routingPanel.js');
  const scene = { transport: { lines: [bus10()] } };
  const routes = [busRoute(), railRoute()];
  const edits = [];
  let live = null;
  const root = document.createElement('div');
  const ui = mountRoutingPanel(root, {
    scene: () => scene,
    routes: () => routes,
    live: () => live,
    clock: () => 0,
    world: () => ({}),
    preview: () => {},
    editTransport: (fn) => {
      edits.push(JSON.stringify(scene.transport));
      scene.transport = fn(scene.transport);
      return true;
    },
  });
  const q = (s) => root.querySelector(s), qa = (s) => root.querySelectorAll(s);
  assert.ok(q('[data-role="mode-road"]') && q('[data-role="mode-rail"]'));
  assert.equal(qa('[data-role="route"]').length, 2);
  assert.equal(qa('[data-role="departure"]').length, 6, 'the first station’s board at 08:00');
  assert.match(q('[data-role="departure"]').textContent, /Line 1/);
  // its timetable: a row a station (and the head), TABLE_TRIPS trips from 08:00
  const tbl = q('[data-role="timetable"]');
  assert.equal(tbl.querySelectorAll('tr').length, 5);
  assert.match(tbl.querySelectorAll('th')[1].textContent, /^0[78]:\d\d$/);
  assert.ok(q('[data-role="graph"]').querySelectorAll('path').length >= 12, 'the trips in the graph');
  // reordered: one edit
  q('[data-role="stop"]').querySelector('[data-role="down"]').click();
  assert.equal(edits.length, 1);
  assert.deepEqual(scene.transport.lines[0].stops.map((s) => s.station), ['stop-1', 'stop-0', 'stop-2', 'stop-3']);
  assert.match(qa('[data-role="stop"]')[0].textContent, /Market Square/);
  // a station of the railway put in
  q('[data-role="add"]').click();
  assert.equal(scene.transport.lines[0].stops.at(-1).station, 'rail-0');
  // the time of day moved: the board and the table from then
  const tod = q('[data-role="tod"]');
  tod.value = 20 * H;
  tod.dispatch('change');
  assert.equal(ui.state.tod, 20 * H);
  assert.match(q('[data-role="timetable"]').querySelectorAll('th')[1].textContent, /^(19|20):/);
  // the traffic hook: WP-RT3's registered (world/transport/routes/roadTrafficHook.js: a road with no traffic shows none), then a
  // stand-in's road curve and mix, and its counts in Play
  const real = roadTraffic();
  assert.ok(real?.read && real?.write && real?.counts);
  assert.ok(!q('[data-role="density"]'));
  registerRoadTraffic({ read: () => ({ density: Array.from({ length: 24 }, (_, h) => 100 + h), mix: { car: 0.8, bus: 0.2 } }), counts: () => ({ avgSpeed: 12, queues: [{ route: 'r', name: 'High Street', length: 85 }] }) });
  try {
    assert.ok(roadTraffic());
    ui.refresh();
    assert.equal(q('[data-role="density"]').querySelectorAll('rect').length, 24);
    assert.match(q('[data-role="traffic"]').textContent, /car 80 %/);
    // in Play: the live counts, ticked
    live = makeService({ routes, transport: scene.transport, t: 7.9 * H });
    stepService(live, 1200);
    ui.refresh();
    assert.match(q('[data-role="counts"]').textContent, /vehicles .* on time/);
    assert.match(q('[data-role="trafficCounts"]').textContent, /43 km\/h · High Street queue 85 m/);
    stepService(live, 60);
    ui.tick();
    assert.ok(q('[data-role="counts"]'));
  } finally {
    registerRoadTraffic(real);
  }
  // no route: what to do
  const empty = document.createElement('div');
  mountRoutingPanel(empty, { scene: () => ({}), routes: () => [], clock: () => 0 });
  assert.match(empty.textContent, /No route yet/);
});

/** An editor of the real Editor's commands over a little scene (as test/assistant.test.js's). */
async function makeApi() {
  const { Editor } = await import('../src/editor/editor.js');
  const { defaultWeather } = await import('../src/sim/weather.js');
  let S = { name: 'Routing test', world: { size: [40, 6, 40], h: 0.25, ground: 'soil' }, objects: [] };
  let W = { ...defaultWeather(), time: 8 };
  const ctx = {
    get scene() {
      return S;
    },
    weather: () => W,
    weatherHere: () => W,
    applyWeather() {},
    load(d) {
      W = Object.assign(defaultWeather(), d.weather ?? {});
      delete d.weather;
      S = d;
    },
    restart() {},
    state: { running: false },
    view: {},
    sim: null,
    place: () => S,
  };
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, { ctx, sel: -1, undo: [], redo: [], mode: 'edit', rigAgent: 'Foot soldier', rigKind: 'human', terrainMode: { quickRestore: () => false, k: -1 }, select(i) { ed.sel = i; } });
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  return { ed, api: new AssistantApi(ed, { storage: memory(), fetchText: async () => '' }) };
}

test('the assistant lays a road with named stations, makes a line through them, lists the network and reads a board', async () => {
  const { ed, api } = await makeApi();
  ed.ctx.scene.objects.push({ type: 'terrain', params: { width: 600, depth: 600, base: 1, surface: 'grass', areas: [] }, x: 0, z: 0 });
  // a preview first: nothing changes
  const pv = await api.call('layRoute', { kind: 'road', name: 'High Street', points: [[-200, 0], [200, 0]], stations: [{ name: 'West Gate', at: [-190, 5] }, { name: 'Market', at: [0, -4] }, { name: 'East Gate', at: [190, 0] }] });
  assert.ok(pv.preview, pv.error);
  assert.ok(!ed.ctx.scene.objects[0].params.layer);
  const r = await api.call('layRoute', { kind: 'road', name: 'High Street', points: [[-200, 0], [200, 0]], stations: [{ name: 'West Gate', at: [-190, 5] }, { name: 'Market', at: [0, -4] }, { name: 'East Gate', at: [190, 0] }], apply: true });
  assert.ok(r.applied, r.error);
  assert.deepEqual(r.stations.map((q) => q.name), ['West Gate', 'Market', 'East Gate']);
  assert.deepEqual(r.stations.map((q) => Math.round(q.s)), [10, 200, 390]);
  assert.ok(r.stations.every((q) => q.kind === 'busStop'));
  // a railway and an air route with airports beside it
  const rail = await api.call('layRoute', { kind: 'railway', name: 'Coast Line', points: [[-250, 100], [250, 100]], stations: [{ name: 'Port', at: [-240, 100] }, { name: 'Cliffs', at: [240, 100], kind: 'metroStation', dwell: 30 }], apply: true });
  assert.ok(rail.applied, rail.error);
  assert.deepEqual(rail.stations.map((q) => q.kind), ['railStation', 'metroStation']);
  const air = await api.call('layRoute', { kind: 'air', name: 'Island hop', points: [[-280, -250], [280, -250]], altitude: 600, stations: [{ name: 'West Field', at: [-280, -250], kind: 'airport' }, { name: 'East Field', at: [280, -250], kind: 'airport' }], apply: true });
  assert.ok(air.applied, air.error);
  const list = await api.call('listTransport');
  assert.deepEqual(list.routes.map((q) => q.kind).sort(), ['air', 'railway', 'road']);
  assert.match(list.routes.find((q) => q.name === 'High Street').stations.join(), /Market \[stop-market\]/);
  // a line through stations by name, its timetable
  const L = await api.call('makeLine', { name: 'Line 1', stations: ['West Gate', 'Market', 'East Gate'], every: 15, first: '06:00', last: '20:00', apply: true });
  assert.ok(L.applied, L.error);
  assert.equal(ed.ctx.scene.transport.lines[0].vehicle.kind, 'bus');
  assert.match(L.summary, /West Gate → Market → East Gate, bus, every 15 min 06:00–20:00/);
  assert.match((await api.call('makeLine', { stations: ['West Gate', 'Port'] })).error, /different kinds/);
  assert.match((await api.call('makeLine', { stations: ['West Gate', 'Nowhere'] })).error, /No station "Nowhere"/);
  assert.match((await api.call('makeLine', { stations: ['Port', 'Cliffs'], vehicle: 'ferry' })).error, /does not run on a rail route/);
  const F = await api.call('makeLine', { name: 'Hop', stations: ['West Field', 'East Field'], times: ['09:00', '15:00'], days: 'weekday', apply: true });
  assert.ok(F.applied, F.error);
  assert.equal(ed.ctx.scene.transport.lines[1].vehicle.kind, 'plane');
  // its board at 08:00 (the editor's clock) and at a time given
  const B = await api.call('getDepartures', { station: 'Market', n: 3 });
  assert.equal(B.departures.length, 3, JSON.stringify(B));
  assert.equal(B.live, false);
  assert.ok(B.departures.every((d) => d.line === 'Line 1' && /Gate/.test(d.to)));
  const B2 = await api.call('getDepartures', { station: 'stop-market', time: '19:50' });
  assert.ok(toSeconds(B2.departures[0].time) >= toSeconds('19:49'), JSON.stringify(B2));
  assert.match((await api.call('getDepartures', { station: 'nowhere' })).error, /No station/);
  // the same name again: the line replaced, not doubled; undone: as it was
  await api.call('makeLine', { name: 'Line 1', stations: ['East Gate', 'West Gate'], every: 30, apply: true });
  assert.equal(ed.ctx.scene.transport.lines.length, 2);
  assert.deepEqual(ed.ctx.scene.transport.lines[0].stops.map((q) => q.station), ['stop-east-gate', 'stop-west-gate']);
  await api.call('undo');
  assert.equal(ed.ctx.scene.transport.lines[0].stops.length, 3);
  // the road laid again with its stations: their ids kept (the lines still find them)
  const again = await api.call('layRoute', { kind: 'road', name: 'High Street', points: [[-220, 10], [220, 10]], stations: [{ name: 'West Gate', at: [-200, 10] }, { name: 'Market', at: [0, 10] }, { name: 'East Gate', at: [200, 10] }], apply: true });
  assert.deepEqual(again.stations.map((q) => q.id), ['stop-west-gate', 'stop-market', 'stop-east-gate']);
});

test('the assistant lays a sea route: its points snapped into water deep enough, piers on it, a ferry line', async () => {
  const { ed, api } = await makeApi();
  const { reefTerrain } = await import('../src/world/gen/terrain/reef.js');
  // (a coast: land in the north, the sea to the south)
  const params = reefTerrain({ width: 80, depth: 80, seaLevel: 6, land: 20, shallows: 16, deep: 5, slope: 8 });
  params.areas = params.areas.filter((a) => a.character !== 'reef');
  ed.ctx.scene.objects.push({ type: 'terrain', params, x: 0, z: 0 });
  const r = await api.call('layRoute', { kind: 'sea', name: 'Ferry way', points: [[-30, 30], [30, 30]], stations: [{ name: 'West Pier', at: [-28, 30] }, { name: 'East Pier', at: [28, 30], kind: 'port' }], apply: true });
  assert.ok(r.applied, r.error);
  assert.deepEqual(r.stations.map((q) => q.kind), ['pier', 'port']);
  const route = ed.ctx.scene.objects[0].params.layer.routes.find((q) => q.name === 'Ferry way');
  assert.equal(route.kind, 'sea');
  assert.equal(route.stops.length, 2);
  const L = await api.call('makeLine', { stations: ['West Pier', 'East Pier'], every: 60, apply: true });
  assert.ok(L.applied, L.error);
  assert.equal(ed.ctx.scene.transport.lines[0].vehicle.kind, 'ferry');
});

test('the service’s vehicles drawn from the library: the bus and the train by their objects, the others plain', async () => {
  const { TRANSIT_LOOKS, trainCars } = await import('../src/render/transit.js');
  assert.deepEqual(Object.keys(TRANSIT_LOOKS).sort(), Object.keys(VEHICLE_KINDS).sort(), 'a look for every kind');
  assert.equal(TRANSIT_LOOKS.bus, 'bus');
  assert.equal(TRANSIT_LOOKS.train, 'train');
  assert.equal(TRANSIT_LOOKS.ferry, 'ferry', 'the library’s ferry (WP-TR2)');
  assert.equal(TRANSIT_LOOKS.tram, 'tram');
  assert.equal(TRANSIT_LOOKS.ship, 'plain', 'no ship of the service’s in the library yet');
  assert.equal(trainCars('train'), 3);
  assert.equal(trainCars('metro'), 4);
});

test('the routing pane’s density slider (WP-TRAFFIC2): a road left alone at × 1 (the defaults); 0 empties it, live; one undo step a change', async () => {
  const { mountRoutingPanel } = await import('../src/editor/routingPanel.js');
  const { createFlow, routeTraffic } = await import('../src/world/transport/routes/flow.js');
  const { routeNet } = await import('../src/world/transport/routes/routeNet.js');
  const road = normalizeRoute({ id: 'hs', name: 'High Street', kind: 'road', points: [[0, 0], [400, 0]], lanes: 2 }, 0);
  const node = { type: 'terrain', params: { layer: { cell: 2, nx: 2, nz: 2, routes: [road] } } };
  const scene = { objects: [node] };
  const world = { roadTraffic: createFlow(routeNet([road]), { hour: 8 }) };
  const undo = [];
  const root = document.createElement('div');
  mountRoutingPanel(root, {
    scene: () => scene,
    routes: () => [{ ...road, mode: 'road' }],
    clock: () => 0,
    world: () => world,
    editRoadTraffic: (id, v) => {
      undo.push(node.params.layer);
      return roadTraffic().write(scene, id, v, { world });
    },
  });
  const q = (s) => root.querySelector(s);
  assert.ok(routeTraffic(world.roadTraffic, 'hs'), 'every road: the defaults');
  const range = q('[data-role="densityScale"]');
  assert.equal(+range.value, 1);
  assert.match(q('[data-role="densityRow"]').textContent, /the defaults/);
  range.value = 0;
  range.dispatch('change');
  assert.equal(undo.length, 1, 'one undo step');
  assert.equal(routeTraffic(world.roadTraffic, 'hs'), null, 'none, at once');
  assert.match(q('[data-role="densityText"]').textContent, /none/);
  const r2 = q('[data-role="densityScale"]');
  r2.value = 2;
  r2.dispatch('change');
  assert.equal(undo.length, 2);
  assert.equal(routeTraffic(world.roadTraffic, 'hs').scale, 2);
  // off: none, its density kept
  const on = q('[data-role="trafficOn"]');
  on.checked = false;
  on.dispatch('change');
  assert.equal(routeTraffic(world.roadTraffic, 'hs'), null);
  assert.equal(node.params.layer.routes[0].traffic.scale, 2);
  // undo (the first snapshot back): not set, the defaults
  node.params = { ...node.params, layer: undo[0] };
  assert.equal(node.params.layer.routes[0].traffic, undefined);
});
