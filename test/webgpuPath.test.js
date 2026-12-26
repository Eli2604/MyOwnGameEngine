// The WebGPU path (FEAT-332, AAA roadmap A15 stage 1; docs/engine/rendering/renderer-core.md "The WebGPU path"): the
// switch (the link's ?gpu=, the setting, the default) and its fallbacks without WebGPU, the adapter's answers on either
// renderer, every library material's way onto the WebGPU path (a TSL port, or three's node material with what is left
// listed) and each port compiled to WGSL in node, and the WebGL path's materials unchanged against the round's base.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES, GPU_PATHS, gpuName, gpuWanted, gpuAvailable, openRenderer } from '../src/render/gpuPath.js';
import * as A from '../src/render/gpuAdapter.js';
import { TSL_PORTS, portOf, nodeMaterialFor, installNodeMaterials, nodeMaterialStats, hiddenMaterial } from '../src/render/tslMaterials.js';
import { mat, MATERIAL_KIND_NAMES } from '../src/render/materials.js';
import { material as pbrMaterial, PBR_NAMES, pbrContext } from '../src/render/pbr.js';
import { benchUrl, BENCH } from '../src/render/lookBench.js';
import { parseArgs, planRun } from '../scripts/lookBench.mjs';
import { RENDERERS, defaults as settingsDefaults, load as loadSettings } from '../src/ui/settings.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

/* ------------------------------------------------------------- the switch ------------------------------------------------------------- */

test('the switch: the link first, then the setting, else WebGL2; names and aliases', () => {
  assert.deepEqual(GPU_PATHS, ['webgl', 'webgpu']);
  assert.equal(GPU_RULES.default, 'webgl');
  assert.deepEqual([...RENDERERS].filter((r) => r !== 'auto').sort(), [...GPU_PATHS].sort(), 'the setting offers the paths, and Auto (WP-GPUSWITCH)');
  assert.equal(settingsDefaults().graphics.renderer, 'webgl', 'the setting defaults to WebGL2');
  const store = (g) => ({ getItem: () => JSON.stringify({ graphics: g }) });
  assert.equal(loadSettings(store({ renderer: 'webgpu' })).graphics.renderer, 'webgpu');
  assert.equal(loadSettings(store({ renderer: 'vulkan' })).graphics.renderer, 'webgl', 'an unknown one: the default');
  for (const [v, want] of [['webgpu', 'webgpu'], ['WebGPU', 'webgpu'], [' wgpu ', 'webgpu'], ['webgl', 'webgl'], ['webgl2', 'webgl'], ['GL', 'webgl'], ['vulkan', null], ['', null], [null, null], [undefined, null]]) {
    assert.equal(gpuName(v), want, String(v));
  }
  assert.deepEqual(gpuWanted({}), { want: 'webgl', from: 'default' });
  assert.deepEqual(gpuWanted({ search: '?scenario=pasture&gpu=webgpu' }), { want: 'webgpu', from: 'url' });
  assert.deepEqual(gpuWanted({ search: '?gpu=webgl', setting: 'webgpu' }), { want: 'webgl', from: 'url' });
  assert.deepEqual(gpuWanted({ search: '?gpu=nonsense', setting: 'webgpu' }), { want: 'webgpu', from: 'setting' });
  assert.deepEqual(gpuWanted({ search: '', setting: 'bogus' }), { want: 'webgl', from: 'default' });
});

test('is there WebGPU: no navigator.gpu, no adapter, a failing adapter, an adapter', async () => {
  assert.equal((await gpuAvailable(undefined)).ok, false);
  assert.match((await gpuAvailable({})).reason, /navigator\.gpu/);
  assert.match((await gpuAvailable({ gpu: { requestAdapter: async () => null } })).reason, /no WebGPU adapter/);
  assert.match((await gpuAvailable({ gpu: { requestAdapter: async () => { throw new Error('denied'); } } })).reason, /denied/);
  let asked = null;
  const ok = await gpuAvailable({ gpu: { requestAdapter: async (o) => ((asked = o), { name: 'a' }) } });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.adapter, { name: 'a' });
  assert.equal(asked.powerPreference, GPU_RULES.adapter.powerPreference);
});

/** Stand-ins: a WebGL renderer made by makeWebGL, a three/webgpu module whose renderer inits as told. */
const glMaker = (log) => async (c) => (log.push(c), { isWebGLRenderer: true, canvas: c });
const gpuModule = ({ initThrows = false, backendWebGPU = true } = {}) => {
  const made = [];
  class WebGPURenderer {
    constructor(p) {
      this.isWebGPURenderer = true;
      this.params = p;
      this.backend = { isWebGPUBackend: backendWebGPU };
      this.disposed = false;
      made.push(this);
    }
    async init() {
      if (initThrows) throw new Error('no device');
    }
    dispose() {
      this.disposed = true;
    }
  }
  return { WebGPURenderer, made };
};
const NAV = { gpu: { requestAdapter: async () => ({}) } };
const canvasStub = () => {
  const c = { id: 'view', parentNode: {}, replaced: null };
  c.cloneNode = () => ({ id: c.id, clone: true });
  c.replaceWith = (n) => (c.replaced = n);
  return c;
};

test('openRenderer: WebGL2 by default, never loading three/webgpu', async () => {
  const log = [];
  let loaded = 0;
  const c = canvasStub();
  const o = await openRenderer(c, { antialias: true }, { search: '', nav: NAV, makeWebGL: glMaker(log), loadWebGPU: async () => (loaded++, gpuModule()) });
  assert.equal(o.path, 'webgl');
  assert.equal(o.want, 'webgl');
  assert.equal(o.W, null);
  assert.equal(loaded, 0, 'the WebGL path loads nothing new');
  assert.equal(log[0], c, 'the page canvas itself');
});

test('openRenderer: asked for WebGPU without navigator.gpu falls back to WebGL2 on the same canvas', async () => {
  const log = [];
  let loaded = 0;
  const c = canvasStub();
  const o = await openRenderer(c, {}, { search: '?gpu=webgpu', nav: {}, makeWebGL: glMaker(log), loadWebGPU: async () => (loaded++, gpuModule()) });
  assert.equal(o.path, 'webgl');
  assert.equal(o.want, 'webgpu');
  assert.equal(o.from, 'url');
  assert.match(o.reason, /navigator\.gpu/);
  assert.equal(loaded, 0);
  assert.equal(log[0], c);
  // (the setting asks the same)
  const s = await openRenderer(canvasStub(), {}, { search: '', setting: 'webgpu', nav: {}, makeWebGL: glMaker([]) });
  assert.equal(s.path, 'webgl');
  assert.equal(s.from, 'setting');
});

test('openRenderer: an init that fails, or three choosing its WebGL2 backend, falls back on a fresh canvas', async () => {
  for (const opts of [{ initThrows: true }, { backendWebGPU: false }]) {
    const log = [];
    const M = gpuModule(opts);
    const c = canvasStub();
    const o = await openRenderer(c, {}, { search: '?gpu=webgpu', nav: NAV, makeWebGL: glMaker(log), loadWebGPU: async () => M });
    assert.equal(o.path, 'webgl', JSON.stringify(opts));
    assert.ok(o.reason.length > 0);
    assert.equal(M.made[0].disposed, true, 'the WebGPU renderer freed');
    assert.ok(c.replaced?.clone, 'the canvas replaced by a copy (its context type is taken)');
    assert.equal(log[0], c.replaced, 'WebGL2 on the copy');
  }
  // (loading the module failing: no renderer made, the same canvas)
  const log = [];
  const c = canvasStub();
  const o = await openRenderer(c, {}, { search: '?gpu=webgpu', nav: NAV, makeWebGL: glMaker(log), loadWebGPU: async () => { throw new Error('404'); } });
  assert.equal(o.path, 'webgl');
  assert.match(o.reason, /404/);
  assert.equal(log[0], c);
});

test('openRenderer: WebGPU where there is one, initialised, onWebGPU called with the module', async () => {
  const M = gpuModule();
  let hooked = null;
  const o = await openRenderer(canvasStub(), { antialias: false }, { search: '?gpu=webgpu', nav: NAV, makeWebGL: glMaker([]), loadWebGPU: async () => M, onWebGPU: (r, w) => (hooked = [r, w]) });
  assert.equal(o.path, 'webgpu');
  assert.equal(o.W, M);
  assert.equal(o.renderer, M.made[0]);
  assert.equal(o.renderer.params.antialias, false);
  assert.deepEqual(hooked, [o.renderer, M]);
});

/* ------------------------------------------------------------- the adapter ------------------------------------------------------------- */

test('the adapter: WebGL answers as the code read them before, WebGPU its own', () => {
  const exts = new Set(['KHR_parallel_shader_compile']);
  const gl = { getExtension: (n) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 7 } : null), getParameter: (k) => (k === 7 ? 'ANGLE (NVIDIA RTX 3060)' : null) };
  const program = { isReady: () => true };
  const props = new Map([['m', { currentProgram: program }]]);
  const R = {
    isWebGLRenderer: true,
    getContext: () => gl,
    extensions: { has: (n) => exts.has(n) },
    capabilities: { getMaxAnisotropy: () => 8, maxTextures: 16 },
    properties: { get: (m) => props.get(m) },
  };
  const G = { isWebGPURenderer: true, getMaxAnisotropy: () => 16, backend: { device: { limits: { maxSampledTexturesPerShaderStage: 48 }, adapterInfo: { vendor: 'nvidia', architecture: 'ampere', description: '', type: 'discrete GPU' } } } };
  assert.equal(A.isWebGL(R), true);
  assert.equal(A.isWebGPU(G), true);
  assert.equal(A.isRendererObject(R) && A.isRendererObject(G) && A.isRendererObject({ isRenderer: true }), true);
  assert.equal(A.isRendererObject({}), false);
  assert.equal(A.glOf(R), gl);
  assert.equal(A.glOf(G), null);
  assert.equal(A.hasExtension(R, 'KHR_parallel_shader_compile'), true);
  assert.equal(A.hasExtension(G, 'KHR_parallel_shader_compile'), false);
  assert.equal(A.parallelCompile(R), true);
  assert.equal(A.parallelCompile(G), false);
  assert.equal(A.maxAnisotropy(R), 8);
  assert.equal(A.maxAnisotropy(G), 16);
  assert.equal(A.maxTextures(R), 16);
  assert.equal(A.maxTextures(G), 48);
  assert.equal(A.maxTextures({ isWebGPURenderer: true }), 16, 'no device limits: 16');
  assert.equal(A.programReady(R, 'm'), true);
  assert.equal(A.programReady(R, 'n'), false);
  assert.equal(A.programReady(G, 'n'), true);
  assert.deepEqual(A.gpuInfo(R), { name: 'ANGLE (NVIDIA RTX 3060)', type: '' });
  assert.deepEqual(A.gpuInfo(G), { name: 'nvidia ampere', type: 'discrete GPU' });
  assert.equal(A.gpuClassFrom(A.gpuInfo(G), () => 'x'), 'discrete');
  assert.equal(A.gpuClassFrom({ type: 'CPU' }, () => 'x'), 'software');
  assert.equal(A.gpuClassFrom({ type: 'integrated GPU' }, () => 'x'), 'integrated');
  assert.equal(A.gpuClassFrom(A.gpuInfo(R), (n) => (/rtx/i.test(n) ? 'discrete' : '?')), 'discrete');
  assert.equal(A.rendererLabel(R), 'WebGL2 · ANGLE (NVIDIA RTX 3060)');
  assert.equal(A.rendererLabel(G), 'WebGPU · nvidia ampere');
  assert.equal(A.rendererLabel(null), 'none');
  // (a PMREM generator: three/webgpu's on WebGPU, once its module is set)
  A.setWebGPUModule(null);
  assert.throws(() => A.makePMREM(G), /not loaded/);
  A.setWebGPUModule({ PMREMGenerator: class { constructor(r) { this.r = r; this.node = true; } } });
  const p = A.makePMREM(G);
  assert.equal(p.node && p.r, G);
  A.setWebGPUModule(null);
});

test('the adapter is what the GL-reading places use (no capabilities/extensions read past it there)', () => {
  const view = read('src/render/view.js');
  for (const f of ['gpuInfo', 'maxTextures', 'parallelCompile', 'programReady', 'makePMREM', 'rendererLabel']) assert.match(view, new RegExp(`\\b${f}\\(`), `view.js uses ${f}`);
  assert.doesNotMatch(view, /capabilities\.maxTextures|extensions\.has\(|new THREE\.PMREMGenerator/);
  assert.doesNotMatch(read('src/render/pbr.js'), /capabilities\.getMaxAnisotropy/);
  assert.match(read('src/render/asyncCompile.js'), /parallelCompile\(renderer\)/);
  assert.doesNotMatch(read('src/render/rendererSet.js'), /instanceof THREE\.WebGLRenderer/);
  const imap = read('scripts/serve.mjs');
  assert.match(imap, /'three\/webgpu'/);
  assert.match(imap, /'three\/tsl'/);
});

/* ------------------------------------------------------------- materials ------------------------------------------------------------- */

const VIAS = new Set([...GPU_RULES.ported.map((p) => p.via), 'three', 'hidden', 'node', 'none']);

test('the rules: every port has a via and what it carries, every left-out thing its reason', () => {
  for (const p of GPU_RULES.ported) {
    assert.ok(p.patch || p.tag, JSON.stringify(p));
    assert.match(p.via, /^tsl:[a-z]+$/);
    assert.ok(typeof p.has === 'string' && p.has.length > 10, `${p.via}: has`);
  }
  for (const n of GPU_RULES.notPorted) {
    assert.ok(typeof n.what === 'string' && n.what.length > 2, JSON.stringify(n));
    assert.ok(typeof n.reason === 'string' && n.reason.length > 10, `${n.what}: reason`);
  }
  for (const n of GPU_RULES.postLeft) assert.ok(n.what && n.reason, JSON.stringify(n));
  for (const [patch, via] of Object.entries(TSL_PORTS)) assert.ok(via.startsWith('tsl:'), patch);
});

// The offline compiler: three/webgpu's WGSL node builder on a renderer never initialised (no device in node).
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
SCENE.add(LIGHT);
function compile(m, geo = new THREE.BoxGeometry()) {
  const mesh = new THREE.Mesh(geo, m);
  SCENE.add(mesh);
  try {
    const b = new W.WGSLNodeBuilder(mesh, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = m;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    return { vs: b.vertexShader, fs: b.fragmentShader };
  } finally {
    SCENE.remove(mesh);
  }
}
const CTX = pbrContext(16);
const ENV = { ctx: CTX, fill() {}, wantAll() {} };
/** Compile a classic material's WebGPU version; → { via, fs, errors } (three's console errors and warnings caught). */
function onWebGPU(m, geo) {
  const errors = [];
  const oe = console.error;
  const ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  try {
    const n = nodeMaterialFor(m, ENV);
    const out = compile(n ?? m, geo);
    return { via: portOf(m).via, fs: out.fs, vs: out.vs, errors, n };
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}
const samples = (fs) => (fs.match(/textureSampleGrad|textureSample\b|textureSampleLevel/g) ?? []).length;

test('every library material: a TSL port, compiled to WGSL with no errors', () => {
  for (const k of MATERIAL_KIND_NAMES) {
    for (const opts of [{}, { maps: false }]) {
      const m = mat(k, opts);
      const P = portOf(m);
      assert.ok(VIAS.has(P.via), `${k}: ${P.via}`);
      assert.ok(P.via.startsWith('tsl:'), `${k} ${JSON.stringify(opts)}: ported (${P.via}; lost ${P.lost})`);
      const o = onWebGPU(m);
      assert.deepEqual(o.errors, [], `${k} ${JSON.stringify(opts)}`);
      assert.ok(o.fs.length > 1000, `${k}: a fragment shader`);
    }
  }
});

test('every PBR set: tsl:pbr, world and object space, compiled, its texture taps bounded', () => {
  for (const name of PBR_NAMES) {
    for (const opts of [{}, { space: 'object', color: '#7a4a2a', scale: 0.5 }]) {
      const m = pbrMaterial(name, opts);
      assert.equal(portOf(m).via, 'tsl:pbr', name);
      const o = onWebGPU(m);
      assert.deepEqual(o.errors, [], name);
      assert.ok(samples(o.fs) > 0 && samples(o.fs) <= 24, `${name}: ${samples(o.fs)} taps`);
    }
  }
});

test('the voxel surface, the figure, its stand-in, the cloth, the sea and the sky: their ports compile', async () => {
  const f = (k, n) => new THREE.BufferAttribute(new Float32Array(n * k), k);
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const tg = new THREE.BufferGeometry();
  for (const [nn, k] of [['position', 3], ['normal', 3], ['aPbrIds', 3], ['aPbrCorner', 1], ['aPbrRoof', 1], ['color', 3], ['aGlow', 3], ['aPbrMisc', 4]]) tg.setAttribute(nn, f(k, 3));
  const terrain = onWebGPU(new WorldSurface(new THREE.Group()).material, tg);
  assert.equal(terrain.via, 'tsl:terrain');
  assert.deepEqual(terrain.errors, []);
  // (three layers × three projections × three hex taps × two arrays, the decals' two, the clouds' shadow's three, and the
  // macro variation's far look-up a layer as WebGL's pbrMacroVary: WP-WGPU3D)
  assert.ok(samples(terrain.fs) <= 63, `terrain: ${samples(terrain.fs)} taps`);

  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const og = new THREE.BoxGeometry();
  const n = og.attributes.position.count;
  og.setAttribute('aId', f(1, n));
  og.setAttribute('aG', f(2, n));
  og.setAttribute('aAO', f(1, n));
  const fig = makeOperatorMaterial();
  for (const m of [fig, fig.userData.standIn]) {
    const o = onWebGPU(m, og);
    assert.equal(o.via, 'tsl:figure');
    assert.deepEqual(o.errors, []);
  }
  const { clothMaterial } = await import('../src/operator/clothFigure.js');
  const cg = new THREE.BoxGeometry();
  cg.setAttribute('aCl', f(4, cg.attributes.position.count));
  for (const print of ['stripes', 'check', 'dots', null]) {
    const o = onWebGPU(clothMaterial({ mat: 'cotton', col: '#884422', col2: '#224488', print }), cg);
    assert.equal(o.via, 'tsl:cloth', String(print));
    assert.deepEqual(o.errors, []);
  }
  const { Ocean } = await import('../src/render/ocean.js');
  const oc = new Ocean();
  const sea = onWebGPU(oc.material ?? oc.makeMaterial());
  assert.equal(sea.via, 'tsl:sea');
  assert.deepEqual(sea.errors, []);
  const { SkyRenderer } = await import('../src/render/sky.js');
  const sky = new SkyRenderer(new THREE.Scene());
  const so = onWebGPU(sky.dome.material);
  assert.equal(so.via, 'tsl:sky');
  assert.deepEqual(so.errors, []);
  // (the moon, a ShaderMaterial: its TSL port since stage 2, test/webgpuStage2.test.js; a ShaderMaterial with none is not drawn)
  assert.equal(portOf(sky.moon.material).via, 'tsl:moon');
  assert.equal(nodeMaterialFor(new THREE.ShaderMaterial()).colorWrite, false);
});

test('what has no port: three\'s node material (patches lost, listed), ShaderMaterials hidden, node materials as they are', () => {
  const plain = new THREE.MeshStandardMaterial();
  assert.deepEqual(portOf(plain), { via: 'three', patches: [], lost: [] });
  assert.equal(nodeMaterialFor(plain), null, 'three converts it itself');
  const patched = new THREE.MeshStandardMaterial();
  patched.onBeforeCompile = () => {};
  patched.userData.patches = ['someEffect:1'];
  const P = portOf(patched);
  assert.ok(P.via === 'three' || P.via.startsWith('tsl:'));
  assert.equal(portOf(new THREE.ShaderMaterial()).via, 'hidden');
  assert.equal(portOf(new THREE.RawShaderMaterial()).via, 'hidden');
  assert.equal(portOf(new W.MeshStandardNodeMaterial()).via, 'node');
  assert.equal(portOf(null).via, 'none');
  const h = hiddenMaterial();
  assert.equal(h.isNodeMaterial && h.colorWrite === false && h.depthWrite === false, true);
});

test('the hook: classic materials through nodeMaterialFor, three\'s conversion the fallback, counted', () => {
  const base = [];
  const lib = { fromMaterial: (m) => (base.push(m), m ? { converted: m } : null) };
  const r = { library: lib };
  assert.equal(installNodeMaterials(r, ENV), true);
  assert.equal(installNodeMaterials(r, ENV), false, 'once');
  const before = nodeMaterialStats();
  const plain = new THREE.MeshLambertMaterial();
  assert.deepEqual(lib.fromMaterial(plain), { converted: plain });
  const m = mat('brick');
  const n = lib.fromMaterial(m);
  assert.ok(n.isNodeMaterial && n !== m);
  const s = lib.fromMaterial(new THREE.ShaderMaterial());
  assert.equal(s.colorWrite, false);
  const after = nodeMaterialStats();
  const d = (k) => (after.built[k] ?? 0) - (before.built[k] ?? 0);
  assert.equal(d('three'), 1);
  assert.equal(d('hidden'), 1);
  assert.equal(d(portOf(m).via), 1);
});

test('the WebGL path draws as before: every core material\'s type, fields, patches, program key and uniforms unchanged', () => {
  const now = execFileSync(process.execPath, [fileURLToPath(new URL('webglMaterialsSnap.mjs', import.meta.url))], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const base = JSON.parse(read('test/fixtures/webglMaterials.json'));
  const cur = JSON.parse(now);
  assert.deepEqual(Object.keys(cur).sort(), Object.keys(base).sort());
  for (const k of Object.keys(base)) assert.deepEqual(cur[k], base[k], k);
});

/* ------------------------------------------------------------- post and the bench ------------------------------------------------------------- */

test('node post: builds, takes the presets\' keys, frees', async () => {
  const { NodePost, GRADE_DEFAULTS } = await import('../src/render/nodePost.js');
  const p = new NodePost(R, SCENE, CAM);
  assert.equal(p.programsReady(), true);
  assert.equal(p.precompile(), 0);
  p.grade.material.uniforms.uNight.value = 0.5;
  assert.equal(p.grade.material.uniforms.uNight.value, 0.5);
  for (const k of ['contrast', 'saturation', 'vignette']) assert.ok(Number.isFinite(GRADE_DEFAULTS[k]), k);
  p.configure({ bloom: true, aa: 'fxaa', grade: true, firefly: 2 });
  p.configure({ bloom: false, aa: 'none', grade: false, firefly: 0 });
  // (WP-SSR: three's SSRNode in the graph where the tier's ssr and the TAA are on; none without the TAA)
  p.configure({ bloom: true, aa: 'smaa', grade: true, firefly: 2, taa: { on: true }, ssr: { on: true, maxDist: 40 } });
  assert.ok(p.ssrNode, 'the SSR node built');
  p.configure({ bloom: true, aa: 'smaa', grade: true, firefly: 2, ssr: { on: true, maxDist: 40 } });
  assert.equal(p.ssrNode, null, 'no TAA: no SSR');
  assert.equal(typeof p.dispose, 'undefined', 'not freed by rendererSet (its own free())');
  p.free();
});

test('the bench: --webgpu puts gpu=webgpu on every shot\'s link', () => {
  const o = parseArgs(['--label', 'x', '--webgpu']);
  assert.equal(o.webgpu, true);
  assert.equal(o.gpu, true);
  assert.equal(parseArgs(['--label', 'x']).webgpu, false);
  const shot = BENCH.shots.find((s) => s.group === 'outdoor') ?? BENCH.shots[0];
  const tier = BENCH.tiers.find((t) => shot.tiers === 'all' || shot.tiers.includes(t));
  assert.match(benchUrl('http://localhost:5173/', shot, tier, { gpu: 'webgpu' }), /[?&]gpu=webgpu(&|$)/);
  assert.doesNotMatch(benchUrl('http://localhost:5173/', shot, tier), /gpu=/);
  const plan = planRun({ ...o, only: [shot.id], tiers: [tier] });
  const rows = plan.shots ?? plan;
  assert.ok(Array.isArray(rows) && rows.length > 0);
  for (const r of rows) assert.match(r.url, /gpu=webgpu/);
});
