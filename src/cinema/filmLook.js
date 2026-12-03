/**
 * A film's look (PLAN3 DO; TODO item 12 plugs its drawn styles in here): the optional `look` of a
 * film (scene.film.look), of a sequence (movie.sequences[i].look) and of a clip (its clips[j].look)
 * or a film's beat and shot (beat.look, shot.lens). A look is a name and params over the camera's own
 * (models/camera.js: grade, gradeAmount, grain, vignette, bloom, exposure, whiteBalance, …):
 *
 *   look: { grade: 'Black & white', grain: 0.4 }      (the camera's grades are its first names)
 *   look: { style: 'manga', … }                       (item 12: a drawn style, its own pass; unknown
 *                                                      here, kept as it is and handed on)
 *
 * The clip's look is over the sequence's, the sequence's over the film's; at a cut the new look comes
 * in with the picture (a dissolve blends the two pictures, so their looks too).
 */
import { GRADES } from './look.js';

/** The names the look dropdowns offer: none (the camera's own), then the camera's grades. */
export const LOOK_NAMES = Object.keys(GRADES);

/** The look a name stands for (a grade by its name), or the look as it is. */
export function lookNamed(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'string') return GRADES[v] ? { grade: v } : { style: v };
  return v;
}
/** The name of a look (its grade or style) for a dropdown; '' for none. */
export function lookName(v) {
  const L = lookNamed(v);
  return L?.style ?? L?.grade ?? '';
}
/** The looks one over the other (the later wins): the camera params to lay over the camera's, or null. */
export function lookOf(...layers) {
  let out = null;
  for (const v of layers) {
    const L = lookNamed(v);
    if (L && Object.keys(L).length) out = { ...(out ?? {}), ...L };
  }
  return out;
}
