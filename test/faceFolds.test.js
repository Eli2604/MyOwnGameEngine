// FEAT-463 stage 2 with FEAT-287 (WP-FACEFOLDS; docs/engine/people/age-and-skin.md "Folds by the expression's action units"):
// the skin's expression folds driven by the face's action units, each side its own, as the reference bust drives its folds by
// FACS-like weights: the forehead's lines by the brow raisers, the frown's "11" and the procerus by the brow lowerer, the crow's
// feet by the cheek raiser and the smile, the nose's bridge lines by the nose wrinkler, the nasolabial fold by the smile; at
// rest only the age's own lines; at the close and near rungs only (face.json wrinkles.folds.rung); WebGL and WebGPU alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WRINKLES, WRINKLE_GLSL, FOLD_AUS, FOLD_RUNG, foldAUs, poseAUs, foldWeights, foldsOf, foldLines, wrinkleLines, wrinkleMasks,
} from '../src/operator/faceWrinkles.js';
import { RUNG } from '../src/render/people.js';
import { FaceAnim, LIFE } from '../src/operator/faceAnim.js';
import { faceShapeWeights } from '../src/operator/faceShapes.js';

const SRC = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');
const META = JSON.parse(readFileSync(new URL('../public/library/objects/anatomy/heads/ict-face/head.json', import.meta.url), 'utf8'));
const NAMES = META.exprs.map((e) => e.name);
const A = (k, s) => FOLD_AUS.indexOf(k) * 2 + s; // (s 0 his left, head-local x > 0; 1 his right)
const ZERO = new Float32Array(12);
/** One action unit (or several) on one side (0 left, 1 right, 2 both) → foldWeights. */
const only = (list, side = 2) => {
  const au = new Float32Array(14);
  for (const k of list) for (const s of side === 2 ? [0, 1] : [side]) au[A(k, s)] = 1;
  return foldWeights(au);
};
/** The largest of foldLines over a little patch round [x, y] (z fixed): the lines' pattern sampled finely. */
const peak = (S, x, y, z, r = 0.004, ag = 0.3) => {
  let m = -9;
  for (let dx = -r; dx <= r; dx += 0.0002) for (let dy = -r; dy <= r; dy += 0.0002) m = Math.max(m, foldLines([x + dx, y + dy, z], S, ag));
  return m;
};

test('the rules: the action units from the ICT shapes that exist, the folds at the close and near rungs', () => {
  const S = WRINKLES.folds.shapes;
  assert.deepEqual(Object.keys(S).filter((k) => k !== '_').sort(), [...FOLD_AUS].sort());
  for (const k of FOLD_AUS)
    for (const n of Object.keys(S[k]).filter((q) => q !== '_')) assert.ok(NAMES.includes(n) || (NAMES.includes(n + '_L') && NAMES.includes(n + '_R')), `${k}: ${n} an ICT shape`);
  assert.equal(FOLD_RUNG, RUNG.NEAR, 'close and near, not the far rungs');
  assert.ok(WRINKLES.nose.weight > 0 && WRINKLES.nose.freq > 0);
});

test('at rest only the age\'s own lines; past the rung none of the expression', () => {
  const au = new Float32Array(14);
  assert.deepEqual(Array.from(foldWeights(au)), Array.from(ZERO), 'no action unit: no expression');
  const S = only(['inner', 'outer', 'down', 'cheek', 'smile', 'lipUp', 'nose']);
  assert.ok(S.some((v) => v > 0));
  assert.deepEqual(Array.from(foldsOf(new Float32Array(14).fill(1), false)), Array.from(ZERO), 'off past the rung');
  assert.deepEqual(Array.from(foldsOf(null, true)), Array.from(ZERO));
  // a pose at rest is the age's lines alone, as before
  for (const h of [[0, 0.07, 0.1], [0.058, 0.012, 0.05], [0.02, -0.03, 0.09], [0.006, 0.04, 0.1]])
    assert.ok(Math.abs(wrinkleLines(h, [0, 0, 0, 0], [0, 0, 0, 0], 0.6) - foldLines(h, ZERO, 0.6)) < 1e-9);
});

test('each action unit deepens its own lines', () => {
  // the brow raisers: the forehead; the inner its middle more, the outer its sides more
  const inner = only(['inner']), outer = only(['outer']);
  assert.ok(peak(inner, 0, 0.07, 0.1) > peak(ZERO, 0, 0.07, 0.1) + 0.5, 'the inner brows up: the forehead\'s middle');
  assert.ok(peak(outer, 0.035, 0.07, 0.09) > peak(ZERO, 0.035, 0.07, 0.09) + 0.5, 'the outer brows up: its sides');
  assert.ok(inner[8] > inner[0] && outer[0] > outer[8]);
  assert.equal(inner[11], 1, 'the inner brows bow the lines up (the arch)');
  // the brow lowerer: the frown's "11" and the procerus
  const down = only(['down']);
  assert.ok(peak(down, 0.006, 0.04, 0.1, 0.001) > peak(ZERO, 0.006, 0.04, 0.1, 0.001) + 0.5, 'the frown\'s lines');
  assert.ok(foldLines([0, 0.024, 0.105], down, 0.3) > foldLines([0, 0.024, 0.105], ZERO, 0.3) + 0.4, 'the procerus');
  // the cheek raiser and the smile: the crow's feet; the smile the fold too
  const cheek = only(['cheek']), smile = only(['smile']);
  const crow = (S) => peak(S, WRINKLES.fan.c[0] + 0.014, WRINKLES.fan.c[1], 0.06, 0.006);
  assert.ok(crow(cheek) > crow(ZERO) + 0.3 && crow(smile) > crow(ZERO) + 0.3, 'the crow\'s feet');
  const naso = (S) => peak(S, 0.0138 + 0.35 * 0.03, -0.03, 0.09, 0.002);
  assert.ok(naso(smile) > naso(ZERO) + 0.2, 'the nasolabial fold deeper with the smile');
  // the nose wrinkler: the lines across the nose's bridge (none there at rest), the fold and the procerus a little
  const nose = only(['nose']), NO = WRINKLES.nose;
  assert.ok(peak(nose, NO.c[0], NO.c[1], 0.105, 0.003) > 0.5 && peak(ZERO, NO.c[0], NO.c[1], 0.105, 0.003) < 0.05, 'the bridge\'s lines');
  assert.ok(naso(nose) > naso(ZERO) && nose[10] > 0);
});

test('each side its own: a one-sided action unit lines that side only', () => {
  for (const k of ['outer', 'cheek', 'smile', 'nose']) {
    const L = only([k], 0), R = only([k], 1);
    assert.ok(L.slice(0, 4).some((v) => v > 0) && R.slice(0, 4).every((v) => v === 0), `${k}: his left's vec4`);
    assert.ok(R.slice(4, 8).some((v) => v > 0) && L.slice(4, 8).every((v) => v === 0), `${k}: his right's`);
  }
  // the crow's feet of a one-sided cheek raise: his left's lined, his right's at rest
  const S = only(['cheek'], 0), x = WRINKLES.fan.c[0] + 0.014, y = WRINKLES.fan.c[1];
  assert.ok(peak(S, x, y, 0.06, 0.006) > peak(S, -x, y, 0.06, 0.006) + 0.3);
  assert.ok(Math.abs(peak(S, -x, y, 0.06, 0.006) - peak(ZERO, -x, y, 0.06, 0.006)) < 1e-9);
  // the nose's lines on one side
  const N = only(['nose'], 1), NO = WRINKLES.nose;
  assert.ok(peak(N, -NO.c[0], NO.c[1], 0.105, 0.003) > 0.5 && peak(N, NO.c[0], NO.c[1], 0.105, 0.003) < 0.05);
});

test('the action units from the ICT shapes per side, and from the pose both sides alike', () => {
  const w = new Float32Array(NAMES.length), set = (n, v) => (w[NAMES.indexOf(n)] = v);
  set('cheekRaiser_L', 0.8);
  set('noseSneer_R', 0.5);
  set('browDown_L', 0.4);
  set('browDown_R', 0.6);
  const au = foldAUs(w, NAMES), S = WRINKLES.folds.shapes;
  assert.ok(Math.abs(au[A('cheek', 0)] - 0.8 * S.cheek.cheekRaiser) < 1e-6 && au[A('cheek', 1)] === 0);
  assert.ok(Math.abs(au[A('nose', 1)] - 0.5 * S.nose.noseSneer) < 1e-6 && au[A('nose', 0)] === 0);
  assert.ok(Math.abs(foldWeights(au)[9] - 0.6 * S.down.browDown * WRINKLES.frown.down) < 1e-6, 'the frown by the larger side');
  const p = poseAUs([-0.5, 0.2, 0.7, 0.3], [0, 0, 0.4, 0]);
  for (const k of FOLD_AUS) assert.equal(p[A(k, 0)], p[A(k, 1)], k);
  assert.deepEqual([p[A('inner', 0)], p[A('down', 0)], p[A('outer', 0)], p[A('smile', 0)], p[A('lipUp', 0)], p[A('cheek', 0)], p[A('nose', 0)]].map((v) => +v.toFixed(6)), [0, 0.5, 0.2, 0.7, 0.3, 0.4, 0]);
});

test('the emotions reach the folds: disgust wrinkles the nose, a frown draws the brows down, a smirk lines one side', () => {
  const run = (name) => {
    const F = new FaceAnim({ seed: 5 });
    F.feel(name, 1, { for: 10, easeIn: 0.1 });
    for (let i = 0; i < 90; i++) F.update(1 / 60, 2);
    return foldAUs(faceShapeWeights(F, NAMES, LIFE), NAMES);
  };
  const dis = run('disgust');
  assert.ok(dis[A('nose', 0)] > 0.2 && dis[A('nose', 1)] > 0.2, `disgust: the nose wrinkler ${dis[A('nose', 0)].toFixed(2)}`);
  const ang = run('anger');
  assert.ok(ang[A('down', 0)] > 0.3 && ang[A('down', 1)] > 0.3, `anger: the brows down ${ang[A('down', 0)].toFixed(2)}`);
  const joy = run('joy');
  assert.ok(joy[A('cheek', 0)] > 0.3 && joy[A('smile', 0)] > 0.3, 'joy: the cheeks raised, the smile');
  const sm = run('smirk');
  assert.ok(Math.abs(sm[A('smile', 0)] - sm[A('smile', 1)]) > 0.1, `a smirk: one side's smile (${sm[A('smile', 0)].toFixed(2)}, ${sm[A('smile', 1)].toFixed(2)})`);
});

test('the nose\'s lines on the nose: off the eyes, the cheeks and the lids', () => {
  const NO = WRINKLES.nose;
  assert.ok(wrinkleMasks([NO.c[0], NO.c[1], 0.105], {}).nose > 0.2 || peak(only(['nose']), NO.c[0], NO.c[1], 0.105, 0.002) > 0.5);
  for (const h of [[0.031, 0.017, 0.09], [0.018, 0.016, 0.09], [0.03, -0.01, 0.1], [0.006, 0.009, 0.08]]) assert.ok(wrinkleMasks(h, {}).nose < 0.01, `none at ${h}`);
});

test('the shaders: no pose of their own, uWrk per side (WebGL), the same in TSL (WebGPU); the rig writes it by rung', () => {
  assert.ok(WRINKLE_GLSL.startsWith('{vec4 wS=h.x>0.?uWrk[0]:uWrk[1],wC=uWrk[2];'));
  assert.ok(!/uFB|uFG/.test(WRINKLE_GLSL), 'the pose worked out on the CPU');
  assert.match(WRINKLE_GLSL, /mix\(wS\.x,wC\.x,wMid\)/);
  assert.match(WRINKLE_GLSL, /\+wS\.w\*pow\(\.5\+\.5\*cos\(/, 'the nose\'s lines by his side\'s nose wrinkler');
  assert.ok(SRC('operator/skinA6.js').includes('uniform vec4 uWrk[3];'));
  const T = SRC('render/tslFace.js');
  assert.match(T, /U4At\('uWrk', 0\), WKR = U4At\('uWrk', 1\), WKC = U4At\('uWrk', 2\)/);
  assert.match(T, /select\(h\.x\.greaterThan\(0\), WKL, WKR\)/);
  assert.match(T, /mix\(wS\.x, WKC\.x, wMid\)/);
  assert.ok(!/WRK\b/.test(T));
  const Rg = SRC('operator/rig.js');
  assert.match(Rg, /foldsOf\(this\.ictHead && this\.ictMesh\?\.geometry === this\.ictHead\.geometry \? this\.ictHead\.aus : poseAUs\(F\.B, F\.G, _au\), ictShown && R\.rung <= FOLD_RUNG, wk\)/);
  assert.match(SRC('operator/ictHead.js'), /foldAUs\(this\.weights, this\.D\.exprNames, this\.aus\)/);
  assert.match(SRC('operator/shader.js'), /U\.uWrk = \{ value: new Float32Array\(12\) \}/);
});
