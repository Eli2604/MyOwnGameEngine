// WP-GPUNECKHAIR (round 302, FEAT-351, FEAT-346): the neck's shading and the hair's self-shadow map on the WebGPU path, and a
// lighter figure program. (1) operator/neckShade.js's vertex stage (the sculpted head's neck moved, the trapezius) ported before
// skinning (render/tslBody.js neckMoveNode); (2) the hair's deep opacity map's two passes on WebGPU (render/tslHairDom.js) and its
// read in the hair cards' TSL (render/tslLook.js hairCardNode); (3) what of NECK2's creases and SKIN7's table row is smooth across
// a triangle worked out in the vertex stage on both paths (NECK_CREASE_VERT, A6_VERT; tslBody.js neckCreaseAmps, tslSkin.js
// curvRow), packed into the figure's own varyings on WebGPU (no vertex output of its own).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { output, velocity, normalView, packNormalToRGB, metalness, roughness, vec2 } from 'three/tsl';

const ctxP = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctxP }) };

const { nodeMaterialFor } = await import('../src/render/tslMaterials.js');
const { withSkinOutput } = await import('../src/render/tslSkinSSS.js');
const S = await import('../src/operator/shader.js');
const { NECK_TURN, neckCrease, neckCreaseAmps, neckCreaseAt } = await import('../src/sim/neckTurn.js');
const NS = await import('../src/operator/neckShade.js');
const { GARMENT_VERT, GARMENT_FRAG_FN, GARMENT_FRAG_DECL, GARMENT_VERT_DECL } = await import('../src/operator/garment.js');
const A6 = await import('../src/operator/skinA6.js');
const { DOM, DOM_U, hairDomCaster, HairOpacityMap, hairDomGpu } = await import('../src/render/hairOpacity.js');
const { hairDomNodes } = await import('../src/render/tslHairDom.js');
const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
const { hairCardDepth } = await import('../src/render/cardShadows.js');
const { QUALITY_PRESETS } = await import('../src/render/quality.js');
import SKIN from '../src/files/rules/skin.json' with { type: 'json' };
import COMPILE from '../src/files/rules/shaderCompile.json' with { type: 'json' };

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** The figure's limit (test/gpuVaryings.test.js FIGURE_MAX: WebGPU's 16 less two kept free). */
const FIGURE_MAX = 14;

// The offline WGSL compiler as test/gpuVaryings.test.js has it: the scene pass's MRT (the velocity, the normal, the skin's outputs).
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const TARGET = new THREE.RenderTarget(1, 1, { count: 5 });
R.getRenderTarget = () => TARGET;
R.setMRT(withSkinOutput({ output, velocity, normal: packNormalToRGB(normalView), metalrough: vec2(metalness, roughness) }));
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight(), HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);

/** obj with node material n (or its classic material converted) compiled to WGSL → { vs, fs, outputs, errors }. */
function compiled(obj, n = null, camera = CAM) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  const m = obj.material;
  n ??= nodeMaterialFor(m, {});
  obj.material = n;
  SCENE.add(obj);
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = camera;
    b.material = n;
    b.lightsNode = R.lighting.getNode(SCENE, camera);
    b.lightsNode.setLights([LIGHT, HEMI]); // (the renderer sets them per render; the builder alone has none)
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    const vs = b.vertexShader;
    const st = vs.match(/struct VaryingsStruct \{([\s\S]*?)\n\}/)?.[1] ?? '';
    const outputs = [...st.matchAll(/@location\(\s*(\d+)\s*\)/g)].length;
    return { vs, fs: b.fragmentShader, outputs, errors, main: vs.slice(vs.search(/fn\s+main\s*\(/)) };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
    obj.material = m;
  }
}

/** A box with the figure's attributes, skinned (as gpuVaryings.test.js figureMesh). */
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
const f6 = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};

/* ------------------------------------------------------------- the split, in JS ------------------------------------------------------------- */

test('the creases split: the vertex stage\'s share and the lines per pixel are neckCrease at the same point', () => {
  let worst = 0, seen = 0;
  for (let i = 0; i < 4000; i++) {
    const x = Math.sin(i * 12.9898) * 0.075, y = -0.2 + ((i * 0.618) % 1) * 0.2, z = Math.cos(i * 4.1414) * 0.075;
    const N = { yaw: Math.sin(i * 1.7), pitch: Math.cos(i * 2.3), roll: Math.sin(i * 0.9) };
    const a = neckCrease(x, y, z, N), b = neckCreaseAt(neckCreaseAmps(x, y, z, N));
    worst = Math.max(worst, Math.abs(a.dark - b.dark), Math.abs(a.depth - b.depth) * 1000);
    if (a.dark > 0.01) seen++;
  }
  assert.ok(worst < 1e-12, `the same: ${worst}`);
  assert.ok(seen > 50, `some creases in the sample: ${seen}`);
  // the lines' phase affine in y and z on a side (exact between the vertices); the band and windows smooth (over a cm or more)
  const N = { yaw: 0.8, pitch: 0, roll: 0.3 };
  const p0 = neckCreaseAmps(0.04, -0.1, 0.01, N), p1 = neckCreaseAmps(0.05, -0.11, 0.02, N), pm = neckCreaseAmps(0.045, -0.105, 0.015, N);
  assert.ok(Math.abs(pm[1] - (p0[1] + p1[1]) / 2) < 1e-12 && Math.abs(pm[3] - (p0[3] + p1[3]) / 2) < 1e-12);
  const C = NECK_TURN.shade.crease;
  assert.ok(C.fade >= 0.01 && C.fold.xFade >= 0.01 && C.zFade >= 0.01 && C.chin.x >= 0.03 && C.nape.x >= 0.03, 'the vertex stage\'s factors smooth over a cm or more');
});

/* ------------------------------------------------------------------ the GLSL ------------------------------------------------------------------ */

test('WebGL: the creases\' smooth share and the skin table\'s row in the vertex stage, the fragment shorter, the look the same maths', () => {
  // the vertex stage: after the neck's drives (NECK_VERT_PRE's nkN), the bind place's head-local frame, into vNk
  assert.ok(GARMENT_VERT.includes(NS.NECK_CREASE_VERT));
  assert.ok(GARMENT_VERT_DECL.includes(NS.NECK_VARYING) && GARMENT_FRAG_DECL.includes(NS.NECK_VARYING));
  assert.match(NS.NECK_CREASE_VERT, /vNk=vec4\(0\.\);if\(nkOn\)/);
  assert.match(NS.NECK_CREASE_VERT, /aG\.x>3\.1&&aG\.x<3\.5\?aRest:position/, 'the bind place: the ICT head\'s rest, as vObj');
  // the fragment: the lines only, no headL, no drive unpacked, no window
  assert.ok(GARMENT_FRAG_FN.includes(NS.NECK_CREASE_GLSL));
  assert.ok(!/headL|floor\(uFE|smoothstep/.test(NS.NECK_CREASE_GLSL), NS.NECK_CREASE_GLSL);
  assert.match(NS.NECK_CREASE_GLSL, /cos\(vNk\.y\*/);
  // the numbers: the rules' (neckTurn.json shade.crease)
  const F = NECK_TURN.shade.crease.fold;
  assert.ok(NS.NECK_CREASE_GLSL.includes(f6(F.freq * 2 * Math.PI)) && NS.NECK_CREASE_VERT.includes(`smoothstep(${f6(F.in)},`));
  assert.ok(NS.NECK_GLSL_SIZE.fragment < 400 && NS.NECK_GLSL_SIZE.crease > 400, JSON.stringify(NS.NECK_GLSL_SIZE));
  // SKIN7's table row: once a vertex, not in each light's a6PreInt
  assert.ok(A6.A6_VERT.includes(A6.a6CurvRow('aCurv.x', `uA6.z>.5?0.:${SKIN.preIntegrated.noSss}.`)));
  assert.ok(!A6.A6_FRAG_FN.includes('vCurv.x>0.') && A6.A6_FRAG_FN.includes(',vCurv.x),0.)'));
  const P = SKIN.preIntegrated;
  assert.ok(Math.abs(+A6.A6_CURV0 - ((P.fallback / P.cMax) * ((P.height - 1) / P.height) + 0.5 / P.height)) < 1e-6, 'the kit\'s: the fallback\'s row');
  // the figure's ceilings lowered to the new size (test/figureCompile.test.js measures it); since
  // raised, each by a dated note in shaderCompile.json (WP-SKINMAPS, WP-EYES2, WP-FACELIGHT, 2026-12-31): no higher than those
  assert.ok(COMPILE.figure.maxFragmentChars <= 99200 && COMPILE.figure.maxInlined <= 168000);
});

/* ------------------------------------------------------------------ the TSL figure ------------------------------------------------------------------ */

test('WebGPU: the figure moves the neck before skinning, its creases\' share in the vertex stage, within 14 outputs', () => {
  const body = S.makeOperatorMaterial();
  const o = compiled(figureMesh(body, BODY));
  assert.deepEqual(o.errors.filter((e) => /error|invalid/i.test(e)), []);
  assert.ok(o.outputs <= FIGURE_MAX, `${o.outputs} vertex outputs`);
  // (1) the neck moved: the sculpted head's (tsl_nkF, its normal by the slope) and the trapezius (its centre from the rules)
  const T = NECK_TURN.shade.trapezius;
  assert.ok(o.vs.includes('fn tsl_nkF') && o.main.includes('tsl_nkG') && o.main.includes(String(T.c[1])), 'the neck\'s moves in the vertex stage');
  const iMove = o.main.indexOf('tsl_nkDP'), iSkin = o.main.search(/skinWeight\.x \*/); // (the skinning's use, not main's inputs)
  assert.ok(iMove >= 0 && iMove < iSkin, `the move (${iMove}) before the skinning (${iSkin})`);
  assert.match(o.main, /varyings\.positionLocal = \( varyings\.positionLocal \+ tsl_nkDP \)/, 'put on the position outside the branches');
  // (3) the creases' windows in the vertex stage, not the fragment; the lines' frequency in the fragment
  const F = NECK_TURN.shade.crease.fold;
  assert.ok(o.main.includes(`smoothstep( ${F.in}, `), 'the fold\'s window at the vertex');
  assert.ok(!o.fs.includes(`smoothstep( ${F.in}, `), 'not in the fragment');
  assert.ok(o.fs.includes(String(F.freq * 2 * Math.PI).slice(0, 8)), 'the lines per pixel');
  // SKIN7's row: worked out at the vertex (the table's height), read as it is in each light
  const P = SKIN.preIntegrated, k = String((P.height - 1) / P.height);
  assert.ok(o.main.includes(k) && !o.fs.includes(k), 'the table\'s row at the vertex');
  // the ICT head's material: the same, within the same
  const h = compiled(figureMesh(S.makeOperatorHeadMaterial(body), HEAD));
  assert.ok(h.outputs <= FIGURE_MAX, `ICT head: ${h.outputs} vertex outputs`);
  assert.ok(h.main.includes(`smoothstep( ${F.in}, `) && h.fs.includes(String(F.freq * 2 * Math.PI).slice(0, 8)), 'the head\'s creases split too');
});

test('the port\'s source: the neck\'s move from the material\'s uFE, the base normals never normalView, the packing in vG and vObj', () => {
  const M = src('src/render/tslMaterials.js'), B = src('src/render/tslBody.js');
  // (WP-GPUTEETH2: the neck's move and the close-up teeth's placing share the vertex hook)
  assert.match(M, /const nk = m\.userData\?\.U\?\.uFE \? neckMoveNode\(arr4\('userData\.U\.uFE\.value'\)\) : null;/);
  assert.match(M, /withMouthLight\(n, nk \|\| tp \? \(\) => \(nk\?\.\(\), tp\?\.\(\)\) : null\)/);
  assert.match(M, /varying\(vec4\(g, nk\.x, nk\.y\)\)/);
  assert.match(M, /varying\(vec4\(rest, nk\.z\)\)/);
  assert.ok(M.includes('neckCreaseNode(NK.FE, vNk)'));
  const move = B.slice(B.indexOf('export function neckMoveNode'), B.indexOf("}, 'void');", B.indexOf('export function neckMoveNode')));
  assert.ok(!/normalView\b/.test(move) && /normalLocal\.assign\(nN\)/.test(move) && /positionLocal\.addAssign\(dP\)/.test(move));
  for (const k of ['NS.e', 'NTR.roll', 'NTR.stretch', 'NTR.yaw', 'NTR.up', 'NM.out', 'NH.bunch', 'NT.in']) assert.ok(B.includes(k), k);
});

/* ------------------------------------------------------------------ the hair's map ------------------------------------------------------------------ */

function hairMesh() {
  const hm = hairCardMaterial();
  const geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const k = geo.attributes.position.count;
  for (const [nm, s] of [['aCard', 4], ['aSide', 3], ['aLay', 4], ['aRoot', 3], ['aTip', 3]]) geo.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(k * s), s));
  const mesh = new THREE.Mesh(geo, hm);
  mesh.customDepthMaterial = hairCardDepth(hm.userData.hair);
  return mesh;
}

test('WebGPU: the hair cards read the deep opacity map (the sun\'s light through the hair in front), one output as before', () => {
  const o = compiled(hairMesh());
  assert.deepEqual(o.errors.filter((e) => /error|invalid/i.test(e)), []);
  assert.ok(o.outputs <= 16, `${o.outputs} vertex outputs`);
  assert.ok(o.fs.includes('tsl_hcDomO') && o.fs.includes('tsl_hcDomW') && o.fs.includes('tsl_hcStrandSh'));
  assert.ok(o.fs.includes('0.9995'), 'only the sun\'s light (its way within the cone)');
  const L = src('src/render/tslLook.js');
  assert.ok(L.includes("varying(vec4(R(DOM_U.uHcDomMat, 'mat4').mul(vec4(positionWorld, 1)).xyz, attribute('aCard', 'vec4').z))"), 'its place in the map with the card\'s id: one varying');
  assert.ok(L.includes('vec2(cD.x, float(1).sub(cD.y))'), 'WebGPU\'s rows from the top');
});

test('WebGPU: the map\'s two passes as node materials, the first depth then the opacity summed', () => {
  assert.equal(hairDomGpu(), hairDomNodes, 'registered when the path\'s node materials load');
  const mesh = hairMesh();
  const s = hairDomNodes(mesh);
  assert.ok(s && s.first.isNodeMaterial && s.sum.isNodeMaterial);
  assert.equal(hairDomNodes(mesh), s, 'one pair a depth material');
  assert.deepEqual([s.first.colorWrite, s.first.depthWrite, s.first.depthTest, s.first.blending], [false, true, true, THREE.NoBlending]);
  assert.deepEqual([s.sum.depthWrite, s.sum.depthTest, s.sum.blending, s.sum.blendEquation, s.sum.blendEquationAlpha], [false, false, THREE.CustomBlending, THREE.AddEquation, THREE.MinEquation]);
  const ortho = new THREE.OrthographicCamera();
  const a = compiled(new THREE.Mesh(mesh.geometry, s.first), s.first, ortho);
  s.setFirst(new THREE.RenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4) }).depthTexture);
  const b = compiled(new THREE.Mesh(mesh.geometry, s.sum), s.sum, ortho);
  for (const [k, o] of [['first', a], ['sum', b]]) assert.deepEqual(o.errors.filter((e) => /error|invalid/i.test(e)), [], k);
  assert.ok(a.fs.includes(String(DOM.minOpacity)) && b.fs.includes(String(DOM.flyOpacity)));
  assert.match(b.fs, /textureLoad\(/, 'the first depth by its texel');
});

test('the map drawn on a WebGPU renderer: the near hair twice with its node materials, the matrix in WebGPU\'s clip space', async () => {
  const S2 = new THREE.Scene();
  const mesh = hairMesh();
  mesh.position.set(0, 1.6, 0);
  S2.add(hairDomCaster(mesh));
  S2.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
  cam.position.set(0, 1.6, 1);
  let target = null;
  const calls = [];
  const r = {
    isWebGPURenderer: true,
    coordinateSystem: THREE.WebGPUCoordinateSystem,
    autoClear: true,
    getRenderTarget: () => target,
    setRenderTarget: (t) => void (target = t),
    getClearAlpha: () => 1,
    getClearColor: (c) => c.set(0x000000),
    setClearColor() {},
    clear() {},
    render: (o, c) => calls.push([o.material, target, c]),
    compileAsync: () => Promise.resolve(),
  };
  const M = new HairOpacityMap();
  const tier = QUALITY_PRESETS.high.cascades.dom;
  const sunDir = new THREE.Vector3(0.2, 1, 0.3).normalize();
  assert.equal(M.update(r, { scene: S2, camera: cam, sunDir, tier }), false, 'off while its first pass compiles');
  await new Promise((res) => setTimeout(res, 10));
  calls.length = 0;
  const own = mesh.material;
  assert.equal(M.update(r, { scene: S2, camera: cam, sunDir, tier }), true);
  const s = hairDomNodes(mesh);
  assert.deepEqual(calls.map((c) => c[0]), [s.first, s.sum], 'the first depth, then the opacity');
  assert.deepEqual(calls.map((c) => c[1]), [M.first, M.map]);
  assert.ok(M.first.isRenderTarget && !M.first.isWebGLRenderTarget, 'three\'s plain targets on this path');
  assert.equal(mesh.material, own, 'its own material put back');
  assert.equal(DOM_U.uHcDomMap.value, M.map.texture);
  assert.equal(DOM_U.uHcDom.value.x, 1);
  // (the hair's middle in the middle of the map, z 0..1 as WebGPU's projection gives it)
  const c = new THREE.Vector3(0, 1.6, 0).applyMatrix4(DOM_U.uHcDomMat.value);
  assert.ok(Math.abs(c.x - 0.5) < 1e-6 && Math.abs(c.y - 0.5) < 1e-6 && Math.abs(c.z - 0.5) < 1e-6, c.toArray().join());
  const near = new THREE.Vector3(0, 1.6, 0).addScaledVector(sunDir, 0.1).applyMatrix4(DOM_U.uHcDomMat.value);
  assert.ok(near.z < 0.5, 'nearer the sun: less deep');
  M.dispose();
  assert.equal(DOM_U.uHcDom.value.x, 0);
});

test('the views draw the map on both paths', () => {
  assert.ok(!/!this\.webgpu\) this\.hairDomFor/.test(src('src/render/stage.js')) && src('src/render/stage.js').includes('    this.hairDomFor(scene, camera);'));
  assert.ok(src('src/render/view.js').includes('const domOn = !!CT?.dom?.on'));
});
