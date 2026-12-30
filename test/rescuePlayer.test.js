import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cityLife, stepCity, setCityTime, weekday, posNow, alarm, ALARM } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { AMBULANCE, hurtResident } from '../src/world/life/ambulance.js';
import { carFace, vanBack, vanSpot } from '../src/sim/rescueGear.js';
import { stepCars } from '../src/sim/cars.js';
import { seedSim } from '../src/sim/rng.js';

/**
 * WP-CITYRESCUE (FEAT-471, round 405; the user's answers 845 and 862): you badly hurt in a fall are carried on the
 * stretcher to the ambulance and treated there (no hospital; world/life/ambulance.js hurtPlayer, the states setDown and
 * treatAt; the world's w.playerRescue and w.playerHealed for player/walk.js); a danger with nobody named hurt: the crew
 * take the one down nearest it (findR); the stretcher in and out by the van's back doors (sim/rescueGear.js carFace).
 */
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const hyp = Math.hypot;
const fakeSim = (player = null) => ({
  world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 },
  weather: { time: 15, day: 100, year: 2026, clock: 'fixed' },
  ai: player ? { player } : null,
});
function town(o = {}) {
  seedSim(1);
  const sim = fakeSim(o.player ?? null);
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: o.residents ?? 300, cars: 90, seed: 3, physics: false, speeders: false, riotDriver: 'code', alarmDriver: 'code' });
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, 15, d);
  for (const r of city.police?.felons ?? []) r.nextCrime = Infinity;
  city.opts.timeSpeed = 4;
  return { sim, city };
}
const step = (sim, dt = 0.1) => {
  stepCity(sim, dt);
  stepCars(sim, dt);
  sim.world.time += dt;
};
const evs = (sim, type) => sim.world.events.filter((e) => e.type === type);
const outdoors = (city) => city.residents.find((q) => !q.dead && !q.ctl && !q.inside && !q.inBus && !q.trip?.flee && q.trip?.legs?.[q.trip.li]?.kind !== 'drive' && q.age === 'adult');

/** You fall (a landing hard enough to be a danger) where you stand, your health h (undefined: not known). */
function fall(h) {
  const player = { p: [150, 0, 150], health: h, faceYaw: 0.4 };
  const { sim, city } = town({ player });
  step(sim);
  sim.world.events.push({ type: 'impact', kind: 'landing', pos: player.p.slice(), speed: ALARM.fall.speed + 2, time: 0, name: 'your fall' });
  step(sim);
  const I = city.incidents.find((q) => q.kind === 'fall');
  return { sim, city, I };
}

test('the rules: ambulance.player and findR in cityAlarm.json; the onlookers\' ring', () => {
  const P = AMBULANCE.player;
  for (const k of ['badly', 'wait', 'heal']) assert.ok(Number.isFinite(P[k]), k);
  assert.ok(Array.isArray(P.treat) && P.treat.length === 2);
  assert.ok(AMBULANCE.findR > 0);
  assert.match(src('world/life/life.js'), /hurtPlayer\(city/);
  assert.match(src('player/walk.js'), /w\.playerRescue/);
  assert.match(src('player/walk.js'), /health: this\.health/);
});

test('the van\'s back: the stretcher\'s spot and the head man\'s stop behind it, along the way it heads', () => {
  const car = { x: 3, z: 4, yaw: 0.8 };
  const fwd = [Math.cos(car.yaw), -Math.sin(car.yaw)];
  const along = (p) => (p[0] - car.x) * fwd[0] + (p[1] - car.z) * fwd[1];
  const side = (p) => (p[0] - car.x) * -fwd[1] + (p[1] - car.z) * fwd[0];
  assert.ok(along(vanBack(car)) < 0 && Math.abs(side(vanBack(car))) < 1e-9, 'behind it, on its axis');
  assert.ok(along(vanSpot(car)) < 0 && Math.abs(side(vanSpot(car))) < 1e-9);
  assert.ok(Math.abs(carFace(car) - car.yaw - Math.PI / 2) < 1e-12);
});

test('you badly hurt in a fall: you lie there; the crew carry you on the stretcher to the ambulance and treat you there; no hospital', { timeout: 900000 }, () => {
  const { sim, city, I } = fall(undefined);
  assert.ok(I && I.hurt === 'player', 'you the one hurt');
  assert.ok(city.playerHurt, 'down');
  assert.equal(evs(sim, 'playerHurt').length, 1);
  assert.equal(sim.world.playerRescue?.phase, 'down', 'player/walk.js holds you there');
  let J = null;
  const seen = [];
  let onSt = 0, carried = 0;
  for (let k = 0; k < 40000; k++) {
    step(sim);
    J ??= city.ambulances?.find((q) => q.I === I);
    if (J && seen.at(-1) !== J.state) seen.push(J.state);
    if (J?.state === 'carry') {
      carried++;
      const R = sim.world.playerRescue;
      if (R?.phase === 'stretcher' && hyp(R.p[0] - J.st.p[0], R.p[2] - J.st.p[1]) < 1e-6 && Math.abs(R.h - J.st.h) < 1e-9) onSt++;
    }
    if (J?.state === 'done') break;
  }
  assert.ok(J, 'an ambulance');
  for (const s of ['fetch', 'treat', 'transfer', 'lift', 'carry', 'setDown', 'treatAt', 'back']) assert.ok(seen.includes(s), `${s}: ${seen.join(' → ')}`);
  assert.ok(!seen.includes('load'), 'not loaded with you');
  assert.ok(carried > 0 && onSt === carried, `you on the stretcher, carried (${onSt} of ${carried})`);
  assert.equal(evs(sim, 'playerTreated').length, 1);
  assert.ok(!evs(sim, 'hospital').length, 'no hospital');
  assert.equal(city.playerHurt, null);
  assert.equal(sim.world.playerRescue, null, 'up again');
  assert.equal(sim.world.playerHealed?.health, AMBULANCE.player.heal, 'patched up');
});

test('you not badly hurt: they treat you on the spot as before; nobody comes: you get up after player.wait s', { timeout: 900000 }, () => {
  const a = fall(AMBULANCE.player.badly + 20);
  assert.ok(a.I && a.I.hurt == null && !a.city.playerHurt, 'not held down');
  const wait = AMBULANCE.player.wait;
  AMBULANCE.player.wait = 30;
  try {
    const player = { p: [150, 0, 150] };
    const { sim, city } = town({ player });
    city.opts.dispatch = false;
    step(sim);
    sim.world.events.push({ type: 'impact', kind: 'landing', pos: player.p.slice(), speed: ALARM.fall.speed + 2, time: 0, name: 'your fall' });
    step(sim);
    assert.ok(city.playerHurt);
    for (let k = 0; k < 2000 && city.playerHurt; k++) step(sim);
    assert.equal(city.playerHurt, null, 'up again');
    assert.equal(sim.world.playerRescue, null);
    assert.ok(!evs(sim, 'playerTreated').length && !sim.world.playerHealed, 'untreated');
  } finally {
    AMBULANCE.player.wait = wait;
  }
});

test('nobody named hurt at the danger: the crew take the one down nearest it, in by the van\'s back doors', { timeout: 900000 }, () => {
  const { sim, city } = town();
  for (let k = 0; k < 200; k++) step(sim);
  const r = outdoors(city);
  assert.ok(r, 'someone out of doors');
  const p = posNow(city, r).slice();
  // (the danger first: he, or someone near, calls; then he is down, not named at it)
  const I = alarm(city, 'fall', [p[0] + 3, p[1], p[2]], { why: 'a fall' });
  hurtResident(city, r, { why: 'the fall' });
  assert.ok(I.hurt == null, 'nobody named');
  let J = null, loadEnd = null;
  for (let k = 0; k < 30000; k++) {
    step(sim);
    J ??= city.ambulances?.find((q) => q.I === I);
    if (J?.state === 'toHospital' && !loadEnd) loadEnd = { yaw: J.st.yaw, car: { x: J.car.x, z: J.car.z, yaw: J.car.yaw } };
    if (r.ctl === 'hospital' || J?.state === 'done') break;
  }
  assert.ok(J && J.patient === r, 'he is the one taken');
  assert.ok(loadEnd, 'loaded');
  const d = Math.atan2(Math.sin(loadEnd.yaw - carFace(loadEnd.car)), Math.cos(loadEnd.yaw - carFace(loadEnd.car)));
  assert.ok(Math.abs(d) < 1e-6, 'the stretcher along the van, its head end to its front');
});
