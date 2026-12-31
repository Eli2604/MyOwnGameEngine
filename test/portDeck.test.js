import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { registerEntries, normalizeEntry } from '../src/objects/modelLibrary.js';
import { floatMotion, carried, shipFloatAt, rigGangway } from '../src/sim/shipAfloat.js';
import { framePose, toWorld, stampFloat } from '../src/sim/buoyancy.js';
import { terminalShipFloat, terminalShipMotion, boxPose, terminalDeckRise } from '../src/world/transport/port/terminal.js';
import { CH } from '../src/world/transport/port/containers.js';
import { coastRoads, roadCoastZone } from '../src/world/gen/port/coastBake.js';
import { normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { worldRouteNet } from '../src/world/transport/routes/routeNet.js';
import { createFlow, stepFlow, flowCounts } from '../src/world/transport/routes/flow.js';
import { HW, ROAD_Z } from '../src/models/portCoast.js';

/**
 * The container ship's deck rides with her (FEAT-269, WP-PORTDECK): the boxes the terminal works on her deck go with her
 * float's heave, roll and pitch (world/transport/port/terminal.js boxPose; sim/shipAfloat.js floatMotion), her voxels
 * are her float's own (restamped where she is); and the coast's roads are road routes on their terrains (the highway's
 * carriageways, the harbour's access road: src/world/gen/port/coastBake.js coastRoads), which the traffic drives.
 */
const read = (id) => normalizeEntry(JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8')));
const scene = diskScene('portCity');
const ids = new Set(['ships/parts/gangway']);
for (const o of scene.zones.harbour.objects) if (o.type === 'imported') ids.add(o.params.id.split('#')[0]);
registerEntries([...ids].map(read));
const harbour = createSimulation({ ...JSON.parse(JSON.stringify(scene)), zone: 'harbour', noFire: true });
const w = harbour.world;
const ship = () => w.floats.find((q) => q.drawnBy === 'prop');

test('the ship at the berth is the terminal\'s: her float under her stowage; before her first step her deck as built', () => {
  const T = w.terminal, f = ship();
  assert.ok(T && f);
  assert.equal(terminalShipFloat(T, w), f);
  const S = T.L.ship;
  assert.equal(shipFloatAt(w, S.bays[0], S.rows[0]), f, 'her first bay over her hull');
  assert.equal(shipFloatAt(w, S.bays[0], 20), null, 'the yard is not her');
  assert.equal(terminalShipMotion(T, w), null, 'not afloat yet: no motion');
  const b = T.boxes.find((q) => q.at.k === 'ship');
  assert.deepEqual(boxPose(b, null).p, [b.x, b.y, b.z]);
});

test('her deck\'s boxes rise, roll and pitch with her; the yard\'s stay', () => {
  for (let k = 0; k < 10; k++) harbour.step(0.1);
  const T = w.terminal, f = ship();
  const onDeck = T.boxes.filter((q) => q.at.k === 'ship');
  const inYard = T.boxes.find((q) => q.at.k === 'yard');
  assert.ok(onDeck.length > 50, `${onDeck.length} boxes on her deck`);
  // (afloat: as she lies now, near as built: a few centimetres of the harbour's breeze)
  let M = terminalShipMotion(T, w);
  assert.ok(M, 'her motion');
  const b = onDeck.at(-1);
  const p0 = boxPose(b, M).p.slice();
  assert.ok(Math.hypot(p0[0] - b.x, p0[1] - b.y, p0[2] - b.z) < 0.5, 'near where it was put');
  // she rises a metre, rolls 3° and pitches 1°: the box where her frame takes it (her hull frame's point, sim/buoyancy.js toWorld)
  const was = { Y: f.body.Y, roll: f.body.roll, pitch: f.body.pitch };
  f.body.Y += 1;
  f.body.roll = 0.05;
  f.body.pitch = 0.017;
  f.body.pose = framePose(f.body);
  M = terminalShipMotion(T, w);
  const P = boxPose(b, M);
  const local = [b.x - M.from[0], b.y - M.from[1], b.z - M.from[2]];
  // (toWorld takes a hull-frame point from her keel amidships: framePose.p + R·local)
  const want = toWorld(f.body, local);
  const fp = framePose(f.body);
  const exp = [0, 1, 2].map((i) => fp.p[i] + fp.R[3 * i] * local[0] + fp.R[3 * i + 1] * local[1] + fp.R[3 * i + 2] * local[2]);
  assert.ok(Math.hypot(P.p[0] - exp[0], P.p[1] - exp[1], P.p[2] - exp[2]) < 1e-6, 'carried in her frame');
  assert.ok(Math.hypot(want[0] - exp[0], want[1] - exp[1], want[2] - exp[2]) < 1e-6, 'as her hull frame has it');
  assert.ok(P.p[1] - p0[1] > 0.4, `up with her (${(P.p[1] - p0[1]).toFixed(2)} m)`);
  // (turned with her: its up her deck's up)
  assert.ok(Math.abs(P.R[4] - fp.R[4]) < 1e-9 && Math.abs(P.R[5] - fp.R[5]) < 1e-9, 'its up tilted as her deck');
  assert.deepEqual(boxPose(inYard, M).p, [inYard.x, inYard.y, inYard.z], 'the yard\'s boxes stay');
  // (carried is the same transform for any point of her)
  assert.deepEqual(carried(M, M.from), M.to.slice());
  Object.assign(f.body, was);
  f.body.pose = framePose(f.body);
});

test('her voxels are her float\'s own: restamped where she is, the quay found past them', () => {
  const f = ship();
  assert.ok(f.mb, 'a moving body');
  let own = 0;
  for (let i = 0; i < w.owner.length; i++) if (w.owner[i] === f.owner && w.mat[i]) own++;
  assert.equal(f.mb.n, own, 'all her voxels (anchored: none of her pieces settles apart)');
  const top = () => {
    let t = -1;
    for (let j = 0; j < f.mb.nCells; j++) t = Math.max(t, Math.floor(f.mb.cellList[j] / w.nx) % w.ny);
    return t;
  };
  const t0 = top();
  const was = f.body.Y;
  f.body.Y += 1;
  f.body.pose = framePose(f.body);
  stampFloat(w, f, true);
  assert.equal(top(), t0 + 1, 'a metre up, a voxel up');
  f.body.Y = was;
  f.body.pose = framePose(f.body);
  stampFloat(w, f, true);
  assert.equal(top(), t0, 'and down again');
  assert.ok(rigGangway(w, f), 'her gangway still finds the quay, not her own side');
});

test('the coast roads: the highway\'s carriageways one way each between their lines, the access road two way; numbers from the rules', () => {
  const H = coastRoads('highway');
  // (the carriageways, the four slip roads and the crossroad's three parts: WP-PORTROUTES)
  assert.equal(H.length, 9);
  const mid = HW.edge + HW.lane;
  const east = H.find((r) => r.id === 'coast-highway-east'), west = H.find((r) => r.id === 'coast-highway-west');
  assert.ok(east.oneway && west.oneway && east.painted);
  assert.ok(east.points[1][0] > east.points[0][0] && west.points[1][0] < west.points[0][0], 'east on one, west on the other');
  assert.equal(east.points[0][1] - ROAD_Z, mid, 'driven on the right: east on the south side');
  assert.equal(ROAD_Z - west.points[0][1], mid);
  assert.equal(east.width, 2 * HW.lane);
  const A = coastRoads('harbour');
  assert.equal(A.length, 1);
  assert.ok(!A[0].oneway && A[0].lanes === 4);
  assert.deepEqual(coastRoads('railway'), []);
  // (kept by the route's normal form only when set)
  assert.equal(normalizeRoute({ kind: 'road', points: [[0, 0], [10, 0]] }).oneway, undefined);
  assert.equal(normalizeRoute(east).oneway, true);
  assert.equal(normalizeRoute(east).painted, true);
});

test('saved in the scene: laid again it changes nothing; the highway\'s net one way, its traffic drives both ways; the harbour\'s too', () => {
  for (const key of ['highway', 'harbour']) assert.equal(JSON.stringify(roadCoastZone(scene.zones[key], key)), JSON.stringify(scene.zones[key]), `${key}: its roads in the scene`);
  const hw = createSimulation({ ...JSON.parse(JSON.stringify(scene)), zone: 'highway', noFire: true });
  const net = worldRouteNet(hw.world);
  const ids = [...new Set(net.edges.map((e) => e.route))].sort();
  assert.deepEqual(ids.filter((id) => id.startsWith('coast-highway')), ['coast-highway-east', 'coast-highway-west']);
  for (const e of net.edges.filter((q) => q.route.startsWith('coast-highway'))) assert.ok(e.oneway && e.painted && e.lanes === 2, e.route);
  // (on its carriageways in the place's frame: the terrain's frame moved back)
  const e = net.edges.find((q) => q.route === 'coast-highway-east');
  assert.ok(Math.abs(e.points[0][1] - (ROAD_Z + HW.edge + HW.lane)) < 0.01, `z ${e.points[0][1]}`);
  const T = createFlow(net, { lod: 'far', seed: 1, hour: 8 });
  for (let k = 0; k < 20; k++) stepFlow(T, 30);
  const c = flowCounts(T);
  for (const id of ids) assert.ok(c.routes[id]?.on, `${id}: traffic on`);
  assert.ok(c.spawned > 20 && c.exited > 10, `${c.spawned} in, ${c.exited} out`);
  const hnet = worldRouteNet(w);
  assert.deepEqual(hnet.edges.map((q) => q.route), ['coast-access-road']);
  const T2 = createFlow(hnet, { lod: 'far', seed: 1, hour: 8 });
  for (let k = 0; k < 20; k++) stepFlow(T2, 30);
  assert.ok(flowCounts(T2).spawned > 5, 'trucks and cars on the access road');
});

test('a crane\'s spreader lowered onto her deck goes to it as she lies now, not as built (WP-PORTROUTES)', () => {
  const T = w.terminal, f = ship();
  harbour.step(0.1);
  const st = T.ship.flat().find((q) => q.boxes.length);
  const y = T.L.ship.floor + st.boxes.length * CH;
  const r0 = terminalDeckRise(T, st, y);
  assert.ok(Math.abs(r0) < 0.5, `near as built: ${r0}`);
  const was = f.body.Y;
  f.body.Y += 0.06;
  f.body.pose = framePose(f.body);
  assert.ok(Math.abs(terminalDeckRise(T, st, y) - r0 - 0.06) < 0.01, 'her 6 cm followed');
  f.body.Y = was;
  f.body.pose = framePose(f.body);
});
