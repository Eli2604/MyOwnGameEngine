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
 *                  to its drawing), `composeWhen` (models/lightWhen.js: a lamp's hours), `groundPropSpec` and
 *                  `propBase` (models/groundProp.js, sim/groundProps.js: a pushed crate, its rig's base), `wireTopping`
 *                  (sim/wire.js: the wire along a wall's top), `parseAims` (the gun rest's aim points from its text),
 *                  `windowHalf` (sim/windowShape.js: a window's opening's half width at a height)
 *   SHAPE_LISTS    `optionsFrom` lists: `chairKinds` (files/furniturePieces.js), `toppings` (sim/wire.js), `lampWhen` and
 *                  `lampSeasons` (models/lightWhen.js and the alarm's), `glassTypes` and `windowFrames` (sim/windowShape.js)
 *   SHAPE_RULES    `@rule` values: `chairKinds` (the furniture pieces' file's chair kinds), `failure`
 *                  (src/files/rules/failure.json: the sheets' thickness), `glassTypes` (sim/windowShape.js)
 *
 * Read lazily (functions): they are asked for when a model is made, after every module has run.
 * Pure: no three.js, no DOM.
 */
import { CHAIR_KINDS } from '../files/furniturePieces.js';
import { composeWhen, SEASONS, WHEN_MODES } from './lightWhen.js';
import { groundPropSpec } from './groundProp.js';
import { PROP_RIGS, propGround } from '../sim/groundProps.js';
import { wireTopping, TOPPINGS } from '../sim/wire.js';
import { GLASS_TYPES, FRAMES, insideOutline } from '../sim/windowShape.js';
import FAILURE from '../files/rules/failure.json' with { type: 'json' };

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

/** `@make` makers of shapes (engine code a model file names). */
export const SHAPE_MAKERS = { parkMiller, serial, composeWhen, groundPropSpec, propBase, wireTopping, parseAims, windowHalf };

/** `optionsFrom` lists. */
export const SHAPE_LISTS = {
  chairKinds: () => Object.keys(CHAIR_KINDS),
  toppings: () => TOPPINGS,
  lampWhen: () => [...WHEN_MODES, 'hours', 'alarm'],
  lampSeasons: () => ['all', ...SEASONS],
  glassTypes: () => Object.keys(GLASS_TYPES),
  windowFrames: () => Object.keys(FRAMES),
};

/** `@rule` values: the tables and rules files a model file of shapes reads numbers from. */
export const SHAPE_RULES = { chairKinds: () => CHAIR_KINDS, failure: () => FAILURE, glassTypes: () => GLASS_TYPES };
