// FEAT-238 WP-TRAFFIC2: the city's own cars (world/transport/routes/traffic.js) on the road traffic's model (world/transport/routes/flow.js):
// the ordinary cars far from the focus as flow (its far model's speed), MOBIL near, the streets' live counts; the
// buses, patrols and the emergency services as before; no focus (a headless city): all near, as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, setCityTime, weekday, advanceCity } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { cityTrafficCounts } from '../src/world/transport/routes/traffic.js';
import { lightOf, laneEnd } from '../src/world/gen/city/streets.js';
import { roadTrafficCounts } from '../src/world/transport/routes/roadTrafficHook.js';
import { TRAFFIC_RULES } from '../src/world/transport/routes/flowSpec.js';

/** A city of 600 × 600 m in its morning, most of its cars sent driving (the ambient ones and half the owners'). */
function busyCity(focus) {
  const layout = cityLayout({ seed: 7, size: [600, 600] });
  const sim = { world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 8, day: 100, year: 2026, clock: 'fixed' }, ai: null };
  const city = cityLife(sim, layout, { residents: 300, cars: 200, seed: 3, physics: false });
  let d = Math.floor(city.t / 86400);
  while (weekday(city, d) !== 2) d++;
  setCityTime(city, 7.6, d);
  city.focus = focus === 'corner' ? [city.S.nodes[0].x, 0, city.S.nodes[0].z] : focus;
  const kick = () => {
    for (const c of city.cars) if (c.state === 'parked' && (c.ambient || (c.owner && c.id % 2))) (c.ambient = true), (c.wait = city.t);
  };
  const run = (seconds, each) => {
    for (let k = 0; k < seconds * 4; k++) {
      if (k % 400 === 0) kick();
      ((city.t += 0.25), advanceCity(city, sim, 0.25, 0.25));
      each?.(k);
    }
  };
  return { sim, city, run };
}

test('no focus (a headless city): every car near, as before', { timeout: 120000 }, () => {
  const { city, run } = busyCity(null);
  let flow = 0;
  run(120, () => (flow += city.cars.filter((c) => c.flow).length));
  assert.equal(flow, 0);
  assert.ok(city.cars.filter((c) => c.state === 'drive').length > 40);
});

test('far from the focus the ordinary cars are flow; the buses never; none added or dropped; they drive, stop at red lights and park', { timeout: 180000 }, () => {
  const { city, run } = busyCity('corner');
  // (the ordinary cars: the emergency services come and go of their own)
  const ordinary = new Set(city.cars.filter((c) => !c.emergency && c.kind !== 'bus' && c.kind !== 'police'));
  const F = city.focus;
  let flowSeen = 0, busFlow = 0, atRed = 0, queued = 0, maxQueue = 0, wrongLod = 0;
  const parkedFromFlow = new Set();
  const wasFlow = new Set();
  run(300, (k) => {
    if (k % 8) return;
    for (const c of city.cars) {
      if (c.flow) {
        flowSeen++;
        wasFlow.add(c);
        if (c.kind === 'bus' || c.patrol || c.emergency) busFlow++;
        const d = Math.hypot(c.x - F[0], c.z - F[2]);
        if (d < TRAFFIC_RULES.city.near - TRAFFIC_RULES.city.margin - 15) wrongLod++;
        // (stopped at its stop line on red)
        const E = city.S.edges[c.e];
        const n = laneEnd(city.S, c.e, c.dir);
        if (c.v < 0.3 && c.s > 0 && E.laneLen - c.s - c.len / 2 < 4 && city.S.nodes[n].ctrl === 'signal' && lightOf(city.S, n, c.e, city.t) === 'red') atRed++;
      } else if (c.state === 'parked' && wasFlow.has(c)) parkedFromFlow.add(c);
    }
    const C = cityTrafficCounts(city);
    queued = Math.max(queued, C.queues.length);
    maxQueue = Math.max(maxQueue, ...C.queues.map((q) => q.length), 0);
  });
  console.log(`  the city's cars on the flow model: ${flowSeen} looks at a car as flow, ${atRed} waiting at red, queues up to ${maxQueue.toFixed(0)} m (${queued} at once), ${parkedFromFlow.size} parked after driving as flow`);
  assert.ok([...ordinary].every((c) => city.cars.includes(c)), 'none of the ordinary cars dropped');
  assert.ok(flowSeen > 1000, `cars as flow (${flowSeen} looks)`);
  assert.equal(busFlow, 0, 'no bus, patrol or emergency vehicle as flow');
  assert.equal(wrongLod, 0, 'flow only far from the focus');
  assert.ok(atRed > 0, `flow cars waiting at red lights (${atRed} looks)`);
  assert.ok(maxQueue > 10, `queues at the lights (${maxQueue.toFixed(0)} m)`);
  assert.ok(parkedFromFlow.size > 5, `flow cars at the end of their way, parked (${parkedFromFlow.size})`);
  // none into the one ahead in its lane
  for (const L of city.lanes.values()) for (let i = 1; i < L.length; i++) assert.ok(L[i - 1].s - L[i].s > (L[i - 1].len + L[i].len) / 2 - 0.5, 'no overlap in a lane');
});

test('the focus comes to a car: it is near again where it was (its lane, its place, its way); the counts as the routes’', { timeout: 120000 }, () => {
  const { city, run } = busyCity('corner');
  run(120);
  const c = city.cars.find((q) => q.flow && q.s > 5);
  assert.ok(c, 'a car as flow');
  const was = { e: c.e, dir: c.dir, lane: c.lane, s: c.s, route: c.route };
  city.focus = [c.x, 0, c.z];
  ((city.t += 0.05), advanceCity(city, city.sim, 0.05, 0.05));
  assert.equal(c.flow, false);
  assert.equal(c.e, was.e);
  assert.equal(c.lane, was.lane);
  assert.ok(Math.abs(c.s - was.s) < 2, `its place kept (${was.s.toFixed(1)} → ${c.s.toFixed(1)})`);
  assert.equal(c.route, was.route);
  // the streets' counts: in the routing pane's too (the world's city)
  const C = cityTrafficCounts(city);
  assert.equal(C.vehicles, city.cars.filter((q) => q.state === 'drive').length);
  assert.equal(C.near + C.flow, C.vehicles);
  assert.ok(Object.keys(C.routes).every((k) => k.startsWith('city-')));
  const R = roadTrafficCounts({ city });
  assert.equal(R.vehicles, C.vehicles);
});

test('MOBIL on the city’s streets: near, drivers change lane on a straight of two lanes a way, eased across', { timeout: 120000 }, () => {
  const { city, run } = busyCity([300, 0, 300]);
  city.focus = null;
  let changes = 0, eased = 0;
  run(240, () => {
    for (const c of city.cars) if (c.lat) eased++;
  });
  for (const c of city.cars) changes += c.log.filter((l) => l === 'lane change').length;
  console.log(`  MOBIL in the city: ${changes} lane changes in 4 minutes`);
  assert.ok(changes > 0, `${changes} lane changes`);
  assert.ok(eased > 0, 'eased across');
});
