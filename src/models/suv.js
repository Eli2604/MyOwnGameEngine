import car from './car.js';

/**
 * A large luxury SUV (PLAN.md 11): the class of a ~4.93 m, 2.1 t all-wheel-drive SUV with a turbo
 * V6, an 8-speed automatic and air suspension; an original vehicle ("Luxury SUV"), no brand's.
 *
 * Its body is the car model's (models/car.js) at its size; it drives on its own dynamics, per
 * wheel (sim/suvDynamics.js: its corners, tyres, converter, gearbox, coupling, ABS, ESP). Its
 * parts (`SUV_PARTS`: what it is made of, each with its mass and where it is) are the list its
 * hits, dents and detachment will go by.
 */
export const SUV_PARTS = [
  { id: 'body', kind: 'shell', mass: 420, box: [[-2.47, 0.3, -0.99], [2.47, 1.0, 0.99]] },
  { id: 'cabin', kind: 'glasshouse', mass: 60, box: [[-1.6, 1.0, -0.9], [1.0, 1.7, 0.9]] },
  { id: 'doorFL', kind: 'door', mass: 32, box: [[0.05, 0.35, -0.99], [1.05, 1.15, -0.85]], hinge: 'front' },
  { id: 'doorFR', kind: 'door', mass: 32, box: [[0.05, 0.35, 0.85], [1.05, 1.15, 0.99]], hinge: 'front' },
  { id: 'doorRL', kind: 'door', mass: 28, box: [[-1.0, 0.35, -0.99], [0.05, 1.15, -0.85]], hinge: 'front' },
  { id: 'doorRR', kind: 'door', mass: 28, box: [[-1.0, 0.35, 0.85], [0.05, 1.15, 0.99]], hinge: 'front' },
  { id: 'bonnet', kind: 'bonnet', mass: 18, box: [[1.0, 0.95, -0.9], [2.4, 1.05, 0.9]], hinge: 'rear' },
  { id: 'tailgate', kind: 'tailgate', mass: 30, box: [[-2.47, 0.6, -0.85], [-2.3, 1.65, 0.85]], hinge: 'top' },
  { id: 'bumperF', kind: 'bumper', mass: 9, box: [[2.35, 0.25, -0.99], [2.47, 0.6, 0.99]] },
  { id: 'bumperR', kind: 'bumper', mass: 9, box: [[-2.47, 0.25, -0.99], [-2.35, 0.6, 0.99]] },
  { id: 'engine', kind: 'engine', mass: 190, box: [[1.2, 0.4, -0.5], [2.2, 0.95, 0.5]] },
  { id: 'gearbox', kind: 'gearbox', mass: 85, box: [[0.6, 0.3, -0.25], [1.2, 0.7, 0.25]] },
  { id: 'radiator', kind: 'radiator', mass: 8, box: [[2.2, 0.4, -0.6], [2.32, 0.85, 0.6]] },
  { id: 'tank', kind: 'tank', mass: 15, box: [[-1.4, 0.3, -0.6], [-0.6, 0.55, 0.6]] },
  ...['FL', 'FR', 'RL', 'RR'].map((c, i) => ({ id: 'corner' + c, kind: 'corner', mass: 45, corner: i, box: [[(i < 2 ? 1 : -1) * 1.45 - 0.37, 0, (i % 2 ? 1 : -1) * 0.835 - 0.15], [(i < 2 ? 1 : -1) * 1.45 + 0.37, 0.74, (i % 2 ? 1 : -1) * 0.835 + 0.15]] })),
];

export default {
  label: 'Luxury SUV (per-wheel dynamics)',
  params: {
    ...car.params,
    length: { ...car.params.length, value: 4.93 },
    width: { ...car.params.width, value: 1.98 },
    height: { ...car.params.height, value: 1.7 },
    bodyColor: { ...car.params.bodyColor, value: '#3a3f45' },
    fuelLiters: { ...car.params.fuelLiters, value: 75 },
    powertrain: { ...car.params.powertrain, value: 'petrol', options: ['petrol'] },
    drivetrain: { ...car.params.drivetrain, value: 'awd', options: ['awd'] },
    esp: { value: true, label: 'Stability and traction control (ESP, TC)' },
    abs: { value: true, label: 'ABS' },
  },
  build(p, ctx) {
    const built = car.build(p, ctx);
    return { ...built, suvParts: SUV_PARTS };
  },
};
