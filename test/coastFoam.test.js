// WP-COAST (AAA-13 (4), (5)): the coast's foam line from a distance field (no square steps along a diagonal coast, no
// square round a column flush with the still level, continuous across the columns) and the swash far off (the vertices
// just past its front lifted over the sand where the sea's mesh is coarse, so the pixels cut its edge).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { shallowDepth, groundElevation, Ocean } from '../src/render/ocean.js';
import { SWASH_GLSL, SHORE_UNIFORMS } from '../src/render/oceanShore.js';
import { swashThick } from '../src/sim/seaState.js';
import {
  COAST, COAST_FOAM, SWASH_FAR, COAST_GLSL, coastDistance, bilinearAt, coastFoamAt, foamDepth, washK,
  seaGrid, oceanStep, swashLod, swashVertexY,
} from '../src/render/coastFoam.js';

/** A coast of voxel columns h m wide, their tops top(x, z) rounded to the voxels', the sea at level: the depth map's fields as render/ocean.js makes them. */
function coast(nx, nz, h, level, top) {
  const colTop = new Int32Array(nx * nz), raw = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const t = Math.max(h, Math.round(top((i + 0.5) * h, (j + 0.5) * h) / h) * h);
      colTop[i + nx * j] = t / h - 1;
      raw[i + nx * j] = Math.max(0, level - t);
    }
  const fine = Float32Array.from(shallowDepth(raw, nx, nz, Math.round(2.5 / h)).subarray(0, nx * nz));
  const elev = Float32Array.from(groundElevation({ nx, nz, ny: 64, h, colTop, mat: null }, raw, fine, level).subarray(0, nx * nz));
  return { raw, fine, elev, sd: coastDistance(elev, nx, nz, h) };
}
// the foam line as it was: 1 - smoothstep(0, 0.05 + 0.05 Hs, depth) over the depth map's per column depth (its fine channel)
const oldEdge = (dep, Hs) => {
  const t = Math.max(0, Math.min(1, dep / (0.05 + 0.05 * Hs)));
  return 1 - t * t * (3 - 2 * t);
};

test('the foam line along a diagonal coast: straight, not in the voxels\' square steps', () => {
  const Hs = 2.2;
  for (const h of [0.5, 0.25])
    for (const deg of [15, 30])
      for (const slope of [1, 0.25, 0.1]) {
        const nx = Math.round(40 / h), level = 8, a = (deg * Math.PI) / 180, n = [Math.cos(a), Math.sin(a)], c = [20, 20];
        const C = coast(nx, nx, h, level, (x, z) => level + slope * ((x - c[0]) * n[0] + (z - c[1]) * n[1]));
        // where a field crosses v along the coast's normal, every 5 cm along it: its wander about its mean (m)
        const wander = (F, v, sign) => {
          const at = [];
          for (let t = -8; t <= 8; t += 0.05) {
            const f = (u) => sign * (bilinearAt(F, nx, nx, h, c[0] - n[1] * t + n[0] * u, c[1] + n[0] * t + n[1] * u) - v);
            let lo = -3, hi = 3;
            assert.ok(f(lo) * f(hi) <= 0, 'crosses');
            for (let k = 0; k < 40; k++) {
              const m = (lo + hi) / 2;
              if (f(lo) * f(m) <= 0) hi = m;
              else lo = m;
            }
            at.push((lo + hi) / 2);
          }
          const mean = at.reduce((p, q) => p + q, 0) / at.length;
          return Math.max(...at.map((q) => Math.abs(q - mean)));
        };
        const before = wander(C.fine, (0.05 + 0.05 * Hs) / 2, 1); // (the old line's half-strength edge)
        const zero = wander(C.sd, 0, 1), line = wander(C.sd, 0.5, 1);
        const what = `h ${h}, ${deg}°, slope ${slope}`;
        assert.ok(zero < 0.13 * h && line < 0.13 * h, `${what}: the waterline and the line's edge within ${(0.13 * h).toFixed(3)} m of straight (${zero.toFixed(3)}, ${line.toFixed(3)})`);
        if (slope >= 0.25) assert.ok(before > 0.2 * h, `${what}: as it was, in the columns' steps (${before.toFixed(3)} m)`);
      }
});

test('the coast field: continuous across the columns, a distance (its slope about 1), the foam line a band of it', () => {
  const h = 0.5, nx = 80, level = 8;
  const C = coast(nx, nx, h, level, (x, z) => level + 0.3 * (x - 20) + 0.6 * Math.sin(z / 3));
  // across every column's edge: the same value either side (no step); its slope at most a little over a distance's
  let jump = 0, steep = 0;
  for (let j = 20; j < 60; j++)
    for (let i = 20; i < 60; i++) {
      const x = i * h, z = (j + 0.37) * h, e = 1e-4;
      jump = Math.max(jump, Math.abs(bilinearAt(C.sd, nx, nx, h, x + e, z) - bilinearAt(C.sd, nx, nx, h, x - e, z)));
      const v = bilinearAt(C.sd, nx, nx, h, x + 0.1, z);
      if (Math.abs(v) < COAST.reach - 0.6) {
        const gx = (bilinearAt(C.sd, nx, nx, h, x + 0.15, z) - bilinearAt(C.sd, nx, nx, h, x + 0.05, z)) / 0.1;
        const gz = (bilinearAt(C.sd, nx, nx, h, x + 0.1, z + 0.05) - bilinearAt(C.sd, nx, nx, h, x + 0.1, z - 0.05)) / 0.1;
        steep = Math.max(steep, Math.hypot(gx, gz));
      }
    }
  assert.ok(jump < 1e-3, `no step across a column's edge (${jump})`);
  assert.ok(steep < 1.4, `a distance: its slope ${steep.toFixed(2)}`);
  // out to sea > 0, on the land < 0; the texture's byte back within a step
  assert.ok(bilinearAt(C.sd, nx, nx, h, 5, 20) > COAST.range - 0.01 && bilinearAt(C.sd, nx, nx, h, 35, 20) < -COAST.range + 0.01);
  // the line: white at the waterline and over the land, gone a width out (wider in a bigger sea), its edge moved by the noise
  const W = (Hs) => COAST_FOAM.width + COAST_FOAM.perHs * Hs;
  assert.ok(coastFoamAt(0, 1) > 0.5 && coastFoamAt(-0.5, 1) > 0.5);
  assert.equal(coastFoamAt(W(1) * 1.3, 1), 0);
  assert.ok(coastFoamAt(0.6, 2.5) > coastFoamAt(0.6, 0.3));
  assert.ok(coastFoamAt(0.2, 1, 1, 0.1) > coastFoamAt(0.2, 1, 1, 0.9), 'its edge ragged');
  assert.ok(coastFoamAt(0.3, 1, 1) > coastFoamAt(0.3, 1, 0), 'out with the swash, in as it draws back');
});

test('a column flush with the still level in the shallows: no square of foam round it, the water\'s depth smooth', () => {
  const h = 0.5, nx = 60, level = 8;
  // a flat bed half a metre down, one stone's top at the still level
  const C = coast(nx, nx, h, level, (x, z) => (Math.abs(x - 15.25) < 0.25 && Math.abs(z - 15.25) < 0.25 ? level : level - 0.5));
  const k = 30 + nx * 30;
  assert.equal(C.raw[k], 0, 'the stone: land to the depth map');
  assert.ok(C.elev[k] < 0, `its smoothed ground under the sea (${C.elev[k].toFixed(2)})`);
  const Hs = 2.2;
  assert.ok(oldEdge(bilinearAt(C.fine, nx, nx, h, 15.25, 15.25), Hs) > 0.9, 'as it was: white over it, a square');
  assert.ok(coastFoamAt(bilinearAt(C.sd, nx, nx, h, 15.25, 15.25), Hs) === 0, 'now no line: it is no coast');
  // the depth the colour and the surf take: smooth over it (no hole to 0 at the stone)
  const dAt = (x) => foamDepth(bilinearAt(C.fine, nx, nx, h, x, 15.25), bilinearAt(C.elev, nx, nx, h, x, 15.25));
  assert.ok(dAt(15.25) > 0.25, `its depth ${dAt(15.25).toFixed(2)}`);
  assert.ok(Math.abs(dAt(15.25) - dAt(17)) < 0.25);
});

test('the sea over the land: its foam thins out where it is thin over the ground, not cut white at each voxel', () => {
  assert.equal(washK(0.5, -2), 1, 'a thick sheet: all of it');
  assert.ok(washK(0.01, -2) < 0.2, 'a film over the causeway\'s top: little');
  assert.equal(washK(0.01, 0.5), 1, 'out at sea: as it was');
  assert.ok(washK(0.03, -0.1) > washK(0.03, -1), 'eased in from the waterline');
});

test('the swash far off: past the front lifted over the sand where the mesh is coarse, so the edge is the pixels\', not the triangles\'', () => {
  // the sea's mesh (render/ocean.js geoFor): medium's 230 rings and 300 segments, its fine middle 96 m (seaSpray)
  const grid = seaGrid(96, 230, 300, 128 * 12);
  assert.ok(Math.abs(oceanStep(5, grid) - 96 / (0.6 * 230)) < 1e-9, 'near: the rings\' step');
  assert.ok(oceanStep(60, grid) > oceanStep(20, grid) && oceanStep(200, grid) > oceanStep(96, grid));
  assert.equal(swashLod(SWASH_FAR.lod[0] * 0.9), 0);
  assert.equal(swashLod(SWASH_FAR.lod[1] * 1.1), 1);
  // a beach of slope 0.2, the swash's front 0.3 m over the still sea: the edge as drawn along a row of vertices sp m apart
  // (the water where the interpolated sheet is over the sand, and the pixels cut where the front says)
  const slope = 0.2, front = 0.3, thick = 0.1;
  const edgeAt = (sp, x0, far) => {
    const y = (x) => {
      const e = slope * x, s = front - e;
      const y0 = e + swashThick(s, 0.2, thick);
      return far ? swashVertexY(y0, e, s, sp) : y0;
    };
    let last = 0;
    for (let x = 0; x < 4; x += 0.002) {
      const i = Math.floor((x - x0) / sp), u = (x - x0) / sp - i;
      const ys = y(x0 + i * sp) * (1 - u) + y(x0 + (i + 1) * sp) * u;
      if (ys > slope * x - 0.004 && front - slope * x >= 0) last = x;
    }
    return last;
  };
  const exact = front / slope;
  for (const sp of [0.8, 1.6, 3]) {
    let before = 0, after = 0;
    for (let k = 0; k < 10; k++) {
      const x0 = -(k / 10) * sp;
      before = Math.max(before, exact - edgeAt(sp, x0, false));
      after = Math.max(after, exact - edgeAt(sp, x0, true));
    }
    assert.ok(before > 0.12 * sp, `${sp} m apart: as it was, the edge the triangles' (${before.toFixed(2)} m short)`);
    assert.ok(after < 0.01, `${sp} m apart: the front's own (${after.toFixed(3)} m short)`);
  }
  // near (a fine mesh): as it was; well past the front: still under the sand (hidden, no more to draw)
  assert.equal(swashVertexY(-0.1, 0.2, -0.05, 0.1), -0.1);
  const sp = 2, s = -Math.max(SWASH_FAR.bandMin, SWASH_FAR.band * sp) - 0.01;
  assert.equal(swashVertexY(0.5 + s - 0.02, 0.5, s, sp), 0.5 + s - 0.02);
});

test('the shaders: the coast\'s field and line, the swash far off, both renderers', async () => {
  const o = new Ocean();
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, defines: {} };
  o.material.onBeforeCompile(sh, null);
  assert.ok(sh.uniforms.uCoastOn && sh.uniforms.uSeaGrid && sh.uniforms.uShoreTex.value?.isTexture, 'its uniforms (no texture of its own: the shore\'s fourth channel)');
  for (const s of [sh.vertexShader, sh.fragmentShader]) assert.ok(s.includes(COAST_GLSL), 'the field\'s GLSL in both stages');
  assert.match(COAST_GLSL, /float oCoast\(vec2 xz\)[\s\S]*texture2D\(uShoreTex, uv\)\.a/);
  assert.match(sh.vertexShader, /float sp = oGridStep\(distance\(oW\.xz, cameraPosition\.xz\)\);[\s\S]*oSwashFar\(oSwash\(e, sw, oSwB\), e, sw\.x - e, sp\)/);
  const fs = sh.fragmentShader;
  assert.match(fs, /float edge = oCoastFoam\(oxz, oCd,/, 'the line from the field');
  assert.doesNotMatch(fs, /smoothstep\(0\.0, 0\.05 \+ 0\.05 \* uHs, dep\)/, 'not from the depth per column');
  assert.match(fs, /foam \*= oWashK\(/);
  assert.match(fs, /oFoamDepth\(oDep, oEl\)/);
  // (the derivatives out of the branches; the swash's finest noise faded far off)
  assert.ok(fs.indexOf('fwidth(oEl)') < fs.indexOf('if (uWSwash.w > 0.5 && e > -0.45'), 'fwidth in uniform flow');
  assert.match(SWASH_GLSL, /float swFar = 0\.0;/);
  assert.match(SWASH_GLSL, /\(swNoise\(p \* 4\.1\) - 0\.5\) \* \(1\.0 - swFar\)/);
  // the numbers in the shader as in the rules
  assert.ok(COAST_GLSL.includes(COAST_FOAM.perHs.toFixed(3)) && COAST_GLSL.includes(SWASH_FAR.liftMin.toFixed(3)));
  // WebGPU: the sea's port reads the coast's texture (its foam line), compiled to WGSL with no errors
  const W = await import('three/webgpu');
  const { nodeMaterialFor, portOf } = await import('../src/render/tslMaterials.js');
  const { pbrContext } = await import('../src/render/pbr.js');
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  try {
    const n = nodeMaterialFor(o.material, { ctx: pbrContext(16), fill() {}, wantAll() {} });
    assert.equal(portOf(o.material).via, 'tsl:sea');
    const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
    R._bindings = undefined;
    R.hasFeature = () => false;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), light = new THREE.DirectionalLight();
    scene.add(light);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), n);
    scene.add(mesh);
    const b = new W.WGSLNodeBuilder(mesh, R);
    Object.assign(b, { scene, camera: cam, material: n, environmentNode: null, fogNode: null });
    b.lightsNode = R.lighting.getNode(scene, cam);
    b.lightsNode.setLights([light]);
    b.build();
    assert.ok((b.fragmentShader.match(/textureSample/g) ?? []).length >= 1, 'the coast\'s texture read');
  } finally {
    console.error = oe;
    console.warn = ow;
  }
  assert.deepEqual(errors, []);
});

test('the seaSpray coast: the depth map carries the coast field; the causeway\'s waterline straight', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { diskScene } = await import('../src/editor/sceneKeys.js');
  const w = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('seaSpray'))), noFire: true }).world;
  const o = new Ocean();
  o.world = w;
  const g = o.depthSteps(w, o, false);
  let r;
  while (!(r = g.next()).done);
  const { nx, nz, h } = w;
  assert.ok(o.coastOn && o.coastBuf.length === nx * nz);
  let sea = 0, land = 0;
  for (let k = 0; k < nx * nz; k++) (o.coastBuf[k] >= COAST.range ? sea++ : 0), (o.coastBuf[k] <= -COAST.range ? land++ : 0);
  assert.ok(sea > 0.5 * nx * nz && land > 0.08 * nx * nz, `far out and well inland (${sea}, ${land} of ${nx * nz})`);
  // the causeway (models/seaRocks.js: along z at the pillar's x, x = 32): its west side's waterline along it, within a few cm of a line
  const side = [];
  for (let z = 20; z <= 45; z += 0.25) {
    let lo = 26, hi = 32;
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      if (bilinearAt(o.coastBuf, nx, nz, h, m, z) > 0) lo = m;
      else hi = m;
    }
    side.push(lo);
  }
  const mean = side.reduce((p, q) => p + q, 0) / side.length;
  assert.ok(Math.max(...side.map((q) => Math.abs(q - mean))) < 0.1, `straight (${side.map((q) => q.toFixed(2)).join(' ')})`);
  // shown: in the shore's texture's fourth channel, a texel a column (half floats)
  o.showDepth(1);
  const T = SHORE_UNIFORMS.uShoreTex.value;
  assert.equal(SHORE_UNIFORMS.uCoastOn.value, 1);
  assert.ok(T.image.width === nx && T.image.height === nz);
  for (const k of [0, 5000, 17000, nx * nz - 1]) assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(T.image.data[k * 4 + 3]) - o.coastBuf[k]) < 0.01);
  o.dispose();
  assert.equal(SHORE_UNIFORMS.uCoastOn.value, 0);
});
