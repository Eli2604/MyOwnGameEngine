import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BI } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, IctHead, ictAnchors, ictSubdiv } from '../src/operator/ictHead.js';
import { refinedArray } from '../src/operator/headSubdiv.js';
import { ageOf } from '../src/sim/ageYears.js';
import { ageAmounts, ageFace } from '../src/sim/ageLook.js';
import { oldOf } from '../src/render/skinLook.js';
import { wrinkleWeights, wrinkleShade, WRINKLES } from '../src/operator/faceWrinkles.js';
import { crepeAt, A6_FRAG_FN, SKIN_RULES } from '../src/operator/skinA6.js';
import { HEAD_SHAPE } from '../src/sim/headShape.js';

// WP-AGEING (FEAT-500; the user, 2026-12-31, on an old head after FEAT-494): (1) the forehead's lines and the crow's feet eased
// at old age; (2) a fine crêpe all over by age in the skin's micro-detail map (skin.json detail.crepe, the regions' q); (3) the
// sagging round the eyes and the jaw as shape (headShape.json ageSag): built into the ICT head's rest, so the subdivided close
// copy carries it through its stencils and the expressions still add on top.

const kA = (y) => Math.min(ageAmounts(ageOf(y)).skin, 1), kO = (y) => oldOf(kA(y));
// (the face's age the shader reads, as test/ageSkin.test.js takes it: ~0.8 at 70, ~1.05 at 90)
const AG = { 20: 0.2, 45: 0.45, 70: 0.8, 90: 1.05 };

test('the forehead\'s lines and the crow\'s feet at rest eased at 70 and 90 (about 0.6 of before); 20 and 45 as before; the expressions\' share as before', () => {
  const before = { ...WRINKLES, old: { ...WRINKLES.old, fore: 0.7, crow: 1.04 } };
  const zero = [0, 0, 0, 0];
  // (a line's relief: its weight × the depth every line shares, wrinkleShade's h for a weight of 1)
  const relief = (y, k, W) => wrinkleWeights(zero, zero, AG[y], {}, W, kO(y))[k] * -wrinkleShade(1, AG[y], kO(y)).h;
  for (const y of [70, 90])
    for (const k of ['fore', 'crow']) {
      const now = relief(y, k, WRINKLES), was = relief(y, k, before);
      assert.ok(now < 0.75 * was && now > 0.45 * was, `${k} at ${y}: ${now.toExponential(3)} vs ${was.toExponential(3)} before`);
      // (still more than a young man's: the age's own lines kept)
      assert.ok(now > relief(45, k, WRINKLES), `${k} at ${y} still older than 45`);
    }
  for (const y of [20, 45]) for (const k of ['fore', 'crow']) assert.equal(relief(y, k, WRINKLES), relief(y, k, before), `${k} at ${y} as before`);
  // a raised brow and a smile crease as much over the rest as before
  const up = [0.8, 0.8, 0, 0], smile = [0, 0, 0.9, 0];
  const add = (B, k, W) => wrinkleWeights(B, zero, AG[90], {}, W, kO(90))[k] - wrinkleWeights(zero, zero, AG[90], {}, W, kO(90))[k];
  assert.ok(Math.abs(add(up, 'fore', WRINKLES) - add(up, 'fore', before)) < 1e-9);
  assert.ok(Math.abs(add(smile, 'crow', WRINKLES) - add(smile, 'crow', before)) < 1e-9);
  // the nasolabial fold and the depth untouched
  assert.equal(WRINKLES.old.naso, 1.18);
  assert.equal(WRINKLES.old.deeper, 3.1);
});

test('the crêpe: none young, rising with age to full at 90, most on the cheeks, the neck and the body, least on the forehead and nose; in the map\'s shader', () => {
  const R = ['forehead', 'cheeks', 'nose', 'chin', 'base', 'body'];
  for (const r of R) {
    for (const y of [20, 30, 45]) assert.equal(crepeAt(r, kA(y)), 0, `${r} at ${y}`);
    const [a, b, c, d] = [50, 60, 70, 90].map((y) => crepeAt(r, kA(y)));
    assert.ok(a < b && b < c && c < d, `${r} rising: ${a} ${b} ${c} ${d}`);
    assert.ok(Math.abs(d - SKIN_RULES.detail.regions[r].q) < 1e-9, `${r} full at 90`);
    assert.ok(a < 0.1 * d, `${r} a hint at 50: ${a}`);
  }
  const at90 = (r) => crepeAt(r, kA(90));
  assert.ok(at90('cheeks') > at90('forehead') && at90('base') > at90('cheeks') && at90('body') > at90('forehead') && at90('nose') < at90('forehead'));
  // the shader: the face's a6Map takes each region's share, the octave read only where it is not 0 (a young man's: no third read)
  const DR = SKIN_RULES.detail.regions, f = (v) => (+v).toFixed(6).replace(/0+$/, '').replace(/^(-?)0\./, '$1.');
  assert.ok(A6_FRAG_FN.includes(`,dot(W,vec4(${f(DR.forehead.q)},${f(DR.cheeks.q)},${f(DR.nose.q)},${f(DR.chin.q)}))*n+b*${f(DR.base.q)});}`));
  assert.ok(/void a6Map\(float s,float k,float c,float e\)/.test(A6_FRAG_FN));
  assert.ok(/if\(e>0\.\)d\+=e\*\(a6Tri\(/.test(A6_FRAG_FN));
});

/* ---------- the sagging as shape ---------- */

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const part = (n) => D.parts.find((p) => p.name === n);

const faceAt = (y) => ageFace(null, ageOf(y));
const headAt = (face, y, subdiv = 0) => new IctHead(D, { BI, face, ctx: { age: ageOf(y) }, subdiv });

test('the age shape: 0 to 45 years, a hint at 50, about half at 70, full at 90; the ICT head\'s only (not the sculpted head\'s program)', () => {
  assert.equal(faceAt(25), null, '25: the face as given');
  assert.equal(faceAt(45)?.ageSag, undefined, '45: none');
  const [a, b, c] = [50, 70, 90].map((y) => faceAt(y).ageSag);
  assert.ok(a > 0.05 && a < 0.2 && b > 0.45 && b < 0.65 && c === 1, `${a} ${b} ${c}`);
  assert.equal(HEAD_SHAPE.fields.ageSag.sculpted, false);
});

test('the age shape on the ICT head at 90: the hooded lid, the outer corner, the bags and tear trough, the jowls down by millimetres; the lid\'s margin and the eyeballs kept; 25 unchanged', () => {
  const young = headAt(null, 25), y25 = headAt(faceAt(25), 25);
  const f90 = faceAt(90), old = headAt(f90, 90), noSag = headAt({ ...f90, ageSag: 0 }, 90);
  // 25: exactly the head as given
  assert.deepEqual(Array.from(y25.H), Array.from(young.H));
  const H0 = young.H, H1 = old.H, H2 = noSag.H, e = ictAnchors(D, H0).eye;
  // (each side: offsets from its eye's middle, x towards the outer corner; the face's skin in front of the eye)
  const region = (x0, x1, y0, y1, zMin = 0.003) => {
    const out = [];
    for (let i = 0; i < part('face').c; i++)
      for (const [s, E] of [[1, e[1]], [-1, e[0]]]) {
        const x = (H0[i * 3] - E[0]) * s, y = H0[i * 3 + 1] - E[1], z = H0[i * 3 + 2] - E[2];
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= zMin) out.push(i);
      }
    return out;
  };
  // (the sag's own share: the old head less the same head without it; mm)
  const dy = (I) => I.map((i) => (H1[i * 3 + 1] - H2[i * 3 + 1]) * 1000), dz = (I) => I.map((i) => (H1[i * 3 + 2] - H2[i * 3 + 2]) * 1000);
  const minOf = (a) => Math.min(...a), maxOf = (a) => Math.max(...a);
  const hood = region(0, 0.016, 0.006, 0.012), corner = region(0.013, 0.017, -0.007, -0.003), bag = region(-0.004, 0.008, -0.013, -0.009);
  const trough = region(-0.01, 0.002, -0.018, -0.013), upMargin = region(-0.003, 0.003, 0.0015, 0.0035), lowMargin = region(-0.005, 0.005, -0.0085, -0.0065);
  for (const [n, I] of Object.entries({ hood, corner, bag, trough, upMargin, lowMargin })) assert.ok(I.length >= 8, `${n}: ${I.length} vertices`);
  assert.ok(minOf(dy(hood)) < -1.8 && minOf(dy(hood)) > -4, `the hood down ${minOf(dy(hood))} mm`);
  assert.ok(maxOf(dz(hood)) > 0.5, `the hood forward over the lid ${maxOf(dz(hood))} mm`);
  assert.ok(minOf(dy(corner)) < -0.8 && minOf(dy(corner)) > -2.5, `the outer corner down ${minOf(dy(corner))} mm`);
  assert.ok(minOf(dy(bag)) < -0.5 && maxOf(dz(bag)) > 0.7 && maxOf(dz(bag)) < 2.5, `the bag down ${minOf(dy(bag))}, forward ${maxOf(dz(bag))} mm`);
  assert.ok(minOf(dz(trough)) < -0.3 && minOf(dz(trough)) > -2, `the tear trough back ${minOf(dz(trough))} mm`);
  // the lid's margins barely move (WP-EYES2's lid band on the ball is drawn from the lid's own model): under 0.3 mm
  for (const [n, I] of [['upper', upMargin], ['lower', lowMargin]]) {
    const m = Math.max(...I.map((i) => Math.hypot(H1[i * 3] - H2[i * 3], H1[i * 3 + 1] - H2[i * 3 + 1], H1[i * 3 + 2] - H2[i * 3 + 2]))) * 1000;
    assert.ok(m < 0.3, `the ${n} margin ${m.toFixed(2)} mm`);
  }
  // the jowl and the jaw's line
  const jowl = [];
  for (let i = 0; i < part('face').c + part('headNeck').c; i++) {
    const x = Math.abs(H0[i * 3]), y = H0[i * 3 + 1], z = H0[i * 3 + 2];
    if (x > 0.03 && x < 0.06 && y > -0.105 && y < -0.08 && z > 0.04) jowl.push(i);
  }
  assert.ok(jowl.length > 20);
  assert.ok(minOf(dy(jowl)) < -1.5 && minOf(dy(jowl)) > -4.5, `the jowl down ${minOf(dy(jowl))} mm`);
  // mirrored: both sides alike (within the mesh's own asymmetry)
  const side = (s) => minOf(hood.filter((i) => Math.sign(H0[i * 3]) === s).map((i) => (H1[i * 3 + 1] - H2[i * 3 + 1]) * 1000));
  assert.ok(Math.abs(side(1) - side(-1)) < 0.4, `hood ${side(1)} / ${side(-1)}`);
  // the eyeballs never moved by it; the lashes ride with the lids (moved, by less than the hood's skin)
  for (const n of ['eyeL', 'eyeR']) for (let i = part(n).s; i < part(n).s + part(n).c; i++) for (let k = 0; k < 3; k++) assert.equal(H1[i * 3 + k], H2[i * 3 + k]);
  let lash = 0;
  for (const n of ['lashL', 'lashR']) for (let i = part(n).s; i < part(n).s + part(n).c; i++) lash = Math.max(lash, Math.hypot(H1[i * 3] - H2[i * 3], H1[i * 3 + 1] - H2[i * 3 + 1], H1[i * 3 + 2] - H2[i * 3 + 2]));
  assert.ok(lash > 0 && lash * 1000 < -minOf(dy(hood)), `lashes ${lash * 1000} mm`);
  for (const h of [young, y25, old, noSag]) h.dispose();
});

test('the subdivided close head carries it: its originals as the unsubdivided head\'s, its new vertices the stencils of them; the expressions add on top', () => {
  const f90 = faceAt(90), off = headAt(f90, 90), on = headAt(f90, 90, 1), yOn = headAt(null, 25, 1), n = D.n;
  const P = off.geometry.getAttribute('position').array, Q = on.geometry.getAttribute('position').array;
  for (let i = 0; i < n * 3; i++) if (P[i] !== Q[i]) assert.fail(`original ${i / 3 | 0} differs`);
  const S = ictSubdiv(D), want = refinedArray(S, Q.subarray(0, n * 3), 3, 'stencil');
  let e = 0;
  for (let i = n * 3; i < want.length; i++) e = Math.max(e, Math.abs(Q[i] - want[i]));
  assert.ok(e < 2e-6, `new vertices off the stencils by ${e}`);
  // and it differs from the young head where the sag is (the refined copy is not the young one's)
  let moved = 0;
  const Y = yOn.geometry.getAttribute('position').array;
  for (let i = n; i < n + S.m; i++) if (Math.hypot(Q[i * 3] - Y[i * 3], Q[i * 3 + 1] - Y[i * 3 + 1], Q[i * 3 + 2] - Y[i * 3 + 2]) > 0.001) moved++;
  assert.ok(moved > 500, `${moved} new vertices moved by the old face`);
  // expressions on top: each original's move by a blink and a brow raise is the shape's own delta, the same on the old head as on the young
  const w = new Float32Array(D.exprs.length);
  for (const nm of ['eyeBlink_L', 'browInnerUp_R', 'eyeSquint_L', 'jawOpen']) if (D.byName[nm] != null) w[D.byName[nm]] = 0.9;
  const P0o = Float32Array.from(Q), P0y = Float32Array.from(Y);
  assert.ok(on.mix(w) && yOn.mix(w));
  on.refine();
  yOn.refine();
  let dErr = 0, dMax = 0;
  for (let i = 0; i < n * 3; i++) {
    const a = Q[i] - P0o[i], b = Y[i] - P0y[i];
    dErr = Math.max(dErr, Math.abs(a - b));
    dMax = Math.max(dMax, Math.abs(a));
  }
  assert.ok(dMax > 0.003, `the expressions move the head ${dMax}`);
  assert.ok(dErr < 1e-6, `the expressions' deltas on the old head as on the young: off by ${dErr}`);
  // the refined copy follows its originals after the mix
  const want2 = refinedArray(S, Q.subarray(0, n * 3), 3, 'stencil');
  e = 0;
  for (let i = n * 3; i < want2.length; i++) e = Math.max(e, Math.abs(Q[i] - want2[i]));
  assert.ok(e < 5e-6, `refined after the mix off by ${e}`);
  for (const h of [off, on, yOn]) h.dispose();
});
