import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, stepCity, setCityTime, weekday } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { launchUnit, playerCarNow, POLICE } from '../src/world/life/police.js';
import { lanePointNear } from '../src/world/transport/routes/traffic.js';
import { PLAYER_STOP } from '../src/ai/commanders/pursuit.js';
import { policeFlow, setCityFlow } from '../src/ai/groupFlowPresets.js';
import POLICE_RULES from '../src/files/rules/police.json' with { type: 'json' };

/**
 * WP-CITYRESCUE (FEAT-471, round 405; the user's answer 845: the city treats the player as anyone): a patrol on its beat
 * that sees your car over speeder.over × the limit lights you up (the police graph's 'speeder' link, as for any speeder;
 * world/life/police.js stepPlayerSpeeding, ai/commanders/pursuit.js startPlayerPursuit). Pulled over: the ticket at your
 * window and the fine; not pulled over in time: you flee, the chase, and the larger fine once you are stopped.
 */
const fakeSim = () => ({ world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 }, weather: { time: 11, day: 100, year: 2026, clock: 'fixed' }, ai: null });
function town(o = {}) {
  const sim = fakeSim();
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 0, cars: 0, seed: 3, speeders: false, patrols: false, ...o });
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, 11, d);
  return { sim, city };
}
const evs = (sim, type) => sim.world.events.filter((e) => e.type === type);

/** A patrol out on its beat and your car just ahead of it on its road, at `vf` × the road's limit. */
function setUp(o = {}) {
  const { sim, city } = town(o);
  const u = launchUnit(city);
  for (let k = 0; k < 30; k++) stepCity(sim, 0.1);
  const c = u.car;
  const fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw);
  const q = lanePointNear(city.S, c.x + fx * 20, c.z + fz * 20);
  const E = city.S.edges[q.e];
  const me = { player: true, owner: 'player', x: q.x, y: city.S.y, z: q.z, yaw: c.yaw, u: E.speed * (o.vf ?? 1.6), vx: 0, vz: 0, length: 4.4, width: 1.8 };
  sim.world.cars.push(me);
  return { sim, city, u, me, E };
}
/** Steps of the city; your car on along its way at me.u (the city's clock), until(…) true. */
function drive(sim, city, me, n, until = () => false) {
  for (let k = 0; k < n; k++) {
    const t0 = city.t;
    stepCity(sim, 0.1);
    sim.world.time += 0.1;
    const d = (city.t - t0) * me.u;
    me.x += Math.cos(me.yaw) * d;
    me.z -= Math.sin(me.yaw) * d;
    if (until()) return true;
  }
  return false;
}

test('your car in the city\'s frame: where it is, its way, its speed; none when you are not driving', () => {
  const { sim, city } = town();
  assert.equal(playerCarNow(city, sim), null, 'not driving');
  sim.world.cars.push({ player: true, x: 10, z: 20, yaw: 0.3, u: -7 });
  const me = playerCarNow(city, sim);
  assert.ok(me && me.x === 10 && me.z === 20 && me.v === 7);
  assert.ok(Math.abs(me.fwd[0] - Math.cos(0.3)) < 1e-12 && Math.abs(me.fwd[1] + Math.sin(0.3)) < 1e-12, 'a car heads (cos yaw, −sin yaw)');
});

test('the numbers in police.json speeder.player; the police graph: you too, and its link from the scene back to the chase', () => {
  const V = POLICE_RULES.speeder.player;
  for (const k of ['offRoad', 'stopV', 'stopHold', 'stopNear', 'pullOverIn', 'behind', 'driveOff', 'walkOff', 'blockLead', 'fine', 'fineFled', 'again']) assert.ok(Number.isFinite(V[k]), k);
  assert.ok(V.fineFled > V.fine, 'fleeing costs more');
  assert.deepEqual(PLAYER_STOP, V);
  const F = policeFlow();
  const e = F.edges.find((q) => q.id === 'drivesOff');
  assert.ok(e && e.from === 'onScene' && e.to === 'pursuit' && e.when.event === 'pursuit');
  assert.ok(F.edges.some((q) => q.id === 'speeder' && q.from === 'crime' && q.to === 'pursuit'));
});

test('you speeding past a patrol: lit up; you pull over: the ticket at your window, the fine', { timeout: 600000 }, () => {
  const { sim, city, u, me } = setUp();
  assert.ok(drive(sim, city, me, 200, () => evs(sim, 'speeder').some((e) => e.car === 'player')), 'seen speeding');
  const C = city.police.playerStop;
  assert.ok(C && C.kind === 'speeding' && C.suspect === 'player');
  assert.ok(u.car.siren && C.pursuit?.player, 'lights and siren behind you');
  // you pull over
  me.u = 0;
  assert.ok(drive(sim, city, me, 3000, () => C.pursuit.state !== 'chase'), `stopped: ${C.pursuit.state}`);
  assert.equal(C.pursuit.how, 'pulledOver');
  assert.ok(u.crew.every((a) => a.task === 'ticket'), 'the ticket');
  assert.ok(drive(sim, city, me, 20000, () => evs(sim, 'fine').length > 0), 'fined');
  const f = evs(sim, 'fine')[0];
  assert.equal(f.amount, PLAYER_STOP.fine);
  assert.equal(f.fled, false);
  assert.equal(sim.world.playerFines, PLAYER_STOP.fine);
  // (the writer by your window: its left side, beside your door)
  assert.ok(C.closed, 'the ticket written');
  assert.ok(drive(sim, city, me, 6000, () => u.state === 'patrol'), 'back on patrol');
  // not stopped again at once
  me.u = city.S.edges[lanePointNear(city.S, me.x, me.z).e].speed * 1.6;
  drive(sim, city, me, 50);
  assert.equal(evs(sim, 'speeder').filter((e) => e.car === 'player').length, 1, `not again within ${PLAYER_STOP.again} s`);
});

test('you do not pull over: you flee; stopped later (boxed in), the larger fine', { timeout: 600000 }, () => {
  const { sim, city, u, me } = setUp();
  assert.ok(drive(sim, city, me, 200, () => !!city.police.playerStop), 'seen speeding');
  const C = city.police.playerStop;
  // (on, slowly, never stopping: not pulled over)
  me.u = PLAYER_STOP.stopV * 2;
  assert.ok(drive(sim, city, me, 6000, () => C.pursuit.fled), 'you flee');
  assert.ok(evs(sim, 'playerFlees').length === 1);
  assert.ok(city.t - C.pursuit.t0 >= PLAYER_STOP.pullOverIn - 1);
  me.u = 0;
  assert.ok(drive(sim, city, me, 6000, () => C.pursuit.state !== 'chase'), `stopped: ${C.pursuit.state}`);
  assert.ok(['boxed', 'roadblock'].includes(C.pursuit.how), C.pursuit.how);
  assert.ok(drive(sim, city, me, 20000, () => evs(sim, 'fine').length > 0), 'fined');
  assert.equal(evs(sim, 'fine')[0].amount, PLAYER_STOP.fineFled);
  assert.ok(u.crew.length >= 1);
});

test('you drive off while they write the ticket: after you again (the graph\'s link from the scene to the chase)', { timeout: 600000 }, () => {
  const { sim, city, u, me } = setUp({ policeDriver: 'graph' });
  assert.ok(drive(sim, city, me, 200, () => !!city.police.playerStop));
  const C = city.police.playerStop;
  me.u = 0;
  assert.ok(drive(sim, city, me, 3000, () => C.pursuit.state !== 'chase'));
  assert.ok(drive(sim, city, me, 3000, () => u.crew.some((a) => !a.inCar)), 'the officers out');
  me.u = PLAYER_STOP.driveOff * 2;
  assert.ok(drive(sim, city, me, 6000, () => C.pursuit?.state === 'chase' && C.pursuit.fled), `after you again: ${C.state} ${u.state}`);
  assert.equal(C.flow.stage, 'pursuit', 'the graph back in its chase');
  assert.ok(!C.closed && !evs(sim, 'fine').length, 'no ticket yet');
});

test('a copy of the police graph without its speeder link: you are not chased', { timeout: 300000 }, () => {
  const F = policeFlow();
  F.edges = F.edges.filter((e) => e.id !== 'speeder');
  setCityFlow('police', F);
  try {
    const { sim, city, u, me } = setUp({ policeDriver: 'graph' });
    drive(sim, city, me, 200);
    assert.ok(!evs(sim, 'speeder').length && u.state === 'patrol', 'let go');
    assert.ok(city.police.playerFreeAt > city.t - 30, 'not looked at again for a while');
  } finally {
    setCityFlow('police', null);
  }
  assert.ok(POLICE.report > 0);
});

test('city.opts.playerSpeeding false: never', { timeout: 300000 }, () => {
  const { sim, city, me } = setUp({ playerSpeeding: false });
  drive(sim, city, me, 200);
  assert.ok(!evs(sim, 'speeder').length);
});
