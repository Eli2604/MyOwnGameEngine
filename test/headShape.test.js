import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BI } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, ictHeadShape, ictShapeSpec, ictRest, ictRelease, ictFaceKey } from '../src/operator/ictHead.js';
import { HEAD_SHAPE, SHAPE_FIELDS, shapeValues, shapeKey, segPoint, teethShadeRgb, teethShadeOf, teethShadeGlsl, HS_KEYS, HS_N, SCULPTED_ANCHORS, headShapeUniforms, sculptedShape, sculptedShapeGlsl } from '../src/sim/headShape.js';
import { FACE_FIELDS, FACE_GROUPS, FACE_PRESETS, normalizeFace, applyFacePreset, faceUniforms, faceKey, isBaseFace } from '../src/sim/faceSculpt.js';
import { personOf } from '../src/sim/personLooks.js';
import { HUMAN_TEETH, teethUniforms } from '../src/operator/faceTeeth.js';
import { shadeOf } from '../src/people/body/teethSet.js';
import { GARMENT_FRAG, GARMENT_VERT_DECL, GARMENT_VERT_NORMAL, HEAD_SHAPE_UNIFORM } from '../src/operator/garment.js';

// FEAT-349 (WP-FACESHAPE): heads that differ: the eyes' opening and the epicanthic fold, a brow ridge, a hooked nose, a
// pointed and a double chin, the ears' angle and height, sagging by age, the neck's muscles and Adam's apple, asymmetry
// (an amount by seed, the sides' own), the teeth's colour (natural off-white the default), the witch and the ogre.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H0 = ictShape(D, ictCoeffs(D, null));

/** Each vertex's move (m) from the plain head for a face. */
function moves(face, ctx = {}) {
  const H = ictHeadShape(D, H0.slice(), face, ctx);
  return { H, d: (i) => [H[i * 3] - H0[i * 3], H[i * 3 + 1] - H0[i * 3 + 1], H[i * 3 + 2] - H0[i * 3 + 2]] };
}

test('every shape slider: its range in the rules, a slider of the Face tab in a group it shows in, kept with the face; not in the uniforms', () => {
  const groups = new Set(FACE_GROUPS.map(([g]) => g));
  for (const [k, F] of Object.entries(HEAD_SHAPE.fields)) {
    assert.ok(F.min < F.max && F.min >= -1 && F.max <= 1, `${k} range`);
    assert.deepEqual(FACE_FIELDS[k], SHAPE_FIELDS[k], `${k} a face slider`);
    assert.ok(groups.has(F.group), `${k}: group ${F.group} shown`);
    assert.equal(normalizeFace({ [k]: F.max })[k], F.max, `${k} kept`);
  }
  assert.ok(groups.has('neck') && groups.has('asym'));
  // (the uniforms as they were: the base face's head stays every figure's shared shader; the key tells them apart)
  assert.ok(isBaseFace(faceUniforms({ doubleChin: 1, asymEye: 0.5 })));
  assert.notEqual(faceKey({ doubleChin: 1 }), faceKey(null));
  assert.equal(faceKey(null), '');
});

test('the values built: his own, his age\'s sagging past its start, the asymmetry drawn from his seed (his own sides win)', () => {
  assert.deepEqual(shapeValues(null), {});
  assert.deepEqual(shapeValues({ doubleChin: 0.4 }), { doubleChin: 0.4 });
  const A = HEAD_SHAPE.age;
  assert.equal(shapeValues(null, { age: A.from - 0.05 }).sag, undefined, 'young: none');
  assert.ok(Math.abs(shapeValues(null, { age: 1 }).sag - A.k) < 1e-9, 'old: the rules\' k');
  assert.ok(shapeValues(null, { age: 0.8 }).sag < shapeValues(null, { age: 0.95 }).sag);
  const a = shapeValues({ asym: 0.4 }, { seed: 'Ann' }), b = shapeValues({ asym: 0.4 }, { seed: 'Bob' });
  assert.deepEqual(a, shapeValues({ asym: 0.4 }, { seed: 'Ann' }), 'the same seed, the same face');
  assert.notDeepEqual(a, b, 'another seed, another');
  assert.equal(a.asym, undefined, 'the amount itself moves nothing');
  for (const k of HEAD_SHAPE.asym.sides) assert.ok(Math.abs(a[k]) <= 0.4, `${k} within the amount`);
  assert.equal(shapeValues({ asym: 0.4, asymEye: 0.9 }, { seed: 'Ann' }).asymEye, 0.9, 'his own side');
  assert.equal(shapeValues({ asym: 0.4, asymSeed: 'x' }, { seed: 'Ann' }).asymNose, shapeValues({ asym: 0.4, asymSeed: 'x' }, { seed: 'Bob' }).asymNose, 'the face\'s own seed');
  assert.equal(shapeKey(null, { age: 0.2 }), '');
  assert.notEqual(shapeKey(null, { age: 0.9 }), '');
  assert.deepEqual(segPoint(0, 1, 0, [0, 0, 0], [0, 0, 0]), [0, 0, 0], 'a point segment');
  assert.deepEqual(segPoint(5, 1, 0, [0, 0, 0], [2, 0, 0]), [2, 0, 0]);
});

test('each slider moves the ICT head where it should, a few millimetres; the mirrored ones alike on both sides, the sides\' own opposite', () => {
  const S = ictShapeSpec(D);
  const eyes = S.eyes.map(([s, c]) => s);
  for (const [k, F] of Object.entries(HEAD_SHAPE.fields)) {
    if (k === 'asym') continue;
    const { d } = moves({ [k]: F.max });
    let mx = 0, L = [0, 0, 0], R = [0, 0, 0];
    for (const [s, c] of S.ranges)
      for (let i = s; i < s + c; i++) {
        const m = d(i), n = Math.hypot(...m);
        mx = Math.max(mx, n);
        const side = H0[i * 3] > 0.002 ? L : H0[i * 3] < -0.002 ? R : null;
        if (side) (side[0] += m[0]), (side[1] += m[1]), (side[2] += m[2]);
      }
    assert.ok(mx > 0.001 && mx < 0.008, `${k}: at most ${(mx * 1000).toFixed(2)} mm`);
    const P = F.pulls[0];
    if (P.mirror && !P.anti) {
      assert.ok(Math.abs(L[1] - R[1]) <= 0.2 * Math.max(Math.abs(L[1]), Math.abs(R[1])) + 1e-4, `${k}: the sides alike up and down (${L[1].toFixed(4)} ${R[1].toFixed(4)})`);
      assert.ok(Math.abs(L[0] + R[0]) <= 0.2 * Math.max(Math.abs(L[0]), Math.abs(R[0])) + 1e-4, `${k}: mirrored across (${L[0].toFixed(4)} ${R[0].toFixed(4)})`);
    }
    if (P.anti && P.move?.[1]) assert.ok(L[1] * R[1] < 0, `${k}: one side up, the other down`);
    // (the eyeballs moved only rigidly, and only by the pulls that take them)
    const e = d(eyes[1]);
    if (!P.eyes) assert.ok(Math.hypot(...e) < 1e-9, `${k}: the eyeball stays`);
  }
  // where: the double chin under the jaw, the Adam's apple on the neck's front, the hook on the nose, the fold by the inner corner
  const at = (face, i) => Math.hypot(...moves(face).d(i));
  const near = (p) => {
    let b = 0, bd = Infinity;
    for (let i = 0; i < S.ranges[0][1]; i++) {
      const q = Math.hypot(H0[i * 3] - p[0], H0[i * 3 + 1] - p[1], H0[i * 3 + 2] - p[2]);
      if (q < bd) (bd = q), (b = i);
    }
    return b;
  };
  const under = near([0, -0.115, 0.05]), apple = near([0, -0.136, 0.036]), top = near([0, 0.07, 0.1]);
  assert.ok(at({ doubleChin: 1 }, under) > 0.003 && at({ doubleChin: 1 }, top) === 0);
  assert.ok(at({ adamsApple: 1 }, apple) > 0.003 && moves({ adamsApple: 1 }).d(apple)[2] > 0, 'the Adam\'s apple stands out forward');
  assert.ok(moves({ noseHook: 1 }).d(D.landmarks.noseTip)[1] < -0.002, 'the tip down');
  assert.ok(moves({ chinPoint: 1 }).d(D.landmarks.chin)[2] > 0.002, 'the chin out');
});

test('the lids never come nearer an eyeball than they were (no ball poking through), however the eyes are shaped', () => {
  const S = ictShapeSpec(D), keep = HEAD_SHAPE.eyeKeep;
  const centre = (H, [s, c]) => {
    const a = [9, 9, 9], b = [-9, -9, -9];
    for (let i = s; i < s + c; i++) for (let k = 0; k < 3; k++) (a[k] = Math.min(a[k], H[i * 3 + k])), (b[k] = Math.max(b[k], H[i * 3 + k]));
    return a.map((v, k) => (v + b[k]) / 2);
  };
  for (const face of [{ eyeOpening: 1 }, { eyeOpening: -1 }, { eyeWidth: 1 }, { eyeWidth: -1 }, { epicanthic: 1 }, { asymEye: 1, eyeOpening: 1 }, applyFacePreset(null, 'eastAsian')]) {
    const H = ictHeadShape(D, H0.slice(), face, {});
    for (const ey of S.eyes) {
      const E0 = centre(H0, ey), E1 = centre(H, ey);
      let worst = 0;
      for (const [s, c] of S.ranges)
        for (let i = s; i < s + c; i++) {
          const r0 = Math.hypot(H0[i * 3] - E0[0], H0[i * 3 + 1] - E0[1], H0[i * 3 + 2] - E0[2]);
          if (r0 >= keep) continue;
          const r1 = Math.hypot(H[i * 3] - E1[0], H[i * 3 + 1] - E1[1], H[i * 3 + 2] - E1[2]);
          worst = Math.max(worst, r0 - r1);
        }
      assert.ok(worst < 2e-5, `${JSON.stringify(face).slice(0, 40)}: a lid ${(worst * 1000).toFixed(3)} mm nearer`);
    }
  }
});

test('the shared rest head: one per shape (its key by the values, his age and seed); his own copy rebuilt when they change', () => {
  const body = new Float32Array(30);
  const a = ictRest(D, { BI, bodyPos: body }), b = ictRest(D, { BI, bodyPos: body, face: { doubleChin: 1 } });
  assert.notEqual(a, b, 'another shape, another head');
  const c = ictRest(D, { BI, bodyPos: body, ctx: { age: 0.95 } });
  assert.notEqual(c, a, 'an old man sags');
  assert.ok(Math.hypot(...[0, 1, 2].map((k) => b.H[D.landmarks.chin * 3 + k] - a.H[D.landmarks.chin * 3 + k])) >= 0, 'built');
  for (const R of [a, b, c]) ictRelease(R);
  assert.notEqual(ictFaceKey(null, { age: 0.95 }), ictFaceKey(null, { age: 0.2 }));
  assert.equal(ictFaceKey(null, { age: 0.1 }), ictFaceKey(null, { age: 0.3 }), 'young: the same head');
});

test('the witch, the ogre and the East Asian eyes: presets of their own, moving the head', () => {
  const W = applyFacePreset(null, 'witch'), O = applyFacePreset(null, 'ogre'), E = applyFacePreset({ jaw: 0.3 }, 'eastAsian');
  assert.ok(W.noseHook > 0.5 && W.chinPoint > 0.5 && W.lines > 0.5 && W.asym > 0, 'hooked nose, pointed chin, deep lines, crooked');
  assert.ok(O.browRidge > 0.5 && O.jaw > 0.5 && O.ears > 0.5 && O.noseWidth > 0.5, 'heavy brow, wide jaw, big ears and nose');
  assert.equal(E.jaw, 0.3, 'a part: laid over his face');
  assert.ok(E.epicanthic > 0.5 && FACE_PRESETS.eastAsian.part);
  for (const f of [W, O]) {
    const { d } = moves(f, { seed: 'Morwen' });
    let mx = 0;
    for (let i = 0; i < 9409; i++) mx = Math.max(mx, Math.hypot(...d(i)));
    assert.ok(mx > 0.004, `moved ${(mx * 1000).toFixed(1)} mm`);
  }
});

test('the teeth: a natural off-white by default (not the old pure white), bleached to stained by the slider, the strip and the close-up alike', () => {
  const T = HEAD_SHAPE.teeth;
  assert.deepEqual(teethShadeRgb(0).map((c) => +c.toFixed(4)), T.natural);
  assert.deepEqual(teethShadeRgb(-1).map((c) => +c.toFixed(4)), T.bleach);
  assert.deepEqual(teethShadeRgb(1).map((c) => +c.toFixed(4)), T.stained);
  assert.ok(T.natural.every((c, i) => c < T.bleach[i]), 'darker and warmer than the old white');
  for (const s of [-0.7, -0.2, 0, 0.3, 0.9]) assert.ok(Math.abs(teethShadeOf(teethShadeRgb(s)) - s) < 1e-6, `${s} back`);
  assert.equal(shadeOf('#e6e0cc'), -1, 'the old white: bleached');
  assert.equal(HUMAN_TEETH.shade, '#dbd1b8');
  assert.equal(shadeOf(HUMAN_TEETH.shade), 0, 'a human\'s set: the default');
  assert.ok(FACE_FIELDS.teethShade.min === -1 && FACE_FIELDS.teethShade.max === 1);
  // (the close-up's colour, by the slider)
  const rgb = (s) => teethUniforms(null, { shade: s }).TE[1 + 4 * 10];
  assert.ok(rgb(0.8) !== rgb(-0.8));
  assert.ok(GARMENT_FRAG.includes(teethShadeGlsl('uFX[6].y')), 'the strip mixes the same colours');
});

test('agents by seed: the shape sliders drawn, a man\'s Adam\'s apple more than a woman\'s, the teeth yellowing with age', () => {
  const P = Array.from({ length: 48 }, (_, i) => personOf(i * 7 + 1));
  const men = P.filter((p) => p.sex === 'man'), women = P.filter((p) => p.sex === 'woman');
  const mean = (A, f) => A.reduce((a, p) => a + f(p), 0) / A.length;
  assert.ok(mean(men, (p) => p.looks.face.adamsApple ?? 0) > 0.4 && mean(women, (p) => p.looks.face.adamsApple ?? 0) < 0.1);
  for (const k of ['eyeWidth', 'eyeOpening', 'epicanthic', 'noseHook', 'doubleChin', 'earAngle']) assert.ok(P.some((p) => p.looks.face[k]), `${k} on some`);
  for (const p of P) for (const k of Object.keys(SHAPE_FIELDS)) if (k in p.looks.face) assert.equal(normalizeFace({ [k]: p.looks.face[k] })[k], p.looks.face[k], `${k} within range`);
  const old = P.filter((p) => p.looks.age > 0.6), young = P.filter((p) => p.looks.age < 0.4);
  assert.ok(mean(old, (p) => p.looks.face.teethShade) > mean(young, (p) => p.looks.face.teethShade) + 0.1, 'older: yellower');
  assert.deepEqual(personOf(5), personOf(5));
});

// WP-PERSONBODY (round 199): "the sculpted head (the fallback, the far meshes) does not take the region moves": it does, in its
// vertex shader, from the same rules (sim/headShape.js sculptedShapeGlsl; its uniform uHS, rig.js applyFace).
test('the sculpted head takes the region moves: its landmarks where the ICT head has them, each slider a few millimetres, written into its shader', () => {
  // (its frame the ICT head's: the eyes' middles within a millimetre of the ICT head's)
  const Si = ictShapeSpec(D);
  Si.eyes.forEach(([s0, c], j) => {
    const a = [1, 1, 1], b = [-1, -1, -1];
    for (let i = s0; i < s0 + c; i++) for (let k = 0; k < 3; k++) (a[k] = Math.min(a[k], H0[i * 3 + k])), (b[k] = Math.max(b[k], H0[i * 3 + k]));
    const m = a.map((v, k) => (v + b[k]) / 2);
    assert.ok(Math.hypot(...m.map((v, k) => v - SCULPTED_ANCHORS.eye[j][k])) < 0.002, "the eyes' middles");
  });
  // the uniform: every region slider in its slot, his age's sag and his seed's asymmetry with it; none: all 0
  assert.equal(HS_N, Math.ceil(HS_KEYS.length / 4));
  assert.ok(headShapeUniforms(null).every((x) => x === 0));
  const U = headShapeUniforms({ doubleChin: 0.6, asym: 0.5 }, { age: 0.9, seed: 7 });
  assert.ok(Math.abs(U[HS_KEYS.indexOf('doubleChin')] - 0.6) < 1e-6);
  assert.ok(U[HS_KEYS.indexOf('sag')] > 0 && U[HS_KEYS.indexOf('asymEye')] !== 0, 'his age and seed');
  // each slider moves the sculpted head a few millimetres, where the ICT head moves (its middle of the move within 2 cm)
  const grid = [];
  for (let x = -0.1; x <= 0.1; x += 0.004) for (let y = -0.2; y <= 0.12; y += 0.004) for (let z = -0.06; z <= 0.13; z += 0.004) grid.push([x, y, z]);
  for (const k of HS_KEYS) {
    const F = HEAD_SHAPE.fields[k];
    let mx = 0;
    for (const r of grid) mx = Math.max(mx, Math.hypot(...sculptedShape(r, { [k]: F.max })));
    assert.ok(mx > 0.001 && mx < 0.01, `${k}: at most ${(mx * 1000).toFixed(2)} mm (anywhere in the head's box)`);
  }
  // an eyeball moved whole by asymEye (as its middle is), not stretched; the moves faded out at the neck's foot (joined to the body)
  const e = SCULPTED_ANCHORS.eye[1], a = sculptedShape([e[0] + 0.01, e[1], e[2] + 0.01], { asymEye: 1 }, [0, 0, 0], true), b = sculptedShape([e[0] - 0.01, e[1] + 0.005, e[2]], { asymEye: 1 }, [0, 0, 0], true);
  assert.ok(Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[1]) > 0.002, 'the ball whole');
  assert.deepEqual(sculptedShape([0.05, -0.2, 0.03], { neckMuscles: 1, adamsApple: 1 }), [0, 0, 0]);
  // in the figure's shader (the ICT head left out: built with them at rest): one uniform, the rules' numbers
  assert.equal(HEAD_SHAPE_UNIFORM, 'uHS');
  assert.ok(GARMENT_VERT_DECL.includes(`uniform vec4 uHS[${HS_N}];`));
  const G = sculptedShapeGlsl('uHS', [23, 16]);
  assert.ok(GARMENT_VERT_NORMAL.includes(G) && G.startsWith('if(!fIct&&'));
  // (balanced, and no sign glued to a minus: GLSL reads -- as a decrement)
  const n = (c) => G.split(c).length - 1;
  assert.ok(n('(') === n(')') && n('{') === n('}') && !/--|\+-|\*\*/.test(G));
});
