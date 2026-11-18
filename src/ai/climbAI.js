import { extractHolds } from '../models/climbRock.js';
import { newClimber, settle, stepPump, LIMBS, startHolds, nextMove, handAllows, climbLevel, rockFrame } from './climb.js';
import { knows } from './skills.js';

/**
 * Soldiers who climb (docs/plans/PLAN1.md 5: AI climb edges). A rock face (models/climbRock.js) is a way up
 * for a man who has learnt it (ai/skills.js rockClimb): the squad's grid (ai/squad.js
 * buildParkour) gets the rock's top as ground to stand on and a link from the foot of the face
 * to the top up each lane a climber can get up (`climbLanes`: tried once per rock, the moves and
 * the time it takes). A man whose path runs up one climbs it (`startAIClimb`, `stepAIClimb`): a
 * move every MOVE_T s or so (slower the less he has learnt), his forearms pumping, a fall if he
 * loses his stance, a mantle at the top. `m.onRock.pose` (world points: hips, hands, feet, his
 * facing) is what render/enemies.js draws him in.
 */
export const MOVE_T = { regular: 1.4, veteran: 1.1, elite: 0.85 };
export const LANES = 5;

/** Its holds (found once). */
export const holdsOf = (rec) => (rec.holds ??= extractHolds(rec.spec));

/**
 * The lanes up a rock: across its face, each tried by a climber of `level` from the foot to the
 * top (greedy: the next move up each time). { x (local), ok, moves, time } each.
 */
export function climbLanes(rec, level = 'regular', allow = () => true) {
  if (rec.lanes?.[level]) return rec.lanes[level];
  const H = holdsOf(rec);
  const S = rec.spec;
  const out = [];
  for (let i = 0; i < LANES; i++) {
    const x = -S.w / 2 + (S.w * (i + 0.5)) / LANES;
    if (Math.abs(x) > S.w / 2 - 0.4) continue;
    const st = startHolds(H, [x, 0, 0], allow);
    let ok = false, moves = 0;
    if (st.handL && st.handR && st.footL && st.footR) {
      const cl = newClimber(H, st, { level });
      if (cl.body.ok)
        for (moves = 0; moves < 80; moves++) {
          if (topped(cl, S)) {
            ok = true;
            break;
          }
          const m = nextMove(cl, [0, 1, 0], allow);
          if (!m) break;
          cl.limbs[m.limb] = { hold: m.hold };
          if (!settle(cl).ok) break;
        }
    }
    out.push({ x, ok, moves, time: moves * (MOVE_T[level] ?? 1.4) + 3 });
  }
  (rec.lanes ??= {})[level] = out;
  return out;
}

/** A hand near enough the top to mantle over it. */
export const topped = (cl, S) => ['handL', 'handR'].some((l) => (cl.limbs[l]?.hold?.p[1] ?? -1) > S.h - 0.55);

/** Start up a lane (the man at its foot). */
export function startAIClimb(m, rec, lane, now = 0) {
  const level = climbLevel((a) => knows(m, a));
  if (!level) return false;
  const allow = handAllows((a) => knows(m, a));
  const H = holdsOf(rec);
  const st = startHolds(H, [lane.x, 0, 0], allow);
  if (!st.handL || !st.handR || !st.footL || !st.footR) return false;
  const cl = newClimber(H, st, { level });
  if (!cl.body.ok) return false;
  m.onRock = { rec, frame: rockFrame(rec), cl, allow, level, t0: now, moveT: 0.6, checkT: 0, lane };
  m.path = null;
  m.anim = 'climbRock';
  poseOf(m);
  return true;
}

/**
 * A step of his climb: 'climbing', 'top' (over it: he stands on the top, m.onRock gone), or
 * 'fell' (off: { from: the height he fell } in m.climbFall; m.onRock gone).
 */
export function stepAIClimb(m, dt) {
  const C = m.onRock;
  if (!C) return null;
  const cl = C.cl;
  const S = C.rec.spec;
  stepPump(cl, cl.sol, dt);
  C.checkT += dt;
  if (C.checkT > 1 || ['handL', 'handR'].some((h) => cl.limbs[h] && cl.pump[h] >= 1)) {
    C.checkT = 0;
    for (const h of ['handL', 'handR']) if (cl.limbs[h] && cl.pump[h] >= 1) cl.limbs[h] = null;
    const b = settle(cl);
    if (!b.ok) {
      if (b.slip && cl.limbs[b.slip]) cl.limbs[b.slip] = null;
      if (!settle(cl).ok) cl.falling = true;
    }
  }
  if (m.dead || m.down) cl.falling = true;
  if (cl.falling) return fallOff(m);
  // over the top
  if (topped(cl, S)) {
    const top = C.frame.toWorld([cl.com[0], S.h, S.h * cl.F.t - 0.5]);
    m.p = [top[0], top[1], top[2]];
    m.onRock = null;
    m.anim = 'mantle';
    return 'top';
  }
  C.moveT -= dt;
  if (C.moveT <= 0) {
    // a breather when pumped: shake out (only when the stance holds without that arm)
    const m2 = nextMove(cl, [0, 1, 0], C.allow);
    if (!m2) return fallOff(m, true);
    C.from = { limb: m2.limb, p: (cl.limbs[m2.limb]?.hold?.p ?? cl.com).slice() };
    cl.limbs[m2.limb] = { hold: m2.hold };
    if (!settle(cl).ok) cl.falling = true;
    C.moveT = (MOVE_T[C.level] ?? 1.4) * (1 + 0.6 * Math.max(cl.pump.handL, cl.pump.handR));
    C.moveDur = Math.min(0.6, C.moveT * 0.6);
  }
  poseOf(m, dt);
  return 'climbing';
}

/** Off the rock: down at its foot, from the height he was at. */
function fallOff(m, stuck = false) {
  const C = m.onRock;
  const cl = C.cl;
  const from = C.frame.toWorld(cl.com);
  const land = C.frame.toWorld([cl.com[0], 0, Math.max(0.6, cl.com[1] * cl.F.t + 0.6)]);
  m.p = land;
  m.climbFall = { from: Math.max(0, from[1] - 0.97 - land[1]), stuck };
  m.onRock = null;
  return 'fell';
}

/**
 * Where to draw him: his hips (the CoM), his hands and feet (the move under way eased in, the
 * limb lifted off the rock), facing the rock; and m.p his feet's mean (the sim's place for him).
 */
export function poseOf(m, dt = 0) {
  const C = m.onRock;
  const cl = C.cl;
  const W = C.frame;
  const pts = {};
  for (const l of LIMBS) pts[l] = cl.limbs[l] ? (cl.limbs[l].hold?.p ?? cl.limbs[l].p) : null;
  if (C.from && C.moveDur) {
    C.moveE = Math.min(1, (C.moveE ?? 0) + dt / C.moveDur);
    const t = C.moveE, e = t * t * (3 - 2 * t);
    const to = pts[C.from.limb];
    if (to && t < 1) pts[C.from.limb] = C.from.p.map((v, i) => v + (to[i] - v) * e + cl.F.N[i] * Math.sin(Math.PI * t) * 0.1);
    if (t >= 1) {
      C.from = null;
      C.moveE = 0;
    }
  }
  const out = W.dirToWorld(cl.F.N);
  const hips = W.toWorld(cl.com);
  C.pose = {
    hips,
    yaw: Math.atan2(-out[0], -out[2]),
    hands: { L: pts.handL && W.toWorld(pts.handL), R: pts.handR && W.toWorld(pts.handR) },
    feet: { L: pts.footL && W.toWorld(pts.footL), R: pts.footR && W.toWorld(pts.footR) },
  };
  m.p = [hips[0], hips[1] - 0.97, hips[2]];
  m.yaw = C.pose.yaw;
  return C.pose;
}

/** Can he climb a rock (learnt it, both arms and legs to do it)? */
export function canClimb(m) {
  if (!m || m.crawling || m.down || m.dead) return false;
  if (m.wounds?.armL || m.wounds?.armR || m.canFire === false) return false;
  return knows(m, 'rockClimb');
}

/**
 * A rock on a squad's grid (ai/squad.js buildParkour): the cells on its top ground to stand on
 * (at the top's height), and from the cell at the foot of each lane a climber gets up a link to
 * the cell above it on the top.
 */
export function addClimbLinks(nav, rec, level = 'regular') {
  const S = rec.spec;
  const W = rockFrame(rec);
  const t = Math.tan(S.lean);
  const topY = W.toWorld([0, S.h, 0])[1];
  const back = S.h * t - S.depth / Math.cos(S.lean);
  for (let k = 0; k < nav.nx * nav.nz; k++) {
    const p = nav.cellPos(k);
    const q = W.toLocal([p[0], topY, p[2]]);
    if (Math.abs(q[0]) < S.w / 2 - 0.15 && q[2] < S.h * t - 0.2 && q[2] > back + 0.2) {
      nav.walk[k] = 1;
      nav.raised[k] = 1;
      nav.fy[k] = topY;
    }
  }
  for (const lane of climbLanes(rec, level)) {
    if (!lane.ok) continue;
    // (the foot of the lane: clear of an overhang leaning out over it up to his head)
    const base = W.toWorld([lane.x, 0, Math.max(0.75, t > 0 ? 1.85 * t + 0.3 : 0)]);
    const top = W.toWorld([lane.x, S.h, S.h * t - 0.6]);
    const kb = nav.cellOf(base[0], base[2]);
    const kt = nav.cellOf(top[0], top[2]);
    if (kb < 0 || kt < 0 || !nav.walk[kb] || !nav.walk[kt]) continue;
    if (!nav.links.has(kb)) nav.links.set(kb, []);
    nav.links.get(kb).push({ to: kt, kind0: 'rockClimb', climb: { rec, lane } });
  }
}
