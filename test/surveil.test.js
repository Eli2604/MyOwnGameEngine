import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { cameraState, switchCabinet, cutCable, strikeDevice, inCameraView, inCameraSweep, HARDENING } from '../src/sim/surveil.js';
import { shoot } from '../src/sim/wounds.js';
import { explode } from '../src/sim/explosions.js';
import { entryPlan } from '../src/ai/darken.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { ambientLight } from '../src/ai/perception.js';
import { seed } from './seed.js';
// (the office's corner in the scene's world: its file, public/examples/scenes/surveilPost/)
const SURVEIL_OFFICE = [22, 17];

/**
 * A yard (40 × 30 m): a camera on a pole at (10, 10) looking along +z (towards the player's side),
 * its cabinet at (4, 4), its server at (30, 4) (in the open: a test, not a building), a monitor
 * wall at (34, 4), a lamp the cabinet feeds.
 */
function yard({ cam = {}, server = {}, guards = [], watcher = false, time = 13, extra = [] } = {}) {
  const sim = createSimulation({
    world: { size: [40, 6, 30], h: 0.25, ground: 'concrete' },
    weather: { time, day: 180, windSpeed: 0, sky: true },
    noFire: true,
    objects: [
      { type: 'cctv', params: { name: 'Cam 1', kind: 'fixed', mount: 'pole', height: 3, pan: 0, tilt: 15, fov: 70, range: 25, side: 'red', ...cam }, x: 10, z: 6 },
      { type: 'powerCabinet', params: { name: 'Cabinet A', feeds: 'yard', side: 'red' }, x: 4, z: 3 },
      { type: 'serverRack', params: { name: 'Server 1', side: 'red', ...server }, x: 30, z: 3 },
      { type: 'monitorWall', params: { side: 'red' }, x: 36, z: 2 },
      { type: 'floodLight', params: { height: 5, tilt: 60, cone: 60, range: 20, when: 'always', group: 'yard' }, x: 20, z: 3 },
      ...(watcher ? [{ type: 'enemy', params: { count: 1, patrol: 'area', patrolWidth: 1, patrolDepth: 1, spread: 0.5 }, x: 36, z: 3.6 }] : []),
      ...guards,
      ...extra,
    ],
  });
  sim.step(sim.dt);
  return sim;
}
const player = (p) => ({ p: p.slice(), isPlayer: true, side: 'blue', head: [p[0], p[1] + 1.65, p[2]] });
const run = (sim, s, each) => {
  for (let t = 0; t < s; t += sim.dt) {
    each?.();
    sim.step(sim.dt);
  }
};

test('a camera is cabled to its cabinet and server, and sees what is in its cone (not behind it, not far off)', () => {
  const sim = yard();
  const w = sim.world;
  const c = w.cctvs[0];
  assert.ok(c.cab && c.srv, 'linked to the cabinet and the server');
  assert.ok(c.cables.power && c.cables.data, 'two cables');
  assert.deepEqual(cameraState(c), { up: true, feeds: true, why: null });
  assert.ok(inCameraView(c, [10.2, 1.7, 18]), 'in front of it');
  assert.equal(inCameraView(c, [10.2, 1.7, 1]), false, 'behind it');
  assert.equal(inCameraView(c, [10.2, 1.7, 29.5 + 10]), false, 'beyond its reach');
  // a pan camera sweeps its arc; a dome sees all round under it
  const pan = yard({ cam: { kind: 'pan', sweep: 120, sweepSpeed: 30 } }).world.cctvs[0];
  assert.ok(inCameraSweep(pan, [20, 1.7, 12]) && !inCameraView(pan, [20, 1.7, 12], pan.base), 'off its middle, within its sweep');
  const s2 = yard({ cam: { kind: 'pan', sweep: 120, sweepSpeed: 30 } });
  const a0 = s2.world.cctvs[0].panAng;
  run(s2, 1);
  assert.ok(Math.abs(s2.world.cctvs[0].panAng - a0) > 10, 'it turns');
  const dome = yard({ cam: { kind: 'dome', mount: 'ceiling', fov: 360, height: 3 } }).world.cctvs[0];
  assert.ok(inCameraView(dome, [14, 1.7, 3]) && inCameraView(dome, [6, 1.7, 9]), 'all round');
});

test('what a camera sees raises the guards: at once with a man at the monitors, by itself with analytics, else only recorded', () => {
  // with analytics: the guards are sent to where you are
  // (a guard out of sight of you: 27 m off, beyond a guard's 22 m)
  const guard = { type: 'enemy', params: { count: 1, patrol: 'area', patrolWidth: 2, patrolDepth: 2 }, x: 37, z: 27 };
  const sim = yard({ server: { analytics: true }, guards: [guard] });
  const w = sim.world;
  const you = player([10.5, 0.25, 16]);
  run(sim, 5, () => (sim.ai.player = you));
  const c = w.cctvs[0];
  assert.ok(c.raised >= 1, 'raised');
  assert.ok(w.events.some((e) => e.type === 'camera'));
  const e = w.enemies.find((x) => !x.dead);
  const sq = sim.squadFor?.(e.unit);
  // (sent to look where the camera saw you; there, they make you out themselves: contact)
  const spot = sq?.inv?.p ?? sq?.threat ?? e.goal;
  assert.ok(spot && Math.hypot(spot[0] - 10.5, spot[2] - 16) < 3, `the guards sent to you (${spot})`);
  // no analytics, nobody at the monitors: recorded, nobody raised
  const quiet = yard({ guards: [guard] });
  run(quiet, 5, () => (quiet.ai.player = you));
  assert.ok(quiet.world.cctvs[0].recorded > 0, 'recorded');
  assert.ok(!quiet.world.cctvs[0].raised, 'nobody raised');
  // a guard at the monitor wall: raised at once (within ~1.5 s of the sighting)
  const watched = yard({ watcher: true });
  let seenT = null, raisedT = null;
  run(watched, 5, () => {
    watched.ai.player = you;
    const cc = watched.world.cctvs[0];
    if (cc.sees && seenT == null) seenT = watched.world.time;
    if (cc.raised && raisedT == null) raisedT = watched.world.time;
  });
  assert.ok(raisedT != null && raisedT - seenT < 1.6, `the watcher raised it (${seenT} → ${raisedT})`);
  // you behind it: not seen at all
  const behind = yard({ server: { analytics: true } });
  run(behind, 3, () => (behind.ai.player = player([10.5, 0.25, 1.5])));
  assert.ok(!behind.world.cctvs[0].raised && !behind.world.cctvs[0].sees);
});

test('each way of killing a camera: its cable, the cabinet (switch, main cable, rounds, a charge), the server (rounds, a blast, fire, sprinklers), the camera itself', () => {
  const dead = (sim) => !cameraState(sim.world.cctvs[0]).feeds;
  // the power cable cut (half way along)
  let s = yard();
  let c = s.world.cctvs[0];
  const mid = (L) => [(L.a[0] + L.b[0]) / 2, (L.a[1] + L.b[1]) / 2, (L.a[2] + L.b[2]) / 2];
  // (at the foot of its pole, where its cables come down)
  assert.ok(cutCable(s, c.cables.power.pts[1], 0.3).length);
  assert.equal(cameraState(c).why, 'power cable cut');
  // the data cable: it has power, nothing gets to the server
  s = yard();
  c = s.world.cctvs[0];
  // (the data cable where it reaches the server)
  cutCable(s, c.cables.data.pts[c.cables.data.pts.length - 2], 0.3);
  assert.ok(cameraState(c).up && !cameraState(c).feeds);
  // the cabinet switched off: the camera and the lights it feeds go dark
  s = yard();
  run(s, 0.3);
  assert.equal(s.world.lamps[0].on, true, 'the lamp on');
  switchCabinet(s, 0, false);
  run(s, 0.3);
  assert.ok(dead(s));
  assert.equal(s.world.lamps[0].on, false, 'its lights out');
  assert.equal(s.world.lampBeams.length, 0);
  // its main cable cut
  s = yard();
  const C = s.world.cabinets[0];
  cutCable(s, mid(C.main), 0.3);
  assert.equal(cameraState(s.world.cctvs[0]).why, 'main cable cut');
  // rounds into the cabinet (two rifle rounds through its door)
  s = yard();
  const at = s.world.cabinets[0].p;
  for (let k = 0; k < 3; k++) shoot(s, [at[0], at[1], at[2] + 6], [0, 0, -1], { weapon: 'rifle' });
  s.step(s.dt);
  assert.ok(s.world.cabinets[0].broken, 'shot to pieces');
  assert.ok(dead(s));
  // a charge in the cabinet
  s = yard();
  explode(s, s.world.cabinets[0].p.slice(), 2e6, { name: 'charge' });
  s.step(s.dt);
  assert.ok(s.world.cabinets[0].broken && dead(s), 'blown');
  // the servers shot
  s = yard();
  const sp = s.world.servers[0].p;
  for (let k = 0; k < 3; k++) shoot(s, [sp[0] - 6, sp[1], sp[2]], [1, 0, 0], { weapon: 'rifle' });
  s.step(s.dt);
  assert.ok(s.world.servers[0].broken && dead(s), 'the servers shot');
  // a blast in the server room
  s = yard();
  explode(s, [sp[0] + 1, sp[1], sp[2] + 1.5], 3e6, { name: 'grenade' });
  s.step(s.dt);
  assert.ok(s.world.servers[0].broken, 'blown up');
  // a fire: the servers' voxels hot
  s = yard();
  for (const i of s.world.servers[0].vox) s.world.temp[i] = 200;
  run(s, 1.2);
  assert.ok(s.world.servers[0].broken && s.world.servers[0].why === 'burnt', 'burnt');
  // the sprinklers going off over them
  s = yard();
  s.world.sprinklers.push({ p: [sp[0], 3.5, sp[2]], radius: 2, active: true, rate: 1, actT: 68, rti: 50, bulb: 20 });
  run(s, 5);
  assert.ok(s.world.servers[0].broken && s.world.servers[0].why === 'soaked', 'soaked');
  // the camera shot
  s = yard();
  c = s.world.cctvs[0];
  shoot(s, [c.p[0], c.p[1], c.p[2] + 8], [0, 0, -1], { weapon: 'rifle' });
  s.step(s.dt);
  assert.ok(c.broken && cameraState(c).why === 'broken', 'one round');
});

test('hardening: one round breaks a plain camera, not an armoured one; a vandal-proof dome shrugs off blows and a pistol round', () => {
  const sim = yard();
  const mk = (h) => ({ kind: 'fixed', hardening: h, hp: HARDENING[h].hp, broken: false, p: [0, 0, 0], name: h });
  const plain = mk('plain'), vandal = mk('vandal'), armoured = mk('armoured');
  assert.equal(strikeDevice(sim, plain, 1750), true, 'plain: one rifle round');
  assert.equal(strikeDevice(sim, vandal, 120, 'blow'), false, 'vandal: a blow does nothing');
  assert.equal(strikeDevice(sim, vandal, 450), false, 'vandal: a pistol round, not yet');
  strikeDevice(sim, vandal, 1750);
  assert.equal(strikeDevice(sim, vandal, 1750), true, 'vandal: two rifle rounds');
  for (let k = 0; k < 5; k++) strikeDevice(sim, armoured, 1750);
  assert.equal(armoured.broken, false, 'armoured: rifle rounds do nothing');
  assert.equal(strikeDevice(sim, armoured, 18000), true, 'a .50 round does');
  // and in the world: an armoured camera on its pole shot with a rifle stays up
  const s = yard({ cam: { hardening: 'armoured' } });
  const c = s.world.cctvs[0];
  for (let k = 0; k < 3; k++) shoot(s, [c.p[0], c.p[1], c.p[2] + 8], [0, 0, -1], { weapon: 'rifle' });
  s.step(s.dt);
  assert.equal(c.broken, false);
  assert.ok(c.hits >= 1, 'hit');
});

test('the guards notice: a feed going dead on a watched monitor, the lights going out by themselves', () => {
  const sim = yard({ watcher: true });
  run(sim, 1);
  const c = sim.world.cctvs[0];
  cutCable(sim, c.p, 0.3);
  run(sim, 1);
  assert.ok(sim.world.events.some((e) => e.type === 'radio' && /gone dead/.test(e.name)), 'the man at the monitors calls it');
  const s2 = yard({ guards: [{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 20, z: 20 }] });
  run(s2, 0.5);
  switchCabinet(s2, 0, false, 'someone');
  run(s2, 0.5);
  const e = s2.world.enemies[0];
  const sq = s2.squadFor?.(e.unit);
  const spot = sq?.inv?.p ?? e.goal;
  const C = s2.world.cabinets[0];
  assert.ok(spot && Math.hypot(spot[0] - C.p[0], spot[2] - C.p[2]) < 3, 'someone goes to the cabinet');
});

test('a squad plans to cut the power, or to shoot the cameras from out of their view, before it goes in', () => {
  const sim = yard();
  const w = sim.world;
  const plan = entryPlan(w, 'blue', [10, 0.25, 15], [10, 0.25, 28]);
  assert.ok(plan && plan.tasks[0].do === 'power', 'the cabinet first');
  // no cabinet working: the camera shot from a spot it does not see
  switchCabinet(sim, 0, true);
  w.cctvs[0].cab = null;
  w.cctvs[0].cables.power = null;
  const p2 = entryPlan(w, 'blue', [10, 0.25, 15], [10, 0.25, 28]);
  const T = p2.tasks[0];
  assert.equal(T.do, 'shoot');
  assert.equal(inCameraSweep(w.cctvs[0], [T.at[0], T.at[1] + 1.6, T.at[2]]), false, 'from out of its view');
  // their own side's cameras: nothing to do
  assert.equal(entryPlan(w, 'red', [10, 0.25, 15], [10, 0.25, 28]), null);
});

test('a fire team sent at a watched place cuts the power at the cabinet before it goes in', () => {
  const sim = yard({ extra: [{ type: 'squad', params: { unit: 'Alpha', side: 'blue', threatX: -12, threatZ: -12 }, x: 22, z: 27 }] });
  const w = sim.world;
  let started = false;
  run(sim, 60, () => {
    const sq = sim.squads?.find((s) => s.unit === 'Alpha');
    if (sq?.darken) started = true;
  });
  assert.ok(started, 'the drill started');
  assert.equal(w.cabinets[0].on && !w.cabinets[0].main.cut, false, 'the power is off');
  assert.equal(cameraState(w.cctvs[0]).up, false, 'the camera is dead');
  assert.equal(w.lamps[0].on, false, 'and the lights');
  assert.ok(w.events.some((e) => e.type === 'radio' && /power's off/.test(e.name)));
  const sq = sim.squads.find((s) => s.unit === 'Alpha');
  assert.ok(sq.threat, 'then on to the objective');
});

test('surveilPost: the guard at the monitors in his lit room, his light off; no contact before the team is on its way (PLAN3 DI)', () => {
  // (the same random numbers each run, whatever ran before: the guards' choices are the simulation's stream, seeded
  // from Math.random at load, so unseeded it was a different run each time and failed about 2 in 5; TEST_SEED tries
  // others: on 3 seeds of 8 the yard's patrol, a torch lit among them, is seen past the building's east side at 41 m
  // in the 4th second, a contact as it should be; never the guard at the monitors)
  seed(5);
  const sim = createSimulation(cloneScene(SCENARIOS.surveilPost));
  sim.step(sim.dt);
  const w = sim.world;
  const [X, Z] = SURVEIL_OFFICE;
  // (spread over the office's west wall by the default 4 m, he walked it outside, his torch on: the
  // team was in its light at 36 m in the 4th second)
  const g = w.enemies.find((e) => e.unit === 'Bravo');
  assert.ok(g.p[0] > X - 7 && g.p[0] < X - 2 && g.p[2] > Z - 4.5 && g.p[2] < Z + 4.5, `in the guard room (${g.p[0].toFixed(1)}, ${g.p[2].toFixed(1)})`);
  let contact = null, threat = null, seen = 0;
  for (let t = 0; t < 12; t += sim.dt) {
    sim.step(sim.dt);
    for (; seen < w.events.length; seen++) if (!contact && w.events[seen].type === 'radio' && /contact/.test(w.events[seen].name)) (contact = w.time), (threat = sim.squads.find((s) => s.unit === 'Alpha')?.threat ?? null);
  }
  // (his room lit by its lamps: the room's light, not their beams' alone; he needs no light of his own)
  assert.ok(ambientLight(w, [g.p[0], g.p[1] + 1.6, g.p[2]]).level >= 0.15, 'his room is lit');
  assert.equal(g.lightOn, false, 'his light off');
  // (the team's first contact, if any, not the guard at the monitors: the yard's patrol out in the open)
  assert.ok(!threat || Math.hypot(threat[0] - g.p[0], threat[2] - g.p[2]) > 5, `not the guard at the monitors (${threat?.map((v) => v.toFixed(1))})`);
  if (!process.env.TEST_SEED) assert.equal(contact, null, `no contact in the first 12 s (${contact?.toFixed(1)})`);
});
