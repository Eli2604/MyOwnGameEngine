import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import RULES from '../files/rules/volumetricFog.json' with { type: 'json' };

/**
 * Volumetric fog on the WebGL path (AAA-24, WP-FOG; docs/engine/rendering/lighting-and-frame.md#volumetric-fog; the numbers:
 * src/files/rules/volumetricFog.json, the tier's in render/quality.js TIER_SECTIONS.vfog). A froxel volume: the view's
 * frustum cut into a grid of cells (rows down the screen, rows × the aspect across, `slices` along the depth to `far` m),
 * kept as one 2D atlas (the slices tiled), three draws a frame and none of the scene:
 *
 *   inject     a cell a texel: its centre in the world (jittered along its slice each frame), the weather's local medium
 *              there (weatherMedium: fog, mist, rain, dust, falling snow; thinning with the height over the ground; the
 *              fire's smoke in a column over it), lit by the sun through its shadow map (Henyey-Greenstein's phase:
 *              the shafts through the trees and the windows), the sky (even) and the nearest lamps and the fire (each
 *              intensity / d², in its cone); and the carve: in the sun's shadow the share of the material fog's light
 *              that is the sun's taken away (the fog under the canopy darker, the shafts left bright). Blended with the
 *              last frame's cell at the same place in the world (reprojected: temporal, the jitter averaged)
 *   integrate  a cell a texel: the cells in front of it along its column summed front to back (each slice's
 *              transmittance and the light it scatters, energy-conserving: S += T × L × (1 − e^(−σ dz)) / σ) → the light
 *              in front of it and the transmittance to it
 *   apply      at the frame's resolution: the scene's depth → its slice, the integrated volume read there (two slices
 *              lerped, bilinear in each) → colour × T + S. Over the frame (premultiplied) where the scene's depth is in
 *              the other target (after the AO); the frame copied with it where it is the frame's own (no AO, medium)
 *
 * The material fog and the aerial perspective (render/aerialPerspective.js) are unchanged: the volume adds the local
 * medium near the eye and thins it to nothing over the last share of its depth (medium.fadeFrom), so the far look does
 * not change and there is no edge where it ends.
 *
 *   vfogConfig(tier, { off })     → the tier's numbers with on (and why not)
 *   sliceDepth(s, near, far, o)   the depth (m) of slice coordinate s (0..1); sliceOf(z, ...) its inverse
 *   weatherMedium(weather)        → the medium's terms [{ density, height, albedo }] for the weather
 *   mediumAt(terms, h)            → { sigma, albedo } at h m over the ground
 *   hgPhase(g, mu)                Henyey-Greenstein's phase (per sr; ∫ over the sphere = 1)
 *   integrateSlices(cells)        the front-to-back sum (the integrate pass's, for the tests)
 *   fogCarveDensity(k, z)         dF/dz of the material fog (FogExp2: F = 1 − e^(−(kz)²))
 *   gatherLamps(...)              the nearest lit lamps (the rig's) and the fire, as the inject pass reads them
 *
 * WP-FOG2 (AAA-24's Left):
 *   the lamps' shadows   a point or spot lamp among the tier's lights that casts a shadow lights the cells through its
 *                        own shadow map (a point light's cube, a spot light's 2D map; three's PCF comparison maps), so
 *                        its shaft is carved where something stands between it and the cell; the tier's shadowLamps at
 *                        most (rules lampShadows: the shader's slots of each kind). lampShadowOf(light), lampShadowSlots
 *   the ground per cell  the medium's height over the ground under the cell, not the eye's: a small map round the eye
 *                        (rules ground; FogGround, groundGrid: the lowest ground in each map cell, and the low ground
 *                        within poolRadius, the medium's ground lowered toward it by pool: fog in a valley sits in the
 *                        valley, thin on the hills round it). Outside the map the ground under the eye, as before
 */

export const VFOG_RULES = RULES;
const T = { ...RULES.tiers };
delete T._;
/** The tier table (ultra .. lowest): on, rows, slices, far, lights, history, steps. */
export const VFOG_TIERS = T;
/** The most slices and lamps the shaders' loops and arrays hold (a tier's own are uniforms within them). */
export const VFOG_MAX_SLICES = 64;
export const VFOG_MAX_LAMPS = 8;
/** The medium's terms the shader holds (fog, mist, rain, dust, snow, the haze floor). */
export const VFOG_TERMS = 6;
/** The lamps' shadow slots the inject shader holds (WP-FOG2; rules lampShadows): point lights' cube maps, spot lights' 2D maps. */
export const VFOG_SHADOW_POINTS = Math.max(1, RULES.lampShadows.points | 0);
export const VFOG_SHADOW_SPOTS = Math.max(1, RULES.lampShadows.spots | 0);

/** A tier's volume: its numbers, on where the tier has it and the view does not turn it off (Graphics › Volumetric fog). */
export function vfogConfig(tier, { off = false } = {}) {
  const t = tier ?? VFOG_TIERS.medium;
  const why = !t.on ? 'not on this tier' : off ? 'off in the settings' : !(t.slices > 0 && t.rows > 0 && t.far > 0) ? 'no grid' : '';
  const lights = Math.min(VFOG_MAX_LAMPS, Math.max(0, t.lights | 0));
  return {
    ...t,
    slices: Math.min(VFOG_MAX_SLICES, Math.max(1, t.slices | 0)),
    lights,
    shadowLamps: Math.min(lights, VFOG_SHADOW_POINTS + VFOG_SHADOW_SPOTS, Math.max(0, t.shadowLamps | 0)),
    history: Math.min(0.98, Math.max(0, t.history ?? RULES.temporal.history)),
    on: !why,
    why,
  };
}

// ---- the grid ----

/** The depth (m, along the view) of slice coordinate s (0 the near end, 1 the far): exponential in (z + offset). */
export function sliceDepth(s, near = RULES.slices.near, far = 96, offset = RULES.slices.offset) {
  return (near + offset) * Math.pow((far + offset) / (near + offset), s) - offset;
}

/** The slice coordinate (0..1, unclamped) of depth z (m): sliceDepth's inverse. */
export function sliceOf(z, near = RULES.slices.near, far = 96, offset = RULES.slices.offset) {
  return Math.log((Math.max(z, -offset + 1e-6) + offset) / (near + offset)) / Math.log((far + offset) / (near + offset));
}

/** The atlas the slices are tiled in: cols × rows tiles of w × h cells. → { w, h, d, cols, rows, width, height } */
export function froxelAtlas(w, h, d) {
  const cols = Math.ceil(Math.sqrt(d));
  const rows = Math.ceil(d / cols);
  return { w, h, d, cols, rows, width: cols * w, height: rows * h };
}

/** The grid for a tier at an aspect (w / h of the frame): rows down, rows × aspect across. */
export function froxelGrid(cfg, aspect = 16 / 9) {
  const h = Math.max(1, cfg.rows | 0);
  const w = Math.max(1, Math.min(4 * h, Math.round(h * Math.max(0.25, aspect))));
  return froxelAtlas(w, h, cfg.slices);
}

// ---- the medium ----

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const M = RULES.medium;

/**
 * The weather's local medium (render/view.js weatherNow: fog 0..1, humidity 0..1, rain and snowfall mm/h, dust 0..1): its
 * terms, each { density (per m at the ground), height (m: e-folding), albedo [r, g, b] }, the haze floor last (height 0:
 * the same at every height). Terms of no density are kept (the shader's arrays are fixed): density 0.
 */
export function weatherMedium(w = {}, R = RULES) {
  const m = R.medium;
  const mist = clamp01(((w.humidity ?? 0) - m.mist.mistFrom) / Math.max(1e-3, 1 - m.mist.mistFrom));
  const share = {
    fog: clamp01(w.fog ?? 0),
    mist,
    rain: Math.max(0, w.rain ?? 0),
    dust: clamp01(w.dust ?? 0),
    snow: Math.max(0, w.snowfall ?? w.snowRate ?? 0),
  };
  const terms = Object.entries(share).map(([k, s]) => ({ kind: k, density: m[k].density * s, height: m[k].height, albedo: m[k].albedo }));
  terms.push({ kind: 'haze', density: m.haze, height: 0, albedo: [0.9, 0.92, 0.95] });
  return terms;
}

/** The medium at h m over the ground: { sigma (extinction per m), albedo [r, g, b] (the terms' by their share) }. */
export function mediumAt(terms, h) {
  let s = 0;
  const a = [0, 0, 0];
  for (const t of terms) {
    const d = t.density * (t.height > 0 ? Math.exp(-Math.max(h, 0) / t.height) : 1);
    s += d;
    for (let c = 0; c < 3; c++) a[c] += d * t.albedo[c];
  }
  return { sigma: s, albedo: s > 0 ? a.map((v) => v / s) : [0, 0, 0] };
}

/** The fade over the volume's far end: 1 to fadeFrom × far, 0 at far (smoothstep). */
export function farFade(z, far, fadeFrom = M.fadeFrom) {
  const a = fadeFrom * far;
  const t = clamp01((z - a) / Math.max(1e-6, far - a));
  return 1 - t * t * (3 - 2 * t);
}

/** The fire's smoke at an offset (dx, dy, dz) m from it, strength 0..1. */
export function smokeAt(dx, dy, dz, strength = 1, S = RULES.smoke) {
  if (dy < -1) return 0;
  const r2 = (dx * dx + dz * dz) / (S.radius * S.radius);
  const below = clamp01(dy + 1);
  return S.density * clamp01(strength) * Math.exp(-r2) * Math.exp(-Math.max(dy, 0) / S.height) * below;
}

/** Henyey-Greenstein's phase function (per steradian): g the asymmetry, mu the cosine between the light's way and the eye's ray. */
export function hgPhase(g, mu) {
  const g2 = g * g;
  return (1 - g2) / (4 * Math.PI * Math.pow(Math.max(1e-6, 1 + g2 - 2 * g * mu), 1.5));
}

/** The material fog's (FogExp2, density k) share added per m at depth z: dF/dz with F = 1 − e^(−(kz)²). */
export function fogCarveDensity(k, z) {
  return 2 * k * k * z * Math.exp(-(k * z) * (k * z));
}

/**
 * The integrate pass on the CPU (the tests): cells front to back, each { sigma (extinction per m), L [r, g, b] (the light
 * it scatters toward the eye per m: σ_s × the light), dz (m) }. → per cell { S [r, g, b] the light in front of its far
 * end, T the transmittance to it }.
 */
export function integrateSlices(cells) {
  const out = [];
  const S = [0, 0, 0];
  let Tr = 1;
  for (const c of cells) {
    const st = Math.max(c.sigma, 0);
    const Tj = Math.exp(-st * c.dz);
    const k = st < 1e-5 ? c.dz : (1 - Tj) / st;
    for (let i = 0; i < 3; i++) S[i] += Tr * c.L[i] * k;
    Tr *= Tj;
    out.push({ S: S.slice(), T: Tr });
  }
  return out;
}

/**
 * The nearest lit lamps (the rig's point and spot lights, the fire): → up to n records { p [x, y, z] world, range,
 * dir [x, y, z], cosOuter (−2: a point light), cosInner, col [r, g, b] (× intensity) }, the strongest at the eye first
 * (intensity / (1 + d²)). lights: [{ light (THREE.PointLight or SpotLight) }] or lights themselves; fire: { pos, color }.
 */
export function gatherLamps(lights, fire, eye, n, scratch = {}) {
  const P = (scratch.p ??= new THREE.Vector3()), Q = (scratch.q ??= new THREE.Vector3());
  const recs = [];
  for (const s of lights ?? []) {
    const l = s?.l ?? s?.light ?? s;
    if (!l || l.visible === false || !(l.intensity > 0) || !(l.isPointLight || l.isSpotLight)) continue;
    l.getWorldPosition(P);
    const rec = { p: [P.x, P.y, P.z], range: l.distance || 0, dir: [0, -1, 0], cosOuter: -2, cosInner: -1, col: [l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity], light: l };
    if (l.isSpotLight) {
      l.target.getWorldPosition(Q);
      Q.sub(P).normalize();
      rec.dir = [Q.x, Q.y, Q.z];
      rec.cosOuter = Math.cos(l.angle);
      rec.cosInner = Math.max(Math.cos(l.angle * (1 - (l.penumbra ?? 0))), rec.cosOuter + 1e-3);
    }
    recs.push(rec);
  }
  if (fire && fire.color && Math.max(fire.color.r, fire.color.g, fire.color.b) > 0) {
    const f = fire.pos;
    recs.push({ p: [f.x, f.y, f.z], range: 0, dir: [0, -1, 0], cosOuter: -2, cosInner: -1, col: [fire.color.r, fire.color.g, fire.color.b], fire: true });
  }
  const e = eye ? [eye.x, eye.y, eye.z] : [0, 0, 0];
  const at = (r) => {
    const d2 = (r.p[0] - e[0]) ** 2 + (r.p[1] - e[1]) ** 2 + (r.p[2] - e[2]) ** 2;
    return Math.max(r.col[0], r.col[1], r.col[2]) / (1 + d2);
  };
  recs.sort((a, b) => at(b) - at(a));
  return recs.slice(0, Math.max(0, n));
}

// ---- the lamps' shadows (WP-FOG2) ----

/**
 * A lamp's shadow map as the inject pass reads it, or null: the light casts a shadow, its map is drawn (shadow.intensity
 * > 0) and is a comparison depth map (three's PCF: a point light's a cube, a spot light's a 2D map). → { kind 'point' |
 * 'spot', map (the depth texture), near, far (a point light's cube: its shadow camera's, far the light's distance when it
 * has one), matrix (a spot light's: world → its map), bias, intensity }.
 */
export function lampShadowOf(l, bias = RULES.lampShadows.bias) {
  const sh = l?.castShadow ? l.shadow : null;
  const map = sh?.map?.depthTexture;
  if (!map || !(sh.intensity > 0) || map.compareFunction == null) return null;
  const b = (sh.bias ?? 0) + bias;
  if (l.isPointLight) {
    if (!sh.map.isWebGLCubeRenderTarget && !map.isCubeDepthTexture) return null;
    return { kind: 'point', map, near: sh.camera?.near ?? 0.5, far: l.distance || sh.camera?.far || 500, bias: b, intensity: Math.min(1, sh.intensity) };
  }
  if (l.isSpotLight) return { kind: 'spot', map, matrix: sh.matrix, bias: b, intensity: Math.min(1, sh.intensity) };
  return null;
}

/**
 * The shadow slots for the lamps the pass lights the cells with (in their order, the strongest first): → per lamp null or
 * { kind, slot, shadow } (lampShadowOf's), at most cap in all and points / spots of each kind (the shader's slots).
 */
export function lampShadowSlots(lamps, cap, points = VFOG_SHADOW_POINTS, spots = VFOG_SHADOW_SPOTS, shadowOf = lampShadowOf) {
  let np = 0, ns = 0;
  return (lamps ?? []).map((r) => {
    if (np + ns >= cap || !r?.light) return null;
    const s = shadowOf(r.light);
    if (!s) return null;
    if (s.kind === 'point' && np < points) return { kind: 'point', slot: np++, shadow: s };
    if (s.kind === 'spot' && ns < spots) return { kind: 'spot', slot: ns++, shadow: s };
    return null;
  });
}

// ---- the ground under each cell (WP-FOG2) ----

const G_RULES = RULES.ground;

/**
 * The ground map round (cx, cz): n × n cells over a square of side 2 × half m. ground[i + n j]: the lowest of sub × sub
 * columns in the cell (heightAt(x, z) world m, a value not a number: fallback); low: the lowest cell within radius m (a
 * square: the separable minimum). → { ground, low, cell }
 */
export function groundGrid(heightAt, cx, cz, half, n, { sub = G_RULES.sub, radius = G_RULES.poolRadius, fallback = 0 } = {}) {
  const cell = (2 * half) / n;
  const ground = new Float32Array(n * n);
  const k = Math.max(1, sub | 0);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let lo = Infinity;
      for (let b = 0; b < k; b++) {
        for (let a = 0; a < k; a++) {
          const y = heightAt(cx - half + (i + (a + 0.5) / k) * cell, cz - half + (j + (b + 0.5) / k) * cell);
          if (Number.isFinite(y) && y < lo) lo = y;
        }
      }
      ground[i + n * j] = Number.isFinite(lo) ? lo : fallback;
    }
  }
  const r = Math.max(0, Math.ceil(radius / cell));
  const row = new Float32Array(n * n), low = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let m = Infinity;
      for (let a = Math.max(0, i - r); a <= Math.min(n - 1, i + r); a++) m = Math.min(m, ground[a + n * j]);
      row[i + n * j] = m;
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let m = Infinity;
      for (let b = Math.max(0, j - r); b <= Math.min(n - 1, j + r); b++) m = Math.min(m, row[i + n * b]);
      low[i + n * j] = m;
    }
  }
  return { ground, low, cell };
}

/** The medium's ground from a map cell's: its ground lowered toward the low ground round it by pool (rules ground.pool). */
export function poolGround(ground, low, pool = G_RULES.pool) {
  return ground + (Math.min(low, ground) - ground) * clamp01(pool);
}

/**
 * The ground map round the eye as a texture (RG float, nearest: R the ground, G the low round it; the shaders lerp it
 * themselves) and its box (x0, z0, 1 / cell, cells; w 0: no map, the ground under the eye). update() refills it when the
 * eye has moved refreshCells cells, the world (key) changed or everyS s passed. Both paths: FroxelFogPass and
 * render/tslFog.js.
 */
export class FogGround {
  constructor(R = G_RULES) {
    this.R = R;
    this.n = Math.max(2, R.cells | 0);
    this.data = new Float32Array(this.n * this.n * 2);
    this.tex = new THREE.DataTexture(this.data, this.n, this.n, THREE.RGFormat, THREE.FloatType);
    this.tex.name = 'vfog.ground';
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.box = new THREE.Vector4(0, 0, 1, 0);
    this.cx = 1e9;
    this.cz = 1e9;
    this.half = 0;
    this.key = undefined;
    this.filledAt = -1e9;
    this.fills = 0;
  }

  /** eye (world), far (the volume's m), heightAt(x, z) (world m; not a number: none), key (the world), time s, fallback m. */
  update({ eye, far, heightAt, key = null, time = 0, fallback = 0 }) {
    const R = this.R;
    if (!heightAt || !eye || !(far > 0)) {
      this.box.w = 0;
      return false;
    }
    const n = this.n;
    const half = far * R.margin;
    const cell = (2 * half) / n;
    const cx = Math.round(eye.x / cell) * cell, cz = Math.round(eye.z / cell) * cell;
    const moved = Math.max(Math.abs(cx - this.cx), Math.abs(cz - this.cz)) / cell;
    const stale = time - this.filledAt >= R.everyS || time < this.filledAt;
    if (this.box.w > 0 && key === this.key && Math.abs(half - this.half) < 1e-6 && moved < R.refreshCells && !stale) return false;
    const { ground, low } = groundGrid(heightAt, cx, cz, half, n, { sub: R.sub, radius: R.poolRadius, fallback });
    for (let i = 0; i < n * n; i++) {
      this.data[2 * i] = ground[i];
      this.data[2 * i + 1] = low[i];
    }
    this.tex.needsUpdate = true;
    this.box.set(cx - half, cz - half, 1 / cell, n);
    Object.assign(this, { cx, cz, half, key, filledAt: time });
    this.fills++;
    return true;
  }

  /** The medium's ground at (x, z) as the shaders read it (bilinear, pooled); fallback outside the map. */
  groundAt(x, z, fallback = 0) {
    const B = this.box, n = B.w;
    if (!(n > 0)) return fallback;
    const qx = (x - B.x) * B.z - 0.5, qz = (z - B.y) * B.z - 0.5;
    if (qx < -0.5 || qz < -0.5 || qx > n - 0.5 || qz > n - 0.5) return fallback;
    const cx = Math.min(n - 1, Math.max(0, qx)), cz = Math.min(n - 1, Math.max(0, qz));
    const i0 = Math.floor(cx), j0 = Math.floor(cz), i1 = Math.min(i0 + 1, n - 1), j1 = Math.min(j0 + 1, n - 1);
    const fx = cx - i0, fz = cz - j0;
    const g = (i, j) => poolGround(this.data[2 * (i + n * j)], this.data[2 * (i + n * j) + 1], this.R.pool);
    const a = g(i0, j0) + (g(i1, j0) - g(i0, j0)) * fx, b = g(i0, j1) + (g(i1, j1) - g(i0, j1)) * fx;
    return a + (b - a) * fz;
  }

  dispose() {
    this.tex.dispose();
  }
}

// ---- the shaders ----

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** What the three programs share: the grid, the atlas, the slices' depths. */
export const FROXEL_COMMON = /* glsl */ `
#define MAX_SLICES ${VFOG_MAX_SLICES}
uniform vec3 uGrid;   // cells across, down, slices
uniform vec2 uTiles;  // the atlas's tiles across, down
uniform vec2 uAtlas;  // the atlas's size (texels)
uniform vec4 uSlice;  // near, far, offset, log((far + offset) / (near + offset))
float vfDepth(float s) { return (uSlice.x + uSlice.z) * exp(s * uSlice.w) - uSlice.z; }
float vfSliceOf(float z) { return log(max(z + uSlice.z, 1e-4) / (uSlice.x + uSlice.z)) / uSlice.w; }
vec2 vfTile(int k) { int c = int(uTiles.x); return vec2(float(k - (k / c) * c), float(k / c)) * uGrid.xy; }
// the atlas's uv of cell position q (in cells, 0..grid) of slice k, kept inside its tile (no bleed into the next)
vec2 vfUv(int k, vec2 q) { return (vfTile(k) + clamp(q, vec2(0.5), uGrid.xy - 0.5)) / uAtlas; }
`;

/** The inject pass (a cell a texel): see the head. */
export const VFOG_INJECT = /* glsl */ `
${FROXEL_COMMON}
#define TERMS ${VFOG_TERMS}
#define MAX_LAMPS ${VFOG_MAX_LAMPS}
#define NOISE ${f(M.noise)}
#define FADE_FROM ${f(M.fadeFrom)}
uniform mat4 uProjInv, uViewInv, uPrevView, uPrevProj;
uniform highp sampler2D tHist;
uniform float uHistory, uJitter, uTime, uGroundY;
uniform vec4 uMed[TERMS];      // albedo rgb, density per m
uniform float uMedH[TERMS];    // height scale (0: even)
uniform vec3 uWind;
uniform vec4 uFireP;           // position, strength × density
uniform vec3 uSmokeA;          // the smoke's albedo
uniform vec3 uSmokeS;          // radius, height, 0
uniform vec3 uSunDir, uSunCol, uSkyCol, uCarveCol;
uniform float uPhaseG, uFogK, uShadowOn;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowM;
uniform int uLampN;
uniform vec4 uLampP[MAX_LAMPS];  // position, range (0: none)
uniform vec4 uLampD[MAX_LAMPS];  // direction, cos(outer) (−2: a point light)
uniform vec4 uLampC[MAX_LAMPS];  // colour × intensity, cos(inner)
// (WP-FOG2: the lamps' shadows: per lamp its slot; the slots' maps, named one by one: a sampler array is read with a
// constant index only)
#define SH_POINTS ${VFOG_SHADOW_POINTS}
#define SH_SPOTS ${VFOG_SHADOW_SPOTS}
uniform vec4 uLampS[MAX_LAMPS];  // kind (0 none, 1 point, 2 spot), slot, bias, the shadow's intensity
${Array.from({ length: VFOG_SHADOW_POINTS }, (_, k) => `uniform samplerCubeShadow uPtSh${k};`).join('\n')}
uniform vec2 uPtNF[SH_POINTS];   // a point light's shadow camera: near, far
${Array.from({ length: VFOG_SHADOW_SPOTS }, (_, k) => `uniform sampler2DShadow uSpSh${k};`).join('\n')}
uniform mat4 uSpM[SH_SPOTS];     // a spot light's world → its map
// (WP-FOG2: the ground under the cell: the map round the eye, R its ground, G the low ground round it)
uniform highp sampler2D tGround;
uniform vec4 uGroundBox;         // x0, z0, 1 / cell, cells (0: none, the ground under the eye)
uniform float uPool;
varying vec2 vUv;

float vfH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vfN(vec3 p) {
  vec3 i = floor(p), q = fract(p);
  q = q * q * (3.0 - 2.0 * q);
  return mix(mix(mix(vfH(i), vfH(i + vec3(1.0, 0.0, 0.0)), q.x), mix(vfH(i + vec3(0.0, 1.0, 0.0)), vfH(i + vec3(1.0, 1.0, 0.0)), q.x), q.y),
             mix(mix(vfH(i + vec3(0.0, 0.0, 1.0)), vfH(i + vec3(1.0, 0.0, 1.0)), q.x), mix(vfH(i + vec3(0.0, 1.0, 1.0)), vfH(i + vec3(1.0)), q.x), q.y), q.z);
}
float vfHG(float g, float mu) { float g2 = g * g; return (1.0 - g2) / (12.5663706 * pow(max(1e-6, 1.0 + g2 - 2.0 * g * mu), 1.5)); }
float vfShadow(vec3 p) {
  if (uShadowOn < 0.5) return 1.0;
  vec4 sc = uShadowM * vec4(p, 1.0);
  sc.xyz /= sc.w;
  if (sc.x <= 0.0 || sc.y <= 0.0 || sc.x >= 1.0 || sc.y >= 1.0 || sc.z >= 1.0) return 1.0;
  return texture(uShadow, vec3(sc.xy, sc.z - 0.002));
}
// a point light's cube map at v (the cell from the light): the depth along the face's axis, as three's getPointShadow
float vfPtShadow(samplerCubeShadow m, vec3 v, vec2 nf, float bias) {
  vec3 a = abs(v);
  float z = max(max(a.x, a.y), a.z);
  if (z > nf.y || z < nf.x) return 1.0;
  float dp = nf.y / (nf.y - nf.x) + bias - nf.x * nf.y / ((nf.y - nf.x) * z);
  return texture(m, vec4(v, dp));
}
// a spot light's map at the world point p
float vfSpShadow(sampler2DShadow m, mat4 M, vec3 p, float bias) {
  vec4 sc = M * vec4(p, 1.0);
  if (sc.w <= 0.0) return 1.0;
  sc.xyz /= sc.w;
  if (sc.x <= 0.0 || sc.y <= 0.0 || sc.x >= 1.0 || sc.y >= 1.0 || sc.z >= 1.0) return 1.0;
  return texture(m, vec3(sc.xy, sc.z + bias));
}
// lamp i's shadow at the world point p (v: p from the lamp); 1 where it has no slot
float vfLampShadow(int i, vec3 p, vec3 v) {
  vec4 s = uLampS[i];
  if (s.x < 0.5) return 1.0;
  int k = int(s.y + 0.5);
  float sh = 1.0;
  if (s.x < 1.5) {
${Array.from({ length: VFOG_SHADOW_POINTS }, (_, k) => `    ${k ? 'else ' : ''}if (k == ${k}) sh = vfPtShadow(uPtSh${k}, v, uPtNF[${k}], s.z);`).join('\n')}
  } else {
${Array.from({ length: VFOG_SHADOW_SPOTS }, (_, k) => `    ${k ? 'else ' : ''}if (k == ${k}) sh = vfSpShadow(uSpSh${k}, uSpM[${k}], p, s.z);`).join('\n')}
  }
  return mix(1.0, sh, s.w);
}
// the medium's ground under the world point (x, z): the map's (bilinear, lowered toward the low ground by uPool), the
// ground under the eye outside it
float vfGround(vec2 xz) {
  float n = uGroundBox.w;
  if (n < 0.5) return uGroundY;
  vec2 q = (xz - uGroundBox.xy) * uGroundBox.z - 0.5;
  if (q.x < -0.5 || q.y < -0.5 || q.x > n - 0.5 || q.y > n - 0.5) return uGroundY;
  q = clamp(q, vec2(0.0), vec2(n - 1.0));
  ivec2 i0 = ivec2(floor(q));
  ivec2 i1 = min(i0 + 1, ivec2(int(n) - 1));
  vec2 fq = q - vec2(i0);
  vec2 g = mix(mix(texelFetch(tGround, i0, 0).rg, texelFetch(tGround, ivec2(i1.x, i0.y), 0).rg, fq.x),
               mix(texelFetch(tGround, ivec2(i0.x, i1.y), 0).rg, texelFetch(tGround, i1, 0).rg, fq.x), fq.y);
  return mix(g.x, min(g.y, g.x), uPool);
}
// the history (the last frame's cells) at a world point: its trilinear sample, a < 0 where it was not in the grid
vec4 vfHistory(vec3 wp) {
  vec4 vp = uPrevView * vec4(wp, 1.0);
  vec4 c = uPrevProj * vp;
  if (c.w <= 0.0) return vec4(-1.0);
  vec2 q = c.xy / c.w * 0.5 + 0.5;
  float s = vfSliceOf(-vp.z) * uGrid.z - 0.5;
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0))) || s < -0.5 || s > uGrid.z - 0.5) return vec4(-1.0);
  s = clamp(s, 0.0, uGrid.z - 1.0);
  int k0 = int(floor(s));
  int k1 = min(k0 + 1, int(uGrid.z) - 1);
  vec2 cell = q * uGrid.xy;
  return mix(textureLod(tHist, vfUv(k0, cell), 0.0), textureLod(tHist, vfUv(k1, cell), 0.0), fract(s));
}
void main() {
  ivec2 X = ivec2(gl_FragCoord.xy);
  ivec2 G = ivec2(uGrid.xy);
  int tx = X.x / G.x, ty = X.y / G.y;
  int k = ty * int(uTiles.x) + tx;
  if (k >= int(uGrid.z)) { gl_FragColor = vec4(0.0); return; }
  vec2 cell = vec2(X - ivec2(tx, ty) * G) + 0.5;
  // the cell's sample: jittered along its slice each frame (interleaved over the cells)
  float j = fract(uJitter + 52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715))));
  float z = vfDepth((float(k) + j) / uGrid.z);
  vec4 r = uProjInv * vec4(cell / uGrid.xy * 2.0 - 1.0, 1.0, 1.0);
  vec3 ray = r.xyz / r.w;
  ray /= -ray.z;
  vec3 wp = (uViewInv * vec4(ray * z, 1.0)).xyz;
  vec3 eye = uViewInv[3].xyz;
  vec3 rd = normalize(wp - eye);
  // the medium: the weather's terms by the height over the ground under the cell (WP-FOG2), broken up by a drifting
  // noise, faded at the far end
  float h = wp.y - vfGround(wp.xz);
  float sig = 0.0;
  vec3 sca = vec3(0.0);
  for (int i = 0; i < TERMS; i++) {
    float d = uMed[i].w * (uMedH[i] > 0.0 ? exp(-max(h, 0.0) / uMedH[i]) : 1.0);
    sig += d;
    sca += d * uMed[i].rgb;
  }
  float n = vfN(wp * 0.11 - uWind * uTime * 0.11 + vec3(0.0, uTime * 0.01, 0.0)) * 0.65 + vfN(wp * 0.37 - uWind * uTime * 0.37) * 0.35;
  float br = mix(1.0 - NOISE, 1.0 + NOISE, n);
  sig *= br;
  sca *= br;
  // the fire's smoke: a column over it
  if (uFireP.w > 0.0) {
    vec3 o = wp - uFireP.xyz;
    float sm = uFireP.w * exp(-dot(o.xz, o.xz) / (uSmokeS.x * uSmokeS.x)) * exp(-max(o.y, 0.0) / uSmokeS.y) * clamp(o.y + 1.0, 0.0, 1.0);
    sm *= mix(0.6, 1.4, vfN(wp * 0.9 - vec3(0.0, uTime * 0.8, 0.0)));
    sig += sm;
    sca += sm * uSmokeA;
  }
  float fade = 1.0 - smoothstep(FADE_FROM * uSlice.y, uSlice.y, z);
  sig *= fade;
  sca *= fade;
  // the light: the sun through its shadow, the sky, the lamps and the fire
  float sun = vfShadow(wp);
  vec3 Li = uSunCol * sun * vfHG(uPhaseG, dot(rd, uSunDir)) + uSkyCol;
  for (int i = 0; i < MAX_LAMPS; i++) {
    if (i >= uLampN) break;
    vec3 v = wp - uLampP[i].xyz;
    float d2 = dot(v, v);
    float R = uLampP[i].w;
    if (R > 0.0 && d2 > R * R) continue;
    float cone = 1.0;
    if (uLampD[i].w > -1.5) {
      float c = dot(v * inversesqrt(max(d2, 1e-6)), uLampD[i].xyz);
      cone = smoothstep(uLampD[i].w, uLampC[i].w, c);
    }
    float win = R > 0.0 ? pow(clamp(1.0 - pow(d2 / (R * R), 2.0), 0.0, 1.0), 2.0) : 1.0;
    // (WP-FOG2: its shaft carved by its own shadow map where it has a slot)
    float lit = cone * win;
    if (lit > 0.0) lit *= vfLampShadow(i, wp, v);
    Li += uLampC[i].rgb * lit / max(d2, 0.25) * 0.0795775;
  }
  vec3 L = sca * Li;
  // the carve: the material fog's sunlit share taken away in the sun's shadow (a light per m, no extinction of its own)
  L -= uCarveCol * (1.0 - sun) * 2.0 * uFogK * uFogK * z * exp(-(uFogK * z) * (uFogK * z)) * fade;
  vec4 cur = vec4(L, sig);
  if (uHistory > 0.0) {
    vec4 hst = vfHistory(wp);
    if (hst.a >= 0.0) cur = mix(cur, hst, uHistory);
  }
  gl_FragColor = cur;
}`;

/** The integrate pass (a cell a texel): the cells in front of it summed front to back. */
export const VFOG_INTEGRATE = /* glsl */ `
${FROXEL_COMMON}
uniform highp sampler2D tInject;
varying vec2 vUv;
void main() {
  ivec2 X = ivec2(gl_FragCoord.xy);
  ivec2 G = ivec2(uGrid.xy);
  int tx = X.x / G.x, ty = X.y / G.y;
  int k = ty * int(uTiles.x) + tx;
  if (k >= int(uGrid.z)) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  ivec2 cell = X - ivec2(tx, ty) * G;
  vec3 S = vec3(0.0);
  float Tr = 1.0;
  float z0 = vfDepth(0.0);
  for (int i = 0; i < MAX_SLICES; i++) {
    if (i > k) break;
    vec4 v = texelFetch(tInject, ivec2(vfTile(i)) + cell, 0);
    float z1 = vfDepth(float(i + 1) / uGrid.z);
    float dz = z1 - z0;
    z0 = z1;
    float st = max(v.a, 0.0);
    float Tj = exp(-st * dz);
    S += Tr * v.rgb * (st < 1e-5 ? dz : (1.0 - Tj) / st);
    Tr *= Tj;
  }
  gl_FragColor = vec4(S, Tr);
}`;

/** The apply pass (the frame's resolution): the scene's depth → its slice → colour × T + S. */
export const VFOG_APPLY = /* glsl */ `
${FROXEL_COMMON}
uniform sampler2D tDiffuse;
uniform highp sampler2D tDepth;
uniform highp sampler2D tInteg;
uniform mat4 uProjInv;
uniform float uOver;
varying vec2 vUv;
vec4 vfAt(int k) { return textureLod(tInteg, vfUv(k, vUv * uGrid.xy), 0.0); }
void main() {
  float d = textureLod(tDepth, vUv, 0.0).r;
  float z = uSlice.y;
  if (d < 1.0) {
    vec4 v = uProjInv * vec4(vec3(vUv, d) * 2.0 - 1.0, 1.0);
    z = min(-v.z / v.w, uSlice.y);
  }
  // texel k holds the sum to its slice's far end (slice coordinate k + 1)
  float s = clamp(vfSliceOf(max(z, uSlice.x)) * uGrid.z, 0.0, uGrid.z);
  float idx = s - 1.0;
  vec4 a;
  if (idx < 0.0) a = mix(vec4(0.0, 0.0, 0.0, 1.0), vfAt(0), s);
  else {
    int k0 = int(floor(idx));
    a = mix(vfAt(k0), vfAt(min(k0 + 1, int(uGrid.z) - 1)), fract(idx));
  }
  a.a = clamp(a.a, 0.0, 1.0);
  if (uOver > 0.5) { gl_FragColor = a; return; }
  vec4 c = texture2D(tDiffuse, vUv);
  gl_FragColor = vec4(max(c.rgb * a.a + a.rgb, vec3(0.0)), c.a);
}`;

const atlasTarget = (name, linear) => {
  const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: linear ? THREE.LinearFilter : THREE.NearestFilter, magFilter: linear ? THREE.LinearFilter : THREE.NearestFilter });
  t.texture.name = name;
  t.texture.generateMipmaps = false;
  return t;
};

/**
 * The pass (render/post.js `vfog`, after the SSR and before the media): its three draws (none of the scene). configure(cfg)
 * takes vfogConfig's numbers; setScene(o) the frame's medium and light (render/view.js updateVolumetricFog).
 */
export class FroxelFogPass extends Pass {
  constructor(post) {
    super();
    this.post = post;
    this.enabled = false;
    this.needsSwap = false;
    this.cfg = vfogConfig(VFOG_TIERS.high);
    this.aspect = 16 / 9;
    this.grid = froxelGrid(this.cfg, this.aspect);
    this.hist = [atlasTarget('vfog.inject.a', true), atlasTarget('vfog.inject.b', true)];
    this.integ = atlasTarget('vfog.integrated', true);
    this.flip = 0;
    this.frame = 0;
    this.fresh = true;
    this.prevView = new THREE.Matrix4();
    this.prevProj = new THREE.Matrix4();
    this.prevPos = new THREE.Vector3(1e9, 0, 0);
    this.prevDir = new THREE.Vector3(0, 0, -1);
    const v4 = () => new THREE.Vector4();
    // (WP-FOG2: the ground under the cells, a map round the eye)
    this.ground = new FogGround();
    const common = {
      uGrid: { value: new THREE.Vector3(1, 1, 1) },
      uTiles: { value: new THREE.Vector2(1, 1) },
      uAtlas: { value: new THREE.Vector2(1, 1) },
      uSlice: { value: new THREE.Vector4(0.5, 96, 4, 1) },
    };
    this.common = common;
    this.injectMat = new THREE.ShaderMaterial({
      name: 'vfog.inject',
      uniforms: {
        ...common,
        uProjInv: { value: new THREE.Matrix4() },
        uViewInv: { value: new THREE.Matrix4() },
        uPrevView: { value: this.prevView },
        uPrevProj: { value: this.prevProj },
        tHist: { value: null },
        uHistory: { value: 0 },
        uJitter: { value: 0 },
        uTime: { value: 0 },
        uGroundY: { value: 0 },
        uMed: { value: Array.from({ length: VFOG_TERMS }, v4) },
        uMedH: { value: new Array(VFOG_TERMS).fill(0) },
        uWind: { value: new THREE.Vector3() },
        uFireP: { value: new THREE.Vector4(0, -1e4, 0, 0) },
        uSmokeA: { value: new THREE.Color(...RULES.smoke.albedo) },
        uSmokeS: { value: new THREE.Vector3(RULES.smoke.radius, RULES.smoke.height, 0) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
        uSunCol: { value: new THREE.Color(0, 0, 0) },
        uSkyCol: { value: new THREE.Color(0, 0, 0) },
        uCarveCol: { value: new THREE.Color(0, 0, 0) },
        uPhaseG: { value: RULES.light.phaseG },
        uFogK: { value: 0 },
        uShadowOn: { value: 0 },
        uShadow: { value: null },
        uShadowM: { value: new THREE.Matrix4() },
        uLampN: { value: 0 },
        uLampP: { value: Array.from({ length: VFOG_MAX_LAMPS }, v4) },
        uLampD: { value: Array.from({ length: VFOG_MAX_LAMPS }, v4) },
        uLampC: { value: Array.from({ length: VFOG_MAX_LAMPS }, v4) },
        // (WP-FOG2: the lamps' shadow slots, the ground map)
        uLampS: { value: Array.from({ length: VFOG_MAX_LAMPS }, v4) },
        ...Object.fromEntries(Array.from({ length: VFOG_SHADOW_POINTS }, (_, k) => [`uPtSh${k}`, { value: null }])),
        uPtNF: { value: Array.from({ length: VFOG_SHADOW_POINTS }, () => new THREE.Vector2(0.5, 500)) },
        ...Object.fromEntries(Array.from({ length: VFOG_SHADOW_SPOTS }, (_, k) => [`uSpSh${k}`, { value: null }])),
        uSpM: { value: Array.from({ length: VFOG_SHADOW_SPOTS }, () => new THREE.Matrix4()) },
        tGround: { value: this.ground.tex },
        uGroundBox: { value: this.ground.box },
        uPool: { value: G_RULES.pool },
      },
      vertexShader: VERT,
      fragmentShader: VFOG_INJECT,
      depthTest: false,
      depthWrite: false,
    });
    this.integMat = new THREE.ShaderMaterial({
      name: 'vfog.integrate',
      uniforms: { ...common, tInject: { value: null } },
      vertexShader: VERT,
      fragmentShader: VFOG_INTEGRATE,
      depthTest: false,
      depthWrite: false,
    });
    this.applyMat = new THREE.ShaderMaterial({
      name: 'vfog.apply',
      uniforms: { ...common, tDiffuse: { value: null }, tDepth: { value: null }, tInteg: { value: this.integ.texture }, uProjInv: { value: new THREE.Matrix4() }, uOver: { value: 1 } },
      vertexShader: VERT,
      fragmentShader: VFOG_APPLY,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    this.injectQuad = new FullScreenQuad(this.injectMat);
    this.integQuad = new FullScreenQuad(this.integMat);
    this.applyQuad = new FullScreenQuad(this.applyMat);
    this.stats = { on: false, cells: 0, lamps: 0, sigma: 0, shadowLamps: 0, groundFills: 0 };
    this.configure(this.cfg);
  }

  /** The tier's numbers (vfogConfig's). */
  configure(cfg) {
    this.cfg = cfg;
    this.grid = froxelGrid(cfg, this.aspect);
    const g = this.grid;
    const C = this.common;
    C.uGrid.value.set(g.w, g.h, g.d);
    C.uTiles.value.set(g.cols, g.rows);
    C.uAtlas.value.set(g.width, g.height);
    const n = RULES.slices.near, o = RULES.slices.offset, far = Math.max(n + 1, cfg.far || 96);
    C.uSlice.value.set(n, far, o, Math.log((far + o) / (n + o)));
    for (const t of [...this.hist, this.integ]) if (t.width !== g.width || t.height !== g.height) t.setSize(g.width, g.height);
    this.fresh = true;
    this.stats.cells = g.w * g.h * g.d;
  }

  setSize(w, h) {
    const a = Math.max(1, w) / Math.max(1, h);
    if (Math.abs(a - this.aspect) < 1e-3) return;
    this.aspect = a;
    this.configure(this.cfg);
  }

  /**
   * The frame's medium and light (render/view.js updateVolumetricFog): weather (fog, humidity, rain, dust, snowfall),
   * groundY (world m), wind [x, y, z] m/s, time s; sun (the DirectionalLight: its shadow map), sunDir (toward it), sunCol
   * (× intensity), skyCol; fog (the scene's FogExp2: the carve), sunShare 0..1; lamps (gatherLamps: a lamp's light's
   * shadow map read where it has one, WP-FOG2), fire { pos, strength }; eye (world), groundAt(x, z) (world m, the ground
   * in that column: the map round the eye, WP-FOG2; none: the ground under the eye alone), groundKey (the world: a new
   * one refills the map).
   */
  setScene({ weather, groundY = 0, wind = null, time = 0, sun = null, sunDir = null, sunCol = null, skyCol = null, fog = null, sunShare = 0, lamps = [], fire = null, eye = null, groundAt = null, groundKey = null } = {}) {
    const U = this.injectMat.uniforms, L = RULES.light;
    const terms = weatherMedium(weather ?? {});
    for (let i = 0; i < VFOG_TERMS; i++) {
      const t = terms[i];
      U.uMed.value[i].set(t?.albedo[0] ?? 0, t?.albedo[1] ?? 0, t?.albedo[2] ?? 0, t?.density ?? 0);
      U.uMedH.value[i] = t?.height ?? 0;
    }
    this.stats.sigma = mediumAt(terms, 0).sigma;
    U.uGroundY.value = groundY;
    U.uTime.value = time;
    if (wind) U.uWind.value.set(wind[0] ?? 0, wind[1] ?? 0, wind[2] ?? 0);
    if (sunDir) U.uSunDir.value.copy(sunDir).normalize();
    if (sunCol) U.uSunCol.value.copy(sunCol).multiplyScalar(L.sun);
    if (skyCol) U.uSkyCol.value.copy(skyCol).multiplyScalar(L.sky);
    U.uPhaseG.value = L.phaseG;
    const map = sun?.castShadow && sun.shadow?.map?.depthTexture;
    U.uShadowOn.value = map && sun.shadow.intensity !== 0 ? 1 : 0;
    if (map) {
      U.uShadow.value = map;
      U.uShadowM.value.copy(sun.shadow.matrix);
    }
    // the carve: the material fog (FogExp2) in the sun's shadow loses the sun's share of its light
    const k = fog?.isFogExp2 ? fog.density : 0;
    U.uFogK.value = k;
    U.uCarveCol.value.copy(fog?.color ?? new THREE.Color(0, 0, 0)).multiplyScalar(map ? L.carve * clamp01(sunShare) : 0);
    // the lamps and the fire
    const n = Math.min(this.cfg.lights | 0, lamps.length, VFOG_MAX_LAMPS);
    for (let i = 0; i < n; i++) {
      const r = lamps[i];
      U.uLampP.value[i].set(r.p[0], r.p[1], r.p[2], r.range || 0);
      U.uLampD.value[i].set(r.dir[0], r.dir[1], r.dir[2], r.cosOuter ?? -2);
      U.uLampC.value[i].set(r.col[0] * L.lamps, r.col[1] * L.lamps, r.col[2] * L.lamps, r.cosInner ?? -1);
    }
    U.uLampN.value = n;
    this.stats.lamps = n;
    // (WP-FOG2) the lamps' shadows: the tier's shadowLamps at most, the strongest shadow-casting lamps first
    const slots = lampShadowSlots(lamps.slice(0, n), this.cfg.shadowLamps | 0);
    for (let k = 0; k < VFOG_SHADOW_POINTS; k++) U[`uPtSh${k}`].value = null;
    for (let k = 0; k < VFOG_SHADOW_SPOTS; k++) U[`uSpSh${k}`].value = null;
    let ns = 0;
    for (let i = 0; i < VFOG_MAX_LAMPS; i++) {
      const s = slots[i];
      if (!s) {
        U.uLampS.value[i].set(0, 0, 0, 0);
        continue;
      }
      const sh = s.shadow;
      if (s.kind === 'point') {
        U[`uPtSh${s.slot}`].value = sh.map;
        U.uPtNF.value[s.slot].set(sh.near, sh.far);
      } else {
        U[`uSpSh${s.slot}`].value = sh.map;
        U.uSpM.value[s.slot].copy(sh.matrix);
      }
      U.uLampS.value[i].set(s.kind === 'point' ? 1 : 2, s.slot, sh.bias, sh.intensity);
      ns++;
    }
    this.stats.shadowLamps = ns;
    // (WP-FOG2) the ground under the cells: the map round the eye (refilled as it moves), else the ground under the eye
    U.uPool.value = G_RULES.pool;
    if (!groundAt || !eye) this.ground.box.w = 0;
    else if (this.ground.update({ eye, far: this.cfg.far, heightAt: groundAt, key: groundKey, time, fallback: groundY })) this.stats.groundFills++;
    const S = RULES.smoke;
    if (fire && fire.strength > 0) U.uFireP.value.set(fire.pos.x, fire.pos.y, fire.pos.z, S.density * clamp01(fire.strength));
    else U.uFireP.value.w = 0;
  }

  /** Whether the history is thrown away this frame (a cut: rules temporal.move / turn). */
  cut(cam) {
    const R = RULES.temporal;
    const p = (this._p ??= new THREE.Vector3()).setFromMatrixPosition(cam.matrixWorld);
    const d = (this._d ??= new THREE.Vector3()).set(0, 0, -1).transformDirection(cam.matrixWorld);
    const c = this.fresh || p.distanceTo(this.prevPos) > R.move || d.angleTo(this.prevDir) > R.turn;
    this.prevPos.copy(p);
    this.prevDir.copy(d);
    return c;
  }

  render(renderer, writeBuffer, readBuffer) {
    const P = this.post;
    const S = P.sceneTarget ?? readBuffer;
    if (!S.depthTexture) return;
    const cam = P.camera;
    const U = this.injectMat.uniforms;
    const cut = this.cut(cam);
    U.uProjInv.value.copy(cam.projectionMatrixInverse);
    U.uViewInv.value.copy(cam.matrixWorld);
    U.uHistory.value = cut ? 0 : this.cfg.history;
    this.frame = (this.frame + 1) % 4096;
    U.uJitter.value = (this.frame * 0.6180339887) % 1;
    const cur = this.hist[this.flip], prev = this.hist[1 - this.flip];
    U.tHist.value = prev.texture;
    const auto = renderer.autoClear;
    try {
      renderer.autoClear = true;
      renderer.setRenderTarget(cur);
      this.injectQuad.render(renderer);
      this.integMat.uniforms.tInject.value = cur.texture;
      renderer.setRenderTarget(this.integ);
      this.integQuad.render(renderer);
      // over the frame where the scene's depth is in the other target; else the frame copied with the fog into the other
      const A = this.applyMat;
      const over = S !== readBuffer && !this.renderToScreen;
      A.uniforms.tDepth.value = S.depthTexture;
      A.uniforms.uProjInv.value.copy(cam.projectionMatrixInverse);
      A.uniforms.uOver.value = over ? 1 : 0;
      A.uniforms.tDiffuse.value = over ? null : readBuffer.texture;
      if (over) {
        A.blending = THREE.CustomBlending;
        A.blendSrc = THREE.OneFactor;
        A.blendDst = THREE.SrcAlphaFactor;
        A.blendSrcAlpha = THREE.ZeroFactor;
        A.blendDstAlpha = THREE.OneFactor;
      } else A.blending = THREE.NoBlending;
      this.needsSwap = !over;
      renderer.setRenderTarget(over ? readBuffer : this.renderToScreen ? null : writeBuffer);
      renderer.autoClear = !over;
      this.applyQuad.render(renderer);
    } finally {
      renderer.autoClear = auto;
    }
    // this frame's camera for the next frame's reprojection
    this.prevView.copy(cam.matrixWorldInverse);
    this.prevProj.copy(cam.projectionMatrix);
    this.flip = 1 - this.flip;
    this.fresh = false;
  }

  dispose() {
    for (const t of [...this.hist, this.integ]) t.dispose();
    this.ground.dispose();
    for (const m of [this.injectMat, this.integMat, this.applyMat]) m.dispose();
    for (const q of [this.injectQuad, this.integQuad, this.applyQuad]) q.dispose();
  }
}
