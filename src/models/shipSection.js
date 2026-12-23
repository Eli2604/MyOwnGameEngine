/**
 * A section of a ship afloat: steel hull, a lower deck below the waterline and
 * an upper deck above it, each with a corridor along the ship and two cross
 * corridors running out to the hull sides, cabins in between, a stair between
 * the decks, watertight doors and cabin doors that open and close.
 *
 * A gas / fuel line runs along the lower corridor and bursts after a delay
 * (or by fire or a blast). Below the waterline, any hole in the hull plating
 * lets the sea pour in (see water.js) and the corridors flood. The jet of sea water pushes
 * what is loose in the way (the stores in the aft cross corridor) away from the hole, into
 * the ship, and the flood floats what floats (sim/breach.js).
 *
 * Local frame: origin at the keel, centre of the footprint; x along the ship.
 */
import { primModel } from './primFile.js';
// (its shape is files now: FEAT-200, WP-E; what its builder made at 39ad647f for the scenes' parameters and its defaults,
// generated/shipSection/<hash>: scripts/makeShipSectionFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
export default primModel('shipSection', {
  label: 'Ship section (decks and corridors)',
  // (its sprinklers, its fuel line's burst (when, how hot, its blast), the ladder up and its loose stores do not shape
  // it: made without them, the placement's put in here)
  free: ['sprinklers', 'burstAfter', 'burstPower', 'burstBlast', 'upTo', 'cargo'],
  pass(out, p, { h }) {
    const L = p.length, hx = L / 2, hz = p.beam / 2, cw = p.corridorWidth / 2, t = h;
    const floor1 = 0.7, deck2 = 3.3, deckH = 2.4; // (the tank top, the deck between the levels, a deck's clear height)
    const gy = floor1 + deckH - 0.25;
    for (const q of out.prims) if (q.gasPipe) q.gasPipe = { ...q.gasPipe, power: p.burstPower };
    // the fuel line's branch bursts outboard in the aft cross corridor, against the hull below the waterline: the
    // vapour explodes, tears the plating open (the sea comes in), and the leaking fuel burns as a jet
    const bx = -L / 4, bz = -hz + 0.7;
    out.heaters = [{
      pos: [bx + cw - 0.25, gy, bz], power: p.burstPower, radius: 0.2, height: 1.6, dir: [-0.3, -0.6, 0.7], start: p.burstAfter,
      label: 'fuel line', event: 'pipeBurst', jet: true, smokeYield: 0.01,
      blast: p.burstBlast > 0 ? { p: [bx, floor1 + 0.6, -hz + t + 0.25], energy: p.burstBlast } : undefined,
    }];
    out.sprinklers = [];
    if (p.sprinklers) for (const y of [floor1 + deckH - 0.05, deck2 + deckH - 0.05]) for (let x = -hx + 2; x < hx - 1; x += 3) out.sprinklers.push({ p: [x, y, 0] });
    // loose stores in the aft cross corridor, lower deck, between the hull and the long corridor
    out.loose = p.cargo ? [{ kind: 'crate', p: [-L / 4 - 0.2, floor1 + 0.3, -hz + 1.7] }, { kind: 'drum', p: [-L / 4 + 0.2, floor1 + 0.44, -cw - 0.4], mass: 40 }] : [];
    // (in a larger ship: a ladder up to the decks above, another zone)
    out.portals = p.upTo ? [{ p: [-hx + 0.8, floor1, 0], r: 0.8, to: p.upTo, label: 'Ladder: up to the hangar deck', arrive: { p: [-hx + 1.8, floor1, 0], yaw: 0 } }] : [];
    return out;
  },
  params: {
    length: { value: 16, min: 10, max: 30, step: 0.5, label: 'Length (m)' },
    beam: { value: 7, min: 5, max: 14, step: 0.1, label: 'Beam (m)' },
    depth: { value: 6.2, min: 5, max: 9, step: 0.1, label: 'Keel to main deck (m)' },
    draft: { value: 3.8, min: 1, max: 6, step: 0.1, label: 'Draft: waterline above keel (m)' },
    corridorWidth: { value: 1.4, min: 1, max: 2.5, step: 0.1, label: 'Corridor width (m)' },
    furnished: { value: true, label: 'Furnished cabins' },
    sprinklers: { value: false, label: 'Sprinklers' },
    burstAfter: { value: 30, min: 0, max: 600, step: 1, label: 'Fuel line bursts after (s)' },
    burstPower: { value: 200000, min: 20000, max: 1000000, step: 10000, label: 'Burning jet (W)' },
    burstBlast: { value: 1e6, min: 0, max: 6e6, step: 1e5, label: 'Vapour explosion at the burst (J; 0: none)' },
    upTo: { value: '', label: 'Zone the ladder at the aft end leads up to (empty: none)' },
    cargo: { value: true, label: 'Loose stores in the aft cross corridor (the sea pushes them in)' },
  },
});
