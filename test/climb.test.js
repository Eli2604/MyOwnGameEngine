import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faceFrame, rockSpec, extractHolds, holdsNear } from '../src/models/climbRock.js';
import { contactOf, bodyPosition, stepPump, newClimber, bestMove, moveLimb, stepClimber, nnls } from '../src/ai/climb.js';

const UP = [0, 1, 0];
const hold = (kind, p, n = UP) => ({ kind, p, n, foot: n[1] > 0.5 });
/** A face leaning leanDeg; a point on it (u across, v up), `out` m in front. */
const face = (leanDeg) => {
  const F = faceFrame((leanDeg * Math.PI) / 180);
  return { F, at: (u, v, out = 0.02) => [u, v + F.N[1] * out, v * F.t + F.N[2] * out] };
};

test('nnls: the least squares with no negative', () => {
  const x = nnls([[1, 0], [0, 1], [1, 1]], [1, -1, 1]);
  assert.ok(Math.abs(x[0] - 1) < 1e-6 && x[1] === 0);
});

test('on a slab the hips come out over the feet and the arms do little; on a vertical face they are in close', () => {
  const s = face(-45);
  const slab = [
    contactOf('handL', { hold: hold('crimp', s.at(0.25, 1.6)) }, s.F),
    contactOf('handR', { hold: hold('crimp', s.at(-0.25, 1.6)) }, s.F),
    contactOf('footL', { p: s.at(0.15, 0.6, 0) }, s.F),
    contactOf('footR', { p: s.at(-0.15, 0.6, 0) }, s.F),
  ];
  const b = bodyPosition(slab, s.F);
  assert.ok(b.ok);
  const feetZ = s.at(0, 0.6, 0)[2];
  assert.ok(Math.abs(b.com[2] - feetZ) < 0.2 && Math.abs(b.com[0]) < 0.15, `CoM over the feet: z ${b.com[2].toFixed(2)} vs ${feetZ.toFixed(2)}`);
  assert.ok(b.sol.armForce < 0.25, `the feet take him: arms ${b.sol.armForce.toFixed(2)} of his weight`);
  const v = face(0);
  const vert = [
    contactOf('handL', { hold: hold('jug', v.at(0.25, 2)) }, v.F),
    contactOf('handR', { hold: hold('jug', v.at(-0.25, 2)) }, v.F),
    contactOf('footL', { hold: hold('ledge', v.at(0.15, 0.6)) }, v.F),
    contactOf('footR', { hold: hold('ledge', v.at(-0.15, 0.6)) }, v.F),
  ];
  const bv = bodyPosition(vert, v.F);
  assert.ok(bv.ok);
  assert.ok(b.d > bv.d + 0.15, `hips out on the slab (${b.d.toFixed(2)} m) more than on the vertical (${bv.d.toFixed(2)} m)`);
});

test('on an overhang: with no foot on crimps he cannot hold on (a hand gives); with his feet on, he can; on jugs he can hang', () => {
  const o = face(25);
  const hands = (k) => [contactOf('handL', { hold: hold(k, o.at(0.25, 2)) }, o.F), contactOf('handR', { hold: hold(k, o.at(-0.25, 2)) }, o.F)];
  const feet = [contactOf('footL', { hold: hold('ledge', o.at(0.15, 0.6)) }, o.F), contactOf('footR', { hold: hold('ledge', o.at(-0.15, 0.6)) }, o.F)];
  const none = bodyPosition(hands('crimp'), o.F);
  assert.equal(none.ok, false);
  assert.match(none.slip, /^hand/);
  const withFeet = bodyPosition([...hands('crimp'), ...feet], o.F);
  assert.ok(withFeet.ok, 'feet on: he holds');
  assert.ok(withFeet.d < 0.3, `hips in under the overhang: ${withFeet.d.toFixed(2)}`);
  assert.ok(bodyPosition(hands('jug'), o.F).ok, 'a campus hang on jugs');
});

test('the pump: drains faster on crimps than on jugs at the same load; it recovers when shaken out', () => {
  const sol = (kind) => ({ contacts: [{ limb: 'handL', kind }, { limb: 'handR', kind }], load: [0.6, 0.6] });
  const a = { pump: { handL: 0, handR: 0 } };
  const b = { pump: { handL: 0, handR: 0 } };
  for (let i = 0; i < 100; i++) {
    stepPump(a, sol('crimp'), 0.1);
    stepPump(b, sol('jug'), 0.1);
  }
  assert.ok(a.pump.handL > b.pump.handL * 1.8, `crimp ${a.pump.handL.toFixed(2)} vs jug ${b.pump.handL.toFixed(2)}`);
  const before = a.pump.handL;
  for (let i = 0; i < 50; i++) stepPump(a, { contacts: [{ limb: 'handR', kind: 'crimp' }], load: [0.6] }, 0.1);
  assert.ok(a.pump.handL < before - 0.3, 'shaken out');
  // a better climber pumps slower
  const e = { pump: { handL: 0, handR: 0 }, level: 'elite' };
  for (let i = 0; i < 100; i++) stepPump(e, sol('crimp'), 0.1);
  assert.ok(e.pump.handL < a.pump.handL + 0.3 && e.pump.handL < before);
});

test('hanging on crimps on an overhang he pumps out and falls; on jugs with his feet on he stays', () => {
  const o = face(25);
  const H = { spec: { lean: (25 * Math.PI) / 180 }, holds: [], hash: new Map() };
  const cl = newClimber(H, { handL: hold('crimp', o.at(0.25, 2)), handR: hold('crimp', o.at(-0.25, 2)), footL: hold('ledge', o.at(0.15, 0.6)), footR: hold('ledge', o.at(-0.15, 0.6)) });
  assert.ok(cl.body.ok);
  let t = 0;
  while (!cl.falling && t < 300) {
    stepClimber(cl, 0.5);
    t += 0.5;
  }
  assert.ok(cl.falling, 'pumped out, off');
  const good = newClimber(H, { handL: hold('jug', o.at(0.25, 2)), handR: hold('jug', o.at(-0.25, 2)), footL: hold('ledge', o.at(0.15, 0.6)), footR: hold('ledge', o.at(-0.15, 0.6)) });
  for (let i = 0; i < 120; i++) stepClimber(good, 0.5);
  assert.ok(!good.falling, 'still on after a minute');
  // (WP-CLIMB4: his reach the drawn arm's, his hips nearer his hands and more of him on his arms: 19 s, was over 20)
  assert.ok(t > 15, `it took a while on the crimps: ${t} s`);
});

test('up a real face: each move a hold higher, his body found anew, without falling', () => {
  const S = rockSpec({ kind: 'cliff', width: 3, height: 5, grade: 'easy', seed: 4 });
  const H = extractHolds(S);
  // start: hands on the best holds near 1.8 m, feet on what is near 0.5 m
  const pickNear = (p, foot, not = []) => holdsNear(H, p, 0.5, (h) => (foot ? h.foot : h.kind !== 'undercling') && !not.includes(h))[0];
  const hl = pickNear([0.25, 1.8, 0], false);
  const hr = pickNear([-0.25, 1.8, 0], false, [hl]);
  const fl = pickNear([0.2, 0.5, 0], true);
  const fr = pickNear([-0.2, 0.5, 0], true, [fl]);
  assert.ok(hl && hr && fl && fr, 'holds to start on');
  const cl = newClimber(H, { handL: hl, handR: hr, footL: fl, footR: fr });
  assert.ok(cl.body.ok, `a stance to start: ${cl.body.why}`);
  const y0 = cl.com[1];
  const order = ['handL', 'handR', 'footL', 'footR'];
  let moves = 0;
  for (let i = 0; i < 16; i++) {
    const limb = order[i % 4];
    const m = bestMove(cl, limb, UP);
    if (!m) continue;
    const b = moveLimb(cl, limb, m.hold);
    assert.ok(b.ok);
    moves++;
  }
  assert.ok(moves >= 8, `moves: ${moves}`);
  assert.ok(cl.com[1] > y0 + 0.8, `up the face: ${y0.toFixed(2)} → ${cl.com[1].toFixed(2)}`);
  assert.ok(!cl.falling);
});

test('a dyno: a hold out of reach, caught surely on a jug, less on a crimp', async () => {
  const { dynoTarget } = await import('../src/ai/climb.js');
  const v = face(0);
  const at = (kind, u, y) => hold(kind, v.at(u, y));
  const lower = { handL: at('jug', 0.25, 1.9), handR: at('jug', -0.25, 1.9), footL: at('ledge', 0.15, 0.6), footR: at('ledge', -0.15, 0.6) };
  const mk = (kind) => {
    const far = at(kind, 0, 3.05);
    const H = { spec: { lean: 0 }, holds: [far, ...Object.values(lower), at('ledge', 0.15, 1.45), at('ledge', -0.15, 1.45)], hash: new Map() };
    H.holds.forEach((h, i) => ((h.id = i), (h.quality = 0.8)));
    for (const h of H.holds) {
      const k = `${Math.floor(h.p[0] / 0.25)},${Math.floor(h.p[1] / 0.25)}`;
      if (!H.hash.has(k)) H.hash.set(k, []);
      H.hash.get(k).push(h);
    }
    const cl = newClimber(H, lower);
    return { cl, far };
  };
  const { cl, far } = mk('jug');
  assert.ok(!bestMove(cl, 'handL', UP), 'out of reach for a move');
  const d = dynoTarget(cl, UP);
  assert.ok(d && d.hold === far, 'the dyno reaches it');
  const c2 = mk('crimp');
  const d2 = dynoTarget(c2.cl, UP);
  assert.ok(d.chance > 0.85 && d2.chance < d.chance - 0.25, `jug ${d.chance.toFixed(2)} vs crimp ${d2.chance.toFixed(2)}`);
});
