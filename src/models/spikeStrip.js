/**
 * Something on the road that holes a tyre (PLAN3 EU, sim/tyres.js): a police spike strip (hollow
 * steel spikes, ~7.5 cm apart, in a hinged plastic strip: a tyre rolled over it takes one to three
 * and goes down in 10–20 s), a nail board (nails up through a plank: a slow leak, minutes), or broken
 * glass (bottles smashed on the road: lying float-glass shards, the engine's own (sim/windows.js
 * w.shards), which cut a tyre by their size, and a foot). Laid along its length (x) across the road,
 * its width across (z), on the ground. No voxels: drawn by render/tyres.js (the glass by the shards'
 * renderer); w.tyreHazards (the glass: w.shards).
 */
export default {
  label: 'Spike strip, nail board or broken glass on the road (holes tyres)',
  params: {
    kind: { value: 'spikes', options: ['spikes', 'nails', 'glass'], label: 'What (spikes: down in 10–20 s; nails: a slow leak; glass: a cut by its size)' },
    length: { value: 3, min: 0.5, max: 12, step: 0.1, label: 'Length (m, across the road)' },
    width: { value: 0.3, min: 0.1, max: 6, step: 0.05, label: 'Width (m, along the road; glass: the patch)' },
    density: { value: 1, min: 0.1, max: 3, step: 0.1, label: 'How thick (× spikes, nails or shards)' },
  },
  build(p) {
    return { prims: [], tyreHazard: { kind: p.kind, len: p.length, width: p.kind === 'glass' ? p.width : Math.min(p.width, 0.5), density: p.density } };
  },
};

/** Broken glass over the patch (its frame: x along it, z across), lying: the shards for w.shards (float glass, by a seeded rng). */
export function glassPatch(H, rng = Math.random) {
  const n = Math.round(Math.min(600, 40 * H.len * H.width * (H.density ?? 1)));
  const out = [];
  for (let k = 0; k < n; k++) {
    const x = (rng() - 0.5) * H.len, z = (rng() - 0.5) * H.width;
    out.push({ x, z, size: 0.025 + 0.11 * rng() ** 1.8, rot: [rng() * 0.3, rng() * 6.28, rng() * 0.3], shape: Math.floor(rng() * 4), colour: rng() < 0.5 ? [0.3, 0.45, 0.25] : rng() < 0.5 ? [0.45, 0.3, 0.15] : null });
  }
  return out;
}
