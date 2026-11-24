// Marking a target with a laser and calling it in (ai/laserMark.js over ai/fireSupport.js): the
// beam from the man's eye to the dot on the target, the call with its grid and what it is, the
// strike on the marked point; the dot (and the strike) following a target that moves; the mark
// off, and the mission called off, when the marker is hit or loses his line of sight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markTarget, designate, stepLaserMarks, describeTarget, canMark, LASER } from '../src/ai/laserMark.js';
import { stepSupport, requestSupport, gridRef } from '../src/ai/fireSupport.js';

/** A team (a stand-in for ai/squad.js: what the fire support and the mark read of it). `wall`: a wall that blocks sight between x < wall and x > wall for z > 60. */
function setup({ kind = 'jet', eta = 6, blocked = () => false, extra = {} } = {}) {
  const said = [];
  const marker = { p: [20, 0, 50], side: 'blue', health: 100, kit: { radio: 'handheld' }, squad: 'CMD' };
  const mate = { p: [18, 0, 52], side: 'blue', health: 100, kit: { radio: 'handheld' }, squad: 'R1' };
  const enemy = { p: [140, 0, 50], side: 'red', health: 100, name: 'r1' };
  const men = [marker, mate];
  const sq = {
    unit: 'Alpha', side: 'blue', time: 0, radioQueue: [], said,
    host: { side: 'blue', peers: () => [sq], supportEta: { [kind]: eta }, sightLine: (a, b) => ({ clear: !blocked(a, b), trans: 1 }), ...extra },
    members: () => men, alive: () => true, radioMan: () => marker, say: (m, text, k) => said.push({ m, text, kind: k }),
  };
  const w = { time: 0, events: [], projectiles: [], enemies: [...men, enemy], helis: kind === 'heli' ? [{ ai: { side: 'blue', p: [0, 40, 50] } }] : [], commandPost: null };
  const fired = [];
  const sim = { world: w, fireRocket: (from, vel) => (w.projectiles.push({ type: 'rocket', p: from.slice(), v: vel.slice() }), fired.push({ t: w.time })) };
  const run = (secs, each) => {
    for (let k = 0; k < secs * 20; k++) {
      w.time += 0.05;
      sq.time = w.time;
      each?.(w.time);
      stepSupport(sim, 0.05);
    }
  };
  return { sim, w, sq, marker, mate, enemy, said, fired, run };
}
/** Where a rocket fired with no motor comes down (x, z at height y). */
function landing(g, y = 0) {
  const [vx, vy, vz] = g.v;
  const t = (vy + Math.sqrt(vy * vy + 2 * 9.81 * (g.p[1] - y))) / 9.81;
  return [g.p[0] + vx * t, y, g.p[2] + vz * t];
}

test('a man marks a target: the beam from his eye to a dot on it, called in with its grid and what it is; the strike comes in on the marked point', () => {
  const { sim, w, sq, marker, enemy, said, fired, run } = setup();
  assert.ok(canMark(marker));
  assert.equal(describeTarget(sim, sq, enemy), 'one man, static');
  const D = markTarget(sim, sq, marker, enemy, { kind: 'jet' });
  assert.ok(D && D.on, 'the mark is on');
  assert.ok(w.lasers.includes(D), 'drawn (w.lasers)');
  assert.deepEqual(D.from, [20, LASER.eye, 50], 'the beam from his eye');
  assert.ok(Math.hypot(D.to[0] - 140, D.to[2] - 50) < 0.01 && D.to[1] > 0.8 && D.to[1] < 1.5, 'the dot on the target\'s body');
  assert.equal(marker.marking, D);
  const call = said.find((s) => s.kind === 'order');
  assert.equal(call.text, `Command, Alpha: request air strike, grid ${gridRef(enemy.p)}, one man, static, laser on, danger close 70 metres`);
  assert.equal(call.m, marker, 'he calls it himself');
  assert.ok(D.mission && D.mission.laser === D && D.mission.mark === 'laser');
  assert.ok(w.events.some((e) => e.type === 'laserOn') && w.events.some((e) => e.type === 'supportRequested' && e.mark === 'laser'));
  run(12);
  assert.equal(fired.length, 4, 'the jet\'s four rockets');
  for (const g of w.projectiles) {
    const L = landing(g);
    assert.ok(Math.hypot(L[0] - 140, L[2] - 50) < 5, `on the marked point (${L.map((v) => v.toFixed(0))})`);
  }
  run(LASER.after + 1);
  assert.ok(!D.on && D.why === 'struck', 'the mark comes off after the strike');
  assert.equal(marker.marking, null);
  assert.ok(!w.events.some((e) => e.type === 'supportAborted'));
});

test('the target moves while it is marked: the dot goes with it, and the strike lands where it is when it comes in, not where it was called', () => {
  const { sim, w, sq, marker, enemy, run } = setup({ eta: 8 });
  const D = markTarget(sim, sq, marker, enemy, { kind: 'jet' });
  const called = D.mission.p.slice();
  // he runs off north-east at 4 m/s until the strike
  run(8.3, () => {
    if (w.projectiles.length) return;
    enemy.p[0] += 4 * 0.05 * 0.8;
    enemy.p[2] += 4 * 0.05 * 0.6;
    enemy.moving = true;
  });
  const moved = Math.hypot(enemy.p[0] - called[0], enemy.p[2] - called[2]);
  assert.ok(moved > 25, `he has moved ${moved.toFixed(0)} m`);
  assert.ok(Math.hypot(D.to[0] - enemy.p[0], D.to[2] - enemy.p[2]) < 0.3, 'the dot is on him still');
  assert.ok(Math.hypot(D.mission.p[0] - enemy.p[0], D.mission.p[2] - enemy.p[2]) < 0.3, 'the mission is laid on the dot');
  assert.ok(w.projectiles.length > 0, 'the strike has begun');
  for (const g of w.projectiles) {
    const L = landing(g);
    assert.ok(Math.hypot(L[0] - enemy.p[0], L[2] - enemy.p[2]) < 6, 'the rockets come down where he is now');
    assert.ok(Math.hypot(L[0] - called[0], L[2] - called[2]) > 15, 'not where he was when it was called');
  }
  assert.equal(describeTarget(sim, sq, enemy), 'one man, moving');
});

test('the marker is hit: the mark is off and the strike is called off', () => {
  const { sim, w, sq, marker, enemy, said, fired, run } = setup({ eta: 8 });
  const D = markTarget(sim, sq, marker, enemy, { kind: 'jet' });
  run(3);
  assert.ok(D.on);
  marker.wounds = { armR: 1 }; // a round through his arm
  marker.lastHitT = w.time;
  run(0.2);
  assert.ok(!D.on && D.why === 'marker hit', D.why);
  assert.ok(D.until <= w.time, 'the beam is gone');
  const ab = w.events.find((e) => e.type === 'supportAborted');
  assert.ok(ab && ab.why === 'marker hit', 'the mission called off');
  assert.ok(said.some((s) => /check fire, check fire, mark is off$/.test(s.text)), '"check fire" on the radio');
  run(12);
  assert.equal(fired.length, 0, 'nothing was fired');
  assert.equal(w.fireMissions.length, 0);
  // killed: the same
  const B = setup({ eta: 8 });
  const D2 = markTarget(B.sim, B.sq, B.marker, B.enemy, { kind: 'jet' });
  B.run(1);
  B.marker.dead = true;
  B.run(10);
  assert.ok(!D2.on && D2.why === 'marker down' && B.fired.length === 0);
});

test('the line of sight lost (the target goes behind a wall): the mark holds a moment on where it was last seen, then is off, and the strike with it; a glimpse lost and found again keeps it', () => {
  // a wall: no sight to anything at z > 60
  const { sim, w, sq, marker, enemy, fired, run } = setup({ eta: 10, blocked: (a, b) => b[2] > 60 });
  const D = markTarget(sim, sq, marker, enemy, { kind: 'jet' });
  // behind the wall for half a second, then out again: kept
  enemy.p[2] = 62;
  run(0.5);
  assert.ok(D.on, 'a moment out of sight: still on');
  assert.ok(Math.abs(D.to[2] - 50) < 0.01, 'the dot stays where he was last seen');
  enemy.p[2] = 55;
  run(0.5);
  assert.ok(D.on && Math.abs(D.to[2] - 55) < 0.01, 'on him again');
  // behind it for good
  enemy.p[2] = 64;
  run(LASER.lost + 0.3);
  assert.ok(!D.on && D.why === 'lost line of sight', D.why);
  assert.ok(w.events.some((e) => e.type === 'supportAborted' && e.why === 'lost line of sight'));
  run(12);
  assert.equal(fired.length, 0, 'no strike');
  // no line of sight to begin with: he cannot mark it
  assert.equal(designate(sim, sq, marker, enemy), null);
});

test('the squad\'s own call (requestSupport, out of throwing range): a laser on the nearest enemy to the point; a man without a designator, or of an age before radio, gives a grid only', () => {
  const A = setup({ kind: 'heli', eta: 4 });
  const M = requestSupport(A.sim, A.sq, [139, 0, 51], 'heli');
  assert.equal(M.mark, 'laser');
  assert.ok(M.laser?.on && M.laser.target === A.enemy, 'held on the enemy by the point');
  assert.match(A.said.find((s) => s.kind === 'order').text, /^Command, Alpha: request gun run, grid \d{4} \d{4}, laser on, danger close 30 metres$/);
  A.enemy.p[0] += 20;
  A.run(5);
  assert.ok(A.fired.length > 0);
  assert.ok(Math.abs(M.p[0] - A.enemy.p[0]) < 0.3, 'the mission followed him');
  const B = setup({ kind: 'heli' });
  B.marker.kit.laser = false;
  assert.ok(!canMark(B.marker));
  const M2 = requestSupport(B.sim, B.sq, [139, 0, 51], 'heli');
  assert.equal(M2.mark, 'grid');
  assert.ok(!B.w.laserMarks?.length);
  assert.ok(!canMark({ p: [0, 0, 0], outfit: { id: 'pirate' } }), 'a pirate has none');
  // a sniper is tasked directly, with what the target is
  const C = setup({ kind: 'sniper', eta: 2 });
  const sn = { p: [60, 0, 90], side: 'blue', health: 100, sniper: true };
  C.w.enemies.push(sn);
  const D = markTarget(C.sim, C.sq, C.marker, C.enemy);
  assert.equal(D.mission.kind, 'sniper', 'the unit at hand');
  assert.match(C.said.find((s) => s.kind === 'order').text, /^Hawk, Alpha: overwatch shot, grid \d{4} \d{4}, one man, static, laser on$/);
  void stepLaserMarks;
});
