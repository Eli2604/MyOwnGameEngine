/**
 * The clouds (PLAN2 E): a layer at its base height (weather.cloudBase, m), its cover (0 a clear sky
 * .. 1 overcast; weather.clouds, or -1: from the sunshine), its kind: cumulus (heaps, sharp edges,
 * gaps of blue), stratus (a grey sheet, soft), storm (towering, dark, dense). The layer drifts with
 * the wind aloft (faster than at the ground). Their shadows on the ground: where the line to the sun
 * passes through a cloud (the layer seen along the sun's direction from each point), the sun is cut
 * (direct light: render/clouds.js; the sunshine the simulation sees at a point: sunAt).
 *
 * The density field is value noise in a few octaves, the same here as in the shaders (CLOUD_GLSL),
 * so the shadows the simulation counts are those drawn.
 */
export const CLOUD_KINDS = {
  cumulus: { scale: 140, octaves: 4, edge: 0.08, dark: 0.15, aloft: 1.8 },
  stratus: { scale: 2600, octaves: 3, edge: 0.3, dark: 0.3, aloft: 1.4 },
  storm: { scale: 1500, octaves: 5, edge: 0.12, dark: 0.7, aloft: 2.4 },
};

/** The layer as it is now: cover, base, kind, its drift (m) and the wind aloft. */
export function cloudLayer(weather = {}, t = 0) {
  // (its kind as set, or 'auto': by the rain, the hail and the lightning: hail falls from a thunderstorm's cells)
  const kind = CLOUD_KINDS[weather.cloudKind] ? weather.cloudKind : weather.lightning > 0 || (weather.rain ?? 0) > 8 || (weather.hail ?? 0) > 0 ? 'storm' : (weather.rain ?? 0) > 0.5 ? 'stratus' : 'cumulus';
  const K = CLOUD_KINDS[kind];
  const sun = Math.max(0, Math.min(1, weather.sunshine ?? 1));
  let cover = Number.isFinite(weather.clouds) && weather.clouds >= 0 ? weather.clouds : 0.12 + 0.85 * (1 - sun);
  if ((weather.rain ?? 0) > 0 || (weather.hail ?? 0) > 0) cover = Math.max(cover, (weather.hail ?? 0) > 0 ? 0.9 : 0.75);
  cover = Math.max(0, Math.min(1, cover));
  const rad = ((weather.windDir ?? 0) * Math.PI) / 180;
  const U = (weather.windSpeed ?? 0) * K.aloft + 2; // (a breeze aloft even on a still day)
  return { kind, cover, base: weather.cloudBase > 0 ? weather.cloudBase : (kind === 'storm' ? 700 : kind === 'stratus' ? 500 : 1200), scale: K.scale, octaves: K.octaves, edge: K.edge, dark: K.dark, drift: [Math.cos(rad) * U * t, Math.sin(rad) * U * t] };
}

const fract = (x) => x - Math.floor(x);
// (the same hash as the GLSL: fract(sin(dot(p, (127.1, 311.7))) * 43758.5453), in float32 steps)
const hash = (x, y) => fract(Math.fround(Math.sin(Math.fround(x * 127.1 + y * 311.7)) * 43758.5453));
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** The cloud's density (0..1) over the ground point (x, z) of the layer L (its own coordinates). */
export function cloudDensity(L, x, z) {
  let px = (x + L.drift[0]) / L.scale, py = (z + L.drift[1]) / L.scale;
  let s = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < L.octaves; o++) {
    s += noise(px, py) * amp;
    tot += amp;
    px = px * 2.03 + 17.1;
    py = py * 2.03 + 9.2;
    amp *= 0.5;
  }
  const n = s / tot;
  // (cover: the share of the sky the noise's top takes; its edge soft by the kind)
  const th = 1 - L.cover;
  const lo = 0.5 + (th - 0.5) * 0.9;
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

/** The GLSL of the same field: uniforms uCloudDrift, uCloudScale, uCloudCover, uCloudEdge, uCloudOct. */
export const CLOUD_GLSL = /* glsl */ `
uniform vec2 uCloudDrift;
uniform float uCloudScale, uCloudCover, uCloudEdge, uCloudOct, uCloudBase, uCloudDark;
uniform vec3 uCloudSun;
float cHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = cHash(i), b = cHash(i + vec2(1.0, 0.0)), c = cHash(i + vec2(0.0, 1.0)), d = cHash(i + vec2(1.0, 1.0));
  return a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y;
}
float cloudDensity(vec2 xz) {
  vec2 p = (xz + uCloudDrift) / uCloudScale;
  float s = 0.0, amp = 0.5, tot = 0.0;
  for (int o = 0; o < 5; o++) {
    if (float(o) >= uCloudOct) break;
    s += cNoise(p) * amp;
    tot += amp;
    p = p * 2.03 + vec2(17.1, 9.2);
    amp *= 0.5;
  }
  float n = s / tot;
  float lo = 0.5 + (1.0 - uCloudCover - 0.5) * 0.9;
  return clamp((n - lo + uCloudEdge) / (2.0 * uCloudEdge), 0.0, 1.0);
}
// the share of the sun reaching a point of the world through the clouds
float cloudSunAt(vec3 wp) {
  if (uCloudCover <= 0.0) return 1.0;
  if (uCloudSun.y <= 0.02) return uCloudCover >= 1.0 ? 0.25 : 1.0;
  float k = (uCloudBase - wp.y) / uCloudSun.y;
  float d = cloudDensity(wp.xz + uCloudSun.xz * k);
  return 1.0 - d * (0.75 + 0.2 * uCloudDark);
}
`;
