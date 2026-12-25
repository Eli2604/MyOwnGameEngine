import { waterBody, RHO_W } from './waterBody.js';
import { waterStirAt } from './stirrers.js';
import { PuddleField } from './rainPuddles.js';
import { setMassProps } from '../physics/vehicleCore.js';
import { HingeJoint } from '../physics/joints.js';
import { fling } from './flung.js';
import { simRandom } from './rng.js';
import { MAT } from './materials.js';
import FLOW from '../files/rules/voxelFlow.json' with { type: 'json' };
import { stepCisterns, cisternAt, drawFrom } from './cisterns.js';

/**
 * Water with weight and force (PLAN3 FL): the water of the voxel world carries
 * its mass and its momentum into the mechanics, through the one water (sim/waterBody.js), the one
 * current (sim/stirrers.js waterStirAt: the rivers', the whirlpools' and the shallow-water sheet's own
 * velocity, sim/runoff.js) and the one rigid-body world (physics/simPhysics.js, the furniture's bodies).
 *
 *  - **The flow pushes.** physics/forces.js buoyancy drags every body in the water by its velocity
 *    relative to the current, plus the form drag of the part under, ½·ρ·Cd·A·|u − v|·(u − v): a crate
 *    in a stream is carried, a flood's surge shoves and floats the furniture. A body asleep in water
 *    that starts to run is woken (every WAKE_DT s). A car in water (its chassis is not buoyant: the
 *    tyres' own model) gets the lift of its hull's volume under the water and the flow's drag here
 *    (carWater, FEAT-26: in the sheet and in the voxel water alike; carsInWater wakes it).
 *  - **Hydrostatic pressure** on a face by depth: F = ½·ρ·g·b·(d₁² − d₂²) (the water on both sides),
 *    its moment about a hinge at the top, ρ·g·b·(d²·H/2 − d³/6) (hydrostatic, hingeMoment).
 *  - **Containers** (a furniture piece whose def has `holds`: a bucket, a water butt, a tipping
 *    trough): they catch what pours into their mouth (a spout's stream, a jet's drops, the rain on
 *    their opening, the water they stand in over their rim), get heavier by it (the body's mass is
 *    its own plus the water's, its weight put at the water's middle), the water lags behind a
 *    shove as its first sloshing mode (ω² = g·k/R·tanh(k·H/R), k = 1.841, damped), and what no
 *    longer fits as it tilts (heldVolume: the water under the lip's level, integrated across its
 *    mouth) pours out over the lip as a stream of its own. A tipping trough (`hinge`) swings on its
 *    axle when the water's weight passes it, dumps and swings back.
 *  - **Spouts** (w.spouts: a pipe, a pump, a flume's end): a stream of Q m³/s leaving at v; its arc
 *    (x = v·t, y = −½·g·t²) lands in the first container mouth, wheel bucket or water surface under
 *    it; else on the ground as the sheet's water (it runs off with the rest). A flume (its `head`) takes
 *    the water of the water path ending at its head, up to its own Q (FEAT-325: a pond fills only from
 *    its feed, the race it comes from on the terrain); a pond's feed is shut while its flushing gate is open. A flume at
 *    a cistern's outlet takes its water from the cistern (sim/cisterns.js: by its head over the sill, emptying it).
 *  - **Jets** (a hose, a fountain: sim/zoneWater.js drops, each with its kg and its velocity): a drop
 *    that meets a body gives it its momentum kg·(v − v_body) (a hose's 12 kg/s at 25 m/s is ~300 N),
 *    a man in the stream takes the push on his chest: past what he can stand against (JET.knock N
 *    held) he is knocked over (sim/flung.js), wet through. A drop into a container's mouth fills it.
 *  - **Sluice gates** (w.sluices): a leaf of voxels across a channel holding the sheet's water back;
 *    the water's force on it from the depths each side, its moment about its top hinge; at its time
 *    (`openAt`) or past its latch's strength it is let go: the leaf's voxels are taken out of the grid,
 *    it swings up on its hinge under the water's push (I·θ̈ = M_water − m·g·(H/2)·sin θ − c·θ̇), and
 *    the water runs out under it: the reservoir's surge through the shallow-water flow.
 *  - **Water wheels** are sim/river.js's mills (one degree of freedom: a hinge's): undershot, turned
 *    by the current's drag on the paddles (now any current: the sheet's too), and overshot, turned by
 *    the weight of the water a spout fills its buckets with.
 *
 * The cost: nothing without a spout, a container, a sluice or a jet; containers asleep and dry are
 * skipped; the drops are tested against the bodies near the jets only. stepWaterForce's time is in
 * w.waterForceStats.ms.
 *
 *   stepWaterForce(sim, dt)          every step (sim/simulation.js, before the rigid bodies step)
 *   hydrostatic(d1, d2, b)           N on a vertical face b m wide, water d1 one side, d2 the other
 *   hingeMoment(d, H, b)             N·m about the top of a face H m high in water d deep
 *   formDrag(du, A, cd)              N in a current of relative speed du
 *   sloshOmega(R, H)                 rad/s, the first sloshing mode of a round container
 *   heldVolume(spec, up)             m³ an open container holds with the world's up at `up` (its frame)
 *   pourIntoSheet(w, x, z, m3)       water onto the ground (the sheet: it runs off)
 *   fillSheet(w, x0, z0, x1, z1, y)  the sheet's water up to level y over a box (a reservoir)
 */
export const G = 9.81;
export const WAKE_DT = 0.25;
export const JET = { knock: 180, hold: 0.35, wet: 0.5, push: 1 };
export const SLOSH = { zeta: 0.08, k: 1.841, share: 0.45 };
const RHO = RHO_W;

/* ------------------------------------------------------------------ the laws */

/** The net hydrostatic force (N) on a vertical face b m wide with water d1 deep on one side, d2 on the other. */
export function hydrostatic(d1, d2 = 0, b = 1) {
  return 0.5 * RHO * G * b * (Math.max(0, d1) ** 2 - Math.max(0, d2) ** 2);
}

/** The moment (N·m) about the top edge of a vertical face H m high, b wide, standing in water d deep. */
export function hingeMoment(d, H, b = 1) {
  const dm = Math.max(0, Math.min(d, H));
  if (dm <= 0) return 0;
  return RHO * G * b * (d * H * dm - ((d + H) * dm * dm) / 2 + (dm * dm * dm) / 3);
}

/** The form drag (N, signed by du) on A m² in water moving du m/s past it. */
export const formDrag = (du, A, cd = 1.05) => 0.5 * RHO * cd * A * Math.abs(du) * du;

/** The first sloshing mode of water H deep in a round container of radius R (rad/s). */
export function sloshOmega(R, H) {
  const k = SLOSH.k;
  return Math.sqrt(((G * k) / R) * Math.tanh((k * Math.max(0.01, H)) / R));
}

/**
 * m³ an open container holds when the world's up, in its own frame, is `up` (unit): the water under
 * the level of its lowest lip, integrated across its mouth (16 strips). spec { R (round) | hw, hd
 * (a box), H (its inner depth) }. Upright: its volume; tipped past its lip: less; upside down: none.
 */
export function heldVolume(spec, up) {
  const uy = up[1];
  if (uy <= 0.02) return 0;
  const ux = up[0], uz = up[2];
  const s = Math.hypot(ux, uz);
  const H = spec.H;
  if (s < 1e-6) return capacity(spec);
  const t = s / uy; // tan of its tilt
  const dx = ux / s, dz = uz / s; // the way its mouth leans down... its lip on the far side of up's lean
  // the half width of its mouth along the tilt, and the chord across it at each place along it
  const round = spec.R != null;
  const a = round ? spec.R : Math.abs(dx) * spec.hw + Math.abs(dz) * spec.hd;
  const area = round ? Math.PI * spec.R * spec.R : 4 * spec.hw * spec.hd;
  const N = 16;
  let V = 0;
  for (let k = 0; k < N; k++) {
    const x = -a + ((k + 0.5) / N) * 2 * a; // along the tilt, from the low lip (−a)
    const chord = round ? 2 * Math.sqrt(Math.max(0, a * a - x * x)) : area / (2 * a);
    const z = H - (x + a) * t; // the water's depth there (the surface level with the low lip)
    V += chord * Math.min(H, Math.max(0, z)) * ((2 * a) / N);
  }
  return V;
}
export const capacity = (spec) => (spec.R != null ? Math.PI * spec.R * spec.R : 4 * spec.hw * spec.hd) * spec.H;
const mouthArea = (spec) => (spec.R != null ? Math.PI * spec.R * spec.R : 4 * spec.hw * spec.hd);

/* ------------------------------------------------------------------ the sheet (water on the ground) */

/** The world's sheet of water on the ground (sim/rainPuddles.js PuddleField), made if there is none. */
export function sheetOf(w) {
  if (!w.puddles) w.puddles = new PuddleField(w, 0, { open: !w.closedEdges });
  return w.puddles;
}

/** m3 of water onto the ground at (x, z): the sheet's (it runs off, soaks in, into a pond). */
export function pourIntoSheet(w, x, z, m3) {
  if (!(m3 > 0)) return 0;
  const P = sheetOf(w);
  const cx = Math.floor(x / P.h), cz = Math.floor(z / P.h);
  if (cx < 0 || cz < 0 || cx >= P.nx || cz >= P.nz) return 0;
  const c = cx + P.nx * cz;
  if (P.top[c] < 0) return 0;
  P.depth[c] += m3 / (P.h * P.h);
  P.total += m3;
  return m3;
}

/** The sheet's water up to level y over the box [x0, x1] × [z0, z1] (a reservoir, a flooded yard): m³ put in. */
export function fillSheet(w, x0, z0, x1, z1, y) {
  const P = sheetOf(w);
  let V = 0;
  for (let cz = Math.max(0, Math.floor(z0 / P.h)); cz <= Math.min(P.nz - 1, Math.floor(z1 / P.h)); cz++)
    for (let cx = Math.max(0, Math.floor(x0 / P.h)); cx <= Math.min(P.nx - 1, Math.floor(x1 / P.h)); cx++) {
      const c = cx + P.nx * cz;
      if (P.top[c] < 0 || P.sink[c]) continue;
      const d = y - P.base[c] - P.depth[c];
      if (d <= 0) continue;
      P.depth[c] += d;
      V += d * P.h * P.h;
    }
  P.total += V;
  P.version++;
  return V;
}

/** The depth of the water standing at (x, z) over the height y0 (m: 0 none): the sheet's or a pond's. */
function depthOver(w, x, z, y0) {
  const W = waterBody(w, x, z, { flow: false });
  return W ? Math.max(0, W.surface - y0) : 0;
}

/* ------------------------------------------------------------------ containers */

function initContainers(sim) {
  const w = sim.world;
  const list = [];
  for (const P of w.furniture ?? []) {
    const H = P.def?.holds;
    if (!H || !P.body) continue;
    const C = { P, spec: H, V: Math.max(0, Math.min(capacity(H), (P.fill ?? 0) * capacity(H))), dry: P.body.mass, s: [0, 0], sv: [0, 0], lastV: null, pour: null, poured: 0, caught: 0, rain: 0 };
    P.container = C;
    if (H.hinge && !P.hinge) {
      // (a tipping trough: on its axle, held to the world; its frame's axle point and axis)
      const a = P.body.shapeToWorld(H.hinge.p, [0, 0, 0]);
      const ax = P.body.R;
      const l = H.hinge.axis;
      const axis = [ax[0] * l[0] + ax[1] * l[1] + ax[2] * l[2], ax[3] * l[0] + ax[4] * l[1] + ax[5] * l[2], ax[6] * l[0] + ax[7] * l[1] + ax[8] * l[2]];
      P.hinge = new HingeJoint(P.body, null, a, axis, { lower: H.hinge.lower ?? null, upper: H.hinge.upper ?? null, friction: H.hinge.friction ?? 2 });
      sim.rigid.physics.addJoint(P.hinge);
      P.body.canSleep = false;
      P.body.wake();
    }
    list.push(C);
  }
  w.containers = list;
}

/** The world's up in body b's frame. */
function upIn(b, out = [0, 0, 0]) {
  const R = b.R;
  out[0] = R[3];
  out[1] = R[4];
  out[2] = R[5];
  return out;
}

/** The centre of container C's mouth (world) and its rim height. */
function mouthOf(C, out = [0, 0, 0]) {
  const S = C.spec;
  return C.P.body.shapeToWorld([S.c?.[0] ?? 0, S.y0 + S.H, S.c?.[2] ?? 0], out);
}

/** Does the point q (world) fall into C's mouth (within its rim, at about its height)? */
function inMouth(C, q, slack = 0.08) {
  const b = C.P.body;
  if (b.R[4] < 0.5) return false;
  const S = C.spec;
  const L = b.toLocal(q, [0, 0, 0]);
  // (toLocal is the body's frame about its centre of mass: back to the shape's)
  for (let a = 0; a < 3; a++) L[a] -= b.shapeOffset[a];
  const x = L[0] - (S.c?.[0] ?? 0), z = L[2] - (S.c?.[2] ?? 0);
  const inside = S.R != null ? x * x + z * z < S.R * S.R : Math.abs(x) < S.hw && Math.abs(z) < S.hd;
  return inside && L[1] < S.y0 + S.H + slack && L[1] > S.y0 - 0.05;
}

/** m³ into container C (what does not fit spills over: the caller's). → what it took. */
function fillContainer(C, m3) {
  const room = Math.max(0, capacity(C.spec) - C.V);
  const t = Math.min(room, m3);
  C.V += t;
  return t;
}

/** Its mass now: its own and the water's (the inertia scaled with it). */
function weighContainer(C) {
  const b = C.P.body;
  const m = C.dry + C.V * RHO;
  if (Math.abs(m - b.mass) < 0.01 + 0.002 * m) return;
  const k = m / b.mass;
  setMassProps(b, m, b.com, b.Ilocal.map((v) => v * k));
  C.P.mass = m;
}

/** The water's weight at its middle (its own place in the container, lagged by the slosh), as a force each substep. */
function waterWeight(C) {
  return (b) => {
    if (C.V <= 0) return;
    const S = C.spec;
    const m = C.V * RHO;
    const up = upIn(b, UP);
    // its middle: over the floor at half its depth, towards the low side as it tilts, and the slosh
    const fill = C.V / capacity(S);
    const half = (S.H * fill) / 2;
    const lean = Math.hypot(up[0], up[2]);
    // (the free surface: the water runs to the low side, its middle shifted by a²·tanθ / (3·d) for a
    // box (R²·tanθ / (4·d) round), a its half width along the tilt, d its depth: no more than half way)
    const a = S.R ?? (lean > 1e-4 ? (Math.abs(up[0]) * S.hw + Math.abs(up[2]) * S.hd) / lean : S.hw);
    const tan = lean / Math.max(0.05, up[1]);
    const off = lean > 1e-4 ? -Math.min(a * 0.5, (a * a * tan) / ((S.R != null ? 4 : 3) * Math.max(0.01, S.H * fill))) / lean : 0;
    LOC[0] = (S.c?.[0] ?? 0) + up[0] * off;
    LOC[1] = S.y0 + half;
    LOC[2] = (S.c?.[2] ?? 0) + up[2] * off;
    b.shapeToWorld(LOC, P3);
    P3[0] += C.s[0];
    P3[2] += C.s[1];
    // the weight there, less what gravity already put on the body's whole mass at its middle for it
    b.applyForce([0, -m * G, 0], P3);
    b.applyForce([0, m * G, 0], b.pos);
  };
}
const UP = [0, 0, 0], LOC = [0, 0, 0], P3 = [0, 0, 0];

function stepContainers(sim, dt) {
  const w = sim.world;
  const rain = Math.max(0, (sim.weather?.rain ?? 0) / 3.6e6) * ((sim.weather?.ambient ?? 10) > 0 ? 1 : 0); // m/s of water
  for (const C of w.containers) {
    const P = C.P, b = P.body;
    if (P.state && P.state !== 'ok') continue;
    if (!C.gen) {
      C.gen = waterWeight(C);
      b.forceGenerators.push(C.gen);
    }
    const S = C.spec;
    // the rain on its mouth
    if (rain > 0) {
      const up = b.R[4];
      if (up > 0) {
        const got = fillContainer(C, rain * mouthArea(S) * up * dt);
        C.rain += got;
        if (got > 0 && b.sleeping && C.V * RHO > 0.2 * C.dry) b.wake();
      }
    }
    // standing in water over its rim: it fills over the rim (a weir: Q = 1.7·L·Δh^1.5)
    const M = mouthOf(C, P3);
    const W = waterBody(w, M[0], M[2], { flow: false });
    if (W && W.surface > M[1] && b.R[4] > 0.5) {
      const L = S.R != null ? 2 * Math.PI * S.R : 4 * (S.hw + S.hd);
      fillContainer(C, 1.7 * L * Math.min(0.3, W.surface - M[1]) ** 1.5 * dt);
    }
    // the slosh: the water's middle lags behind the container's shove (its first mode)
    const v = b.vel;
    if (C.lastV && C.V > 0) {
      const R = S.R ?? Math.max(S.hw, S.hd);
      const om = sloshOmega(R, (C.V / capacity(S)) * S.H);
      for (let a = 0; a < 2; a++) {
        const acc = (v[a * 2] - C.lastV[a]) / Math.max(1e-4, dt);
        const sa = -om * om * C.s[a] - 2 * SLOSH.zeta * om * C.sv[a] - SLOSH.share * acc;
        C.sv[a] += sa * dt;
        C.s[a] += C.sv[a] * dt;
        const lim = R * 0.6;
        if (C.s[a] > lim) (C.s[a] = lim), (C.sv[a] = 0);
        else if (C.s[a] < -lim) (C.s[a] = -lim), (C.sv[a] = 0);
      }
    }
    C.lastV = [v[0], v[2]];
    // tipped: what no longer fits pours out over its low lip
    const hold = heldVolume(S, upIn(b, UP));
    C.held = hold;
    if (C.V > hold + 1e-6) {
      // (over the lip as over a weir: Q = 1.7·L·Δh^1.5, Δh the water standing over the lip's level; a
      // tipping trough turns on while it spills, rather than giving it all at once)
      const ex = C.V - hold;
      const L = S.R != null ? 1.2 * S.R : 2 * Math.max(S.hw, S.hd);
      const dh = ex / Math.max(1e-4, mouthArea(S) * Math.max(0.2, b.R[4]));
      const out = Math.min(ex, Math.max(1.7 * L * dh ** 1.5 * dt, hold <= 0 ? ex * Math.min(1, dt / 0.4) : 0));
      C.V -= out;
      C.poured += out;
      const lip = lipOf(C);
      C.pour = { p: lip, Q: out / Math.max(1e-4, dt), t: w.time ?? 0 };
      // where it lands: in another container under it, else on the ground (it runs off)
      landPour(sim, C, lip, out);
      if (b.sleeping) b.wake();
    } else if (C.pour && (w.time ?? 0) - C.pour.t > 0.3) C.pour = null;
    weighContainer(C);
    C.kg = C.V * RHO;
  }
}

/** Container C's low lip (world): where it pours from as it tilts. */
function lipOf(C) {
  const b = C.P.body;
  const S = C.spec;
  const up = upIn(b, UP);
  const s = Math.hypot(up[0], up[2]) || 1;
  const a = S.R ?? Math.abs(up[0] / s) * S.hw + Math.abs(up[2] / s) * S.hd;
  return b.shapeToWorld([(S.c?.[0] ?? 0) - (up[0] / s) * a, S.y0 + S.H, (S.c?.[2] ?? 0) - (up[2] / s) * a], [0, 0, 0]);
}

/** m3 poured from (container C's lip) p: into a container under it, else onto the ground. */
function landPour(sim, from, p, m3) {
  const w = sim.world;
  for (const C of w.containers) {
    if (C === from) continue;
    const M = mouthOf(C, [0, 0, 0]);
    if (M[1] < p[1] && Math.hypot(M[0] - p[0], M[2] - p[2]) < (C.spec.R ?? Math.max(C.spec.hw, C.spec.hd))) {
      const got = fillContainer(C, m3);
      C.caught += got;
      m3 -= got;
      if (C.P.body.sleeping) C.P.body.wake();
      if (m3 <= 0) return;
    }
  }
  pourIntoSheet(w, p[0], p[2], m3);
}

/* ------------------------------------------------------------------ spouts */

/**
 * The stream of spout S: its arc from S.p at S.v under gravity, to where it lands: a container's
 * mouth, a wheel's top (an overshot wheel's buckets: sim/river.js), or the ground / a water surface.
 * → { kind: 'container' | 'wheel' | 'ground', C?, mill?, p, path }.
 */
export function streamOf(sim, S) {
  const w = sim.world;
  const path = [S.p.slice()];
  const p = S.p.slice(), v = S.v.slice();
  const h = 0.02;
  for (let k = 0; k < 400; k++) {
    v[1] -= G * h;
    for (let a = 0; a < 3; a++) p[a] += v[a] * h;
    if (k % 3 === 2) path.push(p.slice());
    for (const C of w.containers ?? []) if (inMouth(C, p, 0.02)) return { kind: 'container', C, p: p.slice(), path: [...path, p.slice()] };
    for (const m of w.mills ?? []) {
      if (m.kind !== 'overshot') continue;
      const d = [p[0] - m.p[0], p[1] - m.p[1], p[2] - m.p[2]];
      const along = d[0] * m.axis[0] + d[2] * m.axis[2];
      const r = Math.hypot(d[0] - m.axis[0] * along, d[1], d[2] - m.axis[2] * along);
      if (Math.abs(along) < m.width / 2 && r < m.radius && d[1] > 0) return { kind: 'wheel', mill: m, p: p.slice(), path: [...path, p.slice()] };
    }
    const i = w.voxelAt(p[0], p[1], p[2]);
    if (p[1] < 0 || (i >= 0 && w.mat[i])) return { kind: 'ground', p: p.slice(), path: [...path, p.slice()] };
    const W = k % 2 ? waterBody(w, p[0], p[2], { flow: false }) : null;
    if (W && W.surface >= p[1]) return { kind: 'ground', p: p.slice(), path: [...path, p.slice()] };
  }
  return { kind: 'ground', p, path };
}

/**
 * The flushing gate of the pond a feed pours into (FEAT-325: a flume of its own, its lip over the pond; or the pond's
 * own stream, of the gate's object): null, none.
 */
function feedGate(w, S) {
  const P = (w.ponds ?? []).find((r) => S.p[0] > r.min[0] - 0.5 && S.p[0] < r.max[0] + 0.5 && S.p[2] > r.min[1] - 0.5 && S.p[2] < r.max[1] + 0.5);
  const owner = P ? P.owner : S.owner;
  return (w.sluices ?? []).find((g) => g.owner === owner) ?? null;
}

/**
 * The water path whose end is at a flume's head (FEAT-325): its last station within reach m of it across and rise m
 * of its height; the nearest. null: none (the flume carries its own flow).
 */
export function pathEndingAt(rivers, head, reach = 1.5, rise = 1.2) {
  let best = null, bd = reach;
  for (const r of rivers ?? []) {
    const L = r.stations?.[r.stations.length - 1];
    if (!L) continue;
    const d = Math.hypot(L.p[0] - head[0], L.p[2] - head[2]);
    if (d <= bd && Math.abs(L.p[1] - head[1]) < rise) (best = r), (bd = d);
  }
  return best;
}

/** m³/s a spout pours now: a flume's, what the water path at its head brings, up to its own; else its own. */
export const spoutFlow = (S) => (S.source ? Math.min(S.Q, Math.max(0, S.source.Qout ?? S.source.flow ?? 0)) : S.Q);

function stepSpouts(sim, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  for (const S of w.spouts) {
    // (a pond's feed: shut while its flushing gate is open, sim/waterForce.js stepSluices)
    if (S.feed && S.sluice === undefined) S.sluice = feedGate(w, S);
    // (a flume: its water from the cistern whose outlet is at its head, or the path ending there, FEAT-325)
    if (S.head && S.source === undefined) S.source = cisternAt(w.cisterns, S.head) ?? pathEndingAt(w.rivers, S.head);
    const Q = (S.Qnow = spoutFlow(S));
    if (S.on === false || !(Q > 0) || (S.from != null && now < S.from) || (S.until != null && now > S.until) || (S.feed && S.sluice?.open)) {
      S.flowing = false;
      continue;
    }
    S.flowing = true;
    // (its stream again every half second, or at once when what it fed moves)
    if (!S.stream || now - S.streamT > 0.5 || (S.stream.C && !S.stream.C.P.body.sleeping)) {
      S.stream = streamOf(sim, S);
      S.streamT = now;
    }
    // (from a cistern: what it holds over its outlet's sill, taken out of it: sim/cisterns.js)
    const m3 = S.source?.cistern ? drawFrom(w, S.source, Q * dt) : Q * dt;
    if (S.source?.cistern) S.Qnow = m3 / dt;
    const T = S.stream;
    if (T.kind === 'container') {
      const got = fillContainer(T.C, m3);
      T.C.caught += got;
      if (T.C.P.body.sleeping && got > 0) T.C.P.body.wake();
      if (m3 - got > 0) landPour(sim, T.C, mouthOf(T.C, [0, 0, 0]), m3 - got);
    } else if (T.kind === 'wheel') {
      // into the bucket under it (sim/river.js stepMill fills and empties them)
      T.mill.inflow = (T.mill.inflow ?? 0) + m3;
      T.mill.inflowAt = T.p;
    } else if (S.spread > 0) {
      // (a wide stream: a culvert's mouth, a flume's lip: across its width)
      const n = Math.max(1, Math.round(S.spread / w.h));
      const a = S.across ?? [0, 0, 1];
      for (let k = 0; k < n; k++) {
        const o = ((k + 0.5) / n - 0.5) * S.spread;
        pourIntoSheet(w, T.p[0] + a[0] * o, T.p[2] + a[2] * o, m3 / n);
      }
    } else pourIntoSheet(w, T.p[0], T.p[2], m3);
  }
}

/* ------------------------------------------------------------------ jets: the drops' momentum */

function stepJetHits(sim, dt) {
  const w = sim.world;
  const drops = w.waterDrops;
  if (!drops?.length) return;
  // the targets near the jets: the bodies (the furniture's, the loose things'), the men
  const jets = (w.waterJets ?? []).filter((J) => J.push);
  if (!jets.length) return;
  const near = (p, r) => jets.some((J) => Math.hypot(p[0] - J.p[0], p[2] - J.p[2]) < r);
  const bodies = [];
  for (const P of w.furniture ?? []) if (P.state === 'ok' && P.body && near(P.body.pos, 40)) bodies.push(P.body);
  for (const [, b] of w.rigid?.loose ?? []) if (near(b.pos, 40)) bodies.push(b);
  const men = (w.enemies ?? []).filter((e) => !e.dead && e.p && !e.thrown && !e.vehicle && !e.inCar && near(e.p, 40));
  for (const e of men) e._jet = (e._jet ?? 0) * Math.exp(-dt / JET.hold);
  const st = (w.waterForceStats.jet ??= { hits: 0, N: 0, knocked: 0 });
  let n = 0;
  let impulse = 0;
  for (const d of drops) {
    let hit = false;
    if (d.age > 0.03 && Math.hypot(d.v[0], d.v[2]) > 2) {
      for (const b of bodies) {
        const A = b.aabb;
        if (d.p[0] < A[0] - 0.03 || d.p[0] > A[3] + 0.03 || d.p[1] < A[1] - 0.03 || d.p[1] > A[4] + 0.03 || d.p[2] < A[2] - 0.03 || d.p[2] > A[5] + 0.03) continue;
        const vb = b.velocityAt(d.p, [0, 0, 0]);
        const J = [0, 1, 2].map((a) => d.kg * (d.v[a] - vb[a]) * JET.push);
        J[1] = Math.max(0, J[1]); // (water does not pull it down: it spreads off it)
        b.applyImpulse(J, d.p);
        if (b.sleeping) b.wake();
        impulse += Math.hypot(J[0], J[2]);
        // a container's mouth: it goes in
        const C = b.userData?.furniture?.container;
        if (C && inMouth(C, d.p, 0.1)) fillContainer(C, d.kg / RHO);
        hit = true;
        break;
      }
      if (!hit)
        for (const e of men) {
          const dx = d.p[0] - e.p[0], dz = d.p[2] - e.p[2];
          if (dx * dx + dz * dz > 0.3 * 0.3 || d.p[1] < e.p[1] || d.p[1] > e.p[1] + 1.8) continue;
          const J = d.kg * Math.hypot(d.v[0], d.v[2]);
          e._jet += J;
          e._jetDir = [d.v[0], d.v[2]];
          e.wetT = w.time;
          e.gearWet = true;
          impulse += J;
          hit = true;
          break;
        }
    }
    if (hit) {
      // (it splashes off: down and to the sides, slowly; it lands and wets what is under it)
      st.hits++;
      d.v = [d.v[0] * -0.08 + (simRandom() - 0.5) * 1.5, Math.abs(d.v[1]) * 0.1 + simRandom() * 0.6, d.v[2] * -0.08 + (simRandom() - 0.5) * 1.5];
      d.age = Math.max(d.age, 0.2);
    }
    n++;
  }
  st.N = impulse / Math.max(1e-4, dt);
  // a man pushed past what he can stand against goes over (the push held over JET.hold s: F·τ)
  for (const e of men) {
    if (e._jet > JET.knock * JET.hold) {
      const L = Math.hypot(e._jetDir[0], e._jetDir[1]) || 1;
      const s = Math.min(3, e._jet / 80);
      fling(sim, e, { v: [(e._jetDir[0] / L) * s, 0.6, (e._jetDir[1] / L) * s], cause: 'push', stun: 2.5, phase: 'ground' });
      (w.events ??= []).push({ type: 'knockedByWater', pos: e.p.slice(), time: w.time ?? 0, name: `${e.name ?? 'a man'} knocked over by the hose` });
      e._jet = 0;
      st.knocked++;
    }
  }
}

/* ------------------------------------------------------------------ sluice gates */

function stepSluices(sim, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  for (const S of w.sluices) {
    const b = S.width, H = S.height;
    // the depths each side of the leaf, over its sill
    const up0 = depthOver(w, S.p[0] - S.n[0] * 0.5, S.p[2] - S.n[2] * 0.5, S.y0);
    const dn0 = depthOver(w, S.p[0] + S.n[0] * 0.6, S.p[2] + S.n[2] * 0.6, S.y0);
    // (the levels as the leaf feels them: the sheet's sloshing smoothed over its lag, FEAT-298: unsmoothed, every
    // wave of the surge flung it open and shut)
    const k = S.lag > 0 && S.up != null ? Math.min(1, dt / S.lag) : 1;
    const up = (S.up = S.up == null ? up0 : S.up + (up0 - S.up) * k);
    const dn = (S.down = S.down == null ? dn0 : S.down + (dn0 - S.down) * k);
    S.force = hydrostatic(up, dn, b);
    if (!S.open) {
      S.moment = hingeMoment(up, H, b) - hingeMoment(dn, H, b);
      if ((S.openAt != null && now >= S.openAt && !S.openedAt) || S.force > S.latch || S.release) release(sim, S);
      continue;
    }
    // (a lock's gate: its keeper swings it open and shuts it; a gate on a water path, let go, is drawn up clear of the
    // path's water, which runs under it as sim/pathReaches.js has it)
    if (S.keeper || S.path) {
      if (S.shutNow) {
        S.shutNow = false;
        shut(sim, S);
        continue;
      }
      S.omega = S.angle < S.stop ? 0.4 : 0;
      S.angle = Math.min(S.stop, S.angle + S.omega * dt);
      continue;
    }
    // (a flushing gate: the reservoir run down, it swings shut on its own weight and its latch catches it;
    // the pond fills again from its stream and lets it go again when the water's push beats the latch)
    if (S.reclose && up < S.reclose && now - S.openedAt > 8 && S.angle < 0.1 && Math.abs(S.omega) < 0.2) {
      shut(sim, S);
      continue;
    }
    // open: it swings on its top hinge. The water's push on it: the hydrostatic moment of the leaf's
    // face as it stands now (its projected height), and the momentum of the water running under it
    const c = Math.cos(S.angle);
    const Hp = H * Math.max(0.05, c);
    const U = waterStirAt(w, S.p[0] + S.n[0] * 0.3, S.p[2] + S.n[2] * 0.3, [0, 0]);
    const un0 = Math.max(0, U[0] * S.n[0] + U[1] * S.n[2]);
    const un = (S.un = S.un == null ? un0 : S.un + (un0 - S.un) * k);
    const gap = H * (1 - c); // (how far its foot has swung up off the sill)
    const wet = Math.max(0, Math.min(Hp, up - gap));
    const Mw = (hingeMoment(up - gap, Hp, b) - hingeMoment(dn - gap, Hp, b)) * c + RHO * un * un * b * wet * (H - wet / 2) * c;
    // (the water round its wetted part: carried with it (added mass, ρ·π·b²/4 a metre of leaf, at r from the
    // hinge: ∫r² dr) and dragging on it as it swings (½·ρ·Cd·b·∫(ω·r)²·r dr): a flap in water swings slow and
    // settles where the flow under it holds it up, FEAT-298)
    const wetAll = Math.max(0, Math.min(H, Math.max(up, dn) - gap) / Math.max(0.05, c));
    const r1 = Math.max(0, H - wetAll);
    const I = (S.mass * H * H) / 3 + (S.added ?? 0) * RHO * Math.PI * (b * b / 4) * (H ** 3 - r1 ** 3) / 3;
    const Md = 0.5 * RHO * (S.drag ?? 0) * b * S.omega * Math.abs(S.omega) * (H ** 4 - r1 ** 4) / 4;
    const Mg = S.mass * G * (H / 2) * Math.sin(S.angle);
    S.omega += ((Mw - Mg - Md - S.damping * S.omega) / I) * dt;
    S.angle = Math.max(0, Math.min(S.stop, S.angle + S.omega * dt));
    if (S.angle >= S.stop && S.omega > 0) S.omega = 0;
    if (S.angle <= 0 && S.omega < 0) S.omega = 0;
    S.moment = Mw;
  }
}

/** Sluice S shut again: its leaf's planks back in the grid (where nothing else is now), the sheet laid again. */
function shut(sim, S) {
  const w = sim.world;
  S.open = false;
  S.release = false;
  S.angle = 0;
  S.omega = 0;
  for (const i of S.planks ?? []) if (!w.mat[i]) w.setVoxel(i, MAT.wood, { temp: w.ambient ?? 15, variation: 0.1 });
  S.planks = [];
  w.listDirty = true;
  w.geomVersion = (w.geomVersion ?? 0) + 1;
  if (w.puddles) {
    w.puddles.layout(w);
    w.puddles.seenGeom = w.geomVersion;
    w.puddles.laidT = w.time ?? 0;
  }
  S.shutAt = w.time ?? 0;
  (w.events ??= []).push({ type: 'sluice', pos: S.p.slice(), time: w.time ?? 0, name: `${S.label ?? 'sluice gate'} swung shut: the latch holds it while the pond fills again` });
}

/** Let sluice S go: its leaf's voxels out of the grid (it is drawn swinging: render/waterForce.js), the sheet laid again. */
function release(sim, S) {
  const w = sim.world;
  S.open = true;
  S.openedAt = w.time ?? 0;
  S.angle = 0;
  S.omega = 0;
  // (the leaf's planks: the wood in its box)
  const L = S.leaf, h = w.h;
  if (L)
    for (let z = Math.floor((L.min[2] - h / 2) / h); z <= Math.floor((L.max[2] + h / 2 - 1e-6) / h); z++)
      for (let y = Math.max(0, Math.floor(L.min[1] / h)); y <= Math.floor((L.max[1] - 1e-6) / h); y++)
        for (let x = Math.floor((L.min[0] - h / 2) / h); x <= Math.floor((L.max[0] + h / 2 - 1e-6) / h); x++) {
          if (x < 0 || z < 0 || x >= w.nx || z >= w.nz || y >= w.ny) continue;
          const i = x + w.nx * (y + w.ny * z);
          if (w.mat[i] !== MAT.wood) continue;
          (S.planks ??= []).push(i);
          w.clearVoxel(i);
        }
  w.listDirty = true;
  w.geomVersion = (w.geomVersion ?? 0) + 1;
  if (w.puddles) {
    w.puddles.layout(w);
    w.puddles.seenGeom = w.geomVersion;
    w.puddles.laidT = w.time ?? 0;
  }
  (w.events ??= []).push({ type: 'sluice', pos: S.p.slice(), time: w.time ?? 0, name: `${S.label ?? 'sluice gate'} let go: the water behind it pushes it open (${Math.round(S.force / 1000)} kN on it)` });
}

/* ------------------------------------------------------------------ the flood: waking what it reaches, cars */

function wakeInWater(sim) {
  const w = sim.world;
  const P = w.puddles;
  if (!P?.vx || !(P.total > 0)) return;
  const wet = (x, z) => {
    const cx = Math.floor(x / P.h), cz = Math.floor(z / P.h);
    if (cx < 0 || cz < 0 || cx >= P.nx || cz >= P.nz) return 0;
    const c = cx + P.nx * cz;
    return P.depth[c] > 0.03 ? Math.hypot(P.vx[c], P.vz[c]) : 0;
  };
  for (const F of w.furniture ?? []) {
    const b = F.body;
    if (!b?.sleeping || F.state !== 'ok') continue;
    if (wet(b.pos[0], b.pos[2]) > 0.15) b.wake();
  }
  carsInWater(sim);
}

/**
 * The cars standing in water (the sheet's or the voxel water's, FEAT-26): each gets its hull's lift and the current's
 * drag (carWater, once), and a parked one asleep is woken when the water would lift more than voxelFlow.json
 * car.wakeLift of its weight or runs past car.wakeFlow m/s by it.
 */
export function carsInWater(sim) {
  const w = sim.world ?? sim;
  const R = FLOW.car;
  const U = [0, 0];
  for (const c of w.cars ?? []) {
    const B = c.core?.body;
    if (!B) continue;
    const W = waterBody(w, c.x, c.z, { flow: false });
    const base = (c.y ?? B.pos[1]) + R.floor;
    const d = W ? W.surface - base : 0;
    if (d <= 0) continue;
    if (!B._carWater) {
      B._carWater = carWater(w, c);
      B.forceGenerators.push(B._carWater);
    }
    if (!B.sleeping) continue;
    const S = c.spec ?? {};
    const lift = RHO * G * (S.L ?? 4.3) * (S.W ?? 1.8) * Math.min(d, R.sill - R.floor) * R.sealed;
    currentRound(w, B, S.L ?? 4.3, S.W ?? 1.8, U);
    if (lift > R.wakeLift * B.mass * G || Math.hypot(U[0], U[1]) > R.wakeFlow) B.wake();
  }
}

const RT = [0, 0];
/**
 * The current round a hull (out [vx, vz]): the mean of the one current at its two ends and its two sides, `round` m out
 * (voxelFlow.json car.round): the voxel water under a hull is covered and carries no flow of its own.
 */
export function currentRound(w, B, L, Wd, out = [0, 0]) {
  const R = B.R, k = FLOW.car.round, ax = L / 2 + k, az = Wd / 2 + k;
  out[0] = out[1] = 0;
  for (const [a, b] of [[ax, 0], [-ax, 0], [0, az], [0, -az]]) {
    waterStirAt(w, B.pos[0] + R[0] * a + R[2] * b, B.pos[2] + R[6] * a + R[8] * b, RT);
    out[0] += RT[0] / 4;
    out[1] += RT[1] / 4;
  }
  return out;
}

/**
 * A car standing in water: the lift of its hull's volume under the water, per footprint cell (voxelFlow.json car: nx ×
 * nz cells, each at its own corner of the hull and its own water's surface, so it lists and trims as it floats): its
 * sealed lower body from its floor to its sills at `sealed` of its volume, its cabin over the sills at `cabinAir`, that
 * air let out while the water stands over the sills (`cabinFlood` s: a car floats off, then sinks); the water's linear
 * drag against bobbing and the current's form drag on its side or end (cd), at its wet middle. Its tyres are its own:
 * lifted, they bear nothing and grip nothing, so a car that floats is carried off by the current, not shoved.
 */
export function carWater(w, c) {
  const R = FLOW.car;
  const U = [0, 0], loc = [0, 0, 0], X = [0, 0, 0], v = [0, 0, 0], at = [0, 0, 0];
  return (B, dt = 1 / 120) => {
    const S = c.spec ?? {};
    const L = S.L ?? 4.3, Wd = S.W ?? 1.8, H = S.H ?? 1.45;
    const sill = R.sill - R.floor, high = Math.max(sill, H - R.floor), cellA = (L * Wd) / (R.nx * R.nz);
    const air = (c._cabinAir ??= 1);
    const off = B.shapeOffset ?? [0, 0, 0];
    let wetV = 0, cx = 0, cy = 0, cz = 0, over = 0, sub = 0, n = 0, px = 0, pz = 0;
    currentRound(w, B, L, Wd, U);
    for (let i = 0; i < R.nx; i++)
      for (let k = 0; k < R.nz; k++) {
        loc[0] = -L / 2 + ((i + 0.5) * L) / R.nx + off[0];
        loc[1] = R.floor + off[1];
        loc[2] = -Wd / 2 + ((k + 0.5) * Wd) / R.nz + off[2];
        B.toWorld(loc, X);
        const W = waterBody(w, X[0], X[2], { flow: false });
        if (!W) continue;
        const s = Math.min(high, W.surface - X[1]);
        if (s <= 0) continue;
        const V = cellA * (Math.min(s, sill) * R.sealed + Math.max(0, s - sill) * R.cabinAir * air);
        at[0] = X[0];
        at[1] = X[1] + s / 2;
        at[2] = X[2];
        B.velocityAt(at, v);
        const kd = R.drag * RHO * V;
        B.applyForce([kd * (U[0] - v[0]), RHO * G * V - kd * v[1], kd * (U[1] - v[2])], at);
        px += kd * (U[0] - v[0]);
        pz += kd * (U[1] - v[2]);
        wetV += V;
        cx += at[0] * V;
        cy += at[1] * V;
        cz += at[2] * V;
        sub += s;
        n++;
        if (s > sill) over++;
      }
    // (its push, for the tyres' hold at rest: sim/carPhysics.js)
    c.waterPush = null;
    if (!(wetV > 0)) return;
    // the cabin's air let out while the water stands over its sills
    if (over * 2 >= R.nx * R.nz) c._cabinAir = air * Math.exp(-dt / R.cabinFlood);
    // the current's form drag on its side or end, at its wet middle (no more than takes it to the water's speed in the step)
    at[0] = cx / wetV;
    at[1] = cy / wetV;
    at[2] = cz / wetV;
    B.velocityAt(at, v);
    const dx = U[0] - v[0], dz = U[1] - v[2];
    const sp = Math.hypot(dx, dz);
    c.waterPush = [px, pz];
    if (sp < 1e-4) return;
    const fx = Math.abs(dx * B.R[0] + dz * B.R[6]) / sp;
    const A = (fx * Wd + (1 - fx) * L) * (sub / n);
    const k = Math.min(0.5 * RHO * R.cd * A * sp, (B.mass / Math.max(1e-4, dt)) * 0.5);
    B.applyForce([k * dx, 0, k * dz], at);
    c.waterPush[0] += k * dx;
    c.waterPush[1] += k * dz;
  };
}

/* ------------------------------------------------------------------ the step */

export function stepWaterForce(sim, dt) {
  const w = sim.world;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  w.waterForceStats ??= { ms: 0, steps: 0 };
  if (w.furniture?.length && !w.containers && w.furnitureReady && sim.rigid) initContainers(sim);
  if (w.spouts?.length && !w.containers) w.containers = [];
  // a reservoir's water, once the world is whole: the sheet's up to its level
  if (w.reservoirsPending) {
    for (const r of w.reservoirsPending) fillSheet(w, r.min[0], r.min[1], r.max[0], r.max[1], r.level);
    // (kept: the ponds their feeds find their gates by)
    w.ponds = [...(w.ponds ?? []), ...w.reservoirsPending];
    w.reservoirsPending = null;
  }
  // the hoses: on and off at their times
  for (const J of w.waterJets ?? []) if (J.push && (J.from != null || J.until != null)) J.on = (J.from == null || (w.time ?? 0) >= J.from) && (J.until == null || (w.time ?? 0) < J.until);
  if (w.containers?.length) stepContainers(sim, dt);
  // (the cisterns: their water, their keepers, what their outlets pass, their refill: sim/cisterns.js)
  if (w.cisterns?.length) {
    sheetOf(w);
    stepCisterns(w, dt, (p) => pathEndingAt(w.rivers, p));
  }
  if (w.spouts?.length) stepSpouts(sim, dt);
  if (w.sluices?.length) stepSluices(sim, dt);
  if (w.waterDrops?.length) stepJetHits(sim, dt);
  // an overshot wheel's buckets spill near its foot: into the race or onto the ground under it
  for (const m of w.mills ?? []) {
    if (!(m.spilled > 0)) continue;
    const t = [m.axis[2], 0, -m.axis[0]];
    const k = (m.turn ?? -1) < 0 ? 0.6 : -0.6;
    pourIntoSheet(w, m.p[0] + t[0] * k * m.radius, m.p[2] + t[2] * k * m.radius, m.spilled);
    m.spilled = 0;
  }
  w._wakeAcc = (w._wakeAcc ?? 0) + dt;
  if (w._wakeAcc >= WAKE_DT) {
    w._wakeAcc = 0;
    wakeInWater(sim);
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const S = w.waterForceStats;
  S.steps++;
  S.ms = S.ms * 0.95 + (t1 - t0) * 0.05;
}

/** Does this world have anything for stepWaterForce? */
export const hasWaterForce = (w) => !!(w.spouts?.length || w.cisterns?.length || w.mills?.some?.((m) => m.kind === 'overshot') || w.sluices?.length || w.furniture?.some?.((P) => P.def?.holds) || w.waterJets?.some?.((J) => J.push) || (w.puddles?.total > 0 && (w.furniture?.length || w.cars?.length)));
