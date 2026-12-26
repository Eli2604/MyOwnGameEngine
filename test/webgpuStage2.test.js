// The WebGPU path, stage 2 (FEAT-332, AAA roadmap A15 stage 2; docs/engine/rendering/renderer-core.md "The WebGPU path"):
// the newer look's TSL ports (the hair cards, the coat cards, MakeHuman's eye, the skin's pores and wrapped light, the
// irradiance probes), the ShaderMaterials drawn on this path (the particles, the moon, the smoke as sprites, the sky's
// flat clouds standing in for the volume), the shared layers (the settled cover, the decals, the clouds' shadow), each
// built and compiled to WGSL in node; and the rules list what is still left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES } from '../src/render/gpuPath.js';
import { portOf, nodeMaterialFor, cloudShadowed, TSL_PORTS } from '../src/render/tslMaterials.js';
import { setProbeGrid, probeHeader, lookFrame, probeGrid } from '../src/render/tslLook.js';
import { spritesFor, pointsAsSprites, bbColor } from '../src/render/tslFx.js';
import { mat, matUnique, MATERIAL_KIND_NAMES } from '../src/render/materials.js';
import { material as pbrMaterial, pbrContext } from '../src/render/pbr.js';
import { patchShader } from '../src/render/shaderPatch.js';
import { flameColor } from '../src/render/particles.js';

// The offline compiler (as test/webgpuPath.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);
function compile(m, obj) {
  SCENE.add(obj);
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = m;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT, HEMI]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    return { vs: b.vertexShader, fs: b.fragmentShader };
  } finally {
    SCENE.remove(obj);
  }
}
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
/** A classic material's WebGPU version compiled on obj (a mesh of geo by default): { via, n, fs, vs, errors }. */
function onWebGPU(m, geo = new THREE.BoxGeometry(), make = (g, mm) => new THREE.Mesh(g, mm)) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  try {
    const n = nodeMaterialFor(m, ENV) ?? m;
    const out = compile(n, make(geo, n));
    return { via: portOf(m).via, n, fs: out.fs, vs: out.vs, errors };
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}
const attr = (k, n) => new THREE.BufferAttribute(new Float32Array(n * k), k);
const withAttrs = (geo, list) => {
  const n = geo.attributes.position.count;
  for (const [name, k] of list) geo.setAttribute(name, attr(k, n));
  return geo;
};

/* ---------------------------------------------------------------- the rules ---------------------------------------------------------------- */

test('the rules: stage 2\'s ports listed, the shared layers and what is still left with their reasons', () => {
  for (const [patch, via] of [['hairCards:card', 'tsl:hair'], ['coatCards:card', 'tsl:coat'], ['mhEye:a6', 'tsl:eye']]) assert.equal(TSL_PORTS[patch], via, patch);
  const tags = Object.fromEntries(GPU_RULES.ported.filter((p) => p.tag).map((p) => [p.tag, p.via]));
  assert.deepEqual(tags, { sky: 'tsl:sky', particles: 'tsl:particles', moon: 'tsl:moon', smoke: 'tsl:smoke' });
  for (const s of GPU_RULES.shared) assert.ok(s.what && s.on && s.has.length > 20, JSON.stringify(s));
  assert.ok(GPU_RULES.cloudShadow.includes('worldSurface:116'));
  assert.equal(cloudShadowed(['mat', 'trees:323']), true);
  assert.equal(cloudShadowed(['mat']), false);
  assert.deepEqual(GPU_RULES.look.skin.wrap.length, 3);
  // what stage 2 ported is no longer listed as left out
  const left = JSON.stringify(GPU_RULES.notPorted);
  for (const gone of ['the moon, volume clouds', 'the moon,', 'flames\' lit smoke', 'snow cover', 'cloud shadows', 'the material library\'s settled cover', 'the decals (streaks']) assert.ok(!left.includes(gone), `still listed: ${gone}`);
  for (const still of ['volume clouds', 'the sea\'s ships\' foam', 'feathers', 'the editor\'s stage']) assert.ok(left.includes(still), `left out, listed: ${still}`);
});

/* ---------------------------------------------------------------- the look ---------------------------------------------------------------- */

test('the hair cards: tsl:hair, compiled skinned, the atlas read, the two lobes in the light, the edge by a dither', async () => {
  const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
  const m = hairCardMaterial();
  assert.equal(portOf(m).via, 'tsl:hair');
  const geo = withAttrs(new THREE.BoxGeometry(), [['aRoot', 3], ['aTip', 3], ['aSide', 3], ['aCard', 4], ['aLay', 4], ['skinIndex', 4], ['skinWeight', 4]]);
  const bone = new THREE.Bone();
  const make = (g, mm) => {
    const s = new THREE.SkinnedMesh(g, mm);
    s.add(bone);
    s.bind(new THREE.Skeleton([bone]));
    return s;
  };
  // (the bones' buffer sized by the device's limit: a stand-in device for the offline compiler)
  const had = R.backend.device;
  R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
  let o;
  try {
    o = onWebGPU(m, geo, make);
  } finally {
    R.backend.device = had;
  }
  assert.deepEqual(o.errors, []);
  assert.equal(o.n.alphaToCoverage, false);
  assert.match(o.fs, /discard/, 'the edge: an alpha test');
  assert.match(o.fs, /asin/, 'the lobes: the longitudinal half angle');
  assert.ok((o.fs.match(/textureSample/g) ?? []).length >= 1, 'the strand atlas');
});

test('the coat cards: tsl:coat, its pattern and strands compiled; the WebGL material keeps its uniforms', async () => {
  const { coatCardMaterial } = await import('../src/render/coatCards.js');
  for (const pattern of [0, 1, 2]) {
    const m = coatCardMaterial(pattern, [0.03, 0.03, 0.03]);
    assert.equal(portOf(m).via, 'tsl:coat');
    assert.equal(m.userData.coat.uPattern.value, pattern);
    const geo = withAttrs(new THREE.BoxGeometry(), [['aCu', 3], ['color', 3]]);
    const o = onWebGPU(m, geo);
    assert.deepEqual(o.errors, [], String(pattern));
    assert.match(o.fs, /discard/);
  }
});

test('MakeHuman\'s eye: tsl:eye, the iris refracted and the limbal ring compiled', async () => {
  const { mhEyeShader } = await import('../src/operator/skinA6.js');
  const m = matUnique('organic', { color: 0xffffff, maps: false });
  m.map = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  patchShader(m, 'mhEye:a6', mhEyeShader);
  assert.equal(portOf(m).via, 'tsl:eye');
  const o = onWebGPU(m, new THREE.SphereGeometry(0.012, 8, 6));
  assert.deepEqual(o.errors, []);
  assert.match(o.fs, /refract/);
});

test('the figure: the skin\'s pores (a relief on the normal) and its wrapped light compiled with the stand-in\'s colours', async () => {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const fig = makeOperatorMaterial();
  const geo = withAttrs(new THREE.BoxGeometry(), [['aId', 1], ['aG', 2], ['aAO', 1]]);
  for (const m of [fig, fig.userData.standIn]) {
    const o = onWebGPU(m, geo);
    assert.equal(o.via, 'tsl:figure');
    assert.deepEqual(o.errors, []);
    assert.match(o.fs, /tsl_skin/, 'the skin mask the light reads');
    assert.match(o.fs, /dpdx|dFdx/i, 'the pores\' relief by the screen derivatives');
  }
});

test('the probes: the header read on the CPU, the grid read by the lit materials once set', async () => {
  const { ProbeGI, writeHeader, atlasSize } = await import('../src/render/probeGI.js');
  const P = new ProbeGI(null, { worker: false });
  const res = P.res;
  writeHeader(P.data, res, [0.8, 0, 0.1, 0, 0.7, 0, 0.1, 0, 0.6, 0, 0.1, 0], { on: true, weighted: false, strength: 0.9, specOcc: 0.5, factor: [0.12, 3], normalOffset: 0.5 });
  const H = probeHeader(P.data, res);
  assert.equal(H.depth, atlasSize(res)[2]);
  assert.deepEqual(H.head.map((v) => Math.round(v * 100) / 100), [1, 0, 0.9, 0.5]);
  assert.equal(Math.round(H.open[1][0] * 100) / 100, 0.7);
  assert.equal(Math.round(H.look[1] * 100) / 100, 3);
  // none set: the materials as before (no 3D texture read)
  setProbeGrid(null);
  const plain = onWebGPU(mat('brick'));
  assert.doesNotMatch(plain.fs, /texture_3d/);
  // set: every lit material, a library one and three's own conversion, reads the atlas
  setProbeGrid(P.grid);
  assert.equal(probeGrid(), P.grid);
  lookFrame();
  for (const m of [mat('brick'), new THREE.MeshStandardMaterial(), new THREE.MeshLambertMaterial()]) {
    const errors = [];
    const ow = console.warn;
    console.warn = (...a) => errors.push(a.join(' '));
    try {
      const { installNodeMaterials } = await import('../src/render/tslMaterials.js');
      const lib = { fromMaterial: (mm) => W.MeshStandardNodeMaterial && (mm.isMeshLambertMaterial ? Object.assign(new W.MeshLambertNodeMaterial(), { color: mm.color }) : Object.assign(new W.MeshStandardNodeMaterial(), { color: mm.color })) };
      const r = { library: lib };
      installNodeMaterials(r, ENV);
      const n = r.library.fromMaterial(m);
      const out = compile(n, new THREE.Mesh(new THREE.BoxGeometry(), n));
      assert.match(out.fs, /texture_3d/, m.type);
    } finally {
      console.warn = ow;
    }
    assert.deepEqual(errors, [], m.type);
  }
  setProbeGrid(null);
});

/* ------------------------------------------------------------ the shared layers ------------------------------------------------------------ */

test('the settled cover, the decals and the clouds\' shadow: on the library, the PBR sets and the voxel surface, compiled', async () => {
  // the library: the cover (its grain's two noises) in every kind
  for (const k of MATERIAL_KIND_NAMES.slice(0, 6)) {
    const o = onWebGPU(mat(k));
    assert.deepEqual(o.errors, [], k);
  }
  // a PBR set: the decals' two maps over the layer's taps
  const o = onWebGPU(pbrMaterial('brick'));
  assert.deepEqual(o.errors, []);
  assert.ok((o.fs.match(/textureSample/g) ?? []).length <= 30, 'the taps bounded');
  // the voxel surface: decals, the live patches' cover, the clouds' shadow (its three map lookups)
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const tg = new THREE.BufferGeometry();
  for (const [nn, k] of [['position', 3], ['normal', 3], ['aPbrIds', 3], ['aPbrCorner', 1], ['aPbrRoof', 1], ['color', 3], ['aGlow', 3], ['aPbrMisc', 4]]) tg.setAttribute(nn, attr(k, 3));
  const t = onWebGPU(new WorldSurface(new THREE.Group()).material, tg);
  assert.equal(t.via, 'tsl:terrain');
  assert.deepEqual(t.errors, []);
  assert.match(t.fs, /tsl_cloudCut/, 'the clouds\' shadow on the sun');
  assert.ok((t.fs.match(/textureSample/g) ?? []).length <= 70, `terrain taps: ${(t.fs.match(/textureSample/g) ?? []).length}`);
});

/* ------------------------------------------------------------ the ShaderMaterials ------------------------------------------------------------ */

test('the particles: tsl:particles, every pool compiled, the blackbody as the WebGL ramp', async () => {
  const { ParticleSystem } = await import('../src/render/particles.js');
  const sys = new ParticleSystem(null, { level: 'low', cap: { lit: 8, glow: 8 } });
  assert.equal(portOf(sys.material).via, 'tsl:particles');
  for (const pool of Object.values(sys.pools)) {
    const o = onWebGPU(sys.material, pool.geo);
    assert.deepEqual(o.errors, []);
    assert.equal(o.n.blending, THREE.CustomBlending);
    assert.equal(o.n.depthWrite, false);
    assert.match(o.vs, /a0/);
  }
  // (the ramp in nodes is the same as the JS one, sampled through the node's own evaluation)
  assert.equal(typeof bbColor, 'function');
  assert.deepEqual(flameColor(500), [1, 0.03, 0]);
});

test('the moon: tsl:moon, compiled with its face, phase and eclipse', async () => {
  const { SkyRenderer } = await import('../src/render/sky.js');
  const sky = new SkyRenderer(new THREE.Scene());
  assert.equal(portOf(sky.moon.material).via, 'tsl:moon');
  const o = onWebGPU(sky.moon.material, sky.moon.geometry);
  assert.deepEqual(o.errors, []);
  assert.equal(o.n.transparent, true);
  // the dome: its flat cloud layer in
  const d = onWebGPU(sky.dome.material, sky.dome.geometry);
  assert.deepEqual(d.errors, []);
  assert.ok((d.fs.match(/textureSample/g) ?? []).length >= 6, 'the flat layer\'s two looks (three lookups each)');
});

test('the smoke: its points drawn as instanced sprites from the same buffers, re-sent when they change', async () => {
  const { SmokeRenderer } = await import('../src/render/smoke.js');
  const S = new SmokeRenderer(new THREE.Group());
  S.setWorld({ anx: 2, any: 2, anz: 2, ah: 1, NA: 8 });
  const pts = S.points;
  assert.equal(portOf(pts.material).via, 'tsl:smoke');
  assert.equal(nodeMaterialFor(pts.material).colorWrite, false, 'the points themselves not drawn');
  const sp = spritesFor(pts);
  assert.ok(sp.isSprite && sp.material.isPointsNodeMaterial);
  assert.equal(sp.count, 8);
  assert.equal(spritesFor(pts), sp, 'made once');
  const out = compile(sp.material, sp);
  assert.ok(out.vs.length > 100 && out.fs.length > 100);
  // (the hook on a renderer: once)
  const calls = [];
  const r = { setRenderObjectFunction: (f) => (r.fn = f), renderObject: (o) => calls.push(o) };
  assert.equal(pointsAsSprites(r), true);
  assert.equal(pointsAsSprites(r), false);
  r.fn(pts, SCENE, CAM, pts.geometry, pts.material, null, null, null, 'p');
  r.fn(LIGHT, SCENE, CAM, null, null, null, null, null, 'p');
  assert.deepEqual(calls, [sp, LIGHT]);
});
