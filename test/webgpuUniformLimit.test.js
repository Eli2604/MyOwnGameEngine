// The uniform buffers a stage on the WebGPU path (FEAT-332, WP-GPUSWITCH3; docs/engine/rendering/renderer-core.md "The
// WebGPU path"): WebGPU allows maxUniformBuffersPerShaderStage (12 on most adapters) in a stage, and one material over it
// makes an invalid pipeline that drops the whole pass (faces.html's black view on WebGPU: the ICT head's fragment had 20,
// one buffer for each of its [x, y, z, w] array uniforms and each of its three vec4 arrays). Every material the path
// builds is compiled to WGSL in node here and its stages counted; the guard that draws one over the limit plain. Each with the
// scene's aerial fog in its fog slot, as render/view.js initNodePath sets it (its sky table one more buffer in every lit
// fragment: without it here the voxel surface counted 12 and drew plain white at 13 in the harbour, WP-GPUWORLD2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES, uniformBuffersPerStage, guardUniformLimit, uniformLimitOf } from '../src/render/gpuPath.js';
import { nodeMaterialFor } from '../src/render/tslMaterials.js';
import { mat, matUnique, MATERIAL_KIND_NAMES } from '../src/render/materials.js';
import { material as pbrMaterial, pbrContext } from '../src/render/pbr.js';
import { patchShader } from '../src/render/shaderPatch.js';
import { aerialFogNode } from '../src/render/tslAerial.js';

const LIMIT = GPU_RULES.limits.uniformBuffersPerStage;

// The offline compiler (as test/webgpuStage2.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
const FOG = aerialFogNode(() => new THREE.FogExp2(0xbcd0e0, 0.002));
function counted(m, geo = new THREE.BoxGeometry(), make = (g, mm) => new THREE.Mesh(g, mm)) {
  const n = nodeMaterialFor(m, ENV) ?? m;
  const obj = make(geo, n);
  SCENE.add(obj);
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
    b.fogNode = n.fog === false ? null : FOG;
    b.build();
    return uniformBuffersPerStage(b);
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
const within = (name, c) => {
  for (const st of ['vertex', 'fragment']) assert.ok(c[st] <= LIMIT, `${name}: ${c[st]} uniform buffers in its ${st} stage (limit ${LIMIT})`);
};

test('the ICT head (the faces.html fault): its fragment within the limit, the arrays joined in one buffer', async () => {
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const body = makeOperatorMaterial();
  const head = makeOperatorHeadMaterial(body);
  const h = counted(head, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2], ['aRest', 3]]));
  within('the ICT head', h);
  // (the object and render groups, the one joined array of uFX, uTD and uMK, the fog's sky table: room left for what comes)
  assert.ok(h.fragment <= 5, `the head's fragment: ${h.fragment}`);
  const b = counted(body, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1]]));
  within('the figure', b);
  within('the figure\'s stand-in', counted(body.userData.standIn, withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1]])));
});

test('the head\'s array uniforms follow the drawn material (the matVec4 of the shared object group)', async () => {
  const { matVec4 } = await import('../src/render/tslLook.js');
  const node = matVec4('userData.U.uFE.value');
  const m = { userData: { U: { uFE: { value: [1, 2, 3, 4] } } } };
  node.update({ material: m });
  assert.deepEqual(node.value.toArray(), [1, 2, 3, 4]);
  m.userData.U.uFE = { value: [5, 6, 7, 8] }; // (the holder swapped: followed, as materialReference did)
  node.update({ material: m });
  assert.deepEqual(node.value.toArray(), [5, 6, 7, 8]);
  // the sources: no array reference read element by element (each would be a uniform buffer of its own)
  for (const f of ['tslFace.js', 'tslMaterials.js', 'tslLook.js', 'tslFx.js', 'tslAerial.js']) {
    const src = readFileSync(new URL(`../src/render/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(src, /materialReference\([^)]*\)[\s\S]{0,60}\.element\(0\)/, f);
  }
});

test('the rest the path builds: the eye, the hair and coat cards, the library, a PBR set, the voxel surface, the sky, the particles', async () => {
  const { mhEyeShader } = await import('../src/operator/skinA6.js');
  const eye = matUnique('organic', { color: 0xffffff, maps: false });
  eye.map = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  patchShader(eye, 'mhEye:a6', mhEyeShader);
  eye.userData.uEyP = { value: [4, 0.5, 0, 0] };
  within('MakeHuman\'s eye', counted(eye, new THREE.SphereGeometry(0.012, 8, 6)));
  const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
  const bone = new THREE.Bone();
  const skinned = (g, mm) => {
    const s = new THREE.SkinnedMesh(g, mm);
    s.add(bone);
    s.bind(new THREE.Skeleton([bone]));
    return s;
  };
  const had = R.backend.device;
  R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
  try {
    within('the hair cards', counted(hairCardMaterial(), withAttrs(new THREE.BoxGeometry(), [['aRoot', 3], ['aTip', 3], ['aSide', 3], ['aCard', 4], ['aLay', 4], ['skinIndex', 4], ['skinWeight', 4]]), skinned));
  } finally {
    R.backend.device = had;
  }
  const { coatCardMaterial } = await import('../src/render/coatCards.js');
  within('the coat cards', counted(coatCardMaterial(0, [0.03, 0.03, 0.03]), withAttrs(new THREE.BoxGeometry(), [['aCu', 3], ['color', 3]])));
  for (const k of MATERIAL_KIND_NAMES) within(`the library's ${k}`, counted(mat(k)));
  within('a PBR set', counted(pbrMaterial('brick')));
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const tg = new THREE.BufferGeometry();
  for (const [nn, k] of [['position', 3], ['normal', 3], ['aPbrIds', 3], ['aPbrCorner', 1], ['aPbrRoof', 1], ['color', 3], ['aGlow', 3], ['aPbrMisc', 4]]) tg.setAttribute(nn, new THREE.BufferAttribute(new Float32Array(9 * k / 3), k));
  within('the voxel surface', counted(new WorldSurface(new THREE.Group()).material, tg));
  const { SkyRenderer } = await import('../src/render/sky.js');
  const sky = new SkyRenderer(new THREE.Scene());
  within('the dome', counted(sky.dome.material, sky.dome.geometry));
  within('the moon', counted(sky.moon.material, sky.moon.geometry));
  const { ParticleSystem } = await import('../src/render/particles.js');
  const sys = new ParticleSystem(null, { level: 'low', cap: { lit: 8, glow: 8 } });
  for (const pool of Object.values(sys.pools)) within('the particles', counted(sys.material, pool.geo));
});

test('the guard: a material over the device\'s limit is drawn plain and named, not left to blacken the pass', () => {
  assert.equal(LIMIT, 12, 'WebGPU\'s default, and most adapters\'');
  assert.deepEqual(uniformBuffersPerStage({ vertexShader: 'var<uniform> a : A;', fragmentShader: 'var<uniform> a : A;\nvar<uniform> b : B;' }), { vertex: 1, fragment: 2, compute: 0 });
  const r = { debug: { onNodeBuilderCreated: null }, backend: { device: { limits: { maxUniformBuffersPerShaderStage: 2 } } } };
  assert.equal(uniformLimitOf(r), 2, 'the device\'s own limit');
  assert.equal(uniformLimitOf({}), LIMIT, 'else the rules\'');
  const seen = [];
  const g = guardUniformLimit(r, (msg) => seen.push(msg));
  assert.equal(guardUniformLimit(r), g, 'installed once');
  const builder = (fs) => ({ material: { name: 'tsl:figure' }, object: { name: 'head' }, build() { this.fragmentShader = fs; this.vertexShader = ''; } });
  // within: built as ever
  const ok = builder('var<uniform> a : A;');
  r.debug.onNodeBuilderCreated(ok, {});
  ok.build();
  assert.deepEqual(seen, []);
  // over: the build throws (three then builds the object with a plain NodeMaterial and reports it), the message names it
  const bad = builder('var<uniform> a : A; var<uniform> b : B; var<uniform> c : C;');
  r.debug.onNodeBuilderCreated(bad, {});
  assert.throws(() => bad.build(), /tsl:figure on head: 3 uniform buffers in its fragment stage \(the device allows 2\)/);
  assert.equal(seen.length, 1);
  assert.equal(g.skipped.length, 1);
  // three's own fallback for a build that throws, which the guard relies on (Nodes.getForRender)
  const three = readFileSync(new URL('../node_modules/three/build/three.webgpu.js', import.meta.url), 'utf8');
  assert.match(three, /onNodeBuilderCreated\( nodeBuilder, renderObject \)/);
  assert.match(three, /nodeBuilder = this\._createNodeBuilder\( renderObject, new NodeMaterial\(\) \);/);
});

test('the stage counts what the guard skipped with its GPU errors (S.gpu.errors)', async () => {
  const { watchGpuErrors } = await import('../src/render/stage.js');
  const r = { debug: { onNodeBuilderCreated: null }, backend: { device: { limits: { maxUniformBuffersPerShaderStage: 1 } } } };
  const rec = {};
  watchGpuErrors(r, rec);
  const b = { material: { type: 'MeshStandardNodeMaterial' }, build() { this.fragmentShader = 'var<uniform> a : A; var<uniform> b : B;'; } };
  r.debug.onNodeBuilderCreated(b, {});
  assert.throws(() => b.build());
  assert.equal(rec.errors.n, 1);
  assert.match(rec.errors.first[0], /^skipped MeshStandardNodeMaterial: 2 uniform buffers in its fragment stage/);
});

test('the harbour\'s quay (WP-GPUWORLD2): the voxel surface and a PBR set with the aerial fog and the probes, within the limit with room', async () => {
  const { ProbeGI } = await import('../src/render/probeGI.js');
  const { setProbeGrid, lookFrame } = await import('../src/render/tslLook.js');
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  setProbeGrid(new ProbeGI(null, { worker: false }).grid);
  lookFrame();
  try {
    const tg = new THREE.BufferGeometry();
    for (const [nn, k] of [['position', 3], ['normal', 3], ['aPbrIds', 3], ['aPbrCorner', 1], ['aPbrRoof', 1], ['color', 3], ['aGlow', 3], ['aPbrMisc', 4]]) tg.setAttribute(nn, new THREE.BufferAttribute(new Float32Array(9 * k / 3), k));
    const t = counted(new WorldSurface(new THREE.Group()).material, tg);
    within('the voxel surface', t);
    // (13 before: seven per-layer tables, the settled cover's two, the caustics', the fog's sky; room for what comes)
    assert.ok(t.fragment <= LIMIT - 3, `the voxel surface's fragment: ${t.fragment}`);
    const p = counted(pbrMaterial('concrete'));
    within('a PBR set', p);
    assert.ok(p.fragment <= LIMIT - 3, `a PBR set's fragment: ${p.fragment}`);
  } finally {
    setProbeGrid(null);
  }
});

test('the layers\' packed tables hold what the WebGL path\'s uniforms do (uPbrTile, uPbrHexL, uPbrHB, uPbrDecalL; uPbrBase with the copies\' readiness)', async () => {
  const { pbrLayerRows } = await import('../src/render/tslLook.js');
  const { tablesOf } = await import('../src/render/tslMaterials.js');
  const { PBR_UNIFORMS: PU } = await import('../src/render/pbr.js');
  const rows = pbrLayerRows();
  assert.equal(rows, pbrLayerRows(), 'one node (one buffer) for every material');
  const T = tablesOf(ENV.ctx);
  assert.equal(T.rows, rows);
  const n = PU.uPbrTile.value.length;
  assert.equal(rows.array.length, n);
  assert.equal(T.baseR.array.length, n);
  const k = 3, was = PU.uPbrTile.value[k];
  PU.uPbrTile.value[k] = 7.25; // (a layer's scan in: its tile set again)
  ENV.ctx.uniforms.uPbrLRdy.value[k] = 1;
  try {
    // (each render: render/tslMaterials.js's nodes refill from the holders)
    rows.update({});
    T.baseR.update({});
    for (let i = 0; i < n; i++) {
      const r = rows.array[i], b = T.baseR.array[i];
      assert.deepEqual([r.x, r.y, r.z, r.w], [PU.uPbrTile.value[i], PU.uPbrHexL.value[i], PU.uPbrHB.value[i], PU.uPbrDecalL.value[i]], `layer ${i}`);
      const B = PU.uPbrBase.value[i];
      assert.deepEqual([b.x, b.y, b.z, b.w], [B.x, B.y, B.z, ENV.ctx.uniforms.uPbrLRdy.value[i]], `layer ${i}'s mean colour and readiness`);
      for (const v of [r.x, r.y, r.z, r.w, b.x, b.y, b.z, b.w]) assert.ok(Number.isFinite(v), `layer ${i}: ${v}`);
      assert.ok(r.x > 0, `layer ${i}'s tile`);
      for (const c of [b.x, b.y, b.z]) assert.ok(c >= 0 && c <= 1, `layer ${i}'s mean colour in range: ${c}`);
    }
    assert.equal(rows.array[k].x, 7.25);
    assert.equal(T.baseR.array[k].w, 1);
    assert.equal(rows.value[k * 4], 7.25, 'into the buffer');
  } finally {
    PU.uPbrTile.value[k] = was;
    ENV.ctx.uniforms.uPbrLRdy.value[k] = 0;
  }
  // the sources: none of the packed tables read as an array of its own (each would be a uniform buffer again)
  for (const f of ['tslMaterials.js', 'tslPbr.js', 'tslLook.js']) {
    const src = readFileSync(new URL(`../src/render/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /(sharedArray|uniformArray)\([^)]*uPbr(Tile|HexL|HB|DecalL|Base|LRdy)\.value/, f);
  }
});
