/**
 * The films of places by kind (PLAN3 HE, FEAT-205): one path for main.js instead of a flag per film. Which kind a
 * scene plays is cinema/filmKinds.js's one check (its `film` names a kind, `film.hooks`: 'intro', 'office', 'spellHall', 'kraken';
 * or the scene has the kind's own data). Each kind: its player's options (cinema/filmPlayer.js: the sounds, the skip's label), how its
 * script is made from the scene's film (cinema/filmScript.js hydrateFilm through the kind's hooks), and
 * the place you walk from at its end. The director is the one for all (cinema/filmDirector.js), set by
 * the film's data (film.director).
 *
 *   filmKindOf(scene)   → 'intro' | 'office' | 'spellHall' | 'kraken' | null
 *   isFilm(scene)       → whether it plays a film
 *   filmOf(scene)       → the player's options with its script ({ Director, script, sound?, skipLabel? })
 *   filmEndTitle(scene) → what is said as you walk in at its end
 */
import { FilmDirector } from './filmDirector.js';
import { FILM_FLAGS, filmKindOf } from './filmKinds.js';
import { hydrateFilm } from './filmScript.js';
// (the film script's generic actions on a place's people, cars, helicopter and building: the office raid's, PLAN3 HE)
import './worldActions.js';
// (and on its ships, its shipyard and its creatures: the intro's; the place's magic, the spell hall's, is worldActions.js's)
import './vesselActions.js';
// (and a Rig bench clip played on a placed object by one of its cast: { act: 'benchPlay', who, object, anim? }, FEAT-316)
import '../rig/benchPlayWorld.js';
import OFFICE_FILE from '../../public/examples/scenes/officeMovie/officeMovie.scene.json' with { type: 'json' };
import SPELL_FILE from '../../public/examples/scenes/spellHall/spellHall.scene.json' with { type: 'json' };
import { FILM_SCENES, sceneKeyOf } from '../files/filmScenes.js';

/** The intro as the player plays it (its skip button's label and its end's title: its scene file's film, skipLabel and endTitle; its beats' and its world's events' sounds its film's sound). */
export const INTRO_FILM = { Director: FilmDirector, sound: {} };
/** The office raid as the player plays it: the rain and the hum of each beat and its world's events heard its scene file's film.sound, its script its film. */
export const OFFICE_FILM = {
  Director: FilmDirector,
  sound: {},
  skipLabel: 'Skip the film ▸▸ (Esc)',
};
/** The spell hall's film as the player plays it: the sounds of its world's events its film.sound; its script its scene file's film (FEAT-244: a beat per spell of the Magic branch). */
export const SPELL_FILM = {
  Director: FilmDirector,
  sound: { ambience: {} },
  skipLabel: 'Skip the spells ▸▸ (Esc)',
};
/** The kraken's film as the player plays it (FEAT-311): the intro's sounds of the sea, the guns and the kraken (its film.sound); its shots, beats and keys its scene file's film. */
export const KRAKEN_FILM = { Director: FilmDirector, sound: {} };

export const FILM_KINDS = {
  intro: { flag: FILM_FLAGS.intro, base: INTRO_FILM, script: (film) => hydrateFilm(film), file: FILM_SCENES.intro },
  office: { flag: FILM_FLAGS.office, base: OFFICE_FILM, script: (film) => hydrateFilm(film), file: OFFICE_FILE, endTitle: 'The lab' },
  spellHall: { flag: FILM_FLAGS.spellHall, base: SPELL_FILM, script: (film) => hydrateFilm(film), file: SPELL_FILE, endTitle: 'The spell hall' },
  kraken: { flag: FILM_FLAGS.kraken, base: KRAKEN_FILM, script: (film) => hydrateFilm(film), file: FILM_SCENES.kraken },
};

/** The kind of film a scene plays, or null (cinema/filmKinds.js: the one check). */
export { filmKindOf };
export const isFilm = (sc) => !!filmKindOf(sc);

/**
 * A film's sound (FEAT-492, WP-PAGESCENES and WP-PAGESCENES2): its kind's with each beat's ambience, its beds and one-shots,
 * and what its world's events sound as (audio/introSound.js IntroSound, eventSound), its film's data (film.sound.ambience:
 * { beatId: { beds: { kind: level }, every: { kind: [min, max] s } } }; film.sound.events: { eventType: kind | { by, sounds,
 * else? } }), each else its kind's scene file's (a scene saved before its film carried its sound).
 */
export function filmSound(F, film) {
  const own = (key) => film?.sound?.[key] ?? sceneKeyOf(F.file, 'film')?.sound?.[key];
  const ambience = own('ambience');
  const events = own('events');
  return { ...F.base.sound, ...(ambience ? { ambience } : {}), ...(events ? { events } : {}) };
}

/** The film a scene plays: its own script (scene.film, from its file or as the editor left it) through its kind's hooks. */
export function filmOf(sc) {
  const F = FILM_KINDS[filmKindOf(sc)];
  if (!F) return null;
  // (a scene of the kind without a film of its own: the kind's scene file's)
  const film = sc.film?.beats?.length ? sc.film : sceneKeyOf(F.file, 'film');
  if (!film) return { ...F.base, sound: filmSound(F, null) };
  try {
    // (its skip button's label as its film has it, any film's: FEAT-241, the intro's no longer in code)
    return { ...F.base, sound: filmSound(F, film), ...(typeof film.skipLabel === 'string' ? { skipLabel: film.skipLabel } : {}), script: F.script(film) };
  } catch (e) {
    console.warn('the film script of this scene does not play (its code hooks?):', e);
    return { ...F.base, sound: filmSound(F, film) };
  }
}
/** What is said as you walk in at a film's end: its film's endTitle (data, any film), else its kind's. */
export const filmEndTitle = (sc) => {
  const F = FILM_KINDS[filmKindOf(sc)];
  if (!F) return '';
  const film = sc.film?.beats?.length ? sc.film : sceneKeyOf(F.file, 'film');
  return (typeof film?.endTitle === 'string' ? film.endTitle : null) ?? F.endTitle ?? '';
};
