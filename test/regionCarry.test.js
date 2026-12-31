import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { diskScene } from '../src/files/sceneKeys.js';
import { placesTransitRoutes } from '../src/world/transport/routes/transitRoutes.js';
import { makeService, warmService, stepService, serviceVehicles } from '../src/world/transport/routes/service.js';
import { carryService, carryTransit } from '../src/world/transport/routes/carryService.js';
import { makeTravellers, travellersStep } from '../src/world/life/travellers.js';
import { placeLands, landAt, otherFar, groundNear, FAR_VIEW } from '../src/render/farView.js';
import { TransitRenderer } from '../src/render/transit.js';

/**
 * The region's vehicles across its places (FEAT-272, WP-REGION2): the place that takes over runs the service of the
 * one it takes over from, moved into its frame (world/transport/routes/carryService.js), so a vehicle crossing into
 * it keeps its trip and timing and none is doubled; a vehicle in another place drawn on that place's ground, by its
 * distance plain or not at all (render/transit.js, render/farView.js placeLands).
 */
const scene = diskScene('region');
const Z = scene.zones;
const copy = (o) => JSON.parse(JSON.stringify(o));
const DAY = 86400;
const at = (h) => 172 * DAY + h * 3600;
const routesOf = (key) => placesTransitRoutes(scene, key);
const offset = (a, b) => Z[b].origin.map((v, k) => v - Z[a].origin[k]);
/** The place whose box holds (x, z) in place `key`'s frame. */
const placeOf = (key, x, z) => {
  const o = Z[key].origin;
  for (const [k, q] of Object.entries(Z)) {
    if (!q.origin || q.interior || q.indoor) continue;
    const px = x + o[0] - q.origin[0], pz = z + o[2] - q.origin[2];
    if (px >= 0 && pz >= 0 && px < q.world.size[0] && pz < q.world.size[2]) return k;
  }
  return null;
};

/** Carried at hour h (a flight at `stage` then) from A into B, both stepped twenty minutes side by side. */
function carriedInStep(h, stage, A = 'portCityAirport', B = 'portCity') {
  // (a weekday morning, two hours run: trains, buses and flights out)
  const a = warmService({ routes: routesOf(A), transport: scene.transport, t: at(h), year: 2026 });
  assert.deepEqual(a.errors, []);
  assert.ok(a.vehicles.some((v) => v.fl?.stage === stage), `a flight ${stage}`);
  const d = offset(A, B);
  const b = carryService(a, makeService({ routes: routesOf(B), transport: scene.transport, t: at(h), year: 2026 }), d);
  assert.ok(b, 'carried');
  assert.equal(b.vehicles.length, a.vehicles.length);
  // (never doubled: one vehicle a trip, the ids unique)
  const ids = new Set(b.vehicles.map((v) => v.id));
  assert.equal(ids.size, b.vehicles.length);
  const onTrip = b.vehicles.filter((v) => v.trip).map((v) => v.trip.id);
  assert.equal(new Set(onTrip).size, onTrip.length);
  for (const v of b.vehicles) if (v.trip) assert.equal(v.trip.vehicle, v, `${v.id}: its trip's vehicle`);
  // stepped side by side for twenty minutes: each where the other has it (its place moved by the two origins), on the
  // same trip, as late, as full
  const trips = new Map(a.vehicles.filter((v) => v.trip).map((v) => [v.id, v.trip.id]));
  let crossed = null;
  const was = new Map(serviceVehicles(a).map((v) => [v.id, placeOf(A, v.x, v.z)]));
  for (let k = 0; k < 40; k++) {
    stepService(a, 30);
    stepService(b, 30);
    const VB = new Map(serviceVehicles(b).map((v) => [v.id, v]));
    for (const v of serviceVehicles(a)) {
      const w = VB.get(v.id);
      assert.ok(w, `${v.id} in both`);
      assert.ok(Math.hypot(v.x - d[0] - w.x, v.z - d[2] - w.z) < 1e-6, `${v.id}: where the other has it`);
      assert.equal(w.phase, v.phase);
      assert.equal(w.load, v.load);
      assert.equal(w.delay, v.delay);
      if (v.y != null) assert.ok(Math.abs(v.y - w.y) < 1e-6, `${v.id}: as high`);
      const p0 = was.get(v.id), p1 = placeOf(A, v.x, v.z);
      if (!crossed && p0 && p1 && p0 !== p1 && trips.get(v.id) && b.vehicles.find((u) => u.id === v.id)?.trip?.id === trips.get(v.id)) crossed = { id: v.id, from: p0, to: p1 };
    }
  }
  assert.ok(crossed, 'a vehicle crossed from one place into another on the trip it had');
  // (the same events in both: departures and arrivals, at the same times)
  const ev = (s) => s.log.filter((e) => e.what === 'depart' || e.what === 'arrive').map((e) => `${e.what} ${e.vehicle} ${e.station} ${e.t}`);
  assert.deepEqual(ev(b), ev(a));
  assert.ok(ev(a).length > 10);
}

test('a service carried into the next place: the same vehicles on the same trips, in step after it (a flight in the air)', () => carriedInStep(8.03, 'enroute'));
test('a service carried into the next place: a flight landing carried with its approach and its runway', () => carriedInStep(8.07, 'landing', 'eastgate', 'saltmereCoast'));

test('the place taking over lets its own service go: none doubled, its travellers kept in the queue at their gate', () => {
  const A = 'portCity', B = 'portCityAirport';
  const t = at(7.5);
  // (the airport's own service and its travellers, run an hour: some at their gate in its queue)
  const own = makeService({ routes: routesOf(B), transport: scene.transport, t, year: 2026 });
  const T = makeTravellers(copy(Z[B].travellers));
  const from = makeService({ routes: routesOf(A), transport: scene.transport, t, year: 2026 });
  for (let k = 0; k < 3600; k += 2) {
    stepService(own, 2);
    travellersStep(T, own);
    stepService(from, 2);
  }
  const waiting = T.people.filter((p) => p.pax && (own.waiting.get(T.def.airport) ?? []).includes(p.pax));
  assert.ok(waiting.length > 0, 'travellers waiting at a gate');
  const toWorld = { transit: { routes: routesOf(B), transport: scene.transport, svc: own }, travellers: T };
  const svc = carryTransit({ transit: { svc: from } }, toWorld, offset(A, B));
  assert.ok(svc && toWorld.transit.svc === svc && svc !== own, 'the carried one runs');
  assert.equal(svc.vehicles.length, from.vehicles.length, 'its own vehicles let go: none doubled');
  const onTrip = svc.vehicles.filter((v) => v.trip).map((v) => v.trip.id);
  assert.equal(new Set(onTrip).size, onTrip.length);
  const q = svc.waiting.get(T.def.airport);
  for (const p of waiting) assert.ok(q.includes(p.pax), `${p.id}: still in the queue`);
  for (const p of T.people) if (p.trip) assert.ok(svc.trips.includes(p.trip) || !own.trips.includes(p.trip), `${p.id}: his flight the new service's`);
  // (and on: the flight comes, they board)
  const boarded = T.stats.boarded;
  for (let k = 0; k < 2 * 3600; k += 2) {
    stepService(svc, 2);
    travellersStep(T, svc);
  }
  assert.ok(T.stats.boarded > boarded, 'they board the carried service\'s flights');
  // (two services of different lines: not carried, the place keeps its own)
  assert.equal(carryService(from, makeService({ routes: routesOf(B), transport: { lines: scene.transport.lines.slice(0, 2) }, t, year: 2026 }), [0, 0, 0]), null);
});

test('a vehicle in another place on that place\'s ground, by its distance plain or not drawn', () => {
  const key = 'country1';
  const L = placeLands(Z, key);
  assert.ok(L.length >= 13);
  // (Port City beside it, its land at the same height; the coast's land 8 m lower in its frame, the same in the world)
  assert.equal(landAt(L, 500, 100, 'rail'), 2);
  assert.equal(landAt(L, 100, 320, 'road'), 2);
  assert.equal(landAt(L, 100, 500, 'sea'), -2, 'the coast\'s sea');
  assert.equal(landAt(L, -50, -900), null, 'in no place');
  // (the renderer: the land's height off this world, the other place's own ground when it is built and near)
  const R = new TransitRenderer(new THREE.Group());
  const nx = 400, nz = 300;
  const W = { nx, nz, h: 1, size: [nx, 4, nz], colTop: new Int16Array(nx * nz).fill(4), placeLands: L, beyondBuilt: null };
  R.setWorld(W);
  R.cam = [380, 50, 150];
  assert.equal(R.yAt('rail', 200, 150), 5, 'its own ground');
  assert.equal(R.yAt('rail', 500, 100), 2, 'Port City\'s land, not this world\'s edge (5)');
  assert.equal(R.yAt('sea', 100, 500), -2);
  const city = { nx: 300, nz: 300, h: 1, colTop: new Int16Array(300 * 300).fill(6) };
  W.beyondBuilt = (x, z) => (x >= 400 && x < 700 && z >= 0 && z < 300 ? { name: 'portCity', world: city, d: [400, 0, 0] } : null);
  assert.equal(R.yAt('rail', 450, 100), 7, 'the built place\'s own ground near the camera');
  R.cam = [-2000, 50, 150];
  assert.ok(!groundNear(2450));
  assert.equal(R.yAt('rail', 450, 100), 2, 'far: its land\'s height (its world not read)');
  const V = FAR_VIEW.vehicles;
  assert.equal(otherFar(V.otherPlain - 1), null);
  assert.equal(otherFar(V.otherPlain + 1), 'plain');
  assert.equal(otherFar(V.otherHide + 1), 'hide');
  R.dispose();
});
