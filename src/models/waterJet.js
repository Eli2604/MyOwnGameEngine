/**
 * A garden fountain: a round stone basin of water and a jet out of a bronze nozzle in its middle
 * (sim/zoneWater.js: its water as drops, each on its own arc; they fall back into the basin). In a
 * gravity zone its jet bends with the pull (weightless: a stream of globes drifting on); in a time
 * zone its drops fly at the zone's rate (stasis: hung in the air). Drawn by render/zoneFx.js.
 * Its stone basin and bronze nozzle are drawn from the library's props/city/garden-fountain (this model at its
 * defaults, render/fountainJets.js) over their voxels (hidden: simulated still), not as voxel steps; its water's
 * surface is one round sheet (render/waterSurface.js basinsOf) lying across the pull there (sim/zoneModelled.js).
 */
const ring = (r, n = 20) => Array.from({ length: n }, (_, k) => [Math.cos((k / n) * Math.PI * 2) * r, Math.sin((k / n) * Math.PI * 2) * r]);

export default {
  label: 'Fountain (jet)',
  params: {
    radius: { value: 1, min: 0.4, max: 3, step: 0.1, label: 'Basin radius (m)' },
    height: { value: 3, min: 0.5, max: 12, step: 0.25, label: 'Jet height (m)' },
    rate: { value: 1.5, min: 0.1, max: 10, step: 0.1, label: 'Flow (kg/s)' },
    lean: { value: 0, min: -60, max: 60, step: 1, label: 'Jet lean (°, towards +x)' },
  },
  build(p, { h }) {
    const R = p.radius;
    const t = Math.max(0.15, h);
    const stone = { material: 'stone', color: [0.66, 0.64, 0.6], hidden: true };
    const prims = [
      { shape: 'cylinder', a: [0, 0, 0], b: [0, 0.15, 0], r: R + t, ...stone },
      { shape: 'prism', poly: ring(R + t), hole: ring(R), y0: 0.15, y1: 0.55, ...stone },
      { shape: 'cylinder', a: [0, 0.15, 0], b: [0, 0.45, 0], r: R, material: 'water' },
      { shape: 'cylinder', a: [0, 0.15, 0], b: [0, 0.7, 0], r: 0.08, material: 'brass', color: [0.55, 0.4, 0.2], hidden: true },
    ];
    // the speed out of the nozzle for its height (v² = 2 g H), leaning towards +x
    const v = Math.sqrt(2 * 9.81 * p.height);
    const a = (p.lean * Math.PI) / 180;
    return { prims, waterJet: { p: [0, 0.72, 0], v: [Math.sin(a) * v, Math.cos(a) * v, 0], rate: p.rate, basin: { c: [0, 0.45, 0], r: R, depth: 0.3, lining: t, brim: 0.1, base: 0.45 } } };
  },
};
