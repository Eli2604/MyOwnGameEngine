import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BI } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, ictCoeffs, ictShape, ictHeadShape, ictCarries, ictShapeValues, ictShapeKey, ictFaceKey, ictRest, ictRelease, IctHead, ICT_SLIDERS } from '../src/operator/ictHead.js';
import { HEAD_SHAPE, SLIDER_SHAPE_KEYS, teethShadeRgb } from '../src/sim/headShape.js';
import { FACE_IDENTITY } from '../src/sim/faceIdentity.js';
import { normalizeFace, applyFacePreset, FACE_FIELDS } from '../src/sim/faceSculpt.js';
import { mhToothOf, mhTeethPaint, mhTeethPlace, mhIrisShader, MhEyesTeethOnFigure, wearMhEyesTeeth } from '../src/operator/mhEyesTeeth.js';
import { mhEyeShader, SKIN_RULES } from '../src/operator/skinA6.js';
import { IRIS_GLSL, GARMENT_FRAG_FN } from '../src/operator/garment.js';

// FEAT-337 (AAA A5, WP-HEADID): the head of real proportions, its left parts: the nose's width, bridge and tip and the
// cheekbones as the ICT head's shape modes (headShape.json sliders) instead of the shader's fields; MakeHuman's CC0 eyes and
// teeth on a figure's looks (face.mhEyes, face.mhTeeth), the teeth painted from his looks, the iris his.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const ET = JSON.parse(readFileSync(new URL('mh/eyesTeeth.json', DIR), 'utf8')).sets;
const H0 = ictShape(D, ictCoeffs(D, null));
const part = (n) => D.parts.find((p) => p.name === n);
const dist = (A, B, i) => Math.hypot(A[i * 3] - B[i * 3], A[i * 3 + 1] - B[i * 3 + 1], A[i * 3 + 2] - B[i * 3 + 2]);

test('shape modes: the four sliders no identity mode carries are the head\'s own geometry, the shader\'s field left out on it', () => {
  const none = Object.keys(FACE_IDENTITY.sliders).filter((k) => !FACE_IDENTITY.sliders[k].modes).sort();
  assert.deepEqual([...SLIDER_SHAPE_KEYS].sort(), none, 'headShape.json sliders: the faceIdentity.json sliders with modes null');
  for (const k of SLIDER_SHAPE_KEYS) {
    assert.ok(FACE_FIELDS[k], `${k}: a face slider`);
    assert.ok(ICT_SLIDERS[k] != null, `${k}: its uFX slot (rig.js zeroes it on the ICT head's material)`);
    assert.equal(ictCarries(D, k), true, `${k}: carried by the head`);
    for (const P of HEAD_SHAPE.sliders[k].pulls) assert.ok(P.r?.length && (P.move || P.scale), `${k}: a pull with radii and a move`);
  }
  // (the region sliders' own stay theirs: not face sliders twice)
  for (const k of SLIDER_SHAPE_KEYS) assert.equal(HEAD_SHAPE.fields[k], undefined, `${k} not a region field`);
});

test('shape modes: each moves its own part of the face a few mm (as its field did), not the eyes or the teeth', () => {
  const L = D.landmarks;
  const near = { noseWidth: L.noseTip, noseBridge: L.bridge, noseTip: L.noseTip, cheekbones: null };
  for (const k of SLIDER_SHAPE_KEYS) {
    for (const v of [1, -1]) {
      const H = ictHeadShape(D, H0.slice(), { [k]: v });
      let mx = 0, at = -1;
      for (let i = 0; i < D.n; i++) {
        const d = dist(H, H0, i);
        if (d > mx) (mx = d), (at = i);
      }
      assert.ok(mx > 0.002 && mx < 0.006, `${k} ${v}: ${(mx * 1000).toFixed(2)} mm at most`);
      const c = near[k];
      if (c != null) assert.ok(Math.hypot(...[0, 1, 2].map((j) => H0[at * 3 + j] - H0[c * 3 + j])) < 0.035, `${k}: moved near its landmark`);
      else assert.ok(Math.abs(Math.abs(H0[at * 3]) - 0.05) < 0.015 && Math.abs(H0[at * 3 + 1]) < 0.02, `cheekbones: at the cheek (${H0[at * 3].toFixed(3)}, ${H0[at * 3 + 1].toFixed(3)})`);
      for (const n of ['eyeL', 'eyeR', 'teeth', 'gums']) {
        const p = part(n);
        for (let i = p.s; i < p.s + p.c; i += 7) assert.equal(dist(H, H0, i), 0, `${k}: ${n} unmoved`);
      }
    }
  }
  // (wider is wider: the nose's wings apart; the bridge and the tip forward; the cheekbones out and forward)
  const Hw = ictHeadShape(D, H0.slice(), { noseWidth: 1 }), Hc = ictHeadShape(D, H0.slice(), { cheekbones: 1 });
  let wing = 0, cheek = 0;
  for (let i = 0; i < D.n; i++) {
    if (Math.abs(H0[i * 3 + 1] - H0[L.noseTip * 3 + 1]) < 0.006 && H0[i * 3 + 2] > 0.1) wing += Math.sign(H0[i * 3]) * (Hw[i * 3] - H0[i * 3]);
    cheek += Math.sign(H0[i * 3]) * (Hc[i * 3] - H0[i * 3]) + (Hc[i * 3 + 2] - H0[i * 3 + 2]);
  }
  assert.ok(wing > 0 && cheek > 0, 'the wings apart, the cheekbones out');
});

test('shape modes: their values faceValue\'s (a woman\'s deltas in), in the rest head\'s key', () => {
  assert.deepEqual(ictShapeValues(null), {});
  assert.deepEqual(ictShapeValues({ noseWidth: 0.5, sag: 0.3 }), { noseWidth: 0.5, sag: 0.3 });
  const W = ictShapeValues({ fem: 1 });
  assert.ok(W.noseWidth < 0 && W.cheekbones > 0, 'her narrower nose, higher cheekbones');
  assert.notEqual(ictShapeKey({ noseTip: 0.4 }), ictShapeKey(null));
  assert.notEqual(ictFaceKey({ noseTip: 0.4 }), ictFaceKey(null));
  const body = new Float32Array(30);
  const a = ictRest(D, { BI, bodyPos: body }), b = ictRest(D, { BI, bodyPos: body, face: { cheekbones: 0.8 } });
  assert.notEqual(a, b, 'another cheek, another rest head');
  assert.ok(Math.max(...Array.from({ length: 200 }, (_, j) => dist(a.H, b.H, j * 40))) > 0, 'built moved');
  ictRelease(a);
  ictRelease(b);
});

test('looks: face.mhEyes and face.mhTeeth kept by normalizeFace and over a whole-face preset', () => {
  assert.deepEqual(normalizeFace({ mhEyes: true, mhTeeth: 1 }), { mhEyes: true, mhTeeth: true });
  assert.equal(normalizeFace({ mhEyes: false, mhTeeth: 'yes' }), null);
  const f = applyFacePreset({ mhTeeth: true, jaw: 0.5 }, 'ogre');
  assert.equal(f.mhTeeth, true);
});

test('MakeHuman\'s teeth painted from his looks: the shade, the missing ones folded away, the gaps opened', () => {
  const S = ET.teeth, tooth = mhToothOf(D, S);
  assert.equal(tooth.length, S.n);
  assert.equal(tooth.filter((t) => t < 0).length, 0, 'every vertex on an ICT tooth');
  assert.equal(new Set(tooth).size, 32, 'all 32 teeth');
  const lin = (s) => teethShadeRgb(s).map((c) => Math.pow(c, 2.2));
  for (const s of [-1, 0, 0.8]) {
    const P = mhTeethPaint(D, S, normalizeFace({ teethShade: s }));
    lin(s).forEach((c, k) => assert.ok(Math.abs(P.rgb[k] - c) < 1e-6, `shade ${s}: the slider's colour`));
    assert.equal(P.gone.reduce((a, b) => a + b, 0), 0);
    assert.equal(P.shrink, 0);
  }
  // (the face's missing: the strip's 4 and 13 (an upper and a lower front tooth) → ICT teeth 8 and 25)
  const face = normalizeFace({ missing: [4, 13], teethGap: 1 });
  const P = mhTeethPaint(D, S, face);
  assert.deepEqual([...P.gone].flatMap((g, t) => (g ? [t] : [])), [8, 25]);
  assert.equal(P.shrink, HEAD_SHAPE.mhTeeth.gap);
  const off = Float32Array.from(S.off), plain = mhTeethPlace(S, H0, off), out = mhTeethPlace(S, H0, off, P);
  // (a missing tooth folded onto its anchors: no offset; a present one narrower across, the same height)
  const ext = (A, t) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < S.n; i++) if (tooth[i] === t) (x0 = Math.min(x0, A[i * 3])), (x1 = Math.max(x1, A[i * 3])), (y0 = Math.min(y0, A[i * 3 + 1])), (y1 = Math.max(y1, A[i * 3 + 1]));
    return [x1 - x0, y1 - y0];
  };
  for (let i = 0; i < S.n; i++) if (tooth[i] === 8) for (let k = 0; k < 3; k++) assert.equal(out[i * 3 + k], H0[S.anchor[i] * 3 + k]);
  for (const t of [7, 9, 23, 24]) {
    const [w0, h0] = ext(plain, t), [w1, h1] = ext(out, t);
    assert.ok(w1 < w0 * 0.9, `tooth ${t} narrower: ${(w0 * 1000).toFixed(2)} → ${(w1 * 1000).toFixed(2)} mm`);
    assert.ok(Math.abs(h1 - h0) < 1e-9, `tooth ${t} as tall`);
  }
});

test('MakeHuman\'s teeth on a figure: the colour a vertex, painted (the material the library\'s, vertex colours)', () => {
  const E = new MhEyesTeethOnFigure({ mat: null }, { teeth: ET.teeth }, { teeth: true });
  const o = E.sets[0];
  assert.equal(o.key, 'teeth');
  assert.equal(o.mesh.material.vertexColors, true);
  E.paint(normalizeFace({ teethShade: 1 }));
  const c = o.mesh.geometry.getAttribute('color').array, want = teethShadeRgb(1).map((x) => Math.pow(x, 2.2));
  want.forEach((w, k) => assert.ok(Math.abs(c[k] - w) < 1e-6));
  E.dispose();
  // (no looks asking for them: none made, his own head's parts drawn)
  const fig = { faceNow: { jaw: 0.2 }, ictHead: null };
  assert.equal(wearMhEyesTeeth(fig), null);
  assert.equal(fig.mhET, undefined);
});

test('his own copy without the head\'s own eyes or teeth (IctHead.setHide), kept through a rebuild; the shared rest head keeps them', () => {
  const I = new IctHead(D, { BI, bodyPos: new Float32Array(30) });
  const n0 = I.geometry.index.count, shared = I.rest.geometry.index;
  I.setHide(['teeth', 'eyes']);
    assert.ok(I.geometry.index.count < n0, 'fewer triangles');
  const idx = I.geometry.index.array, out = new Set();
  for (const n of ['eyeL', 'eyeR', 'teeth']) for (let i = part(n).s; i < part(n).s + part(n).c; i++) out.add(i);
  for (let t = 0; t < idx.length; t++) assert.ok(!out.has(idx[t]), 'no eye or tooth vertex drawn');
  assert.equal(I.rest.geometry.index, shared, 'the shared rest head untouched');
  I.setFace({ noseWidth: 0.6 });
  assert.equal(I.geometry.index.array, idx, 'rebuilt: still hidden (the index shared by the figures hiding them)');
  I.setHide([]);
  assert.equal(I.geometry.index, I.rest.geometry.index);
  I.dispose();
});

test('MakeHuman\'s iris his: the face\'s colour or his seed\'s, the texture\'s brightness kept', () => {
  assert.ok(GARMENT_FRAG_FN.includes(IRIS_GLSL), 'the head\'s own eyes and MakeHuman\'s one colour');
  const sh = { uniforms: {}, fragmentShader: '#include <common>\nvoid main(){\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>\n}' /* (WP-EYES2: the key light's emission at emissivemap) */ };
  mhEyeShader(sh);
  const GU = { uFX: { value: new Float32Array(56) }, uFace2: { value: { w: 0.7 } } };
  mhIrisShader(sh, GU);
  assert.equal(sh.uniforms.uFX, GU.uFX);
  assert.equal(sh.uniforms.uFace2, GU.uFace2);
  assert.ok(sh.fragmentShader.includes('vec3 irisC()') && sh.fragmentShader.includes(SKIN_RULES.mhEye.irisLum.toFixed(4)));
  assert.ok(sh.fragmentShader.indexOf('irisC()*il') > sh.fragmentShader.indexOf('diffuseColor*=sampledDiffuseColor;'), 'over the texture\'s colour');
});
