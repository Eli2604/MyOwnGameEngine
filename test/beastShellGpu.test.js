// WP-BEASTSHELL (AAA-10's Left: "the beasts' coat shells on WebGPU"): the hoofed beasts' and the fox's hide shells
// (render/beasts.js hideMaterial, 'beasts:1257') drawn on the WebGPU path by their TSL port (render/tslBeastShell.js,
// gpuPath.json `ported` tsl:beast) instead of three's plain node material (their colour, no strands). Built from the very
// materials render/beasts.js makes and compiled to WGSL in node: the shells out by their instance along the normal and the
// kind's flow (aKindF), the groom's length, density and tip (aKindG: the kind's, or an animal's own over it, WP-GROOM2), the
// strands cut, the same uniforms (material.userData.U) and, on a near one's own copy, the coat's map at the vertex; within
// the uniform buffers, vertex buffers and inter-stage variables WebGPU allows; never normalView. The GLSL as before, its
// numbers from the rules (fur.json hideShell) both read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import FUR_RULES from '../src/files/rules/fur.json' with { type: 'json' };
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { portOf, nodeMaterialFor, TSL_PORTS } from '../src/render/tslMaterials.js';
import { BEAST_SHELL_READS } from '../src/render/tslBeastShell.js';
import { buildBeast } from '../src/render/beasts.js';
import { attachCoat, detachCoat } from '../src/render/coatTraceFx.js';
import { vertexBuffersOf, packFor } from '../src/render/gpuVertexBuffers.js';

const LIMIT = GPU_RULES.limits.uniformBuffersPerStage;
const VB_LIMIT = GPU_RULES.vertexBuffers.limit;
/** WebGPU's maxInterStageShaderVariables (16), two kept free for the velocity pass (as test/webgpuFur.test.js). */
const INTER_STAGE = 16 - 2;
const HS = FUR_RULES.hideShell;

// The offline compiler (as test/webgpuFur.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);

/** obj's material's WebGPU version compiled on obj: { n, m, vs, fs, buffers, attrs, refs, textures, errors, locations }. */
function compiled(obj) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  const m = obj.material;
  const n = nodeMaterialFor(m, {});
  obj.material = n;
  const parent = obj.parent;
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
    const refs = new Set(), textures = [];
    for (const x of [...b.updateNodes, ...b.updateBeforeNodes, ...b.updateAfterNodes, ...b.nodes]) {
      if (typeof x.property === 'string') refs.add(x.property);
      if (x.isTextureNode && typeof x.update === 'function') textures.push(x);
    }
    const vstruct = b.vertexShader.match(/struct VaryingsStruct \{([\s\S]*?)\n\}/)?.[1] ?? '';
    const locations = (vstruct.match(/@location\(/g) ?? []).length;
    return { n, m, vs: b.vertexShader, fs: b.fragmentShader, buffers: uniformBuffersPerStage(b), attrs: b.getAttributesArray(), refs, textures, errors, locations };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
    if (parent) parent.add(obj);
    obj.material = m;
  }
}
function buffersAfterPacking(o, obj) {
  const geo = obj.geometry;
  const before = vertexBuffersOf(o.attrs, geo, obj).count;
  if (before > VB_LIMIT) packFor(geo, o.attrs, obj, VB_LIMIT);
  return { before, after: vertexBuffersOf(o.attrs, geo, obj).count };
}
const hideOf = (F) => F.merged[0];

/** The common checks of a hide's port: compiled, instanced and skinned, its reads, within WebGPU's limits. */
function checkHide(F, label) {
  const mesh = hideOf(F);
  assert.ok(mesh.isSkinnedMesh && mesh.geometry.isInstancedBufferGeometry, `${label}: a skinned, instanced hide`);
  assert.equal(portOf(mesh.material).via, 'tsl:beast', label);
  const o = compiled(mesh);
  assert.deepEqual(o.errors, [], label);
  assert.match(o.n.name, /\(tsl:beast\)$/);
  assert.ok(o.n.isMeshPhysicalNodeMaterial, `${label}: the physical material's sheen kept`);
  assert.match(o.fs, /discard/, `${label}: the strands cut out`);
  assert.match(o.fs, /dpdx|dpdxFine|dpdxCoarse/, `${label}: the bump and the strands' scale from the derivatives`);
  for (const k of BEAST_SHELL_READS.uniforms) assert.ok(o.refs.has(`userData.U.${k}.value`), `${label} ${k}: ${[...o.refs].join(', ')}`);
  for (const a of [...BEAST_SHELL_READS.attributes, 'position', 'normal', 'color', 'skinIndex', 'skinWeight']) assert.ok(o.attrs.some((x) => x.name === a), `${label}: ${a}`);
  assert.equal(o.n.vertexColors, false, `${label}: its colour by vertex taken in before the pattern`);
  for (const st of ['vertex', 'fragment']) assert.ok(o.buffers[st] <= LIMIT, `${label} ${st}: ${o.buffers[st]} uniform buffers (limit ${LIMIT})`);
  const vb = buffersAfterPacking(o, mesh);
  assert.ok(vb.after <= VB_LIMIT, `${label}: ${vb.before} → ${vb.after} vertex buffers`);
  assert.ok(o.locations <= INTER_STAGE, `${label}: ${o.locations} inter-stage locations`);
  // the uniforms the very ones the GLSL is given (driven the same: the season, the sway's time)
  assert.equal(o.m.userData.U.uCoatWx, F.T.hideMat.userData.U.uCoatWx);
  // (the WebGL material as it was: its patch)
  assert.equal(typeof mesh.material.onBeforeCompile, 'function');
  return o;
}

/* ------------------------------------------------------------------ the rules ------------------------------------------------------------------ */

test('the rules: the hide shells ported (tsl:beast), no longer listed as left; the apes\' coats too since (tsl:ape, WP-APESHELL)', () => {
  assert.equal(TSL_PORTS['beasts:1257'], 'tsl:beast');
  const e = GPU_RULES.ported.find((x) => x.patch === 'beasts:1257');
  assert.ok(e && e.has.length > 200 && /tslBeastShell/.test(e.has));
  const left = JSON.stringify(GPU_RULES.notPorted);
  assert.ok(!left.includes("'beasts:1257'"), 'not left');
  assert.equal(TSL_PORTS['apes:144'], 'tsl:ape', 'the apes\' coats ported since (WP-APESHELL: test/apeShellGpu.test.js)');
});

/* ------------------------------------------------------------------ the hides ------------------------------------------------------------------ */

test('a deer\'s hide: the shells out by aShell, its kind\'s groom, the strands cut, the same uniforms, within the limits', () => {
  const F = buildBeast('deer', 'redDeer', 1, { seed: 0.1 });
  assert.ok(F, 'the deer\'s figure read');
  assert.ok(!F.T.bare, 'a coat with fur');
  const o = checkHide(F, 'deer');
  // no coat map on the kind's shared hide: none read
  assert.ok(!o.vs.includes('textureLoad') && !o.vs.includes('textureSampleLevel'), 'no map at the vertex on the shared hide');
});

test('a fox\'s hide: compiled as the deer\'s (its own groom flow and tips)', () => {
  const F = buildBeast('fox', 'fox', 1, { seed: 0.2 });
  assert.ok(F, 'the fox\'s figure read');
  checkHide(F, 'fox');
  // its kind's groom on the hide: its tips and flow arrays there
  const g = hideOf(F).geometry;
  assert.equal(g.attributes.aKindG.itemSize, 4);
  assert.equal(g.attributes.aKindF.itemSize, 3);
});

test('a horse with its own groom: its own shells (aKindG, aKindF its own) drawn by the same port', () => {
  const T0 = buildBeast('horse', 'bay', 1, { seed: 0.3 });
  const F = buildBeast('horse', 'bay', 1, { seed: 0.4, groom: { regions: { trunk: { len: 0.006, dens: 0.5 } }, flow: { leg: [0, 0, -1] } } });
  assert.ok(F && F.lods !== T0.T.lods, 'its own levels (render/beasts.js setBeastGroom)');
  const g = hideOf(F).geometry, g0 = T0.T.lods[0];
  assert.notEqual(g.attributes.aKindG, g0.attributes.aKindG, 'its own groom');
  assert.notEqual(g.attributes.aKindF, g0.attributes.aKindF, 'its own flow');
  const o = checkHide(F, 'horse (own groom)');
  // one material for the kind and the animal with its own groom: the groom is in the attributes, not the program
  assert.equal(F.T.hideMat, T0.T.hideMat);
  assert.ok(o.attrs.some((x) => x.name === 'aKindG') && o.attrs.some((x) => x.name === 'aKindF'));
});

test('a near horse\'s own copy with its coat map: the map read at the vertex and followed', () => {
  const F = buildBeast('horse', 'bay', 1, { seed: 0.5 });
  const T = attachCoat(F, { N: 32 });
  assert.ok(T, 'its coat\'s map');
  const mesh = hideOf(F);
  assert.notEqual(mesh.material, F.T.hideMat, 'its own copy');
  const o = checkHide(F, 'horse (coat map)');
  assert.ok(o.vs.includes('textureLoad') || o.vs.includes('textureSampleLevel'), 'the coat\'s map read at the vertex');
  assert.ok(o.refs.has('userData.coatU.uCtOn.value'), 'uCtOn');
  assert.ok(o.attrs.some((x) => x.name === 'aCtUv'), 'aCtUv');
  const taps = o.textures.filter((t) => t.value?.image?.width === 1);
  assert.ok(taps.length >= 3, 'the map\'s taps');
  for (const t of taps) t.update({});
  for (const t of taps) assert.equal(t.value, mesh.material.userData.coatU.uCt.value, 'its own map');
  detachCoat(F);
});

/* ------------------------------------------------------------------ the numbers ------------------------------------------------------------------ */

test('the GLSL as before, its numbers and the port\'s from the rules (fur.json hideShell); never normalView in the port', () => {
  const F = buildBeast('deer', 'redDeer', 1, { seed: 0.6 });
  const sh = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <normal_fragment_maps>\n#include <color_fragment>\n#include <emissivemap_fragment>\n#include <lights_fragment_end>',
  };
  F.T.hideMat.onBeforeCompile(sh);
  const v = sh.vertexShader, f = sh.fragmentShader;
  // (the lines the GLSL had before WP-BEASTSHELL, with the rules' values)
  assert.equal(HS.winter, 0.5);
  assert.deepEqual([HS.droop, HS.cut, HS.fine, HS.strand, HS.root, HS.bump], [[0.25, 0.9], [0.9, 0.08], [0.35, 1.1], [0.86, 0.24, 0.98], [0.3, 0.006], 60]);
  assert.ok(v.includes('float hairL = aHair.x * aKindG.x * (1.0 + 0.5 * clamp(uCoatWx.z, 0.0, 1.0));'));
  assert.ok(v.includes('transformed.y -= aShell * aShell * hairL * (0.25 + 0.9 * aHair.z);'));
  assert.ok(v.includes('transformed.x += aShell * aHair.z * aHair.x * 0.6 * sin(uTime * 2.3 + position.z * 9.0 + position.y * 5.0);'));
  assert.ok(f.includes('if (vHair.z > 0.75) cp *= vec3(1.0, 0.07, 1.0);'));
  assert.ok(f.includes('else if (vHair.z > 0.25) cp *= vec3(1.0, 0.4, 1.0);'));
  assert.ok(f.includes('float fine = smoothstep(0.35, 1.1, length(fwidth(cp)));'));
  assert.ok(f.includes('if (vShell > 0.01 && (len < vShell * 0.9 + 0.08 || vShell > 1.05 - fine)) discard;'));
  // (WP-FURCLOSE2: the close rung's own shade and root occlusion, render/furClose.js fcV, fcAo)
  assert.ok(f.includes('c *= mix(0.86 + 0.24 * fcV(fh(q + 3.7)), 0.98, fine) * fcAo;'));
  assert.ok(f.includes('c *= 1.0 - 0.3 * (1.0 - vShell) * step(0.006, vHair.x) * (1.0 - fine);'));
  assert.ok(f.includes('vec2(dFdx(h), dFdy(h)) * 60.0'));
  // the port reads the same rules
  const tsl = readFileSync(new URL('../src/render/tslBeastShell.js', import.meta.url), 'utf8');
  for (const k of ['HS.winter', 'HS.droop[0]', 'HS.droop[1]', 'HS.sway.k', 'HS.sway.speed', 'HS.stretch.mane[0]', 'HS.stretch.long[1]', 'HS.cut[0]', 'HS.fine[0]', 'HS.strand[0]', 'HS.root[0]', 'HS.bump', 'aKindF.mul(LEAN)', 'SH.self', 'SH.contact'])
    assert.ok(tsl.includes(k), `tslBeastShell.js: ${k}`);
  // (the WebGPU rule: the base normal from surfaceNormalView or the geometry's, never normalView)
  const code = tsl.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(code, /\bnormalView\b/);
  assert.match(code, /surfaceNormalView\(\)/);
});
