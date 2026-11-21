import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { pressAlarm, pressLamp, raiseAlarm, triggerAlarm } from '../src/sim/alarms.js';
import { beamsIn, lightAt } from '../src/ai/perception.js';
import { gravityAt, gravityWeight } from '../src/sim/gravity.js';
import { launchVoxel } from '../src/sim/vessels.js';

function yard(objects, time = 23) {
  return createSimulation({
    world: { size: [40, 8, 30], h: 0.25, ground: 'concrete' },
    weather: { time, day: 180, windSpeed: 0, sky: true },
    objects,
  });
}
const lamp = (p = {}, x = 10, z = 10) => ({ type: 'floodLight', params: { height: 6, tilt: 45, pan: 0, cone: 60, range: 30, when: 'night', ...p }, x, z, y: 'auto' });

test('flood lights: on at night, off by day; their switch; their light seen in the dark', () => {
  const night = yard([lamp(), lamp({ when: 'always' }, 20, 10), lamp({ when: 'off' }, 30, 10)], 23);
  night.step(night.dt);
  const L = night.world.lamps;
  assert.equal(L.length, 3);
  assert.deepEqual(L.map((q) => q.on), [true, true, false]);
  const day = yard([lamp()], 13);
  day.step(day.dt);
  assert.equal(day.world.lamps[0].on, false, 'off by day');
  // the switch
  pressLamp(day, 0);
  day.step(day.dt);
  assert.equal(day.world.lamps[0].on, true, 'switched on');
  // what is in its light: lit for the eyes (its beam aims down 45° along +z from 6 m: the ground ~6 m out)
  const beams = beamsIn(night.world);
  assert.ok(beams.length >= 2);
  assert.ok(lightAt(beams, [10, 0.5, 16]) > 0.3, 'the ground in its pool lit');
  assert.equal(lightAt(beams, [10, 0.5, 2]), 0, 'behind it: dark');
});

test('an alarm: its button sets it off, its group’s lights come on, its guards go to it; it stops after its time', () => {
  const sim = yard([
    lamp({ when: 'alarm', group: 'yard' }),
    { type: 'alarm', params: { trigger: 'button', side: 'red', group: 'yard', duration: 10 }, x: 20, z: 20, y: 'auto' },
    { type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 5, z: 25 },
  ], 13);
  sim.step(sim.dt);
  const w = sim.world;
  assert.equal(w.lamps[0].on, false);
  assert.ok(pressAlarm(sim, 0, 'you'));
  sim.step(sim.dt);
  assert.ok(w.alarms[0].active);
  assert.equal(w.lamps[0].on, true, 'its lights on');
  assert.ok(w.events.some((e) => e.type === 'alarm') || w.alarms[0].count === 1);
  const e = w.enemies[0];
  assert.equal(e.state, 'investigate', 'the guard goes');
  // (a guard team: its commander radios it and goes to look, carefully: ai/squad.js)
  const sq = sim.squadFor(e.unit);
  const spot = sq?.inv?.p ?? e.goal;
  assert.ok(Math.hypot(spot[0] - 20, spot[2] - 20) < 2.5, `sent to the alarm (${spot.map((v) => v.toFixed(1))})`);
  assert.ok(Math.abs(spot[1] - e.p[1]) < 0.6, 'to the ground in front of it');
  assert.ok((w.noises ?? []).some((n) => n.kind === 'alarm'), 'it is heard');
  for (let k = 0; k < 60; k++) sim.step(sim.dt);
  assert.equal(w.alarms[0].active, false, 'stopped after its time');
  assert.equal(w.lamps[0].on, false);
});

test('sensors: a motion sensor and a tripwire are set off by the other side, not by its own', () => {
  const sim = yard([
    { type: 'alarm', params: { trigger: 'motion', side: 'blue', range: 10, field: 90 }, x: 10, z: 5, y: 'auto' },
    { type: 'alarm', params: { trigger: 'tripwire', side: 'blue', width: 4 }, x: 30, z: 5, y: 'auto' },
    { type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 10, z: 25 },
  ], 13);
  sim.step(sim.dt);
  const w = sim.world;
  const e = w.enemies[0];
  e.state = 'hold';
  // into the motion sensor's field (in front of it, +z)
  e.p = [10, e.p[1], 10];
  for (let k = 0; k < 3; k++) sim.step(sim.dt);
  assert.ok(w.alarms[0].active, 'the motion sensor');
  assert.ok(!w.alarms[1].active);
  // over the tripwire: in front of it, then behind it
  e.p = [30, e.p[1], 7];
  for (let k = 0; k < 2; k++) sim.step(sim.dt);
  e.p = [30, e.p[1], 4];
  for (let k = 0; k < 2; k++) sim.step(sim.dt);
  assert.ok(w.alarms[1].active, 'the tripwire');
  // its own side: nothing
  const own = yard([
    { type: 'alarm', params: { trigger: 'motion', side: 'red', range: 10, field: 90 }, x: 10, z: 5, y: 'auto' },
    { type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 10, z: 10 },
  ], 13);
  for (let k = 0; k < 4; k++) own.step(own.dt);
  assert.ok(!own.world.alarms[0].active, 'its own guards do not set it off');
});

test('a guard who sees you raises the alarm: the button near him sounds when he would be there', () => {
  const sim = yard([
    { type: 'alarm', params: { trigger: 'button', side: 'red', duration: 30 }, x: 20, z: 20, y: 'auto' },
    { type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 12, z: 20 },
  ], 13);
  sim.step(sim.dt);
  const w = sim.world;
  const e = w.enemies[0];
  e.lastSeen = [5, 0, 5];
  assert.ok(raiseAlarm(w, e));
  assert.ok(!w.alarms[0].active, 'not at once');
  for (let k = 0; k < 15; k++) sim.step(sim.dt);
  assert.ok(w.alarms[0].active, 'he got there');
  assert.equal(w.alarms[0].by, 'a guard');
  // a downed guard never gets there
  const s2 = yard([{ type: 'alarm', params: { trigger: 'button', side: 'red' }, x: 20, z: 20, y: 'auto' }, { type: 'enemy', params: { count: 1 }, x: 2, z: 20 }], 13);
  s2.step(s2.dt);
  raiseAlarm(s2.world, s2.world.enemies[0]);
  s2.world.enemies[0].dead = true;
  for (let k = 0; k < 40; k++) s2.step(s2.dt);
  assert.ok(!s2.world.alarms[0].active);
  void triggerAlarm;
});

test('gravity zones: weightless inside, the pull blended at the edge; loose pieces float there', () => {
  const sim = createSimulation({
    world: { size: [30, 12, 20], h: 0.25, ground: 'concrete' },
    weather: { windSpeed: 0 },
    objects: [
      { type: 'gravityZone', params: { shape: 'box', width: 10, height: 10, depth: 10, strength: 0, edge: 1 }, x: 8, z: 10, y: -2 }, // (from below the ground: its soft edge out of the way)
      { type: 'crate', params: { size: 0.5 }, x: 8, z: 10, y: 'auto' },
      { type: 'crate', params: { size: 0.5 }, x: 24, z: 10, y: 'auto' },
    ],
  });
  sim.step(sim.dt);
  const w = sim.world;
  const Z = w.gravityZones[0];
  assert.deepEqual(gravityAt(w, [8, 5, 10]).map((v) => Math.round(v * 100) / 100), [0, 0, 0]);
  assert.equal(gravityAt(w, [24, 5, 10])[1], -9.81);
  const edge = gravityWeight(Z, [12.6, 5, 10]);
  assert.ok(edge > 0 && edge < 1, `blended at its edge (${edge.toFixed(2)})`);
  // a piece knocked loose inside floats on its drift; one outside falls
  const at = (x, y, z) => Math.floor(x / w.h) + w.nx * (Math.floor(y / w.h) + w.ny * Math.floor(z / w.h));
  const a = at(8, 0.6, 10), b = at(24, 0.6, 10);
  assert.ok(w.mat[a] && w.mat[b], 'the crates are there');
  // a piece of each thrown up at 2 m/s: inside it goes on up (nothing pulls it back), outside it comes down
  launchVoxel(w, a, [0, 2, 0]);
  launchVoxel(w, b, [0, 2, 0]);
  for (let k = 0; k < 8; k++) sim.step(sim.dt);
  const D = w.debris;
  const inZ = D.find((d) => Math.abs(d.p[0] - 8) < 2);
  const out = D.find((d) => Math.abs(d.p[0] - 24) < 2);
  assert.ok(inZ && inZ.p[1] > 2.6, `still rising (${inZ?.p[1]?.toFixed(2)} m)`);
  assert.ok(!out || out.p[1] < 1, 'the other came down');
});

test('an alarm whose guard teams rush: all the team’s men run to it (the careful one sends two)', () => {
  const team = { type: 'enemy', params: { count: 4, patrol: 'wander' }, x: 6, z: 24 };
  const runOf = (response) => {
    const sim = yard([{ type: 'alarm', params: { trigger: 'button', side: 'red', duration: 30, response }, x: 20, z: 20, y: 'auto' }, team], 13);
    sim.step(sim.dt);
    const w = sim.world;
    const men = w.enemies.filter((e) => !e.dead && e.unit);
    if (!men.length) return null;
    assert.ok(pressAlarm(sim, 0, 'you'));
    sim.step(sim.dt);
    const sq = sim.squadFor(men[0].unit);
    return { sq, men, sim };
  };
  const careful = runOf('careful');
  const rush = runOf('rush');
  assert.ok(careful && rush, 'a guard team');
  assert.ok(careful.sq.inv && !careful.sq.inv.urgent, 'careful: an investigation');
  assert.ok(careful.sq.inv.men.length <= 2, `careful: ${careful.sq.inv.men.length} men sent`);
  assert.ok(rush.sq.inv?.urgent, 'rush: urgent');
  assert.equal(rush.sq.inv.men.length, rush.men.filter((m) => m.squad !== 'UAV').length, 'rush: every man');
  // they run
  for (let k = 0; k < 30; k++) rush.sim.step(rush.sim.dt);
  assert.ok(rush.men.some((m) => m.anim === 'run' || (m.speed ?? 0) > 2.5), `running: ${rush.men.map((m) => m.anim + '/' + (m.speed ?? 0).toFixed(1) + '/' + m.squad).join(' ')}; careful ${careful.men.map((m) => m.anim).join(' ')}`);
});
