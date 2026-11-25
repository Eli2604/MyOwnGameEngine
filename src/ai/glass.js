/**
 * Looking through glass: windows, glass doors, partitions (ai/perception.js sightLine lets glass
 * through, dimmed; this says how much). Pure logic, for the guards and the squads (ai/enemies.js
 * seeLine: what they see through a window before they go in), the cameras (sim/surveil.js) and
 * the reflections (ai/reflect.js: a pane is a mirror against a dark room).
 *
 * The pane's state (paneState): a window's (models/window.js params, changed at run time on
 * W.glass) or a glass door's (w.doors[k].pane):
 *   surface  clear | dirty | tinted | misted | frosted (frosted: light and shadow only, no shapes)
 *   wet      rain running down it (streaks: a little less)
 *   blind    0..1 a blind let down (slats: half down, half the view; down, none)
 *   curtain  0..1 drawn (drawn: none)
 * Each takes optical depth (PANE_TAU) off the line; a crazed laminated pane is next to opaque.
 *
 * The light (glassVeil): a pane reflects the light of the side one looks from. From the dark into
 * a lit room one sees in plainly; from a lit room into the dark one sees one's own room in the
 * glass (the veil) and little beyond; by day, from outside, the sky's glare on it hides much of a
 * dimmer room. lightLevel gives the light at a point: the sky's (w.skyLight, set by sim/surveil.js
 * from the sun; indoors a third of it) and the lit lamps' (w.lampBeams: a lit room).
 */
import { sightLine, lightAt } from './perception.js';
import { glassContrast } from './reflect.js';

/** Optical depth each state adds to a pane (on its own 0.6: perception's plain glass). */
export const PANE_TAU = { clear: 0, dirty: 0.45, tinted: 0.8, misted: 1.7, frosted: Infinity };
export const PANE_BASE = 0.6, WET_TAU = 0.35, CRAZED_TAU = 2.2;
/** A pane's reflectance on the side one looks from (two faces, a little dirt). */
export const VEIL_R = 0.15;
/** The surfaces offered for a pane (models/window.js's editor). */
export const PANE_SURFACES = Object.keys(PANE_TAU);

/** The state of the pane voxel i belongs to: { surface, wet, blind, curtain, crazed } or null (plain glass). */
export function paneState(w, i) {
  const wv = w.windowVox?.get(i);
  if (wv) {
    const W = w.windows[wv[0]];
    const g = W.glass ?? {};
    const p = W.params ?? {};
    return { surface: g.surface ?? p.surface ?? 'clear', wet: g.wet ?? p.wet ?? false, blind: g.blind ?? p.blind ?? 0, curtain: g.curtain ?? p.curtain ?? 0, crazed: !!W.panes?.[wv[1]]?.crazed };
  }
  const dt = w.doorTag?.[i];
  if (dt) return w.doors[dt - 1]?.pane ?? null;
  return w.paneStates?.get(i) ?? null;
}

/** The optical depth one pane in this state takes off a line (Infinity: nothing seen through it). */
export function paneTau(st) {
  if (!st) return PANE_BASE;
  if ((st.curtain ?? 0) >= 0.9 || (st.blind ?? 0) >= 0.95) return Infinity;
  const s = PANE_TAU[st.surface ?? 'clear'] ?? 0;
  if (s === Infinity) return Infinity;
  return PANE_BASE + s + (st.wet ? WET_TAU : 0) + (st.crazed ? CRAZED_TAU : 0) + 3 * (st.blind ?? 0) + 2.5 * (st.curtain ?? 0);
}

/**
 * What the pane's reflection of the looker's own side leaves of the view through it (0..1):
 * lightEye on his side, lightFar on the other. sunGlare: daylight on the glass outside.
 */
export function glassVeil(lightEye, lightFar, sunGlare = 0) {
  const veil = glassContrast(VEIL_R, lightEye, lightFar);
  return Math.max(0, (1 - veil) * (1 - 0.35 * Math.max(0, Math.min(1, sunGlare))));
}

/** The light at p (0..1): the sky's (indoors less), the lit lamps'. o.indoors(p) → bool. */
export function lightLevel(w, p, o = {}) {
  let L = Number.isFinite(w?.skyLight) ? w.skyLight : w?.dark ? 0.03 : 1;
  const ins = o.indoors ? o.indoors(p) : false;
  if (ins) L *= 0.35;
  if (w?.lampBeams?.length) L = Math.max(L, lightAt(w.lampBeams, p) * 0.8);
  return Math.max(0, Math.min(1, L));
}

/**
 * The line from a to b with the glass on it as it is: { clear, trans, glass, veil } (perception's
 * sightLine with the panes' states, then the light either side). o: as sightLine's (airCellAt,
 * door, foliage) and indoors(p), lightEye / lightFar (else lightLevel).
 */
export function seeThrough(w, a, b, o = {}) {
  const r = sightLine(w, a, b, { ...o, glass: true, paneTau: (i) => paneTau(paneState(w, i)) });
  if (!r.clear || !r.glass) return r;
  const Le = o.lightEye ?? lightLevel(w, a, o), Lf = o.lightFar ?? lightLevel(w, b, o);
  const outdoors = o.indoors ? !o.indoors(a) : true;
  const glare = outdoors && Le > 0.7 && Lf < Le ? (Le - Lf) : 0;
  const veil = glassVeil(Le, Lf, glare);
  return { ...r, trans: r.trans * veil, veil, clear: r.trans * veil > 0.02 };
}
