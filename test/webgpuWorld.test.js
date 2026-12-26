// WP-GPUWORLD (FEAT-332): the world view on WebGPU drawn, not black. Every material drawn into the scene pass's MRT
// (render/nodePost.js: the colour, the TRAA's velocity, the SSR's normal and metalness/roughness) writes every output;
// the pass keeps no target the chain no longer asks for; it is single-sampled where TRAA copies its depth; the hidden
// stand-ins are not drawn at all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { mrt, output, velocity, normalView, metalness, roughness, vec2, vec4, packNormalToRGB, Fn } from 'three/tsl';
import { nodeMaterialFor, portOf, notDrawn, skipHidden, installNodeMaterials } from '../src/render/tslMaterials.js';
import { NodePost, passPlan } from '../src/render/nodePost.js';
import { mat } from '../src/render/materials.js';
import { material as pbrMaterial, pbrContext } from '../src/render/pbr.js';

const CANVAS = { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 };
const R = new W.WebGPURenderer({ canvas: CANVAS });
R._bindings = undefined;
R.hasFeature = () => false;
const NAMES = ['output', 'velocity', 'normal', 'metalrough'];
const RT = new W.RenderTarget(4, 4, { count: NAMES.length, type: THREE.HalfFloatType });
NAMES.forEach((n, i) => (RT.textures[i].name = n));
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
SCENE.add(LIGHT);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };

/** The fragment shader of node material n on obj, built into the scene pass's full MRT (as nodePost.js sets it). */
function mrtFragment(n, obj) {
  R.setRenderTarget(RT);
  R.setMRT(mrt({ output, velocity, normal: packNormalToRGB(normalView), metalrough: vec2(metalness, roughness) }));
  SCENE.add(obj);
  const oe = console.error, ow = console.warn;
  const errors = [];
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    return { fs: b.fragmentShader, errors };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
    R.setRenderTarget(null);
    R.setMRT(null);
  }
}
/** The MRT members a fragment shader writes (output.m0 … m3). */
const written = (fs) => [...new Set(fs.match(/output\.m\d+ =/g) ?? [])].sort();
const ALL = NAMES.map((_, i) => `output.m${i} =`);

test('the control: a node material with a fragmentNode writes only the colour (the invalid pipeline of the black view)', () => {
  const n = new W.MeshBasicNodeMaterial();
  n.fragmentNode = Fn(() => vec4(1, 0, 0, 1))();
  const o = mrtFragment(n, new THREE.Mesh(new THREE.BoxGeometry(), n));
  assert.ok(written(o.fs).length < NAMES.length, 'three leaves a fragmentNode out of the MRT');
});

test('the world view\'s scene-pass materials (the particles, the moon, the sky, the library, a PBR set, three\'s own) write every MRT output', async () => {
  const set = [];
  const { ParticleSystem } = await import('../src/render/particles.js');
  const sys = new ParticleSystem(null, { level: 'low', cap: { lit: 8, glow: 8 } });
  for (const [k, pool] of Object.entries(sys.pools)) set.push([`particles:${k}`, sys.material, pool.geo]);
  const { SkyRenderer } = await import('../src/render/sky.js');
  const sky = new SkyRenderer(new THREE.Scene());
  set.push(['moon', sky.moon.material, sky.moon.geometry], ['dome', sky.dome.material, sky.dome.geometry]);
  set.push(['mat:brick', mat('brick'), new THREE.BoxGeometry()], ['pbr:brick', pbrMaterial('brick'), new THREE.BoxGeometry()]);
  for (const [name, m, geo] of set) {
    const n = nodeMaterialFor(m, ENV);
    assert.ok(n?.isNodeMaterial, name);
    assert.equal(n.fragmentNode, null, `${name}: its colour by outputNode/colorNode, never a fragmentNode (left out of the MRT)`);
    const o = mrtFragment(n, new THREE.Mesh(geo, n));
    assert.deepEqual(written(o.fs), ALL, `${name} (${portOf(m).via}) writes every MRT output`);
  }
  // three's own conversion (a plain lit material)
  const lam = new W.MeshLambertNodeMaterial();
  assert.deepEqual(written(mrtFragment(lam, new THREE.Mesh(new THREE.BoxGeometry(), lam)).fs), ALL);
  // no port of the path sets a fragmentNode
  for (const f of ['tslFx', 'tslLook', 'tslMaterials', 'tslFur', 'tslGroom', 'tslSea', 'tslShore', 'tslFace', 'tslBody', 'tslHand', 'tslPbr', 'tslAir', 'tslAerial', 'tslCaustics', 'tslFog', 'tslVertexPaint']) {
    let src = '';
    try {
      src = readFileSync(new URL(`../src/render/${f}.js`, import.meta.url), 'utf8');
    } catch {
      continue;
    }
    assert.doesNotMatch(src, /\.fragmentNode\s*=/, `${f}.js sets no fragmentNode`);
  }
});

test('the hidden stand-ins: not drawn in any pass (the classic material\'s pipeline skipped before it is built)', () => {
  const sm = new THREE.ShaderMaterial({ vertexShader: 'void main(){}', fragmentShader: 'void main(){}' });
  assert.equal(portOf(sm).via, 'hidden');
  assert.equal(notDrawn(sm), true);
  assert.equal(notDrawn(mat('brick')), false);
  assert.equal(notDrawn(new W.MeshBasicNodeMaterial()), false);
  const calls = [];
  const r = { setRenderObjectFunction: (f) => (r.fn = f), getRenderObjectFunction: () => null, renderObject: (o, s, c, g, m) => calls.push(m) };
  assert.equal(skipHidden(r), true);
  assert.equal(skipHidden(r), false, 'once');
  r.fn({}, SCENE, CAM, null, sm);
  const brick = mat('brick');
  r.fn({}, SCENE, CAM, null, brick);
  assert.deepEqual(calls, [brick]);
  // installed with the node materials, after the smoke's sprites (its points not skipped: drawn as sprites)
  const lib = { fromMaterial: () => null };
  const r2 = { library: lib, setRenderObjectFunction: (f) => (r2.fn = f), getRenderObjectFunction: () => r2.fn ?? null, renderObject: (o, s, c, g, m) => calls.push(m) };
  installNodeMaterials(r2, ENV);
  assert.ok(r2.__tslSkipHidden && r2.__tslSprites);
  assert.equal(r2.library.fromMaterial(sm).name, 'tsl:hidden');
  assert.equal(notDrawn(sm), true);
});

test('the scene pass: its targets exactly the chain\'s outputs as the tier steps down, single-sampled where TRAA copies its depth', () => {
  for (const o of [{ taa: true, ssr: {}, so: false }, { taa: true }, { taa: false }, { so: true, taa: true }, { taa: false, vfog: {} }]) {
    const p = passPlan(o);
    assert.equal(p.names[0], 'output');
    assert.equal(p.names.includes('velocity'), !!o.taa);
    if (o.taa || o.ssr || o.so || o.vfog) assert.equal(p.samples, 0, JSON.stringify(o));
  }
  assert.equal(passPlan({}).samples, null, 'the renderer\'s own MSAA where nothing reads the depth');
  const r = new W.WebGPURenderer({ canvas: CANVAS, antialias: true });
  const P = new NodePost(r, new THREE.Scene(), new THREE.PerspectiveCamera());
  const check = (why) => {
    const S = P.scenePass;
    const tex = S.renderTarget.textures.map((t) => t.name).sort();
    const outs = Object.keys(S.getMRT()?.outputNodes ?? { output: 1 }).sort();
    assert.deepEqual(tex, outs, `${why}: every target has its output and no output is left without one`);
    assert.deepEqual(tex, [...passPlan(P.options).names].sort(), why);
    // (TRAA copies the pass's depth into its single-sampled history: the copy between equal sample counts)
    if (P.options.taa) assert.equal(S.options.samples, 0, `${why}: the pass single-sampled under TRAA`);
  };
  const base = { bloom: true, aa: 'smaa', grade: true, vfog: null };
  P.configure({ ...base, taa: { on: true }, ssr: { on: true, maxDist: 10 } });
  check('ultra: TAA and SSR');
  const first = P.scenePass;
  P.configure({ ...base, taa: { on: true } });
  check('high: the SSR off');
  assert.notEqual(P.scenePass, first, 'a new pass for fewer outputs');
  P.configure({ ...base, taa: { on: true }, taaOff: true });
  check('the TAA off (the cinema, ?taa=0)');
  const kept = P.scenePass;
  P.toneChanged();
  assert.equal(P.scenePass, kept, 'the tone curve: the same pass');
  P.free();
});
