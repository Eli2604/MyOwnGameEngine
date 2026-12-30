/**
 * What a model file of records adds to models/fileModel.js's hooks (FEAT-200, WP-MODELFILES4: the placements that lay
 * no voxels but agents, zones and drawn things: a gravity, time or weather zone, a wind jet or hose, a whirlpool, a cup of
 * tea, the flowers and ground cover, a spike strip, loose crates, a jet flight, a web, the monkeys, apes, giant spider,
 * kraken, submarine and dragon, the showcase men (climber, throw pair, wall runner, fight pair, actor, the patrol), a
 * furniture piece and the living room's furniture). Their shape is `records` (no voxels: fileModel lays nothing and
 * the hooks emit what it makes); this module gives the hooks the engine's code they call by name.
 *
 *   RECORD_MAKERS   `@make` makers: `dressedAs` (ai/archetypes.js: a man's clothes by a kind and a number),
 *                   `drawnPatrol` (ai/patrol.js: a path or area drawn in the editor, as a patrol's area), `placed`
 *                   (files/furniturePieces.js: a piece of furniture's bodies), `livingRoomPrims` (models/furniture.js:
 *                   the living room's sofa, table, shelf, carpet and bed), `hexToRgb` (a colour '#rrggbb' as [r, g, b])
 *   RECORD_LISTS    `optionsFrom` lists: `formations` (ai/flight.js: a jet flight's), `furniturePieces` (the kinds a
 *                   furniture piece may be: files/furniturePieces.js, not a book or a row of them)
 *   PARAM_SETS      a model file's `paramSets`: parameters shared with code (`patrol`: ai/patrol.js PATROL_PARAMS, the
 *                   drawn path and area every patrolling man has), appended to its own
 *   RULE_FILES      `@rule` values: the rules files (src/files/rules/*.json) a model file reads its numbers from
 *                   (`waterPaths`: a log's size and wood)
 *
 * Read lazily (functions): they are asked for when a model is made, after every module has run.
 * Pure: no three.js, no DOM.
 */
import { hexToRgb } from './util.js';
import { dressedAs } from '../ai/archetypes.js';
import { PATROL_PARAMS, drawnPatrol } from '../ai/patrol.js';
import { PIECE_KINDS, placed } from '../files/furniturePieces.js';
import { livingRoomPrims } from './furniture.js';
import { FORMATIONS } from '../ai/flight.js';
import WATER_PATHS from '../files/rules/waterPaths.json' with { type: 'json' };

/** `@make` makers of records (engine code a model file names). */
export const RECORD_MAKERS = { dressedAs, drawnPatrol, placed, livingRoomPrims, hexToRgb };

/** `optionsFrom` lists. */
export const RECORD_LISTS = {
  formations: () => Object.keys(FORMATIONS),
  furniturePieces: () => PIECE_KINDS.filter((k) => k !== 'book' && k !== 'bookRow'),
};

/** A model file's `paramSets`: parameters shared with code, appended to its own. */
export const PARAM_SETS = { patrol: () => PATROL_PARAMS };

/** `@rule` values: the rules files a model file reads numbers from. */
export const RULE_FILES = { waterPaths: () => WATER_PATHS };
