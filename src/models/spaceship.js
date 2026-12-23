/**
 * A spaceship in orbit: an aluminium pressure hull with a main corridor, the
 * bridge at the front (big windows), the engine room at the back (machinery,
 * cable trays, a tank of propellant), and along the corridor crew quarters, a
 * mess, a cargo bay, a lab and the airlock with the docking port.
 *
 * Outside there is vacuum (`vacuum: true`, see sim/vacuum.js): breach the hull
 * (a grenade, a rocket, a window shot out, the outer airlock door opened) and
 * the air rushes out of every space connected to the hole. Closed doors hold, and the
 * interior doors close themselves once their compartment loses pressure. What is loose
 * (the crates and the drum in the cargo bay, a gas cylinder in the mess, the crew) is pulled
 * to the hole and out into space, or stuck in it for a while if it is too big to pass
 * (sim/breach.js); what is strapped down (the lab's gas cylinder) or bolted stays.
 * Artificial gravity keeps your feet on the floor.
 */
import { primModel } from './primFile.js';

// (its shape is files now: FEAT-200, WP-E; what its builder made at 7190ba42 for the scenes' parameters and its defaults,
// generated/spaceship/<hash>: scripts/makeSpaceshipFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export default primModel('spaceship', {
  label: 'Spaceship (vacuum outside)',
  // (her cable fire, her loose cargo and her doors' sealing do not shape her: one file for all, made with a fire and
  // cargo; the placement's put back here). Drawn from her own file at the voxel size she was made at (0.2 m): at another
  // her voxels shown, not hidden under the drawing, as the builder did.
  free: ['fireAfter', 'cargo', 'autoSeal'],
  bake: { fireAfter: 40, cargo: true },
  pass(out, p, { h }) {
    out.heaters = p.fireAfter > 0 ? out.heaters.map((q) => ({ ...q, start: p.fireAfter, until: p.fireAfter + 90 })) : [];
    if (!p.cargo) out.loose = [];
    out.vacuum = p.autoSeal === false ? { autoSeal: false } : true;
    if (out.props && Math.abs(h - 0.2) > 1e-6) {
      delete out.props;
      for (const q of out.prims) delete q.hidden;
    }
    return out;
  },
  params: {
    length: { value: 30, min: 20, max: 50, step: 1, label: 'Length (m)' },
    width: { value: 9, min: 7, max: 16, step: 0.5, label: 'Width (m)' },
    height: { value: 4.4, min: 3.2, max: 6, step: 0.1, label: 'Hull height (m)' },
    fireAfter: { value: 40, min: 0, max: 600, step: 1, label: 'Engine room cable fire after (s, 0: none)' },
    windows: { value: true, label: 'Windows (bridge, mess, lab)' },
    autoSeal: { value: true, label: 'Doors close themselves when a compartment loses pressure' },
    cargo: { value: true, label: 'Loose cargo (crates, a drum, gas cylinders)' },
  },
});
