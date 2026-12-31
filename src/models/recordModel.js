/**
 * What a model file of records adds to models/fileModel.js's hooks (FEAT-200, WP-MODELFILES4: the placements that lay
 * no voxels but agents, zones and drawn things: a gravity, time or weather zone, a wind jet or hose, a whirlpool, a cup of
 * tea, the flowers and ground cover, a spike strip, loose crates, a jet flight, a web, the monkeys, apes, giant spider,
 * kraken, submarine and dragon, the showcase men (climber, throw pair, wall runner, fight pair, actor, the patrol), a
 * furniture piece and the living room's furniture; WP-MODELFILES4B: a group of the Groups library, a formation, a squad,
 * enemies, animals, a dog, sea life, cavalry, a helicopter, the SUV, a film camera, a light, a sitter, an imported
 * object, a scanned prop, a statue and a cart, ball or crate). Their shape is `records` (fileModel lays nothing and the
 * hooks emit what it makes); this module gives the hooks the engine's code they call by name.
 *
 *   RECORD_MAKERS   `@make` makers: `dressedAs` (ai/archetypes.js: a man's clothes by a kind and a number),
 *                   `drawnPatrol` (ai/patrol.js: a path or area drawn in the editor, as a patrol's area), `placed`
 *                   (files/furniturePieces.js: a piece of furniture's bodies), `livingRoomPrims` (world/gen/building/furniture.js:
 *                   the living room's sofa, table, shelf, carpet and bed), `hexToRgb` (a colour '#rrggbb' as [r, g, b]),
 *                   `hexRgb` (the same, white when none or not a colour: a village prop's tint, WP-AUDITPORT5);
 *                   (WP-MODELFILES4B) the men's: `squadMen` and `squadPreset` (ai/squadMen.js, ai/squadSkills.js),
 *                   `guardKit`, `guardWeapon`, `trackSpecOf`, `guardAgentFields` (ai/guardMen.js), `personAnimal` (a placed
 *                   person's animal on a leash or free, ai/animalLink.js; FEAT-481), `fullKit`,
 *                   `archetypeKit`, `sculptedLooks`, `sculptBody`, `hasSculpt`, `primaryLoadout` (ai/loadout.js,
 *                   ai/archetypes.js), `drillOf`, `drillSlots`, `slotWorld`, `drillTree`, `drillName`, `pointXZ`
 *                   (ai/formations.js, ai/drillMen.js), `routeOf` (a route 'x,z; x,z'), `exampleAgent`
 *                   (ai/kitAgents.js), `designBody`, `randomBody` (sim/bodyDesign.js), `normalizeGroom` (sim/groom.js);
 *                   the animals': `speciesOf`, `breedOf` (files/creatures.js), `tackParam`, `rides` (sim/animalTack.js),
 *                   `seedRng` (sim/rng.js parkMiller: a seed's generator) and `draw` (its next draw, in
 *                   turn: sim/rng.js); a group: `expandGroup`, `groupChildren` (models/groupExpand.js); the things laid
 *                   from their objects: `importedBuild` (models/importedObject.js), `solidBoxes` (a library object's
 *                   solid as boxes: the statue); and `yawToward` (the
 *                   heading from a point to the origin), `words`, `lines`, `count`, `includes`, `isObject`, `jsonCopy`
 *   RECORD_LISTS    `optionsFrom` lists: `formations` (ai/flight.js: a jet flight's), `furniturePieces` (the kinds a
 *                   furniture piece may be: files/furniturePieces.js, not a book or a row of them); (WP-MODELFILES4B)
 *                   the men's, the creatures', the camera's and the light's (below)
 *   PARAM_SETS      a model file's `paramSets`: parameters shared with code (`patrol`: ai/patrol.js PATROL_PARAMS, the
 *                   drawn path and area every patrolling man has; `squadWeapons`: ai/squadMen.js, a squad's weapon per
 *                   role), appended to its own
 *   (FEAT-490, WP-AUDITPORT4) the generators kept in code by the user's decision as thin model files (tree.json,
 *                   climbRock.json, vegetation.json): the makers `treeBuild` (models/tree.js) and `climbRockBuild`
 *                   (models/climbRock.js), the lists `treeKinds`, `rockKinds`, `rockGrades`, the set `vegetation` (the
 *                   vegetation fields a terrain area and a patch share: models/vegetation.js VEG_PARAMS)
 *   RULE_FILES      `@rule` values: the rules files (src/files/rules/*.json) a model file reads its numbers from
 *                   (`waterPaths`: a log's size and wood; `animalTack`, `seaLife`, `scannedProps`, `suvParts`; `coast`:
 *                   the Port city's coast file, public/examples/scenes/portCity/coast.json by src/files/coastFile.js;
 *                   `cityBuilding`, `cityRules`: the city building's, WP-CITYFILES3)
 *
 * Read lazily (functions): they are asked for when a model is made, after every module has run.
 * Pure: no three.js, no DOM.
 */
import { hexToRgb, hexRgb } from './util.js';
import { dressedAs, archetypeKit, sculptedLooks, sculptBody, SCULPTS, ARCHETYPE_KEYS } from '../ai/archetypes.js';
import { PATROL_PARAMS, drawnPatrol } from '../ai/patrol.js';
import { PIECE_KINDS, placed } from '../files/furniturePieces.js';
import { livingRoomPrims } from '../world/gen/building/furniture.js';
import { FORMATIONS } from '../ai/flight.js';
import WATER_PATHS from '../files/rules/waterPaths.json' with { type: 'json' };
// (WP-AUDITPORT3: the Port city's coast file, src/files/coastFile.js: the sea-only coast's numbers, portLand.json)
import { COAST } from '../files/coastFile.js';
// (WP-MODELFILES4B)
import TACK from '../files/rules/animalTack.json' with { type: 'json' };
import SCANNED from '../files/rules/scannedProps.json' with { type: 'json' };
import SUV from '../files/rules/suvParts.json' with { type: 'json' };
import SEA from '../files/rules/seaLife.json' with { type: 'json' };
// (FEAT-486 WP-AUDITPORT5: the village props' numbers, the fence's bays: library/models/villageProp.json reads them)
import VILLAGE_PROPS from '../files/rules/villageProps.json' with { type: 'json' };
// (FEAT-489 WP-CITYFILES3: the city building's numbers, its doors', stairs' and labels, and its plan's walls and stair core)
import CITY_BUILDING from '../files/rules/cityBuilding.json' with { type: 'json' };
import CITY_RULES from '../files/rules/cityRules.json' with { type: 'json' };
import { squadMen, SQUAD_WEAPON_PARAMS } from '../ai/squadMen.js';
import { squadPreset } from '../ai/squadSkills.js';
import { guardKit, guardWeapon, trackSpecOf, guardAgentFields } from '../ai/guardMen.js';
import { personAnimal } from '../ai/animalLink.js';
import { fullKit, PRIMARY, ARMOUR, PACK, RADIO } from '../ai/loadout.js';
import { LEVELS } from '../ai/experience.js';
import { DRILL_KEYS, ORDER_KEYS, drillSlots, slotWorld } from '../ai/formations.js';
import { drillTree, drillOf, drillName, pointXZ } from '../ai/drillMen.js';
import { exampleAgent, AGENT_EXAMPLE_IDS } from '../ai/kitAgents.js';
import { SIDES, UNITS } from '../ai/groups.js';
import { FACTION_IDS } from '../ai/factions.js';
import { DESIGN_KEYS, designBody, randomBody } from '../sim/bodyDesign.js';
import { normalizeGroom } from '../sim/groom.js';
import { THROWS } from '../sim/traceMap.js';
import { PORTRAIT_DRESS } from '../sim/portrait.js';
import { tackParam, rides } from '../sim/animalTack.js';
import { parkMiller } from '../sim/rng.js';
import { PROP_KINDS } from '../sim/groundProps.js';
import { SPECIES, COAT_OPTIONS, BREEDS } from '../files/creatures.js';
import { expandGroup, groupChildren } from './groupExpand.js';
import { importedBuild } from './importedObject.js';
// (FEAT-490 WP-AUDITPORT4: the generators kept in code by the user's decision as thin model files: their builds, lists and the
// vegetation's fields)
import { treeBuild } from './tree.js';
import { climbRockBuild, ROCK_KINDS, GRADES as ROCK_GRADES } from './climbRock.js';
import { VEG_PARAMS } from './vegetation.js';
import { TREE_KINDS } from '../sim/treeKinds.js';
import { objectEntry } from './buildingFile.js';
import { SENSORS, LENSES, FRAMES } from '../cinema/lens.js';
import { GRADES } from '../cinema/look.js';
import { STYLE_IDS } from '../cinema/filmStyles.js';
import { MOVES, SUBJECTS } from '../cinema/rig.js';
import { EASE_NAMES } from '../cinema/keyframes.js';
import { FRAMING_NAMES } from '../cinema/aim.js';
import { TONE_CURVES } from '../render/toneCurve.js';
import { PATH_ENDS, PATH_TIMINGS } from '../cinema/path.js';
import { LIGHT_KINDS, LIGHT_WHEN, LIGHT_SEASONS } from '../sim/lightWhen.js';

/** A route 'x,z; x,z; …' (m) as [[x, z], …] (pairs that are not two numbers left out). */
const routeOf = (s) => String(s ?? '0,0').split(';').map((q) => q.split(',').map(Number)).filter((q) => q.length === 2 && q.every(Number.isFinite));

/**
 * A library object's solid (its entry's `solid`: { cell, origin, dims, bits }, the scan's solid shape as cells, read by
 * models/buildingFile.js objectEntry) as boxes at a scale, hidden, of a material and colour; those of its lowest layer
 * (a cell and a half up) anchored: it stands on its base. null when the object is not read.
 */
function solidBoxes(file, scale, material, color) {
  const solid = objectEntry(file)?.solid;
  if (!solid) {
    console.warn(`solidBoxes: ${file} is not read (models/buildingFile.js loadObjectEntries)`);
    return null;
  }
  const { cell, origin, dims, bits } = solid;
  const b = typeof atob === 'function' ? Uint8Array.from(atob(bits), (ch) => ch.charCodeAt(0)) : Uint8Array.from(Buffer.from(bits, 'base64'));
  const k = scale;
  const c = cell * k;
  const prims = [];
  let lowest = Infinity;
  for (let z = 0; z < dims[2]; z++)
    for (let y = 0; y < dims[1]; y++)
      for (let x = 0; x < dims[0]; x++) {
        const i = x + dims[0] * (y + dims[1] * z);
        if (!(b[i >> 3] & (1 << (i & 7)))) continue;
        const x0 = (origin[0] + x * cell) * k;
        const y0 = (origin[1] + y * cell) * k;
        const z0 = (origin[2] + z * cell) * k;
        lowest = Math.min(lowest, y0);
        prims.push({ shape: 'box', min: [x0, y0, z0], max: [x0 + c, y0 + c, z0 + c], material, color: color.slice(), hidden: true });
      }
  for (const q of prims) if (q.min[1] < lowest + c * 1.5) q.anchored = true;
  return prims;
}

/** `@make` makers of records (engine code a model file names). */
export const RECORD_MAKERS = {
  dressedAs, drawnPatrol, placed, livingRoomPrims, hexToRgb, hexRgb,
  // (WP-MODELFILES4B: the men)
  squadMen, squadPreset, guardKit, guardWeapon, trackSpecOf, guardAgentFields, personAnimal, fullKit, archetypeKit, sculptedLooks, sculptBody,
  hasSculpt: (key) => !!SCULPTS[key],
  primaryLoadout: (primary) => PRIMARY[primary]?.loadout ?? 'rifle',
  drillOf, drillSlots, slotWorld, drillTree, drillName, pointXZ, routeOf, exampleAgent, designBody, randomBody, normalizeGroom,
  // (the animals: their tack, a seed's draws in turn)
  tackParam, rides,
  seedRng: parkMiller,
  draw: (R) => R(),
  speciesOf: (k) => SPECIES[k] ?? null,
  breedOf: (k) => BREEDS[k] ?? null,
  isObject: (v) => v != null && typeof v === 'object',
  // (a group; the things laid from their objects)
  expandGroup, groupChildren, importedBuild, solidBoxes,
  // (small helpers: a heading, words and lines of a text, a list's length, whether it holds a value, a deep copy)
  yawToward: (x, z) => Math.atan2(-x, -z) || 0,
  words: (s) => String(s ?? '').split(/[ ,]+/).filter(Boolean),
  lines: (s) => String(s ?? '').split('|').map((q) => q.trim()).filter(Boolean),
  count: (L) => (L?.length ?? 0),
  includes: (L, x) => (Array.isArray(L) ? L.includes(x) : false),
  jsonCopy: (v) => JSON.parse(JSON.stringify(v ?? {})),
  // (FEAT-490: the generators kept in code, built by name from their model files with the placement's parameters and the
  // build's context ({ "@buildCtx": true }): the tree (models/tree.js), the climbing rock (models/climbRock.js))
  treeBuild, climbRockBuild,
};

/** `optionsFrom` lists. */
export const RECORD_LISTS = {
  formations: () => Object.keys(FORMATIONS),
  furniturePieces: () => PIECE_KINDS.filter((k) => k !== 'book' && k !== 'bookRow'),
  // (WP-MODELFILES4B: the men's)
  archetypes: () => ARCHETYPE_KEYS,
  squadSkills: () => ['mixed', ...LEVELS],
  armourLevels: () => Object.keys(ARMOUR).filter((k) => k !== 'none'),
  armours: () => Object.keys(ARMOUR),
  squadPacks: () => ['role', ...Object.keys(PACK)],
  packs: () => Object.keys(PACK),
  radios: () => Object.keys(RADIO),
  drills: () => DRILL_KEYS,
  drillOrders: () => ORDER_KEYS,
  groupSides: () => Object.keys(SIDES),
  groupFactions: () => ['', 'neutral', ...FACTION_IDS],
  callSigns: () => UNITS,
  portraitDress: () => PORTRAIT_DRESS,
  bodyDesigns: () => ['none', ...DESIGN_KEYS, 'random'],
  agentExamples: () => ['none', ...AGENT_EXAMPLE_IDS],
  throws: () => ['none', ...Object.keys(THROWS)],
  // (the creatures')
  species: () => Object.keys(SPECIES),
  animalCoats: () => COAT_OPTIONS,
  dogBreeds: () => Object.keys(BREEDS),
  seaKinds: () => Object.keys(SEA.kinds),
  horseCoats: () => SPECIES.horse?.coats ?? ['bay'],
  propKinds: () => PROP_KINDS,
  scannedAssets: () => Object.keys(SCANNED.assets),
  // (the film camera's: cinema/)
  lenses: () => Object.keys(LENSES),
  sensors: () => Object.keys(SENSORS),
  letterboxes: () => ['lens', ...Object.keys(FRAMES)],
  grades: () => Object.keys(GRADES),
  filmStyles: () => ['none', ...STYLE_IDS],
  cameraMoves: () => MOVES,
  cameraSubjects: () => SUBJECTS,
  eases: () => EASE_NAMES,
  framings: () => FRAMING_NAMES,
  toneCurves: () => ['default', ...TONE_CURVES],
  pathEnds: () => PATH_ENDS,
  pathTimings: () => PATH_TIMINGS,
  // (the light's: sim/lightWhen.js)
  lightKinds: () => Object.keys(LIGHT_KINDS),
  lightWhen: () => LIGHT_WHEN,
  lightSeasons: () => LIGHT_SEASONS,
  // (FEAT-490: the tree's kinds, the climbing rock's kinds and grades)
  treeKinds: () => Object.keys(TREE_KINDS),
  rockKinds: () => Object.keys(ROCK_KINDS),
  rockGrades: () => Object.keys(ROCK_GRADES),
};

/** A model file's `paramSets`: parameters shared with code, appended to its own. */
export const PARAM_SETS = { patrol: () => PATROL_PARAMS, squadWeapons: () => SQUAD_WEAPON_PARAMS, vegetation: () => VEG_PARAMS };

/** `@rule` values: the rules files a model file reads numbers from. */
export const RULE_FILES = { waterPaths: () => WATER_PATHS, animalTack: () => TACK, seaLife: () => SEA, scannedProps: () => SCANNED, suvParts: () => SUV, coast: () => COAST, villageProps: () => VILLAGE_PROPS, cityBuilding: () => CITY_BUILDING, cityRules: () => CITY_RULES };
