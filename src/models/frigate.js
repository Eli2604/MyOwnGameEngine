import { NATION_IDS } from '../ai/nations.js';
import '../vehicles/ship/register.js'; // (her world steps registered with the simulation: sim/worldSteps.js)
import { frigateLayout, DECK_Y } from '../vehicles/ship/frigateLayout.js';
import { primModel } from './primFile.js';

/**
 * The frigate (src/vehicles/ship/frigateLayout.js: a Spanish frigate of the 1780s, 46 m on deck) as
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
/** Her crew's skill and her gear and load, as the prop carries them (only what differs from the defaults). */
function gearParams(p) {
  const o = {};
  if (p.crewLevel && p.crewLevel !== 'unrated') o.crewLevel = p.crewLevel;
  if (p.cargo && p.cargo !== 'none') (o.cargo = p.cargo), (o.cargoKg = p.cargoKg ?? 0), (o.cargoSecured = p.cargoSecured !== false);
  if (p.powder != null && p.powder !== 6000) o.powder = p.powder;
  if (p.shot != null && p.shot !== 30000) o.shot = p.shot;
  // (her crew as a group of the 👥 Groups: its men at her stations with their orders, src/ai/crews/crewGroups.js)
  if (p.crewGroup) o.crewGroup = p.crewGroup;
  // (her fleet, FEAT-193: its id, her place in its line, its group on the first: src/ai/commanders/fleet.js bindSceneFleets)
  if (p.fleet) (o.fleet = p.fleet), (o.fleetSlot = p.fleetSlot ?? 0);
  if (p.fleetDef) o.fleetDef = p.fleetDef;
  return o;
}

// (its shape is files now: FEAT-200, WP-E; what its builder made at ba9d7d29 for the scenes' parameters and its defaults,
// generated/frigate/<hash>: tools/authoring/primFiles.mjs frigate; read by models/primFile.js)
export const frigate = primModel('frigate', {
  label: 'Frigate (18th-century Spanish: 36 guns, three masts)',
  // (her flag, sails, looks, course, land, crew, gear and load, and where her boat takes you do not shape her hull: the
  // prop that carries them and her boat's way down the side are made here; at sea (no hull) she lays nothing)
  free: ['sails', 'boatTo', 'boatLabel', 'seed', 'nation', 'cruise', 'way', 'land', 'landX', 'landZ', 'crewLevel', 'cargo', 'cargoKg', 'cargoSecured', 'powder', 'shot', 'crewGroup', 'fleet', 'fleetSlot', 'fleetDef'],
  bare: (p) => p.hull === false,
  pass(out, p) {
    // (a ship at sea: no voxels, only her simulation and drawing: src/vehicles/ship/frigateWorld.js frees her)
    const prop = { type: 'frigate', params: { seed: p.seed, sails: p.sails, nation: p.nation ?? 'spain', hull: p.hull !== false, cruise: p.cruise ?? -1, way: p.way ?? 0, land: p.land || '', landX: p.landX ?? 0, landZ: p.landZ ?? 0, ...gearParams(p) }, p: [0, 0, 0] };
    if (p.hull === false) return { prims: [], portals: [], props: [prop] };
    // where you come aboard (walking in, or up the side from a boat): on the starboard gangway at the entry port,
    // facing inboard; E there takes you down the side into the boat
    const E = frigateLayout().entry, q = DECK_Y.quarterdeck;
    const at = [E.top[0], q, E.top[2]];
    out.portals = p.boatTo ? [{ p: at, r: 1.3, to: p.boatTo, label: p.boatLabel, arrive: { p: [at[0], q + 0.05, at[2]], yaw: Math.PI } }] : [];
    out.props = [prop];
    return out;
  },
  params: {
    furnished: { value: true, label: 'Guns, capstan, galley and boat (voxels to walk round)' },
    sails: { value: 'set', options: ['set', 'furled'], label: 'Her sails (as drawn, until they are worked)' },
    boatTo: { value: '', label: 'Place the boat alongside takes you to (down the side at the entry port)' },
    boatLabel: { value: 'Boat', label: 'What the boat is (its hint)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed (its looks)' },
    nation: { value: 'spain', options: NATION_IDS, label: 'Her flag (ships of different flags fight when they meet: src/ai/commanders/battle.js)' },
    hull: { value: true, label: 'Her hull as voxels (decks to walk at her berth); off: a ship at sea, under way from the start' },
    cruise: { value: -1, min: -1, max: 359, step: 1, label: 'At sea: the course she cruises on (degrees, as the wind: −1 none)' },
    way: { value: 0, min: -1, max: 6, step: 0.5, label: 'Cruising: her way at the start (m/s; −1 her way for the wind, 0 from rest)' },
    land: { value: '', label: 'The land round her place (its heightmap, files/landMaps.js: her bed off its grid)' },
    landX: { value: 0, min: -5000, max: 5000, step: 0.1, label: 'Her place’s origin in the land’s world: x (m)' },
    landZ: { value: 0, min: -5000, max: 5000, step: 0.1, label: 'Her place’s origin in the land’s world: z (m)' },
    // her crew by their skills and her gear and load (PLAN3 DG: ai/crewSkills.js, src/vehicles/ship/parts.js)
    crewLevel: { value: 'unrated', options: ['unrated', 'recruit', 'regular', 'veteran', 'elite'], label: 'Her crew’s skill (rated: each man a tree; who takes the helm, the guns, the carpenter’s party by it; unrated: as before)' },
    cargo: { value: 'none', options: ['none', 'grain', 'rum', 'timber', 'cloth', 'oil'], label: 'Her cargo (it weighs her down; rum, oil and cloth burn hard)' },
    cargoKg: { value: 0, min: 0, max: 200000, step: 1000, label: 'Her cargo’s weight (kg)' },
    cargoSecured: { value: true, label: 'Her cargo secured (unsecured, it shifts to her low side when she heels hard over)' },
    powder: { value: 6000, min: 0, max: 20000, step: 100, label: 'Powder in her magazine (kg: under 200 a fire there burns, it does not blow her up)' },
    shot: { value: 30000, min: 0, max: 60000, step: 500, label: 'Round shot in her lockers (kg)' },
    crewGroup: { value: null, list: true, label: 'Her crew as a group (a crew group of the 👥 Groups, its agents with it: placed from the Groups, frigate-crew; none: her fifty as before)' },
    // (her fleet, FEAT-193: placed from a fleet of the 👥 Groups, ai/groups.js groupVehicles)
    fleet: { value: '', label: 'Her fleet (its group id: the ships of one fleet sail and fight under its orders, src/ai/commanders/fleet.js)' },
    fleetSlot: { value: 0, min: 0, max: 31, step: 1, label: 'Her place in her fleet’s line (0: its leader)' },
    fleetDef: { value: null, list: true, label: 'Her fleet’s group (on its leader: its vessels, squadrons and orders)' },
  },
});

export default frigate;
