// The sea's shore, swash, foam and mirror on the WebGPU path (FEAT-332 stage 3, WP-WGPU3B; docs/engine/rendering/renderer-core.md
// "The WebGPU path"): render/tslShore.js ports ocean.js's patch with render/oceanShore.js, coastFoam.js and the shared water's
// optics. Compiled to WGSL in node (as test/webgpuStage2.test.js), the same uniform holders as the WebGL patch's, within the
// uniform buffers and vertex buffers a stage; the mirror's oblique near plane in WebGPU's 0..1 depth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { Ocean, SEA_WAVES } from '../src/render/ocean.js';
import { nodeMaterialFor, portOf, seaWaves as seaWavesExported } from '../src/render/tslMaterials.js';
import { seaInputs, seaWaves } from '../src/render/tslShore.js';
import { WATER_UNIFORMS } from '../src/render/waterSurface.js';
import { SHORE_UNIFORMS } from '../src/render/oceanShore.js';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { vertexBuffersOf } from '../src/render/gpuVertexBuffers.js';
import { WaterMirror } from '../src/render/waterMirror.js';

const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;

/** The sea's node material built for a mesh of the sea's own geometry, its WGSL, the GPU's limits counted; errors caught. */
function built(o) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = console.warn = (...a) => errors.push(a.join(' '));
  try {
    const n = nodeMaterialFor(o.material, {});
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), light = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight();
    scene.add(light, hemi);
    const geo = new THREE.PlaneGeometry(10, 10, 4, 4);
    const mesh = new THREE.Mesh(geo, n);
    scene.add(mesh);
    const b = new W.WGSLNodeBuilder(mesh, R);
    Object.assign(b, { scene, camera: cam, material: n, environmentNode: null, fogNode: null });
    b.lightsNode = R.lighting.getNode(scene, cam);
    b.lightsNode.setLights([light, hemi]);
    b.build();
    return { n, b, mesh, geo, errors };
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}

test('the sea\'s port compiles to WGSL: the shore\'s wave and the swash in the vertex, the foam and the mirror in the fragment, within the limits', () => {
  const o = new Ocean();
  assert.equal(portOf(o.material).via, 'tsl:sea');
  const { n, b, mesh, geo, errors } = built(o);
  assert.deepEqual(errors, []);
  assert.equal(n.name, 'tsl:sea');
  const vs = b.vertexShader, fs = b.fragmentShader;
  // the vertex reads the depth map, the shore's texture (its travel time and the gradient: five taps) and the ice, at level 0
  assert.ok((vs.match(/textureSampleLevel\(/g) ?? []).length >= 8, 'the vertex\'s maps');
  assert.doesNotMatch(vs, /textureSample\(/, 'no derivative sampling in the vertex stage');
  // worked out once: the moved point and its varyings from one function (not the vertex built twice over)
  assert.match(vs, /varyings\.v_seaWorld = /);
  assert.match(vs, /varyings\.v_seaCrest = /);
  assert.ok((vs.match(/textureSampleLevel\(/g) ?? []).length <= 12, `the vertex's taps once: ${(vs.match(/textureSampleLevel\(/g) ?? []).length}`);
  // the fragment: the swash's cut and the hull's and the ice's (discards), the noise as a function, the derivatives
  assert.ok((fs.match(/discard/g) ?? []).length >= 3, 'the cuts');
  assert.match(fs, /fn seaNoise ?\(/);
  assert.match(fs, /fwidth\(/);
  // every map sampled with a filter (a nearest-filtered stand-in would have made them textureLoads, kept when the real one comes)
  assert.doesNotMatch(fs + vs, /textureLoad\(/);
  // the limits: WebGPU's uniform buffers a stage (gpuPath.json limits) and vertex buffers a draw
  const c = uniformBuffersPerStage(b);
  for (const st of ['vertex', 'fragment']) assert.ok(c[st] <= GPU_RULES.limits.uniformBuffersPerStage, `${st}: ${c[st]}`);
  assert.ok(c.vertex <= 4 && c.fragment <= 4, `room left: ${JSON.stringify(c)}`);
  const vb = vertexBuffersOf(b.getAttributesArray(), geo, mesh);
  assert.ok(vb.count <= GPU_RULES.vertexBuffers.limit, `vertex buffers: ${vb.count}`);
  assert.deepEqual(vb.names.filter((k) => !['position', 'normal', 'uv'].includes(k)), [], 'no attribute the sea\'s mesh lacks');
  assert.equal(seaWavesExported, seaWaves, 'tslMaterials.js re-exports the waves');
});

test('the same inputs drive both paths: every uniform the port reads is the WebGL patch\'s own holder, by name', () => {
  const o = new Ocean();
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, defines: {} };
  o.material.onBeforeCompile(sh, null);
  const glsl = sh.vertexShader + sh.fragmentShader;
  const S = seaInputs(o.material.userData.seaU);
  const names = [];
  for (const [k, node] of Object.entries(S)) {
    if (node.isTextureNode) {
      // a map: the holder's texture once it has one, followed when swapped
      const want = { depthTex: 'uDepthTex', bathyTex: 'uBathy', iceTex: 'uIceTex', shoreTex: 'uShoreTex', mirror: 'uWMirror' }[k];
      assert.ok(want && sh.uniforms[want], `${k}: a map of the patch's (${want})`);
      const swap = new THREE.DataTexture(new Uint8Array(4), 1, 1);
      const was = sh.uniforms[want].value;
      sh.uniforms[want].value = swap;
      node.update({});
      assert.equal(node.value, swap, `${k}: follows ${want}`);
      sh.uniforms[want].value = was;
      node.update({});
      names.push(want);
      continue;
    }
    const name = Object.keys(sh.uniforms).find((u) => sh.uniforms[u] === node.object);
    assert.ok(name, `${k}: the patch's own holder (${node.property})`);
    assert.match(glsl, new RegExp(`uniform [^;]*\\b${name}\\b`), `${name}: declared in the GLSL`);
    names.push(name);
  }
  // the shore's, the swash's, the shared water's and the mirror's: all of them
  for (const u of ['uShoreTex', 'uShoreOn', 'uCoastOn', 'uTp', 'uWSwash', 'uWMirror', 'uWMirrorMat', 'uWMirrorOn', 'uWMirrorY', 'uWMirrorRect', 'uDepthTex', 'uDepthBox', 'uSkirt', 'uSeaGrid', 'uHs', 'uDir', 'uWSunDir', 'uWClarity', 'uWTurb'])
    assert.ok(names.includes(u), `reads ${u}`);
  assert.equal(o.material.userData.seaU.uShoreTex, SHORE_UNIFORMS.uShoreTex);
  assert.equal(sh.uniforms.uWSwash, WATER_UNIFORMS.uWSwash);
  // the waves: SEA_WAVES's holders, as the patch's uWaves
  assert.equal(sh.uniforms.uWaves, SEA_WAVES.uWaves);
  // nothing else: the port's uniforms come from seaInputs and SEA_WAVES only
  const src = readFileSync(new URL('../src/render/tslShore.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  for (const m of src.matchAll(/\bref\(([^,]+),/g)) assert.match(m[1], /^(U|W|SEA_WAVES)\.u[A-Z]\w*$/, `reads ${m[1]}`);
  for (const m of src.matchAll(/\bliveTex\(([^,]+),/g)) if (m[1] !== 'holder') assert.match(m[1], /^(U|W)\.u[A-Z]\w*$/, `maps ${m[1]}`);
  // the WebGL path itself unchanged: its program key
  assert.match(o.material.customProgramCacheKey(), /^ocean-v8\|ocean:805:/);
});

test('the numbers the port writes are the GLSL\'s: the swash\'s, the coast\'s, the optics\'', async () => {
  const src = readFileSync(new URL('../src/render/tslShore.js', import.meta.url), 'utf8');
  const { SWASH_GLSL, SHORE_GLSL } = await import('../src/render/oceanShore.js');
  // the shore's constants as written in its GLSL
  for (const k of ['1.5613', '0.78', '0.6666667', '0.85', '0.35 + 0.5', '6.0']) assert.ok(SHORE_GLSL.includes(k), `GLSL: ${k}`);
  for (const k of ['1.5613', '0.78', '0.6666667', 'smoothstep(0.85, 1.0', 'smoothstep(0.4, 0.7', 'smoothstep(0, 6,']) assert.ok(src.includes(k), `port: ${k}`);
  // the swash's numbers come from SWASH_RUN with the GLSL's rounding
  for (const k of ['0.21', '0.07', '1.3', '0.13', '0.29', '4.1', '0.47', '0.31', '1.7', '0.618', '3.1']) assert.ok(SWASH_GLSL.includes(k) && src.includes(k), `swJit/swGroup: ${k}`);
  assert.match(src, /r3\(SWASH_RUN\.up\)/);
});

test('the mirror on WebGPU: drawn with its oblique near plane in 0..1 depth (what is under the water cut), the WebGL path\'s as before', () => {
  for (const cs of [THREE.WebGLCoordinateSystem, THREE.WebGPUCoordinateSystem]) {
    const drawn = [];
    const r = { isWebGPURenderer: cs === THREE.WebGPUCoordinateSystem, getRenderTarget: () => null, setRenderTarget() {}, clear() {}, render: (s, c) => drawn.push(c), shadowMap: { autoUpdate: true } };
    if (!r.isWebGPURenderer) r.state = { buffers: { depth: { setMask() {} } } };
    const M = new WaterMirror(r);
    const cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 500);
    cam.coordinateSystem = cs;
    cam.position.set(0, 5, 0);
    cam.lookAt(0, 0, -20);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const sun = { shadow: { autoUpdate: true, needsUpdate: true } };
    const view = { camera: cam, scene: new THREE.Scene(), mirrorSkip: () => [], sun };
    const ok = M.renderMirror(view, [{ y: 0, area: Infinity, box: null, dist: 5 }], [], new THREE.Vector2(800, 600));
    assert.ok(ok, 'drawn');
    const vc = drawn[0];
    assert.equal(vc, M.cam);
    assert.equal(vc.coordinateSystem, cs, 'in the renderer\'s clip space (or three would remake its matrix)');
    // along the mirrored camera's view: under the water (between it and the plane) cut, above it kept
    const dir = new THREE.Vector3();
    vc.getWorldDirection(dir);
    const clipZ = (t) => {
      const p = new THREE.Vector4().copy(vc.position).add(dir.clone().multiplyScalar(t)).setW(1);
      p.applyMatrix4(vc.matrixWorldInverse).applyMatrix4(vc.projectionMatrix);
      return { z: p.z / p.w, y: vc.position.y + dir.y * t };
    };
    const lo = cs === THREE.WebGPUCoordinateSystem ? 0 : -1;
    const tPlane = -vc.position.y / dir.y;
    const under = clipZ(tPlane * 0.5), over = clipZ(tPlane * 2);
    assert.ok(under.y < 0 && under.z < lo, `${cs}: under the water cut (z ${under.z.toFixed(3)})`);
    assert.ok(over.y > 0 && over.z > lo && over.z < 1, `${cs}: over it drawn (z ${over.z.toFixed(3)})`);
    // the sun's shadow map not drawn again for the mirror's camera on WebGPU, and left as it was
    assert.deepEqual([sun.shadow.autoUpdate, sun.shadow.needsUpdate], [true, true]);
    // the copy behind the water: a GL blit, never armed on WebGPU
    assert.equal(M.gpu, r.isWebGPURenderer);
  }
  assert.equal(GPU_RULES.sea.mirror, true);
});
