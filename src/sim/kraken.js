import { rot, waveHeight } from './buoyancy.js';
import { seaWaves } from './waveSpray.js';
import { pushSpray } from './hullSpray.js';
import { splashAt } from './cetaceans.js';
import { emitSound } from '../ai/perception.js';
import { snatchMan, releaseMan, stepSnatched } from './bodyRagdoll.js';
import { cursor } from './events.js';
import { simRandom } from './rng.js';
import { rigOf, builtinRigFile } from '../rig/rigFiles.js';
import { compileRigForces, rigTrack, rigContact, sampleRigForces, stepRigForces, answerBody } from './rigForces.js';
/**
 * What the kraken knows of its prey, a ship (ENG-134: the engine imports no ship): her shape (her
 * half-breadth, rail, stem, stern, keel, decks), what its blows do to her (her hull struck, her rig
 * struck, her damage), getting her under way, the sea's floor under her, her crew abandoning her.
 * Given by the ship's module when it is loaded (src/ship/worldSteps.js).
 */
export const PREY = {};


/**
 * The kraken: a gigantic octopus that lurks deep, comes up beside a ship, takes her in its arms,
 * crushes her and drags her under (w.krakens; render/kraken.js draws it; models/kraken.js places
 * one; ?scenario=kraken).
 *
 * The animal. A mantle `size` m long (30), a head with two big eyes, eight arms each 2.1 mantles
 * long (63 m: over a frigate's deck and round her hull, or up to her tops), 1.8 m thick at the
 * root, a hand's breadth at the tip. Its body is a point mass (~4,600 t with the water it moves)
 * that swims to where its state wants it (thrust-limited: KRAKEN.accel; mantle first, as an
 * octopus jets, the arms trailing), with its attitude: A the axis from the head to the mantle's
 * end, W its back, Lt its side (body frame: x = Lt, y = W, z = A).
 *
 * The arms. Each a chain of KRAKEN.nodes points (position-based: explicit velocities, then the
 * segments' lengths and the hull's surface projected, the velocities taken from what moved),
 * rooted in its socket on the ring round the mouth. What moves a point: its weight (in the
 * water nearly none: an octopus is as dense as the sea; in the air all of it, less what the
 * muscle carries), the water's drag (strong) or the air's (slight), and the muscle: a spring to
 * where the arm's task wants that point (inverse kinematics by a goal curve: each point's place
 * along it by its arc length), its acceleration limited. The tasks:
 *  - trail: behind the body as it swims, a slow wave down them;
 *  - loll: spread on the surface round the body, awash;
 *  - flail: out of the sea and up (15–25 m), swaying, now and then slapped down flat on the water;
 *  - wrap: along a path on a ship (her frame: it follows her as she moves, heels and sinks): for
 *    a hull, out of the sea up her near side, over the rail, across the deck, down the far side,
 *    under the keel and up again (a loop round her, and on round as far as the arm is long); for
 *    a mast, over the rail to it and round it in a coil climbing it. The arm lays itself along
 *    the path from its root on (a front running out at KRAKEN.reach m/s; ahead of it the arm
 *    rears up); a point that has come to its place on the ship grips there (its suckers: held to
 *    her frame from then on). The span between the socket and the first grip is free: it
 *    stretches and shortens with the distance (a muscular arm does), and pulls: a spring to the
 *    length it wants (reeled in to squeeze, heel or drag), up to the muscle's force (2 MN: ~10 m²
 *    of muscle at 0.2 MPa), on the ship at the grip (frigate: Frigate.impulse on her hull's body;
 *    a boat: its body's rates) and back on the kraken's body.
 *  - recoil: let go and drawn back (flinching).
 *
 * The water. A point of an arm coming up through the surface throws a splash (pushSpray: a
 * column, render/waveSpray.js emitColumn), one slapped down on it a bigger one with its rings
 * and foam (sim/cetaceans.js splashAt); an arm standing through the surface leaves white water
 * round it (a 'wake' event). The body coming up: a swell over it (K.swell: render/ocean.js lifts
 * the sea there), the water boiling white as it nears, columns round the mantle as it breaks
 * through; going down the same and the hole closing over it.
 *
 * What it does (K.state):
 *   lurk      deep (KRAKEN.depth under the sea), roaming slowly round where it lives;
 *   stalk     under a target ship, coming up beside her from below (faster than she sails);
 *   rise      up to the surface beside her: the swell, the boil, the mantle breaking through
 *             ('surfaced');
 *   surfaced  at the surface with no ship to take: arms lolling and flailing;
 *   seize     the arms out of the sea and onto her: round her hull, round her masts ('seized'
 *             when most hold);
 *   crush     squeezing: the mast arms reeled in (she heels towards it; the masts go one after
 *             another: shipDamage.rigStruck), the hull arms tightening (her sides stove in:
 *             shipDamage.hullStruck, holes of half a square metre: the sea comes in, stepDamage);
 *   drag      down, the arms shortening: she is pulled under as she fills ('draggedUnder' when
 *             her rail is KRAKEN.under m down), then let go to sink;
 *   submerge  back down to where it lurks ('submerged').
 * It flinches (K.flinch: a round shot through it, an explosion near it, fire at an arm): the arms
 * hit let go and draw back; hurt enough (K.health under KRAKEN.flee) it lets go of everything and
 * goes down, in a cloud of its ink (w.inkClouds: render/kraken.js draws it, a black slick spreading
 * on the sea and a cloud under it).
 *
 * In her rig and in each other's way: an arm's free points are kept out of her masts, yards and
 * shrouds (capsules in her frame: `rigCapsules`, the yards as they are braced, a lost mast's stump)
 * and out of each other (`armsApart`: the points of different arms, by their thickness, a grid of
 * cells). The sea's bottom (src/ship/frigateWorld.js floorAt, given in PREY: the voxels, else the open sea's 30 m)
 * is under it: it lurks no deeper than its belly on it, it lies on it, its arms on it.
 *
 * Its prey (`snatching`, while it crushes and drags her): now and then one of its free arms reaches
 * for a man on her open deck (or in a boat in the water by her), takes him round the chest and
 * lifts him, his body swinging (src/ship/deckRagdoll.js snatchMan: a ragdoll held to the arm's tip),
 * and drags him under (dead: m.taken 'kraken'); KRAKEN.snatchEvery s apart, KRAKEN.snatchMax at most.
 *
 * Its voice: a 'roar' event (src/audio/sound.js roar: the dragon's, lower in a kraken's own to come)
 * as it breaks the surface, takes her, takes a man and flees.
 *
 * Her sinking is the ship's own (src/ship/shipDamage.js stepDamage: holed past foundering she
 * fills through her ports and hatches and goes down, drawn going down, lying on the bottom: F.wreck);
 * the kraken only holes her and pulls. Foundering in its arms, her crew abandon her
 * (src/ship/tactics.js abandonShip, given in PREY: the boats, the swimmers). A lookout sights it through
 * world.seaMonsters (its contact K.contact { kind: 'monster', p, kraken, gone }: there while
 * anything of it shows over the sea; src/ship/battle.js lookout, tactics.js flee).
 *
 *   spawnKraken(world, { at: [x, z], depth, size, roam, seed }) → Kraken
 *   K.attack(ship, { side })   ship: a frigate (an entry of w.frigates) or a boat (of w.floats)
 *   K.rise()                   up to the surface where it is (or beside its target)
 *   K.submerge()               let go, down
 *   K.flinch(severity 0..1, at)
 *   K.on(event, fn)            'surfaced' | 'seized' | 'mastSnapped' | 'draggedUnder' | 'submerged' | 'flinched' | 'state'
 *   K.state, K.visible, K.health, K.target, K.arms[i] { x (Float32Array 3·n), grips, task }
 *   stepKrakens(sim, dt)       (sim/simulation.js, after the frigates' step)
 */
/** Its body as its rig file has it (public/examples/rigs/kraken.rig.json body, FEAT-200: the file is the source; its look is its 📦 library object's, creatures/fantasy/kraken). */
const BODY = rigOf('kraken').body;
/**
 * Its arms as its rig file has them (FEAT-208, PLAN3 HM): its chains (arm0 … arm7, the points of each) and their
 * flesh (arm: sink, the weight left over in the sea and in the air; drag; the muscle's stiffness by task and its
 * most). The built-in file's when a kept copy has none.
 */
const ARM_RIG = (() => {
  let r = rigOf('kraken');
  if (!r.arm || !r.chains) r = builtinRigFile('kraken').rigs.kraken;
  const chains = Object.entries(r.chains ?? {}).filter(([id]) => /^arm\d+$/.test(id));
  return { ...r.arm, chains: chains.length || 8, nodes: chains[0]?.[1]?.nodes ?? BODY.nodes };
})();
export const KRAKEN = {
  size: BODY.size, // m: the mantle's length
  arm: BODY.arm, // × size: an arm's length
  nodes: ARM_RIG.nodes, // points of an arm (its chain's, the file's)
  arms: ARM_RIG.chains, // its arms (its chains arm0 …)
  armR0: BODY.armR0, // × size: an arm's radius at its root
  armR1: BODY.armR1, // at its tip
  depth: 60, // m under the sea: where it lurks
  speed: 12, // m/s: its best pace (it overhauls a frigate)
  cruise: 2, // roaming
  riseSpeed: 5,
  accel: 2.6, // m/s²: its thrust on its mass (jet and arms)
  sink: 4.2, // m/s²: what it bears down with, a ship in its arms
  dt: 1 / 30, // s: its step at most (the simulation's is cut up)
  mass: BODY.mass, // kg (its object's weight: its 📦 entry's kg, scripts/codeObjects.mjs checks they agree)
  added: 1.0, // the water moved with it
  reach: 11, // m/s: an arm laid along its path (slower where it has to get round her)
  crushTime: 20, // s of squeezing before it drags her down
  reel: 1.4, // m/s: an arm shortening
  dragSpeed: 3, // m/s down
  under: 6, // m: her rail this far under the sea: 'draggedUnder'
  letGo: 45, // m: her rail this far under: let go (sooner when she lies on the bottom: F.wreck)
  sight: 1200, // m: a lookout sees it on the surface this far in clear weather (src/ship/battle.js)
  flee: 0.35, // its health under this: it lets go and goes down
  shotE: 6e6, // J of round shot through it that would kill it (a 18-pounder at 400 m/s: 0.65 MJ)
  snatchEvery: 9, // s between its arms reaching for a man
  snatchMax: 3, // men taken an attack
  snatchReach: 0.8, // × an arm's length: how far from its socket a man may be
  belly: 0.24, // × size: its belly over the bottom (its body's centre no lower)
  ink: 28, // s an ink cloud lasts
};

/**
 * Its grip and pull from its rig file (FEAT-201: public/examples/rigs/kraken.rig.json contacts and forces, compiled
 * by sim/rigForces.js; the built-in file's when a kept copy has none): an arm's pull (grip round her hull, gripMast
 * round a mast, drag dragging her down: each a spring on the arm's stretch to its cap), its bulk on her near rail
 * (crush, dragLean: a push on the bulk contact), a hull arm's squeeze (crush's strike on the squeeze contact: its
 * energy into her hull, its hole the contact's area, every so often). Not numbers in this file.
 */
export const KRAKEN_FORCES = (() => {
  let r = rigOf('kraken');
  if (!r.contacts || !r.forces) r = builtinRigFile('kraken').rigs.kraken;
  return compileRigForces(r);
})();
const pullTrack = (clip) => rigTrack(KRAKEN_FORCES, clip, { kind: 'pull' });
const PULL = { grip: pullTrack('grip'), gripMast: pullTrack('gripMast'), drag: pullTrack('drag') };
/** An arm's cap (N): the pull of a clip (its track's keyed value; it does not change over the clip). */
const pullCap = (clip) => PULL[clip].kv[0];
const SQUEEZE = rigTrack(KRAKEN_FORCES, 'crush', { kind: 'strike' });
/** Each pull clip's hold (its grip track: N a gripping point is pressed on her with; its contact's μ), or null. */
const GRIP = Object.fromEntries(['grip', 'gripMast', 'drag'].map((c) => {
  const T = rigTrack(KRAKEN_FORCES, c, { kind: 'grip' });
  return [c, T ? { kv: T.kv, mu: KRAKEN_FORCES.contacts[T.ci]?.mu ?? 1 } : null];
}));
/**
 * What an arm's suckers hold (its clip's grip track): N (what presses its gripping points on her: the track's N a
 * point × grips), mu (its contact's μ × e^(μθ), θ how far round her it is laid: a capstan) and the most it can pull
 * with and stay held (N), c the share of the pull off her surface (cos; 0 laid half round her or more).
 */
export function krakenHold(clip, grips, theta = 0, c = 0) {
  const H = GRIP[clip] ?? GRIP.grip;
  const N = H.kv[0] * grips, mu = H.mu * Math.exp(H.mu * theta);
  const sn = Math.sqrt(Math.max(0, 1 - c * c));
  return { N, mu, most: (mu * N) / (sn + mu * Math.max(0, c) || 1e-9) };
}
export const krakenPull = (clip) => ({ cap: pullCap(clip), stiffness: PULL[clip].stiffness, damping: PULL[clip].damping });
/**
 * Its bulk's push on her rail (N, in the world: its track's way) t s into crushing her (or dragging her under):
 * the bulk contact's push of the crush (or dragLean) clip, sampled by the engine. out [x, y, z].
 */
export function krakenLean(drag, t, out = [0, 0, 0]) {
  const R = KRAKEN_FORCES;
  out[0] = out[1] = out[2] = 0;
  const n = sampleRigForces(R, drag ? 'dragLean' : 'crush', t, t);
  for (let i = 0; i < n; i++) {
    const S = R.samples[i];
    if (S.kind !== 'push') continue;
    out[0] += S.dir[0] * S.F;
    out[1] += S.dir[1] * S.F;
    out[2] += S.dir[2] * S.F;
  }
  return out;
}
/** A hull arm's squeeze: its strike's energy (J: ½ m v² of what is behind it) and hole (m²: its contact's area). */
export function krakenSqueeze() {
  const c = rigContact(KRAKEN_FORCES, SQUEEZE.contact);
  return { E: 0.5 * c.C.mass * SQUEEZE.kv[0] * SQUEEZE.kv[0], hole: c.C.area };
}
/** The time to the next squeeze (s) at a draw r (0..1) of its random: its track's every, give or take its jitter. */
export const krakenSqueezeEvery = (r) => SQUEEZE.every * (1 - SQUEEZE.jitter + 2 * SQUEEZE.jitter * r);


const G = 9.81;
const UP = [0, 1, 0];
const MASTS = { fore: 15.5, main: 1, mizzen: -14 }; // (src/ship/shipDamage.js: where her masts stand)
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a, o = a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  o[0] = a[0] / l;
  o[1] = a[1] / l;
  o[2] = a[2] / l;
  return o;
};
const cross = (a, b, o = [0, 0, 0]) => {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
  o[0] = x;
  o[1] = y;
  o[2] = z;
  return o;
};
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/* ────────────────────────────── what it takes: a ship, a boat ────────────────────────────── */

/**
 * A ship or a boat for the arms: its frame (toWorld, toShip: cached each step), its hull's shape
 * (half(x, y), rail(x), keel, wl: the waterline's height in its frame, x0..x1), its masts, a push
 * on it (impulse: N·s at a world point).
 */
class Target {
  constructor(ref) {
    this.ref = ref;
    this.frigate = !!ref.ship;
    this.R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    this.O = [0, 0, 0];
    this.G = [0, 0, 0];
    this.v = [0, 0, 0];
    this.hv = [0, 0]; // (a boat's way from the arms' pull: its body has none of its own)
    this.update();
  }
  get ready() {
    return this.frigate || !!this.ref.body;
  }
  /** A boat with a way of its own (sim/boats.js stepDrift: b.vx, b.vz, b.wy, the water's drag on them). */
  get rowed() {
    return !this.frigate && !!this.ref.row && this.ref.body?.vx != null;
  }
  update() {
    if (this.frigate) {
      const s = this.ref.ship, b = s.body;
      this.R = b.R ?? rot(b.yaw, b.roll, b.pitch);
      this.O[0] = b.X;
      this.O[1] = b.Y;
      this.O[2] = b.Z;
      this.G = s.H.G;
      this.v[0] = b.vx;
      this.v[1] = b.vy;
      this.v[2] = b.vz;
      this.x0 = PREY.sternX(0);
      this.x1 = PREY.stemX(0);
      this.wl = 0;
      this.keel = PREY.KEEL_Y - PREY.KEEL_DEPTH;
      this.beam = s.H.Bm;
      this.mass = s.H.M;
      this.level = this.ref.level ?? s.level;
    } else {
      const b = this.ref.body;
      if (!b) return;
      this.R = rot(b.yaw, b.roll, b.pitch);
      this.O[0] = b.X;
      this.O[1] = b.Y;
      this.O[2] = b.Z;
      this.G = b.G;
      this.v[0] = this.rowed ? b.vx : this.hv[0];
      this.v[1] = b.vy ?? 0;
      this.v[2] = this.rowed ? b.vz : this.hv[1];
      this.x0 = b.hull.x0;
      this.x1 = b.hull.x1;
      this.wl = b.eq?.draft ?? 0.3 * b.hull.D;
      this.keel = 0;
      this.beam = b.hull.B;
      this.mass = b.M;
      this.level = this.ref.water?.level ?? 0;
    }
  }
  half(x, y) {
    if (this.frigate) return PREY.halfBreadth(x, clamp(y, PREY.KEEL_Y + 0.01, PREY.railY(x)));
    const h = this.ref.body.hull;
    return Math.max(0, h.half(clamp(x, h.x0, h.x1), clamp(y, h.keel(x) + 0.01, h.sheer(x))));
  }
  rail(x) {
    return this.frigate ? PREY.railY(x) : this.ref.body.hull.sheer(clamp(x, this.x0, this.x1));
  }
  toWorld(q, o = [0, 0, 0]) {
    const R = this.R, g = this.G;
    const x = q[0] - g[0], y = q[1] - g[1], z = q[2] - g[2];
    o[0] = this.O[0] + R[0] * x + R[1] * y + R[2] * z;
    o[1] = this.O[1] + R[3] * x + R[4] * y + R[5] * z;
    o[2] = this.O[2] + R[6] * x + R[7] * y + R[8] * z;
    return o;
  }
  toShip(p, o = [0, 0, 0]) {
    const R = this.R, g = this.G;
    const x = p[0] - this.O[0], y = p[1] - this.O[1], z = p[2] - this.O[2];
    o[0] = R[0] * x + R[3] * y + R[6] * z + g[0];
    o[1] = R[1] * x + R[4] * y + R[7] * z + g[1];
    o[2] = R[2] * x + R[5] * y + R[8] * z + g[2];
    return o;
  }
  dirToWorld(d, o = [0, 0, 0]) {
    const R = this.R;
    const x = d[0], y = d[1], z = d[2];
    o[0] = R[0] * x + R[1] * y + R[2] * z;
    o[1] = R[3] * x + R[4] * y + R[5] * z;
    o[2] = R[6] * x + R[7] * y + R[8] * z;
    return o;
  }
  /** Her side's way across (horizontal, unit: her +z). */
  across(o = [0, 0, 0]) {
    o[0] = this.R[2];
    o[1] = 0;
    o[2] = this.R[8];
    const l = Math.hypot(o[0], o[2]) || 1;
    o[0] /= l;
    o[2] /= l;
    return o;
  }
  /** A push J (N·s, world) on it at world point p. */
  impulse(p, J, dt) {
    if (this.frigate) return this.ref.ship.impulse(p, J);
    const b = this.ref.body;
    if (!b) return;
    const M = b.M + (b.addedMass ?? 0);
    b.vy = (b.vy ?? 0) + J[1] / M;
    const r = [p[0] - b.X, p[1] - b.Y, p[2] - b.Z];
    if (this.rowed) {
      // (its way and its turn: the boat's own, the water's drag on them in its step)
      const Mh = b.M + (b.rho ?? 1025) * (b.water ?? 0);
      b.vx += J[0] / Mh;
      b.vz += J[2] / Mh;
      const L = b.hull?.L ?? 5;
      b.wy = (b.wy ?? 0) + (r[2] * J[0] - r[0] * J[2]) / (Mh * (0.27 * L) ** 2 * 1.3);
      // (no faster than an arm can drag a boat through the water, nor spun faster than it can turn it)
      const v = Math.hypot(b.vx, b.vz);
      if (v > 9) (b.vx *= 9 / v), (b.vz *= 9 / v);
      b.wy = clamp(b.wy, -1.2, 1.2);
    } else {
      this.hv[0] += J[0] / M;
      this.hv[1] += J[2] / M;
    }
    // (its roll and pitch: the moment about G in its own axes)
    const L = cross(r, J);
    const R = this.R;
    b.wr = (b.wr ?? 0) + (R[0] * L[0] + R[3] * L[1] + R[6] * L[2]) / (b.Iroll || M);
    b.wp = (b.wp ?? 0) + (R[2] * L[0] + R[5] * L[1] + R[8] * L[2]) / (b.Ipitch || M);
    void dt;
  }
  /** A boat's way from the arms (its body has heave, roll and pitch only): moved here, the water's drag on it. */
  drift(dt) {
    if (this.frigate || this.rowed) return;
    const b = this.ref.body;
    if (!b) return;
    b.X += this.hv[0] * dt;
    b.Z += this.hv[1] * dt;
    const k = Math.exp(-dt * 0.8);
    this.hv[0] *= k;
    this.hv[1] *= k;
  }
  get sunk() {
    return this.frigate ? !!this.ref.damage?.sunk : !!this.ref.body?.sunk;
  }
  /**
   * Her rig as capsules in her frame ([ax, ay, az, bx, by, bz, r]): the masts' pieces (a lost mast:
   * its stump), the yards as braced now, a shroud each side of each mast (the middle of its fan).
   */
  rigCapsules() {
    if (!this.frigate) return null;
    const s = this.ref.ship, L = s.L;
    const out = (this._caps ??= []);
    out.length = 0;
    const lost = s.mastLost ?? {};
    for (const m of L.masts) {
      if (lost[m.id]) {
        out.push([m.x, PREY.railY(m.x) - 1, 0, m.x, PREY.railY(m.x) + 3.5, 0, m.radius ?? 0.38, m.id, 'mast']);
        continue;
      }
      for (const pt of m.parts) if (pt.b[1] > PREY.railY(m.x) - 1) out.push([pt.a[0], Math.max(pt.a[1], PREY.railY(m.x) - 1), pt.a[2], pt.b[0], pt.b[1], pt.b[2], pt.r0, m.id, 'mast']);
    }
    for (const Y of Object.values(L.yards)) {
      if (lost[Y.mast]) continue;
      const st = s.yards[Y.id];
      const br = st?.brace ?? 0, y = st?.y ?? Y.y, h = Y.length / 2;
      const dx = Math.sin(br) * h, dz = Math.cos(br) * h;
      out.push([Y.x - dx, y, -dz, Y.x + dx, y, dz, Y.radius + 0.1, Y.mast, 'yard']);
    }
    for (const R of L.rigging) {
      if (R.kind !== 'shroud' || R.level !== 'lower' || !/\.1$/.test(R.id) || lost[R.mast]) continue;
      out.push([R.from[0], R.from[1], R.from[2], R.chainplate[0], R.chainplate[1] + 1.8, R.chainplate[2], 0.25, R.mast, 'shroud']);
    }
    return out;
  }
  /** How far her rail amidships is under the sea (m; negative: over it). */
  railUnder() {
    const p = this.toWorld([0, this.rail(0), 0]);
    return this.level - p[1];
  }
}

/* ────────────────────────────── the arms' paths on a ship ────────────────────────────── */

/**
 * A loop round the hull at x (her frame), from the waterline on the side sg up over the rail,
 * across, down the far side, under the keel and up again, on round and along her (dx a turn) as
 * far as `len`: [{ p, n (the surface's way out) }], the first where an arm starts to grip.
 */
export function hullLoop(T, x, sg, len, dx = 2.0) {
  const pts = [];
  let L = 0, last = null;
  const add = (p, n) => {
    if (last) L += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]);
    last = p;
    pts.push({ p, n });
  };
  const xc = (x) => clamp(x, T.x0 + 1.5, T.x1 - 2.5);
  const k = T.keel, wl = T.wl;
  for (let turn = 0; turn < 6 && L < len; turn++) {
    const xa = xc(x + dx * turn), xb = xc(x + dx * (turn + 0.5)), xn = xc(x + dx * (turn + 1));
    const r = T.rail(xa);
    const side = (xx, y, s, ny = 0) => add([xx, y, s * T.half(xx, y)], norm([0, ny, s]));
    side(xa, wl, sg);
    side(xa, wl + 0.55 * (r - wl), sg);
    add([xa, r, sg * T.half(xa, r)], norm([0, 1, 0.6 * sg]));
    add([xa, r, 0], [0, 1, 0]);
    add([xb, r, -sg * T.half(xb, r)], norm([0, 1, -0.6 * sg]));
    side(xb, wl + 0.4 * (r - wl), -sg);
    side(xb, wl + 0.5 * (k - wl), -sg, -0.3);
    add([xb, k, -sg * 0.5 * T.half(xb, k + 0.3 * (wl - k))], norm([0, -1, -0.4 * sg]));
    add([xn, k, sg * 0.5 * T.half(xn, k + 0.3 * (wl - k))], norm([0, -1, 0.4 * sg]));
    side(xn, wl + 0.5 * (k - wl), sg, -0.3);
  }
  return { pts, anchor: [xc(x), wl + 1, 0], kind: 'hull', x: xc(x) };
}

/** Round a mast at x: over the rail on the side sg, to the mast `h0` up, round it in a coil climbing it. */
export function mastCoil(T, id, sg, len, h0 = null) {
  const x = MASTS[id];
  const r = T.rail(x);
  const y0 = h0 ?? r + 4.5;
  const pts = [];
  pts.push({ p: [x, r, sg * T.half(x, r)], n: norm([0, 1, 0.4 * sg]) });
  pts.push({ p: [x, r + 2.2, sg * 2.6], n: [0, 1, 0] });
  const rm = 0.42; // the lower mast's radius
  const turns = Math.max(2, Math.min(5, len / 8));
  const n = Math.ceil(turns * 8);
  for (let j = 0; j <= n; j++) {
    const a = (j / 8) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    pts.push({ p: [x + rm * s * sg, y0 + 1.5 * (j / 8), sg * rm * c], n: [s * sg, 0, sg * c] });
  }
  return { pts, anchor: [x, y0 + 1.5, 0], kind: 'mast', mast: id, x };
}

/**
 * The path's centreline for an arm (her frame): each point of it the arm's radius out from her
 * surface there (the radius by how far along the arm that is: `lead` m of it before the path),
 * so its lengths are the arm's own (a loop round her is longer by 2π·r out there).
 */
export function centreline(P, radAt, lead) {
  let L = lead, last = null;
  P.c = P.pts.map(({ p, n }) => {
    const r = radAt(L);
    const c = [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
    if (last) L += Math.hypot(c[0] - last[0], c[1] - last[1], c[2] - last[2]);
    last = c;
    return c;
  });
  return P;
}

/* ────────────────────────────── an arm ────────────────────────────── */

class Arm {
  constructor(K, i) {
    const n = KRAKEN.nodes;
    this.i = i;
    this.n = n;
    this.phi = ((i + 0.5) / KRAKEN.arms) * Math.PI * 2;
    this.len = K.size * KRAKEN.arm;
    this.seg = this.len / (n - 1);
    this.x = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.g = new Float32Array(n * 3);
    this.cn = new Float32Array(n * 3); // the surface's way out where a point grips (world; 0: none)
    this.rad = new Float32Array(n);
    this.grip = new Uint8Array(n);
    this.gt = new Float32Array(n);
    this.gl = new Float32Array(n * 3); // a gripping point in her frame, and the surface's way out there
    this.gn = new Float32Array(n * 3);
    this.above = new Uint8Array(n);
    this.eng = new Uint8Array(n); // laid on its path (not ahead of the front, not on the leg)
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1);
      this.rad[k] = K.size * (KRAKEN.armR0 + (KRAKEN.armR1 - KRAKEN.armR0) * Math.pow(u, 0.8));
    }
    this.task = 'trail';
    this.path = null;
    this.front = 0;
    this.base = 0;
    this.first = -1; // its first gripping point
    this.grips = 0;
    this.want = 0; // the free span's length it pulls to (m)
    this.T = 0; // its pull now (N)
    this.cap = pullCap('grip');
    this.sq = 0; // squeeze 0..1
    this.splashT = 0;
    this.wakeT = simRandom();
    this.slapT = 4 + 6 * K.rand();
    this.slap = 0;
    this.ph = K.rand() * 6.283;
    this.socket = [0, 0, 0];
    this.ring = [0, 0, 0];
  }

  /** How far round what it holds it is laid (rad): the turns of its way between its gripping points. */
  wrapAngle() {
    const x = this.x;
    let th = 0, px = 0, py = 0, pz = 0, last = -1, have = false;
    for (let k = 0; k < this.n; k++) {
      if (!this.grip[k]) continue;
      if (last >= 0) {
        const i = k * 3, j = last * 3;
        let tx = x[i] - x[j], ty = x[i + 1] - x[j + 1], tz = x[i + 2] - x[j + 2];
        const l = Math.hypot(tx, ty, tz);
        if (l > 1e-6) {
          (tx /= l), (ty /= l), (tz /= l);
          if (have) th += Math.acos(clamp(tx * px + ty * py + tz * pz, -1, 1));
          (px = tx), (py = ty), (pz = tz), (have = true);
        }
      }
      last = k;
    }
    return th;
  }

  /** Its first gripping point torn off or slid on her: it lets go there, the next one on holds (the free span longer). */
  slip(K, how) {
    const k0 = this.first;
    this.grip[k0] = 0;
    this.gt[k0] = 0;
    this.cn[k0 * 3] = this.cn[k0 * 3 + 1] = this.cn[k0 * 3 + 2] = 0;
    this.first = -1;
    for (let k = k0 + 1; k < this.n; k++) if (this.grip[k]) ((this.first = k), (k = this.n));
    this.grips = Math.max(0, this.grips - 1);
    this.slips = (this.slips ?? 0) + 1;
    if (this.first >= 0) {
      const i = this.first * 3;
      this.want = Math.hypot(this.x[i] - this.socket[0], this.x[i + 1] - this.socket[1], this.x[i + 2] - this.socket[2]);
    }
    K.emit('slipped', { arm: this.i, how, name: how === 'lifted' ? 'an arm torn off her' : 'an arm slides on her' });
  }

  /** Its radius s m along it. */
  radAt(s) {
    return this.rad[Math.max(0, Math.min(this.n - 1, Math.round(s / this.seg)))];
  }

  release() {
    this.grip.fill(0);
    this.gt.fill(0);
    this.eng.fill(0);
    this.cn.fill(0);
    this.first = -1;
    this.grips = 0;
    this.T = 0;
    this.sq = 0;
  }

  setTask(task, path = null) {
    if (this.task === task && this.path === path) return;
    this.release();
    this.task = task;
    this.path = path ? centreline(path, (s) => this.radAt(s), 0.25 * this.len) : null;
    this.front = 0;
    this.want = 0;
    this.cap = pullCap(path?.kind === 'mast' ? 'gripMast' : 'grip');
    this.clip = path?.kind === 'mast' ? 'gripMast' : 'grip';
  }
}

/* ────────────────────────────── the kraken ────────────────────────────── */

export class Kraken {
  constructor(world, o = {}) {
    this.world = world;
    this.size = o.size ?? KRAKEN.size;
    this.level = world.sea?.level ?? o.level ?? 0;
    this.depth = o.depth ?? KRAKEN.depth;
    const at = o.at ?? [0, 0];
    const x = at[0], z = at.length > 2 ? at[2] : at[1];
    this.home = [x, z];
    this.roam = o.roam ?? 80;
    let s = ((o.seed ?? 7) * 2654435761) >>> 0;
    this.rand = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    this.p = [x, this.level - this.depth, z];
    this.v = [0, 0, 0];
    this.A = [1, 0, 0]; // head → the mantle's end
    this.W = [0, 1, 0]; // its back
    this.Lt = [0, 0, 1]; // its side
    this.toward = [-1, 0, 0]; // (horizontal: where what it is after lies)
    this.state = 'lurk';
    this.tState = 0;
    this.t = 0;
    this.target = null;
    this.side = 1;
    this.health = 1;
    this.mood = 0.15; // 0 calm .. 1 roused (its colour)
    this.pale = 0; // blanched (flinching)
    this.flinchT = 0;
    this.visible = false;
    this.surfaced = false;
    this.swell = { x, z, r: this.size * 0.7, h: 0 };
    this.goal = [x, this.level - this.depth, z];
    this.wander = 0;
    this.listeners = {};
    this.log = [];
    this.cost = 0;
    this.contacts = 0;
    this.crackT = 0;
    this.cracks = 0;
    this.masts = [];
    this.boilT = 0;
    this.F = [0, 0, 0]; // the arms' pull back on its body this step
    this.taken = []; // the men its arms took (src/ship/deckRagdoll.js)
    this.snatchT = 4;
    // what a lookout sights (world.seaMonsters: src/ship/battle.js): there while it shows
    this.contact = { kind: 'monster', p: this.p, kraken: this, gone: true };
    (world.seaMonsters ??= []).push(this.contact);
    this.arms = [];
    for (let i = 0; i < KRAKEN.arms; i++) this.arms.push(new Arm(this, i));
    this.frame();
    for (const a of this.arms) {
      this.socketOf(a);
      for (let k = 0; k < a.n; k++) {
        a.x[k * 3] = a.socket[0] - this.A[0] * a.seg * k;
        a.x[k * 3 + 1] = a.socket[1] - this.A[1] * a.seg * k;
        a.x[k * 3 + 2] = a.socket[2] - this.A[2] * a.seg * k;
      }
    }
  }

  /* ───────── the API ───────── */

  on(ev, fn) {
    (this.listeners[ev] ??= []).push(fn);
    return this;
  }

  emit(ev, more = {}) {
    const w = this.world;
    const e = { type: 'kraken', kind: ev, time: w.time ?? 0, pos: this.p.slice(), name: more.name ?? `the kraken: ${ev}`, ...more };
    this.log.push([+this.t.toFixed(1), ev]);
    if (ev !== 'state') w.events?.push(e);
    // its voice (src/audio/sound.js plays a 'roar'; TODO: a kraken's own, deeper and wetter, with the ship sounds)
    if (ev === 'surfaced' || ev === 'seized' || ev === 'fled' || ev === 'snatched') w.events?.push({ type: 'roar', kind: 'kraken', pos: this.p.slice(), time: w.time ?? 0, name: 'the kraken roars' });
    for (const fn of this.listeners[ev] ?? []) fn(e, this);
    return e;
  }

  go(state) {
    if (this.state === state) return;
    this.state = state;
    this.tState = 0;
    this.emit('state', { state });
  }

  /** After a ship: a frigate (of w.frigates) or a boat (of w.floats). side: 'port' | 'starboard' (hers), or where it comes from. */
  attack(ship, { side = null, approach = 'deep' } = {}) {
    if (!ship) return this;
    this.letGo();
    this.target = new Target(ship);
    this.approach = approach;
    this.sideWanted = side === 'port' ? 1 : side === 'starboard' ? -1 : 0;
    this.side = this.sideWanted || 1;
    this.crackT = 0;
    this.cracks = 0;
    this.masts = [];
    this.under = false;
    // (beside her already, at the surface: its arms onto her; else to her first)
    const st = this.target.ready ? this.station([0, 0, 0]) : null;
    if (this.surfaced && st && Math.hypot(st[0] - this.p[0], st[2] - this.p[2]) < 15) {
      this.go('seize');
      this.assign();
    } else this.go('stalk');
    return this;
  }

  /** Up to the surface: beside its target, or where it is. */
  rise() {
    if (['lurk', 'stalk', 'submerge'].includes(this.state)) this.go('rise');
    return this;
  }

  /** Let go of everything and down to where it lurks. */
  submerge() {
    // (going down blanched, hurt or startled: in a cloud of its ink)
    if (this.pale > 0.5 && this.state !== 'lurk' && this.state !== 'submerge') this.ink('submerge');
    this.letGo();
    if (this.state !== 'lurk') this.go('submerge');
    return this;
  }

  /** Hurt or startled (severity 0..1) at a world point: the arms near it let go and draw back; hurt enough, it flees. */
  flinch(sev = 0.3, at = null, why = 'hurt') {
    sev = clamp(sev, 0, 1);
    this.flinchT = Math.max(this.flinchT, 1.5 + 3 * sev);
    this.pale = Math.max(this.pale, 0.4 + 0.6 * sev);
    let hit = 0;
    for (const a of this.arms) {
      let near = !at || sev > 0.7;
      if (at && !near) {
        for (let k = 0; k < a.n && !near; k += 2) near = Math.hypot(a.x[k * 3] - at[0], a.x[k * 3 + 1] - at[1], a.x[k * 3 + 2] - at[2]) < 6 + 20 * sev;
      }
      if (!near) continue;
      a.release();
      a.front = 0;
      a.recoil = this.flinchT;
      hit++;
    }
    this.emit('flinched', { severity: sev, why, arms: hit, name: `the kraken flinches (${why})` });
    if (this.health < KRAKEN.flee && this.state !== 'lurk' && this.state !== 'submerge') {
      this.emit('fled', { name: 'the kraken, hurt, lets go and goes down' });
      this.ink('fled');
      this.submerge();
    }
    return this;
  }

  /** Its ink: a black cloud where it is, spreading on the sea and under it (w.inkClouds; render/kraken.js). */
  ink(why = 'fled') {
    const w = this.world;
    const S = this.size;
    const ap = this.apex(_a);
    const at = [(this.p[0] + ap[0]) / 2, Math.min(this.level - 0.5, (this.p[1] + ap[1]) / 2), (this.p[2] + ap[2]) / 2];
    if ((this.inkAt ?? -99) > this.t - 3) return null;
    this.inkAt = this.t;
    const c = { at, level: this.level, r0: 0.35 * S, t0: w.time ?? 0, life: KRAKEN.ink, why, seed: Math.floor(this.rand() * 1e6) };
    (w.inkClouds ??= []).push(c);
    if (w.inkClouds.length > 6) w.inkClouds.shift();
    w.events?.push({ type: 'kraken', kind: 'ink', time: w.time ?? 0, pos: at.slice(), name: 'the kraken goes down in a cloud of ink' });
    return c;
  }

  /** The bottom under it (cached a second, where it is): the voxels', else the open sea's. */
  bottom() {
    const B = (this._bottom ??= { x: Infinity, z: Infinity, y: -Infinity, t: -9 });
    if (Math.hypot(this.p[0] - B.x, this.p[2] - B.z) > 8 || this.t - B.t > 1) {
      B.x = this.p[0];
      B.z = this.p[2];
      B.t = this.t;
      B.y = PREY.floorAt(this.world, this.p[0], this.p[2], this.level);
    }
    return B.y;
  }

  /** Where it lurks: KRAKEN.depth under the sea, or its belly on the bottom, whichever is higher. */
  lurkY() {
    return Math.max(this.level - this.depth, this.bottom() + KRAKEN.belly * this.size);
  }

  letGo() {
    // (a man in its arm: taken down with it; one it reached for: left)
    for (const a of this.arms) {
      const P = a.prey;
      if (!P) continue;
      if (P.phase === 'reach') {
        if (P.m.snatched?.reaching) P.m.snatched = null;
      } else {
        releaseMan({ world: this.world }, P.m);
        P.m.dead = true;
        P.m.taken = 'kraken';
      }
      a.prey = null;
    }
    for (const a of this.arms) a.setTask('trail');
    const F = this.target?.ref;
    if (F && F.seizedBy === this) F.seizedBy = null;
  }

  /* ───────── its frame ───────── */

  frame() {
    const A = this.A;
    const ref = [UP[0] + 0.3 * this.toward[0], 1, UP[2] + 0.3 * this.toward[2]];
    const d = dot(ref, A);
    const W = this.W;
    W[0] = ref[0] - d * A[0];
    W[1] = ref[1] - d * A[1];
    W[2] = ref[2] - d * A[2];
    if (Math.hypot(W[0], W[1], W[2]) < 1e-3) (W[0] = this.toward[0]), (W[1] = 0.01), (W[2] = this.toward[2]);
    norm(W);
    cross(A, W, this.Lt);
    norm(this.Lt);
  }

  socketOf(a) {
    const c = Math.cos(a.phi), s = Math.sin(a.phi);
    const S = this.size;
    for (let k = 0; k < 3; k++) {
      a.ring[k] = c * this.W[k] + s * this.Lt[k];
      a.socket[k] = this.p[k] - this.A[k] * 0.1 * S + a.ring[k] * 0.12 * S;
    }
  }

  /** The mantle's end (world). */
  apex(o = [0, 0, 0]) {
    for (let k = 0; k < 3; k++) o[k] = this.p[k] + this.A[k] * this.size * 0.92;
    return o;
  }

  /* ───────── the arms' tasks on its target ───────── */

  assign() {
    const T = this.target;
    if (!T?.ready) return;
    T.update();
    // the side it is on (her frame), unless told
    const q = T.toShip(this.p);
    this.side = this.sideWanted || (q[2] >= 0 ? 1 : -1);
    const sg = this.side;
    const arms = this.arms.slice();
    // its back's arms for what is high (her masts, the air), its belly's for her hull; each set
    // fore to aft in her frame, so they do not cross
    const xs = (a) => T.toShip(a.socket)[0];
    const back = arms.filter((a) => Math.cos(a.phi) > 0).sort((a, b) => xs(a) - xs(b));
    const belly = arms.filter((a) => Math.cos(a.phi) <= 0).sort((a, b) => xs(a) - xs(b));
    const L = T.x1 - T.x0;
    if (T.frigate) {
      const lost = T.ref.ship.mastLost ?? {};
      const up = ['mizzen', 'main', null, 'fore'];
      back.forEach((a, k) => {
        const id = up[k];
        if (id && !lost[id]) a.setTask('wrap', mastCoil(T, id, sg, a.len * 0.55));
        else if (id) a.setTask('wrap', hullLoop(T, MASTS[id] + 3, sg, a.len * 0.7));
        else a.setTask('flail');
      });
      const at = [-0.36, -0.12, 0.13, 0.36];
      belly.forEach((a, k) => a.setTask('wrap', hullLoop(T, (T.x0 + T.x1) / 2 + at[k] * L, sg, a.len * 0.75)));
    } else {
      // a boat: two arms round it, the rest about it
      belly.forEach((a, k) => (k === 1 || k === 2 ? a.setTask('wrap', hullLoop(T, (T.x0 + T.x1) / 2 + (k === 1 ? -0.2 : 0.2) * L, sg, 14, 0.5)) : a.setTask('loll')));
      back.forEach((a, k) => a.setTask(k % 2 ? 'flail' : 'loll'));
      for (const a of this.arms) a.cap = Math.min(pullCap('grip'), 4 * T.mass * G);
    }
  }

  /* ───────── the step ───────── */

  step(sim, dt, env) {
    const w = this.world;
    this.t += dt;
    this.tState += dt;
    this.level = env.level;
    const T = this.target;
    if (T) {
      T.update();
      T.drift(dt);
    }
    this.flinchT = Math.max(0, this.flinchT - dt);
    this.pale = Math.max(0, this.pale - dt * 0.35);
    this.think(sim, dt, env);
    this.swim(dt, env);
    this.frame();
    this.F[0] = this.F[1] = this.F[2] = 0;
    this.hold(dt);
    let contacts = 0, vis = false;
    for (const a of this.arms) {
      this.socketOf(a);
      this.armGoals(a, dt, env);
      this.armMove(a, dt, env);
      this.armPull(a, dt);
      this.armWater(a, dt, env, w);
      contacts += a.grips;
      if (!vis) for (let k = 4; k < a.n; k += 4) if (a.above[k]) vis = true;
    }
    this.contacts = contacts;
    // (every other step: what one push leaves the next corrects)
    // (only where they are seen and at work: not trailing deep under the sea)
    if (this.state !== 'lurk' && this.state !== 'submerge' && this.state !== 'stalk' && (this._ak = (this._ak ?? 0) + 1) % 2 === 0) this.armsApart();
    // what shows of it over the sea
    const ap = this.apex(_a);
    const top = Math.max(this.p[1] + this.size * 0.2, ap[1] + this.size * 0.12);
    this.surfaced = top > env.level + 0.5;
    this.visible = this.surfaced || vis;
    this.contact.gone = !this.visible;
    this.bodyWater(dt, env, w, top);
    // (a number gone wrong anywhere: back to a sound pose, noted)
    if (!this.finite()) this.heal();
  }

  finite() {
    if (!Number.isFinite(this.p[0] + this.p[1] + this.p[2] + this.v[0] + this.v[1] + this.v[2] + this.A[0] + this.A[1] + this.A[2])) return false;
    for (const a of this.arms) for (let k = 0; k < a.x.length; k += 9) if (!Number.isFinite(a.x[k])) return false;
    return true;
  }

  heal() {
    this.nan = (this.nan ?? 0) + 1;
    for (let k = 0; k < 3; k++) {
      if (!Number.isFinite(this.p[k])) this.p[k] = k === 1 ? this.level - this.depth : this.home[k ? 1 : 0];
      this.v[k] = 0;
    }
    if (!Number.isFinite(this.A[0] + this.A[1] + this.A[2])) this.A = [1, 0, 0];
    this.frame();
    for (const a of this.arms) {
      a.release();
      this.socketOf(a);
      a.v.fill(0);
      for (let k = 0; k < a.n; k++) for (let c = 0; c < 3; c++) a.x[k * 3 + c] = a.socket[c] - this.A[c] * a.seg * k;
    }
  }

  /** Where it stands beside its target (world, at the sea's level), and the way from her to it. */
  station(o = [0, 0, 0]) {
    const T = this.target;
    const c = T.toWorld([(T.x0 + T.x1) / 2 - 0.04 * (T.x1 - T.x0), T.wl, 0], _b);
    const ac = T.across(_c);
    const d = T.beam / 2 + this.size * (T.frigate ? 0.34 : 0.3);
    o[0] = c[0] + ac[0] * d * this.side;
    o[1] = this.level;
    o[2] = c[2] + ac[2] * d * this.side;
    this.toward[0] = -ac[0] * this.side;
    this.toward[2] = -ac[2] * this.side;
    return o;
  }

  /** What it is about: its state, its goal, the arms' tasks. */
  think(sim, dt, env) {
    const S = this.size;
    const T = this.target;
    const goal = this.goal;
    let vmax = KRAKEN.cruise, follow = null, wantA = null;
    const surfY = env.surf(this.p[0], this.p[2]) - 0.07 * S; // (its head awash, its eyes over the water)
    // (a target that is gone: a ship already on the bottom, a boat not there)
    if (T && ['stalk', 'rise', 'seize'].includes(this.state) && T.frigate && T.ref.damage?.sunk && T.railUnder() > KRAKEN.under) this.submerge();
    switch (this.state) {
      case 'lurk': {
        this.mood += (0.15 - this.mood) * dt * 0.3;
        this.wander -= dt;
        if (this.wander <= 0 || Math.hypot(goal[0] - this.p[0], goal[2] - this.p[2]) < 6) {
          this.wander = 20 + 20 * this.rand();
          const a = this.rand() * 6.283, r = this.roam * Math.sqrt(this.rand());
          goal[0] = this.home[0] + Math.cos(a) * r;
          goal[2] = this.home[1] + Math.sin(a) * r;
        }
        goal[1] = Math.max(this.lurkY(), this.level - this.depth + 4 * Math.sin(this.t * 0.11));
        break;
      }
      case 'stalk': {
        this.mood += (0.5 - this.mood) * dt * 0.5;
        if (!T?.ready) break;
        if (!this.sideWanted) {
          const q = T.toShip(this.p, _a);
          if (Math.abs(q[2]) > T.beam) this.side = q[2] >= 0 ? 1 : -1;
        }
        this.station(goal);
        vmax = KRAKEN.speed;
        follow = T.v;
        const d = Math.hypot(goal[0] - this.p[0], goal[2] - this.p[2]);
        if (this.approach === 'surface') {
          // at the surface, head and arms first: its mantle awash behind it, seen coming
          goal[1] = surfY - 0.04 * S;
          // (she lies between it and where it wants to be: down and under her keel)
          const q = T.toShip(this.p, _a);
          if (q[2] * this.side < T.beam / 2 + 0.2 * S && Math.abs(q[0] - (T.x0 + T.x1) / 2) < (T.x1 - T.x0) / 2 + 0.6 * S && d < 4 * S) goal[1] = this.level - 0.85 * S;
          if (d > 1) {
            const hx = (goal[0] - this.p[0]) / d, hz = (goal[2] - this.p[2]) / d;
            wantA = [-hx * 0.95, 0.3, -hz * 0.95];
            if (d > 25) (this.toward[0] = hx), (this.toward[2] = hz);
          }
        } else goal[1] = Math.max(this.level - Math.min(this.depth, 1.35 * S), this.bottom() + KRAKEN.belly * S);
        if (d < 10 && Math.abs(goal[1] - this.p[1]) < 8) this.go('rise');
        break;
      }
      case 'rise': {
        this.mood += (0.7 - this.mood) * dt * 0.6;
        if (T?.ready) {
          this.station(goal);
          follow = T.v;
        } else (goal[0] = this.p[0]), (goal[2] = this.p[2]);
        goal[1] = surfY;
        vmax = KRAKEN.speed;
        // (mantle first; laid back as it nears the surface so its end comes out and no more)
        const sinE = clamp((env.level + 0.16 * S - this.p[1]) / (0.92 * S), Math.sin(0.42), Math.sin(0.95));
        const e = Math.asin(sinE), c = Math.cos(e);
        wantA = [-this.toward[0] * c, sinE, -this.toward[2] * c];
        if (this.p[1] > surfY - 1.2) {
          if (T?.ready) {
            this.go('seize');
            this.assign();
          } else {
            this.go('surfaced');
            this.arms.forEach((a, k) => a.setTask(k % 3 === 0 ? 'flail' : 'loll'));
          }
        }
        break;
      }
      case 'surfaced': {
        this.mood += (0.45 - this.mood) * dt * 0.3;
        goal[0] = this.p[0];
        goal[2] = this.p[2];
        goal[1] = surfY;
        wantA = [-this.toward[0] * 0.91, 0.41, -this.toward[2] * 0.91];
        break;
      }
      case 'seize':
      case 'crush': {
        if (!T?.ready) {
          this.go('surfaced');
          break;
        }
        this.mood += (1 - this.mood) * dt * 0.5;
        this.station(goal);
        goal[1] = surfY;
        // (laying its arms on her it keeps her pace; once it has her it holds its ground, and she is held)
        if (this.state === 'seize') (follow = T.v), (vmax = KRAKEN.speed);
        else vmax = 0.8;
        wantA = [-this.toward[0] * 0.91, 0.41, -this.toward[2] * 0.91];
        const wraps = this.arms.filter((a) => a.task === 'wrap');
        const holding = wraps.filter((a) => a.grips >= 4).length;
        if (this.state === 'seize') {
          if (wraps.length && (holding >= Math.ceil(wraps.length * 0.7) || (this.tState > 14 && holding >= 2))) {
            const F = T.ref;
            if (T.frigate) {
              F.seizedBy = this;
              // (at her berth her voxels are her decks: she is taken off them as she is, src/ship/frigateWorld.js)
              if (F.mode === 'berth' && F.ship.hold) PREY.getUnderWay(sim, F);
            }
            this.emit('seized', { arms: holding, name: `the kraken has her: ${holding} arms round her` });
            this.go('crush');
          } else if (this.tState > 30) this.submerge();
        } else {
          this.crush(sim, dt, wraps);
          this.snatching(sim, dt);
        }
        break;
      }
      case 'drag': {
        if (!T?.ready) {
          this.submerge();
          break;
        }
        this.mood = 1;
        // straight down where it is: she comes with it
        this.station(goal);
        goal[0] = this.p[0];
        goal[2] = this.p[2];
        const under = T.railUnder();
        goal[1] = Math.max(this.p[1] - 6, this.bottom() + KRAKEN.belly * S);
        vmax = 2;
        const c = 0.5, s = -0.85;
        wantA = [-this.toward[0] * c, s, -this.toward[2] * c];
        for (const a of this.arms) {
          if (a.task !== 'wrap' || a.first < 0) continue;
          a.cap = T.frigate ? pullCap('drag') : Math.min(pullCap('grip'), 4 * T.mass * G);
          if (T.frigate) a.clip = 'drag';
          a.want = Math.max(0.2 * S, a.want - KRAKEN.reel * dt);
          a.sq = Math.min(1, a.sq + dt * 0.1);
        }
        this.crush(sim, dt, null);
        this.snatching(sim, dt);
        if (under > (T.frigate ? KRAKEN.under : 1.5) && !this.under) {
          this.under = true;
          const F = T.ref;
          // (her canvas under the sea draws nothing)
          if (T.frigate) for (const q of Object.values(F.ship.sails)) q.torn = 1;
          this.emit('draggedUnder', { name: 'the kraken drags her under' });
        }
        if (under > (T.frigate ? KRAKEN.letGo : 6) || T.ref.wreck || (this.under && this.tState > 60) || this.tState > 240) this.submerge();
        break;
      }
      case 'submerge': {
        this.mood += (0.2 - this.mood) * dt * 0.3;
        goal[1] = this.lurkY();
        if (this.tState < 0.1) {
          // (off, away from where it was)
          const a = Math.atan2(this.p[2] - this.home[1], this.p[0] - this.home[0]) + Math.PI + (this.rand() - 0.5);
          const far = Math.hypot(this.p[0] - this.home[0], this.p[2] - this.home[1]) > this.roam * 2;
          if (far) this.home = [this.p[0], this.p[2]];
          goal[0] = this.home[0] + Math.cos(a) * this.roam * 0.4;
          goal[2] = this.home[1] + Math.sin(a) * this.roam * 0.4;
        }
        vmax = 5;
        // (sinking back and down, nearly level: its arms trail after it under the sea, not up out of it)
        wantA = [-this.toward[0] * 0.94, -0.34, -this.toward[2] * 0.94];
        if (this.p[1] < this.lurkY() + 5 && !this.visible) {
          this.target = null;
          this.emit('submerged', { name: 'the kraken is gone' });
          this.go('lurk');
        }
        break;
      }
    }
    this.vmax = vmax;
    this.follow = follow;
    this.wantA = wantA;
  }

  /** Squeezing her: the mast arms reeled in (she heels), her masts going, her sides stove in. */
  crush(sim, dt, wraps) {
    const T = this.target;
    const w = this.world;
    if (wraps) {
      const u = this.tState / KRAKEN.crushTime;
      for (const a of wraps) {
        if (a.first < 0) continue;
        a.sq = Math.min(1, a.sq + dt / 6);
        // (reeled in: a mast arm to heel her, a hull arm to hold her hard)
        a.want = Math.max(0.3 * this.size, a.want - KRAKEN.reel * (a.path.kind === 'mast' ? 1 : 0.4) * dt);
      }
      // her masts, one after another: mizzen, fore, main
      if (T.frigate) {
        const order = ['mizzen', 'fore', 'main'];
        const k = this.masts.length;
        if (k < order.length && u > 0.3 + 0.24 * k) {
          const id = order[k];
          this.masts.push(id);
          const a = this.arms.find((q) => q.path?.mast === id);
          if (a && a.grips >= 3 && !T.ref.ship.mastLost?.[id]) this.snap(sim, a, id);
        }
      }
      if (u >= 1 || (T.frigate && PREY.damageOf(T.ref).sunk && this.tState > 6) || (!T.frigate && this.tState > 6)) {
        this.go('drag');
        return;
      }
    }
    // its bulk and the arms over her near side bearing down on her rail: she lies over towards it, and stays
    // over after her masts go (their arms' pull gone), down by that side as it drags her under
    if (T.frigate && T.ref.ship?.impulse) {
      // (the push of its bulk contact: crush's, rising as it settles on her; dragLean's as it drags her under)
      const L = krakenLean(this.state === 'drag', this.tState, _lean);
      const x = T.ref.ship.toShip(this.p)[0];
      const xr = Math.max(-14, Math.min(14, x));
      const at = T.toWorld([xr, T.rail(xr), this.side * T.half(xr, T.rail(xr) - 0.3)]);
      T.ref.ship.impulse(at, [L[0] * dt, L[1] * dt, L[2] * dt]);
    }
    // foundering in its arms: her people leave her (the boats, the swimmers: src/ship/tactics.js)
    if (T.frigate && T.ref.damage?.sunk && T.ref.crew && !T.ref.abandoned && !this.noAbandon) PREY.abandonShip(sim, T.ref);
    // her timbers giving way under the hull arms
    this.crackT -= dt;
    if (this.crackT > 0) return;
    // (the squeeze's strike: every so often, give or take its jitter)
    this.crackT = krakenSqueezeEvery(this.rand());
    const hold = this.arms.filter((a) => a.task === 'wrap' && a.path.kind === 'hull' && a.grips >= 4 && a.sq > 0.25);
    if (!hold.length) return;
    const a = hold[Math.floor(this.rand() * hold.length)];
    this.cracks++;
    if (T.frigate) {
      const F = T.ref;
      const sd = this.rand() < 0.5 ? 1 : -1;
      const y = -0.4 - 2.6 * this.rand();
      const x = a.path.x + (this.rand() - 0.5) * 3;
      const q = [x, y, sd * T.half(x, y)];
      // (not a ball's hole: planks stove in between her frames; drawn so: render/frigateDamage.js)
      // (the squeeze contact's strike: ½ m v² of what is behind it into her hull, its hole the contact's area)
      const Q = krakenSqueeze();
      PREY.hullStruck(sim, F, q, [0, 0, -sd], Q.E, { hole: Q.hole, kind: 'crush' });
      const p = T.toWorld(q);
      emitSound(w, { pos: p, loudness_dB: 118, kind: 'impact' });
      w.events?.push({ type: 'kraken', kind: 'crack', time: w.time ?? 0, pos: p, name: 'her timbers give way under an arm' });
    } else {
      // a boat: its planking stove in, the sea in it (a third of what it holds each time)
      const b = T.ref.body;
      b.water = Math.min(b.Vcap ?? 1, (b.water ?? 0) + 0.34 * (b.Vcap ?? 1));
      T.ref.stove = (T.ref.stove ?? 0) + 1;
      w.events?.push({ type: 'kraken', kind: 'crack', time: w.time ?? 0, pos: [b.X, b.Y, b.Z], name: 'the boat is stove in' });
    }
  }

  snap(sim, a, id) {
    const T = this.target;
    const F = T.ref;
    const x = MASTS[id];
    const y = T.rail(x) + 5;
    for (let k = 0; k < 4 && !F.ship.mastLost?.[id]; k++) PREY.rigStruck(sim, F, [x, y, 2], [x, y, -2]);
    const p = T.toWorld([x, y, 0]);
    emitSound(this.world, { pos: p, loudness_dB: 125, kind: 'impact' });
    this.emit('mastSnapped', { mast: id, pos: p, name: `the kraken snaps her ${id} mast` });
    // (the arm that had it: round her hull there now)
    a.setTask('wrap', hullLoop(T, x + 3, this.side, a.len * 0.7));
  }

  /** Its body to where it wants to be: thrust-limited, the arms' pull on it, the water's drag. */
  swim(dt, env) {
    const p = this.p, v = this.v, g = this.goal;
    const d = [g[0] - p[0], g[1] - p[1], g[2] - p[2]];
    const vd = [d[0] * 0.9, d[1] * 0.9, d[2] * 0.9];
    // (with a ship in its arms its thrust is what moves both)
    // (dragging her down: its bulk made heavy, sinking, and its jet: more than her hull can float)
    const amax = this.state === 'drag' ? KRAKEN.sink : this.contacts > 6 ? 1.2 : KRAKEN.accel;
    // (no faster towards its goal than it can stop in: coming in at its best pace it overshot her station,
    // ran on under her keel and came up on her far side, where its arms' paths do not reach her)
    const vh = Math.hypot(vd[0], vd[2]);
    const vcap = Math.min(this.vmax, Math.sqrt(2 * amax * 0.6 * Math.hypot(d[0], d[2])));
    if (vh > vcap) (vd[0] *= vcap / vh), (vd[2] *= vcap / vh);
    const vy = this.state === 'drag' ? KRAKEN.dragSpeed : KRAKEN.riseSpeed;
    vd[1] = clamp(vd[1], -vy, vy);
    if (this.follow) (vd[0] += this.follow[0]), (vd[2] += this.follow[2]);
    const M = KRAKEN.mass * (this.size / 30) ** 3 * (1 + KRAKEN.added);
    const a = [(vd[0] - v[0]) * 2.2, (vd[1] - v[1]) * 2.2, (vd[2] - v[2]) * 2.2];
    const al = Math.hypot(a[0], a[1], a[2]);
    if (al > amax) for (let k = 0; k < 3; k++) a[k] *= amax / al;
    for (let k = 0; k < 3; k++) {
      v[k] += (a[k] + this.F[k] / M) * dt;
      p[k] += v[k] * dt;
    }
    // (the bottom: it lies on it, no lower)
    const fy = this.bottom() + KRAKEN.belly * this.size;
    if (p[1] < fy) {
      p[1] = fy;
      if (v[1] < 0) v[1] = 0;
    }
    // its attitude: mantle first the way it goes, or what its state wants
    let wa = this.wantA;
    if (!wa) {
      const sp = Math.hypot(v[0], v[1], v[2]);
      if (sp > 0.6) wa = [v[0] / sp, v[1] / sp, v[2] / sp];
    }
    if (wa) {
      const k = 1 - Math.exp(-dt * 0.9);
      for (let c = 0; c < 3; c++) this.A[c] += (wa[c] - this.A[c]) * k;
      norm(this.A);
      if (!this.target && Math.hypot(v[0], v[2]) > 0.5) {
        const h = Math.hypot(v[0], v[2]);
        this.toward[0] += (-v[0] / h - this.toward[0]) * k;
        this.toward[2] += (-v[2] / h - this.toward[2]) * k;
      }
    }
    void env;
  }

  /** Held by what it holds: no farther from a grip than the arm reaches; its head not in her hull (they bear on each other). */
  hold(dt) {
    const T = this.target;
    if (!T?.ready) return;
    const p = this.p, v = this.v;
    for (const a of this.arms) {
      if (a.first < 0 || a.task !== 'wrap') continue;
      const i = a.first * 3;
      const dx = a.socket[0] - a.x[i], dy = a.socket[1] - a.x[i + 1], dz = a.socket[2] - a.x[i + 2];
      const d = Math.hypot(dx, dy, dz) || 1;
      const max = Math.max(a.first * a.seg * 1.5, 0.45 * a.len);
      if (d <= max) continue;
      const e = (d - max) / d;
      p[0] -= dx * e;
      p[1] -= dy * e;
      p[2] -= dz * e;
      const vn = (v[0] * dx + v[1] * dy + v[2] * dz) / d;
      if (vn > 0) (v[0] -= (vn * dx) / d), (v[1] -= (vn * dy) / d), (v[2] -= (vn * dz) / d);
    }
    // its head against her side
    const q = T.toShip(p, _a);
    const R = this.size * 0.17;
    if (q[0] > T.x0 - R && q[0] < T.x1 + R && q[1] > T.keel - R && q[1] < T.rail(0) + R) {
      const xx = clamp(q[0], T.x0, T.x1);
      const hb = T.half(xx, clamp(q[1], T.keel + 0.5, T.wl + 1)) + R;
      const pen = hb - Math.abs(q[2]);
      if (pen > 0) {
        const sg = q[2] >= 0 ? 1 : -1;
        const ac = T.across(_b);
        const Fn = Math.min(6e6, 1.5e6 * pen);
        this.F[0] += ac[0] * sg * Fn;
        this.F[2] += ac[2] * sg * Fn;
        const at = T.toWorld([xx, T.wl, sg * (hb - R)], _c);
        T.impulse(at, [-ac[0] * sg * Fn * dt, 0, -ac[2] * sg * Fn * dt], dt);
        if (pen > 2) (p[0] += ac[0] * sg * (pen - 2) * 0.5), (p[2] += ac[2] * sg * (pen - 2) * 0.5);
      }
    }
  }

  /** Where the arm's task wants each of its points (a.g). */
  armGoals(a, dt, env) {
    const n = a.n, g = a.g, seg = a.seg;
    const S = this.size, t = this.t;
    const A = this.A, sk = a.socket, rg = a.ring;
    if (a.recoil > 0) {
      a.recoil -= dt;
      // drawn back: curled in by the body
      for (let k = 0; k < n; k++) {
        const s = k * seg * 0.45, c = 0.5 + 0.02 * k;
        for (let q = 0; q < 3; q++) g[k * 3 + q] = sk[q] + (rg[q] * Math.sin(c) - A[q] * Math.cos(c)) * s;
      }
      return;
    }
    switch (a.task) {
      case 'wrap':
        return this.wrapGoals(a, dt, env);
      case 'flail': {
        // out along the surface a little, then up, swaying; now and then slapped down
        a.slapT -= dt;
        if (a.slapT <= 0) {
          a.slapT = 5 + 7 * this.rand();
          a.slap = 1.6;
        }
        a.slap = Math.max(0, a.slap - dt);
        // (up: 1; the slap: down in 0.5 s, held flat, up again)
        const upk = a.slap > 0 ? clamp(Math.abs(a.slap - 0.8) / 0.5 - 0.6, -0.15, 1) : 1;
        const out = [rg[0] - 0.3 * A[0], 0, rg[2] - 0.3 * A[2]];
        const ol = Math.hypot(out[0], out[2]) || 1;
        out[0] /= ol;
        out[2] /= ol;
        const lat = [-out[2], 0, out[0]];
        let x = sk[0], y = sk[1], z = sk[2];
        const s0 = 0.14 * a.len;
        for (let k = 0; k < n; k++) {
          g[k * 3] = x;
          g[k * 3 + 1] = y;
          g[k * 3 + 2] = z;
          const s = k * seg;
          const u = clamp((s - s0) / (a.len - s0), 0, 1);
          // its angle up from the level: steep, curling over at the tip; the sway growing to the tip
          let th = (s < s0 ? 0.5 * (s / s0) : 0.5 + 1.0 * Math.sin(Math.min(1, u * 2.2) * 1.57) + 1.5 * u * u) * upk;
          th += 0.22 * u * Math.sin(t * 0.7 + a.ph + u * 2);
          const sw = 0.5 * u * Math.sin(t * 0.5 + a.ph * 2 - u * 2.5);
          const c = Math.cos(th), sn = Math.sin(th);
          x += seg * (c * (out[0] * Math.cos(sw) + lat[0] * Math.sin(sw)));
          y += seg * sn;
          z += seg * (c * (out[2] * Math.cos(sw) + lat[2] * Math.sin(sw)));
        }
        // (its root no deeper than it must be: the arm comes out of the sea near the body)
        return;
      }
      case 'snatch': {
        // out of the sea and over to him, the tip on him; then up with him and down into the sea
        const P = a.prey;
        const to = P ? this.preyAt(P, _p) : null;
        if (!to) {
          a.setTask('flail');
          return;
        }
        const out = [rg[0] - 0.3 * A[0], 0, rg[2] - 0.3 * A[2]];
        const ol = Math.hypot(out[0], out[2]) || 1;
        out[0] /= ol;
        out[2] /= ol;
        let end;
        if (P.phase === 'reach') end = [to[0], to[1] + 0.4, to[2]];
        else if (P.phase === 'lift') end = [sk[0] + out[0] * 0.35 * a.len, env.level + 0.45 * a.len + 2 * Math.sin(t * 1.3), sk[2] + out[2] * 0.35 * a.len];
        else end = [sk[0] + out[0] * 0.25 * a.len, env.level - 8, sk[2] + out[2] * 0.25 * a.len];
        // (a curve up out of the sea and over, its tip on him: raised as much as the arm is longer than the way to him)
        const c = Math.hypot(end[0] - sk[0], end[1] - sk[1], end[2] - sk[2]);
        const h = Math.sqrt(0.375 * c * Math.max(0, a.len * 0.92 - c)) + 2;
        const mid = [(sk[0] + end[0]) / 2 + out[0] * 0.15 * h, (sk[1] + end[1]) / 2 + h, (sk[2] + end[2]) / 2 + out[2] * 0.15 * h];
        for (let k = 0; k < n; k++) {
          const u = k / (n - 2);
          if (u >= 1) {
            // (its last point curled round him)
            g[k * 3] = end[0] + 0.5;
            g[k * 3 + 1] = end[1] - 0.6;
            g[k * 3 + 2] = end[2] + 0.5;
            continue;
          }
          const o = 1 - u;
          for (let q = 0; q < 3; q++) g[k * 3 + q] = o * o * sk[q] + 2 * o * u * mid[q] + u * u * end[q];
        }
        return;
      }
      case 'loll': {
        // spread on the surface round the body, awash, a slow wave along it
        const out = [rg[0] - 0.5 * A[0], 0, rg[2] - 0.5 * A[2]];
        const ol = Math.hypot(out[0], out[2]) || 1;
        out[0] /= ol;
        out[2] /= ol;
        const lat = [-out[2], 0, out[0]];
        let x = sk[0], z = sk[2];
        for (let k = 0; k < n; k++) {
          const s = k * seg, u = k / (n - 1);
          const sw = 0.6 * Math.sin(t * 0.35 + a.ph - u * 4) * u;
          const yS = env.surf(x, z);
          g[k * 3] = x;
          g[k * 3 + 1] = sk[1] + (yS - 0.3 * a.rad[k] - sk[1]) * smooth(0, 0.2 * a.len, s) + 0.8 * a.rad[k] * Math.sin(t * 0.6 + a.ph - u * 9);
          g[k * 3 + 2] = z;
          x += seg * (out[0] * Math.cos(sw) + lat[0] * Math.sin(sw));
          z += seg * (out[2] * Math.cos(sw) + lat[2] * Math.sin(sw));
        }
        return;
      }
      default: {
        // trailing: behind the mantle's way, spread a little, a slow wave down them
        for (let k = 0; k < n; k++) {
          const s = k * seg, u = k / (n - 1);
          const sp = 0.1 + 0.16 * u + 0.1 * Math.sin(t * 0.8 + a.ph - u * 5);
          const c = Math.cos(sp), sn = Math.sin(sp);
          for (let q = 0; q < 3; q++) g[k * 3 + q] = sk[q] + (rg[q] * sn - A[q] * c) * s;
          // (under the sea, deep or shallow: a trailing arm does not show; nor under the bottom)
          if (this.state === 'lurk' || this.state === 'submerge' || this.state === 'stalk') g[k * 3 + 1] = Math.max(this.bottom() + 2, Math.min(g[k * 3 + 1], env.level - 3 - a.rad[k]));
        }
      }
    }
  }

  /**
   * A wrapping arm's goals: along its path on the ship as far as its front has run (it runs on
   * only as the arm gets there), reared up ahead of it. The path's arc of a point: a.base + k·seg
   * (the base: less the leg from the socket, fixed once it grips); under 0 it is on the leg, an
   * arc out of the sea from the socket to where the path's first point of the arm is.
   */
  wrapGoals(a, dt, env) {
    const T = this.target;
    const P = a.path;
    const n = a.n, seg = a.seg, g = a.g;
    if (!T?.ready || !P) return;
    // the path in the world, its lengths
    const m = P.pts.length;
    const W = (P.w ??= new Float32Array(m * 3)), N = (P.nw ??= new Float32Array(m * 3)), C = (P.cum ??= new Float32Array(m));
    for (let j = 0; j < m; j++) {
      T.toWorld(P.c[j], _a);
      T.dirToWorld(P.pts[j].n, _b);
      W[j * 3] = _a[0];
      W[j * 3 + 1] = _a[1];
      W[j * 3 + 2] = _a[2];
      N[j * 3] = _b[0];
      N[j * 3 + 1] = _b[1];
      N[j * 3 + 2] = _b[2];
      C[j] = j ? C[j - 1] + Math.hypot(W[j * 3] - W[j * 3 - 3], W[j * 3 + 1] - W[j * 3 - 2], W[j * 3 + 2] - W[j * 3 - 1]) : 0;
    }
    const total = C[m - 1];
    const sk = a.socket;
    const sq = a.sq * 0.35;
    // a point of the path at arc (into _p: the place, _n the surface's way out, _t its way on); → its segment
    const at = (arc, r) => {
      const ar = clamp(arc, 0, total - 0.01);
      let j = 0;
      while (j < m - 2 && C[j + 1] < ar) j++;
      const f = clamp((ar - C[j]) / Math.max(1e-4, C[j + 1] - C[j]), 0, 1);
      const nx = N[j * 3] + (N[j * 3 + 3] - N[j * 3]) * f, ny = N[j * 3 + 1] + (N[j * 3 + 4] - N[j * 3 + 1]) * f, nz = N[j * 3 + 2] + (N[j * 3 + 5] - N[j * 3 + 2]) * f;
      const nl = Math.hypot(nx, ny, nz) || 1;
      _n[0] = nx / nl;
      _n[1] = ny / nl;
      _n[2] = nz / nl;
      const tx = W[j * 3 + 3] - W[j * 3], ty = W[j * 3 + 4] - W[j * 3 + 1], tz = W[j * 3 + 5] - W[j * 3 + 2];
      _p[0] = W[j * 3] + tx * f - _n[0] * r;
      _p[1] = W[j * 3 + 1] + ty * f - _n[1] * r;
      _p[2] = W[j * 3 + 2] + tz * f - _n[2] * r;
      const tl = Math.hypot(tx, ty, tz) || 1;
      _t[0] = tx / tl;
      _t[1] = ty / tl;
      _t[2] = tz / tl;
      // (past the path's end: on along its last way)
      if (arc > total) for (let c = 0; c < 3; c++) _p[c] += _t[c] * (arc - total);
      return j;
    };
    // the leg: from the socket to the path's start (before it grips), or to the first point on the path
    if (a.first < 0) a.base = -(Math.hypot(W[0] - sk[0], W[1] - sk[1], W[2] - sk[2]) * 1.06 + 0.01);
    const kLeg = Math.min(n - 1, Math.max(1, Math.ceil(-a.base / seg)));
    a.kLeg = kLeg;
    at(a.base + kLeg * seg, 0);
    const held = a.grip[kLeg];
    const ex = held ? a.x[kLeg * 3] : _p[0], ey = held ? a.x[kLeg * 3 + 1] : _p[1], ez = held ? a.x[kLeg * 3 + 2] : _p[2];
    const leg = Math.hypot(ex - sk[0], ey - sk[1], ez - sk[2]);
    const lift = a.first >= 0 ? 0.08 * leg : 0.3 * leg;
    const cx = (sk[0] + ex) / 2, cy = Math.max(sk[1], ey) + lift, cz = (sk[2] + ez) / 2;
    // the front: on only while the arm keeps up with it
    const kf = Math.min(n - 1, Math.floor(a.front / seg));
    const ef = a.grip[kf] ? 0 : Math.hypot(a.x[kf * 3] - g[kf * 3], a.x[kf * 3 + 1] - g[kf * 3 + 1], a.x[kf * 3 + 2] - g[kf * 3 + 2]);
    // (round a mast: all of it reaches for its place at once, and closes on it)
    a.front = Math.min(a.len, a.front + KRAKEN.reach * dt * (P.kind === 'mast' ? 6 : kf < 2 ? 1 : clamp(1.6 - ef / 2.5, 0.08, 1)));
    const grip0 = P.grip0 ?? 0;
    const flinch = this.flinchT > 0;
    // (how near its place a point must be to grip: more on a ship with way on, which moves a step at a time)
    const tol = 1.1 + 0.25 * Math.hypot(T.v[0], T.v[1], T.v[2]);
    for (let k = 1; k < n; k++) {
      if (a.grip[k]) continue;
      const s = k * seg;
      const ahead = Math.max(0, s - a.front);
      const arc = a.base + (ahead > 0 ? a.front : s);
      let j = -1;
      if (arc < 0) {
        // on the leg
        const u = clamp(ahead > 0 ? 1 + arc / (kLeg * seg) : k / kLeg, 0, 1);
        const b0 = (1 - u) * (1 - u), b1 = 2 * u * (1 - u), b2 = u * u;
        _p[0] = b0 * sk[0] + b1 * cx + b2 * ex;
        _p[1] = b0 * sk[1] + b1 * cy + b2 * ey;
        _p[2] = b0 * sk[2] + b1 * cz + b2 * ez;
        if (ahead > 0) {
          // not yet out to her: reared up out of the sea, curling over towards her the farther along
          const tx = (1 - u) * (cx - sk[0]) + u * (ex - cx), ty = (1 - u) * (cy - sk[1]) + u * (ey - cy), tz = (1 - u) * (cz - sk[2]) + u * (ez - cz);
          const tl = Math.hypot(tx, ty, tz) || 1;
          const dx = (tx / tl) * 0.45, dy = (ty / tl) * 0.45 + 0.85, dz = (tz / tl) * 0.45;
          const dl = Math.hypot(dx, dy, dz) || 1;
          const cu = Math.min(1.0, ahead / (0.5 * a.len));
          const c = Math.cos(cu), sn = Math.sin(cu);
          _p[0] += ahead * ((dx / dl) * c + this.toward[0] * sn * 0.6);
          _p[1] += ahead * (dy / dl) * c * (1 - 0.2 * cu);
          _p[2] += ahead * ((dz / dl) * c + this.toward[2] * sn * 0.6);
        }
      } else {
        j = at(arc, a.rad[k] * sq);
        if (ahead > 0) {
          // ahead of the front on her: on along the path's way there, standing off her a little
          // (and bent over towards her the farther on: not a mast of its own)
          const off = Math.min(ahead, 6) * 0.5 - Math.min(ahead * ahead, 900) / 90;
          for (let c = 0; c < 3; c++) _p[c] += _t[c] * ahead * 0.96 + _n[c] * off;
          j = -1;
        }
      }
      g[k * 3] = _p[0];
      g[k * 3 + 1] = _p[1];
      g[k * 3 + 2] = _p[2];
      a.eng[k] = j >= 0 ? 1 : 0;
      // come to its place on her: it grips (held to her frame from now on)
      if (j < grip0 || arc > total || flinch) continue;
      const d = Math.hypot(a.x[k * 3] - _p[0], a.x[k * 3 + 1] - _p[1], a.x[k * 3 + 2] - _p[2]);
      if (d > tol) {
        a.gt[k] = 0;
        continue;
      }
      a.gt[k] += dt;
      if (a.gt[k] < 0.2) continue;
      a.grip[k] = 1;
      T.toShip(_p, _b);
      a.gl[k * 3] = _b[0];
      a.gl[k * 3 + 1] = _b[1];
      a.gl[k * 3 + 2] = _b[2];
      // (the surface's way out, her frame)
      const R = T.R;
      a.gn[k * 3] = R[0] * _n[0] + R[3] * _n[1] + R[6] * _n[2];
      a.gn[k * 3 + 1] = R[1] * _n[0] + R[4] * _n[1] + R[7] * _n[2];
      a.gn[k * 3 + 2] = R[2] * _n[0] + R[5] * _n[1] + R[8] * _n[2];
      if (a.first < 0 || k < a.first) {
        a.first = k;
        a.want = Math.hypot(_p[0] - sk[0], _p[1] - sk[1], _p[2] - sk[2]);
      }
    }
    void env;
  }

  /** The arm's points moved: muscle to the goals, weight, drag; the lengths; her hull; what grips held to her. */
  armMove(a, dt, env) {
    const n = a.n, x = a.x, v = a.v, g = a.g;
    const T = a.task === 'wrap' || this.target ? this.target : null;
    const sq = a.sq * 0.35;
    let grips = 0;
    // the stiffness of the muscle (slack when recoiling: quick)
    const M = ARM_RIG.muscle;
    const kg = a.recoil > 0 ? M.recoil : a.task === 'flail' && a.slap > 0 ? M.flail : a.task === 'wrap' ? M.wrap : M.trail;
    const cg = 2 * 0.95 * Math.sqrt(kg);
    const amax = a.task === 'flail' && a.slap > 0 ? M.lash : M.amax;
    const ox = _ox;
    // (onto a ship with way on: the muscle works in her frame, the point carried along with her)
    const wrap = a.task === 'wrap' && T?.ready && !(a.recoil > 0);
    const kL = a.kLeg || 1;
    for (let k = 0; k < n; k++) {
      const i = k * 3;
      ox[i] = x[i];
      ox[i + 1] = x[i + 1];
      ox[i + 2] = x[i + 2];
      if (k === 0) {
        x[0] = a.socket[0];
        x[1] = a.socket[1];
        x[2] = a.socket[2];
        continue;
      }
      if (a.grip[k]) {
        // held to her: where it gripped, pressed in as it squeezes
        grips++;
        const r = a.rad[k] * sq;
        _a[0] = a.gl[i] - a.gn[i] * r;
        _a[1] = a.gl[i + 1] - a.gn[i + 1] * r;
        _a[2] = a.gl[i + 2] - a.gn[i + 2] * r;
        T.toWorld(_a, _b);
        x[i] = _b[0];
        x[i + 1] = _b[1];
        x[i + 2] = _b[2];
        _a[0] = a.gn[i];
        _a[1] = a.gn[i + 1];
        _a[2] = a.gn[i + 2];
        T.dirToWorld(_a, _b);
        a.cn[i] = _b[0];
        a.cn[i + 1] = _b[1];
        a.cn[i + 2] = _b[2];
        continue;
      }
      const sub = !a.above[k]; // (armWater's, a step ago)
      const cv = wrap ? Math.min(1, k / kL) : 0;
      const tvx = cv ? cv * T.v[0] : 0, tvy = cv ? cv * T.v[1] : 0, tvz = cv ? cv * T.v[2] : 0;
      let ax = kg * (g[i] - x[i]) - cg * (v[i] - tvx);
      let ay = kg * (g[i + 1] - x[i + 1]) - cg * (v[i + 1] - tvy);
      let az = kg * (g[i + 2] - x[i + 2]) - cg * (v[i + 2] - tvz);
      const al = Math.hypot(ax, ay, az);
      if (al > amax) (ax *= amax / al), (ay *= amax / al), (az *= amax / al);
      // its weight: in the sea next to none; in the air what the muscle does not carry
      ay -= sub ? ARM_RIG.sink.sea : ARM_RIG.sink.air;
      const dr = Math.exp(-dt * (sub ? ARM_RIG.drag.sea : ARM_RIG.drag.air));
      v[i] = (v[i] + ax * dt) * dr;
      v[i + 1] = (v[i + 1] + ay * dt) * dr;
      v[i + 2] = (v[i + 2] + az * dt) * dr;
      x[i] += v[i] * dt;
      x[i + 1] += v[i + 1] * dt;
      x[i + 2] += v[i + 2] * dt;
      a.cn[i] = a.cn[i + 1] = a.cn[i + 2] = 0;
    }
    a.grips = grips;
    // the segments' lengths (the free span to the first grip stretches and shortens with the distance)
    const first = a.first >= 0 && a.task === 'wrap' ? Math.min(a.first, a.kLeg ?? a.first) : -1;
    let rest0 = a.seg;
    if (first > 0) {
      const d = Math.hypot(x[first * 3] - x[0], x[first * 3 + 1] - x[1], x[first * 3 + 2] - x[2]);
      rest0 = clamp((d * 1.04) / first, 0.45 * a.seg, 1.5 * a.seg);
    }
    for (let it = 0; it < 3; it++) {
      for (let k = 1; k < n; k++) {
        const i = k * 3, j = i - 3;
        const fa = k - 1 === 0 || a.grip[k - 1], fb = a.grip[k];
        if (fa && fb) continue;
        const dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], dz = x[i + 2] - x[j + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        let rest = first > 0 && k <= first ? rest0 : a.seg;
        if (a.eng[k] && (a.eng[k - 1] || fa)) {
          // laid on her: as its places there are apart (round a mast the coil is tighter than the arm's own segments)
          const ax = fa ? x[j] : g[j], ay = fa ? x[j + 1] : g[j + 1], az = fa ? x[j + 2] : g[j + 2];
          rest = clamp(Math.hypot(g[i] - ax, g[i + 1] - ay, g[i + 2] - az), 0.6 * a.seg, a.seg);
        }
        const e = (d - rest) / d;
        const wa = fa ? 0 : fb ? 1 : 0.5, wb = fb ? 0 : fa ? 1 : 0.5;
        x[j] += dx * e * wa;
        x[j + 1] += dy * e * wa;
        x[j + 2] += dz * e * wa;
        x[i] -= dx * e * wb;
        x[i + 1] -= dy * e * wb;
        x[i + 2] -= dz * e * wb;
      }
    }
    // her hull: no point of an arm inside it
    if (T?.ready) {
      const far = (T.x1 - T.x0) / 2 + 4;
      const c = T.toWorld([(T.x0 + T.x1) / 2, T.wl, 0], _c);
      for (let k = 1; k < n; k++) {
        // (what grips is on her; what is laid on its path is where the path is, outside her)
        if (a.grip[k] || a.eng[k]) continue;
        const i = k * 3;
        if (Math.abs(x[i] - c[0]) > far || Math.abs(x[i + 2] - c[2]) > far) continue;
        _a[0] = x[i];
        _a[1] = x[i + 1];
        _a[2] = x[i + 2];
        const q = T.toShip(_a, _b);
        if (q[0] < T.x0 || q[0] > T.x1) continue;
        const r = a.rad[k] * 0.85;
        const top = T.rail(q[0]) + r, bot = T.keel - r;
        if (q[1] > top || q[1] < bot) continue;
        const hb = T.half(q[0], q[1]) + r;
        const az = Math.abs(q[2]);
        if (az > hb) continue;
        // out the way it came in (where it was a step ago: over her, under her, on a side); else the nearest way
        _c[0] = ox[i];
        _c[1] = ox[i + 1];
        _c[2] = ox[i + 2];
        const o = T.toShip(_c, _c);
        const ohb = T.half(clamp(o[0], T.x0, T.x1), clamp(o[1], bot, top)) + r;
        const dS = hb - az, dT = top - q[1], dB = q[1] - bot;
        if (Math.abs(o[2]) >= ohb - 0.02) q[2] = (o[2] >= 0 ? 1 : -1) * hb;
        else if (o[1] >= top - 0.02) q[1] = top;
        else if (o[1] <= bot + 0.02) q[1] = bot;
        else if (dT <= dS && dT <= dB) q[1] = top;
        else if (dS <= dB) q[2] = (q[2] >= 0 ? 1 : -1) * hb;
        else q[1] = bot;
        T.toWorld(q, _a);
        x[i] = _a[0];
        x[i + 1] = _a[1];
        x[i + 2] = _a[2];
      }
    }
    // her rig: no free point of an arm in her masts, yards or shrouds (capsules, her frame)
    const caps = T?.ready && T.frigate ? (this._capsAt === this.t ? this._caps : ((this._capsAt = this.t), (this._caps = T.rigCapsules()))) : null;
    if (caps?.length) {
      for (let k = 2; k < n; k++) {
        if (a.grip[k] || a.eng[k]) continue;
        const i = k * 3;
        _a[0] = x[i];
        _a[1] = x[i + 1];
        _a[2] = x[i + 2];
        const q = T.toShip(_a, _b);
        if (q[1] < 5 || q[0] < -26 || q[0] > 34 || Math.abs(q[2]) > 11) continue;
        const r = a.rad[k] * 0.85;
        let moved = false;
        // (an arm going for a mast goes in between its shrouds and round it: not kept off its own;
        // one round her hull comes over her rail through the shrouds' feet)
        const own = a.path?.kind === 'mast' ? a.path.mast : null;
        for (const c of caps) {
          if (own && c[7] === own) continue;
          if (a.path?.kind === 'hull' && c[8] === 'shroud') continue;
          const ex = c[3] - c[0], ey = c[4] - c[1], ez = c[5] - c[2];
          const ll = ex * ex + ey * ey + ez * ez || 1;
          const u = clamp(((q[0] - c[0]) * ex + (q[1] - c[1]) * ey + (q[2] - c[2]) * ez) / ll, 0, 1);
          const cx = c[0] + ex * u, cy = c[1] + ey * u, cz = c[2] + ez * u;
          let dx = q[0] - cx, dy = q[1] - cy, dz = q[2] - cz;
          const R = c[6] + r;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= R * R) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-4) (dx = 0), (dy = 0), (dz = q[2] >= 0 ? 1 : -1), (d = 1);
          q[0] = cx + (dx / d) * R;
          q[1] = cy + (dy / d) * R;
          q[2] = cz + (dz / d) * R;
          moved = true;
        }
        if (!moved) continue;
        this.rigHits = (this.rigHits ?? 0) + 1;
        T.toWorld(q, _a);
        x[i] = _a[0];
        x[i + 1] = _a[1];
        x[i + 2] = _a[2];
      }
    }
    // the sea's bottom: no point of it under it
    {
      const fy = this.bottom();
      for (let k = 1; k < n; k++) {
        const i = k * 3;
        const lo = fy + a.rad[k];
        if (x[i + 1] < lo) x[i + 1] = lo;
      }
    }
    // the velocities from what moved
    const inv = 1 / dt;
    for (let k = 1; k < n; k++) {
      const i = k * 3;
      v[i] = (x[i] - ox[i]) * inv;
      v[i + 1] = (x[i + 1] - ox[i + 1]) * inv;
      v[i + 2] = (x[i + 2] - ox[i + 2]) * inv;
      // (never faster than a whip of muscle goes)
      const sp = Math.hypot(v[i], v[i + 1], v[i + 2]);
      if (sp > 45) (v[i] *= 45 / sp), (v[i + 1] *= 45 / sp), (v[i + 2] *= 45 / sp);
    }
  }

  /**
   * Its arms out of each other's way: the free points of different arms kept apart by their
   * thickness (a grid of 3 m cells; each pair pushed apart half each).
   */
  armsApart() {
    const cell = 3;
    const grid = (this._grid ??= new Map());
    grid.clear();
    const key = (x, y, z) => ((Math.floor(x / cell) * 73856093) ^ (Math.floor(y / cell) * 19349663) ^ (Math.floor(z / cell) * 83492791)) | 0;
    for (const a of this.arms)
      for (let k = 3; k < a.n; k += 1) {
        const i = k * 3;
        const h = key(a.x[i], a.x[i + 1], a.x[i + 2]);
        let L = grid.get(h);
        if (!L) grid.set(h, (L = []));
        L.push(a.i, k);
      }
    let n = 0;
    for (const a of this.arms)
      for (let k = 3; k < a.n; k++) {
        const fa = !a.grip[k] && !a.eng[k];
        const i = k * 3;
        const x = a.x[i], y = a.x[i + 1], z = a.x[i + 2];
        const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
        for (let ox = -1; ox <= 1; ox++)
          for (let oy = -1; oy <= 1; oy++)
            for (let oz = -1; oz <= 1; oz++) {
              const L = grid.get(((cx + ox) * 73856093) ^ ((cy + oy) * 19349663) ^ ((cz + oz) * 83492791) | 0);
              if (!L) continue;
              for (let j = 0; j < L.length; j += 2) {
                const b = this.arms[L[j]];
                if (b.i <= a.i) continue;
                const kk = L[j + 1], ii = kk * 3;
                // (what grips her or lies laid on its path stays; a free point gives way)
                const fb = !b.grip[kk] && !b.eng[kk];
                if (!fa && !fb) continue;
                let dx = b.x[ii] - a.x[i], dy = b.x[ii + 1] - a.x[i + 1], dz = b.x[ii + 2] - a.x[i + 2];
                const R = (a.rad[k] + b.rad[kk]) * 0.9;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 >= R * R) continue;
                const d = Math.sqrt(d2) || 1e-4;
                if (d2 < 1e-8) (dx = 0), (dy = 1e-4), (dz = 0);
                const e = (R - d) / d;
                const wa = !fb ? 1 : !fa ? 0 : 0.5, wb = 1 - wa;
                a.x[i] -= dx * e * wa;
                a.x[i + 1] -= dy * e * wa;
                a.x[i + 2] -= dz * e * wa;
                b.x[ii] += dx * e * wb;
                b.x[ii + 1] += dy * e * wb;
                b.x[ii + 2] += dz * e * wb;
                n++;
              }
            }
      }
    // (and none of them pushed under the bottom)
    if (n) {
      const fy = this.bottom();
      for (const a of this.arms) for (let k = 1; k < a.n; k++) if (a.x[k * 3 + 1] < fy + a.rad[k]) a.x[k * 3 + 1] = fy + a.rad[k];
    }
    this.apart = n;
    return n;
  }

  /** Where its prey is now (world): a man on her deck (her frame), in a boat by her (the boat's place). */
  preyAt(P, o = [0, 0, 0]) {
    const m = P.m;
    if (P.phase !== 'reach' && m.body?.p) {
      o[0] = m.body.p[0];
      o[1] = m.body.p[1];
      o[2] = m.body.p[2];
      return o;
    }
    if (P.F) {
      const q = P.F.ship.toWorld([m.p[0], m.p[1] + 1.0, m.p[2]]);
      o[0] = q[0];
      o[1] = q[1];
      o[2] = q[2];
      return o;
    }
    if (P.boat?.p) {
      o[0] = P.boat.p[0] + (P.dx ?? 0);
      o[1] = P.boat.p[1] + 0.8;
      o[2] = P.boat.p[2] + (P.dz ?? 0);
      return o;
    }
    return null;
  }

  /**
   * Its free arms after her men: now and then one reaches for a man on her open deck (or in her boats
   * in the water), takes him and lifts him (his body held to its tip: src/ship/deckRagdoll.js), and
   * drags him under.
   */
  snatching(sim, dt) {
    const T = this.target;
    if (!T?.frigate) return;
    const F = T.ref;
    // its arms that have a man: reaching, lifting, down
    for (const a of this.arms) {
      const P = a.prey;
      if (!P || a.task !== 'snatch') continue;
      P.t += dt;
      const m = P.m;
      if (P.phase === 'reach') {
        const to = this.preyAt(P, _p);
        // (the nearest of its last points to him)
        let d = Infinity;
        for (let j = a.n - 6; j < a.n && to; j++) d = Math.min(d, Math.hypot(a.x[j * 3] - to[0], a.x[j * 3 + 1] - to[1], a.x[j * 3 + 2] - to[2]));
        if (m.dead || (P.F && (m.board || m.overboard)) || P.t > 14) {
          if (m.snatched?.reaching) m.snatched = null;
          a.prey = null;
          a.setTask('flail');
          continue;
        }
        if (d < 2.2) {
          // taken: off her deck or out of his boat, round the chest
          const p = to.slice();
          p[1] -= 1.0;
          const k = a.n - 2;
          if (P.boat) {
            P.boat.men = P.boat.men.filter((q) => q !== m);
            m.inBoat = null;
          }
          m.task = null;
          m.plan = [];
          m.cur = null;
          m.hurt = { t: 0, by: 'kraken', lasting: true };
          snatchMan(sim, m, p, m.yaw ?? 0, () => [a.x[k * 3], a.x[k * 3 + 1], a.x[k * 3 + 2]]);
          P.phase = 'lift';
          P.t = 0;
          this.taken.push(m);
          this.emit('snatched', { name: `the kraken takes ${m.name ?? 'a man'} ${P.boat ? 'out of the boat' : 'off her deck'}` });
        }
      } else if (P.phase === 'lift' && P.t > 4) {
        P.phase = 'under';
        P.t = 0;
      } else if (P.phase === 'under') {
        const k = (a.n - 2) * 3;
        if (a.x[k + 1] < this.level - 2 || P.t > 6) {
          releaseMan(sim, m);
          m.dead = true;
          m.taken = 'kraken';
          a.prey = null;
          a.setTask('flail');
        }
      }
    }
    this.snatchT -= dt;
    if (this.snatchT > 0 || this.taken.length >= KRAKEN.snatchMax) return;
    this.snatchT = KRAKEN.snatchEvery * (0.7 + 0.6 * this.rand());
    // a free arm (flailing, lolling, trailing: not round her) and a man within its reach
    const free = this.arms.filter((a) => (a.task === 'flail' || a.task === 'loll' || a.task === 'trail') && !(a.recoil > 0));
    if (!free.length) return;
    const cands = [];
    for (const m of F.crew?.men ?? []) {
      if (m.dead || m.hurt || m.aloft || m.board || m.overboard || m.inBoat || m.snatched || m.prisoner) continue;
      if (m.p[1] < PREY.DECK_Y.upper - 0.3) continue; // (below: under her deck)
      // (the waist under the gangways and the open decks: the upper deck in the waist, the quarterdeck, the forecastle, the gangways)
      cands.push({ m, p: F.ship.toWorld([m.p[0], m.p[1] + 1, m.p[2]]), F });
    }
    for (const Bt of F.abandoned?.boats ?? []) {
      if (!Bt.afloat || !Bt.p) continue;
      Bt.men.forEach((m, j) => {
        if (m.dead || m.snatched) return;
        cands.push({ m, p: [Bt.p[0], Bt.p[1] + 0.8, Bt.p[2]], boat: Bt, dx: (j % 3 - 1) * 0.6, dz: (Math.floor(j / 3) - 1) * 1.2 });
      });
    }
    let best = null, bd = Infinity;
    for (const a of free)
      for (const c of cands) {
        const d = Math.hypot(c.p[0] - a.socket[0], c.p[1] - a.socket[1], c.p[2] - a.socket[2]);
        if (d < a.len * KRAKEN.snatchReach && d < bd) (bd = d), (best = { a, c });
      }
    if (!best) return;
    const { a, c } = best;
    a.setTask('snatch');
    a.prey = { m: c.m, F: c.F ?? null, boat: c.boat ?? null, dx: c.dx, dz: c.dz, phase: 'reach', t: 0 };
    c.m.snatched = c.m.snatched ?? { by: this, reaching: true };
  }

  /** The gripping arm's pull: on the ship at its hold, back on the kraken's body. */
  /**
   * An arm's pull on her and its suckers' hold, by its clip's force tracks (sim/rigForces.js stepRigForces; the
   * file's grip, gripMast or drag): the pull a spring of the track's stiffness on the free span's stretch (to the
   * socket from its first gripping point) and its damping on the rate, to the arm's cap, landed on her hull's own
   * integrator at the path's anchor and back on its body; the hold each gripping point pressed on her by its
   * suction (the grip track), answered by answerBody (the pull off her surface against what presses them on, the
   * pull along it against μ of that × e^(μθ), θ how far round her the arm is laid: a capstan). Torn off or slid:
   * its first gripping point lets go (`slips`), the next holds.
   */
  armPull(a, dt) {
    a.T = 0;
    const T = this.target;
    if (a.first < 0 || !T?.ready || a.task !== 'wrap') return;
    const W = (this._pullW ??= this.pullWorld());
    W.a = a;
    W.dt = dt;
    stepRigForces(KRAKEN_FORCES, a.clip ?? 'grip', this.t - dt, this.t, W);
  }

  /** The world the arms' force tracks land in (stepRigForces): posed at an arm's first gripping point, on her. */
  pullWorld() {
    const K = this;
    const F = [0, 0, 0], ans = { state: 'held', a: [0, 0, 0], N: 0, grip: 0 }, body = { mass: 1, mu: 1, g: G };
    return {
      a: null, dt: 0,
      pose(S) {
        return S.kind === 'pull';
      },
      touch() {
        return K.target?.ready ? K.target : null;
      },
      apply(S, T) {
        const a = this.a, dt = this.dt;
        const i = a.first * 3;
        const sk = a.socket;
        const dx = sk[0] - a.x[i], dy = sk[1] - a.x[i + 1], dz = sk[2] - a.x[i + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        if (S.kind === 'pull') {
          // (its stretch's rate: the body's and the hold's velocities along it)
          const rate = ((K.v[0] - a.v[i]) * dx + (K.v[1] - a.v[i + 1]) * dy + (K.v[2] - a.v[i + 2]) * dz) / d;
          // (a boat: a pull its little mass can take a step at a time)
          const P = S.track;
          const k = T.frigate ? P.stiffness : Math.min(P.stiffness, 6 * T.mass);
          let Tn = clamp(k * (d - a.want) + P.damping * k * rate, 0, a.cap);
          if (!(Tn > 0)) return;
          // its suckers' hold (the clip's grip track: what presses each gripping point on her, μ × e^(μθ) along
          // her, θ how far round her it is laid): the arm pulls no harder than they hold (as an octopus does not tear
          // its own grip), and answerBody gives the answer to that: held; slid (a jerk of hers beyond it: what
          // reaches her the friction of them sliding); torn off her (it lets go there, the next point holds)
          const H = GRIP[a.clip ?? 'grip'];
          if (H && a.grips) {
            _n[0] = a.cn[i];
            _n[1] = a.cn[i + 1];
            _n[2] = a.cn[i + 2];
            const off = (Tn * (dx * _n[0] + dy * _n[1] + dz * _n[2])) / d;
            const θ = a.wrapAngle();
            // (laid half round her or more: the loop takes the pull off her, its suckers only the pull along her)
            F[1] = θ >= Math.PI ? 0 : Math.max(0, off);
            F[0] = Math.sqrt(Math.max(0, Tn * Tn - F[1] * F[1]));
            F[2] = 0;
            const { N, mu: mt, most } = krakenHold(a.clip ?? 'grip', a.grips, θ, F[1] / Tn);
            if (Tn > most * (1 - 1e-9)) {
              const r = (most * (1 - 1e-6)) / Tn;
              Tn *= r;
              F[0] *= r;
              F[1] *= r;
            }
            body.mass = N / G;
            body.mu = mt;
            answerBody(F, body, ans);
            a.hold = ans.grip;
            a.held = ans.state;
            if (ans.state === 'lifted') return a.slip(K, 'lifted');
            if (ans.state === 'slid') Tn = Math.min(Tn, Math.hypot(ans.grip, F[1]));
          }
          a.T = Tn;
          const J = [(dx / d) * Tn * dt, (dy / d) * Tn * dt, (dz / d) * Tn * dt];
          // where it bears on her: a loop round her hull on her middle there, a coil on her mast
          const at = T.toWorld(a.path.anchor, _c);
          T.impulse(at, J, dt);
          K.F[0] -= (dx / d) * Tn;
          K.F[1] -= (dy / d) * Tn;
          K.F[2] -= (dz / d) * Tn;
          return;
        }
        // (the grip track: the hold each gripping point has, answered with the pull above)
      },
    };
  }

  /** The arm through the sea's surface: splashes coming up and slapped down, white water where it stands in it. */
  armWater(a, dt, env, w) {
    a.splashT -= dt;
    a.wakeT -= dt;
    const x = a.x, v = a.v;
    const lvl = env.level, amp = env.amp + 1;
    let wake = -1;
    for (let k = 2; k < a.n; k++) {
      const i = k * 3;
      const y = x[i + 1];
      let ab;
      if (y > lvl + amp) ab = 1;
      else if (y < lvl - amp) ab = 0;
      else ab = y > env.surf(x[i], x[i + 2]) ? 1 : 0;
      const was = a.above[k];
      a.above[k] = ab;
      if (ab !== a.above[k - 1] && k > 2) wake = k;
      if (ab === was || a.splashT > 0 || this.t < 0.5) continue;
      const vy = v[i + 1];
      const r = a.rad[k];
      const sp = Math.hypot(v[i], vy, v[i + 2]);
      if (ab && vy > 2.5) {
        // up out of it: the water it lifts falling off it
        a.splashT = 0.3;
        pushSpray(w, { kind: 'splash', shot: true, p: [x[i], lvl, x[i + 2]], spray: Math.min(260, 35 * r * r * vy), vUp: Math.min(16, 3 + 1.1 * vy), r: 1.3 * r, v: [0, 0, 0], energy: 500 * r * r * vy * vy, kraken: true });
      } else if (!ab && vy < -3) {
        // slapped down: a wall of spray along it, the rings, the crack of it
        a.splashT = 0.22;
        const hard = Math.min(1, -vy / 14);
        pushSpray(w, { kind: 'splash', shot: true, p: [x[i], lvl, x[i + 2]], spray: Math.min(420, 70 * r * r * -vy), vUp: Math.min(22, 5 + 1.3 * -vy), r: 1.6 * r, v: [0, 0, 0], energy: 500 * r * r * vy * vy, kraken: true });
        if (hard > 0.3 && this.t - (this.ringT ?? -9) > 0.6) {
          this.ringT = this.t;
          splashAt(w, [x[i], lvl, x[i + 2]], sp, 5 * r + 2, { kind: 'slap', flat: 2, source: this });
        }
      }
    }
    if (wake > 0 && a.wakeT <= 0) {
      a.wakeT = 0.45;
      const i = wake * 3;
      pushSpray(w, { kind: 'wake', p: [x[i], lvl, x[i + 2]], r: 1.6 * a.rad[wake] + 0.6, s: 0.3 });
    }
  }

  /** The body at the surface: the swell over it coming up, the boil, breaking through; going down. */
  bodyWater(dt, env, w, top) {
    const S = this.size;
    const lvl = env.level;
    const sw = this.swell;
    const ap = this.apex(_a);
    // (over its bulk: between the head and the mantle's end)
    sw.x = this.p[0] + (ap[0] - this.p[0]) * 0.45;
    sw.z = this.p[2] + (ap[2] - this.p[2]) * 0.45;
    sw.r = S * 0.62;
    const under = lvl - top; // m of sea over it
    const rising = this.v[1] > 0.3 ? 1 : 0.35;
    const want = under > 0 ? 2.2 * rising * smooth(0.6 * S, 0, under) * Math.min(1, Math.abs(this.v[1]) / 2 + 0.25) : 0.5;
    sw.h += (want - sw.h) * (1 - Math.exp(-dt * 1.5));
    if (under > 0.7 * S && sw.h < 0.02) sw.h = 0;
    const near = under < 7 && under > -3;
    // the boil: white water over it as it nears the surface and while it lies in it
    this.boilT -= dt;
    if (near && this.boilT <= 0 && (Math.abs(this.v[1]) > 0.4 || this.surfaced)) {
      this.boilT = this.surfaced ? 0.5 : 0.18;
      const a = this.rand() * 6.283, r = sw.r * (this.surfaced ? 0.75 + 0.35 * this.rand() : Math.sqrt(this.rand()) * 0.9);
      pushSpray(w, { kind: 'wake', p: [sw.x + Math.cos(a) * r, lvl, sw.z + Math.sin(a) * r], r: 2.5 + 4 * this.rand(), s: 0.35 });
    }
    // breaking through, or gone under: the columns round it, the rings, the roar
    if (this.surfaced !== this.wasSurfaced) {
      const up = this.surfaced;
      if (this.wasSurfaced !== undefined) {
        const sp = Math.max(2, Math.abs(this.v[1]));
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * 6.283 + this.rand(), r = sw.r * (0.35 + 0.5 * this.rand());
          pushSpray(w, { kind: 'splash', shot: true, p: [sw.x + Math.cos(a) * r, lvl, sw.z + Math.sin(a) * r], spray: 240, vUp: (up ? 9 : 6) + 6 * this.rand(), r: 2.2, v: [0, 0, 0], energy: 2e5, kraken: true });
        }
        splashAt(w, [sw.x, lvl, sw.z], sp * 1.5, S, { kind: 'breach', flat: up ? 1.5 : 1, source: this });
        emitSound(w, { pos: [sw.x, lvl, sw.z], loudness_dB: 112, kind: 'splash', source: this });
        if (up) this.emit('surfaced', { name: 'the kraken breaks the surface' });
      }
      this.wasSurfaced = this.surfaced;
    }
  }
}

const _lean = [0, 0, 0];
const _a = [0, 0, 0], _b = [0, 0, 0], _c = [0, 0, 0], _p = [0, 0, 0], _n = [0, 0, 0], _t = [0, 0, 0];
const _ox = new Float32Array(KRAKEN.nodes * 3);

/* ────────────────────────────── the world ────────────────────────────── */

/** A kraken in the world: at [x, z], `depth` m under the sea (world.krakens). */
export function spawnKraken(world, o = {}) {
  const K = new Kraken(world, o);
  (world.krakens ??= []).push(K);
  return K;
}

/** The nearest ship to it: a frigate afloat, or a boat (within `range`). */
export function nearestShip(w, K, range = Infinity) {
  let best = null, bd = range;
  for (const F of w.frigates ?? []) {
    if (F.damage?.sunk) continue;
    const b = F.ship.body;
    const d = Math.hypot(b.X - K.p[0], b.Z - K.p[2]);
    if (d < bd) (bd = d), (best = F);
  }
  for (const f of w.floats ?? []) {
    const b = f.body;
    if (!b || b.sunk || !f.water) continue;
    const d = Math.hypot(b.X - K.p[0], b.Z - K.p[2]);
    if (d < bd) (bd = d), (best = f);
  }
  return best;
}

/** The sea for the step: its level, the waves' spectrum, the surface's height at (x, z), the waves' most. */
function seaEnv(sim) {
  const w = sim.world;
  const level = w.sea?.level ?? w.krakens?.[0]?.level ?? 0;
  const spec = w.sea ? seaWaves(w, sim.weather ?? {}) : null;
  const on = spec?.waves?.length && spec.Hs > 0;
  const t = w.waveTime ? w.waveTime() : w.time ?? 0;
  let amp = 0;
  if (on) for (const q of spec.waves) amp += Math.abs(q.amp);
  return { level, amp, surf: on ? (x, z) => level + waveHeight(spec, x, z, t) : () => level };
}

/** Round shot, blasts and fire on it: it flinches. */
function hurts(sim, K, dt) {
  const w = sim.world;
  const S = K.size;
  // round shot through its mantle or head
  const ap = K.apex(_a);
  for (const F of w.frigates ?? []) {
    for (const b of F.ship.balls) {
      if (b.done) continue;
      // (nearest point of its axis, head to mantle's end)
      const ax = ap[0] - K.p[0], ay = ap[1] - K.p[1], az = ap[2] - K.p[2];
      // (its way this step, every 3 m of it)
      const sp0 = Math.hypot(b.v[0], b.v[1], b.v[2]);
      const back = Math.min(sp0 * dt, 150);
      let hit = null;
      for (let s = 0; s <= back && !hit; s += 3) {
        const px = b.p[0] - (b.v[0] / (sp0 || 1)) * s, py = b.p[1] - (b.v[1] / (sp0 || 1)) * s, pz = b.p[2] - (b.v[2] / (sp0 || 1)) * s;
        const u = clamp(((px - K.p[0]) * ax + (py - K.p[1]) * ay + (pz - K.p[2]) * az) / (ax * ax + ay * ay + az * az), 0, 1);
        const d = Math.hypot(px - K.p[0] - ax * u, py - K.p[1] - ay * u, pz - K.p[2] - az * u);
        if (d <= S * 0.24 * (1 - 0.6 * u * u) + 1) hit = [px, py, pz];
      }
      if (!hit) continue;
      const sp = Math.hypot(b.v[0], b.v[1], b.v[2]);
      const E = 0.5 * b.m * sp * sp;
      b.done = true;
      K.health = Math.max(0, K.health - E / KRAKEN.shotE);
      K.flinch(clamp(0.35 + E / 1.5e6, 0, 1), hit, 'round shot');
    }
  }
  // blasts near it
  for (const e of cursor(K, 'blasts', { from: 'now' }).read(w)) {
    if (e.type !== 'explosion' || !e.pos) continue;
    const d = Math.hypot(e.pos[0] - K.p[0], e.pos[1] - K.p[1], e.pos[2] - K.p[2]);
    const R = S + 3 * Math.cbrt((e.energy ?? 1e6) / 1e5);
    if (d > R * 2) continue;
    const sev = clamp(1 - d / (R * 2), 0.1, 1);
    K.health = Math.max(0, K.health - 0.25 * sev * Math.min(1, (e.energy ?? 1e6) / 5e7 + 0.2));
    K.flinch(sev, e.pos, 'a blast');
  }
  // fire at an arm (the world's voxels: a burning deck, a fire ship): twice a second
  K.fireT = (K.fireT ?? 0) - dt;
  if (K.fireT <= 0 && w.temp && w.voxelAt) {
    K.fireT = 0.5;
    for (const a of K.arms) {
      if (a.recoil > 0) continue;
      for (let k = 6; k < a.n; k += 3) {
        const x = a.x[k * 3], y = a.x[k * 3 + 1], z = a.x[k * 3 + 2];
        if (x < 0 || y < 0 || z < 0 || x >= w.size[0] || y >= w.size[1] || z >= w.size[2]) continue;
        const i = w.voxelAt(x, y, z);
        if (i >= 0 && w.temp[i] > 300) {
          K.flinch(0.3, [x, y, z], 'fire');
          break;
        }
      }
    }
  }
}

/** The world's krakens for dt (sim/simulation.js): those placed (models/kraken.js props), their step. */
export function stepKrakens(sim, dt) {
  const w = sim.world;
  if (!(dt > 0)) return;
  if (!w._krakenScan) {
    w._krakenScan = true;
    for (const pr of w.props ?? []) {
      if (pr.type !== 'kraken' || pr.kraken) continue;
      const c = pr.params ?? {};
      const K = spawnKraken(w, { at: [pr.p[0], pr.p[2]], depth: c.depth, size: c.size, roam: c.roam, seed: c.seed, level: pr.p[1] });
      K.plan = { attack: c.attack ?? 'nearest', delay: c.delay ?? 3, range: c.range ?? 600, side: c.side || null };
      if (c.state === 'surfaced') {
        K.p[1] = K.level - 0.12 * K.size;
        K.go('rise');
      }
      pr.kraken = K;
    }
  }
  if (!w.krakens?.length) return;
  const t0 = now();
  if (w.krakens?.length) {
    const env = seaEnv(sim);
    for (const K of w.krakens) {
      // (a placed one's plan: after a while, the nearest ship)
      const P = K.plan;
      if (P && P.attack !== 'none' && !K.target && K.t >= P.delay && (K.state === 'lurk' || K.state === 'surfaced')) {
        const F = nearestShip(w, K, P.range);
        if (F) {
          K.attack(F, { side: P.side });
          if (P.attack !== 'always') K.plan = null;
        }
      }
      // (its arms want a step of a thirtieth of a second at most: the simulation's may be 0.2 s)
      const n = Math.max(1, Math.ceil(dt / KRAKEN.dt - 1e-6));
      for (let k = 0; k < n; k++) K.step(sim, dt / n, env);
      hurts(sim, K, dt);
    }
    // (the men in its arms: their bodies, and their place in their ship's frame for the drawing)
    stepSnatched(sim, dt, env.level, (m) => {
      m.dead = true;
      m.taken = 'kraken';
    });
    for (const K of w.krakens)
      for (const m of K.taken) {
        const F = (w.frigates ?? []).find((f) => f.crew?.men.includes(m));
        if (F && m.body?.p) m.p = F.ship.toShip(m.body.p);
      }
    // (its ink spreads and goes)
    if (w.inkClouds?.length) w.inkClouds = w.inkClouds.filter((c) => (w.time ?? 0) - c.t0 < c.life);
    // (the splashes' crowns and rings: tidied here when no dolphins' step does, sim/cetaceans.js)
    const nowT = w.time ?? 0;
    if (w.splashFx?.length && nowT - w.splashFx[0].t > 2) w.splashFx = w.splashFx.filter((f) => nowT - f.t <= 2);
    if (w.splashFoam?.length && nowT - w.splashFoam[0].t0 > 4) w.splashFoam = w.splashFoam.filter((f) => nowT - f.t0 <= f.dur);
    if (w.splashRings?.length && nowT - w.splashRings[0].t > w.splashRings[0].life) w.splashRings = w.splashRings.filter((r) => nowT - r.t <= r.life);
    if (!w.sea && w.waveImpacts?.length > 400) w.waveImpacts.splice(0, w.waveImpacts.length - 400);
  }
  const ms = now() - t0;
  const C = (w.krakenCost ??= { last: 0, mean: 0, max: 0, n: 0 });
  C.last = ms;
  C.n++;
  C.mean += (ms - C.mean) / Math.min(C.n, 600);
  if (C.n > 30 && ms > C.max) C.max = ms;
}
