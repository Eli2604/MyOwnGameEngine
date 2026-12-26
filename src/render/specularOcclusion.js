import * as THREE from 'three';
import RULES from '../files/rules/volumetricFog.json' with { type: 'json' };

/**
 * Specular occlusion (AAA-24, WP-FOG; docs/engine/rendering/lighting-and-frame.md#specular-occlusion; the numbers:
 * src/files/rules/volumetricFog.json specOcc). The screen's ambient occlusion (GTAO, render/post.js) used to darken the
 * whole pixel alike, and the screen-space reflections (render/ssr.js), laid over the frame after it, not at all: a crease,
 * the underside of an eave shone with the sky's reflection. Now, from the AO the engine already has:
 *
 *   GTAO's blend   (installSpecOcc: three's GTAOPass's last draw, which multiplies the frame) the diffuse share by the AO,
 *                  the specular share by Lagarde's so (lagardeSO): the share the pixel's metalness says (a metal all of
 *                  it; a dielectric its Fresnel, less the rougher it is: specShare), from the scene's material output
 *                  (render/velocity.js: the roughness and metalness, drawn while the SSR or this is on) and the normal
 *                  from the depth (as GTAO's); without the material output the AO alone, as before
 *   the SSR        its found reflection × so (SO_GLSL in render/ssr.js's trace, the AO's texture read there)
 *   baked AO       three's own (aomap_fragment: computeSpecularOcclusion, the same formula) on materials with an aoMap
 *   large scale    the probes' visibility toward the reflection (render/probeGI.js), as before
 *
 * The WebGPU path (render/nodePost.js): three's GTAONode where the tier has it, the SSR node's reflection and the specular
 * share by so (its diffuse AO still gpuPath.json postLeft's).
 *
 *   lagardeSO(NdotV, ao, rough)   Lagarde & de Rousiers 2014 (Moving Frostbite to PBR, p. 77)
 *   specShare(NdotV, rough, metal) the share of a pixel's light that is specular (approximate)
 *   soConfig(tier, { ao })        → the tier's strength, on where the tier's AO is
 */
export const SO_RULES = RULES.specOcc;

/** Lagarde's specular occlusion: saturate((NdotV + ao)^exp2(−16 r − 1) − 1 + ao). */
export function lagardeSO(NdotV, ao, rough) {
  const v = Math.pow(Math.max(0, NdotV) + ao, Math.pow(2, -16 * rough - 1)) - 1 + ao;
  return Math.min(1, Math.max(0, v));
}

/** The share of a pixel's light that is specular: a metal all of it; a dielectric its Fresnel (Schlick, f0), less the rougher. */
export function specShare(NdotV, rough, metal, f0 = SO_RULES.f0) {
  const F = f0 + (1 - f0) * Math.pow(1 - Math.min(1, Math.max(0, NdotV)), 5);
  const diel = F * (1 - rough) * (1 - rough);
  return diel + (1 - diel) * Math.min(1, Math.max(0, metal));
}

/** What the GTAO's blend multiplies the pixel by: the AO (blended by intensity) on the diffuse, so on the specular share. */
export function soBlend({ ao, intensity = 1, NdotV = 1, rough = 1, metal = 0, strength = 1, hasMat = true }) {
  const fd = 1 + (ao - 1) * intensity;
  if (!hasMat || !(strength > 0)) return fd;
  const so = lagardeSO(NdotV, fd, rough);
  return fd + (so - fd) * specShare(NdotV, rough, metal) * strength;
}

/** The tier's specular occlusion: { strength, on } (on where the tier's ambient occlusion is and its strength > 0). */
export function soConfig(strength, { ao = true, off = false } = {}) {
  const s = Math.min(1, Math.max(0, +strength || 0));
  const why = !(s > 0) ? 'not on this tier' : !ao ? 'needs the ambient occlusion' : off ? 'off for this view' : '';
  return { strength: s, on: !why, why };
}

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/** The formula and the share in GLSL (the GTAO's blend and the SSR's trace include it). */
export const SO_GLSL = /* glsl */ `
#define SO_F0 ${f(SO_RULES.f0)}
float soLagarde(float NdotV, float ao, float r) { return clamp(pow(max(NdotV, 0.0) + ao, exp2(-16.0 * r - 1.0)) - 1.0 + ao, 0.0, 1.0); }
float soShare(float NdotV, float r, float m) {
  float F = SO_F0 + (1.0 - SO_F0) * pow(1.0 - clamp(NdotV, 0.0, 1.0), 5.0);
  float d = F * (1.0 - r) * (1.0 - r);
  return d + (1.0 - d) * clamp(m, 0.0, 1.0);
}
`;

/** GTAO's blend (its last draw: the frame × this, three's DstColor blending), specular-aware. */
export const SO_BLEND_FRAG = /* glsl */ `
${SO_GLSL}
uniform float intensity;
uniform sampler2D tDiffuse;
uniform highp sampler2D tDepth;
uniform sampler2D tMat;
uniform mat4 uProjInv;
uniform vec2 uTexel;
uniform float uSO;
varying vec2 vUv;
vec3 soView(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).r; vec4 v = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
void main() {
  vec4 texel = texture2D(tDiffuse, vUv);
  float fd = mix(1.0, texel.r, intensity);
  float o = fd;
  if (uSO > 0.0) {
    vec2 m = textureLod(tMat, vUv, 0.0).rg;
    float d0 = textureLod(tDepth, vUv, 0.0).r;
    if (m.g > 0.25 && d0 < 1.0) {
      vec3 P = soView(vUv);
      // the normal from the depth: on each axis the neighbour nearer in depth (as GTAO's, the SSR's)
      vec3 l = soView(vUv - vec2(uTexel.x, 0.0)), r = soView(vUv + vec2(uTexel.x, 0.0));
      vec3 b = soView(vUv - vec2(0.0, uTexel.y)), t = soView(vUv + vec2(0.0, uTexel.y));
      vec3 dx = abs(P.z - l.z) < abs(P.z - r.z) ? P - l : r - P;
      vec3 dy = abs(P.z - b.z) < abs(P.z - t.z) ? P - b : t - P;
      vec3 N = normalize(cross(dx, dy));
      vec3 V = normalize(-P);
      if (dot(N, V) < 0.0) N = -N;
      float NdotV = clamp(dot(N, V), 0.0, 1.0);
      float rough = m.r, metal = clamp((m.g - 0.5) * 2.0, 0.0, 1.0);
      o = mix(fd, soLagarde(NdotV, fd, rough), soShare(NdotV, rough, metal) * uSO);
    }
  }
  gl_FragColor = vec4(vec3(o), texel.a);
}`;

/**
 * GTAO's blend made specular-aware (once per pass): its blend material given SO_BLEND_FRAG and the uniforms it reads.
 * → the uniforms (post.js sets tDepth, tMat, uProjInv, uTexel, uSO each frame by soFrame).
 */
export function installSpecOcc(ao) {
  const m = ao?.blendMaterial;
  if (!m || m.userData.specOcc) return m?.uniforms ?? null;
  Object.assign(m.uniforms, {
    tDepth: { value: null },
    tMat: { value: null },
    uProjInv: { value: new THREE.Matrix4() },
    uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
    uSO: { value: 0 },
  });
  m.fragmentShader = SO_BLEND_FRAG;
  m.userData.specOcc = true;
  m.needsUpdate = true;
  return m.uniforms;
}

/**
 * The blend's inputs this frame: the scene's depth (GTAO's own), the material output (or none: the AO alone), the camera,
 * the strength (0: as three's blend).
 */
export function soFrame(ao, { depth, mat, camera, width, height, strength }) {
  const U = ao?.blendMaterial?.uniforms;
  if (!U?.uSO) return;
  U.tDepth.value = depth ?? null;
  U.tMat.value = mat ?? null;
  U.uSO.value = depth && mat ? strength : 0;
  if (camera) U.uProjInv.value.copy(camera.projectionMatrixInverse);
  if (width && height) U.uTexel.value.set(1 / width, 1 / height);
}
