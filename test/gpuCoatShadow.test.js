// The coats', fur's and feathers' shadow on the WebGPU path (WP-COATSHADOW, FEAT-368; docs/engine/rendering/shadows.md "The
// coats', fur's and feathers' shadow on WebGPU"). As the hair's (test/gpuScarLook.test.js, WP-GPUSCARLOOK): three's WebGPU
// shadow pass takes no customDepthMaterial (WebGL's coatCardDepth, furShellDepth, 'feathers:depth') and draws every caster
// with one shared material that runs only the caster's castShadowPositionNode (else its positionNode) and its colour node's
// alpha, not its setupPosition. So the coat cards cast solid (no dither), every fur shell at the skin and each feather flat.
// Here each port's shadow pass built as three builds it, in node: the shells out and the feather bent there, the depth
// materials' cut-outs and dither in its fragment, no uniform read through a materialReference (which would resolve on the
// pass's own material and throw), and the colour pass as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import FUR_RULES from '../src/files/rules/fur.json' with { type: 'json' };
import { GPU_RULES } from '../src/render/gpuPath.js';
import { nodeMaterialFor, portOf } from '../src/render/tslMaterials.js';
import { shellCastOn } from '../src/render/tslLook.js';
import { CARDS } from '../src/render/cardShadows.js';
import { coatCardMaterial } from '../src/render/coatCards.js';
import { buildDog } from '../src/render/dogs.js';
import { mergeCreature } from '../src/render/animals.js';
import { buildBeast } from '../src/render/beasts.js';
import { ApeRenderer } from '../src/render/apes.js';
import { FeatherRenderer } from '../src/render/feathers.js';
import { loadSpeciesPresets } from '../src/sim/groomPresets.js';

// The offline WGSL compiler (as test/gpuScarLook.test.js): three/webgpu's node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();

/** obj drawn with material n compiled to WGSL (lights: the lights node's) → { vs, fs, errors }; a throw is the test's failure. */
function compiled(obj, n, lights = []) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  const m = obj.material;
  const parent = obj.parent;
  obj.material = n;
  SCENE.add(obj);
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    Object.assign(b, { scene: SCENE, camera: CAM, material: n, environmentNode: null, fogNode: null });
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights(lights);
    b.build();
    return { vs: b.vertexShader, fs: b.fragmentShader, errors: errors.filter((e) => /error|invalid/i.test(e)) };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
    if (parent) parent.add(obj);
    obj.material = m;
  }
}

/**
 * The shadow pass's material for a caster drawn with node material n, as three's Renderer.renderObject makes it: its own
 * shared NodeMaterial (isShadowPassMaterial), the caster's shadow nodes (Renderer._getShadowNodes: the colour node's alpha,
 * the castShadowPositionNode or else the positionNode). pos: force a position node (the old way: n.positionNode, or none).
 */
function shadowPass(n, pos = undefined) {
  const S = new W.NodeMaterial();
  Object.assign(S, { isShadowPassMaterial: true, name: 'ShadowMaterial', blending: THREE.NoBlending, fog: false, side: THREE.DoubleSide });
  const { colorNode, positionNode } = R._getShadowNodes(n);
  S.colorNode = colorNode ?? S.colorNode;
  S.positionNode = pos === undefined ? positionNode : pos;
  return S;
}

/** A number as WGSL may print it (0.7 or .7). */
const hasNum = (s, v) => s.includes(String(+v)) || s.includes(String(+v).replace(/^0\./, '.'));
const DITHER = (fs) => fs.includes('0.06711056') && fs.includes('52.9829189');
const SH = FUR_RULES.shadow;

/** The common checks of a shell caster's shadow pass: built, its shells' place its own, the fur's dither; the colour pass as before. */
function checkShells(mesh, label, { marker = null } = {}) {
  const n = nodeMaterialFor(mesh.material, {});
  assert.ok(n.castShadowPositionNode?.isNode, `${label}: a position node of its own for the shadow pass`);
  const s = compiled(mesh, shadowPass(n));
  assert.deepEqual(s.errors, [], label);
  // (a merged coat, a hide, an ape's hair: skinned, the offset turned by the bones; a dog's or an animal's part-by-part shells:
  // a rigid InstancedMesh on its bone, identity instances, the offset in its own space as the colour pass's)
  if (mesh.isSkinnedMesh) assert.match(s.vs, /skinIndex/, `${label}: skinned`);
  else assert.ok(mesh.isInstancedMesh, `${label}: a rigid part's instanced shells`);
  // (the old way: the colour pass's position node alone, or three's own place: the shells at the skin)
  const old = compiled(mesh, shadowPass(n, n.positionNode ?? null));
  assert.notEqual(s.vs, old.vs, `${label}: the shells' offset in the shadow pass`);
  assert.ok(s.vs.length > old.vs.length, label);
  if (marker) {
    assert.match(s.vs, marker, `${label}: the shell's offset (its lean) in the shadow pass`);
    assert.doesNotMatch(old.vs, marker, `${label}: none before`);
  }
  // furShellDepth's opacity: past the skin opacity × (1 − how far out)^fade, the still dither
  assert.ok(hasNum(s.fs, SH.opacity) && hasNum(s.fs, SH.fade), `${label}: fur.json shadow.opacity ${SH.opacity}, fade ${SH.fade}`);
  assert.ok(DITHER(s.fs), `${label}: the still dither`);
  assert.doesNotMatch(s.fs, /dpdx|dpdxFine|dpdxCoarse/, `${label}: not the colour pass's strands and relief`);
  // the colour pass itself as before: compiled, its strands cut, its lights
  const c = compiled(mesh, n, [LIGHT, HEMI]);
  assert.deepEqual(c.errors, [], `${label} colour`);
  assert.match(c.fs, /discard/);
  return { n, s, c };
}

/* ------------------------------------------------------------------ the switch ------------------------------------------------------------------ */

test('shellCastOn: 1 on a mesh casting its shells\' depth now (furShadow.js puts it as its customDepthMaterial), else 0', () => {
  shellCastOn.update({ object: { customDepthMaterial: new THREE.MeshDepthMaterial() } });
  assert.equal(shellCastOn.value, 1);
  shellCastOn.update({ object: {} });
  assert.equal(shellCastOn.value, 0);
  shellCastOn.update({ object: { customDepthMaterial: undefined } });
  assert.equal(shellCastOn.value, 0);
});

/* ------------------------------------------------------------------ the coat cards ------------------------------------------------------------------ */

test('the coat cards on WebGPU: their shadow cut into the strands and dithered at cards.coatOpacity, as coatCardDepth', () => {
  for (const pattern of [0, 1, 2]) {
    const m = coatCardMaterial(pattern, [0.03, 0.03, 0.03]);
    assert.equal(portOf(m).via, 'tsl:coat');
    const geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
    const k = geo.attributes.position.count;
    geo.setAttribute('aCu', new THREE.BufferAttribute(new Float32Array(k * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(k * 3), 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(k * 4), 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(k * 4), 4));
    const mesh = new THREE.SkinnedMesh(geo, m);
    const bones = [new THREE.Bone(), new THREE.Bone()];
    bones[0].add(bones[1]);
    mesh.add(bones[0]);
    mesh.bind(new THREE.Skeleton(bones));
    const n = nodeMaterialFor(m, {});
    // (not moved before skinning: three's own place in the shadow pass)
    assert.equal(n.castShadowPositionNode ?? null, null);
    const s = compiled(mesh, shadowPass(n));
    assert.deepEqual(s.errors, [], String(pattern));
    assert.match(s.fs, /discard/, 'the strands cut');
    assert.ok(hasNum(s.fs, CARDS.coatOpacity), `cards.coatOpacity ${CARDS.coatOpacity} in the shadow's fragment`);
    assert.ok(DITHER(s.fs), 'the still dither');
    assert.ok(!s.fs.includes('74.7'), 'not the colour pass\'s patches and dapples');
    // the colour pass as before: the strands, the pattern's noise
    const c = compiled(mesh, n, [LIGHT, HEMI]);
    assert.deepEqual(c.errors, [], `${pattern} colour`);
    assert.match(c.fs, /discard/);
    assert.ok(c.fs.includes('74.7'), 'the patches\' and dapples\' noise');
    // (WP-FURCLOSE2: the colour pass's strands soft, their coverage cut against the same still dither: no MSAA on WebGPU)
    assert.ok(DITHER(c.fs), 'the colour pass\'s soft strands dithered');
  }
});

/* ------------------------------------------------------------------ the fur shells ------------------------------------------------------------------ */

const furOf = (F) => {
  const out = [];
  F.root.traverse((o) => o.isMesh && o.material?.userData?.furU && out.push(o));
  return out;
};

test('a dog\'s fur on WebGPU, part by part: its shells out in the shadow pass (skinned as an offset), dithered as furShellDepth', () => {
  const mesh = furOf(buildDog('shepherd'))[0];
  assert.equal(portOf(mesh.material).via, 'tsl:fur');
  checkShells(mesh, 'dog');
});

test('a dog\'s merged coat on WebGPU: its groomed shells out and bent by the wind in the shadow pass, dithered as groomShellDepth', () => {
  const F = buildDog('shepherd');
  mergeCreature(F);
  const mesh = F.shells[0];
  assert.ok(mesh.isSkinnedMesh);
  // (the comb's lean: in the shells' offset alone, not in the shadow's fragment)
  checkShells(mesh, 'merged dog', { marker: /aComb/ });
});

test('a horse\'s hide on WebGPU: its shells out and hanging in the shadow pass (no sway), dithered as beastShellDepth', () => {
  const F = buildBeast('horse', 'bay', 1, { seed: 0.3 });
  const mesh = F.merged[0];
  assert.equal(portOf(mesh.material).via, 'tsl:beast');
  // (the coat's flow: in the shells' offset alone)
  checkShells(mesh, 'horse', { marker: /aKindF/ });
});

test('a chimpanzee\'s hair on WebGPU: its shells out in the shadow pass, dithered as apeShellDepth', async () => {
  await loadSpeciesPresets();
  const A = new ApeRenderer(new THREE.Group());
  const apes = [{ species: 'chimpanzee', role: 'adult', size: 1, p: [0, 0, 0], yaw: 0, anim: 'stand', phase: 0, seed: 0.1 }];
  const wA = { apes };
  for (let i = 0; i < 4; i++) A.update(wA, i / 60, 1 / 60, new THREE.Vector3(0, 1.3, 2));
  const F = A.figs.get(apes[0]);
  assert.ok(F?.fur, 'its hair');
  assert.equal(portOf(F.fur.material).via, 'tsl:ape');
  checkShells(F.fur, 'chimpanzee', { marker: /aKindF/ });
});

/* ------------------------------------------------------------------ the feathers ------------------------------------------------------------------ */

/** A pool as FeatherRenderer.alloc makes it, n cards (as test/webgpuFur.test.js). */
function pool(fr, n) {
  const geo = fr.geo.clone();
  for (const k of ['aTop', 'aUnder', 'aTip', 'aMisc', 'aState', 'aMore', 'aTrace']) geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geo, fr.material, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

test('the feathers on WebGPU: each bent before its matrix in the shadow pass as \'feathers:depth\', its cut-out, not the colour pass\'s', () => {
  const fr = new FeatherRenderer(new THREE.Group());
  const mesh = pool(fr, 400);
  assert.equal(portOf(fr.material).via, 'tsl:feathers');
  const n = nodeMaterialFor(fr.material, {});
  assert.ok(n.castShadowPositionNode?.isNode, 'a position node of its own for the shadow pass');
  const s = compiled(mesh, shadowPass(n));
  assert.deepEqual(s.errors, []);
  // the vane's lift and flutter (sin of the time) before the card's matrix; before, the flat card by three's instancing
  assert.match(s.vs, /\bsin\(/, 'the flutter in the shadow pass');
  const old = compiled(mesh, shadowPass(n, null));
  assert.doesNotMatch(old.vs, /\bsin\(/, 'the flat card before');
  // the fragment: a shell's card none, the feather's cut-out; not its colours (top and under by the face) nor its light
  assert.match(s.fs, /discard/);
  assert.doesNotMatch(s.fs, /front_facing/, 'not the colour pass\'s top and under colours');
  // the colour pass as before
  const c = compiled(mesh, n, [LIGHT, HEMI]);
  assert.deepEqual(c.errors, []);
  assert.match(c.fs, /front_facing/);
  assert.match(c.vs, /\bsin\(/);
});

/* ------------------------------------------------------------------ the rules ------------------------------------------------------------------ */

test('the rules: the feathers\' and the fur shells\' shadow shapes no longer left on WebGPU; the WebGL depth materials as they were', () => {
  const left = JSON.stringify(GPU_RULES.notPorted);
  assert.ok(!left.includes("'feathers:depth'") && !left.includes('furShellDepth'), 'not listed as left');
  for (const p of ['coatCards:card', 'dogs:39', 'animals:56', 'beasts:1257', 'apes:144', 'feathers:card']) {
    const e = GPU_RULES.ported.find((x) => x.patch === p);
    assert.ok(e && /WP-COATSHADOW/.test(e.has), p);
  }
  // (WebGL: the coat cards' and the feathers' own depth materials kept)
  const fr = new FeatherRenderer(new THREE.Group());
  assert.ok(fr.mesh.customDepthMaterial, 'the feathers\' depth');
  assert.equal(typeof fr.mesh.customDepthMaterial.onBeforeCompile, 'function');
});
