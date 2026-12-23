import { test } from 'node:test';
import assert from 'node:assert/strict';
import { railService, resetRail, advanceRail, attachRail, stepRail } from '../src/world/transport/rail/trains.js';
import { railTrip } from '../src/world/transport/rail/riders.js';
import { rideBody, noteBody, doorNear, throughDoor, cabNear, takeControls, riderReadout } from '../src/player/trainRide.js';
import { bodyFloorAt, toBody } from '../src/sim/walkBodies.js';
import { CITY, RAILWAY } from '../src/models/portCoast.js';
import { cityPlace } from '../src/world/gen/city/cityPlace.js';
import { cityLife, advanceCity, setCityTime } from '../src/world/life/life.js';
import { TRAIN } from '../src/vehicles/train/trainData.js';

const DAY = 86400;

/** A place's simulation as far as the railway needs it: its world (size, lists), the clock (fixed at 10:55, 7 October). */
function placeSim(P, time = 10 + 55 / 60) {
  return { world: { size: P.size.slice(), h: 1, walkBodies: [], seats: [], enemies: [], time: 0 }, weather: { time, day: 280, clock: 'fixed' }, ai: { player: null } };
}
/** You, as the walk-through keeps you (player/walk.js): where you stand, the way you look; floors from the walk bodies. */
function you(sim, p) {
  const pos = { x: p[0], y: p[1], z: p[2], set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  return { pos, yaw: 0, onBody: null, floorAt: (x, z, from) => Math.max(0, bodyFloorAt(sim.world, x, z, from)), hooks: { getSim: () => sim } };
}

test('people board through the doors, sit while there are seats, stand when they are taken, alight at the other end', () => {
  resetRail();
  const svc = railService();
  svc.t = 279 * DAY + 10 * 3600 + 50 * 60;
  svc.place = 'city';
  svc.travellers = false;
  for (const u of svc.units) u.force = 'physics';
  const seats = 3 * 0 + TRAIN.cars; void seats;
  const R = [];
  for (let k = 0; k < 220; k++) R.push(railTrip(svc, 'city', 'city2'));
  // to the 11:00 (from 10:50: they walk in over the footbridge and board as the doors are open)
  for (let i = 0; i < 600 * 4; i++) advanceRail(svc, 0.25);
  const u = svc.units.find((q) => q.route.startsWith('east') && q.phase === 'run' || (q.route.startsWith('west') && q.g > 0 && R[0].unit === q.k));
  void u;
  const aboard = R.filter((r) => r.state === 'aboard' || r.state === 'alighting' || r.state === 'gone');
  assert.ok(aboard.length >= 200, `${aboard.length} aboard`);
  const seated = R.filter((r) => r.seat), standing = R.filter((r) => r.stand);
  // (no seat twice)
  assert.equal(new Set(seated.map((r) => r.seat)).size, seated.length);
  const nSeats = svc.units[R[0].unit].bodies.reduce((n, b) => n + b.seats.filter((s) => !s.driver).length, 0);
  assert.ok(seated.length <= nSeats);
  assert.ok(standing.length > 0, `standing: ${standing.length} (seats ${nSeats})`);
  assert.equal(seated.length, Math.min(nSeats, aboard.length), 'every seat taken before anyone stands');
  // on to Eastgate: off through the doors, out of the station
  for (let i = 0; i < 400 * 4; i++) advanceRail(svc, 0.25);
  const gone = R.filter((r) => r.state === 'gone');
  assert.ok(gone.length >= aboard.length - 2, `${gone.length} out at Eastgate`);
  assert.ok(gone.every((r) => r.log.some((s) => s.startsWith('alights at city2'))));
});

test('a resident with a job in the other city takes the train there and arrives', () => {
  const built = cityPlace({ seed: 7, size: [300, 300], origin: CITY.origin.slice(), entry: { p: [0, 150] }, h: 1, rail: { from: 'e', name: 'Port City Central' }, interiors: false });
  const city = cityLife(null, built.layout, { residents: 300, cars: 0, seed: 7, origin: [0, 2, 0], railCity: 'city', buses: false, police: false });
  const comm = city.residents.filter((r) => r.job?.away === 'city2');
  assert.ok(comm.length >= 5, `${comm.length} commuters`);
  setCityTime(city, 6, 279);
  resetRail();
  const svc = railService();
  svc.t = city.t;
  svc.place = 'harbour';
  for (let i = 0; i < 4 * 3600; i++) {
    advanceRail(svc, 1);
    advanceCity(city, null, 1, 1);
    city.t += 1;
  }
  const r = comm[0];
  const L = r.log.join(' | ');
  assert.match(L, /by train city → city2/);
  assert.match(L, /off the train at city2/);
  assert.equal(r.cur.kind, 'work');
  assert.equal(r.cur.place.kind, 'away');
  // every commuter there by 10:00, each by a train (its doors, his seat), none still on the way
  for (const q of comm) assert.match(q.log.join(' | '), /off the train at city2/, q.name);
});

test('you board, the train moves, you go with it sitting on a seat; into the next place with it, where you were in the car', () => {
  resetRail();
  const sim = placeSim(CITY);
  attachRail(sim, 'city', CITY.origin);
  const svc = railService();
  svc.travellers = false;
  const w = sim.world;
  stepRail(sim, 0.1);
  const u = svc.units.find((q) => q.route.startsWith('east'));
  assert.equal(u.phase, 'dwell');
  // through an open door from the platform (E): in
  for (let i = 0; i < 40; i++) stepRail(sim, 0.1);
  assert.equal(u.doors.state, 'open');
  const b = w.walkBodies.find((q) => q.rail?.unit === u.k && q.rail.car === 1);
  const side = u.doors.side === 'right' ? 1 : -1;
  const out = [b.origin[0] + 0, b.origin[1], b.origin[2]];
  const { fromBody } = await_fromBody();
  const door = fromBody(b, TRAIN.doors[0], TRAIN.floor, side * (TRAIN.width / 2 + 0.7));
  void out;
  const me = you(sim, door);
  const D = doorNear(w, [me.pos.x, me.pos.y, me.pos.z]);
  assert.ok(D && !D.inside, 'an open door by you');
  throughDoor(me, w, D);
  noteBody(me, w);
  assert.ok(me.onBody?.b === b || me.onBody?.b.rail.unit === u.k, 'in the car');
  // sit down on a seat near you (E: sim/acts.js seatNear on world.seats, as the walk-through does)
  const seat = w.seats.filter((s) => s.rail?.unit === u.k && !s.driver).sort((a, c) => Math.hypot(a.p[0] - me.pos.x, a.p[2] - me.pos.z) - Math.hypot(c.p[0] - me.pos.x, c.p[2] - me.pos.z))[0];
  seat.by = 'you';
  me.pos.set(seat.p[0], seat.p[1] - TRAIN.seat.h, seat.p[2]);
  noteBody(me, w);
  const local0 = me.onBody.local.slice();
  const car = me.onBody.b;
  const x0 = u.x;
  // away at 11:00: you with it, in your seat, as it runs out of the city
  let sim2 = null, switched = null, maxDev = 0;
  for (let i = 0; i < 10 * 420 && !sim2; i++) {
    stepRail(sim, 0.1);
    rideBody(me, w);
    noteBody(me, w);
    const l = toBody(car, me.pos.x, me.pos.y, me.pos.z);
    maxDev = Math.max(maxDev, Math.hypot(l[0] - local0[0], l[2] - local0[2]));
    // (the seat with you on it)
    assert.ok(Math.hypot(seat.p[0] - me.pos.x, seat.p[2] - me.pos.z) < 0.01, 'on the seat');
    // the car you are in out of the city: the world changes place with it (main.js followTrain)
    const c = u.cars[car.rail.car];
    if (c.x > svc.routes[u.route].places[0].x1) {
      const before = [me.pos.x + CITY.origin[0], me.pos.y + CITY.origin[1], me.pos.z + CITY.origin[2]];
      sim2 = placeSim(RAILWAY);
      attachRail(sim2, 'railway', RAILWAY.origin);
      rideBody(me, sim2.world);
      noteBody(me, sim2.world);
      switched = { before, after: [me.pos.x + RAILWAY.origin[0], me.pos.y + RAILWAY.origin[1], me.pos.z + RAILWAY.origin[2]] };
    }
  }
  assert.ok(u.x - x0 > 100, `it moved (${u.x - x0} m)`);
  assert.ok(maxDev < 1e-6, `you stayed where you were in the car (${maxDev})`);
  assert.ok(sim2, 'it ran into the railway place');
  // the passenger's readout (no firefighter's kit: player/walk.js civilian): the train, its speed, the next stop
  assert.match(riderReadout(me, sim2.world), /^TRAIN \d+ TO EASTGATE · \d+ km\/h · next stop Eastgate, platform [12] · \d\d:\d\d$/);
  const d = Math.hypot(...switched.before.map((v, k) => v - switched.after[k]));
  assert.ok(d < 1e-6, `the same spot in the world (${d})`);
  assert.ok(me.onBody?.b === car, 'still in the car');
  const l2 = toBody(car, me.pos.x, me.pos.y, me.pos.z);
  assert.ok(Math.hypot(l2[0] - local0[0], l2[2] - local0[2]) < 1e-6, 'where you were in it');
  // on along the line in the railway place: still aboard
  for (let i = 0; i < 100; i++) {
    stepRail(sim2, 0.1);
    rideBody(me, sim2.world);
    noteBody(me, sim2.world);
  }
  assert.equal(u.mode, 'physics');
  assert.ok(me.onBody?.b === car);
  assert.ok(sim2.world.walkBodies.includes(car));
});

test('the cab: you drive the train (power, brake), the train protection stops it at a red', () => {
  resetRail();
  const sim = placeSim(RAILWAY, 10 + 59.5 / 60);
  attachRail(sim, 'railway', RAILWAY.origin);
  const svc = railService();
  svc.travellers = false;
  const u = svc.units.find((q) => q.route.startsWith('east'));
  u.force = 'physics';
  stepRail(sim, 0.1);
  for (let i = 0; i < 1200 && u.x < 240; i++) stepRail(sim, 0.1);
  // at the leading cab's seat: take the controls
  const w = sim.world;
  const seat = w.seats.find((s) => s.rail?.unit === u.k && s.driver && s.rail.car === (u.flip ? TRAIN.cars - 1 : 0));
  assert.ok(seat, 'a driver\'s seat');
  const me = you(sim, [seat.p[0], seat.p[1] - 0.5, seat.p[2]]);
  const C = cabNear(w, [me.pos.x, me.pos.y, me.pos.z]);
  assert.ok(C && C.u === u);
  takeControls(me, C);
  assert.equal(u.driver, 'player');
  u.lever = 1;
  const v0 = u.v;
  for (let i = 0; i < 50; i++) stepRail(sim, 0.1);
  assert.ok(u.v > v0 + 2, `power: ${v0} → ${u.v}`);
  u.lever = -1;
  for (let i = 0; i < 400 && u.v > 0; i++) stepRail(sim, 0.1);
  assert.equal(u.v, 0, 'the brake stops it');
  // a red ahead (the other unit stood in the next block): full power, the protection trips at the signal
  const o = svc.units.find((q) => q !== u);
  Object.assign(o, { force: 'physics', mode: 'physics', route: u.route, x: u.x + 330, v: 0, phase: 'run', driver: 'player', lever: -1 });
  o.blocks.clear();
  u.blocks.clear(); // (what it was given ahead taken back: the one ahead stands in it)
  u.lever = 1;
  let tripped = false;
  for (let i = 0; i < 900 && !tripped; i++) {
    stepRail(sim, 0.1);
    tripped = u.emergency;
  }
  assert.ok(tripped, 'the emergency brake');
  for (let i = 0; i < 400 && u.v > 0; i++) stepRail(sim, 0.1);
  assert.ok(u.x < o.x - 61.5, 'stopped short of the one ahead');
});

function await_fromBody() {
  return { fromBody: (b, lx, ly, lz) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [b.origin[0] + c * lx + s * lz, b.origin[1] + ly, b.origin[2] - s * lx + c * lz]; } };
}

test('the boards redraw when what they show changes (Boarding, Doors closing, Departed), not every step', () => {
  resetRail();
  const sim = placeSim(CITY, 10 + 58 / 60);
  attachRail(sim, 'city', CITY.origin);
  const R = sim.world.rail;
  const seen = [];
  let rev = R.boardsRev, bumps = 0;
  for (let i = 0; i < 10 * 240; i++) {
    stepRail(sim, 0.1);
    if (R.boardsRev !== rev) {
      rev = R.boardsRev;
      bumps++;
      seen.push(R.departures.find((q) => q.city === 'city')?.status);
    }
  }
  for (const s of ['Doors closing', 'Departed']) assert.ok(seen.includes(s), `${s} shown (${seen})`);
  assert.ok(bumps < 20, `redrawn ${bumps} times in 4 minutes`);
});
