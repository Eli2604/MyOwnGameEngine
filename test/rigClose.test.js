// WP-RIGCLOSE (FEAT-446 stage 3, the lead's shots of the Rig's close-ups): with the outlines gone, the legs looked stitched
// to the body and the arms torn at the shoulder. The cause: the skin weights jumped in one edge where the sculpted groups
// or a limb's two segments meet (the bare body's trunk all hips against its legs all thigh round the seat; the left leg
// against the right at the crotch; the upper arm against the forearm in the elbow's crease; the chest against three
// quarters arm round the shoulder), so a pose stretched that one edge many times over. operator/rig.js limbAlong,
// armWeights and the crotch's blend make the weights continuous by place; smoothSkinSeams smooths what is left on the
// bare body (one closed mesh). Numbers: human.rig.json tuning, group skinSeam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);

const R = await import('../src/operator/rig.js');

/** The largest jump of the weights along an edge (half the summed difference, 0..1), and how many edges jump past j. */
function jumps(g, j = 0.25) {
  const SI = g.attributes.skinIndex.array, SW = g.attributes.skinWeight.array, I = g.index.array;
  const w = (i) => {
    const o = new Map();
    for (let k = 0; k < 4; k++) if (SW[i * 4 + k] > 0) o.set(SI[i * 4 + k], (o.get(SI[i * 4 + k]) ?? 0) + SW[i * 4 + k]);
    return o;
  };
  let max = 0, n = 0;
  for (let t = 0; t < I.length; t += 3)
    for (const [a, b] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) {
      const A = w(a), B = w(b);
      let s = 0;
      for (const k of new Set([...A.keys(), ...B.keys()])) s += Math.abs((A.get(k) ?? 0) - (B.get(k) ?? 0));
      s /= 2;
      if (s > max) max = s;
      if (s > j) n++;
    }
  return { max, n };
}
/** The most an edge of mesh m is stretched in the pose it is in now (posed length over bind length). */
function stretch(m) {
  const g = m.geometry, P = g.attributes.position.array, I = g.index.array, n = P.length / 3;
  const B = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) m.getVertexPosition(i, v), B.set([v.x, v.y, v.z], i * 3);
  const L = (X, a, b) => Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]);
  let max = 0;
  for (let t = 0; t < I.length; t += 3)
    for (const [a, b] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]]]) {
      const b0 = L(P, a, b);
      if (b0 > 1e-4) max = Math.max(max, L(B, a, b) / b0);
    }
  return max;
}

test('the rules: skinSeam in the human rig file\'s tuning', () => {
  const rig = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8'));
  const T = rig.rigs?.human?.tuning ?? rig.tuning ?? Object.values(rig.rigs ?? {})[0]?.tuning;
  for (const k of ['jump', 'band', 'passes', 'mid', 'crease', 'shoulder', 'shoulderFade', 'wrist', 'wristR', 'wristRFade', 'tuck', 'tuckLen', 'tuckOff', 'tuckKeep', 'elbow']) {
    assert.ok(T?.[`skinSeam.${k}`], `skinSeam.${k} in the file`);
    assert.deepEqual(R.SKIN_SEAM[k], T[`skinSeam.${k}`].value, `${k} read from it`);
  }
});

test('smoothSkinSeams: a jump across a strip smoothed into a ramp; nothing far from it changed', () => {
  // (a strip of 40 squares along x, 1 cm apart: the left half all hips, the right all thighL)
  const N = 41, pos = [], idx = [];
  for (let i = 0; i < N; i++) pos.push(i * 0.01, 0, 0, i * 0.01, 0.01, 0);
  for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  const n = N * 2, SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) (SI[v * 4] = pos[v * 3] < 0.2 ? R.BI.hips : R.BI.thighL), (SW[v * 4] = 1);
  const changed = R.smoothSkinSeams({ SI, SW }, Float32Array.from(pos), Uint32Array.from(idx), { jump: 0.25, band: 0.05, passes: 60 });
  assert.ok(changed > 0 && changed <= 24, `the band only (${changed})`);
  const thigh = (v) => {
    let s = 0;
    for (let k = 0; k < 4; k++) if (SI[v * 4 + k] === R.BI.thighL) s += SW[v * 4 + k];
    return s;
  };
  let last = -1;
  for (let i = 0; i < N; i++) {
    const t = thigh(i * 2);
    assert.ok(t >= last - 1e-6, 'a ramp, rising');
    last = t;
    if (i < N - 1) assert.ok(Math.abs(thigh((i + 1) * 2) - t) < 0.25, `no jump past 0.25 at ${i}`);
    for (let k = 0; k < 4; k++) assert.ok(SW[i * 8 + k] >= 0);
  }
  assert.equal(thigh(0), 0, 'far left as weighed');
  assert.equal(thigh((N - 1) * 2), 1, 'far right as weighed');
  assert.equal(R.smoothSkinSeams({ SI, SW }, Float32Array.from(pos), Uint32Array.from(idx), { jump: 0.25, band: 0.05, passes: 0 }), 0, 'no passes: none');
});

// (at the game level, the figures' close one: the low level's edges are ~2 cm, a smooth fade there is a quarter an edge)
test('the bare body\'s weights: no seam left (the legs not stitched on, the shoulders not torn); the legs\' and the clothed body\'s smaller', async () => {
  const [anat] = await R.loadAnatAssets({ lod: 'game', sync: true });
  const J = jumps(anat);
  assert.ok(J.max < 0.3, `the bare body's largest jump ${J.max.toFixed(2)} (it was 1: all hips to all thigh in one edge)`);
  const A = await R.loadOperatorAssets({ lod: 'game', sync: true, distant: false });
  const legs = jumps(A.person[1]);
  assert.ok(legs.max < 0.3, `the legs' largest jump ${legs.max.toFixed(2)} (the crotch's and knee's crease)`);
  const body = jumps(A.person[0], 0.5);
  assert.ok(body.n < 40, `the clothed body's edges jumping past 0.5: ${body.n} (were 440: the shoulder and the elbow's crease)`);
});

test('posed: a crouch stretches no edge of the bare body or the legs many times over', async () => {
  const A = await R.loadOperatorAssets({ lod: 'game', sync: true, distant: false });
  const [anat] = await R.loadAnatAssets({ lod: 'game', sync: true });
  const fig = new R.OperatorFigure(A);
  fig.play('crouch', { fade: 0 });
  for (let i = 0; i < 20; i++) fig.update(1 / 30);
  const m = fig.lod.find(([, k, i]) => k === 'person' && i === 0)[0];
  const legs = fig.lod.find(([, k, i]) => k === 'person' && i === 1)[0];
  fig.group.updateMatrixWorld(true);
  m.skeleton.update();
  const was = m.geometry;
  m.geometry = anat;
  const sAnat = stretch(m);
  m.geometry = was;
  const sBody = stretch(m), sLegs = stretch(legs);
  // (at game: the bare body 62 → 7, the legs 10 → 3, the clothed body 2.8 → 1.3)
  assert.ok(sAnat < 15, `the bare body ${sAnat.toFixed(1)}`);
  assert.ok(sLegs < 6, `the legs ${sLegs.toFixed(1)}`);
  assert.ok(sBody < 4, `the clothed body ${sBody.toFixed(1)}`);
});

test('the cached weights: a new builder version (skin 2) and the seam\'s numbers in the inputs\' key', () => {
  const src = fs.readFileSync(new URL('../src/operator/rig.js', import.meta.url), 'utf8');
  assert.match(src, /builderVersion\('skin', 2, \[[^\]]*smoothSkinSeams/);
  assert.match(src, /JSON\.stringify\(SKIN_SEAM\)/);
  assert.match(src, /if \(SEAM_PARTS\.has\(skin\)\) \{/);
});
