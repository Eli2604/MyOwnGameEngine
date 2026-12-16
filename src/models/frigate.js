import { NATION_IDS } from '../ship/nations.js';
import '../ship/worldSteps.js'; // (her world steps registered with the simulation: sim/worldSteps.js)
import { frigateLayout, halfBreadth, innerHalf, railY, sternX, stemX, DECK_Y, BREAKS, DECK_THICK, KEEL_Y, KEEL_DEPTH, HULL } from '../ship/frigateLayout.js';

/**
 * The frigate (src/ship/frigateLayout.js: a Spanish frigate of the 1780s, 46 m on deck) as
 * voxels, at anchor: its hull, the decks you walk (the gun deck under the upper deck, the
 * quarterdeck and forecastle, the gangways along the waist), the companion ladders between them,
 * its masts' feet, the capstan, the bitts, the guns on their carriages, the galley's stove, the
 * boat on the booms.
 *
 * Simulated like any building (oak planking and decks burn, char and break; the guns are iron;
 * under the gun deck the hold is filled: ballast and stores, so the sea never shows inside it) but
 * hidden: the ship is drawn by render/frigate.js from the same layout, part by part over its
 * voxels (render/villageDrawing.js), and its masts, yards, rigging and sails over the hull.
 *
 * Frame: the layout's (x forward, y up, z to port), its origin on the waterline amidships: place
 * it with its frame at the sea's level (in a place: y = the sea's level less a voxel).
 */
const hid = { hidden: true, anchored: true };
const WOOD = { material: 'oak', color: [0.36, 0.26, 0.17], ...hid };
const PLANK = { material: 'wood', color: [0.62, 0.5, 0.34], ...hid };
const IRON = { material: 'steel', color: [0.12, 0.12, 0.12], ...hid };
/** Her crew's skill and her gear and load, as the prop carries them (only what differs from the defaults). */
function gearParams(p) {
  const o = {};
  if (p.crewLevel && p.crewLevel !== 'unrated') o.crewLevel = p.crewLevel;
  if (p.cargo && p.cargo !== 'none') (o.cargo = p.cargo), (o.cargoKg = p.cargoKg ?? 0), (o.cargoSecured = p.cargoSecured !== false);
  if (p.powder != null && p.powder !== 6000) o.powder = p.powder;
  if (p.shot != null && p.shot !== 30000) o.shot = p.shot;
  // (her crew as a group of the 👥 Groups: its men at her stations with their orders, src/ship/crewGroups.js)
  if (p.crewGroup) o.crewGroup = p.crewGroup;
  return o;
}
/** m: how thick the hold's fill (ballast and stores) is under the gun deck and inside her planking; hollow within. */
const HOLD_SHELL = 0.75;

export const frigate = {
  label: 'Frigate (18th-century Spanish: 36 guns, three masts)',
  params: {
    furnished: { value: true, label: 'Guns, capstan, galley and boat (voxels to walk round)' },
    sails: { value: 'set', options: ['set', 'furled'], label: 'Her sails (as drawn, until they are worked)' },
    boatTo: { value: '', label: 'Place the boat alongside takes you to (down the side at the entry port)' },
    boatLabel: { value: 'Boat', label: 'What the boat is (its hint)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed (its looks)' },
    nation: { value: 'spain', options: NATION_IDS, label: 'Her flag (ships of different flags fight when they meet: src/ship/battle.js)' },
    hull: { value: true, label: 'Her hull as voxels (decks to walk at her berth); off: a ship at sea, under way from the start' },
    cruise: { value: -1, min: -1, max: 359, step: 1, label: 'At sea: the course she cruises on (degrees, as the wind: −1 none)' },
    way: { value: 0, min: -1, max: 6, step: 0.5, label: 'Cruising: her way at the start (m/s; −1 her way for the wind, 0 from rest)' },
    land: { value: '', label: 'The land round her place (models/fantasyIsland.js LANDS: her bed off its grid)' },
    landX: { value: 0, min: -5000, max: 5000, step: 0.1, label: 'Her place’s origin in the land’s world: x (m)' },
    landZ: { value: 0, min: -5000, max: 5000, step: 0.1, label: 'Her place’s origin in the land’s world: z (m)' },
    // her crew by their skills and her gear and load (PLAN3 DG: ai/crewSkills.js, src/ship/shipParts.js)
    crewLevel: { value: 'unrated', options: ['unrated', 'recruit', 'regular', 'veteran', 'elite'], label: 'Her crew’s skill (rated: each man a tree; who takes the helm, the guns, the carpenter’s party by it; unrated: as before)' },
    cargo: { value: 'none', options: ['none', 'grain', 'rum', 'timber', 'cloth', 'oil'], label: 'Her cargo (it weighs her down; rum, oil and cloth burn hard)' },
    cargoKg: { value: 0, min: 0, max: 200000, step: 1000, label: 'Her cargo’s weight (kg)' },
    cargoSecured: { value: true, label: 'Her cargo secured (unsecured, it shifts to her low side when she heels hard over)' },
    powder: { value: 6000, min: 0, max: 20000, step: 100, label: 'Powder in her magazine (kg: under 200 a fire there burns, it does not blow her up)' },
    shot: { value: 30000, min: 0, max: 60000, step: 500, label: 'Round shot in her lockers (kg)' },
    crewGroup: { value: null, list: true, label: 'Her crew as a group (a crew group of the 👥 Groups, its agents with it: placed from the Groups, frigate-crew; none: her fifty as before)' },
  },
  build(p, { h }) {
    const L = frigateLayout();
    // (a ship at sea: no voxels, only her simulation and drawing: src/ship/frigateWorld.js frees her)
    const prop = { type: 'frigate', params: { seed: p.seed, sails: p.sails, nation: p.nation ?? 'spain', hull: p.hull !== false, cruise: p.cruise ?? -1, way: p.way ?? 0, land: p.land || '', landX: p.landX ?? 0, landZ: p.landZ ?? 0, ...gearParams(p) }, p: [0, 0, 0] };
    if (p.hull === false) return { prims: [], portals: [], props: [prop] };
    const g = DECK_Y.gun;
    const u = DECK_Y.upper;
    const q = DECK_Y.quarterdeck;
    const T = HULL.frame;
    const top = Math.max(railY(sternX(8)), railY(stemX(8)), 8.2);
    const x0 = sternX(top) - 0.3;
    const x1 = stemX(top) + 0.3;
    const prims = [];
    const thin = (m) => Math.min(1, Math.max(0.004, m / h));
    // the keel under it all
    prims.push({ shape: 'box', min: [sternX(KEEL_Y) - 0.1, KEEL_Y - KEEL_DEPTH, -0.18], max: [stemX(KEEL_Y) + 0.2, KEEL_Y + 0.05, 0.18], ...WOOD });
    // the hull's shell: the side's thickness (planking, frames, ceiling) up to the rail, the stern
    // closed by its transom over the counter; under the gun deck the hold, filled
    const inHull = (x, y, z) => {
      const b = halfBreadth(x, y);
      return b > 0 && Math.abs(z) <= b && y <= railY(x);
    };
    prims.push({
      shape: 'custom',
      bounds: [[x0, KEEL_Y, -6.2], [x1, top, 6.2]],
      test: (x, y, z) => y > KEEL_Y && inHull(x, y, z) && (Math.abs(z) >= halfBreadth(x, y) - T || x - sternX(y) < T + 0.05),
      ...WOOD,
      density: 0.85,
    });
    // (the fill is a shell HOLD_SHELL thick under the gun deck and inside her planking, bottom and ends, hollow
    // within: nothing reaches its middle (a round shot is spent in half that of stone, the sea has no way
    // in), and it was 120 000 of her place's 210 000 voxels, every one looked at by every pass over the
    // solids each step)
    const inFill = (x, y, z) => y < g - DECK_THICK && inHull(x, y, z) && Math.abs(z) < halfBreadth(x, y) - T + 0.01;
    const S = HOLD_SHELL;
    prims.push({
      shape: 'custom',
      bounds: [[x0, KEEL_Y, -6.2], [x1, g - DECK_THICK, 6.2]],
      test: (x, y, z) => inFill(x, y, z) && !(inFill(x, y + S, z) && inFill(x, y - S, z) && inFill(x - S, y, z) && inFill(x + S, y, z) && inFill(x, y, z - S) && inFill(x, y, z + S)),
      material: 'stone',
      color: [0.4, 0.38, 0.34],
      ...hid,
    });
    // the gunports: cut through the side
    for (const G of L.guns) {
      const s = Math.sign(G.port.centre[2]);
      const zo = Math.abs(G.port.centre[2]);
      const a = [G.port.centre[0] - G.port.width / 2, G.port.sill, s * (zo + 0.3)];
      const b = [G.port.centre[0] + G.port.width / 2, G.port.head, s * (zo - T - 0.25)];
      prims.push({ shape: 'box', min: a.map((v, k) => Math.min(v, b[k])), max: a.map((v, k) => Math.max(v, b[k])), mode: 'carve' });
    }
    // the decks: planking on beams (a voxel thick), the companionways open in the upper deck
    const open = L.hatches.filter((H) => H.open);
    const inHatch = (x, z, deck) => open.some((H) => H.deck === deck && Math.abs(x - H.centre[0]) < H.size[0] / 2 && Math.abs(z) < H.size[1] / 2);
    const deck = (y, test, name) =>
      prims.push({ shape: 'custom', bounds: [[x0, y - DECK_THICK, -6.2], [x1, y, 6.2]], test: (x, yy, z) => yy > y - DECK_THICK && yy < y && Math.abs(z) < innerHalf(x, y) + 0.05 && test(x, z), ...PLANK, density: thin(0.09), name });
    deck(g, () => true, 'gun deck');
    deck(u, (x, z) => !inHatch(x, z, 'upper'), 'upper deck');
    deck(q, (x) => x < BREAKS.quarterdeck, 'quarterdeck');
    deck(q, (x) => x > BREAKS.forecastle, 'forecastle');
    deck(q, (x, z) => x >= BREAKS.quarterdeck && x <= BREAKS.forecastle && Math.abs(z) > innerHalf(x, q) - 1.25, 'gangways');
    // the break of the quarterdeck: the cabin's bulkhead under it, a door in its middle
    prims.push({ shape: 'custom', bounds: [[BREAKS.quarterdeck - 0.15, u, -6], [BREAKS.quarterdeck + 0.1, q - DECK_THICK, 6]], test: (x, y, z) => x > BREAKS.quarterdeck - 0.15 && x < BREAKS.quarterdeck + 0.1 && y > u && y < q - DECK_THICK && Math.abs(z) < innerHalf(x, y) && !(Math.abs(z) < 0.55 && y < u + 1.95), ...PLANK, density: thin(0.06) });
    // the companion ladders: steps a quarter metre up and along (solid under: a stair you walk up)
    for (const Ld of L.ladders) {
      const dx = Math.sign(Ld.top[0] - Ld.foot[0]);
      const n = Math.round((Ld.top[1] - Ld.foot[1]) / h);
      for (let k = 0; k < n; k++) {
        // (each step one column of voxels: centred on the voxel centre nearest its middle; the frame's origin is a voxel centre)
        const c = Math.round((Ld.foot[0] + dx * (k + 0.5) * h - dx * 1e-3) / h) * h;
        prims.push({ shape: 'box', min: [c - 0.45 * h, Ld.foot[1], Ld.foot[2] - Ld.width / 2], max: [c + 0.45 * h, Ld.foot[1] + (k + 1) * h, Ld.foot[2] + Ld.width / 2], ...PLANK, density: thin(0.06) });
      }
    }
    // the masts' feet, through the decks (the rest of them is drawn: masts and rigging have no voxels)
    for (const M of L.masts) prims.push({ shape: 'cylinder', a: [M.x, g - DECK_THICK, 0], b: [M.x, top, 0], r: M.radius, ...WOOD, mode: 'replace' });
    if (p.furnished) {
      // the capstan, the riding bitts, the galley's stove, the wheel
      const C = L.capstan;
      prims.push({ shape: 'cylinder', a: [C.at[0], u, 0], b: [C.at[0], C.head.y1, 0], r: C.drum.radius + 0.08, ...WOOD });
      prims.push({ shape: 'cylinder', a: [C.at[0], C.head.y0, 0], b: [C.at[0], C.head.y1, 0], r: C.head.radius, ...WOOD });
      for (const z of L.bitts.z) prims.push({ shape: 'box', min: [L.bitts.x - 0.18, u, z - 0.18], max: [L.bitts.x + 0.18, L.bitts.y1, z + 0.18], ...WOOD });
      const Gy = L.galley;
      prims.push({ shape: 'box', min: [Gy.at[0] - Gy.size[0] / 2, u, -Gy.size[1] / 2], max: [Gy.at[0] + Gy.size[0] / 2, u + Gy.size[2], Gy.size[1] / 2], material: 'brick', color: [0.45, 0.25, 0.18], ...hid });
      prims.push({ shape: 'box', min: [L.wheel.at[0] - 0.12, q, -0.85], max: [L.wheel.at[0] + 0.12, q + 1.85, 0.85], ...WOOD, density: thin(0.1) });
      // the guns on their carriages (run out): the carriage oak, the barrel iron
      for (const G of L.guns) {
        const s = Math.sign(G.axis[2]);
        const fz = G.carriage.front[2];
        const rz = G.carriage.rear[2];
        const w = G.carriage.width / 2;
        prims.push({ shape: 'box', min: [G.at[0] - w, G.at[1], Math.min(fz, rz)], max: [G.at[0] + w, G.at[1] + G.carriage.height, Math.max(fz, rz)], ...WOOD, density: 0.5 });
        prims.push({ shape: 'cylinder', a: G.breech, b: [G.muzzle[0], G.muzzle[1], G.muzzle[2] - s * 0.35], r: G.calibre * 1.6, ...IRON, mode: 'replace' });
      }
      // the launch on the booms over the waist
      const B = L.boats[0];
      prims.push({ shape: 'box', min: [L.booms.x0, L.booms.y - 0.2, -L.booms.z], max: [L.booms.x1, L.booms.y, L.booms.z], ...WOOD, density: 0.3 });
      prims.push({ shape: 'ellipsoid', c: [B.at[0], B.at[1] + 0.25, 0], r: [B.length / 2, 0.5, B.beam / 2], ...PLANK, density: thin(0.04) });
    }
    // where you come aboard (walking in, or up the side from a boat): on the starboard gangway at
    // the entry port, facing inboard; E there takes you down the side into the boat
    const E = L.entry;
    const at = [E.top[0], q, E.top[2]];
    const portals = p.boatTo ? [{ p: at, r: 1.3, to: p.boatTo, label: p.boatLabel, arrive: { p: [at[0], q + 0.05, at[2]], yaw: Math.PI } }] : [];
    return {
      prims,
      portals,
      ignite: { p: [L.galley.at[0], u + 0.5, 0], radius: 0.4, power: 9000 },
      props: [prop],
      spawn: { p: [E.top[0], q + 0.05, E.top[2]], yaw: Math.PI },
    };
  },
};

export default frigate;
