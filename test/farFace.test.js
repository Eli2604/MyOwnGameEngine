// The far-face bake on the figure (FEAT-337, AAA A5, WP-FARFACE): each person's far rung (operator/ictFar.js) draws his own
// face's picture (operator/farFace.js: his ICT head as the far rung has it, from the front, his features at his landmarks), read
// by the far head's material (shader.js makeOperatorFarHeadMaterial) on WebGL and WebGPU. A bake per face (identical faces
// share one), drawn a chunk of triangles a step off the frame's critical path; one program for every figure's far head.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as WG from 'three/webgpu';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { BI, OperatorFigure } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, ictShape, ictCoeffs } from '../src/operator/ictHead.js';
import { loadIctFar, ictFarRest, ictFarRelease } from '../src/operator/ictFar.js';
import { farFaceFor, farFaceRelease, farFaceKey, farFaces, pumpFarFaces, finishFarFaces, resetFarFaces, faceRaster, faceRasterNow, faceMarks, FAR_FACE, FAR_FACE_TEX } from '../src/operator/farFace.js';
import { makeOperatorMaterial, makeOperatorHeadMaterial, makeOperatorFarHeadMaterial } from '../src/operator/shader.js';
import { bakeFarFace } from '../scripts/farFaceBake.mjs';
import { portOf, nodeMaterialFor } from '../src/render/tslMaterials.js';
import { pbrContext } from '../src/render/pbr.js';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const RT = FAR_FACE.runtime;
const px = (tex, x, y) => {
  const s = tex.image.width, d = tex.image.data;
  return Array.from(d.subarray((y * s + x) * 4, (y * s + x) * 4 + 4));
};
/** The pixel of head-local (x, y) in the picture's window. */
const at = (tex, x, y) => {
  const [x0, x1, y0, y1] = FAR_FACE.box, s = tex.image.width;
  return px(tex, Math.min(s - 1, Math.floor(((x - x0) / (x1 - x0)) * s)), Math.min(s - 1, Math.floor(((y1 - y) / (y1 - y0)) * s)));
};

test('a bake per person: two faces two pictures, the same face (on another body) one; drawn in steps; freed with its last wearer', async () => {
  resetFarFaces();
  const F = await loadIctFar();
  const b1 = new Float32Array(30), b2 = new Float32Array(30);
  const A = ictFarRest(F, D, { BI, bodyPos: b1, face: { chin: 0.8, jaw: 0.6, noseLength: 0.5 }, cap: true });
  const B = ictFarRest(F, D, { BI, bodyPos: b1, face: { chin: -0.6, faceWidth: -0.5 }, cap: true });
  const A2 = ictFarRest(F, D, { BI, bodyPos: b2, face: { chin: 0.8, jaw: 0.6, noseLength: 0.5 }, cap: true });
  assert.notEqual(A2, A, 'another body: another far head');
  assert.equal(A2.faceKey, A.faceKey, 'the same face: the same bake key');
  assert.notEqual(B.faceKey, A.faceKey);
  const ea = farFaceFor(farFaceKey(A.faceKey), A.faceSrc), eb = farFaceFor(farFaceKey(B.faceKey), B.faceSrc), ea2 = farFaceFor(farFaceKey(A2.faceKey), A2.faceSrc);
  assert.equal(ea2, ea, 'identical faces share one bake');
  assert.notEqual(eb, ea);
  assert.equal(farFaces().size, 2);
  assert.equal(ea.tex, FAR_FACE_TEX, 'no picture before it is drawn');
  // (the same frame pumped twice: once)
  pumpFarFaces(RT.msPerFrame, 1001);
  const s1 = ea.steps + eb.steps;
  pumpFarFaces(RT.msPerFrame, 1001);
  assert.equal(ea.steps + eb.steps, s1, 'once a frame');
  finishFarFaces();
  assert.ok(ea.ready && eb.ready);
  assert.ok(ea.steps > 1, `drawn in steps of ${RT.chunk} triangles (${ea.steps})`);
  console.log(`# a bake: ${ea.ms.toFixed(1)} ms in ${ea.steps} steps (the longest ${ea.maxStep.toFixed(2)} ms; the second face's ${eb.ms.toFixed(1)} ms, its longest step ${eb.maxStep.toFixed(2)} ms)`);
  assert.ok(ea.cover > 0.4 && ea.cover < 0.95, `the face fills the picture (${ea.cover})`);
  // the pictures: his skin a ratio of 1 (128), his lips redder than the skin, his brows darker; two faces differ
  const M = faceMarks(D, ictShape(D, ictCoeffs(D, { chin: 0.8, jaw: 0.6, noseLength: 0.5 })));
  const lip = at(ea.tex, M.mouth[0], M.mouth[1] + 0.003), brow = at(ea.tex, M.brows[0][0], M.brows[0][1] + FAR_FACE.brows.lift);
  assert.ok(lip[3] > 200 && lip[1] < 110 && lip[0] > lip[1], `the lips: ${lip}`);
  assert.ok(brow[3] > 200 && brow[0] < 60 && brow[1] < 60, `the brows: ${brow}`);
  const cheek = at(ea.tex, 0.045, -0.02);
  assert.ok(cheek[3] > 200 && cheek.slice(0, 3).every((v) => Math.abs(v - 128) <= 2), `the cheek his own skin (ratio 1): ${cheek}`);
  let diff = 0;
  for (let i = 0; i < ea.tex.image.data.length; i++) diff += ea.tex.image.data[i] !== eb.tex.image.data[i];
  assert.ok(diff > 100, `two faces, two pictures (${diff} bytes differ)`);
  // his brows' colour: another bake
  const ec = farFaceFor(farFaceKey(A.faceKey, '#c0a060'), A.faceSrc, { brows: '#c0a060' });
  assert.notEqual(ec, ea);
  finishFarFaces();
  assert.ok(at(ec.tex, M.brows[0][0], M.brows[0][1] + FAR_FACE.brows.lift)[0] > brow[0] + 40, 'fair brows lighter');
  // released: the shared one freed with its last wearer
  for (const E of [ea, ea2, eb, ec]) farFaceRelease(E);
  assert.equal(farFaces().size, 0, 'freed');
  for (const R of [A, B, A2]) ictFarRelease(R);
  // (the default man's far head, before the ICT files: no bake)
  const Z = ictFarRest(F, null, { BI, bodyPos: b1, cap: true });
  assert.equal(Z.faceKey, undefined);
  ictFarRelease(Z);
});

test('the drawing is the offline bake\'s: the presets\' pictures the same; a step a chunk of triangles', () => {
  const H = ictShape(D, ictCoeffs(D, null));
  const B = bakeFarFace(D, H);
  const png = readFileSync(new URL('far/default.png', DIR));
  assert.ok(png.length > 100);
  assert.ok(B.cover > 0.5, 'the offline bake draws through faceRaster');
  const S = { pos: Float32Array.of(-0.05, -0.05, 0, 0.05, -0.05, 0, 0, 0.05, 0, -0.05, 0.05, 0), tris: [0, 1, 2, 0, 2, 3], kind: () => -1, ao: () => 1, ...faceMarks(D, H) };
  const g = faceRaster(S, FAR_FACE, 1);
  assert.equal(g.next().done, false, 'one triangle, then a step');
  let r = g.next();
  while (!r.done) r = g.next();
  assert.deepEqual(r.value.rgba, faceRasterNow(S).rgba);
});

test('his figure: the far head\'s material reads his bake once it is done; none on the default man\'s', async () => {
  resetFarFaces();
  const F = await loadIctFar();
  const R = ictFarRest(F, D, { BI, bodyPos: new Float32Array(30), face: { jaw: -0.4 }, cap: true });
  const head = makeOperatorHeadMaterial(makeOperatorMaterial()), far = makeOperatorFarHeadMaterial(head);
  const fig = { ictFar: R, ictFarMat: far, looks: { hairColour: '#302010' }, farFace: null };
  OperatorFigure.prototype.farFaceStep.call(fig);
  const U = far.userData.U;
  assert.ok(fig.farFace, 'asked for');
  assert.equal(fig.farFace.key, farFaceKey(R.faceKey, '#302010'));
  if (!fig.farFace.ready) assert.equal(U.uFarW.value[0], 0, 'weight 0 till done');
  finishFarFaces();
  OperatorFigure.prototype.farFaceStep.call(fig);
  assert.equal(U.uFarT.value, fig.farFace.tex);
  assert.equal(U.uFarW.value[0], RT.weight);
  // (his head's uniforms the same holders: what rig.js writes into the head's reaches the far one)
  for (const k of ['uFX', 'uWrk', 'skin', 'hit']) assert.equal(U[k], head.userData.U[k], k);
  // the default man's far head (his own not built yet): none
  const Z = ictFarRest(F, null, { BI, bodyPos: new Float32Array(30), cap: true });
  fig.ictFar = Z;
  OperatorFigure.prototype.farFaceStep.call(fig);
  assert.equal(U.uFarW.value[0], 0);
  farFaceRelease(fig.farFace);
  ictFarRelease(R);
  ictFarRelease(Z);
});

/** A skinned box with the head's attributes. */
function headMesh(material) {
  const g = new THREE.BoxGeometry(), n = g.attributes.position.count;
  for (const [k, s] of [['aId', 1], ['aUV', 2], ['aAO', 1], ['aG', 2], ['aRest', 3], ['aCurv', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const bone = new THREE.Bone(), m = new THREE.SkinnedMesh(g, material);
  m.add(bone);
  m.bind(new THREE.Skeleton([bone]));
  return m;
}

test('WebGL: the far head samples its bake, the head and the body do not; one program for every figure\'s far head', () => {
  const { gl, sources } = glStandIn();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  const S = new THREE.Scene();
  S.add(new THREE.DirectionalLight(), new THREE.HemisphereLight());
  const figure = (tex) => {
    const body = makeOperatorMaterial(), head = makeOperatorHeadMaterial(body), far = makeOperatorFarHeadMaterial(head);
    if (tex) far.userData.U.uFarT.value = tex;
    return { body, head, far };
  };
  const frag = (mats) => {
    const n = sources.length;
    const ms = mats.map((m) => headMesh(m));
    S.add(...ms);
    r.compile(S, new THREE.PerspectiveCamera());
    S.remove(...ms);
    return sources.slice(n);
  };
  const a = figure(null);
  const first = frag([a.body, a.head, a.far]);
  const fs = first.filter((s) => s.type === 'fragment').map((s) => preprocess(s.src));
  assert.equal(fs.length, 2, 'two programs: the body\'s (his head\'s the same, shader.js makeOperatorHeadMaterial) and the far head\'s');
  const farFs = fs.find((t) => t.includes('uFarT'));
  assert.ok(farFs, 'the far head\'s program declares its bake');
  assert.match(farFs, /textureGrad\(uFarT,fu,/, 'and samples it');
  assert.equal(fs.filter((t) => t.includes('uFarT')).length, 1, 'the head\'s and the body\'s program does not');
  assert.notEqual(a.far.customProgramCacheKey(), a.head.customProgramCacheKey());
  const progs = r.info.programs.length;
  // two more people, each his own picture: no new program
  const tb = new THREE.DataTexture(new Uint8Array(16), 2, 2), tc = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  const b = figure(tb), c = figure(tc);
  const more = frag([b.body, b.head, b.far, c.body, c.head, c.far]);
  assert.equal(more.length, 0, 'nothing compiled for them');
  assert.equal(r.info.programs.length, progs, `programs ${r.info.programs.length} (was ${progs})`);
  assert.equal(b.far.customProgramCacheKey(), a.far.customProgramCacheKey(), 'one key for every far head');
  assert.notEqual(b.far.userData.U.uFarT, a.far.userData.U.uFarT, 'each his own picture');
  r.dispose();
});

test('WebGPU: the far head\'s port samples its bake (its normals the surface\'s own), the head\'s does not; within its buffers', () => {
  const R = new WG.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  R._bindings = undefined;
  R.hasFeature = () => false;
  const SCENE = new THREE.Scene(), CAM = new THREE.PerspectiveCamera(), LIGHT = new THREE.DirectionalLight();
  SCENE.add(LIGHT);
  const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
  const build = (m) => {
    const errors = [], oe = console.error, ow = console.warn;
    console.error = (...x) => errors.push(x.join(' '));
    console.warn = (...x) => errors.push(x.join(' '));
    try {
      const n = nodeMaterialFor(m, ENV) ?? m;
      const g = new THREE.BoxGeometry(), k = g.attributes.position.count;
      for (const [name, s] of [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(k * s), s));
      const obj = new THREE.Mesh(g, n);
      SCENE.add(obj);
      try {
        const b = new WG.WGSLNodeBuilder(obj, R);
        Object.assign(b, { scene: SCENE, camera: CAM, material: n, environmentNode: null, fogNode: null });
        b.lightsNode = R.lighting.getNode(SCENE, CAM);
        b.lightsNode.setLights([LIGHT]);
        b.build();
        return { b, fs: b.fragmentShader, errors };
      } finally {
        SCENE.remove(obj);
      }
    } finally {
      console.error = oe;
      console.warn = ow;
    }
  };
  const head = makeOperatorHeadMaterial(makeOperatorMaterial()), far = makeOperatorFarHeadMaterial(head);
  assert.equal(portOf(far).via, 'tsl:figure');
  const h = build(head), f = build(far);
  for (const x of [h, f]) assert.deepEqual(x.errors.filter((e) => /TSL|Invalid|reserved|error/i.test(e)), []);
  const samples = (s) => (s.match(/textureSample\w*\(/g) ?? []).length;
  assert.ok(samples(f.fs) > samples(h.fs), `the far head samples one more texture (${samples(f.fs)} vs ${samples(h.fs)})`);
  const ub = uniformBuffersPerStage(f.b);
  assert.ok(ub.fragment <= GPU_RULES.limits.uniformBuffersPerStage, `the far head's fragment: ${ub.fragment} uniform buffers`);
  // (the port's source: the bake by headL of the bind point, no normalView of its own)
  const src = readFileSync(new URL('../src/render/tslMaterials.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('export function farFaceNode'), src.indexOf('\n}\n', src.indexOf('export function farFaceNode')));
  assert.ok(fn.length > 100 && !/normalView\b/.test(fn));
});
