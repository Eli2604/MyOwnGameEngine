import { railLine, STATIONS, TRACK_Z, pointAt } from '../world/transport/rail/line.js';
import { STATION, TRACK, CROSSING, BRIDGE, RIVER, RAILWAY_LEN } from '../world/transport/rail/plan.js';
import { TRAIN, trainColliders, carPose } from '../vehicles/train/trainData.js';
import { CITY, CITY2, RAILWAY, SEA_Y, LAND } from './portCoast.js';

/**
 * The railway's models (src/world/transport/rail/plan.js, line.js): what the line, its stations and its train
 * are in a place. They are drawn by render/rail.js (a prop of type 'rail', its `part`) as
 * modelled meshes in the AAA style (render/pbr.js materials); what they are to the simulation is
 * little: the cities' tracks lie on the ground itself (models/cityStreets.js leaves their trough
 * open), the railway's bed is its ground (models/portCoast.js railwaySurface). Of their own:
 *
 *  - railTrack (a place's tracks: the rails on sleepers on ballast, the crossovers and buffer
 *    stops, the overhead line's masts and wires, the signals, the fences): drawn only (instanced);
 *  - railStation (a city's station): its building's walls as voxels (hidden: drawn by the mesh;
 *    they stop you and they burn), the footbridge's deck and stairs and the lift towers as walk
 *    bodies (sim/walkBodies.js: a stair of 0.17 m steps a metre's voxels could not give), the
 *    benches as seats (sim/acts.js) and walk bodies, the counter and machines as walk bodies;
 *  - railBridge (the line over the river): its deck and abutments as voxels, its trusses drawn;
 *  - levelCrossing (the lane over the line): its barriers and lights, drawn (the line's
 *    `crossings` say where; world.rail.crossings[id].down lowers the barriers, render/rail.js);
 *  - railTrain (a unit standing at a platform): drawn (render/railTrain.js), its cars walk bodies
 *    (src/vehicles/train/trainData.js carColliders: floor, walls, doors open on the platform's side, seats,
 *    the cabs), its seats sat on. The trains that run are the simulation's (src/world/transport/rail/line.js).
 *
 * Each is put at (0.5, 0, 0.5) of its place (a voxel's middle: models/voxelizer.js snaps the
 * origin there, h = 1) and works in the place's own frame (metres from its corner, the place's
 * y; the line's points are the world's: less the place's origin).
 */

export const RAIL_PLACES = { city: CITY, city2: CITY2, railway: RAILWAY };
const origin = (h) => [(Math.floor(0.5 / h) + 0.5) * h, h, (Math.floor(0.5 / h) + 0.5) * h];
const neg = (o) => o.map((v) => -v);
/** A place's tracks in its frame (crossovers too): [{ id, points, … }]. */
export function placeTracks(place) {
  const P = RAIL_PLACES[place];
  return railLine().tracks.filter((t) => t.place === place).map((t) => ({ ...t, points: t.points.map((q) => [q[0] - P.origin[0], q[1] - P.origin[1], q[2] - P.origin[2]]) }));
}

const prop = (part, o, params) => ({ type: 'rail', part, p: neg(o), heading: 0, params });

export const railTrack = {
  label: 'Railway: a place’s tracks, overhead line, signals, fences',
  params: { place: { value: 'railway', label: "The place (city, railway, city2)" } },
  build(p, { h }) {
    if (!RAIL_PLACES[p.place]) return { prims: [] };
    return { prims: [], props: [prop('line', origin(h), { place: p.place })] };
  },
};

/** The station's footbridge (its deck, stairs, lift towers) as walk boxes in the city's frame. */
export function footbridgeBoxes(plan) {
  const S = STATION, F = S.footbridge;
  const lvl = 2; // (the city's level, the platforms' top: its frame)
  const fb = plan.footbridge, d = plan.stairDir; // (the stairs run from the deck's edge at fb towards d)
  const boxes = [];
  const B = (x0, y0, z0, x1, y1, z1, kind = 'wall') => boxes.push({ min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)], kind });
  const rise = F.deck - lvl, n = 38, r = rise / n, tread = 0.3, land = 1.2, half = 19;
  const run = n * tread + land;
  const foot = fb + d * run;
  const deckX = [fb, fb - d * F.width];
  const stairs = [[S.platN[0] + 1, S.platN[0] + 1 + F.stair], [S.platS[1] - 1 - F.stair, S.platS[1] - 1]];
  for (const [z0, z1] of stairs) {
    for (let k = 0; k < n; k++) {
      const a = k * tread + (k >= half ? land : 0);
      // (from the foot towards the deck: a = 0 at the foot)
      B(foot - d * a, lvl, z0, foot - d * (a + tread), lvl + (k + 1) * r, z1, 'floor');
    }
    B(foot - d * half * tread, lvl, z0, foot - d * (half * tread + land), lvl + half * r, z1, 'floor');
    // its sides (glass balustrades on steel)
    B(foot, lvl, z0 - 0.12, fb, F.deck + 1.1, z0, 'wall');
    B(foot, lvl, z1, fb, F.deck + 1.1, z1 + 0.12, 'wall');
  }
  // the deck over the tracks, its glazed sides (open where the stairs come up), its ends
  const dz0 = stairs[0][0], dz1 = stairs[1][1];
  B(deckX[0], F.deck - 0.4, dz0, deckX[1], F.deck, dz1, 'floor');
  B(deckX[1], F.deck, dz0, deckX[1] - d * 0.12, F.deck + 2.4, dz1, 'wall');
  B(deckX[0], F.deck, stairs[0][1], deckX[0] + d * 0.12, F.deck + 2.4, stairs[1][0], 'wall');
  B(deckX[0], F.deck, dz0 - 0.12, deckX[1], F.deck + 2.4, dz0, 'wall');
  B(deckX[0], F.deck, dz1, deckX[1], F.deck + 2.4, dz1 + 0.12, 'wall');
  // the lift towers beside the deck's ends, one on each platform
  for (const [z0, z1] of [[stairs[0][0], stairs[0][0] + 2.4], [stairs[1][1] - 2.4, stairs[1][1]]]) B(deckX[1] - d * 0.2, lvl, z0, deckX[1] - d * 2.2, F.deck + 2.6, z1, 'wall');
  return { boxes, foot, deckX, stairs, rise, n, r, tread, land, half };
}

/** A station's furniture in the city's frame: benches (and their seats), the hall's counter and machines. */
export function stationFurniture(plan) {
  const S = STATION;
  const lvl = 2;
  const benches = [];
  // on the platforms under the canopy (backs to the canopy's columns), in the hall along its walls
  for (let x = plan.canopy[0] + 6; x <= plan.canopy[1] - 4; x += 12) {
    benches.push({ x, z: (S.platN[0] + S.platN[1]) / 2 - 0.9, face: 1 }); // (platform 2: facing its edge, +z)
    benches.push({ x, z: (S.platS[0] + S.platS[1]) / 2 + 1.1, face: -1 }); // (platform 1: facing its edge, −z)
  }
  const [hx0, hx1] = hallX(plan);
  for (const x of [hx0 + 9, hx0 + 13.5]) benches.push({ x, z: S.hall[1] - 1.6, face: 1 });
  const counter = { x0: hx0 + 1, x1: hx0 + 6.5, z0: S.hall[0] + 2.5, z1: S.hall[0] + 3.3 };
  const machines = [hx1 - 4, hx1 - 2.6].map((x) => ({ x, z: S.hall[0] + 1.45 }));
  return { lvl, benches, counter, machines };
}
/** The hall's x (whole metres: its walls on the voxels). */
export const hallX = (plan) => [Math.round(plan.hall[0] + 0.5), Math.round(plan.hall[1] + 0.5)];

export const railStation = {
  label: 'Railway station (a city’s: platforms, canopy, building, footbridge)',
  params: { city: { value: 'city', label: 'The city (city, city2)' } },
  build(p, { h }) {
    const C = STATIONS[p.city];
    if (!C) return { prims: [] };
    const o = origin(h);
    const L = (x, y, z) => [x - o[0], y - o[1], z - o[2]];
    const plan = C.plan;
    const S = STATION;
    const [hx0, hx1] = hallX(plan);
    const [z0, z1] = S.hall;
    const y0 = 2, y1 = 10; // (the hall: from the city's level, two storeys high)
    const prims = [];
    const wall = { material: 'concrete', color: [0.7, 0.69, 0.66], anchored: true, hidden: true };
    const glass = { material: 'glass', density: 0.15, anchored: true, hidden: true };
    const box = (x0, ya, za, x1, yb, zb, m) => prims.push({ shape: 'box', min: L(x0, ya, za), max: L(x1, yb, zb), ...m });
    // the walls, the openings in them (to the platform, to the forecourt), the roof
    const mid = Math.round(plan.mid);
    const north = [[mid - 9, mid - 6], [mid - 2, mid + 1], [mid + 5, mid + 8]];
    const south = [[mid - 6, mid - 2], [mid + 1, mid + 5]];
    const run = (z, ops) => {
      let x = hx0;
      for (const [a, b] of ops) {
        box(x, y0, z, a, y1, z + 1, glass);
        box(a, y0 + 3, z, b, y1, z + 1, glass);
        x = b;
      }
      box(x, y0, z, hx1, y1, z + 1, glass);
    };
    run(z0, north);
    run(z1 - 1, south);
    box(hx0, y0, z0, hx0 + 1, y1, z1, wall);
    box(hx1 - 1, y0, z0, hx1, y1, z1, wall);
    box(hx0, y1, z0 - 1, hx1, y1 + 1, z1 + 2, wall);
    // the footbridge, the benches, the counter and machines: walk bodies; the benches' seats
    const fbx = footbridgeBoxes(plan);
    const F = stationFurniture(plan);
    const boxes = fbx.boxes.slice();
    const seats = [];
    const lvl = F.lvl;
    for (const b of F.benches) {
      boxes.push({ min: [b.x - 1.0, lvl, b.z - 0.25], max: [b.x + 1.0, lvl + 0.46, b.z + 0.25], kind: 'seat' });
      for (const dx of [-0.6, 0, 0.6]) seats.push({ p: L(b.x + dx, lvl + 0.46, b.z), facing: [0, 0, b.face] });
    }
    const K = F.counter;
    boxes.push({ min: [K.x0, lvl, K.z0], max: [K.x1, lvl + 1.1, K.z1], kind: 'desk' });
    for (const m of F.machines) boxes.push({ min: [m.x - 0.45, lvl, m.z - 0.35], max: [m.x + 0.45, lvl + 1.9, m.z + 0.35], kind: 'wall' });
    return {
      prims,
      seats,
      walkBodies: [{ id: `station-${p.city}`, boxes, origin: neg(o), yaw: 0 }],
      props: [prop('station', o, { city: p.city })],
    };
  },
};

export const railBridge = {
  label: 'Railway bridge over the river (the railway place’s)',
  params: {},
  build(p, { h }) {
    const o = origin(h);
    const L = (x, y, z) => [x - o[0], y - o[1], z - o[2]];
    const zc = (TRACK_Z.A + TRACK_Z.B) / 2 - RAILWAY.origin[2];
    const deck = SEA_Y + LAND - RAILWAY.origin[1] + BRIDGE.rise; // (the bed's top on it: the railway's frame)
    const concrete = { material: 'concrete', color: [0.6, 0.6, 0.58], anchored: true };
    // the deck over the river (its ballast trough) between the abutments on its banks; the
    // embankment (the ground: models/portCoast.js) up to them either side
    const [u0, u1] = [RIVER.u0 - 2, RIVER.u1 + 2];
    const prims = [
      { shape: 'box', min: L(u0, deck - 1, zc - 5.5), max: L(u1, deck, zc + 5.5), ...concrete },
      { shape: 'box', min: L(u0, 0, zc - 6.5), max: L(RIVER.u0, deck, zc + 6.5), ...concrete },
      { shape: 'box', min: L(RIVER.u1, 0, zc - 6.5), max: L(u1, deck, zc + 6.5), ...concrete },
    ];
    return { prims, props: [prop('bridge', o, {})] };
  },
};

export const levelCrossing = {
  label: 'Level crossing (half barriers, lights)',
  params: {},
  build(p, { h }) {
    return { prims: [], props: [prop('crossing', origin(h), {})] };
  },
};

export const railTrain = {
  label: 'Railway train (an EMU standing at a platform)',
  params: {
    track: { value: 'A@city', label: 'Its track (src/world/transport/rail/line.js)' },
    head: { value: 78, min: 0, max: 1000, step: 0.5, label: 'Its head along the track (m)' },
    cars: { value: 3, min: 2, max: 4, step: 1, label: 'Cars' },
    doors: { value: 'left', label: "Doors open on ('left', 'right', '' none)" },
  },
  build(p, { h }) {
    const t = railLine().tracks.find((q) => q.id === p.track);
    if (!t) return { prims: [] };
    const P = RAIL_PLACES[t.place];
    const o = origin(h);
    const cars = trainColliders(p.cars);
    const poses = cars.map((c) => {
      const at = pointAt(t, p.head + c.x);
      const pose = carPose(at);
      return { origin: [pose.origin[0] - P.origin[0], pose.origin[1] - P.origin[1], pose.origin[2] - P.origin[2]], yaw: pose.yaw };
    });
    const open = {};
    if (p.doors) TRAIN.doors.forEach((_, i) => (open[`${p.doors}${i}`] = true));
    const walkBodies = cars.map((c, k) => ({ id: `train-${p.track}-${k}`, train: p.track, car: k, boxes: c.colliders, origin: poses[k].origin.map((v, i) => v - o[i]), yaw: poses[k].yaw, open: { ...open } }));
    const seats = [];
    cars.forEach((c, k) => {
      const cy = Math.cos(poses[k].yaw), sy = Math.sin(poses[k].yaw);
      for (const s of c.seats) {
        const q = s.p;
        seats.push({ p: [poses[k].origin[0] - o[0] + cy * q[0] + sy * q[2], poses[k].origin[1] - o[1] + q[1], poses[k].origin[2] - o[2] - sy * q[0] + cy * q[2]], facing: [cy * s.facing[0], 0, -sy * s.facing[0]] });
      }
    });
    return { prims: [], walkBodies, seats, props: [prop('train', o, { cars: p.cars, poses, doors: p.doors, track: p.track })] };
  },
};

export const RAIL_MODELS = { railTrack, railStation, railBridge, levelCrossing, railTrain };
export { RAILWAY_LEN, CROSSING, TRACK };
