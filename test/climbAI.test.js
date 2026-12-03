import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { climbLanes, canClimb } from '../src/ai/climbAI.js';

/** A cliff 3.5 m high with room on its top, a fire team in front of it; the squad only moves its men (its orders are the test's). */
function crag() {
  const sim = createSimulation({
    world: { size: [16, 8, 22], h: 0.2, ground: 'grass' },
    objects: [
      { type: 'climbRock', params: { kind: 'cliff', width: 14, height: 3.5, depth: 4, grade: 'easy', seed: 4 }, x: 8, z: 10 },
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 1, threatX: 0, threatZ: -12 }, x: 8, z: 17 },
    ],
    noFire: true,
  });
  sim.step(sim.dt);
  const w = sim.world;
  const sq = sim.squads[0];
  const top = [8, w.climbRocks[0].origin[1] + 3.5, 8];
  sq.threat = top.slice();
  sq.step = function (dt) {
    this.time += dt;
    for (const m of this.members()) if (!m.dead) this.move(m, dt);
  };
  const send = (m) => {
    m.path = sq.route(m.p, top, m, { links: true });
    m.pathI = 0;
    m.moveMode = 'walk';
    return m.path;
  };
  const run = (t) => {
    const end = w.time + t;
    while (w.time < end) sim.step(sim.dt);
  };
  return { sim, w, sq, top, send, run };
}

test('the lanes up a rock: tried once, each with its moves and time', () => {
  const { w } = crag();
  const lanes = climbLanes(w.climbRocks[0]);
  assert.ok(lanes.filter((l) => l.ok).length >= 3, 'an easy face: several ways up');
  for (const l of lanes.filter((x) => x.ok)) assert.ok(l.moves > 2 && l.time > l.moves);
  assert.equal(climbLanes(w.climbRocks[0]), lanes, 'cached');
});

test('a man who has learnt it is routed up the face; he climbs it, one at a time up a lane, and walks on over the top', () => {
  const { w, send, run, top } = crag();
  const men = w.enemies;
  for (const m of men) assert.ok(send(m).some((q) => q.climb), `${m.squad}: by the climb`);
  let together = false;
  const planned = new Set();
  let t = 0;
  while (t < 40 && !men.every((m) => !m.onRock && m.p[1] > top[1] - 0.3)) {
    run(0.5);
    t += 0.5;
    const on = men.filter((m) => m.onRock);
    if (on.length === 2 && on[0].onRock.lane === on[1].onRock.lane && Math.abs(on[0].onRock.cl.com[1] - on[1].onRock.cl.com[1]) < 0.8) together = true;
    for (const m of on) {
      // (up the route he read at the foot: ai/climbPlan.js, as the crag's climbers)
      if (m.onRock.plan?.res?.ok) planned.add(m);
      const P = m.onRock.pose;
      assert.ok(P.hands.L || P.hands.R || P.topOut > 0.8, 'a hand on the rock (off it only standing up at the top)');
      assert.ok(Math.abs(m.p[1] - (P.hips[1] - 0.97)) < 1e-6, 'his place: under his hips');
    }
  }
  assert.ok(!together, 'not two on the same holds');
  assert.equal(planned.size, men.length, 'each up his planned route');
  run(5); // (on over the top)
  for (const m of men) {
    assert.ok(m.p[1] > top[1] - 0.3, `${m.squad} up on the top: y ${m.p[1].toFixed(2)}`);
    assert.ok(Math.hypot(m.p[0] - top[0], m.p[2] - top[2]) < 1.5, `and on to the point: ${m.p.map((v) => v.toFixed(1))}`);
  }
});

test('a man who cannot climb (not learnt it, or an arm hit) is not routed up it', () => {
  const { w, send } = crag();
  const [a, b] = w.enemies;
  a.skills = ['vault', 'roll'];
  assert.equal(canClimb(a), false);
  assert.ok(!send(a).some((q) => q.climb), 'round, or not at all');
  b.wounds = { armL: 1 };
  assert.equal(canClimb(b), false);
  assert.ok(!send(b).some((q) => q.climb));
});

test('the top rope: a fall caught (the slack and the stretch, a force a harness takes), hung on it, back on the rock', async () => {
  const { ropeCatch, anchorOf, ROPE } = await import('../src/ai/topRope.js');
  // (the catch itself: 6 m cliff, off at 3 m)
  const S = { h: 6, lean: 0 };
  const R = ropeCatch(anchorOf(S, 0), [0.3, 3, 0.3], { height: 6 });
  assert.ok(R.drop > ROPE.slack && R.drop < 2, `down ${R.drop.toFixed(2)} m`);
  assert.ok(R.force > 785 * 1.5 && R.force < 4000, `${(R.force / 1000).toFixed(1)} kN: well under what a rope or a harness takes`);
  assert.ok(Math.abs(R.hang[0]) < 1e-9 && R.hang[2] > 0.2, 'plumb under the anchor, off the face');
  // a climber in a scene on a roped rock: pushed off at 3 m, caught, hangs, gets back on and tops out
  const sim = createSimulation({ world: { size: [16, 9, 22], h: 0.2, ground: 'grass' }, objects: [
    { type: 'climbRock', params: { kind: 'cliff', width: 8, height: 6, depth: 4, grade: 'easy', seed: 4, topRope: 'top rope' }, x: 8, z: 10 },
    { type: 'climber', params: { level: 'regular', lane: 2 }, x: 8, z: 11.5 }], noFire: true });
  const w = sim.world;
  let off = null, low = Infinity, seen = new Set();
  for (let k = 0; k < 700; k++) {
    sim.step(sim.dt);
    const m = w.enemies[0], C = m.onRock;
    if (C && !off && C.cl.com[1] > 3) {
      C.cl.falling = true;
      off = m.p[1];
    }
    if (off != null) {
      low = Math.min(low, m.p[1]);
      seen.add(C?.fall?.caught ? 'hanging' : C?.fall ? 'falling' : C ? 'climbing' : m.climber.state);
      assert.ok(!m.limp, 'never limp: the rope has him');
    }
    if (off != null && m.climber.state === 'top') break;
  }
  const m = w.enemies[0];
  assert.ok(off != null, 'he came off');
  assert.ok(seen.has('hanging') && m.ropeCatch, 'caught on the rope');
  assert.ok(off - low > 0.3 && off - low < 2.5 && low > 0.3, `a short fall (${(off - low).toFixed(2)} m), not to the ground`);
  assert.equal(m.climber.state, 'top', 'back on and up it');
  assert.equal(m.health ?? 100, 100, 'unhurt');
});

test('the high ground: a squad with climbers takes the top of a rock that looks down on the enemy (its climbers up a lane, the rest the base of fire)', async () => {
  const { assess, choose, apply, stepStrategy, STRATEGIES } = await import('../src/ai/strategy.js');
  const sim = createSimulation({ world: { size: [24, 8, 30], h: 0.2, ground: 'grass' }, noFire: true, objects: [
    { type: 'climbRock', params: { kind: 'cliff', width: 10, height: 3.5, depth: 5, grade: 'easy', seed: 4 }, x: 12, z: 14 },
    { type: 'squad', params: { unit: 'Alpha', side: 'blue', threatX: 0, threatZ: -12 }, x: 12, z: 22 }] });
  sim.step(sim.dt);
  const w = sim.world, sq = sim.squads[0];
  // the enemy behind the rock, out of their sight down here, in sight from its top
  const T = [12, 0.2, 3];
  sq.threat = T.slice();
  sq.contacted = true;
  const a = assess(sq);
  assert.ok(a.height?.ok && a.height.climb, 'a way up the rock (by a climb)');
  assert.ok(a.height.to[1] > 3, 'onto its top');
  const s = choose(sq, a);
  assert.equal(s.kind, 'highGround', `${s.kind}: ${s.why}`);
  assert.ok(STRATEGIES.highGround);
  apply(sq, s, a, true);
  const climbers = sq.strategy.climbers;
  assert.ok(climbers.length >= 1 && climbers.every((m) => m.squad === 'CMD' || m.squad === 'R1'), 'team A climbs');
  sq.step = function (dt) {
    this.time += dt;
    stepStrategy(this, dt);
    for (const m of this.members()) if (!m.dead) this.move(m, dt);
  };
  let climbed = false;
  for (let t = 0; t < 60 && sq.strategy.phase === 'move'; t++) {
    const end = w.time + 1;
    while (w.time < end) sim.step(sim.dt);
    climbed ||= climbers.some((m) => m.onRock);
  }
  assert.ok(climbed, 'up the face');
  assert.equal(sq.strategy.phase, 'overwatch', 'on top: overwatch');
  for (const m of climbers) assert.ok(m.p[1] > 3, `${m.squad} on the top (${m.p[1].toFixed(2)})`);
  assert.ok(sq.members().filter((m) => !climbers.includes(m)).every((m) => m.p[1] < 1), 'the others below');
});
