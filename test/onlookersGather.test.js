import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, stepCity, setCityTime, weekday, posNow, alarm, ALARM } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { stepCars } from '../src/sim/cars.js';
import { seedSim } from '../src/sim/rng.js';

/**
 * WP-CITYRESCUE (FEAT-471, round 405; the user's answer 845): onlookers gather round an accident at a distance, a loose
 * ring facing it, and drift off one by one, instead of freezing where they stood (world/life/life.js onlooker, ringSpot;
 * cityAlarm.json onlookers.ring).
 */
const hyp = Math.hypot;
const fakeSim = () => ({ world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 15, day: 100, year: 2026, clock: 'fixed' }, ai: null });
function town() {
  seedSim(1);
  const sim = fakeSim();
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 400, cars: 60, seed: 3, physics: false, speeders: false, riotDriver: 'code', alarmDriver: 'code', dispatch: false });
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, 18, d);
  city.opts.timeSpeed = 4;
  for (const r of city.police?.felons ?? []) r.nextCrime = Infinity;
  return { sim, city };
}
const step = (sim, dt = 0.1) => {
  stepCity(sim, dt);
  stepCars(sim, dt);
  sim.world.time += dt;
};
const watching = (city, I) => city.residents.filter((r) => r.watching === I.id && (r.trip?.to?.kind === 'watching' || r.cur?.kind === 'watching'));
const spotOf = (r) => (r.trip?.to ?? r.cur).place;

function gather(kind) {
  const { sim, city } = town();
  for (let k = 0; k < 300; k++) step(sim);
  const afoot = (r) => !r.dead && !r.ctl && !r.inside && !r.inBus && !r.trip?.flee && r.trip?.legs?.[r.trip.li]?.kind !== 'drive';
  // (where most are out on foot: the evening's walk home)
  const out = city.residents.filter(afoot);
  const near = (r) => out.filter((q) => hyp(posNow(city, q)[0] - posNow(city, r)[0], posNow(city, q)[2] - posNow(city, r)[2]) < 80).length;
  const r0 = out.reduce((b, r) => (!b || near(r) > near(b) ? r : b), null);
  const I = alarm(city, kind, posNow(city, r0).slice(), { why: kind });
  return { sim, city, I };
}

test('someone hurt: the onlookers walk to a loose ring round him (ring.near), facing him, apart', { timeout: 600000 }, () => {
  const { sim, city, I } = gather('hurt');
  const G = ALARM.onlookers.ring;
  const W = watching(city, I);
  assert.ok(W.length >= 2, `onlookers (${W.length})`);
  for (const r of W) {
    const q = spotOf(r);
    const d = hyp(q.p[0] - I.p[0], q.p[2] - I.p[2]);
    assert.ok(d >= G.near[0] - 1e-6 && d <= G.near[0] + G.near[1] + 1e-6, `on the ring: ${d.toFixed(2)} m`);
    const want = Math.atan2(I.p[0] - q.p[0], I.p[2] - q.p[2]);
    assert.ok(Math.abs(Math.atan2(Math.sin(q.yaw - want), Math.cos(q.yaw - want))) < 1e-9, 'facing him');
  }
  // (apart: each spot gap m from the others', but where the ring's tries ran out)
  let close = 0, pairs = 0;
  for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) {
    pairs++;
    const a = spotOf(W[i]).p, b = spotOf(W[j]).p;
    if (hyp(a[0] - b[0], a[2] - b[2]) < G.gap - 1e-6) close++;
  }
  assert.ok(close <= pairs * 0.1, `apart (${close} of ${pairs} pairs close)`);
  // they walk there (not frozen where they stood) and stand there facing him
  for (let k = 0; k < 600; k++) step(sim);
  const there = W.filter((r) => r.cur?.kind === 'watching');
  assert.ok(there.length >= 1, 'some there');
  for (const r of there) {
    const p = posNow(city, r);
    assert.ok(hyp(p[0] - r.cur.place.p[0], p[2] - r.cur.place.p[2]) < 1.5, 'at his spot');
  }
});

test('a fire: the ring outside its reach (pad m past it); they drift off one by one as their watch ends', { timeout: 600000 }, () => {
  const { sim, city, I } = gather('fire');
  const G = ALARM.onlookers.ring, O = ALARM.onlookers;
  const W = watching(city, I);
  assert.ok(W.length >= 1, 'onlookers');
  for (const r of W) {
    const q = spotOf(r);
    const d = hyp(q.p[0] - I.p[0], q.p[2] - I.p[2]);
    assert.ok(d >= I.r + G.pad - 1e-6, `out of its reach: ${d.toFixed(1)} m (${I.r} + ${G.pad})`);
  }
  const ends = W.map((r) => (r.trip?.to ?? r.cur).to);
  assert.ok(new Set(ends.map((e) => e.toFixed(3))).size === ends.length || ends.length < 2, 'each his own time');
  // (after the longest watch: none left watching it)
  const until = city.t + O.watch[0] + O.watch[1] + 60;
  city.opts.timeSpeed = 8;
  for (let k = 0; k < 200000 && city.t < until; k++) step(sim);
  assert.equal(watching(city, I).filter((r) => r.cur?.kind === 'watching').length, 0, 'gone');
});
