import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { injectPBR, material } from '../src/render/pbr.js';
import { crewReady } from '../src/render/frigateCrew.js';
import { makeOperatorMaterial } from '../src/operator/shader.js';

// The rendering performance pass: the shaders kept small enough to compile in a moment on D3D
// (ANGLE inlines every call and unrolls every loop it can count: a program took 2-45 s), and the
// figures' status counting only what has loaded.

const std = () => ({ uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader });
const count = (s, re) => (s.match(re) ?? []).length;
// a function's body (from its signature to the next top-level function)
const body = (s, sig) => {
  const i = s.indexOf(sig);
  assert.ok(i >= 0, sig);
  const j = s.indexOf('\n}', i);
  return s.slice(i, j);
};

test('the voxel surface samples the library once in the source: its layers and the char in one loop', () => {
  const sh = std();
  injectPBR(sh, 'voxel');
  const f = sh.fragmentShader;
  const main = body(f, 'PbrS pbrMain(vec3 nw)');
  assert.equal(count(main, /pbrSampleD\(/g), 1);
  assert.equal(count(main, /pbrSample\(/g), 0);
  assert.match(main, /for \(int i = 0; i <= uPbr3; i\+\+\)/);
  // (the derivatives taken outside the loop: in one they are undefined)
  assert.ok(main.indexOf('dFdx(vPbrP)') < main.indexOf('for (int i'));
  // the triplanar's three planes and the hex tiling's three taps: loops, one tap call, one texture pair
  const samp = body(f, 'PbrS pbrSampleD(');
  assert.equal(count(samp, /pbrTap\(/g), 1);
  assert.match(samp, /for \(int ax = 0; ax < uPbr3; ax\+\+\)/);
  assert.equal(count(samp, /dFdx|dFdy|fwidth/g), 0);
  const tap = body(f, 'void pbrTap(');
  assert.equal(count(tap, /textureGrad\(/g), 2);
  assert.match(tap, /for \(int i = 0; i < n; i\+\+\)/);
  // the bound is a uniform of 3 (the compiler cannot count it)
  assert.match(f, /uniform int uPbr3;/);
  assert.equal(sh.uniforms.uPbr3.value, 3);
});

test('a library material: one sampling call, the same one program for all', () => {
  const m = material('brick');
  const sh = std();
  m.onBeforeCompile.call(m, sh);
  const main = body(sh.fragmentShader, 'PbrS pbrMain(vec3 nw)');
  assert.equal(count(main, /pbrSample\(/g), 1);
});

test('the figures surface: its noise loops bounded by a uniform, the camouflage one loop', () => {
  const m = makeOperatorMaterial();
  const sh = std();
  m.onBeforeCompile(sh);
  const f = sh.fragmentShader;
  assert.match(f, /uniform int uOpN;/);
  assert.equal(sh.uniforms.uOpN.value, 4);
  assert.match(body(f, 'float fbm(vec3 p)'), /i<uOpN/);
  const ci = f.indexOf('vec3 camo(vec3 p)');
  const camo = f.slice(ci, f.indexOf('return c;}', ci));
  assert.equal(count(camo, /fbm\(/g), 2);
  // (no derivative inside the material branches: D3D would flatten the chain)
  const si = f.indexOf('void surf()');
  // (its code without comments: the derivatives taken once at its top, none after its first material branch: WP-FIGCOMPILE)
  const surf = f.slice(si, f.indexOf(String.fromCharCode(10) + "}", si)).replace(/\/\/[^\n]*/g, '');
  const firstIf = surf.indexOf('if(id==');
  assert.ok(firstIf > 0);
  const grads = [...surf.matchAll(/\b(fwidth|dFdx|dFdy)\s*\(/g)].map((x) => x.index);
  assert.ok(grads.length > 0 && grads.every((i) => i < firstIf), 'no derivative after the first material branch');
});

test('a crew is ready only once it has looked and loaded what it needs', () => {
  const now = 1000;
  // not run yet, or run without a camera: not ready (it has not asked for its figures yet)
  assert.equal(crewReady({ frame: 0, updatedAt: now }, now), false);
  assert.equal(crewReady({ frame: 3, looked: false, updatedAt: now }, now), false);
  // looked, nobody near: nothing to load
  assert.equal(crewReady({ frame: 3, looked: true, wanted: false, updatedAt: now }, now), true);
  // men near: not until the figures are loaded and each near man has his
  assert.equal(crewReady({ frame: 3, looked: true, wanted: true, A: null, loading: false, updatedAt: now }, now), false);
  assert.equal(crewReady({ frame: 3, looked: true, wanted: true, A: null, loading: true, updatedAt: now }, now), false);
  assert.equal(crewReady({ frame: 3, looked: true, wanted: true, A: {}, pendingNear: 2, updatedAt: now }, now), false);
  assert.equal(crewReady({ frame: 3, looked: true, wanted: true, A: {}, pendingNear: 0, updatedAt: now }, now), true);
  // one no longer driven (its place frozen) waits on nothing
  assert.equal(crewReady({ frame: 3, looked: false, wanted: true, updatedAt: now - 5000 }, now), true);
});

test('the terminal yard: mid grey concrete on the ground in slabs; a slab up off it, a wall, a road as before', async () => {
  const { streetLayer } = await import('../src/render/worldSurface.js');
  const { PBR } = await import('../src/render/pbr.js');
  const c = (rgb) => rgb.map((v) => v * 255);
  assert.equal(streetLayer(PBR.concrete, ...c([0.42, 0.42, 0.41]), 1, 0), PBR.paving, 'the yard');
  assert.equal(streetLayer(PBR.concrete, ...c([0.42, 0.42, 0.41]), 1, 0.5), PBR.concrete, 'a slab up off the ground');
  assert.equal(streetLayer(PBR.concrete, ...c([0.42, 0.42, 0.41]), 0, 0), PBR.concrete, 'a wall');
  assert.equal(streetLayer(PBR.concrete, ...c([0.2, 0.2, 0.21]), 1, 0), PBR.asphalt, 'a road');
  assert.equal(streetLayer(PBR.concrete, ...c([0.62, 0.62, 0.6]), 1, 0), PBR.concrete, 'pale grey');
});

test('a column with no ground material: its lowest solid run is the ground (a quay laid as a shell)', async () => {
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const { MAT } = await import('../src/sim/materials.js');
  const nx = 2, ny = 10, nz = 1;
  const mat = new Uint8Array(nx * ny * nz);
  const set = (x, y, m) => (mat[x + nx * (y + ny * 0)] = m);
  // column 0: a concrete shell at y 5-6 over nothing, a roof slab on posts at y 9 (air between)
  set(0, 5, MAT.concrete);
  set(0, 6, MAT.concrete);
  set(0, 9, MAT.concrete);
  // column 1: soil to y 2, concrete on it
  set(1, 0, MAT.soil);
  set(1, 1, MAT.soil);
  set(1, 2, MAT.soil);
  set(1, 3, MAT.concrete);
  const fake = { world: { nx, ny, nz, mat }, groundTop: new Int16Array(nx * nz).fill(-1) };
  WorldSurface.prototype.groundOf.call(fake, 0, 0, nx, nz);
  assert.equal(fake.groundTop[0], 6, 'the shell is the ground: the roof over it is still a roof');
  assert.equal(fake.groundTop[1], 2, 'the soil, as before');
});

test('the lights: their shadows written out, every light of a kind one loop the compiler cannot count', async () => {
  const { installLightLoops } = await import('../src/render/lightLoops.js');
  assert.ok(installLightLoops());
  const c = THREE.ShaderChunk.lights_fragment_begin;
  assert.match(THREE.ShaderChunk.lights_pars_begin, /uniform int uLightLoop0;/);
  // the point lights: the shadowed ones' shadows unrolled into an array (their maps by constant index), then
  // every point light one loop, its light times its shadow (PLAN3 GC: the shadowed ones' lighting no longer copied)
  const has = (s) => assert.ok(c.includes(s), s);
  assert.match(c, /#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i \+\+ \)/);
  has('plShadow[ i ] = ');
  has('for ( int i = 0; i < NUM_POINT_LIGHTS + uLightLoop0; i ++ )');
  // the spot lights the same; three's own block kept after an #elif for spot lights that project a picture
  has('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct ) && ( NUM_SPOT_LIGHT_MAPS == 0 )');
  has('slShadow[ i ] = ');
  has('for ( int i = 0; i < NUM_SPOT_LIGHTS + uLightLoop0; i ++ )');
  const el = c.indexOf('#elif ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )');
  assert.ok(el > 0, "three's own spot block after an #elif");
  // idempotent
  const once = c;
  installLightLoops();
  assert.equal(THREE.ShaderChunk.lights_fragment_begin, once);
  // as three resolves it (no light maps): one RE_Direct per kind of light (point, spot, directional, sun, area)
  const live = c.slice(0, el) + c.slice(c.indexOf('#pragma unroll_loop_end', el));
  const sh = live.split('RE_Direct(').length - 1;
  assert.ok(sh <= 4, sh + ' RE_Direct calls');
});

test("the library's tables go to each program once, and again only when they change", async () => {
  const { PBR_UNIFORMS, pbrTrackPrograms, pbrTablesChanged } = await import('../src/render/pbr.js');
  const used = [];
  const gl = { useProgram: (p) => used.push(p) };
  pbrTrackPrograms({ getContext: () => gl });
  const A = {}, B = {};
  const T = PBR_UNIFORMS.uPbrInfo, R = PBR_UNIFORMS.uPbrLRdy;
  gl.useProgram(A);
  assert.equal(T.needsUpdate, true);
  assert.equal(R.needsUpdate, true, 'each table on its own');
  assert.equal(T.needsUpdate, false, 'the next material of the same program: not again');
  gl.useProgram(B);
  assert.equal(T.needsUpdate, true, 'another program has its own');
  gl.useProgram(A);
  assert.equal(T.needsUpdate, false);
  pbrTablesChanged();
  assert.equal(T.needsUpdate, true, 'changed: again');
  assert.equal(used.length, 3, 'the context still told');
  // (the scalars and the textures as before)
  assert.equal(PBR_UNIFORMS.uPbrA.needsUpdate, undefined);
});

test('dynamic buffers: only the live part goes up, nothing when there is none', async () => {
  const { uploadRange } = await import('../src/render/uploadRange.js');
  const a = new THREE.BufferAttribute(new Float32Array(16000 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const v0 = a.version;
  assert.equal(uploadRange(a, 0, 0), false);
  assert.equal(a.version, v0, 'none alive, none before: not flagged');
  assert.equal(uploadRange(a, 0, 5), true);
  assert.deepEqual(a.updateRanges, [{ start: 0, count: 15 }]);
  assert.equal(uploadRange(a, 10, 2), true);
  assert.deepEqual(a.updateRanges, [{ start: 30, count: 6 }], 'one range a frame');
  assert.equal(uploadRange(a, 0, 0), false);
});

test('the smoke: only the cells that show are drawn and uploaded', async () => {
  const { SmokeRenderer } = await import('../src/render/smoke.js');
  const anx = 8, any = 4, anz = 4, NA = anx * any * anz;
  const z = () => new Float32Array(NA);
  const world = { anx, any, anz, ah: 0.5, NA, smoke: z(), smokeR: z(), smokeG: z(), smokeB: z(), steam: z(), airT: z().fill(20), flame: z() };
  const sm = new SmokeRenderer(new THREE.Scene());
  sm.setWorld?.(world);
  if (!sm.points) return; // (another constructor: nothing to check)
  sm.enabled = true;
  sm.update(800, 0.5);
  assert.equal(sm.points.visible, false, 'clear air: nothing drawn');
  for (const a of [40, 41, 77]) { world.smoke[a] = 0.05; world.smokeR[a] = world.smokeG[a] = world.smokeB[a] = 0.01; }
  sm.update(800, 0.5);
  assert.equal(sm.points.visible, true);
  assert.deepEqual([sm.points.geometry.drawRange.start, sm.points.geometry.drawRange.count], [40, 38]);
  assert.deepEqual(sm.colAttr.updateRanges, [{ start: 160, count: 152 }]);
});

test('background compiles: what waits is drawn plain meanwhile, then as itself; every material of an object queued', async () => {
  const { installAsyncCompile } = await import('../src/render/asyncCompile.js');
  const drawn = [];
  let ready = false;
  const props = new Map();
  const R = {
    extensions: { has: () => true },
    getContext: () => ({}),
    getRenderTarget: () => null,
    setRenderTarget() {},
    properties: { get: (m) => props.get(m) ?? props.set(m, {}).get(m) },
    renderBufferDirect(cam, scene, geo, mat) {
      drawn.push(mat);
    },
    compile(only, cam, scene) {
      only.traverse((o) => (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (R.properties.get(m).currentProgram = { isReady: () => ready })));
    },
  };
  const ac = installAsyncCompile(R);
  const scene = new THREE.Scene();
  const a = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  const b = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), [a, b]);
  R.renderBufferDirect(null, scene, mesh.geometry, a, mesh, null);
  R.renderBufferDirect(null, scene, mesh.geometry, b, mesh, null);
  assert.equal(drawn.length, 0, 'nothing the first frame: the stand-ins compile in the background too');
  ac.flush();
  assert.equal(ac.stats.pending, 4, 'both of its materials compiling, and their stand-ins');
  ac.flush();
  assert.equal(ac.stats.pending, 4);
  ready = true;
  ac.flush();
  assert.equal(ac.stats.pending, 0);
  drawn.length = 0;
  R.renderBufferDirect(null, scene, mesh.geometry, a, mesh, null);
  R.renderBufferDirect(null, scene, mesh.geometry, b, mesh, null);
  assert.deepEqual(drawn, [a, b], 'then as themselves');
  // the shadow pass (no scene): held back too, compiled with the scene's lights (test/asyncCompile.test.js)
  drawn.length = 0;
  const c = new THREE.MeshDepthMaterial();
  ready = false;
  R.renderBufferDirect(null, null, mesh.geometry, c, mesh, null);
  assert.deepEqual(drawn, []);
});
