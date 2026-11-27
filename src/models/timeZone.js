/**
 * Time of its own over an area: a box or a sphere where time runs at another rate (sim/timeZones.js):
 * 0 a stasis (everything in it frozen: a bullet hangs, a flame stands still, a man is held mid-step),
 * under 1 slow, over 1 fast. Its edge blends over `edge` m, so what crosses it changes speed smoothly.
 * What it holds runs at its rate: the men and animals, the bodies, projectiles, the fire, heat and
 * smoke in its voxels, water, debris, leaves, the sound from inside. Drawn by render/zoneFx.js (its
 * edge shimmering, blue for slow, warm for fast). With a delay it comes on that many seconds in (over
 * half a second: sim/timeZones.js stepZoneDelays), what it holds running till then.
 */
export default {
  label: 'Time zone',
  params: {
    shape: { value: 'sphere', options: ['box', 'sphere'], label: 'Shape' },
    width: { value: 8, min: 1, max: 500, step: 0.5, label: 'Width (m) / diameter' },
    height: { value: 8, min: 1, max: 300, step: 0.5, label: 'Height (m)' },
    depth: { value: 8, min: 1, max: 500, step: 0.5, label: 'Depth (m)' },
    rate: { value: 0.2, min: 0, max: 4, step: 0.05, label: 'Rate of time (0 stasis, 1 normal)' },
    edge: { value: 1, min: 0, max: 20, step: 0.25, label: 'Blend at the edge (m)' },
    delay: { value: 0, min: 0, max: 600, step: 1, label: 'Comes on after (s; 0 from the start)' },
  },
  build(p) {
    return { prims: [], timeZone: { ...p } };
  },
};
