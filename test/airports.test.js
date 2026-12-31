import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRoute, emptyLayer, encodeLayer, decodeLayer } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop, polyline } from '../src/world/transport/routes/routes.js';
import { normalizeSceneTransport } from '../src/world/transport/routes/schedule.js';
import { makeService, stepService, serviceVehicles } from '../src/world/transport/routes/service.js';
import { shortestPath } from '../src/world/transport/air/taxiPath.js';
import { polylineLength, pointAtDistance, headingAt } from '../src/world/transport/air/polyline.js';
import { verticalProfile } from '../src/world/transport/air/profile.js';
import { holdingCircle } from '../src/world/transport/air/holding.js';
import { RunwayScheduler } from '../src/world/transport/air/runwayScheduler.js';
import { airportLayout, normalizeAirportLayout } from '../src/world/transport/air/layout.js';
import { aircraftOf, AIR_RULES } from '../src/world/transport/air/aircraft.js';
import { planFlight, poseAt, PHASES } from '../src/world/transport/air/flightPhases.js';
import { tuningOf } from '../src/rig/rigTuning.js';

/**
 * Airports and flights (FEAT-238 RT5; world/transport/air/): an airport's layout, a flight A → B through all its
 * phases, one aircraft on a runway at a time (holds, go-arounds), a timetabled flight leaving its gate on time and
 * arriving at a free gate, passengers at the gates, an airport and an air line saved and loaded.
 */
const H = 3600;

/** An air route 60 km east with a bend, an airport at each end. */
function airRoute({ gatesA = 4, gatesB = 4, layoutA = { length: 2500 } } = {}) {
  let r = normalizeRoute({ kind: 'air', name: 'Coast airway', points: [[0, 0], [30000, 8000], [60000, 0]], altitude: 3000 });
  const L = polyline(r).length;
  r = addStop(r, { id: 'ap-a', name: 'Westport', kind: 'airport', s: 0, platforms: gatesA, layout: layoutA });
  r = addStop(r, { id: 'ap-b', name: 'Eastfield', kind: 'airport', s: L, platforms: gatesB });
  return r;
}
const flightLine = (extra = {}) => ({ id: 'fl-1', name: 'WE 101', mode: 'air', vehicle: { kind: 'plane' }, stops: ['ap-a', 'ap-b'], pattern: 'one-way', schedules: [{ times: ['08:00'] }], ...extra });
const near = (a, b, eps = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= eps);

test('the local model’s helpers: the taxi graph’s shortest way, a polyline’s length and points, the climb and descent, a holding circle', () => {
  const t = { nodes: { a: [0, 0], b: [100, 0], c: [100, 100], d: [0, 100], e: [500, 500] }, edges: [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a'], ['a', 'c']] };
  assert.deepEqual(shortestPath(t, 'a', 'c'), ['a', 'c'], 'the diagonal');
  assert.deepEqual(shortestPath(t, 'b', 'd').length, 3);
  assert.equal(shortestPath(t, 'a', 'zz'), null);
  assert.equal(shortestPath(t, 'a', 'e'), null, 'not connected');
  assert.deepEqual(shortestPath(t, 'a', 'a'), ['a']);
  const P = [[0, 0, 0], [3, 0, 4], [3, 0, 10]];
  assert.equal(polylineLength(P), 11);
  assert.deepEqual(pointAtDistance(P, 5).pos, [3, 0, 4]);
  assert.deepEqual(pointAtDistance(P, -1).pos, [0, 0, 0]);
  assert.deepEqual(pointAtDistance(P, 99).pos, [3, 0, 10]);
  assert.equal(headingAt([[0, 0, 0], [5, 0, 0]], 0), Math.PI / 2);
  assert.deepEqual(verticalProfile(1e6, 0, 9000, 100, 0.1, 0.05), { dClimb: 90000, dTop: 822000, top: 9000 });
  assert.deepEqual(verticalProfile(20000, 0, 9000, 0, 0.1, 0.1), { dClimb: 10000, dTop: 10000, top: 1000 }, 'too short to reach its cruise');
  const C = holdingCircle([0, 100, 0], [1, 0], 1000, 24);
  assert.equal(C.length, 25);
  assert.deepEqual(C[24], [0, 100, 0]);
  assert.ok(C.every((q) => Math.abs(Math.hypot(q[0], q[2] - 1000) - 1000) < 1e-6 && q[1] === 100));
  assert.ok(C[1][0] > 0, 'on along its way first');
});

test('an airport laid out by its parameters: a runway, a taxiway to each gate from both runway ends, its gates its platforms', () => {
  const r = airRoute({ gatesA: 6 });
  const A = airportLayout(r.stops[0], r);
  assert.equal(A.gates.length, 6);
  assert.equal(A.runways.length, 1);
  assert.ok(Math.abs(A.runways[0].length - 2500) < 0.01);
  // (along the route at its first point)
  const d = A.runways[0].dir, seg = [30000, 8000], l = Math.hypot(...seg);
  assert.ok(Math.abs(d[0] - seg[0] / l) < 1e-3 && Math.abs(d[1] - seg[1] / l) < 1e-3, 'the runway along the route');
  for (const g of A.gates) for (const end of ['start', 'end']) assert.ok(shortestPath(A.taxi, g.node, A.runways[0].ends[end]), `${g.id} to the runway’s ${end}`);
  // the gates beside each other, on the side away from the runway
  const sp = Math.hypot(A.gates[1].at[0] - A.gates[0].at[0], A.gates[1].at[1] - A.gates[0].at[1]);
  assert.ok(Math.abs(sp - AIR_RULES.layout.gateSpacing) < 0.01);
  // kept clean: out-of-range values within range, a custom layout without a runway dropped
  const N = normalizeAirportLayout({ length: 50, gateSpacing: 'x', custom: { runways: [] } });
  assert.equal(N.length, 300);
  assert.equal(N.gateSpacing, AIR_RULES.layout.gateSpacing);
  assert.equal(N.custom, undefined);
  // a layout of its own: its runway and taxiways, in the airport's frame
  const own = { custom: { runways: [{ id: 'R9', start: [-800, -150], end: [800, -150] }], taxi: { nodes: { p: [0, -40], h: [-800, -90], x: [800, -90] }, edges: [['p', 'h'], ['p', 'x']] }, gates: [{ id: 'S1', at: [0, 0], node: 'p' }], ends: { R9: { start: 'h', end: 'x' } }, exits: { R9: ['h', 'x'] } } };
  const B = airportLayout({ ...r.stops[1], layout: normalizeAirportLayout(own) }, r);
  assert.equal(B.runways[0].id, 'ap-b/R9');
  assert.equal(B.gates[0].id, 'S1');
});

test('a flight A → B through all its phases: legs one after another, the take-off roll v²/2a, its cruise height reached, in at the gate', () => {
  const r = airRoute();
  const A = airportLayout(r.stops[0], r), B = airportLayout(r.stops[1], r);
  const AC = aircraftOf('plane');
  // (its numbers are its rig file's)
  const T = tuningOf('airliner#airliner', {}, { group: 'flight' });
  assert.equal(AC.rotate, T.rotate);
  assert.equal(AC.takeoffAccel, T.takeoffAccel);
  assert.equal(AC.cruise, T.cruise);
  const plan = planFlight({ from: A, to: B, gateFrom: 'G2', gateTo: 'G3', depart: 1000, route: [[30000, 8000]], cruiseAlt: 3000 }, AC, { rules: AIR_RULES });
  const phases = plan.legs.map((l) => l.phase);
  assert.deepEqual(phases, ['pushback', 'taxiOut', 'lineUp', 'takeoff', 'climb', 'cruise', 'descent', 'approach', 'landing', 'taxiIn', 'arrived']);
  const order = phases.map((p) => PHASES.indexOf(p));
  assert.deepEqual(order, order.slice().sort((a, b) => a - b), 'in the order of PHASES');
  assert.equal(plan.legs[0].t0, 1000);
  for (let i = 1; i < plan.legs.length; i++) {
    const a = plan.legs[i - 1], b = plan.legs[i];
    assert.ok(Math.abs(a.t1 - b.t0) < 1e-9, `${a.phase} → ${b.phase} in time`);
    assert.ok(near(a.points.at(-1), b.points[0], 1e-6), `${a.phase} → ${b.phase} in place: ${a.points.at(-1)} / ${b.points[0]}`);
    assert.ok(b.t1 >= b.t0);
  }
  const to = plan.legs.find((l) => l.phase === 'takeoff');
  const flat = Math.hypot(to.points[1][0] - to.points[0][0], to.points[1][2] - to.points[0][2]);
  assert.ok(Math.abs(flat - (AC.rotate ** 2) / (2 * AC.takeoffAccel)) < 1e-3, 'the roll v²/2a');
  assert.ok(Math.abs(to.t1 - to.t0 - AC.rotate / AC.takeoffAccel) < 1e-9);
  assert.ok(plan.legs.find((l) => l.phase === 'cruise').points.every((p) => Math.abs(p[1] - 3000) < 1), 'at its cruise height');
  const end = plan.legs.at(-1).points.at(-1);
  const g = B.gates.find((q) => q.id === 'G3');
  assert.ok(near(end, [g.at[0], B.elev, g.at[1]], 1e-6), 'in at its gate');
  assert.equal(plan.arriveAt, plan.legs.at(-1).t1);
  // its pose: at the gate before, in after; speeding up on the roll; pushed back tail first
  assert.equal(poseAt(plan, 0).phase, 'gate');
  const Ga = A.gates.find((q) => q.id === 'G2');
  assert.ok(near(poseAt(plan, 0).pos, [Ga.at[0], 0, Ga.at[1]], 1e-6));
  assert.equal(poseAt(plan, plan.arriveAt + 10).phase, 'arrived');
  const v1 = poseAt(plan, to.t0 + 2).speed, v2 = poseAt(plan, to.t0 + 10).speed;
  assert.ok(v2 > v1 && v1 > 0, 'faster down the runway');
  assert.ok(Math.abs(poseAt(plan, to.t1 - 1e-6).speed - AC.rotate) < 1e-3, 'lifting off at its rotate speed');
  const pb = plan.legs[0];
  const pose = poseAt(plan, pb.t0 + 5);
  const move = Math.atan2(pb.points[1][2] - pb.points[0][2], pb.points[1][0] - pb.points[0][0]);
  assert.ok(Math.abs(Math.cos(pose.heading - move) + 1) < 1e-6, 'pushback: its nose away from its way');
  assert.equal(pose.ground, true);
  assert.equal(poseAt(plan, plan.legs.find((l) => l.phase === 'cruise').t0 + 1).ground, false);
  // holds and a go-around lengthen it
  const held = planFlight({ from: A, to: B, gateFrom: 'G2', gateTo: 'G3', depart: 1000, route: [[30000, 8000]], cruiseAlt: 3000 }, AC, { rules: AIR_RULES, takeoffHold: 90, landingHold: 200, goArounds: 1 });
  assert.ok(held.legs.some((l) => l.phase === 'hold') && held.legs.some((l) => l.phase === 'holding') && held.legs.some((l) => l.phase === 'goAround'));
  assert.ok(held.arriveAt > plan.arriveAt + 90 + 200);
});

test('a helicopter flight: straight up from its pad, cruise, straight down onto the other', () => {
  const r = airRoute();
  const A = airportLayout(r.stops[0], r), B = airportLayout(r.stops[1], r);
  const HC = aircraftOf('helicopter');
  assert.equal(HC.vtol, true);
  assert.equal(HC.cruise, tuningOf('heli#heli', {}, { group: 'heli' }).cruise, 'its rig file’s cruise');
  const plan = planFlight({ from: A, to: B, gateFrom: 'G1', gateTo: 'G1', depart: 0, route: [[30000, 8000]], cruiseAlt: 600 }, HC, { rules: AIR_RULES });
  const phases = plan.legs.map((l) => l.phase);
  assert.equal(phases[0], 'takeoff');
  assert.ok(!phases.includes('taxiOut') && !phases.includes('approach'));
  const up = plan.legs[0];
  assert.equal(up.points[0][0], up.points[1][0], 'straight up');
  assert.ok(near(plan.legs.at(-1).points.at(-1), [B.gates[0].at[0], 0, B.gates[0].at[1]], 1e-6));
});

test('the runway: one aircraft at a time; a landing held too long goes around; a release frees the slot', () => {
  const R = new RunwayScheduler({ separationS: 60, maxHoldS: 120, goAroundS: 300 });
  const a = R.request('r', { flight: 'a', kind: 'takeoff', wantT: 1000, durationS: 50 });
  const b = R.request('r', { flight: 'b', kind: 'takeoff', wantT: 1000, durationS: 50 });
  assert.equal(a.start, 1000);
  assert.ok(b.start >= a.end + 60, 'after the first and its separation');
  assert.equal(b.heldS, b.start - 1000);
  // another runway: no matter
  assert.equal(R.request('q', { flight: 'c', kind: 'takeoff', wantT: 1000, durationS: 50 }).start, 1000);
  // a landing that would wait more than 120 s: round again
  R.request('r', { flight: 'blk', kind: 'takeoff', wantT: 1200, durationS: 400 });
  const l = R.request('r', { flight: 'l', kind: 'landing', wantT: 1250, durationS: 60 });
  assert.equal(l.goAround, true);
  assert.ok(l.goArounds >= 1 && l.start >= 1250 + 300);
  const bs = R.bookings('r');
  for (let i = 1; i < bs.length; i++) assert.ok(bs[i].start >= bs[i - 1].end + 60 - 1e-9, 'kept apart');
  assert.equal(R.freeAt('r', 1020), false);
  assert.equal(R.release('blk'), 1);
  const l2 = R.request('r', { flight: 'l2', kind: 'landing', wantT: 1250, durationS: 60 });
  assert.equal(l2.goAround, false, 'the blocker gone: it lands, held a little at most');
  assert.ok(l2.heldS <= 120);
});

/** Runs a service from t0 for dt seconds in 1 s steps, noting each vehicle's phases. */
function run(svc, dt, seen = new Map()) {
  for (let k = 0; k < dt; k++) {
    stepService(svc, 1);
    for (const v of serviceVehicles(svc)) {
      const L = seen.get(v.id) ?? seen.set(v.id, []).get(v.id);
      if (L.at(-1) !== v.flight) L.push(v.flight);
    }
  }
  return seen;
}

test('a timetabled flight leaves its gate on time, flies its phases and arrives at a free gate; passengers on and off at the gates', () => {
  const r = airRoute();
  const svc = makeService({ routes: [r], transport: { lines: [flightLine({ demand: 30 })] }, t: 7 * H });
  assert.deepEqual(svc.errors, []);
  const seen = run(svc, 2 * H);
  const dep = svc.log.find((e) => e.what === 'depart');
  assert.equal(dep.t, 8 * H, 'off its gate at 08:00');
  assert.equal(dep.late, 0);
  assert.deepEqual(seen.get('fl-1#1'), ['gate', 'pushback', 'taxiOut', 'lineUp', 'takeoff', 'climb', 'cruise', 'descent', 'approach', 'landing', 'taxiIn', 'gate']);
  const arr = svc.log.find((e) => e.what === 'arrive');
  assert.equal(arr.station, 'ap-b');
  assert.ok(arr.late <= 0, 'in its slot');
  const v = serviceVehicles(svc)[0];
  const B = airportLayout(r.stops[1], r);
  const g = B.gates.find((q) => q.id === v.gate);
  assert.ok(g && Math.hypot(v.x - g.at[0], v.z - g.at[1]) < 1e-6, 'at its gate');
  assert.ok(svc.stats.boarded > 0 && svc.stats.alighted === svc.stats.boarded, 'on at Westport, off at Eastfield');
  // the gate it is at is taken; the next one in gets another
  assert.equal(svc.air.gates.get('ap-b').get(v.gate), v.id);
});

test('two flights wanting the runway at once: the second holds short till the first is off and the separation over', () => {
  const r = airRoute();
  const lines = [flightLine(), flightLine({ id: 'fl-2', name: 'WE 103' })];
  const svc = makeService({ routes: [r], transport: { lines }, t: 7.9 * H });
  const seen = run(svc, 1.5 * H);
  const offs = svc.log.filter((e) => e.what === 'takeoff').sort((a, b) => a.at - b.at);
  assert.equal(offs.length, 2);
  const sep = AIR_RULES.runway.separation;
  assert.ok(offs[1].at >= offs[0].roll + AIR_RULES.runway.clear + sep - 1e-6, `${offs.map((o) => [o.at, o.roll])}`);
  assert.ok(svc.log.some((e) => e.what === 'holdShort'), 'held short');
  assert.ok([...seen.values()].some((p) => p.includes('hold')));
  // both in, at two gates
  const ins = svc.log.filter((e) => e.what === 'arrive');
  assert.equal(ins.length, 2);
  const V = serviceVehicles(svc);
  assert.notEqual(V[0].gate, V[1].gate);
});

test('a late landing (the runway taken when it comes in) goes around, holds at the fix when the wait is short, and lands', () => {
  const r = airRoute();
  const mk = () => makeService({ routes: [r], transport: { lines: [flightLine()] }, t: 7.9 * H });
  const nominal = mk();
  run(nominal, 1 * H);
  const td = nominal.log.find((e) => e.what === 'landed').t;
  // the runway at Eastfield taken over its touchdown for 10 minutes: it goes around
  const svc = mk();
  svc.air.runways.request('ap-b/R1', { flight: 'works', kind: 'takeoff', wantT: td - 300, durationS: 600 });
  const seen = run(svc, 1.5 * H);
  assert.ok(svc.log.some((e) => e.what === 'goAround'), 'it went around');
  assert.ok(seen.get('fl-1#1').includes('goAround'));
  const landed = svc.log.find((e) => e.what === 'landed');
  assert.ok(landed && landed.t > td + 300, 'landed after the runway was free');
  assert.ok(svc.log.some((e) => e.what === 'arrive' && e.station === 'ap-b'));
  // taken for a minute: it holds at the fix instead
  const svc2 = mk();
  svc2.air.runways.request('ap-b/R1', { flight: 'works', kind: 'takeoff', wantT: td - 120, durationS: 90 });
  run(svc2, 1.5 * H);
  assert.ok(svc2.log.some((e) => e.what === 'holding') && !svc2.log.some((e) => e.what === 'goAround'));
});

test('an airport and an air line saved and loaded: its layout with its stop, the line with the scene', () => {
  const r = airRoute({ layoutA: { length: 3000, gateSpacing: 80, heading: 0.5 } });
  const D = emptyLayer({ width: 100, depth: 100 });
  D.routes = [r];
  const back = decodeLayer(JSON.parse(JSON.stringify(encodeLayer(D)))).routes.map((q) => normalizeRoute(q));
  const a = back[0].stops.find((q) => q.id === 'ap-a');
  assert.deepEqual(a.layout, r.stops[0].layout);
  assert.equal(a.layout.length, 3000);
  assert.equal(a.layout.heading, 0.5);
  assert.equal(back[0].altitude, 3000);
  assert.equal(back[0].stops.find((q) => q.id === 'ap-b').layout, undefined, 'none given: laid out by the defaults');
  const T = normalizeSceneTransport({ lines: [flightLine({ vehicle: { kind: 'helicopter' } })] });
  assert.deepEqual(normalizeSceneTransport(JSON.parse(JSON.stringify(T))), T);
  assert.equal(T.lines[0].mode, 'air');
  assert.equal(T.lines[0].vehicle.kind, 'helicopter');
  // a stop of another kind keeps no layout
  const bus = normalizeRoute({ kind: 'road', points: [[0, 0], [100, 0]], stops: [{ id: 'b', kind: 'busStop', s: 10, layout: { length: 900 } }] });
  assert.equal(bus.stops[0].layout, undefined);
});

test('the example scene (airfield): two airports on its air route, three flight lines, run by its world’s service', { timeout: 300000 }, async () => {
  const { diskScene } = await import('../src/files/sceneKeys.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const scene = diskScene('airfield');
  assert.equal(scene.transport.lines.length, 3);
  const sim = createSimulation(scene);
  const T = sim.world.transit;
  assert.ok(T, 'the world has its lines');
  const air = T.routes.find((r) => r.mode === 'air');
  assert.deepEqual(air.stops.map((q) => q.kind), ['airport', 'airport']);
  // (Westfield inside the world, its runway on its ground; the world 400 m deep since its airport was converted, its
  // terminal and parking tower on its landside: WP-CITY)
  const W = airportLayout(air.stops[0], air);
  for (const p of [W.runways[0].start, W.runways[0].end, ...W.gates.map((g) => g.at)]) assert.ok(p[0] >= 0 && p[0] <= 1100 && p[1] >= 0 && p[1] <= 400, `${p} in the world`);
  // its flights through a morning: each line off on time, in at the other end, the runway shared
  const svc = makeService({ routes: T.routes, transport: scene.transport, t: 7.95 * H });
  assert.deepEqual(svc.errors, []);
  run(svc, 1.5 * H);
  for (const [id, at] of [['line-we-101', 8 * H], ['line-we-201', 8 * H + 600], ['line-we-7', 8 * H + 300]]) {
    const d = svc.log.find((e) => e.what === 'depart' && e.line === id);
    assert.ok(d && d.t === at, `${id} off at ${at}: ${d?.t}`);
    assert.ok(svc.log.some((e) => e.what === 'arrive' && e.line === id && e.station === 'stop-eastholm'), `${id} in at Eastholm`);
  }
  const offs = svc.log.filter((e) => e.what === 'takeoff' && e.runway === 'stop-westfield/R1').sort((a, b) => a.at - b.at);
  for (let i = 1; i < offs.length; i++) assert.ok(offs[i].at >= offs[i - 1].roll + AIR_RULES.runway.clear + AIR_RULES.runway.separation - 1e-6, 'one at a time on Westfield’s runway');
});
