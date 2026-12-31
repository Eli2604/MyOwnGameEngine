/**
 * What a model file of shapes adds to models/fileModel.js's hooks (FEAT-200, WP-MODELFILES5: the small props that were
 * laid in code, a kind sized by its numbers: an alarm, a boulder, a burner, the candelabra, a candle, a chair, the command
 * post, a couch, a crate, dead wood, a fence, a flood light, a gas cylinder, grass, the gun rest, a hedge, the impact lab,
 * a metal bar, the phoenix's perch, a range target, a side table, a torch head, a training dummy, a wall, the fountain, a
 * window, a wind turbine, the open sea, the office shell). Their shape is `shapes`: the hooks emit their prims (and what
 * else they make) from the placement's numbers; this module gives the hooks the engine's code they call by name.
 *
 *   SHAPE_MAKERS   `@make` makers: `parkMiller` (a seed's Park–Miller draws, the props' own: a boulder's lumps, dead
 *                  wood's splinters), `serial` (the next number of a name: the candelabra's tag, which ties its candles
 *                  to its drawing), `composeWhen` (sim/lightWhen.js: a lamp's hours), `groundPropSpec` and
 *                  `propBase` (library/models/groundProp.json, sim/groundProps.js: a pushed crate, its rig's base), `wireTopping`
 *                  (sim/wire.js: the wire along a wall's top), `parseAims` (the gun rest's aim points from its text),
 *                  `windowHalf` (sim/windowShape.js: a window's opening's half width at a height); WP-MODELFILES5B:
 *                  `gymLayout` (sim/climbGymLayout.js: the climbing gym's plan), `parseStops`
 *                  (world/transport/sea/route.js: a voyage's stops from their text); WP-MODELFILES6A (the vehicles, the
 *                  port's kinds, the docks): `tankLiters`, `powertrainOf`, `packKWh` (sim/carPhysics.js: a car's tank, powertrain
 *                  and battery from its params), `bikeOf` (sim/bikeDynamics.js BIKES: a motorcycle's or a bicycle's numbers),
 *                  `shipStowage` (world/transport/port/containers.js: a container ship's bays and rows), `numberList`
 *                  (comma separated numbers: a bridge's piers), `docksLayout`, `browSlab`, `slipRibs` (world/gen/port/docksLayout.js:
 *                  the docks' plan, the brow's slab and the hull on the stocks' ribs as voxel shapes); WP-AUDITPORT1:
 *                  `lampDir` (render/lightAim.js: a security camera's or a mirror's aim from its pan and tilt); WP-AUDITPORT5:
 *                  `placeRowBoat` (vehicles/boat/rowBoat.js: a rowing boat moored in another model's frame, the landing stage's)
 *   SHAPE_LISTS    `optionsFrom` lists: `chairKinds` (files/furniturePieces.js), `toppings` (sim/wire.js), `lampWhen` and
 *                  `lampSeasons` (sim/lightWhen.js and the alarm's), `glassTypes` and `windowFrames` (sim/windowShape.js);
 *                  WP-AUDITPORT1: `cameraKinds`, `hardenings`, `mirrorKinds` (src/files/rules/surveillance.json)
 *   SHAPE_RULES    `@rule` values: `chairKinds` (the furniture pieces' file's chair kinds), `failure`
 *                  (src/files/rules/failure.json: the sheets' thickness), `glassTypes` (sim/windowShape.js); WP-MODELFILES6A:
 *                  `carCabin` (src/files/rules/carCabin.json: the car's dashboard and seats), `containers` (the boxes' sizes,
 *                  src/files/rules/containers.json, and the lines' colours and the reefers' white: world/transport/port/containers.js)
 *   cutPrim(q)     a cut shape (`shape: 'cut'`, WP-MODELFILES5B: a hall's gables and its roof's shingles, the tavern's) as
 *                  the voxelizer's 'custom' prim; models/fileModel.js makes a model of shapes' cut prims so
 *
 * Read lazily (functions): they are asked for when a model is made, after every module has run.
 * Pure: no three.js, no DOM.
 */
import { CHAIR_KINDS } from '../files/furniturePieces.js';
import { composeWhen, SEASONS, WHEN_MODES } from '../sim/lightWhen.js';
import { PROP_RIGS, propGround, groundPropSpec } from '../sim/groundProps.js';
import { wireTopping, TOPPINGS } from '../sim/wire.js';
import { GLASS_TYPES, FRAMES, insideOutline } from '../sim/windowShape.js';
import FAILURE from '../files/rules/failure.json' with { type: 'json' };
import { gymLayout } from '../sim/climbGymLayout.js';
import { parseStops } from '../world/transport/sea/route.js';
import { tankLiters, powertrainOf, packKWh } from '../sim/carPhysics.js';
import { BIKES } from '../sim/bikeDynamics.js';
import { shipStowage, FT40, FT20, CW, CH, LINE_COLOURS, REEFER } from '../world/transport/port/containers.js';
import { docksLayout, browSlab, slipRibs } from '../world/gen/port/docksLayout.js';
import CAR_CABIN from '../files/rules/carCabin.json' with { type: 'json' };
import LAUNDRY from '../files/rules/laundry.json' with { type: 'json' };
import { garmentShape, garmentSpan } from '../sim/laundry.js';
import { footbridgeBoxes, stationFurniture, hallX } from '../world/transport/rail/station.js';
import { railLine, STATIONS, TRACK_Z, pointAt } from '../world/transport/rail/line.js';
import { STATION, BRIDGE, RIVER } from '../world/transport/rail/plan.js';
import { TRAIN, trainColliders, carPose } from '../vehicles/train/trainData.js';
import { RAIL_PLACES, RAILWAY, SEA_Y, LAND } from '../files/coastFile.js';
import { streetsLayout } from '../world/gen/city/streetsLayout.js';
import { ROADS } from '../world/gen/city/layout.js';
import { rowBoatBuild, placeRowBoat } from '../vehicles/boat/rowBoat.js';
import { HULL_MATERIALS } from '../sim/buoyancy.js';
import { lampDir } from '../render/lightAim.js';
import SURVEIL from '../files/rules/surveillance.json' with { type: 'json' };

/** A seed's n Park–Miller draws in turn (s = s · 16807 mod 2³¹−1; each s / (2³¹−1)): the props' own seeded shapes. */
export function parkMiller(seed, n) {
  let s = seed;
  return Array.from({ length: Math.max(0, n | 0) }, () => (s = (s * 16807) % 2147483647) / 2147483647);
}

const SERIALS = {};
/** The next number of a name, as a tag ('candelabra1', 'candelabra2', …): what ties a build's heaters to its drawing. */
export const serial = (name) => `${name}${(SERIALS[name] = (SERIALS[name] ?? 0) + 1)}`;

/** "x,y,z; x,y,z" → [[x, y, z], ...] (the gun rest's aim points). */
export function parseAims(s) {
  return String(s ?? '')
    .split(';')
    .map((q) => q.split(',').map(Number))
    .filter((q) => q.length === 3 && q.every(Number.isFinite));
}

/** A moving prop's base side (its rig's first part's W: a pushed crate scaled to its size), or undefined. */
export const propBase = (kind) => propGround(PROP_RIGS[kind]).parts[0]?.W;

/**
 * A window's opening's half width at height vm (its outline's test every centimetre across from the middle; a round
 * one's circle), as its glass is laid in bands up it.
 */
export function windowHalf(p, vm) {
  let half = 0;
  for (let u = 0; u <= p.width / 2 + 1e-6; u += 0.01) if (insideOutline(p, u, vm)) half = u;
  if (p.shape === 'rose') {
    const R = Math.min(p.width, p.height) / 2;
    half = Math.sqrt(Math.max(0, R * R - (vm - p.height / 2) ** 2));
  }
  return half;
}

/**
 * A seed's n draws of the small linear congruential generator the cloth works' market stall drew its goods by (r = (r ·
 * 9301 + 49297) mod 233280, started at the seed's first step; each r / 233280).
 */
export function lcg(seed, n) {
  let r = (seed * 9301 + 49297) % 233280;
  return Array.from({ length: Math.max(0, n | 0) }, () => ((r = (r * 9301 + 49297) % 233280), r / 233280));
}

/** Comma separated numbers ('0, 12.5') → the finite ones (a bridge's piers). */
export const numberList = (s) => String(s).split(',').map(Number).filter(Number.isFinite);

/** `@make` makers of shapes (engine code a model file names). */
export const SHAPE_MAKERS = {
  parkMiller, serial, composeWhen, groundPropSpec, propBase, wireTopping, parseAims, windowHalf, gymLayout, parseStops,
  // (WP-MODELFILES6A: the vehicles, the port's kinds, the docks)
  tankLiters, powertrainOf, packKWh, bikeOf: (kind) => BIKES[kind], shipStowage, numberList, docksLayout, browSlab, slipRibs,
  // (WP-MODELFILES6B: the cloth works' stall's draws, the wash's pieces)
  lcg, garmentShape, garmentSpan,
  // (WP-MODELFILES6B: the railway: a city's station plan, its footbridge and furniture (world/transport/rail/station.js), a
  // track by its id, a train's cars and a car's pose at a place along its track (vehicles/train/trainData.js) in its place's frame)
  stationPlan: (city) => STATIONS[city]?.plan ?? null,
  footbridgeBoxes, stationFurniture, hallX,
  railTrackOf: (id) => railLine().tracks.find((q) => q.id === id) ?? null,
  trainColliders,
  // (WP-MODELFILES6B: the layout a City streets object lays, world/gen/city/streetsLayout.js)
  streetsLayout,
  // (the boats: a rowing boat's hull cut by its lines, its float and portal, src/vehicles/boat/rowBoat.js)
  rowBoatBuild,
  // (FEAT-484 WP-AUDITPORT5: a rowing boat built and moved to a place in another model's frame, its prims tied to that
  // model's float: the landing stage's moored boat, library/models/landingStage.json)
  placeRowBoat,
  // (WP-AUDITPORT1: the surveillance kit's camera's and mirror's aim, local: pan round from +z, tilt down)
  lampDir,
  trainCarPose: (track, s) => {
    const P = RAIL_PLACES[track.place], pose = carPose(pointAt(track, s));
    return { origin: [pose.origin[0] - P.origin[0], pose.origin[1] - P.origin[1], pose.origin[2] - P.origin[2]], yaw: pose.yaw };
  },
};

const AXES = { x: 0, y: 1, z: 2 };
const coord = (k) => (k === 0 ? (x) => x : k === 1 ? (x, y) => y : (x, y, z) => z);

/** One of a cut shape's tests (see cutPrim) as a function of the point. */
function cutTest(T) {
  if (Array.isArray(T?.any)) {
    const L = T.any.map(cutTest);
    return (x, y, z) => L.some((f) => f(x, y, z));
  }
  if (T?.not) {
    const f = cutTest(T.not);
    return (x, y, z) => !f(x, y, z);
  }
  if (!(T?.on in AXES)) throw new Error(`a cut shape's test on '${T?.on}' (x, y or z)`);
  const c = coord(AXES[T.on]), lo = T.min, hi = T.max;
  if (T.roof) {
    const { along, mid = 0, peak, fall, run } = T.roof;
    if (!(along in AXES)) throw new Error(`a cut shape's roof along '${along}' (x, y or z)`);
    const a = coord(AXES[along]);
    return (x, y, z) => {
      const s = peak - (fall * Math.abs(a(x, y, z) - mid)) / run;
      const v = c(x, y, z);
      return (lo == null || v >= s + lo) && (hi == null || v <= s + hi);
    };
  }
  return (x, y, z) => {
    const v = T.abs ? Math.abs(c(x, y, z)) : c(x, y, z);
    return (lo == null || v >= lo) && (hi == null || v <= hi);
  };
}

/**
 * A cut shape (WP-MODELFILES5B), as a model file of shapes writes it: { shape: 'cut', bounds: [min, max], all: [test, …],
 * …its spec } → the voxelizer's 'custom' prim, inside its bounds where every test holds. A test:
 *   { on: 'x'|'y'|'z', min?, max?, abs? }    the point's coordinate (abs: its size, either side of 0) at least min, at most max
 *   { on, roof: { along, mid, peak, fall, run }, min?, max? }
 *                                            the coordinate against a pitched roof over another axis: its height there
 *                                            s = peak − fall·|c(along) − mid| / run (its ridge peak over mid, falling fall
 *                                            over run each side); at least s + min, at most s + max (the shingles a band
 *                                            over it, a gable under it)
 *   { any: [test, …] }, { not: test }        one of them; not it
 * (What the great hall's and the tavern's gables and roofs were: test functions of their own.)
 */
export function cutPrim(q) {
  const { shape, bounds, all = [], ...spec } = q;
  void shape;
  const L = all.map(cutTest);
  return { shape: 'custom', bounds, test: (x, y, z) => L.every((f) => f(x, y, z)), ...spec };
}

/** `optionsFrom` lists. */
export const SHAPE_LISTS = {
  chairKinds: () => Object.keys(CHAIR_KINDS),
  toppings: () => TOPPINGS,
  lampWhen: () => [...WHEN_MODES, 'hours', 'alarm'],
  lampSeasons: () => ['all', ...SEASONS],
  glassTypes: () => Object.keys(GLASS_TYPES),
  windowFrames: () => Object.keys(FRAMES),
  // (WP-MODELFILES6B: a boat's hull materials, sim/buoyancy.js)
  hullMaterials: () => Object.keys(HULL_MATERIALS),
  // (WP-AUDITPORT1: the surveillance kit's kinds, src/files/rules/surveillance.json)
  cameraKinds: () => Object.keys(SURVEIL.cameraKinds),
  hardenings: () => Object.keys(SURVEIL.hardening),
  mirrorKinds: () => Object.keys(SURVEIL.mirrorKinds),
};

/** `@rule` values: the tables and rules files a model file of shapes reads numbers from. */
export const SHAPE_RULES = {
  chairKinds: () => CHAIR_KINDS, failure: () => FAILURE, glassTypes: () => GLASS_TYPES,
  // (WP-MODELFILES6A)
  carCabin: () => CAR_CABIN,
  containers: () => ({ ft40: FT40, ft20: FT20, width: CW, height: CH, lines: LINE_COLOURS, reefer: REEFER }),
  // (WP-MODELFILES6B: the wash on a washing line, src/files/rules/laundry.json)
  laundry: () => LAUNDRY,
  // (WP-MODELFILES6B: the railway's numbers: its places, its station's, the bridge's frame and rise, the train's doors)
  railPlaces: () => Object.fromEntries(Object.keys(RAIL_PLACES).map((k) => [k, true])),
  railStation: () => STATION,
  railBridge: () => ({ trackZ: TRACK_Z, railway: RAILWAY.origin, seaY: SEA_Y, land: LAND, rise: BRIDGE.rise, river: { u0: RIVER.u0, u1: RIVER.u1 } }),
  trainDoors: () => TRAIN.doors.length,
  // (the city's kinds of road: their widths and pavements, src/files/rules/cityRules.json through world/gen/city/layout.js)
  cityRoads: () => ROADS,
  // (WP-AUDITPORT1: the surveillance kit's kinds and their names, src/files/rules/surveillance.json)
  surveillance: () => SURVEIL,
};
