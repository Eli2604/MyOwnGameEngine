import RULES from '../files/rules/snow.json' with { type: 'json' };
import { MATERIALS } from '../sim/materials.js';
import { SNOW_GROUND } from '../sim/snow.js';

/**
 * The snow's look up close and far (FEAT-362, AAA-16; drawn by render/snow.js), its numbers in
 * src/files/rules/snow.json:
 *
 *  - The close layer: a height (m) and its normal, by the tier (detail 0..3): the grain (coarser where it
 *    melts), the wind's ripples, sastrugi (ridges cut by the wind, along it), soft lumps and hollows (the
 *    hollows a little darker), the crystals' facets glinting in the sun (each fixed in the world, lit
 *    from one place and not the next, clamped so none blooms into a firefly the temporal AA smears).
 *    Each scale fades where it is under a few pixels, and all of it from the tier's near to its far (m);
 *    past that a calm macro variation (brightness, a little hue) is left: no distance a flat white.
 *  - Its light: the sky's light (what lights the shade) tinted blue, a soft glow through it to its shaded
 *    side, its direct light eased off under a high sun (the far snow at noon on the tone curve's shoulder:
 *    AAA-16 (1)); its albedo physical (fresh ~0.88, never 1).
 *  - Not uniform: thin, the ground's bumps and the grass show through in specks (hollows hold it first);
 *    wet where it melts (sim/snow.js S.wet: greyer, coarser, glossier); grey by traffic (packed by feet and
 *    wheels: sim/groundMarks.js packs the field) and near paved ground (roads, paths); a berm pushed up at
 *    a print's or a rut's edge.
 *  - Its own edge (AAA-16 (2)): edgeCells, the cells where its cover ends.
 *
 *   SNOW_LOOK                     the rules
 *   snowTier(name)                { detail, near, far } of a tier
 *   detailWeight(dist, tier)      1 near .. 0 far: the close layer's share at a distance (m)
 *   luminance(rgb), snowAlbedo(packed, wet, dirt)   (as the shader mixes it, before its noise)
 *   highSunK(sinEl)               × the snow's direct light by the sun's height
 *   coverShows(depth, n, nb, bump, speck), coverShare(depth)   thin snow: drawn there? share drawn
 *   pavedMask(S, w), roadNear(S, mask), edgeCells(S, w), cellExtras(S, ctx, out)   per cell (render/snow.js uSnow2)
 *   snowFragHead(), SNOW_SUN_GLSL, ...   the shader's parts
 */
export const SNOW_LOOK = RULES;

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;

/** A tier's close layer: { detail 0..3, near m, far m } (unknown: high's). */
export function snowTier(name) {
  return RULES.tiers[name] ?? RULES.tiers.high;
}

/** The close layer's share at dist m (1 within near, 0 past far; none on a tier without it). */
export function detailWeight(dist, tier) {
  if (!tier || !(tier.detail > 0) || !(tier.far > 0)) return 0;
  return 1 - smooth(tier.near, tier.far, dist);
}

export const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Its albedo (linear rgb) packed 0..1, wet 0..1, dirt 0..1, as the shader mixes it (before its noise and macro). */
export function snowAlbedo(packed = 0, wet = 0, dirt = 0) {
  const A = RULES.albedo;
  const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  let c = mix(A.fresh, A.packed, packed);
  c = mix(c, A.wet, wet * 0.85);
  return mix(c, A.dirty, dirt);
}

/** × the snow's direct light with the sun at sin(elevation) sinEl (1 low, highSun.k high). */
export function highSunK(sinEl) {
  const H = RULES.light.highSun;
  const t = smooth(Math.sin((H.el0 * Math.PI) / 180), Math.sin((H.el1 * Math.PI) / 180), sinEl);
  return 1 + (H.k - 1) * t;
}

/**
 * Is thin snow drawn at a point (as the shader's discard)? depth m; n, nb its patches' noises; bump the
 * ground's lumps there (0 a hollow, 1 a rise), speck a fine noise (the grass's tufts, clods): 0..1 each.
 */
export function coverShows(depth, n, nb, bump, speck, detail = 1) {
  const cut = 0.001 + 0.006 * n + 0.003 * nb;
  const thin = detail > 0 ? RULES.cover.thin * (0.25 + 0.75 * bump) * speck : 0;
  return depth >= Math.max(cut, thin);
}

/** The share of thin snow drawn at depth m (over its noises: a fixed lattice), the ground's specks through it. */
export function coverShare(depth, detail = 1) {
  let k = 0, all = 0;
  const q = [0.1, 0.3, 0.5, 0.7, 0.9];
  for (const n of q) for (const nb of q) for (const b of q) for (const s of q) (all++, (k += coverShows(depth, n, nb, b, s, detail) ? 1 : 0));
  return k / all;
}

const PAVED = new Set(RULES.marks.paved);

/** Per snow cell: 1 where its ground is paved (a road, a path, a yard's flags), else 0. */
export function pavedMask(S, w) {
  const out = new Uint8Array(S.sx * S.sz);
  if (!w?.mat) return out;
  for (let j = 0; j < out.length; j++) {
    let i = S.top ? S.top[j] : -1;
    if (i < 0 && w.colTop && w.idx && S.k) {
      const x = j % S.sx, z = (j - x) / S.sx;
      const cx = Math.floor(x / S.k), cz = Math.floor(z / S.k);
      const y = w.colTop[cx + w.nx * cz];
      if (y >= 0) i = w.idx(cx, y, cz);
    }
    if (i >= 0 && PAVED.has(MATERIALS[w.mat[i]]?.name)) out[j] = 1;
  }
  return out;
}

/** Per cell 1 on paved ground .. 0 at marks.reach m from it (a two-pass chamfer distance). */
export function roadNear(S, mask) {
  const { sx, sz, sh } = S;
  const n = sx * sz;
  const D = new Float32Array(n).fill(1e9);
  for (let j = 0; j < n; j++) if (mask[j]) D[j] = 0;
  const d1 = sh, d2 = sh * Math.SQRT2;
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      const j = x + sx * z;
      let v = D[j];
      if (x > 0) v = Math.min(v, D[j - 1] + d1);
      if (z > 0) {
        v = Math.min(v, D[j - sx] + d1);
        if (x > 0) v = Math.min(v, D[j - sx - 1] + d2);
        if (x < sx - 1) v = Math.min(v, D[j - sx + 1] + d2);
      }
      D[j] = v;
    }
  for (let z = sz - 1; z >= 0; z--)
    for (let x = sx - 1; x >= 0; x--) {
      const j = x + sx * z;
      let v = D[j];
      if (x < sx - 1) v = Math.min(v, D[j + 1] + d1);
      if (z < sz - 1) {
        v = Math.min(v, D[j + sx] + d1);
        if (x < sx - 1) v = Math.min(v, D[j + sx + 1] + d2);
        if (x > 0) v = Math.min(v, D[j + sx - 1] + d2);
      }
      D[j] = v;
    }
  const R = RULES.marks.reach;
  const out = new Float32Array(n);
  for (let j = 0; j < n; j++) out[j] = D[j] >= R ? 0 : 1 - smooth(0, R, D[j]);
  return out;
}

/**
 * The cells where the snow's cover ends (AAA-16 (2)): each cell no snow can lie on (cover 0) next to one
 * it can, with the mean bed of its covered neighbours (its vertex stands there) and those neighbours
 * (its depth there is −edgeSink × theirs: the edge, where the depth crosses 0, half way, smooth across
 * the cells, not along their squares). → { cells: Int32Array, base: Float32Array, nb: Int32Array (8 a cell, −1 none) }
 */
export function edgeCells(S, w) {
  const { sx, sz, cover, base } = S;
  const lim = (w?.h ?? 0.2) * 2.6;
  const cells = [], bases = [], nbs = [];
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      const j = x + sx * z;
      if (cover[j]) continue;
      const nb = [];
      let sum = 0;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const X = x + dx, Z = z + dz;
          if (X < 0 || Z < 0 || X >= sx || Z >= sz) continue;
          const q = X + sx * Z;
          if (cover[q]) (nb.push(q), (sum += base[q]));
        }
      if (!nb.length) continue;
      // (neighbours on one level: not the foot of a wall's snow and the roof's at once)
      const b = sum / nb.length;
      if (nb.some((q) => Math.abs(base[q] - b) > lim)) continue;
      cells.push(j);
      bases.push(b);
      for (let k = 0; k < 8; k++) nbs.push(k < nb.length ? nb[k] : -1);
    }
  return { cells: Int32Array.from(cells), base: Float32Array.from(bases), nb: Int32Array.from(nbs) };
}

/** A box blur ±r cells of a field (x then z, running sums). */
function boxBlur(src, sx, sz, r, tmp = new Float32Array(src.length), out = new Float32Array(src.length)) {
  if (r < 1) return src;
  for (let z = 0; z < sz; z++) {
    let s = 0;
    const row = sx * z;
    for (let x = -r; x <= r; x++) if (x >= 0 && x < sx) s += src[row + x];
    for (let x = 0; x < sx; x++) {
      tmp[row + x] = s / (2 * r + 1);
      const a = x - r, b = x + r + 1;
      if (a >= 0) s -= src[row + a];
      if (b < sx) s += src[row + b];
    }
  }
  for (let x = 0; x < sx; x++) {
    let s = 0;
    for (let z = -r; z <= r; z++) if (z >= 0 && z < sz) s += tmp[x + sx * z];
    for (let z = 0; z < sz; z++) {
      out[x + sx * z] = s / (2 * r + 1);
      const a = z - r, b = z + r + 1;
      if (a >= 0) s -= tmp[x + sx * a];
      if (b < sz) s += tmp[x + sx * b];
    }
  }
  return out;
}

/**
 * Per cell what the shader reads besides depth, density and bed (render/snow.js uSnow2), into out (RGBA
 * float, 4 a cell): r wet (0..1), g dirt (0..1: traffic's and the roads'), b the berm (m) at a print's or a
 * rut's edge, a the edge's depth (m, ≤ 0: the cells where the cover ends; added to the depth there).
 * ctx: { road: roadNear's (or null), edges: edgeCells' (or null) } (its scratch arrays kept on it between calls). Writes the edge cells' bed into bedOut
 * (Float32Array, a cell's at j; only theirs). → out
 */
export function cellExtras(S, ctx, out, bedOut = null) {
  const { sx, sz, depth, rho } = S;
  const n = sx * sz;
  const M = RULES.marks;
  const wet = S.wet;
  // (scratch kept on ctx: this runs a few times a second over every cell)
  const scr = ctx && ctx.pk?.length === n ? ctx : null;
  const pk = scr ? scr.pk : new Float32Array(n);
  if (ctx && !scr) Object.assign(ctx, { pk, tmp: new Float32Array(n), blur: new Float32Array(n) });
  let any = false;
  for (let j = 0; j < n; j++) {
    const p = depth[j] > 0 ? smooth(M.packed0, M.packed1, rho[j]) : 0;
    pk[j] = p;
    if (p > 0) any = true;
  }
  const traffic = any ? boxBlur(pk, sx, sz, M.blur, ctx?.tmp, ctx?.blur) : pk;
  const road = ctx?.road ?? null;
  for (let j = 0; j < n; j++) {
    const o = j * 4;
    out[o] = wet ? wet[j] : 0;
    out[o + 1] = Math.min(1, Math.max(Math.min(1, traffic[j] * 1.6) * M.traffic, road ? road[j] * M.road : 0));
    out[o + 2] = 0;
    out[o + 3] = 0;
  }
  // the berms: an unpacked cell next to a packed one (a print, a rut) gets what was pressed out of it, piled
  if (any)
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        const j = x + sx * z;
        if (pk[j] > 0.3 || !(depth[j] > 0.005)) continue;
        let r = 0;
        if (x > 0 && pk[j - 1] > 0.3) r = Math.max(r, (depth[j] - depth[j - 1]) * pk[j - 1]);
        if (x < sx - 1 && pk[j + 1] > 0.3) r = Math.max(r, (depth[j] - depth[j + 1]) * pk[j + 1]);
        if (z > 0 && pk[j - sx] > 0.3) r = Math.max(r, (depth[j] - depth[j - sx]) * pk[j - sx]);
        if (z < sz - 1 && pk[j + sx] > 0.3) r = Math.max(r, (depth[j] - depth[j + sx]) * pk[j + sx]);
        if (r > 0) out[j * 4 + 2] = Math.min(M.rimMax, r * M.rim);
      }
  const E = ctx?.edges;
  if (E)
    for (let k = 0; k < E.cells.length; k++) {
      const j = E.cells[k];
      let s = 0, c = 0, wsum = 0;
      for (let t = 0; t < 8; t++) {
        const q = E.nb[k * 8 + t];
        if (q < 0) break;
        s += depth[q];
        wsum += out[q * 4 + 1];
        c++;
      }
      out[j * 4 + 3] = -RULES.edge.edgeSink * (c ? s / c : 0);
      out[j * 4 + 1] = c ? wsum / c : 0;
      if (bedOut) bedOut[j] = E.base[k];
    }
  return out;
}

/* ------------------------------------------------------------------ the shader's parts */

const D = RULES.detail, L = RULES.light, A = RULES.albedo, MC = RULES.macro;

/** The fragment's head: the noises, the close layer's height, the constants (the tier's SNOW_DETAIL a define). */
export function snowFragHead() {
  const G = D.glint;
  return /* glsl */ `
varying float vDepth;
varying float vRho;
varying float vWet;
varying float vDirt;
varying vec3 vSnowPos;
uniform vec2 uSnowFade; // the close layer from near to far (m)
#ifndef SNOW_DETAIL
#define SNOW_DETAIL 1
#endif
// (a hash without sin: the fine scales' lattice runs to a few hundred thousand over a big world, where sin's was noise of its own)
float snowHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float snowNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x), mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1, 1)), f.x), f.y);
}
// the drifts' swell and the old ripples and grain, as a height (m), each scale faded out where it is under a
// few pixels (fw m a pixel: no shimmer), the swell (3 m) kept far off: far snow keeps its light and shade
float snowReliefLod(vec2 p, float fw) {
  vec2 q = vec2(p.x * 0.8 + p.y * 0.6, -p.x * 0.6 + p.y * 0.8);
  float rip = sin(q.x * 2.6 + snowNoise(q * 0.35) * 5.0) * 0.5 + 0.5;
  return rip * 0.045 * (1.0 - smoothstep(0.12, 0.5, fw)) + snowNoise(p * 0.3) * 0.25 * (1.0 - smoothstep(0.6, 2.0, fw))
    + snowNoise(p * 1.7) * 0.07 * (1.0 - smoothstep(0.1, 0.4, fw)) + snowNoise(p * 7.0) * 0.012 * (1.0 - smoothstep(0.02, 0.15, fw));
}
// the close layer (FEAT-362, src/files/rules/snow.json detail): lumps and hollows, sastrugi along the wind, its
// ripples, the grain (coarser wet), a finer crystal octave on ultra; × dk (the tier's near .. far), each scale by its pixels
float snowLumps(vec2 p) { return snowNoise(p * ${f(1 / D.lumps.scale)}) * 0.65 + snowNoise(p * ${f(2.3 / D.lumps.scale)}) * 0.35; }
float snowDetail(vec2 p, float fw, float dk, float wet) {
  float h = 0.0;
#if SNOW_DETAIL >= 1
  vec2 q = vec2(p.x * 0.8 + p.y * 0.6, -p.x * 0.6 + p.y * 0.8);
  h += (sin(q.x * ${f((2 * Math.PI) / D.ripples.wave)} + snowNoise(q * 1.3) * 4.0) * 0.5 + 0.5) * ${f(D.ripples.height)} * (1.0 - smoothstep(0.03, 0.12, fw)) * (1.0 - 0.7 * wet);
  float gs = ${f(1 / D.grain.scale)} / (1.0 + wet * ${f(D.grain.wetGrain - 1)});
  h += snowNoise(p * gs) * ${f(D.grain.height)} * (1.0 + wet) * (1.0 - smoothstep(0.004, 0.02 * (1.0 + wet), fw));
#endif
#if SNOW_DETAIL >= 2
  float r = 1.0 - abs(2.0 * snowNoise(vec2(q.x * ${f(1 / D.sastrugi.scale)}, q.y * ${f(0.25 / D.sastrugi.scale)})) - 1.0);
  h += pow(r, ${f(D.sastrugi.sharp)}) * ${f(D.sastrugi.height)} * (1.0 - smoothstep(0.15, 0.6, fw)) * (1.0 - wet);
  h += snowLumps(p) * ${f(D.lumps.height)} * (1.0 - smoothstep(0.25, 0.9, fw));
#endif
#if SNOW_DETAIL >= 3
  h += snowNoise(p * ${f(2.5 / D.grain.scale)} + 17.0) * ${f(D.grain.height * 0.45)} * (1.0 - smoothstep(0.002, 0.009, fw));
#endif
  return h * dk;
}
float snowDk = 0.0;      // the close layer's share here
float snowFw = 1.0;      // m a pixel
float snowCav = 1.0;     // a hollow's darkening
float snowGlint = 0.0;
vec3 snowGlintN = vec3(0.0);
float snowGlint2 = 0.0;
vec3 snowGlintN2 = vec3(0.0);
const vec3 SNOW_FRESH = ${v3(A.fresh)};
const vec3 SNOW_PACKED = ${v3(A.packed)};
const vec3 SNOW_WET = ${v3(A.wet)};
const vec3 SNOW_DIRTY = ${v3(A.dirty)};
const vec3 SNOW_SKY_TINT = ${v3(L.shadowTint)};
const float SNOW_GLINT_MAX = ${f(G.max)};
`;
}

/** Its colour (the color_fragment's end): albedo by packing, wet and dirt, the patches, the macro, the hollows; thin snow's specks. */
export function snowColorGlsl() {
  const C = RULES.cover;
  return /* glsl */ `
  {
    vec2 sp = vSnowPos.xz;
    snowFw = length(fwidth(sp));
    snowDk = SNOW_DETAIL > 0 ? 1.0 - smoothstep(uSnowFade.x, max(uSnowFade.x + 1.0, uSnowFade.y), length(vViewPosition)) : 0.0;
#ifdef SNOW_STEEP
    // (a join over a step steeper than snow lies on: cut there, along the slope's line, AAA-16 (2))
    vec3 fn = normalize(cross(dFdx(vSnowPos), dFdy(vSnowPos)));
    if (abs(fn.y) < ${f(Math.cos((RULES.edge.maxSlope * Math.PI) / 180))}) discard;
#endif
    // thin snow lies in patches (the ground shows between), deep snow everywhere (fresh snow covers paving or a
    // lawn by ~1 cm, half of it at ~4 mm); thinner than cover.thin the ground's bumps and the grass's tufts show
    // through in specks, the hollows holding it (render/snowLook.js coverShows)
    float n = snowNoise(sp * 3.1) * 0.6 + snowNoise(sp * 11.0) * 0.4;
    float nb = snowNoise(sp * 0.45);
    float bump = snowLumps(sp);
    float speck = snowNoise(sp * 21.0) * (1.0 - smoothstep(0.015, 0.05, snowFw)) * snowDk;
    float thinCut = SNOW_DETAIL > 0 ? ${f(C.thin)} * (0.25 + 0.75 * bump) * speck : 0.0;
    if (vDepth < max(0.001 + 0.006 * n + 0.003 * nb, thinCut)) discard;
    // fresh powder bright, packed snow (trodden, settled) greyer and bluer, wet greyer still, dirty by roads and
    // traffic (streaked); every one under a fresh snow's ~0.88 (Warren 1982; 0.93 went to a clipped white far off)
    float packed = clamp((vRho - 200.0) / 250.0, 0.0, 1.0);
    vec3 alb = mix(SNOW_FRESH, SNOW_PACKED, packed);
    alb = mix(alb, SNOW_WET, vWet * 0.85);
    float streak = snowNoise(vec2(sp.x * 0.9 + sp.y * 0.3, sp.y * 2.7 - sp.x * 0.4));
    alb = mix(alb, SNOW_DIRTY, clamp(vDirt * (0.65 + 0.7 * streak), 0.0, 1.0));
    // the macro: a calm variation far off (no distance a flat white)
    float mac = snowNoise(sp * ${f(1 / MC.scale)}) * 0.6 + snowNoise(sp * ${f(3.1 / MC.scale)}) * 0.4;
    alb *= 1.0 - ${f(MC.amount)} * mac;
    alb.b *= 1.0 + ${f(MC.hue)} * (snowNoise(sp * ${f(0.7 / MC.scale)} + 5.0) - 0.5);
    alb *= (0.94 + 0.06 * n) * (0.97 + 0.03 * nb);
    // (the hollows of the close layer a little darker: less of the sky reaches in)
    snowCav = SNOW_DETAIL >= 2 ? 1.0 - ${f(D.cavity)} * (1.0 - bump) * snowDk * (1.0 - smoothstep(0.25, 0.9, snowFw)) : 1.0;
    alb *= snowCav;
    alb *= mix(${f(C.thinGrey)}, 1.0, smoothstep(0.0, 0.06, vDepth));
    diffuseColor.rgb = alb;
  }`;
}

/** Its roughness: packed and wet snow smoother, glossier. */
export const SNOW_ROUGH_GLSL = /* glsl */ `
  roughnessFactor = mix(mix(0.85, 0.55, clamp((vRho - 200.0) / 250.0, 0.0, 1.0)), 0.4, vWet * 0.8);`;

/** Its normal: the old relief and the close layer's height, and the crystals' facets. */
export function snowNormalGlsl() {
  const G = D.glint;
  return /* glsl */ `
  {
    vec2 sp = vSnowPos.xz;
    float fw = snowFw;
    float soft = 1.0 - 0.6 * clamp((vRho - 200.0) / 250.0, 0.0, 1.0);
    if (fw < 2.0) {
      float e = max(0.004, fw * 0.7);
      float h0 = snowReliefLod(sp, fw) + snowDetail(sp, fw, snowDk, vWet);
      float hx = snowReliefLod(sp + vec2(e, 0.0), fw) + snowDetail(sp + vec2(e, 0.0), fw, snowDk, vWet);
      float hz = snowReliefLod(sp + vec2(0.0, e), fw) + snowDetail(sp + vec2(0.0, e), fw, snowDk, vWet);
      vec3 dn = vec3(-(hx - h0) / e, 0.0, -(hz - h0) / e) * soft;
      normal = normalize(normal + mat3(viewMatrix) * dn);
    }
#if SNOW_DETAIL > 0
    // a crystal's facet (fixed in the world: no swim), one in ~${Math.round(1 / G.share)} lit while it is over a pixel or two;
    // wet snow's grains glint less (rounded, a film)
    vec2 gc = floor(sp * ${f(G.cells)});
    float gsharp = 1.0 - smoothstep(0.01, 0.03, fw);
    float gw = soft * (1.0 - 0.7 * vWet);
    snowGlint = step(${f(1 - G.share)}, snowHash(gc)) * gsharp * ${f(G.k)} * gw;
    snowGlintN = mat3(viewMatrix) * (vec3(snowHash(gc + 7.1), snowHash(gc + 3.7), snowHash(gc + 1.3)) - 0.5) * 0.5;
#if SNOW_DETAIL >= 3
    vec2 gc2 = floor(sp * ${f(G.cells * 1.7)} + 0.37);
    snowGlint2 = step(${f(1 - G.share * 0.6)}, snowHash(gc2 + 11.0)) * (1.0 - smoothstep(0.006, 0.018, fw)) * ${f(G.k * 0.7)} * gw;
    snowGlintN2 = mat3(viewMatrix) * (vec3(snowHash(gc2 + 2.9), snowHash(gc2 + 5.3), snowHash(gc2 + 8.1)) - 0.5) * 0.6;
#endif
#endif
  }`;
}

/** (the sun's loop, after its light on the snow (shadowed): its glints (clamped), the light through it to the shaded side, its direct light under a high sun) */
export function snowSunGlsl() {
  const G = D.glint, H = L.highSun;
  return /* glsl */ `
{
  vec3 snowUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float hk = mix(1.0, ${f(H.k)}, smoothstep(${f(Math.sin((H.el0 * Math.PI) / 180))}, ${f(Math.sin((H.el1 * Math.PI) / 180))}, dot(directLight.direction, snowUp)));
  float nl = clamp(dot(geometryNormal, directLight.direction), 0.0, 1.0);
  reflectedLight.directDiffuse -= (1.0 - hk) * nl * directLight.color * BRDF_Lambert(material.diffuseColor);
  float sharp = mix(${f(G.sharpNear)}, ${f(G.sharpFar)}, smoothstep(0.004, 0.03, snowFw));
  vec3 gn = normalize(geometryNormal + snowGlintN);
  float gs = pow(max(dot(reflect(-directLight.direction, gn), geometryViewDir), 0.0), sharp) * snowGlint;
#if SNOW_DETAIL >= 3
  vec3 gn2 = normalize(geometryNormal + snowGlintN2);
  gs += pow(max(dot(reflect(-directLight.direction, gn2), geometryViewDir), 0.0), sharp) * snowGlint2;
#endif
  reflectedLight.directSpecular += directLight.color * min(gs, SNOW_GLINT_MAX) * nl;
  float wrapL = max(0.0, 0.5 - 0.5 * dot(geometryNormal, directLight.direction));
  reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * ${v3(L.glow)} * wrapL * ${f(L.glowK)};
}`;
}

/** After the lights: the sky's light (all the shade has) tinted blue: blue shadows on it. */
export const SNOW_SKY_GLSL = /* glsl */ `
  reflectedLight.indirectDiffuse *= SNOW_SKY_TINT;`;

/** The snow's land (SNOW_GROUND): for the joins over steps (render/snow.js build). */
export const snowGroundAt = (S, w, j) => S.top[j] >= 0 && SNOW_GROUND.has(MATERIALS[w.mat[S.top[j]]]?.name);
