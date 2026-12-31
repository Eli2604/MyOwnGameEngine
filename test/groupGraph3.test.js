import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SquadAI } from '../src/ai/squad.js';
import { driveSquad, breachRoomOf } from '../src/ai/groupFlowPlay.js';
import { validateFlow } from '../src/ai/groupFlow.js';
import { stepGroupFlows, groupFlowsOf } from '../src/sim/groupFlows.js';
import RULES from '../src/files/rules/groupFlow.json' with { type: 'json' };

/**
 * WP-GROUPGRAPH3 (FEAT-448): the drills' moments told in Play. A scene's group running its graph (sim/groupFlows.js) is
 * told, as the arena tells them (ai/groupBehaviour.js), inCover when its squad's men reach the covers the squad AI found
 * them (ai/squad.js assignBound), doorBreached when the squad's room breach (ai/tactics.js breachStep) sends them in, and
 * groupArrived when a move's point or a breach act's room is reached; a breach act in Play moves the squad's men as one
 * into the room, its own room breach on the way (ai/groupFlowPlay.js). So a route is drawn as stages of moves.
 */
const M = RULES.play.moments;
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const MOMENTS = ['inCover', 'doorBreached', 'groupArrived'];
const momentsOf = (w, group) => (w.events ?? []).filter((e) => MOMENTS.includes(e.type) && (!group || e.group === group));

/* ---------------- a squad AI of its own (as test/tactics.test.js), its graph run by the sim's step ---------------- */

/** Free space as rectangles [x0, z0, x1, z1]; everything else is wall (up to 1.25 m). */
const fromRects = (rects) => (x, y, z) => y < 1.25 && !rects.some(([a, b, c, d]) => x >= a && x <= c && z >= b && z <= d);

/** A team of four (unit Alpha, the placed group 'Team') with its squad AI, and the world the sim's step reads. */
function teamWorld({ solid, bounds, at, threat = null, flow }) {
  const members = [];
  for (const [squad, x, z] of [['CMD', -0.4, 0], ['MG', 0.4, 0.6], ['R1', -0.4, 1.2], ['R2', 0.4, 1.8]]) members.push({ name: squad, p: [at[0] + x, at[1], at[2] + z], yaw: Math.PI, squad, unit: 'Alpha', health: 100, group: 'Team', side: 'red', state: 'patrol' });
  const log = { shouts: [], flash: [] };
  const s = new SquadAI({
    unit: 'Alpha', members: () => members, solid, floor: () => 0, bounds, threat,
    hostiles: () => [], lineOfSight: () => false, visibility: () => 60,
    radio: () => {}, shout: (m, text) => log.shouts.push(text), flashbang: (m, from, vel) => log.flash.push(vel), fire: () => {},
  });
  const sim = { world: { time: 0, enemies: members, dogs: [], animals: [], props: [{ type: 'groupFlow', p: at.slice(), params: { group: 'Team', flow } }], events: [], noises: [], cars: [] }, ai: { player: null }, squadMap: new Map([['Alpha', s]]) };
  const step = (secs, each) => {
    for (let k = 0; k < Math.round(secs / 0.05); k++) {
      sim.world.time += 0.05;
      s.step(0.05);
      stepGroupFlows(sim, 0.05);
      each?.();
    }
  };
  return { s, sim, members, log, step, g: () => groupFlowsOf(sim.world)[0] };
}

test('a room breached by the squad\'s own drill: doorBreached as it goes in, groupArrived in the room; the graph\'s stages on them', () => {
  // (a corridor east into a room through a doorway, as test/tactics.test.js 'into a room'; no threat: the graph orders it)
  const flow = {
    version: 1,
    start: 'go',
    stages: [
      { id: 'go', name: 'Breach the room', rules: [{ id: 'b', on: { start: true }, do: [{ breach: 'nearest' }] }, { id: 'l1', on: { event: 'doorBreached' }, do: [{ stage: 'in' }] }] },
      { id: 'in', name: 'In', rules: [{ id: 'l2', on: { event: 'groupArrived' }, do: [{ stage: 'there' }] }] },
      { id: 'there', name: 'There', rules: [{ id: 'h', on: { start: true }, do: [{ hold: true }] }] },
    ],
  };
  assert.deepEqual(validateFlow(flow), []);
  const T = teamWorld({ solid: fromRects([[-8, -0.7, 2, 0.7], [2, -0.5, 2.8, 0.5], [2.8, -4, 9, 4]]), bounds: [-10, -6, 11, 6], at: [-6, 0, -0.8], flow });
  let stacked = false, asOne = false;
  T.step(40, () => {
    if (T.s.breach) stacked = true;
    if (T.s.groups?.some((G) => G.flowBreach)) asOne = true;
  });
  assert.ok(asOne, 'the team moved as one (ai/tactics.js moveGroup) into the room');
  assert.ok(stacked, 'stacked at the door (the squad\'s room breach)');
  assert.ok(T.log.flash.length >= 1 && T.log.shouts.some((x) => /Go, go, go/.test(x)), 'the flash-bang in, then "Go, go, go"');
  assert.equal(T.s.breached?.n, 1, 'the breach told on the squad (ai/tactics.js breachStep)');
  const ev = momentsOf(T.sim.world, 'Team');
  assert.deepEqual(ev.map((e) => e.type), ['doorBreached', 'groupArrived'], 'each told once, in order');
  assert.equal(ev[0].bang, true);
  assert.equal(typeof ev[0].door, 'string', 'the room breached (its key on the squad\'s grid)');
  assert.ok(ev[1].time > ev[0].time);
  assert.equal(T.g().run.stage, 'there', 'the stages: go → in (doorBreached) → there (groupArrived)');
  assert.ok(T.members.every((m) => m.p[0] > 2.8), 'all in the room');
  // (the hold given: the drill let go, the squad's own again)
  assert.equal(T.s.flowBreach, null);
  assert.equal(T.s.clearing, null);
  assert.ok(!T.s.groups?.some((G) => G.flowBreach));
});

test('a cover found by the squad AI: inCover once the men it sent reach theirs; the graph\'s stage on it', () => {
  const boxes = [[-3, -6, -1, -5.4], [1, -6, 3, -5.4], [-4, -14, -2, -13.4], [2, -14, 4, -13.4], [-1, -22, 1, -21.4]];
  const solid = (x, y, z) => y < 1.0 && boxes.some(([a, b, c, d]) => x >= a && x <= c && z >= b && z <= d);
  const flow = {
    version: 1,
    start: 'go',
    stages: [
      { id: 'go', name: 'Take cover', rules: [{ id: 'c', on: { start: true }, do: [{ cover: 'threat' }] }, { id: 'l', on: { event: 'inCover' }, do: [{ stage: 'covered' }] }] },
      { id: 'covered', name: 'Covered', rules: [{ id: 'h', on: { start: true }, do: [{ hold: true }] }] },
    ],
  };
  const T = teamWorld({ solid, bounds: [-30, -50, 30, 30], at: [0, 0, -2], threat: [0, 0, -28], flow });
  let atTold = null;
  T.step(30, () => {
    if (atTold || !momentsOf(T.sim.world, 'Team').length) return;
    atTold = T.members.filter((m) => m.coverCell >= 0 && m.arrived && m.cover && Math.hypot(m.p[0] - m.cover[0], m.p[2] - m.cover[2]) <= M.coverNear).length;
  });
  const ev = momentsOf(T.sim.world, 'Team');
  assert.deepEqual(ev.map((e) => e.type), ['inCover'], 'told once (no other moment)');
  assert.ok(ev[0].men >= Math.ceil(T.members.length * M.coverShare), `${ev[0].men} men in cover`);
  assert.ok(atTold >= Math.ceil(T.members.length * M.coverShare), 'at the covers the squad AI found them (cover cells, reached)');
  assert.ok(Array.isArray(ev[0].from), 'the threat it took cover from');
  assert.equal(T.g().run.stage, 'covered');
});

/* ---------------- the sim's step on its own (a fake world) ---------------- */

function fakeSim(o = {}) {
  return { world: { time: 0, enemies: [], dogs: [], animals: [], props: [], events: [], noises: [], cars: [], herds: {}, ...o.world }, ai: { player: null }, squadMap: o.squadMap ?? new Map() };
}
const run = (sim, secs, each, dt = 0.05) => {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    sim.world.time += dt;
    stepGroupFlows(sim, dt);
    each?.();
  }
};
const ROUTE = {
  version: 1,
  start: 'a',
  stages: [
    { id: 'a', name: 'To A', rules: [{ id: 'm', on: { start: true }, do: [{ move: 'point', at: [10, 0] }] }, { id: 'l1', on: { event: 'groupArrived' }, do: [{ stage: 'b' }] }] },
    { id: 'b', name: 'To B', rules: [{ id: 'm2', on: { start: true }, do: [{ move: 'point', at: [10, 10] }] }, { id: 'l2', on: { event: 'groupArrived' }, do: [{ stage: 'c' }] }] },
    { id: 'c', name: 'Hold', rules: [{ id: 'h', on: { start: true }, do: [{ hold: true }] }] },
  ],
};

test('a route as stages of moves: groupArrived at each point, once; the next stage on it (a patrol walked by hand)', () => {
  const men = [0, 1].map((k) => ({ name: `G${k}`, p: [k, 0, 0], yaw: 0, health: 100, group: 'Guards', side: 'red', state: 'patrol' }));
  const sim = fakeSim({ world: { enemies: men, props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Guards', kind: 'patrol', flow: ROUTE } }] } });
  run(sim, 1);
  const g = groupFlowsOf(sim.world)[0];
  assert.equal(g.run.stage, 'a');
  assert.deepEqual(men[0].flowGo.to.map((v) => Math.round(v)), [10, 0, 0], 'the patrol sent to A');
  assert.equal(momentsOf(sim.world).length, 0, 'not there yet: nothing told');
  // (walked there: the centre within play.moments.arrived of it)
  for (const m of men) m.p = [10 - M.arrived + 1, 0, 0];
  run(sim, 1);
  assert.deepEqual(momentsOf(sim.world).map((e) => e.type), ['groupArrived']);
  assert.deepEqual(momentsOf(sim.world)[0].at.map((v) => Math.round(v)), [10, 0, 0]);
  assert.equal(g.run.stage, 'b');
  run(sim, 1);
  assert.equal(momentsOf(sim.world).length, 1, 'told once at A');
  // (one of them near B is enough: play.moments.arrivedNear)
  men[0].p = [10, 0, 10 - M.arrivedNear + 0.5];
  run(sim, 1);
  assert.deepEqual(momentsOf(sim.world).map((e) => e.type), ['groupArrived', 'groupArrived']);
  assert.equal(g.run.stage, 'c');
  assert.ok(momentsOf(sim.world).every((e) => e.group === 'Guards' && Array.isArray(e.pos)));
});

test('a group\'s moments are its own: another group\'s groupArrived moves no stage of this one', () => {
  const a = [{ name: 'A', p: [0, 0, 0], yaw: 0, health: 100, group: 'Ones', side: 'red', state: 'patrol' }];
  const b = [{ name: 'B', p: [50, 0, 0], yaw: 0, health: 100, group: 'Twos', side: 'red', state: 'patrol' }];
  const sim = fakeSim({ world: { enemies: [...a, ...b], props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Ones', flow: ROUTE } }, { type: 'groupFlow', p: [50, 0, 0], params: { group: 'Twos', flow: ROUTE } }] } });
  run(sim, 1);
  a[0].p = [10, 0, 0];
  run(sim, 1);
  const [g1, g2] = groupFlowsOf(sim.world);
  assert.equal(g1.run.stage, 'b', 'Ones arrived');
  assert.equal(g2.run.stage, 'a', 'Twos not: the moment was Ones\'');
  assert.deepEqual(momentsOf(sim.world).map((e) => e.group), ['Ones']);
  // (an emit of the same name from a world event without a group is still everyone's)
  sim.world.events.push({ type: 'groupArrived', time: sim.world.time });
  run(sim, 0.5);
  assert.equal(g2.run.stage, 'b');
});

test('a breach act of a squad with no room on its grid, or a team gone in without a bang: doorBreached (bang false), then groupArrived', () => {
  const flow = {
    version: 1,
    start: 'go',
    stages: [
      { id: 'go', rules: [{ id: 'b', on: { start: true }, do: [{ breach: 'nearest' }] }, { id: 'l1', on: { event: 'doorBreached' }, do: [{ stage: 'in' }] }] },
      { id: 'in', rules: [{ id: 'l2', on: { event: 'groupArrived' }, do: [{ stage: 'there' }] }] },
      { id: 'there', rules: [] },
    ],
  };
  const men = [{ name: 'CMD', p: [0, 0, 0], yaw: 0, health: 100, group: 'Team', squad: 'CMD', unit: 'Bravo', side: 'red', state: 'patrol' }];
  // (a squad stub whose grid has one room: the driver moves them there; its arrival told by the drill's callback)
  const room = { key: 'r1', c: [6, 0, 0], n: 40 };
  const sq = {
    unit: 'Bravo', blocked: true, roomOf: [0], rooms: [room], cellOf: () => -1, members: () => men,
    route: (a, b) => [b.slice()], nearestFree: () => -1,
    applyOrder() {},
  };
  const sim = fakeSim({ world: { enemies: men, props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Team', flow } }] }, squadMap: new Map([['Bravo', sq]]) });
  run(sim, 0.5);
  assert.equal(sq.flowBreach?.group, 'Team', 'the breach given to the squad');
  assert.equal(sq.flowBreach.room, 'r1');
  assert.ok(sq.clearing?.flowBreach, 'its fighting strategy waits meanwhile (as while clearing a building)');
  assert.equal(sq.holdOff, true);
  assert.equal(momentsOf(sim.world).length, 0);
  // (the team's drill callback: there, no breach told on the way: in without a bang)
  sq.groups.find((G) => G.flowBreach).then();
  run(sim, 0.5);
  const ev = momentsOf(sim.world, 'Team');
  assert.deepEqual(ev.map((e) => e.type), ['doorBreached', 'groupArrived']);
  assert.equal(ev[0].bang, false);
  assert.deepEqual(ev[1].at, room.c);
  assert.equal(groupFlowsOf(sim.world)[0].run.stage, 'there');
});

test('a squad\'s room breach told whenever it sends the group\'s men in; one before the group was looked at, not', () => {
  const men = [{ name: 'CMD', p: [0, 0, 0], yaw: 0, health: 100, group: 'Team', squad: 'CMD', unit: 'Bravo', side: 'red', state: 'patrol' }];
  const flow = { version: 1, start: 's', stages: [{ id: 's', rules: [{ id: 'own', on: { start: true }, do: [{ behave: 'layers' }] }, { id: 'l', on: { event: 'doorBreached' }, do: [{ stage: 't' }] }] }, { id: 't', rules: [] }] };
  const sq = { unit: 'Bravo', breached: { n: 3, men, room: 'old', door: [1, 0, 1] }, applyOrder() {} };
  const sim = fakeSim({ world: { enemies: men, props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Team', flow } }] }, squadMap: new Map([['Bravo', sq]]) });
  run(sim, 1);
  assert.equal(momentsOf(sim.world).length, 0, 'the old breach not told');
  sq.breached = { n: 4, men: [{ other: true }], room: 'r2', door: [2, 0, 2] };
  run(sim, 0.5);
  assert.equal(momentsOf(sim.world).length, 0, 'another team\'s breach: not this group\'s');
  sq.breached = { n: 5, men, room: 'r3', door: [3, 0, 3] };
  run(sim, 0.5);
  const ev = momentsOf(sim.world, 'Team');
  assert.deepEqual(ev.map((e) => [e.type, e.door, e.bang]), [['doorBreached', 'r3', true]]);
  assert.deepEqual(ev[0].p, [3, 0, 3]);
  assert.equal(groupFlowsOf(sim.world)[0].run.stage, 't');
});

test('the squad driver: the breach\'s room chosen; two groups in one squad, one\'s own behaviour leaves the other\'s order', () => {
  const R = [
    { key: 'a', c: [0, 0, 10] },
    { key: 'b', c: [20, 0, 0] },
  ];
  const sq = { rooms: R, roomOf: [0, 1], cellOf: (x) => (x > 10 ? 1 : 0) };
  assert.equal(breachRoomOf(sq, { door: 'b' }, [0, 0, 0]).key, 'b', 'a room key named');
  assert.equal(breachRoomOf(sq, { door: 'nearest', at: [19, 0, 1] }, [0, 0, 0]).key, 'b', 'the room at its point');
  assert.equal(breachRoomOf(sq, { door: 'nearest' }, [0, 0, 0]).key, 'b', 'the nearest not the one they are in');
  assert.equal(breachRoomOf({ rooms: [] }, { door: 'nearest' }, [0, 0, 0]), null);
  const team = { goal: null, holdOff: false, phase: 'hold', assigned: true, applyOrder() {} };
  driveSquad(team, { kind: 'move', to: [5, 0, 6] }, { name: 'Rescue team' });
  driveSquad(team, { kind: 'behave' }, { name: 'Casualty' });
  assert.deepEqual(team.goal, [5, 0, 6], 'the casualty\'s own behaviour leaves the rescue team\'s move');
  assert.equal(team.flowGroup?.name, 'Rescue team');
  driveSquad(team, { kind: 'behave' }, { name: 'Rescue team' });
  assert.equal(team.goal, null, 'its own group lets it go');
});

/* ---------------- the scene: the rescue team's route as stages of moves; its breach given ---------------- */

/** rescueTeam played headless (seeded) with the rescue team's graph set to flow; each(sim, t) every 0.5 s. */
async function playRescue(flow, secs, each) {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { diskScene } = await import('../src/files/sceneKeys.js');
  const { seedRandom } = await import('../src/sim/rng.js');
  const r = seedRandom(7);
  try {
    const scene = JSON.parse(JSON.stringify(diskScene('rescueTeam')));
    const groups = [];
    const walk = (x) => {
      if (Array.isArray(x)) return void x.forEach(walk);
      if (!x || typeof x !== 'object') return;
      if (x.type === 'agentGroup' && x.params?.def) groups.push(x);
      for (const k of Object.keys(x)) if (x[k] && typeof x[k] === 'object') walk(x[k]);
    };
    walk(scene);
    const team = groups.find((o) => o.params.def.name === 'Rescue team');
    assert.ok(team && groups.some((o) => o.params.def.name === 'Casualty'), 'the scene\'s two groups');
    team.params.def.behaviour.graph = flow;
    const sim = createSimulation({ ...scene, noFire: true });
    for (let k = 1; k <= Math.round(secs / 0.05); k++) {
      sim.step(0.05);
      if (k % 10 === 0) each?.(sim, k * 0.05);
    }
    return sim;
  } finally {
    r.restore();
  }
}
/** The retreat put to the graph (play.retreatStage): a stage of that id no link reaches, so the squad holds on. */
const RETREAT = { id: 'retreat', name: 'Retreat', rules: [{ id: 'r', on: { start: true }, do: [{ behave: 'layers' }] }] };

test('rescueTeam: the rescue team\'s route drawn as stages of moves, each stage on its groupArrived (35 s)', async () => {
  const flow = {
    version: 1,
    start: 'yard',
    stages: [
      { id: 'yard', name: 'To the yard', rules: [{ id: 'm1', on: { start: true }, do: [{ move: 'point', at: [-2, -8], run: true }] }, { id: 'l1', on: { event: 'groupArrived' }, do: [{ stage: 'side' }] }] },
      { id: 'side', name: 'Round the side', rules: [{ id: 'm2', on: { start: true }, do: [{ move: 'point', at: [8, -6] }] }, { id: 'l2', on: { event: 'groupArrived' }, do: [{ stage: 'wait' }] }] },
      { id: 'wait', name: 'Wait there', rules: [{ id: 'h', on: { start: true }, do: [{ hold: true }] }] },
      RETREAT,
    ],
  };
  assert.deepEqual(validateFlow(flow), []);
  const stages = [];
  const sim = await playRescue(flow, 35, (s) => {
    const g = groupFlowsOf(s.world).find((q) => q.name === 'Rescue team');
    if (g && stages[stages.length - 1] !== g.run.stage) stages.push(g.run.stage);
  });
  assert.deepEqual(stages, ['yard', 'side', 'wait'], 'the route\'s stages in order');
  const ev = momentsOf(sim.world);
  assert.deepEqual(ev.filter((e) => e.type === 'groupArrived').map((e) => e.group), ['Rescue team', 'Rescue team'], 'groupArrived at each point, once, the rescue team\'s');
  const g = groupFlowsOf(sim.world).find((q) => q.name === 'Rescue team');
  const at = ev.filter((e) => e.type === 'groupArrived').map((e) => [Math.round(e.at[0] - g.origin[0]), Math.round(e.at[2] - g.origin[2])]);
  assert.deepEqual(at, [[-2, -8], [8, -6]], 'the points round where the group was placed');
  assert.equal(groupFlowsOf(sim.world).find((q) => q.name === 'Casualty').run.stage, 'hold', 'the casualty\'s own graph untouched by them');
});

test('rescueTeam: a breach act moves the rescue team as one to the casualty\'s room, its strategy waiting; a hold lets it go (13 s)', async () => {
  const flow = {
    version: 1,
    start: 'go',
    stages: [
      { id: 'go', name: 'Breach the casualty\'s room', rules: [{ id: 'b', on: { start: true }, do: [{ breach: 'nearest', at: [-2, -16] }] }, { id: 'stop', on: { after: 10 }, do: [{ stage: 'hold' }] }] },
      { id: 'hold', name: 'Hold', rules: [{ id: 'h', on: { start: true }, do: [{ hold: true }] }] },
      RETREAT,
    ],
  };
  assert.deepEqual(validateFlow(flow), []);
  let given = null, start = null, last = null, released = null;
  await playRescue(flow, 13, (s, t) => {
    const sq = s.squadMap.get('Alpha');
    const g = groupFlowsOf(s.world).find((q) => q.name === 'Rescue team');
    const C = (L) => L.reduce((a, m) => [a[0] + m.p[0] / L.length, a[1] + m.p[2] / L.length], [0, 0]);
    if (t <= 0.5) start = C(g.men);
    if (t > 1 && t < 5 && !given && sq.flowBreach) given = { B: { ...sq.flowBreach }, grouped: sq.groups?.some((G) => G.flowBreach && g.men.every((m) => G.men.includes(m))), clearing: !!sq.clearing?.flowBreach, retreating: !!sq.retreating };
    if (t > 9 && t < 9.6) last = C(g.men);
    if (t > 11.5) released = { B: sq.flowBreach, clearing: sq.clearing, grouped: sq.groups?.some((G) => G.flowBreach), stage: g.run.stage };
  });
  assert.ok(given, 'the breach given to the squad');
  assert.equal(given.B.group, 'Rescue team');
  assert.ok(given.grouped, 'the rescue team\'s men moved as one (the casualty not among them)');
  assert.ok(given.clearing && !given.retreating, 'its strategy waiting, no retreat');
  assert.ok(Math.hypot(given.B.at[0] - 24, given.B.at[2] - 29) < 3, 'the room at its point: the casualty\'s');
  const d0 = Math.hypot(start[0] - given.B.at[0], start[1] - given.B.at[2]), d1 = Math.hypot(last[0] - given.B.at[0], last[1] - given.B.at[2]);
  assert.ok(d1 < d0 - 3, `towards the room (${d0.toFixed(1)} → ${d1.toFixed(1)} m)`);
  assert.equal(released.stage, 'hold');
  assert.ok(!released.B && !released.clearing && !released.grouped, 'the hold lets the drill go');
});

/* ---------------- the layering, the numbers ---------------- */

test('layering: sim/groupFlows.js still imports nothing of ai/; the numbers in groupFlow.json play.moments; the breach told by tactics.js', () => {
  const imp = [...src('sim/groupFlows.js').matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  for (const p of imp) assert.ok(p.startsWith('./') || p.startsWith('../files/'), p);
  for (const k of ['coverShare', 'coverNear', 'arrived', 'arrivedNear']) assert.ok(Number.isFinite(M[k]), k);
  assert.deepEqual(M.types, MOMENTS);
  assert.match(src('ai/tactics.js'), /sq\.breached = \{ n: \(sq\.breached\?\.n \?\? 0\) \+ 1/);
  assert.match(src('ai/groupFlowPlay.js'), /if \(D\.kind === 'breach'\) return breachRoom\(sq, D, g\);/);
});
