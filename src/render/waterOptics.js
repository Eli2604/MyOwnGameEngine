import SEA_RULES from '../files/rules/seaDisplace.json' with { type: 'json' };
/**
 * The optics of natural water, shared by the sea (render/ocean.js), the sea floor under it
 * (render/archipelago.js, the voxels), inland water (render/waterSurface.js) and the vortex.
 *
 * Light going into water is absorbed per colour, red first (pure water takes ~35 % of the red
 * out of every metre, a few % of the green, ~1 % of the blue): the deeper, the bluer-green, the
 * light that reaches the floor and comes back up (twice the depth) more so. Particles scatter
 * it back up (the colour of deep water: what is scattered over what is absorbed) and make the
 * water hazy. Silt and plankton (turbidity) absorb the blue most (brown-green) and scatter a
 * lot: you see less far down. Turbulence stirs sediment up near the shore and at the surface.
 * A film of oil (grease) takes a little light too.
 *
 * The same formulas run on the CPU (inland water's colour per column, the tests) and in the
 * shaders (WATER_GLSL, built from the same constants).
 */

// absorption (1/m) of pure water, of fine particles in less clear water, and of silt/plankton
export const PURE = [0.35, 0.03, 0.012];
export const PART = [0.08, 0.06, 0.06];
export const SILT = [0.3, 0.45, 0.8];
export const SCAT0 = 0.004; // scattering (1/m) of clear water
export const SCAT_PART = 0.05;
export const SCAT_SILT = 1.0;
export const GREASE_ABS = 0.06;
export const SECCHI = 1.7; // visibility depth ≈ 1.7 / attenuation

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** The water's settings (weather), with their defaults. */
export function waterSettings(w = {}) {
  return {
    clarity: clamp01(w.waterClarity ?? 0.9),
    turbidity: clamp01(w.turbidity ?? 0),
    grease: clamp01(w.grease ?? 0),
    turbulence: clamp01(w.waterTurbulence ?? 0),
  };
}

/**
 * Turbidity where the water is `depth` m deep: what is in it, plus what turbulence stirs up:
 * some everywhere at the surface, much more in the shallows (the sediment off the floor).
 */
export function effectiveTurbidity(turbidity, turbulence, depth = Infinity) {
  const shore = Number.isFinite(depth) ? Math.exp(-Math.max(0, depth) / 3) : 0;
  return clamp01(turbidity + turbulence * (0.15 + 0.6 * shore));
}

/**
 * Absorption (per colour), scattering and attenuation (1/m), the visibility depth (m) and the
 * colour of deep water (what scatters back up out of it, linear RGB) for water of this clarity,
 * turbidity and grease.
 */
export function waterOptics({ clarity = 0.9, turbidity = 0, grease = 0 } = {}) {
  const q = 1 - clamp01(clarity);
  const t = clamp01(turbidity);
  const absorb = PURE.map((p, c) => p + q * PART[c] + t * SILT[c] + grease * GREASE_ABS);
  const scatter = SCAT0 + SCAT_PART * q + SCAT_SILT * t;
  const atten = absorb.map((a) => a + scatter);
  const visibility = Math.min(60, SECCHI / atten[1]);
  return { absorb, scatter, atten, visibility, deep: deepColour(absorb, scatter, t) };
}

/** The colour of infinitely deep water: back-scattered over absorbed light, a little blue sky in it. */
export function deepColour(absorb, scatter, t = 0) {
  // (water molecules scatter the blue a little more; silt is brownish)
  const mol = [0.0006, 0.0012, 0.0026];
  const silt = [1, 0.92, 0.68];
  return absorb.map((a, c) => {
    const b = scatter + mol[c];
    return 0.42 * (b / (a + b)) * (1 + (silt[c] - 1) * t);
  });
}

/** The share of each colour of light left after `path` m through the water. */
export function transmit(path, absorb) {
  return absorb.map((a) => Math.exp(-a * Math.max(0, path)));
}

/**
 * What you see looking down into water `depth` m deep over a floor of colour `floor` (linear
 * RGB): the floor's colour that comes back up (down and up again: twice the depth, red going
 * first), and the light scattered back by the water itself in front of it.
 */
export function waterColour(depth, floor, opts = {}) {
  const t = effectiveTurbidity(opts.turbidity ?? 0, opts.turbulence ?? 0, depth);
  const O = waterOptics({ ...opts, turbidity: t });
  const d = Math.max(0, depth);
  return floor.map((f, c) => {
    const T = Math.exp(-2 * O.atten[c] * d);
    const Ta = Math.exp(-2 * O.absorb[c] * d);
    // scattered light: hides the floor (T), but the part scattered forward still lights it (Ta)
    return f * (0.6 * T + 0.4 * Ta * Math.exp(-O.scatter * d)) + O.deep[c] * (1 - T);
  });
}

const v3 = (a) => `vec3(${a.map((x) => x.toFixed(5)).join(', ')})`;
// whole blood's absorption (1/m), as sim/bloodWater.js BLOOD_ABS (kept here: the optics import nothing from the sim)
const BLOOD_ABS_GLSL = [200, 28000, 15000];

/**
 * GLSL: the waves of bodies moving through the water (sim/waterWake.js w.wake, uploaded by
 * render/waterFx.js): uWWake its rise η (m) in a texture, uWWakeBox its corner x, z, 1/its size
 * (m), the cell (m; 0: none). wWakeH(xz) the rise there (for the vertices: a real height on the
 * drawn surface), wWakeSlope(xz) its slope as the rings' functions give theirs (−∇η, for the normal);
 * wBloodAt(xz) the blood over a square metre there (l/m², sim/bloodWater.js; uWBlood, uWBloodBox).
 * For the vertex shaders only: their textures are read there and handed on as a varying (the slope
 * and the blood: wWakeVary), so the water's fragment shaders, near their limit of texture units
 * (the mirror, the scene behind, the depth, the shadows), take none more.
 */
export const WAKE_GLSL = /* glsl */ `
uniform sampler2D uWWake;
uniform vec4 uWWakeBox;
float wWakeH(vec2 p) {
  if (uWWakeBox.w <= 0.0) return 0.0;
  vec2 uv = (p - uWWakeBox.xy) * uWWakeBox.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  // (faded out over the last metres of its window)
  vec2 e = min(uv, 1.0 - uv) / (uWWakeBox.z * 2.0);
  return texture2D(uWWake, uv).r * clamp(min(e.x, e.y), 0.0, 1.0);
}
vec2 wWakeSlope(vec2 p) {
  float e = uWWakeBox.w;
  if (e <= 0.0) return vec2(0.0);
  return -vec2(wWakeH(p + vec2(e, 0.0)) - wWakeH(p - vec2(e, 0.0)), wWakeH(p + vec2(0.0, e)) - wWakeH(p - vec2(0.0, e))) / (2.0 * e);
}
uniform sampler2D uWBlood;
uniform vec4 uWBloodBox;
float wBloodAt(vec2 p) {
  if (uWBloodBox.w <= 0.0) return 0.0;
  vec2 uv = (p - uWBloodBox.xy) * uWBloodBox.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return max(0.0, texture2D(uWBlood, uv).r);
}
// (for the varying: the slope x, z and the blood)
vec3 wWakeVary(vec2 p) { return vec3(wWakeSlope(p), wBloodAt(p)); }
`;

/**
 * GLSL: no sea inside an open hull (FEAT-320, sim/hullMask.js): the nearest hulls (render/waterFx.js
 * sets them: WATER_UNIFORMS uWDry*): uWDry[k] the world into its frame (x along, y up from its keel,
 * z across), uWDryBox[k] its x0, x1, D (its table's top) and the level under which the sea shows in
 * it (the water aboard), uWDryHalf its half-breadths (a vec4 a station: its DRY_NY = 4 heights, y by
 * D·(j/(ny−1))²), uWDryN how many. wDry(p): the point p (world) is in a dry inside (the fragment cut).
 * For the fragment shaders: uniforms only, no texture (they are near their limit of texture units).
 */
export const DRY_MAX = SEA_RULES.hullMask.max, DRY_NX = SEA_RULES.hullMask.nx, DRY_NY = SEA_RULES.hullMask.ny;
// (a station's heights one vec4: uniform vectors are few in the sea's fragment shader)
if (DRY_NY !== 4) throw new Error('files/rules/seaDisplace.json hullMask.ny: 4 (one vec4 a station)');
export const DRY_GLSL = /* glsl */ `
uniform mat4 uWDry[${DRY_MAX}];
uniform vec4 uWDryBox[${DRY_MAX}];
uniform vec4 uWDryHalf[${DRY_MAX * DRY_NX}];
uniform float uWDryN;
bool wDry(vec3 p) {
  for (int k = 0; k < ${DRY_MAX}; k++) {
    if (float(k) >= uWDryN) break;
    vec3 q = (uWDry[k] * vec4(p, 1.0)).xyz;
    vec4 B = uWDryBox[k];
    if (q.x <= B.x || q.x >= B.y || q.y < 0.0 || q.y >= B.z || q.y <= B.w) continue;
    float u = (q.x - B.x) / (B.y - B.x) * ${(DRY_NX - 1).toFixed(1)};
    int i = min(int(u), ${DRY_NX - 2});
    float fu = u - float(i);
    float v = sqrt(q.y / B.z) * ${(DRY_NY - 1).toFixed(1)};
    int j = min(int(v), ${DRY_NY - 2});
    float fv = v - float(j);
    vec4 A = uWDryHalf[k * ${DRY_NX} + i], C = uWDryHalf[k * ${DRY_NX} + i + 1];
    float h0 = mix(A[j], A[j + 1], fv);
    float h1 = mix(C[j], C[j + 1], fv);
    if (abs(q.z) < mix(h0, h1, fu)) return true;
  }
  return false;
}
`;

/**
 * GLSL: the same optics. Needs the uniforms of render/waterSurface.js (WATER_UNIFORMS).
 *  wTurbidAt(depth) the effective turbidity there; wAbsorb(t), wScatter(t), wDeep(t), wVis(t);
 *  wSeen(floor, depth, t) the floor as seen from above through `depth` m of water;
 *  wCaustic(xz, t) the dancing light on a shallow floor; wSlick(xz) where the grease lies;
 *  wSheen(N, V, xz) its rainbow; wGlint(N, V, xz) the sun's glitter on the waves.
 */
/**
 * The swash: the sheet of water each wave sends up the beach and that runs back down it, its edge
 * a line of foam (render/waterSurface.js draws it on the ground at the sea's edge).
 *  T: s from one to the next; up: the share of it the uprush takes (fast up, slower back);
 *  the reach (m over the still sea) by the waves' height: min + perHs · Hs, at most max;
 *  ripple: m from crest to crest of the ripple marks the waves leave in the sand; near: m from the
 *  water within which the ground is the shore's; high: the highest it runs as a share of
 *  its mean reach (the sand wet up to there); film: s the film of water it leaves soaks into the sand
 *  in (glossy, then matt). T: its period without the sea's (the waves' Tp: render/oceanShore.js).
 */
export const SWASH = { T: 7, up: 0.35, min: 0.08, perHs: 0.12, max: 0.36, ripple: 0.13, near: 9, high: 1.3, film: 2.5 };

/** How high over the still sea (m) the swash of waves Hs high runs up. */
export const swashReach = (Hs) => Math.max(SWASH.min, Math.min(SWASH.max, SWASH.min + SWASH.perHs * Math.max(0, Hs)));

/** Where the swash's front is (0 at the still waterline .. 1 at its reach) at phase ph (0..1) of its cycle: up fast, slowing; back slower. */
export function swashRun(ph) {
  const p = ph - Math.floor(ph);
  return p < SWASH.up ? 1 - (1 - p / SWASH.up) ** 2 : (1 - (p - SWASH.up) / (1 - SWASH.up)) ** 1.6;
}

/**
 * The sand hgt metres over the still sea, the swash's reach R: 'under' (under water), 'wet' (the
 * swash washes it: dark, glossy), 'dry' (above its reach: pale).
 */
export const shoreZone = (hgt, R) => (hgt < 0 ? 'under' : hgt <= R ? 'wet' : 'dry');

export const WATER_GLSL = /* glsl */ `
uniform vec3 uWSunDir;
uniform vec3 uWSunCol;
uniform float uWSun, uWTime, uWClarity, uWTurbid, uWGrease, uWTurb, uWRain;
// the rings people wading make (sim/wading.js w.wadeRings): x, z, age (s), height (m)
uniform vec4 uWWade[16];
vec2 wWadeRings(vec2 p) {
  vec2 g = vec2(0.0);
  for (int k = 0; k < 16; k++) {
    vec4 R = uWWade[k];
    if (R.w <= 0.0) continue;
    vec2 dv = p - R.xy;
    float d = length(dv);
    float r = 0.05 + 0.4 * R.z; // (short waves: they spread at a few decimetres a second)
    float x = (d - r) * 18.0;
    float env = exp(-x * x * 0.05) * exp(-R.z * 0.8) / (1.0 + 1.5 * d);
    g += dv / max(d, 1e-3) * cos(x) * env * R.w * 18.0;
  }
  return g;
}
// the rings a splash sends out (a dolphin's leap, a whale's breach: sim/cetaceans.js w.splashRings):
// uWSplash x, z, age (s), height (m); uWSplashW its wavelength (m), speed (m/s), life (s). A packet of
// waves λ long spreading at c, widening as it goes (the longer waves run ahead), lower as it spreads
uniform vec4 uWSplash[8];
uniform vec4 uWSplashW[8];
// the white water round a splash: x, z, radius (m), strength 0..1
uniform vec4 uWSplashFoam[8];
// blood in the water (sim/bloodWater.js, render/waterFx.js): the water's colour c (seen from above:
// its body, the bed through it) reddened by b, the blood over a square metre there (l/m², read in the
// vertex shader: WAKE_GLSL wBloodAt). Haemoglobin takes the green and blue out of the light going down
// and back up; its cells scatter a dark red back. k: the path's length over the depth (down and back
// up, more at a slant); lit: the light on it
vec3 wBloodTint(vec3 c, float b, float k, vec3 lit) {
  if (b <= 0.0) return c;
  vec3 od = b * 1e-3 * ${v3(BLOOD_ABS_GLSL)} * k;
  float seen = smoothstep(2e-5, 2e-4, b);
  vec3 T = exp(-od);
  // (its cells' back-scatter: dark red, as much as the green it takes)
  vec3 red = vec3(0.16, 0.006, 0.006) * (1.0 - T.g) * lit;
  return mix(c, c * T + red, seen);
}
// the ground trembling under still water (sim/shake.js: a tank going by, a rotor low, a blast's
// wave): uWShake x, z, PPV0 (mm/s at 10 m), the ground's loss α (1/m). The PPV there as the field
// has it, fine rings running out from the source and the standing ripples of the shaken water
uniform vec4 uWShake[4];
vec2 wAirRipples(vec2 p);
vec2 wShakeRipples(vec2 p) {
  vec2 g = wAirRipples(p); // (and the air blowing hard over it: a wash, a gust)
  for (int k = 0; k < 4; k++) {
    vec4 S = uWShake[k];
    if (S.z <= 0.0) continue;
    vec2 dv = p - S.xy;
    float d = max(length(dv), 1.0);
    float a = S.z * sqrt(10.0 / d) * exp(-S.w * max(0.0, d - 10.0));
    float amp = clamp(a * 0.06, 0.0, 0.6);
    if (amp < 0.004) continue;
    float ph = uWTime * 31.0;
    g += dv / d * sin(d * 40.0 - ph) * amp;
    g += vec2(sin(p.x * 47.0 + ph * 0.7), sin(p.y * 43.0 - ph * 0.9)) * amp * 0.5;
  }
  return g;
}
// (the splash rings with the tremble's: every water that draws the one draws the other)
vec2 wSplashRings(vec2 p) {
  vec2 g = wShakeRipples(p);
  for (int k = 0; k < 8; k++) {
    vec4 R = uWSplash[k];
    if (R.w <= 0.0) continue;
    vec4 W = uWSplashW[k];
    vec2 dv = p - R.xy;
    float d = length(dv);
    float r = W.y * R.z;
    float kw = 6.2832 / W.x;
    float sig = W.x * (0.9 + 0.35 * R.z);
    float x = d - r;
    float env = exp(-x * x / (sig * sig)) * smoothstep(W.z, W.z * 0.4, R.z) / (1.0 + 0.6 * d / W.x);
    // (only behind the front: the ripples trail it)
    env *= smoothstep(sig * 1.2, 0.0, x) * smoothstep(0.0, 0.3, R.z);
    g += dv / max(d, 1e-3) * sin(x * kw - R.z * 3.0) * env * R.w * kw;
  }
  return g;
}
float wSplashFoam(vec2 p) {
  float f = 0.0;
  for (int k = 0; k < 8; k++) {
    vec4 F = uWSplashFoam[k];
    if (F.w <= 0.0) continue;
    float d = length(p - F.xy) / max(F.z, 0.05);
    f = max(f, F.w * smoothstep(1.0, 0.45, d) * (0.65 + 0.35 * smoothstep(0.9, 0.2, d)));
  }
  return f;
}
// (a hash without sin: sin of a large argument loses its digits on a GPU, the noise in squares far out: PLAN3 DU)
float wHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// rain on still water: rings spreading where the drops land (uWRain: 0 none … 1 a downpour);
// the slope they give the surface at p (m), to add to its normal
vec2 wRainRings(vec2 p) {
  vec2 grad = vec2(0.0);
  if (uWRain <= 0.0) return grad;
  for (int L = 0; L < 2; L++) {
    float sc = L == 0 ? 0.3 : 0.19;
    vec2 g = p / sc + float(L) * 17.3;
    vec2 id = floor(g);
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec2 c = id + vec2(float(i), float(j));
        float tt = uWTime * 1.5 + wHash(c) * 11.0;
        float cyc = floor(tt);
        float a = fract(tt);
        vec2 hc = vec2(wHash(c + cyc * 1.37), wHash(c * 1.7 - cyc));
        if (hc.x > uWRain) continue;
        vec2 dv = g - (c + 0.15 + 0.7 * hc);
        float d = length(dv) * sc;
        float x = (d - a * 0.15) * 80.0;
        float amp = (1.0 - a) * (1.0 - a) * exp(-x * x * 0.12);
        grad += dv / max(length(dv), 1e-4) * sin(x) * amp;
      }
  }
  return grad * 0.55;
}
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), u.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), u.x), u.y);
}
// the air blowing hard over the water (sim/airOverWater.js, FEAT-364: a rotor's or a dragon's wash, a fan, a
// strong gust): uWAir x, z, reach (m; 1e5: everywhere), strength (0..1); uWAirD the way it blows (x, z), its speed
// (m/s), 1: out every way from its middle (a wash). Fine ripples running with the air, gathered into patches (cat's
// paws) carried downwind by a slow noise; the slope they give the surface at p
uniform vec4 uWAir[4];
uniform vec4 uWAirD[4];
vec2 wAirRipples(vec2 p) {
  vec2 g = vec2(0.0);
  for (int k = 0; k < 4; k++) {
    vec4 A = uWAir[k];
    if (A.w <= 0.0) continue;
    vec4 D = uWAirD[k];
    vec2 dv = p - A.xy;
    float d = length(dv);
    float env = 1.0 - smoothstep(0.55 * A.z, A.z, d);
    if (env <= 0.0) continue;
    vec2 dir = D.w > 0.5 ? dv / max(d, 1e-3) : D.xy;
    if (dot(dir, dir) < 1e-4) dir = vec2(1.0, 0.0);
    // (the paws: a slow noise carried downwind; the ripples: short crests across the air's way, faster in more air)
    vec2 q = p - dir * uWTime * (0.25 * D.z + 0.4);
    float paw = smoothstep(0.3, 0.75, wNoise(q * 0.3) * 0.7 + wNoise(q * 0.9) * 0.3);
    vec2 nn = vec2(-dir.y, dir.x);
    float s = dot(q, dir) * (7.0 + 0.4 * D.z), t = dot(q, nn) * 3.1;
    float ph = uWTime * (4.0 + 0.5 * D.z);
    vec2 rip = dir * sin(s - ph + 1.6 * sin(t * 0.7)) + nn * 0.35 * sin(t * 1.9 + s * 0.3);
    g += rip * A.w * env * mix(0.25, 1.0, paw) * 0.45;
  }
  return g;
}
// a breath's bubbles boiling up on the surface (sim/waterBody.js w.bubblePatches, PLAN3 EO; render/bubbles.js
// sets them): uWBubble x, z, radius (m), strength (0..1); uWBubbleT its age (s), a seed, how hard it boils
// now (0..1: fed of late), its rings (0: a smooth fleck of foam far off; 3 at its finest). Returns the foam
// (x) and the slope it gives the surface (yz): rings of froth carried out from the middle by the upwelling,
// the middle domed and broken by bursts popping, flecks of foam twinkling over it
uniform vec4 uWBubble[8];
uniform vec4 uWBubbleT[8];
vec3 wBubblePatch(vec2 p) {
  vec3 o = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    vec4 B = uWBubble[k];
    if (B.w <= 0.0) continue;
    vec2 dv = p - B.xy;
    float d = length(dv);
    float R = max(B.z, 0.1);
    float u = d / R;
    if (u > 1.7) continue;
    vec4 T = uWBubbleT[k];
    float n = wNoise(dv * 7.0 + T.y + uWTime * 0.6);
    // the middle: the upwelling's dome, white where it boils hardest
    float core = smoothstep(0.7, 0.0, u) * T.z * (0.45 + 0.55 * n);
    // the rings: the bursts' froth carried outwards, spreading and thinning (T.w of them)
    float ring = 0.0;
    for (int j = 0; j < 3; j++) {
      if (float(j) >= T.w) break;
      float a = fract(T.x * 0.45 + float(j) / max(1.0, T.w) + T.y * 0.1);
      float rr = R * (0.2 + 1.1 * a);
      float x = (d - rr) / (0.05 + 0.08 * R);
      ring = max(ring, exp(-x * x) * (1.0 - a) * (0.55 + 0.45 * wNoise(dv * 11.0 + float(j) * 5.3 + T.y)));
    }
    // flecks: small bursts popping all over it (~7 cm cells twinkling)
    vec2 c = floor(p * 14.0);
    float tw = fract(uWTime * (1.2 + wHash(c + T.y)) + wHash(c * 1.7 + T.y));
    float fleck = step(0.6, wHash(c - floor(uWTime * 2.0 + wHash(c) * 5.0))) * (1.0 - tw) * smoothstep(1.2, 0.3, u) * T.z;
    float foam = max(max(ring * 0.95, core * 0.7), fleck * 0.75) * B.w;
    if (T.w < 0.5) foam = B.w * smoothstep(1.0, 0.3, u) * 0.6;
    o.x = max(o.x, foam * smoothstep(1.7, 1.0, u));
    // its slope: the dome (lifted in the middle), the rings' ripple running out
    float rip = sin(d * 38.0 - uWTime * 8.0 + T.y) * 0.18 * smoothstep(1.5, 0.2, u) * step(0.5, T.w);
    o.yz += dv / max(d, 1e-3) * (rip + 0.5 * u * exp(-u * u * 2.0) * T.z) * B.w;
  }
  return o;
}
float wTurbidAt(float depth) {
  return clamp(uWTurbid + uWTurb * (0.15 + 0.6 * exp(-max(depth, 0.0) / 3.0)), 0.0, 1.0);
}
vec3 wAbsorb(float t) {
  return ${v3(PURE)} + (1.0 - uWClarity) * ${v3(PART)} + t * ${v3(SILT)} + uWGrease * ${GREASE_ABS.toFixed(3)};
}
float wScatter(float t) { return ${SCAT0.toFixed(4)} + ${SCAT_PART.toFixed(3)} * (1.0 - uWClarity) + ${SCAT_SILT.toFixed(3)} * t; }
vec3 wDeep(float t) {
  vec3 a = wAbsorb(t);
  vec3 b = vec3(wScatter(t)) + vec3(0.0006, 0.0012, 0.0026);
  return 0.42 * (b / (a + b)) * mix(vec3(1.0), vec3(1.0, 0.92, 0.68), t);
}
float wVis(float t) { return min(60.0, ${SECCHI.toFixed(2)} / (wAbsorb(t).g + wScatter(t))); }
// (k: the light's path down to the floor and back up to the eye, in depths: 2 looking straight
// down with the sun overhead, longer for a low sun or a slanting view)
vec3 wSeenK(vec3 floorCol, float depth, float t, float k) {
  vec3 a = wAbsorb(t);
  float s = wScatter(t);
  float d = max(depth, 0.0);
  vec3 T = exp(-k * (a + s) * d);
  vec3 Ta = exp(-k * a * d);
  return floorCol * (0.6 * T + 0.4 * Ta * exp(-0.5 * k * s * d)) + wDeep(t) * (1.0 - T);
}
vec3 wSeen(vec3 floorCol, float depth, float t) { return wSeenK(floorCol, depth, t, 2.0); }
// the path factor k for a view along V (from the surface to the eye) with the sun where it is
float wPath(vec3 V) { return 1.0 / max(0.35, normalize(uWSunDir).y) + 1.0 / max(0.3, abs(V.y)); }
// caustics: the waves focus the sunlight into a moving net of bright lines on a shallow floor
float wCaustic(vec2 xz, float t) {
  vec2 p = xz * 1.4;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 3; n++) {
    float tt = t * 0.55 * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.006), p.y / (cos(i.y + tt) / 0.006)));
  }
  c /= 3.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.0);
}
// a film of oil: in patches, drifting slowly (0..1)
float wSlick(vec2 xz) {
  if (uWGrease <= 0.0) return 0.0;
  float n = wNoise(xz * 0.06 + uWTime * 0.01) * 0.65 + wNoise(xz * 0.21 - uWTime * 0.02) * 0.35;
  return smoothstep(1.0 - uWGrease * 1.1, 1.05 - uWGrease * 0.85, n) * uWGrease;
}
// thin-film interference: the colours of oil on water, changing with the film's thickness and the angle
vec3 wSheen(vec3 N, vec3 V, vec2 xz, float slick) {
  // (the film thins and thickens over metres: broad bands of colour, shifting with the angle)
  float th = wNoise(xz * 0.18 + uWTime * 0.02) * 1.4 + wNoise(xz * 0.5 - uWTime * 0.01) * 0.4 + abs(normalize(V).y) * 0.5;
  vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (th + vec3(0.0, 0.33, 0.67)));
  return (rainbow - 0.35) * slick * (0.12 + 0.3 * pow(1.0 - abs(dot(N, V)), 2.0));
}
// the sun mirrored in the waves: a narrow core and a broad glitter path, sparkling
vec3 wGlint(vec3 N, vec3 V, vec2 xz, float slick) {
  if (uWSun <= 0.0) return vec3(0.0);
  vec3 R = reflect(-V, N);
  float s = max(dot(R, normalize(uWSunDir)), 0.0);
  float spark = smoothstep(0.55, 0.95, wNoise(xz * 9.0 + vec2(uWTime * 2.3, -uWTime * 1.7)) * 0.6 + wNoise(xz * 23.0 - uWTime * 3.1) * 0.4);
  float core = pow(s, mix(900.0, 2400.0, slick)) * 14.0;
  float path = pow(s, 70.0) * (0.25 + 5.0 * spark) * (1.0 - 0.8 * slick);
  return uWSunCol * uWSun * (core + path);
}
`;

/*
 * The surface itself, as glass is (render/windows.js): water (n = 1.333) reflects by the Fresnel
 * equations, ~2 % looking straight down, all of it at a grazing look; what is not reflected goes
 * in, bent towards the vertical by Snell's law, so the floor is seen nearer than it is (straight
 * down at 1/1.333 of its depth, less still at a slant) and shifted by every ripple's slope.
 */

/** The refractive index of water (fresh or sea: 1.333 .. 1.34). */
export const N_WATER = 1.333;

/**
 * The share of unpolarised light reflected at a surface between media of index n1 (the light's
 * side) and n2, for an angle of incidence with cosine cosI (the full Fresnel equations: the mean
 * of the s- and p-polarised reflectances). 1 past the critical angle (total internal reflection,
 * looking up from under water).
 */
export function fresnel(cosI, n1 = 1, n2 = N_WATER) {
  const c = Math.min(1, Math.max(0, Math.abs(cosI)));
  const sinT2 = ((n1 / n2) ** 2) * (1 - c * c);
  if (sinT2 >= 1) return 1;
  const cosT = Math.sqrt(1 - sinT2);
  const rs = (n1 * c - n2 * cosT) / (n1 * c + n2 * cosT);
  const rp = (n2 * c - n1 * cosT) / (n2 * c + n1 * cosT);
  return 0.5 * (rs * rs + rp * rp);
}

/** Schlick's approximation of the same (R0 = ((n1 − n2)/(n1 + n2))²: 0.0204 for air to water). */
export function fresnelSchlick(cosI, n1 = 1, n2 = N_WATER) {
  const r0 = ((n1 - n2) / (n1 + n2)) ** 2;
  return r0 + (1 - r0) * (1 - Math.min(1, Math.abs(cosI))) ** 5;
}

/** Snell's law: the cosine of the refracted ray's angle (from the normal), or null past the critical angle. */
export function refractCos(cosI, n1 = 1, n2 = N_WATER) {
  const c = Math.min(1, Math.abs(cosI));
  const sinT2 = ((n1 / n2) ** 2) * (1 - c * c);
  return sinT2 >= 1 ? null : Math.sqrt(1 - sinT2);
}

/**
 * How deep a floor `depth` m down looks, seen from the air at `angle` (radians from the
 * vertical): where the straight line of sight passes over the point the bent ray really reaches
 * (the image the refraction in the shaders draws). depth·cosθi / (n·cosθt): depth/1.333 looking
 * straight down, shallower at a slant, going to nothing at a grazing look.
 */
export function apparentDepth(depth, angle = 0, n = N_WATER) {
  const cosI = Math.cos(angle);
  return (depth * cosI) / (n * refractCos(cosI, 1, n));
}

/**
 * Where the refraction looks the scene behind the water up (WATER_SURFACE_GLSL wRefrUv, the same): uv where the
 * bent ray's point projects ([x, y], 0..1), lo..hi the copy's texel centres. A point off the copy's edge (the water
 * at the screen's bottom looking down to a bed under it) mirrored back in across that edge: each pixel reads its own
 * place a little inside, the bed's continuation, where a clamp per axis read the edge's row for every such pixel and
 * drew vertical streaks up the water's bottom edge (FEAT-344). A bend past the whole copy is clamped after.
 */
export function refrUv(uv, lo = 0, hi = 1) {
  const f = (v) => Math.max(lo, Math.min(hi, hi - Math.abs(hi - (lo + Math.abs(v - lo)))));
  return [f(uv[0]), f(uv[1])];
}

/**
 * GLSL: the surface's optics, for the water surfaces (the sea, ponds and rivers, puddles; not the
 * floors under them). Needs WATER_GLSL before it and the uniforms of render/waterSurface.js
 * (WATER_UNIFORMS); render/waterMirror.js fills the textures.
 *  wFresnel(cosI) the reflectance from the air; wPathIn(V) the light's path down to a floor and
 *  back up to the eye in depths, both bent by the surface; wReflection(P, N, sky) the scene
 *  mirrored in the water (the planar pass when this water lies at its level, else the sky);
 *  wRefracted(P, N, V, depth) what lies under the water (the opaque scene behind it) where the
 *  bent ray meets a floor `depth` m down; wRefrOn() whether that scene is there to be seen.
 */
export const WATER_SURFACE_GLSL = /* glsl */ `
uniform sampler2D uWMirror, uWBehind, uWBehindDepth;
uniform mat4 uWMirrorMat, uWViewProj;
uniform vec4 uWMirrorRect;
uniform vec2 uWBehindRes;
uniform float uWMirrorOn, uWMirrorY, uWRefr, uWBehindZ;
const float W_N = ${N_WATER.toFixed(3)};
float wFresnel(float cosI) {
  float c = clamp(abs(cosI), 0.0, 1.0);
  float cosT = sqrt(max(0.0, 1.0 - (1.0 - c * c) / (W_N * W_N)));
  float rs = (c - W_N * cosT) / (c + W_N * cosT);
  float rp = (W_N * c - cosT) / (W_N * c + cosT);
  return 0.5 * (rs * rs + rp * rp);
}
// (the cosine of a ray's angle in the water, for one at cosine c in the air)
float wCosIn(float c) { return sqrt(max(0.0, 1.0 - (1.0 - c * c) / (W_N * W_N))); }
float wPathIn(vec3 V) { return 1.0 / max(0.4, wCosIn(max(normalize(uWSunDir).y, 0.0))) + 1.0 / max(0.4, wCosIn(abs(V.y))); }
vec3 wReflection(vec3 P, vec3 N, vec3 sky) {
  if (uWMirrorOn < 0.5) return sky;
  // (water a little off the mirror's level: where the line of sight meets that level instead)
  float dy = P.y - uWMirrorY;
  float w = 1.0 - smoothstep(0.15, 0.6, abs(dy));
  if (w <= 0.0) return sky;
  vec3 E = cameraPosition;
  vec3 Q = abs(E.y - P.y) > 1e-3 ? E + (P - E) * ((E.y - uWMirrorY) / (E.y - P.y)) : P;
  vec4 c = uWMirrorMat * vec4(Q, 1.0);
  if (c.w <= 0.0) return sky;
  // the ripples tilt the mirror: the reflected ray swings by twice their slope
  vec2 uv = c.xy / c.w + clamp(N.xz * vec2(0.45, -0.3), -0.06, 0.06);
  uv = clamp(uv, uWMirrorRect.xy, uWMirrorRect.zw);
  return mix(sky, texture2D(uWMirror, uv).rgb, w);
}
float wRefrOn() { return uWRefr; }
// (a point off the copy's edge mirrored back in across it: refrUv's)
vec2 wRefrUv(vec2 uv, vec2 lo, vec2 hi) { return clamp(hi - abs(hi - (lo + abs(uv - lo))), lo, hi); }
vec3 wRefracted(vec3 P, vec3 N, vec3 V, float depth) {
  vec3 T = refract(-V, N, 1.0 / W_N);
  vec3 F = P + T * (max(depth, 0.0) / max(-T.y, 0.2));
  vec4 c = uWViewProj * vec4(F, 1.0);
  vec2 lo = vec2(0.5) / uWBehindRes;
  vec2 uv0 = gl_FragCoord.xy / uWBehindRes;
  vec2 uv = c.w > 0.0 ? c.xy / c.w * 0.5 + 0.5 : uv0;
  // (off the copy's edge: mirrored back in, not clamped axis by axis, which read the edge's row for every such
  // pixel and drew streaks up the water's bottom edge: FEAT-344)
  uv = wRefrUv(uv, lo, vec2(1.0) - lo);
  // (something nearer than the water there, a leg or a post in front of it, is not under it:
  // the scene straight behind instead)
  if (uWBehindZ > 0.5 && texture2D(uWBehindDepth, uv).r < gl_FragCoord.z) uv = uv0;
  return texture2D(uWBehind, uv).rgb;
}
`;
