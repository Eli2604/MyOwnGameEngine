import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rockSpec, extractHolds, faceFrame } from '../src/models/climbRock.js';
import { startHolds, contactOf, bodyPosition, newClimber, LIMBS, BODY } from '../src/ai/climb.js';
import { gripFor, handFrame, footFrame, supportOf, moveKind, REACH, LEG_SHARE } from '../src/ai/climbTech.js';
import { planRoute, breakHold } from '../src/ai/climbPlan.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { routeStances, ghostSteps } from '../src/render/climbRoute.js';

const UP = [0, 1, 0];
const hold = (kind, p, n = UP, o = {}) => ({ kind, p, n, foot: n[1] > 0.5, quality: 0.8, size: 0.12, depth: 0.02, ...o });
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the grip is chosen by the hold, which way it faces and his skill; the palm turned into the hold', () => {
  const F = faceFrame(0);
  const com = [0, 1.1, 0.3];
  assert.equal(gripFor(hold('jug', [0, 2, 0]), 'handL', com, { level: 'regular' }), 'jug');
  // an edge: a beginner's open hand, a half crimp, a strong climber's full crimp on a small one or at the crux
  assert.equal(gripFor(hold('crimp', [0, 2, 0]), 'handL', com, { level: 'novice' }), 'openHand');
  assert.equal(gripFor(hold('crimp', [0, 2, 0]), 'handL', com, { level: 'regular' }), 'halfCrimp');
  assert.equal(gripFor(hold('crimp', [0, 2, 0], UP, { depth: 0.012 }), 'handL', com, { level: 'elite' }), 'fullCrimp');
  assert.equal(gripFor(hold('crimp', [0, 2, 0]), 'handL', com, { level: 'elite', crux: true }), 'fullCrimp');
  assert.equal(gripFor(hold('sloper', [0, 2, 0]), 'handL', com), 'sloper');
  assert.equal(gripFor(hold('pinch', [0, 2, 0]), 'handL', com), 'pinch');
  assert.equal(gripFor(hold('pocket', [0, 2, 0], UP, { size: 0.04 }), 'handL', com), 'pocket2');
  assert.equal(gripFor(hold('undercling', [0, 1.6, 0], [0, -1, 0]), 'handL', com), 'undercling');
  assert.equal(gripFor(hold('crack', [0, 2, 0]), 'handL', com), 'jam');
  // a vertical edge on his left: facing away from him a side-pull (he leans away), facing him a gaston
  assert.equal(gripFor(hold('sidepull', [-0.4, 1.9, 0], [-1, 0, 0]), 'handL', com), 'sidepull');
  assert.equal(gripFor(hold('sidepull', [-0.4, 1.9, 0], [1, 0, 0]), 'handL', com), 'gaston');
  for (const [g, h] of [['sloper', hold('sloper', [0, 2, 0], [0, 0.7, 0.7])], ['undercling', hold('undercling', [0, 2, 0], [0, -1, 0])], ['sidepull', hold('sidepull', [-0.4, 2, 0], [-1, 0, 0])], ['gaston', hold('sidepull', [-0.4, 2, 0], [1, 0, 0])], ['halfCrimp', hold('crimp', [0, 2, 0])]]) {
    const fr = handFrame(g, h, F, 'handL');
    assert.ok(Math.abs(dot(fr.palm, fr.fingers)) < 1e-6 && Math.abs(Math.hypot(...fr.palm) - 1) < 1e-6, `${g}: a frame`);
    // (the palm into what it holds: against the hold's push, or the wall's)
    assert.ok(dot(fr.palm, h.n) < -0.2 || dot(fr.palm, F.N) < -0.5, `${g}: palm into the hold (${fr.palm.map((v) => v.toFixed(2))})`);
  }
  // an undercling palm up, a gaston's palm out away from him
  assert.ok(handFrame('undercling', hold('undercling', [0, 2, 0], [0, -1, 0]), F, 'handL').palm[1] > 0.7);
  assert.ok(handFrame('gaston', hold('sidepull', [-0.4, 2, 0], [1, 0, 0]), F, 'handL').palm[0] < -0.7);
  // the foot: the toe on the edge, the ankle back off it; a smear's sole on the face
  const ft = footFrame('toe', 'inside', [0, 0.5, 0.02], F, 'footL');
  assert.ok(ft.ankle[2] > 0.08, 'the ankle out from the wall, the toes on the hold');
  assert.ok(footFrame('smear', null, [0, 0.5, 0], F, 'footL').sole[2] < -0.8, 'a smear: the sole on the face');
  // a move's kind by its reach
  const D = BODY;
  const com2 = [0, 1.2, 0.3];
  const sh = [com2[0] - D.shoulderW, com2[1] + D.shoulderUp, com2[2]];
  const at = (over) => [sh[0], sh[1] + D.arm + over, sh[2]];
  assert.equal(moveKind('handL', at(0.05), sh, com2, D, { level: 'regular' }), 'static');
  assert.equal(moveKind('handL', at(REACH.static + 0.08), sh, com2, D, { level: 'regular' }), 'deadpoint');
  assert.equal(moveKind('handL', at(REACH.deadpoint + 0.1), sh, com2, D, { level: 'elite' }), 'dyno');
});

test('a flag where the line needs it: one foot on, the free leg out as a counterweight takes weight off his arms; a drop knee on steep rock', () => {
  const F = faceFrame(0);
  const cs = [contactOf('handL', { hold: hold('crimp', [-0.1, 1.9, 0.02]) }, F), contactOf('handR', { hold: hold('jug', [0.1, 2.0, 0.02]) }, F), contactOf('footR', { hold: hold('ledge', [0.4, 0.6, 0.02]) }, F)];
  const a = bodyPosition(cs, F), b = bodyPosition(cs, F, { flags: false });
  assert.ok(a.ok && b.ok && a.flag, `a flag: ${a.flag?.kind}`);
  assert.equal(a.flag.limb, 'footL');
  assert.ok(a.sol.armForce < b.sol.armForce - 0.02, `less on his arms: ${a.sol.armForce.toFixed(3)} against ${b.sol.armForce.toFixed(3)}`);
  // (the leg's weight moves his centre of mass over the support)
  assert.ok(LEG_SHARE > 0.1);
  // a drop knee: an overhang, a foothold out to the side at knee height
  const O = faceFrame((25 * Math.PI) / 180);
  const on = (u, v) => [u, v, v * O.t + 0.02];
  const dk = bodyPosition([contactOf('handL', { hold: hold('jug', on(-0.25, 2.1)) }, O), contactOf('handR', { hold: hold('jug', on(0.25, 2.1)) }, O), contactOf('footL', { hold: hold('ledge', on(-0.15, 0.7)) }, O), contactOf('footR', { hold: hold('ledge', on(0.6, 1.0)) }, O)], O);
  assert.ok(dk.ok && Object.values(dk.tech).includes('drop'), JSON.stringify(dk.tech));
  const dkFoot = Object.entries(dk.tech).find(([, t]) => t === 'drop')[0];
  assert.equal(dk.edge[dkFoot], 'outside', 'the drop knee on its outside edge');
});

/** A natural face (the crag's kind of rock). */
const natural = (kind, h, grade, seed) => {
  const spec = rockSpec({ kind, width: 4, height: h, grade, seed, relief: 'natural' });
  return extractHolds(spec);
};

test('natural rock: an arête, a corner with a crack, a roof or a bulge, a ledge; holds of every kind, not in rows', () => {
  const S = rockSpec({ kind: 'overhang', width: 4, height: 4.5, grade: 'hard', seed: 7, relief: 'natural' });
  assert.deepEqual(S.relief.map((r) => r.type).sort(), ['arete', 'corner', 'noise', 'roof']);
  const types = new Set(S.features.map((f) => f.type));
  for (const t of ['crack', 'shelf', 'flake', 'underflake', 'crimp']) assert.ok(types.has(t), t);
  // not in rows: the heights of the holds spread, no two-thirds of them in a few bands
  const vs = S.features.map((f) => Math.round(f.v / 0.1));
  const bands = new Map();
  for (const v of vs) bands.set(v, (bands.get(v) ?? 0) + 1);
  const top3 = [...bands.values()].sort((a, b) => b - a).slice(0, 3).reduce((s, n) => s + n, 0);
  assert.ok(top3 < vs.length * 0.3, `spread up the face: ${top3} of ${vs.length} in the 3 fullest 10 cm bands`);
  const H = extractHolds(S);
  const kinds = new Set(H.holds.map((h) => h.kind));
  for (const k of ['jug', 'crimp', 'sidepull', 'pinch', 'undercling', 'crack']) assert.ok(kinds.has(k), `a ${k}`);
  // the plain rock as before: no relief
  assert.equal(rockSpec({ kind: 'cliff', seed: 3 }).relief, undefined);
});

test('the route planned before the climb reaches the top, within his reach, his centre of mass over his support at every stance', () => {
  for (const [kind, h, grade, seed, level, x] of [['cliff', 6, 'medium', 3, 'veteran', 0], ['overhang', 4.5, 'hard', 7, 'elite', 0]]) {
    const H = natural(kind, h, grade, seed);
    const st = startHolds(H, [x, 0, 0]);
    const t0 = performance.now();
    const P = planRoute(H, st, { level });
    const ms = performance.now() - t0;
    assert.ok(P.ok, `${kind}: a way up (${P.why})`);
    const topY = Math.max(...P.steps.filter((s) => s.limb.startsWith('hand')).map((s) => s.hold.p[1]));
    assert.ok(topY > h - 0.55, `${kind}: a hand by the top (${topY.toFixed(2)})`);
    assert.ok(ms < 20000, `${kind}: read in ${ms.toFixed(0)} ms`);
    const cl = newClimber(H, st, { level });
    const D = cl.dims;
    const stances = routeStances(P);
    P.steps.forEach((s, i) => {
      // reach: each limb on its hold from the stance's hips (a hand by his arm and a dyno's jump at most)
      for (const l of LIMBS) {
        const a = stances[i][l];
        if (!a?.hold) continue;
        const sd = l.endsWith('L') ? -1 : 1;
        const root = l.startsWith('hand') ? [s.com[0] + s.up[0] * D.shoulderUp + sd * D.shoulderW, s.com[1] + s.up[1] * D.shoulderUp, s.com[2] + s.up[2] * D.shoulderUp] : [s.com[0] + sd * D.hipW, s.com[1], s.com[2]];
        assert.ok(dist(root, a.hold.p) <= (l.startsWith('hand') ? D.arm : D.leg) + 0.05, `${kind} move ${i + 1}: ${l} in reach (${dist(root, a.hold.p).toFixed(2)})`);
      }
      if (s.kind === 'dyno') assert.equal(level, 'elite', 'only an elite climber dynos');
      // his centre of mass (and a flagged leg's) over the span of what he stands and hangs on
      const cs = LIMBS.filter((l) => stances[i][l]).map((l) => contactOf(l, stances[i][l], cl.F, cl));
      // (his hips against a face that is not overhanging: a contact too, ai/climb.js bodyPosition)
      if (s.d < 0.22 && cl.F.t <= 0.05) cs.push({ limb: 'body', p: [s.com[0], s.com[1] - 0.25, 0], kind: 'body' });
      // (a flagged leg's weight moves it: ai/climbTech.js flagOptions; a side-pull or a gaston lets him
      // lean out past his holds, a lay-back's sideways pull)
      const sd = s.flag?.limb === 'footL' ? -1 : 1;
      const cog = s.flag ? [s.com[0] + (s.flag.p[0] - (s.com[0] + sd * 0.12)) * LEG_SHARE * 0.5, s.com[1], s.com[2]] : s.com;
      const side = cs.some((k) => ['sidepull', 'gaston', 'crack'].includes(k.grip) || k.kind === 'sidepull');
      assert.ok(supportOf(cs, cog).offAll < (side ? 0.35 : 0.12), `${kind} move ${i + 1}: over his support (${supportOf(cs, cog).offAll.toFixed(2)}${side ? ', a side-pull' : ''})`);
    });
    assert.ok(P.crux >= 0 && P.steps[P.crux].crux, 'a crux');
  }
});

test('techniques on the crag: flags and drop knees where the line needs them, grips by the holds, rests where he tires', () => {
  const seen = new Set();
  let rests = 0;
  for (const [kind, h, grade, seed, level, x] of [['cliff', 6, 'medium', 3, 'veteran', 0], ['slab', 4.5, 'easy', 5, 'regular', -0.8], ['overhang', 4.5, 'hard', 7, 'elite', 0]]) {
    const H = natural(kind, h, grade, seed);
    const P = planRoute(H, startHolds(H, [x, 0, 0]), { level });
    for (const s of P.steps) {
      if (s.grip) seen.add(s.grip);
      if (s.flag) seen.add(s.flag.kind);
      for (const t of Object.values(s.tech ?? {})) seen.add(t);
      for (const e of Object.values(s.edge ?? {})) seen.add('edge:' + e);
      seen.add('move:' + s.kind);
      if (s.rest) rests++;
    }
  }
  for (const k of ['jug', 'drop', 'edge:inside', 'edge:outside', 'move:static', 'move:rockover']) assert.ok(seen.has(k), `${k} (${[...seen].join(' ')})`);
  assert.ok(['flagOut', 'flagRear', 'flagIn'].some((f) => seen.has(f)), `a flag (${[...seen].join(' ')})`);
  assert.ok(['move:deadpoint', 'move:dyno', 'move:lockoff'].some((f) => seen.has(f)), 'a long move: a lock-off, a deadpoint or a dyno');
  assert.ok(rests >= 1, 'a rest to shake out');
});

test('a hold breaks on his route: he reads it again from where he hangs, never uses it, and gets up', () => {
  const sim = createSimulation({
    world: { size: [14, 9, 14], h: 0.2, ground: 'grass' },
    objects: [
      { type: 'climbRock', params: { kind: 'cliff', width: 4, height: 4, grade: 'easy', seed: 4, relief: 'natural' }, x: 7, z: 7 },
      { type: 'climber', params: { level: 'elite', rest: 2 }, x: 7, z: 8.5 },
    ],
    noFire: true,
  });
  const w = sim.world;
  const e = w.enemies.find((m) => m.climber);
  let broken = null, res0 = null, reread = false, used = false, planned = false;
  while (w.time < 150 && e.climber.state !== 'top') {
    sim.step(0.05);
    const C = e.onRock;
    if (!C) continue;
    if (C.plan) planned = true;
    if (!broken && C.plan && C.plan.i >= 3 && C.plan.i < C.plan.res.steps.length - 2 && !C.from) {
      res0 = C.plan.res;
      broken = breakHold(C.cl.H, res0.steps[C.plan.i].hold);
    }
    if (broken && (C.reading || (C.plan && C.plan.res !== res0))) reread = true;
    if (broken && LIMBS.some((l) => C.cl.limbs[l]?.hold === broken)) used = true;
  }
  assert.ok(planned, 'he climbs a planned route');
  assert.ok(broken, 'a hold of it broke');
  assert.ok(reread, 'he read the route again');
  assert.ok(!used, 'never on the broken hold');
  assert.equal(e.climber.state, 'top', 'and got up');
});

test("the route's ghosts: the stances along it (every few moves, the rests and the crux, at most six)", () => {
  const H = natural('cliff', 6, 'medium', 3);
  const P = planRoute(H, startHolds(H, [0, 0, 0]), { level: 'veteran' });
  const g = ghostSteps(P);
  assert.ok(g.length >= 3 && g.length <= 6, `${g.length} ghosts`);
  assert.ok(g.every((i, k) => i >= 0 && i < P.steps.length && (k === 0 || i > g[k - 1])));
  assert.equal(routeStances(P).length, P.steps.length);
});
