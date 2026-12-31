import { damageState, repair, damageOf } from '../../../vehicles/ship/damage.js';
import { crewNav } from '../../../ai/crews/crew.js';
import { CLIP } from '../../../ai/crews/crewClips.js';
import { halfBreadth, innerHalf, DECK_Y, frigateLayout } from '../../../vehicles/ship/frigateLayout.js';
import { docksLayout } from '../../gen/port/docksLayout.js';
import { newConversation, addLine } from '../../../story/dialogue.js';
import { missingVoxels, refillHoles, holeSpots, toQuay } from '../../../vehicles/ship/frigateWorld.js';
import { mulberry32 } from '../../../sim/rng.js';
import { tuned } from '../../../rig/rigTuning.js';
import { ladderGrip, ladderFeet } from '../../../sim/handContacts.js';

/**
 * The shipyard at the docks (world/gen/port/docksLayout.js: its layout; drawn by render/docks.js and
 * render/shipyardDrawing.js): the master shipwright and his men, at work on the hull on the
 * stocks until a ship comes in damaged (src/vehicles/ship/damage.js damageState). Then:
 *
 *  1. her captain goes ashore (down the brow from her entry port; a ship lying off, in the yard's
 *     launch), walks up the yard to the master shipwright and tells him what she needs (a short
 *     exchange: job.talk, the lines also world events; in the dialogue system's format,
 *     story/dialogue.js, as job.talk.conversation);
 *  2. the gang takes its tools from the workshop (adze, mallet and caulking iron, saw, plane, tar brush) and
 *     timber from the stack (a plank on the shoulder), one of them brings the hand cart down to the
 *     quay with the planks, the canvas and a spar; they go aboard;
 *  3. they work where she is hurt, each task as fast as the men at it (and no faster), calling
 *     `repair(ship, part, amount)` as they get on:
 *       holes   a stage slung over her side at the shot holes, two men on it: each hole plugged and
 *               planked over (one every HOLE s);
 *       water   the pumps manned (her own and the yard's): pumped dry;
 *       masts   a mast gone: the sheers raised on deck over its step, the new spar swayed up from
 *               the quay and stepped (the gang at the falls); a mast struck: fished;
 *       sails   new canvas sent up and bent to the yards (the tears taken off every sail);
 *       lines   parted lines spliced and rove anew, one after another;
 *       hull    her seams caulked (mallet and iron) and payed with tar, her soundness back;
 *  4. sound again (damageState: hull 1, no holes, dry, sails whole, masts standing, no lines
 *     parted), they go back to the yard and their work there; her captain goes aboard: she may sail.
 *
 * It starts by itself when a damaged ship lies at the quay (or at anchor within YARD.reach of it),
 * not in a fight; a director starts it with `yard.repair(ship)`.
 *
 *   const Y = sim.world.shipyard            (the first of sim.world.shipyards; stepShipyards makes them)
 *   Y.repair(ship, { pace, captain })       → the job { state, tasks, talk, log, eta } (ship: F, its Frigate, or its prop)
 *   Y.jobOf(ship)  Y.docked(ship)  Y.damaged(ship)  Y.summary()
 *   Y.spots                                 the place's frame: { captain, master, guest, browFoot, browTop, gate, berth, stairs, camera }
 *   Y.men                                   the master, the shipwrights, the captains: { p, yaw, pose, look } (the yard's frame: drawn)
 *
 * Everything in the yard's frame (world/gen/port/docksLayout.js: x along the quay, z across it, y up from the
 * sea); a man aboard is kept in the ship's frame (m.q) and put into the yard's each step (she
 * moves a little at her moorings). Cheap: a dozen men, each a plan of steps along a few points.
 */
// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'yard.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const YARD = tuned('frigate#frigate', {}, { group: 'yard' });

/** The hull on the stocks, how fast it gets on (s at the yard's pace 1): a frame up; all its planking; down the ways; afloat before she is towed off and a new keel laid. */
export const SLIP = { frame: 45, planking: 1200, launch: 25, afloat: 90 };

const TOOLS = ['adze', 'mallet', 'saw', 'plane', 'tarBrush', 'mallet', 'adze', 'mallet'];
const SHIRTS = [[0.82, 0.78, 0.68], [0.6, 0.58, 0.5], [0.72, 0.66, 0.52], [0.5, 0.56, 0.6], [0.78, 0.74, 0.66]];
const APRON = [0.36, 0.24, 0.14];

// ------------------------------------------------------------------ vectors

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const madd = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hdist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const flat = (a) => {
  const l = Math.hypot(a[0], a[2]);
  return l > 1e-6 ? [a[0] / l, 0, a[2] / l] : [1, 0, 0];
};
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (f) => Math.atan2(f[0], f[2]);
/** A point in a man's own frame (x his left, y up, z forward) from his feet at p facing f. */
const local = (p, f, x, y, z) => [p[0] + f[2] * x + f[0] * z, p[1] + y, p[2] - f[0] * x + f[2] * z];
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const rng = (seed) => mulberry32(seed >>> 0 || 1);

// ------------------------------------------------------------------ poses (in the man's frame: m.q, m.f)

const stand = (clip = CLIP.stand) => (m, u) => ({ kind: 'stand', clip, u });
/** What he carries as he walks: his tool at his side, a plank or a roll of canvas on his shoulder. */
function carried(m) {
  const out = [];
  const p = m.q, f = m.f;
  if (m.tool && !m.stowed) {
    const a = local(p, f, -0.27, 0.86, 0.12);
    out.push({ kind: m.tool, a, b: local(p, f, -0.27, 0.86 - (m.tool === 'saw' ? -0.1 : 0.5), m.tool === 'saw' ? 1.1 : 0.3) });
  }
  if (m.carry === 'plank') out.push({ kind: 'plank', a: local(p, f, -0.2, 1.5, -1.2), b: local(p, f, -0.2, 1.56, 1.3) });
  if (m.carry === 'canvas') out.push({ kind: 'canvas', a: local(p, f, -0.2, 1.52, -0.7), b: local(p, f, -0.2, 1.56, 0.8) });
  if (m.role === 'captain') out.push(...papers(m, false).props);
  return out;
}
/**
 * The captain's papers (the ship's list, her passengers' names): held up before him in both hands
 * at their sides, tilted to his eyes, his head bowed to read them (pitch: render/frigateCrew.js
 * setLook); or in his left hand by its edge (the right free to point, or as he walks). The prop is
 * on his hands' bones when his full figure is drawn (hand: 'both' | 'L'); at `at` when it is not.
 */
const papers = (m, both = true) => {
  const at = local(m.q, m.f, both ? 0 : 0.07, 1.14, 0.31);
  const L = local(m.q, m.f, both ? 0.105 : 0.16, 1.13, 0.3);
  const R = both ? local(m.q, m.f, -0.105, 1.13, 0.3) : null;
  return { hand: L, hands: { L, R }, pitch: both ? -0.32 : 0, props: [{ kind: 'papers', at, hand: both ? 'both' : 'L', tilt: both ? 0.95 : 0.55 }] };
};
/** The captain's stance at the brow or by a repair: reading his papers (speaking, m.speaking: as talking has him). */
const reading = (q, u) => {
  if (q.speaking) return talking(() => true)(q, u);
  const P = papers(q);
  return { kind: 'stand', clip: CLIP.stand, u, hands: P.hands, pitch: P.pitch, props: P.props };
};
/** A two-handed swing down onto a point (an adze between the feet, a maul): up over the shoulder, down. */
const swing = (on, tool, len = 1.6) => (m, u) => {
  const f = m.f;
  const up = u < 0.55 ? Math.sin((u / 0.55) * Math.PI * 0.5) : Math.max(0, 1 - (u - 0.55) / 0.12);
  const head = [on[0] + (local(m.q, f, -0.15, 1.9, -0.25)[0] - on[0]) * up, on[1] + 0.04 + (m.q[1] + 1.9 - on[1]) * up, on[2] + (local(m.q, f, -0.15, 1.9, -0.25)[2] - on[2]) * up];
  const g0 = local(m.q, f, -0.05, 0.95, 0.28), g1 = local(m.q, f, -0.08, 1.55, 0.05);
  const grip = [g0[0] + (g1[0] - g0[0]) * up, g0[1] + (g1[1] - g0[1]) * up, g0[2] + (g1[2] - g0[2]) * up];
  return { kind: 'work', clip: CLIP.stand, u, lean: 0.2 + (1 - up) * 0.3, hands: { R: grip, L: madd(grip, norm(sub(head, grip)), -0.24) }, props: [{ kind: tool, a: grip, b: head }], standIn: { lean: 0.3 }, len };
};
/** Caulking: the iron held to the seam, the mallet's short blows on it. */
const caulk = (on) => (m, u) => {
  const f = m.f;
  const beat = Math.abs(Math.sin(u * Math.PI * 3));
  const iron = on;
  const hL = madd(iron, f, -0.14);
  const hR = add(madd(iron, f, -0.3 - 0.22 * beat), [f[2] * -0.12, 0.06 + 0.1 * beat, f[0] * 0.12]);
  return { kind: 'work', clip: CLIP.stand, u, lean: 0.22, hands: { L: hL, R: hR }, props: [{ kind: 'iron', a: hL, b: iron }, { kind: 'mallet', a: hR, b: madd(hR, f, 0.16) }], standIn: { lean: 0.2 } };
};
/** The pit saw: the top sawyer on the log, the pitman under it, the blade up and down between them. */
const sawing = (top) => (m, u) => {
  const f = m.f;
  const s = Math.sin(u * Math.PI * 2) * 0.32;
  const blade = madd(m.q, f, 0.5);
  if (top) {
    const h = [blade[0], m.q[1] + 0.55 + s, blade[2]];
    return { kind: 'work', clip: CLIP.stand, u, lean: 0.55 - s * 0.4, hands: { L: add(h, [f[2] * 0.12, 0, -f[0] * 0.12]), R: add(h, [-f[2] * 0.12, 0, f[0] * 0.12]) }, props: [{ kind: 'saw', a: h, b: [h[0], h[1] - 2.1, h[2]] }], standIn: { lean: 0.5 } };
  }
  const h = [blade[0], m.q[1] + 1.55 + s, blade[2]];
  return { kind: 'work', clip: CLIP.stand, u, lean: -0.05, hands: { L: add(h, [f[2] * 0.12, 0, -f[0] * 0.12]), R: add(h, [-f[2] * 0.12, 0, f[0] * 0.12]) }, standIn: {} };
};
const planing = (on) => (m, u) => {
  const f = m.f;
  const s = Math.sin(u * Math.PI * 2) * 0.28;
  const c = madd(on, f, s - 0.15);
  return { kind: 'work', clip: CLIP.stand, u, lean: 0.3 + s * 0.3, hands: { R: madd(c, f, -0.12), L: madd(c, f, 0.14) }, props: [{ kind: 'plane', at: c }], standIn: { lean: 0.3 } };
};
/** Stirring the pitch, or paying a seam with the tar brush: the brush's head on (or round) a point. */
const tarring = (on, r = 0.14) => (m, u) => {
  const f = m.f;
  const a = u * Math.PI * 2;
  const head = [on[0] + Math.cos(a) * r, on[1] + (r < 0.1 ? Math.sin(a) * 0.3 : 0), on[2] + Math.sin(a) * r];
  const grip = add(madd(head, f, -0.55), [0, 0.5, 0]);
  return { kind: 'work', clip: CLIP.stand, u, lean: 0.25, hands: { R: grip, L: madd(grip, norm(sub(head, grip)), 0.3) }, props: [{ kind: 'tarBrush', a: grip, b: head }], standIn: { lean: 0.25 } };
};
const tending = (on) => (m, u) => ({ kind: 'work', clip: CLIP.stand, u, lean: 0.18, hands: { R: add(on, [0, 0.05 * Math.sin(u * 6.28), 0]), L: null }, standIn: { lean: 0.15 } });
/** The pump's brake: up and down, both hands. */
const pumping = (ph = 0) => (m, u) => {
  const f = m.f;
  const s = Math.sin((u + ph) * Math.PI * 2);
  const h = local(m.q, f, 0, 1.05 + 0.3 * s, 0.42);
  return { kind: 'work', clip: CLIP.stand, u, lean: 0.25 - 0.2 * s, hands: { L: add(h, [f[2] * 0.14, 0, -f[0] * 0.14]), R: add(h, [-f[2] * 0.14, 0, f[0] * 0.14]) }, props: [{ kind: 'brake', a: h, b: madd(h, f, 1.1) }], standIn: { lean: 0.3 } };
};
/** Hauling on a fall (the sheers' tackle, a sail going aloft): hand over hand, the line up to its block. */
const hauling = (block) => (m, u) => ({ kind: 'haul', clip: CLIP.haul, u, line: { from: block, through: local(m.q, m.f, 0, 1.15, 0.5) }, standIn: { lean: -0.3 } });
/** Splicing: down on a knee over the line, the fid worked through its strands. */
const splicing = () => (m, u) => {
  const f = m.f, p = m.q;
  const a = u * Math.PI * 2;
  const c = local(p, f, 0, 0.5, 0.42);
  return {
    kind: 'work', clip: CLIP.coil, u,
    hips: local(p, f, 0, 0.62, -0.18), torso: norm([f[0] * 0.7, 0.7, f[2] * 0.7]),
    hands: { R: [c[0] + Math.cos(a) * 0.06, c[1] + Math.sin(a) * 0.06, c[2]], L: local(p, f, 0.14, 0.5, 0.4) },
    feet: { L: local(p, f, 0.16, 0.1, 0.12), R: local(p, f, -0.16, 0.1, -0.05) },
    props: [{ kind: 'coil', at: local(p, f, 0, 0.03, 0.5) }], standIn: { lean: 0.6 },
  };
};
/** Seated in the launch. */
const seated = () => (m) => ({ kind: 'boat', clip: CLIP.coil, u: 0, hips: [m.q[0], m.q[1] + 0.5, m.q[2]], torso: [0, 1, 0], standIn: { sit: 1 }, props: m.role === 'captain' ? [{ kind: 'papers', at: local(m.q, m.f, 0.02, 0.66, 0.26), tilt: 0.25 }] : [] });
const talking = (lead) => (m, u) => {
  // (the captain: his papers in his left hand as he speaks, the right out; in both as he listens)
  const speaks = lead();
  const P = m.role === 'captain' ? papers(m, !speaks) : null;
  const g = speaks ? 0.08 * Math.sin(u * Math.PI * 4) : 0;
  return { kind: 'stand', clip: CLIP.stand, u, hands: { L: P?.hands.L ?? null, R: speaks ? local(m.q, m.f, -0.22, 1.18 + g, 0.34) : P?.hands.R ?? null }, pitch: P?.pitch, props: P?.props ?? [] };
};

const WORK = {
  adze: (S) => ({ pose: swing(S.on, 'adze'), len: 1.7 }),
  mallet: (S) => ({ pose: swing(S.on, 'maul'), len: 1.5 }),
  caulk: (S) => ({ pose: caulk(S.on), len: 1.6 }),
  sawTop: () => ({ pose: sawing(true), len: 1.5 }),
  sawPit: () => ({ pose: sawing(false), len: 1.5 }),
  plane: (S) => ({ pose: planing(S.on), len: 1.4 }),
  tar: (S) => ({ pose: tarring(S.on), len: 2.6 }),
  steam: (S) => ({ pose: tending(S.on), len: 3 }),
};

// ------------------------------------------------------------------ the yard

export class Shipyard {
  /** pr: its prop ({ p, heading, params: { layout, builders, pace, auto, seed } }), in sim.world's frame. */
  constructor(sim, pr = {}) {
    this.sim = sim;
    this.pr = pr;
    const P = pr.params ?? {};
    this.Lo = P.layout ?? docksLayout(P);
    this.origin = (pr.p ?? [0, 0, 0]).slice();
    this.heading = pr.heading ?? 0;
    this.c = Math.cos(this.heading);
    this.s = Math.sin(this.heading);
    this.pace = P.pace ?? 1;
    this.auto = P.auto !== false;
    this.rand = rng((P.seed ?? 1) * 7919 + 13);
    this.t = 0;
    this.scanT = 0;
    this.men = [];
    this.jobs = [];
    this.done = [];
    this.captains = new Map();
    this.watch = new Map(); // ship → { t: s she has lain still, damaged }
    this.cost = { step: 0, avg: 0, max: 0 };
    this.log = [];
    this.buildNav();
    const Lo = this.Lo;
    this.cart = { p: [Lo.cart.home[0], Lo.level, Lo.cart.home[1]], yaw: Lo.cart.home[2], load: null, by: null };
    this.launch = { p: this.launchAt('quay'), yaw: 0, state: 'quay', F: null, riders: [], t: 0 };
    // the hull on the stocks: framed and her first strakes on (as the docks are drawn at rest); planked up, launched, a new one begun (stepBuild)
    this.build = { stage: 'planking', frames: Lo.frames.length, planks: 0.2, slide: 0, t: 0, n: 1 };
    // the master and his men
    const n = Math.max(2, Math.min(14, Math.round(P.builders ?? 8)));
    this.master = this.makeMan('master', 0);
    this.master.q = Lo.master.at.slice();
    this.master.f = Lo.master.face.slice();
    for (let k = 0; k < n; k++) {
      const m = this.makeMan('shipwright', k + 1);
      m.station = Lo.stations[k % Lo.stations.length];
      // (more men than stations: the rest beside them, a pace off)
      const off = Math.floor(k / Lo.stations.length);
      m.q = add(m.station.at, [off * 0.9, 0, 0]);
      m.f = [m.station.face[0], 0, m.station.face[2]];
      m.spare = off > 0;
      m.tool = TOOLS[k % TOOLS.length];
      m.stowed = true;
    }
    for (const m of this.men) this.place(m);
    const w = (p) => this.toWorld(p);
    this.spots = {
      captain: w(Lo.captain.at), captainFacing: this.dirToWorld(Lo.captain.face), master: w(Lo.master.at), guest: w(Lo.master.guest),
      browFoot: w(Lo.brow.foot), browTop: w(Lo.brow.top), gate: w(this.node('gate').p), berth: w([Lo.berth.x, 0, Lo.berth.z]),
      stairs: w(this.node('Q0').p), slip: w([Lo.slip.x0 + 11, Lo.level, Lo.slip.z]),
      // (a camera on the quay looking at a ship alongside: the movie's opening)
      camera: w([Lo.berth.x + 18, Lo.level + 1.7, -2.3]), cameraTarget: w([Lo.berth.x - 2, 9, Lo.berth.z]),
    };
  }

  // ---------------------------------------------------------------- frames

  toWorld(l) {
    const { c, s, origin: O } = this;
    return [O[0] + c * l[0] + s * l[2], O[1] + l[1], O[2] - s * l[0] + c * l[2]];
  }
  fromWorld(p) {
    const { c, s, origin: O } = this;
    const dx = p[0] - O[0], dz = p[2] - O[2];
    return [c * dx - s * dz, p[1] - O[1], s * dx + c * dz];
  }
  dirToWorld(d) {
    const { c, s } = this;
    return [c * d[0] + s * d[2], d[1], -s * d[0] + c * d[2]];
  }
  /** A ship's point (her frame) in the yard's. */
  fromShip(F, q) {
    return this.fromWorld(F.ship.toWorld(q));
  }
  toShip(F, p) {
    return F.ship.toShip(this.toWorld(p));
  }

  // ---------------------------------------------------------------- its ways

  buildNav() {
    const N = this.Lo.nodes;
    const n = N.length;
    const ix = new Map(N.map((q, k) => [q.id, k]));
    const D = new Float64Array(n * n).fill(Infinity);
    const next = new Int32Array(n * n).fill(-1);
    for (let i = 0; i < n; i++) (D[i * n + i] = 0), (next[i * n + i] = i);
    for (const [a, b] of this.Lo.links) {
      const i = ix.get(a), j = ix.get(b);
      D[i * n + j] = D[j * n + i] = dist(N[i].p, N[j].p);
      next[i * n + j] = j;
      next[j * n + i] = i;
    }
    for (let k = 0; k < n; k++)
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const d = D[i * n + k] + D[k * n + j];
          if (d < D[i * n + j]) (D[i * n + j] = d), (next[i * n + j] = next[i * n + k]);
        }
    this.nav = { N, n, ix, D, next };
  }
  node(id) {
    return this.nav.N[this.nav.ix.get(id)];
  }
  nearest(p) {
    const { N } = this.nav;
    let best = 0, bd = Infinity;
    for (let i = 0; i < N.length; i++) {
      const d = hdist(N[i].p, p);
      if (d < bd) (bd = d), (best = i);
    }
    return best;
  }
  /** The way from a point of the yard to another (its frame): the points to walk through, the last the goal. */
  route(from, to) {
    const { N, n, next } = this.nav;
    if (hdist(from, to) < 2.5) return [to.slice()];
    const a = this.nearest(from), b = this.nearest(to);
    const out = [];
    const path = [a];
    for (let i = a; i !== b && path.length <= n; ) (i = next[i * n + b]), path.push(i);
    // (not back to a node behind him, nor on to one past the goal)
    if (path.length > 1 && hdist(from, N[path[1]].p) < hdist(N[path[0]].p, N[path[1]].p)) path.shift();
    if (path.length > 1 && hdist(to, N[path[path.length - 2]].p) < hdist(N[path[path.length - 1]].p, N[path[path.length - 2]].p)) path.pop();
    for (const i of path) out.push(N[i].p.slice());
    out.push(to.slice());
    return out;
  }

  // ---------------------------------------------------------------- its people

  makeMan(role, k) {
    const R = this.rand;
    const pick = (a) => a[Math.floor(R() * a.length)];
    const captain = role === 'captain', master = role === 'master';
    const m = {
      id: 9000 + this.men.length + (this.pr.owner ?? 0) * 40, k, role,
      name: master ? 'the master shipwright' : captain ? 'the captain' : `shipwright ${k}`,
      look: captain
        ? { shirt: [0.1, 0.13, 0.3], stripe: null, breeches: [0.88, 0.86, 0.8], kerchief: [0.92, 0.9, 0.86], hat: 'cocked', coat: [0.1, 0.13, 0.3], facings: [0.78, 0.62, 0.2], skin: pick(['light', 'medium', 'tan']), hair: 'ponytail', hairColour: '#3b2a1a', barefoot: false, height: 1.0 }
        : {
            shirt: master ? [0.3, 0.26, 0.2] : pick(SHIRTS), stripe: null, breeches: master ? [0.2, 0.18, 0.16] : pick([[0.42, 0.34, 0.24], [0.3, 0.28, 0.26], [0.5, 0.44, 0.34]]),
            kerchief: pick([[0.5, 0.12, 0.1], [0.2, 0.25, 0.4], [0.6, 0.5, 0.3]]), hat: master ? 'tarred' : pick(['none', 'knit', 'knit', 'none', 'tarred']), cap: [0.36, 0.3, 0.2],
            apron: master ? null : APRON, coat: master ? [0.3, 0.26, 0.2] : null,
            skin: pick(['light', 'medium', 'tan', 'medium', 'dark']), hair: pick(['short', 'beard', 'short', 'ponytail']), hairColour: pick(['#2a1c12', '#3b2a1a', '#6b4a2a', '#8a8078']),
            barefoot: false, height: 0.95 + R() * 0.09,
          },
      q: [0, this.Lo.level, 0], f: [1, 0, 0], p: [0, 0, 0], yaw: 0, on: null,
      plan: [], cur: null, job: null, task: null, tool: null, stowed: false, carry: null,
      pose: { kind: 'stand', clip: 'idle' },
    };
    this.men.push(m);
    return m;
  }

  /** A ship's captain (made when she is first seen): on the quay at the foot of her brow, or aboard. */
  captainOf(F, where = null) {
    let m = this.captains.get(F);
    if (m) return m;
    m = this.makeMan('captain', this.captains.size);
    m.ship = F;
    this.captains.set(F, m);
    const brow = this.access(F) === 'brow';
    where ??= brow ? 'quay' : 'aboard';
    if (where === 'quay' && brow) {
      m.q = this.Lo.captain.at.slice();
      m.f = this.Lo.captain.face.slice();
    } else this.putAboard(m, F, QUARTERDECK);
    this.place(m);
    return m;
  }
  putAboard(m, F, q) {
    m.on = F;
    m.q = q.slice();
    m.f = [1, 0, 0];
  }

  /** Where a man is drawn: the yard's frame from his own (a ship's when he is aboard her). */
  place(m) {
    if (m.on) {
      const s = m.on.ship;
      const a = s.toWorld(m.q);
      const b = s.toWorld(add(m.q, m.f));
      m.p = this.fromWorld(a);
      const d = this.fromWorld(b);
      m.yaw = Math.atan2(d[0] - m.p[0], d[2] - m.p[2]);
    } else {
      m.p = m.q;
      m.yaw = yawOf(m.f);
    }
    if (m.pose) {
      // (what his hands are on, what he holds: from her frame into the yard's)
      if (m.on && !m.pose.mapped) mapPose(m.pose, (q) => this.fromShip(m.on, q), (d) => this.fromWorld(add(this.toWorld([0, 0, 0]), dirOut(m.on.ship, d))));
      if (m.on) m.pose.mapped = true;
      m.pose.yaw = m.yaw;
    }
  }

  // ---------------------------------------------------------------- ships

  shipOf(x) {
    if (!x) return null;
    if (x.ship && x.pr) return x;
    return (this.sim.world.frigates ?? []).find((F) => F.ship === x || F.pr === x || F.pr?.ship === x) ?? null;
  }
  /** How the yard reaches her: 'brow' (alongside the quay), 'boat' (lying still within reach), or null. */
  access(F) {
    if (!F?.ship || F.wreck || !(this.sim.world.frigates ?? []).includes(F)) return null;
    const s = F.ship;
    const q = this.fromWorld(s.toWorld([0, 0, 0]));
    const B = this.Lo.berth;
    const d = Math.hypot(q[0] - B.x, q[2] - B.z);
    const sp = Math.hypot(s.body.vx, s.body.vz);
    if (sp > 0.6) return null;
    const yaw = wrap(s.body.yaw - this.heading - B.yaw);
    if (d < 3 && Math.abs(yaw) < 0.2 && (F.mode === 'berth' || s.hold)) return 'brow';
    if (F.mode === 'warping') return null;
    const held = !!s.hold || Object.values(s.anchors ?? {}).some((a) => a.state === 'bottom');
    return held && d < YARD.reach && sp < 0.35 ? 'boat' : null;
  }
  /** The quay's berth in the world: { x, z, yaw } (a ship's midships alongside), and its anchorage off it [x, z] (where she is warped in from). */
  quayBerth() {
    const B = this.Lo.berth;
    const b = this.toWorld([B.x, 0, B.z]);
    const a = this.toWorld([B.x, 0, B.z + YARD.anchorage]);
    return { x: b[0], z: b[2], yaw: this.heading + (B.yaw ?? 0), anchorage: [a[0], a[2]] };
  }
  /** An order: bring a ship in to the quay by herself (src/vehicles/ship/frigateWorld.js toQuay: sailed to the anchorage, anchored, warped in). */
  bringIn(x) {
    const F = this.shipOf(x);
    return F ? toQuay(this.sim, F, this) : { ok: false, reason: 'no such ship' };
  }
  docked(x) {
    return !!this.access(this.shipOf(x));
  }
  /** What she needs (null: sound): { holes, water, masts: [ids lost], fish: [ids struck], sails, lines, hull }. */
  needs(x) {
    const F = this.shipOf(x);
    if (!F) return null;
    const S = damageState(F);
    const lost = Object.keys(S.masts).filter((id) => S.masts[id].lost);
    const fish = Object.keys(S.masts).filter((id) => !S.masts[id].lost && S.masts[id].hits > 0);
    const torn = Object.entries(S.sails).reduce((a, [id, v]) => (F.ship.sails[id]?.lost ? a : Math.max(a, v)), 0);
    // (voxels: her timbers shot away, the holes in her planking as built: src/vehicles/ship/frigateWorld.js refillHoles)
    const N = { holes: S.holes, water: S.water > 0.5 ? S.water : 0, masts: lost, fish, sails: torn > 0.004 ? torn : 0, lines: S.lines, hull: S.hull < 0.999 ? 1 - S.hull : 0, sunk: S.sunk, voxels: F.pattern ? missingVoxels(F) : 0 };
    return N.holes || N.voxels || N.water || lost.length || fish.length || N.sails || N.lines || N.hull ? N : null;
  }
  damaged(x) {
    return !!this.needs(x);
  }
  jobOf(x) {
    const F = this.shipOf(x);
    return this.jobs.find((J) => J.F === F) ?? null;
  }

  // ---------------------------------------------------------------- a repair

  /**
   * Take a ship in hand (a director's order; the yard does it by itself for a damaged ship lying
   * at the quay). o.pace: how quick (× the yard's); o.captain: 'aboard' | 'quay' (where he starts
   * from, if he is not about yet). Returns the job, or { ok: false, reason }.
   */
  repair(x, o = {}) {
    const F = this.shipOf(x);
    if (!F) return { ok: false, reason: 'no such ship' };
    const had = this.jobOf(F);
    if (had) return had;
    const access = this.access(F);
    if (!access) return { ok: false, reason: F.wreck ? 'she is a wreck' : 'she is not at the quay, nor lying still near it' };
    if (this.jobs.length) return { ok: false, reason: 'the yard has a ship in hand' };
    const needs = this.needs(F);
    if (!needs) return { ok: false, reason: 'she is sound' };
    if (F.battle) return { ok: false, reason: 'she is in a fight' };
    const cap = this.captainOf(F, o.captain ?? null);
    const J = { ok: true, F, access, state: 'report', t: 0, pace: (o.pace ?? 1) * this.pace, needs, tasks: [], stages: [], sheers: null, gang: [], log: [], talk: null, started: this.sim.world.time ?? 0, finished: null, eta: this.eta(needs, (o.pace ?? 1) * this.pace) };
    this.jobs.push(J);
    F.shipyard = this;
    F.repairing = J;
    this.say(J, `the ${nameOf(F)}'s captain goes ashore for the shipwrights`);
    // her captain: down the brow (or in the launch) and up the yard to the master
    cap.job = J;
    cap.plan = [...this.ashore(cap, F, access), ...this.walk(cap, this.Lo.master.guest, access === 'boat' ? this.node('Q0').p : cap.on ? this.Lo.brow.foot : cap.q), { k: 'do', fn: () => this.beginTalk(J) }];
    cap.cur = null;
    return J;
  }

  /** A rough time for it (s), as the master tells the captain. */
  eta(N, pace = 1) {
    const holes = N.holes * YARD.hole * (N.holes > 3 ? 0.5 : 1);
    const pump = N.water / Math.max(YARD.pump, N.water / 200);
    const t = Math.max(holes, pump) + N.masts.length * (YARD.rig + YARD.sway) + N.fish.length * YARD.fish + (N.sails ? N.sails * YARD.sails : 0) + (N.lines * YARD.splice) / 2 + N.hull / (YARD.caulk * 4);
    return (t + 120) / pace;
  }

  say(J, text, who = null) {
    const w = this.sim.world;
    const e = { t: this.t, who, text };
    J?.log.push(e);
    this.log.push(e);
    if (this.log.length > 60) this.log.shift();
    w.events?.push({ type: 'shipyard', time: w.time ?? 0, pos: this.toWorld(who === 'captain' || who === 'master' ? this.Lo.master.at : [this.Lo.berth.x, 2, 0]), name: who ? `${who === 'master' ? 'The master shipwright' : 'The captain'}: ${text}` : `shipyard: ${text}` });
  }

  /** The captain's talk with the master: its lines (and the same as a conversation of the dialogue system). */
  beginTalk(J) {
    const N = this.needs(J.F) ?? J.needs;
    const what = [];
    if (N.holes) what.push(`${N.holes} shot hole${N.holes > 1 ? 's' : ''} at the waterline`);
    if (N.voxels && !N.holes) what.push('her planking shot through');
    if (N.water > 5) what.push(`${Math.round(N.water)} tons of water in the well`);
    for (const id of N.masts) what.push(`the ${id} mast gone by the board`);
    if (N.fish.length) what.push(`the ${N.fish.join(' and ')} mast wounded`);
    if (N.sails > 0.05) what.push('her canvas in rags');
    if (N.lines) what.push(`${N.lines} lines shot away`);
    if (!what.length || N.hull > 0.05) what.push('her seams started');
    const list = what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what[what.length - 1]}` : what[0];
    const mins = Math.max(1, Math.round(J.eta / 60));
    const lines = [
      { who: 'captain', text: `Master shipwright! The ${nameOf(J.F)} is in and she is hurt: ${list}.` },
      { who: 'master', text: `I saw her come in, Captain. ${N.masts.length ? 'We have a spar on the stack that will serve, and the sheers to step it.' : N.holes ? 'Plank, oakum and pitch we have; the stage goes over her side first.' : 'Nothing my men have not mended before.'}` },
      { who: 'captain', text: 'How long before she can sail?' },
      { who: 'master', text: `Give me ${mins > 1 ? `${mins} minutes` : 'a minute or two'} and ${this.gangSize()} men. Lads! Tools and timber, down to the quay.` },
      { who: 'captain', text: 'Then have at her. I shall be at the brow.' },
    ];
    // (the dialogue system's format: a chain of lines, each going on to the next)
    const C = newConversation(`The ${nameOf(J.F)} at the shipyard`, 'the master shipwright', { id: `shipyard-${J.started}`, text: lines[0].text });
    C.nodes[0].who = 'narrator';
    C.nodes[0].speaker = lines[0].who;
    let prev = C.nodes[0];
    for (const ln of lines.slice(1)) {
      const nd = addLine(C, { id: `${C.id}-${C.nodes.length}`, who: ln.who === 'master' ? 'agent' : 'narrator', text: ln.text });
      nd.speaker = ln.who;
      prev.next = nd.id;
      prev = nd;
    }
    J.talk = { lines, i: -1, t: 0, conversation: C };
    J.state = 'talk';
    const cap = this.captains.get(J.F), M = this.master;
    const face = flat(sub(M.q, cap.q));
    cap.f = face;
    cap.plan = [{ k: 'act', until: () => J.state !== 'talk', pose: talking(() => J.talk.lines[J.talk.i]?.who === 'captain'), len: 3 }];
    cap.cur = null;
    M.job = J;
    M.plan = [{ k: 'act', face: [-face[0], 0, -face[2]], until: () => J.state !== 'talk', pose: talking(() => J.talk.lines[J.talk.i]?.who === 'master'), len: 3 }];
    M.cur = null;
  }
  gangSize() {
    return this.men.filter((m) => m.role === 'shipwright').length;
  }

  /** The steps that take a man from where he is off the ship onto the quay (the brow, or the launch). */
  ashore(m, F, access) {
    if (m.on !== F) return [];
    const out = [...this.aboard(m, F, ENTRY_TOP)];
    if (access === 'brow') out.push({ k: 'go', frame: null, pts: [this.Lo.brow.top.slice(), this.Lo.brow.foot.slice()], speed: YARD.brow, kind: 'brow' });
    else out.push({ k: 'go', frame: F, pts: [ENTRY_RAIL.slice()], speed: YARD.walk, kind: 'walk' }, { k: 'go', frame: F, pts: [ENTRY_FOOT.slice()], speed: YARD.ladder, kind: 'climb', ladder: ENTRY_LADDER }, { k: 'ferry', F, dir: 'back' });
    return out;
  }
  /** From the yard onto her deck at the head of the brow (or up her side from the launch). from: where he starts in the yard. */
  board(m, F, access, from = null) {
    if (m.on === F) return [];
    const at = from ?? m.q;
    if (access === 'brow') return [...this.walk(m, this.Lo.brow.foot, at), { k: 'go', frame: null, pts: [this.Lo.brow.top.slice()], speed: YARD.brow, kind: 'brow' }, { k: 'go', frame: F, pts: [ENTRY_TOP.slice()], speed: YARD.walk, kind: 'walk' }];
    return [...this.walk(m, this.node('Q0').p, at), { k: 'ferry', F, dir: 'out' }, { k: 'go', frame: F, pts: [ENTRY_RAIL.slice()], speed: YARD.ladder, kind: 'climb', ladder: ENTRY_LADDER }, { k: 'go', frame: F, pts: [ENTRY_TOP.slice()], speed: YARD.walk, kind: 'walk' }];
  }
  /** A walk about the yard to a point (from where he is, or from `from`). */
  walk(m, to, from = null) {
    return [{ k: 'go', frame: null, pts: this.route(from ?? m.q, to), speed: m.carry ? YARD.carry : YARD.walk, kind: 'walk' }];
  }
  /** About her decks (her frame) from where he is (or from her entry port) to q; by the ladders between the decks. */
  aboard(m, F, q, from = null) {
    const a = from ?? (m.on === F ? m.q : ENTRY_TOP);
    const out = [];
    for (const sg of crewNav(F.ship.L ?? frigateLayout()).route(a, q)) out.push({ k: 'go', frame: F, pts: [sg.b], speed: sg.kind === 'ladder' ? YARD.ladder : YARD.walk, kind: sg.kind });
    return out;
  }

  // ---------------------------------------------------------------- the step

  step(dt) {
    if (!(dt > 0)) return this;
    const t0 = now();
    this.t += dt;
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 1;
      this.scan();
    }
    for (const J of [...this.jobs]) this.stepJob(J, dt);
    this.stepLaunch(dt);
    this.stepBuild(dt);
    for (const m of this.men) {
      if (!m.job && !m.plan.length && !m.cur) this.idle(m);
      this.run(m, dt);
      this.place(m);
    }
    const c = now() - t0;
    this.cost.step = c;
    this.cost.avg += (c - this.cost.avg) * 0.05;
    this.cost.max = Math.max(this.cost.max * 0.999, c);
    return this;
  }

  /** Once a second: the ships about. A damaged one lying still at the quay is taken in hand; captains made, sent aboard for a fight. */
  scan() {
    const w = this.sim.world;
    // (the brow: taken up when the ship alongside leaves the quay, rigged again when one lies there)
    {
      const along = (w.frigates ?? []).some((F) => this.access(F) === 'brow');
      if (along) this.browShip = true;
      if (this.browShip && along !== (this.browUp !== false)) this.rigBrow(along);
    }
    for (const F of w.frigates ?? []) {
      const access = this.access(F);
      // (a ship first seen at the quay: her captain at the foot of the brow, his papers in his hand; hurt, he is still aboard)
      if (access === 'brow' && !this.captains.has(F)) this.captainOf(F, this.damaged(F) || F.battle ? 'aboard' : 'quay');
      // (alongside: before she makes sail she is warped off the quay to the anchorage, and home by it: src/vehicles/ship/frigateWorld.js)
      if (access === 'brow' && !F.anchorage && F.mode === 'berth') {
        const a = this.toWorld([this.Lo.berth.x, 0, this.Lo.berth.z + YARD.anchorage]);
        F.anchorage = { x: a[0], z: a[2] };
      }
      const cap = this.captains.get(F);
      // (in a fight, or away from the quay: her captain is aboard)
      if (cap && !cap.job && cap.on !== F && (F.battle || !access)) {
        if (access === 'brow' && !cap.plan.length && cap.cur?.k !== 'go') cap.plan = [...this.board(cap, F, 'brow'), ...this.aboard(cap, F, QUARTERDECK, ENTRY_TOP)];
        else if (!access) (cap.plan = []), (cap.cur = null), this.putAboard(cap, F, QUARTERDECK);
      }
      const W = this.watch.get(F) ?? { t: 0 };
      this.watch.set(F, W);
      const quiet = access && !F.battle && !F.struck && !F.abandoned && !F.demo && !damageOf(F).sunk;
      W.t = quiet && this.damaged(F) ? W.t + 1 : 0;
      if (this.auto && W.t >= YARD.settle && !this.jobs.length && !this.jobOf(F)) this.repair(F, { captain: 'aboard' });
    }
    // (a ship gone from the world: her captain with her)
    for (const [F, cap] of this.captains) if (!(w.frigates ?? []).includes(F) && !cap.job) (this.captains.delete(F), (this.men = this.men.filter((m) => m !== cap)));
  }

  idle(m) {
    const Lo = this.Lo;
    if (m.role === 'master') {
      if (hdist(m.q, Lo.master.at) > 0.3 || m.on) m.plan = this.walk(m, Lo.master.at);
      m.plan.push({ k: 'act', face: Lo.master.face, until: () => !!m.job, pose: stand(), len: 3 });
      return;
    }
    if (m.role === 'captain') {
      m.plan = [{ k: 'act', until: () => !!m.job || m.plan.length > 0, pose: reading, len: 4 }];
      return;
    }
    const S = m.station;
    const at = m.spare ? add(S.at, [0.9, 0, 0]) : S.at;
    m.stowed = true;
    m.carry = null;
    if (m.on || hdist(m.q, at) > 0.3 || Math.abs(m.q[1] - at[1]) > 0.05) m.plan = this.walk(m, at);
    const W = (m.spare ? WORK.caulk : WORK[S.work])({ ...S, on: S.on ?? local(at, S.face, 0, 1, 0.6) });
    // (now and then to the timber stack and back)
    const dur = 50 + this.rand() * 70;
    m.plan.push({ k: 'act', face: S.face, dur, until: () => !!m.job, pose: W.pose, len: W.len });
    if (S.work !== 'sawTop' && S.work !== 'sawPit') m.plan.push(...this.walk(m, Lo.store, at), { k: 'act', dur: 2.5, until: () => !!m.job, pose: stand(CLIP.pick), len: 1.5 });
  }

  /** A man's plan, a step at a time. */
  run(m, dt) {
    for (let guard = 0; guard < 6; guard++) {
      const st = m.cur ?? (m.cur = m.plan.shift() ?? null);
      if (!st) {
        m.pose = { kind: 'stand', clip: 'idle', props: carried(m) };
        return;
      }
      if (st.k === 'do') {
        m.cur = null;
        st.fn(m);
        continue;
      }
      if (st.k === 'go') {
        if (this.go(m, st, dt)) {
          m.cur = null;
          continue;
        }
        return;
      }
      if (st.k === 'ferry') {
        if (st.landed) {
          m.cur = null;
          continue;
        }
        m.pose = st.aboard ? seated()(m) : { kind: 'stand', clip: 'idle', props: carried(m) };
        return;
      }
      // act
      if (!st.init) {
        st.init = true;
        st.t = 0;
        if (st.face) m.f = flat(st.face);
        st.enter?.(m);
      }
      st.t += dt;
      if ((st.dur != null && st.t >= st.dur) || st.until?.()) {
        st.leave?.(m);
        m.cur = null;
        continue;
      }
      const len = st.len ?? 3;
      m.pose = st.pose(m, (st.t / len) % 1, st.t);
      return;
    }
  }

  /** Along a go step's points; true when there. A step in another frame than his own takes him into it. */
  go(m, st, dt) {
    if (!st.init) {
      st.init = true;
      st.i = 0;
      const F = st.frame ?? null;
      if (F !== m.on) {
        m.q = F ? this.toShip(F, m.p) : m.p.slice();
        m.on = F;
      }
      st.from = m.q.slice(); // (where this leg of it began: a ladder's other end)
    }
    let left = st.speed * dt;
    let dy = 0;
    while (st.i < st.pts.length) {
      const tg = st.pts[st.i];
      const d = dist(m.q, tg);
      if (d <= left + 1e-9) {
        if (d > 0.05) m.f = flat(sub(tg, m.q));
        m.q = tg.slice();
        left -= d;
        st.i++;
        st.from = tg.slice();
        continue;
      }
      const u = left / d;
      dy = tg[1] - m.q[1];
      if (hdist(m.q, tg) > 0.05) m.f = flat(sub(tg, m.q));
      m.q = [m.q[0] + (tg[0] - m.q[0]) * u, m.q[1] + (tg[1] - m.q[1]) * u, m.q[2] + (tg[2] - m.q[2]) * u];
      break;
    }
    // (about the yard: round the others and round you, not through them: giveWay)
    if (!m.on && st.kind === 'walk') this.giveWay(m, dt);
    if (st.cart) {
      const C = this.cart;
      C.p = madd(m.q, m.f, -1.5);
      C.yaw = yawOf(m.f);
    }
    const climb = st.kind === 'climb';
    m.pose = climb
      ? { kind: 'climb', clip: CLIP.climb, u: (this.t * 0.8) % 1, standIn: { climb: true } }
      : { kind: 'walk', clip: st.kind === 'ladder' ? (dy >= 0 ? 'stairsUp' : 'stairsDown') : 'walk', speed: st.speed, props: carried(m) };
    if ((climb || st.kind === 'ladder') && st.i < st.pts.length) this.onLadder(m, st);
    return st.i >= st.pts.length;
  }

  /**
   * His hands and feet on the ladder he is going up or down (AAA-23 stage 4; his frame, a ship's: place maps them into
   * the yard's): the ladder from where this leg began to where it goes (or the step's own: her entry's battens), his
   * hands on its rungs (a steep one) or its hand ropes (a companion ladder) by sim/handContacts.js ladderGrip, for the
   * drawing's hook (pose.touch: render/frigateCrew.js touchWorld, operator/handReach.js); a steep one's rungs under his
   * feet (ladderFeet: pose.feet, the figure's leg IK), and he faces it going down as going up.
   */
  onLadder(m, st) {
    const a = st.from, b = st.pts[st.i];
    if (!a || !b || Math.abs(b[1] - a[1]) < 0.3) return;
    const up = b[1] >= a[1];
    const Ld = st.ladder ?? { foot: up ? a : b, top: up ? b : a };
    if (st.kind === 'climb') {
      const fx = Ld.top[0] - Ld.foot[0], fz = Ld.top[2] - Ld.foot[2], r = Math.hypot(fx, fz);
      if (r > 0.05) m.f = [fx / r, 0, fz / r];
    }
    const fwd = [m.f[0], m.f[2]];
    m.pose.touch = ladderGrip(Ld, m.q, fwd);
    const feet = ladderFeet(Ld, m.q, fwd);
    if (feet) m.pose.feet = feet;
  }

  /**
   * A man walking about the yard keeps out of the others' way and yours (the walk-through: sim.ai.player):
   * someone in his way within ~1.8 m ahead (closer to his line than 0.7 m; you: 0.9) he steps aside
   * round, to the side of the line he is already on (dead ahead: to his right, as the other does
   * too); anyone too close at his side, they part. On the quay's apron he keeps off its edge.
   */
  giveWay(m, dt) {
    const R0 = 0.7, RP = 0.9, LOOK = 1.8;
    const obs = [];
    for (const o of this.men) if (o !== m && !o.on && o.cur?.k !== 'ferry' && Math.abs(o.q[1] - m.q[1]) < 1.2) obs.push([o.q, R0]);
    const pl = this.sim.ai?.player;
    if (pl?.p && !pl.dead) {
      const q = this.fromWorld(pl.p);
      if (Math.abs(q[1] - m.q[1]) < 1.5) obs.push([q, RP]);
    }
    if (!obs.length) return;
    const f = m.f;
    // (his right: f × up)
    const rx = -f[2], rz = f[0];
    let px = 0, pz = 0;
    for (const [q, R] of obs) {
      const dx = q[0] - m.q[0], dz = q[2] - m.q[2];
      const ahead = dx * f[0] + dz * f[2];
      const lat = dx * rx + dz * rz; // (+: on his right)
      const d = Math.hypot(dx, dz);
      if (ahead > 0 && ahead < LOOK && Math.abs(lat) < R) {
        // (in his way: round it, away from the side it is on; dead ahead, to his right)
        const side = Math.abs(lat) < 0.08 ? 1 : -Math.sign(lat);
        const k = ((R - Math.abs(lat)) / R) * (1 - ahead / (LOOK + 0.2));
        px += rx * side * k * 2;
        pz += rz * side * k * 2;
      }
      if (d < R && d > 1e-6) {
        const k = (R - d) / R;
        px -= (dx / d) * k;
        pz -= (dz / d) * k;
      }
    }
    const L = Math.hypot(px, pz);
    if (!L) return;
    const s = Math.min(L, 1) * YARD.walk * 0.9 * dt;
    m.q = [m.q[0] + (px / L) * s, m.q[1], m.q[2] + (pz / L) * s];
    if (m.q[1] >= this.Lo.level - 0.05 && m.q[1] < this.Lo.level + 0.3) m.q[2] = Math.min(m.q[2], -0.35);
    m.gaveWay = (m.gaveWay ?? 0) + 1;
  }

  // ---------------------------------------------------------------- the hull on the stocks

  /**
   * The hull on the stocks gets on (at the yard's pace; not while its men are away mending a ship):
   * frames  her frames go up one after another from the stern (SLIP.frame s each), on her keel;
   * planking her strakes from the keel up (SLIP.planking s for all);
   * launch  the shores knocked away, down the ways into the water (SLIP.launch s);
   * afloat  lying off the slip (SLIP.afloat s), then towed away, and a new keel laid: frames again.
   * Its voxels (world/gen/port/docksLayout.js: the keel and the frames) follow: a frame's are there once it is up,
   * none once she is launched, the keel's again with the next.
   */
  stepBuild(dt) {
    const b = this.build;
    const away = this.jobs.some((J) => J.state === 'muster' || J.state === 'work');
    const r = away ? 0 : dt * this.pace;
    const w = this.sim.world;
    const say = (name) => w.events?.push({ type: 'shipyard', time: w.time ?? 0, name: `shipyard: ${name}` });
    const N = this.Lo.frames.length;
    b.t += dt;
    if (b.stage === 'frames') {
      b.frames = Math.min(N, b.frames + r / SLIP.frame);
      if (b.frames >= N) (b.stage = 'planking'), (b.planks = 0), say(`hull no. ${b.n} framed: planking begins`);
    } else if (b.stage === 'planking') {
      b.planks = Math.min(1, b.planks + r / SLIP.planking);
      if (b.planks >= 1) (b.stage = 'launch'), (b.slide = 0), say(`hull no. ${b.n} planked: she is launched`);
    } else if (b.stage === 'launch') {
      b.slide = Math.min(1, b.slide + r / SLIP.launch);
      if (b.slide >= 1) (b.stage = 'afloat'), (b.t = 0), say(`hull no. ${b.n} afloat`);
    } else if (b.stage === 'afloat' && b.t > SLIP.afloat / Math.max(0.05, this.pace)) {
      b.n++;
      Object.assign(b, { stage: 'frames', frames: 0, planks: 0, slide: 0, t: 0 });
      say(`a new keel laid on the slip (hull no. ${b.n})`);
    }
    // (its voxels: the keel while she is on the slip, the frames that are up)
    const keel = b.stage !== 'launch' && b.stage !== 'afloat';
    const nf = keel ? Math.floor(b.frames) : 0;
    const key = `${keel}|${nf}`;
    if (b.vox !== key) {
      b.vox = key;
      this.slipVoxels(keel, nf);
    }
  }

  /** The slip's voxels (the keel on its blocks, the frames; the docks' own) as the hull on the stocks stands: the keel (on), the first nf frames. */
  slipVoxels(keel, nf) {
    const w = this.sim.world, own = this.pr.owner;
    if (!w?.mat || own == null) return;
    const Lo = this.Lo, S = Lo.slip, F = Lo.frames;
    if (!this._slip) {
      const cells = [], kind = [];
      const ps = [[S.x0 - 1.2, 0, S.z - S.half - 0.6], [S.x1 + 2.2, 0, S.z + S.half + 0.6], [S.x0 - 1.2, 0, S.z + S.half + 0.6], [S.x1 + 2.2, 0, S.z - S.half - 0.6]].map((p) => this.toWorld(p));
      const h = w.h;
      const lo = [0, 2].map((k) => Math.max(0, Math.floor(Math.min(...ps.map((p) => p[k])) / h)));
      const hi = [0, 2].map((k, j) => Math.min((j ? w.nz : w.nx) - 1, Math.ceil(Math.max(...ps.map((p) => p[k])) / h)));
      const y0 = Math.max(0, Math.floor((this.origin[1] + Lo.level) / h)), y1 = Math.min(w.ny - 1, Math.ceil((this.origin[1] + Lo.level + S.keel1 + S.depth + 1.2) / h));
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let z = lo[1]; z <= hi[1]; z++)
          for (let y = y0; y <= y1; y++) {
            const i = w.idx(x, y, z);
            if (!w.mat[i] || w.owner[i] !== own) continue;
            const l = this.fromWorld(w.center(x, y, z));
            if (l[0] < S.x0 - 1 || l[0] > S.x1 + 2 || Math.abs(l[2] - S.z) > S.half + 0.5) continue;
            // (the keel: along the middle, low; a frame: the nearest)
            let k = -1;
            if (!(Math.abs(l[2] - S.z) < 0.3 && l[1] < Lo.level + S.keel1 + 0.35)) {
              let bd = Infinity;
              F.forEach((f, j) => {
                const d = Math.abs(f.x - l[0]);
                if (d < bd) (bd = d), (k = j);
              });
            }
            cells.push(i);
            kind.push(k);
          }
      const keys = ['mat', 'dens', 'flags', 'fuel', 'moist', 'paint'];
      this._slip = { cells, kind, data: Object.fromEntries(keys.filter((k) => w[k]).map((k) => [k, Float64Array.from(cells, (i) => w[k][i])])), tint: Uint8Array.from(cells.flatMap((i) => [w.tint[i * 3], w.tint[i * 3 + 1], w.tint[i * 3 + 2]])) };
    }
    const T = this._slip;
    const amb = w.ambient ?? 15;
    let changed = 0;
    T.cells.forEach((i, j) => {
      const want = keel && (T.kind[j] < 0 || T.kind[j] < nf);
      if (want && !w.mat[i]) {
        for (const [k, d] of Object.entries(T.data)) w[k][i] = d[j];
        for (let c = 0; c < 3; c++) w.tint[i * 3 + c] = T.tint[j * 3 + c];
        w.owner[i] = own;
        w.temp[i] = amb;
        w.skin[i] = amb;
        w.char[i] = 0;
        changed++;
      } else if (!want && w.mat[i] && w.owner[i] === own) {
        w.clearVoxel(i);
        changed++;
      }
    });
    if (changed) {
      w.listDirty = true;
      w.structureDirty = true;
      w.geomVersion++;
    }
    return changed;
  }

  // ---------------------------------------------------------------- the brow's voxels

  /** The brow's voxels (its slab and the steps down inboard from her rail: the docks' own, world/gen/port/docksLayout.js), found once in the grid. */
  browCells() {
    if (this._brow) return this._brow;
    const w = this.sim.world, Lo = this.Lo, B = Lo.brow, own = this.pr.owner;
    const out = (this._brow = []);
    if (!w?.mat || own == null) return out;
    const A = B.foot, T = B.top;
    const hl = Math.hypot(T[0] - A[0], T[2] - A[2]);
    const ux = (T[0] - A[0]) / hl, uz = (T[2] - A[2]) / hl;
    const ps = [A, T, [T[0] + uz * 1.6, T[1], T[2] - ux * 1.6], [T[0] + ux * 1.6, T[1], T[2] + uz * 1.6]].map((p) => this.toWorld(p));
    const h = w.h;
    const lo = [0, 2].map((k) => Math.max(0, Math.floor((Math.min(...ps.map((p) => p[k])) - 1.5) / h)));
    const hi = [0, 2].map((k, j) => Math.min((j ? w.nz : w.nx) - 1, Math.ceil((Math.max(...ps.map((p) => p[k])) + 1.5) / h)));
    const y0 = Math.max(0, Math.floor((this.origin[1] + Lo.level - 0.1) / h)), y1 = Math.min(w.ny - 1, Math.ceil((this.origin[1] + T[1] + 0.4) / h));
    for (let x = lo[0]; x <= hi[0]; x++)
      for (let z = lo[1]; z <= hi[1]; z++)
        for (let y = y0; y <= y1; y++) {
          const i = w.idx(x, y, z);
          if (!w.mat[i] || w.owner[i] !== own) continue;
          const l = this.fromWorld(w.center(x, y, z));
          const s = (l[0] - A[0]) * ux + (l[2] - A[2]) * uz;
          const off = Math.abs(-(l[0] - A[0]) * uz + (l[2] - A[2]) * ux);
          if (s > -0.4 && s < hl + 0.4 && off < B.width / 2 + 0.4) out.push(i);
          else if (l[1] > B.deck - 0.1 && Math.abs(l[0] - T[0]) < B.width / 2 + 0.2 && l[2] > T[2] - 0.1 && l[2] < T[2] + 0.5 + B.steps * 0.25) out.push(i);
        }
    return out;
  }

  /** The brow rigged (on: its voxels put back as they were) or taken up (off: the ship alongside has left the quay). */
  rigBrow(on) {
    const w = this.sim.world;
    if (on === (this.browUp !== false)) return false;
    if (!on) {
      const cells = this.browCells();
      const keep = ['mat', 'dens', 'flags', 'fuel', 'moist', 'char', 'temp', 'skin', 'owner', 'paint'];
      this.browStash = { cells: Int32Array.from(cells), data: Object.fromEntries(keep.filter((k) => w[k]).map((k) => [k, Float64Array.from(cells, (i) => w[k][i])])), tint: Uint8Array.from(cells.flatMap((i) => [w.tint[i * 3], w.tint[i * 3 + 1], w.tint[i * 3 + 2]])) };
      for (const i of cells) w.clearVoxel(i);
    } else if (this.browStash) {
      const S = this.browStash;
      S.cells.forEach((i, j) => {
        if (w.mat[i]) return;
        for (const [k, d] of Object.entries(S.data)) w[k][i] = d[j];
        for (let c = 0; c < 3; c++) w.tint[i * 3 + c] = S.tint[j * 3 + c];
      });
      this.browStash = null;
      w.listDirty = true;
      w.structureDirty = true;
      w.geomVersion++;
    }
    this.browUp = on;
    w.events?.push({ type: 'shipyard', time: w.time ?? 0, name: on ? 'shipyard: the brow rigged to the ship alongside' : 'shipyard: the brow taken up (the ship has left the quay)' });
    return true;
  }

  // ---------------------------------------------------------------- the launch

  launchAt(where, F = null) {
    if (where === 'quay') return [this.Lo.stairs.x1 + 0.4, 0, 1.3];
    const q = this.fromShip(F, BOAT_AT);
    return [q[0], 0, q[2]];
  }
  /** The yard's launch between the quay's steps and a ship lying off: it takes the men waiting where it is, and goes for those waiting at the other end. */
  stepLaunch(dt) {
    const B = this.launch;
    const waiting = this.men.filter((m) => m.cur?.k === 'ferry' && !m.cur.aboard && !m.cur.landed);
    if (!waiting.length && !B.riders.length && B.state === 'quay') return;
    B.t += dt;
    const end = B.state === 'quay' ? 'out' : B.state === 'ship' ? 'back' : null;
    if (end) {
      for (const m of waiting) {
        if (m.cur.dir !== end || (end === 'back' && m.cur.F !== B.F) || B.riders.length >= YARD.boatSeats) continue;
        m.cur.aboard = true;
        m.cur.seat = B.riders.length;
        B.riders.push(m);
        if (end === 'out') B.F = m.cur.F;
        B.t = 0;
      }
      const others = waiting.filter((m) => !m.cur.aboard);
      if (B.riders.length && (B.t > YARD.boatWait || B.riders.length >= YARD.boatSeats)) B.state = end === 'out' ? 'going' : 'coming';
      else if (!B.riders.length && B.t > 1.5 && others.some((m) => m.cur.dir !== end)) {
        if (end === 'out') B.F = others.find((m) => m.cur.dir === 'back').cur.F;
        B.state = end === 'out' ? 'going' : 'coming';
      } else if (!B.riders.length && end === 'back' && !others.length && B.t > 8 && !this.men.some((m) => m.on === B.F && m.job)) B.state = 'coming';
    } else {
      const tg = B.state === 'going' ? this.launchAt('ship', B.F) : this.launchAt('quay');
      const d = hdist(B.p, tg);
      const st = YARD.boat * dt;
      if (d <= st) {
        B.p = tg;
        const out = B.state === 'going';
        B.state = out ? 'ship' : 'quay';
        B.t = 0;
        for (const m of B.riders) {
          m.cur.landed = true;
          if (out) (m.on = B.F), (m.q = ENTRY_FOOT.slice());
          else (m.on = null), (m.q = this.node('Q0').p.slice());
        }
        B.riders = [];
        if (!out) B.F = null;
      } else {
        B.yaw = Math.atan2(tg[0] - B.p[0], tg[2] - B.p[2]);
        B.p = [B.p[0] + ((tg[0] - B.p[0]) * st) / d, 0, B.p[2] + ((tg[2] - B.p[2]) * st) / d];
      }
    }
    // (riding: on its thwarts, two abreast)
    B.riders.forEach((m, k) => {
      m.on = null;
      const c = Math.cos(B.yaw), s = Math.sin(B.yaw);
      const lx = (k % 2 ? 0.4 : -0.4), lz = 1.2 - Math.floor(k / 2) * 0.8;
      m.q = [B.p[0] + c * lx + s * lz, 0.05, B.p[2] - s * lx + c * lz];
      m.f = [s, 0, c];
    });
  }

  // ---------------------------------------------------------------- a job

  stepJob(J, dt) {
    const F = J.F;
    J.t += dt;
    const cap = this.captains.get(F);
    // (she is gone from the quay, sunk, or in a fight: the work is broken off)
    const access = this.access(F);
    if (J.state !== 'return' && J.state !== 'done' && (!access || F.battle || F.wreck || damageOf(F).sunk)) return this.breakOff(J, F.battle ? 'she is in a fight' : 'she has left the quay');
    switch (J.state) {
      case 'report':
        break; // (the captain is on his way: beginTalk when he is there)
      case 'talk': {
        const T = J.talk;
        T.t -= dt;
        if (T.t > 0) break;
        T.i++;
        if (T.i < T.lines.length) {
          T.t = YARD.line;
          this.say(J, T.lines[T.i].text, T.lines[T.i].who);
        } else this.muster(J);
        break;
      }
      case 'muster':
      case 'work': {
        this.stepWork(J, dt);
        if (!this.needs(F) && J.tasks.every((T) => T.done)) this.returnHome(J);
        break;
      }
      case 'return': {
        const gone = J.gang.every((m) => !m.job) && !this.master.job;
        const capIn = !cap || (cap.on === F && !cap.plan.length && cap.cur?.k !== 'go');
        if (gone && capIn && !this.cart.by) this.finish(J);
        break;
      }
      default:
        break;
    }
    return J;
  }

  /** The gang: tools from the workshop, timber from the stack, the cart down to the quay; the master and the captain to the brow. */
  muster(J) {
    const Lo = this.Lo, F = J.F;
    J.state = 'muster';
    this.say(J, 'the gang takes up its tools');
    const gang = this.men.filter((m) => m.role === 'shipwright');
    J.gang = gang;
    const N = J.needs;
    gang.forEach((m, k) => {
      m.job = J;
      m.task = null;
      m.ready = false;
      const shed = [Lo.shed.x0 + 1 + (k % 5) * 1.2, Lo.level, Lo.shed.z1 + 0.5];
      m.plan = [...this.walk(m, shed), { k: 'act', dur: 1.5 + (k % 3) * 0.5, pose: stand(CLIP.pick), len: 1.5 }, { k: 'do', fn: () => (m.stowed = false) }];
      if (k === 0) {
        // the carter: the hand cart loaded at the stack, down the yard to the quay
        const C = Lo.cart;
        const hc = [C.home[0] - 1.5, Lo.level, C.home[1]];
        m.plan.push(...this.walk(m, hc, shed), { k: 'act', dur: 3, pose: stand(CLIP.pick), len: 1.5 }, { k: 'do', fn: () => ((this.cart.load = { planks: true, canvas: !!N.sails || N.masts.length > 0, spar: N.masts.length > 0 }), (this.cart.by = m)) });
        const way = this.route(hc, [C.quay[0], Lo.level, C.quay[1] - 1.5]);
        m.plan.push({ k: 'go', frame: null, pts: way, speed: YARD.carry, kind: 'walk', cart: true }, { k: 'do', fn: () => ((this.cart.by = null), (this.cart.atQuay = true)) });
      } else if (N.holes || N.hull) {
        // a plank from the stack on his shoulder
        if (k % 2) m.plan.push(...this.walk(m, Lo.store, shed), { k: 'act', dur: 1.5, pose: stand(CLIP.pick), len: 1.5 }, { k: 'do', fn: () => (m.carry = 'plank') });
      } else if (N.sails && k % 2) m.plan.push(...this.walk(m, Lo.store, shed), { k: 'act', dur: 1.5, pose: stand(CLIP.pick), len: 1.5 }, { k: 'do', fn: () => (m.carry = 'canvas') });
      m.plan.push({ k: 'do', fn: () => (m.ready = true) });
      m.cur = null;
    });
    // the master to the quay (he oversees from the foot of the brow, or the steps), the captain with him
    const M = this.master;
    const brow = J.access === 'brow';
    const watch = brow ? add(Lo.brow.foot, [-1.6, 0, 1.2]) : add(this.node('Q0').p, [1.5, 0, -0.6]);
    M.plan = [...this.walk(M, watch), { k: 'act', face: [0, 0, 1], until: () => J.state === 'return' || J.state === 'done', pose: stand(), len: 3 }];
    M.cur = null;
    const cap = this.captains.get(F);
    if (cap) {
      const at = brow ? Lo.captain.at : add(this.node('Q0').p, [2.6, 0, -0.4]);
      cap.plan = [...this.walk(cap, at), { k: 'act', face: [0, 0, 1], until: () => J.state === 'return' || J.state === 'done', pose: reading, len: 4 }];
      cap.cur = null;
    }
  }

  /** The tasks she needs now (made as they come up), the free men given to them, each task's work done by the men at it. */
  stepWork(J, dt) {
    const F = J.F;
    J.planT = (J.planT ?? 0) - dt;
    if (J.planT <= 0) {
      J.planT = 1.5;
      this.planTasks(J);
    }
    for (const T of J.tasks) {
      if (T.done) continue;
      const n = T.men.filter((m) => m.atWork === T).length;
      if (n > 0 && J.state === 'muster') {
        J.state = 'work';
        this.say(J, 'the shipwrights are aboard and at work');
      }
      T.step(dt * J.pace, n);
      if (T.done) {
        this.say(J, T.end ?? `${T.kind}: done`);
        for (const m of T.men) (m.task = null), (m.atWork = null), (m.plan = []), (m.cur = null);
        for (const s of T.spots) s.by = null;
        T.men = [];
        J.planT = 0;
      }
    }
    // free men: to the next task short of hands
    for (const m of J.gang) {
      if (!m.ready || m.task) continue;
      const T = J.tasks.find((q) => !q.done && q.men.length < q.want);
      if (!T) {
        // (nothing for him: he stands by on her gangway, or at the brow's foot)
        if (!m.plan.length && !m.cur && m.on !== F) m.plan = [...this.board(m, F, J.access), { k: 'go', frame: F, pts: [[2 + (m.k % 4) * 1.1, DECK_Y.gangway, -4.0]], speed: YARD.walk, kind: 'walk' }];
        continue;
      }
      const spot = T.spots.find((s) => !s.by && m.on === F && dist(m.q, s.q) < 0.3) ?? T.spots.find((s) => !s.by) ?? T.spots[T.men.length % T.spots.length];
      spot.by = m;
      m.task = T;
      m.spot = spot;
      T.men.push(m);
      const near = m.on === F && dist(m.q, spot.q) < 0.3;
      const off = m.exit ?? [];
      m.exit = null;
      const from = off.length ? off[off.length - 1].pts[0] : null;
      m.plan = near ? [] : [...off, ...this.board(m, F, J.access), ...this.aboard(m, F, spot.via ?? spot.q, from ?? (m.on === F ? null : ENTRY_TOP))];
      if (!near && spot.via) m.plan.push({ k: 'go', frame: F, pts: [spot.q], speed: YARD.ladder, kind: 'climb' });
      if (spot.via) m.exit = [{ k: 'go', frame: F, pts: [spot.via], speed: YARD.ladder, kind: 'climb' }];
      const W = T.work(spot, m);
      m.plan.push({ k: 'do', fn: () => ((m.atWork = T), (m.carry = null)) }, { k: 'act', face: spot.f, until: () => T.done, pose: W.pose, len: W.len });
      m.cur = null;
    }
  }

  planTasks(J) {
    const F = J.F;
    const N = this.needs(F);
    if (!N) return;
    const has = (kind, key = null) => J.tasks.some((T) => !T.done && T.kind === kind && (key == null || T.key === key));
    const push = (T) => J.tasks.push({ men: [], done: false, t: 0, ...T });
    const S = damageState(F);
    const D = damageOf(F);
    // the shot holes: a stage over the side they are on (both sides: two stages), two men on each
    const voxHoles = N.voxels ? holeSpots(F) : [];
    if ((N.holes || N.voxels) && !has('holes')) {
      const sim = this.sim;
      for (const sd of [-1, 1]) {
        const xs = [...S.holeAt, ...voxHoles].filter((q) => (q[2] < 0 ? -1 : 1) === sd).map((q) => q[0]);
        if (!xs.length) continue;
        const x = clamp(xs.reduce((a, b) => a + b, 0) / xs.length, -15, 15);
        const stage = this.stage(J, sd, x);
        push({
          kind: 'holes', key: sd, want: 2, spots: stage.spots, stage,
          work: (spot) => ({ pose: caulk(madd(add(spot.q, [0, 0.75, 0]), spot.f, 0.42)), len: 1.4 }),
          end: `the shot holes ${sd < 0 ? 'to starboard' : 'to port'} plugged and planked over`,
          step(dt, n) {
            const gone = F.pattern ? missingVoxels(F) : 0;
            if (!D.leaks.length && !gone) return (this.done = true);
            if (!n) return null;
            this.t += dt * (n / 2);
            if (this.t >= YARD.hole) {
              this.t = 0;
              if (D.leaks.length) repair(F, 'holes', 1);
              // (and her timbers shot away put back, new oak plank, the nearest this stage first)
              if (gone) refillHoles(sim, F, Math.max(YARD.plank, Math.ceil(gone / (D.leaks.length + 1))), [x, 1.5, sd * 5]);
            }
            return null;
          },
        });
      }
    }
    // the water in her: the pumps
    if (N.water && !has('water')) {
      const w0 = N.water;
      push({
        kind: 'water', want: N.water > 60 ? 4 : 2,
        spots: [[0.75, 1.05, -1], [-0.75, 1.05, 1], [0.75, -1.05, -1], [-0.75, -1.05, 1]].map(([x, z, fx]) => ({ q: [x, DECK_Y.upper, z], f: [fx, 0, 0] })),
        work: (spot) => ({ pose: pumping(spot.q[0] > 0 ? 0 : 0.5), len: 1.3 }),
        end: 'pumped dry',
        step(dt, n) {
          if (D.water <= 0.5 && !D.leaks.length) return repair(F, 'water', D.water + 1), (this.done = true);
          if (n) repair(F, 'water', Math.max(YARD.pump, w0 / 200) * (n / 4) * dt);
          return null;
        },
      });
    }
    // a mast gone: the sheers, the new spar swayed up and stepped
    for (const id of N.masts) {
      if (has('mast', id) || has('mast')) continue;
      const mx = MAST_X[id];
      const dy = id === 'main' ? DECK_Y.upper : DECK_Y.quarterdeck;
      const head = [mx, dy + 13, 0];
      const sh = (J.sheers = { mast: id, x: mx, y: dy, rig: 0, sway: 0, head });
      push({
        kind: 'mast', key: id, want: 4,
        spots: [[2.2, 1.9], [-2.2, 1.9], [2.2, -1.9], [-2.2, -1.9]].map(([x, z]) => ({ q: [mx + x, dy, z], f: flat([-x, 0, -z]) })),
        work: () => ({ pose: hauling(head), len: 1.4 }),
        end: `a new ${id} mast stepped`,
        step(dt, n) {
          if (!n) return null;
          const r = n / 4;
          if (sh.rig < 1) sh.rig = Math.min(1, sh.rig + (dt * r) / YARD.rig);
          else if (sh.sway < 1) sh.sway = Math.min(1, sh.sway + (dt * r) / YARD.sway);
          else {
            repair(F, 'masts', id);
            J.sheers = null;
            this.done = true;
          }
          return null;
        },
      });
    }
    // her sails: new canvas sent up and bent
    if (N.sails && !N.masts.length && !has('sails')) {
      push({
        kind: 'sails', want: 3,
        spots: [[3.2, 1.8], [-3.4, 1.8], [3.2, -1.8]].map(([x, z]) => ({ q: [x, DECK_Y.upper, z], f: flat([1 - x, 0, -z]) })),
        work: (spot) => ({ pose: hauling([1, 21, spot.q[2] * 0.4]), len: 1.4 }),
        end: 'new sails bent to her yards',
        step(dt, n) {
          const worst = Object.values(F.ship.sails).reduce((a, q) => (q.lost ? a : Math.max(a, q.torn ?? 0)), 0);
          if (worst <= 0.004) return repair(F, 'sails', 1), (this.done = true);
          if (n) repair(F, 'sails', ((dt * n) / 3 / YARD.sails));
          return null;
        },
      });
    }
    // parted lines: spliced, rove anew
    if (N.lines && !has('lines')) {
      push({
        kind: 'lines', want: 2,
        spots: [{ q: [4, DECK_Y.gangway, -3.9], f: [0, 0, -1] }, { q: [-5, DECK_Y.gangway, 3.9], f: [0, 0, 1] }],
        work: () => ({ pose: splicing(), len: 2 }),
        end: 'her lines spliced and rove anew',
        step(dt, n) {
          if (D.lines <= 0) return (this.done = true);
          this.t += dt * n;
          if (this.t >= YARD.splice) {
            this.t = 0;
            repair(F, 'lines', 1);
          }
          return null;
        },
      });
    }
    // her hull: caulked and payed, once the holes are stopped (from the stages over her side)
    if (N.hull && !N.holes && !has('hull')) {
      if (!J.stages.length) this.stage(J, -1, 4);
      push({
        kind: 'hull', want: Math.min(4, J.stages.length * 2), spots: J.stages.flatMap((st) => st.spots),
        work: (spot, m) => (m.tool === 'tarBrush' || m.k % 3 === 0 ? { pose: tarring(madd(add(spot.q, [0, 0.9, 0]), spot.f, 0.45), 0.02), len: 2.2 } : { pose: caulk(madd(add(spot.q, [0, 1.0, 0]), spot.f, 0.42)), len: 1.4 }),
        end: 'her seams caulked and payed with tar',
        step(dt, n) {
          if (D.hull >= 0.999) return repair(F, 'hull', 1), (this.done = true);
          if (n) repair(F, 'hull', Math.min(1 - D.hull, YARD.caulk * n * dt));
          return null;
        },
      });
    }
    // a mast struck but standing: fished (last: it puts the sails on it right too)
    if (N.fish.length && !N.sails && !N.masts.length && !has('fish')) {
      const id = N.fish[0];
      const mx = MAST_X[id], dy = id === 'main' ? DECK_Y.upper : DECK_Y.quarterdeck;
      push({
        kind: 'fish', key: id, want: 2,
        spots: [{ q: [mx + 0.9, dy, 0.5], f: [-1, 0, 0] }, { q: [mx - 0.9, dy, -0.5], f: [1, 0, 0] }],
        work: (spot) => ({ pose: swing([mx + (spot.q[0] > mx ? 0.3 : -0.3), dy + 1.1, spot.q[2] * 0.4], 'maul'), len: 1.5 }),
        end: `the ${id} mast fished`,
        step(dt, n) {
          this.t += dt * (n / 2);
          if (this.t >= YARD.fish) (repair(F, 'masts', id), (this.done = true));
          return null;
        },
      });
    }
    for (const st of J.stages) st.rigged = true;
  }

  /** A stage slung over her side (her frame): planks on ropes from her rail, two men on it. sd: -1 starboard, 1 port. */
  stage(J, sd, x) {
    const had = J.stages.find((s) => s.side === sd);
    if (had) return had;
    const y = 0.75;
    const z = sd * (halfBreadth(x, y + 0.8) + 0.5);
    const rail = [x, DECK_Y.gangway, sd * (innerHalf(x, DECK_Y.gangway) - 0.45)];
    const st = { side: sd, x, y, z, len: 3.6, rail, spots: [-0.8, 0.8].map((dx) => ({ q: [x + dx, y, z], f: [0, 0, -sd], via: [x + dx, DECK_Y.gangway, rail[2]] })) };
    J.stages.push(st);
    return st;
  }

  /** Done: tools and cart back to the yard, the men to their work there; the captain aboard. */
  returnHome(J, why = null) {
    const Lo = this.Lo, F = J.F;
    J.state = 'return';
    this.say(J, why ?? `the ${nameOf(F)} is sound: the gang goes back to the yard`);
    J.sheers = null;
    // (the cart on its way: left, brought home)
    if (this.cart.by) (this.cart.by = null), (this.cart.load = null), (this.cart.p = [Lo.cart.home[0], Lo.level, Lo.cart.home[1]]);
    const access = this.access(F);
    let carter = null;
    for (const m of J.gang) {
      const off = m.exit ?? [];
      m.exit = null;
      m.task = null;
      m.atWork = null;
      m.carry = null;
      // (she is gone with him aboard: put ashore at the steps)
      if (m.on && !access) (m.on = null), (m.q = this.node('Q0').p.slice());
      const from = access === 'boat' ? this.node('Q0').p : Lo.brow.foot;
      const shed = [Lo.shed.x0 + 1 + (m.k % 5) * 1.2, Lo.level, Lo.shed.z1 + 0.5];
      const wasOn = m.on === F;
      m.plan = [...off, ...(wasOn ? this.ashore(m, F, access) : [])];
      if (!carter && this.cart.atQuay) {
        carter = m;
        const C = Lo.cart;
        const at = [C.quay[0], Lo.level, C.quay[1] - 1.5];
        const hc = [C.home[0] - 1.5, Lo.level, C.home[1]];
        m.plan.push(...this.walk(m, at, wasOn ? from : null), { k: 'do', fn: () => ((this.cart.by = m), (this.cart.atQuay = false), (this.cart.load = null)) }, { k: 'go', frame: null, pts: this.route(at, hc), speed: YARD.carry, kind: 'walk', cart: true }, { k: 'do', fn: () => ((this.cart.by = null), (this.cart.p = [C.home[0], Lo.level, C.home[1]]), (this.cart.yaw = C.home[2])) }, ...this.walk(m, shed, hc));
      } else m.plan.push(...this.walk(m, shed, wasOn ? from : null));
      m.plan.push({ k: 'act', dur: 1.2, pose: stand(CLIP.pick), len: 1.5 }, { k: 'do', fn: () => ((m.stowed = true), (m.job = null), (m.ready = false)) });
      m.cur = null;
    }
    if (this.cart.atQuay && !carter) (this.cart.atQuay = false), (this.cart.load = null), (this.cart.p = [Lo.cart.home[0], Lo.level, Lo.cart.home[1]]);
    const M = this.master;
    M.plan = [...this.walk(M, Lo.master.at), { k: 'do', fn: () => (M.job = null) }];
    M.cur = null;
    const cap = this.captains.get(F);
    if (cap) {
      if (access) cap.plan = [...(cap.on === F ? [] : this.board(cap, F, access)), ...this.aboard(cap, F, QUARTERDECK, cap.on === F ? null : ENTRY_TOP), { k: 'act', face: [1, 0, 0], dur: 1, pose: stand(), len: 3 }];
      else (cap.plan = []), this.putAboard(cap, F, QUARTERDECK);
      cap.cur = null;
    }
  }

  breakOff(J, why) {
    if (J.state === 'report' || J.state === 'talk') {
      // (nothing begun: the captain back aboard, the master to his work)
      J.gang = [];
      this.master.job = null;
      this.master.plan = [];
      this.master.cur = null;
    }
    J.broken = why;
    this.returnHome(J, `the work on the ${nameOf(J.F)} is broken off: ${why}`);
    return J;
  }

  finish(J) {
    const F = J.F, w = this.sim.world;
    J.state = 'done';
    J.finished = w.time ?? this.t;
    this.jobs = this.jobs.filter((q) => q !== J);
    this.done.push(J);
    if (this.done.length > 8) this.done.shift();
    const cap = this.captains.get(F);
    if (cap) cap.job = null;
    F.repairing = null;
    if (!J.broken) {
      F.repaired = J.finished;
      this.say(J, `the ${nameOf(F)} is repaired (${Math.round(J.t)} s): her captain is aboard, she may sail`);
    }
    this.watch.set(F, { t: 0 });
  }

  /** For the screen and the tests: what the yard is doing. */
  summary() {
    return {
      men: this.men.length,
      working: this.men.filter((m) => m.atWork).length,
      aboard: this.men.filter((m) => m.on).length,
      jobs: this.jobs.map((J) => ({ ship: nameOf(J.F), state: J.state, t: J.t, access: J.access, tasks: J.tasks.filter((T) => !T.done).map((T) => `${T.kind}${T.key != null ? ` ${T.key}` : ''}: ${T.men.filter((m) => m.atWork === T).length}/${T.want}`) })),
      launch: this.launch.state,
    };
  }
}

/** A pose's points (hands, feet, hips, what he holds, the line he hauls) and its torso's direction through a frame change. */
function mapPose(P, pt, dir) {
  const two = (o) => {
    if (!o) return;
    if (o.L) o.L = pt(o.L);
    if (o.R) o.R = pt(o.R);
  };
  two(P.hands);
  two(P.feet);
  // (his hands' contacts: their points and their surfaces' normals, AAA-23 stage 4)
  if (P.touch) for (const s of ['L', 'R']) if (P.touch[s]) P.touch[s] = { ...P.touch[s], p: pt(P.touch[s].p), n: dir(P.touch[s].n) };
  if (P.hips) P.hips = pt(P.hips);
  if (P.torso) P.torso = dir(P.torso);
  if (P.look) P.look = pt(P.look);
  if (P.line) P.line = { from: pt(P.line.from), through: pt(P.line.through) };
  if (P.props) P.props = P.props.map((q) => ({ ...q, ...(q.a ? { a: pt(q.a) } : {}), ...(q.b ? { b: pt(q.b) } : {}), ...(q.at ? { at: pt(q.at) } : {}) }));
}
/** A direction of a ship's frame in the world's. */
function dirOut(ship, d) {
  const a = ship.toWorld([0, 0, 0]), b = ship.toWorld(d);
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
}

const MAST_X = { fore: 15.5, main: 1, mizzen: -14 };
const ENTRY = frigateLayout().entry;
// (on her gangway inboard of the entry port: where the brow's steps come down, and the side ladder's head)
const ENTRY_TOP = [ENTRY.top[0], ENTRY.top[1], ENTRY.top[2] + 0.85];
const ENTRY_RAIL = ENTRY.top.slice();
const ENTRY_FOOT = [ENTRY.foot[0], 0.35, ENTRY.foot[2] - 0.2];
// (her entry's battens as a ladder for his hands and feet: from their foot to the gangway, a batten a step)
const ENTRY_LADDER = { foot: ENTRY.foot, top: ENTRY.top, step: (ENTRY.top[1] - ENTRY.foot[1]) / Math.max(1, ENTRY.steps) };
const BOAT_AT = ENTRY.boatAt.slice();
const QUARTERDECK = [-17, DECK_Y.quarterdeck, -1.2];
/** Where things of the ship are for the yard (her frame): her entry port's head and foot, where a boat lies, her captain's place. */
export const SHIP_SPOTS = { entryTop: ENTRY_TOP, entryFoot: ENTRY_FOOT, boatAt: BOAT_AT, quarterdeck: QUARTERDECK, masts: MAST_X };

function nameOf(F) {
  return F.pr?.params?.name ?? F.name ?? `${F.nation === 'britain' ? 'British' : F.nation === 'spain' ? 'Spanish' : F.nation ?? ''} frigate`.trim();
}

/** The yards of a world (its 'shipyard' props: world/gen/port/docksLayout.js), stepped once a step (src/sim/simulation.js). */
export function stepShipyards(sim, dt) {
  const w = sim.world;
  if (!w) return;
  if (!w._shipyardScan) {
    w._shipyardScan = true;
    for (const pr of w.props ?? []) if (pr.type === 'shipyard' && !pr.yard) addShipyard(sim, pr);
  }
  for (const Y of w.shipyards ?? []) Y.step(dt);
}

/** A yard for a 'shipyard' prop (or a bare one, for a scene without the docks' model). */
export function addShipyard(sim, pr = {}) {
  const w = sim.world;
  const Y = new Shipyard(sim, pr);
  pr.yard = Y;
  (w.shipyards ??= []).push(Y);
  w.shipyard ??= Y;
  return Y;
}
