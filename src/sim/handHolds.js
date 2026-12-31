import RULES from '../files/rules/handReach.json' with { type: 'json' };
import { touchHand, findLean } from './handContacts.js';

/**
 * Hand holds and the idle actions that use them (AAA-23, WP-REACH; docs/engine/editor/animation-editor.md#hand-holds-and-idle-reach).
 *
 * A hand hold is a part of an object or a scene that offers a hand somewhere to rest, tagged in its data (a library
 * object's entry.json `holds`, in the object's frame; a ship's layout, ai/crews/crew.js frigateHolds), put in the world
 * as the object is placed (library/models/imported.json, models/voxelizer.js: w.handHolds):
 *
 *   { kind: 'rail' | 'bar' | 'table' | 'wall', a: [x, y, z], b: [x, y, z], n?: [x, y, z], out?: [x, y, z] }
 *       a line along it (a railing's top, a counter's or a table's near edge, a wall's face at its foot), n the
 *       surface's normal (up for a top; out of the face for a wall), out the side one stands on (none: either side)
 *   { kind: 'ladder', a: its foot's middle, b: its top's middle, width, out? }
 *       held by its two sides (stiles) at his chest, out the side one stands on to climb it
 *
 *   holdsOf(E, k?)                       an entry's holds at a scale k (its frame)
 *   placeHolds(w, holds, toWorld, dir, owner)  them in the world (w.handHolds), each turned and moved as its object
 *   findHold(holds, e, kinds?, R?)       the nearest hold he could use where he stands (e.p his feet, e.yaw), of the
 *                                        kinds given: { H, q (its nearest point), toMe ([x, z], from it to him), d }
 *   idleGrip(H, act, p, yaw, size?, R?)  his hands on hold H for an idle act standing at p facing yaw: { L, R }
 *                                        contacts ({ p, n, kind }), a hand out of his arm's reach left off; null if none
 *   idleReach(w, e, act?, opts?)         an idle act on what is near him, set again each step (contacts held
 *                                        idle.hold s: when the act stops being called they ease off by themselves);
 *                                        found once a place (e.idleHold). opts.face: turn him to it. → the spot or null
 *   endIdle(w, e)                        the act over: its contacts let go now (eased off by the figure)
 *
 * The acts (idle.acts): railLean (both hands on a railing's top, apart), wallLean (a hand flat on a wall at shoulder
 * height), barRest (a hand on a bar top or a table's edge beside him), ladderHold (both hands on a ladder's sides at his
 * chest). With no tagged hold near, railLean and wallLean fall back to what the voxels show (sim/handContacts.js
 * findLean). The figure puts the palms there (operator/handReach.js): within the arm's joint ranges, held while the
 * body breathes and shifts under the clip, eased off when the contacts stop.
 *
 * Pure data: no figure, no three.js.
 */
export const IDLE_RULES = RULES.idle;

const sub2 = (a, b) => [a[0] - b[0], a[2] - b[2]];
const fwdOf = (yaw) => [Math.sin(yaw ?? 0), Math.cos(yaw ?? 0)];

/** An entry's holds (its frame) at scale k. */
export function holdsOf(E, k = 1) {
  if (!Array.isArray(E?.holds)) return [];
  const sc = (p) => (p ? p.map((v) => v * k) : p);
  return E.holds.filter((H) => H && H.kind && H.a && H.b).map((H) => ({ ...H, a: sc(H.a), b: sc(H.b), ...(H.width != null ? { width: H.width * k } : {}) }));
}

/** An object's holds into the world (toWorld, dirToWorld: its placing, models/voxelizer.js placeObject). */
export function placeHolds(w, holds, toWorld, dirToWorld, owner = -1) {
  if (!holds?.length) return;
  const L = (w.handHolds ??= []);
  for (const H of holds)
    L.push({ ...H, owner, a: toWorld(...H.a), b: toWorld(...H.b), ...(H.n ? { n: dirToWorld(H.n) } : {}), ...(H.out ? { out: dirToWorld(H.out) } : {}) });
}

/** The point of hold H nearest p across the ground (its line from a to b, clamped), with its height there. */
export function nearestOn(H, p) {
  const ab = sub2(H.b, H.a), ap = sub2(p, H.a);
  const l2 = ab[0] * ab[0] + ab[1] * ab[1];
  const u = l2 > 1e-9 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1]) / l2)) : 0;
  return { u, q: [H.a[0] + (H.b[0] - H.a[0]) * u, H.a[1] + (H.b[1] - H.a[1]) * u, H.a[2] + (H.b[2] - H.a[2]) * u] };
}

/** The kinds of hold an act uses. */
export const actKinds = (act, R = RULES) => R.idle.acts[act] ?? [];
/** The act a hold's kind is used for. */
export function actOf(kind, R = RULES) {
  for (const [a, ks] of Object.entries(R.idle.acts)) if (ks.includes(kind)) return a;
  return null;
}

/**
 * The nearest hold of `kinds` (all: null) he could use where he stands: within idle.find m of his feet across the
 * ground, its height over his feet in the kind's band (idle.bands, × his size), on its `out` side if it has one.
 * holds: a list (w.handHolds, a ship's). → { H, q, toMe, d } or null.
 */
export function findHold(holds, e, kinds = null, R = RULES) {
  if (!holds?.length || !e?.p) return null;
  const I = R.idle, k = e.size ?? 1;
  let best = null;
  for (const H of holds) {
    if (kinds && !kinds.includes(H.kind)) continue;
    const { q } = H.kind === 'ladder' ? { q: H.a } : nearestOn(H, e.p);
    const v = sub2(e.p, q);
    const d = Math.hypot(v[0], v[1]);
    if (d > I.find * k || (best && d >= best.d)) continue;
    const band = I.bands[H.kind] ?? [0, 2];
    const y = q[1] - e.p[1];
    if (y < band[0] * k || y > band[1] * k) continue;
    if (H.out && v[0] * H.out[0] + v[1] * H.out[2] < 0) continue;
    // (from it to him: its out side, else the way he is from it; on it: the way he faces, back)
    let toMe = H.out ? [H.out[0], H.out[2]] : d > 1e-4 ? [v[0] / d, v[1] / d] : fwdOf(e.yaw).map((c) => -c);
    const l = Math.hypot(toMe[0], toMe[1]) || 1;
    toMe = [toMe[0] / l, toMe[1] / l];
    best = { H, q, toMe, d };
  }
  return best;
}

/** His shoulder s ('L' | 'R') standing at p facing yaw (idle.shoulderY over his feet, idle.shoulderOut to the side). */
function shoulderAt(p, yaw, s, size, I) {
  const [fx, fz] = fwdOf(yaw);
  const sg = s === 'L' ? 1 : -1; // (+x his left at yaw 0: his left (fz, −fx))
  return [p[0] + fz * I.shoulderOut * size * sg, p[1] + I.shoulderY * size, p[2] - fx * I.shoulderOut * size * sg];
}

/**
 * His hands on hold H for act standing at p (his feet) facing yaw: { L, R } contacts ({ p, n, kind }: the rules'
 * hand kinds), each within idle.armReach (× size) of his shoulder (a hand farther off left off: no reach past his arm);
 * null when no hand reaches.
 *  - railLean: both hands on the rail's top, idle.railApart apart about the point nearest him (along the rail);
 *  - wallLean: the hand on the wall's side (ahead: his right) flat on its face at idle.wallY over his feet;
 *  - barRest: the hand nearer the edge (ahead: his left) on the top idle.barInset in from the edge, idle.barSide out;
 *  - ladderHold: both hands round its sides at idle.ladderY over his feet (along its slope; kind stile).
 */
export function idleGrip(H, act, p, yaw, size = 1, R = RULES) {
  const I = R.idle;
  const [fx, fz] = fwdOf(yaw);
  const left = [fz, -fx];
  const out = {};
  const put = (s, q, n, kind) => {
    const S = shoulderAt(p, yaw, s, size, I);
    if (Math.hypot(q[0] - S[0], q[1] - S[1], q[2] - S[2]) <= I.armReach * size) out[s] = { p: q, n, kind };
  };
  if (H.kind === 'ladder') {
    const f = H.a, t = H.b;
    const rise = t[1] - f[1];
    let hx = t[0] - f[0], hz = t[2] - f[2];
    const run = Math.hypot(hx, hz);
    // (its line in its upright plane; across it square to that)
    let ax, az;
    if (run > 1e-4) (ax = -hz / run), (az = hx / run);
    else (ax = left[0]), (az = left[1]);
    const y = p[1] + I.ladderY * size;
    const u = Math.abs(rise) > 1e-4 ? Math.max(0, Math.min(1, (y - f[1]) / rise)) : 0;
    const c = [f[0] + hx * u, f[1] + rise * u, f[2] + hz * u];
    const half = (H.width ?? R.ladder.width) / 2;
    // (the side to his left: across · his left > 0)
    const sg = ax * left[0] + az * left[1] >= 0 ? 1 : -1;
    const toMe = [p[0] - c[0], p[2] - c[2]];
    const l = Math.hypot(toMe[0], toMe[1]) || 1;
    const n = [toMe[0] / l, 0, toMe[1] / l];
    put('L', [c[0] + ax * half * sg, c[1], c[2] + az * half * sg], n, 'stile');
    put('R', [c[0] - ax * half * sg, c[1], c[2] - az * half * sg], n, 'stile');
  } else if (H.kind === 'wall') {
    const { q } = nearestOn(H, p);
    const n = H.n ?? [p[0] - q[0], 0, p[2] - q[2]];
    const l = Math.hypot(n[0], n[2]) || 1;
    const nn = [n[0] / l, 0, n[2] / l];
    // (the hand on the wall's side of him: beside him that side's, ahead his right)
    const side = -(nn[0] * left[0] + nn[2] * left[1]);
    const s = side > 0.5 ? 'L' : 'R';
    put(s, [q[0] + nn[0] * I.wallOff, p[1] + I.wallY * size, q[2] + nn[2] * I.wallOff], nn, 'wall');
  } else {
    const { q } = nearestOn(H, p);
    let t = sub2(H.b, H.a);
    const tl = Math.hypot(t[0], t[1]) || 1;
    t = [t[0] / tl, t[1] / tl];
    const n = H.n ?? [0, 1, 0];
    const yAt = (u) => H.a[1] + (H.b[1] - H.a[1]) * u;
    const along = (d) => {
      const uq = nearestOn(H, p).u * tl + d;
      const u = Math.max(0, Math.min(1, uq / tl));
      return [H.a[0] + t[0] * u * tl, yAt(u), H.a[2] + t[1] * u * tl];
    };
    // (along the rail: + the way to his left)
    const sl = t[0] * left[0] + t[1] * left[1] >= 0 ? 1 : -1;
    if (act === 'railLean' || H.kind === 'rail') {
      const a = I.railApart / 2;
      put('L', along(a * sl), n, 'rail');
      put('R', along(-a * sl), n, 'rail');
    } else {
      // (onto the top from its edge: away from him)
      const toMe = [p[0] - q[0], p[2] - q[2]];
      const l = Math.hypot(toMe[0], toMe[1]) || 1;
      const inn = H.out ? [-H.out[0], -H.out[2]] : [-toMe[0] / l, -toMe[1] / l];
      // (the hand nearer it: the side the edge is on; ahead his left)
      const side = -(toMe[0] * left[0] + toMe[1] * left[1]) / l;
      const s = side < -0.5 ? 'R' : 'L';
      const c = along((s === 'L' ? 1 : -1) * sl * I.barSide);
      put(s, [c[0] + inn[0] * I.barInset, c[1], c[2] + inn[1] * I.barInset], n, H.kind === 'table' ? 'table' : 'bar');
    }
  }
  return out.L || out.R ? out : null;
}

/** The yaw that faces him from p to the point q across the ground. */
const yawTo = (p, q) => Math.atan2(q[0] - p[0], q[2] - p[2]);

/**
 * An idle act on what is near him (act: one of idle.acts, or null: the first act whose hold is near), his contacts
 * set again (held idle.hold s; the act stops calling: they ease off). The hold is found once a place (e.idleHold:
 * again when he has moved more than idle.moved m); the world's tagged holds first (w.handHolds), else for railLean
 * and wallLean what the voxels show (findLean). opts.face: he turns to face it (a railing, a ladder, a wall ahead;
 * a bar beside him he keeps his way). opts.holds: holds of his own (a ship's, in the world's frame). → the spot
 * ({ act, H, hands }) or null.
 */
export function idleReach(w, e, act = null, opts = {}, R = RULES) {
  if (!e?.p || e.dead) return null;
  const I = R.idle;
  let S = e.idleHold;
  if (!S || S.act0 !== act || Math.hypot(e.p[0] - S.at[0], e.p[2] - S.at[2]) > I.moved || Math.abs(e.p[1] - S.at[1]) > 0.2) {
    const holds = opts.holds ?? w?.handHolds ?? [];
    const acts = act ? [act] : Object.keys(I.acts);
    S = { act0: act, at: e.p.slice(), act: null, H: null, yaw: null, voxel: null };
    for (const a of acts) {
      const f = findHold(holds, e, actKinds(a, R), R);
      if (f) {
        S.act = a;
        S.H = f.H;
        // (facing it: a railing, a ladder, a wall: towards its nearest point)
        S.yaw = a === 'barRest' ? null : yawTo(e.p, f.q);
        break;
      }
    }
    // (none tagged: a railing or a wall the voxels show, beside him or ahead)
    if (!S.act && w?.mat && (!act || act === 'railLean' || act === 'wallLean')) {
      const L = findLean(w, e, R);
      if (L && (!act || (act === 'railLean' ? L.kind === 'rail' : L.kind === 'wall'))) {
        S.act = L.kind === 'rail' ? 'railLean' : 'wallLean';
        S.voxel = L;
      }
    }
    e.idleHold = S;
  }
  if (!S.act) return null;
  if (opts.face && S.yaw != null) e.yaw = S.yaw;
  const t = w?.time ?? 0;
  if (S.voxel) {
    for (const H of S.voxel.hands) touchHand(e, H.s, H.p, H.n, S.voxel.kind, t, I.hold);
    S.hands = S.voxel.hands;
    return S;
  }
  const g = idleGrip(S.H, S.act, e.p, e.yaw ?? 0, e.size ?? 1, R);
  if (!g) return null;
  for (const s of ['L', 'R']) if (g[s]) touchHand(e, s, g[s].p, g[s].n, g[s].kind, t, I.hold);
  S.hands = g;
  return S;
}

/** The idle act over: its contacts let go now (the figure eases the hands off by their kind's out). */
export function endIdle(w, e) {
  if (!e) return;
  const t = w?.time ?? 0;
  for (const s of ['L', 'R']) {
    const c = e.handTouch?.[s];
    if (c) c.until = Math.min(c.until, t - 1e-6);
  }
  e.idleHold = null;
}
