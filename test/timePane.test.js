import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/editor/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { CLOCK_RULES, clockSeconds, clockSpeed, setClockSpeed, setClockTo, parseClock } from '../src/sim/clockControl.js';
import { comingDepartures, departureJump, tripVehicle } from '../src/world/transport/routes/departures.js';
import { warmService } from '../src/world/transport/routes/service.js';
import { clockAt } from '../src/sim/sky.js';

/**
 * The time pane (FEAT-301, WP-REGION2: src/ui/timePane.js; src/sim/clockControl.js, world/transport/routes/departures.js):
 * the clock's speed and jumps, the coming departures, a jump to one starting it, the service begun warm.
 */
void MATERIALS;
const copy = (o) => JSON.parse(JSON.stringify(o));

test('the clock: its speed set and kept from the moment shown, a jump to a time of day', () => {
  const W = { clock: 'running', timeSpeed: 60, day: 170, year: 2026, time: 7.75 };
  // (10 simulated s at 60×: 07:55)
  assert.equal(clockAt(W, 10).time, 7.75 + 600 / 3600);
  let el = setClockSpeed(W, 10, 600, 4);
  assert.equal(el, 0);
  assert.ok(Math.abs(W.time - (7.75 + 600 / 3600)) < 1e-9, 'kept where it was');
  assert.equal(clockSpeed(W, 4), 600, '600× real time at a time scale of 4');
  setClockSpeed(W, 0, 0, 4);
  assert.equal(clockSpeed(W, 4), 0, 'paused');
  assert.equal(clockAt(W, 100).time, W.time, 'standing still');
  el = setClockTo(W, 0, 171 * 86400 + 8 * 3600);
  assert.deepEqual([W.day, W.time], [172, 8]);
  assert.equal(clockSeconds(W, el), 171 * 86400 + 8 * 3600);
  assert.equal(parseClock('08:00'), 8);
  assert.equal(parseClock('21:30'), 21.5);
  assert.equal(parseClock('25:00'), null);
  assert.deepEqual(CLOCK_RULES.speeds, [0, 1, 10, 60, 600]);
});

test('jumping to a departure starts it: the region, a flight two hours on', () => {
  const scene = diskScene('region');
  const sim = createSimulation({ ...copy(scene), zone: 'portCityAirport', noFire: true });
  const W = sim.weather;
  sim.step(0.5);
  const svc0 = sim.world.transit.svc;
  assert.ok(svc0, 'the service');
  const now = clockSeconds(W, 0);
  const D = comingDepartures(svc0, now);
  assert.equal(D.length, CLOCK_RULES.departures, 'the coming departures listed');
  assert.ok(D.every((d, k) => d.dep >= now && (!k || d.dep >= D[k - 1].dep)), 'from now, in order');
  // (warm: begun two hours before the clock, what is under way out on its routes)
  assert.ok(svc0.vehicles.some((v) => v.phase === 'run'), 'vehicles already under way at the start');
  // a flight past the service's rebuild (so begun again, warm, at the jump)
  const all = comingDepartures(svc0, now + 2 * 3600, 50);
  const d = all.find((q) => q.kind === 'plane');
  assert.ok(d, 'a flight two hours on');
  setClockTo(W, 0, departureJump(d.dep));
  let started = false, departed = false;
  // (the clock at 10× the simulation: 5 s a 0.5 s step, as the pane runs it)
  for (let k = 0; k < 40 && !departed; k++) {
    W.time += 5 / 3600;
    sim.step(0.5);
    const svc = sim.world.transit.svc;
    started ||= !!tripVehicle(svc, d.trip);
    departed = svc.log.some((e) => e.what === 'depart' && e.trip === d.trip);
  }
  assert.notEqual(sim.world.transit.svc, svc0, 'the service begun again at the jump');
  assert.ok(started, `${d.line} ${d.time}: its aircraft on it`);
  assert.ok(departed, `${d.line} ${d.time}: departed`);
  // and it is followed: its vehicle where the service has it
  const v = tripVehicle(sim.world.transit.svc, d.trip);
  if (v) assert.ok(Number.isFinite(v.x) && Number.isFinite(v.z));
});

test('a service begun warm: the same trips, its vehicles placed by the time', () => {
  const scene = diskScene('region');
  const sim = createSimulation({ ...copy(scene), zone: 'portCityAirport', noFire: true });
  const T = sim.world.transit;
  const t = clockSeconds(sim.weather, 0) + 3 * 3600;
  const svc = warmService({ routes: T.routes, transport: T.transport, t, year: 2026 });
  assert.equal(svc.t, t);
  assert.equal(svc.log.length, 0, 'the run-up not in its log');
  assert.ok(svc.vehicles.filter((v) => v.phase === 'run').length >= 3, 'under way');
});
