import { rigOf } from '../rig/rigFiles.js';
import { tuned } from '../rig/rigTuning.js';
import { GC, G, shareLoads, rollingResistance } from './contactImage.js';
import { stampContacts } from './groundMarks.js';
import { groundTop, surfaceAt } from './groundContact.js';
import { Body } from '../physics/body.js';
import { coreOfRig, coreShape, coreBodyOptions, coreSurface } from '../physics/rigCore.js';
import { sharedWorld, vehicleFilter, vehicleColliderOf, stepVehicles, setMassProps } from '../physics/vehicleCore.js';
import { SPECIES } from '../files/creatures.js';
import { softBallOf, softState, softHit, softFoot, softShape } from './softBall.js';

/**
 * Things on the ground that move and leave their traces, as real things in the world (FEAT-258): a cart hitched to a
 * horse and pulled by it, a ball a man kicks and dribbles, a crate a man pushes and drags. Each is a 📦 library object
 * with its rig file (public/examples/rigs/ground-props.rig.json: its object, its mass, its parts on the ground as a
 * rig's soles and hooves are, its numbers in tuning), placed by the scene object groundProp (library/models/groundProp.json),
 * drawn from its object by render/groundProps.js. Each step its parts on the ground are drawn into the contact image
 * with their loads shared (sim/contactImage.js shareLoads: the cart's load on its wheels, its shafts' share on the
 * horse, its rolling resistance pulled through the horse's hooves; the crate's friction pushed through the man's
 * boots) and applied to the surface by its rules (sim/groundMarks.js applyContactImage): the same traces as every
 * foot, hoof and wheel. What it hands on (a cart's shafts' weight, what is pulled or pushed) goes into the prints of
 * the one pulling or pushing it: groundLoadOf(who) (sim/animals.js, sim/simulation.js, player/walk.js footfalls).
 *
 *   w.groundProps: [{ id, kind ('cart' | 'ball' | 'crate'), ref (its rig: 'ground-props#cart'), object, p, yaw, v: [vx, vz],
 *                    mass, parts, hitch (a cart: its horse's key: w.animals' a.hitch), heldBy, y (a ball: off the ground),
 *                    vy, owner, stats: { steps, stamps, kicks, pushed, dragged } }]
 *   addGroundProp(w, { kind | ref, p, yaw, cargo, hitch, owner })   → the prop
 *   stepGroundProps(sim, dt)                       each step (sim/simulation.js)
 *   kickBall(w, ball, yaw, speed, { loft, by })    a kick (you: E at your feet, Shift harder: player/walk.js)
 *   grabProp(w, crate, who) / releaseProp(crate)    taken hold of and dragged (you: E by it)
 *   propNear(w, [x, y, z], kind, maxD)             the nearest of a kind within maxD m, or null
 *   groundLoadOf(who, now) → { load (N), traction (N) }   what the one pulling, pushing or carrying it bears now
 *   propGround(ref) → { ref, object, mass, cargo, parts, T (its tuning: prop.*), model (model.*) }
 *
 * The motion: a cart's axle follows its horse's hitch (a trailer); a ball is a body on the rigid-body core (ENG-16 stage
 * 1, WP-RIGID1: a sphere from its rig file's core in the world's one PhysicsWorld, physics/vehicleCore.js sharedWorld;
 * a kick or a dribble sets its velocity and its roll, gravity, the voxels' contacts and its surface's rolling resistance
 * do the rest: it rolls, bounces off the ground and walls by the materials, meets debris, cars and loose things; its
 * physics 'legacy' keeps the old point model: slowed by the same resistance, a bounce of prop.bounce, a wall's 0.5); a
 * crate slides only while it is pushed or dragged, and not at all when its friction is more than a man's strength.
 * The ball is soft too (WP-BALL, sim/softBall.js; its numbers src/files/rules/softBall.json): its shell squashes at a
 * bounce, a wall, a kick (each a hit at its closing speed) and under the foot of a man standing still by it, and springs
 * back with a little wobble; its restitution on the core is its squash's. ballSoft(ball) / ballShape(ball, now) for the
 * drawing.
 * No three.js.
 */

export const GROUND_PROPS_FILE = 'ground-props';
/** The kinds and their rigs. */
export const PROP_RIGS = { cart: 'ground-props#cart', ball: 'ground-props#football', crate: 'ground-props#crate' };
export const PROP_KINDS = Object.keys(PROP_RIGS);

const rot = (yaw, across, along) => [Math.cos(yaw) * across + Math.sin(yaw) * along, -Math.sin(yaw) * across + Math.cos(yaw) * along];
const RIGS = new Map();

/** A prop's rig read once: its object, mass, cargo, parts on the ground and its tuning (kept live: the workbench edits it). */
export function propGround(ref) {
  if (RIGS.has(ref)) return RIGS.get(ref);
  const [file, id] = String(ref).split('#');
  const R = rigOf(file, id || null);
  if (!R?.ground) throw new Error(`Rig ${ref} has no ground block`);
  const T = tuned(ref, {}, { group: 'prop' });
  const model = tuned(ref, {}, { group: 'model' });
  const parts = Object.entries(R.ground.contacts ?? {}).map(([pid, k]) => {
    const size = k.size ?? [0.1];
    const shape = k.shape === 'disc' || k.shape === 'sphere' ? { shape: 'disc', r: size[0] } : { shape: k.shape === 'ellipse' ? 'ellipse' : 'box', W: size[0], L: size[1] ?? size[0] };
    return { id: pid, across: k.across ?? 0, along: k.along ?? 0, ...shape, ...(k.rolling ? { roller: true } : {}), ...(k.mu != null ? { mu: k.mu } : {}) };
  });
  const out = { ref, object: R.object, label: R.label, mass: R.ground.mass ?? 50, get cargo() { return T.cargo ?? 0; }, parts, T, model };
  RIGS.set(ref, out);
  return out;
}

let SEQ = 0;
/**
 * A prop put into the world: kind (or its rig ref), p (its middle on the ground), yaw, cargo (kg; else its rig's), hitch
 * (a cart: its horse's key), scale (a world's own prop of another size than its rig's: a scene's crate of 0.8 m on the
 * rig's 0.6 m; its parts on the ground, its side and its own mass by it — the mass by its volume —, drawn so; FEAT-246).
 */
export function addGroundProp(w, o = {}) {
  const kind = o.kind ?? PROP_KINDS.find((k) => PROP_RIGS[k] === o.ref);
  const ref = o.ref ?? PROP_RIGS[kind];
  if (!ref || !kind) throw new Error(`No ground prop “${o.kind ?? o.ref}” (${PROP_KINDS.join(', ')})`);
  const P = propGround(ref);
  // (a ball keeps its rig's: its radius is its body's, its soft shell's)
  const s = kind !== 'ball' && o.scale > 0 ? o.scale : 1;
  const sized = (q) => (s === 1 ? q : { ...q, across: q.across * s, along: q.along * s, ...(q.r != null ? { r: q.r * s } : {}), ...(q.W != null ? { W: q.W * s, L: q.L * s } : {}) });
  const pr = {
    id: o.id ?? `${kind}-${++SEQ}`, kind, ref, object: P.object, p: (o.p ?? [0, 0, 0]).slice(), yaw: o.yaw ?? 0, v: [0, 0], y: 0, vy: 0,
    cargo: o.cargo ?? null, hitch: o.hitch ?? null, heldBy: null, owner: o.owner ?? -1, ...(s !== 1 ? { scale: s } : {}),
    parts: P.parts.map((q) => ({ ...sized(q), touch: true })), stats: { steps: 0, stamps: 0, kicks: 0, pushed: 0, dragged: 0 }, settled: false,
  };
  (w.groundProps ??= []).push(pr);
  return pr;
}
/** Its mass now (kg): its rig's (by its volume when it is scaled), and its cargo. */
export const propMass = (pr) => {
  const P = propGround(pr.ref);
  const s = pr.scale ?? 1;
  return P.mass * s * s * s + (pr.kind === 'ball' ? 0 : pr.cargo ?? P.cargo ?? 0);
};

/** The nearest prop of a kind (any: null) within maxD m of p, or null. */
export function propNear(w, p, kind = null, maxD = 1.5) {
  let best = null, bd = maxD;
  for (const pr of w?.groundProps ?? []) {
    if (pr.gone || (kind && pr.kind !== kind)) continue;
    const d = Math.hypot(pr.p[0] - p[0], pr.p[2] - p[2]);
    if (d < bd) (bd = d), (best = pr);
  }
  return best;
}

/** A ball kicked the way yaw at speed m/s (loft: its upward speed by its speed; by: who, for the counts). */
export function kickBall(w, ball, yaw, speed, o = {}) {
  if (!ball || ball.kind !== 'ball') return false;
  ball.v = [Math.sin(yaw) * speed, Math.cos(yaw) * speed];
  ball.vy = (o.loft ?? 0) * speed;
  ball.kicked = true; // (a core ball's body takes it at its next step)
  ball.stats.kicks++;
  // (the foot's hit squashes it on its back: closing at about its speed off the foot over 1 + e)
  const B = ballSoft(ball);
  softHit(B.st, B.S, [-Math.sin(yaw), -(o.loft ?? 0), -Math.cos(yaw)], speed / (1 + B.S.e), w?.time ?? 0);
  ball.lastBy = o.by ?? null;
  ball.lastT = w?.time ?? 0;
  return true;
}

/**
 * A ball's soft shell (WP-BALL, sim/softBall.js): { S (its numbers from its radius and mass), st (its squash now) },
 * made the first time (not saved with the prop: made again). Its numbers made again when its radius changes.
 */
export function ballSoft(ball) {
  const R = propGround(ball.ref).T.radius ?? 0.11, m = propMass(ball);
  let B = ball._soft;
  if (!B) {
    B = { st: softState(), S: null };
    Object.defineProperty(ball, '_soft', { value: B, writable: true, configurable: true, enumerable: false });
  }
  if (!B.S || B.S.R !== R || B.S.m !== m) B.S = softBallOf(R, m);
  return B;
}
/** Its shape now (sim/softBall.js softShape): its patches, its ring, how far its middle is lowered. */
export function ballShape(ball, now) {
  const B = ballSoft(ball);
  return softShape(B.st, B.S, now, !((ball.y ?? 0) > 0.01));
}
/** A crate taken hold of by who (a man; you: 'player') to drag. */
export function grabProp(w, pr, who) {
  if (!pr || pr.kind !== 'crate') return false;
  pr.heldBy = who;
  return true;
}
export function releaseProp(pr) {
  if (pr) pr.heldBy = null;
  return !!pr;
}

/** What the one pulling, pushing or carrying a prop bears now ({ load, traction } N; 0 when it is not, half a second after). */
export function groundLoadOf(who, now = 0) {
  const L = who?._groundLoad;
  return L && now - L.t < 0.5 ? { load: L.load, traction: L.traction } : { load: 0, traction: 0 };
}
/** Yours (player/walk.js: your footfalls): what you push or drag now. */
export const playerGroundLoad = (w) => groundLoadOf({ _groundLoad: w?._playerLoad }, w?.time ?? 0);
const bear = (w, who, load, traction, now) => {
  if (who === 'player' || who?.isPlayerProp) w._playerLoad = { load, traction, t: now };
  else if (who && typeof who === 'object') who._groundLoad = { load, traction, t: now };
};

/**
 * The people who walk into the props, with their ground speed now (m/s, from where each was the step before): the men
 * (not in a vehicle) and you (key 'player': the sim's record of you is made afresh each frame). → [{ m, key, v }]
 */
const SEEN = new WeakMap(); // world → Map(key → [x, z] the step before)
let PEOPLE = []; // (this step's: not kept with the world)
function people(sim, dt) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar && e.p) out.push({ m: e, key: e });
  const pl = sim.ai?.player;
  if (pl?.p && !pl.dead) out.push({ m: pl, key: 'player' });
  if (!SEEN.has(w)) SEEN.set(w, new Map());
  const M = SEEN.get(w), was = new Map(M);
  M.clear();
  for (const q of out) {
    const last = was.get(q.key);
    let v = last && dt > 0 ? [(q.m.p[0] - last[0]) / dt, (q.m.p[2] - last[1]) / dt] : [0, 0];
    // (a jump of metres in a step is a teleport or a seat: no speed)
    if (Math.hypot(v[0], v[1]) > 12) v = [0, 0];
    q.v = v;
    M.set(q.key, [q.m.p[0], q.m.p[2]]);
  }
  return out;
}
/** Who holds a crate now (a man, or you: the sim's record of you this frame), or null. */
const holderOf = (sim, pr) => (pr.heldBy === 'player' ? sim.ai?.player ?? null : pr.heldBy);

/** The surface under (x, z) near height y, or null (none, ice, deep water: no trace and no grip there). */
function surface(w, x, z, y) {
  const g = groundTop(w, x, z, (y ?? w.ny * w.h) + 0.6);
  return g ? surfaceAt(w, g, x, z) : null;
}

/** Its parts placed on it (its frame: across, along), on the ground under each, moving with it. → the parts that bear. */
function placeParts(w, pr, slip, rolling) {
  const live = [];
  for (const c of pr.parts) {
    const [dx, dz] = rot(pr.yaw, c.across, c.along);
    c.x = pr.p[0] + dx;
    c.z = pr.p[2] + dz;
    c.yaw = pr.yaw;
    c.y = pr.p[1];
    c.vx = pr.v[0];
    c.vz = pr.v[1];
    c.slip = c.roller ? 0 : slip;
    c.rolling = !!c.roller && rolling;
    c.by = pr.kind;
    c.print = null;
    c.S = surface(w, c.x, c.z, pr.p[1]);
    c.touch = !!c.S && !c.S.ice && !(c.S.water > 0.03) && pr.y <= 0.01;
    if (c.touch) live.push(c);
  }
  return live;
}

/** Its parts drawn into the contact image and applied (its loads as shareLoads set them). */
function stamp(w, pr, live) {
  if (!live.length) return null;
  const r = stampContacts(w, live.filter((c) => c.load > 0));
  pr.stats.stamps++;
  pr.lastStamp = r;
  return r;
}

/** The ground's own height under a surface (m): under the snow, its floor. */
const floorOf = (S) => (S.snow ? S.snow.base : S.y);
/** On its ground (p[1]: the floor, under any snow; top: the snow's top, where it is drawn on), or its height kept. */
function settle(w, pr) {
  const S = surface(w, pr.p[0], pr.p[2], pr.p[1]);
  if (S) (pr.p[1] = floorOf(S)), (pr.top = S.snow ? S.snow.base + (S.snow.depth ?? 0) : S.y);
  return S;
}

/* ------------------------------------------------------------------ a cart behind its horse */

function stepCart(sim, pr, dt, now) {
  const w = sim.world;
  const P = propGround(pr.ref), T = P.T;
  const horse = pr.hitch ? (pr._horse && !pr._horse.dead ? pr._horse : (pr._horse = (w.animals ?? []).find((a) => a.hitch === pr.hitch && !a.dead) ?? null)) : null;
  const p0 = [pr.p[0], pr.p[2]];
  if (horse) {
    // (its axle follows the hitch on the horse, as a trailer: the shafts' ends at the horse's hitch point)
    const [hx, hz] = rot(horse.yaw ?? 0, 0, T.hitchHorse ?? 0.55);
    const H = [horse.p[0] + hx, horse.p[2] + hz];
    const [ax0, az0] = rot(pr.yaw, 0, T.axle ?? -0.6);
    const A = [pr.p[0] + ax0, pr.p[2] + az0];
    const Lh = (T.hitchCart ?? 1.45) - (T.axle ?? -0.6);
    const ex = H[0] - A[0], ez = H[1] - A[1];
    const e = Math.hypot(ex, ez) || 1;
    const NA = [H[0] - (ex / e) * Lh, H[1] - (ez / e) * Lh];
    pr.yaw = Math.atan2(ex, ez);
    const [bx, bz] = rot(pr.yaw, 0, -(T.axle ?? -0.6));
    pr.p[0] = NA[0] + bx;
    pr.p[2] = NA[1] + bz;
    pr.p[1] = horse.p[1];
  }
  settle(w, pr);
  const moved = Math.hypot(pr.p[0] - p0[0], pr.p[2] - p0[1]);
  pr.v = dt > 0 ? [(pr.p[0] - p0[0]) / dt, (pr.p[2] - p0[1]) / dt] : [0, 0];
  pr.speed = dt > 0 ? moved / dt : 0;
  if (moved < 1e-3 && pr.settled) return bear(w, horse, 0, 0, now);
  const live = placeParts(w, pr, 0, moved > 1e-3);
  // its weight on its wheels, its shafts' share on the horse; its rolling resistance pulled by the horse
  const bodies = [{ id: 'cart', mass: propMass(pr), contacts: pr.parts }, { id: 'horse', mass: 0, contacts: [] }];
  const { ground, resist } = shareLoads(bodies, horse ? [{ kind: 'hitch', from: 'cart', to: 'horse', share: T.tongue ?? 0.1 }] : []);
  bear(w, horse, Math.max(0, propMass(pr) * G - ground.cart), moved > 1e-3 ? resist.cart : 0, now);
  stamp(w, pr, live);
  pr.settled = true;
}

/* ------------------------------------------------------------------ a ball kicked and dribbled */

function stepBall(sim, pr, dt, now) {
  const w = sim.world;
  const T = propGround(pr.ref).T;
  const R = T.radius ?? 0.11;
  // anyone walking into it: it goes on ahead of him (a dribble), at most every `again` s by the same man
  for (const { m, key, v } of PEOPLE) {
    const sp = Math.hypot(v[0], v[1]);
    const dx = pr.p[0] - m.p[0], dz = pr.p[2] - m.p[2];
    const d = Math.hypot(dx, dz);
    if (d > (T.reach ?? 0.5) + R || sp < 0.3 || pr.y > 0.3) continue;
    if ((dx * v[0] + dz * v[1]) / (d || 1) < sp * 0.3) continue;
    if (pr.lastBy === key && now - (pr.lastT ?? -9) < (T.again ?? 0.25)) continue;
    // (on the way he goes, turned a little by where it is at his feet)
    const ux = v[0] / sp + (dx / (d || 1)) * 0.5, uz = v[1] / sp + (dz / (d || 1)) * 0.5;
    const want = Math.max(Math.hypot(pr.v[0], pr.v[1]), sp * (T.dribble ?? 1.6));
    kickBall(w, pr, Math.atan2(ux, uz), want, { by: key });
    pr.stats.dribbles = (pr.stats.dribbles ?? 0) + 1;
  }
  // a man standing still with it at his feet rests a foot on it (its top squashed by the foot's load, eased)
  const soft = ballSoft(pr), F = soft.S.foot;
  let foot = 0;
  if (pr.y <= 0.05 && Math.hypot(pr.v[0], pr.v[1]) < 0.5)
    for (const { m, key, v } of PEOPLE)
      if (Math.hypot(v[0], v[1]) < F.still && Math.hypot(pr.p[0] - m.p[0], pr.p[2] - m.p[2]) < F.reach) {
        foot = F.load;
        soft.st.footBy = key === 'player' ? 'player' : m.id ?? 'man';
        break;
      }
  if (!foot) soft.st.footBy = null;
  softFoot(soft.st, soft.S, foot, dt);
  if (ballPhysics(pr, w) === 'core') return stepBallCore(sim, pr, dt, now, R);
  pr.kicked = false;
  const p0 = [pr.p[0], pr.p[2]];
  const S0 = surface(w, pr.p[0], pr.p[2], pr.p[1] + pr.y);
  // in the air after a lofted kick: falls, bounces
  if (pr.y > 0 || pr.vy > 0) {
    pr.vy -= G * dt;
    pr.y += pr.vy * dt;
    if (pr.y <= 0) {
      pr.y = 0;
      softHit(soft.st, soft.S, [0, -1, 0], Math.abs(pr.vy), now);
      pr.vy = Math.abs(pr.vy) > 1 ? -pr.vy * (T.bounce ?? 0.55) : 0;
    }
  }
  let sp = Math.hypot(pr.v[0], pr.v[1]);
  if (sp > 0) {
    if (pr.y <= 0) {
      // rolling: slowed by its surface's resistance (more in snow, by its depth)
      const kind = S0?.snow ? 'snow' : S0?.kind;
      const crr = rollingResistance(kind) * (S0?.snow ? 1 + GC.load.snowDepthK * Math.min(1, S0.snow.depth ?? 0) : 1);
      const ns = Math.max(0, sp - crr * G * dt);
      const k = ns < (T.rest ?? 0.08) ? 0 : ns / sp;
      pr.v = [pr.v[0] * k, pr.v[1] * k];
    }
    const nx = pr.p[0] + pr.v[0] * dt, nz = pr.p[2] + pr.v[1] * dt;
    const S1 = surface(w, nx, nz, pr.p[1] + R * 2);
    // (a wall or a step higher than itself: it bounces back off it)
    if (!S1 || floorOf(S1) - pr.p[1] > R) {
      softHit(soft.st, soft.S, [pr.v[0] / sp, 0, pr.v[1] / sp], sp, now);
      pr.v = [-pr.v[0] * 0.5, -pr.v[1] * 0.5];
    } else (pr.p[0] = nx), (pr.p[2] = nz);
    sp = Math.hypot(pr.v[0], pr.v[1]);
  }
  settle(w, pr);
  ballMarks(w, pr, p0, sp, R);
}
/** After its step (either model): how far it rolled, and its patch drawn into the contact image when it moved on the ground. */
function ballMarks(w, pr, p0, sp, R) {
  const moved = Math.hypot(pr.p[0] - p0[0], pr.p[2] - p0[1]);
  pr.speed = sp;
  pr.rolled = (pr.rolled ?? 0) + moved / R;
  if ((moved < 1e-3 && pr.settled) || pr.y > 0.01) return;
  const live = placeParts(w, pr, 0, moved > 1e-3);
  shareLoads([{ id: 'ball', mass: propMass(pr), contacts: pr.parts }]);
  stamp(w, pr, live);
  pr.settled = true;
}

/**
 * The ball on the rigid-body core (ENG-16 stage 1). 'core' when its rig has a core and the world has voxels (a body
 * needs the grid), unless the ball's own physics or BALL_PHYSICS.default says 'legacy' (the old point model; the
 * environment's GROUND_PROPS_PHYSICS=legacy for a headless run, to compare).
 */
const ENV = typeof process !== 'undefined' ? process.env?.GROUND_PROPS_PHYSICS : undefined;
export const BALL_PHYSICS = { default: ENV === 'legacy' ? 'legacy' : 'core' };
export function ballPhysics(pr, w) {
  const want = pr.physics ?? BALL_PHYSICS.default;
  if (want !== 'core' || !w?.mat || !w.nx) return 'legacy';
  const [file, id] = String(pr.ref).split('#');
  return coreOfRig(file, id) ? 'core' : 'legacy';
}
/** Its body (made the first time, in the world's one PhysicsWorld): resting on the ground under it, or where it flies. */
function ballBody(w, pr, R) {
  const PW = sharedWorld(w);
  if (pr._body && pr._body._pw === PW) return pr._body;
  if (pr._body) dropBallBody(pr);
  const [file, id] = String(pr.ref).split('#');
  const C = coreOfRig(file, id);
  settle(w, pr);
  const B = new Body(coreBodyOptions(C, { shape: coreShape(C, { radius: R }), position: [pr.p[0], pr.p[1] + R + Math.max(0, pr.y), pr.p[2]], velocity: [pr.v[0], pr.vy, pr.v[1]] }));
  coreSurface(C, B);
  // its bounce its soft shell's (WP-BALL: the squash's spring and damper; mixed with the ground's as every contact)
  B.restitution = ballSoft(pr).S.e;
  const k = C.inertiaK ?? 0.4, m = propMass(pr), I = k * m * R * R;
  setMassProps(B, m, [0, 0, 0], [I, 0, 0, 0, I, 0, 0, 0, I]);
  vehicleFilter(B, 'prop');
  B.collider = vehicleColliderOf(w, 'car'); // (the grid past grass, leaves and snow: its ground is the floor under them)
  B.userData.prop = pr;
  B._pw = PW;
  B._k = k;
  PW.addBody(B);
  // (not saved with the world: made again from the prop)
  Object.defineProperty(pr, '_body', { value: B, writable: true, configurable: true, enumerable: false });
  return B;
}
/** Its body out of the world (the prop gone). */
export function dropBallBody(pr) {
  const B = pr?._body;
  if (!B) return;
  B._pw?.removeBody(B);
  pr._body = null;
}

function stepBallCore(sim, pr, dt, now, R) {
  const w = sim.world;
  const T = propGround(pr.ref).T;
  const B = ballBody(w, pr, R);
  if (pr.kicked) {
    // (a kick: its velocity, and rolling with it, ω = (up × v) / r, so it leaves the foot without skidding)
    pr.kicked = false;
    B.vel = [pr.v[0], pr.vy, pr.v[1]];
    B.angVel = [pr.v[1] / R, 0, -pr.v[0] / R];
    B.wake();
  }
  // its surface's rolling resistance (the old model's crr, more in snow by its depth): the core's rolling torque
  // rr·r·N slows a ball of inertia k·m·r² rolling on it by rr·g / (1 + k), so rr = crr·(1 + k) slows it as before
  const S0 = surface(w, pr.p[0], pr.p[2], pr.p[1] + pr.y);
  const kind = S0?.snow ? 'snow' : S0?.kind;
  const crr = rollingResistance(kind) * (S0?.snow ? 1 + GC.load.snowDepthK * Math.min(1, S0.snow.depth ?? 0) : 1);
  B.rollingResistance = crr * (1 + B._k);
  const p0 = [pr.p[0], pr.p[2]];
  const v0 = B.vel.slice();
  stepVehicles(w, B._pw, [B], dt, () => {
    // a hit (the ground, a wall, a body): what its contacts changed of its velocity (gravity's taken off), against
    // how fast it closed that way: its soft shell squashed on that side (sim/softBall.js; resting: too slow to count)
    const gy = -G * (B.gravityScale ?? 1) * dt;
    const J = [B.vel[0] - v0[0], B.vel[1] - v0[1] - gy, B.vel[2] - v0[2]], Jn = Math.hypot(J[0], J[1], J[2]);
    if (Jn > 1e-6) {
      const n = [J[0] / Jn, J[1] / Jn, J[2] / Jn];
      const closing = -(v0[0] * n[0] + v0[1] * n[1] + v0[2] * n[2]);
      const soft = ballSoft(pr);
      if (closing >= soft.S.impactMin && Jn > closing * 0.5) softHit(soft.st, soft.S, [-n[0], -n[1], -n[2]], closing, w.time ?? now);
    }
    pr.p[0] = B.pos[0];
    pr.p[2] = B.pos[2];
    settle(w, pr);
    const h = B.pos[1] - R - pr.p[1];
    pr.y = h > (T.airborne ?? 0.02) ? h : 0;
    pr.vy = pr.y > 0 ? B.vel[1] : 0;
    pr.v = [B.vel[0], B.vel[2]];
    let sp = Math.hypot(pr.v[0], pr.v[1]);
    if (pr.y <= 0 && sp > 0 && sp < (T.rest ?? 0.08)) {
      // (slower than its rest speed on the ground: at rest, as before)
      B.vel[0] = B.vel[2] = 0;
      B.angVel = [0, 0, 0];
      pr.v = [0, 0];
      sp = 0;
    }
    ballMarks(w, pr, p0, sp, R);
  });
}

/* ------------------------------------------------------------------ a crate pushed and dragged */

function stepCrate(sim, pr, dt, now) {
  const w = sim.world;
  const T = propGround(pr.ref).T;
  const p0 = [pr.p[0], pr.p[2]];
  const half = (T.half ?? 0.3) * (pr.scale ?? 1);
  const S0 = surface(w, pr.p[0], pr.p[2], pr.p[1]);
  const mu = pr.parts[0]?.mu ?? S0?.muSlide ?? 0.4;
  const friction = (S0?.muSlide ?? mu) * propMass(pr) * G;
  const strong = friction <= (T.strength ?? 600);
  let mover = null, how = null;
  if (pr.heldBy) {
    // dragged: behind the man by its grip (a rope's pull: only when he goes further than that)
    const m = holderOf(sim, pr);
    if (!m || m.dead || !m.p) {
      // (you, gone for a frame (seated, downed): held on to; a man dead: let go)
      if (pr.heldBy !== 'player') pr.heldBy = null;
    }
    else if (strong) {
      const ex = pr.p[0] - m.p[0], ez = pr.p[2] - m.p[2];
      const e = Math.hypot(ex, ez) || 1;
      const g = T.grip ?? 0.75;
      if (e > g + half) {
        pr.p[0] = m.p[0] + (ex / e) * (g + half);
        pr.p[2] = m.p[2] + (ez / e) * (g + half);
        mover = pr.heldBy;
        how = 'pull';
      }
    }
  }
  if (!mover && strong)
    for (const { m, key, v } of PEOPLE) {
      if (key === pr.heldBy) continue;
      // pushed: a man walking into its side moves it on ahead of him (it stays at his reach)
      const sp = Math.hypot(v[0], v[1]);
      if (sp < 0.2) continue;
      const ux = v[0] / sp, uz = v[1] / sp;
      const dx = pr.p[0] - m.p[0], dz = pr.p[2] - m.p[2];
      const along = dx * ux + dz * uz, lat = Math.abs(dx * -uz + dz * ux);
      const reach = half + (T.reach ?? 0.35);
      if (along <= 0 || along > reach || lat > half) continue;
      pr.p[0] += ux * (reach - along);
      pr.p[2] += uz * (reach - along);
      mover = key;
      how = 'push';
      break;
    }
  if (mover) {
    pr.stats[how === 'push' ? 'pushed' : 'dragged']++;
    // (it turns to the way it goes, slowly)
    const mx = pr.p[0] - p0[0], mz = pr.p[2] - p0[1];
    if (Math.hypot(mx, mz) > 1e-3) {
      let a = Math.atan2(mx, mz) - pr.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      // (a box: any of its four sides leads)
      a -= Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
      pr.yaw += a * Math.min(1, dt * 2);
    }
  }
  settle(w, pr);
  const moved = Math.hypot(pr.p[0] - p0[0], pr.p[2] - p0[1]);
  pr.v = dt > 0 ? [(pr.p[0] - p0[0]) / dt, (pr.p[2] - p0[1]) / dt] : [0, 0];
  pr.speed = dt > 0 ? moved / dt : 0;
  pr.tooHeavy = !strong;
  if (moved < 1e-3 && pr.settled) return;
  const live = placeParts(w, pr, pr.speed, false);
  // its weight on its base; sliding, its friction the shear under it and pushed or pulled through the man's feet
  const { resist } = shareLoads([{ id: 'crate', mass: propMass(pr), contacts: pr.parts }]);
  if (mover) bear(w, mover, 0, resist.crate, now);
  stamp(w, pr, live);
  pr.settled = true;
}

/** Every prop one step on (dt s): the people's speeds taken, each by its kind. */
export function stepGroundProps(sim, dt) {
  const w = sim.world;
  if (!w?.groundProps?.length || !(dt > 0)) return;
  const now = w.time ?? 0;
  PEOPLE = people(sim, dt);
  for (const pr of w.groundProps) {
    if (pr.gone) {
      if (pr._body) dropBallBody(pr);
      continue;
    }
    pr.stats.steps++;
    if (pr.kind === 'cart') stepCart(sim, pr, dt, now);
    else if (pr.kind === 'ball') stepBall(sim, pr, dt, now);
    else if (pr.kind === 'crate') stepCrate(sim, pr, dt, now);
  }
}

/**
 * You at p facing yaw (the way you look: sin, cos) press E (hard: Shift): a ball at your feet kicked the way you look
 * (hard: further, lofted); a crate you drag let go; a crate by you taken hold of. → what you did (a line to say), or
 * null (nothing of these near you).
 */
export function useGroundProp(w, p, yaw, hard = false) {
  const held = (w?.groundProps ?? []).find((q) => q.heldBy === 'player');
  if (held) return releaseProp(held), 'You let go of the crate';
  const ball = propNear(w, p, 'ball', (propGround(PROP_RIGS.ball).T.reach ?? 0.5) + 0.6);
  if (ball) {
    const T = propGround(ball.ref).T;
    kickBall(w, ball, yaw, hard ? T.kickHard ?? 16 : T.kick ?? 9, { loft: hard ? T.loft ?? 0.25 : 0, by: 'player' });
    return hard ? 'You boot the ball' : 'You kick the ball';
  }
  const crate = propNear(w, p, 'crate', propGround(PROP_RIGS.crate).T.take ?? 1.3);
  if (crate) {
    grabProp(w, crate, 'player');
    return crate.tooHeavy ? 'You take hold of the crate: it is too heavy to drag here (E: let go)' : 'You take hold of the crate: walk to drag it (E: let go)';
  }
  return null;
}

/**
 * The scene object's props into the world (models/voxelizer.js): each prop at its place (toWorld), turned by the
 * object's rot; a cart's horse (built: an animal spec with its round, drive.route in the object's frame) put into
 * w.animals with its round in the world, hitched to it by a key.
 */
export function groundPropsToWorld(world, list, toWorld, rot, owner) {
  for (const g of list ?? []) {
    const p = toWorld(...g.p);
    const key = g.horse ? `hitch-${owner}-${++SEQ}` : null;
    addGroundProp(world, { kind: g.kind, p, yaw: (g.yaw ?? 0) + rot, cargo: g.cargo ?? null, hitch: key, owner, scale: g.scale });
    if (g.horse) {
      const H = g.horse;
      const hp = toWorld(...H.p);
      (world.animals ??= []).push({
        ...H, p: hp, home: hp.slice(), yaw: (H.yaw ?? 0) + rot, owner, hitch: key,
        ...(H.drive ? { drive: { ...H.drive, k: 0, route: H.drive.route.map(([x, z]) => { const q = toWorld(x, 0, z); return [q[0], q[2]]; }) } } : {}),
      });
    }
  }
}

/**
 * A prop's spec for the world (built.groundProps: sim/groundProps.js groundPropsToWorld): kind, cargo (kg; < 0 or none:
 * its rig file's), round (a cart: its horse's round, m across its middle; 0: it stands in its shafts), coat (the horse's),
 * scale (a world's own prop of another size than its rig's). Also what a world's own cart or crate is when it moves
 * (library/models/villageProp.json a cart, library/models/crate.json; FEAT-246). Were library/models/groundProp.json's (its placement a model file,
 * library/models/groundProp.json, FEAT-200 WP-MODELFILES4B).
 */
export function groundPropSpec(kind, p = {}) {
  kind = PROP_KINDS.includes(kind) ? kind : 'cart';
  const HORSE = SPECIES.horse;
  const g = { kind, p: [0, 0, 0], yaw: 0, ...(p.cargo >= 0 ? { cargo: p.cargo } : {}), ...(p.scale > 0 && p.scale !== 1 ? { scale: p.scale } : {}) };
  if (kind === 'cart') {
    const T = propGround(PROP_RIGS.cart).T;
    const R = Math.max(0, p.round ?? 16) / 2;
    // (the horse on its round, at its first point, facing along it; the cart behind it in its shafts)
    const route = R > 0 ? Array.from({ length: 16 }, (_, k) => [R * Math.cos((k / 16) * Math.PI * 2), R * Math.sin((k / 16) * Math.PI * 2)]) : null;
    const hx = R, back = (T.hitchCart ?? 1.45) - (T.hitchHorse ?? 0);
    g.p = [hx, 0, -back];
    g.horse = {
      species: 'horse', p: [hx, 0, 0], yaw: 0, coat: HORSE?.coats?.includes(p.coat) ? p.coat : HORSE?.coats?.[0] ?? 'bay', size: 1, range: R + 6,
      health: Math.round(10 + (HORSE?.kg ?? 500) * 1.5), kg: HORSE?.kg ?? 500, seed: 0.5, hunger: 0.5,
      ...(route ? { drive: { route: route.slice(1).concat([route[0]]), speed: T.drive ?? 1.3 } } : {}),
    };
  }
  return g;
}
/** What a moving prop's object builds: no voxels, the prop for the world, its drawing (render/props.js 'groundProp'). */
export const groundPropBuilt = (g) => ({ prims: [], groundProps: [g], props: [{ type: 'groundProp', p: [0, 0, 0] }] });
