import { RIVER, ridgeRise, bedRise, CROSSING, STATION, TRACK } from '../../../src/world/transport/rail/plan.js';
import { COAST, SEA_Y, LAND, HARBOUR, HIGHWAY, CITY, RAILWAY, CITY2, QUAY_Z, CITY_SHORE, ROAD_Z, HW, CROSS, SLIP, K, YARD, BLOCKS, CRANE_RAILS, GATE_X, ROAD_BAND, TRACKS, TRACK_END, CITY_RAMP } from '../../../src/files/coastFile.js';
// (the coast's numbers are its file's, read by every reader from src/files/coastFile.js; here for the tool's callers too)
export * from '../../../src/files/coastFile.js';

/**
 * The coast of the Port city world as the authoring tool's (FEAT-488, WP-AUDITPORT3: models/portCoast.js until round 460;
 * the engine reads none of it: its places' ground the baked terrains in the scene, the sea-only coast the model file
 * public/library/models/portLand.json, the land drawn round the places the heightmap public/library/lands/portCoast.land.json
 * made from drawnHeight here by tools/authoring/landMaps.mjs, its numbers src/files/coastFile.js). Kept here to remake
 * those: tools/authoring/makePortFiles.mjs terrain (a place's ground baked again from coastLand, the voxel coast) and
 * tools/authoring/landMaps.mjs portCoast (the heightmap).
 *
 * The coast of the Port city world (the Port city's file): a flat polder coast, the sea to the south.
 * Three places side by side along it, west to east (world frame: metres, x east, z south, y up):
 *
 *   z ↓  x →   0            240                               640                    940
 *   -110                                                       ┌──────────────────────┐
 *     0     ┌──────────────┐                                   │                      │
 *           │ rail spur    │      ┌────── highway ──────────┐  │        city          │
 *           │ yard: stacks │ gate ══════════╪════════════════════ entry (x 0, z 150)   │
 *           │ quay, cranes │      └────── (crossroad) ───────┘  │      (its frame)     │
 *   100     └──quay wall───┘  the coast runs south-east          │                      │
 *            ship moored      to the city's waterfront           └────── waterfront ────┘ 190
 *
 *  - the harbour (PLAN2 J, after Antwerp's Deurganckdok): a straight quay along deep water at
 *    z 100, the ship-to-shore cranes on their rails on the apron, the container yard behind it
 *    (blocks of stacks worked by straddle carriers), the rail spur along its back, the gate in
 *    the east where the access road leaves for the highway;
 *  - the highway: a dual carriageway from the harbour's gate to the city's west edge, level with
 *    the polder all the way (a metre's voxel: a car does not climb its steps), a diamond
 *    interchange half way: a crossroad on a bridge over it (its embankments steep, scenery), the
 *    slip roads leaving and joining the carriageways and meeting it where it is down at the
 *    land's level again;
 *  - the city: a place for the city (src/world/gen/city/cityPlace.js builds what is in it), its ground at
 *    the land's level, its waterfront in the south.
 *
 * One surface function for all of it (portSurface: the ground's height above the sea and what it
 * is), which the places' voxels are made of (coastLand, baked into their terrains) and the land drawn round them is
 * (LANDS.portCoast, sampled into the heightmap world/gen/terrain/archipelago.js draws), so the ground runs on past a
 * place's edge.
 *
 * Its numbers are the Port city's coast file's (public/examples/scenes/portCity/coast.json: the levels, the places'
 * frames, the quay, the yard, the spur, the highway, the ramp, the kinds of ground and their materials).
 */

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

/** The slip roads' axis (|v| m off the highway's) at u, or null where there are none. */
export function slipAxis(u) {
  if (u < SLIP.u0 || u > SLIP.u1) return null;
  if (u < SLIP.out0 || u > SLIP.in1) return SLIP.near;
  if (u < SLIP.out1) return lerp(SLIP.near, SLIP.out, (u - SLIP.out0) / (SLIP.out1 - SLIP.out0));
  if (u > SLIP.in0) return lerp(SLIP.out, SLIP.near, (u - SLIP.in0) / (SLIP.in1 - SLIP.in0));
  return SLIP.out;
}
/** The crossroad's height over the land at |v| off the highway's axis (on its embankments, on its bridge). */
export function crossRise(a) {
  if (a >= CROSS.ramp1) return 0;
  if (a <= CROSS.ramp0) return HW.bridge;
  return HW.bridge * ((CROSS.ramp1 - a) / (CROSS.ramp1 - CROSS.ramp0));
}

/** The coast (world): land north of it. */
export function coastZ(x) {
  return x < 245 ? QUAY_Z : x > 600 ? CITY.origin[2] + CITY_SHORE : lerp(QUAY_Z, CITY.origin[2] + CITY_SHORE, smooth((x - 245) / 355));
}
const inBox = (P, x, z) => x >= P.origin[0] && x < P.origin[0] + P.size[0] && z >= P.origin[2] && z < P.origin[2] + P.size[2];

function harbourSurface(x, z) {
  if (z >= QUAY_Z) return { y: -14, kind: K.water };
  // the access road from the yard's middle lane out through the gate, east to the highway
  if (x >= 182 && z >= ROAD_BAND[0] && z <= ROAD_BAND[1]) {
    const lines = x >= GATE_X + 8 && (Math.abs(z - ROAD_Z) < 0.5 || Math.abs(Math.abs(z - ROAD_Z) - 6.2) < 0.5);
    return { y: LAND, kind: lines && x % 9 < 4 ? K.white : Math.abs(z - ROAD_Z) <= 0.6 && x >= GATE_X + 8 ? K.yellow : K.asphalt };
  }
  // the apron: the cranes' rails, a yellow line along the quay's edge
  if (z >= 66) {
    if (CRANE_RAILS.some((r) => Math.abs(z - r - 0.5) < 0.5)) return { y: LAND, kind: K.rail };
    if (Math.abs(z - 93.5) < 0.5) return { y: LAND, kind: K.yellow };
    return { y: LAND, kind: K.quay };
  }
  // the rail spur: ballast, the rails flush in it
  if (z < 13 && x < TRACK_END + 4) {
    for (const t of TRACKS) {
      if (Math.abs(z - t) < 2) return { y: LAND, kind: Math.abs(z - (t - 0.75)) < 0.5 || Math.abs(z - (t + 0.75)) < 0.5 ? K.rail : K.ballast };
    }
  }
  // the yard: its middle lane between the rows of blocks (yellow edge lines), the blocks' slots
  if (z >= YARD.laneZ[0] && z < YARD.laneZ[1]) return { y: LAND, kind: Math.abs(z - YARD.laneZ[0] - 0.5) < 0.5 || Math.abs(z - YARD.laneZ[1] + 0.5) < 0.5 ? K.yellow : K.yard };
  for (const B of BLOCKS) if (x >= B.x0 - 1 && x < B.x1 + 1 && z >= B.z0 - 1 && z < B.z1 + 1) return { y: LAND, kind: x < B.x0 || x >= B.x1 || z < B.z0 || z >= B.z1 ? K.yellow : K.yard };
  return { y: LAND, kind: K.yard };
}

/*
 * The way up from the highway to the city (CITY_RAMP; its streets a metre over the land: the railway's stations are
 * laid by that level, src/world/transport/rail/line.js; PLAN3 FU): the highway's last metres (from u1 on, its frame) a voxel
 * higher, level with the city's edge, driven up as the slope it is (sim/cars.js smoothGround); walked up a ramp
 * of shallow steps before them (u0 to u1: walk boxes, sim/walkBodies.js; the voxels' metre is no step).
 */

function highwaySurface(x, z) {
  const s = highwayGround(x, z);
  return x - HIGHWAY.origin[0] >= CITY_RAMP.u1 ? { ...s, y: s.y + CITY_RAMP.rise } : s;
}

/**
 * The ramp's walk boxes for a window of the coast (world: x0, z0 its corner, w × d), in the window's frame
 * (world less wx, wy, wz): a step every (u1 − u0) / steps m, each rise / steps higher, across the highway's width.
 */
export function cityRampBoxes(p) {
  const R = CITY_RAMP;
  const xa = HIGHWAY.origin[0] + R.u0, xb = HIGHWAY.origin[0] + R.u1;
  const za = Math.max(HIGHWAY.origin[2], p.wz - p.h / 2), zb = Math.min(HIGHWAY.origin[2] + HIGHWAY.size[2], p.wz - p.h / 2 + p.depth);
  if (xb <= p.wx - p.h / 2 || xa >= p.wx - p.h / 2 + p.width || zb <= za) return [];
  const y0 = SEA_Y + LAND - p.wy;
  const dx = (xb - xa) / R.steps;
  const boxes = [];
  for (let k = 0; k < R.steps; k++) boxes.push({ min: [xa + k * dx - p.wx, y0 - 0.5, za - p.wz], max: [xa + (k + 1) * dx - p.wx, y0 + (R.rise * (k + 1)) / R.steps, zb - p.wz], kind: 'floor' });
  return boxes;
}

function highwayGround(x, z) {
  const u = x - HIGHWAY.origin[0];
  const v = z - ROAD_Z;
  const a = Math.abs(v);
  const cross = u >= CROSS.u0 && u < CROSS.u1;
  // the carriageways: the median (its barrier an object), the edge lines, the lanes' dashes
  if (a <= HW.half) {
    if (a < HW.median) return { y: LAND, kind: K.quay };
    const e1 = HW.edge; // inner edge line
    const e2 = e1 + 2 * HW.lane; // outer edge line
    const mid = e1 + HW.lane;
    if (Math.abs(a - e1) < 0.5 || Math.abs(a - e2) < 0.5) return { y: LAND, kind: K.white };
    if (Math.abs(a - mid) < 0.5 && ((u % 12) + 12) % 12 < 4) return { y: LAND, kind: K.white };
    return { y: LAND, kind: K.asphalt };
  }
  // the crossroad on its embankments (under the bridge's ends), at the land's level beyond them
  if (cross) {
    const r = crossRise(a);
    return { y: LAND + r, kind: r > 0 ? (Math.abs(u - CROSS.u0) < 1 || Math.abs(u - CROSS.u1 + 1) < 1 ? K.wall : K.asphalt) : Math.abs(u - (CROSS.u0 + CROSS.u1) / 2) < 0.5 && a % 8 < 3 ? K.white : K.asphalt };
  }
  // the slip roads either side, an edge line along their outer side
  const s = slipAxis(u);
  if (s !== null && Math.abs(a - s) <= HW.slip / 2) return { y: LAND, kind: Math.abs(a - s - HW.slip / 2 + 0.75) < 0.5 ? K.white : K.asphalt };
  // the verges: grass
  return { y: LAND, kind: K.grass };
}

// (the city's ground: its own layer, the voxelizer's ground: the Port city's file)
function citySurface() {
  return { y: LAND, kind: K.soil };
}

/**
 * The railway's ground (world x, z): the polder with the river across it and the low ridge, the
 * line's bed through it (src/world/transport/rail/plan.js): on the land, up on its embankment to the bridge over
 * the river and down again (its sides at 1 : 1.5, grass), through the ridge in a cutting; the
 * lane across it at the level crossing. The bed's top (ballast) is the rails' less 0.2 m, a little
 * under it where it is not on whole metres (the voxels; the ballast drawn over them: render/rail.js).
 */
const LINE_Z = () => CITY.origin[2] + (STATION.zA + STATION.zB) / 2;
const BED_HALF = TRACK.spacing / 2 + 2.6;
function railwaySurface(x, z) {
  const u = x - RAILWAY.origin[0];
  const a = Math.abs(z - LINE_Z());
  const ground = polder(x, z);
  if (ground.kind === K.water) return ground;
  // the lane: across the line at the level crossing, at the land's level
  const lane = Math.abs(u - CROSSING.u) <= CROSSING.width / 2;
  if (lane && a > BED_HALF) return { y: LAND, kind: Math.abs(u - CROSSING.u) > CROSSING.width / 2 - 0.6 ? K.white : K.asphalt };
  const bed = LAND + bedRise(u);
  const q = Math.floor(bed); // (the voxels' top under the bed: whole metres, under the ballast)
  if (a <= BED_HALF) return { y: lane ? LAND : q, kind: lane ? K.asphalt : K.ballast };
  const slope = (a - BED_HALF) / 1.5;
  if (ground.y < bed) return { y: Math.max(ground.y, q - slope), kind: K.grass };
  return { y: Math.min(ground.y, bed + slope), kind: K.grass };
}
/** The river's channel (its middle, world x) and the polder round it with the ridge. */
const RIVER_X = () => RAILWAY.origin[0] + (RIVER.u0 + RIVER.u1) / 2;
function polder(x, z) {
  if (Math.abs(x - RIVER_X()) < (RIVER.u1 - RIVER.u0) / 2 && z < coastZ(x)) return { y: RIVER.bed, kind: K.water };
  return { y: LAND + ridgeRise(x - RAILWAY.origin[0]), kind: K.grass };
}

/** The ground (world x, z): its height above the sea, and what it is (K). */
export function portSurface(x, z) {
  if (inBox(HARBOUR, x, z)) return harbourSurface(x, z);
  if (inBox(HIGHWAY, x, z)) return highwaySurface(x, z);
  if (inBox(CITY, x, z) || inBox(CITY2, x, z)) return citySurface(x, z);
  if (inBox(RAILWAY, x, z)) return railwaySurface(x, z);
  return { y: drawnHeight(x, z), kind: K.grass };
}

/** The land as drawn round the places (outside them): flat polder (the river and the ridge east of the city), the coast's bank, the sea floor. */
export function drawnHeight(x, z) {
  const d = Math.max(z - coastZ(x), -260 - x, x - 1990, -700 - z);
  if (d <= 0) {
    return polder(x, z).y;
  }
  return d < 6 ? LAND - (d / 6) * 18 : -14 - Math.min(40, (d - 6) * 0.08);
}

/**
 * The lands drawn by their functions, made heightmaps by tools/authoring/landMaps.mjs (src/files/landMaps.js reads them:
 * world/gen/terrain/archipelago.js draws them round the place you are in): the Port city's coast.
 */
export const LANDS = {};
LANDS.portCoast = { height: drawnHeight, road: () => false, drawn: (x, z) => portSurface(x, z).y };

const MAT = Object.fromEntries(Object.entries(COAST.materials).map(([k, m]) => [K[k], m]));

/**
 * The voxel coast (the portLand model before round 460, which is now the sea only: public/library/models/portLand.json):
 * the authoring tool's, for makePortFiles.mjs terrain (it stands in for MODELS.portLand while a place is baked: withCoastLand)
 * and the bake's test (test/coastBake.test.js). A window of the port's coast, as ground: a place's share of it in voxels (columns from the
 * surface down, a shell of them; down to the place's floor along a quay or a retaining wall).
 * Put it at (h/2, h/2) in its place with wx/wy/wz the world position of that point a voxel up
 * (as fantasyLand, tools/authoring/lands/dragonIsle.js); it covers width × depth from there. The water: no
 * voxels at all (deep: the sea drawn over it, render/ocean.js).
 */
export const coastLand = {
  label: 'Land (a window of the port city coast)',
  params: {
    wx: { value: 0, min: -2000, max: 2000, step: 0.1, label: 'World X of its origin (m)' },
    wy: { value: 3, min: -100, max: 2000, step: 0.05, label: 'World Y of its origin (m)' },
    wz: { value: 0, min: -2000, max: 2000, step: 0.1, label: 'World Z of its origin (m)' },
    width: { value: 40, min: 2, max: 1000, step: 0.5, label: 'Width (m)' },
    depth: { value: 40, min: 2, max: 1000, step: 0.5, label: 'Depth (m)' },
    shell: { value: 2, min: 0.3, max: 6, step: 0.1, label: 'Ground under the surface (m)' },
    seaOnly: { value: false, label: 'Only the sea (the place has its own ground layer)' },
  },
  build(p, { h }) {
    // (the sea only: the place's ground its own (a city's layer, a baked coast's terrain: src/world/gen/port/coastBake.js);
    // the ramp up to the city's level still walked on, CITY_RAMP)
    if (p.seaOnly) {
      const ramp = cityRampBoxes({ ...p, h });
      return { prims: [], sea: { level: SEA_Y - p.wy, box: [0, 0, 0, 0] }, ...(ramp.length ? { walkBodies: [{ id: 'cityRamp', boxes: ramp, origin: [0, 0, 0], yaw: 0 }] } : {}) };
    }
    const nx = Math.max(1, Math.round(p.width / h));
    const nz = Math.max(1, Math.round(p.depth / h));
    const N = nx * nz;
    const x0 = -h / 2;
    const z0 = -h / 2;
    const q = (v) => Math.round(v / h) * h;
    const top = new Float32Array(N);
    const kind = new Uint8Array(N);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const s = portSurface(p.wx + x0 + (i + 0.5) * h, p.wz + z0 + (k + 0.5) * h);
        const c = i + nx * k;
        kind[c] = s.kind;
        top[c] = s.kind === K.water ? -Infinity : Math.max(0, q(SEA_Y + s.y - p.wy));
      }
    const layers = new Map();
    const put = (kd, c, lo, hi) => {
      let L = layers.get(kd);
      if (!L) layers.set(kd, (L = { shape: 'columns', x0, z0, cell: h, nx, nz, lo: new Float32Array(N), hi: new Float32Array(N), variation: 0.05, anchored: true, ...MAT[kd] }));
      L.lo[c] = lo;
      L.hi[c] = hi;
    };
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = i + nx * k;
        const y = top[c];
        if (y === -Infinity) continue;
        const nbs = [i > 0 ? top[c - 1] : y, i < nx - 1 ? top[c + 1] : y, k > 0 ? top[c - nx] : y, k < nz - 1 ? top[c + nx] : y].map((v) => (v === -Infinity ? -h : v));
        const nb = Math.min(...nbs);
        const bottom = Math.max(-h, Math.min(y - p.shell, nb - h));
        // (over a drop of more than a metre: a retaining wall or the quay's, concrete to its foot)
        let kd = kind[c];
        if (nb < y - 1.01 && kd !== K.quay) kd = K.wall;
        if (kd === K.grass) {
          put(K.soil, c, bottom, y - h);
          put(K.grass, c, y - h, y);
        } else put(kd, c, bottom, y);
      }
    // (the way up to the city's level at the highway's end: its ramp's walk boxes, CITY_RAMP)
    const ramp = cityRampBoxes({ ...p, h });
    return { prims: [...layers.values()], sea: { level: SEA_Y - p.wy, box: [0, 0, 0, 0] }, ...(ramp.length ? { walkBodies: [{ id: 'cityRamp', boxes: ramp, origin: [0, 0, 0], yaw: 0 }] } : {}) };
  },
};

/**
 * fn run with MODELS.portLand the voxel coast (coastLand) and put back after: a place's world built on its coast's
 * voxels (unbaked, its portLand not seaOnly), as before round 460 (makePortFiles.mjs terrain, test/coastBake.test.js).
 */
export async function withCoastLand(MODELS, fn) {
  const was = MODELS.portLand;
  MODELS.portLand = coastLand;
  try {
    return await fn();
  } finally {
    MODELS.portLand = was;
  }
}
