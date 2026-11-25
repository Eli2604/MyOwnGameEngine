import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { apeSculpt, cutMouth, faceParts, LOD_K, SCULPT_KINDS } from '../src/render/creatureSculpt.js';
import { BI, BONES, restOf, faceOf, primsOf } from '../src/render/apeAnatomy.js';
import { poseOf, solvePose, qrot } from '../src/render/apePose.js';
import { apeFaceState, faceBones, ApeFace } from '../src/render/apeFace.js';
import { EXPRESSIONS, faceView } from '../src/operator/faceAnim.js';
import { sculpt } from '../src/render/sculpt.js';
import { SCULPT_WORKER, sculptStats } from '../src/render/sculptClient.js';
import { ApeRenderer, APE_TIERS } from '../src/render/apes.js';

/**
 * The great apes' faces (render/apeFace.js over operator/faceAnim.js; render/creatureSculpt.js
 * cuts the mouth, adds the lids, the mouth's inside, the teeth) and their sculpts made off the
 * main thread (render/sculptClient.js; docs/TODO.md, Animals).
 */
const build = 'silverback';
const M = apeSculpt(build, 1.2 * LOD_K[1]);
const rest = restOf(build);
const F = faceOf(build);
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function skin(S) {
  const out = new Float32Array(M.vertices * 3);
  for (let v = 0; v < M.vertices; v++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 4; k++) {
      const w = M.skinWeight[v * 4 + k];
      if (!w) continue;
      const b = M.skinIndex[v * 4 + k];
      const q = qrot(S.quat[b], [M.position[v * 3] - rest[b][0], M.position[v * 3 + 1] - rest[b][1], M.position[v * 3 + 2] - rest[b][2]]);
      x += w * (S.pos[b][0] + q[0]);
      y += w * (S.pos[b][1] + q[1]);
      z += w * (S.pos[b][2] + q[2]);
    }
    out.set([x, y, z], v * 3);
  }
  return out;
}
/** An upright pose (its face to us) with an expression's face laid on it. */
function faced(expr) {
  const P = poseOf({ anim: 'rise', p: [0, 0, 0] }, 0);
  const E = EXPRESSIONS[expr];
  P.face = faceBones([E.jaw, E.lid, E.lid, E.wide], [E.browIn, E.browOut, E.corner, E.lipUp], 1);
  P.jaw = P.face.jaw;
  return { P, S: solvePose(rest, P) };
}

test('its state’s face: the display’s threat (bared teeth), the pant-hoot, alert, content, dead', () => {
  assert.equal(apeFaceState({ anim: 'beat' }), 'hoot');
  assert.equal(apeFaceState({ anim: 'call' }), 'hoot');
  assert.equal(apeFaceState({ anim: 'run', act: { kind: 'display', stage: 'charge' } }), 'threat');
  assert.equal(apeFaceState({ anim: 'slap', act: { kind: 'display', stage: 'slap' } }), 'threat');
  assert.equal(apeFaceState({ anim: 'throw' }), 'threat');
  assert.equal(apeFaceState({ anim: 'alert' }), 'alert');
  assert.equal(apeFaceState({ anim: 'groom' }), 'content');
  assert.equal(apeFaceState({ anim: 'dead', dead: true }), 'dead');
  assert.equal(apeFaceState({ anim: 'walk' }), 'calm');
  // the bones each expression moves: the threat raises the upper lip and draws the corners back, the hoot pushes the lips out
  const T = faceBones([0.6, 0, 0, 0.9], [-1, -0.3, -0.3, 1], 1), H = faceBones([0.35, 0, 0, -1], [0.5, 0.4, 0, 0.1], 1);
  assert.ok(T.lipUp[1] > 0.005 && T.cornerL[2] < -0.003 && T.browL[1] < -0.002, 'the threat: lip up, corners back, brows down');
  assert.ok(H.lipUp[2] > 0.006 && H.lipLo[2] > 0.006 && H.cornerL[0] < 0, 'the hoot: the lips out, the corners in');
  assert.ok(faceBones([0, 1, 1, 0], [0, 0, 0, 0]).lidL > 1.2, 'a blink turns the lid down');
});

test('the mouth cut along its line: it opens without the skin drawn across it; the lids close over the eyes; teeth bared in the threat', () => {
  const calm = faced('calm'), threat = faced('threat');
  const Xc = skin(calm.S), Xt = skin(threat.S);
  // (the head: no edge drawn out by more than a little, the jaw wide open)
  const head = threat.S.pos[BI.head];
  let worst = 0;
  for (let t = 0; t < M.index.length; t += 3)
    for (const [i, j] of [[M.index[t], M.index[t + 1]], [M.index[t + 1], M.index[t + 2]], [M.index[t + 2], M.index[t]]]) {
      if (len(Xt.subarray(i * 3, i * 3 + 3), head) > 0.25) continue;
      worst = Math.max(worst, len(Xt.subarray(i * 3, i * 3 + 3), Xt.subarray(j * 3, j * 3 + 3)) - len(Xc.subarray(i * 3, i * 3 + 3), Xc.subarray(j * 3, j * 3 + 3)));
    }
  assert.ok(worst < 0.03, `no skin stretched over the open mouth (the corners give a little) (${worst.toFixed(3)} m)`);
  // the lips apart at the middle of the mouth
  let up = -Infinity, lo = Infinity;
  const mouthV = [];
  for (let v = 0; v < M.vertices; v++) {
    const x = M.position[v * 3], y = M.position[v * 3 + 1], z = M.position[v * 3 + 2];
    if (Math.abs(x) < 0.01 && Math.abs(y - F.mouth[1]) < 0.004 && z > F.mouth[2] - 0.03 && M.bare[v] < 1.5) mouthV.push(v);
  }
  assert.ok(mouthV.length >= 2, 'vertices on the mouth’s line');
  for (const v of mouthV) {
    const dy = Xt[v * 3 + 1] - Xc[v * 3 + 1];
    up = Math.max(up, dy);
    lo = Math.min(lo, dy);
  }
  assert.ok(up - lo > 0.015, `the lips part (${(up - lo).toFixed(3)} m)`);
  // teeth: on the head and the jaw, wet (bare 2), and the mouth's inside
  const fp = faceParts(F);
  let teethHead = 0, teethJaw = 0, lid = 0;
  for (let v = 0; v < fp.vertices; v++) {
    if (fp.skinIndex[v * 4] === BI.lidL || fp.skinIndex[v * 4] === BI.lidR) lid++;
    if (Math.abs(fp.bare[v] - 2.25) < 0.01) fp.skinIndex[v * 4] === BI.head ? teethHead++ : fp.skinIndex[v * 4] === BI.jaw ? teethJaw++ : 0;
  }
  assert.ok(teethHead > 40 && teethJaw > 40 && lid > 40, `${teethHead} upper teeth, ${teethJaw} lower, ${lid} lid vertices`);
  // the lid shut: it comes down over the eye's front
  const blink = { P: poseOf({ anim: 'rise', p: [0, 0, 0] }, 0) };
  blink.P.face = faceBones([0, 1, 1, 0], [0, 0, 0, 0], 1);
  const Sb = solvePose(rest, blink.P), So = faced('calm').S;
  const eyeFront = qrot(So.quat[BI.head], [0, 0, F.re]);
  // (the lowest point of the left lid, against the eye's middle: above it open, below it shut)
  const lowest = (S) => {
    let m = Infinity;
    for (let v = 0; v < fp.vertices; v++) {
      if (fp.skinIndex[v * 4] !== BI.lidL) continue;
      const q = qrot(S.quat[BI.lidL], [fp.position[v * 3] - rest[BI.lidL][0], fp.position[v * 3 + 1] - rest[BI.lidL][1], fp.position[v * 3 + 2] - rest[BI.lidL][2]]);
      const up = qrot(S.quat[BI.head], [0, 1, 0]);
      m = Math.min(m, q[0] * up[0] + q[1] * up[1] + q[2] * up[2]);
    }
    return m;
  };
  assert.ok(lowest(So) > 0 && lowest(Sb) < -F.re * 0.5, `the lid open over the eye (${lowest(So).toFixed(4)}), shut down past its middle (${lowest(Sb).toFixed(4)})`);
  void eyeFront;
});

test('a face that lives: it blinks, eases into its threat; still beyond the tier’s distance (no cost)', () => {
  const m = { anim: 'stand', seed: 0.3 };
  const A = new ApeFace(0.3);
  let shut = 0;
  for (let i = 0; i < 600; i++) {
    A.update(m, i / 60, 1 / 60, 2, 1);
    if (A.bones.lidL > 1) shut++;
  }
  assert.ok(shut > 2, `it blinks (${shut} frames shut in 10 s)`);
  m.act = { kind: 'display', stage: 'charge' };
  for (let i = 0; i < 60; i++) A.update(m, 10 + i / 60, 1 / 60, 2, 1);
  assert.ok(A.bones.lipUp[1] > 0.004 && A.jaw > 0.15, 'the threat: the teeth bared, the mouth open');
  // far beyond the tier's faceFar: level 0, nothing moves
  Object.assign(faceView, { on: true, near: 5, far: 9, zoom: 1 });
  try {
    const B = new ApeFace(0.5);
    assert.ok(B.update({ anim: 'stand' }, 0, 1 / 60, 30, 1) !== undefined);
    assert.equal(B.level, 0);
    assert.equal(B.update({ anim: 'stand' }, 0.1, 1 / 60, 30, 1), null, 'still: nothing written');
    B.update({ anim: 'stand' }, 0.2, 1 / 60, 7, 1);
    assert.equal(B.level, 1, 'blinks only, between');
  } finally {
    faceView.on = false;
  }
});

test('the sculpt off the main thread: a scene’s builds asked for at once, the nearest level there stands in, none made here', () => {
  const was = { on: SCULPT_WORKER.on, make: SCULPT_WORKER.make };
  // a worker of our own: it answers when told to
  const jobs = [];
  const fake = { postMessage: (msg) => jobs.push(msg), onmessage: null };
  Object.assign(SCULPT_WORKER, { on: true, make: () => fake });
  try {
    const R = new ApeRenderer({ add() {}, remove() {} });
    R.setQuality({ name: 'lowest' });
    const world = { apes: [{ species: 'gorilla', role: 'silverback', p: [0, 0, 0], yaw: 0, anim: 'stand', size: 1, seed: 0.2 }, { species: 'gorilla', role: 'female', p: [3, 0, 0], yaw: 0, anim: 'sit', size: 0.9, seed: 0.6 }] };
    const eye = new THREE.Vector3(0.5, 1.2, 1.5);
    R.update(world, 0, 0.016, eye);
    // every level of both builds asked for, the coarsest first; none made on this thread, nothing drawn yet
    assert.equal(jobs.length, 6, `${jobs.length} asked`);
    assert.ok(jobs[0].k > jobs[2].k, 'the coarsest first');
    assert.equal(R.stats.sculptMs, 0);
    assert.equal(R.stats.drawn, 0);
    // the coarsest come back: drawn with them at once, though the near one wants its finest
    const answer = (j) => fake.onmessage({ data: { id: j.id, M: SCULPT_KINDS[j.kind](j.build, j.k), ms: 1 } });
    for (const j of jobs.filter((q) => q.k > 10)) answer(j);
    R.update(world, 0.1, 0.016, eye);
    assert.equal(R.stats.drawn, 2);
    assert.equal(R.stats.sculptMs, 0, 'nothing sculpted here');
    const near = R.figs.get(world.apes[0]);
    assert.equal(near.lod, 2, 'the coarsest stands in');
    // its finest comes: taken the next frame
    for (const j of jobs.filter((q) => q.k <= 10)) answer(j);
    R.update(world, 0.2, 0.016, eye);
    assert.equal(near.lod, 0, 'the finest once it is there');
    assert.ok(sculptStats.done >= 6);
  } finally {
    Object.assign(SCULPT_WORKER, was);
  }
});

test('the face’s bones in the skeleton, solved finite in every pose', () => {
  for (const n of ['browL', 'browR', 'lidL', 'lidR', 'lipUp', 'lipLo', 'cornerL', 'cornerR', 'eyeL', 'eyeR']) assert.ok(BI[n] >= 29, n);
  assert.equal(BONES.length, 39);
  for (const anim of ['walk', 'run', 'sit', 'eat', 'groom', 'climb', 'rise', 'beat', 'throw', 'slap', 'call', 'alert', 'dead']) {
    const P = poseOf({ anim, phase: 0.4, p: [0, 0, 0] }, 1);
    P.face = faceBones([0.5, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5], 1);
    const S = solvePose(rest, P);
    for (const p of S.pos) for (const v of p) assert.ok(Number.isFinite(v));
    // (the lips stay on the face: within a few centimetres of the head)
    assert.ok(len(S.pos[BI.lipUp], S.pos[BI.head]) < 0.25 && len(S.pos[BI.lipLo], S.pos[BI.jaw]) < 0.2, anim);
  }
  void primsOf;
  void sculpt;
  void cutMouth;
  void APE_TIERS;
});
