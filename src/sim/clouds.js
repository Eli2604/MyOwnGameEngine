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
  cumulus: { scale: 340, edge: 0.09, soft: 0, dark: 0.12, aloft: 1.8, thick: 520, heap: 1, dens: 0.03 },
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

/**
 * The clouds' life (PLAN3 DE): the sky is not a fixed layer but grows and dies with the weather.
 * Two numbers and the cover, each following what the weather makes of them (cloudTarget) at its
 * own pace (stepCloudLife, in the sky's time: the clock's speed when it runs):
 *
 *   growth  0 fair-weather cumulus (humilis: small flat heaps) .. ~0.35 congestus (towering heaps)
 *           .. 1 cumulonimbus (a storm's towers, kilometres deep). Warm, moist air lifted by the
 *           sun's heat grows them (humidity × warmth × sun); showers grow them more; lightning, hail
 *           or a downpour is a cumulonimbus (and a storm called by its kind). As they grow the heaps
 *           merge: the field is the small cells' and, more and more, a field of cells mergeScale
 *           times as big, so neighbouring heaps run together into one mass; they deepen (thick),
 *           their base sinks, they darken (dark: the light dies in their depth) and grow denser.
 *   sheet   0 heaps .. 1 a sheet (stratus; nimbostratus with steady rain; the low deck over fog).
 *   cover   the share of the sky under cloud: cloudCover's, and more as the air nears saturation
 *           (cloud forms in it); approached in its time: new heaps form where the field's tops break
 *           the rising level, and dissolve as it falls.
 *
 * Growth takes CLOUD_LIFE.grow s (time constant) to come, decay to go: a storm builds over ~10 min
 * of the sky's time and rains itself out more slowly.
 */
export const CLOUD_LIFE = { grow: 240, decay: 480, sheet: 300, cover: 150, mergeScale: 4 };
const smooth01 = (a, b, x) => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** What the weather makes of the clouds' life: { growth, sheet, cover } (each 0..1). */
export function cloudTarget(weather = {}) {
  const rain = Math.max(0, weather.rain ?? 0), hail = Math.max(0, weather.hail ?? 0);
  const rh = clamp01(weather.humidity ?? 0.5), T = weather.ambient ?? 15, sun = clamp01(weather.sunshine ?? 1);
  let cover = cloudCover(weather);
  // (moist air: cloud forms in it, unless the cover is set)
  if (!(Number.isFinite(weather.clouds) && weather.clouds >= 0)) cover = Math.max(cover, 0.75 * smooth01(0.55, 0.97, rh));
  const k = CLOUD_KINDS[weather.cloudKind] ? weather.cloudKind : null;
  if (k) return { growth: k === 'storm' ? 1 : 0, sheet: k === 'stratus' ? 1 : 0, cover };
  const stormy = weather.lightning > 0 || rain > 8 || hail > 0;
  // convection: moist, warm air, lifted by the sun's heating of the ground
  const conv = clamp01((rh - 0.35) / 0.55) * clamp01(T / 22) * (0.6 + 0.4 * sun);
  // (without rain the heaps tower no further than congestus; a shower from them grows them on)
  const growth = stormy ? 1 : Math.min(0.58, 0.55 * conv + (rain > 0 ? 0.35 * Math.min(1, rain / 8) * conv : 0));
  // steady rain or fog from a sheet, unless the air is unstable enough to heap it into showers
  const sheet = !stormy && (rain > 0.5 || (weather.fog ?? 0) > 0.5) ? 1 - smooth01(0.5, 0.9, conv) : 0;
  return { growth, sheet, cover };
}

/** A new life, as the weather has it now (a scene starts with its sky grown). */
export function newCloudLife(weather = {}) {
  const T = cloudTarget(weather);
  return { growth: T.growth, sheet: T.sheet, cover: T.cover, t: 0 };
}

/**
 * The life dt s on (simulated; × the sky clock's speed when it runs: the clouds keep pace with the
 * day's light). Returns the life (made if there was none).
 */
export function stepCloudLife(life, weather = {}, dt = 0) {
  if (!life) return newCloudLife(weather);
  const T = cloudTarget(weather);
  const ds = Math.max(0, dt) * (weather.clock === 'running' ? Math.max(1, weather.timeSpeed ?? 60) : 1);
  const toward = (v, target, up, down) => v + (target - v) * (1 - Math.exp(-ds / (target > v ? up : down)));
  life.growth = toward(life.growth, T.growth, CLOUD_LIFE.grow, CLOUD_LIFE.decay);
  life.sheet = toward(life.sheet, T.sheet, CLOUD_LIFE.sheet, CLOUD_LIFE.sheet);
  life.cover = toward(life.cover, T.cover, CLOUD_LIFE.cover, CLOUD_LIFE.cover * 1.6);
  life.t = (life.t ?? 0) + ds;
  return life;
}

/** The stage the life is at (in words: the editor, the tests). */
export function cloudStage(life) {
  if (!life || life.cover < 0.03) return 'clear';
  if (life.sheet >= 0.5) return 'stratus';
  return life.growth >= 0.75 ? 'cumulonimbus' : life.growth >= 0.3 ? 'congestus' : 'cumulus';
}

const lerp = (a, b, f) => a + (b - a) * f;
/**
 * The layer as it is now: cover, base, kind, its shape, its drift (m) with the wind aloft. `life`
 * (stepCloudLife): the clouds' growth and cover as far as they have come; without it, as the
 * weather makes them (the steady state).
 */
export function cloudLayer(weather = {}, t = 0, life = null) {
  const set = CLOUD_KINDS[weather.cloudKind] ? weather.cloudKind : null;
  const S = life ?? cloudTarget(weather);
  const g = clamp01(S.growth), sh = clamp01(S.sheet), cover = clamp01(S.cover);
  const Cu = CLOUD_KINDS.cumulus, Cb = CLOUD_KINDS.storm, St = CLOUD_KINDS.stratus;
  // the heaps by their growth (deepening the more as they tower), the sheet over them
  const P = (k, f = g) => lerp(lerp(Cu[k], Cb[k], f), St[k], sh);
  const kind = life ? (sh >= 0.5 ? 'stratus' : g >= 0.6 ? 'storm' : 'cumulus') : set ?? cloudKind(weather);
  const rad = ((weather.windDir ?? 0) * Math.PI) / 180;
  const U = (weather.windSpeed ?? 0) * P('aloft') + 2; // (a breeze aloft even on a still day)
  // (the rain's nimbus: the heavier it falls the darker the cloud it falls from)
  const dark = Math.min(0.85, P('dark') + Math.min(0.4, (weather.rain ?? 0) / 40));
  const stBase = (weather.fog ?? 0) > 0.5 ? 320 : 500;
  const base = weather.cloudBase > 0 ? weather.cloudBase : lerp(lerp(1200, 700, g), stBase, sh);
  // the heaps merging: the big cells' field mixed in as they grow
  const merge = smooth01(0.25, 0.85, g) * (1 - sh);
  // the rain under it (mm/h; hail counted twice): in shafts under the cores, a veil under a sheet;
  // virga (shafts ending in the air) when it is light and the air under the base dry
  const rain = Math.max(0, weather.rain ?? 0) + 2 * Math.max(0, weather.hail ?? 0);
  const rh = clamp01(weather.humidity ?? 0.5);
  const virga = rain > 0 ? clamp01((0.65 - rh) * 2.5) * clamp01(1 - rain / 4) : 0;
  // (the drops fall at ~7 m/s: the shafts lean downwind under the base)
  const wU = weather.windSpeed ?? 0;
  return {
    kind, cover, base, scale: P('scale', 0), scale2: Cu.scale * CLOUD_LIFE.mergeScale, merge,
    edge: P('edge'), soft: P('soft'), dark, thick: P('thick', g * g), heap: P('heap'), dens: P('dens', g * g),
    growth: g, sheet: sh, rain, virga, lean: [(Math.cos(rad) * wU) / 7, (Math.sin(rad) * wU) / 7],
    drift: [Math.cos(rad) * U * t, Math.sin(rad) * U * t],
  };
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

/** The field over the ground point (x, z) of the layer L, less the level its cover sets: over 0 inside a cloud. */
export function cloudField(L, x, z) {
  const u = (x + L.drift[0]) / (L.scale * MAP_CELLS), v = (z + L.drift[1]) / (L.scale * MAP_CELLS);
  const r = mapAt(u, v, 0), g = mapAt(u, v, 1);
  let n = r + (g - r) * L.soft;
  // (the heaps merging as they grow, PLAN3 DE: the big cells' field mixed in, at an offset of its
  // own so the two never line up)
  if (L.merge > 0.001) {
    const S2 = (L.scale2 ?? L.scale) * MAP_CELLS;
    n += (mapAt((x + L.drift[0]) / S2 + 0.53, (z + L.drift[1]) / S2 + 0.29, 0) - n) * L.merge;
    // (two fields mixed bunch toward the middle: spread again, so the cover is still the share covered)
    n = 0.5 + (n - 0.5) / Math.sqrt((1 - L.merge) ** 2 + L.merge ** 2);
  }
  // (and over it a slow change from place to place: here more cloud, there a clearing; it also
  // keeps the map's repeat from showing)
  n += (mapAt(u * 0.171 + 0.37, v * 0.171 + 0.37, 1) - 0.5) * 0.3;
  // (cover: the share of the sky the field's top takes; an overcast sky closed all over)
  return n - 1 + L.cover * (1 + 0.2 * L.cover);
}
/** The cloud's density (0..1) over the ground point (x, z) of the layer L (its own coordinates). */
export function cloudDensity(L, x, z) {
  return Math.max(0, Math.min(1, (cloudField(L, x, z) + L.edge) / (2 * L.edge)));
}

/**
 * The rain shafts (PLAN3 DE): how thick the falling rain is (0..1) at (x, y, z) under the layer L:
 * under the cores of the heaps (where the field is well into the cloud), from the base down to the
 * ground (or, virga, to a height where it has dried away), leaning downwind; a thinner, even veil
 * under a sheet. None without rain. The sky's shaders have the same (render/clouds.js rainShaft).
 */
// share: of the sky, how much rains (the field's tops: the cores), by the rain (mm/h) as a + rain / b,
// at most max; under a sheet nearly all of it. soft: the shaft's edge (in the field's values). opacity:
// per m through a shaft at full strength (2 km of a downpour's hides nine tenths of what is behind).
export const RAIN_SHAFT = { share: [0.1, 50, 0.45], soft: 0.1, perMm: 1 / 6, sheet: 0.55, opacity: 1.2e-3 };
/**
 * The field's level (its raw values, 0..1 spread evenly) over which it rains: the rain's share of the
 * sky (RAIN_SHAFT), and always within the cloud (the cores of the heaps).
 */
export function rainLevel(L) {
  const [a, b, max] = RAIN_SHAFT.share;
  const share = lerp(Math.min(max, a + L.rain / b), 0.92, L.sheet);
  return Math.max(1 - L.cover * (1 + 0.2 * L.cover) + 0.05, 1 - share);
}
/**
 * What the shaders' rainShaft takes (render/clouds.js RAIN_GLSL): [its strength (0: no rain), the
 * level it rains over less the cover's, how far below the base it reaches (m; virga: short of the
 * ground), the fade's length (m; 0: none)].
 */
export function rainShaftParams(L) {
  if (!(L.rain > 0) || !(L.cover > 0)) return [0, 0, 0, 0];
  const k = Math.min(1, L.rain * RAIN_SHAFT.perMm) * (1 - L.sheet * (1 - RAIN_SHAFT.sheet));
  const reach = L.base * (1 - 0.85 * L.virga);
  return [k, rainLevel(L) - (1 - L.cover * (1 + 0.2 * L.cover)), reach, L.virga > 0 ? 0.25 * L.base : 0];
}
export function rainShaftAt(L, x, y, z) {
  const [k, lvl, reach, fade] = rainShaftParams(L);
  const below = L.base - Math.max(y, 0);
  // (virga: the shaft gone before it reaches the ground, its foot higher the drier the air)
  if (!(k > 0) || below <= 0 || below > reach) return 0;
  // (the field over the level its cover sets, less how far into the cloud the cores are)
  const f = cloudField(L, x - L.lean[0] * below, z - L.lean[1] * below) - lvl;
  const c = Math.max(0, Math.min(1, f / RAIN_SHAFT.soft));
  // (thinning toward its foot where it dries)
  return k * c * c * (3 - 2 * c) * (fade > 0 ? Math.min(1, (reach - below) / fade) : 1);
}

/**
 * Where lightning flashes inside the clouds (PLAN3 DE): of `tries` points round (x, z) within
 * r0..r1 m, the one deepest in the cloud (a cumulonimbus's core): [x, z, its field]. rand: 0..1.
 */
export function stormCoreNear(L, x, z, r0, r1, rand = Math.random, tries = 12) { // (the renderer's: its lightning, Math.random)
  let best = null;
  for (let k = 0; k < tries; k++) {
    const a = rand() * Math.PI * 2, r = r0 + Math.sqrt(rand()) * (r1 - r0);
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    const f = cloudField(L, px, pz);
    if (!best || f > best[2]) best = [px, pz, f];
  }
  return best;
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
uniform float uCloudScale, uCloudCover, uCloudEdge, uCloudSoft, uCloudBase, uCloudDark, uCloudLift, uCloudScale2, uCloudMerge;
uniform vec3 uCloudSun;
// the field over a point, less the level the cover sets: over 0 inside a cloud (the heaps merging
// as they grow: the big cells' field mixed in, PLAN3 DE; a third lookup only then)
float cloudField(vec2 xz) {
  vec2 p = (xz + uCloudDrift) / (uCloudScale * ${MAP_CELLS}.0);
  vec4 m = texture2D(uCloudMap, p);
  float n = mix(m.r, m.g, uCloudSoft);
  if (uCloudMerge > 0.001) {
    n = mix(n, texture2D(uCloudMap, (xz + uCloudDrift) / (uCloudScale2 * ${MAP_CELLS}.0) + vec2(0.53, 0.29)).r, uCloudMerge);
    n = 0.5 + (n - 0.5) * inversesqrt((1.0 - uCloudMerge) * (1.0 - uCloudMerge) + uCloudMerge * uCloudMerge);
  }
  n += (texture2D(uCloudMap, p * 0.171 + 0.37).g - 0.5) * 0.3;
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
