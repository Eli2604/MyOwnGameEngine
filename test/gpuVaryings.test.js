// WP-GPUVARY (round 276, P0): WebGPU allows a vertex stage 16 outputs (maxInterStageShaderVariables). The figure's program
// ("operator") went to 17 on the high tier (the TAA's velocity two of three's own, the scene pass's MRT outputs, his aUV and
// aCurv): its pipeline failed ("infringes limits"), the scene pass's command buffer with it, the whole pasture black under the
// sky (?bench=pasture&tier=high&gpu=webgpu). The 17th was WP-WGPU3E's weather's up (three's normalWorldGeometry, one more
// varying); the room was gone already to the same attributes carried twice or three times (position for the neck's blush and
// the hands, aUV for the nails) and a vec4 of skinWeight for one flag. Each material here compiled to WGSL in node as the
// scene pass draws it at its fullest (render/nodePost.js graph: the velocity, the normal, the metal and roughness, the
// skin's specular for its SSS), skinned where it is, and its vertex outputs counted (docs/engine/rendering/renderer-core.md
// "16 vertex outputs").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { output, velocity, normalView, packNormalToRGB, metalness, roughness, vec2 } from 'three/tsl';

const ctxP = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctxP }) };

const { nodeMaterialFor, portOf } = await import('../src/render/tslMaterials.js');
const { withSkinOutput } = await import('../src/render/tslSkinSSS.js');
const S = await import('../src/operator/shader.js');

/** WebGPU's maxInterStageShaderVariables: what every adapter allows (the 780M's D3D11 too). */
const MAX_OUT = 16;
/** The figure's own margin: two kept free for whatever a later port adds (the hide's test keeps two for the velocity). */
const FIGURE_MAX = MAX_OUT - 2;
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// The offline compiler (as test/beastShellGpu.test.js), drawing into a target of several outputs as the scene pass does: three
// merges the renderer's MRT into a node material only where a render target is set (NodeMaterial.setupOutput).
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const TARGET = new THREE.RenderTarget(1, 1, { count: 5 });
R.getRenderTarget = () => TARGET;
R.setMRT(withSkinOutput({ output, velocity, normal: packNormalToRGB(normalView), metalrough: vec2(metalness, roughness) }));
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);

/** obj's material on the WebGPU path compiled: { name, vs, outputs: [{ loc, name, type }], carried: { attribute: [varyings] } }. */
function compiled(obj) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  const m = obj.material;
  const n = nodeMaterialFor(m, {});
  obj.material = n;
  const parent = obj.parent;
  SCENE.add(obj);
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT, HEMI]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    const vs = b.vertexShader;
    const st = vs.match(/struct VaryingsStruct \{([\s\S]*?)\n\}/)?.[1] ?? '';
    const outputs = [...st.matchAll(/@location\(\s*(\d+)\s*\)(?:\s*@interpolate\([^)]*\))?\s*(\w+)\s*:\s*([\w<>]+)/g)].map((x) => ({ loc: +x[1], name: x[2], type: x[3] }));
    // (a node varying given an attribute as it is: the same attribute in two of them is one output too many)
    const carried = {};
    for (const [, v, a] of vs.matchAll(/varyings\.(nodeVarying\d+) = (\w+);/g)) (carried[a] ??= []).push(v);
    return { name: n.name, n, vs, outputs, carried, errors, fs: b.fragmentShader };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
    if (parent) parent.add(obj);
    obj.material = m;
  }
}

/** A box with the figure's attributes (name, size), skinned (two bones) or not. */
function figureMesh(m, attrs, skinned = true) {
  const geo = new THREE.BoxGeometry();
  const k = geo.attributes.position.count;
  for (const [name, s] of attrs) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(k * s), s));
  if (!skinned) return new THREE.Mesh(geo, m);
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(k * 4), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(k * 4), 4));
  const mesh = new THREE.SkinnedMesh(geo, m);
  const bones = [new THREE.Bone(), new THREE.Bone()];
  bones[0].add(bones[1]);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  return mesh;
}

const BODY = [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aCurv', 2]];
const OLD = [['aId', 1], ['aG', 2], ['aAO', 1]];
const HEAD = [...BODY, ['aRest', 3]];
const list = (o) => o.outputs.map((x) => `${x.loc} ${x.name}: ${x.type}`).join('\n');

/** The common checks: compiled, with the velocity (the TAA's MRT) in it, within limit outputs, no attribute carried twice. */
function within(o, label, limit = FIGURE_MAX, once = true) {
  assert.match(o.vs, /positionPrevious/, `${label}: compiled with the velocity's outputs (the scene pass's MRT)`);
  assert.ok(o.outputs.length > 4, `${label}: its outputs read (${o.outputs.length})`);
  assert.ok(o.outputs.length <= limit, `${label}: ${o.outputs.length} vertex outputs (WebGPU: ${MAX_OUT}; kept to ${limit})\n${list(o)}`);
  assert.ok(o.outputs.every((x) => x.loc < MAX_OUT), `${label}: a location over ${MAX_OUT - 1}`);
  if (once) for (const [a, v] of Object.entries(o.carried)) assert.equal(v.length, 1, `${label}: ${a} carried by ${v.join(', ')}`);
}

/* ------------------------------------------------------------------ the figure ------------------------------------------------------------------ */

test('the figure\'s body on the high tier\'s scene pass: within 16 vertex outputs (with aUV, aCurv, skinned, the velocity)', () => {
  const body = S.makeOperatorMaterial();
  assert.equal(portOf(body).via, 'tsl:figure');
  const o = compiled(figureMesh(body, BODY));
  within(o, 'body');
  // his surface whole: the body hair's and the beads' noise, the hands, the weather's up
  assert.ok(o.fs.includes('tsl_bsVn') && o.fs.includes('tsl_bsH31'), 'the body hair\'s and the beads\' noise');
  // the occlusion, the cover cut's flag and the curvature one vec4; skinWeight not carried whole for its flag
  assert.ok(!o.carried.skinWeight, 'skinWeight not a varying of its own');
  assert.ok(!o.outputs.some((x) => x.name === 'v_normalWorldGeometry'), 'the weather\'s up from the view normal\'s varying');
  // the old meshes (no aUV, no aCurv) and his own without the marks' and weather's uniforms
  within(compiled(figureMesh(body, OLD)), 'body (old meshes)');
  const plain = S.makeOperatorMaterial();
  const U = { ...plain.userData.U };
  for (const k of ['uScA', 'uScB', 'uWx', 'uWxS', 'uWxE', 'uBH', 'uBH2', 'uSkR', 'uSkL', 'uVn', 'uFE']) delete U[k];
  plain.userData.U = U;
  within(compiled(figureMesh(plain, BODY)), 'body (no marks)');
});

test('the ICT head, his kit and his stand-in: within the same', () => {
  const body = S.makeOperatorMaterial();
  within(compiled(figureMesh(S.makeOperatorHeadMaterial(body), HEAD)), 'ICT head');
  // (the kit hangs on a bone as a plain mesh: not skinned)
  within(compiled(figureMesh(S.makeOperatorKitMaterial(body), BODY, false)), 'kit', FIGURE_MAX, false);
  within(compiled(figureMesh(S.makeOperatorKitMaterial(body), BODY)), 'kit (skinned)');
  within(compiled(figureMesh(body.userData.standIn, BODY)), 'stand-in');
});

test('the figure\'s port reads each attribute once: the neck\'s blush and the hands on its own p and uv, one packed varying', () => {
  const M = src('src/render/tslMaterials.js');
  // (the neck's blush now comes from the pigment colour's blood map: WP-SKINTONE)
  assert.ok(!/neckBlush\(/.test(M));
  assert.match(M, /handSurface\(\{[^}]*p: vObj, uv: vUV \}\)/);
  assert.match(M, /figureProcedural\(\{ vId, vG, vObj, vUV, vSk: vPk\.y \}\)/);
  assert.match(M, /\[curvP, f\.curv\]/);
  assert.match(M, /up: upOf\(\)/);
  // (the base normals still surfaceNormalView's: never normalView in the figure's port)
  const F = M.split('export function figureSurface')[1].split('export function nodeMaterialFor')[0].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\bnormalView\b/.test(F), 'no normalView in figureSurface');
});

/* ------------------------------------------------------------------ the beasts ------------------------------------------------------------------ */

test('the beasts\' hides (tsl:beast), with and without a coat map, and the coat cards (tsl:coat): within 16', async () => {
  const { buildBeast } = await import('../src/render/beasts.js');
  const { attachCoat, detachCoat } = await import('../src/render/coatTraceFx.js');
  const { coatCardMaterial } = await import('../src/render/coatCards.js');
  const deer = buildBeast('deer', 'redDeer', 1, { seed: 0.1 });
  const od = compiled(deer.merged[0]);
  assert.match(od.name, /\(tsl:beast\)$/);
  within(od, 'deer\'s hide', MAX_OUT, false);
  const horse = buildBeast('horse', 'bay', 1, { seed: 0.5 });
  assert.ok(attachCoat(horse, { N: 32 }), 'its coat\'s map');
  within(compiled(horse.merged[0]), 'horse\'s hide (coat map)', MAX_OUT, false);
  detachCoat(horse);
  const geo = new THREE.BoxGeometry();
  const k = geo.attributes.position.count;
  geo.setAttribute('aCu', new THREE.BufferAttribute(new Float32Array(k * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(k * 3), 3));
  // (WP-ONELOOK: a cat's cards and fins, 10 + its pattern, read its pattern's inputs by vertex too: aCq)
  geo.setAttribute('aCq', new THREE.BufferAttribute(new Float32Array(k * 4).fill(1), 4));
  for (const pattern of [0, 1, 2, 11, 12, 13]) {
    const oc = compiled(new THREE.Mesh(geo, coatCardMaterial(pattern, [0.03, 0.03, 0.03])));
    assert.match(oc.name, /\(tsl:coat\)$/);
    within(oc, `coat cards ${pattern}`, MAX_OUT, false);
  }
});
