/**
 * Loose things in a row or a stack: wooden crates, steel drums or logs (world.loose: knocked about by
 * blasts, picked up by a dragon, tumbling as rigid bodies, flattened under a tank's tracks:
 * sim/tankCrush.js; drawn by render/loose.js). A log (WP-W5) lies along x, its size and its wood's
 * density src/files/rules/waterPaths.json's: put in a stream it floats about half under and drifts
 * with it (sim/stirrers.js streamStep).
 */
import RULES from '../files/rules/waterPaths.json' with { type: 'json' };

export default {
  label: 'Crates, drums or logs (loose)',
  params: {
    kind: { value: 'crate', options: ['crate', 'drum', 'log'], label: 'What' },
    count: { value: 3, min: 1, max: 12, step: 1, label: 'How many' },
    spacing: { value: 1.3, min: 0.5, max: 4, step: 0.1, label: 'Spacing (m)' },
    stack: { value: false, label: 'A second layer on top (crates)' },
  },
  build(p) {
    if (p.kind === 'log') {
      // (side by side across z, each lying along x)
      const { r, half, density } = RULES.log;
      const mass = Math.round(density * Math.PI * r * r * 2 * half);
      const loose = [];
      for (let k = 0; k < p.count; k++) loose.push({ kind: 'log', p: [0, r, (k - (p.count - 1) / 2) * Math.max(p.spacing, 2 * r + 0.05)], r, half, mass });
      return { prims: [], loose };
    }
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
