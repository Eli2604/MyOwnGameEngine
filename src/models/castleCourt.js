/**
 * The castle's court and its approach (PLAN3 BR), in the castle's own frame (models/castle.js:
 * its origin the middle of the courtyard on the ground, its gate to -x; put it where the castle
 * is, turned as it is):
 *
 *  - the pond at the courtyard's middle: a basin lined with stone (no seep into the hill), a
 *    kerb of coping round it, full of water (the simulation's: it ripples, puts fires out, the
 *    hose fills it); fed by
 *  - the fountain wall beside it: a carved stone wall (a cornice, pilasters, a relief panel)
 *    with lion-head spouts jetting arcs of water into the pond (sim/castleCourt.js: what they
 *    pour in their pump draws from the pond, a spring behind the wall keeps it at its level, its
 *    overflow takes what rain and the hose add);
 *  - the ditch cut across the spur in front of the gate (models/fantasyIsland.js castleApproach:
 *    the ground's own; here its faces lined with masonry), and over it
 *  - the drawbridge: an oak deck hinged at the gate's sill, raised and lowered on chains by a
 *    windlass in the gate passage (E at it), by a story or the director, or by the guards on an
 *    alarm. Its simulation (sim/castleCourt.js): down, its deck is voxels you walk and drive on
 *    (a door, 'drawbridge deck', in the grid while it is down); up, it stands across the gate's
 *    mouth (the door 'drawbridge raised'); moving, it is a walk body turning on its hinge. Both
 *    doors are oak: it chars and burns; burnt through, it is gone.
 *
 * Everything here is voxels that the simulation keeps (stone anchored, the bridge and windlass
 * oak), drawn as modelled masonry, water, wood and iron by render/castleCourt.js.
 */
import { primModel } from './primFile.js';
// (its shape is files now: FEAT-200, WP-E; what its builder made at 8d06aff6 for the scenes' parameters and its defaults,
// generated/castleCourt/<hash>: scripts/makeCastleCourtFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export default primModel('castleCourt', {
  label: 'Castle court: the pond and its fountain wall, the ditch and the drawbridge',
  // (how much its spouts pour and its drawbridge up or down do not shape it: put on its spouts, its doors and its
  // drawing here)
  free: ['spoutRate', 'raised'],
  pass(out, p) {
    for (const q of out.prims) {
      if (q.door === 'drawbridge deck') q.doorOpen = p.raised;
      else if (q.door === 'drawbridge raised') q.doorOpen = !p.raised;
    }
    const rate = (s, k) => ({ ...s, rate: p.spoutRate * (k === 1 ? 1.25 : 1) });
    out.fountains = out.fountains.map((f) => ({ ...f, spouts: f.spouts.map(rate) }));
    out.drawbridges = out.drawbridges.map((d) => ({ ...d, raised: !!p.raised }));
    out.props = out.props.map((q) => ({ ...q, params: { ...q.params, spoutRate: p.spoutRate, raised: p.raised, spouts: q.params.spouts.map(rate) } }));
    return out;
  },
  params: {
    width: { value: 24, min: 14, max: 40, step: 0.5, label: "The castle's outer width along X (m)" },
    depth: { value: 22, min: 12, max: 36, step: 0.5, label: "The castle's outer depth along Z (m)" },
    wallThickness: { value: 1.2, min: 0.6, max: 3, step: 0.1, label: 'Its wall thickness (m)' },
    gateWidth: { value: 3, min: 2, max: 5, step: 0.1, label: 'Its gate passage width (m)' },
    pondX: { value: 0.6, min: -10, max: 10, step: 0.1, label: 'Pond: middle X (m)' },
    pondZ: { value: 0.4, min: -10, max: 10, step: 0.1, label: 'Pond: middle Z (m)' },
    pondRadius: { value: 2.2, min: 1, max: 5, step: 0.1, label: 'Pond: radius of its water (m)' },
    pondDepth: { value: 0.9, min: 0.3, max: 2, step: 0.1, label: 'Pond: depth (m)' },
    fountainX: { value: 4.1, min: -10, max: 10, step: 0.1, label: "Fountain wall: its face's X (m; it faces -x)" },
    spoutRate: { value: 0.6, min: 0, max: 5, step: 0.05, label: 'Each spout pours (l/s)' },
    ditchNear: { value: -14.65, min: -40, max: 0, step: 0.05, label: "Ditch: its castle-side edge's X (m)" },
    ditchFar: { value: -18.05, min: -40, max: 0, step: 0.05, label: "Ditch: its far edge's X (m)" },
    ditchHalf: { value: 5, min: 1, max: 20, step: 0.1, label: 'Ditch: half its length across (m; lined)' },
    ditchDepth: { value: 3.4, min: 0.5, max: 8, step: 0.1, label: 'Ditch: depth (m)' },
    raised: { value: false, label: 'Drawbridge raised' },
  },
});
