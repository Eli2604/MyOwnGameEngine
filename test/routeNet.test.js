import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeNet, routePathEdges, planRouteNet, routeNetFromCityLayout, cityLayoutRoutes, worldRouteNet, minimapModel, showcaseKind, nearestNode, ROUTE_SPEEDS } from '../src/world/transport/routes/routeNet.js';
import { normalizeRoute, applyStroke, encodeLayer, decodeLayer, emptyLayer, layerFor, ROUTE_DEFAULTS, ROUTE_LIMITS } from '../src/world/gen/terrain/terrainLayer.js';
import { terrainField, terrainAt } from '../src/world/gen/terrain/terrain.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { groundSampler } from '../src/editor/terrainMode.js';
import { driveTo, stepDriver } from '../src/ai/carDriver.js';
import { carSpec, makeCar } from '../src/sim/carPhysics.js';
import { cityLife } from '../src/world/life/life.js';
import { addCar, driveCar, stepTraffic } from '../src/world/transport/routes/traffic.js';

const H = 0.2;
const P = (over = {}) => resolveParams(MODELS.terrain, { width: 24, depth: 24, base: 1, surface: 'grass', areas: [], ...over });
function stroke(p, s) {
  const D = layerFor(p);
  const cells = applyStroke(D, s, groundSampler(terrainField(p, H)));
  return { p: { ...p, layer: encodeLayer(D) }, cells, D };
}
const route = (over = {}) => normalizeRoute({ kind: 'highway', width: 12, shoulder: 2, surface: 'paving', ...over }, 0);

/* ---------------- the features on a route and their save / load ---------------- */

test('route features: normalizeRoute clamps and keeps lanes, height, station, roundabout, crossing, streetlight, waypoints, showcase', () => {
  const r = normalizeRoute(
    { kind: 'highway', points: [[0, 0], [10, 0]], lanes: 99, height: 500, station: 'bus', roundabout: true, crossing: 'yes', streetlight: 'middle', waypoints: 1, showcase: '  Bus stop  ' },
    0,
  );
  assert.equal(r.lanes, ROUTE_LIMITS.lanes[1]);
  assert.equal(r.height, ROUTE_LIMITS.height[1]);
  assert.equal(r.station, 'bus');
  assert.equal(r.roundabout, true);
  assert.equal(r.crossing, true);
  assert.equal(r.streetlight, 'middle');
  assert.equal(r.waypoints, true);
  assert.equal(r.showcase, 'Bus stop');
  const d = normalizeRoute({ kind: 'rail' }, 1);
  assert.equal(d.kind, 'railway', 'an old kind read as its name now');
  assert.equal(d.lanes, ROUTE_DEFAULTS.railway.lanes);
  assert.equal(d.height, 0);
  assert.equal(d.station, 'none');
  assert.equal(d.roundabout, false);
  assert.equal(d.crossing, false);
  assert.equal(d.streetlight, 'none');
  assert.equal(d.waypoints, false);
  assert.equal(d.showcase, '');
  const bad = normalizeRoute({ kind: 'highway', lanes: -3, height: -999, station: 'plane', streetlight: 'left', showcase: 'x'.repeat(100) }, 2);
  assert.equal(bad.lanes, ROUTE_LIMITS.lanes[0]);
  assert.equal(bad.height, ROUTE_LIMITS.height[0]);
  assert.equal(bad.station, 'none');
  assert.equal(bad.streetlight, 'none');
  assert.equal(bad.showcase.length, 40);
});

test('route features save and load in a terrain layer: the layer text round-trips them and the ground takes the height', () => {
  const p0 = P();
  const s = {
    tool: 'route', kind: 'highway', points: [[-6, 0], [6, 0]], width: 8, shoulder: 2, surface: 'paving', depth: 0.8, base: p0.base,
    name: 'Main road', lanes: 4, height: 5, station: 'bus', roundabout: true, crossing: true, streetlight: 'right', waypoints: true, showcase: 'Bus stop',
  };
  const { p, D } = stroke(p0, s);
  assert.equal(D.routes.length, 1);
  const r = D.routes[0];
  assert.equal(r.name, 'Main road');
  assert.equal(r.lanes, 4);
  assert.equal(r.height, 5);
  assert.equal(r.station, 'bus');
  assert.equal(r.roundabout, true);
  assert.equal(r.crossing, true);
  assert.equal(r.streetlight, 'right');
  assert.equal(r.waypoints, true);
  assert.equal(r.showcase, 'Bus stop');
  // saved as layer text, read back: every feature the same
  const back = decodeLayer(encodeLayer(D));
  assert.equal(back.routes.length, 1);
  for (const k of ['id', 'name', 'kind', 'width', 'shoulder', 'surface', 'depth', 'lanes', 'height', 'station', 'roundabout', 'crossing', 'streetlight', 'waypoints', 'showcase'])
    assert.deepEqual(back.routes[0][k], r[k], k);
  assert.deepEqual(back.routes[0].points, r.points);
  // an old layer without the fields: the defaults
  const old = decodeLayer({ cell: 0.5, nx: 4, nz: 4, x0: -1, z0: -1, routes: [{ id: 'old', name: 'Old', kind: 'path', points: [[0, 0], [4, 0]], width: 1.5 }] });
  assert.equal(old.routes[0].lanes, ROUTE_DEFAULTS.path.lanes);
  assert.equal(old.routes[0].station, 'none');
  assert.equal(old.routes[0].showcase, '');
  // a bridge (positive height) is drawn as its own deck above the ground, so the ground under it keeps its level
  const level = terrainAt(p, H, 0, 0).y - terrainAt(p0, H, 0, 0).y;
  assert.ok(Math.abs(level) < 1.5, `ground level ${level.toFixed(2)} m`);
  // underground: a negative height lowers it (on a ground 5 m deep: the world's floor stops a dig at 0)
  const p5 = P({ base: 5 });
  const low = stroke(p5, { ...s, base: p5.base, height: -3, station: 'none', roundabout: false, crossing: false, name: 'Tunnel' });
  const dug = terrainAt(low.p, H, 0, 0).y - terrainAt(p5, H, 0, 0).y;
  assert.ok(dug < -1.5, `dug ${dug.toFixed(2)} m`);
});

/* ---------------- the network: lanes, passes, roundabout, crossing, station, streetlight, waypoints, showcase ---------------- */

test('lanes: one lane is a one-way edge (forward only), two or more lanes go both ways', () => {
  const one = routeNet([route({ name: 'Path', kind: 'path', width: 2, lanes: 1, points: [[0, 0], [30, 0]] })]);
  assert.equal(one.edges[0].lanes, 1);
  assert.equal(one.edges[0].oneway, true);
  const a = one.nodes.find((n) => n.x === 0), b = one.nodes.find((n) => n.x === 30);
  assert.equal(a.neighbors.length, 1);
  assert.equal(b.neighbors.length, 0, 'no way back on a one-way edge');
  const two = routeNet([route({ name: 'Road', lanes: 2, points: [[0, 0], [30, 0]] })]);
  assert.equal(two.edges[0].lanes, 2);
  assert.equal(two.edges[0].oneway, false);
  assert.equal(two.nodes.find((n) => n.x === 0).neighbors.length, 1);
  assert.equal(two.nodes.find((n) => n.x === 30).neighbors.length, 1);
  const four = routeNet([route({ lanes: 4, points: [[0, 0], [30, 0]] })]);
  assert.equal(four.edges[0].lanes, 4);
  assert.equal(four.edges[0].speed, ROUTE_SPEEDS.highway);
});

test('waypoints at a junction snap into one node; different heights pass over and under without a junction', () => {
  const flat = routeNet([
    route({ name: 'A', points: [[0, 0], [40, 0]] }),
    route({ name: 'B', points: [[40, 0], [40, 40]] }),
  ]);
  assert.equal(flat.nodes.length, 3, 'the shared corner is one node');
  const j = flat.nodes.find((n) => n.x === 40 && n.z === 0);
  assert.equal(j.degree, 2);
  assert.deepEqual(j.routes, ['route-a', 'route-b'], 'by their ids');
  // a bridge over a road: no shared node, the edges cross, the upper one is named
  const cross = routeNet([
    route({ name: 'Low', points: [[-40, 0], [40, 0]], height: 0 }),
    route({ name: 'High', points: [[0, -40], [0, 40]], height: 8 }),
  ]);
  assert.equal(cross.nodes.length, 4, 'not joined at the crossing');
  assert.equal(cross.passes.length, 1);
  const p = cross.passes[0];
  const high = cross.edges.find((e) => e.route === 'route-high'), low = cross.edges.find((e) => e.route === 'route-low');
  assert.equal(p.upper, high.id);
  assert.equal(p.lower, low.id);
  assert.ok(Math.abs(p.x) < 0.01 && Math.abs(p.z) < 0.01);
  assert.equal(high.bridge, true);
  assert.equal(low.bridge, false);
  // an underground way under a road: the road is the upper one
  const tunnel = routeNet([
    route({ name: 'Road', points: [[-40, 0], [40, 0]], height: 0 }),
    route({ name: 'Tunnel', points: [[0, -40], [0, 40]], height: -4 }),
  ]);
  assert.equal(tunnel.passes.length, 1);
  assert.equal(tunnel.edges.find((e) => e.route === 'route-tunnel').underground, true);
  assert.equal(tunnel.edges[tunnel.passes[0].upper].route, 'route-road');
  // the same height: a junction, not a pass
  const same = routeNet([
    route({ name: 'A', points: [[-40, 0], [40, 0]], height: 5 }),
    route({ name: 'B', points: [[0, -40], [0, 40]], height: 5 }),
  ]);
  assert.equal(same.passes.length, 0);
});

test('roundabout: a ring with one arm for each route meeting there (3 ways)', () => {
  const net = routeNet([
    route({ name: 'West', points: [[-30, 0], [0, 0]], roundabout: true }),
    route({ name: 'North', points: [[0, -30], [0, 0]] }),
    route({ name: 'East', points: [[0, 0], [30, 0]] }),
  ]);
  assert.equal(net.roundabouts.length, 1);
  const rb = net.roundabouts[0];
  assert.equal(rb.arms.length, 3, 'one arm per way');
  assert.equal(rb.ring.length, 24);
  assert.ok(rb.radius >= 3);
  const node = net.nodes.find((n) => n.id === rb.node);
  assert.equal(node.degree, 3);
  assert.equal(node.roundabout, rb);
  assert.equal(node.x, 0);
  assert.equal(node.z, 0);
});

test('crossing: the route splits in two with a crossing node in the middle', () => {
  const net = routeNet([route({ name: 'Street', points: [[-20, 0], [20, 0]], crossing: true })]);
  assert.equal(net.edges.length, 2);
  assert.equal(net.crossings.length, 1);
  const c = net.crossings[0];
  assert.ok(Math.abs(c.x) < 0.01 && Math.abs(c.z) < 0.01, 'the crossing at the middle');
  const m = net.nodes.find((n) => n.id === c.node);
  assert.equal(m.crossing, true);
  assert.equal(m.degree, 2);
  assert.equal(net.nodes.length, 3);
  // no crossing: one edge
  const plain = routeNet([route({ points: [[-20, 0], [20, 0]] })]);
  assert.equal(plain.edges.length, 1);
  assert.equal(plain.crossings.length, 0);
});

test('station: a bus or train station at the route’s ends; none: no station', () => {
  const bus = routeNet([route({ name: 'High Street', points: [[-20, 0], [20, 0]], station: 'bus' })]);
  assert.equal(bus.stations.length, 2);
  assert.ok(bus.stations.every((s) => s.kind === 'bus' && s.name === 'High Street'));
  assert.deepEqual(bus.stations.map((s) => s.x).sort((a, b) => a - b), [-20, 20]);
  for (const s of bus.stations) assert.equal(bus.nodes.find((n) => n.id === s.node).station, 'bus');
  const train = routeNet([route({ kind: 'rail', name: 'Line', width: 4, surface: 'gravel', points: [[0, 0], [60, 0]], station: 'train' })]);
  assert.equal(train.stations.length, 2);
  assert.ok(train.stations.every((s) => s.kind === 'train'));
  assert.equal(routeNet([route({ points: [[0, 0], [20, 0]] })]).stations.length, 0);
});

test('streetlights: every ~24 m along the right side (offset by half the width + 1) or the middle', () => {
  const right = routeNet([route({ points: [[0, 0], [48, 0]], width: 12, streetlight: 'right' })], { lightStep: 24 });
  assert.ok(right.lights.length >= 3, `${right.lights.length} lights`);
  assert.ok(right.lights.every((l) => l.side === 'right'));
  // the right of the way east (a → b: +x) is +z
  for (const l of right.lights) assert.ok(Math.abs(l.z - (12 / 2 + 1)) < 0.01, `right side offset at z=${l.z}`);
  const middle = routeNet([route({ points: [[0, 0], [48, 0]], width: 12, streetlight: 'middle' })], { lightStep: 24 });
  assert.ok(middle.lights.length >= 3);
  assert.ok(middle.lights.every((l) => l.side === 'middle' && Math.abs(l.z) < 0.01), 'down the middle');
  assert.equal(routeNet([route({ points: [[0, 0], [48, 0]] })]).lights.length, 0);
});

test('waypoints for the AI: every ~15 m along the route when on; none when off', () => {
  const on = routeNet([route({ points: [[0, 0], [45, 0]], waypoints: true })], { waypointStep: 15 });
  assert.ok(on.waypoints.length >= 2, `${on.waypoints.length} waypoints`);
  assert.deepEqual(on.waypoints.map((w) => w.x).sort((a, b) => a - b), [15, 30]);
  assert.ok(on.waypoints.every((w) => w.z === 0 && w.edge === on.edges[0].id));
  const off = routeNet([route({ points: [[0, 0], [45, 0]] })], { waypointStep: 15 });
  assert.equal(off.waypoints.length, 0);
});

test('showcase: an object at the route’s first waypoint, with a kind by its name', () => {
  assert.equal(showcaseKind('Bus stop'), 'busStop');
  assert.equal(showcaseKind('Train station'), 'trainStation');
  assert.equal(showcaseKind('Old streetlight'), 'streetlight');
  assert.equal(showcaseKind('Town sign'), 'sign');
  assert.equal(showcaseKind('Fountain'), 'fountain');
  assert.equal(showcaseKind('Statue of a hero'), 'statue');
  assert.equal(showcaseKind('Mystery box'), 'sign');
  const net = routeNet([route({ name: 'Main', points: [[10, 20], [60, 20]], showcase: 'Fountain' })]);
  assert.equal(net.showcase.length, 1);
  assert.equal(net.showcase[0].type, 'Fountain');
  assert.equal(net.showcase[0].x, 10);
  assert.equal(net.showcase[0].z, 20);
  assert.equal(net.showcase[0].route, 'route-main');
  assert.ok(net.nodes.find((n) => n.x === 10 && n.z === 20).showcase.includes('Fountain'));
  const model = minimapModel(net, { width: 200, height: 200 });
  const mark = model.markers.find((m) => m.type === 'showcase');
  assert.ok(mark);
  assert.equal(mark.kind, 'fountain');
  assert.ok(model.lines.length === 1 && model.markers.some((m) => m.type === 'station') === false);
});

/* ---------------- routing over the network ---------------- */

test('routePathEdges: Dijkstra by time, one-way respected, a loop round to go back', () => {
  // a square: A(0,0) B(60,0) C(60,60) D(0,60); the top (A-B) and right (B-C) one-way forward,
  // the bottom (D-C) and left (A-D) two-way
  const net = routeNet([
    route({ name: 'Top', points: [[0, 0], [60, 0]], lanes: 1, kind: 'path', width: 2 }),
    route({ name: 'Right', points: [[60, 0], [60, 60]], lanes: 1, kind: 'path', width: 2 }),
    route({ name: 'Bottom', points: [[0, 60], [60, 60]], lanes: 2 }),
    route({ name: 'Left', points: [[0, 0], [0, 60]], lanes: 2 }),
  ]);
  const A = nearestNode(net, 0, 0), B = nearestNode(net, 60, 0), D = nearestNode(net, 0, 60);
  const ab = routePathEdges(net, A.id, B.id);
  assert.equal(ab.length, 1);
  assert.equal(ab[0].from, A.id);
  assert.equal(ab[0].to, B.id);
  // back from B to A: cannot go the wrong way up the one-way A-B; goes C-D-A (bottom and left both ways)
  const ba = routePathEdges(net, B.id, A.id);
  assert.ok(ba && ba.length === 3, `detour of ${ba?.length} edges`);
  assert.equal(ba[0].from, B.id);
  assert.equal(ba.at(-1).to, A.id);
  assert.equal(ba.at(-1).to, A.id);
  assert.deepEqual([ba[0].to, ba[1].to, ba[2].to], [nearestNode(net, 60, 60).id, D.id, A.id]);
  // the same node: an empty way
  assert.deepEqual(routePathEdges(net, A.id, A.id), []);
  // no way at all: an empty net or unknown nodes
  assert.equal(routePathEdges({ nodes: [], edges: [] }, 0, 1), null);
  assert.equal(routePathEdges(net, 0, 999), null);
});

test('planRouteNet: the AI’s way over the waypoints, from the nearest node to the nearest node, or null when far away', () => {
  const net = routeNet([
    route({ name: 'West', points: [[0, 0], [40, 0]], lanes: 2 }),
    route({ name: 'North', points: [[40, 0], [40, 40]], lanes: 2 }),
  ]);
  const path = planRouteNet(net, [2, 0, 2], [38, 0, 40], { baseY: 0 });
  assert.ok(path && path.length >= 3, 'a way over the corner node');
  assert.deepEqual([path[0][0], path[0][2]], [2, 2], 'starts where it is');
  assert.deepEqual([path.at(-1)[0], path.at(-1)[2]], [38, 40], 'ends at the target');
  // through the junction node (40, 0): a point of the way there
  assert.ok(path.some((q) => Math.abs(q[0] - 40) < 0.01 && Math.abs(q[2]) < 0.01), 'through the junction');
  // too far from the network: no way
  assert.equal(planRouteNet(net, [500, 0, 500], [38, 0, 40]), null);
  assert.equal(planRouteNet({ nodes: [], edges: [] }, [0, 0, 0], [10, 0, 10]), null);
  // the edge's height is added to its waypoints (a bridge at 6 m)
  const bridge = routeNet([route({ points: [[0, 0], [40, 0]], height: 6 })]);
  const over = planRouteNet(bridge, [1, 0, 1], [39, 0, 1], { baseY: 0 });
  assert.ok(over.slice(1, -1).every((q) => q[1] === 6), 'the bridge’s stretch at its height');
});

test('the AI driver plans over the connected route network (stepDriver: planRouteNet before the grid)', () => {
  const net = routeNet([
    route({ name: 'West', points: [[0, 0], [40, 0]], lanes: 2 }),
    route({ name: 'North', points: [[40, 0], [40, 40]], lanes: 2 }),
  ]);
  const car = makeCar(carSpec({}), {});
  car.x = 2;
  car.y = 0;
  car.z = 2;
  car.yaw = 0;
  driveTo(car, [38, 0, 40], { speed: 8 });
  stepDriver(car, 0.016, { routeNet: net });
  const D = car.drive;
  assert.ok(D.path?.length >= 3, 'a planned way');
  assert.deepEqual(D.log[0], `plan:${D.path.length}`);
  assert.deepEqual([D.path[0][0], D.path[0][2]], [2, 2]);
  assert.deepEqual([D.path.at(-1)[0], D.path.at(-1)[2]], [38, 40]);
  assert.ok(D.path.some((q) => Math.abs(q[0] - 40) < 0.01 && Math.abs(q[2]) < 0.01), 'along the network’s corner');
  // worldRouteNet reads the terrain’s own routes (its layer) in the world frame
  const p0 = P();
  const D0 = layerFor(p0);
  applyStroke(D0, { tool: 'route', kind: 'highway', width: 10, shoulder: 2, surface: 'paving', lanes: 2, points: [[-10, 0], [10, 0]], base: p0.base }, groundSampler(terrainField(p0, H)));
  const w = { h: H, objectTree: [{ rec: { x: 100, z: 0, type: 'terrain', params: { name: 'T', layer: encodeLayer(D0) } } }] };
  const wn = worldRouteNet(w);
  assert.equal(wn.edges.length, 1);
  assert.deepEqual(wn.edges[0].points, [[90, 0], [110, 0]], 'the terrain’s routes moved to its place in the world');
});

/* ---------------- the city over the same network ---------------- */

/** A crossroads of an avenue (west–east) and a street (north–south) with a station by the junction. */
function town() {
  return {
    roads: {
      nodes: [
        { id: 0, p: [10, 100] },
        { id: 1, p: [100, 100] },
        { id: 2, p: [190, 100] },
        { id: 3, p: [100, 10] },
        { id: 4, p: [100, 190] },
      ],
      edges: [
        { id: 0, a: 0, b: 1, lanes: 4, speed: 13.9, kind: 'avenue' },
        { id: 1, a: 1, b: 2, lanes: 4, speed: 13.9, kind: 'avenue' },
        { id: 2, a: 3, b: 1, lanes: 2, speed: 8.3, kind: 'street' },
        { id: 3, a: 1, b: 4, lanes: 2, speed: 8.3, kind: 'street' },
      ],
    },
    blocks: [],
    buildings: [],
    parking: [],
    entry: { p: [10, 100], road: 0 },
    stations: [{ id: 'st', name: 'Central', kind: 'station', entrances: [{ p: [100, 100] }] }],
  };
}
const fakeSim = () => ({
  world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 },
  weather: { time: 8, day: 100, year: 2026, clock: 'fixed' },
  ai: null,
});

test('city routing: the layout’s roads become the route network (lanes, avenue crossing, streetlights, station) and a way over it', () => {
  const origin = [100, 0, 50];
  const L = town();
  const net = routeNetFromCityLayout(L, { origin });
  assert.equal(net.city, true);
  assert.equal(net.nodes.length, 5);
  assert.equal(net.edges.length, 4);
  assert.deepEqual([net.nodes[0].x, net.nodes[0].z], [110, 150], 'moved by the place’s origin');
  const ave = net.edges.find((e) => e.cityEdge === 0);
  assert.equal(ave.lanes, 4);
  assert.equal(ave.oneway, false);
  assert.equal(ave.crossing, true, 'an avenue has crossings');
  assert.equal(ave.streetlight, 'right');
  assert.ok(ave.waypoints.length > 0, 'waypoints along an avenue for the AI');
  const street = net.edges.find((e) => e.cityEdge === 3);
  assert.equal(street.lanes, 2);
  assert.equal(street.crossing, false);
  assert.equal(net.stations.length, 1);
  assert.equal(net.stations[0].kind, 'train');
  assert.equal(net.stations[0].name, 'Central');
  assert.equal(net.stations[0].node, 1, 'the station on the node nearest its door');
  // the way along the avenue then down the street: edge 0 then edge 3
  const path = routePathEdges(net, 0, 4);
  assert.ok(path && path.length === 2);
  assert.deepEqual(path.map((s) => net.edges[s.edge].cityEdge), [0, 3]);
  assert.deepEqual([path[0].from, path[0].to, path[1].to], [0, 1, 4]);
  // the same roads as terrain-format routes
  const routes = cityLayoutRoutes(L, { origin });
  assert.equal(routes.length, 4);
  assert.ok(routes.every((r) => r.kind === 'road' && r.points.length === 2 && r.width > 0));
  assert.equal(routes[0].lanes, 4);
  assert.deepEqual(routes[0].points, [[110, 150], [200, 150]]);
  // the mini map of the city network: its lines and its station mark
  const model = minimapModel(net, { width: 190, height: 190 });
  assert.equal(model.lines.length, 4);
  assert.ok(model.markers.some((m) => m.type === 'station' && m.kind === 'train' && m.name === 'Central'));
});

test('city traffic routes over the same network: a car sent down the street plans the route net’s way', () => {
  const sim = fakeSim();
  const city = cityLife(sim, town(), { residents: 0, cars: 0, seed: 1, buses: false, police: false, origin: [100, 0, 50] });
  assert.ok(city.routeNet && city.routes.length === 4);
  // on the avenue’s first edge (west → junction), sent to the south street (edge 3, from the junction)
  const c = addCar(city, null);
  c.e = 0;
  c.dir = 1;
  c.s = 0;
  driveCar(city, c, { e: 3, dir: 1, s: 10 });
  // (a parked car pulls out on its first step; that step plans its way)
  for (let k = 0; k < 5 && !c.route; k++) stepTraffic(city, 0.1, (city.t += 0.1));
  assert.ok(c.route && c.route.length >= 2, `a way of ${c.route?.length} lanes`);
  assert.deepEqual(c.route[0], [0, 1], 'from its lane on the avenue');
  assert.deepEqual(c.route.at(-1), [3, 1], 'to the lane on the south street');
  assert.ok(c.lanes && c.lanes.length === c.route.length, 'a lane for each');
});
