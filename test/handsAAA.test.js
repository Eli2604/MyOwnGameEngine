import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import SKIN from '../src/files/rules/skin.json' with { type: 'json' };
import MAKEUP from '../src/files/rules/makeup.json' with { type: 'json' };

// FEAT-284, FEAT-202 (WP-HANDS3, 2026-12-25; the user: "the fingers are also still not fixed on the human!"). The lead's
// shots of faces.html (hands=open, dist 1.4 and 0.6): the palm short and thin (the hand bone's pivot, the sculpt's wrist,
// 4.9 cm from the knuckles; a man's ~8), the fingers tubes, one nail black, the forearm's skin a red speckle close up, no
// editor for the thumb's opposition. The hands' mesh, nails and fingers' shape: test/handFingers.test.js; here the hand's
// proportions and the arm's hold, the speckle and the Rig's opposition.

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const { SC } = await import('../src/operator/sculpt.js');
const { rigFile } = await import('../src/rig/rigFiles.js');
const { setPoseOppose, poseOppose, OPPOSE_RANGE } = await import('../src/rig/rigDetail.js');
const HUMAN = rigFile('human').rigs.human, DIGITS = HUMAN.digits;
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the hand at a man\'s proportions: the wrist\'s pivot 7.4–8.6 cm behind the middle knuckle, the hand 17.5–20.5 cm to the middle fingertip, the forearm 23.5–27.5 cm', () => {
  for (const s of ['R', 'L']) {
    const W = SC.P['W' + s], E = SC.P['E' + s], M = DIGITS['middle' + s];
    const palm = len(W, M.joints[0].at);
    assert.ok(palm > 0.074 && palm < 0.086, `${s}: the wrist ${(palm * 100).toFixed(1)} cm from the middle knuckle (it was 4.9)`);
    const P = [...M.joints.map((j) => j.at), M.tip];
    const hand = palm + P.slice(1).reduce((a, p, i) => a + len(p, P[i]), 0);
    assert.ok(hand > 0.175 && hand < 0.205, `${s}: the hand ${(hand * 100).toFixed(1)} cm`);
    const fore = len(E, W);
    assert.ok(fore > 0.235 && fore < 0.275, `${s}: the forearm ${(fore * 100).toFixed(1)} cm`);
    // (the glove's sculpt and the bare hand's on the same wrist: the hand bone's pivot)
    assert.ok(len(SC.P.rw(SC.HANDS[s === 'R' ? 0 : 1].W), W) < 1e-6, `${s}: the sculpt's wrist the bone's pivot`);
  }
});

test('the arms still reach their holds: the rifle aimed and at the idle, each palm within 2 cm of its grip (all the weapons: test/heldGrips.test.js)', async () => {
  const { OperatorFigure, PALM, P, REST, gunPoints } = await import('../src/operator/rig.js');
  const { fullKit, PRIMARY } = await import('../src/ai/loadout.js');
  const { assets } = await import('./opAssets.js');
  const f = new OperatorFigure(assets(), { zones: false, loadout: PRIMARY.rifle.loadout });
  f.setLoadout(fullKit(undefined, { primary: 'rifle' }));
  const G = gunPoints('rifle'), V = () => new THREE.Vector3();
  const at = (x) => V().fromArray(P.rw(x)).sub(REST.weapon).applyMatrix4(f.bones.weapon.matrixWorld);
  let worst = 0;
  for (const c of ['aim', 'idle']) {
    f.play(c, { fade: 0, restart: true });
    for (let k = 0; k < 6; k++) {
      f.setPhase(k / 6);
      f.update(0);
      f.group.updateMatrixWorld(true);
      worst = Math.max(worst, PALM.R.clone().applyMatrix4(f.bones.handR.matrixWorld).distanceTo(at(G.grip)), PALM.L.clone().applyMatrix4(f.bones.handL.matrixWorld).distanceTo(at(G.fore)));
    }
  }
  assert.ok(worst < 0.02, `a palm ${(worst * 100).toFixed(1)} cm from its grip`);
});

test('the Rig\'s hand poses: a thumb\'s opposition set per pose (setPoseOppose: its id or its role, within the range), read back by the pose', () => {
  const R = setPoseOppose(HUMAN, 'fist', 'thumbL', 0.5);
  assert.equal(poseOppose(R, 'fist', 'thumbL'), 0.5);
  assert.equal(poseOppose(R, 'fist', 'thumbR'), poseOppose(HUMAN, 'fist', 'thumbR'), 'the other hand as it was');
  assert.equal(poseOppose(setPoseOppose(HUMAN, 'open', 'thumb', 9), 'open', 'thumbR'), OPPOSE_RANGE[1], 'within its range');
  assert.equal(HUMAN.poses.fist.oppose?.thumbL, undefined, 'the file\'s own tables untouched');
  assert.throws(() => setPoseOppose(HUMAN, 'nope', 'thumb', 0.2), /No pose/);
  assert.throws(() => setPoseOppose(HUMAN, 'fist', 'middleR', 0.2), /opposes/);
  // (the right index, sculpted along the trigger out of the hand's plane, has its knuckle's side swing: set the same way)
  assert.equal(poseOppose(setPoseOppose(HUMAN, 'fist', 'indexR', 0.3), 'fist', 'indexR'), 0.3);
});

/* ---------------- the skin's speckle (operator/garment.js skinSurf, skinShader.js skinLife, faceMakeup.js) ---------------- */
// The operator's program's noise (operator/shader.js h31, vn, aF) mirrored here; each pattern as its colour (the red it
// leaves: red over green) per pixel of a forearm seen at a distance. A pattern drawn finer than the pixel is a speckle that
// moves with the view: its "shimmer", how much each pixel's value changes when the view moves half a pixel (a band-limited
// pattern hardly changes, a speckle jumps), on a 1080-line view (40° high) and a high-density one (2160).
const fr = (x) => x - Math.floor(x);
const h31 = (x, y, z) => ((x = fr(x * 0.3183099 + 0.1) * 17), (y = fr(y * 0.3183099 + 0.1) * 17), (z = fr(z * 0.3183099 + 0.1) * 17), fr(x * y * z * (x + y + z)));
function vn(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let a = x - i, b = y - j, c = z - k;
  (a = a * a * (3 - 2 * a)), (b = b * b * (3 - 2 * b)), (c = c * c * (3 - 2 * c));
  const H = (u, v, w) => h31(i + u, j + v, k + w), L = (p, q, t) => p + (q - p) * t;
  return L(L(L(H(0, 0, 0), H(1, 0, 0), a), L(H(0, 1, 0), H(1, 1, 0), a), b), L(L(H(0, 0, 1), H(1, 0, 1), a), L(H(0, 1, 1), H(1, 1, 1), a), b), c);
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const aF = (g, f) => 1 - ss(0.15, 0.45, g * f);
const dot = (p, d) => p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
const FR = MAKEUP.freckles;
/** Each pattern's colour at p (g: the pixel's footprint, m), faded by its spots (k: the spot fade; 1 its cells, as before). */
const PATTERN = {
  // (the body's freckles, his looks' at 1 over the arm: garment's MK_FRECKLES_BODY)
  freckles: (k) => (p, g) => {
    const fq = FR.bodyFreq, a = aF(g, fq * k), th = FR.threshold[0];
    // (as before: the noise faded to its mean by the cell, then cut; now: cut, then faded by the freckle)
    const r = k === 1 ? ss(th, th + 0.12, 0.5 + (vn(p[0] * fq, p[1] * fq, p[2] * fq) - 0.5) * a) : a > 0 ? ss(th, th + Math.max(0.12, FR.edge * g * fq), vn(p[0] * fq, p[1] * fq, p[2] * fq)) * a : 0;
    const t = (r * 0.85 + (1 - a) * FR.far * 0.9) * 0.7;
    return (1 + t * (FR.colour[0] - 1)) / (1 + t * (FR.colour[1] - 1));
  },
  // (the skin's fine criss-cross of lines and its pores: garment.js skinSurf; their colour, and their relief (sh: the bump's
  // normal, operator/shader.js bumpN, from its change across the pixel as the GPU takes it) lighting the green and blue
  // and not the red (the pre-integrated diffuse reads the normal before the relief for the red): a light at 45°)
  lines: (k) => relief(k, 560, (p, a) => {
    const wv = 0.35 * vn(p[0] * 70, p[1] * 70, p[2] * 70), line = (d) => 1 - ss(0, 0.16, Math.abs(fr(dot(p, d) * 560 + wv) - 0.5));
    const ln = (line([0.62, 0.74, 0.26]) + line([-0.66, 0.71, -0.24])) * a * 0.5;
    return [1 - 0.04 * ln, -0.000028 * ln];
  }),
  pores: (k) => relief(k, 1100, (p, a) => {
    const po = ss(0.62, 0.84, vn(p[0] * 1100 + 3, p[1] * 1100 + 3, p[2] * 1100 + 3)) * a;
    return [1 - 0.08 * po, -0.00008 * po];
  }),
};
/** A pattern of colour and relief (at(p, a) → [colour, height m], a its fade): the red it leaves, its relief's slope across the pixel (g) as the green's and blue's light. */
function relief(k, f, at) {
  return (p, g) => {
    const a = aF(g, f * k);
    if (a <= 0) return 1;
    const [c, h] = at(p, a), d = Math.max(g, 1e-5) / Math.SQRT2;
    const hx = at([p[0] + d, p[1], p[2] + 0.3 * d], a)[1], hy = at([p[0], p[1] + d, p[2]], a)[1];
    const tilt = (1.4 * Math.hypot(hx - h, hy - h)) / d;
    return (c * (1 + 0.7 * tilt)) / c;
  };
}
function shimmer(fn, dist, H, S = 1) {
  const px = (dist * 2 * Math.tan((20 * Math.PI) / 180)) / H, g = px * Math.SQRT2, N = 40;
  // (S > 1: the pixel's own average, S × S samples of the pattern unfaded: what a pixel should show)
  const pix = (u, v) => {
    if (S === 1) return fn([-0.21 + u * px, 1.2 + v * px, 0.18 + 0.3 * u * px], g);
    let m = 0;
    for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) m += fn([-0.21 + (u - 0.5 + (a + 0.5) / S) * px, 1.2 + (v - 0.5 + (b + 0.5) / S) * px, 0.18 + 0.3 * (u - 0.5 + (a + 0.5) / S) * px], 0);
    return m / S / S;
  };
  let e = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) e += (pix(x + 0.5, y + 0.5) - pix(x + 1, y + 0.8)) ** 2;
  return Math.sqrt(e / N / N);
}
/** A pattern's speckle: its shimmer past what the pixels' own averages of it shimmer (a pattern the pixel resolves moves too). */
const speckle = (P, k, d, H) => Math.max(0, shimmer(P(k), d, H) - shimmer(P(k), d, H, 5));
test('the forearm\'s skin without a speckle at 0.6–1.4 m: each spot or line pattern faded by its spots\' size (skin.json spotFade, makeup.json freckles.spot), its speckle under 0.003', () => {
  const fade = { freckles: FR.spot, lines: SKIN.spotFade.lines, pores: SKIN.spotFade.pores };
  const rows = [];
  let before = 0, sumNow = 0, sumWas = 0;
  for (const [name, P] of Object.entries(PATTERN))
    for (const H of [1080, 2160])
      for (const d of [0.6, 1, 1.4]) {
        const now = speckle(P, fade[name], d, H), was = speckle(P, 1, d, H);
        before = Math.max(before, was);
        sumNow += now;
        sumWas += was;
        rows.push(`${name} ${d} m ${H}: ${was.toFixed(4)} → ${now.toFixed(4)}`);
        assert.ok(now < 0.003, `${name} at ${d} m (${H} lines): speckle ${now.toFixed(4)} (faded by its cells ${was.toFixed(4)})`);
      }
  // (the speckle the pixels show: the shimmer a pixel's own average would not have; faded by their cells some of it showed)
  assert.ok(sumNow < sumWas, `faded by their spots the patterns speckle less than by their cells (${sumNow.toFixed(4)} against ${sumWas.toFixed(4)})`);
  console.log('  ' + rows.filter((r) => !r.endsWith('0.0000 → 0.0000')).join('\n  '));
});
