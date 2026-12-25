import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visemesOf, lipTrack, mouthAt, speechDuration, VISEMES, EXPRESSIONS, expressionOf, faceStateOf, faceLod, faceView, setFaceView, FaceAnim } from '../src/operator/faceAnim.js';
import { FC, FID, FACE_REAL_H, deformHead, lidPoint, jawWeight, mouthY, FACE_VERT, beardShell, beardMask, lashAt } from '../src/operator/faceRig.js';
import { SC } from '../src/operator/sculpt.js';
import { GARMENT_UNIFORMS, GARMENT_VERT_NORMAL, GARMENT_VERT, GARMENT_FRAG } from '../src/operator/garment.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';

const pose = (o = {}) => ({ A: [o.jaw ?? 0, o.lid ?? 0, o.lid ?? 0, o.wide ?? 0], B: [o.browIn ?? 0, o.browOut ?? 0, o.corner ?? 0, o.lipUp ?? 0], G: [o.gx ?? 0, o.gy ?? 0, o.squint ?? 0, o.lash ?? 1] });

test('visemes from a line\'s text: the lips shut on m, b, p; vowels open or round the mouth; pauses at commas and stops', () => {
  const v = (t) => visemesOf(t).map((x) => x.v);
  assert.deepEqual(v('mama'), ['MBP', 'AA', 'MBP', 'AA']);
  assert.deepEqual(v('pop'), ['MBP', 'OH', 'MBP']);
  assert.deepEqual(v('you'), ['IH', 'OH']); // (spelt, not pronounced: 'ou')
  assert.deepEqual(v('fee'), ['FV', 'EE']);
  assert.deepEqual(v('the ship'), ['TH', 'EH', 'CH', 'IH', 'MBP']);
  assert.deepEqual(v('make'), ['MBP', 'AA', 'K'], 'a silent e (k: the tongue\'s back, FEAT-233 T3)');
  assert.deepEqual(v('city'), ['S', 'IH', 'D', 'EE'], 'a soft c, a y at the end');
  // pauses: a short one at a comma, a long one between sentences, none at the end
  const P = visemesOf('Done, and gladly. Up!');
  const rests = P.filter((x) => x.v === 'rest');
  assert.equal(rests.length, 2);
  assert.ok(rests[1].w > rests[0].w);
  assert.notEqual(P.at(-1).v, 'rest');
  // a shouted sentence is loud, the one before it is not
  assert.ok(P.at(-1).loud && !P[0].loud);
  assert.deepEqual(visemesOf(''), []);
  assert.deepEqual(visemesOf(null), []);
  for (const x of visemesOf('Cut the lines! Cut them! All hands, make sail, and run before it, for your lives!')) assert.ok(VISEMES[x.v], x.v);
});

test('a line\'s lip track: timed to its duration, the mouth shut before and after, shut on the m, open on the vowels', () => {
  const text = 'She is, sir: the Santa Rosalía, out for the islands and the Main beyond. Who asks?';
  const T = lipTrack(text, 3.4);
  assert.equal(T.dur, 3.4);
  assert.ok(T.keys.length > 30);
  assert.ok(T.keys[0].t > 0 && T.keys.at(-1).t < 3.4);
  for (let i = 1; i < T.keys.length; i++) assert.ok(T.keys[i].t > T.keys[i - 1].t, 'in order');
  const M = {};
  assert.equal(mouthAt(T, -0.1, M).on, false);
  assert.equal(mouthAt(T, 3.6, M).jaw, 0);
  assert.ok(mouthAt(T, 0, M).jaw < 0.05, 'shut as it starts');
  assert.ok(mouthAt(T, 3.4, M).jaw < 0.05, 'shut as it ends');
  // sampled through it: it opens and shuts many times, and stays in range
  let peaks = 0, was = 0, up = false, max = 0;
  for (let t = 0; t <= 3.4; t += 1 / 60) {
    const j = mouthAt(T, t, M).jaw;
    assert.ok(j >= 0 && j <= 1 && M.wide >= -1 && M.wide <= 1 && M.lipUp >= 0 && M.lipUp <= 1);
    if (j > was + 1e-4) up = true;
    else if (j < was - 1e-4 && up) (peaks++, (up = false));
    was = j;
    max = Math.max(max, j);
  }
  assert.ok(peaks >= 8, `the jaw works: ${peaks} openings`);
  assert.ok(max > 0.4);
  // the m of 'ma': shut at its key, open at the a's
  const K = lipTrack('ma', 1);
  assert.ok(mouthAt(K, K.keys[0].t, M).jaw < 0.01);
  assert.ok(mouthAt(K, K.keys[1].t, M).jaw > 0.5);
  // no duration given: by its length, a longer line longer
  assert.ok(speechDuration('Done, and gladly.') < speechDuration(text));
  assert.ok(Math.abs(lipTrack(text).dur - speechDuration(text)) < 1e-9);
});

test('the state → the expression: the worst first; an agent\'s state off the simulation\'s fields', () => {
  assert.equal(expressionOf({}), 'calm');
  assert.equal(expressionOf({ talking: true }), 'calm', 'talking: the lips move over whatever it is');
  assert.equal(expressionOf({ firing: true }), 'strain');
  assert.equal(expressionOf({ straining: true }), 'strain');
  assert.equal(expressionOf({ angry: true, firing: true }), 'anger');
  assert.equal(expressionOf({ suppressed: true, firing: true }), 'fear');
  assert.equal(expressionOf({ afraid: true }), 'fear');
  assert.equal(expressionOf({ shouting: true, suppressed: true }), 'shout');
  assert.equal(expressionOf({ hurt: true, shouting: true, firing: true }), 'pain');
  assert.equal(expressionOf({ dead: true, hurt: true }), 'dead');
  for (const e of ['calm', 'strain', 'fear', 'pain', 'anger', 'shout', 'dead']) assert.ok(EXPRESSIONS[e], e);
  // the dead: eyes half shut, the jaw slack; fear: wide-eyed; pain: screwed shut, the brows down
  assert.ok(EXPRESSIONS.dead.lid > 0.4 && EXPRESSIONS.dead.lid < 0.7 && EXPRESSIONS.dead.jaw > 0.3);
  assert.ok(EXPRESSIONS.fear.lid < 0 && EXPRESSIONS.fear.browIn > 0.5);
  assert.ok(EXPRESSIONS.pain.lid > 0.6 && EXPRESSIONS.pain.browIn < -0.8 && EXPRESSIONS.pain.squint > 0.8);
  assert.ok(EXPRESSIONS.shout.jaw > 0.8);
  // an agent
  assert.equal(expressionOf(faceStateOf({ dead: true, flashUntil: 10 }, 10)), 'dead');
  // (the statuses, one list (story/agentStatus.js): asleep shows the sleeper's face, down shows pain)
  assert.equal(faceStateOf({ anim: 'sleep' }, 0).asleep, true);
  assert.equal(expressionOf(faceStateOf({ anim: 'sleep', hitAt: 0 }, 0.1)), 'asleep', 'asleep: neither pain nor fear shows');
  assert.equal(expressionOf(faceStateOf({ asleep: true }, 0)), 'asleep', 'a dog or an animal asleep');
  assert.ok(EXPRESSIONS.asleep.lid > 0.85 && EXPRESSIONS.asleep.jaw < 0.15, 'the lids shut, the jaw slack but shut');
  assert.equal(faceStateOf({ knockedUntil: 50 }, 10).down, true);
  assert.equal(expressionOf(faceStateOf({ down: true }, 0)), 'pain', 'down: wounded, in pain');
  assert.equal(faceStateOf({ state: 'investigate' }, 0).alerted, true);
  assert.equal(expressionOf(faceStateOf({ flashUntil: 10 }, 10.2)), 'strain', 'firing');
  assert.equal(expressionOf(faceStateOf({ flashUntil: 10 }, 12)), 'calm', 'a while since he fired');
  assert.equal(expressionOf(faceStateOf({ state: 'flee' }, 0)), 'fear');
  assert.equal(expressionOf(faceStateOf({ suppressed: true, flashUntil: 5 }, 5)), 'fear');
  assert.equal(expressionOf(faceStateOf({ hitAt: 4 }, 5)), 'pain', 'hit a second ago');
  assert.equal(expressionOf(faceStateOf({ hitAt: 4 }, 9)), 'calm');
  assert.equal(expressionOf(faceStateOf({ lastHitT: 8.5 }, 9)), 'pain', "the simulation's own: sim/wounds.js lastHitT");
  assert.equal(expressionOf(faceStateOf({ shotAt: { time: 8 } }, 9)), 'fear', 'a shot passed close a second ago: suppressed');
  assert.equal(expressionOf(faceStateOf({ shotAt: { time: 2 } }, 9)), 'calm');
  assert.equal(expressionOf(faceStateOf({ physio: { pain: 60 } }, 0)), 'pain');
  assert.equal(expressionOf(faceStateOf({ anim: 'fireCarry' }, 0)), 'strain');
  assert.equal(faceStateOf({ speech: { text: 'Halt' } }, 0).talking, true);
  assert.deepEqual(faceStateOf(null), {});
});

test('the level of detail: everything near, blinks further out, nothing beyond; the distances from the quality tier; a long lens and a close-up bring a face near', () => {
  // every tier has its distances, a better tier reaches further
  let pn = Infinity, pf = Infinity;
  for (const k of QUALITY_LEVELS) {
    const P = QUALITY_PRESETS[k];
    assert.ok(P.faceNear > 0 && P.faceFar > P.faceNear, k);
    assert.ok(P.faceNear < pn && P.faceFar < pf, `${k} reaches less far than the tier above`);
    pn = P.faceNear;
    pf = P.faceFar;
  }
  const hi = { near: QUALITY_PRESETS.high.faceNear, far: QUALITY_PRESETS.high.faceFar, zoom: 1 };
  const lo = { near: QUALITY_PRESETS.lowest.faceNear, far: QUALITY_PRESETS.lowest.faceFar, zoom: 1 };
  assert.equal(faceLod(1.5, hi), 2);
  assert.equal(faceLod(7, hi), 1);
  assert.equal(faceLod(30, hi), 0);
  assert.equal(faceLod(3, hi), 2);
  assert.equal(faceLod(3, lo), 1, 'the lowest tier: only blinks at 3 m');
  assert.equal(faceLod(7, lo), 0);
  // a close-up, and a long lens
  assert.equal(faceLod(40, hi, { closeUp: true }), 2);
  assert.equal(faceLod(12, { ...hi, zoom: 4 }), 2);
  // hysteresis: at the boundary it keeps the level it has
  const b = hi.near * 1.05;
  assert.equal(faceLod(b, hi, { now: 2 }), 2);
  assert.equal(faceLod(b, hi, { now: 1 }), 1);
  // the view's: the preset's distances, the lens' zoom (50° is 1)
  setFaceView(1, 2, 3, QUALITY_PRESETS.ultra, 50);
  assert.equal(faceView.near, QUALITY_PRESETS.ultra.faceNear);
  assert.ok(Math.abs(faceView.zoom - 1) < 1e-9);
  setFaceView(1, 2, 3, QUALITY_PRESETS.ultra, 12);
  assert.ok(faceView.zoom > 4);
  faceView.on = false;
});

test('a face\'s animation: nothing a frame at level 0, only the lids at 1, everything at 2; the dead do not blink', () => {
  const F = new FaceAnim({ seed: 5 });
  assert.equal(F.update(1 / 60, 0), true, 'its pose written once');
  for (let i = 0; i < 600; i++) assert.equal(F.update(1 / 60, 0), false, 'then nothing');
  assert.deepEqual([...F.A, ...F.B, ...F.G], new Array(12).fill(0));
  // level 1: it blinks (the lids shut and open again), nothing else moves
  let blinks = 0, shut = false;
  F.setState({ hurt: true });
  F.speak('Hello there, how are you?', 3);
  for (let i = 0; i < 60 * 30; i++) {
    F.update(1 / 60, 1);
    if (F.A[1] > 0.9 && !shut) (blinks++, (shut = true));
    if (F.A[1] < 0.1) shut = false;
    assert.equal(F.A[0], 0, 'the jaw still');
    assert.equal(F.B[0], 0, 'the brows still');
    assert.equal(F.A[1], F.A[2]);
  }
  assert.ok(blinks >= 3 && blinks <= 20, `${blinks} blinks in 30 s`);
  // level 2: the expression comes in, the lips move with the line, the eyes glance about
  F.speak('Hello there, how are you?', 3);
  // (6 s: his own glances come every 1.4 to 4.4 s at rest since FEAT-254, human.rig.json face.glanceEvery)
  let jawMax = 0, gx = new Set();
  for (let i = 0; i < 360; i++) {
    assert.equal(F.update(1 / 60, 2), true);
    jawMax = Math.max(jawMax, F.A[0]);
    gx.add(F.G[0].toFixed(2));
    for (const v of [...F.A, ...F.B, ...F.G]) assert.ok(Number.isFinite(v) && v >= -1 && v <= 1);
  }
  assert.ok(jawMax > 0.4, 'speaking');
  assert.ok(F.B[0] < -0.6, 'in pain: the brows down');
  assert.ok(gx.size > 1, 'the eyes move');
  // what he looks at: the eyes go there (within what eyes can turn)
  F.setState('calm').lookAt(0.3, -0.1);
  for (let i = 0; i < 60; i++) F.update(1 / 60, 2);
  assert.ok(Math.abs(F.G[0] - 0.3) < 0.06 && Math.abs(F.G[1] + 0.1) < 0.06);
  F.lookAt(2, 0);
  for (let i = 0; i < 60; i++) F.update(1 / 60, 2);
  assert.ok(F.G[0] <= 0.6 + 1e-9);
  // dead: lids half shut, the jaw slack, no blink, no glance; and still so with nothing running
  F.lookAt(null).setState({ dead: true });
  for (let i = 0; i < 240; i++) F.update(1 / 60, 2);
  const g0 = F.G[0];
  for (let i = 0; i < 600; i++) {
    F.update(1 / 60, 2);
    assert.ok(F.A[1] > 0.4 && F.A[1] < 0.75, 'half shut');
    assert.equal(F.G[0], g0);
  }
  assert.ok(F.A[0] > 0.3);
  F.update(1 / 60, 0);
  assert.ok(F.A[1] > 0.4 && F.A[0] > 0.3, 'the dead\'s face held at level 0');
  assert.equal(F.update(1 / 60, 0), false);
  // a soldier's eyes are behind his glasses: no lids, no gaze
  const S = new FaceAnim({ seed: 2, eyes: false });
  S.speak('Contact front!', 1);
  for (let i = 0; i < 30; i++) S.update(1 / 60, 2);
  assert.equal(S.A[1], 0);
  assert.ok(S.A[0] > 0);
  // two faces do not blink together
  const a = new FaceAnim({ seed: 1 }), b = new FaceAnim({ seed: 2 });
  assert.notEqual(a.blinkAt, b.blinkAt);
});

const tri = (m, P, t) => {
  const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
};
const posed = (m, p) => {
  const n = m.pos.length / 3, P = new Float32Array(n * 3), o = [];
  for (let i = 0; i < n; i++) {
    deformHead([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], m.id[i], [m.uv[i * 2], m.uv[i * 2 + 1]], p, o);
    P[i * 3] = o[0];
    P[i * 3 + 1] = o[1];
    P[i * 3 + 2] = o[2];
  }
  return P;
};

test('the lids: an almond open, shut edge to edge over the eyeball, outside it everywhere', () => {
  const up = [], lo = [];
  for (const side of [-1, 1])
    for (let u = -1; u <= 1.0001; u += 0.1) {
      // open: the upper edge above the lower, most at the middle; the corners meet
      lidPoint(side, u, 0, true, 0, 0, up);
      lidPoint(side, u, 0, false, 0, 0, lo);
      const gap = up[1] - lo[1];
      if (Math.abs(u) > 0.999) assert.ok(Math.abs(gap) < 2e-4, 'the corners meet');
      else assert.ok(gap > 0, 'open');
      if (Math.abs(u) < 0.05) assert.ok(gap > 0.007 && gap < 0.013, `an eye's opening at its middle: ${(gap * 1000).toFixed(1)} mm`);
      // shut: the upper edge down on (a little over) the lower
      lidPoint(side, u, 0, true, 1, 0, up);
      assert.ok(up[1] <= lo[1] + 5e-5, 'shut');
      assert.ok(lo[1] - up[1] < 0.0006);
      // wide-eyed: the upper edge higher than open
      const o0 = lidPoint(side, u, 0, true, 0, 0, [])[1], w = lidPoint(side, u, 0, true, -0.3, 0, [])[1];
      assert.ok(w >= o0 - 1e-12);
      // over the eyeball, not through it: every lid point further from the eye's middle than the ball's radius
      for (const v of [0, 0.5, 1])
        for (const upper of [true, false])
          for (const lid of [0, 0.5, 1]) {
            const p = lidPoint(side, u, v, upper, lid, 0.5, []);
            const r = Math.hypot(p[0] - side * FC.E[0], p[1] - FC.E[1], p[2] - FC.E[2]);
            assert.ok(r > FC.RE + 0.0005 && r < FC.RE + 0.002 + FC.FLARE * v * v);
            assert.ok(Math.abs(Math.hypot(p[3], p[4], p[5]) - 1) < 1e-9, 'a unit normal');
          }
    }
  // a squint raises the lower lid
  assert.ok(lidPoint(1, 0, 0, false, 0, 1, [])[1] > lidPoint(1, 0, 0, false, 0, 0, [])[1]);
  assert.ok(FC.RLU > FC.RLL && FC.RLL > FC.RE, 'the upper lid over the lower, both over the eyeball');
});

test('the bare head with the rig: eyeballs and lids in their pits, the mouth cut; valid geometry at rest and in every pose', () => {
  const m = SC.polygonize('faceBare', null, 0.003);
  assert.deepEqual({ eyes: m.face.eyes, mouth: m.face.mouth }, { eyes: true, mouth: true });
  assert.ok(m.face.cut >= 10, `the cut's vertices: ${m.face.cut}`);
  const n = m.pos.length / 3;
  assert.equal(m.nrm.length, n * 3);
  assert.equal(m.id.length, n);
  assert.equal(m.uv.length, n * 2);
  assert.equal(m.ao.length, n);
  for (const i of m.idx) assert.ok(i < n);
  for (const a of [m.pos, m.nrm, m.uv, m.ao]) for (const v of a) assert.ok(Number.isFinite(v));
  const ids = new Map();
  for (const id of m.id) ids.set(id, (ids.get(id) ?? 0) + 1);
  for (const id of [1, 19, FID.lid, FID.mouth, FID.teeth, FID.eye]) assert.ok(ids.get(id) > 20, `id ${id}`);
  assert.ok(!ids.has(16), 'no painted eyeball');
  assert.ok(!ids.has(2) && !ids.has(7), 'shaven, no glasses');
  // the skin is marked (no eyes painted on it); two eyeballs, each a cap round its middle
  let L = 0, R = 0;
  for (let i = 0; i < n; i++) {
    if (m.id[i] === 1) assert.ok(m.uv[i * 2] === 1 || m.uv[i * 2] === 2, "marked (2: a lip's rim)");
    if (m.id[i] !== FID.eye) continue;
    const sx = m.pos[i * 3] < 0 ? -1 : 1;
    sx < 0 ? R++ : L++;
    assert.ok(Math.abs(Math.hypot(m.pos[i * 3] - sx * FC.E[0], m.pos[i * 3 + 1] - FC.E[1], m.pos[i * 3 + 2] - FC.E[2]) - FC.RE) < 1e-6);
    assert.ok(Math.hypot(m.uv[i * 2], m.uv[i * 2 + 1]) <= 1 + 1e-6, 'its uv within its radius');
  }
  assert.ok(L === R && L > 50);
  // at rest the rig moves nothing (the shader's maths on the sculpt's own vertices)
  const P0 = posed(m, pose());
  let worst = 0;
  for (let i = 0; i < n * 3; i++) worst = Math.max(worst, Math.abs(P0[i] - m.pos[i]));
  assert.ok(worst < 2e-6, `at rest: ${worst}`);
  // no triangle of the added parts is degenerate, and each faces along its normals
  const first = m.id.findIndex((id) => id >= 20);
  for (let t = 0; t < m.idx.length; t += 3) {
    if (m.idx[t] < first || m.id[m.idx[t]] < 20) continue;
    if (m.uv[m.idx[t] * 2 + 1] > 3.5) continue; // (a lash: both its faces)
    const N = tri(m, m.pos, t);
    assert.ok(Math.hypot(...N) > 1e-10, 'a triangle with an area');
    let d = 0;
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) d += N[c] * m.nrm[m.idx[t + k] * 3 + c];
    assert.ok(d > 0, 'wound to face out');
  }
  // the mouth: shut at rest (the lips' edges together), open with the jaw: the lower lip's edge
  // down from the upper's by centimetres at the middle, the corners nearly together
  const lipEdge = (P) => {
    let up = -Infinity, dn = Infinity, upC = null, dnC = null;
    for (let i = 0; i < n; i++) {
      if (m.id[i] !== 1 || m.pos[i * 3 + 2] < 0.08 || Math.abs(m.pos[i * 3]) > 0.004) continue;
      const f = m.pos[i * 3 + 1] - mouthY(m.pos[i * 3]);
      if (Math.abs(f) > 3 * FC.NUDGE) continue;
      if (f > 0) upC = P[i * 3 + 1];
      else dnC = P[i * 3 + 1];
    }
    return [upC, dnC, up, dn];
  };
  const [u0, d0] = lipEdge(m.pos);
  assert.ok(u0 != null && d0 != null, 'both lips have an edge on the line');
  assert.ok(u0 - d0 < 3 * FC.NUDGE && u0 > d0, 'shut at rest');
  const PJ = posed(m, pose({ jaw: 1 }));
  const [u1, d1] = lipEdge(PJ);
  assert.ok(Math.abs(u1 - u0) < 1e-6, 'the upper lip stays');
  assert.ok(u1 - d1 > 0.015 && u1 - d1 < 0.035, `open: ${((u1 - d1) * 1000).toFixed(1)} mm`);
  // the jaw's weight: 1 on the chin, 0 on the upper lip, the nose, the brow and the nape
  assert.ok(jawWeight(0, -0.09, 0.07) > 0.99);
  assert.equal(jawWeight(0, -0.04, 0.09), 0);
  assert.equal(jawWeight(0, 0.04, 0.08), 0);
  assert.equal(jawWeight(0, -0.08, -0.05), 0);
  assert.ok(Math.abs(jawWeight(FC.MW, mouthY(FC.MW), 0.085) - 0.35) < 0.02, 'the corner goes part of the way');
  // every pose: finite, the skull's top and back unmoved, no vertex thrown far
  for (const p of [pose({ jaw: 1, wide: 1, lipUp: 1, corner: 1, browIn: 1, browOut: 1, lid: 1, squint: 1, gx: 0.6, gy: 0.4 }), pose({ jaw: 0.5, wide: -1, corner: -1, browIn: -1, browOut: -1, lid: -0.3, gx: -0.6, gy: -0.4 })]) {
    const P = posed(m, p);
    for (let i = 0; i < n; i++) {
      const dx = P[i * 3] - m.pos[i * 3], dy = P[i * 3 + 1] - m.pos[i * 3 + 1], dz = P[i * 3 + 2] - m.pos[i * 3 + 2];
      const d = Math.hypot(dx, dy, dz);
      assert.ok(Number.isFinite(d) && d < 0.04);
      if (m.pos[i * 3 + 2] < -0.02 || m.pos[i * 3 + 1] > 0.08) assert.ok(d < 1e-6, 'the skull holds still');
    }
    // the eyeball stays a ball in its place, turned
    for (let i = 0; i < n; i++)
      if (m.id[i] === FID.eye) {
        const sx = m.pos[i * 3] < 0 ? -1 : 1;
        assert.ok(Math.abs(Math.hypot(P[i * 3] - sx * FC.E[0], P[i * 3 + 1] - FC.E[1], P[i * 3 + 2] - FC.E[2]) - FC.RE) < 1e-6);
      }
  }
  // the gaze: the pupil (the eyeball's front) turns to his left with gazeX > 0, up with gazeY > 0
  const front = deformHead([FC.E[0], FC.E[1], FC.E[2] + FC.RE], FID.eye, [0, 0], pose({ gx: 0.4, gy: 0.2 }), []);
  assert.ok(front[0] > FC.E[0] + 0.003 && front[1] > FC.E[1] + 0.001);
});

test('the soldier\'s head: a mouth that opens in his beard, his own eyes (his sunglasses an object he wears, FEAT-198); the far sculpts as they were (painted)', () => {
  const s = SC.polygonize('face', null, 0.003);
  assert.deepEqual({ eyes: s.face.eyes, mouth: s.face.mouth }, { eyes: true, mouth: true });
  const ids = new Set(s.id);
  for (const id of [2, 8, FID.mouth, FID.teeth, FID.eye, FID.lid]) assert.ok(ids.has(id), `id ${id}`);
  assert.ok(!ids.has(7), 'no sculpted sunglasses lenses (id 7)');
  // beyond the rig's spacing: no parts, the bare head's eyes sculpted in and painted
  assert.ok(0.0045 > FACE_REAL_H && 0.003 <= FACE_REAL_H);
  const far = SC.polygonize('faceBare', null, 0.0095);
  assert.equal(far.face, undefined);
  const fid = new Set(far.id);
  assert.ok(fid.has(16) && !fid.has(FID.eye) && !fid.has(FID.mouth));
  for (let i = 0; i < far.id.length; i++) if (far.id[i] === 1) assert.equal(far.uv[i * 2], 0, 'not marked: its eyes painted');
});

test('the shader\'s pieces: the pose\'s uniforms, the rig in the vertex shader with the rig\'s measures', () => {
  for (const u of ['uFA', 'uFB', 'uFG']) assert.ok(GARMENT_UNIFORMS.includes(u), u);
  assert.ok(!GARMENT_VERT_NORMAL.includes('FACE_SHAPE'), "the face's own shape put in");
  assert.ok(GARMENT_VERT_NORMAL.includes('uFace.z') && GARMENT_VERT_NORMAL.includes('objectNormal='));
  assert.ok(GARMENT_VERT.includes('if(fHead)transformed=fP;'));
  for (const v of [FC.E[2], FC.RLU, FC.RLL, FC.TH, FC.AU, FC.AL, FC.JAW, FC.MW]) assert.ok(FACE_VERT.includes(String(v)), `the measure ${v}`);
  assert.ok(!/NaN|undefined/.test(FACE_VERT));
  for (const id of [20, 21, 22, 23]) assert.ok(GARMENT_FRAG.includes(`id==${id}`), `id ${id} shaded`);
  // (braces balanced: a slip there is a shader that does not compile)
  const bal = (s) => [...s].reduce((a, c) => a + (c === '{' ? 1 : c === '}' ? -1 : 0), 0);
  assert.equal(bal(GARMENT_VERT_NORMAL), 0);
  assert.equal(bal(GARMENT_FRAG), 0);
});

test('a figure\'s face: its pose the material\'s uniforms, level by the camera\'s distance, speech, the head turned to what he looks at; the cost of a face', async () => {
  const THREE = await import('three');
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  const fig = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  const U = fig.mat.userData.garment;
  assert.equal(U.uFA.value, fig.face.A, 'no copy a frame');
  assert.equal(U.uFB.value, fig.face.B);
  assert.equal(U.uFG.value, fig.face.G);
  assert.equal(fig.face.eyes, true, 'a bare head: eyes');
  fig.group.updateMatrixWorld(true);
  // no view (a lab, a test): everything
  faceView.on = false;
  fig.say('Good evening to you, Captain.', 2);
  let jaw = 0;
  for (let i = 0; i < 60; i++) (fig.update(1 / 60), (jaw = Math.max(jaw, fig.face.A[0])));
  assert.equal(fig.faceLevel, 2);
  assert.ok(jaw > 0.3, 'his lips move');
  // the view far off: nothing; nearer: blinks; near: all; a close-up from afar: all
  setFaceView(0, 1.6, 100, QUALITY_PRESETS.high, 50);
  fig.update(1 / 60);
  assert.equal(fig.faceLevel, 0);
  assert.equal(fig.face.A[0], 0);
  setFaceView(0, 1.6, 8, QUALITY_PRESETS.high, 50);
  fig.update(1 / 60);
  assert.equal(fig.faceLevel, 1);
  assert.equal(faceView.blinking, 1);
  setFaceView(0, 1.6, 2, QUALITY_PRESETS.high, 50);
  fig.update(1 / 60);
  assert.equal(fig.faceLevel, 2);
  setFaceView(0, 1.6, 100, QUALITY_PRESETS.high, 50);
  fig.faceCloseUp = true;
  fig.update(1 / 60);
  assert.equal(fig.faceLevel, 2);
  fig.faceCloseUp = false;
  setFaceView(0, 1.6, 40, QUALITY_PRESETS.high, 6);
  fig.update(1 / 60);
  assert.equal(fig.faceLevel, 2, 'a long lens');
  // on its low meshes (far from the camera): no face parts to move
  fig.detail = false;
  fig.update(1 / 60);
  assert.equal(fig.faceLevel, 0);
  fig.detail = true;
  // what he looks at: off to his left and up; the head turns part of the way, the eyes the rest
  faceView.on = false;
  fig.play('idle', { fade: 0 });
  const head0 = new THREE.Quaternion();
  for (let i = 0; i < 30; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  fig.bones.head.getWorldQuaternion(head0);
  const hp = fig.bones.head.getWorldPosition(new THREE.Vector3());
  fig.setLookAt(new THREE.Vector3(hp.x + 2, hp.y + 0.5, hp.z + 2));
  for (let i = 0; i < 120; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  const head1 = fig.bones.head.getWorldQuaternion(new THREE.Quaternion());
  const turned = head0.angleTo(head1);
  assert.ok(turned > 0.15 && turned < 0.8, `the head turned ${turned.toFixed(2)} rad`);
  assert.ok(Math.hypot(fig.face.G[0], fig.face.G[1]) > 0.05, 'the eyes the rest');
  const f0 = new THREE.Vector3(0, 0, 1).applyQuaternion(head0), f1 = new THREE.Vector3(0, 0, 1).applyQuaternion(head1);
  assert.ok(f1.x > f0.x, 'towards it (his left)');
  fig.setLookAt(null);
  for (let i = 0; i < 180; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  assert.ok(head0.angleTo(fig.bones.head.getWorldQuaternion(new THREE.Quaternion())) < 0.03, 'and back');
  // the cost of a face a frame (the logic; the vertex shader does the rest): well under a tenth of a millisecond
  const cost = (lv, say) => {
    const F = new FaceAnim({ seed: 9 });
    F.setState({ hurt: true });
    const N = 20000;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      if (say && i % 300 === 0) F.speak('Cut the lines! Cut them! All hands, make sail.', 5);
      F.update(1 / 60, lv);
    }
    return ((performance.now() - t0) / N) * 1000;
  };
  cost(2, true);
  const c2 = cost(2, true), c1 = cost(1, false), c0 = cost(0, false);
  console.log(`# a face a frame: full ${c2.toFixed(2)} µs, blinks ${c1.toFixed(2)} µs, none ${c0.toFixed(3)} µs`);
  assert.ok(c2 < 100 && c1 < 50 && c0 < 20);
  faceView.on = false;
});

/* ---- the face's realism: the corners sealed, the eyes' opening, a beard the same both sides ---- */

/** Rays at the mouth (both corners and between them, from the front and ~35° aside, above and below): → how many first meet a face turned away (a hole: the head's inside seen through). */
function mouthHoles(m, P) {
  const I = m.idx, N = m.nrm, T = [];
  for (let t = 0; t < I.length; t += 3) {
    const cy = (P[I[t] * 3 + 1] + P[I[t + 1] * 3 + 1] + P[I[t + 2] * 3 + 1]) / 3;
    if (cy > -0.1 && cy < -0.01) T.push(I[t], I[t + 1], I[t + 2]);
  }
  let holes = 0, rays = 0;
  for (const sx of [-1, 1])
    for (let x = 0.012; x <= 0.034; x += 0.004)
      for (let y = -0.064; y <= -0.04; y += 0.004)
        for (const yaw of [-0.6, 0, 0.6])
          for (const pit of [-0.3, 0.3]) {
            const D = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];
            const O = [sx * x - D[0] * 0.1, y - D[1] * 0.1, 0.09 - D[2] * 0.1];
            let best = 1e9, bi = -1;
            for (let k = 0; k < T.length; k += 3) {
              const a = T[k] * 3, b = T[k + 1] * 3, c = T[k + 2] * 3;
              const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
              const p = [D[1] * e2[2] - D[2] * e2[1], D[2] * e2[0] - D[0] * e2[2], D[0] * e2[1] - D[1] * e2[0]];
              const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
              if (Math.abs(det) < 1e-14) continue;
              const s = [O[0] - P[a], O[1] - P[a + 1], O[2] - P[a + 2]];
              const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
              if (u < 0 || u > 1) continue;
              const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
              const v = (D[0] * q[0] + D[1] * q[1] + D[2] * q[2]) / det;
              if (v < 0 || u + v > 1) continue;
              const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
              if (tt > 1e-6 && tt < best) (best = tt), (bi = k);
            }
            if (bi < 0) continue; // (past the band of triangles looked at)
            rays++;
            let d = 0;
            for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) d += N[T[bi + j] * 3 + c] * D[c];
            if (d > 0) holes++;
          }
  return { holes, rays };
}

test("the mouth's corners are sealed: no ray at the mouth sees through to the head's inside, shut or open (the black pits by its corners)", () => {
  const m = SC.polygonize('faceBare', null, 0.003);
  for (const jaw of [0, 0.8]) {
    const r = mouthHoles(m, jaw ? posed(m, pose({ jaw })) : m.pos);
    assert.ok(r.rays > 300, `rays: ${r.rays}`);
    assert.equal(r.holes, 0, `jaw ${jaw}: ${r.holes} of ${r.rays} rays through a hole`);
  }
  // (the sculpt's field has no hidden void under the skin by the mouth: the folds from the nose let in, not carved)
  const sz = (x, y) => {
    for (let z = 0.13; z > 0.04; z -= 0.0002) if (SC.mapReal('faceBare', x, y, z) < 0) return z;
    return NaN;
  };
  for (const x of [0.022, 0.026, 0.03, 0.034])
    for (const y of [-0.042, -0.046, -0.05]) {
      const z0 = sz(x, y);
      for (let z = z0 - 0.0004; z > z0 - 0.012; z -= 0.0004) assert.ok(SC.mapReal('faceBare', x, y, z) < 0, `a void under the skin at ${x}, ${y}, ${z.toFixed(4)}`);
    }
});

test("the eyes' opening: a relaxed lid over the top of the iris, the lower lid at its foot, the lids rooted in the skin round the pit", () => {
  const IRIS = 0.425 * FC.RE; // (garment.js eyeSurf: the iris's edge at 0.425 of the ball's radius)
  const up = lidPoint(1, 0, 0, true, 0, 0, []), lo = lidPoint(1, 0, 0, false, 0, 0, []);
  const top = up[1] - FC.E[1], bot = FC.E[1] - lo[1];
  assert.ok(top < IRIS - 0.0006 && top > IRIS - 0.0025, `the upper lid over the iris's top by ${((IRIS - top) * 1000).toFixed(1)} mm`);
  assert.ok(bot > IRIS - 0.0015 && bot < IRIS + 0.0008, `the lower lid by the iris's foot: ${((IRIS - bot) * 1000).toFixed(1)} mm over it`);
  assert.ok(top + bot > 0.0075 && top + bot < 0.0095, `the opening ${((top + bot) * 1000).toFixed(1)} mm`);
  // each lid's root in the skin (no gap round it into the pit), its middle near the pit's wall (no well round the eye)
  for (const upper of [true, false])
    for (let u = -1; u <= 1.0001; u += 0.25) {
      const r = lidPoint(1, u, 1, upper, 0, 0, []);
      assert.ok(SC.mapReal('faceBare', r[0], r[1], r[2]) < -0.0004, `${upper ? 'upper' : 'lower'} lid's root at u ${u.toFixed(2)} in the skin`);
      const mid = lidPoint(1, u, 0.5, upper, 0, 0, []);
      assert.ok(SC.mapReal('faceBare', mid[0], mid[1], mid[2]) < 0.0035, `${upper ? 'upper' : 'lower'} lid's middle at u ${u.toFixed(2)} by the pit's wall`);
    }
  // the lashes: out from the upper lid's edge and up; folded to nothing when not shown
  const e = lidPoint(1, 0.2, 0, true, 0, 0, []);
  const tip = lashAt(lidPoint(1, 0.2, 0, true, 0, 0, []), true, 0.2, 1, 1), none = lashAt(lidPoint(1, 0.2, 0, true, 0, 0, []), true, 0.2, 1, 0);
  assert.ok(tip[1] > e[1] + 0.002 && tip[2] > e[2] + 0.002, 'a lash out and up');
  assert.ok(Math.hypot(none[0] - e[0], none[1] - e[1], none[2] - e[2]) < 0.0005, 'folded');
});

test('a beard: the same on both sides of his face, over the jaw and chin, not over the lips', () => {
  for (let x = 0; x <= 0.09; x += 0.01)
    for (let y = -0.14; y <= 0.02; y += 0.01) for (const z of [-0.02, 0.03, 0.08]) assert.equal(beardMask(x, y, z), beardMask(-x, y, z));
  assert.ok(beardMask(0, -0.09, 0.08) > 0.9, 'the chin');
  assert.ok(beardMask(0.06, -0.06, 0.04) > 0.9, 'the jaw');
  assert.equal(beardMask(0, -0.053, 0.095), 0, 'not the lips');
  assert.equal(beardMask(0.03, 0.02, 0.08), 0, 'not the eyes');
  const m = SC.polygonize('faceBare', null, 0.003);
  const B = beardShell(m.pos, m.nrm, m.idx, m.id);
  const side = [0, 0].map(() => ({ a: 0, x: 0, y: 0, z: 0 }));
  const P = m.pos;
  for (let t = 0; t < B.idx.length; t += 3) {
    const v = [0, 1, 2].map((k) => B.verts[B.idx[t + k]]);
    const c = [0, 1, 2].map((k) => (P[v[0] * 3 + k] + P[v[1] * 3 + k] + P[v[2] * 3 + k]) / 3);
    const e1 = [0, 1, 2].map((k) => P[v[1] * 3 + k] - P[v[0] * 3 + k]), e2 = [0, 1, 2].map((k) => P[v[2] * 3 + k] - P[v[0] * 3 + k]);
    const a = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
    const S = side[c[0] < 0 ? 0 : 1];
    S.a += a;
    S.x += Math.abs(c[0]) * a;
    S.y += c[1] * a;
    S.z += c[2] * a;
  }
  assert.ok(side[0].a > 0.005, `a beard's area: ${(side[0].a * 1e4).toFixed(0)} cm²`);
  assert.ok(Math.abs(side[0].a - side[1].a) / side[0].a < 0.03, 'as much on each side');
  for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(side[0][k] / side[0].a - side[1][k] / side[1].a) < 0.002, `its middle mirrored (${k})`);
  // standing off the skin, fuller at the chin than on the cheek
  let chin = 0, cheek = 1;
  B.verts.forEach((v, j) => {
    const x = P[v * 3], y = P[v * 3 + 1], o = B.off[j];
    if (Math.abs(x) < 0.01 && y < -0.085 && y > -0.1) chin = Math.max(chin, o);
    if (Math.abs(x) > 0.05 && y > -0.04 && y < -0.02) cheek = Math.min(cheek, o);
  });
  assert.ok(chin > 0.007 && cheek < chin, `chin ${(chin * 1000).toFixed(1)} mm, cheek ${(cheek * 1000).toFixed(1)} mm`);
});
