import * as THREE from 'three';
import { GlassDrops, GLASS } from '../sim/glassDrops.js';

const RES = 128;

/**
 * Rain on the glass (PLAN2 C): one patch of beaded, running water (sim/glassDrops.js) driven by
 * the weather, drawn into a texture of the beads' slopes, that every pane wears repeated over
 * its face (car windows, window panes: wearRain(material)). The beads catch the light (their
 * slopes bend the surface's normal) and darken the pane a little where they sit.
 */
export const GLASS_RAIN = {
  field: new GlassDrops({ seed: 11 }),
  tex: null,
  uniforms: { uRainTex: { value: null }, uRainOn: { value: 0 }, uRainSize: { value: GLASS.size } },
  acc: 0,
  seen: -1,
};

function texture() {
  if (GLASS_RAIN.tex) return GLASS_RAIN.tex;
  const data = new Uint8Array(RES * RES * 4);
  const t = new THREE.DataTexture(data, RES, RES, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  GLASS_RAIN.tex = t;
  GLASS_RAIN.uniforms.uRainTex.value = t;
  return t;
}

/** The beads into the texture: R, G the slope (0.5 flat), B where water sits. */
function paint() {
  const t = texture();
  const D = t.image.data;
  for (let k = 0; k < D.length; k += 4) {
    D[k] = 128;
    D[k + 1] = 128;
    D[k + 2] = 0;
    D[k + 3] = 255;
  }
  const F = GLASS_RAIN.field;
  const px = F.size / RES;
  for (const d of F.drops) {
    const rp = d.r / px;
    if (rp < 0.35) continue;
    const cx = d.x / px, cy = d.y / px;
    const R = Math.ceil(rp);
    // (a running drop is drawn longer than wide: it is drawn out down the pane)
    const sy = d.run ? 1.4 : 1;
    for (let j = -Math.ceil(R * sy); j <= Math.ceil(R * sy); j++)
      for (let i = -R; i <= R; i++) {
        const u = (i + 0.5 - (cx % 1)) / rp, v = (j + 0.5 - (cy % 1)) / (rp * sy);
        const q = u * u + v * v;
        if (q >= 1) continue;
        const x = (((Math.floor(cx) + i) % RES) + RES) % RES, y = (((Math.floor(cy) + j) % RES) + RES) % RES;
        const o = (x + RES * y) * 4;
        const h = Math.sqrt(1 - q);
        D[o] = Math.max(0, Math.min(255, 128 + (u / (h + 0.25)) * 90));
        D[o + 1] = Math.max(0, Math.min(255, 128 + (v / (h + 0.25)) * 90));
        D[o + 2] = Math.max(D[o + 2], 120 + 135 * h);
      }
  }
  t.needsUpdate = true;
}

/**
 * The weather on the glass: rain (mm/h), the wind driving it against the panes; after the rain
 * the beads dry off (faster in sun and wind). A few times a second.
 */
export function updateGlassRain(dt, weather = {}) {
  const G = GLASS_RAIN;
  G.acc += dt;
  if (G.acc < 0.2) return;
  const step = Math.min(0.5, G.acc);
  G.acc = 0;
  const snow = (weather.ambient ?? 10) < 0.5;
  const rain = snow ? 0 : weather.rain ?? 0;
  const exposure = Math.min(0.8, 0.15 + 0.05 * (weather.windSpeed ?? 0));
  const dry = rain > 0 ? 0 : 1e-6 * (0.5 + (weather.sunshine ?? 0.5) + 0.1 * (weather.windSpeed ?? 0));
  if (rain <= 0 && !G.field.drops.length) {
    G.uniforms.uRainOn.value = 0;
    return;
  }
  G.field.step(step, rain, exposure, dry);
  G.uniforms.uRainOn.value = G.field.drops.length ? 1 : 0;
  paint();
}

/**
 * A glass material wears the rain: the beads over its faces in world space (upright faces: the
 * drops run down; a lying face: they sit), out of doors. Chains any shader patch it had.
 */
export function wearRain(material) {
  if (material.userData.rain) return material;
  material.userData.rain = true;
  texture();
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, GLASS_RAIN.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRW;\nvarying vec3 vRN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRW;\nvarying vec3 vRN;\nuniform sampler2D uRainTex;\nuniform float uRainOn, uRainSize;\nfloat rainWater;\nvec2 rainSl;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
rainWater = 0.0;
rainSl = vec2(0.0);
if (uRainOn > 0.5) {
  vec3 n = normalize(vRN);
  vec3 up = vec3(0.0, 1.0, 0.0);
  // (along the face: across, and down it)
  vec3 T = abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(cross(up, n));
  vec3 B = abs(n.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : normalize(cross(n, T));
  vec2 ruv = vec2(dot(vRW, T), -dot(vRW, B)) / uRainSize;
  vec4 rt = texture2D(uRainTex, ruv);
  rainWater = rt.b;
  vec2 sl = (rt.rg - 0.5) * 2.0 * rainWater;
  rainSl = sl;
  vec3 nw = normalize(n + T * sl.x * 0.9 - B * sl.y * 0.9);
  normal = normalize(mix(normal, (viewMatrix * vec4(nw, 0.0)).xyz * (gl_FrontFacing ? 1.0 : -1.0), step(0.01, rainWater)));
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        // (each bead a little lens of the bright sky over it: lighter on its top, a dark rim at its foot)
        '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.8, 0.84, 0.88) * (0.75 - 0.55 * rainSl.y), rainWater * 0.45);\ngl_FragColor.a = min(1.0, gl_FragColor.a + rainWater * 0.3);',
      );
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|rain-glass-v2';
  material.needsUpdate = true;
  return material;
}
