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
