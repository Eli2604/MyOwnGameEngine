// WP-PILELOOK (round 406, FEAT-469; the user's answers 900 and 901): a pile cloth's shells (faux fur, mohair, angora:
// operator/clothPile.js) cast their shadow on the tiers whose hair and coat cards cast theirs, rigged and worn garments
// alike, on WebGL (the fur shells' own depth material, render/furShadow.js furShellDepth, with the pile's offset, its
// strands' share as the cover and only a few shells kept: clothKinds.json pileShadow) and WebGPU (render/tslGroom.js
// pileCast); the hair's shells still none. And two ordinary library garments in those cloths: a faux fur mantle and a
// sequinned dress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import FUR_RULES from '../src/files/rules/fur.json' with { type: 'json' };
import { clothMaterial } from '../src/operator/clothFigure.js';
import { CLOTH_KINDS, clothKindsFrame, clothKindsClear, pileDepth, pileCastShells, pileCastAlpha, pileOf, pileShells, kindTier } from '../src/operator/clothPile.js';
import { shellMaterial } from '../src/operator/hairGroom.js';
import { furShellDepth, furDepthAlpha } from '../src/render/furShadow.js';
import { setCardShadows } from '../src/render/cardShadows.js';
import { nodeMaterialFor } from '../src/render/tslMaterials.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** A depth material's patched GLSL (three's depth shader through its onBeforeCompile). */
function patched(m) {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
  m.onBeforeCompile(sh, {});
  return sh;
}

function garmentGeo() {
  const g = new THREE.BoxGeometry(0.3, 0.5, 0.2, 2, 2, 2);
  const n = g.attributes.position.count;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
  return g;
}
/** A cloth rig with one faux fur garment (as ClothRig or garmentWear's K.kinds hands it to clothKindsFrame). */
function rigWith(mat = 'fauxFur') {
  const bone = new THREE.Bone(), skel = new THREE.Skeleton([bone]);
  const body = new THREE.Group();
  body.add(bone);
  const look = { t: 'top', mat, col: '#806040', col2: '#806040', print: 'plain', thick: 1.5 };
  const m = new THREE.SkinnedMesh(garmentGeo(), clothMaterial(look));
  body.add(m);
  m.bind(skel, new THREE.Matrix4());
  return { rig: { fig: { detail: true, skel }, on: true, items: [{ g: look, i: 0, mesh: m, mat: m.material, wet: 0 }] }, body };
}

/* ------------------------------------------------------------------ the rules ------------------------------------------------------------------ */

test('the rules: pileShadow.shells, at most that many of the drawn shells cast, every k-th from the innermost', () => {
  const S = CLOTH_KINDS.pileShadow.shells;
  assert.ok(S >= 1 && S <= 8, String(S));
  assert.equal(pileCastShells(0), 0);
  for (let drawn = 1; drawn <= 12; drawn++) {
    const k = Math.ceil(drawn / S);
    let n = 0;
    for (let i = 0; i < drawn; i++) if (i % k === 0) n++;
    assert.equal(pileCastShells(drawn), n, `${drawn} drawn`);
    assert.ok(pileCastShells(drawn) <= S);
  }
  // (each tier's drawn shells: few in the shadow pass)
  for (const t of ['ultra', 'high']) assert.ok(pileCastShells(pileShells(pileOf('fauxFur'), kindTier(t).shells) - 1) <= S, t);
});

test('a pile shell\'s opacity in the shadow: the fur\'s × the cloth\'s dens; the fur\'s own unchanged', () => {
  for (const k of ['fauxFur', 'mohair', 'angora']) {
    const P = pileOf(k);
    for (const s of [0.2, 0.5, 0.8]) assert.ok(Math.abs(pileCastAlpha(s, P) - furDepthAlpha(s) * P.dens) < 1e-9, `${k} ${s}`);
  }
  assert.ok(pileCastAlpha(0.3, pileOf('fauxFur')) > pileCastAlpha(0.3, pileOf('mohair')), 'the fur\'s pile denser than mohair\'s halo');
  assert.equal(furDepthAlpha(0), 1);
  assert.equal(furDepthAlpha(0.5), FUR_RULES.shadow.opacity * Math.pow(0.5, FUR_RULES.shadow.fade));
});

/* ------------------------------------------------------------------ WebGL ------------------------------------------------------------------ */

test('the pile\'s depth material: the fur shells\' own, the pile\'s offset, its cover and the shells kept; its own key', () => {
  const sm = shellMaterial();
  const H = sm.userData.hair;
  const d = pileDepth(H);
  assert.equal(d.isMeshDepthMaterial, true);
  assert.equal(d.name, 'furShellDepth', 'furShadow.js furShellDepth, not a copy');
  const sh = patched(d);
  // the same uniform objects as the shells' (clothKindsFrame's uShells, wet and sway follow)
  assert.equal(sh.uniforms.uShells, H.uShells);
  assert.equal(sh.uniforms.uFurWx, H.uFurWx);
  assert.equal(sh.uniforms.uFlow, H.uFlow);
  // the offset as the colour pass's (hairGroom.js shellMaterial): hs by the instance, out along the strand
  assert.match(sh.vertexShader, /float pileHs = \(float\(gl_InstanceID\) \+ 1\.0\) \/ max\(1\.0, uShells\);/);
  assert.match(sh.vertexShader, /transformed \+= pileDir \* pileHs \* pileL/);
  assert.match(sh.vertexShader, /vFurSh = pileHs;/);
  assert.match(sh.vertexShader, /vFurCv = aHairA\.y;/, 'the cover: the cloth\'s dens');
  // the shells past pileShadow.shells collapsed in the vertex stage (no fragment)
  assert.match(sh.vertexShader, new RegExp(`mod\\(float\\(gl_InstanceID\\), ceil\\(uShells / ${CLOTH_KINDS.pileShadow.shells}\\.0\\)\\) < 0\\.5`));
  assert.match(sh.vertexShader, /gl_Position = vec4\(2\.0, 2\.0, 2\.0, 1\.0\);/);
  // the dither: the fur's opacity × the cover
  assert.match(sh.fragmentShader, /\* vFurCv <= furIgn\(gl_FragCoord\.xy\)\) discard;/);
  assert.match(sh.fragmentShader, new RegExp(FUR_RULES.shadow.opacity.toFixed(3).replace('.', '\\.')));
  assert.match(d.customProgramCacheKey(), /^fur-depth-pile-v2/);
});

test('the fur shells\' depth without cover or keep: its shader as before (the creatures\' coats untouched)', () => {
  const d = furShellDepth({ key: 'probe', decl: 'attribute float aShell;', vertex: 'transformed += normal * aShell * 0.01;' });
  const sh = patched(d);
  assert.doesNotMatch(sh.vertexShader + sh.fragmentShader, /vFurCv/);
  assert.doesNotMatch(sh.vertexShader, /gl_Position = vec4\(2\.0/);
  assert.match(sh.fragmentShader, /pow\(max\(0\.0, 1\.0 - vFurSh\), [0-9.]+\) <= furIgn\(gl_FragCoord\.xy\)\) discard;/);
  assert.equal(d.customProgramCacheKey().split('|')[0], 'fur-depth-probe-v2');
});

test('a pile\'s mesh: its shells\' depth on it and its castShadow by the cards\' tier; only where it is drawn', () => {
  const { rig, body } = rigWith();
  try {
    setCardShadows(true, body);
    clothKindsFrame(rig, 0, 'ultra');
    const pile = rig.items[0].pile;
    assert.ok(pile?.visible, 'drawn close up on ultra');
    assert.ok(pile.userData.furDepth?.isMeshDepthMaterial, 'its depth material');
    assert.equal(pile.customDepthMaterial, pile.userData.furDepth, 'cast as drawn');
    assert.equal(pile.castShadow, true);
    assert.equal(pile.material.userData.pileShadow, true, 'its WebGPU port casts too');
    // (its depth's uniforms the shells' own: the count the frame set)
    assert.equal(patched(pile.customDepthMaterial).uniforms.uShells.value, pile.material.userData.hair.uShells.value);
    // the tier below (medium: the cards cast none; render/view.js setQuality walks the scene): the garment's own shadow
    setCardShadows(false, body);
    clothKindsFrame(rig, 0, 'medium');
    assert.equal(pile.castShadow, false);
    assert.equal(pile.customDepthMaterial, undefined);
    setCardShadows(true, body);
    assert.equal(pile.castShadow, true, 'back on with the switch');
    assert.equal(pile.customDepthMaterial, pile.userData.furDepth);
    // far off: no shells drawn, none cast (an invisible mesh casts nothing)
    clothKindsFrame(rig, 50, 'ultra');
    assert.equal(pile.visible, false);
    // taken off: its depth freed with it
    let freed = false;
    pile.userData.furDepth.addEventListener('dispose', () => (freed = true));
    clothKindsClear(rig);
    assert.ok(freed, 'its depth material disposed');
  } finally {
    setCardShadows(false);
  }
});

/* ------------------------------------------------------------------ WebGPU ------------------------------------------------------------------ */

// The offline WGSL compiler (as test/gpuCoatShadow.test.js): three/webgpu's node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();

function compiled(obj, n) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  const m = obj.material;
  obj.material = n;
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    Object.assign(b, { scene: SCENE, camera: CAM, material: n, environmentNode: null, fogNode: null });
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([]);
    b.build();
    return { vs: b.vertexShader, fs: b.fragmentShader, errors: errors.filter((e) => /error|invalid/i.test(e)) };
  } finally {
    console.error = oe;
    console.warn = ow;
    obj.material = m;
  }
}
function shadowPass(n, pos = undefined) {
  const S = new W.NodeMaterial();
  Object.assign(S, { isShadowPassMaterial: true, name: 'ShadowMaterial', blending: THREE.NoBlending, fog: false, side: THREE.DoubleSide });
  const { colorNode, positionNode } = R._getShadowNodes(n);
  S.colorNode = colorNode ?? S.colorNode;
  S.positionNode = pos === undefined ? positionNode : pos;
  return S;
}

test('WebGPU: the pile\'s shadow pass built as three builds it, its shells out and dithered; the hair\'s shells none', () => {
  const { rig, body } = rigWith();
  SCENE.add(body);
  try {
    clothKindsFrame(rig, 0, 'ultra');
    const pile = rig.items[0].pile;
    const n = nodeMaterialFor(pile.material, {});
    assert.ok(n.castShadowPositionNode?.isNode, 'a position node of its own for the shadow pass');
    const s = compiled(pile, shadowPass(n));
    assert.deepEqual(s.errors, []);
    assert.match(s.vs, /skinIndex/, 'skinned');
    assert.match(s.vs, /instance_index/, 'each instance a shell');
    // (the old way: three's own place, the shells at the skin; the colour pass's positionNode reads its uniforms through a
    // material reference, which this pass's own material lacks: why the cast has a node of its own)
    const old = compiled(pile, shadowPass(n, null));
    assert.notEqual(s.vs, old.vs, 'the shells\' offset in the shadow pass');
    assert.match(s.fs, /discard/);
    assert.ok(s.fs.includes('0.06711056') && s.fs.includes('52.9829189'), 'the still dither');
    assert.doesNotMatch(s.fs, /dpdx|dpdxFine|dpdxCoarse/, 'not the colour pass\'s strands');
    // the colour pass as before: compiled, its strands cut
    const c = compiled(pile, n);
    assert.deepEqual(c.errors, []);
    assert.match(c.fs, /discard/);
    // the hair's shells: no shadow node of their own
    assert.equal(nodeMaterialFor(shellMaterial(), {}).castShadowPositionNode ?? null, null);
  } finally {
    clothKindsClear(rig);
    SCENE.remove(body);
  }
});

test('the code: one depth material (furShellDepth reused), the port in tslGroom.js, the known limit updated', () => {
  const cp = read('src/operator/clothPile.js');
  assert.match(cp, /furShellDepth\(/);
  assert.match(cp, /furShadow\(m, pileDepth\(/);
  assert.doesNotMatch(cp, /new THREE\.MeshDepthMaterial/, 'no depth material of its own');
  assert.match(read('src/render/tslGroom.js'), /if \(m\.userData\.pileShadow\) pileCast\(n, U\);/);
  const kl = read('docs/engine/known-limitations.md');
  assert.doesNotMatch(kl, /A pile cloth's shells cast no shadow/);
  assert.match(kl, /pileShadow\.shells/);
});

/* ------------------------------------------------------------------ the library ------------------------------------------------------------------ */

test('the library: a faux fur mantle and a sequinned dress, ordinary pattern garments with their cloth', () => {
  const index = JSON.parse(read('public/library/objects/index.json'));
  for (const [id, cloth, kind] of [['kit/garments/fur-mantle', 'fauxFur', 'cloak'], ['kit/garments/sequin-dress', 'glitter', 'dress']]) {
    const dir = `public/library/objects/${id}`;
    const E = JSON.parse(read(`${dir}/entry.json`));
    assert.equal(E.id, id);
    assert.equal(E.garment?.cloth, cloth, `${id}: its cloth`);
    assert.equal(E.garment.kind, kind);
    assert.equal(E.garment.fit, 'cloth');
    assert.equal(E.garment.source?.pose, 'bind', 'draped on the bind pose as the kit\'s cloth');
    assert.ok(existsSync(new URL(`../${dir}/object.glb`, import.meta.url)), `${id}: its mesh`);
    assert.ok(E.notes?.length > 20, `${id}: its notes`);
    assert.ok(index.items.some((x) => x.id === id), `${id}: in the index`);
  }
  const bake = read('scripts/bakeWornGear.mjs');
  assert.match(bake, /'fur-mantle': \{ id: 'kit\/garments\/fur-mantle'.*mat: 'fauxFur'/);
  assert.match(bake, /'sequin-dress': \{ id: 'kit\/garments\/sequin-dress'.*template: 'dress', mat: 'glitter'/);
});
