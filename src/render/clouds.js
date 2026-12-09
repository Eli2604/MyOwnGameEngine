import * as THREE from 'three';
import { alwaysDrawn } from './culling.js';
import { cloudLayer, cloudMap, CLOUD_GLSL, MAP_N, rainShaftParams, RAIN_SHAFT } from '../sim/clouds.js';

/**
 * The clouds as drawn (sim/clouds.js has the layer and its field):
 *
 *  - in the sky, by the quality (render/quality.js `clouds`):
 *      'flat'    the layer the dome's shader looks up through (render/sky.js): shaded from the
 *                field itself (a second look toward the light: the lit side bright, the far side
 *                and the thick of a cloud dark), its silver lining, its dark underside; four
 *                texture lookups a pixel. The lowest two levels, the environment map (the sky's
 *                image-based light, its clouds with it) and the water's mirror.
 *      'volume'  the layer as a volume (CloudRenderer): each pixel's ray marched through it
 *                (cloudSteps), the density from the field (domed tops over flat bases, the towers
 *                of a storm) worn away by a small tiled 3D noise, each step lit by the sun or the
 *                moon through the cloud toward it (cloudLight steps: self-shadowing), scattered
 *                forward (the silver lining), by the sky above and the ground below (dark
 *                undersides), and by lightning inside it. Marched at a share of the frame's
 *                resolution (cloudRes), each frame's rays set off at another depth and blended
 *                with the frames before (reprojected by the ray's direction: the clouds are far),
 *                and laid over the dome. With cloudShafts: the sun's light in the air under the
 *                broken cloud (its beams through the gaps).
 *  - their shadows on the world: every material that wears addCloudShadow has the sun's direct
 *    light cut where the layer stands between it and the sun (the same field: two lookups).
 */
const mapTex = new THREE.DataTexture(cloudMap(), MAP_N, MAP_N, THREE.RGBAFormat, THREE.UnsignedByteType);
mapTex.wrapS = mapTex.wrapT = THREE.RepeatWrapping;
mapTex.magFilter = mapTex.minFilter = THREE.LinearFilter;
mapTex.generateMipmaps = false;
mapTex.needsUpdate = true;

/** The field and the layer (the sky's and every shadowed material's). */
export const CLOUD_UNIFORMS = {
  uCloudMap: { value: mapTex },
  uCloudDrift: { value: new THREE.Vector2() },
  uCloudScale: { value: 900 },
  uCloudCover: { value: 0 },
  uCloudEdge: { value: 0.1 },
  uCloudSoft: { value: 0 },
  uCloudBase: { value: 1200 },
  uCloudDark: { value: 0 },
  uCloudSun: { value: new THREE.Vector3(0, 1, 0) },
  uCloudLift: { value: 0 }, // 1: the directional light is not the sun's but lightning's, under the clouds (render/view.js flashOn)
  // (the heaps merging as they grow: the big cells' field, how much of it; PLAN3 DE)
  uCloudScale2: { value: 1360 },
  uCloudMerge: { value: 0 },
};

/** The sky's own: the layer's depth, its light, the volume's picture. */
export const CLOUD_SKY_UNIFORMS = {
  uCloudThick: { value: 500 },
  uCloudHeap: { value: 1 },
  uCloudDens: { value: 0.03 },
  uCloudRange: { value: 8000 },
  uCloudLightDir: { value: new THREE.Vector3(0, 1, 0) }, // the sun, by night the moon
  // (the way the cloud's own shadow is looked for: the light's, but never flatter than ~17° up: a
  // few steps along a level line through the layer found a cloud or none by chance: blocks of shade)
  uCloudMarchDir: { value: new THREE.Vector3(0, 1, 0) },
  uCloudLight: { value: new THREE.Color(1, 1, 1) },
  uCloudAmbTop: { value: new THREE.Color(0.4, 0.5, 0.7) }, // the sky's light on their tops
  uCloudAmbBot: { value: new THREE.Color(0.2, 0.22, 0.25) }, // the ground's on their undersides
  uCloudHaze: { value: new THREE.Color(0.6, 0.7, 0.8) }, // far off they fade into the horizon's
  uCloudGlow: { value: new THREE.Color(0, 0, 0) }, // the low sun on their undersides (sunrise, sunset)
  uCloudFlash: { value: new THREE.Vector4(0, 1500, 0, 0) }, // lightning inside: where, how bright
  uCloudTex: { value: null },
  uCloudVol: { value: 0 },
  uCloudInvRes: { value: new THREE.Vector2(1, 1) },
  uCloudTexel: { value: new THREE.Vector2(0, 0) }, // the volume's picture's texel (1 / its size): the dome reads it through a small tent
  // the rain shafts under the base (PLAN3 DE; sim/clouds.js rainShaftParams): strength, the level
  // it rains over, its reach below the base (m), its fade (m); their lean downwind (m per m fallen)
  uRainShaft: { value: new THREE.Vector4(0, 0, 0, 0) },
  uRainLean: { value: new THREE.Vector2(0, 0) },
};

/**
 * The layer for the weather now (t: the simulated time), the sun's direction, and the clouds' life
 * (sim/clouds.js stepCloudLife: grown as far as they have; none: as the weather makes them).
 */
export function updateClouds(weather, t, sunDir, life = null) {
  const L = cloudLayer(weather ?? {}, t, life);
  const U = CLOUD_UNIFORMS, S = CLOUD_SKY_UNIFORMS;
  U.uCloudDrift.value.set(L.drift[0] % 1e5, L.drift[1] % 1e5);
  U.uCloudScale.value = L.scale;
  U.uCloudScale2.value = L.scale2;
  U.uCloudMerge.value = L.merge;
  const R = rainShaftParams(L);
  S.uRainShaft.value.set(R[0], R[1], R[2], R[3]);
  S.uRainLean.value.set(L.lean[0], L.lean[1]);
  U.uCloudCover.value = weather?.sky === false || !Number.isFinite(weather?.time) ? 0 : L.cover;
  U.uCloudEdge.value = L.edge;
  U.uCloudSoft.value = L.soft;
  U.uCloudBase.value = L.base;
  U.uCloudDark.value = L.dark;
  S.uCloudThick.value = L.thick;
  S.uCloudHeap.value = L.heap;
  S.uCloudDens.value = L.dens;
  if (sunDir) U.uCloudSun.value.copy(sunDir);
  return L;
}

/**
 * The clouds' light (render/view.js applySky): from where (the sun; by night the moon), its
 * colour and strength above the clouds (not the ground's, which the clouds have already cut), the
 * sky's zenith and horizon as they are now (their light on the tops, the haze they fade into).
 */
export function setCloudLight(dir, light, zenith, horizon, low = 0) {
  const S = CLOUD_SKY_UNIFORMS;
  // (low: 0 the sun high .. 1 on the horizon: its light then comes up under the clouds, round the
  // Earth's curve, which the layer's own march, lit from 2° up at the least, does not see)
  S.uCloudGlow.value.copy(light).multiplyScalar(0.12 * low);
  S.uCloudLightDir.value.set(dir[0], Math.max(0.04, dir[1]), dir[2]).normalize();
  // With the sun low (low → 1) it goes toward the sun and a little down: the light then comes up
  // from under the horizon onto the undersides and the sunward edges (orange, pink), the bodies
  // and the far sides left in their own shade (grey).
  const flat = Math.hypot(dir[0], dir[2]) || 1e-6;
  const up = Math.max(dir[1], 0.3 * flat);
  S.uCloudMarchDir.value.set(dir[0], up + (-0.22 * flat - up) * low, dir[2]).normalize();
  S.uCloudLight.value.copy(light);
  S.uCloudAmbTop.value.copy(zenith).lerp(horizon, 0.45).multiplyScalar(0.85);
  // (the ground's light under them: dim and grey)
  const g = 0.3 * horizon.r + 0.59 * horizon.g + 0.11 * horizon.b;
  S.uCloudAmbBot.value.setRGB(g, g, g).lerp(horizon, 0.35).multiplyScalar(0.42);
  S.uCloudHaze.value.copy(horizon).lerp(zenith, 0.35);
}

/** Lightning inside the clouds: at p (the world's metres), k its strength (0 none; capped: render/lightningFlash.js). */
export function setCloudFlash(p, k) {
  const F = CLOUD_SKY_UNIFORMS.uCloudFlash.value;
  if (p) F.set(p[0], p[1], p[2], k);
  else F.w = k;
}

const SKY_UNIFORM_GLSL = /* glsl */ `
uniform float uCloudThick, uCloudHeap, uCloudDens, uCloudRange;
uniform vec3 uCloudLightDir, uCloudMarchDir, uCloudLight, uCloudAmbTop, uCloudAmbBot, uCloudHaze, uCloudGlow;
uniform vec4 uCloudFlash;
// lightning inside the cloud, seen from a point of it
vec3 cloudFlashAt(vec3 p) {
  vec3 fd = p - uCloudFlash.xyz;
  // (a glow round where it is, a few hundred metres across: the cloud's forms lit from inside, not the whole sky)
  float r2 = dot(fd, fd) * 1.2e-5;
  return vec3(0.72, 0.8, 1.0) * (uCloudFlash.w / (1.0 + r2 * r2));
}
// the rain shafts (PLAN3 DE; sim/clouds.js rainShaftAt): how thick the rain is over xz, \`below\` m
// under the base: under the cores, leaning downwind, short of the ground in dry air (virga)
uniform vec4 uRainShaft;
uniform vec2 uRainLean;
float rainShaft(vec2 xz, float below) {
  if (below <= 0.0 || below > uRainShaft.z) return 0.0;
  float f = cloudField(xz - uRainLean * below) - uRainShaft.y;
  float fade = uRainShaft.w > 0.0 ? min(1.0, (uRainShaft.z - below) / uRainShaft.w) : 1.0;
  return uRainShaft.x * smoothstep(0.0, ${RAIN_SHAFT.soft.toFixed(3)}, f) * fade;
}
// the rain along a ray (o + d t, t0..t1, n steps, jittered by jit): its light (premultiplied) and
// how much it hides behind it. Grey, darker than the sky behind it: lit by the ground's light and a
// little of the sky's (the cloud over it shades it), by lightning; fading into the haze far off. The layer bends down to the
// horizon with the volume's curve (RE 90 km): its base is lower far off.
vec4 rainAlong(vec3 o, vec3 d, float t0, float t1, int n, float jit) {
  vec4 acc = vec4(0.0);
  if (uRainShaft.x <= 0.0 || t1 <= t0 || n <= 0) return acc;
  float dt = (t1 - t0) / float(n);
  vec3 rc = (mix(uCloudAmbBot, uCloudAmbTop, 0.25) * 0.85 + uCloudLight * 0.03) * (1.0 - 0.4 * uCloudDark);
  for (int i = 0; i < n; i++) {
    float t = t0 + (float(i) + jit) * dt;
    vec3 p = o + d * t;
    float below = uCloudBase - p.y - t * t * ${(1 / 180000).toExponential(4)};
    if (below <= 0.0 && d.y > 0.0) break;
    float s = rainShaft(p.xz, below);
    if (s <= 0.0) continue;
    float a = 1.0 - exp(-s * ${RAIN_SHAFT.opacity.toExponential(3)} * dt);
    vec3 c = mix(uCloudHaze, rc + cloudFlashAt(p) * 0.3, exp(-t / uCloudRange));
    acc.rgb += (1.0 - acc.a) * a * c;
    acc.a += (1.0 - acc.a) * a;
  }
  return acc;
}`;

/** The clouds seen in the sky: the dome's colour along d, the volume's picture over it or the flat layer. */
export const SKY_CLOUDS_GLSL = /* glsl */ `
${CLOUD_GLSL}
${SKY_UNIFORM_GLSL}
uniform sampler2D uCloudTex;
uniform float uCloudVol;
uniform vec2 uCloudInvRes, uCloudTexel;
vec3 flatCloud(vec3 col, vec3 d, float t);
vec3 skyClouds(vec3 col, vec3 d) {
  if (uCloudCover <= 0.0) return col;
  if (uCloudVol > 0.5) {
    // (four bilinear taps half a texel round: a tent over the low-resolution picture, its grain
    // averaged where one tap stretched each texel's jitter over 3–4 pixels as a stipple)
    vec2 uv = gl_FragCoord.xy * uCloudInvRes;
    vec2 o = uCloudTexel * 0.75;
    vec4 c = 0.25 * (texture2D(uCloudTex, uv + vec2(-o.x, -o.y)) + texture2D(uCloudTex, uv + vec2(o.x, -o.y)) + texture2D(uCloudTex, uv + vec2(-o.x, o.y)) + texture2D(uCloudTex, uv + vec2(o.x, o.y)));
    return col * (1.0 - c.a) + c.rgb;
  }
  float rise = uCloudBase - cameraPosition.y;
  if (d.y <= 0.0 || rise <= 0.0) return col;
  // (the layer bent down to the horizon, as the Earth's curve does)
  float t = rise / (d.y + 0.045);
  col = flatCloud(col, d, t);
  // the rain shafts under it, in front of it (PLAN3 DE): three looks along the way to it
  vec4 rain = rainAlong(cameraPosition, d, 0.0, min(t, uCloudRange), 3, 0.5);
  return col * (1.0 - rain.a) + rain.rgb;
}
// the flat layer seen along d, t m off (its hit)
vec3 flatCloud(vec3 col, vec3 d, float t) {
  vec2 hit = cameraPosition.xz + d.xz * t;
  float den = cloudDensity(hit);
  if (den <= 0.0) return col;
  // a second look toward the light: thick there, this side is in the cloud's own shadow
  float sh = cloudDensity(hit + uCloudMarchDir.xz / uCloudMarchDir.y * uCloudThick * 0.35);
  float od = (den * 0.6 + sh * 1.4) * (1.0 + uCloudDark);
  float mu = max(dot(d, uCloudLightDir), 0.0);
  // (straight through a thin edge toward the light: its silver lining)
  float lt = exp(-od) * (0.7 + 2.5 * pow(mu, 8.0)) + 0.3 * exp(-od * 0.22);
  // (from below it is the underside that is seen: the thicker the darker)
  vec3 cc = (uCloudLight * lt + mix(uCloudAmbTop, uCloudAmbBot, den * 0.8) + uCloudGlow * (0.35 + 0.65 * mu)) * (1.0 - 0.55 * uCloudDark);
  cc += cloudFlashAt(vec3(hit.x, uCloudBase + uCloudThick * 0.3, hit.y)) * den;
  cc = mix(uCloudHaze, cc, exp(-t / uCloudRange));
  float a = (1.0 - exp(-den * 3.5)) * smoothstep(0.0, 0.06, d.y) * (1.0 - smoothstep(0.75, 1.0, t / uCloudRange));
  return mix(col, cc, a);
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

/** The small 3D noise the volume's edges are worn away by: NOISE_N a side, tiled; cells' distances (billows), two sizes. */
export const NOISE_N = 32;
export function cloudNoise() {
  const n = NOISE_N;
  const out = new Uint8Array(n * n * n);
  const fract = (x) => x - Math.floor(x);
  const h3 = (x, y, z, s) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453);
  // the distance to the nearest of the points scattered one to a cell, the cells wrapping
  const worley = (x, y, z, cells) => {
    const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
    let best = 9;
    for (let k = -1; k <= 1; k++)
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const X = cx + i, Y = cy + j, Z = cz + k;
          const wx = ((X % cells) + cells) % cells, wy = ((Y % cells) + cells) % cells, wz = ((Z % cells) + cells) % cells;
          const dx = X + h3(wx, wy, wz, 1) - x, dy = Y + h3(wx, wy, wz, 2) - y, dz = Z + h3(wx, wy, wz, 3) - z;
          best = Math.min(best, dx * dx + dy * dy + dz * dz);
        }
    return Math.min(1, Math.sqrt(best));
  };
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = x / n, v = y / n, w = z / n;
        const d = 0.65 * worley(u * 3, v * 3, w * 3, 3) + 0.35 * worley(u * 7, v * 7, w * 7, 7);
        out[x + n * (y + n * z)] = Math.round(255 * Math.max(0, Math.min(1, d * 1.25)));
      }
  return out;
}

/**
 * How the volume's tiled noise wears and mottles the cloud (VOL_FRAG cloudErode): the two lookups'
 * scales (× the field's detail: the noise's tile is ~1.7 × the layer's scale), the second turned by
 * `turn` (a rotation, column-major as GLSL reads it) so the two tilings never line up. One lookup
 * at one scale printed the tile's cells as they are: under a closed deck (the office film's storm,
 * looked up at past the helicopter) the whole underside a regular honeycomb, whatever the steps and
 * the jitter. mottle: a nimbus's body lit by (a + b × (1 − billow)) of the sky's light (it was
 * 0.35 + 1.5 ×: the noise's cells at several times the contrast of the cloud round them).
 */
export const CLOUD_ERODE = {
  scales: [3.7, 2.17],
  turn: [0.788, 0.0, -0.616, 0.193, 0.95, 0.247, 0.585, -0.313, 0.748],
  mottle: [0.65, 0.7],
};
/**
 * The march's jitter kept small where it changes what is seen (VOL_FRAG): entry, the short steps
 * every ray sets off with (a quarter of the long one each); light: the first step toward the
 * light, (a + b × jitter) × a tenth of the layer's depth.
 */
export const CLOUD_MARCH = { entry: 5, light: [0.7, 0.6] };

/**
 * The march's jitter: blue noise (BLUE_N a side, tiled over the picture: no lattice, its grain fine
 * and even), turned each frame by the golden ratio and shifted (a new pattern every frame whose
 * average over a few frames is flat). The interleaved gradient noise before it had a lattice ~15
 * pixels across: where the frames before were not there to blend with (the picture's edge as the
 * camera turns: the office film's band at the right edge, behind the helicopter) it showed as
 * a hexagonal dotted band, and over the whole sky as a stipple when the frames were slow.
 * Made once (void and cluster, Ulichney: each next rank in the largest void of the ones before).
 */
export const BLUE_N = 48;
export function blueNoise(n = BLUE_N, seed = 7) {
  const N = n * n;
  const energy = new Float32Array(N);
  const rank = new Int32Array(N).fill(-1);
  const R = 6, s2 = 2 * 1.9 * 1.9;
  const ker = [];
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) ker.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / s2)]);
  let st = seed >>> 0;
  const rnd = () => ((st = (Math.imul(st, 1664525) + 1013904223) >>> 0) / 4294967296);
  const tie = new Float32Array(N);
  for (let i = 0; i < N; i++) tie[i] = rnd() * 1e-4;
  for (let k = 0; k < N; k++) {
    let best = -1, be = Infinity;
    for (let i = 0; i < N; i++) {
      if (rank[i] >= 0) continue;
      const e = energy[i] + tie[i];
      if (e < be) (be = e), (best = i);
    }
    rank[best] = k;
    const x = best % n, y = (best / n) | 0;
    for (const [dx, dy, w] of ker) energy[((y + dy + n) % n) * n + ((x + dx + n) % n)] += w;
  }
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) out[i] = Math.floor((rank[i] / N) * 256);
  return out;
}
/**
 * The share of the frames before kept, held at low frame rates (CLOUD_HOLD) while the light stays
 * as it was: at 2 frames a second cloudBlend alone kept a fifth of the last frame, too little to
 * hide one frame's grain. When the light changes (the sun's colour or direction on them, a
 * conjured night) it follows at once, by the time alone.
 */
export const CLOUD_HOLD = 0.75;
export function cloudHold(dt, flash = false, lightChanged = false) {
  const b = cloudBlend(dt, flash);
  return flash || lightChanged ? b : Math.max(b, CLOUD_HOLD);
}
const glf = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const VOL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// (the loops' bounds are uniforms: the compiler cannot count them out, so it writes each body once
// (see render/lightLoops.js); a constant bound was unrolled on D3D, steps × light steps deep)
const VOL_FRAG = /* glsl */ `
precision highp sampler3D;
${CLOUD_GLSL}
${SKY_UNIFORM_GLSL}
uniform highp sampler3D uCloudNoise;
uniform sampler2D uHistory, uBlue;
uniform mat4 uCamWorld, uPrevVP;
uniform vec2 uTan;
uniform vec3 uCamPos;
uniform float uFrame, uBlend, uEdgeKeep;
uniform int uSteps, uLightSteps, uShaftSteps, uRainSteps;
varying vec2 vUv;
// (the layer follows a curve tighter than the Earth's: it meets the horizon within its range)
const float RE = 90000.0;
float heightIn(vec3 p) {
  return (length(vec3(p.x - uCamPos.x, p.y + RE, p.z - uCamPos.z)) - RE - uCloudBase) / uCloudThick;
}
// the cloud's body at a point, h its height in the layer (0 the base .. 1), billow: the 3D noise
// there (1 at the middle of one of its round cells, 0.45 where it is not looked up). One smooth
// function, the cloud where it is over 0: the field (how deep in the cloud the point is, seen
// from above), the billows added to it (more of them higher up: the heaped, cauliflower top; none
// of the flat-topped slabs with upright walls that a height cut through the field alone gave),
// less what the height costs, more than in step with it (a dome over the thick of the cloud; uCloudHeap: a
// heap's, little for a sheet), all of it under the base (flat) and at the layer's ceiling. Its
// edge soft over a breadth of the field (wisps), not a wall.
const mat3 ERODE_TURN = mat3(${CLOUD_ERODE.turn.map(glf).join(', ')});
// the skin's wear: the tiled noise twice, turned and scaled apart, averaged (CLOUD_ERODE)
float cloudErode(vec3 np) {
  return 0.5 * (texture(uCloudNoise, np * ${glf(CLOUD_ERODE.scales[0])}).r + texture(uCloudNoise, ERODE_TURN * np * ${glf(CLOUD_ERODE.scales[1])} + vec3(0.37, 0.11, 0.73)).r);
}
float shapeAt(vec3 p, float h, float billow) {
  if (h <= 0.0 || h >= 1.0) return 0.0;
  float f = cloudField(p.xz) + (billow - 0.45) * (0.1 + 0.4 * uCloudHeap) * (0.35 + h)
    - uCloudHeap * (0.4 * h + 0.5 * h * h) - 0.7 * (1.0 - smoothstep(0.0, 0.06, h)) - 0.7 * smoothstep(0.82, 1.0, h);
  return clamp(f / (2.0 * uCloudEdge), 0.0, 1.0);
}
void main() {
  // (the ray from the view's opening, not a point of the far plane unprojected: with the scene's
  // camera (near 0.1 m, far kilometres) that lost the direction's last digits: the clouds in blocks)
  vec3 rd = normalize(mat3(uCamWorld) * vec3((vUv * 2.0 - 1.0) * uTan, -1.0));
  vec3 col = vec3(0.0);
  float T = 1.0;
  // (another pattern each frame, not the same one shifted: what is left after the blend is fine grain, not lines)
  // (blue noise, its tile shifted and its values turned by the golden ratio each frame: CLOUD_MARCH, blueNoise)
  vec2 bo = floor(fract(vec2(0.7548777, 0.5698403) * uFrame) * ${BLUE_N}.0);
  float jit = fract(texture2D(uBlue, (gl_FragCoord.xy + bo + 0.5) / ${BLUE_N}.0).r + 0.6180340 * uFrame);
  // where the ray is inside the layer (two spheres round a centre far below the eye)
  float camR = uCamPos.y + RE, r1 = RE + uCloudBase, r2 = r1 + uCloudThick;
  float b = camR * rd.y;
  float d1 = b * b - camR * camR + r1 * r1, d2 = b * b - camR * camR + r2 * r2;
  float t0 = 0.0, t1 = -1.0;
  if (camR < r1) {
    t0 = -b + sqrt(max(d1, 0.0));
    t1 = -b + sqrt(max(d2, 0.0));
  } else if (camR < r2) t1 = d1 > 0.0 && b < 0.0 ? -b - sqrt(d1) : -b + sqrt(max(d2, 0.0));
  else if (d2 > 0.0 && b < 0.0) {
    t0 = -b - sqrt(d2);
    t1 = d1 > 0.0 ? -b - sqrt(d1) : -b + sqrt(d2);
  }
  float enter = t0;
  t1 = min(t1, uCloudRange);
  // the rain shafts under the base (PLAN3 DE), in front of the cloud: from the eye to where the ray
  // enters the layer (uRainSteps of them, jittered as the march is)
  vec4 rain = camR < r1 && uRainSteps > 0 ? rainAlong(uCamPos, rd, 0.0, min(t0, uCloudRange), uRainSteps, jit) : vec4(0.0);
  if (t1 > t0 && uCloudCover > 0.0) {
    // Long steps through the clear air; one that lands in a cloud is taken back and gone over
    // again in short ones (a quarter), on through the cloud and a little past it. A low ray is
    // kilometres in the layer: with even steps, each longer than a cloud is wide, the far clouds
    // came out as slabs and upright streaks (where a step happened to fall), however blended.
    // It sets off in short steps (CLOUD_MARCH.entry of them): the first long one, its length
    // jittered, put one ray's first look a few metres into a closed deck's base and its neighbour's
    // hundreds (a storm's layer is kilometres thick: steps of ~300 m), so each pixel came out lit or
    // dark by its jitter; the jitter's pattern (interleaved gradient noise, a lattice ~15 pixels
    // across) then showed as a honeycomb over the whole underside, the slower the frames the less
    // the blend with the frames before hid it.
    float len = t1 - t0;
    float big = len / (0.6 * float(uSteps)), stp = big * 0.25, t = t0 - stp * (1.0 - jit), fine = ${glf(CLOUD_MARCH.entry)};
    float mu = dot(rd, uCloudLightDir);
    vec3 glow = uCloudGlow * (0.35 + 0.65 * max(mu, 0.0));
    // (light scattered mostly on the way it was going: bright toward the sun through a thin edge)
    float ph = 0.7 + 0.3 * 0.51 / pow(1.49 - 1.4 * mu, 1.5);
    float detail = 1.0 / (uCloudScale * 1.7);
    for (int i = 0; i < uSteps; i++) {
      t += stp;
      if (t > t1) break;
      float dt = stp;
      vec3 p = uCamPos + rd * t;
      float h = heightIn(p);
      vec3 np = vec3(p.x + uCloudDrift.x, p.y, p.z + uCloudDrift.y) * detail;
      float bulge = 0.45, s = 0.0;
      if (h > 0.0 && h < 1.0) {
        bulge = 1.0 - texture(uCloudNoise, np).r;
        s = shapeAt(p, h, bulge);
      }
      if (s <= 0.0) {
        fine -= 1.0;
        if (fine <= 0.0) stp = big;
        continue;
      }
      if (stp == big) {
        t -= big;
        stp = big * 0.25;
        fine = 5.0;
        continue;
      }
      fine = 5.0;
      // (its skin worn away by the same noise, finer: at the edges only, the body left whole;
      // thinner low down, denser toward the top, as a heap of cloud is)
      float den = clamp(s - cloudErode(np) * 0.45 * (1.0 - s), 0.0, 1.0) * (0.55 + 0.6 * h);
      if (den <= 0.0) continue;
      // through the cloud toward the light: its own shadow
      // (its first step another length for each ray and frame: a few fixed steps laid the cloud's
      // outline over itself as hard-edged copies; from 0.4 to 1.4 × it lit a thick deck's
      // neighbouring pixels by up to three times apart: the jitter's lattice in the light)
      float od = 0.0, st = uCloudThick * 0.1 * (${glf(CLOUD_MARCH.light[0])} + ${glf(CLOUD_MARCH.light[1])} * jit);
      vec3 q = p;
      for (int j = 0; j < uLightSteps; j++) {
        q += uCloudMarchDir * st;
        od += shapeAt(q, heightIn(q), 0.45) * st;
        st *= 1.7;
      }
      od *= uCloudDens;
      // (and the light that has been scattered about inside it: it dies off far more slowly)
      float lt = exp(-od) * ph + 0.3 * exp(-od * 0.22);
      // (a dark cloud's body is not even: lighter where it is thin, mottled under a nimbus)
      vec3 S = (uCloudLight * lt + mix(uCloudAmbBot, uCloudAmbTop, h) * mix(1.0, ${glf(CLOUD_ERODE.mottle[0])} + ${glf(CLOUD_ERODE.mottle[1])} * (1.0 - bulge), uCloudDark) + glow * (1.0 - h) * (1.0 - h) * (0.35 + 0.65 * exp(-od * 0.5))) * (1.0 - 0.55 * uCloudDark) + cloudFlashAt(p);
      float a = 1.0 - exp(-den * uCloudDens * dt);
      col += T * a * mix(uCloudHaze, S, exp(-t / uCloudRange));
      T *= 1.0 - a;
      if (T < 0.03) break;
    }
    // (the layer ends at its range: faded out before it)
    float fade = 1.0 - smoothstep(0.75, 1.0, t0 / uCloudRange);
    col *= fade;
    T = mix(1.0, T, fade);
  }
  col = rain.rgb + (1.0 - rain.a) * col;
  T *= 1.0 - rain.a;
  // the sun's light in the air under a broken sky: bright where the way to the sun is clear,
  // dim in a cloud's shadow (its beams); none under a clear sky or a closed one
  if (uShaftSteps > 0 && uCloudSun.y > 0.02) {
    float len = min(enter > 0.0 ? enter : 3000.0, 3000.0), sum = 0.0;
    for (int i = 0; i < uShaftSteps; i++) sum += cloudSunAt(uCamPos + rd * ((float(i) + jit) * len / float(uShaftSteps)));
    float mu = dot(rd, uCloudSun);
    float toward = min(0.36 / pow(1.64 - 1.6 * mu, 1.5), 10.0);
    col += uCloudLight * (0.05 * toward * (sum / float(uShaftSteps)) * (len / 3000.0) * 4.0 * uCloudCover * (1.0 - uCloudCover));
  }
  vec4 cur = vec4(col, 1.0 - T);
  // the frames before, where this ray's direction was in them
  vec4 pc = uPrevVP * vec4(rd, 0.0);
  vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
  // (at the picture's edge, where this direction was just outside the last frame, the nearest of
  // it kept for a share: the clouds are far, the edge's texels a fraction of a degree off; no band
  // of raw jitter as the camera turns)
  bool inside = puv.x > 0.0 && puv.x < 1.0 && puv.y > 0.0 && puv.y < 1.0;
  float keep = pc.w > 0.0 ? (inside ? uBlend : uBlend * uEdgeKeep) : 0.0;
  gl_FragColor = mix(cur, texture2D(uHistory, clamp(puv, vec2(0.001), vec2(0.999))), keep);
}`;

/** The share of the frames before kept in the volume's picture, dt s after the last one (flash: lightning now). */
export function cloudBlend(dt, flash = false) {
  return Math.pow(flash ? 0.6 : 0.9, Math.max(0, dt) * 30);
}

/** What the quality's preset asks of the clouds (render/quality.js), with its defaults. */
export function cloudTier(P = {}) {
  const volume = P.clouds === 'volume';
  return {
    volume,
    steps: volume ? Math.max(4, Math.min(64, P.cloudSteps ?? 12)) : 0,
    light: volume ? Math.max(1, Math.min(8, P.cloudLight ?? 2)) : 0,
    res: volume ? Math.max(0.1, Math.min(1, P.cloudRes ?? 0.25)) : 0,
    range: Math.max(2000, P.cloudRange ?? 8000),
    shafts: volume ? Math.max(0, Math.min(16, P.cloudShafts ?? 0)) : 0,
    rain: volume ? Math.max(0, Math.min(24, P.cloudRain ?? 6)) : 0, // (the rain shafts' steps, PLAN3 DE)
  };
}

/**
 * The clouds as a volume: marched each frame into a small target the sky's dome then reads
 * (render/sky.js). Its program is compiled in the background (the flat layer drawn till it is in).
 *
 *   configure(preset)        the quality's settings (no compile: the loops' bounds are uniforms)
 *   render(camera, w, h)     march for this camera, the frame w × h pixels; true (and .ok): the
 *                            picture is there for the dome's draw with that camera (render/sky.js
 *                            SkyRenderer.useClouds); else the flat layer
 */
export class CloudRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    this.tier = cloudTier();
    this.frame = 0;
    this.ready = false;
    this.targets = null;
    this.prevVP = new THREE.Matrix4();
    this.uniforms = {
      ...CLOUD_UNIFORMS,
      ...CLOUD_SKY_UNIFORMS,
      uCloudNoise: { value: null },
      uHistory: { value: null },
      uTan: { value: new THREE.Vector2(1, 1) }, // the tangents of half the view's opening (x, y)
      uCamWorld: { value: new THREE.Matrix4() },
      uPrevVP: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uFrame: { value: 0 },
      uBlend: { value: 0 },
      uEdgeKeep: { value: 0.75 },
      uBlue: { value: null },
      uSteps: { value: 12 },
      uLightSteps: { value: 2 },
      uShaftSteps: { value: 0 },
      uRainSteps: { value: 6 },
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VOL_VERT, fragmentShader: VOL_FRAG, depthTest: false, depthWrite: false });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    alwaysDrawn(this.quad, 'a full-screen pass');
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  configure(P) {
    this.tier = cloudTier(P);
    const U = this.uniforms;
    U.uSteps.value = this.tier.steps;
    U.uLightSteps.value = this.tier.light;
    U.uShaftSteps.value = this.tier.shafts;
    U.uRainSteps.value = this.tier.rain;
    CLOUD_SKY_UNIFORMS.uCloudRange.value = this.tier.range;
    this.fresh = true;
  }

  // the targets (two: this frame's and the one before) at the size asked; the noise; the program's compile begun
  prepare(w, h) {
    const R = this.renderer;
    if (!this.uniforms.uBlue.value) {
      const b = new THREE.DataTexture(blueNoise(), BLUE_N, BLUE_N, THREE.RedFormat, THREE.UnsignedByteType);
      b.wrapS = b.wrapT = THREE.RepeatWrapping;
      b.magFilter = b.minFilter = THREE.NearestFilter;
      b.generateMipmaps = false;
      b.unpackAlignment = 1;
      b.needsUpdate = true;
      this.uniforms.uBlue.value = b;
    }
    if (!this.uniforms.uCloudNoise.value) {
      const t = new THREE.Data3DTexture(cloudNoise(), NOISE_N, NOISE_N, NOISE_N);
      t.format = THREE.RedFormat;
      t.type = THREE.UnsignedByteType;
      t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      this.uniforms.uCloudNoise.value = t;
    }
    if (!this.targets || this.targets[0].width !== w || this.targets[0].height !== h) {
      this.targets?.forEach((t) => t.dispose());
      const make = () => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      this.targets = [make(), make()];
      this.fresh = true;
    }
    if (!this.compiling) {
      // (started here, finished by the driver on its own threads where it can: KHR_parallel_shader_compile)
      this.compiling = true;
      const was = R.getRenderTarget();
      R.setRenderTarget(this.targets[0]);
      try {
        R.compile(this.scene, this.cam);
      } catch {
        // (compiled when first drawn, then)
      }
      R.setRenderTarget(was);
    }
    if (!this.ready) {
      let prog = null;
      try {
        prog = R.properties.get(this.material).currentProgram;
      } catch {
        prog = null;
      }
      this.ready = !prog || !prog.isReady || prog.isReady();
    }
    return this.ready;
  }

  render(camera, w, h) {
    const S = CLOUD_SKY_UNIFORMS;
    const T = this.tier;
    this.ok = false;
    if (!T.volume || !(CLOUD_UNIFORMS.uCloudCover.value > 0)) {
      this.fresh = true;
      return false;
    }
    const cw = Math.max(16, Math.round(w * T.res)), ch = Math.max(16, Math.round(h * T.res));
    if (!this.prepare(cw, ch)) return false;
    const R = this.renderer;
    const U = this.uniforms;
    const [dst, src] = this.frame % 2 ? [this.targets[1], this.targets[0]] : [this.targets[0], this.targets[1]];
    U.uHistory.value = src.texture;
    U.uTan.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]);
    U.uCamWorld.value.copy(camera.matrixWorld);
    U.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    U.uPrevVP.value.copy(this.prevVP);
    U.uFrame.value = this.frame % 4096;
    // How much of the frames before is kept: by the time since the last one (0.9 at 30 frames a
    // second; a third of a second and most of it is gone), so the picture follows the light at any
    // frame rate: at 2 frames a second a share fixed per frame kept the sunset's pink on the clouds
    // ten seconds into a conjured night. Lightning shows at once: less kept while it flashes.
    const now = performance.now();
    const dt = Math.min(1, Math.max(0.001, (now - (this.last ?? now - 33)) / 1000));
    this.last = now;
    // (held at low frame rates while the light is as it was: cloudHold)
    const L = S.uCloudLight.value, Ld = S.uCloudLightDir.value;
    const lum = 0.3 * L.r + 0.59 * L.g + 0.11 * L.b;
    const lw = (this._light ??= { lum, x: Ld.x, y: Ld.y, z: Ld.z });
    const changed = Math.abs(lum - lw.lum) > 0.04 * Math.max(lw.lum, 0.02) || Ld.x * lw.x + Ld.y * lw.y + Ld.z * lw.z < 0.99985;
    Object.assign(lw, { lum, x: Ld.x, y: Ld.y, z: Ld.z });
    U.uBlend.value = this.fresh ? 0 : cloudHold(dt, S.uCloudFlash.value.w > 0.01, changed);
    this.fresh = false;
    const was = R.getRenderTarget();
    const auto = R.autoClear;
    R.autoClear = false;
    R.setRenderTarget(dst);
    R.render(this.scene, this.cam);
    R.setRenderTarget(was);
    R.autoClear = auto;
    // (this frame's view, its turn only: where a direction lies in the picture)
    const rot = (this._rot ??= new THREE.Matrix4()).copy(camera.matrixWorldInverse).setPosition(0, 0, 0);
    this.prevVP.multiplyMatrices(camera.projectionMatrix, rot);
    this.frame++;
    S.uCloudTex.value = dst.texture;
    S.uCloudTexel.value.set(1 / cw, 1 / ch);
    this.camera = camera;
    this.ok = true;
    return true;
  }

  dispose() {
    this.targets?.forEach((t) => t.dispose());
    this.uniforms.uCloudNoise.value?.dispose();
    this.uniforms.uBlue.value?.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
