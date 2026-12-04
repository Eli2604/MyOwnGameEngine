import { trunkOf, trunkAt } from './giantSpider.js';
import { fireNear } from './fear.js';
import { emitSound } from '../ai/perception.js';
import { dryWay, depthAt } from './waterShy.js';
import { parkMiller } from './rng.js';
import { idCounter } from './ids.js';

/**
 * Monkeys (models/monkeys.js: a troop where it lives; drawn by render/monkeys.js): a troop in the
 * trees, moving through the canopy (w.monkeys; w.troops).
 *
 * The canopy. For each troop, once, a graph of where a monkey can be in the trees round its home
 * (w.trees within its range): each tree's foot on the ground, points up its trunk where its boughs
 * leave it, a sitting place out along each bough; between trees, boughs that come within a leap
 * (up to MONKEY.leap m, not too far up or down) or touch (a walk across), and on the ground the
 * feet of the trees (a walk). A monkey goes from node to node along those edges (a path by
 * Dijkstra, weighed by time, leaps and the ground dearer when it is frightened):
 *   climb   up or down a trunk (hand over hand, its body upright against the bark);
 *   walk    along a bough or over the ground on all fours (running when it hurries);
 *   leap    across a gap between two trees' boughs: a ballistic arc, arms out;
 *   swing   (a long-armed kind: `swings`) hanging under the bough, a swing, let go and across.
 * At rest on a node: it sits, eats fruit (a hand to its mouth), grooms the one beside it (two of
 * the troop in a pair, one picking through the other's fur), looks round, calls; now and then the
 * troop comes down to forage on the ground round a tree's foot for a while.
 *
 * Its fears (looked at by the troop four times a second, sim/fear.js): a man close (on the ground
 * from MONKEY.fleeAt m, less high up), a shot or a blast, the giant spider near, fire: an alarm
 * call (a 'monkeyCall' event) and every one of them goes up, to the highest bough of its tree (or a
 * tree away from what frightened it), and sits there, watching, till it is calm. Curious: you,
 * standing quietly a few metres off, and a young one comes down to a low bough or onto the ground
 * near you and sits looking at you (its head turned to you).
 *
 * Afraid of water (sim/waterShy.js; each kind's waterShy, the deepest it sets a foot in): on the
 * ground a monkey goes from tree to tree only where the way is dry, and not down to a tree's foot
 * that stands in water: a river or a pool bounds the troop's ground (across it only where boughs
 * meet or come within a leap over it). At a foot on the bank it sits up, looks over the water and calls.
 *
 *   w.monkeys: [{ p, yaw, pitch, anim, phase, speed, size, coat, troop, node, edge, act, look, dead }]
 *   stepMonkeys(sim, dt)          (sim/forestLife.js)
 *   canopyOf(w, centre, range)    the graph (exported for the tests)
 */
export const MONKEY = {
  species: {
    // a macaque: grey-brown, a pink face, a short tail; a capuchin: dark, a cream face and shoulders, a long tail; a gibbon swings
    macaque: { label: 'Macaque', size: 1, kg: 8, walk: 1.0, run: 4.2, climb: 1.4, leap: 3.4, swings: false, tail: 0.35, waterShy: 0.12 },
    capuchin: { label: 'Capuchin', size: 0.8, kg: 3.5, walk: 1.0, run: 4.0, climb: 1.7, leap: 3.8, swings: true, tail: 1.0, waterShy: 0.08 },
    langur: { label: 'Langur', size: 1.05, kg: 11, walk: 1.0, run: 4.4, climb: 1.5, leap: 4.2, swings: true, tail: 1.2, waterShy: 0.1 },
  },
  fleeAt: 9, // m: a man on the ground this close (high up: half that)
  curious: [4, 14], // m: a man standing still this far off draws a young one's look
  calm: 16, // s it keeps up there after a fright
  spiderAt: 8,
  fireAt: 10,
  think: 0.25, // s between the troop's looks round
  dt: 1 / 20,
};
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const rng = (seed) => parkMiller(seed);

/* ───────────────────────────── the canopy ───────────────────────────── */

/**
 * The graph of the trees within range of centre: { nodes: [{ id, p, kind: 'foot' | 'trunk' |
 * 'bough', tree, y }], adj: [[{ to, kind, cost }]] }. A bough: a branch (not the trunk) at least
 * 1.2 m up, thick enough to bear a monkey, a node out along it. dry: { wet(p) (a foot standing
 * in water too deep for them), way(a, b) (the ground between two feet dry) }: a foot in the water
 * is no place on the ground (n.wet), and no ground link crosses water (the foot it would have
 * gone to remembered as n.bank: where it looks over the water).
 */
export function canopyOf(w, centre, range, groundAt, dry = null) {
  const nodes = [], adj = [];
  const node = (p, kind, tree, extra = {}) => {
    const n = { id: nodes.length, p, kind, tree, ...extra };
    nodes.push(n);
    adj.push([]);
    return n;
  };
  const link = (a, b, kind) => {
    const L = d3(a.p, b.p);
    adj[a.id].push({ to: b.id, kind, L });
    adj[b.id].push({ to: a.id, kind, L });
  };
  const trees = [];
  for (const t of w.trees ?? []) {
    const T = trunkOf(t);
    if (!T) continue;
    if (hd(T.foot, centre) > range) continue;
    trees.push(T);
  }
  const boughs = [];
  for (const T of trees) {
    const gy = groundAt ? groundAt(T.foot[0], T.foot[2], T.base) : T.base;
    const r0 = trunkAt(T, T.base + 0.3).r;
    const foot = node([T.foot[0] + r0 + 0.25, gy, T.foot[2]], 'foot', T);
    if (dry?.wet(foot.p)) foot.wet = true;
    // its boughs: the sturdy branches off the trunk (or off a bough near it), spread over its height
    const br = [];
    for (const s of T.tree.segs) {
      if (s.trunk) continue;
      const y = Math.min(s.a[1], s.b[1]);
      if (y - T.base < 1.2 || (s.r ?? 0.03) < 0.022) continue;
      const run = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
      if (run < 0.35) continue;
      br.push(s);
    }
    br.sort((a, b) => a.a[1] - b.a[1]);
    // (at most 7, from low to high)
    const pick = br.length <= 7 ? br : Array.from({ length: 7 }, (_, k) => br[Math.round((k * (br.length - 1)) / 6)]);
    let below = foot;
    for (const s of pick) {
      const ty = clamp(s.a[1], T.base + 0.8, T.top - 0.2);
      const ta = trunkAt(T, ty);
      const out = [s.b[0] - s.a[0], 0, s.b[2] - s.a[2]];
      const ol = Math.hypot(out[0], out[2]) || 1;
      const tn = node([ta.x + (out[0] / ol) * (ta.r + 0.05), ty, ta.z + (out[2] / ol) * (ta.r + 0.05)], 'trunk', T, { y: ty });
      link(below, tn, 'climb');
      below = tn;
      const f = 0.65;
      const bp = [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f + (s.r ?? 0.03), s.a[2] + (s.b[2] - s.a[2]) * f];
      const bn = node(bp, 'bough', T, { r: s.r ?? 0.03, dir: [out[0] / ol, out[2] / ol] });
      link(tn, bn, 'walk');
      boughs.push(bn);
    }
    if (below === foot) {
      // (no boughs: its trunk to near its top)
      const ty = Math.min(T.base + 3, T.top - 0.3);
      const ta = trunkAt(T, ty);
      const tn = node([ta.x + ta.r + 0.05, ty, ta.z], 'trunk', T, { y: ty });
      link(foot, tn, 'climb');
    }
  }
  // between trees: boughs within a leap, or touching
  for (let i = 0; i < boughs.length; i++)
    for (let j = i + 1; j < boughs.length; j++) {
      const a = boughs[i], b = boughs[j];
      if (a.tree === b.tree) continue;
      const h = hd(a.p, b.p), dy = Math.abs(a.p[1] - b.p[1]);
      if (h > 4.6 || dy > 2.2 || h < 0.2) continue;
      link(a, b, h < 0.9 && dy < 0.5 ? 'walk' : 'leap');
    }
  // on the ground: between the trees' feet
  const feet = nodes.filter((n) => n.kind === 'foot');
  let blocked = 0;
  for (let i = 0; i < feet.length; i++)
    for (let j = i + 1; j < feet.length; j++) {
      if (hd(feet[i].p, feet[j].p) >= 9) continue;
      if (dry && (feet[i].wet || feet[j].wet || !dry.way(feet[i].p, feet[j].p))) {
        // (water between them: no way on the ground; each looks over it at the other)
        if (!feet[i].wet) feet[i].bank ??= feet[j].p;
        if (!feet[j].wet) feet[j].bank ??= feet[i].p;
        blocked++;
        continue;
      }
      link(feet[i], feet[j], 'ground');
    }
  return { nodes, adj, trees, blocked };
}

/** The cheapest path (node ids) from a to b, or null: time by kind; scared, the ground is dear. */
function route(G, a, b, sp, scared = false) {
  if (a === b) return [a];
  const n = G.nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  dist[a] = 0;
  for (let it = 0; it < n; it++) {
    let u = -1, best = Infinity;
    for (let k = 0; k < n; k++) if (!done[k] && dist[k] < best) (best = dist[k]), (u = k);
    if (u < 0 || u === b) break;
    done[u] = 1;
    for (const e of G.adj[u]) {
      const c = e.L / (e.kind === 'climb' ? sp.climb : e.kind === 'leap' ? 3 : sp.run * 0.6) + (e.kind === 'leap' ? 0.6 : 0) + (scared && e.kind === 'ground' ? 20 : 0);
      if (dist[u] + c < dist[e.to]) (dist[e.to] = dist[u] + c), (prev[e.to] = u);
    }
  }
  if (!Number.isFinite(dist[b])) return null;
  const out = [];
  for (let u = b; u >= 0; u = prev[u]) out.push(u);
  return out.reverse();
}

/* ───────────────────────────── the troop ───────────────────────────── */

const TID = idCounter('monkeyTroop'); // (sim/ids.js: saved with a game)
/** A troop where a 'monkeys' prop stands: its canopy, its members on boughs round home. */
export function spawnTroop(sim, o) {
  const w = sim.world;
  const sp = MONKEY.species[o.species] ? o.species : 'macaque';
  const S = MONKEY.species[sp];
  const R = rng(o.seed ?? 1);
  const home = o.at.slice();
  const ground = (x, z, ref) => sim.ai?.floorAt?.(x, z, ref + 1.5) ?? ref;
  const shy = S.waterShy;
  const G = canopyOf(w, home, o.range ?? 14, ground, shy == null ? null : { wet: (p) => depthAt(sim, p[0], p[2], p[1]).depth > shy, way: (a, b) => dryWay(sim, a, b, shy, 0.5) });
  const troop = { id: ++TID.n, species: sp, home, G, members: [], mode: 'forage', modeUntil: (w.time ?? 0) + 30 + R() * 40, alarm: -1e9, from: null, lookT: -1, R };
  const boughs = G.nodes.filter((n) => n.kind === 'bough');
  const starts = boughs.length ? boughs : G.nodes;
  if (!starts.length) return troop;
  const n = Math.max(1, Math.round(o.count ?? 6));
  for (let k = 0; k < n; k++) {
    const nd = starts[Math.floor(R() * starts.length)];
    const young = k >= Math.ceil(n * 0.6);
    const m = {
      troop,
      species: sp,
      coat: o.coat && o.coat !== 'auto' ? o.coat : sp,
      size: S.size * (young ? 0.62 + 0.1 * R() : 0.9 + 0.2 * R()),
      young,
      kg: S.kg * (young ? 0.3 : 1),
      p: nd.p.slice(),
      yaw: R() * TAU,
      pitch: 0,
      roll: 0,
      anim: 'sit',
      phase: R(),
      speed: 0,
      node: nd.id,
      edge: null,
      path: null,
      act: null,
      look: null,
      seed: R(),
      health: 30,
      dead: false,
      hidden: false,
    };
    troop.members.push(m);
    (w.monkeys ??= []).push(m);
  }
  (w.troops ??= []).push(troop);
  return troop;
}

/** People: you and the men (on foot). */
function people(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar && !e.devoured) out.push(e);
  const pl = sim.ai?.player;
  if (pl?.p) out.push(pl);
  return out;
}

/** The troop looks round (four times a second): what frightens it (from where), who it is curious about. */
function troopLook(sim, T) {
  const w = sim.world;
  const now = w.time ?? 0;
  const c = troopCentre(T);
  let fright = null, curious = null;
  // men: close to one of them on the ground, nearer still up a tree
  for (const m of people(sim)) {
    for (const k of T.members) {
      if (k.dead) continue;
      const d = hd(m.p, k.p), up = k.p[1] - m.p[1];
      const at = up > 2.5 ? MONKEY.fleeAt * 0.35 : MONKEY.fleeAt;
      if (d < at && (!m.isPlayer || (m.speed ?? 1) > 0.05 || d < at * 0.5)) fright = { p: m.p.slice(), kind: 'man' };
    }
    const d = hd(m.p, c);
    const still = m === sim.ai?.player && !m.moving && !(m.speed > 0.3);
    if (!fright && still && d > MONKEY.curious[0] && d < MONKEY.curious[1]) curious = m;
  }
  // a shot, a blast, a roar
  for (const n of w.noises ?? []) {
    if (now - n.time > 0.6 || n.source && T.members.includes(n.source)) continue;
    if ((n.dB ?? 0) >= 105 && hd(n.p, c) < 80) fright = { p: n.p.slice(), kind: 'noise' };
  }
  // the giant spider near
  // (the giant spider: hunting, or close; sitting still in its web it is only watched)
  for (const S of w.giantSpiders ?? []) if (!S.dead && hd(S.p, c) < MONKEY.spiderAt + 6 && T.members.some((k) => !k.dead && d3(k.p, S.p) < (S.state === 'lurk' ? 3.5 : MONKEY.spiderAt))) fright = { p: S.p.slice(), kind: 'spider' };
  // a big cat on the prowl
  for (const a of w.animals ?? []) if (!a.dead && ['tiger', 'leopard', 'lion'].includes(a.species) && hd(a.p, c) < 14) fright = { p: a.p.slice(), kind: 'cat' };
  // fire
  const f = fireNear(sim, [c[0], c[1], c[2]], MONKEY.fireAt);
  if (f) fright = { p: f.p, kind: 'fire' };
  if (fright) {
    if (now - T.alarm > 2) {
      T.alarm = now;
      // (an alarm call from the first to see it: the troop goes up)
      const caller = T.members.find((k) => !k.dead);
      if (caller) {
        w.events?.push({ type: 'monkeyCall', pos: caller.p.slice(), time: now, call: 'alarm', species: T.species });
        emitSound(w, { pos: caller.p, loudness_dB: 85, kind: 'monkey', source: caller });
      }
    }
    T.from = fright.p;
    T.fright = fright.kind;
    T.calmAt = now + MONKEY.calm;
    if (T.mode !== 'alarm') {
      T.mode = 'alarm';
      for (const k of T.members) (k.path = null), (k.act = null);
    }
  } else if (T.mode === 'alarm' && now > T.calmAt) {
    T.mode = 'forage';
    T.modeUntil = now + 20 + T.R() * 30;
  }
  T.curious = T.mode !== 'alarm' ? curious : null;
}
function troopCentre(T) {
  let x = 0, y = 0, z = 0, n = 0;
  for (const k of T.members) if (!k.dead) (x += k.p[0]), (y += k.p[1]), (z += k.p[2]), n++;
  return n ? [x / n, y / n, z / n] : T.home;
}

/** Where a monkey goes next (by the troop's mode): a node id. */
function chooseGoal(T, m) {
  const G = T.G, R = T.R;
  const here = G.nodes[m.node];
  if (T.mode === 'alarm') {
    // the highest bough of its tree; if what frightened it is at that tree, a tree away from it
    const from = T.from ?? here.p;
    let best = null, bs = -Infinity;
    for (const n of G.nodes) {
      if (n.kind === 'foot') continue;
      const away = hd(n.p, from);
      const s = n.p[1] * 1.2 + Math.min(away, 12) * 0.8 - hd(n.p, here.p) * 0.35 + (T.fright === 'fire' ? away * 1.5 : 0);
      if (s > bs) (bs = s), (best = n);
    }
    return best?.id ?? m.node;
  }
  if (T.curious && m.young && m === T.members.find((k) => k.young && !k.dead)) {
    // the boldest young one: to the node nearest the man (a low bough, or the ground near him)
    const P = T.curious.p;
    let best = null, bs = Infinity;
    for (const n of G.nodes) {
      const d = hd(n.p, P);
      if (d < 3 || n.wet) continue;
      const s = d + Math.max(0, n.p[1] - P[1] - 2) * 0.6;
      if (s < bs) (bs = s), (best = n);
    }
    return best?.id ?? m.node;
  }
  if (T.mode === 'ground') {
    const feet = G.nodes.filter((n) => n.kind === 'foot' && !n.wet);
    if (feet.length) return feet[Math.floor(R() * Math.min(3, feet.length))].id;
  }
  // forage: a bough nearby (within a few links), fruit there
  const near = [];
  for (const n of G.nodes) if (n.kind === 'bough' && d3(n.p, here.p) < 7) near.push(n);
  if (!near.length) return m.node;
  return near[Math.floor(R() * near.length)].id;
}

/** On along its edge: the place, its heading and pitch, its gait. Returns true at the end. */
function travel(sim, m, dt) {
  const E = m.edge;
  const S = MONKEY.species[m.species];
  const G = m.troop.G;
  const A = G.nodes[E.from], B = G.nodes[E.to];
  const scared = m.troop.mode === 'alarm';
  E.t += dt;
  const hx = B.p[0] - A.p[0], hz = B.p[2] - A.p[2];
  const yawTo = Math.hypot(hx, hz) > 0.05 ? Math.atan2(hx, hz) : m.yaw;
  let u = clamp(E.t / E.dur, 0, 1);
  switch (E.kind) {
    case 'climb': {
      // up the bark: facing the trunk, upright
      const T = A.tree;
      const y = A.p[1] + (B.p[1] - A.p[1]) * u;
      const ta = trunkAt(T, Math.max(T.base, Math.min(T.top, y)));
      const side = Math.atan2((A.kind === 'trunk' ? A : B).p[2] - ta.z, (A.kind === 'trunk' ? A : B).p[0] - ta.x);
      m.p = [ta.x + Math.cos(side) * (ta.r + 0.12 * m.size), y, ta.z + Math.sin(side) * (ta.r + 0.12 * m.size)];
      m.yaw = Math.atan2(-Math.cos(side), -Math.sin(side));
      m.pitch = B.p[1] > A.p[1] ? -1.35 : 1.25;
      m.anim = 'climb';
      m.speed = Math.abs(B.p[1] - A.p[1]) / E.dur;
      break;
    }
    case 'leap':
    case 'swing': {
      // (a swing first hangs under the bough and swings: then lets go like a leap)
      const hang = E.kind === 'swing' ? 0.45 : 0;
      const L = E.L;
      if (E.t < hang * E.dur) {
        const s = E.t / (hang * E.dur);
        m.p = [A.p[0] + Math.sin(yawTo) * 0.25 * Math.sin(s * Math.PI), A.p[1] - 0.55 * m.size, A.p[2] + Math.cos(yawTo) * 0.25 * Math.sin(s * Math.PI)];
        m.anim = 'hang';
        m.hold = A.p.slice();
        m.pitch = -0.4 * Math.sin(s * TAU);
      } else {
        const s = (E.t - hang * E.dur) / ((1 - hang) * E.dur);
        const q = clamp(s, 0, 1);
        const from = hang ? [A.p[0], A.p[1] - 0.55 * m.size, A.p[2]] : A.p;
        const apex = 0.25 + L * 0.14;
        m.p = [from[0] + (B.p[0] - from[0]) * q, from[1] + (B.p[1] - from[1]) * q + 4 * apex * q * (1 - q), from[2] + (B.p[2] - from[2]) * q];
        m.anim = 'leap';
        m.hold = null;
        m.pitch = (0.5 - q) * 0.6;
        u = q;
      }
      m.yaw = yawTo;
      m.speed = L / E.dur;
      break;
    }
    default: {
      // along a bough, over the ground: on all fours
      m.p = [A.p[0] + (B.p[0] - A.p[0]) * u, A.p[1] + (B.p[1] - A.p[1]) * u, A.p[2] + (B.p[2] - A.p[2]) * u];
      if (E.kind === 'ground' && sim.ai?.floorAt) {
        E.gy ??= m.p[1];
        if ((E.gyT = (E.gyT ?? 0) - dt) <= 0) {
          E.gyT = 0.2;
          E.gy = sim.ai.floorAt(m.p[0], m.p[2], m.p[1] + 1) ?? m.p[1];
        }
        m.p[1] = E.gy;
      }
      m.yaw = yawTo;
      m.pitch = -Math.atan2(B.p[1] - A.p[1], Math.max(0.1, Math.hypot(hx, hz))) * 0.7;
      m.speed = E.L / E.dur;
      m.anim = m.speed > S.walk * 1.6 ? 'run' : 'walk';
    }
  }
  m.phase = (m.phase + dt * (m.anim === 'run' ? 2.6 : m.anim === 'climb' ? 1.8 : 1.4) * Math.max(0.6, m.speed)) % 1;
  void scared;
  return E.t >= E.dur;
}

/** Start along the next edge of its path. */
function nextEdge(m) {
  const G = m.troop.G;
  const S = MONKEY.species[m.species];
  const scared = m.troop.mode === 'alarm';
  const a = m.path.shift(), b = m.path[0];
  const e = G.adj[a].find((q) => q.to === b);
  if (!e) {
    m.path = null;
    return;
  }
  let kind = e.kind;
  if (kind === 'leap' && S.swings && e.L > 2) kind = 'swing';
  const v = kind === 'climb' ? S.climb * (scared ? 1.8 : 1) : kind === 'leap' || kind === 'swing' ? 1 : (scared ? S.run : S.walk * (1 + m.seed * 0.4)) * Math.sqrt(m.size);
  const dur = kind === 'leap' ? 0.35 + e.L * 0.13 : kind === 'swing' ? 0.9 + e.L * 0.12 : e.L / v;
  m.edge = { from: a, to: b, kind, L: e.L, t: 0, dur: Math.max(0.15, dur) };
  if (kind === 'leap' || kind === 'swing') m.troop.leaps = (m.troop.leaps ?? 0) + 1;
}

/** At rest on its node: sitting, eating fruit, grooming the one beside it, looking round, calling. */
function rest(sim, m, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const T = m.troop;
  const G = T.G;
  const here = G.nodes[m.node];
  m.speed = 0;
  m.pitch *= Math.max(0, 1 - dt * 6);
  m.hold = null;
  // (watching what frightened it, or you)
  const watch = T.mode === 'alarm' ? T.from : T.curious?.p ?? null;
  m.look = watch ? watch.slice() : m.act?.bank ? m.act.bank.slice() : null;
  if (!m.act || now >= m.act.until) {
    const R = T.R();
    if (T.mode === 'alarm') {
      m.act = { kind: 'alert', until: now + 1 + T.R() * 2 };
      // (still low: on up)
      if (here.kind !== 'bough' || here.p[1] - (here.tree?.base ?? 0) < 2.5) m.act.until = now;
    } else if (here.bank && R < 0.5 && now - (m.bankT ?? -99) > 12) {
      // at the water's edge: it sits up, looks over the water, and calls
      m.bankT = now;
      m.act = { kind: 'call', until: now + 1.6, bank: here.bank };
      T.bankCalls = (T.bankCalls ?? 0) + 1;
      w.events?.push({ type: 'monkeyCall', pos: m.p.slice(), time: now, call: 'contact', species: m.species, seed: m.seed });
    } else if (R < 0.3) m.act = { kind: 'go', until: now };
    else if (R < 0.55) m.act = { kind: 'eat', until: now + 4 + T.R() * 6 };
    else if (R < 0.75) {
      // grooming: a partner on the same node or close by
      const mate = T.members.find((k) => k !== m && !k.dead && !k.edge && d3(k.p, m.p) < 2.2 && (!k.act || k.act.kind !== 'groomed'));
      if (mate) {
        m.act = { kind: 'groom', until: now + 8 + T.R() * 8, mate };
        mate.act = { kind: 'groomed', until: m.act.until, mate: m };
        mate.yaw = Math.atan2(m.p[0] - mate.p[0], m.p[2] - mate.p[2]) + Math.PI;
        m.yaw = Math.atan2(mate.p[0] - m.p[0], mate.p[2] - m.p[2]);
      } else m.act = { kind: 'sit', until: now + 3 + T.R() * 4 };
    } else if (R < 0.85) {
      m.act = { kind: 'call', until: now + 1.2 };
      w.events?.push({ type: 'monkeyCall', pos: m.p.slice(), time: now, call: 'contact', species: m.species, seed: m.seed });
    } else m.act = { kind: 'sit', until: now + 3 + T.R() * 5 };
    if (m.act.kind === 'go' || (T.mode === 'alarm' && m.act.until <= now) || (T.curious && m.young)) {
      const goal = chooseGoal(T, m);
      if (goal !== m.node) {
        m.path = route(G, m.node, goal, MONKEY.species[m.species], T.mode === 'alarm');
        if (m.path?.length > 1) {
          m.act = null;
          return nextEdge(m);
        }
      }
      m.act = { kind: 'sit', until: now + 2 };
    }
  }
  m.anim = m.act.kind === 'go' ? 'sit' : m.act.kind;
  // (on a bough: sitting along it; on the ground: as it is)
  if (here.kind === 'bough' && !m.act.mate && !watch) m.yaw += Math.atan2(Math.sin(Math.atan2(here.dir[0], here.dir[1]) + Math.PI / 2 - m.yaw), Math.cos(Math.atan2(here.dir[0], here.dir[1]) + Math.PI / 2 - m.yaw)) * Math.min(1, dt * 2);
  m.p = here.p.slice();
  // (a pair grooming on one node: side by side)
  if (m.act.mate) {
    const off = m.act.kind === 'groom' ? -0.18 : 0.18;
    m.p = [here.p[0] + Math.sin(m.yaw) * off * m.size, here.p[1], here.p[2] + Math.cos(m.yaw) * off * m.size];
  }
  m.phase = (m.phase + dt * 0.7) % 1;
}

/** One monkey for dt. */
function monkeyStep(sim, m, dt) {
  if (m.dead) {
    m.anim = 'dead';
    m.speed = 0;
    // (fallen out of the tree)
    const g = sim.ai?.floorAt?.(m.p[0], m.p[2], m.p[1] + 0.5) ?? m.p[1];
    if (m.p[1] > g + 0.02) {
      m.vy = (m.vy ?? 0) - 9.81 * dt;
      m.p[1] = Math.max(g, m.p[1] + m.vy * dt);
    }
    return;
  }
  if (m.edge) {
    if (travel(sim, m, dt)) {
      m.node = m.edge.to;
      m.edge = null;
      if (m.path?.length > 1) nextEdge(m);
      else m.path = null;
    }
    return;
  }
  // (frightened: on up at once)
  if (m.troop.mode === 'alarm' && !m.path) {
    const goal = chooseGoal(m.troop, m);
    if (goal !== m.node) {
      m.path = route(m.troop.G, m.node, goal, MONKEY.species[m.species], true);
      if (m.path?.length > 1) return nextEdge(m);
      m.path = null;
    }
  }
  rest(sim, m, dt);
}

/** The troop's day: foraging through the canopy, now and then down on the ground, resting and grooming. */
function troopDay(sim, T) {
  const now = sim.world.time ?? 0;
  if (T.mode === 'alarm' || now < T.modeUntil) return;
  const R = T.R();
  T.mode = R < 0.25 ? 'ground' : 'forage';
  T.modeUntil = now + (T.mode === 'ground' ? 15 + T.R() * 20 : 30 + T.R() * 50);
  for (const k of T.members) if (!k.edge) k.act = null;
}

/** The eyes on the world (you, the camera): far troops think less often. */
function eyeDist(sim, p) {
  const w = sim.world;
  let d = Infinity;
  for (const e of [sim.ai?.player?.p, w.eye]) if (e) d = Math.min(d, d3(e, p));
  return d;
}

export function stepMonkeys(sim, dt) {
  const w = sim.world;
  if (!w._monkeyScan) {
    w._monkeyScan = true;
    for (const pr of w.props ?? []) {
      if (pr.type !== 'monkeys' || pr.troop) continue;
      const c = pr.params ?? {};
      pr.troop = spawnTroop(sim, { at: pr.p, species: c.species, count: c.count, range: c.range, coat: c.coat, seed: c.seed });
    }
  }
  if (!w.troops?.length) return;
  const now = w.time ?? 0;
  for (const T of w.troops) {
    if (!T.members.length) continue;
    // (far off, a troop thinks seldom: a quarter or a sixteenth of the steps, its time saved up)
    const d = Number.isFinite(eyeDist(sim, T.home)) ? eyeDist(sim, T.home) : 0;
    const every = d < 50 ? 1 : d < 120 ? 4 : 16;
    T.lodN = (T.lodN ?? 0) + 1;
    T.lodDt = (T.lodDt ?? 0) + dt;
    if (T.lodN < every) continue;
    const h = Math.min(T.lodDt, 1);
    T.lodN = 0;
    T.lodDt = 0;
    if (now - T.lookT >= MONKEY.think || now < T.lookT) {
      T.lookT = now;
      troopLook(sim, T);
      troopDay(sim, T);
    }
    const n = Math.max(1, Math.min(6, Math.ceil(h / MONKEY.dt - 1e-6)));
    for (const m of T.members) for (let k = 0; k < n; k++) monkeyStep(sim, m, h / n);
  }
}
