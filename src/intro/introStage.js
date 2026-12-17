/**
 * The intro movie headless (node: test/introMovie.test.js, the costs): a stage for
 * src/intro/introMovie.js that builds the places it plays in from the intro's scene
 * (createSimulation of each zone, built the first time), runs the one that plays, and keeps
 * what would be on the screen (the captions, the lines, the hand-over).
 *
 *   const run = runIntro({ until: 'pirates' | null, from: 'dock', dt: 0.2 })
 *     → { I, stage, ms: { beatId: { steps, ms } } }
 */
import { cloneScene } from '../editor/sceneKeys.js';
// (its scene is its file: public/examples/scenes/intro/, PLAN3 HE)
import INTRO_FILE from '../../public/examples/scenes/intro/intro.scene.json' with { type: 'json' };
import { makeFilmStage, runFilm } from '../cinema/filmStage.js';
import { IntroDirector } from './introMovie.js';
import { INTRO_SCRIPT } from './introScript.js';
import { DOCK_PLACE } from './introScene.js';

/** The intro's stage (cinema/filmStage.js: the one headless stage of a film of places), the docks first. */
export const makeNodeStage = (scene = cloneScene(INTRO_FILE.scene)) => makeFilmStage(scene, { place: DOCK_PLACE });

/**
 * Play the movie headless, the world stepped alongside at dt (s), Math.random seeded for the run.
 * from: the beat it starts at; until: the beat it stops before (null: to the end); eye: where the
 * camera is for the sails' level of detail (true: the shot's camera; false: far off, no cloth).
 * onStep(I, sim): after each step.
 */
export function runIntro({ stage = makeNodeStage(), maxT = 1200, ...o } = {}) {
  return runFilm({ Director: IntroDirector, script: INTRO_SCRIPT, seed: 1780, stage, maxT, ...o });
}
