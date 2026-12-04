// PLAN3 EH: the smaller merges (one clock, one wind, one engine voice, one flung body, one worker
// pool, one set of panel helpers, one browser store, steps independent of the machine).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeOf, yearSeconds, clockHours, hourOfDay, DAY } from '../src/sim/clock.js';
import { sunTimes } from '../src/sim/sky.js';

test('clock: one timeOf for the hour, the day and the sun by latitude and date', () => {
  // a midsummer noon at 51.5° N: high in the south
  const noon = timeOf({ weather: { time: 12, day: 172, latitude: 51.5 } });
  assert.equal(noon.hour, 12);
  assert.equal(noon.day, 172);
  assert.ok(noon.known && noon.sunUp && noon.daylight === 1 && noon.twilight === 'day');
  assert.ok(noon.elevation > 60 && noon.elevation < 63 && noon.sunDir[2] > 0.4, 'about 62° up, to the south');
  // the same hour in midwinter is much lower; at 70° N it is the polar night
  assert.ok(timeOf({ weather: { time: 12, day: 355, latitude: 51.5 } }).elevation < 16);
  const polar = timeOf({ weather: { time: 12, day: 355, latitude: 70 } });
  assert.ok(!polar.sunUp && polar.daylight < 1, 'no sun at noon in the polar night');
  // ... and at midnight in a polar summer the sun is still up (the old fixed 7–19 h day said night)
  assert.ok(timeOf({ weather: { time: 0, day: 172, latitude: 70 } }).sunUp, 'the midnight sun');
  // sunUp agrees with the sky's sunrise and sunset
  const W = { day: 100, latitude: 51.5 };
  const { sunrise, sunset } = sunTimes(W);
  assert.ok(!timeOf({ ...W, time: sunrise - 0.1 }).sunUp && timeOf({ ...W, time: sunrise + 0.1 }).sunUp);
  assert.ok(timeOf({ ...W, time: sunset - 0.1 }).sunUp && !timeOf({ ...W, time: sunset + 0.1 }).sunUp);
  assert.equal(timeOf({ ...W, time: sunset + 0.5 }).twilight, 'civil twilight');
  // no clock: noon of a season, its sun a little east of south (not known)
  const none = timeOf({ weather: { season: 'summer' } });
  assert.ok(!none.known && none.hour === 12 && none.t === null && none.sunDir[1] > 0.7 && none.sunDir[0] > 0);
  // a simulation without a weather: the same, never the simulation's own fields
  assert.equal(timeOf({ world: {}, weather: null }).known, false);
});

test('clock: the year seconds, the running clock and its speed', () => {
  assert.equal(yearSeconds({ day: 2, time: 6 }), DAY + 6 * 3600);
  assert.equal(yearSeconds({ season: 'summer' }), null);
  assert.equal(clockHours({ clock: 'fixed', day: 3, time: 5 }), null);
  assert.equal(clockHours({ clock: 'running', day: 3, time: 5 }), 77);
  assert.equal(hourOfDay(-3600), 23);
  const run = timeOf({ weather: { clock: 'running', timeSpeed: 120, time: 8, day: 50 } });
  assert.ok(run.running && run.speed === 120);
  assert.equal(timeOf({ weather: { clock: 'fixed', timeSpeed: 120, time: 8 } }).speed, 1);
  // cached per moment: the same answer object until the clock moves
  const W = { time: 9, day: 80 };
  assert.equal(timeOf(W), timeOf(W));
  const a = timeOf(W);
  W.time = 10;
  assert.notEqual(timeOf(W), a);
  assert.equal(timeOf(W).hour, 10);
});

import { windAt, weatherWind, windHeading, windProfile, gustAt } from '../src/sim/wind.js';

test('wind: one windAt for the air, the weather by height over land and sea, and its gusts', () => {
  const W = { windSpeed: 5, windDir: 90 };
  const sim = { world: {}, weather: W };
  // the weather's 2 m wind, towards +z (90°)
  const v = weatherWind(W);
  assert.ok(Math.abs(v[0]) < 1e-9 && v[1] === 0 && Math.abs(v[2] - 5) < 1e-9);
  assert.deepEqual(windHeading({ windDir: 0 }), [1, 0]);
  const a2 = windAt(sim, 3, 2, 4);
  assert.ok(!a2.inside && Math.abs(a2.vz - 5) < 1e-9 && Math.abs(a2.speed - 5) < 1e-9, '×1 at 2 m');
  // over land: less near the ground, more aloft, at most ×1.3; over the sea the log profile
  assert.ok(windAt(sim, 0, 0.3, 0).speed < 4.5 && Math.abs(windAt(sim, 0, 200, 0).speed - 6.5) < 1e-9);
  const sea10 = windAt(sim, 0, 10, 0, {}, { sea: true }).speed;
  assert.ok(Math.abs(sea10 - 5 * windProfile(10, true)) < 1e-9 && sea10 > 5.5 && sea10 < 6.5);
  // `above`: the profile for a height over the ground (not the world's y)
  assert.ok(Math.abs(windAt(sim, 0, 102, 0, {}, { above: 2 }).speed - 5) < 1e-9);
  // the gusts: smooth, within ±15 % (±30 % when changeable), the same for everything at a place and time
  let lo = 9, hi = 0;
  for (let t = 0; t < 120; t += 0.25) {
    const g = gustAt(W, t, 10, 20);
    lo = Math.min(lo, g);
    hi = Math.max(hi, g);
  }
  assert.ok(lo >= 0.85 - 1e-9 && hi <= 1.15 + 1e-9 && hi - lo > 0.1, `gusts ${lo}..${hi}`);
  assert.ok(gustAt({ ...W, vary: 'changeable' }, 3, 0, 0) !== gustAt(W, 3, 0, 0));
  const g1 = windAt({ world: { time: 7 }, weather: W }, 1, 2, 1, {}, { gusts: true });
  assert.ok(Math.abs(g1.speed - 5 * gustAt(W, 7, 1, 1)) < 1e-9);
  // no wind: still air
  assert.equal(windAt({ weather: {} }, 0, 5, 0).speed, 0);
});
