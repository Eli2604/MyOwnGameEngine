import { VEG_PARAMS } from '../../../models/vegetation.js';
import { MATERIALS, MAT } from '../../../sim/materials.js';
import { applyLayer, decodeLayer, cellCentre, strokeCells } from './terrainLayer.js';
import { reefLife, reefSwarm } from './reef.js';
import { terrainSwarmLayouts, SWARM_SPECIES, SWARM_DEFAULTS } from './swarmPaint.js';
import { duneField, marramCover } from './dunes.js';
import { duneFieldOptions } from './dunePaint.js';
import { terrainIvy } from './ivyPaint.js';
import { pathRivers } from './waterPaths.js';
import { decodeHeightmap, applyHeightmap } from './terrainHeightmap.js';
import HORIZON from '../../../files/rules/horizon.json' with { type: 'json' };
// (the terrain's tables and numbers: src/files/rules/terrain.json, read once here; FEAT-490 WP-AUDITPORT4)
import TERRAIN from '../../../files/rules/terrain.json' with { type: 'json' };
import { CHARACTER_PARAMS, applyCharacters, geothermalSources, duneProfile, heatBand, cellHash } from './terrainCharacter.js';

/**
 * Terrain: the ground of a place, shaped by areas. A flat bed of ground (`base` metres thick, of
 * one surface: grass, rock, sand…) over the world's ground layer, and on it a list of areas, each
 * a footprint (a rectangle, an ellipse or a polygon: where it is, its size, its turn) with
 *
 *  - a height: raise a hill or a plateau (+), dig a pit, a basin or a lake bed (−), or level the
 *    ground at a height (flatten: a terrace, a pad), with an edge slope (how wide the flank is,
 *    0: a cliff) of a profile (smooth, linear, dome) and a roughness (noise: natural ground);
 *  - a surface: grass (real grass fuel: a turf voxel of grass on soil, optionally tall grass above
 *    it; it burns, and render/trees.js draws its blades), soil, mud, sand, gravel, rock, volcanic
 *    rock (basalt), volcanic ash and cinders (tephra), snow (the snow field, sim/snow.js, on frozen
 *    soil: it melts by the weather and by fire), water (a bed of mud, filled with water to its
 *    level) or lava (a basalt bed, filled to its level with molten basalt: it glows, flows, sets
 *    what it touches alight and crusts over as it cools); or 'keep' (the height only).
 *
 * Areas stack in their order: each one's height applies to the ground as the ones before left it
 * (a hill, then a pond dug into its side), and the surface of the last one covering a spot is the
 * one there. They are the object's `params.areas`, saved with the scene like any parameter; the
 * editor edits them in the terrain's properties and with the gizmo in the view
 * (editor/terrainPanel.js), and in the Terrain mode (editor/terrainMode.js), seen from above.
 *
 * Over the areas, the brush layer (`params.layer`, world/gen/terrain/terrainLayer.js): what the Terrain
 * mode's brushes did (raised, lowered, smoothed, flattened, roughened, painted a surface or
 * vegetation, laid a road), a grid of height deltas and painted surfaces applied after the areas.
 *
 * It is a height field (like the island's, tools/authoring/lands/island.js), voxelised as columns (the voxelizer's
 * 'columns' shape): per cell of one voxel a column of ground from its surface down, only a shell of
 * it (`shell` metres; at least down to the lowest neighbour, so no gap shows at a step) under the
 * hills: nobody digs into them. Put it first in a scene, and the objects on it with y 'auto' (the
 * editor does both when you add one): they stand on its surface.
 *
 * Its frame: x and z from the centre of its footprint, y up from the world's ground layer.
 */

/** The surfaces: what the top is (and how thick, voxels), what is under it, what fills it. */
export const SURFACES = TERRAIN.surfaces;
/** The coral's colours (a reef in its living colours, a voxel column each). */
const CORAL_COLOURS = TERRAIN.coralColours;
export const SURFACE_KEYS = Object.keys(SURFACES);

/** An area's fields: their defaults and how the editor shows them (as a model's params). */
export const AREA_PARAMS = Object.fromEntries(
  Object.entries(TERRAIN.area).flatMap(([k, S]) =>
    // (its character, world/gen/terrain/terrainCharacter.js: volcanic, eternal snow, a boulder field, the desert's dunes, a
    // beach's fall; what grows on it, models/vegetation.js: trees by kind or a mix, their age, shrubs, flowers, stones)
    k === '@character' ? Object.entries(CHARACTER_PARAMS) : k === '@vegetation' ? Object.entries(VEG_PARAMS) : [[k, k === 'surface' ? { ...S, options: [...SURFACE_KEYS, 'keep'] } : S]],
  ),
);
const AREA_DEFAULTS = Object.fromEntries(Object.entries(AREA_PARAMS).map(([k, s]) => [k, s.value]));

/** A new area: the defaults and what is given (points: a polygon's corners, [[x, z], ...] in its frame). */
export const newArea = (over = {}) => ({ ...AREA_DEFAULTS, ...over });
/** An area with every field (the defaults for what it leaves out). */
export const resolveArea = (a) => ({ ...AREA_DEFAULTS, ...a });
/**
 * A new area's id (`id`: kept as its name changes; agents name the area by it as their home or patrol
 * area, ai/placeAreas.js, FEAT-232). An older area has none: it is named by its name.
 */
export const newAreaId = () => `area-${Math.random().toString(36).slice(2, 8)}`;
/** A place for agents (a home, a patrol area): changes nothing of the ground (the Areas tool's + Place, ai/placeConvert.js). */
export const PLACE_AREA = TERRAIN.placeArea;

/** What a new terrain has: a grassy hill with a rocky top, a sandy shore and a pond dug into it. */
export const DEFAULT_AREAS = TERRAIN.defaultAreas.map((o) => newArea(o));

/** A polygon area's corners: its points, or a hexagon in its width and depth. */
export function areaPolygon(a) {
  if (Array.isArray(a.points) && a.points.length >= 3) return a.points;
  return Array.from({ length: 6 }, (_, k) => [(Math.cos((k * Math.PI) / 3) * a.width) / 2, (Math.sin((k * Math.PI) / 3) * a.depth) / 2]);
}

/** How far an area reaches from its centre (m). */
export function areaRadius(a) {
  if (a.shape === 'polygon') return Math.max(...areaPolygon(a).map(([x, z]) => Math.hypot(x, z)));
  return a.shape === 'rectangle' ? Math.hypot(a.width, a.depth) / 2 : Math.max(a.width, a.depth) / 2;
}

/** A point of the terrain's frame in an area's own (its centre, turned by its rotation). */
export function toArea(a, x, z) {
  const r = ((a.rotation ?? 0) * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const dx = x - a.x;
  const dz = z - a.z;
  // (the voxelizer's turn about y: world = R local, R = [c 0 s; 0 1 0; -s 0 c]; back: its transpose)
  return [c * dx - s * dz, s * dx + c * dz];
}
/** A point of an area's frame in the terrain's. */
export function fromArea(a, lx, lz) {
  const r = ((a.rotation ?? 0) * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [a.x + c * lx + s * lz, a.z - s * lx + c * lz];
}

/**
 * How far inside an area a point is (m, terrain frame; < 0: outside): its distance to the
 * outline (exact for a rectangle and a polygon, close for an ellipse).
 */
export function areaInside(a, x, z) {
  const [lx, lz] = toArea(a, x, z);
  if (a.shape === 'rectangle') {
    const qx = Math.abs(lx) - a.width / 2;
    const qz = Math.abs(lz) - a.depth / 2;
    return -(Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0));
  }
  if (a.shape === 'polygon') {
    const P = areaPolygon(a);
    let d = Infinity;
    let inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [ax, az] = P[j];
      const [bx, bz] = P[i];
      const ex = bx - ax;
      const ez = bz - az;
      const t = Math.max(0, Math.min(1, ((lx - ax) * ex + (lz - az) * ez) / (ex * ex + ez * ez || 1e-9)));
      d = Math.min(d, Math.hypot(lx - ax - ex * t, lz - az - ez * t));
      if (bz > lz !== az > lz && lx < ((ax - bx) * (lz - bz)) / (az - bz) + bx) inside = !inside;
    }
    return inside ? d : -d;
  }
  // an ellipse: its implicit function over the length of its gradient (first order)
  const rx = Math.max(a.width / 2, 1e-3);
  const rz = Math.max(a.depth / 2, 1e-3);
  const k = Math.hypot(lx / rx, lz / rz);
  const g = Math.hypot(lx / (rx * rx), lz / (rz * rz));
  return g > 1e-9 ? ((1 - k) * k) / g : Math.min(rx, rz);
}

/** How much of an area's height a point gets (0..1), d metres inside its outline. */
export function areaWeight(a, d) {
  if (d <= 0) return 0;
  if (!(a.slope > 0)) return 1;
  const t = Math.min(1, d / a.slope);
  if (a.profile === 'linear') return t;
  if (a.profile === 'dome') return Math.sqrt(1 - (1 - t) * (1 - t));
  return t * t * (3 - 2 * t);
}

// value noise (two octaves, ~3 m and ~1.2 m), -1..1: rough ground
const hash2 = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function noise1(x, z, s) {
  const i = Math.floor(x);
  const k = Math.floor(z);
  let fx = x - i;
  let fz = z - k;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash2(i, k, s) + (hash2(i + 1, k, s) - hash2(i, k, s)) * fx;
  const b = hash2(i, k + 1, s) + (hash2(i + 1, k + 1, s) - hash2(i, k + 1, s)) * fx;
  return a + (b - a) * fz;
}
export const roughness = (x, z, s) => (noise1(x / TERRAIN.roughness.noise1[0], z / TERRAIN.roughness.noise1[1], s) - TERRAIN.roughness.value[0]) * TERRAIN.roughness.value[1] + (noise1(x / TERRAIN.roughness.noise1[2], z / TERRAIN.roughness.noise1[3], s + TERRAIN.roughness.noise1[4]) - TERRAIN.roughness.value[2]) * TERRAIN.roughness.value[3];
const FEATHER = HORIZON.areaFeather;
/**
 * An area's ragged edge (its `feather`, m; AAA-6): does its surface lie at (x, z), d m in from its outline? Within
 * feather of it, where a noise of patches (horizon.json areaFeather: two octaves, m across) is under d / feather:
 * none at the outline, all of it feather in, the patches between running out into what lies round it.
 */
export function featherIn(a, x, z, d, seed) {
  if (!(a.feather > 0) || d >= a.feather) return true;
  let n = 0;
  FEATHER.scales.forEach((m, k) => (n += FEATHER.weights[k] * noise1(x / m, z / m, seed + TERRAIN.featherIn.noise1 + k)));
  return n < d / a.feather;
}

/**
 * The terrain's height field at voxel size h: cells of h with their centres on whole multiples of
 * h (as the voxelizer puts a model's origin on a voxel centre: each cell is one voxel column, the
 * terrain unturned). Per cell (c = i + nx k, at x = x0 + (i + ½) h, z likewise):
 *   ground  its surface height (m above the world's ground layer; not yet on whole voxels)
 *   surf    its surface (index into SURFACE_KEYS)
 *   moist   grass moisture, tall  tall grass (m), fluid  the level water / lava fills to (or -∞),
 *   snow    the depth of snow lying on it (m)
 */
export function terrainField(p, h) {
  const hx = Math.max(1, Math.round(p.width / 2 / h));
  const hz = Math.max(1, Math.round(p.depth / 2 / h));
  const nx = 2 * hx + 1;
  const nz = 2 * hz + 1;
  const x0 = -(hx + 0.5) * h;
  const z0 = -(hz + 0.5) * h;
  const N = nx * nz;
  const base = p.base;
  const surf0 = Math.max(0, SURFACE_KEYS.indexOf(p.surface));
  const S0 = SURFACES[SURFACE_KEYS[surf0]];
  // (a ground taken over from a scene built in code: its height map, world/gen/terrain/terrainHeightmap.js;
  // no ground where it has none, the generator's own materials where it is as it was)
  const HM = p.heightmap ? decodeHeightmap(p.heightmap) : null;
  const ground = new Float32Array(N).fill(HM ? 0 : base);
  const surf = new Uint8Array(N).fill(surf0);
  const moist = new Float32Array(N).fill(p.moisture);
  const tall = new Float32Array(N).fill(p.tall ?? 0);
  const fluid = new Float32Array(N).fill(S0.fluid && !HM ? base + (p.level ?? -TERRAIN.terrainField.fill[0]) : -Infinity);
  const snow = new Float32Array(N).fill(S0.snow ? p.snow ?? TERRAIN.terrainField.fill[1] : 0);
  const spec = HM ? new Uint16Array(N) : null; // (1 + its palette entry: the generator's materials; 0: the surface's own)
  const depth = HM ? new Float32Array(N) : null; // (its column's depth under the top, m)
  const ground0 = HM ? new Float32Array(N).fill(-1) : null; // (its ground as taken over: -1 none)
  // (PLAN3 CW: the heat the ground is held at (°C; 0 none), the snow that never melts (m), the cells
  // a brush painted (the characters leave them), the steam vents: world/gen/terrain/terrainCharacter.js)
  const heat = new Float32Array(N).fill(HM ? 0 : S0.heat ?? 0);
  const keep = new Float32Array(N).fill(S0.keep && !HM ? p.snow ?? TERRAIN.terrainField.fill[2] : 0);
  const painted = new Uint8Array(N);
  const vents = [];
  const reefs = []; // (the areas' reefs: world/gen/terrain/terrainCharacter.js, PLAN3 HG)
  if (HM) applyHeightmap({ nx, nz, hx, hz, h, ground, surf, fluid, spec, depth, ground0 }, HM, { SURFACE_KEYS });
  // the border: a slope down to the world's ground (or a cliff)
  if (p.edge > 0 && !HM)
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const d = Math.min(p.width / 2 - Math.abs((i - hx) * h), p.depth / 2 - Math.abs((k - hz) * h));
        const t = Math.max(0, Math.min(1, d / p.edge));
        ground[i + nx * k] = base * t * t * (TERRAIN.terrainField.value[0] - 2 * t);
      }
  let bankOf = null;
  (p.areas ?? []).forEach((a0, n) => {
    if (!a0 || a0.enabled === false) return;
    const a = resolveArea(a0);
    const S = SURFACES[a.surface];
    const si = SURFACE_KEYS.indexOf(a.surface);
    const R = areaRadius(a) + h;
    const i0 = Math.max(0, Math.floor((a.x - R - x0) / h));
    const i1 = Math.min(nx - 1, Math.ceil((a.x + R - x0) / h));
    const k0 = Math.max(0, Math.floor((a.z - R - z0) / h));
    const k1 = Math.min(nz - 1, Math.ceil((a.z + R - z0) / h));
    const seed = (p.seed ?? 1) * TERRAIN.terrainField.seed[0] + n * TERRAIN.terrainField.seed[1];
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const x = (i - hx) * h;
        const z = (k - hz) * h;
        const d = areaInside(a, x, z);
        if (d <= 0) continue;
        const c = i + nx * k;
        const w = areaWeight(a, d);
        const rough = a.noise > 0 ? a.noise * roughness(x, z, seed) * w : 0;
        if (a.mode === 'level') ground[c] += (base + a.height + rough - ground[c]) * w;
        else ground[c] += a.height * w + rough;
        // a desert's dunes, a beach falling across its depth to its waterline (towards its +z side)
        if (S?.dunes && a.dunes > 0) ground[c] += a.dunes * w * duneProfile(x, z, a.duneDir ?? 0, seed);
        if (S?.beach && a.beachDrop > 0) ground[c] -= a.beachDrop * w * Math.min(1, Math.max(0, TERRAIN.terrainField.value[1] + toArea(a, x, z)[1] / Math.max(TERRAIN.terrainField.value[2], a.depth)));
        if (!S) continue; // ('keep': its height only)
        if (!featherIn(a, x, z, d, seed)) continue; // (its ragged edge: the surface round it here)
        // (a pond's bed: the surface it lies in kept, for its bank above the water: below)
        if (a.surface === 'water' && surf[c] !== si) (bankOf ??= new Int16Array(N).fill(-1))[c] = surf[c];
        surf[c] = si;
        if (spec) spec[c] = 0;
        moist[c] = a.moisture ?? p.moisture;
        tall[c] = S.grass ? a.tall ?? p.tall ?? 0 : 0;
        fluid[c] = S.fluid ? base + a.level : -Infinity;
        snow[c] = S.snow ? a.snow : 0;
        heat[c] = S.heat ?? 0;
        keep[c] = S.keep ? a.snow : 0;
      }
  });
  // the brushes' layer over the areas (world/gen/terrain/terrainLayer.js)
  if (p.layer) applyLayer({ nx, nz, hx, hz, h, ground, surf, moist, tall, fluid, snow, spec, heat, keep, painted }, p, { SURFACES, SURFACE_KEYS });
  // the areas' characters over it all (world/gen/terrain/terrainCharacter.js: volcanic, eternal snow)
  const AR = (p.areas ?? []).filter((a) => a && a.enabled !== false && a.character && a.character !== 'none').map(resolveArea);
  if (AR.length) applyCharacters({ nx, nz, hx, hz, h, ground, surf, fluid, snow, heat, keep, painted, vents, spec, reefs, sea: p.sea ? (p.base ?? 1) + (p.level ?? -TERRAIN.terrainField.applyCharactersSea) : -Infinity }, p, AR, { SURFACES, SURFACE_KEYS, areaInside, areaWeight, areaRadius, toArea });
  for (let c = 0; c < N; c++) if (ground[c] < 0) ground[c] = 0;
  // a pond's bank above its water is the ground it was dug in (the grass, the soil), its mud only at
  // the water and a hand or two over it, where the water wets it (PLAN3 DU: a mud ring in the voxels'
  // squares round every pond, up the whole slope of its hollow)
  if (bankOf) {
    const wetUp = Math.max(TERRAIN.terrainField.wetUp[0], TERRAIN.terrainField.wetUp[1] * h);
    for (let c = 0; c < N; c++) if (bankOf[c] >= 0 && ground[c] > fluid[c] + wetUp && !painted?.[c]) surf[c] = bankOf[c];
  }
  return { nx, nz, hx, hz, x0, z0, h, ground, surf, moist, tall, fluid, snow, heat, keep, vents, reefs, ...(HM ? { spec, depth, ground0, palette: HM.palette } : {}) };
}

/** The colour of grass of a moisture (as the grass patch: cured straw to green). */
export function grassColor(m) {
  const g = Math.min(1, Math.max(0, (m - TERRAIN.grassColor.g[0]) / TERRAIN.grassColor.g[1]));
  return [TERRAIN.grassColor.return[0] - TERRAIN.grassColor.return[1] * g, TERRAIN.grassColor.return[2] - TERRAIN.grassColor.return[3] * g, TERRAIN.grassColor.return[4] - TERRAIN.grassColor.return[5] * g];
}

/** The prims of a terrain (columns of each material) from its height field. */
export function terrainPrims(p, F) {
  const { nx, nz, x0, z0, h, ground, surf, moist, tall, fluid } = F;
  const N = nx * nz;
  const q = (v) => Math.round(v / h) * h; // (on whole voxels)
  const top = new Float32Array(N);
  for (let c = 0; c < N; c++) top[c] = q(ground[c]);
  const layers = new Map();
  const put = (key, spec, c, lo, hi) => {
    if (!(hi > lo)) return;
    let L = layers.get(key);
    if (!L) layers.set(key, (L = { shape: 'columns', x0, z0, cell: h, nx, nz, lo: new Float32Array(N), hi: new Float32Array(N), variation: TERRAIN.terrainPrims.put.LVariation, ...spec }));
    L.lo[c] = lo;
    L.hi[c] = hi;
  };
  const shell = Math.max(p.shell ?? TERRAIN.terrainPrims.shell, 2 * h);
  // a taken-over ground (world/gen/terrain/terrainHeightmap.js): its columns as deep as the generator laid
  // them, of its materials and colours where it is as it was; laid only into empty cells (what
  // stands on it and in it, the buildings, quays and trees, as they were: world/gen/terrain/groundTakeover.js)
  const HM = !!F.spec;
  // (each palette entry's layers, top down: their specs and keys, made once; a layer's key holds
  // its place in the column, so two layers of one make in a column are two prims)
  const PAL = HM
    ? F.palette.map((E) =>
        (E.layers ?? []).map((L, n) => {
          const spec = { material: L.m, color: L.color, variation: L.v ?? TERRAIN.terrainPrims.specVariation, ...(n === 0 && E.moisture != null ? { moisture: E.moisture } : {}), anchored: !L.loose, mode: 'fill' };
          return { spec, key: `hm|${n}|${L.m}|${L.color?.join(',')}|${spec.variation}|${spec.moisture ?? ''}|${L.loose ? 1 : 0}`, n: (L.n ?? 0) * h };
        }),
      )
    : null;
  const FLUID = { material: 'water', mode: 'fill' };
  // down at least to its lowest neighbour's top (outside the terrain: the world's ground), so a
  // step in the ground shows no gap under the shell (a taken-over ground: its neighbours with ground)
  const nbt = (cc, out, y) => (out ? (HM ? y : 0) : HM && !(top[cc] > 0) ? y : top[cc]);
  // (a taken-over column as it was: its ground as taken over, or none there)
  const same = (cc, out) => out || F.ground0[cc] < 0 || Math.abs(top[cc] - F.ground0[cc]) < h * TERRAIN.terrainPrims.same.value;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const c = i + nx * k;
      const y = top[c];
      const key = SURFACE_KEYS[surf[c]];
      const S = SURFACES[key];
      const nb = Math.min(nbt(c - 1, i === 0, y), nbt(c + 1, i === nx - 1, y), nbt(c - nx, k === 0, y), nbt(c + nx, k === nz - 1, y));
      // (a taken-over column whose ground and neighbours' are as they were: exactly as deep as it was)
      const asWas = HM && F.depth[c] > 0 && same(c, false) && same(c - 1, i === 0) && same(c + 1, i === nx - 1) && same(c - nx, k === 0) && same(c + nx, k === nz - 1);
      let bottom = asWas ? Math.max(0, y - F.depth[c]) : Math.max(0, Math.min(y - (HM && F.depth[c] > 0 ? F.depth[c] : shell), nb - h));
      // (raised, a taken-over column is added to, not lifted: down to its bottom as taken over. Lifted
      // whole, it left a void under it: a house standing on it stood on air, its ground gone from under
      // its floor, and the raised ground went up against it: PLAN3 CN, DI)
      if (HM && !asWas && F.ground0[c] >= 0 && F.depth[c] > 0) bottom = Math.min(bottom, Math.max(0, q(F.ground0[c]) - F.depth[c]));
      const E = HM && F.spec[c] ? PAL[F.spec[c] - 1] : null;
      if (E) {
        // its layers from the top down, each as thick as it was, the last one down to the bottom
        let hi = y;
        for (let n = 0; n < E.length && hi > bottom; n++) {
          const lo = n === E.length - 1 || !(E[n].n > 0) ? bottom : Math.max(bottom, hi - E[n].n);
          put(E[n].key, E[n].spec, c, lo, hi);
          hi = lo;
        }
        const lv = q(fluid[c]);
        if (lv > y) put('fluid|hm', FLUID, c, y, lv);
        continue;
      }
      const thick = (S.thick ?? 1) * h;
      const m = Math.round(moist[c] * 100) / 100;
      // (held hot: volcanic ground, a hot spring's bed (PLAN3 CW), laid at its band's heat; a coral's colour of its own)
      const hb = F.heat ? heatBand(F.heat[c]) : 0;
      const cc = S.coral ? Math.floor(cellHash(i, k, TERRAIN.terrainPrims.cellHash[0]) * CORAL_COLOURS.length) : -1;
      const topSpec = S.grass
        ? { material: 'grass', moisture: m, color: grassColor(m), anchored: true }
        : { material: S.top, color: cc >= 0 ? CORAL_COLOURS[cc] : S.color ?? MATERIALS[MAT[S.top]].color, anchored: !S.loose, ...(S.laid ? { ground: true } : {}), ...(hb ? { temp: hb } : {}), ...(cc >= 0 ? { variation: TERRAIN.terrainPrims.topSpecVariation } : {}) };
      const topKey = `top|${S.top}|${S.grass ? m : key}${hb ? '|' + hb : ''}${cc >= 0 ? '|' + cc : ''}`;
      if (S.top === S.under) put(topKey, topSpec, c, bottom, y);
      else {
        // (under the turf: soil a shade darker, as on the island)
        put(`under|${S.under}|${S.grass ? 'turf' : ''}${hb ? '|' + hb : ''}`, { material: S.under, color: S.grass ? [TERRAIN.terrainPrims.putColor[0], TERRAIN.terrainPrims.putColor[1], TERRAIN.terrainPrims.putColor[2]] : MATERIALS[MAT[S.under]].color, anchored: true, ...(hb ? { temp: hb } : {}) }, c, bottom, Math.max(bottom, y - thick));
        put(topKey, topSpec, c, Math.max(bottom, y - thick), y);
      }
      // tall grass over the turf: blades standing in the air (they let it through; a fire runs in them)
      if (S.grass && tall[c] >= h * TERRAIN.terrainPrims.value) put(`tall|${m}`, { material: 'grass', moisture: m, color: grassColor(m), fill: TERRAIN.terrainPrims.putFill, seed: p.seed ?? 1, variation: TERRAIN.terrainPrims.putVariation[0] }, c, y, y + q(tall[c]));
      // under water (PLAN3 CW): sea grass, seaweed and kelp (here and there) a cover one voxel thick on the
      // bed, whole (no gaps): their blades and stipes, and the reef's coral heads, are drawn from where it is
      // (render/underseaDressing.js). Standing taller (stipes to the surface, heads 1–3 voxels, with gaps)
      // they were voxel pillars and floating bits that the ground's height field folded over into dark
      // slivers (PLAN3 HG)
      const lv0 = S.fluid ? q(fluid[c]) : -Infinity;
      if (S.plants && lv0 >= y + h) {
        const Pl = S.plants;
        if (!Pl.every || cellHash(i, k, TERRAIN.terrainPrims.cellHash[1]) < Pl.every) put(`plant|${Pl.material}`, { material: Pl.material, color: MATERIALS[MAT[Pl.material]].color, seed: p.seed ?? 1, variation: TERRAIN.terrainPrims.putVariation[1], anchored: true }, c, y, y + h);
      }
      // water to its level over the lake bed (in the cells the plants left: 'fill'); lava (molten basalt) over its bed
      if (S.fluid) {
        const lv = lv0;
        const hot = S.temp && S.fluid !== 'water';
        if (lv > y) put(`fluid|${key}`, { material: S.fluid, ...(hot ? { temp: S.temp, color: S.fluidColor, variation: TERRAIN.terrainPrims.putVariation[2] } : S.temp ? { temp: S.temp } : {}), ...(S.plants || S.coral ? { mode: 'fill' } : {}) }, c, y, lv);
      }
    }
  if (HM) {
    // (a taken-over ground: into the empty cells only; raised, up to the first voxel that is not its
    // own above its top as taken over (voxelizer.js `cap`): what stood on the ground keeps its top,
    // nothing is laid under a roof or in a building's rooms; no ground there: from the bottom)
    const cap = new Float32Array(N);
    for (let c = 0; c < N; c++) cap[c] = F.ground0[c] >= 0 ? q(F.ground0[c]) : 0;
    for (const L of layers.values()) {
      L.mode = 'fill';
      L.cap = cap;
    }
  }
  // (the water last: under water the plants and the coral stand in it, the water fills round them)
  return [...layers.entries()].sort(([a], [b]) => (a.startsWith('fluid|') ? 1 : 0) - (b.startsWith('fluid|') ? 1 : 0)).map(([, L]) => L);
}

/**
 * A terrain's reefs (PLAN3 HG): the Reef brush's (kept in its layer, world/gen/terrain/terrainLayer.js) and its
 * areas' with the reef character (in F, its field, found as it was made). → [{ box (its frame:
 * [x0, z0, x1, z1]), area (m² under water), life, seed, name; a brush's also id, points, radius }].
 */
export function terrainReefs(p, F = null) {
  const out = [];
  for (const r of decodeLayer(p.layer)?.reefs ?? []) if (r.area > 0) out.push({ box: r.box, area: r.area, life: r.life ?? 1, seed: r.seed ?? 1, name: r.name, id: r.id, points: r.points, radius: r.radius });
  for (const r of F?.reefs ?? []) out.push(r);
  return out;
}

/**
 * A terrain's swarm regions (world/gen/terrain/swarmPaint.js): its Swarm brush's (kept in its layer), its
 * reefs' small fish (world/gen/terrain/reef.js reefSwarm: made from each reef, not kept; FEAT-207) and the
 * swarms its areas' Wildlife names (areaSwarms). → [region, …].
 */
export function terrainSwarmRegions(p, F = null) {
  const fish = terrainReefs(p, F).map(reefSwarm).filter(Boolean);
  return [...(decodeLayer(p.layer)?.swarms ?? []), ...fish, ...areaSwarms(p)];
}

/**
 * The swarms an area's Wildlife field names (FEAT-207, WP-J: every area marked with life gets it):
 * swarm species (world/gen/terrain/swarmPaint.js SWARM_SPECIES: 'sardine', 'chromis', 'butterfly', …, or
 * their labels), or a kind ('fish', 'insects': its default mix); other names (deer, …) are not
 * swarms and are left. A region a kind over the area (its box tiled in discs, those inside it),
 * its density the area's Wildlife density (groups a hectare); fish laid only where there is water.
 * → [region, …] (the terrain's frame).
 */
export function areaSwarms(p) {
  const out = [];
  (p.areas ?? []).forEach((a0, n) => {
    if (!a0 || a0.enabled === false || !String(a0.wildlife ?? '').trim()) return;
    const a = resolveArea(a0);
    const mix = { fish: {}, insects: {} };
    for (const tok of String(a.wildlife).toLowerCase().split(/[,;]+/).map((s) => s.trim()).filter(Boolean)) {
      if (tok === 'fish' || tok === 'insects') Object.assign(mix[tok], Object.fromEntries(Object.entries(SWARM_DEFAULTS[tok].mix).filter(([, v]) => v > 0)));
      const sp = Object.keys(SWARM_SPECIES).find((k) => k.toLowerCase() === tok || k.toLowerCase() + 's' === tok || SWARM_SPECIES[k].label.toLowerCase().split(' (')[0] === tok);
      if (sp) mix[SWARM_SPECIES[sp].kind][sp] = 1;
    }
    const R = areaRadius(a);
    const step = Math.max(TERRAIN.areaSwarms.step[0], Math.min(TERRAIN.areaSwarms.step[1], R / TERRAIN.areaSwarms.step[2]));
    const discs = [];
    for (let z = a.z - R; z <= a.z + R; z += step) for (let x = a.x - R; x <= a.x + R; x += step) if (areaInside(a, x, z) > -step * TERRAIN.areaSwarms.value) discs.push([Math.round(x * 100) / 100, Math.round(z * 100) / 100, Math.round(step * TERRAIN.areaSwarms.discs * 100) / 100]);
    if (!discs.length) return;
    for (const kind of ['fish', 'insects']) {
      if (!Object.keys(mix[kind]).length) continue;
      const name = String(a.name ?? `Area ${n + 1}`);
      out.push({ id: `area-${n + 1}-${kind}`, name: `${name}: its ${kind}`.slice(0, 60), kind, discs: discs.slice(0, 400), density: Math.max(0, +a.wildlifeDensity || 0) / 100, mix: mix[kind], seed: ((p.seed ?? 1) * TERRAIN.areaSwarms.outSeed[0] + n * TERRAIN.areaSwarms.outSeed[1] + (kind === 'fish' ? TERRAIN.areaSwarms.outSeed[2] : TERRAIN.areaSwarms.outSeed[3])) % TERRAIN.areaSwarms.outSeed[4] || 1, near: SWARM_DEFAULTS[kind].near });
    }
  });
  return out;
}

/**
 * A terrain's marram tufts (world/gen/terrain/dunePaint.js): on its `dune` areas and its Dunes brush strokes
 * (world/gen/terrain/terrainLayer.js D.dunes), where the tufts stand on the crests and sides (world/gen/terrain/dunes.js
 * marramCover), none in the blow-out nor on the paths. → [[x, y, z, size, turn], …] in the
 * terrain's frame (world.shore.marram: render/shore.js draws the tufts).
 */
export function terrainMarram(p, F) {
  const out = [];
  const { h, nx, nz, hx, hz } = F;
  const groundAt = (x, z) => {
    const i = Math.max(0, Math.min(nx - 1, Math.round(x / h) + hx));
    const k = Math.max(0, Math.min(nz - 1, Math.round(z / h) + hz));
    return F.ground[i + nx * k];
  };
  const add = (x, z, s1, d, seed, marram, gi, gk) => {
    const cov = marramCover(d);
    if (!(cov > 0) || !(marram > 0)) return;
    // (in clumps: thick here, thin there, as on the Dunes scene's beach: tools/authoring/lands/beach.js)
    const clump = TERRAIN.terrainMarram.add.clump[0] + TERRAIN.terrainMarram.add.clump[1] * Math.sin(x * TERRAIN.terrainMarram.add.clump[2] + seed) * Math.sin(s1 * TERRAIN.terrainMarram.add.clump[3] + seed * TERRAIN.terrainMarram.add.clump[4]);
    if (hash2(gi, gk, seed + TERRAIN.terrainMarram.add.hash2[0]) >= marram * TERRAIN.terrainMarram.add.value * cov * clump) return;
    out.push([x, groundAt(x, z) - TERRAIN.terrainMarram.add.out[0], z, TERRAIN.terrainMarram.add.out[1] + TERRAIN.terrainMarram.add.out[2] * hash2(gi, gk, seed + TERRAIN.terrainMarram.add.hash2[1]) + TERRAIN.terrainMarram.add.out[3] * d.rel, hash2(gi, gk, seed + TERRAIN.terrainMarram.add.hash2[2]) * 6.2832]);
  };
  (p.areas ?? []).forEach((a0, n) => {
    if (!a0 || a0.enabled === false || a0.character !== 'dune') return;
    const a = resolveArea(a0);
    if (!(a.duneMarram > 0)) return;
    const seed = (p.seed ?? 1) * TERRAIN.terrainMarram.seed[0] + n * TERRAIN.terrainMarram.seed[1] + TERRAIN.terrainMarram.seed[2];
    const o = duneFieldOptions({ depth: a.depth, rows: a.duneRows, height: a.duneHeight, blowout: a.duneBlowout, paths: a.dunePaths, seed, half: a.width / 2 });
    const R = Math.max(a.width, a.depth) / 2 + TERRAIN.terrainMarram.R;
    const g = TERRAIN.terrainMarram.g;
    for (let k = 0, z0 = a.z - R; z0 < a.z + R; z0 += g, k++)
      for (let i = 0, x0 = a.x - R; x0 < a.x + R; x0 += g, i++) {
        const gi = Math.floor(x0 / g), gk = Math.floor(z0 / g);
        const x = x0 + hash2(gi, gk, seed + TERRAIN.terrainMarram.hash2[0]) * g, z = z0 + hash2(gi, gk, seed + TERRAIN.terrainMarram.hash2[1]) * g;
        const inside = areaInside(a, x, z);
        if (!(inside > 0) || areaWeight(a, inside) < TERRAIN.terrainMarram.value[0]) continue;
        const [lx, lz] = toArea(a, x, z);
        const s1 = lz + a.depth / 2;
        add(x, z, s1, duneField(s1, lx, o), seed, a.duneMarram, gi, gk);
      }
  });
  const D = decodeLayer(p.layer);
  for (const r of D?.dunes ?? []) {
    if (!(r.area > 0) || !(r.marram > 0)) continue;
    const sid = D.surfaces.indexOf(r.surface) + 1;
    if (!(sid > 0)) continue;
    const cells = strokeCells(D, r.points, r.radius, r.falloff ?? TERRAIN.terrainMarram.strokeCells);
    const rad = ((r.dir ?? 0) * Math.PI) / 180, co = Math.cos(rad), si = Math.sin(rad);
    const o = duneFieldOptions({ depth: r.depth, rows: r.rows, height: r.height, blowout: r.blowout, paths: r.paths, seed: r.seed, half: r.half });
    for (const [c, w] of cells) {
      if (w < TERRAIN.terrainMarram.value[1] || D.surf[c] !== sid) continue;
      const [x, z] = cellCentre(D, c);
      const s1 = x * co + z * si - r.u0;
      const along = -x * si + z * co - r.v0;
      add(x, z, s1, duneField(s1, along, o), r.seed, r.marram, Math.floor(x / TERRAIN.terrainMarram.add_[0]), Math.floor(z / TERRAIN.terrainMarram.add_[1]));
    }
  }
  return out;
}

/** The surface height (m, terrain frame) at a point, as voxelised (on whole voxels), and its surface. */
export function terrainAt(p, h, x, z, F = terrainField(p, h)) {
  const i = Math.max(0, Math.min(F.nx - 1, Math.round(x / h) + F.hx));
  const k = Math.max(0, Math.min(F.nz - 1, Math.round(z / h) + F.hz));
  const c = i + F.nx * k;
  return { y: Math.round(F.ground[c] / h) * h, surface: SURFACE_KEYS[F.surf[c]], fluid: F.fluid[c], snow: F.snow[c] };
}

export default {
  label: TERRAIN.model.label,
  about: TERRAIN.model.about,
  // (the editor puts it first in the scene, and the objects already there on it: y 'auto')
  ground: true,
  // (its parameters: terrain.json model.params; its base surface's options the surfaces, its areas' default a new terrain's)
  params: Object.fromEntries(Object.entries(TERRAIN.model.params).map(([k, S]) => [k, k === 'surface' ? { ...S, options: SURFACE_KEYS } : k === 'areas' ? { ...S, value: DEFAULT_AREAS } : S])),
  /** A new one: its areas its own (not the defaults' arrays). */
  create(o) {
    o.params = { ...o.params, areas: JSON.parse(JSON.stringify(o.params?.areas ?? DEFAULT_AREAS)) };
    // (each its own id: a place agents can name, ai/placeAreas.js)
    for (const a of o.params.areas) if (a && !a.id) a.id = newAreaId();
    return o;
  },
  build(p, { h }) {
    const F = terrainField(p, h);
    const prims = terrainPrims(p, F);
    // burning at start: the grass nearest its centre (else whatever is there)
    let best = Infinity;
    let at = null;
    for (let k = 0; k < F.nz; k++)
      for (let i = 0; i < F.nx; i++) {
        const c = i + F.nx * k;
        if (!SURFACES[SURFACE_KEYS[F.surf[c]]].grass) continue;
        const x = (i - F.hx) * h;
        const z = (k - F.hz) * h;
        const d = x * x + z * z;
        if (d < best) (best = d), (at = [x, Math.round(F.ground[c] / h) * h - h / 2, z]);
      }
    const ignite = at ? { p: at, radius: Math.max(0.35, h * 1.5), materials: ['grass'] } : { p: [0, Math.round(F.ground[F.hx + F.nx * F.hz] / h) * h, 0], radius: Math.max(0.35, h * 1.5) };
    // the snow its snowfields lay (sim/snow.js takes it when it starts)
    const any = F.snow.some((d) => d > 0);
    const snow = any ? (x, z) => {
      const i = Math.round(x / h) + F.hx;
      const k = Math.round(z / h) + F.hz;
      return i < 0 || k < 0 || i >= F.nx || k >= F.nz ? 0 : F.snow[i + F.nx * k];
    } : null;
    // the snow that never melts (an eternal snow's, a glacier's: sim/snow.js keeps it), the geothermal
    // sources (volcanic ground, its vents, hot springs, lava held molten: sim/geothermal.js)
    const anyKeep = F.keep.some((d) => d > 0);
    const snowKeep = anyKeep ? (x, z) => {
      const i = Math.round(x / h) + F.hx;
      const k = Math.round(z / h) + F.hz;
      return i < 0 || k < 0 || i >= F.nx || k >= F.nz ? 0 : F.keep[i + F.nx * k];
    } : null;
    const geothermal = F.heat.some((t) => t >= 30) || F.vents.length ? geothermalSources(F, { SURFACE_KEYS }) : null;
    // the open sea at its base water level (its tide's range and the wind's fetch: sim/seaState.js)
    const sea = p.sea ? { sea: { level: (p.base ?? 1) + (p.level ?? -0.2), box: [0, 0, 0, 0], tideRange: p.tideRange ?? 0, fetch: p.fetch ?? 0 } } : {};
    // the reefs' life (PLAN3 HG, world/gen/terrain/reef.js): the Reef brush's (in its layer) and its areas' (the reef character)
    const seaLife = terrainReefs(p, F).filter((r) => (r.life ?? 1) > 0).map((r) => reefLife(r));
    // the dunes' marram tufts (world/gen/terrain/dunePaint.js): its areas' and its Dunes brush's, drawn by render/shore.js
    const marram = terrainMarram(p, F);
    // the insects and small fish schools painted with the Swarm brush (PLAN3 HM d, world/gen/terrain/swarmPaint.js): laid
    // out once here, spawned near the eye and posed in the GPU (render/swarms.js)
    // (and each reef's small fish, FEAT-207: damselfish, chromis and anthias as a swarm region, world/gen/terrain/reef.js reefSwarm)
    const swarms = terrainSwarmLayouts(terrainSwarmRegions(p, F), F, p);
    // the Ivy brush's climbing plants (world/gen/terrain/ivyPaint.js): their vines and leaves, and the climbable
    // rock faces the steep painted cliffs make (climbRocks: placed at their point of the terrain)
    const iD = decodeLayer(p.layer);
    const ivy = iD?.ivies?.length ? terrainIvy(iD, F) : { vines: [], climbs: [] };
    // its water paths (FEAT-235 W1, world/gen/terrain/waterPaths.js): the simulation's running water along them (sim/river.js)
    const rivers = iD?.rivers?.length ? pathRivers(iD, F, p.base ?? 1) : [];
    return { prims, ignite, ...(swarms.length ? { swarms } : {}), ...(snow ? { snow } : {}), ...(snowKeep ? { snowKeep } : {}), ...(geothermal ? { geothermal } : {}), ...sea, ...(seaLife.length ? { seaLife } : {}), ...(marram.length ? { shore: { marram } } : {}), ...(ivy.vines.length ? { ivy: { vines: ivy.vines } } : {}), ...(ivy.climbs.length ? { climbRocks: ivy.climbs } : {}), ...(rivers.length ? { rivers } : {}) };
  },
};
