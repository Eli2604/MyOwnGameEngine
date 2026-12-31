import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { isBakedCity } from '../src/world/gen/city/cityBake.js';
import { placesTransitRoutes, sceneTransitRoutes } from '../src/world/transport/routes/transitRoutes.js';
import { makeService, stepService } from '../src/world/transport/routes/service.js';
import { stationsOf, stopPlace } from '../src/world/transport/routes/routes.js';
import { routeNetwork, networkWay } from '../src/world/transport/routes/network.js';
import { makeTravellers, travellersStep, travellerAt, carPoses } from '../src/world/life/travellers.js';
import { posNow } from '../src/world/life/life.js';
import REGION from '../src/files/rules/region.json' with { type: 'json' };

/**
 * The region scene (FEAT-272, WP-REGION: tools/authoring/makeRegion.mjs): three cities on a coast, each with its
 * airport, station, bus stop (and a harbour at the coastal ones), linked by one airway, railways, roads and a sea lane;
 * its lines run by the service across its places; an airport's travellers through the terminal to the gates.
 */
void MATERIALS;
const scene = diskScene('region');
const copy = (o) => JSON.parse(JSON.stringify(o));
const Z = scene.zones;
const DAY = 86400;
const at = (h) => 172 * DAY + h * 3600;

test('the region loads from its file: cities baked, airports converted, nothing to generate', () => {
  assert.equal(scene.places, true);
  for (const C of REGION.cities) {
    const zd = Z[C.key];
    assert.ok(zd, C.key);
    assert.ok(isBakedCity(zd), `${C.key}: baked`);
    assert.ok(!zd.objects.some((o) => o.type === 'cityStreets'), `${C.key}: no streets object to lay out`);
    assert.ok(zd.city.layout.buildings.length > 20, `${C.key}: its buildings`);
    assert.ok(zd.objects.filter((o) => o.type === 'cityBuilding').every((o) => o.params.file), `${C.key}: each building its file`);
    // (its insides its own keys)
    assert.ok(Object.keys(Z).some((k) => k.startsWith(C.insides) && Z[k].interior), `${C.key}: its insides`);
    const ap = Z[`${C.key}Airport`];
    const objs = ap.objects.filter((o) => o.type === 'imported').map((o) => o.params.id);
    assert.deepEqual(objs.sort(), ['buildings/airport/parking-tower', 'buildings/airport/terminal']);
    assert.ok(ap.travellers?.gates && Object.keys(ap.travellers.gates).length === REGION.airport.gates, `${C.key}: its travellers' gates`);
    assert.ok(Z[`${C.key}Coast`], `${C.key}: its coast`);
  }
  // one airway over the three airports, each converted (its own layout, its terminal the object)
  const air = placesTransitRoutes(scene, 'portCityAirport').filter((r) => r.mode === 'air');
  assert.equal(air.length, 1);
  assert.equal(air[0].stops.length, 3);
  for (const q of air[0].stops) assert.ok(q.layout?.custom && q.layout.object === 'buildings/airport/terminal', q.id);
});

test('the routes and stations link: every line through the network of its mode', () => {
  const routes = placesTransitRoutes(scene, 'portCityAirport');
  const S = stationsOf(routes);
  const ids = new Set();
  for (const L of scene.transport.lines) for (const q of L.stops) (ids.add(q.station), assert.ok(S.has(q.station), `${L.name}: ${q.station}`));
  for (const [mode, from, to] of [['rail', 'stop-portCity-station-A', 'stop-eastgate-station-A'], ['rail', 'stop-saltmere-station-A', 'stop-eastgate-station-A'], ['rail', 'stop-portCity-station-A', 'stop-port-city-airport-rail'], ['road', 'stop-portCity-centre', 'stop-eastgate-centre'], ['road', 'stop-portCity-centre', 'stop-port-city-airport-bus']]) {
    const net = routeNetwork(routes, { mode });
    const a = S.get(from), b = S.get(to);
    const way = networkWay(net, { route: a.route, s: a.stop.s }, { route: b.route, s: b.stop.s });
    assert.ok(way && way.length > 2, `${from} → ${to}: along the ${mode} network`);
  }
  // the same station in two places' frames: their origins apart
  const o1 = Z.portCityAirport.origin, o2 = Z.saltmereAirport.origin;
  const p1 = stopPlace(S.get('stop-saltmere-airport').route, S.get('stop-saltmere-airport').stop);
  const S2 = stationsOf(placesTransitRoutes(scene, 'saltmereAirport'));
  const p2 = stopPlace(S2.get('stop-saltmere-airport').route, S2.get('stop-saltmere-airport').stop);
  assert.ok(Math.abs(p1.x + o1[0] - (p2.x + o2[0])) < 0.01 && Math.abs(p1.z + o1[2] - (p2.z + o2[2])) < 0.01);
  // the editor's pane reads the same (a world of places: all its places')
  assert.equal(sceneTransitRoutes({ ...scene, zone: 'portCityAirport' }).length, routes.length);
});

test('the timetable runs a flight and a train between two cities', () => {
  const svc = makeService({ routes: placesTransitRoutes(scene, 'portCityAirport'), transport: scene.transport, t: at(7.5), year: 2026 });
  assert.deepEqual(svc.errors, []);
  stepService(svc, 3 * 3600);
  const L = svc.log;
  const has = (what, line, station) => L.some((e) => e.what === what && e.line === line && (!station || e.station === station));
  assert.ok(has('depart', 'line-ra-100', 'stop-port-city-airport'), 'RA 100 leaves Port City');
  assert.ok(has('arrive', 'line-ra-100', 'stop-saltmere-airport'), 'and lands at Saltmere');
  assert.ok(L.some((e) => e.what === 'takeoff') && L.some((e) => e.what === 'landed'));
  assert.ok(has('arrive', 'line-r1', 'stop-eastgate-station-A') && has('arrive', 'line-r1', 'stop-portCity-station-A'), 'R1 both ways');
  assert.ok(has('arrive', 'line-x2', 'stop-eastgate-centre'), 'the coach between the cities');
  assert.ok(has('arrive', 'line-f1', 'stop-saltmere-port'), 'the ferry');
  assert.ok(L.filter((e) => e.what === 'arrive' && e.line === 'line-ra-100').every((e) => e.off >= 0), 'the arrivals say how many got off');
  assert.ok(svc.stats.lateMax < 120, `on time (late at most ${svc.stats.lateMax} s)`);
});

test('the travellers: by car, bus and train through the terminal to a gate and onto a flight, and off one', () => {
  const key = 'portCityAirport';
  const def = Z[key].travellers;
  const svc = makeService({ routes: placesTransitRoutes(scene, key), transport: scene.transport, t: at(7.5), year: 2026 });
  const T = makeTravellers(copy(def));
  let seen = null;
  for (let k = 0; k < 3 * 3600; k += 2) {
    stepService(svc, 2);
    travellersStep(T, svc);
    // (one at his gate: where its door is)
    seen ??= T.people.find((a) => a.stage === 'gate' && svc.t > a.atGateT + 5);
  }
  const S = T.stats;
  assert.ok(S.left > 0 && S.byCar > 0 && S.byBus > 0 && S.byTrain > 0, JSON.stringify(S));
  assert.ok(S.atGate > 0 && S.boarded > 0, `at the gates ${S.atGate}, on board ${S.boarded}`);
  assert.ok(S.arrived > 0 && S.carsIn > 0 && S.carsOut > 0, JSON.stringify(S));
  assert.ok(seen, 'one waiting at a gate');
  const g = def.gates[seen.gate];
  const p = travellerAt(T, seen, seen.atGateT + 1).p;
  assert.ok(Math.hypot(p[0] - g[0], p[2] - g[2]) < 3, 'at his gate');
  // the cars: on the road and the ramps, parked on the tower's decks
  const C = carPoses(T);
  assert.ok(C.some((c) => c.parked), 'parked in the tower');
  const decks = new Set(def.tower.lifts.map((q) => q[1]));
  assert.ok(C.filter((c) => c.parked).every((c) => decks.has(c.y)), 'on a deck');
});

test('a place of the region built: its service with every place\'s stations, its travellers people of the world', () => {
  const sim = createSimulation({ ...copy(scene), zone: 'portCityAirport', noFire: true });
  const w = sim.world;
  assert.ok(w.transit, 'its lines');
  assert.ok(stationsOf(w.transit.routes).has('stop-saltmere-airport'), 'a station of another place');
  assert.ok(w.travellers, 'its travellers');
  w.travellers.focus = Z.portCityAirport.travellers.doors[1];
  // (the sky's clock on 10 s a step, as the page's sky moves it: the service and its travellers keep to it)
  for (let k = 0; k < 30; k++) {
    sim.weather.time += 10 / 3600;
    sim.step(0.5);
  }
  assert.ok(w.transit.svc, 'the service running');
  assert.ok(w.travellers.people.length > 0, 'travellers about');
  assert.ok(w.enemies.some((e) => e.traveller && e.civilian), 'the near ones people of the world');
});

test('a city of the region alive: its people and cars move in a minute, the service\'s vehicles out, the clock set back', () => {
  const sim = createSimulation({ ...copy(scene), zone: 'portCity', noFire: true });
  const w = sim.world;
  const C = w.city;
  assert.ok(C?.residents.length > 100 && C.cars.length > 50, 'its residents and cars');
  assert.equal(sim.weather.day, REGION.start.day, 'a weekday: the city on its way to work');
  const people = () => C.residents.map((r) => (posNow(C, r), [r.p[0], r.p[2]]));
  const cars = () => C.cars.map((c) => [c.x, c.z]);
  const moved = (A, B) => A.filter((p, i) => Math.hypot(p[0] - B[i][0], p[1] - B[i][1]) > 1).length;
  // (a simulated minute, the sky's clock moved as the page moves it)
  const run = (s, each) => {
    for (let k = 0; k < s * 2; k++) {
      sim.weather.time += 0.5 / 3600;
      sim.step(0.5);
      each?.();
    }
  };
  const p0 = people(), c0 = cars();
  run(60);
  const p1 = people(), c1 = cars();
  assert.ok(moved(p0, p1) >= 3, `people on their way (${moved(p0, p1)} moved over a metre)`);
  assert.ok(moved(c0, c1) >= 2, `cars driving (${moved(c0, c1)} moved over a metre)`);
  const svc = w.transit.svc;
  assert.ok(svc.vehicles.length > 0, 'the service\'s vehicles out');
  // (the planes at their gates till 08:00; the airport buses leave at 07:50)
  const seen = new Map();
  let far = 0;
  run(360, () => {
    for (const v of svc.vehicles) {
      if (!seen.has(v)) seen.set(v, [v.x, v.z]);
      const p = seen.get(v);
      far = Math.max(far, Math.hypot(v.x - p[0], v.z - p[1]));
    }
  });
  assert.ok(far > 50, `a bus, train or plane on its way (the farthest ${far.toFixed(0)} m)`);
  assert.ok(svc.log.some((e) => e.what === 'depart'), 'departures on time');
  // the clock set back two days (the sky panel): everyone's day made again from then, not stuck in the old plan's first
  sim.weather.day -= 2;
  run(1);
  const late = C.residents.filter((r) => !r.dead && r.cur && r.cur.from > C.t + 60);
  assert.equal(late.length, 0, `nobody in an activity still to come (${late.length})`);
  const p2 = people();
  run(300);
  assert.ok(moved(p2, people()) >= 5, 'and the city goes on from there');
});
