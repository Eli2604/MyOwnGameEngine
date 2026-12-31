/**
 * The 40 m ferry's decks as data (FEAT-250, WP-FERRY2; no three.js, no DOM): its decks, saloons, rails, stairs and
 * benches as drawn (src/files/rules/ferryAboard.json `plan`, the numbers of tools/authoring/makeTransitFiles.mjs's
 * ships/ships/ferry), in its hull's frame (x forward from amidships, y up from the keel, z to port). From them:
 *  - its walk body's boxes (sim/walkBodies.js: what you and its people walk on and are stopped by): each deck's floors,
 *    the saloons and what stands on the decks, the rails round the open decks (the rig's deck.rail high), the stairs'
 *    steps, their landing and their side;
 *  - its deck nav (deckNav): the open decks' walkable ground, a person's body (nav.margin) clear of what stands on them
 *    and of their edges; points across each deck in columns along it, joined where the way between is clear; the
 *    stairs joining the decks (their foot on the deck below, their landing's step-off on the one above); the benches'
 *    seats, the rails' look-out points, the saloons' doors and the deckhands' places at the lines, each by its point;
 *    the ways between (Dijkstra) and the floor's height under a point (levelAt: a deck's, a stair's step, its landing);
 *  - its hull's half breadth for its voxels (hullHalf: the drawn hull's sections, narrowing forward of its bow to the stem).
 *
 *   ABOARD                       the rules file's numbers
 *   planBoxes(D, plan?)          → walk boxes [{ min, max, kind }] (D: the rig's deck numbers: rail, railT, thick)
 *   deckNav(D?)                  → the nav (made once a set of numbers): { nodes, edges, seats, doors, lines, stairs, comps }
 *   freeAt(nav, deck, x, z)      a person can stand there (clear by the margin, on the deck)
 *   wayBetween(nav, a, b)        → node indices from node a to b (both in), or null
 *   levelAt(plan, deck, x, z)    the floor's height under (x, z) for one on that deck (a stair's step on its stairs)
 *   hullHalf(F, x, y)            the drawn hull's half breadth at (x, y) (0 outside it)
 */
import RULES from '../../../files/rules/ferryAboard.json' with { type: 'json' };

export const ABOARD = RULES;
const PLAN = RULES.plan;

/** A stair's derived numbers: its band, foot, top, rise, landing. */
export function stairOf(S, plan = PLAN) {
  const y0 = plan.decks[S.from].y, y1 = plan.decks[S.to].y;
  const n = Math.max(1, S.steps);
  const z1 = S.z0 + n * S.tread;
  return { ...S, y0, y1, n, rise: (y1 - y0) / n, z1, xc: (S.x[0] + S.x[1]) / 2 };
}

/** The walk body's boxes (see the head of the file). */
export function planBoxes(D, plan = PLAN) {
  const rail = D.rail ?? 1.1, t = D.railT ?? 0.12, thick = D.thick ?? 0.4;
  const out = [];
  const box = (min, max, kind) => out.push({ min, max, kind });
  for (const d of Object.values(plan.decks)) for (const [x0, z0, x1, z1] of d.floors) box([x0, d.y - thick, z0], [x1, d.y, z1], 'floor');
  for (const B of plan.blocks) if (B.walk !== false) box(B.box[0].slice(), B.box[1].slice(), 'wall');
  for (const [deck, x0, z0, x1, z1] of plan.rails) {
    const y = plan.decks[deck].y;
    box([x0, y, z0], [x1, y + rail, z1], 'wall');
  }
  for (const S0 of plan.stairs) {
    const S = stairOf(S0, plan);
    const [sx0, sx1] = S.x;
    for (let k = 0; k < S.n; k++) box([sx0, S.y0, S.z0 + k * S.tread], [sx1, S.y0 + (k + 1) * S.rise, S.z0 + (k + 1) * S.tread], 'floor');
    const [lx0, lz0, lx1, lz1] = S.landing.box;
    box([lx0, S.y0, lz0], [lx1, S.y1, lz1], 'floor');
    // (its open side, the stairs' and the landing's, closed to a rail's height over the landing; the landing's outer edge railed)
    box([sx0, S.y0, S.z0], [sx0 + t, S.y1 + rail, lz1], 'wall');
    box([lx0, S.y1, lz1 - t], [lx1, S.y1 + rail, lz1], 'wall');
  }
  const seat = RULES.bench.seat;
  for (const b of plan.benches) {
    const [x0, z0, x1, z1] = b.box;
    const y = plan.decks[b.deck].y;
    box([x0, y, z0], [x1, y + seat, z1], 'wall');
  }
  return out;
}

/* ------------------------------------------------------------------ the deck nav */

/** What stands on a deck, as rectangles [x0, z0, x1, z1] (in a person's way: from his feet to over his head). */
function obstaclesOf(plan, deck) {
  const y = plan.decks[deck].y;
  const R = [];
  for (const B of plan.blocks) {
    const [a, b] = B.box;
    if (a[1] < y + 1.8 && b[1] > y + 0.05) R.push([a[0], a[2], b[0], b[2]]);
  }
  for (const [d, x0, z0, x1, z1] of plan.rails) if (d === deck) R.push([x0, z0, x1, z1]);
  for (const b of plan.benches) if (b.deck === deck) R.push(b.box.slice());
  for (const S0 of plan.stairs) {
    const S = stairOf(S0, plan);
    // (on the deck it rises from: its steps and landing over it; on the deck it comes to: its landing is off its floors)
    if (S.from === deck) R.push([S.x[0], S.z0, S.x[1], S.landing.box[3]]);
  }
  return R;
}

const inRect = ([x0, z0, x1, z1], x, z, m = 0) => x >= x0 - m && x <= x1 + m && z >= z0 - m && z <= z1 + m;
const RING = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);

/** freeAt: see the head of the file (extra: a little more room asked, for the nav's own points and ways). */
export function freeAt(nav, deck, x, z, extra = 0) {
  const D = nav.decks[deck];
  if (!D) return false;
  const m = nav.margin + extra;
  const on = (px, pz) => D.floors.some((r) => inRect(r, px, pz));
  if (!on(x, z)) return false;
  for (const [cx, cz] of RING) if (!on(x + cx * m, z + cz * m)) return false;
  for (const r of D.obstacles) if (inRect(r, x, z, m)) return false;
  return true;
}

/** The way from (ax, az) to (bx, bz) on a deck is clear all along (every 5 cm, with SLACK more room than a body's margin: no corner cut between two looks). */
const SLACK = 0.02;
export function clearWay(nav, deck, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(d / 0.05));
  for (let i = 0; i <= n; i++) if (!freeAt(nav, deck, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, SLACK)) return false;
  return true;
}

/** The nearest rail's way out from (x, z) on a deck, if within `reach` of one: [nx, nz] (unit), else null. */
function railOut(plan, deck, x, z, reach) {
  let best = null, bd = reach;
  for (const [d, x0, z0, x1, z1] of plan.rails) {
    if (d !== deck) continue;
    const px = Math.max(x0, Math.min(x1, x)), pz = Math.max(z0, Math.min(z1, z));
    const dd = Math.hypot(px - x, pz - z);
    if (dd < bd && dd > 1e-6) (bd = dd), (best = [(px - x) / dd, (pz - z) / dd]);
  }
  return best;
}

const NAVS = new Map();

/** deckNav: see the head of the file (made once for a set of numbers). */
export function deckNav(plan = PLAN, N = RULES.nav) {
  const key = JSON.stringify([plan, N, RULES.bench]);
  const had = NAVS.get(key);
  if (had) return had;
  const nav = { margin: N.margin, decks: {}, nodes: [], adj: [], seats: [], doors: [], lines: [], stairs: [], plan };
  for (const [id, d] of Object.entries(plan.decks)) nav.decks[id] = { id, y: d.y, floors: d.floors, obstacles: obstaclesOf(plan, id) };
  const add = (deck, x, z, extra = {}) => {
    nav.nodes.push({ i: nav.nodes.length, deck, x, z, ...extra });
    nav.adj.push([]);
    return nav.nodes.length - 1;
  };
  const link = (a, b, cost, stair = null) => {
    nav.adj[a].push({ to: b, cost, stair });
    nav.adj[b].push({ to: a, cost, stair });
  };
  // (columns across each deck every half cell along it: in each, the free runs across, a point every cell or so in each)
  const step = N.cell / 2;
  const cols = new Map();
  for (const [id, D] of Object.entries(nav.decks)) {
    const xs = D.floors.flatMap((r) => [r[0], r[2]]), zs = D.floors.flatMap((r) => [r[1], r[3]]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const list = [];
    for (let x = x0 + step / 2; x < x1; x += step) {
      const col = [];
      let run = null;
      for (let z = z0; z <= z1 + 1e-9; z += 0.05) {
        const f = freeAt(nav, id, x, z, SLACK);
        if (f && !run) run = [z, z];
        else if (f) run[1] = z;
        if ((!f || z + 0.05 > z1 + 1e-9) && run) {
          const w = run[1] - run[0];
          const k = Math.max(1, Math.round(w / N.cell));
          for (let j = 0; j < k; j++) col.push(add(id, x, run[0] + (w * (j + 0.5)) / k));
          run = null;
        }
      }
      list.push(col);
    }
    cols.set(id, list);
    // (joined in each column and to the next where the way between is clear)
    for (let c = 0; c < list.length; c++) {
      const here = list[c];
      for (let j = 1; j < here.length; j++) {
        const a = nav.nodes[here[j - 1]], b = nav.nodes[here[j]];
        if (clearWay(nav, id, a.x, a.z, b.x, b.z)) link(a.i, b.i, Math.hypot(b.x - a.x, b.z - a.z));
      }
      for (const nc of [list[c + 1], list[c + 2]]) {
        if (!nc) continue;
        for (const ai of here)
          for (const bi of nc) {
            const a = nav.nodes[ai], b = nav.nodes[bi];
            const d = Math.hypot(b.x - a.x, b.z - a.z);
            if (d <= N.cell * 1.6 && clearWay(nav, id, a.x, a.z, b.x, b.z)) link(ai, bi, d);
          }
      }
    }
  }
  /** A point of the plan joined to the nodes near it it can walk straight to (its own node). */
  const attach = (deck, x, z, extra, reach = 2.2) => {
    const n = add(deck, x, z, extra);
    let got = 0;
    for (const o of nav.nodes) {
      if (o.i === n || o.deck !== deck || o.special) continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d <= reach && clearWay(nav, deck, x, z, o.x, o.z)) (link(n, o.i, d), got++);
    }
    return got ? n : -1;
  };
  for (const S0 of plan.stairs) {
    const S = stairOf(S0, plan);
    const foot = attach(S.from, S.xc, S.z0 - (N.margin + 0.1), { special: true, stairFoot: true });
    const top = attach(S.to, S.landing.at[0], S.landing.at[1], { special: true, stairTop: true });
    if (foot < 0 || top < 0) continue;
    // (up its steps along its middle, onto its landing, off it onto the deck above)
    const via = [
      { x: S.xc, z: S.z0, deck: S.from },
      { x: S.xc, z: S.z1, deck: S.from },
      { x: S.xc, z: S.landing.at[1], deck: S.to },
    ];
    const len = (S.z1 - S.z0) / Math.cos(Math.atan2(S.rise, S.tread)) + Math.abs(S.landing.at[0] - S.xc) + Math.abs(S.landing.at[1] - S.z1) + N.margin;
    const k = nav.stairs.push({ ...S, foot, top, via }) - 1;
    link(foot, top, len, k);
  }
  // (each bench's seats: along it, a sitter's feet out from its front; reached from the point a body's margin out from there)
  const B = RULES.bench;
  for (const b of plan.benches) {
    const [x0, z0, x1, z1] = b.box;
    const [fx, fz] = b.face;
    const alongX = Math.abs(fx) < Math.abs(fz);
    const len = alongX ? x1 - x0 : z1 - z0;
    const n = Math.max(1, Math.floor(len / B.pitch));
    for (let k = 0; k < n; k++) {
      const s = (len * (k + 0.5)) / n;
      // (its front: the side it faces)
      const fxEdge = fx > 0 ? x1 : fx < 0 ? x0 : null, fzEdge = fz > 0 ? z1 : fz < 0 ? z0 : null;
      const x = alongX ? x0 + s : fxEdge + fx * B.out;
      const z = alongX ? fzEdge + fz * B.out : z0 + s;
      const node = attach(b.deck, x + fx * (N.margin + 0.05), z + fz * (N.margin + 0.05), { special: true, seatApproach: true });
      if (node >= 0) nav.seats.push({ deck: b.deck, x, z, face: [fx, fz], node, taken: null });
    }
  }
  for (const d of plan.doors) {
    const node = attach(d.deck, d.at[0], d.at[1], { special: true, door: true });
    if (node >= 0) nav.doors.push({ deck: d.deck, node });
  }
  for (const l of plan.lines) {
    const node = attach(l.deck, l.at[0], l.at[1], { special: true, line: true });
    if (node >= 0) nav.lines.push({ deck: l.deck, node, out: railOut(plan, l.deck, l.at[0], l.at[1], 3) ?? [1, 0] });
  }
  // (the look-out points: plain points by a rail, facing out over it)
  for (const o of nav.nodes) {
    if (o.special) continue;
    const out = railOut(plan, o.deck, o.x, o.z, N.margin + N.rail);
    if (out) o.out = out;
  }
  // (what is joined to what: a person keeps to his part of the decks)
  nav.comp = new Int32Array(nav.nodes.length).fill(-1);
  let c = 0;
  for (let s = 0; s < nav.nodes.length; s++) {
    if (nav.comp[s] >= 0) continue;
    const q = [s];
    nav.comp[s] = c;
    while (q.length) for (const e of nav.adj[q.pop()]) if (nav.comp[e.to] < 0) (nav.comp[e.to] = c), q.push(e.to);
    c++;
  }
  nav.comps = c;
  NAVS.set(key, nav);
  return nav;
}

/** wayBetween: see the head of the file (Dijkstra over the nav's few hundred points). */
export function wayBetween(nav, a, b) {
  if (a === b) return [a];
  if (nav.comp[a] !== nav.comp[b]) return null;
  const n = nav.nodes.length;
  const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  dist[a] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) (best = dist[i]), (u = i);
    if (u < 0) return null;
    if (u === b) break;
    done[u] = 1;
    for (const e of nav.adj[u]) {
      const d = best + e.cost;
      if (d < dist[e.to]) (dist[e.to] = d), (prev[e.to] = u);
    }
  }
  const out = [];
  for (let u = b; u >= 0; u = prev[u]) out.push(u);
  return out.reverse();
}

/** The stair (its index) of the nav's edge between two nodes, or -1. */
export function stairBetween(nav, a, b) {
  for (const e of nav.adj[a]) if (e.to === b && e.stair != null) return e.stair;
  return -1;
}

/** levelAt: see the head of the file. */
export function levelAt(plan, deck, x, z) {
  for (const S0 of plan.stairs) {
    const S = stairOf(S0, plan);
    if (x < S.x[0] || x > S.x[1]) continue;
    const [lx0, lz0, lx1, lz1] = S.landing.box;
    if (x >= lx0 && x <= lx1 && z >= lz0 && z <= lz1) return S.y1;
    if (z >= S.z0 && z < S.z1) return S.y0 + S.rise * Math.min(S.n, Math.floor((z - S.z0) / S.tread) + 1);
  }
  return plan.decks[deck].y;
}

/** hullHalf: see the head of the file. */
export function hullHalf(F, x, y, plan = PLAN) {
  const L = F.length / 2;
  const H = plan.hull, S = H.sections;
  if (x < -L || x > L || y < S[0][0] || y > S[S.length - 1][0]) return 0;
  let h = S[S.length - 1][1];
  for (let i = 1; i < S.length; i++) {
    if (y <= S[i][0]) {
      const u = (y - S[i - 1][0]) / Math.max(1e-9, S[i][0] - S[i - 1][0]);
      h = S[i - 1][1] + (S[i][1] - S[i - 1][1]) * u;
      break;
    }
  }
  if (x <= H.bow) return h;
  const t = (x - H.bow) / Math.max(1e-9, L - H.bow);
  return h * (1 - t) + H.stem * t;
}
