import { MAT } from './materials.js';

/**
 * Trails in the grass (PLAN3 P). Grass under a walker's feet is pressed over: the blades lie down
 * the way he walked, lighter and duller (their undersides), the more the more passes, the heavier
 * he is and the taller the grass (taller blades fold over further). It rises again over hours.
 *
 * w.trails: per ground column (the voxel grid's x, z): press (0 standing … 1 flat), the way it was
 * trodden (dir, an angle), when it was last trodden (t, the world's time) and by whom (src: a man,
 * or 'player'). The renderer lays the blades over by it (render/trees.js); the agents read it:
 * a fresh trail not of their own side is a cue to look (findTrail), and a team that has lost the
 * man it was chasing follows his trail to its freshest end (followTrail: ai/squad.js).
 */

/** Hours a pressed blade takes to rise again (e-folding). */
export const RECOVER_S = 2 * 3600;
/** A trail younger than this (s) is fresh: worth following. */
export const FRESH_S = 20 * 60;
const FOOT_R = 0.22;

function trailsOf(w) {
  if (!w.trails) {
    const n = w.nx * w.nz;
    w.trails = { press: new Float32Array(n), dir: new Float32Array(n), t: new Float32Array(n).fill(-1e9), src: new Map(), active: new Set(), version: 0, acc: 0 };
  }
  return w.trails;
}

/** Is there grass under feet at p (the floor's voxel, or blades standing on it)? Its height (voxels of blades) + 1, or 0. */
export function grassUnder(w, p) {
  const h = w.h;
  const ix = Math.floor(p[0] / h), iz = Math.floor(p[2] / h);
  if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return 0;
  const fy = Math.floor((p[1] - h * 0.5) / h);
  let n = 0;
  for (let y = Math.max(0, fy); y < Math.min(w.ny, fy + 4); y++) {
    if (w.mat[ix + w.nx * (y + w.ny * iz)] === MAT.grass) n++;
    else if (y > fy) break;
  }
  return n;
}

/** Does this world have grass at all (worth keeping trails)? (once) */
export function hasGrass(w) {
  if (w._hasGrass === undefined) {
    w._hasGrass = false;
    const G = MAT.grass;
    for (let i = 0; i < w.mat.length; i++)
      if (w.mat[i] === G) {
        w._hasGrass = true;
        break;
      }
  }
  return w._hasGrass;
}

/**
 * A walker at p (feet) having gone `dist` m along `dir` (radians, atan2(dx, dz)): the grass under
 * his feet pressed. weight kg (a man ~80, kit and all); source: who (for the agents).
 */
export function tread(w, p, dir, dist, { weight = 80, source = null } = {}) {
  if (!(dist > 0)) return 0;
  const tall = grassUnder(w, p);
  if (!tall) return 0;
  const T = trailsOf(w);
  const h = w.h;
  const k = Math.min(1, dist * 1.2 * (weight / 80) * (0.8 + 0.25 * Math.min(3, tall)));
  const n = Math.ceil(FOOT_R / h);
  const cx = Math.floor(p[0] / h), cz = Math.floor(p[2] / h);
  let done = 0;
  for (let dz = -n; dz <= n; dz++)
    for (let dx = -n; dx <= n; dx++) {
      const x = cx + dx, z = cz + dz;
      if (x < 0 || z < 0 || x >= w.nx || z >= w.nz) continue;
      const r = Math.hypot((x + 0.5) * h - p[0], (z + 0.5) * h - p[2]);
      if (r > FOOT_R + h * 0.5) continue;
      const j = x + w.nx * z;
      const f = 1 - 0.5 * Math.min(1, r / (FOOT_R + h * 0.5));
      T.press[j] = Math.min(1, T.press[j] + k * f);
      T.dir[j] = dir;
      T.t[j] = w.time ?? 0;
      if (source != null) T.src.set(j, source);
      T.active.add(j);
      done++;
    }
  if (done) T.version++;
  return done;
}

/** Every step: the pressed grass rising again (checked once a second). */
export function stepTrails(w, dt) {
  const T = w.trails;
  if (!T?.active.size) return;
  T.acc += dt;
  if (T.acc < 1) return;
  const f = Math.exp(-T.acc / RECOVER_S);
  T.acc = 0;
  for (const j of T.active) {
    T.press[j] *= f;
    if (T.press[j] < 0.01) {
      T.press[j] = 0;
      T.active.delete(j);
      T.src.delete(j);
    }
  }
  T.version++;
}

/** The trail at (x, z): { press, dir, age (s), src } or null. */
export function trailAt(w, x, z) {
  const T = w.trails;
  if (!T) return null;
  const ix = Math.floor(x / w.h), iz = Math.floor(z / w.h);
  if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return null;
  const j = ix + w.nx * iz;
  if (!(T.press[j] > 0)) return null;
  return { press: T.press[j], dir: T.dir[j], age: (w.time ?? 0) - T.t[j], src: T.src.get(j) ?? null };
}

/**
 * The freshest trail within r m of p that counts (ignore(src) → true: his own side's, his own):
 * { p: [x, y, z], age, dir, src, press } or null. Pressed enough to be seen (minPress), fresh.
 */
export function findTrail(w, p, r = 4, { ignore = null, maxAge = FRESH_S, minPress = 0.25 } = {}) {
  const T = w.trails;
  if (!T?.active.size) return null;
  const h = w.h;
  let best = null;
  const now = w.time ?? 0;
  const consider = (j) => {
    if (T.press[j] < minPress) return;
    const age = now - T.t[j];
    if (age > maxAge) return;
    const src = T.src.get(j) ?? null;
    if (ignore && ignore(src)) return;
    const x = ((j % w.nx) + 0.5) * h, z = (Math.floor(j / w.nx) + 0.5) * h;
    if (Math.hypot(x - p[0], z - p[2]) > r) return;
    if (!best || age < best.age) best = { p: [x, p[1], z], age, dir: T.dir[j], src, press: T.press[j], j };
  };
  // (few active cells: all of them; many: the square round p)
  const n = Math.ceil(r / h);
  if (T.active.size < (2 * n + 1) ** 2) for (const j of T.active) consider(j);
  else {
    const cx = Math.floor(p[0] / h), cz = Math.floor(p[2] / h);
    for (let z = Math.max(0, cz - n); z <= Math.min(w.nz - 1, cz + n); z++) for (let x = Math.max(0, cx - n); x <= Math.min(w.nx - 1, cx + n); x++) consider(x + w.nx * z);
  }
  return best;
}

/**
 * Follow a trail from p the way it gets fresher (towards whoever made it), up to `reach` m:
 * step by step to the freshest trodden ground a metre or so ahead. Returns { p (its end), age (at
 * the end), path: [[x, z]…], length } or null (no trail at p).
 */
export function followTrail(w, p, { ignore = null, maxAge = FRESH_S, reach = 25, minPress = 0.2 } = {}) {
  const start = findTrail(w, p, 2.5, { ignore, maxAge, minPress });
  if (!start) return null;
  const T = w.trails, h = w.h, now = w.time ?? 0;
  let cur = [start.p[0], start.p[2]], t = now - start.age, len = 0;
  const path = [cur.slice()];
  const seen = new Set([start.j]);
  for (let s = 0; s < 200 && len < reach; s++) {
    let next = null, nt = t - 1e-6;
    const n = Math.ceil(1.4 / h);
    const cx = Math.floor(cur[0] / h), cz = Math.floor(cur[1] / h);
    for (let z = cz - n; z <= cz + n; z++)
      for (let x = cx - n; x <= cx + n; x++) {
        if (x < 0 || z < 0 || x >= w.nx || z >= w.nz) continue;
        const j = x + w.nx * z;
        if (seen.has(j) || T.press[j] < minPress || T.t[j] < nt) continue;
        const d = Math.hypot((x + 0.5) * h - cur[0], (z + 0.5) * h - cur[1]);
        if (d < 0.5 || d > 1.4) continue;
        if (ignore && ignore(T.src.get(j) ?? null)) continue;
        if (now - T.t[j] > maxAge) continue;
        next = [(x + 0.5) * h, (z + 0.5) * h, j];
        nt = T.t[j];
      }
    if (!next) break;
    len += Math.hypot(next[0] - cur[0], next[1] - cur[1]);
    // (the cells passed over: not stepped back onto)
    for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) seen.add(x + w.nx * z);
    seen.add(next[2]);
    cur = [next[0], next[1]];
    t = nt;
    path.push(cur.slice());
  }
  return { p: [cur[0], p[1], cur[1]], age: now - t, path, length: len };
}
