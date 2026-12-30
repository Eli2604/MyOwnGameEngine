// WP-ONELOOK (round 399, FEAT-469; the user's rules: uniform, each quality tier visibly different): worn library garments
// (operator/garmentWear.js, not through the cloth rig) take the cloths beyond the weaves by the tier and the distance by the
// pattern garments' own code path (operator/clothPile.js clothKindsFrame: the glitter's share and dust, a pile cloth's
// shells); a cat's stripes and spots on its coat cards and the fringe's fins by the shells' own function (render/furShade.js
// COAT_PATTERN_GLSL, render/tslLook.js coatStripeTsl); the hoofed beasts' and the fox's hide shells lit along the strand as
// the other coats (fur.json hideKK by species, the sheen kept), on WebGL and WebGPU.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import FUR from '../src/files/rules/fur.json' with { type: 'json' };
import { clothMaterial } from '../src/operator/clothFigure.js';
import { CLOTH_KINDS, kindTier, pileOf, pileShells } from '../src/operator/clothPile.js';
import { garmentFrame, unwearGarments } from '../src/operator/garmentWear.js';
import { COAT_PATTERN_GLSL, furFragLight, FUR_FRAG_LIGHT } from '../src/render/furShade.js';
import { buildAnimal, mergeCreature } from '../src/render/animals.js';
import { buildDog } from '../src/render/dogs.js';
import { buildMergedCards, catPatternOf, coatCardMaterial } from '../src/render/coatCards.js';
import { buildBeast, hideKK, HIDE_KK } from '../src/render/beasts.js';
import { BEAST_SHELL_READS } from '../src/render/tslBeastShell.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

function garmentGeo() {
  const g = new THREE.BoxGeometry(0.3, 0.5, 0.2, 2, 2, 2);
  const n = g.attributes.position.count;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
  return g;
}

/* ------------------------------------------------------------- worn library garments ------------------------------------------------------------- */

/** A figure wearing two library garments as wearGarment leaves them (K.kinds: their near meshes, their looks). */
function wearer() {
  const bone = new THREE.Bone(), skel = new THREE.Skeleton([bone]);
  const body = new THREE.Group();
  const fig = { detail: true, skel, kitHidden: false };
  const K = { garments: [], parts: [], kinds: { fig, on: true, items: [] } };
  for (const [kind, mat] of [['top', 'fauxFur'], ['dress', 'glitter']]) {
    const look = { t: kind, mat, col: '#806040', col2: '#806040', print: 'plain', thick: 1.5 };
    const m = new THREE.SkinnedMesh(garmentGeo(), clothMaterial(look));
    body.add(m);
    m.bind(skel, new THREE.Matrix4());
    const made = { id: 'kit/garments/' + kind, kind, fit: 'cloth', near: [m], far: [], mats: [m.material], live: [] };
    K.garments.push(made);
    K.kinds.items.push({ g: look, i: K.kinds.items.length, mesh: m, mat: m.material, wet: 0, owner: made });
  }
  fig.kitGear = K;
  return { fig, K, body };
}

test('a worn library garment: its pile\'s shells and its glitter by the tier, the pattern garments\' code path', () => {
  const { fig, K, body } = wearer();
  garmentFrame(fig);
  const [fur, glt] = K.kinds.items;
  // (node: no tier set, medium's: render/quality.js LIVE.name undefined; his distance 0: no cloth rig, no camera)
  const T = kindTier(undefined);
  assert.ok(T.shells > 0, 'medium draws shells');
  assert.ok(fur.pile?.visible, 'the faux fur\'s pile drawn close up');
  assert.equal(fur.pile.parent, body, 'beside its garment');
  assert.equal(fur.pile.geometry.instanceCount, pileShells(pileOf('fauxFur'), T.shells) - 1);
  // (WP-PILELOOK: its shadow by the cards' tier, as the pattern garments' piles: none on medium; test/clothPileShadow.test.js)
  assert.equal(fur.pile.castShadow, false, 'no shadow on medium, as the pattern garments\' piles');
  assert.equal(glt.mat.userData.cloth.uGlt2.value.x, T.glitter, 'the sequins\' share the tier\'s');
  assert.equal(glt.mat.userData.cloth.uGlt2.value.y, T.dust);
  // his kit hidden (the Rig's sculpt mode): none
  fig.kitHidden = true;
  garmentFrame(fig);
  assert.equal(fur.pile.visible, false);
  fig.kitHidden = false;
  // his far meshes: none
  fig.detail = false;
  garmentFrame(fig);
  assert.equal(fur.pile.visible, false);
  fig.detail = true;
  // its near mesh hidden (the figure rung, or simulated close up): none
  fur.mesh.visible = false;
  garmentFrame(fig);
  assert.equal(fur.pile.visible, false);
  fur.mesh.visible = true;
  garmentFrame(fig);
  assert.ok(fur.pile.visible);
  // taken off with the garments
  const pile = fur.pile;
  unwearGarments(fig, K);
  assert.equal(K.kinds, null);
  assert.ok(!pile.parent, 'the pile off him');
});

test('each tier differs: the worn garment\'s shells and glitter step with the tier as the pattern garments\'', () => {
  const tiers = ['ultra', 'high', 'medium', 'low', 'lowest'].map((t) => kindTier(t));
  for (let i = 1; i < tiers.length; i++) {
    const a = tiers[i - 1], b = tiers[i];
    assert.ok(a.glitter > b.glitter || a.shells > b.shells || a.dust > b.dust, `tier ${i} below the one above`);
  }
  assert.equal(CLOTH_KINDS.tiers.ultra.shells > CLOTH_KINDS.tiers.medium.shells, true);
});

test('wearGarment hands each cloth part\'s near level to the one code path; no copy of it', () => {
  const t = code('src/operator/garmentWear.js');
  assert.match(t, /import \{ clothKindsFrame, clothKindsClear \} from '\.\/clothPile\.js';/);
  assert.match(t, /if \(look && tag !== 'far'\) \{/);
  assert.match(t, /R\.items\.push\(\{ g: look, i: R\.items\.length, mesh: m, mat, wet: 0, owner: made \}\);/);
  assert.match(t, /clothKindsFrame\(R, viewDistance\(fig\), LIVE\.name\);/);
  assert.match(t, /if \(K\.kinds\) clothKindsClear\(K\.kinds\), \(K\.kinds = null\);/);
  // (no second pile or glitter of its own)
  assert.doesNotMatch(t, /pileGeometry|uGlt2/);
});

/* ------------------------------------------------------------- the cats' fringe ------------------------------------------------------------- */

test('a tiger\'s cards and fins: its stripes by the shells\' own function, the pattern\'s inputs by vertex', () => {
  const F = buildAnimal('tiger', 'tiger', 1, { seed: 0.4 });
  assert.ok(F, 'the tiger\'s figure read');
  mergeCreature(F);
  const fur = F.shells.find((m) => m.geometry?.userData?.groomRest);
  const cat = catPatternOf(fur);
  assert.ok(cat, 'a tiger\'s pattern');
  assert.equal(cat.material.userData.coat.uPattern.value, 12, '10 + the tiger\'s pattern');
  assert.equal(cat.material, coatCardMaterial(12, cat.material.userData.coat.uPatch.value.toArray()), 'shared, one a pattern');
  const regions = { trunk: { len: 0.02, dens: 1, lie: 0.6, root: '#8a4a10', tip: '#c87420' }, leg: { len: 0.012, dens: 1, lie: 0.6 }, head: { len: 0.01, dens: 1, lie: 0.6 }, tail: { len: 0.015, dens: 1, lie: 0.6 } };
  assert.ok(buildMergedCards(F, regions, 5));
  assert.equal(F.coatCards.material, cat.material, 'its cards the pattern\'s material');
  assert.ok(F.coatFins?.length, 'its fins');
  assert.equal(F.coatFins[0].material, cat.material, 'its fins the same');
  for (const g of [F.coatCards.geometry, F.coatFins[0].geometry]) {
    const q = g.attributes.aCq;
    assert.ok(q && q.itemSize === 4, 'aCq on every vertex');
    for (let i = 0; i < q.count; i += 97) {
      const part = q.getX(i) % 10;
      assert.ok(part >= 0 && part <= 6.001, `a part: ${q.getX(i)}`);
      assert.ok(Math.abs(q.getY(i)) <= 1.001, 'a normal\'s y');
      assert.ok(q.getZ(i) > 0, 'its scale');
    }
  }
  // a dog has no pattern: its cards and fins as before
  const dog = buildDog('shepherd', 1);
  mergeCreature(dog);
  const dfur = dog.shells.find((m) => m.geometry?.userData?.groomRest);
  assert.equal(catPatternOf(dfur), null);
  assert.ok(buildMergedCards(dog, regions, 3));
  assert.equal(dog.coatCards.material, coatCardMaterial());
  assert.equal(dog.coatCards.geometry.attributes.aCq, undefined);
});

test('the pattern one function: the shells, the cards and the fins, on both paths', () => {
  // the GLSL: the shells call it, the cards' material includes it and calls it for 10 + a cat's pattern
  assert.match(COAT_PATTERN_GLSL, /float coatStripe\(vec3 P, float along, float part, float ny, float pattern\)/);
  assert.match(COAT_PATTERN_GLSL, /float coatBelly\(float part, float ny\)/);
  const m = coatCardMaterial(13, [0.02, 0.02, 0.02]);
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_end>' };
  m.onBeforeCompile(sh, {});
  assert.ok(sh.vertexShader.includes('attribute vec4 aCq;') && sh.vertexShader.includes('vCq = aCq;'));
  assert.ok(sh.fragmentShader.includes('float coatStripe('));
  assert.ok(sh.fragmentShader.includes('} else if (uPattern > 10.5) {'));
  assert.ok(sh.fragmentShader.includes('coatStripe(cqP, cqAlong, cqPart, vCq.y, uPattern - 10.0) * (1.0 - coatBelly(cqPart, vCq.y))'));
  assert.ok(sh.fragmentShader.includes('} else if (uPattern > 1.5 && uPattern < 2.5) {'), 'the dapples no longer take every pattern over 1.5');
  assert.equal(sh.uniforms.uPattern.value, 13);
  assert.equal(m.customProgramCacheKey().split('|')[0], 'coat-card-v4');
  const animals = read('src/render/animals.js');
  assert.ok(animals.includes('coatStripe(P, along, uPart, N.y, uPattern)'));
  assert.ok(animals.includes("(merged ? 'animal-fur-merged-v8' : 'animal-fur-v6')"));
  // the WebGPU path: the shells' and the cards' one port
  const look = code('src/render/tslLook.js');
  assert.match(look, /export function coatStripeTsl\(P, along, part, ny, pattern\)/);
  assert.match(look, /coatStripeTsl\(P, along, part, vCq\.y, pattern\.sub\(10\)\)/);
  assert.match(look, /const cat = \(U\?\.uPattern\?\.value \?\? 0\) > 10\.5;/);
  assert.match(code('src/render/tslFur.js'), /coatStripeTsl\(Pp, along, part, N\.y, pattern\)/);
});

/* ------------------------------------------------------------- the hide's highlight ------------------------------------------------------------- */

test('the hoofed beasts\' and the fox\'s hide lit along the strand: its species\' lobes from the rules, the sheen kept', () => {
  assert.ok(HIDE_KK.far > 0 && HIDE_KK.far < 1);
  for (const sp of ['horse', 'deer', 'cattle', 'sheep', 'goat', 'boar', 'fox', 'elephant']) assert.equal(HIDE_KK[sp].length, 4, sp);
  assert.ok(HIDE_KK.horse[1] > HIDE_KK.sheep[1], 'a horse\'s sleek coat brighter than wool');
  assert.deepEqual(hideKK('nobody'), HIDE_KK.default);
  const horse = buildBeast('horse', 'bay', 1, { seed: 0.1 });
  const fox = buildBeast('fox', 'fox', 1, { seed: 0.2 });
  assert.ok(horse && fox);
  assert.deepEqual(horse.T.hideMat.userData.U.uFurKK.value.toArray(), HIDE_KK.horse);
  assert.deepEqual(fox.T.hideMat.userData.U.uFurKK.value.toArray(), HIDE_KK.fox);
  assert.ok(horse.T.hideMat.sheen > 0, 'the sheen kept');
  assert.equal(horse.T.hideMat.customProgramCacheKey().split('|')[0], 'beast-hide-v10');
  const sh = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <normal_fragment_maps>\n#include <color_fragment>\n#include <emissivemap_fragment>\n#include <lights_fragment_end>',
  };
  horse.T.hideMat.onBeforeCompile(sh);
  const v = sh.vertexShader, f = sh.fragmentShader;
  assert.ok(v.includes('vFurTan = normalize(normalMatrix * furT + 1e-5);'), 'the strand\'s way, skinned');
  assert.ok(v.includes(`vec3 furT = normal + aKindF * ${FUR.hide.lean.toFixed(3)};`));
  assert.ok(f.includes(`vec4 beastKK = vec4(uFurKK.x, uFurKK.yzw * mix(${FUR.hideKK.far.toFixed(3)}, 1.0, beastCover));`));
  assert.ok(f.includes(furFragLight('beastKK')) && furFragLight('beastKK') !== FUR_FRAG_LIGHT);
  assert.ok(f.indexOf('beastKK.x * (1.0 + wetK)') < f.indexOf('float fsO'), 'the lobes before the coat\'s own shade');
  assert.ok(f.includes('furWetL = max(clamp(uCoatWx.x, 0.0, 1.0) * (1.0 - uCtOn.x)'));
  assert.equal(sh.uniforms.uFurKK, horse.T.hideMat.userData.U.uFurKK);
  // the WebGPU port: furLit's lobes with the hide's own, its strand's way packed with the tip (no varying more)
  assert.ok(BEAST_SHELL_READS.uniforms.includes('uFurKK'));
  const t = code('src/render/tslBeastShell.js');
  assert.match(t, /return furLit\(n, tangent, kkOut, P, \{ KK, shade: coatShade\(\{ shell: vShell, cover: pCover, normal: pN, contact: true \}\) \}\);/);
  assert.match(t, /const vTip = varying\(vec4\(sT\.sub\(nrm\.mul\(dot\(sT, nrm\)\)\), aKindG\.z\)\);/);
  assert.match(t, /mix\(float\(KK_FAR\), 1\.0, clamp\(pCover, 0\.0, 1\.0\)\)/);
  assert.doesNotMatch(t, /\bnormalView\b/);
});
