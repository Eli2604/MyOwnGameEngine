import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, cityInterior, stepCity, setCityTime, weekday, describe, posNow } from '../src/world/life/life.js';
import { hourOfDay as hourOf } from '../src/sim/clock.js';
import { addCar, driveCar, stepTraffic, carPose } from '../src/world/transport/routes/traffic.js';
import { lightOf, walkOf, lanePos, CYCLE } from '../src/world/gen/city/streets.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { stepCars } from '../src/sim/cars.js';

/**
 * A town as small as the city layout's contract allows (src/world/gen/city/layout.js cityLayout's shape):
 * a crossroads of an avenue (west–east) and a street (north–south) with lights; a block of flats
 * north-west of it, its door on the avenue; an office block south-east, its door on the avenue.
 */
function town() {
  return {
    roads: {
      nodes: [
        { id: 0, p: [10, 100] },
        { id: 1, p: [100, 100] },
        { id: 2, p: [190, 100] },
        { id: 3, p: [100, 10] },
        { id: 4, p: [100, 190] },
      ],
      edges: [
        { id: 0, a: 0, b: 1, lanes: 4, speed: 13.9, kind: 'avenue' },
        { id: 1, a: 1, b: 2, lanes: 4, speed: 13.9, kind: 'avenue' },
        { id: 2, a: 3, b: 1, lanes: 2, speed: 8.3, kind: 'street' },
        { id: 3, a: 1, b: 4, lanes: 2, speed: 8.3, kind: 'street' },
      ],
    },
    blocks: [
      { id: 0, poly: [[20, 20], [85, 20], [85, 85], [20, 85]] },
      { id: 1, poly: [[115, 115], [180, 115], [180, 180], [115, 180]] },
    ],
    buildings: [
      {
        id: 'home', block: 0, footprint: [[40, 70], [64, 70], [64, 84], [40, 84]], floors: 3, floorH: 2.8, kind: 'apartments',
        entrances: [{ p: [52, 84.2], floor: 0, road: 0 }],
        units: [{ id: 'flat-1', floor: 1, kind: 'flat', beds: 2, desks: 0, rooms: 4 }],
      },
      {
        id: 'office', block: 1, footprint: [[120, 116], [150, 116], [150, 132], [120, 132]], floors: 4, floorH: 3.6, kind: 'offices',
        entrances: [{ p: [135, 115.8], floor: 0, road: 1 }],
        units: [{ id: 'off-2', floor: 2, kind: 'office', beds: 0, desks: 10, rooms: 2 }],
      },
    ],
    parking: [],
    entry: { p: [10, 100], road: 0 },
  };
}

const fakeSim = (time = 3, player = null) => ({
  world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 },
  weather: { time, day: 100, year: 2026, clock: 'fixed' },
  ai: player ? { player: { p: player } } : null,
});

/** One resident who works in the office (days), in the flat; a Wednesday. */
function worker(o = {}) {
  const sim = fakeSim(3, o.player ?? null);
  const city = cityLife(sim, town(), { residents: 1, cars: 0, seed: 4, buses: false, timeSpeed: o.timeSpeed ?? 1, ...o.city });
  const r = city.residents[0];
  r.age = 'adult';
  r.job = { ...city.jobs.find((j) => j.kind === 'office'), k: 0, shift: 'day', rota: 0 };
  r.plan = [];
  r.planDay = -1;
  r.homeAt = null;
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, 3, d);
  return { sim, city, r, d };
}
const B = (city, id) => city.layout.buildings.findIndex((b) => b.id === id);
/** The clock set to a few seconds before he sets off for work. */
function beforeWork(city, r, d) {
  setCityTime(city, 6, d);
  const w = r.plan.find((a) => a.kind === 'work' && a.from >= d * 86400);
  const prev = r.plan[r.plan.indexOf(w) - 1];
  setCityTime(city, hourOf(prev.to) - 5 / 3600, d);
}

test("a resident's day by the clock: in bed at 03:00, at work at 10:00, home at 19:00", () => {
  const { city, r, d } = worker();
  const at = (h) => {
    setCityTime(city, h, d);
    return r.cur;
  };
  let a = at(3);
  assert.equal(a.kind, 'sleep', describe(city, r));
  assert.equal(a.place.bi, B(city, 'home'));
  assert.equal(a.place.anim, 'sleep');
  a = at(10);
  assert.equal(a.kind, 'work', describe(city, r));
  assert.equal(a.place.bi, B(city, 'office'));
  assert.equal(a.place.anim, 'deskSit', 'at a desk');
  // (on the office's floor: the third)
  assert.ok(Math.abs(a.place.p[1] - 2 * 3.6) < 0.01, `on its floor (${a.place.p[1]})`);
  a = at(19);
  assert.equal(a.place.bi, B(city, 'home'), describe(city, r));
  assert.ok(['cook', 'dinner', 'tv', 'reading'].includes(a.kind), a.kind);
  // and the weekend: no work on Sunday morning
  let sun = d;
  while (weekday(city, sun) !== 0) sun++;
  setCityTime(city, 10.5, sun);
  assert.notEqual(r.cur.kind, 'work', describe(city, r));
});

test('commuting: out of the flat by its door, along the pavements, over the lit crossing on green, in at the office door to the desk', () => {
  // (the player by the crossroads: he is a person of the world, waiting at the crossings)
  const { sim, city, r, d } = worker({ player: [100, 0, 100], timeSpeed: 4 });
  beforeWork(city, r, d);
  const office = city.layout.buildings[B(city, 'office')];
  const door = office.entrances[0].p;
  let nearDoor = Infinity, crossings = 0, maxY = 0, wasNear = false;
  const seen = new Set();
  for (let k = 0; k < 20000 && !(r.cur?.kind === 'work'); k++) {
    stepCity(sim, 0.1);
    sim.world.time += 0.1;
    if (!r.trip) continue;
    nearDoor = Math.min(nearDoor, Math.hypot(r.p[0] - door[0], r.p[2] - door[1]));
    maxY = Math.max(maxY, r.p[1]);
    if (r.near && sim.world.enemies.includes(r.rec)) wasNear = true;
    const L = r.trip.legs[r.trip.li];
    for (const m of L.marks ?? []) {
      if (m.kind !== 'cross' || seen.has(m) || L.s < m.s + 0.05) continue;
      seen.add(m);
      crossings++;
      // stepped onto it: his to cross (a lit one on its walk phase, give or take the step it took)
      const ok = walkOf(city.S, m.node, m.edge, city.t) || walkOf(city.S, m.node, m.edge, city.t - 1);
      assert.ok(ok, `on the crossing over road ${m.edge} at ${hourOf(city.t).toFixed(3)} h: not his phase`);
    }
  }
  assert.equal(r.cur?.kind, 'work', describe(city, r));
  assert.ok(wasNear, 'a person of the world near the player');
  assert.ok(r.log.some((l) => l.includes('door out home')), r.log.join('\n'));
  assert.ok(r.log.some((l) => l.includes('door in office')), r.log.join('\n'));
  assert.ok(nearDoor < 1.0, `through the office door (${nearDoor.toFixed(2)} m from it)`);
  assert.ok(crossings >= 1, 'over a crossing');
  assert.ok(maxY > 2 * 3.6 - 0.1, `up the stairs to the third floor (${maxY.toFixed(1)} m)`);
  assert.equal(r.cur.place.anim, 'deskSit');
});

/** A town with only the traffic in it. */
function traffic() {
  const sim = fakeSim(8);
  const city = cityLife(sim, town(), { residents: 0, cars: 0, seed: 1, buses: false });
  return { sim, city };
}
function carOn(city, e, dir, s, slot) {
  const c = addCar(city, null);
  c.e = e;
  c.dir = dir;
  c.s = s;
  driveCar(city, c, slot);
  return c;
}

test('cars: in their lane, stopped by a red light, queued behind the one in front, parked in the bay', () => {
  const { city } = traffic();
  const S = city.S;
  // from the west avenue (eastbound) over the crossroads to a kerb bay on the south street
  const slot = S.slots.find((q) => q.kind === 'kerb' && q.e === 3 && q.dir === 1 && !q.blocked);
  const a = carOn(city, 0, 1, 5, slot);
  const b = carOn(city, 0, 1, -4, { e: 3, dir: 1, s: slot.s - 12 });
  const N = S.nodes[1];
  const E0 = S.edges[0];
  let redSet = false, stoppedAtRed = false, crossedOnRed = false, queued = false, maxOff = 0;
  for (let k = 0; k < 3000 && a.state !== 'parked'; k++) {
    const t = (city.t += 0.1);
    const ea = a.e;
    stepTraffic(city, 0.1, t);
    for (const c of city.cars) carPose(city, c);
    // in its lane: on its line (while on a lane, not turning)
    for (const c of [a, b]) {
      if (c.state !== 'drive' || c.s < 0) continue;
      const p = lanePos(S, c.e, c.dir, c.lane, c.s);
      maxOff = Math.max(maxOff, Math.hypot(p[0] - c.x, p[1] - c.z));
      // (keeping right: an eastbound car south of the avenue's middle)
      if (c.e === 0) assert.ok(c.z > 100, `on the right (${c.z.toFixed(1)})`);
    }
    // its light turns red as it comes up to the crossroads
    if (!redSet && a.e === 0 && E0.laneLen - a.s < 45) {
      redSet = true;
      const g = N.group.get(0);
      N.offset = ((CYCLE.green + CYCLE.amber + 0.5 + g * (CYCLE.green + CYCLE.amber + CYCLE.allRed) - t) % 58 + 58) % 58;
      assert.equal(lightOf(S, 1, 0, t), 'red');
    }
    if (redSet && a.e === 0 && lightOf(S, 1, 0, t) === 'red' && a.v < 0.05) {
      stoppedAtRed = true;
      const front = a.s + a.len / 2;
      assert.ok(front <= E0.laneLen + 0.3 && front > E0.laneLen - 4, `at the stop line (${(E0.laneLen - front).toFixed(1)} m short)`);
      // the one behind: queued, a gap of 1.5–6 m
      if (b.e === 0 && b.v < 0.05) {
        const gap = a.s - b.s - (a.len + b.len) / 2;
        if (gap > 1.5 && gap < 6) queued = true;
      }
    }
    if (ea === 0 && a.e !== 0 && lightOf(S, 1, 0, t) === 'red') crossedOnRed = true;
  }
  assert.ok(stoppedAtRed, 'stopped at the red light');
  assert.ok(!crossedOnRed, 'did not go through on red');
  assert.ok(queued, 'the car behind queued');
  assert.ok(maxOff < 0.05, `on its lane's line (${maxOff.toFixed(3)} m)`);
  assert.equal(a.state, 'parked', a.log.join(', '));
  assert.ok(Math.hypot(a.x - slot.x, a.z - slot.z) < 0.01 && slot.car === a, 'in its bay');
  assert.ok(a.log.includes('parking'));
});

test('fleeing a fire: out of the building, away along the pavements; a call brings the fire brigade', () => {
  const { sim, city, r, d } = worker();
  setCityTime(city, 10, d);
  assert.equal(r.cur.kind, 'work');
  const fire = [r.cur.place.p[0] + 3, r.cur.place.p[1], r.cur.place.p[2]];
  sim.world.events.push({ type: 'ignition', pos: fire, time: 0, name: 'desk' });
  stepCity(sim, 0.1);
  assert.ok(r.trip?.flee, describe(city, r));
  const call = sim.world.events.find((e) => e.type === 'call');
  assert.ok(call && call.service === 'fire', 'the fire brigade called');
  const engine = city.cars.find((c) => c.kind === 'fire');
  assert.ok(engine && engine.emergency, 'a fire engine on its way');
  for (let k = 0; k < 3000 && r.trip; k++) stepCity(sim, 0.1);
  assert.equal(r.cur.kind, 'shelter', describe(city, r));
  assert.ok(!r.inside, 'out of doors');
  const dist = Math.hypot(r.p[0] - fire[0], r.p[2] - fire[2]);
  assert.ok(dist > 35, `away from it (${dist.toFixed(0)} m)`);
  assert.ok(r.log.some((l) => l.includes('door out office')), r.log.join('\n'));
  // it does not go back in while the fire is on; once the fire crew has put it out (fireOut, WP-RESCUEGEAR) he goes back to work
  const isOut = () => sim.world.events.some((e) => e.type === 'fireOut');
  let k = 0;
  for (; k < 4000 && !isOut(); k++) {
    stepCity(sim, 1);
    if (isOut()) break;
    assert.ok(Math.hypot(r.p[0] - fire[0], r.p[2] - fire[2]) > 30 || r.cur?.kind !== 'work', `before the fire is out (${k} s): ${describe(city, r)}`);
  }
  assert.ok(isOut(), 'the fire crew put the fire out');
  let back = false;
  for (let j = 0; j < 4000 && !back; j++) {
    stepCity(sim, 1);
    back = r.cur?.kind === 'work';
  }
  assert.ok(back, `back to work after the fire is out: ${describe(city, r)}`);
});

test('the level of detail: a resident switching between a person of the world and a point on his way, without a jump', () => {
  const { sim, city, r, d } = worker({ timeSpeed: 2 });
  beforeWork(city, r, d);
  // (wherever he is on his way at the moment, the player there and gone again every few steps)
  let prev = null, maxJump = 0, switches = 0, wasNear = false;
  for (let k = 0; k < 6000 && r.cur?.kind !== 'work'; k++) {
    if (r.trip) {
      const on = Math.floor(k / 37) % 2 === 0;
      sim.ai = on ? { player: { p: r.p.slice() } } : null;
    }
    stepCity(sim, 0.1);
    const p = posNow(city, r);
    if (r.near !== wasNear) switches++;
    wasNear = r.near;
    if (prev && r.trip) maxJump = Math.max(maxJump, Math.hypot(p[0] - prev[0], p[2] - prev[2]));
    prev = p.slice();
  }
  assert.ok(switches >= 4, `switched ${switches} times`);
  assert.ok(maxJump < r.speed * 0.2 + 0.05, `at most a step's walk at a time (${maxJump.toFixed(3)} m)`);
  assert.equal(r.cur?.kind, 'work');
});

test("inside one of the city's buildings (a place of its own): its people there are the world's, in its frame", () => {
  const sim = fakeSim(10);
  const city = cityLife(sim, town(), { residents: 1, cars: 0, seed: 4, buses: false, persist: true });
  const r = city.residents[0];
  r.age = 'adult';
  r.job = { ...city.jobs.find((j) => j.kind === 'office'), k: 0, shift: 'day', rota: 0 };
  r.plan = [];
  r.planDay = -1;
  r.homeAt = null;
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, 10, d);
  assert.equal(r.cur.kind, 'work');
  // in the city's place he is in a shell: nobody of the world
  sim.ai = { player: { p: r.p.slice() } };
  stepCity(sim, 0.3);
  assert.equal(r.near, false, 'not drawn in the shell of his office');
  // the player goes in by the office's door: its inside (floors 0–3) a world of its own
  const inside = fakeSim(10);
  const c2 = cityInterior(inside, 'city-office', { ground: 0.2, floors: 4 });
  assert.equal(c2, city, 'the same city goes on');
  assert.equal(inside.world.city, city);
  const o = city.layout.buildings.find((b) => b.id === 'office');
  inside.ai = { player: { p: [o.width / 2 + 2, 0.2 + 2 * 3.6, o.depth / 2 + 1.5] } };
  stepCity(inside, 0.3);
  assert.ok(r.near && inside.world.enemies.includes(r.rec), 'a person of the world in there');
  const p = r.rec.p;
  assert.ok(p[0] > 2 && p[0] < o.width + 2 && p[2] > 1.5 && p[2] < o.depth + 1.5, `in the building's frame (${p.map((v) => v.toFixed(1))})`);
  assert.ok(Math.abs(p[1] - (0.2 + 2 * 3.6)) < 0.01, `on his floor (${p[1]})`);
  assert.equal(r.rec.anim, 'deskSit');
  // and out again: the city's place (the same city, the record gone from the interior)
  const out = fakeSim(10);
  const c3 = cityLife(out, town(), { residents: 1, cars: 0, seed: 4, buses: false, persist: true });
  assert.equal(c3, city);
  assert.equal(r.near, false);
});

test('a pedestrian waits at a red crossing and goes on green', () => {
  const { sim, city, r, d } = worker({ player: [100, 0, 100], timeSpeed: 1 });
  beforeWork(city, r, d);
  let waitedRed = 0;
  for (let k = 0; k < 40000 && r.cur?.kind !== 'work'; k++) {
    stepCity(sim, 0.1);
    if (r.waiting) {
      const L = r.trip.legs[r.trip.li];
      const m = L.marks[L.mi];
      assert.equal(m.kind, 'cross');
      assert.ok(!walkOf(city.S, m.node, m.edge, city.t) || city.S.nodes[m.node].ctrl !== 'signal' || waitedRed === 0, 'waiting only while it is not his to cross');
      waitedRed++;
    }
  }
  assert.equal(r.cur?.kind, 'work');
  assert.ok(waitedRed > 0, 'waited at a crossing (the lights are against him part of the time)');
});

test('the cost of a step: 400 residents and 120 cars, the player in the middle of the city', () => {
  const layout = cityLayout({ seed: 7, size: [300, 300] });
  const sim = fakeSim(8, [150, 0, 150]);
  const city = cityLife(sim, layout, { residents: 400, cars: 120, seed: 3 });
  let d = Math.floor(city.t / 86400);
  while (weekday(city, d) !== 2) d++;
  setCityTime(city, 7.9, d);
  const run = (n, dt) => {
    const ms = [];
    for (let k = 0; k < n; k++) {
      const t0 = performance.now();
      stepCity(sim, dt);
      stepCars(sim, dt); // (the cars under the world's dynamics: theirs)
      sim.world.time += dt;
      ms.push(performance.now() - t0);
    }
    ms.sort((a, b) => a - b);
    return { mean: ms.reduce((a, b) => a + b, 0) / n, median: ms[n >> 1], p95: ms[Math.floor(n * 0.95)] };
  };
  // (the morning rush under way: ×60 for a quarter of an hour, then real time)
  city.opts.timeSpeed = 60;
  const fast = run(900, 1 / 30);
  city.opts.timeSpeed = 1;
  run(60, 1 / 30);
  const real = run(900, 1 / 30);
  const near = city.stats.near, phys = city.stats.phys;
  const moving = city.residents.filter((r) => r.trip).length;
  console.log(`  city step (400 residents, ${city.cars.length} cars): real time ${real.mean.toFixed(2)} ms mean, ${real.median.toFixed(2)} median, ${real.p95.toFixed(2)} p95 (${near} near, ${phys} cars under dynamics, ${moving} on their way); ×60 ${fast.mean.toFixed(2)} ms mean, ${fast.median.toFixed(2)} median, ${fast.p95.toFixed(2)} p95`);
  assert.ok(near > 0 && near <= 32);
  assert.ok(real.median < 15 && fast.median < 15, 'under 15 ms a step');
  assert.ok(real.mean < 15, `mean ${real.mean.toFixed(1)} ms`);
});


test('the buses: residents wait at the stops, board the bus, ride it and get off at the stop near where they go', { timeout: 300000 }, () => {
  const layout = cityLayout({ seed: 7, size: [300, 300] });
  const sim = fakeSim(7);
  const city = cityLife(sim, layout, { residents: 300, cars: 90, seed: 7 });
  let d = Math.floor(city.t / 86400);
  while (weekday(city, d) !== 2) d++;
  setCityTime(city, 7.5, d);
  city.opts.timeSpeed = 60;
  assert.ok(city.busStops.length >= 4, `${city.busStops.length} stops`);
  let waitSeen = 0, rideSeen = 0, maxRiders = 0;
  for (let k = 0; k < 30 * 60 * 2; k++) {
    stepCity(sim, 1 / 30);
    sim.world.time += 1 / 30;
    for (const r of city.residents) {
      const L = r.trip?.legs[r.trip.li];
      if (L?.kind !== 'bus') continue;
      posNow(city, r);
      if (L.state === 'wait') {
        // (at his stop, on the pavement by it)
        assert.ok(Math.hypot(r.p[0] - L.from.foot.x, r.p[2] - L.from.foot.z) < 2.5, `waiting at the stop: ${r.p.map((v) => v.toFixed(1))} vs ${L.from.foot.x.toFixed(1)},${L.from.foot.z.toFixed(1)} near ${r.near} ctl ${r.ctl}`);
        waitSeen++;
      } else {
        // (aboard: where his bus is, and counted in it)
        assert.ok(Math.hypot(r.p[0] - L.bus.x, r.p[2] - L.bus.z) < 1e-6 && L.bus.riders.has(r) && r.inside, 'in the bus');
        rideSeen++;
      }
    }
    for (const c of city.cars) if (c.riders) maxRiders = Math.max(maxRiders, c.riders.size);
  }
  assert.ok(waitSeen > 0 && rideSeen > 0, `${waitSeen} waiting, ${rideSeen} riding`);
  assert.ok(city.stats.busTrips >= 5, `${city.stats.busTrips} rides done`);
  assert.ok(maxRiders <= 60);
  // one who rode: on at his stop, off at the one by where he went, the rest on foot
  const r = city.residents.find((q) => q.log.some((l) => l.includes('off the bus')));
  const i = r.log.findIndex((l) => l.includes('on the bus'));
  assert.ok(i > 0 && r.log[i - 1].includes('at the bus stop') && r.log[i + 1].includes('off the bus'), r.log.join(' | '));
  console.log(`  buses: ${city.stats.busTrips} rides in two hours of the morning, ${maxRiders} aboard at most`);
});
