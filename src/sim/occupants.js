import { boardCar, leaveCar, SEAT_DROP } from './cars.js';
import { carToWorld, startEngine } from './carPhysics.js';
import { winterPanels, scrape, brushSnow, setHeater, setRearHeat } from './carWinter.js';
import { setWiperMode } from './carWipers.js';
import { partsOf } from './suvParts.js';
import { SHARD_KINDS, MAX_SHARDS } from './windows.js';
import { impact } from './impact.js';
import { crashDamage, stepWreck } from './suvParts.js';
import { ROLL } from '../ai/thrown.js';
import { stepThrownBodies } from './bodyRagdoll.js';
import { fling } from './flung.js';
import { beltInjuries, dashInjuries, outcome, healthOf, injuryList } from './injury.js';
import { crashGlass, windscreenThrough } from './crashGlass.js';
import { startRun, stepRun, rigKindOf } from './boarding.js';
import { phaseAt, boardingClip } from '../rig/rigParts.js';
import { footfall } from './groundMarks.js';
import { footSpecOf } from '../ai/agentKit.js';
import { carDoors, seatDoor, standX, doorPoint, doorOpenness } from './carDoors.js';
import { carShapeOf } from './carShape.js';
import { entryPlanFor, phasedClip } from './carEntry.js';

/**
 * The people in a vehicle (PLAN3 W).
 *
 * Getting in (boardSequence): he walks to the door of his seat, reaches for the handle and pulls
 * the door open (the SUV's door on its hinge: sim/suvParts.js), turns and lowers himself into the
 * seat (operator/rig.js carEnter), reaches out and pulls the door shut (carDoorClose); then he is
 * in it (sim/cars.js boardCar: the drive seat's man drives).
 *
 * A crash (stepOccupants): the vehicle's speed along itself, watched over the last WINDOW s: a
 * drop of more than CRASH_DV in that time is a crash (a wall, a tree, another car), its Δv (the
 * whole pulse's, however many steps it takes) what the people in it feel and what the car takes
 * (sim/suvParts.js crashDamage: crushed, the radiator, the engine, the wheels, the airbags).
 * Belted, the belt holds them: hurt only by a hard one (whiplash, the belt across the chest; less
 * with the airbags: sim/injury.js beltInjuries). Unbelted, they hit the wheel, the dash, the
 * windscreen (dashInjuries); in a hard frontal one (EJECT_DV) they go on at the speed the vehicle
 * had, out through the windscreen: it bursts (glass flying with them: sim/windows.js shards), and
 * the body goes on as an articulated ragdoll in the sim's physics (sim/bodyRagdoll.js: out over the
 * bonnet, into what the car hit, down, tumbling and sliding to rest, each blow on the part that
 * took it: sim/injury.js), and lies there dead or badly hurt, or gets up if he can.
 */
export const CRASH_DV = 4; // m/s lost in 0.4 s: a crash, not braking (the hardest stop: ~3.2)
export const EJECT_DV = 7; // m/s: unbelted, he goes on through the windscreen (~25 km/h)
const WINDOW = 0.4; // s: (a voxel car's crash pulse is softer than a real one's ~0.1 s: the wall gives, the bonnet crumples)

/**
 * The door of seat s of car c: its part id (the SUV's; a shaped car's door of its body, FEAT-260
 * sim/carDoors.js), the point outside it to stand at (car frame: by the door's opening), its side, and
 * the door (a shaped car's: its hinge, its handles; null for the SUV of parts, a tank …).
 */
export function doorOf(c, s) {
  const side = Math.sign(s.at[2]) || -1;
  const door = seatDoor(c, s);
  const id = door?.id ?? `door${s.at[0] > -0.2 ? 'F' : 'R'}${side < 0 ? 'L' : 'R'}`;
  // (getting in step by step, FEAT-328: he walks up to where he opens the door from, beyond its sweep)
  const P = entryPlanOf(c, s, door);
  return { id, side, door, stand: P ? [P.A[0], 0, P.A[2]] : [standX(door, s.at[0]), 0, side * ((c.spec?.W ?? 1.9) / 2 + 0.55)] };
}
/** The rig kind whose getting-in clips a car uses (rig/rigParts.js: a tank's crew by the car's). */
const runKind = (c) => (rigKindOf(c) === 'tank' ? 'car' : rigKindOf(c) ?? 'car');
/** The step-by-step plan for seat s of car c by its door (sim/carEntry.js), or null (no door of its body, or no phased clip). */
function entryPlanOf(c, s, door = seatDoor(c, s)) {
  const kind = runKind(c);
  if (!door || !phasedClip(boardingClip(kind, 'in'))) return null;
  return entryPlanFor({ D: door, S: carShapeOf(c), at: s.at, kind, drive: !!s.drive });
}
/**
 * A getting-in or -out run's options for seat s of car c (sim/boarding.js startRun): the clip's door is
 * the seat's door of the car's body, and he stands at its opening (FEAT-260). Used by the AI, you and
 * the films alike (sim/occupants.js, ai/vehicles.js, vehicles/core/boardClip.js).
 */
export function carRunOpts(c, s) {
  const door = seatDoor(c, s);
  // (doorRig, shape: his hand, feet and hips on the door's and the seat's points, step by step: FEAT-328)
  return door ? { door: door.id, sx: standX(door, s.at[0]), doorRig: door, shape: carShapeOf(c), drive: !!s.drive } : {};
}

/**
 * His hand on the door's handle while the clip has it there (its hand tracks, rig/rigParts.js: the
 * outside handle as he pulls it open or pushes it shut, the inside one seated): m.doorHand = { hand
 * ('L' | 'R'), p (world: the handle where the door has swung it), w (0..1), door, inside } for the
 * figure's arm (render/enemies.js: hand IK to it), or null. Only as far as his arm goes: the door
 * swung out past his reach, leaning out to it, he lets go of it (the rig file's doors.reach and lean).
 */
export function doorHand(c, m, R, D) {
  // (step by step, FEAT-328: his whole body on the car's points, the hand on the handle among them)
  if (m) m.carIK = R?.ik ?? null;
  if (m?.carIK) return (m.doorHand = null);
  const H = R?.hand;
  if (!D || !H || !m) return (m && (m.doorHand = null));
  const inside = H.inside > H.outside;
  const k = Math.max(H.inside, H.outside);
  if (!(k > 1e-3)) return (m.doorHand = null);
  const p = carToWorld(c, doorPoint(D, inside ? D.inside : D.handle, doorOpenness(c, D.id)));
  // (his shoulder: over his feet standing, lower seated, his root low in the seat)
  const d = Math.hypot(p[0] - m.p[0], p[1] - (m.p[1] + (inside ? HAND_SHOULDER.seated : HAND_SHOULDER.standing)), p[2] - m.p[2]);
  // (leaning out to it as far as he can: render/enemies.js doorIK bends him to it)
  const reach = Math.max(0, Math.min(1, (D.reach + D.lean + 0.15 - d) / 0.15));
  // (pulled from outside: the hand on the hinge's side of him; inside: the hand by the door)
  const hand = inside === (D.side < 0) ? 'L' : 'R';
  return (m.doorHand = { hand, p, w: k * reach, door: D.id, inside });
}
/** His shoulder over his root (m): standing, and seated in a car seat (sim/cars.js SEAT_DROP under the cushion). */
export const HAND_SHOULDER = { standing: 1.4, seated: 0.95 };

/** The phases of getting in (s, from its start): walk (as long as it takes), then these (the car.getIn clip's as shipped: rig/rigParts.js). */
export const BOARD = { reach: 0.5, open: 0.55, sit: 1.1, close: 0.8 };
/** Of the sit: the share he spends ducking at the door before he goes in (operator/rig.js carEnterPose ducks over it). */
export const SIT_DUCK = 0.3;

/** Start man m getting into car c, seat i ('drive' or an index): he walks to its door. */
export function boardSequence(c, m, i = 'drive') {
  const k = i === 'drive' ? c.seats.findIndex((s) => s.drive && !s.who) : i;
  const s = c.seats[k];
  if (!s || s.who) return null;
  s.coming = m; // (kept for him)
  m.boarding = { car: c, seat: k, phase: 'walk', t: 0 };
  m.guardCtl = true;
  return m.boarding;
}

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * His feet on the ground as he walks round the car. The walk and the clearing set only x and z, so
 * he kept the height he was placed at: 0.3 m under the yard in ?scenario=winterMorning, his legs in
 * the ground and the snow, and he seemed not to walk at all. This is the top of the ground under him,
 * looked for from half a metre over his feet down (not the car's own voxels: he keeps clear of it by
 * its corners), or the car's floor line yRef where there is none in reach.
 */
export function feetOnGround(w, m, yRef) {
  const h = w?.h;
  if (!h || !w.voxelAt || !w.mat || m.p[0] < 0 || m.p[2] < 0 || m.p[0] >= w.size[0] || m.p[2] >= w.size[2]) return (m.p[1] = yRef);
  for (let y = Math.min(Math.max(m.p[1], yRef) + 0.5, w.size[1] - h * 0.5); y > yRef - 1.2 && y > 0; y -= h) {
    const i = w.voxelAt(m.p[0], y, m.p[2]);
    if (i < 0 || w.mat[i] === 0) continue;
    return (m.p[1] = (Math.floor(y / h) + 1) * h);
  }
  return (m.p[1] = yRef);
}

/**
 * His feet on the ground as he walks to his car or round it (a print a stride in snow, sand, mud; the
 * grass laid flat: sim/groundMarks.js footfall, as the AI's walkers have theirs in Simulation
 * menInPlants). These walks are stepped here, before the step's men are watched moving, so they would
 * leave no prints of their own (the winter morning's driver crossed the yard's snow without a print).
 */
export function walkFeet(w, m, yaw, dist, dt) {
  if (!(dist > 0) || !(dt > 0)) return null;
  const foot = m.foot ?? (m.foot = footSpecOf(m.kit?.gear));
  return footfall(w, (m.feet ??= {}), m.p, yaw, dist, dt, { by: 'person', src: m, weight: 80 + (m.kitKg ?? 15), foot, sole: m.sole ?? 'boot' });
}

/**
 * The way from p round car c to its `side` (−1 left, +1 right): the world direction [dx, dz] to the
 * next corner he must pass (clear of it by CORNER m), or null when the door is in plain view (he is
 * on its side already).
 */
const CORNER = 0.6;
export function aroundCar(c, p, side) {
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  const ox = p[0] - c.x, oz = p[2] - c.z;
  // (the car's frame: +x forward = (cos yaw, −sin yaw), +z = (sin yaw, cos yaw): sim/carPhysics.js carRot)
  const lx = ox * cy - oz * sy, lz = ox * sy + oz * cy;
  const hl = (c.spec?.L ?? 4.5) / 2, hw = (c.spec?.W ?? 1.9) / 2;
  if (Math.sign(lz) === side && Math.abs(lz) > hw + 0.3) return null; // (on the door's side)
  const sx = lx >= 0 ? 1 : -1;
  // beside the car on the far side: to the corner on his own side first; past its end: to the door side's
  const tz = Math.abs(lx) < hl + CORNER - 0.1 ? Math.sign(lz) || -side : side;
  const ax = sx * (hl + CORNER) - lx, az = tz * (hw + CORNER) - lz;
  return [ax * cy + az * sy, -ax * sy + az * cy];
}
/** How far (rad) a car's door swings at its openness 1 (sim/suvParts.js parts: their angle). */
export const DOOR_OPEN = 1.15;
export function setDoor(c, id, open) {
  // (a shaped car's door, a part of its body: FEAT-260 sim/carDoors.js; drawn swung by render/carShape.js. A car
  // without hinged parts: drawn from this, if it can: the plain car's front doors)
  if (carDoors(c)?.[id] || (!c.spec?.suv && c.kind !== 'suv' && !c.parts && !c.label?.includes('SUV'))) {
    (c.doorOpen ??= {})[id] = open;
    return;
  }
  const st = partsOf(c)[id];
  if (st && st.attached) {
    st.open = open;
    st.w = 0;
  }
}

/**
 * Clearing a car's glass before he drives (a frosted, snowed-in car): first he gets in by its door
 * (the door opened, in and seated: the car's getting-in clip, FEAT-260), starts the engine and puts the
 * heater and the heated rear window on (the plume behind it while he works), gets out by it again
 * (its getting-out clip, the door shut), then brushes the snow off the roof and the bonnet and scrapes: the windscreen's
 * near half from his side, its far half from the other, the rear window, his own side window.
 * Each job: where he stands (car frame), the pane, its strip of u, the strokes over it.
 */
function clearingJobs(c) {
  // (by the middle of the windscreen and of the rear window: their glass raked)
  const G = winterPanels(c), W = c.spec?.W ?? 1.8, cx1 = G.ws.o[0] + G.ws.ev[0] / 2, cx0 = G.rear.o[0] + G.rear.ev[0] / 2;
  const side = W / 2 + 0.45;
  const ds = c.seats?.find((s) => s.drive);
  const jobs = [{ kind: 'start', stand: ds ? doorOf(c, ds).stand : [cx1 - 0.9, 0, -side], dur: 3 }];
  const snow = c.winter.surf.roof.d + c.winter.surf.bonnet.d;
  if (snow > 0.02) jobs.push({ kind: 'brush', stand: [cx1 + 0.1, 0, -side], dur: 4 + snow * 40 });
  jobs.push({ kind: 'scrape', pane: 'ws', stand: [cx1 - 0.05, 0, -side], u: [0, 0.56] });
  jobs.push({ kind: 'scrape', pane: 'ws', stand: [cx1 - 0.05, 0, side], u: [0.44, 1] });
  jobs.push({ kind: 'scrape', pane: 'rear', stand: [cx0 + 0.05, 0, side], u: [0, 1] });
  jobs.push({ kind: 'scrape', pane: 'sideL', stand: [(cx0 + cx1) / 2, 0, -side], u: [0, 1] });
  for (const J of jobs)
    if (J.kind === 'scrape') {
      const P = c.winter.panes[J.pane];
      // strokes of the scraper at ~0.5 m/s across its strip, a hand's width lower each pass
      J.passes = Math.max(2, Math.ceil(P.h / 0.16));
      J.dur = (J.passes * (J.u[1] - J.u[0]) * P.w) / 0.5 + 0.6;
    }
  return jobs;
}

/**
 * His heading as he walks round the car: turned towards the way he goes at the car's getting-in clip's
 * approachTurn (rad/s, parts.rig.json), not snapped round its corners in one frame (FEAT-299).
 */
function walkTurn(c, yaw, to, dt) {
  if (!Number.isFinite(yaw)) return to;
  const rate = boardingClip(rigKindOf(c) === 'tank' ? 'car' : rigKindOf(c) ?? 'car', 'in')?.approachTurn;
  let d = to - yaw;
  d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
  if (!rate) return to;
  const k = rate * dt;
  return Math.abs(d) <= k ? to : yaw + Math.sign(d) * k;
}

/** One step of clearing (B.jobs): to each job's place round the car, then the job. */
function stepClearing(c, m, B, dt, w) {
  const J = B.jobs[0];
  if (!J) {
    B.phase = 'walk';
    B.t = 0;
    return true;
  }
  const at = carToWorld(c, J.stand);
  const dx = at[0] - m.p[0], dz = at[2] - m.p[2], d = Math.hypot(dx, dz);
  if (!J.there) {
    if (d < 0.1) {
      J.there = true;
      J.t = 0;
    } else {
      const [wx, wz] = aroundCar(c, m.p, Math.sign(J.stand[2]) || -1) ?? [dx, dz];
      const wd = Math.hypot(wx, wz) || 1;
      const step = Math.min(d, 1.35 * dt);
      m.p[0] += (wx / wd) * step;
      m.p[2] += (wz / wd) * step;
      m.yaw = walkTurn(c, m.yaw, Math.atan2(wx, wz), dt);
      feetOnGround(w, m, at[1]);
      walkFeet(w, m, m.yaw, step, dt);
      m.anim = 'walk';
      return true;
    }
  }
  if (J.kind === 'start') return startJob(c, m, B, J, dt);
  J.t += dt;
  const G = winterPanels(c);
  const face = (l) => {
    const q = carToWorld(c, l);
    m.yaw = walkTurn(c, m.yaw, Math.atan2(q[0] - m.p[0], q[2] - m.p[2]), dt);
  };
  if (J.kind === 'brush') {
    face([G.bonnet.o[0] + 0.3, 1, 0]);
    m.anim = 'scrapeGlass';
    const f = Math.min(1, dt / (J.dur * 0.5));
    brushSnow(c, 'roof', f);
    brushSnow(c, 'bonnet', f);
    brushSnow(c, 'ws', f * 0.7);
  } else {
    const P = G[J.pane];
    const tt = Math.min(1, J.t / J.dur);
    const pass = Math.min(J.passes - 1, Math.floor(tt * J.passes));
    const f = tt * J.passes - pass;
    // (back and forth across the strip; down the pane a pass at a time)
    const along = pass % 2 ? 1 - f : f;
    const u = J.u[0] + (J.u[1] - J.u[0]) * along;
    const v = 1 - (pass + 0.5) / J.passes;
    scrape(c, J.pane, u, v, 0.11, dt);
    face([P.o[0] + P.eu[0] * u + P.ev[0] * v, 1, P.o[2] + P.eu[2] * u + P.ev[2] * v]);
    m.anim = 'scrapeGlass';
    m.animPhase = null;
  }
  if (J.t >= J.dur) B.jobs.shift();
  return true;
}

/** In the driver's seat for the key: how long (s), and when in it the engine starts. */
export const KEY = { dur: 1.4, start: 0.4 };
/**
 * The first job of clearing: in by the door (the car's getting-in clip: the hand on the handle, the
 * door swung open, in and down onto the seat, the door pulled to), the key turned (KEY: the engine, the
 * heater, the heated rear window), out by the door again (the getting-out clip, the door pushed shut).
 * He is not in the car's seat for it (sim/cars.js boardCar: that would drive it off): the clip puts him
 * there. Without a clip for the car: the key from the door, as before.
 */
function startJob(c, m, B, J, dt) {
  const s = c.seats?.find((q) => q.drive);
  const D = s ? seatDoor(c, s) : null;
  const key = () => {
    if (J.started) return;
    J.started = true;
    c._clearKeep = !c.keepRunning; // (left running while he works: sim/cars.js controls)
    c.keepRunning = true;
    if (!c.running) startEngine(c);
    setHeater(c, true);
    setRearHeat(c, true);
  };
  J.step ??= 'in';
  if (s && (J.step === 'in' || J.step === 'out')) {
    if (!J.run) {
      J.run = startRun({
        kind: rigKindOf(c) === 'tank' ? 'car' : rigKindOf(c) ?? 'car', clip: J.step, at: s.at, W: c.spec?.W, from: J.step === 'in' ? m.p.slice() : null, ease: 0.15, by: m, ...carRunOpts(c, s),
        toWorld: (l) => carToWorld(c, l),
        setPart: (id, u) => setDoor(c, id, DOOR_OPEN * u),
      });
      J.ran = false;
      if (!J.run) (J.noClip = true), (J.step = 'key');
    }
    const R = J.run;
    if (R) {
      const going = stepRun(R, J.ran ? dt : 0);
      J.ran = true;
      m.p = R.p;
      m.yaw = R.yaw;
      m.anim = R.anim ?? (J.step === 'in' ? 'carEnter' : 'carExit');
      m.animPhase = R.animPhase;
      doorHand(c, m, R, D);
      if (going) return true;
      m.doorHand = m.carIK = null;
      if (J.step === 'out') {
        for (const id of Object.keys(R.open)) setDoor(c, id, 0);
        B.jobs.shift();
        return true;
      }
      J.step = 'key';
      J.run = null;
      J.t = 0;
      return true;
    }
  }
  // the key: seated, his hands to the wheel (or at the door, a car with no clip)
  J.t = (J.t ?? 0) + dt;
  m.anim = !s || J.noClip ? 'idle' : 'carDrive';
  m.animPhase = m.anim === 'carDrive' ? 0.5 : null;
  if (J.t > KEY.start) key();
  if (J.t >= KEY.dur) {
    if (s && !J.noClip && J.step === 'key') {
      J.step = 'out';
      J.run = null;
      return true;
    }
    B.jobs.shift();
  }
  return true;
}

/** One step of a man getting in. Returns true while it goes on. */
function stepBoarding(sim, m, dt) {
  const B = m.boarding, c = B.car, s = c.seats[B.seat];
  if (!s || c.dead || m.dead) {
    if (s?.coming === m) s.coming = null;
    m.boarding = null;
    m.doorHand = m.carIK = null;
    return false;
  }
  const D = doorOf(c, s);
  const at = carToWorld(c, D.stand);
  B.t += dt;
  const yawCar = c.yaw;
  // a frosted or snowed-in car: the driver clears its glass first (sim/carWinter.js), unless the
  // scene has him drive off half blind (params.clearGlass 'none')
  // (not before the car's winter state is there: sim/carWinter.js sets it up on a step of its own;
  // in the browser the first step could come before it, and he walked past his frosted glass and
  // drove off blind)
  const winterDue = c.params?.frost && c.params.frost !== 'none' && !c.winter;
  if (B.phase === 'walk' && !B.cleared && s.drive && !winterDue) {
    B.cleared = true;
    const jobs = c.winter && c.params?.clearGlass !== 'none' && c.winter.sight < 0.6 ? clearingJobs(c) : null;
    if (jobs?.length) {
      B.jobs = jobs;
      B.scraped = true;
      B.phase = 'clear';
      B.t = 0;
    }
  }
  if (B.phase === 'clear') return stepClearing(c, m, B, dt, sim.world);
  if (B.phase === 'walk') {
    const dx = at[0] - m.p[0], dz = at[2] - m.p[2], d = Math.hypot(dx, dz);
    if (d < 0.08) {
      B.phase = 'reach';
      B.t = 0;
      B.from = m.p.slice();
    } else {
      // round the car, not through it: by its corners to the door's side
      const [wx, wz] = aroundCar(c, m.p, D.side) ?? [dx, dz];
      const wd = Math.hypot(wx, wz) || 1;
      const step = Math.min(d, 1.35 * dt);
      m.p[0] += (wx / wd) * step;
      m.p[2] += (wz / wd) * step;
      m.yaw = walkTurn(c, m.yaw, Math.atan2(wx, wz), dt);
      feetOnGround(sim.world, m, at[1]);
      walkFeet(sim.world, m, m.yaw, step, dt);
      m.anim = 'walk';
    }
    return true;
  }
  // the rest is the getting-in clip (rig/rigParts.js car.getIn, sim/boarding.js: the Rig's, edited
  // there, its sound cues and all): the reach and the pull on the handle, the door swung open, in and
  // down onto the seat (his seat taken at its time: sim/cars.js boardCar), the door pulled shut
  if (!B.run) {
    B.run = startRun({
      kind: rigKindOf(c) === 'tank' ? 'car' : rigKindOf(c) ?? 'car', clip: 'in', at: s.at, W: c.spec?.W, from: m.p.slice(), ease: 0.15, by: m, ...carRunOpts(c, s),
      toWorld: (l) => carToWorld(c, l),
      setPart: (id, u) => setDoor(c, id, DOOR_OPEN * u),
      onSeat: () => {
        s.coming = null;
        if (boardCar(c, m, B.seat) < 0) return (B.failed = true);
        m.inCar = c;
      },
    });
    if (!B.run) {
      m.boarding = null;
      return false;
    }
  }
  const R = B.run;
  const going = stepRun(R, B.ran ? dt : 0);
  B.ran = true;
  if (B.failed) {
    m.boarding = null;
    return false;
  }
  B.t = R.t;
  B.phase = phaseAt(R.c, R.t) ?? (R.seated ? 'close' : 'sit');
  m.p = R.p;
  m.yaw = R.yaw;
  m.anim = R.anim ?? 'carEnter';
  m.animPhase = R.animPhase;
  doorHand(c, m, R, D.door);
  if (going) return true;
  m.doorHand = m.carIK = null;
  // in, the door shut
  for (const id of Object.keys(R.open)) {
    setDoor(c, id, 0);
    if (c.kind !== 'suv' && c.parts?.[id]) c.parts[id].latched = true;
  }
  if (c._clearKeep) c.keepRunning = c._clearKeep = false;
  // (the glass cleared by hand, in at the wheel: a sweep of the wipers for what the scraper left, FEAT-356)
  if (B.scraped && s.drive) setWiperMode(c, 'once');
  m.anim = s.drive ? 'carDrive' : 'carSit';
  m.animPhase = null;
  m.boarding = null;
  (sim.world.events ??= []).push({ type: 'boarded', pos: m.p.slice(), time: sim.world.time, name: m.name ?? 'a man' });
  return false;
}

/**
 * Getting out (the way in backwards): in his seat he reaches for the inside handle and pushes the
 * door open (open), swings his legs out, ducks under the frame and stands up beside the door,
 * turned out of the car (out: sim/cars.js leaveCar as he goes), then turns back and pushes it shut
 * (close). The getting-out clip (rig/rigParts.js car.getOut: the Rig's), its figure clip
 * operator/rig.js carExit, its u 0..1 over all three phases.
 */
export const ALIGHT = { open: 0.6, out: 1.1, close: 0.7 };
/** Start man m getting out of car c (he must be in it). o.done(m) is called when he is out. Returns the sequence, or null. */
export function exitSequence(c, m, o = {}) {
  const k = c.seats?.findIndex((s) => s.who === m) ?? -1;
  if (k < 0 || c.bk) return null;
  m.alighting = { car: c, seat: k, phase: 'open', t: 0, done: o.done ?? null };
  m.boarding = null;
  return m.alighting;
}
/** One step of a man getting out. Returns true while it goes on. */
function stepAlighting(sim, m, dt) {
  const A = m.alighting, c = A.car, s = c.seats[A.seat];
  if (!s || m.dead) {
    m.alighting = null;
    m.doorHand = m.carIK = null;
    return false;
  }
  if (!A.run) {
    A.run = startRun({
      kind: rigKindOf(c) === 'tank' ? 'car' : rigKindOf(c) ?? 'car', clip: 'out', at: s.at, W: c.spec?.W, by: m, ...carRunOpts(c, s),
      toWorld: (l) => carToWorld(c, l),
      setPart: (id, u) => setDoor(c, id, DOOR_OPEN * u),
      // out of the seat (his weight off it): the rest is on his own feet
      onSeat: () => {
        if (s.who === m) leaveCar(c, m);
        m.inCar = null;
        m.aboard = null;
        m.frame = null;
      },
    });
    if (!A.run) {
      m.alighting = null;
      return false;
    }
    A.ran = false;
  }
  const R = A.run;
  const going = stepRun(R, A.ran ? dt : 0);
  A.ran = true;
  A.t = R.t;
  const ph = phaseAt(R.c, R.t) ?? (R.seated ? 'open' : 'out');
  if (ph !== A.phase) {
    A.phase = ph;
    A.t0 = R.t;
  }
  m.p = R.p;
  m.yaw = R.yaw;
  m.anim = R.anim ?? 'carExit';
  m.animPhase = R.animPhase;
  doorHand(c, m, R, seatDoor(c, s));
  if (going) return true;
  m.doorHand = m.carIK = null;
  for (const id of Object.keys(R.open)) {
    setDoor(c, id, 0);
    if (c.kind !== 'suv' && c.parts?.[id]) c.parts[id].latched = true;
  }
  if (s.who === m) leaveCar(c, m);
  m.alighting = null;
  m.anim = 'idle';
  m.animPhase = null;
  (sim.world.events ??= []).push({ type: 'alighted', pos: m.p.slice(), time: sim.world.time, name: m.name ?? 'a man' });
  A.done?.(m);
  return false;
}

/** Every step: people getting in and out; the vehicles' crashes on the people in them and on what makes them go; those thrown out. */
export function stepOccupants(sim, dt) {
  const w = sim.world;
  for (const m of w.enemies ?? []) if (m.boarding) stepBoarding(sim, m, dt);
  for (const m of w.enemies ?? []) if (m.alighting) stepAlighting(sim, m, dt);
  for (const c of w.cars ?? []) {
    crashWatch(sim, c, dt);
    if (c.wreck) stepWreck(sim, c, dt);
  }
  for (const m of w.enemies ?? []) if (m.ejected && !m.body) stepEjected(sim, m, dt);
  stepThrownBodies(sim, dt); // (the bodies thrown out: sim/bodyRagdoll.js; once a step, sim/flung.js steps them too)
}

/**
 * The vehicle's speed along itself over the last moment: a sudden drop is a crash. Its Δv is the
 * whole pulse's: from the speed just before it (the fastest in the last PRE s) to where the drop
 * ends (the slowest, or bounced back: a wall gives a little back), not the first frame of it. (In
 * the browser a step is a frame, 1/60 s: a wall's pulse is two or three of them, and the first
 * alone is already past CRASH_DV; taken there, a 10 m/s ram counted as 4 and threw no one out.)
 */
const PRE = 0.15;
/** A move in one step past (its speed + slack m/s) × dt + m metres: put there, not driven (crashWatch). */
export const TELEPORT = { slack: 25, m: 1 };
export function crashWatch(sim, c, dt) {
  if (dt <= 0) return null;
  const w = sim.world, now = w.time ?? 0;
  const p = [c.x, c.z];
  const fwd = [Math.cos(c.yaw), -Math.sin(c.yaw)];
  const H = (c.uHist ??= []);
  let u = null;
  // (put somewhere else, not driven there: a film's jump, a reset, a car placed again. Its move
  // in a step far past what its own speed carries it is no speed: the watch starts over there.
  // A jump back along the road read as 18 km/s backwards, then 21 m/s: a crash of that, the van
  // stood with its engine dead and its windscreen crazed before the film began)
  if (c.lastP) {
    const moved = Math.hypot(p[0] - c.lastP[0], p[1] - c.lastP[1]);
    const sp = Math.max(Math.abs(c.u ?? 0), Math.hypot(c.vx ?? 0, c.vz ?? 0), H.length ? Math.abs(H[H.length - 1].u) : 0);
    if (moved > (sp + TELEPORT.slack) * dt + TELEPORT.m) {
      H.length = 0;
      c.crashPulse = null;
      c.lastP = p;
      return null;
    }
  }
  if (c.lastP) {
    // (its own speed along itself, the physics', where it has one: its move over the step's dt
    // jittered when the steps were uneven, a frame's dt against the rigid-body core's fixed steps,
    // 27 m/s then 20 for a van holding 20: every car on the road "crashed" at once, again and again)
    u = Number.isFinite(c.u) ? c.u : ((p[0] - c.lastP[0]) * fwd[0] + (p[1] - c.lastP[1]) * fwd[1]) / dt;
    H.push({ t: now, u });
    while (H.length && now - H[0].t > WINDOW) H.shift();
  }
  c.lastP = p;
  if (u == null) return null;
  // a pulse under way: on while the speed still falls (along the way it was going), then the crash
  const P = c.crashPulse;
  if (P) {
    const s = u * P.dir;
    if (s < P.sMin - 0.05 && now - P.t0 < WINDOW) {
      P.sMin = s;
      return null;
    }
    c.crashPulse = null;
    const hit = c.lastHit && (c.t ?? 0) - c.lastHit.t < 1 ? c.lastHit : null;
    const C = { dv: P.u0 * P.dir - P.sMin, u0: P.u0, dir: P.dir, hit };
    (w.events ??= []).push({ type: 'crash', pos: [c.x, c.y, c.z], time: now, dv: C.dv, u0: Math.abs(C.u0), name: c.label ?? 'a car' });
    C.wreck = crashDamage(c, C);
    // its glass: the windscreen crazed or shattered, the side windows burst (sim/crashGlass.js)
    crashGlass(sim, c, C);
    crashOccupants(sim, c, C);
    return C;
  }
  if (H.length < 2 || now < (c.crashT ?? -9) + 1) return null;
  let peak = 0;
  for (const q of H) if (Math.abs(q.u) > Math.abs(peak)) peak = q.u;
  const dir = Math.sign(peak) || 1;
  if (Math.abs(peak) - u * dir < CRASH_DV) return null;
  // (its own speed, the physics', still all there: the step was longer than what moved it, a
  // stalled frame (loading a place: every car on the road "crashed" at once, the van wrecked by
  // the third), not a blow that stopped it)
  const own = Number.isFinite(c.u) ? Math.abs(c.u) : Number.isFinite(c.vx) ? Math.hypot(c.vx, c.vz ?? 0) : null;
  if (own != null && own > Math.abs(peak) - CRASH_DV * 0.5) return null;
  // the start of one: the speed it had just before (the sample before this one at least)
  let u0 = H[H.length - 2].u * dir;
  for (let k = 0; k < H.length - 1; k++) if (now - H[k].t <= PRE + 1e-9) u0 = Math.max(u0, H[k].u * dir);
  c.crashT = now;
  c.crashPulse = { t0: now, u0: u0 * dir, dir, sMin: u * dir };
  return null;
}

/**
 * The people in c in a crash of Δv (m/s; u0 its speed before, dir: forwards or backwards):
 * jolted; belted, held (hurt only by a hard one, less with the airbags); unbelted, into the wheel,
 * the dash, the seat in front, and in a hard frontal one thrown out through the windscreen.
 */
export function crashOccupants(sim, c, { dv, u0, dir }) {
  const w = sim.world;
  const out = [];
  const bags = !!c.wreck?.airbags && dir > 0;
  for (const s of c.seats ?? []) {
    const m = s.who;
    if (!m || m.dead) continue;
    const belted = m.belted ?? c.params?.belts !== 'off';
    const now = w.time ?? 0;
    m.jolt = { t: now, g: dv / 0.1 / 9.81 };
    if (belted) {
      injured(sim, m, beltInjuries(m, dv, { bags, t: now }));
      m.anim = s.drive ? 'carDrive' : 'carSit';
      continue;
    }
    // (a tank's crew: inside a hull, no windscreen to go through)
    if (dir > 0 && dv >= EJECT_DV && !c.spec?.tracked) {
      eject(sim, c, s, m, dv);
      out.push(m);
    } else injured(sim, m, dashInjuries(m, dv, { bags: bags && dir > 0, drive: !!s.drive, t: now })); // (into the wheel, the dash, the windscreen)
  }
  return out;
}

/**
 * A man in a car hurt in its crash (not thrown out: in his seat still): his injuries (sim/injury.js)
 * on him, his health from them all; dead of them, the news of it.
 */
function injured(sim, m, list) {
  if (!list.length) return;
  const w = sim.world;
  const O = outcome(m);
  m.health = Math.min(m.health ?? 100, healthOf(O.iss));
  if (O.state === 'dead' && !m.dead) {
    m.dead = true;
    m.health = 0;
    (w.events ??= []).push({ type: 'killed', pos: m.p?.slice?.() ?? [0, 0, 0], time: w.time ?? 0, name: m.name ?? 'a man', cause: list[0].what, injuries: injuryList(m) });
  } else (w.events ??= []).push({ type: 'injured', pos: m.p?.slice?.() ?? [0, 0, 0], time: w.time ?? 0, name: m.name ?? 'a man', state: O.state, iss: O.iss, injuries: injuryList(m) });
}

/**
 * Out through the windscreen: his body an articulated ragdoll from the end of the crash's pulse
 * (sim/bodyRagdoll.js throwBody: on at what the car's Δv left him, out over the bonnet; the glass
 * bursting where his head goes through it, its shards flying on with him).
 */
function eject(sim, c, s, m, dv) {
  const w = sim.world, now = w.time ?? 0;
  leaveCar(c, m);
  m.inCar = null;
  m.thrown = null;
  m.limp = null;
  m.ejected = { car: c.id ?? c.label, t: 0, landed: false, seen: 0 };
  m.moving = false;
  m.speed = 0;
  let ws = null;
  fling(sim, m, { car: c, seat: s, dv, cause: 'crash', onGlass: (at, v) => burstWindscreen(sim, c, (ws = at), v) });
  (w.events ??= []).push({ type: 'ejected', pos: (ws ?? [c.x, c.y ?? 0, c.z]).slice(), time: now, name: m.name ?? 'a man', dv });
}

/** The windscreen with a body through it: shattered, its inner layer torn open, its crumbs flying on with him (sim/crashGlass.js). */
function burstWindscreen(sim, c, at, v) {
  windscreenThrough(sim, c, at, v);
}

/**
 * A man thrown out, while his body flies and tumbles (sim/thrown.js steps it): the first landing
 * at that speed hurts by how fast he still goes along the ground (the tumble: skin, limbs, head),
 * beyond what the drop does (sim/thrown.js's impact); once he is up (or lies dead), done.
 */
function stepEjected(sim, m, dt) {
  const E = m.ejected, T = m.thrown;
  E.t += dt;
  if (!T) {
    m.ejected = null;
    return;
  }
  if (T.landings > E.seen) {
    if (!E.seen) {
      E.landed = true;
      E.landSpeed = Math.hypot(T.v[0], T.v[2]) / ROLL.keep;
      const harm = Math.max(0, E.landSpeed - 4) * 3;
      if (harm > 0 && sim.ai?.damage) sim.ai.damage(m, harm);
      else if (harm > 0) {
        m.health = (m.health ?? 100) - harm;
        if (m.health <= 0) m.dead = true;
      }
    }
    E.seen = T.landings;
  }
}
