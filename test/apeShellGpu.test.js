// WP-APESHELL (AAA-10's Left after WP-BEASTSHELL: "the apes' coat shells on WebGPU"): the apes' and monkeys' coat, their
// skin and shells of hair in one material (render/apes.js coatMaterial, 'apes:144'), drawn on the WebGPU path by its TSL
// port (render/tslApeShell.js, gpuPath.json `ported` tsl:ape) instead of three's plain node material (their colour, no
// strands, no eyes). Built from the very figures render/apes.js and render/monkeys.js draw (a chimpanzee's, a macaque's)
// and compiled to WGSL in node: the shells out by their instance along the normal and the kind's flow (aKindF), the groom's
// length, density and tip (aKindG), the strands cut, the same uniforms (material.userData.U) and, on a near one's own copy,
// the coat's map at the vertex; within the uniform buffers, vertex buffers and inter-stage variables WebGPU allows; never
// normalView. The GLSL as before (its lines as written), its numbers those of the rules (fur.json apeShell) the port reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import FUR_RULES from '../src/files/rules/fur.json' with { type: 'json' };
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { portOf, nodeMaterialFor, TSL_PORTS } from '../src/render/tslMaterials.js';
import { APE_SHELL_READS } from '../src/render/tslApeShell.js';
import { ApeRenderer, coatMaterial, COAT_SHEEN } from '../src/render/apes.js';
import { MonkeyRenderer } from '../src/render/monkeys.js';
import { attachCoat, detachCoat } from '../src/render/coatTraceFx.js';
import { loadSpeciesPresets } from '../src/sim/groomPresets.js';
import { vertexBuffersOf, packFor } from '../src/render/gpuVertexBuffers.js';
import { patchesOf } from '../src/render/shaderPatch.js';

const LIMIT = GPU_RULES.limits.uniformBuffersPerStage;
const VB_LIMIT = GPU_RULES.vertexBuffers.limit;
/** WebGPU's maxInterStageShaderVariables (16), two kept free for the velocity pass (as test/webgpuFur.test.js). */
const INTER_STAGE = 16 - 2;
const AS = FUR_RULES.apeShell;

// The offline compiler (as test/beastShellGpu.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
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

/** A near chimpanzee (render/apes.js) and a near macaque (render/monkeys.js), drawn a few frames: their skin and hair. */
async function figures() {
  await loadSpeciesPresets();
  const A = new ApeRenderer(new THREE.Group());
  const apes = [{ species: 'chimpanzee', role: 'adult', size: 1, p: [0, 0, 0], yaw: 0, anim: 'stand', phase: 0, seed: 0.1 }];
  // (one world for every frame, as test/coatTrace.test.js: a new world object clears the renderer's figures, ApeRenderer.update)
  const wA = { apes };
  for (let i = 0; i < 4; i++) A.update(wA, i / 60, 1 / 60, new THREE.Vector3(0, 1.3, 2));
  const M = new MonkeyRenderer(new THREE.Group());
  const monkeys = [{ species: 'macaque', p: [0, 0, 0], yaw: 0, anim: 'sit', phase: 0, seed: 0.2, size: 1 }];
  const wM = { monkeys };
  for (let i = 0; i < 4; i++) M.update(wM, i / 60, 1 / 60, new THREE.Vector3(0, 0.5, 1));
  return { chimp: A.figs.get(apes[0]), macaque: [...M.figs.values()][0] };
}
let FIGS = null;
const figs = async () => (FIGS ??= await figures());

/** The common checks of the coat's port on a mesh (its skin, or its shells of hair). */
function checkCoat(mesh, label, { shells }) {
  assert.ok(mesh?.isSkinnedMesh && mesh.geometry.isInstancedBufferGeometry, `${label}: a skinned, instanced coat`);
  assert.equal(portOf(mesh.material).via, 'tsl:ape', label);
  const o = compiled(mesh);
  assert.deepEqual(o.errors, [], label);
  assert.match(o.n.name, /\(tsl:ape\)$/);
  assert.ok(o.n.isMeshPhysicalNodeMaterial, `${label}: the physical material's sheen kept`);
  assert.ok(o.n.sheenNode, `${label}: the hair's sheen on the sheen`);
  assert.match(o.fs, /discard/, `${label}: the strands cut out`);
  assert.match(o.fs, /dpdx|dpdxFine|dpdxCoarse/, `${label}: the creases' bump and the tufts' scale from the derivatives`);
  for (const k of APE_SHELL_READS.uniforms) assert.ok(o.refs.has(`userData.U.${k}.value`), `${label} ${k}: ${[...o.refs].join(', ')}`);
  for (const a of [...APE_SHELL_READS.attributes, 'position', 'normal', 'color', 'skinIndex', 'skinWeight']) assert.ok(o.attrs.some((x) => x.name === a), `${label}: ${a}`);
  assert.equal(o.n.vertexColors, false, `${label}: its colour by vertex taken in by the port`);
  for (const st of ['vertex', 'fragment']) assert.ok(o.buffers[st] <= LIMIT, `${label} ${st}: ${o.buffers[st]} uniform buffers (limit ${LIMIT})`);
  const vb = buffersAfterPacking(o, mesh);
  assert.ok(vb.after <= VB_LIMIT, `${label}: ${vb.before} → ${vb.after} vertex buffers`);
  assert.ok(o.locations <= INTER_STAGE, `${label}: ${o.locations} inter-stage locations`);
  // the uniforms the very ones the GLSL is given (driven the same: the season and the weather)
  assert.ok(o.m.userData.U.uCoatWx && o.m.userData.U.uDensity, `${label}: userData.U`);
  // (the WebGL material as it was: its patch)
  assert.equal(typeof mesh.material.onBeforeCompile, 'function');
  if (shells) assert.ok(mesh.geometry.userData.shells > 0 && mesh.geometry.instanceCount === mesh.geometry.userData.shells, `${label}: its shells by instance`);
  return o;
}

/* ------------------------------------------------------------------ the rules ------------------------------------------------------------------ */

test('the rules: the apes\' and monkeys\' coat ported (tsl:ape), no longer listed as left', () => {
  assert.equal(TSL_PORTS['apes:144'], 'tsl:ape');
  const e = GPU_RULES.ported.find((x) => x.patch === 'apes:144');
  assert.ok(e && e.has.length > 200 && /tslApeShell/.test(e.has));
  const left = JSON.stringify(GPU_RULES.notPorted);
  assert.ok(!left.includes("'apes:144'"), 'not left');
  assert.ok(left.includes("'animals:1139'"), 'the birds\' feathered panels still left');
});

/* ------------------------------------------------------------------ the coats ------------------------------------------------------------------ */

test('a chimpanzee\'s coat: its skin and its shells of hair by its kind\'s groom, the same uniforms, within the limits', async () => {
  const { chimp: F } = await figs();
  assert.ok(F?.mesh && F.fur, 'its skin and its hair');
  assert.equal(F.fur.material, F.mesh.material, 'one material for both');
  assert.equal(F.mesh.material, coatMaterial(), 'the kind\'s shared coat');
  const skin = checkCoat(F.mesh, 'chimpanzee skin', { shells: false });
  const hair = checkCoat(F.fur, 'chimpanzee hair', { shells: true });
  // no coat map on the kind's shared coat: none read
  for (const o of [skin, hair]) assert.ok(!o.vs.includes('textureLoad') && !o.vs.includes('textureSampleLevel'), 'no map at the vertex on the shared coat');
  assert.ok(!hair.attrs.some((x) => x.name === 'aCtUv'), 'no aCtUv bound on the shared coat');
  // its kind's groom on its hair (render/apes.js groomSculptFur): the arrays the port reads
  const g = F.fur.geometry;
  assert.equal(g.attributes.aKindG.itemSize, 4);
  assert.equal(g.attributes.aKindF.itemSize, 3);
  assert.equal(g.attributes.aHair.itemSize, 2);
  if (F.T.kindGroom) assert.equal(g.userData.kindSp, 'chimpanzee', 'its kind\'s groom put on its shells');
});

test('a macaque\'s coat (render/monkeys.js, its own density): compiled as the chimpanzee\'s', async () => {
  const { macaque: F } = await figs();
  assert.ok(F?.mesh && F.fur, 'a monkey drawn, its skin and its hair');
  assert.notEqual(F.mesh.material, coatMaterial(), 'the monkeys\' own density, another material of the same patch');
  assert.ok(F.mesh.material.userData.U.uDensity.value > coatMaterial().userData.U.uDensity.value, 'finer strands');
  checkCoat(F.mesh, 'macaque skin', { shells: false });
  checkCoat(F.fur, 'macaque hair', { shells: true });
  if (F.T.kindGroom) assert.equal(F.fur.geometry.userData.kindSp, 'macaque');
});

test('a near chimpanzee\'s own copy with its coat map: the map read at the vertex and followed, skin and hair', async () => {
  const { chimp: F } = await figs();
  const shared = F.mesh.material;
  const T = attachCoat(F, { N: 32 });
  assert.ok(T, 'its coat\'s map');
  try {
    assert.ok(F.mesh.material !== shared && F.fur.material === F.mesh.material, 'its own copy');
    for (const [mesh, label] of [[F.fur, 'hair'], [F.mesh, 'skin']]) {
      const o = checkCoat(mesh, `chimpanzee ${label} (coat map)`, { shells: label === 'hair' });
      assert.ok(o.vs.includes('textureLoad') || o.vs.includes('textureSampleLevel'), `${label}: the coat's map read at the vertex`);
      assert.ok(o.refs.has('userData.coatU.uCtOn.value'), `${label}: uCtOn`);
      assert.ok(o.attrs.some((x) => x.name === 'aCtUv'), `${label}: aCtUv`);
      const taps = o.textures.filter((t) => t.value?.image?.width === 1);
      assert.ok(taps.length >= 3, `${label}: the map's taps`);
      for (const t of taps) t.update({});
      for (const t of taps) assert.equal(t.value, mesh.material.userData.coatU.uCt.value, `${label}: its own map`);
    }
  } finally {
    detachCoat(F);
  }
  assert.equal(F.mesh.material, shared, 'the kind\'s coat again');
});

/* ------------------------------------------------------------------ the numbers ------------------------------------------------------------------ */

test('the GLSL as before, its numbers those of the rules (fur.json apeShell) the port reads; never normalView in the port', () => {
  const m = coatMaterial(440);
  // (the key: its own, then each patch's name and a hash of its function's source, render/shaderPatch.js; the source untouched
  // by WP-APESHELL, so the same key as before)
  const key = m.customProgramCacheKey();
  assert.equal(key.split('|')[0], 'ape-coat-v8', 'the same program');
  assert.match(key, /^ape-coat-v8\|apes:144:[0-9a-z]+$/, key);
  assert.deepEqual(patchesOf(m), ['apes:144']);
  const sh = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <lights_physical_fragment>\n#include <lights_fragment_end>',
  };
  m.onBeforeCompile(sh);
  const v = sh.vertexShader, f = sh.fragmentShader;
  // the rules' values, the GLSL's literals
  assert.deepEqual(AS.bare, { shell: 0.001, cut: 0.5, short: 0.002, eye: [2.9, 3], mouth: 2.1, teeth: 1.5, skin: 0.3 });
  assert.deepEqual(AS.offset, { bare: [0.3, 0.7], droop: 0.4 });
  assert.deepEqual([AS.tuft, AS.len, AS.cone, AS.grain, AS.strand, AS.root], [0.75, [0.35, 0.65], { jitter: 0.45, r2: 0.16, taper: 0.8 }, [0.35, 1.5], [0.85, 0.3, 0.8, 0.3], 0.78]);
  assert.deepEqual(AS.eye, { iris: [0.75, 0.5, 2500], black: 0.003, pupil: [0.17, 0.21], rim: [0.34, 0.44, 0.5], white: [0.43, 0.49] });
  assert.deepEqual(AS.crease, { freq: [60, 170, 60], warp: [25, 3], h: 0.00012, fade: [0.1, 0.35, 170], grain: [900, 0.00004], grainFade: [0.2, 0.6], bump: 10 });
  assert.deepEqual(AS.rough, { eye: 0.04, mouth: 0.4, teeth: 0.22, hair: [0.75, 0.3], skin: 0.55 });
  assert.equal(COAT_SHEEN, AS.sheen, 'the sheen read from the rules');
  // (the lines the GLSL had before WP-APESHELL)
  for (const line of [
    'float apeFur = aHair.x * aKindG.x * (1.0 - smoothstep(0.3, 0.7, aHair.y));',
    `transformed += (normal + aKindF * ${FUR_RULES.hide.lean.toFixed(3)}) * aShell * apeFur;`,
    'transformed.y -= aShell * aShell * apeFur * 0.4;',
  ])
    assert.ok(v.includes(line), line);
  for (const line of [
    'float sc = exp2(max(0.0, ceil(log2(max(px * uDensity * 0.75, 1e-4)))));',
    'if (vShell > 0.001) {',
    'if (bareK > 0.5 || vHair.x < 0.002) discard;',
    'float len = 0.35 + 0.65 * apeH(q);',
    'vec3 f = fract(cp) - 0.5 - (vec3(apeH(q + 1.3), apeH(q + 5.1), apeH(q + 8.7)) - 0.5) * 0.45;',
    'if (len < vShell || dot(f, f) > 0.16 * (1.0 - 0.8 * vShell / len)) discard;',
    'if (apeH(q + 9.1) > vKindG.y) discard;',
    'float grain = 1.0 - smoothstep(0.35, 1.5, px * uDensity);',
    'diffuseColor.rgb *= mix(1.0, (0.85 + 0.3 * apeH(q + 3.7)) * (0.8 + 0.3 * vShell), grain);',
    'diffuseColor.rgb *= mix(1.0, vKindG.z, vShell * grain);',
    'apeSheen = min(diffuseColor.rgb * 1.800 + 0.050, vec3(0.600));',
    '} else if (vHair.y > 2.9) {',
    'float r = vHair.y - 3.0;',
    'vec3 iris = diffuseColor.rgb * (0.75 + 0.5 * apeN(vFP * 2500.0));',
    'vec3 c = mix(vec3(0.003), iris, smoothstep(0.17, 0.21, r));',
    'c *= 1.0 - 0.5 * smoothstep(0.34, 0.44, r);',
    'diffuseColor.rgb = mix(c, diffuseColor.rgb * vHair.x, smoothstep(0.43, 0.49, r));',
    '} else if (vHair.y < 1.5) {',
    'diffuseColor.rgb *= mix(0.78, 1.0, bareK);',
    'if (vShell < 0.001 && vHair.y > 0.3 && vHair.y < 1.5) {',
    'float cr = 1.0 - abs(2.0 * apeN(vFP * vec3(60.0, 170.0, 60.0) + vec3(0.0, 3.0 * apeN(vFP * 25.0), 0.0)) - 1.0);',
    'float h = 0.00012 * cr * cr * (1.0 - smoothstep(0.1, 0.35, fpx * 170.0)) + 0.00004 * apeN(vFP * 900.0) * (1.0 - smoothstep(0.2, 0.6, fpx * 900.0));',
    'normal = apeBump(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)) * 10.0 * clamp(vHair.y, 0.0, 1.0), faceDirection);',
    'roughnessFactor = vHair.y > 2.9 ? 0.04 : vHair.y > 2.1 ? 0.4 : vHair.y > 1.5 ? 0.22 : mix(0.75 - 0.3 * vShell, 0.55, clamp(vHair.y, 0.0, 1.0));',
    'material.sheenColor = apeSheen;',
  ])
    assert.ok(f.includes(line), line);
  // the port reads the rules
  const tsl = readFileSync(new URL('../src/render/tslApeShell.js', import.meta.url), 'utf8');
  for (const k of ['OF.bare[0]', 'OF.droop', 'AS.tuft', 'AS.len[1]', 'AS.cone.jitter', 'AS.cone.r2', 'AS.cone.taper', 'AS.grain[0]', 'AS.strand[3]', 'AS.root', 'E.iris[2]', 'E.pupil[0]', 'E.rim[2]', 'E.white[1]', 'CR.freq[1]', 'CR.warp[1]', 'CR.fade[2]', 'CR.grain[0]', 'CR.bump', 'RO.eye', 'RO.hair[1]', 'SHEEN.k', 'B.eye[1]', 'aKindF.mul(LEAN)'])
    assert.ok(tsl.includes(k), `tslApeShell.js: ${k}`);
  // (the WebGPU rule: the base normal from surfaceNormalView or the geometry's, never normalView)
  for (const file of ['tslApeShell.js', 'tslBeastShell.js']) {
    const code = readFileSync(new URL(`../src/render/${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bnormalView\b/, file);
    assert.match(code, /surfaceNormalView\(\)/, file);
  }
});
