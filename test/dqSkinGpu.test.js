// FEAT-477 WP-DQGPU: the figure's volume-keeping skinning on the WebGPU path (render/tslSkinDQ.js) and the twist spread
// along the limbs (operator/dqSkin.js). The TSL is built by three's WGSL node builder offline and evaluated in node by
// test/helpers/wgslEval.mjs (one lane, f32) against the CPU's skinPoint on the same bone texture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { Fn, uniform, vec3, vec4, texture, mat4 } from 'three/tsl';
import { transpile } from './helpers/wgslEval.mjs';
import { SKINNING, dqRoom, figureJoints, writeSkinState, skinPoint, jointTwist, dqSkinPatch, DQ_PARS, DQ_BASE } from '../src/operator/dqSkin.js';
import { dqSkinNodes, dqSkinPosition, installDqSkinning } from '../src/render/tslSkinDQ.js';

const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.capabilities ??= {};
R.backend.capabilities.getUniformBufferLimit = () => 16384;
const SCENE = new THREE.Scene(), CAM = new THREE.PerspectiveCamera();

// a three-bone arm along x: upper arm a at 0, forearm b at 1 (the elbow), hand c at 2 (the wrist)
function arm(at = [0, 0, 0]) {
  const a = new THREE.Bone(), b = new THREE.Bone(), c = new THREE.Bone();
  a.name = 'a', b.name = 'b', c.name = 'c';
  a.position.fromArray(at);
  b.position.x = 1, c.position.x = 1;
  a.add(b), b.add(c);
  a.updateMatrixWorld(true);
  const skel = new THREE.Skeleton([a, b, c]);
  skel.update();
  dqRoom(skel, 2);
  return skel;
}
const TABLE = { elbowT: ['elbow', 'b', 'c', null] };
// (the forearm b's twist: the hand's about it, of 'end' along b from its elbow (1) to the wrist (2))
const FORE = { foreT: ['elbow', 'a', 'b', 'c'] };
function pose(skel, qb, qc) {
  skel.bones[1].quaternion.copy(qb);
  skel.bones[2].quaternion.copy(qc);
  skel.bones[0].updateMatrixWorld(true);
  skel.update();
}

function compile(n) {
  const obj = new THREE.Mesh(new THREE.BoxGeometry(), n);
  const oe = console.error, ow = console.warn;
  console.error = console.warn = () => {};
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.build();
    const U = new Map();
    for (const st of ['fragment', 'vertex']) for (const u of b.uniforms[st]) U.set(u.name, u.node);
    return { b, U };
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}
const valOf = (v) => (v?.isVector4 ? [v.x, v.y, v.z, v.w] : v?.isVector3 ? [v.x, v.y, v.z] : v?.isMatrix4 ? [0, 1, 2, 3].map((c) => Array.from(v.elements.slice(c * 4, c * 4 + 4))) : v);
function run({ b, U }, bm) {
  const prog = transpile(b.fragmentShader);
  const size = Math.sqrt(bm.length / 4);
  const r = prog.run({
    input: () => [0, 0, 0, 0],
    global: (name, ty) => {
      if (/^(texture|sampler)/.test(ty)) return name;
      if (ty === 'OutputStruct') return {};
      if (name === 'object' || name === 'render') return new Proxy({}, { get: (_, k) => valOf(U.get(k)?.value) });
      return U.has(name) ? valOf(U.get(name).value) : 0;
    },
    dd: () => 0,
    tex: (t, c) => {
      const j = (c[1] * size + c[0]) * 4;
      return [bm[j], bm[j + 1], bm[j + 2], bm[j + 3]];
    },
    dims: () => [size, size],
    call: (n) => {
      throw new Error('no builtin ' + n);
    },
    out: (o) => o,
  });
  return r.out.color ?? r.out;
}

/** A material whose colour is the skinned point of uniforms (si, sw, p, n) on skel's bone texture, as the vertex stage's. */
function gpuPoint(skel) {
  const si = uniform(new THREE.Vector4()), sw = uniform(new THREE.Vector4()), p = uniform(new THREE.Vector3()), nn = uniform(new THREE.Vector3());
  const I = uniform(new THREE.Matrix4());
  const T = texture(skel.boneTexture).setUpdateMatrix(false);
  const n = new W.NodeMaterial();
  n.fragmentNode = Fn(() => {
    const B = dqSkinNodes(T, si, sw, p, nn);
    return vec4(dqSkinPosition(B, sw, p, I, I), 1);
  })();
  const built = compile(n);
  return (idx, w, pt, nm) => {
    si.value.fromArray(idx);
    sw.value.fromArray(w);
    p.value.fromArray(pt);
    nn.value.fromArray(nm ?? [0, 0, 0]);
    return run(built, skel.boneMatrices).slice(0, 3);
  };
}
const near = (a, b, tol, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${what}: ${a} against ${b}`));

test('the TSL blend is the CPU\'s (dqSkin.js skinPoint) within 1e-4: twisted, bent, the corrective, off', () => {
  // (off the origin: the segment's line not through it)
  const skel = arm([0.1, 0.3, -0.2]);
  // (the forearm's twist of the hand ('end'), then the upper arm's own about its parent ('own'))
  const Js = [figureJoints(skel, { ...TABLE, ...FORE }), figureJoints(skel, { shoulderT: ['shoulder', 'a', 'b', 'c'], ...TABLE })];
  const gp = gpuPoint(skel);
  const cases = [
    [[0, 1, 0, 0], [0.5, 0.5, 0, 0], [1, 0.05, 0], [0, 1, 0]],
    [[1, 2, 0, 0], [0.6, 0.4, 0, 0], [1.8, 0, -0.04], [0, 0, -1]],
    [[1, 0, 2, 0], [0.7, 0.2, 0.1, 0], [1.4, -0.03, 0.03], [0, -0.7, 0.7]],
    [[2, 1, 0, 0], [1, 0, 0, 0], [2.1, 0.02, 0.01], [0, 1, 0]],
  ];
  for (const [qb, qc] of [
    [new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.2, 1.4)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 2.6)],
    [new THREE.Quaternion().setFromEuler(new THREE.Euler(2.5, 0, 1.2)), new THREE.Quaternion().setFromEuler(new THREE.Euler(-1, 0.4, 0.2))],
  ]) {
    pose(skel, qb, qc);
    for (const J of Js)
      for (const on of [1, 0]) {
        writeSkinState(skel, J, on);
        for (const [idx, w, pt, nm] of cases) near(gp(idx, w, pt, nm), skinPoint(skel.boneMatrices, idx, w, pt, nm), 1e-4, `on ${on} ${idx}`);
      }
  }
});

test('a 180° wrist twist spreads along the forearm: the elbow ~0, mid-forearm ~90°, the radius kept; off exactly linear', () => {
  const skel = arm();
  const J = figureJoints(skel, FORE);
  assert.equal(J.length, 1);
  pose(skel, new THREE.Quaternion(), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.999));
  writeSkinState(skel, J, 1);
  assert.ok(Math.abs(Math.abs(jointTwist(skel.boneMatrices, J[0])) - Math.PI * 0.999) < 1e-6);
  const turn = (x) => {
    // (a point on the forearm alone, its angle about the forearm's axis after skinning)
    const s = skinPoint(skel.boneMatrices, [1, 0, 0, 0], [1, 0, 0, 0], [x, 0.05, 0], null);
    return [Math.atan2(s[2], s[1]), Math.hypot(s[1], s[2])];
  };
  const [e, re] = turn(1), [m, rm] = turn(1.5), [wr, rw] = turn(2);
  assert.ok(Math.abs(e) < 0.02, 'the elbow ~0: ' + e);
  assert.ok(Math.abs(Math.abs(m) - Math.PI / 2) < 0.05, 'mid-forearm ~90°: ' + m);
  assert.ok(Math.abs(Math.abs(wr) - Math.PI * 0.999) < 0.02, 'the wrist the whole: ' + wr);
  for (const r of [re, rm, rw]) assert.ok(Math.abs(r - 0.05) < 1e-6, 'the radius kept: ' + r);
  // the wrist's ring between the forearm and the hand: no collapse (linear alone without the spread: to a line)
  const ring = Array.from({ length: 16 }, (_, i) => [2, 0.05 * Math.cos((i / 16) * Math.PI * 2), 0.05 * Math.sin((i / 16) * Math.PI * 2)]);
  const save = SKINNING.blend;
  SKINNING.blend = 0;
  writeSkinState(skel, J, 1);
  const rmin = Math.min(...ring.map((p) => Math.hypot(...skinPoint(skel.boneMatrices, [1, 2, 0, 0], [0.5, 0.5, 0, 0], p, null).slice(1))));
  SKINNING.blend = save;
  assert.ok(rmin > 0.045, 'linear with the spread keeps the wrist: ' + rmin);
  // off: three's sum to the bit
  writeSkinState(skel, J, 0);
  const bm = skel.boneMatrices, p = [1.5, 0.05, 0], s = skinPoint(bm, [1, 2, 0, 0], [0.5, 0.5, 0, 0], p, [0, 1, 0]);
  const lin = [0, 1, 2].map((r) => 0.5 * (bm[16 + r] * p[0] + bm[20 + r] * p[1] + bm[24 + r] * p[2] + bm[28 + r]) + 0.5 * (bm[32 + r] * p[0] + bm[36 + r] * p[1] + bm[40 + r] * p[2] + bm[44 + r]));
  assert.deepEqual(s, lin);
});

test('the GLSL twists the bones before the blend; the velocity\'s last frame too', async () => {
  assert.ok(DQ_PARS.includes('void dqTwist('));
  assert.ok(DQ_BASE.indexOf('dqTwist(') < DQ_BASE.indexOf('dqBlend('));
  const sh = { vertexShader: THREE.ShaderLib.physical.vertexShader };
  dqSkinPatch(sh);
  const { inlineVelocity } = await import('../src/render/velocity.js');
  const out = inlineVelocity(sh.vertexShader.replace(/#include <(\w+)>/g, (m, k) => THREE.ShaderChunk[k] ?? m));
  assert.ok(out.indexOf('dqTwist( velPrevBoneTexture') > 0 && out.indexOf('dqTwist( velPrevBoneTexture') < out.indexOf('DqS dqQ'));
});

test('on WebGPU: a skinned mesh whose skeleton carries the state is skinned by the port (the bones and the state from its texture), others by three\'s', () => {
  installDqSkinning();
  assert.equal(W.NodeMaterial.prototype.setupPosition.dq, true);
  const build = (dq) => {
    const skel = arm();
    if (dq) skel.dqJoints = figureJoints(skel, TABLE);
    const g = new THREE.BoxGeometry();
    const n = g.attributes.position.count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n * 4).fill(0).map((_, i) => (i % 4 ? 0 : 1)), 4));
    const m = new THREE.SkinnedMesh(g, new W.MeshStandardNodeMaterial());
    m.add(skel.bones[0]);
    m.bind(skel);
    const oe = console.error, ow = console.warn;
    console.error = console.warn = () => {};
    try {
      const b = new W.WGSLNodeBuilder(m, R);
      b.scene = SCENE;
      b.camera = CAM;
      b.material = m.material;
      b.build();
      return b.vertexShader;
    } finally {
      console.error = oe;
      console.warn = ow;
    }
  };
  const v = build(true);
  assert.match(v, /tsl_dqQuat/, 'the port');
  assert.match(v, /textureLoad/, 'read from the bone texture');
  assert.doesNotMatch(build(false), /tsl_dqQuat/, 'three\'s own');
});

test('his own material on the WebGPU path: the port in its vertex stage and the velocity\'s last frame, no build errors', async () => {
  const { mrt, output, velocity } = await import('three/tsl');
  const { nodeMaterialFor } = await import('../src/render/tslMaterials.js');
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const R2 = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  R2._bindings = undefined;
  R2.hasFeature = () => false;
  R2.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
  R2.getRenderTarget = () => new THREE.RenderTarget(1, 1, { count: 2 });
  R2.setMRT(mrt({ output, velocity }));
  const geo = new THREE.BoxGeometry();
  const k = geo.attributes.position.count;
  for (const [name, s] of [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aCurv', 2]]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(k * s), s));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(k * 4), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(k * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
  const skel = arm();
  skel.dqJoints = figureJoints(skel, { ...TABLE, ...FORE });
  const mesh = new THREE.SkinnedMesh(geo, makeOperatorMaterial());
  mesh.add(skel.bones[0]);
  mesh.bind(skel);
  const n = nodeMaterialFor(mesh.material, {});
  mesh.material = n;
  const scene = new THREE.Scene(), L = new THREE.DirectionalLight();
  scene.add(L, mesh);
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  let vs;
  try {
    const b = new W.WGSLNodeBuilder(mesh, R2);
    b.scene = scene;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = R2.lighting.getNode(scene, CAM);
    b.lightsNode.setLights([L]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    vs = b.vertexShader;
  } finally {
    console.error = oe;
    console.warn = ow;
  }
  assert.deepEqual(errors.filter((e) => /error|TSL/i.test(e)), []);
  assert.ok((vs.match(/tsl_dqQuat\(/g) ?? []).length >= 8, 'the blend this frame and last (4 influences each)');
  assert.ok(skel.previousBoneTexture?.image.width === skel.boneTexture.image.width, 'last frame\'s bones: the whole texture\'s copy, the state with them');
});
