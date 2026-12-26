// FEAT-350 (WP-MAKEUP): make-up and marks on the face: mascara (fuller, darker lashes and a smudge), blush, eyeshadow, lipstick,
// freckles (density, size, seed), pimples and warts (by seed or by hand, raised at the close rung), set in the Face tab, saved in
// looks.face, drawn for agents by seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAKEUP, MAKEUP_FIELDS, MAKEUP_COLOURS, MK_N, MK_HEAD, SPOT_MAX, normalizeMarks, spotsOf, makeupUniforms, lashKey, lashThicken, pickInRegions, drawMakeup, linOf } from '../src/sim/faceMakeup.js';
import { SCAR_SLOTS } from '../src/sim/faceScars.js';
import { MAKEUP_UNIFORM, MK_FN, MK_SPOTS, MK_FRECKLES_FACE, MK_FRECKLES_BODY, MK_LASH_ICT, snapSpots, applyMakeup } from '../src/operator/faceMakeup.js';
import { FACE_FIELDS, FACE_COLOURS, FACE_GROUPS, FACE_PRESETS, normalizeFace, applyFacePreset, faceUniforms, faceKey } from '../src/sim/faceSculpt.js';
import { personOf, PERSON_RULES } from '../src/sim/personLooks.js';
import { GARMENT_FRAG_FN, GARMENT_FRAG, GARMENT_FRAG_DECL } from '../src/operator/garment.js';
import { SKIN_FRAG_FN } from '../src/operator/skinShader.js';
import { makeOperatorMaterial, makeOperatorHeadMaterial } from '../src/operator/shader.js';
import { parseIctHead, setIctHead, ictRest, ictRelease, LASH } from '../src/operator/ictHead.js';
import { BI } from '../src/operator/rig.js';

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));

test('the sliders and colours join the face: the Face tab group, normalizeFace keeps them and the marks', () => {
  for (const k of Object.keys(MAKEUP.fields)) {
    assert.ok(FACE_FIELDS[k], k);
    assert.equal(FACE_FIELDS[k].group, 'makeup');
  }
  for (const k of Object.keys(MAKEUP.colours)) assert.ok(FACE_COLOURS[k], k);
  assert.ok(FACE_GROUPS.some(([g]) => g === 'makeup'));
  const f = normalizeFace({ mascara: 2, freckleSize: -3, lipstickColor: '#AA0000', markSeed: 5, marks: [{ k: 'wart', x: 0.5, y: 0, s: 2 }, { k: 'mole', x: 0, y: 0 }] });
  assert.equal(f.mascara, 1);
  assert.equal(f.freckleSize, -1);
  assert.equal(f.lipstickColor, '#aa0000');
  assert.equal(f.markSeed, 5);
  assert.deepEqual(f.marks, [{ k: 'wart', x: 0.09, y: 0, s: 1 }]);
  // (not in the sculpt's uniforms: the face's key and uFX as they were)
  assert.deepEqual(Array.from(faceUniforms({ mascara: 1, warts: 1 })), Array.from(faceUniforms(null)));
  assert.equal(faceKey({ blush: 0.5 }), '');
});

test('the hand-placed marks: in range, at most each kind\'s max', () => {
  assert.equal(normalizeMarks(null), null);
  assert.equal(normalizeMarks([{ k: 'wart' }]), null);
  const many = normalizeMarks(Array.from({ length: 20 }, () => ({ k: 'wart', x: 0, y: 0 })));
  assert.equal(many.length, MAKEUP.spots.warts.max);
});

test('the spots by seed: as many as the sliders say, in their regions, the same for the same seed', () => {
  const P = MAKEUP.spots.pimples, W = MAKEUP.spots.warts;
  const f = { pimples: 0.5, warts: 1, pimpleSize: 0, wartSize: 1 };
  const a = spotsOf(f, { seed: 'x' }), b = spotsOf(f, { seed: 'x' }), c = spotsOf(f, { seed: 'y' });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.filter((s) => s.k === 'pimple').length, Math.round(0.5 * P.max));
  assert.equal(a.filter((s) => s.k === 'wart').length, W.max);
  for (const s of a) {
    const K = s.k === 'wart' ? W : P, sz = s.k === 'wart' ? 1 : 0;
    const r0 = K.size[0] + (K.size[1] - K.size[0]) * sz;
    assert.ok(s.r >= r0 * (1 - K.jitter) - 1e-6 && s.r <= r0 * (1 + K.jitter) + 1e-6, 'its size');
    const inside = Object.values(K.regions).some((g) => [1, g.mirror ? -1 : 1].some((m) => ((s.x - g.c[0] * m) / g.r[0]) ** 2 + ((s.y - g.c[1]) / g.r[1]) ** 2 <= 1.0001));
    assert.ok(inside, 'in a region');
  }
  // (markSeed: new places; the hand-placed counted in the count)
  assert.notDeepEqual(spotsOf({ ...f, markSeed: 3 }, { seed: 'x' }), a);
  const h = spotsOf({ warts: 1 / W.max, marks: [{ k: 'wart', x: 0.01, y: -0.03, s: 0.5 }] }, { seed: 'x' });
  assert.equal(h.length, 1);
  assert.equal(h[0].x, 0.01);
  assert.equal(spotsOf(null).length, 0);
});

test('a point in the regions: by weight, mirrored on both sides', () => {
  let s = 1;
  const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let L = 0, Rt = 0;
  for (let i = 0; i < 400; i++) {
    const [x] = pickInRegions(R, { a: { c: [0.05, 0], r: [0.001, 0.001], w: 1, mirror: true } });
    x > 0 ? L++ : Rt++;
  }
  assert.ok(L > 150 && Rt > 150, 'both sides');
  assert.equal(pickInRegions(R, {}), null);
});

test('the uniform: its header by the slots, the colours linear, none for a bare face', () => {
  const U = makeupUniforms({ mascara: 0.5, lidSmudge: 0.2, blush: 0.3, eyeshadow: 0.4, lipstick: 0.7, lipGloss: 1, freckles: 0.6, freckleDensity: 0.5, freckleSize: -0.5, wartTint: 0.8, lipstickColor: '#ff0000' }, { seed: 'a' });
  assert.equal(U.length, MK_N * 4);
  assert.deepEqual(Array.from(U.slice(0, 4)).map((v) => +v.toFixed(3)), [0.5, 0.2, 0.3, 0.4]);
  assert.equal(+U[7].toFixed(3), 0.7);
  assert.equal(U[11], 1);
  assert.deepEqual(Array.from(U.slice(12, 15)), linOf('#ff0000').map(Math.fround));
  assert.equal(+U[15].toFixed(3), 0.6);
  assert.equal(+U[16].toFixed(3), 0.5);
  assert.equal(+U[17].toFixed(3), -0.5);
  assert.ok(U[18] >= 0 && U[18] < 1);
  assert.equal(+U[19].toFixed(3), 0.8);
  const Z = makeupUniforms(null);
  for (const i of [0, 1, 2, 3, 7, 11, 15, 16, 17, 19]) assert.equal(Z[i], 0);
  // (FEAT-368: the face's scars after the spots, sim/faceScars.js)
  assert.equal(MK_N, MK_HEAD + SPOT_MAX + SCAR_SLOTS);
});

test('the lashes thickened: each pair wider about its middle, the lash longer from its root', () => {
  const segs = 2, H = new Float32Array([0, 0, 0, 0.2, 0, 0, 0, 1, 0, 0.2, 1, 0, 0, 2, 0, 0.2, 2, 0]);
  lashThicken(H, 0, 6, segs, 1, 0.5);
  // (the root's middle kept, its width doubled)
  assert.deepEqual(Array.from(H.slice(0, 6)).map((v) => +v.toFixed(4)), [-0.1, 0, 0, 0.3, 0, 0]);
  // (the tip half as far again from the root)
  assert.deepEqual(Array.from(H.slice(12, 18)).map((v) => +v.toFixed(4)), [-0.1, 3, 0, 0.3, 3, 0]);
  const K = new Float32Array([1, 2, 3, 4]);
  lashThicken(K, 0, 6, segs, 0, 0);
  assert.deepEqual(Array.from(K), [1, 2, 3, 4]);
  assert.equal(lashKey({ mascara: 0 }), '');
  assert.equal(lashKey({ mascara: 0.5 }), 'ma0.50');
});

test('mascara: the ICT head\'s lash cards fuller at rest, its own rest head', () => {
  const lc = D.parts.find((p) => p.name === 'lashCards');
  assert.ok(lc && lc.c > 0);
  const A = ictRest(D, { BI }), B = ictRest(D, { BI, face: { mascara: 1 } });
  assert.notEqual(A, B);
  const w = (H) => {
    let s = 0;
    const per = 2 * (LASH.segs + 1);
    for (let l = 0; l < Math.floor(lc.c / per); l++) {
      const i = (lc.s + l * per) * 3;
      s += Math.hypot(H[i + 3] - H[i], H[i + 4] - H[i + 1], H[i + 5] - H[i + 2]);
    }
    return s;
  };
  assert.ok(Math.abs(w(B.H) / w(A.H) - (1 + MAKEUP.mascara.widen)) < 0.01, 'the roots wider by the rules');
  // (the skin itself not moved)
  const skin = D.parts.find((p) => p.name === 'headNeck');
  for (let i = 0; i < (skin.s + skin.c) * 3; i += 997) assert.equal(A.H[i], B.H[i]);
  ictRelease(A);
  ictRelease(B);
});

test('the spots snapped onto the head at rest, the front-most skin there; none past the end', () => {
  const R = ictRest(D, { BI }), skin = D.parts.find((p) => p.name === 'headNeck'), n = skin.s + skin.c;
  const out = new Float32Array(MK_N * 4).fill(9);
  const k = snapSpots([{ k: 'pimple', x: 0, y: 0.055, r: 0.002 }, { k: 'wart', x: 0.042, y: -0.025, r: 0.003 }], R.H, n, out);
  assert.equal(k, 2);
  // (the forehead's point: in front, near where asked)
  assert.ok(Math.abs(out[MK_HEAD * 4] - 0) < 0.005 && Math.abs(out[MK_HEAD * 4 + 1] - 0.055) < 0.005 && out[MK_HEAD * 4 + 2] > 0.06);
  assert.equal(out[MK_HEAD * 4 + 3], Math.fround(0.002));
  assert.equal(out[(MK_HEAD + 1) * 4 + 3], Math.fround(-0.003), 'a wart: its radius signed');
  assert.equal(out[(MK_HEAD + 2) * 4 + 3], 0, 'the end');
  assert.equal(out[0], 9, 'the header untouched');
  ictRelease(R);
});

test('the figure: one uniform shared by his body and his ICT head; the spots placed once the head is there', () => {
  const m = makeOperatorMaterial(), hm = makeOperatorHeadMaterial(m);
  assert.equal(m.userData.U[MAKEUP_UNIFORM], hm.userData.U[MAKEUP_UNIFORM]);
  const fig = { mat: m };
  const face = { warts: 0.5, mascara: 0.4, blush: 0.3 };
  applyMakeup(fig, face, { seed: 's' });
  const U = m.userData.U[MAKEUP_UNIFORM].value;
  assert.equal(+U[0].toFixed(2), 0.4);
  assert.equal(fig.mascaraNow, 0.4);
  assert.equal(U[MK_HEAD * 4 + 3], 0, 'no head yet: no spots');
  const R = ictRest(D, { BI, face });
  applyMakeup(fig, face, { seed: 's' }, { H: R.H, D });
  assert.ok(U[MK_HEAD * 4 + 3] < 0, 'a wart on his head');
  const first = Array.from(U.slice(MK_HEAD * 4, MK_HEAD * 4 + 4));
  applyMakeup(fig, face, { seed: 's' }, { H: R.H, D });
  assert.deepEqual(Array.from(U.slice(MK_HEAD * 4, MK_HEAD * 4 + 4)), first, 'kept');
  ictRelease(R);
});

test('the shader: declared in the fragment, spliced at its spots, the bumps at the close rung on the ICT head only', () => {
  assert.ok(GARMENT_FRAG_DECL.includes(`uniform vec4 uMK[${MK_N}]`));
  assert.ok(GARMENT_FRAG_FN.includes(MK_FN));
  assert.ok(GARMENT_FRAG_FN.includes(MK_SPOTS) && MK_SPOTS.includes('cr>0.&&vG.x>3.1'));
  assert.ok(GARMENT_FRAG_FN.includes(MK_FRECKLES_FACE));
  assert.ok(!GARMENT_FRAG_FN.includes('vQ(h*420.,420.)'), 'the old freckles replaced');
  assert.ok(SKIN_FRAG_FN.includes(MK_FRECKLES_BODY));
  assert.ok(GARMENT_FRAG.includes(MK_LASH_ICT));
  for (const s of [GARMENT_FRAG_FN, GARMENT_FRAG, SKIN_FRAG_FN]) {
    let b = 0;
    for (const c of s) b += c === '{' ? 1 : c === '}' ? -1 : 0;
    assert.equal(b, 0, 'its braces balanced');
  }
  // (every number from the rules: no NaN or undefined spliced in)
  for (const s of [MK_FN, MK_SPOTS, MK_FRECKLES_FACE, MK_FRECKLES_BODY, MK_LASH_ICT]) assert.ok(!/NaN|undefined/.test(s));
});

test('agents by seed: make-up for some, pimples younger, warts older; the rest drawn as before', () => {
  let made = 0, men = 0;
  for (let s = 0; s < 300; s++) {
    const P = personOf('p' + s);
    const f = P.looks.face;
    if (f.mascara || f.lipstick || f.blush) P.sex === 'woman' ? made++ : men++;
    for (const k of Object.keys(f)) if (MAKEUP_FIELDS[k]) assert.ok(f[k] >= MAKEUP_FIELDS[k].min && f[k] <= MAKEUP_FIELDS[k].max, k);
  }
  assert.ok(made > 40 && men < made / 3, `${made} women and ${men} men made up`);
  // (without the make-up's rules: the same person otherwise)
  const { makeup: _m, ...rest } = PERSON_RULES;
  for (const s of ['a', 'b', 'c', 'd']) {
    const A = personOf(s), B = personOf(s, rest);
    const strip = (f) => Object.fromEntries(Object.entries(f).filter(([k]) => !MAKEUP_FIELDS[k] && !MAKEUP_COLOURS[k]));
    assert.deepEqual(strip(A.looks.face), strip(B.looks.face));
    assert.equal(A.looks.hair, B.looks.hair);
  }
  // (age: pimples by chance × (1 - fall × age), warts by chance + rise × age)
  const M = PERSON_RULES.makeup;
  let R0 = 0;
  const R = () => ((R0 = (R0 * 9301 + 49297) % 233280) / 233280);
  let py = 0, po = 0, wy = 0, wo = 0;
  for (let i = 0; i < 2000; i++) {
    const y = drawMakeup(R, 'man', 0, {}, M), o = drawMakeup(R, 'man', 1, {}, M);
    py += !!y.pimples;
    po += !!o.pimples;
    wy += !!y.warts;
    wo += !!o.warts;
  }
  assert.ok(py > po * 3 && wo > wy * 2, `${py} ${po} ${wy} ${wo}`);
});

test('the witch and the ogre carry warts', () => {
  for (const k of ['witch', 'ogre']) {
    assert.ok(FACE_PRESETS[k].face.warts > 0, k);
    const f = applyFacePreset(null, k);
    assert.ok(spotsOf(f, { seed: 1 }).some((s) => s.k === 'wart'), k);
  }
});
