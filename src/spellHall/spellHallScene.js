/**
 * The spell hall (?scenario=spellHall; PLAN3 DW): a courtyard under
 * an open sky where a magician casts every spell of the skill tree's Magic branch, one after the
 * other, each at a target fit for it (src/spellHall/spellFilm.js), so each can be looked at.
 *
 *  - north: a row of walls of four materials (stone, brick, wood, steel) to strike and throw at;
 *  - north-east: a small stone house with its plank door (sim/doors.js) and windows;
 *  - west: a pond (the shared water: sim/waterBody.js) to throw a man into, to rain on;
 *  - east: three training dummies of straw (models/trainingDummy.js: they burn) and three brutes
 *    (unarmed men: lifted, pinned, floated, slowed, flung); a dog by them (the nose that finds the
 *    unseen);
 *  - middle: the magician's mark, his two apprentices beside it (his side: an invisibility on his
 *    circle, a haste round his team);
 *  - west of the mark: a chair, a side table, a vase and a pot to lift (telekinesis: rigid bodies,
 *    sim/furniture.js); a smoking brazier (a gust, the storm wind) and a wood pile; two trees for
 *    the wind.
 *
 * The world is its scene file (public/examples/scenes/spellHall/: its builder deleted, PLAN3 HE (d)). Positions
 * (HALL) are the place's (no zones: the world's own frame); y is found on the ground (spellHall/spellDirector.js floorAt).
 */

/** Where everything stands (x, z). */
export const HALL = {
  size: [36, 10, 26],
  h: 0.25,
  // the top of the court's paving (the terrain's base 1.5 and its voxel): the cameras' heights over it
  ground: 1.75,
  // the magician's mark, facing north (yaw π: towards −z)
  mark: [18, 17],
  markYaw: Math.PI,
  apprentices: { ada: [15.8, 18.6], bo: [20.2, 18.6] },
  walls: { stone: [6, 4.5], brick: [12, 4.5], wood: [18, 4.5], steel: [24, 4.5] },
  house: [31, 5.5],
  door: [31, 8.2],
  pond: [6.5, 16],
  dummies: [[25, 12.5], [27.5, 14.5], [25, 16.5]],
  brutes: { brute1: [27.5, 19.5], brute2: [30, 21], brute3: [27, 22.5] },
  dog: [23.5, 21.5],
  brazier: [13, 10.5],
  woodPile: [21, 10],
  props: { chair: [11.5, 15], sideTable: [10.5, 17.5], vase: [12.8, 17.8], pot: [12.2, 19.6] },
  // (loose crates behind him to his left, for the spell book to pull in: world.loose, models/looseProps.js)
  crates: [15, 21.5],
  trees: [[3, 23], [33, 24]],
};

/** The hall's weather: a bright, still autumn afternoon (each spell's change is plain against it). */
export const HALL_WEATHER = { time: 14.5, day: 270, clock: 'fixed', ambient: 16, humidity: 0.55, windSpeed: 1.2, windDir: 200, rain: 0, fog: 0, clouds: 0.25, cloudKind: 'cumulus', sunshine: 0.85, lightning: 0, season: 'autumn' };

/** The cast's names (scriptable by name: cinema/filmScript.js agentNamed). */
export const CAST = { magus: 'Magus', ada: 'Ada', bo: 'Bo', brute1: 'Brute 1', brute2: 'Brute 2', brute3: 'Brute 3' };
