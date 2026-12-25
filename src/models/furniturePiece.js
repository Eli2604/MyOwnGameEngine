import { PIECE_KINDS, placed } from '../files/furniturePieces.js';
import { hexToRgb } from './util.js';

/**
 * One piece of furniture, or one of the house's things, as a rigid body (PLAN2 K): a chair, a
 * sofa, a table, a lamp, a bookshelf with its books, a vase, a plant, a TV, a bed, a pot, plates,
 * a glass… (files/furniturePieces.js). It is not voxels: it falls, slides, tips, breaks (glass,
 * china) and burns as a body (sim/furniture.js), drawn by render/furniture.js. Put it on a table
 * or a counter with `y` (its top's height over the floor).
 */
export default {
  label: 'Furniture piece (a body: falls, tips, breaks, burns)',
  params: {
    kind: { value: 'chair', options: PIECE_KINDS.filter((k) => k !== 'book' && k !== 'bookRow'), label: 'Kind' },
    color: { value: '', color: true, label: 'Colour (empty: its own)' },
    variant: { value: 'wooden', options: ['wooden', 'office', 'armchair'], label: 'Chair kind' },
    width: { value: 0, min: 0, max: 3, step: 0.05, label: 'Width (m; 0: its own)' },
    seed: { value: 1, min: 1, max: 9999, step: 1, label: 'Seed (its books)' },
    lit: { value: true, label: 'A lamp: on' },
    fill: { value: 0, min: 0, max: 1, step: 0.05, label: 'A container: its share full of water at the start' },
  },
  build(p) {
    const o = { kind: p.variant, seed: p.seed };
    if (p.color) o.color = hexToRgb(p.color);
    if (p.width > 0) o.width = p.width;
    const furniture = placed(p.kind, [0, 0, 0], 0, o);
    if (!p.lit) for (const f of furniture) f.on = false;
    if (p.fill > 0) for (const f of furniture) f.fill = p.fill;
    return { prims: [], furniture };
  },
};
