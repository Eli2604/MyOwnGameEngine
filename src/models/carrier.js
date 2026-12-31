/**
 * Aircraft carrier zones.
 *
 *  carrierDeck   the flight deck above the sea (most of a Nimitz-class carrier's: room
 *                for a deck park of jets, four catapults, the angled landing deck with
 *                its arresting wires, helicopter spots): steel deck with markings, the
 *                island (bridge with windows), a hatch down below deck (a portal to the
 *                below-deck zone)
 *  jet           a jet fighter parked on deck (a model file now: public/library/models/jet.json): aluminium
 *                airframe, canopy glass, fuel tank (a pressure vessel), rockets under the wings; it can
 *                be boarded and flown (see player/flight.js)
 *  carrierBelow  below deck (a model file now: public/library/models/carrierBelow.json): corridors, mess,
 *                berthing, a store room and a server room
 */
import { buildingPrims, buildingPoints } from './buildingFile.js';
import { layoutHolds as holds } from '../rig/rigLayout.js';

/** The flight deck's file (git e0001b44:scripts/makeCarrierFile.mjs). */
export const CARRIER_DECK_FILE = 'ships/ships/carrier-deck';

export const carrierDeck = {
  label: 'Carrier flight deck',
  about: 'The flight deck of a Nimitz-class carrier (210 × 48 m, its deck 11 m over the keel): its file, public/library/objects/ships/ships/carrier-deck (git e0001b44:scripts/makeCarrierFile.mjs); its helicopter spots and where its hatch and boat ladder go its parameters',
  params: {
    helipads: { value: 3, min: 0, max: 6, step: 1, label: 'Helicopter spots' },
    boatTo: { value: '', label: 'Zone the boat at the stern goes to (empty: none)' },
    boatLabel: { value: 'Boat ladder: to the islet', label: 'What the boat at the stern is (its hint)' },
    hatchTo: { value: 'below', label: 'Place the hatch by the island leads down to (empty: none)' },
  },
  build(p, { h }) {
    // (its shape, its drawn detail, the deck's marks, its sea, spawn and fire: its file's; a spot shown from its count)
    const ctx = { helipads: Math.max(0, Math.min(6, Math.round(Number(p.helipads ?? 3)))) };
    const prims = buildingPrims(CARRIER_DECK_FILE, h, ctx);
    const P = buildingPoints(CARRIER_DECK_FILE, 'drawing', ctx).find((q) => q.kind === 'carrierDeck');
    if (!prims || !P) {
      console.warn(`carrierDeck: ${CARRIER_DECK_FILE} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    const shown = (q) => !q.when || holds(q.when, ctx);
    const props = P.props.filter(shown).map(({ when, ...q }) => (q.type === 'deckMarks' ? { ...q, marks: q.marks.filter(shown).map(({ when: _w, ...m }) => m) } : q));
    const { hatch, boat } = P;
    return {
      prims,
      props,
      // a Nimitz-class carrier displaces ~100 000 t on a ~20 000 m² waterplane: a flooded
      // compartment hardly moves it (the deck we see is a section of the whole ship)
      sea: P.sea,
      spawn: P.spawn,
      portals: [
        ...(p.hatchTo ? [{ p: hatch.p, r: hatch.r, to: p.hatchTo, label: hatch.label, arrive: hatch.arrive }] : []),
        ...(p.boatTo ? [{ p: boat.p, r: boat.r, to: p.boatTo, label: p.boatLabel ?? 'Boat ladder', arrive: boat.arrive }] : []),
      ],
      ignite: P.ignite,
    };
  },
};

// (the jet parked on deck, jet: a model file, public/library/models/jet.json; FEAT-200, WP-MODELFILES6A)

// (below deck, carrierBelow: a model file, public/library/models/carrierBelow.json, over its baked files; FEAT-200,
// WP-MODELFILES2)

/**
 * The aircraft carrier as one object: its hull and flight deck (carrierDeck's build and params),
 * and in it, as objects of their own (models/composite.js), the jets on its catapults and in its
 * deck park, the flight of four overhead, a tow tractor, gas bottles and oil drums by the island,
 * and below deck a place of its own (corridors, mess, berthing, a server room, guards) with under
 * it the lower decks below the waterline, a place again. Placed anywhere, all of it comes along:
 * moved or turned, the jets go with the deck; each stays selectable and editable on its own.
 *
 * `children` are in the carrier's frame: its origin is the middle of its keel (the deck at
 * deckHeight above it), x along the ship (the bow at +x), z across.
 */
export const carrier = {
  label: 'Aircraft carrier (deck, jets, below deck: an object of objects)',
  params: carrierDeck.params,
  build: carrierDeck.build,
  /** What a new carrier holds (the editor's palette; the carrier scenario). */
  children: (p = {}) => carrierChildren(p),
};

/**
 * The carrier's objects, for a deck of the default size (210 × 48 m, deck at 11 m). keys: the
 * names of its places (below deck, the lower decks).
 */
export function carrierChildren(p = {}, keys = { below: 'below', lower: 'lower' }) {
  const D = p.deckHeight ?? 11;
  const jet = (x, z, rotation, params) => ({ type: 'jet', params, x, z, y: D, rotation });
  return [
    // on the catapults: two at the bow, two in the waist (each one's run clear of the parked
    // ones' wings; their tails overhang the deck edge, as they do on a carrier)
    ...[[39, -6], [39, 4], [-21, -15.6], [-21, -4.8]].map(([x, z], k) => jet(x, z, 0, { color: k % 2 ? '#7a8590' : '#6f7b86' })),
    // parked along the bow, both sides, tails to the deck edge
    ...[44, 55, 66, 77].map((x) => jet(x, 16.5, 90, { rockets: 4 })),
    ...[54, 65, 76, 87].map((x) => jet(x, -18.6, -90, { rockets: 4 })),
    // and aft of the island (the "corral")
    ...[-44, -33, -22, -11].map((x) => jet(x, 16.5, 90, { rockets: 0, fuelLiters: 800 })),
    // a flight of four overhead (ai/flight.js): in formation round the ship, its leader calling the moves
    { type: 'jetFlight', params: { count: 4, altitude: 160, orbitRadius: 600 }, x: 0, z: 0 },
    // a tow tractor, oxygen and propane bottles by the island
    { type: 'car', params: { length: 2.8, width: 1.6, height: 1.1, bodyColor: '#d8b21c', fuelLiters: 30, tankMaterial: 'steel' }, x: -1.5, z: 13.5, y: 'auto', rotation: 90 },
    { type: 'gasCylinder', params: { capacity: 40, fill: 0.9, color: '#2f6b3a' }, x: 1.6, z: 22.2, y: 'auto' },
    { type: 'gasCylinder', params: { capacity: 11, fill: 0.8 }, x: 2.3, z: 22.3, y: 'auto' },
    // two oil drums by the island (library/models/scannedProp.json)
    { type: 'scannedProp', params: { asset: 'drum' }, x: 3.4, z: 22.1, y: 'auto' },
    { type: 'scannedProp', params: { asset: 'drum' }, x: 4.1, z: 22.2, y: 'auto', rotation: 40 },
    // below deck: a place of its own in the hull under the flight deck (its floor 4.3 m below
    // the deck), and under it the lower decks, below the waterline
    {
      type: 'place',
      key: keys.below,
      name: 'Below deck',
      indoor: true,
      x: 0,
      y: D - 4.3,
      z: 0,
      world: { size: [32, 3.6, 17], h: 0.2, ground: 'none' },
      view: { camera: [16, 14, -8], walk: true },
      objects: [
        { type: 'carrierBelow', params: { downTo: keys.lower, upTo: '..' }, x: 16, z: 8.5 },
        { type: 'enemy', params: { count: 2, spread: 1, level: 0.2, patrol: 'route', patrolWidth: 18, patrolDepth: 1, patrolOffsetX: -4 }, x: 24, z: 8.5 },
        { type: 'enemy', params: { count: 2, spread: 1.5, level: 0.2, seed: 2 }, x: 8, z: 4.5 },
        // a rack of gas cylinders against the aft bulkhead of the store room (welding and cutting
        // gas for the ship's workshop, galley spares), on the deck plating: library/models/gasCylinder.json
        { type: 'gasCylinder', params: { capacity: 33, fill: 0.8, color: '#2f6b3a' }, x: 2.75, z: 10.5, y: 0 },
        { type: 'gasCylinder', params: { capacity: 11, fill: 0.8 }, x: 2.7, z: 11.2, y: 0 },
        { type: 'gasCylinder', params: { capacity: 11, fill: 0.5 }, x: 2.7, z: 11.75, y: 0 },
        // the lower decks, below the waterline: corridors, cabins, watertight doors; the fuel line
        // bursts against the hull after 30 s, holes it, and the sea pours in (the ship settles and lists)
        {
          type: 'place',
          key: keys.lower,
          name: 'Lower decks (below the waterline)',
          indoor: true,
          x: 16,
          y: -7.2,
          z: 8.5,
          world: { size: [18, 7.2, 9.2], h: 0.2, ground: 'none' },
          view: { camera: [-3, 10, 14], walk: true },
          objects: [{ type: 'shipSection', params: { upTo: '..' }, x: 9, z: 4.5 }],
        },
      ],
    },
  ];
}

/** A carrier object at x, z of a world (its params over the defaults', its objects in it). */
export function carrierObject({ x, z, rotation = 0, params = {}, keys = { below: 'below', lower: 'lower' } } = {}) {
  return { type: 'carrier', params: { hatchTo: keys.below, ...params }, x, z, rotation, children: carrierChildren(params, keys) };
}
