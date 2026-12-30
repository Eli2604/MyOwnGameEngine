import * as THREE from 'three';
import RULES from '../files/rules/motionMatching.json' with { type: 'json' };
import { LIVE } from '../render/quality.js';
import { solveLimb } from './animAdjust.js';

/**
 * Motion matching and foot locking for a person's figure (FEAT-340, AAA roadmap A10; docs/engine/editor/
 * animation-editor.md#motion-matching-and-foot-locking). No mocap data (decision D9): the database is our own clips
 * played along root paths (src/files/rules/motionMatching.json takes, built offline by scripts/motionDb.mjs with
 * operator/motionDb.js into src/files/motionDb.json).
 *
 *   a frame's features (DIM numbers, in the root's frame: the root on the ground under the hips, facing his +z)
 *     0..5    the feet (ankles): positions
 *     6..11   the feet: velocities (as they move over the ground: the root's motion in them)
 *     12..14  the hips: velocity
 *     15      the hips: height
 *     16..21  the trajectory: the root's positions (x, z) at the rules' times ahead
 *     22..27  the trajectory: his facing (x, z) at those times
 *
 * Each group is normalized by its spread over the database and weighted (rules.weights). The search (MotionDb.search)
 * is brute force with an early out (a frame's cost summed dimension by dimension, dropped once past the best so far),
 * the frame playing now taken as the first best, so a jump is made only for a better one.
 *
 * FigureMotion is one figure's: every rules.searchEvery s it asks for the frame whose pose is his now and whose
 * trajectory is where he is going (measured from how his figure moves: its velocity, its acceleration, its turn and
 * its facing's turn, eased by a spring), plays the frame's clips at their phases (the figure's own clips: his weapon's
 * and kit's variants) and blends into a new frame inertially: the jump's offset from the pose shown is kept and decays
 * (half-life rules.halfLife), so nothing pops, in or out of matching. The clip-driven locomotion stays the default and
 * the fallback: matching is on only for a figure his owner marks near (fig.motionNear: the player's, the nearest
 * agents') on a tier whose rules say so, while he plays one of the database's clips (idle, walk, run).
 *
 * Foot locking (FootLock), with matching or without: a foot in contact (the database frame's, or the clip's own: its
 * ankle within contact.height of its lowest and moving slower than contact.speed over the ground, short blips
 * dropped) is pinned where it came down, the leg reaching it (two-bone IK), and let go smoothly when it lifts or can
 * no longer reach.
 */

export const MOTION_RULES = RULES;
export const DIM = 28;
export const GROUPS = { feetPos: [0, 6], feetVel: [6, 12], hipVel: [12, 15], hipHeight: [15, 16], trajPos: [16, 22], trajDir: [22, 28] };
const LN2 = Math.LN2;

/** The setting (ui/settings.js graphics.motionMatching): 'auto' (the tier's rules), 'on', 'off'. */
const SETTING = { mode: 'auto' };
export function setMotionSetting(mode) {
  SETTING.mode = mode === 'on' || mode === 'off' ? mode : 'auto';
  return SETTING.mode;
}
/**
 * What runs now: { match, footLock } (the rules' switch off: neither; the setting on or off: both or neither; auto:
 * the tier's; no tier yet (node, a page before its first quality): neither).
 */
export function motionNow(rules = RULES, live = LIVE) {
  if (!rules.enabled || SETTING.mode === 'off') return { match: false, footLock: false };
  if (SETTING.mode === 'on') return { match: true, footLock: true };
  const T = live?.name ? rules.tiers?.[live.name] : null;
  return { match: !!T?.match, footLock: !!T?.footLock };
}

/* ---------------------------------------------------------------- small pure helpers */
/**
 * The displacement of a speed that eases from v0 to goal (exponentially, half-life halfLife) over t s.
 * (qwen2.5-coder's, as given.)
 */
export function springOffset(v0, goal, halfLife, t) {
  if (halfLife <= 0) return goal * t;
  const k = Math.log(2) / halfLife;
  return goal * t + (v0 - goal) * (1 - Math.exp(-k * t)) / k;
}
/**
 * Runs of equal flags shorter than minRun flipped (blips dropped), measured on the flags as given; loop: the end runs
 * on into the start; only: flip only the runs of that value (true: drop short contacts; false: fill short gaps). A
 * new array.
 */
export function debounceRuns(flags, minRun, loop = false, only = null) {
  const n = flags.length, out = flags.slice();
  if (n < 2 || minRun <= 1) return out;
  // (the runs: start and length; a cyclic one that wraps counted once, from a start after a change)
  let s0 = 0;
  if (loop) {
    while (s0 < n && flags[s0] === flags[(s0 - 1 + n) % n]) s0++;
    if (s0 === n) return out; // (all the same)
  }
  for (let k = 0; k < n;) {
    const i = (s0 + k) % n, v = flags[i];
    let len = 1;
    while (k + len < n && flags[(s0 + k + len) % n] === v) len++;
    if (!loop && (k === 0 || k + len === n)) {
      // (a run at an open end: left as it is, its length unknown)
    } else if (len < minRun && (only === null || v === only)) for (let j = 0; j < len; j++) out[(s0 + k + j) % n] = !v;
    k += len;
  }
  return out;
}
/** The decay of an offset over dt at half-life h (1: none). */
export const decayOf = (dt, h) => (h > 0 ? Math.exp((-LN2 * dt) / h) : 0);

/* ---------------------------------------------------------------- the database */
/**
 * The database (src/files/motionDb.json) ready to search: its features normalized and weighted, its frames' clips.
 * json: { fps, times, clips, durations, takes: [{ name, start, count, loop }], src: [a, ua, b, ub, w] per frame,
 * features (DIM per frame), contacts (bits: 1 left, 2 right), mean, std }.
 */
export class MotionDb {
  constructor(json, rules = RULES) {
    this.json = json;
    this.fps = json.fps;
    this.times = json.times;
    this.clips = json.clips;
    this.durations = json.durations;
    this.takes = json.takes;
    const n = (this.n = json.src.length / 5);
    this.src = Float32Array.from(json.src);
    this.contacts = Uint8Array.from(json.contacts);
    this.mean = Float32Array.from(json.mean);
    this.scale = new Float32Array(DIM);
    for (const [g, [a, b]] of Object.entries(GROUPS)) for (let d = a; d < b; d++) this.scale[d] = (rules.weights?.[g] ?? 1) / Math.max(1e-6, json.std[d]);
    this.F = new Float32Array(n * DIM);
    for (let i = 0; i < n; i++) for (let d = 0; d < DIM; d++) this.F[i * DIM + d] = (json.features[i * DIM + d] - this.mean[d]) * this.scale[d];
    this.take = new Int16Array(n);
    this.takes.forEach((T, k) => this.take.fill(k, T.start, T.start + T.count));
    this.stats = { searches: 0, ms: 0, frames: 0 };
  }
  /** A query's trajectory part (raw: root-frame x, z positions then facings) normalized into q (DIM). */
  setTrajectory(q, traj) {
    for (let d = 16; d < DIM; d++) q[d] = (traj[d - 16] - this.mean[d]) * this.scale[d];
    return q;
  }
  /** A frame's pose part into q (normalized, as stored). */
  setPose(q, frame) {
    const o = frame * DIM;
    for (let d = 0; d < 16; d++) q[d] = this.F[o + d];
    return q;
  }
  /** The cost of frame i for query q (no early out; poseW 0: the trajectory only). */
  cost(q, i, poseW = 1) {
    const o = i * DIM;
    let c = 0;
    for (let d = 0; d < DIM; d++) {
      const e = q[d] - this.F[o + d];
      c += (d < 16 ? poseW : 1) * e * e;
    }
    return c;
  }
  /**
   * The best frame for q: brute force, each frame's sum stopped once past the best so far. o: { best (a frame to
   * beat: its cost the first bound), poseW (0: the trajectory only, as when matching starts), skip (a frame not to
   * pick: the last of a take that ends) } → { frame, cost }.
   */
  search(q, { best = -1, poseW = 1, skip = -1 } = {}) {
    const t0 = now();
    const F = this.F, n = this.n;
    let bi = best, bc = best >= 0 ? this.cost(q, best, poseW) : Infinity;
    for (let i = 0; i < n; i++) {
      if (i === best || i === skip) continue;
      const o = i * DIM;
      let c = 0, d = 0;
      for (; d < 16; d++) {
        const e = q[d] - F[o + d];
        c += poseW * e * e;
        if (c >= bc) break;
      }
      if (c >= bc) continue;
      for (; d < DIM; d++) {
        const e = q[d] - F[o + d];
        c += e * e;
        if (c >= bc) break;
      }
      if (c < bc) {
        bc = c;
        bi = i;
      }
    }
    this.stats.searches++;
    this.stats.ms += now() - t0;
    this.stats.frames += n;
    return { frame: bi, cost: bc };
  }
  /** The frame after i in its take (a loop round to its start; -1 at the end of one that does not loop). */
  next(i) {
    const T = this.takes[this.take[i]];
    if (i + 1 < T.start + T.count) return i + 1;
    return T.loop ? T.start : -1;
  }
  /** The take frame i is in. */
  takeOf(i) {
    return this.takes[this.take[i]];
  }
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

let DB = null, DB_P = null;
/** The human's database, loaded once (src/files/motionDb.js: its own chunk); null until it is. */
export function motionDb() {
  if (DB) return DB;
  DB_P ??= import('../files/motionDb.js').then((m) => (DB = new MotionDb(m.default)), (e) => {
    console.warn('motion matching: no database (src/files/motionDb.json: node scripts/motionDb.mjs)', e);
    return null;
  });
  return null;
}
/** (tests and the script: a database made here) */
export function useMotionDb(db) {
  DB = db;
  DB_P = Promise.resolve(db);
  return db;
}

/* ---------------------------------------------------------------- the trajectory */
/**
 * Where his root will be at the rules' times (its frame: x his left, z ahead), from his motion now (in that frame):
 * vel (x, z m/s), acc (x, z m/s²), turn (rad/s: his velocity's), yawRate (rad/s: his facing's). The speed eases from
 * now's to now's plus the acceleration's over predict.accel s (half-life predict.halfLife), along a heading turning
 * at turn; the facing turns at yawRate. → out: [x0, z0, x1, z1, x2, z2, fx0, fz0, …] (12).
 */
export function predictTrajectory(m, times = RULES.times, P = RULES.predict, out = new Float32Array(12)) {
  const sp = Math.hypot(m.vel[0], m.vel[1]);
  const along = sp > 1e-3 ? (m.acc[0] * m.vel[0] + m.acc[1] * m.vel[1]) / sp : 0;
  const goal = Math.max(0, sp + along * P.accel);
  let h = sp > 1e-3 ? Math.atan2(m.vel[0], m.vel[1]) : 0;
  const turn = Math.max(-P.turnMax, Math.min(P.turnMax, m.turn || 0));
  const yawRate = Math.max(-P.turnMax, Math.min(P.turnMax, m.yawRate || 0));
  // (integrated in small steps: the heading turns as the speed eases)
  const steps = 12, T = times[times.length - 1], dt = T / (steps * times.length);
  let x = 0, z = 0, t = 0, s0 = 0;
  for (let i = 0; i < times.length; i++) {
    while (t < times[i] - 1e-6) {
      const st = Math.min(dt, times[i] - t);
      const s1 = springOffset(sp, goal, P.halfLife, t + st);
      const ds = s1 - s0;
      s0 = s1;
      x += ds * Math.sin(h + turn * (t + st / 2));
      z += ds * Math.cos(h + turn * (t + st / 2));
      t += st;
    }
    out[i * 2] = x;
    out[i * 2 + 1] = z;
    const f = yawRate * times[i];
    out[6 + i * 2] = Math.sin(f);
    out[6 + i * 2 + 1] = Math.cos(f);
  }
  return out;
}

/* ---------------------------------------------------------------- a clip's own contacts */
const CONTACTS = new WeakMap();
const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3();
/**
 * A clip's feet on the ground (an AnimationClip of the figure's: its hips', thighs', shins' and feet's tracks; off:
 * the legs' bone offsets { thighL, shinL, footL, … } from their parents; speed: the ground speed it is made for,
 * m/s): per sample (30 a second over its duration), per foot, whether it is down: its ankle within contact.height of
 * its lowest and slower than contact.speed over the ground, blips under contact.minRun samples dropped. Kept per
 * clip. → { n, L: Uint8Array, R: Uint8Array, loop }
 */
export function clipContacts(clip, off, speed = 0, { loop = true, rules = RULES } = {}) {
  let C = CONTACTS.get(clip);
  if (C) return C;
  const n = Math.max(2, Math.round(clip.duration * 30));
  const tr = (name) => clip.tracks.find((t) => t.name === name)?.createInterpolant() ?? null;
  const I = { hp: tr('hips.position'), hq: tr('hips.quaternion') };
  for (const s of ['L', 'R']) for (const b of ['thigh', 'shin', 'foot']) I[b + s] = tr(b + s + '.quaternion');
  const pos = { L: [], R: [] };
  for (let i = 0; i < n; i++) {
    const t = (i / n) * clip.duration;
    const hp = I.hp ? _p0.fromArray(I.hp.evaluate(t)) : _p0.set(0, 0.97, 0);
    const hq = I.hq ? _q0.fromArray(I.hq.evaluate(t)) : _q0.identity();
    for (const s of ['L', 'R']) {
      const tq = _q1.copy(hq).multiply(I['thigh' + s] ? _q3.fromArray(I['thigh' + s].evaluate(t)) : _q3.identity());
      const knee = _p1.copy(off['shin' + s]).applyQuaternion(tq).add(_p2.copy(off['thigh' + s]).applyQuaternion(hq).add(hp));
      const sq = _q2.copy(tq).multiply(I['shin' + s] ? _q3.fromArray(I['shin' + s].evaluate(t)) : _q3.identity());
      const ankle = _p2.copy(off['foot' + s]).applyQuaternion(sq).add(knee);
      pos[s].push([ankle.x, ankle.y, ankle.z]);
    }
  }
  C = { n, loop };
  for (const s of ['L', 'R']) C[s] = Uint8Array.from(contactsOf(pos[s], clip.duration / n, speed, loop, rules));
  CONTACTS.set(clip, C);
  return C;
}
/**
 * Contacts of one ankle's track (points [x, y, z] in the root's frame, one every dt s; the root moving ahead (+z) at
 * speed; or world points: speed 0): down where within contact.height of its lowest and slower over the ground than
 * contact.speed (or contact.speedRel of ground: his speed, m/s, or one a point); debounced. → booleans.
 */
export function contactsOf(P, dt, speed = 0, loop = true, rules = RULES, minY = null, ground = speed) {
  const n = P.length, C = rules.contact;
  let lo = minY ?? Infinity;
  if (minY == null) for (const p of P) lo = Math.min(lo, p[1]);
  const flags = [];
  for (let i = 0; i < n; i++) {
    const a = P[i > 0 ? i - 1 : loop ? n - 1 : 0], b = P[i < n - 1 ? i + 1 : loop ? 0 : n - 1];
    const span = (i > 0 || loop ? 1 : 0) + (i < n - 1 || loop ? 1 : 0);
    const vx = span ? (b[0] - a[0]) / (span * dt) : 0, vz = span ? (b[2] - a[2]) / (span * dt) + speed : speed;
    // (slow: under contact.speed, or contact.speedRel of the speed he goes at: a run's stance is quick)
    const g = Array.isArray(ground) ? ground[i] : ground;
    flags.push(P[i][1] < lo + C.height && Math.hypot(vx, vz) < Math.max(C.speed, (C.speedRel ?? 0) * Math.abs(g)));
  }
  // (the short gaps between contacts filled first, then the short contacts dropped)
  return debounceRuns(debounceRuns(flags, C.minRun, loop, false), C.minRun, loop, true);
}

/* ---------------------------------------------------------------- foot locking */
const SIDES = ['L', 'R'];
const _F = new THREE.Vector3(), _H = new THREE.Vector3(), _T = new THREE.Vector3(), _Hs = new THREE.Vector3(), _Ps = new THREE.Vector3(), _Fs = new THREE.Vector3();
/**
 * The lock's reach measured against the ground under him, not his level floor (AAA-23 stage 3, WP-ANIM3): the hip
 * where operator/groundIK.js puts it (lowered by its dh), the held foot and the clip's foot raised or lowered by the
 * ground's height over his level floor there (its o, weighed by how far it is on). ground: his fig.groundIK (the last
 * frame's) or null (the level floor's). → { dP: the hip to the held foot, dClip: the hip to the clip's foot } (m).
 */
export function lockReach(hip, P, clipFoot, ground = null, s = 'L') {
  _Hs.copy(hip);
  _Ps.copy(P);
  _Fs.copy(clipFoot);
  const w0 = ground?.w ?? 0;
  if (w0 > 0) {
    const w = w0 * w0 * (3 - 2 * w0);
    const o = (ground[s]?.o ?? 0) * w;
    _Hs.y += ground.dh ?? 0; // (dh is weighed in already)
    _Ps.y += o;
    _Fs.y += o;
  }
  return { dP: _Hs.distanceTo(_Ps), dClip: _Hs.distanceTo(_Fs) };
}
/**
 * One figure's feet held where they came down (contact from the database's frame or the clip's own), the legs
 * reaching for them; eased on over footLock.blendIn s and off over footLock.release s; let go at once when the leg
 * would be stretched past footLock.reach of its length or the clip's foot has gone footLock.maxDrift m from it (a
 * jump in place, a turn on the spot).
 */
export class FootLock {
  constructor(fig, rules = RULES) {
    this.fig = fig;
    this.R = rules.footLock;
    this.feet = {};
    for (const s of SIDES) this.feet[s] = { lock: false, w: 0, P: new THREE.Vector3() };
    this.locked = { L: false, R: false };
  }
  /** Let go of both at once (a teleport, a clip with no ground). */
  reset() {
    for (const s of SIDES) Object.assign(this.feet[s], { lock: false, w: 0 });
    this.locked.L = this.locked.R = false;
  }
  /** contact: { L, R } booleans now. Returns whether a leg was moved. */
  step(dt, contact) {
    const B = this.fig.bones, R = this.R;
    let moved = false, ready = false;
    for (const s of SIDES) {
      const F = this.feet[s];
      if (!contact[s] && !F.lock && F.w <= 0) continue;
      if (!ready) {
        this.fig.group.updateMatrixWorld(true);
        ready = true;
      }
      const up = B['thigh' + s], lo = B['shin' + s], end = B['foot' + s];
      end.getWorldPosition(_F);
      up.getWorldPosition(_H);
      const len = lo.position.length() + end.position.length();
      const drift = _F.distanceTo(F.P) > R.maxDrift;
      // (out of reach: the leg past reach of its length, and further than the clip itself stretches it; measured
      // against the ground under him where his feet are put on it (footLock.onSlope: up a steep slope the level floor's
      // measure lets go too early), lockReach)
      const { dP, dClip } = lockReach(_H, F.P, _F, R.onSlope !== false ? this.fig.groundIK : null, s);
      const far = dP > len * R.reach && dP > dClip + 0.01;
      if (F.lock && (!contact[s] || drift || far)) {
        // (lifted or out of reach: eased off; gone far from where the clip has it, a jump: let go at once)
        F.lock = false;
        if (drift) F.w = 0;
      } else if (!F.lock && contact[s] && F.w < 0.05) {
        F.lock = true;
        F.P.copy(_F);
      }
      F.w = F.lock ? Math.min(1, F.w + dt / Math.max(1e-3, R.blendIn)) : Math.max(0, F.w - dt / Math.max(1e-3, R.release));
      this.locked[s] = F.lock;
      if (F.w <= 0) continue;
      // (the foot from where the clip has it to where it came down, by the weight: smooth on and off)
      const w = F.w * F.w * (3 - 2 * F.w);
      _T.copy(_F).lerp(F.P, w);
      solveLimb(up, lo, end, _T, null);
      moved = true;
    }
    return moved;
  }
}

/* ---------------------------------------------------------------- one figure's motion */
const _fwd = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const BASE_OF = (name) => name.replace(/_[uks]$/, '');
/**
 * A figure's motion matching and foot locking (operator/rig.js OperatorFigure.update: pose(dt) after the mixer,
 * feet(dt) after the body's fit). moving: the clips' ground speeds (rig.js MOVING).
 */
export class FigureMotion {
  constructor(fig, moving = {}, rules = RULES) {
    this.fig = fig;
    this.rules = rules;
    this.moving = moving;
    this.on = false; // (matching now)
    this.frame = -1;
    this.ft = 0;
    this.since = 0;
    this.force = false;
    this.m = { vel: [0, 0], acc: [0, 0], turn: 0, yawRate: 0 };
    this.prev = null; // [x, z, yaw, vx, vz]
    this.q = new Float32Array(DIM);
    this.traj = new Float32Array(12);
    this.samplers = new Map(); // clip → [{ interp, target, n }]
    this.out = null; // the values written last (per track), the offsets
    this.lock = new FootLock(fig, rules);
    this.stats = { searches: 0, ms: 0, switches: 0 };
  }
  /** His motion over the ground, measured from his figure (its group's position and facing). */
  measure(dt) {
    const g = this.fig.group;
    _fwd.set(0, 0, 1).applyQuaternion(g.quaternion);
    const yaw = Math.atan2(_fwd.x, _fwd.z);
    const x = g.position.x, z = g.position.z;
    const P = this.prev;
    if (!P || dt <= 0 || Math.hypot(x - P[0], z - P[1]) > 5) {
      this.prev = [x, z, yaw, 0, 0];
      this.m.vel[0] = this.m.vel[1] = this.m.acc[0] = this.m.acc[1] = this.m.turn = this.m.yawRate = 0;
      this.lock.reset();
      return;
    }
    const k = 1 - Math.exp(-dt / 0.08);
    const wvx = P[3] + ((x - P[0]) / dt - P[3]) * k, wvz = P[4] + ((z - P[1]) / dt - P[4]) * k;
    let dy = yaw - P[2];
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    // (the velocity's turn: its heading's change, while it has one)
    const s0 = Math.hypot(P[3], P[4]), s1 = Math.hypot(wvx, wvz);
    let turn = 0;
    if (s0 > 0.3 && s1 > 0.3) {
      turn = Math.atan2(P[3] * wvz - P[4] * wvx, P[3] * wvx + P[4] * wvz) / dt;
      turn = -turn; // (about +y: from x towards -z… his left turn positive, as the takes' turn)
    }
    // (into his root's frame: x his left, z ahead)
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const toRoot = (vx, vz, o) => {
      o[0] = vx * c - vz * s;
      o[1] = vx * s + vz * c;
    };
    const ax = (wvx - P[3]) / dt, az = (wvz - P[4]) / dt;
    toRoot(wvx, wvz, this.m.vel);
    const acc = [0, 0];
    toRoot(ax, az, acc);
    this.m.acc[0] += (acc[0] - this.m.acc[0]) * k;
    this.m.acc[1] += (acc[1] - this.m.acc[1]) * k;
    this.m.turn += (turn - this.m.turn) * k;
    this.m.yawRate += (dy / dt - this.m.yawRate) * k;
    this.prev = [x, z, yaw, wvx, wvz];
  }
  /** Whether it may match now (its db, the tier, his clip), and what of it runs. */
  wants() {
    const f = this.fig, M = motionNow(this.rules);
    const db = M.match && f.motionNear ? motionDb() : null;
    const name = f.shown;
    const match = !!db && !f.sampling && name === f.state && name !== 'die' && db.clips.includes(name) && !!f.actions?.[f.clipName?.(name) ?? name];
    return { db: match ? db : null, footLock: M.footLock && !!f.motionNear };
  }
  /** The figure's clip for a database clip (its loadout's variant). */
  clipFor(name) {
    const f = this.fig;
    return f.actions?.[f.clipName ? f.clipName(name) : name]?.getClip() ?? null;
  }
  sampler(clip) {
    let S = this.samplers.get(clip);
    if (S) return S;
    const B = this.fig.bones;
    S = [];
    for (const t of clip.tracks) {
      const [bone, prop] = t.name.split('.');
      const target = B[bone]?.[prop];
      if (!target) continue;
      S.push({ name: t.name, interp: t.createInterpolant(), target, n: prop === 'quaternion' ? 4 : 3 });
    }
    this.samplers.set(clip, S);
    return S;
  }
  /** The tracks' layout (from the first clip sampled; every clip of makeClip's has the same tracks). */
  layout(S) {
    if (this.out) return;
    let n = 0;
    this.slots = S.map((s) => {
      const o = n;
      n += s.n;
      return { name: s.name, target: s.target, n: s.n, o };
    });
    this.out = { cur: new Float32Array(n), last: new Float32Array(n), off: new Float32Array(n), has: false, src: null };
    for (const s of this.slots) if (s.n === 4) this.out.off[s.o + 3] = 1;
  }
  /** The tracks' slots made (from the database's first clip as this figure has it). */
  ensureLayout(db) {
    if (this.out) return true;
    const c = this.clipFor(db.clips[0]);
    if (!c) return false;
    this.layout(this.sampler(c));
    return true;
  }
  /** The pose of database frame i (+ a fraction toward its next) into cur. */
  samplePose(db, i, a, cur) {
    let j = db.next(i);
    if (j < 0) j = i;
    const o = i * 5, p = j * 5, S = db.src;
    const same = S[o] === S[p] && S[o + 2] === S[p + 2];
    if (!same && a >= 0.5) return this.samplePose(db, j, 0, cur);
    const ca = db.clips[S[o]];
    let ua = S[o + 1];
    let w = S[o + 4];
    if (same && a > 0) {
      let ub = S[p + 1];
      if (ub < ua - 0.5) ub += 1;
      ua += (ub - ua) * a;
      w += (S[p + 4] - w) * a;
    }
    const A = this.clipFor(ca);
    if (!A) return false;
    const SA = this.sampler(A);
    this.layout(SA);
    this.readInto(SA, (ua % 1) * A.duration, cur);
    if (S[o + 2] >= 0 && w > 1e-3) {
      let ub = S[o + 3];
      if (same && a > 0) {
        let ub2 = S[p + 3];
        if (ub2 < ub - 0.5) ub2 += 1;
        ub += (ub2 - ub) * a;
      }
      const Bc = this.clipFor(db.clips[S[o + 2]]);
      if (Bc) {
        const tmp = (this.tmp ??= new Float32Array(cur.length));
        this.readInto(this.sampler(Bc), (ub % 1) * Bc.duration, tmp);
        blendInto(this.slots, cur, tmp, w);
      }
    }
    return true;
  }
  readInto(S, t, out) {
    for (const s of S) {
      const slot = this.slotOf(s.name);
      if (!slot) continue;
      const r = s.interp.evaluate(t);
      for (let k = 0; k < s.n; k++) out[slot.o + k] = r[k];
    }
  }
  slotOf(name) {
    this.slotMap ??= new Map(this.slots.map((s) => [s.name, s]));
    return this.slotMap.get(name);
  }
  /** The bones' values now into v (the mixer's pose, or what was written). */
  readBones(v) {
    for (const s of this.slots) s.target.toArray(v, s.o);
  }
  /** A jump: the offset from what was shown (last) to the new pose (cur), kept and decaying from here. */
  rebase(cur) {
    const O = this.out;
    if (!O.has) return;
    for (const s of this.slots) {
      const o = s.o;
      if (s.n === 4) {
        _qa.fromArray(O.last, o);
        _qb.fromArray(cur, o);
        _qi.copy(_qb).invert();
        _qa.multiply(_qi).normalize();
        _qa.toArray(O.off, o);
      } else for (let k = 0; k < 3; k++) O.off[o + k] = O.last[o + k] - cur[o + k];
    }
  }
  /** cur with the decaying offset laid over it, written to the bones and kept as last. */
  write(cur, dt) {
    const O = this.out, f = decayOf(dt, this.rules.halfLife);
    for (const s of this.slots) {
      const o = s.o;
      if (s.n === 4) {
        _qa.fromArray(O.off, o);
        if (_qa.w < 0) _qa.set(-_qa.x, -_qa.y, -_qa.z, -_qa.w);
        _qa.slerp(_qb.identity(), 1 - f);
        _qa.toArray(O.off, o);
        _qb.fromArray(cur, o);
        _qa.multiply(_qb).normalize();
        s.target.copy(_qa);
        _qa.toArray(O.last, o);
      } else {
        for (let k = 0; k < 3; k++) {
          O.off[o + k] *= f;
          O.last[o + k] = cur[o + k] + O.off[o + k];
        }
        s.target.fromArray(O.last, o);
      }
    }
    O.has = true;
  }
  /** The offset nearly gone: nothing more to lay over the mixer. */
  settled() {
    const O = this.out;
    if (!O) return true;
    for (const s of this.slots) {
      const o = s.o;
      if (s.n === 4 ? Math.abs(O.off[o + 3]) < 0.99999 : Math.abs(O.off[o]) + Math.abs(O.off[o + 1]) + Math.abs(O.off[o + 2]) > 1e-4) return false;
    }
    return true;
  }
  /** After the mixer: the matched pose (or the way back to the mixer's), inertially blended. */
  pose(dt) {
    this.measure(dt);
    const W = (this.W = this.wants());
    const db = W.db;
    if (!db) {
      // (out of matching: the mixer's pose, the jump from the last matched one easing away)
      if (this.on && this.out) {
        this.on = false;
        this.frame = -1;
        const cur = this.out.cur;
        this.readBones(cur);
        this.rebase(cur);
      }
      if (this.out?.has && !this.settled()) {
        const cur = this.out.cur;
        this.readBones(cur);
        this.write(cur, dt);
      } else if (this.out) this.out.has = false;
      return false;
    }
    // (into matching: the jump from the mixer's pose)
    if (!this.on) {
      if (!this.ensureLayout(db)) return false;
      this.on = true;
      this.frame = -1;
      this.force = true;
      this.readBones(this.out.last);
      this.out.has = true;
    }
    // the frame on: its next, a fraction at a time (the takes at their own pace)
    if (this.frame >= 0) {
      this.ft += dt * db.fps;
      while (this.ft >= 1) {
        this.ft -= 1;
        const j = db.next(this.frame);
        if (j < 0) {
          this.force = true;
          this.ft = 0;
          break;
        }
        this.frame = j;
      }
    }
    this.since += dt;
    if (this.force || this.since >= this.rules.searchEvery) this.search(db);
    if (this.frame < 0) return false;
    if (!this.samplePose(db, this.frame, this.ft, this.out.cur)) return false;
    if (this.jumped) {
      this.rebase(this.out.cur);
      this.jumped = false;
    }
    this.write(this.out.cur, dt);
    return true;
  }
  /** A search: the frame for his pose now and where he is going; a jump only to a better one. */
  search(db) {
    const t0 = now();
    this.since = 0;
    const q = this.q;
    predictTrajectory(this.m, db.times, this.rules.predict, this.traj);
    db.setTrajectory(q, this.traj);
    const cont = this.frame;
    if (cont >= 0) db.setPose(q, cont);
    // (the frame playing the one to beat; none yet: the trajectory alone)
    const r = db.search(q, cont >= 0 && !this.force ? { best: cont } : { poseW: cont >= 0 ? 1 : 0, skip: cont >= 0 && db.next(cont) < 0 ? cont : -1 });
    this.force = false;
    const near = cont >= 0 && db.take[r.frame] === db.take[cont] && Math.abs(r.frame - cont) < this.rules.sameFrame * db.fps;
    if (r.frame >= 0 && r.frame !== cont && !near) {
      this.frame = r.frame;
      this.ft = 0;
      this.jumped = true;
      this.stats.switches++;
    }
    this.stats.searches++;
    this.stats.ms += now() - t0;
    return r;
  }
  /** After the body's fit: the feet held where they are down (the database frame's contacts, or the clip's). */
  feet(dt) {
    const W = this.W ?? this.wants();
    if (!W.footLock) {
      this.lock.reset();
      return false;
    }
    const f = this.fig;
    let L = false, R = false;
    if (this.on && this.frame >= 0) {
      const c = W.db?.contacts[this.frame] ?? 0;
      L = !!(c & 1);
      R = !!(c & 2);
    } else {
      const a = f.current, name = f.shown;
      if (!a || !name || !this.rules.footLock.clips?.includes(BASE_OF(name)) || f.adjOf?.(name)?.footLock) {
        this.lock.reset();
        return false;
      }
      const clip = a.getClip();
      const C = clipContacts(clip, legOffsets(f), this.moving[BASE_OF(name)] ?? 0);
      const i = Math.min(C.n - 1, Math.max(0, Math.floor((a.time / clip.duration) * C.n)));
      L = !!C.L[i];
      R = !!C.R[i];
      // (a walk held still where he stands: no ground speed to measure it by, the feet as they are)
      if (a.getEffectiveTimeScale() < 0.01) L = R = false;
    }
    return this.lock.step(dt, { L, R });
  }
}
/** The legs' bone offsets from their parents (the figure's: his body's fit included). */
function legOffsets(f) {
  const B = f.bones, o = {};
  for (const s of SIDES) for (const b of ['thigh', 'shin', 'foot']) o[b + s] = B[b + s].position;
  return o;
}
function blendInto(slots, a, b, w) {
  for (const s of slots) {
    const o = s.o;
    if (s.n === 4) {
      _qa.fromArray(a, o);
      _qb.fromArray(b, o);
      _qa.slerp(_qb, w).toArray(a, o);
    } else for (let k = 0; k < 3; k++) a[o + k] += (b[o + k] - a[o + k]) * w;
  }
}
