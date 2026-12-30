import { CARD_RULES } from './hairCards.js';
import { BROWS } from '../sim/groom.js';

/**
 * The brows drawn by distance (WP-BROWHAIRS, round 423; the lead's close-ups at 70-90: "eyebrows are flat painted arcs, a darker
 * stroke on the skin, no hairs"). Pure (no three.js). At the close rung on high and ultra his brows are single-hair cards
 * (operator/hairCards.js browCardArrays, drawn by operator/hairGroom.js); the skin's painted band under them (operator/garment.js
 * skinSurf: the brows' colour mixed in at .55-1 of it) was as dark as the hairs, so the hairs read as paint. While his cards are
 * drawn the band is mixed only hairCards.json brows.under of the way from his skin's colour to the brows': the faint skin under the
 * hairs. It is done in the data his ICT head's own material already reads (its uFX[8].z, the sculpt's "brows coloured", and
 * uFX[9].rgb, their colour): no shader code, no new uniform. Further away (no cards) the band is his face's own again: the tint.
 * WebGPU paints no brows on the skin (render/gpuPath.json notPorted): its cards alone, as before.
 *
 *   BROW_UNDER                         hairCards.json brows.under
 *   browShare(G)                       → the share of the brow cards drawn: his brows' thinning (sim/ageLook.js browThinOf in
 *                                        the groom's brows' density) against the groom's full brows (sim/groom.js BROWS.dens)
 *   browColourLin(FX, U)               → the brows' colour as the skin's shader takes it (linear rgb)
 *   browPaintUnder(X, FX, U, on, k)    (writes X) the faint band while on, else his face's own slots back
 */
export const BROW_UNDER = CARD_RULES.brows.under ?? 1;

const lin = (x) => Math.pow(Math.max(0, x), 2.2);
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const v4 = (v) => (Array.isArray(v) || ArrayBuffer.isView(v) ? v : v && typeof v === 'object' ? [v.x, v.y, v.z, v.w] : null);

/**
 * The share of his brow cards drawn (0..1): the groom's brows' density against the full brows' (an old man's thinner brows: fewer
 * hairs), every card from hairCards.json brows.thinFull of it (a man of 45, a little thinned already, keeps them all).
 */
export function browShare(G, full = CARD_RULES.brows.thinFull ?? 1) {
  const d = G?.regions?.brows?.dens;
  return Number.isFinite(d) ? Math.max(0, Math.min(1, d / (BROWS.dens * full))) : 1;
}

/**
 * The brows' colour as garment.js skinSurf takes it (linear rgb): the sculpt's (FX[34] on, FX[36..38]), else his hair's (uHair,
 * its default brown) towards grey by his age (uBuild.z) × .75. FX his face's uniform array (faceUniforms), U { hair, build } the
 * uniforms' values.
 */
export function browColourLin(FX, U = {}) {
  if (FX && FX[34] > 0.5) return [FX[36], FX[37], FX[38]];
  const h = v4(U.hair), b = v4(U.build);
  const hc = h && h[3] > 0 ? [h[0], h[1], h[2]] : [0.23, 0.16, 0.11].map(lin);
  const g = [0.62, 0.6, 0.57].map(lin), a = sstep(0.65, 1, b?.[2] ?? 0);
  return hc.map((x, i) => (x + (g[i] - x) * a) * 0.75);
}

/**
 * (writes X, his ICT head's own uFX value) While on (his brow cards drawn): the brows coloured (X[34] 1) with a colour k of the way
 * from his skin's (U.skin: his looks' skin, else the shader's default) to the brows' (browColourLin): the painted band a faint
 * shade under the hairs. Off: his face's own slots (FX: rig.js faceFX) back. U { skin, hair, build } the uniforms' values.
 */
export function browPaintUnder(X, FX, U, on, k = BROW_UNDER) {
  if (!X) return;
  if (!on) {
    X[34] = FX?.[34] ?? 0;
    for (let i = 36; i < 39; i++) X[i] = FX?.[i] ?? 0;
    return;
  }
  const b = browColourLin(FX, U), s = v4(U?.skin);
  const sk = (s && s[3] > 0 ? [s[0], s[1], s[2]] : [0.8, 0.58, 0.45]).map(lin);
  X[34] = 1;
  for (let i = 0; i < 3; i++) X[36 + i] = sk[i] + (b[i] - sk[i]) * k;
}
