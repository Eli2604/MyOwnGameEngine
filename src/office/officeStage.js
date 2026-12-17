/**
 * The office movie headless (node: test/officeMovie.test.js, the costs): a stage for
 * src/office/officeMovie.js over the office movie's two places (createSimulation of each, built the
 * first time), the one that plays stepped, what would be on the screen kept (captions, lines, the
 * hand-over). As src/intro/introStage.js is the intro's.
 *
 *   const run = runOffice({ from, until, dt, onStep })  → { I, stage, ms: { beatId: { steps, ms, max } } }
 */
import { cloneScene } from '../editor/sceneKeys.js';
// (its scene is its file: public/examples/scenes/officeMovie/, PLAN3 HE)
import OFFICE_FILE from '../../public/examples/scenes/officeMovie/officeMovie.scene.json' with { type: 'json' };
import { makeFilmStage, runFilm } from '../cinema/filmStage.js';
import { OfficeDirector } from './officeMovie.js';
import { OFFICE_SCRIPT } from './officeScript.js';
import { MOTORWAY_PLACE } from './officeScene.js';

/** The office raid's stage (cinema/filmStage.js: the one headless stage of a film of places), the motorway first. */
export const makeOfficeStage = (scene = cloneScene(OFFICE_FILE.scene)) => makeFilmStage(scene, { place: MOTORWAY_PLACE });

/** Play the film headless, the world stepped alongside at dt, Math.random seeded (the same film each run). */
export function runOffice({ stage = makeOfficeStage(), maxT = 900, ...o } = {}) {
  return runFilm({ Director: OfficeDirector, script: OFFICE_SCRIPT, seed: 1990, stage, maxT, ...o });
}
