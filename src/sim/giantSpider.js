import { fireNear, predatorThreat, hurtAnimal } from './fear.js';
import { defendAgainst } from './animals.js';
import { emitSound } from '../ai/perception.js';
import { simRandom, parkMiller } from './rng.js';
import { idCounter } from './ids.js';

/**
 * The giant spider of the Fantasy world's forest (models/giantSpider.js places it; drawn by
 * render/giantSpider.js; w.giantSpiders). A hunting orb-weaver the size of a pony: its legs span
 * `span` m (3.4 by default), a hairy carapace and a swollen abdomen, eight eyes, two fangs.
 *
 * The body. A point (the carapace's middle) with its frame: f forward, u its back (out of what it
 * stands on), s its side (u × f). What it stands on (S.mode):
 *   ground   the ground (sim.ai.floorAt), u up (from the slope round it);
 *   trunk    a tree's trunk (w.trees): its axis and radius at the height, u out from the bark, the
 *            head up climbing, down resting (as spiders rest on a trunk);
 *   web      its lair's web (a plane between two trunks), u out of the face it is on;
 *   thread   hanging on its dragline from a point over it, head down, paying the line out or
 *            climbing back up it;
 *   air      a leap, a drop, a fall: ballistic.
 * The legs. Eight, each a chain: the coxa out of the carapace's rim, the femur up to the knee, the
 * tibia down to the ankle, the metatarsus and tarsus to the foot. Each foot has its place on what
 * the spider stands on (its rest spot in the body frame, put onto the surface: the ground under it,
 * the bark round the trunk, the plane of the web), led by the body's velocity; a foot too far from
 * its place steps (lifted along u, put down there) when its neighbours stand (an alternating
 * tetrapod gait falls out of it); the joints by inverse kinematics (legJoints: the ankle over the
 * foot, the knee up, between them the femur and tibia as a two-bone chain). A foot put down on
 * bark, on silk, on soil taps (a 'spiderTap' event, by what it is). Its palps feel ahead; its fangs
 * open to bite. Dead, its legs curl in under it (S.curl), on its back if it fell.
 *
 * Its lair (S.lair): a huge orb web strung between two trunks (from 0.3 m over the ground to ~4 m
 * up, its hub ~2 m up), a signal line to where it rests at the hub; the prey it has wrapped hang in
 * it (S.lair.cocoons). Anything that walks into the web sticks (a man, a deer, a monkey climbing
 * through): it tugs, the web shakes (S.lair.shake), the spider feels it (S.vibration).
 *
 * What it does (S.state):
 *   lurk     at the hub of its web, head down, waiting; it feels the web and the ground (moving
 *            things within SPIDER.feel m: their footfalls), sees what is close (its eyes, SPIDER.sight).
 *   rush     along the web to what is stuck in it.
 *   stalk    after prey it sensed off the web: from above if it can (up the nearest trunk over its
 *            way, waits there: 'ambush'), else low over the ground, slow, then a rush and a pounce.
 *   ambush   on a trunk over where the prey will pass: as it comes under, a drop on its dragline onto it.
 *   bite     the fangs in: venom (a man is slowed and weakened, `w.playerBitten`; a soldier
 *            paralysed and hurt, an animal dying).
 *   wrap     turning the victim round and round in silk (a cocoon).
 *   drag     the cocoon back to its lair (on the ground, up the trunk, onto the web) and hung there.
 *   flee     from fire (a flame, a burning area, a torch carried: sim/fear.js fireNear), shots and
 *            blasts when hurt (predatorThreat over its nerve): it lets go of what it holds, runs from
 *            it and keeps away a while; then back to its lair.
 *   dead     shot (w.bigBeasts: sim/wounds.js hits it), burnt: it falls from what it was on and its
 *            legs curl in.
 * It goes back to its lair when it has nothing to do. The soldiers it comes for (and those near)
 * shoot at it, wave their torches, shout (sim/animals.js defendAgainst).
 *
 *   spawnSpider(world, { at: [x, y, z], span, lair: [x, z] | null, cocoons, seed }) → S
 *   stepGiantSpiders(sim, dt)            (sim/simulation.js via sim/forestLife.js)
 *   hurtSpider(w, S, dmg, from)          a shot, a blow, fire
 *   S.state, S.mode, S.p, S.f, S.u, S.s, S.legs[8] { hip, coxa, knee, ankle, foot, lift }, S.palps,
 *   S.fang (0 shut .. 1 open), S.curl, S.dead, S.carry, S.thread, S.lair
 */
export const SPIDER = {
  span: 3.4, // m across its legs (the reference the rest scales with)
  carapace: [0.42, 0.36, 0.2], // m: long, wide, high
  abdomen: [0.62, 0.5, 0.44],
  stance: 0.36, // its body's middle over what it stands on
  coxa: 0.11,
  femur: 0.6,
  tibia: 0.55,
  meta: 0.6,
  hipA: [32, 62, 102, 138], // ° from forward: where the legs leave the carapace
  footA: [36, 70, 112, 150], // ° from forward: where each foot is put
  reach: [1.42, 1.28, 1.24, 1.38], // m: each foot out from the middle
  stride: 0.34, // m: a foot this far from its place steps
  walk: 1.1,
  creep: 0.45,
  run: 4.2,
  climb: 1.4,
  turn: 4, // rad/s
  feel: 9, // m: it feels something moving on the ground this far off
  sight: 10, // m
  bite: 30, // hp a bite takes from a soldier (and its venom more, over a few seconds)
  venom: 12, // s a man is slowed by its venom
  wrapTime: 2.6,
  health: 240,
  courage: 1.4,
  digest: 50, // s after a catch before it hunts again
  calm: 14, // s it keeps away from what frightened it
  dt: 1 / 30,
};
const TAU = Math.PI * 2;
const G = 9.81;
const D2R = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const finite3 = (a) => Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2]);

const rng = (seed) => parkMiller(seed);

/* ───────────────────────────── trees ───────────────────────────── */

/** A tree's trunk (w.trees): its segments bottom up, its foot and top. null: none to climb. */
export function trunkOf(t) {
  if (!t || t.burnt || !t.segs?.length || t.kind === 'shrub') return null;
  if (t._trunk !== undefined) return t._trunk;
  let segs = t.segs.filter((s) => s.trunk);
  if (!segs.length) segs = [t.segs.reduce((m, s) => (s.a[1] < m.a[1] ? s : m))];
  segs = segs.slice().sort((a, b) => a.a[1] - b.a[1]);
  const foot = segs[0].a, top = Math.max(...segs.map((s) => s.b[1]));
  t._trunk = top - foot[1] < 2 ? null : { tree: t, segs, foot: foot.slice(), base: foot[1], top, r0: segs[0].r ?? 0.2 };
  return t._trunk;
}

/** The trunk at height y: its axis (x, z) and radius there. */
export function trunkAt(T, y) {
  const S = T.segs;
  let s = S[0];
  for (const q of S) if (y >= Math.min(q.a[1], q.b[1]) - 1e-6) s = q;
  const t = clamp((y - s.a[1]) / ((s.b[1] - s.a[1]) || 1), 0, 1);
  return { x: s.a[0] + (s.b[0] - s.a[0]) * t, z: s.a[2] + (s.b[2] - s.a[2]) * t, r: Math.max(0.04, (s.r ?? 0.15) + ((s.r1 ?? s.r ?? 0.15) - (s.r ?? 0.15)) * t) };
}

/** The trunks within r of (x, z) (nearest first). */
export function trunksNear(w, x, z, r) {
  const out = [];
  for (const t of w.trees ?? []) {
    const T = trunkOf(t);
    if (!T) continue;
    const d = Math.hypot(T.foot[0] - x, T.foot[2] - z);
    if (d <= r) out.push({ T, d });
  }
  return out.sort((a, b) => a.d - b.d).map((o) => o.T);
}

/* ───────────────────────────── the lair ───────────────────────────── */

/**
 * Its web between the two trunks round (x, z) 1.8..5 m apart: { A, B (the trunks), hub, n (its
 * normal), U (along it, A to B), V (up), w (half its width), y0, y1 (its bottom and top over the
 * hub), radials, turns, seed, cocoons, shake }. null: no two trunks there.
 */
export function makeLair(w, x, z, seed = 1, groundY = null) {
  const near = trunksNear(w, x, z, 6);
  let best = null;
  for (let i = 0; i < near.length; i++)
    for (let j = i + 1; j < near.length; j++) {
      const A = near[i], B = near[j];
      const d = hd(A.foot, B.foot);
      if (d < 1.8 || d > 5.2) continue;
      const mid = [(A.foot[0] + B.foot[0]) / 2, (A.foot[2] + B.foot[2]) / 2];
      const score = Math.hypot(mid[0] - x, mid[1] - z) + Math.abs(d - 3) * 0.5;
      if (!best || score < best.score) best = { A, B, score };
    }
  if (!best) return null;
  let { A, B } = best;
  const g = Math.min(A.base, B.base); // (the trunks' feet: where it stands may be read off a crown)
  void groundY;
  const top = Math.min(A.top, B.top);
  const y1 = Math.min(g + 4.3, top - 0.4);
  const y0 = g + 0.3;
  const hubY = g + Math.min(2.1, (y1 - g) * 0.5);
  const a = trunkAt(A, hubY), b = trunkAt(B, hubY);
  let U = [b.x - a.x, 0, b.z - a.z];
  const D = Math.hypot(U[0], U[2]);
  U = [U[0] / D, 0, U[2] / D];
  const n = [-U[2], 0, U[0]];
  const hub = [(a.x + b.x) / 2 + U[0] * (a.r - b.r) / 2, hubY, (a.z + b.z) / 2 + U[2] * (a.r - b.r) / 2];
  const half = (D - a.r - b.r) / 2 - 0.04;
  return { A, B, hub, n, U, V: [0, 1, 0], half, y0: y0 - hubY, y1: y1 - hubY, ground: g, radials: 34, turns: 46, seed, cocoons: [], shake: 0, shakeAt: null, torn: 0, stuck: [] };
}

/** Where (u, v) of the web is (u along it, v up from its hub). */
export const webPoint = (L, u, v) => [L.hub[0] + L.U[0] * u, L.hub[1] + v, L.hub[2] + L.U[2] * u];
/** Is (u, v) inside its frame (a sagging oval between the trunks)? */
export function inWeb(L, u, v, margin = 0) {
  const k = Math.abs(u) / (L.half - margin);
  if (k > 1) return false;
  const top = L.y1 - margin - 0.35 * k * k, bot = L.y0 + margin + 0.25 * k * k;
  return v <= top && v >= bot;
}

/** The cocoons it starts with, hung in the web: [{ u, v, size, kind }]. */
function hangCocoons(L, n, R) {
  const kinds = ['deer', 'man', 'rabbit', 'monkey', 'rabbit', 'bird'];
  for (let k = 0; k < n; k++) {
    const kind = kinds[k % kinds.length];
    const size = { man: 1.7, deer: 1.3, monkey: 0.6, rabbit: 0.42, bird: 0.25 }[kind];
    const side = k % 2 ? 1 : -1;
    const u = side * L.half * (0.35 + 0.45 * R());
    const v = clamp(L.y1 * (0.2 + 0.55 * R()), L.y0 + size * 0.6, L.y1 - 0.3);
    L.cocoons.push({ u, v, size, kind, phase: R() * TAU, t: -1e9 });
  }
}

/* ───────────────────────────── the spider ───────────────────────────── */

const ID = idCounter('giantSpider'); // (sim/ids.js: saved with a game)
export function spawnSpider(world, o = {}) {
  const span = o.span ?? SPIDER.span;
  const k = span / SPIDER.span;
  const R = rng(o.seed ?? 3);
  const at = o.at ?? [world.size[0] / 2, 0, world.size[2] / 2];
  const S = {
    id: ++ID.n,
    kind: 'giantSpider',
    species: 'giantSpider',
    k,
    span,
    seed: o.seed ?? 3,
    p: [at[0], at[1] + SPIDER.stance * k, at[2]],
    v: [0, 0, 0],
    f: [0, 0, 1],
    u: [0, 1, 0],
    s: [1, 0, 0],
    mode: 'ground',
    state: 'lurk',
    t: 0,
    health: SPIDER.health * k ** 2,
    maxHealth: SPIDER.health * k ** 2,
    hitR: 0.5 * k,
    bodyC: null,
    bodyH: 0.4 * k,
    hunger: 0.7,
    fang: 0,
    curl: 0,
    flip: 0,
    dead: false,
    hidden: false,
    groundY: at[1],
    legs: [],
    palps: [],
    route: [],
    rest: null,
    target: null,
    carry: null,
    thread: null,
    lair: null,
    vibration: null,
    calmAt: -1e9,
    fedAt: 12 - SPIDER.digest, // (it has eaten: a few quiet seconds in its web at the start)
    stepT: 0,
    tapT: 0,
    chitterT: 0,
    flinchT: 0,
    onHit: (w, dmg, from) => hurtSpider(w, S, dmg, from),
  };
  if (o.lair !== null) {
    const L = makeLair(world, o.lair?.[0] ?? at[0], o.lair?.[1] ?? at[2], o.seed ?? 3, at[1]);
    if (L) {
      S.lair = L;
      hangCocoons(L, o.cocoons ?? 3, R);
      // (it starts at its hub, head down)
      S.mode = 'web';
      S.web = { u: 0, v: 0.1, side: 1 };
      S.f = [0, -1, 0];
      S.u = L.n.slice();
    }
  }
  S.s = cross(S.u, S.f);
  placeBody(world, S);
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1, j = i % 4;
    S.legs.push({ i, side, j, group: (j + (side > 0 ? 1 : 0)) % 2, foot: null, from: null, to: null, t: 1, dur: 0.2, lift: 0, hip: null, coxa: null, knee: null, ankle: null, on: 'ground' });
  }
  for (const side of [-1, 1]) S.palps.push({ side, base: null, mid: null, tip: null });
  for (const L of S.legs) L.foot = footRest(world, S, L, false);
  pose(world, S, 0);
  (world.giantSpiders ??= []).push(S);
  (world.bigBeasts ??= []).push(S);
  return S;
}

/* ───────── what it stands on ───────── */

function groundAt(sim, x, z, ref) {
  const ai = sim.ai;
  const y = ai?.floorAt ? ai.floorAt(x, z, ref + 1.4) : null;
  return y ?? ref;
}

/** Its frame and its body's place from what it stands on (S.mode). */
function placeBody(w, S) {
  const k = S.k;
  if (S.mode === 'web' && S.lair) {
    const L = S.lair, W = S.web;
    const c = webPoint(L, W.u, W.v);
    S.p = add(c, L.n, W.side * 0.16 * k);
    S.wantU = L.n.map((v) => v * W.side);
  } else if (S.mode === 'trunk' && S.trunk) {
    const Tr = S.trunk;
    const a = trunkAt(Tr.T, Tr.y);
    const out = [Math.cos(Tr.ang), 0, Math.sin(Tr.ang)];
    S.p = [a.x + out[0] * (a.r + SPIDER.stance * k * 0.75), Tr.y, a.z + out[2] * (a.r + SPIDER.stance * k * 0.75)];
    S.wantU = out;
  }
  S.bodyC = [S.p[0] - S.f[0] * 0.3 * k, S.p[1] - S.f[1] * 0.3 * k, S.p[2] - S.f[2] * 0.3 * k];
}

/** Turn its frame towards wantU (its back) and wantF (its head), at most rate rad/s. */
function orient(S, wantU, wantF, rate, dt) {
  let u = norm(lerp3(S.u, wantU, clamp(rate * dt, 0, 1)));
  if (!finite3(u) || len(u) < 0.5) u = wantU.slice();
  let f = sub(S.f, u.map((v) => v * dot(S.f, u)));
  if (len(f) < 1e-3) f = sub(wantF, u.map((v) => v * dot(wantF, u)));
  f = norm(f);
  if (wantF) {
    let g = sub(wantF, u.map((v) => v * dot(wantF, u)));
    if (len(g) > 1e-3) {
      g = norm(g);
      // (turned about its back, its turning rate at most)
      const s = cross(u, f);
      const ang = Math.atan2(dot(g, s), dot(g, f));
      const da = clamp(ang, -rate * dt * 1.4, rate * dt * 1.4);
      const c = Math.cos(da), sn = Math.sin(da);
      f = norm([f[0] * c + s[0] * sn, f[1] * c + s[1] * sn, f[2] * c + s[2] * sn]);
    }
  }
  S.u = u;
  S.f = f;
  S.s = cross(u, f);
}

/* ───────── its legs ───────── */

/** Where a leg's foot belongs now: its rest spot in the body frame (led by the velocity), put onto what it stands on. */
function footRest(w, S, Lg, lead = true) {
  const k = S.k;
  const a = SPIDER.footA[Lg.j] * D2R, R = SPIDER.reach[Lg.j] * k;
  const sx = Lg.side * Math.sin(a) * R, fz = Math.cos(a) * R;
  let q = [S.p[0] + S.s[0] * sx + S.f[0] * fz, S.p[1] + S.s[1] * sx + S.f[1] * fz, S.p[2] + S.s[2] * sx + S.f[2] * fz];
  if (lead) q = add(q, S.v, 0.22);
  if (S.mode === 'web' && S.lair) {
    const L = S.lair;
    const d = sub(q, L.hub);
    let u = dot(d, L.U), v = d[1];
    // (on the web: within its frame)
    u = clamp(u, -L.half, L.half);
    v = clamp(v, L.y0 + 0.05, L.y1 - 0.05);
    Lg.on = 'silk';
    return webPoint(L, u, v);
  }
  if (S.mode === 'trunk' && S.trunk) {
    const T = S.trunk.T;
    const y = Math.max(q[1], T.base + 0.05);
    const t = trunkAt(T, Math.min(y, T.top));
    if (q[1] < T.base + 0.15) {
      Lg.on = 'soil';
      return [q[0], S.groundY, q[2]];
    }
    const d = [q[0] - t.x, 0, q[2] - t.z];
    const l = Math.hypot(d[0], d[2]) || 1;
    Lg.on = 'bark';
    return [t.x + (d[0] / l) * t.r, Math.min(y, T.top), t.z + (d[2] / l) * t.r];
  }
  if (S.mode === 'thread' || S.mode === 'air' || S.state === 'dead') return null;
  Lg.on = 'soil';
  q[1] = S.ground ? S.ground(q[0], q[2]) : S.groundY;
  return q;
}

/** The free legs' pose (hanging, in the air, curled dead): in the body frame, drawn in or reaching. */
function freeFoot(S, Lg, t) {
  const k = S.k;
  const c = S.curl;
  const a = SPIDER.footA[Lg.j] * D2R;
  // (hanging: the front pairs reaching forward and out, the back pairs drawn up; curled: all in under the body)
  const reach = (S.mode === 'thread' ? [1.25, 0.95, 0.8, 0.95][Lg.j] : 1.0) * (1 - 0.72 * c);
  const R = SPIDER.reach[Lg.j] * k * reach;
  const sw = 0.06 * Math.sin(t * 2.3 + Lg.i) * (1 - c);
  const sx = Lg.side * Math.sin(a + sw) * R * (1 - 0.3 * c), fz = Math.cos(a + sw) * R;
  const down = (S.mode === 'thread' ? 0.25 : 0.55) * k * (1 - c) - 0.3 * k * c;
  return [S.p[0] + S.s[0] * sx + S.f[0] * fz - S.u[0] * down, S.p[1] + S.s[1] * sx + S.f[1] * fz - S.u[1] * down, S.p[2] + S.s[2] * sx + S.f[2] * fz - S.u[2] * down];
}

/**
 * A leg's joints from its hip and its foot (the body frame's up as the knee's way): the coxa out
 * of the rim, the ankle over the foot, the knee by the two-bone chain between. Exported for the tests.
 */
export function legJoints(S, Lg) {
  const k = S.k;
  const a = SPIDER.hipA[Lg.j] * D2R;
  const rx = Lg.side * Math.sin(a) * SPIDER.carapace[1] * 0.5 * k, fz = Math.cos(a) * SPIDER.carapace[0] * 0.42 * k;
  const hip = [S.p[0] + S.s[0] * rx + S.f[0] * fz - S.u[0] * 0.02 * k, S.p[1] + S.s[1] * rx + S.f[1] * fz - S.u[1] * 0.02 * k, S.p[2] + S.s[2] * rx + S.f[2] * fz - S.u[2] * 0.02 * k];
  const F = Lg.foot;
  const u = S.u;
  // (out: from the hip to the foot, in the body's plane)
  let out = sub(F, hip);
  out = sub(out, u.map((v) => v * dot(out, u)));
  if (len(out) < 1e-3) out = S.s.map((v) => v * Lg.side);
  out = norm(out);
  const coxa = [hip[0] + out[0] * SPIDER.coxa * k + u[0] * 0.04 * k, hip[1] + out[1] * SPIDER.coxa * k + u[1] * 0.04 * k, hip[2] + out[2] * SPIDER.coxa * k + u[2] * 0.04 * k];
  const L1 = SPIDER.femur * k, L2 = SPIDER.tibia * k, L3 = SPIDER.meta * k;
  // (the ankle: over the foot, the metatarsus steep; drawn in when curled)
  const c = S.curl;
  const steep = 0.86 - 0.2 * c;
  let ankle = [F[0] - out[0] * L3 * Math.sqrt(1 - steep * steep) + u[0] * L3 * steep, F[1] - out[1] * L3 * Math.sqrt(1 - steep * steep) + u[1] * L3 * steep, F[2] - out[2] * L3 * Math.sqrt(1 - steep * steep) + u[2] * L3 * steep];
  if (c > 0) ankle = lerp3(ankle, add(F, out, -L3 * 0.7), c * 0.6);
  let d = sub(ankle, coxa);
  let D = len(d);
  const maxD = (L1 + L2) * 0.995;
  if (D > maxD) {
    ankle = add(coxa, d, maxD / D);
    d = sub(ankle, coxa);
    D = maxD;
  }
  D = Math.max(D, Math.abs(L1 - L2) + 1e-3);
  const dn = d.map((v) => v / D);
  const aa = (L1 * L1 - L2 * L2 + D * D) / (2 * D);
  const h = Math.sqrt(Math.max(0, L1 * L1 - aa * aa));
  let pole = sub(u, dn.map((v) => v * dot(u, dn)));
  if (len(pole) < 1e-3) pole = sub(out, dn.map((v) => v * dot(out, dn)));
  pole = norm(pole);
  const knee = [coxa[0] + dn[0] * aa + pole[0] * h, coxa[1] + dn[1] * aa + pole[1] * h, coxa[2] + dn[2] * aa + pole[2] * h];
  Lg.hip = hip;
  Lg.coxa = coxa;
  Lg.knee = knee;
  Lg.ankle = ankle;
  return Lg;
}

/** The legs for dt: the steps (the gait), the free legs' pose, then every leg's joints. */
function stepLegs(sim, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const free = S.mode === 'thread' || S.mode === 'air' || S.dead;
  const speed = len(S.v);
  for (const Lg of S.legs) {
    if (free) {
      const q = freeFoot(S, Lg, S.t);
      Lg.foot = Lg.foot ? lerp3(Lg.foot, q, clamp(dt * 9, 0, 1)) : q;
      Lg.t = 1;
      Lg.lift = 0;
      continue;
    }
    if (Lg.t < 1) {
      Lg.t = Math.min(1, Lg.t + dt / Lg.dur);
      const e = Lg.t * Lg.t * (3 - 2 * Lg.t);
      const arc = Math.sin(Math.PI * Lg.t) * (0.16 + 0.05 * Math.min(speed, 3)) * S.k;
      Lg.lift = arc;
      Lg.foot = add(lerp3(Lg.from, Lg.to, e), S.u, arc);
      if (Lg.t >= 1) {
        Lg.lift = 0;
        Lg.foot = Lg.to.slice();
        // (a tap: the tip of its tarsus on bark, silk, the ground; a few a second at most heard)
        if (now - S.tapT > 0.09) {
          S.tapT = now;
          w.events?.push({ type: 'spiderTap', pos: Lg.foot.slice(), time: now, on: Lg.on, size: S.k });
        }
      }
    }
  }
  if (!free) {
    // which feet want to step: the furthest from its place first, its neighbours standing
    const want = [];
    for (const Lg of S.legs) {
      if (Lg.t < 1) continue;
      const tgt = footRest(w, S, Lg, true);
      if (!tgt) continue;
      const e = len(sub(Lg.foot, tgt));
      if (e > SPIDER.stride * S.k * (speed < 0.05 ? 0.6 : 1) || !finite3(Lg.foot)) want.push({ Lg, tgt, e });
    }
    want.sort((a, b) => b.e - a.e);
    for (const { Lg, tgt } of want) {
      const busy = S.legs.some((o) => o.t < 1 && o !== Lg && ((o.side === Lg.side && Math.abs(o.j - Lg.j) === 1) || (o.j === Lg.j && o.side !== Lg.side)));
      if (busy) continue;
      Lg.from = finite3(Lg.foot ?? [NaN]) ? Lg.foot.slice() : tgt.slice();
      Lg.to = tgt;
      Lg.t = 0;
      Lg.dur = clamp(0.26 - speed * 0.035, 0.09, 0.26);
    }
  }
  for (const Lg of S.legs) legJoints(S, Lg);
  // its palps: feeling ahead, up and down
  const k = S.k;
  for (const P of S.palps) {
    const sw = Math.sin(S.t * 5 + P.side) * 0.05 * k * (1 - S.curl);
    const base = add(add(S.p, S.f, SPIDER.carapace[0] * 0.5 * k), S.s, P.side * 0.07 * k);
    P.base = base;
    P.mid = add(add(add(base, S.f, 0.16 * k), S.u, 0.08 * k + sw), S.s, P.side * 0.05 * k);
    P.tip = add(add(add(P.mid, S.f, 0.16 * k * (1 - 0.6 * S.curl)), S.u, -0.14 * k + sw), S.s, P.side * 0.02 * k);
  }
}

/** The whole pose once (placing it): frame, feet on what it stands on, joints. */
function pose(w, S, dt) {
  placeBody(w, S);
  stepLegs({ world: w }, S, dt);
}

/* ───────── its senses ───────── */

/** The prey it could take: you, the soldiers and guards, the animals (not the birds in the air), the monkeys. */
function preyList(sim) {
  const w = sim.world;
  const out = [];
  const pl = sim.ai?.player;
  if (pl?.p && !w.playerHeld) out.push({ kind: 'player', ref: pl, size: 1.75 });
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar && !e.held && !e.devoured && !e.aboard) out.push({ kind: 'enemy', ref: e, size: 1.75 });
  for (const a of w.animals ?? []) if (!a.dead && !a.hidden && !a.air && (a.kg ?? 1) > 0.2 && a.species !== 'giantSpider') out.push({ kind: 'animal', ref: a, size: Math.max(0.3, Math.cbrt(a.kg ?? 1) * 0.35) });
  for (const m of w.monkeys ?? []) if (!m.dead && !m.hidden) out.push({ kind: 'monkey', ref: m, size: 0.6 });
  return out;
}
const preyP = (T) => T.ref.p;
const preyMoving = (T) => (T.ref.speed ?? 0) > 0.15 || !!T.ref.moving || T.kind === 'player';

/** Things caught in its web, or walking into it now: they stick (it tugs: the web shakes). */
function webCatch(sim, S) {
  const L = S.lair;
  if (!L) return null;
  const w = sim.world;
  const now = w.time ?? 0;
  let hit = null;
  for (const T of preyList(sim)) {
    const p = preyP(T);
    const mid = [p[0], p[1] + Math.min(1, T.size * 0.5), p[2]];
    const d = sub(mid, L.hub);
    const off = dot(d, L.n);
    if (Math.abs(off) > 0.28 + T.size * 0.08) continue;
    const u = dot(d, L.U), v = d[1];
    // (its body across the web's frame: its feet under its lower edge and its middle in it count)
    if (!inWeb(L, u, v, -0.05) && !inWeb(L, u, p[1] + T.size * 0.85 - L.hub[1], -0.05)) continue;
    if (!L.stuck.find((q) => q.ref === T.ref)) L.stuck.push({ ref: T.ref, kind: T.kind, u, v: clamp(v, L.y0 + 0.2, L.y1 - 0.2), t: now, pull: 0 });
    hit = T;
  }
  // (what is stuck struggles: held where it stuck, the web shaking; a man tears free after a while)
  for (let i = L.stuck.length - 1; i >= 0; i--) {
    const q = L.stuck[i];
    const R = q.ref;
    if (R.dead && q.kind !== 'animal' && q.kind !== 'monkey') {
      L.stuck.splice(i, 1);
      continue;
    }
    q.pull += 1;
    L.shake = Math.min(1, L.shake + 0.25);
    L.shakeAt = [q.u, q.v];
    if (q.kind === 'player') w.playerBitten = Math.max(w.playerBitten ?? 0, now + 0.4); // (held: you can hardly move)
    else if (q.kind === 'enemy') R.stunnedUntil = Math.max(R.stunnedUntil ?? 0, now + 0.4);
    else if (R.speed != null) R.speed = 0;
    if (now - q.t > (q.kind === 'player' || q.kind === 'enemy' ? 4 : 7) && S.target?.ref !== R) {
      // torn free (a hole in the web)
      L.torn = Math.min(1, L.torn + 0.2);
      L.stuck.splice(i, 1);
    }
  }
  return hit ?? (L.stuck.length ? preyList(sim).find((T) => L.stuck.some((q) => q.ref === T.ref)) : null);
}

/** What it senses off the web: the nearest prey it feels moving on the ground, or sees close. */
function senseNow(sim, S) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (S.senseT != null && now - S.senseT < 0.2 && now >= S.senseT) return S.sensed;
  S.senseT = now;
  let best = null;
  const eye = add(S.p, S.f, 0.2 * S.k);
  for (const T of preyList(sim)) {
    // (a monkey up in the crowns is out of its reach: only one low down, or on the ground)
    if (T.kind === 'monkey' && T.ref.p[1] - S.groundY > 1.8) continue;
    const p = preyP(T);
    const d = Math.hypot(p[0] - S.p[0], p[1] - S.p[1], p[2] - S.p[2]);
    let how = null;
    if (d < SPIDER.feel * (T.size > 1 ? 1 : 0.6) && preyMoving(T)) how = 'feel';
    else if (d < SPIDER.sight && (!sim.ai?.sees || sim.ai.sees(eye, [p[0], p[1] + T.size * 0.5, p[2]], SPIDER.sight))) how = 'sight';
    if (how && (!best || d < best.d)) best = { T, d, how };
  }
  return (S.sensed = best);
}

/** Fire, a torch, a shot: what frightens it off now (5 times a second): { p, kind } or null. */
function fearNow(sim, S) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (S.fearT != null && now - S.fearT < 0.2 && now >= S.fearT) return S.fear;
  S.fearT = now;
  S.fear = null;
  const f = fireNear(sim, S.p, 7.5);
  if (f && (f.kind !== 'torch' || f.d < 5.5)) return (S.fear = { p: f.p, kind: f.kind });
  const men = [];
  for (const e of w.enemies ?? []) if (!e.dead) men.push(e);
  const th = predatorThreat(sim, S, S.target ? { p: preyP(S.target), moving: true } : null, men);
  const nerve = SPIDER.courage + 0.5 * S.hunger - 1.6 * (1 - S.health / S.maxHealth);
  if (th && th.score > nerve) return (S.fear = { p: th.from, kind: th.kind });
  return null;
}

/* ───────── what it does to its prey ───────── */

function venom(sim, S, T) {
  const w = sim.world;
  const now = w.time ?? 0;
  const R = T.ref;
  S.fang = 1;
  w.events?.push({ type: 'spiderBite', pos: add(S.p, S.f, 0.4 * S.k), time: now, name: 'the giant spider' });
  if (T.kind === 'player') {
    (w.playerHits ??= []).push({ zone: simRandom() < 0.5 ? 'legs' : 'torso', time: now, from: S.p.slice(), weapon: 'bite', venom: true });
    w.playerBitten = Math.max(w.playerBitten ?? 0, now + SPIDER.venom);
    w.playerVenom = { until: now + SPIDER.venom, by: 'giantSpider' };
    T.bites = (T.bites ?? 0) + 1;
  } else if (T.kind === 'enemy') {
    if (sim.ai?.damage) sim.ai.damage(R, SPIDER.bite);
    else R.health = (R.health ?? 100) - SPIDER.bite;
    R.stunnedUntil = Math.max(R.stunnedUntil ?? 0, now + SPIDER.venom);
    R.venomUntil = now + SPIDER.venom;
  } else if (T.kind === 'animal') hurtAnimal(w, R, 999, S.p);
  else {
    R.dead = true;
    R.anim = 'dead';
  }
}

/** Wrapped: the victim gone into its cocoon (an enemy dead and out of the world, an animal hidden; you held). */
function wrapUp(sim, S, T) {
  const w = sim.world;
  const R = T.ref;
  if (T.kind === 'enemy') {
    if (!R.dead) {
      if (sim.ai?.damage) sim.ai.damage(R, 1e4);
      else (R.dead = true), (R.health = 0);
    }
    R.held = true;
    R.devoured = true;
  } else if (T.kind === 'animal' || T.kind === 'monkey') {
    R.dead = true;
    R.hidden = true;
  }
  S.carry = { T, size: T.size, kind: T.kind === 'animal' ? R.species : T.kind, p: R.p.slice() };
  w.events?.push({ type: 'spiderWrap', pos: R.p.slice(), time: w.time ?? 0, name: `the giant spider wraps ${T.kind === 'player' ? 'you' : T.kind === 'enemy' ? 'a man' : `a ${R.species ?? 'monkey'}`}` });
}

/** Let go of what it holds (frightened, hurt, dead): you free, a man's body left where it fell. */
function drop(sim, S) {
  const w = sim.world;
  const C = S.carry;
  if (C) {
    if (C.T.kind === 'player') w.playerHeld = null;
    else if (C.T.kind === 'enemy') {
      C.T.ref.held = false;
      C.T.ref.p = [C.p[0], S.groundY, C.p[2]];
    } else C.T.ref.p = [C.p[0], S.groundY, C.p[2]];
    // (a cocoon dropped on the ground: there, not hung)
    (S.dropped ??= []).push({ p: [C.p[0], S.groundY + C.size * 0.18, C.p[2]], size: C.size, kind: C.kind });
  }
  S.carry = null;
  if (S.target?.kind === 'player' && w.playerHeld?.by === S) w.playerHeld = null;
}

/* ───────── moving ───────── */

/** Over the ground towards (x, z) at speed; round trunks in the way. Returns the distance left. */
function moveGround(sim, S, goal, speed, dt, stop = 0.05) {
  const w = sim.world;
  let dx = goal[0] - S.p[0], dz = goal[2] - S.p[2];
  const D = Math.hypot(dx, dz);
  if (D <= stop) {
    S.v = [0, 0, 0];
    return D;
  }
  dx /= D;
  dz /= D;
  // (trunks: steered round)
  for (const T of trunksNear(w, S.p[0], S.p[2], 2.5)) {
    if (S.route[0]?.T === T) continue;
    const ox = S.p[0] - T.foot[0], oz = S.p[2] - T.foot[2], od = Math.hypot(ox, oz) || 1;
    const push = clamp((1.1 * S.k - od) / (0.8 * S.k), 0, 1);
    dx += (ox / od) * push;
    dz += (oz / od) * push;
  }
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const s = Math.min(speed, D / Math.max(dt, 1e-3));
  // (it turns to where it goes, then goes)
  const fwd = [S.f[0], 0, S.f[2]];
  const fl = Math.hypot(fwd[0], fwd[2]) || 1;
  const facing = (fwd[0] * dx + fwd[2] * dz) / fl;
  const go = s * clamp((facing + 0.3) / 1.0, 0.15, 1);
  const nx = clamp(S.p[0] + dx * go * dt, 0.3, w.size[0] - 0.3), nz = clamp(S.p[2] + dz * go * dt, 0.3, w.size[2] - 0.3);
  S.v = [(nx - S.p[0]) / dt, 0, (nz - S.p[2]) / dt];
  S.groundY = groundAt(sim, nx, nz, S.groundY);
  const y = S.groundY + SPIDER.stance * S.k * (S.state === 'stalk' && speed <= SPIDER.creep + 1e-3 ? 0.7 : 1);
  S.p = [nx, S.p[1] + (y - S.p[1]) * clamp(dt * 10, 0, 1), nz];
  orient(S, [0, 1, 0], [dx, 0, dz], SPIDER.turn, dt);
  return D;
}

/** Up or down a trunk to y (round it to ang). Returns the distance left. */
function moveTrunk(S, y, ang, speed, dt) {
  const Tr = S.trunk;
  const dy = y - Tr.y;
  const da = Math.atan2(Math.sin(ang - Tr.ang), Math.cos(ang - Tr.ang));
  const r = trunkAt(Tr.T, Tr.y).r + 0.3 * S.k;
  const D = Math.hypot(dy, da * r);
  if (D < 0.04) {
    S.v = [0, 0, 0];
    return D;
  }
  const s = Math.min(speed * dt, D);
  Tr.y += (dy / D) * s;
  Tr.ang += ((da * r) / D) * (s / r);
  const old = S.p.slice();
  placeBody(null, S);
  S.v = sub(S.p, old).map((v) => v / Math.max(dt, 1e-3));
  return D - s;
}

/** Over its web to (u, v). Returns the distance left. */
function moveWeb(S, u, v, speed, dt) {
  const W = S.web;
  const du = u - W.u, dv = v - W.v;
  const D = Math.hypot(du, dv);
  if (D < 0.03) {
    S.v = [0, 0, 0];
    return D;
  }
  const s = Math.min(speed * dt, D);
  W.u += (du / D) * s;
  W.v += (dv / D) * s;
  const old = S.p.slice();
  placeBody(null, S);
  S.v = sub(S.p, old).map((x) => x / Math.max(dt, 1e-3));
  const L = S.lair;
  return D - s;
}

/**
 * A route to `dest` from where it is: legs of { kind: 'ground' | 'foot' (to a trunk's foot) |
 * 'climb' (up or down a trunk) | 'web' (over its web) | 'onTrunk' | 'offTrunk' | 'onWeb' | 'offWeb' }.
 * dest: { kind: 'ground', p } | { kind: 'trunk', T, y, ang } | { kind: 'web', u, v }.
 */
function plan(S, dest) {
  const r = [];
  const L = S.lair;
  // (off what it is on, down to the ground, unless that is where it goes)
  let at = S.mode;
  let trunk = S.trunk?.T ?? null;
  if (at === 'web') {
    if (dest.kind === 'web') return [{ kind: 'web', u: dest.u, v: dest.v }];
    // (to the trunk at the web's side nearest where it goes, and onto it)
    const side = dest.kind === 'trunk' && dest.T === L.B ? 1 : dest.kind === 'trunk' && dest.T === L.A ? -1 : (dest.p ? Math.sign(dot(sub(dest.p, L.hub), L.U)) || 1 : 1);
    r.push({ kind: 'web', u: side * (L.half - 0.05), v: clamp(S.web.v, L.y0 + 0.4, L.y1 - 0.4) });
    r.push({ kind: 'offWeb', T: side > 0 ? L.B : L.A });
    at = 'trunk';
    trunk = side > 0 ? L.B : L.A;
  }
  if (at === 'trunk') {
    if (dest.kind === 'trunk' && dest.T === trunk) return [...r, { kind: 'climb', y: dest.y, ang: dest.ang }];
    if (dest.kind === 'web' && L && (trunk === L.A || trunk === L.B)) {
      const side = trunk === L.B ? 1 : -1;
      return [...r, { kind: 'climb', y: L.hub[1] + clamp(dest.v, L.y0 + 0.4, L.y1 - 0.4), ang: null, toward: side > 0 ? -1 : 1 }, { kind: 'onWeb', side }, { kind: 'web', u: dest.u, v: dest.v }];
    }
    r.push({ kind: 'climb', y: trunk.base + SPIDER.stance * S.k * 0.9, ang: null }, { kind: 'offTrunk' });
    at = 'ground';
  }
  if (at === 'ground' || at === 'air' || at === 'thread') {
    if (dest.kind === 'ground') return [...r, { kind: 'ground', p: dest.p }];
    const T = dest.kind === 'trunk' ? dest.T : L ? (hd(S.p, L.A.foot) < hd(S.p, L.B.foot) ? L.A : L.B) : null;
    if (!T) return r;
    r.push({ kind: 'foot', T }, { kind: 'onTrunk', T });
    if (dest.kind === 'trunk') r.push({ kind: 'climb', y: dest.y, ang: dest.ang });
    else {
      const side = T === L.B ? 1 : -1;
      r.push({ kind: 'climb', y: L.hub[1] + clamp(dest.v, L.y0 + 0.4, L.y1 - 0.4), ang: null, toward: -side }, { kind: 'onWeb', side }, { kind: 'web', u: dest.u, v: dest.v });
    }
  }
  return r;
}

/** Along its route at speed for dt; true when it has arrived. */
function follow(sim, S, speed, dt) {
  const w = sim.world;
  for (let guard = 0; guard < 4 && S.route.length; guard++) {
    const R = S.route[0];
    let done = false;
    switch (R.kind) {
      case 'ground':
        if (S.mode !== 'ground') S.mode = 'ground';
        done = moveGround(sim, S, R.p, speed, dt, R.stop ?? 0.08) <= (R.stop ?? 0.08) + 0.02;
        break;
      case 'foot': {
        S.mode = 'ground';
        const T = R.T;
        const a = Math.atan2(S.p[2] - T.foot[2], S.p[0] - T.foot[0]);
        const r = T.r0 + 0.45 * S.k;
        done = moveGround(sim, S, [T.foot[0] + Math.cos(a) * r, 0, T.foot[2] + Math.sin(a) * r], speed, dt, 0.1) < 0.14;
        break;
      }
      case 'onTrunk': {
        const T = R.T;
        S.mode = 'trunk';
        S.trunk = { T, y: Math.max(S.p[1], T.base + SPIDER.stance * S.k), ang: Math.atan2(S.p[2] - T.foot[2], S.p[0] - T.foot[0]) };
        done = true;
        break;
      }
      case 'climb': {
        const Tr = S.trunk;
        if (!Tr) {
          done = true;
          break;
        }
        // (round to the side of the web when it goes onto it: facing along it)
        let ang = R.ang ?? Tr.ang;
        if (R.toward && S.lair) {
          const L = S.lair;
          const toward = L.U.map((v) => v * R.toward);
          ang = Math.atan2(toward[2], toward[0]);
        }
        const y = clamp(R.y, Tr.T.base + 0.25 * S.k, Tr.T.top - 0.3);
        const left = moveTrunk(S, y, ang, SPIDER.climb * (speed > SPIDER.walk ? 1.8 : 1), dt);
        const upward = y > Tr.y + 0.05;
        orient(S, S.wantU, upward || S.state === 'flee' ? [0, 1, 0] : [0, -1, 0], SPIDER.turn, dt);
        if (y < Tr.y - 0.05) orient(S, S.wantU, [0, -1, 0], SPIDER.turn, dt);
        done = left < 0.05;
        break;
      }
      case 'offTrunk':
        S.mode = 'ground';
        S.trunk = null;
        S.groundY = groundAt(sim, S.p[0], S.p[2], S.groundY);
        done = true;
        break;
      case 'onWeb': {
        const L = S.lair;
        S.mode = 'web';
        const d = sub(S.p, L.hub);
        S.web = { u: clamp(dot(d, L.U), -L.half, L.half), v: clamp(d[1], L.y0 + 0.2, L.y1 - 0.2), side: Math.sign(dot(d, L.n)) || 1 };
        S.trunk = null;
        done = true;
        break;
      }
      case 'offWeb': {
        const T = R.T;
        S.mode = 'trunk';
        const L = S.lair;
        const side = T === L.B ? 1 : -1;
        const out = L.U.map((v) => -v * side);
        S.trunk = { T, y: L.hub[1] + S.web.v, ang: Math.atan2(out[2] + L.n[2] * 0.6 * S.web.side, out[0] + L.n[0] * 0.6 * S.web.side) };
        done = true;
        break;
      }
      case 'web': {
        const left = moveWeb(S, R.u, R.v, speed, dt);
        const dir = [R.u - S.web.u, R.v - S.web.v];
        const dl = Math.hypot(dir[0], dir[1]);
        const L = S.lair;
        const want = dl > 0.05 ? norm([L.U[0] * dir[0], dir[1], L.U[2] * dir[0]]) : [0, -1, 0];
        orient(S, S.wantU, want, SPIDER.turn, dt);
        done = left < 0.04;
        break;
      }
    }
    if (!done) return false;
    S.route.shift();
    if (R.kind === 'ground' || R.kind === 'web' || R.kind === 'climb' || R.kind === 'foot') return !S.route.length;
  }
  return !S.route.length;
}

function goTo(S, dest, key) {
  if (S.routeKey === key && S.route.length) return;
  S.routeKey = key;
  S.route = plan(S, dest);
}

/* ───────── what it does ───────── */

function setState(sim, S, st) {
  if (S.state === st) return;
  S.state = st;
  S.stateT = sim.world.time ?? 0;
  S.routeKey = null;
  S.route = [];
  sim.world.events?.push({ type: 'spiderState', pos: S.p.slice(), time: S.stateT, state: st });
}

function chitter(sim, S, level = 1) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (now - S.chitterT < 1.2) return;
  S.chitterT = now;
  w.events?.push({ type: 'spiderChitter', pos: S.p.slice(), time: now, level, size: S.k });
  emitSound(w, { pos: S.p, loudness_dB: 55 + 10 * level, kind: 'chitter', source: S });
}

/** One step of its mind and its body. */
function think(sim, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  S.t += dt;
  S.fang = Math.max(0, S.fang - dt * 2.5);
  if (S.lair) S.lair.shake = Math.max(0, S.lair.shake - dt * 1.5);
  if (S.dead) return deadStep(sim, S, dt);
  // fire in the air round its body: it burns
  if (sim.airCellAt && w.airT) {
    const a = sim.airCellAt(S.p[0], S.p[1], S.p[2]);
    if (a >= 0 && (w.airT[a] > 140 || (w.flame?.[a] ?? 0) > 0.2)) hurtSpider(w, S, 35 * dt, null, 'fire');
    if (S.dead) return deadStep(sim, S, dt);
  }
  const fear = fearNow(sim, S);
  if (fear && S.state !== 'flee') {
    drop(sim, S);
    S.target = null;
    S.fleeFrom = fear.p.slice();
    S.calmAt = now + SPIDER.calm;
    setState(sim, S, 'flee');
    w.events?.push({ type: 'spiderHiss', pos: S.p.slice(), time: now, size: S.k });
  }
  if (fear) {
    S.fleeFrom = fear.p.slice();
    S.calmAt = now + SPIDER.calm;
  }
  // the soldiers it comes for (or that see it close) turn on it
  if (S.state !== 'lurk' || hd(S.p, S.lair?.hub ?? S.p) > 3) {
    const tgt = S.target?.kind === 'enemy' ? S.target.ref : null;
    if ((w.enemies ?? []).some((e) => !e.dead && hd(e.p, S.p) < 20)) defendAgainst(sim, S, tgt ?? { p: S.p, moving: false });
  }
  switch (S.state) {
    case 'lurk':
      return lurk(sim, S, dt);
    case 'rush':
    case 'stalk':
      return hunt(sim, S, dt);
    case 'ambush':
      return ambush(sim, S, dt);
    case 'drop':
      return dropStep(sim, S, dt);
    case 'pounce':
      return airStep(sim, S, dt);
    case 'bite':
      return biteStep(sim, S, dt);
    case 'wrap':
      return wrapStep(sim, S, dt);
    case 'drag':
      return dragStep(sim, S, dt);
    case 'flee':
      return fleeStep(sim, S, dt);
    case 'home':
      return homeStep(sim, S, dt);
  }
}

function lurk(sim, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const L = S.lair;
  // at the hub, head down, still; now and then it shifts its legs
  if (L) {
    if (S.mode !== 'web') return setState(sim, S, 'home');
    const hub = { kind: 'web', u: 0, v: 0.1 };
    follow(sim, S, SPIDER.walk * 0.7, dt);
    if (!S.route.length && (Math.abs(S.web.u) > 0.05 || Math.abs(S.web.v - 0.1) > 0.05)) goTo(S, hub, 'hub');
    if (!S.route.length) orient(S, S.wantU, [0, -1, 0], 2, dt);
  } else S.v = [0, 0, 0];
  const caught = (S.catchT ?? -1) <= now - 0.1 || now < (S.catchT ?? 0) ? ((S.catchT = now), (S.caught = webCatch(sim, S))) : S.caught;
  const hungry = now - S.fedAt > SPIDER.digest;
  if (caught) {
    S.target = caught;
    S.vibration = { at: L.shakeAt, t: now };
    chitter(sim, S, 0.8);
    return setState(sim, S, 'rush');
  }
  if (!hungry) return;
  const sn = senseNow(sim, S);
  if (sn) {
    S.target = sn.T;
    chitter(sim, S, 0.5);
    setState(sim, S, 'stalk');
  }
}

function homeStep(sim, S, dt) {
  const L = S.lair;
  if (!L) {
    S.v = [0, 0, 0];
    return setState(sim, S, 'lurk');
  }
  goTo(S, { kind: 'web', u: 0, v: 0.1 }, 'home');
  if (follow(sim, S, SPIDER.walk, dt) && S.mode === 'web') setState(sim, S, 'lurk');
  // (on its way home it still feels what comes onto its web)
  const caught = webCatch(sim, S);
  if (caught && sim.world.time - S.fedAt > SPIDER.digest * 0.3) {
    S.target = caught;
    setState(sim, S, 'rush');
  }
}

/** After its prey: over the web to what is stuck in it; off the web, from above or low over the ground. */
function hunt(sim, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const T = S.target;
  if (!T || gone(T)) {
    S.target = null;
    return setState(sim, S, 'home');
  }
  const P = preyP(T);
  const L = S.lair;
  const stuck = L?.stuck.find((q) => q.ref === T.ref);
  if (S.state === 'rush' && stuck) {
    // (over the web straight to it)
    if (S.mode === 'web') {
      goTo(S, { kind: 'web', u: clamp(stuck.u - Math.sign(stuck.u - S.web.u) * 0.35 * S.k, -L.half, L.half), v: stuck.v + 0.5 * S.k }, `rush${stuck.u.toFixed(1)}`);
      follow(sim, S, SPIDER.run * 0.7, dt);
      if (Math.hypot(stuck.u - S.web.u, stuck.v - S.web.v) < 0.75 * S.k) return startBite(sim, S);
      return;
    }
  }
  const d = hd(P, S.p);
  if (d > 16 || now - (S.stateT ?? now) > 60) {
    S.target = null;
    return setState(sim, S, 'home');
  }
  // from above: on a trunk or its web, prey coming under it: drop onto it
  if ((S.mode === 'trunk' || S.mode === 'web') && d < 1.6 && S.p[1] - P[1] > 1.6) return startDrop(sim, S);
  // up the trunk nearest its way, if it is near enough to get there first; else low over the ground
  if (S.state === 'stalk' && S.mode === 'web' && d > 2.5) {
    const amb = ambushTree(w, S, P);
    if (amb) {
      S.amb = amb;
      return setState(sim, S, 'ambush');
    }
  }
  if (S.mode === 'web' || S.mode === 'trunk') {
    goTo(S, { kind: 'ground', p: P }, 'down');
    follow(sim, S, SPIDER.walk * 1.5, dt);
    if (S.mode !== 'ground') return;
  }
  S.route = [{ kind: 'ground', p: P, stop: 1.1 * S.k }];
  S.routeKey = 'chase';
  const close = d < 6;
  const speed = d > 6 ? SPIDER.walk * 1.4 : d > 3 ? SPIDER.creep : SPIDER.run;
  follow(sim, S, speed, dt);
  if (close && S.mode === 'ground') chitter(sim, S, 0.6);
  if (d < 2.4 * S.k && S.mode === 'ground') {
    // (the pounce: a leap onto it)
    S.mode = 'air';
    const h = norm([P[0] - S.p[0], 0, P[2] - S.p[2]]);
    const vh = Math.min(6, d / 0.42);
    S.v = [h[0] * vh, 2.2, h[2] * vh];
    setState(sim, S, 'pounce');
  }
}

/** A trunk to wait on over its prey's way (within 5 m of it, nearer it than the prey is): { T, y, ang } or null. */
function ambushTree(w, S, P) {
  const L = S.lair;
  for (const T of trunksNear(w, P[0], P[2], 5)) {
    if (L && (T === L.A || T === L.B)) {
      // (its own web's trunks: it waits on the near one)
    }
    const a = Math.atan2(P[2] - T.foot[2], P[0] - T.foot[0]);
    const y = Math.min(T.base + 2.6, T.top - 0.6);
    if (y - T.base < 1.6) continue;
    return { T, y, ang: a };
  }
  return null;
}

function ambush(sim, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const T = S.target;
  const A = S.amb;
  if (!T || gone(T) || !A) return setState(sim, S, 'home');
  const P = preyP(T);
  goTo(S, { kind: 'trunk', T: A.T, y: A.y, ang: A.ang }, 'amb');
  const there = follow(sim, S, SPIDER.walk * 1.6, dt);
  if (there && S.mode === 'trunk') {
    // (waiting head down, still, facing where it will come)
    orient(S, S.wantU, [0, -1, 0], 3, dt);
    const ang = Math.atan2(P[2] - A.T.foot[2], P[0] - A.T.foot[0]);
    S.trunk.ang += clamp(Math.atan2(Math.sin(ang - S.trunk.ang), Math.cos(ang - S.trunk.ang)), -dt, dt);
    placeBody(null, S);
  }
  const d = hd(P, S.p);
  if ((S.mode === 'trunk' || S.mode === 'web') && d < 1.9 && S.p[1] - P[1] > 1.6) return startDrop(sim, S);
  if (d > 14 || now - S.stateT > 40) {
    S.target = null;
    return setState(sim, S, 'home');
  }
}

function startDrop(sim, S) {
  const w = sim.world;
  S.thread = { a: S.p.slice(), L: 0 };
  S.mode = 'thread';
  S.trunk = null;
  setState(sim, S, 'drop');
  chitter(sim, S, 1);
  w.events?.push({ type: 'spiderDrop', pos: S.p.slice(), time: w.time ?? 0 });
}

/** Down its dragline onto its prey (fast), then the bite; it climbs back up when it missed. */
function dropStep(sim, S, dt) {
  const T = S.target;
  const Th = S.thread;
  const P = T && !gone(T) ? preyP(T) : null;
  const floor = (P ? P[1] + T.size * 0.75 : S.groundY + SPIDER.stance * S.k);
  Th.L = Math.min(Th.L + 7 * dt, Math.max(0, Th.a[1] - floor));
  // (swinging over to it a little on the line)
  const sway = P ? [clamp(P[0] - Th.a[0], -0.8, 0.8), clamp(P[2] - Th.a[2], -0.8, 0.8)] : [0, 0];
  const k = Math.min(1, Th.L / 2);
  const old = S.p.slice();
  S.p = [Th.a[0] + sway[0] * k, Th.a[1] - Th.L, Th.a[2] + sway[1] * k];
  S.v = sub(S.p, old).map((v) => v / Math.max(dt, 1e-3));
  const face = P ? norm([P[0] - S.p[0], 0.001, P[2] - S.p[2]]) : S.f;
  orient(S, face, [0, -1, 0], 6, dt);
  if (Th.a[1] - Th.L <= floor + 0.02) {
    S.mode = 'ground';
    S.groundY = groundAt(sim, S.p[0], S.p[2], S.p[1] - 1);
    S.thread = null;
    S.p[1] = Math.max(S.p[1], S.groundY + SPIDER.stance * S.k);
    if (P && Math.hypot(P[0] - S.p[0], P[2] - S.p[2]) < 1.5 * S.k) return startBite(sim, S);
    setState(sim, S, P ? 'stalk' : 'home');
  }
}

/** A leap, a fall: ballistic until it lands. */
function airStep(sim, S, dt) {
  S.v[1] -= G * dt;
  S.p = add(S.p, S.v, dt);
  const g = groundAt(sim, S.p[0], S.p[2], S.groundY);
  orient(S, [0, 1, 0], [S.v[0], 0, S.v[2]], 6, dt);
  if (S.p[1] <= g + SPIDER.stance * S.k && S.v[1] < 0) {
    S.groundY = g;
    S.p[1] = g + SPIDER.stance * S.k;
    S.v = [0, 0, 0];
    S.mode = 'ground';
    sim.world.events?.push({ type: 'spiderLand', pos: S.p.slice(), time: sim.world.time ?? 0, size: S.k });
    const T = S.target;
    if (T && !gone(T) && hd(preyP(T), S.p) < 1.6 * S.k) return startBite(sim, S);
    setState(sim, S, T ? 'stalk' : 'home');
  }
}

function startBite(sim, S) {
  S.biteT = 0;
  S.bites = 0;
  setState(sim, S, 'bite');
}

/** Holding it, the fangs in (venom), a second time if it still struggles; then it wraps it. */
function biteStep(sim, S, dt) {
  const w = sim.world;
  const T = S.target;
  if (!T || gone(T, true)) return setState(sim, S, 'home');
  const P = preyP(T);
  S.biteT += dt;
  S.v = [0, 0, 0];
  if (S.mode === 'ground') orient(S, [0, 1, 0], [P[0] - S.p[0], 0, P[2] - S.p[2]], 6, dt);
  // (it keeps hold: what it bit cannot get away; you are held while its fangs are in)
  if (T.kind === 'player') w.playerBitten = Math.max(w.playerBitten ?? 0, (w.time ?? 0) + SPIDER.venom);
  if (S.biteT > 0.25 && S.bites === 0) {
    venom(sim, S, T);
    S.bites = 1;
  }
  if (S.biteT > 1.6 && S.bites === 1 && T.kind === 'player' && (T.bites ?? 0) < 2) {
    venom(sim, S, T);
    S.bites = 2;
  }
  S.fang = Math.max(S.fang, S.biteT < 1.8 ? 1 : 0);
  if (S.biteT > 2.1) {
    S.wrapT = 0;
    wrapUp(sim, S, T);
    setState(sim, S, 'wrap');
  }
}

function wrapStep(sim, S, dt) {
  const w = sim.world;
  const C = S.carry;
  if (!C) return setState(sim, S, 'home');
  S.wrapT += dt;
  S.v = [0, 0, 0];
  C.wrap = Math.min(1, S.wrapT / SPIDER.wrapTime);
  C.spin = (C.spin ?? 0) + dt * 5;
  // (it turns the bundle over with its back legs, the silk out of its spinnerets)
  if (C.T.kind === 'player') holdPlayer(w, S, C, 'Its legs turn you over and over in silk…');
  if (S.wrapT >= SPIDER.wrapTime) {
    if (S.lair && S.lair.stuck) S.lair.stuck = S.lair.stuck.filter((q) => q.ref !== C.T.ref);
    setState(sim, S, 'drag');
  }
}

/** You, held: the view from in the silk, carried. */
function holdPlayer(w, S, C, msg) {
  const eye = [C.p[0], C.p[1] + C.size * 0.3, C.p[2]];
  w.playerHeld = { by: S, eye, dir: norm(sub(S.p, eye)), up: [0, 1, 0], t: S.t, carry: true, title: 'THE SPIDER HAS YOU', msg };
}

/** The cocoon carried back (held under it, at its spinnerets) and hung in its web. */
function dragStep(sim, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const C = S.carry;
  if (!C) return setState(sim, S, 'home');
  const L = S.lair;
  // (where in the web it hangs it: a free spot on the side it comes up)
  if (!C.spot && L) {
    const side = hd(S.p, L.A.foot) < hd(S.p, L.B.foot) ? -1 : 1;
    C.spot = { u: side * L.half * (0.35 + 0.3 * simRandom()), v: clamp(L.y1 * 0.45, L.y0 + C.size * 0.6, L.y1 - 0.3) };
  }
  if (L) {
    goTo(S, { kind: 'web', u: C.spot.u * 0.6, v: C.spot.v + 0.3 }, 'drag');
    const there = follow(sim, S, SPIDER.walk, dt);
    if (there && S.mode === 'web') {
      L.cocoons.push({ u: C.spot.u, v: C.spot.v, size: C.size, kind: C.kind, phase: simRandom() * TAU, t: now, T: C.T });
      if (C.T.kind === 'player') {
        // (hung in its web: it comes back to feed)
        w.events?.push({ type: 'devoured', pos: S.p.slice(), time: now, name: 'the giant spider' });
        w.playerHeld = null;
      }
      S.carry = null;
      S.fedAt = now;
      S.hunger = 0.2;
      S.target = null;
      return setState(sim, S, 'home');
    }
  } else if (S.mode === 'ground') {
    S.carry = null;
    S.fedAt = now;
    return setState(sim, S, 'lurk');
  }
  // the bundle: behind its spinnerets
  const k = S.k;
  const tail = add(S.p, S.f, -(SPIDER.carapace[0] * 0.5 + SPIDER.abdomen[0] + C.size * 0.45) * k * 0.9);
  const hang = S.mode === 'ground' ? [tail[0], S.groundY + C.size * 0.2, tail[2]] : add(tail, S.u, -0.1 * k);
  C.p = lerp3(C.p, hang, clamp(dt * 8, 0, 1));
  if (C.T.kind === 'enemy' || C.T.kind === 'animal' || C.T.kind === 'monkey') C.T.ref.p = C.p.slice();
  if (C.T.kind === 'player') holdPlayer(w, S, C, 'Dragged through the forest, wrapped in silk…');
}

/** Away from what frightened it (lets go of everything), keeping away till it is calm; then home. */
function fleeStep(sim, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const F = S.fleeFrom ?? S.p;
  if (S.mode === 'web' || S.mode === 'trunk' || S.mode === 'thread') {
    if (S.mode === 'thread') {
      S.mode = 'air';
      S.v = [0, 0, 0];
      S.thread = null;
    }
    // (off the web and down, on the side away from it)
    if (S.mode !== 'air') {
      goTo(S, { kind: 'ground', p: add(S.p, norm([S.p[0] - F[0], 0, S.p[2] - F[2]]), 6) }, 'fleeDown');
      follow(sim, S, SPIDER.run * 0.7, dt);
    }
  }
  if (S.mode === 'air') {
    S.v[1] -= G * dt;
    S.p = add(S.p, S.v, dt);
    const g = groundAt(sim, S.p[0], S.p[2], S.groundY);
    if (S.p[1] <= g + SPIDER.stance * S.k) {
      S.mode = 'ground';
      S.groundY = g;
      S.p[1] = g + SPIDER.stance * S.k;
      S.v = [0, 0, 0];
    }
    return;
  }
  if (S.mode === 'ground') {
    const away = norm([S.p[0] - F[0], 0, S.p[2] - F[2]]);
    const far = hd(S.p, F);
    if (far < 11) {
      const goal = [clamp(S.p[0] + away[0] * 3, 0.6, w.size[0] - 0.6), 0, clamp(S.p[2] + away[2] * 3, 0.6, w.size[2] - 0.6)];
      // (cornered against its world's edge: along it)
      if (hd(goal, S.p) < 0.5) (goal[0] = clamp(S.p[0] - away[2] * 3, 0.6, w.size[0] - 0.6)), (goal[2] = clamp(S.p[2] + away[0] * 3, 0.6, w.size[2] - 0.6));
      S.route = [{ kind: 'ground', p: goal }];
      S.routeKey = 'flee';
      follow(sim, S, SPIDER.run, dt);
    } else {
      S.v = [0, 0, 0];
      orient(S, [0, 1, 0], [F[0] - S.p[0], 0, F[2] - S.p[2]], 2, dt);
    }
  }
  if (now > S.calmAt && !fearNow(sim, S)) setState(sim, S, 'home');
}

/** Dead: off what it was on, falling to the ground, over onto its back, its legs curling in. */
function deadStep(sim, S, dt) {
  S.curl = Math.min(1, S.curl + dt / 1.4);
  S.fang = 0;
  if (S.mode !== 'ground' && S.mode !== 'dead') {
    if (S.mode !== 'air') {
      S.mode = 'air';
      S.v = [S.wantU?.[0] ?? 0, 0, S.wantU?.[2] ?? 0];
      S.thread = null;
      S.trunk = null;
    }
    S.v[1] -= G * dt;
    S.p = add(S.p, S.v, dt);
    const g = groundAt(sim, S.p[0], S.p[2], S.groundY);
    if (S.p[1] <= g + 0.25 * S.k) {
      S.groundY = g;
      S.mode = 'ground';
      S.v = [0, 0, 0];
      sim.world.events?.push({ type: 'spiderLand', pos: S.p.slice(), time: sim.world.time ?? 0, size: S.k * 1.5 });
    }
  }
  if (S.mode === 'ground') {
    // (over onto its back if it fell; where it stood, it sinks down on its curled legs)
    S.flip = Math.min(1, S.flip + dt * (S.fell ? 1.6 : 0));
    const up = S.fell ? norm(lerp3([0, 1, 0], [S.s[0] * 0.2, -1, S.s[2] * 0.2], S.flip)) : [0, 1, 0];
    orient(S, up, S.f, 4, dt);
    const y = S.groundY + (S.fell ? 0.22 : 0.16 + 0.2 * (1 - S.curl)) * S.k;
    S.p[1] += (y - S.p[1]) * clamp(dt * 6, 0, 1);
  }
  S.v = S.mode === 'air' ? S.v : [0, 0, 0];
}

/** Is its target gone (dead and not its own catch, out of the world, held by something else)? */
function gone(T, bitten = false) {
  const R = T.ref;
  if (T.kind === 'player') return !R?.p;
  if (R.devoured || R.hidden || (R.held && T.kind === 'enemy')) return true;
  return !!R.dead && !bitten;
}

/** Hurt it: a round, a blow, fire. Dead at 0 (it falls, curls up). */
export function hurtSpider(w, S, dmg, from = null, kind = 'shot') {
  if (!S || S.dead || !(dmg > 0)) return;
  S.health -= dmg;
  S.hurtT = w.time ?? 0;
  S.hurtFrom = from ? from.slice() : S.hurtFrom ?? null;
  S.flinchT = 0.4;
  w.events?.push({ type: 'spiderHurt', pos: S.p.slice(), time: w.time ?? 0, size: S.k, kind });
  if (S.health <= 0) {
    S.health = 0;
    S.dead = true;
    S.fell = S.mode !== 'ground';
    S.state = 'dead';
    if (S.carry) {
      const C = S.carry;
      if (C.T.kind === 'player') w.playerHeld = null;
      (S.dropped ??= []).push({ p: [C.p[0], S.groundY + C.size * 0.18, C.p[2]], size: C.size, kind: C.kind });
      if (C.T.kind === 'enemy') C.T.ref.held = false;
      S.carry = null;
    }
    w.events?.push({ type: 'spiderDown', pos: S.p.slice(), time: w.time ?? 0, name: 'the giant spider' });
  }
}
// (the shot that finds it: sim/wounds.js hits w.bigBeasts and calls this)
export const bigBeastHit = (w, S, dmg, from) => hurtSpider(w, S, dmg, from);

/* ───────── the world's spiders ───────── */

/** Each step (sim/forestLife.js): the placed spiders (models/giantSpider.js props) spawned once, then their minds and bodies. */
export function stepGiantSpiders(sim, dt) {
  const w = sim.world;
  if (!(dt > 0)) return;
  if (!w._spiderScan) {
    w._spiderScan = true;
    for (const pr of w.props ?? []) {
      if (pr.type !== 'giantSpider' || pr.spider) continue;
      const c = pr.params ?? {};
      const S = spawnSpider(w, { at: pr.p, span: c.span, lair: c.lair === false ? null : [pr.p[0] + (c.lairX ?? 0), pr.p[2] + (c.lairZ ?? 0)], cocoons: c.cocoons, seed: c.seed });
      S.groundY = S.lair ? S.lair.ground : (sim.ai?.floorAt?.(pr.p[0], pr.p[2], pr.p[1] + 0.5) ?? pr.p[1]);
      if (c.state === 'ground' || !S.lair) {
        S.mode = 'ground';
        S.p = [pr.p[0], S.groundY + SPIDER.stance * S.k, pr.p[2]];
        S.f = [0, 0, 1];
        S.u = [0, 1, 0];
        S.s = cross(S.u, S.f);
        for (const Lg of S.legs) Lg.foot = footRest(w, S, Lg, false);
        if (S.lair) setState(sim, S, 'home');
      }
      pr.spider = S;
    }
  }
  if (!w.giantSpiders?.length) return;
  for (const S of w.giantSpiders) {
    S.ground = (x, z) => groundAt(sim, x, z, S.groundY);
    // (its step a thirtieth of a second at most: the simulation's may be 0.2 s)
    const n = Math.max(1, Math.min(8, Math.ceil(dt / SPIDER.dt - 1e-6)));
    const h = dt / n;
    for (let k = 0; k < n; k++) {
      think(sim, S, h);
      placeBody(null, S);
      stepLegs(sim, S, h);
    }
    if (!finite3(S.p)) throw new Error('giant spider: its position went NaN');
  }
}
