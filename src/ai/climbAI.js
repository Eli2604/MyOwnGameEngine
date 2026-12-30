import { extractHolds } from '../models/climbRock.js';
import { newClimber, settle, stepPump, LIMBS, startHolds, nextMove, handAllows, climbLevel, rockFrame, CLEAR, BODY, bodyPosition, contactOf, sideX, climbJoints, shoulderAt } from './climb.js';
import { requestPlan, PLAN } from './climbPlan.js';
import { gripFor, handFrame, footFrame, stepTired } from './climbTech.js';
import { knows } from './skills.js';
import { ROPE, ropeCatch, anchorOf } from './topRope.js';

/**
 * Soldiers who climb (docs/plans/history/PLAN1.md 5: AI climb edges). A rock face (models/climbRock.js) is a way up
 * for a man who has learnt it (ai/skills.js rockClimb): the squad's grid (ai/squad.js
 * buildParkour) gets the rock's top as ground to stand on and a link from the foot of the face
 * to the top up each lane a climber can get up (`climbLanes`: tried once per rock, the moves and
 * the time it takes). A man whose path runs up one climbs it (`startAIClimb`, `stepAIClimb`): a
 * move every MOVE_T s or so (slower the less he has learnt), his forearms pumping, a fall if he
 * loses his stance, a mantle at the top. `m.onRock.pose` (world points: hips, hands, feet, his
 * facing; the line of his torso, his pelvis turned, each foot's technique: ai/climb.js overhang
 * technique) is what render/enemies.js draws him in: his hips over before each reach, swinging
 * under his hands when his feet are off. Off the rock he falls limp (m.limp: a ragdoll) through
 * the air, lands, lies a moment and gets up (`stepFall`); on a rock with a top rope
 * (models/climbRock.js topRope; ai/topRope.js) he is tied in, and the rope catches him: he falls
 * its slack and its stretch, hangs on it under the anchor, and after a moment gets back on the
 * rock where he hangs, or, too pumped, is lowered to the ground.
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
    const st = startHolds(H, [x, 0, 0], allow, { level });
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
          cl.last = m.limb;
          cl.limbs[m.limb] = { hold: m.hold };
          if (!settle(cl).ok) break;
        }
    }
    out.push({ x, ok, moves, time: moves * (MOVE_T[level] ?? 1.4) + 3 });
  }
  (rec.lanes ??= {})[level] = out;
  return out;
}

/**
 * What holds he may use: his skills' (ai/climb.js handAllows), and on a gym's wall his route's
 * colour only (m.route: its index; the holds of no route, anyone's).
 */
export function allowsOf(m) {
  const base = handAllows((a) => knows(m, a));
  const r = m.route;
  return r == null ? base : (h, limb) => base(h, limb) && (h.route == null || h.route === r);
}

/**
 * Off a gym's wall at its top hold on the rope (PLAN3 DR): "Take!", the rope comes tight and his
 * belayer (or the auto-belay) lowers him to the floor, his feet walking down the wall (stepAIClimb:
 * 'lowering' … 'up'). False when he is on no rope.
 */
export function lowerOff(m) {
  const C = m.onRock;
  if (!C?.rope) return false;
  if (!C.pose) poseOf(m, 0);
  const here = C.frame.toLocal([m.p[0], m.p[1] + 0.97, m.p[2]]);
  const S = C.rec.spec;
  const at = [here[0], here[1] - 0.15, Math.max(here[2], here[1] * Math.tan(S.lean) + ROPE.off)];
  C.fall = { v: [0, 0, 0], t: 0, floor: C.frame.toWorld([0, 0, 0])[1], from: 0, rope: { hang: at, drop: 0.15, force: 0, stretch: 0.1 }, caught: { t: ROPE.hang }, at, lowering: true, lie: 0 };
  m.limp = null;
  hangPose(m, at);
  return true;
}

/** A hand near enough the top to mantle over it. */
export const topped = (cl, S) => ['handL', 'handR'].some((l) => (cl.limbs[l]?.hold?.p[1] ?? -1) > S.h - 0.55);

/** The holds he starts on at the foot of a lane, by his skills (null: none there). */
export function laneStart(m, rec, lane) {
  const allow = allowsOf(m);
  const st = startHolds(holdsOf(rec), [lane.x, 0, 0], allow, { level: climbLevel((a) => knows(m, a)), body: m.body });
  return st.handL && st.handR && st.footL && st.footR ? st : null;
}
/**
 * His route read from the foot of a lane (ai/climbPlan.js: in a worker in the browser): a request
 * to step (`R.step(ms)` → done; R.result). Plans are kept on the rock by lane, level and body: the
 * scene's climbers read their wall once.
 */
export function readRoute(m, rec, lane) {
  const level = climbLevel((a) => knows(m, a));
  const st = level && laneStart(m, rec, lane);
  if (!st) return null;
  const key = `${lane.x.toFixed(2)}|${level}|${JSON.stringify(m.body ?? null)}|${m.route ?? ''}`;
  const P = (rec.plans ??= new Map());
  if (!P.has(key) || P.get(key).stale) P.set(key, requestPlan(holdsOf(rec), st, { level, body: m.body ?? null, crimp: knows(m, 'crimp'), route: m.route ?? null }));
  return P.get(key);
}

/** Start up a lane (the man at its foot); `plan` (ai/climbPlan.js) his route read, if he has one. */
export function startAIClimb(m, rec, lane, now = 0, plan = null) {
  const level = climbLevel((a) => knows(m, a));
  if (!level) return false;
  const allow = allowsOf(m);
  const H = holdsOf(rec);
  const st = startHolds(H, [lane.x, 0, 0], allow, { level, body: m.body });
  if (!st.handL || !st.handR || !st.footL || !st.footR) return false;
  const cl = newClimber(H, st, { level, body: m.body });
  if (!cl.body.ok) return false;
  // (a top rope over his lane: tied in, ai/topRope.js)
  const rope = rec.spec.topRope && m.roped !== false ? { anchor: anchorOf(rec.spec, lane.x) } : null;
  m.onRock = { rec, frame: rockFrame(rec), cl, allow, level, t0: now, moveT: 0.6, checkT: 0, lane, rope };
  // his route: the plan he read at the foot (it starts where he is), else he reads it now, on his
  // first holds (a squad's man)
  const C = m.onRock;
  // (a route read only part of the way, a tall wall's or one he cannot see the whole of: as far as it goes, then read on
  // from there, FEAT-306)
  if (planned(plan) && LIMBS.every((l) => (plan.start[l]?.hold ?? null) === (cl.limbs[l]?.hold ?? null))) C.plan = { res: plan, i: 0 };
  else C.reading = { R: requestPlan(H, cl.limbs, { level, body: m.body ?? null, crimp: knows(m, 'crimp'), route: m.route ?? null }), t: 0 };
  showPlan(m);
  m.path = null;
  m.anim = 'climbRock';
  poseOf(m);
  return true;
}
/** How long he reads (or reads again) his route on the rock before he climbs on as he sees fit (s). */
export const READ_T = 6;
/** A route read (ai/climbPlan.js) he can follow: all the way up, or part of it (its steps so far: he reads on at their end). */
const planned = (res) => !!(res?.ok || res?.steps?.length);
/** His route for the view (render/climbRoute.js): m.climbPlan { rec, res, i } (none: not shown). */
function showPlan(m) {
  const C = m.onRock;
  m.climbPlan = C?.plan ? { rec: C.rec, res: C.plan.res, i: C.plan.i } : null;
}

/**
 * A step of his climb: 'climbing', 'top' (over it: he stands on the top, m.onRock gone), or off
 * it: 'falling' (through the air, limp: m.limp, drawn as a ragdoll), 'fell' once as he lands
 * ({ from: the height he fell, speed } in m.climbFall: the caller hurts him), 'lying' (limp on the
 * ground a while), then 'up' (m.onRock gone, m.anim 'getUp', or 'woundedDown' if he is badly
 * hurt) or 'dead'.
 */
export function stepAIClimb(m, dt) {
  const C = m.onRock;
  if (!C) return null;
  if (C.fall?.rope) return stepRope(m, dt);
  if (C.fall) return stepFall(m, dt);
  if (C.topOut && !m.dead && !m.down) return topOutStep(m, dt);
  if (C.topOut) return (C.topOut = null), fallOff(m);
  const cl = C.cl;
  const S = C.rec.spec;
  stepPump(cl, cl.sol, dt);
  // (his fatigue over the climb: ai/climbTech.js stepTired; draining while he rests)
  stepTired(cl, C.rest ? 0 : (cl.sol?.armForce ?? 0.4), dt, !!C.rest);
  // a hold broken under a hand or a foot: that limb off it, and his route read again (below)
  for (const l of LIMBS)
    if (cl.limbs[l]?.hold?.broken) {
      cl.limbs[l] = null;
      C.checkT = 2;
      C.rest = null;
      if (C.from?.limb === l) C.from = null;
      C.replan = true;
    }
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
  // over the top: once the hand that reached it is on, the top-out (topOutStep: hands onto the
  // top, the press, a knee up, standing). Before, he was put on the top at once, the mantle clip
  // played there: he seemed to jump straight up from the lip.
  if (topped(cl, S) && !C.from) {
    // (a gym's wall: the top hold matched, then lowered off on the rope or down to the mats: the caller's)
    if (S.surface === 'gym' && !S.topOut) return 'topHold';
    C.topOut = startTopOut(C);
    return topOutStep(m, 0);
  }
  // reading his route (on his first holds, or again after a hold broke or a move did not go): he
  // holds on, his forearms pumping, until it is read, or climbs on as he sees fit after READ_T
  if (C.replan && !C.reading && !C.from) {
    C.replan = false;
    C.plan = null;
    C.reading = { R: requestPlan(cl.H, cl.limbs, { level: C.level, body: cl.body0, crimp: C.allow({ kind: 'crimp' }, 'handL'), pump: cl.pump, last: cl.last, route: m.route ?? null }), t: 0 };
    showPlan(m);
  }
  if (C.reading) {
    C.reading.t += dt;
    if (C.reading.R.step(PLAN.budget)) {
      const res = C.reading.R.result;
      C.reading = null;
      if (planned(res) && LIMBS.every((l) => (res.start[l]?.hold ?? null) === (cl.limbs[l]?.hold ?? null))) C.plan = { res, i: 0 };
      C.moveT = Math.min(C.moveT, 0.5);
      showPlan(m);
    } else if (C.reading.t < READ_T || C.from) {
      poseOf(m, dt);
      return 'climbing';
    } else C.reading = null;
  }
  // resting where his route has a rest: each arm shaken out in turn, his feet on
  if (C.rest) {
    restStep(m, dt);
    poseOf(m, dt);
    return 'climbing';
  }
  C.moveT -= dt;
  if (C.moveT <= 0 && C.restNext) {
    C.rest = { t: C.restNext, hand: null, sw: 0 };
    C.restNext = null;
    poseOf(m, dt);
    return 'climbing';
  }
  if (C.moveT <= 0) {
    // the next move: his route's (if its hold is there and the stance holds him), else as he sees fit
    let m2 = null, step = null;
    const P = C.plan;
    // (the end of a route read only part of the way: he reads on from where he is)
    if (P && P.i >= P.res.steps.length && !P.res.ok && !C.reading) {
      C.replan = true;
      poseOf(m, dt);
      return 'climbing';
    }
    if (P && P.i < P.res.steps.length) {
      step = P.res.steps[P.i];
      if (step.hold?.broken) {
        C.replan = true;
        poseOf(m, dt);
        return 'climbing';
      }
      m2 = { limb: step.limb, hold: step.hold };
    }
    if (!m2) m2 = nextMove(cl, [0, 1, 0], C.allow);
    if (!m2) return fallOff(m, true);
    // (where the limb comes from; one that was off: where it was drawn, flagged out to its own side
    // or hanging; else from below his hips)
    const drawnAt = C.pose && (m2.limb.startsWith('foot') ? C.pose.feet : C.pose.hands)[m2.limb.slice(-1)];
    const was = cl.limbs[m2.limb]?.hold?.p ?? cl.limbs[m2.limb]?.p ?? (drawnAt ? C.frame.toLocal(drawnAt) : null) ?? add(cl.com, mul(cl.body?.up ?? cl.F.U, m2.limb.startsWith('foot') ? -0.85 : 0.6));
    C.from = { limb: m2.limb, p: was.slice(), com: (C.drawn?.com ?? cl.com).slice(), up: (C.drawn?.up ?? cl.body?.up ?? cl.F.U).slice() };
    C.moveE = 0;
    // (the weight shift before a reach: where his hips go on the other three, ai/climb.js bodyPosition)
    const hand = m2.limb.startsWith('hand');
    const rest3 = LIMBS.filter((l) => l !== m2.limb && cl.limbs[l]).map((l) => contactOf(l, cl.limbs[l], cl.F, cl));
    const mid = hand && rest3.length >= 2 ? bodyPosition(rest3, cl.F, { dims: cl.dims, cut: false }) : null;
    C.from.mid = mid?.ok && !mid.hang ? mid.com : null;
    C.from.midUp = C.from.mid ? mid.up : null;
    C.from.kind = step?.kind ?? 'static';
    // (a foot back on from a flag behind or across the other: it uncrosses on its way)
    C.from.fromFlag = !hand && !cl.limbs[m2.limb] && /^flag/.test(C.pose?.tech?.[m2.limb.slice(-1)] ?? '');
    // (tired, his feet go on less cleanly: now and then one set down off its spot and put right)
    C.from.sloppy = !hand && (cl.tired ?? 0) + (C.level === 'regular' ? 0.15 : 0) > 0.3 && (((P?.i ?? 0) + Math.floor(cl.t)) % 3 === 0);
    const undo = cl.limbs[m2.limb];
    cl.last = m2.limb; // (the next move: the other kind of limb, across from this one: nextMove)
    cl.limbs[m2.limb] = { hold: m2.hold, grip: hand ? (step?.grip ?? gripFor(m2.hold, m2.limb, cl.com, cl)) : null };
    // (his route's flag for this reach: that foot off its hold, out as a counterweight; eased out in poseOf)
    const flagUndo = step?.flagOff ? cl.limbs[step.flagOff] : null;
    if (flagUndo) {
      C.from.flag = { limb: step.flagOff, p: (flagUndo.hold?.p ?? flagUndo.p).slice() };
      cl.limbs[step.flagOff] = null;
    }
    if (!settle(cl).ok) {
      if (flagUndo) cl.limbs[step.flagOff] = flagUndo;
      if (step) {
        // (a planned move that does not hold him as he is: back, and his route read again)
        cl.limbs[m2.limb] = undo;
        C.from = null;
        if (!settle(cl).ok) cl.falling = true;
        C.replan = true;
        C.moveT = 0.4;
        if (cl.falling) return fallOff(m);
        poseOf(m, dt);
        return 'climbing';
      }
      cl.falling = true;
    }
    if (P && step) {
      P.i++;
      if (step.rest) C.restNext = step.rest;
      showPlan(m);
    }
    // (slower as he pumps and tires)
    C.moveT = (MOVE_T[C.level] ?? 1.4) * (1 + 0.6 * Math.max(cl.pump.handL, cl.pump.handR) + 0.5 * (cl.tired ?? 0));
    // (a step up and the push on it take longer than a reach: ~0.9 s against 0.7; a deadpoint is quick)
    const quick = C.from.kind === 'deadpoint' || C.from.kind === 'dyno';
    C.moveDur = !hand ? Math.min(0.9, C.moveT * 0.75) : quick ? 0.45 : Math.min(0.7, C.moveT * 0.62);
  }
  poseOf(m, dt);
  return 'climbing';
}

/**
 * The top-out (s, by his climbing): a mantle over the lip, as a climber does it, not a jump.
 *  - hands: one hand and then the other off their holds onto the top, just behind the lip;
 *  - the press: he pulls and then pushes down on them, straight arms, his hips up to the lip's
 *    height and his chest over the top, his feet walking up the face under him;
 *  - a knee up: one foot onto the top beside his hands, his knee forward over it, his hips over it;
 *  - standing: up onto that foot, the other brought up beside it, a step back from the edge.
 * TOP_OUT.keys: where each part ends, as a share of the whole.
 */
export const TOP_OUT = { regular: 3.0, veteran: 2.6, elite: 2.2, keys: { hands: 0.22, press: 0.58, knee: 0.8, stand: 1 } };

/** The top-out's frames (local points): from where he is drawn now to standing on the top. */
function startTopOut(C) {
  const cl = C.cl, S = C.rec.spec, F = cl.F;
  const P = C.pose ?? poseOf({ onRock: C, p: [0, 0, 0] }, 0);
  const L = (q) => (q ? C.frame.toLocal(q) : null);
  const com = (C.drawn?.com ?? cl.com).slice(), up = (C.drawn?.up ?? cl.body?.up ?? F.U).slice();
  const x = com[0];
  const zl = S.h * F.t; // (the lip: the face's top edge; the top runs back from it, along −z)
  const on = (dx, back) => [x + dx, S.h, zl - back];
  const face = (dx, y) => [x + dx, y, y * F.t + 0.03];
  const hands0 = { L: L(P.hands.L) ?? add(com, [-0.25, 0.9, 0.1]), R: L(P.hands.R) ?? add(com, [0.25, 0.9, 0.1]) };
  // (a foot flagged behind or across the other: back on its own side as he tops out, not crossed)
  const flagged = (s) => /^flag/.test(P.tech?.[s] ?? '');
  const feet0 = { L: (!flagged('L') && L(P.feet.L)) || face(-0.15, com[1] - 0.8), R: (!flagged('R') && L(P.feet.R)) || face(0.15, com[1] - 0.8) };
  const K = TOP_OUT.keys;
  // (his left at −x: ai/climb.js sideX)
  const handsTop = { L: on(-0.24, 0.18), R: on(0.24, 0.18) };
  const frames = [
    { u: 0, hips: com, up, hands: hands0, feet: feet0 },
    { u: K.hands, hips: com, up, hands: handsTop, feet: feet0 },
    // pressed out: his hips at the lip, a little out from it; his chest over the top; his feet high on the face
    { u: K.press, hips: [x, S.h - 0.08, zl + 0.24], up: unit([0, 0.55, -0.83]), hands: handsTop, feet: { L: face(-0.14, S.h - 0.72), R: face(0.16, S.h - 0.62) } },
    // the knee up: his left foot on the top by his hand, his hips over it
    { u: K.knee, hips: [x, S.h + 0.32, zl - 0.12], up: unit([0, 0.8, -0.6]), hands: handsTop, feet: { L: on(-0.13, 0.3), R: face(0.16, S.h - 0.5) }, tech: { L: 'mantle' } },
    // standing, a step back from the edge, his hands off the top
    { u: K.stand, hips: [x, S.h + 0.97, zl - 0.5], up: [0, 1, 0], hands: { L: null, R: null }, feet: { L: on(-0.12, 0.5), R: on(0.12, 0.5) } },
  ];
  // (no part hurried: his hips at no more than ~0.8 m/s on average over each; from under an
  // overhang the press is a long way up and in)
  let dur = TOP_OUT[C.level] ?? TOP_OUT.regular;
  for (let i = 1; i < frames.length; i++) dur = Math.max(dur, Math.hypot(...[0, 1, 2].map((k) => frames[i].hips[k] - frames[i - 1].hips[k])) / (0.8 * (frames[i].u - frames[i - 1].u)));
  return { t: 0, dur, frames, stand: on(0, 0.5) };
}

/** A step of the top-out: 'topping' while it goes on, then 'top' (on his feet on the top, m.onRock gone). */
function topOutStep(m, dt) {
  const C = m.onRock, T = C.topOut, W = C.frame;
  T.t += dt;
  const u = Math.min(1, T.t / T.dur);
  if (u >= 1) {
    const top = W.toWorld(T.stand);
    m.p = [top[0], top[1], top[2]];
    m.onRock = null;
    m.anim = 'idle';
    return 'top';
  }
  const fr = T.frames;
  let i = 0;
  while (i < fr.length - 2 && u > fr[i + 1].u) i++;
  const a = fr[i], b = fr[i + 1];
  const e = smooth(Math.min(1, Math.max(0, (u - a.u) / (b.u - a.u))));
  const mix = (p, q) => p.map((v, k) => v + (q[k] - v) * e);
  // (a hand or foot that moves goes up and over: lifted off the rock on the way)
  const limb = (p, q, i0 = 0) => {
    if (!p || !q) return e < 0.5 ? p : q;
    const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    if (d < 0.03) return q;
    // (one hand after the other onto the top: the left in the first half, the right in the second)
    const k = i === 0 ? smooth(Math.min(1, Math.max(0, (e - i0 * 0.45) / 0.55))) : e;
    const lift = Math.sin(Math.PI * k) * Math.min(0.12, d * 0.5);
    return p.map((v, j) => v + (q[j] - v) * k + (j === 1 ? lift : C.cl.F.N[j] * lift));
  };
  const hips = mix(a.hips, b.hips);
  const up = unit(mix(a.up, b.up));
  const pts = { handL: limb(a.hands.L, b.hands.L, 0), handR: limb(a.hands.R, b.hands.R, 1), footL: limb(a.feet.L, b.feet.L), footR: limb(a.feet.R, b.feet.R) };
  const P = climbPose({ F: C.cl.F, body: { tech: {}, twist: 0 } }, W, hips, up, pts);
  // (the knee that comes up: forward over the top, not out to the side: render/enemies.js climbIK)
  if (b.tech?.L || a.tech?.L) P.tech.L = 'mantle';
  if (u > TOP_OUT.keys.knee) P.tech.R = 'mantle';
  P.topOut = u;
  C.pose = P;
  C.drawn = { com: hips, up };
  m.p = [P.hips[0], P.hips[1] - 0.97, P.hips[2]];
  m.yaw = P.yaw;
  return 'topping';
}

/**
 * A rest on his route (ai/climbPlan.js: where he would be tired and the stance is good): each arm
 * in turn off its hold, hanging straight down by his side and shaken (the more pumped first), while
 * he hangs on the other three; his pump and fatigue drain (ai/climb.js stepPump: a free hand;
 * ai/climbTech.js stepTired). A hand that cannot come off (the stance would not hold him) ends it.
 */
export const REST = { each: 1.6 };
function restStep(m, dt) {
  const C = m.onRock, cl = C.cl, R = C.rest;
  R.t -= dt;
  R.sw -= dt;
  if (R.sw > 0 && R.t > 0) return;
  // (the shaken hand back on its hold)
  if (R.hand) {
    cl.limbs[R.hand] = R.held;
    R.hand = R.held = null;
    settle(cl);
  }
  if (R.t <= 0) {
    C.rest = null;
    C.moveT = 0.3;
    return;
  }
  const order = ['handL', 'handR'].sort((a, b) => cl.pump[b] - cl.pump[a]);
  const h = R.last === order[0] ? order[1] : order[0];
  const held = cl.limbs[h];
  const three = LIMBS.filter((l) => l !== h && cl.limbs[l]).map((l) => contactOf(l, cl.limbs[l], cl.F, cl));
  const b = held ? bodyPosition(three, cl.F, { dims: cl.dims, cut: false }) : null;
  if (!b?.ok || b.hang) {
    C.rest = null;
    C.moveT = 0.3;
    return;
  }
  cl.limbs[h] = null;
  settle(cl);
  Object.assign(R, { hand: h, held, last: h, sw: REST.each });
}

/** How long he lies where he landed before he gets up (s); hurt worse than this, he stays down. */
export const FALL = { lie: 2.5, hurt: 45 };

/**
 * Off the rock: he lets go (pumped, a hold gone, or stuck), pushed off it as his feet and hands
 * come away, with the swing he had: the fall starts from where he was drawn (stepFall).
 */
function fallOff(m, stuck = false) {
  const C = m.onRock;
  const cl = C.cl;
  const W = C.frame;
  if (!C.pose) poseOf(m, 0);
  const floor = W.toWorld([0, 0, 0])[1];
  // (away from the face, a little up as his feet push off; his swing's speed with him)
  const vl = add(mul(cl.F.N, stuck ? 0.7 : 1.1), [0, 0.4, 0]);
  const v = W.dirToWorld(add(vl, C.swing?.vel ?? [0, 0, 0]));
  C.fall = { v, t: 0, landed: false, floor, from: Math.max(0, m.p[1] - floor), stuck, lie: FALL.lie };
  // tied in: where the rope will hold him (above the ground: else it is a fall to the ground still)
  if (C.rope) {
    const S = C.rec.spec;
    const R = ropeCatch(C.rope.anchor, C.drawn?.com ?? cl.com, { height: S.h, faceAt: (y) => y * Math.tan(S.lean) });
    if (R.hang[1] - 0.97 > 0.05) C.fall.rope = R;
  }
  m.limp = C.fall.rope ? null : { v: v.slice() };
  m.anim = 'idle';
  return 'falling';
}

/** Hanging on the top rope at hips h (local): his hands on the rope over him, his feet on the face. */
function hangPose(m, h) {
  const C = m.onRock;
  const S = C.rec.spec;
  const t = Math.tan(S.lean);
  const fz = (y) => y * t;
  const pts = {
    handL: [h[0] - 0.06, h[1] + 0.55, h[2] - 0.05], handR: [h[0] + 0.06, h[1] + 0.45, h[2] - 0.05],
    footL: [h[0] - 0.18, h[1] - 0.8, fz(h[1] - 0.8)], footR: [h[0] + 0.18, h[1] - 0.75, fz(h[1] - 0.75)],
  };
  C.pose = climbPose(C.cl, C.frame, h, [0, 1, 0], pts, { grips: false });
  m.p = [C.pose.hips[0], C.pose.hips[1] - 0.97, C.pose.hips[2]];
  m.yaw = C.pose.yaw;
}

/**
 * On the top rope after a fall: down the slack and the stretch to where it holds him (the catch:
 * its force on the event), hanging there a moment, his forearms easing; then back on the rock
 * where he hangs if he can (not too pumped, holds in reach), else lowered by his belayer to the
 * foot of the face. 'falling', 'caught', 'hanging', 'climbing' (back on), 'lowering', 'up'.
 */
function stepRope(m, dt) {
  const C = m.onRock;
  const F = C.fall;
  const R = F.rope;
  const W = C.frame;
  const cl = C.cl;
  if (!F.caught) {
    F.v[1] -= 9.81 * dt;
    const d = mul(F.v, dt);
    m.p = add(m.p, d);
    if (C.pose) {
      const mv = (q) => q && add(q, d);
      C.pose.hips = mv(C.pose.hips);
      C.pose.hands = { L: mv(C.pose.hands.L), R: mv(C.pose.hands.R) };
      C.pose.feet = { L: mv(C.pose.feet.L), R: mv(C.pose.feet.R) };
    }
    if (m.p[1] + 0.97 > W.toWorld(R.hang)[1]) return 'falling';
    F.caught = { t: 0 };
    // (from where the rope came tight, swung in under the anchor: eased, below)
    const here = W.toLocal([m.p[0], m.p[1] + 0.97, m.p[2]]);
    F.at = [here[0], R.hang[1], Math.max(here[2], R.hang[2])];
    m.ropeCatch = { drop: R.drop, force: R.force };
    hangPose(m, F.at);
    return 'caught';
  }
  F.caught.t += dt;
  // (his arms rest while he hangs)
  for (const h of ['handL', 'handR']) cl.pump[h] = Math.max(0, cl.pump[h] - 0.12 * dt);
  if (F.lowering) {
    // (lowered: the belayer paying out rope at his pace, the gym's GYM.lower; the auto-belay's the same)
    F.at[1] -= (C.lowerV ?? ROPE.lower) * dt;
    F.at[2] = Math.max(F.at[2], F.at[1] * Math.tan(C.rec.spec.lean) + ROPE.off);
    if (F.at[1] - 0.97 <= 0) {
      m.onRock = null;
      m.anim = 'idle';
      m.p = W.toWorld([F.at[0], 0, Math.max(0.6, F.at[2] + 0.3)]);
      return 'up';
    }
    hangPose(m, F.at);
    return 'lowering';
  }
  if (F.caught.t < (F.restT ?? ROPE.hang)) {
    // (the swing in under the anchor, damped out)
    const k = Math.min(1, dt * 2.5);
    for (let i = 0; i < 3; i += 2) F.at[i] += (R.hang[i] - F.at[i]) * k;
    hangPose(m, F.at);
    return 'hanging';
  }
  // back on where he hangs, or lowered
  // (one who has given up on the route, his tries spent: "Take!", lowered: C.giveUp, sim/climbGym.js)
  const fresh = Math.max(cl.pump.handL, cl.pump.handR) < ROPE.backOn && !C.giveUp;
  if (fresh) {
    const st = startHolds(cl.H, [F.at[0], F.at[1] - 0.97, 0], C.allow);
    if (st.handL && st.handR && st.footL && st.footR) {
      const c2 = newClimber(cl.H, st, { level: C.level, body: cl.body0 });
      if (c2.body.ok) {
        c2.pump = { ...cl.pump };
        C.cl = c2;
        C.fall = null;
        C.from = null;
        C.swing = null;
        // (a rest he came off in ends with the fall: its shaken hand not put back on the hold it left, WP-CLIMB3)
        C.rest = C.restNext = null;
        C.moveT = 1.2;
        m.climbFall = null;
        // (his route read again from where he is back on: FEAT-306, shown again)
        C.plan = null;
        C.replan = true;
        poseOf(m, 0);
        return 'climbing';
      }
    }
  }
  F.lowering = true;
  return 'lowering';
}

/** Falling (ballistic: m.p and his drawn pose with it), landing, lying limp; then up. */
function stepFall(m, dt) {
  const C = m.onRock;
  const F = C.fall;
  F.t += dt;
  if (!F.landed) {
    F.v[1] -= 9.81 * dt;
    const d = mul(F.v, dt);
    m.p = add(m.p, d);
    const P = C.pose;
    if (P) {
      const mv = (q) => q && add(q, d);
      P.hips = mv(P.hips);
      P.hands = { L: mv(P.hands.L), R: mv(P.hands.R) };
      P.feet = { L: mv(P.feet.L), R: mv(P.feet.R) };
    }
    if (m.p[1] > F.floor) return 'falling';
    m.p[1] = F.floor;
    F.landed = true;
    C.pose = null;
    m.climbFall = { from: F.from, stuck: F.stuck, speed: Math.hypot(F.v[0], F.v[1], F.v[2]) };
    return 'fell';
  }
  if (m.dead) {
    m.onRock = null;
    m.limp = null;
    return 'dead';
  }
  if ((F.lie -= dt) > 0) return 'lying';
  m.onRock = null;
  m.limp = null;
  m.anim = (m.health ?? 100) < FALL.hurt ? 'woundedDown' : 'getUp';
  return 'up';
}

/**
 * Where to draw him: his hips (the CoM) and the line of his torso up from them (ai/climb.js
 * torsoDir: along the face under an overhang, plumb below his hands hanging), his pelvis turned
 * for a drop knee (twist), each foot's technique (toe, smear, drop knee, heel or toe hook, a flag),
 * his hands and feet: the move under way eased in, his hips over first and then the limb, lifted
 * off the rock. Hanging with his feet off he swings under his hands (a pendulum, kept off the
 * rock). Facing the rock; m.p his feet's place under his hips (the sim's place for him).
 */
export function poseOf(m, dt = 0) {
  const C = m.onRock;
  const cl = C.cl;
  const W = C.frame;
  const F = cl.F;
  const b = cl.body ?? {};
  const pts = {};
  for (const l of LIMBS) pts[l] = cl.limbs[l] ? (cl.limbs[l].hold?.p ?? cl.limbs[l].p) : null;
  let com = cl.com, up = b.up ?? F.U;
  let air = null; // (the foot (or the hand) on its way through the air, not yet on its hold)
  if (C.from && C.moveDur) {
    C.moveE = Math.min(1, (C.moveE ?? 0) + dt / C.moveDur);
    const t = C.moveE;
    // A hand: the weight shift first (his hips over onto the other three: C.from.mid, ai/climb.js
    // bodyPosition), then the reach, the hand lifted off the rock, his hips on to where they hang
    // after it. A deadpoint: a dip, the drive (his hips up past where they will hang) and the hand
    // caught at the top of it, as his body stops; a dyno the same, further, the other hand off a
    // moment. A foot: the foot up first onto its hold, his hips where they were; then he stands up
    // on it, his hips rising over it (tired, now and then set down off its spot and put right).
    const foot = C.from.limb.startsWith('foot');
    const kind = C.from.kind ?? 'static';
    const lerp = (a, q, k) => a.map((v, i) => v + (q[i] - v) * k);
    let el, eh;
    if (foot) {
      eh = smooth(Math.min(1, Math.max(0, (t - 0.4) / 0.6)));
      el = smooth(Math.min(1, t / 0.5));
      com = lerp(C.from.com, cl.com, eh);
    } else if (kind === 'deadpoint' || kind === 'dyno') {
      const peak = 0.68, over = kind === 'dyno' ? 0.12 : 0.05;
      const top = add(cl.com, mul(F.U, over));
      const dip = t < 0.22 ? Math.sin((Math.PI * t) / 0.22) * 0.05 : 0;
      com = t < peak ? add(lerp(C.from.com, top, smooth(t / peak)), mul(F.U, -dip)) : lerp(top, cl.com, smooth((t - peak) / (1 - peak)));
      el = smooth(Math.min(1, Math.max(0, (t - 0.18) / (peak - 0.18))));
      eh = Math.min(1, t / peak);
      // (a dyno: the other hand off too, at the top of the jump)
      const o = C.from.limb === 'handL' ? 'handR' : 'handL';
      if (kind === 'dyno' && pts[o] && t > 0.4 && t < 0.75) pts[o] = add(pts[o], add(mul(F.N, 0.07), mul(F.U, 0.05)));
    } else {
      const mid = C.from.mid ?? lerp(C.from.com, cl.com, 0.4);
      const midUp = C.from.midUp ?? unit(lerp(C.from.up, up, 0.4));
      // (his torso with his hips: each stance's own, so his chest and head stay off the rock)
      const a = t < 0.42 ? smooth(t / 0.42) : smooth((t - 0.42) / 0.58);
      com = t < 0.42 ? lerp(C.from.com, mid, a) : lerp(mid, cl.com, a);
      up = unit(t < 0.42 ? lerp(C.from.up, midUp, a) : lerp(midUp, up, a));
      eh = null;
      el = smooth(Math.max(0, (t - 0.38) / 0.62));
    }
    if (eh != null) up = unit(C.from.up.map((v, i) => v + (up[i] - v) * eh));
    let to = pts[C.from.limb];
    if (to && foot && C.from.sloppy) {
      const miss = t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.25);
      to = add(to, mul([sideX(C.from.limb) * 0.05, 0.035, 0], miss));
    }
    if (to && t < 1) pts[C.from.limb] = C.from.p.map((v, i) => v + (to[i] - v) * el + F.N[i] * Math.sin(Math.PI * el) * 0.1);
    if (el < 1) air = C.from.limb;
    // (a foot taken off to flag for this reach: eased out to the flag in the weight shift)
    if (C.from.flag && b.flag?.limb === C.from.flag.limb && t < 0.45) {
      const k = smooth(t / 0.45);
      C.flagEase = { limb: C.from.flag.limb, p: C.from.flag.p.map((v, i) => v + (b.flag.p[i] - v) * k + F.N[i] * Math.sin(Math.PI * k) * 0.08) };
    } else C.flagEase = null;
    if (t >= 1) {
      C.from = null;
      C.moveE = 0;
    }
  }
  // (a foot that comes up before his hips do, or a hand in close: his hips no nearer it than his knee (his elbow) lets
  // them be, eased on towards where they go after the move, else straight away from it: FEAT-267, ai/climb.js climbJoints)
  let inner = null; // (how far in to the face his hips may be drawn back for a foot: where they were before kneeRoom)
  if (!b.hang) {
    // (feet on under an overhang, his core holds his hips in: no further out than CLEAR.overhang, a move from a hang too)
    if (F.t > 0.05 && outOf(F, com) > CLEAR.overhang[1]) com = add(com, mul(F.N, CLEAR.overhang[1] - outOf(F, com)));
    com = jointRoom(com, up, pts, cl, b.tech);
    inner = outOf(F, com);
    com = kneeRoom(com, pts, cl, b.tech);
  }
  // hanging, feet off: a swing under his hands, damped, kept clear of the rock
  const hands = ['handL', 'handR'].map((l) => pts[l]).filter(Boolean);
  if (b.hang && hands.length) {
    const hm = hands.reduce((s, p) => add(s, mul(p, 1 / hands.length)), [0, 0, 0]);
    const r = sub(com, hm);
    const L = Math.max(0.5, len(r));
    const S = (C.swing ??= { a: 0, w: 0.7 }); // (his feet cut loose: they swing out)
    S.w += (-(9.81 / L) * Math.sin(S.a) - 0.5 * S.w) * dt;
    S.a += S.w * dt;
    const turn = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
    // (about the axis across the face: + swings his hips out from it; not into the rock)
    const at = (a) => {
      const hips = add(hm, turn(r, -a));
      const tu = turn(up, -a);
      return { hips, up: tu, clear: Math.min(outOf(F, hips) - CLEAR.hips, outOf(F, add(hips, mul(tu, BODY.head))) - CLEAR.head + 0.02, outOf(F, add(hips, mul(tu, BODY.shoulderUp))) - CLEAR.chest + 0.02) };
    };
    let s = at(S.a);
    if (s.clear < 0) {
      S.a = Math.max(S.a, 0);
      S.w = Math.abs(S.w) * 0.4;
      s = at(S.a);
      if (s.clear < 0) s = at(0);
    }
    com = s.hips;
    up = s.up;
    S.vel = [0, Math.sin(S.a) * S.w * L, Math.cos(S.a) * S.w * L].map((v) => v * 0.7);
  } else C.swing = null;
  // shaking out on a rest: that arm hanging straight down from his shoulder, shaken
  const R = C.rest;
  const shake = () => {
    const D = cl.dims ?? BODY;
    const sh = add(add(com, mul(up, D.shoulderUp)), [sideX(R.hand) * (D.shoulderW + 0.04), 0, 0]);
    const tt = cl.t;
    pts[R.hand] = add(add(sh, [Math.sin(tt * 17) * 0.035, -D.arm * 0.92, 0]), mul(F.N, 0.1 + Math.sin(tt * 11) * 0.02));
  };
  if (R?.hand) shake();
  C.drawn = { com, up };
  if (C.flagEase && !C.from) C.flagEase = null;
  C.pose = climbPose(cl, W, com, up, pts, { shake: R?.hand ?? null, flagAt: C.flagEase });
  // (a foot on its hold whose ankle his drawn leg does not reach: his hips drawn towards it; a foot in the air drawn in
  // within his leg: WP-CLIMB3)
  if (!b.hang) {
    const c2 = legRoom(com, up, pts, C.pose, W, cl, air, inner, R?.hand ?? null);
    if (c2 !== com) {
      com = c2;
      if (R?.hand) shake();
      C.drawn = { com, up };
      C.pose = climbPose(cl, W, com, up, pts, { shake: R?.hand ?? null, flagAt: C.flagEase });
    }
  }
  legIn(com, up, pts, C.pose, W, cl, air);
  armIn(com, up, C.pose, W, cl, air);
  m.p = [C.pose.hips[0], C.pose.hips[1] - 0.97, C.pose.hips[2]];
  m.yaw = C.pose.yaw;
  return C.pose;
}

/**
 * His pose in the world (render/enemies.js climbIK draws it) for his hips at com and his torso
 * along up (local), the limbs at pts (local; null: free): a free foot with the other on a hold
 * flagged out to the side as a counterweight; hanging, his legs straight down his body's line
 * (off the rock: on a face that is not overhanging, his toes on it).
 */
export function climbPose(cl, W, com, up, pts, o = {}) {
  const F = cl.F;
  const b = cl.body ?? {};
  pts = { ...pts };
  const tech = { L: b.tech?.footL ?? null, R: b.tech?.footR ?? null };
  for (const [l, s] of [['footL', -1], ['footR', 1]]) {
    if (pts[l]) continue;
    // a flag (ai/climbTech.js flagOptions, chosen in his statics): out, behind or inside
    if (b.flag?.limb === l && !b.hang) {
      pts[l] = o.flagAt?.limb === l ? o.flagAt.p : b.flag.p;
      tech[l.slice(-1)] = b.flag.kind;
      continue;
    }
    if (b.hang) {
      const q = add(add(com, mul(up, -0.9)), [s * 0.12, 0, 0]);
      const o = outOf(F, q);
      pts[l] = o < 0.1 ? add(q, mul(F.N, 0.1 - o)) : q;
      tech[l.slice(-1)] = 'hang';
    } else if (pts.footL || pts.footR) {
      const y = com[1] - 0.75;
      pts[l] = add([com[0] + s * 0.42, y, y * F.t], mul(F.N, 0.08));
      tech[l.slice(-1)] = 'flag';
    }
  }
  // the grips and the feet (ai/climbTech.js): each hand's palm and fingers by its hold, each foot's
  // toe and sole by how it stands, its ankle back from the toes on the hold (none hanging or on a rope)
  const grip = {}, foot = {};
  if (o.grips !== false && cl.limbs) {
    for (const l of ['handL', 'handR']) {
      const a = cl.limbs[l];
      if (!pts[l] || !a?.hold || o.shake === l) continue;
      const g = a.grip ?? gripFor(a.hold, l, com, cl);
      const fr = handFrame(g, a.hold, F, l);
      grip[l.slice(-1)] = { name: g, palm: W.dirToWorld(fr.palm), fingers: W.dirToWorld(fr.fingers) };
    }
    for (const l of ['footL', 'footR']) {
      const k = l.slice(-1);
      if (!pts[l] || b.hang || tech[k] === 'hang') continue;
      const fr = footFrame(tech[k] ?? (cl.limbs[l]?.hold ? 'toe' : 'smear'), b.edge?.[l] ?? 'inside', pts[l], F, l, cl.limbs[l]?.hold ?? null);
      foot[k] = { toe: W.dirToWorld(fr.toe), sole: W.dirToWorld(fr.sole), edge: b.edge?.[l] ?? null };
      pts[l] = fr.ankle;
    }
  }
  const out = W.dirToWorld(F.N);
  return {
    grip,
    foot,
    hips: W.toWorld(com),
    torso: W.dirToWorld(up),
    twist: b.twist ?? 0,
    tech,
    hang: !!b.hang,
    out,
    yaw: Math.atan2(-out[0], -out[2]),
    // (a point of the face: the limbs drawn out of it, render/enemies.js climbIK)
    wall: W.toWorld([0, 0, 0]),
    hands: { L: pts.handL && W.toWorld(pts.handL), R: pts.handR && W.toWorld(pts.handR) },
    feet: { L: pts.footL && W.toWorld(pts.footL), R: pts.footR && W.toWorld(pts.footR) },
  };
}

/** His hip joint (local) on side l for his hips at com, his torso along up, his pelvis turned by twist about it. */
function hipAt(com, up, l, D, twist = 0) {
  const x = unit(sub([1, 0, 0], mul(up, up[0])));
  const y = [up[1] * x[2] - up[2] * x[1], up[2] * x[0] - up[0] * x[2], up[0] * x[1] - up[1] * x[0]];
  const k = sideX(l) * D.hipW;
  return add(com, add(mul(x, k * Math.cos(twist)), mul(y, k * Math.sin(twist))));
}
/**
 * His hips (com, local) drawn towards each foot on its hold whose ankle (the pose's, back and up from the toes on the
 * hold) lies past his drawn leg's reach from its hip (ai/climb.js climbJoints legReach, less footLand), and towards each
 * hand on its hold past his drawn arm's reach to the grip from its drawn shoulder (climbJoints armReach, less handLand;
 * ai/climb.js shoulderAt: WP-CLIMB4): back in towards the face no further than inner (m out: where they were before
 * kneeRoom took them out for his knees), a hand in the air or shaken out (shake) no further from its shoulder than the
 * drawn reach (one already past it no further than it was), under an overhang no further out than CLEAR.overhang: the
 * planner's leg reaches the hold, the drawn leg only the ankle (WP-CLIMB3). A foot or a hand in the air (air, a flag,
 * hanging) moves no hips (legIn draws a foot in). Straight towards the limbs first, then a search across the face.
 */
function legRoom(com, up, pts, P, W, cl, air, inner = null, shake = null) {
  const J = climbJoints();
  if (!J?.legReach) return com;
  const D = cl.dims ?? BODY, F = cl.F;
  const R = J.legReach * D.leg - J.footLand;
  const tw = P.twist ?? 0;
  const ank = [];
  for (const [l, s] of [['footL', 'L'], ['footR', 'R']]) if (pts[l] && l !== air && P.feet[s]) ank.push([l, W.toLocal(P.feet[s])]);
  const shoulder = (c, l) => shoulderAt(c, up, l, D, tw);
  // (each hand on its hold: its grip within his drawn arm's reach of its shoulder (climbJoints armReach, less handLand:
  // WP-CLIMB4); one in the air, shaken out or off a hold no further from it than the planner's reach, or than it was)
  const Ra = J.armReach ? J.armReach * D.arm - J.handLand : Infinity;
  const grips = ['handL', 'handR'].filter((l) => pts[l] && l !== air && cl.limbs[l]?.hold && l !== shake && Number.isFinite(Ra));
  if (!ank.length && !grips.length) return com;
  const hands = ['handL', 'handR'].filter((l) => pts[l] && !grips.includes(l) && l !== shake).map((l) => [l, Math.max(len(sub(pts[l], shoulder(com, l))) + 1e-3, Math.min(D.arm + 0.04, Ra))]);
  const handsOk = (c) => hands.every(([l, d]) => len(sub(pts[l], shoulder(c, l))) <= d);
  const lo = Math.min(inner ?? Infinity, outOf(F, com));
  const over = (c) => ank.reduce((t, [l, a]) => t + Math.max(0, len(sub(a, hipAt(c, up, l, D, tw))) - R), 0) + grips.reduce((t, l) => t + Math.max(0, len(sub(pts[l], shoulder(c, l))) - Ra), 0);
  // (under an overhang no further out than his core holds his hips, CLEAR.overhang, or than they were)
  const hi = F.t > 0.05 ? Math.max(CLEAR.overhang[1], outOf(F, com)) : Infinity;
  const ok = (c) => outOf(F, c) >= lo - 1e-6 && outOf(F, c) <= hi + 1e-6 && handsOk(c);
  let c = com, e = over(c);
  if (e <= 1e-4) return com;
  // (straight towards the feet, back in towards the face no nearer than lo)
  for (let i = 0; i < 4 && e > 1e-4; i++) {
    let v = [0, 0, 0];
    for (const [l, a] of ank) {
      const h = hipAt(c, up, l, D, tw), d = len(sub(a, h)) - R;
      if (d > 0) v = add(v, mul(unit(sub(a, h)), d + 1e-3));
    }
    for (const l of grips) {
      const h = shoulder(c, l), d = len(sub(pts[l], h)) - Ra;
      if (d > 0) v = add(v, mul(unit(sub(pts[l], h)), d + 1e-3));
    }
    const o = outOf(F, add(c, v));
    if (o < lo) v = add(v, mul(F.N, lo - o));
    else if (o > hi) v = add(v, mul(F.N, hi - o));
    let k = 1;
    while (k > 0.06 && !(ok(add(c, mul(v, k))) && over(add(c, mul(v, k))) < e - 1e-5)) k /= 2;
    if (k <= 0.06) break;
    c = add(c, mul(v, k));
    e = over(c);
  }
  // (else a search across the face, up and down it, in and out, his hands held: the least that brings the feet on)
  const dirs = [[1, 0, 0], [-1, 0, 0], F.U, mul(F.U, -1), F.N, mul(F.N, -1)];
  for (let st = 0.08; st > 0.004 && e > 1e-4; st /= 2)
    for (let n = 0, moved = true; moved && n < 8 && e > 1e-4; n++) {
      moved = false;
      for (const dv of dirs) {
        const c2 = add(c, mul(dv, st));
        if (!ok(c2)) continue;
        const e2 = over(c2);
        if (e2 < e - 1e-5) (c = c2), (e = e2), (moved = true);
      }
    }
  return c;
}
/** A foot in the air (on its way, a flag, hanging) drawn in along the line to its hip to within his drawn leg (P.feet, world). */
function legIn(com, up, pts, P, W, cl, air) {
  const J = climbJoints();
  if (!J?.legReach) return;
  const D = cl.dims ?? BODY;
  const R = J.legReach * D.leg - J.footLand;
  for (const [l, s] of [['footL', 'L'], ['footR', 'R']]) {
    if (!P.feet[s] || (pts[l] && l !== air)) continue;
    const a = W.toLocal(P.feet[s]), h = hipAt(com, up, l, D, P.twist ?? 0), d = len(sub(a, h));
    if (d > R) P.feet[s] = W.toWorld(add(h, mul(sub(a, h), R / d)));
  }
}
/**
 * A hand in the air (on its way to its hold) drawn in along the line to its drawn shoulder to within his drawn arm's reach
 * to the grip (ai/climb.js climbJoints armReach, less handLand; shoulderAt): it starts where it was drawn (a shaken-out arm
 * hanging, its hold below), and his hips moved on meanwhile (legRoom up for the other hand), so it was left past his reach.
 * The rig then moved his hips down towards it (operator/rig.js landFeet takes a hand with a grip as one to land) and took
 * the hand on its hold off it by 13 cm (the lead wall, WP-GYMCAVE round 304).
 */
function armIn(com, up, P, W, cl, air) {
  const J = climbJoints();
  if (!J?.armReach || !air?.startsWith('hand')) return;
  const D = cl.dims ?? BODY;
  const Ra = J.armReach * D.arm - J.handLand;
  const s = air.slice(-1);
  if (!P.hands?.[s]) return;
  const a = W.toLocal(P.hands[s]), h = shoulderAt(com, up, air, D, P.twist ?? 0), d = len(sub(a, h));
  if (d > Ra) P.hands[s] = W.toWorld(add(h, mul(sub(a, h), Ra / d)));
}
/** His hips (com, local) moved, if they must, so no foot is nearer its hip and no hand its shoulder than the joints let it be. */
function jointRoom(com, up, pts, cl, tech = {}) {
  const J = climbJoints();
  if (!J) return com;
  const D = cl.dims ?? BODY;
  const short = (c) => {
    let worst = 0, from = null, cone = false;
    for (const l of LIMBS) {
      cone = false;
      const q = pts[l];
      if (!q) continue;
      const hand = l.startsWith('hand');
      const root = hand ? add(add(c, mul(up, D.shoulderUp)), [sideX(l) * D.shoulderW, 0, 0]) : add(c, [sideX(l) * D.hipW, 0, 0]);
      const v = sub(q, root), dl = len(v);
      let k = (hand ? J.armMin * D.arm : J.legMin * D.leg) - dl;
      // (a foot out past his hip's range from the line down his body: as far as that, round it)
      if (!hand) {
        const hook = tech[l] === 'heel' || tech[l] === 'toeHook';
        const a = Math.acos(Math.max(-1, Math.min(1, -(v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / (dl || 1))));
        const kc = (a - (hook ? J.hookCone : J.footCone)) * dl;
        if (kc > k) k = kc, cone = true;
      }
      if (k > worst) (worst = k), (from = cone ? null : sub(root, q));
    }
    return { worst, from };
  };
  let s = short(com);
  if (s.worst <= 1e-4) return com;
  // (towards where he settles, as far as needed)
  // (or the nearest it gets to it)
  const to = cl.com;
  let bestC = com;
  for (let k = 0.2; k <= 1.001 && to; k += 0.2) {
    const c = com.map((v, i) => v + (to[i] - v) * k);
    const sc = short(c);
    if (sc.worst <= 1e-4) return c;
    if (sc.worst < s.worst - 1e-4) (s = sc), (bestC = c);
  }
  com = bestC;
  // (else away from the limb that is in too close)
  for (let i = 0, moved = 0; i < 4 && s.worst > 1e-4 && s.from && moved < 0.3; i++) {
    const k = Math.min(s.worst + 0.005, 0.3 - moved);
    com = add(com, mul(unit(s.from), k));
    moved += k;
    s = short(com);
  }
  return com;
}
/**
 * His hips drawn out from the face as far as his knees need to bend between them and his feet without going into it
 * (a knee bent forward, turned out no further than his hip turns: ai/climb.js climbJoints): on a vertical face with his
 * feet high the hips come out a little, his knees out to the sides. At most KNEE_ROOM m, and under an overhang no
 * further out than his core holds them (CLEAR.overhang).
 */
export const KNEE_ROOM = 0.25;
function kneeRoom(com, pts, cl, tech = {}) {
  const J = climbJoints();
  const F = cl.F;
  if (!J?.thigh) return com;
  const D = cl.dims ?? BODY;
  const a = J.thigh * D.leg, b = D.leg - a;
  let need = 0;
  for (const l of ['footL', 'footR']) {
    const q = pts[l];
    if (!q || tech[l] === 'heel' || tech[l] === 'toeHook' || /^flag/.test(tech[l] ?? '')) continue;
    const hip = add(com, [sideX(l) * D.hipW, 0, 0]);
    const dl = len(sub(q, hip));
    const c = Math.max(-1, Math.min(1, (a * a + dl * dl - b * b) / (2 * a * (dl || 1))));
    const r = a * Math.sqrt(1 - c * c);
    const ho = outOf(F, hip), fo = outOf(F, q);
    // (the knee's circle: its middle out from the face, less how far in the knee may point)
    const mid = ho + (fo - ho) * ((a * c) / (dl || 1));
    need = Math.max(need, (J.wallClear - (mid - r * Math.cos(J.hipTwist))) / Math.max(0.3, 1 - (a * c) / (dl || 1)));
  }
  if (need <= 0) return com;
  let k = Math.min(need, KNEE_ROOM);
  if (F.t > 0.05) k = Math.min(k, Math.max(0, CLEAR.overhang[1] - outOf(F, com)));
  return k > 0 ? add(com, mul(F.N, k)) : com;
}
const smooth = (t) => t * t * (3 - 2 * t);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (len(a) || 1));
/** How far a point (local) is out from the face. */
export const outOf = (F, q) => q[2] * F.N[2] + q[1] * F.N[1];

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
  // (its holds still being found off the main thread: models/climbHolds.js; the next rebuild takes it)
  if (!rec.holds && rec.holdsPending) return;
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
