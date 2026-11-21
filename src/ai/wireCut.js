/**
 * Wire cutters (PLAN3 Y): a squad whose way is barred by wire (barbed or razor wire along a wall's
 * top: sim/wire.js; the agents do not vault or climb it) and that has no way round cuts a way
 * through it. Pure logic over the squad (ai/squad.js) and its host (host.wireCrossing, host.cutWire).
 *
 *  - The want (requestCut): a route the squad's grid has no way along (ai/squad.js route: the goal
 *    not reached) whose straight line crosses wire: the man with the cutters (m.kit.cutters: the
 *    leader's, the engineer's) is sent to the wire where the way meets it, on the near side, the
 *    others hold (cover him).
 *  - The cut (stepCut): kneeling at the wall, CUT.time s of snipping (heard close by), the wire
 *    cut back either side (a gap CUT.gap m wide: host.cutWire); the squad's grid built again (the
 *    vault over the wall where the gap is: ai/squad.js buildParkour), and the men sent on again
 *    where they were going. "Wire, cutters up" / "Wire's cut, through".
 *  - No cutters in the squad, or no wire on the way: nothing (they go as near as they can).
 *
 *   requestCut(sq, p0, p1, m)   a way p0 → p1 for m with no route: cut one if wire is the reason
 *   stepCut(sq, dt)             the drill under way
 */
export const CUT = { time: 6, gap: 1.4, stand: 0.85, again: 20 };

const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const fit = (m) => !m.dead && !m.down && !m.crawling && m.canFire !== false && !m.wounds?.armL && !m.wounds?.armR;

/** The man of the squad with wire cutters, nearest p (or null). */
export function cutterOf(sq, p) {
  let best = null, bd = Infinity;
  for (const m of sq.members()) {
    if (!fit(m) || !m.kit?.cutters) continue;
    const d = d2(m.p, p);
    if (d < bd) (bd = d), (best = m);
  }
  return best;
}

export function requestCut(sq, p0, p1, m = null) {
  const H = sq.host;
  if (sq.cut || !H.wireCrossing || !H.cutWire) return null;
  // (not the same wire over and over: once a while)
  if (sq.cutTried && sq.time - sq.cutTried < CUT.again) return null;
  const X = H.wireCrossing(p0, p1);
  if (!X) return null;
  const who = cutterOf(sq, X.at);
  sq.cutTried = sq.time;
  if (!who) return null;
  // where he kneels: at the foot of the wall on the near side (the way's side), facing it
  const W = X.W;
  const ax = W.b[0] - W.a[0], az = W.b[2] - W.a[2], L = Math.hypot(ax, az) || 1;
  let nx = -az / L, nz = ax / L;
  if ((p0[0] - X.at[0]) * nx + (p0[2] - X.at[2]) * nz < 0) (nx = -nx), (nz = -nz);
  const stand = [X.at[0] + nx * CUT.stand, p0[1], X.at[2] + nz * CUT.stand];
  const k = sq.nearestFree?.(stand[0], stand[2], stand[1]);
  const at = k >= 0 ? sq.cellPos(k) : stand;
  sq.cut = { X, who, at, face: [-nx, -nz], phase: 'go', t: 0, goals: new Map() };
  // (where they were all going: sent on again once it is cut)
  for (const q of sq.members()) if (q.path?.length) sq.cut.goals.set(q, q.path[q.path.length - 1].slice());
  if (m && !sq.cut.goals.has(m)) sq.cut.goals.set(m, p1.slice());
  sq.say?.(who, `${sq.unit}, wire, no way round, cutters up`, 'order');
  sq.follow(who, sq.route(who.p, at, who, { links: false }), 'run', (q) => (q.arrived = true));
  who.cutting = sq.cut;
  return sq.cut;
}

export function stepCut(sq, dt) {
  const C = sq.cut;
  if (!C) return false;
  const m = C.who;
  C.t += dt;
  if (!fit(m)) {
    // (he is down: another with cutters takes over, else it is given up)
    const other = cutterOf(sq, C.X.at);
    m.cutting = null;
    if (!other) {
      sq.cut = null;
      return false;
    }
    C.who = other;
    C.phase = 'go';
    C.t = 0;
    other.cutting = C;
    sq.follow(other, sq.route(other.p, C.at, other, { links: false }), 'run', (q) => (q.arrived = true));
    return true;
  }
  if (C.phase === 'go') {
    // (sent somewhere else meanwhile: back to the wire)
    const end = m.path?.[m.path.length - 1];
    if (end && d2(end, C.at) > 0.6) sq.follow(m, sq.route(m.p, C.at, m, { links: false }), 'run', (q) => (q.arrived = true));
    if ((m.arrived && !m.path) || d2(m.p, C.at) < 0.4) {
      C.phase = 'cut';
      C.t = 0;
      m.path = null;
    } else if (C.t > 40) {
      // (he cannot get to it)
      m.cutting = null;
      sq.cut = null;
    }
    return true;
  }
  if (C.phase === 'cut') {
    m.yaw = Math.atan2(C.face[0], C.face[1]);
    m.anim = 'laserCut'; // (at the wall, both hands at the wire, working)
    m.cutAnim = true;
    if ((C.snipT = (C.snipT ?? 0) - dt) <= 0) {
      C.snipT = 0.8;
      sq.host.noise?.({ p: C.X.at.slice(), loud: 45, kind: 'snip' });
    }
    if (C.t < CUT.time) return true;
    const gap = sq.host.cutWire(C.X.at, CUT.gap);
    m.cutAnim = false;
    m.anim = 'idle';
    m.cutting = null;
    sq.cut = null;
    sq.cutTried = null;
    sq.wireCuts = (sq.wireCuts ?? 0) + 1;
    if (!gap) return false;
    sq.say?.(m, `${sq.unit}, wire's cut, through`, 'order');
    // the grid again: the wall vaulted where the gap is
    sq.rebuildNav();
    sq.navAge = 0;
    // (each on to where he could not get: m.wantTo, set by the route that found no way; else where he was going)
    for (const q of sq.members()) {
      const goal = q.wantTo ?? C.goals.get(q);
      q.wantTo = null;
      if (q.dead || !goal) continue;
      sq.follow(q, sq.route(q.p, goal, q, { links: true }), q.moveMode ?? 'run', q.then ?? ((x) => (x.arrived = true)));
    }
    return false;
  }
  return false;
}
