import { primModel } from './primFile.js';

/**
 * A corridor in an office building.
 *
 *  - Painted walls (the paint discolours, blisters and peels; damp concrete spalls).
 *  - A suspended ceiling: mineral-fibre tiles laid in a light steel grid that hangs
 *    on wires from the concrete slab. Every tile is its own panel: it rests on
 *    the grid, not on its neighbours. Heat makes tiles break down and drop; when
 *    the grid or its hangers lose their strength whole sections come down.
 *  - Hidden in the ceiling void: a gas pipe, a copper water pipe and a cable
 *    tray with PVC cables (very smoky fuel).
 *  - After a delay the gas pipe bursts and the escaping gas ignites: a jet
 *    flame, out of sight in the ceiling void by default. Smoke leaks through
 *    the tile joints, spreads under the ceiling and fills the corridor from the
 *    top down.
 *
 * Local frame: the corridor runs along x, the entrance is at -x. With `exitTo` (the corridor as a
 * place inside a building: the headquarters of the camp island, models/militaryBase.js) a step
 * out of the entrance (E) leads there.
 */
const WALLS = { concrete: 'concrete', brick: 'brick', plasterboard: 'plaster' };

// (its shape is files now: FEAT-200, WP-E; what its builder made at 96ffe937 for the scenes' parameters and its defaults,
// generated/hallway/<hash>: scripts/makeHallwayFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export default primModel('hallway', {
  label: 'Building hallway (gas pipe burst)',
  // (its gas line's burst, the way out, the extinguisher's agent and the sprinklers do not shape it: one file for all,
  // made with a way out and sprinklers; the placement's put back here, where the builder put them)
  free: ['burstTrigger', 'burstAfter', 'burstPower', 'exitTo', 'exitLabel', 'extinguisher', 'sprinklers'],
  bake: { exitTo: 'out', sprinklers: true },
  pass(out, p) {
    out.heaters = p.burstTrigger !== 'after delay' ? [] : out.heaters.map((q) => (q.event === 'pipeBurst' ? { ...q, power: p.burstPower, start: p.burstAfter } : q));
    for (const q of out.prims) if (q.gasPipe) q.gasPipe = { ...q.gasPipe, power: p.burstPower };
    out.portals = p.exitTo ? out.portals.map((q) => ({ ...q, to: p.exitTo, label: p.exitLabel })) : [];
    out.pickups = out.pickups.map((q) => (q.type === 'extinguisher' ? { ...q, agent: p.extinguisher } : q));
    if (!p.sprinklers) out.sprinklers = [];
    return out;
  },
  params: {
    length: { value: 12, min: 4, max: 30, step: 0.5, label: 'Length (m)' },
    width: { value: 2, min: 1.2, max: 4, step: 0.1, label: 'Width (m)' },
    height: { value: 2.6, min: 2.2, max: 4, step: 0.1, label: 'Ceiling height (m)' },
    walls: { value: 'concrete', options: Object.keys(WALLS), label: 'Walls' },
    paintColor: { value: '#d9d4c3', color: true, label: 'Wall paint' },
    ceiling: { value: 'suspended', options: ['suspended', 'plain'], label: 'Ceiling' },
    voidDepth: { value: 0.6, min: 0.3, max: 1.2, step: 0.05, label: 'Ceiling void depth (m)' },
    cables: { value: true, label: 'Cable tray in the void' },
    doorsPerSide: { value: 3, min: 0, max: 8, step: 1, label: 'Doors per side' },
    rooms: { value: true, label: 'Offices behind the doors (one side)' },
    lockedOffice: { value: 2, min: 0, max: 8, step: 1, label: 'Locked office (0 = none)' },
    roomDepth: { value: 3, min: 2, max: 6, step: 0.1, label: 'Office depth (m)' },
    sprinklers: { value: false, label: 'Sprinklers' },
    extinguisher: { value: 'foam', options: ['foam', 'powder', 'co2', 'water'], label: 'Wall extinguisher' },
    hoseReel: { value: true, label: 'Hose reel on the wall' },
    entranceOpen: { value: true, label: 'Entrance door open' },
    endWindow: { value: true, label: 'Window at the far end' },
    sideWindows: { value: true, label: 'Windows in the outer corridor wall' },
    pipeIn: { value: 'hallway', options: ['hallway', 'ceiling void'], label: 'Gas pipe runs' },
    burstAt: { value: 0.6, min: 0.05, max: 0.95, step: 0.01, label: 'Burst position along pipe' },
    burstTrigger: { value: 'after delay', options: ['after delay', 'only by fire or blast'], label: 'Pipe burst' },
    burstAfter: { value: 20, min: 0, max: 600, step: 1, label: 'Pipe bursts after (s)' },
    burstPower: { value: 150000, min: 10000, max: 1000000, step: 5000, label: 'Burning gas jet (W)' },
    boxes: { value: true, label: 'Cardboard boxes stored' },
    noticeBoard: { value: true, label: 'Notice board' },
    carpet: { value: true, label: 'Carpet runner' },
    exitTo: { value: '', label: 'Zone the entrance leads out to (a place inside a building: ..)' },
    exitLabel: { value: 'Door: outside', label: 'What the way out is (its hint)' },
  },
});
