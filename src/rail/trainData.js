/**
 * The electric multiple unit of the Port city railway as data (no three.js: the simulation, the
 * walk-through and the tests take it from here; render/railTrain.js models it from the same
 * numbers, src/rail/train.js gives both).
 *
 * A unit of 3 (or 4) cars, after a modern regional EMU (a Desiro, a FLIRT): steel-and-glass
 * bodies 20 m long, 2.84 m wide, two pairs of sliding plug doors a side on every car, a cab at
 * each end (the head of the first car, the tail of the last), open gangways between the cars,
 * the pantograph on the middle car's roof, two bogies under each car.
 *
 * Frames:
 *  - a car's own: x along it (+x towards the head of the train), y up from the rails' top, z
 *    across (+z to the right, facing +x); its middle at the origin;
 *  - the train's: the head (the front of car 0's cab) at x = 0, the cars behind it along -x: car
 *    k's middle at x = -(k + 0.5) · TRAIN.pitch.
 *  On a track (src/rail/line.js pointAt): a car's middle at s_head − (k + 0.5) · pitch along it,
 *  turned to the track there (its yaw: atan2(−dir.z, dir.x), as three.js turns about y).
 *
 * Level boarding: the floor is TRAIN.floor (0.8 m) over the rails, which is the platforms' top
 * (src/rail/plan.js: the cities' level, a metre over the ground the tracks lie on, the rails 0.2
 * over it). The doors' sills carry a gap filler a little out over the platform's edge.
 *
 * Walking in it (fully accessible): trainColliders gives every car's walk colliders: boxes in
 * the car's frame (its floor with the gap fillers and the gangway plates, its walls with the
 * door openings, the door leaves (left out while open), the seats, the cab's partition and
 * desk), which sim/walkBodies.js turns into a body the walk-through stands on and is stopped by;
 * trainSeats gives the seats (where one sits, the way one faces) for sim/acts.js.
 */

export const TRAIN = {
  cars: 3,
  length: 20.0, // a car's body
  pitch: 20.5, // coupler to coupler (the gangway between bodies 0.5)
  width: 2.84,
  floor: 0.8, // over the rails' top
  ceiling: 3.0, // the saloon's ceiling, over the rails
  roof: 3.92, // the roof's top
  wall: 0.08, // the body side's thickness
  doors: [-5.2, 5.2], // the doorways' middles along a car, either side
  door: { width: 1.3, height: 2.0 },
  bogies: [-7.0, 7.0],
  wheelBase: 2.5,
  wheel: 0.84,
  cab: 2.4, // the cab's length behind the front
  gangway: { width: 1.1, height: 1.95, plate: 0.25 },
  aisle: 0.76,
  seat: { h: 0.46, depth: 0.5, back: 1.18, width: 0.47, bay: 1.8 },
  gap: 0.14, // the gap filler's reach out of the door's sill
  pantograph: 1, // the car that carries it (the middle of three)
};

const HW = TRAIN.width / 2;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** What car k of n is: its cab ('front': at its +x end; 'back': its −x end), the pantograph, where its middle is in the train. */
export function carOf(k, n = TRAIN.cars) {
  return {
    k,
    cab: n === 1 ? 'both' : k === 0 ? 'front' : k === n - 1 ? 'back' : null,
    pantograph: k === Math.min(n - 1, Math.floor(n / 2)),
    x: r3(-(k + 0.5) * TRAIN.pitch),
  };
}

/** The seat bays of a car (x of each bench's middle, the way it faces: ±1 along x), between its doors and cabs. */
export function seatBays(car) {
  const L = TRAIN.length / 2;
  const cabF = car.cab === 'front' || car.cab === 'both', cabB = car.cab === 'back' || car.cab === 'both';
  const dh = TRAIN.door.width / 2 + 0.55; // (the vestibule round each doorway)
  const [d0, d1] = TRAIN.doors;
  const spans = [
    [-L + (cabB ? TRAIN.cab + 0.1 : 0.35), d0 - dh],
    [d0 + dh, d1 - dh],
    [d1 + dh, L - (cabF ? TRAIN.cab + 0.1 : 0.35)],
  ];
  const benches = [];
  const B = TRAIN.seat.bay;
  for (const [a, b] of spans) {
    const n = Math.floor((b - a) / B);
    if (n < 1) continue;
    const x0 = (a + b) / 2 - (n * B) / 2;
    for (let i = 0; i < n; i++) {
      // a bay: two benches facing each other across it (their backs at its ends)
      const lo = x0 + i * B, hi = lo + B;
      benches.push({ x: r3(lo + TRAIN.seat.depth / 2 + 0.06), face: 1, back: r3(lo) });
      benches.push({ x: r3(hi - TRAIN.seat.depth / 2 - 0.06), face: -1, back: r3(hi) });
    }
  }
  return benches;
}

/** A car's seats: [{ p: [x, y, z] (the cushion's top, its middle), facing: [±1, 0, 0], side, car }]. */
export function carSeats(car) {
  const out = [];
  const zs = [TRAIN.aisle / 2 + TRAIN.seat.width / 2 + 0.02, TRAIN.aisle / 2 + 1.5 * TRAIN.seat.width + 0.04];
  for (const b of seatBays(car))
    for (const s of [-1, 1]) for (const z of zs) out.push({ p: [b.x, r3(TRAIN.floor + TRAIN.seat.h), r3(s * z)], facing: [b.face, 0, 0], side: s < 0 ? 'left' : 'right', car: car.k });
  // the driver's seat in each cab
  for (const end of cabEnds(car)) out.push({ p: [r3(end * (TRAIN.length / 2 - 1.35)), r3(TRAIN.floor + 0.5), -0.45], facing: [end, 0, 0], side: 'cab', car: car.k, driver: true });
  return out;
}

const cabEnds = (car) => (car.cab === 'both' ? [1, -1] : car.cab === 'front' ? [1] : car.cab === 'back' ? [-1] : []);

/**
 * A car's walk colliders: [{ min: [x, y, z], max: [x, y, z], kind, door? }] in its frame.
 * kind: 'floor' (stood on), 'wall', 'door' (its `door`: `${side}${i}`, left out while it is open),
 * 'seat', 'desk', 'partition'.
 */
export function carColliders(car) {
  const L = TRAIN.length / 2, F = TRAIN.floor, C = TRAIN.ceiling, T = TRAIN.wall;
  const out = [];
  const box = (x0, y0, z0, x1, y1, z1, kind, extra) => out.push({ min: [r3(Math.min(x0, x1)), r3(y0), r3(Math.min(z0, z1))], max: [r3(Math.max(x0, x1)), r3(y1), r3(Math.max(z0, z1))], kind, ...extra });
  const cabs = cabEnds(car);
  // the floor; at the gangway ends a plate out over the gap to the next car's
  const gw = TRAIN.gangway;
  const xLo = cabs.includes(-1) ? -L : -L - gw.plate, xHi = cabs.includes(1) ? L : L + gw.plate;
  box(-L, F - 0.25, -HW, L, F, HW, 'floor');
  if (xLo < -L) box(xLo, F - 0.25, -gw.width / 2, -L, F, gw.width / 2, 'floor');
  if (xHi > L) box(L, F - 0.25, -gw.width / 2, xHi, F, gw.width / 2, 'floor');
  // the doorways' sills with their gap fillers, both sides; the walls between the doorways; the leaves
  const dw = TRAIN.door.width / 2;
  for (const [s, side] of [[-1, 'left'], [1, 'right']]) {
    TRAIN.doors.forEach((dx, i) => box(dx - dw, F - 0.25, s * HW, dx + dw, F, s * (HW + TRAIN.gap), 'floor'));
    let x = -L;
    for (const dx of TRAIN.doors) {
      box(x, F, s * (HW - T), dx - dw, C, s * HW, 'wall');
      x = dx + dw;
    }
    box(x, F, s * (HW - T), L, C, s * HW, 'wall');
    TRAIN.doors.forEach((dx, i) => box(dx - dw, F, s * (HW - T), dx + dw, F + TRAIN.door.height, s * HW, 'door', { door: `${side}${i}` }));
  }
  // the ends: a cab's front, or the end wall round the gangway
  for (const e of [-1, 1]) {
    if (cabs.includes(e)) box(e * L, F, -HW, e * (L - 0.3), C, HW, 'wall');
    else {
      box(e * L, F, -HW, e * (L - T), C, -gw.width / 2, 'wall');
      box(e * L, F, gw.width / 2, e * (L - T), C, HW, 'wall');
    }
  }
  // the cabs: the partition behind the driver (its door in line with the aisle, open), the desk, his seat
  for (const e of cabs) {
    const xp = e * (L - TRAIN.cab);
    box(xp, F, -HW, xp + e * 0.06, C, -0.4, 'partition');
    box(xp, F, 0.4, xp + e * 0.06, C, HW, 'partition');
    box(e * (L - 0.3), F, -HW + T, e * (L - 0.95), F + 0.95, HW - T, 'desk');
    box(e * (L - 1.15), F, -0.72, e * (L - 1.6), F + 0.5, -0.18, 'seat');
  }
  // the seats: each bench a cushion (stopping you) and its back
  const S = TRAIN.seat;
  const z0 = TRAIN.aisle / 2, z1 = HW - T;
  for (const b of seatBays(car))
    for (const s of [-1, 1]) {
      box(b.x - S.depth / 2, F, s * z0, b.x + S.depth / 2, F + S.h, s * z1, 'seat');
      box(b.back - 0.06 * b.face, F, s * z0, b.back + 0.06 * b.face, F + S.back, s * z1, 'seat');
    }
  return out;
}

/** Every car's colliders and where its middle is in the train: [{ car, x, colliders, seats }]. */
export function trainColliders(cars = TRAIN.cars) {
  const n = typeof cars === 'number' ? cars : cars.length;
  return Array.from({ length: n }, (_, k) => {
    const car = carOf(k, n);
    return { car: k, x: car.x, cab: car.cab, colliders: carColliders(car), seats: carSeats(car) };
  });
}

/** The doorways of a car in its frame: [{ id, side, x, z }] (z: the sill's outer edge). */
export function carDoors() {
  const out = [];
  for (const [s, side] of [[-1, 'left'], [1, 'right']]) TRAIN.doors.forEach((x, i) => out.push({ id: `${side}${i}`, side, x, z: s * HW }));
  return out;
}

/** A car's pose on a track (src/rail/line.js pointAt at its middle): its origin and yaw. */
export function carPose(at) {
  return { origin: at.p.slice(), yaw: Math.atan2(-at.dir[2], at.dir[0]) };
}
