// The groom's shells and older lock cards on the WebGPU path (WP-GPUSHELLS, FEAT-368; docs/engine/rendering/renderer-core.md
// "The groom's shells and lock cards on WebGPU"): WP-GPULOOK hid them (three's plain conversion drew them white) and the
// lead's WebGPU shot of faces.html showed bare scalp above the ear. Their TSL ports (render/tslGroom.js) built from the very
// materials operator/hairGroom.js makes and compiled to WGSL in node: each shell one layer out by its instance, the trace map
// read at the vertex, the strands cut out, the lobes in the light; the same uniforms (material.userData.hair) drive them as
// the GLSL patches; within the uniform buffers and vertex buffers a stage and a pipeline may have; the GLSL's numbers kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { portOf, nodeMaterialFor, TSL_PORTS } from '../src/render/tslMaterials.js';
import { TRACE_HEAD } from '../src/render/tslGroom.js';
import { shellMaterial, cardMaterial } from '../src/operator/hairGroom.js';
import { TRACE_GLSL, TR_BLANK } from '../src/operator/traceFig.js';
import { TR_CHART } from '../src/sim/traceMap.js';
import { vertexBuffersOf, packFor } from '../src/render/gpuVertexBuffers.js';

const LIMIT = GPU_RULES.limits.uniformBuffersPerStage;
const VB_LIMIT = GPU_RULES.vertexBuffers.limit;

// The offline compiler (as test/webgpuStage2.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } }; // (the skinned meshes' bone matrices)
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);

/** A geometry as hairBuild.js makes it: Float32 position, normal and fields, Uint16 skinIndex, the colours Uint8 normalized. */
function hairGeometry(instanced, fields) {
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const g = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  g.setAttribute('position', box.attributes.position);
  g.setAttribute('normal', box.attributes.normal);
  g.setIndex(box.index);
  const n = box.attributes.position.count;
  for (const [k, w] of fields) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * w), w));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  g.setAttribute('aRoot', new THREE.BufferAttribute(new Uint8Array(n * 3), 3, true));
  g.setAttribute('aTip', new THREE.BufferAttribute(new Uint8Array(n * 3), 3, true));
  if (instanced) g.instanceCount = 5;
  return g;
}
const SHELL_FIELDS = [['aHairA', 4], ['aHairDir', 4]];
const LOCK_FIELDS = [['aSide', 3], ['aCard', 4]];

/** The material's WebGPU version compiled on a skinned mesh of geo: { n, vs, fs, buffers, attrs, refs, errors, obj }. */
function compiled(m, geo) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  const n = nodeMaterialFor(m, {});
  const obj = new THREE.SkinnedMesh(geo, n);
  const bone = new THREE.Bone();
  obj.add(bone);
  obj.bind(new THREE.Skeleton([bone]));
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
    // (the material's own values the draw reads: the reference nodes' paths, and the textures followed)
    const refs = new Set(), textures = [];
    for (const x of [...b.updateNodes, ...b.updateBeforeNodes, ...b.updateAfterNodes, ...b.nodes]) {
      if (typeof x.property === 'string') refs.add(x.property);
      if (x.isTextureNode && typeof x.update === 'function') textures.push(x);
    }
    return { n, vs: b.vertexShader, fs: b.fragmentShader, buffers: uniformBuffersPerStage(b), attrs: b.getAttributesArray(), refs, textures, errors, obj };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
  }
}

/* ------------------------------------------------------------------ the rules ------------------------------------------------------------------ */

test('the rules: the shells and lock cards ported (tsl:shells, tsl:locks), nothing hidden, no longer listed as left', () => {
  assert.equal(TSL_PORTS['hairGroom:409'], 'tsl:shells');
  assert.equal(TSL_PORTS['hairGroom:485'], 'tsl:locks');
  assert.deepEqual(GPU_RULES.hidden.patches, []);
  for (const p of ['hairGroom:409', 'hairGroom:485']) {
    const e = GPU_RULES.ported.find((x) => x.patch === p);
    assert.ok(e && e.has.length > 100 && e.what.includes('groom'), p);
  }
  const left = JSON.stringify(GPU_RULES.notPorted);
  assert.ok(!left.includes("'hairGroom:409'") && !left.includes('the groom\'s shells and its older lock cards'), 'not left');
  assert.equal(portOf(shellMaterial()).via, 'tsl:shells');
  assert.equal(portOf(cardMaterial()).via, 'tsl:locks');
});

/* ------------------------------------------------------------------ the shells ------------------------------------------------------------------ */

test('the shells: compiled skinned and instanced, a layer out by the instance, the trace map read at the vertex, the strands cut, the lobes lit', () => {
  const m = shellMaterial();
  const o = compiled(m, hairGeometry(true, SHELL_FIELDS));
  assert.deepEqual(o.errors, []);
  assert.equal(o.n.name, 'MeshStandardMaterial (tsl:shells)');
  assert.equal(o.n.alphaToCoverage, false, 'no MSAA on this path: an alpha test');
  assert.equal(o.n.transparent, false);
  assert.match(o.vs, /@builtin\( instance_index \)/, 'each instance a layer');
  assert.ok((o.vs.match(/textureSampleLevel/g) ?? []).length >= 4, 'the trace map at the vertex, filtered (not a plain load)');
  assert.doesNotMatch(o.vs, /textureLoad\(/, 'no unfiltered load of the map');
  assert.doesNotMatch(o.fs, /instance_index/);
  assert.match(o.fs, /discard/, 'the strands cut out');
  assert.match(o.fs, /exp2\(/, 'the strands\' scale by the pixel');
  assert.match(o.fs, /dpdx|dpdxFine|dpdxCoarse/, 'the tangent and the strands from the derivatives');
  // (the WebGL path untouched: the same material keeps its patch, its alpha to coverage, its uniforms)
  assert.equal(m.alphaToCoverage, true);
  assert.equal(typeof m.onBeforeCompile, 'function');
});

test('the shells read the same uniforms as the GLSL patch (material.userData.hair), the map followed to the figure\'s own', () => {
  const m = shellMaterial();
  const o = compiled(m, hairGeometry(true, SHELL_FIELDS));
  for (const k of ['uShells', 'uFlow', 'uFurWx', 'uFurRime', 'uFurKK', 'uTrOn']) assert.ok(o.refs.has(`userData.hair.${k}.value`), `${k}: ${[...o.refs].join(', ')}`);
  // the map: traceFig.js bind puts the figure's on uTr; the taps follow it (a linear clear texel stands in for TR_BLANK)
  const U = m.userData.hair;
  assert.equal(U.uTr.value, TR_BLANK);
  const taps = o.textures.filter((t) => t.value.image?.width === 1 && t.value.image?.height === 1);
  assert.ok(taps.length >= 4, 'the map\'s taps');
  for (const t of taps) t.update({});
  for (const t of taps) assert.equal(t.value.minFilter, THREE.LinearFilter, 'built on a filtered texture');
  const map = new THREE.DataTexture(new Uint8Array(4 * 4), 2, 2);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  U.uTr.value = map;
  for (const t of taps) t.update({});
  for (const t of taps) assert.equal(t.value, map, 'the figure\'s map');
});

test('the shells: within the uniform buffers a stage and the vertex buffers a pipeline may have', () => {
  const geo = hairGeometry(true, SHELL_FIELDS);
  const o = compiled(shellMaterial(), geo);
  for (const st of ['vertex', 'fragment']) assert.ok(o.buffers[st] <= LIMIT, `${st}: ${o.buffers[st]} uniform buffers (limit ${LIMIT})`);
  const before = vertexBuffersOf(o.attrs, geo, o.obj).count;
  assert.ok(before <= VB_LIMIT || packFor(geo, o.attrs, o.obj, VB_LIMIT)?.fits, `${before} vertex buffers`);
  assert.ok(vertexBuffersOf(o.attrs, geo, o.obj).count <= VB_LIMIT);
  for (const a of ['aHairA', 'aHairDir', 'aRoot', 'aTip', 'skinIndex', 'skinWeight']) assert.ok(o.attrs.some((x) => x.name === a), a);
});

/* ------------------------------------------------------------------ the lock cards ------------------------------------------------------------------ */

test('the lock cards: compiled skinned, the width before skinning, the strands across the card, the same uniforms, within the limits', () => {
  const m = cardMaterial();
  const geo = hairGeometry(false, LOCK_FIELDS);
  const o = compiled(m, geo);
  assert.deepEqual(o.errors, []);
  assert.equal(o.n.name, 'MeshStandardMaterial (tsl:locks)');
  assert.equal(o.n.side, THREE.DoubleSide);
  assert.equal(o.n.alphaToCoverage, false);
  assert.match(o.fs, /discard/);
  assert.ok((o.vs.match(/textureSampleLevel/g) ?? []).length >= 4, 'the trace map at the vertex');
  for (const k of ['uFlow', 'uTime', 'uCardW', 'uStrands', 'uFurWx', 'uFurRime', 'uFurKK', 'uTrOn']) assert.ok(o.refs.has(`userData.hair.${k}.value`), k);
  for (const st of ['vertex', 'fragment']) assert.ok(o.buffers[st] <= LIMIT, `${st}: ${o.buffers[st]}`);
  const before = vertexBuffersOf(o.attrs, geo, o.obj).count;
  assert.ok(before <= VB_LIMIT || packFor(geo, o.attrs, o.obj, VB_LIMIT)?.fits, `${before} vertex buffers`);
  assert.equal(m.alphaToCoverage, true, 'the WebGL material as it was');
});

/* ------------------------------------------------------------------ the numbers ------------------------------------------------------------------ */

test('the trace map\'s chart: the head\'s region as TRACE_GLSL has it (TR_CHART[0], the same rounding)', () => {
  const C = TR_CHART[0];
  assert.deepEqual(TRACE_HEAD.a, C.a);
  assert.deepEqual(TRACE_HEAD.tile, C.tile);
  assert.equal(TRACE_HEAD.L, +C.L.toFixed(5));
  assert.equal(TRACE_HEAD.span, +C.span.toFixed(2));
  // (the GLSL's first entries: region 0's length and span)
  const trl = TRACE_GLSL.match(/TRL\[18\]=vec2\[18\]\(vec2\(([^)]*)\)/)[1].split(',').map(Number);
  assert.ok(Math.abs(trl[0] - TRACE_HEAD.L) < 1e-6 && Math.abs(trl[1] - TRACE_HEAD.span) < 1e-6, String(trl));
});

test('the GLSL patches\' numbers kept by the port, line by line (a change to one shows here)', () => {
  const glsl = readFileSync(new URL('../src/operator/hairGroom.js', import.meta.url), 'utf8');
  const tsl = readFileSync(new URL('../src/render/tslGroom.js', import.meta.url), 'utf8');
  const pairs = [
    // the shells' vertex
    ['float hs = (float(gl_InstanceID) + 1.0) / max(1.0, uShells);', 'float(instanceIndex).add(1).div(max(1.0, shells))'],
    ['float hL = aHairA.x * (1.0 - 0.25 * wet) * (1.0 + 0.2 * frz);', 'hA.x.mul(float(1).sub(wet.mul(0.25))).mul(T.frz.mul(0.2).add(1))'],
    ['transformed += hDir * hs * hL + normal * 0.0003;', 'hDir.mul(hs).mul(hL).add(nrm.mul(0.0003))'],
    ['transformed.y -= hs * hs * hL * (0.15 + 0.4 * wet);', 'hs.mul(hs).mul(hL).mul(wet.mul(0.4).add(0.15))'],
    ['transformed += uFlow * hs * hs * hL * 1.5;', 'flow.mul(hs.mul(hs).mul(hL).mul(1.5))'],
    // the shells' strands
    ['float acr = 620.0;', 'const acr = 620.0;'],
    ['float ck = max(0.22, 1.0 - vHA.z * vOut * 0.85);', 'max(0.22, float(1).sub(vHA.z.mul(vOut).mul(0.85)))'],
    ['float lenR = 0.45 + 0.55 * hh(q + 5.3);', 'hh(q.add(5.3)).mul(0.55).add(0.45)'],
    ['float thin = (1.0 - vOut / lenR * 0.75) * 0.48;', 'float(1).sub(vOut.div(lenR).mul(0.75)).mul(0.48)'],
    ['float fine = 1.0 - smoothstep(0.6, 1.6, px);', 'float(1).sub(smoothstep(0.6, 1.6, px))'],
    ['c *= mix(1.0, (0.82 + 0.32 * hh(q + 3.7)), fine) * (0.62 + 0.38 * vOut);', 'mix(1.0, hh(q.add(3.7)).mul(0.32).add(0.82), fine)).mul(vOut.mul(0.38).add(0.62))'],
    // the lock cards
    ['transformed += aSide * (aCard.y - 0.5) * uCardW * (1.0 - 0.45 * wet) * (1.0 + 0.5 * frz);', 'aSide.mul(aCard.y.sub(0.5)).mul(cardW).mul(float(1).sub(wet.mul(0.45))).mul(T.frz.mul(0.5).add(1))'],
    ['float hw = 0.42 * (1.0 - 0.65 * vCard.y / len);', 'float(1).sub(vCard.y.div(len).mul(0.65)).mul(0.42)'],
    ['c *= mix(1.0, 0.82 + 0.34 * hh(vec2(k, 7.1)), fine) * (0.7 + 0.3 * vCard.y);', 'mix(1.0, hh(vec2(k, 7.1)).mul(0.34).add(0.82), fine)).mul(vCard.y.mul(0.3).add(0.7))'],
    // the trace map's hair layer
    ['trWet = clamp(ta.x * 1.6 - (1.0 - TR_OUT) * (1.0 - ta.x) * 1.4 + ta.y * 0.4, 0.0, 1.0);', 'clamp(ax.mul(1.6).sub(float(1).sub(out).mul(float(1).sub(ax)).mul(1.4)).add(ay.mul(0.4)), 0.0, 1.0)'],
    ['trS = ta.y > ta.w ? vec4(vec3(0.16, 0.11, 0.07), ta.y) : vec4(sc, ta.w);', 'vec4(0.16, 0.11, 0.07, ay), vec4(sc, aw)'],
    ['float frz = trXs.y * (1.0 - trWet);', 'xs.y.mul(float(1).sub(wet))'],
  ];
  for (const [g, t] of pairs) {
    assert.ok(glsl.includes(g), `hairGroom.js: ${g}`);
    assert.ok(tsl.includes(t), `tslGroom.js: ${t}`);
  }
  // the light: furShade.js FUR_FRAG_LIGHT's lobes and backlight
  const fur = readFileSync(new URL('../src/render/furShade.js', import.meta.url), 'utf8');
  for (const g of ['dot(normalize(furTn + normal * 0.08), furH), t2 = dot(normalize(furTn - normal * 0.12), furH)', 'uFurKK.x * 0.35', '(0.35 + 0.65 * furOut)', 'uFurKK.w * (0.25 + 0.75 * furOut)']) assert.ok(fur.includes(g), g);
  for (const t of ['normalize(Tn.add(N.mul(0.08)))', 'normalize(Tn.sub(N.mul(0.12)))', 'KK.x.mul(0.35)', 'furOut.mul(0.65).add(0.35)', 'mul(KK.w).mul(furOut.mul(0.75).add(0.25))']) assert.ok(tsl.includes(t), t);
  // (the WebGPU rule: the base normal from surfaceNormalView, never normalView)
  assert.doesNotMatch(tsl.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /\bnormalView\b/);
});
