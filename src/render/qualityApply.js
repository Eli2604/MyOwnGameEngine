import { applyLive } from './quality.js';
import { FIGURE_FAR, FIGURE_LOD } from './enemies.js';
import { lod } from './lod.js';
import { FLAME_LOD } from './flames.js';
import { COVER_RANGE } from './groundCover.js';

/**
 * A quality preset's audit fields (render/quality.js) put where the features read them: LIVE for
 * the ones that read it themselves (trees, animals, the sea's spray, the ocean, the mirror...), and
 * the shared tables some already had (the full figures' distance and animation rates, the full-detail
 * budget, the flames' near distance, the ground cover's reach). Numbers only: nothing recompiles,
 * nothing is built again (render/view.js setQuality).
 */
let BASE = null;
export function applyQualityKnobs(P) {
  // (the tables' own numbers, the laptop's: taken once, scaled from)
  BASE ??= { farGap: FIGURE_FAR.out - FIGURE_FAR.in, cover: { ...COVER_RANGE } };
  const L = applyLive(P);
  FIGURE_FAR.in = L.figFar;
  FIGURE_FAR.out = L.figFar + BASE.farGap;
  FIGURE_LOD.rates = L.animRates.slice();
  lod.budgets.character = L.figFull;
  FLAME_LOD.near = L.flameNear;
  for (const k in BASE.cover) COVER_RANGE[k] = BASE.cover[k] * L.cover;
  return L;
}
