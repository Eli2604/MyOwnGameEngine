import RULES from '../files/rules/hairStyles.json' with { type: 'json' };
import { HairSwing, swingParams, SWING } from '../sim/hairSwing.js';

/**
 * Long hair that follows the head (FEAT-289, WP-HAIR3). The hair that hangs below the nape is skinned to a few light chains
 * (a ring of `sim.chains` round the neck, each `sim.links` links down to the lowest tip), not to the head, neck and chest by
 * height: turned, the head takes its chains' roots with it, each link turned by the head's twist about the vertical and a
 * share of its swing (the tips keep more of gravity), pushed out of the body's colliders and kept at its length; close up
 * with a little inertia (verlet towards that pose), further off the pose alone, far off without the colliders (the level of
 * detail: hairStyles.json sim.modes by the groom's mode). The cards are skinned to the links (their own bones, after the
 * figure's) by the vertex's angle round the neck and its height, so a turned head no longer shears the hair over the
 * shoulders. And the colliders: the ragdoll's capsules, the torso's fitted to the back (an elliptic section, its own cap:
 * collide.fit), a coat's collar and its thickness when worn (collide.worn). Pure (no three.js).
 *
 *   bodyColliders(ragdoll, C)             → the colliders the hair rests on (figure space, the bind)
 *   wornColliders(templates, cols, C)     → those with what he wears (a collar, a thicker torso)
 *   pushOut(p, c, pad) / depthIn(p, c)    → p pushed out of one collider (→ moved) / how far inside it (m, > 0 inside)
 *   heightSkin(q, B)                      → the cards' old skin by height (head, neck, chest)
 *   chainRest(polys, caps)                → the chains from the guides (figure space polylines) or null (nothing hangs)
 *   chainSkin(q, ch, B)                   → a vertex's skin: the head above the chains' root, the links below
 *   HairChainSim                          → step(dt, headSkin, chestSkin, colliders, mode, env): the links' bone matrices (figure space)
 *
 * WP-HAIRSWING: env (his figure's world matrix, the wind at him, his style, wet and shelter, the swing's level) swings the
 * links by his body's motion through the world (a walk's bob, a run, a jump, a turn) and blows them in the wind (sim/hairSwing.js,
 * hairSwing.json): close up every link sprung, the middle rungs one spring for all, none far off; then kept at their length
 * and out of the colliders as before. Without env (or level none) the chains are WP-HAIR3's.
 *
 * WP-HAIRCHAINS (hairStyles.json locks): the hair that hangs above the ring (a fringe, a bob's sides, a bun's or an updo's
 * coil) and a long beard's hanging cards swing on short chains of their own rooted on the head, in classes:
 *   headColliders(fromHead, fromHeadDir)  → the skull and the neck under the chin (figure space, the bind; on their bones)
 *   scalpLockGroups(polys, o)             → the scalp's locks (fringe, lock) from the guides (figure space) that miss the ring
 *   knotGroup(tie, axis, roll, knot)      → a bun's or an updo's one chain from its tie through its coil
 *   beardLockGroups(B)                    → a long beard's locks from its hanging cards (beardCardArrays's)
 *   lockRest(groups, caps, o)             → { kind: 'locks', N, K, sets: [{ cls, off, ch }], key } or null
 *   lockSkin(q, L, B, base)               → a vertex's skin with the locks (base: its skin without them)
 *   lockSims(L) / lockBase(B, L)          → a HairChainSim a class (its own sim numbers) / the locks' first bone
 */
export const SIM = RULES.sim;
export const LOCKS = RULES.locks;
/** (WP-HAIRCHAINS) The bones a scalp rig has: the ring's (always), then the locks' (always LOCKS.max chains). */
export const RING_BONES = SIM.chains * SIM.links;
export const LOCK_BONES = LOCKS.max * LOCKS.links;
export const BEARD_BONES = LOCKS.beardMax * LOCKS.links;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* ---------- the colliders ---------- */
/** A collider's frame: its axis u (a → b), its length, ex (figure x at the bind, across), ez (its depth). */
function frame(c) {
  const ab = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]], L = Math.hypot(...ab) || 1e-6;
  const u = ab.map((x) => x / L);
  let ex = c.ex ?? [1, 0, 0];
  ex = ex.map((x, k) => x - u[k] * dot(ex, u));
  if (Math.hypot(...ex) < 1e-4) ex = [0, 0, 1];
  ex = norm(ex);
  return { ...c, u, L, ex, ez: cross(ex, u) };
}
/**
 * The colliders the hair falls onto (figure space, the bind): the ragdoll's parts named in collide.parts (each radius × its
 * scale: round), the torso's (and any in collide.fit) shape fitted to the body: a, b its axis, rx across, rz deep, ry its
 * caps' height; each on its bone (fit's, else the part's, else its name).
 */
export function bodyColliders(ragdoll, C = RULES.collide) {
  const out = [];
  for (const [name, k] of Object.entries(C.parts)) {
    const p = ragdoll?.parts?.[name];
    if (!p) continue;
    const r = p.r ?? p.radius * k, F = C.fit?.[name] ?? {};
    out.push(frame({ name, bone: F.bone ?? p.bone ?? name, a: F.a ?? p.a, b: F.b ?? p.b, rx: F.rx ?? r, rz: F.rz ?? r, ry: F.ry ?? r, cap: F.cap ?? true }));
  }
  return out;
}
/** The colliders with what he wears (collide.worn by garment template): its collar (an open elliptic cylinder) and the torso thicker by its pad. */
export function wornColliders(templates, cols, C = RULES.collide) {
  const W = (templates ?? []).map((t) => C.worn?.[t]).filter(Boolean);
  if (!W.length) return cols;
  const pad = Math.max(0, ...W.map((w) => w.torso ?? 0));
  const out = cols.map((c) => (c.name === 'torso' && pad > 0 ? { ...c, rx: c.rx + pad, rz: c.rz + pad, ry: c.ry + pad } : c));
  // (the tallest collar of what he wears)
  const K = W.filter((w) => w.collar).sort((x, y) => y.collar.b[1] - x.collar.b[1])[0]?.collar;
  if (K) out.push(frame({ name: 'collar', bone: K.bone ?? 'chest', a: K.a, b: K.b, rx: K.rx, rz: K.rz, ry: K.rz, cap: false }));
  return out;
}
/** The collider moved by a 4 × 4 (column-major, figure space): its points and its frame. */
export function movedCollider(c, M) {
  const P = (p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
  const D = (v) => norm([M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]]);
  const a = P(c.a), b = P(c.b);
  return { ...c, a, b, u: D(c.u), ex: D(c.ex), ez: D(c.ez) };
}
/**
 * (WP-CLOTHCOST) movedCollider written into o (made from c the first time; then only its a, b, u, ex, ez rewritten, the same
 * sums): the hair's step moves its colliders each frame without making new ones. → o.
 */
export function movedColliderInto(o, c, M) {
  o ??= { ...c, a: [0, 0, 0], b: [0, 0, 0], u: [0, 0, 0], ex: [0, 0, 0], ez: [0, 0, 0] };
  pointInto(c.a, o.a, M);
  pointInto(c.b, o.b, M);
  dirInto(c.u, o.u, M);
  dirInto(c.ex, o.ex, M);
  dirInto(c.ez, o.ez, M);
  return o;
}
function pointInto(s, d, M) {
  const x = s[0], y = s[1], z = s[2];
  d[0] = M[0] * x + M[4] * y + M[8] * z + M[12];
  d[1] = M[1] * x + M[5] * y + M[9] * z + M[13];
  d[2] = M[2] * x + M[6] * y + M[10] * z + M[14];
}
function dirInto(s, d, M) {
  const x = M[0] * s[0] + M[4] * s[1] + M[8] * s[2], y = M[1] * s[0] + M[5] * s[1] + M[9] * s[2], z = M[2] * s[0] + M[6] * s[1] + M[10] * s[2];
  const l = Math.hypot(x, y, z) || 1;
  (d[0] = x / l), (d[1] = y / l), (d[2] = z / l);
}
// (p in the collider's frame, normalized by its radii: e < 1 inside)
function local(p, c, pad) {
  const d = [p[0] - c.a[0], p[1] - c.a[1], p[2] - c.a[2]];
  const s = dot(d, c.u), Rx = c.rx + pad, Rz = c.rz + pad, Ry = c.ry + pad;
  let ds = 0;
  if (s < 0 || s > c.L) {
    if (!c.cap) return null;
    ds = s < 0 ? s : s - c.L;
  }
  const px = dot(d, c.ex), pz = dot(d, c.ez);
  return { s: clamp(s, 0, c.L), px, pz, ds, Rx, Rz, Ry, e: Math.sqrt((px / Rx) ** 2 + (pz / Rz) ** 2 + (ds / Ry) ** 2) };
}
/** p (figure space) pushed out of the collider by pad (radially in its normalized frame: a round capsule's nearest point). → whether it moved. */
export function pushOut(p, c, pad = 0) {
  // (inline, no garbage: called for every link and collider each frame)
  const a = c.a, u = c.u, ex = c.ex, ez = c.ez, dx = p[0] - a[0], dy = p[1] - a[1], dz = p[2] - a[2];
  const R = Math.max(c.rx, c.rz, c.ry) + pad;
  // (a quick reject: further from its axis's middle than half its length and its largest radius)
  const hl = c.L * 0.5, mx = dx - u[0] * hl, my = dy - u[1] * hl, mz = dz - u[2] * hl;
  if (mx * mx + my * my + mz * mz > (hl + R) * (hl + R)) return false;
  let s = dx * u[0] + dy * u[1] + dz * u[2], ds = 0;
  if (s < 0 || s > c.L) {
    if (!c.cap) return false;
    ds = s < 0 ? s : s - c.L;
    s = s < 0 ? 0 : c.L;
  }
  const Rx = c.rx + pad, Rz = c.rz + pad, Ry = c.ry + pad;
  let px = dx * ex[0] + dy * ex[1] + dz * ex[2], pz = dx * ez[0] + dy * ez[1] + dz * ez[2];
  const e = Math.sqrt((px / Rx) * (px / Rx) + (pz / Rz) * (pz / Rz) + (ds / Ry) * (ds / Ry));
  if (e >= 1) return false;
  if (e < 1e-6) (px = 0), (pz = -Rz), (ds = 0);
  else (px /= e), (pz /= e), (ds /= e);
  const t = s + ds;
  for (let k = 0; k < 3; k++) p[k] = a[k] + u[k] * t + ex[k] * px + ez[k] * pz;
  return true;
}
const _t = [0, 0, 0];
/**
 * p pushed out of all the colliders at once (each one's push from the same point, summed, a few times over): in the crease
 * between two (the torso and an arm) it goes out between them, and it moves as smoothly as p does (one after another, the
 * pushes flipped it from one to the other frame by frame). → whether it moved.
 */
export function pushAll(p, cols, pad = 0, passes = 3) {
  let moved = false;
  for (let it = 0; it < passes; it++) {
    let x = 0, y = 0, z = 0, any = false;
    for (const c of cols) {
      _t[0] = p[0];
      _t[1] = p[1];
      _t[2] = p[2];
      if (!pushOut(_t, c, pad)) continue;
      any = true;
      x += _t[0] - p[0];
      y += _t[1] - p[1];
      z += _t[2] - p[2];
    }
    if (!any) break;
    p[0] += x;
    p[1] += y;
    p[2] += z;
    moved = true;
  }
  return moved;
}
/** How far p (figure space) is outside the nearest of the colliders (m, roughly: < 0 inside; Infinity with none near). */
export function clearOf(p, caps) {
  let best = Infinity;
  for (const c of caps) {
    const q = local(p, c, 0);
    if (q) best = Math.min(best, (q.e - 1) * Math.min(q.Rx, q.Rz, q.Ry));
  }
  return best;
}
/** How far p (figure space) is inside the collider (m, > 0 inside; a round capsule's own depth). */
export function depthIn(p, c) {
  const q = local(p, c, 0);
  if (!q) return -Infinity;
  return (1 - q.e) * Math.min(q.Rx, q.Rz, q.Ry);
}

/* ---------- the skin ---------- */
/** The cards' skin by height (figure m, bind): the head above, the chest below, the neck between (hairStyles.json skin). */
export function heightSkin(q, B, SK = RULES.skin) {
  const wH = sstep(SK.head[0], SK.head[1], q[1]), wC = sstep(SK.chest[0], SK.chest[1], q[1]), wN = Math.max(0, 1 - wH - wC);
  const W = [[B.head, wH], [B.neck, wN], [B.chest, wC]].filter((e) => e[1] > 1e-4).sort((x, y) => y[1] - x[1]);
  const s = W.reduce((x, e) => x + e[1], 0) || 1;
  return W.map(([b, w]) => [b, w / s]);
}

/* ---------- the chains ---------- */
const TAU = 2 * Math.PI;
/** The angle round the neck's axis (atan2(x, z): 0 in front, a half behind) as a share of the ring, 0..1. */
const ringAt = (x, z, S) => (((Math.atan2(x - S.axis[0], z - S.axis[1]) / TAU) % 1) + 1) % 1;
/**
 * The chains from the guides: polys (figure space polylines, the bind). The ring's K chains at the angles i / K round the neck,
 * each N links from the root's height (sim.rootY) down to the lowest point of any guide, a level every dy: each level's point
 * the mean of where the guides cross that height near its angle (a hat over the neighbouring chains' angles), a chain with
 * none straight down from its last; then kept out of the body's colliders (caps), so at rest none moves. Each point's own pad
 * (pads): how much nearer the body the guides about it lie than it does (+ sim.spread for the cards round them), so the hair
 * under it, kept out by it, stays out of the body. null where no guide hangs below the root by sim.minDrop (a bun, an updo,
 * a bob above the chin).
 */
export function chainRest(polys, caps = [], S = SIM, pad = RULES.collide.pad) {
  const K = S.chains, N = S.links, y0 = S.rootY;
  let ymin = Infinity;
  for (const L of polys) for (const p of L) ymin = Math.min(ymin, p[1]);
  if (!(ymin < y0 - S.minDrop)) return null;
  const dy = (y0 - ymin) / N;
  const acc = new Float64Array(K * (N + 1) * 4);
  for (const L of polys)
    for (let s = 1; s < L.length; s++) {
      const p = L[s - 1], q = L[s];
      if (p[1] === q[1]) continue;
      const j0 = Math.ceil((y0 - Math.max(p[1], q[1])) / dy), j1 = Math.floor((y0 - Math.min(p[1], q[1])) / dy);
      for (let j = Math.max(0, j0); j <= Math.min(N, j1); j++) {
        const y = y0 - j * dy, t = (y - p[1]) / (q[1] - p[1]);
        if (t < 0 || t > 1) continue;
        const x = p[0] + (q[0] - p[0]) * t, z = p[2] + (q[2] - p[2]) * t;
        const f = ringAt(x, z, S) * K, i0 = Math.floor(f) % K, w = f - Math.floor(f);
        for (const [i, wi] of [[i0, 1 - w], [(i0 + 1) % K, w]]) {
          if (wi < 1e-4) continue;
          const o = (i * (N + 1) + j) * 4;
          acc[o] += x * wi;
          acc[o + 1] += y * wi;
          acc[o + 2] += z * wi;
          acc[o + 3] += wi;
        }
      }
    }
  const pts = new Float32Array(K * (N + 1) * 3), used = new Uint8Array(K * N);
  for (let i = 0; i < K; i++)
    for (let j = 0; j <= N; j++) {
      const o = (i * (N + 1) + j) * 4, v = (i * (N + 1) + j) * 3, w = acc[o + 3];
      if (w > S.minWeight) {
        pts.set([acc[o] / w, y0 - j * dy, acc[o + 2] / w], v);
        if (j > 0) used[i * N + j - 1] = 1;
        if (j < N) used[i * N + j] = 1;
      } else if (j === 0) {
        const a = (i / K) * TAU;
        pts.set([S.axis[0] + Math.sin(a) * S.rootR, y0, S.axis[1] + Math.cos(a) * S.rootR], v);
      } else pts.set([pts[v - 3], y0 - j * dy, pts[v - 1]], v);
      // (kept out of the body at rest, as the cards are)
      if (j > 0) {
        const p = [pts[v], pts[v + 1], pts[v + 2]];
        for (let it = 0; it < 3; it++) {
          let moved = false;
          for (const c of caps) moved = pushOut(p, c, pad) || moved;
          if (!moved) break;
        }
        pts.set(p, v);
      }
    }
  // (each point's pad: the nearest guide point about it to the body, against its own clearance)
  const near = new Float64Array(K * (N + 1)).fill(Infinity);
  for (const L of polys)
    for (const p of L) {
      if (p[1] > y0) continue;
      const j = Math.round((y0 - p[1]) / dy), i = Math.round(ringAt(p[0], p[2], S) * K) % K;
      if (j < 0 || j > N) continue;
      const c = clearOf(p, caps);
      if (c < near[i * (N + 1) + j]) near[i * (N + 1) + j] = c;
    }
  const pads = new Float32Array(K * (N + 1));
  for (let k = 0; k < K * (N + 1); k++) {
    if (!(near[k] < Infinity)) continue;
    const c = clearOf([pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]], caps);
    if (c < Infinity) pads[k] = Math.max(0, c - Math.max(0, near[k]) + S.spread);
  }
  // (and each point out of the colliders by the pad the simulation keeps it out by, so at rest it does not move)
  for (let k = 0; k < K * (N + 1); k++) {
    if (k % (N + 1) === 0) continue;
    const p = [pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]];
    if (pushAll(p, caps, S.pad + pads[k], 4)) pts.set(p, k * 3);
  }
  let h = 2166136261;
  for (let k = 0; k < pts.length; k++) h = Math.imul(h ^ Math.round(pts[k] * 1e4), 16777619);
  const chainUsed = Array.from({ length: K }, (_, i) => used.subarray(i * N, i * N + N).some((x) => x));
  return { K, N, y0, dy, axis: S.axis.slice(), pts, pads, used, chainUsed, key: (h >>> 0).toString(36) };
}
/**
 * A vertex's skin (q figure space, bind) with the chains: above their root's height the head, neck and chest by height; below
 * it the links by its angle round the neck (the two chains either side) and its height (the two links either side of the
 * link's middle), the head's share fading in over sim.band under the root. B { head, neck, chest, nFig (the figure's bones:
 * the links' bones after them, chain i link j at nFig + i × N + j) }. → [[bone, weight]] (≤ 4, summing to 1).
 */
export function chainSkin(q, ch, B, S = SIM) {
  if (!ch || q[1] >= ch.y0) return heightSkin(q, B);
  const K = ch.K, N = ch.N, nF = B.nFig;
  const f = ringAt(q[0], q[2], S) * K, i0 = Math.floor(f) % K, i1 = (i0 + 1) % K, wa = f - Math.floor(f);
  const lv = (ch.y0 - q[1]) / ch.dy - 0.5, jA = clamp(Math.floor(lv), 0, N - 1), jB = clamp(jA + 1, 0, N - 1), wl = jA === jB ? 0 : clamp(lv - jA);
  const k = 1 - sstep(ch.y0 - S.band, ch.y0, q[1]);
  const W = [];
  const add = (b, w) => {
    if (w < 1e-4) return;
    const e = W.find((x) => x[0] === b);
    if (e) e[1] += w;
    else W.push([b, w]);
  };
  add(B.head, 1 - k);
  for (const [i, wi] of [[i0, 1 - wa], [i1, wa]]) {
    add(nF + i * N + jA, wi * (1 - wl) * k);
    add(nF + i * N + jB, wi * wl * k);
  }
  W.sort((x, y) => y[1] - x[1]);
  const top = W.slice(0, 4), s = top.reduce((x, e) => x + e[1], 0) || 1;
  return top.map(([b, w]) => [b, w / s]);
}

/* ---------- the simulation ---------- */
// (quaternions [x, y, z, w])
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qInv = (a) => [-a[0], -a[1], -a[2], a[3]];
function qNorm(a) {
  const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l, a[3] / l];
}
/** The share t of the turn q (from none). */
function qPow(q, t) {
  const w = clamp(q[3], -1, 1), s = q[3] < 0 ? -1 : 1, a = Math.acos(w * s), sa = Math.sin(a);
  if (sa < 1e-6) return [0, 0, 0, 1];
  const k = Math.sin(a * t) / sa;
  return qNorm([q[0] * s * k, q[1] * s * k, q[2] * s * k, Math.cos(a * t)]);
}
function qRot(q, v) {
  const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
/** The shortest turn taking unit a onto unit b. */
function qArc(a, b) {
  const d = dot(a, b);
  if (d < -0.9999) {
    const ax = norm(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]));
    return [ax[0], ax[1], ax[2], 0];
  }
  const c = cross(a, b);
  return qNorm([c[0], c[1], c[2], 1 + d]);
}
/** A 4 × 4's turn (column-major; its scale taken off). */
export function matQuat(m) {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1, sy = Math.hypot(m[4], m[5], m[6]) || 1, sz = Math.hypot(m[8], m[9], m[10]) || 1;
  const m11 = m[0] / sx, m12 = m[4] / sy, m13 = m[8] / sz, m21 = m[1] / sx, m22 = m[5] / sy, m23 = m[9] / sz, m31 = m[2] / sx, m32 = m[6] / sy, m33 = m[10] / sz;
  const tr = m11 + m22 + m33;
  let q;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q = [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s];
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    q = [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s];
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    q = [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    q = [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s];
  }
  return qNorm(q);
}
const mulP = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
const lerp = (r, t) => r[0] + (r[1] - r[0]) * t;
/** A unit quaternion as a 3 × 3 (column-major) into out at o. */
function quatMat3(q, out, o) {
  const [x, y, z, w] = q;
  out[o] = 1 - 2 * (y * y + z * z);
  out[o + 1] = 2 * (x * y + z * w);
  out[o + 2] = 2 * (x * z - y * w);
  out[o + 3] = 2 * (x * y - z * w);
  out[o + 4] = 1 - 2 * (x * x + z * z);
  out[o + 5] = 2 * (y * z + x * w);
  out[o + 6] = 2 * (x * z + y * w);
  out[o + 7] = 2 * (y * z - x * w);
  out[o + 8] = 1 - 2 * (x * x + y * y);
}
/** The colliders that may reach a chain's pose (T from o0, N links): a sphere round its points against each one's. → out (reused). */
function nearCols(cols, T, o0, N, out) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let j = 1; j <= N; j++) {
    const a = o0 + j * 3;
    x0 = Math.min(x0, T[a]), y0 = Math.min(y0, T[a + 1]), z0 = Math.min(z0, T[a + 2]);
    x1 = Math.max(x1, T[a]), y1 = Math.max(y1, T[a + 1]), z1 = Math.max(z1, T[a + 2]);
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, rr = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.12;
  out.length = 0;
  for (const c of cols) {
    const hl = c.L * 0.5, mx = c.a[0] + c.u[0] * hl - cx, my = c.a[1] + c.u[1] * hl - cy, mz = c.a[2] + c.u[2] * hl - cz;
    const R = hl + Math.max(c.rx, c.rz, c.ry) + rr;
    if (mx * mx + my * my + mz * mz < R * R) out.push(c);
  }
  return out;
}

/**
 * The chains' simulation (figure space). step(dt, headSkin (the head bone's skinning matrix: its pose × its bind's inverse,
 * column-major 16), chestSkin (the chest's: the body the hair rests on; the head's turn is taken against it), colliders (moved
 * to the pose: movedCollider), mode 'dyn' | 'settle' | 'rigid') → this.mats: each link's
 * bone matrix (its point now, its turn; column-major 16 a link, chain i link j at (i × N + j) × 16); its bind is the
 * translation to its rest point (inverse: restInverse(i, j)). At rest (the head in its bind, nothing in the way) every link
 * is its rest: the cards as built.
 */
export class HairChainSim {
  constructor(ch, S = SIM) {
    this.ch = ch;
    this.S = S;
    const K = ch.K, N = ch.N;
    this.r = Float64Array.from(ch.pts);
    this.p = Float64Array.from(ch.pts);
    this.prev = Float64Array.from(ch.pts);
    this.T = new Float64Array(ch.pts.length);
    this.len = new Float64Array(K * N);
    this.dir = new Float64Array(K * N * 3);
    for (let i = 0; i < K; i++)
      for (let j = 0; j < N; j++) {
        const a = (i * (N + 1) + j) * 3, b = a + 3;
        const d = [this.r[b] - this.r[a], this.r[b + 1] - this.r[a + 1], this.r[b + 2] - this.r[a + 2]], l = Math.hypot(...d) || 1e-6;
        this.len[i * N + j] = l;
        this.dir.set([d[0] / l, d[1] / l, d[2] / l], (i * N + j) * 3);
      }
    this.Bq = Array.from({ length: N }, () => [0, 0, 0, 1]);
    this.Bm = new Float64Array(N * 9);
    for (let j = 0; j < N; j++) this.Bm.set([1, 0, 0, 0, 1, 0, 0, 0, 1], j * 9);
    this._q = [0, 0, 0];
    this._near = [];
    this.mats = new Float32Array(K * N * 16);
    this.fresh = true;
    this.steps = 0;
    this.write();
  }
  /** The inverse of link (i, j)'s bind: a translation by minus its rest point (column-major 16). */
  restInverse(i, j) {
    const o = (i * (this.ch.N + 1) + j) * 3;
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -this.r[o], -this.r[o + 1], -this.r[o + 2], 1];
  }
  /**
   * (WP-HAIRSWING) The swing's state: env { world (his figure's world matrix, column-major 16), wind ([x, y, z, gust] m/s
   * world), style, wet (0..1), shelter (× the wind), level ('chain' | 'sway' | 'none': sim/hairSwing.js swingLevel) }. A new
   * level starts again from the pose.
   */
  swingFor(env) {
    const lv = env?.world && env.level && env.level !== 'none' ? env.level : 'none';
    if (lv !== this.swingLevel || this.fresh) {
      this.swingLevel = lv;
      this.swing = lv === 'chain' ? new HairSwing(this.ch.K * this.ch.N) : lv === 'sway' ? new HairSwing(1) : null;
      this.sway = [0, 0, 0];
    }
    return this.swing;
  }
  step(dt, head, chest = null, cols = [], mode = 'settle', env = null) {
    const { K, N } = this.ch, S = this.S, r = this.r, p = this.p, prev = this.prev, T = this.T, pads = this.ch.pads;
    // (WP-HAIRSWING: the hair swung by his body's motion through the world and blown by the wind, by the level of detail)
    const sw = this.swingFor(env), hs = Math.min(Math.max(dt, 0), 1 / 20);
    // (WP-HAIRCHAINS: a lock class's own swing where hairSwing.json has one: a fringe, a knot, a beard; else his style's)
    if (sw) sw.begin(hs, env.world, env.wind, swingParams(this.swingStyle ?? env.style, env.wet ?? 0), { shelter: env.shelter ?? 1 });
    const chainSw = sw && this.swingLevel === 'chain', sway = sw && this.swingLevel === 'sway' ? this.sway : null;
    const q2 = (this._q2 ??= [0, 0, 0]), Lp = (this._Lp ??= new Float64Array(N + 1)), Ld = (this._Ld ??= new Float64Array((N + 1) * 3));
    let tipN = 0, tx = 0, ty = 0, tz = 0;
    // (the head's turn against his chest: its twist about the chest's vertical and the swing that is the rest of it; each link
    // turned with the chest and by its shares of those)
    const qc = chest ? matQuat(chest) : [0, 0, 0, 1], qh = qMul(qInv(qc), matQuat(head));
    const qt = qNorm([0, qh[1], 0, qh[3]]), qs = qMul(qh, qInv(qt)), Bm = this.Bm;
    for (let j = 0; j < N; j++) {
      const u = (j + 0.5) / N;
      this.Bq[j] = qMul(qc, qMul(qPow(qs, lerp(S.follow, u)), qPow(qt, lerp(S.twist, u))));
      quatMat3(this.Bq[j], Bm, j * 9);
    }
    const h = Math.min(Math.max(dt, 0), 1 / 20), live = mode === 'dyn' && !this.fresh && h > 0;
    // (the colliders near each chain: its rest's reach round its root, moved with the head)
    const q = this._q;
    for (let i = 0; i < K; i++) {
      const o0 = i * (N + 1) * 3;
      // the pose: the root on the head, each link turned by its base turn
      T[o0] = head[0] * r[o0] + head[4] * r[o0 + 1] + head[8] * r[o0 + 2] + head[12];
      T[o0 + 1] = head[1] * r[o0] + head[5] * r[o0 + 1] + head[9] * r[o0 + 2] + head[13];
      T[o0 + 2] = head[2] * r[o0] + head[6] * r[o0 + 1] + head[10] * r[o0 + 2] + head[14];
      for (let j = 0; j < N; j++) {
        const a = o0 + j * 3, m = j * 9, dx = r[a + 3] - r[a], dy = r[a + 4] - r[a + 1], dz = r[a + 5] - r[a + 2];
        T[a + 3] = T[a] + Bm[m] * dx + Bm[m + 3] * dy + Bm[m + 6] * dz;
        T[a + 4] = T[a + 1] + Bm[m + 1] * dx + Bm[m + 4] * dy + Bm[m + 7] * dz;
        T[a + 5] = T[a + 2] + Bm[m + 2] * dx + Bm[m + 5] * dy + Bm[m + 8] * dz;
      }
      // (the lower links resting on his body: drawn towards where his chest takes their rest points, by sim.anchor down the chain)
      if (chest && S.anchor)
        for (let j = 1; j <= N; j++) {
          const a = o0 + j * 3, w = lerp(S.anchor, j / N);
          if (w <= 0) continue;
          const x = r[a], y = r[a + 1], z = r[a + 2];
          T[a] += (chest[0] * x + chest[4] * y + chest[8] * z + chest[12] - T[a]) * w;
          T[a + 1] += (chest[1] * x + chest[5] * y + chest[9] * z + chest[13] - T[a + 1]) * w;
          T[a + 2] += (chest[2] * x + chest[6] * y + chest[10] * z + chest[14] - T[a + 2]) * w;
        }
      // (the pose itself kept out of the body: drawn towards a point inside it, the links fought the colliders and jumped)
      let hit = mode === 'rigid' || !this.ch.chainUsed[i] ? null : nearCols(cols, T, o0, N, this._near);
      if (hit?.length)
        for (let j = 1; j <= N; j++) {
          const a = o0 + j * 3;
          q[0] = T[a];
          q[1] = T[a + 1];
          q[2] = T[a + 2];
          if (pushAll(q, hit, S.pad + (pads?.[i * (N + 1) + j] ?? 0), 2)) (T[a] = q[0]), (T[a + 1] = q[1]), (T[a + 2] = q[2]);
        }
      for (let j = 0; j <= N; j++) {
        const a = o0 + j * 3;
        if (j > 0 && live) {
          // (a little inertia: each link's free point (prev, before the colliders) eased towards the pose, the more the nearer
          // the root; a verlet's speed carried it on over the shoulders and it swung there frame by frame)
          const k = 1 - Math.pow(1 - lerp(S.stiff, (j - 1) / Math.max(1, N - 1)), h * 60);
          for (let m = 0; m < 3; m++) prev[a + m] += (T[a + m] - prev[a + m]) * k;
          // (never further from the pose than sim.lag)
          const dx = prev[a] - T[a], dy = prev[a + 1] - T[a + 1], dz = prev[a + 2] - T[a + 2], dl = Math.hypot(dx, dy, dz);
          if (dl > S.lag) (prev[a] = T[a] + (dx / dl) * S.lag), (prev[a + 1] = T[a + 1] + (dy / dl) * S.lag), (prev[a + 2] = T[a + 2] + (dz / dl) * S.lag);
          for (let m = 0; m < 3; m++) p[a + m] = prev[a + m];
        } else for (let m = 0; m < 3; m++) p[a + m] = prev[a + m] = T[a + m];
      }
      // (WP-HAIRSWING) the swing: close up each link's free point sprung towards this pose (sim/hairSwing.js), kept no
      // longer than the pose's link from the link above (the swing turns the chain, it does not stretch it; slack it may
      // be); the middle rungs one spring for all of his hair, each link moved by its share down the chain (its offset from
      // the last step: no pass of its own)
      let swung = false;
      if (this.ch.chainUsed[i] && (chainSw || sway)) {
        for (let j = 1; j <= N; j++) {
          const a = o0 + j * 3;
          Lp[j] = Math.hypot(p[a] - p[a - 3], p[a + 1] - p[a - 2], p[a + 2] - p[a - 1]);
          const l = Lp[j] || 1e-6;
          Ld[j * 3] = (p[a] - p[a - 3]) / l;
          Ld[j * 3 + 1] = (p[a + 1] - p[a - 2]) / l;
          Ld[j * 3 + 2] = (p[a + 2] - p[a - 1]) / l;
        }
        tipN++;
        tx += p[o0 + N * 3];
        ty += p[o0 + N * 3 + 1];
        tz += p[o0 + N * 3 + 2];
        for (let j = 1; j <= N; j++) {
          const a = o0 + j * 3;
          if (chainSw) {
            q[0] = p[a];
            q[1] = p[a + 1];
            q[2] = p[a + 2];
            sw.point(i * N + j - 1, q, j / N, i, q2);
            let ex = q2[0] - p[a - 3], ey = q2[1] - p[a - 2], ez = q2[2] - p[a - 1];
            const le = Math.hypot(ex, ey, ez) || 1e-6, L = Lp[j];
            // (never longer than the pose's link; slack down to swing.slack of it: hair bunches up, it does not stretch).
            // Too long, it is shortened along the pose's link only, its swing across it kept: drawn straight back to the
            // link above, a run's bob (6 cm, more than a link) pulled the swung links in every step and the commit's speed
            // threw away the hair's stream behind him (running streamed it less than walking)
            const dx = Ld[j * 3], dy = Ld[j * 3 + 1], dz = Ld[j * 3 + 2], al = ex * dx + ey * dy + ez * dz;
            if (le > L && al > 0) {
              let px = ex - al * dx, py = ey - al * dy, pz = ez - al * dz;
              const pl = Math.hypot(px, py, pz);
              if (pl > L) (px *= L / pl), (py *= L / pl), (pz *= L / pl);
              const along = Math.sqrt(Math.max(0, L * L - Math.min(pl, L) ** 2));
              ex = px + along * dx;
              ey = py + along * dy;
              ez = pz + along * dz;
            } else {
              const f = le > L ? L / le : le < L * SWING.slack ? (L * SWING.slack) / le : 1;
              (ex *= f), (ey *= f), (ez *= f);
            }
            p[a] = p[a - 3] + ex;
            p[a + 1] = p[a - 2] + ey;
            p[a + 2] = p[a - 1] + ez;
          } else {
            const w = lerp(SWING.lod.share, j / N);
            p[a] += sway[0] * w;
            p[a + 1] += sway[1] * w;
            p[a + 2] += sway[2] * w;
          }
        }
        swung = true;
      }
      if (swung && mode !== 'rigid') hit = nearCols(cols, p, o0, N, this._near);
      // (the links' lengths kept within sim.stretch either way (drawn back by lenK), then out of the colliders, from the root
      // down: the pose is out of the body already, so a link is never deep in one (a hard length from the link above put it
      // there, either side of an arm's axis by turns, and it jumped from one side to the other))
      if (hit?.length)
        for (let it = 0; it < S.iters; it++)
          for (let j = 1; j <= N; j++) {
            const a = o0 + j * 3, b = a - 3, L = this.len[i * N + j - 1];
            const ex = p[a] - p[b], ey = p[a + 1] - p[b + 1], ez = p[a + 2] - p[b + 2], le = Math.hypot(ex, ey, ez) || 1e-6;
            const Lc = clamp(le + (L - le) * S.lenK, L / S.stretch, L * S.stretch), f = Lc / le;
            q[0] = p[b] + ex * f;
            q[1] = p[b + 1] + ey * f;
            q[2] = p[b + 2] + ez * f;
            pushAll(q, hit, S.pad + (pads?.[i * (N + 1) + j] ?? 0), swung ? 4 : 2);
            p[a] = q[0];
            p[a + 1] = q[1];
            p[a + 2] = q[2];
          }
      // (the swing's free points where the links ended: kept at their length and out of the body, their speed by that)
      if (swung && chainSw)
        for (let j = 1; j <= N; j++) {
          const a = o0 + j * 3;
          q[0] = p[a];
          q[1] = p[a + 1];
          q[2] = p[a + 2];
          sw.commit(i * N + j - 1, q);
        }
    }
    // (the middle rungs' one spring: towards the mean of the used chains' tips this step, its offset used the next)
    if (sway && tipN) {
      q[0] = tx / tipN;
      q[1] = ty / tipN;
      q[2] = tz / tipN;
      // (the target where the pose puts the tips, before the swing: the offset the tip's; each link its share of it)
      sw.point(0, q, 1, 0, q2);
      sw.commit(0, q2);
      for (let m = 0; m < 3; m++) sway[m] = q2[m] - q[m];
    }
    this.fresh = false;
    this.steps++;
    this.write();
    return this.mats;
  }
  /** Each link's bone matrix: at its point now, turned by its base turn and the shortest arc from where that puts it to where it is. */
  write() {
    const { K, N } = this.ch, p = this.p, M = this.mats, Bm = this.Bm, D = this.dir;
    for (let i = 0; i < K; i++)
      for (let j = 0; j < N; j++) {
        const a = (i * (N + 1) + j) * 3, l = i * N + j, m = j * 9, B = this.Bq[j];
        // (the rest direction turned by the base turn, and the link's direction now)
        const vx = Bm[m] * D[l * 3] + Bm[m + 3] * D[l * 3 + 1] + Bm[m + 6] * D[l * 3 + 2];
        const vy = Bm[m + 1] * D[l * 3] + Bm[m + 4] * D[l * 3 + 1] + Bm[m + 7] * D[l * 3 + 2];
        const vz = Bm[m + 2] * D[l * 3] + Bm[m + 5] * D[l * 3 + 1] + Bm[m + 8] * D[l * 3 + 2];
        let nx = p[a + 3] - p[a], ny = p[a + 4] - p[a + 1], nz = p[a + 5] - p[a + 2];
        const nl = Math.hypot(nx, ny, nz) || 1;
        (nx /= nl), (ny /= nl), (nz /= nl);
        // (the shortest arc v → n, then the base turn after it)
        let ax = vy * nz - vz * ny, ay = vz * nx - vx * nz, az = vx * ny - vy * nx, aw = 1 + vx * nx + vy * ny + vz * nz;
        if (aw < 1e-4) {
          // (turned right round: about any axis across it)
          const c = Math.abs(vx) < 0.9 ? [0, vz, -vy] : [-vz, 0, vx], cl = Math.hypot(...c) || 1;
          (ax = c[0] / cl), (ay = c[1] / cl), (az = c[2] / cl), (aw = 0);
        }
        const al = Math.hypot(ax, ay, az, aw) || 1;
        (ax /= al), (ay /= al), (az /= al), (aw /= al);
        const x = aw * B[0] + ax * B[3] + ay * B[2] - az * B[1], y = aw * B[1] - ax * B[2] + ay * B[3] + az * B[0];
        const z = aw * B[2] + ax * B[1] - ay * B[0] + az * B[3], w = aw * B[3] - ax * B[0] - ay * B[1] - az * B[2];
        const o = l * 16;
        M[o] = 1 - 2 * (y * y + z * z);
        M[o + 1] = 2 * (x * y + z * w);
        M[o + 2] = 2 * (x * z - y * w);
        M[o + 3] = 0;
        M[o + 4] = 2 * (x * y - z * w);
        M[o + 5] = 1 - 2 * (x * x + z * z);
        M[o + 6] = 2 * (y * z + x * w);
        M[o + 7] = 0;
        M[o + 8] = 2 * (x * z + y * w);
        M[o + 9] = 2 * (y * z - x * w);
        M[o + 10] = 1 - 2 * (x * x + y * y);
        M[o + 11] = 0;
        M[o + 12] = p[a];
        M[o + 13] = p[a + 1];
        M[o + 14] = p[a + 2];
        M[o + 15] = 1;
      }
  }
  /** Where a rest point (figure space, bind) is skinned to now by a skin (chainSkin's weights; mats the figure's bones' skinning matrices by index, else this sim's links). For tests. */
  skinPoint(x, W, figSkin) {
    const out = [0, 0, 0], N = this.ch.N;
    for (const [b, w] of W) {
      let m;
      const l = b - (figSkin.nFig ?? 0);
      if (l >= 0 && l < this.ch.K * N) {
        const i = Math.floor(l / N), j = l % N, o = (i * (N + 1) + j) * 3;
        const M = this.mats.subarray(l * 16, l * 16 + 16);
        const y = mulP(M, [x[0] - this.r[o], x[1] - this.r[o + 1], x[2] - this.r[o + 2]]);
        for (let k = 0; k < 3; k++) out[k] += y[k] * w;
        continue;
      }
      m = figSkin[b];
      const y = m ? mulP(m, x) : x;
      for (let k = 0; k < 3; k++) out[k] += y[k] * w;
    }
    return out;
  }
}

/* ---------- WP-HAIRCHAINS: the locks (hair hanging above the ring, a knot, a long beard) ---------- */
const LOCK_ORDER = ['fringe', 'lock', 'knot', 'beard'];
/** A polyline's cumulative arc lengths. */
function arcOf(P) {
  const a = [0];
  for (let s = 1; s < P.length; s++) a.push(a[s - 1] + Math.hypot(P[s][0] - P[s - 1][0], P[s][1] - P[s - 1][1], P[s][2] - P[s - 1][2]));
  return a;
}
/** The point at arc length t along P (arc: arcOf(P)). */
function pointAt(P, arc, t) {
  let s = 1;
  while (s < P.length - 1 && arc[s] < t) s++;
  const a = P[s - 1], b = P[s], l = arc[s] - arc[s - 1], f = l > 1e-9 ? clamp((t - arc[s - 1]) / l) : 0;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
/** P resampled from its share `from` of its length to its tip in N steps (N + 1 points). */
export function resampleFrom(P, from, N) {
  const arc = arcOf(P), L = arc[arc.length - 1], s0 = L * from;
  return Array.from({ length: N + 1 }, (_, j) => pointAt(P, arc, s0 + ((L - s0) * j) / N));
}
/**
 * The colliders the locks also swing against (hairStyles.json locks.colliders, head-local): the skull and the neck under the
 * chin, carried into figure space (the bind) by fromHead and fromHeadDir (operator/hairBuild.js), each on its bone.
 */
export function headColliders(fromHead, fromHeadDir, L = LOCKS) {
  const ex = fromHeadDir([1, 0, 0]);
  return Object.entries(L.colliders ?? {}).map(([name, c]) => frame({ name, bone: c.bone, a: fromHead(c.a), b: fromHead(c.b), rx: c.rx, rz: c.rz, ry: c.ry, cap: c.cap ?? true, ex }));
}
/** The mean of polylines of equal length. */
function meanOf(M) {
  return M[0].map((_, j) => [0, 1, 2].map((k) => M.reduce((x, P) => x + P[j][k], 0) / M.length));
}
/**
 * The scalp's locks from the guides (polys: figure space polylines, the bind): a guide missing the ring's chains (its lowest
 * point above sim.rootY − sim.minDrop; every guide when o.ring is false: a bob), at least locks.minLen long, whose tip hangs
 * locks.minDrop below its point at locks.from, binned by its root's angle round the head (o.centre: the head's middle [x, z],
 * 0 in front); a bin of locks.minGuides a lock: the mean of their paths from that point (fringe within locks.fringeArc of the
 * front, else lock). → [{ cls, pts (N + 1), members }].
 */
export function scalpLockGroups(polys, o = {}, L = LOCKS) {
  const ring = o.ring !== false, c = o.centre ?? SIM.axis, B = L.bins, N = L.links, lo = (o.y0 ?? SIM.rootY) - SIM.minDrop;
  const bins = Array.from({ length: B }, () => []);
  for (const P of polys ?? []) {
    if (!P || P.length < 2) continue;
    let ymin = Infinity;
    for (const p of P) ymin = Math.min(ymin, p[1]);
    if (ring && ymin < lo) continue;
    const arc = arcOf(P), len = arc[arc.length - 1];
    if (len < L.minLen) continue;
    const at = pointAt(P, arc, len * L.from), tip = P[P.length - 1];
    if (at[1] - tip[1] < L.minDrop) continue;
    const a = Math.atan2(P[0][0] - c[0], P[0][2] - c[1]);
    bins[(((Math.round((a / TAU) * B)) % B) + B) % B].push(resampleFrom(P, L.from, N));
  }
  const out = [];
  bins.forEach((M, i) => {
    if (M.length < L.minGuides) return;
    const ang = Math.abs(Math.atan2(Math.sin((i / B) * TAU), Math.cos((i / B) * TAU)));
    out.push({ cls: ang < L.fringeArc ? 'fringe' : 'lock', pts: meanOf(M), members: M });
  });
  return out;
}
/**
 * A bun's or an updo's coil as one chain (figure space): from its tie along its axis (unit) through the coil's middle (knot.out)
 * and past it by locks.knot.past × its radius, carried by roll (its rollDir × roll) as it goes. → a group.
 */
export function knotGroup(tie, axis, roll, K, L = LOCKS) {
  const N = L.links, far = K.out + K.r * L.knot.past;
  const pts = Array.from({ length: N + 1 }, (_, j) => [0, 1, 2].map((k) => tie[k] + (axis[k] * far + (roll?.[k] ?? 0)) * (j / N)));
  return { cls: 'knot', pts, members: [] };
}
/**
 * A long beard's locks (WP-BEARDGROOM's hanging cards, B: beardCardArrays's or mergeBeards' with hang): its cards whose tip hangs
 * (hang ≥ locks.beard.hang) binned by their root's x across the chin (xOf: a figure point's head-local x; locks.beard.bins over
 * ± locks.beard.x), each from the last point before it hangs to its tip; a bin of locks.minGuides a lock. → [{ cls: 'beard', pts, members }].
 */
export function beardLockGroups(B, xOf = (p) => p[0], L = LOCKS) {
  if (!B?.hang || !B.userData?.hangs) return [];
  const P = B.attrs.position[0], H = B.hang, perV = B.userData.perV, segs = perV / 2 - 1, n = H.length / perV, BL = L.beard, N = L.links;
  const bins = Array.from({ length: BL.bins }, () => []);
  for (let c = 0; c < n; c++) {
    const v0 = c * perV;
    if (!(H[v0 + perV - 1] >= BL.hang)) continue;
    const mid = (s) => [0, 1, 2].map((k) => (P[(v0 + s * 2) * 3 + k] + P[(v0 + s * 2 + 1) * 3 + k]) / 2);
    let s0 = 0;
    while (s0 < segs && !(H[v0 + (s0 + 1) * 2] > 0)) s0++;
    const poly = [];
    for (let s = s0; s <= segs; s++) poly.push(mid(s));
    if (poly.length < 2) continue;
    const x = xOf(mid(0)), i = clamp(Math.floor(((x + BL.x) / (2 * BL.x)) * BL.bins), 0, BL.bins - 1);
    bins[i].push(resampleFrom(poly, 0, N));
  }
  return bins.filter((M) => M.length >= L.minGuides).map((M) => ({ cls: 'beard', pts: meanOf(M), members: M }));
}
/**
 * The locks' chains at rest (figure space, the bind): the groups (scalpLockGroups, knotGroup, beardLockGroups) by class, at
 * most o.max (locks.max) chains, each point kept out of the colliders (caps: the body's, a worn collar, headColliders) by its
 * own pad (how much nearer the body its members lie than it does, + sim.spread), as the ring's are, so at rest none moves.
 * → { kind: 'locks', N, K, sets: [{ cls, off (its first chain among the locks), ch (a chain set as chainRest's, + arc, reach,
 * band) }], key } or null.
 */
export function lockRest(groups, caps = [], o = {}, L = LOCKS) {
  const N = L.links;
  const G = (groups ?? []).filter((g) => g?.pts?.length === N + 1).sort((a, b) => LOCK_ORDER.indexOf(a.cls) - LOCK_ORDER.indexOf(b.cls)).slice(0, o.max ?? L.max);
  if (!G.length) return null;
  const sets = [];
  let off = 0, h = 2166136261;
  for (const cls of LOCK_ORDER) {
    const gs = G.filter((g) => g.cls === cls);
    if (!gs.length) continue;
    const S = { ...SIM, ...(L.classes[cls]?.sim ?? {}) }, K = gs.length;
    const pts = new Float32Array(K * (N + 1) * 3), pads = new Float32Array(K * (N + 1)), arc = new Float32Array(K * (N + 1));
    gs.forEach((g, i) => {
      for (let j = 0; j <= N; j++) {
        const p = g.pts[j].slice(), k = i * (N + 1) + j;
        if (j > 0) {
          let near = Infinity;
          for (const m of g.members ?? []) near = Math.min(near, clearOf(m[j], caps));
          const c = near < Infinity ? clearOf(p, caps) : Infinity;
          if (c < Infinity) pads[k] = Math.max(0, c - Math.max(0, near) + S.spread);
          pushAll(p, caps, S.pad + pads[k], 4);
        }
        pts.set(p, k * 3);
        if (j > 0) arc[k] = arc[k - 1] + Math.hypot(p[0] - pts[k * 3 - 3], p[1] - pts[k * 3 - 2], p[2] - pts[k * 3 - 1]);
      }
    });
    for (let k = 0; k < pts.length; k++) h = Math.imul(h ^ Math.round(pts[k] * 1e4), 16777619);
    h = Math.imul(h ^ (LOCK_ORDER.indexOf(cls) + 1), 16777619);
    const reach = cls === 'knot' ? L.knot.reach : cls === 'beard' ? L.beard.reach : L.reach;
    sets.push({ cls, off, ch: { K, N, pts, pads, arc, used: new Uint8Array(K * N).fill(1), chainUsed: Array(K).fill(true), cls, reach, band: L.band } });
    off += K;
  }
  const key = 'L' + (h >>> 0).toString(36);
  for (const s of sets) s.ch.key = key + s.cls;
  return { kind: 'locks', N, K: off, sets, key };
}
/** The locks' first bone in a skeleton (B.lockBase, else after his bones and the ring's: a scalp rig). */
export const lockBase = (B) => B.lockBase ?? B.nFig + RING_BONES;
/**
 * A vertex's skin with the locks (q figure space, the bind): its two nearest lock chains within their reach (locks.reach and the
 * class's), blended by distance, each its share fading in over locks.band from the chain's root (the root's part stays where
 * base puts it: the head) and out by the distance; on a chain the two links either side of where it lies along it, as the
 * ring's. base: the skin without locks (chainSkin's, heightSkin's). → [[bone, weight]] (≤ 4, summing to 1).
 */
export function lockSkin(q, L, B, base = null) {
  const W0 = base ?? heightSkin(q, B);
  if (!L?.sets?.length) return W0;
  const N = L.N, b0 = lockBase(B), near = [];
  for (const s of L.sets) {
    const ch = s.ch, P = ch.pts, A = ch.arc;
    for (let i = 0; i < ch.K; i++) {
      let bd = Infinity, bu = 0, ba = 0;
      for (let j = 0; j < N; j++) {
        const a = (i * (N + 1) + j) * 3, ex = P[a + 3] - P[a], ey = P[a + 4] - P[a + 1], ez = P[a + 5] - P[a + 2];
        const qx = q[0] - P[a], qy = q[1] - P[a + 1], qz = q[2] - P[a + 2], ll = ex * ex + ey * ey + ez * ez || 1e-12;
        const t = clamp((qx * ex + qy * ey + qz * ez) / ll), d = Math.hypot(qx - ex * t, qy - ey * t, qz - ez * t);
        if (d < bd) (bd = d), (bu = (j + t) / N), (ba = A[i * (N + 1) + j] + t * Math.sqrt(ll));
      }
      if (bd < ch.reach[1]) near.push({ s, i, d: bd, u: bu, along: ba });
    }
  }
  if (!near.length) return W0;
  near.sort((x, y) => x.d - y.d);
  const two = near.slice(0, 2), dd = two.length > 1 ? two[0].d + two[1].d : 0;
  const W = new Map();
  let K = 0;
  two.forEach((c, n) => {
    const share = two.length > 1 ? (dd > 1e-9 ? two[1 - n].d / dd : 0.5) : 1;
    const k = share * (1 - sstep(c.s.ch.reach[0], c.s.ch.reach[1], c.d)) * sstep(0, c.s.ch.band, c.along);
    if (!(k > 1e-4)) return;
    K += k;
    const lv = c.u * N - 0.5, jA = clamp(Math.floor(lv), 0, N - 1), jB = Math.min(jA + 1, N - 1), wl = jA === jB ? 0 : clamp(lv - jA);
    const bi = b0 + (c.s.off + c.i) * N;
    for (const [b, w] of [[bi + jA, k * (1 - wl)], [bi + jB, k * wl]]) if (w > 1e-4) W.set(b, (W.get(b) ?? 0) + w);
  });
  if (!(K > 1e-4)) return W0;
  for (const [b, w] of W0) W.set(b, (W.get(b) ?? 0) + w * (1 - K));
  const top = [...W].sort((x, y) => y[1] - x[1]).slice(0, 4), tot = top.reduce((x, e) => x + e[1], 0) || 1;
  return top.map(([b, w]) => [b, w / tot]);
}
/** A vertex's skin with the ring's chains (below their root) and the locks (above it, or everywhere without a ring). */
export function hairSkin(q, ring, locks, B) {
  const base = chainSkin(q, ring, B);
  return ring && q[1] < ring.y0 ? base : lockSkin(q, locks, B, base);
}
/** The locks' simulations: one HairChainSim a class, with that class's sim numbers (locks.classes) and swing (hairSwing.json styles[cls], else his style's). → [{ sim, off, cls }]. */
export function lockSims(L) {
  return (L?.sets ?? []).map((s) => {
    const sim = new HairChainSim(s.ch, { ...SIM, ...(LOCKS.classes[s.cls]?.sim ?? {}) });
    sim.swingStyle = SWING.styles[s.cls] ? s.cls : null;
    return { sim, off: s.off, cls: s.cls };
  });
}
