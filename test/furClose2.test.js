// WP-FURCLOSE2 (round 360, FEAT-454; the lead's shot of human.html's dog after WP-HUMANLABFIX: the coat still a mosaic of
// dithered square cells, its outline stair-stepped with no fringe of hairs): the close strands chosen by whole cells and soft
// (render/furClose.js), more shells close up, the fringe's fins and the cards' soft strands (render/coatCards.js), the
// highlight along the strand on the parted coats and the cards, the WebGPU ports (render/tslFur.js, tslBeastShell.js,
// tslLook.js coatCardNode), human.html's dog (ui/humanLabCreature.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import FUR from '../src/files/rules/fur.json' with { type: 'json' };
import { FUR_CLOSE, FUR_CLOSE_GLSL, FC_U, furCloseAa, furCloseGlsl, shellPlaces, closeShellCount, shellsAt, setShellCount } from '../src/render/furClose.js';
import { buildDog, dogFurColour, DOG_SHELLS } from '../src/render/dogs.js';
import { mergeCreature } from '../src/render/animals.js';
import { coatFinGeometry, coatCardMaterial, buildPartFins, buildMergedCards, setCoatFins, recolourPartFins, dropCoatCards, FRINGE } from '../src/render/coatCards.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

test('the rules: whole fine cells, a soft rim, the root\'s shade, the shells close up, the fringe', () => {
  const C = FUR.close, R = FUR.fringe;
  assert.ok(Number.isInteger(C.fine) && C.fine >= 2, 'the fine cells nest in the old ones');
  assert.ok(C.px[1] > C.px[0] && C.px[0] > 0);
  assert.ok(C.tip > 0 && C.tip < 1 && C.msaaCut > 0 && C.msaaCut < 0.2);
  assert.ok(C.ao[0] > 0.5 && C.ao[0] < 1 && C.ao[1] > 0 && C.ao[1] <= 1, 'a mild root occlusion');
  assert.ok(C.round > 0 && C.round < 0.6 && C.mottle > 0);
  assert.ok(C.shells.near >= C.near && C.shells.between >= 1);
  assert.equal(C.kk.length, 4);
  assert.equal(FRINGE, R);
  assert.ok(R.near > 0 && R.far > R.near && R.far <= C.far + 1e-9, 'the fins only at the close rungs');
  assert.ok(R.sil[1] > R.sil[0] && R.sil[0] > 0 && R.sil[1] <= 1);
  assert.ok(R.spacing > 0 && R.spacing < 0.005 && R.minLen > 0 && R.maxEdges > 1000);
  assert.ok(R.lift >= 0 && R.lift <= 1 && R.ao > 0 && R.ao < 1 && R.kk.length === 3);
});

test('the shells close up: the first n where they were, the rest between them; all drawn only within shells.near', () => {
  const p = shellPlaces(8);
  assert.equal(p.length, closeShellCount(8));
  assert.equal(closeShellCount(8), 8 + 7 * FUR_CLOSE.shells.between);
  for (let k = 0; k < 8; k++) assert.ok(Math.abs(p[k] - k / 7) < 1e-6, 'the far rungs\' shells as they were');
  for (let k = 8; k < p.length; k++) assert.ok(p[k] > 0 && p[k] < 1 && ![...p.slice(0, 8)].some((x) => Math.abs(x - p[k]) < 1e-6), 'between them');
  assert.deepEqual([...shellPlaces(1)], [0]);
  assert.equal(closeShellCount(1), 1, 'a bare hide one');
  assert.equal(shellsAt(8, null), 8);
  assert.equal(shellsAt(8, FUR_CLOSE.shells.near + 0.1), 8);
  assert.equal(shellsAt(8, FUR_CLOSE.shells.near - 0.1), closeShellCount(8));
  // (an InstancedMesh's count; a geometry's instance count, never past its shells)
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(shellPlaces(4), 1));
  const m = { geometry: g };
  setShellCount(m, 99);
  assert.equal(g.instanceCount, closeShellCount(4));
  const F = buildDog('shepherd');
  let parts = 0;
  F.root.traverse((o) => {
    if (!o.isInstancedMesh || !o.geometry.attributes.aFurK) return;
    parts++;
    assert.equal(o.count, DOG_SHELLS, 'a parted dog\'s shells as before');
    assert.equal(o.instanceMatrix.count, closeShellCount(DOG_SHELLS));
  });
  assert.ok(parts > 5);
  mergeCreature(F);
  assert.equal(F.shells[0].geometry.instanceCount, DOG_SHELLS);
  assert.equal(F.shells[0].geometry.attributes.aShell.count, closeShellCount(DOG_SHELLS));
  assert.match(read('src/render/beasts.js'), /closeShellCount\(shells\)\]\.map\(\(n\) =>/);
  assert.match(read('src/render/beasts.js'), /F\.setClose = \(on\) =>/);
  assert.match(read('src/render/animals.js'), /setShellCount\(m, shellsAt\(SHELLS, near\)\)/);
  assert.match(read('src/render/dogs.js'), /setShellCount\(m, shellsAt\(SHELLS, eye \? dist : null\)\)/);
});

test('the GLSL: the rung and the fine strands by the old cell\'s hash, not a pixel\'s dither; coverage, alpha to coverage, the mottle', () => {
  const s = furCloseGlsl('gP', '220.0', 'vShell', 'q', 'len', 'FAR;');
  assert.ok(s.includes('FAR;'), 'the far cut kept');
  assert.ok(!s.includes('gl_FragCoord.xy + 17.0'), 'no pixel dither for the rung');
  assert.match(s, /> fcH\(fcQ0 \+ 7\.7\)/);
  assert.match(s, /> fcH\(fcQ0 \+ 5\.1\)/);
  assert.match(s, /diffuseColor\.a = fcCov;/);
  assert.match(s, /else if \(fcCov <= fcDither\(\)\) discard;/);
  assert.match(s, /fcVary = fcN\(gP \* fcS \* 0\.5\);/, 'the undercoat a mottle, not a flat colour a cell');
  assert.match(FUR_CLOSE_GLSL, /#ifdef VEL_OUT\n  return fcIgn\(gl_FragCoord\.xy \+ 5\.588238 \* uFcAa\.y\);/, 'the dither moving under the TAA');
  assert.match(FUR_CLOSE_GLSL, /uniform vec2 uFcAa;/);
  // (each shell coat shades by them and has alpha to coverage, its program key bumped)
  for (const [f, keys] of [['src/render/dogs.js', ["'dog-fur-merged-v7'", "'dog-fur-v6'"]], ['src/render/animals.js', ["'animal-fur-merged-v8'", "'animal-fur-v6'"]], ['src/render/beasts.js', ["'beast-hide-v10'"]], ['src/render/coatCards.js', ["'coat-card-v4'"]]]) {
    const t = read(f);
    for (const k of keys) assert.ok(t.includes(k), `${f}: ${k}`);
    assert.ok(t.includes('furCloseMaterial(m)'), `${f}: alpha to coverage`);
    assert.ok(t.includes('FC_U'), `${f}: the shared uniforms`);
    if (!f.includes('coatCards')) assert.match(t, /fcV\(fh\(q \+ 3\.7\)\)/, `${f}: the close shade`);
  }
});

test('alpha to coverage only where the target has samples; the frame for the TAA\'s dither', () => {
  const r = (t, aa = false, frame = 70) => ({ getRenderTarget: () => t, getContext: () => ({ getContextAttributes: () => ({ antialias: aa }) }), info: { render: { frame } } });
  furCloseAa(r({ samples: 4 }));
  assert.deepEqual(FC_U.uFcAa.value.toArray(), [1, 6]);
  furCloseAa(r({ samples: 0 }));
  assert.equal(FC_U.uFcAa.value.x, 0);
  furCloseAa(r(null, true));
  assert.equal(FC_U.uFcAa.value.x, 1, 'an antialiased canvas');
  furCloseAa(r(null, false));
  assert.equal(FC_U.uFcAa.value.x, 0);
});

test('the fins: one quad an edge with both ends furred, rooted in the coat, out along the coat\'s way; a fin flagged for the shader', () => {
  const box = new THREE.BoxGeometry(0.2, 0.2, 0.2, 2, 2, 2);
  const nv = box.attributes.position.count;
  const g = coatFinGeometry({ position: box.attributes.position, normal: box.attributes.normal, index: box.index }, { lenOf: () => 0.02, colourOf: () => [[0.1, 0.1, 0.1], [0.2, 0.2, 0.2]] });
  const tris = box.index.count / 3;
  assert.ok(g.userData.fins > tris && g.userData.fins <= tris * 3, `${g.userData.fins} fins for ${tris} triangles`);
  assert.equal(g.attributes.position.count, g.userData.fins * 4);
  const cu = g.attributes.aCu;
  for (let i = 0; i < cu.count; i++) assert.ok(cu.getZ(i) > 1.5, 'a fin, not a card');
  // (a tip further out than its root by about the length; WP-FURCLOSE3: lying along the surface, test/furClose3.test.js)
  const P = g.attributes.position, root = new THREE.Vector3().fromBufferAttribute(P, 0), tip = new THREE.Vector3().fromBufferAttribute(P, 2);
  assert.ok(Math.abs(root.distanceTo(tip) - 0.02 * FRINGE.len) < 0.02 * FRINGE.rise + 0.002);
  // (none where the fur is short; a cap on the edges)
  assert.equal(coatFinGeometry({ position: box.attributes.position, normal: box.attributes.normal, index: box.index }, { lenOf: () => FRINGE.minLen / 2, colourOf: () => [[0, 0, 0], [0, 0, 0]] }).userData.fins, 0);
  assert.equal(coatFinGeometry({ position: box.attributes.position, normal: box.attributes.normal, index: box.index }, { lenOf: () => 0.02, colourOf: () => [[0, 0, 0], [0, 0, 0]], max: 10 }).userData.fins, 10);
  assert.ok(nv > 0);
});

test('the cards\' and fins\' material: soft strands, the fin only at the outline and close up, lit along the strand', () => {
  const m = coatCardMaterial();
  assert.equal(m.alphaToCoverage, true);
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <lights_fragment_end>' };
  m.onBeforeCompile(sh, {});
  const f = sh.fragmentShader;
  assert.ok(sh.uniforms.uFcAa === FC_U.uFcAa);
  assert.ok(!f.includes('if (along > 1.0 || abs(fract(sx) - 0.5) > shw) discard;'), 'no hard cut');
  assert.match(f, /float ccA = clamp\(\(shw - abs\(fract\(sx\) - 0\.5\)\) \/ ccWx \+ 0\.5, 0\.0, 1\.0\)/);
  assert.match(f, /if \(vCu\.z > 1\.5\) \{/);
  assert.ok(f.includes(`smoothstep(${FRINGE.sil[0]}, ${FRINGE.sil[1]}, sil)`));
  assert.match(f, /reflectedLight\.directSpecular \+= directionalLights\[ci\]\.color/);
  // (the WebGPU port: the same, cut against a still dither, its lobes, no alpha to coverage)
  const t = code('src/render/tslLook.js');
  assert.match(t, /const fin = smoothstep\(FRINGE\.sil\[0\], FRINGE\.sil\[1\], sil\)/);
  assert.match(t, /If\(a\.lessThanEqual\(cardIgn\(screenCoordinate\.xy\)\), \(\) => Discard\(\)\);/);
  assert.match(t, /n\.alphaToCoverage = false;/);
  assert.doesNotMatch(t.slice(t.indexOf('export function coatCardNode'), t.indexOf('export function eyeNode')), /\bnormalView\b/, 'surfaceNormalView, never normalView');
});

test('a merged dog\'s fins with its cards, shown close up by the rung, dropped with them; a parted dog\'s, recoloured with its coat', () => {
  const F = buildDog('shepherd');
  mergeCreature(F);
  const regions = { trunk: { len: 0.03, dens: 1, lie: 0.6, root: '#553322', tip: '#886644' }, head: { len: 0.015, dens: 1, lie: 0.6 } };
  assert.ok(buildMergedCards(F, regions, 3));
  assert.equal(F.coatFins.length, 1);
  const fins = F.coatFins[0];
  assert.ok(fins.isSkinnedMesh && fins.skeleton === F.shells[0].skeleton);
  assert.equal(fins.castShadow, false);
  assert.equal(fins.visible, false, 'hidden till the rung shows it');
  setCoatFins(F, true);
  assert.ok(fins.visible);
  assert.match(read('src/render/coatCards.js'), /setCoatFins\(e\.F, k > 0 && e\.d < FR\.far\);/);
  dropCoatCards(F);
  assert.equal(F.coatFins, null);
  assert.ok(!fins.parent);
  // (the parted dog of human.html: each furred part its own fins, the coat's colours)
  const P = buildDog('shepherd');
  assert.ok(buildPartFins(P) > 1000);
  const mesh = P.coatFins[0];
  assert.ok(mesh.visible && mesh.parent?.isInstancedMesh);
  const before = mesh.geometry.attributes.color.array[3 * 2];
  const U = mesh.parent.material.userData.furU;
  for (const k of ['uBack', 'uBody', 'uBelly', 'uMask']) U[k].value.setRGB(0.9, 0.1, 0.1);
  recolourPartFins(P);
  assert.notEqual(mesh.geometry.attributes.color.array[3 * 2], before);
  assert.deepEqual(dogFurColour(U, 4, 0).map((x) => +x.toFixed(3)), [0.9, 0.1, 0.1]);
  const lab = read('src/ui/humanLabCreature.js');
  assert.match(lab, /CC\.buildPartFins\(F, CREATURE\.seed \?\? 1\);/);
  assert.match(read('human.html'), /creature\.update\(performance\.now\(\) \/ 1000, dt, camera\.position\);/);
});

test('the parted coats lit along the strand (both paths), the WebGPU ports\' shade and cut-out', () => {
  for (const f of ['src/render/dogs.js', 'src/render/animals.js']) {
    const t = read(f);
    assert.match(t, /furUniforms\(FUR_CLOSE\.kk\)/, f);
    assert.match(t, /\(merged \? GROOM_LIGHT\.light : FUR_FRAG_LIGHT\)/, f);
  }
  const fur = code('src/render/tslFur.js');
  assert.match(fur, /if \(!merged\) return furLit\(n, \(\) => normalize\(vPT\), vShell, P, \{ KK: FR\('uFurKK', 'vec4'\) \}\);/);
  assert.match(fur, /cutOut\(n\);/);
  assert.match(fur, /return \{ close, cut: close\.and\(on\)\.and\(off\), ao, vary:/);
  assert.doesNotMatch(fur, /fcIgn\(screenCoordinate\.xy\.add\(17\)\)/, 'no pixel dither for the rung');
  const beast = code('src/render/tslBeastShell.js');
  assert.match(beast, /FC\.vary\(fh\(q\.add\(3\.7\)\)\)/);
  assert.match(beast, /cutOut\(n\);/);
  assert.doesNotMatch(beast, /\bnormalView\b/);
});
