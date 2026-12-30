// The inside of the mouth on WebGPU (WP-MOUTHGPU, FEAT-332; docs/engine/rendering/renderer-core.md "The WebGPU path"): the
// lead's faces.html shot (`?quality=high&head=ict&dist=0.3&cy=-0.03&jaw=0.6&missing=0,10&stagegpu=webgpu`) drew the open
// mouth's inside black where WebGL draws it dark red. The colour was the same on both (tslFace.js faceSurface's id 21 is
// garment.js MOUTH_IN line for line); the light was not: WebGL turns the inside's and the teeth's normals towards the head's
// forward in the figure's vertex shader (faceRig.js FACE_VERT, face.json mouthLight.forward: the light that comes in at the
// lips), which the WebGPU path does not run, so there they faced away from every light. The port now turns them the same
// way on the bind normal before skinning (tslFace.js mouthNormalTilt, put in by withMouthLight on the figure's material).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { nodeMaterialFor } from '../src/render/tslMaterials.js';
import { uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { pbrContext } from '../src/render/pbr.js';
import { MOUTH_LIGHT, mouthNormal, FID, FACE_VERT } from '../src/operator/faceRig.js';
import { SC } from '../src/operator/sculpt.js';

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

/** The head's geometry as the ICT head's (aG.x 3.25, the mouth's id), skinned on one bone. */
function headGeometry(attrs = [['aId', 1, FID.mouth], ['aG', 2, 3.25], ['aAO', 1, 0.6], ['aUV', 2, 0], ['aRest', 3, 0], ['skinIndex', 4, 0], ['skinWeight', 4, 0.25]]) {
  const g = new THREE.BoxGeometry(0.02, 0.02, 0.02);
  const n = g.attributes.position.count;
  for (const [name, k, v] of attrs) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * k).fill(v), k));
  return g;
}
function compiled(n, geo) {
  const bone = new THREE.Bone();
  const obj = new THREE.SkinnedMesh(geo, n);
  obj.add(bone);
  obj.bind(new THREE.Skeleton([bone]));
  SCENE.add(obj);
  const had = R.backend.device;
  R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
  const oe = console.error, ow = console.warn;
  console.error = console.warn = () => {};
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
    return b;
  } finally {
    console.error = oe;
    console.warn = ow;
    R.backend.device = had;
    SCENE.remove(obj);
  }
}
const count = (s, x) => s.split(x).length - 1;

test('WebGL turns the mouth\'s normals forward in its vertex shader (the light the port lacked)', () => {
  // (the GLSL's line: ids 21 and 22 on a head, mixed with the head's +z by mouthLight.forward)
  assert.match(FACE_VERT, /if\(fid==21\|\|fid==22\)fn=normalize\(mix\(fn,vec3\(0\.,0\.,1\.\),0\.55\)\);/);
  assert.equal(MOUTH_LIGHT.forward, 0.55);
  // a normal facing straight back into the head (the far wall seen from inside) ends up facing forward: lit, not black
  const n = mouthNormal([0, 0, -1]);
  assert.ok(n[2] > 0.99, `turned: ${n}`);
});

test('the port\'s turn equals WebGL\'s in the figure\'s frame (the head\'s frame orthonormal; head-local mix, unit, back)', () => {
  const H = SC.P.H, X = H.x, Y = H.y, Z = H.z, k = MOUTH_LIGHT.forward;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [a, b] of [[X, X], [Y, Y], [Z, Z]]) assert.ok(Math.abs(dot(a, b) - 1) < 1e-4);
  for (const [a, b] of [[X, Y], [Y, Z], [X, Z]]) assert.ok(Math.abs(dot(a, b)) < 1e-4);
  // (tslFace.js mouthNormalTilt's maths in plain numbers, beside faceRig.js mouthNormal in the head's frame)
  const port = (n) => {
    const f = [dot(n, X), dot(n, Y), dot(n, Z)];
    const m = [f[0] * (1 - k), f[1] * (1 - k), f[2] * (1 - k) + k], l = Math.hypot(...m);
    const t = m.map((v) => v / l);
    return [0, 1, 2].map((i) => X[i] * t[0] + Y[i] * t[1] + Z[i] * t[2]);
  };
  for (const n of [[0, 0, -1], [1, 0, 0], [0, -1, 0], [0.3, 0.5, -0.81]]) {
    const p = port(n), f = mouthNormal([dot(n, X), dot(n, Y), dot(n, Z)]);
    const w = [0, 1, 2].map((i) => X[i] * f[0] + Y[i] * f[1] + Z[i] * f[2]);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(p[i] - w[i]) < 1e-6, `${n}: ${p} vs ${w}`);
  }
  // the source: the bind normal (normalLocal) turned, never normalView (on this path that is the material's own normal)
  const src = readFileSync(new URL('../src/render/tslFace.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export const mouthNormalTilt'), src.indexOf('export function withMouthLight'));
  assert.match(body, /normalLocal\.assign\(/);
  assert.match(body, /MOUTH_LIGHT\.forward/);
  assert.doesNotMatch(body, /normalView\b/);
});

test('the ICT head\'s node material turns the mouth\'s normals before skinning, no uniform buffer added', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const head = makeOperatorHeadMaterial(makeOperatorMaterial());
  const n = nodeMaterialFor(head, ENV);
  assert.ok(n, 'the head is ported');
  assert.equal(n.userData.mouthLight, MOUTH_LIGHT.forward, 'withMouthLight put on the figure\'s material');
  const on = compiled(n, headGeometry());
  // (the same material on a geometry with no aId: the turn left out, as the gate in withMouthLight says)
  const n2 = nodeMaterialFor(head, ENV);
  const off = compiled(n2, headGeometry([['aG', 2, 3.25], ['aAO', 1, 0.6], ['aUV', 2, 0], ['aRest', 3, 0], ['skinIndex', 4, 0], ['skinWeight', 4, 0.25]]));
  assert.ok(count(on.vertexShader, '0.55') > count(off.vertexShader, '0.55'), 'the mouth\'s forward weight in the vertex stage');
  // before the skinning (three's bone matrices applied to the turned normal, as WebGL skins its objectNormal)
  // (in main's body: its parameters may name the attributes)
  const vs = on.vertexShader, iMain = vs.search(/fn\s+main\s*\(/);
  const main = vs.slice(vs.indexOf('{', iMain));
  const iTurn = main.indexOf('0.55'), iSkin = main.search(/skinWeight/);
  assert.ok(iTurn >= 0 && iSkin >= 0 && iTurn < iSkin, `the turn (${iTurn}) before the skinning (${iSkin})`);
  // no uniform buffer of its own: the frame and the weight are literals
  assert.deepEqual(uniformBuffersPerStage(on), uniformBuffersPerStage(off));
});
