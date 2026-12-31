/**
 * Small things of the Fantasy world's places (they were in models/fantasyIsland.js with the dragon isle's land, whose
 * height functions are an authoring tool now: tools/authoring/lands/dragonIsle.js, its places laid from land files,
 * FEAT-200 stage 7): a signpost (a road to another place) and a landing stage with a boat.
 */
import { placeRowBoat } from '../vehicles/boat/rowBoat.js';

/**
 * A signpost at a road's end: walk up to it and press E to go along the road to another place
 * (a portal); coming back from there you arrive here at `arrive` (its frame).
 */
export const signpost = {
  label: 'Signpost (a road to another place)',
  params: {
    to: { value: '', label: 'Place the road goes to' },
    label: { value: 'Road', label: 'What it says (its hint)' },
    arriveX: { value: 1.5, min: -10, max: 10, step: 0.1, label: 'Coming back: arrive here, X (m)' },
    arriveZ: { value: 0, min: -10, max: 10, step: 0.1, label: 'Coming back: arrive here, Z (m)' },
    arriveYaw: { value: 0, min: -180, max: 180, step: 5, label: 'Coming back: facing (degrees)' },
  },
  build(p, { h }) {
    const wood = { material: 'wood', color: [0.42, 0.3, 0.18], anchored: true };
    const prims = [
      { shape: 'box', min: [-0.06, 0, -0.06], max: [0.06, 2.1, 0.06], ...wood },
      { shape: 'box', min: [-0.05, 1.6, -0.45], max: [0.05, 1.95, 0.45], material: 'wood', color: [0.62, 0.48, 0.3], anchored: true },
    ];
    return {
      prims,
      portals: p.to ? [{ p: [0, 0, 0], r: Math.max(0.9, h * 3), to: p.to, label: p.label, kind: 'road', arrive: { p: [p.arriveX, 0, p.arriveZ], yaw: (p.arriveYaw * Math.PI) / 180 } }] : [],
    };
  },
};

/**
 * A wooden landing stage running out from the shore along +z, a rowing boat moored at its end
 * (vehicles/boat/rowBoat.js; E: it takes you to `boatTo`), and where you come ashore: on it, at its
 * landward end (the place's walk-in start). sea: the sea's level in its frame.
 */
export const landingStage = {
  label: 'Landing stage with a boat',
  params: {
    length: { value: 8, min: 3, max: 20, step: 0.5, label: 'Length (m)' },
    sea: { value: 2.4, min: -5, max: 10, step: 0.05, label: "The sea's level (its frame, m)" },
    boatTo: { value: '', label: 'Place the boat takes you to' },
    boatLabel: { value: 'Boat', label: 'What the boat is (its hint)' },
    seed: { value: 3, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p, { h }) {
    const ph = p.sea + 0.6;
    const L = p.length;
    const prims = [
      { shape: 'box', min: [-0.8, ph - 0.12, 0], max: [0.8, ph, L], material: 'wood', density: 0.3, color: [0.5, 0.38, 0.24], anchored: true, hidden: true },
      ...Array.from({ length: Math.floor(L / 2) + 1 }, (_, k) => Math.min(L - 0.2, k * 2 + 0.3)).flatMap((z) => [
        { shape: 'cylinder', a: [-0.7, -1.5, z], b: [-0.7, ph, z], r: 0.1, material: 'wood', anchored: true, hidden: true },
        { shape: 'cylinder', a: [0.7, -1.5, z], b: [0.7, ph, z], r: 0.1, material: 'wood', anchored: true, hidden: true },
      ]),
    ];
    const portals = [];
    let floats = [];
    if (p.boatTo) {
      // (moored across the stage's end, its bow to +x: you step in from the end of the stage)
      const b = placeRowBoat({ goesTo: p.boatTo, label: p.boatLabel, hullColor: '#2f6b4f', stripeColor: '#e8d8a0', seed: p.seed, arriveX: 0, arriveY: ph - p.sea, arriveZ: -1.9, mooredAft: true }, [0, p.sea, L + 1.6], h, 0); // (at the stage's end, fore and aft: FEAT-277)
      prims.push(...b.prims);
      floats = b.floats;
      portals.push(...b.portals);
    }
    // (drawn as a modelled stage over its voxels: planks, piles with weed and barnacles, mooring
    // posts, rope, a net: render/villageProps.js)
    const props = [{ type: 'village', kind: 'landing', params: { length: L, ph, sea: p.sea, seed: p.seed }, p: [0, 0, 0] }];
    return { prims, portals, floats, props, spawn: { p: [0, ph, 1.2], yaw: -Math.PI / 2 } };
  },
};
