/**
 * The spell hall's film headless (node: test/spellHall.test.js): the one headless stage of a film
 * (cinema/filmStage.js) over the hall's one place, the world stepped alongside the film at its own dt,
 * what would be on the screen kept (captions, the hand-over).
 *
 *   const run = runSpellHall({ from, only, dt, onStep })  → { I, stage, sim, ms }
 *     from: a beat id to jump to; only: stop when the film leaves the beats listed
 */
import { cloneScene } from '../editor/sceneKeys.js';
// (its scene is its file: public/examples/scenes/spellHall/, PLAN3 HE)
import SPELL_FILE from '../../public/examples/scenes/spellHall/spellHall.scene.json' with { type: 'json' };
import { makeFilmStage, runFilm } from '../cinema/filmStage.js';
import { SpellDirector } from './spellDirector.js';
import { spellScript } from './spellFilm.js';

/** The spell hall's stage (cinema/filmStage.js: a scene of one place). */
export const makeSpellStage = (scene = cloneScene(SPELL_FILE.scene)) => makeFilmStage(scene);

/** Play the film headless, the world stepped at its dt within each step, Math.random seeded (the same film each run). */
export function runSpellHall({ stage = makeSpellStage(), script = spellScript(stage.scene.film ?? null), maxT = 1200, ...o } = {}) {
  const R = runFilm({ Director: SpellDirector, script, seed: 2412, stage, maxT, substep: true, build: true, ...o });
  return { ...R, sim: stage.sim(stage.current()) };
}
