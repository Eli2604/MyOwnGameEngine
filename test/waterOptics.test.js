import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { N_WATER, fresnel, fresnelSchlick, refractCos, apparentDepth, WATER_GLSL, WATER_SURFACE_GLSL } from '../src/render/waterOptics.js';
import { WATER_UNIFORMS } from '../src/render/waterSurface.js';
import { WATER_REFLECTIONS, chooseMirrorLevel, screenRect } from '../src/render/waterMirror.js';
import { WATER_REFLECTIONS as SETTING_OPTIONS, defaults, load } from '../src/ui/settings.js';

const deg = (a) => (a * Math.PI) / 180;

test('Fresnel: 2 % straight down, rising to all of it at a grazing look', () => {
  const r0 = ((N_WATER - 1) / (N_WATER + 1)) ** 2;
  assert.ok(Math.abs(fresnel(1) - r0) < 1e-9);
  assert.ok(Math.abs(fresnel(1) - 0.0204) < 0.001);
  // (almost flat up to ~40°; ~6 % at 60°, a third at 80°, 1 at 90°)
  assert.ok(fresnel(Math.cos(deg(40))) < 0.03);
  assert.ok(Math.abs(fresnel(Math.cos(deg(60))) - 0.06) < 0.01);
  assert.ok(Math.abs(fresnel(Math.cos(deg(80))) - 0.35) < 0.04);
  assert.ok(fresnel(0) > 0.999);
  let prev = 0;
  for (let a = 0; a <= 90; a += 5) {
    const R = fresnel(Math.cos(deg(a)));
    assert.ok(R >= prev - 1e-12, `rises with the angle (${a}°)`);
    prev = R;
  }
  // Schlick's approximation is close to the full equations (a few % off near grazing)
  for (let a = 0; a <= 90; a += 10) assert.ok(Math.abs(fresnelSchlick(Math.cos(deg(a))) - fresnel(Math.cos(deg(a)))) < 0.06);
  // the same from glass's index (as render/windows.js: 4 % head on)
  assert.ok(Math.abs(fresnel(1, 1, 1.5) - 0.04) < 1e-9);
});

test('Fresnel from under the water: total internal reflection past the critical angle', () => {
  const crit = Math.asin(1 / N_WATER); // ~48.6°
  assert.ok(Math.abs(fresnel(1, N_WATER, 1) - fresnel(1)) < 1e-12);
  assert.equal(fresnel(Math.cos(crit + 0.01), N_WATER, 1), 1);
  assert.ok(fresnel(Math.cos(crit - 0.05), N_WATER, 1) < 1);
  assert.equal(refractCos(Math.cos(crit + 0.01), N_WATER, 1), null);
});

test("Snell's law: the ray bent towards the vertical going in", () => {
  for (const a of [10, 30, 60, 85]) {
    const sinI = Math.sin(deg(a));
    const cosT = refractCos(Math.cos(deg(a)));
    const sinT = Math.sqrt(1 - cosT * cosT);
    assert.ok(Math.abs(sinI - N_WATER * sinT) < 1e-9);
    assert.ok(sinT < sinI);
  }
});

test('apparent depth: 1/1.333 of the real depth looking down, shallower at a slant', () => {
  assert.ok(Math.abs(apparentDepth(1, 0) - 1 / N_WATER) < 1e-9);
  assert.ok(Math.abs(apparentDepth(2, 0) - 1.5004) < 0.001);
  let prev = Infinity;
  for (const a of [0, 20, 40, 60, 80]) {
    const d = apparentDepth(1, deg(a));
    assert.ok(d < prev, `shallower at ${a}°`);
    prev = d;
  }
  assert.ok(apparentDepth(1, deg(60)) < 0.5);
  assert.ok(apparentDepth(1, deg(89.9)) < 0.01);
  // the geometry: where the straight line of sight passes over the point the bent ray reaches
  const a = deg(45);
  const tT = Math.tan(Math.acos(refractCos(Math.cos(a))));
  assert.ok(Math.abs(apparentDepth(1, a) - tT / Math.tan(a)) < 1e-9);
});

test('the surface shaders: the GLSL is there and the uniforms it reads are shared', () => {
  for (const fn of ['float wFresnel(', 'vec3 wReflection(', 'vec3 wRefracted(', 'float wPathIn(', 'float wRefrOn(']) assert.ok(WATER_SURFACE_GLSL.includes(fn), fn);
  assert.ok(WATER_SURFACE_GLSL.includes('refract(-V, N, 1.0 / W_N)'));
  assert.ok(WATER_SURFACE_GLSL.includes(`const float W_N = ${N_WATER.toFixed(3)};`));
  // (it builds on the optics before it, and stays out of what the floors include)
  assert.ok(WATER_GLSL.includes('uniform vec3 uWSunDir'));
  assert.ok(!WATER_GLSL.includes('uWMirror'));
  for (const m of WATER_SURFACE_GLSL.matchAll(/uniform\s+\w+\s+([^;]+);/g))
    for (const name of m[1].split(',').map((s) => s.trim())) assert.ok(name in WATER_UNIFORMS, `uniform ${name}`);
  // balanced braces and parentheses
  const count = (s, c) => s.split(c).length - 1;
  assert.equal(count(WATER_SURFACE_GLSL, '{'), count(WATER_SURFACE_GLSL, '}'));
  assert.equal(count(WATER_SURFACE_GLSL, '('), count(WATER_SURFACE_GLSL, ')'));
});

test('the GLSL Fresnel is the same formula as the CPU one', () => {
  // (the shader's lines run in JavaScript: the same arithmetic)
  const src = WATER_SURFACE_GLSL.match(/float wFresnel\(float cosI\) \{([\s\S]*?)\n\}/)[1];
  const js = src
    .replace(/float |vec\d /g, 'let ')
    .replace(/clamp\(abs\(cosI\), 0\.0, 1\.0\)/, 'Math.min(1, Math.max(0, Math.abs(cosI)))')
    .replace(/sqrt\(max\(0\.0, /g, 'Math.sqrt(Math.max(0, ')
    .replace(/W_N/g, String(N_WATER));
  const f = new Function('cosI', js);
  for (const a of [0, 30, 60, 75, 89]) assert.ok(Math.abs(f(Math.cos(deg(a))) - fresnel(Math.cos(deg(a)))) < 1e-9);
});

test('the patched materials compile their sources with the surface optics in the fragment shader only', async () => {
  globalThis.window ??= undefined;
  const { InlandWaterRenderer } = await import('../src/render/waterSurface.js');
  const { RainPuddleRenderer } = await import('../src/render/rainPuddles.js');
  const { Ocean } = await import('../src/render/ocean.js');
  const mats = [new InlandWaterRenderer(new THREE.Group()).material, new RainPuddleRenderer(new THREE.Group()).mesh.material, new Ocean().material];
  for (const m of mats) {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(sh);
    assert.ok(sh.fragmentShader.includes('float wFresnel('), 'the fragment shader has it');
    assert.ok(!sh.vertexShader.includes('gl_FragCoord'), 'the vertex shader does not');
    assert.ok(sh.fragmentShader.includes('wReflection('));
    for (const k of ['uWMirror', 'uWBehind', 'uWRefr', 'uWViewProj']) assert.ok(sh.uniforms[k] === WATER_UNIFORMS[k], k);
    // every #include it replaced was there to replace
    assert.ok(!/#include <opaque_fragment>\s*$/.test(sh.fragmentShader.split('void main')[0]));
  }
});

test('the mirror: the level that fills most of the view, and the waters near it sharing it', () => {
  const pond = { y: 0.55, area: 20, box: [10, 10, 15, 14], dist: 6 };
  const puddleNear = { y: 0.75, area: 0.5, box: [3, 3, 4, 4], dist: 3 };
  const puddleHigh = { y: 1.6, area: 0.4, box: [0, 0, 1, 1], dist: 2 };
  const pick = chooseMirrorLevel([pond, puddleNear, puddleHigh], 2.5);
  assert.equal(pick.y, 0.55);
  assert.deepEqual(pick.waters, [pond, puddleNear]);
  // the sea wins; nothing above the eye is mirrored
  assert.equal(chooseMirrorLevel([pond, { y: 0, area: Infinity, box: null, dist: 3 }], 3).y, 0);
  assert.equal(chooseMirrorLevel([pond], 0.4), null);
  assert.equal(chooseMirrorLevel([], 3), null);
});

test('the mirror draws only the part of the screen the water covers', () => {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 500);
  cam.position.set(0, 5, 10);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const r = screenRect([{ y: 0, box: [-1, -1, 1, 1] }], vp);
  assert.ok(r[0] > -0.6 && r[2] < 0.6 && r[1] > -0.6 && r[3] < 0.6, `small and central: ${r}`);
  assert.deepEqual(screenRect([{ y: 0, box: null }], vp), [-1, -1, 1, 1]);
  // out to the side of the view: clamped to the screen's edge, or none
  const side = screenRect([{ y: 0, box: [30, -1, 32, 1] }], vp);
  assert.ok(side === null || side[0] >= -1);
});

test("the setting: off, sky only, planar; mended when it is not one of them", () => {
  assert.deepEqual(SETTING_OPTIONS, WATER_REFLECTIONS);
  assert.equal(defaults().graphics.waterReflections, 'planar');
  const store = (v) => ({ getItem: () => JSON.stringify({ graphics: { waterReflections: v } }) });
  assert.equal(load(store('sky')).graphics.waterReflections, 'sky');
  assert.equal(load(store('mirrors')).graphics.waterReflections, 'planar');
});
