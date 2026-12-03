import * as THREE from 'three';

/**
 * Hail dents drawn on a car's paint (PLAN3 phase DM; sim/hail.js c.dents: each { at: [u, y, v]
 * in the car's frame, r, depth }): a golf ball leaves a shallow round dent a few millimetres deep
 * and a hand across, too small for the body's vertices (a few centimetres apart) but plain in
 * its reflections. So the dents are a height map over the car's plan (DENT_RES texels over its
 * length and width; each dent a smooth bowl, depth (1 − q)², summed), and the paint's shader
 * tilts its normal (and its clear coat's) by the map's slope on what faces up: the roof, the
 * bonnet, the boot lid. Laid on when the dents change (a few a second at most); one texture a car.
 *
 *   wearDents(material)        the paint's shader patched (its uniforms: material.userData.dents)
 *   paintDents(U, dents, dims) the map drawn from the dents ({ L, W }: the car's plan, m)
 */
export const DENT_RES = [256, 128];
const SCALE = 0.025; // m of depth at 255

export function dentUniforms() {
  return { uDentMap: { value: null }, uDentOn: { value: 0 }, uDentBox: { value: new THREE.Vector4(-2.25, -1, 1 / 4.5, 1 / 2) }, uDentK: { value: SCALE } };
}

/** The dents into the height map (a car's plan: x along it, z across, its middle at 0). Returns how many were drawn. */
export function paintDents(U, dents, { L, W }) {
  const [NX, NZ] = DENT_RES;
  let t = U.uDentMap.value;
  if (!t) {
    t = new THREE.DataTexture(new Uint8Array(NX * NZ), NX, NZ, THREE.RedFormat, THREE.UnsignedByteType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    U.uDentMap.value = t;
  }
  const H = new Float32Array(NX * NZ);
  const x0 = -L / 2, z0 = -W / 2, dx = L / NX, dz = W / NZ;
  let n = 0;
  for (const d of dents ?? []) {
    const [u, , v] = d.at;
    const r = Math.max(d.r, 1.5 * dx);
    const i0 = Math.max(0, Math.floor((u - r - x0) / dx)), i1 = Math.min(NX - 1, Math.ceil((u + r - x0) / dx));
    const j0 = Math.max(0, Math.floor((v - r - z0) / dz)), j1 = Math.min(NZ - 1, Math.ceil((v + r - z0) / dz));
    if (i0 > i1 || j0 > j1) continue;
    n++;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const ex = x0 + (i + 0.5) * dx - u, ez = z0 + (j + 0.5) * dz - v;
        const q = (ex * ex + ez * ez) / (r * r);
        if (q < 1) H[i + NX * j] += d.depth * (1 - q) * (1 - q);
      }
  }
  const D = t.image.data;
  for (let k = 0; k < D.length; k++) D[k] = Math.min(255, Math.round((H[k] / SCALE) * 255));
  t.needsUpdate = true;
  U.uDentBox.value.set(x0, z0, 1 / L, 1 / W);
  U.uDentOn.value = n ? 1 : 0;
  return n;
}

/** The paint's shader patched to wear the dents (chained after any patch it had; its own uniforms). */
export function wearDents(material) {
  if (material.userData.dents) return material.userData.dents;
  const U = dentUniforms();
  material.userData.dents = U;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDentP;\nvarying vec3 vDentX;\nvarying vec3 vDentY;\nvarying vec3 vDentZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDentP = position;\nvDentX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));\nvDentY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));\nvDentZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDentMap;\nuniform float uDentOn, uDentK;\nuniform vec4 uDentBox;\nvec3 dTilt = vec3(0.0);\nvarying vec3 vDentP;\nvarying vec3 vDentX;\nvarying vec3 vDentY;\nvarying vec3 vDentZ;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (uDentOn > 0.5) {
  // (the dents' slope over the plan: the normal tilted into each bowl, on what faces up)
  vec2 duv = vec2((vDentP.x - uDentBox.x) * uDentBox.z, (vDentP.z - uDentBox.y) * uDentBox.w);
  vec2 dpx = vec2(1.0 / ${DENT_RES[0]}.0, 1.0 / ${DENT_RES[1]}.0);
  float hx = (texture2D(uDentMap, duv + vec2(dpx.x, 0.0)).r - texture2D(uDentMap, duv - vec2(dpx.x, 0.0)).r) * uDentK / (2.0 * dpx.x / uDentBox.z);
  float hz = (texture2D(uDentMap, duv + vec2(0.0, dpx.y)).r - texture2D(uDentMap, duv - vec2(0.0, dpx.y)).r) * uDentK / (2.0 * dpx.y / uDentBox.w);
  float dUp = smoothstep(0.25, 0.6, dot(normal, vDentY));
  dTilt = (vDentX * hx + vDentZ * hz) * dUp * 1.6;
  normal = normalize(normal + dTilt);
}`,
      )
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normalize(clearcoatNormal + dTilt);\n#endif');
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|hail-dents-v1';
  material.needsUpdate = true;
  return U;
}
