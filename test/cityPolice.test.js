import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, stepCity, setCityTime, weekday, describe, posNow } from '../src/world/life/life.js';
import { hourOfDay as hourOf } from '../src/sim/clock.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { commitCrime, policeReport, POLICE } from '../src/world/life/police.js';
import { stepCars } from '../src/sim/cars.js';

/**
 * The city's police (src/world/life/police.js): a burglary called in and answered, the patrols going
 * round their beats (more at night, the shift change at the station), the player's shots reported
 * and answered. The Port city's city (the Port city's file: cityLayout seed 7, 300 × 300 m) with 300
 * residents and 90 cars; a world of records only (no voxels).
 */
const fakeSim = (player = null) => ({
  world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 },
  weather: { time: 10, day: 100, year: 2026, clock: 'fixed' },
  ai: player ? { player: { p: player } } : null,
});
function town(o = {}) {
  const sim = fakeSim(o.player ?? null);
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 300, cars: 90, seed: 3, speeders: false, ...o.city });
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, o.hour ?? 10, d);
  return { sim, city, d };
}
const run = (sim, n, dt = 0.1) => {
  for (let k = 0; k < n; k++) {
    stepCity(sim, dt);
    stepCars(sim, dt); // (the cars under the world's dynamics near the player: theirs)
    sim.world.time += dt;
  }
};
const evs = (sim, type) => sim.world.events.filter((e) => e.type === type);

test('a burglary while its people are out: called in when they come home; a patrol car drives there with its siren on; the officers question them and search', () => {
  const { sim, city, d } = town({ city: { patrols: { day: 2, night: 2 } } });
  const P = city.police;
  P.felons.forEach((r) => (r.nextCrime = Infinity)); // (only the one we ask for)
  const r = P.felons[0];
  const C = commitCrime(city, r, 'burglary');
  assert.ok(C, 'a flat to break into (its people all out)');
  assert.ok(C.household.length > 0 && C.household.every((q) => q.cur?.place?.bi !== C.home.bi || q.trip), 'its people out: ' + C.household.map((q) => describe(city, q)).join('; '));
  // he walks there and breaks in
  city.opts.timeSpeed = 10;
  for (let k = 0; k < 20000 && C.state === 'planned'; k++) stepCity(sim, 0.1);
  assert.equal(C.state, 'committed', describe(city, r));
  assert.ok(C.unitRef?.burgled, 'the flat marked burgled');
  assert.equal(evs(sim, 'burglary').length, 1);
  if (C.callBy) C.callAt = Infinity; // (no neighbour saw it: they find it themselves)
  // the household comes home in the evening and calls
  const home = C.household[0];
  const back = home.plan.find((a) => a.from > city.t && a.place.bi === C.home.bi && a.kind !== 'sleep');
  assert.ok(back, 'a time to come home');
  setCityTime(city, hourOf(back.from) - 0.25, d);
  city.opts.timeSpeed = 6;
  for (let k = 0; k < 40000 && !C.called; k++) stepCity(sim, 0.1);
  assert.ok(C.called, 'called in');
  assert.ok(C.household.includes(C.caller), `by one of its people (${C.caller?.name})`);
  const call = sim.world.events.find((e) => e.type === 'call' && e.service === 'police' && e.crime === 'burglary');
  assert.ok(call, 'the call: { type: call, service: police, crime }');
  assert.ok(call.at && call.suspect === r.id, `where, and who it was (${call.suspect})`);
  assert.ok(evs(sim, 'callPolice').length >= 1, 'callPolice for the stories');
  // the nearest free patrol car: lights and siren, through the traffic
  city.opts.timeSpeed = 1;
  const u = C.unit;
  assert.ok(u, 'a car sent: ' + policeReport(city));
  assert.ok(u.car.siren && u.car.emergency, 'its siren on');
  const d0 = Math.hypot(u.car.x - C.at[0], u.car.z - C.at[2]);
  let yielded = 0;
  for (let k = 0; k < 6000 && u.state === 'toCall'; k++) {
    run(sim, 1);
    yielded = Math.max(yielded, city.cars.filter((c) => c.yieldUntil > city.t).length);
  }
  assert.equal(u.state, 'onScene', u.car.log.join(', '));
  assert.ok(Math.hypot(u.car.x - C.at[0], u.car.z - C.at[2]) < 30, `it drove there (from ${d0.toFixed(0)} m)`);
  assert.ok(evs(sim, 'policeOnScene').length >= 1);
  // the officers get out: one to the caller, one searching
  const [q, s] = u.crew;
  assert.ok(!q.inCar && !s.inCar, 'out of the car');
  for (let k = 0; k < 3000 && !C.statement; k++) run(sim, 1);
  assert.ok(C.statement, 'the caller questioned: ' + P.log.slice(-4).join('; '));
  assert.ok(P.log.some((l) => l.includes(`questions ${C.caller.name}`)));
  for (let k = 0; k < 4000 && !C.closed; k++) run(sim, 1);
  assert.ok(C.closed, 'the report written');
  assert.ok(['report', 'arrested'].includes(C.state), C.state);
  const rep = evs(sim, 'report').at(-1);
  assert.ok(rep && rep.crime === 'burglary', 'a report');
  for (let k = 0; k < 600 && u.state === 'onScene'; k++) run(sim, 1);
  assert.ok(['patrol', 'transport', 'toStation'].includes(u.state), `back in the car (${u.state})`);
  console.log(`  burglary: ${P.log.filter((l) => /burgl|questions|report|unit \d+ (to|on)/.test(l)).join(' | ')} (cars pulled over for it: up to ${yielded} at once)`);
});

test('a robbery: the victim calls, the officers see the robber, run him down and arrest him; to the cells', () => {
  const { sim, city } = town({ hour: 17.5 });
  const P = city.police;
  P.felons.forEach((r) => (r.nextCrime = Infinity));
  const r = P.felons[1] ?? P.felons[0];
  const C = commitCrime(city, r, 'robbery');
  assert.ok(C);
  for (let k = 0; k < 60000 && !C.closed; k++) stepCity(sim, 0.1);
  assert.ok(C.victim, 'someone robbed');
  assert.ok(C.called, 'called in');
  assert.ok(P.log.some((l) => l.includes('a chase on foot')), P.log.join('\n'));
  assert.ok(C.caught, 'caught: ' + P.log.slice(-6).join('; '));
  const a = sim.world.events.find((e) => e.type === 'arrest' && e.id === r.id);
  assert.ok(a, 'arrest');
  for (let k = 0; k < 20000 && r.ctl !== 'custody'; k++) stepCity(sim, 0.1);
  assert.equal(r.ctl, 'custody', describe(city, r));
});

test('patrol cars keep moving round their beats; more at night; the shift change at the station', () => {
  const { sim, city, d } = town({ hour: 13.4 });
  const P = city.police;
  P.felons.forEach((r) => (r.nextCrime = Infinity));
  city.opts.timeSpeed = 4;
  run(sim, 120);
  const units = P.units.filter((u) => u.kind === 'patrol');
  assert.equal(units.length, POLICE.patrols.day, policeReport(city));
  // round their loops: moving, past each of their beat's junctions, a lap and more in 25 minutes
  const seen = new Map(units.map((u) => [u, { dist: 0, last: [u.car.x, u.car.z], via: new Set(), stopped: 0 }]));
  for (let k = 0; k < 3750; k++) {
    run(sim, 1);
    for (const u of units) {
      const S = seen.get(u);
      S.dist += Math.hypot(u.car.x - S.last[0], u.car.z - S.last[1]);
      S.last = [u.car.x, u.car.z];
      for (const n of u.beat ?? []) if (Math.hypot(city.S.nodes[n].x - u.car.x, city.S.nodes[n].z - u.car.z) < 30) S.via.add(n);
      if (u.car.v < 0.1) S.stopped++;
    }
  }
  for (const u of units) {
    const S = seen.get(u);
    assert.ok(S.dist > 3000, `unit ${u.id} drove ${S.dist.toFixed(0)} m`);
    assert.equal(S.via.size, u.beat.length, `unit ${u.id} past its beat's junctions (${[...S.via]} of ${u.beat})`);
    assert.ok(u.car.loop && u.car.state === 'drive', `still on its loop (${u.state}, ${u.car.state})`);
  }
  // the shift change: 14:00 (late shift): in to the station, a new crew, out again
  const names = units.map((u) => u.crew.map((a) => a.name).join('/'));
  setCityTime(city, 13.97, d);
  for (let k = 0; k < 9000 && evs(sim, 'shiftChange').length < units.length; k++) run(sim, 1);
  assert.ok(evs(sim, 'shiftChange').length >= units.length, 'the shift changed: ' + policeReport(city));
  run(sim, 300);
  for (const u of units) assert.ok(P.units.includes(u) && u.state === 'patrol', `unit ${u.id} out again (${u.state})`);
  console.log(`  patrols: ${units.map((u) => `unit ${u.id}: ${seen.get(u).dist.toFixed(0)} m in 25 min, beat ${u.beat.join('-')}`).join('; ')}; crews ${names.join(', ')} → ${units.map((u) => u.crew.map((a) => a.name).join('/')).join(', ')}`);
  // at night more of them
  setCityTime(city, 23, d);
  city.opts.timeSpeed = 1;
  run(sim, 2000, 0.1);
  assert.equal(P.units.filter((u) => u.kind === 'patrol' && !u.retire).length, POLICE.patrols.night, policeReport(city));
});

test('the player shooting in the street is reported: a patrol car comes, the officers see him, run up and arrest him', () => {
  const { sim, city } = town({ hour: 15, player: [0, 0, 0] });
  const P = city.police;
  P.felons.forEach((r) => (r.nextCrime = Infinity));
  // he stands on an avenue's pavement among the passers-by and fires a shot
  const E = city.S.edges.find((e) => e.kind === 'avenue');
  const A = city.S.nodes[E.a];
  const p = [A.x + E.ux * E.len * 0.5 - E.uz * (E.halfW + 1.5), city.S.y, A.z + E.uz * E.len * 0.5 + E.ux * (E.halfW + 1.5)];
  sim.ai.player.p = p;
  run(sim, 20);
  sim.world.noises.push({ p: [p[0], p[1] + 1.5, p[2]], loud: 300, dB: 150, time: sim.world.time, kind: 'gunshot', source: null });
  run(sim, 5);
  const call = sim.world.events.find((e) => e.type === 'call' && e.service === 'police');
  assert.ok(call, 'the police called');
  assert.equal(call.crime, 'shooting');
  assert.equal(call.suspect, 'player', 'about you');
  const C = P.crimes.find((q) => q.suspect === 'player');
  assert.ok(C?.unit, 'a car sent: ' + policeReport(city));
  for (let k = 0; k < 6000 && !C.caught; k++) run(sim, 1);
  const arrest = sim.world.events.find((e) => e.type === 'arrest' && e.suspect === 'player');
  assert.ok(arrest, 'you are under arrest: ' + P.log.slice(-6).join('; '));
  assert.ok(P.log.some((l) => l.includes('a chase on foot')), 'they ran up to him');
  // the officers who came were people of the world near him (records: talked to, hit, drawn)
  assert.ok(C.unit.crew.some((a) => a.rec), 'an officer near him a person of the world');
  console.log(`  shots fired: ${P.log.filter((l) => /shots|unit \d+|arrests/.test(l)).slice(-5).join(' | ')}`);
});

test('a car thief stays seen: at the wheel of the stolen car while he drives it off (seated in it near you), out of it where he leaves it', { timeout: 300000 }, () => {
  const { sim, city } = town({ hour: 23, player: [150, 0, 150] });
  const P = city.police;
  P.felons.forEach((q) => (q.nextCrime = Infinity));
  const r = P.felons[0];
  const C = commitCrime(city, r, 'carTheft');
  assert.ok(C, 'a car to steal');
  const pl = sim.ai.player;
  // (he walks to it: quickly, you far off)
  pl.p = [-500, 0, -500];
  city.opts.timeSpeed = 10;
  for (let k = 0; k < 20000 && C.state === 'planned'; k++) stepCity(sim, 0.1);
  city.opts.timeSpeed = 1;
  // (you follow the car: near it the whole time)
  let seated = 0, wheel = 0, hidden = 0, steps = 0;
  for (let k = 0; k < 6000 && !(C.drivingCar && !C.car.thief && r.ctl !== 'driving'); k++) {
    const c = C.car;
    pl.p = [c.x + 6, 0, c.z + 6];
    run(sim, 1, 0.1);
    if (!c.thief) continue;
    steps++;
    const e = r.rec;
    if (c.phys && e && sim.world.enemies.includes(e)) {
      if (e.inCar === c.phys && e.anim === 'carDrive') seated++;
      if (c.phys.seats.find((s) => s.drive)?.who === e) wheel++;
    }
    if (!c.phys && r.inside) hidden++;
  }
  assert.equal(C.state, 'committed');
  assert.ok(steps > 50, `${steps} steps at the wheel`);
  assert.ok(seated > steps * 0.5, `seated in it near you (${seated}/${steps})`);
  assert.equal(wheel, seated, 'its driver');
  assert.ok(r.log.some((l) => l.includes('out of the stolen car')), r.log.slice(-5).join(' | '));
  assert.ok(!r.rec?.inCar, 'out of it');
});
