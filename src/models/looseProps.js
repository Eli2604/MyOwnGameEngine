/**
 * Loose things in a row or a stack: wooden crates or steel drums (world.loose: knocked about by
 * blasts, picked up by a dragon, tumbling as rigid bodies, flattened under a tank's tracks:
 * sim/tankCrush.js; drawn by render/loose.js).
 */
export default {
  label: 'Crates or drums (loose)',
  params: {
    kind: { value: 'crate', options: ['crate', 'drum'], label: 'What' },
    count: { value: 3, min: 1, max: 12, step: 1, label: 'How many' },
    spacing: { value: 1.3, min: 0.5, max: 4, step: 0.1, label: 'Spacing (m)' },
    stack: { value: false, label: 'A second layer on top (crates)' },
  },
  build(p) {
    const drum = p.kind === 'drum';
    // a crate 0.9 m (empty, ~25 kg), a 200 l drum 0.58 m across and 0.88 high (full, ~200 kg)
    const r = drum ? 0.29 : 0.45, half = drum ? 0.44 : 0.45, mass = drum ? 200 : 25;
    const loose = [];
    for (let k = 0; k < p.count; k++) {
      const x = (k - (p.count - 1) / 2) * p.spacing;
      loose.push({ kind: p.kind, p: [x, half, 0], r, half, mass });
      if (p.stack && !drum && k < p.count - 1) loose.push({ kind: p.kind, p: [x + p.spacing / 2, half * 3, 0], r, half, mass });
    }
    return { prims: [], loose };
  },
};
