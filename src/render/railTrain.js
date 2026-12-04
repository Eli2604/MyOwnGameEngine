import * as THREE from 'three';
import { Kit, glowMat, place, textTexture, panel } from './railKit.js';
import { mergeByMaterial, freezeMatrices } from './mergeStatic.js';
import { TRAIN, carOf, seatBays, trainColliders, carDoors } from '../rail/trainData.js';
import { RigPointLight } from './lightRig.js';

/**
 * The Port city railway's electric multiple unit, modelled (src/rail/trainData.js gives its
 * numbers; src/rail/train.js gives this with them):
 *
 *   buildTrain(cars = 3, { doors, destination }) -> {
 *     group,                        a THREE.Group: one child group per car (car k's: cars[k].group)
 *     cars: [{ k, group, x, cab, doors: [{ id, side, i, leaves, open }], light }],
 *     colliders: trainColliders(cars) (per car: its walk boxes and seats, src/rail/trainData.js),
 *     setDoors(side, k),            'left' | 'right' | 'both' | 'none', k open 0..1 (the leaves slide)
 *     setLights(on),                headlights, the saloon's lights
 *   }
 *
 * Each car's group is in the car's own frame (its middle at the origin, x towards the head, y up
 * from the rails' top, +z its right side): put it at the car's pose on the track (trainData.js
 * carPose). Laid out as a train (each car at its x in the train's frame) until moved.
 *
 * A car: a white body with a dark window band and a blue stripe; bodysides with the windows and
 * the doorways cut out; a curved roof with its air-conditioning units (the middle car carries the
 * pantograph, raised to the contact wire); two bogies (frames, wheelsets with their discs, axle
 * boxes, coil and air springs) and the equipment cases between them. The ends: a cab (a sloped
 * windscreen, headlights and tail lights, the destination display, the coupler, the plough) or a
 * gangway (its bellows to the next car). Inside: the floor, the lining, the windows, seats in bays
 * of four (moquette cushions and backs, their shells, headrests, armrests, a table by the window),
 * the vestibules at the doors with their grab poles and the screens between them and the seats,
 * handrails along the luggage racks over the seats, the ceiling's light strips, information
 * screens; in the cab the driver's desk (its screens, the master controller), his seat and the
 * partition behind him with its door. Sliding plug doors, two leaves each, open on a side.
 */

const L = TRAIN.length / 2;
const HW = TRAIN.width / 2;
const F = TRAIN.floor;
const C = TRAIN.ceiling;
const DW = TRAIN.door.width / 2;
const WIN = [F + 0.95, F + 1.95]; // (the window band)

/** The window spans along a car side (between its doorways and its ends). */
function windowSpans(car) {
  const cabF = car.cab === 'front' || car.cab === 'both', cabB = car.cab === 'back' || car.cab === 'both';
  const [d0, d1] = TRAIN.doors;
  const g = DW + 0.32;
  const spans = [[-L + (cabB ? TRAIN.cab + 0.25 : 0.45), d0 - g], [d0 + g, d1 - g], [d1 + g, L - (cabF ? TRAIN.cab + 0.25 : 0.45)]];
  const out = [];
  for (const [a, b] of spans) {
    const n = Math.max(1, Math.round((b - a) / 1.85));
    const w = (b - a) / n;
    for (let i = 0; i < n; i++) out.push([a + i * w + 0.08, a + (i + 1) * w - 0.08]);
  }
  // the cab's side windows
  if (cabF) out.push([L - TRAIN.cab + 0.1, L - 0.75]);
  if (cabB) out.push([-L + 0.75, -L + TRAIN.cab - 0.1]);
  return out;
}

/** A bodyside (x, y) with its windows and doorways cut out. */
function sideShape(car, y0, y1, inset = 0) {
  const s = new THREE.Shape();
  s.moveTo(-L + inset, y0);
  s.lineTo(L - inset, y0);
  s.lineTo(L - inset, y1);
  s.lineTo(-L + inset, y1);
  s.lineTo(-L + inset, y0);
  const hole = (x0, ya, x1, yb) => {
    const p = new THREE.Path();
    p.moveTo(x0, ya);
    p.lineTo(x0, yb);
    p.lineTo(x1, yb);
    p.lineTo(x1, ya);
    p.lineTo(x0, ya);
    s.holes.push(p);
  };
  for (const [a, b] of windowSpans(car)) hole(a, WIN[0], b, WIN[1]);
  for (const dx of TRAIN.doors) hole(dx - DW, Math.max(y0 + 0.01, F), dx + DW, F + TRAIN.door.height);
  return s;
}

/** The matrix putting an (x, y) shape extruded along +z into a car side at z (outer face at |z|). */
const sideAt = (z0) => new THREE.Matrix4().makeTranslation(0, 0, z0);

/** The roof's section (z, y): from the cant rails up over the curve. */
function roofShape(r0 = HW, yc = 3.35, top = TRAIN.roof) {
  const s = new THREE.Shape();
  const N = 10;
  s.moveTo(-r0, yc - 0.02);
  for (let i = 0; i <= N; i++) {
    const a = Math.PI * (i / N);
    const z = -Math.cos(a) * r0;
    const y = yc + Math.sin(a) ** 0.6 * (top - yc);
    s.lineTo(z, y);
  }
  s.lineTo(r0, yc - 0.02);
  s.lineTo(-r0, yc - 0.02);
  return s;
}
/** A (z, y) section extruded along x from x0 to x1. */
function alongX(x0, x1) {
  // (shape x → car −z, shape y → car y, extrusion → car x: a proper rotation)
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)).setPosition(x0, 0, 0);
}

function buildCar(car, o) {
  const K = new Kit();
  const cabF = car.cab === 'front' || car.cab === 'both', cabB = car.cab === 'back' || car.cab === 'both';
  const ends = [];
  if (cabF) ends.push(1);
  if (cabB) ends.push(-1);
  // ---------------------------------------------------------------- the body
  for (const s of [-1, 1]) {
    // the side (white), the window band (dark), the stripe (blue), the skirt
    K.shape('body', sideShape(car, 0.62, 3.36), 0.05, sideAt(s > 0 ? HW - 0.05 : -HW));
    // (each window framed dark: the band round it)
    for (const [a, b] of windowSpans(car)) {
      const z0 = s * (HW - 0.01), z1 = s * (HW + 0.006);
      K.box('band', a - 0.06, WIN[1], z0, b + 0.06, WIN[1] + 0.08, z1);
      K.box('band', a - 0.06, WIN[0] - 0.08, z0, b + 0.06, WIN[0], z1);
      K.box('band', a - 0.06, WIN[0], z0, a, WIN[1], z1);
      K.box('band', b, WIN[0], z0, b + 0.06, WIN[1], z1);
    }
    let x = -L + (cabB ? 0.3 : 0);
    for (const dx of [...TRAIN.doors, L - (cabF ? 0.3 : 0) + DW]) {
      const xe = dx - DW;
      if (xe > x) K.box('stripe', x, F + 0.12, s * (HW + 0.002), xe, F + 0.3, s * (HW + 0.007));
      x = dx + DW;
    }
    K.box('under', -L + 0.2, 0.42, s * (HW - 0.12), L - 0.2, 0.64, s * (HW - 0.06));
    // the windows' glass (flush), the doorways' frames
    for (const [a, b] of windowSpans(car)) K.box('trainGlass', a, WIN[0], s * (HW - 0.035), b, WIN[1], s * (HW - 0.02));
    for (const dx of TRAIN.doors) {
      K.box('band', dx - DW - 0.05, F, s * (HW - 0.06), dx - DW, F + TRAIN.door.height + 0.05, s * (HW + 0.004));
      K.box('band', dx + DW, F, s * (HW - 0.06), dx + DW + 0.05, F + TRAIN.door.height + 0.05, s * (HW + 0.004));
      K.box('band', dx - DW - 0.05, F + TRAIN.door.height, s * (HW - 0.06), dx + DW + 0.05, F + TRAIN.door.height + 0.06, s * (HW + 0.004));
      // the sill (yellow edge), the step light, the passenger buttons (green ringed) either side
      K.box('poleYellow', dx - DW, F - 0.04, s * (HW - 0.08), dx + DW, F + 0.004, s * (HW + TRAIN.gap));
      K.box(glowMat(0xfff2c8, 1.4), dx - DW + 0.1, F - 0.06, s * (HW + 0.004), dx + DW - 0.1, F - 0.03, s * (HW + 0.01));
      for (const bx of [dx - DW - 0.16, dx + DW + 0.16]) {
        K.boxAt(glowMat(0x2cff6a, 1.2), bx, F + 1.05, s * (HW + 0.01), 0.07, 0.07, 0.012);
        K.boxAt(glowMat(0x2cff6a, 1.2), bx, F + 1.05, s * (HW - 0.09), 0.07, 0.07, 0.012);
      }
    }
  }
  // the roof, its air-conditioning units, the gutters
  K.shape('body', roofShape(), 2 * L - 0.02, alongX(-L + 0.01, 0));
  for (const s of [-1, 1]) K.box('band', -L, 3.33, s * (HW - 0.02), L, 3.37, s * (HW + 0.015));
  for (const ax of car.pantograph ? [-6.2, 6.4] : [-4.5, 4.5]) {
    K.box('roof', ax - 1.4, 3.86, -0.85, ax + 1.4, 4.2, 0.85);
    for (let k = -2; k <= 2; k++) K.box('paintDark', ax + k * 0.5 - 0.18, 4.2, -0.6, ax + k * 0.5 + 0.18, 4.215, 0.6);
  }
  if (car.pantograph) pantograph(K, 1.2);
  // ---------------------------------------------------------------- the ends
  for (const e of [-1, 1]) {
    if (ends.includes(e)) cabFront(K, e, o);
    else gangwayEnd(K, e);
  }
  // ---------------------------------------------------------------- under it: the bogies, the equipment
  for (const bx of TRAIN.bogies) bogie(K, bx, car.k === 0 || car.pantograph);
  for (const [a, b] of [[-5.3, -3.0], [-2.6, -0.4], [0.2, 2.8], [3.2, 5.2]]) {
    K.box('under', a, 0.18, -1.05, b, 0.6, 1.05);
    for (let x = a + 0.15; x < b - 0.1; x += 0.22) K.box('paintDark', x, 0.24, -1.07, x + 0.08, 0.54, 1.07);
  }
  // ---------------------------------------------------------------- inside
  interior(K, car, ends, o);
  const g = K.build(`car${car.k}`);
  // (the inside does not throw the sun's shadows: the body does)
  g.traverse((m) => {
    if (m.isMesh && /moquette|lining|trainFloor|pole|shell|console/.test(m.name)) m.castShadow = false;
  });
  // the doors: their leaves (each a mesh group of its own, to slide)
  const doors = [];
  for (const d of carDoors()) {
    const s = d.side === 'left' ? -1 : 1;
    const leaves = [-1, 1].map((k) => {
      const L2 = new Kit();
      const w = DW, hgt = TRAIN.door.height;
      // (the leaf in its own frame: its closing edge at x = 0, it runs away from it along k)
      L2.box('body', 0, 0, -0.02, k * w, hgt, 0.02);
      L2.box('trainGlass', k * 0.1, 0.95, -0.025, k * (w - 0.1), hgt - 0.12, 0.025);
      L2.box('band', k * 0.08, 0.92, -0.026, k * 0.1, hgt - 0.1, 0.026);
      L2.box('band', k * (w - 0.1), 0.92, -0.026, k * (w - 0.08), hgt - 0.1, 0.026);
      L2.box('rubber', -0.012 * k, 0, -0.024, 0.012 * k, hgt, 0.024);
      L2.box('stripe', 0, 0.12, s * 0.021, k * w, 0.3, s * 0.026);
      const lg = L2.build('leaf', { shadow: true });
      lg.position.set(d.x, F, s * (HW - 0.03));
      lg.userData.closed = d.x;
      lg.userData.dir = k;
      lg.userData.out = s;
      g.add(lg);
      return lg;
    });
    doors.push({ id: d.id, side: d.side, i: Number(d.id.slice(-1)), leaves, open: 0 });
  }
  // the doors shut, merged: one draw a material for all the car's leaves (sixteen leaves of five
  // meshes each were ~80 draws a car, twice with the sun's shadow: most of a city's frame's draws
  // with two trains in sight); the leaves themselves drawn only while a door of the car is open
  const shut = new THREE.Group();
  shut.name = 'doors shut';
  for (const d of doors) for (const lf of d.leaves) shut.add(lf.clone());
  g.add(shut);
  mergeByMaterial(shut);
  for (const c of [...shut.children]) if (!c.isMesh && !c.children.length) shut.remove(c);
  freezeMatrices(shut);
  // the saloon's light (a lamp of its own: the cars are lit inside)
  const light = new RigPointLight(0xfff1dc, 2.2, 14, 1.6);
  light.position.set(0, C - 0.15, 0);
  light.castShadow = false;
  g.add(light);
  // the destination display of a cab
  for (const e of ends) {
    const tex = textTexture(o.destination ?? 'Eastgate', { w: 512, h: 96, bg: '#050505', fg: '#ffb22e', font: 'bold 64px Arial, Helvetica, sans-serif' });
    if (tex) {
      const p = panel(tex, 1.2, 0.22, e * (L + 0.005), 3.16, 0, e > 0 ? Math.PI / 2 : -Math.PI / 2, { emissive: 1.4 });
      g.add(p);
    }
  }
  return { group: g, doors, light, shut };
}

/** The pantograph on the roof (its foot at x = 1.2 of the car), raised to the contact wire (5.3 over the rails). */
function pantograph(K, x0) {
  const base = 4.05;
  // the insulators and the base frame
  for (const [dx, dz] of [[-0.7, -0.55], [-0.7, 0.55], [0.7, -0.55], [0.7, 0.55]]) {
    K.tube('insulator', [x0 + dx, 3.88, dz], [x0 + dx, base - 0.05, dz], 0.06, 10);
    for (let k = 0; k < 4; k++) K.tube('insulator', [x0 + dx, 3.9 + k * 0.035, dz], [x0 + dx, 3.915 + k * 0.035, dz], 0.085, 10);
  }
  K.box('galv', x0 - 0.8, base - 0.05, -0.6, x0 + 0.8, base, 0.6);
  // the lower arm (a pair of tubes to the knee), the upper arm to the head, the damper
  const knee = [x0 - 1.15, 4.68, 0];
  const head = [x0 - 0.05, 5.22, 0];
  for (const z of [-0.32, 0.32]) K.tube('galv', [x0 + 0.65, base + 0.05, z], [knee[0], knee[1], z * 0.4], 0.035, 8);
  K.tube('galv', knee, head, 0.03, 8);
  K.tube('galv', [knee[0], knee[1], 0.15], [head[0], head[1], -0.2], 0.018, 6);
  K.tube('paintDark', [x0 + 0.5, base + 0.06, 0], [x0 - 0.4, 4.45, 0], 0.03, 8);
  // the head: two collector strips across, the horns curving down at their ends
  for (const dx of [-0.12, 0.12]) {
    K.box('copper', head[0] + dx - 0.03, 5.27, -0.62, head[0] + dx + 0.03, 5.3, 0.62);
    K.box('galv', head[0] + dx - 0.035, 5.22, -0.62, head[0] + dx + 0.035, 5.27, 0.62);
    for (const s of [-1, 1]) K.tube('galv', [head[0] + dx, 5.27, s * 0.62], [head[0] + dx, 5.12, s * 0.92], 0.02, 6);
  }
  K.box('galv', head[0] - 0.14, 5.2, -0.06, head[0] + 0.14, 5.24, 0.06);
}

/** A cab's front at the car's e end (+1: +x). */
function cabFront(K, e, o) {
  const x = e * L;
  const X = (d) => x - e * d; // (d m in from the front)
  // the lower front (yellow warning panel), its corners rounded by bevelled boxes
  K.box('nose', X(0.0), 0.62, -HW + 0.08, X(0.35), 1.85, HW - 0.08);
  K.box('nose', X(0.05), 0.62, -HW, X(0.35), 1.8, HW);
  // the windscreen: sloped back from the nose to the roof, framed in black
  const ws0 = [X(0.3), 1.85], ws1 = [X(0.85), 3.3];
  const len = Math.hypot(ws1[0] - ws0[0], ws1[1] - ws0[1]);
  const ang = Math.atan2(ws1[1] - ws0[1], Math.abs(ws1[0] - ws0[0]));
  const cx = (ws0[0] + ws1[0]) / 2, cy = (ws0[1] + ws1[1]) / 2;
  const tilt = e * (Math.PI / 2 - ang);
  K.boxAt('trainGlass', cx + e * 0.01, cy, 0, 0.04, len - 0.1, 2 * HW - 0.3, 0, 0, tilt);
  for (const s of [-1, 1]) K.boxAt('band', cx, cy, s * (HW - 0.1), 0.07, len + 0.08, 0.16, 0, 0, tilt);
  K.boxAt('band', cx, cy, 0, 0.07, 0.1, 0.16, 0, 0, tilt);
  for (const [px, py] of [ws0, ws1]) K.box('band', px - 0.05, py - 0.06, -HW + 0.05, px + 0.05, py + 0.06, HW - 0.05);
  // the cab's sides up to the windscreen, the roof's end over it
  for (const s of [-1, 1]) K.box('body', X(0.85), 1.8, s * (HW - 0.05), X(0.3), 3.36, s * HW);
  K.box('body', X(0.85), 3.28, -HW + 0.05, X(0.6), 3.82, HW - 0.05);
  K.box('band', X(0.62), 3.05, -0.75, X(0.6), 3.27, 0.75); // (the destination display's frame)
  // the lamps: headlights (white), tail lights (red), a marker over the windscreen
  for (const s of [-1, 1]) {
    K.boxAt(glowMat(0xfffbe8, o.lights ? 3 : 0.4, 0x222222), X(-0.005), 1.25, s * 0.95, 0.04, 0.12, 0.36);
    K.boxAt(glowMat(0xff2010, o.lights ? 1.5 : 0.25, 0x220000), X(-0.005), 1.25, s * 1.24, 0.04, 0.1, 0.12);
  }
  K.boxAt(glowMat(0xfffbe8, o.lights ? 2 : 0.3, 0x222222), X(0.6), 3.45, 0, 0.04, 0.08, 0.3);
  // the coupler (Scharfenberg head, its cover), the anti-climber, the plough
  K.tube('paintDark', [X(0.1), 0.95, 0], [X(-0.45), 0.95, 0], 0.09, 10);
  K.box('black', X(-0.45), 0.8, -0.18, X(-0.6), 1.1, 0.18);
  K.box('band', X(-0.02), 1.82, -HW + 0.1, X(0.05), 1.88, HW - 0.1);
  K.box('black', X(0.05), 0.12, -1.1, X(0.4), 0.62, 1.1);
  for (let k = -3; k <= 3; k++) K.box('paintDark', X(-0.01), 0.15, k * 0.28 - 0.04, X(0.05), 0.6, k * 0.28 + 0.04);
  // the horns and the wipers
  K.tube('galv', [X(0.95), 3.86, -0.3], [X(0.75), 3.86, -0.3], 0.05, 8, 0.08);
  for (const s of [-0.5, 0.5]) K.boxAt('black', X(0.37), 2.1, s, 0.03, 0.6, 0.03, 0, 0.3 * s, e * (Math.PI / 2 - ang));
}

/** A gangway end at e: the end wall round its opening, the bellows out to the next car's. */
function gangwayEnd(K, e) {
  const x = e * L;
  const gw = TRAIN.gangway;
  const w2 = gw.width / 2, top = F + gw.height;
  // the end wall (body outside) round the opening
  K.box('body', x - e * 0.06, 0.62, -HW, x, 3.36, -w2 - 0.1);
  K.box('body', x - e * 0.06, 0.62, w2 + 0.1, x, 3.36, HW);
  K.box('body', x - e * 0.06, top + 0.1, -w2 - 0.1, x, 3.36, w2 + 0.1);
  K.box('body', x - e * 0.06, 0.62, -w2 - 0.1, x, F - 0.2, w2 + 0.1);
  // the bellows: a ring of folds out to the half-way between the cars
  const out = (TRAIN.pitch - TRAIN.length) / 2;
  for (let k = 0; k < 5; k++) {
    const x0 = x + e * (k * out) / 5, x1 = x + e * ((k + 0.6) * out) / 5;
    const r = k % 2 ? 0.08 : 0.12;
    K.box('bellows', x0, F - 0.25, -w2 - r - 0.05, x1, top + r + 0.05, -w2 - 0.05);
    K.box('bellows', x0, F - 0.25, w2 + 0.05, x1, top + r + 0.05, w2 + r + 0.05);
    K.box('bellows', x0, top + 0.05, -w2 - r, x1, top + r + 0.05, w2 + r);
  }
  // the floor plate over the gap
  K.box('galv', x, F - 0.04, -w2, x + e * (out + 0.02), F, w2);
  // the buffers' and coupler's covers below
  K.box('black', x, 0.7, -0.35, x + e * out * 0.9, 1.1, 0.35);
}

/** A bogie at x (powered: the traction motors). */
function bogie(K, bx, powered) {
  const g = TRAIN.gauge ?? 1.435;
  const rw = TRAIN.wheel / 2;
  // the frame: side frames, transom, the air springs under the body, the dampers
  for (const s of [-1, 1]) {
    K.box('under', bx - 1.55, 0.5, s * 0.95, bx + 1.55, 0.78, s * 1.08);
    K.box('under', bx - 1.7, 0.56, s * 0.97, bx - 1.55, 0.7, s * 1.06);
    K.box('under', bx + 1.55, 0.56, s * 0.97, bx + 1.7, 0.7, s * 1.06);
    K.tube('rubber', [bx, 0.78, s * 1.0], [bx, 0.62 + 0.0, s * 1.0], 0.2, 14, 0.24);
    K.tube('paintDark', [bx - 0.6, 0.62, s * 1.12], [bx - 0.15, 0.9, s * 1.12], 0.035, 8);
  }
  K.box('under', bx - 0.25, 0.5, -0.95, bx + 0.25, 0.72, 0.95);
  // the wheelsets: wheels (their flanges inside), the axle, its boxes and primary springs, the brake discs
  for (const ax of [-TRAIN.wheelBase / 2, TRAIN.wheelBase / 2]) {
    const x = bx + ax;
    for (const s of [-1, 1]) {
      const zw = s * (g / 2 + 0.06);
      K.tube('wheel', [x, rw, zw - 0.065], [x, rw, zw + 0.065], rw, 22);
      K.tube('wheel', [x, rw, s * (g / 2 - 0.02)], [x, rw, s * (g / 2 + 0.005)], rw + 0.03, 22);
      K.tube('paintDark', [x, rw, s * 0.42], [x, rw, s * 0.5], 0.3, 18);
      K.box('under', x - 0.17, rw - 0.13, s * 0.92, x + 0.17, rw + 0.13, s * 1.1);
      K.tube('paintDark', [x, rw + 0.13, s * 1.01], [x, 0.5, s * 1.01], 0.09, 10);
    }
    K.tube('wheel', [x, rw, -g / 2], [x, rw, g / 2], 0.08, 10);
    if (powered) K.box('under', x - (ax > 0 ? 0.75 : -0.15), 0.18, -0.4, x - (ax > 0 ? 0.15 : -0.75), 0.6, 0.4);
  }
}

/** The inside of a car. */
function interior(K, car, cabs, o) {
  const S = TRAIN.seat;
  const T = TRAIN.wall;
  const zi = HW - T; // (the lining's face)
  // the floor (and the aisle's darker runner), the vestibules' yellow-edged mats
  K.box('trainFloor', -L + 0.05, F - 0.06, -zi, L - 0.05, F, zi);
  K.box('rubber', -L + 0.3, F, -TRAIN.aisle / 2 + 0.05, L - 0.3, F + 0.004, TRAIN.aisle / 2 - 0.05);
  for (const dx of TRAIN.doors) K.box('rubber', dx - DW - 0.2, F, -zi, dx + DW + 0.2, F + 0.005, zi);
  // the lining: the sides (cut round the windows and doorways), the ceiling, its light strips
  for (const s of [-1, 1]) K.shape('lining', sideShape(car, F, C, 0.08), 0.02, sideAt(s > 0 ? zi - 0.02 : -zi));
  K.box('lining', -L + 0.05, C, -zi, L - 0.05, C + 0.05, zi);
  for (const s of [-1, 1]) {
    K.box(glowMat(0xfff4e2, 1.6, 0xeeeeee), -L + 0.6, C - 0.02, s * 0.62, L - 0.6, C, s * 0.82);
    K.box('lining', -L + 0.05, C - 0.25, s * (zi - 0.3), L - 0.05, C, s * zi);
  }
  // the seats: each bench two double seats either side of the aisle
  const zs0 = TRAIN.aisle / 2;
  for (const b of seatBays(car)) {
    for (const s of [-1, 1]) {
      const za = s * zs0, zb = s * (zi - 0.04);
      const f = b.face; // (sitting facing +x f)
      const xb = b.back; // (its back's line)
      // the cushion, its shell, the pedestal to the wall
      K.box('moquette', b.x - S.depth / 2 + 0.03, F + S.h - 0.1, za, b.x + S.depth / 2, F + S.h, zb);
      K.box('shell', b.x - S.depth / 2, F + S.h - 0.16, za, b.x + S.depth / 2, F + S.h - 0.1, zb);
      K.box('shell', b.x - 0.1, F, s * (zi - 0.25), b.x + 0.1, F + S.h - 0.16, s * (zi - 0.05));
      // the back: moquette over its shell, tipped back a little; the headrests' covers
      const bx = xb + f * 0.1;
      K.boxAt('moquette', bx, F + (S.h + S.back) / 2, (za + zb) / 2, 0.09, S.back - S.h, Math.abs(zb - za), 0, 0, f * 0.12);
      K.boxAt('shell', bx - f * 0.06, F + (S.h + S.back) / 2, (za + zb) / 2, 0.025, S.back - S.h + 0.04, Math.abs(zb - za) + 0.02, 0, 0, f * 0.12);
      for (const z of [s * (zs0 + S.width / 2 + 0.02), s * (zs0 + 1.5 * S.width + 0.04)]) K.boxAt('white', bx + f * 0.06, F + S.back - 0.1, z, 0.02, 0.18, 0.34, 0, 0, f * 0.12);
      // the armrest on the aisle's side; the grab handle on the back's top corner
      K.box('shell', b.x - 0.2, F + S.h + 0.12, za - s * 0.02, b.x + 0.18, F + S.h + 0.16, za + s * 0.04);
      K.tube('pole', [bx, F + S.back + 0.02, za + s * 0.04], [bx, F + S.back + 0.02, za + s * 0.2], 0.014, 6);
    }
  }
  // the tables by the windows in the bays (between the facing benches)
  const bays = seatBays(car);
  for (let i = 0; i + 1 < bays.length; i += 2) {
    const xm = (bays[i].back + bays[i + 1].back) / 2;
    for (const s of [-1, 1]) {
      K.box('shell', xm - 0.28, F + 0.72, s * (zi - 0.42), xm + 0.28, F + 0.75, s * zi);
      K.box('pole', xm - 0.02, F + 0.4, s * (zi - 0.03), xm + 0.02, F + 0.72, s * zi);
    }
  }
  // the luggage racks over the seats (a glass shelf on brackets, its front rail: a handrail)
  for (const [a, b] of windowSpans(car)) {
    if (cabs.some((e) => e * a > L - TRAIN.cab - 0.01 || e * b > L - TRAIN.cab - 0.01)) continue; // (not in a cab)
    for (const s of [-1, 1]) {
      K.box('trainGlass', a, F + 1.82, s * (zi - 0.38), b, F + 1.84, s * zi);
      K.tube('pole', [a, F + 1.86, s * (zi - 0.4)], [b, F + 1.86, s * (zi - 0.4)], 0.016, 8);
      for (let x = a + 0.1; x < b; x += 0.9) K.box('pole', x - 0.01, F + 1.78, s * (zi - 0.38), x + 0.01, F + 1.86, s * zi);
    }
  }
  // the vestibules: grab poles (yellow) from floor to ceiling, a handrail across the ceiling,
  // glass screens between them and the seats, an information screen over the aisle
  for (const dx of TRAIN.doors) {
    for (const sx of [-1, 1])
      for (const s of [-1, 1]) {
        K.tube('poleYellow', [dx + sx * (DW + 0.55), F, s * 0.62], [dx + sx * (DW + 0.55), C, s * 0.62], 0.018, 10);
        K.box('trainGlass', dx + sx * (DW + 0.6) - 0.01, F + 0.15, s * (zs0 + 0.04), dx + sx * (DW + 0.6) + 0.01, F + 1.75, s * (zi - 0.02));
        K.box('pole', dx + sx * (DW + 0.6) - 0.025, F + 0.15, s * (zs0 + 0.02), dx + sx * (DW + 0.6) + 0.025, F + 1.78, s * (zs0 + 0.06));
      }
    K.tube('pole', [dx - DW - 0.5, C - 0.18, 0], [dx + DW + 0.5, C - 0.18, 0], 0.016, 8);
    for (const sx of [-1, 1]) K.tube('pole', [dx + sx * 0.3, C - 0.18, 0], [dx + sx * 0.3, C, 0], 0.01, 6);
    K.box('console', dx - 0.35, C - 0.32, -0.04, dx + 0.35, C - 0.12, 0.04);
    for (const s of [-1, 1]) K.box(glowMat(0x1f6dff, 1.1, 0x000000), dx - 0.32, C - 0.3, s * 0.041, dx + 0.32, C - 0.14, s * 0.045);
  }
  // the gangways' openings: their frames inside
  for (const e of [-1, 1]) {
    if (cabs.includes(e)) continue;
    const x = e * (L - 0.07);
    const w2 = TRAIN.gangway.width / 2;
    K.box('pole', x - 0.02, F, -w2 - 0.06, x + 0.02, F + TRAIN.gangway.height + 0.05, -w2);
    K.box('pole', x - 0.02, F, w2, x + 0.02, F + TRAIN.gangway.height + 0.05, w2 + 0.06);
    K.box('lining', x - e * 0.01, F + TRAIN.gangway.height, -w2 - 0.06, x + e * 0.01, C, w2 + 0.06);
  }
  // the cabs: the partition (its doorway in line with the aisle), the desk, the driver's seat
  for (const e of cabs) {
    const xp = e * (L - TRAIN.cab);
    K.box('lining', xp, F, -zi, xp + e * 0.06, C, -0.4);
    K.box('lining', xp, F, 0.4, xp + e * 0.06, C, zi);
    K.box('lining', xp, F + 2.0, -0.4, xp + e * 0.06, C, 0.4);
    K.box('pole', xp - 0.03, F, -0.42, xp + 0.03, F + 2.0, -0.38);
    K.box('pole', xp - 0.03, F, 0.38, xp + 0.03, F + 2.0, 0.42);
    // the desk: a console across the front, its sloped top with the screens and the controls
    const x0 = e * (L - 0.95), x1 = e * (L - 0.3);
    K.box('console', x0, F, -zi + 0.05, x1, F + 0.82, zi - 0.05);
    K.boxAt('console', (x0 + x1) / 2, F + 0.9, -0.1, Math.abs(x1 - x0), 0.08, 1.9, 0, 0, e * -0.25);
    for (const [z, col] of [[-0.75, 0x2dd36f], [-0.3, 0x2a8cff], [0.25, 0x2a8cff], [0.85, 0xffb030]]) K.boxAt(glowMat(col, 1.5, 0x050505), e * (L - 0.75), F + 1.0, z, 0.02, 0.2, 0.3, 0, 0, e * 0.45);
    K.tube('black', [e * (L - 0.85), F + 0.92, -0.45], [e * (L - 0.75), F + 1.12, -0.45], 0.02, 8);
    K.boxAt('red', e * (L - 0.75), F + 1.14, -0.45, 0.06, 0.05, 0.08);
    for (let k = 0; k < 8; k++) K.boxAt(glowMat([0x30ff60, 0xffd040, 0xff4030, 0xffffff][k % 4], 0.8, 0x050505), e * (L - 0.55), F + 0.93, -0.9 + k * 0.24, 0.04, 0.02, 0.05);
    // the seat: on its pedestal, high-backed, armrests
    const xs = e * (L - 1.38);
    K.tube('paintDark', [xs, F, -0.45], [xs, F + 0.35, -0.45], 0.05, 10);
    K.box('moquetteCab', xs - 0.25, F + 0.38, -0.72, xs + 0.25, F + 0.5, -0.18);
    K.boxAt('moquetteCab', xs - e * 0.25, F + 0.95, -0.45, 0.1, 0.9, 0.5, 0, 0, e * 0.15);
    for (const z of [-0.74, -0.16]) K.box('console', xs - 0.2, F + 0.68, z - 0.03, xs + 0.15, F + 0.72, z + 0.03);
    // the sun blind, the cab's ceiling lamp
    K.box('glassDark', e * (L - 0.95), F + 2.1, -zi + 0.1, e * (L - 0.9), F + 2.4, zi - 0.1);
    K.boxAt(glowMat(0xfff0d0, 0.8, 0xcccccc), e * (L - 1.4), C - 0.01, 0, 0.3, 0.02, 0.3);
  }
}

/**
 * The train: cars (a number, 2–4), its doors open or closed, its destination. Each car's group in
 * its own frame, laid out along the train's −x from its head at 0.
 */
export function buildTrain(cars = TRAIN.cars, o = {}) {
  const n = typeof cars === 'number' ? cars : cars.length;
  const group = new THREE.Group();
  group.name = 'train';
  const list = [];
  for (let k = 0; k < n; k++) {
    const car = carOf(k, n);
    const built = buildCar(car, o);
    built.group.position.x = car.x;
    group.add(built.group);
    list.push({ k, x: car.x, cab: car.cab, group: built.group, doors: built.doors, light: built.light, shut: built.shut });
  }
  const T = {
    group,
    cars: list,
    colliders: trainColliders(n),
    setDoors(side = 'none', k = 1) {
      for (const c of list) {
        let open = false;
        for (const d of c.doors) {
          const on = side === 'both' || side === d.side ? k : 0;
          d.open = on;
          for (const lf of d.leaves) {
            // (plug doors: out a little first, then along the side)
            lf.position.x = lf.userData.closed + lf.userData.dir * Math.max(0, on * 1.15 - 0.15) * DW * 1.02;
            lf.position.z = lf.userData.out * (HW - 0.03 + Math.min(1, on * 6) * 0.06);
          }
          open ||= on > 0;
        }
        // (all shut: the merged leaves; else each leaf, sliding)
        c.shut.visible = !open;
        for (const d of c.doors) for (const lf of d.leaves) lf.visible = open;
      }
    },
    setLights(on) {
      for (const c of list) c.light.visible = !!on;
    },
  };
  T.setDoors(o.doors ?? 'none', 1);
  return T;
}
