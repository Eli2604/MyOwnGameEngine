/**
 * A seaman's clothes for the bare body (operator/rig.js 'sailor' outfit: a shirt, striped or
 * plain, knee breeches, a kerchief, a knitted cap or a tarred hat), the seed choosing among the
 * usual ones. Plain data: the simulation's people carry it (src/world/transport/sea/voyages.js), the renderers
 * draw it (render/enemies.js, render/boatCrew.js).
 */
const SHIRTS = [[0.88, 0.85, 0.78], [0.78, 0.74, 0.66], [0.62, 0.66, 0.74], [0.92, 0.9, 0.86]];
const STRIPES = [null, [0.16, 0.2, 0.42], null, [0.55, 0.12, 0.1]];
const BREECHES = [[0.85, 0.82, 0.74], [0.25, 0.27, 0.36], [0.4, 0.33, 0.25], [0.55, 0.52, 0.46]];
const KERCHIEFS = [[0.7, 0.1, 0.1], [0.15, 0.2, 0.45], [0.85, 0.75, 0.3], [0.2, 0.35, 0.2]];
const HATS = ['knit', 'tarred', 'none', 'knit'];

export function seamanOutfit(seed = 0, o = {}) {
  const k = Math.abs(seed | 0);
  return {
    id: 'sailor', mix: 1,
    cloth: SHIRTS[k % 4], stripe: STRIPES[(k >> 1) % 4], breeches: BREECHES[(k + 1) % 4], kerchief: KERCHIEFS[(k + 2) % 4],
    hat: HATS[(k + 3) % 4], skin: o.skin ?? 'medium', barefoot: !!o.barefoot,
    ...o,
  };
}
