import { hexToRgb } from './util.js';

/**
 * A chair (PLAN2 G, K): a wooden kitchen chair, a steel office chair, a padded armchair. It faces
 * -z (its back at +z). Someone can sit on it (sim/acts.js: a man takes his pack off first; you:
 * E at it): its seat is world.seats.
 */
export const CHAIR_KINDS = {
  wooden: { label: 'Wooden chair', seatH: 0.45, back: 0.9, frame: 'wood', seat: 'wood', color: [0.45, 0.31, 0.18] },
  office: { label: 'Office chair (steel, padded)', seatH: 0.48, back: 1.0, frame: 'steel', seat: 'foam', color: [0.12, 0.12, 0.14] },
  armchair: { label: 'Armchair (upholstered)', seatH: 0.42, back: 0.95, frame: 'wood', seat: 'foam', color: [0.42, 0.28, 0.24], arms: true },
};

export default {
  label: 'Chair',
  params: {
    kind: { value: 'wooden', options: Object.keys(CHAIR_KINDS), label: 'Kind' },
    color: { value: '', color: true, label: 'Colour (empty: its own)' },
  },
  build(p) {
    const K = CHAIR_KINDS[p.kind] ?? CHAIR_KINDS.wooden;
    const col = p.color ? hexToRgb(p.color) : K.color;
    const W = K.arms ? 0.36 : 0.22, D = K.arms ? 0.36 : 0.22, H = K.seatH;
    const frame = { material: K.frame, color: K.frame === 'steel' ? [0.3, 0.31, 0.33] : col };
    const prims = [];
    if (p.kind === 'office') {
      // a column on a five-star base
      prims.push({ shape: 'box', min: [-0.03, 0.05, -0.03], max: [0.03, H - 0.06, 0.03], ...frame });
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        prims.push({ shape: 'capsule', a: [0, 0.05, 0], b: [Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3], r: 0.02, ...frame });
      }
    } else for (const [x, z] of [[-W + 0.03, -D + 0.03], [W - 0.03, -D + 0.03], [-W + 0.03, D - 0.03], [W - 0.03, D - 0.03]]) prims.push({ shape: 'box', min: [x - 0.02, 0, z - 0.02], max: [x + 0.02, H - 0.04, z + 0.02], ...frame });
    // the seat, the back (and an armchair's arms)
    prims.push({ shape: 'box', min: [-W, H - 0.05, -D], max: [W, H + (K.seat === 'foam' ? 0.06 : 0), D], material: K.seat, color: col, variation: 0.04 });
    prims.push({ shape: 'box', min: [-W, H, D - 0.05], max: [W, K.back, D], material: K.seat, color: col, variation: 0.04 });
    if (K.arms) for (const s of [-1, 1]) prims.push({ shape: 'box', min: [s > 0 ? W - 0.1 : -W, H, -D], max: [s > 0 ? W : -W + 0.1, H + 0.22, D], material: 'foam', color: col, variation: 0.04 });
    return { prims, seats: [{ p: [0, H + 0.02, -0.02], facing: [0, 0, -1] }] };
  },
};
