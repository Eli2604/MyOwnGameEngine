import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePath, formatPath, drawnPatrol, holdAt, nextClock } from '../src/ai/patrol.js';
import { SCENARIOS, resolveScenario, openScenario } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { deriveWeather } from '../src/sim/weather.js';
import { GREAT_FOREST, riverZ, dragonIsleHeight } from '../src/models/fantasyIsland.js';
import { RIVER_CAMP, RIVER_PATROLS } from '../src/fantasyWorld.js';
import { readPath, writePath } from '../src/editor/patrolPanel.js';

/**
 * The great forest's river patrols (src/fantasyWorld.js): the camp on the north bank, Alpha with its
 * dog on the left (north) bank, Bravo on the right (south) bank over the footbridge, the boat up and
 * down the river (sim/boatPatrol.js). Headless, the motion only (the air and the fire not stepped:
 * Simulation.motionStep), the sky's clock driven fast (TIME_SPEED clock seconds a simulated second).
 */
const O = GREAT_FOREST.origin;
const world = (p) => [p[0] + O[0], p[2] + O[2]];

test('a stop till a time of day and a halt: parsed, written back, held by the clock', () => {
  const W = parsePath('0,0 till8 halt 30s; 10,0 patrol; 20,5 till13:30 look');
  assert.equal(W[0].until, 8);
  assert.ok(W[0].halt && W[0].pause === 30);
  assert.equal(W[2].until, 13.5);
  assert.equal(formatPath(W), '0,0 30s till8 halt; 10,0 patrol; 20,5 till13:30 look');
  const a = drawnPatrol({ patrolPath: formatPath(W), patrolOrder: 'back and forth' });
  assert.equal(a.stops[0].until, 8);
  assert.ok(a.stops[0].halt);
  // at camp at 07:30: held till 08:00; at 17:00: till 08:00 the next day (15 h); at the turn at
  // 14:40 with a halt till 13:00: late, it does not wait a day (only its pause)
  assert.equal(nextClock(7.5, 8), 8);
  assert.equal(nextClock(17, 8), 32);
  assert.equal(nextClock(14 + 2 / 3, 13), null);
  const e = { leg: 0, yaw: 0 };
  assert.ok(holdAt(e, a, 0, 7.5));
  assert.ok(holdAt(e, a, 100, 7.99));
  assert.ok(!holdAt(e, a, 200, 8.01), 'on its way at 08:00');
  // the clock standing still: the stop is its pause (30 s)
  const f = { leg: 0, yaw: 0 };
  assert.ok(holdAt(f, a, 0, null) && holdAt(f, a, 29, null) && !holdAt(f, a, 31, null));
});

test('the place: the camp, Alpha and its dog on the north bank, Bravo on the south, the boat with its route; the scene', () => {
  const z = SCENARIOS.fantasy.zones.greatForest;
  const of = (t) => z.objects.filter((o) => o.type === t);
  assert.equal(of('riverCamp').length, 1);
  const sq = of('squad');
  assert.deepEqual(sq.map((o) => o.params.unit).sort(), ['Alpha', 'Bravo']);
  for (const o of sq) assert.equal(o.params.size, 4);
  const dog = of('dog');
  assert.equal(dog.length, 1);
  assert.equal(dog[0].params.unit, 'Alpha', 'the dog with Alpha');
  assert.equal(dog[0].params.start, 'range');
  // their drawn paths (the patrol panel reads them): Alpha's all north of the river, Bravo's past the bridge all south
  for (const o of sq) {
    const W = readPath(o);
    assert.ok(W.length >= 8, `${o.params.unit}: its path drawn`);
    const pts = W.map((w) => [w.p[0] + o.x + O[0], w.p[1] + o.z + O[2]]);
    const bank = o.params.unit === 'Alpha' ? pts : pts.slice(3);
    for (const [x, zz] of bank) assert.ok(o.params.unit === 'Alpha' ? zz < riverZ(x) - 5 : zz > riverZ(x) + 5, `${o.params.unit} at ${x.toFixed(0)},${zz.toFixed(0)}: on its bank`);
    for (const [x, zz] of bank) assert.ok(dragonIsleHeight(x, zz) > 0.3, `${o.params.unit} at ${x.toFixed(0)},${zz.toFixed(0)}: dry land`);
    // (written back unchanged: the editor's round trip)
    const ob = structuredClone(o);
    writePath(ob, W);
    assert.equal(ob.params.patrolPath, o.params.patrolPath);
  }
  const boat = of('motorBoat')[0];
  assert.ok(boat && boat.params.crewMen === 1 && boat.params.lap.length >= 8);
  assert.ok(readPath(boat).length === boat.params.lap.length, 'its route in the patrol panel');
  // ?scenario=riverPatrol: the great forest at dawn, the clock running
  assert.deepEqual(resolveScenario('riverPatrol').zone, 'greatForest');
  const sc = openScenario('riverPatrol');
  assert.equal(sc.startZone, 'greatForest');
  const zw = sc.zones.greatForest;
  assert.equal(zw.weather.clock, 'running');
  assert.ok(zw.weather.time < 8);
  assert.ok(zw.walkStart && zw.view.camera);
});
