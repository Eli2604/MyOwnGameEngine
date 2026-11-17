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
  let t = 0;
  while (t < 40 && !men.every((m) => !m.onRock && m.p[1] > top[1] - 0.3)) {
    run(0.5);
    t += 0.5;
    const on = men.filter((m) => m.onRock);
    if (on.length === 2 && on[0].onRock.lane === on[1].onRock.lane && Math.abs(on[0].onRock.cl.com[1] - on[1].onRock.cl.com[1]) < 0.8) together = true;
    for (const m of on) {
      const P = m.onRock.pose;
      assert.ok(P.hands.L || P.hands.R, 'a hand on the rock');
      assert.ok(Math.abs(m.p[1] - (P.hips[1] - 0.97)) < 1e-6, 'his place: under his hips');
    }
  }
  assert.ok(!together, 'not two on the same holds');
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
