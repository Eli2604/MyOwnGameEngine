import { NATION_IDS } from '../ai/nations.js';

/**
 * The submarine (src/vehicles/water/subSim.js: a WW2-style ocean-going diesel-electric boat, 68 m; her shape
 * and decks src/vehicles/water/subLayout.js, drawn by render/submarine.js). No voxels: a 'submarine' prop
 * where she is (her frame's origin on her waterline surfaced: place it at the sea's level), which
 * the simulation makes the boat of (src/vehicles/water/subWorld.js stepSubs). Her decks are a walk body that
 * goes with her; you come aboard from a boat alongside or the quay when she is surfaced.
 */
export default {
  label: 'Submarine (WW2-style diesel-electric, 68 m: dives, torpedoes, decks to walk)',
  params: {
    nation: { value: 'britain', options: NATION_IDS, label: 'Her flag (she attacks ships and boats of another: src/ai/commanders/subCaptain.js)' },
    name: { value: 'submarine', label: 'Her name' },
    depth: { value: 0, min: 0, max: 250, step: 1, label: 'At the start: her keel’s depth (0: surfaced; 14: periscope depth)' },
    ai: { value: 'hunt', options: ['hunt', 'patrol', 'hold', 'none'], label: 'Her captain: hunt (patrol and attack), patrol, hold (stopped where she is, attacking only what comes near), none' },
    course: { value: -1, min: -1, max: 359, step: 1, label: 'Her course (degrees, as the frigate’s cruise; −1 none)' },
    speed: { value: 0, min: 0, max: 9, step: 0.5, label: 'Her speed (m/s)' },
    crew: { value: 40, min: 0, max: 60, step: 1, label: 'Her crew' },
    current: { value: 0, min: 0, max: 2, step: 0.1, label: 'A current (m/s)' },
    currentDir: { value: 0, min: 0, max: 359, step: 1, label: 'The way it sets (degrees)' },
    seaDepth: { value: 400, min: 30, max: 2000, step: 10, label: 'The sea’s depth off the place (m)' },
  },
  build(p) {
    return { prims: [], props: [{ type: 'submarine', params: { ...p }, p: [0, 0, 0] }] };
  },
};
