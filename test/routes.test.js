import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPath, writePath, PATROL_TYPES } from '../src/editor/patrolPanel.js';
import { routeFilm } from '../src/cinema/routeFilm.js';
import { pickCutAway, cutAwayNames } from '../src/cinema/aim.js';
import { createSimulation } from '../src/sim/createSimulation.js';

test('what is drawn: a vehicle’s route (its lap, a driver put at the wheel), a dragon’s round, a squad’s patrol', () => {
  for (const t of ['squad', 'dragon', 'suv', 'tank', 'car', 'rocketTruck']) assert.ok(PATROL_TYPES[t], t);
  const car = { type: 'tank', params: {} };
  writePath(car, [{ p: [0, 0], speed: 36 }, { p: [20, 5], speed: 54, drift: true }]);
  assert.deepEqual(car.params.lap, [[0, 0, 10], [20, 5, 15, 'drift']]);
  assert.equal(car.params.crewMen, 1, 'someone to drive it');
  assert.deepEqual(readPath(car).map((w) => [w.p, w.speed, w.drift]), [[[0, 0], 36, false], [[20, 5], 54, true]]);
  const dragon = { type: 'dragon', params: {} };
  writePath(dragon, [{ p: [10, 12], act: 'fly' }, { p: [30, 4] }, { p: [5, 5], act: 'rest' }]);
  assert.equal(dragon.params.route, '10,12 fly; 30,4; 5,5 rest');
  assert.deepEqual(readPath(dragon).map((w) => w.act), ['fly', '', 'rest']);
  const squad = { type: 'squad', params: {} };
  writePath(squad, [{ p: [1, 2], pause: 4, look: true }]);
  assert.equal(readPath(squad)[0].pause, 4);
});

test('a route filmed: a tracking camera following the vehicle, cut-aways by the route, a sequence of two laps', () => {
  const pts = [[0, 0, 10], [40, 0, 12], [60, 20, 8, 'drift'], [40, 40, 10], [0, 40, 10], [-10, 20, 8]].map(([x, z, speed, f]) => ({ x, z, speed, drift: f === 'drift' }));
  const F = routeFilm(pts, 'car:luxury suv:1', 'SUV');
  const [track, ...cuts] = F.cameras;
  assert.equal(track.follow, 'car:luxury suv:1');
  assert.equal(track.params.move, 'follow');
  assert.deepEqual(cutAwayNames(track.params), cuts.map((c) => c.params.name));
  assert.ok(cuts.length >= 2 && cuts.every((c) => c.lookAt === 'car:luxury suv:1' && c.params.look === 'subject'));
  // the drift's corner has its cut-away, outside the bend
  const drift = cuts.find((c) => Math.hypot(c.x - 60, c.z - 20) < 10);
  assert.ok(drift && Math.hypot(drift.x - 20, drift.z - 20) > 40, 'outside the bend');
  const L = 2 * (40 + Math.hypot(20, 20) * 2 + 40 + Math.hypot(10, 20) * 2) / 10;
  assert.ok(F.lapTime > 15 && F.lapTime < 40, `a lap (${F.lapTime.toFixed(1)} s)`);
  assert.ok(F.sequence.clips[0].dur >= 2 * F.lapTime && F.sequence.clock === 'sim');
  void L;
});

test('the cut-aways: the picture goes to one as the subject passes it, stays a little longer, comes back', () => {
  const at = { A: [10, 0, 0], B: [50, 0, 0] };
  assert.equal(pickCutAway(['A', 'B'], at, [-20, 0, 0], 12), null, 'far: the tracking shot');
  assert.equal(pickCutAway(['A', 'B'], at, [3, 0, 0], 12), 'A');
  assert.equal(pickCutAway(['A', 'B'], at, [24, 0, 0], 12, 'A'), 'A', 'a third further once on it');
  assert.equal(pickCutAway(['A', 'B'], at, [28, 0, 0], 12, 'A'), null, 'past it: back');
  assert.equal(pickCutAway(['A', 'B'], at, [45, 0, 0], 12, null), 'B');
});

test('a dragon roams over its drawn area', () => {
  const sim = createSimulation({ world: { size: [80, 30, 80], h: 1, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'dragon', params: { roamArea: '50,50; 70,50; 70,70; 50,70' }, x: 20, z: 20 }] });
  const d = sim.world.dragons[0];
  assert.equal(d.roamPoly.length, 4);
  assert.deepEqual(d.roamC, [60, 0, 60]);
  assert.ok(d.roamR > 10 && d.roamR < 15);
});

test('a tank with a crew drives round its drawn route, waypoint by waypoint (the SUV: test/suv.test.js)', () => {
  const sim = createSimulation({ world: { size: [90, 10, 70], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'tank', params: { side: 'blue', crewMen: 1, lap: [[25, 0, 8], [35, 25, 7], [0, 25, 8]] }, x: 15, z: 15, y: 'auto' }] });
  sim.step(sim.dt);
  const c = sim.world.cars[0];
  assert.ok(c.lap, 'its lap');
  while (sim.world.time < 60 && c.lap.i < 3) sim.step(sim.dt);
  assert.ok(c.lap.i >= 3, `on to its third waypoint (${c.lap.i})`);
});
