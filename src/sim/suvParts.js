import { SUV_PARTS } from '../models/suv.js';
import { carRot, carToWorld, stopEngine } from './carPhysics.js';
import { recordCrush, tearOff, stepLeak } from './crashDeform.js';
import { armsOf } from './suvDynamics.js';
import { partsInput } from '../vehicles/core/damage.js';
import { simRandom } from './rng.js';

/**
 * The SUV's parts in a crash (docs/plans/history/PLAN1.md 11 steps 7, 9, 10): what each takes, dents, swings and tears.
 *
 *  - An impact (a wall, another car: sim/cars.js) at a point goes to the part there (the
 *    outermost there: a door before the shell under it). Below the part's strength it dents it:
 *    a hollow at that point, as deep as the impulse over the part's stiffness (c.parts[id].dents,
 *    in the car's frame: render/cars.js pushes the mesh in there). Past it the part's mounts
 *    break and it comes off: a body of its own (world.carParts: its box, mass, velocity, spin,
 *    falling and tumbling to the ground), the car lighter by it.
 *  - Doors, the bonnet and the tailgate are on hinges, shut on their latches. A hard knock (half
 *    the strength) or a round through the latch springs it: the part swings on its hinge (pushed
 *    by the car's turning and braking, damped, stopped at its widest) and may tear off.
 *  - Bumpers and wings are bolted: they dent, then come off.
 *  - The shell does not come off; the crumple zones (bumpers, bonnet, tailgate) take part of the
 *    blow (c.cabinJ: what reaches the people inside).
 *  - A blow on a wheel (its corner's box) goes into its jointed arms too (sim/suvDynamics.js armsOf,
 *    physics/suspension.js: ARM_SHARE of it on the lower arm); past what the joints hold the arms break
 *    and the wheel and its upright come off as a part of their own (stepSuvParts: world.carParts), the
 *    corner of the body down on the ground. A crash that broke the wheel (crashDamage) breaks them too.
 */
/** What of a blow on the wheel reaches its arms (the tyre and the rim take the rest). */
export const ARM_SHARE = 0.12;
const CORNERS = SUV_PARTS.filter((P) => P.kind === 'corner');
/** The corner whose wheel is at a point of the car (its frame), or -1. */
export function cornerAt(l) {
  for (const P of CORNERS) {
    const [a, b] = P.box;
    if (l[0] >= a[0] - 0.05 && l[0] <= b[0] + 0.05 && l[1] >= a[1] - 0.05 && l[1] <= b[1] + 0.05 && l[2] >= a[2] - 0.12 && l[2] <= b[2] + 0.12) return P.corner;
  }
  return -1;
}
export const PART_RULES = {
  door: { breakJ: 15000, stiff: 9e4, hinge: true, maxOpen: 1.2, crumple: 0.2 },
  bonnet: { breakJ: 13000, stiff: 8e4, hinge: true, maxOpen: 1.4, crumple: 0.45 },
  tailgate: { breakJ: 14000, stiff: 8e4, hinge: true, maxOpen: 1.5, crumple: 0.4 },
  bumper: { breakJ: 9000, stiff: 5e4, crumple: 0.5 },
  glasshouse: { breakJ: Infinity, stiff: 1.5e5, crumple: 0.1 },
  shell: { breakJ: Infinity, stiff: 2.5e5, crumple: 0.15 },
};
const DENT_MAX = 0.22;

/** Its parts' state (made on first use). */
export function partsOf(c) {
  return (c.parts ??= Object.fromEntries(SUV_PARTS.filter((P) => PART_RULES[P.kind] || P.kind === 'shell').map((P) => [P.id, { attached: true, latched: !!PART_RULES[P.kind]?.hinge, open: 0, w: 0, dents: [] }])));
}

/** The car's frame: a world point in it. */
function toLocal(c, q) {
  const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
  const d = [q[0] - c.x, q[1] - c.y, q[2] - c.z];
  return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
}
function toWorldDir(c, l) {
  const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
  return [R[0] * l[0] + R[1] * l[1] + R[2] * l[2], R[3] * l[0] + R[4] * l[1] + R[5] * l[2], R[6] * l[0] + R[7] * l[1] + R[8] * l[2]];
}

/** The part at a point of the car (its frame): the smallest still on it whose box (grown 8 cm) holds it; the shell else. */
export function partAt(c, l) {
  const S = partsOf(c);
  let best = null, vol = Infinity;
  for (const P of SUV_PARTS) {
    if (!PART_RULES[P.kind] || !S[P.id]?.attached) continue;
    const [a, b] = P.box;
    if (l[0] < a[0] - 0.08 || l[0] > b[0] + 0.08 || l[1] < a[1] - 0.08 || l[1] > b[1] + 0.08 || l[2] < a[2] - 0.08 || l[2] > b[2] + 0.08) continue;
    const v = (b[0] - a[0]) * (b[1] - a[1]) * (b[2] - a[2]);
    if (v < vol) (best = P), (vol = v);
  }
  return best ?? SUV_PARTS.find((P) => P.kind === 'shell');
}

/**
 * An impact on the SUV at p (world) of impulse J (N s), its push into the car along nIn (world,
 * unit). A dent, a sprung latch, or the part torn off. Returns { part, dent, off }.
 */
export function suvImpact(c, p, J, nIn) {
  const l = toLocal(c, p);
  const P = partAt(c, l);
  const rule = PART_RULES[P.kind];
  const st = partsOf(c)[P.id];
  const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
  const nl = [R[0] * nIn[0] + R[3] * nIn[1] + R[6] * nIn[2], R[1] * nIn[0] + R[4] * nIn[1] + R[7] * nIn[2], R[2] * nIn[0] + R[5] * nIn[1] + R[8] * nIn[2]];
  const w = c.world;
  const out = { part: P.id, dent: 0, off: false };
  // on a wheel: into its arms (they may break off)
  const k = cornerAt(l);
  const rig = k >= 0 ? armsOf(c) : null;
  if (rig && !rig.off[k]) out.armsOff = rig.hit(k, nl.map((v) => v * J * ARM_SHARE)) ? k : null;
  // what the crumple zone takes (the rest reaches the cabin: the people in it)
  c.cabinJ = (c.cabinJ ?? 0) + J * (1 - rule.crumple);
  if (J > rule.breakJ) {
    detach(c, P, J, nIn);
    out.off = true;
    return out;
  }
  const depth = Math.min(DENT_MAX, J / rule.stiff);
  if (depth > 0.004) {
    st.dents.push({ at: l, n: nl, depth, r: 0.18 + 1.6 * depth });
    if (st.dents.length > 24) st.dents.shift();
    st.dentN = (st.dentN ?? 0) + 1;
    out.dent = depth;
    w?.events?.push({ type: 'carDent', pos: p.slice(), time: w.time ?? 0, name: c.label ?? 'car', part: P.id, depth });
  }
  if (rule.hinge && st.latched && J > rule.breakJ * 0.5) {
    st.latched = false;
    st.w = 1.5;
  }
  return out;
}

/** A round through a hinged part's latch: it springs open. */
export function springLatch(c, id) {
  const st = partsOf(c)[id];
  if (st?.attached && st.latched) {
    st.latched = false;
    st.w = 0.8;
  }
}

/** The part off: its own body in the world; the car lighter by it. */
export function detach(c, P, J = 0, nIn = [0, 0, 0]) {
  const st = partsOf(c)[P.id];
  if (!st.attached) return;
  st.attached = false;
  c.spec.mass -= P.mass;
  const mid = P.box[0].map((v, i) => (v + P.box[1][i]) / 2);
  const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
  const pw = [c.x + R[0] * mid[0] + R[1] * mid[1] + R[2] * mid[2], c.y + R[3] * mid[0] + R[4] * mid[1] + R[5] * mid[2], c.z + R[6] * mid[0] + R[7] * mid[1] + R[8] * mid[2]];
  // flung off: the car's velocity, and what the blow gave a part this light (the rest went into the car)
  const k = Math.min(8, (0.15 * J) / Math.max(P.mass, 1));
  const w = c.world;
  const rec = {
    car: c, id: P.id, kind: P.kind, mass: P.mass, size: P.box[1].map((v, i) => v - P.box[0][i]),
    p: pw, v: [c.vx + nIn[0] * k, (c.vy ?? 0) + 1 + 0.2 * k, c.vz + nIn[2] * k], yaw: c.yaw, pitch: 0, roll: 0,
    spin: [(simRandom() - 0.5) * 4, (simRandom() - 0.5) * 3, (simRandom() - 0.5) * 4], ground: c.y, rest: false, t: w?.time ?? 0,
  };
  if (w) (w.carParts ??= []).push(rec);
  w?.events?.push({ type: 'carPartOff', pos: pw.slice(), time: w.time ?? 0, name: c.label ?? 'car', part: P.id });
  return rec;
}

/**
 * A corner's wheel and upright off (its arms broken: physics/suspension.js): a part falling and
 * rolling to rest (world.carParts), the car lighter by them.
 */
export function wheelOff(c, b) {
  const id = 'wheel' + ['FL', 'FR', 'RL', 'RR'][b.i];
  const w = c.world;
  const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
  const h = b.hub ?? [0, c.spec.wheelR ?? 0.36, 0];
  const pw = [c.x + R[0] * h[0] + R[1] * h[1] + R[2] * h[2], c.y + R[3] * h[0] + R[4] * h[1] + R[5] * h[2], c.z + R[6] * h[0] + R[7] * h[1] + R[8] * h[2]];
  const out = toWorldDir(c, [0, 0, Math.sign(h[2]) || 1]);
  const r = c.spec.wheelR ?? 0.365;
  c.spec.mass -= 45;
  const rec = {
    car: c, id, kind: 'wheel', corner: b.i, mass: 45, size: [2 * r, 2 * r, 0.3],
    p: pw, v: [c.vx + out[0] * 2, (c.vy ?? 0) + 1.2, c.vz + out[2] * 2], yaw: c.yaw, pitch: 0, roll: 0,
    spin: [0, (simRandom() - 0.5) * 3, (simRandom() - 0.5) * 6], ground: c.y, rest: false, t: w?.time ?? 0,
  };
  if (w) (w.carParts ??= []).push(rec);
  w?.events?.push({ type: 'carPartOff', pos: pw.slice(), time: w.time ?? 0, name: c.label ?? 'car', part: id, arms: true });
  return rec;
}

/** Every step: the hinged parts that are not latched swing; the parts that came off fall and come to rest. */
export function stepSuvParts(c, dt) {
  const S = partsOf(c);
  // arms broken off since (physics/suspension.js): the wheel and its upright a part of their own
  for (const b of c.armBreaks?.splice(0) ?? []) wheelOff(c, b);
  for (const P of SUV_PARTS) {
    const rule = PART_RULES[P.kind];
    const st = S[P.id];
    if (!rule?.hinge || !st?.attached || st.latched) continue;
    // a door (hinged at its front edge) is swung out by the car turning away from its side and by
    // braking; the bonnet and the tailgate rise with a bump and fall back
    const side = P.box[0][2] < 0 ? -1 : 1;
    const drive = P.kind === 'door' ? 0.6 * (side * -(c.ay ?? 0)) - 0.2 * (c.ax ?? 0) : -3 + 2 * Math.abs(c.ax ?? 0);
    st.w += (drive - 1.8 * st.w) * dt;
    st.open += st.w * dt;
    if (st.open < 0) {
      st.open = 0;
      st.w = Math.abs(st.w) > 2 ? -0.3 * st.w : 0; // (slams: bounces back a little; the latch is gone)
    } else if (st.open > rule.maxOpen) {
      st.open = rule.maxOpen;
      // (hard against its stop: torn off if it hits it fast)
      if (st.w > 3.5) detach(c, P, 0, [0, 0, 0]);
      st.w = -0.2 * st.w;
    }
  }
}

/** The parts of every car that came off: falling, tumbling, sliding to rest on the ground. */
export function stepCarParts(w, dt) {
  for (const q of w.carParts ?? []) {
    if (q.rest) continue;
    q.v[1] -= 9.81 * dt;
    // (into a wall, the car's own body aside: bounced back off it)
    if (w.voxelAt && w.mat) {
      const solid = (x, y, z) => {
        const i = w.voxelAt(x, y, z);
        return i >= 0 && w.mat[i] && w.owner?.[i] !== q.car?.owner;
      };
      if (solid(q.p[0] + q.v[0] * dt, q.p[1], q.p[2])) q.v[0] *= -0.3;
      if (solid(q.p[0], q.p[1], q.p[2] + q.v[2] * dt)) q.v[2] *= -0.3;
    }
    for (let i = 0; i < 3; i++) q.p[i] += q.v[i] * dt;
    q.yaw += q.spin[1] * dt;
    q.pitch += q.spin[0] * dt;
    q.roll += q.spin[2] * dt;
    const low = q.ground + Math.min(...q.size) / 2;
    if (q.p[1] < low) {
      q.p[1] = low;
      q.v[1] = Math.abs(q.v[1]) > 1.5 ? -0.25 * q.v[1] : 0;
      q.v[0] *= 0.7;
      q.v[2] *= 0.7;
      for (let i = 0; i < 3; i++) q.spin[i] *= 0.6;
      // (flat on the ground)
      q.pitch *= 0.5;
      q.roll *= 0.5;
      if (Math.hypot(q.v[0], q.v[1], q.v[2]) < 0.15) q.rest = true;
    }
  }
}
export { toWorldDir };

/* ------------------------------------------------------------------ what a crash does to what makes it go */

/**
 * A crash (sim/occupants.js crashWatch: the Δv of its pulse, forwards or backwards, the point it
 * hit: sim/cars.js c.lastHit) on what makes a vehicle go: any car, the SUV, a truck, a tank (the
 * dents and the parts torn off are suvImpact's, above; this is what is behind them). By the Δv
 * (a tank's: over its hull's toughness, 8×; and a wall hardly slows it):
 *
 *  - the crumple zone crushed (~4 cm per m/s: a 56 km/h barrier test stoves in ~0.6 m), c.wreck.crush;
 *  - the radiator holed (frontal, ≥ 6 m/s): the coolant runs out (the SUV's c.coolantLeak: it runs
 *    hot, loses power, seizes in a minute or two), steam from under the bonnet;
 *  - the engine (frontal, ≥ 9 m/s, ~32 km/h into something that does not give): pushed back off
 *    its mounts, the inertia switch cutting the fuel pump: it dies and will not start (c.dead),
 *    smoke from the bay; the AI at the wheel gives up its route (sim/cars.js controls);
 *  - the wheel at the corner it hit (the more off-centre, the worse): bent (≥ 4.5: the toe out,
 *    it pulls to that side, ≤ 16 m/s) or broken (≥ 9.5: the knuckle or the arm snapped, the rim
 *    on the ground: it drags and pulls hard, ≤ 5 m/s; the SUV's tyre flat, c.flats);
 *  - the airbags (frontal, ≥ 6 m/s; not a bike's, not a tank's): the belted held softer.
 *
 * A lighter hit leaves it drivable but hurt: a top speed (c.wreck.vmax), a pull to one side
 * (wreck.pull, on the steering), a drag (wreck.drag, on the brake): wreckInput, whoever drives.
 */
export const CRASH_HARM = { radiator: 6, airbag: 6, engine: 9, bent: 4.5, broken: 9.5 };

/** The harm of a crash of Δv dv (m/s; dir +1 forwards, −1 backwards; hit: { p } world) to c. Returns c.wreck. */
export function crashDamage(c, { dv, dir = 1, hit = null, u0 = null }) {
  const S = c.spec ?? {};
  // (the Δv is what the structure takes: a heavy car's crumple zone is as stiff as its weight needs; a tank's hull is armour)
  const tough = S.tracked ? 8 : 1;
  const d = dv / tough;
  const H = CRASH_HARM;
  const W = (c.wreck ??= { crush: 0, crushRear: 0, radiator: false, engine: false, airbags: false, wheels: [0, 0, 0, 0], vmax: Infinity, pull: 0, drag: 0, steam: 0, smoke: 0, crashes: 0, worstDv: 0 });
  W.crashes++;
  W.worstDv = Math.max(W.worstDv, d);
  // where it hit, across the car (+: its right): straight on if not known
  let lat = 0;
  if (hit?.p) {
    const dx = hit.p[0] - c.x, dz = hit.p[2] - c.z;
    lat = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw);
  }
  const off = Math.min(1, Math.abs(lat) / Math.max(0.3, (S.W ?? 1.9) / 2));
  const front = dir > 0;
  // its shape: the front (or tail) stoved in, the energies of its crashes adding (sim/crashDeform.js)
  const blow = recordCrush(c, { d, dir, hit });
  // the wheel at that corner (FL, FR, RL, RR)
  const right = lat > 0;
  const corner = (front ? 0 : 2) + (right ? 1 : 0);
  const sev = d * (0.35 + 0.65 * off);
  const was = W.wheels[corner];
  W.wheels[corner] = Math.max(was, sev >= H.broken ? 2 : sev >= H.bent ? 1 : 0);
  const bike = !!c.bk;
  if (front && d >= H.radiator && !bike) {
    W.radiator = true;
    W.steam = 1;
    c.coolantLeak = Math.max(c.coolantLeak ?? 0, 0.6 + 0.1 * (d - H.radiator));
  }
  if (front && d >= H.airbag && !bike && !S.tracked) W.airbags = true;
  if (front && d >= H.engine && !W.engine) {
    W.engine = true;
    W.smoke = 1;
    W.why = 'the engine died in the crash (the front stove in)';
    stopEngine(c, W.why);
    c.dead = true;
    c.why = W.why;
  }
  // the SUV's own parts, as a round through them marks them (sim/ordnance.js suvPartHit)
  if (S.dyn === 'multibody') {
    const P = (c.partDmg ??= {});
    if (front) {
      P.radiator = Math.min(1, Math.max(P.radiator ?? 0, d / H.radiator - 0.4));
      P.engine = Math.min(1, Math.max(P.engine ?? 0, d / H.engine - 0.3));
    }
    const id = 'corner' + ['FL', 'FR', 'RL', 'RR'][corner];
    P[id] = Math.min(1, Math.max(P[id] ?? 0, sev / H.broken));
    if (W.wheels[corner] === 2 && Array.isArray(c.flats)) c.flats[corner] = true;
    // (broken: the knuckle or an arm snapped: its jointed arms off, physics/suspension.js)
    if (W.wheels[corner] === 2) armsOf(c)?.breakCorner(corner);
  }
  // what comes off: the bumper, the headlights, a mirror, the bonnet, flung off with the blow (sim/crashDeform.js)
  const detachPart = S.dyn === 'multibody' ? (id) => {
    const P = SUV_PARTS.find((q) => q.id === id);
    return P && partsOf(c)[id]?.attached ? detach(c, P, 0, hit?.n ? hit.n.map((x) => -x) : [0, 0, 0]) : null;
  } : null;
  W.debris = tearOff(c, { d, dir, u0: u0 ?? dv, lat: blow.lat, nOut: hit?.n ?? null, detachPart });
  // what it can still do: a top speed, a pull to the side of the bent or broken front wheel, a drag
  const side = right ? -1 : 1; // (steer +: to the left)
  if (W.wheels[corner] > was) {
    const front2 = corner < 2;
    W.pull = Math.max(-0.45, Math.min(0.45, W.pull + side * (W.wheels[corner] === 2 ? 0.25 : 0.07) * (front2 ? 1 : 0.5)));
    if (W.wheels[corner] === 2) W.drag = Math.max(W.drag, 0.3);
  }
  const worst = Math.max(...W.wheels);
  W.vmax = Math.min(W.vmax, Math.max(6, 36 - 2 * d), W.radiator ? 20 : Infinity, worst === 2 ? 5 : worst === 1 ? 16 : Infinity, W.engine ? 0 : Infinity);
  const w = c.world;
  w?.events?.push({ type: 'carDamage', pos: [c.x, c.y, c.z], time: w.time ?? 0, name: c.label ?? 'car', dv, crush: W.crush, engine: W.engine, radiator: W.radiator, wheels: W.wheels.slice(), airbags: W.airbags });
  return W;
}

/**
 * What a crash left it able to do, on whoever's hands and feet are on its controls (an AI's, yours:
 * player/carDrive.js): no throttle past its top speed, the steering pulled to one side, a broken
 * wheel dragging. From the input as set (c.input.raw), so it does not build up over steps.
 */
export function wreckInput(c) {
  const W = c.wreck, I = c.input;
  if (!W || !I) return;
  const raw = I.raw ?? I;
  const v = Math.abs(c.u ?? Math.hypot(c.vx ?? 0, c.vz ?? 0));
  const out = { ...raw, raw };
  const k = Math.min(1, v / 5);
  out.steer = Math.max(-1, Math.min(1, (raw.steer ?? 0) + W.pull * k));
  if (Number.isFinite(W.vmax)) out.throttle = Math.min(raw.throttle ?? 0, Math.max(0, (W.vmax - v) * 0.4));
  if (W.drag > 0 && v > 0.3) out.brake = Math.max(raw.brake ?? 0, W.drag);
  // (its steering and its engine hit, piece by piece: vehicles/core/damage.js)
  if (W.parts) partsInput(c, out);
  c.input = out;
}

/**
 * Each step after a crash: steam from a holed radiator (white, thinning over a minute or two),
 * smoke from a dead engine's bay (grey, a while), into the air over the bonnet; a car without the
 * SUV's coolant model seizes once its coolant is gone.
 */
export function stepWreck(sim, c, dt) {
  const W = c.wreck;
  if (!W) return;
  if (W.radiator && !W.engine && c.running && c.spec?.dyn !== 'multibody') {
    W.coolant = Math.max(0, (W.coolant ?? 1) - dt / 120);
    if (W.coolant <= 0) {
      W.engine = true;
      W.why = 'the engine seized (no coolant)';
      stopEngine(c, W.why);
      c.dead = true;
      c.why = W.why;
    }
  }
  // what runs out of it onto the ground: coolant, oil (sim/crashDeform.js)
  stepLeak(c, dt);
  W.steam = Math.max(0, W.steam - dt / 90);
  W.smoke = Math.max(0, W.smoke - dt / 240);
  const w = sim.world;
  if ((W.steam <= 0 && W.smoke <= 0) || !w?.smoke || !sim.airCellAt) return;
  // (the place's air held by a film, sim/simulation.js thermoHold: nothing carries it off or thins
  // it, so what is put in piles up in the cells it passes; a steaming van left a wall of it along
  // the road, 0.03 kg/m³ and growing while it stood)
  if (sim.thermoHold) return;
  const S = c.spec;
  const p = carToWorld(c, [(S.L ?? 4.5) * 0.36, (S.H ?? 1.5) * 0.75, 0]);
  const a = sim.airCellAt(p[0], p[1], p[2]);
  if (a < 0) return;
  // kg/s: ~1 g/s of steam (enough to see over the bonnet), a little soot from the bay
  const st = 1e-3 * W.steam * dt, sm = 4e-4 * W.smoke * dt;
  w.smoke[a] += st + sm;
  const col = (st * 0.92 + sm * 0.3);
  if (w.smokeR) {
    w.smokeR[a] += col;
    w.smokeG[a] += col;
    w.smokeB[a] += col + st * 0.03;
  }
}
