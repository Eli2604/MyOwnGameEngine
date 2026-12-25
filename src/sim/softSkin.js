/**
 * The soft skin under the clothes by patterns (FEAT-24, WP-JIGGLE; the numbers: src/files/rules/softSkin.json):
 *  - how far a garment follows the jiggle of the lumps under it (clothFollow: by its cloth's bend);
 *  - the band a tight waistband presses into his flesh (bandOf: from his garments' drapes, in the bind pose);
 *  - the press's values for the figure's shader (pressValues: the band's place, its depth and bulge by the soft tissue at
 *    his belly; the seat's flattening by the tissue of his buttocks and thighs);
 *  - whether a clip sits him on a seat (sitsOn).
 * Pure: no three.js, no figure (operator/rig.js pressStep and operator/clothFigure.js call it; the shader's part is
 * operator/jiggleShader.js).
 */
import RULES from '../files/rules/softSkin.json' with { type: 'json' };
import { CLOTH_MATERIALS } from './clothPattern.js';

export const SOFT_SKIN = RULES;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * How a garment of this cloth follows the flesh under it: [along (the share of a lump's way along his skin), press (the
 * share of a band's or a seat's press), out (the share of the way out of his skin)].
 */
export function clothFollow(mat, R = RULES.follow) {
  const bend = clamp(CLOTH_MATERIALS[mat]?.bend ?? 0.2, 0, 1);
  return [R.soft + (R.stiff - R.soft) * bend, R.press, R.out];
}

/**
 * The tight band among his garments (gs: the garments, Ds: their drapes in the same order, bind pose): the tightest
 * of those with a waistband (RULES.band.garments), its middle (m over his soles) half its height under the garment's
 * top edge. → { c, h, tight, t (the garment's type) } or null.
 */
export function bandOf(gs, Ds, R = RULES.band) {
  let best = null;
  (gs ?? []).forEach((g, i) => {
    const tight = R.garments[g?.t];
    const D = Ds?.[i];
    if (!(tight > 0) || !D?.pos || D.shell || !D.n) return;
    let top = -Infinity;
    for (let k = 0; k < D.n; k++) if (D.pos[k * 3 + 1] > top) top = D.pos[k * 3 + 1];
    if (!Number.isFinite(top)) return;
    if (!best || tight > best.tight) best = { c: top - R.half, h: R.half, tight, t: g.t };
  });
  return best;
}

/**
 * The press's values for the figure (8 floats into out: the band (its middle, half-height, depth in, bulge out; m) and
 * the seat (depth in, the sides' bulge out; m)). lumps: jiggleSpec's (each lump's soft tissue t), band: bandOf's or
 * null, sit: 0..1 (how far he is sat down).
 */
export function pressValues(lumps, band, sit = 0, out = new Float32Array(8), R = RULES) {
  out.fill(0);
  const t = (id) => lumps?.find((l) => l.id === id)?.t ?? 0;
  if (band) {
    const B = R.band;
    const depth = Math.min(B.max, B.depth * t('belly')) * clamp(band.tight ?? 1, 0, 1);
    if (depth > 0) (out[0] = band.c), (out[1] = band.h), (out[2] = depth), (out[3] = depth * B.bulge);
  }
  if (sit > 0) {
    const S = R.sit;
    const depth = Math.min(S.max, S.depth * 0.5 * (t('buttocks') + t('thighR'))) * clamp(sit, 0, 1);
    if (depth > 0) (out[4] = depth), (out[5] = depth * S.side);
  }
  return out;
}

const SIT_RE = new RegExp(RULES.sit.clips);
/** Whether a clip (its name) sits him on a seat. */
export const sitsOn = (clip) => !!clip && SIT_RE.test(clip);
/** A press eased towards where it is going over the rules' time (x now, to where it goes, dt s). */
export const easeTo = (x, to, dt, T = RULES.sit.ease) => (T > 0 ? x + (to - x) * (1 - Math.exp(-dt / T)) : to);
