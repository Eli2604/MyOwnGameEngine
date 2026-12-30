import { wireTopping, TOPPINGS } from '../sim/wire.js';
import { hexToRgb } from './util.js';

/**
 * The groundwork of a military base (the camp island's complex, the carrier's file, zone camp), laid any length:
 *
 *  - blastWall: a run of concrete T-wall panels (the perimeter).
 *  - road: a strip of tarmac (or hardstanding) laid in the ground's top layer: no step up.
 *
 * The base's buildings are model files (FEAT-200, WP-MODELFILES2): the headquarters (hqBuilding, its corridor a place
 * inside: its `children`), the barracks, the helipad and the gate guard post, public/library/models/<model>.json over
 * their baked files (models/fileModel.js). These two are laid for any length: layouts with parameters in stage 6
 * (docs/plans/history/code-to-files.md).
 *
 * Local frames: x along the length (a road's, a wall's), z across, y up from the ground.
 */
export const blastWall = {
  label: 'Blast wall (concrete T-wall panels)',
  params: {
    length: { value: 8, min: 1.5, max: 80, step: 0.5, label: 'Length (m)' },
    height: { value: 2.6, min: 1, max: 5, step: 0.1, label: 'Height (m)' },
    thickness: { value: 0.4, min: 0.2, max: 1, step: 0.05, label: 'Thickness (m)' },
    panel: { value: 1.5, min: 0.5, max: 4, step: 0.1, label: 'Panel width (m)' },
    topping: { value: 'barbed wire', options: TOPPINGS, label: 'Wire along its top (the agents do not climb over it)' },
  },
  build(p, { h }) {
    const L = p.length / 2;
    const T = Math.max(h, p.thickness) / 2;
    const prims = [];
    const n = Math.max(1, Math.round(p.length / p.panel));
    for (let k = 0; k < n; k++) {
      const x0 = -L + (p.length * k) / n;
      const x1 = -L + (p.length * (k + 1)) / n;
      const c = k % 2 ? 0.58 : 0.62;
      // (down into the ground a little: no gap under it where the ground falls away)
      prims.push(
        { shape: 'box', min: [x0, -0.6, -T], max: [x1, p.height, T], material: 'concrete', color: [c, c - 0.01, c - 0.05], variation: 0.03, anchored: true },
        // the T's foot
        { shape: 'box', min: [x0, -0.6, -T - 0.4], max: [x1, Math.min(0.4, p.height), T + 0.4], material: 'concrete', color: [c, c - 0.01, c - 0.05], variation: 0.03, anchored: true },
      );
    }
    return { prims, wires: wireTopping(p.topping, p.length, p.height) };
  },
};

export const road = {
  label: 'Road / hardstanding (laid in the ground)',
  params: {
    length: { value: 8, min: 1, max: 120, step: 0.5, label: 'Length along X (m)' },
    width: { value: 5, min: 1, max: 30, step: 0.5, label: 'Width along Z (m)' },
    color: { value: '#3a3b3d', color: true, label: 'Surface colour' },
    centreLine: { value: true, label: 'Dashed centre line' },
    posts: { value: true, label: 'Marker posts at its ends' },
    material: { value: 'concrete', options: ['concrete', 'soil', 'grass', 'quarrySand'], label: 'Surface (concrete: a road; soil, grass: a verge, a field)' },
    inGround: { value: false, label: 'In the world’s own ground layer (at y 0: no step up onto it)' },
  },
  build(p, { h }) {
    const L = p.length / 2;
    const Wz = p.width / 2;
    // its top level with the ground's: it is the ground's top layer (no step to trip on); at the
    // world's bottom that layer is the world's own ground (inGround: the voxelizer lets it lay itself there)
    const g = !!p.inGround;
    const mat = p.material ?? 'concrete';
    const prims = [{ shape: 'box', min: [-L, -h, -Wz], max: [L, 0, Wz], material: mat, color: hexToRgb(p.color), variation: mat === 'concrete' ? 0.03 : 0.14, anchored: true, inGround: g, ...(mat === 'grass' ? { moisture: 0.7 } : {}) }];
    if (p.centreLine && p.width >= 3)
      for (let x = -L + 1; x < L - 1; x += 4)
        prims.push({ shape: 'box', min: [x, -h, -Math.max(h, 0.12) / 2], max: [Math.min(L, x + 2), 0, Math.max(h, 0.12) / 2], material: 'concrete', color: [0.9, 0.9, 0.85], anchored: true, inGround: g });
    if (p.posts)
      for (const a of [-1, 1])
        for (const b of [-1, 1]) prims.push({ shape: 'box', min: [a * L - 0.08, 0, b * (Wz + 0.3) - 0.08], max: [a * L + 0.08, 1.0, b * (Wz + 0.3) + 0.08], material: 'plastic', color: [0.92, 0.92, 0.9], density: 0.3, anchored: true });
    return { prims };
  },
};
