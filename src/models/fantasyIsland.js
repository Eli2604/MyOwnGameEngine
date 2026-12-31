import island, { islandTerrain } from './island.js';
import { placeRowBoat } from './rowBoat.js';
import { docksPaved } from './docksLayout.js';

/**
 * The dragon isle of the Fantasy world (the Fantasy world's file): one land, several places on it.
 *
 * In its west the old dragon island (models/island.js, its own place: the church on its plateau,
 * the volcano on its main hill, the waterfall, the river and the mill); east of it the land runs
 * on (`extension`): a lowland with the harbour village and the smithy on the south coast, hills
 * along the north coast, a castle on a steep hill in the east and south of it, between the castle
 * hill and a ridge along the south coast, a valley with a forest (fog pools there). Roads and
 * paths join them (gravel on the ground).
 *
 * One height function for all of it, in the world's frame (metres, x east, z south; heights
 * above the sea): each place voxelises its window of it (the island its own way, the others with
 * `fantasyLand`), and the archipelago (models/archipelago.js: spec.lands) draws the rest round
 * the place you are in, so the ground runs on past its edge without a seam.
 */

/** The sea's level in the world (the island's: its zone at y 0, a 0.4 m voxel, its sea 2.5 m up). */
export const SEA_Y = 2.9;
/** The old dragon island: its zone (world frame), its voxels, and its centre in that zone. */
export const CORE = { origin: [0, 0, 0], size: [68, 22, 62], h: 0.4, centre: [34, 31] };
/** The island model's params for it (its ground joins the land's beyond its coast). */
export const CORE_ISLAND = {
  width: 64,
  depth: 58,
  seaLevel: 2.5,
  plateauEast: 0.6,
  pierLength: 9,
  catacombs: '',
  boatTo: 'village',
  boatLabel: 'Boat: round the coast to the harbour village',
  ferryTo: '',
  hut: false,
  waterfall: true,
  land: 'dragonIsle',
  landX: CORE.centre[0],
  landZ: CORE.centre[1],
  margin: 2,
};

/**
 * The places on the land beyond the old island (zone origins in the world, sizes, voxels).
 * floor: the ground's height above the sea where it is level (the village square, the valley floor).
 */
export const VILLAGE = { origin: [70, 0.5, 48], size: [32, 11, 30], h: 0.25 };
export const SMITHY = { origin: [79.4, null, 42.8], size: [2.96, 2.56, 2.72], h: 0.04 }; // (its doorway where the old workshop's was)
export const FOREST = { origin: [120, null, 60], size: [16, 10, 12], h: 0.2 };
// (the castle's place reaches north over its approach: the cherry avenue on the spur, the ditch, the drawbridge)
export const CASTLE = { origin: [112, 1.0, 8], size: [32, 23, 47], h: 0.3 };
/** Level ground: the village square (and the smithy on it), the forest's valley floor, the castle's hilltop. */
export const PLAZA = { x0: 72, x1: 101, z0: 37, z1: 65, level: 1.2 };
export const VALLEY = { level: 2.0 };
export const CASTLE_HILL = { c: [128, 39], r: 16.5, level: 9 };
/**
 * The castle's approach (its gate faces north, the Fantasy world's file): a spur of the hill
 * running north from the gate towards the coast, its top level near the castle (from flatFrom) and
 * falling gently to its north end (grade), its sides steep; the cherry avenue along it; across it,
 * in front of the gate, a ditch cut through the spur (z0..z1, half its length across, depth under
 * the hilltop) that the drawbridge spans. x: the spur's line (world x); half: its top's half width.
 */
export const CASTLE_APPROACH = { x: 128, z0: 8.5, z1: 26, half: 4.6, level: 9, flatFrom: 14.5, grade: 0.4, ditch: { z0: 21.0, z1: 24.4, half: 6.5, depth: 3.4 } };
/** The temple's mountain east of the forest valley: a level oval summit (the temple on it), steep flanks. */
export const TEMPLE_MOUNT = { c: [156, 58], rx: 11.5, rz: 8, level: 12, slope: 1.05 };
/** The temple's place on the summit (models/templeObject.js templeObject). */
export const TEMPLE = { origin: [145, 8, 47], size: [25, 18, 24], h: 0.25 };
/** The siege field: north of the village, under the hills, a catapult on the slope (sim/catapult.js). */
export const SIEGE = { origin: [84, 0.5, 10], size: [27, 18, 32], h: 0.25 };
/**
 * The great forest (PLAN3 M): the land south of the ridge, from its river in the warm wet south up
 * to two peaks in the north-east. Its river winds west to east at sea level (riverZ), the ground
 * climbing north from it, the peaks on top of that. South of the river a strip of low rainforest
 * (its own lobe of land, LOBES) runs down to the sea: the river has two banks. On its north bank
 * the patrol base (`camp`: its ground levelled; library/models/riverCamp.json, the river patrols in
 * the Fantasy world's file).
 */
export const GREAT_FOREST = { origin: [84, 0.5, 92], size: [96, 44, 76], h: 0.5 };
export const GREAT_LAND = { river: { z: 148, amp: 3, k: 0.07, half: 3 }, rise: { z0: 140, z1: 95, hgt: 10 }, peaks: [{ c: [164, 104], r: 14, hgt: 23 }, { c: [138, 100], r: 10, hgt: 12 }], camp: { c: [160, 134.5], rx: 7, rz: 4, level: 1.5 } };
/**
 * The sea colossus off the great forest's west coast: a headland runs out from that coast into
 * the open sea to the west (the swell rolls in from there), a sunken spur of the land runs on
 * from its point under the water, and on its end, about 95 m out, a rock with the colossus on it
 * (library/models/seaColossus.json), a causeway out to it along the spur, awash. Its place: the headland's
 * point, the spur, the rock (a coarse grid: most of it is sea). The place's frame puts the sea's
 * level half a voxel up (9.25 m over its floor), so that the causeway's top, a quarter metre
 * under the still sea, and the landing, a quarter metre over it, are whole voxels.
 *  axis: the spur's line (world z); shore: where the point's beach meets the sea (world x);
 *  statue: its centre (world x, z); bed: the sea's depth round the rock (m); rock: its radius
 *  (m); landing: where the causeway reaches the rock (world x).
 */
export const COLOSSUS = { origin: [-40, SEA_Y - 9.25, 113], size: [124, 44, 34], h: 0.5 };
/**
 * The frigate's anchorage: the deep bay south-west of the village (over 8.7 m of water under her, to 17 m over a muddy
 * floor, sheltered by the village's coast to the north and the great forest's to the south-east),
 * the ship riding head to the east, towards the village. FRIGATE_AT: its midships (world x, z);
 * the place round it (its hull, the boat alongside), the sea's level 5.75 m over its floor (her
 * keel 5.35 m under the waterline, over the place's floor layer).
 */
export const FRIGATE_AT = [39, 94];
export const FRIGATE = { origin: [14, SEA_Y - 5.75, 70], size: [53, 15, 31], h: 0.25 };
/**
 * The docks and the shipyard (models/docksLayout.js, src/world/transport/sea/shipyard.js): a stone quay built out over
 * the shoal north of the frigate's berth, its south face (z1) the berth's wall, her starboard side
 * 2.4 m off it (the brow from the quay up to her entry port); behind the quay's apron the yard: a
 * slip with a hull on the stocks (launched west, into the deep), a sawpit (`pit`: sunk in the
 * ground), timber, a steam box, a rope walk, a forge, a workshop. `road`: the way from the village
 * square down to it, on a causeway (`neck`: its half width on top, and the bank's run down to the
 * shoal). In the frigate's place (its window of the land: the quay is ground you walk on).
 */
export const DOCKS = {
  x0: 15, x1: 66, z0: 71, z1: 86, level: 1.25,
  pit: { x0: 43, x1: 48, z0: 72.6, z1: 74.2, depth: 1.0 },
  road: [[73.9, 56.4], [73.9, 65], [71.5, 70], [68, 75.5], [66.3, 79.5], [62, 80.5], [41, 80.5]],
  neck: { half: 2.2, bank: 2.5 },
};
export const COLOSSUS_SITE = { axis: 130, shore: 70, statue: [-24, 130], bed: 7.5, rock: 9.5, landing: -10.5 };
export const riverZ = (x) => GREAT_LAND.river.z + GREAT_LAND.river.amp * Math.sin(x * GREAT_LAND.river.k);
// (where the smithy and the forest stand on the level ground: their floors a voxel up from their origin)
SMITHY.origin[1] = SEA_Y + PLAZA.level - SMITHY.h;
FOREST.origin[1] = SEA_Y + VALLEY.level - FOREST.h;

/** Roads and paths (polylines, world x, z; half their width). */
export const ROADS = [
  // from the harbour village west into the old island: past the house and the campfire to the church
  { half: 1.3, pts: [[96, 60], [82, 57], [70, 56], [60, 54], [50, 53.5], [40, 52], [31, 48]] },
  // a branch up to the foot of the volcano
  { half: 1.0, pts: [[60, 54], [57, 46], [56, 36], [54, 27]] },
  // the smithy's yard off the square
  { half: 1.1, pts: [[82, 57], [82, 47]] },
  // east from the square, round the castle hill's west flank, up onto its spur from the north and
  // along the cherry avenue to the drawbridge over the ditch (the gate faces north)
  { half: 1.3, pts: [[96, 60], [104, 55], [108, 47], [107.5, 38], [108, 30], [110.5, 22], [115, 17], [120, 13], [124, 11], [128, 11.5], [128, 20.8]] },
  // from the square along the valley to the forest
  { half: 1.0, pts: [[96, 60], [106, 64], [114, 66], [121, 66]] },
  // from the square's west end down to the docks and along the quay (DOCKS.road)
  { half: 1.0, pts: DOCKS.road },
  // a steep path from the castle's back down into the valley
  { half: 0.9, pts: [[134, 52], [132, 57], [131, 61]] },
  // from the forest's east edge round the mountain's southern flank and up to the temple on its summit
  { half: 0.9, pts: [[136, 66], [143, 69.5], [150, 71.5], [157, 70.5], [161.5, 67.5], [160, 64.5], [156, 63]] },
];
const LOBES = [
  { c: [92, 36], rx: 50, rz: 40 },
  { c: [128, 62], rx: 34, rz: 34 },
  { c: [158, 59], rx: 17, rz: 16 }, // (the temple's mountain)
  { c: [132, 125], rx: 52, rz: 38 }, // (the great forest, south of the ridge)
  { c: [132, 163], rx: 52, rz: 13 }, // (its river's south bank: low rainforest down to the sea)
];
const HILLS = [
  { c: [100, 9], r: 11, hgt: 9 }, // the north coast's hills
  { c: [78, 10], r: 8, hgt: 6 },
  { c: [116, 16], r: 7, hgt: 5 },
];
// the ridge along the south coast, south of the valley
const RIDGE = { a: [104, 82], b: [152, 76], r: 5.5, hgt: 7.5 };
// the canal of the old island runs on into a basin (sea water) just east of it
const BASIN = { c: [74, 27], rx: 6, rz: 4.5 };

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const segDist = (x, z, a, b) => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
const boxDist = (x, z, b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
/** Level the ground at `level` inside, blending back over `edge` metres. */
const flatten = (y, d, level, edge) => (d <= 0 ? level : d >= edge ? y : level + (y - level) * smooth(d / edge));

/**
 * The colossus's headland, its spur and the sea round its rock (world x, z), over the land as it
 * was (y): the point a low tongue of land with a beach at its tip (a gentle slope, sand from the
 * sea up to half a metre), grass rising inland; the spur under the sea from the beach's foot out
 * to the rock, its back sinking to the bed round the rock and falling away either side; past the
 * rock the floor falls away to the deep. It only raises the ground (the deep either side is left).
 */
function colossusGround(x, z, y) {
  const S = COLOSSUS_SITE;
  if (x < -90 || x > 100 || z < 90 || z > 170) return y;
  const q = Math.abs(z - S.axis); // (off the spur's line)
  const s = x - S.shore; // (inland of the beach's waterline +, out to sea -)
  const point = s < -12 ? -Infinity : (s < 6 ? 0.06 * s : 0.36 + 0.12 * (s - 6)) - Math.max(0, q - 6) ** 2 * 0.05;
  const out = -s;
  const back = Math.max(-S.bed, out < 10 ? -0.06 * out : -0.6 - (out - 10) * 0.085);
  const past = Math.max(0, S.statue[0] - 12 - x) * 0.6;
  const spur = back - (q / 16) ** 2 * 3 - past;
  return Math.max(y, Math.min(2.4, s > 0 ? point : Math.max(point, spur)));
}

/**
 * The castle's approach over the land as it was (y): the spur's top (level, then falling north),
 * its sides falling away as the hill's do; the ditch cut across it (and the hill's edge) in front
 * of the gate, its floor level, its sides upright (lined: library/models/castleCourt.json).
 */
export function castleApproach(x, z, y) {
  const A = CASTLE_APPROACH;
  if (z < A.z0 - 12 || z > A.z1 + 2 || Math.abs(x - A.x) > A.half + 16) return y;
  const top = A.level - Math.max(0, A.flatFrom - z) * A.grade;
  const dz = Math.max(0, A.z0 - z, z - A.z1);
  const d = Math.max(0, Math.abs(x - A.x) - A.half);
  y = Math.max(y, top - (d ** 1.35 + dz ** 1.35) * 0.95);
  const D = A.ditch;
  if (z > D.z0 && z < D.z1 && Math.abs(x - A.x) < D.half) y = Math.min(y, A.level - D.depth);
  return y;
}

/** The land beyond the old island: height above the sea (world x, z). */
function extension(x, z) {
  // (the castle's approach over all of it: its spur stands out to the coast, a headland)
  return docksGround(x, z, colossusGround(x, z, castleApproach(x, z, landBeyond(x, z))));
}
/**
 * The docks (DOCKS) over the land as it was (y): the quay and the yard level ground with upright
 * sides (walls: drawn, render/docks.js), the sawpit sunk in it, and the causeway from the village's
 * shore out to it (level on top, a bank down to the shoal either side). It only raises the ground
 * (but for the pit).
 */
function docksGround(x, z, y) {
  const D = DOCKS;
  if (x < D.x0 || x > 80 || z < 60 || z > D.z1) return y;
  let d = Infinity;
  for (let k = 2; k < 5; k++) d = Math.min(d, segDist(x, z, D.road[k - 1], D.road[k]));
  d -= D.neck.half;
  if (d < D.neck.bank) y = Math.max(y, flatten(y, d, D.level, D.neck.bank));
  if (x <= D.x1 && z >= D.z0) {
    const P = D.pit;
    y = x > P.x0 && x < P.x1 && z > P.z0 && z < P.z1 ? D.level - P.depth : Math.max(y, D.level);
  }
  return y;
}
function landBeyond(x, z) {
  let r = Infinity;
  for (const L of LOBES) r = Math.min(r, Math.hypot((x - L.c[0]) / L.rx, (z - L.c[1]) / L.rz));
  r *= 1 + 0.05 * Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17) + 0.03 * Math.sin(z * 0.43 - x * 0.11);
  if (r > 1.25) return -1.6 - (r - 1.25) * 30; // off the coast: the sea floor falls away
  const land = smooth((0.97 - r) / 0.2);
  let y = 1.0 + 0.35 * Math.sin(x * 0.13) * Math.cos(z * 0.11) + 0.25 * Math.sin(x * 0.05 + z * 0.07);
  for (const H of HILLS) y += H.hgt * Math.exp(-((x - H.c[0]) ** 2 + (z - H.c[1]) ** 2) / (2 * H.r * H.r));
  y += RIDGE.hgt * Math.exp(-(segDist(x, z, RIDGE.a, RIDGE.b) ** 2) / (2 * RIDGE.r * RIDGE.r)) * (0.85 + 0.15 * Math.sin(x * 0.3));
  // the castle hill: a level top, steep flanks
  const dc = Math.hypot(x - CASTLE_HILL.c[0], z - CASTLE_HILL.c[1]);
  y = Math.max(y, dc <= CASTLE_HILL.r ? CASTLE_HILL.level : CASTLE_HILL.level - (dc - CASTLE_HILL.r) ** 1.35 * 0.95);
  // the temple's mountain: its level summit, its flanks falling away (the path winds up them)
  {
    const T = TEMPLE_MOUNT;
    const de = (Math.hypot((x - T.c[0]) / T.rx, (z - T.c[1]) / T.rz) - 1) * Math.min(T.rx, T.rz);
    y = Math.max(y, de <= 0 ? T.level : T.level - de * T.slope * (1 + 0.08 * Math.sin(x * 0.7 + z * 0.4)));
  }
  // the valley floor under the forest (and the valley running west from it to the square)
  const fb = { x0: FOREST.origin[0], x1: FOREST.origin[0] + FOREST.size[0], z0: FOREST.origin[2], z1: FOREST.origin[2] + FOREST.size[2] };
  const dv = Math.min(boxDist(x, z, fb), segDist(x, z, [100, 64], [fb.x0, 66]) - 2.5);
  y = flatten(y, dv, VALLEY.level, 6);
  // the village square and the smithy's yard
  y = flatten(y, boxDist(x, z, PLAZA), PLAZA.level, 5);
  // the great forest's land south of the ridge: its river, the rise north, the peaks
  {
    const G = GREAT_LAND;
    const wf = smooth((z - 86) / 10);
    if (wf > 0) {
      const t = smooth((G.rise.z0 - z) / (G.rise.z0 - G.rise.z1));
      let g = 1.2 + G.rise.hgt * t + 0.5 * Math.sin(x * 0.19) * Math.cos(z * 0.23) + 0.3 * Math.sin(x * 0.41 + z * 0.37);
      for (const P of G.peaks) g += P.hgt * Math.exp(-((x - P.c[0]) ** 2 + (z - P.c[1]) ** 2) / (2 * P.r * P.r));
      // the patrol base on the north bank: its ground levelled
      const C = G.camp;
      g = flatten(g, (Math.hypot((x - C.c[0]) / C.rx, (z - C.c[1]) / C.rz) - 1) * Math.min(C.rx, C.rz), C.level, 4);
      const dr = Math.abs(z - riverZ(x)) - G.river.half;
      if (dr < 5) g = dr <= 0 ? -1.0 : -1.0 + (g + 1.0) * smooth(dr / 5);
      y = y * (1 - wf) + Math.max(dr <= 0 ? -1 : y * 0.3, g) * wf;
    }
  }
  y = -1.6 + land * (y + 1.6);
  // the basin at the canal's end
  const db = Math.hypot((x - BASIN.c[0]) / BASIN.rx, (z - BASIN.c[1]) / BASIN.rz);
  const cz = canalZ(x);
  const dch = x < BASIN.c[0] && x > CORE.origin[0] + CORE.size[0] - 4 ? Math.abs(z - cz) : Infinity;
  if (db < 1.4 || dch < 2.4) y = Math.min(y, db < 1 || dch < 1.4 ? -0.8 : -0.8 + Math.min((db - 1) / 0.4, (dch - 1.4) / 1.0) * (y + 0.8));
  return y;
}
// (the old island's canal, in the world frame: models/island.js)
function canalZ(x) {
  const D = CORE_ISLAND.depth / 2;
  const lx = x - CORE.centre[0];
  return CORE.centre[1] - D * 0.05 + Math.sin(lx * 0.35) * D * 0.08;
}

/** Whether a spot (world x, z) is on a road or path. */
export function onRoad(x, z) {
  for (const R of ROADS) for (let k = 1; k < R.pts.length; k++) if (segDist(x, z, R.pts[k - 1], R.pts[k]) < R.half) return true;
  return false;
}

// the old island's ground (its own height field, with the waterfall), for drawing it round the other places
let core = null;
function coreHeight(x, z) {
  // (the island model's defaults under the scenario's params, as the voxelizer resolves them)
  core ??= islandTerrain({ ...Object.fromEntries(Object.entries(island.params).map(([k, s]) => [k, s.value])), ...CORE_ISLAND }, CORE.h);
  // (its frame: x, z from its centre, y up from a voxel over the zone's floor; its sea at seaLevel)
  return core.height(x - CORE.origin[0] - CORE.centre[0], z - CORE.origin[2] - CORE.centre[1]) - CORE_ISLAND.seaLevel;
}

/** The whole land: height above the sea (world x, z): the old island in its zone, the extension beyond. */
export function dragonIsleHeight(x, z) {
  const [x0, , z0] = CORE.origin;
  if (x >= x0 && x <= x0 + CORE.size[0] && z >= z0 && z <= z0 + CORE.size[2]) return coreHeight(x, z);
  return extension(x, z);
}

/**
 * The lands a place can be part of (models/island.js `land`, fantasyLand): their functions lay the places' voxels. The
 * sea, the frigate and the voyages sample the land's heightmap instead (src/files/landMaps.js; made from `drawn` by
 * tools/authoring/landMaps.mjs: run it after changing this land's ground, FEAT-205 (c)).
 */
export const LANDS = {
  dragonIsle: { height: extension, road: onRoad, drawn: dragonIsleHeight, paved: (x, z) => docksPaved(x - DOCKS.x0, z - DOCKS.z1) },
};

/**
 * A window of a land, as ground: the place's share of it, in voxels (columns from its surface
 * down, a shell of them). Grass on soil, sand on the shore, rock on the steep and high ground,
 * gravel on the roads. Put it at (h/2, h/2) in its place with wx/wz/wy the world position of that
 * point a voxel up (scenario helpers: the Fantasy world's file); it covers width × depth from there.
 */
export const fantasyLand = {
  label: 'Land (a window of a larger land: the dragon isle)',
  params: {
    land: { value: 'dragonIsle', options: ['dragonIsle'], label: 'Land' },
    wx: { value: 80, min: -2000, max: 2000, step: 0.1, label: 'World X of its origin (m)' },
    wy: { value: 3, min: -100, max: 2000, step: 0.05, label: 'World Y of its origin (m)' },
    wz: { value: 50, min: -2000, max: 2000, step: 0.1, label: 'World Z of its origin (m)' },
    width: { value: 20, min: 2, max: 200, step: 0.5, label: 'Width (m)' },
    depth: { value: 20, min: 2, max: 200, step: 0.5, label: 'Depth (m)' },
    grass: { value: true, label: 'Grass on the soil' },
    shell: { value: 1.2, min: 0.3, max: 5, step: 0.1, label: 'Ground under the surface (m)' },
  },
  build(p, { h }) {
    const L = LANDS[p.land] ?? LANDS.dragonIsle;
    const nx = Math.max(1, Math.round(p.width / h));
    const nz = Math.max(1, Math.round(p.depth / h));
    const N = nx * nz;
    const x0 = -h / 2;
    const z0 = -h / 2;
    const sea = SEA_Y - p.wy; // (its frame)
    const q = (v) => Math.round(v / h) * h;
    const top = new Float32Array(N);
    const kind = new Uint8Array(N); // 0 grass, 1 soil, 2 sand, 3 rock, 4 road
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const x = p.wx + x0 + (i + 0.5) * h;
        const z = p.wz + z0 + (k + 0.5) * h;
        const y = L.drawn(x, z);
        const c = i + nx * k;
        top[c] = Math.max(0, q(SEA_Y + y - p.wy));
        const slope = Math.max(Math.abs(L.drawn(x + 1, z) - L.drawn(x - 1, z)), Math.abs(L.drawn(x, z + 1) - L.drawn(x, z - 1))) / 2;
        // (built ground first: a quay's flagstones to its very edge, a yard's trodden earth)
        const paved = L.paved ? L.paved(x, z) : 0;
        kind[c] = paved === 1 ? 5 : y < 0.45 ? 2 : paved === 2 ? 4 : slope > 1.1 || y > 10.5 ? 3 : L.road(x, z) ? 4 : p.grass ? 0 : 1;
      }
    const layers = new Map();
    const SPEC = [
      { material: 'grass', moisture: 0.2, color: [0.32, 0.42, 0.2], anchored: true },
      { material: 'soil', anchored: true },
      { material: 'beachSand', color: [0.78, 0.7, 0.5], anchored: true },
      { material: 'hillRock', color: [0.37, 0.35, 0.32], anchored: true },
      { material: 'quarrySand', color: [0.52, 0.46, 0.35], anchored: true },
      // (a quay's top and its fill: not rock to a ship's keel, src/ai/commanders/naval.js: a quay she touches does not wreck her)
      { material: 'quarrySand', color: [0.5, 0.48, 0.44], anchored: true },
    ];
    const put = (key, spec, c, lo, hi) => {
      if (!(hi > lo)) return;
      let Ly = layers.get(key);
      if (!Ly) layers.set(key, (Ly = { shape: 'columns', x0, z0, cell: h, nx, nz, lo: new Float32Array(N), hi: new Float32Array(N), variation: 0.06, ...spec }));
      Ly.lo[c] = lo;
      Ly.hi[c] = hi;
    };
    const shell = Math.max(p.shell, 2 * h);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = i + nx * k;
        const y = top[c];
        const nb = Math.min(i > 0 ? top[c - 1] : y, i < nx - 1 ? top[c + 1] : y, k > 0 ? top[c - nx] : y, k < nz - 1 ? top[c + nx] : y);
        // (from a voxel under its origin: the place's floor layer)
        const bottom = Math.max(-h, Math.min(y - shell, nb - h));
        if (kind[c] === 0) {
          put('soil-turf', { material: 'soil', color: [0.3, 0.24, 0.16], anchored: true }, c, bottom, y - h);
          put('grass', SPEC[0], c, y - h, y);
        } else put(`k${kind[c]}`, SPEC[kind[c]], c, bottom, y);
      }
    return { prims: [...layers.values()], sea: { level: sea, box: [0, 0, 0, 0] } };
  },
};

/**
 * A signpost at a road's end: walk up to it and press E to go along the road to another place
 * (a portal); coming back from there you arrive here at `arrive` (its frame).
 */
export const signpost = {
  label: 'Signpost (a road to another place)',
  params: {
    to: { value: '', label: 'Place the road goes to' },
    label: { value: 'Road', label: 'What it says (its hint)' },
    arriveX: { value: 1.5, min: -10, max: 10, step: 0.1, label: 'Coming back: arrive here, X (m)' },
    arriveZ: { value: 0, min: -10, max: 10, step: 0.1, label: 'Coming back: arrive here, Z (m)' },
    arriveYaw: { value: 0, min: -180, max: 180, step: 5, label: 'Coming back: facing (degrees)' },
  },
  build(p, { h }) {
    const wood = { material: 'wood', color: [0.42, 0.3, 0.18], anchored: true };
    const prims = [
      { shape: 'box', min: [-0.06, 0, -0.06], max: [0.06, 2.1, 0.06], ...wood },
      { shape: 'box', min: [-0.05, 1.6, -0.45], max: [0.05, 1.95, 0.45], material: 'wood', color: [0.62, 0.48, 0.3], anchored: true },
    ];
    return {
      prims,
      portals: p.to ? [{ p: [0, 0, 0], r: Math.max(0.9, h * 3), to: p.to, label: p.label, kind: 'road', arrive: { p: [p.arriveX, 0, p.arriveZ], yaw: (p.arriveYaw * Math.PI) / 180 } }] : [],
    };
  },
};

/**
 * A wooden landing stage running out from the shore along +z, a rowing boat moored at its end
 * (models/rowBoat.js; E: it takes you to `boatTo`), and where you come ashore: on it, at its
 * landward end (the place's walk-in start). sea: the sea's level in its frame.
 */
export const landingStage = {
  label: 'Landing stage with a boat',
  params: {
    length: { value: 8, min: 3, max: 20, step: 0.5, label: 'Length (m)' },
    sea: { value: 2.4, min: -5, max: 10, step: 0.05, label: "The sea's level (its frame, m)" },
    boatTo: { value: '', label: 'Place the boat takes you to' },
    boatLabel: { value: 'Boat', label: 'What the boat is (its hint)' },
    seed: { value: 3, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p, { h }) {
    const ph = p.sea + 0.6;
    const L = p.length;
    const prims = [
      { shape: 'box', min: [-0.8, ph - 0.12, 0], max: [0.8, ph, L], material: 'wood', density: 0.3, color: [0.5, 0.38, 0.24], anchored: true, hidden: true },
      ...Array.from({ length: Math.floor(L / 2) + 1 }, (_, k) => Math.min(L - 0.2, k * 2 + 0.3)).flatMap((z) => [
        { shape: 'cylinder', a: [-0.7, -1.5, z], b: [-0.7, ph, z], r: 0.1, material: 'wood', anchored: true, hidden: true },
        { shape: 'cylinder', a: [0.7, -1.5, z], b: [0.7, ph, z], r: 0.1, material: 'wood', anchored: true, hidden: true },
      ]),
    ];
    const portals = [];
    let floats = [];
    if (p.boatTo) {
      // (moored across the stage's end, its bow to +x: you step in from the end of the stage)
      const b = placeRowBoat({ goesTo: p.boatTo, label: p.boatLabel, hullColor: '#2f6b4f', stripeColor: '#e8d8a0', seed: p.seed, arriveX: 0, arriveY: ph - p.sea, arriveZ: -1.9, mooredAft: true }, [0, p.sea, L + 1.6], h, 0); // (at the stage's end, fore and aft: FEAT-277)
      prims.push(...b.prims);
      floats = b.floats;
      portals.push(...b.portals);
    }
    // (drawn as a modelled stage over its voxels: planks, piles with weed and barnacles, mooring
    // posts, rope, a net: render/villageProps.js)
    const props = [{ type: 'village', kind: 'landing', params: { length: L, ph, sea: p.sea, seed: p.seed }, p: [0, 0, 0] }];
    return { prims, portals, floats, props, spawn: { p: [0, ph, 1.2], yaw: -Math.PI / 2 } };
  },
};
