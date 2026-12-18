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
 * Positions (HALL) are the place's (no zones: the world's own frame); y is found on the ground
 * (spellHall/spellDirector.js floorAt).
 */
import { defaultWeather } from '../sim/weather.js';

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

const w = (o) => ({ ...defaultWeather(), ...o });

/** The cast's names (scriptable by name: cinema/filmScript.js agentNamed). */
export const CAST = { magus: 'Magus', ada: 'Ada', bo: 'Bo', brute1: 'Brute 1', brute2: 'Brute 2', brute3: 'Brute 3' };

/** No weapon, no kit of a soldier's (a guard's default is a rifle): a robe and a staff, or bare hands. */
const BARE = { primary: 'none', sidearm: 'none', pack: 'none', armour: 'none', helmet: false, radio: 'none', nvg: false, frag: 0, flash: 0, smoke: 0, knife: false, torch: false };

const man = (name, archetype, at, o = {}) => ({
  type: 'enemy',
  params: { count: 1, spread: 0, weapon: 'unarmed', patrol: 'area', patrolWidth: 1, patrolDepth: 1, hearing: 0, sightRange: 5, fov: 60, flashlight: false, agent: { name, archetype, kit: BARE, ...o } },
  x: at[0],
  z: at[1],
  y: 'auto',
});

function hallObjects() {
  const H = HALL;
  const out = [
    // the courtyard's ground: paving, a lawn round the pond, the pond itself (its water: sim/waterBody.js)
    {
      type: 'terrain',
      params: {
        width: H.size[0], depth: H.size[2], base: 1.5, surface: 'grass', moisture: 0.25, edge: 0,
        areas: [
          { name: 'Court', shape: 'rectangle', x: 4, z: 0, width: 26, depth: 24, height: 0, slope: 0, surface: 'paving' },
          { name: 'Pond', shape: 'ellipse', x: H.pond[0] - H.size[0] / 2, z: H.pond[1] - H.size[2] / 2, width: 7, depth: 5.5, height: -1.3, slope: 1.6, surface: 'water', level: -0.2 },
        ],
      },
      x: H.size[0] / 2,
      z: H.size[2] / 2,
    },
    // the walls of four materials
    { type: 'wall', params: { length: 4.5, height: 2.6, thickness: 0.5, material: 'stone' }, x: H.walls.stone[0], z: H.walls.stone[1], y: 'auto' },
    { type: 'wall', params: { length: 4.5, height: 2.6, thickness: 0.5, material: 'brick' }, x: H.walls.brick[0], z: H.walls.brick[1], y: 'auto' },
    { type: 'wall', params: { length: 4.5, height: 2.6, thickness: 0.25, material: 'wood' }, x: H.walls.wood[0], z: H.walls.wood[1], y: 'auto' },
    { type: 'wall', params: { length: 4.5, height: 2.6, thickness: 0.25, material: 'steel' }, x: H.walls.steel[0], z: H.walls.steel[1], y: 'auto' },
    // the house with its door (facing the court: +z)
    { type: 'villageHouse', params: { width: 6, depth: 4.5, storeys: 1, ground: 'stone', roof: 'tiles', plasterColor: 'white', seed: 24 }, x: H.house[0], z: H.house[1], y: 'auto' },
    // the dummies
    ...H.dummies.map(([x, z]) => ({ type: 'trainingDummy', params: {}, x, z, y: 'auto' })),
    // a smoking brazier, a wood pile, two trees
    { type: 'brazier', params: { height: 0.95, radius: 0.35, smoke: 1.1 }, x: H.brazier[0], z: H.brazier[1], y: 'auto' },
    { type: 'woodPile', params: { arrangement: 'stack', logs: 10, logLength: 1.2, logRadius: 0.12, moisture: 0.15, stones: false }, x: H.woodPile[0], z: H.woodPile[1], y: 'auto' },
    ...H.trees.map(([x, z], k) => ({ type: 'tree', params: { species: k ? 'pine' : 'birch', height: 6.5, crownRadius: 2.2, seed: 41 + k }, x, z, y: 'auto' })),
    // what can be lifted (rigid bodies)
    { type: 'furniturePiece', params: { kind: 'chair', variant: 'wooden' }, x: H.props.chair[0], z: H.props.chair[1], y: 'auto' },
    { type: 'furniturePiece', params: { kind: 'sideTable' }, x: H.props.sideTable[0], z: H.props.sideTable[1], y: 'auto' },
    { type: 'furniturePiece', params: { kind: 'vase' }, x: H.props.vase[0], z: H.props.vase[1], y: 'auto' },
    { type: 'furniturePiece', params: { kind: 'pot' }, x: H.props.pot[0], z: H.props.pot[1], y: 'auto' },
    // what the spell book pulls in and a force push knocks about (loose things, not furniture)
    { type: 'looseProps', params: { kind: 'crate', count: 3, spacing: 1.1 }, x: H.crates[0], z: H.crates[1], y: 'auto' },
    // the magician (no tree of his own: every act, so every node of the Magic branch, a spell added
    // later too), his apprentices (robed, no spells), the brutes, the dog
    man(CAST.magus, 'magician', H.mark, { skill: 'elite' }),
    man(CAST.ada, 'magician', H.apprentices.ada, { skills: [] }),
    man(CAST.bo, 'magician', H.apprentices.bo, { skills: [] }),
    ...Object.entries(H.brutes).map(([k, at]) => man(CAST[k], 'soldier', at, { skills: [] })),
    { type: 'dog', params: { breed: 'shepherd', name: 'Grim', start: 'guard', side: 'blue' }, x: H.dog[0], z: H.dog[1], y: 'auto' },
  ];
  return out;
}

/** The spell hall's scene. Its film (scene.film) is made from the skill tree when it plays (main.js). */
export function spellHallScene() {
  return {
    name: 'The spell hall: a magician casts every spell of the skill tree',
    description:
      'A courtyard under an open sky where a magician steps through every node of the skill tree’s Magic branch, one spell after the other, each at a target fit for it: a gust at a smoking brazier, a fire bolt into a straw dummy, a ward of mist, a chair lifted and thrown at the wooden wall, a blink, his circle made unseen (the dog still smells them), a brute lifted and flung into the pond, the storm wind, fog, a clear sky, rain, snow, hail, the day turned, a gravity zone dispelled, weightless, light and heavy gravity, a lift, a well, a push, slow time, haste and a stasis. A caption names each spell and its node; the area is put back as it was before the next. The film pane lists one beat per spell (jump to any); Esc skips to the end and you walk the hall. Walls of stone, brick, wood and steel, a house with a door, a pond, training dummies, brutes, his apprentices, a dog, things to lift. src/spellHall/.',
    spellHall: true,
    world: { size: HALL.size.slice(), h: HALL.h, ground: 'stone' },
    weather: w(HALL_WEATHER),
    timeScale: 1,
    view: { camera: [18, 8, 33], target: [18, 2.5, 13], edge: 'grass' },
    walkStart: { p: [18, null, 24], yaw: Math.PI },
    objects: hallObjects(),
  };
}
