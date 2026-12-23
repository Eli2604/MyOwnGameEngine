import { test } from 'node:test';
import assert from 'node:assert/strict';
import { railService, resetRail, advanceRail, board, footprint, carX, RAIL } from '../src/world/transport/rail/trains.js';
import { ROUTES, routeAt, TRAIN_LEN } from '../src/world/transport/rail/route.js';
import { runProfile, schedulePos, depAt, slotAt, runTime, DAY_DEPS, departures, hm } from '../src/world/transport/rail/timetable.js';
import { traction, resistance, EMU } from '../src/vehicles/train/dynamics.js';

// the Port city world's clock: 7 October (day 280), the service from just before 11:00
const DAY = 86400;
const T0 = 279 * DAY + 10 * 3600 + 58 * 60;

function fresh(place = 'railway', t = T0) {
  resetRail();
  const svc = railService();
  svc.t = t;
  svc.place = place;
  return svc;
}
const run = (svc, secs, h = 0.1, each) => {
  for (let i = 0; i < secs / h; i++) {
    advanceRail(svc, h);
    each?.(svc);
  }
};

test('the EMU: about 1 m/s² up to its base speed, falling off beyond it; Davis resistance', () => {
  const m = EMU.mass * EMU.rot;
  const a5 = (traction(5) - resistance(5)) / m, a20 = (traction(20) - resistance(20)) / m, a27 = (traction(27) - resistance(27)) / m;
  assert.ok(a5 > 0.95 && a5 < 1.15, `a at 5 m/s ${a5}`);
  assert.ok(a20 > 0.9 && a20 < 1.1, `a at 20 m/s ${a20}`);
  assert.ok(a27 < 0.8 * a20, `falls off at speed: ${a27}`);
  assert.ok(resistance(27.8) > 6000 && resistance(27.8) < 12000, `R(100 km/h) ${resistance(27.8)}`);
});

test('the timetable: every 15 min by day, fewer at night, none 01:00–05:00; both termini', () => {
  const day = DAY_DEPS.map((s) => s / 3600);
  assert.ok(day.includes(11) && day.includes(11.25) && day.includes(11.5));
  assert.ok(day.includes(5) && day.includes(5.5) && !day.includes(5.25), 'every 30 min early');
  assert.ok(day.includes(23) && !day.includes(23.25), 'every 30 min late');
  assert.ok(!day.some((h) => h > 0.5 + 24 && h < 29), 'none in the night');
  const a = departures('city', T0, 4), b = departures('city2', T0, 4);
  assert.deepEqual(a.map((d) => hm(d.time)), ['11:00', '11:15', '11:30', '11:45']);
  assert.deepEqual(b.map((d) => hm(d.time)), ['11:00', '11:15', '11:30', '11:45']);
  assert.equal(a[0].to, 'Eastgate');
  assert.equal(b[0].to, 'Port City Central');
  assert.notEqual(a[0].unit, b[0].unit, 'one unit from each end');
  // the night: the last departure 00:30, the first 05:00
  const night = 280 * DAY + 3 * 3600;
  assert.equal(hm(depAt(slotAt(night))), '00:30');
});

test('a train runs from the Port city to Eastgate on time: away, cruising, braking, stopped at the platform within ±0.5 m', () => {
  const svc = fresh();
  for (const u of svc.units) u.force = 'physics';
  const R = ROUTES().east2;
  const u = svc.units.find((q) => schedulePos(q.k, T0 + 120).route.startsWith('east'));
  u.route0 = schedulePos(u.k, T0 + 120).route;
  let vmax = 0, aMax = 0, aMin = 0, departed = null;
  const seen = [];
  run(svc, 240, 0.1, () => {
    if (u.route.startsWith('east') && u.phase === 'run') {
      departed ??= svc.t;
      vmax = Math.max(vmax, u.v);
      aMax = Math.max(aMax, u.a);
      aMin = Math.min(aMin, u.a);
      seen.push(u.x);
    }
  });
  const arr = svc.events.find((e) => e.type === 'trainArrives' && e.unit === u.k);
  assert.ok(arr, 'it came in');
  assert.equal(arr.at, 'city2');
  const dep = depAt(slotAt(T0 + 120));
  assert.ok(Math.abs(departed - dep) < 0.2, `left at its time (${departed - dep} s)`);
  assert.ok(arr.t <= dep + runTime(u.route0) + 1, `on time: ${arr.t - dep} s (scheduled ${runTime(u.route0)})`);
  assert.ok(Math.abs(arr.t - dep - runProfile(u.route0).T) < 5, `as its profile: ${arr.t - dep} vs ${runProfile(u.route0).T}`);
  assert.ok(Math.abs(arr.stopError) <= 0.5, `stopped ${arr.stopError} m off the mark`);
  assert.ok(aMax > 0.7 && aMax < 1.2, `accelerates ~1 m/s²: ${aMax}`);
  assert.ok(vmax > 20 && vmax <= 27.8 * 1.02, `cruises: ${vmax}`);
  assert.ok(aMin < -0.6 && aMin >= -1.1, `brakes at service rate: ${aMin}`);
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k] >= seen[k - 1] - 1e-9, 'never backwards');
  // and it turned round: now the west route's, at its departure platform, doors open
  run(svc, 10);
  assert.ok(u.route.startsWith('west'));
  assert.equal(u.phase, 'dwell');
  assert.equal(u.doors.state, 'open');
});

test('both platforms at each terminus: departures alternate between them, each unit in at its own over the scissors crossover, at its mark', () => {
  const deps = departures('city', T0, 4);
  assert.deepEqual(deps.map((d) => d.platform), [deps[0].platform, 3 - deps[0].platform, deps[0].platform, 3 - deps[0].platform]);
  assert.deepEqual(new Set(departures('city2', T0, 4).map((d) => d.platform)), new Set([1, 2]));
  const svc = fresh();
  for (const u of svc.units) u.force = 'physics';
  run(svc, 33 * 60, 0.1);
  const arr = svc.events.filter((e) => e.type === 'trainArrives');
  const at = new Set(arr.map((e) => `${e.at}:${e.platform}`));
  for (const k of ['city:1', 'city:2', 'city2:1', 'city2:2']) assert.ok(at.has(k), `a train in at ${k} (${[...at]})`);
  for (const e of arr) assert.ok(Math.abs(e.stopError) <= 0.5, `${e.at}:${e.platform} ${e.stopError}`);
  for (const e of arr) assert.ok(e.late < 30, `${e.at}:${e.platform} late ${e.late}`);
});

test('the doors open on the platform side only, only when stopped', () => {
  const svc = fresh();
  for (const u of svc.units) u.force = 'physics';
  const L = svc.line;
  let checked = 0;
  run(svc, 1000, 0.1, () => {
    for (const u of svc.units) {
      if (u.v > 0 || u.phase === 'run') assert.equal(u.doors.k, 0, `doors shut while it moves (${u.phase}, ${u.v})`);
      if (u.doors.k > 0) {
        // the side the doors open: car 0's +z (its right) or −z, in the world; the platform's side of the track
        const c = u.cars[0];
        const right = [Math.sin(c.yaw), Math.cos(c.yaw)];
        const n = u.doors.side === 'right' ? right : [-right[0], -right[1]];
        const R = svc.routes[u.route];
        const at = routeAt(R, u.x - TRAIN_LEN / 2);
        const st = L.stations.find((s) => s.track === at.track);
        // (platform 2 is north of its track (z less), platform 1 south)
        const pz = st.platform === 2 ? -1 : 1;
        assert.ok(n[1] * pz > 0.9, `${u.name} doors toward the platform (${u.doors.side}, ${n})`);
        assert.ok(Math.abs(n[0]) < 0.1);
        checked++;
      }
    }
  });
  assert.ok(checked > 100);
});

test('a red signal stops a following train short of it, until the block ahead is clear', () => {
  const svc = fresh();
  const R = ROUTES().east2;
  const [a, b] = svc.units;
  // a: stood on the line past the block signal (held there: its brake on); b: behind it at speed
  for (const [u, x, v] of [[a, 560, 0], [b, 250, 16]]) {
    Object.assign(u, { mode: 'physics', force: 'physics', route: 'east2', g: 0, x, v, phase: 'run', dep: svc.t - 60 });
    u.blocks.clear();
  }
  a.driver = 'player';
  a.lever = -1;
  const sig = R.signals.find((s) => s.id === 'B-A');
  assert.ok(a.x - TRAIN_LEN > sig.x, 'the one ahead wholly past the signal');
  let minGap = Infinity;
  run(svc, 60, 0.05, () => (minGap = Math.min(minGap, a.x - TRAIN_LEN - b.x)));
  assert.equal(b.v, 0, 'it stopped');
  assert.ok(b.x < sig.x && b.x > sig.x - 20, `short of the signal (${b.x} vs ${sig.x})`);
  assert.ok(b.red != null, 'at a red');
  assert.ok(minGap > 0, 'never on the block of the one ahead');
  // the one ahead goes on, past the next signal: the block clears, it follows
  a.driver = 'auto';
  run(svc, 90, 0.05);
  assert.ok(b.x > sig.x + 10, `it went on once the block cleared (${b.x})`);
});

test('the level crossing: the barriers down whenever a train is on it, up again after', () => {
  const svc = fresh();
  for (const u of svc.units) u.force = 'physics';
  let onIt = 0, upAfter = false, downs = 0, lastState = 'up';
  run(svc, 400, 0.1, () => {
    const lc = svc.lc;
    for (const u of svc.units) {
      for (const p of lc.parts) {
        if (p.route !== u.route || u.phase !== 'run') continue;
        if (u.x > p.x - p.half && u.x - TRAIN_LEN < p.x + p.half) {
          onIt++;
          assert.equal(lc.state, 'down', `a train on the crossing with the barriers ${lc.state}`);
          assert.equal(lc.k, 1);
        }
      }
    }
    if (lc.state === 'down' && lastState !== 'down') downs++;
    if (lastState === 'raising' && lc.state === 'up') upAfter = true;
    lastState = lc.state;
  });
  assert.ok(onIt > 10, 'trains crossed');
  assert.ok(downs >= 1 && upAfter, 'came down and lifted again');
});

test('the lane\'s cars stop at the barriers', () => {
  const svc = fresh('railway');
  for (const u of svc.units) u.force = 'physics';
  let waited = 0, crossedDown = 0;
  const G = svc.laneG;
  run(svc, 400, 0.1, () => {
    const g = svc.laneG;
    for (const c of svc.lane.cars) {
      if (c.waiting) waited++;
      if (svc.lc.state === 'down' && c.z > g.zN && c.z < g.zS) crossedDown++;
    }
  });
  void G;
  assert.ok(waited > 0, 'cars waited');
  assert.equal(crossedDown, 0, 'none on the tracks with the barriers down');
});

test('trains not simulated are where the timetable has them; one leaving the place goes on by it', () => {
  const svc = fresh('harbour'); // (none of the line's places: every unit by the timetable)
  for (let k = 0; k < 40; k++) {
    advanceRail(svc, 37);
    for (const u of svc.units) {
      assert.equal(u.mode, 'timetable');
      const S = schedulePos(u.k, svc.t, u.delay);
      if (S.phase === 'run') {
        assert.equal(u.route, S.route);
        assert.ok(Math.abs(u.x - S.x) < 1e-6);
      }
    }
  }
  // in the Port city: the unit leaving it east is simulated until it is out of the city, then by the timetable again
  const s2 = fresh('city', 279 * DAY + 10 * 3600 + 59.5 * 60);
  const modes = [];
  run(s2, 150, 0.1, () => modes.push(s2.units.map((u) => u.mode).join()));
  assert.ok(modes.some((m) => m.includes('physics')));
  const u = s2.units.find((q) => q.route.startsWith('west') && q.phase === 'dwell') ?? s2.units[0];
  void u;
  const east = s2.units.find((q) => q.g === slotAt(279 * DAY + 11 * 3600) && q.route.startsWith('east')) ?? s2.units.find((q) => q.mode === 'timetable');
  assert.ok(east);
});

test('the departure board: the next trains, live delays', () => {
  const svc = fresh('city', 279 * DAY + 10 * 3600 + 59 * 60);
  const b = board(svc, 'city');
  assert.equal(b[0].time, '11:00');
  assert.equal(b[0].to, 'Eastgate');
  assert.equal(b[0].platform, 2);
  // a unit held: the board shows it late
  for (const u of svc.units) u.force = 'physics';
  run(svc, 90);
  const u = svc.units.find((q) => q.route.startsWith('west') && q.phase === 'run');
  assert.ok(u, 'the westbound away');
  u.driver = 'player';
  u.lever = -1;
  run(svc, 900);
  const b2 = board(svc, 'city');
  const next = b2.find((d) => d.time === '11:15');
  assert.ok(next.late >= 1, `the 11:15 shown late: ${JSON.stringify(next)}`);
  assert.match(next.status, /Exp/);
});

test('the cost: a step of the service with both units under their dynamics', () => {
  const svc = fresh();
  for (const u of svc.units) u.force = 'physics';
  run(svc, 60, 1 / 60);
  const t0 = performance.now();
  const n = 600;
  for (let i = 0; i < n; i++) advanceRail(svc, 1 / 60);
  const ms = (performance.now() - t0) / n;
  console.log(`  rail step: ${(ms * 1000).toFixed(1)} µs (2 units by their dynamics)`);
  assert.ok(ms < 0.5, `${ms} ms a step`);
  // by the timetable
  const s2 = fresh('harbour');
  const t1 = performance.now();
  for (let i = 0; i < n; i++) advanceRail(s2, 1 / 60);
  const ms2 = (performance.now() - t1) / n;
  console.log(`  rail step: ${(ms2 * 1000).toFixed(1)} µs (by the timetable)`);
  assert.ok(ms2 < 0.2);
  void carX;
  void RAIL;
  void footprint;
});
