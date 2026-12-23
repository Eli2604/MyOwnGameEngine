import { hexToRgb } from './util.js';
import { BIKES } from '../sim/bikeDynamics.js';

/**
 * A motorcycle (a trail bike: ~165 kg, 48 kW) or a bicycle (PLAN3 AE), `kind`. Its voxels are its
 * main masses (the engine, the tank, the seat, the frame, the wheels; no part thinner than a
 * voxel, so a coarse world has it too); on the move (and parked: it is narrower than its voxels)
 * it is drawn by its mesh (rig/motorcycleMesh.js) and driven by its own dynamics
 * (sim/bikeDynamics.js: the lean, the foot down, wheelies, jumps). E by it to get on (W/S, A/D,
 * Space: player/bikeRide.js). Its rider and pillion (crewMen) are soldiers of its side; the rider
 * rides its route (Route; lap) if he has learnt to (ai/skills.js 'vehicles').
 */
export default {
  label: 'Motorcycle / bicycle',
  params: {
    kind: { value: 'motorcycle', options: ['motorcycle', 'bicycle'], label: 'Kind' },
    bodyColor: { value: '#b0262a', color: true, label: 'Paint (a bicycle: its frame)' },
    side: { value: 'auto', options: ['auto', 'blue', 'red', 'green', 'neutral'], label: 'Side (auto: of the men on it)' },
    crewMen: { value: 0, min: 0, max: 2, step: 1, label: 'Soldiers of its side on it (the first rides: round its drawn route, Route below)' },
    crewStart: { value: 'seated', options: ['seated', 'vault'], label: 'Its rider at the start: on it, or off to its side, running at it and vaulting on (a stunt)' },
  },
  build(p, { h }) {
    const bike = p.kind === 'bicycle' ? 'bicycle' : 'motorcycle';
    const B = BIKES[bike];
    const t = Math.max(h, 0.06); // (nothing thinner than a voxel)
    const half = B.wb / 2, R = B.wheelR;
    const paint = hexToRgb(p.bodyColor ?? B.color);
    const thin = (m) => Math.min(1, Math.max(0.004, m / h));
    const steel = { material: 'steel', color: paint, variation: 0.03, density: thin(0.002) };
    const dark = { material: 'steel', color: [0.12, 0.12, 0.13], variation: 0.02, density: thin(0.004) };
    const rubber = { material: 'rubber', color: [0.07, 0.07, 0.07], variation: 0.02, density: 0.35 };
    // the wheels (a disc as thick as a voxel), the frame between them
    const prims = [
      { shape: 'cylinder', a: [-half, R, -t / 2], b: [-half, R, t / 2], r: R, ...rubber },
      { shape: 'cylinder', a: [half, R, -t / 2], b: [half, R, t / 2], r: R, ...rubber },
    ];
    if (bike === 'motorcycle') {
      prims.push(
        // the engine and its gearbox under the tank, the tank, the seat, the tail
        { shape: 'box', min: [-0.3, 0.25, -0.17], max: [0.22, 0.62, 0.17], material: 'aluminium', color: [0.55, 0.56, 0.58], variation: 0.03, density: 0.35 },
        { shape: 'box', min: [-0.05, 0.75, -0.16], max: [0.42, 1.0, 0.16], ...steel },
        { shape: 'box', min: [-0.62, 0.78, -0.13], max: [-0.02, 0.88, 0.13], material: 'foam', color: [0.1, 0.1, 0.1], variation: 0.04, density: 0.5 },
        { shape: 'box', min: [-0.9, 0.78, -0.09], max: [-0.6, 0.86, 0.09], ...steel },
        // the forks and the bars
        { shape: 'box', min: [0.45, R, -t / 2], max: [0.45 + t, 1.0, t / 2], ...dark },
        { shape: 'box', min: [0.45, 1.0, -0.34], max: [0.45 + t, 1.0 + t, 0.34], ...dark },
      );
    } else {
      // the diamond frame (top tube, down tube, seat tube, the stays), the saddle, the bars
      prims.push(
        { shape: 'box', min: [-0.22, 0.78, -t / 2], max: [0.42, 0.78 + t, t / 2], ...steel },
        { shape: 'capsule', a: [0.4, 0.75, 0], b: [-0.05, 0.3, 0], r: t / 2, ...steel },
        { shape: 'box', min: [-0.22, 0.3, -t / 2], max: [-0.22 + t, 0.85, t / 2], ...steel },
        { shape: 'capsule', a: [-0.05, 0.3, 0], b: [-half, R, 0], r: t / 2, ...steel },
        { shape: 'box', min: [-0.32, 0.9, -0.08], max: [-0.1, 0.9 + t, 0.08], material: 'foam', color: [0.1, 0.1, 0.1], density: 0.5 },
        { shape: 'box', min: [0.42, 0.95, -0.3], max: [0.42 + t, 0.95 + t, 0.3], ...dark },
      );
    }
    // (held together as built: it moves as one, its body: sim/cars.js)
    return { prims: prims.map((q) => ({ ...q, anchored: true })), motorcycle: { kind: bike } };
  },
};
