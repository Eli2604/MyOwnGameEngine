// FEAT-373 and FEAT-376 (WP-MOUTH): the lips' lines and cracks, opening as they stretch and chapped by the cold, dry, windy
// weather over time (healing indoors, moist when licked); teeth turned, shifted, uneven, missing, and dental braces on the
// ICT head; set in the head editor and a person's looks (saved and read back).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { LIPS, LIP_FIELDS, lipStretch, crackOpen, crackShare, createLips, lipWant, lipWeatherStep, lipLick, lipValues } from '../src/sim/lipCracks.js';
import { MK_LIP, MK_HEAD, MK_N, makeupUniforms } from '../src/sim/faceMakeup.js';
import { MK_LIP_TEX, MAKEUP_UNIFORM, applyMakeup, applyLips } from '../src/operator/faceMakeup.js';
import { createBodyWeather, stepBodyWeather } from '../src/sim/bodyWeather.js';
import { applyBodyWeather } from '../src/operator/bodyWeatherFig.js';
import { GARMENT_FRAG_FN, GARMENT_FRAG_DECL } from '../src/operator/garment.js';
import { makeOperatorMaterial, makeOperatorHeadMaterial } from '../src/operator/shader.js';
import { FACE_FIELDS, normalizeFace } from '../src/sim/faceSculpt.js';
import { TEETH_VARY, TEETH_PRESETS, BRACES_STYLES, stripSlot, ictSlot, toothMoves, movesKey, applyToothMoves, toothFrame, braceAnchors, normalizeTeethVary, applyTeethPreset, drawTeeth } from '../src/sim/teethVary.js';
import { TEETH_SET_IDS, resolveTeethSet, STRIP_SLOTS, HUMAN_ROW } from '../src/people/body/teethSet.js';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, ictRest, ictRelease, ictFaceKey } from '../src/operator/ictHead.js';
import { bracesGeometry, followBraces } from '../src/operator/teethBraces.js';
import { personOf } from '../src/sim/personLooks.js';
import { BI } from '../src/operator/rig.js';

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const COLD = { T: -8, RH: 0.3, wind: [8, 0] };
const run = (L, env, s, dt = 10) => {
  for (let t = 0; t < s; t += dt) lipWeatherStep(L, env, dt);
  return L;
};

/* ------------------------------------------------------------------ the lips ------------------------------------------------------------------ */

test('the lips stretch with the pose; the cracks open as they stretch and the more chapped they are', () => {
  assert.equal(lipStretch([0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]), 0, 'at rest');
  const smile = lipStretch([0, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 0]), jaw = lipStretch([0.6, 0, 0, 0], [0, 0, 0, 0], null);
  const pout = lipStretch([0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 1, 0]), pucker = lipStretch([0, 0, 0, -1], null, null);
  for (const v of [smile, jaw, pout, pucker]) assert.ok(v > 0.2 && v <= 1, String(v));
  assert.equal(lipStretch([1, 0, 0, 1], [0, 0, 1, 0], [0, 0, 1, 0]), 1, 'at most 1');
  assert.ok(lipStretch([0, 0, 0, 0], [0, 0, -1, 0], null) === 0, 'a frown does not stretch them');
  // (the cracks: closed a little at rest, open with the stretch, more with the chapping; more of them chapped)
  assert.ok(crackOpen(0) < crackOpen(0.5) && crackOpen(0.5) < crackOpen(1), 'opening with the stretch');
  assert.ok(crackOpen(0.3, 0.8) > crackOpen(0.3, 0), 'chapped: more open');
  assert.equal(crackOpen(0), LIPS.cracks.open.rest);
  assert.ok(crackShare(1) > crackShare(0));
});

test('chapped by the cold, dry, windy weather over time; healing indoors; moist when licked, drying off', () => {
  assert.ok(lipWant(COLD) > 0.6, 'cold, dry and windy drives it');
  assert.ok(lipWant({ T: 22, RH: 0.6, wind: [1, 0] }) < 0.05, 'a mild day does not');
  assert.ok(lipWant({ T: -8, RH: 0.3, wind: [0, 0] }) < lipWant(COLD), 'the wind adds to it');
  assert.ok(lipWant({ T: -8, RH: 0.85, wind: [8, 0] }) < lipWant(COLD), 'damp air less');
  assert.equal(lipWant({ ...COLD, indoor: true }), 0, 'indoors none');
  // (out in it: builds over time)
  const L = createLips();
  const at = [600, 1800, 3600, 7200].map((s, i, a) => run(L, COLD, s - (a[i - 1] ?? 0)).chap);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] > at[i - 1], `still building at ${i}: ${at}`);
  assert.ok(at[0] < 0.25 && at[3] > 0.5, `ten minutes a little, two hours chapped: ${at}`);
  // (indoors: healing, slowly)
  const was = L.chap;
  run(L, { T: 21, RH: 0.4, wind: [0, 0], indoor: true }, 3600);
  assert.ok(L.chap < was * 0.6 && L.chap > 0.05, `an hour indoors heals it some: ${was} → ${L.chap}`);
  // (under a roof, out of the wind, the sky closed: as indoors)
  const L2 = { chap: 0.5, moist: 0 };
  run(L2, { T: 5, RH: 0.5, wind: [0, 0], open: 0 }, 1800);
  assert.ok(L2.chap < 0.5);
  // (a lick: moist, drying off over a minute or two, faster in the cold wind; in the cold a little more chapped)
  const L3 = { chap: 0.3, moist: 0 };
  lipLick(L3, COLD);
  assert.equal(L3.moist, 1);
  assert.ok(L3.chap > 0.3, 'licking them in the cold wind makes it worse');
  run(L3, COLD, 60, 1);
  assert.ok(L3.moist < 0.5, 'dried off in a minute in the wind');
  const L4 = { chap: 0, moist: 1 };
  run(L4, { indoor: true, T: 21, RH: 0.5 }, 60, 1);
  assert.ok(L4.moist > L3.moist, 'indoors it stays moist longer');
});

test('the lips\' settings: the head editor\'s sliders, balm and lipAuto over the weather; the make-up uniform\'s slot', () => {
  for (const k of Object.keys(LIPS.fields)) assert.equal(FACE_FIELDS[k]?.group, 'mouth', k);
  assert.deepEqual(Object.keys(LIP_FIELDS), ['lipLines', 'lipChapped', 'lipBalm']);
  const L = { chap: 0.8, moist: 0 };
  assert.deepEqual(lipValues(null, null), { lines: 1, chapped: 0, moist: 0 }, 'the rules\' base lines, nothing chapped');
  assert.equal(lipValues({ lipLines: -1 }).lines, 0, 'smooth');
  assert.ok(Math.abs(lipValues(null, L).chapped - 0.8) < 1e-9, 'the weather\'s');
  assert.ok(lipValues({ lipBalm: 1 }, L).chapped === 0 && lipValues({ lipBalm: 1 }, L).moist >= 0.8, 'balm keeps it off, glossy');
  assert.equal(lipValues({ lipAuto: false }, L).chapped, 0, 'the weather left off');
  assert.equal(lipValues({ lipChapped: 0.4, lipAuto: false }, L).chapped, 0.4, 'his own still');
  assert.equal(MK_HEAD, MK_LIP + 1, 'the lips the header\'s last slot, the spots after it');
  const U = makeupUniforms({ lipLines: 0.5, lipChapped: 0.25 });
  assert.equal(U.length, MK_N * 4);
  assert.deepEqual(Array.from(U.slice(MK_LIP * 4, MK_LIP * 4 + 4)), [1.5, 0.25, 0, 0]);
});

test('on the figure: his body weather\'s lips put in his make-up uniform (body and ICT head share it); his face over it', () => {
  const m = makeOperatorMaterial(), hm = makeOperatorHeadMaterial(m), fig = { mat: m };
  const U = m.userData.U[MAKEUP_UNIFORM].value;
  assert.equal(hm.userData.U[MAKEUP_UNIFORM].value, U);
  applyMakeup(fig, { lipLines: 0.2 }, {});
  assert.ok(Math.abs(U[MK_LIP * 4] - 1.2) < 1e-6 && U[MK_LIP * 4 + 1] === 0);
  // (out in the cold: his body weather steps his lips; applied with the rest of his weather)
  const st = createBodyWeather(0);
  for (let i = 0; i < 2 * 3600 / 5; i++) stepBodyWeather(st, { T: -8, RH: 0.3, wind: [8, 0], open: 1 }, { speed: 0 }, 5);
  assert.ok(st.lips.chap > 0.5, `two hours out: ${st.lips.chap}`);
  if (m.userData.uWx || m.userData.U?.uWx) applyBodyWeather(fig, st, true);
  else applyLips(fig, st.lips);
  assert.ok(U[MK_LIP * 4 + 1] > 0.5, 'chapped on his lips');
  assert.ok(Math.abs(U[MK_LIP * 4] - 1.2) < 1e-6, 'his face\'s lines kept');
  // (balm on: kept off)
  applyMakeup(fig, { lipBalm: 1 }, {});
  applyLips(fig, st.lips);
  assert.equal(U[MK_LIP * 4 + 1], 0);
});

test('the shader: the lips\' chunk in the skin, after the lipstick, reading the pose and the slot; its numbers from the rules', () => {
  assert.ok(GARMENT_FRAG_FN.includes(MK_LIP_TEX), 'in skinSurf');
  assert.ok(GARMENT_FRAG_FN.indexOf(MK_LIP_TEX) > GARMENT_FRAG_FN.indexOf('lipstick (uMK[1].w'), 'after the lipstick');
  for (const u of ['uFA', 'uFB', 'uFT']) assert.match(GARMENT_FRAG_DECL + GARMENT_FRAG_FN, new RegExp(`uniform vec4[^;]*\\b${u}\\b`), u);
  assert.ok(MK_LIP_TEX.includes(`uMK[${MK_LIP}]`) && MK_LIP_TEX.includes('cr>0.&&lip>0.'));
  assert.ok(!/NaN|undefined/.test(MK_LIP_TEX));
  let b = 0, p = 0;
  for (const c of MK_LIP_TEX) (b += c === '{' ? 1 : c === '}' ? -1 : 0), (p += c === '(' ? 1 : c === ')' ? -1 : 0);
  assert.equal(b, 0, 'braces balanced');
  assert.equal(p, 0, 'parentheses balanced');
  // (every name it uses declared in skinSurf or before it)
  for (const n of ['lq', 'lyy', 'lip', 'cr', 'h31', 'vn', 'aF']) assert.ok(GARMENT_FRAG_FN.indexOf(n) < GARMENT_FRAG_FN.indexOf(MK_LIP_TEX), n);
  assert.ok(MK_LIP_TEX.includes(String(LIPS.cracks.depth)) && MK_LIP_TEX.includes(String(LIPS.stretch.smile)));
});

/* ------------------------------------------------------------------ the teeth ------------------------------------------------------------------ */

const extent = (H, q) => {
  let y0 = Infinity, y1 = -Infinity;
  const c = [0, 0, 0];
  for (let i = q.s; i < q.s + q.c; i++) {
    for (let k = 0; k < 3; k++) c[k] += H[i * 3 + k] / q.c;
    y0 = Math.min(y0, H[i * 3 + 1]);
    y1 = Math.max(y1, H[i * 3 + 1]);
  }
  return { c, y0, y1 };
};

test('each tooth\'s moves: his set\'s, his seed\'s crooked and uneven, his own, his missing front teeth', () => {
  assert.equal(ictSlot(8), 7, 'the ICT tooth 8 (upper, his right central incisor) is the set\'s slot 7');
  for (let t = 0; t < 32; t++) assert.equal(ictSlot(ictSlot(t)), t);
  assert.equal(movesKey(toothMoves(null)), '', 'as they grow: nothing');
  assert.deepEqual(Array.from({ length: 20 }, (_, k) => stripSlot(k)), STRIP_SLOTS, 'the strip as people/body/teethSet.js counts it');
  assert.deepEqual(TEETH_VARY.rowClasses, HUMAN_ROW, 'a human row as people/body/teethSet.js has it');
  const crowd = toothMoves({ teeth: 'anatomy/teeth/crowded' }, {}, resolveTeethSet('anatomy/teeth/crowded'));
  assert.ok(crowd[8].turn !== 0 && crowd[8].out > 0 && crowd[8].along < 0, 'the set\'s turned and shifted tooth');
  const own = toothMoves({ teethEach: { 7: { turn: 1, len: 1, out: -0.5 } } });
  assert.ok(Math.abs(own[7].turn - (TEETH_VARY.slot.turn * Math.PI) / 180) < 1e-9);
  assert.ok(own[7].len > 1 && own[7].out < 0);
  const gone = toothMoves({ missing: [4] });
  assert.ok(gone[STRIP_SLOTS[4]].gone && !gone[STRIP_SLOTS[5]].gone, 'the strip\'s tooth 4: the set\'s slot ' + STRIP_SLOTS[4]);
  assert.ok(toothMoves({ teeth: 'anatomy/teeth/missing-front' }, {}, resolveTeethSet('anatomy/teeth/missing-front'))[7].gone, 'the set\'s missing front tooth');
  assert.ok(!toothMoves({ teeth: 'anatomy/teeth/missing-front', missing: [] }, {}, resolveTeethSet('anatomy/teeth/missing-front'))[7].gone, 'the face\'s missing over the set\'s');
  const a = toothMoves({ teethCrooked: 1 }, { seed: 'x' }), b = toothMoves({ teethCrooked: 1 }, { seed: 'x' }), c = toothMoves({ teethCrooked: 1 }, { seed: 'y' });
  assert.deepEqual(a, b, 'by his seed');
  assert.notDeepEqual(a, c);
  // (incisors more crooked than molars)
  const avg = (M, I) => I.reduce((s, i) => s + Math.abs(M[i].turn), 0) / I.length;
  let inc = 0, mol = 0;
  for (const s of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const M = toothMoves({ teethCrooked: 1 }, { seed: s });
    inc += avg(M, [6, 7, 8, 9, 22, 23, 24, 25]);
    mol += avg(M, [0, 1, 14, 15, 16, 17, 30, 31]);
  }
  assert.ok(inc > mol * 2, `incisors ${inc}, molars ${mol}`);
  assert.ok(toothMoves({ teethUneven: 1 }, { seed: 'x' }).some((m) => Math.abs(m.len - 1) > 0.05), 'uneven: lengths differ');
});

test('the ICT head\'s teeth moved: turned about their own axis, shifted, longer, a missing one folded away', () => {
  const H0 = ictShape(D, ictCoeffs(D, null)), H = H0.slice();
  const M = toothMoves({ teethEach: { 7: { turn: 1 }, 8: { along: 1 }, 6: { len: 1 }, 23: { out: 1 } }, missing: [6] });
  applyToothMoves(D, H, M);
  const T = D.teeth;
  // (slot 7: ICT tooth 8, turned: its middle where it was, its vertices moved)
  const t7 = ictSlot(7), e0 = extent(H0, T[t7]), e1 = extent(H, T[t7]);
  assert.ok(Math.hypot(e1.c[0] - e0.c[0], e1.c[2] - e0.c[2]) < 0.0004, 'turned about its own axis');
  let moved = 0;
  for (let i = T[t7].s; i < T[t7].s + T[t7].c; i++) moved = Math.max(moved, Math.hypot(H[i * 3] - H0[i * 3], H[i * 3 + 2] - H0[i * 3 + 2]));
  assert.ok(moved > 0.0005, `turned: ${moved}`);
  // (slot 8: along the arch, away from the middle, by the rules' along)
  const t8 = ictSlot(8), f8 = toothFrame(D, H0, t8), d8 = extent(H, T[t8]).c.map((v, k) => v - extent(H0, T[t8]).c[k]);
  assert.ok(Math.abs(d8[0] * f8.along[0] + d8[2] * f8.along[1] - TEETH_VARY.slot.along) < 1e-4, 'shifted along');
  assert.ok(Math.sign(f8.along[0]) === Math.sign(extent(H0, T[t8]).c[0]), 'away from the middle');
  // (slot 6: longer: the upper tooth's tip lower, its root where it was)
  const t6 = ictSlot(6), a6 = extent(H0, T[t6]), b6 = extent(H, T[t6]);
  assert.ok(b6.y0 < a6.y0 - 0.0015 && Math.abs(b6.y1 - a6.y1) < 1e-6, 'longer');
  // (slot 23: the lower row's, out)
  const t23 = ictSlot(23), f23 = toothFrame(D, H0, t23), d23 = extent(H, T[t23]).c.map((v, k) => v - extent(H0, T[t23]).c[k]);
  assert.ok(d23[0] * f23.out[0] + d23[2] * f23.out[1] > 0.001 && f23.out[1] > 0, 'out of the arch (forward)');
  // (the strip's tooth 6: its slot folded into its root, no height; the rest of the head untouched)
  const tg = ictSlot(STRIP_SLOTS[6]), eg = extent(H, T[tg]);
  assert.ok(eg.y1 - eg.y0 < 1e-7 && toothFrame(D, H, tg).gone);
  const skin = D.parts.find((p) => p.name === 'face');
  for (let i = skin.s; i < skin.s + skin.c; i += 97) assert.equal(H[i * 3], H0[i * 3]);
});

test('the rest head built with his teeth; its key and the face\'s key by them; the plain shared', () => {
  const R0 = ictRest(D, { BI, face: null }), R1 = ictRest(D, { BI, face: { teeth: 'anatomy/teeth/crowded' } }), R2 = ictRest(D, { BI, face: null });
  assert.equal(R0, R2, 'the plain head shared');
  assert.notEqual(R0.key, R1.key);
  const t = ictSlot(8), q = D.teeth[t];
  let d = 0;
  for (let i = q.s; i < q.s + q.c; i++) d = Math.max(d, Math.abs(R1.H[i * 3] - R0.H[i * 3]));
  assert.ok(d > 0.0003, 'the crowded set\'s tooth moved on his head');
  assert.notEqual(ictFaceKey({ teethCrooked: 0.5 }, { seed: 'a' }), ictFaceKey({ teethCrooked: 0.5 }, { seed: 'b' }));
  [R0, R1, R2].forEach(ictRelease);
});

test('braces: a bracket on each present tooth\'s front (the rows\' range), a wire a row; following the teeth as they move', () => {
  const H = ictShape(D, ictCoeffs(D, null));
  const B = TEETH_VARY.braces, per = B.row[1] - B.row[0] + 1;
  const A = braceAnchors(D, H);
  assert.equal(A.length, 2 * per, 'every tooth in the range');
  for (const a of A) {
    const q = D.teeth[a.t];
    assert.ok(a.i >= q.s && a.i < q.s + q.c, 'on its own tooth');
    const f = toothFrame(D, H, a.t);
    assert.ok((a.at[0] - f.c[0]) * f.out[0] + (a.at[2] - f.c[2]) * f.out[1] > 0, 'on its front');
    assert.ok(Math.abs(a.at[1] - (f.tip + f.up * B.fromTip)) < 0.003, 'at its height');
  }
  // (a missing tooth: none on it)
  const H2 = H.slice();
  applyToothMoves(D, H2, toothMoves({ missing: [4, 15] }));
  const A2 = braceAnchors(D, H2);
  assert.equal(A2.length, 2 * per - 2);
  assert.ok(!A2.some((a) => a.slot === STRIP_SLOTS[4] || a.slot === STRIP_SLOTS[15]));
  // (the mesh: brackets and wire, two groups; each vertex following its tooth's vertex)
  const G = bracesGeometry(A2);
  assert.equal(G.geometry.groups.length, 2);
  assert.equal(G.from.length, G.geometry.getAttribute('position').count);
  assert.ok(G.geometry.groups[1].count > 0, 'a wire');
  for (const v of G.geometry.getAttribute('position').array) assert.ok(Number.isFinite(v));
  const P0 = new Float32Array(D.n * 3), P = P0.slice();
  const lower = A2.find((a) => a.row === 1);
  P[lower.i * 3 + 1] -= 0.01;
  const fig = { braces: new THREE.Mesh(G.geometry), ictHead: { P0, geometry: { getAttribute: () => ({ array: P }) } } };
  fig.braces.userData = { base: G.base, from: G.from };
  assert.ok(followBraces(fig));
  const pos = G.geometry.getAttribute('position').array;
  let movedV = 0, still = 0;
  for (let v = 0; v < G.from.length; v++) {
    const d = Math.hypot(pos[v * 3] - G.base[v * 3], pos[v * 3 + 1] - G.base[v * 3 + 1], pos[v * 3 + 2] - G.base[v * 3 + 2]);
    if (G.from[v] === lower.i) assert.ok(Math.abs(d - 0.01) < 1e-6, 'with its tooth'), movedV++;
    else assert.ok(d < 1e-9), still++;
  }
  assert.ok(movedV > 0 && still > 0);
  // (the styles: the material library's kinds)
  for (const S of Object.values(BRACES_STYLES)) assert.ok(typeof S.bracket === 'string' && typeof S.wire === 'string');
});

test('looks: the face keeps them (saved and read back), the presets, a crowd\'s by chance and age', () => {
  const f = normalizeFace({ lipLines: 0.4, lipChapped: 2, lipBalm: 0.3, lipAuto: false, teethCrooked: 0.5, teethUneven: 0.2, braces: 'clear', teethEach: { 7: { turn: 0.5, len: -2, bogus: 1 }, 40: { turn: 1 }, 3: { turn: 0 } }, missing: [2] });
  assert.deepEqual(f, { lipLines: 0.4, lipChapped: 1, lipBalm: 0.3, teethCrooked: 0.5, teethUneven: 0.2, missing: [2], teethEach: { 7: { turn: 0.5, len: -1 } }, braces: 'clear', lipAuto: false });
  assert.deepEqual(normalizeFace(JSON.parse(JSON.stringify(f))), f, 'read back as saved');
  assert.equal(normalizeTeethVary({ braces: 'chrome' }).braces, undefined, 'no such style');
  // (the presets: each a face; the sets they name exist and are valid)
  for (const [k, P] of Object.entries(TEETH_PRESETS)) {
    const g = applyTeethPreset({ teeth: 'anatomy/teeth/old', braces: 'gold', lipLines: 0.5 }, k);
    assert.equal(g.lipLines, 0.5, k + ': the rest kept');
    if (P.face.teeth) assert.ok(TEETH_SET_IDS.includes(P.face.teeth) && resolveTeethSet(P.face.teeth).errors.length === 0, P.face.teeth);
  }
  assert.equal(applyTeethPreset({ teeth: 'anatomy/teeth/old', braces: 'gold' }, 'straight').teeth, undefined);
  assert.equal(applyTeethPreset(null, 'braces').braces, 'steel');
  // (a crowd: braces only for the young, crooked and missing teeth for some)
  const R = (() => {
    let a = 1;
    return () => ((a = (a * 16807) % 2147483647) / 2147483647);
  })();
  const T = { braces: { chance: 1, below: 0.3, styles: { steel: 1 } }, crooked: { chance: 1, amount: [0.2, 0.2], grow: 0.5 }, missing: { chance: 0, rise: 0, max: 1, front: 0 } };
  assert.equal(drawTeeth(R, 0.2, {}, T).braces, 'steel');
  assert.equal(drawTeeth(R, 0.6, {}, T).braces, undefined, 'not when older');
  assert.equal(drawTeeth(R, 0.6, {}, T).teethCrooked, 0.5, 'worse as he ages');
  let braces = 0, crooked = 0, missing = 0;
  for (let s = 0; s < 400; s++) {
    const P = personOf('m' + s), g = P.looks.face;
    if (g.braces) braces++, assert.ok(P.looks.age < 0.3, 'braces on the young');
    if (g.teethCrooked) crooked++;
    if (g.missing?.length) missing++;
    assert.deepEqual(normalizeFace(g).teethEach, g.teethEach);
  }
  assert.ok(braces > 0 && crooked > 40 && missing > 10 && missing < 200, `${braces} braces, ${crooked} crooked, ${missing} missing`);
});
