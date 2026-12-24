import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fitLightCounts, programUnits, TEXTURE_UNITS } from '../src/render/textureUnits.js';
import { QUALITY_LEVELS, presetOf } from '../src/render/quality.js';
import { Ocean } from '../src/render/ocean.js';
import { WorldSurface } from '../src/render/worldSurface.js';
import { VoxelRenderer } from '../src/render/voxels.js';
import { SurfaceRenderer } from '../src/render/surface.js';
import { makeOperatorMaterial } from '../src/operator/shader.js';
import { mat } from '../src/render/materials.js';

// FEAT-280: "THREE.WebGLTextures: Trying to use 17 texture units while this GPU supports only 16" (the reef, the
// Radeon 780M). three.js gives each sampler of a program a unit (the vertex shader's too), and every lit program has
// the shadow map of every light casting one. The engine's heaviest materials' own samplers counted here (their
// patches run on three's shader as the renderer would) with three's that every lit one has (the environment map,
// dfgLUT; the skinned ones' bone texture; the maps the material is given), and the light rig's shadow slots as
// fitted to a 16-unit GPU at every quality tier: within 16.

// three's own sampler names (its chunks): told apart from the ones our patches add
const THREE_NAMES = new Set();
for (const t of [...Object.values(THREE.ShaderChunk), ...Object.values(THREE.ShaderLib).flatMap((l) => [l.vertexShader, l.fragmentShader])])
  for (const m of String(t).matchAll(/uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?\w*sampler\w*\s+([^;]+);/g)) for (const n of m[1].split(',')) THREE_NAMES.add(n.trim().replace(/\[.*/, ''));

const LIB = { MeshStandardMaterial: 'standard', MeshPhysicalMaterial: 'physical' };

/** The units a lit material takes but for the shadows: its patches' samplers, three's (envMap, dfgLUT, bones), its own maps. */
function ownUnits(m, { skinned = false } = {}) {
  const lib = THREE.ShaderLib[LIB[m.type]];
  const sh = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: { ...lib.uniforms }, defines: {} };
  m.onBeforeCompile(sh, {});
  const own = new Set();
  for (const mm of (sh.vertexShader + '\n' + sh.fragmentShader).matchAll(/uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?\w*sampler\w*\s+([^;]+);/g))
    for (const n of mm[1].split(',')) {
      const k = n.trim().replace(/\[.*/, '');
      if (!THREE_NAMES.has(k)) own.add(k);
    }
  const maps = Object.keys(m).filter((k) => /map$/i.test(k) && m[k]?.isTexture);
  return { units: own.size + 2 + (skinned ? 1 : 0) + maps.length, own: [...own], maps };
}

const scene = new THREE.Scene();
const VARIANTS = {
  sea: () => new Ocean().makeMaterial(),
  ground: () => new WorldSurface(scene).material,
  voxels: () => new VoxelRenderer(scene).material,
  surface: () => new SurfaceRenderer(scene).material,
  figure: () => [makeOperatorMaterial(), { skinned: true }],
  brick: () => mat('brick'),
};

test('every engine variant within the heaviest the rules count on; the sea the heaviest', () => {
  const got = {};
  for (const [k, make] of Object.entries(VARIANTS)) {
    const r = make();
    const [m, o] = Array.isArray(r) ? r : [r, {}];
    got[k] = ownUnits(m, o);
    assert.ok(got[k].units <= TEXTURE_UNITS.heaviestOwn, `${k}: ${got[k].units} units (${got[k].own.join(', ')}; maps ${got[k].maps.join(', ')}) > ${TEXTURE_UNITS.heaviestOwn}`);
  }
  assert.equal(got.sea.units, TEXTURE_UNITS.heaviestOwn, `the sea: ${got.sea.own.join(', ')}`);
});

test('the light rig fitted to 16 units: the heaviest material, the sun and the shadows within 16 at every tier', () => {
  for (const [i, L] of QUALITY_LEVELS.entries()) {
    // (the sun's near cascades' atlas one more on the tiers with them, FEAT-346: the View fits the rig with it counted)
    const near = presetOf(i).cascades?.near > 0 ? 1 : 0;
    const c = fitLightCounts(presetOf(i).lights, 16, undefined, near);
    const units = TEXTURE_UNITS.heaviestOwn + TEXTURE_UNITS.directionalShadows + near + c.pointShadows + c.spotShadows;
    assert.ok(units <= 16, `${L}: ${units}`);
    assert.equal(c.point, presetOf(i).lights.point);
    assert.equal(c.spot, presetOf(i).lights.spot);
  }
  // high on the 780M: a point light's shadow given up, the spots' kept
  assert.deepEqual(fitLightCounts({ point: 12, spot: 8, pointShadows: 2, spotShadows: 3 }, 16), { point: 12, spot: 8, pointShadows: 1, spotShadows: 3 });
  // with the near cascades' atlas (high and ultra): both points' shadows given up
  assert.deepEqual(fitLightCounts({ point: 12, spot: 8, pointShadows: 2, spotShadows: 3 }, 16, undefined, 1), { point: 12, spot: 8, pointShadows: 0, spotShadows: 3 });
  // a GPU with more (32): as they were; no renderer: as they were
  assert.deepEqual(fitLightCounts({ point: 12, spot: 8, pointShadows: 2, spotShadows: 3 }, 32), { point: 12, spot: 8, pointShadows: 2, spotShadows: 3 });
  assert.deepEqual(fitLightCounts({ point: 12, spot: 8, pointShadows: 2, spotShadows: 3 }, undefined), { point: 12, spot: 8, pointShadows: 2, spotShadows: 3 });
});

test('a compiled program\'s units: its samplers counted, an array by its size', () => {
  const p = {
    getUniforms: () => ({
      seq: [
        { id: 'map', type: 0x8b5e },
        { id: 'pointShadowMap', type: 0x8dc5, size: 2 },
        { id: 'opacity', type: 0x1406 },
        { id: 'pointLights', seq: [{ id: 'color', type: 0x8b51 }] },
      ],
    }),
  };
  assert.deepEqual(programUnits(p), { units: 3, samplers: ['map', 'pointShadowMap'] });
});
