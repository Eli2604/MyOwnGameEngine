/**
 * The castle's court and its approach (PLAN3 BN), in the castle's own frame (models/castle.js:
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
export default {
  label: 'Castle court: the pond and its fountain wall, the ditch and the drawbridge',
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
  build(p, { h }) {
    const prims = [];
    const W = p.width / 2;
    const T = p.wallThickness;
    const gw = p.gateWidth / 2;
    const gh = 3.4; // (the castle's gate passage height)
    const stone = { material: 'stone', color: [0.6, 0.57, 0.52], variation: 0.08, anchored: true };
    const oak = { material: 'oak', color: [0.42, 0.3, 0.19], variation: 0.06, anchored: true, hidden: true };
    const box = (x0, y0, z0, x1, y1, z1, spec) => prims.push({ shape: 'box', min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)], ...spec });

    // ---- the pond: a stone-lined basin, a kerb of coping, water to the brim of the ground
    const P = [p.pondX, 0, p.pondZ];
    const R = p.pondRadius;
    const D = p.pondDepth;
    const lining = 0.45;
    prims.push({ shape: 'cylinder', a: [P[0], -D - 0.35, P[2]], b: [P[0], 0, P[2]], r: R + lining, ...stone });
    prims.push({ shape: 'cylinder', a: [P[0], -D, P[2]], b: [P[0], h * 1.5, P[2]], r: R, mode: 'carve' });
    // (the kerb: one course over the ground, a ring)
    prims.push({
      shape: 'custom',
      bounds: [[P[0] - R - lining, 0, P[2] - R - lining], [P[0] + R + lining, 0.3, P[2] + R + lining]],
      test: (x, y, z) => {
        const r = Math.hypot(x - P[0], z - P[2]);
        return y >= 0 && y <= 0.3 && r > R && r <= R + lining;
      },
      ...stone,
    });
    prims.push({ shape: 'cylinder', a: [P[0], -D, P[2]], b: [P[0], 0, P[2]], r: R, material: 'water' });

    // ---- the fountain wall: carved stone, lion heads jetting into the pond
    const fx = p.fountainX;
    const fz0 = P[2] - 2.5;
    const fz1 = P[2] + 2.5;
    const fH = 2.7;
    box(fx, -0.6, fz0, fx + 0.65, fH, fz1, stone);
    // (a low trough at its foot under the spouts? no: the jets reach the pond over the paving)
    // the spouts: three lion heads, the middle one higher and stronger; each jet's mouth (its
    // frame), its velocity (m/s), what it pours (kg/s)
    const spouts = [
      { p: [fx - 0.28, 1.42, P[2] - 1.25], v: [-2.75, 0.95, 0.32] },
      { p: [fx - 0.3, 1.86, P[2]], v: [-3.05, 1.35, 0] },
      { p: [fx - 0.28, 1.42, P[2] + 1.25], v: [-2.75, 0.95, -0.32] },
    ].map((s, k) => ({ ...s, rate: p.spoutRate * (k === 1 ? 1.25 : 1), head: 'lion' }));

    // ---- the ditch's faces lined with masonry (the ground's ditch: models/fantasyIsland.js)
    const dd = p.ditchDepth;
    box(p.ditchNear, -dd - 0.3, -p.ditchHalf, p.ditchNear + 0.6, 0, p.ditchHalf, stone);
    box(p.ditchFar - 0.6, -dd - 0.3, -p.ditchHalf, p.ditchFar, 0, p.ditchHalf, stone);

    // ---- the drawbridge
    const gx0 = -W - 1.5; // (the gatehouse's outer face: models/castle.js)
    const L = gx0 - p.ditchFar + 0.5; // (it bears on the far side by half a metre)
    const bw = p.gateWidth + 0.5;
    const thick = 0.24;
    // its deck over the ditch, in the grid while it is down (you walk and drive on it)
    box(p.ditchFar - h * 0.5, -0.3, -bw / 2, p.ditchNear + h * 0.5, 0, bw / 2, { ...oak, door: 'drawbridge deck', doorOpen: p.raised, doorLocked: true });
    // raised, it stands across the gate's mouth
    box(gx0 - 0.3, 0, -gw - 0.15, gx0 - 0.02, gh + 0.3, gw + 0.15, { ...oak, door: 'drawbridge raised', doorOpen: !p.raised, doorLocked: true });
    // the windlass in the gate passage, against its side, between the portcullis and the gates
    const wx = gx0 + 1.85;
    box(wx - 0.4, 0, -gw, wx + 0.4, 1.25, -gw + 0.55, { ...oak, hidden: true, anchored: true });
    const drawbridges = [
      {
        name: 'drawbridge',
        hinge: [gx0, 0, 0],
        out: [-1, 0, 0],
        across: [0, 0, 1],
        length: L,
        width: bw,
        thick,
        gate: { half: gw, height: gh },
        lever: [wx, 1.0, -gw + 0.3],
        windlass: { p: [wx, 0, -gw], axis: [0, 0, 1] },
        chainTop: [[gx0 - 0.02, gh + 2.5, -bw / 2 + 0.2], [gx0 - 0.02, gh + 2.5, bw / 2 - 0.2]],
        raised: !!p.raised,
        deckDoor: 'drawbridge deck',
        upDoor: 'drawbridge raised',
      },
    ];
    const fountains = [{ name: 'fountain', pond: { c: P, r: R, depth: D, kerb: 0.3, lining }, spouts, wall: { x: fx, z0: fz0, z1: fz1, H: fH, t: 0.65 } }];
    // drawn (render/castleCourt.js): the masonry, the carving, the water's jets, the bridge
    const props = [{ type: 'castleCourt', p: [0, 0, 0], params: { ...p, gx0, gh, L, bw, thick, P, R, D, lining, fx, fz0, fz1, fH, spouts, wx } }];
    return { prims, props, fountains, drawbridges };
  },
};
