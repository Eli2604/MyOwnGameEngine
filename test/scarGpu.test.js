// The old scar and the hair beside it on the WebGPU path (WP-SCARGPU, FEAT-368; docs/engine/rendering/renderer-core.md "The
// head and the sky on WebGPU"): an old scar's colour as a JS twin from sim/faceScars.js's rules (faceScars.json: healing a
// multiply of the skin, old the pale silver mixed in by oldMix, linear), held to the GLSL's own line in operator/faceMakeup.js
// MK_FN and to the WGSL the ICT head's material compiles to (the same constant, the same mix, the same clamp of the age); the
// head's program carrying skinShader.js skinDetail's marks as WebGL's does (render/tslBody.js skinMarksNode: the age's drier
// skin over the face's scars, a wound or bruise at the head), within its uniform buffers; the hair's materials never taking the
// face's marks (no uMK slot, no scar in their ports).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { portOf, nodeMaterialFor } from '../src/render/tslMaterials.js';
import { pbrContext } from '../src/render/pbr.js';
import { FACE_SCARS } from '../src/sim/faceScars.js';
import { MK_FN } from '../src/operator/faceMakeup.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/* ------------------------------------------------------------ the JS twin ------------------------------------------------------------ */

const lin = (c) => Math.pow(c, 2.2);
const hex = (h) => [16, 8, 0].map((k) => ((parseInt(String(h).replace('#', ''), 16) >> k) & 255) / 255);
const mix = (a, b, t) => a.map((x, i) => x * (1 - t) + (Array.isArray(b) ? b[i] : b) * t);
const mul = (a, b) => a.map((x, i) => x * b[i]);
/** An old (age ≥ .5) scar's colour over the linear skin sc at age ag (faceMakeup.js mkScars: mix(he, ol, ag*2-1), the age clamped). */
function oldScar(sc, ag) {
  const C = FACE_SCARS.colour, a = Math.min(1, Math.max(0, ag));
  const he = mul(sc, C.healing), ol = mix(sc, hex(C.old).map(lin), C.oldMix);
  return a < 0.5 ? null : mix(he, ol, a * 2 - 1);
}

test('the old scar\'s colour: the JS twin of the rules a pale silver over any skin, not white; the GLSL\'s line the same', () => {
  const C = FACE_SCARS.colour;
  const silver = hex(C.old).map(lin);
  for (const skin of [[0.6, 0.32, 0.2], [0.35, 0.18, 0.1], [0.08, 0.04, 0.025]]) {
    const o = oldScar(skin, 1);
    // (half way between the skin and the silver: never past the silver, never white)
    o.forEach((v, i) => {
      assert.ok(v <= Math.max(skin[i], silver[i]) + 1e-9 && v >= Math.min(skin[i], silver[i]) - 1e-9, `between the skin and the silver: ${o}`);
      assert.ok(v < 0.9, `not white: ${o}`);
    });
    // (the age past 1 clamped: as at 1)
    assert.deepEqual(oldScar(skin, 1.7), o);
  }
  // the GLSL's own line: the healing multiply, the old constant (linear) mixed in by oldMix, the age clamped and split at .5
  const m = MK_FN.match(/ol=mix\(sc,vec3\(([^)]*)\),([\d.]+)\)/);
  assert.ok(m, 'mkScars\'s old colour line');
  m[1].split(',').map(Number).forEach((v, i) => assert.ok(Math.abs(v - silver[i]) < 2e-3, `the old constant ${i}: ${v} vs ${silver[i]}`));
  assert.equal(Number(m[2]), C.oldMix);
  assert.ok(MK_FN.includes('float ag=clamp(C.w,0.,1.)'));
  assert.ok(MK_FN.includes('vec3 col=ag<.5?mix(fr,he,ag*2.):mix(he,ol,ag*2.-1.);'));
});

/* --------------------------------------------------------- the head on WebGPU --------------------------------------------------------- */

// The offline compiler (as test/webgpuMarks.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
SCENE.add(LIGHT);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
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
      b.lightsNode.setLights([LIGHT]);
      b.build();
      return { via: portOf(m).via, b, fs: b.fragmentShader, errors };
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

test('the ICT head on WebGPU: the old scar\'s constant and mix as the twin\'s, and skinDetail\'s marks over it as on WebGL, within its buffers', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const head = makeOperatorHeadMaterial(makeOperatorMaterial());
  const h = onWebGPU(head, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]]));
  assert.equal(h.via, 'tsl:figure');
  assert.deepEqual(h.errors.filter((e) => /TSL|Invalid|reserved|error/i.test(e)), []);
  // the old colour: the linear silver mixed into the skin by oldMix, the age clamped
  const silver = hex(FACE_SCARS.colour.old).map(lin);
  const k = h.fs.match(/mix\( tsl_sc, vec3<f32>\( ([-\d.e]+), ([-\d.e]+), ([-\d.e]+) \), ([\d.]+) \)/);
  assert.ok(k, 'the old scar\'s mix toward its constant in the WGSL');
  [1, 2, 3].forEach((j) => assert.ok(Math.abs(Number(k[j]) - silver[j - 1]) < 1e-6, `the constant ${j}`));
  assert.equal(Number(k[4]), FACE_SCARS.colour.oldMix);
  assert.match(h.fs, /clamp\( nodeUniform\d+\.value\[[^\]]+\]\.w, 0\.0, 1\.0 \)/, 'the age clamped');
  // (the head's program is the body's on WebGL: skinDetail's age, tendons and the scar slots run on his head there too)
  for (const mark of ['tsl_mkSc', 'tsl_mkTe', 'tsl_mkNz']) assert.match(h.fs, new RegExp(mark), mark);
  // (still not the arms' veins: none on the head; WP-GPUVEINS: the jugular alone, as WebGL's head draws it, test/webgpuMarks.test.js)
  assert.doesNotMatch(h.fs, /tsl_skinVeins/);
  assert.match(h.fs, /tsl_jugular/);
  const ub = uniformBuffersPerStage(h.b);
  assert.ok(ub.fragment <= 5 && ub.fragment <= GPU_RULES.limits.uniformBuffersPerStage, `the head's fragment: ${ub.fragment} uniform buffers`);
});

test('the hair\'s materials never take the face\'s marks: no uMK slot, no scar in their ports', () => {
  const look = read('src/render/tslLook.js'), groom = read('src/render/tslGroom.js');
  const at = look.indexOf('export function hairCardNode');
  assert.ok(at >= 0);
  const cards = look.slice(at, look.indexOf('\nexport function', at + 10));
  for (const [name, s] of [['hairCardNode', cards], ['tslGroom.js', groom]]) {
    for (const k of ['uMK', 'scarColour', 'faceSurface', 'skinMarksNode']) assert.ok(!s.includes(k), `${name} has no ${k}`);
  }
  // (the face's marks only where the face is: the ICT head's skin, id 1, aG.x 3.25)
  const face = read('src/render/tslFace.js');
  assert.ok(face.includes("const face = is(1).and(vG.x.greaterThan(2.5)).and(vG.x.lessThan(3.5));"));
  assert.ok(face.includes('If(cr.greaterThan(0).and(ict).and(abs(mk(MK_SCAR).w).greaterThan(0))'));
  // (the hair's ports ahead of the figure's: a hair material is never drawn by the figure's port)
  const mats = read('src/render/tslMaterials.js');
  const order = mats.match(/const ORDER = \[([^\]]*)\]/)[1];
  for (const v of ['tsl:hair', 'tsl:shells', 'tsl:locks']) assert.ok(order.indexOf(v) < order.indexOf('tsl:figure'), v);
});
