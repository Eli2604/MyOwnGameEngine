import * as THREE from 'three';
import { GlassDrops, GLASS } from '../sim/glassDrops.js';
import { patchShader } from './shaderPatch.js';

// (0.8 mm a texel over the 0.4 m tile: a bead of 1–2 mm a few texels across, its round slope
// drawn, not one or two texels of clamped tilt that glittered like a crazed pane; mipmapped, so
// at a distance the beads come down to their mean: a faint wet sheen, not specks)
const RES = 512;

/**
 * Rain on the glass (PLAN2 C): one patch of beaded, running water (sim/glassDrops.js) driven by
 * the weather, drawn into a texture of the beads' slopes, that every pane wears repeated over
 * its face (car windows, window panes: wearRain(material)). The beads catch the light (their
 * slopes bend the surface's normal) and darken the pane a little where they sit.
 *
 * Where a car's wipers have just been (FEAT-356, sim/carWipers.js: its windscreen's and rear window's
 * cells' P.wipe, 1 just wiped .. 0 beaded again) the beads are left off: each material that wears the
 * rain has its own wipe mask (glassRain.js WIPE; off but for a car's own glass, setWipeMask), a
 * small texture of those cells over the pane's quad in the car's frame.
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

let blank = null;
/** Each material's wipe mask: { U (its uniforms), seen, tex }. */
const WIPE = new WeakMap();
/** The wipe mask's uniforms of a material that wears the rain (its own: off until setWipeMask). */
function wipeUniforms() {
  blank ??= new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  blank.needsUpdate = true;
  const v = () => ({ value: new THREE.Vector3() });
  return { uWipeOn: { value: 0 }, uWipeTex: { value: blank }, uWipeGrid: { value: new THREE.Vector4(1, 1, 1, 1) }, uWipeSize: { value: new THREE.Vector2(1, 1) }, uWsO: v(), uWsU: v(), uWsV: v(), uWsN: v(), uReO: v(), uReU: v(), uReV: v(), uReN: v() };
}

/**
 * Car c's wipe mask on its glass's material (FEAT-356): its windscreen's and rear window's cells' P.wipe (c.winter,
 * sim/carWipers.js) into the material's mask texture (the windscreen's rows, then the rear window's), their quads
 * (sim/carWinter.js W.geo, the car's frame) into its uniforms. Off where nothing has been wiped.
 */
export function setWipeMask(material, c) {
  const M = WIPE.get(material);
  if (!M) return;
  const U = M.U;
  const W = c?.winter, A = W?.panes?.ws, B = W?.panes?.rear;
  if (!A?.wipe || !W.geo) {
    U.uWipeOn.value = 0;
    return;
  }
  const key = A.version + 1e6 * (B?.version ?? 0);
  if (M.seen === key) return;
  M.seen = key;
  const nb = B?.wipe ? B.nv : 0;
  const wd = Math.max(A.nu, B?.wipe ? B.nu : 0), ht = A.nv + nb;
  let T = U.uWipeTex.value;
  if (T === blank || T.image.width !== wd || T.image.height !== ht) {
    T = new THREE.DataTexture(new Uint8Array(wd * ht * 4), wd, ht, THREE.RGBAFormat);
    T.magFilter = T.minFilter = THREE.LinearFilter;
    U.uWipeTex.value = T;
    M.tex?.dispose();
    M.tex = T;
  }
  const D = T.image.data;
  let any = 0;
  const put = (P, row0) => {
    for (let r = 0; r < P.nv; r++)
      for (let q = 0; q < P.nu; q++) {
        const v = P.wipe[q + P.nu * r];
        if (v > 0.01) any = 1;
        D[(q + wd * (row0 + r)) * 4] = Math.round(255 * Math.min(1, v));
      }
  };
  put(A, 0);
  if (nb) put(B, A.nv);
  T.needsUpdate = true;
  U.uWipeOn.value = any;
  U.uWipeGrid.value.set(A.nu, A.nv, nb ? B.nu : 1, nb || 1);
  U.uWipeSize.value.set(wd, ht);
  // (u = (p − o)·eu / |eu|², v likewise: the pane's parallelogram, as the sim's cells lie on it)
  const set = (O, Uu, Vv, N, g) => {
    if (!g) return;
    const l2 = (e) => e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1;
    O.value.set(...g.o);
    Uu.value.set(...g.eu).multiplyScalar(1 / l2(g.eu));
    Vv.value.set(...g.ev).multiplyScalar(1 / l2(g.ev));
    N.value.set(...g.n).normalize();
  };
  set(U.uWsO, U.uWsU, U.uWsV, U.uWsN, W.geo.ws);
  if (nb) set(U.uReO, U.uReU, U.uReV, U.uReN, W.geo.rear);
}

/** A material's wipe mask freed (its car gone). */
export function dropWipeMask(material) {
  WIPE.get(material)?.tex?.dispose();
  WIPE.delete(material);
}

/**
 * A glass material wears the rain: the beads over its faces in world space (upright faces: the
 * drops run down; a lying face: they sit), out of doors. Chains any shader patch it had.
 */
export function wearRain(material) {
  if (material.userData.rain) return material;
  material.userData.rain = true;
  WIPE.set(material, { U: wipeUniforms(), seen: -1, tex: null });
  texture();
  patchShader(material, 'glassRain:109', function (sh) {
    Object.assign(sh.uniforms, GLASS_RAIN.uniforms, WIPE.get(this)?.U ?? wipeUniforms());
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRW;\nvarying vec3 vRN;\nvarying vec3 vRO;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRN = normalize(mat3(modelMatrix) * objectNormal);\nvRO = transformed;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRW;
varying vec3 vRN;
varying vec3 vRO;
uniform sampler2D uRainTex, uWipeTex;
uniform float uRainOn, uRainSize, uWipeOn;
uniform vec4 uWipeGrid;
uniform vec2 uWipeSize;
uniform vec3 uWsO, uWsU, uWsV, uWsN, uReO, uReU, uReV, uReN;
float rainWater;
vec2 rainSl;
// (where a wiper has just been: 1 .. 0 as the rain beads it again; 0 off its panes)
float rainWiped() {
  if (uWipeOn < 0.5) return 0.0;
  vec3 d = vRO - uWsO;
  vec2 uv = vec2(dot(d, uWsU), dot(d, uWsV));
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > -0.05 && uv.y < 1.05 && abs(dot(d, uWsN)) < 0.06)
    return texture2D(uWipeTex, vec2(clamp(uv.x * uWipeGrid.x, 0.5, uWipeGrid.x - 0.5), clamp(uv.y * uWipeGrid.y, 0.5, uWipeGrid.y - 0.5)) / uWipeSize).r;
  d = vRO - uReO;
  uv = vec2(dot(d, uReU), dot(d, uReV));
  if (uWipeSize.y > uWipeGrid.y + 0.5 && uv.x > 0.0 && uv.x < 1.0 && uv.y > -0.05 && uv.y < 1.05 && abs(dot(d, uReN)) < 0.06)
    return texture2D(uWipeTex, vec2(clamp(uv.x * uWipeGrid.z, 0.5, uWipeGrid.z - 0.5), uWipeGrid.y + clamp(uv.y * uWipeGrid.w, 0.5, uWipeGrid.w - 0.5)) / uWipeSize).r;
  return 0.0;
}`,
      )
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
  // (behind a wiper's blade: wiped off, beading again)
  float wk = 1.0 - smoothstep(0.0, 0.9, rainWiped());
  rainWater = rt.b * wk;
  // (the tilt: a bead's own up close; under a texel the beads' mean, nearly flat)
  vec2 sl = (rt.rg - 0.5) * 2.0 * wk;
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
  });
  // (its program's key: the material's own and its patches', render/shaderPatch.js)
  material.needsUpdate = true;
  return material;
}
