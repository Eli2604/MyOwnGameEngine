import * as THREE from 'three';
import { Kit, railMat, glowMat, place as at4, textTexture, panel, clockOf } from './railKit.js';
import { buildTrain, trainFiles } from './railTrain.js';
import { RAIL_PLACES, SEA_Y } from '../files/coastFile.js';
import { footbridgeBoxes, stationFurniture, hallX } from '../world/transport/rail/station.js';
import { railLine, STATIONS, TRACK_Z, pointAt, placeTracks } from '../world/transport/rail/line.js';
import { STATION, TRACK, CROSSING, RIVER, RAILWAY_LEN } from '../world/transport/rail/plan.js';
import { landMap } from '../files/landMaps.js';
import { TRAIN } from '../vehicles/train/trainData.js';
import { RigPointLight } from './lightRig.js';
import { whenIsOn } from '../sim/lightWhen.js';
import { worldLampCtx } from '../rig/pieceLightWorld.js';
import { sagAt } from '../sim/lines.js';
import { mat } from './materials.js';
import { fileShape, drawsShapesFrom } from './fileShapes.js';

/**
 * The railway drawn (the props of library/models/rail*.json: type 'rail', by `part`), modelled in the AAA
 * style over what little of it is voxels: render/railKit.js's PBR palette, merged per material,
 * the repeated parts instanced.
 *
 *  - 'line' (a place's tracks): the ballast bed (its shoulders, in the cities its trough), the
 *    sleepers (concrete monoblocks, every 0.6 m) and their clips, the rails (head, web, foot) on
 *    them, the crossovers, the buffer stops; the overhead line: masts between the tracks (H-beams on
 *    their foundations, the cantilevers with their insulators either side, the steady arms), the
 *    messenger wires sagging between them, the droppers, the contact wires zig-zagging; the
 *    signals on the left of their tracks (their aspects: world.rail.aspects[id], else a starter
 *    red, the rest green); the fences along the line (the railway: posts and mesh following the
 *    ground; the cities: palisades round the trough);
 *  - 'station': the platforms (paving, the coping with its yellow line and tactile strip, the
 *    faces down to the trough), the canopies (columns, beams, the roofs with their glazed strip,
 *    the lights under them, the name boards, the platform numbers, the departure screens, a
 *    clock), benches, bins, the building (its glazed fronts with the entrances, brick ends, the
 *    roof's deep overhang, its name in letters; inside the ticket office, the machines, the big
 *    departure board, a clock, benches, a kiosk), the footbridge (its glazed deck, the stairs with
 *    their handrails, the lift towers), the forecourt's sign;
 *  - 'bridge': the truss over the river (Warren trusses, portals, the bracing over the wires);
 *  - 'crossing': the panels between the rails, the half barriers (world.rail.crossings[id].down:
 *    0 up .. 1 down) and their flashing lights, the St Andrew's crosses;
 *  - 'train': a unit at a platform (render/railTrain.js), its doors open on the platform's side.
 *
 * update(dt): the clocks' hands, the departure boards (each minute, and when what they show changes:
 * world.rail.boardsRev), the signals' lamps, the
 * barriers and the crossing's lights.
 */

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/** The drawing of a rail prop (PropsRenderer.build: case 'rail'). */
export function railDrawing(pr, world) {
  const part = pr.part;
  const d = { group: new THREE.Group(), update() {}, world };
  d.group.name = `rail:${part}`;
  try {
    if (part === 'line') drawLine(d, pr.params.place);
    else if (part === 'station') drawStation(d, pr.params.city);
    else if (part === 'bridge') drawBridge(d);
    else if (part === 'crossing') drawCrossing(d);
    else if (part === 'train') drawTrain(d, pr.params);
  } catch (e) {
    console.warn('rail drawing', part, e);
  }
  return d;
}

/* ------------------------------------------------------------------ the line */

/**
 * The sleeper and its four clips: a library file (WP-L: git e0001b44:scripts/renderFiles/rail.mjs), its origin the sleeper's top in
 * the track's middle, the track along x; instanced, one matrix a sleeper for both pieces (shared, never disposed).
 */
export const SLEEPER_FILE = 'props/rail/sleeper';
drawsShapesFrom(SLEEPER_FILE);
const RAIL_H = 0.155;

/** Sleepers (with their clips) and rails along a track (its points in the place's frame). */
function trackParts(K, t, sleepers, skip = () => false) {
  const g = TRACK.gauge;
  for (let s = 0.3; s < t.length; s += TRACK.sleeper) {
    const at = pointAt(t, s);
    if (skip(at.p)) continue;
    const yaw = Math.atan2(-at.dir[2], at.dir[0]);
    const top = at.p[1] - RAIL_H - 0.005;
    sleepers.push(at4(at.p[0], top, at.p[2], yaw));
  }
  // the rails: head (bright where the wheels run), web, foot; in 5 m lengths along the points
  const P = t.points;
  for (let k = 1; k < P.length; k++) {
    const a = P[k - 1], b = P[k];
    const dx = b[0] - a[0], dz = b[2] - a[2];
    const L = Math.hypot(dx, dz) || 1;
    const rx = -dz / L, rz = dx / L;
    for (const side of [-1, 1]) {
      const o = side * (g / 2 + 0.036);
      const A = (y) => [a[0] + rx * o, a[1] - y, a[2] + rz * o];
      const B = (y) => [b[0] + rx * o, b[1] - y, b[2] + rz * o];
      K.beam('railHead', A(0.024), B(0.024), 0.072, 0.048);
      K.beam('rail', A(0.085), B(0.085), 0.018, 0.08);
      K.beam('rail', A(0.142), B(0.142), 0.15, 0.022);
    }
  }
}

/** A ribbon of ballast along x (the place's frame) from x0 to x1 at zc: its section [[dz, dy]] off the bed y(x). */
function ballastRibbon(K, xs, yOf, zc, section) {
  const pos = [];
  const n = section.length;
  for (let i = 1; i < xs.length; i++) {
    const xa = xs[i - 1], xb = xs[i];
    const ya = yOf(xa), yb = yOf(xb);
    for (let j = 1; j < n; j++) {
      const [za, dya] = section[j - 1], [zb, dyb] = section[j];
      const p00 = [xa, ya + dya, zc + za], p01 = [xa, ya + dyb, zc + zb], p10 = [xb, yb + dya, zc + za], p11 = [xb, yb + dyb, zc + zb];
      pos.push(...p00, ...p01, ...p11, ...p00, ...p11, ...p10);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // (winding: the faces up)
  const nrm = g.attributes.normal;
  if (nrm.count && nrm.getY(0) < 0) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) for (let c = 0; c < 3; c++) [p[i + 3 + c], p[i + 6 + c]] = [p[i + 6 + c], p[i + 3 + c]];
    g.computeVertexNormals();
  }
  K.add('ballast', g);
}

/** A mast of the overhead line (its foot on the rails' level between the tracks), its cantilevers to both tracks: geometry per material. */
function mastKit(stagger) {
  const K = new Kit();
  const half = TRACK.spacing / 2;
  K.box('concrete', -0.45, -1.0, -0.45, 0.45, -0.12, 0.45);
  // (an H-beam: two flanges and the web)
  for (const x of [-0.1, 0.1]) K.box('galv', x - 0.012, -0.15, -0.11, x + 0.012, 7.45, 0.11);
  K.box('galv', -0.1, -0.15, -0.008, 0.1, 7.45, 0.008);
  K.box('galv', -0.14, 7.45, -0.14, 0.14, 7.5, 0.14);
  for (let y = 0.6; y < 7; y += 0.9) K.box('galv', -0.1, y, -0.11, 0.1, y + 0.012, 0.11);
  for (const s of [-1, 1]) {
    const z = (v) => s * v;
    // the bracket (top) and stay (lower) tubes, each with its insulator by the mast
    K.box('galv', -0.06, 6.52, z(0.12) - 0.06, 0.06, 6.62, z(0.12) + 0.06);
    K.tube('insulator', [0, 6.57, z(0.18)], [0, 6.57, z(0.62)], 0.045, 10);
    for (let k = 0; k < 5; k++) K.tube('insulator', [0, 6.57, z(0.22 + k * 0.085)], [0, 6.57, z(0.25 + k * 0.085)], 0.075, 10);
    K.tube('galv', [0, 6.57, z(0.62)], [0, 6.52, z(half + 0.6)], 0.03, 8);
    K.tube('insulator', [0, 5.42, z(0.18)], [0, 5.48, z(0.55)], 0.04, 10);
    for (let k = 0; k < 4; k++) K.tube('insulator', [0, 5.43 + k * 0.01, z(0.22 + k * 0.08)], [0, 5.44 + k * 0.01, z(0.25 + k * 0.08)], 0.065, 10);
    K.tube('galv', [0, 5.48, z(0.55)], [0, 6.48, z(half + 0.25)], 0.028, 8);
    // the messenger's clamp, the dropper tube, the steady arm out to the contact wire
    K.box('galv', -0.05, 6.42, z(half) - 0.05, 0.05, 6.55, z(half) + 0.05);
    K.tube('galv', [0, 6.5, z(half + 0.2)], [0, 5.55, z(half + 0.2)], 0.022, 8);
    K.tube('galv', [0, 5.55, z(half + 0.2)], [0.0, 5.33, z(half + stagger * s)], 0.014, 6);
    K.box('copper', -0.04, 5.3, z(half + stagger * s) - 0.03, 0.04, 5.36, z(half + stagger * s) + 0.03);
  }
  return K;
}
const MAST_KITS = {};
function mastGeos(stagger) {
  if (!MAST_KITS[stagger]) {
    const K = mastKit(stagger);
    const out = [];
    for (const [mat, geos] of K.parts) out.push([mat, geos]);
    MAST_KITS[stagger] = out.map(([mat, geos]) => [mat, geosMerged(geos)]);
  }
  return MAST_KITS[stagger];
}
function geosMerged(geos) {
  const K = new Kit();
  for (const g of geos) K.add('x', g.clone());
  const grp = K.build('m');
  return grp.children[0].geometry;
}

/** Mast positions (x, the place's frame) from anchors, spans of at most `span`, kept out of `avoid` ranges. */
function mastXs(anchors, span, avoid = []) {
  const a = [...anchors].sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i < a.length; i++) {
    out.push(a[i]);
    if (i + 1 < a.length) {
      const n = Math.ceil((a[i + 1] - a[i]) / span);
      for (let k = 1; k < n; k++) out.push(a[i] + ((a[i + 1] - a[i]) * k) / n);
    }
  }
  return out.map((x) => {
    for (const [lo, hi] of avoid) if (x > lo && x < hi) return x - lo < hi - x ? lo : hi;
    return x;
  });
}

function drawLine(d, place) {
  const P = RAIL_PLACES[place];
  const tracks = placeTracks(place);
  const K = new Kit();
  const sleepers = [];
  const zc = (TRACK_Z.A + TRACK_Z.B) / 2 - P.origin[2];
  const isCity = place !== 'railway';
  const lane = (p) => !isCity && Math.abs(p[0] - CROSSING.u) < CROSSING.width / 2 + 0.4;
  for (const t of tracks) trackParts(K, t, sleepers, lane);
  K.instances('sleeper', fileShape(SLEEPER_FILE, 'Sleeper') ?? new THREE.BufferGeometry(), sleepers);
  K.instances('galv', fileShape(SLEEPER_FILE, 'Clips') ?? new THREE.BufferGeometry(), sleepers, false);
  // the ballast: the trough's full width in a city, the bed with its shoulders on the line
  const A = tracks.find((t) => t.line === 'A');
  const xs = A.points.map((q) => q[0]).sort((p, q) => p - q);
  const yOf = (x) => pointAt(A, Math.abs(x - A.points[0][0])).p[1] - TRACK.railTop;
  if (isCity) {
    const C = STATIONS[place].plan;
    const x0 = C.trough[0], x1 = C.trough[1];
    const xx = [];
    for (let x = x0; x <= x1 + 1e-6; x += 5) xx.push(Math.min(x, x1));
    if (xx[xx.length - 1] < x1) xx.push(x1);
    ballastRibbon(K, xx, () => 1.0, zc, [[-4, 0.0], [-3.4, 0.03], [3.4, 0.03], [4, 0.0]]);
  } else {
    const L = CROSSING.u - CROSSING.width / 2 - 0.4, R = CROSSING.u + CROSSING.width / 2 + 0.4;
    for (const [a, b] of [[0, L], [R, RAILWAY_LEN]]) {
      const xx = xs.filter((x) => x > a && x < b);
      ballastRibbon(K, [a, ...xx, b], yOf, zc, [[-5.4, -0.75], [-4.2, 0.03], [4.2, 0.03], [5.4, -0.75]]);
    }
  }
  // the buffer stops at the tracks' ends
  for (const t of tracks) {
    if (!t.buffer) continue;
    const at = pointAt(t, t.buffer === 'start' ? 0 : t.length);
    const f = t.buffer === 'start' ? 1 : -1; // (facing along the track, towards the line)
    bufferStop(K, at.p, Math.atan2(-at.dir[2] * f, at.dir[0] * f));
  }
  // the overhead line: masts (between the tracks), the wires over each track
  let xsM;
  if (isCity) {
    const C = STATIONS[place].plan;
    const e = C.from === 'e';
    const edge = e ? C.edge - 3 : C.edge + 3, buf = e ? C.buffer + 4 : C.buffer - 4;
    const xo = C.xover, fb = C.footbridge, dfb = C.stairDir;
    const fb0 = Math.min(fb, fb - dfb * STATION.footbridge.width) - 2, fb1 = Math.max(fb, fb - dfb * STATION.footbridge.width) + 2;
    const mid = (xo[0] + xo[1]) / 2;
    xsM = mastXs([edge, buf, xo[0] + 3, xo[1] - 3], 44, [[mid - 16, mid + 16], [fb0, fb1]]);
  } else xsM = mastXs([6, RIVER.u0 - 4, RIVER.u1 + 4, RAILWAY_LEN - 6], 46, [[CROSSING.u - 5, CROSSING.u + 5]]);
  xsM = [...new Set(xsM.map((x) => Math.round(x * 10) / 10))].sort((p, q) => p - q);
  const masts = { 1: [], [-1]: [] };
  const railY = (x) => yOf(x) + TRACK.railTop;
  xsM.forEach((x, i) => masts[i % 2 ? -1 : 1].push(at4(x, railY(x), zc, 0)));
  for (const st of [1, -1]) for (const [mat, geo] of mastGeos(st * 0.2)) K.instances(mat, geo, masts[st]);
  for (const t of tracks.filter((q) => !q.crossover)) {
    const z = t.points[0][2];
    const s = z < zc ? -1 : 1;
    for (let i = 1; i < xsM.length; i++) {
      const xa = xsM[i - 1], xb = xsM[i];
      const sa = (i - 1) % 2 ? -1 : 1, sb = i % 2 ? -1 : 1;
      const ya = railY(xa), yb = railY(xb);
      const ca = [xa, ya + 5.33, z + s * 0.2 * sa * s], cb = [xb, yb + 5.33, z + s * 0.2 * sb * s];
      K.beam('copper', ca, cb, 0.014, 0.014);
      // the messenger: a catenary between its supports; the droppers down to the contact wire
      const N = 8;
      let prev = null;
      for (let k = 0; k <= N; k++) {
        const f = k / N;
        const q = sagAt([xa, ya + 6.5, z], [xb, yb + 6.5, z], 0.65, f);
        const x = q[0], y = q[1];
        if (prev) K.beam('galv', prev, q, 0.012, 0.012);
        if (k > 0 && k < N) {
          const cz = ca[2] + (cb[2] - ca[2]) * f, cy = ca[1] + (cb[1] - ca[1]) * f;
          K.beam('galv', [x, cy + 0.01, (z + cz) / 2], [x, y, (z + cz) / 2], 0.006, 0.006);
        }
        prev = q;
      }
    }
  }
  // (over the crossovers: a contact wire along them)
  for (const t of tracks.filter((q) => q.crossover)) for (let k = 1; k < t.points.length; k++) K.beam('copper', [t.points[k - 1][0], t.points[k - 1][1] + 5.36, t.points[k - 1][2]], [t.points[k][0], t.points[k][1] + 5.36, t.points[k][2]], 0.014, 0.014);
  // the signals
  const lamps = [];
  for (const sg of railLine().signals) {
    const t = tracks.find((q) => q.id === sg.track);
    if (!t) continue;
    lamps.push(signal(K, d.group, t, sg));
  }
  // the fences
  if (isCity) cityFences(K, place);
  else lineFences(K, P, zc);
  d.group.add(K.build(`line:${place}`));
  d.update = () => {
    const A = d.world?.rail?.aspects;
    for (const L of lamps) {
      const asp = A?.[L.id] ?? L.default;
      if (asp === L.shown) continue;
      L.shown = asp;
      for (const [k, m] of Object.entries(L.lamps)) m.material = k === asp ? m.userData.on : m.userData.off;
    }
  };
}

/** A buffer stop at p facing yaw (its beam to the trains). */
function bufferStop(K, p, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const W = (dx, dy, dz) => [p[0] + c * dx + s * dz, p[1] + dy, p[2] - s * dx + c * dz];
  // the frame: two raked struts back from the beam, the beam (red and white), the buffers, a lamp
  for (const z of [-0.75, 0.75]) {
    K.beam('rust', W(0, -0.1, z), W(-1.8, -0.15, z), 0.16, 0.16);
    K.beam('rust', W(0, 0.95, z), W(-1.8, -0.1, z), 0.14, 0.14);
    K.beam('rust', W(0, -0.15, z), W(0, 1.05, z), 0.18, 0.18);
  }
  K.beam('red', W(0.05, 0.95, -1.3), W(0.05, 0.95, 1.3), 0.32, 0.36);
  for (const z of [-0.7, 0.7]) {
    K.tube('paintDark', W(0.2, 0.95, z), W(0.6, 0.95, z), 0.12, 12);
    K.tube('steel', W(0.6, 0.95, z), W(0.65, 0.95, z), 0.22, 16);
  }
  K.boxAt(glowMat(0xff2010, 2.2, 0x330000), ...W(0.25, 1.35, 0), 0.12, 0.12, 0.12, yaw);
}

/** A signal on the left of its track at sg.at: its mast, head (three lamps: red, yellow, green), hoods, plate. */
function signal(K, group, t, sg) {
  const at = pointAt(t, sg.at);
  // (a signal facing the trains run against its track's direction, sg.dir −1: turned round)
  const yaw = Math.atan2(-at.dir[2], at.dir[0]) + (sg.dir === -1 ? Math.PI : 0);
  // (left of the direction of travel: −z of the track's frame)
  const lx = Math.sin(yaw) * -2.35, lz = Math.cos(yaw) * -2.35;
  const base = [at.p[0] + lx, at.p[1] - 0.2, at.p[2] + lz];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const W = (dx, dy, dz) => [base[0] + c * dx + s * dz, base[1] + dy, base[2] - s * dx + c * dz];
  K.box('concrete', base[0] - 0.3, base[1] - 0.5, base[2] - 0.3, base[0] + 0.3, base[1] + 0.05, base[2] + 0.3);
  K.tube('galv', W(0, 0, 0), W(0, 4.2, 0), 0.075, 10);
  // the head faces the trains coming (−x of the track's direction)
  const hx = -0.12, hy = 3.6;
  K.boxAt('black', ...W(hx, hy, 0), 0.12, 1.15, 0.5, yaw);
  K.boxAt('white', ...W(hx + 0.005, hy, 0), 0.1, 1.25, 0.6, yaw);
  K.boxAt('white', ...W(hx - 0.06, 2.65, 0), 0.03, 0.3, 0.3, yaw); // (its plate)
  const lamps = {};
  const id = sg.id;
  [['red', 0xff2a1a, 0.33], ['yellow', 0xffb019, 0], ['green', 0x29ff7a, -0.33]].forEach(([k, col, dy]) => {
    const q = W(hx - 0.07, hy + dy, 0);
    // (the hood: a short tube over the lens)
    K.tube('black', W(hx - 0.07, hy + dy, 0), W(hx - 0.3, hy + dy + 0.02, 0), 0.13, 12);
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.1, 18), glowMat(col, 0.05, 0x0a0a0a));
    m.position.set(q[0], q[1], q[2]);
    m.rotation.y = yaw - Math.PI / 2;
    m.userData.on = glowMat(col, 4, 0x222222);
    m.userData.off = glowMat(col, 0.03, 0x0a0a0a);
    group.add(m);
    lamps[k] = m;
  });
  return { id, lamps, default: sg.kind === 'starter' ? 'red' : 'green', shown: null };
}

/**
 * The fences along the railway: concrete posts and mesh on the ground either side, gaps for the lane and the river. The
 * ground under them the coast's land (its heightmap, public/library/lands/portCoast.land.json: FEAT-488, WP-AUDITPORT3; the
 * posts on its whole metres, where it is the coast's surface as made, to its centimetre).
 */
function lineFences(K, P, zc) {
  const land = landMap('portCoast');
  if (!land) {
    console.warn("rail: the coast's land map is not read (src/files/landMaps.js): no fences along the line");
    return;
  }
  const posts = [];
  const post = new THREE.BoxGeometry(0.12, 1.6, 0.12);
  const top = (u, z) => {
    const y = land.height(P.origin[0] + u, P.origin[2] + z);
    return y < -1 ? null : Math.round(SEA_Y + y - P.origin[1]);
  };
  for (const s of [-1, 1]) {
    const z = zc + s * 13;
    let prev = null;
    for (let u = 1; u <= RAILWAY_LEN - 1; u += 3) {
      const y = top(u, z);
      if (y == null || Math.abs(u - CROSSING.u) < CROSSING.width / 2 + 1.5 || (u > RIVER.u0 - 3 && u < RIVER.u1 + 3)) {
        prev = null;
        continue;
      }
      posts.push(at4(u, y + 0.8, z, 0));
      if (prev) {
        for (const h of [0.35, 0.85, 1.4]) K.beam('galv', [prev[0], prev[1] + h, z], [u, y + h, z], 0.006, 0.006);
        K.add('mesh', quad([prev[0], prev[1] + 0.1, z], [u, y + 0.1, z], 1.35));
      }
      prev = [u, y];
    }
  }
  K.instances('concrete', post, posts);
}
/** A vertical quad from a to b (bottoms), h high: its two faces. */
function quad(a, b, h) {
  const p = [a[0], a[1], a[2], b[0], b[1], b[2], b[0], b[1] + h, b[2], a[0], a[1], a[2], b[0], b[1] + h, b[2], a[0], a[1] + h, a[2]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...[0, 2, 1, 3, 5, 4].flatMap((i) => p.slice(i * 3, i * 3 + 3))], 3));
  g.computeVertexNormals();
  return g;
}
/** A city's fences round the trough: green palisades along its edges where there is no platform, across its end. */
function cityFences(K, place) {
  const C = STATIONS[place].plan;
  const S = STATION;
  const [t0, t1] = C.trough;
  const [p0, p1] = C.plat;
  const runs = [];
  // (along the north edge of the strip; the trough's edges beyond the platforms; across its buffer end)
  runs.push([[t0, S.fence], [t1, S.fence]]);
  for (const z of [S.trough[0] - 0.15, S.trough[1] + 0.15]) {
    if (p0 > t0 + 0.5) runs.push([[t0, z], [p0 - 1, z]]);
    if (p1 < t1 - 0.5) runs.push([[p1 + 1, z], [t1, z]]);
  }
  const xb = C.from === 'e' ? t0 - 0.2 : t1 + 0.2;
  runs.push([[xb, S.trough[0]], [xb, S.trough[1]]]);
  for (const [[xa, za], [xb2, zb]] of runs) {
    const L = Math.hypot(xb2 - xa, zb - za);
    const n = Math.max(1, Math.round(L / 2.5));
    for (let k = 0; k <= n; k++) {
      const x = xa + ((xb2 - xa) * k) / n, z = za + ((zb - za) * k) / n;
      K.box('paintGreen', x - 0.05, 2, z - 0.05, x + 0.05, 3.9, z + 0.05);
    }
    for (const y of [2.35, 3.55]) K.beam('paintGreen', [xa, y, za], [xb2, y, zb], 0.04, 0.06);
    // the pales: every 0.12 m, their tops pointed (instanced in the merged kit as thin boxes)
    const m = Math.round(L / 0.13);
    for (let k = 0; k <= m; k++) {
      const x = xa + ((xb2 - xa) * k) / m, z = za + ((zb - za) * k) / m;
      K.box('paintGreen', x - 0.015, 2.05, z - 0.015, x + 0.015, 4.0, z + 0.015);
    }
  }
}

/* ------------------------------------------------------------------ the station */

function drawStation(d, city) {
  const C = STATIONS[city];
  const plan = C.plan;
  const S = STATION;
  const K = new Kit();
  const lvl = 2;
  const name = C.name;
  // ---- the platforms: paving, the coping and its lines, the faces down to the trough
  const plats = [
    { n: 1, z0: S.platS[0], z1: S.platS[1], edge: S.platS[0], dir: 1 },
    { n: 2, z0: S.platN[0], z1: S.platN[1], edge: S.platN[1], dir: -1 },
  ];
  const [x0, x1] = plan.plat;
  for (const P of plats) {
    const e = P.edge;
    const inward = P.dir; // (from the edge into the platform)
    K.box('paving', x0, lvl, Math.min(P.z0, P.z1) + (inward > 0 ? 0.95 : 0), x1, lvl + 0.012, Math.max(P.z0, P.z1) - (inward < 0 ? 0.95 : 0));
    K.box('coping', x0, lvl - 0.25, e - inward * 0.04, x1, lvl + 0.02, e + inward * 0.55);
    K.box('tactile', x0, lvl, e + inward * 0.55, x1, lvl + 0.016, e + inward * 0.85);
    K.box('yellow', x0, lvl, e + inward * 0.85, x1, lvl + 0.014, e + inward * 0.95);
    K.box('concrete', x0, 0.95, e - inward * 0.02, x1, lvl - 0.25, e + inward * 0.06);
    // (its ends: ramps down are no part of it: a short railing at each end along the edge)
    for (const xe of [x0, x1]) K.box('paintGreen', xe - 0.04, lvl, e + inward * 1.0, xe + 0.04, lvl + 1.1, e + inward * 3.2);
  }
  // ---- the canopies: columns on each platform's middle line, beams, the roof, its lights and signs
  const [c0, c1] = plan.canopy;
  const cols = [];
  for (let x = c0 + 1; x <= c1 - 0.9; x += 12) cols.push(x);
  const canopies = [
    { n: 1, zc: S.platS[0] + 3.3, zA: S.platS[0] - 0.35, zB: S.hall[0] + 0.2, h: 3.7 },
    { n: 2, zc: S.platN[0] + 2.4, zA: S.platN[0] - 0.2, zB: S.platN[1] + 0.35, h: 3.7 },
  ];
  const clocks = [];
  const boards = [];
  for (const Cn of canopies) {
    const y = lvl + Cn.h;
    const [za, zb] = [Math.min(Cn.zA, Cn.zB), Math.max(Cn.zA, Cn.zB)];
    for (const x of cols) {
      // a column (a steel tube on its base plate), its Y of two arms up to the roof's beam
      K.box('paintGrey', x - 0.25, lvl, Cn.zc - 0.25, x + 0.25, lvl + 0.03, Cn.zc + 0.25);
      K.tube('paintGrey', [x, lvl, Cn.zc], [x, y - 0.75, Cn.zc], 0.11, 14);
      K.tube('paintGrey', [x, y - 0.75, Cn.zc], [x, y - 0.12, za + 0.6], 0.07, 10);
      K.tube('paintGrey', [x, y - 0.75, Cn.zc], [x, y - 0.12, zb - 0.6], 0.07, 10);
      K.box('paintGrey', x - 0.1, y - 0.2, za, x + 0.1, y, zb);
    }
    // the purlins, the roof deck, the glazed strip along its middle, the fascia and its gutter
    for (const z of [za + 0.3, Cn.zc - 1.2, Cn.zc + 1.2, zb - 0.3]) K.box('paintGrey', c0, y - 0.04, z - 0.06, c1, y + 0.1, z + 0.06);
    K.box('roof', c0 - 0.3, y + 0.1, za, c1 + 0.3, y + 0.16, Cn.zc - 0.9);
    K.box('roof', c0 - 0.3, y + 0.1, Cn.zc + 0.9, c1 + 0.3, y + 0.16, zb);
    K.box('glass', c0 - 0.3, y + 0.12, Cn.zc - 0.9, c1 + 0.3, y + 0.14, Cn.zc + 0.9);
    for (const z of [za, zb]) K.box('white', c0 - 0.35, y - 0.05, z - 0.06, c1 + 0.35, y + 0.35, z + 0.06);
    K.box('paintGrey', c0 - 0.35, y - 0.06, za - 0.1, c1 + 0.35, y + 0.1, za);
    // the lights: long fittings under the roof between the columns
    for (let x = c0 + 3; x < c1 - 2; x += 6) for (const z of [Cn.zc - 1.4, Cn.zc + 1.4]) {
      K.box('paintGrey', x - 1.2, y - 0.18, z - 0.08, x + 1.2, y - 0.08, z + 0.08);
      K.box(glowMat(0xfff6e6, 2.2, 0xdddddd), x - 1.15, y - 0.19, z - 0.06, x + 1.15, y - 0.18, z + 0.06);
    }
    // the hanging signs: the name, the platform's number, departure screens, a clock
    const signY = y - 0.75;
    for (const [x, kind] of [[c0 + 7, 'name'], [(c0 + c1) / 2 - 6, 'board'], [(c0 + c1) / 2, 'clock'], [(c0 + c1) / 2 + 6, 'board'], [c1 - 7, 'name']]) {
      K.tube('paintGrey', [x - 0.5, signY + 0.25, Cn.zc], [x - 0.5, y - 0.04, Cn.zc], 0.015, 6);
      K.tube('paintGrey', [x + 0.5, signY + 0.25, Cn.zc], [x + 0.5, y - 0.04, Cn.zc], 0.015, 6);
      if (kind === 'name') {
        K.box('paintBlue', x - 1.5, signY - 0.25, Cn.zc - 0.04, x + 1.5, signY + 0.25, Cn.zc + 0.04);
        const tex = textTexture([[{ text: name, x: 512, align: 'center', font: 'bold 92px Arial, Helvetica, sans-serif', color: '#ffffff' }]], { w: 1024, h: 170, bg: '#1d4596' });
        if (tex) for (const s of [-1, 1]) d.group.add(panel(tex, 2.9, 0.46, x, signY, Cn.zc + s * 0.045, s > 0 ? 0 : Math.PI, { emissive: 0.35 }));
        // the platform's number beside it
        K.box('white', x + 1.6, signY - 0.25, Cn.zc - 0.04, x + 2.1, signY + 0.25, Cn.zc + 0.04);
        const nt = textTexture(String(Cn.n), { w: 128, h: 128, bg: '#ffffff', fg: '#1d4596', font: 'bold 110px Arial, Helvetica, sans-serif' });
        if (nt) for (const s of [-1, 1]) d.group.add(panel(nt, 0.46, 0.46, x + 1.85, signY, Cn.zc + s * 0.045, s > 0 ? 0 : Math.PI, { emissive: 0.3 }));
      } else if (kind === 'board') {
        K.box('black', x - 0.8, signY - 0.3, Cn.zc - 0.06, x + 0.8, signY + 0.3, Cn.zc + 0.06);
        for (const s of [-1, 1]) boards.push(boardPanel(d.group, 1.5, 0.52, x, signY, Cn.zc + s * 0.065, s > 0 ? 0 : Math.PI, city, Cn.n, 3));
      } else clocks.push(...clockFaces(K, d.group, x, signY, Cn.zc, 0.3));
    }
    // benches and bins along it
  }
  // ---- benches: steel frames, timber slats (the seats are the model's: library/models/rail*.json)
  const F = stationFurniture(plan);
  for (const b of F.benches) bench(K, b.x, lvl, b.z, b.face);
  for (const x of cols) for (const Cn of canopies) {
    K.tube('paintGrey', [x + 3, lvl, Cn.zc + 0.6], [x + 3, lvl + 0.85, Cn.zc + 0.6], 0.2, 12);
    K.tube('black', [x + 3, lvl + 0.85, Cn.zc + 0.6], [x + 3, lvl + 0.9, Cn.zc + 0.6], 0.21, 12);
  }
  // ---- the building
  building(K, d, plan, name, F, clocks, boards, city);
  // ---- the footbridge
  footbridge(K, plan);
  // ---- the forecourt: the station's sign on its pylon, bollards
  const ex = plan.entrance[0];
  const fz = S.forecourt[0] + 2.5;
  K.box('paintGrey', ex + 9, lvl, fz - 0.15, ex + 9.3, lvl + 4.2, fz + 0.15);
  K.box('paintBlue', ex + 8.4, lvl + 3.0, fz - 0.06, ex + 9.9, lvl + 4.3, fz + 0.06);
  const logo = textTexture([[{ text: '🚆', x: 128, align: 'center', font: '150px Arial, sans-serif', color: '#ffffff' }]], { w: 256, h: 256, bg: '#1d4596' });
  if (logo) for (const s of [-1, 1]) d.group.add(panel(logo, 1.3, 1.1, ex + 9.15, lvl + 3.65, fz + s * 0.065, s > 0 ? 0 : Math.PI, { emissive: 0.4 }));
  for (let k = -4; k <= 4; k++) if (Math.abs(k) > 1) K.tube('paintDark', [ex + k * 2, lvl, S.forecourt[1] - 0.4], [ex + k * 2, lvl + 0.9, S.forecourt[1] - 0.4], 0.09, 10);
  d.group.add(K.build(`station:${city}`));
  // a lamp in the hall and under each canopy (no shadows): the station lit at night
  for (const [x, y, z] of [[plan.mid, 8.8, (S.hall[0] + S.hall[1]) / 2], [(c0 + c1) / 2, lvl + 3.2, S.platS[0] + 3.3], [(c0 + c1) / 2, lvl + 3.2, S.platN[0] + 2.4]]) {
    const L = new RigPointLight(0xfff0d8, 0, 26, 1.4);
    L.position.set(x, y, z);
    d.group.add(L);
    (d.lights ??= []).push(L);
  }
  let boardT = -1, boardRev = -1;
  d.update = () => {
    const t = clockOf(d.world);
    // the clocks' hands
    const hr = (t / 3600) % 12, mn = (t / 60) % 60, sc = t % 60;
    for (const c of clocks) {
      c.h.rotation.z = -(hr / 12) * Math.PI * 2;
      c.m.rotation.z = -(mn / 60) * Math.PI * 2;
      c.s.rotation.z = -(Math.floor(sc) / 60) * Math.PI * 2;
    }
    // the boards: once a minute
    const minute = Math.floor(t / 60);
    // (and as soon as what they show changes: world.rail.boardsRev, src/vehicles/train/aboard.js)
    const rev = d.world?.rail?.boardsRev ?? 0;
    if (minute !== boardT || rev !== boardRev) {
      boardT = minute;
      boardRev = rev;
      for (const b of boards) b.draw(t, d.world);
    }
    // the lamps: on by night (the world's light state; else the clock's hour)
    const hour = t / 3600;
    const wctx = worldLampCtx(d.world);
    const lit = wctx.hour === undefined ? whenIsOn('night', { hour }) : whenIsOn('night', wctx);
    for (const L of d.lights ?? []) L.intensity = (lit ? 1 : 0) * 9;
  };
}

/** A bench at (x, y, z) facing ±z: steel legs and arms, timber slats seat and back. */
function bench(K, x, y, z, face) {
  const f = face;
  for (const dx of [-0.85, 0, 0.85]) {
    K.box('paintGrey', x + dx - 0.03, y, z - 0.22, x + dx + 0.03, y + 0.42, z + 0.22);
    K.boxAt('paintGrey', x + dx, y + 0.72, z - f * 0.26, 0.05, 0.6, 0.05, 0, f * 0.18, 0);
  }
  for (let k = 0; k < 4; k++) K.box('timber', x - 1.0, y + 0.42, z - 0.22 + k * 0.115, x + 1.0, y + 0.46, z - 0.22 + k * 0.115 + 0.09);
  for (let k = 0; k < 3; k++) K.boxAt('timber', x, y + 0.6 + k * 0.13, z - f * (0.25 + k * 0.023), 2.0, 0.09, 0.035, 0, f * 0.18, 0);
  for (const dx of [-1.0, 1.0]) K.box('paintGrey', x + dx - 0.03, y + 0.42, z - 0.22, x + dx + 0.03, y + 0.66, z + 0.18);
}

/** A double-faced station clock at (x, y, z) facing ±z: its faces and hands ({ h, m, s } per face). */
function clockFaces(K, group, x, y, z, r) {
  K.tube('paintDark', [x, y, z - 0.07], [x, y, z + 0.07], r + 0.04, 32);
  const out = [];
  for (const s of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.CircleGeometry(r, 40), mat('ceramic', { color: 0xf6f6f2, emissive: 0xffffff, emissiveIntensity: 0.25, rough: 0.4, rain: 0 }));
    face.position.set(x, y, z + s * 0.072);
    face.rotation.y = s > 0 ? 0 : Math.PI;
    group.add(face);
    // the twelve marks (one mesh)
    const MK = new Kit();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      MK.boxAt('black', Math.sin(a) * r * 0.82, Math.cos(a) * r * 0.82, 0.002, k % 3 ? 0.012 * r * 3 : 0.022 * r * 3, 0.06 * r * 3, 0.002, 0, 0, -a);
    }
    face.add(MK.build('marks', { shadow: false }));
    const hand = (len, w, col, zOff) => {
      const pivot = new THREE.Group();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), mat('paint', { color: col, rough: 0.5, rain: 0 }));
      m.position.y = len / 2 - 0.03;
      pivot.add(m);
      pivot.position.z = zOff;
      face.add(pivot);
      return pivot;
    };
    out.push({ h: hand(r * 0.55, 0.03, 0x111111, 0.004), m: hand(r * 0.85, 0.022, 0x111111, 0.006), s: hand(r * 0.85, 0.008, 0xc81e1e, 0.008) });
  }
  return out;
}

/** A departure board's face: drawn each minute from the line's timetable (world.rail.departures) or the regular one. */
function boardPanel(group, w, h, x, y, z, ry, city, platform, rows = 3) {
  const tex = textTexture(['…'], { w: 1024, h: 360, bg: '#03070d', fg: '#ffcc33', font: 'bold 64px "Courier New", monospace', align: 'left' });
  if (tex) group.add(panel(tex, w, h, x, y, z, ry, { emissive: 1.0 }));
  return {
    draw(t, world) {
      if (!tex) return;
      const list = departures(world, city, t, platform).slice(0, rows);
      const lines = list.map((q) => [
        { text: hhmm(q.time), x: 30, color: '#ffcc33' },
        { text: q.to, x: 230, color: '#ffcc33' },
        { text: q.status ?? (q.time - t < 120 ? 'boarding' : 'on time'), x: 760, color: q.time - t < 120 ? '#7dff9a' : '#ffffff', font: 'bold 44px "Courier New", monospace' },
      ]);
      tex.userData.draw(lines.length ? lines : ['No departures']);
    },
  };
}
const hhmm = (t) => {
  const m = Math.floor(t / 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/**
 * The next departures from a city's station after t (s of the day): the simulation's
 * (world.rail.departures: [{ time, to, platform, status, station }]) or a regular service: every
 * 15 minutes, the Port city's at :05, :20, :35, :50, Eastgate's at :12, :27, :42, :57.
 */
export function departures(world, city, t, platform = null) {
  const C = STATIONS[city];
  const mine = (world?.rail?.departures ?? []).filter((q) => (q.station == null || q.station === C.id || q.station === city) && (platform == null || q.platform == null || q.platform === platform));
  if (world?.rail?.departures) return mine.filter((q) => q.time >= t - 30).sort((a, b) => a.time - b.time);
  const to = city === 'city' ? STATIONS.city2.name : STATIONS.city.name;
  const off = city === 'city' ? 5 : 12;
  const out = [];
  const h0 = Math.floor(t / 3600);
  // (from platform 2 and 1 in turn: the unit in at one leaves from it)
  for (let h = h0; h < h0 + 3; h++) for (const m of [0, 15, 30, 45]) {
    const time = h * 3600 + (m + off) * 60;
    const pl = (m / 15) % 2 ? 1 : 2;
    if (time >= t - 30 && (platform == null || platform === pl)) out.push({ time, to, platform: pl });
  }
  return out.sort((a, b) => a.time - b.time);
}

/** The station's building: its hall's glazed fronts, brick ends, its roof, its name, and inside it. */
function building(K, d, plan, name, F, clocks, boards, city) {
  const S = STATION;
  const [hx0, hx1] = hallX(plan);
  const [z0, z1] = S.hall;
  const y0 = 2, y1 = 10;
  const mid = Math.round(plan.mid);
  const north = [[mid - 9, mid - 6], [mid - 2, mid + 1], [mid + 5, mid + 8]];
  const south = [[mid - 6, mid - 2], [mid + 1, mid + 5]];
  // the ends: brick on a concrete plinth, a band under the roof
  for (const x of [hx0, hx1 - 0.6]) {
    K.box('brick', x, y0 + 0.4, z0, x + 0.6, y1, z1);
    K.box('concrete', x - 0.02, y0, z0 - 0.02, x + 0.62, y0 + 0.4, z1 + 0.02);
  }
  // the glazed fronts: mullions every 1.5 m, transoms, the glass (open in the doorways), the doors' frames
  for (const [z, ops] of [[z0 + 0.5, north], [z1 - 0.5, south]]) {
    for (let x = hx0 + 0.6; x <= hx1 - 0.6 + 1e-6; x += 1.5) K.box('paintDark', x - 0.05, y0, z - 0.12, x + 0.05, y1, z + 0.12);
    for (const y of [y0 + 3.0, y0 + 6.2]) K.box('paintDark', hx0 + 0.6, y - 0.06, z - 0.1, hx1 - 0.6, y + 0.06, z + 0.1);
    let x = hx0 + 0.6;
    for (const [a, b] of [...ops, [hx1 - 0.6, hx1 - 0.6]]) {
      if (a > x) K.box('glass', x, y0, z - 0.02, a, y0 + 3.0, z + 0.02);
      x = b;
    }
    K.box('glass', hx0 + 0.6, y0 + 3.0, z - 0.02, hx1 - 0.6, y1, z + 0.02);
    for (const [a, b] of ops) {
      K.box('steel', a - 0.08, y0, z - 0.15, a, y0 + 3.0, z + 0.15);
      K.box('steel', b, y0, z - 0.15, b + 0.08, y0 + 3.0, z + 0.15);
      K.box('rubber', a, y0, z - 0.3, b, y0 + 0.01, z + 0.3); // (the doormat)
      // the sliding doors' leaves, open: stacked beside the doorway inside
      K.box('glass', a - 0.9, y0 + 0.05, z + (z < (z0 + z1) / 2 ? 0.2 : -0.25), a, y0 + 2.9, z + (z < (z0 + z1) / 2 ? 0.25 : -0.2));
    }
  }
  // the roof: a slab with a deep overhang, its fascia; the name on the south fascia, lit
  K.box('concrete', hx0 - 1.6, y1, z0 - 1.8, hx1 + 1.6, y1 + 0.5, z1 + 2.4);
  K.box('paintGrey', hx0 - 1.65, y1 - 0.1, z0 - 1.85, hx1 + 1.65, y1 + 0.75, z0 - 1.75);
  K.box('paintGrey', hx0 - 1.65, y1 - 0.1, z1 + 2.35, hx1 + 1.65, y1 + 0.75, z1 + 2.45);
  for (const x of [hx0 - 1.65, hx1 + 1.55]) K.box('paintGrey', x, y1 - 0.1, z0 - 1.85, x + 0.1, y1 + 0.75, z1 + 2.45);
  // (soffit lights round the overhang)
  for (let x = hx0; x <= hx1; x += 3) for (const z of [z0 - 1.0, z1 + 1.5]) K.box(glowMat(0xfff4e0, 1.8, 0xdddddd), x - 0.2, y1 - 0.01, z - 0.2, x + 0.2, y1, z + 0.2);
  const tex = textTexture([[{ text: name.toUpperCase(), x: 1024, align: 'center', font: 'bold 150px Arial, Helvetica, sans-serif', color: '#ffffff' }]], { w: 2048, h: 220, bg: '#1d4596' });
  if (tex) d.group.add(panel(tex, Math.min(22, hx1 - hx0 - 4), 1.0, (hx0 + hx1) / 2, y1 + 0.32, z1 + 2.47, 0, { emissive: 0.5 }));
  // ---- inside: the floor, the ceiling with its lights, the columns
  K.box('floor', hx0 + 0.6, y0, z0 + 0.6, hx1 - 0.6, y0 + 0.015, z1 - 0.6);
  K.box('white', hx0 + 0.6, y1 - 0.15, z0 + 0.6, hx1 - 0.6, y1 - 0.05, z1 - 0.6);
  for (let x = hx0 + 3; x < hx1 - 2; x += 4) for (const z of [z0 + 4, z1 - 4]) K.box(glowMat(0xfff7ec, 2.4, 0xeeeeee), x - 0.6, y1 - 0.17, z - 0.6, x + 0.6, y1 - 0.15, z + 0.6);
  for (const x of [hx0 + 11, hx1 - 11]) K.tube('white', [x, y0, (z0 + z1) / 2], [x, y1 - 0.15, (z0 + z1) / 2], 0.25, 18);
  // the ticket office: its counter (the model's walk box), glass screens over it, the back office wall
  const Kc = F.counter;
  K.box('timber', Kc.x0, y0, Kc.z0, Kc.x1, y0 + 1.1, Kc.z1);
  K.box('steel', Kc.x0 - 0.02, y0 + 1.1, Kc.z0 - 0.05, Kc.x1 + 0.02, y0 + 1.14, Kc.z1 + 0.05);
  K.box('glass', Kc.x0, y0 + 1.14, Kc.z1 - 0.06, Kc.x1, y0 + 2.4, Kc.z1 - 0.02);
  K.box('white', Kc.x0, y0, z0 + 0.6, Kc.x0 + 0.1, y0 + 3.0, Kc.z0);
  K.box('white', Kc.x1 - 0.1, y0, z0 + 0.6, Kc.x1, y0 + 3.0, Kc.z0);
  K.box('white', Kc.x0, y0 + 2.4, Kc.z0 - 0.05, Kc.x1, y0 + 3.0, Kc.z1);
  const tk = textTexture([[{ text: 'TICKETS', x: 512, align: 'center', font: 'bold 120px Arial, Helvetica, sans-serif', color: '#ffffff' }]], { w: 1024, h: 180, bg: '#1d4596' });
  if (tk) d.group.add(panel(tk, 3.2, 0.55, (Kc.x0 + Kc.x1) / 2, y0 + 2.7, Kc.z1 + 0.01, 0, { emissive: 0.5 }));
  // the ticket machines: their cases, the lit screens
  for (const m of F.machines) {
    K.box('paintBlue', m.x - 0.42, y0, m.z - 0.32, m.x + 0.42, y0 + 1.85, m.z + 0.32);
    K.boxAt(glowMat(0x9fd4ff, 1.4, 0x050505), m.x, y0 + 1.35, m.z + 0.325, 0.5, 0.36, 0.01);
    K.box('black', m.x - 0.15, y0 + 0.95, m.z + 0.32, m.x + 0.15, y0 + 1.0, m.z + 0.36);
  }
  // the big departure board over the doors to the platform, a clock beside it
  K.box('black', mid - 3.2, y0 + 3.4, z0 + 0.7, mid + 3.2, y0 + 5.0, z0 + 0.9);
  boards.push(boardPanel(d.group, 6.1, 1.4, mid, y0 + 4.2, z0 + 0.91, 0, city, null, 5));
  clocks.push(...clockFaces(K, d.group, mid + 5.0, y0 + 4.2, z0 + 1.0, 0.45).slice(0, 1));
  // benches along the south wall (the model's seats), a kiosk in the east corner, bins
  const kx = hx1 - 6.5;
  K.box('timber', kx, y0, z1 - 4.2, kx + 4.5, y0 + 1.05, z1 - 3.4);
  K.box('steel', kx - 0.05, y0 + 1.05, z1 - 4.25, kx + 4.55, y0 + 1.1, z1 - 3.35);
  K.box('white', kx, y0 + 2.6, z1 - 4.3, kx + 4.5, y0 + 3.0, z1 - 1);
  for (let k = 0; k < 4; k++) K.tube('paintDark', [kx + 0.6 + k * 1.1, y0 + 1.1, z1 - 3.8], [kx + 0.6 + k * 1.1, y0 + 1.35, z1 - 3.8], 0.05, 10);
  const kt = textTexture([[{ text: 'COFFEE · NEWS', x: 512, align: 'center', font: 'bold 96px Arial, Helvetica, sans-serif', color: '#2b1a0e' }]], { w: 1024, h: 160, bg: '#f0c766' });
  if (kt) d.group.add(panel(kt, 4.0, 0.36, kx + 2.25, y0 + 2.8, z1 - 4.31, Math.PI, { emissive: 0.4 }));
  for (const x of [hx0 + 7.2, hx0 + 16]) K.tube('paintGrey', [x, y0, z1 - 1.2], [x, y0 + 0.8, z1 - 1.2], 0.2, 12);
}

/** The footbridge: its stairs (steps on steel stringers, handrails), the glazed deck over the tracks with its roof, the lift towers. */
function footbridge(K, plan) {
  const S = STATION, FB = S.footbridge;
  const G = footbridgeBoxes(plan);
  const d = plan.stairDir;
  const { foot, deckX, stairs, n, r, tread, land, half } = G;
  const lvl = 2;
  for (const [z0, z1] of stairs) {
    // the steps (concrete treads with a yellow nosing), the landing
    for (let k = 0; k < n; k++) {
      const a = k * tread + (k >= half ? land : 0);
      const xa = foot - d * a, xb = foot - d * (a + tread);
      const top = lvl + (k + 1) * r;
      K.box('concrete', Math.min(xa, xb), top - 0.06, z0, Math.max(xa, xb), top, z1);
      K.box('yellow', Math.min(xa, xb) + (d > 0 ? 0 : tread - 0.05), top - 0.004, z0, Math.min(xa, xb) + (d > 0 ? 0.05 : tread), top + 0.002, z1);
      K.box('concrete', Math.min(xa, xb), top - r - 0.06, z0 + 0.1, Math.max(xa, xb), top - 0.06, z1 - 0.1);
    }
    const la = foot - d * half * tread, lb = foot - d * (half * tread + land);
    K.box('concrete', Math.min(la, lb), lvl + half * r - 0.25, z0, Math.max(la, lb), lvl + half * r, z1);
    K.box('paintGrey', Math.min(la, lb) + 0.4, lvl, (z0 + z1) / 2 - 0.15, Math.min(la, lb) + 0.7, lvl + half * r - 0.25, (z0 + z1) / 2 + 0.15);
    // the stringers and their balustrades: glass between steel, a handrail along each side
    for (const [za, zb] of [[z0 - 0.12, z0], [z1, z1 + 0.12]]) {
      const yA = lvl, yB = FB.deck;
      K.beam('paintGrey', [foot, yA - 0.1, (za + zb) / 2], [deckX[0], yB - 0.1, (za + zb) / 2], 0.12, 0.35);
      K.beam('glass', [foot, yA + 0.6, (za + zb) / 2], [deckX[0], yB + 0.6, (za + zb) / 2], 0.02, 0.95);
      const zr = za < z0 ? z0 + 0.05 : z1 - 0.05;
      K.tube('steel', [foot, yA + 0.95, zr], [deckX[0], yB + 0.95, zr], 0.022, 8);
      K.tube('steel', [foot, yA + 1.1, (za + zb) / 2], [deckX[0], yB + 1.1, (za + zb) / 2], 0.03, 8);
    }
  }
  // the deck: its box girders, the floor, glazed sides in a steel frame, the roof
  const [xa, xb] = [Math.min(...deckX), Math.max(...deckX)];
  const dz0 = stairs[0][0] - 0.15, dz1 = stairs[1][1] + 0.15;
  K.box('paintGrey', xa - 0.2, FB.deck - 0.9, dz0, xb + 0.2, FB.deck - 0.05, dz1);
  K.box('floor', xa, FB.deck - 0.05, dz0, xb, FB.deck, dz1);
  for (const x of [xa - 0.1, xb + 0.1]) {
    for (let z = dz0; z <= dz1 + 1e-6; z += 1.6) K.box('paintGrey', x - 0.06, FB.deck, z - 0.05, x + 0.06, FB.deck + 2.5, z + 0.05);
    K.box('glass', x - 0.02, FB.deck, dz0, x + 0.02, FB.deck + 2.45, dz1);
  }
  K.box('roof', xa - 0.5, FB.deck + 2.5, dz0 - 0.3, xb + 0.5, FB.deck + 2.62, dz1 + 0.3);
  for (let z = dz0 + 1; z < dz1; z += 3) K.box(glowMat(0xfff4e6, 2, 0xdddddd), (xa + xb) / 2 - 0.3, FB.deck + 2.48, z - 0.1, (xa + xb) / 2 + 0.3, FB.deck + 2.5, z + 0.1);
  // the lift towers: a glazed shaft on a steel frame, the car inside, its doors
  for (const [z0, z1] of [[stairs[0][0], stairs[0][0] + 2.4], [stairs[1][1] - 2.4, stairs[1][1]]]) {
    const [l0, l1] = [Math.min(deckX[1] - d * 0.2, deckX[1] - d * 2.2), Math.max(deckX[1] - d * 0.2, deckX[1] - d * 2.2)];
    for (const x of [l0, l1]) for (const z of [z0, z1]) K.box('paintGrey', x - 0.08, lvl, z - 0.08, x + 0.08, FB.deck + 2.6, z + 0.08);
    K.box('glass', l0, lvl, z0, l1, FB.deck + 2.55, z0 + 0.03);
    K.box('glass', l0, lvl, z1 - 0.03, l1, FB.deck + 2.55, z1);
    K.box('glass', d > 0 ? l0 : l1 - 0.03, lvl, z0, d > 0 ? l0 + 0.03 : l1, FB.deck + 2.55, z1);
    K.box('roof', l0 - 0.15, FB.deck + 2.55, z0 - 0.15, l1 + 0.15, FB.deck + 2.75, z1 + 0.15);
    // (the lift's car down at the platform: glass sides on a steel frame)
    K.box('floor', l0 + 0.25, lvl, z0 + 0.25, l1 - 0.25, lvl + 0.06, z1 - 0.25);
    for (const x of [l0 + 0.25, l1 - 0.25]) for (const z of [z0 + 0.25, z1 - 0.25]) K.box('steel', x - 0.04, lvl, z - 0.04, x + 0.04, lvl + 2.3, z + 0.04);
    K.box('steel', l0 + 0.2, lvl + 2.3, z0 + 0.2, l1 - 0.2, lvl + 2.45, z1 - 0.2);
  }
}

/* ------------------------------------------------------------------ the bridge, the crossing, a train */

function drawBridge(d) {
  const P = RAIL_PLACES.railway;
  const K = new Kit();
  const zc = (TRACK_Z.A + TRACK_Z.B) / 2 - P.origin[2];
  const A = placeTracks('railway').find((t) => t.line === 'A');
  const u0 = RIVER.u0 - 2, u1 = RIVER.u1 + 2;
  const bed = pointAt(A, u0).p[1] - TRACK.railTop;
  const H = 7.6, n = 6;
  // two Warren trusses either side: chords, diagonals, verticals; portals and top bracing over the wires
  for (const s of [-1, 1]) {
    const z = zc + s * 5.6;
    K.box('paintGreen', u0, bed - 0.9, z - 0.35, u1, bed - 0.1, z + 0.35);
    K.box('paintGreen', u0 + 2, bed + H - 0.5, z - 0.3, u1 - 2, bed + H, z + 0.3);
    const w = (u1 - u0) / n;
    for (let k = 0; k < n; k++) {
      const a = u0 + k * w, b = a + w;
      const tA = k === 0 ? u0 + 2 : a, tB = k === n - 1 ? u1 - 2 : b;
      K.beam('paintGreen', [a, bed - 0.5, z], [(tA + tB) / 2, bed + H - 0.25, z], 0.32, 0.36);
      K.beam('paintGreen', [(tA + tB) / 2, bed + H - 0.25, z], [b, bed - 0.5, z], 0.32, 0.36);
      if (k > 0) K.beam('paintGreen', [a, bed - 0.5, z], [a, bed + H - 0.25, z], 0.22, 0.24);
      // (rivets: rows of studs along the chords)
      for (let x = a + 0.3; x < b; x += 0.6) K.box('paintGreen', x - 0.03, bed - 0.55, z + s * 0.36, x + 0.03, bed - 0.45, z + s * 0.39);
    }
  }
  for (let x = u0 + 2; x <= u1 - 2 + 1e-6; x += (u1 - u0 - 4) / 5) {
    K.beam('paintGreen', [x, bed + H - 0.25, zc - 5.6], [x, bed + H - 0.25, zc + 5.6], 0.25, 0.3);
    K.beam('paintGreen', [x, bed - 0.6, zc - 5.6], [x, bed - 0.6, zc + 5.6], 0.3, 0.5);
  }
  for (const x of [u0 + 2, u1 - 2]) for (const s of [-1, 1]) K.beam('paintGreen', [x, bed + H - 1.6, zc + s * 5.6], [x, bed + H - 0.25, zc + s * 4.2], 0.2, 0.25);
  // the walkways outside the trusses (grating), their railings
  for (const s of [-1, 1]) {
    K.box('galv', u0, bed - 0.12, zc + s * 5.95, u1, bed - 0.06, zc + s * 6.8);
    K.tube('galv', [u0, bed + 1.0, zc + s * 6.8], [u1, bed + 1.0, zc + s * 6.8], 0.025, 8);
    for (let x = u0; x <= u1; x += 2) K.tube('galv', [x, bed - 0.06, zc + s * 6.8], [x, bed + 1.0, zc + s * 6.8], 0.02, 6);
  }
  d.group.add(K.build('bridge'));
}

function drawCrossing(d) {
  const P = RAIL_PLACES.railway;
  const K = new Kit();
  const zc = (TRACK_Z.A + TRACK_Z.B) / 2 - P.origin[2];
  const u = CROSSING.u, w2 = CROSSING.width / 2;
  const A = placeTracks('railway').find((t) => t.line === 'A');
  const top = pointAt(A, u).p[1];
  // the panels: rubber between and beside the rails, flush with their tops, over the bed
  for (const z of [TRACK_Z.A - P.origin[2], TRACK_Z.B - P.origin[2]]) {
    K.box('rubber', u - w2, top - 0.2, z - 0.68, u + w2, top - 0.005, z + 0.68);
    for (const s of [-1, 1]) K.box('rubber', u - w2, top - 0.2, z + s * 0.8, u + w2, top - 0.005, z + s * 1.6);
  }
  K.box('concrete', u - w2, top - 0.2, zc - 0.9, u + w2, top - 0.01, zc + 0.9);
  // the half barriers: a cabinet and mast each side, on the right of the road's traffic; the booms
  const sides = [
    { z: zc - 6.2, x: u - w2 - 0.8, dir: 1 }, // (north of the line: stops the southbound, its boom across the west half)
    { z: zc + 6.2, x: u + w2 + 0.8, dir: -1 }, // (south: the northbound, across the east half)
  ];
  const booms = [];
  const lights = [];
  for (const sd of sides) {
    const away = Math.sign(sd.z - zc); // (out from the line: the way its road traffic comes from)
    K.box('yellow', sd.x - 0.35, top - 0.2, sd.z - 0.3, sd.x + 0.35, top + 1.1, sd.z + 0.3);
    const mz = sd.z + away * 0.6;
    K.tube('galv', [sd.x, top - 0.2, mz], [sd.x, top + 3.6, mz], 0.06, 10);
    // the St Andrew's cross on top (white boards edged red), the two lamps on a black board under it, both ways
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      K.boxAt('red', sd.x, top + 3.1, mz, 1.26, 0.26, 0.03, 0, 0, a);
      K.boxAt('white', sd.x, top + 3.1, mz, 1.2, 0.2, 0.05, 0, 0, a);
    }
    K.boxAt('black', sd.x, top + 2.3, mz, 1.0, 0.42, 0.05);
    const pair = [];
    for (const dx of [-0.3, 0.3]) {
      const both = [0, Math.PI].map((ry) => {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), glowMat(0xff2010, 0.05, 0x110000));
        m.position.set(sd.x + dx, top + 2.3, mz + (ry ? -0.03 : 0.03));
        m.rotation.y = ry;
        m.userData.on = glowMat(0xff2010, 5, 0x330000);
        m.userData.off = glowMat(0xff2010, 0.05, 0x110000);
        d.group.add(m);
        return m;
      });
      pair.push(both);
    }
    lights.push(pair);
    // the boom: red and white, pivoted on its cabinet, across half the road (it swings up out of the way)
    const piv = new THREE.Group();
    piv.position.set(sd.x, top + 0.9, sd.z);
    const BK = new Kit();
    const len = CROSSING.width / 2 + 0.6;
    for (let k = 0; k < 6; k++) BK.box(k % 2 ? 'white' : 'red', -0.05, -0.06, k * (len / 6), 0.05, 0.06, (k + 1) * (len / 6));
    BK.box('red', -0.04, -0.3, len - 0.05, 0.04, -0.06, len); // (its skirt's end post)
    const boom = BK.build('boom');
    boom.rotation.y = sd.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    piv.add(boom);
    piv.userData.dir = sd.dir;
    d.group.add(piv);
    booms.push(piv);
  }
  d.group.add(K.build('crossing'));
  let blink = 0;
  d.update = (dt) => {
    const Cs = d.world?.rail?.crossings;
    const down = Math.max(Cs?.['lane-A']?.down ?? 0, Cs?.['lane-B']?.down ?? 0);
    const active = Math.max(Cs?.['lane-A']?.warning ? 1 : 0, Cs?.['lane-B']?.warning ? 1 : 0, down > 0 ? 1 : 0);
    // (up: the boom stands; down: level across the road)
    for (const b of booms) b.rotation.z = (1 - down) * (Math.PI / 2) * b.userData.dir;
    blink += dt ?? 0;
    const on = active ? Math.floor(blink * 1.6) % 2 : -1;
    for (const pair of lights) pair.forEach((both, k) => both.forEach((m) => (m.material = k === on ? m.userData.on : m.userData.off)));
  };
  d.update(0);
}

function drawTrain(d, params) {
  const T = buildTrain(params.cars ?? 3, { doors: params.doors || 'none', lights: true, destination: params.track?.startsWith('A') ? STATIONS.city2.name : STATIONS.city.name });
  // (its files not read yet: drawn once they are)
  if (!T) return void trainFiles().then(() => drawTrain(d, params));
  T.cars.forEach((c, k) => {
    const pose = params.poses[k];
    c.group.position.set(pose.origin[0], pose.origin[1], pose.origin[2]);
    c.group.rotation.set(0, pose.yaw, 0);
  });
  d.group.add(T.group);
  d.train = T;
}

export { TRAIN };
