import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { InlandWaterRenderer } from '../src/render/waterSurface.js';
import { spawnPlume, domeStreaks } from '../src/render/shakeFx.js';
import { CityProps } from '../src/render/cityProps.js';
import { rockWarp } from '../src/render/climbRock.js';

// Phase DJ, the scene looks after the round-5 browser check (render/worldSurface.js paneByFace and the
// water left out of the surface are tested in test/worldSurface.test.js; the snow's lip in test/edgeSnow.test.js)

test("a pond's sheet: its edge against the bank seen through (aIWE 1 on the bank's corners, 0 inside)", () => {
  const w = new World({ size: [4, 1, 4], h: 0.1 });
  for (let x = 0; x < 40; x++)
    for (let z = 0; z < 40; z++)
      for (let y = 0; y < 6; y++) {
        const pond = Math.hypot(x - 20, z - 20) < 8;
        if (y < 3 || (!pond && y < 6)) w.setVoxel(w.idx(x, y, z), y === 5 || (pond && y === 2) ? MAT.grass : MAT.soil);
        else if (pond && y <= 4) w.setVoxel(w.idx(x, y, z), MAT.water);
      }
  w.rebuildLists();
  const r = new InlandWaterRenderer(new THREE.Group());
  r.setWorld(w);
  r.update(1, {});
  const g = r.mesh.geometry, E = g.attributes.aIWE.array, P = g.attributes.position.array;
  let edge = 0, inner = 0, innerEdge = 0;
  for (let v = 0; v < E.length; v++) {
    const d = Math.hypot(P[v * 3] - 2, P[v * 3 + 2] - 2);
    if (E[v] === 1) edge++;
    // (aIWE: 1 on the outline, past it more, inside it less than 0: PLAN3 DU)
    if (d < 0.5) (inner++, E[v] > 0 && innerEdge++);
  }
  assert.ok(edge > 20, `${edge} corners on the bank`);
  assert.ok(inner > 20 && innerEdge === 0, 'none in the middle');
  // (v9 since FEAT-335 (WP-HORIZON: the one small-water shader), v10 since WP-POND2 (a pond's murk, aIWM); the key carries its chunks' hashes after a |)
  assert.match(r.material.customProgramCacheKey(), /^inland-water-v10\|/);
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  r.material.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /vIWE = aIWE/);
  assert.match(sh.fragmentShader, /texture2D\(uWBehind, gl_FragCoord\.xy \/ uWBehindRes\)\.rgb, smoothstep\(0\.45, 1\.0, vIWE\)/);
});

test("an underwater charge's plume: its mist under the bloom's threshold, fewer and smaller puffs; the dome streaked, not a white cap", () => {
  const src = fs.readFileSync(new URL('../src/render/cetaceans.js', import.meta.url), 'utf8');
  assert.match(src, /min\(uAmb \+ uSunCol \* 0\.75, vec3\(0\.8\)\)/, 'the mist lit no brighter than 0.8 (the bloom starts at 1)');
  const adds = [];
  const pool = { add: (...a) => adds.push(a) };
  spawnPlume(pool, { p: [0, 0, 0], H: 30, R: 4 }, () => 0.999);
  const mist = adds.filter((a) => a[8] === 1);
  assert.ok(mist.length <= 160, `${mist.length} puffs (320 piled into one white cloud)`);
  assert.ok(Math.max(...mist.map((a) => a[7])) < 6, `the biggest ${Math.max(...mist.map((a) => a[7])).toFixed(1)} m (up to 10 m)`);
  const t = domeStreaks(64, 16, () => 0.5);
  const lum = (j) => t.image.data[(10 + 64 * j) * 4];
  assert.ok(lum(15) > lum(0) * 1.3, 'whiter at the top than at its foot');
  assert.ok(lum(15) < 255, 'not a flat white');
});

test("the city's entrance canopy: its fascia and rods a matt light paint (as brushed steel it mirrored the dusk: a dark bar)", () => {
  const P = new CityProps(new THREE.Group());
  const m = P.parts.canopyMetal.mat;
  const metal = m.userData.pbrUniforms.uPbrMetal.value;
  assert.ok(metal >= 0 && metal <= 0.1, `metalness ${metal}`);
  assert.ok(m.color.getHSL({}).l > 0.6, 'light');
});

test("the crag's holds warped a few centimetres (lumps and flakes of the rock's own, not resin pills); where the hands go moves no more", () => {
  let mx = 0, var0 = 0;
  for (let k = 0; k < 400; k++) {
    const p = [Math.sin(k) * 2, (k % 37) * 0.17, Math.cos(k * 1.3) * 0.3];
    const d = rockWarp(...p);
    mx = Math.max(mx, ...d.map(Math.abs));
    var0 += d[0] * d[0];
  }
  assert.ok(mx <= 0.025 + 1e-9, `at most ${mx.toFixed(3)} m`);
  assert.ok(Math.sqrt(var0 / 400) > 0.003, 'but it warps');
});
