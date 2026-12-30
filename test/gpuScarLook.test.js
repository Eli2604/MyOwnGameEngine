// The hair's shadow on the WebGPU path (WP-GPUSCARLOOK, FEAT-368; docs/engine/rendering/shadows.md "The hair's shadow on
// WebGPU"). The lead's WebGPU shot of the ICT head: the old scar at the temple stark white where WebGL draws it pale silver,
// and a white patch in the hair at the side of the head. Its colour was proved the GLSL's already (test/webgpuLook.test.js:
// render/tslFace.js scarColour evaluated in node against MK_FN's own lines; test/scarGpu.test.js: the head's WGSL). The cause
// was the light: three's WebGPU shadow pass takes no customDepthMaterial (WebGL's hairCardDepth, render/cardShadows.js) and
// draws every caster with one shared material that runs only the caster's positionNode (or castShadowPositionNode) and
// colorNode, not its setupPosition. The hair card is built as a line (its two edges one point: operator/hairCards.js) and
// widened before skinning in setupPosition, so in that pass each card was a line: the hair cast no shadow, and the temple
// and the scalp under it stood in the key light's full glare. Here the shadow pass built as three builds it, in node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';

const ctxP = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctxP }) };

const { nodeMaterialFor, portOf } = await import('../src/render/tslMaterials.js');
const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
const { hairCardDepth, CARDS } = await import('../src/render/cardShadows.js');
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// The offline WGSL compiler (as test/gpuNeckHair.test.js): three/webgpu's node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();

/** A hair card mesh (the cards' attributes, skinned to two bones), its card material and WebGL's shadow material. */
function hairMesh() {
  const hm = hairCardMaterial();
  const geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const k = geo.attributes.position.count;
  for (const [nm, s] of [['aCard', 4], ['aSide', 3], ['aLay', 4], ['aRoot', 3], ['aTip', 3]]) geo.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(k * s), s));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(k * 4), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(k * 4), 4));
  const mesh = new THREE.SkinnedMesh(geo, hm);
  const bones = [new THREE.Bone(), new THREE.Bone()];
  bones[0].add(bones[1]);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.customDepthMaterial = hairCardDepth(hm.userData.hair);
  return mesh;
}

/** obj drawn with material n compiled to WGSL → { vs, fs, errors }. */
function compiled(obj, n) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  const m = obj.material;
  obj.material = n;
  SCENE.add(obj);
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    Object.assign(b, { scene: SCENE, camera: CAM, material: n, environmentNode: null, fogNode: null });
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([]);
    b.build();
    return { vs: b.vertexShader, fs: b.fragmentShader, errors };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
    obj.material = m;
  }
}

/**
 * The shadow pass's material for a caster drawn with node material n, as three's Renderer.renderObject makes it: its own
 * shared NodeMaterial (isShadowPassMaterial), the caster's shadow nodes (Renderer._getShadowNodes: the colour node's alpha,
 * the castShadowPositionNode or else the positionNode) put on it. pos: force a position node (the old way: n.positionNode).
 */
function shadowPass(n, pos = undefined) {
  const S = new W.NodeMaterial();
  Object.assign(S, { isShadowPassMaterial: true, name: 'ShadowMaterial', blending: THREE.NoBlending, fog: false, side: THREE.DoubleSide });
  const { colorNode, positionNode } = R._getShadowNodes(n);
  S.colorNode = colorNode ?? S.colorNode;
  S.positionNode = pos === undefined ? positionNode : pos;
  return S;
}

test('the hair cards on WebGPU: their shadow pass widens each card (its width skinned as an offset), as WebGL\'s hairCardDepth does', () => {
  const mesh = hairMesh();
  assert.equal(portOf(mesh.material).via, 'tsl:hair');
  const n = nodeMaterialFor(mesh.material, {});
  assert.ok(n.castShadowPositionNode?.isNode, 'a position node of its own for the shadow pass');
  // the shadow pass as three draws it now: the card's width (aSide) in its vertex stage, turned by the bone matrices
  const s = compiled(mesh, shadowPass(n));
  assert.deepEqual(s.errors.filter((e) => /error|invalid/i.test(e)), []);
  assert.match(s.vs, /aSide/, 'the card\'s width across its lock in the shadow pass');
  assert.match(s.vs, /skinIndex/, 'skinned');
  // the cause: with the colour pass's position node alone (what three took before), no width: each card a line
  const old = compiled(hairMesh(), shadowPass(n, n.positionNode));
  assert.doesNotMatch(old.vs, /aSide/, 'the colour pass\'s position node has no width: setupPosition is not run in that pass');
});

test('the hair cards\' shadow on WebGPU: the opacity dithered as hairCardDepth\'s, not the colour pass\'s atlas and light', () => {
  const mesh = hairMesh();
  const n = nodeMaterialFor(mesh.material, {});
  const s = compiled(mesh, shadowPass(n));
  // (hairCardDepth's numbers: cards.hairOpacity, its tips' fade; a still noise on the map's texels)
  const f = (v) => String(+v).replace(/^0\./, '.');
  assert.ok(s.fs.includes(String(CARDS.hairOpacity)) || s.fs.includes(f(CARDS.hairOpacity)), `cards.hairOpacity ${CARDS.hairOpacity} in the shadow's fragment`);
  assert.ok(s.fs.includes('0.06711056') && s.fs.includes('52.9829189'), 'the still dither');
  assert.doesNotMatch(s.fs, /textureSample/, 'no strand atlas, no deep opacity map in the shadow pass');
  assert.doesNotMatch(s.fs, /tsl_hcDomO/);
  // the colour pass itself as before: the atlas and the deep opacity map (test/gpuNeckHair.test.js holds the rest)
  const c = compiled(hairMesh(), n);
  assert.deepEqual(c.errors.filter((e) => /error|invalid/i.test(e)), []);
  assert.match(c.fs, /textureSample/);
  assert.ok(c.fs.includes('tsl_hcDomO'));
});

test('the WebGL path untouched: the hair cards keep hairCardDepth as their customDepthMaterial and their GLSL patch', () => {
  const mesh = hairMesh();
  assert.equal(mesh.customDepthMaterial.name, 'hairCardDepth');
  assert.equal(typeof mesh.material.onBeforeCompile, 'function');
  assert.equal(mesh.material.userData.hair.uCardW.value, 1);
});

test('the hair\'s shadow port: the same shapes as hairCardDepth\'s GLSL, the numbers from the rules', () => {
  const L = src('src/render/tslLook.js');
  const D = src('src/render/cardShadows.js');
  // (WebGL: the width before skinning, the bend after it, no wet narrowing in the shadow)
  assert.ok(D.includes('transformed += aSide * (aCard.y - 0.5) * uCardW;'));
  assert.ok(D.includes('transformed += uFlow * aCard.x * aCard.x * min(1.0, aCard.w * 4.0) * 1.2;'));
  assert.ok(L.includes("const sideW = aSide.mul(aCard.y.sub(0.5)).mul(UN('uCardW', 'float'));"));
  assert.ok(L.includes("n.castShadowPositionNode = positionLocal.add(skinnedDirection(sideW)).add(UN('uFlow', 'vec3').mul(bend).mul(1.2));"));
  // (the shadow pass draws with its own material: the uniforms it reads bound to the card's material, never materialReference)
  assert.ok(L.includes('const UN = (k, t) => reference(`userData.hair.${k}.value`, t, n);'));
  // (the opacity: the cap and a flyaway whole, a card dithered; the rules' numbers, not literals)
  assert.ok(L.includes('float(CARDS.hairOpacity).mul(float(1).sub(smoothstep(1 - CARDS.tipFade, 1.0, vS.x)))'));
  assert.ok(L.includes('If(vS.z.lessThan(0.5).and(a.lessThanEqual(hcIgn(screenCoordinate.xy))), () => Discard());'));
  assert.ok(L.includes('builder.material?.isShadowPassMaterial ? shadowOpacity : colour'));
  // (the skinning's 3×3 on the offset, not normalised: three's own Skinning.js, linear, so the skinned width is the width skinned)
  assert.ok(L.includes("reference('bindMatrixInverse', 'mat4').mul(M).mul(reference('bindMatrix', 'mat4'))"));
  assert.ok(L.includes('return S.mul(vec4(d, 0)).xyz;'));
  // (the base normals of every port from surfaceNormalView(), never normalView: none added here)
  const sd = L.slice(L.indexOf('export function skinnedDirection'), L.indexOf('export function hairCardNode'));
  assert.doesNotMatch(sd, /normalView\b/);
});
