import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { clockSeconds, setClockTo } from '../src/sim/clockControl.js';
import { comingDepartures, tripVehicle } from '../src/world/transport/routes/departures.js';
import { SERVICE, serviceVehicles } from '../src/world/transport/routes/service.js';
import { ferryAfloat, ferrySpec, ferryFleet, isFerryLine } from '../src/world/transport/routes/ferryAfloat.js';
import { ferryVoyages } from '../src/world/transport/routes/ferryVoyages.js';
import { normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop } from '../src/world/transport/routes/routes.js';
import { bodyFromSpec, equilibrium } from '../src/sim/buoyancy.js';
import { launchBoat, stepBoat, boardSeat, row, startMotor } from '../src/sim/boats.js';
import { tuningTable, retune, setTuningValue } from '../src/rig/rigTuning.js';

/**
 * The 40 m ferry afloat (FEAT-250, WP-FERRY: src/world/transport/routes/ferryAfloat.js): its hull, draught and handling
 * from transit.rig.json; the region's F1 Coast Ferry sailed by it in the coast places, leaving and docking at the
 * harbours' quays on time; what the time pane lists and follows.
 */
void MATERIALS;
const copy = (o) => JSON.parse(JSON.stringify(o));
const rig = () => tuningTable('transit#ferry');
const num = (k) => rig()[k].value;

test('its hull, draught and handling from its rig file: it floats at its draught, its engines make its cruise', () => {
  const F = ferryAfloat();
  assert.equal(F.length, num('length'));
  assert.equal(F.width, num('width'));
  assert.equal(F.afloat.depth, num('afloat.depth'));
  assert.equal(F.afloat.motorPower, num('afloat.motorPower'));
  const spec = ferrySpec();
  assert.deepEqual([spec.hull.kind, spec.hull.length, spec.hull.beam, spec.hull.depth, spec.hull.run], ['ship', num('length'), num('width'), num('afloat.depth'), num('afloat.run')]);
  const draft = (s) => equilibrium(bodyFromSpec(s)).draft;
  assert.ok(Math.abs(draft(spec) - num('draught')) < 0.05, `afloat at ${draft(spec).toFixed(3)} m, its rig's ${num('draught')}`);
  // (its draught edited in the rig: it floats deeper, heavier)
  const T0 = rig();
  try {
    retune('transit#ferry', setTuningValue(T0, 'draught', 2.4));
    const deep = ferrySpec();
    assert.ok(Math.abs(draft(deep) - 2.4) < 0.05, `the rig's 2.4 m: ${draft(deep).toFixed(3)}`);
    assert.ok(deep.mass > spec.mass);
  } finally {
    retune('transit#ferry', T0);
  }
  assert.ok(Math.abs(draft(ferrySpec()) - num('draught')) < 0.05, 'back');
  // its engines (the rig's kW) take it past its cruise at full ahead, not past its best by much
  const f = { model: 'ferry', spec, params: { kind: 'motor', oars: false }, boatKind: 'motor', outboard: { power: F.afloat.motorPower }, seats: [{ x: 6, y: 6, z: 0, role: 'rower', drive: true }], moor: { moored: false }, seamanship: false };
  launchBoat(f, { level: 0 });
  boardSeat(f, { name: 'master', mass: 80 }, 0);
  startMotor(f);
  for (let k = 0; k < 3000; k++) (row(f, 1, 0), stepBoat(f, 0.05, { t: k * 0.05 }));
  const v = Math.hypot(f.body.vx, f.body.vz);
  assert.ok(v > F.cruise && v < F.afloat.speed * 1.15, `full ahead ${v.toFixed(2)} m/s (cruise ${F.cruise}, best ${F.afloat.speed})`);
  // two ferries on a there-and-back line, one on a loop, by default (the rig's fleet.*); a line's own fleet kept
  assert.equal(ferryFleet({ mode: 'sea', vehicle: { kind: 'ferry' }, pattern: 'there-and-back' }), num('fleet.thereAndBack'));
  assert.equal(ferryFleet({ mode: 'sea', vehicle: { kind: 'ferry' }, pattern: 'loop' }), num('fleet.loop'));
  assert.equal(num('fleet.thereAndBack'), 2);
  assert.equal(num('fleet.loop'), 1);
  assert.equal(ferryFleet({ mode: 'road', vehicle: { kind: 'bus' }, pattern: 'loop' }), undefined);
});

test('a ferry line is the 40 m ferry\'s, a boat line the voyages\' launch', () => {
  let r = normalizeRoute({ id: 'sound', kind: 'sea', name: 'The Sound', points: [[0, 0], [600, 0]], vessel: 'motor' });
  r = addStop(r, { id: 'a', name: 'A', kind: 'pier', s: 0 });
  r = addStop(r, { id: 'b', name: 'B', kind: 'pier', s: 600 });
  const line = (kind) => ({ id: kind, name: kind, mode: 'sea', vehicle: { kind }, stops: ['a', 'b'], schedules: [{ every: 60, first: '10:00', last: '12:00' }] });
  assert.ok(isFerryLine(line('ferry')));
  assert.ok(!isFerryLine(line('boat')));
  assert.deepEqual(ferryVoyages({ routes: [r], transport: { lines: [line('ferry')] } }).specs.length, 0);
  assert.deepEqual(ferryVoyages({ routes: [r], transport: { lines: [line('boat')] } }).lines, ['boat']);
});

/** A coast place of the region from `from` (hours) with the clock run at 1× (as the browser has it), stepped `dt`. */
function coast(zone, from) {
  const sim = createSimulation({ ...copy(diskScene('region')), zone, noFire: true });
  const W = sim.weather;
  sim.step(0.05);
  setClockTo(W, 0, Math.floor(clockSeconds(W, 0) / 86400) * 86400 + from * 3600);
  return { sim, W, T: sim.world.transit };
}
const F1 = 'line-f1';
const ferryFloats = (w) => (w.floats ?? []).filter((f) => f.model === 'ferry');

test('the region\'s F1 at Port City: it leaves its berth on time afloat, the other comes in from Saltmere and docks alongside the quay on time; the time pane lists and follows it', () => {
  const { sim, W, T } = coast('portCityCoast', 8 + 29 / 60);
  const F = ferryAfloat();
  const dt = 0.5;
  const step = () => ((W.time += dt / 3600), sim.step(dt));
  step();
  const svc = T.svc;
  const out = svc.trips.find((q) => q.L.line.id === F1 && q.L.st[q.ord[0]].id === 'stop-portCity-port' && !q.done);
  assert.ok(out, 'a ferry from Port City');
  // the time pane: the ferry's departure listed
  const D = comingDepartures(svc, clockSeconds(W, 0), 50);
  assert.ok(D.some((d) => d.trip === out.id && d.kind === 'ferry' && !d.voyage), 'the ferry in the coming departures');
  // lying at its berth alongside the quay before its time: a float of this place's water (drawn by render/transit.js)
  const fl = ferryFloats(sim.world);
  assert.equal(fl.length, 1, 'the ferry at Port City afloat');
  assert.equal(fl[0].drawnBy, 'transit');
  const berth = T.afloat.berths.get('stop-portCity-port');
  assert.ok(berth.quay != null, 'the quay found');
  assert.ok(Math.abs(berth.quay - (F.width / 2 + F.afloat.fender) - Math.hypot(berth.p[0] - 550, berth.p[1] - 88)) < 1e-6, 'its berth its half beam and a fender off the quay');
  let followed = false, arrived = null, posed = false, dockedAt = null;
  for (let k = 0; k < (13 * 60) / dt && !arrived; k++) {
    step();
    const v = tripVehicle(svc, out.id);
    const f = ferryFloats(sim.world).find((q) => q.ferry === out.vehicle?.id);
    if (v && f && v.phase === 'run') {
      // (followed: the vehicle the pane follows is where the ferry is, as of the service's step: before the float's)
      followed ||= Math.hypot(v.x - f.body.pose.p[0], v.z - f.body.pose.p[2]) < F.afloat.speed * dt + 0.5 && Math.hypot(v.x - out.L.st[out.ord[0]].x, v.z - out.L.st[out.ord[0]].z) > 20;
      posed ||= serviceVehicles(svc).some((q) => q.id === v.id && q.pose);
    }
    const a = svc.log.find((e) => e.what === 'arrive' && e.line === F1 && e.station === 'stop-portCity-port');
    if (a) {
      arrived = a;
      const g = ferryFloats(sim.world).find((q) => q.ferry === a.vehicle);
      if (g) dockedAt = Math.hypot(g.body.pose.p[0] - berth.p[0], g.body.pose.p[2] - berth.p[1]);
    }
  }
  const dep = svc.log.find((e) => e.what === 'depart' && e.trip === out.id);
  assert.ok(dep, 'it left');
  assert.ok(dep.late <= 1, `on time (${dep.late} s)`);
  assert.ok(followed, 'the time pane follows the ferry afloat');
  assert.ok(posed, 'drawn in its float\'s pose');
  assert.ok(arrived, 'the ferry from Saltmere arrived at Port City');
  assert.ok(arrived.late <= SERVICE.late, `on time (${arrived.late} s)`);
  assert.ok(dockedAt != null && dockedAt < F.afloat.dock, `afloat at its berth when it arrived (${dockedAt?.toFixed(1)} m off it)`);
  // its lines bring it alongside: half its beam and the fender off the quay's face
  for (let k = 0; k < 120 / dt; k++) step();
  const g = ferryFloats(sim.world).find((q) => q.ferry === arrived.vehicle);
  assert.ok(Math.hypot(g.body.pose.p[0] - berth.p[0], g.body.pose.p[2] - berth.p[1]) < 1, 'alongside');
});

test('the region\'s F1 at Saltmere: it docks there on time; the other turns round off its berth and sails for Port City; the clock run fast, the service\'s arithmetic', () => {
  const { sim, W, T } = coast('saltmereCoast', 8 + 29 / 60);
  const dt = 0.5;
  const step = (rate = 1) => ((W.time += (rate * dt) / 3600), sim.step(dt));
  step();
  const svc = T.svc;
  const back = svc.trips.find((q) => q.L.line.id === F1 && q.L.st[q.ord[0]].id === 'stop-saltmere-port' && !q.done);
  let arrived = null, west = Infinity;
  for (let k = 0; k < (13 * 60) / dt && !arrived; k++) {
    step();
    const f = ferryFloats(sim.world).find((q) => q.ferry === back.vehicle?.id);
    if (f) west = Math.min(west, f.body.X);
    arrived = svc.log.find((e) => e.what === 'arrive' && e.line === F1 && e.station === 'stop-saltmere-port') ?? null;
  }
  assert.ok(arrived, 'the ferry from Port City arrived at Saltmere');
  assert.ok(arrived.late <= SERVICE.late, `on time (${arrived.late} s)`);
  const dep = svc.log.find((e) => e.what === 'depart' && e.trip === back.id);
  assert.ok(dep && dep.late <= 1, 'the other left Saltmere on time');
  assert.ok(west < 100, `it sailed west along the coast afloat (to x ${west.toFixed(0)})`);
  // (its trip on to Port City by the service's arithmetic once off this place's water)
  for (let k = 0; k < 120 / dt; k++) step();
  const a2 = svc.log.find((e) => e.what === 'arrive' && e.trip === back.id);
  assert.ok(a2 && a2.late <= SERVICE.late, `at Port City on time (${a2?.late} s)`);
  assert.equal(ferryFloats(sim.world).length, 1, 'one ferry afloat here: the one at its berth');
  // the clock at 10×: no ferry afloat, the service's arithmetic; back at 1×, afloat again
  step(10);
  assert.equal(ferryFloats(sim.world).length, 0);
  step(1);
  assert.equal(ferryFloats(sim.world).length, 1);
});
