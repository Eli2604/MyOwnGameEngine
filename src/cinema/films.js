/**
 * The films of places by kind (PLAN3 HE, FEAT-205): one path for main.js instead of a flag per film
 * (scene.intro, scene.officeMovie, scene.spellHall). A scene is a film when its `film` names a kind
 * here (`film.hooks`: 'intro', 'office') or, for the scenes whose files have no film yet, by its old
 * flag. Each kind: its player's options (cinema/filmPlayer.js: the sounds, the skip's label), how its
 * script is made from the scene's film (cinema/filmScript.js hydrateFilm through the kind's hooks), and
 * the place you walk from at its end. The director is the one for all (cinema/filmDirector.js), set by
 * the film's data (film.director).
 *
 *   filmKindOf(scene)   → 'intro' | 'office' | 'spellHall' | null
 *   isFilm(scene)       → whether it plays a film
 *   filmOf(scene)       → the player's options with its script ({ Director, script, sound?, skipLabel? })
 *   filmEndTitle(scene) → what is said as you walk in at its end
 */
import { FilmDirector } from './filmDirector.js';
import { hydrateFilm } from './filmScript.js';
// (the film script's generic actions on a place's people, cars, helicopter and building: the office raid's, PLAN3 HE)
import './worldActions.js';
// (and on its ships, its shipyard and its creatures: the intro's)
import './vesselActions.js';
import INTRO_FILE from '../../public/examples/scenes/intro/intro.scene.json' with { type: 'json' };
import OFFICE_FILE from '../../public/examples/scenes/officeMovie/officeMovie.scene.json' with { type: 'json' };
import { spellFilm, spellScript } from './spellFilm.js';
import { OFFICE_AMBIENCE, officeEventSound } from '../audio/introSound.js';

/** The intro as the player plays it. */
export const INTRO_FILM = { Director: FilmDirector, sound: {}, skipLabel: 'Skip intro ▸▸ (Esc)' };
/** The office raid as the player plays it: its sound (the rain, its world's events); its script its scene file's film. */
export const OFFICE_FILM = {
  Director: FilmDirector,
  sound: { ambience: OFFICE_AMBIENCE, eventSound: officeEventSound },
  skipLabel: 'Skip the film ▸▸ (Esc)',
};
/** The spell hall's film as the player plays it: the sounds of its world's events (its script from the skill tree). */
export const SPELL_FILM = {
  Director: FilmDirector,
  sound: { ambience: {}, eventSound: officeEventSound },
  skipLabel: 'Skip the spells ▸▸ (Esc)',
};

export const FILM_KINDS = {
  intro: { flag: 'intro', base: INTRO_FILM, script: (film) => hydrateFilm(film), file: INTRO_FILE, endTitle: 'Wreck Point' },
  office: { flag: 'officeMovie', base: OFFICE_FILM, script: (film) => hydrateFilm(film), file: OFFICE_FILE, endTitle: 'The lab' },
  // (the spell hall: its film made from the skill tree, over the one saved with the scene: cinema/spellFilm.js;
  // kept on the scene for the film pane, one beat per spell)
  spellHall: {
    flag: 'spellHall',
    base: SPELL_FILM,
    own: (sc) => {
      sc.film = spellFilm(sc.film);
      return spellScript(sc.film);
    },
    endTitle: 'The spell hall',
  },
};

/** The kind of film a scene plays, or null. */
export function filmKindOf(sc) {
  if (!sc) return null;
  for (const [k, F] of Object.entries(FILM_KINDS)) if (F.own && sc[F.flag]) return k;
  if (FILM_KINDS[sc.film?.hooks]) return sc.film.hooks;
  for (const [k, F] of Object.entries(FILM_KINDS)) if (sc[F.flag]) return k;
  return null;
}
export const isFilm = (sc) => !!filmKindOf(sc);

/** The film a scene plays: its own script (scene.film, from its file or as the editor left it) through its kind's hooks. */
export function filmOf(sc) {
  const F = FILM_KINDS[filmKindOf(sc)];
  if (!F) return null;
  if (F.own) return { ...F.base, script: F.own(sc) };
  // (a scene of the kind without a film of its own: the kind's scene file's)
  const film = sc.film?.beats?.length ? sc.film : F.file?.scene.film;
  if (!film) return F.base;
  try {
    return { ...F.base, script: F.script(film) };
  } catch (e) {
    console.warn('the film script of this scene does not play (its code hooks?):', e);
    return F.base;
  }
}
export const filmEndTitle = (sc) => FILM_KINDS[filmKindOf(sc)]?.endTitle ?? '';
