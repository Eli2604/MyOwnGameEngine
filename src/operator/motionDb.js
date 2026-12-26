import { clipPose, clipInfo, solve, REST, MOVING } from './rig.js';
import { MOTION_RULES, DIM, GROUPS, contactsOf } from './motionMatch.js';

/**
 * The motion database built from our own clips (FEAT-340; decision D9: no mocap data). Offline: scripts/motionDb.mjs
 * writes it to src/files/motionDb.json; operator/motionMatch.js searches it.
 *
 * Each take of the rules (src/files/rules/motionMatching.json takes) is clips played along a root path: keys
 * [time, clip, speed m/s, turn rad/s] over its time, the speed and turn eased between keys and a key's clip blended in
 * from the one before over the interval (smoothstep). Each clip runs at its own pace (a moving clip at the speed over
 * the one it is made for, rig.js MOVING, no slower than 0.4 of it; the others at 1). A loop's length is its cycles of
 * its clip at that pace (it joins up); the others end at their last key. Sampled at rules.fps:
 *
 *   src        per frame: [clip a, its phase, clip b (-1: none), its phase, b's weight]
 *   features   per frame DIM numbers (operator/motionMatch.js): the feet's positions and velocities, the hips'
 *              velocity and height, the root's positions and facings ahead (past a take's end: its last key held)
 *   contacts   per frame, the feet down (bit 1 the left, 2 the right): the ankle near the database's lowest and
 *              slow over the ground (rules.contact), blips dropped
 *   mean, std  per dimension; std is its group's (the dimensions' spreads averaged), what the search divides by
 */

const smooth = (t) => t * t * (3 - 2 * t);
const round = (v, k = 1e4) => Math.round(v * k) / k;

/** The feet's and hips' points (figure space) of a pose (rig.js solve's): { hips, L, R } as [x, y, z]. */
export function legPoints(s) {
  const out = { hips: s.hipsPos.toArray() };
  for (const side of ['L', 'R']) {
    const th = REST['thigh' + side].clone().sub(REST.hips).applyQuaternion(s.hips).add(s.hipsPos);
    const tq = s.hips.clone().multiply(s['thigh' + side]);
    const kn = REST['shin' + side].clone().sub(REST['thigh' + side]).applyQuaternion(tq).add(th);
    const sq = tq.clone().multiply(s['shin' + side]);
    out[side] = REST['foot' + side].clone().sub(REST['shin' + side]).applyQuaternion(sq).add(kn).toArray();
  }
  return out;
}
const PTS = new Map();
/** A clip's leg points at phase u (kept: the build asks for the same ones often). */
function pointsAt(clip, u) {
  const k = clip + ':' + round(((u % 1) + 1) % 1, 1e5);
  let p = PTS.get(k);
  if (!p) PTS.set(k, (p = legPoints(solve(clipPose(clip, ((u % 1) + 1) % 1)))));
  return p;
}
const lerp3 = (a, b, w) => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];

/** What a take has at time t: { a, b, w, speed, turn } (its keys held past either end). */
export function takeAt(T, t) {
  const K = T.keys;
  if (t <= K[0][0] || K.length === 1) return { a: K[0][1], b: null, w: 0, speed: K[0][2], turn: K[0][3] };
  const m = K.length;
  if (t >= K[m - 1][0]) return { a: K[m - 1][1], b: null, w: 0, speed: K[m - 1][2], turn: K[m - 1][3] };
  let i = 0;
  while (i < m - 2 && t >= K[i + 1][0]) i++;
  const u = smooth((t - K[i][0]) / Math.max(1e-6, K[i + 1][0] - K[i][0]));
  const diff = K[i][1] !== K[i + 1][1];
  return { a: K[i][1], b: diff ? K[i + 1][1] : null, w: diff ? u : 0, speed: K[i][2] + (K[i + 1][2] - K[i][2]) * u, turn: K[i][3] + (K[i + 1][3] - K[i][3]) * u };
}
/** A clip's pace at a ground speed (× its own). */
export const paceOf = (clip, speed) => (MOVING[clip] ? Math.max(0.4, speed / MOVING[clip]) : 1);
/** A take's length (s). */
export function takeLength(T) {
  if (T.length) return T.length;
  if (T.loop) {
    const [, c, sp] = T.keys[0];
    return (T.cycles ?? 1) * clipInfo(c).duration / paceOf(c, sp);
  }
  return T.keys[T.keys.length - 1][0];
}

/**
 * One take sampled: its frames' clips and phases, the root path (x, z, yaw) one step before its start to its end
 * plus the furthest time ahead, and the leg points (figure space) at each step.
 */
function sampleTake(T, fps, ahead, dur) {
  const L = takeLength(T);
  const n = Math.max(2, Math.round(L * fps));
  const dt = L / n; // (a loop: exactly its length, so it joins up)
  const extra = Math.ceil(ahead / dt) + 2;
  const phase = Object.fromEntries(Object.keys(dur).map((c) => [c, 0]));
  // (one step back from the start: its phases and root before)
  const k0 = takeAt(T, 0);
  for (const c in phase) phase[c] = -(dt * paceOf(c, k0.speed)) / dur[c];
  const steps = [];
  let x = 0, z = -k0.speed * dt, yaw = -k0.turn * dt;
  for (let i = -1; i <= n + extra; i++) {
    const t = i * dt, K = takeAt(T, Math.max(0, t));
    const pa = pointsAt(K.a, phase[K.a]);
    const pb = K.b ? pointsAt(K.b, phase[K.b]) : null;
    const pts = pb ? { hips: lerp3(pa.hips, pb.hips, K.w), L: lerp3(pa.L, pb.L, K.w), R: lerp3(pa.R, pb.R, K.w) } : pa;
    steps.push({ t, x, z, yaw, pts, src: [K.a, ((phase[K.a] % 1) + 1) % 1, K.b, K.b ? ((phase[K.b] % 1) + 1) % 1 : 0, K.w] });
    // (on to the next step: the clips' phases at their pace, the root along its heading)
    for (const c in phase) phase[c] += (dt * paceOf(c, K.speed)) / dur[c];
    const h = yaw + K.turn * dt * 0.5;
    x += Math.sin(h) * K.speed * dt;
    z += Math.cos(h) * K.speed * dt;
    yaw += K.turn * dt;
  }
  return { n, dt, steps };
}
/** A figure-space point at a step into world space. */
const toWorld = (s, p) => {
  const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
  return [s.x + p[0] * c + p[2] * sn, p[1], s.z - p[0] * sn + p[2] * c];
};
/** A world vector into the root's frame at step s. */
const toRoot = (s, v) => {
  const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
  return [v[0] * c - v[2] * sn, v[1], v[0] * sn + v[2] * c];
};

/** The database (the JSON scripts/motionDb.mjs writes) from the rules' takes. */
export function buildMotionDb(rules = MOTION_RULES) {
  const fps = rules.fps, times = rules.times, ahead = times[times.length - 1];
  const clips = [...new Set(rules.takes.flatMap((T) => T.keys.map((k) => k[1])))];
  const dur = Object.fromEntries(clips.map((c) => [c, clipInfo(c).duration]));
  const takes = [], src = [], features = [], tracks = [];
  for (const T of rules.takes) {
    const { n, dt, steps } = sampleTake(T, fps, ahead, dur);
    const start = src.length / 5;
    takes.push({ name: T.name, start, count: n, loop: !!T.loop });
    const S = (i) => steps[i + 1]; // (step i; S(-1) the one before the start)
    const W = (i, k) => toWorld(S(i), S(i).pts[k]);
    const feetW = { L: [], R: [] }, ground = [];
    for (let i = 0; i < n; i++) {
      const s = S(i);
      const f = new Array(DIM).fill(0);
      // the feet's positions in the root's frame; theirs and the hips' velocities over the ground, in it
      const vel = (k) => toRoot(s, W(i + 1, k).map((v, j) => (v - W(i - 1, k)[j]) / (2 * dt)));
      f.splice(0, 3, ...s.pts.L);
      f.splice(3, 3, ...s.pts.R);
      f.splice(6, 3, ...vel('L'));
      f.splice(9, 3, ...vel('R'));
      f.splice(12, 3, ...vel('hips'));
      f[15] = s.pts.hips[1];
      // the root ahead: where, and facing which way, in its frame now
      times.forEach((tau, k) => {
        const j = S(i + Math.round(tau / dt));
        const d = toRoot(s, [j.x - s.x, 0, j.z - s.z]);
        f[16 + k * 2] = d[0];
        f[17 + k * 2] = d[2];
        f[22 + k * 2] = Math.sin(j.yaw - s.yaw);
        f[23 + k * 2] = Math.cos(j.yaw - s.yaw);
      });
      features.push(...f.map((v) => round(v)));
      src.push(clips.indexOf(s.src[0]), round(s.src[1]), s.src[2] ? clips.indexOf(s.src[2]) : -1, round(s.src[3]), round(s.src[4]));
      ground.push(takeAt(T, s.t).speed);
      feetW.L.push(W(i, 'L'));
      feetW.R.push(W(i, 'R'));
    }
    tracks.push({ loop: !!T.loop, dt, feetW, ground });
  }
  // the contacts: near the lowest any ankle goes, slow over the ground
  let minY = Infinity;
  for (const T of tracks) for (const s of ['L', 'R']) for (const p of T.feetW[s]) minY = Math.min(minY, p[1]);
  const contacts = [];
  for (const T of tracks) {
    const L = contactsOf(T.feetW.L, T.dt, 0, T.loop, rules, minY, T.ground), R = contactsOf(T.feetW.R, T.dt, 0, T.loop, rules, minY, T.ground);
    for (let i = 0; i < L.length; i++) contacts.push((L[i] ? 1 : 0) | (R[i] ? 2 : 0));
  }
  // each dimension's mean; each group's spread
  const n = src.length / 5, mean = new Array(DIM).fill(0), std = new Array(DIM).fill(1);
  for (let i = 0; i < n; i++) for (let d = 0; d < DIM; d++) mean[d] += features[i * DIM + d] / n;
  for (const [a, b] of Object.values(GROUPS)) {
    let v = 0;
    for (let d = a; d < b; d++) for (let i = 0; i < n; i++) v += (features[i * DIM + d] - mean[d]) ** 2 / n;
    const sd = Math.max(1e-3, Math.sqrt(v / (b - a)));
    for (let d = a; d < b; d++) std[d] = round(sd);
  }
  return {
    format: 'fireSim.motionDb',
    version: 1,
    kind: 'human',
    note: 'Built by node scripts/motionDb.mjs from src/files/rules/motionMatching.json (our own clips: operator/rig.js; no mocap data, decision D9). Do not edit: rebuild.',
    fps,
    times,
    clips,
    durations: Object.fromEntries(clips.map((c) => [c, round(dur[c])])),
    takes,
    src,
    features,
    contacts,
    mean: mean.map((v) => round(v)),
    std,
  };
}
