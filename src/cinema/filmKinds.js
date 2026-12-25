/**
 * Which scenes play a film of places, and of which kind (FEAT-205: one check for all, in place of the flags each
 * reader tested itself: editor/sceneFile.js's movie and default start, editor/assistantScripts.js's film player,
 * cinema/films.js's kinds). A kind is named by the scene's film (`film.hooks`: 'intro', 'office', 'spellHall', 'kraken') or by
 * the scene's own data for it (scene.intro, scene.officeMovie, scene.spellHall, scene.krakenFilm).
 *
 *   FILM_FLAGS          { kind: the scene's key for its data }
 *   filmKindOf(scene)   → 'intro' | 'office' | 'spellHall' | 'kraken' | null
 *   playsFilm(scene)    → whether it plays one
 *
 * Pure: no three.js, no DOM, no imports (the scene files' reader uses it in node).
 */
export const FILM_FLAGS = { intro: 'intro', office: 'officeMovie', spellHall: 'spellHall', kraken: 'krakenFilm' };
/** The kind of film a scene plays, or null. */
export function filmKindOf(sc) {
  if (!sc) return null;
  if (FILM_FLAGS[sc.film?.hooks]) return sc.film.hooks;
  for (const [k, flag] of Object.entries(FILM_FLAGS)) if (sc[flag]) return k;
  return null;
}
export const playsFilm = (sc) => !!filmKindOf(sc);
