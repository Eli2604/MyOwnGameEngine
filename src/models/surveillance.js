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
import { primModel } from './primFile.js';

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

// (its shape is a file now: FEAT-200, WP-E; what its builder laid at 7ee04adf for the scene's colour and its defaults,
// generated/guardedOffice/<hash>-h<cm>: scripts/makeGuardedOfficeFiles.mjs, scripts/primFiles.mjs; read by models/primFile.js)
const guardedOffice = primModel('guardedOffice', {
  label: 'Guarded office (lobby, guard room, server room, corridor)',
  params: {
    wallMaterial: { value: 'concrete', options: ['concrete', 'brick'], label: 'Walls' },
    color: { value: '#c9c4b6', color: true, label: 'Wall colour' },
  },
});

export const SURVEIL_MODELS = { cctv, powerCabinet, serverRack, monitorWall, mirror, guardedOffice };
