import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, stepCity, setCityTime, weekday } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { commitCrime, policeCall, launchUnit, dispatchTo, policeReport } from '../src/world/life/police.js';
import { carOnRoad, driveCar, removeCar } from '../src/world/transport/routes/traffic.js';
import { freeSlot } from '../src/world/gen/city/streets.js';
import { PURSUIT } from '../src/ai/commanders/pursuit.js';

/**
 * A stolen car chased on the road (PLAN3 AJ, src/ai/commanders/pursuit.js): the theft called in while the
 * thief drives it, a patrol car goes after the car itself, closes on it and stops it (boxed in, at a
 * roadblock, or by the PIT); the thief out of it on foot, chased and arrested. The Port city's city.
 */
const fakeSim = () => ({ world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 10, day: 100, year: 2026, clock: 'fixed' }, ai: null });
function town(o = {}) {
  const sim = fakeSim();
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: o.residents ?? 300, cars: o.cars ?? 90, seed: 3, speeders: false, ...o.city });
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, o.hour ?? 23, d);
  return { sim, city };
}
const run = (sim, n, dt = 0.1, until = () => false) => {
  for (let k = 0; k < n; k++) {
    stepCity(sim, dt);
    sim.world.time += dt;
    if (until()) return true;
  }
  return false;
};
const evs = (sim, type) => sim.world.events.filter((e) => e.type === type);

test('a car theft called in while the thief drives: a patrol car goes after the car, closes on it and stops it; the thief out on foot and arrested', { timeout: 600000 }, () => {
  const { sim, city } = town();
  const P = city.police;
  P.felons.forEach((q) => (q.nextCrime = Infinity));
  const r = P.felons[0];
  const C = commitCrime(city, r, 'carTheft');
  assert.ok(C, 'a car to steal');
  city.opts.timeSpeed = 10;
  run(sim, 20000, 0.1, () => C.state !== 'planned');
  city.opts.timeSpeed = 1;
  assert.equal(C.state, 'committed');
  const T = C.car;
  assert.ok(T.thief === r, 'he drives it');
  // (a long way to go, so that the chase is on the road. Since the city's traffic takes the route network's fastest
  // way (docs/engine/editor-and-tools.md, Route features: the network drives the city's traffic, traffic.js planRoute)
  // the avenues bring him to the farthest bay of this small town before the patrol car closes: so he drives by the
  // far corners first, each the farthest from the last, and only then to the farthest bay)
  const corners = [];
  for (const [x, z] of [[-140, -140], [140, 140], [-140, 140], [140, -140]]) {
    const q = freeSlot(city.S, city.S.O[0] + x + 150, city.S.O[2] + z + 150, 80);
    if (q) corners.push(q);
  }
  const farthest = (p, qs) => qs.reduce((b, q) => (!b || Math.hypot(q.x - p.x, q.z - p.z) > Math.hypot(b.x - p.x, b.z - p.z) ? q : b), null);
  const legs = [];
  for (let p = T, k = 0; k < 3 && corners.length; k++) legs.push((p = farthest(p, corners.filter((q) => !legs.includes(q)))));
  if (legs.length) {
    if (T.dest?.slot) T.dest.slot.car = null;
    const leg = (k) => {
      const q = legs[k];
      if (k === legs.length - 1) driveCar(city, T, q, { onArrive: () => ((T.thief = null), (r.drivingCar = null)) });
      else driveCar(city, T, { e: q.e, dir: q.dir, s: q.s }, { onArrive: () => leg(k + 1) });
    };
    leg(0);
  }
  // called in at once (a passer-by saw it)
  policeCall(city, { crime: 'carTheft', at: C.at, record: C });
  assert.ok(run(sim, 400, 0.1, () => !!C.pursuit), `a pursuit: ${policeReport(city)}`);
  const Pu = C.pursuit;
  const lead = Pu.lead.car;
  assert.ok(lead.siren && lead.emergency, 'lights and siren');
  assert.ok(T.flee, 'he flees');
  assert.ok(evs(sim, 'pursuit').length === 1);
  const d0 = Math.hypot(lead.x - T.x, lead.z - T.z);
  let dMin = d0;
  run(sim, 9000, 0.1, () => {
    dMin = Math.min(dMin, Math.hypot(lead.x - T.x, lead.z - T.z));
    return Pu.state !== 'chase';
  });
  assert.equal(Pu.state, 'stopped', `stopped: ${Pu.state} (${Pu.how}), ${(city.t - Pu.t0).toFixed(0)} s; ${d0.toFixed(0)} → ${dMin.toFixed(0)} m`);
  assert.ok(['boxed', 'roadblock', 'pit'].includes(Pu.how), `by the police: ${Pu.how}`);
  assert.ok(dMin < PURSUIT.box + 4, `closed on it: ${d0.toFixed(0)} → ${dMin.toFixed(1)} m`);
  assert.equal(T.v, 0, 'the stolen car stopped');
  assert.ok(!T.thief && r.drivingCar == null && r.ctl !== 'driving', 'the thief out of it');
  assert.ok(evs(sim, 'pursuitEnd').length === 1);
  assert.ok(!(city.blocks ?? []).length, 'the roadblock lifted');
  // on foot: run down and arrested
  assert.ok(run(sim, 3000, 0.1, () => C.caught), `arrested: ${C.state} ${Pu.lead.crew.map((a) => a.task)}`);
  assert.ok(evs(sim, 'arrest').some((e) => e.id === r.id));
});

test('the PIT: close behind it on a straight at speed, the patrol car spins the stolen car out to a stop', { timeout: 300000 }, () => {
  const { sim, city } = town({ residents: 0, cars: 0, hour: 11, city: { patrols: false } });
  const S = city.S;
  const E = [...S.edges].sort((a, b) => b.laneLen - a.laneLen)[0];
  assert.ok(E.laneLen > 60, `a straight: ${E.laneLen.toFixed(0)} m`);
  const T = carOnRoad(city, { e: E.i, dir: 1, s: 10 }, { kind: 'car' });
  T.v = 11;
  driveCar(city, T, { e: E.i, dir: 1, s: E.laneLen - 4 });
  T.thief = { name: 'a thief' };
  const u = launchUnit(city);
  const old = u.car;
  const c = carOnRoad(city, { e: E.i, dir: 1, s: 0.5 }, { kind: 'police' });
  c.v = 11;
  Object.assign(c, { patrol: u, police: true });
  u.car = c;
  removeCar(city, old);
  const C = { id: 999, kind: 'carTheft', at: [T.x, S.y, T.z], t: city.t, state: 'reported', suspect: null, drivingCar: T, car: T, closed: false, log: [] };
  city.police.crimes.push(C);
  const was = PURSUIT.pitAfter;
  PURSUIT.pitAfter = 0; // (at once: the straight is short)
  try {
    dispatchTo(city, u, C);
    assert.ok(C.pursuit && C.pursuit.state === 'chase');
    run(sim, 600, 0.05, () => C.pursuit.state !== 'chase');
  } finally {
    PURSUIT.pitAfter = was;
  }
  assert.equal(C.pursuit.how, 'pit', `${C.pursuit.state} ${C.pursuit.how}: T at ${T.s.toFixed(0)} (${T.v.toFixed(1)} m/s), the patrol at ${c.s.toFixed(0)}`);
  assert.ok(T.spun, 'spun out');
  assert.ok(evs(sim, 'pit').length === 1);
  run(sim, 40, 0.05);
  assert.equal(T.v, 0, 'to a stop, and held there');
  assert.equal(T.state, 'stop');
  assert.equal(c.state, 'scene', 'the patrol car there, its officers out');
  assert.ok(u.crew.every((a) => !a.inCar));
});
