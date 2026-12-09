import { wireTopping, TOPPINGS } from '../sim/wire.js';

/** A free-standing wall (cover on a range): brick or concrete blocks, 1.25 m high by default. */
export default {
  label: 'Wall (cover)',
  params: {
    length: { value: 3, min: 0.5, max: 20, step: 0.1, label: 'Length (m)' },
    height: { value: 1.25, min: 0.4, max: 4, step: 0.05, label: 'Height (m)' },
    thickness: { value: 0.3, min: 0.1, max: 1, step: 0.05, label: 'Thickness (m)' },
    material: { value: 'brick', options: ['brick', 'concrete', 'steel', 'wood'], label: 'Material' }, // (steel, wood: a parkour course's slicker walls, ai/wallMoves.js GRIP)
    topping: { value: 'none', options: TOPPINGS, label: 'Wire along its top (the agents do not climb over it)' },
    // (a bridge's deck, a slab driven on: its top drawn as a road's, render/worldSurface.js; else a
    // flat top high over the ground is taken for a roof and drawn as ballast gravel)
    topFinish: { value: 'none', options: ['none', 'asphalt', 'paving'], label: 'Its top laid as (a deck: asphalt)' },
  },
  build(p) {
    const color = p.material === 'brick' ? [0.72, 0.66, 0.56] : p.material === 'steel' ? [0.5, 0.53, 0.56] : p.material === 'wood' ? [0.62, 0.48, 0.32] : [0.66, 0.65, 0.62];
    const prims = [{ shape: 'box', min: [-p.length / 2, 0, -p.thickness / 2], max: [p.length / 2, p.height, p.thickness / 2], material: p.material, color }];
    // (its top layer, the same material, drawn as what it is laid with: a voxel or so deep)
    if (p.topFinish && p.topFinish !== 'none') prims.push({ shape: 'box', min: [-p.length / 2, Math.max(0, p.height - 0.3), -p.thickness / 2], max: [p.length / 2, p.height, p.thickness / 2], material: p.material, color, finish: p.topFinish });
    return { prims, wires: wireTopping(p.topping, p.length, p.height) };
  },
};
