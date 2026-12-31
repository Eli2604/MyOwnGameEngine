// FEAT-376 (WP-TEETH3, round 241): the sculpted head's close-up teeth (operator/faceTeeth.js) turned, shifted along the arch
// and out of it, tipped and longer as the ICT head's (the teeth set's slots and the face's own: sim/teethVary.js toothMoves);
// the painted strip's missing slot darkening only its own tooth on the ICT head (its molars a band past the ten); braces and a
// tooth's own moves in the assistant's listLooks; a tooth picked by a click (the hit triangle's tooth).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { teethUniforms, teethLayout, teethPartPoint, toothTurnOut, TEETH_VERT_DECL, TEETH_FRAG_SURF } from '../src/operator/faceTeeth.js';
import { TEETH_VARY, toothMoves, toothOfVertex, toothOfTriangle, ictSlot } from '../src/sim/teethVary.js';
import { resolveTeethSet, packTeethState } from '../src/people/body/teethSet.js';
import { parseIctHead, setIctHead, ictAttributes } from '../src/operator/ictHead.js';
import { GARMENT_FRAG } from '../src/operator/garment.js';
import { studioMethods } from '../src/editor/assistantStudio.js';

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));

/** The crown's middle of slot k (its axis at t 0.6) with the uniforms U. */
const crown = (U, k) => teethPartPoint(5.5, 8 + 2 * k + 0.6, U.TE, U.TP, [0, 0, 0]);
/** A ring point round slot k's tooth (column u 0..1, t). */
const ring = (U, k, u, t = 0.75) => teethPartPoint(4 + u, 8 + 2 * k + t, U.TE, U.TP, [0, 0, 0]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const plain = () => Array.from({ length: 32 }, () => ({ turn: 0, along: 0, out: 0, tilt: 0, len: 1, size: 1, gone: false }));

test('no moves: the uniforms as before (TE\'s first number the state + 8 × class only)', () => {
  const U = teethUniforms(null, { moves: plain() }), U0 = teethUniforms(null);
  assert.deepEqual([...U.TE], [...U0.TE]);
  assert.deepEqual([...U.TP], [...U0.TP]);
  for (let k = 0; k < 32; k++) assert.ok(U.TE[k * 4] < 64, `slot ${k}`);
});

test('a tooth turned about its upright axis: its ring turns, its middle stays, the others unmoved; the turn read back', () => {
  const M = plain(), k = 8;
  M[k].turn = 0.4;
  const U0 = teethUniforms(null), U = teethUniforms(null, { moves: M });
  const [tu, ou] = toothTurnOut(U.TE[k * 4]);
  assert.ok(Math.abs(tu - 0.4) < TEETH_VARY.sculpt.turnMax / 127, `turn ${tu}`);
  assert.equal(ou, 0);
  assert.ok(dist(crown(U, k), crown(U0, k)) < 0.0006, 'its axis near its place (leant out, turned with it)');
  assert.ok(dist(ring(U, k, 0), ring(U0, k, 0)) > 0.0008, 'its side turned');
  for (const j of [7, 9, 24]) assert.ok(dist(ring(U, j, 0), ring(U0, j, 0)) < 1e-9, `slot ${j} unmoved`);
  // (the class still read under the packed turn)
  assert.equal(Math.floor((U.TE[k * 4] % 64) / 8), Math.floor(U0.TE[k * 4] / 8));
});

test('shifted along the arch (away from the middle), out of it, tipped and longer', () => {
  const k = 9, U0 = teethUniforms(null);
  const M = plain();
  M[k].along = 0.0012;
  const Ua = teethUniforms(null, { moves: M });
  assert.ok(Math.abs(Ua.TP[k * 4]) > Math.abs(U0.TP[k * 4]) + 0.0006, 'its middle further from the middle');
  const M2 = plain();
  M2[k].out = 0.0015;
  const Uo = teethUniforms(null, { moves: M2 }), a = crown(U0, k), b = crown(Uo, k);
  assert.ok(Math.abs(dist(a, b) - 0.0015) < 0.0001, `out by ${dist(a, b)}`);
  assert.ok(b[2] > a[2], 'out of the arch: forward at the front');
  const M3 = plain();
  M3[k].tilt = 0.2;
  M3[k].len = 1.4;
  const Ut = teethUniforms(null, { moves: M3 });
  const tip0 = teethPartPoint(5.5, 8 + 2 * k + 1, U0.TE, U0.TP), tip = teethPartPoint(5.5, 8 + 2 * k + 1, Ut.TE, Ut.TP);
  assert.ok(tip[2] > tip0[2] + 0.001, 'its tip out');
  assert.ok(tip[1] < tip0[1] - 0.001, 'longer: an upper tooth\'s tip lower');
});

test('the face\'s own moves (teethEach, crooked) and the set\'s turn, along and out on the sculpted head', () => {
  const face = { teethEach: { 7: { turn: 1, out: -0.5 } }, teethCrooked: 0.4, markSeed: 'x' };
  const M = toothMoves(face, {}, null), U = teethUniforms(null, { moves: M }), U0 = teethUniforms(null);
  const [tu, ou] = toothTurnOut(U.TE[7 * 4]);
  assert.ok(Math.abs(tu - M[7].turn) < 0.02 && Math.abs(ou - M[7].out) < 0.0001, 'his own read back');
  let moved = 0;
  for (let k = 0; k < 32; k++) if (dist(ring(U, k, 0.25), ring(U0, k, 0.25)) > 1e-5) moved++;
  assert.ok(moved > 20, `crooked moves most teeth: ${moved}`);
  // (a set's own turn: crowded's; its state and class still the state texture's under it)
  const S = resolveTeethSet('anatomy/teeth/crowded'), P = packTeethState(S), Us = teethUniforms(S);
  const turned = S.slots.filter((s) => s.turn || s.out);
  assert.ok(turned.length > 0, 'crowded turns some');
  for (let k = 0; k < 32; k++) assert.equal(Us.TE[k * 4] % 64, P[k * 4], `slot ${k}`);
  for (const s of turned) assert.ok(Us.TE[s.i * 4] >= 64, `slot ${s.i} packed`);
  // (the layout's along: the set's along moves its middle)
  const L = teethLayout(S), L0 = teethLayout({ ...S, slots: S.slots.map((s) => ({ ...s, along: 0 })) });
  for (const s of S.slots.filter((q) => q.along)) assert.notEqual(L.slots[s.i].cx, L0.slots[s.i].cx);
});

test('the GLSL reads the class and the turn and out under the packed number', () => {
  assert.ok(TEETH_VERT_DECL.includes('int c=int(mod(E.x,64.)/8.+1e-4)'));
  assert.ok(TEETH_VERT_DECL.includes('floor(E.x/64.') && TEETH_VERT_DECL.includes('return bs+Tg*l.x'));
  assert.ok(TEETH_FRAG_SURF.includes('int c=int(mod(E.x,64.)/8.+1e-4)'));
  assert.ok(!/int c=int\(E\.x\/8\./.test(TEETH_VERT_DECL + TEETH_FRAG_SURF));
});

test('the painted strip on the ICT head: a molar a band past the ten (not darkened with its premolar), the front teeth on theirs', () => {
  const A = ictAttributes(D, D.pos);
  D.teeth.forEach((t, q) => {
    const j = q % 16, ki = Math.floor(A.uv[t.s * 2 + 1] * 4.5) + 5;
    if (j < 3 || j > 12) assert.ok(ki < 0 || ki > 9, `tooth ${q}: band ${ki}`);
    else assert.equal(ki, t.slot, `tooth ${q}`);
  });
  assert.ok(GARMENT_FRAG.includes('bool ow=ki>=0&&ki<=9') && GARMENT_FRAG.includes('if(ow&&((int(uFX[7].x+.5)>>k)&1)==1)'));
});

test('a tooth picked by a click: the hit triangle\'s tooth (the set\'s slot), none off the teeth', () => {
  for (let t = 0; t < 32; t++) {
    const T = D.teeth[t];
    assert.equal(toothOfVertex(D, T.s), ictSlot(t));
    assert.equal(toothOfVertex(D, T.s + T.c - 1), ictSlot(t));
    assert.equal(toothOfTriangle(D, T.s, T.s + 1, 0), ictSlot(t));
  }
  assert.equal(toothOfVertex(D, 0), -1);
  assert.equal(toothOfTriangle(D, 0, 1, 2), -1);
  // (two corners on one tooth win over a third on its neighbour)
  const a = D.teeth[5], b = D.teeth[6];
  assert.equal(toothOfTriangle(D, b.s, a.s, a.s + 1), ictSlot(5));
});

test('listLooks: braces\' styles and a tooth\'s own moves', async () => {
  const L = await studioMethods.listLooks.call({ ed: {} });
  assert.deepEqual(Object.keys(L.face.braces.styles), Object.keys(TEETH_VARY.braces.styles));
  assert.ok(L.face.braces.use.includes('braces'));
  assert.deepEqual(L.face.teethVary.each.keys, ['turn', 'along', 'out', 'tilt', 'len']);
  assert.ok(L.face.teethVary.presets.braces && L.face.teethVary.sliders.includes('teethCrooked'));
});
