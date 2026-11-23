import { test } from 'node:test';
import assert from 'node:assert/strict';
import { garmentOf, faceOf, DRAWN, GARMENT_UNIFORMS, GARMENT_FRAG_FN, GARMENT_FRAG, GARMENT_VERT } from '../src/operator/garment.js';
import { coatSkirtGeometry, BI } from '../src/operator/rig.js';
import { papersCam } from '../src/intro/introScript.js';

const off = (v) => v.every((x) => x === 0);

test('a soldier wears nothing drawn: his camouflage as it was', () => {
  for (const id of ['soldier', 'knight', 'police', 'royal']) assert.ok(off(garmentOf(id).on), id);
  assert.deepEqual([...DRAWN].sort(), ['gentleman', 'period', 'pirate', 'sailor']);
});

test("a gentleman: a long coat of his cloth over a brocade waistcoat, the stock, knee breeches, white stockings, buckled shoes", () => {
  const G = garmentOf('gentleman', { cloth: [0.33, 0.23, 0.15], waistcoat: [0.72, 0.62, 0.42], breeches: [0.24, 0.2, 0.16] });
  assert.equal(G.on[0], 1);
  assert.equal(G.coat[3], 1, 'a coat');
  // (the coat is the cloth, sRGB as the shader had it: made linear)
  assert.ok(Math.abs(G.coat[0] - Math.pow(0.33, 2.2)) < 1e-6);
  assert.equal(G.waist[3], 1, 'a closed waistcoat: brocade');
  assert.deepEqual(G.waist.slice(0, 3), [0.72, 0.62, 0.42]);
  assert.equal(G.legs[3], 1, 'knee breeches');
  assert.equal(G.stock[3], 1, 'stockings');
  assert.equal(G.shoe[3], 1, 'shoes');
  assert.equal(G.shirt[3], 1, 'the stock at his throat');
});

test("a captain: his coat with gold facings and lace, a white waistcoat; a barefoot seaman's striped shirt, bare calves, no shoes", () => {
  const C = garmentOf('sailor', { cloth: [0.1, 0.13, 0.3], breeches: [0.88, 0.86, 0.8], coat: [0.1, 0.13, 0.3], facings: [0.78, 0.62, 0.2] });
  assert.equal(C.coat[3], 1);
  assert.equal(C.facing[3], 1);
  assert.equal(C.trim[3], 1, 'gold lace');
  assert.deepEqual(C.waist.slice(0, 3), [0.88, 0.86, 0.8]);
  const S = garmentOf('sailor', { cloth: [0.85, 0.82, 0.74], stripe: [0.15, 0.2, 0.45], barefoot: true });
  assert.ok(off(S.coat) && off(S.shoe) && off(S.stock), 'no coat, bare feet and calves');
  assert.equal(S.stripe[3], 1);
  const P = garmentOf('pirate', { boots: true, waistcoat: [0.2, 0.16, 0.12] });
  assert.equal(P.legs[3], 2, 'loose trousers to the calf');
  assert.equal(P.shoe[3], 2, 'sea boots');
  assert.equal(P.waist[3], 2, 'an open waistcoat');
  assert.equal(P.sash[3], 1);
  const W = garmentOf('period', { dress: [0.4, 0.2, 0.2] });
  assert.ok(off(W.legs), 'a woman: no breeches under her skirt');
});

test('faces: each his own from a seed, the same seed the same face; brows his hair colour', () => {
  const a = faceOf(7, { skin: 'light', hairColour: '#3b2a1a' }), b = faceOf(8, { skin: 'light' }), a2 = faceOf(7, { skin: 'light', hairColour: '#3b2a1a' });
  assert.deepEqual(a, a2);
  assert.notDeepEqual(a.face, b.face);
  for (const v of [...a.face, ...a.face2]) assert.ok(Number.isFinite(v) && v >= -1 && v <= 1);
  assert.equal(a.hair[3], 1);
  assert.ok(Math.abs(a.hair[0] - Math.pow(0x3b / 255, 2.2)) < 1e-6);
  assert.equal(b.hair[3], 0, 'no colour given: the shader its own');
  // a name works as a seed
  assert.deepEqual(faceOf('the captain'), faceOf('the captain'));
  // dark eyes for darker skin, mostly
  assert.ok(faceOf(3, { skin: 'dark' }).face2[3] <= 0.25);
});

test("the shader's pieces: its uniforms declared, the garment and the face functions there", () => {
  for (const k of GARMENT_UNIFORMS) assert.ok(GARMENT_FRAG_FN.length && GARMENT_VERT.includes('aG') && k.startsWith('u'));
  assert.match(GARMENT_FRAG_FN, /bool garment\(int id,vec3 p\)/);
  assert.match(GARMENT_FRAG_FN, /void skinSurf\(vec3 p,bool face\)/);
  // (each called once: every call is inlined into the program, noises and all, and on D3D (ANGLE)
  // cloth's ten calls and skinSurf's two took most of the figures' ~55 s compile)
  const src = (GARMENT_FRAG_FN + GARMENT_FRAG).replace(/\/\/.*/g, ''); // (its comments left out)
  const calls = (fn) => (src.match(new RegExp('[^a-zA-Z_]' + fn + '\\(', 'g')) ?? []).length;
  assert.equal(calls('cloth'), 2, 'cloth: defined, called once');
  assert.equal(calls('skinSurf'), 2, 'skinSurf: defined, called once');
  assert.equal(calls('garment'), 2, 'garment: defined, called once');
});

test("a coat's skirts: two layers (cloth and lining), open at the front, skinned to the hips and thighs, weights summing to one", () => {
  const g = coatSkirtGeometry();
  const P = g.attributes.position, G = g.attributes.aG, W = g.attributes.skinWeight, I = g.attributes.skinIndex;
  const regions = new Set();
  for (let i = 0; i < P.count; i++) {
    regions.add(G.getX(i));
    const s = W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i);
    assert.ok(Math.abs(s - 1) < 1e-5);
    assert.ok([BI.hips, BI.thighL, BI.thighR, 0].includes(I.getX(i)) && [BI.thighL, BI.thighR, 0].includes(I.getY(i)));
    // (waist to knee; nothing straight in front of him: the coat hangs open)
    assert.ok(P.getY(i) <= 1.05 && P.getY(i) >= 0.49);
    const th = Math.atan2(P.getX(i), P.getZ(i) - 0.004);
    assert.ok(Math.abs(th) > 0.2, `open at the front (${th.toFixed(2)})`);
  }
  assert.deepEqual([...regions].sort(), [5, 6]);
  assert.ok(g.index.count / 3 < 3000, 'cheap');
});

test("the papers shot: in front of the captain and off his left, at his eyes, looking at his face and hands", () => {
  for (const f of [[1, 0, 0], [0, 0, 1], [-0.6, 0, 0.8]]) {
    const Sp = { captain: [10, 2, 5], captainFacing: f };
    const { pos, look } = papersCam(Sp);
    const d = [pos[0] - 10, pos[2] - 5];
    assert.ok(d[0] * f[0] + d[1] * f[2] > 1.2, 'in front of him');
    // his left (facing +z, +x)
    assert.ok(d[0] * f[2] - d[1] * f[0] > 0.5, 'off his left');
    assert.ok(pos[1] - 2 > 1.4 && pos[1] - 2 < 1.7, 'at his eyes');
    assert.ok(look[1] - 2 > 1.25 && look[1] - 2 < 1.45, 'between his face and his hands');
    const dist = Math.hypot(pos[0] - look[0], pos[2] - look[2]);
    // (a 40 mm lens through the letterbox: some 0.9 m of him in the frame from there, his face (1.7) to the papers in his hand (1.1))
    assert.ok(dist > 2.1 && dist < 2.9, `${dist.toFixed(2)} m`);
  }
});
