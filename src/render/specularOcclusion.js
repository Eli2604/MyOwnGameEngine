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
 * GTAO with bent normals (WP-FOG2; the numbers: volumetricFog.json bent): three's GTAO shader also finds each pixel's
 * bent normal (installBentNormals: each slice's horizons' bisector, weighted by the normal's share in the slice, summed),
 * kept in the AO target's green and blue (in a frame round the view ray: it always faces the eye) and denoised with the
 * AO (the denoiser's luminance the AO alone). GTAO's blend then darkens the diffuse share by bentDiffuse (the sky's light
 * through the open cone round the bent normal against the whole hemisphere round the normal) and the specular share by
 * conesSO (the visibility cone against the reflection's cone, Jimenez et al. 2016, over the same for the open surface) in
 * place of Lagarde's; the SSR's reflection too. Where the tier has no bent strength, as before.
 *
 * (WP-DARKWALLS2) The cones' occlusion is floored at 1 − specFloor × (1 − ao) (volumetricFog.json bent.specFloor): the
 * visibility cone is narrowed alike on every side of the bent normal, so at a grazing view (a wall seen from above, its
 * reflection near the horizon) any ao under 1 left the reflection's cone outside it and the occlusion went to 0; on a
 * metal (all of its light specular) the harbour terminal's open outer walls drew black at high. The diffuse is not
 * touched by it (bentDiffuse), only the specular share.
 *
 *   lagardeSO(NdotV, ao, rough)   Lagarde & de Rousiers 2014 (Moving Frostbite to PBR, p. 77)
 *   specShare(NdotV, rough, metal) the share of a pixel's light that is specular (approximate)
 *   soConfig(tier, { ao })        → the tier's strength, on where the tier's AO is
 *   bentDiffuse(ao, bUp, nUp)     the diffuse occlusion through the bent cone (WP-FOG2)
 *   capsIntersection(c1, c2, cd)  the solid angle (/ 2π) two cones share (Oat & Sander 2007, as Jimenez 2016 smooths it)
 *   conesSO(cosBR, cosNR, ao, r)  the specular occlusion of the bent cone against the reflection's (WP-FOG2), floored by
 *                                 the ao (bentSpecFloor, WP-DARKWALLS2)
 *   bentSpecFloor(ao)             1 − specFloor × (1 − ao): the least the cones' occlusion may be
 *   installBentNormals(ao)        three's GTAO made to find the bent normal (once); false where its shader is not as expected
 *   multiBounce(ao, albedo)       (WP-FACELIGHT) Jimenez et al. 2016's multi-bounce: the AO given back by one more bounce
 *   bounceConfig(strength, { ao })  → the tier's multi-bounce strength, on where the tier's AO is
 *
 * (WP-FACELIGHT) GTAO's blend colours its occlusion by the multi-bounce (volumetricFog.json multiBounce): the diffuse share
 * by multiBounce(fd, albedo) per channel, the albedo the skin's where the material output marks a skin pixel (its G 0.45:
 * render/velocity.js, the figure's program), else a grey one. So a crease on skin keeps a warm share, not a grey dip.
 * Full screen-space indirect light (SSGI: the neighbours' colour) is not done.
 */
export const SO_RULES = RULES.specOcc;
/** GTAO with bent normals (volumetricFog.json bent; WP-FOG2). */
export const BENT_RULES = RULES.bent;
/** GTAO's multi-bounce colour (volumetricFog.json multiBounce; WP-FACELIGHT). */
export const BOUNCE_RULES = RULES.multiBounce;

/** Jimenez et al. 2016's multi-bounce fit: the AO with one more bounce off a surface of this albedo (0..1, one channel). */
export function multiBounce(ao, albedo) {
  const a = 2.0404 * albedo - 0.3324, b = -4.7951 * albedo + 0.6417, c = 2.7552 * albedo + 0.6903;
  return Math.max(ao, ((ao * a + b) * ao + c) * ao);
}
/** The tier's multi-bounce: { strength, on } (on where the tier's AO is and its strength > 0). */
export function bounceConfig(strength, { ao = true } = {}) {
  const s = Math.min(1, Math.max(0, +strength || 0));
  const why = !(s > 0) ? 'not on this tier' : !ao ? 'needs the ambient occlusion' : '';
  return { strength: why ? 0 : s, on: !why, why };
}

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

/** The tier's bent normals: { strength, on } (on where the tier's ambient occlusion is, the GTAO patched, and its strength > 0). */
export function bentConfig(strength, { ao = true, ready = true } = {}) {
  const s = Math.min(1, Math.max(0, +strength || 0));
  const why = !(s > 0) ? 'not on this tier' : !ao ? 'needs the ambient occlusion' : !ready ? 'the GTAO shader not patched' : '';
  return { strength: why ? 0 : s, on: !why, why };
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * The diffuse occlusion through the bent cone: the sky's light L(ω) = 1 + tilt (ω · up) through the open cone round the
 * bent normal (aperture cos = sqrt(1 − ao), its cosine-weighted share ao) against the whole hemisphere round the normal;
 * bUp, nUp the bent normal's and the normal's up. 1 open (ao 1, the bent normal the normal), ≈ ao for tilt 0.
 */
export function bentDiffuse(ao, bUp, nUp, tilt = BENT_RULES.skyTilt) {
  const a = clamp01(ao);
  const c = Math.sqrt(1 - a);
  const cone = a + tilt * (2 / 3) * (1 - c * c * c) * bUp;
  const open = 1 + tilt * (2 / 3) * nUp;
  return clamp01(cone / Math.max(1e-4, open));
}

/** The solid angle two cones (caps) share, over 2π: cosCap1, cosCap2 their apertures' cosines, cosDist the angle between their axes'. */
export function capsIntersection(cosCap1, cosCap2, cosDist) {
  const r1 = Math.acos(Math.min(1, Math.max(-1, cosCap1)));
  const r2 = Math.acos(Math.min(1, Math.max(-1, cosCap2)));
  const d = Math.acos(Math.min(1, Math.max(-1, cosDist)));
  if (Math.min(r1, r2) <= Math.max(r1, r2) - d) return 1 - Math.max(cosCap1, cosCap2);
  if (r1 + r2 <= d) return 0;
  const delta = Math.abs(r1 - r2);
  const x = 1 - clamp01((d - delta) / Math.max(r1 + r2 - delta, 1e-4));
  return x * x * (3 - 2 * x) * (1 - Math.max(cosCap1, cosCap2));
}

/**
 * (WP-DARKWALLS2) The least the cones' specular occlusion may be: 1 − specFloor × (1 − ao), the reflection losing at most
 * specFloor times what the diffuse loses (volumetricFog.json bent.specFloor). An open wall (ao 0.9) keeps 0.85 whatever
 * the angle; a deep crease (ao 0.3) is left to the cones.
 */
export function bentSpecFloor(ao, k = BENT_RULES.specFloor) {
  return clamp01(1 - k * (1 - clamp01(ao)));
}

/**
 * The specular occlusion of the bent cone (visibility ao round the bent normal) against the reflection's cone (from the
 * roughness, alpha = rough²: cos = 2^(−3.32 alpha²)), over the same for the open hemisphere round the normal: an open
 * surface 1 at any angle; cosBR, cosNR the reflection's angle to the bent normal and to the normal. A mirror (alpha under
 * 0.01) none (its cone too thin to say). Never under bentSpecFloor(ao) (WP-DARKWALLS2: at a grazing view the cones alone
 * gave an open wall with ao 0.9 nothing).
 */
export function conesSO(cosBR, cosNR, ao, rough) {
  const a = rough * rough;
  const cosAv = Math.sqrt(1 - clamp01(ao));
  const cosAs = Math.pow(2, -3.321928 * a * a);
  const open = capsIntersection(0, cosAs, cosNR);
  const so = open > 1e-4 ? clamp01(capsIntersection(cosAv, cosAs, cosBR) / open) : 1;
  const t = clamp01((a - 0.01) / 0.08);
  return Math.max(1 + (so - 1) * t * t * (3 - 2 * t), bentSpecFloor(ao));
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
// (WP-FOG2: GTAO's bent normals) the bent normal from the AO target's green and blue: a frame round the direction to the eye
#define SO_TILT ${f(BENT_RULES.skyTilt)}
// (WP-DARKWALLS2) the cones' occlusion never under 1 - SO_FLOOR (1 - ao): bentSpecFloor
#define SO_FLOOR ${f(BENT_RULES.specFloor)}
vec3 soBent(vec2 gb, vec3 toEye) {
  vec3 a = normalize(cross(vec3(0.0, 1.0, 0.0), toEye));
  vec3 b = cross(toEye, a);
  vec2 xy = gb * 2.0 - 1.0;
  return normalize(a * xy.x + b * xy.y + toEye * sqrt(max(0.0, 1.0 - dot(xy, xy))));
}
float soCaps(float c1, float c2, float cd) {
  float r1 = acos(clamp(c1, -1.0, 1.0)), r2 = acos(clamp(c2, -1.0, 1.0)), d = acos(clamp(cd, -1.0, 1.0));
  if (min(r1, r2) <= max(r1, r2) - d) return 1.0 - max(c1, c2);
  if (r1 + r2 <= d) return 0.0;
  float dl = abs(r1 - r2);
  float x = 1.0 - clamp((d - dl) / max(r1 + r2 - dl, 1e-4), 0.0, 1.0);
  return x * x * (3.0 - 2.0 * x) * (1.0 - max(c1, c2));
}
float soCones(vec3 B, vec3 N, vec3 R, float ao, float r) {
  float a = r * r;
  float cosAv = sqrt(1.0 - clamp(ao, 0.0, 1.0));
  float cosAs = exp2(-3.321928 * a * a);
  float open = soCaps(0.0, cosAs, dot(N, R));
  float so = open > 1e-4 ? clamp(soCaps(cosAv, cosAs, dot(B, R)) / open, 0.0, 1.0) : 1.0;
  return max(mix(1.0, so, smoothstep(0.01, 0.09, a)), clamp(1.0 - SO_FLOOR * (1.0 - clamp(ao, 0.0, 1.0)), 0.0, 1.0));
}
// (WP-FACELIGHT) Jimenez 2016's multi-bounce, per channel: the grey albedo, or the skin's where the material output marks skin
vec3 soBounce(float ao, vec3 al) { vec3 a = 2.0404 * al - 0.3324, b = -4.7951 * al + 0.6417, c = 2.7552 * al + 0.6903; return max(vec3(ao), ((ao * a + b) * ao + c) * ao); }
float soBentDiffuse(float ao, float bUp, float nUp) {
  float a = clamp(ao, 0.0, 1.0);
  float c = sqrt(1.0 - a);
  return clamp((a + SO_TILT * 0.6666667 * (1.0 - c * c * c) * bUp) / max(1e-4, 1.0 + SO_TILT * 0.6666667 * nUp), 0.0, 1.0);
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
uniform float uBent;  // (WP-FOG2) the bent normals' strength (0: the AO and Lagarde's as before)
uniform vec3 uUp;     // the world's up in the view
uniform float uBounce; // (WP-FACELIGHT) the multi-bounce's strength (0: the AO grey, as before)
varying vec2 vUv;
vec3 soView(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).r; vec4 v = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
void main() {
  vec4 texel = texture2D(tDiffuse, vUv);
  float fd = mix(1.0, texel.r, intensity);
  float o = fd, sh = 0.0;
  vec2 m = textureLod(tMat, vUv, 0.0).rg;
  bool spec = uSO > 0.0 && m.g > 0.25;
  if (uBent > 0.0 || spec) {
    float d0 = textureLod(tDepth, vUv, 0.0).r;
    if (d0 < 1.0) {
      vec3 P = soView(vUv);
      // the normal from the depth: on each axis the neighbour nearer in depth (as GTAO's, the SSR's)
      vec3 l = soView(vUv - vec2(uTexel.x, 0.0)), r = soView(vUv + vec2(uTexel.x, 0.0));
      vec3 b = soView(vUv - vec2(0.0, uTexel.y)), t = soView(vUv + vec2(0.0, uTexel.y));
      vec3 dx = abs(P.z - l.z) < abs(P.z - r.z) ? P - l : r - P;
      vec3 dy = abs(P.z - b.z) < abs(P.z - t.z) ? P - b : t - P;
      vec3 N = normalize(cross(dx, dy));
      vec3 V = normalize(-P);
      if (dot(N, V) < 0.0) N = -N;
      // (WP-FOG2) the bent normal: the diffuse by the sky through its cone, the specular by the cones' overlap
      vec3 B = N;
      if (uBent > 0.0) {
        B = soBent(texel.gb, V);
        fd = mix(1.0, mix(texel.r, soBentDiffuse(texel.r, dot(B, uUp), dot(N, uUp)), uBent), intensity);
        o = fd;
      }
      if (spec) {
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float rough = m.r, metal = clamp((m.g - 0.5) * 2.0, 0.0, 1.0);
        float so = soLagarde(NdotV, fd, rough);
        if (uBent > 0.0) so = mix(so, soCones(B, N, reflect(-V, N), fd, rough), uBent);
        sh = soShare(NdotV, rough, metal) * uSO;
        o = mix(fd, so, sh);
      }
    }
  }
  // (WP-FACELIGHT) the diffuse share given back by one more bounce, in the surface's colour: skin where marked (G 0.45), else grey
  vec3 o3 = vec3(o);
  if (uBounce > 0.0) {
    vec3 al = m.g > 0.3 && m.g < 0.48 ? vec3(${f(BOUNCE_RULES.skin[0])}, ${f(BOUNCE_RULES.skin[1])}, ${f(BOUNCE_RULES.skin[2])}) : vec3(${f(BOUNCE_RULES.albedo)});
    o3 += (mix(vec3(fd), soBounce(fd, al), uBounce) - fd) * (1.0 - sh);
  }
  gl_FragColor = vec4(o3, texel.a);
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
    uBent: { value: 0 },
    uUp: { value: new THREE.Vector3(0, 1, 0) },
    uBounce: { value: 0 },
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
export function soFrame(ao, { depth, mat, camera, width, height, strength, bent = 0, bounce = 0 }) {
  const U = ao?.blendMaterial?.uniforms;
  if (!U?.uSO) return;
  U.tDepth.value = depth ?? null;
  U.tMat.value = mat ?? null;
  U.uSO.value = depth && mat ? strength : 0;
  // (WP-FOG2: the bent normals where GTAO finds them: they need the depth, not the material output)
  if (U.uBent) U.uBent.value = depth && ao.userData?.bent ? bent : 0;
  // (WP-FACELIGHT: the multi-bounce; the skin's colour where the material output is drawn, else the grey albedo everywhere)
  if (U.uBounce) U.uBounce.value = bounce;
  if (camera) {
    U.uProjInv.value.copy(camera.projectionMatrixInverse);
    if (U.uUp) U.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
  }
  if (width && height) U.uTexel.value.set(1 / width, 1 / height);
}

/** The lines the bent normal adds to three's GTAO shader (WP-FOG2): see installBentNormals. */
export const BENT_PATCH = {
  // (before the slices: the sum)
  start: ['float ao = 0.0;', 'float ao = 0.0;\n\t\t\tvec3 bentSum = vec3(0.0);'],
  // (each slice: the bisector of its two horizons (their angles from the view ray, toward -sliceTangent and +sliceTangent),
  // weighted by the length of the normal's projection into the slice)
  slice: ['ao += occlusion;', `ao += occlusion;
				float bentG = 0.5 * (acos(clamp(cosHorizons.x, -1.0, 1.0)) - acos(clamp(cosHorizons.y, -1.0, 1.0)));
				float bentW = length(viewNormal - sliceBitangent * dot(viewNormal, sliceBitangent));
				bentSum += (cos(bentG) * viewDir - sin(bentG) * sliceTangent) * bentW;`],
  // (the output: the AO in red, the bent normal's two components in a frame round the view ray in green and blue)
  out: ['gl_FragColor = FRAGMENT_OUTPUT;', `#if PERSPECTIVE_CAMERA == 1
				vec3 bentV = normalize(-viewPos);
			#else
				vec3 bentV = vec3(0.0, 0.0, 1.0);
			#endif
			vec3 bentN = normalize(bentSum + viewNormal * 1e-4);
			vec3 bentA = normalize(cross(vec3(0.0, 1.0, 0.0), bentV));
			vec3 bentB = cross(bentV, bentA);
			gl_FragColor = vec4(ao, vec2(dot(bentN, bentA), dot(bentN, bentB)) * 0.5 + 0.5, 1.0);`],
};

/**
 * Three's GTAO made to find the bent normal too (once a pass; WP-FOG2): its shader patched (BENT_PATCH: the sum over the
 * slices, the output in green and blue beside the AO in red), its denoiser's luminance the AO alone (so the AO is denoised
 * as before and the bent normal with the same weights). → true where patched; false (nothing changed) where three's shader
 * is not the one expected.
 */
export function installBentNormals(ao) {
  const g = ao?.gtaoMaterial, pd = ao?.pdMaterial;
  if (!g || !pd) return false;
  if (ao.userData?.bent) return true;
  let fs = g.fragmentShader;
  for (const [from] of Object.values(BENT_PATCH)) if (typeof fs !== 'string' || fs.split(from).length !== 2) return false;
  for (const [from, to] of Object.values(BENT_PATCH)) fs = fs.replace(from, to);
  g.fragmentShader = fs;
  g.needsUpdate = true;
  pd.defines = { ...pd.defines, SAMPLE_LUMINANCE: 'a.r' };
  pd.needsUpdate = true;
  ao.userData = { ...(ao.userData ?? {}), bent: true };
  return true;
}
