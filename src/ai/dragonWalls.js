import { MATERIALS } from '../sim/materials.js';
import { F_FALLING, F_BURNING } from '../sim/world.js';
import { rammable, breakWork } from '../sim/crush.js';
import { rigOf, builtinRigFile } from '../rig/rigFiles.js';
import { compileRigForces, rigTrack, rigContact, contactAt, motorEnergy, motorSpeed, rigRamEnergy } from '../sim/rigForces.js';
import { rigRam, contactMass } from '../sim/rigForceSinks.js';
import { impact as hitImpact } from '../sim/impact.js';
import { fling } from '../sim/flung.js';
import { markDamaged } from '../sim/collapseMarks.js';
import { raiseDust } from '../sim/groundDust.js';
import { simRandom } from '../sim/rng.js';
import { PLAN, DRAGON_KG, groundAt, smoothGround, clearance, canFly } from './dragon.js';

/**
 * The dragon breaks walls (PLAN3 FA), by the shared physics: nothing here breaks a voxel itself.
 *
 *  Its forces are its rig file's (FEAT-201, PLAN3 GV: public/examples/rigs/dragon.rig.json, its `contacts`
 *  and `forces`, compiled by sim/rigForces.js, landed by sim/rigForceSinks.js): the chest it charges with,
 *  the belly it comes down on, the parts of its tail; the charge's and the slam's ram (its weight, the share
 *  of it that goes into what it meets), the sweep's motor at its tail's root. Edit the file, not this.
 *
 *  - Its body, a charge: it runs at the wall (WALLS.accel up to WALLS.speed √k m/s), its head down,
 *    and what it brings (½ m v², m = 3000 k³ kg) goes into the wall by its share (the charge's ram
 *    track: the rest its own flesh and bone take) over its chest's face (the `chest` contact): one
 *    `ramStructure`, as a vehicle's. Through, it goes on with what is left; stopped, it stands
 *    dazed (d.dazed s). Either way it is hurt by what its body took (WALLS.jPerHp J a health
 *    point at k = 1), so it does not ram stone for nothing, and not at all once it is badly hurt.
 *  - Its body, a fall or a landing: `slam` (its weight coming down at v on a roof or a wall top:
 *    the same `ramStructure`, pushed down; ai/dragon.js land(), fall()).
 *  - Its tail, a sweep: it turns its back to the place, winds its tail to one side and whips it
 *    through (d.tailSwing, d.tailLift: ai/dragon.js pose()). The sweep's energy (½ I ω² of the
 *    tail and the hips behind it) is spent where the tail meets what is built: a `ramStructure`
 *    at each part of the tail that touches, along the way it moves (merlons, a parapet, a tower's
 *    top course knocked off outwards); men in its way are struck (sim/impact.js) and flung
 *    (sim/flung.js `fling`). The tail slows by what it spent; stopped dead it is bruised.
 *  - Its fire: on masonry the jet's heat cracks the face (thermal shock: the stone spalls, the
 *    mortar fails: w.crack, up to WALLS.heatMax; a cracked voxel takes that much less to break, and
 *    bears that much less in the load check), a flake bursting off now and then; on timber the
 *    fire simulation burns it, and the place is marked for the load check while it burns
 *    (sim/collapse.js: charred timber bears less, a burnt wall or roof comes down by its load).
 *  - What breaks falls as the shared rigid debris, its dust into the shared dust, its sound and
 *    shockwave from sim/impact.js (the events 'dragonRam', 'dragonSweep', 'dragonSlam' for the
 *    log).
 *
 * The AI (ai/dragon.js): hunting on the ground with a wall between it and its prey it plans a
 * breach (`planBreach`: timber: its fire; masonry its charge can break: a charge, else its fire
 * first to weaken it; prey up on a wall top within its tail's reach: a sweep); attacking a castle
 * its route says what to do where (`charge`, `sweep`, `burn` at a waypoint: models/dragon.js).
 *
 *   wallAhead(sim, from, dir, range, lo, hi)   the first thing built along a line → { p, i, s, M, thick, timber, work }
 *   planBreach(ai, d, w, T)                    → { kind, at, ... } | null
 *   startBreach(d, kind, at)                   a breach record (a route's order)
 *   stepBreach(ai, d, w, dt)                   one step of it; true while it goes on
 *   heatWall(ai, d, w, dt, hit)                the jet on what it lands on (ai/dragon.js breath())
 *   slam(ai, d, w, at, v, massK, size)         its weight coming down
 *   stepBurns(ai, w, dt)                       the places it set alight, marked for the load check
 */
/**
 * The dragon's contacts and force clips, from its rig file (FEAT-201): the charge's and the slam's ram, the
 * sweep's motor and the tail's parts it swings (a copy of the file without them: the built-in's).
 */
export const DRAGON_FORCES = (() => {
  const r = rigOf('dragon');
  return compileRigForces(r.contacts && r.forces?.sweep ? r : builtinRigFile('dragon').rigs.dragon);
})();
const CHARGE = rigTrack(DRAGON_FORCES, 'charge', { kind: 'ram' });
const SLAM = rigTrack(DRAGON_FORCES, 'slam', { kind: 'ram' });
const SWEEP = rigTrack(DRAGON_FORCES, 'sweep', { kind: 'motor' });
const CHEST = rigContact(DRAGON_FORCES, CHARGE.contact);
const BELLY = rigContact(DRAGON_FORCES, SLAM.contact);
/** The tail's parts its sweep swings (the contacts its motor drives), root to tip. */
const TAIL = DRAGON_FORCES.clips.sweep.tracks.filter((t) => t.by === SWEEP.joint).map((t) => rigContact(DRAGON_FORCES, t.contact));
const TAIL_U = TAIL.map((c) => c.u);
const TAIL_UU = TAIL_U.reduce((s, x) => s + x * x, 0);

export const WALLS = {
  speed: 9, // m/s × √k: a charge's top speed (a sprinting monitor, scaled)
  accel: 6, // m/s² × √k
  runUp: 7, // m × k it wants before a wall
  jPerHp: 1400, // J its body takes per health point (k = 1; × k³)
  dazed: 1.6, // s it stands dazed, stopped dead by a wall at full speed
  minHealth: 0.5, // of its health: under it, it does not ram
  // (the sweep's motor in the rig file: the tail's share of its weight, the hips and trunk swinging behind it
  // (× the tail's own ½ I ω²), rad to each side at most, s × √k for the stroke; the kg behind a blow on a man)
  tailKg: SWEEP.mass,
  tailBody: SWEEP.body,
  swing: SWEEP.swing,
  before: 0.6, // rad of swing before the place, where the stroke starts
  past: 0.9, // rad past it, where it ends
  swingT: SWEEP.time,
  windT: 0.5, // s winding up
  lift: 0.85, // rad: how far up from level it raises its tail
  reach: 0.8, // of its tail's length to the place: the rest of it goes on past it (what stands behind a merlon)
  bend: 0.7, // the whip's curve: a part at u of its length turns by swing × u^bend
  manKg: TAIL[0].mass,
  spall: 0.07, // 1/s: what the jet cracks of the stone it plays on (the middle of it)
  heatMax: 0.85, // heat alone does not bring ashlar down
  burnFor: 120, // s a place it set alight is watched (and on while it burns)
  burnEvery: 2, // s between the marks
};

const SOFT = new Set(['grass', 'leaves', 'needles', 'twigs', 'ash', 'hay', 'straw', 'snow']);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (v, target, rate, dt) => v + (target - v) * Math.min(1, rate * dt);

/** Is voxel i something built that a ram can break (not ground, plants, a tree, what already falls)? */
function built(sim, w, i) {
  if (i < 0 || !w.mat[i] || w.flags[i] & F_FALLING) return null;
  const M = MATERIALS[w.mat[i]];
  if (!rammable(M) || SOFT.has(M.name)) return null;
  if (w.owner && sim.isTree?.(w.owner[i])) return null;
  return M;
}

/**
 * The first thing built along the line from `from` along dir (horizontal), between the heights lo
 * and hi: where (p), its voxel, how far (s), its stuff (M), how thick it is there (m), whether it
 * burns (timber), and the work to break one voxel of it out (J, less what it is cracked).
 */
export function wallAhead(sim, from, dir, range, lo, hi) {
  const w = sim.world, h = w.h, step = h * 0.5;
  for (let s = 0; s < range; s += step) {
    const x = from[0] + dir[0] * s, z = from[2] + dir[2] * s;
    for (let y = lo; y <= hi; y += h) {
      const i = w.voxelAt(x, y, z);
      const M = built(sim, w, i);
      if (!M) continue;
      let thick = step;
      for (let q = s + step; q < s + 4; q += step) {
        if (!built(sim, w, w.voxelAt(from[0] + dir[0] * q, y, from[2] + dir[2] * q))) break;
        thick += step;
      }
      return { p: [x, y, z], i, s, M, thick, timber: !!M.combustible, work: breakWork(w, i) * Math.max(0.05, 1 - (w.crack[i] ?? 0)) };
    }
  }
  return null;
}

/** What a charge at full speed puts into a wall (J). */
export const chargeEnergy = (d) => rigRamEnergy(CHARGE, WALLS.speed * Math.sqrt(d.k), d.k);
/** A sweep's energy (J): ½ I ω² of the tail (a rod turning at its root) and the hips behind it. */
export function sweepEnergy(d) {
  const k = d.k, L = PLAN.tail * k;
  return motorEnergy(SWEEP, DRAGON_KG, L, motorSpeed(SWEEP, k), k);
}

/** A breach record (a route's order, or the plan's): what, at which place. */
export function startBreach(d, kind, at, o = {}) {
  d.breach = { kind, at: at.slice(), phase: 'go', t: 0, tries: 0, ...o };
  return d.breach;
}

/**
 * The place as given (a route's waypoint: about where the wall is) put on what is built there:
 * the first of it on the line from the dragon through the place, a voxel into it.
 */
function onWall(sim, d, at) {
  const w = sim.world;
  const dx = at[0] - d.p[0], dz = at[2] - d.p[2];
  const l = Math.hypot(dx, dz);
  if (l < 0.5) return at;
  const dir = [dx / l, 0, dz / l];
  const from = [at[0] - dir[0] * Math.min(l, 2.5), at[1], at[2] - dir[2] * Math.min(l, 2.5)];
  const hit = wallAhead(sim, from, dir, Math.min(l, 2.5) + 2.5, at[1], at[1]);
  return hit ? [hit.p[0] + dir[0] * w.h * 0.5, at[1], hit.p[2] + dir[2] * w.h * 0.5] : at;
}

/**
 * Hunting on the ground, its prey T out of reach: is there a wall to break between them, or are
 * they up on a wall its tail reaches? → the breach it starts, or null (it goes round, climbs or
 * flies as before).
 */
export function planBreach(ai, d, w, T) {
  if (d.breach || d.mode !== 'ground' || d.cling || (d.breachCool ?? 0) > 0) return null;
  const k = d.k, sim = ai.sim;
  const feet = groundAt(w, d.p[0], d.p[2], d.p[1] + 0.5).y;
  const dx = T.p[0] - d.p[0], dz = T.p[2] - d.p[2];
  const dh = Math.hypot(dx, dz);
  if (dh < 1.5 * k || dh > 40) return null;
  const dir = [dx / dh, 0, dz / dh];
  // up on a wall top, a battlement, a tower its tail reaches: the tail
  const up = T.p[1] - feet;
  const reachUp = (0.9 + Math.sin(WALLS.lift) * WALLS.reach * PLAN.tail) * k;
  if (up > 1.2 * k && up < reachUp && dh < 12 * k) {
    // (standing on something built: under their feet, or a step to a side on a narrow wall-walk)
    let on = false;
    for (const [ox, oz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) on ||= !!built(sim, w, w.voxelAt(T.p[0] + ox, T.p[1] - w.h * 0.6, T.p[2] + oz));
    if (on) return startBreach(d, 'sweep', [T.p[0], T.p[1] + 0.8, T.p[2]]);
  }
  const wall = wallAhead(sim, d.p, dir, Math.min(dh, 16 * k), feet + 0.5 * k, d.p[1] + 0.4 * k);
  if (!wall || wall.s > dh - 0.5) return null;
  const at = [wall.p[0], wall.p[1], wall.p[2]];
  if (wall.timber) {
    // timber: its fire (a plank takes more to break out than a stone, and it burns)
    if (d.fuel > 0.4) return startBreach(d, 'burn', at);
    return null;
  }
  const hurt = d.health < d.maxHealth * WALLS.minHealth;
  // masonry: what a charge would break out of it (voxels), against a hole through it
  const n = chargeEnergy(d) / Math.max(1, wall.work);
  const through = Math.max(2, (wall.thick / w.h) * 2);
  if (!hurt && n >= through) return startBreach(d, 'charge', at);
  // too stout as it stands: its fire first (the stone cracks), then its weight
  if (d.fuel > 0.4 && (w.crack[wall.i] ?? 0) < WALLS.heatMax - 0.05) return startBreach(d, 'burn', at, { then: hurt ? null : 'charge' });
  if (!hurt && n >= through * 0.35 && !canFly(d)) return startBreach(d, 'charge', at); // (no other way: it batters at it)
  return null;
}

/** One step of the breach it is at. Returns true while it goes on (the caller does nothing else). */
export function stepBreach(ai, d, w, dt) {
  const b = d.breach;
  if (!b) return false;
  if (d.mode !== 'ground') {
    d.breach = null;
    return false;
  }
  b.t += dt;
  let on;
  if (b.kind === 'charge') on = stepCharge(ai, d, w, dt, b);
  else if (b.kind === 'sweep') on = stepSweep(ai, d, w, dt, b);
  else on = stepBurn(ai, d, w, dt, b);
  if (!on) {
    d.breach = null;
    d.ram = 0;
    d.tailSwing = d.tailLift = d.tailStraight = 0;
    d.breachCool = 2.5;
    d.blocked = 0;
    if (b.then && d.health > d.maxHealth * WALLS.minHealth) startBreach(d, b.then, b.at);
  }
  return true;
}

// -----------------------------------------------------------------------------
// the charge

/** Its own run (not groundMove: that stops at a wall): straight at it, the feet on the ground. */
function run(ai, d, w, dt, yaw, speed, acc) {
  const k = d.k;
  d.mode = 'ground';
  d.rear = 0;
  d.yaw += clamp(wrap(yaw - d.yaw) * 4, -2.5, 2.5) * dt;
  d.speed += clamp(speed - d.speed, -12 * dt, acc * dt);
  if (d.speed < 0.01) d.speed = 0;
  const s = d.speed * dt;
  d.p[0] += Math.sin(d.yaw) * s;
  d.p[2] += Math.cos(d.yaw) * s;
  const cl = clearance(0, k, d.crouch);
  const gy = smoothGround(w, d.p[0], d.p[2], d.p[1] + 1.3 * k - cl) + cl;
  d.p[1] = approach(d.p[1], gy, 9, dt);
  d.crouch = approach(d.crouch, 0, 3, dt);
  d.fold = approach(d.fold, 1, 1.5, dt);
  d.groundF = approach(d.groundF, 1, 2.5, dt);
  d.bank = approach(d.bank, 0, 3, dt);
  d.pitch = approach(d.pitch, 0, 3, dt);
  d.flapAmp = approach(d.flapAmp, 0, 2, dt);
  d.vy = 0;
  d.cling = 0;
  const stride = (1.3 + 0.12 * d.speed) * k;
  const before = Math.floor(d.gait * 2);
  d.gait += s / stride;
  if (Math.floor(d.gait * 2) !== before) ai.footfall(d, w);
  d.undulate = approach(d.undulate, Math.min(1, d.speed / (2.5 * k)), 3, dt);
}

function stepCharge(ai, d, w, dt, b) {
  const k = d.k, sim = ai.sim;
  const dx = b.at[0] - d.p[0], dz = b.at[2] - d.p[2];
  const dh = Math.hypot(dx, dz);
  if (b.phase === 'go') {
    b.dir = dh > 0.1 ? [dx / dh, 0, dz / dh] : [Math.sin(d.yaw), 0, Math.cos(d.yaw)];
    b.phase = 'run';
    b.t = 0;
    ai.roar(d, w);
  }
  if (b.phase === 'run') {
    const yaw = Math.atan2(b.dir[0], b.dir[2]);
    // (turned to it first: no run while it still faces away)
    const facing = Math.abs(wrap(yaw - d.yaw)) < 0.5;
    run(ai, d, w, dt, yaw, facing ? WALLS.speed * Math.sqrt(k) : 1.2 * k, WALLS.accel * Math.sqrt(k));
    d.ram = approach(d.ram ?? 0, facing ? 1 : 0, 5, dt);
    d.look = [b.at[0], d.p[1] - 0.1 * k, b.at[2]];
    // its head and shoulders meet it (the head down, tucked: ~1.5 k m ahead of the chest)
    const F = [Math.sin(d.yaw), 0, Math.cos(d.yaw)];
    const feet = d.p[1] - clearance(0, k, 0);
    const wall = wallAhead(sim, d.p, F, 1.5 * k + d.speed * dt + w.h, feet + 0.4 * k, d.p[1] + 0.5 * k);
    if (wall) return chargeHit(ai, d, w, b, wall, F);
    // past where it was and nothing there (already down), or far too long about it
    if (dh < 1.0 * k || b.t > 9 || dx * b.dir[0] + dz * b.dir[2] < -0.5 * k) return false;
    return true;
  }
  // dazed against it, or carried on through
  d.ram = approach(d.ram ?? 0, 0, 3, dt);
  if (b.phase === 'through') {
    run(ai, d, w, dt, d.yaw, Math.min(d.speed, 3 * Math.sqrt(k)), 0);
    return b.t < 0.7;
  }
  ai.groundMove(d, w, dt, null, 0);
  d.dazed = Math.max(0, (d.dazed ?? 0) - dt);
  return d.dazed > 0;
}

function chargeHit(ai, d, w, b, wall, F) {
  const k = d.k, sim = ai.sim;
  const v = d.speed, m = CHARGE.mass * k ** 3;
  const E = 0.5 * m * v * v;
  const share = CHARGE.share;
  const give = E * share;
  const feet = d.p[1] - clearance(0, k, 0);
  // the face it presses with: its shoulders' width, from its knees to over its back
  // (the chest contact: its face, from its knees up)
  const height = contactAt(CHEST, k).height;
  const q = [wall.p[0] - F[0] * w.h * 0.5, feet + CHEST.at[1] * k + height / 2, wall.p[2] - F[2] * w.h * 0.5];
  const r = rigRam(sim, CHEST, k, q, F, give, { into: wall.thick + w.h, speed: v * 0.8 });
  // the thud, the shockwave, the sound of scales on stone (the breaking is ramStructure's)
  hitImpact(sim, { pos: q, normal: [-F[0], 0, -F[2]], mass: m, velocity: [F[0] * v, 0, F[2] * v], materials: ['scales', wall.M.name], radius: 0.6 * k, size: 3 * k, sizeA: 2 * k, source: d, kind: 'crash', name: 'the dragon', noiseKind: 'dragon', effects: { crush: false } });
  // is the way open now?
  // (a hole its shoulders pass: the middle of its chest and a line to each side)
  const S = [F[2], 0, -F[0]];
  let still = false;
  for (const o of [0, 0.45 * k, -0.45 * k]) still ||= !!wallAhead(sim, [d.p[0] + S[0] * o, d.p[1], d.p[2] + S[2] * o], F, 1.5 * k + wall.thick + w.h, feet + 0.6 * k, d.p[1] + 0.2 * k);
  const through = !still && r.broke > 0;
  // what its own body took: its share of what it did to the wall; stopped dead, all the rest
  const body = through ? (r.used * (1 - share)) / share : E - r.used;
  const hp = body / (WALLS.jPerHp * k ** 3);
  d.health = Math.max(0, d.health - hp * (1 - clamp(d.scaleArmour ?? 0, 0, 0.9)));
  d.hurtFlash = 0.4;
  if (through) {
    d.speed = v * Math.sqrt(Math.max(0, 1 - r.used / Math.max(give, 1))) * 0.8;
    // (through something on its way, the rubble of its last blow: on at the wall it was going for)
    b.phase = Math.hypot(b.at[0] - q[0], b.at[2] - q[2]) > 2 * k && r.used < 0.3 * give ? 'run' : 'through';
  } else {
    d.speed = 0;
    d.dazed = WALLS.dazed * clamp(v / (WALLS.speed * Math.sqrt(k)), 0.3, 1);
    b.phase = 'dazed';
  }
  b.t = 0;
  d.rams = (d.rams ?? 0) + 1;
  d.lastRam = { broke: r.broke, cracked: r.cracked, used: r.used, E, v, hp, through };
  w.events.push({ type: 'dragonRam', pos: q, time: w.time, name: 'the dragon', broke: r.broke, through, speed: v, damage: hp, material: wall.M.name });
  w.noises.push({ p: q.slice(), loud: 50 * k, time: w.time, kind: 'dragon' });
  if (d.health <= 0) w.events.push({ type: 'dragonHit', pos: d.chest.slice(), time: w.time, name: 'the dragon (the wall)' });
  return true;
}

// -----------------------------------------------------------------------------
// its weight coming down (a fall, a landing)

/**
 * Its weight (× massK) coming down at v m/s on what is built at `at`, over size m: one
 * ramStructure pushed down (the roof's tiles and boards, a vault, a wall top). → what broke.
 */
export function slam(ai, d, w, at, v, massK = 1, size = undefined) {
  if (!(v > 0.5)) return { broke: 0, cracked: 0, used: 0 };
  const E = rigRamEnergy(SLAM, v, d.k, massK);
  // (the belly contact's face, or as wide as asked)
  const r = rigRam(ai.sim, BELLY, d.k, [at[0], at[1] + w.h * 0.25, at[2]], [0, -1, 0], E, { width: size, height: size, speed: v * 0.6 });
  if (r.broke) w.events.push({ type: 'dragonSlam', pos: at.slice(), time: w.time, name: 'the dragon', broke: r.broke, speed: v });
  return r;
}

// -----------------------------------------------------------------------------
// the tail

/** The tail's root (its hips), the way it points back, its length. */
function tailFrame(d) {
  const S = d.spine;
  const H = S[d.iHip], N = S[Math.min(S.length - 1, d.iHip + 3)];
  // (the way it points back before the swing turned it: pose() keeps it)
  if (d.tailBack) return { H, back: d.tailBack, L: PLAN.tail * d.k };
  const bx = N[0] - H[0], bz = N[2] - H[2];
  const l = Math.hypot(bx, bz) || 1;
  return { H, back: [bx / l, 0, bz / l], L: PLAN.tail * d.k };
}

function stepSweep(ai, d, w, dt, b) {
  const k = d.k, sim = ai.sim;
  const L = PLAN.tail * k;
  if (!d.spine) return false;
  const { H } = tailFrame(d);
  const hx = b.at[0] - H[0], hz = b.at[2] - H[2];
  const hd = Math.hypot(hx, hz);
  d.look = null;
  if (b.phase === 'go') {
    // near enough for its tail to reach, then round: its back to the place
    const dh = Math.hypot(b.at[0] - d.p[0], b.at[2] - d.p[2]);
    b.from ??= d.p.slice();
    // (its chest to within half its tail's length: its hips are a trunk behind it, and come round to about there)
    if (dh > L * 0.45 && !(d.blocked > 0.4) && b.t < 12) {
      ai.groundMove(d, w, dt, b.at, 3.5 * Math.sqrt(k));
      return true;
    }
    b.phase = 'turn';
    b.t = 0;
    d.blocked = 0;
    // (back out along the line it came in on: its trunk then lies on a line through the place, its tail
    // square to the wall it faces, not along its battlement)
    const fx = b.at[0] - b.from[0], fz = b.at[2] - b.from[2];
    const fl = Math.hypot(fx, fz);
    const dir = fl > 1 ? [fx / fl, fz / fl] : [(b.at[0] - d.p[0]) / (dh || 1), (b.at[2] - d.p[2]) / (dh || 1)];
    b.away = [b.at[0] - dir[0] * 1.7 * L, 0, b.at[2] - dir[1] * 1.7 * L];
  }
  if (b.phase === 'turn') {
    // it walks off from it until its body lies away from the place, its hips within the tail's reach
    const B = d.tailBack ?? [-Math.sin(d.yaw), 0, -Math.cos(d.yaw)];
    const aligned = hd > 0.1 && (hx * B[0] + hz * B[2]) / hd > 0.8;
    // (its hips far enough off that its tail has room to wind up before the place, and near enough
    // that its tail, raised to the place's height, still reaches it: its length is what it is)
    const up = Math.max(0, b.at[1] - H[1]);
    const far = Math.sqrt(Math.max(0.04 * L * L, (WALLS.reach * L) ** 2 - up * up));
    // (and not so near that it would have to raise it steeper than it can: its tail would meet the wall under the place)
    const near = Math.max(Math.min(0.62 * L, 0.75 * far), up / Math.tan(WALLS.lift));
    if (near >= far) return false; // (too high for its tail)
    if (aligned && hd > near && hd < far && tailClear(sim, w, H, b.at)) {
      b.phase = 'wind';
      b.t = 0;
    } else if (b.t > 9 || (aligned && hd > far + 0.15 * L) || d.blocked > 1.2) {
      // not from here: once more from the start, then it lets it be
      if (++b.tries > 1) return false;
      b.phase = 'go';
      b.t = 0;
      return true;
    } else {
      ai.groundMove(d, w, dt, b.away, (aligned ? 1.2 : 2.2) * Math.sqrt(k));
      return true;
    }
  }
  ai.groundMove(d, w, dt, null, 0);
  const { back } = tailFrame(d);
  // the side the place lies to (of straight back): it winds to the other and whips through it
  if (b.phase === 'wind') {
    if (b.side === undefined) {
      const cr = back[2] * hx - back[0] * hz; // (> 0: the place to the +angle side, as pose() turns it)
      b.side = cr >= 0 ? 1 : -1;
      // the stroke: from a little before the place to well past it (the swing that points the part of
      // the tail at the place's distance at it; not the whole arc: it would spend itself on the
      // battlement on the way)
      const ut = clamp(hd / (L * Math.cos(Math.atan2(Math.max(0, b.at[1] - H[1]), Math.max(hd, 0.3 * L)))), 0.3, 1);
      const mid = Math.atan2(cr, back[0] * hx + back[2] * hz) / ut ** WALLS.bend;
      b.a0 = clamp(mid - b.side * WALLS.before, -WALLS.swing, WALLS.swing);
      b.a1 = clamp(mid + b.side * WALLS.past, -WALLS.swing, WALLS.swing);
      // how high: its tail raised from its root so that it passes through the place
      b.lift = clamp(Math.atan2(b.at[1] - H[1], Math.max(hd, 0.3 * L)), -0.1, WALLS.lift);
      b.E0 = b.E = sweepEnergy(d) * (d.force ?? 1) ** 2;
      b.struck = new Set();
      b.broke = 0;
      b.flung = 0;
    }
    const u = clamp(b.t / WALLS.windT, 0, 1);
    d.tailSwing = b.a0 * u * u * (3 - 2 * u);
    d.tailLift = b.lift * u;
    d.tailStraight = Math.min(1, u * 2);
    if (u >= 1) {
      b.phase = 'swing';
      b.t = 0;
      ai.roar(d, w);
    }
    return true;
  }
  if (b.phase === 'swing') {
    // the stroke: at the speed its energy gives (it slows by what it spends on what it meets)
    const om = ((2 * WALLS.swing) / (WALLS.swingT * Math.sqrt(k))) * Math.sqrt(Math.max(0, b.E / b.E0));
    const a0 = d.tailSwing;
    const a1 = a0 + b.side * om * dt;
    tailStrike(ai, d, w, dt, b, a0, a1);
    d.tailSwing = a1;
    if (b.side * a1 >= b.side * b.a1 || b.E < 0.12 * b.E0) {
      // (stopped dead by what it met: bruised by what it could not break)
      if (b.E < 0.12 * b.E0 && b.stopped) {
        const hp = (b.stopped * 0.5) / (WALLS.jPerHp * k ** 3);
        d.health = Math.max(0, d.health - hp);
        d.hurtFlash = 0.3;
      }
      b.phase = 'recover';
      b.t = 0;
      d.sweeps = (d.sweeps ?? 0) + 1;
      d.lastSweep = { broke: b.broke, flung: b.flung, used: b.E0 - b.E, E: b.E0 };
      w.events.push({ type: 'dragonSweep', pos: b.at.slice(), time: w.time, name: 'the dragon', broke: b.broke, flung: b.flung });
      w.noises.push({ p: b.at.slice(), loud: 35 * k, time: w.time, kind: 'dragon' });
    }
    return true;
  }
  // back behind it
  d.tailSwing = approach(d.tailSwing ?? 0, 0, 3, dt);
  d.tailLift = approach(d.tailLift ?? 0, 0, 3, dt);
  d.tailStraight = approach(d.tailStraight ?? 0, 0, 3, dt);
  if (b.t > 1.2) {
    d.tailSwing = 0;
    d.tailLift = 0;
    d.tailStraight = 0;
    return false;
  }
  return true;
}

/**
 * Is the way clear for its tail, raised from its hips H straight at the place (nothing built under
 * the line on the way: else its tail would meet the wall below the place and stop there)?
 */
function tailClear(sim, w, H, at) {
  const dx = at[0] - H[0], dz = at[2] - H[2];
  const hd = Math.hypot(dx, dz);
  if (hd < 0.5) return false;
  const slope = (at[1] - H[1]) / hd;
  for (let r = 0.4; r < hd - w.h * 0.75; r += w.h * 0.5) if (built(sim, w, w.voxelAt(H[0] + (dx / hd) * r, H[1] + slope * r - 0.15, H[2] + (dz / hd) * r))) return false;
  return true;
}

/** Where the part of the tail at u (0 its root, 1 its tip) is, swung by angle a (as pose() draws it). */
function tailAt(d, u, a, lift) {
  const { H, back, L } = tailFrame(d);
  const ang = a * u ** WALLS.bend;
  const c = Math.cos(ang), s = Math.sin(ang);
  const x = back[0] * c + back[2] * s, z = -back[0] * s + back[2] * c;
  const cp = Math.cos(lift), sp = Math.sin(lift);
  return [H[0] + x * L * u * cp, H[1] + L * u * sp, H[2] + z * L * u * cp]; // (held out straight from its root, raised by lift rad: pose())
}

/** The stroke from angle a0 to a1 this step: what the tail's parts meet. */
function tailStrike(ai, d, w, dt, b, a0, a1) {
  const k = d.k, sim = ai.sim, h = w.h;
  const share = SWEEP.share;
  for (let n = 0; n < TAIL.length && b.E > 0; n++) {
    const u = TAIL_U[n], part_ = TAIL[n];
    const p0 = tailAt(d, u, a0, b.lift), p1 = tailAt(d, u, a1, b.lift);
    const mv = [p1[0] - p0[0], 0, p1[2] - p0[2]];
    const ml = Math.hypot(mv[0], mv[2]);
    if (ml < 1e-4) continue;
    const dir = [mv[0] / ml, 0, mv[2] / ml];
    const v = ml / Math.max(dt, 1e-3);
    const rad = contactAt(part_, k).r;
    // men in its way: struck and flung
    for (const e of w.enemies ?? []) {
      if (e.dead || b.struck.has(e) || e.held) continue;
      const ex = e.p[0] - p1[0], ez = e.p[2] - p1[2];
      if (Math.hypot(ex, ez) > rad + 0.45 + ml || p1[1] < e.p[1] - 0.3 || p1[1] > e.p[1] + 2) continue;
      b.struck.add(e);
      b.flung++;
      const mk = contactMass(part_, k);
      hitImpact(sim, { pos: [e.p[0], p1[1], e.p[2]], mass: mk, velocity: [dir[0] * v, 0, dir[2] * v], materials: ['scales', 'flesh'], target: e, source: d, zone: p1[1] - e.p[1] > 1.4 ? 'head' : p1[1] - e.p[1] > 0.8 ? 'torso' : 'legs', kind: 'strike', name: "the dragon's tail", noiseKind: 'dragon', contactTime: 0.05, effects: { knock: false, crush: false } });
      // (he goes with it: the blow's speed shared with his weight)
      const dv = (v * mk) / (mk + 85);
      if (!e.dead || e.p) fling(sim, e, { v: [dir[0] * dv * 0.8, 2 + dv * 0.25, dir[2] * dv * 0.8], cause: 'tail', stun: 3, spin: 3 });
      b.E -= 0.5 * 85 * dv * dv;
    }
    const pl = sim.ai?.player;
    if (pl && !b.struck.has(pl) && Math.hypot(pl.p[0] - p1[0], pl.p[2] - p1[2]) < rad + 0.45 + ml && p1[1] > pl.p[1] - 0.3 && p1[1] < pl.p[1] + 2) {
      b.struck.add(pl);
      b.flung++;
      w.events.push({ type: 'dragonTail', pos: pl.p.slice(), time: w.time, name: 'the dragon', v: [dir[0] * v, 0, dir[2] * v], damage: clamp(v * 2.5 * k, 10, 70) });
    }
    // what is built in its way (between where it was and where it is, its own thickness on)
    let hit = null;
    for (let s = 0; s <= ml + rad && !hit; s += h * 0.5) {
      const q = [p0[0] + dir[0] * s, p1[1], p0[2] + dir[2] * s];
      const i = w.voxelAt(q[0], q[1], q[2]);
      if (built(sim, w, i)) hit = { q, M: MATERIALS[w.mat[i]] };
    }
    if (!hit) continue;
    // this part's share of what the sweep has left (the outer parts move fastest: the most)
    const part = (u * u) / TAIL_UU;
    const E = b.E * Math.max(part, 0.25) * share;
    const r = rigRam(sim, part_, k, hit.q, dir, E, { speed: v * 0.6 });
    b.broke += r.broke;
    b.E -= r.used / share;
    if (r.broke || r.cracked) hitImpact(sim, { pos: hit.q, normal: [-dir[0], 0, -dir[2]], mass: WALLS.tailKg * DRAGON_KG * k ** 3 * part, velocity: [dir[0] * v, 0, dir[2] * v], materials: ['scales', hit.M.name], radius: rad, size: 1.5, source: d, kind: 'strike', name: "the dragon's tail", noiseKind: 'dragon', effects: { crush: false, shockwave: false } });
    if (!r.broke) {
      // it does not give: this part of the tail stops on it
      b.stopped = (b.stopped ?? 0) + E;
      b.E -= E / share;
    }
  }
}

// -----------------------------------------------------------------------------
// its fire on walls

function stepBurn(ai, d, w, dt, b) {
  const k = d.k, sim = ai.sim;
  if (!b.placed) {
    b.placed = true;
    b.at = onWall(sim, d, b.at);
  }
  const dx = b.at[0] - d.p[0], dz = b.at[2] - d.p[2];
  const dh = Math.hypot(dx, dz);
  d.look = b.at;
  if (d.breathT > 0 || d.windT > 0) {
    d.aim = b.at;
    b.breathed = true;
    ai.groundMove(d, w, dt, null, 0);
    return true;
  }
  // is it still there? (burnt through, fallen, broken: done)
  if (b.breathed && d.breathCool > 0) {
    const M = built(sim, w, w.voxelAt(b.at[0], b.at[1], b.at[2]));
    b.open = !M;
    if (b.then) {
      // weakened enough for its weight, or as far as heat takes it
      const i = w.voxelAt(b.at[0], b.at[1], b.at[2]);
      const c = i >= 0 ? w.crack[i] ?? 0 : 1;
      if (!M || c >= WALLS.heatMax - 0.05 || (b.breaths ?? 0) >= 4) return false;
      if (chargeEnergy(d) / Math.max(1, breakWork(w, i) * Math.max(0.05, 1 - c)) >= 8) return false;
    } else if (!M || (b.breaths ?? 0) >= (b.max ?? 3)) {
      b.then = null;
      return false;
    }
  }
  if (b.t > 60) return false;
  // where its fire reaches it: within 6 k m, facing it
  if (dh > 6 * k) {
    ai.groundMove(d, w, dt, b.at, 3.5 * Math.sqrt(k));
    if (d.blocked > 1.5) return false;
    return true;
  }
  // its body towards it (its neck turns only so far): a few steps round until it faces the place
  const F = d.forward ?? [Math.sin(d.yaw), 0, Math.cos(d.yaw)];
  const fl = Math.hypot(F[0], F[2]) || 1;
  if (dh > 0.5 && (F[0] * dx + F[2] * dz) / (fl * dh) < 0.75 && b.t < 45) {
    ai.groundMove(d, w, dt, dh > 3 * k ? b.at : [d.p[0] + dx * 9, 0, d.p[2] + dz * 9], 1.6 * Math.sqrt(k));
    return true;
  }
  ai.groundMove(d, w, dt, null, 0);
  if (d.fuel > 0.3 && d.breathCool <= 0) {
    ai.startBreath(d, b.at, 0.5);
    b.breaths = (b.breaths ?? 0) + 1;
  } else if (d.fuel <= 0.3 && d.breathCool <= 0 && b.breathed && !b.then) return false;
  return true;
}

/**
 * The jet on what it lands on (hit: { s, p } of ai.ray), this step: masonry there cracks by the
 * heat (thermal shock: more in the middle, up to WALLS.heatMax), a flake bursting off its face
 * now and then, its dust; the place is marked for the load check (cracked stone bears less), and
 * kept as a place that burns (stepBurns).
 */
export function heatWall(ai, d, w, dt, hit) {
  if (!hit?.p) return 0;
  const sim = ai.sim, k = d.k, h = w.h;
  const r = Math.max(0.7 * k, 1.5 * h);
  let n = 0, flake = null;
  sim.forSphere(hit.p, r, (i) => {
    const M = built(sim, w, i);
    if (!M) return;
    if (M.combustible) {
      n++;
      return;
    }
    // (stone, brick, concrete, plaster, tiles: what does not burn cracks)
    const c = w.center(...w.coords(i));
    const dd = Math.hypot(c[0] - hit.p[0], c[1] - hit.p[1], c[2] - hit.p[2]);
    if (dd > r) return;
    const c0 = w.crack[i] ?? 0;
    if (c0 >= WALLS.heatMax) return;
    w.crack[i] = Math.min(WALLS.heatMax, c0 + WALLS.spall * (1 - dd / r) * k * dt);
    n++;
    if (dd < h && !flake) flake = { c, M };
  });
  if (!n) return 0;
  d.heatT = (d.heatT ?? 0) - dt;
  if (d.heatT <= 0) {
    d.heatT = 0.5;
    markDamaged(w, hit.p.slice(), r);
    // a flake off the hot face: its dust, its crack heard (the shared spall event)
    if (flake && !flake.M.combustible) {
      raiseDust(w, hit.p, 0.15 * k, { color: flake.M.color ?? [0.5, 0.5, 0.48], v: [-d.headDir[0] * 1.5, 0.6, -d.headDir[2] * 1.5], r: 0.5 * k });
      if (simRandom() < 0.5) w.events.push({ type: 'spall', pos: flake.c, time: w.time, name: flake.M.name });
    }
    const B = (w.dragonBurns ??= []);
    const old = B.find((q) => Math.hypot(q.p[0] - hit.p[0], q.p[1] - hit.p[1], q.p[2] - hit.p[2]) < 2 * r);
    if (old) old.until = w.time + WALLS.burnFor;
    else {
      if (B.length >= 8) B.shift();
      B.push({ p: hit.p.slice(), r: Math.max(r, 1.5), until: w.time + WALLS.burnFor, next: 0 });
    }
  }
  return n;
}

/**
 * The places its fire landed on: while something burns there (the fire simulation's), the place
 * is marked for the load check every WALLS.burnEvery s, so charred timber that no longer bears
 * what is on it comes down (sim/collapse.js).
 */
export function stepBurns(ai, w, dt) {
  const B = w.dragonBurns;
  if (!B?.length) return;
  for (let n = B.length - 1; n >= 0; n--) {
    const q = B[n];
    if (w.time > q.until) {
      B.splice(n, 1);
      continue;
    }
    q.next -= dt;
    if (q.next > 0) continue;
    q.next = WALLS.burnEvery;
    let burning = false;
    ai.sim.forSphere(q.p, q.r, (i) => {
      if (w.flags[i] & F_BURNING) burning = true;
    });
    // (watched as long as it burns: timber takes its minutes to burn through)
    if (burning) {
      q.until = Math.max(q.until, w.time + 30);
      markDamaged(w, q.p.slice(), q.r);
    }
  }
}
