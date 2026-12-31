// The ICT head's weather and tattoos on WebGPU (FEAT-332 A15 stage 3, WP-WGPU3F; docs/engine/rendering/renderer-core.md "The
// garments' weave and weather on WebGPU"): on WebGL the ICT head is drawn by the figure's own program (operator/shader.js
// makeOperatorHeadMaterial: the same patch, his uniforms), so skinShader.js wxSurf (the water line, rime on the beard and brows,
// snow on what faces up, the wet face, mud, stains, sand) and shader.js TATTOO_ART (the face's tattoos by picture) are on it too;
// the WebGPU port lays render/tslWeather.js's wxSurfNode and tattooArtNode on the head as on the body, the weather's rows joined
// to the face's own array (one uniform buffer: render/tslFace.js faceRows), the wet face by render/tslBody.js wetSkinNode.
// Compiled to WGSL in node: within the limits with the aerial fog, derivatives only in uniform control flow, the GLSL's uniforms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { nodeMaterialFor, portOf } from '../src/render/tslMaterials.js';
import { pbrContext } from '../src/render/pbr.js';
import { aerialFogNode } from '../src/render/tslAerial.js';
import { weatherRows } from '../src/render/tslWeather.js';
import { faceRows } from '../src/render/tslFace.js';
import { FX_N } from '../src/sim/faceSculpt.js';
import { TEAR_SLOTS } from '../src/operator/faceTears.js';
import { MK_N } from '../src/sim/faceMakeup.js';
import { packFor, vertexBuffersOf } from '../src/render/gpuVertexBuffers.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SHADER = src('operator/shader.js'), SKINSH = src('operator/skinShader.js'), TRACEFIG = src('operator/traceFig.js'), MATS = src('render/tslMaterials.js');
const LIMIT = GPU_RULES.limits.uniformBuffersPerStage;

// The offline compiler (as test/wgpu3e.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
const FOG = aerialFogNode(() => new THREE.FogExp2(0xbcd0e0, 0.002));

function build(m, geo) {
  const n = nodeMaterialFor(m, ENV) ?? m;
  const bones = [new THREE.Bone(), new THREE.Bone()];
  bones[0].add(bones[1]);
  const obj = new THREE.SkinnedMesh(geo, n);
  obj.add(bones[0]);
  obj.bind(new THREE.Skeleton(bones));
  SCENE.add(obj);
  const warned = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => warned.push(a.join(' '));
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT, HEMI]);
    b.environmentNode = null;
    b.fogNode = FOG;
    b.build();
    return { n, b, fs: b.fragmentShader, warned, obj, ub: uniformBuffersPerStage(b) };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
  }
}
const withAttrs = (geo, list) => {
  const n = geo.attributes.position.count;
  for (const [name, k] of list) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * k), k));
  return geo;
};
const HEAD_ATTRS = [['skinIndex', 4], ['skinWeight', 4], ['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]];

/** Derivatives and implicit-gradient taps inside a branch or loop of the WGSL (WebGPU's uniformity rule): [lines]. */
function branchyDerivatives(fs) {
  const stack = [], bad = [];
  for (const l of fs.split('\n')) {
    const t = l.trim();
    if (/\b(dpdx|dpdy|fwidth|textureSample)\s*\(/.test(t) && !/textureSample(Level|Grad|Compare)/.test(t) && stack.some((k) => k === 'branch')) bad.push(t.slice(0, 120));
    const opens = (t.match(/\{/g) ?? []).length, closes = (t.match(/\}/g) ?? []).length;
    for (let i = 0; i < closes; i++) stack.pop();
    for (let i = 0; i < opens; i++) stack.push(/^(\} )?(if|else|for|loop|while|switch)\b|^\} else/.test(t) ? 'branch' : 'block');
  }
  return bad;
}

async function head() {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const body = makeOperatorMaterial();
  return { body, head: makeOperatorHeadMaterial(body) };
}

test('the ICT head compiles to WGSL with the weather\'s masks and the tattoos by picture, within the limits with the aerial fog', async () => {
  const { head: m } = await head();
  assert.equal(portOf(m).via, 'tsl:figure');
  const H = build(m, withAttrs(new THREE.BoxGeometry(), HEAD_ATTRS));
  assert.deepEqual(H.warned.filter((w) => /TSL|Invalid|reserved|not found/.test(w)), [], 'no TSL warnings');
  for (const st of ['vertex', 'fragment']) assert.ok(H.ub[st] <= LIMIT, `the head: ${H.ub[st]} uniform buffers in its ${st} stage`);
  // (the object and render groups, the one joined array (the face's three and the weather's rows), the fog's sky table)
  assert.ok(H.ub.fragment <= 5, `the head's fragment: ${H.ub.fragment} (the weather joined to the face's array, not a buffer more)`);
  // (WP-MAINMERGE: by texture: the tattoos' picture read four times; main's WP-SKINMAPS detail map (render/tslSkin.js, the three-way
  // projection) has its own reads by its gradients too, another texture)
  const grads = {};
  for (const [, tex] of H.fs.matchAll(/textureSampleGrad\(\s*([A-Za-z_]\w*)/g)) grads[tex] = (grads[tex] ?? 0) + 1;
  assert.ok(Object.values(grads).includes(4), `the four tattoos' boxes, read with the bind point's gradients: ${JSON.stringify(grads)}`);
  assert.match(H.fs, /textureSampleLevel\(/, 'the trace map');
  assert.match(H.fs, /fn tsl_trN\b/, 'the trace map\'s uv (TRACE_GLSL trUV)');
  assert.deepEqual(branchyDerivatives(H.fs), [], 'derivatives and implicit taps in uniform control flow');
  // the vertex buffers: nothing more read than before (the ICT head is packed: test/webgpuVertexBuffers)
  const attrs = H.b.getAttributesArray();
  const names = attrs.map((a) => a.name).filter((k) => !/^(position|normal|uv|skinIndex|skinWeight)$/.test(k));
  for (const k of names) assert.ok(['aId', 'aG', 'aAO', 'aUV', 'aRest'].includes(k), `${k}: one of the head's own attributes`);
  const plan = packFor(H.obj.geometry, attrs, H.obj, GPU_RULES.vertexBuffers.limit);
  assert.ok(vertexBuffersOf(attrs, H.obj.geometry, H.obj, (k) => plan?.attrs.get(k) ?? H.obj.geometry.getAttribute(k)).count <= GPU_RULES.vertexBuffers.limit, 'vertex buffers');
});

test('the head\'s joined rows: the face\'s three arrays first, then the weather\'s, tattoos\' boxes and the trace chart; following the uniforms', async () => {
  const { head: m } = await head();
  const U = m.userData.U;
  const Wr = weatherRows([...faceRows(U), ['uWx', U.uWx, 18], ['uWxS', U.uWxS, 18], ['uWxE', U.uWxE, 2], ['uTatP', U.tatP, 16], ['uRv', U.uRv, 6]]);
  assert.deepEqual([Wr.at.uFX, Wr.at.uTD, Wr.at.uMK, Wr.at.uWx], [0, FX_N, FX_N + TEAR_SLOTS, FX_N + TEAR_SLOTS + MK_N]);
  // (WP-RIVULETS: the rivulets' rows after the tattoos' boxes, the trace chart last; WP-GPUVEINS: 6 rows, the wrist bands' in the sixth)
  assert.deepEqual([Wr.at.uRv, Wr.at.chart], [Wr.at.uTatP + 16, Wr.at.uTatP + 16 + 6]);
  U.uFX.value[4 * 3 + 1] = 0.4;
  U.uWxE.value[4 + 2] = 0.7; // the rime on his beard and brows
  U.uWx.value[0 * 4 + 2] = 0.9; // the head region's snow
  U.tatN.value = 1;
  U.tatP.value[0].makeTranslation(0, -1.6, 0);
  Wr.node.fillRows();
  const r = (i) => [Wr.rows[i].x, Wr.rows[i].y, Wr.rows[i].z, Wr.rows[i].w].map((x) => +x.toFixed(5));
  assert.equal(r(Wr.at.uFX + 3)[1], 0.4, 'uFX[3].y');
  assert.equal(r(Wr.at.uWxE + 1)[2], 0.7, 'uWxE[1].z: the rime');
  assert.equal(r(Wr.at.uWx)[2], 0.9, 'uWx[0].z: snow on the head');
  assert.equal(r(Wr.at.uTatP + 3)[1], -1.6, 'the first box\'s matrix, its fourth column');
  // the head's material builds the same list (tslMaterials.js figureSurface) and hands it to the face (faceSurface's b.W)
  assert.match(MATS, /weatherRows\(\[\.\.\.\(headM \? faceRows\(FU0\) : \[\]\), \['uWx', FU0\.uWx, 18\], \['uWxS', FU0\.uWxS, 18\], \['uWxE', FU0\.uWxE, 2\], \['uTatP', FU0\.tatP, 16\], \.\.\.\(FU0\.uRv \? \[\['uRv', FU0\.uRv, RIV_ROWS\]\] : \[\]\)\]\)/);
  assert.match(MATS, /faceSurface\(FU, \{[^}]*W: WX[, ][^}]*\}\)/);
});

test('the GLSL\'s uniforms and gates: the head\'s material carries the body\'s; wxSurf under uSkM.y > .5, TATTOO_ART on part 1', async () => {
  const { body, head: m } = await head();
  const U = m.userData.U, B = body.userData.U;
  for (const [k, g] of [['uWx', 'uWx'], ['uWxS', 'uWxS'], ['uWxE', 'uWxE'], ['tatP', 'uTatP'], ['tatN', 'uTatN'], ['tatTex', 'uTatTex'], ['uTr', 'uTr'], ['uTrOn', 'uTrOn'], ['uSkM', 'uSkM']]) {
    assert.ok(U[k], `the head's ${k}`);
    assert.equal(U[k], B[k], `${k}: the body's own holder (one weather, one set of tattoos)`);
    assert.match(SHADER + SKINSH + TRACEFIG, new RegExp(`uniform [^;]*\\b${g}\\b`), `${k}: the GLSL's ${g}`);
  }
  // the head's program is the body's: its fragment runs TATTOO_ART in part 1 and wxSurf under the masks' switch
  // (WP-MAINMERGE: main's dqSkinMaterial and figureCloseShadow patches between, WP-DQGPU and WP-FACELIGHT: the body's too)
  assert.match(SHADER, /patchShader\(m, 'shader:39', \(sh\) => operatorShader\(sh, U\)\);\n {2}dqSkinMaterial\(m\);\n(?: {2}\/\/[^\n]*\n)? {2}figureCloseShadow\(m\);\n {2}m\.customProgramCacheKey = \(\) => 'operator-v34';\n {2}Object\.assign\(m\.userData, base\.userData, \{ U, uFX: U\.uFX, uWrk: U\.uWrk, head: true \}\);/);
  assert.match(SHADER, /'\+TATTOO_ART\+'\}if\(uSkM\.y>\.5\)wxSurf\(vObj,/);
  // the wet face's gate as the GLSL's (uSkM.y > .5), on the skin
  assert.match(MATS, /const on = skinK\.mul\(select\(U\('uSkM'\)\.y\.greaterThan\(0\.5\), float\(1\), float\(0\)\)\);/);
  assert.match(SKINSH, /if\(skin&&W\.x\+W\.w>0\.\)wetSkin\(p,W\.x,W\.w\);/);
  // the rime on the beard and brows: the head's part (vG.x 3) in wxSurf, held to its text by test/wgpu3e.test.js's literals
  assert.match(src('render/tslWeather.js'), /If\(E1\.z\.greaterThan\(0\)\.and\(vG\.x\.greaterThan\(2\.5\)\)\.and\(vG\.x\.lessThan\(3\.5\)\)\.and\(p\.z\.greaterThan\(0\.03\)\)/);
});

test('human.html sets them for the shots both ways: snow, rime, a tattoo at a marks spot', () => {
  const html = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  for (const q of ['snow', 'rime', 'tattoo', 'tattooDesign', 'tattooScale']) assert.match(html, new RegExp(`qs\\.(get|has)\\('${q}'\\)|num\\('${q}'`), q);
  assert.match(html, /st\.frost = /, 'the rime: the weather\'s frost (uWxE[1].z)');
  assert.match(html, /st\.m\[r \* 4 \+ 2\]/, 'the snow: the head\'s and neck\'s snow channel');
});

test('the rules: the ICT head\'s weather and tattoos no longer listed as left', () => {
  const left = GPU_RULES.notPorted.map((x) => `${x.what} ${x.why ?? ''}`).join(' | ');
  assert.doesNotMatch(left, /the ICT head's (own )?weather|tattoos by picture on the ICT head/i);
  const P = GPU_RULES.ported.find((p) => p.patch === 'shader:39');
  assert.match(P.has, /WP-WGPU3F/);
});
