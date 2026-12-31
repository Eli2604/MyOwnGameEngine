import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAT } from '../src/sim/materials.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/files/sceneKeys.js';
import { farLand, farLandCost, edgeLoop, smoothLoop, FAR_LAND } from '../src/render/farLand.js';
import { heightBlendWeights, heightBlendTop, pomSteps, pomTaps, POM, wallPomDepth } from '../src/render/groundBlend.js';
import { PBR_UNIFORMS, PBR_GLSL, PBR_LAYERS, setPBRQuality } from '../src/render/pbr.js';
import { InlandWaterRenderer } from '../src/render/waterSurface.js';
import { RainPuddleRenderer } from '../src/render/rainPuddles.js';
import { SMALL_WATER_SHADER, smallWaterCost } from '../src/render/smallWater.js';
import { patchesOf } from '../src/render/shaderPatch.js';
import { QUALITY_LEVELS } from '../src/render/quality.js';
import HORIZON from '../src/files/rules/horizon.json' with { type: 'json' };

// FEAT-335 (the AAA roadmap's A11): the land to the horizon, the ground's layers by their heights, parallax on paths
// and paving, one small-water shader. Numbers: src/files/rules/horizon.json.

/** A world of nx × nz columns at h m, the ground's top at top(cx, cz) voxels of soil, a tree's trunk on some. */
function world(nx, nz, ny, h, top, trunk = () => 0) {
  const mat = new Uint8Array(nx * ny * nz);
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      const t = Math.min(ny - 1, top(cx, cz));
      for (let y = 0; y < t; y++) mat[cx + nx * (y + ny * cz)] = MAT.soil;
      for (let y = t; y < Math.min(ny, t + trunk(cx, cz)); y++) mat[cx + nx * (y + ny * cz)] = MAT.wood;
    }
  return { nx, ny, nz, h, mat, size: [nx * h, ny * h, nz * h] };
}
// a slope along x with a bump, and a tree standing on the edge at x = 10 (its trunk is not the ground)
const W = world(80, 60, 40, 0.25, (cx, cz) => 4 + Math.round(cx / 8 + 3 * Math.sin(cz / 9)), (cx, cz) => (cx === 10 && cz === 0 ? 20 : 0));

test('the far ring carries the edge on without a step and stays under the world\'s top', () => {
  const E = edgeLoop(W);
  assert.equal(E.n, 2 * (80 + 60));
  // (the tree's trunk on the edge is not the ground's height)
  assert.equal(E.raw[10], (4 + Math.round(10 / 8)) * 0.25);
  for (const tier of QUALITY_LEVELS) {
    const F = farLand(W, tier);
    const R = F.rows.length;
    assert.equal(F.rows[0], 0, 'the first row on the edge');
    for (let i = 0; i < F.loop; i++) {
      const p = (r) => F.pos.slice((i * R + r) * 3, (i * R + r) * 3 + 3);
      const [x, y0, z] = p(0);
      // on the edge: at the ground's top there (interpolated between columns), a hair under it
      const e = E.at(x, z);
      assert.ok(Math.abs(y0 - (e - FAR_LAND.under)) < 1e-6, `${tier}: on the edge at ${x.toFixed(1)}, ${z.toFixed(1)}: ${y0} vs ${e}`);
      // the next rows: no step out from it (as steep at most as the land it carries on)
      const [, y1] = p(1);
      const [, y2] = p(2);
      const d1 = F.rows[1], d2 = F.rows[2];
      assert.ok(Math.abs(y1 - y0) <= 0.05 + 0.25 * d1, `${tier}: row 1 ${y1} after ${y0} (${d1} m out)`);
      assert.ok(Math.abs(y2 - y1) <= 0.05 + 0.25 * (d2 - d1), `${tier}: row 2 ${y2} after ${y1}`);
    }
    const top = W.size[1] - FAR_LAND.topMargin;
    for (let k = 1; k < F.pos.length; k += 3) assert.ok(F.pos[k] <= top + 1e-9, `${tier}: ${F.pos[k]} over the top ${top}`);
    assert.ok(F.reach >= FAR_LAND.minReach, 'out to the horizon');
  }
  // a hilly world whose edge is near its top: the relief eased under it, never over
  const hill = world(60, 60, 24, 0.25, (cx, cz) => 14 + Math.round(5 * Math.sin(cx / 5) * Math.cos(cz / 7)));
  const F = farLand(hill, 'ultra');
  for (let k = 1; k < F.pos.length; k += 3) assert.ok(F.pos[k] <= hill.size[1] - FAR_LAND.topMargin + 1e-9);
  // the trees on it stand on its heights (render/view.js plantEdgeTrees): the same as the mesh at its points
  const i = 7, r = 5, R = F.rows.length;
  const [x, y, z] = F.pos.slice((i * R + r) * 3, (i * R + r) * 3 + 3);
  assert.ok(Math.abs(F.heightAt(x, z) - y) < 1e-6);
  // no ground along the edge (water, nothing): no ring
  assert.equal(farLand(world(20, 20, 8, 0.25, () => 0), 'medium'), null);
});

test('the far ring never covers the playable area', () => {
  const [sx, , sz] = W.size;
  const inside = (x, z) => x > 1e-6 && x < sx - 1e-6 && z > 1e-6 && z < sz - 1e-6;
  for (const tier of QUALITY_LEVELS) {
    const F = farLand(W, tier);
    for (let k = 0; k < F.pos.length; k += 3) assert.ok(!inside(F.pos[k], F.pos[k + 2]), `${tier}: a point inside the box`);
    let up = 0;
    for (let t = 0; t < F.idx.length; t += 3) {
      const P = [0, 1, 2].map((j) => F.pos.slice(F.idx[t + j] * 3, F.idx[t + j] * 3 + 3));
      const c = [0, 2].map((a) => (P[0][a] + P[1][a] + P[2][a]) / 3);
      assert.ok(!inside(c[0], c[1]), `${tier}: a triangle over the box`);
      // (wound to face up, where it has an area)
      const ny = (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]);
      assert.ok(ny >= -1e-6, `${tier}: a triangle facing down`);
      if (ny > 1e-6) up++;
    }
    assert.ok(up > F.tris * 0.9);
  }
  // (a loop's running mean wraps round its end)
  assert.deepEqual(smoothLoop([0, 0, 0, 3], 1), [1, 0, 1, 1]);
});

test('the height blend picks the right layer for given heights', () => {
  // sand in the cracks of stones: where the cobbles' height is low, the sand shows; on the stones, the stones
  assert.equal(heightBlendTop([0.5, 0.5], [0.15, 0.5], ['cobbles', 'sand']), 1, 'sand in a crack');
  assert.equal(heightBlendTop([0.5, 0.5], [0.8, 0.5], ['cobbles', 'sand']), 0, 'the stone over the sand');
  // grass over earth at the same height
  assert.equal(heightBlendTop([0.5, 0.5], [0.5, 0.5], ['soil', 'grass']), 1, 'grass over earth');
  // a corner's own layer at its corner, whatever the heights (weight 0: none of the other)
  assert.deepEqual(heightBlendWeights([1, 0], [0.1, 1], ['sand', 'rock']), [1, 0]);
  // a narrow band, not a linear fade: a little higher is almost all of it
  const [a] = heightBlendWeights([0.5, 0.5], [0.6, 0.45], ['soil', 'soil']);
  assert.ok(a > 0.8, `the higher at ${a}`);
  // the shader's: the same function (pbrHB) with the rules' numbers, the layers' biases in its table
  assert.match(PBR_GLSL, /float pbrHB\(float w, float h, float L\)/);
  assert.ok(PBR_GLSL.includes(`exp2(${HORIZON.heightBlend.sharp.toFixed(2)} * (h + uPbrHB[`));
  PBR_LAYERS.forEach((l, k) => assert.equal(PBR_UNIFORMS.uPbrHB.value[k], HORIZON.heightBlend.bias[l.name] ?? 0));
});

test('parallax occlusion: its steps per tier on paths and paving; brick and ashlar walls by distance (FEAT-464)', () => {
  const steps = QUALITY_LEVELS.map(pomSteps);
  assert.ok(pomSteps('ultra') >= pomSteps('high') && pomSteps('high') > 0, 'on high and ultra');
  for (const t of ['medium', 'low', 'lowest']) assert.equal(pomSteps(t), 0, `none on ${t}`);
  for (const t of QUALITY_LEVELS) {
    setPBRQuality({ name: t });
    assert.equal(PBR_UNIFORMS.uPbrPomN.value, HORIZON.pom.steps[t]);
  }
  setPBRQuality({});
  assert.equal(PBR_UNIFORMS.uPbrPomN.value, 0, 'none without a tier (node, a page before its first)');
  // (paths and paving: marched on what faces up, by tier, as before)
  PBR_LAYERS.forEach((l, k) => assert.equal(PBR_UNIFORMS.uPbrPomL.value[k] > 0, POM.layers.includes(l.name), l.name));
  // (the walls' layers: negative, marched only on what stands up, by the eye's distance: lodBake.json walls)
  PBR_LAYERS.forEach((l, k) => assert.equal(PBR_UNIFORMS.uPbrPomL.value[k] < 0, !POM.layers.includes(l.name) && wallPomDepth(l.name, l.relief, l.tile) > 0, l.name));
  for (const name of ['brick', 'stoneAshlar']) if (PBR_LAYERS.some((l) => l.name === name)) assert.ok(PBR_UNIFORMS.uPbrPomL.value[PBR_LAYERS.findIndex((l) => l.name === name)] < 0, `${name} a wall layer`);
  assert.match(PBR_GLSL, /uPbrPomL\[li\] > 0\.0 && uPbrPomN > 0\.5 && n\.y > 0\.5/, 'what faces up marched only for paths and paving');
  assert.match(PBR_GLSL, /uPbrPomW/);
  assert.match(PBR_GLSL, /vec2 pbrPom\(vec2 uv/);
  assert.ok(steps.length === 5);
});

/** A material's fragment shader after its patches (three's standard one patched as the renderer would). */
function patched(m) {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, defines: {} };
  m.onBeforeCompile(sh, null);
  return sh.fragmentShader;
}

test('every small water in the example scenes is the one small-water shader, with its flow\'s direction', () => {
  // the ground's sheet (puddles, the water works' pond, floods) and the voxel water (ponds, streams, races) alike
  const sheet = new RainPuddleRenderer(new THREE.Group());
  assert.ok(patchesOf(sheet.mesh.material).includes(SMALL_WATER_SHADER));
  const fs = patched(sheet.mesh.material);
  assert.ok(fs.includes('vec4 swFlow(') && fs.includes('swFlow(vPW.xz'), 'the sheet calls swFlow');
  let rivers = 0, ponds = 0;
  for (const id of ['waterWorks', 'riverBank', 'terrainWater']) {
    const w = createSimulation({ ...JSON.parse(JSON.stringify(diskScene(id))), noFire: true }).world;
    const R = new InlandWaterRenderer(new THREE.Group());
    R.setWorld(w);
    R.update(1, {});
    assert.ok(R.mesh, `${id}: its water drawn`);
    assert.ok(patchesOf(R.mesh.material).includes(SMALL_WATER_SHADER), `${id}: the small-water shader`);
    assert.ok(patched(R.mesh.material).includes('swFlow(vIW.xz, vIWF'), `${id}: its water calls swFlow with its flow`);
    const P = R.mesh.geometry.getAttribute('position').array, F = R.mesh.geometry.getAttribute('aIWF').array;
    const flowNear = (x, z, r) => {
      let best = null, bd = r * r;
      for (let k = 0; k < P.length / 3; k++) {
        const d = (P[3 * k] - x) ** 2 + (P[3 * k + 2] - z) ** 2;
        if (d < bd) (bd = d), (best = [F[2 * k], F[2 * k + 1]]);
      }
      return best;
    };
    // a running water path: the flow drawn along its stations' direction (where its water is drawn)
    for (const r of w.rivers ?? []) {
      if (r.path?.source === 'none' || r.flow === 0) continue;
      let seen = 0;
      for (const s of r.stations.filter((s) => s.kind === 'water')) {
        const f = flowNear(s.p[0], s.p[2], 0.2);
        if (!f) continue;
        const v = Math.hypot(f[0], f[1]);
        if (v < 0.02) continue; // (dammed at a gate)
        assert.ok((f[0] * s.t[0] + f[1] * s.t[2]) / v > 0.9, `${id} ${r.id}: the flow along its path`);
        seen++;
      }
      assert.ok(seen > 0, `${id} ${r.id}: its running water drawn with its flow`);
      rivers++;
    }
    // still water (a pond, a basin) away from every path: no flow
    if (!(w.rivers ?? []).length) {
      for (let k = 0; k < F.length; k++) assert.equal(F[k], 0, `${id}: still water`);
      ponds++;
    }
  }
  assert.ok(rivers >= 3 && ponds >= 2, `${rivers} paths, ${ponds} still waters`);
});

test('the costs per tier stay under the budgets', () => {
  for (const t of QUALITY_LEVELS) {
    const B = HORIZON.budgets[t];
    assert.ok(farLandCost(t).tris <= B.farTris, `${t}: the far ring's ${farLandCost(t).tris} triangles`);
    assert.ok(pomTaps(t) <= B.pomTaps, `${t}: parallax ${pomTaps(t)} taps`);
    assert.ok(smallWaterCost() <= B.waterNoise, `${t}: the small water's noise`);
    assert.equal(farLand(W, t).tris, farLandCost(t).tris, 'its cost as built');
  }
  // more on the higher tiers, never less
  for (let k = 1; k < QUALITY_LEVELS.length; k++) assert.ok(farLandCost(QUALITY_LEVELS[k - 1]).tris >= farLandCost(QUALITY_LEVELS[k]).tris);
});
