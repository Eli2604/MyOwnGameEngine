// "This way is blocked" (ai/blockedWay.js): a man who finds his way closed (a locked door, fire,
// rubble, a drop without a rope) calls it on the radio (or shouts it, in a place before radio),
// the place is marked for the squad's path-finding for a time, the friendly teams that hear it get
// the mark, and whoever was going that way goes round.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SquadAI } from '../src/ai/squad.js';
import { reportBlocked, banMask, isBlocked, BLOCK } from '../src/ai/blockedWay.js';

function seeded(seed = 7) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
/**
 * A yard cut in two by a wall along x = 10 (2.5 m high) with two doorways: A at z 4..6 and B at
 * z 14..16. A team of four on the west side by doorway A, going to the east side. `shut`: doorway
 * A's door closed and locked (solid, and the host says so); `fire`: a fire in doorway A.
 */
function yard({ era = null, outfit = null, radios = true } = {}) {
  const S = { shut: false, fire: false };
  const inA = (z) => z > 4 && z < 6, inB = (z) => z > 14 && z < 16;
  const solid = (x, y, z) => y < 0 || (x >= 10 && x <= 10.6 && y < 2.5 && !inB(z) && (!inA(z) || S.shut));
  const world = { enemies: [], events: [], noises: [], ropes: [], time: 0 };
  const log = { radio: [], shouts: [] };
  const squads = [];
  const team = (unit, at) => {
    const men = [['R1', 0, 0], ['CMD', -0.8, 0.7], ['MG', -1.2, -0.7], ['R2', -1.8, 0.2]].map(([squad, dx, dz]) => ({ p: [at[0] + dx, 0, at[1] + dz], yaw: Math.PI / 2, health: 100, squad, unit, side: 'blue', skill: 'regular', ...(outfit ? { outfit: { id: outfit } } : {}), ...(radios ? {} : { radioBroken: true }) }));
    world.enemies.push(...men);
    const s = new SquadAI({
      unit,
      side: 'blue',
      world,
      members: () => world.enemies,
      solid,
      floor: () => 0,
      bounds: [0.5, 0.5, 23.5, 19.5],
      threat: [21, 0, 5],
      hostiles: () => [],
      lineOfSight: () => true,
      visibility: () => 200,
      rand: seeded(),
      now: () => world.time,
      era: () => era,
      peers: () => squads,
      radio: (m, text, kind) => log.radio.push({ unit, m, text, kind, t: world.time }),
      shout: (m, text) => log.shouts.push({ unit, m, text, t: world.time }),
      fire: () => {},
      doorAhead: (p, q) => (S.shut && Math.min(p[0], q[0]) < 10.6 && Math.max(p[0], q[0]) > 9.6 && inA(q[2]) ? { locked: true, center: [10.3, 1, 5] } : null),
      hazard: (x, y, z) => (S.fire && Math.hypot(x - 10.3, z - 5) < 2.2 ? 3 : 0),
    });
    s.useStrategy = false;
    s.on = true;
    s.phase = 'hold';
    squads.push(s);
    return { s, men };
  };
  const dt = 1 / 30;
  const run = (secs, each) => {
    for (let k = 0; k < secs / dt; k++) {
      world.time += dt;
      for (const s of squads) s.step(dt);
      if (each?.(world.time) === true) return;
    }
  };
  return { S, world, log, team, run, squads };
}
/** Send every man of a team through to the east side (routed now: through doorway A, the near one). */
function goEast(T) {
  T.men.forEach((m, k) => T.s.follow(m, T.s.route(m.p, [18, 0, 4 + k * 0.7], m), 'run'));
}
const throughA = (m) => m.p[0] > 9.9 && m.p[0] < 10.7 && m.p[2] > 4 && m.p[2] < 6;

test('a locked door on the way: the first man there calls it on the radio with its grid, the doorway is marked, and the whole team goes round by the other one', () => {
  const Y = yard();
  const A = Y.team('Alpha', [5, 5]);
  goEast(A);
  // their ways lead through doorway A
  assert.ok(A.men.every((m) => m.path.every((q) => q[2] < 9)), 'routed through the near doorway');
  Y.S.shut = true; // the door is shut and locked before they get there
  let inDoor = 0, viaB = new Set(), calledAt = null;
  Y.run(40, (t) => {
    for (const m of A.men) {
      if (throughA(m)) inDoor++;
      if (m.p[0] > 9.9 && m.p[0] < 10.7 && m.p[2] > 14 && m.p[2] < 16) viaB.add(m);
    }
    if (!calledAt && Y.log.radio.some((r) => r.kind === 'blocked')) calledAt = t;
    // (the team with nowhere to go: sent on again to where they were going, as their leader would)
    if (calledAt && t > calledAt + 0.5) for (const [k, m] of A.men.entries()) if (!m.path && m.p[0] < 10 && !m.sentOn) (m.sentOn = true), A.s.follow(m, A.s.route(m.p, [18, 0, 4 + k * 0.7], m), 'run');
  });
  const call = Y.log.radio.find((r) => r.kind === 'blocked');
  assert.ok(call, 'called on the radio');
  assert.match(call.text, /^Alpha, .+: way blocked, grid 0010 0005, locked door, going round$/);
  assert.ok(calledAt < 6, `as soon as he was at it (${calledAt?.toFixed(1)} s)`);
  assert.equal(Y.log.radio.filter((r) => r.kind === 'blocked').length, 1, 'once: the others do not call the same door');
  assert.equal(inDoor, 0, 'nobody went through the shut door');
  assert.equal(A.s.blockedWays.length, 1);
  assert.equal(A.s.blockedWays[0].why, 'locked door');
  assert.ok(isBlocked(A.s, [10.3, 0, 5]) && !isBlocked(A.s, [10.3, 0, 15]), 'the doorway marked, the other one not');
  assert.equal(viaB.size, 4, `all four went round by the other doorway (${viaB.size})`);
  for (const m of A.men) assert.ok(m.p[0] > 15, `${m.squad} got to the east side (x ${m.p[0].toFixed(1)})`);
  assert.ok(Y.world.events.some((e) => e.type === 'wayBlocked' && e.why === 'locked door' && e.how === 'radio'));
});

test('the mark closes the grid there for a time: no route through it while it stands; when it runs out the way is open again', () => {
  const Y = yard();
  const A = Y.team('Alpha', [5, 5]);
  const [m] = A.men;
  // (its points are only the turns: where it crosses the wall's line)
  const through = (path) => {
    for (let i = 1, a = m.p; i <= path.length; a = path[i - 1], i++) {
      const b = path[i - 1];
      if ((a[0] - 10.3) * (b[0] - 10.3) > 0) continue;
      const z = a[2] + ((b[2] - a[2]) * (10.3 - a[0])) / (b[0] - a[0] || 1e-9);
      if (z > 4 && z < 6) return true;
    }
    return false;
  };
  assert.ok(through(A.s.route(m.p, [18, 0, 5], m)), 'the near doorway is the way');
  const B = reportBlocked(A.s, m, [10.3, 0, 5], 'rubble');
  assert.ok(B && B.until - B.t === BLOCK.ttl.rubble);
  assert.equal(reportBlocked(A.s, m, [10.6, 0, 5.4], 'rubble'), null, 'the same place again: no second call');
  const ban = banMask(A.s);
  assert.ok(ban && ban.some((v) => v), 'cells closed');
  const round = A.s.route(m.p, [18, 0, 5], m);
  assert.ok(!through(round) && round.some((q) => q[2] > 13), 'the route goes round by the far doorway');
  assert.match(Y.log.radio[0].text, /rubble across it/);
  Y.run(BLOCK.ttl.rubble + 1);
  assert.equal(A.s.blockedWays.length, 0, 'the mark has run out');
  assert.equal(banMask(A.s), null);
  assert.ok(through(A.s.route(m.p, [18, 0, 5], m)), 'the way is open again');
});

test('the friendly teams on the net get the mark and answer; their men heading that way are routed round too', () => {
  const Y = yard();
  const A = Y.team('Alpha', [5, 5]);
  const B = Y.team('Bravo', [4, 9]);
  goEast(B);
  assert.ok(B.men.every((m) => m.path.every((q) => q[2] < 12)), 'Bravo routed through the near doorway too');
  reportBlocked(A.s, A.men[0], [10.3, 0, 5], 'rubble');
  assert.equal(B.s.blockedWays?.length, 1, 'Bravo has the mark');
  assert.ok(B.s.blockedWays[0].heard);
  assert.ok(B.men.every((m) => m.path?.some((q) => q[2] > 13)), 'Bravo\'s men go round by the far doorway');
  Y.run(4);
  assert.ok(Y.log.radio.some((r) => r.unit === 'Bravo' && /copy Alpha, way blocked at 0010 0005/.test(r.text)), 'Bravo answers');
});

test('fire in the doorway: called as fire, a wider mark that stands a shorter while', () => {
  const Y = yard();
  const A = Y.team('Alpha', [5, 5]);
  goEast(A);
  Y.S.fire = true;
  let burnt = 0;
  Y.run(8, () => {
    for (const m of A.men) if (Math.hypot(m.p[0] - 10.3, m.p[2] - 5) < 1.5) burnt++;
  });
  const call = Y.log.radio.find((r) => r.kind === 'blocked');
  assert.ok(call && /fire, going round$/.test(call.text), call?.text);
  assert.equal(burnt, 0, 'nobody walked into it');
  const mark = A.s.blockedWays[0];
  assert.ok(mark.r > BLOCK.r['locked door'] && mark.until - mark.t < BLOCK.ttl['locked door']);
});

test('a place of an age before radio: he shouts it in his own words, and only a team within a shout hears', () => {
  const Y = yard({ era: 1780, outfit: 'sailor' });
  const A = Y.team('Alpha', [5, 5]);
  const near = Y.team('Bravo', [4, 9]);
  const far = Y.team('Charlie', [20, 18]);
  for (const m of far.men) m.p[0] += 60; // (well out of earshot)
  reportBlocked(A.s, A.men[0], [10.3, 0, 5], 'locked door');
  assert.equal(Y.log.radio.length, 0, 'no radio');
  assert.equal(Y.log.shouts[0].text, 'The door is barred! Go round!');
  assert.equal(near.s.blockedWays?.length, 1, 'the team within a shout has it');
  assert.ok(!far.s.blockedWays?.length, 'the team out of earshot has not');
  // a modern man whose set is shot shouts it too
  const Z = yard({ radios: false });
  const C = Z.team('Alpha', [5, 5]);
  reportBlocked(C.s, C.men[0], [10.3, 0, 5], 'fire');
  assert.equal(Z.log.radio.length, 0);
  assert.match(Z.log.shouts[0].text, /^Way blocked, fire! Go round!$/);
});

test('a drop with no rope in the team: called as a drop, and not walked off', () => {
  // a roof 9 m up (x < 12) and the ground beyond; nobody carries a rope
  const world = { enemies: [], events: [], noises: [], ropes: [], time: 0 };
  const solid = (x, y) => y < 0 || (x < 12 && y < 9);
  const men = [['R1', 9, 5], ['CMD', 8, 6]].map(([squad, x, z]) => ({ p: [x, 9, z], yaw: Math.PI / 2, health: 100, squad, unit: 'Alpha', side: 'blue', skill: 'regular', ropes: 0 }));
  world.enemies.push(...men);
  const radio = [];
  const s = new SquadAI({
    unit: 'Alpha', side: 'blue', world, members: () => world.enemies, solid, floor: (x, z, who) => (x < 12 && (who?.p[1] ?? 9) > 4.5 ? 9 : 0), bounds: [0.5, 0.5, 23.5, 11.5], threat: [20, 0, 5],
    hostiles: () => [], lineOfSight: () => true, visibility: () => 200, rand: seeded(), now: () => world.time, radio: (m, text, kind) => radio.push({ text, kind }), shout: () => {}, fire: () => {},
    rappel: () => 'cannot', ownMove: (m) => !!m.rope, ropeSim: { world, solid }, teamRope: false,
  });
  s.useStrategy = false;
  s.on = true;
  s.phase = 'hold';
  s.follow(men[0], [[18, 0, 5]], 'run');
  for (let k = 0; k < 8 * 30; k++) {
    world.time += 1 / 30;
    s.step(1 / 30);
  }
  const call = radio.find((r) => r.kind === 'blocked');
  assert.ok(call, 'called');
  assert.match(call.text, /a drop, no way down, going round$/);
  assert.ok(men[0].p[1] > 8.5 && men[0].p[0] < 12.2, 'he stayed up on the roof');
  assert.equal(s.blockedWays[0].why, 'gap');
});
