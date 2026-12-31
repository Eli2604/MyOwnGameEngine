// FEAT-238: the routing panel's road traffic hook (world/transport/routes/routing.js registerRoadTraffic, WP-RT4) filled
// from the traffic model (world/transport/routes/flow.js, flowSpec.js, WP-RT3) by world/transport/routes/roadTrafficHook.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeNet } from '../src/world/transport/routes/routeNet.js';
import { createFlow, stepFlow, routeTraffic } from '../src/world/transport/routes/flow.js';
import { roadTraffic } from '../src/world/transport/routes/routing.js';
import { readRoadTraffic, writeRoadTraffic, roadTrafficCounts } from '../src/world/transport/routes/roadTrafficHook.js';
import { TRAFFIC_RULES } from '../src/world/transport/routes/flowSpec.js';

const PEAK = Array.from({ length: 24 }, (_, h) => (h === 7 ? 2600 : 300));
const scene = () => ({ objects: [{ type: 'group', children: [{ type: 'terrain', params: { layer: { cell: 2, nx: 2, nz: 2, routes: [
  { id: 'a', name: 'Highway A', kind: 'road', points: [[0, 0], [1000, 0]], traffic: { curve: PEAK, mix: { car: 3, truck: 1 } } },
  { id: 'b', name: 'Lane B', kind: 'road', points: [[1000, 0], [1600, 0]] },
] } } }] }] });

test('registered on import: the panel finds the traffic’s read, write and counts', () => {
  const api = roadTraffic();
  assert.ok(api && typeof api.read === 'function' && typeof api.write === 'function' && typeof api.counts === 'function');
});

test('read: a road’s curve as its density and its mix (shares); a road left alone has the defaults; no such road: null', () => {
  const S = scene();
  const T = readRoadTraffic(S, 'a');
  assert.deepEqual(T.density, PEAK);
  assert.deepEqual(T.mix, { car: 0.75, truck: 0.25 });
  assert.equal(T.scale, 1);
  assert.equal(T.default, false);
  assert.equal(readRoadTraffic(S, 'Highway A').density[7], 2600);
  // (WP-TRAFFIC2: every road has traffic unless its setting says none)
  const B = readRoadTraffic(S, 'b');
  assert.equal(B.default, true);
  assert.equal(B.on, true);
  assert.deepEqual(B.density, TRAFFIC_RULES.defaults.curve);
  assert.equal(readRoadTraffic(S, 'nope'), null);
});

test('write: the layer replaced (the old one kept for undo), the other half kept, a live world changed at once', () => {
  const S = scene();
  const node = S.objects[0].children[0];
  const old = node.params.layer;
  const net = routeNet(old.routes);
  const world = { roadTraffic: createFlow(net, { hour: 7 }) };
  const flat = Array(24).fill(100);
  assert.equal(writeRoadTraffic(S, 'a', { density: flat }, { world }), true);
  assert.notEqual(node.params.layer, old);
  assert.deepEqual(old.routes[0].traffic.curve, PEAK);
  assert.deepEqual(readRoadTraffic(S, 'a').density, flat);
  assert.deepEqual(readRoadTraffic(S, 'a').mix, { car: 0.75, truck: 0.25 });
  assert.deepEqual(routeTraffic(world.roadTraffic, 'a').curve, flat);
  // a road without traffic gets it (the defaults' mix); off takes it away
  assert.equal(writeRoadTraffic(S, 'b', { density: flat }), true);
  assert.ok(Object.keys(readRoadTraffic(S, 'b').mix).length > 0);
  writeRoadTraffic(S, 'b', { on: false });
  assert.equal(readRoadTraffic(S, 'b').on, false);
  assert.equal(readRoadTraffic(S, 'b').none, true);
  // (kept as none, with its curve: on again, it comes back)
  assert.deepEqual(readRoadTraffic(S, 'b').density, flat);
  writeRoadTraffic(S, 'b', { on: true });
  assert.deepEqual(readRoadTraffic(S, 'b').density, flat);
  assert.equal(readRoadTraffic(S, 'b').none, false);
  // reset: not set again, the defaults
  writeRoadTraffic(S, 'b', { reset: true });
  assert.equal(readRoadTraffic(S, 'b').default, true);
  assert.equal(writeRoadTraffic(S, 'nope', { density: flat }), false);
});

test('the density slider: × the curve, live in Play; 0 empties the road; the old layer (undo) brings it back', () => {
  const S = scene();
  const node = S.objects[0].children[0];
  const net = routeNet(node.params.layer.routes);
  const world = { roadTraffic: createFlow(net, { hour: 7.2, lod: 'far', seed: 4 }) };
  for (let k = 0; k < 60; k++) stepFlow(world.roadTraffic, 5);
  const before = world.roadTraffic.vehs.filter((v) => world.roadTraffic.links[v.path[0]].route === 'b').length;
  assert.ok(before > 0, `road B (the defaults) has traffic (${before})`);
  // B's slider to 0: none on it, at once; its vehicles drive on and out
  const undo = node.params.layer;
  assert.equal(writeRoadTraffic(S, 'b', { scale: 0 }, { world }), true);
  assert.equal(readRoadTraffic(S, 'b').scale, 0);
  assert.equal(readRoadTraffic(S, 'b').none, true);
  assert.equal(routeTraffic(world.roadTraffic, 'b'), null);
  const spawned = (r) => world.roadTraffic.spawners.filter((p) => p.route === r).length;
  assert.equal(spawned('b'), 0);
  // A's to 2: twice its curve's rate
  writeRoadTraffic(S, 'a', { scale: 2 }, { world });
  assert.equal(routeTraffic(world.roadTraffic, 'a').scale, 2);
  assert.deepEqual(routeTraffic(world.roadTraffic, 'a').curve, PEAK, 'the curve itself kept');
  // undo: the old layer back (the editor's snapshot), B's traffic the defaults again
  node.params = { ...node.params, layer: undo };
  assert.equal(readRoadTraffic(S, 'b').default, true);
  assert.ok(createFlow(routeNet(undo.routes), { hour: 7 }).spawners.some((p) => p.route === 'b'));
});

test('counts: none without traffic; in Play the average speed and the queues by road name', () => {
  assert.equal(roadTrafficCounts({}), null);
  const S = scene();
  const world = { roadTraffic: createFlow(routeNet(S.objects[0].children[0].params.layer.routes), { hour: 7 }) };
  for (let k = 0; k < 120; k++) stepFlow(world.roadTraffic, 5);
  const C = roadTrafficCounts(world);
  assert.ok(C.vehicles > 0);
  assert.ok(C.avgSpeed > 0);
  assert.ok(Array.isArray(C.queues));
  for (const q of C.queues) assert.ok(typeof q.name === 'string' && q.length > 0);
});
