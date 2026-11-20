/**
 * The kraken (src/sim/kraken.js: a gigantic octopus that takes a ship in its arms, crushes her and
 * drags her under; drawn by render/kraken.js). No voxels: a 'kraken' prop where it lives (its x, z;
 * the sea's level from the place), which the simulation makes the animal of (stepKrakens).
 */
export default {
  label: 'Kraken (a gigantic octopus: it takes ships)',
  params: {
    size: { value: 30, min: 12, max: 40, step: 1, label: 'Its mantle: length (m); its arms 2.1 × that' },
    depth: { value: 60, min: 15, max: 200, step: 5, label: 'Where it lurks: under the sea (m)' },
    roam: { value: 80, min: 0, max: 600, step: 10, label: 'How far it roams from there (m)' },
    attack: { value: 'nearest', options: ['nearest', 'always', 'none'], label: 'What it does: takes the nearest ship (once, or every time one is near), or only lurks' },
    delay: { value: 3, min: 0, max: 600, step: 1, label: 'After how long (s)' },
    range: { value: 600, min: 50, max: 5000, step: 50, label: 'A ship within (m)' },
    side: { value: '', options: ['', 'port', 'starboard'], label: "The ship's side it comes up on (none: where it comes from)" },
    state: { value: 'lurk', options: ['lurk', 'surfaced'], label: 'At the start: deep, or at the surface' },
    seed: { value: 7, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p) {
    return { prims: [], props: [{ type: 'kraken', params: { ...p }, p: [0, 0, 0] }] };
  },
};
