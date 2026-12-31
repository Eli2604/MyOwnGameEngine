import { tankSpec, makeTank, stepTank } from './tankDynamics.js';
import { landCarried } from './areas.js';
import { POD } from './launchers.js';
import { vehicleRam, ramFace, landRam } from './vehicleForces.js';
import { tankCrush, hullGives } from './tankCrush.js';
import { driveTo } from '../ai/carDriver.js';
import { suvImpact, stepSuvParts, stepCarParts, wreckInput } from './suvParts.js';
import { suvSpec, makeSuv, stepSuv } from './suvDynamics.js';
import { bikeSpec, makeBike, stepBike, bikeSeats, bikeKind, riderAnim, bikeToWorld, bikeFrame, stepRiders } from './bikeDynamics.js';
import { mayDrive, canVault, startVault, stepVault } from '../ai/riding.js';
import { MATERIALS, MAT } from './materials.js';
import { F_BROKEN } from './world.js';
import { rampedAt, terraceRamp, GROUND_RAMP } from './groundRamp.js';
import { carSpec, makeCar, subStep, carRot, carToWorld, setMode, startEngine, stopEngine, sfx, massOf, hasEnergy, wheelPhase, CAR_SUBSTEP } from './carPhysics.js';
import { FRESH, crushCells } from './batteries.js';
import { FAILURE, isSheet } from './failure.js';
import { captureBody, stampBody, bodyLeft, regionState, bodyBurning, bodyPose, ownerCells } from './carBody.js';
import { splitTurret, stampTurret, turretMoved } from './tankTurret.js';
import { DASH } from './carPhysics.js';
import { cabSeat } from './carShape.js';
import { hatchOpen, hatchPoint, commanderSeat } from '../ai/tankCrew.js';
import { dragAir } from './bodyAir.js';
import { impact } from './impact.js';
import { stepDriver } from '../ai/carDriver.js';
import { stepTyres, tyreDriver, mendTyre } from './tyres.js';
import { wheelContact, groundDrag, groundWork, groundTop } from './groundContact.js';
import { windAtCar } from './carWind.js';
import { isCore, stepVehicles } from '../physics/vehicleCore.js';
import { peopleNear, shoved } from '../physics/peopleCore.js';
import { carCoreWorld, attachCar, prepareCar, syncCar, pushCarVelocity, takeImpacts, carBodyMoving } from '../physics/carCore.js';

/**
 * Cars in the world: every object of type 'car' (library/models/car.json: the street's cars, the military
 * base's jeep and trucks) is a vehicle you can drive (player/carDrive.js), an AI can drive
 * (ai/carDriver.js driveTo; a squad's: ai/vehicles.js) and that burns as it goes.
 *
 *   initCars(world)        world.cars: one per car object (its voxels' owner, where it was built)
 *   stepCars(sim, dt)      each frame (sim/simulation.js motionStep): the drivers, the dynamics
 *                          (sim/carPhysics.js) on the ground of the voxels, what they hit, the
 *                          engine's and the tank's state from the voxels, the voxels moved
 *   carNear(w, p)          the car whose driver's door is within reach of p
 *   boardCar(c, m, i), leaveCar(c, m), driverOf(c)   seats (their weight in the car)
 *   carUsable(c)           fit to drive: not wrecked, not burning, the engine whole, fuel in it
 *
 * The voxels: a car stays the voxels it was built of until it first moves (or someone gets in);
 * then they become its body (sim/carBody.js: a moving body, sim/movingBody.js, as a boat's) and
 * are put back into the grid wherever it goes (its tank sealed as it turns, a panel burnt loose
 * falling off, its cabin's air with it, the air round it dragged along: sim/bodyAir.js), so
 * its fire, its heat and what has burnt away go with it. On the move its voxels are hidden and
 * render/cars.js draws it (wheels turning and steering, the body on its springs); at rest they
 * are drawn as they are.
 *
 * What it drives on: the height under each wheel is the top of the voxels there (scanned down from
 * a kerb's height over the car: a wall is not climbed; where the grid is coarse (h > 0.2 m), the
 * steps of the voxel slopes are smoothed into ramps), the grip from the surface's material (MU).
 * What it hits: solid voxels in the way of its body above its ground clearance (stopped, an
 * impact: sim/impact.js crushes what it hits and makes the sound, the car takes damage), the other
 * cars (boxes: momentum along the normal), people (knocked down and hurt at speed: impact;
 * slowly: it stops for them). The engine dies when its bay has burnt (its voxels gone, charred or
 * hot) or the car is wrecked; the fuel left is what its tank's petrol voxels still hold.
 *
 * An EV's or a hybrid's battery pack (sim/batteries.js): its cells are its 'battery' region; the
 * charge it has is no more than its cells not yet gone (thermal runaway); an EV whose pack has
 * mostly gone is dead. A crash crushes the cells near where it hits (crushCells: hard enough,
 * they short and go into runaway).
 *
 * On the rigid-body core (the default: physics/carCore.js) each car is a chassis body on springs in
 * the world's car world: what it hits (voxels, other cars) is a contact whose impact comes back
 * here (hitSomething, carsCollided); people stay this layer's (collidePeople). c.physics = 'legacy'
 * puts a car back on the planar model above.
 *
 * The people in it (placeAboard): the driver at the wheel (the clip 'carDrive', its phase the
 * steering wheel's angle: operator/rig.js carClipPose), the others seated ('carSit').
 *
 * Two wheels (kind 'motorcycle' / 'bicycle', library/models/motorcycle.json): their own dynamics (the lean,
 * the foot down, wheelies and jumps: sim/bikeDynamics.js), the rider astride (operator/rig.js
 * bikeClipPose). A man takes a drive seat only if he has learnt to drive it (ai/riding.js mayDrive).
 */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Grip (μ) of a surface's material. */
export const MU = { concrete: 1, stone: 0.95, ashlar: 0.95, basalt: 0.9, bedrock: 0.85, brick: 0.85, tiles: 0.7, steel: 0.6, aluminium: 0.6, wood: 0.7, soil: 0.68, grass: 0.55, mud: 0.35, tephra: 0.6, ash: 0.5, sandstone: 0.85, ice: 0.1, water: 0.3 };
/** Hard surfaces that count as road (ai/carDriver.js prefers them). */
export const ROAD = new Set(['concrete', 'stone', 'ashlar', 'brick', 'tiles', 'basalt']);
/** What a car drives through (a body does not stop on it; the wheels do not stand on tree crowns). */
const SOFT = new Set(['grass', 'leaves', 'needles', 'twigs', 'water', 'snow']);
const NOT_GROUND = new Set(['leaves', 'needles', 'twigs', 'water']);
const isName = (set) => Uint8Array.from(MATERIALS, (m) => (set.has(m.name) ? 1 : 0));
const SOFT_M = isName(SOFT);
const NOT_GROUND_M = isName(NOT_GROUND);
const ROAD_M = isName(ROAD);
const MU_M = Float32Array.from(MATERIALS, (m) => MU[m.name] ?? 0.8);
const GRASS = MATERIALS.findIndex((m) => m.name === 'grass');

/* ------------------------------------------------------------------ the cars */

/** A car's seats (its own frame): the driver front left, a passenger, two in the back. */
export function carSeats(S) {
  const cx1 = 0.2 * S.L, cx0 = -0.3 * S.L, z = Math.max(0.3, S.W * 0.24);
  // (the cushion's top: library/models/car.json's, low enough for a seated man's head under its roof; the SUV's higher, its roof too)
  const y = S.dyn === 'multibody' ? 0.6 : 0.48;
  // (the front seats far enough back for a seated man's feet in the footwell, under the dashboard and
  // short of the firewall: library/models/car.json; the SUV's cabin is its own; a van's and a truck's in its cab, seen
  // through its windscreen: sim/carShape.js cabSeat)
  const cab = S.dyn === 'multibody' || S.dyn === 'tracked' ? null : cabSeat(S, DASH.seatBack);
  const fx = S.dyn === 'multibody' ? cx1 - 0.75 : cab ? cab.x : cx1 - DASH.seatBack;
  const fy = cab ? cab.y : y;
  return [
    { role: 'driver', label: 'Driver', at: [fx, fy, -z], drive: true, who: null },
    { role: 'passenger', label: 'Front passenger', at: [fx, fy, z], drive: false, who: null },
    { role: 'passenger', label: 'Rear left', at: [cx0 + 0.45, y, -z], drive: false, who: null },
    { role: 'passenger', label: 'Rear right', at: [cx0 + 0.45, y, z], drive: false, who: null },
  ];
}

/** A car of the world (or of a test: no world): its dynamics, seats, the voxels it is made of (owner). */
export function newCar(params = {}, { x = 0, y = 0, z = 0, yaw = 0, owner = -1, id, suv = false, kind = null } = {}) {
  // (the luxury SUV: its own dynamics, per wheel: sim/suvDynamics.js; library/models/suv.json. A tank: its
  // tracks, sim/tankDynamics.js; a rocket truck: a 6×6 truck with its launcher pod, sim/launchers.js)
  const tank = kind === 'tank', rocket = kind === 'rocketTruck';
  // (two wheels: sim/bikeDynamics.js; the model's own kind param says which)
  const bike = kind === 'motorcycle' || kind === 'bicycle' ? bikeKind(kind === 'bicycle' ? 'bicycle' : params.kind) : null;
  const spec = bike ? bikeSpec(bike, params) : suv ? suvSpec(params) : tank ? tankSpec(params) : rocket ? carSpec({ ...params, length: 7.0, width: 2.4, height: 2.6, heavy: true }) : carSpec(params);
  const c = bike ? makeBike(spec, { x, y, z, yaw }) : suv ? makeSuv(spec, { x, y, z, yaw }) : tank ? makeTank(spec, { x, y, z, yaw }) : makeCar(spec, { x, y, z, yaw });
  if (rocket) c.rl = { pod: 0, el: 0, rockets: POD.rockets, ripple: false, next: 0, every: params.fireEvery ?? 0 };
  // (firing by itself: at a point in its own frame, ahead and across)
  const aimAt = (cc, ax, az) => [cc.x0 + Math.cos(yaw) * az + Math.sin(yaw) * ax, y, cc.z0 - Math.sin(yaw) * az + Math.cos(yaw) * ax];
  if (c.rl) c.rl.target = (cc) => aimAt(cc, params.fireAtX ?? 0, params.fireAtZ ?? 150);
  if (c.td) {
    c.td.every = params.fireEvery ?? 0;
    c.td.target = (cc) => aimAt(cc, params.fireAtX ?? 0, params.fireAtZ ?? 60);
    // (its rounds in turn: sim/tankGun.js ROUNDS)
    c.td.ammo = String(params.ammo ?? 'he').toLowerCase().split(/[^a-z]+/).filter((k) => k === 'he' || k === 'apfsds');
    if (!c.td.ammo.length) c.td.ammo = ['he'];
  }
  c.x0 = x;
  c.z0 = z;
  // (its cargo: params.cargo kg on board, as its load)
  if (params.cargo > 0 && !bike) c.load = (c.load ?? 0) + params.cargo;
  // a lap to drive round (params.lap: [x, z, speed, 'ram' | 'drift' …] from where it stands, turned with it)
  if (Array.isArray(params.lap) && params.lap.length) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    c.lap = { i: 0, points: params.lap.map(([lx, lz, speed = 10, ...f]) => ({ x: x + lx * cy + lz * sy, z: z - lx * sy + lz * cy, speed, direct: f.includes('ram'), drift: f.includes('drift'), radius: f.includes('ram') ? 2 : 5 })) };
  }
  return Object.assign(c, {
    isCar: true, kind: 'car', type: 'car', id: id ?? `car-${owner}`, owner, params: bike ? { ...params, belts: 'off' } : { ...params },
    label: bike ?? (suv ? 'Luxury SUV' : tank ? 'tank' : rocket ? 'rocket launcher truck' : spec.heavy ? (spec.L >= 5 ? 'truck' : 'jeep') : 'car'),
    seats: bike ? bikeSeats(spec) : carSeats(spec), body: null, drive: null, player: false, burning: false, wrecked: false,
    cruise: bike === 'bicycle' ? 6 : bike ? 12 : spec.heavy ? 11 : 13,
  });
}

/** The object types that are vehicles of world.cars. */
export const VEHICLE_TYPES = ['car', 'suv', 'tank', 'rocketTruck', 'motorcycle'];

/** world.cars from its car objects (once). */
export function initCars(w) {
  if (w.cars) return w.cars;
  w.cars = [];
  (w.objectTree ?? []).forEach((e, k) => {
    if (!VEHICLE_TYPES.includes(e?.rec?.type)) return;
    const o = w.origins?.[k] ?? [e.rec.x ?? 0, w.h, e.rec.z ?? 0];
    const c = newCar(e.rec.params ?? {}, { x: o[0], y: o[1], z: o[2], yaw: ((e.rec.rotation ?? 0) * Math.PI) / 180, owner: k, suv: e.rec.type === 'suv', kind: e.rec.type });
    c.obj = e.rec; // (its scene object: its object file's lamp schedules, models/pieceLightWorld.js)
    w.cars.push(c);
  });
  w.carOwners = new Set(w.cars.map((c) => c.owner));
  for (const c of w.cars) c.world = w;
  return w.cars;
}

/** Its voxels become its body (the first time it moves or someone gets in). */
export function ensureBody(w, c) {
  if (c.body || !w || c.owner < 0 || !w.mat) return c.body;
  const S = c.spec, h = w.h;
  // (a tank: its turret and gun their own bodies that turn, the hull the rest: sim/tankTurret.js)
  const cells = S.tracked && c.td ? splitTurret(w, c, ownerCells(w, c.owner)) : null;
  c.body = captureBody(w, c.owner, [c.x, c.y, c.z], c.yaw, {
    cells,
    region: (l, k, B) => (B.state.vesselTag[k] < 0 ? 'fuel' : B.state.mat[k] === MAT.liion ? 'battery' : l[0] > 0.2 * S.L + h * 0.5 && l[1] < 0.95 && Math.abs(l[2]) < S.W / 2 - h * 0.6 ? 'engine' : 'body'),
  });
  c.fuel0 = regionState(c.body, 'fuel').n;
  checkState(w, c);
  return c.body;
}

/** The engine's, the tank's and the body's state from its voxels. */
export function checkState(w, c) {
  const B = c.body;
  if (!B) return;
  const eng = regionState(B, 'engine', 450);
  const left = bodyLeft(B);
  c.burning = bodyBurning(B);
  c.engineState = eng;
  c.wrecked = c.damage >= 1 || left < 0.55;
  const burnt = eng.n > 0 && (eng.alive < 0.5 * eng.n || eng.char > 0.55 || eng.hot > 0.5);
  if ((burnt || c.wrecked) && !c.dead) {
    c.dead = true;
    stopEngine(c, c.wrecked ? 'wrecked' : 'the engine has burnt');
    c.why = c.wrecked ? 'wrecked' : 'the engine has burnt';
  }
  if (c.fuel0) {
    const tank = regionState(B, 'fuel');
    c.fuel = Math.min(c.fuel, c.spec.tank * (tank.alive / c.fuel0));
  }
  // the pack: its charge no more than its cells still fresh (not gone in runaway, not lost)
  if (c.spec.battery) {
    let n = 0, fresh = 0;
    for (let k = 0; k < B.n; k++) {
      if (B.region?.[k] !== 'battery') continue;
      n++;
      if (B.s.mat[k] !== 0 && B.s.fuel[k] >= FRESH) fresh++; // (still there: movingBody alive())
    }
    if (n) {
      c.packLeft = fresh / n;
      c.soc = Math.min(c.soc, c.packLeft);
      if (c.spec.powertrain === 'electric' && c.packLeft < 0.5 && !c.dead) {
        c.dead = true;
        stopEngine(c, 'the battery has burnt');
        c.why = 'the battery has burnt';
      }
    }
  }
}

export const carUsable = (c) => !c.dead && !c.wrecked && c.damage < 1 && !c.burning && hasEnergy(c) && (c.spec.battery || c.fuel > 0.05);
export const driverOf = (c) => c.seats.find((s) => s.drive)?.who ?? null;

/** Into seat i (or the first free one; the drive seat first for i = 'drive'): the seat index, or -1. */
export function boardCar(c, m, i = null) {
  if (c.seats.some((s) => s.who === m)) return c.seats.findIndex((s) => s.who === m);
  const k = i === 'drive' ? c.seats.findIndex((s) => s.drive && !s.who) : i ?? c.seats.findIndex((s) => !s.who);
  if (k < 0 || !c.seats[k] || c.seats[k].who) return -1;
  if (c.seats[k].drive && !mayDrive(m, c)) return -1; // (he has not learnt to drive it: ai/riding.js)
  c.seats[k].who = m;
  c.load += m.mass ?? 85;
  if (c.bk) {
    c.bk.settled = false;
    c.bk.stand = false;
    m.onBike = c;
  }
  if (c.world) ensureBody(c.world, c);
  return k;
}
export function leaveCar(c, m) {
  const s = c.seats.find((q) => q.who === m);
  if (!s) return;
  s.who = null;
  c.load = Math.max(0, c.load - (m.mass ?? 85));
  if (m.anim === 'carDrive' || m.anim === 'carSit') m.animPhase = null; // (his clip no longer held at the wheel's angle)
  if (c.bk) {
    // (off a bike: upright again; stopped, he puts it on its stand)
    c.bk.settled = false;
    if (Math.abs(c.u) < 1) c.bk.stand = true;
    m.onBike = null;
    m.frame = null;
    if (m.aboard === c.id) m.aboard = null;
    if (/^bike/.test(m.anim ?? '')) m.animPhase = null;
  }
}

/** The car whose driver's door is within r of p (and at its height): or null. */
export function carNear(w, p, r = 2.2) {
  let best = null, bd = r;
  for (const c of w.cars ?? initCars(w)) {
    const d0 = carToWorld(c, [c.seats[0].at[0], 0, -(c.spec.W / 2 + 0.5)]);
    const d1 = carToWorld(c, [c.seats[0].at[0], 0, c.spec.W / 2 + 0.5]);
    for (const d of [d0, d1]) {
      const dd = Math.hypot(d[0] - p[0], d[2] - p[2]);
      if (dd < bd && Math.abs(c.y - p[1]) < 2.2) {
        bd = dd;
        best = c;
      }
    }
  }
  return best;
}

/* ------------------------------------------------------------------ the ground and what is in the way */

/** Is voxel i in the way of a car's body (not one of the cars, not grass or water)? */
function hard(w, i) {
  const m = w.mat[i];
  if (!m || SOFT_M[m]) return false;
  // (a broken sheet's piece lying about, a flake of plasterboard, a splinter of board, a shard: driven over, not a
  // wall: a punched plasterboard's pieces landed ahead stopped the car through it, FEAT-363)
  if (w.flags[i] & F_BROKEN && isSheet(w, i)) return false;
  return !w.carOwners?.has(w.owner[i]);
}

/** The ground's top at (x, z) at or below yFrom (scanned down ≤ 8 m): { y, mu, road, material } or null. */
export function voxelGround(w, x, z, yFrom) {
  // (sim/groundContact.js groundTop: sim/ground.js as a wheel sees it; what lies on a vehicle (debris
  // on a tank's deck, bricks on a car's roof) is not ground: a tank driving through a falling house
  // climbed the bricks lying on its own hull, up to 9 m; rubble, F_BROKEN, is: a tank climbs a heap of it)
  const g = groundTop(w, x, z, yFrom, null, false);
  if (!g) return null;
  const m = w.mat[g.i];
  return { y: g.y, mu: MU_M[m], road: !!ROAD_M[m], material: g.material, i: g.i, rubble: g.rubble };
}

/**
 * The ground smoothed where the grid is coarse: the voxel steps of a slope as a ramp. On the ground
 * the drawing lays as a ramp (sim/groundRamp.js: earth, sand, grass; a terrain's paving and asphalt)
 * a cell's height is its top on the ramp of its terrace, from edge to edge, as it is drawn
 * (render/mesher.js: a road up a hill of 0.25 m voxels with a step every 1.5 m is driven as the
 * slope it is drawn as, not as its steps: FEAT-48). Elsewhere, and there where no terrace's edges
 * are near, it is the mean of the columns round it (5 × 5) that are part of the same slope (no
 * steeper than ~60 % from it: a hill's terraces of one voxel every few metres; not a wall, a kerb of
 * two voxels, a ledge), so a hill of 0.5 m voxels is driven as the slope it is (from rest too)
 * rather than as steps of 0.5 m; the heights are cached per column (w._groundSmooth, cleared when
 * the world's shape changes). Between the cells' centres, bilinear.
 */
export function smoothGround(w, x, z, yFrom) {
  const g0 = voxelGround(w, x, z, yFrom);
  const h = w.h;
  if (!g0 || h <= 0.2) return g0;
  const fx = x / h - 0.5, fz = z / h - 0.5;
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const q = [];
  for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const g = voxelGround(w, (ix + a + 0.5) * h, (iz + b + 0.5) * h, yFrom);
    if (!g || Math.abs(g.y - g0.y) > h * 1.05) return g0;
    q.push(rampedAt(w, g.i) ? rampHeight(w, ix + a, iz + b, g.y) : terraced(w, ix + a, iz + b, g.y));
  }
  const y = (q[0] * (1 - tx) + q[1] * tx) * (1 - tz) + (q[2] * (1 - tx) + q[3] * tx) * tz;
  return { ...g0, y };
}
/** The world's cache of smoothed heights (cleared when its shape changes). */
function smoothCache(w) {
  if (w._groundSmoothV !== w.geomVersion) {
    w._groundSmooth = new Map();
    w._groundSmoothV = w.geomVersion;
  }
  if (w._groundSmooth.size > 400000) w._groundSmooth.clear();
  return w._groundSmooth;
}
/**
 * Column (cx, cz)'s height (its ramped ground's top at y0) on the ramp of its terrace (sim/groundRamp.js
 * terraceRamp over the columns' tops of ramped ground near y0, as render/mesher.js draws it); with no
 * terrace's edges near, terraced.
 */
function rampHeight(w, cx, cz, y0) {
  const C = smoothCache(w), h = w.h;
  const yc = Math.round(y0 / h);
  const key = -1 - ((cx + 1) + (cz + 1) * 70000 + yc * 4.9e9);
  const got = C.get(key);
  if (got !== undefined) return got;
  // (a column's top in voxels, near the level: of ramped ground, else none)
  const top = (x, z) => {
    const k = -1e15 - ((x + 1) + (z + 1) * 70000 + yc * 4.9e9);
    let t = C.get(k);
    if (t !== undefined) return t;
    const g = voxelGround(w, (x + 0.5) * h, (z + 0.5) * h, (yc + 2.5) * h);
    t = g && g.i >= 0 && rampedAt(w, g.i) ? Math.round(g.y / h) : NaN;
    C.set(k, t);
    return t;
  };
  const o = terraceRamp(top, cx, cz, GROUND_RAMP);
  const v = o === o ? (top(cx, cz) + o) * h : terraced(w, cx, cz, y0);
  C.set(key, v);
  return v;
}
/** Column (cx, cz)'s height smoothed over the slope it is on (its own ground top at y0). */
function terraced(w, cx, cz, y0) {
  smoothCache(w);
  const h = w.h;
  const key = (cx + 1) + (cz + 1) * 70000 + Math.round(y0 / h) * 4.9e9;
  const got = w._groundSmooth.get(key);
  if (got !== undefined) return got;
  let s = 0, n = 0;
  for (let b = -2; b <= 2; b++)
    for (let a = -2; a <= 2; a++) {
      const g = a || b ? voxelGround(w, (cx + a + 0.5) * h, (cz + b + 0.5) * h, y0 + 1.6) : { y: y0 };
      if (!g || Math.abs(g.y - y0) > 0.6 * h * Math.max(Math.abs(a), Math.abs(b)) + h * 1.05) continue;
      s += g.y;
      n++;
    }
  const v = n ? s / n : y0;
  w._groundSmooth.set(key, v);
  return v;
}

/** Anything hard in the column at (x, z) between ya and yb (or outside the world)? Its material, or null. (gives(w, i): what is not hard to this one: a tank's, what it crushes) */
export function hardIn(w, x, z, ya, yb, gives = null) {
  const h = w.h;
  const cx = Math.floor(x / h), cz = Math.floor(z / h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) {
    // (past an open edge the next area of the world: main.js areaBeyond; PLAN3 FS)
    const B = w.beyond?.(x, z);
    const S = B?.world?.size;
    return S ? hardIn(B.world, Math.min(Math.max(x - B.d[0], 0), S[0] - 1e-3), Math.min(Math.max(z - B.d[2], 0), S[2] - 1e-3), ya - B.d[1], yb - B.d[1]) : 'edge';
  }
  const y0 = Math.max(0, Math.floor(ya / h)), y1 = Math.min(w.ny - 1, Math.floor(yb / h));
  for (let y = y0; y <= y1; y++) {
    const i = cx + w.nx * (y + w.ny * cz);
    if (w.mat[i] && hard(w, i) && !(gives && gives(w, i))) return MATERIALS[w.mat[i]].name;
  }
  return null;
}

/** Points round the body's outline (its own frame) with their outward normals. */
function outline(c, step) {
  if (c._outline?.step === step) return c._outline.pts;
  const S = c.spec, hl = S.L / 2 - 0.02, hw = S.W / 2 - 0.02;
  const pts = [];
  const nL = Math.max(2, Math.ceil((2 * hl) / step)), nW = Math.max(2, Math.ceil((2 * hw) / step));
  for (let k = 0; k <= nW; k++) {
    const z = -hw + (2 * hw * k) / nW;
    pts.push({ l: [hl, z], n: [1, 0] }, { l: [-hl, z], n: [-1, 0] });
  }
  for (let k = 1; k < nL; k++) {
    const x = -hl + (2 * hl * k) / nL;
    pts.push({ l: [x, -hw], n: [0, -1] }, { l: [x, hw], n: [0, 1] });
  }
  c._outline = { step, pts };
  return pts;
}

/* ------------------------------------------------------------------ the environment a car is stepped in */

/**
 * What a car drives in: the ground and the collisions (sim/carPhysics.js env). ctx: { world, sim,
 * cars, people() } (no world: flat ground at y = 0, open everywhere: a test's range).
 */
export function carEnv(c, ctx) {
  const w = ctx.world;
  const env = (c._env ??= {});
  env.h = w?.h ?? 0;
  // (under each wheel: the rut it is in, the snow, how far it sinks, its grip: sim/groundContact.js)
  env.ground = w?.mat ? (x, z, y) => wheelContact(w, c, x, z, smoothGround(w, x, z, y)) : (x, z) => ctx.ground?.(x, z) ?? { y: 0, mu: ctx.mu ?? 1, road: true };
  env.collide = (car, prev, dt) => (car.bk ? collideBike : collideWorld)(car, prev, dt, ctx);
  // (the wind on it: the weather's at its side's height, sheltered, with its own gusts: sim/carWind.js)
  env.wind = c.spec.CsA ? windAtCar(c, ctx) : null;
  return env;
}

/**
 * A bike against the voxels: what is just ahead of its leading wheel. Ground that rises there no
 * steeper than a ramp (≤ BIKE_RISE over the wheel's reach) it rides up (sim/bikeDynamics.js follows
 * it); higher, a kerb too tall, a wall: it is stopped there (a crash if hard: it throws its rider).
 */
const BIKE_RISE = 0.45;
function collideBike(c, prev, dt, ctx) {
  const w = ctx.world;
  if (!w?.mat || Math.abs(c.u) < 0.05 || c.bk.fallen) return;
  const S = c.spec, dir = Math.sign(c.u);
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  const reach = S.wb / 2 + S.wheelR + 0.05, fr = S.wb / 2;
  let hit = null;
  for (const side of [0, -0.2, 0.2]) {
    const px = c.x + cy * reach * dir + sy * side, pz = c.z - sy * reach * dir + cy * side;
    // (from the ground under its front wheel to just ahead of it: the voxel steps of a slope smoothed)
    const yF = smoothGround(w, c.x + cy * fr * dir + sy * side, c.z - sy * fr * dir + cy * side, c.y + 1.2)?.y ?? c.y;
    const g = smoothGround(w, px, pz, yF + 1.2);
    const rise = g ? g.y - yF : 0;
    const m = rise > BIKE_RISE ? g.material : hardIn(w, px, pz, Math.max(yF, g?.y ?? yF) + 0.35, yF + S.H * 0.95);
    if (m) {
      hit = { p: [px, c.y + 0.5, pz], m: m === 'edge' ? 'concrete' : m };
      break;
    }
  }
  if (!hit) return;
  c.x = prev.x;
  c.z = prev.z;
  c.yaw = prev.yaw;
  const v = Math.abs(c.u);
  const n = [cy * dir, 0, -sy * dir];
  c.vx -= 1.15 * c.u * cy;
  c.vz -= 1.15 * c.u * -sy;
  c.u *= -0.15;
  c.wz = 0;
  hitSomething(c, ctx, hit.p, v, n, hit.m);
}

/** The body against the voxels: stopped where its leading side meets something hard. */
function collideWorld(c, prev, dt, ctx) {
  const w = ctx.world;
  if (!w?.mat) return;
  const S = c.spec, h = w.h;
  const speed = Math.hypot(c.vx, c.vz);
  if (speed < 0.02 && Math.abs(c.wz) < 0.02) return;
  const R = carRot(c.yaw, 0, 0);
  const clear = Math.max(S.maxStep, h * 1.05) + 0.03;
  const top = c.y + S.H * 0.92;
  const tp = Math.tan(c.pitchG), tr = Math.tan(c.rollG);
  let nx = 0, nz = 0, px = 0, pz = 0, py = 0, hits = 0, vnMax = 0, what = null;
  for (const s of outline(c, clamp(h, 0.2, 0.5))) {
    const ox = R[0] * s.l[0] + R[2] * s.l[1], oz = R[6] * s.l[0] + R[8] * s.l[1];
    const wnx = R[0] * s.n[0] + R[2] * s.n[1], wnz = R[6] * s.n[0] + R[8] * s.n[1];
    // the point's velocity: v + ω × r (ω about +y)
    const vpx = c.vx + c.wz * oz, vpz = c.vz - c.wz * ox;
    const vn = vpx * wnx + vpz * wnz;
    if (vn <= 0.01) continue;
    const gy = c.y + s.l[0] * tp - s.l[1] * tr;
    // (a tank's hull: not stopped by what it crushes, cloth, foam, glass, thin wood, nor by rubble its tracks
    // climb: sim/tankCrush.js hullGives)
    const m = hardIn(w, c.x + ox, c.z + oz, gy + clear, Math.max(gy + clear, top), S.tracked ? hullGives(c) : null);
    if (!m) continue;
    hits++;
    nx += wnx;
    nz += wnz;
    px += c.x + ox;
    pz += c.z + oz;
    py += gy + clear + 0.2;
    if (vn > vnMax) {
      vnMax = vn;
      what = m;
    }
  }
  if (!hits) return;
  const nl = Math.hypot(nx, nz) || 1;
  nx /= nl;
  nz /= nl;
  // back to where it was; the closing part of its velocity taken out (a little bounce)
  c.x = prev.x;
  c.z = prev.z;
  c.yaw = prev.yaw;
  const vn = c.vx * nx + c.vz * nz;
  const v0 = [c.vx, c.vz], wz0 = c.wz;
  if (vn > 0) {
    c.vx -= 1.15 * vn * nx;
    c.vz -= 1.15 * vn * nz;
  }
  c.wz *= 0.4;
  const p = [px / hits, py / hits, pz / hits];
  const mat = what === 'edge' ? 'concrete' : what;
  const r = hitSomething(c, ctx, p, vnMax, [nx, 0, nz], mat);
  // (through a sheet: on, and for a moment not stopped by the same material round the hole, its edge and its pieces
  // coming down: the core's contacts do the same, afterCoreCars)
  if (goesThrough(c, r, [nx, nz], vn, v0)) (c.wz = wz0), (c._through = { until: c.t + (vehicleRam(!!c.spec.tracked).contact.sheetThroughFor ?? 0), mat });
  else if (!r && c._through && c.t < c._through.until && mat === c._through.mat) (c.vx = v0[0]), (c.vz = v0[1]), (c.wz = wz0);
}

/**
 * Through a sheet whole (plasterboard, a pane, a board, a shed's sheet metal: FEAT-363, sim/crush.js ramStructure's
 * out.sheet): on at the speed it had, slower along n (into the wall) by what the wall and its own front took (the
 * structure's share used, over that share). → whether it goes on.
 */
function goesThrough(c, r, n, vn, v0) {
  if (!r?.sheet?.through || !(vn > 0) || r.broke < r.sheet.cells) return false;
  const share = vehicleRam(!!c.spec.tracked).track.share;
  const k = Math.sqrt(Math.max(0, 1 - r.used / share / (0.5 * massOf(c) * vn * vn)));
  c.vx = v0[0] - (1 - k) * vn * n[0];
  c.vz = v0[1] - (1 - k) * vn * n[1];
  const cy = Math.cos(c.yaw ?? 0), sy = Math.sin(c.yaw ?? 0);
  c.u = c.vx * cy - c.vz * sy;
  return true;
}

/**
 * A tank going on: what is just ahead of its bow (a garden wall, a fence, a car) crushed and pushed
 * over before it gets there, across its width (62 t at a walking pace is more than a brick wall).
 */
function crushAhead(c, ctx) {
  if (!ctx.sim?.forSphere || Math.abs(c.u) < 0.8 || c.t - (c._crushT ?? -9) < 0.15) return;
  c._crushT = c.t;
  // by its weight against each thing's strength (sim/tankCrush.js): walls and crates by their
  // bending strength (a bunker stops it), cars crushed flat and shoved, loose things flattened,
  // small trees snapped, a pond waded with a bow wave
  tankCrush(c, ctx);
}

const PASS_FOR = FAILURE.sheet.piecesPassFor ?? 0;

/** It hit something at p, closing at v along n: damage, the impact (what it breaks, the sound). → the ram's answer (or none). */
function hitSomething(c, ctx, p, v, n, material) {
  if (v < 2) return;
  // (where: for the crash it is part of, sim/occupants.js crashWatch → sim/suvParts.js crashDamage)
  if (!c.lastHit || c.t - c.lastHit.t > 0.3 || v > c.lastHit.v) c.lastHit = { p: p.slice(), n: n.slice(), v, t: c.t };
  if (c.t - (c._hitT ?? -9) < 0.35) return;
  c._hitT = c.t;
  const m = massOf(c);
  // (a tank's armour: a ram hardly marks it)
  c.damage = Math.min(1, c.damage + (v / 26) ** 2 * (c.spec.tracked ? 0.05 : 1));
  sfx(c, 'crash', { v, p, material });
  // the SUV: the part there dents, springs open or comes off (sim/suvParts.js)
  if (c.spec.dyn === 'multibody') suvImpact(c, p, m * v * 1.15, [-n[0], -n[1], -n[2]]);
  if (c.spec.battery && ctx.world?.mat) crushCells(ctx.world, p, 0.6 + v * 0.05, clamp((v - 8) / 12, 0, 1.2));
  const d0 = ctx.world?.debris?.length ?? 0;
  if (ctx.sim) impact(ctx.sim, { pos: p, mass: m, velocity: n.map((x) => x * v), materials: ['steel', material ?? 'concrete'], kind: 'vehicle', name: c.label, radius: 0.4, size: 1.5, from: [c.x, c.y + 1, c.z] });
  // what it drives into gives (a garden wall, a parapet, a crate stack, a fence): broken out over
  // the face it presses on (its bumper to its bonnet, across its width) by the share of its energy
  // the structure takes, the rest cracked, thrown on ahead of it; what that held up comes down by
  // its load (sim/crush.js ramStructure, sim/collapse.js). The same for every vehicle.
  const r = ctx.sim?.forSphere && v > 2 && Math.abs(n[1]) < 0.7 ? rammed(c, ctx, p, n, v, m) : null;
  // (through a sheet: the pieces this blow knocked out, the hole's and the crash's, pass through the vehicles' own
  // voxels a moment, sim/vessels.js stepDebris: landing on its bonnet as it came on through, they were a wall of their
  // own a metre on that stopped it, FEAT-363)
  if (r?.sheet?.through) for (let k = d0; k < (ctx.world?.debris?.length ?? 0); k++) ctx.world.debris[k].passFor = PASS_FOR;
  if (c.damage >= 1 && !c.dead) {
    c.dead = true;
    c.wrecked = true;
    c.why = 'wrecked';
  }
  return r;
}

/**
 * A vehicle drove into something built at p, closing at v along n (from it into the thing): the
 * structure's share of its energy (its rig's ram clip: a car's crumple zone takes the rest; a tank's hull
 * hardly gives) breaks out the face it presses with (its rig's contact: across the side it hit with, its
 * front its width, its side most of its length; from its bumper to its bonnet, a tank's its hull's height).
 * FEAT-201: the numbers are the rig files' (sim/vehicleForces.js: vehicle.rig.json bumper, tank.rig.json hull).
 */
function rammed(c, ctx, p, n, v, m) {
  const S = c.spec, w = ctx.world;
  const R = vehicleRam(!!S.tracked);
  const E = 0.5 * m * v * v * R.track.share;
  const along = Math.abs(n[0] * Math.cos(c.yaw) - n[2] * Math.sin(c.yaw));
  const { lo, hi, width, outline } = ramFace(R.contact, S, along > 0.7);
  const q = [p[0] - n[0] * w.h * 0.5, c.y + (lo + hi) / 2, p[2] - n[2] * w.h * 0.5];
  return landRam(ctx.sim, R.contact, q, n, E, { width, height: hi - lo, speed: v * 0.8, skip: w.carOwners, outline });
}

/** Two cars' boxes (2D): the normal (a → b) and depth they overlap by, or null. */
function overlap(a, b) {
  const box = (c) => {
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    return { p: [c.x, c.z], ax: [[cy, -sy], [sy, cy]], e: [c.spec.L / 2, c.spec.W / 2] };
  };
  const A = box(a), B = box(b);
  const d = [B.p[0] - A.p[0], B.p[1] - A.p[1]];
  if (Math.hypot(d[0], d[1]) > (Math.hypot(...A.e) + Math.hypot(...B.e))) return null;
  let best = null;
  for (const ax of [...A.ax, ...B.ax]) {
    const r = (X) => X.e[0] * Math.abs(X.ax[0][0] * ax[0] + X.ax[0][1] * ax[1]) + X.e[1] * Math.abs(X.ax[1][0] * ax[0] + X.ax[1][1] * ax[1]);
    const dist = d[0] * ax[0] + d[1] * ax[1];
    const pen = r(A) + r(B) - Math.abs(dist);
    if (pen <= 0) return null;
    if (!best || pen < best.pen) best = { pen, n: dist < 0 ? [-ax[0], -ax[1]] : [ax[0], ax[1]] };
  }
  return best;
}

/**
 * A tank driving onto a car ahead of it (or one it rides over): its weight against the car's roof
 * decides that (sim/tankCrush.js: shoved, climbed, crushed), not a push apart.
 */
function ridden(a, b) {
  const [t, q] = a.spec.tracked ? [a, b] : [b, a];
  if (!t.spec.tracked || q.spec.tracked || massOf(q) > 20000) return false;
  if (q.crushed && t.td?.over?.includes(q)) return true;
  const u = t.u ?? 0;
  if (Math.abs(u) < 0.8) return false;
  return ((q.x - t.x) * Math.cos(t.yaw) - (q.z - t.z) * Math.sin(t.yaw)) * Math.sign(u) > 0;
}

/**
 * Cars against each other (only: which pairs, by default all): pushed apart, momentum exchanged
 * along the normal (e = 0.2), each damaged by the impact (vehiclesMet).
 */
function collideCars(cars, ctx, only = null) {
  for (let i = 0; i < cars.length; i++)
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      if (only && !only(a, b)) continue;
      if (Math.hypot(a.vx, a.vz) + Math.hypot(b.vx, b.vz) < 0.01) continue;
      if (Math.abs((a.y ?? 0) - (b.y ?? 0)) > Math.max(a.spec.H, b.spec.H) || ridden(a, b)) continue;
      const o = overlap(a, b);
      if (!o) continue;
      const ma = massOf(a), mb = massOf(b);
      const [nx, nz] = o.n;
      const ka = mb / (ma + mb), kb = ma / (ma + mb);
      a.x -= nx * o.pen * ka;
      a.z -= nz * o.pen * ka;
      b.x += nx * o.pen * kb;
      b.z += nz * o.pen * kb;
      const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (vn >= 0) continue;
      const J = (-(1 + 0.2) * vn) / (1 / ma + 1 / mb);
      a.vx -= (J / ma) * nx;
      a.vz -= (J / ma) * nz;
      b.vx += (J / mb) * nx;
      b.vz += (J / mb) * nz;
      a.wz *= 0.6;
      b.wz *= 0.6;
      vehiclesMet(a, b, -vn, contactPoint(a, b, nx, nz), [nx, 0, nz], J, ctx);
    }
}

/** Where two overlapping cars touch: on a's side towards b (n: a → b), at bumper height. */
function contactPoint(a, b, nx, nz) {
  const ra = Math.abs(nx * Math.cos(a.yaw) - nz * Math.sin(a.yaw)) * a.spec.L / 2 + Math.abs(nx * Math.sin(a.yaw) + nz * Math.cos(a.yaw)) * a.spec.W / 2;
  const x = a.x + nx * ra, z = a.z + nz * ra;
  // (between the two centres' lines across the normal: the middle of where they overlap)
  const t = ((b.x - a.x) * -nz + (b.z - a.z) * nx) / 2;
  return [x - nz * t, Math.max(a.y ?? 0, b.y ?? 0) + 0.55, z + nx * t];
}

/**
 * Two vehicles met, closing at v (m/s) along n (a → b) at p, J the impulse between them (N·s):
 * the same for every vehicle on every path (the core's contacts, the own models' boxes). Each
 * takes damage by the change of speed it took (Δv = v·m_other/(m_a + m_b)·(1 + e), the lighter
 * the more: as a crash into a wall that stops it as hard, hitSomething's (v / 26)² with v = Δv /
 * 1.2; a tank's armour a twentieth of it), the SUV its part there (suvImpact), a battery's cells
 * crushed; one impact (the sound, sim/impact.js). The crash itself (the crush, the glass, the parts,
 * the people) is the Δv each felt (sim/occupants.js crashWatch → sim/suvParts.js crashDamage).
 */
function vehiclesMet(a, b, v, p, n, J, ctx) {
  if (v < 2) return;
  const ma = massOf(a), mb = massOf(b);
  for (const c of [a, b]) {
    if (!c.lastHit || c.t - c.lastHit.t > 0.3 || v > c.lastHit.v) c.lastHit = { p: p.slice(), n: (c === a ? n : n.map((x) => -x)), v, t: c.t };
    if (c.t - (c._hitT ?? -9) < 0.35) continue;
    c._hitT = c.t;
    const dv = (v * (c === a ? mb : ma) * 1.2) / (ma + mb);
    c.damage = Math.min(1, c.damage + (dv / 1.2 / 26) ** 2 * (c.spec.tracked ? 0.05 : 1));
    sfx(c, 'crash', { v, p, material: 'steel' });
    if (c.spec.dyn === 'multibody') suvImpact(c, p, J, c === a ? n.map((x) => -x) : n.slice());
    if (c.spec.battery && ctx.world?.mat) crushCells(ctx.world, p, 0.6 + v * 0.05, clamp((v - 8) / 12, 0, 1.2));
    if (c.damage >= 1 && !c.dead) {
      c.dead = true;
      c.wrecked = true;
      c.why = 'wrecked';
    }
  }
  if (ctx.sim) impact(ctx.sim, { pos: p, mass: (ma * mb) / (ma + mb), velocity: n.map((x) => x * v), materials: ['steel', 'steel'], kind: 'vehicle', name: 'cars', radius: 0.4, size: 1.5, effects: { crush: false } });
}

/** People in its way: hurt and knocked aside at speed (an impact), stopped for when it is slow. */
function collidePeople(c, ctx) {
  const people = ctx.people?.() ?? [];
  if (!people.length) return;
  const S = c.spec, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  for (const e of people) {
    if (!e?.p || e.dead || e.aboard === c.id || c.seats.some((s) => s.who === e)) continue;
    const dx = e.p[0] - c.x, dz = e.p[2] - c.z;
    const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
    if (Math.abs(lx) > S.L / 2 + 0.35 || Math.abs(lz) > S.W / 2 + 0.35 || Math.abs(e.p[1] - c.y) > S.H + 0.5) continue;
    // the car's speed at him, towards him
    const vpx = c.vx + c.wz * dz, vpz = c.vz - c.wz * dx;
    const outLocal = Math.abs(lx) / (S.L / 2) > Math.abs(lz) / (S.W / 2) ? [Math.sign(lx), 0] : [0, Math.sign(lz) || 1];
    const nx = outLocal[0] * cy + outLocal[1] * sy, nz = -outLocal[0] * sy + outLocal[1] * cy;
    const vn = vpx * nx + vpz * nz;
    if (vn <= 0.05) continue;
    const seen = (c._hitPeople ??= new Map());
    if (vn > 2 && c.t - (seen.get(e) ?? -9) > 1) {
      seen.set(e, c.t);
      if (e.player) ctx.world?.playerHits?.push({ zone: vn > 6 ? 'torso' : 'legs', weapon: 'vehicle' });
      else if (ctx.sim) impact(ctx.sim, { target: e, mass: massOf(c), velocity: [vpx, 0, vpz], materials: ['steel', 'flesh'], kind: 'vehicle', name: c.label, zone: 'legs', radius: 0.25, effects: { crush: false } });
      sfx(c, 'thud', { v: vn, p: e.p.slice() });
      // he goes off its side; the car gives up his share of its momentum
      if (!e.player) {
        const side = Math.sign(lz) || 1;
        e.p = [c.x + (lx * cy + side * (S.W / 2 + 0.5) * sy), e.p[1], c.z + (-lx * sy + side * (S.W / 2 + 0.5) * cy)];
      }
      const k = massOf(c) / (massOf(c) + 85);
      c.vx *= k;
      c.vz *= k;
    } else if (vn <= 2) {
      // slow: it stops against him
      c.vx -= vn * nx;
      c.vz -= vn * nz;
    }
  }
}

/* ------------------------------------------------------------------ stepping */

/** Who is at the wheel and what they do: you (c.player: player/carDrive.js sets c.input), an AI (c.drive), no one (parked). */
function controls(c, dt, ctx) {
  const d = driverOf(c);
  if (c.player) return;
  // its engine dead in a crash (sim/suvParts.js crashDamage): the man at the wheel gives up the route
  if (c.wreck?.engine && c.drive && !c.drive.done) {
    c.drive.done = true;
    c.drive.failed = true;
    c.drive.log?.push('engine dead');
  }
  // a lap (params.lap: its waypoints): on to the next as each is reached (a showcase's circuit)
  if (d && !d.dead && c.lap && !c.wreck?.engine && (!c.drive || c.drive.done)) {
    const L = c.lap;
    // (round again: a pit stop at the start, its mechanicals patched up; its dents and lost parts stay)
    if (L.i > 0 && L.i % L.points.length === 0) {
      c.damage = Math.min(c.damage, 0.4);
      // (new tyres: sim/tyres.js)
      if (c.tyre?.some((T) => T.f < 0.9)) mendTyre(c);
      if (c.wrecked && !c.burning) {
        c.dead = c.wrecked = false;
        c.why = null;
      }
      c.laps = (c.laps ?? 0) + 1;
    }
    const q = L.points[L.i++ % L.points.length];
    driveTo(c, [q.x, c.y, q.z], { speed: q.speed, radius: q.radius, through: true, direct: q.direct, latMax: q.drift ? 9 : 4 });
  }
  // a short halt (a tank's crew stopping for a shot: ai/tankCrew.js): braked to a stop, held, then on
  if (d && !d.dead && c.halt && (c.t ?? 0) < c.halt) {
    const slow = Math.abs(c.u ?? 0) < 0.6;
    c.input = { throttle: 0, brake: slow ? 0 : 1, steer: 0, handbrake: slow };
    return;
  }
  if (d && !d.dead && c.drive && !c.drive.done) {
    if (!c.running && c.crank <= 0 && carUsable(c)) startEngine(c);
    stepDriver(c, dt, ctx);
    // a tyre gone: he limps on to the pit (a lap) or pulls over (sim/tyres.js)
    if (c.tyre) tyreDriver(c, dt);
    return;
  }
  // no one driving: in park, the brake on (the engine left running if it was, unless no one is in it)
  setMode(c, 'P');
  c.input = { throttle: 0, brake: 1, steer: 0, handbrake: true };
  if (!d && c.running && !c.keepRunning) stopEngine(c, 'off');
}

/** Step a list of cars by dt in ctx ({ world?, sim?, people?() }: sim/cars.js stepCars; a test). */
export function stepCarList(cars, dt, ctx = {}) {
  // (on the rigid-body core, physics/carCore.js, unless a car is set to c.physics = 'legacy')
  const core = cars.filter((c) => isCore(c, 'car'));
  if (!core.length) return stepOwnModels(cars, dt, ctx);
  stepCoreCars(core, dt, ctx);
  if (core.length === cars.length) return;
  stepOwnModels(cars.filter((c) => !isCore(c, 'car')), dt, ctx);
  // one collision for every vehicle: a car on the core against the SUV, a tank, a bike (not bodies
  // of its world); what this moves of a core car goes to its body before the next step (adoptWrites)
  collideCars(cars, ctx, (a, b) => isCore(a, 'car') !== isCore(b, 'car'));
}

/** The vehicles on their own models (the SUV, a tank, a bike; a car set to 'legacy'). */
function stepOwnModels(cars, dt, ctx) {
  const w = ctx.world;
  const active = [];
  for (const c of cars) {
    controls(c, dt, ctx);
    wreckInput(c); // (what a crash left it: a top speed, a pull, a drag: sim/suvParts.js)
    const inp = c.input ?? {};
    const moving = Math.hypot(c.vx, c.vz) > 0.01 || Math.abs(c.wz) > 0.01 || c.vy !== 0 || c.air;
    // (a tank turns on the spot: steering alone moves it; its turret and gun too)
    const tracked = c.spec.tracked && (Math.abs(inp.steer ?? 0) > 0 || (inp.brake ?? 0) > 0 || c.td?.turretIn || c.td?.elevIn || c.td?.recoil > 0 || Math.abs(c.td?.rock ?? 0) + Math.abs(c.td?.roll ?? 0) > 1e-4);
    // (a bike tipping over, held up, being got on: stepped until it is at rest)
    const leaning = c.bk && !c.bk.settled;
    if (!(moving || tracked || leaning || c.running || c.crank > 0 || (inp.throttle ?? 0) > 0)) continue;
    if (w?.mat) ensureBody(w, c);
    active.push(c);
  }
  if (!active.length) return;
  const n = Math.max(1, Math.ceil(dt / CAR_SUBSTEP - 1e-6)), ds = dt / n;
  for (const c of active) carEnv(c, ctx);
  for (let s = 0; s < n; s++) {
    for (const c of active) {
      if (c.spec.dyn === 'multibody') stepSuv(c, ds, c._env);
      else if (c.spec.dyn === 'bike') stepBike(c, ds, c._env);
      else if (c.spec.dyn === 'tracked') {
        crushAhead(c, ctx);
        stepTank(c, ds, c._env);
      }
      else subStep(c, ds, c._env);
      if (w?.mat) groundDrag(c, ds); // (what the soft ground, its ruts, a belly on the ground hold back)
    }
    if (cars.length > 1) collideCars(cars, ctx);
  }
  for (const c of active) {
    if (w?.mat) groundWork(w, c, dt, ctx); // ruts, tracks in the snow, grass torn, spray; stuck or not
    collidePeople(c, ctx);
    placeAboard(c);
    if (!w?.mat || !c.body) continue;
    c.checkT = (c.checkT ?? 0) - dt;
    if (c.checkT <= 0) {
      c.checkT = 0.5;
      checkState(w, c);
    }
    restamp(w, c);
  }
}

/**
 * Cars on the rigid-body core (physics/carCore.js): the drivers, then one step of their world
 * (the chassis bodies on their springs, the tyres of carPhysics, what they hit: the voxels and each
 * other), then what the world layer does as before: the impacts (damage, the crash, crushed cells,
 * sim/impact.js), the ground worked (ruts, snow, grass), people in the way, the seats, the state
 * from the voxels, the voxels moved.
 */
function stepCoreCars(cars, dt, ctx) {
  const w = ctx.world;
  const PW = carCoreWorld(cars, ctx);
  for (const c of cars) {
    controls(c, dt, ctx);
    wreckInput(c); // (what a crash left it: sim/suvParts.js)
    const inp = c.input ?? {};
    const active = c.running || c.crank > 0 || (inp.throttle ?? 0) > 0;
    // (parked and asleep: as it was; its body wakes if it is hit, written to or driven)
    const parked = !active && c.core?.body?.sleeping && c.core.world === PW && c._env;
    if (!parked) {
      if ((active || carBodyMoving(c)) && w?.mat) ensureBody(w, c);
      carEnv(c, ctx);
      attachCar(c, PW, c._env, w?.h ?? 0, w);
      c.core.groundDrag = !!w?.mat;
    }
    prepareCar(c, active);
  }
  // the people near a moving car: bodies in its way (physics/peopleCore.js)
  const people = ctx.people ? peopleNear(PW, ctx.people(), cars, dt) : [];
  const bodies = cars.map((c) => c.core.body);
  for (const P of people) bodies.push(P.B);
  // (the velocity it had going in: what goes on through a sheet it punched, goesThrough)
  for (const c of cars) (c._vIn = [c.vx ?? 0, c.vz ?? 0]), (c._wIn = c.wz ?? 0);
  // the world's step (in a simulation's frame: once for every vehicle and the debris, at its end)
  stepVehicles(w, PW, bodies, dt, () => afterCoreCars(cars, dt, ctx, people));
}

/** After the world's step: the cars' state from their bodies, what they hit, the ground, the seats, the voxels. */
function afterCoreCars(cars, dt, ctx, people) {
  const w = ctx.world;
  const awake = [];
  for (const c of cars) {
    // (asleep since the last sync: its pose is as it was)
    const B = c.core.body;
    if (!(B.sleeping && c.core.syncedAsleep && !c.running)) syncCar(c);
    c.core.syncedAsleep = B.sleeping;
    if (B.sleeping && !carBodyMoving(c) && !c.running && !(c.crank > 0)) {
      takeImpacts(c);
      if (c.body && w?.mat) restamp(w, c);
      continue;
    }
    awake.push(c);
  }
  // what they hit: the voxels (n from the world into the car), the other cars (once an impact),
  // a man (below), anything else that moves (debris, a loose drum, a boat, a helicopter)
  const pairs = new Set();
  const hitMen = new Map();
  for (const c of cars)
    for (const { e, other } of takeImpacts(c)) {
      const n = e.b === c.core.body ? e.normal.map((x) => -x) : e.normal.slice();
      const ud = other?.userData;
      if (ud?.person) {
        const h = hitMen.get(ud.person);
        if (!h || e.speed > h.e.speed) hitMen.set(ud.person, { c, e });
        continue;
      }
      if (ud?.car) {
        if (pairs.has(e)) continue;
        pairs.add(e);
        carsCollided(c, ud.car, e, ctx);
        continue;
      }
      if (other && other.isDynamic) {
        struck(c, ctx, e, other);
        continue;
      }
      const mat = e.materials.find((m) => m && m !== 'unknown' && m !== 'steel') ?? (e.materials.includes('steel') ? 'steel' : 'concrete');
      const r = hitSomething(c, ctx, e.point, e.speed, n, mat);
      // (n is from the world into the car: into the wall is -n; the sheet's own pieces coming down round it a moment
      // after, the wall over the hole: pushed on through, not a wall again)
      let on = false;
      if (r?.sheet?.through && c._vIn && goesThrough(c, r, [-n[0], -n[2]], Math.max(e.speed, -(c._vIn[0] * n[0] + c._vIn[1] * n[2])), c._vIn)) (c._through = { until: c.t + (vehicleRam(!!c.spec.tracked).contact.sheetThroughFor ?? 0), mat }), (on = true);
      else if (!r && c._through && c.t < c._through.until && mat === c._through.mat && c._vIn) (c.vx = c._vIn[0]), (c.vz = c._vIn[1]), (on = true);
      // (not turned by the blow it went through: its spin as it was)
      if (on && c.core?.body?.angVel) c.core.body.angVel[1] = c.wz = c._wIn;
    }
  for (const P of people) runOver(P, hitMen.get(P.e), ctx);
  for (const c of awake) {
    if (w?.mat) groundWork(w, c, dt, ctx);
    if (!ctx.people) collidePeople(c, ctx);
    pushCarVelocity(c);
    placeAboard(c);
    if (!w?.mat || !c.body) continue;
    c.checkT = (c.checkT ?? 0) - dt;
    if (c.checkT <= 0) {
      c.checkT = 0.5;
      checkState(w, c);
    }
    restamp(w, c);
  }
}

/**
 * A man's body met a car (P: his body; hit: the car and the impact, or none): fast (closing at more
 * than 2 m/s) he is knocked down and hurt (sim/impact.js; you: a hit) and thrown off its side; slow,
 * he is pushed aside as far as the contact moved him. The car has given up his share of its
 * momentum in the contact.
 */
function runOver(P, hit, ctx) {
  const e = P.e;
  if (hit && hit.e.speed > 2) {
    const { c } = hit;
    const vn = hit.e.speed;
    const seen = (c._hitPeople ??= new Map());
    if (c.t - (seen.get(e.player ? 'player' : e) ?? -9) > 1) {
      seen.set(e.player ? 'player' : e, c.t);
      const vp = c.core.body.velocityAt(P.B.pos);
      if (e.player) ctx.world?.playerHits?.push({ zone: vn > 6 ? 'torso' : 'legs', weapon: 'vehicle' });
      else if (ctx.sim) impact(ctx.sim, { target: e, mass: massOf(c), velocity: [vp[0], 0, vp[2]], materials: ['steel', 'flesh'], kind: 'vehicle', name: c.label, zone: 'legs', radius: 0.25, effects: { crush: false } });
      sfx(c, 'thud', { v: vn, p: e.p.slice() });
      // he goes off its side
      if (!e.player) {
        const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), S = c.spec;
        const dx = e.p[0] - c.x, dz = e.p[2] - c.z;
        const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
        const side = Math.sign(lz) || 1;
        e.p = [c.x + (lx * cy + side * (S.W / 2 + 0.5) * sy), e.p[1], c.z + (-lx * sy + side * (S.W / 2 + 0.5) * cy)];
      }
      return;
    }
  }
  // pushed aside (not you: you move yourself)
  if (e.player) return;
  const [dx, dz] = shoved(P);
  if (Math.hypot(dx, dz) > 1e-4) e.p = [e.p[0] + dx, e.p[1], e.p[2] + dz];
}

/**
 * Something that moves hit the car (a chunk of debris, a fragment, a loose drum, a boat, a
 * helicopter): damage by the energy of the impact (as a crash into a wall at the speed that carries
 * it: (v / 26)²), a dent counted, the knock heard. The push is the contact's.
 */
function struck(c, ctx, e, other) {
  const m = massOf(c);
  if (e.energy < 50) return;
  const v = Math.sqrt((2 * e.energy) / m);
  c.damage = Math.min(1, c.damage + (v / 26) ** 2);
  c.knocks = (c.knocks ?? 0) + 1; // (a count: c.dents is the hail's list of dents, sim/hail.js)
  c.struck = { p: e.point.slice(), energy: e.energy, by: other.userData?.chunk ? 'debris' : other.userData?.fragment ? 'fragment' : other.userData?.vehicle ?? 'thing', time: c.t };
  sfx(c, v > 2 ? 'crash' : 'thud', { v: Math.max(v, e.speed * 0.3), p: e.point.slice(), material: 'steel' });
  if (c.damage >= 1 && !c.dead) {
    c.dead = true;
    c.wrecked = true;
    c.why = 'wrecked';
  }
}

/** Two cars' bodies met (closing at e.speed): damage, the crash sound, crushed cells, one impact. */
function carsCollided(a, b, e, ctx) {
  // (the contact's normal is from its body a to its body b)
  const n = e.a === a.core?.body ? e.normal.slice() : e.normal.map((x) => -x);
  vehiclesMet(a, b, e.speed, e.point.slice(), n, e.impulse ?? 0, ctx);
}

/** Its voxels put where it is now, when it has moved far enough to land in other cells. */
function restamp(w, c) {
  const B = c.body, P = B.carPose, S = c.spec;
  const moving = Math.hypot(c.vx, c.vz) > 0.25 || Math.abs(c.wz) > 0.05;
  if (moving) c.lastMoveT = c.t;
  // (the luxury SUV is drawn as its own body standing too, unless it burns: its voxels are coarse)
  // (a plain car too while its shaped body is drawn over it, w.carShapes: render/cars.js; not when
  // it burns, nor once most of it is gone: then its voxels show)
  const shaped = w.carShapes && !S.dyn && !S.tracked && !c.rl && !c.bk && bodyLeft(B) > SHAPE_LEFT;
  const hide = c.t - (c.lastMoveT ?? -9) < 1.2 || ((S.dyn === 'multibody' || S.dyn === 'tracked' || S.dyn === 'bike' || c.rl || shaped) && !c.burning);
  // its velocity and spin (what falls off flies with it; the air round it is dragged along: sim/bodyAir.js)
  const vel = { v: [c.vx, c.vy ?? 0, c.vz], w: [0, c.wz, 0] };
  if (moving) dragAir(w, B, bodyPose(c), vel.v, vel.w);
  const d = Math.abs(c.x - P.x) + Math.abs(c.y - P.y) + Math.abs(c.z - P.z) + angle(c.yaw - P.yaw) * S.L * 0.5 + Math.abs(c.pitch - P.pitch) * S.L * 0.5 + Math.abs(c.roll - P.roll) * S.W * 0.5;
  // (a tank's turret and gun: turned far enough to land in other cells, they are put there too)
  const tm = c.turretBody ? turretMoved(c) : 0;
  if (d < w.h * 0.4 && hide === !!B.hidden && tm < w.h * 0.4) return;
  // (on the move its voxels are hidden (drawn as its mesh): re-stamped at most 4 times a second unless
  // it burns; each re-stamp rebuilds the air's regions, the activity, the voxel meshes round it)
  if (hide && B.hidden && !c.burning && c.t - (c._stampT ?? -9) < STAMP_EVERY) return;
  c._stampT = c.t;
  // (its voxels, its tank sealed as it turns, its loose parts falling off, its cabin's air: sim/movingBody.js)
  if (d >= w.h * 0.4 || hide !== !!B.hidden) {
    const r = stampBody(w, B, { x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, roll: c.roll }, { hidden: hide, vel, air: CABIN });
    c.stampBlocked = r.blocked;
  }
  if (c.turretBody) stampTurret(w, c, { hidden: hide, vel });
}
/** A plain car's shaped body (render/cars.js) is drawn over its voxels while this much of it is left. */
export const SHAPE_LEFT = 0.35;
/** s: a moving car's hidden voxels re-stamped at most this often (unless it burns). */
export const STAMP_EVERY = 0.25;
// its cabin and engine bay: the inside of its box less a voxel all round (sim/bodyAir.js carryAir's default)
const CABIN = {};
const angle = (a) => Math.abs(((a + Math.PI) % TAU + TAU) % TAU - Math.PI);

/** A seat's figure root (his feet: the seat's top less SEAT_DROP) in the car's frame. */
export const SEAT_DROP = 0.45;
/**
 * The men in its seats put there (not you: player/carDrive.js puts you): the driver's hands on the
 * steering wheel at its angle (the clip 'carDrive' held at wheelPhase), the others seated ('carSit').
 */
export function placeAboard(c) {
  for (const s of c.seats) {
    const m = s.who;
    if (!m || m.player) continue;
    if (c.bk) {
      // astride: with its lean and its wheelie (render/enemies.js tilts him with m.frame); his clip
      // by what the bike does (sim/bikeDynamics.js riderAnim)
      m.p = bikeToWorld(c, [s.at[0], s.at[1] - SEAT_DROP, s.at[2]]);
      m.yaw = c.yaw + Math.PI / 2;
      m.frame = bikeFrame(c);
      m.seatYaw = 0;
      m.aboard ??= c.id;
      m.onBike = c;
      if (c.lap && s.drive) c.lapRider ??= m; // (back on after a fall: sim/bikeDynamics.js stepRiders)
      m.moving = false;
      m.speed = 0;
      if (!m.dead) {
        const A = riderAnim(c, s, m);
        m.anim = m.down ? 'woundedDown' : A.anim;
        m.bikeAnim = m.anim; // (what render/enemies.js plays on a bike, whatever else set his anim since)
        m.animPhase = m.bikePhase = A.phase;
      }
      continue;
    }
    // (a tank's commander up in his open hatch: standing in it, turned with the turret, ai/tankCrew.js)
    if (c.td && s === commanderSeat(c) && hatchOpen(c)) {
      const H = hatchPoint(c);
      m.p = H.p;
      m.yaw = H.yaw + Math.PI / 2;
      m.moving = false;
      m.speed = 0;
      m.anim = 'tankHatch';
      m.animPhase = null;
      m.hatch = true;
      continue;
    }
    m.hatch = false;
    m.p = carToWorld(c, [s.at[0], s.at[1] - SEAT_DROP, s.at[2]]);
    m.yaw = c.yaw + Math.PI / 2;
    m.moving = false;
    m.speed = 0;
    // (not while his getting-in or -out clip plays: pulling the door shut, pushing it open, FEAT-260 sim/occupants.js)
    if (!m.dead && !m.vehFiring && !m.boarding && !m.alighting) {
      m.anim = m.down ? 'woundedDown' : s.drive ? 'carDrive' : 'carSit';
      m.animPhase = m.anim === 'carDrive' ? wheelPhase(c.wheelAngle ?? 0) : null;
    }
  }
}

/** The world's cars, each frame (sim/simulation.js). */
export function stepCars(sim, dt) {
  const w = sim.world;
  if (!w.cars) {
    if (!(w.objectTree ?? []).some((e) => VEHICLE_TYPES.includes(e?.rec?.type))) return;
    initCars(w);
  }
  if (!w.cars.length) return;
  for (const c of w.cars) c.world = w;
  // (a car driven in from the area beside with its voxels aboard: put down once all of it is over this one, PLAN3 GF)
  for (const c of w.cars) if (c.aboard) landCarried(w, c);
  // (an SUV is drawn as its own body from the start, parked too: its voxels taken up as its body now)
  for (const c of w.cars) if ((c.spec.dyn === 'multibody' || c.spec.dyn === 'tracked' || c.spec.dyn === 'bike' || c.rl) && !c.body && !c.burning && ensureBody(w, c)) restamp(w, c);
  const ctx = (w._carCtx ??= {
    world: w, sim, hardIn, groundAt: voxelGround,
    people: () => {
      const out = w.enemies.filter((e) => !e.dead && !e.aboard);
      if (sim.ai?.player?.p) out.push({ ...sim.ai.player, player: true });
      return out;
    },
  });
  ctx.sim = sim;
  // their tyres: the air out of a hole, what lies under each wheel, the heat (sim/tyres.js)
  stepTyres(w, w.cars, dt);
  stepCarList(w.cars, dt, ctx);
  // the bikes' riders: getting on, back on after a fall (sim/bikeDynamics.js)
  stepRiders(w.cars, dt, { board: boardCar, time: w.time, vault: { canVault, startVault, stepVault } });
  // the SUVs' hinged parts swinging, the parts torn off falling (sim/suvParts.js)
  for (const c of w.cars) if (c.spec.dyn === 'multibody') stepSuvParts(c, dt);
  if (w.carParts?.length) stepCarParts(w, dt);
}
