// WP-GPUTEETH2 (round 323, FEAT-376): the WebGPU teeth. WebGL cross-fades the painted teeth strip and the close-up teeth
// (operator/faceTeeth.js: a mesh a tooth and the gums, id 22 with aUV.x > 1.5) by a screen dither as uTE[33].w goes 0..1
// (rig.js updateFace, over faceTeeth.js TC.FADE s); the WebGPU path neither cut the strip nor placed the close-up parts (the
// figure's vertex shader is not ported), so the close rung's switch was a pop. render/tslTeeth.js ports the cross-fade, the
// parts' placing (faceTeeth.js TEETH_VERT: teethP, teethN) and their surface (TEETH_FRAG_SURF), and cuts a close-up part's
// pixel wherever the teeth do not show (never drawn unplaced); the vertex outputs stay within 14.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';

const ctxP = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctxP }) };

const { nodeMaterialFor, portOf } = await import('../src/render/tslMaterials.js');
const { TEETH_GLSL_NUMBERS, teethFadeKeep, TEETH_GLSL } = await import('../src/render/tslTeeth.js');
const { GPU_RULES, uniformBuffersPerStage } = await import('../src/render/gpuPath.js');
const { TEETH_VERT, TC, TOOTH_LEAN } = await import('../src/operator/faceTeeth.js');
const { GARMENT_FRAG } = await import('../src/operator/garment.js');
const S = await import('../src/operator/shader.js');

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** The figure's vertex outputs kept to (test/gpuVaryings.test.js FIGURE_MAX: WebGPU's 16 less two). */
const FIGURE_MAX = 14;

// The offline compiler (as test/gpuVaryings.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);

function compiled(obj) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  const m = obj.material;
  const n = nodeMaterialFor(m, {});
  obj.material = n;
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
    const outputs = [...st.matchAll(/@location\(\s*(\d+)\s*\)/g)].length;
    return { n, vs, fs: b.fragmentShader, outputs, errors, ub: uniformBuffersPerStage(b) };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
    obj.material = m;
  }
}
function figureMesh(m, attrs) {
  const geo = new THREE.BoxGeometry();
  const k = geo.attributes.position.count;
  for (const [name, s] of attrs) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(k * s), s));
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
const HEAD = [...BODY, ['aRest', 3]];

test('the GLSL\'s literals the port repeats are the GLSL\'s (the dither, the parts\' split, the two cuts)', () => {
  const frag = TEETH_GLSL.surf + GARMENT_FRAG;
  assert.ok(frag.includes(TEETH_GLSL_NUMBERS.dither.glsl), 'the dither');
  assert.ok(TEETH_GLSL.surf.includes(TEETH_GLSL_NUMBERS.closeTeeth.glsl), 'the close-up teeth cut where w <= td');
  assert.ok(GARMENT_FRAG.includes(TEETH_GLSL_NUMBERS.strip.glsl), 'the strip cut where w > 0 and w > td');
  assert.ok(TEETH_VERT.includes(TEETH_GLSL_NUMBERS.part.glsl), 'the close-up parts placed where w > 0');
  // (the dither's numbers, as the port uses them, written in the GLSL)
  const g = (v) => String(v).replace(/^0\./, '.');
  assert.ok(TEETH_GLSL_NUMBERS.dither.glsl.includes(`${TEETH_GLSL_NUMBERS.dither.k}*fract(dot(gl_FragCoord.xy,vec2(${TEETH_GLSL_NUMBERS.dither.v.map(g).join(',')})))`));
  // (the lean by class and the tilt from faceTeeth.js's own table: the GLSL's th)
  assert.equal(TOOTH_LEAN.tilt, 0.45);
  for (const row of TOOTH_LEAN.proc) for (const v of row) assert.ok(v === 0 || TEETH_GLSL.vert.includes(String(v)), `the lean ${v} in the GLSL's table`);
});

test('the cross-fade: the strip whole at 0, the teeth whole at 1, between them each pixel one of the two', () => {
  for (let i = 0; i < 100; i++) {
    const td = i / 100;
    assert.equal(teethFadeKeep(0, td, false), true, 'the strip at 0');
    assert.equal(teethFadeKeep(0, td, true), false, 'no unplaced close-up part at 0');
    assert.equal(teethFadeKeep(1, td, false), false, 'the strip gone at 1');
    assert.equal(teethFadeKeep(1, td, true), true, 'the teeth at 1');
    for (const w of [0.1, 0.35, 0.5, 0.8]) assert.notEqual(teethFadeKeep(w, td, false), teethFadeKeep(w, td, true), `w ${w}, td ${td}: one of the two`);
  }
  // (its share by the fade: about w of the pixels the teeth's)
  const share = (w) => Array.from({ length: 1000 }, (_, i) => +teethFadeKeep(w, (i + 0.5) / 1000, true)).reduce((a, b) => a + b) / 1000;
  assert.ok(Math.abs(share(0.3) - 0.3) < 0.01 && Math.abs(share(0.7) - 0.7) < 0.01);
  assert.ok(TC.FADE > 0, 'the fade\'s time: faceTeeth.js TC.FADE (rig.js updateFace moves uTE[33].w by it, both paths)');
});

test('the body\'s material: the close-up teeth placed in the vertex stage, cut by the dither, within 14 outputs and the buffers', () => {
  const body = S.makeOperatorMaterial();
  assert.equal(portOf(body).via, 'tsl:figure');
  const o = compiled(figureMesh(body, BODY));
  assert.ok(o.vs.includes('tsl_tthP') && o.vs.includes('tsl_tthH'), 'the teeth placed before skinning (tslTeeth.js teethPlaceNode)');
  assert.ok(o.fs.includes('52.9829'), 'the dither in the fragment');
  assert.ok(o.outputs <= FIGURE_MAX, `${o.outputs} vertex outputs (kept to ${FIGURE_MAX})`);
  for (const st of ['vertex', 'fragment']) assert.ok(o.ub[st] <= GPU_RULES.limits.uniformBuffersPerStage, `${o.ub[st]} uniform buffers in its ${st} stage`);
  assert.ok(!o.errors.some((e) => /error/i.test(e)), o.errors.join('\n'));
  // (the old meshes without aUV: nothing placed, still built)
  const old = compiled(figureMesh(S.makeOperatorMaterial(), [['aId', 1], ['aG', 2], ['aAO', 1]]));
  assert.ok(!old.vs.includes('tsl_tthH'), 'no aUV: no teeth to place');
});

test('the ICT head and his kit: the fade\'s cut, no placing (the ICT head\'s own uTE all 0), no buffer added to the head', () => {
  const body = S.makeOperatorMaterial();
  const head = compiled(figureMesh(S.makeOperatorHeadMaterial(body), HEAD));
  assert.ok(!head.vs.includes('tsl_tthH'), 'the ICT head: no close-up teeth placed');
  assert.ok(head.fs.includes('52.9829'), 'the ICT head: the same cut (a close-up part never drawn where the teeth do not show)');
  assert.ok(head.outputs <= FIGURE_MAX, `ICT head: ${head.outputs} vertex outputs`);
  // (test/scarGpu.test.js keeps the head's fragment to 5 buffers: the fade is one vec4 in the object group)
  assert.ok(head.ub.fragment <= 5, `the head's fragment: ${head.ub.fragment} uniform buffers`);
  const kit = compiled(figureMesh(S.makeOperatorKitMaterial(body), BODY));
  assert.ok(!kit.vs.includes('tsl_tthH'), 'his kit: none');
});

test('the port is wired where the doc says (tslMaterials.js figureSurface and the vertex stage\'s hook)', () => {
  const M = src('src/render/tslMaterials.js');
  assert.match(M, /teethFadeNode\(\{ vId, vUV \}\)/);
  assert.match(M, /teethPlaceNode\(f\.teeth\)/);
  assert.match(M, /teethCloseSurface\(TT, vUV\)/);
  const P = src('src/files/rules/gpuPath.json');
  assert.ok(P.includes('WP-GPUTEETH2'), 'gpuPath.json notPorted says what is ported');
});
