import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import RULES from '../files/rules/ssr.json' with { type: 'json' };
import { MAT_GLOBAL } from './materials.js';
import { SO_GLSL } from './specularOcclusion.js';

/**
 * Screen-space reflections on the WebGL path (AAA-14, WP-SSR; docs/engine/rendering/reflections-and-mirrors.md; the
 * numbers: src/files/rules/ssr.json, the tier's in render/quality.js TIER_SECTIONS.ssr). One pass of render/post.js's
 * chain (SSRPass), after the ambient occlusion, the late overlay and TAA's motion, before the media, the firefly guard,
 * the bloom and the tone mapping; it never draws the scene: it reads what the scene's draw left.
 *
 *   inputs    the frame's colour so far (linear HDR: the scene, its AO, the flames over it), the scene's depth (the
 *             target's depth texture, as GTAO reads it), the scene's material output (its third colour output, RGBA8:
 *             R the roughness, G 0 where nothing is traced else 0.5 + 0.5 × metalness, B A the normal map's detail
 *             (WP-SSR2: ssr.json detail); written by every lit program through render/velocity.js's hook, only while
 *             this pass is on: materialWrites)
 *   hiz       (WP-SSR2, where the tier's march is 'hiz') the min-depth mip chain of the scene's depth at the trace's
 *             resolution (R16F, the linear distance, the nearest of each 2×2: ssrHiZBuild, SSR_HIZ_BUILD)
 *   trace     at the tier's res (half a side: a quarter of the pixels), into a target of its own (RGBA16F): the
 *             surface's view position from the depth, its normal from the depth (GTAO's: the nearer neighbour on each
 *             axis) bent by the normal map's detail, the reflected ray jittered by a GGX sample of its roughness (a new
 *             one each frame: the TAA averages them into the glossy blur), walked through the mip chain (ssrMarchHiZ)
 *             or marched linearly in view space (ssrMarch: denser near the surface, the hit refined by halving: the
 *             fallback, a tier's march 'linear'); the hit's colour × the weight (the Fresnel × the fades × the wet
 *             ground's lift), premultiplied, the weight in alpha
 *   composite at the frame's resolution, over the frame (premultiplied blend: what it found replaces that share of
 *             the pixel; where the ray missed the weight is 0 and the sky's or the probe's reflection the surface was
 *             drawn with stays): the four nearest half-resolution texels weighted by the depth against the pixel's
 *             (bilateral); plain bilinear where the scene's depth is the frame's own target (no AO: it cannot be read
 *             while drawn into)
 *
 * Skipped: the sky, the water's surfaces (their planar mirror: render/waterMirror.js), materials with SSR_SKIP
 * (render/velocity.js ssrSkip), blended surfaces, anything rougher than the tier's maxRough. The blended window glass
 * and the sea trace their own rays in their own programs (WP-SSR2: SSR_BLEND_GLSL below, over the copy of the opaque
 * scene render/waterMirror.js takes as the first of them is drawn), and clear the mask under them (SSR_OWN).
 *
 *   ssrConfig(tier, { taa })   → the tier's numbers with on (and why not), hiz, blend
 *   ssrMarch(o)                the linear march on the CPU (the shader's, for the tests): → { hit, uv, t, err }
 *   ssrHiZBuild(o), ssrMarchHiZ(o)  the mip chain and the hierarchical march on the CPU (the shaders')
 *   ssrWeight(o)               the weight of a found reflection (the shader's)
 *   ssrBlendWeight(o)          a blended surface's confidence in its hit (SSR_BLEND_GLSL's)
 *   ssrHitOK(o)                (WP-SSR2, second pass) whether a found surface counts: in front of the start's plane, finite
 *   ssrDetail(N, enc)          the depth's normal bent by the encoded detail (the trace's)
 *   SSR_BLEND_UNIFORMS, ssrBlendPatch(shader)   the blended surfaces' trace, for their patches
 */

export const SSR_RULES = RULES;
const T = { ...RULES.tiers };
delete T._;
/** The tier table (ultra .. lowest): on, res, steps, refine, maxDist, maxRough, march, hizIters, blendSteps, blendRefine, blendDist. */
export const SSR_TIERS = T;
/** The most steps and halvings the shader's loops run (a tier's own are uniforms within them). */
export const SSR_MAX_STEPS = 64;
export const SSR_MAX_REFINE = 8;
/** (WP-SSR2) the most cells the hierarchical march visits, the most levels of its chain, the blended surfaces' most steps. */
export const SSR_MAX_HIZ = 64;
export const SSR_MAX_LEVELS = 10;
export const SSR_BLEND_MAX_STEPS = 32;

/**
 * A tier's SSR (render/quality.js TIER_SECTIONS.ssr): its numbers, on only where the tier has it and the TAA is on
 * (taa: whether the chain's TAA is on now: the jitter is resolved by it, and the material output is drawn by the
 * velocity hook). hiz: the hierarchical march (the tier's march 'hiz' with cells to visit), else the linear one;
 * blend: the blended surfaces' own trace (blendSteps > 0). → { ...tier, on, why, hiz, blend }
 */
export function ssrConfig(tier, { taa = true, off = false } = {}) {
  const t = tier ?? SSR_TIERS.medium;
  const why = !t.on ? 'not on this tier' : off ? 'off for this view' : !taa ? 'needs the TAA (its jitter, the velocity hook)' : '';
  const hizIters = Math.min(SSR_MAX_HIZ, t.hizIters | 0);
  const blendSteps = Math.min(SSR_BLEND_MAX_STEPS, t.blendSteps | 0);
  return {
    ...t,
    steps: Math.min(SSR_MAX_STEPS, t.steps | 0),
    refine: Math.min(SSR_MAX_REFINE, t.refine | 0),
    hizIters,
    blendSteps,
    blendRefine: Math.min(SSR_MAX_REFINE, t.blendRefine | 0),
    on: !why,
    why,
    hiz: !why && t.march === 'hiz' && hizIters > 0,
    blend: !why && blendSteps > 0 && (t.blendDist ?? 0) > 0,
  };
}

// ---- the march (the shader's SSR_TRACE, on the CPU for the tests) ----

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addS = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** reflect(I, N) as GLSL's */
export const reflect3 = (I, N) => addS(I, N, -2 * dot3(N, I));

/**
 * One ray marched (the shader's loop): O the start (view space, already off the surface by the bias), R its direction
 * (unit), project(Q) → [u, v] or null (behind the eye), sceneZ([u, v]) → the depth buffer's view-space z there (null:
 * the sky). steps samples at t = (i / steps)^grow × maxDist; a hit where the sample lies behind the buffer by less than
 * thickness + thickGrow × its distance + how far the ray went in depth since the last sample (a step that crossed the
 * surface is a hit, however long it was); refined by `refine` halvings between the last sample and the hit.
 * → { hit, uv, t, err (m behind the buffer), off (it left the screen) }
 */
export function ssrMarch({ O, R, project, sceneZ, steps, refine, maxDist, grow = RULES.march.grow, thickness = RULES.march.thickness, thickGrow = RULES.march.thickGrow }) {
  let prev = 0;
  const at = (t) => {
    const Q = addS(O, R, t);
    const uv = project(Q);
    if (!uv || uv[0] < 0 || uv[0] > 1 || uv[1] < 0 || uv[1] > 1) return { off: true };
    const z = sceneZ(uv);
    if (z == null) return { uv, sky: true };
    return { uv, dz: z - Q[2], th: thickness + thickGrow * -Q[2] };
  };
  for (let i = 1; i <= steps; i++) {
    const t = Math.pow(i / steps, grow) * maxDist;
    const s = at(t);
    if (s.off) return { hit: false, off: true };
    if (s.sky || !(s.dz > 0)) {
      prev = t;
      continue;
    }
    if (s.dz >= s.th + Math.abs(R[2]) * (t - prev)) {
      // (behind something nearer than the ray: it passed behind it, not into it)
      prev = t;
      continue;
    }
    let lo = prev, hi = t, best = s;
    for (let k = 0; k < refine; k++) {
      const mid = (lo + hi) / 2;
      const m = at(mid);
      if (!m.off && !m.sky && m.dz > 0) {
        hi = mid;
        best = m;
      } else lo = mid;
    }
    return { hit: true, uv: best.uv, t: hi, err: best.dz, th: best.th };
  }
  return { hit: false };
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The weight a found reflection gets (the shader's): uv the hit, t its distance of maxDist, Rz the ray's view-space z,
 * err / th its depth error and thickness, rough, metal, NdotV, up (the normal's dot with straight up), wet (the scene's).
 */
export function ssrWeight({ uv, t, maxDist, Rz, err = 0, th = 1, rough = 0, maxRough = 0.6, metal = 0, NdotV = 1, up = 0, wet = 0 }, R = RULES) {
  const F = R.fade;
  const e = Math.min(uv[0], 1 - uv[0], uv[1], 1 - uv[1]);
  const conf =
    smooth(0, F.screen, e) *
    (1 - smooth(1 - F.far, 1, t / maxDist)) *
    (1 - smooth(F.toward, F.toward + 0.3, Rz)) *
    (1 - F.edge * Math.min(1, Math.max(0, err / th))) *
    (1 - smooth(R.rough.fadeFrom, maxRough, rough));
  const f0 = R.mix.f0 + (1 - R.mix.f0) * metal;
  const fres = f0 + (1 - f0) * Math.pow(1 - Math.min(1, Math.max(0, NdotV)), 5);
  const lift = 1 + R.mix.wetLift * wet * smooth(R.mix.upFrom, R.mix.upTo, up);
  return Math.min(R.mix.max, conf * fres * R.mix.intensity * lift);
}

// ---- the hierarchical march (WP-SSR2: the shaders' SSR_HIZ_BUILD and hizTrace, on the CPU for the tests) ----

/** The levels of a chain from a W × H first level (at most `levels`, down to 1 × 1; each level's size W >> L, three's). */
export function hizLevelCount(W, H, levels = RULES.hiz.levels) {
  return Math.max(1, Math.min(levels | 0, SSR_MAX_LEVELS, Math.floor(Math.log2(Math.max(1, W, H))) + 1));
}

/**
 * The min-depth chain (SSR_HIZ_BUILD's): depth(x, y) the first level's texel (the nearest linear distance under it, m;
 * null or not finite for the sky: `sky` stored), W × H. Each further level the nearest of the 2 × 2 under each texel
 * (and the third column or row where the level below has an odd size: no texel left out). → [{ w, h, z: Float32Array }]
 */
export function ssrHiZBuild({ depth, W, H, levels = RULES.hiz.levels, sky = RULES.hiz.sky }) {
  const n = hizLevelCount(W, H, levels);
  const out = [];
  const z0 = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = depth(x, y);
      z0[y * W + x] = d == null || !Number.isFinite(d) ? sky : Math.min(sky, d);
    }
  out.push({ w: W, h: H, z: z0 });
  for (let L = 1; L < n; L++) {
    const P = out[L - 1];
    const w = Math.max(1, W >> L), h = Math.max(1, H >> L);
    const z = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const x1 = x === w - 1 && P.w & 1 ? 2 : 1, y1 = y === h - 1 && P.h & 1 ? 2 : 1;
        let m = sky;
        for (let j = 0; j <= y1; j++)
          for (let i = 0; i <= x1; i++) {
            const px = Math.min(P.w - 1, 2 * x + i), py = Math.min(P.h - 1, 2 * y + j);
            m = Math.min(m, P.z[py * P.w + px]);
          }
        z[y * w + x] = m;
      }
    out.push({ w, h, z });
  }
  return out;
}

/**
 * One ray walked through the chain (the shader's hizTrace): O the start (view space, off the surface by the bias), R
 * its direction (unit), project(Q) → [u, v] (0..1; null behind the eye), near the camera's near plane (m), hiz the
 * chain (ssrHiZBuild). The ray from O to maxDist (cut at the near plane) in screen space: its position linear in s
 * (0..1), its inverse depth 1 / −z linear in s too (a perspective's). At each step the cell of the current level under
 * it: where the ray stays in front of the cell's nearest surface until it leaves the cell, on to the cell's edge and a
 * level up; where it goes behind it within the cell, to that point and a level down; at the first level that is a hit
 * when within the thickness (+ the depth the ray goes across a texel), else (it passed behind something) on to the next
 * texel. sceneZ(uv) the full-resolution depth buffer's view-space z (null: the sky) that confirms a first-level
 * candidate (left out: the cell's own nearest depth). → { hit, uv, t, err, th, off, iters }
 */
export function ssrMarchHiZ({ O, R, project, near, hiz, maxDist, iters, sceneZ = null, eps = RULES.hiz.eps, thickness = RULES.march.thickness, thickGrow = RULES.march.thickGrow }) {
  let tEnd = maxDist;
  if (R[2] > 1e-6) tEnd = Math.min(tEnd, ((-near * 1.01 - O[2]) / R[2]) * 0.999);
  if (!(tEnd > 0) || !(-O[2] > near)) return { hit: false, iters: 0 };
  const E = addS(O, R, tEnd);
  const u0 = project(O), u1 = project(E);
  if (!u0 || !u1) return { hit: false, iters: 0 };
  const W0 = hiz[0].w, H0 = hiz[0].h, top = hiz.length - 1;
  const p0 = [u0[0] * W0, u0[1] * H0], dp = [u1[0] * W0 - p0[0], u1[1] * H0 - p0[1]];
  const k0 = 1 / -O[2], dk = 1 / -E[2] - k0;
  const len = Math.max(Math.abs(dp[0]), Math.abs(dp[1]));
  if (len < 1e-3) return { hit: false, iters: 0 };
  const eS = eps / len, tex = 1 / len;
  let s = tex, L = 0, i = 0;
  for (; i < iters; i++) {
    if (s > 1) return { hit: false, iters: i };
    const px = p0[0] + dp[0] * s, py = p0[1] + dp[1] * s;
    if (px < 0 || py < 0 || px >= W0 || py >= H0) return { hit: false, off: true, iters: i };
    const lv = hiz[L], cs = 2 ** L;
    const cx = Math.min(lv.w - 1, Math.floor(px / cs)), cy = Math.min(lv.h - 1, Math.floor(py / cs));
    const zmin = lv.z[cy * lv.w + cx];
    const sx = dp[0] > 0 ? ((cx + 1) * cs - p0[0]) / dp[0] : dp[0] < 0 ? (cx * cs - p0[0]) / dp[0] : Infinity;
    const sy = dp[1] > 0 ? ((cy + 1) * cs - p0[1]) / dp[1] : dp[1] < 0 ? (cy * cs - p0[1]) / dp[1] : Infinity;
    const sCell = Math.max(s + eS, Math.min(sx, sy) + eS);
    const zr = 1 / (k0 + dk * s);
    const sZ = zr >= zmin ? s : dk < 0 ? (1 / zmin - k0) / dk : Infinity;
    if (sZ < sCell) {
      if (L > 0) {
        s = Math.max(s, sZ);
        L--;
        continue;
      }
      // (the candidate confirmed against the full-resolution depth at that point, as the linear march samples it: a
      // cell's nearest depth is conservative, and a grazing floor's texel spans metres of it)
      const sh = Math.max(s, sZ);
      const zh = 1 / (k0 + dk * sh);
      const uv = [(p0[0] + dp[0] * sh) / W0, (p0[1] + dp[1] * sh) / H0];
      const sz = sceneZ ? sceneZ(uv) : -zmin;
      const zs = sz == null ? Infinity : -sz;
      const err = zh - zs;
      const th = thickness + thickGrow * zs + Math.abs(zh - 1 / (k0 + dk * Math.max(0, sh - tex)));
      if (err >= 0 && err < th) {
        const w = (sh * (k0 + dk)) / ((1 - sh) * k0 + sh * (k0 + dk));
        return { hit: true, uv, t: w * tEnd, err, th, iters: i + 1 };
      }
      s = sCell;
    } else {
      s = sCell;
      L = Math.min(L + 1, top);
    }
  }
  return { hit: false, iters: i };
}

/**
 * A blended surface's confidence in what its own ray found (SSR_BLEND_GLSL's; its own Fresnel is applied after, by its
 * program): the screen's edge, the far end, a ray back to the eye, the depth error, as the pass's fades.
 */
export function ssrBlendWeight({ uv, t, maxDist, Rz, err = 0, th = 1 }, R = RULES) {
  const F = R.fade;
  const e = Math.min(uv[0], 1 - uv[0], uv[1], 1 - uv[1]);
  return smooth(0, F.screen, e) * (1 - smooth(1 - F.far, 1, t / maxDist)) * (1 - smooth(F.toward, F.toward + 0.3, Rz)) * (1 - F.edge * Math.min(1, Math.max(0, err / th)));
}

/** The material output's detail bytes (B, A) for a normal's view-space difference d [x, y] (render/velocity.js's). */
export const ssrDetailEncode = (d, range = RULES.detail.range) => d.map((v) => Math.round(128 + 127 * Math.min(1, Math.max(-1, v / range))));

/**
 * The depth's normal N (view space, unit) bent by the detail (the bytes enc [B, A]: ssrDetailEncode's) × strength (the
 * trace's ssrDetail): the difference's z from its x and y, so it stays square to N (to first order). A bend that
 * would turn it more than ~78° away: the depth's normal as it is.
 */
export function ssrDetail(N, enc, strength = RULES.detail.strength, range = RULES.detail.range) {
  const d = enc.map((b) => ((b - 128) / 127) * range * strength);
  if (!d[0] && !d[1]) return N;
  const dz = Math.abs(N[2]) > 0.05 ? -(N[0] * d[0] + N[1] * d[1]) / N[2] : 0;
  const v = [N[0] + d[0], N[1] + d[1], N[2] + dz];
  const l = Math.hypot(...v);
  const Nd = v.map((x) => x / l);
  return dot3(Nd, N) > 0.2 ? Nd : N;
}

/**
 * (WP-SSR2, second pass) Whether a found reflection counts (the shaders' ssrHitOK: SSR_GUARD_GLSL): P the start's view position, Ng
 * the start's normal from the depth (unit, turned to the eye), Hp the found surface's view position (from the depth at
 * the hit), w its weight, col its colour [r, g, b]. The found surface must stand in front of the start's plane by
 * guard.plane + guard.planeGrow × the start's distance (a ray off a flat wall cannot meet that wall again, nor anything
 * behind it), and the weight and colour must be finite. false: a miss (the pixel keeps the reflection it was drawn with).
 */
export function ssrHitOK({ P, Ng, Hp, w = 1, col = [0, 0, 0] }, R = RULES) {
  if (!Hp || !Number.isFinite(w) || !col.every(Number.isFinite) || !Hp.every(Number.isFinite)) return false;
  return dot3(sub(Hp, P), Ng) > R.guard.plane + R.guard.planeGrow * -P[2];
}

// ---- the shaders ----

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * (WP-SSR2, second pass) ssrHitOK's GLSL, in the trace: the found surface in front of the start's plane (the depth's
 * normal), the weight and the colour finite numbers. false: a miss. (Not yet in the blended surfaces' own trace: the
 * sea's program text is pinned by test/pond.test.js; a later pass with the lead re-pinning it.)
 */
export const SSR_GUARD_GLSL = /* glsl */ `
#define SSRG_PLANE ${f(RULES.guard.plane)}
#define SSRG_PLANE_GROW ${f(RULES.guard.planeGrow)}
bool ssrFinite3(vec3 v) { return !(any(isnan(v)) || any(isinf(v))); }
bool ssrHitOK(vec3 P, vec3 Ng, vec3 Hp, float w, vec3 col) {
  if (isnan(w) || isinf(w) || !ssrFinite3(col) || !ssrFinite3(Hp)) return false;
  return dot(Hp - P, Ng) > SSRG_PLANE + SSRG_PLANE_GROW * -P.z;
}
`;

/** The trace (half resolution): see the head. */
export const SSR_TRACE = /* glsl */ `
#define MAX_STEPS ${SSR_MAX_STEPS}
#define MAX_REFINE ${SSR_MAX_REFINE}
#define GROW ${f(RULES.march.grow)}
#define THICK ${f(RULES.march.thickness)}
#define THICK_GROW ${f(RULES.march.thickGrow)}
#define BIAS ${f(RULES.march.bias)}
#define JITTER ${f(RULES.rough.jitter)}
#define FADE_FROM ${f(RULES.rough.fadeFrom)}
#define F_SCREEN ${f(RULES.fade.screen)}
#define F_FAR ${f(RULES.fade.far)}
#define F_TOWARD ${f(RULES.fade.toward)}
#define F_EDGE ${f(RULES.fade.edge)}
#define F0_DIEL ${f(RULES.mix.f0)}
#define INTENSITY ${f(RULES.mix.intensity)}
#define MAX_W ${f(RULES.mix.max)}
#define WET_LIFT ${f(RULES.mix.wetLift)}
#define UP_FROM ${f(RULES.mix.upFrom)}
#define UP_TO ${f(RULES.mix.upTo)}
#define MAX_HIZ ${SSR_MAX_HIZ}
#define DET_RANGE ${f(RULES.detail.range)}
${SO_GLSL}
${SSR_GUARD_GLSL}
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform sampler2D tMat;
uniform mat4 uProj;
uniform mat4 uProjInv;
uniform vec3 uUp;
uniform vec4 uMatWx;
uniform vec2 uFull;
uniform float uSteps, uRefine, uMaxDist, uMaxRough, uFrame;
// (AAA-24, WP-FOG: the screen's AO, GTAO's, and how much of Lagarde's specular occlusion to put on the reflection: render/specularOcclusion.js)
uniform sampler2D tAO;
uniform float uSO, uAOI;
// (WP-FOG2: GTAO's bent normal in its green and blue: the reflection's cone against the open cone round it, in place of Lagarde's)
uniform float uBent;
// (WP-SSR2: the min-depth chain and the hierarchical march: on, the most cells, its top level, the step past a cell's
// edge (texels); its first level's size; the camera's near plane; the normal map's detail: its strength)
uniform sampler2D tHiZ;
uniform vec4 uHiZ;
uniform vec2 uHiZSize;
uniform float uNear;
uniform float uDetail;
varying vec2 vUv;

float ssrDepth(vec2 uv) { return textureLod(tDepth, uv, 0.0).r; }
vec3 ssrView(vec2 uv, float d) {
  vec4 v = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}
// (GTAO's: on each axis the neighbour nearer in depth, so an edge does not bend the normal)
vec3 ssrNormal(vec2 uv, float c0, vec3 P) {
  vec2 px = 1.0 / uFull;
  float l1 = ssrDepth(uv - vec2(px.x, 0.0)), r1 = ssrDepth(uv + vec2(px.x, 0.0));
  float b1 = ssrDepth(uv - vec2(0.0, px.y)), t1 = ssrDepth(uv + vec2(0.0, px.y));
  vec3 dpdx = abs(c0 - l1) < abs(c0 - r1) ? P - ssrView(uv - vec2(px.x, 0.0), l1) : ssrView(uv + vec2(px.x, 0.0), r1) - P;
  vec3 dpdy = abs(c0 - b1) < abs(c0 - t1) ? P - ssrView(uv - vec2(0.0, px.y), b1) : ssrView(uv + vec2(0.0, px.y), t1) - P;
  return normalize(cross(dpdx, dpdy));
}
float ssrHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// a half vector of GGX's lobe round N (alpha = roughness²)
vec3 ssrGgx(vec3 N, float a, vec2 xi) {
  float phi = 6.2831853 * xi.x;
  float c = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y));
  float s = sqrt(max(0.0, 1.0 - c * c));
  vec3 up = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 tx = normalize(cross(up, N));
  vec3 ty = cross(N, tx);
  return normalize(tx * (s * cos(phi)) + ty * (s * sin(phi)) + N * c);
}
// a point of the ray: its uv (z: 1 on the screen), the buffer's z there minus its own (w)
vec4 ssrAt(vec3 Q) {
  vec4 c = uProj * vec4(Q, 1.0);
  if (c.w <= 0.0) return vec4(0.0, 0.0, -1.0, 0.0);
  vec2 q = c.xy / c.w * 0.5 + 0.5;
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) return vec4(q, -1.0, 0.0);
  float d = ssrDepth(q);
  if (d >= 1.0) return vec4(q, 0.0, -1.0);
  return vec4(q, 1.0, ssrView(q, d).z - Q.z);
}
// (WP-SSR2: the depth's normal bent by the normal map's detail, the material output's B and A: ssrDetail's)
vec3 ssrDetail(vec3 N, vec2 enc) {
  vec2 d = (floor(enc * 255.0 + 0.5) - 128.0) / 127.0 * (DET_RANGE * uDetail);
  float dz = abs(N.z) > 0.05 ? -(N.x * d.x + N.y * d.y) / N.z : 0.0;
  vec3 Nd = normalize(N + vec3(d, dz));
  return dot(Nd, N) > 0.2 ? Nd : N;
}
// (WP-SSR2: the hierarchical march through the min-depth chain, ssrMarchHiZ's: the ray in screen space (its texels at
// the chain's first level), its inverse depth linear along it; up a level while it stays in front of a cell's nearest
// surface, down where it goes behind it; at the first level a candidate confirmed by the full-resolution depth)
bool hizTrace(vec3 O, vec3 R, out vec4 hs, out float hitT) {
  hs = vec4(0.0);
  hitT = -1.0;
  float tEnd = uMaxDist;
  if (R.z > 1e-6) tEnd = min(tEnd, (-uNear * 1.01 - O.z) / R.z * 0.999);
  if (tEnd <= 0.0 || -O.z <= uNear) return false;
  vec3 E = O + R * tEnd;
  vec4 c0 = uProj * vec4(O, 1.0), c1 = uProj * vec4(E, 1.0);
  if (c0.w <= 0.0 || c1.w <= 0.0) return false;
  vec2 p0 = (c0.xy / c0.w * 0.5 + 0.5) * uHiZSize;
  vec2 dp = (c1.xy / c1.w * 0.5 + 0.5) * uHiZSize - p0;
  float k0 = 1.0 / -O.z, k1 = 1.0 / -E.z, dk = k1 - k0;
  float len = max(abs(dp.x), abs(dp.y));
  if (len < 1e-3) return false;
  float eS = uHiZ.w / len, tex = 1.0 / len;
  float s = tex;
  int L = 0;
  int top = int(uHiZ.z + 0.5);
  ivec2 sz0 = ivec2(uHiZSize);
  for (int i = 0; i < MAX_HIZ; i++) {
    if (float(i) >= uHiZ.y || s > 1.0) break;
    vec2 p = p0 + dp * s;
    if (any(lessThan(p, vec2(0.0))) || any(greaterThanEqual(p, uHiZSize))) break;
    float cs = exp2(float(L));
    ivec2 lsz = max(sz0 >> L, ivec2(1));
    ivec2 cell = min(ivec2(floor(p / cs)), lsz - 1);
    float zmin = texelFetch(tHiZ, cell, L).r;
    vec2 bnd = (vec2(cell) + step(0.0, dp)) * cs;
    float sx = dp.x != 0.0 ? (bnd.x - p0.x) / dp.x : 1e30;
    float sy = dp.y != 0.0 ? (bnd.y - p0.y) / dp.y : 1e30;
    float sCell = max(s + eS, min(sx, sy) + eS);
    float zr = 1.0 / (k0 + dk * s);
    float sZ = zr >= zmin ? s : (dk < 0.0 ? (1.0 / zmin - k0) / dk : 1e30);
    if (sZ < sCell) {
      if (L > 0) {
        s = max(s, sZ);
        L--;
        continue;
      }
      float sh = max(s, sZ);
      float zh = 1.0 / (k0 + dk * sh);
      vec2 huv = (p0 + dp * sh) / uHiZSize;
      float d = ssrDepth(huv);
      float zs = d >= 1.0 ? 1e30 : -ssrView(huv, d).z;
      float err = zh - zs;
      float th = THICK + THICK_GROW * zs + abs(zh - 1.0 / (k0 + dk * max(0.0, sh - tex)));
      if (err >= 0.0 && err < th) {
        hs = vec4(huv, 1.0, err);
        hitT = sh * k1 / ((1.0 - sh) * k0 + sh * k1) * tEnd;
        return true;
      }
      s = sCell;
    } else {
      s = sCell;
      L = min(L + 1, top);
    }
  }
  return false;
}
void main() {
  vec2 uv = vUv;
  float d0 = ssrDepth(uv);
  vec4 mm = textureLod(tMat, uv, 0.0);
  vec2 m = mm.rg;
  if (d0 >= 1.0 || m.g < 0.25 || m.r >= uMaxRough) { gl_FragColor = vec4(0.0); return; }
  float rough = m.r, metal = clamp((m.g - 0.5) * 2.0, 0.0, 1.0);
  vec3 P = ssrView(uv, d0);
  // (Ng the depth's own normal: the surface's plane, its Fresnel, the start's offset; N bent by the detail: the ray alone)
  vec3 Ng = ssrNormal(uv, d0, P);
  vec3 V = normalize(P);
  if (dot(Ng, V) > 0.0) Ng = -Ng;
  vec3 N = Ng;
  // (WP-SSR2: the normal map's ripples, where the program wrote them; a bend that turns it from the eye refused)
  if (uDetail > 0.0) N = ssrDetail(Ng, mm.ba);
  if (dot(N, V) >= 0.0) N = Ng;
  // the ray: jittered by the roughness's lobe, a new sample each frame (the TAA's average is the glossy blur)
  vec2 xi = vec2(ssrHash(gl_FragCoord.xy + uFrame * vec2(17.0, 59.0)), ssrHash(gl_FragCoord.yx * 1.37 + uFrame * vec2(41.0, 7.0)));
  float a = rough * rough * JITTER;
  vec3 H = a > 1e-4 ? ssrGgx(N, a, xi) : N;
  vec3 R = reflect(V, H);
  // (never under the surface's own plane: the bent normal's mirror, else the depth's normal's)
  if (dot(R, N) <= 0.0 || dot(R, Ng) <= 0.0) R = reflect(V, N);
  if (dot(R, Ng) <= 0.0) R = reflect(V, Ng);
  vec3 O = P + Ng * BIAS;
  float prevT = 0.0, hitT = -1.0;
  vec4 hs = vec4(0.0);
  // (WP-SSR2: the hierarchical march where the tier has it; the linear one the fallback)
  if (uHiZ.x > 0.5) hizTrace(O, R, hs, hitT);
  else for (int i = 1; i <= MAX_STEPS; i++) {
    if (float(i) > uSteps) break;
    float t = pow(float(i) / uSteps, GROW) * uMaxDist;
    vec3 Q = O + R * t;
    vec4 s = ssrAt(Q);
    if (s.z < 0.0) break;
    // (the thickness, and the depth the ray went since the last sample: a long step that crossed the surface)
    float th = THICK + THICK_GROW * -Q.z + abs(R.z) * (t - prevT);
    if (s.z > 0.5 && s.w > 0.0 && s.w < th) {
      float lo = prevT, hi = t;
      hs = s;
      for (int k = 0; k < MAX_REFINE; k++) {
        if (float(k) >= uRefine) break;
        float mid = 0.5 * (lo + hi);
        vec4 sm = ssrAt(O + R * mid);
        if (sm.z > 0.5 && sm.w > 0.0) { hi = mid; hs = sm; } else lo = mid;
      }
      hitT = hi;
      break;
    }
    prevT = t;
  }
  if (hitT < 0.0) { gl_FragColor = vec4(0.0); return; }
  // the fades: the screen's edge, the ray's far end, a ray back to the eye, a hit far behind the buffer, the roughness
  vec2 h = hs.xy;
  float e = min(min(h.x, 1.0 - h.x), min(h.y, 1.0 - h.y));
  float thh = THICK + THICK_GROW * -(O + R * hitT).z;
  float conf = smoothstep(0.0, F_SCREEN, e) * (1.0 - smoothstep(1.0 - F_FAR, 1.0, hitT / uMaxDist))
    * (1.0 - smoothstep(F_TOWARD, F_TOWARD + 0.3, R.z)) * (1.0 - F_EDGE * clamp(hs.w / thh, 0.0, 1.0))
    * (1.0 - smoothstep(FADE_FROM, uMaxRough, rough));
  float f0 = mix(F0_DIEL, 1.0, metal);
  // (the depth's normal's Fresnel: a normal map's bend toward grazing does not make a dull surface a mirror)
  float fres = f0 + (1.0 - f0) * pow(1.0 - clamp(dot(Ng, -V), 0.0, 1.0), 5.0);
  float lift = 1.0 + WET_LIFT * uMatWx.x * smoothstep(UP_FROM, UP_TO, dot(Ng, uUp));
  float w = min(MAX_W, conf * fres * INTENSITY * lift);
  // (specular occlusion: a crease, the underside of an eave does not mirror what the ray found there)
  if (uSO > 0.0) {
    vec4 aoT = textureLod(tAO, uv, 0.0);
    float aoV = mix(1.0, aoT.r, uAOI);
    float so = soLagarde(dot(N, -V), aoV, rough);
    if (uBent > 0.0) so = mix(so, soCones(soBent(aoT.gb, -V), N, reflect(V, N), aoV, rough), uBent);
    w *= mix(1.0, so, uSO);
  }
  vec3 col = textureLod(tColor, h, 0.0).rgb;
  // (a metal's reflection in its own colour: the hue of what it was drawn with; none where it was drawn black, which
  // has no hue to give: the reflection is not put out by it)
  vec3 base = textureLod(tColor, uv, 0.0).rgb;
  float bl = dot(base, vec3(0.2126, 0.7152, 0.0722));
  vec3 tint = bl > 1e-3 ? clamp(base / bl, 0.0, 2.0) : vec3(1.0);
  col *= mix(vec3(1.0), tint, metal);
  // (WP-SSR2, second pass: ssrHitOK: the found surface in front of the start's plane, by the depth's normal (a ray off
  // a flat wall or a pane cannot meet that wall again nor what is behind it: the hierarchical march's false candidates
  // on big flat walls), the weight and colour finite. Else a miss: the pixel keeps the probe's or the sky's reflection
  // it was drawn with, never a black one)
  float dh = ssrDepth(h);
  if (dh >= 1.0 || !ssrHitOK(P, Ng, ssrView(h, dh), w, col) || !(w > 0.0)) { gl_FragColor = vec4(0.0); return; }
  col = clamp(col, vec3(0.0), vec3(6.0e4));
  gl_FragColor = vec4(col * w, w);
}`;

/** The composite (full resolution, blended over the frame: premultiplied): see the head. */
export const SSR_COMPOSITE = /* glsl */ `
#define DEPTH_K ${f(RULES.upsample.depthK)}
uniform sampler2D tSsr;
uniform highp sampler2D tDepth;
uniform mat4 uProjInv;
uniform vec2 uHalf;
uniform float uBilateral;
varying vec2 vUv;
float cz(vec2 uv, float d) { vec4 v = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return -v.z / v.w; }
void main() {
  if (uBilateral < 0.5) {
    vec4 b = texture2D(tSsr, vUv);
    gl_FragColor = any(isnan(b)) || any(isinf(b)) ? vec4(0.0) : clamp(b, vec4(0.0), vec4(6.0e4, 6.0e4, 6.0e4, 1.0));
    return;
  }
  float d = textureLod(tDepth, vUv, 0.0).r;
  if (d >= 1.0) { gl_FragColor = vec4(0.0); return; }
  float z = cz(vUv, d);
  vec2 p = vUv * uHalf - 0.5;
  vec2 fr = fract(p);
  ivec2 b = ivec2(floor(p));
  ivec2 top = ivec2(uHalf) - 1;
  vec4 acc = vec4(0.0);
  float ws = 0.0;
  for (int j = 0; j < 2; j++)
    for (int i = 0; i < 2; i++) {
      ivec2 k = clamp(b + ivec2(i, j), ivec2(0), top);
      vec2 kuv = (vec2(k) + 0.5) / uHalf;
      float kd = textureLod(tDepth, kuv, 0.0).r;
      float kz = kd >= 1.0 ? 1e9 : cz(kuv, kd);
      float wb = (i == 1 ? fr.x : 1.0 - fr.x) * (j == 1 ? fr.y : 1.0 - fr.y);
      float w = wb * exp(-abs(kz - z) / (DEPTH_K * z)) + 1e-5 * wb;
      acc += texelFetch(tSsr, k, 0) * w;
      ws += w;
    }
  vec4 r = acc / max(ws, 1e-6);
  // (WP-SSR2, second pass: what is not a finite number blends nothing: the frame as it was, never black)
  gl_FragColor = any(isnan(r)) || any(isinf(r)) ? vec4(0.0) : clamp(r, vec4(0.0), vec4(6.0e4, 6.0e4, 6.0e4, 1.0));
}`;

/**
 * (WP-SSR2) The min-depth chain, one level a draw (ssrHiZBuild's): uMode 0 the first level from the scene's depth (the
 * nearest linear distance of the frame's texels under each of its texels: 2 × 2 at half resolution), 1 a level from
 * the one below (the nearest of its 2 × 2, its odd column or row in the last texel). The level below is the same
 * texture, its base and top level set to that level alone while this one is drawn (no feedback loop: SSRPass.buildHiZ).
 */
export const SSR_HIZ_BUILD = /* glsl */ `
#define SKY ${f(RULES.hiz.sky)}
uniform highp sampler2D tDepth;
uniform highp sampler2D tPrev;
uniform mat4 uProjInv;
uniform vec2 uSrc;
uniform float uMode, uRes;
varying vec2 vUv;
float hzLin(float d) { vec4 v = uProjInv * vec4(0.0, 0.0, d * 2.0 - 1.0, 1.0); return -v.z / v.w; }
void main() {
  ivec2 o = ivec2(gl_FragCoord.xy);
  ivec2 sz = ivec2(uSrc);
  ivec2 top = sz - 1;
  float z = SKY;
  if (uMode < 0.5) {
    ivec2 a = ivec2(floor(vec2(o) / uRes));
    ivec2 b = max(a, ivec2(ceil(vec2(o + 1) / uRes)) - 1);
    for (int j = 0; j < 4; j++)
      for (int i = 0; i < 4; i++) {
        ivec2 q = a + ivec2(i, j);
        if (q.x > b.x || q.y > b.y) continue;
        float d = texelFetch(tDepth, min(q, top), 0).r;
        if (d < 1.0) z = min(z, hzLin(d));
      }
  } else {
    ivec2 mine = max(sz / 2, ivec2(1));
    ivec2 n = ivec2(o.x == mine.x - 1 && (sz.x & 1) == 1 ? 2 : 1, o.y == mine.y - 1 && (sz.y & 1) == 1 ? 2 : 1);
    for (int j = 0; j < 3; j++)
      for (int i = 0; i < 3; i++) {
        if (i > n.x || j > n.y) continue;
        z = min(z, texelFetch(tPrev, min(2 * o + ivec2(i, j), top), 0).r);
      }
  }
  gl_FragColor = vec4(clamp(z, 0.0, SKY), 0.0, 0.0, 1.0);
}`;

/**
 * (WP-SSR2) The blended surfaces' own trace, for their programs (render/windows.js's glass, render/ocean.js's sea:
 * ssrBlendPatch, or the uniforms and this text by hand). SSR_BLEND_UNIFORMS: tSsrBColor, tSsrBDepth the copy of the
 * opaque scene drawn so far (render/waterMirror.js capture, taken as the first of them is drawn); uSsrBProj, uSsrBProjInv
 * the camera's projection as the frame is drawn (the TAA's jitter in it: SSRPass.beforeScene); uSsrB: on (set for each
 * draw: the eye's camera, the copy taken with its depth, the tier's blend; render/waterMirror.js copyHook), the steps,
 * the halvings, the distance (m); uSsrBF: the frame (the start's jitter), the tier's blend on.
 *
 *   vec4 ssrBlendV(P, N)       P the surface's view position, N its normal (view; turned to the eye): → the colour the
 *                              reflected ray met in the copy, and the confidence (0: missed, off the screen, off)
 *   vec3 ssrOverV(refl, P, N)  the surface's own reflection (sky, probe, planar mirror) with what the ray found over it
 *   vec3 ssrOverW(refl, Pw, Nw) the same from world space (viewMatrix)
 *
 * (WP-DARKWALLS) The sea reads the same copy as its refraction's uWBehind and uWBehindDepth (render/waterSurface.js
 * WATER_UNIFORMS: render/waterMirror.js gives both the same textures), not two samplers more: ssrBlendGLSL('uWBehind',
 * 'uWBehindDepth', false) (SSR_BLEND_SEA_GLSL) and the trace's uniforms without the copy's (SSR_BLEND_TRACE_UNIFORMS):
 * 11 texture units, not 13 (test/textureUnits.test.js). The window glass has no such copy of its own: tSsrBColor, tSsrBDepth.
 */
/** The trace's uniforms but the copy's two textures (shared objects: SSR_BLEND_UNIFORMS has the same). */
export const SSR_BLEND_TRACE_UNIFORMS = {
  uSsrBProj: { value: new THREE.Matrix4() },
  uSsrBProjInv: { value: new THREE.Matrix4() },
  uSsrB: { value: new THREE.Vector4(0, 0, 0, 1) },
  uSsrBF: { value: new THREE.Vector2(0, 0) },
};
export const SSR_BLEND_UNIFORMS = {
  tSsrBColor: { value: null },
  tSsrBDepth: { value: null },
  ...SSR_BLEND_TRACE_UNIFORMS,
};

/**
 * The blended surfaces' trace (GLSL) reading the copy's colour from the sampler named color and its depth from depth;
 * declare: the two declared here (false: the program declares them itself, as the sea's WATER_SURFACE_GLSL does).
 */
export function ssrBlendGLSL(color = 'tSsrBColor', depth = 'tSsrBDepth', declare = true) {
  return /* glsl */ `
#define SSRB_MAX ${SSR_BLEND_MAX_STEPS}
#define SSRB_REFINE ${SSR_MAX_REFINE}
#define SSRB_GROW ${f(RULES.march.grow)}
#define SSRB_THICK ${f(RULES.march.thickness)}
#define SSRB_THICK_GROW ${f(RULES.march.thickGrow)}
#define SSRB_BIAS ${f(RULES.blended.bias)}
#define SSRB_SCREEN ${f(RULES.fade.screen)}
#define SSRB_FAR ${f(RULES.fade.far)}
#define SSRB_TOWARD ${f(RULES.fade.toward)}
#define SSRB_EDGE ${f(RULES.fade.edge)}
${declare ? `uniform sampler2D ${color};\nuniform highp sampler2D ${depth};` : `// (the copy: ${color}, ${depth}, declared by the program)`}
uniform mat4 uSsrBProj, uSsrBProjInv;
uniform vec4 uSsrB;
uniform vec2 uSsrBF;
vec3 ssrbView(vec2 uv, float d) {
  vec4 v = uSsrBProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}
// (a point of the ray: its uv, z 1 on the screen (−1 off it, 0 the sky), w the copy's z there minus its own)
vec4 ssrbAt(vec3 Q) {
  vec4 c = uSsrBProj * vec4(Q, 1.0);
  if (c.w <= 0.0) return vec4(0.0, 0.0, -1.0, 0.0);
  vec2 q = c.xy / c.w * 0.5 + 0.5;
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) return vec4(q, -1.0, 0.0);
  float d = textureLod(${depth}, q, 0.0).r;
  if (d >= 1.0) return vec4(q, 0.0, -1.0);
  return vec4(q, 1.0, ssrbView(q, d).z - Q.z);
}
vec4 ssrBlendV(vec3 P, vec3 N) {
  if (uSsrB.x < 0.5) return vec4(0.0);
  vec3 V = normalize(P);
  N = normalize(N);
  if (dot(N, V) > 0.0) N = -N;
  vec3 R = reflect(V, N);
  vec3 O = P + N * SSRB_BIAS;
  // (the samples' start jittered by the pixel and the frame: the TAA averages the banding away)
  vec3 jq = fract(vec3(gl_FragCoord.xyx + uSsrBF.x * vec3(17.0, 59.0, 17.0)) * 0.1031);
  jq += dot(jq, jq.yzx + 33.33);
  float jit = fract((jq.x + jq.y) * jq.z);
  float prevT = 0.0, hitT = -1.0;
  vec4 hs = vec4(0.0);
  for (int i = 1; i <= SSRB_MAX; i++) {
    if (float(i) > uSsrB.y) break;
    float t = pow((float(i) - 1.0 + jit) / uSsrB.y, SSRB_GROW) * uSsrB.w;
    vec3 Q = O + R * t;
    vec4 sa = ssrbAt(Q);
    if (sa.z < 0.0) break;
    float th = SSRB_THICK + SSRB_THICK_GROW * -Q.z + abs(R.z) * (t - prevT);
    if (sa.z > 0.5 && sa.w > 0.0 && sa.w < th) {
      float lo = prevT, hi = t;
      hs = sa;
      for (int k = 0; k < SSRB_REFINE; k++) {
        if (float(k) >= uSsrB.z) break;
        float mid = 0.5 * (lo + hi);
        vec4 sm = ssrbAt(O + R * mid);
        if (sm.z > 0.5 && sm.w > 0.0) { hi = mid; hs = sm; } else lo = mid;
      }
      hitT = hi;
      break;
    }
    prevT = t;
  }
  if (hitT < 0.0) return vec4(0.0);
  vec2 h = hs.xy;
  float e = min(min(h.x, 1.0 - h.x), min(h.y, 1.0 - h.y));
  float thh = SSRB_THICK + SSRB_THICK_GROW * -(O + R * hitT).z;
  float conf = smoothstep(0.0, SSRB_SCREEN, e) * (1.0 - smoothstep(1.0 - SSRB_FAR, 1.0, hitT / uSsrB.w))
    * (1.0 - smoothstep(SSRB_TOWARD, SSRB_TOWARD + 0.3, R.z)) * (1.0 - SSRB_EDGE * clamp(hs.w / thh, 0.0, 1.0));
  return vec4(clamp(textureLod(${color}, h, 0.0).rgb, vec3(0.0), vec3(6.0e4)), conf);
}
vec3 ssrOverV(vec3 refl, vec3 P, vec3 N) {
  vec4 hb = ssrBlendV(P, N);
  return mix(refl, hb.rgb, hb.a);
}
vec3 ssrOverW(vec3 refl, vec3 Pw, vec3 Nw) {
  return ssrOverV(refl, (viewMatrix * vec4(Pw, 1.0)).xyz, (viewMatrix * vec4(Nw, 0.0)).xyz);
}
`;
}

/** The window glass's trace: its own copy's samplers (tSsrBColor, tSsrBDepth). */
export const SSR_BLEND_GLSL = ssrBlendGLSL();
/** The sea's trace: its refraction's copy (uWBehind, uWBehindDepth, declared by WATER_SURFACE_GLSL before it). */
export const SSR_BLEND_SEA_GLSL = ssrBlendGLSL('uWBehind', 'uWBehindDepth', false);

/** A blended surface's patch (its shader in onBeforeCompile): the uniforms, the trace before its main. → shader */
export function ssrBlendPatch(sh) {
  Object.assign(sh.uniforms, SSR_BLEND_UNIFORMS);
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', SSR_BLEND_GLSL + '\nvoid main() {');
  return sh;
}

/**
 * The pass (render/post.js `ssr`, between TAA's motion and the media): the mip chain where the tier marches through it
 * (WP-SSR2), the trace into its own half-resolution target, then the composite blended over the frame (the read
 * buffer: no swap). Switched by post.js configure (enabled); configure(cfg) takes ssrConfig's numbers (and the blended
 * surfaces' trace's: SSR_BLEND_UNIFORMS); beforeScene(camera), before the scene is drawn, gives those the projection.
 */
export class SSRPass extends Pass {
  constructor(post) {
    super();
    this.post = post;
    this.needsSwap = false;
    this.enabled = false;
    this.cfg = ssrConfig(SSR_TIERS.high);
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.target.texture.name = 'ssr.trace';
    this.full = new THREE.Vector2(4, 4);
    this.frame = 0;
    this.upView = new THREE.Vector3(0, 1, 0);
    // (WP-SSR2: the min-depth chain at the trace's resolution: R16F, its levels drawn one by one: buildHiZ)
    this.hiz = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestMipmapNearestFilter, magFilter: THREE.NearestFilter });
    this.hiz.texture.name = 'ssr.hiz';
    this.hizLevels = 0;
    this.hizSize = new THREE.Vector2(4, 4);
    this.hizMat = new THREE.ShaderMaterial({
      name: 'ssr.hiz',
      uniforms: {
        tDepth: { value: null },
        tPrev: { value: null },
        uProjInv: { value: new THREE.Matrix4() },
        uSrc: { value: new THREE.Vector2(4, 4) },
        uMode: { value: 0 },
        uRes: { value: 0.5 },
      },
      vertexShader: VERT,
      fragmentShader: SSR_HIZ_BUILD,
      depthTest: false,
      depthWrite: false,
    });
    this.traceMat = new THREE.ShaderMaterial({
      name: 'ssr.trace',
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        tMat: { value: null },
        uProj: { value: new THREE.Matrix4() },
        uProjInv: { value: new THREE.Matrix4() },
        uUp: { value: this.upView },
        // (the scene's wetness, render/materials.js setMaterialWeather: the very uniform the materials read)
        uMatWx: MAT_GLOBAL.uMatWx,
        uFull: { value: this.full },
        uSteps: { value: 32 },
        uRefine: { value: 4 },
        uMaxDist: { value: 40 },
        uMaxRough: { value: 0.6 },
        uFrame: { value: 0 },
        tAO: { value: null },
        uSO: { value: 0 },
        uBent: { value: 0 },
        uAOI: { value: 1 },
        tHiZ: { value: this.hiz.texture },
        uHiZ: { value: new THREE.Vector4(0, 0, 0, RULES.hiz.eps) },
        uHiZSize: { value: this.hizSize },
        uNear: { value: 0.1 },
        uDetail: { value: RULES.detail.strength },
      },
      vertexShader: VERT,
      fragmentShader: SSR_TRACE,
      depthTest: false,
      depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      name: 'ssr.composite',
      uniforms: {
        tSsr: { value: this.target.texture },
        tDepth: { value: null },
        uProjInv: { value: new THREE.Matrix4() },
        uHalf: { value: new THREE.Vector2(4, 4) },
        uBilateral: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: SSR_COMPOSITE,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    this.traceQuad = new FullScreenQuad(this.traceMat);
    this.compQuad = new FullScreenQuad(this.compMat);
    this.hizQuad = new FullScreenQuad(this.hizMat);
  }

  /** The tier's numbers (ssrConfig's); the blended surfaces' trace with them (SSR_BLEND_UNIFORMS). */
  configure(cfg) {
    this.cfg = cfg;
    const U = this.traceMat.uniforms;
    U.uSteps.value = Math.max(1, cfg.steps || 1);
    U.uRefine.value = cfg.refine || 0;
    U.uMaxDist.value = cfg.maxDist || 1;
    U.uMaxRough.value = cfg.maxRough || 0;
    U.uHiZ.value.x = cfg.hiz ? 1 : 0;
    U.uHiZ.value.y = cfg.hizIters || 0;
    this.setBlend(cfg);
    this.setSize(this.full.x, this.full.y);
  }

  /** (WP-SSR2) The blended surfaces' trace: the tier's numbers, or off (cfg null, or its blend off). */
  setBlend(cfg) {
    const B = SSR_BLEND_UNIFORMS;
    const on = !!cfg?.on && !!cfg.blend;
    B.uSsrB.value.set(0, on ? cfg.blendSteps : 0, on ? cfg.blendRefine : 0, on ? cfg.blendDist : 1);
    B.uSsrBF.value.y = on ? 1 : 0;
    this.blendOn = on;
  }

  /**
   * (WP-SSR2) Before the scene is drawn (render/post.js render): the camera's projection as it is drawn this frame (the
   * TAA's jitter in it) for the blended surfaces' trace, and the frame for its jitter.
   */
  beforeScene(camera) {
    if (!this.blendOn || !camera) return;
    const B = SSR_BLEND_UNIFORMS;
    B.uSsrBProj.value.copy(camera.projectionMatrix);
    B.uSsrBProjInv.value.copy(camera.projectionMatrixInverse);
    B.uSsrBF.value.x = this.frame;
  }

  setSize(w, h) {
    this.full.set(Math.max(1, w), Math.max(1, h));
    const r = this.cfg?.res || 0.5;
    const W = Math.max(1, Math.ceil(w * r)), H = Math.max(1, Math.ceil(h * r));
    if (this.target.width !== W || this.target.height !== H) this.target.setSize(W, H);
    this.compMat.uniforms.uHalf.value.set(W, H);
    // (the chain's first level at the trace's resolution; its levels' storage made again with its size: three's mip framebuffers)
    const n = hizLevelCount(W, H);
    if (this.hiz.width !== W || this.hiz.height !== H || this.hizLevels !== n) {
      this.hiz.texture.mipmaps = Array.from({ length: n }, () => ({}));
      if (this.hiz.width !== W || this.hiz.height !== H) this.hiz.setSize(W, H);
      else this.hiz.dispose();
      this.hizLevels = n;
    }
    this.hizSize.set(W, H);
    this.traceMat.uniforms.uHiZ.value.z = n - 1;
  }

  /**
   * (WP-SSR2) The min-depth chain from the scene's depth: its first level from the depth, each further one from the one
   * below, a draw each into its level (three's setRenderTarget at a mip level, the viewport the level's). While a level
   * is drawn the texture's base and top level are the level below alone, so the one drawn into is not one it can
   * sample (WebGL's feedback rule); after, the whole chain for the trace. → whether the chain's levels could be set
   * (WP-SSR2, second pass: where not, the trace marches linearly this frame: an incomplete chain reads zeros)
   */
  buildHiZ(renderer, depth, camera) {
    const rt = this.hiz, n = this.hizLevels, B = this.hizMat.uniforms;
    const W = rt.width, H = rt.height;
    const gl = renderer.getContext?.();
    const range = (base, top) => {
      // (no context: a renderer stand-in, nothing to set)
      if (!gl) return true;
      const tex = renderer.properties?.get(rt.texture)?.__webglTexture;
      if (!tex) return false;
      renderer.state.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, base);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, top);
      return true;
    };
    B.tDepth.value = depth;
    B.uProjInv.value.copy(camera.projectionMatrixInverse);
    B.uRes.value = this.cfg?.res || 0.5;
    for (let L = 0; L < n; L++) {
      const w = Math.max(1, W >> L), h = Math.max(1, H >> L);
      B.uMode.value = L ? 1 : 0;
      if (L) B.uSrc.value.set(Math.max(1, W >> (L - 1)), Math.max(1, H >> (L - 1)));
      else B.uSrc.value.set(this.full.x, this.full.y);
      B.tPrev.value = L ? rt.texture : null;
      rt.viewport.set(0, 0, w, h);
      renderer.setRenderTarget(rt, 0, L);
      if (L) range(L - 1, L - 1);
      this.hizQuad.render(renderer);
    }
    rt.viewport.set(0, 0, W, H);
    B.tPrev.value = null;
    return range(0, n - 1);
  }

  render(renderer, writeBuffer, readBuffer) {
    const P = this.post;
    const S = P.sceneTarget ?? readBuffer;
    const mat = S.textures?.[2];
    if (!mat || !S.depthTexture) return;
    const cam = P.camera;
    const U = this.traceMat.uniforms;
    // (the camera's projection as the scene was drawn this frame: jittered by the TAA)
    U.uProj.value.copy(cam.projectionMatrix);
    U.uProjInv.value.copy(cam.projectionMatrixInverse);
    this.upView.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
    U.tColor.value = readBuffer.texture;
    U.tDepth.value = S.depthTexture;
    U.tMat.value = mat;
    U.uFrame.value = this.frame = (this.frame + 1) % 1024;
    // (AAA-24: the reflection under the AO's specular occlusion where the tier has it and the AO ran: render/specularOcclusion.js)
    const so = P.soOn && P.ao?.enabled && P.ao.pdRenderTarget ? P.soStrength || 0 : 0;
    U.tAO.value = so ? P.ao.pdRenderTarget.texture : null;
    U.uSO.value = so;
    U.uBent.value = so && P.ao?.userData?.bent ? P.bentStrength || 0 : 0;
    U.uAOI.value = P.ao?.blendIntensity ?? 1;
    U.uNear.value = cam.near ?? 0.1;
    const auto = renderer.autoClear;
    try {
      renderer.autoClear = true;
      // (WP-SSR2: the chain first, where the tier marches through it)
      const chain = !!this.cfg?.hiz && this.hizLevels > 0 && this.buildHiZ(renderer, S.depthTexture, cam) !== false;
      U.uHiZ.value.x = chain ? 1 : 0;
      renderer.setRenderTarget(this.target);
      renderer.autoClear = true;
      this.traceQuad.render(renderer);
      // the composite over the frame; the scene's depth read only where it is not the target drawn into (after the AO)
      const C = this.compMat.uniforms;
      const bilateral = S !== readBuffer;
      C.tDepth.value = bilateral ? S.depthTexture : null;
      C.uBilateral.value = bilateral ? 1 : 0;
      C.uProjInv.value.copy(cam.projectionMatrixInverse);
      renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
      renderer.autoClear = false;
      this.compQuad.render(renderer);
    } finally {
      renderer.autoClear = auto;
    }
  }

  dispose() {
    this.target.dispose();
    this.hiz.dispose();
    this.traceMat.dispose();
    this.compMat.dispose();
    this.hizMat.dispose();
    this.traceQuad.dispose();
    this.compQuad.dispose();
    this.hizQuad.dispose();
  }
}
