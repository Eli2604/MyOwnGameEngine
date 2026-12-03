import * as THREE from 'three';
import { GlassDrops, GLASS } from '../sim/glassDrops.js';

// (0.8 mm a texel over the 0.4 m tile: a bead of 1–2 mm a few texels across, its round slope
// drawn, not one or two texels of clamped tilt that glittered like a crazed pane; mipmapped, so
// at a distance the beads come down to their mean: a faint wet sheen, not specks)
const RES = 512;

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
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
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
        // (the cap's tilt, smooth from its top to its rim, 0.8 there: a bead's contact angle
        // ~70°, flatter than a half sphere; its water feathered over the rim's texel)
        D[o] = 128 + Math.round(u * 0.8 * 127);
        D[o + 1] = 128 + Math.round(v * 0.8 * 127);
        D[o + 2] = Math.max(D[o + 2], Math.round(255 * Math.min(1, (1 - q) * rp * 1.5) * (0.55 + 0.45 * h)));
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
  // (the tilt: a bead's own up close; under a texel the beads' mean, nearly flat)
  vec2 sl = (rt.rg - 0.5) * 2.0;
  rainSl = sl;
  vec3 nw = normalize(n * sqrt(max(0.1, 1.0 - dot(sl, sl))) + T * sl.x - B * sl.y);
  normal = normalize(mix(normal, (viewMatrix * vec4(nw, 0.0)).xyz * (gl_FrontFacing ? 1.0 : -1.0), smoothstep(0.0, 0.35, rainWater)));
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        // (each bead a little lens of the bright sky over it: a touch lighter on its top, darker at
        // its foot; clear water: a grey wash of 45% and a third more cover on every bead drew the
        // panes milky and crazed, as if smashed)
        '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.8, 0.84, 0.88) * (0.8 - 0.5 * rainSl.y), rainWater * 0.12);\ngl_FragColor.a = min(1.0, gl_FragColor.a + rainWater * 0.08);',
      );
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|rain-glass-v3';
  material.needsUpdate = true;
  return material;
}
