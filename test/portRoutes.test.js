import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { coastRoads } from '../src/world/gen/port/coastBake.js';
import { routeNet, worldRouteNet, passGround, planRouteNet } from '../src/world/transport/routes/routeNet.js';
import { createFlow, stepFlow, flowCounts } from '../src/world/transport/routes/flow.js';
import { HW, SLIP, CROSS, ROAD_Z, HIGHWAY } from '../src/models/portCoast.js';
import ROADS from '../src/files/rules/coastRoads.json' with { type: 'json' };

/**
 * The Port city's interchange in the route net (FEAT-269, WP-PORTROUTES): its four slip roads (one way) leave and join
 * the carriageways at junctions and meet the crossroad at the land's level; the crossroad's deck a route at the
 * bridge's height that passes over the carriageways (no junction); the traffic drives the slips; a car under the bridge
 * is drawn at the ground beyond it (world/transport/routes/routeNet.js passGround).
 */
const H = coastRoads('highway');
const net = routeNet(H);
const z = ROAD_Z - HIGHWAY.origin[2];
const uc = (CROSS.u0 + CROSS.u1) / 2;
const node = (x, zz) => net.nodes.find((n) => Math.hypot(n.x - x, n.z - zz) < 0.1);

test('the slip roads: one way, from the carriageway at SLIP.u0 / u1 to the crossroad at SLIP.out; numbers from the rules', () => {
  const slips = H.filter((r) => r.id.startsWith('coast-slip-'));
  assert.equal(slips.length, 4);
  for (const s of slips) assert.ok(s.oneway && s.painted && s.lanes === ROADS.slip.lanes && s.width === HW.slip, s.id);
  const mid = HW.edge + HW.lane;
  const off = H.find((r) => r.id === 'coast-slip-east-off');
  assert.deepEqual(off.points[0], [SLIP.u0, z + mid], 'leaves the eastbound carriageway at u0');
  assert.deepEqual(off.points.at(-1), [uc, z + SLIP.out], 'meets the crossroad');
  const on = H.find((r) => r.id === 'coast-slip-west-on');
  assert.deepEqual(on.points.at(-1), [SLIP.u0, z - mid], 'joins the westbound at u0');
  // (junctions: where each slip leaves or joins a carriageway, three ways; at the crossroad, four)
  for (const [u, v] of [[SLIP.u0, mid], [SLIP.u1, mid], [SLIP.u0, -mid], [SLIP.u1, -mid]]) assert.equal(node(u, z + v)?.edges.length, 3, `${u}, ${v}`);
  for (const v of [SLIP.out, -SLIP.out]) assert.equal(node(uc, z + v)?.edges.length, 4, `crossroad at ${v}`);
});

test('the crossroad: its deck at the bridge\'s height passes over the carriageways (no junction with them)', () => {
  const deck = H.find((r) => r.id === 'coast-crossroad-bridge');
  assert.equal(deck.height, HW.bridge);
  assert.equal(net.passes.length, 2);
  for (const p of net.passes) assert.equal(net.edges[p.upper].route, 'coast-crossroad-bridge');
  const under = net.edges.find((e) => e.route === 'coast-highway-east' && e.points[0][0] === SLIP.u0);
  const g = passGround(net, under.id, uc - 1, under.points[0][1], 1.5);
  assert.ok(g && g[0] < CROSS.u0, `the ground looked for west of the bridge: ${g}`);
  assert.equal(passGround(net, under.id, SLIP.u0 + 5, under.points[0][1], 1.5), null, 'away from the bridge: none');
  // (a car off the highway by the slip and over the bridge back: planned along them)
  const P = planRouteNet(net, [10, 0, z + HW.edge + HW.lane], [uc, 0, 1]);
  assert.ok(P && P.some((q) => Math.abs(q[2] - (z + SLIP.near)) < 0.1), 'planned by the eastbound exit');
});

test('in the scene: the traffic drives the slip roads and the crossroad', () => {
  const scene = diskScene('portCity');
  const hw = createSimulation({ ...JSON.parse(JSON.stringify(scene)), zone: 'highway', noFire: true });
  const wnet = worldRouteNet(hw.world);
  const ids = new Set(wnet.edges.map((e) => e.route));
  for (const r of H) assert.ok(ids.has(r.id), `${r.id} in the scene's net`);
  const T = createFlow(wnet, { lod: 'far', seed: 3, hour: 8 });
  const seen = new Set();
  for (let k = 0; k < 60; k++) {
    stepFlow(T, 20);
    for (const c of T.vehs) seen.add(c.link.route);
  }
  for (const id of ['coast-slip-east-off', 'coast-slip-west-off', 'coast-crossroad-north', 'coast-crossroad-south']) assert.ok(seen.has(id), `vehicles on ${id}`);
  assert.ok(flowCounts(T).exited > 10);
});

test('the land drawn round the coast places is their terrains\', an edit run on past a place\'s edge (src/files/rules/coastLand.json margin)', async () => {
  const { coastArchSpec } = await import('../src/world/gen/port/coastBake.js');
  const { makeArchipelago } = await import('../src/world/gen/terrain/archipelago.js');
  const { newArea } = await import('../src/world/gen/terrain/terrain.js');
  const LAND = (await import('../src/files/rules/coastLand.json', { with: { type: 'json' } })).default;
  const S = JSON.parse(JSON.stringify(diskScene('portCity')));
  const A0 = makeArchipelago(S.archipelago);
  const spec = coastArchSpec(S);
  assert.equal(spec.patches.length, 3, 'the harbour, the highway, the railway');
  const A1 = makeArchipelago(spec);
  // (as baked: the same land within a voxel, the function's own sea where a place has no ground)
  for (const [x, z] of [[300, 20], [100, 125], [50, 40], [1000, -100], [700, 0]]) assert.ok(Math.abs(A0.heightAt(x, z) - A1.heightAt(x, z)) <= 1.01, `${x}, ${z}`);
  // (a hill raised at the highway's north edge: the land past it rises too, eased back to the coast over the margin)
  const T = S.zones.highway.objects.find((o) => o.type === 'terrain');
  T.params.areas = [newArea({ id: 'hill', name: 'Hill', shape: 'rectangle', x: 0, z: -38, width: 40, depth: 6, height: 3, slope: 0 })];
  const spec2 = coastArchSpec(S);
  assert.notEqual(spec2.patchKey, spec.patchKey, 'an edit: its key another (the drawn land sampled again)');
  const A2 = makeArchipelago(spec2);
  const x = HIGHWAY.origin[0] + 200;
  assert.ok(A2.heightAt(x, 2) - A0.heightAt(x, 2) > 2.5, 'on the hill');
  assert.ok(A2.heightAt(x, -LAND.margin / 3) - A0.heightAt(x, -LAND.margin / 3) > 1, 'past the place\'s edge: the hill runs on');
  assert.ok(Math.abs(A2.heightAt(x, -LAND.margin - 5) - A0.heightAt(x, -LAND.margin - 5)) < 0.01, 'past the margin: the coast');
});
