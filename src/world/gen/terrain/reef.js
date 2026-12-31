/**
 * A reef painted with the terrain editor (PLAN3 HG, FEAT-207): the Terrain mode's Reef brush
 * (world/gen/terrain/terrainLayer.js applyReef) and a terrain area's `reef` character (world/gen/terrain/terrainCharacter.js)
 * shape the bed the same way, and only where there is water over it (the terrain's sea, a lake's or
 * a painted water): on land they do nothing (the brush says so).
 *
 *  - the bed lowered (or built up) to `depth` metres under the water's level: a sandy reef flat,
 *    rocky outcrops standing out of it in patches;
 *  - a crest along its seaward edge (where the ground it was painted over was deeper than the
 *    flat: the reef builds up from the deep water there), `crest` metres high, its top kept under
 *    the surface;
 *  - beyond the crest the bed falls back to the deep water it was (the brush's falloff, the area's
 *    edge slope): the slope;
 *  - its zones' surfaces (world/gen/terrain/terrain.js SURFACES): coral on the crest and the outcrops, sea
 *    grass meadows and reef sand (coral sand, rubble and shells: render/underseaDressing.js) on the
 *    flat, kelp on rock down the slope to the deep water.
 *
 * Its life comes with it (reefLife): a sea-life population of kind `reef` (library/models/seaLife.json,
 * sim/seaLife.js) over its box, scaled by its area under water, laid out only when the eye comes
 * near (its `near`, metres: sim/seaLife.js), saved with the terrain (the brush's in its layer, the
 * area's in its fields).
 */

/** Water this deep over the ground (m) at least: a reef is painted there. */
export const REEF_MIN_WATER = 0.3;
/** The surfaces of a reef's zones (world/gen/terrain/terrain.js SURFACES). */
export const REEF_ZONES = { crest: 'coral', flat: 'reefSand', meadow: 'seagrass', slope: 'kelp' };
export const REEF_SURFACES = [...new Set(Object.values(REEF_ZONES))];
/** A reef's settings: the flat's depth under the water (m), its crest's height (m), how much life (× its kind's). */
export const REEF_DEFAULTS = { depth: 2.5, crest: 1.2, life: 1 };
/** Within this of the eye (m, past the reef's box) its life is laid out; past ~1.5× it is taken away. */
export const REEF_NEAR = 70;

const hash2 = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x, z, s) {
  const i = Math.floor(x), k = Math.floor(z);
  let fx = x - i, fz = z - k;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash2(i, k, s) + (hash2(i + 1, k, s) - hash2(i, k, s)) * fx;
  const b = hash2(i, k + 1, s) + (hash2(i + 1, k + 1, s) - hash2(i, k + 1, s)) * fx;
  return a + (b - a) * fz;
}

/**
 * One spot of a reef: x, z (the terrain's frame), g the ground there now (m), lv the water's level
 * over it (m; -Infinity: none), w how much of the reef it gets (0..1: the brush's weight, the area's
 * edge slope), depth, crest (m), seed. → { y: the new ground, zone: 'crest' | 'flat' | 'meadow' |
 * 'slope', surface, paint (its zone's surface painted there) } or null (land: no water over it, or too little).
 */
export function reefCell({ x, z, g, lv, w, depth = REEF_DEFAULTS.depth, crest = REEF_DEFAULTS.crest, seed = 1 }) {
  if (!(lv > g + REEF_MIN_WATER) || !(w > 0)) return null;
  // outcrops: rounded mounds of rock up to a metre out of the flat, a few metres across (broad noise only: a fine one
  // stood them as voxel pillars; their sides under ~40°, or the ground's smoothing folds them into dark overhangs)
  const n = vnoise(x / 7, z / 7, seed) * 0.85 + vnoise(x / 4, z / 4, seed + 3) * 0.15;
  const e = Math.min(1, Math.max(0, n - 0.52) / 0.4);
  const outcrop = 1.1 * e * e * (3 - 2 * e);
  const flat = lv - Math.max(0.6, depth);
  const target = flat + outcrop;
  // (seaward: the ground was deeper than the flat; the crest rises there, at the reef's edge band)
  const deep = Math.max(0, Math.min(1, (flat - g) / 0.8));
  const ridge = Math.min(1, Math.exp(-(((w - 0.55) / 0.25) ** 2)) * deep * (1.1 + 0.8 * vnoise(x / 5, z / 5, seed + 5)));
  // (the bed blended to the flat by w; the crest a ridge over it standing to the flat + crest, its
  // seaward face falling to the deep ground beyond: a reef wall)
  const blend = g + (target - g) * w;
  const y = Math.min(Math.max(blend, blend + (flat + crest - blend) * Math.min(1, ridge)), Math.max(blend, lv - 0.35));
  const under = lv - y;
  let zone;
  if ((ridge > 0.3 || outcrop > 0.25) && under > 0.4) zone = 'crest';
  else if (under > Math.max(3.5, depth + 1) && deep > 0.3) zone = 'slope';
  // (the zones' borders ragged by a fine dither, so the ground's surface blends them over a metre: no straight edges)
  const jit = hash2(Math.floor(x * 2), Math.floor(z * 2), seed + 11) - 0.5;
  if (!zone) zone = vnoise(x / 7, z / 7, seed + 9) + jit * 0.14 > 0.5 ? 'meadow' : 'flat';
  // (its zone painted where enough of the reef is: the slope's kelp out to the reef's very edge)
  return { y, zone, surface: REEF_ZONES[zone], paint: zone === 'slope' ? w > 0.02 : w >= 0.15 + jit * 0.2 };
}

/**
 * A reef's sea life (library/models/seaLife.json's spec, as its build gives it): box [x0, z0, x1, z1] (the
 * caller's frame), area (m² under water), life (× its kind's), seed. Scaled by the area: per
 * 1000 m² about 2 groupers or wrasses, 1½ octopuses, jellies, crabs, a ray; a shark from 1200 m².
 * Its small fish are not here: they are the GPU's swarm (reefSwarm, render/swarms.js), which
 * scatters from the same threats. Only a reef with a shark keeps one boid school (sim/fishSchool.js)
 * for it to hunt: a bait ball it rushes (FEAT-207, WP-J: the CPU's per-fish schools were 4 per
 * 1000 m², 60 fish each). The bed's plants are the terrain's (its zones), not the sea life's.
 */
export function reefLife({ box, area, life = 1, seed = 1, near = REEF_NEAR }) {
  const k = Math.max(0, life) * Math.max(0, area) / 1000;
  const n = (per, max, min = 0) => Math.max(min, Math.min(max, Math.round(per * k)));
  return {
    box: box.map((v) => Math.round(v * 100) / 100),
    kind: 'reef',
    seed,
    hunts: true,
    hunger: 0.5,
    sharks: area >= 1200 && life > 0 ? 1 : 0,
    // (one school a shark can hunt, where there is one; the rest of the small fish the GPU's)
    schools: area >= 1200 && life > 0 ? 1 : 0,
    fishPerSchool: 40,
    bigFish: n(2, 8),
    octopi: n(1.5, 6),
    jellies: n(3, 12),
    crabs: n(4, 16),
    rays: n(1, 4),
    dolphins: 0,
    podSize: 0,
    whales: 0,
    roam: 0,
    kelp: 0,
    wrack: 0,
    seagrass: 0,
    coral: 0,
    // (laid out only near the eye: sim/seaLife.js; its bed dressed with shells and rubble: render/underseaDressing.js)
    near,
    bed: true,
  };
}

/** A reef's small fish (world/gen/terrain/swarmPaint.js species: their shares), the swarm it brings. */
export const REEF_FISH = { damselfish: 1, chromis: 0.9, anthias: 0.6, sardine: 0.2 };
/** Its groups per 100 m² of the reef (× its life). */
export const REEF_FISH_DENSITY = 0.9;
/** Within this of the eye (m) its small fish are spawned (render/swarms.js; gone past 1.3 ×). */
export const REEF_FISH_NEAR = 45;

/**
 * A reef's small fish as a painted swarm region (world/gen/terrain/swarmPaint.js, kind `fish`: posed in the GPU
 * by render/swarms.js, one instanced draw a species, spawned in 16 m chunks near the eye), on top of
 * its sea life (reefLife: the schools that scatter from a swimmer, the grouper, the octopus): the
 * damselfish, chromis and anthias hovering over its coral. Made from the reef when the terrain builds,
 * not kept in the layer: the reef erased, they go with it. r: { id, name, box, area, life, seed,
 * points, radius } (a brush reef's points and radius: its discs; else its box tiled). → the region
 * or null (no life).
 */
export function reefSwarm(r) {
  const life = Math.max(0, Number.isFinite(+r?.life) ? +r.life : 1);
  if (!r?.box || !(life > 0) || !(r.area > 0)) return null;
  const r2 = (v) => Math.round(v * 100) / 100;
  const discs = [];
  if (r.points?.length && r.radius > 0) {
    // (the stroke's dabs, every half radius, as the Swarm brush lays them)
    const R = r.radius;
    for (const [x, z] of r.points) {
      const last = discs[discs.length - 1];
      if (last && Math.hypot(last[0] - x, last[1] - z) < R / 2) continue;
      discs.push([r2(x), r2(z), r2(R)]);
    }
  } else {
    // (an area's box: tiled in discs that cover it)
    const [x0, z0, x1, z1] = r.box;
    const step = Math.max(4, Math.min(12, Math.sqrt(Math.max(1, (x1 - x0) * (z1 - z0)) / 24)));
    for (let z = z0 + step / 2; z < z1 + step / 2; z += step) for (let x = x0 + step / 2; x < x1 + step / 2; x += step) discs.push([r2(Math.min(x, x1)), r2(Math.min(z, z1)), r2(step * 0.72)]);
  }
  if (!discs.length) return null;
  return {
    id: `${r.id ?? 'reef-' + String(r.name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}-fish`,
    name: `${r.name ?? 'Reef'}: its small fish`.slice(0, 60),
    kind: 'fish',
    discs: discs.slice(-400),
    density: r2(REEF_FISH_DENSITY * Math.min(3, life)),
    mix: { ...REEF_FISH },
    seed: (((r.seed ?? 1) | 0) * 31 + 7) % 9973 || 1,
    area: Math.round(r.area),
    near: REEF_FISH_NEAR,
  };
}

/**
 * A stretch of coast with a reef, as a terrain's params (world/gen/terrain/terrain.js; what the code-built
 * `reefCoast` was, PLAN3 HG): its frame x along the shore, z from the land (−) out to the sea (+).
 * The land along its north edge (a beach, grass behind it), the shallows (`shallows` metres out from
 * the waterline, a metre or so of water) with a Reef area over them (the reef character: its flat,
 * outcrops, its crest along the drop-off, coral, sea grass, reef sand, kelp), then the bed falling
 * away over `slope` metres to `deep` metres of water; the open sea at `seaLevel` over the world's
 * ground. o: { width, depth, seaLevel, land, shallows, deep, slope, seed, reefDepth, crest, life,
 * reef (false: the plain shallows, no reef: the sea life's tests' water) }.
 */
export function reefTerrain(o = {}) {
  const W = o.width ?? 90, Dp = o.depth ?? 80, L = o.seaLevel ?? 9;
  const land = o.land ?? 16, shallows = o.shallows ?? 26, deep = o.deep ?? 8, slope = o.slope ?? 14;
  const r1 = (v) => Math.round(v * 100) / 100;
  const shore = -Dp / 2 + land; // (the waterline's z)
  // (the plain shallows (no reef): under a knee of water, as a sandy coast's; a reef's lowers its own)
  const reef = o.reef !== false;
  const base = r1(Math.min(10, L - (reef ? 1.2 : 0.7)));
  const level = r1(L - base);
  // (the drop-off begins under the reef's seaward edge: its crest rises from the deep water there)
  // (no reef (reef: false): the plain shallows, the bed falling from their end)
  const drop = reef ? Math.max(shore + 4, shore + shallows - 8) : shore + shallows;
  const out = Dp / 2 - drop; // (from where the bed starts to fall to the south edge)
  return {
    width: W,
    depth: Dp,
    base,
    surface: 'sand',
    level,
    sea: true,
    seed: o.seed ?? 3,
    areas: [
      { name: 'Land', shape: 'rectangle', x: 0, z: r1(-Dp / 2 + land / 2 - 3), width: W + 14, depth: land + 6, height: 2, slope: 5, profile: 'smooth', noise: 0.25, surface: 'sand' },
      { name: 'Grass behind the beach', shape: 'rectangle', x: 0, z: r1(-Dp / 2 + land * 0.3 - 2), width: W + 10, depth: r1(land * 0.6 + 4), height: 0.6, slope: 3, noise: 0.3, surface: 'grass', moisture: 0.35 },
      { name: 'Deep water', shape: 'rectangle', x: 0, z: r1(drop + (out + slope + 4) / 2), width: r1(W + 2 * slope + 4), depth: r1(out + slope + 4), height: r1(-(deep - level)), slope, profile: 'smooth', noise: 0.3, surface: 'keep' },
      ...(reef ? [{ name: 'Reef', shape: 'rectangle', x: 0, z: r1(shore + 2 + (shallows + slope * 0.35) / 2), width: W - 6, depth: r1(shallows + slope * 0.35 - 2), height: 0, slope: 5, surface: 'keep', character: 'reef', reefDepth: o.reefDepth ?? 2.2, reefCrest: o.crest ?? 1.3, reefLife: o.life ?? 1 }] : []),
    ],
  };
}

/**
 * Where a reef goes "off the beach" (the assistant's placeReef): over a terrain's field F (its
 * cells: nx, nz, hx, hz, h), ground(x, z) and water(x, z) (its frame): the water a little out from
 * the shore (about the reef's radius and a few metres from the nearest dry ground, at least a metre
 * deep), the one nearest the terrain's middle. → { x, z, along: [ax, az] (the shore's direction
 * there), out: [ox, oz] (towards the sea), depth } or null (no water).
 */
export function reefSpot(F, ground, water, { radius = 10, depth = REEF_DEFAULTS.depth } = {}) {
  const { nx, nz, hx, hz, h } = F;
  const N = nx * nz;
  const at = (c) => [((c % nx) - hx) * h, (Math.floor(c / nx) - hz) * h];
  // (each cell's distance from dry ground, in cells: a breadth-first spread from the dry ones)
  const dist = new Float32Array(N).fill(Infinity);
  const wet = new Uint8Array(N);
  const queue = [];
  for (let c = 0; c < N; c++) {
    const [x, z] = at(c);
    if (water(x, z) > ground(x, z) + REEF_MIN_WATER) wet[c] = 1;
    else (dist[c] = 0), queue.push(c);
  }
  if (!queue.length) return null;
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    const i = c % nx, k = Math.floor(c / nx);
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = k + dk;
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const n = a + nx * b;
      if (dist[n] > dist[c] + 1) (dist[n] = dist[c] + 1), queue.push(n);
    }
  }
  const want = (radius * 0.8 + 3) / h;
  let best = null;
  for (let c = 0; c < N; c++) {
    if (!wet[c] || !Number.isFinite(dist[c])) continue;
    const [x, z] = at(c);
    const d = water(x, z) - ground(x, z);
    if (d < 1) continue;
    const score = Math.abs(dist[c] - want) * h + Math.hypot(x, z) * 0.05 + Math.max(0, d - depth - 3);
    if (!best || score < best.score) best = { c, x, z, score, depth: d };
  }
  if (!best) return null;
  // (the shore's direction: across the distance's slope there)
  const i = best.c % nx, k = Math.floor(best.c / nx);
  const D = (a, b) => (a < 0 || b < 0 || a >= nx || b >= nz || !Number.isFinite(dist[a + nx * b]) ? dist[best.c] : dist[a + nx * b]);
  let ox = D(i + 2, k) - D(i - 2, k), oz = D(i, k + 2) - D(i, k - 2);
  const L = Math.hypot(ox, oz) || 1;
  (ox /= L), (oz /= L);
  if (!(Math.hypot(ox, oz) > 0.5)) (ox = 0), (oz = 1);
  return { x: best.x, z: best.z, along: [-oz, ox], out: [ox, oz], depth: best.depth };
}
