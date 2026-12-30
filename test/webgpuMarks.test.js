// The marks on the WebGPU path (WP-GPUMARKS, FEAT-368, FEAT-379; docs/engine/rendering/renderer-core.md "The WebGPU path"): the
// face's scars and moles (operator/faceMakeup.js mkScars, drawn on WebGL only till now) in render/tslFace.js faceSurface, and the
// arms' own veins and the jugular (operator/skinShader.js skinDetail's armVeins) in render/tslBody.js skinVeinsNode, each
// compiled to WGSL in node on the figure's own materials; the inputs that drive them the WebGL program's (the uMK slots from
// MK_SCAR as sim/faceScars.js snapScars fills them; uSkL, uVn, uSkM, uSkR read from the material's userData.U each draw); the
// GLSL's own literals the ports repeat held to its text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES } from '../src/render/gpuPath.js';
import { portOf, nodeMaterialFor } from '../src/render/tslMaterials.js';
import { FACE_GLSL_NUMBERS } from '../src/render/tslFace.js';
import { VEIN_GLSL } from '../src/render/tslBody.js';
import { pbrContext } from '../src/render/pbr.js';
import { MK_N, MK_SCAR } from '../src/sim/faceMakeup.js';
import { SCAR_MAX, snapScars, molesAsScars, normalizeFaceMoles } from '../src/sim/faceScars.js';

// The offline compiler (as test/webgpuHead.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
/** The material's draw on the WebGPU path: its node material, the WGSL, its uniforms updated as for a draw, any console errors. */
function onWebGPU(m, geo) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  try {
    const n = nodeMaterialFor(m, ENV) ?? m;
    const obj = new THREE.Mesh(geo, n);
    SCENE.add(obj);
    try {
      const b = new W.WGSLNodeBuilder(obj, R);
      Object.assign(b, { scene: SCENE, camera: CAM, material: n, environmentNode: null, fogNode: null });
      b.lightsNode = R.lighting.getNode(SCENE, CAM);
      b.lightsNode.setLights([LIGHT, HEMI]);
      b.build();
      const fr = new W.NodeFrame();
      Object.assign(fr, { material: n, object: obj, camera: CAM, scene: SCENE, renderer: R });
      // (a frame and a render of its own each time: the render-scoped updates, the arrays' onUpdate, run once a render)
      const update = () => {
        fr.frameId = (fr.frameId ?? 0) + 1;
        fr.renderId = (fr.renderId ?? 0) + 1;
        for (const u of [...b.updateBeforeNodes, ...b.updateNodes]) {
          fr.updateMap = new WeakMap();
          fr.updateNode(u);
        }
      };
      update();
      return { via: portOf(m).via, n, b, fs: b.fragmentShader, errors, update };
    } finally {
      SCENE.remove(obj);
    }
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
/** The vec4 uniforms of a built draw whose value is v (each component within 1e-6). */
const uniformsWith = (o, v) =>
  [...o.b.updateNodes, ...o.b.updateBeforeNodes].filter((u) => u.value?.isVector4 && u.value.toArray().every((x, i) => Math.abs(x - v[i]) < 1e-6));

test('the face\'s scars and moles: compiled on the ICT head\'s material (the loop over the uMK slots from MK_SCAR), no errors', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const head = makeOperatorHeadMaterial(makeOperatorMaterial());
  const h = onWebGPU(head, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]]));
  assert.equal(h.via, 'tsl:figure');
  assert.deepEqual(h.errors, []);
  for (const mark of ['tsl_scar', 'tsl_scarC', 'tsl_spot']) assert.match(h.fs, new RegExp(mark), mark);
  // (WP-GPUVEINS: the jugular on the head's neck as on WebGL, the head's program being the body's; the arms' and hands'
  // networks not compiled in: the ICT head (aG.x 3.25) never reaches them)
  assert.match(h.fs, /tsl_jugular/);
  for (const no of ['tsl_skinVeins', 'tsl_armVeins0', 'tsl_armVeins1', 'tsl_handVeins0']) assert.doesNotMatch(h.fs, new RegExp(no), no);
});

test('the scars\' inputs: the slots snapScars fills (a scar, then a mole as a point) are the ones the port reads, from the WebGL uniform\'s value', async () => {
  assert.ok(MK_SCAR + SCAR_MAX * 3 <= MK_N, 'the scars\' slots within the uniform');
  // a head at rest: three skin vertices in a row on the face's front
  const H = new Float32Array([-0.01, 0, 0.09, 0, 0, 0.09, 0.01, 0, 0.09, 0.02, -0.03, 0.08]);
  const A = new Float32Array(MK_N * 4);
  const moles = molesAsScars(normalizeFaceMoles([{ x: 0.02, y: -0.03, r: 0.002, dark: 0.6, raise: 0.5 }]));
  const k = snapScars([{ x: 0, y: 0, len: 0.02, w: 0.002, rot: 0, age: 0.3 }, ...moles], H, 4, A, MK_SCAR, 0.004);
  assert.equal(k, 2);
  const slot = (i) => [...A.slice((MK_SCAR + i) * 4, (MK_SCAR + i + 1) * 4)];
  assert.ok(Math.abs(slot(0)[3] - 0.002) < 1e-6, 'a scar\'s width in its first slot\'s w');
  assert.ok(Math.abs(slot(1)[3] - 0.3) < 1e-6, 'its age in the second\'s');
  assert.ok(slot(4)[3] > 1, 'a mole: its age slot 1 + dark (the port\'s C.w > 1)');
  assert.ok(Math.abs(slot(5)[3] - 0.5) < 1e-6, 'its raise in the third slot\'s w (the port\'s B.w)');
  assert.equal(slot(6)[3], 0, 'the next empty: the loop\'s end');
  // the head's draw on the WebGPU path: its one array (uFX, uTD, uMK in one buffer; WP-WGPU3F: the weather's rows after them, render/tslWeather.js
  // weatherRows, its at by name) carries those slots from the WebGL uniform's value
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const head = makeOperatorHeadMaterial(makeOperatorMaterial());
  head.userData.U.uMK.value = A;
  const h = onWebGPU(head, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]]));
  const arr = [...h.b.updateNodes, ...h.b.updateBeforeNodes].find((u) => (Array.isArray(u.at) && u.at.length === 3) || u.at?.uMK != null);
  assert.ok(arr, 'the head\'s array of arrays');
  const oMK = Array.isArray(arr.at) ? arr.at[2] : arr.at.uMK;
  for (const i of [0, 1, 2, 3, 4, 5]) {
    const v = arr.array[oMK + MK_SCAR + i].toArray();
    v.forEach((x, j) => assert.ok(Math.abs(x - slot(i)[j]) < 1e-6, `slot ${i}.${j}`));
  }
  // and the port reads them where snapScars put them
  const src = read('src/render/tslFace.js');
  assert.match(src, /\['uMK', U\.uMK, MK_N\]/);
  assert.match(src, /MK\.element\(i\.mul\(3\)\.add\(MK_SCAR\)\)/);
  assert.match(src, /MK\.element\(i\.mul\(3\)\.add\(MK_SCAR \+ 1\)\), B = MK\.element\(i\.mul\(3\)\.add\(MK_SCAR \+ 2\)\)/);
  // the same rules file as the GLSL (sim/faceScars.js FACE_SCARS), the GLSL's own shapes held to its text
  assert.ok(src.includes("from '../sim/faceScars.js'"));
  const { MK_FN } = await import('../src/operator/faceMakeup.js');
  for (const k2 of ['scarWidth', 'scarCore', 'scarCover']) assert.ok(MK_FN.includes(FACE_GLSL_NUMBERS[k2].glsl), k2);
});

test('the arms\' own veins and the jugular: compiled on the body\'s material, reading uSkL, uVn, uSkM from the WebGL material each draw', async () => {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const body = makeOperatorMaterial();
  const U = body.userData.U;
  for (const k of ['uSkL', 'uVn', 'uSkM', 'uSkR']) assert.ok(U[k], k);
  U.uSkL.value = [0.61, 0.13, 0.07, 0];
  U.uVn.value = [0.27, 0.33, 0.39, 0.45];
  const o = onWebGPU(body, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1]]));
  assert.equal(o.via, 'tsl:figure');
  assert.deepEqual(o.errors, []);
  for (const mark of ['tsl_skinVeins', 'tsl_armVeins0', 'tsl_armVeins1', 'tsl_jugular', 'atan2']) assert.match(o.fs, new RegExp(mark), mark);
  assert.ok(uniformsWith(o, [0.61, 0.13, 0.07, 0]).length >= 1, 'uSkL sent from the material');
  assert.ok(uniformsWith(o, [0.27, 0.33, 0.39, 0.45]).length >= 1, 'uVn sent from the material');
  // a change on the WebGL side followed at the next draw (the same code drives both paths: operator/sculptLayers.js applySkin)
  U.uVn.value = [0.9, 0.8, 0.7, 0.6];
  o.update();
  assert.ok(uniformsWith(o, [0.9, 0.8, 0.7, 0.6]).length >= 1, 'uVn followed');
});

test('the WebGPU head\'s jugular (WP-GPUVEINS, 671): on the ICT head\'s material as WebGL draws it, by the body\'s uSkL and the neck\'s strain, its relief in both normals', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const body = makeOperatorMaterial();
  const head = makeOperatorHeadMaterial(body);
  // (the head's uniforms are the body's: one write drives both, at the same rungs, operator/sculptLayers.js applySkin)
  for (const k of ['uSkL', 'uVn', 'uSkM', 'uSkR']) assert.equal(head.userData.U[k], body.userData.U[k], k);
  body.userData.U.uSkL.value = [0.57, 0.11, 0.05, 0];
  body.userData.U.uVn.value = [0.21, 0.23, 0.29, 0.31];
  const h = onWebGPU(head, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]]));
  assert.equal(h.via, 'tsl:figure');
  assert.deepEqual(h.errors, []);
  assert.match(h.fs, /tsl_jugular/);
  assert.ok(uniformsWith(h, [0.57, 0.11, 0.05, 0]).length >= 1, 'uSkL sent from the material');
  assert.ok(uniformsWith(h, [0.21, 0.23, 0.29, 0.31]).length >= 1, 'uVn sent from the material');
  // the port's head branch: the veins (head: the jugular alone, by uVn.z: skinDetail's vS off the arms and hands) before the marks,
  // their heights into the red's normal (rh) as the GLSL's sh and shM; the relief's lines of the head's region as bodyRelief's range
  const M = read('src/render/tslMaterials.js'), T = read('src/render/tslBody.js');
  const hb = M.slice(M.indexOf('if (FU && m.userData.head) {'), M.indexOf('} else {', M.indexOf('if (FU && m.userData.head) {')));
  assert.ok(hb.includes('skinVeinsNode(') && hb.includes('head: true'), 'the head\'s veins');
  assert.ok(hb.indexOf('skinVeinsNode(') < hb.indexOf('skinMarksNode('), 'veins before the tendons, age and scars, as the GLSL');
  assert.ok(hb.includes('skinReliefNode(HEAD_RELIEF') && /rh = vh \? vh\.add\(M\.hr/.test(hb), 'the relief, and the heights into n0');
  assert.match(M, /const HEAD_RELIEF = RELIEF_FEATURES\.filter\(\(f\) => Math\.abs\(3\.25 - f\.region\) < 0\.5\);/);
  assert.ok(T.includes('const vS = head ? Vn.z :'), 'the neck\'s strain');
  assert.ok(!/\bnormalView\b/.test(M.replace(/surfaceNormalView|normalViewGeometry/g, '')), 'no normalView: the normal from surfaceNormalView()');
  // the WebGL program draws the jugular on the head's part (aG.x 2.5..3.5) with the same numbers (VEIN_GLSL, below)
  const S = read('src/operator/skinShader.js');
  assert.ok(S.includes('else if(rg<.5||(rg>2.5&&rg<3.5)){vec3 h=headL(p);'), 'WebGL: the jugular on the head\'s part');
});

test('the veins\' numbers: the GLSL\'s own shapes the port repeats are in operator/skinShader.js as written', () => {
  const src = read('src/operator/skinShader.js');
  for (const s of VEIN_GLSL) assert.ok(src.includes(s), s);
  const port = read('src/render/tslBody.js');
  // (the frames the GLSL's constants are made of: the same VEIN_FRAMES, the head's frame, the bump's factor)
  for (const s of ['VEIN_FRAMES', 'SC.P.H', 'RELIEF_BUMP']) assert.ok(port.includes(s), s);
});

test('the rules: the scars, moles and the arms\' veins listed as ported, no longer as left', () => {
  const ported = JSON.stringify(GPU_RULES.ported), left = JSON.stringify(GPU_RULES.notPorted);
  for (const s of ['the face\'s scars and moles', 'the arms\' own veins', 'skinVeinsNode']) assert.ok(ported.includes(s), `ported: ${s}`);
  assert.ok(!left.includes('the scars and moles on the face'), 'the face\'s scars no longer left');
  assert.ok(!left.includes('weave, veins, scars'), 'the veins no longer left as a whole');
  // (the body's scars and bruises ported since: WP-GPUMARKS2, test/webgpuMarks2.test.js)
  assert.ok(!left.includes('the body\'s scars and bruises'), 'the body\'s scars no longer left (WP-GPUMARKS2)');
});
