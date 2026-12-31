import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop, polyline } from '../src/world/transport/routes/routes.js';
import { makeService, stepService, serviceVehicles, stepTransit } from '../src/world/transport/routes/service.js';
import { chooseRunwayEnd, headwind } from '../src/world/transport/air/windRunway.js';
import { AIR_RULES } from '../src/world/transport/air/aircraft.js';

/**
 * The runway's end chosen by the wind (FEAT-238, WP-AIR2: air/windRunway.js, air/flights.js runwayEndOf): take-offs
 * and landings into the wind from the world's weather, the end kept with a margin so it does not flap, a flight
 * turning out after a take-off away from its way, a downwind leg to land from ahead, and a flight whose end changed
 * while it flew going round to the new one.
 */
const H = 3600;
const DEG = Math.PI / 180;
const RW = [{ id: 'R1', dir: [1, 0] }];

test('the end into the wind; kept with a wind across it or veering a little; changed when its tailwind is over the margin; calm keeps it', () => {
  const margin = AIR_RULES.runway.tailwind, calm = AIR_RULES.runway.calm;
  const o = { margin, calm };
  assert.ok(Math.abs(headwind([1, 0], { speed: 5, dir: Math.PI }) - 5) < 1e-9, 'a wind blowing towards −x is a headwind going +x');
  assert.ok(Math.abs(headwind([1, 0], { speed: 5, dir: 0 }) + 5) < 1e-9);
  // a wind towards +x (from the west): off and in going −x, the runway's end way
  let e = chooseRunwayEnd(RW, { speed: 5, dir: 0 }, null, o);
  assert.equal(e.way, -1);
  assert.ok(Math.abs(e.headwind - 5) < 1e-9);
  // veering through across the runway: kept while its tailwind is under the margin
  for (const d of [60, 85, 95, 110]) {
    e = chooseRunwayEnd(RW, { speed: 5, dir: d * DEG }, { id: 'R1', way: -1 }, o);
    assert.equal(e.way, -1, `kept at ${d}°`);
  }
  // round to towards −x: the tailwind 5 m/s is over the margin, the other end taken
  e = chooseRunwayEnd(RW, { speed: 5, dir: 180 * DEG }, { id: 'R1', way: -1 }, o);
  assert.equal(e.way, 1);
  // a light one behind it (2 m/s): kept
  assert.equal(chooseRunwayEnd(RW, { speed: 2, dir: 180 * DEG }, { id: 'R1', way: -1 }, o).way, -1);
  // calm: the end in use kept; none in use, none (each flight its own way)
  assert.equal(chooseRunwayEnd(RW, { speed: 0.5, dir: 180 * DEG }, { id: 'R1', way: -1 }, o).way, -1);
  assert.equal(chooseRunwayEnd(RW, { speed: 0, dir: 0 }, null, o), null);
  assert.equal(chooseRunwayEnd(RW, null, null, o), null);
  // two runways: the one most into it
  const two = [{ id: 'A', dir: [1, 0] }, { id: 'B', dir: [0, 1] }];
  e = chooseRunwayEnd(two, { speed: 8, dir: -90 * DEG }, null, o);
  assert.deepEqual([e.id, e.way], ['B', 1]);
  // a gusty wind swinging 20° either side of across the runway for ten minutes: no change (an end only taken with
  // the margin against it; a choice made by the headwind alone would change at every swing)
  let cur = { id: 'R1', way: -1 }, changes = 0, naive = 0, last = -1;
  for (let k = 0; k < 600; k++) {
    const w = { speed: 4 + 2 * Math.sin(k * 0.7), dir: (90 + 20 * Math.sin(k * 0.31)) * DEG };
    const n = chooseRunwayEnd(RW, w, cur, o);
    const b = chooseRunwayEnd(RW, w, null, o);
    if (b.way !== last) (naive += k > 0 ? 1 : 0), (last = b.way);
    if (n.way !== cur.way) changes++;
    cur = n;
  }
  assert.equal(changes, 0, 'no flapping');
  assert.ok(naive > 10, `without the margin it would flap: ${naive}`);
});

/** An air route 60 km east, an airport at each end (a runway along x at each). */
function airRoute() {
  let r = normalizeRoute({ kind: 'air', name: 'Coast airway', points: [[0, 0], [60000, 0]], altitude: 3000 });
  const L = polyline(r).length;
  r = addStop(r, { id: 'ap-a', name: 'Westport', kind: 'airport', s: 0, platforms: 4, layout: { length: 2500, heading: 0 } });
  r = addStop(r, { id: 'ap-b', name: 'Eastfield', kind: 'airport', s: L, platforms: 4, layout: { length: 2500, heading: 0 } });
  return r;
}
const line = { id: 'fl-1', name: 'WE 101', mode: 'air', vehicle: { kind: 'plane' }, stops: ['ap-a', 'ap-b'], pattern: 'one-way', schedules: [{ times: ['08:00'] }] };

/** Run a service s seconds, its flights' poses by phase. */
function run(svc, s, poses = [], each = null) {
  for (let k = 0; k < s; k++) {
    each?.(svc, k);
    stepService(svc, 1);
    for (const v of serviceVehicles(svc)) if (v.flight) poses.push({ phase: v.flight, heading: v.heading, x: v.x, z: v.z, y: v.y });
  }
  return poses;
}
const cosOf = (poses, phase) => poses.filter((p) => p.phase === phase).map((p) => Math.cos(p.heading));

test('a flight east with a wind from the west: off going west and turning out, in from ahead on a downwind leg, landing going west', () => {
  const svc = makeService({ routes: [airRoute()], transport: { lines: [line] }, t: 7.9 * H, wind: { speed: 6, dir: 0 } });
  const poses = run(svc, 2 * H);
  const roll = cosOf(poses, 'takeoff'), land = cosOf(poses, 'landing');
  assert.ok(roll.length > 5 && roll.every((c) => c < -0.99), 'the take-off roll going west, into the wind');
  assert.ok(land.length > 5 && land.every((c) => c < -0.99), 'the landing roll going west');
  assert.ok(svc.log.some((e) => e.what === 'arrive' && e.station === 'ap-b'), 'in at Eastfield');
  const ends = svc.log.filter((e) => e.what === 'runwayEnd');
  assert.deepEqual(ends.map((e) => [e.station, e.way]).sort(), [['ap-a', -1], ['ap-b', -1]]);
  // out west of Westport after the take-off, then round east; in past Eastfield's far end before landing
  const climb = poses.filter((p) => p.phase === 'climb');
  assert.ok(Math.min(...climb.map((p) => p.x)) < -2000, 'out to the west first');
  const desc = poses.filter((p) => p.phase === 'descent');
  assert.ok(Math.max(...desc.map((p) => p.x)) > 60000 + 1250 + 2000, 'a downwind leg beyond Eastfield');
  assert.ok(desc.some((p) => Math.abs(p.z) > 3000), 'beside the runway, not over it');
  // the same with a wind from the east: straight out and straight in, going east
  const svc2 = makeService({ routes: [airRoute()], transport: { lines: [line] }, t: 7.9 * H, wind: { speed: 6, dir: Math.PI } });
  const p2 = run(svc2, 2 * H);
  assert.ok(cosOf(p2, 'takeoff').every((c) => c > 0.99) && cosOf(p2, 'landing').every((c) => c > 0.99));
  const t1 = svc.log.find((e) => e.what === 'arrive').t, t2 = svc2.log.find((e) => e.what === 'arrive').t;
  assert.ok(t1 > t2, 'the long way round takes longer');
});

test('the wind backing while it flies: the end at its destination changes, it rounds to the new fix and lands into the wind', () => {
  const svc = makeService({ routes: [airRoute()], transport: { lines: [line] }, t: 7.9 * H, wind: { speed: 6, dir: Math.PI } });
  // (once it is in the cruise, the wind round to blow from the west at 8 m/s)
  const poses = run(svc, 2 * H, [], (S) => {
    const v = serviceVehicles(S)[0];
    if (v?.flight === 'cruise') S.wind = { speed: 8, dir: 0 };
  });
  assert.ok(cosOf(poses, 'takeoff').every((c) => c > 0.99), 'off east, as the wind was');
  assert.ok(poses.some((p) => p.phase === 'circuit'), 'round to the other end');
  assert.ok(cosOf(poses, 'landing').every((c) => c < -0.99), 'in going west, into the new wind');
  const ch = svc.log.filter((e) => e.what === 'runwayEnd' && e.station === 'ap-b');
  assert.deepEqual(ch.map((e) => e.way), [1, -1]);
  assert.ok(svc.log.some((e) => e.what === 'arrive' && e.station === 'ap-b'));
});

test('a world’s service takes the wind from its weather (windDir: the way it blows, in degrees)', () => {
  const routes = [airRoute()];
  const sim = { world: { transit: { routes, transport: { lines: [line] } } }, weather: { windSpeed: 7, windDir: 180, year: 2026 } };
  stepTransit(sim, 1);
  const w = sim.world.transit.svc.wind;
  assert.equal(w.speed, 7);
  assert.ok(Math.abs(w.dir - Math.PI) < 1e-9);
});
