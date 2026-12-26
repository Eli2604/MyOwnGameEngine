// The WebGPU path, stage 3 (FEAT-332, AAA roadmap A15, WP-WGPU3D; docs/engine/rendering/renderer-core.md "The WebGPU
// path"): the PBR sets' weathering (dirt in the crevices and near the ground, moss on what faces up), the large-scale
// variation against visible tiling (pbrMacroVary), the voxel surface's height blend and its roof light (PBR_ROOF_GLSL) in
// TSL (render/tslPbr.js), driven by the same uniforms as WebGL's PBR_GLSL; each compiled to WGSL in node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { float } from 'three/tsl';
import * as W from 'three/webgpu';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { nodeMaterialFor, portOf } from '../src/render/tslMaterials.js';
import { PBR_GLSL_HELD, withRoof } from '../src/render/tslPbr.js';
import { pbrLayerRows } from '../src/render/tslLook.js';
import { material as pbrMaterial, pbrContext, PBR_GLSL, PBR_ROOF_GLSL, PBR_UNIFORMS, pbrMacro } from '../src/render/pbr.js';
import { HEIGHT_BLEND } from '../src/render/groundBlend.js';
import { WorldSurface } from '../src/render/worldSurface.js';

const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
function onWebGPU(m, geo = new THREE.BoxGeometry()) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  const n = nodeMaterialFor(m, ENV) ?? m;
  const obj = new THREE.Mesh(geo, n);
  SCENE.add(obj);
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
    return { via: portOf(m).via, n, fs: b.fragmentShader, buffers: uniformBuffersPerStage(b), nodes: [...b.nodes], errors };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
  }
}
const taps = (fs) => (fs.match(/textureSampleGrad|textureSample\b|textureSampleLevel/g) ?? []).length;
const terrainGeo = () => {
  const tg = new THREE.BufferGeometry();
  for (const [nn, k] of [['position', 3], ['normal', 3], ['aPbrIds', 3], ['aPbrCorner', 1], ['aPbrRoof', 1], ['color', 3], ['aGlow', 3], ['aPbrMisc', 4]]) tg.setAttribute(nn, new THREE.BufferAttribute(new Float32Array(3 * k), k));
  return tg;
};
test('the numbers: every GLSL literal the TSL port repeats is in PBR_GLSL or PBR_ROOF_GLSL as written', () => {
  // (the voxel pbrMain's own lines are in injectPBR's template: the file's text)
  const glsl = PBR_GLSL + PBR_ROOF_GLSL + readFileSync(new URL('../src/render/pbr.js', import.meta.url), 'utf8');
  for (const [k, s] of Object.entries(PBR_GLSL_HELD)) assert.ok(glsl.includes(s), `${k}: ${s}`);
  // (the CPU twin of the macro noise, pbrMacro, still reads the same five octaves the GLSL and the port do)
  const m = pbrMacro(3.7, 1.2, 2);
  for (const v of Object.values(m)) assert.ok(v >= 0 && v <= 1);
});

test('a PBR set on WebGPU: the weathering and the macro variation compiled from the same uniforms as WebGL', () => {
  const m = pbrMaterial('roofTiles', { dirt: 0.7, moss: 0.4, groundY: 2 });
  const o = onWebGPU(m);
  assert.equal(o.via, 'tsl:pbr');
  assert.deepEqual(o.errors, []);
  // the macro's and the moss's own numbers in the WGSL (the stain's tint, the moss's two greens)
  for (const s of ['0.62', '0.55', '0.075', '0.018', '0.035', '0.0973']) assert.ok(o.fs.includes(s), s);
  // one more tap a layer than stage 2's (the far quarter-frequency look-up), as WebGL's pbrMacroVary
  assert.ok(taps(o.fs) <= 24, `PBR set taps: ${taps(o.fs)}`);
  for (const st of ['vertex', 'fragment']) assert.ok(o.buffers[st] <= GPU_RULES.limits.uniformBuffersPerStage, `${st}: ${o.buffers[st]}`);
  // the same objects: the tier's macro switch, the world's moss, the material's weathering and the layers' tables
  const nodes = o.nodes;
  const refs = nodes.filter((n) => typeof n.property === 'string');
  assert.ok(refs.some((n) => n.object === PBR_UNIFORMS.uPbrMacro), 'uPbrMacro read');
  assert.ok(refs.some((n) => n.object === PBR_UNIFORMS.uPbrMoss), 'uPbrMoss read');
  assert.ok(refs.some((n) => /uPbrWeather/.test(n.property ?? '')), 'the material\'s uPbrWeather read');
  assert.ok(refs.some((n) => /uPbrNrm/.test(n.property ?? '')), 'the material\'s normalScale read');
  assert.ok(nodes.some((n) => n.array === PBR_UNIFORMS.uPbrInfo.value), 'the layers\' moss and dirt (uPbrInfo)');
});

test('the voxel surface on WebGPU: the height blend, the weathering by the top layer, the roof\'s light', () => {
  const t = onWebGPU(new WorldSurface(new THREE.Group()).material, terrainGeo());
  assert.equal(t.via, 'tsl:terrain');
  assert.deepEqual(t.errors, []);
  assert.match(t.fs, /tsl_roof/, 'the roof\'s share as a property the light reads');
  assert.match(t.fs, /tsl_roof = \( clamp\(/, 'the roof\'s share from its attribute, clamped');
  assert.ok(t.fs.includes('0.2126') && t.fs.includes('1.06'), 'the roof\'s grey-warm indirect');
  assert.match(t.fs, /exp2/, 'the height blend (pbrHB)');
  assert.ok(t.fs.includes(String(Number(HEIGHT_BLEND.sharp.toFixed(2)))), 'pbrHB\'s sharpness from groundBlend.js');
  // (stage 2's 59 and the macro's far look-up a layer, as WebGL's)
  assert.ok(taps(t.fs) <= 63, `terrain taps: ${taps(t.fs)}`);
  for (const st of ['vertex', 'fragment']) assert.ok(t.buffers[st] <= GPU_RULES.limits.uniformBuffersPerStage, `${st}: ${t.buffers[st]}`);
  const nodes = t.nodes;
  // (the layers' heights, uPbrHB, in their packed rows' z with the tile, the hex tiling and the decals: WP-GPUWORLD2)
  const rows = pbrLayerRows();
  assert.ok(nodes.includes(rows), 'the layers\' packed rows');
  rows.update({});
  assert.deepEqual(rows.array.map((r) => r.z), PBR_UNIFORMS.uPbrHB.value, 'the layers\' heights (uPbrHB)');
});

test('withRoof: wraps a lit material\'s light model', () => {
  const n = new W.MeshStandardNodeMaterial();
  const before = n.setupLightingModel;
  assert.equal(withRoof(n, float(1)), n);
  assert.notEqual(n.setupLightingModel, before, 'the light model wrapped');
  assert.equal(withRoof(null, float(1)), null);
});

test('the rules: the weathering, macro and roof listed as ported; the parallax occlusion still left', () => {
  const left = GPU_RULES.notPorted.map((e) => e.what).join(' | ');
  assert.doesNotMatch(left, /pbrMacroVary|the roof variant/);
  assert.match(left, /parallax occlusion/);
  const pbr = GPU_RULES.ported.find((p) => p.via === 'tsl:pbr');
  assert.match(pbr.has, /weathering/);
  assert.match(pbr.has, /large-scale variation/);
  const terrain = GPU_RULES.ported.find((p) => p.via === 'tsl:terrain');
  assert.match(terrain.has, /roof/);
});

