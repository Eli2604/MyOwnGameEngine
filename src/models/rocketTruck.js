import { fileModel } from './fileModel.js';
// (the car: its model file, public/library/models/car.json, WP-MODELFILES6A)
const car = fileModel('car');

/**
 * A rocket launcher truck (PLAN2 I: after the HIMARS class, a 6×6 truck carrying one launcher pod
 * of six rockets; no markings): the pod turns and elevates, and fires its rockets one after another
 * (ripple fire, sim/launchers.js). Drawn by its own mesh (rig/rocketTruckMesh.js). E at it to drive;
 * Space: the pod up and a ripple at its aim. fireEvery: it fires by itself at (fireAtX, fireAtZ).
 */
export default {
  label: 'Rocket launcher truck (6×6)',
  params: {
    crewMen: { value: 0, min: 0, max: 4, step: 1, label: "Soldiers of its side in it (the first drives: round its drawn route, Route below)" },
    bodyColor: { value: '#5e6448', color: true, label: 'Paint' },
    fireEvery: { value: 0, min: 0, max: 300, step: 1, label: 'Fires a ripple by itself every (s; 0: never)' },
    fireAtX: { value: 0, min: -2000, max: 2000, step: 1, label: 'Its target: across (m)' },
    fireAtZ: { value: 150, min: 20, max: 5000, step: 1, label: 'Its target: ahead (m)' },
  },
  build(p, ctx) {
    const built = car.build({ ...Object.fromEntries(Object.entries(car.params).map(([k, v]) => [k, v.value])), length: 7.0, width: 2.4, height: 2.6, bodyColor: p.bodyColor, fuelLiters: 300, heavy: true, tankMaterial: 'steel' }, ctx);
    // the launcher pod on its turntable over the rear axles
    const prims = [...built.prims, { shape: 'box', min: [-3.3, 2.0, -1.1], max: [-0.6, 2.9, 1.1], material: 'steel', color: [0.4, 0.42, 0.33] }];
    return { ...built, prims: prims.map((q) => ({ ...q, anchored: true })), rocketTruck: { ...p } };
  },
};
