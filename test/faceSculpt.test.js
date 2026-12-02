import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FACE_FIELDS, FACE_KEYS, FACE_PRESETS, FACE_PRESET_KEYS, FX_N, FEM, normalizeFace, applyFacePreset, faceUniforms, faceKey, femOf, isBaseFace } from '../src/sim/faceSculpt.js';
import { FC, FID, deformHead, lidPoint, faceShape, eyeMove, mouthY, FACE_VERT, FACE_SHAPE_GLSL } from '../src/operator/faceRig.js';
import { GARMENT_VERT_NORMAL, GARMENT_FRAG, GARMENT_FRAG_FN, GARMENT_VERT_DECL } from '../src/operator/garment.js';
import { browMask, browY } from '../src/operator/hairGroom.js';
import { normalizeAgent, agentToMan } from '../src/ai/agents.js';
import { SC } from '../src/operator/sculpt.js';

const pose = (o = {}) => ({ A: [o.jaw ?? 0, o.lid ?? 0, o.lid ?? 0, 0], B: [0, 0, 0, 0], G: [0, 0, 0, 1] });
const X = (f, ctx) => faceUniforms(f, ctx);
const at = (h, id, uv, p, x) => deformHead(h, id, uv, p, [], x);

test('a face kept compact: only what differs, in range, colours hex, the missing teeth sorted; the presets', () => {
  assert.equal(normalizeFace(null), null);
  assert.equal(normalizeFace({}), null);
  assert.equal(normalizeFace({ eyeSize: 0, iris: 'blue?' }), null, 'nothing set');
  const f = normalizeFace({ eyeSize: 3, noseLength: -0.333, iris: '5A86B4', missing: [12, 3, 3, 40, -1, 2.5], junk: 1 });
  assert.deepEqual(f, { eyeSize: 1, noseLength: -0.33, iris: '#5a86b4', missing: [3, 12] });
  assert.equal(normalizeFace({ fem: 0 }).fem, 0, "a man's head kept under a woman's body");
  for (const k of FACE_KEYS) assert.ok(FACE_FIELDS[k].min < FACE_FIELDS[k].max, k);
  for (const k of FACE_PRESET_KEYS) assert.ok(FACE_PRESETS[k].label, k);
  // a part laid over the face; a whole face in its place (the colours kept)
  const g = applyFacePreset({ iris: '#4f7a4a', jaw: 0.5 }, 'round');
  assert.equal(g.jaw, 0.5);
  assert.equal(g.eyeOpen, 0.7);
  const w = applyFacePreset({ iris: '#4f7a4a', jaw: 0.5 }, 'woman');
  assert.deepEqual(w, { fem: 1, iris: '#4f7a4a' });
  for (const k of Object.keys(FEM)) assert.ok(FACE_FIELDS[k], `FEM's ${k} a slider`);
});

test('the uniforms: the base face all zeros; each slider in its slot; the iris and lips linear; a bit a missing tooth; the woman by her body', () => {
  assert.ok(isBaseFace(X(null)), 'the base face');
  assert.equal(X(null).length, FX_N * 4);
  assert.equal(faceKey(null), '');
  const U = X({ iris: '#5a86b4', pupil: 0.5, eyeSize: 0.4, eyeTilt: -0.2, monolid: 1, mouthWidth: 0.3, lips: '#c06060', teethSize: 0.5, missing: [0, 19], browArch: 0.8, browHeight: -0.4, brows: '#101010', noseTip: 0.6, earsOut: 0.7 });
  assert.ok(Math.abs(U[0] - Math.pow(0x5a / 255, 2.2)) < 1e-6 && Math.abs(U[2] - Math.pow(0xb4 / 255, 2.2)) < 1e-6 && U[3] === 1, 'the iris (linear), on');
  assert.ok(Math.abs(U[4] - 0.5) < 1e-6);
  assert.ok(Math.abs(U[8] - 0.4) < 1e-6 && Math.abs(U[11] + 0.2) < 1e-6);
  assert.equal(U[15], 1);
  assert.ok(Math.abs(U[16] - 0.3) < 1e-6);
  assert.equal(U[23], 1, 'the lips on');
  assert.ok(Math.abs(U[26] - 0.5) < 1e-6);
  assert.equal(U[28], 1 + (1 << 19), 'the missing teeth as bits');
  assert.ok(Math.abs(U[29] - 0.8) < 1e-6 && Math.abs(U[32] + 0.4) < 1e-6 && U[34] === 1);
  assert.ok(Math.abs(U[43] - 0.6) < 1e-6 && Math.abs(U[48] - 0.7) < 1e-6);
  // the woman's head: her body's unless her face says; its deltas over the sliders, in range
  assert.equal(femOf(null, { woman: true }), 1);
  assert.equal(femOf({ fem: 0 }, { woman: true }), 0);
  const W = X(null, { woman: true });
  assert.equal(W[39], 1);
  assert.ok(Math.abs(W[45] - FEM.jaw) < 1e-6 && Math.abs(W[17] - FEM.upperLip) < 1e-6);
  assert.notEqual(faceKey(null, { woman: true }), faceKey(null));
  assert.ok(Math.abs(X({ jaw: -1 }, { woman: true })[45] + 1) < 1e-6, 'clamped');
});

test('the sliders change the face: the nose, chin, jaw, lips, ears, cheekbones and eyes move where they are; the base face does not move', () => {
  const m = SC.polygonize('faceBare', null, 0.003);
  const n = m.pos.length / 3;
  const P = (x) => {
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) out.set(at([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], m.id[i], [m.uv[i * 2], m.uv[i * 2 + 1]], pose(), x), i * 3);
    return out;
  };
  const P0 = P(X(null));
  let worst = 0;
  for (let i = 0; i < n * 3; i++) worst = Math.max(worst, Math.abs(P0[i] - m.pos[i]));
  assert.ok(worst < 2e-6, `the base face unmoved: ${worst}`);
  // the vertex nearest a place on the face
  const near = (p, id = 1) => {
    let best = -1, bd = 1e9;
    for (let i = 0; i < n; i++) {
      if (m.id[i] !== id) continue;
      const d = Math.hypot(m.pos[i * 3] - p[0], m.pos[i * 3 + 1] - p[1], m.pos[i * 3 + 2] - p[2]);
      if (d < bd) (bd = d), (best = i);
    }
    return best;
  };
  const move = (f, i) => {
    const Q = P(X(f));
    return [0, 1, 2].map((c) => Q[i * 3 + c] - m.pos[i * 3 + c]);
  };
  const tip = near([0, -0.016, 0.12]), chin = near([0, -0.1, 0.09]), jaw = near([0.06, -0.08, 0.03]), lipU = near([0, -0.048, 0.1]), lipL = near([0, -0.058, 0.1]);
  const ear = near([0.093, 0.004, -0.014]), cheek = near([0.05, -0.006, 0.08]), brow = near([0.03, 0.045, 0.08]);
  assert.ok(move({ noseLength: 1 }, tip)[1] < -0.003, 'a longer nose: its tip down');
  assert.ok(move({ noseTip: 1 }, tip)[2] > 0.002, 'its tip out');
  assert.ok(move({ noseWidth: 1 }, near([0.012, -0.018, 0.1]))[0] > 0.002, 'a wider nose');
  assert.ok(move({ chin: 1 }, chin)[2] > 0.003, 'the chin forward');
  assert.ok(move({ jaw: 1 }, jaw)[0] > 0.004, 'a wider jaw');
  assert.ok(move({ upperLip: 1 }, lipU)[2] > 0.001 && move({ lowerLip: 1 }, lipL)[2] > 0.001, 'fuller lips');
  assert.ok(move({ upperLip: 1 }, lipL)[2] < 0.0005, "the upper lip's fullness not the lower lip's");
  assert.ok(move({ mouthWidth: 1 }, near([0.022, -0.053, 0.09]))[0] > 0.001, 'a wider mouth');
  assert.ok(move({ ears: 1 }, ear)[0] > 0.0015 && move({ earsOut: 1 }, ear)[0] > 0.004, 'the ears bigger, out');
  assert.ok(move({ cheekbones: 1 }, cheek)[2] > 0.0015, 'the cheekbones');
  assert.ok(move({ forehead: 1 }, near([0, 0.058, 0.1]))[2] > 0.002, 'the forehead');
  assert.ok(move({ faceWidth: 1 }, cheek)[0] > 0.002, 'the face wider');
  // the eyes: bigger, further apart, higher; the eyeball and its lids with them, the skin round them less
  const eye = m.id.findIndex((id, i) => id === FID.eye && m.pos[i * 3] > 0);
  const e = move({ eyeSpacing: 1, eyeHeight: 1 }, eye);
  assert.ok(Math.abs(e[0] - 0.003) < 2e-4 && Math.abs(e[1] - 0.003) < 2e-4, `the eye moved ${e}`);
  const sk = move({ eyeSpacing: 1 }, brow);
  assert.ok(sk[0] > 0 && sk[0] < 0.003, 'the skin above it a part of the way');
  assert.equal(move({ eyeSize: 1 }, near([0.12, -0.02, -0.05]))[0], 0, 'nothing far off');
  // the woman's head: the brow ridge in, the jaw narrower, the lips fuller
  const W = X(null, { woman: true });
  const Qw = P(W);
  assert.ok(Qw[jaw * 3] < m.pos[jaw * 3] - 0.002, 'her jaw narrower');
  assert.ok(Qw[near([0.03, 0.037, 0.09]) * 3 + 2] < m.pos[near([0.03, 0.037, 0.09]) * 3 + 2] - 0.001, 'her brow ridge softer');
  assert.ok(Qw[lipU * 3 + 2] > m.pos[lipU * 3 + 2] + 0.0005, 'her lips fuller');
  // the GLSL has every slot the JS reads (the same fields in the vertex shader)
  for (const s of ['uFX[2]', 'uFX[3].x', 'uFX[3].y', 'uFX[3].w', 'uFX[6].z']) assert.ok(FACE_VERT.includes(s), s);
  for (const s of ['uFX[4].x', 'uFX[4].y', 'uFX[4].z', 'uFX[4].w', 'uFX[6].x', 'uFX[10].x', 'uFX[10].y', 'uFX[10].z', 'uFX[10].w', 'uFX[11].x', 'uFX[11].y', 'uFX[11].z', 'uFX[11].w', 'uFX[12].x', 'uFX[12].y', 'uFX[12].z', 'uFX[3].z', 'uFX[9].w']) assert.ok(FACE_SHAPE_GLSL.includes(s), s);
  assert.ok(GARMENT_VERT_NORMAL.includes(FACE_SHAPE_GLSL) && GARMENT_VERT_DECL.includes(`uFX[${FX_N}]`));
  const bal = (s) => [...s].reduce((a, c) => a + (c === '{' ? 1 : c === '}' ? -1 : c === '(' ? 100 : c === ')' ? -100 : 0), 0);
  assert.equal(bal(GARMENT_VERT_NORMAL), 0, 'braces and brackets balanced');
  assert.equal(bal(GARMENT_FRAG_FN), 0);
  assert.equal(bal(GARMENT_FRAG), 0);
  assert.ok(!/NaN|undefined/.test(GARMENT_VERT_NORMAL + GARMENT_FRAG_FN + GARMENT_FRAG));
});

test("the iris's colour applied: the eyeball's and the painted eye's by uFX, the seed's without; the pupil, sclera and limbal ring drawn", () => {
  assert.match(GARMENT_FRAG_FN, /vec3 irisC\(\)\{return uFX\[0\]\.w>\.5\?uFX\[0\]\.rgb:/);
  const eye = GARMENT_FRAG_FN.slice(GARMENT_FRAG_FN.indexOf('void eyeSurf'));
  for (const s of ['irisC()', 'uFX[1].x', 'uFX[1].y', 'uFX[1].z', 'uFX[1].w', 'collarette', 'limbal']) assert.ok(eye.includes(s), s);
  // its fine detail where it resolves (near), painted plain further off
  assert.ok(eye.includes('aF('));
  const skin = GARMENT_FRAG_FN.slice(GARMENT_FRAG_FN.indexOf('void skinSurf'), GARMENT_FRAG_FN.indexOf('void eyeSurf'));
  assert.ok(skin.includes('irisC()'), 'the painted eye (far) the same iris');
  assert.ok(skin.includes('uFX[5].w>.5?uFX[5].rgb'), "the lips' colour");
  assert.ok(skin.includes('uFX[8].z>.5?uFX[9].rgb'), "the brows' colour");
  const U = X({ iris: '#4f7a4a' });
  assert.deepEqual(Array.from(U.slice(0, 4)).map((v) => +v.toFixed(4)), [0x4f, 0x7a, 0x4a].map((v) => +Math.pow(v / 255, 2.2).toFixed(4)).concat(1));
});

test('the teeth: hidden behind the lips with the mouth shut, seen when it opens (speech, an expression), sculpted or not; their size, gaps and missing ones', () => {
  const m = SC.polygonize('faceBare', null, 0.003);
  const n = m.pos.length / 3;
  const posed = (p, x) => {
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) out.set(deformHead([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], m.id[i], [m.uv[i * 2], m.uv[i * 2 + 1]], p, [], x), i * 3);
    return out;
  };
  // the first thing a ray from in front meets (Möller–Trumbore over the mouth's triangles)
  const hit = (P, o, d) => {
    let best = 1e9, id = -1;
    const I = m.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      if (Math.min(P[a + 2], P[b + 2], P[c + 2]) < 0.05 || Math.abs(P[a + 1] + 0.055) > 0.04) continue;
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
      const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
      if (Math.abs(det) < 1e-14) continue;
      const s = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]];
      const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
      if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
      const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
      if (v < 0 || u + v > 1) continue;
      const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
      if (tt > 0 && tt < best) (best = tt), (id = m.id[I[t]]);
    }
    return id;
  };
  const teethSeen = (P) => {
    let seen = 0;
    for (let x = -0.008; x <= 0.0081; x += 0.004)
      for (let y = FC.MY - 0.0115; y <= FC.MY + 0.004; y += 0.001) // (not along the line itself: the lips' copies a hair apart)
        if (hit(P, [x, y, 0.2], [0, 0, -1]) === FID.teeth) seen++;
    return seen;
  };
  for (const [name, x] of [['his own face', null], ['a sculpted face', X({ teethSize: 0.8, upperLip: 1, lowerLip: 0.8, mouthWidth: 0.5, bow: 1, corners: 0.5 })], ["the woman's head", X(null, { woman: true })]]) {
    assert.equal(teethSeen(posed(pose(), x)), 0, `${name}: shut, no tooth seen`);
    const open = teethSeen(posed(pose({ jaw: 0.7 }), x));
    assert.ok(open >= 6, `${name}: open (speech), the teeth seen: ${open} rays`);
  }
  // an expression's (fear: the jaw a little open) shows them too
  assert.ok(teethSeen(posed(pose({ jaw: 0.45 }), null)) > 0);
  // bigger teeth: longer from their root
  const t = m.id.findIndex((id, i) => id === FID.teeth && m.uv[i * 2] < 0.5 && m.pos[i * 3 + 1] < FC.MY);
  const big = deformHead([m.pos[t * 3], m.pos[t * 3 + 1], m.pos[t * 3 + 2]], FID.teeth, [m.uv[t * 2], m.uv[t * 2 + 1]], pose(), [], X({ teethSize: 1 }));
  assert.ok(big[1] < m.pos[t * 3 + 1] - 0.001, 'an upper tooth longer');
  // the gaps and the missing ones in the shader: dark, by the tooth's index from its uv
  const frag = GARMENT_FRAG.slice(GARMENT_FRAG.indexOf('else if(id==22)'));
  assert.ok(frag.includes('uFX[6].w') && frag.includes('>>k') && frag.includes('uFX[6].y'));
});

test('the animation still drives a sculpted face: the jaw opens it, the lids shut over its eyes, the brows move', () => {
  const x = X({ eyeSize: 0.8, eyeSpacing: -0.6, eyeTilt: 0.7, eyeOpen: 0.6, eyeLower: -0.4, hood: 0.7, monolid: 0.5, chin: 1, jaw: 0.8, lowerLip: 1 });
  // a blink: each lid's edge meets the other's, as on the base face
  for (const side of [-1, 1])
    for (const u of [-0.6, 0, 0.6]) {
      const up = at([side * 0.03, 0.02, 0.08], FID.lid, [u, 0], pose({ lid: 1 }), x), lo = at([side * 0.03, 0.01, 0.08], FID.lid, [u, 2], pose({ lid: 1 }), x);
      assert.ok(up[1] <= lo[1] + 1e-4, `shut at u ${u}: upper ${up[1]}, lower ${lo[1]}`);
      const up0 = at([side * 0.03, 0.02, 0.08], FID.lid, [u, 0], pose(), x);
      assert.ok(up0[1] > lo[1] + (Math.abs(u) < 0.3 ? 0.005 : 0.001), 'and open');
    }
  // an open lid's arc as sculpted: rounder (eyeOpen) is higher
  const a = lidPoint(1, 0, 0, true, 0, 0, [], X({ eyeOpen: 1 })), b = lidPoint(1, 0, 0, true, 0, 0, [], X(null));
  assert.ok(a[1] > b[1] + 0.0008);
  // the jaw: the chin goes down with it, by as much as on the base face
  const chin = [0, -0.1, 0.085];
  const d0 = at(chin, 1, [1, 0], pose({ jaw: 1 }), null)[1] - at(chin, 1, [1, 0], pose(), null)[1];
  const d1 = at(chin, 1, [1, 0], pose({ jaw: 1 }), x)[1] - at(chin, 1, [1, 0], pose(), x)[1];
  assert.ok(d0 < -0.01 && Math.abs(d1 - d0) < 0.002, `the jaw: ${d0} base, ${d1} sculpted`);
  // the brows raised by the expression on a sculpted brow
  const br = [0.016, 0.042, 0.085];
  const pr = { A: [0, 0, 0, 0], B: [1, 0, 0, 0], G: [0, 0, 0, 1] };
  assert.ok(at(br, 1, [1, 0], pr, x)[1] > at(br, 1, [1, 0], pose(), x)[1] + 0.002);
  // eyeMove: the eyeball turned by the gaze, then moved as sculpted
  const E = eyeMove([0.031, 0.017, 0.09], FID.eye, x);
  assert.ok(E && E.s > 1 && E.c[0] < 0.031);
  assert.deepEqual(faceShape([0, 0, 0.1], 1, null), [0, 0, 0]);
});

test("the brows as sculpted: the groom's shells follow their line, thickness and gap (hairGroom.js browMask, the shader's browY)", () => {
  const ax = 0.035;
  const y0 = browY(ax), yUp = browY(ax, X({ browHeight: 1 })), yArch = browY(ax, X({ browArch: 1 })), yFlat = browY(ax, X({ browArch: -1 }));
  assert.ok(Math.abs(yUp - y0 - 0.004) < 1e-6 && yArch > y0 + 0.003 && yFlat < y0 - 0.003);
  // the peak of an angled brow at its outer third
  const ang = X({ browAngle: 1 });
  assert.ok(browY(0.044, ang) - browY(0.044) > browY(0.02, ang) - browY(0.02) + 0.003);
  assert.ok(browMask(ax, y0 + 0.0055, 0.08, X({ browHeight: 1 })) > 0.9 && browMask(ax, y0 + 0.0055, 0.08) < 0.1, 'the mask moved up');
  assert.ok(browMask(0.0125, y0, 0.08) > 0.5 && browMask(0.0125, browY(0.0125), 0.08, X({ browGap: 1 })) < 0.05, 'a wider gap');
  assert.ok(browMask(ax, y0 + 0.0047, 0.08, X({ browThick: 1 })) > 0.5 && browMask(ax, y0 + 0.0047, 0.08) < 0.1, 'thicker');
  assert.ok(GARMENT_FRAG_FN.includes('float browY(float ax)'));
});

test('saved with the agent: his looks keep his face (compact), into the squad and back; nothing saved for the base face', () => {
  const A = normalizeAgent({ name: 'Faced', looks: { face: { eyeSize: 0.5, iris: '#6A5A8C', missing: [4, 4, 15], junk: 2 } } });
  assert.deepEqual(A.looks.face, { eyeSize: 0.5, iris: '#6a5a8c', missing: [4, 15] });
  const again = normalizeAgent(JSON.parse(JSON.stringify(A)));
  assert.deepEqual(again.looks.face, A.looks.face, 'saved and loaded');
  assert.deepEqual(agentToMan(again).looks.face, A.looks.face, "the squad's man");
  assert.equal(normalizeAgent({ looks: { face: { eyeSize: 0 } } }).looks.face, undefined);
  assert.ok(JSON.stringify(A.looks.face).length < 80, 'small');
});
