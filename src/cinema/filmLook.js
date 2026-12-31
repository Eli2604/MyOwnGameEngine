/**
 * A film's look (PLAN3 DO; its drawn styles and lens effects: PLAN3 EL, cinema/filmStyles.js): the
 * optional `look` of a film (scene.film.look), of a sequence (movie.sequences[i].look) and of a clip
 * (its clips[j].look) or a film's beat and shot (beat.look, shot.lens). A look is a name and params
 * over the camera's own (library/models/camera.json: grade, gradeAmount, grain, vignette, bloom, exposure, …):
 *
 *   look: { grade: 'Black & white', grain: 0.4 }      (the camera's grades are its first names)
 *   look: 'Manga'                                     (a look by name: filmStyles.js LOOKS, its params)
 *   look: { style: 'manga', impact: 1 }               (a style pass by its id: filmStyles.js STYLES)
 *
 * The clip's look is over the sequence's, the sequence's over the film's; at a cut the new look comes
 * in with the picture (a dissolve, a wipe or an iris blends the two pictures, so their looks too).
 */
import { GRADES } from './look.js';
import { LOOKS, LOOK_GROUPS, presetLook } from './filmStyles.js';

/** The names the look dropdowns offer: the camera's grades (the film stocks among them), then the looks by group. */
export const LOOK_NAMES = [...Object.keys(GRADES), ...Object.keys(LOOKS)];

/** The dropdowns' groups: [[label, names]] (the grades first). */
export const LOOK_MENU = [['Grades and film stocks', Object.keys(GRADES)], ...LOOK_GROUPS.map((g) => [g, Object.keys(LOOKS).filter((n) => LOOKS[n].group === g)])];

/** The look a name stands for (a grade by its name, a look by its name, a style by its id), or the look as it is. */
export function lookNamed(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'string') return GRADES[v] ? { grade: v } : LOOKS[v] ? presetLook(v) : { style: v };
  return v;
}
/** The name of a look (its preset, style or grade) for a dropdown; '' for none. */
export function lookName(v) {
  const L = lookNamed(v);
  return L?.preset ?? L?.style ?? L?.grade ?? '';
}
/**
 * A look chosen by name over the one there (the dropdowns): what the old name set goes, what was
 * set by hand stays; '' or null: none.
 */
export function chooseLook(cur, name) {
  if (!name) return null;
  const old = lookNamed(cur) ?? {};
  const keep = { ...old };
  const was = typeof old.preset === 'string' ? presetLook(old.preset) : null;
  for (const k of Object.keys(was ?? {})) delete keep[k];
  for (const k of ['grade', 'style', 'preset']) delete keep[k];
  return { ...keep, ...lookNamed(name) };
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
