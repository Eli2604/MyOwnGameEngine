import { defaultWeather } from './sim/weather.js';

/**
 * The guarded office at night (scenarios.js `surveilPost`): everything the surveillance does in one
 * small place (models/surveillance.js, sim/surveil.js, ai/reflect.js, ai/glass.js, ai/darken.js).
 *
 * The office (models/surveillance.js guardedOffice) stands in the middle of a yard, its front to the
 * south (+z): glazed front doors into a lit lobby, a guard room behind a glass partition with the
 * monitor wall, a server room with the recorder, an L-shaped corridor with a convex mirror at its
 * corner and a polished steel panel at its end, a glazed back door. Five cameras: a vandal-proof
 * one over the front doors, a pan camera on a pole sweeping the yard, a dome in the lobby, a
 * vandal-proof dome in the corridor, an armoured one by the back door; all on one power cabinet on
 * the east wall (it feeds the office's lights too) and the recorder. A guard at the monitors, two
 * outside. A car parked in the yard (its wing mirrors). A blue fire team comes from the south for
 * the office: the cameras see the way in, so its men cut the power first (or shoot the cameras
 * from out of their view) before they go in; the guard at the monitors sees the feeds die and the
 * lights go out, and sends someone to the cabinet.
 */
export const SURVEIL_OFFICE = [22, 17];

export function surveilScene() {
  const [X, Z] = SURVEIL_OFFICE;
  const lamp = (x, z, rotation, p = {}) => ({ type: 'floodLight', params: { mount: 'wall', height: 2.6, pan: 0, tilt: 75, cone: 80, range: 3.6, when: 'always', group: 'office', intensity: 0.6, colour: '#fff4e0', ...p }, x, z, y: 0.25, rotation });
  const cam = (name, x, z, p, rotation = 0, y = 0) => ({ type: 'cctv', params: { name, side: 'red', cabinet: 'Cabinet A', server: 'Recorder', ...p }, x, z, y, rotation });
  return {
    name: 'Guarded office at night: cameras, their power, mirrors and glass',
    description:
      'A small guarded office at night. Five security cameras watch it (a vandal-proof one over the glazed front doors, a pan camera sweeping the yard from a pole, a dome in the lobby, a vandal-proof dome in the corridor, an armoured one by the back door), all cabled to the power cabinet on the east wall (which also feeds the office lights) and to the recorder in the server room. A guard sits at the monitor wall in the guard room behind a glass partition; what the cameras show him he radios, and two guards outside are sent to look. A convex mirror at the corridor corner and a polished steel panel at its end let the guards see round the corners, and you or anyone they see in a mirror can see them in it. A blue fire team comes from the south: the cameras cover the way in, so they first cut the power at the cabinet (or shoot the cameras from where the cameras cannot see them); the lights go out, the guard at the monitors sees the feeds die and sends a man to the cabinet. Kill a camera yourself: shoot it (one round for a plain one, more for a vandal-proof dome, the armoured one shrugs off rifle rounds), cut its cable, switch the cabinet off, cut its main cable, put a charge in it, or wreck the servers.',
    world: { size: [44, 6, 60], h: 0.25, ground: 'concrete' },
    weather: { ...defaultWeather(), ambient: 12, humidity: 0.6, windSpeed: 1, time: 22.5, day: 280, sky: true },
    timeScale: 1,
    view: { camera: [36, 11, 36], target: [X, 1.5, Z + 2] },
    objects: [
      { type: 'guardedOffice', params: {}, x: X, z: Z },
      // the cabinet on the east wall, its front out; the recorder in the server room; the monitor wall in the guard room
      { type: 'powerCabinet', params: { name: 'Cabinet A', feeds: 'office', side: 'red' }, x: X + 7.15, z: Z + 2, rotation: 90 },
      { type: 'serverRack', params: { name: 'Recorder', side: 'red', analytics: false, response: 'careful' }, x: X + 5, z: Z - 1.5, y: 0.25, rotation: -90 },
      { type: 'serverRack', params: { name: 'Recorder B', side: 'red' }, x: X + 5, z: Z + 0.2, y: 0.25, rotation: -90 },
      { type: 'monitorWall', params: { server: 'Recorder', side: 'red', cols: 3, rows: 2 }, x: X - 6.7, z: Z + 0.5, y: 0.25, rotation: 90 },
      // the cameras
      cam('Front doors', X + 1.6, Z + 4.65, { kind: 'fixed', mount: 'wall', height: 2.7, pan: -20, tilt: 22, fov: 75, range: 26, hardening: 'vandal' }, 0, 0.25),
      cam('Yard', X - 14, Z + 13, { kind: 'pan', mount: 'pole', height: 4.2, pan: 120, tilt: 18, fov: 55, range: 30, sweep: 120, sweepSpeed: 10 }),
      cam('Lobby', X, Z + 2.5, { kind: 'dome', mount: 'ceiling', height: 2.95, fov: 360, range: 12 }, 0, 0.25),
      cam('Corridor', X + 3, Z - 3.5, { kind: 'dome', mount: 'ceiling', height: 2.95, fov: 360, range: 12, hardening: 'vandal' }, 0, 0.25),
      cam('Back door', X + 7.15, Z - 1.5, { kind: 'fixed', mount: 'wall', height: 2.7, pan: 40, tilt: 20, fov: 65, range: 24, hardening: 'armoured' }, 90, 0),
      // mirrors: convex at the corridor's corner, a wall mirror in the lobby, a polished panel at the corridor's end
      { type: 'mirror', params: { kind: 'convex', width: 0.6, elevation: 2.3, pan: 45, tilt: 15 }, x: X - 0.5, z: Z - 4.2, y: 0.25 },
      { type: 'mirror', params: { kind: 'mirror', width: 0.8, height: 1.2, elevation: 1.5 }, x: X + 1.82, z: Z + 1.3, y: 0.25, rotation: -90 },
      { type: 'mirror', params: { kind: 'metal', width: 1, height: 1.4, elevation: 1.4 }, x: X + 5.5, z: Z - 2.65, y: 0.25, rotation: 180 },
      // the office's lights (the cabinet feeds them) and the lamp over the doors
      lamp(X, Z + 0.75, 0),
      lamp(X - 6.8, Z - 2, 90),
      lamp(X + 4, Z - 4.25, 0),
      lamp(X + 4.5, Z + 1.3, 180),
      lamp(X + 4.5, Z + 4.25, 180),
      lamp(X - 1.5, Z + 4.7, 0, { height: 2.8, tilt: 45, cone: 80, range: 14, when: 'night', intensity: 1 }),
      // the guards: one at the monitors, two outside (round the back, out of the team's sight as it comes)
      // (spread 0.5: the default 4 m put him outside the west wall, walking its length with his torch on,
      // and he had the team in his light at 36 m in the 4th second: PLAN3 DI)
      { type: 'enemy', params: { count: 1, patrol: 'area', patrolWidth: 1.5, patrolDepth: 1.5, spread: 0.5, level: 0.25, seed: 3 }, x: X - 5.2, z: Z + 0.5, y: 0.25 },
      { type: 'enemy', params: { count: 2, patrol: 'area', patrolWidth: 24, patrolDepth: 5, seed: 7 }, x: X, z: Z - 9 },
      // a car in the yard (its wing mirrors, its dark paint)
      { type: 'car', params: {}, x: X - 8, z: Z + 9, rotation: 90 },
      // the blue team, from the south, for the office
      // (from the south-east: out of the sight of the guard room's front window; from the south, straight
      // in front of it, they saw him at the monitors in the first second and the drill was off: PLAN3 DI)
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', threatX: -16, threatZ: -28 }, x: X + 18, z: Z + 33 },
    ],
  };
}
