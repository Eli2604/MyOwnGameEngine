// The head and the sky on the WebGPU path (FEAT-332, AAA roadmap A15, WP-HEADGPU; docs/engine/rendering/renderer-core.md
// "The WebGPU path"): the ICT head's look in TSL (render/tslFace.js: tears, blushing, the wrinkles, the eyes, make-up, the
// teeth's shade) and the dome's newer sky (render/tslFx.js skyPhysical: the LUT, the Milky Way, the eclipse), each compiled
// to WGSL in node; the numbers they share with the GLSL side (the rules, and the GLSL's own literals held to its text); the
// uniforms read from the WebGL material's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES } from '../src/render/gpuPath.js';
import { portOf, nodeMaterialFor } from '../src/render/tslMaterials.js';
import { FACE_GLSL_NUMBERS, vec4s } from '../src/render/tslFace.js';
import { pbrContext } from '../src/render/pbr.js';
import { matUnique } from '../src/render/materials.js';
import { patchShader } from '../src/render/shaderPatch.js';

// The offline compiler (as test/webgpuStage2.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);
function compile(m, obj) {
  SCENE.add(obj);
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = m;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT, HEMI]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    return { vs: b.vertexShader, fs: b.fragmentShader };
  } finally {
    SCENE.remove(obj);
  }
}
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
function onWebGPU(m, geo) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  try {
    const n = nodeMaterialFor(m, ENV) ?? m;
    const out = compile(n, new THREE.Mesh(geo, n));
    return { via: portOf(m).via, n, fs: out.fs, vs: out.vs, errors };
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}
const withAttrs = (geo, list) => {
  const n = geo.attributes.position.count;
  for (const [name, k] of list) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * k), k));
  return geo;
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/* ------------------------------------------------------------------ the head ------------------------------------------------------------------ */

test('the ICT head: its look compiled on the head\'s material (tears, lips, the eye), the body\'s neck blush, both reading the figure\'s uniforms', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const body = makeOperatorMaterial();
  const head = makeOperatorHeadMaterial(body);
  const geo = withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]]);
  const h = onWebGPU(head, geo);
  assert.equal(h.via, 'tsl:figure');
  assert.deepEqual(h.errors, []);
  // (FEAT-373: the lips' lines and cracks, tsl_lipTex)
  for (const mark of ['tsl_tw', 'tsl_lip', 'tsl_lipTex', 'tsl_er', 'tsl_de', 'tsl_face']) assert.match(h.fs, new RegExp(mark), mark);
  assert.match(h.fs, /dpdx|dFdx/i, 'the relief and the refraction by the screen derivatives');
  assert.ok(h.n.emissiveNode, 'the mouth\'s inside its emission');
  // the body: blushing's neck (no head-local rest place there), not the face's look
  const b = onWebGPU(body, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1]]));
  assert.deepEqual(b.errors, []);
  assert.doesNotMatch(b.fs, /tsl_tw|tsl_er/);
  // the uniforms: the head's own (makeOperatorHeadMaterial: uFX, uTE, uWrk its own; the rest its body's), on userData.U as on WebGL
  const U = head.userData.U;
  for (const k of ['uFE', 'uFL', 'uFM', 'uFB', 'uFG', 'uFace2', 'uBuild', 'uSkM', 'uWrk', 'uEyP', 'uFX', 'uTD', 'uMK']) assert.ok(U[k], k);
  assert.equal(U.uFE, body.userData.U.uFE, 'blushing: the figure\'s one uniform');
});

test('the arrays (uFX, uTD, uMK): sent each frame from the WebGL uniform\'s value, its swaps followed', () => {
  const holder = { value: new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]) };
  const node = vec4s(holder, 2);
  node.value = new Float32Array(8); // (the padded buffer three makes when it builds the node)
  node.update({});
  assert.deepEqual(node.array[1].toArray(), [5, 6, 7, 8]);
  holder.value = new Float32Array([9, 9, 9, 9, 0, 0, 0, 1]);
  node.update({});
  assert.deepEqual(node.array[0].toArray(), [9, 9, 9, 9]);
  assert.deepEqual(node.array[1].toArray(), [0, 0, 0, 1]);
});

test('the numbers: the GLSL\'s own literals the port repeats are in the operator\'s fragment as written; the rest from the rules', async () => {
  const { GARMENT_FRAG_FN, GARMENT_FRAG } = await import('../src/operator/garment.js');
  const { A6_SPLICES, splice } = await import('../src/operator/skinA6.js');
  const { EYE_SPLICES } = await import('../src/operator/eyeShade.js');
  const glsl = splice(splice(GARMENT_FRAG_FN, A6_SPLICES.fn), EYE_SPLICES.fn) + GARMENT_FRAG;
  for (const [k, v] of Object.entries(FACE_GLSL_NUMBERS)) assert.ok(glsl.includes(v.glsl), `${k}: ${v.glsl}`);
  // (the parts whose numbers are in the rules: the port imports the same files the GLSL is written from)
  const src = read('src/render/tslFace.js');
  for (const imp of ['face.json', 'eyes.json', 'skin.json', 'sim/faceMakeup.js', 'operator/faceTears.js', 'operator/faceWrinkles.js', 'sim/headShape.js', 'MOUTH_IN']) assert.ok(src.includes(imp), imp);
});

test('MakeHuman\'s eye: the pupil by the light and the white reddened from the figure\'s uEyP (EYE_MH) when the material carries it', async () => {
  const { mhEyeShader } = await import('../src/operator/skinA6.js');
  const m = matUnique('organic', { color: 0xffffff, maps: false });
  m.map = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  patchShader(m, 'mhEye:a6', mhEyeShader);
  m.userData.uEyP = { value: [4, 0.5, 0, 0] };
  const o = onWebGPU(m, new THREE.SphereGeometry(0.012, 8, 6));
  assert.equal(o.via, 'tsl:eye');
  assert.deepEqual(o.errors, []);
  assert.match(o.fs, /refract/);
  assert.match(read('src/operator/mhEyesTeeth.js'), /mat\.userData\.uEyP = uEyP/, 'the figure\'s uniform on the eye\'s material');
});

test('(WP-EYES2) the key light on the eye: MakeHuman\'s with the figure\'s uEyK, uEyC its emission (the white\'s scattering, the iris\'s caustic); the head\'s in its look', async () => {
  const { mhEyeShader } = await import('../src/operator/skinA6.js');
  const m = matUnique('organic', { color: 0xffffff, maps: false });
  m.map = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  patchShader(m, 'mhEye:a6', mhEyeShader);
  Object.assign(m.userData, { uEyP: { value: [4, 0, 0, 0] }, uEyK: { value: [0, 1, 0, 0.5] }, uEyC: { value: [1, 1, 1, 0.6] } });
  const o = onWebGPU(m, new THREE.SphereGeometry(0.012, 8, 6));
  assert.deepEqual(o.errors, []);
  assert.ok(o.n.emissiveNode, 'its emission');
  assert.match(o.fs, /tsl_eyeKey/);
  const src = read('src/render/tslFace.js');
  for (const k of ['eyeKeyNode(Nv, eyT, er.div(IR), eyF, EYK, EYC)', "U4('uEyK')", 'KS.veinSoft', 'KR.dark', 'KS.limbus']) assert.ok(src.includes(k), k);
  assert.match(read('src/render/tslLook.js'), /export const EYE_KEY_SHADOW = \{ node: \(\) => float\(1\) \}/, 'the close shadow\'s hook');
});

/* ------------------------------------------------------------------ the sky ------------------------------------------------------------------ */

test('the sky: the LUT, the Milky Way and the eclipse compiled on the dome from its own uniforms; domeFrag\'s numbers', async () => {
  const { SkyRenderer } = await import('../src/render/sky.js');
  const sky = new SkyRenderer(new THREE.Scene());
  const d = onWebGPU(sky.dome.material, sky.dome.geometry);
  assert.equal(d.via, 'tsl:sky');
  assert.deepEqual(d.errors, []);
  assert.match(d.fs, /acos/, 'the LUT\'s zenith angle');
  assert.match(d.fs, /asin/, 'the galactic latitude');
  assert.ok((d.fs.match(/textureSample/g) ?? []).length >= 7, 'the LUT over the flat layer\'s six');
  const frag = read('src/render/sky.js');
  for (const s of [
    'float w = 0.09 + 0.05 * (0.5 + 0.5 * cl);',
    'float bulge = exp(-l * l / 0.12 - b * b / 0.026);',
    'col += milkyWay(d) * uMilky * 0.016 * smoothstep(0.0, 0.25, h);',
    'cover = smoothstep(km + 0.025, km - 0.025, length(q - qm));',
    'float cor = (2.2 * pow(ro, -7.0) + 0.6 * pow(ro, -2.6) * str) * smoothstep(0.97, 1.03, r);',
    'col += vec3(1.0, 0.52, 0.22) * uEcl.w * 0.09 * exp(-max(h, 0.0) * 8.0) * smoothstep(-0.06, 0.01, h);',
    'float u = sqrt(clamp(-dot(normalize(d.xz + 1e-5), uSkyLutSun) * 0.5 + 0.5, 0.0, 1.0));',
    'smoothstep(-${DOME.below}, 0.0, h)',
  ]) assert.ok(frag.includes(s), s);
  const src = read('src/render/tslFx.js');
  assert.ok(src.includes('SKY_RULES.dome.below'), 'the LUT\'s fade under the horizon from sky.json');
});

/* ------------------------------------------------------------------ the rules ------------------------------------------------------------------ */

test('the rules: the head and the newer sky listed as ported, what is left with its reasons', () => {
  const ported = JSON.stringify(GPU_RULES.ported), left = JSON.stringify(GPU_RULES.notPorted);
  for (const s of ['tears', 'blushing', 'the iris', 'mascara', 'the teeth\'s shade', 'the sky-view LUT', 'the Milky Way', 'eclipse']) assert.ok(ported.includes(s), `ported: ${s}`);
  for (const s of ['the scene mirrored on the cornea', 'the lids\' shade on the ball', 'the volume clouds']) assert.ok(left.includes(s), `left: ${s}`);
  // (the aerial perspective: ported by WP-WGPU4, a shared layer: test/webgpuAerial.test.js)
  assert.ok(JSON.stringify(GPU_RULES.shared).includes('the aerial perspective'), 'the aerial perspective shared on WebGPU');
  assert.ok(!left.includes('the Milky Way, the eclipse'), 'the Milky Way and the eclipse no longer left');
});
