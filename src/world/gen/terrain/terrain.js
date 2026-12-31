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
export const SURFACES = {
  grass: { label: 'Grass on soil', top: 'grass', under: 'soil', grass: true },
  soil: { label: 'Soil / dirt', top: 'soil', under: 'soil' },
  mud: { label: 'Mud', top: 'mud', under: 'soil', thick: 2 },
  sand: { label: 'Sand', top: 'beachSand', under: 'beachSand' },
  gravel: { label: 'Gravel', top: 'quarrySand', under: 'soil', color: [0.5, 0.49, 0.46] },
  // (laid: its top laid as ground though it is concrete (sim/world.js F_GROUND): a road up a hill drawn and driven as a
  // ramp, its voxel terraces as earth's are, not as steps; a kerb, a slab, a floor (not the terrain's) stay as they are: FEAT-48)
  paving: { label: 'Paving (concrete slabs)', top: 'concrete', under: 'soil', color: [0.58, 0.57, 0.55], laid: true },
  rock: { label: 'Rock', top: 'hillRock', under: 'hillRock' },
  volcanic: { label: 'Volcanic rock (basalt)', top: 'basalt', under: 'basalt' },
  ash: { label: 'Volcanic ash and cinders', top: 'tephra', under: 'basalt', thick: 2 },
  // (under its snow the frozen ground of a mountain's snow line: frost-shattered stone and grit, grey
  // with frost, not the dark loam of a field: seen through the snow's thin patches, PLAN3 DK)
  snow: { label: 'Snow (on frozen soil)', top: 'soil', under: 'soil', snow: true, color: [0.5, 0.49, 0.47] },
  water: { label: 'Water (a lake bed of mud, filled to its level)', top: 'mud', under: 'soil', fluid: 'water' },
  lava: { label: 'Lava (molten basalt, filled to its level)', top: 'basalt', under: 'basalt', fluid: 'basalt', temp: 1180, fluidColor: [0.25, 0.12, 0.08] },
  // ---- the Terrain editor's grounds (PLAN3 CW): world/gen/terrain/terrainCharacter.js, sim/geothermal.js
  whiteSand: { label: 'White sand (coral beach)', top: 'whiteSand', under: 'whiteSand' },
  blackSand: { label: 'Black sand (volcanic)', top: 'blackSand', under: 'basalt', thick: 3 },
  pebbles: { label: 'Pebbles (shingle, loose)', top: 'pebbles', under: 'soil', thick: 2, loose: true },
  desert: { label: 'Desert sand with dunes', top: 'desertSand', under: 'desertSand', dunes: true },
  beach: { label: 'Beach (sand falling into the water to its level)', top: 'beachSand', under: 'beachSand', fluid: 'water', beach: true },
  seagrass: { label: 'Sea grass (under water, on sand)', top: 'beachSand', under: 'beachSand', fluid: 'water', plants: { material: 'seagrass', height: 0.5, fill: 0.55 } },
  kelp: { label: 'Kelp forest (under water, on rock)', top: 'hillRock', under: 'hillRock', fluid: 'water', plants: { material: 'kelp', reach: 0.4, fill: 0.85, every: 0.12 } },
  coral: { label: 'Coral reef (under water)', top: 'coral', under: 'hillRock', thick: 3, fluid: 'water', coral: true },
  seaweed: { label: 'Seaweed on rock (under water)', top: 'hillRock', under: 'hillRock', fluid: 'water', plants: { material: 'seaweed', height: 0.25, fill: 0.6 } },
  hotSpring: { label: 'Hot spring (hot water, steaming, a sinter rim)', top: 'sinter', under: 'hillRock', thick: 2, fluid: 'water', temp: 70, heat: 70 },
  glacier: { label: 'Glacier ice (snow on it that never melts)', top: 'glacierIce', under: 'hillRock', thick: 6, snow: true, keep: true },
  hotGround: { label: 'Hot volcanic ground (steaming)', top: 'tephra', under: 'basalt', thick: 2, heat: 160 },
  // (a reef's flat, PLAN3 HG: coral sand of broken shells and coral; its rubble and shells dressed on it, render/underseaDressing.js)
  reefSand: { label: 'Reef sand (under water: coral sand, rubble and shells)', top: 'whiteSand', under: 'whiteSand', fluid: 'water' },
  // (a water path's linings, FEAT-235 W1, world/gen/terrain/waterPaths.js: its bed under the water, its walls and towpath)
  channelStone: { label: 'Water in a stone-lined channel (dressed stone bed)', top: 'ashlar', under: 'hillRock', thick: 2, fluid: 'water' },
  channelTimber: { label: 'Water in a timber-lined race (plank bed)', top: 'oak', under: 'soil', fluid: 'water' },
  masonry: { label: 'Masonry (dressed stone: a channel\'s wall, a quay)', top: 'ashlar', under: 'soil', thick: 2 },
  planking: { label: 'Planking (timber: a race\'s sides, a walkway)', top: 'oak', under: 'soil' },
  // (a city's ground baked into its scene, WP-CITY: src/world/gen/city/cityBake.js; the colours the city's streets had,
  // which render/worldSurface.js draws as asphalt and a mown lawn)
  asphalt: { label: 'Asphalt (a road, a car park)', top: 'concrete', under: 'soil', color: [0.2, 0.2, 0.22], laid: true },
  lawn: { label: 'Lawn (a city block\'s mown ground)', top: 'soil', under: 'soil', color: [0.36, 0.42, 0.26] },
};
/** The coral's colours (a reef in its living colours, a voxel column each). */
const CORAL_COLOURS = [[0.86, 0.45, 0.42], [0.92, 0.66, 0.36], [0.62, 0.36, 0.58], [0.88, 0.84, 0.74], [0.45, 0.62, 0.6]];
export const SURFACE_KEYS = Object.keys(SURFACES);

/** An area's fields: their defaults and how the editor shows them (as a model's params). */
export const AREA_PARAMS = {
  name: { value: 'Area', label: 'Name' },
  enabled: { value: true, label: 'On' },
  shape: { value: 'ellipse', options: ['rectangle', 'ellipse', 'polygon'], label: 'Shape' },
  x: { value: 0, min: -100, max: 100, step: 0.1, label: 'X in the terrain (m)' },
  z: { value: 0, min: -100, max: 100, step: 0.1, label: 'Z in the terrain (m)' },
  width: { value: 6, min: 0.2, max: 200, step: 0.1, label: 'Width X (m; ellipse: across)' },
  depth: { value: 6, min: 0.2, max: 200, step: 0.1, label: 'Depth Z (m; ellipse: across)' },
  rotation: { value: 0, min: 0, max: 360, step: 1, label: 'Turn (°)' },
  height: { value: 1.5, min: -10, max: 20, step: 0.05, label: 'Height (m; − digs a pit)' },
  mode: { value: 'add', options: { 'Raise / dig by the height': 'add', 'Level at the height (flatten)': 'level' }, label: 'Height is' },
  slope: { value: 2, min: 0, max: 40, step: 0.1, label: 'Edge slope width (m; 0: a cliff)' },
  profile: { value: 'smooth', options: ['smooth', 'linear', 'dome'], label: 'Slope profile' },
  noise: { value: 0, min: 0, max: 4, step: 0.05, label: 'Roughness (m)' },
  // (AAA-6: a pond's wet margin going over into the grass in patches, not along a line; its height as it is)
  feather: { value: 0, min: 0, max: 10, step: 0.05, label: 'Ragged edge (m: its surface in patches this far in from its outline)' },
  surface: { value: 'grass', options: [...SURFACE_KEYS, 'keep'], label: 'Surface (keep: height only)' },
  // (null: the terrain's own)
  moisture: { value: null, min: 0.03, max: 1.5, step: 0.01, label: 'Grass moisture (kg/kg): <0.15 dry, >0.6 green' },
  tall: { value: null, min: 0, max: 1.5, step: 0.05, label: 'Tall grass above the turf (m)' },
  level: { value: -0.2, min: -10, max: 20, step: 0.05, label: 'Water / lava level (m above the base ground)' },
  snow: { value: 0.3, min: 0, max: 2, step: 0.05, label: 'Snow depth (m)' },
  // its character (world/gen/terrain/terrainCharacter.js: volcanic, eternal snow, a boulder field) and the
  // desert's dunes, a beach's fall
  ...CHARACTER_PARAMS,
  // what grows on it (models/vegetation.js: trees by kind or a mix, their age, shrubs, flowers, stones)
  ...VEG_PARAMS,
  // (wildlife: the animals to populate this area with, and their density, PLAN3)
  wildlife: { value: '', label: 'Wildlife (species, comma-separated)' },
  wildlifeDensity: { value: 1, min: 0, max: 100, step: 0.1, label: 'Wildlife density (per ha)' },
};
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
export const PLACE_AREA = { name: 'Place', shape: 'polygon', width: 16, depth: 16, height: 0, slope: 0, noise: 0, surface: 'keep', points: [[-8, -6], [6, -8], [9, 4], [0, 9], [-8, 5]] };

/** What a new terrain has: a grassy hill with a rocky top, a sandy shore and a pond dug into it. */
export const DEFAULT_AREAS = [
  newArea({ name: 'Hill', x: -6, z: -5, width: 12, depth: 9, height: 3, slope: 4.5, noise: 0.3, surface: 'grass' }),
  newArea({ name: 'Rocky top', x: -6.5, z: -5.5, width: 4.5, depth: 3.5, rotation: 30, height: 0.4, slope: 1, noise: 0.25, surface: 'rock' }),
  newArea({ name: 'Shore', x: 6, z: 5, width: 10, depth: 8, height: 0, slope: 0, surface: 'sand' }),
  newArea({ name: 'Pond', x: 6, z: 5, width: 7.5, depth: 5.5, height: -1.2, slope: 2, surface: 'water', level: -0.2 }),
];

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
export const roughness = (x, z, s) => (noise1(x / 3, z / 3, s) - 0.5) * 1.4 + (noise1(x / 1.2, z / 1.2, s + 7) - 0.5) * 0.6;
const FEATHER = HORIZON.areaFeather;
/**
 * An area's ragged edge (its `feather`, m; AAA-6): does its surface lie at (x, z), d m in from its outline? Within
 * feather of it, where a noise of patches (horizon.json areaFeather: two octaves, m across) is under d / feather:
 * none at the outline, all of it feather in, the patches between running out into what lies round it.
 */
export function featherIn(a, x, z, d, seed) {
  if (!(a.feather > 0) || d >= a.feather) return true;
  let n = 0;
  FEATHER.scales.forEach((m, k) => (n += FEATHER.weights[k] * noise1(x / m, z / m, seed + 29 + k)));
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
  const fluid = new Float32Array(N).fill(S0.fluid && !HM ? base + (p.level ?? -0.2) : -Infinity);
  const snow = new Float32Array(N).fill(S0.snow ? p.snow ?? 0.3 : 0);
  const spec = HM ? new Uint16Array(N) : null; // (1 + its palette entry: the generator's materials; 0: the surface's own)
  const depth = HM ? new Float32Array(N) : null; // (its column's depth under the top, m)
  const ground0 = HM ? new Float32Array(N).fill(-1) : null; // (its ground as taken over: -1 none)
  // (PLAN3 CW: the heat the ground is held at (°C; 0 none), the snow that never melts (m), the cells
  // a brush painted (the characters leave them), the steam vents: world/gen/terrain/terrainCharacter.js)
  const heat = new Float32Array(N).fill(HM ? 0 : S0.heat ?? 0);
  const keep = new Float32Array(N).fill(S0.keep && !HM ? p.snow ?? 0.3 : 0);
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
        ground[i + nx * k] = base * t * t * (3 - 2 * t);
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
    const seed = (p.seed ?? 1) * 131 + n * 17;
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
        if (S?.beach && a.beachDrop > 0) ground[c] -= a.beachDrop * w * Math.min(1, Math.max(0, 0.5 + toArea(a, x, z)[1] / Math.max(0.2, a.depth)));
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
  if (AR.length) applyCharacters({ nx, nz, hx, hz, h, ground, surf, fluid, snow, heat, keep, painted, vents, spec, reefs, sea: p.sea ? (p.base ?? 1) + (p.level ?? -0.2) : -Infinity }, p, AR, { SURFACES, SURFACE_KEYS, areaInside, areaWeight, areaRadius, toArea });
  for (let c = 0; c < N; c++) if (ground[c] < 0) ground[c] = 0;
  // a pond's bank above its water is the ground it was dug in (the grass, the soil), its mud only at
  // the water and a hand or two over it, where the water wets it (PLAN3 DU: a mud ring in the voxels'
  // squares round every pond, up the whole slope of its hollow)
  if (bankOf) {
    const wetUp = Math.max(0.3, 0.6 * h);
    for (let c = 0; c < N; c++) if (bankOf[c] >= 0 && ground[c] > fluid[c] + wetUp && !painted?.[c]) surf[c] = bankOf[c];
  }
  return { nx, nz, hx, hz, x0, z0, h, ground, surf, moist, tall, fluid, snow, heat, keep, vents, reefs, ...(HM ? { spec, depth, ground0, palette: HM.palette } : {}) };
}

/** The colour of grass of a moisture (as the grass patch: cured straw to green). */
export function grassColor(m) {
  const g = Math.min(1, Math.max(0, (m - 0.1) / 0.6));
  return [0.62 - 0.27 * g, 0.58 - 0.12 * g, 0.28 - 0.08 * g];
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
    if (!L) layers.set(key, (L = { shape: 'columns', x0, z0, cell: h, nx, nz, lo: new Float32Array(N), hi: new Float32Array(N), variation: 0.06, ...spec }));
    L.lo[c] = lo;
    L.hi[c] = hi;
  };
  const shell = Math.max(p.shell ?? 1.2, 2 * h);
  // a taken-over ground (world/gen/terrain/terrainHeightmap.js): its columns as deep as the generator laid
  // them, of its materials and colours where it is as it was; laid only into empty cells (what
  // stands on it and in it, the buildings, quays and trees, as they were: world/gen/terrain/groundTakeover.js)
  const HM = !!F.spec;
  // (each palette entry's layers, top down: their specs and keys, made once; a layer's key holds
  // its place in the column, so two layers of one make in a column are two prims)
  const PAL = HM
    ? F.palette.map((E) =>
        (E.layers ?? []).map((L, n) => {
          const spec = { material: L.m, color: L.color, variation: L.v ?? 0.06, ...(n === 0 && E.moisture != null ? { moisture: E.moisture } : {}), anchored: !L.loose, mode: 'fill' };
          return { spec, key: `hm|${n}|${L.m}|${L.color?.join(',')}|${spec.variation}|${spec.moisture ?? ''}|${L.loose ? 1 : 0}`, n: (L.n ?? 0) * h };
        }),
      )
    : null;
  const FLUID = { material: 'water', mode: 'fill' };
  // down at least to its lowest neighbour's top (outside the terrain: the world's ground), so a
  // step in the ground shows no gap under the shell (a taken-over ground: its neighbours with ground)
  const nbt = (cc, out, y) => (out ? (HM ? y : 0) : HM && !(top[cc] > 0) ? y : top[cc]);
  // (a taken-over column as it was: its ground as taken over, or none there)
  const same = (cc, out) => out || F.ground0[cc] < 0 || Math.abs(top[cc] - F.ground0[cc]) < h * 0.01;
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
      const cc = S.coral ? Math.floor(cellHash(i, k, 77) * CORAL_COLOURS.length) : -1;
      const topSpec = S.grass
        ? { material: 'grass', moisture: m, color: grassColor(m), anchored: true }
        : { material: S.top, color: cc >= 0 ? CORAL_COLOURS[cc] : S.color ?? MATERIALS[MAT[S.top]].color, anchored: !S.loose, ...(S.laid ? { ground: true } : {}), ...(hb ? { temp: hb } : {}), ...(cc >= 0 ? { variation: 0.14 } : {}) };
      const topKey = `top|${S.top}|${S.grass ? m : key}${hb ? '|' + hb : ''}${cc >= 0 ? '|' + cc : ''}`;
      if (S.top === S.under) put(topKey, topSpec, c, bottom, y);
      else {
        // (under the turf: soil a shade darker, as on the island)
        put(`under|${S.under}|${S.grass ? 'turf' : ''}${hb ? '|' + hb : ''}`, { material: S.under, color: S.grass ? [0.3, 0.24, 0.16] : MATERIALS[MAT[S.under]].color, anchored: true, ...(hb ? { temp: hb } : {}) }, c, bottom, Math.max(bottom, y - thick));
        put(topKey, topSpec, c, Math.max(bottom, y - thick), y);
      }
      // tall grass over the turf: blades standing in the air (they let it through; a fire runs in them)
      if (S.grass && tall[c] >= h * 0.5) put(`tall|${m}`, { material: 'grass', moisture: m, color: grassColor(m), fill: 0.75, seed: p.seed ?? 1, variation: 0.18 }, c, y, y + q(tall[c]));
      // under water (PLAN3 CW): sea grass, seaweed and kelp (here and there) a cover one voxel thick on the
      // bed, whole (no gaps): their blades and stipes, and the reef's coral heads, are drawn from where it is
      // (render/underseaDressing.js). Standing taller (stipes to the surface, heads 1–3 voxels, with gaps)
      // they were voxel pillars and floating bits that the ground's height field folded over into dark
      // slivers (PLAN3 HG)
      const lv0 = S.fluid ? q(fluid[c]) : -Infinity;
      if (S.plants && lv0 >= y + h) {
        const Pl = S.plants;
        if (!Pl.every || cellHash(i, k, 31) < Pl.every) put(`plant|${Pl.material}`, { material: Pl.material, color: MATERIALS[MAT[Pl.material]].color, seed: p.seed ?? 1, variation: 0.2, anchored: true }, c, y, y + h);
      }
      // water to its level over the lake bed (in the cells the plants left: 'fill'); lava (molten basalt) over its bed
      if (S.fluid) {
        const lv = lv0;
        const hot = S.temp && S.fluid !== 'water';
        if (lv > y) put(`fluid|${key}`, { material: S.fluid, ...(hot ? { temp: S.temp, color: S.fluidColor, variation: 0.05 } : S.temp ? { temp: S.temp } : {}), ...(S.plants || S.coral ? { mode: 'fill' } : {}) }, c, y, lv);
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
    const step = Math.max(4, Math.min(16, R / 4));
    const discs = [];
    for (let z = a.z - R; z <= a.z + R; z += step) for (let x = a.x - R; x <= a.x + R; x += step) if (areaInside(a, x, z) > -step * 0.3) discs.push([Math.round(x * 100) / 100, Math.round(z * 100) / 100, Math.round(step * 0.72 * 100) / 100]);
    if (!discs.length) return;
    for (const kind of ['fish', 'insects']) {
      if (!Object.keys(mix[kind]).length) continue;
      const name = String(a.name ?? `Area ${n + 1}`);
      out.push({ id: `area-${n + 1}-${kind}`, name: `${name}: its ${kind}`.slice(0, 60), kind, discs: discs.slice(0, 400), density: Math.max(0, +a.wildlifeDensity || 0) / 100, mix: mix[kind], seed: ((p.seed ?? 1) * 131 + n * 17 + (kind === 'fish' ? 3 : 5)) % 9973 || 1, near: SWARM_DEFAULTS[kind].near });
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
    const clump = 0.55 + 0.45 * Math.sin(x * 0.9 + seed) * Math.sin(s1 * 1.1 + seed * 0.3);
    if (hash2(gi, gk, seed + 11) >= marram * 1.6 * cov * clump) return;
    out.push([x, groundAt(x, z) - 0.04, z, 0.5 + 0.45 * hash2(gi, gk, seed + 13) + 0.2 * d.rel, hash2(gi, gk, seed + 41) * 6.2832]);
  };
  (p.areas ?? []).forEach((a0, n) => {
    if (!a0 || a0.enabled === false || a0.character !== 'dune') return;
    const a = resolveArea(a0);
    if (!(a.duneMarram > 0)) return;
    const seed = (p.seed ?? 1) * 131 + n * 17 + 5;
    const o = duneFieldOptions({ depth: a.depth, rows: a.duneRows, height: a.duneHeight, blowout: a.duneBlowout, paths: a.dunePaths, seed, half: a.width / 2 });
    const R = Math.max(a.width, a.depth) / 2 + 0.5;
    const g = 0.42;
    for (let k = 0, z0 = a.z - R; z0 < a.z + R; z0 += g, k++)
      for (let i = 0, x0 = a.x - R; x0 < a.x + R; x0 += g, i++) {
        const gi = Math.floor(x0 / g), gk = Math.floor(z0 / g);
        const x = x0 + hash2(gi, gk, seed + 31) * g, z = z0 + hash2(gi, gk, seed + 37) * g;
        const inside = areaInside(a, x, z);
        if (!(inside > 0) || areaWeight(a, inside) < 0.35) continue;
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
    const cells = strokeCells(D, r.points, r.radius, r.falloff ?? 0.6);
    const rad = ((r.dir ?? 0) * Math.PI) / 180, co = Math.cos(rad), si = Math.sin(rad);
    const o = duneFieldOptions({ depth: r.depth, rows: r.rows, height: r.height, blowout: r.blowout, paths: r.paths, seed: r.seed, half: r.half });
    for (const [c, w] of cells) {
      if (w < 0.25 || D.surf[c] !== sid) continue;
      const [x, z] = cellCentre(D, c);
      const s1 = x * co + z * si - r.u0;
      const along = -x * si + z * co - r.v0;
      add(x, z, s1, duneField(s1, along, o), r.seed, r.marram, Math.floor(x / 0.42), Math.floor(z / 0.42));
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
  label: 'Terrain (areas: hills, pits, grass, rock, sand, water…)',
  about: 'Ground shaped by areas: hills, plateaus, pits and lake beds, each with its surface (grass, rock, sand, volcanic, snow, water, lava…)',
  // (the editor puts it first in the scene, and the objects already there on it: y 'auto')
  ground: true,
  params: {
    width: { value: 30, min: 2, max: 200, step: 0.5, label: 'Width X (m)' },
    depth: { value: 30, min: 2, max: 200, step: 0.5, label: 'Depth Z (m)' },
    base: { value: 1, min: 0.2, max: 10, step: 0.1, label: 'Base ground thickness (m; pits dig into it)' },
    surface: { value: 'grass', options: SURFACE_KEYS, label: 'Base surface' },
    moisture: { value: 0.2, min: 0.03, max: 1.5, step: 0.01, label: 'Grass moisture (kg/kg): <0.15 dry, >0.6 green' },
    tall: { value: 0, min: 0, max: 1.5, step: 0.05, label: 'Tall grass above the turf (m)' },
    level: { value: -0.2, min: -10, max: 20, step: 0.05, label: 'Water / lava level (base surface water or lava, m)' },
    snow: { value: 0.3, min: 0, max: 2, step: 0.05, label: 'Snow depth (base surface snow, m)' },
    edge: { value: 0, min: 0, max: 20, step: 0.1, label: 'Border slope (m; 0: a cliff at its edge)' },
    // the open sea at the base water level (PLAN3 CX: sim/seaState.js): drawn as the ocean, its waves
    // shoaling, turning and breaking on the terrain's floor, its tide rising and falling over hours
    sea: { value: false, label: 'The open sea at the base water level (waves, tides)' },
    tideRange: { value: 0, min: 0, max: 12, step: 0.1, label: 'Tidal range at springs (m; neaps ~⅓ of it)' },
    fetch: { value: 0, min: 0, max: 2000, step: 1, label: 'The wind’s fetch over the sea (km; 0: the open ocean)' },
    shell: { value: 1.2, min: 0.4, max: 6, step: 0.1, label: 'Ground under the surface (m; hollow below)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Random seed (roughness)' },
    areas: { value: DEFAULT_AREAS, list: true, label: 'Areas' },
    // (the Terrain mode's brush strokes: world/gen/terrain/terrainLayer.js; null: none)
    layer: { value: null, list: true, label: 'Brush layer' },
    // (a ground taken over from a scene built in code: world/gen/terrain/terrainHeightmap.js, world/gen/terrain/groundTakeover.js; null: none)
    heightmap: { value: null, list: true, label: 'Taken-over ground (height map)' },
  },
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
