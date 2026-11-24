/**
 * An office block's shell (a simple one, for the window entry: ai/windowEntry.js; the real office
 * is to come): concrete floor slabs and a flat roof, walls all round each storey, a doorway in
 * the ground floor's -z wall. No glazing of its own: the scene sets `window` objects (models/window.js)
 * into its walls, each cutting its own opening (their `wall` param: this shell's wall thickness).
 *
 * Local frame: its footprint centred on the origin, the ground floor's slab on the ground.
 * officeWindows(p, o) gives the window objects for its storeys (the scene's objects list).
 */
export default {
  label: 'Office block (a shell: slabs and walls, windows set in by the scene)',
  params: {
    width: { value: 12, min: 5, max: 40, step: 0.2, label: 'Width X (m)' },
    depth: { value: 8, min: 4, max: 30, step: 0.2, label: 'Depth Z (m)' },
    storeys: { value: 2, min: 1, max: 8, step: 1, label: 'Storeys' },
    storey: { value: 3.4, min: 2.6, max: 5, step: 0.1, label: 'Storey height (m)' },
    wall: { value: 0.4, min: 0.2, max: 0.8, step: 0.05, label: 'Wall thickness (m)' },
    slab: { value: 0.4, min: 0.2, max: 0.6, step: 0.05, label: 'Floor slab (m)' },
    door: { value: true, label: 'A doorway in the ground floor (the -z wall)' },
  },
  build(p) {
    const W = p.width / 2, D = p.depth / 2, t = p.wall;
    const concrete = { material: 'concrete', color: [0.7, 0.7, 0.68] };
    const face = { material: 'concrete', color: [0.56, 0.58, 0.6] };
    const prims = [];
    for (let s = 0; s < p.storeys; s++) {
      const y0 = s * p.storey, y1 = y0 + p.storey;
      // the floor's slab, the walls up to the next slab
      prims.push({ shape: 'box', min: [-W, y0, -D], max: [W, y0 + p.slab, D], ...concrete });
      prims.push({ shape: 'box', min: [-W, y0 + p.slab, -D], max: [-W + t, y1, D], ...face });
      prims.push({ shape: 'box', min: [W - t, y0 + p.slab, -D], max: [W, y1, D], ...face });
      prims.push({ shape: 'box', min: [-W, y0 + p.slab, -D], max: [W, y1, -D + t], ...face });
      prims.push({ shape: 'box', min: [-W, y0 + p.slab, D - t], max: [W, y1, D], ...face });
    }
    // the flat roof
    const top = p.storeys * p.storey;
    prims.push({ shape: 'box', min: [-W, top, -D], max: [W, top + p.slab, D], ...concrete });
    if (p.door) prims.push({ shape: 'box', min: [-0.6, p.slab, -D - 0.05], max: [0.6, p.slab + 2.2, -D + t + 0.05], mode: 'carve' });
    return { prims };
  },
};

/**
 * The window objects of a shell at (x, z) (its params p; o: { glass, width, height, sill, bay,
 * storeys: [the storeys glazed, 0 the ground floor], sides: ['+x', '-x', '+z', '-z'] }): a row of
 * tall panes along each side of each storey, a bay apart.
 */
export function officeWindows(p, x, z, o = {}) {
  const P = { width: 12, depth: 8, storeys: 2, storey: 3.4, wall: 0.4, slab: 0.4, ...p };
  const { glass = 'tempered', width = 1.5, height = 1.9, sill = 0.5, bay = 2.4, sides = ['+x', '-x', '+z', '-z'] } = o;
  const storeys = o.storeys ?? Array.from({ length: P.storeys }, (_, k) => k);
  const out = [];
  for (const s of storeys) {
    const y = s * P.storey + P.slab + sill;
    for (const side of sides) {
      const alongX = side[1] === 'z';
      const L = alongX ? P.width : P.depth;
      const n = Math.max(1, Math.floor((L - 1.6) / bay));
      for (let k = 0; k < n; k++) {
        const u = (k - (n - 1) / 2) * bay;
        const sgn = side[0] === '+' ? 1 : -1;
        const off = sgn * ((alongX ? P.depth : P.width) / 2 - P.wall / 2);
        out.push({
          type: 'window',
          params: { width, height, shape: 'rect', glass, frame: 'aluminium', frameWidth: 0.05, inlets: 'single', wall: P.wall + 0.1, breakAt: -1, tint: '#cfe3ea' },
          x: alongX ? x + u : x + off, z: alongX ? z + off : z + u, y,
          // (a window's out is its local +z: turned to face out of its wall)
          rotation: side === '+z' ? 0 : side === '-z' ? 180 : side === '+x' ? 90 : 270,
        });
      }
    }
  }
  return out;
}
