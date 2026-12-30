import * as THREE from 'three';
import RULES from '../files/rules/lodBake.json' with { type: 'json' };
import { patchShader, patchesOf } from './shaderPatch.js';
import { rungLook } from '../objects/lodBake.js';
import { normalizeBake } from '../objects/lod.js';

/**
 * A lighter rung drawn with the detail baked into it (FEAT-464; the bake: objects/lodBake.js; docs/engine/rendering/
 * materials.md#detail-by-rung; numbers: src/files/rules/lodBake.json look). Its maps (<rung>.normal.png, .orh.png,
 * .color.png beside its .glb, read in its own atlas: the geometry's uv1) laid over the rung's own look by the patch
 * 'lodBake' (WebGL2; WebGPU: render/tslLodBake.js, the same uniforms), by its place in the ladder (rungLook), no
 * Graphics switch:
 *
 *   pom      the nearest lighter rung: the eye's ray marched into the baked height (its steps, more on the nearer rung;
 *            the depth fading as a texel of the atlas shrinks under a pixel), the maps read where it meets it: the
 *            full mesh's normal and occlusion over the look, its wear (the edge decals baked: colour, roughness) laid on
 *   normal   the baked normal, occlusion and wear over the look, no march
 *   baked    the farthest: the baked colour (its wear in it) in place of the look's, its normal and occlusion; a
 *            billboard's card cut out by the colour's alpha (an impostor of the object seen along each card)
 *
 *   rungBake(entry, level)                 the level's bake ({ size, normal, orh, color, uvScale, height, cutout }) or null
 *   bakeUniforms(entry, level, textures)   the patch's uniforms for that rung (its mode and steps, the depth in uv units)
 *   bakeTextures(read, B)                  → Promise of { normal, orh, color } THREE textures (read(name) → bytes)
 *   withLodBake(material, U)               the material (a clone of the rung's look) given the patch; its clones too
 *   applyRungBake(root, entry, level, read)  each mesh of a rung's model (render/importedModels.js) given it (its
 *                                          materials cloned: the full mesh's stay as they are). → how many
 *
 * Live decals (blood, bullet marks, the city's marks) are drawn as they are, never baked. The edge decals' strips are
 * drawn on the full mesh only (render/importedModels.js): their wear is in the lighter rungs' maps.
 */
export const LOD_LOOK = RULES.look;
const MODE = { pom: 0, normal: 1, baked: 2 };
const MAX = Math.max(1, RULES.look.pom.maxSteps | 0);

/** The level's bake (level 1, 2, …: entry.lod.levels[level - 1]), or null. */
export function rungBake(entry, level) {
  return level > 0 ? normalizeBake(entry?.lod?.levels?.[level - 1]?.bake) : null;
}

/** The patch's uniforms for rung `level` of the entry's ladder, its textures given ({ normal, orh, color }). */
export function bakeUniforms(entry, level, T = {}) {
  const L = entry?.lod?.levels ?? [];
  const B = rungBake(entry, level) ?? { uvScale: 1, height: 0 };
  const look = rungLook(level, L.length, L[level - 1]?.method ?? null);
  const P = RULES.look.pom;
  return {
    tLbN: { value: T.normal ?? null },
    tLbO: { value: T.orh ?? null },
    tLbC: { value: T.color ?? null },
    // x: the mode (0 pom, 1 normal, 2 baked), y: the march's steps, z: its depth in the atlas's uv units (the height's
    // whole range over the metres a uv unit), w: cut out by the colour's alpha (a billboard's)
    uLb: { value: new THREE.Vector4(MODE[look.mode] ?? 1, look.steps, (2 * B.height) / Math.max(1e-6, B.uvScale), B.cutout ? 1 : 0) },
    // the march's fade by the atlas's footprint (from, to), the eye's slant kept off the plane
    uLbF: { value: new THREE.Vector3(P.fade[0], P.fade[1], P.minView) },
  };
}

/** The bake's three maps as textures (as glTF's: rows from the top; the colour sRGB). read(name) → bytes. */
export async function bakeTextures(read, B) {
  if (!B || typeof createImageBitmap !== 'function') return null;
  const one = async (name, srgb) => {
    const data = await read(name);
    if (!data) throw new Error(`no ${name}`);
    const T = new THREE.Texture(await createImageBitmap(new Blob([data], { type: 'image/png' }), { imageOrientation: 'none', premultiplyAlpha: 'none' }));
    T.flipY = false;
    T.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    T.wrapS = T.wrapT = THREE.ClampToEdgeWrapping;
    T.anisotropy = 4;
    T.needsUpdate = true;
    return T;
  };
  const [normal, orh, color] = await Promise.all([one(B.normal, false), one(B.orh, false), one(B.color, true)]);
  return { normal, orh, color };
}

/** The GLSL (the standard material's chunks): the march and the maps read before the roughness, the normal before the emissive. */
export function lodBakePatch(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying vec2 vLbUv;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLbUv = uv1;');
  sh.fragmentShader = sh.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec2 vLbUv;
uniform sampler2D tLbN;
uniform sampler2D tLbO;
uniform sampler2D tLbC;
uniform vec4 uLb;
uniform vec3 uLbF;`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `// FEAT-464: the detail baked into this rung (render/lodDetail.js): its frame from the screen's derivatives (uv1: v down, as glTF's)
#ifdef FLAT_SHADED
vec3 lbN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
#else
vec3 lbN = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
#endif
vec3 lbP = -vViewPosition;
vec3 lbDp1 = dFdx(lbP), lbDp2 = dFdy(lbP);
vec2 lbDu1 = dFdx(vLbUv), lbDu2 = dFdy(vLbUv);
vec3 lbQ1 = cross(lbDp2, lbN), lbQ2 = cross(lbN, lbDp1);
vec3 lbT = lbQ1 * lbDu1.x + lbQ2 * lbDu2.x;
vec3 lbB = -(lbQ1 * lbDu1.y + lbQ2 * lbDu2.y);
float lbS = inversesqrt(max(max(dot(lbT, lbT), dot(lbB, lbB)), 1e-30));
lbT *= lbS; lbB *= lbS;
vec2 lbUv = vLbUv;
float lbDepth = uLb.z * (1.0 - smoothstep(uLbF.x, uLbF.y, max(length(lbDu1), length(lbDu2))));
if (uLb.x < 0.5 && uLb.y > 0.5 && lbDepth > 1e-6) {
  // parallax occlusion: the slab from the height's top (d 0) to its floor (d 1), the rung's own surface at its middle
  vec3 lbV = normalize(vViewPosition);
  vec3 lbVt = vec3(dot(lbV, lbT), dot(lbV, lbB), dot(lbV, lbN));
  vec2 lbDir = -lbVt.xy / max(lbVt.z, uLbF.z) * lbDepth;
  lbDir.y = -lbDir.y;
  int lbN0 = int(uLb.y + 0.5);
  float lbStep = 1.0 / float(lbN0);
  float lbD = 0.0, lbPrevD = 0.0, lbPrevGap = 0.0;
  for (int i = 0; i <= ${MAX}; i++) {
    if (i > lbN0) break;
    float lbGap = (1.0 - textureGrad(tLbO, vLbUv + lbDir * (lbD - 0.5), lbDu1, lbDu2).b) - lbD;
    if (lbGap <= 0.0) {
      lbD = i == 0 ? 0.0 : mix(lbPrevD, lbD, lbPrevGap / max(lbPrevGap - lbGap, 1e-5));
      break;
    }
    lbPrevD = lbD; lbPrevGap = lbGap;
    lbD = min(1.0, lbD + lbStep);
  }
  lbUv = vLbUv + lbDir * (lbD - 0.5);
}
vec4 lbC = textureGrad(tLbC, lbUv, lbDu1, lbDu2);
vec4 lbO = textureGrad(tLbO, lbUv, lbDu1, lbDu2);
// the colour: the baked one far, the wear laid over the look nearer; a card cut out
if (uLb.x > 1.5) diffuseColor.rgb = lbC.rgb;
else diffuseColor.rgb = mix(diffuseColor.rgb, lbC.rgb, lbC.a);
if (uLb.w > 0.5 && lbC.a < 0.5) discard;
#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, lbO.g, uLb.w > 0.5 ? 0.0 : lbC.a);`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `// FEAT-464: the full mesh's normal, baked, over the surface's (its own maps' and patches')
{
  vec3 lbTn = textureGrad(tLbN, lbUv, lbDu1, lbDu2).xyz * 2.0 - 1.0;
  normal = normalize(lbT * lbTn.x + lbB * lbTn.y + normal * lbTn.z);
}
#include <emissivemap_fragment>`,
    )
    .replace(
      '#include <aomap_fragment>',
      `#include <aomap_fragment>
// FEAT-464: the full mesh's occlusion, baked
reflectedLight.indirectDiffuse *= lbO.r;
reflectedLight.indirectSpecular *= lbO.r;`,
    );
}

/** The material given the patch and its uniforms (material.userData.lodBakeU: the WebGPU path reads them too); its clones too. */
export function withLodBake(m, U) {
  if (!m?.isMeshStandardMaterial || patchesOf(m).includes('lodBake')) return m;
  m.userData = { ...m.userData, lodBakeU: U };
  patchShader(m, 'lodBake', (sh) => {
    Object.assign(sh.uniforms, U);
    lodBakePatch(sh);
  });
  const own = m.clone.bind(m);
  m.clone = () => withLodBake(own(), U);
  return m;
}

/**
 * Each mesh of a rung's model given the bake (its materials cloned: shared ones stay as the full mesh's). read(name) →
 * the file's bytes. → how many meshes (0: no bake, no uv1, or its maps not read here).
 */
export async function applyRungBake(root, entry, level, read) {
  const B = rungBake(entry, level);
  if (!B || !root) return 0;
  let T = null;
  try {
    T = await bakeTextures(read, B);
  } catch (e) {
    console.warn('lod bake', entry?.id, level, e);
  }
  if (!T) return 0;
  const U = bakeUniforms(entry, level, T);
  const made = new Map();
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.getAttribute('uv1') || o.userData.edgeDecal) return;
    const swap = (m) => {
      if (!m?.isMeshStandardMaterial) return m;
      if (!made.has(m)) made.set(m, withLodBake(m.clone(), U));
      return made.get(m);
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    n++;
  });
  return n;
}
