/**
 * The films played headless (node: their tests, the costs, the digests; PLAN3 HE): a stage over a film's scene file
 * (cinema/filmStage.js makeFilmStage) and its film played by the one director (cinema/filmDirector.js), seeded and
 * stepped as its data says (film.director: seed, substep, build).
 *
 *   playFilm({ stage, script?, from, until, only, dt, eye, onStep, maxT })   → { I, stage, ms }
 *   runIntro(o), runOffice(o), runSpellHall(o), runKraken(o)   the films of places (runSpellHall, runKraken: and the sim)
 *   makeIntroStage(scene?), makeOfficeStage(scene?), makeSpellStage(scene?), makeKrakenStage(scene?)   their stages, the scene a copy of its file's
 */
import { cloneScene } from '../editor/sceneKeys.js';
import INTRO_FILE from '../../public/examples/scenes/intro/intro.scene.json' with { type: 'json' };
import OFFICE_FILE from '../../public/examples/scenes/officeMovie/officeMovie.scene.json' with { type: 'json' };
import SPELL_FILE from '../../public/examples/scenes/spellHall/spellHall.scene.json' with { type: 'json' };
import { FILM_SCENES } from '../files/filmScenes.js';
import { makeFilmStage, runFilm } from './filmStage.js';
import { FilmDirector } from './filmDirector.js';
import { filmOf } from './films.js';

/** A film played headless on a stage: its scene's own film (cinema/films.js filmOf) unless a script is given. */
export function playFilm({ stage, script = filmOf(stage.scene)?.script, ...o }) {
  const D = script.director ?? {};
  return runFilm({ Director: FilmDirector, script, seed: D.seed ?? 1, substep: !!D.substep, build: !!D.build, stage, ...o });
}

/** The intro's stage (the docks first). */
export const makeIntroStage = (scene = cloneScene(INTRO_FILE.scene)) => makeFilmStage(scene, { place: INTRO_FILE.scene.intro.places.dock });
export const runIntro = ({ stage = makeIntroStage(), maxT = 1200, ...o } = {}) => playFilm({ stage, maxT, ...o });

/** The office raid's stage (the motorway first). */
export const makeOfficeStage = (scene = cloneScene(OFFICE_FILE.scene)) => makeFilmStage(scene, { place: OFFICE_FILE.scene.officeMovie.places.motorway });
export const runOffice = ({ stage = makeOfficeStage(), maxT = 900, ...o } = {}) => playFilm({ stage, maxT, ...o });

/** The spell hall's stage (a scene of one place); its film its scene file's. */
export const makeSpellStage = (scene = cloneScene(SPELL_FILE.scene)) => makeFilmStage(scene);
export function runSpellHall({ stage = makeSpellStage(), maxT = 1200, ...o } = {}) {
  const R = playFilm({ stage, maxT, ...o });
  return { ...R, sim: stage.sim(stage.current()) };
}

/** The kraken's stage (a scene of one place: the open sea, the frigate, the kraken deep under her; FEAT-311); its film its scene file's. */
export const makeKrakenStage = (scene = cloneScene(FILM_SCENES.kraken.scene)) => makeFilmStage(scene);
export function runKraken({ stage = makeKrakenStage(), maxT = 400, ...o } = {}) {
  const R = playFilm({ stage, maxT, ...o });
  return { ...R, sim: stage.sim(stage.current()) };
}
