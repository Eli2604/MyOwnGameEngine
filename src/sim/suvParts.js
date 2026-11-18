import { SUV_PARTS } from '../models/suv.js';
import { carRot } from './carPhysics.js';

/**
 * The SUV's parts in a crash (docs/plans/PLAN1.md 11 steps 7, 9, 10): what each takes, dents, swings and tears.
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
 */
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
    spin: [(Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4], ground: c.y, rest: false, t: w?.time ?? 0,
  };
  if (w) (w.carParts ??= []).push(rec);
  w?.events?.push({ type: 'carPartOff', pos: pw.slice(), time: w.time ?? 0, name: c.label ?? 'car', part: P.id });
  return rec;
}

/** Every step: the hinged parts that are not latched swing; the parts that came off fall and come to rest. */
export function stepSuvParts(c, dt) {
  const S = partsOf(c);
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
