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
 *                be boarded and flown (see walk/flight.js)
 *  carrierBelow  below deck: corridors, mess, berthing, a store room and a server
 *                room (raised floor with cables, racks, suspended ceiling, a locked
 *                glass door and an automatic inert-gas system that floods the room
 *                when its ceiling gets hot, if the room is closed)
 */
import { buildingPrims, buildingPoints } from './buildingFile.js';
import { layoutHolds as holds } from '../rig/rigLayout.js';

/** The flight deck's file (scripts/makeCarrierFile.mjs). */
export const CARRIER_DECK_FILE = 'ships/ships/carrier-deck';
const thinOf = (h) => (m) => Math.min(1, Math.max(0.003, m / h));

export const carrierDeck = {
  label: 'Carrier flight deck',
  about: 'The flight deck of a Nimitz-class carrier (210 × 48 m, its deck 11 m over the keel): its file, public/library/objects/ships/ships/carrier-deck (scripts/makeCarrierFile.mjs); its helicopter spots and where its hatch and boat ladder go its parameters',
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

export const carrierBelow = {
  label: 'Carrier below deck (passageways, gas line, sprinklers, server room)',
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
  build(p, { h, rng }) {
    const thin = thinOf(h);
    const L = p.length;
    const B = p.width;
    const H = p.height;
    const hx = L / 2;
    const hz = B / 2;
    const cw = 0.8; // half corridor width
    const t = Math.max(1.5 * h, 0.25); // bulkheads: thick enough that carving on both sides always leaves a voxel
    const bulk = { material: 'steel', finish: 'paintedSteel', density: thin(0.008), color: [0.82, 0.83, 0.8] };
    const prims = [
      // floor, overhead, outer bulkheads
      { shape: 'box', min: [-hx, 0, -hz], max: [hx, h, hz], material: 'steel', finish: 'nonSkid', density: thin(0.015), anchored: true, color: [0.35, 0.37, 0.38], hull: p.waterline > 0 },
      { shape: 'box', min: [-hx, H, -hz], max: [hx, H + h, hz], material: 'steel', finish: 'paintedSteel', density: thin(0.015), anchored: true, color: [0.6, 0.6, 0.58] },
      { shape: 'box', min: [-hx, h, -hz], max: [hx, H, hz], ...bulk, hull: p.waterline > 0 },
      // the main corridor and a cross corridor
      { shape: 'box', min: [-hx + 1, h * 1.01, -cw], max: [hx - 1, H - 0.01, cw], mode: 'carve' },
      { shape: 'box', min: [-cw, h * 1.01, -hz + 1], max: [cw, H - 0.01, hz - 1], mode: 'carve' },
      // the spaces beyond (tanks, voids) are closed and empty: keeps the steel volume small
      { shape: 'box', min: [hx - 1 + t, h * 1.01, -hz + t], max: [hx - t, H - 0.01, hz - t], mode: 'carve' },
      { shape: 'box', min: [-hx + t, h * 1.01, -hz + t], max: [-hx + 1 - t, H - 0.01, hz - t], mode: 'carve' },
      { shape: 'box', min: [-hx + 1, h * 1.01, hz - 1 + t], max: [hx - 1, H - 0.01, hz - t], mode: 'carve' },
      { shape: 'box', min: [-hx + 1, h * 1.01, -hz + t], max: [hx - 1, H - 0.01, -hz + 1 - t], mode: 'carve' },
    ];
    // cable runs along the corridor overhead
    prims.push({ shape: 'box', min: [-hx + 1, H - 0.25, -cw + 0.1], max: [hx - 1, H - 0.15, -cw + 0.45], material: 'cable', density: 0.4 });
    // the sea-water main (fire fighting, cooling) along the other side of the overhead
    prims.push({ shape: 'cylinder', a: [-hx + 1, H - 0.3, cw - 0.2], b: [hx - 1, H - 0.3, cw - 0.2], r: Math.max(0.04, h * 0.6), material: 'steel', finish: 'paintedSteel', color: [0.2, 0.45, 0.25], density: thin(0.004), anchored: true, waterPipe: { rate: 20, label: 'sea-water main' } });
    // the gas line (galley gas) under the deckhead of the main passageway, between the cable tray
    // and the sea-water main: it bursts on its timer (or only when a fire heats a joint or a blast
    // hits it, sim/explosions.js), and the burning jet plays across the passageway onto the cables
    // and the bulkhead opposite (the old office hallway's gas pipe burst, models/hallway.js)
    // (from forward of the ladder's hatch at the aft end: the line comes down through the deck there)
    const gasY = H - 0.15;
    const gasZ = 0.2;
    const gasJet = { height: 2 * cw * 0.9, dir: [0.3, -0.75, -0.6] }; // (across and down: it stays in the passageway)
    if (p.gasPipe) prims.push({ shape: 'cylinder', a: [-hx + 2.4, gasY, gasZ], b: [hx - 1, gasY, gasZ], r: Math.max(0.03, h * 0.6), material: 'steel', finish: 'paintedSteel', color: [0.85, 0.7, 0.1], density: thin(0.003), anchored: true, gasPipe: { power: p.gasPipePower, jetHeight: gasJet.height, dir: gasJet.dir } });
    const gasBurstX = -hx + 2.4 + p.gasPipeBurstAt * (L - 3.4);
    const doors = [];
    const room = (x0, x1, z0, z1, name, fill) => {
      prims.push({ shape: 'box', min: [x0 + t, h * 1.01, z0 + t], max: [x1 - t, H - 0.01, z1 - t], mode: 'carve' });
      // door from the corridor
      const zc = z0 > 0 ? z0 + t / 2 : z1 - t / 2;
      const xd = (x0 + x1) / 2;
      prims.push({ shape: 'box', min: [xd - 0.45, h * 1.01, zc - t], max: [xd + 0.45, 2.0, zc + t], mode: 'carve' });
      doors.push({ xd, zc, name });
      fill?.(x0 + t, x1 - t, z0 + t, z1 - t);
    };
    // port side (z < 0): mess, berthing; starboard (z > 0): store room, server room
    room(-hx + 1, -cw - 0.2, -hz + 1, -cw, 'mess', (a0, a1, b0, b1) => {
      for (let x = a0 + 1.2; x < a1 - 1; x += 2.4)
        prims.push(
          { shape: 'box', min: [x - 0.9, 0.72, (b0 + b1) / 2 - 0.4], max: [x + 0.9, 0.76, (b0 + b1) / 2 + 0.4], material: 'plastic', density: 0.4, color: [0.7, 0.68, 0.6] },
          { shape: 'box', min: [x - 0.8, h, (b0 + b1) / 2 - 0.9], max: [x + 0.8, 0.45, (b0 + b1) / 2 - 0.55], material: 'foam', color: [0.3, 0.32, 0.4] },
          { shape: 'box', min: [x - 0.8, h, (b0 + b1) / 2 + 0.55], max: [x + 0.8, 0.45, (b0 + b1) / 2 + 0.9], material: 'foam', color: [0.3, 0.32, 0.4] },
        );
    });
    room(cw + 0.2, hx - 1, -hz + 1, -cw, 'berthing', (a0, a1, b0) => {
      for (let x = a0 + 0.2; x < a1 - 2; x += 2.3)
        for (const y of [h + 0.35, 1.3])
          prims.push(
            { shape: 'box', min: [x, y, b0 + 0.05], max: [x + 2, y + 0.06, b0 + 0.85], material: 'steel', density: thin(0.003) },
            { shape: 'box', min: [x + 0.05, y + 0.06, b0 + 0.1], max: [x + 1.95, y + 0.22, b0 + 0.8], material: 'foam', color: [0.35, 0.4, 0.5] },
          );
    });
    room(-hx + 1, -cw - 0.2, cw, hz - 1, 'store', (a0, a1, b0, b1) => {
      for (let x = a0 + 0.3; x < a1 - 0.6; x += 0.7)
        for (let k = 0; k < 2 + Math.floor(rng() * 2); k++)
          prims.push({ shape: 'box', min: [x, h + k * 0.5, b1 - 0.6], max: [x + 0.6, h + (k + 1) * 0.5 - 0.02, b1 - 0.05], material: 'paper', density: 0.25, color: [0.65, 0.5, 0.32], variation: 0.15 });
    });
    // the server room: raised floor with cables underneath, racks, suspended ceiling
    const sx0 = cw + 0.2;
    const sx1 = hx - 1;
    const sz0 = cw;
    const sz1 = hz - 1;
    let rackFire = null;
    room(sx0, sx1, sz0, sz1, 'server room', (a0, a1, b0, b1) => {
      const rf = Math.max(0.4, 3 * h); // raised floor height
      prims.push(
        { shape: 'box', min: [a0, h, b0], max: [a1, rf - h, b1], material: 'cable', density: 0.15, mode: 'fill', fill: 0.6 },
        { shape: 'box', min: [a0, rf - h, b0], max: [a1, rf, b1], material: 'steel', density: thin(0.006), color: [0.75, 0.76, 0.78] },
      );
      for (let x = a0 + 1, k = 0; x < a1 - 0.8; x += 2.2, k++) {
        // an electrical fault in the second row, at mid height inside the rack
        if (k === 1 || !rackFire) rackFire = [x + 0.85, rf + 0.6, (b0 + b1) / 2]; // against the side of the rack
        // a row of racks: servers (plastic, boards, cables) behind perforated
        // front and back doors (open to the air), steel tops and end panels
        prims.push(
          { shape: 'box', min: [x, rf, b0 + 1], max: [x + 0.7, rf + 1.9, b1 - 1], material: 'plastic', density: 0.15, color: [0.15, 0.16, 0.18], variation: 0.1 },
          { shape: 'box', min: [x, rf + 1.85, b0 + 1], max: [x + 0.7, rf + 2.0, b1 - 1], material: 'steel', density: thin(0.002), color: [0.12, 0.12, 0.14] },
          { shape: 'box', min: [x, rf, b0 + 1], max: [x + 0.7, rf + 2.0, b0 + 1.05], material: 'steel', density: thin(0.002), color: [0.12, 0.12, 0.14] },
          { shape: 'box', min: [x, rf, b1 - 1.05], max: [x + 0.7, rf + 2.0, b1 - 1], material: 'steel', density: thin(0.002), color: [0.12, 0.12, 0.14] },
          { shape: 'box', min: [x + 0.2, rf + 1.9, b0 + 1.1], max: [x + 0.5, rf + 2.05, b1 - 1.1], material: 'cable', density: 0.4 },
        );
      }
      // suspended ceiling (tiles in a grid) under the overhead
      const ceil = H - 0.35;
      for (let x = a0; x < a1 - 0.3; x += 0.6)
        for (let z = b0; z < b1 - 0.3; z += 0.6)
          prims.push({ shape: 'box', min: [x, ceil, z], max: [Math.min(a1, x + 0.6), ceil + h * 0.9, Math.min(b1, z + 0.6)], material: 'ceilingTile', density: thin(0.015), group: true });
      for (let x = a0; x <= a1; x += 1.2) prims.push({ shape: 'box', min: [x - 0.01, ceil, b0], max: [x + 0.01, H, b1], material: 'steelProfile', density: thin(0.0015) });
    });
    // doors: steel, with the server room door a locked glass door
    for (const d of doors) {
      if (d.name === 'server room') {
        prims.push(
          { shape: 'box', min: [d.xd - 0.45, h * 1.01, d.zc - h / 2], max: [d.xd + 0.45, 2.0, d.zc + h / 2], material: 'aluminium', density: thin(0.004), color: [0.75, 0.76, 0.78], door: d.name, doorLocked: true },
          { shape: 'box', min: [d.xd - 0.3, 0.6, d.zc - h / 2], max: [d.xd + 0.3, 1.85, d.zc + h / 2], material: 'glass', density: thin(0.01), door: d.name, doorLocked: true },
        );
      } else {
        prims.push({ shape: 'box', min: [d.xd - 0.45, h * 1.01, d.zc - h / 2], max: [d.xd + 0.45, 2.0, d.zc + h / 2], material: 'steel', density: thin(0.008), color: [0.7, 0.72, 0.7], door: d.name });
      }
    }
    // ladder up to the flight deck at the aft end of the corridor
    const lx = -hx + 1.6;
    prims.push({ shape: 'box', min: [lx - 0.4, H - 0.01, -0.5], max: [lx + 0.4, H + h + 0.01, 0.5], mode: 'carve' });
    return {
      prims,
      heaters: [
        { pos: rackFire, power: 15000, radius: 0.2, height: 0.6, igniteRadius: 0.5, start: p.rackFireAfter, label: 'server rack', event: 'rackFire', until: p.rackFireAfter + 120 },
        // the gas line bursting in the main passageway (by default after the rack fire has burnt out, 25-145 s)
        ...(p.gasPipe && p.gasPipeBurst === 'after delay'
          ? [{ pos: [gasBurstX, gasY, gasZ - 0.08], power: p.gasPipePower, radius: 0.2, ...gasJet, start: p.gasPipeBurstAfter, label: 'gas pipe', event: 'pipeBurst', jet: true, smokeYield: 0.004 }]
          : []),
      ],
      // glass-bulb sprinklers under the deckhead of the main passageway, every ~3 m (68 °C bulbs), their
      // heads hung below the cable tray and the pipes (in the hot layer, not in the deckhead's cells)
      // (laid out from the burst position, on the side the jet plays on: the head over it is in the
      // plume, as a real head over a fire; the coarse air below deck spreads little along the deckhead)
      sprinklers: p.sprinklers ? sprinklerRow(-hx + 1, hx - 1, gasBurstX + 0.4, 3).map((x) => ({ p: [x, H - 0.3, -0.5] })) : [],
      spawn: { p: [lx + 1.2, h, 0], yaw: 0 },
      portals: [
        ...(p.upTo ? [{ p: [lx, h, 0], r: 0.9, to: p.upTo, label: 'Ladder: flight deck' }] : []),
        // down to the lower decks, below the waterline (shipSection)
        ...(p.downTo ? [{ p: [hx - 1.4, h, 0], r: 0.9, to: p.downTo, label: 'Ladder: down to the lower decks', arrive: { p: [hx - 2.6, h, 0], yaw: Math.PI } }] : []),
      ],
      sea: p.waterline > 0 ? { level: p.waterline, box: [-hx, -hz, hx, hz], ship: { keel: -8, deck: H + 6, displacement: 1.0e8, waterplane: 20000, beam: 77, length: 333, kg: 15 } } : undefined,
      inertSystems: p.inertSystem ? [{ p: [(sx0 + sx1) / 2, H - 0.6, (sz0 + sz1) / 2], trigger: 57, label: 'server room inert-gas system' }] : [],
    };
  },
};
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
