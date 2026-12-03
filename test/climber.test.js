import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { TOP_OUT } from '../src/ai/climbAI.js';
import { rockFrame } from '../src/ai/climb.js';

test('a climber at the foot of a rock climbs it, tops out, abseils down and goes again; on it his hands and feet are on holds', () => {
  const sim = createSimulation({
    world: { size: [14, 7, 14], h: 0.2, ground: 'grass' },
    objects: [
      { type: 'climbRock', params: { kind: 'cliff', width: 4, height: 4, grade: 'easy', seed: 4 }, x: 7, z: 7 },
      { type: 'climber', params: { rest: 2 }, x: 7, z: 8.5 },
    ],
    noFire: true,
  });
  const w = sim.world;
  const seen = new Set();
  let posed = 0, maxY = 0;
  while (w.time < 120) {
    sim.step(sim.dt);
    const e = w.enemies.find((m) => m.climber);
    seen.add(e.climber.state);
    if (e.onRock?.pose) {
      posed++;
      assert.ok(e.onRock.pose.hands.L || e.onRock.pose.hands.R || e.onRock.pose.topOut > TOP_OUT.keys.knee, 'a hand on the rock (off it only standing up at the top)');
    }
    maxY = Math.max(maxY, e.p[1]);
    if (seen.has('down') && e.climber.state === 'base' && seen.size >= 4) break;
  }
  for (const s of ['base', 'climb', 'top', 'down']) assert.ok(seen.has(s), `${s}: ${[...seen]}`);
  assert.ok(posed > 5, 'posed on the holds');
  assert.ok(maxY > 3.5, `up to the top: ${maxY.toFixed(1)} m`);
});

/** A climber on a 4 m face (the crag's three kinds), stepped until he is on the top: what he did on the way. */
function climbOnce(kind, seed) {
  const sim = createSimulation({
    world: { size: [14, 8, 14], h: 0.2, ground: 'grass' },
    objects: [
      { type: 'climbRock', params: { kind, width: 4, height: 4, grade: 'easy', seed }, x: 7, z: 7 },
      { type: 'climber', params: { level: 'elite', rest: 2 }, x: 7, z: 8.5 },
    ],
    noFire: true,
  });
  const w = sim.world;
  const e = w.enemies.find((m) => m.climber);
  const out = { moves: [], crossed: 0, posed: 0, top: null, topping: [], last: null };
  while (w.time < 150 && e.climber.state !== 'top') {
    sim.step(0.05);
    const C = e.onRock;
    if (!C?.pose) continue;
    const L = (q) => q && C.frame.toLocal(q);
    const P = C.pose;
    out.posed++;
    if (C.from && C.from !== out.last) out.moves.push(C.from.limb);
    out.last = C.from;
    const fl = L(P.feet.L), fr = L(P.feet.R), hl = L(P.hands.L), hr = L(P.hands.R);
    // (his left is −x in the rock's frame: ai/climb.js sideX)
    // (a rear or inside flag crosses the free leg behind or in front of the other on purpose: ai/climbTech.js)
    const flagged = /^flag/.test(P.tech?.L ?? '') || /^flag/.test(P.tech?.R ?? '') || C.from?.fromFlag;
    if ((fl && fr && !flagged && fl[0] > fr[0] + 0.02) || (hl && hr && hl[0] > hr[0] + 0.08)) out.crossed++;
    if (C.topOut) out.topping.push({ u: P.topOut, p: e.p.slice(), hips: L(P.hips), hands: [hl, hr], feet: [fl, fr], S: C.rec.spec });
  }
  out.state = e.climber.state;
  out.p = e.p.slice();
  out.rec = w.climbRocks[0];
  return out;
}

for (const [kind, seed] of [['cliff', 4], ['slab', 5], ['overhang', 7]]) {
  test(`climbing a ${kind} naturally: hand and foot by turns, his legs and arms never crossed, a mantle over the top`, () => {
    const r = climbOnce(kind, seed);
    assert.equal(r.state, 'top', `he got up (${r.state})`);
    // never crossed: his left foot left of his right, his hands not crossed over (the user saw his
    // legs crossed as he pushed up)
    assert.equal(r.crossed, 0, `crossed in ${r.crossed} of ${r.posed} frames`);
    // alternating: a hand then a foot then a hand, mostly (two of a kind in a row now and then)
    const kinds = r.moves.map((l) => l.slice(0, 4));
    let turns = 0;
    for (let i = 1; i < kinds.length; i++) if (kinds[i] !== kinds[i - 1]) turns++;
    assert.ok(r.moves.length >= 4 && turns / (r.moves.length - 1) >= 0.6, `by turns: ${r.moves.join(' ')}`);
    // the top-out: a mantle over the lip, not a jump: it takes its time (no step over 15 cm in 0.05 s),
    // both hands on the top, his hips up past the lip, a foot on the top before he stands, on the top at the end
    const T = r.topping;
    const S = T[0].S;
    assert.ok(T.length * 0.05 >= 1.5, `a top-out of ${(T.length * 0.05).toFixed(2)} s`);
    for (let i = 1; i < T.length; i++) {
      const d = Math.hypot(...[0, 1, 2].map((k) => T[i].p[k] - T[i - 1].p[k]));
      assert.ok(d < 0.15, `no jump: ${d.toFixed(2)} m in a step at u ${T[i].u.toFixed(2)}`);
    }
    const handsOn = T.find((q) => q.hands.every((h) => h && Math.abs(h[1] - S.h) < 0.05));
    assert.ok(handsOn, 'his hands on the top');
    assert.ok(T[0].hips[1] < S.h - 0.3, `his hips below the lip as he starts (${T[0].hips[1].toFixed(2)} of ${S.h})`);
    const knee = T.find((q) => q.feet[0] && Math.abs(q.feet[0][1] - S.h) < 0.05 && q.feet[1] && q.feet[1][1] < S.h - 0.2);
    assert.ok(knee, 'a knee up: one foot on the top while the other is still on the face');
    assert.ok(knee.hips[1] > S.h - 0.1 && knee.hips[1] < S.h + 0.6, `his hips over the lip then (${knee.hips[1].toFixed(2)})`);
    const F = rockFrame(r.rec);
    const at = F.toLocal(r.p);
    assert.ok(Math.abs(at[1] - S.h) < 0.05 && at[2] < S.h * Math.tan(S.lean) - 0.2, `standing on the top, back from the edge: ${at.map((v) => v.toFixed(2))}`);
  });
}
