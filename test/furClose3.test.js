// WP-FURCLOSE3 (round 362, FEAT-454; the lead's shot of human.html's dog after WP-FURCLOSE2: the outline's fringe standing
// straight out, pale and stiff like static; the muzzle a grey cylinder with a grid on it): the fins combed with the coat's
// way along the surface, shorter, thinner, soft-tipped, shaded towards the eye (render/coatCards.js, tslLook.js
// coatCardNode); the short coat's grain at the close rung where the fur is short (render/furClose.js, tslFur.js,
// tslBeastShell.js; every shell coat); the dog's nose leather (render/dogs.js noseLeather).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import FUR from '../src/files/rules/fur.json' with { type: 'json' };
import { FUR_SHORT, FUR_CLOSE_GLSL, furCloseGlsl } from '../src/render/furClose.js';
import { buildDog, dogFigureReady, noseLeather } from '../src/render/dogs.js';
import { coatFinGeometry, coatCardMaterial, buildPartFins, finWay, FRINGE } from '../src/render/coatCards.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

test('the rules: the fringe shorter, thinner, combed; the short coat; the nose', () => {
  const R = FUR.fringe, S = FUR.short, N = FUR.nose;
  assert.equal(FRINGE, R);
  assert.ok(R.len < 1 && R.len > 0.2, 'shorter than the fur');
  assert.ok(R.lift >= 0 && R.lift < 0.5, 'lying along the surface, not along the normal');
  assert.equal(R.lean, undefined, 'lean is gone (lift)');
  assert.ok(R.width > 0 && R.width < 1 && R.tip > 0 && R.tip < 1);
  assert.ok(R.face > 0 && R.face <= 1 && R.shine >= 0 && R.shine < 1);
  assert.equal(FUR_SHORT, S);
  assert.ok(S.len[1] > S.len[0] && S.len[0] > 0 && S.len[1] < 0.02);
  assert.ok(S.grain >= FUR.close.fine, 'finer than the strands');
  assert.ok(S.cover[0] > S.cover[1] && S.cover[0] <= 1 && S.cover[1] > 0);
  assert.ok(S.soft > 0 && S.soft < 0.5);
  assert.ok(N.scale > 0 && N.scale < 1 && N.rough > 0 && N.rough < 1);
});

test('a fin lies along the surface the coat\'s way, rising by fringe.lift; down the surface where the way is the normal', () => {
  const n = new THREE.Vector3(0, 1, 0);
  const w = finWay(n, new THREE.Vector3(0, -0.35, -1), new THREE.Vector3());
  assert.ok(Math.abs(w.length() - 1) < 1e-6);
  assert.ok(w.z < -0.8, 'back along the surface');
  assert.ok(Math.abs(w.dot(n) - FRINGE.lift / Math.hypot(FRINGE.lift, 1 - FRINGE.lift)) < 1e-6, 'its rise the lift');
  // (a way along the normal: down the surface)
  const side = new THREE.Vector3(1, 0, 0);
  const d = finWay(side, side.clone(), new THREE.Vector3());
  assert.ok(d.y < -0.8 && d.dot(side) < 0.5);
  // (the fins over a box: none stands out along its normal)
  const box = new THREE.BoxGeometry(0.2, 0.2, 0.2, 2, 2, 2);
  const g = coatFinGeometry({ position: box.attributes.position, normal: box.attributes.normal, index: box.index }, { lenOf: () => 0.02, colourOf: () => [[0.1, 0.1, 0.1], [0.2, 0.2, 0.2]], wayOf: (i, v) => v.set(0, -0.35, -1) });
  const P = g.attributes.position, Nn = g.attributes.normal;
  for (let k = 0; k < g.userData.fins; k++) {
    const r = new THREE.Vector3().fromBufferAttribute(P, k * 4), t = new THREE.Vector3().fromBufferAttribute(P, k * 4 + 2), nn = new THREE.Vector3().fromBufferAttribute(Nn, k * 4);
    assert.ok(t.sub(r).normalize().dot(nn) < 0.7, 'not along the normal');
  }
});

test('the fins\' shader: thinner, soft tips, a normal towards the eye, less shine (both paths); its key bumped', () => {
  const m = coatCardMaterial();
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_end>' };
  m.onBeforeCompile(sh, {});
  const f = sh.fragmentShader;
  assert.match(f, /ccFin = vCu\.z > 1\.5 \? 1\.0 : 0\.0;/);
  assert.ok(f.includes(`shw *= mix(1.0, ${FRINGE.width}, ccFin);`));
  assert.ok(f.includes(`ccA *= 1.0 - smoothstep(${+(1 - FRINGE.tip).toFixed(5)}, 1.0, along);`));
  assert.ok(f.includes(`if (ccFin > 0.5) normal = normalize(normal + normalize(vViewPosition) * ${FRINGE.face});`));
  assert.ok(f.includes(`mix(1.0, ${FRINGE.shine}, ccFin)`));
  assert.ok(read('src/render/coatCards.js').includes("'coat-card-v4'"));
  const t = code('src/render/tslLook.js');
  const node = t.slice(t.indexOf('export function coatCardNode'), t.indexOf('export function eyeNode'));
  assert.match(node, /const isFin = vCu\.z\.greaterThan\(1\.5\);/);
  assert.match(node, /n\.normalNode = select\(isFin, normalize\(surfaceNormalView\(\)\.add\(positionViewDirection\.mul\(FRINGE\.face\)\)\), surfaceNormalView\(\)\);/);
  assert.match(node, /FRINGE\.width/);
  assert.match(node, /FRINGE\.shine/);
  assert.doesNotMatch(node, /\bnormalView\b/, 'surfaceNormalView, never normalView');
});

test('the short coat: a grain where the fur is short, by a smooth noise; only with a length; the far cut kept', () => {
  const far = 'FAR;';
  const plain = furCloseGlsl('gP', '220.0', 'vShell', 'q', 'len', far);
  assert.ok(!plain.includes('fcGrain'), 'no length: as it was');
  const s = furCloseGlsl('gP', '220.0', 'vShell', 'q', 'len', far, 'vFcL');
  assert.ok(s.includes(far));
  assert.ok(s.includes(`1.0 - smoothstep(${FUR_SHORT.len[0]}, ${FUR_SHORT.len[1]}, vFcL) > fcN(gP * (220.0) * 0.7 + 9.0)`), 'by a smooth noise, not a cell');
  assert.match(s, /float fcG = fcGrain\(gP \* fcGs\);/);
  assert.match(s, /q = floor\(gP \* fcGs\);/, 'a groom thins by the grain: no square holes');
  assert.match(s, /fcVary = fcG;/);
  assert.match(FUR_CLOSE_GLSL, /float fcGrain\(vec3 p\)/);
  // (balanced braces: the short branch closes before the far one)
  assert.equal((s.match(/\{/g) ?? []).length, (s.match(/\}/g) ?? []).length);
  // (every shell coat hands its length, both paths)
  const dogs = read('src/render/dogs.js'), animals = read('src/render/animals.js'), beasts = read('src/render/beasts.js');
  assert.match(dogs, /discard;', 'vFcL'\)\}/);
  assert.match(dogs, /vFcL = \$\{merged \? 'gFur' : 'uFur \* aFurK'\};/);
  assert.match(animals, /discard;', 'vFcL'\)\}/);
  assert.match(animals, /vFcL = \$\{merged \? 'gFur' : 'uFur \* aFurK'\};/);
  assert.match(beasts, /discard;`, 'vHair\.x'\)\}/);
  for (const [src, keys] of [[dogs, ["'dog-fur-merged-v7'", "'dog-fur-v6'"]], [animals, ["'animal-fur-merged-v8'", "'animal-fur-v6'"]], [beasts, ["'beast-hide-v10'"]]]) for (const k of keys) assert.ok(src.includes(k), k);
  const tf = code('src/render/tslFur.js');
  assert.match(tf, /vB = varying\(vec4\(nrm, uFur\)\);/);
  assert.match(tf, /vec2\(gFur, 0\), rise, aFurA\.y/);
  assert.match(tf, /const L = !merged \? vB\.w : kind === 'dog' \? vE\.x : vFurA\.x\.mul\(vGroom\.x\);/);
  assert.match(tf, /export function furCloseTsl\(gP, D, s, q, len, L = null\)/);
  assert.match(tf, /cut: close\.and\(on\)\.and\(select\(short, offS, off\)\)/);
});

test('the dog\'s nose leather: the library\'s leather in its own colour, the eyes untouched; the parted fins the coat\'s way', async () => {
  await dogFigureReady();
  const F = buildDog('shepherd');
  assert.ok(F.nose?.isMesh, 'its nose found');
  assert.equal(F.nose.material.userData.matSrc?.kind, 'leather');
  assert.equal(F.nose.material.userData.matSrc.opts.scale, FUR.nose.scale);
  for (const e of F.eyes) assert.notEqual(e.material, F.nose.material, 'the eyes keep theirs');
  assert.ok(!F.eyes.includes(F.nose));
  assert.equal(noseLeather({ eyes: [], root: new THREE.Group() }), null);
  // (the parted dog's fins: none along its normal)
  assert.ok(buildPartFins(F) > 1000);
  let along = 0, all = 0;
  for (const mesh of F.coatFins) {
    const P = mesh.geometry.attributes.position, N = mesh.geometry.attributes.normal;
    for (let k = 0; k < mesh.geometry.userData.fins; k++) {
      const r = new THREE.Vector3().fromBufferAttribute(P, k * 4), t = new THREE.Vector3().fromBufferAttribute(P, k * 4 + 2), n = new THREE.Vector3().fromBufferAttribute(N, k * 4);
      if (t.sub(r).normalize().dot(n) > 0.8) along++;
      all++;
    }
  }
  assert.ok(along / all < 0.05, `${along} of ${all} fins along the normal`);
});
