/**
 * A window's shape (PLAN2 D; FEAT-200 WP-MODELFILES5: moved from models/window.js, whose model is public/library/models/window.json):
 * the frames, the kinds of glass and the stained glass's colours, its outline (a rect, a lancet, a rose) and its panes and
 * bars. Shared by the simulation (sim/windows.js breaks it), the drawing (render/windows.js, render/glassLight.js) and the
 * model file's maker (models/shapeModel.js windowHalf: its glass laid in bands up its opening).
 *
 *  - frame: wood, steel, aluminium, lead (came), stone (tracery); its width;
 *  - shape: rect, lancet (a gothic pointed arch), rose (a round window);
 *  - inlets: single (one pane), grid (cols x rows panes between mullions and transoms), diamonds
 *    (leaded diamond quarries); a rose is cut in sectors round a middle;
 *  - glass: float (breaks in long shards), tempered (into small cubes), laminated (crazes and
 *    stays in the frame), stained (coloured pieces in lead came); its tint.
 *
 * windowLayout(params) is the shape the simulation and the drawing share: its outline and its panes.
 * Pure: no three.js, no DOM.
 */
export const FRAMES = {
  wood: { material: 'wood', color: [0.42, 0.3, 0.2] },
  steel: { material: 'steel', color: [0.22, 0.23, 0.25] },
  aluminium: { material: 'aluminium', color: [0.75, 0.76, 0.78] },
  lead: { material: 'steel', color: [0.3, 0.31, 0.33] },
  stone: { material: 'sandstone', color: [0.7, 0.64, 0.54] },
};
export const GLASS_TYPES = {
  float: { label: 'Float (plain)', tint: [0.86, 0.92, 0.94] },
  tempered: { label: 'Tempered (safety)', tint: [0.84, 0.92, 0.9] },
  laminated: { label: 'Laminated', tint: [0.88, 0.93, 0.95] },
  stained: { label: 'Stained', tint: [0.9, 0.9, 0.9] },
  frosted: { label: 'Frosted (etched: light, no shapes)', tint: [0.92, 0.94, 0.95] },
  thick: { label: 'Thick (bullseye, rippled: it focuses)', tint: [0.8, 0.9, 0.84] },
};
/** The colours of stained glass. */
export const STAINED = [[0.62, 0.08, 0.08], [0.1, 0.2, 0.6], [0.85, 0.65, 0.1], [0.12, 0.45, 0.15], [0.45, 0.12, 0.5], [0.85, 0.85, 0.75]];

/** Is (u, v) in the opening? u across from its middle, v up from its sill (m). */
export function insideOutline(p, u, v) {
  const W = p.width, H = p.height;
  if (Math.abs(u) > W / 2 || v < 0 || v > H) return false;
  if (p.shape === 'rose') {
    const R = Math.min(W, H) / 2;
    return u * u + (v - H / 2) ** 2 <= R * R;
  }
  if (p.shape === 'lancet') {
    // an equilateral pointed arch over the straight sides: the arcs from each springing point
    const archH = Math.min(H * 0.6, (W * Math.sqrt(3)) / 2);
    const spring = H - archH;
    if (v <= spring) return true;
    const dv = v - spring;
    const R = archH / (Math.sqrt(3) / 2);
    return (u + W / 2) ** 2 + dv * dv <= R * R && (u - W / 2) ** 2 + dv * dv <= R * R && Math.abs(u) <= W / 2;
  }
  return true;
}

/**
 * The window's panes: [{ u0, u1, v0, v1 (its box), sector?: [a0, a1, r0, r1] (a rose's) , colour }]
 * and its bars (mullions, transoms, a rose's spokes): [{ a: [u, v], b: [u, v] }] .
 */
export function windowLayout(p) {
  const W = p.width, H = p.height;
  const panes = [];
  const bars = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (p.shape === 'rose') {
    const R = Math.min(W, H) / 2, r0 = R * 0.3, n = 8;
    panes.push({ u0: -r0, u1: r0, v0: H / 2 - r0, v1: H / 2 + r0, sector: [0, Math.PI * 2, 0, r0] });
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      panes.push({ u0: -R, u1: R, v0: H / 2 - R, v1: H / 2 + R, sector: [a0, a1, r0, R] });
      bars.push({ a: [Math.cos(a0) * r0, H / 2 + Math.sin(a0) * r0], b: [Math.cos(a0) * R, H / 2 + Math.sin(a0) * R] });
    }
  } else {
    const cols = p.inlets === 'grid' ? Math.max(1, Math.round(p.cols)) : 1;
    const rows = p.inlets === 'grid' ? Math.max(1, Math.round(p.rows)) : 1;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) panes.push({ u0: -W / 2 + (i / cols) * W, u1: -W / 2 + ((i + 1) / cols) * W, v0: (j / rows) * H, v1: ((j + 1) / rows) * H });
    for (let i = 1; i < cols; i++) bars.push({ a: [-W / 2 + (i / cols) * W, 0], b: [-W / 2 + (i / cols) * W, H] });
    for (let j = 1; j < rows; j++) bars.push({ a: [-W / 2, (j / rows) * H], b: [W / 2, (j / rows) * H] });
  }
  for (const q of panes) q.colour = p.glass === 'stained' ? STAINED[Math.floor(rnd() * STAINED.length)] : null;
  return { panes, bars };
}

/** Which pane (index) (u, v) is in, or -1. */
export function paneAt(layout, p, u, v) {
  const { panes } = layout;
  for (let k = 0; k < panes.length; k++) {
    const q = panes[k];
    if (q.sector) {
      const du = u, dv = v - p.height / 2;
      const r = Math.hypot(du, dv);
      let a = Math.atan2(dv, du);
      if (a < 0) a += Math.PI * 2;
      const [a0, a1, r0, r1] = q.sector;
      if (r >= r0 && r <= r1 + 1e-6 && a >= a0 && a < a1) return k;
      continue;
    }
    if (u >= q.u0 - 1e-6 && u <= q.u1 + 1e-6 && v >= q.v0 - 1e-6 && v <= q.v1 + 1e-6) return k;
  }
  return -1;
}
