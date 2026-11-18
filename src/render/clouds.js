import * as THREE from 'three';
import { cloudLayer, CLOUD_GLSL } from '../sim/clouds.js';

/**
 * The clouds as drawn (sim/clouds.js has the layer): in the sky (the dome's shader looks up
 * through the layer: render/sky.js) and their shadows on the world: every material that wears
 * addCloudShadow has the sun's direct light cut where the layer stands between it and the sun.
 */
export const CLOUD_UNIFORMS = {
  uCloudDrift: { value: new THREE.Vector2() },
  uCloudScale: { value: 900 },
  uCloudCover: { value: 0 },
  uCloudEdge: { value: 0.1 },
  uCloudOct: { value: 4 },
  uCloudBase: { value: 1200 },
  uCloudDark: { value: 0 },
  uCloudSun: { value: new THREE.Vector3(0, 1, 0) },
};

/** The layer for the weather now (t: the simulated time) and the sun's direction. */
export function updateClouds(weather, t, sunDir) {
  const L = cloudLayer(weather ?? {}, t);
  const U = CLOUD_UNIFORMS;
  U.uCloudDrift.value.set(L.drift[0] % 1e5, L.drift[1] % 1e5);
  U.uCloudScale.value = L.scale;
  U.uCloudCover.value = weather?.sky === false || !Number.isFinite(weather?.time) ? 0 : L.cover;
  U.uCloudEdge.value = L.edge;
  U.uCloudOct.value = L.octaves;
  U.uCloudBase.value = L.base;
  U.uCloudDark.value = L.dark;
  if (sunDir) U.uCloudSun.value.copy(sunDir);
  return L;
}

/** The clouds seen in the sky: the dome's colour along d, mixed with the layer it looks through. */
export const SKY_CLOUDS_GLSL = /* glsl */ `
${CLOUD_GLSL}
vec3 skyClouds(vec3 col, vec3 d, vec3 sunCol, vec3 horizon) {
  if (d.y <= 0.01 || uCloudCover <= 0.0) return col;
  float t = (uCloudBase - cameraPosition.y) / d.y;
  vec3 hit = cameraPosition + d * t;
  float den = cloudDensity(hit.xz);
  if (den <= 0.0) return col;
  // a second look a little toward the sun: thick where it stays dense (its shaded underside)
  float thick = cloudDensity(hit.xz + uCloudSun.xz * 120.0);
  float lit = 0.95 - uCloudDark * 0.6 - thick * (0.3 + 0.3 * uCloudDark);
  vec3 cc = mix(horizon * 1.1, mix(vec3(1.0), sunCol, 0.3), 0.7) * max(lit, 0.15);
  float c = max(dot(d, uCloudSun), 0.0);
  cc += sunCol * pow(c, 10.0) * 0.5 * (1.0 - thick); // (its silver lining towards the sun)
  // (far off they thin into the haze of the horizon)
  float fade = smoothstep(0.0, 0.1, d.y);
  return mix(col, cc, den * fade * 0.97);
}`;

/**
 * A material's direct sunlight cut by the clouds' shadow at its world point (a lit material:
 * MeshStandardMaterial and its kin). Call inside its onBeforeCompile, with its shader.
 */
export function addCloudShadow(shader) {
  if (shader.__cloud) return;
  shader.__cloud = true;
  Object.assign(shader.uniforms, CLOUD_UNIFORMS);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCloudW;')
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
{
  vec4 cw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  cw = instanceMatrix * cw;
  #endif
  vCloudW = (modelMatrix * cw).xyz;
}`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vCloudW;\n${CLOUD_GLSL}`)
    // (only the sun's and the moon's light, the directional lights: a lamp, a torch shine on under a cloud)
    .replace(
      '#include <lights_fragment_begin>',
      'float cloudCut = cloudSunAt(vCloudW);\n' +
        THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= cloudCut;'),
    )
    // (and the sky's light dimmer in a cloud's shadow: the bright cloud-free sky is behind it)
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= mix(1.0, 0.65, 1.0 - cloudCut);');
}
