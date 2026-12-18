/**
 * The films of places by kind (PLAN3 HE, FEAT-205): one path for main.js instead of a flag per film
 * (scene.intro, scene.officeMovie, scene.spellHall). A scene is a film when its `film` names a kind
 * here (`film.hooks`: 'intro', 'office') or, for the scenes whose files have no film yet, by its old
 * flag. Each kind: its player's options (src/intro/introPlayer.js: the director, the sounds, the skip's
 * label; null: the intro's own), how its script is made from the scene's film (cinema/filmScript.js
 * hydrateFilm through the kind's hooks), and the place you walk from at its end.
 *
 *   filmKindOf(scene)   → 'intro' | 'office' | 'spellHall' | null
 *   isFilm(scene)       → whether it plays a film
 *   filmOf(scene)       → the player's options with its script ({ Director?, script?, sound?, skipLabel? })
 *   filmEndTitle(scene) → what is said as you walk in at its end
 */
import { introScript } from '../intro/introScript.js';
import { OfficeDirector } from '../office/officeMovie.js';
import { officeScript, OFFICE_SCRIPT } from '../office/officeScript.js';
import { SpellDirector } from '../spellHall/spellDirector.js';
import { spellFilm, spellScript } from '../spellHall/spellFilm.js';
import { OFFICE_AMBIENCE, officeEventSound } from '../audio/introSound.js';

/** The office raid as the intro's player plays it: its director, its script, its sound (the rain, its world's events). */
export const OFFICE_FILM = {
  Director: OfficeDirector,
  script: OFFICE_SCRIPT,
  sound: { ambience: OFFICE_AMBIENCE, eventSound: officeEventSound },
  skipLabel: 'Skip the film ▸▸ (Esc)',
};
/** The spell hall's film as the intro's player plays it: its director, the sounds of its world's events (its script from the skill tree). */
export const SPELL_FILM = {
  Director: SpellDirector,
  sound: { ambience: {}, eventSound: officeEventSound },
  skipLabel: 'Skip the spells ▸▸ (Esc)',
};

export const FILM_KINDS = {
  intro: { flag: 'intro', base: {}, script: (film) => introScript(film), endTitle: 'Wreck Point' },
  office: { flag: 'officeMovie', base: OFFICE_FILM, script: (film) => officeScript(film), endTitle: 'The lab' },
  // (the spell hall: its film made from the skill tree, over the one saved with the scene: spellHall/spellFilm.js;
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
  if (!sc.film?.beats?.length) return F.base;
  try {
    return { ...F.base, script: F.script(sc.film) };
  } catch (e) {
    console.warn('the film script of this scene does not play (its code hooks?):', e);
    return F.base;
  }
}
export const filmEndTitle = (sc) => FILM_KINDS[filmKindOf(sc)]?.endTitle ?? '';
