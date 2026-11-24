/**
 * The clouds (PLAN2 E): a layer at its base height (weather.cloudBase, m), its cover (0 a clear sky
 * .. 1 overcast; weather.clouds, or -1: from the sunshine), its kind: cumulus (heaps, flat bases,
 * domed tops, gaps of blue), stratus (a grey sheet, soft; the rain's nimbus darker), storm (towering,
 * dark, dense). The layer drifts with the wind aloft (faster than at the ground). Their shadows on
 * the ground: where the line to the sun passes through a cloud (the layer seen along the sun's
 * direction from each point), the sun is cut (direct light: render/clouds.js; the sunshine the
 * simulation sees at a point: sunThroughClouds).
 *
 * The density field is a small tiled map (cloudMap: value noise in a few octaves, made once, its
 * values spread evenly over 0..1 so the cover set is the share of the sky covered), read here as
 * the shaders read it as a texture (CLOUD_GLSL): the shadows the simulation counts are those drawn,
 * and the clouds in the sky (flat or as a volume: render/clouds.js) stand over them.
 *
 *   scale   m per cell of the map's coarsest octave (the map: MAP_CELLS of them a side)
 *   edge    how soft the clouds' outline is (in the map's values)
 *   soft    0 the broken map (heaps) .. 1 the smooth one (a sheet)
 *   thick   m from the base to the highest tops; heap: how far the tops follow the density
 *           (1 domes over the thick of each cloud, 0 a slab)
 *   dens    the cloud's extinction (per m): how fast light dies in it
 *   dark    how dark its body and underside are (the rain's and the storm's)
 */
export const CLOUD_KINDS = {
  cumulus: { scale: 260, edge: 0.09, soft: 0, dark: 0.12, aloft: 1.8, thick: 650, heap: 1, dens: 0.03 },
  stratus: { scale: 1900, edge: 0.3, soft: 1, dark: 0.3, aloft: 1.4, thick: 300, heap: 0.15, dens: 0.014 },
  storm: { scale: 1100, edge: 0.14, soft: 0.35, dark: 0.7, aloft: 2.4, thick: 3200, heap: 0.85, dens: 0.04 },
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** The kind of cloud the weather makes (its own `cloudKind`, or by the rain, the hail, the lightning, the fog). */
export function cloudKind(weather = {}) {
  if (CLOUD_KINDS[weather.cloudKind]) return weather.cloudKind;
  // (hail falls from a thunderstorm's cells)
  if (weather.lightning > 0 || (weather.rain ?? 0) > 8 || (weather.hail ?? 0) > 0) return 'storm';
  return (weather.rain ?? 0) > 0.5 || (weather.fog ?? 0) > 0.5 ? 'stratus' : 'cumulus';
}

/**
 * The share of the sky under cloud (0..1) the weather makes: as set (`clouds`), else from the
 * sunshine; rain and hail fall from a sky mostly (hail: nearly all) covered; fog lies under a
 * low sheet.
 */
export function cloudCover(weather = {}) {
  const sun = clamp01(weather.sunshine ?? 1);
  let cover = Number.isFinite(weather.clouds) && weather.clouds >= 0 ? weather.clouds : 0.12 + 0.85 * (1 - sun);
  if ((weather.rain ?? 0) > 0 || (weather.hail ?? 0) > 0) cover = Math.max(cover, (weather.hail ?? 0) > 0 ? 0.9 : 0.75);
  if ((weather.fog ?? 0) > 0) cover = Math.max(cover, 0.9 * weather.fog);
  // (a thunderstorm's sky is closed but for a rent or two)
  if (weather.lightning > 0 || (weather.rain ?? 0) > 8) cover = Math.max(cover, 0.92);
  return clamp01(cover);
}

/** The layer as it is now: cover, base, kind, its shape, its drift (m) with the wind aloft. */
export function cloudLayer(weather = {}, t = 0) {
  const kind = cloudKind(weather);
  const K = CLOUD_KINDS[kind];
  const cover = cloudCover(weather);
  const rad = ((weather.windDir ?? 0) * Math.PI) / 180;
  const U = (weather.windSpeed ?? 0) * K.aloft + 2; // (a breeze aloft even on a still day)
  // (the rain's nimbus: the heavier it falls the darker the cloud it falls from)
  const dark = Math.min(0.85, K.dark + Math.min(0.4, (weather.rain ?? 0) / 40));
  const base = weather.cloudBase > 0 ? weather.cloudBase : kind === 'storm' ? 700 : kind === 'stratus' ? ((weather.fog ?? 0) > 0.5 ? 320 : 500) : 1200;
  return { kind, cover, base, scale: K.scale, edge: K.edge, soft: K.soft, dark, thick: K.thick, heap: K.heap, dens: K.dens, drift: [Math.cos(rad) * U * t, Math.sin(rad) * U * t] };
}

/** The map: MAP_N texels a side, MAP_CELLS cells of its coarsest octave a side (it tiles). */
export const MAP_N = 512;
export const MAP_CELLS = 16;

const fract = (x) => x - Math.floor(x);
const hash = (x, y, s) => fract(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);
// value noise on a lattice that wraps every `period` cells (L: the lattice's values)
function noise(x, y, period, L) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ix % period, y0 = iy % period;
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const a = L[x0 + period * y0], b = L[x1 + period * y0], c = L[x0 + period * y1], d = L[x1 + period * y1];
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const lattice = (period, s) => Float32Array.from({ length: period * period }, (_, i) => hash(i % period, Math.floor(i / period), s));

// a channel: `octaves` of the noise, then its values ranked (0..255: as many texels at each value)
function channel(octaves, seed) {
  const n = MAP_N;
  const f = new Float32Array(n * n);
  for (let o = 0, amp = 0.5, cells = MAP_CELLS; o < octaves; o++, amp *= 0.5, cells *= 2) {
    const L = lattice(cells, seed + o);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f[x + n * y] += noise((x / n) * cells, (y / n) * cells, cells, L) * amp;
  }
  // (ranked by counting: how many texels lie under each of 65536 levels)
  let lo = Infinity, hi = -Infinity;
  for (const v of f) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  const B = 65536, k = (B - 1) / (hi - lo || 1);
  const count = new Uint32Array(B + 1);
  for (const v of f) count[Math.floor((v - lo) * k) + 1]++;
  for (let b = 1; b <= B; b++) count[b] += count[b - 1];
  const out = new Uint8Array(n * n);
  for (let i = 0; i < f.length; i++) out[i] = Math.min(255, Math.floor((count[Math.floor((f[i] - lo) * k)] / f.length) * 256));
  return out;
}

let MAP = null;
/** The map (made once): RGBA bytes, MAP_N a side: R the broken field (3 octaves: its finest cell 8 texels, smooth between them; finer detail is the volume's own 3D noise), G the smooth one (2). */
export function cloudMap() {
  if (MAP) return MAP;
  const r = channel(3, 1), g = channel(2, 9);
  MAP = new Uint8Array(MAP_N * MAP_N * 4);
  for (let i = 0; i < MAP_N * MAP_N; i++) (MAP[i * 4] = r[i]), (MAP[i * 4 + 1] = g[i]), (MAP[i * 4 + 3] = 255);
  return MAP;
}

// the map at (u, v) (in tiles), channel c: between its texels as the GPU's linear filter reads it
function mapAt(u, v, c) {
  const M = cloudMap(), n = MAP_N;
  const x = fract(u) * n - 0.5, y = fract(v) * n - 0.5;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const x0 = (ix + n) % n, y0 = (iy + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
  const a = M[(x0 + n * y0) * 4 + c], b = M[(x1 + n * y0) * 4 + c], d = M[(x0 + n * y1) * 4 + c], e = M[(x1 + n * y1) * 4 + c];
  return (a + (b - a) * fx + (d - a) * fy + (a - b - d + e) * fx * fy) / 255;
}

/** The cloud's density (0..1) over the ground point (x, z) of the layer L (its own coordinates). */
export function cloudDensity(L, x, z) {
  const u = (x + L.drift[0]) / (L.scale * MAP_CELLS), v = (z + L.drift[1]) / (L.scale * MAP_CELLS);
  const r = mapAt(u, v, 0), g = mapAt(u, v, 1);
  // (the field, and over it a slow change from place to place: here more cloud, there a clearing;
  // it also keeps the map's repeat from showing)
  const n = r + (g - r) * L.soft + (mapAt(u * 0.171 + 0.37, v * 0.171 + 0.37, 1) - 0.5) * 0.3;
  // (cover: the share of the sky the field's top takes; an overcast sky closed all over)
  const lo = 1 - L.cover * (1 + 0.2 * L.cover);
  return Math.max(0, Math.min(1, (n - lo + L.edge) / (2 * L.edge)));
}

/**
 * The share of the sun that reaches (x, y, z) through the clouds (0 in a cloud's shadow .. 1),
 * the sun in direction sunDir (unit, up positive).
 */
export function sunThroughClouds(L, x, y, z, sunDir) {
  if (!sunDir || sunDir[1] <= 0.02 || L.cover <= 0) return L.cover >= 1 ? 0.25 : 1;
  const k = (L.base - y) / sunDir[1];
  const d = cloudDensity(L, x + sunDir[0] * k, z + sunDir[2] * k);
  return 1 - d * (0.75 + 0.2 * L.dark);
}

/**
 * The GLSL of the same field (the map as the texture uCloudMap: render/clouds.js): two lookups,
 * no noise worked out in the shader.
 */
export const CLOUD_GLSL = /* glsl */ `
uniform sampler2D uCloudMap;
uniform vec2 uCloudDrift;
uniform float uCloudScale, uCloudCover, uCloudEdge, uCloudSoft, uCloudBase, uCloudDark, uCloudLift;
uniform vec3 uCloudSun;
// the field over a point, less the level the cover sets: over 0 inside a cloud
float cloudField(vec2 xz) {
  vec2 p = (xz + uCloudDrift) / (uCloudScale * ${MAP_CELLS}.0);
  vec4 m = texture2D(uCloudMap, p);
  float n = mix(m.r, m.g, uCloudSoft) + (texture2D(uCloudMap, p * 0.171 + 0.37).g - 0.5) * 0.3;
  return n - 1.0 + uCloudCover * (1.0 + 0.2 * uCloudCover);
}
float cloudDensity(vec2 xz) {
  return clamp((cloudField(xz) + uCloudEdge) / (2.0 * uCloudEdge), 0.0, 1.0);
}
// the share of the sun reaching a point of the world through the clouds (uCloudLift: 1 while the
// light is lightning's, from under them)
float cloudSunAt(vec3 wp) {
  if (uCloudCover <= 0.0) return 1.0;
  if (uCloudSun.y <= 0.02) return mix(uCloudCover >= 1.0 ? 0.25 : 1.0, 1.0, uCloudLift);
  float k = (uCloudBase - wp.y) / uCloudSun.y;
  float d = cloudDensity(wp.xz + uCloudSun.xz * k);
  return mix(1.0 - d * (0.75 + 0.2 * uCloudDark), 1.0, uCloudLift);
}
`;
