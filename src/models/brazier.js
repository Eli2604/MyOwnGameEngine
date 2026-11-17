/**
 * A brazier: a bronze bowl on three legs with a slow, smoky fire of charcoal and incense in it
 * (a heater: it smokes, warms the air over it, glows faintly). Used by the temple
 * (models/temple.js templeObject), anywhere else too.
 */
export default {
  label: 'Brazier (bronze bowl, smoky incense fire)',
  params: {
    height: { value: 0.95, min: 0.4, max: 1.5, step: 0.05, label: 'Height of its rim (m)' },
    radius: { value: 0.3, min: 0.12, max: 0.6, step: 0.01, label: 'Bowl radius (m)' },
    lit: { value: true, label: 'Burning' },
    smoke: { value: 0.6, min: 0, max: 1.5, step: 0.05, label: 'Smoke (incense)' },
  },
  build(p) {
    const bronze = { material: 'brass', color: [0.55, 0.4, 0.2], anchored: true };
    const H = p.height, r = p.radius;
    const prims = [];
    for (const a of [0, 2.094, 4.189]) {
      const lx = Math.cos(a) * r * 0.7, lz = Math.sin(a) * r * 0.7;
      prims.push({ shape: 'cylinder', a: [lx, 0, lz], b: [lx * 0.4, H - 0.2, lz * 0.4], r: 0.03, ...bronze });
    }
    prims.push({ shape: 'cylinder', a: [0, H - 0.2, 0], b: [0, H, 0], r, ...bronze });
    prims.push({ shape: 'cylinder', a: [0, H - 0.15, 0], b: [0, H, 0], r: r * 0.8, material: 'charcoal', mode: 'carve' });
    const heaters = p.lit ? [{ pos: [0, H - 0.05, 0], power: 2500 * (r / 0.3) ** 2, radius: r * 0.6, height: 0.25, light: false, label: 'brazier', kind: 'brazier', smokeYield: p.smoke }] : [];
    return { prims, heaters };
  },
};
