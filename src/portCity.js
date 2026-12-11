import { defaultWeather } from './sim/weather.js';
import { cityPlace as buildCity } from './city/cityPlace.js';
import { SEA_Y, LAND, HARBOUR, HIGHWAY, CITY, CITY2, RAILWAY, QUAY_Z, CITY_ENTRY, ROAD_Z, HW, CROSS, SLIP, BLOCKS, GATE_X, TRACKS, CITY_RAMP } from './models/portCoast.js';
import { STATIONS, TRACK_Z } from './rail/line.js';
import { STATION, CROSSING } from './rail/plan.js';
import { gymPlace, GYM_SIZE } from './models/climbGym.js';

/**
 * The Port city world (scenarios.js `portCity`; ?scenario=harbour, highway, city open it at that
 * place): a flat coast on a grey North Sea morning, three places side by side along it
 * (models/portCoast.js: the coast, its ground, the places' boxes; models/port.js: what stands on it).
 *
 *  - the harbour: a container terminal after Antwerp's Deurganckdok (PLAN2 J): the quay along
 *    deep water, three ship-to-shore gantry cranes on its rails working a container ship moored
 *    alongside, the container yard behind (blocks of stacks of 20 and 40 ft boxes in the lines'
 *    colours, a block of reefers in their rack, straddle carriers in its lanes, the container
 *    freight station's shed), the rail spur along its back with a container train on it, the
 *    terminal's offices and the gate (four lanes, their booths, a canopy, the OCR portal) where
 *    the access road leaves east for the highway;
 *  - the highway: a dual carriageway (two lanes each way, hard shoulders, a concrete barrier on
 *    the median, lighting masts on it), level with the polder, a diamond interchange half way: a
 *    crossroad on a bridge over it, slip roads leaving and joining it that meet the crossroad
 *    where it is down at the land's level again; sign gantries before the exits;
 *  - the city: a place reserved for the city (~300 × 300 m: its ground, its waterfront in the
 *    south, the highway's end at its west edge); what is in it, src/city/cityPlace.js builds
 *    (the city agents' contract: cityPlace({ seed, size, origin, entry }) → { objects, layout }),
 *    when that module is there; without it the place stands empty.
 *
 * You arrive on the quay under the cranes ("Deploy here"); signposts at the roads' ends take you
 * along them (E). The three are neighbours (one group): the camera close to one makes it the one
 * that runs. A metre's voxel: big places, few cells (their cost: test/portCity.test.js).
 */
const w = (o = {}) => ({ ...defaultWeather(), ...o });
/** The yard's blocks the terminal works (BLOCKS indices: the front row's two stack blocks by the cranes). */
export const WORKING_BLOCKS = [5, 6];
export const PORT_GROUP = 'port';
/** The ground's top in a place's frame, and the y a model stands on it with (numeric: h + y up). */
const landTop = (P) => SEA_Y + LAND - P.origin[1];
const onLand = (P) => landTop(P) - P.h;
const landOf = (P) => ({ type: 'portLand', params: { wx: P.origin[0] + P.h / 2, wy: P.origin[1] + P.h, wz: P.origin[2] + P.h / 2, width: P.size[0], depth: P.size[2] }, x: P.h / 2, z: P.h / 2 });
const local = (P, x, z) => [x - P.origin[0], z - P.origin[2]];
const sign = (P, [x, z], to, label, [ax, az] = [1.5, 0], yaw = 0) => {
  const [lx, lz] = local(P, x, z);
  return { type: 'signpost', params: { to, label, arriveX: ax, arriveZ: az, arriveYaw: yaw }, x: lx, z: lz, y: 'auto' };
};

/** The harbour: the container terminal. */
function harbourPlace() {
  const P = HARBOUR;
  const y = onLand(P);
  const at = (x, z, o) => {
    const [lx, lz] = local(P, x, z);
    return { ...o, x: lx, z: lz, y: o.y ?? y };
  };
  const shipKeel = SEA_Y - 9 - P.origin[1]; // (draft 9 m)
  const SHIP = { length: 160, beam: 24, depth: 14, draft: 9 };
  // (the blocks the terminal works: their boxes drawn by it, src/harbour/terminal.js; the rest voxels)
  const working = new Set(WORKING_BLOCKS);
  const blocks = BLOCKS.flatMap((B, k) => {
    const c = [(B.x0 + B.x1) / 2, (B.z0 + B.z1) / 2];
    if (working.has(k)) return [];
    if (B.kind === 'warehouse') return [at(c[0], c[1], { type: 'terminalBuilding', params: { style: 'shed', width: B.x1 - B.x0, depth: B.z1 - B.z0, height: 9, color: '#9aa4ac' } })];
    return [at(c[0], c[1], { type: 'containerBlock', params: { bays: 3, rows: 5, rowGap: 1.3, tiers: 3, fill: [0.75, 0.6, 0.85, 0.55, 0.7, 0.8, 0.65][k % 7], reefer: B.kind === 'reefer', seed: 11 + k } })];
  });
  return {
    name: 'Harbour: the container terminal',
    label: 'Harbour (container terminal)',
    group: PORT_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none' },
    view: { camera: [70, 80, 150], walk: true },
    proxy: { color: '#8a8d90', height: 14, fill: 0.7, sea: SEA_Y - P.origin[1] },
    // where you are put down: on the quay under the cranes, facing the ship
    deploy: { label: 'Deploy here: on the quay under the cranes' },
    walkStart: { p: [100, landTop(P) + 0.05, 91], yaw: -Math.PI / 2 },
    // the terminal at work (src/harbour/terminal.js, drawn by render/terminal.js): the gantry cranes
    // on their rails, the straddle carriers, the boxes on the ship's deck and in the working blocks
    terminal: {
      ground: landTop(P),
      craneZ: 84.5,
      cranes: [64, 104, 144].map((x) => ({ x })),
      ship: { ...SHIP, x: 110, z: QUAY_Z + 2 + 12, keel: shipKeel },
      blocks: WORKING_BLOCKS.map((k) => ({ ...BLOCKS[k], bays: 3, rows: 5, rowGap: 1.3, tiers: 3, fill: 0.45 })),
      carriers: 6,
      seed: 5,
    },
    objects: [
      landOf(P),
      // the ship alongside (her boxes on deck: the terminal's), the cranes over it (the terminal's)
      at(110, QUAY_Z + 2 + 12, { type: 'containerShip', params: { ...SHIP, tiers: 0, quayHeight: landTop(P) - shipKeel, seed: 5 }, y: shipKeel - P.h }),
      // the yard: its blocks, the reefers, the freight station's shed
      ...blocks,
      // light masts between the blocks (the front row's at the gaps' west sides: the carriers go up the gaps)
      ...[49, 93, 137].flatMap((x) => [at(x, 25.5, { type: 'lightMast', params: { height: 28 } }), at(x - 3.6, 52.5, { type: 'lightMast', params: { height: 28 } })]),
      // the rail spur: a train on the front track, wagons waiting on the other
      at(18, TRACKS[0], { type: 'railWagons', params: { wagons: 9, fill: 0.85, seed: 31 } }),
      at(60, TRACKS[1], { type: 'railWagons', params: { wagons: 6, loco: false, fill: 0.5, seed: 32 } }),
      // the gate on the access road, the offices north of it, lorries coming in
      at(GATE_X, ROAD_Z, { type: 'terminalGate', params: { lanes: 4, laneWidth: 6.25 } }),
      at(216, 11, { type: 'terminalBuilding', params: { style: 'office', width: 34, depth: 12, floors: 3 } }),
      at(228, ROAD_Z + 9.4, { type: 'car', params: { length: 6.2, width: 2.5, height: 3.2, bodyColor: '#c43c2c', fuelLiters: 300, tankMaterial: 'steel' }, y: 'auto', rotation: 180 }),
      at(197, ROAD_Z - 3, { type: 'car', params: { length: 6.2, width: 2.5, height: 3.2, bodyColor: '#e6e7e8', fuelLiters: 300, tankMaterial: 'steel' }, y: 'auto', rotation: 0 }),
      // the road out: east to the highway
      sign(P, [237, ROAD_Z - 14.5], 'highway', 'Road: the highway, east to the city', [-1.6, 0], 180),
      // in the dock's water, sparse (models/seaLife.js): schools of sardines, jellyfish, crabs on the quay's foot
      at(120, (QUAY_Z + 140) / 2, { type: 'seaLife', params: { width: 240, depth: 140 - QUAY_Z, kind: 'harbour', seed: 7 }, y: 0 }),
    ],
  };
}

/** The highway from the harbour's gate to the city's edge. */
function highwayPlace() {
  const P = HIGHWAY;
  const [, axis] = local(P, 0, ROAD_Z);
  const u = (x) => x; // (its frame's x: metres from the harbour end)
  const objects = [landOf(P)];
  // the median's concrete barrier (in lengths), lighting masts on it
  for (let x = 0; x < P.size[0]; x += 8) {
    if (x + 8 > CROSS.u0 - 2 && x < CROSS.u1 + 2) continue; // (under the bridge: its pier)
    objects.push({ type: 'crashBarrier', params: { length: 8, kind: 'concrete' }, x: x + 4, z: axis, y: 'auto' });
  }
  for (let x = 20; x < P.size[0]; x += 40) if (Math.abs(x - (CROSS.u0 + CROSS.u1) / 2) > 15) objects.push({ type: 'lightMast', params: { height: 12, kind: 'road', arm: 5.5 }, x, z: axis, y: 'auto', rotation: 0 });
  // guard rails along the outer edges, where no slip road leaves or joins
  // (up to the way up to the city's level: CITY_RAMP, its last metres a voxel higher)
  for (const [x0, x1] of [[0, SLIP.u0], [SLIP.u1, CITY_RAMP.u1]]) for (const s of [-1, 1]) objects.push({ type: 'crashBarrier', params: { length: x1 - x0, kind: 'steel' }, x: (x0 + x1) / 2, z: axis + s * (HW.half + 0.5), y: onLand(P) });
  // the interchange: the crossroad's bridge over the carriageways (its ends on the embankments), its pier on the median
  objects.push({ type: 'roadBridge', params: { length: 2 * CROSS.ramp0 + 2, width: CROSS.u1 - CROSS.u0, drop: HW.bridge, piers: '0' }, x: (CROSS.u0 + CROSS.u1) / 2, z: axis, y: onLand(P) + HW.bridge, rotation: 90 });
  // sign gantries before the exits (eastbound, westbound: turned to face it)
  objects.push({ type: 'signGantry', params: { span: HW.half - 1, signs: 2 }, x: u(90), z: axis + (HW.half + 1) / 2, y: 'auto' });
  objects.push({ type: 'signGantry', params: { span: HW.half - 1, signs: 2 }, x: u(310), z: axis - (HW.half + 1) / 2, y: 'auto', rotation: 180 });
  objects.push(sign(P, [HIGHWAY.origin[0] + 3, ROAD_Z - 15], 'harbour', 'Road: west to the harbour (the terminal gate)', [1.6, 0], 0));
  objects.push(sign(P, [HIGHWAY.origin[0] + P.size[0] - 3, ROAD_Z - 15], 'city', 'Road: on east into the city', [-1.6, 0], 180));
  return {
    name: 'Highway: harbour to city',
    label: 'Highway (interchange)',
    group: PORT_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none' },
    view: { camera: [0, 70, 110], walk: true },
    proxy: { color: '#4a4c50', height: 3, fill: 0.5, sea: SEA_Y - P.origin[1] },
    objects,
  };
}

/**
 * The city builder (src/city/cityPlace.js), imported as any module is. (Not by Vite's
 * import.meta.glob: the app also runs without a bundler, scripts/serve.mjs, where there is no
 * glob, and the city stood empty there.)
 */
const cityBuilder = () => buildCity;
export const CITY_SEED = 7;
/** Eastgate: the second city, along the coast east of the railway; its centre by its station. */
export const CITY2_SEED = 31;
export const CITY2_NAME = 'Eastgate';

/**
 * The railway in a place (models/rail.js, src/rail/line.js): its tracks and overhead line; in a
 * city its station (the platforms, the canopy, the building, the footbridge), at a voxel's middle
 * of the place's corner (the models work in the place's frame).
 */
const railAt = (type, params = {}) => ({ type, params, x: 0.5, z: 0.5, y: 0 });
/** The signpost along the line at a city's edge (its frame: the lawn south of the trough). */
const lineSign = (P, key) => {
  const C = STATIONS[key];
  const east = C.plan.from === 'e';
  const x = east ? P.size[0] - 4 : 4;
  const z = STATION.platS[1] + 4;
  return { type: 'signpost', params: { to: 'railway', label: east ? `Along the line: east to ${CITY2_NAME} (the railway)` : 'Along the line: west to the Port city (the railway)', arriveX: east ? -1.6 : 1.6, arriveZ: 0, arriveYaw: east ? 180 : 0 }, x, z, y: 'auto' };
};

/**
 * The climbing gym (PLAN3 DR, models/climbGym.js): in the city's frame, the south end of the car park
 * by the station road, its glass front on the main avenue (the highway's way in). Its inside a place of
 * its own ('climbGym'), in by its door; the car park's bays under it left out.
 */
export const GYM_AT = { x: 205, z: 121.5, key: 'climbGym' };
function gymInCity(P, built) {
  const { W, D } = GYM_SIZE;
  const r = [GYM_AT.x - W / 2 - 1.5, GYM_AT.z - D / 2 - 1.5, GYM_AT.x + W / 2 + 1.5, GYM_AT.z + D / 2 + 1.5];
  const L = built?.layout;
  if (L) {
    for (const lot of L.parking ?? []) if (lot.spaces) lot.spaces = lot.spaces.filter((s) => s.p[0] < r[0] || s.p[0] > r[2] || s.p[1] < r[1] || s.p[1] > r[3]);
    // (a block the people on foot go round: src/city/crowd.js blockGrid)
    (L.extraBlocks ??= []).push([r[0] + 1.5, r[1] + 1.5, r[2] - 1.5, r[3] - 1.5]);
  }
  return { type: 'climbGym', name: 'Climbing gym', params: { part: 'outside', doorTo: GYM_AT.key }, x: GYM_AT.x, z: GYM_AT.z, y: P.h, children: [gymPlace(GYM_AT.key)] };
}

/** The city: its ground and waterfront, the highway's end; in it what the city builder makes. */
function cityPlace() {
  const P = CITY;
  const build = cityBuilder();
  let built = null;
  try {
    built = build?.({ seed: CITY_SEED, size: [P.size[0], P.size[2]], origin: P.origin.slice(), entry: { p: CITY_ENTRY.slice() }, h: P.h, rail: { from: 'e', name: STATIONS.city.name } }) ?? null;
  } catch (e) {
    console.warn('cityPlace:', e);
  }
  return {
    name: built ? 'City' : 'City (its place: not built yet)',
    label: 'City',
    group: PORT_GROUP,
    origin: P.origin.slice(),
    // (its ground the voxelizer's ground layer at the land's level: what stands on it, y 0; the
    // waterfront its south edge, the sea beyond it)
    world: { size: P.size.slice(), h: P.h, ground: 'soil', ...(built?.world ?? {}) },
    view: { camera: [0, 140, 280], walk: true },
    proxy: { color: '#9a8f80', height: 18, fill: 0.6, sea: SEA_Y - P.origin[1] },
    // its station (src/rail/line.js STATIONS.city): the layout's, for its life (layout.stations)
    station: STATIONS.city.name,
    // its life (src/city/life.js: residents, traffic), when the builder gives it: { layout, residents, cars, seed }
    ...(built?.city || built?.layout ? { city: built.city ?? { layout: built.layout, residents: 300, cars: 90, seed: CITY_SEED } } : {}),
    objects: [
      { ...landOf(P), params: { ...landOf(P).params, seaOnly: true } },
      ...(built?.objects ?? []),
      // the climbing gym on the main avenue (its inside a place of its own)
      ...(built ? [gymInCity(P, built)] : []),
      // where the highway comes in: back out along it
      sign(P, [P.origin[0] + 3, P.origin[2] + CITY_ENTRY[1] - 15], 'highway', 'Road: the highway, west to the harbour', [1.6, 0], 0),
      // the railway: its tracks, the station on the north edge (its trains: the service's, src/rail/trains.js); the way along the line
      ...(built ? [railAt('railTrack', { place: 'city' }), railAt('railStation', { city: 'city' }), lineSign(P, 'city')] : []),
    ],
  };
}

/**
 * The railway between the cities (src/rail/plan.js, line.js): a long, narrow place round the
 * double-track electric line from the city's east edge to Eastgate's west edge: the polder, up
 * on an embankment over the river (a truss bridge), through a cutting in the low ridge; the lane
 * across it at the level crossing (half barriers, lights); the masts and wires of the overhead
 * line, signals, fences. A metre's voxels and the track drawn instanced: cheap.
 */
function railwayPlace() {
  const P = RAILWAY;
  const zc = (TRACK_Z.A + TRACK_Z.B) / 2;
  return {
    name: 'Railway: the line to Eastgate',
    label: 'Railway (to Eastgate)',
    group: PORT_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'none' },
    view: { camera: [60, 30, 75], walk: true },
    proxy: { color: '#6f6a5c', height: 4, fill: 0.35, sea: SEA_Y - P.origin[1] },
    objects: [
      landOf(P),
      railAt('railTrack', { place: 'railway' }),
      railAt('railBridge'),
      railAt('levelCrossing'),
      // the ways on along the line, at its ends (south of the tracks, inside the fence)
      sign(P, [P.origin[0] + 3, zc + 9], 'city', 'Along the line: west to the Port city (its station)', [1.6, 0], 0),
      sign(P, [P.origin[0] + P.size[0] - 3, zc + 9], 'city2', `Along the line: east to ${CITY2_NAME} (its station)`, [-1.6, 0], 180),
    ],
  };
}

/** Eastgate: a second city (another seed, its centre district by the station), its station on its north edge, the line in from the west. */
function city2Place() {
  const P = CITY2;
  let built = null;
  try {
    built = cityBuilder()({ seed: CITY2_SEED, size: [P.size[0], P.size[2]], origin: P.origin.slice(), h: P.h, keyPrefix: 'eastgate-', rail: { from: 'w', name: STATIONS.city2.name }, centre: [STATIONS.city2.plan.mid, 100] });
  } catch (e) {
    console.warn('city2Place:', e);
  }
  return {
    name: built ? CITY2_NAME : `${CITY2_NAME} (not built)`,
    label: CITY2_NAME,
    group: PORT_GROUP,
    origin: P.origin.slice(),
    world: { size: P.size.slice(), h: P.h, ground: 'soil', ...(built?.world ?? {}) },
    view: { camera: [60, 60, 120], walk: true },
    proxy: { color: '#a08c78', height: 16, fill: 0.6, sea: SEA_Y - P.origin[1] },
    station: STATIONS.city2.name,
    ...(built?.layout ? { city: { layout: built.layout, residents: 220, cars: 60, seed: CITY2_SEED } } : {}),
    objects: [
      { ...landOf(P), params: { ...landOf(P).params, seaOnly: true } },
      ...(built?.objects ?? []),
      ...(built ? [railAt('railTrack', { place: 'city2' }), railAt('railStation', { city: 'city2' }), lineSign(P, 'city2')] : []),
    ],
  };
}

export const PORT_DESCRIPTION =
  'A world of its own: a flat coast on the North Sea, a grey breezy morning. You are put down on the quay of a container terminal (after Antwerp\'s Deurganckdok): three ship-to-shore gantry cranes on their rails work a container ship moored alongside, their spreaders swinging boxes over its deck; behind the quay the yard, blocks of stacked 20 and 40 ft containers in the shipping lines\' colours worked by straddle carriers, a block of reefers in their rack, the freight station\'s shed, light masts; along its back a rail spur with a container train; in the east the terminal\'s offices and its gate (four lanes, booths, a canopy, the OCR portal) where the access road leaves for the highway. The highway runs east from the gate: a dual carriageway with a concrete barrier on its median and lighting masts, across the polder, a diamond interchange half way (a crossroad on a bridge over it, slip roads off and on), sign gantries before the exits, to the city\'s west edge. The city lies on the coast beyond: a place of its own, ~300 × 300 m, its waterfront to the south; on its main avenue a climbing gym (BLOC & ROPE: bouldering and rope walls, a training area, a bar; its members coming and going), in by its door. Signposts at the roads\' ends take you along them (E); zoomed out each place shows as a box.';

/** The Port city world scene. */
export function portCityWorld() {
  return {
    name: 'Port city',
    description: PORT_DESCRIPTION,
    // a grey, breezy autumn morning on the coast at 51.3° N, 11:00 on 7 October
    weather: w({ ambient: 13, humidity: 0.78, windSpeed: 7, windDir: 240, day: 280, time: 11, clouds: 0.55, sunshine: 0.5 }),
    timeScale: 1,
    // you walk it as yourself, no firefighter's kit (walk/walk.js civilian: no breathing set, a passenger's readout on the trains)
    walkKit: 'civilian',
    startZone: 'harbour',
    places: true,
    // the sea round the coast (drawn: models/archipelago.js): the polder and its coast, a few islands off it
    archipelago: {
      seed: 21,
      extent: 2600,
      lands: ['portCoast'],
      islands: [
        { c: [200, 900], rx: 160, rz: 60, rot: 0.2, peak: 6, reef: 1.3 },
        { c: [1300, 700], rx: 120, peak: 18, reef: 1.4 },
      ],
    },
    zones: {
      harbour: harbourPlace(),
      highway: highwayPlace(),
      city: cityPlace(),
      railway: railwayPlace(),
      city2: city2Place(),
    },
  };
}
