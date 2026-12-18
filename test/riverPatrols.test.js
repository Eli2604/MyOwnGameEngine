import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePath, formatPath, drawnPatrol, holdAt, nextClock } from '../src/ai/patrol.js';
import { SCENARIOS, resolveScenario, openScenario } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { deriveWeather } from '../src/sim/weather.js';
import { GREAT_FOREST, riverZ, dragonIsleHeight } from '../src/models/fantasyIsland.js';
import { RIVER_CAMP, RIVER_PATROLS } from './fantasyFrame.mjs';
import { readPath, writePath } from '../src/editor/patrolPanel.js';

/**
 * The great forest's river patrols (the Fantasy world's file): the camp on the north bank, Alpha with its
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
  const boat = of('rowBoat')[0];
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

/** The great forest at dawn (?scenario=riverPatrol), headless; objects filtered (the bare place for the cost). */
function build(keep = () => true) {
  const sc = openScenario('riverPatrol');
  sc.zones.greatForest.objects = sc.zones.greatForest.objects.filter(keep);
  return createSimulation({ ...sc, zone: 'greatForest', noFire: true });
}
const TIME_SPEED = 60; // clock s a simulated s (the scene's)
/** One step of the motion (the people, the dog, the boat: Simulation.motionStep), the clock run on. */
function motion(sim, dt, D) {
  sim.motionStep(dt, D);
  sim.world.time += dt;
  const W = sim.weather;
  W.time += (dt * TIME_SPEED) / 3600;
  if (W.time >= 24) {
    W.time -= 24;
    W.day += 1;
  }
}

test('a day: both squads out at 08:00 along their own bank, the dog with Alpha, the halt with sentries, back by evening; the boat up and down the river', { timeout: 900000 }, () => {
  const sim = build();
  const w = sim.world;
  const W = sim.weather;
  assert.equal(W.clock, 'running');
  W.time = 7.95;
  const D = deriveWeather(W);
  const team = (u) => w.enemies.filter((e) => e.unit === u);
  const A = team('Alpha'), B = team('Bravo');
  assert.equal(A.length, 4);
  assert.equal(B.length, 4);
  const dog = w.dogs[0];
  assert.equal(dog.unit, 'Alpha', 'the dog is Alpha’s');
  assert.ok(!w.dogs.some((d) => d.unit === 'Bravo'), 'Bravo has none');
  const boat = w.floats.find((f) => f.patrol);
  assert.ok(boat, 'the boat on patrol');
  const start = { Alpha: world(A[0].p), Bravo: world(B[0].p) };
  const turnA = RIVER_PATROLS.alpha.pts.at(-1), turnB = RIVER_PATROLS.bravo.pts.at(-1);
  const near = (p, q, r) => Math.hypot(p[0] - q[0], p[1] - q[1]) < r;
  const onBridge = ([x, z]) => Math.abs(x - RIVER_CAMP.bridge.x) < 1.6 && z > RIVER_CAMP.bridge.z0 - 1.5 && z < RIVER_CAMP.bridge.z1 + 1.5;
  const inCamp = ([x, z]) => z < 141.5 && x > 150; // (the camp on the north bank, its yard and its bank)
  const rec = { allOut: {}, leftBefore8: false, left: {}, turned: {}, halt: {}, back: {}, wrongBank: [], dogFar: 0, dogN: 0, boatDry: 0, boatMinX: Infinity, boatBack: false, boatN: 0 };
  const dt = 0.25;
  let jumped = false;
  for (let k = 0; k < 4 * 700; k++) {
    motion(sim, dt, D);
    const clock = W.time;
    for (const [u, men, turn] of [['Alpha', A, turnA], ['Bravo', B, turnB]]) {
      const ps = men.map((m) => world(m.p));
      const far = ps.some((p) => !near(p, start[u], 12));
      if (far && clock < 8 + (u === 'Bravo' ? 0.25 : 0) - 0.01) rec.leftBefore8 = true;
      if (far) rec.left[u] ??= clock;
      if (ps.some((p) => near(p, turn, 4))) rec.turned[u] ??= clock;
      ps.forEach((p, i) => near(p, turn, 9) && ((rec.allOut[u] ??= new Set()).add(i)));
      // the halt: the leader holding at the turn, the others round him (2.5 .. 5.5 m)
      const lead = sim.ai.teamOf(men[0]).find((g) => !g.dead);
      if (lead.holdLeg != null && near(world(lead.p), turn, 3)) {
        const ring = men.filter((m) => m !== lead && !m.moving && Math.hypot(m.p[0] - lead.p[0], m.p[2] - lead.p[2]) > 2.5 && Math.hypot(m.p[0] - lead.p[0], m.p[2] - lead.p[2]) < 5.5);
        rec.halt[u] = Math.max(rec.halt[u] ?? 0, ring.length);
      }
      if (rec.turned[u] && clock > 15.5 && ps.every((p) => near(p, start[u], 8))) rec.back[u] ??= clock;
      for (const p of ps) {
        const rz = riverZ(p[0]);
        const ok = u === 'Alpha' ? p[1] < rz - 2 : inCamp(p) || onBridge(p) || p[1] > rz + 2;
        if (!ok && rec.wrongBank.length < 5) rec.wrongBank.push(`${u} at ${p.map((v) => v.toFixed(1))} (${clock.toFixed(2)})`);
      }
    }
    // the dog: with Alpha's handler, on the north bank
    if (dog.handler) {
      rec.dogN++;
      if (Math.hypot(dog.p[0] - dog.handler.p[0], dog.p[2] - dog.handler.p[2]) > 17) rec.dogFar++;
      assert.ok(world(dog.p)[1] < riverZ(world(dog.p)[0]) - 1, 'the dog on the north bank');
    }
    // the boat: on the water all the way, up to its turn and back to its berth
    const b = boat.body;
    if (b) {
      const [x, z] = [b.X + O[0], b.Z + O[2]];
      rec.boatN++;
      if (dragonIsleHeight(x, z) > 0) rec.boatDry++;
      rec.boatMinX = Math.min(rec.boatMinX, x);
      if (rec.boatMinX < 112 && near([x, z], RIVER_PATROLS.boat.berth, 3)) rec.boatBack = true;
    }
    // (shortened: both at their turn, the clock on to the end of the halt)
    if (!jumped && rec.turned.Alpha && rec.turned.Bravo && clock < 15.3 && ((rec.halt.Alpha >= 3 && rec.halt.Bravo >= 3) || clock > Math.max(rec.turned.Alpha, rec.turned.Bravo) + 1.5)) {
      W.time = 15.3;
      jumped = true;
    }
    if (rec.back.Alpha && rec.back.Bravo && rec.boatBack) break;
  }
  const hh = (c) => (c == null ? '-' : `${Math.floor(c)}:${String(Math.round((c % 1) * 60)).padStart(2, '0')}`);
  console.log(`  left: Alpha ${hh(rec.left.Alpha)}, Bravo ${hh(rec.left.Bravo)}; at the turn ${hh(rec.turned.Alpha)}, ${hh(rec.turned.Bravo)}; sentries ${rec.halt.Alpha}, ${rec.halt.Bravo}; out there ${rec.allOut.Alpha?.size}, ${rec.allOut.Bravo?.size}; back ${hh(rec.back.Alpha)}, ${hh(rec.back.Bravo)}; the boat west to x ${rec.boatMinX.toFixed(1)}, back at its berth ${rec.boatBack}; dog far ${rec.dogFar}/${rec.dogN}`);
  assert.ok(!rec.leftBefore8, 'nobody leaves the camp before their time');
  assert.ok(rec.left.Alpha >= 8 && rec.left.Bravo >= 8.25, 'Alpha out at 08:00, Bravo at 08:15');
  assert.deepEqual(rec.wrongBank, [], 'each squad on its own bank');
  assert.ok(rec.turned.Alpha && rec.turned.Bravo, 'both reach their turn');
  assert.ok(rec.allOut.Alpha?.size === 4 && rec.allOut.Bravo?.size === 4, 'every man of them out there: no straggler left behind');
  assert.ok(rec.halt.Alpha >= 2 && rec.halt.Bravo >= 2, 'a halt with sentries round the leader');
  assert.ok(rec.back.Alpha && rec.back.Bravo && rec.back.Alpha < 19 && rec.back.Bravo < 19, 'both back at the camp by the evening');
  assert.ok(rec.dogFar / Math.max(1, rec.dogN) < 0.05, 'the dog ranges with its squad');
  assert.ok(rec.boatMinX < 112, 'the boat up the river to its turn');
  assert.ok(rec.boatBack, 'and back down to its berth');
  assert.equal(rec.boatDry, 0, 'the boat on the water all the way');
});

test('the per-step cost of the great forest, without the patrols and with them', { timeout: 900000 }, () => {
  const PATROL = new Set(['riverCamp', 'squad', 'dog', 'rowBoat']);
  const fire = ({ type, x, z }) => type === 'woodPile' && Math.hypot(x + O[0] - RIVER_CAMP.fire[0], z + O[2] - RIVER_CAMP.fire[1]) < 1;
  const rows = [];
  for (const [label, keep] of [['without the patrols', (o) => !PATROL.has(o.type) && !fire(o)], ['with them', () => true]]) {
    const sim = build(keep);
    const W = sim.weather;
    W.time = 8.1; // (out on the trip: the men walking, the boat under way)
    const D = deriveWeather(W);
    for (let k = 0; k < 40; k++) motion(sim, 0.25, D);
    let t0 = performance.now();
    for (let k = 0; k < 80; k++) motion(sim, 0.25, D);
    const mo = (performance.now() - t0) / 80;
    t0 = performance.now();
    for (let k = 0; k < 10; k++) sim.step(0.2);
    const full = (performance.now() - t0) / 10;
    rows.push({ label, motion: mo, full, enemies: sim.world.enemies.length });
  }
  console.log('  | the great forest | motion step (ms) | full step, dt 0.2 s (ms) | people |');
  console.log('  |---|---|---|---|');
  for (const r of rows) console.log(`  | ${r.label} | ${r.motion.toFixed(1)} | ${r.full.toFixed(1)} | ${r.enemies} |`);
  assert.ok(rows[1].motion < 400, 'the patrols cost a step what a few squads do');
});
