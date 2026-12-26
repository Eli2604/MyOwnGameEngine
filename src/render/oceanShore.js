import * as THREE from 'three';
import { SWASH_RUN } from '../sim/seaState.js';
import { COAST } from './coastFoam.js';

/**
 * The sea near the shore (PLAN3 CX; render/ocean.js uses it): its waves shoal, turn and break as
 * the simulation has them (sim/seaState.js).
 *
 *  - Shoaling: the open sea's waves by the depth under them, Ks = 1 / √(2·n·tanh k·h) (k by
 *    Fenton and McKee's explicit dispersion), no higher than 0.78 of the depth (broken), at least
 *    12 % out of the last half Hs of depth: oShoalDamp, the same rule as sim/seaState.js shoalFactor.
 *  - Refraction: in water shallower than ~0.4 of their deep-water length the open sea's waves give
 *    way to the shore's wave: its crests the lines of equal travel time to the shore (the
 *    simulation's sea floor field, sim/seaState.js seaFloor: a texture of it here), running in
 *    along its slope at the speed the depth gives, higher by shoaling and by the rays bunching
 *    (Kr = √(cos θ0 / cos θ), θ by Snell's law), steeper as they go.
 *  - Breaking: where the wave would be over 0.78 of the depth it breaks: spilling (a gentle
 *    beach, a steep sea: white water tumbling down the front of the crest, the surf zone white)
 *    or plunging (a steeper beach, a long swell: a sharp curling crest thrown forward, a line of
 *    white where it lands), by the Iribarren number of the beach's slope.
 *  - The swash (SWASH_GLSL; sim/seaState.js swashAt has the rules): the same wave, when it reaches
 *    the waterline, runs up the sand as a thin sheet and drains back, down under the still level
 *    before the next one comes in. It is the sea's own surface (render/ocean.js lifts it onto the
 *    sand, the bore's foam carried up on it), and the sand it wets is drawn from the same phase
 *    (render/waterSurface.js addUnderwater: dark and glossy where it just left, drying).
 */
let SHORE_NONE = null;
/** The shore's texture before a world's: one texel, no shore, far out to sea (its fourth channel the coast's distance). */
function shoreNone() {
  if (SHORE_NONE) return SHORE_NONE;
  const h = THREE.DataUtils.toHalfFloat;
  SHORE_NONE = new THREE.DataTexture(new Uint16Array([h(0), h(0), h(0), h(COAST.range)]), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  SHORE_NONE.needsUpdate = true;
  return SHORE_NONE;
}

export const SHORE_UNIFORMS = {
  uShoreTex: { value: shoreNone() },
  uShoreOn: { value: 0 },
  // the coast's distance (render/coastFoam.js) in the shore's texture's fourth channel: 1 where there is one
  uCoastOn: { value: 0 },
  uTp: { value: 4 },
};

/**
 * The shore's texture, a texel a column of the world: the travel time (s), the floor's slope and its depth from the
 * simulation's sea floor field, and in its fourth channel the coast's signed distance to the waterline (m, render/
 * coastFoam.js: the foam line; one texture for both, the sea's texture units are counted, test/textureUnits.test.js).
 * update(world, coast): coast the distance per column (render/ocean.js depthSteps), or null.
 */
export class ShoreField {
  constructor() {
    this.tex = null;
    this.version = -1;
  }
  update(world, coast = null) {
    const F = world?.seaFloor;
    const open = !F || world.sea?.box?.[2] - world.sea?.box?.[0] > 0.01 || world.sea?.deep;
    const nx = world?.nx ?? F?.nx, nz = world?.nz ?? F?.nz;
    if (open) SHORE_UNIFORMS.uShoreOn.value = 0;
    if ((open && !coast) || !nx || (F && F.nx * F.nz !== nx * nz) || (coast && coast.length !== nx * nz)) {
      SHORE_UNIFORMS.uCoastOn.value = 0;
      return;
    }
    const n = nx * nz;
    if (!this.data || this.data.length !== n * 4 || this.tex?.image.width !== nx) {
      this.tex?.dispose();
      this.data = new Uint16Array(n * 4);
      this.tex = new THREE.DataTexture(this.data, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType);
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.minFilter = THREE.LinearFilter;
      this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
      SHORE_UNIFORMS.uShoreTex.value = this.tex;
      this.seen = null;
    }
    const h = THREE.DataUtils.toHalfFloat;
    let dirty = false;
    if (!open && (F !== this.seen || F.version !== this.version)) {
      this.seen = F;
      this.version = F.version;
      for (let c = 0; c < n; c++) {
        this.data[c * 4] = h(F.time[c]);
        this.data[c * 4 + 1] = h(F.slope[c]);
        this.data[c * 4 + 2] = h(F.depth[c]);
      }
      dirty = true;
    }
    if (coast) {
      for (let c = 0; c < n; c++) this.data[c * 4 + 3] = h(coast[c]);
      dirty = true;
    }
    if (dirty) this.tex.needsUpdate = true;
    if (!open) SHORE_UNIFORMS.uShoreOn.value = 1;
    SHORE_UNIFORMS.uCoastOn.value = coast ? 1 : 0;
  }
  dispose() {
    this.tex?.dispose();
    this.tex = null;
    this.data = null;
    SHORE_UNIFORMS.uShoreTex.value = shoreNone();
    SHORE_UNIFORMS.uShoreOn.value = 0;
    SHORE_UNIFORMS.uCoastOn.value = 0;
  }
}

/**
 * GLSL (after the ocean's own uniforms: uHs, uTime, uDir, uSteep, uDepthBox): oShoalDamp(depth),
 * oShore(xz, depth, out n, out brk, out m) → the shore wave's displacement.
 */
export const SHORE_GLSL = /* glsl */ `
// (after SWASH_GLSL: the wave count and its groups)
uniform sampler2D uShoreTex;
uniform float uShoreOn, uTp;
// k·h of a wave of period uTp in h m of water (Fenton and McKee)
float oKh(float h) {
  float om = 6.2831853 / uTp;
  float kh0 = max(1e-4, om * om / 9.81 * h);
  return kh0 / pow(tanh(pow(kh0, 0.75)), 0.6666667);
}
// shoaling: the height over the open sea's
float oKs(float h) {
  float kh = min(oKh(max(h, 0.02)), 8.0);
  float n = 0.5 * (1.0 + 2.0 * kh / sinh(2.0 * kh));
  return inversesqrt(2.0 * n * tanh(kh));
}
float oShoalDamp(float depth) {
  if (depth > 0.6 * uTp * uTp) return 1.0;
  // (no floor on the sand at the waterline: sim/seaState.js shoalFactor; the swash takes over there)
  return max(0.12 * smoothstep(0.0, 0.5 * uHs, depth), min(min(max(1.0, oKs(depth)), 0.78 * max(depth, 0.0) / max(uHs, 0.03)), 1.6));
}
// the shore's wave at xz (water depth deep): its displacement; n its normal, brk how hard it breaks
// (0..1, + 2 when plunging), m its share against the open sea's waves
vec3 oShore(vec2 xz, float depth, out vec3 n, out float brk, out float m) {
  n = vec3(0.0, 1.0, 0.0);
  brk = 0.0;
  m = 0.0;
  if (uShoreOn < 0.5 || depth <= 0.0) return vec3(0.0);
  vec2 size = uDepthBox.zw - uDepthBox.xy;
  // (past a side the shore's land is carried on past, as at the edge: render/ocean.js oSkirtUv)
  vec2 uv = oSkirtUv((xz - uDepthBox.xy) / size);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  float L0 = 1.5613 * uTp * uTp;
  m = 1.0 - smoothstep(0.15 * L0, 0.4 * L0, depth);
  // (fading in from the field's edge: the waves come in from the open sea there; not along a side
  // the shore goes on past)
  vec2 inside = min(uv, 1.0 - uv) * size;
  inside.x = (uSkirt.x > 0.5 && uv.x < 0.5) || (uSkirt.y > 0.5 && uv.x >= 0.5) ? 1e3 : inside.x;
  inside.y = (uSkirt.z > 0.5 && uv.y < 0.5) || (uSkirt.w > 0.5 && uv.y >= 0.5) ? 1e3 : inside.y;
  m *= smoothstep(0.0, 6.0, min(inside.x, inside.y));
  if (m <= 0.0) return vec3(0.0);
  vec4 s = texture2D(uShoreTex, uv);
  vec2 e = vec2(0.6) / size;
  float tx = texture2D(uShoreTex, uv + vec2(e.x, 0.0)).r - texture2D(uShoreTex, uv - vec2(e.x, 0.0)).r;
  float tz = texture2D(uShoreTex, uv + vec2(0.0, e.y)).r - texture2D(uShoreTex, uv - vec2(0.0, e.y)).r;
  vec2 g = vec2(tx, tz);
  float gl = length(g);
  if (gl < 1e-5) {
    m = 0.0;
    return vec3(0.0);
  }
  vec2 d = -g / gl; // towards the shore
  float om = 6.2831853 / uTp;
  float kh = oKh(depth);
  float k = kh / max(depth, 0.02);
  // refraction: the open sea's crests at theta0 to the shore's normal, turned to theta here
  float c0 = 9.81 / om, c = om / k;
  float ct0 = max(0.2, dot(uDir, d));
  float st = clamp(sqrt(1.0 - ct0 * ct0) * c / c0, 0.0, 0.999);
  float Kr = sqrt(ct0 / sqrt(1.0 - st * st));
  // (the wave count here, its crests at n + 0.75: the swash runs up the sand on the same one; each
  // wave its own height, the groups: SWASH_GLSL)
  float swU = (s.r + uTime) / uTp + swJit(xz);
  float H0 = uHs * swGroupAt(swU) * oKs(depth) * Kr;
  float Hb = 0.78 * depth;
  float H = min(H0, Hb);
  brk = smoothstep(0.85, 1.0, H0 / max(Hb, 1e-3));
  // spilling or plunging: the Iribarren number of the beach's slope
  float xi = s.g / sqrt(max(uHs, 0.03) / L0);
  float plunge = smoothstep(0.4, 0.7, xi);
  float a = 0.5 * H;
  float ph = 6.2831853 * swU;
  float sp = sin(ph), cp = cos(ph);
  // steeper as it shoals (the Gerstner crest's sharpness Q·k·a), sharpest as it breaks
  float qa = clamp(0.35 + 0.5 * brk + 0.1 * plunge * brk, 0.0, 0.95) * min(1.0, k * a * 8.0) / k;
  vec3 disp = vec3(d.x * qa * cp, -a * sp, d.y * qa * cp);
  vec2 sl = d * (a * k * cp);
  n = normalize(vec3(-sl.x, 1.0, -sl.y));
  brk += 2.0 * plunge * step(0.01, brk);
  return disp;
}
// the white water of the shore's wave breaking: on its crest and front (spilling: down the whole
// front, the surf zone white behind it; plunging: a sharp line where the curl lands)
float oShoreFoam(vec2 xz, float depth, float brk, float m) {
  if (m <= 0.0 || brk <= 0.0) return 0.0;
  vec2 uv = oSkirtUv((xz - uDepthBox.xy) / (uDepthBox.zw - uDepthBox.xy));
  float ph = 6.2831853 * ((texture2D(uShoreTex, uv).r + uTime) / uTp + swJit(xz));
  float plunge = step(2.0, brk);
  float b = brk - 2.0 * plunge;
  float crest = -sin(ph); // 1 on the crest
  float front = -cos(ph); // > 0 on its shoreward face
  float spill = smoothstep(0.3, 0.9, crest) * smoothstep(-0.2, 0.6, front) + 0.35 * smoothstep(-0.2, 0.8, crest);
  float curl = smoothstep(0.75, 0.98, front) * smoothstep(-0.2, 0.4, crest) * 1.2 + 0.25 * smoothstep(0.0, 1.0, crest);
  return clamp(mix(spill, curl, plunge) * b * m, 0.0, 1.0);
}
`;

/**
 * GLSL: the swash (sim/seaState.js swashAt and the rest: the same rules and numbers). Needs
 * uWSwash (x: its mean reach over the still sea (m), y: waves a second (1/Tp), z: the sheet's depth
 * at most (m), w: 1 where there is a shore to run up). swashAt(xz, t) → (front over the still sea
 * (m, its edge ragged), phase 0..1, this wave's reach (m), its number); swThick(s, ph) the sheet's
 * depth s m under its front; swLeft(xz, e, t) s since the water left sand e m over the still sea.
 */
export const SWASH_GLSL = /* glsl */ `
float swJit(vec2 p) { return 0.12 * sin(0.21 * p.x + 0.07 * p.y + 1.3) + 0.08 * sin(0.13 * p.y - 0.29 * p.x + 4.1) + 0.05 * sin(0.47 * p.x + 0.31 * p.y); }
float swGroup(float n) { return 0.7 + 0.6 * fract(3.1 * sin(1.7 * n) + 0.618 * n); }
float swGroupAt(float u) { float c = u - 0.75; float n = floor(c); return mix(swGroup(n), swGroup(n + 1.0), smoothstep(0.0, 1.0, c - n)); }
float swLobe(vec2 p, float n) { return 0.5 + 0.3 * sin(0.8 * p.x + 1.9 * n) * sin(0.8 * p.y + 1.3 * n) + 0.2 * sin(2.1 * p.x - 1.7 * p.y + 3.1 * n); }
// (a hash without sin: sin of a large argument loses its digits on a GPU, the noise in squares far out: PLAN3 DU)
// (far off, set by the sea's shader: 0..1 of the edge's finest noise faded to its mean, render/coastFoam.js; 0 elsewhere)
float swFar = 0.0;
float swHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float swNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(swHash(i), swHash(i + vec2(1, 0)), u.x), mix(swHash(i + vec2(0, 1)), swHash(i + vec2(1, 1)), u.x), u.y);
}
float swFrontAt(float ph) {
  float run = ph < ${SWASH_RUN.up.toFixed(3)} ? 1.0 - pow(1.0 - ph / ${SWASH_RUN.up.toFixed(3)}, 2.0) : pow(max(0.0, 1.0 - (ph - ${SWASH_RUN.up.toFixed(3)}) / ${(1 - SWASH_RUN.up).toFixed(3)}), 1.6);
  return ${(1 + SWASH_RUN.down).toFixed(3)} * run - ${SWASH_RUN.down.toFixed(3)};
}
vec4 swashAt(vec2 p, float t) {
  float u = t * uWSwash.y + swJit(p);
  float n = floor(u - 0.75);
  float ph = u - 0.75 - n;
  float R = uWSwash.x * swGroup(n) * (0.75 + 0.5 * swLobe(p, n));
  // (its edge ragged: tongues and bays at two scales, the same on the sea's surface and on the sand)
  float rag = R * (0.12 * (swNoise(p * 1.3 + 2.9) - 0.5) + 0.06 * (swNoise(p * 4.1) - 0.5) * (1.0 - swFar));
  return vec4(R * swFrontAt(ph) + rag, ph, R, n);
}
float swThick(float s, float ph) {
  if (s <= 0.0) return max(s - 0.02, -0.3);
  float b = smoothstep(${SWASH_RUN.up.toFixed(3)}, 1.0, ph);
  return min(uWSwash.z * (1.0 - 0.55 * b), mix(${SWASH_RUN.k.toFixed(3)}, ${SWASH_RUN.kBack.toFixed(3)}, b) * s + 0.006);
}
float swDownAt(float r) {
  float run = clamp((r + ${SWASH_RUN.down.toFixed(3)}) / ${(1 + SWASH_RUN.down).toFixed(3)}, 0.0, 1.0);
  return ${SWASH_RUN.up.toFixed(3)} + ${(1 - SWASH_RUN.up).toFixed(3)} * (1.0 - pow(run, 0.625));
}
float swLeft(vec2 p, float e, float t) {
  vec4 S = swashAt(p, t);
  if (e <= S.x) return 0.0;
  float Tp = 1.0 / max(uWSwash.y, 1e-3);
  if (S.y > ${SWASH_RUN.up.toFixed(3)} && e < S.z) return max(0.0, S.y - swDownAt(e / S.z)) * Tp;
  float Rl = uWSwash.x * swGroup(S.w - 1.0) * (0.75 + 0.5 * swLobe(p, S.w - 1.0));
  return e < Rl ? (S.y + 1.0 - swDownAt(e / Rl)) * Tp : 1e3;
}
`;
