/**
 * The office movie's world (?scenario=officeMovie; src/office/officeMovie.js plays it): the second
 * showcase film, after the frigate intro. Two places side by side, both in the rain at dusk:
 *
 *  - the motorway (`MOTORWAY_PLACE`): a stretch of dual carriageway across wet grass (two lanes each
 *    way, a concrete barrier on the median, lighting masts on it, steel guard rails along the edges,
 *    a sign gantry), a coarse grid (0.5 m). The van with the soldiers drives east along it; two
 *    cars come the other way.
 *  - the office (`OFFICE_PLACE`): an office building with a lab wing (models/officeBlock.js: two
 *    storeys, its corridors, offices, the security room, the server room, the lab) glazed on all
 *    sides, on a car park with an access road; its security cameras (models/surveillance.js: a pole
 *    camera over the car park, one over the entrance, one by the lab's door, domes in the corridors
 *    and the lab), the power cabinet on its east wall that feeds the cameras and the office lights,
 *    the lab's own supply (a second cabinet), the recorder, the monitor wall; its guards at their
 *    posts; the blue team that comes in the van (squad Bravo: masks, a flare gun, a laser
 *    designator). The helicopter with the roof team (Hawk) is the film's: it comes when it is called.
 *
 * Positions the script uses (place frames): OFFICE (the building's centre, its floors, the van's
 * route, the guards' posts), MOTORWAY (the van's lane).
 */
import { defaultWeather } from '../sim/weather.js';
import { OFFICE_BLOCK } from '../models/officeBlock.js';

export const MOTORWAY_PLACE = 'motorway';
export const OFFICE_PLACE = 'office';

/** The weather of the film: rain and mist at dusk, overcast. */
export const RAIN_WEATHER = { time: 16.2, day: 300, clock: 'fixed', sunshine: 0.12, clouds: 1, cloudKind: 'auto', windSpeed: 5, windDir: 250, rain: 12, fog: 0.22, lightning: 0, ambient: 9, humidity: 0.96, season: 'autumn' };

/** The motorway: its size, voxel, its carriageways (z), the van's lane. */
export const MOTORWAY = {
  origin: [0, 0, 0],
  size: [400, 10, 40],
  h: 0.5,
  east: [12, 20], // (the eastbound carriageway's edges, z)
  west: [22, 30],
  median: 21,
  lane: 17.8, // (the van keeps to the inside lane)
  start: [14, 17.8],
  end: [392, 17.8],
};

/**
 * The office place: the building's centre (x, z), the ground's top, the floors' tops (place y),
 * the roof's top, the van's way in and where it stops, the guards' posts.
 */
const BX = 28, BZ = 17, G0 = 0.25;
export const OFFICE = {
  origin: [440, 0, -6],
  size: [56, 12, 48],
  h: 0.25,
  centre: [BX, BZ],
  ground: G0,
  floors: OFFICE_BLOCK.floors.map((y) => y + G0),
  roof: OFFICE_BLOCK.roof + G0,
  /** A point of the building's frame (local x, y over its base, z) in the place's. */
  at: (x, y, z) => [BX + x, G0 + y, BZ + z],
  vanStart: [3, 45.2],
  vanStop: [27.5, 36],
  vanStopYaw: 0,
  // the guards (red) at their posts: [x, floor, z] place frame; their roles in the film
  posts: {
    monitors: [27, 0, 19.7], // (in the security room, at the monitor wall)
    hallUp: [21.5, 1, 17.2], // (the upper corridor's west end)
    roomN: [27, 1, 13.4], // (the north office upstairs)
    roomS: [29.5, 1, 20.8], // (the south office upstairs)
    labHall: [36.2, 0, 16.6], // (the ground corridor, by the lab's door)
    lab: [33.5, 0, 13.6], // (in the lab, between the benches)
    labOffice: [37.2, 0, 20.3], // (in the lab office, by the desk: he goes over it)
    gunner: [36, 1, 22.9], // (at a window of the south-east office upstairs, over the car park)
    hood: [37.2, 0, 11.4], // (at the lab's fume hood: he lets the gas in)
  },
};

/** The guards' posts in the order the film takes them (the scene's one guard team), and their weapons. */
export const GUARDS = ['monitors', 'hallUp', 'roomN', 'roomS', 'labHall', 'lab', 'labOffice', 'gunner', 'hood'];
export const GUARD_ARMS = { roomS: 'pistol', labOffice: 'unarmed', hood: 'pistol' };

const w = (o = {}) => ({ ...defaultWeather(), ...o });

/** The window objects of the building (its glazing, both storeys; tempered glass, laminated nowhere). */
export function officeBlockWindows() {
  const out = [];
  const [g, u] = OFFICE_BLOCK.floors;
  const W = OFFICE_BLOCK.W / 2, D = OFFICE_BLOCK.D / 2, t = OFFICE_BLOCK.wall;
  const win = (x, z, y, rotation, o = {}) =>
    out.push({ type: 'window', params: { width: o.width ?? 1.5, height: o.height ?? 1.9, shape: 'rect', glass: 'tempered', frame: 'aluminium', frameWidth: 0.05, inlets: 'single', wall: t + 0.1, breakAt: -1, tint: '#c8dde6' }, x: BX + x, z: BZ + z, y, rotation });
  const sill = 0.75;
  // the west facade: a window in each room's end, both storeys (the upper ones are the way in off the roof)
  for (const z of [-4, 4]) for (const y of [g, u]) win(-W + t / 2, z, y + sill, 270);
  // the south front: the ground floor's (the entrance between), the upper floor's row
  for (const x of [-11, -5.5, -2.5, 0.5, 4, 7.5, 10.5]) win(x, D - t / 2, g + sill, 0);
  for (const x of [-10.5, -8, -5.75, -2.5, 0, 2.5, 5.75, 8, 10.5]) win(x, D - t / 2, u + sill, 0);
  // the north side: the server room's and the lab's (high: the fume hood under the sill), the upper row
  for (const x of [-10, -6, 3.5, 6]) win(x, -D + t / 2, g + 1.0, 180, { height: 1.5 });
  for (const x of [-10.5, -8, -5.75, -2.5, 0, 2.5, 5.75, 8, 10.5]) win(x, -D + t / 2, u + sill, 180);
  // the east end: the lab's and the lab office's, the upper offices'
  for (const z of [-3, 5.5]) win(W - t / 2, z, g + sill, 90);
  for (const z of [-4, 4]) win(W - t / 2, z, u + sill, 90);
  return out;
}

/** The office place's objects. */
function officeObjects() {
  const P = OFFICE.posts;
  const [g, u] = OFFICE.floors;
  const lamp = (x, y, z, rotation, group, p = {}) => ({ type: 'floodLight', params: { mount: 'wall', height: 2.6, pan: 0, tilt: 75, cone: 90, range: 5, when: 'always', group, intensity: 0.7, colour: '#f4f6ff', ...p }, x, z, y, rotation });
  const cam = (name, x, y, z, p, rotation = 0) => ({ type: 'cctv', params: { name, side: 'red', cabinet: 'Cabinet A', server: 'Recorder', ...p }, x, z, y, rotation });
  return [
    // the access road along the south edge, the car park's bays (painted lines: thin roads)
    { type: 'road', params: { length: 56, width: 6, color: '#2c2d30', centreLine: true, posts: false }, x: 28, z: 45 },
    ...[16, 20, 24, 32, 36, 40].map((x) => ({ type: 'road', params: { length: 0.15, width: 5, color: '#d8d8d0', centreLine: false, posts: false }, x, z: 30.5 })),
    { type: 'officeBlock', params: { furnished: true }, x: BX, z: BZ, y: 'auto' },
    ...officeBlockWindows(),
    // the power: Cabinet A on the east wall outside (the cameras, the office's lights), Cabinet B in the server room (the lab's own supply)
    { type: 'powerCabinet', params: { name: 'Cabinet A', feeds: 'office', side: 'red' }, x: BX + 12.15, z: BZ + 3.2, y: 0, rotation: 90 },
    { type: 'powerCabinet', params: { name: 'Cabinet B', feeds: 'lab', side: 'red' }, x: BX - 11.6, z: BZ - 5.5, y: g - G0, rotation: 90 },
    { type: 'serverRack', params: { name: 'Recorder', side: 'red', analytics: false, response: 'careful' }, x: BX - 6.5, z: BZ - 6.2, y: g - G0, rotation: 0 },
    { type: 'monitorWall', params: { server: 'Recorder', side: 'red', cols: 3, rows: 2 }, x: BX - 1, z: BZ + 1.3, y: g - G0, rotation: 0 },
    // the cameras: the car park (on a pole), the entrance, the lab's door, the corridors' and the lab's domes
    cam('Car park', 47, 0, 40, { kind: 'fixed', mount: 'pole', height: 5, pan: 0, tilt: 18, fov: 70, range: 40 }, -118),
    cam('Entrance', BX - 8.5, g - G0, BZ + 7.2, { kind: 'fixed', mount: 'wall', height: 2.9, pan: 0, tilt: 25, fov: 75, range: 26, hardening: 'vandal' }, 0),
    cam('Lab door', BX + 12.2, 0, BZ - 3, { kind: 'fixed', mount: 'wall', height: 3.0, pan: 0, tilt: 22, fov: 70, range: 24 }, 55),
    cam('Corridor', BX + 4, g - G0, BZ, { kind: 'dome', mount: 'ceiling', height: 2.95, fov: 360, range: 14 }),
    cam('Lab', BX + 7, g - G0, BZ - 4, { kind: 'dome', mount: 'ceiling', height: 2.95, fov: 360, range: 12, cabinet: 'Cabinet B' }),
    cam('Upstairs', BX - 4, u - G0, BZ, { kind: 'dome', mount: 'ceiling', height: 2.95, fov: 360, range: 14 }),
    // the lights: the offices' and corridors' on Cabinet A, the lab's on Cabinet B; the car park's at dusk
    lamp(BX - 8, g - G0, BZ + 6.7, 180, 'office'),
    lamp(BX - 1, g - G0, BZ + 6.7, 180, 'office'),
    lamp(BX - 6, g - G0, BZ + 0.85, 180, 'office', { range: 8 }),
    lamp(BX - 6, u - G0, BZ + 0.85, 180, 'office', { range: 8 }),
    lamp(BX + 6, u - G0, BZ + 0.85, 180, 'office', { range: 8 }),
    lamp(BX - 8, u - G0, BZ - 6.7, 0, 'office'),
    lamp(BX - 8, u - G0, BZ + 6.7, 180, 'office'),
    lamp(BX + 5, g - G0, BZ - 6.7, 0, 'lab', { range: 7 }),
    lamp(BX + 9, g - G0, BZ - 1.3, 180, 'lab', { range: 7 }),
    lamp(BX + 9, g - G0, BZ + 6.7, 180, 'lab'),
    lamp(BX + 9, g - G0, BZ + 0.85, 180, 'lab', { range: 6 }),
    { type: 'floodLight', params: { mount: 'pole', height: 7, pan: 0, tilt: 55, cone: 100, range: 30, when: 'night', group: 'office', intensity: 1.2 }, x: 10, z: 34, rotation: 70 },
    { type: 'floodLight', params: { mount: 'pole', height: 7, pan: 0, tilt: 55, cone: 100, range: 30, when: 'night', group: 'office', intensity: 1.2 }, x: 45, z: 33, rotation: -70 },
    // cars parked in the bays
    { type: 'car', params: { bodyColor: '#8a8f96' }, x: 18, z: 33, rotation: 90 },
    { type: 'car', params: { bodyColor: '#5a1d22' }, x: 34, z: 33, rotation: 90 },
    { type: 'car', params: { bodyColor: '#1f2a3a' }, x: 38, z: 33, rotation: 90 },
    // the van (the blue team's: they board it when the film starts here)
    { type: 'car', params: { length: 5.4, width: 2.0, height: 2.3, bodyColor: '#4a5058', upholstery: '#202020', side: 'blue', powertrain: 'diesel', film: 'van' }, x: OFFICE.vanStart[0], z: OFFICE.vanStart[1], rotation: 0 },
    // the guards (one team: the film puts each at his post, OFFICE.posts; the first three with pistols or bare hands as GUARD_ARMS says)
    { type: 'enemy', params: { count: GUARDS.length, spread: 1.5, patrol: 'wander', seed: 3, skill: 'regular', weapon: 'rifle', sightRange: 30 }, x: BX + 2, z: BZ, y: OFFICE.floors[0] - G0 },
    // the blue team that comes in the van (it is the film's till the end: src/office/officeMovie.js)
    { type: 'squad', params: { unit: 'Bravo', side: 'blue', threatX: 0, threatZ: -20, size: 4, training: 'elite', skill: 'veteran', gas: 'masks', flareGun: true, ropes: 0, nvg: 'none' }, x: 8, z: 40 },
  ];
}

/** The motorway place's objects. */
function motorwayObjects() {
  const M = MOTORWAY;
  const out = [];
  const [e0, e1] = M.east, [w0, w1] = M.west;
  // (laid in the world's own ground layer: the carriageways' asphalt, the median's concrete, the verges' turf
  // (grass: render/grassFur.js draws its blades close by); the hard shoulders' edge a strip of gravel)
  const lay = (x, z, length, width, color, o = {}) => out.push({ type: 'road', params: { length, width, color, centreLine: !!o.line, posts: false, inGround: true, material: o.material ?? 'concrete' }, x, z });
  for (const x of [60, 180, 300, 340]) {
    lay(x, (e0 + e1) / 2, 120, e1 - e0, '#2a2b2e', { line: true });
    lay(x, (w0 + w1) / 2, 120, w1 - w0, '#2a2b2e', { line: true });
    lay(x, M.median, 120, w0 - e1, '#4a4b4c');
    // the verges: wet grass either side, a gravel strip along the road's edge under the guard rail
    lay(x, (e0 - 1.5) / 2, 120, e0 - 1.5, '#4a5a30', { material: 'grass' });
    lay(x, e0 - 0.75, 120, 1.5, '#5d5a52', { material: 'quarrySand' });
    lay(x, w1 + 0.75, 120, 1.5, '#5d5a52', { material: 'quarrySand' });
    lay(x, (w1 + 1.5 + M.size[2]) / 2, 120, M.size[2] - w1 - 1.5, '#4a5a30', { material: 'grass' });
  }
  out.push({ type: 'crashBarrier', params: { length: 400, kind: 'concrete' }, x: 200, z: M.median, y: 'auto' });
  for (const z of [e0 - 0.6, w1 + 0.6]) out.push({ type: 'crashBarrier', params: { length: 400, kind: 'steel' }, x: 200, z, y: 'auto' });
  for (let x = 25; x < 400; x += 50) {
    out.push({ type: 'lightMast', params: { height: 11, kind: 'road', arm: 5 }, x, z: M.median, y: 'auto' });
    // its two lanterns lit (sodium orange, it is getting dark in the rain): the lamps' light on the wet road (render/lamps.js)
    for (const s of [-1, 1]) out.push({ type: 'floodLight', params: { mount: 'wall', height: 10.7, pan: 0, tilt: 90, cone: 125, range: 18, colour: '#ffb46a', intensity: 1.4, when: 'always' }, x, z: M.median + s * 5, y: 0 });
  }
  out.push({ type: 'signGantry', params: { span: e1 - e0 + 2, signs: 2 }, x: 240, z: (e0 + e1) / 2, y: 'auto' });
  // the van with the soldiers, east along the inside lane (its crew in it: the driver and his mate)
  out.push({ type: 'car', params: { length: 5.4, width: 2.0, height: 2.3, bodyColor: '#4a5058', upholstery: '#202020', side: 'blue', crewMen: 2, powertrain: 'diesel', film: 'van' }, x: M.start[0], z: M.start[1], rotation: 0 });
  // cars the other way
  out.push({ type: 'car', params: { bodyColor: '#9aa0a6', crewMen: 1, crewKind: 'civilian', film: 'oncoming' }, x: 300, z: 25, rotation: 180 });
  out.push({ type: 'car', params: { bodyColor: '#3d5a7a', crewMen: 1, crewKind: 'civilian', film: 'oncoming' }, x: 360, z: 27.5, rotation: 180 });
  // the verges' trees (a line of poplars past the guard rail)
  for (let x = 30; x < 400; x += 38) out.push({ type: 'tree', params: { species: 'birch', height: 9, crownRadius: 2.2, seed: x }, x, z: 6 + (x % 3), y: 'auto' });
  return out;
}

/** The office movie's scene: a world of two places (only the one the film is in runs). */
export function officeScene() {
  return {
    name: 'The office raid (the movie): a van in the rain, an office building, a lab',
    description:
      'The second showcase film, played with the engine’s own systems: a van with soldiers drives along a motorway in mist and rain, its wipers going; it comes to an office building at dusk and the team gets out. One of them radios for the helicopter; it comes in and a second team fast-ropes onto the roof, goes over the edge on ropes and in through the upper windows (one with a glass breaker, one swinging in feet first); a gunfight and hand-to-hand in the corridor and the offices. The first team crosses the car park under the security cameras, cuts their power at the cabinet, blows the lab’s steel door with a charge and fights through to the lab: a man thrown over a desk, glassware and chemicals smashed, screens broken, and gas let into the lab through its ceiling vents spreading through the air; the men pull their masks on or choke. Along the way a man calls a blocked way, a gunner at a window is laser-marked and called in to the helicopter, a flare goes up for help, the parquet creaks. Esc skips to the end: you walk from the lab. src/office/officeMovie.js.',
    officeMovie: true,
    places: true,
    startZone: MOTORWAY_PLACE,
    weather: w(RAIN_WEATHER),
    timeScale: 1,
    zones: {
      [MOTORWAY_PLACE]: {
        name: 'The motorway in the rain',
        label: 'Motorway',
        group: 'officeMovie',
        origin: MOTORWAY.origin.slice(),
        world: { size: MOTORWAY.size.slice(), h: MOTORWAY.h, ground: 'soil' },
        view: { camera: [20, 6, 30], target: [40, 1, 17] },
        walkStart: { p: [20, null, 8], yaw: 0 },
        proxy: { color: '#3a3c40', height: 2, fill: 0.5 },
        objects: motorwayObjects(),
      },
      [OFFICE_PLACE]: {
        name: 'The office building and its lab',
        label: 'Office',
        group: 'officeMovie',
        origin: OFFICE.origin.slice(),
        world: { size: OFFICE.size.slice(), h: OFFICE.h, ground: 'concrete' },
        view: { camera: [10, 9, 44], target: [BX, 3, BZ] },
        walkStart: { p: [38, null, 15], yaw: Math.PI },
        proxy: { color: '#8a8c90', height: 7.5, fill: 0.3 },
        objects: officeObjects(),
      },
    },
  };
}
