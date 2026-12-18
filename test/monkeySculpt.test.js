import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monkeySculpt, LOD_K } from '../src/render/creatureSculpt.js';
import { MBONES, MBI, TAIL, MONKEY_SPECIES, monkeyNumbers, monkeyRest, monkeyPrims } from '../src/render/monkeyAnatomy.js';
// (the builds' numbers: their figures' variants, FEAT-200: creatures/animals/monkey-<build>)
const MONKEY_BUILDS = Object.fromEntries(MONKEY_SPECIES.map((b) => [b, monkeyNumbers(b)]));
import { monkeyPoseOf, solveMonkey } from '../src/render/monkeyPose.js';
import { sculpt } from '../src/render/sculpt.js';
import { qrot } from '../src/render/apePose.js';

/**
 * The monkeys sculpted (render/monkeyAnatomy.js, render/creatureSculpt.js; PLAN3 BY):
 * not tubes, a body with its limbs, hands and feet in proportion, a tail; posed by aims
 * (render/monkeyPose.js).
 */
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const M = monkeySculpt('macaque', 1.2 * LOD_K[1]);
const rest = monkeyRest('macaque');
/** The skin posed (linear blend skinning, as the GPU does it). */
function skin(S, Mx = M, R = rest) {
  const out = new Float32Array(Mx.vertices * 3);
  for (let v = 0; v < Mx.vertices; v++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 4; k++) {
      const w = Mx.skinWeight[v * 4 + k];
      if (!w) continue;
      const b = Mx.skinIndex[v * 4 + k];
      const q = qrot(S.quat[b], [Mx.position[v * 3] - R[b][0], Mx.position[v * 3 + 1] - R[b][1], Mx.position[v * 3 + 2] - R[b][2]]);
      x += w * (S.pos[b][0] + q[0]);
      y += w * (S.pos[b][1] + q[1]);
      z += w * (S.pos[b][2] + q[2]);
    }
    out.set([x, y, z], v * 3);
  }
  return out;
}

test('its skeleton: the apes’ bones and a tail of five; limbs in a monkey’s proportions', () => {
  assert.equal(MBONES.length, 39 + 5);
  for (const n of TAIL) assert.ok(MBI[n] >= 39);
  const arm = len(rest[MBI.upperArmL], rest[MBI.foreArmL]) + len(rest[MBI.foreArmL], rest[MBI.handL]);
  const leg = len(rest[MBI.thighL], rest[MBI.shinL]) + len(rest[MBI.shinL], rest[MBI.footL]);
  // (a monkey's arms about as long as its legs: an ape's a third longer)
  assert.ok(arm / leg > 0.85 && arm / leg < 1.05, `arm ${arm.toFixed(2)} m, leg ${leg.toFixed(2)} m`);
  // the hand a third of the forearm, not the old oversized round paw
  const hand = len(rest[MBI.handL], rest[MBI.fingBL]) + 0.022;
  assert.ok(hand > 0.06 && hand < 0.1, `the hand ${hand.toFixed(3)} m`);
  // the tails: a macaque's short, a langur's longer than its body
  const tail = (b) => len(monkeyRest(b)[MBI.tail1], monkeyRest(b)[MBI.tail5]) * 1.25;
  assert.ok(tail('macaque') < 0.25 && tail('langur') > 0.6 && tail('capuchin') > tail('macaque') * 2);
});

test('the sculpt: one closed skin, its weights whole; a tail, slender fingers, a face cut at the mouth', () => {
  assert.ok(M.vertices > 2000 && M.triangles > 4000, `${M.vertices} vertices`);
  for (let v = 0; v < M.vertices; v++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += M.skinWeight[v * 4 + k];
    assert.ok(Math.abs(s - 1) < 1e-3, 'weights sum to one');
  }
  // the tail's bones hold the skin out behind the rump
  let tailV = 0, maxBack = 0;
  for (let v = 0; v < M.vertices; v++)
    for (let k = 0; k < 4; k++)
      if (M.skinIndex[v * 4 + k] >= MBI.tail1 && M.skinWeight[v * 4 + k] > 0.5) {
        tailV++;
        maxBack = Math.min(maxBack, M.position[v * 3 + 2]);
      }
  assert.ok(tailV > 50 && maxBack < -0.2, `a tail: ${tailV} vertices, out to ${maxBack.toFixed(2)} m`);
  // each finger its own (four on the hand, apart at their tips), slender
  const P = monkeyPrims('macaque');
  const hand = sculpt(P.hands[0], { cell: 0.0019 });
  const fingers = new Set();
  for (let v = 0; v < hand.vertices; v++) for (let k = 0; k < 4; k++) if (hand.skinIndex[v * 4 + k] === MBI.fingBL && hand.skinWeight[v * 4 + k] > 0.6) fingers.add(Math.round(hand.position[v * 3 + 2] / 0.0078));
  assert.ok(fingers.size >= 4, `fingers apart: ${fingers.size}`);
  const caps = P.hands[0].filter((q) => q.type === 'cap' && q.bone === MBI.fingAL);
  for (const c of caps) assert.ok(c.ra < 0.005, 'a slender finger');
  // the face: bare, with its eyes (wet), the mouth's inside and teeth, the lids
  let eyes = 0, face = 0;
  for (let v = 0; v < M.vertices; v++) {
    if (M.bare[v] > 1.5) eyes++;
    else if (M.bare[v] > 0.6 && M.position[v * 3 + 1] > 0.6) face++;
  }
  assert.ok(eyes > 40 && face > 40, `${eyes} wet (eyes, the mouth's inside, the teeth), ${face} bare face`);
  // the colours: a macaque's face pink, a capuchin's cream, a langur's black
  const fc = (b) => MONKEY_BUILDS[b].face;
  // (a macaque's pinkish-brown, a capuchin's pinkish tan inside its cream frame, a langur's black)
  assert.ok(fc('macaque')[0] > 2 * fc('macaque')[2] && fc('capuchin')[0] > fc('capuchin')[2] * 1.5 && MONKEY_BUILDS.capuchin.mantle[0] > fc('capuchin')[0] && fc('langur')[0] < 0.05);
});

test('its poses: every one solved, on its feet (not through the bough), no skin drawn out; palms flat walking', () => {
  for (const build of ['macaque', 'capuchin', 'langur']) {
    const Mb = build === 'macaque' ? M : monkeySculpt(build, 1.2 * LOD_K[1]);
    const R = monkeyRest(build);
    for (const anim of ['walk', 'run', 'climb', 'leap', 'hang', 'sit', 'eat', 'groom', 'groomed', 'call', 'alert', 'dead']) {
      const P = monkeyPoseOf({ anim, phase: 0.37, p: [0, 0, 0], yaw: 0, seed: 0.4 }, 2);
      const S = solveMonkey(R, P);
      for (const p of S.pos) for (const v of p) assert.ok(Number.isFinite(v), `${anim}: finite`);
      const X = skin(S, Mb, R);
      let worst = 0, ymin = Infinity;
      for (let t = 0; t < Mb.index.length; t += 3)
        for (const [i, j] of [[Mb.index[t], Mb.index[t + 1]], [Mb.index[t + 1], Mb.index[t + 2]], [Mb.index[t + 2], Mb.index[t]]]) {
          const d = len(X.subarray(i * 3, i * 3 + 3), X.subarray(j * 3, j * 3 + 3)) - len(Mb.position.subarray(i * 3, i * 3 + 3), Mb.position.subarray(j * 3, j * 3 + 3));
          worst = Math.max(worst, d);
        }
      for (let v = 0; v < Mb.vertices; v++) if (Mb.skinIndex[v * 4] < MBI.tail1) ymin = Math.min(ymin, X[v * 3 + 1]);
      assert.ok(worst < 0.08, `${build} ${anim}: an edge drawn out ${worst.toFixed(3)} m`);
      if (!['climb', 'hang', 'leap'].includes(anim)) assert.ok(ymin > -0.02, `${build} ${anim}: its lowest ${ymin.toFixed(3)} m (the bough at 0)`);
    }
  }
  // walking: the wrists low, under the shoulders; the hips about as high as the shoulders (the back level)
  const S = solveMonkey(rest, monkeyPoseOf({ anim: 'walk', phase: 0.1, p: [0, 0, 0] }, 0));
  assert.ok(Math.abs(S.pos[MBI.upperArmL][1] - S.pos[MBI.thighL][1]) < 0.08, 'the back level');
  assert.ok(S.pos[MBI.handL][1] < 0.08, 'the hands on the bough');
  // sitting on its haunches: the head well up over the hips
  const T = solveMonkey(rest, monkeyPoseOf({ anim: 'sit', p: [0, 0, 0] }, 0));
  assert.ok(T.pos[MBI.head][1] > T.pos[MBI.pelvis][1] + 0.2);
});
