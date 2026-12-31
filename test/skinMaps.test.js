import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { skinTier, skinDetailMap, A6_SPLICES, A6_FRAG_FN, A6_FRAG_DECL, A6_VERT, SKIN_RULES } from '../src/operator/skinA6.js';
import { makeOperatorMaterial } from '../src/operator/shader.js';
import { bakeSkinDetail, DETAIL_MODEL } from '../scripts/bakeSkinDetail.mjs';

// WP-SKINMAPS (FEAT-494): the skin's micro-detail map under the procedural pores: a tiling height, cavity and roughness map
// baked by scripts/bakeSkinDetail.mjs (no plain-CC0 human skin set found: ShareTextures' licence restricts redistribution),
// projected three ways on the skin at rest, by region (skin.json detail), on at skinShade 3 with the map loaded (uA6.w).

const D = SKIN_RULES.detail;
const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '').replace(/^(-?)0\./, '$1.');
  return s === '.' || s === '-.' ? '0.' : s;
};

test('the map: its file in the repo (RGB PNG, 1024²), credited, its own licence (CC0, the project\'s bake)', () => {
  const p = new URL('../assets/textures/' + D.url, import.meta.url);
  assert.ok(existsSync(p), D.url);
  const b = readFileSync(p);
  assert.equal(b.toString('latin1', 1, 4), 'PNG');
  assert.equal(b.readUInt32BE(16), 1024);
  assert.equal(b.readUInt32BE(20), 1024);
  assert.equal(b[25], 2, 'RGB, no alpha (a browser may premultiply an alpha: data kept out of it)');
  assert.ok(b.length < 2_000_000, `${b.length} bytes: the repo kept small`);
  const credits = readFileSync(new URL('../assets/CREDITS.md', import.meta.url), 'utf8');
  assert.match(credits, /assets\/textures\/skinDetail/);
  assert.match(credits, /bakeSkinDetail\.mjs/);
  assert.match(readFileSync(new URL('../assets/textures/README.md', import.meta.url), 'utf8'), /skinDetail/);
});

test('the bake: the same every run, its height round 0.5, cavities where it is low', () => {
  const M = { ...DETAIL_MODEL, size: 64 };
  const a = bakeSkinDetail(M), b = bakeSkinDetail(M);
  assert.deepEqual(a.data, b.data);
  let m = 0, low = 0, lowCav = 0, highCav = 0, high = 0;
  for (let i = 0; i < 64 * 64; i++) {
    const h = a.data[i * 3], c = a.data[i * 3 + 1];
    m += h;
    if (h < 100) (low++, (lowCav += c));
    else if (h > 135) (high++, (highCav += c));
  }
  m /= 64 * 64;
  assert.ok(Math.abs(m - 128) < 8, `mean height ${m}`);
  assert.ok(low > 0 && high > 0 && lowCav / low > highCav / high + 20, 'deeper in the pits and furrows');
});

test('the tier: uA6.w 0 without the map or below skinShade 3; 1 on medium, 2 with the SSS pass\'s tier', () => {
  const L = (skinShade, sss) => ({ skinShade, eyeShade: 2, sss });
  assert.equal(skinTier(L(3, 17), true).w, 0, 'not loaded: off');
  assert.equal(skinTier(L(3, 17), true, undefined, true).w, 2);
  assert.equal(skinTier(L(3, 0), false, undefined, true).w, 1);
  assert.equal(skinTier(L(2, 0), false, undefined, true).w, 0, 'low: the procedural look');
  // in node the map never loads: a grey texel, tiling, linear
  const M = skinDetailMap();
  assert.equal(M.ready, false);
  assert.ok(M.texture.isTexture);
  assert.equal(M.texture.wrapS, THREE.RepeatWrapping);
  assert.equal(M.texture.colorSpace, THREE.NoColorSpace);
  assert.equal(skinDetailMap(), M, 'made once (the displacement may reuse it)');
});

test('the shader: the map read three ways by the rest normal, its numbers from skin.json; off (uA6.w 0) the old program\'s paths', () => {
  assert.match(A6_VERT, /vNr=normal;/);
  assert.match(A6_FRAG_DECL, /uniform sampler2D uSkD;/);
  assert.match(A6_FRAG_FN, /textureGrad\(uSkD,q\.yz,x\.yz,y\.yz\)/, 'by the derivatives taken before the branches');
  assert.ok(A6_FRAG_FN.includes(`aF(s*${f(D.fade)})`), 'faded by the pixel');
  // (WP-AGEING, FEAT-500, 2026-12-31: a6Tri's scale a vec3 (S = vec3(s)), for the crêpe octave's stretched read; a6Map's 4th argument its share)
  assert.ok(A6_FRAG_FN.includes(`a6Tri(w,S*${f(D.octave[0])},${f(D.octave[1])})`), 'the second octave');
  assert.ok(A6_FRAG_FN.includes(`a6Tri(w,S*vec3(${f(D.crepe.stretch[0])},${f(D.crepe.stretch[1])},${f(D.crepe.stretch[0])}),${f(D.crepe.o)})`), 'the crêpe octave');
  assert.ok(A6_FRAG_FN.includes(`e*=smoothstep(${f(D.crepe.age[0])},${f(D.crepe.age[1])},uSkL.z);if(e>0.)`), 'by his skin\'s age, not read when 0');
  const R = D.regions;
  assert.ok(A6_FRAG_FN.includes(`vec4(${f(R.forehead.s)},${f(R.cheeks.s)},${f(R.nose.s)},${f(R.chin.s)})`), 'the face\'s scales by region');
  assert.ok(A6_FRAG_FN.includes(`b*${f(R.base.k)})*(1.-lip)`), 'off the lips');
  const m = makeOperatorMaterial(), L = THREE.ShaderLib.physical;
  const sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  m.onBeforeCompile(sh, {});
  const fs = sh.fragmentShader;
  assert.ok(sh.uniforms.uSkD?.value?.isTexture, 'the map bound');
  assert.ok(fs.includes(`a6Map(${f(R.body.s)},${f(R.body.k)},${f(R.body.c)},${f(R.body.q)})`), 'the body\'s');
  // every call of the map behind uA6.w > .5; the procedural pores behind uA6.w < .5 (or the else of it): w 0 gives the old result
  assert.equal(fs.split('a6Face(h,ax,lip)').length, 2, 'called once');
  assert.ok(fs.includes('{if(uA6.w>.5)a6Face(h,ax,lip);else a6Pores(h,ax,lip);}'));
  assert.ok(fs.includes('uA6.w>.5&&(uSkM.z<.5||uSkM.z>2.5))a6Map('));
  assert.ok(fs.includes('float po=pa>0.&&uA6.w<.5?smoothstep(.62,.84,') && fs.includes('if(pz*pa>0.&&uA6.w<.5){float po='), 'skinSurf\'s pores not doubled');
  const mine = A6_SPLICES.fn.concat(A6_SPLICES.frag).filter((s) => s[1].includes('uA6.w'));
  assert.equal(mine.length, 4, 'the face, the body and the two pores\' gates');
  for (const s of mine) assert.ok(fs.includes(s[1]), 'spliced: ' + s[0].slice(0, 40));
});
