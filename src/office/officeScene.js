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
 * The world is its scene file (public/examples/scenes/officeMovie/: its builder deleted, PLAN3 HE (d)). Positions the
 * script uses (place frames): OFFICE (the building's centre, its floors, the van's route, the guards' posts), MOTORWAY
 * (the van's lane).
 */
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
