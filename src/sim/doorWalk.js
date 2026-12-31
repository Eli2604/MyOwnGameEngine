/**
 * The door walk-through (FEAT-456 WP-SKILLDOOR; docs/engine/people/humans-and-archetypes.md#the-door-walk-through): a person
 * at a shut door in a wall on his way walks up to it, takes its handle with the hand on the handle's side and opens it
 * (a hinged leaf from the side it swings away from: pushed, doorPush; from the side it swings to: pulled, stepping back
 * and aside, doorPull; a sliding leaf: slid aside, doorSlideL / doorSlideR by his side), walks through, and closes it
 * behind him (doorCloseR, doorSlideCloseR, doorSlideCloseL) or leaves it open (a door he pulled he leaves: it swung back
 * the way he came). From either side; the door opened when the clip's open track first rises, so the leaf's swing
 * (the door's own clip: rig/rigParts.js doorSwing, render/doors.js) keeps time with his hand; shut when the close clip's
 * falls (not on anyone in the doorway). His hand on the handle by IK where it is (sim/handContacts.js touchHand,
 * startDoorFollow: the figure reaches only on its close rungs, src/files/rules/handReach.json lod; far off the clip and
 * the swing alone). Numbers: src/files/rules/doorWalk.json (the act), src/files/rules/clipObjects.json (the clips).
 * Pure: no three.js.
 *
 *   DOOR_WALK                          the rules
 *   doorWay(w, k, p)                   how he goes through door k from p: { k, side (−1 the side it swings away from,
 *                                      +1 the side it swings to), sliding, clip, close (the close clip or null) } or null
 *   doorOnWay(w, p, pts, o?)           the shut door (its index) between p and one of the next points (a way's), or −1
 *   startDoorWalk(sim, e, k, o?)       his walk through door k begun (e.doorWalk); o.close: he closes it behind him
 *                                      (else by the rules' closeChance with o.rand) → the plan or null
 *   stepDoorWalk(sim, e, dt, o?)       on with it: he is moved, turned and his clip set (e.anim) → { done, failed,
 *                                      moving, left (the door left open) }; o.open(k) / o.close(k) to open and shut it
 *                                      (default sim/doors.js toggleDoor)
 *   pastDoor(w, plan, pts, at?)        how many of a way's first points are still on his starting side (to drop)
 *
 * Stage 2 (WP-DOORS2; who uses it: the gym's climbers, the enemies' AI, squads (ai/squad.js), the city's residents near
 * the camera (world/life/life.js), the actors, the house's family (sim/acts.js)):
 *  - a double door (its rig doorDouble: both leaves) pushed or pulled open by both hands (doorPushDouble,
 *    doorPullDouble), from its middle; left to its closer behind him (no close clip for two leaves at once);
 *  - a leaf of any width stood at by its own width: the clip's door laid for it (sim/clipObjects.js pivotFor: in from
 *    the handle, the middle of a double), and before the close clip he walks to where it starts (rules reposition);
 *  - a pulled door shut behind him from the far side: back into the doorway, the leaf taken and pulled to (doorCloseL);
 *  - the hands on the leaf while he closes it too, a double's two by the clip's grips.
 *   walkDoorAhead(sim, e, pts, o?)     the door on his way (doorOnWay) and his walk through it begun → the plan or null
 */
import RULES from '../files/rules/doorWalk.json' with { type: 'json' };
import { CLIP_OBJECT_RULES, clipObjectOf, clipLength, travelAt, keyAt, startOf, pivotFor, handleAt } from './clipObjects.js';
import { toggleDoor } from './doors.js';
import { closedLeaf, doorLeaf, toLeaf, fromLeaf, touchHand, startDoorFollow } from './handContacts.js';
import { doorRigOf } from '../rig/rigParts.js';

export const DOOR_WALK = RULES;
const D = CLIP_OBJECT_RULES.door;
const hyp = Math.hypot;

/** How he goes through door k from p. */
export function doorWay(w, k, p) {
  const d = w?.doors?.[k];
  const L = closedLeaf(w, k);
  if (!d || !L || !p) return null;
  const side = Math.sign(toLeaf(L, p)[2]) || -1;
  const rig = doorRigOf(d);
  const sliding = rig === 'doorSliding', double = rig === 'doorDouble';
  // (a double: both leaves, by both hands, left to its closer; a pulled leaf shut from the far side: WP-DOORS2)
  const clip = double ? (side < 0 ? 'doorPushDouble' : 'doorPullDouble') : sliding ? (side < 0 ? 'doorSlideL' : 'doorSlideR') : side < 0 ? 'doorPush' : 'doorPull';
  const close = double ? null : sliding ? (side < 0 ? 'doorSlideCloseR' : 'doorSlideCloseL') : side < 0 ? 'doorCloseR' : 'doorCloseL';
  return { k, L, W: L.W, side, sliding, double, clip: clipObjectOf(clip) ? clip : null, close: close && clipObjectOf(close) ? close : null };
}

/** The shut door between p and one of the next points of his way (within the rules' trigger of its middle), or −1. */
export function doorOnWay(w, p, pts, o = {}) {
  const doors = w?.doors ?? [];
  const R = o.trigger ?? RULES.trigger;
  for (let k = 0; k < doors.length; k++) {
    const d = doors[k];
    if (d.open || d.locked || !d.center) continue;
    if (o.only != null && o.only !== k) continue;
    if (hyp(d.center[0] - p[0], d.center[2] - p[2]) > R || Math.abs((d.center[1] ?? p[1]) - p[1]) > 2.5) continue;
    const L = closedLeaf(w, k);
    if (!L) continue;
    const a = toLeaf(L, p);
    for (const q of (pts ?? []).slice(0, o.ahead ?? RULES.ahead)) {
      const b = toLeaf(L, q.length === 2 ? [q[0], p[1], q[1]] : q);
      // (across its plane, within its width)
      if (Math.sign(a[2]) !== Math.sign(b[2]) && Math.abs(b[2]) > 0.05) {
        const u = a[2] / (a[2] - b[2] || 1), x = a[0] + (b[0] - a[0]) * u;
        if (x > -0.2 && x < L.W + 0.2) return k;
      }
    }
  }
  return -1;
}

/** A point of the walk's frame (his at the clip's start: c[0] his left, c[2] ahead) in the world. */
function frameToWorld(P, c) {
  const s = -P.side; // (+1 facing the side the leaf swings to)
  return fromLeaf(P.L, [P.o[0] + s * c[0], P.o[1] + (c[1] ?? 0), P.o[2] + s * c[2]]);
}
/** His facing in the world (the walk's frame's ahead). */
function yawOf(P) {
  const a = fromLeaf(P.L, [0, 0, 0]), b = fromLeaf(P.L, [0, 0, -P.side]);
  return Math.atan2(b[0] - a[0], b[2] - a[2]);
}

/** Where a clip starts (his feet) in the leaf's frame, for a leaf W wide, from side (−1, +1): the clip's pivot turned round. */
function startIn(name, side, W) {
  const q = pivotFor(name, W);
  // (the walk's frame: s = −side; leaf = o + s × clip, so the hinge (clip pivot) at leaf x 0 puts him at −s × pivot)
  return [side * q[0], 0, side * q[2]];
}

/** His walk through door k begun (e.doorWalk), or null (no door there, nothing to do). */
export function startDoorWalk(sim, e, k, o = {}) {
  const w = sim?.world;
  const way = doorWay(w, k, e?.p);
  if (!way?.clip || e.dead) return null;
  const rand = o.rand ?? Math.random;
  const P = {
    ...way, t: 0, phase: 'to', wait: 0,
    // (where the clip starts, the leaf's frame: the clip's door laid for this leaf's width, sim/clipObjects.js pivotFor;
    // a 1 m leaf's handle 0.42 m in from him, a wider one's too, a double's middle)
    o: startIn(way.clip, way.side, way.L.W),
    closeIt: !!way.close && (o.close ?? rand() < RULES.closeChance),
    y0: e.p[1],
  };
  P.stand = frameToWorld(P, [0, 0, 0]);
  P.stand[1] = e.p[1];
  P.yaw = yawOf(P);
  e.doorWalk = P;
  return P;
}

/** The door's handle (or the hand's grip H: hand.r along the leaf, hand.y high) where it is now, and its face's normal towards him (world). */
function handleNow(w, P, H = {}) {
  const L = doorLeaf(w, P.k) ?? P.L;
  // (closing it behind him he is on its other face)
  const side = P.phase === 'close' ? -P.side : P.side;
  const y = H.y ?? D.handleY;
  const q = [H.r ?? P.L.W - D.handleIn, y, side * D.face];
  const p = fromLeaf(L, q);
  p[1] = P.y0 + y;
  const a = fromLeaf(L, [0, 0, 0]), b = fromLeaf(L, [0, 0, side]);
  return { p, n: [b[0] - a[0], 0, b[2] - a[2]] };
}
/** A double's grip at t by the clip (its leaves as the clip swings them, laid for its width), in the world. */
function clipGripNow(P, name, which, t) {
  const h = handleAt(name, t, { W: P.W, hand: which });
  if (!h) return null;
  const tr = travelAt(clipObjectOf(name)?.travel, t);
  const p = frameToWorld(P, [h[0] + tr[0], 0, h[2] + tr[1]]);
  p[1] = P.y0 + h[1];
  // (its face towards him: back along his walk's ahead)
  const a = frameToWorld(P, [0, 0, 0]), b = frameToWorld(P, [0, 0, -1]);
  return { p, n: [b[0] - a[0], 0, b[2] - a[2]] };
}

/** On with his walk through: → { done, failed, moving, left }. */
export function stepDoorWalk(sim, e, dt, o = {}) {
  const w = sim?.world;
  const P = e?.doorWalk;
  if (!P) return { done: true };
  const d = w?.doors?.[P.k];
  const open = o.open ?? ((k) => toggleDoor(sim, k, true));
  const shut = o.close ?? ((k) => toggleDoor(sim, k, false));
  const end = (r) => {
    e.doorWalk = null;
    e.anim = 'idle';
    e.moving = false;
    e.speed = 0;
    return { done: true, moving: false, ...r };
  };
  if (!d || e.dead) return end({ failed: true });
  if (P.phase === 'to') {
    // (to the stand before the leaf, at a walk; turned to face it as he gets there)
    const dx = P.stand[0] - e.p[0], dz = P.stand[2] - e.p[2], dist = hyp(dx, dz);
    const s = Math.min(dist, RULES.approach * dt);
    if (dist > RULES.snap) {
      e.p[0] += (dx / (dist || 1)) * s;
      e.p[2] += (dz / (dist || 1)) * s;
    }
    const want = dist > 0.4 ? Math.atan2(dx, dz) : P.yaw;
    let dy = Math.atan2(Math.sin(want - (e.yaw ?? 0)), Math.cos(want - (e.yaw ?? 0)));
    e.yaw = (e.yaw ?? 0) + Math.max(-RULES.turn * dt, Math.min(RULES.turn * dt, dy));
    dy = Math.atan2(Math.sin(P.yaw - e.yaw), Math.cos(P.yaw - e.yaw));
    e.anim = 'walk';
    e.moving = dist > RULES.snap;
    e.speed = e.moving ? RULES.approach : 0;
    if (dist <= RULES.snap + 1e-6 && Math.abs(dy) < 0.15) {
      e.p[0] = P.stand[0];
      e.p[2] = P.stand[2];
      e.yaw = P.yaw;
      if (P.next) {
        // (at where the close clip starts: WP-DOORS2 reposition)
        P.phase = P.next;
        P.next = null;
        P.t = 0;
      } else if (d.open) {
        // (open already: straight through, as far as the clip would have taken him)
        P.phase = 'through';
        P.t = 0;
      } else {
        P.phase = 'open';
        P.t = 0;
      }
    }
    return { done: false, moving: e.moving };
  }
  if (P.phase === 'through') {
    // (the door open before he came: he walks through on his own feet)
    const C = clipObjectOf(P.clip);
    const L = clipLength(P.clip);
    const tr = travelAt(C.travel, L);
    const to = frameToWorld(P, [0, 0, Math.max(1.2, tr[1])]);
    const dx = to[0] - e.p[0], dz = to[2] - e.p[2], dist = hyp(dx, dz);
    if (dist < 0.05) return end({ left: d.open });
    const s = Math.min(dist, RULES.approach * dt);
    e.p[0] += (dx / dist) * s;
    e.p[2] += (dz / dist) * s;
    e.yaw = Math.atan2(dx, dz);
    e.anim = 'walk';
    e.moving = true;
    e.speed = RULES.approach;
    return { done: false, moving: true };
  }
  const name = P.phase === 'close' ? P.close : P.clip;
  const C = clipObjectOf(name);
  const L = clipLength(name);
  const t0 = P.t;
  P.t = Math.min(L, P.t + dt);
  // (the door moved when the clip's own leaf does: opened at its first rise, shut at its first fall)
  if (P.phase === 'open' && t0 <= startOf(C.open, true) && P.t >= startOf(C.open, true) && !d.open) {
    if (d.locked || (!open(P.k) && !d.open)) {
      // (locked, or held by a pressure difference: he waits a moment at it, then gives up and goes round)
      P.phase = 'held';
      P.wait = 0;
    }
  }
  if (P.phase === 'held') {
    e.anim = 'idle';
    P.wait += dt;
    if (d.open) {
      P.phase = 'open';
      return { done: false, moving: false };
    }
    return P.wait > RULES.giveUp ? end({ failed: true }) : { done: false, moving: false };
  }
  if (P.phase === 'close' && t0 <= startOf(C.open, false) && P.t >= startOf(C.open, false) && d.open) {
    // (not on anyone in the doorway)
    const c = d.center;
    const inWay = (q) => q && hyp(q[0] - c[0], q[2] - c[2]) < 0.6;
    if (!(w.enemies ?? []).some((q) => q !== e && !q.dead && inWay(q.p)) && !inWay(sim.ai?.player?.p)) shut(P.k);
    else P.blocked = true;
  }
  // (where the clip has him: its travel from where it began)
  const tr = travelAt(C.travel, P.t);
  const at = frameToWorld(P, [tr[0], 0, tr[1]]);
  const moved = hyp(at[0] - e.p[0], at[2] - e.p[2]);
  e.p[0] = at[0];
  e.p[2] = at[2];
  e.yaw = P.yaw;
  e.anim = name;
  e.moving = moved > 1e-4;
  e.speed = moved / Math.max(1e-3, dt);
  // (his hands on the leaf where it is, while the clip has them on: the figure reaches for it on its close rungs; a
  // double's two by the clip's grips, WP-DOORS2)
  for (const which of ['hand', 'hand2']) {
    const Hs = C[which];
    if (!Hs || keyAt(Hs.w, P.t) <= 0.5) continue;
    const s = Hs.s === 'R' ? 'R' : 'L';
    const H = P.double ? clipGripNow(P, name, which, P.t) : handleNow(w, P, Hs);
    if (!H) continue;
    if (!P.double && P.phase === 'open' && (!e.doorTouch || e.doorTouch.k !== P.k)) startDoorFollow(w, P.k, e, s, H.p, H.n);
    else touchHand(e, s, H.p, H.n, 'door', w.time ?? 0, 0.25);
  }
  if (P.t < L) return { done: false, moving: e.moving };
  if (P.phase === 'open' && P.closeIt && P.close) {
    // (the close clip's frame starts where the walk's clip ended: his place and facing then; laid for this leaf's width,
    // he walks to where it starts first if that is elsewhere: WP-DOORS2)
    const here = [P.o[0] - P.side * tr[0], 0, P.o[2] - P.side * tr[1]];
    const want = startIn(P.close, P.side, P.W);
    P.o = want;
    P.t = 0;
    if (hyp(want[0] - here[0], want[2] - here[2]) > (RULES.reposition ?? 0.12)) {
      P.stand = frameToWorld(P, [0, 0, 0]);
      P.stand[1] = e.p[1];
      P.phase = 'to';
      P.next = 'close';
    } else P.phase = 'close';
    return { done: false, moving: false };
  }
  return end({ left: !!d.open, through: true });
}

/** How many of a way's first points are still on the side he started from (behind him once through: dropped). */
export function pastDoor(w, plan, pts, at = (q) => (q.length === 2 ? [q[0], 0, q[1]] : q)) {
  if (!plan?.L) return 0;
  let n = 0;
  for (const q of pts ?? []) {
    const z = toLeaf(plan.L, at(q))[2];
    if (Math.sign(z) === plan.side || Math.abs(z) < 0.3) n++;
    else break;
  }
  return n;
}

/**
 * The door on his way and his walk through it begun (WP-DOORS2: the squads', the residents', the actors' one call):
 * pts the next points of his way ([x, y, z] or [x, z]); o: doorOnWay's (trigger, ahead, only) and startDoorWalk's
 * (close, rand). → the plan (e.doorWalk) or null.
 */
export function walkDoorAhead(sim, e, pts, o = {}) {
  if (!e?.p || e.doorWalk || e.dead) return null;
  const k = doorOnWay(sim?.world, e.p, pts, o);
  return k >= 0 ? startDoorWalk(sim, e, k, o) : null;
}
