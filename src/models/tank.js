import { fileModel } from './fileModel.js';
// (the car: its model file, public/library/models/car.json, WP-MODELFILES6A)
const car = fileModel('car');

/**
 * A main battle tank (PLAN2 I: after the Leopard 2's class and proportions, no markings): its hull
 * (a car's body for its fuel and engine, armoured), the turret on its ring, the gun. Drawn by its
 * own mesh (rig/tankMesh.js); driven by its tracks (sim/tankDynamics.js): E at it, W/S, A/D; the
 * turret J/L, the gun I/K, Space fires. fireAt (x, z m ahead: its frame) and fireEvery: it fires
 * by itself at that point when no one is in it (its rounds: ammo, in turn; sim/tankGun.js), its
 * gunner watching his sector between shots (sim/launchers.js tankFireControl). crewMen with a side:
 * its crew in it (ai/battle.js), the driver on its route (lap), the gunner watching his sector.
 */
export default {
  label: 'Tank (main battle tank)',
  params: {
    crewBoard: { value: 'seated', options: ['seated', 'walk in'], label: 'Its crew at the start: in their seats, or walking up and getting in (door open, in, door shut)' },
    belts: { value: 'on', options: ['on', 'off'], label: 'Seat belts (off: in a hard crash they go through the windscreen)' },
    side: { value: 'auto', options: ['auto', 'blue', 'red', 'green', 'neutral'], label: 'Side (its crew: crewMen soldiers of this side)' },
    crewMen: { value: 0, min: 0, max: 4, step: 1, label: "Soldiers of its side in it (the first drives: round its drawn route, Route below)" },
    bodyColor: { value: '#5b6142', color: true, label: 'Paint' },
    fireEvery: { value: 0, min: 0, max: 120, step: 1, label: 'Fires by itself every (s; 0: never)' },
    fireAtX: { value: 0, min: -500, max: 500, step: 1, label: 'Its target: across (m)' },
    fireAtZ: { value: 60, min: 0, max: 2000, step: 1, label: 'Its target: ahead (m)' },
    ammo: { value: 'HE', options: ['HE', 'APFSDS', 'HE HE APFSDS'], label: 'Its rounds, in turn (HE bursts; APFSDS, a long rod, punches through)' },
  },
  build(p, ctx) {
    const built = car.build({ ...Object.fromEntries(Object.entries(car.params).map(([k, v]) => [k, v.value])), length: 7.7, width: 3.7, height: 1.75, bodyColor: p.bodyColor, fuelLiters: 1160, heavy: true }, ctx);
    const steel = { material: 'steel', color: [0.36, 0.38, 0.27], anchored: false };
    const prims = [
      ...built.prims,
      // the turret on its ring, behind the middle; the gun out over the front
      { shape: 'box', min: [-2.0, 1.75, -1.6], max: [1.3, 2.55, 1.6], ...steel },
      { shape: 'capsule', a: [1.3, 2.15, 0], b: [6.4, 2.15, 0], r: 0.11, ...steel },
    ];
    return { ...built, prims: prims.map((q) => ({ ...q, anchored: true })), tank: { ...p } };
  },
};
