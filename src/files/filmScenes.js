import KRAKEN from '../../public/examples/scenes/kraken/kraken.scene.json' with { type: 'json' };
import INTRO from '../../public/examples/scenes/intro/intro.scene.json' with { type: 'json' };
import { applyScenePatch } from './scenePatch.js';

/**
 * The scene files of the films of places that are read in code (only files/ imports public/: src-layout.md §1), for
 * cinema/films.js (a kind's film when a scene of its kind has none of its own) and cinema/filmRuns.js (its stage
 * headless). The kraken's (FEAT-311) and the intro's (a world on the Fantasy world since FEAT-493: its film and its
 * intro are its own, in its patch); the office raid's and the spell hall's still read where they were.
 *
 *   FILM_SCENES.kraken, .intro   the scene's file (a scene, or a base and a patch)
 *   sceneKeyOf(file, key)        a key of its scene: its own, or a world on another's from its patch (a key its base
 *                                does not have: the intro's film, its intro), without reading its base
 */
export const FILM_SCENES = { kraken: KRAKEN, intro: INTRO };
export const sceneKeyOf = (file, key) => (file?.scene ? file.scene[key] : applyScenePatch(undefined, file?.patch?.[key]));
