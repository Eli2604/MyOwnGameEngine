// The aerial perspective on the WebGPU path (FEAT-332, AAA roadmap A15, WP-WGPU4; docs/engine/rendering/renderer-core.md
// "The WebGPU path"): render/tslAerial.js's node in the scene's fog slot, on the terrain, the buildings, the trees and the
// figures, reading the same uniforms and sky table as WebGL's fog chunks (render/aerialPerspective.js), which are unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { aerialFogNode, fogUniforms } from '../src/render/tslAerial.js';
import { nodeMaterialFor, portOf } from '../src/render/tslMaterials.js';
import { AERIAL, AERIAL_BINS, AERIAL_ROWS, AERIAL_FRAGMENT, AERIAL_PARS_FRAGMENT, AERIAL_VERTEX, setAerial } from '../src/render/aerialPerspective.js';
import { mat } from '../src/render/materials.js';
import { material as pbrMaterial, pbrContext } from '../src/render/pbr.js';
import { GPU_RULES } from '../src/render/gpuPath.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// The offline compiler (as test/webgpuPath.test.js), with the scene's fog slot given the node.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
SCENE.fog = new THREE.FogExp2(0x808890, 0.002);
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
SCENE.add(LIGHT);
const FOG = aerialFogNode(() => SCENE.fog);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
function onWebGPU(m, geo = new THREE.BoxGeometry(), fogNode = FOG) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  const n = nodeMaterialFor(m, ENV) ?? m;
  const mesh = new THREE.Mesh(geo, n);
  SCENE.add(mesh);
  try {
    const b = new W.WGSLNodeBuilder(mesh, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT]);
    b.environmentNode = null;
    b.fogNode = n.fog === false ? null : fogNode;
    b.build();
    return { via: portOf(m).via, fs: b.fragmentShader, errors };
  } finally {
    SCENE.remove(mesh);
    console.error = oe;
    console.warn = ow;
  }
}
const [NA, NR] = AERIAL_BINS;
/** The node's marks in a fragment shader: the sky table (NA × NR vec3s, padded to vec4), the azimuth's acos by the bins. */
function hasAerial(fs) {
  return fs.includes(`array< vec4<f32>, ${NA * NR} >`) && /acos\(/.test(fs) && /asin\(/.test(fs) && fs.includes(String((NA - 1) / Math.PI));
}

test('the node on the terrain, the buildings, the trees and the figures (compiled to WGSL, no errors)', async () => {
  const f = (k, n) => new THREE.BufferAttribute(new Float32Array(n * k), k);
  const cases = [];
  // the terrain: the voxel world's smooth surface
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const tg = new THREE.BufferGeometry();
  for (const [nn, k] of [['position', 3], ['normal', 3], ['aPbrIds', 3], ['aPbrCorner', 1], ['aPbrRoof', 1], ['color', 3], ['aGlow', 3], ['aPbrMisc', 4]]) tg.setAttribute(nn, f(k, 3));
  cases.push(['terrain', new WorldSurface(new THREE.Group()).material, tg, 'tsl:terrain']);
  // the buildings: the PBR sets and the library's
  cases.push(['building (pbr)', pbrMaterial('brick', {}), undefined, 'tsl:pbr']);
  cases.push(['building (library)', mat('stone', { maps: false }), undefined, null]);
  // the trees: their bark and leaves (patched on WebGL: three's node version here)
  const { barkMaterial } = await import('../src/render/trees.js');
  cases.push(['tree bark', barkMaterial('oak', {}, false), undefined, null]);
  // the figures
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const og = new THREE.BoxGeometry();
  const n = og.attributes.position.count;
  og.setAttribute('aId', f(1, n));
  og.setAttribute('aG', f(2, n));
  og.setAttribute('aAO', f(1, n));
  cases.push(['figure', makeOperatorMaterial(), og, 'tsl:figure']);
  for (const [name, m, geo, via] of cases) {
    const o = onWebGPU(m, geo);
    if (via) assert.equal(o.via, via, name);
    assert.deepEqual(o.errors, [], name);
    assert.ok(hasAerial(o.fs), `${name}: the aerial perspective in its fragment`);
    // without the node (no fog slot), none of it
    assert.ok(!hasAerial(onWebGPU(m, geo, null).fs), `${name}: only through the fog slot`);
  }
});

test('the same uniforms and table as WebGL: AERIAL read each render, no fog no aerial perspective', () => {
  const dome = (d, out) => ((out[0] = 0.2 + 0.1 * d[0]), (out[1] = 0.3 + 0.2 * d[1]), (out[2] = 0.6 + 0.05 * d[2]), out);
  setAerial({ strength: 0.8, fogShare: 0.6, sunXZ: [0, 2], ext: [1e-4, 2e-4, 4e-4], skyAt: dome });
  const U = FOG.aerial;
  for (const k of ['fogK', 'apParams', 'apExt', 'apSky']) U[k].update({});
  assert.deepEqual(U.apParams.value.toArray(), Array.from(AERIAL.apParams));
  assert.deepEqual(U.apExt.value.toArray(), Array.from(AERIAL.apExt));
  assert.equal(U.apSky.array.length, NA * NR);
  U.apSky.array.forEach((v, i) => assert.deepEqual(v.toArray(), Array.from(AERIAL.apSky.subarray(i * 3, i * 3 + 3))));
  assert.deepEqual(U.fogK.value.toArray(), [1, 0.002, 0, 0]);
  assert.equal(U.fogColor.value.getHex(), 0x808890);
  // the range fog read too, and no fog: the aerial perspective off as on WebGL without USE_FOG
  assert.deepEqual(fogUniforms(new THREE.Fog(0xffffff, 10, 900), new THREE.Color(), new THREE.Vector4()).toArray(), [2, 0, 10, 900]);
  const keep = SCENE.fog;
  SCENE.fog = null;
  for (const k of ['fogK', 'apParams']) U[k].update({});
  assert.equal(U.fogK.value.x, 0);
  assert.equal(U.apParams.value.x, 0);
  assert.equal(U.apParams.value.y, 0);
  SCENE.fog = keep;
  setAerial({ strength: 0 });
  // the table's rows by the same elevations
  const src = read('src/render/tslAerial.js');
  assert.match(src, /AERIAL_ROWS/);
  assert.ok(AERIAL_ROWS.length === NR);
});

test('WebGL unchanged: three\'s fog chunks are still the aerial perspective\'s, the view gives WebGPU the same switch', () => {
  assert.equal(THREE.ShaderChunk.fog_fragment, AERIAL_FRAGMENT);
  assert.equal(THREE.ShaderChunk.fog_pars_fragment, AERIAL_PARS_FRAGMENT);
  assert.equal(THREE.ShaderChunk.fog_vertex, AERIAL_VERTEX);
  const view = read('src/render/view.js');
  assert.match(view, /this\.scene\.fogNode = N\.aerialFogNode\(\(\) => this\.scene\.fog\)/);
  assert.doesNotMatch(view, /skyLut\?\.aerial > 0 && !this\.webgpu/, 'the haze stands down for the aerial perspective on both paths');
  assert.doesNotMatch(view, /skyR\.aerial\(!this\.webgpu/, 'the sky\'s table set on both paths');
  assert.match(read('src/render/aerialPerspective.js'), /The WebGPU path \(TSL\): render\/tslAerial\.js/);
  assert.ok(JSON.stringify(GPU_RULES.shared).includes('the aerial perspective'));
  assert.ok(!JSON.stringify(GPU_RULES.notPorted).includes('the aerial perspective (FEAT-345'), 'no longer left');
});
