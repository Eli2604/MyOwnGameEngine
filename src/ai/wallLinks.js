/**
 * The parkour wall moves as links of the squads' route grid (FEAT-27; the moves: ai/wallMoves.js,
 * the grid and its other links, the vaults, climbs and drops: ai/squad.js buildParkour). Pure logic.
 *
 *  - buildWallLinks(sq, plain): found in the voxels (the host's solid) when a member who knows a wall
 *    move first routes after the grid was built (sq.wallLinks: cell -> [{ to, kind0, wall }]): from
 *    each cell to each of RULES.links.dirs ways, where the ground a few cells ahead stops being a plain
 *    step (a gap, a wall, a ledge), the move planWall finds there for the ablest man at the run-up's
 *    speed, if it ends on a cell to stand on. A wall top higher than a jump climb's ground (a
 *    tic-tac's ledge) becomes a cell to stand on too (sq.wallTop), with its drops down.
 *  - wallLinkCost(sq, L, m, a): what the link costs m in metres of running (its time, the effort, the
 *    risk of a fall at his odds; RULES.cost), Infinity when he does not know the move (his own tree:
 *    a man with none keeps today's routes), cannot (wounded, loaded) or is not sure enough of it.
 *  - wallOdds(sq, L, m): his odds on it (planWall for his skill), kept per link by skill.
 *
 * Nothing is built in a scene where no one knows a wall move, and no route of anyone else changes.
 */
import { planWall, wallRoot, wallSkill, perp, WALL, WALL_RULES as RULES } from './wallMoves.js';
import { surface, clear } from './parkour.js';
import { knows } from './skills.js';

/** The wall moves that are links (the flip is an evade, ai/wallMoves.js pickWallFlip). */
export const LINK_KINDS = RULES.links.kinds;

/** Does m know wall move `kind` and can he do it now (a: ai/parkour.js ability)? Only from a tree of his own. */
export function knowsWall(m, kind, a) {
  if (!m?.skills || !a || a.none || a.wounded || !knows(m, kind)) return false;
  // (the tic-tac and the cat leap end in a climb-up: what his load and weapon let him climb)
  return kind === 'wallRun' ? (a.carry ?? 0) <= 38 : (a.climb ?? 0) > 0;
}
/** Does he know any of the wall links (so the grid needs them)? */
export const wallMover = (m) => !!m?.skills && !m.dead && LINK_KINDS.some((k) => knows(m, k));

const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIRS8 = [...DIRS4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** The links, built on sq's grid (sq.walk, sq.fy, sq.solidCell...); plain: { up, down } (m: a plain step). */
export function buildWallLinks(sq, plain = { up: 0.6, down: 0.8 }) {
  const t0 = performance.now();
  const links = new Map();
  sq.wallLinks = links;
  const H = sq.host, { nx, nz, cs } = sq, R = RULES.links;
  if (!H?.solid || !sq.walk) return links;
  const solid = (x, y, z) => H.solid(x, y, z);
  const env = H.wallMu ? { mu: (x, y, z) => H.wallMu(x, y, z) } : {};
  wallTops(sq, solid);
  const plan = (p, dir, kind) => planWall(solid, R.plannedBy, p, dir, R.speed, env, { want: kind });
  let n = 0, tried = 0;
  for (let k = 0; k < nx * nz; k++) {
    if (!sq.walk[k]) continue;
    const i = k % nx, j = (k / nx) | 0, p = sq.cellPos(k);
    for (const [di, dj] of R.dirs === 8 ? DIRS8 : DIRS4) {
      const step = Math.hypot(di, dj), dir = [di / step, dj / step];
      // the first cell ahead that is not a plain step from the one before it
      let hit = -1, prev = k;
      for (let q = 1; q * cs * step <= R.ahead; q++) {
        const a = i + di * q, b = j + dj * q;
        if (a < 0 || b < 0 || a >= nx || b >= nz) break;
        const kk = b * nx + a, dh = sq.fy[kk] - sq.fy[prev];
        if (!sq.walk[kk] || dh > plain.up || dh < -plain.down) {
          hit = q;
          break;
        }
        prev = kk;
      }
      if (hit < 0) continue;
      const dist = (hit - 0.5) * cs * step;
      // (cheap looks first, as planWall's own: a wall beside him; a gap ahead; a ledge ahead too high to climb, a wall beside it)
      const side = (q, far) => [1, -1].some((s) => [0.3, 0.6, 0.9, 1.2, 1.5].some((d) => d <= far && solid(q[0] + dir[1] * s * d, q[1] + 1.0, q[2] - dir[0] * s * d)));
      // (the ledge's first column over a jump climb's height, within a cell or two past the first that is not plain)
      const col = [0.3, 0.7, 1.1].map((o) => [p[0] + dir[0] * (dist + o), p[2] + dir[1] * (dist + o)]).find(([x, z]) => solid(x, p[1] + 2.35, z));
      // (a gap: no floor within 0.6 m under his, past where the plain ground stops: its edge kept clear of, a cell or two)
      const gap = [0.1, 0.3, 0.5, 0.7, 0.9, 1.1].some((o) => !solid(p[0] + dir[0] * (dist + o), p[1] - 0.6, p[2] + dir[1] * (dist + o)));
      for (const kind of LINK_KINDS) {
        if (kind === 'ticTac' ? dist < R.tic[0] || dist > R.tic[1] : dist > R.near) continue;
        if (kind !== 'ticTac' && !gap) continue;
        if (kind === 'wallRun' && !side(p, 1.0)) continue;
        if (kind === 'catLeap' && !ledgeAcross(solid, p, dir, dist)) continue;
        if (kind === 'ticTac' && (!col || solid(col[0], p[1] + RULES.links.topMax, col[1]) || !side([p[0] + dir[0] * (dist - 1.15), p[1], p[2] + dir[1] * (dist - 1.15)], 1.5))) continue;
        tried++;
        const P = plan(p, dir, kind);
        if (!P) continue;
        const r = wallRoot(kind, 1, P.geo), [px, pz] = perp(dir, 1);
        const E = [p[0] + dir[0] * r.f + px * r.side, p[1] + r.up, p[2] + dir[1] * r.f + pz * r.side];
        const ke = sq.cellOf(E[0], E[2]);
        if (ke < 0 || ke === k || !sq.walk[ke] || Math.abs(sq.fy[ke] - E[1]) > R.endY) continue;
        if (H.wireAcross?.(p, E)) continue; // (not over wire)
        const C = RULES.cost;
        if (!links.has(k)) links.set(k, []);
        links.get(k).push({ to: ke, kind0: kind, wall: { kind, geo: P.geo, dur: P.dur, mu: P.mu, from: p.slice(), dir, cost0: P.dur * C.pace + C.effort, odds: new Map() } });
        n++;
      }
    }
  }
  sq.wallStats = { links: n, tried, ms: performance.now() - t0 };
  return links;
}

/** Beyond the gap ahead (from dist m), within a cat leap's reach: a face rising to a ledge it reaches (WALL.catLeap minH .. maxH over his floor)? */
function ledgeAcross(solid, p, dir, dist) {
  const C = WALL.catLeap;
  for (let t = dist + 0.3; t <= dist + C.maxGap + 0.4; t += 0.25) {
    const x = p[0] + dir[0] * t, z = p[2] + dir[1] * t;
    if (solid(x, p[1] + C.minH + 0.05, z)) return !solid(x, p[1] + C.maxH + 0.05, z);
  }
  return false;
}

/**
 * Wall tops higher than buildParkour's raised cells (a jump climb's 2.35 m over the ground round them)
 * up to RULES.links.topMax: cells to stand on (sq.wallTop), a broad top flooded in from its edges, and
 * the drops down off them (sq.parkourLinksAt, the squad's own probe).
 */
function wallTops(sq, solid) {
  const { nx, nz } = sq, raw = sq.solidCell, R = RULES.links;
  const top = (sq.wallTop = new Uint8Array(nx * nz));
  if (!raw) return;
  const q = [];
  for (let k = 0; k < nx * nz; k++) {
    if (!raw[k] || sq.walk[k]) continue;
    const i = k % nx, j = (k / nx) | 0;
    let g = Infinity;
    for (let dj = -2; dj <= 2; dj++)
      for (let di = -2; di <= 2; di++) {
        const a = i + di, b = j + dj;
        if (a >= 0 && b >= 0 && a < nx && b < nz && !raw[b * nx + a]) g = Math.min(g, sq.fy[b * nx + a]);
      }
    if (g === Infinity) continue;
    const [x, , z] = sq.cellPos(k);
    const t = surface(solid, x, z, g + 0.1, R.topMax + 0.3);
    if (!(t > g + 2.35) || t - g > R.topMax || !clear(solid, x, z, t, 0.1, 1.75) || !sq.standsOn(x, z, t)) continue;
    top[k] = 1;
    sq.walk[k] = 1;
    sq.fy[k] = t;
    q.push(k);
  }
  for (let h = 0; h < q.length; h++) {
    const k = q[h], i = k % nx, j = (k / nx) | 0;
    for (const [di, dj] of DIRS4) {
      const a = i + di, b = j + dj, kk = b * nx + a;
      if (a < 0 || b < 0 || a >= nx || b >= nz || !raw[kk] || sq.walk[kk]) continue;
      const [x, , z] = sq.cellPos(kk);
      const t = surface(solid, x, z, sq.fy[k] - 0.3, 0.6);
      if (Math.abs(t - sq.fy[k]) > 0.3 || !clear(solid, x, z, t, 0.1, 1.75) || !sq.standsOn(x, z, t)) continue;
      top[kk] = 1;
      sq.walk[kk] = 1;
      sq.fy[kk] = t;
      q.push(kk);
    }
  }
  for (const k of q) sq.parkourLinksAt?.(k);
}

/** His odds on link L (planWall for his skill and fitness from the link's start), kept on the link by skill. */
export function wallOdds(sq, L, m) {
  const W = L.wall, key = wallSkill(m).toFixed(2);
  if (!(W.odds instanceof Map)) W.odds = new Map(); // (a route read back from a saved game: its cache gone)
  let o = W.odds.get(key);
  if (o === undefined) {
    const H = sq.host, solid = H?.solid && ((x, y, z) => H.solid(x, y, z));
    const P = solid ? planWall(solid, { skill: m?.skill, fitness: m?.fitness }, W.from, W.dir, RULES.links.speed, H.wallMu ? { mu: (x, y, z) => H.wallMu(x, y, z) } : {}, { want: W.kind }) : null;
    o = P ? P.odds : 0;
    W.odds.set(key, o);
  }
  return o;
}

/** What link L costs m (metres of running), or Infinity: not his (RULES.cost). a: his ability. */
export function wallLinkCost(sq, L, m, a) {
  if (!knowsWall(m, L.wall.kind, a)) return Infinity;
  const o = wallOdds(sq, L, m), C = RULES.cost;
  if (o < C.minOdds) return Infinity;
  return L.wall.cost0 + (1 - o) * C.risk;
}
