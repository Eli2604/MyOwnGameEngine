import * as THREE from 'three';

/**
 * The settled layer baked into the materials (PLAN3 EW; sim/dustLayer.js): what is far off, and every
 * surface that faces up outside a live patch, under the scene's dust, sand or snow as a mask of the shared
 * patches: the material library's (render/materials.js `mat`) and the PBR library's (render/pbr.js: the
 * voxels' surface and the textured meshes). One set of uniforms for all of them (no program per scene):
 *
 *   uSetC      rgb: the cover's colour (linear), a: its amount 0..1 on what faces straight up
 *   uSetK      x: the kind (0 dust, 1 sand, 2 snow: the voxels' snow is the shared snow's, sim/snow.js, so
 *              the voxels skip it), y: the detail (its grain), z: how much a steep face holds
 *   uSetR[4]   the live patches' areas (x0, z0, x1, z1) where the voxels' cover is the patch's own:
 *   uSetY[4]   (y0, y1, the patch's mean cover, how live it is drawn 0..1: none baked under a live layer)
 *
 *   setSettleUniforms({ kind, amount, color, rects })   from the view each frame (render/dustLayer.js
 *                                                        settleFrame); rects: [{ x0, z0, x1, z1, y0, y1, cover, live }]
 *   SETTLE_GLSL                                          settleCover(inout albedo, inout rough, inout metal,
 *                                                        world p, world normal, k (the material's take), voxel?)
 */
export const SETTLE_UNIFORMS = {
  uSetC: { value: new THREE.Vector4(0.3, 0.28, 0.24, 0) },
  uSetK: { value: new THREE.Vector4(0, 1, 0.15, 0) },
  uSetR: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -1, -1)) },
  uSetY: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) },
};
export const SETTLE_KINDS = { dust: 0, sand: 1, snow: 2 };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** The cover now: { kind, amount, color (sRGB 0..1), detail, rects }. */
export function setSettleUniforms({ kind = 'dust', amount = 0, color = [0.55, 0.51, 0.45], detail = 1, rects = [] } = {}) {
  const U = SETTLE_UNIFORMS;
  U.uSetC.value.set(lin(color[0]), lin(color[1]), lin(color[2]), Math.max(0, Math.min(1, amount)));
  U.uSetK.value.set(SETTLE_KINDS[kind] ?? 0, detail, kind === 'snow' ? 0.05 : kind === 'sand' ? 0.1 : 0.2, 0);
  for (let k = 0; k < 4; k++) {
    const r = rects[k];
    if (r) {
      U.uSetR.value[k].set(r.x0, r.z0, r.x1, r.z1);
      U.uSetY.value[k].set(r.y0, r.y1, r.cover ?? 0, r.live ?? 0);
    } else {
      U.uSetR.value[k].set(0, 0, -1, -1);
      U.uSetY.value[k].set(0, 0, 0, 0);
    }
  }
}

export const SETTLE_GLSL = /* glsl */ `
#ifndef SET_COVER
#define SET_COVER
uniform vec4 uSetC;
uniform vec4 uSetK;
uniform vec4 uSetR[4];
uniform vec4 uSetY[4];
float setH(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float setN(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(setH(i), setH(i + vec2(1, 0)), f.x), mix(setH(i + vec2(0, 1)), setH(i + vec2(1, 1)), f.x), f.y);
}
// the cover on a surface at pw (world) facing nw: thick on what faces up, a film on steep faces, none under;
// k the material's take (0 none: glass, a screen); voxel: the live patches' areas take their own
void settleCover(inout vec3 a, inout float r, inout float m, vec3 pw, vec3 nw, float k, float voxel) {
  float amt = uSetC.a;
  if (voxel > 0.5) {
    if (uSetK.x > 1.5) return;
    for (int i = 0; i < 4; i++) {
      vec4 R = uSetR[i];
      if (pw.x > R.x && pw.x < R.z && pw.z > R.y && pw.z < R.w && pw.y > uSetY[i].x - 0.05 && pw.y < uSetY[i].y + 0.05) amt = uSetY[i].z * (1.0 - uSetY[i].w);
    }
  }
  amt *= k;
  if (amt < 0.004) return;
  float up = smoothstep(0.35, 0.92, nw.y);
  float side = uSetK.z * (1.0 - smoothstep(-0.05, 0.3, -nw.y));
  float n1 = setN(pw.xz * 2.3 + pw.y * 0.7), n2 = setN(pw.xz * 19.0 - pw.y * 3.0);
  float g = uSetK.y > 0.5 ? n1 * 0.65 + n2 * 0.35 : 0.5;
  float cov = clamp(amt * (up + side) * (0.65 + 0.7 * g), 0.0, 1.0);
  // (its grain: a little paler and darker by the fine noise)
  vec3 c = uSetC.rgb * (0.88 + 0.24 * n2);
  a = mix(a, c, cov);
  r = mix(r, uSetK.x > 1.5 ? 0.55 : 0.97, cov);
  m *= 1.0 - cov;
}
#endif
`;
