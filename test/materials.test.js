import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { mat, matUnique, MATERIAL_KINDS, MATERIAL_KIND_NAMES, MAT_GLOBAL, setMaterialWeather, setMaterialQuality, isSharedMaterial, materialStats, physicalAlbedo } from '../src/render/materials.js';
import { patchesOf } from '../src/render/shaderPatch.js';
import { presetOf, QUALITY_LEVELS } from '../src/render/quality.js';

const srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const lumS = (c) => srgb(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
const compile = (m) => {
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  m.onBeforeCompile(shader, null);
  return shader;
};

test('one material per kind and options: shared, cached, never disposed by a caller', () => {
  setMaterialQuality({ materials: { maps: 2, detail: 1 } });
  for (const k of MATERIAL_KIND_NAMES) {
    const a = mat(k), b = mat(k);
    assert.equal(a, b, `${k}: the same material twice`);
    assert.ok(isSharedMaterial(a), k);
    assert.equal(a.userData.matKind, k);
    assert.deepEqual(patchesOf(a).slice(-1), ['mat'], `${k}: the library's patch last`);
  }
  assert.equal(mat('paint', { color: 0x2b4a6b, wear: 0.4 }), mat('paint', { color: '#2b4a6b', wear: 0.4 }), 'the same colour however it is written');
  assert.notEqual(mat('paint', { color: 0x2b4a6b }), mat('paint', { color: 0x6b2b2b }));
  assert.notEqual(mat('wood'), mat('wood', { dirt: 0.5 }));
  const before = materialStats().shared;
  for (let i = 0; i < 50; i++) mat('steel', { rough: 0.3 });
  assert.ok(materialStats().shared - before <= 1, 'fifty meshes asking: one material');
  const s = mat('rubber');
  s.dispose();
  assert.equal(mat('rubber'), s, 'a shared one survives a caller disposing of it');
});

test('a unique one and a clone keep the patch and the program of their kind', () => {
  setMaterialQuality({ materials: { maps: 0, detail: 1 } });
  const a = mat('paint', { color: 0x804020 });
  const u = matUnique('paint', { color: 0x804020 });
  assert.notEqual(a, u);
  assert.ok(!isSharedMaterial(u));
  assert.equal(u.customProgramCacheKey(), a.customProgramCacheKey());
  const c = a.clone();
  assert.notEqual(c, a);
  assert.deepEqual(patchesOf(c), patchesOf(a));
  c.color.set(0x00ff00);
  assert.notEqual(a.color.getHex(), c.color.getHex(), 'the clone changed, not the shared one');
});

test('every kind within physical ranges', () => {
  for (const [k, K] of Object.entries(MATERIAL_KINDS)) {
    const [r, g, b] = K.base;
    assert.ok([r, g, b].every((x) => x >= 0 && x <= 1), k);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (K.metal >= 0.9) assert.ok(l >= 0.45, `${k}: a metal's reflectance ${l.toFixed(2)} (>= 0.45 sRGB)`);
    else assert.ok(Math.max(r, g, b) <= 0.92 && l >= 0.03 - 1e-9, `${k}: a dielectric's albedo ${l.toFixed(2)} (0.03..0.92 sRGB)`);
    assert.ok(K.rough >= 0.02 && K.rough <= 1, `${k}: roughness`);
    assert.ok(K.metal >= 0 && K.metal <= 1, `${k}: metalness`);
    assert.ok(K.porous >= 0 && K.porous <= 1, `${k}: porous`);
  }
  // what callers ask for is kept in range
  assert.ok(lumS(mat('plastic', { color: 0x000000 }).color) >= 0.025, 'no black hole');
  assert.ok(lumS(mat('steel', { color: 0x111111 }).color) >= 0.44, 'a metal is never dark');
  assert.ok(srgb(Math.max(...mat('plaster', { color: 0xffffff }).color.toArray())) <= 0.925, 'no white past snow');
  const c = physicalAlbedo(new THREE.Color(0.5, 0.2, 0.1), 0);
  assert.deepEqual(c.toArray(), [0.5, 0.2, 0.1], 'a colour in range is kept as it is');
});

test('one program for the plain kinds: their differences are uniforms', () => {
  setMaterialQuality({ materials: { maps: 0, detail: 1 } });
  const keys = new Set();
  for (const k of MATERIAL_KIND_NAMES) {
    const K = MATERIAL_KINDS[k];
    if (K.physical || K.glass) continue;
    for (const o of [{}, { color: 0x336699, dirt: 0.4, wear: 0.3, wet: 0.2 }, { emissive: 0xffaa00, emissiveIntensity: 2 }]) {
      const m = mat(k, o);
      assert.ok(!m.userData.pbr, `${k}: not textured on maps 0`);
      keys.add(`${m.type}|${m.customProgramCacheKey()}`);
    }
  }
  assert.equal(keys.size, 1, [...keys].join('\n'));
});

test('the tier: textured kinds from the PBR library where the tier has maps', () => {
  setMaterialQuality({ materials: { maps: 2, detail: 1 } });
  const w = mat('wood', { color: 0x7a5530 });
  assert.equal(w.userData.pbr, 'timberPlanks');
  assert.deepEqual(patchesOf(w), ['pbr:1232', 'mat']);
  setMaterialQuality({ materials: { maps: 1, detail: 1 } });
  assert.ok(!mat('fabric', { color: 0x6b5a45 }).userData.pbr, 'cloth textured only from maps 2');
  assert.ok(mat('stone', { color: 0x6b6a65 }).userData.pbr, 'stone from maps 1');
  setMaterialQuality({ materials: { maps: 0, detail: 0 } });
  assert.ok(!mat('stone', { color: 0x6b6a66 }).userData.pbr);
  assert.equal(MAT_GLOBAL.uMatWx.value.y, 0, 'detail off');
  for (const L of QUALITY_LEVELS) assert.ok(presetOf(QUALITY_LEVELS.indexOf(L)).materials, `${L}: a materials section`);
  setMaterialQuality(presetOf(0));
  assert.equal(MAT_GLOBAL.uMatWx.value.y, 1);
});

test('the shared patch: wet, dirt, wear and the wandering colour in the shader; the scene wetness shared', () => {
  setMaterialQuality({ materials: { maps: 0, detail: 1 } });
  const m = mat('paint', { color: 0x2b4a6b, wear: 0.5, dirt: 0.3 });
  const sh = compile(m);
  assert.match(sh.vertexShader, /vMatO = /);
  assert.match(sh.fragmentShader, /uMatUnder/);
  assert.ok(sh.fragmentShader.indexOf('mWt') < sh.fragmentShader.indexOf('#include <lights_physical_fragment>'), 'before the light');
  assert.equal(sh.uniforms.uMatWx, MAT_GLOBAL.uMatWx, 'one wetness for all');
  assert.equal(sh.uniforms.uMatA.value.z, 0.5);
  const w = MAT_GLOBAL.uMatWx.value;
  w.x = 0;
  for (let i = 0; i < 1200; i++) setMaterialWeather({ rain: 10, ambient: 12 }, { dt: 1 / 30 });
  assert.ok(w.x > 0.9, `wet in the rain (${w.x})`);
  for (let i = 0; i < 300; i++) setMaterialWeather({ rain: 0, ambient: 12 }, { dt: 1 / 30 });
  assert.ok(w.x > 0.4, `drying slowly (${w.x})`);
  setMaterialWeather({ rain: 10 }, { indoor: true, dt: 100 });
  assert.ok(w.x < 0.05, 'indoors dry');
  w.x = 0;
});

test('no hand-made lit materials crept back: the count in src/ under its budget', () => {
  const root = path.resolve(import.meta.dirname, '../src');
  let n = 0;
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.endsWith('.js') && f.name !== 'materials.js') n += (fs.readFileSync(p, 'utf8').match(/new THREE\.Mesh(Standard|Physical)Material\(/g) ?? []).length;
    }
  };
  walk(root);
  assert.ok(n <= BUDGET, `${n} hand-made lit materials in src/ (the budget ${BUDGET}: render/materials.js mat() instead)`);
});
// (520 before PLAN3 EI; what is left: creatures, skin, water, snow, the surface, effects, the editor stages)
const BUDGET = 120; // +1 WP-RAYREF: render/rayRefScene.js standardOf, the glTF export's plain PBR material (written to the file, never drawn)
