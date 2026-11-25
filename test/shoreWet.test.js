import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldSurface, shoreLayers, SHORE } from '../src/render/worldSurface.js';
import { PBR } from '../src/render/pbr.js';
import { swashReach } from '../src/render/waterOptics.js';

/** The world surface's fragment shader as three.js would compile it (its onBeforeCompile run on the standard material's). */
function surfaceShader() {
  const s = new WorldSurface(new THREE.Scene());
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, defines: {} };
  s.material.onBeforeCompile(sh);
  return sh.fragmentShader;
}

test('the wet strand: one sand layer up the beach, drawn wet in the shader to a ragged, soft line about the swash\'s reach', () => {
  // (the layers: the wet sand's only under the water; no vertex layer edge along a contour of the slope)
  const ys = [-1, SHORE.under - 0.01, 0, SHORE.wet - 0.05, SHORE.wet + 0.05, SHORE.dry - 0.05];
  const lay = new Uint8Array(ys.length).fill(PBR.sand);
  const pos = new Float32Array(ys.length * 3);
  ys.forEach((y, k) => (pos[k * 3 + 1] = 5 + y));
  shoreLayers(lay, pos, ys.length, 5);
  assert.deepEqual(Array.from(lay), [PBR.wetSand, PBR.wetSand, PBR.sand, PBR.sand, PBR.sand, PBR.sand]);
  // (the line: about a fresh breeze's swash, ragged by several cm either way, fading over a hand's height: on a 1:18 beach ~2 m)
  assert.ok(Math.abs(SHORE.wet - swashReach(1.7)) < 0.08);
  assert.ok(SHORE.ragged >= 0.04 && SHORE.soft >= 0.06, 'ragged and soft');
  // (its colour: wet sand's over dry's)
  const ratio = PBR.wetSand != null ? [0.52 / 0.78, 0.45 / 0.7, 0.34 / 0.53] : null;
  SHORE.tint.forEach((v, k) => assert.ok(Math.abs(v - ratio[k]) < 0.03, `tint ${k}`));
  const fs = surfaceShader();
  assert.match(fs, /float swTop = /, 'the wet line in the shader');
  assert.match(fs, /float swDamp = smoothstep\(swTop \+ /, 'faded into the dry');
  assert.ok((fs.match(/swTop = [^;]*wNoise/g) ?? []).length === 1 && /swTop = [^;]*wNoise[^;]*wNoise/.test(fs), 'ragged at two scales');
});

test('the swash: its front a ragged edge (its reach by place at three scales), its phase wandering at two', () => {
  const fs = surfaceShader();
  const front = fs.match(/float swF = [^;]*;/)?.[0] ?? '';
  assert.equal((front.match(/wNoise/g) ?? []).length, 3, front);
  const phase = fs.match(/float swP = [^;]*;/)?.[0] ?? '';
  assert.equal((phase.match(/wNoise/g) ?? []).length, 2, phase);
});
