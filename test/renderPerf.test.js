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
  const surf = f.slice(si, f.indexOf(String.fromCharCode(10) + "}", si));
  const firstIf = surf.indexOf('if(id==');
  assert.ok(surf.indexOf('fwidth') < firstIf);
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

test('the point lights: only those with a shadow written out, the rest one loop the compiler cannot count', async () => {
  const { installLightLoops } = await import('../src/render/lightLoops.js');
  assert.ok(installLightLoops());
  const c = THREE.ShaderChunk.lights_fragment_begin;
  assert.match(c, /for \( int i = plFirst; i < NUM_POINT_LIGHTS \+ uLightLoop0; i \+\+ \)/);
  assert.match(THREE.ShaderChunk.lights_pars_begin, /uniform int uLightLoop0;/);
  // (the shadowed ones still unrolled: their maps by constant index)
  assert.match(c, /#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i \+\+ \)/);
  // the spot lights and the rest untouched; idempotent
  assert.match(c, /NUM_SPOT_LIGHTS/);
  const once = c;
  installLightLoops();
  assert.equal(THREE.ShaderChunk.lights_fragment_begin, once);
  // a standard material's shader, as three resolves it, keeps one RE_Direct per kind of light
  const sh = THREE.ShaderChunk.lights_fragment_begin.match(/RE_Direct\(/g).length;
  assert.ok(sh <= 5, `${sh} RE_Direct calls`);
});
