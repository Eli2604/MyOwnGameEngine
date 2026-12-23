/**
 * Aircraft carrier zones.
 *
 *  carrierDeck   the flight deck above the sea (most of a Nimitz-class carrier's: room
 *                for a deck park of jets, four catapults, the angled landing deck with
 *                its arresting wires, helicopter spots): steel deck with markings, the
 *                island (bridge with windows), a hatch down below deck (a portal to the
 *                below-deck zone)
 *  jet           a jet fighter parked on deck: aluminium airframe, canopy glass,
 *                fuel tank (a pressure vessel), rockets under the wings; it can
 *                be boarded and flown (see player/flight.js)
 *  carrierBelow  below deck: corridors, mess, berthing, a store room and a server
 *                room (raised floor with cables, racks, suspended ceiling, a locked
 *                glass door and an automatic inert-gas system that floods the room
 *                when its ceiling gets hot, if the room is closed)
 */
import { buildingPrims, buildingPoints } from './buildingFile.js';
import { layoutHolds as holds } from '../rig/rigLayout.js';
import { primModel } from './primFile.js';

/** The flight deck's file (git e0001b44:scripts/makeCarrierFile.mjs). */
export const CARRIER_DECK_FILE = 'ships/ships/carrier-deck';
const thinOf = (h) => (m) => Math.min(1, Math.max(0.003, m / h));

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

export const jet = {
  label: 'Jet fighter (flyable)',
  params: {
    color: { value: '#7a8590', color: true, label: 'Paint' },
    fuelLiters: { value: 2000, min: 0, max: 6000, step: 50, label: 'Fuel (litres)' },
    rockets: { value: 8, min: 0, max: 16, step: 1, label: 'Rockets' },
  },
  build(p, { h }) {
    const thin = thinOf(h);
    const hex = parseInt(String(p.color).replace('#', ''), 16);
    const paint = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    const al = { material: 'aluminium', color: paint, density: thin(0.003), variation: 0.03 };
    const prims = [
      // fuselage, nose, tail cone
      { shape: 'capsule', a: [-6, 1.6, 0], b: [5, 1.6, 0], r: 0.75, ...al },
      { shape: 'cone', base: [5, 1.6, 0], r: 0.6, height: 2.4, ...al },
      // cockpit canopy
      { shape: 'ellipsoid', c: [3, 2.35, 0], r: [1.4, 0.45, 0.5], material: 'glass', density: thin(0.012), mode: 'set' },
      // wings, tail and fins
      { shape: 'box', min: [-2.5, 1.4, -5], max: [1, 1.55, 5], ...al },
      { shape: 'box', min: [-6.5, 1.5, -2.2], max: [-5, 1.6, 2.2], ...al },
      { shape: 'box', min: [-6.5, 1.6, -0.06], max: [-4.8, 4.2, 0.06], ...al },
      // engine nozzle
      { shape: 'cylinder', a: [-7.2, 1.6, 0], b: [-6, 1.6, 0], r: 0.5, material: 'steel', density: thin(0.006), color: [0.25, 0.22, 0.2] },
      // landing gear
      { shape: 'cylinder', a: [3.5, 0, -0.15], b: [3.5, 0, 0.15], r: 0.3, material: 'rubber', density: 0.3 },
      { shape: 'cylinder', a: [-1.5, 0, -1.6], b: [-1.5, 0, -1.2], r: 0.35, material: 'rubber', density: 0.3 },
      { shape: 'cylinder', a: [-1.5, 0, 1.2], b: [-1.5, 0, 1.6], r: 0.35, material: 'rubber', density: 0.3 },
      { shape: 'box', min: [3.45, 0.3, -0.05], max: [3.55, 1.1, 0.05], material: 'steel', density: 0.2 },
      { shape: 'box', min: [-1.55, 0.35, -1.45], max: [-1.45, 1.4, -1.35], material: 'steel', density: 0.2 },
      { shape: 'box', min: [-1.55, 0.35, 1.35], max: [-1.45, 1.4, 1.45], material: 'steel', density: 0.2 },
    ];
    // rockets under the wings
    const n = p.rockets;
    for (let k = 0; k < n; k++) {
      const side = k % 2 ? 1 : -1;
      const z = side * (1.8 + Math.floor(k / 2) * 0.7);
      prims.push({ shape: 'cylinder', a: [-1.5, 1.2, z], b: [0.5, 1.2, z], r: 0.08, material: 'steel', density: 0.3, color: [0.85, 0.85, 0.8] });
    }
    // internal fuel tank: a pressure vessel of jet fuel
    if (p.fuelLiters > 0)
      prims.push(
        { shape: 'box', min: [-3, 1.2, -0.45], max: [1, 2.0, 0.45], material: 'aluminium', density: thin(0.003), vessel: 'fuel' },
        { shape: 'box', min: [-2.8, 1.3, -0.35], max: [0.8, 1.9, 0.35], material: 'gasoline', vessel: 'fuel', vesselRole: 'contents' },
      );
    for (const pr of prims) if (pr.mode !== 'carve') pr.hidden = true; // drawn as the aircraft (render/vehicles.js)
    return {
      prims,
      vessels: p.fuelLiters > 0 ? { fuel: { burstPressure: 3e5, ventPressure: 3e4, ventRate: 0.01, ullage: 0.1, volume: p.fuelLiters / 1000 / 0.9 } } : {},
      vehicle: { type: 'jet', seat: [3, 2.4, 0], rockets: n, color: p.color },
      ignite: { p: [-6, 1.6, 0], radius: 0.6, power: 20000, materials: ['gasoline', 'rubber'] },
    };
  },
};

/** Positions every `step` m from x0 to x1 that include x (a row of sprinkler heads). */
function sprinklerRow(x0, x1, x, step) {
  const out = [];
  for (let k = Math.ceil((x0 + 0.3 - x) / step); x + k * step <= x1 - 0.3; k++) out.push(x + k * step);
  return out;
}

// (its shape is files now: FEAT-200, WP-E; what its builder made at a464b647 for the scenes' parameters and its defaults,
// generated/carrierBelow/<hash>: tools/authoring/primFiles.mjs carrierBelow; read by models/primFile.js)
export const carrierBelow = primModel('carrierBelow', {
  label: 'Carrier below deck (passageways, gas line, sprinklers, server room)',
  // (its fire, its gas line's burst and its systems do not shape it: one file for all their values, made at their
  // defaults; the placement's put back here, where the builder put them)
  free: ['rackFireAfter', 'gasPipeBurst', 'gasPipeBurstAfter', 'gasPipeBurstAt', 'gasPipePower', 'sprinklers', 'inertSystem'],
  // (where its ladders lead shapes it only by whether they lead anywhere: their portals' `to` the placement's)
  flags: ['upTo', 'downTo'],
  pass(out, p) {
    out.portals = (out.portals ?? []).map((q) => ({ ...q, to: q.label === 'Ladder: flight deck' ? p.upTo : p.downTo }));
    const L = p.length, hx = L / 2, H = p.height;
    const gasBurstX = -hx + 2.4 + p.gasPipeBurstAt * (L - 3.4);
    const rack = out.heaters.find((q) => q.event === 'rackFire');
    if (rack) Object.assign(rack, { start: p.rackFireAfter, until: p.rackFireAfter + 120 });
    const pipe = out.heaters.find((q) => q.event === 'pipeBurst');
    out.heaters = out.heaters.filter((q) => q !== pipe);
    if (pipe && p.gasPipe && p.gasPipeBurst === 'after delay') out.heaters.push({ ...pipe, pos: [gasBurstX, pipe.pos[1], pipe.pos[2]], power: p.gasPipePower, start: p.gasPipeBurstAfter });
    for (const q of out.prims) if (q.gasPipe) q.gasPipe = { ...q.gasPipe, power: p.gasPipePower };
    const sy = out.sprinklers?.[0]?.p ?? [0, H - 0.3, -0.5];
    out.sprinklers = p.sprinklers ? sprinklerRow(-hx + 1, hx - 1, gasBurstX + 0.4, 3).map((x) => ({ p: [x, sy[1], sy[2]] })) : [];
    if (!p.inertSystem) out.inertSystems = [];
    return out;
  },
  params: {
    length: { value: 30, min: 16, max: 50, step: 1, label: 'Length (m)' },
    width: { value: 15, min: 10, max: 24, step: 0.5, label: 'Width (m)' },
    height: { value: 2.8, min: 2.4, max: 4, step: 0.1, label: 'Deck height (m)' },
    rackFireAfter: { value: 25, min: 0, max: 600, step: 1, label: 'Server rack fire after (s)' },
    gasPipe: { value: true, label: 'Gas line along the main passageway overhead' },
    gasPipeBurst: { value: 'after delay', options: ['after delay', 'only by fire or blast'], label: 'Gas line burst' },
    gasPipeBurstAfter: { value: 150, min: 0, max: 900, step: 1, label: 'Gas line bursts after (s)' },
    gasPipeBurstAt: { value: 0.3, min: 0.05, max: 0.95, step: 0.01, label: 'Burst position along the passageway (aft to fore)' },
    gasPipePower: { value: 150000, min: 10000, max: 1000000, step: 5000, label: 'Burning gas jet (W)' },
    sprinklers: { value: true, label: 'Sprinklers in the main passageway' },
    inertSystem: { value: true, label: 'Server room inert-gas system' },
    downTo: { value: '', label: 'Zone the ladder at the forward end leads down to (empty: none)' },
    upTo: { value: 'deck', label: "Place the ladder up leads to ('..': the place this one is in)" },
    waterline: { value: 4.5, min: 0, max: 8, step: 0.1, label: 'Sea level above this deck (m, 0: above the sea)' },
  },
});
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
    // two oil drums by the island (models/scannedProp.js)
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
        // gas for the ship's workshop, galley spares), on the deck plating: models/gasCylinder.js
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
