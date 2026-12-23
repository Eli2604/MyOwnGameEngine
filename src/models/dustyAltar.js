/**
 * An altar crypt in the catacombs, untouched for centuries (PLAN3 EW; the catacomb scene `catacombAltar`):
 * a gallery cut into the limestone (as models/catacombs.js cuts them, torches on its walls) opening into a
 * square chamber, three steps up to a dais, a stone altar on it under a slab top, stone candle stands either
 * side. Everything that faces up lies under thick dust (a patch of the settled layer, sim/dustLayer.js: the
 * floor, the steps, the altar's top; a thinner one in the gallery), and on the altar's top, under the dust,
 * a treasure map (`dustMap`: drawn by render/dustLayer.js; it shows as the dust is blown or wiped off it).
 * Cobwebs across the corners, the candle stands and the steps (models/spiderWeb.js tangles).
 *
 * Local frame: the origin on the floor in the middle of the chamber, the altar towards +z, the gallery
 * leaving towards −z for `gallery` metres (its mouth open at its far end).
 */
import { primModel } from './primFile.js';

// (its shape is files now: FEAT-200, WP-E; what its builder made at 16f1383c for the scenes' parameters and its defaults,
// generated/dustyAltar/<hash>: scripts/makeDustyAltarFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export default primModel('dustyAltar', {
  label: 'Altar crypt under the dust (catacombs)',
  // (how thick its dust lies, the map under it and its cobwebs do not shape it: made with them all, the placement's
  // put on them here)
  free: ['dust', 'galleryDust', 'map', 'webs'],
  bake: { map: true, webs: true, galleryDust: 1 },
  pass(out, p) {
    const [crypt, gallery] = out.dustCovers;
    out.dustCovers = [
      { ...crypt, mm: p.dust, under: p.map ? crypt.under : [] },
      ...(gallery && p.galleryDust > 0 ? [{ ...gallery, mm: p.galleryDust }] : []),
    ];
    if (!p.map) out.props = [];
    if (!p.webs) out.webs = [];
    // (everything else that faces up under a fine grey film: render/settleCover.js)
    out.settle = { ...out.settle, amount: Math.min(0.85, 0.25 + p.dust * 0.22) };
    return out;
  },
  params: {
    size: { value: 6, min: 4, max: 10, step: 0.5, label: 'Chamber size (m)' },
    height: { value: 2.8, min: 2.2, max: 4, step: 0.1, label: 'Chamber height (m)' },
    gallery: { value: 6, min: 0, max: 12, step: 0.5, label: 'Gallery to the chamber (m)' },
    dust: { value: 2.4, min: 0, max: 8, step: 0.1, label: 'Dust in the chamber (mm)' },
    galleryDust: { value: 0.7, min: 0, max: 4, step: 0.1, label: 'Dust in the gallery (mm)' },
    map: { value: true, label: 'A treasure map under the dust on the altar' },
    webs: { value: true, label: 'Cobwebs across the corners, the candle stands and the steps' },
    torches: { value: true, label: 'Torches burning on the walls' },
  },
});
