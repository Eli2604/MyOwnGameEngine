// The office raid's places and marks for its tests (PLAN3 HE): its scene file's `officeMovie` (the film's places, the
// building's centre and ground, the guards' posts), the floors' tops from the building's file (models/officeBlock.js),
// and its film as the director plays it (cinema/films.js: the scene file's film through the generic actions).
import OFFICE_FILE from '../public/examples/scenes/officeMovie/officeMovie.scene.json' with { type: 'json' };
import { OFFICE_BLOCK } from '../src/models/officeBlockFile.js';
import { filmOf } from '../src/cinema/films.js';

const STAGE = OFFICE_FILE.scene.officeMovie;
export const MOTORWAY_PLACE = STAGE.places.motorway;
export const OFFICE_PLACE = STAGE.places.office;
const [BX, BZ] = STAGE.office.centre, G0 = STAGE.office.ground;
export const OFFICE = {
  ...STAGE.office,
  floors: OFFICE_BLOCK.floors.map((y) => y + G0),
  roof: OFFICE_BLOCK.roof + G0,
  at: (x, y, z) => [BX + x, G0 + y, BZ + z],
  posts: Object.fromEntries(Object.entries(STAGE.guards).map(([k, g]) => [k, g.post])),
};
export const GUARDS = Object.keys(STAGE.guards);
/** The film as played (a copy of its scene's). */
export const officeScript = (film = OFFICE_FILE.scene.film) => filmOf({ film: structuredClone(film) }).script;
export const OFFICE_SCRIPT = officeScript();
