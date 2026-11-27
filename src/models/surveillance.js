/**
 * Surveillance objects (sim/surveil.js, ai/reflect.js; drawn by render/surveil.js):
 *
 *  - cctv: a security camera on a wall bracket, a pole or a ceiling, aimed (pan, tilt down): a fixed
 *    one (a view cone), a pan camera sweeping its arc, or a dome seeing all round under it. Its
 *    housing's hardening: plain (one round breaks it), vandal-proof dome (blows and a pistol shrug
 *    off, rifle rounds break it), armoured (only heavy rounds or a charge). Cabled to its power
 *    cabinet and its server by their names (else the nearest of its side).
 *  - powerCabinet: the electrical cabinet: its switch, its main cable coming out of the ground at
 *    its foot, the group of lamps it feeds (the building's lights: models/floodLight.js group).
 *  - serverRack: the recorder in the server room the cameras' feeds go to; with analytics it raises
 *    the guards on movement by itself, else only a guard at the monitors does.
 *  - monitorWall: the guard room's desk and screens (cols × rows feeds of its server's cameras).
 *  - mirror: a wall mirror, a convex corner mirror (a corridor, a car park), a polished metal panel,
 *    still water: a surface the agents see round corners in (ai/reflect.js).
 *  - guardedOffice: a small single-storey office to guard: a lobby behind glazed doors, a guard
 *    room with a glass partition onto it, a server room, an office with windows, an L-shaped
 *    corridor to a glazed back door.
 */
import { lampDir } from './floodLight.js';

export const CAMERA_KINDS = { fixed: 'Fixed (a view cone)', pan: 'Pan (sweeps its arc)', dome: 'Dome (all round under it)' };
export const HARDENING_NAMES = { plain: 'Plain housing', vandal: 'Vandal-proof dome', armoured: 'Armoured housing' };
export const MIRROR_KINDS = { mirror: 'Wall mirror', convex: 'Convex corner mirror', metal: 'Polished metal panel', water: 'Still water (a pool)' };

const steel = (c = [0.3, 0.31, 0.33]) => ({ material: 'steel', color: c, anchored: true });

const cctv = {
  label: 'Security camera (CCTV)',
  params: {
    name: { value: 'Cam 1', label: 'Name (on the monitors)' },
    kind: { value: 'fixed', options: Object.keys(CAMERA_KINDS), label: 'Kind' },
    mount: { value: 'wall', options: ['wall', 'pole', 'ceiling'], label: 'Mount' },
    height: { value: 2.8, min: 0.5, max: 12, step: 0.1, label: 'Height (m)' },
    pan: { value: 0, min: -180, max: 180, step: 1, label: 'Aim: round (°, 0: out of its wall)' },
    tilt: { value: 25, min: 0, max: 90, step: 1, label: 'Aim: down (°)' },
    fov: { value: 70, min: 10, max: 360, step: 5, label: 'Field of view (°; a dome 360)' },
    range: { value: 28, min: 3, max: 120, step: 1, label: 'Reach (m: makes out a man)' },
    sweep: { value: 100, min: 0, max: 340, step: 5, label: 'Pan: its arc (°)' },
    sweepSpeed: { value: 12, min: 1, max: 90, step: 1, label: 'Pan: speed (°/s)' },
    hardening: { value: 'plain', options: Object.keys(HARDENING_NAMES), label: 'Housing' },
    ir: { value: true, label: 'Infrared (sees in the dark while it has power)' },
    side: { value: 'red', options: ['red', 'blue', 'green', 'none'], label: 'Whose' },
    cabinet: { value: '', label: 'Power cabinet (its name; empty: the nearest)' },
    server: { value: '', label: 'Server (its name; empty: the nearest)' },
  },
  build(p) {
    const H = p.height;
    const prims = [];
    if (p.mount === 'pole') {
      prims.push({ shape: 'box', min: [-0.06, 0, -0.06], max: [0.06, H, 0.06], ...steel() });
      prims.push({ shape: 'box', min: [-0.2, 0, -0.2], max: [0.2, 0.12, 0.2], material: 'concrete', color: [0.6, 0.6, 0.58], anchored: true });
    }
    // the housing (drawn by its own mesh: render/surveil.js)
    const hard = p.hardening === 'armoured' ? steel([0.25, 0.26, 0.27]) : { material: p.kind === 'dome' ? 'plastic' : 'steel', color: [0.85, 0.85, 0.83], anchored: true };
    const y0 = p.mount === 'ceiling' ? H - 0.2 : H - 0.1;
    prims.push({ shape: 'box', min: [-0.1, y0, 0.05], max: [0.1, y0 + 0.2, 0.35], ...hard, hidden: true });
    // (its lens: just out of the housing, so its own voxel does not blind it)
    const at = p.mount === 'ceiling' ? [0, H - 0.32, 0.2] : [0, H, 0.45];
    return { prims, cctv: { ...p, p: at, face: lampDir(p.pan, p.kind === 'dome' ? 90 : p.tilt) } };
  },
};

const powerCabinet = {
  label: 'Power cabinet (feeds cameras and lights)',
  params: {
    name: { value: 'Cabinet A', label: 'Name' },
    feeds: { value: 'building', label: 'Lights it feeds (their group)' },
    side: { value: 'red', options: ['red', 'blue', 'green', 'none'], label: 'Whose' },
    on: { value: true, label: 'On' },
    width: { value: 0.8, min: 0.4, max: 2, step: 0.05, label: 'Width (m)' },
  },
  build(p) {
    const W = p.width / 2;
    const prims = [{ shape: 'box', min: [-W, 0, 0], max: [W, 1.5, 0.4], material: 'steel', color: [0.55, 0.58, 0.52], anchored: true }];
    // (the main cable out of the ground at its foot, in front of it: cut there)
    return { prims, cabinet: { ...p, p: [0, 0.9, 0.42], front: [0, 0, 1], mainA: [0, 0.05, 0.45], mainB: [0, 0.05, 1.4], half: [W, 0.75, 0.2] } };
  },
};

const serverRack = {
  label: 'Server rack (the cameras’ recorder)',
  params: {
    name: { value: 'Server 1', label: 'Name' },
    side: { value: 'red', options: ['red', 'blue', 'green', 'none'], label: 'Whose' },
    analytics: { value: false, label: 'Motion analytics (raises the guards by itself)' },
    response: { value: 'careful', options: ['careful', 'rush'], label: 'Guards sent: carefully (two) or all running' },
  },
  build(p) {
    const prims = [{ shape: 'box', min: [-0.3, 0, -0.5], max: [0.3, 2, 0.5], material: 'steel', color: [0.12, 0.12, 0.14], anchored: true }];
    return { prims, server: { ...p, p: [0, 1, 0], half: [0.3, 1, 0.5] } };
  },
};

const monitorWall = {
  label: 'Monitor wall (the guard room’s screens)',
  params: {
    server: { value: '', label: 'Server (its name; empty: the nearest)' },
    cabinet: { value: '', label: 'Power cabinet (its name; empty: the nearest of its side)' },
    side: { value: 'red', options: ['red', 'blue', 'green', 'none'], label: 'Whose' },
    cols: { value: 3, min: 1, max: 6, step: 1, label: 'Screens across' },
    rows: { value: 2, min: 1, max: 4, step: 1, label: 'Screens up' },
  },
  build(p) {
    const W = p.cols * 0.56, H = p.rows * 0.34;
    const prims = [
      // the desk, the screens' backing (the screens: render/surveil.js)
      { shape: 'box', min: [-W / 2 - 0.2, 0, 0.1], max: [W / 2 + 0.2, 0.75, 0.8], material: 'wood', color: [0.35, 0.3, 0.26], anchored: true },
      { shape: 'box', min: [-W / 2, 0.95, -0.05], max: [W / 2, 0.95 + H, 0.08], material: 'plastic', color: [0.08, 0.08, 0.09], anchored: true, hidden: true },
    ];
    return { prims, monitor: { ...p, p: [0, 0.95 + H / 2, 0.1], face: [0, 0, 1], w: W, h: H, seat: [0, 0, 1.4] } };
  },
};

const mirror = {
  label: 'Mirror (wall, convex corner, polished panel, still water)',
  params: {
    kind: { value: 'mirror', options: Object.keys(MIRROR_KINDS), label: 'Kind' },
    width: { value: 0.8, min: 0.1, max: 6, step: 0.05, label: 'Width (m; convex: its diameter)' },
    height: { value: 1.2, min: 0.1, max: 4, step: 0.05, label: 'Height (m)' },
    elevation: { value: 1.5, min: 0, max: 6, step: 0.05, label: 'Its middle above the floor (m)' },
    pan: { value: 0, min: -180, max: 180, step: 1, label: 'Faces: round (°, 0: out of its wall)' },
    tilt: { value: 0, min: -60, max: 60, step: 1, label: 'Faces: down (°)' },
    pole: { value: false, label: 'On a pole' },
  },
  build(p) {
    const prims = [];
    if (p.kind === 'water') {
      const W = p.width / 2, D = p.height / 2;
      prims.push({ shape: 'box', min: [-W, 0, -D], max: [W, 0.05, D], material: 'water' });
      return { prims, mirror: { kind: 'water', c: [0, 0.06, 0], n: [0, 1, 0], width: p.width, height: p.height } };
    }
    const y = p.elevation;
    if (p.pole) prims.push({ shape: 'box', min: [-0.04, 0, -0.04], max: [0.04, y, 0.04], ...steel() });
    const W = p.width / 2, H = (p.kind === 'convex' ? p.width : p.height) / 2;
    prims.push({ shape: 'box', min: [-W, y - H, 0], max: [W, y + H, 0.06], material: p.kind === 'metal' ? 'steel' : 'glass', color: [0.8, 0.82, 0.84], anchored: true, hidden: true });
    return { prims, mirror: { kind: p.kind, c: [0, y, 0.08], n: lampDir(p.pan, p.tilt), width: p.width, height: p.kind === 'convex' ? p.width : p.height } };
  },
};

/**
 * The guarded office's plan (local m, its middle at the origin, the front +z): the rooms and where
 * its fittings go (the scenario places the cameras, cabinet, servers, mirrors by these).
 */
export const OFFICE = {
  L: 7, D: 4.5, H: 3,
  lobby: [-2, 0.5, 2, 4.5],
  guard: [-7, -4.5, -2, 4.5],
  server: [2, -2.5, 7, 1.5],
  office: [2, 1.5, 7, 4.5],
};

const guardedOffice = {
  label: 'Guarded office (lobby, guard room, server room, corridor)',
  params: {
    wallMaterial: { value: 'concrete', options: ['concrete', 'brick'], label: 'Walls' },
    color: { value: '#c9c4b6', color: true, label: 'Wall colour' },
  },
  build(p, { h }) {
    const { L, D, H } = OFFICE;
    const t = Math.max(h, 0.25);
    const hex = p.color.replace('#', '');
    const col = [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
    // (concrete block rendered and painted, in and out: drawn as plaster, sim/world.js setFinish; bare,
    // the library's concrete read as rock by night)
    const wall = { material: p.wallMaterial, color: col, variation: 0.02, anchored: true, ...(p.wallMaterial === 'concrete' ? { finish: 'plaster' } : {}) };
    const thin = (m) => Math.min(1, Math.max(0.004, m / h));
    const glass = (min, max, extra = {}) => ({ shape: 'box', min, max, material: 'glass', color: [0.8, 0.88, 0.9], density: thin(0.008), anchored: true, ...extra });
    const carve = (min, max) => ({ shape: 'box', min, max, mode: 'carve' });
    const y0 = Math.max(h, 0.2);
    const prims = [
      { shape: 'box', min: [-L, 0, -D], max: [L, y0, D], material: 'concrete', color: [0.5, 0.5, 0.48], anchored: true },
      { shape: 'box', min: [-L, 0, -D], max: [L, H, D], ...wall },
      carve([-L + t, y0, -D + t], [L - t, H, D - t]),
      // the roof slab
      { shape: 'box', min: [-L - 0.2, H, -D - 0.2], max: [L + 0.2, H + 0.25, D + 0.2], material: 'concrete', color: [0.45, 0.45, 0.44], anchored: true },
    ];
    const wallX = (x, z0, z1) => prims.push({ shape: 'box', min: [x - t / 2, y0, z0], max: [x + t / 2, H, z1], ...wall });
    const wallZ = (z, x0, x1) => prims.push({ shape: 'box', min: [x0, y0, z - t / 2], max: [x1, H, z + t / 2], ...wall });
    // the guard room's wall onto the lobby and the corridor (x = -2); the lobby's back (z = 0.5) beside the corridor
    wallX(-2, -D, D);
    wallZ(0.5, 1, 2);
    // the corridor's N-S leg (x -2..0.8... its east side x = 1, from z 0.5 back to -2.5)
    wallX(1, -2.5, 0.5);
    // the server room (x 2..7, z -2.5..1.5) and the office (z 1.5..4.5): their walls
    wallZ(-2.5, 1, L);
    wallX(2, -2.5, D);
    wallZ(1.5, 2, L);
    // openings: the front doors (x -0.8..0.8), the guard room's door and glass partition, the
    // corridor's way into the lobby, the server room's door, the office's door, the back door (east end)
    const dh = 2.1;
    prims.push(carve([-0.8, y0, D - t - 0.01], [0.8, y0 + dh, D + 0.01]));
    prims.push(carve([-2 - t, y0, 1.6], [-2 + t, y0 + dh, 2.5]));
    prims.push(carve([-2 - t, y0 + 0.9, 3], [-2 + t, y0 + 2.1, 4.1]));
    prims.push(carve([-1.9, y0, 0.5 - t], [0.9, y0 + dh + 0.3, 0.5 + t]));
    prims.push(carve([3.6, y0, -2.5 - t], [4.5, y0 + dh, -2.5 + t]));
    prims.push(carve([2 - t, y0, 2.5], [2 + t, y0 + dh, 3.4]));
    prims.push(carve([L - t - 0.01, y0, -4], [L + 0.01, y0 + dh, -3.1]));
    // windows: the office's front, the guard room's front and side, the server room has none
    for (const x of [3.2, 5.4]) prims.push(carve([x, y0 + 0.9, D - t - 0.01], [x + 1.2, y0 + 2.1, D + 0.01]), glass([x, y0 + 0.9, D - 0.01], [x + 1.2, y0 + 2.1, D + 0.01]));
    prims.push(carve([-5.6, y0 + 0.9, D - t - 0.01], [-3.6, y0 + 2.1, D + 0.01]), glass([-5.6, y0 + 0.9, D - 0.01], [-3.6, y0 + 2.1, D + 0.01]));
    prims.push(carve([-L - 0.01, y0 + 0.9, -1], [-L + t + 0.01, y0 + 2.1, 1]), glass([-L - 0.01, y0 + 0.9, -1], [-L + 0.01, y0 + 2.1, 1]));
    // the glass partition between the guard room and the lobby
    prims.push(glass([-2 - 0.01, y0 + 0.9, 3], [-2 + 0.01, y0 + 2.1, 4.1]));
    // glazed doors (they open: E): the front pair, the guard room's, the back door
    const door = (min, max, name) => {
      prims.push({ shape: 'box', min, max, material: 'aluminium', color: [0.6, 0.62, 0.64], density: thin(0.05), door: name, anchored: true });
      const inset = [min.map((v, k) => (max[k] - min[k] > 0.3 ? v + 0.12 : v)), max.map((v, k) => (max[k] - min[k] > 0.3 ? v - 0.12 : v))];
      prims.push(glass(inset[0], inset[1], { door: name }));
    };
    door([-0.8, y0, D - 0.02], [0, y0 + dh, D + 0.02], 'front door (left)');
    door([0, y0, D - 0.02], [0.8, y0 + dh, D + 0.02], 'front door (right)');
    door([-2 - 0.02, y0, 1.6], [-2 + 0.02, y0 + dh, 2.5], 'guard room door');
    door([L - 0.02, y0, -4], [L + 0.02, y0 + dh, -3.1], 'back door');
    // the server room's and the office's doors (wood)
    prims.push({ shape: 'box', min: [3.6, y0, -2.52], max: [4.5, y0 + dh, -2.48], material: 'wood', color: [0.45, 0.36, 0.25], density: thin(0.04), door: 'server room door', anchored: true });
    prims.push({ shape: 'box', min: [1.98, y0, 2.5], max: [2.02, y0 + dh, 3.4], material: 'wood', color: [0.45, 0.36, 0.25], density: thin(0.04), door: 'office door', anchored: true });
    return { prims };
  },
};

export const SURVEIL_MODELS = { cctv, powerCabinet, serverRack, monitorWall, mirror, guardedOffice };
