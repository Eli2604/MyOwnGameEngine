// FEAT-238 RT3: traffic on the routes (world/life/flow.js, world/life/flowSpec.js): a road's density over the day
// and its mix, vehicles near one by one (IDM + MOBIL) and far as flow, jams at a lane drop that form and clear.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeNet } from '../src/models/routeNet.js';
import { emptyLayer, encodeLayer, decodeLayer, normalizeRoute } from '../src/models/terrainLayer.js';
import { createFlow, stepFlow, flowCounts, setRouteTraffic, routeTraffic, addIncident, vehiclePose, attachRoadTraffic } from '../src/world/life/flow.js';
import { trafficKinds, normalizeTrafficSpec, curveAt, layerRouteTraffic, layerWithRouteTraffic, TRAFFIC_RULES } from '../src/world/life/flowSpec.js';
import { rigRef } from '../src/rig/rigFiles.js';

/** A road of two lanes a way (A, 1 km) on into one of one lane a way (B, 600 m): a lane drop at x = 1000. */
const dropNet = (traffic) => routeNet([
  { id: 'a', name: 'Highway A', kind: 'road', points: [[0, 0], [1000, 0]], lanes: 4, traffic },
  { id: 'b', name: 'Highway B', kind: 'road', points: [[1000, 0], [1600, 0]], lanes: 2 },
]);
/** The morning peak: 2600 an hour at 07:00–08:00, 300 the rest of the day. */
const PEAK = Array.from({ length: 24 }, (_, h) => (h === 7 ? 2600 : 300));
const run = (T, minutes, each) => {
  for (let m = 0; m < minutes; m++) {
    for (let k = 0; k < 6; k++) stepFlow(T, 10);
    each?.(flowCounts(T), m);
  }
};

test('the kinds are their rigs’ numbers: size and road manners from the rig files, none in code', () => {
  const K = trafficKinds();
  assert.deepEqual(Object.keys(K), ['car', 'van', 'truck', 'bus', 'motorcycle', 'bicycle']);
  // the car's size is its shaped body's (made), its manners its tuning
  const sedan = rigRef('shaped-cars#sedan').rig;
  assert.equal(K.car.len, sedan.made[0]);
  assert.equal(K.car.cruise, sedan.tuning.cruise.value);
  // the motorcycle's and the bicycle's from their groups of one rig
  const bike = rigRef('motorcycle#motorcycle').rig.tuning;
  assert.equal(K.motorcycle.len, bike['motorcycle.L'].value);
  assert.equal(K.bicycle.cruise, bike['bicycleTraffic.cruise'].value);
  assert.equal(K.bus.object, 'vehicles/road/city-bus');
  for (const k of Object.values(K)) for (const f of ['len', 'w', 'h', 'cruise', 'accel', 'decel', 'headway', 'gap']) assert.ok(k[f] > 0, `${k.kind}.${f}`);
});

test('a road’s spec: kept clean, the defaults for what is not set; the curve read between the hours', () => {
  assert.equal(normalizeTrafficSpec(null), null);
  assert.equal(normalizeTrafficSpec({ on: false }), null);
  const D = normalizeTrafficSpec(true);
  assert.deepEqual(D.curve, TRAFFIC_RULES.defaults.curve);
  assert.ok(Math.abs(Object.values(D.mix).reduce((a, b) => a + b, 0) - 1) < 1e-5);
  const S = normalizeTrafficSpec({ curve: [100, 200], mix: { car: 3, truck: 1, plane: 5 }, limit: 90 });
  assert.equal(S.curve.length, 24);
  assert.equal(S.curve[0], 100);
  assert.equal(S.curve[23], 200);
  assert.deepEqual(S.mix, { car: 0.75, truck: 0.25 });
  assert.equal(S.limit, 90);
  assert.equal(curveAt(PEAK, 7.5), 2600, 'at the middle of its hour');
  assert.equal(curveAt(PEAK, 7), (2600 + 300) / 2, 'between the hours');
  assert.equal(curveAt(PEAK, 12), 300);
});

test('a peak at a lane drop: a queue forms behind it and clears after the peak (near: IDM and MOBIL)', { timeout: 120000 }, () => {
  const T = createFlow(dropNet({ curve: PEAK, mix: { car: 0.85, truck: 0.1, motorcycle: 0.05 } }), { lod: 'near', hour: 6.5, seed: 3 });
  let peakQ = 0, before = 0, cars = 0;
  run(T, 180, (c) => {
    const q = c.routes.a.queue + c.routes.a.waiting * 6;
    if (c.hour < 6.9) before = Math.max(before, q);
    if (c.hour > 7.4 && c.hour < 8.6) peakQ = Math.max(peakQ, q);
    cars = c.near;
  });
  const end = flowCounts(T);
  assert.ok(before < 100, `no more than a short merge queue before the peak (${before.toFixed(0)} m)`);
  assert.ok(peakQ > 500, `a queue in the peak (${peakQ.toFixed(0)} m)`);
  assert.equal(end.routes.a.queue, 0, 'cleared by 09:30');
  assert.equal(end.waiting, 0);
  assert.ok(end.avgSpeed > 10, `moving again (${end.avgSpeed.toFixed(1)} m/s)`);
  assert.equal(cars, end.vehicles, 'all near');
  // they drove through: every one that came in is out or on the road
  assert.equal(end.spawned, end.exited + end.vehicles);
});

test('the same peak far (as flow): the queue forms and clears too, at about the same rate', { timeout: 60000 }, () => {
  const T = createFlow(dropNet({ curve: PEAK, mix: { car: 0.85, truck: 0.1, motorcycle: 0.05 } }), { lod: 'far', hour: 6.5, seed: 3 });
  let peakQ = 0;
  let out8 = 0, out9 = 0;
  run(T, 180, (c) => {
    if (c.hour > 7.4 && c.hour < 8.6) peakQ = Math.max(peakQ, c.routes.a.queue + c.routes.a.waiting * 6);
    if (Math.abs(c.hour - 8) < 0.01) out8 = c.exited;
    if (Math.abs(c.hour - 9) < 0.01) out9 = c.exited;
  });
  const end = flowCounts(T);
  assert.equal(end.near, 0);
  assert.ok(peakQ > 500, `a queue in the peak (${peakQ.toFixed(0)} m)`);
  assert.equal(end.routes.a.queue, 0);
  assert.equal(end.waiting, 0);
  // the merge lets through about what a lane drop does near (~1000–1300 an hour), not a whole lane's 1600+
  assert.ok(out9 - out8 > 900 && out9 - out8 < 1400, `through the drop in the jam: ${out9 - out8} an hour`);
});

test('the mix’s shares kept over a run', { timeout: 60000 }, () => {
  const mix = { car: 0.6, van: 0.15, truck: 0.1, bus: 0.05, motorcycle: 0.06, bicycle: 0.04 };
  const T = createFlow(dropNet({ curve: Array(24).fill(700), mix }), { lod: 'far', hour: 10, seed: 7 });
  run(T, 120);
  const c = flowCounts(T);
  assert.ok(c.spawned > 1000, `${c.spawned} came in`);
  for (const [k, sh] of Object.entries(mix)) {
    const got = (c.spawnedByKind[k] ?? 0) / c.spawned;
    assert.ok(Math.abs(got - sh) < 0.005, `${k}: ${got.toFixed(3)} of ${sh}`);
  }
});

test('near and far agree in count across a swap: the same vehicles, none added or dropped', () => {
  const T = createFlow(dropNet({ curve: PEAK }), { lod: 'auto', hour: 7.2, seed: 5 });
  T.focus = [5000, 5000]; // (far from it all)
  run(T, 20);
  let c = flowCounts(T);
  assert.equal(c.near, 0);
  assert.ok(c.vehicles > 30, `${c.vehicles} on the road`);
  const ids = new Set(T.vehs.map((v) => v.id));
  const at = new Map(T.vehs.map((v) => [v.id, [v.link.id, v.s]]));
  // the camera comes to the far end: the links within 300 m of it go near (B's), A's stay far
  T.focus = [1500, 0];
  stepFlow(T, 0.5);
  c = flowCounts(T);
  assert.ok(c.near > 0 && c.far > 0, `some near (${c.near}), some far (${c.far})`);
  const exited = c.exited - flowCounts(T).exited; // (0: the same moment)
  assert.equal(exited, 0);
  // every vehicle that was there is there (but those that left in the half second), at its place
  const gone = [...ids].filter((id) => !T.vehs.some((v) => v.id === id));
  assert.ok(gone.length <= 2, `${gone.length} gone`);
  for (const v of T.vehs) {
    if (!at.has(v.id)) continue;
    const [l, s] = at.get(v.id);
    if (v.link.id === l) assert.ok(Math.abs(v.s - s) < 10, `vehicle ${v.id} kept its place (${s.toFixed(1)} → ${v.s.toFixed(1)})`);
  }
  // and back: far again, the count the same
  const n = T.vehs.length;
  T.focus = [5000, 5000];
  T.lodT = -1e9;
  stepFlow(T, 1e-3);
  assert.equal(flowCounts(T).near, 0);
  assert.equal(T.vehs.length, n);
  // a pose for each: on its lane, beside the road's line
  const p = vehiclePose(T, T.vehs[0]);
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Math.abs(p.z) < 12);
});

test('saved with the scene: a route’s curve and mix in its terrain layer, read back into the traffic', () => {
  const D = emptyLayer({ width: 200, depth: 200 });
  D.routes = [normalizeRoute({ kind: 'road', name: 'Ring road', points: [[-80, 0], [80, 0]], lanes: 4 })];
  const saved0 = encodeLayer(D);
  const id = saved0.routes[0].id;
  const spec = { curve: PEAK, mix: { car: 0.8, bus: 0.2 }, limit: 70 };
  const saved = layerWithRouteTraffic(saved0, id, spec);
  // (as a scene file holds it: JSON)
  const file = JSON.parse(JSON.stringify(saved));
  assert.deepEqual(layerRouteTraffic(file, id), normalizeTrafficSpec(spec));
  const back = decodeLayer(file);
  assert.deepEqual(back.routes[0].traffic.curve, PEAK);
  // saved again by the editor (encode), still there
  assert.deepEqual(layerRouteTraffic(encodeLayer(back), id).mix, { car: 0.8, bus: 0.2 });
  // the net's route carries it; the traffic takes it
  const net = routeNet(back.routes);
  const T = createFlow(net, {});
  assert.deepEqual(routeTraffic(T, id), normalizeTrafficSpec(spec));
  assert.ok(Math.abs(T.links[0].limit - 70 / 3.6) < 1e-9, 'its own limit');
  // taken off
  assert.equal(layerRouteTraffic(layerWithRouteTraffic(file, id, null), id), null);
  // a world: no traffic on roads without it, the defaults when asked
  const plain = routeNet(decodeLayer(saved0).routes);
  assert.equal(attachRoadTraffic({}, plain), null);
  const W = { roadTrafficDefaults: true };
  const T2 = attachRoadTraffic(W, plain);
  assert.ok(T2 && W.roadTraffic === T2 && routeTraffic(T2, id));
  assert.equal(attachRoadTraffic(W, plain), T2, 'made once a net');
});

test('set live (the panel’s and the assistant’s calls): a road’s spec, the counts; an incident blocks and clears', () => {
  const T = createFlow(dropNet(null), { lod: 'near', hour: 12, seed: 2 });
  assert.equal(routeTraffic(T, 'a'), null);
  run(T, 5);
  assert.equal(flowCounts(T).vehicles, 0, 'no traffic: none');
  setRouteTraffic(T, 'a', { curve: Array(24).fill(800), mix: { car: 1 } });
  run(T, 5);
  let c = flowCounts(T);
  assert.ok(c.vehicles > 20, `${c.vehicles} on the road`);
  assert.deepEqual(Object.keys(c.byKind), ['car']);
  assert.ok(c.routes.a.speed > 8);
  // the whole road blocked 500 m in for five minutes: a queue behind it, gone after
  const I = addIncident(T, { route: 'a', dir: 1, s: 500, lane: -1, duration: 300 });
  assert.ok(I);
  run(T, 4);
  c = flowCounts(T);
  assert.ok(c.queues.some((q) => q.route === 'a' && q.length > 50), 'a queue at the incident');
  run(T, 10);
  c = flowCounts(T);
  assert.ok(!c.queues.some((q) => q.route === 'a' && q.length > 50), 'cleared');
  setRouteTraffic(T, 'a', null);
  assert.equal(routeTraffic(T, 'a'), null);
});

test('the cost of a step: about 2000 vehicles on ten roads of 4 km, 600 of them near, within budget', { timeout: 120000 }, () => {
  // ten parallel roads of two lanes a way, 4 km long, 2400 an hour coming in at each (both ends), every one near that
  // can be (near: 5 km) up to maxNear (600)
  const routes = Array.from({ length: 10 }, (_, i) => ({
    id: `r${i}`, name: `Road ${i}`, kind: 'road', points: [[0, i * 60], [2000, i * 60], [4000, i * 60]], lanes: 4,
    traffic: { curve: Array(24).fill(2400), mix: { car: 0.8, van: 0.1, truck: 0.1 } },
  }));
  const T = createFlow(routeNet(routes), { hour: 8, seed: 11, model: { near: 5000 } });
  T.focus = [2000, 270];
  for (let k = 0; k < 600 && T.vehs.length < 2000; k++) stepFlow(T, 2);
  const c = flowCounts(T);
  assert.ok(c.vehicles >= 1800, `${c.vehicles} on the roads`);
  assert.ok(c.near >= 400 && c.near <= TRAFFIC_RULES.model.maxNear + 60, `${c.near} near`);
  const n = 40;
  const t0 = performance.now();
  for (let k = 0; k < n; k++) stepFlow(T, 0.5);
  const ms = (performance.now() - t0) / n;
  // the budget: 6 ms a step (one substep of 0.5 s) for 2000 vehicles, 600 of them near (IDM, MOBIL), the rest as flow
  assert.ok(ms < 6, `a step ${ms.toFixed(2)} ms for ${c.vehicles} vehicles (${c.near} near)`);
});
