/**
 * The procedural surfaces of the material library (render/pbr.js), as GLSL: each a function of a
 * point on its tile (uv in [0, 1), the tile `uTile` metres across) returning its albedo (linear),
 * height (0 deep .. 1 proud), roughness and metalness. Everything is periodic over the tile (the
 * noise lattices wrap with whole periods), so the baked tile repeats without a seam; the
 * renderer hides the repeat itself (hex tiling, render/pbr.js).
 *
 * Baked once at start-up into two texture arrays (one layer per material), on the GPU:
 *   A: albedo.rgb, height        B: normal.xy (from the height, its relief in metres), roughness, metalness
 * One small program per material and pass (`#define LAYER k`, `#define PASS p`), compiled in
 * parallel; the loops' bounds are uniforms (uOne, uOct), so the D3D compiler (ANGLE) keeps them as
 * loops instead of unrolling every noise octave and Voronoi neighbour into one huge program (that
 * took ~27 s for the library). The normals come from the height already baked (texture A).
 */

export const BAKE_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const BAKE_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uBase;      // the material's mean albedo (linear)
uniform float uTile;     // metres across the tile
uniform float uRelief;   // metres between the deepest and the proudest point
uniform float uTexel;    // 1 / the tile's size in texels
uniform float uSeed;
uniform int uOne;        // 1, as a uniform: loops the compiler cannot unroll
uniform int uOct;        // 7, likewise
uniform highp sampler2DArray uA; // (pass 1: the albedo + height already baked)
uniform float uLayer;
varying vec2 vUv;

struct Surf { vec3 a; float h; float r; float m; };

float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 h22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 h32(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }

// value noise, periodic over per (whole cells)
float vn(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = h12(mod(i, per) + uSeed), b = h12(mod(i + vec2(1.0, 0.0), per) + uSeed);
  float c = h12(mod(i + vec2(0.0, 1.0), per) + uSeed), d = h12(mod(i + vec2(1.0), per) + uSeed);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// fractal sum over the tile: f cells across at the first octave (whole numbers: it wraps)
float fbm(vec2 uv, vec2 f, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < uOct; i++) {
    if (i >= oct) break;
    s += a * vn(uv * f + float(i) * 7.31, f);
    n += a;
    a *= 0.5;
    f *= 2.0;
  }
  return s / n;
}
float ridged(vec2 uv, vec2 f, int oct) { return 1.0 - abs(2.0 * fbm(uv, f, oct) - 1.0); }
// cells (Voronoi), periodic: x the distance to the cell's border, y the cell's random id, z the distance to its point
vec3 vor(vec2 p, vec2 per, float jit) {
  vec2 n = floor(p), f = fract(p);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -uOne; j <= uOne; j++)
    for (int i = -uOne; i <= uOne; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = 0.5 + jit * (h22(mod(n + g, per) + uSeed) - 0.5);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  float bd = 8.0;
  for (int j = -2 * uOne; j <= 2 * uOne; j++)
    for (int i = -2 * uOne; i <= 2 * uOne; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = 0.5 + jit * (h22(mod(n + g, per) + uSeed) - 0.5);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 1e-5) bd = min(bd, dot(0.5 * (mr + r), normalize(r - mr)));
    }
  return vec3(bd, h12(mod(n + mg, per) + uSeed * 1.7), sqrt(md));
}
// blades of grass seen from above: short strokes in random directions, one per cell
float blades(vec2 p, vec2 per, float len, float wid, out float shade) {
  vec2 n = floor(p), f = fract(p);
  float best = 0.0;
  shade = 0.5;
  for (int j = -uOne; j <= uOne; j++)
    for (int i = -uOne; i <= uOne; i++) {
      vec2 g = vec2(float(i), float(j));
      vec3 r = h32(mod(n + g, per) + uSeed);
      vec2 q = f - g - r.xy;
      float ang = r.z * 6.2832;
      vec2 d = vec2(cos(ang), sin(ang));
      float t = clamp(dot(q, d), -len, len);
      float taper = 1.0 - abs(t) / len;
      float w = wid * taper;
      float b = 1.0 - smoothstep(w * 0.4, w, length(q - d * t));
      float hh = b * (0.45 + 0.55 * taper) * (0.6 + 0.4 * r.x);
      if (hh > best) { best = hh; shade = r.y; }
    }
  return best;
}

#if LAYER == 0
// ashlar: dressed blocks in courses, thin joints, the faces tooled and pillowed to chipped arrises
Surf surf(vec2 uv) {
  float rows = 5.0;
  float rv = uv.y * rows, row = floor(rv), fy = fract(rv);
  float nb = 3.0 + floor(h12(vec2(row, 3.0) + uSeed) * 2.0);
  float bx = fract(uv.x + h12(vec2(row, 9.0) + uSeed)) * nb, blk = floor(bx), fx = fract(bx);
  vec2 id = vec2(blk, row);
  float rnd = h12(id * 1.37 + uSeed);
  float W = uTile / nb, H = uTile / rows;
  float edge = min(min(fx, 1.0 - fx) * W, min(fy, 1.0 - fy) * H);
  float chip = fbm(uv, vec2(24.0), 4);
  float inS = smoothstep(0.006, 0.011, edge - (chip - 0.5) * 0.012);
  float pillow = smoothstep(0.0, 0.06, edge);
  float tool = fbm(uv + rnd, vec2(48.0), 5);
  Surf s;
  s.h = inS * (0.5 + 0.25 * pillow + 0.25 * tool) + (1.0 - inS) * 0.12 * fbm(uv, vec2(90.0), 3);
  vec3 st = uBase * (0.8 + 0.4 * rnd) * (0.82 + 0.36 * fbm(uv + rnd * 3.0, vec2(8.0), 5));
  st *= mix(vec3(1.0), vec3(1.06, 0.98, 0.88), h12(id + 4.1));
  st *= 1.0 - 0.18 * (1.0 - pillow);
  vec3 mortar = vec3(0.30, 0.285, 0.26) * (0.8 + 0.35 * fbm(uv, vec2(60.0), 3));
  s.a = mix(mortar, st, inS);
  s.r = mix(0.96, 0.7 + 0.22 * tool, inS);
  s.m = 0.0;
  return s;
}
#elif LAYER == 1
// rubble: rough field stones of every size in a deep, wide bed of mortar
Surf surf(vec2 uv) {
  vec3 v = vor(uv * vec2(7.0, 10.0), vec2(7.0, 10.0), 0.85);
  float wob = fbm(uv, vec2(30.0), 3);
  float st = smoothstep(0.035, 0.1, v.x + (wob - 0.5) * 0.05);
  float dome = smoothstep(0.0, 0.32, v.x);
  vec3 sc = uBase * (0.6 + 0.8 * v.y) * mix(vec3(1.0), vec3(1.1, 1.0, 0.84), h12(vec2(v.y * 37.0)));
  sc *= 0.82 + 0.36 * fbm(uv + v.y, vec2(24.0), 4);
  vec3 mortar = vec3(0.24, 0.225, 0.2) * (0.75 + 0.45 * fbm(uv, vec2(80.0), 3));
  Surf s;
  s.h = st * (0.45 + 0.4 * dome + 0.15 * fbm(uv, vec2(50.0), 3)) + (1.0 - st) * 0.1;
  s.a = mix(mortar, sc, st);
  s.r = mix(0.96, 0.78, st);
  s.m = 0.0;
  return s;
}
#elif LAYER == 2
// brick: stretcher bond, 13 courses a metre, 10 mm joints struck back; every brick its own firing
Surf surf(vec2 uv) {
  float rows = 13.0 * uTile, nb = 4.0 * uTile;
  float rv = uv.y * rows, row = floor(rv), fy = fract(rv);
  float bx = uv.x * nb + 0.5 * mod(row, 2.0), blk = floor(bx), fx = fract(bx);
  vec2 id = vec2(mod(blk, nb), row);
  float rnd = h12(id + uSeed);
  vec3 r3 = h32(id * 1.9 + uSeed);
  float W = uTile / nb, H = uTile / rows;
  float edge = min(min(fx, 1.0 - fx) * W, min(fy, 1.0 - fy) * H);
  float rough = fbm(uv, vec2(64.0), 4);
  float inB = smoothstep(0.0045, 0.0075, edge - (rough - 0.5) * 0.004);
  float pits = smoothstep(0.64, 0.72, fbm(uv + rnd, vec2(128.0), 3));
  Surf s;
  s.h = inB * (0.68 + 0.14 * smoothstep(0.0, 0.015, edge) + 0.18 * rough - 0.25 * pits) + (1.0 - inB) * (0.18 + 0.1 * rough);
  vec3 b = uBase * (0.7 + 0.6 * r3.x);
  b *= mix(vec3(1.0), vec3(0.62, 0.55, 0.62), step(0.86, r3.y));
  b = mix(b, b * vec3(1.15, 1.05, 0.88), r3.z * 0.5);
  b *= 0.84 + 0.32 * fbm(uv + r3.xy, vec2(16.0), 4);
  b *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.02, edge));
  vec3 mortar = vec3(0.34, 0.32, 0.28) * (0.75 + 0.45 * rough);
  s.a = mix(mortar, b, inB) * (1.0 - 0.35 * pits * inB);
  s.r = mix(0.96, 0.84, inB);
  s.m = 0.0;
  return s;
}
#elif LAYER == 3
// lime plaster: trowelled, a fine sand grain, hairline cracks, damp stains
Surf surf(vec2 uv) {
  float low = fbm(uv, vec2(3.0), 4), mid = fbm(uv, vec2(14.0), 4), fine = fbm(uv, vec2(160.0), 3);
  float crack = 1.0 - smoothstep(0.0, 0.01, abs(fbm(uv + 3.1, vec2(5.0), 5) - 0.5));
  crack *= smoothstep(0.5, 0.7, fbm(uv + 8.0, vec2(4.0), 3));
  Surf s;
  s.h = 0.55 + 0.3 * (mid - 0.5) + 0.2 * (fine - 0.5) - 0.4 * crack;
  vec3 a = uBase * (0.9 + 0.16 * low) * (0.94 + 0.12 * fine);
  a *= mix(vec3(1.0), vec3(0.82, 0.78, 0.7), smoothstep(0.55, 0.8, low) * 0.6);
  s.a = a * (1.0 - 0.55 * crack);
  s.r = 0.92 - 0.12 * fine;
  s.m = 0.0;
  return s;
}
#elif LAYER == 4
// planks: boards 20 cm wide along u, butt joints staggered, the grain and its figure, nail heads, weathered grey
Surf surf(vec2 uv) {
  float n = 10.0;
  float pv = uv.y * n, pl = floor(pv), fy = fract(pv);
  float len = 1.0 / (1.0 + floor(h12(vec2(pl, 1.0) + uSeed) * 2.0));
  float px = uv.x / len + h12(vec2(pl, 2.0) + uSeed), seg = floor(px), fx = fract(px);
  vec2 id = vec2(pl, mod(seg, 1.0 / len));
  float rnd = h12(id + uSeed);
  float g1 = fbm(uv, vec2(4.0, 160.0), 4);
  float fig = sin((fy * 2.0 + fbm(uv + rnd, vec2(3.0, 20.0), 4) * 5.0 + rnd * 10.0) * 6.2832 * 1.5);
  float grain = 0.5 + 0.5 * fig;
  float endM = min(fx, 1.0 - fx) * uTile * len;
  float sideM = min(fy, 1.0 - fy) * uTile / n;
  float gap = smoothstep(0.001, 0.004, sideM) * smoothstep(0.0005, 0.0025, endM);
  float nail = 1.0 - smoothstep(0.003, 0.0045, length(vec2(endM - 0.03, sideM - 0.05)));
  vec3 wood = uBase * (0.75 + 0.5 * rnd) * (0.8 + 0.25 * grain) * (0.82 + 0.36 * g1);
  wood = mix(wood, vec3(dot(wood, vec3(0.33))) * vec3(0.95, 0.97, 1.0), 0.45 * fbm(uv, vec2(6.0), 3));
  Surf s;
  s.h = gap * (0.55 + 0.12 * grain + 0.2 * g1 + 0.1 * smoothstep(0.0, 0.02, sideM));
  s.a = mix(vec3(0.015, 0.012, 0.01), wood, gap);
  s.a = mix(s.a, vec3(0.05, 0.045, 0.04), nail);
  s.r = mix(0.86 - 0.12 * grain, 0.6, nail);
  s.m = 0.4 * nail;
  return s;
}
#elif LAYER == 5
// beams: one long timber, the grain along u, checks opening along it, a knot here and there
Surf surf(vec2 uv) {
  float g = fbm(uv, vec2(3.0, 48.0), 5);
  float streak = fbm(uv, vec2(2.0, 220.0), 3);
  float check = 1.0 - smoothstep(0.0, 0.006, abs(fbm(uv + 1.7, vec2(2.0, 7.0), 4) - 0.5));
  check *= smoothstep(0.5, 0.66, fbm(uv + 5.0, vec2(6.0, 2.0), 3));
  vec3 k = vor(uv * vec2(3.0, 6.0), vec2(3.0, 6.0), 1.0);
  float knot = (1.0 - smoothstep(0.03, 0.07, k.z)) * step(0.7, k.y);
  float ring = 0.5 + 0.5 * sin(k.z * 120.0) * (1.0 - smoothstep(0.05, 0.14, k.z)) * step(0.7, k.y);
  Surf s;
  s.h = 0.6 + 0.2 * (g - 0.5) + 0.2 * (streak - 0.5) - 0.55 * check - 0.1 * knot;
  vec3 a = uBase * (0.7 + 0.5 * g) * (0.85 + 0.3 * streak) * (1.0 - 0.25 * ring);
  a = mix(a, uBase * 0.4, knot);
  s.a = a * (1.0 - 0.85 * check);
  s.r = 0.82 + 0.1 * streak;
  s.m = 0.0;
  return s;
}
#elif LAYER == 6
// bark (an oak's): long corky ridges up the trunk, broken across into blocks, split by deep dark
// fissures that branch and meet; the ridges' faces rough and cracked, paler and greyer on top, a
// green film of algae and grey-green lichen in patches
Surf surf(vec2 uv) {
  vec2 w = vec2(fbm(uv, vec2(4.0, 2.0), 3), fbm(uv + 3.0, vec2(4.0, 2.0), 3)) - 0.5;
  vec2 p = uv + w * vec2(0.06, 0.12);
  // the ridges: cells long up the trunk (along v), their borders the fissures
  vec3 v = vor(p * vec2(9.0, 2.0), vec2(9.0, 2.0), 0.95);
  float fis = 1.0 - smoothstep(0.0, 0.16, v.x);
  float ridge = smoothstep(0.02, 0.3, v.x);
  // broken across: shallower cracks between the blocks of a ridge
  vec3 c = vor(p * vec2(9.0, 7.0) + 0.5, vec2(9.0, 7.0), 0.8);
  float crk = (1.0 - smoothstep(0.0, 0.1, c.x)) * 0.5;
  float cork = fbm(uv, vec2(60.0, 30.0), 4);
  float fine = vn(uv * vec2(260.0, 130.0), vec2(260.0, 130.0));
  Surf s;
  s.h = 0.08 + 0.72 * ridge * (0.85 + 0.15 * v.y) - 0.12 * crk * ridge + 0.14 * cork + 0.06 * fine;
  vec3 a = uBase * (0.62 + 0.25 * v.y + 0.45 * cork) * (0.9 + 0.2 * fine);
  // (the ridges' tops weathered greyer and paler, the fissures dark and warm: narrow, as an oak's
  // are, so the bark reads as its ridges lit and not as a dark mass)
  a = mix(a, vec3(dot(a, vec3(0.33))) * vec3(1.05, 1.02, 0.96) * 1.3, smoothstep(0.5, 0.9, s.h) * 0.5);
  float fis2 = 1.0 - smoothstep(0.0, 0.09, v.x);
  a = mix(a, uBase * vec3(0.22, 0.2, 0.18), fis2 * 0.85);
  a *= 1.0 - 0.1 * crk * ridge;
  float alg = smoothstep(0.6, 0.8, fbm(uv + 9.0, vec2(5.0), 4));
  a = mix(a, vec3(0.07, 0.09, 0.035), alg * 0.35 * ridge);
  // lichen: soft grey-green crusts over the ridges in patches (were bright dots, read as noise)
  float lp = fbm(uv + 17.0, vec2(6.0, 3.0), 4) + 0.12 * (fine - 0.5);
  float lichen = smoothstep(0.6, 0.7, lp) * ridge;
  s.a = mix(a, a * vec3(1.3, 1.42, 1.18) + vec3(0.02, 0.025, 0.015), lichen * 0.55);
  s.r = mix(0.88, 0.97, fis2);
  s.m = 0.0;
  return s;
}
#elif LAYER == 7
// soil: clods and crumbs, a few pebbles, paler where it has dried
Surf surf(vec2 uv) {
  float f1 = fbm(uv, vec2(6.0), 5), f2 = fbm(uv, vec2(50.0), 4);
  float clod = smoothstep(0.0, 0.25, vor(uv * 24.0, vec2(24.0), 1.0).x);
  vec3 p = vor(uv * 60.0, vec2(60.0), 1.0);
  float peb = step(0.86, p.y) * (1.0 - smoothstep(0.2, 0.42, p.z));
  Surf s;
  s.h = 0.1 + 0.35 * f1 + 0.3 * clod * f2 + 0.3 * peb;
  vec3 a = uBase * (0.72 + 0.56 * f1) * (0.82 + 0.36 * f2) * (0.85 + 0.15 * clod);
  a = mix(a, vec3(0.2, 0.18, 0.15) * (0.7 + 0.6 * p.y), peb);
  s.a = mix(a, a * vec3(1.35, 1.25, 1.1), smoothstep(0.6, 0.78, fbm(uv + 2.0, vec2(8.0), 4)) * 0.5);
  s.r = 0.96 - 0.12 * peb;
  s.m = 0.0;
  return s;
}
#elif LAYER == 8
// turf seen from above: blades in every direction over soil, thin in patches, yellowed in others
Surf surf(vec2 uv) {
  float sh1, sh2, sh3;
  float b1 = blades(uv * 90.0, vec2(90.0), 0.9, 0.22, sh1);
  float b2 = blades(uv * 140.0 + 0.5, vec2(140.0), 0.9, 0.24, sh2);
  float b3 = blades(uv * 56.0 + 0.25, vec2(56.0), 1.0, 0.16, sh3);
  float bl = max(b1, max(b2 * 0.85, b3));
  float sh = b1 >= b2 * 0.85 && b1 >= b3 ? sh1 : b3 >= b2 * 0.85 ? sh3 : sh2;
  float patchy = fbm(uv, vec2(5.0), 4);
  float dens = smoothstep(0.22, 0.55, patchy + 0.18);
  vec3 soil = vec3(0.075, 0.055, 0.035) * (0.7 + 0.6 * fbm(uv, vec2(40.0), 3));
  float dry = smoothstep(0.5, 0.8, fbm(uv + 4.0, vec2(7.0), 4));
  vec3 g = uBase * (0.55 + 0.9 * sh) * mix(vec3(1.0), vec3(1.5, 1.25, 0.55), dry * 0.7);
  float cover = clamp(bl * 1.7 * dens + dens * 0.4, 0.0, 1.0);
  Surf s;
  s.a = mix(soil, g * (0.45 + 0.7 * bl), cover);
  s.h = 0.12 + 0.88 * bl * (0.4 + 0.6 * dens);
  s.r = 0.94 - 0.12 * bl;
  s.m = 0.0;
  return s;
}
#elif LAYER == 9 || LAYER == 10
// sand: fine grains, wind ripples, a fleck of shell; (wet) darker, smoother and glossy, water in the hollows
Surf surf(vec2 uv) {
  float grain = vn(uv * 700.0, vec2(700.0));
  float g2 = fbm(uv, vec2(120.0), 3);
  float rip = 0.5 + 0.5 * sin((uv.y * 24.0 + fbm(uv, vec2(4.0, 3.0), 4) * 2.5) * 6.2832);
  vec3 c = vor(uv * 40.0, vec2(40.0), 1.0);
  float shell = step(0.94, c.y) * (1.0 - smoothstep(0.08, 0.2, c.z));
  Surf s;
  s.a = uBase * (0.88 + 0.18 * fbm(uv, vec2(6.0), 4)) * (0.88 + 0.24 * grain) * (0.95 + 0.1 * rip);
  s.a = mix(s.a, vec3(0.75, 0.7, 0.62), shell);
#if LAYER == 9
  s.h = 0.5 + 0.18 * (rip - 0.5) + 0.15 * (g2 - 0.5) + 0.1 * (grain - 0.5) + 0.2 * shell;
  s.r = 0.96;
#else
  s.h = 0.5 + 0.08 * (rip - 0.5) + 0.06 * (g2 - 0.5) + 0.03 * (grain - 0.5) + 0.15 * shell;
  float pool = smoothstep(0.42, 0.38, s.h);
  s.h = max(s.h, 0.4);
  s.r = mix(0.32 + 0.1 * grain, 0.06, pool);
  s.a *= mix(1.0, 0.8, pool);
#endif
  s.m = 0.0;
  return s;
}
#elif LAYER == 11
// gravel: pebbles of grey, brown and white, rounded, in grit
Surf surf(vec2 uv) {
  vec3 v = vor(uv * 18.0, vec2(18.0), 0.9);
  vec3 v2 = vor(uv * 31.0 + 0.5, vec2(31.0), 0.9);
  float s1 = smoothstep(0.0, 0.2, v.x), s2 = smoothstep(0.0, 0.16, v2.x) * step(0.45, v2.y);
  bool big = s1 >= s2 * 0.8;
  float peb = big ? s1 : s2 * 0.8;
  float id = big ? v.y : v2.y;
  vec3 pc = mix(vec3(0.24, 0.235, 0.225), vec3(0.36, 0.28, 0.2), step(0.5, fract(id * 7.0)));
  pc = mix(pc, vec3(0.55, 0.53, 0.5), step(0.82, fract(id * 13.0)));
  pc *= (0.7 + 0.6 * fract(id * 3.7)) * (0.85 + 0.3 * fbm(uv, vec2(80.0), 3)) * (uBase / vec3(0.2));
  vec3 grit = uBase * 0.45 * (0.7 + 0.6 * fbm(uv, vec2(150.0), 3));
  Surf s;
  s.h = 0.12 + 0.88 * peb * (0.75 + 0.25 * fbm(uv, vec2(60.0), 3));
  s.a = mix(grit, pc, smoothstep(0.0, 0.12, peb));
  s.r = mix(0.96, 0.62, smoothstep(0.0, 0.3, peb));
  s.m = 0.0;
  return s;
}
#elif LAYER == 12
// cobbles: set stones worn smooth on top, sand and dirt (and a little green) in the joints
Surf surf(vec2 uv) {
  vec3 v = vor(uv * 12.0, vec2(12.0), 0.55);
  float wob = fbm(uv, vec2(40.0), 3);
  float st = smoothstep(0.04, 0.1, v.x + (wob - 0.5) * 0.04);
  float dome = smoothstep(0.0, 0.4, v.x);
  vec3 sc = uBase * (0.65 + 0.7 * v.y) * mix(vec3(1.0), vec3(1.08, 1.0, 0.88), fract(v.y * 9.0));
  sc *= 0.85 + 0.3 * fbm(uv + v.y, vec2(30.0), 4);
  vec3 joint = mix(vec3(0.16, 0.13, 0.09), vec3(0.06, 0.09, 0.03), smoothstep(0.55, 0.7, fbm(uv + 3.0, vec2(20.0), 3)));
  joint *= 0.7 + 0.6 * fbm(uv, vec2(120.0), 3);
  Surf s;
  s.h = st * (0.5 + 0.45 * sqrt(dome)) + (1.0 - st) * 0.12 * wob;
  s.a = mix(joint, sc, st);
  s.r = mix(0.96, 0.55 + 0.2 * fbm(uv, vec2(60.0), 3), st);
  s.m = 0.0;
  return s;
}
#elif LAYER == 13
// moss: soft cushions, fine fuzz, brighter tips
Surf surf(vec2 uv) {
  vec3 v = vor(uv * 30.0, vec2(30.0), 1.0);
  float clump = smoothstep(0.0, 0.3, v.x) * (0.7 + 0.3 * v.y);
  float fuzz = fbm(uv, vec2(200.0), 3), big = fbm(uv, vec2(6.0), 4);
  Surf s;
  s.h = 0.3 + 0.5 * clump * big + 0.2 * fuzz;
  s.a = uBase * (0.5 + 1.0 * fuzz) * (0.7 + 0.6 * big) * mix(vec3(1.0), vec3(1.35, 1.25, 0.6), smoothstep(0.6, 0.8, v.y) * 0.5);
  s.r = 0.96;
  s.m = 0.0;
  return s;
}
#elif LAYER == 14
// thatch: straw laid in courses, the strands along v, each course's butt ends in shadow
Surf surf(vec2 uv) {
  float cv = uv.y * 4.0, cy = fract(cv), course = floor(cv);
  float straw = fbm(vec2(uv.x + 0.015 * vn(uv * vec2(8.0, 4.0), vec2(8.0, 4.0)), uv.y + course * 0.37), vec2(160.0, 6.0), 3);
  float strand = vn(uv * vec2(320.0, 3.0) + course, vec2(320.0, 3.0));
  Surf s;
  s.h = 0.25 + 0.3 * straw + 0.15 * strand + 0.3 * cy;
  vec3 a = uBase * (0.55 + 0.65 * straw) * (0.8 + 0.4 * strand) * mix(0.45, 1.0, smoothstep(0.0, 0.18, cy));
  s.a = mix(a, vec3(dot(a, vec3(0.33))) * 0.9, 0.5 * smoothstep(0.4, 0.7, fbm(uv, vec2(5.0), 4)));
  s.r = 0.9;
  s.m = 0.0;
  return s;
}
#elif LAYER == 15
// roof tiles: clay pantiles in rows, each curved across, its lower edge shading the row below
Surf surf(vec2 uv) {
  vec2 q = uv * vec2(10.0, 8.0);
  vec2 id = floor(q), f = fract(q);
  float rnd = h12(mod(id, vec2(10.0, 8.0)) + uSeed);
  float prof = sin(f.x * 3.14159);
  float joint = smoothstep(0.0, 0.035, min(f.x, 1.0 - f.x));
  float lap = smoothstep(0.0, 0.1, f.y);
  float wear = fbm(uv, vec2(40.0), 4);
  vec3 lich = vor(uv * 60.0, vec2(60.0), 1.0);
  float lichen = step(0.9, lich.y) * (1.0 - smoothstep(0.1, 0.3, lich.z));
  Surf s;
  s.h = (0.3 * prof + 0.5 * f.y + 0.15 * wear) * joint * mix(0.6, 1.0, lap) + 0.05;
  vec3 a = uBase * (0.72 + 0.56 * rnd) * (0.85 + 0.3 * wear) * mix(0.8, 1.05, prof);
  a *= mix(0.35, 1.0, lap) * mix(0.3, 1.0, joint);
  s.a = mix(a, vec3(0.5, 0.48, 0.36), lichen * 0.8);
  s.r = 0.72 + 0.15 * wear;
  s.m = 0.0;
  return s;
}
#elif LAYER == 16
// wood shingles: split shakes in staggered rows, the grain along v, weathered silver to brown
Surf surf(vec2 uv) {
  float rows = 13.0;
  float rv = uv.y * rows, row = floor(rv), fy = fract(rv);
  float nb = 8.0 + floor(h12(vec2(row, 5.0) + uSeed) * 5.0);
  float bx = fract(uv.x + h12(vec2(row, 7.0) + uSeed)) * nb, fx = fract(bx);
  float id = h12(vec2(floor(bx), row) + uSeed);
  float grain = fbm(uv + id, vec2(120.0, 8.0), 4);
  float gap = smoothstep(0.0, 0.05, min(fx, 1.0 - fx));
  float lap = smoothstep(0.0, 0.14, fy);
  Surf s;
  s.h = gap * (0.25 + 0.5 * fy + 0.25 * grain);
  vec3 a = uBase * (0.65 + 0.7 * id) * (0.8 + 0.4 * grain);
  a = mix(a, vec3(dot(a, vec3(0.33))) * vec3(0.95, 0.98, 1.02), 0.5 * smoothstep(0.3, 0.8, fbm(uv, vec2(4.0), 4)));
  s.a = a * mix(0.35, 1.0, lap) * mix(0.15, 1.0, gap);
  s.r = 0.86;
  s.m = 0.0;
  return s;
}
#elif LAYER == 17
// wrought iron: hammer dimples, rust blooming in patches and pitting where it has
Surf surf(vec2 uv) {
  vec3 d = vor(uv * 14.0, vec2(14.0), 1.0);
  float dimple = smoothstep(0.0, 0.45, d.z);
  float rust = smoothstep(0.5, 0.7, fbm(uv, vec2(5.0), 6));
  float pit = smoothstep(0.68, 0.8, fbm(uv, vec2(90.0), 3)) * rust;
  vec3 metal = uBase * (0.85 + 0.3 * fbm(uv, vec2(30.0), 3));
  vec3 rustC = vec3(0.17, 0.065, 0.022) * (0.6 + 0.8 * fbm(uv, vec2(60.0), 4));
  Surf s;
  s.a = mix(metal, rustC, rust);
  s.h = 0.5 - 0.15 * dimple + 0.15 * rust - 0.3 * pit;
  s.r = mix(0.42 + 0.15 * dimple, 0.88, rust);
  s.m = 1.0 - rust;
  return s;
}
#elif LAYER == 18
// steel: brushed along u, a few duller patches
Surf surf(vec2 uv) {
  float streak = fbm(uv, vec2(2.0, 400.0), 3);
  float dull = smoothstep(0.55, 0.8, fbm(uv, vec2(4.0), 5));
  Surf s;
  s.a = uBase * (0.88 + 0.18 * streak);
  s.h = 0.5 + 0.05 * streak;
  s.r = 0.26 + 0.12 * streak + 0.25 * dull;
  s.m = 1.0;
  return s;
}
#elif LAYER == 19
// glass: smooth, smudged; seen from outside dark, and a mirror of the sky (part metallic: its
// reflection as strong as a pane's at a glance, tinted; it was a white diffuse surface, a blob)
Surf surf(vec2 uv) {
  Surf s;
  float sm = smoothstep(0.55, 0.85, fbm(uv, vec2(4.0), 5));
  s.a = uBase * (1.0 - 0.1 * sm);
  s.h = 0.5;
  s.r = 0.03 + 0.25 * sm;
  s.m = 0.6 - 0.2 * sm;
  return s;
}
#elif LAYER == 20
// cloth: a plain weave, the threads and their fibres
Surf surf(vec2 uv) {
  vec2 q = uv * 48.0, f = fract(q), c = floor(q);
  float over = mod(c.x + c.y, 2.0);
  float warp = sin(f.x * 3.14159) * (0.6 + 0.4 * sin(f.y * 3.14159));
  float weft = sin(f.y * 3.14159) * (0.6 + 0.4 * sin(f.x * 3.14159));
  float hgt = mix(warp, weft, over);
  float fib = vn(uv * vec2(900.0, 90.0), vec2(900.0, 90.0));
  Surf s;
  s.h = hgt * (0.85 + 0.15 * fib);
  s.a = uBase * (0.72 + 0.38 * hgt) * (0.9 + 0.2 * fib) * (0.92 + 0.16 * fbm(uv, vec2(4.0), 3));
  s.r = 0.95;
  s.m = 0.0;
  return s;
}
#elif LAYER == 21
// rock: bedded, cracked into blocks, weathered rounded, lichen
Surf surf(vec2 uv) {
  float big = fbm(uv, vec2(3.0), 6);
  float strata = 0.5 + 0.5 * sin((uv.y * 12.0 + big * 3.0) * 6.2832);
  float cr = 1.0 - smoothstep(0.0, 0.025, vor(uv * vec2(6.0, 9.0) + big * 0.6, vec2(6.0, 9.0), 1.0).x);
  float rid = ridged(uv + 2.0, vec2(8.0), 5);
  vec3 l = vor(uv * 50.0, vec2(50.0), 1.0);
  float lichen = step(0.88, l.y) * (1.0 - smoothstep(0.15, 0.4, l.z)) * smoothstep(0.4, 0.6, big);
  Surf s;
  s.h = 0.4 * big + 0.3 * rid + 0.1 * strata + 0.2 - 0.35 * cr;
  vec3 a = uBase * (0.6 + 0.65 * big) * (0.9 + 0.2 * strata) * (0.85 + 0.3 * rid);
  a *= 1.0 - 0.6 * cr;
  s.a = mix(a, mix(vec3(0.55, 0.52, 0.3), vec3(0.6), step(0.95, l.y)), lichen * 0.75);
  s.r = 0.86 - 0.1 * rid;
  s.m = 0.0;
  return s;
}
#elif LAYER == 22
// concrete: pores, the boards of its form, rain streaks
Surf surf(vec2 uv) {
  vec3 p = vor(uv * 120.0, vec2(120.0), 1.0);
  float pore = step(0.8, p.y) * (1.0 - smoothstep(0.1, 0.22, p.z));
  float board = smoothstep(0.0, 0.01, min(fract(uv.y * 4.0), 1.0 - fract(uv.y * 4.0)));
  float streak = fbm(uv, vec2(24.0, 2.0), 4);
  Surf s;
  s.h = 0.55 + 0.1 * fbm(uv, vec2(40.0), 3) - 0.4 * pore - 0.15 * (1.0 - board);
  s.a = uBase * (0.85 + 0.2 * fbm(uv, vec2(4.0), 5)) * (0.95 + 0.1 * fbm(uv, vec2(80.0), 3)) * (0.9 + 0.15 * streak);
  s.a *= (1.0 - 0.5 * pore) * mix(0.8, 1.0, board);
  s.r = 0.9;
  s.m = 0.0;
  return s;
}
#elif LAYER == 23
// the water's edge: wet mud and pebbles, water standing in the hollows (their edges soft: AAA-6, cut at one level of
// the noise they were hard blotches of mirror, a pond's bed seen through its water as a camouflage of sky and mud)
Surf surf(vec2 uv) {
  float f = fbm(uv, vec2(5.0), 5);
  vec3 p = vor(uv * 28.0, vec2(28.0), 1.0);
  float peb = step(0.55, p.y) * (1.0 - smoothstep(0.18, 0.38, p.z));
  float pool = smoothstep(0.46, 0.32, f);
  Surf s;
  s.h = max(0.35 * f + 0.4 * peb * (1.0 - smoothstep(0.0, 0.38, p.z)) + 0.2, 0.3);
  vec3 a = uBase * (0.6 + 0.5 * f);
  a = mix(a, vec3(0.16, 0.15, 0.14) * (0.6 + 0.8 * p.y), peb);
  s.a = a * mix(1.0, 0.75, pool);
  s.r = mix(mix(0.3, 0.2, peb), 0.04, pool);
  s.m = 0.0;
  return s;
}
#elif LAYER == 24
// char: alligatored, the blisters' satin sheen, deep cracks between them, ash on the ridges
Surf surf(vec2 uv) {
  vec3 v = vor(uv * vec2(10.0, 6.0), vec2(10.0, 6.0), 0.8);
  float crack = 1.0 - smoothstep(0.02, 0.06, v.x);
  float blister = smoothstep(0.0, 0.4, v.x);
  float f = fbm(uv, vec2(40.0), 3);
  Surf s;
  s.h = 0.3 + 0.6 * blister * (0.8 + 0.2 * f) - 0.3 * crack;
  vec3 a = uBase * (0.6 + 0.8 * f) * (1.0 - 0.7 * crack);
  s.a = mix(a, vec3(0.16), smoothstep(0.7, 0.9, fbm(uv + 1.0, vec2(20.0), 3)) * 0.5 * blister);
  s.r = mix(0.5, 0.95, crack);
  s.m = 0.0;
  return s;
}
#elif LAYER == 25
// ash: a soft grey powder
Surf surf(vec2 uv) {
  Surf s;
  float f = fbm(uv, vec2(30.0), 4);
  s.a = uBase * (0.85 + 0.3 * f);
  s.h = 0.4 + 0.3 * f + 0.2 * fbm(uv, vec2(6.0), 3);
  s.r = 0.98;
  s.m = 0.0;
  return s;
}
#elif LAYER == 26
// fired clay (terracotta: roof tiles, chimney pots): flashed darker where the kiln's flame licked
// it, specks of grit and burnt-out pores, a thin slip that glazed in patches (glossier), lime bloom
Surf surf(vec2 uv) {
  float big = fbm(uv, vec2(3.0), 5), mid = fbm(uv, vec2(18.0), 4);
  float flash = smoothstep(0.55, 0.78, fbm(uv + 4.0, vec2(4.0), 5));
  vec3 g = vor(uv * 70.0, vec2(70.0), 1.0);
  float grit = step(0.9, g.y) * (1.0 - smoothstep(0.08, 0.22, g.z));
  vec3 p = vor(uv * 140.0, vec2(140.0), 1.0);
  float pore = step(0.86, p.y) * (1.0 - smoothstep(0.06, 0.18, p.z));
  float glaze = smoothstep(0.5, 0.7, fbm(uv + 9.0, vec2(6.0), 4));
  float bloom = smoothstep(0.66, 0.82, fbm(uv + 2.5, vec2(5.0), 5));
  Surf s;
  vec3 a = uBase * (0.82 + 0.3 * big) * (0.92 + 0.16 * mid);
  a = mix(a, a * vec3(0.55, 0.45, 0.42), flash * 0.75);
  a = mix(a, vec3(0.08, 0.07, 0.06), grit * 0.6);
  a = mix(a, vec3(dot(a, vec3(0.4))) * vec3(1.25, 1.22, 1.15), bloom * 0.35);
  s.a = a * (1.0 - 0.45 * pore);
  s.h = 0.55 + 0.12 * (mid - 0.5) + 0.08 * (fbm(uv, vec2(90.0), 3) - 0.5) - 0.35 * pore + 0.1 * grit;
  s.r = mix(0.82, 0.42, glaze) + 0.08 * mid + 0.1 * bloom;
  s.m = 0.0;
  return s;
}
#elif LAYER == 27
// rope: three strands laid up in a helix (along u: on a mesh's own uv they follow its curve), each
// strand of fibres twisted the other way, hairs standing off it
Surf surf(vec2 uv) {
  // (whole-number slopes: the stripes wrap with the tile)
  float A = uv.x * 6.0 + uv.y * 18.0;       // across the strands
  float Bf = -uv.x * 18.0 + uv.y * 6.0;     // along them
  float sa = fract(A), strand = floor(mod(A, 3.0));
  float bump = sin(sa * 3.14159);
  float fibre = 0.5 + 0.5 * sin(fract(Bf * 2.0 - A * 3.0) * 6.2832);
  float hair = vn(vec2(A * 8.0, Bf * 32.0), vec2(48.0, 192.0));
  Surf s;
  s.h = 0.12 + 0.75 * pow(bump, 0.7) * (0.85 + 0.15 * fibre) + 0.08 * hair;
  vec3 a = uBase * (0.75 + 0.1 * strand) * (0.7 + 0.3 * fibre) * (0.85 + 0.3 * hair);
  s.a = a * mix(0.35, 1.0, smoothstep(0.0, 0.35, bump)) * (0.9 + 0.2 * fbm(uv, vec2(3.0), 3));
  s.r = 0.9;
  s.m = 0.0;
  return s;
}
#elif LAYER == 28
// net: knotted twine in diamonds, open between (its height ~0 there: cut away, render/pbr.js: cutout)
Surf surf(vec2 uv) {
  float n = 10.0;
  vec2 d = vec2(uv.x * n + uv.y * n, uv.x * n - uv.y * n);
  vec2 f = fract(d) - 0.5, c = floor(d);
  // (a little slack: each mesh's sides wander; the knots are where they cross)
  float wob = (vn(c * 1.3, vec2(2.0 * n)) - 0.5) * 0.08;
  float l1 = abs(f.x + wob), l2 = abs(f.y - wob);
  float tw = 0.045;
  float line = max(1.0 - smoothstep(tw * 0.6, tw, 0.5 - l1), 1.0 - smoothstep(tw * 0.6, tw, 0.5 - l2));
  float knot = 1.0 - smoothstep(0.06, 0.1, length(vec2(0.5 - l1, 0.5 - l2)));
  float twist = 0.5 + 0.5 * sin((d.x + d.y) * 6.2832 * 6.0);
  Surf s;
  float body = max(line, knot);
  s.h = body * (0.45 + 0.25 * twist + 0.3 * knot);
  s.a = uBase * (0.7 + 0.25 * twist + 0.15 * knot) * (0.85 + 0.3 * fbm(uv, vec2(4.0), 3));
  s.r = 0.92;
  s.m = 0.0;
  return s;
}
#elif LAYER == 29
// leather: oiled hide, creased where it bends (fine creases between the hide's cells, a few deep
// folds), its pores, scuffed paler, the oil darker and glossier in patches
Surf surf(vec2 uv) {
  vec3 c = vor(uv * vec2(22.0, 16.0), vec2(22.0, 16.0), 0.9);
  float crease = 1.0 - smoothstep(0.0, 0.07, c.x);
  float fold = 1.0 - smoothstep(0.0, 0.02, abs(fbm(uv, vec2(3.0, 5.0), 5) - 0.5));
  float pore = smoothstep(0.62, 0.7, vn(uv * 300.0, vec2(300.0)));
  float oil = smoothstep(0.4, 0.75, fbm(uv + 5.0, vec2(4.0), 5));
  float scuff = smoothstep(0.68, 0.85, fbm(uv + 1.0, vec2(9.0), 4));
  Surf s;
  s.h = 0.6 + 0.2 * smoothstep(0.0, 0.25, c.x) - 0.35 * crease - 0.3 * fold - 0.08 * pore;
  vec3 a = uBase * (0.85 + 0.25 * c.y) * mix(1.0, 0.7, oil) * (1.0 - 0.35 * crease - 0.4 * fold);
  s.a = mix(a, a * vec3(1.6, 1.45, 1.3), scuff * 0.6) * (1.0 - 0.15 * pore);
  s.r = mix(0.68, 0.38, oil) + 0.2 * scuff + 0.1 * crease;
  s.m = 0.0;
  return s;
}
#elif LAYER == 30
// burlap (hessian, for sacks): a coarse plain weave of thick, uneven jute yarns, gaps between,
// hairs and slubs
Surf surf(vec2 uv) {
  float n = 36.0;
  vec2 q = uv * n, f = fract(q), c = floor(q);
  float thx = 0.62 + 0.3 * h12(vec2(c.x, 1.0) + uSeed), thy = 0.62 + 0.3 * h12(vec2(c.y, 2.0) + uSeed);
  float over = mod(c.x + c.y, 2.0);
  float wx = 1.0 - smoothstep(thx * 0.5 - 0.12, thx * 0.5, abs(f.x - 0.5));
  float wy = 1.0 - smoothstep(thy * 0.5 - 0.12, thy * 0.5, abs(f.y - 0.5));
  float warp = wx * (0.55 + 0.45 * sin(f.y * 3.14159));
  float weft = wy * (0.55 + 0.45 * sin(f.x * 3.14159));
  float hgt = over > 0.5 ? max(warp, weft * 0.7) : max(weft, warp * 0.7);
  float fib = vn(uv * vec2(700.0, 70.0), vec2(700.0, 70.0)) * 0.5 + vn(uv * vec2(70.0, 700.0), vec2(70.0, 700.0)) * 0.5;
  float slub = fbm(uv, vec2(5.0, 40.0), 3);
  Surf s;
  s.h = hgt * (0.8 + 0.2 * fib);
  vec3 a = uBase * (0.7 + 0.35 * hgt) * (0.85 + 0.3 * fib) * (0.85 + 0.3 * slub);
  s.a = mix(vec3(0.04, 0.03, 0.02), a, smoothstep(0.0, 0.25, hgt));
  s.r = 0.97;
  s.m = 0.0;
  return s;
}
#elif LAYER == 31
// loose straw (hay, a mattress): hollow stalks lying every way, a bright stripe along each, a few
// grey and green ones, dark gaps where it is deep
Surf surf(vec2 uv) {
  float sh1, sh2, sh3;
  float b1 = blades(uv * 14.0, vec2(14.0), 0.95, 0.06, sh1);
  float b2 = blades(uv * 22.0 + 0.5, vec2(22.0), 0.95, 0.07, sh2);
  float b3 = blades(uv * 9.0 + 0.25, vec2(9.0), 1.0, 0.045, sh3);
  float bl = max(b1, max(b2 * 0.85, b3 * 0.95));
  float sh = b1 >= b2 * 0.85 && b1 >= b3 * 0.95 ? sh1 : b3 * 0.95 >= b2 * 0.85 ? sh3 : sh2;
  float gloss = smoothstep(0.55, 0.95, bl);
  vec3 stalk = uBase * (0.6 + 0.7 * sh);
  stalk = mix(stalk, vec3(dot(stalk, vec3(0.33))) * 0.8, step(0.85, sh) * 0.6);
  stalk = mix(stalk, stalk * vec3(0.7, 0.9, 0.45), step(sh, 0.08) * 0.6);
  Surf s;
  s.a = mix(uBase * 0.12, stalk * (0.6 + 0.6 * gloss), smoothstep(0.02, 0.2, bl));
  s.h = 0.08 + 0.92 * bl;
  s.r = mix(0.95, 0.6, gloss);
  s.m = 0.0;
  return s;
}
#elif LAYER == 32
// wrought iron and lead (straps, hinges, cames): blackened, forge scale flaking, hammer marks, the
// iron's fibre, a little rust in the pits; darker than plain iron
Surf surf(vec2 uv) {
  vec3 d = vor(uv * 10.0, vec2(10.0), 1.0);
  float dimple = smoothstep(0.0, 0.5, d.z);
  float scale = smoothstep(0.45, 0.6, fbm(uv, vec2(8.0), 5));
  float fibre = fbm(uv, vec2(3.0, 90.0), 3);
  float pit = smoothstep(0.7, 0.82, fbm(uv, vec2(70.0), 3));
  Surf s;
  vec3 m = uBase * (0.8 + 0.4 * fibre) * mix(1.0, 0.55, scale);
  s.a = mix(m, vec3(0.12, 0.05, 0.02), pit * 0.7);
  s.h = 0.5 - 0.12 * dimple + 0.1 * scale - 0.25 * pit + 0.05 * fibre;
  s.r = mix(0.5 + 0.15 * dimple, 0.78, scale) + 0.15 * pit;
  s.m = mix(0.85, 0.35, scale) * (1.0 - pit);
  return s;
}
#elif LAYER == 33
// weed and slime at the waterline: wet, glossy, stringy olive and brown fronds hanging along v, a
// film of green between, bubbles caught in it
Surf surf(vec2 uv) {
  float fr = ridged(uv + vec2(fbm(uv, vec2(3.0, 2.0), 3) * 0.15, 0.0), vec2(26.0, 3.0), 4);
  float frond = smoothstep(0.55, 0.9, fr);
  float film = fbm(uv, vec2(10.0), 4);
  vec3 b = vor(uv * 60.0, vec2(60.0), 1.0);
  float bub = step(0.93, b.y) * (1.0 - smoothstep(0.1, 0.3, b.z));
  Surf s;
  vec3 olive = uBase * (0.6 + 0.8 * film);
  vec3 brown = vec3(0.09, 0.07, 0.03) * (0.7 + 0.6 * fr);
  s.a = mix(olive, brown, smoothstep(0.45, 0.75, fbm(uv + 3.0, vec2(5.0), 4)) * 0.7) * (0.6 + 0.6 * frond);
  s.a = mix(s.a, vec3(0.4, 0.45, 0.35), bub * 0.4);
  s.h = 0.3 + 0.5 * frond + 0.15 * film + 0.15 * bub;
  s.r = mix(0.35, 0.12, frond) - 0.05 * bub;
  s.m = 0.0;
  return s;
}
#elif LAYER == 34
// leaf litter (the floor of a broadleaf wood): fallen leaves lying over each other every way, each
// with its midrib and a lobed edge, curled up a little; tan, russet and ochre, a few still green,
// the older ones dark and rotting into the humus; twigs among them
// (one leaf per cell, the top one where they overlap: its height the cell's random order)
float litterLeaf(vec2 p, vec2 per, out vec3 col, out float vein) {
  vec2 n = floor(p), f = fract(p);
  float best = 0.0;
  col = vec3(0.0);
  vein = 0.0;
  for (int j = -uOne; j <= uOne; j++)
    for (int i = -uOne; i <= uOne; i++) {
      vec2 g = vec2(float(i), float(j));
      vec3 r = h32(mod(n + g, per) + uSeed);
      vec3 r2 = h32(mod(n + g, per) + uSeed + 17.0);
      vec2 q = f - g - (0.25 + 0.5 * r.xy);
      float ang = r.z * 6.2832;
      q = vec2(cos(ang) * q.x + sin(ang) * q.y, -sin(ang) * q.x + cos(ang) * q.y);
      float L = 0.55 + 0.35 * r2.x, W = L * (0.38 + 0.2 * r2.y);
      float u = q.x / L;
      if (abs(u) > 1.0) continue;
      float hw = W * (1.0 - u * u) * (1.0 + 0.22 * sin(u * 11.0 + r2.z * 6.0) * step(0.45, r2.z));
      float m = 1.0 - smoothstep(hw * 0.82, hw, abs(q.y));
      if (m < 0.01) continue;
      // (its height: the order it fell in, the curl, its midrib)
      float hh = (0.35 + 0.6 * r2.z) * m + 0.06 * (1.0 - abs(q.y) / max(hw, 1e-3));
      if (hh > best) {
        best = hh;
        float age = r.x;
        vec3 c = age < 0.1 ? vec3(0.2, 0.21, 0.07) : age < 0.45 ? vec3(0.34, 0.2, 0.09) : age < 0.75 ? vec3(0.38, 0.27, 0.13) : vec3(0.2, 0.13, 0.075);
        col = c * (0.85 + 0.3 * r2.y);
        vein = (1.0 - smoothstep(0.0, 0.035 * L, abs(q.y))) * step(abs(u), 0.95) + 0.5 * (1.0 - smoothstep(0.0, 0.02, abs(fract(u * 4.0 + abs(q.y) * 6.0) - 0.5) * L)) * smoothstep(hw * 0.7, 0.0, abs(q.y));
      }
    }
  return best;
}
Surf surf(vec2 uv) {
  vec3 c1, c2;
  float v1, v2;
  float l1 = litterLeaf(uv * 12.0, vec2(12.0), c1, v1);
  float l2 = litterLeaf(uv * 17.0 + 0.37, vec2(17.0), c2, v2);
  bool top = l1 >= l2;
  float lf = max(l1, l2);
  vec3 c = top ? c1 : c2;
  float vein = top ? v1 : v2;
  float humusN = fbm(uv, vec2(40.0), 4);
  vec3 humus = vec3(0.1, 0.07, 0.045) * (0.75 + 0.5 * humusN);
  // twigs: thin dark ridges lying every way
  float tw = ridged(uv + vec2(fbm(uv, vec2(5.0), 3) * 0.2), vec2(9.0, 7.0), 3);
  float twig = smoothstep(0.93, 0.985, tw);
  Surf s;
  float cover = smoothstep(0.02, 0.12, lf);
  s.a = mix(humus, c * (1.0 - 0.25 * vein) * (0.9 + 0.2 * fbm(uv, vec2(80.0), 3)), cover);
  s.a = mix(s.a, vec3(0.11, 0.075, 0.045), twig * 0.85);
  s.h = 0.08 + 0.18 * humusN + 0.7 * lf + 0.25 * twig - 0.08 * vein * cover;
  s.r = mix(0.95, 0.72 + 0.2 * h12(floor(uv * 12.0)), cover);
  s.m = 0.0;
  return s;
}
#elif LAYER == 35
// needle litter (the floor of a pine wood): shed needles in a mat, rust-red to grey-brown, a few
// fresh green ones, scales of cones, bare duff showing through
Surf surf(vec2 uv) {
  float sh1, sh2, sh3, sh4;
  float n1 = blades(uv * 24.0, vec2(24.0), 0.95, 0.06, sh1);
  float n2 = blades(uv * 31.0 + 0.5, vec2(31.0), 0.95, 0.06, sh2);
  float n3 = blades(uv * 38.0 + 0.25, vec2(38.0), 0.95, 0.055, sh3);
  float n4 = blades(uv * 19.0 + 0.75, vec2(19.0), 0.95, 0.05, sh4);
  float nd = max(max(n1, n2 * 0.9), max(n3 * 0.8, n4));
  float sh = n1 >= n2 * 0.9 && n1 >= n3 * 0.8 && n1 >= n4 ? sh1 : n4 >= n2 * 0.9 && n4 >= n3 * 0.8 ? sh4 : n2 >= n3 * 0.8 ? sh2 : sh3;
  float big = fbm(uv, vec2(6.0), 4);
  vec3 duff = vec3(0.11, 0.07, 0.042) * (0.75 + 0.5 * fbm(uv, vec2(50.0), 3));
  // (fresh-fallen rust in drifts, older grey-brown between: a pattern that still reads from afar)
  float drift = smoothstep(0.38, 0.62, fbm(uv + 4.0, vec2(3.0), 4));
  vec3 needle = sh < 0.08 ? vec3(0.16, 0.2, 0.07) : mix(vec3(0.3, 0.24, 0.17), vec3(0.4, 0.22, 0.1), drift) * (0.7 + 0.5 * sh) * (0.8 + 0.4 * big);
  // cone scales: small rounded flakes here and there
  vec3 cs = vor(uv * 45.0, vec2(45.0), 1.0);
  float scale = step(0.95, cs.y) * (1.0 - smoothstep(0.18, 0.32, cs.z));
  Surf s;
  float cover = clamp(nd * 2.2 + big * 0.6 - 0.1, 0.0, 1.0);
  s.a = mix(duff, needle * (0.65 + 0.5 * nd), cover);
  s.a = mix(s.a, vec3(0.25, 0.14, 0.07), scale * 0.9);
  s.h = 0.1 + 0.25 * big + 0.55 * nd + 0.3 * scale;
  s.r = 0.9 - 0.15 * nd;
  s.m = 0.0;
  return s;
}
#elif LAYER == 37
// asphalt: dark binder round the grey and pale stones of its aggregate, hairline cracks in a
// sparse network, patched repairs (fresher, darker rectangles), oil stains. (The wear where the
// wheels run and the large-scale tone: the shader's variation, render/pbr.js pbrMacroVary)
Surf surf(vec2 uv) {
  vec3 st = vor(uv * 140.0, vec2(140.0), 1.0);
  float stone = smoothstep(0.05, 0.16, st.x);
  float tone = st.y;
  float f1 = fbm(uv, vec2(6.0), 5), f2 = fbm(uv, vec2(60.0), 3);
  vec2 w = vec2(fbm(uv + 3.0, vec2(5.0), 3), fbm(uv + 7.0, vec2(5.0), 3)) - 0.5;
  vec3 cr = vor((uv + w * 0.08) * 5.0, vec2(5.0), 0.9);
  float crack = (1.0 - smoothstep(0.0, 0.01, cr.x)) * smoothstep(0.5, 0.7, fbm(uv + 11.0, vec2(3.0), 3));
  vec2 pq = uv * 2.0, pid = mod(floor(pq), vec2(2.0)), pf = fract(pq);
  vec2 pr = 0.1 + 0.25 * h22(pid + uSeed);
  float hasP = step(0.7, h12(pid * 1.7 + uSeed * 3.0));
  float rep = hasP * step(pr.x, pf.x) * step(pf.x, 1.0 - pr.y) * step(pr.y, pf.y) * step(pf.y, 0.95 - pr.x);
  float oil = smoothstep(0.64, 0.8, fbm(uv + 21.0, vec2(4.0), 4)) * (1.0 - rep);
  Surf s;
  s.h = 0.35 + 0.4 * stone * (0.6 + 0.4 * tone) + 0.1 * f2 - 0.3 * crack;
  vec3 binder = uBase * 0.5 * (0.85 + 0.3 * f1);
  vec3 agg = uBase * (0.8 + 0.9 * tone) * mix(vec3(1.0), vec3(1.08, 1.04, 0.98), step(0.75, tone));
  vec3 a = mix(binder, agg, stone * 0.7);
  a *= 0.88 + 0.24 * f1;
  a = mix(a, a * 0.6, rep);
  a = mix(a, a * vec3(0.55, 0.52, 0.5), oil * 0.7);
  a = mix(a, uBase * 0.08, crack * 0.9);
  s.a = a;
  s.r = clamp(0.9 - 0.1 * stone - 0.3 * oil + 0.04 * rep, 0.4, 1.0);
  s.m = 0.0;
  return s;
}
#elif LAYER == 38
// paving: square concrete slabs (0.5 m) in a grid, narrow joints with grit in them, each slab its
// own tone, chipped at its edges, one now and then cracked across; spots of old gum, stains
Surf surf(vec2 uv) {
  vec2 q = uv * 4.0, id = mod(floor(q), vec2(4.0)), f = fract(q);
  float rnd = h12(id + uSeed);
  float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 0.5;
  float chip = fbm(uv, vec2(40.0), 3);
  float slab = smoothstep(0.004, 0.009, e - (chip - 0.5) * 0.006);
  float bev = smoothstep(0.0, 0.02, e);
  float grain = fbm(uv + rnd * 5.0, vec2(90.0), 3);
  vec3 pv = vor(uv * 160.0, vec2(160.0), 1.0);
  float pore = step(0.85, pv.y) * (1.0 - smoothstep(0.1, 0.25, pv.z));
  vec2 cd = normalize(vec2(1.0, rnd * 3.0 - 1.5));
  float crk = step(0.88, rnd) * (1.0 - smoothstep(0.0, 0.004, abs(dot(f - 0.5, vec2(-cd.y, cd.x)) * 0.5 + (chip - 0.5) * 0.012)));
  vec2 gq = uv * 60.0;
  float gum = step(0.94, h12(mod(floor(gq), vec2(60.0)) + 3.1)) * (1.0 - smoothstep(0.15, 0.4, length(fract(gq) - 0.5)));
  float stain = smoothstep(0.62, 0.8, fbm(uv + 13.0, vec2(5.0), 4));
  Surf s;
  s.h = slab * (0.6 + 0.15 * bev + 0.1 * grain) + (1.0 - slab) * 0.1 - 0.3 * pore * slab - 0.3 * crk;
  vec3 a = uBase * (0.86 + 0.24 * rnd) * (0.92 + 0.16 * grain) * (1.0 - 0.35 * pore);
  a = mix(a, a * vec3(0.7, 0.68, 0.64), stain * 0.6);
  a = mix(a, uBase * 0.4, gum * 0.8);
  vec3 joint = uBase * 0.22 * (0.8 + 0.4 * chip);
  a = mix(joint, a, slab);
  a *= 1.0 - 0.7 * crk;
  s.a = a;
  s.r = mix(0.95, 0.8 + 0.1 * grain, slab) - 0.2 * gum;
  s.m = 0.0;
  return s;
}
#elif LAYER == 36
// pine bark: thick scaly plates, orange to grey-brown, flaking in layers, the seams between them
// deep and black; the plates long up the trunk
Surf surf(vec2 uv) {
  vec2 wp = uv + (vec2(fbm(uv, vec2(3.0, 2.0), 3), fbm(uv + 5.0, vec2(3.0, 2.0), 3)) - 0.5) * vec2(0.08, 0.04);
  vec3 v = vor(wp * vec2(7.0, 3.0), vec2(7.0, 3.0), 0.85);
  float seam = 1.0 - smoothstep(0.015, 0.07, v.x);
  float plate = smoothstep(0.02, 0.18, v.x);
  // flaking: the plate's skin in layers, paler and more orange where the outer one came off
  float flake = smoothstep(0.45, 0.6, fbm(uv + v.y * 3.0, vec2(24.0, 12.0), 4));
  float fine = fbm(uv, vec2(90.0, 40.0), 3);
  Surf s;
  s.h = 0.15 + 0.6 * plate * (0.8 + 0.2 * v.y) + 0.12 * flake + 0.1 * fine - 0.15 * seam;
  vec3 outer = uBase * (0.7 + 0.5 * v.y) * (0.8 + 0.4 * fine);
  vec3 inner = vec3(0.5, 0.24, 0.11) * (0.8 + 0.4 * fine);
  vec3 a = mix(outer, inner, flake * 0.8);
  s.a = mix(a, vec3(0.03, 0.022, 0.016), seam);
  s.r = mix(0.88, 0.97, seam);
  s.m = 0.0;
  return s;
}
#elif LAYER == 39
// non-skid: a carrier's flight deck coat (a 4 m tile): dark grey epoxy with grit rolled into it (a
// fine sharp grain catching the light), the deck plates' welded seams under it every 2 m, the
// tyres' rubber laid in streaks along the deck, fuel and hydraulic stains, the coat worn paler
// in patches where it is walked and towed over
Surf surf(vec2 uv) {
  vec3 g = vor(uv * 220.0, vec2(220.0), 1.0);
  float grit = (1.0 - smoothstep(0.08, 0.3, g.z)) * (0.5 + 0.5 * g.y);
  vec2 pf = fract(uv * 2.0);
  float seam = 1.0 - smoothstep(0.0, 0.004, min(min(pf.x, 1.0 - pf.x), min(pf.y, 1.0 - pf.y)));
  float f1 = fbm(uv, vec2(5.0), 5), f2 = fbm(uv, vec2(40.0), 3);
  // (the tyre marks: long thin dark streaks along u, broken)
  float lane = fbm(vec2(uv.x * 0.25, uv.y), vec2(1.0, 24.0), 3);
  float tyre = smoothstep(0.62, 0.72, lane) * smoothstep(0.35, 0.65, fbm(uv + 4.0, vec2(3.0, 2.0), 3));
  float stain = smoothstep(0.66, 0.8, fbm(uv + 17.0, vec2(4.0), 4));
  float worn = smoothstep(0.55, 0.75, fbm(uv + 9.0, vec2(3.0), 4));
  Surf s;
  vec3 coat = uBase * (0.9 + 0.2 * f1) * (0.94 + 0.12 * f2);
  coat = mix(coat, coat * 1.25, worn * 0.6);
  vec3 a = mix(coat, coat * 1.35, grit * 0.5);
  a = mix(a, vec3(0.05, 0.05, 0.055), tyre * 0.75);
  a = mix(a, a * vec3(0.6, 0.58, 0.55), stain * 0.7);
  a *= 1.0 - 0.35 * seam;
  s.a = a;
  s.h = 0.45 + 0.4 * grit + 0.05 * f2 - 0.25 * seam + 0.05 * tyre;
  s.r = clamp(0.82 - 0.25 * grit * (1.0 - tyre) + 0.08 * tyre - 0.35 * stain - 0.1 * worn, 0.3, 1.0);
  s.m = 0.0;
  return s;
}
#elif LAYER == 40
// painted steel: a ship's or a building's plating under its paint (a 2 m tile): plates 2 m × 1 m with
// welded seams (a bead each side), the plates dished a little between their frames, the paint's
// orange-peel; rust weeping in streaks down from a few points (the tile's v is down a wall's height),
// the paint chipped to rust here and there, salt and grime in patches
Surf surf(vec2 uv) {
  vec2 pq = vec2(uv.x, uv.y * 2.0), pid = floor(pq), pf = fract(pq);
  float e = min(min(pf.x, 1.0 - pf.x) * 2.0, min(pf.y, 1.0 - pf.y) * 1.0);
  float bead = 1.0 - smoothstep(0.0, 0.006, e);
  float dish = smoothstep(0.0, 0.25, e);
  float peel = fbm(uv, vec2(160.0), 2);
  float f1 = fbm(uv, vec2(6.0), 5);
  // rust: from sources (one in some cells of a coarse grid), weeping down v
  vec2 rq = uv * vec2(6.0, 3.0), rid = mod(floor(rq), vec2(6.0, 3.0)), rf = fract(rq);
  vec2 rs = h22(rid + uSeed * 2.3);
  float hasR = step(0.55, h12(rid * 1.9 + uSeed));
  float dx = abs(rf.x - rs.x) - 0.04 * fbm(uv + rid.x, vec2(2.0, 30.0), 2);
  float below = rf.y - rs.y * 0.5;
  float streak = hasR * step(0.0, below) * (1.0 - smoothstep(0.0, 0.05 + 0.08 * below, dx)) * (1.0 - smoothstep(0.2, 1.0, below));
  float chip = smoothstep(0.74, 0.8, fbm(uv + 23.0, vec2(30.0), 4));
  float grime = smoothstep(0.55, 0.85, fbm(uv + 31.0, vec2(4.0), 4));
  Surf s;
  vec3 paint = uBase * (0.95 + 0.1 * f1) * (0.98 + 0.04 * peel);
  vec3 rust = vec3(0.26, 0.11, 0.04) * (0.7 + 0.6 * fbm(uv, vec2(80.0), 3));
  vec3 a = mix(paint, paint * vec3(0.78, 0.66, 0.55), streak * 0.65);
  a = mix(a, rust, chip);
  a = mix(a, a * 0.8, grime * 0.5);
  a *= 1.0 - 0.18 * bead;
  s.a = a;
  s.h = 0.5 + 0.1 * dish + 0.25 * bead + 0.03 * peel - 0.15 * chip;
  s.r = clamp(0.5 + 0.1 * peel + 0.3 * chip + 0.15 * grime + 0.1 * streak, 0.3, 1.0);
  s.m = 0.0;
  return s;
}
#elif LAYER == 41
// floor tiles: glazed ceramic squares (0.3 m, four to the tile's 1.2 m) in pale grout, each tile its
// own shade, the glaze a little wavy and glossy, the grout darker with dirt, a hairline-cracked tile
Surf surf(vec2 uv) {
  vec2 q = uv * 4.0, id = mod(floor(q), vec2(4.0)), f = fract(q);
  float rnd = h12(id * 1.31 + uSeed);
  float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 0.3;
  float tile = smoothstep(0.002, 0.004, e);
  float bev = smoothstep(0.0, 0.01, e);
  float wav = fbm(uv + rnd * 7.0, vec2(12.0), 3);
  float speck = step(0.9, vor(uv * 120.0, vec2(120.0), 1.0).y) * 0.5;
  vec2 cd = normalize(vec2(1.0, rnd * 2.0 - 1.0));
  float crk = step(0.93, rnd) * (1.0 - smoothstep(0.0, 0.003, abs(dot(f - 0.5, vec2(-cd.y, cd.x)) * 0.3 + (wav - 0.5) * 0.01)));
  float dirt = fbm(uv, vec2(10.0), 3);
  Surf s;
  vec3 glaze = uBase * (0.92 + 0.14 * rnd) * (0.97 + 0.06 * wav) * (1.0 - 0.15 * speck);
  vec3 grout = uBase * vec3(0.62, 0.6, 0.57) * (0.7 + 0.4 * dirt);
  vec3 a = mix(grout, glaze, tile);
  a *= 1.0 - 0.6 * crk;
  s.a = a;
  s.h = tile * (0.6 + 0.1 * bev + 0.03 * wav) + (1.0 - tile) * 0.3 - 0.2 * crk;
  s.r = mix(0.85, 0.12 + 0.1 * wav, tile);
  s.m = 0.0;
  return s;
}
#endif

void main() {
  vec2 uv = vUv;
  Surf s = surf(uv);
#if PASS == 0
  gl_FragColor = vec4(clamp(s.a, 0.0, 1.0), clamp(s.h, 0.0, 1.0));
#else
  // the slope from the baked height (it wraps): metres per metre, the height's span (uRelief)
  // over the step (2 texels of the tile)
  float e = uTexel;
  float hx = texture(uA, vec3(fract(uv + vec2(e, 0.0)), uLayer)).a - texture(uA, vec3(fract(uv - vec2(e, 0.0)), uLayer)).a;
  float hy = texture(uA, vec3(fract(uv + vec2(0.0, e)), uLayer)).a - texture(uA, vec3(fract(uv - vec2(0.0, e)), uLayer)).a;
  float k = uRelief / (2.0 * e * uTile);
  vec3 n = normalize(vec3(-hx * k, -hy * k, 1.0));
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, clamp(s.r, 0.02, 1.0), clamp(s.m, 0.0, 1.0));
#endif
}`;
