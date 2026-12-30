// The creatures' fur shells and the feathers' cards on the WebGPU path (WP-WGPU3A, FEAT-332 stage 3;
// docs/engine/rendering/renderer-core.md "The fur shells and feather cards on WebGPU"): until now drawn there as three's
// plain node material of their kind (their colour, no strands, no lobes). Their TSL ports (render/tslFur.js) built from the
// very materials render/dogs.js, render/animals.js and render/feathers.js make and compiled to WGSL in node: the shells out
// by their instance, the groom and the coat's trace map at the vertex, the strands cut, the lobes and the coat's own shade
// in the light; the feather cards bent before their matrix, their cut, trace, film and vane light; the same uniforms and
// attributes as the GLSL patches; within the uniform buffers, vertex buffers and inter-stage variables WebGPU allows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { portOf, nodeMaterialFor, TSL_PORTS } from '../src/render/tslMaterials.js';
import { FUR_KINDS } from '../src/render/tslFur.js';
import { buildDog } from '../src/render/dogs.js';
import { buildAnimal, mergeCreature } from '../src/render/animals.js';
import { FeatherRenderer, FEATHER_GLSL } from '../src/render/feathers.js';
import { vertexBuffersOf, packFor, packedOf, packableInstanced } from '../src/render/gpuVertexBuffers.js';

const LIMIT = GPU_RULES.limits.uniformBuffersPerStage;
const VB_LIMIT = GPU_RULES.vertexBuffers.limit;
/**
 * WebGPU's maxInterStageShaderVariables (its default and most adapters'): the vertex stage's outputs, in locations; two kept
 * free for the velocity pass's clip positions (the node post's TRAA reads them).
 */
const INTER_STAGE = 16 - 2;

// The offline compiler (as test/webgpuShells.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);

/** obj's material's WebGPU version compiled on obj: { n, vs, fs, buffers, attrs, refs, textures, errors, locations }. */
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
    // (the vertex stage's outputs: its varyings' locations, the VaryingsStruct's)
    const vstruct = b.vertexShader.match(/struct VaryingsStruct \{([\s\S]*?)\n\}/)?.[1] ?? '';
    const locations = (vstruct.match(/@location\(/g) ?? []).length;
    return { n, m, vs: b.vertexShader, fs: b.fragmentShader, buffers: uniformBuffersPerStage(b), attrs: b.getAttributesArray(), refs, textures, errors, locations, b };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
    if (parent) parent.add(obj);
    obj.material = m;
  }
}
/** The vertex buffers obj's draw binds, packed by the guard where over (as the WebGPU path's render objects do). */
function buffersAfterPacking(o, obj) {
  const geo = obj.geometry;
  const before = vertexBuffersOf(o.attrs, geo, obj).count;
  if (before > VB_LIMIT) packFor(geo, o.attrs, obj, VB_LIMIT);
  return { before, after: vertexBuffersOf(o.attrs, geo, obj).count };
}

const furOf = (F) => {
  const out = [];
  F.root.traverse((o) => o.isMesh && o.material?.userData?.furU && out.push(o));
  return out;
};

/* ------------------------------------------------------------------ the rules ------------------------------------------------------------------ */

test('the rules: the fur shells (tsl:fur) and the feathers\' cards (tsl:feathers) ported, no longer listed as left', () => {
  assert.equal(TSL_PORTS['dogs:39'], 'tsl:fur');
  assert.equal(TSL_PORTS['animals:56'], 'tsl:fur');
  assert.equal(TSL_PORTS['feathers:card'], 'tsl:feathers');
  for (const p of ['dogs:39', 'animals:56', 'feathers:card']) {
    const e = GPU_RULES.ported.find((x) => x.patch === p);
    assert.ok(e && e.has.length > 200, p);
  }
  const left = JSON.stringify(GPU_RULES.notPorted);
  assert.ok(!left.includes("'feathers:card'") && !left.includes('the fur shells of the dogs and animals'), 'not left');
  // (their own shadow shapes ported since WP-COATSHADOW: test/gpuCoatShadow.test.js)
  assert.ok(!left.includes("'feathers:depth'"), 'their own shadow shapes no longer listed');
  // the card is the library's too ('mat'): its own port first
  const fr = new FeatherRenderer(new THREE.Group());
  assert.deepEqual(portOf(fr.material).patches, ['mat', 'feathers:card']);
  assert.equal(portOf(fr.material).via, 'tsl:feathers');
  assert.equal(portOf(furOf(buildDog('shepherd'))[0].material).via, 'tsl:fur');
  assert.equal(portOf(furOf(buildAnimal('tiger'))[0].material).via, 'tsl:fur');
});

/* ------------------------------------------------------------------ the fur shells ------------------------------------------------------------------ */

test('a dog\'s fur, part by part: compiled instanced, the shells out by aShell, the strands cut, its colours by part, within the limits', () => {
  const F = buildDog('shepherd');
  const mesh = furOf(F)[0];
  const o = compiled(mesh);
  assert.deepEqual(o.errors, []);
  assert.match(o.n.name, /\(tsl:fur\)$/);
  assert.match(o.fs, /discard/, 'the strands cut out');
  for (const k of ['uFur', 'uBack', 'uBody', 'uBelly', 'uMask', 'uPart']) assert.ok(o.refs.has(`userData.furU.${k}.value`), `${k}: ${[...o.refs].join(', ')}`);
  assert.ok(o.attrs.some((a) => a.name === 'aShell'));
  for (const st of ['vertex', 'fragment']) assert.ok(o.buffers[st] <= LIMIT, `${st}: ${o.buffers[st]}`);
  assert.ok(buffersAfterPacking(o, mesh).after <= VB_LIMIT);
  assert.ok(o.locations <= INTER_STAGE, `${o.locations} inter-stage locations`);
  // (the WebGL material as it was: its patch, its uniforms)
  assert.equal(typeof mesh.material.onBeforeCompile, 'function');
});

for (const [kind, build] of [['dog', () => buildDog('shepherd')], ['tiger', () => buildAnimal('tiger')], ['leopard', () => buildAnimal('leopard')]]) {
  test(`a ${kind}'s merged coat: skinned and instanced, the groom and the coat's map at the vertex, the lobes and the coat's own shade, the same uniforms, within the limits`, () => {
    const F = build();
    mergeCreature(F);
    const mesh = F.shells[0];
    assert.ok(mesh.isSkinnedMesh);
    const U = mesh.material.userData.furU;
    const o = compiled(mesh);
    assert.deepEqual(o.errors, []);
    assert.match(o.fs, /discard/);
    assert.match(o.fs, /dpdx|dpdxFine|dpdxCoarse/, 'the strand\'s tangent from the derivatives');
    assert.ok(o.vs.includes('textureLoad') || o.vs.includes('textureSampleLevel'), 'the coat\'s map read at the vertex');
    for (const k of ['uFlow', 'uFurWx', 'uFurRime', 'uFurKK', 'uFurMood', 'uCoatWx', 'uCtOn', 'uMark', 'uMarkKind']) assert.ok(o.refs.has(`userData.furU.${k}.value`), `${k}: ${[...o.refs].join(', ')}`);
    for (const a of ['aShell', 'aFurA', 'aGroom', 'aComb', 'aGCol', 'aCtUv', 'skinIndex', 'skinWeight']) assert.ok(o.attrs.some((x) => x.name === a), a);
    if (kind !== 'dog') assert.ok(o.attrs.some((x) => x.name === 'aFurB'), 'aFurB');
    for (const st of ['vertex', 'fragment']) assert.ok(o.buffers[st] <= LIMIT, `${st}: ${o.buffers[st]} uniform buffers (limit ${LIMIT})`);
    const vb = buffersAfterPacking(o, mesh);
    assert.ok(vb.after <= VB_LIMIT, `${vb.before} → ${vb.after} vertex buffers`);
    assert.ok(o.locations <= INTER_STAGE, `${o.locations} inter-stage locations`);
    // the map followed to the creature's own (render/coatTraceFx.js swaps uCt's value)
    const taps = o.textures.filter((t) => t.value.image?.width === 1);
    assert.ok(taps.length >= 3, 'the map\'s taps');
    const map = new THREE.DataTexture(new Uint8Array(16), 2, 2);
    U.uCt.value = map;
    for (const t of taps) t.update({});
    for (const t of taps) assert.equal(t.value, map, 'the creature\'s map');
  });
}

test('the fur\'s numbers kept by the port (a change to the GLSL shows here)', () => {
  const dogs = readFileSync(new URL('../src/render/dogs.js', import.meta.url), 'utf8');
  const animals = readFileSync(new URL('../src/render/animals.js', import.meta.url), 'utf8');
  const groom = readFileSync(new URL('../src/render/furGroom.js', import.meta.url), 'utf8');
  const tsl = readFileSync(new URL('../src/render/tslFur.js', import.meta.url), 'utf8');
  assert.ok(dogs.includes(`groomVertex(${FUR_KINDS.dog.droop})`) && dogs.includes(`aShell * aShell * uFur * ${FUR_KINDS.dog.droop}`));
  assert.ok(animals.includes(`groomVertex(${FUR_KINDS.animal.droop})`) && animals.includes(`aShell * aShell * uFur * ${FUR_KINDS.animal.droop}`));
  assert.ok(dogs.includes(`floor(gP * ${FUR_KINDS.dog.density}.0)`));
  const pairs = [
    [dogs, 'if (vShell > 0.01 && len < vShell * 0.92 + 0.06) discard;', 'len.lessThan(vShell.mul(0.92).add(0.06))'],
    // (WP-FURCLOSE2: the close rung's own shade and root occlusion, render/furClose.js fcV, fcAo; render/tslFur.js FC.vary, FC.ao)
    [dogs, 'c *= (0.82 + 0.3 * fcV(fh(q + 3.7))) * (0.55 + 0.45 * vShell + 0.1) * fcAo;', 'FC.vary(fh(q.add(3.7))).mul(0.3).add(0.82).mul(vShell.mul(0.45).add(0.65)).mul(FC.ao)'],
    [animals, 'float fineS = smoothstep(0.35, 1.1, length(fwidth(vFP * uDensity)));', 'smoothstep(0.35, 1.1, length(fwidth(vFP.mul(D))))'],
    [groom, 'float gFur = uFur * aGroom.x * (1.0 - 0.25 * gWet) * (1.0 + 1.6 * gRaise) * (1.0 + 0.45 * clamp(uCoatWx.z, 0.0, 1.0));', 'aFurA.x.mul(aGroom.x).mul(float(1).sub(gWet.mul(0.25))).mul(gRaise.mul(1.6).add(1)).mul(clamp(cw.z, 0.0, 1.0).mul(0.45).add(1))'],
    [groom, "transformed.y -= aShell * aShell * gFur * (${droop.toFixed(3)} * (1.0 - min(1.0, gRaise)) + 0.5 * gWet);", 'aShell.mul(aShell).mul(gFur).mul(float(K.droop).mul(float(1).sub(min(1.0, gRaise))).add(gWet.mul(0.5)))'],
    [groom, 'transformed += uFlow * aShell * aShell * gFur * 1.5;', 'flow.mul(aShell.mul(aShell).mul(gFur).mul(1.5))'],
    [groom, 'vCtA.x = max(vCtA.x, 0.7 * vCtA.y);', 'max(a.x, a.y.mul(0.7))'],
    // (WP-ANIMALHEADS: at the close rung a short coat lies along its comb, fur.json close.lie: lieK more along it)
    [groom, 'vec3 gDir = normal + aComb.xyz * 1.2 - vec3(0.0, 0.5 * gWet, 0.0);', 'nrm.add(aComb.xyz.mul(lieK.add(1.2))).sub(vec3(0, gWet.mul(0.5), 0))'],
    [groom, 'gDir += aComb.xyz * ${CLOSE_LIE.lie.toFixed(3)} * (1.0 - smoothstep(', 'const lieK = float(FC0.lie)'],
    [groom, "furVertTan('normal + aComb.xyz * 1.5 + vec3(0.0, -0.3, 0.0)')", 'nrm.add(aComb.xyz.mul(1.5)).add(vec3(0, -0.3, 0))'],
  ];
  for (const [src, g, t] of pairs) {
    assert.ok(src.includes(g), `GLSL: ${g}`);
    assert.ok(tsl.includes(t), `tslFur.js: ${t}`);
  }
  // (WP-ONELOOK: the cats' pattern one function, its coat cards' and fins' too: furShade.js COAT_PATTERN_GLSL, its port
  // tslLook.js coatStripeTsl, called by both shells)
  const shade = readFileSync(new URL('../src/render/furShade.js', import.meta.url), 'utf8');
  const look = readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  assert.ok(shade.includes('st = smoothstep(0.7, 0.86, abs(sin(u * 3.14159))) * step(0.3, vn(P * vec3(5.0, 1.5, 5.0) + 7.0));'));
  assert.ok(look.includes('smoothstep(0.7, 0.86, abs(sin(u.mul(3.14159)))).mul(step(0.3, cN(P.mul(vec3(5, 1.5, 5)).add(7))))'));
  assert.ok(animals.includes('coatStripe(P, along, uPart, N.y, uPattern)') && animals.includes('${COAT_PATTERN_GLSL}'));
  assert.ok(tsl.includes('coatStripeTsl(Pp, along, part, N.y, pattern)'));
  // (the WebGPU rule: the base normal from surfaceNormalView or the geometry's, never normalView)
  assert.doesNotMatch(tsl.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /\bnormalView\b/);
});

/* ------------------------------------------------------------------ the feather cards ------------------------------------------------------------------ */

/** A pool as FeatherRenderer.alloc makes it, n cards (its own geometry: the vertex buffers' plan is per geometry). */
function pool(fr, n) {
  const geo = fr.geo.clone();
  for (const k of ['aTop', 'aUnder', 'aTip', 'aMisc', 'aState', 'aMore', 'aTrace']) geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geo, fr.material, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

test('the feather cards: compiled instanced, bent before the card\'s matrix, cut, the trace and the film, the same uniforms and attributes as the GLSL', () => {
  const fr = new FeatherRenderer(new THREE.Group());
  const mesh = pool(fr, 400);
  const o = compiled(mesh);
  assert.deepEqual(o.errors, []);
  assert.match(o.n.name, /\(tsl:feathers\)$/);
  assert.equal(o.n.side, THREE.DoubleSide);
  assert.match(o.fs, /discard/, 'the outline, barbs and splits cut out');
  assert.match(o.fs, /front_facing/, 'its top and under colours');
  assert.match(o.fs, /dpdx|dpdxFine|dpdxCoarse/, 'the barbs\' scale and the card\'s axes from the derivatives');
  assert.match(o.vs, /instance_index|instanceIndex/, 'the card\'s matrix read by the port');
  // the same uniforms (featherUniforms, on the material's userData) and the attributes FEATHER_GLSL declares
  for (const k of ['uTime', 'uFeatherTilt', 'uFeatherAO', 'uFeatherIri']) assert.ok(o.refs.has(`userData.featherU.${k}.value`), `${k}: ${[...o.refs].join(', ')}`);
  for (const k of ['uTime', 'uFeatherTilt']) assert.equal(o.m.userData.featherU[k], fr.U[k], `${k}: the very uniform the GLSL is given`);
  const declared = FEATHER_GLSL.VERT_DECL.match(/attribute vec4 ([^;]+);/)[1].split(',').map((s) => s.trim());
  assert.deepEqual(declared, ['aTop', 'aUnder', 'aTip', 'aMisc', 'aState', 'aMore', 'aTrace']);
  for (const a of [...declared, 'position', 'uv']) assert.ok(o.attrs.some((x) => x.name === a), a);
  // the library's look over it (MAT_FRAG: tsl:mat's uniforms)
  assert.ok(o.refs.has('userData.matU.uMatA.value'), 'the library\'s wear and wet');
  assert.ok(o.locations <= INTER_STAGE, `${o.locations} inter-stage locations`);
  for (const st of ['vertex', 'fragment']) assert.ok(o.buffers[st] <= LIMIT, `${st}: ${o.buffers[st]} uniform buffers (limit ${LIMIT})`);
  // (the WebGL path untouched: the same material keeps its patches)
  assert.equal(typeof fr.material.onBeforeCompile, 'function');
});

test('the feather cards\' vertex buffers: 14 of WebGL\'s 16 attributes; on WebGPU the seven per-card ones packed into one instanced buffer, within 8', () => {
  const fr = new FeatherRenderer(new THREE.Group());
  // (WebGL's attribute locations: position, uv, normal, the seven vec4s and the instance matrix's four columns)
  const gl = 3 + 7 + 4;
  assert.equal(gl, 14);
  for (const n of [400, 2400]) {
    // (400 cards: the instance matrices in a uniform buffer; 2400: an instanced attribute of their own, one buffer more)
    const mesh = pool(fr, n);
    const o = compiled(mesh);
    assert.deepEqual(o.errors, []);
    const vb = buffersAfterPacking(o, mesh);
    assert.ok(vb.before > VB_LIMIT, `${n}: ${vb.before} before packing`);
    assert.ok(vb.after <= VB_LIMIT, `${n} cards: ${vb.before} → ${vb.after} vertex buffers (limit ${VB_LIMIT})`);
    const plan = packedOf(mesh.geometry);
    const inst = plan.parts.find((p) => p.inst);
    assert.ok(inst && inst.data.isInstancedInterleavedBuffer && inst.idx.length === 7, 'one instanced part of the seven');
    // kept in step with the pool's own arrays (the CPU rewrites them each frame)
    const aT = mesh.geometry.attributes.aTrace;
    aT.array[4 * 3 + 2] = 0.75;
    aT.needsUpdate = true;
    const v = inst.data.version;
    assert.equal(plan.sync(), true);
    assert.ok(inst.data.version > v);
    const at = plan.attrs.get('aTrace');
    assert.equal(at.getZ(3), 0.75);
  }
  assert.ok(packableInstanced(new THREE.InstancedBufferAttribute(new Float32Array(4), 4)));
  assert.ok(!packableInstanced(new THREE.BufferAttribute(new Float32Array(4), 4)));
});

test('the feathers\' numbers kept by the port (a change to the GLSL shows here)', () => {
  const src = readFileSync(new URL('../src/render/feathers.js', import.meta.url), 'utf8');
  const tsl = readFileSync(new URL('../src/render/tslFur.js', import.meta.url), 'utf8');
  const pairs = [
    ['k > 5.5 ? vec2(0.0) : k > 4.5 ? vec2(0.2, 0.08) : k > 3.5 ? vec2(0.08, 0.03) : k > 2.5 ? vec2(0.14, 0.05) : vec2(0.1, 0.05)', 'select(k.greaterThan(4.5), vec2(0.2, 0.08), select(k.greaterThan(3.5), vec2(0.08, 0.03), select(k.greaterThan(2.5), vec2(0.14, 0.05), vec2(0.1, 0.05))))'],
    ['float fl = sin(uTime * (6.0 + 5.0 * sd) + sd * 40.0 + s * 3.0) * 0.6 + sin(uTime * 13.0 + sd * 17.0) * 0.4;', 'sin(time.mul(sd.mul(5).add(6)).add(sd.mul(40)).add(s.mul(3))).mul(0.6).add(sin(time.mul(13).add(sd.mul(17))).mul(0.4))'],
    ['objectNormal = normalize(vec3(8.0 * ncb.x * nwr * position.x, 1.0, 2.0 * ncb.y * position.z));', 'normalize(vec3(cb.x.mul(8).mul(wr).mul(p.x), 1.0, cb.y.mul(2).mul(p.z)))'],
    ['float t = nb * (s - abs(a) * 0.55 * vWr * (1.0 + 0.4 * an));', 'nb.mul(s.sub(aa.mul(0.55).mul(vWr).mul(an.mul(0.4).add(1))))'],
    ['float nb = kind < 2.5 ? 90.0 : kind < 3.5 ? 46.0 : kind < 4.5 ? 80.0 : 30.0;', 'select(kind.lessThan(2.5), float(90), select(kind.lessThan(3.5), float(46), select(kind.lessThan(4.5), float(80), float(30))))'],
    ['float tA = mod(aTrace.w, 256.0), tC = floor((aTrace.w - tA) / 256.0 + 0.5);', 'floor(aTrace.w.sub(tA).div(256).add(0.5))'],
    ['fTransK = vMore.y * (1.0 - 0.85 * shaft) * (0.2 + 0.8 * smoothstep(0.015, 0.25, lum)) * (1.0 - 0.5 * wet);', 'vMore.y.mul(float(1).sub(shaft.mul(0.85))).mul(smoothstep(0.015, 0.25, lum(c)).mul(0.8).add(0.2)).mul(float(1).sub(wet.mul(0.5)))'],
    ['uFurKK = vec4(70.0, 0.06 + 0.12 * gloss + 0.12 * fIriK, 0.1, 0.3);', 'vec4(70.0, gloss.mul(0.12).add(0.06).add(iri.mul(0.12)), 0.1, 0.3)'],
    ['roughnessFactor = mix(0.78 - 0.4 * fract(vTip.w / 2.0) * 2.0, 0.28, vState.x);', 'mix(float(0.78).sub(gloss.mul(0.4)), 0.28, wet)'],
    ['reflectedLight.directDiffuse += directionalLights[ti].color * tc * fTransK * (0.75 * back + 1.2 * fwd * (0.3 + 0.7 * back));', 'back.mul(0.75).add(fwd.mul(1.2).mul(back.mul(0.7).add(0.3)))'],
    ['reflectedLight.indirectDiffuse += fRimK * rim * diffuseColor.rgb * 1.5;', 'pRim.mul(rim).mul(diffuseColor.rgb).mul(1.5)'],
  ];
  for (const [g, t] of pairs) {
    assert.ok(src.includes(g), `feathers.js: ${g}`);
    assert.ok(tsl.includes(t), `tslFur.js: ${t}`);
  }
});
