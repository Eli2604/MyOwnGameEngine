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

test("the swash on the sand: the same wave as the sea's (render/oceanShore.js), the film it leaves drying", () => {
  const fs = surfaceShader();
  assert.ok(fs.includes('float swLeft('), "the swash's rules in the ground's shader");
  assert.ok(fs.includes('float swLt = swLeft(uwP.xz, swH, uWTime)'), 'the time since the water left the sand');
  assert.ok(fs.includes('exp(-swLt /'), 'the film drying');
  assert.ok(!fs.includes('float swP = '), 'no phase of its own any more');
});

test("the beach's sand: its bands' colours fade into each other up the beach, the line wandering along it (no hard straight edge)", async () => {
  const { beachGround, beachColor, BEACH } = await import('../tools/authoring/lands/beach.js');
  const o = { strand: 5, dry: 8, dunes: 30, duneHeight: 2.4, rows: 3, seed: 3 };
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const lines = [];
  for (let along = -20; along <= 20; along += 2) {
    let worst = 0, prev = null, line = null;
    for (let s = 0; s < 18; s += 0.25) {
      const g = beachGround(s, along, o);
      const c = lum(beachColor(g.band, 0, { s, along, strand: o.strand, dry: o.dry, seed: o.seed }));
      if (prev != null) worst = Math.max(worst, Math.abs(c - prev));
      if (line == null && c > lum(beachColor('strand')) + 0.5 * (lum(beachColor('dry')) - lum(beachColor('strand')))) line = s;
      prev = c;
    }
    // (a voxel to the next: a small step, where the bands met it was the whole difference, ~0.2)
    assert.ok(worst < 0.03, `along ${along}: ${worst.toFixed(3)} from one voxel to the next`);
    lines.push(line);
  }
  assert.ok(Math.max(...lines) - Math.min(...lines) > 1, `the line wanders along the shore (${Math.min(...lines)}–${Math.max(...lines)} m)`);
  void BEACH;
});
