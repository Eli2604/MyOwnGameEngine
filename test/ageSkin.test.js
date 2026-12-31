import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { ageOf } from '../src/sim/ageYears.js';
import { AGE_LOOK, ageAmounts, skinAgeOf, ageFace, ageBody, bodyAtAge, browThinOf, storedAgeOf } from '../src/sim/ageLook.js';
import {
  SKIN_LOOK, SKIN_LOOK_N, SKIN_LOOK_ROWS, faceRegionsAt, jointAt, oilAt,
  SKIN_LOOK_DECL, SKIN_LOOK_COMMON, SKIN_LOOK_BODY, SKIN_LOOK_FACE, SKIN_LOOK_FLUSH_AGE,
} from '../src/render/skinLook.js';
import { groomBase } from '../src/sim/groom.js';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';

// FEAT-455, WP-AGESKIN: the user's check of human.html (2026-12-30): 'age does change the haircolour and hands a bit but not the
// other parts. The skin still remains having a very plastic look.' His age now reaches every part (sim/ageLook.js,
// src/files/rules/ageLook.json) and the skin is set by region and age (render/skinLook.js, src/files/rules/skinLook.json).

// (the figure in node, sync, at its coarsest: the 'low' meshes; a canvas that does nothing)
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { handState } = await import('../src/operator/handSculpt.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

const YEARS = [20, 45, 75];
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
/** Every material of his that carries the figure's uniforms (the body's program: body, neck, hands and feet; its far stand-in). */
const uMats = (f) => {
  const s = new Set();
  f.group.traverse((o) => [o.material].flat().forEach((m) => m?.userData?.U?.uSkL && s.add(m)));
  return [...s];
};
function aged(years) {
  const f = new OperatorFigure(A);
  f.setLooks({ ...f.looks, age: ageOf(years) });
  return f;
}

test('the rules: the age curves rise with his years and are 0 for a young adult', () => {
  for (const k of ['skin', 'face', 'shape', 'posture']) assert.ok(Array.isArray(AGE_LOOK.curves?.[k] ?? AGE_LOOK[k]), k);
  const [a, b, c] = YEARS.map((y) => ageAmounts(ageOf(y)));
  for (const k of ['skin', 'face', 'shape']) {
    assert.equal(a[k], 0, `${k} at 20`);
    assert.ok(c[k] > b[k] && c[k] > 0.5, `${k}: 75 > 45, ${c[k]} ${b[k]}`);
  }
  assert.ok(c.posture > 0 && b.posture === 0, 'the stoop from his late fifties');
  // (his body's skin age first, his looks' else: one age for every part)
  assert.equal(storedAgeOf({ age: 0.2 }, { layers: { skin: { age: 0.8 } } }), 0.8);
  assert.equal(storedAgeOf({ age: 0.2 }, null), 0.2);
});

test('the skin age reaches every part of his body: the one material the body, neck, hands and feet are drawn with, at every rung', () => {
  const zs = YEARS.map((y) => {
    const f = aged(y);
    const M = uMats(f);
    assert.ok(M.length >= 1, 'his materials');
    const z = M[0].userData.U.uSkL.value[2];
    for (const m of M) assert.equal(m.userData.U.uSkL.value[2], z, 'every material his');
    assert.ok(Math.abs(z - skinAgeOf(f.looks, f.body)) < 1e-6, 'his looks\' age through ageLook.json\'s skin curve');
    // (the rung changes the hands' relief, never the skin's age: uSkL is the whole figure's at every rung)
    for (const rung of [0, 1, 2, 3]) {
      handState(f, rung);
      assert.equal(M[0].userData.U.uSkL.value[2], z, `rung ${rung}`);
    }
    return z;
  });
  assert.equal(zs[0], 0);
  assert.ok(zs[2] > zs[1] && zs[1] > 0, `75 > 45 > 20: ${zs}`);
});

test('the hands: the relief through the skin older at 75 than at 20 (close and near rungs), none far', () => {
  const at = (y, rung) => {
    // (a body of his own, as human.html's lab.age sets: the relief needs his body's fat or a hands design, handState)
    const f = aged(y);
    f.setBody(ageBody(null, ageOf(y)));
    f.handSt = null;
    handState(f, rung);
    return [...f.mat.userData.U.uHd.value];
  };
  for (const rung of [0, 1]) assert.notDeepEqual(at(20, rung), at(75, rung), `rung ${rung}`);
  assert.deepEqual(at(75, 3), [0, 0, 0, 0], 'the crowd rung: none');
});

test('the face: an old face\'s lips thinner, brows and lashes thinner and shorter, the neck\'s cords out; a young one\'s as given', () => {
  const base = { upperLip: 0, lowerLip: 0, browThick: 0, lashLen: 0, lashDens: 0, neckMuscles: 0, hood: 0 };
  assert.equal(ageFace(base, ageOf(25)), base, 'unchanged before the curve starts');
  const o = ageFace(base, ageOf(75));
  assert.ok(o.upperLip < 0 && o.lowerLip < 0, 'thinner lips');
  assert.ok(o.browThick < 0 && o.lashLen < 0 && o.lashDens < 0, 'thinner brows and lashes');
  assert.ok(o.neckMuscles > 0 && o.hood > 0, 'the neck\'s cords, the hooded lids');
  for (const v of Object.values(o)) if (typeof v === 'number') assert.ok(v >= -1 && v <= 1, 'in the sliders\' range');
  // (the rig's face is the aged one: OperatorFigure.applyFace)
  const f20 = aged(20), f75 = aged(75);
  assert.notDeepEqual(f20.ageFaceMemo?.f, f75.ageFaceMemo?.f, 'the face built from his age');
  // (the brows' hair thinner: sim/groom.js)
  assert.ok(browThinOf(ageOf(75)) < browThinOf(ageOf(20)));
  assert.ok(groomBase('human', { age: ageOf(75) }).brows.dens < groomBase('human', { age: ageOf(20) }).brows.dens);
});

test('the body: an old man\'s belly fuller, muscle less, a stoop (human.html lab.age: ageBody); his skin\'s age in the body', () => {
  const y = ageBody(null, ageOf(20)), o = ageBody(null, ageOf(75));
  assert.ok(o.layers.fat.belly > y.layers.fat.belly, 'the belly');
  assert.ok(o.layers.fat.buttocks < y.layers.fat.buttocks, 'the buttocks flatter');
  const mv = (B) => Object.values(B.layers.muscle).reduce((s, m) => s + m.v, 0);
  assert.ok(mv(o) < mv(y), 'less muscle');
  assert.ok((o.posture?.stoop ?? 0) > (y.posture?.stoop ?? 0), 'a stoop');
  assert.ok(Math.abs(o.layers.skin.age - ageOf(75)) < 1e-3, 'the skin\'s age the body\'s');
});

// FEAT-468 (WP-PEOPLEREAL, the user's 812): an older age set anywhere (the Rig's setLooks, an agent's looks, a crowd) reshapes
// the body as human.html's age slider does: one code path (sim/ageLook.js bodyAtAge, through OperatorFigure.bodyAt), cached, the
// shape by the rules' five-year steps so a crowd shares its bakes
test('bodyAtAge: his looks\' age shapes his body, one object for one age, his own skin age kept, five-year steps', () => {
  const B = bodyAtAge(null, { age: ageOf(75) });
  assert.ok(B && B.layers.fat.belly > ageBody(null, ageOf(20)).layers.fat.belly, 'the belly fuller');
  assert.ok((B.posture?.stoop ?? 0) > 0, 'a stoop');
  assert.ok(Math.abs(B.layers.skin.age - ageOf(75)) < 1e-3, 'the skin\'s age exact');
  assert.equal(bodyAtAge(null, { age: ageOf(75) }), B, 'cached: the same object');
  assert.equal(bodyAtAge(null, { age: ageOf(20) }), null, 'young: as given');
  assert.equal(bodyAtAge(null, {}), null, 'no age: as given');
  const own = ageBody(null, ageOf(60));
  assert.equal(bodyAtAge(own, { age: ageOf(80) }), own, 'his own skin age: aged already, kept');
  // (the shape by the rules' steps: 74 and 76 the same shape, their skin ages their own)
  const step = AGE_LOOK.body?.stepYears;
  assert.ok(step > 0, 'the step in the rules');
  const a = bodyAtAge(null, { age: ageOf(74) }), b = bodyAtAge(null, { age: ageOf(76) });
  assert.deepEqual(a.layers.fat, b.layers.fat, 'one shape within a step');
  assert.notEqual(a.layers.skin.age, b.layers.skin.age);
});

test('the Rig: setLooks with an older age reshapes his body from the body he was given; younger again, it goes back', () => {
  const f = new OperatorFigure(A);
  f.setLooks({ ...f.looks, age: ageOf(20) });
  f.setBody(null);
  assert.equal(f.body ?? null, null, 'no body of his own');
  f.setLooks({ ...f.looks, age: ageOf(75) });
  assert.ok(f.body?.layers?.fat?.belly > 0, 'an aged body drawn');
  assert.equal(f.bodyGiven, null, 'the body he was given kept');
  const once = f.body;
  f.setLooks({ ...f.looks, age: ageOf(75) });
  assert.equal(f.body, once, 'the same age: the same body (no rebake)');
  f.setLooks({ ...f.looks, age: ageOf(20) });
  assert.equal(f.body ?? null, null, 'young again: as given');
  // (a body of his own with its skin age: not aged twice)
  const own = ageBody(null, ageOf(60));
  f.setBody(own);
  f.setLooks({ ...f.looks, age: ageOf(80) });
  assert.equal(f.body.layers.skin.age, own.layers.skin.age);
  // (human.html: the slider holds the shape while dragged, through the same path on release; no ageBody of its own)
  const html = read('human.html');
  assert.ok(!/import \{[^}]*\bageBody\b/.test(html), 'human.html: no ageBody of its own');
  assert.match(html, /ageHold = true/);
});

test('the region maps: the T-zone oily, the cheeks dry and red, under the eyes darker; the joints; the oil less with age', () => {
  assert.equal(SKIN_LOOK_N, 8);
  assert.equal(SKIN_LOOK_ROWS.length, SKIN_LOOK_N * 12);
  const forehead = faceRegionsAt([0, 0.062, 0.09]), cheek = faceRegionsAt([0.047, -0.028, 0.06]), under = faceRegionsAt([0.031, 0.003, 0.07]);
  assert.ok(forehead.oil > 0.9 && forehead.dry < 0.1, 'the forehead oily');
  assert.ok(cheek.dry > 0.9 && cheek.red > 0.9 && cheek.oil < 0.2, 'the cheeks dry and red');
  assert.ok(under.dark > 0.9, 'under the eyes darker');
  assert.deepEqual(faceRegionsAt([0.047, -0.028, -0.2]), { oil: 0, dry: 0, red: 0, dark: 0 }, 'none behind the regions\' depth');
  // (they vary: no one value over the face)
  const vals = new Set([forehead, cheek, under].map((w) => JSON.stringify(w)));
  assert.equal(vals.size, 3);
  assert.ok(jointAt(1, SKIN_LOOK.joints.t) > 0.99 && jointAt(1, SKIN_LOOK.joints.t + 0.3) < 0.01 && jointAt(3.25, SKIN_LOOK.joints.t) === 0);
  assert.ok(oilAt(forehead, 0) > oilAt(forehead, 1) && oilAt(forehead, 1) > oilAt(cheek, 0), 'the T-zone shines, an old face less');
  assert.ok(oilAt(cheek, 0) < 0.8, 'the skin\'s own specular under three\'s dielectric');
});

test('the GLSL: the look written from the rules into the operator\'s program; the same text from load to load (WP-SHADERCACHE)', async () => {
  const { GARMENT_FRAG_FN } = await import('../src/operator/garment.js');
  const { SKIN_FRAG_DECL, SKIN_UNIFORMS } = await import('../src/operator/skinShader.js');
  for (const s of [SKIN_LOOK_COMMON, SKIN_LOOK_BODY, SKIN_LOOK_FACE]) assert.ok(GARMENT_FRAG_FN.includes(s), s.slice(0, 40));
  // (WP-SKINTONE: his age's redness the blood's map's, by his skin's age at the vertex: skin.json pigment.map age, skinA6.js A6_VERT)
  assert.ok(!GARMENT_FRAG_FN.includes(SKIN_LOOK_FLUSH_AGE), 'no flush tint of its own in the fragment');
  assert.ok(SKIN_FRAG_DECL.includes(SKIN_LOOK_DECL));
  assert.ok(SKIN_UNIFORMS.includes('uSkG'));
  for (const s of [SKIN_LOOK_COMMON, SKIN_LOOK_BODY, SKIN_LOOK_FACE]) assert.ok(!/NaN|undefined|e-\d/.test(s), s.slice(0, 40));
  // (a second load of the module: the same text)
  const again = await import('../src/render/skinLook.js?again');
  assert.equal(again.SKIN_LOOK_FACE, SKIN_LOOK_FACE);
  assert.equal(again.SKIN_LOOK_COMMON, SKIN_LOOK_COMMON);
  // (the oil on the direct and the environment's specular)
  assert.match(read('src/operator/skinA6.js'), /specularBRDF\*=sOil;/);
  assert.equal(read('src/operator/shader.js').split('*sSpO*sOil;').length - 1, 2);
});

test('the figure\'s fragment stays under its limit with the skin\'s look in it (bodyFix\'s 89000, WP-SKINMAPS)', async () => {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const { gl, sources } = glStandIn();
  const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  R.shadowMap.enabled = true;
  const geo = new THREE.BoxGeometry(), n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const bone = new THREE.Bone(), mesh = new THREE.SkinnedMesh(geo, makeOperatorMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  const S = new THREE.Scene(), L = new THREE.DirectionalLight();
  L.castShadow = true;
  S.add(mesh, L, new THREE.HemisphereLight());
  R.compile(S, new THREE.PerspectiveCamera());
  const f = preprocess(sources[1].src).replace(/\/\/[^\n]*/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n');
  assert.ok(f.includes('uSkG'), 'the regions\' uniform in the program');
  assert.ok(f.length < 91500, `the fragment ${f.length}`); // WP-OPCOMPILE4 (FEAT-337): the batched noises (operator/shader.js vn4, fbm4: one copy of the noise for up to four) 90 627 → 91 265 in text while ~1 800 fewer inlined: 91 000 → 91 500; bodyFix.test.js test 6's bound, raised by WP-EYES2 and WP-FACELIGHT (FEAT-494, 2026-12-31); WP-MAINMERGE: 90 874 with WP-OPCOMPILE and WP-OPCOMPILE2
});

test('the WebGPU port: the same regions and oil from the same rules; the base normals the surface\'s own', () => {
  const skin = read('src/render/tslSkin.js'), fig = read('src/render/tslFigure.js'), face = read('src/render/tslFace.js'), mats = read('src/render/tslMaterials.js');
  assert.match(skin, /export function skinLookBase/);
  assert.match(skin, /export function skinLookFace/);
  assert.match(fig, /skinLookBase\(/);
  assert.match(face, /skinLookFace\(/);
  // (WP-SKINTONE: the age's redness in his pigments' colour by the blood's map, render/tslSkin.js pigmentColor: SkL.z × each region's age)
  assert.ok(skin.includes('SkL.z.mul(R.age)'));
  assert.match(mats, /oil: oilP/);
  // (the look's own nodes read no normal: skinLookBase and skinLookFace use no normalView; the light's normal is three's, as before)
  const look = skin.slice(skin.indexOf('export function skinLookBase'));
  assert.ok(!/\bnormalView\b/.test(look.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')), 'no normalView in the look\'s port');
});

// ---- FEAT-455 stage 2, WP-AGESKIN2: old age that reads as old (the lead's shots at 75), 20 and 45 as they were ----

test('WP-AGESKIN2: the old curve and the old ramp are 0 at 45 and under, most of it by 75 (WP-AGESKIN5: full at 90)', async () => {
  const { oldOf } = await import('../src/render/skinLook.js');
  for (const y of [20, 45]) {
    assert.equal(ageAmounts(ageOf(y)).old, 0, `old curve at ${y}`);
    assert.equal(oldOf(ageAmounts(ageOf(y)).skin), 0, `old ramp at ${y}`);
  }
  assert.ok(ageAmounts(ageOf(75)).old > 0.7 && oldOf(ageAmounts(ageOf(75)).skin) > 0.7);
  assert.ok(oldOf(ageAmounts(ageOf(90)).skin) > 0.99 && oldOf(ageAmounts(ageOf(90)).skin) > oldOf(ageAmounts(ageOf(75)).skin) + 0.15, 'WP-AGESKIN5: 90 older than 75');
});

test('WP-AGESKIN2: the old face: more sag, a softer jaw, hooded lids, thinner lips with deeper lines; 45 exactly as before', () => {
  const f45 = ageFace(null, ageOf(45));
  for (const k of Object.keys(AGE_LOOK.old)) if (k !== '_') assert.ok(!(k in f45) || k in AGE_LOOK.face, `${k} not added at 45`);
  const o = ageFace(null, ageOf(75));
  assert.ok(o.sag > 0.3 && o.doubleChin > 0.2 && o.lipLines > 0.5 && o.lipChapped > 0, JSON.stringify(o));
  assert.ok(o.hood > ageFace(null, ageOf(60)).hood && o.eyeOpening < 0 && o.browHeight < 0);
});

test('WP-AGESKIN2: the old lines deeper and wider; the crow\'s feet reach under the eyes; none of it at kO 0', async () => {
  const { wrinkleLines, wrinkleWeights, wrinkleMasks } = await import('../src/operator/faceWrinkles.js');
  const zero = [0, 0, 0, 0];
  assert.deepEqual(wrinkleWeights(zero, zero, 0.5), wrinkleWeights(zero, zero, 0.5, {}, undefined, 0), 'kO 0: as before');
  const w0 = wrinkleWeights(zero, zero, 0.87), w1 = wrinkleWeights(zero, zero, 0.87, {}, undefined, 1);
  assert.ok(w1.fore > w0.fore && w1.crow > w0.crow && w1.naso > w0.naso);
  // (under the eye, over the eye bag: the crow's feet's mask by the old ramp; WP-AGESKIN3: rays from the eye's corner, so swept
  // over a patch under the eye (a single upright line meets one ray at most), and fine there: × fan.under)
  let m0 = 0, m1 = 0;
  for (let x = 0.03; x <= 0.04; x += 0.001) {
    for (let y = -0.008; y <= 0.008; y += 0.0005) {
      m0 = Math.max(m0, wrinkleMasks([x, y, 0.085], {}).crow);
      m1 = Math.max(m1, wrinkleMasks([x, y, 0.085], {}, undefined, 0, 1).crow);
    }
  }
  assert.ok(m0 < 0.01 && m1 > 0.25, `${m0} ${m1}`);
  assert.ok(wrinkleLines([0, 0.07, 0.1], zero, zero, 0.87, 1) >= wrinkleLines([0, 0.07, 0.1], zero, zero, 0.87, 0));
});

test('WP-AGESKIN2: the skin\'s old look in the GLSL from the rules (kO, spots, thin), the WebGPU port reading the same', async () => {
  const { thinAt, SMS } = await import('../src/render/skinLook.js');
  const OL = SKIN_LOOK.old;
  assert.ok(SKIN_LOOK_COMMON.includes(`kO=${SMS}(`) && SKIN_LOOK_COMMON.includes(`vA(p,${OL.spots.f}.)`));
  assert.ok(SKIN_LOOK_FACE.includes('skt+=Z.y*e') && SKIN_LOOK_BODY.includes('step(abs(vG.x-4.),.5)'));
  assert.ok(thinAt([0.058, 0.045, 0.05]) > 0.9 && thinAt([0, 0.062, 0.09]) < 0.05, 'the temples thin, the forehead not');
  assert.ok(Math.abs(SKIN_LOOK_ROWS[4 * 12 + 5] - 0.6) < 1e-6, 'the under-eye\'s thin in its second row');
  const { GARMENT_FRAG_FN } = await import('../src/operator/garment.js');
  assert.ok(GARMENT_FRAG_FN.includes(`#define ${SMS} smoothstep`) && GARMENT_FRAG_FN.indexOf(`#define ${SMS}`) < GARMENT_FRAG_FN.indexOf('void skinSurf'));
  const skin = read('src/render/tslSkin.js'), face = read('src/render/tslFace.js');
  assert.match(skin, /OL\.spots/);
  assert.match(skin, /OL\.thin\.hand/);
  assert.match(skin, /BU\.oil\.f/);
  assert.match(face, /WO\.crowX/);
});

// WP-AGESKIN3 (FEAT-455 stage 3; the lead's shot at 75, 0.5 m: the forehead's lines and the crow's feet even, parallel stripes,
// red and bluish-white; the hairline a salt-and-pepper speckle). The lines are creases now: their relief in the red's normal too
// (shM), a fold with a low ridge each side, the fold a little darker and less specular; bent and broken by noise at the close and
// near rungs; the crow's feet rays from the eye's corner. The hair cards' coverage sharpened to its pixel before alpha to coverage.
test('WP-AGESKIN3: a wrinkle is a crease: its relief in the red\'s normal, a fold with ridges, the colour only a little darker', async () => {
  const { crease, wrinkleShade, WRINKLE_RED, WRINKLES, WRINKLE_GLSL, WRINKLE_FN } = await import('../src/operator/faceWrinkles.js');
  const { RELIEF_RED } = await import('../src/render/skinRelief.js');
  const C = WRINKLES.crease;
  // (the red sees redFollow of the relief: shM × skinRelief.json redFollow; 0 was the red and bluish-white stripes)
  assert.ok(C.redFollow >= 0.5 && C.redFollow <= 1, 'most of a crease in the red\'s normal');
  assert.ok(Math.abs(WRINKLE_RED * RELIEF_RED - C.redFollow) < 1e-9);
  const s = wrinkleShade(1, 0.8, 1);
  assert.ok(s.h < 0 && Math.abs(s.hRed / s.h - WRINKLE_RED) < 1e-9, 'the fold sunk, the red\'s share of it');
  assert.ok(s.col > 0.85 && s.col < 1, `the fold's colour only a little darker: ${s.col}`);
  assert.ok(s.oil < 1, 'less specular in the fold (its occlusion)');
  assert.deepEqual([wrinkleShade(-0.1, 0.8, 1).col, wrinkleShade(-0.1, 0.8, 1).oil], [1, 1], 'a ridge not darkened');
  // (the cross-section: 1 on the line, a low ridge beside it, nothing half a spacing off)
  assert.ok(Math.abs(crease(0, 10, 0) - 1) < 1e-9);
  const ridge = Math.min(...Array.from({ length: 30 }, (_, k) => crease(0.1 + k * 0.01, 10, 0)));
  assert.ok(ridge < -0.03 && ridge > -0.3, `a ridge each side: ${ridge}`);
  assert.ok(Math.abs(crease(0.5, 10, 0)) < 1e-6);
  // (the shader the same)
  assert.equal((WRINKLE_GLSL.match(/wkC\(/g) ?? []).length, 1, 'one crease a pixel: wkC and its noise inlined once (shaderCompile.json maxInlined)');
  assert.ok(WRINKLE_FN.startsWith('float wkC(float q,float s,float x,float g)') && WRINKLE_FN.includes('uSkM.z!=1.?'), 'the noise at the close and near rungs only');
  assert.match(WRINKLE_GLSL, /shM-=[\d.]+\*wd;/);
  assert.match(WRINKLE_GLSL, /sOil\*=1\.-[\d.]+\*wl;/);
  assert.match(WRINKLE_GLSL, /atan\(wq\.y,wq\.x\)\*/, 'the crow\'s feet fan from the eye\'s corner');
  assert.ok(WRINKLE_GLSL.startsWith('{vec4 wS=h.x>0.?uWrk[0]:uWrk[1],wC=uWrk[2];'), 'the expression\'s share per side (WP-FACEFOLDS: no splice of skinA6.js\'s)');
  const { GARMENT_FRAG_FN } = await import('../src/operator/garment.js');
  const i = GARMENT_FRAG_FN.indexOf(WRINKLE_FN);
  assert.ok(i > GARMENT_FRAG_FN.indexOf('#define smS') && i < GARMENT_FRAG_FN.indexOf('void skinSurf'), 'wkC before skinSurf, after smS');
  // (the WebGPU port: the red's share into n0, the same rules)
  const face = read('src/render/tslFace.js'), mats = read('src/render/tslMaterials.js');
  assert.match(face, /hr\.subAssign\(wd\.mul\(WRINKLE_RED\)\)/);
  assert.match(face, /oil\.mulAssign\(one\.sub\(wl\.mul\(WK\.spec\)\)\)/);
  assert.match(face, /atan\(wq\.y, wq\.x\)\.mul\(WFA\.rays\)/);
  assert.match(mats, /rh = rh \? rh\.add\(F\.hr\) : F\.hr;/);
});

test('WP-AGESKIN3: the lines vary (spacing, length, depth) at the close and near rungs; the crow\'s feet fan out; the far rung as before', async () => {
  const { wrinkleMasks, WRINKLES } = await import('../src/operator/faceWrinkles.js');
  // the forehead's lines along |x| at their row: broken and of varied depth with the variation, even without it
  const along = (vary) => {
    const v = [];
    for (let x = -0.045; x <= 0.045; x += 0.001) {
      let m = 0;
      for (let y = 0.07; y <= 0.078; y += 0.0002) m = Math.max(m, wrinkleMasks([x, y, 0.09], {}, undefined, 0, 1, vary).fore);
      v.push(m);
    }
    return v;
  };
  const a0 = along(0), a1 = along(1);
  assert.ok(Math.min(...a0.slice(15, -15)) > 0.8, 'the far rung: whole lines');
  assert.ok(Math.min(...a1) < 0.2 && Math.max(...a1) > 0.6, `the close rung: broken, some whole (${Math.min(...a1).toFixed(2)}..${Math.max(...a1).toFixed(2)})`);
  // the spacing: the lines' middles up the forehead at two places across it differ with the variation, alike without
  const mids = (x, vary) => {
    const out = [];
    let prev = -1, up = false;
    for (let y = 0.06; y <= 0.092; y += 0.00005) {
      const f = wrinkleMasks([x, y, 0.09], {}, undefined, 0, 0, vary).fore;
      if (f < prev && up && prev > 0.3) out.push(y);
      up = f > prev;
      prev = f;
    }
    return out;
  };
  const gaps = (m) => m.slice(1).map((y, k) => y - m[k]);
  const g0 = gaps(mids(0.012, 0)), g1 = [...gaps(mids(-0.02, 1)), ...gaps(mids(0.025, 1))];
  const spread = (g) => Math.max(...g) - Math.min(...g);
  assert.ok(spread(g0) < 0.0008, `regular without: ${spread(g0)}`);
  assert.ok(spread(g1) > 0.0015, `the spacing varies with it: ${spread(g1)}`);
  // the crow's feet: round the eye's corner at a fixed distance, several rays (the mask up and down with the angle)
  const F = WRINKLES.fan;
  let peaks = 0, prev = 0, up = false;
  for (let t = -0.7; t <= 0.7; t += 0.005) {
    const m = wrinkleMasks([F.c[0] + 0.016 * Math.cos(t), F.c[1] + 0.016 * Math.sin(t), 0.06], {}).crow;
    if (m < prev && up && prev > 0.3) peaks++;
    up = m > prev;
    prev = m;
  }
  assert.ok(peaks >= 4, `rays fanning out: ${peaks}`);
});

test('WP-AGESKIN3: the hair cards\' coverage sharpened to its pixel before alpha to coverage and the still dither (alpha.edge.crisp)', async () => {
  const { HAIR_CARD_COLOUR, hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
  const HC = JSON.parse(read('src/files/rules/hairCards.json'));
  const K = HC.alpha.edge.crisp;
  assert.ok(K.mid > HC.alpha.cut && K.mid < 1 && K.px > 0);
  assert.equal(hairCardMaterial().userData.hair.uHcEdge.value.w, K.mid);
  // (the coverage's derivative outside the branches, before any discard; the sharpening with MSAA always, without it where no TAA)
  const iW = HAIR_CARD_COLOUR.indexOf('float hcAw = max(fwidth(hcA) *'), iD = HAIR_CARD_COLOUR.indexOf('discard;');
  assert.ok(iW > 0 && iW < iD, 'fwidth before the first discard');
  assert.ok(HAIR_CARD_COLOUR.includes('if (uHcMsaa > 0.5 || hcTaa < 0.5) hcA = clamp((hcA - uHcEdge.w) / max(hcAw, uHcAlpha.z * step(vLay.z, 0.5)) + 0.5, 0.0, 1.0);'));
  assert.ok(HAIR_CARD_COLOUR.indexOf('hcA = clamp((hcA - uHcEdge.w)') < HAIR_CARD_COLOUR.indexOf('hcIgn(gl_FragCoord'), 'before the dither');
  assert.match(read('src/render/tslLook.js'), /a = clamp\(a\.sub\(edge\.w\)\.div\(max\(max\(fwidth\(a\)\.mul\(HAIR_CARDS\.alpha\.edge\.crisp\.px\), 1e-4\), select\(cap\.or\(fly\), float\(0\), alphaI\.z\)\)\)\.add\(0\.5\), 0\.0, 1\.0\);/);
});

// WP-HAIRSOFT (the lead's shot after WP-AGESKIN3, human.html?age=75&dist=0.5): short grey hair hard opaque white shards with dark
// gaps (the whole card sharpened at mid), and the crow's feet still a comb of short, parallel, evenly long strokes.
test('WP-HAIRSOFT: a card\'s coverage ramp at least crisp.soft wide (its see-through inside kept), the cap and single strands as sharp', async () => {
  const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
  const K = JSON.parse(read('src/files/rules/hairCards.json')).alpha.edge.crisp;
  assert.equal(hairCardMaterial().userData.hair.uHcAlpha.value.z, K.soft);
  // (the shader's ramp in JS: a smooth inside, its alpha changing little across the pixel, partly covered; a faint edge empty)
  const ramp = (a, fw, card = true) => Math.min(1, Math.max(0, (a - K.mid) / Math.max(fw * K.px, 1e-4, card ? K.soft : 0) + 0.5));
  assert.ok(ramp(0.5, 0.02) > 0.3 && ramp(0.5, 0.02) < 0.95, `inside a card partly covered: ${ramp(0.5, 0.02)}`);
  assert.ok(ramp(0.3, 0.02) > 0.2 && ramp(0.3, 0.02) < 0.8, 'under mid still some');
  assert.equal(ramp(K.mid - K.soft / 2 - 0.01, 0.02), 0, 'a faint strand empty (no speckle)');
  assert.equal(ramp(0.5, 0.02, false), 1, 'the cap and the flyaways: as sharp as before');
  assert.ok(Math.abs(ramp(0.6, 1) - (0.6 - K.mid + 0.5)) < 1e-9, 'a resolved strand edge: the pixel\'s own ramp');
});

test('WP-HAIRSOFT: the old crow\'s feet fewer, finer, curving apart, each its own length; at kO 0 (20 and 45) as before', async () => {
  const { wrinkleMasks, WRINKLES, WRINKLE_GLSL } = await import('../src/operator/faceWrinkles.js');
  const F = WRINKLES.fan;
  const rays = (r, kO, vary = 0) => {
    const at = [];
    let prev = 0, up = false;
    for (let t = -0.7; t <= 0.7; t += 0.002) {
      const m = wrinkleMasks([F.c[0] + r * Math.cos(t), F.c[1] + r * Math.sin(t), 0.06], {}, undefined, 0, kO, vary).crow;
      if (m < prev && up && prev > 0.2) at.push(t);
      up = m > prev;
      prev = m;
    }
    return at;
  };
  const y0 = rays(0.016, 0), y1 = rays(0.016, 1);
  assert.ok(y1.length < y0.length && y1.length >= 2, `fewer: ${y0.length} → ${y1.length}`);
  // (curving apart: each ray at a larger angle further out (the nearest ray out there, by how much further from level); none
  // of it at kO 0: straight rays as before)
  const bend = (kO) => {
    const n = rays(0.013, kO), f = rays(0.02, kO);
    return Math.max(...n.filter((t) => Math.abs(t) > 0.3).map((t) => {
      const g = f.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), Infinity);
      return Math.abs(g) - Math.abs(t);
    }));
  };
  assert.ok(bend(1) > 0.03, `the rays curve apart: ${bend(1).toFixed(3)}`);
  assert.ok(Math.abs(bend(0)) < 0.01, `kO 0: straight rays as before (${bend(0).toFixed(3)})`);
  // (finer: the share of the angle a ray covers smaller)
  const width = (kO) => {
    let on = 0, n = 0;
    for (let t = -0.6; t <= 0.6; t += 0.002, n++) on += wrinkleMasks([F.c[0] + 0.016 * Math.cos(t), F.c[1] + 0.016 * Math.sin(t), 0.06], {}, undefined, 0, kO).crow > 0.5 ? 1 : 0;
    return on / n;
  };
  assert.ok(width(1) < width(0) * 0.8, `finer: ${width(0).toFixed(3)} → ${width(1).toFixed(3)}`);
  // (each its own length at the close rung: from 1.4 to 2 cm out one ray keeps most of its depth, the next fades out)
  const peaks = (r) => {
    const at = [];
    let prev = 0, up = false, pt = 0;
    for (let t = -1.3; t <= 0.7; t += 0.002) {
      const m = wrinkleMasks([F.c[0] + r * Math.cos(t), F.c[1] + r * Math.sin(t), 0.06], {}, undefined, 0, 1, 1).crow;
      if (m < prev && up && prev > 0.02) at.push([pt, prev]);
      up = m > prev;
      prev = m;
      pt = t;
    }
    return at;
  };
  const p0 = peaks(0.014).filter(([, m]) => m > 0.3), p1 = peaks(0.02);
  const kept = p0.map(([t, m]) => p1.reduce((b, x) => (Math.abs(x[0] - t) < Math.abs(b[0] - t) ? x : b), [Infinity, 0])[1] / m);
  assert.ok(kept.length >= 3 && Math.max(...kept) - Math.min(...kept) > 0.3, `the rays' lengths differ: ${kept.map((k) => k.toFixed(2)).join(' ')}`);
  // (the program: by kO, its room made from wc, wr and zF each once)
  assert.match(WRINKLE_GLSL, /atan\(wq\.y,wq\.x\)\*[\d.]+\*\(1\.-kO\*\([\d.]+\+[\d.]+\*wr\)\)/);
  assert.equal((WRINKLE_GLSL.match(/length\(wq\)/g) ?? []).length, 1);
  assert.equal((WRINKLE_GLSL.match(/\*wc/g) ?? []).length, 1);
  assert.match(read('src/render/tslFace.js'), /fold\(qC, kO\.mul\(FO\.sharp\)\.add\(WFA\.sharp\), gC\)/);
});

// WP-AGESKIN4 (FEAT-455; the user's check 827 at 75: 'still looks quite young', with photos of a man ~75 and one 85+; his
// answer 813: the skin's light through it a little lower): the old face's shape in the ICT head's geometry (headShape.json aged,
// by ageLook.json's aged curve), the old lines deeper at rest, the skin evenly uneven and ruddier, the brows untidier.
test('WP-AGESKIN4: the aged shape 0 to 55 years and rising past 75; the ICT head hollowed and folded at 75, more at 90; 45 as before', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseIctHead, setIctHead, ictShape, ictCoeffs, ictHeadShape } = await import('../src/operator/ictHead.js');
  const { HEAD_SHAPE, sculptedShapeGlsl } = await import('../src/sim/headShape.js');
  for (const y of [20, 45, 55]) assert.equal(ageAmounts(ageOf(y)).aged, 0, `aged at ${y}`);
  assert.equal(ageFace(null, ageOf(45))?.aged, undefined, '45: no aged slider');
  const a75 = ageFace(null, ageOf(75)).aged, a90 = ageFace(null, ageOf(90)).aged;
  assert.ok(a75 > 0.45 && a90 > a75 + 0.3, `aged ${a75} at 75, ${a90} at 90`);
  assert.equal(HEAD_SHAPE.fields.aged.sculpted, false);
  assert.doesNotMatch(sculptedShapeGlsl(), /0\.0195/, 'not in the sculpted head\'s program');
  const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
  const BIN = readFileSync(new URL('head.bin', DIR));
  const D = setIctHead(parseIctHead(JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
  const H0 = ictShape(D, ictCoeffs(D, null));
  const near = (x, y) => {
    let bi = -1, bz = -1;
    for (let i = 0; i < 24591; i++) if ((H0[i * 3] - x) ** 2 + (H0[i * 3 + 1] - y) ** 2 < 4e-6 && H0[i * 3 + 2] > bz) (bz = H0[i * 3 + 2]), (bi = i);
    return bi;
  };
  const temple = near(0.061, 0.025), groove = near(0.025, -0.032), pad = near(0.034, -0.036);
  const at = (yrs) => ictHeadShape(D, H0.slice(), { aged: ageFace(null, ageOf(yrs)).aged }, {});
  const H75 = at(75), H90 = at(90), dz = (H, i) => H[i * 3 + 2] - H0[i * 3 + 2], dx = (H, i) => H[i * 3] - H0[i * 3];
  assert.ok(dx(H75, temple) < -0.001 && dx(H90, temple) < dx(H75, temple), 'the temples hollow, more at 90');
  assert.ok(dz(H75, pad) - dz(H75, groove) > 0.001, `the nasolabial fold as relief: the pad over the groove ${dz(H75, pad) - dz(H75, groove)}`);
});

test('WP-AGESKIN4: the old lines deeper at rest; the skin evenly uneven, ruddier, darker under the eyes; the SSS lower; the brows untidier', async () => {
  const FACE = JSON.parse(fs.readFileSync(new URL('../src/files/rules/face.json', import.meta.url), 'utf8')).wrinkles;
  const SKIN = JSON.parse(fs.readFileSync(new URL('../src/files/rules/skin.json', import.meta.url), 'utf8'));
  // (WP-BROWHAIRS: the forehead's rest weight 1.18 → 0.7 with its folds wider and softer, face.json wrinkles.fore_b)
  // (WP-AGEING, FEAT-500, 2026-12-31: the user found the forehead's lines and crow's feet too strong when old: fore 0.7 → 0.35, crow 1.04 → 0.55; test/ageing.test.js)
  assert.ok(FACE.old.fore >= 0.3 && FACE.old.naso >= 0.9 && FACE.old.deeper >= 2.4);
  assert.ok(FACE.nose.sharp <= 3 && FACE.nose.freq <= 200 && FACE.nose.weight <= 0.6, 'the nose\'s lines softer (no stencil)');
  assert.ok(SKIN_LOOK.mottle.f >= 14 && SKIN_LOOK.mottle.k <= 0.4 && SKIN_LOOK.old.spots.f >= 60, 'finer and fainter: no blotches');
  assert.ok(SKIN_LOOK.face.red.age >= 1.2 && SKIN_LOOK.face.dark.old >= 0.45);
  assert.deepEqual(SKIN.sss.strength, [0.39, 0.34, 0.23], 'the light through the skin × 0.82 (813)');
  const b45 = groomBase('human', { age: ageOf(45) }).brows, b75 = groomBase('human', { age: ageOf(75) }).brows;
  assert.equal(b45.stray, undefined, '45: the brows as before');
  assert.ok(b75.len > b45.len && b75.stray > 0.05 && b75.strayLen > 1, 'old: longer, a few long strays');
  assert.match(read('src/operator/hairCards.js'), /if \(R\.stray > 0 && rnd\(\) < R\.stray\)/, 'the strays\' draws only where there are some');
});

// WP-AGESKIN5 (FEAT-455; the lead's shots at 75 and 90 after WP-AGESKIN4): large, flat, round orange-tan discs 2-3 cm across
// (the age spots: a value noise at 60 cells a metre cut over a narrow band, every blob at the full orange tint; skinShader.js's
// ~1 cm blotches, hard-edged and orange, under them); the forehead's lines red-brown stripes (the red saw 0.8 of the relief);
// 90 barely older than 75 (the old ramp full by 75). 20 and 45 as before; 75 about as before.
test('WP-AGESKIN5: the age spots small, soft-edged, of uneven depth, browner, band-limited, more with age; the blotches a soft mottle', async () => {
  const S = SKIN_LOOK.old.spots;
  assert.ok(S.f >= 120 && S.f <= 250, `cells of 4-8 mm (spots ~3-7 mm), not 1.7 cm: ${S.f}`);
  assert.ok(S.e[1] - S.e[0] >= 0.1 && S.e[0] - S.more >= 0.65, 'a wide band (soft edges, most spots light), high enough that they are spots, not patches');
  assert.ok(S.more > 0, 'more and larger with age');
  const off = S.tint.map((x) => 1 - x);
  assert.ok(Math.max(...off) <= 0.36 && off[2] / off[0] < 1.8, `a browner, less orange tint: ${S.tint}`);
  assert.ok(SKIN_LOOK_COMMON.includes(`vA(p,${S.f}.)`) && SKIN_LOOK_COMMON.includes(`-${String(S.more).replace(/^0/, '')}*kO,`), 'band-limited (none under ~3 pixels), the band\'s foot lower with kO');
  assert.ok(!SKIN_LOOK_COMMON.includes('+7.))'), 'the 60-cell spots gone');
  const skin = read('src/render/tslSkin.js');
  assert.match(skin, /vA\(p, OL\.spots\.f\)/);
  assert.match(skin, /OL\.spots\.more/);
  // (the ~1 cm blotches: soft and a neutral brown, the WebGPU port the same numbers)
  const sd = read('src/operator/skinShader.js'), tb = read('src/render/tslBody.js');
  assert.ok(sd.includes('smoothstep(.4,.9,vQ(p*90.,90.));sc=mix(sc,sc*vec3(.9,.86,.82),sp*a*.25);'));
  assert.ok(tb.includes('sst(0.4, 0.9, vQ(p.mul(90), 90))') && tb.includes('sc.mul(vec3(0.9, 0.86, 0.82))'));
  assert.ok(!sd.includes('vec3(.82,.7,.58)') && !tb.includes('0.82, 0.7, 0.58'), 'no orange blotches');
});

test('WP-AGESKIN5: the forehead\'s lines creases, not red stripes: the red sees all of the relief, the colour only faintly darker', async () => {
  const { WRINKLES, wrinkleShade, WRINKLE_GLSL } = await import('../src/operator/faceWrinkles.js');
  assert.equal(WRINKLES.crease.redFollow, 1, 'no red band on the side turned from the light');
  assert.ok(WRINKLES.dark <= 0.06, `a faint darkening only: ${WRINKLES.dark}`);
  const s = wrinkleShade(1.2, 1, 1);
  assert.ok(s.col > 0.92 && Math.abs(s.hRed - s.h * WRINKLES.crease.redFollow / (await import('../src/render/skinRelief.js')).RELIEF_RED) < 1e-12);
  assert.match(WRINKLE_GLSL, new RegExp(`sc\\*=1\\.-${String(WRINKLES.dark).replace(/^0/, '').replace('.', '\\.')}\\*wl;`));
});

test('WP-AGESKIN5: 90 older than 75 (deeper furrows, darker under the eyes, the aged shape on), 75 about as before, 20 and 45 as before', async () => {
  const { oldOf } = await import('../src/render/skinLook.js');
  const { wrinkleWeights, wrinkleShade, WRINKLES } = await import('../src/operator/faceWrinkles.js');
  const kA = (y) => Math.min(ageAmounts(ageOf(y)).skin, 1), kO = (y) => oldOf(kA(y));
  for (const y of [20, 45]) assert.equal(kO(y), 0, `the old ramp 0 at ${y}`);
  assert.ok(kO(75) > 0.7 && kO(75) < 0.85 && kO(90) === 1, `${kO(75)} at 75, ${kO(90)} at 90`);
  // (75 about as before: the old weights × kO now as they were at kO 1 with WP-AGESKIN4's numbers)
  const O = WRINKLES.old;
  // (WP-BROWHAIRS: the forehead's 0.9 → 0.54 at 75, its folds wider and softer: face.json wrinkles.fore_b)
  // (WP-AGEING, FEAT-500, 2026-12-31: the forehead's 0.54 → 0.27 and the crow's feet's 0.8 → 0.42 at 75, eased at the user's word: face.json wrinkles.old._g)
  for (const [k, was] of [['fore', 0.27], ['crow', 0.42], ['naso', 0.9], ['deeper', 2.4]]) assert.ok(Math.abs(O[k] * kO(75) - was) < was * 0.06, `${k} at 75: ${O[k] * kO(75)} (was ${was})`);
  const D = SKIN_LOOK.face.dark, dk = (y) => D.age * kA(y) + D.old * kO(y);
  assert.ok(Math.abs(dk(75) - (0.3 * 0.85 + 0.45)) < 0.03, `under the eyes at 75 as before: ${dk(75)}`);
  assert.ok(dk(90) > dk(75) + 0.15, 'darker under the eyes at 90');
  assert.ok(Math.abs(SKIN_LOOK.face.red.age * kA(75) - 1.2 * 0.85) < 0.03, 'as red at 75');
  // (the forehead's furrows at rest: weight and depth, at the face's age the shader reads (ag ~0.87 at 75, ~1.05 at 90))
  const zero = [0, 0, 0, 0], fore = (y, ag) => wrinkleWeights(zero, zero, ag, {}, undefined, kO(y)).fore * -wrinkleShade(1, ag, kO(y)).h;
  assert.ok(fore(90, 1.05) > 1.35 * fore(75, 0.87), `the forehead's relief at 90 ${fore(90, 1.05)} vs 75 ${fore(75, 0.87)}`);
  // (the aged shape: × 1.25 in headShape.json's pulls, its curve ÷ 1.25 to 75)
  const g75 = ageFace(null, ageOf(75)).aged * 1.25, g90 = ageFace(null, ageOf(90)).aged * 1.25;
  assert.ok(Math.abs(g75 - 0.65) < 0.02 && g90 > 1.05, `the aged shape ${g75} at 75 (was 0.65), ${g90} at 90`);
  assert.equal(ageFace(null, ageOf(45))?.aged, undefined);
});
