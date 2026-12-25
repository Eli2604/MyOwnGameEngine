import RULES from '../files/rules/handReach.json' with { type: 'json' };
import { groundAt } from './ground.js';

/**
 * The contact hook (AAA-23 stage 2, WP-ANIM2; docs/engine/editor/animation-editor.md#hands-on-what-they-touch): what a
 * person's hand is on, set by the action he is at, for his figure to reach (operator/handReach.js). Per hand, on him:
 *
 *   e.handTouch = { L: { p: [x, y, z], n: [x, y, z], kind, until, w? } | null, R: … }
 *
 * p a world point of the surface, n its normal (out of it, towards him), kind one of the rules' kinds
 * (src/files/rules/handReach.json: bar, table, rail, door, wall, rung), until the world time it holds to (an action
 * that goes on sets it again each step: it lets go by itself when he stops), w how far onto it (the kind's by default).
 *
 *   touchHand(e, s, p, n, kind, time, hold)   one hand's contact (s 'L' | 'R')
 *   letGo(e, s?)                              a hand's (both: none) let go now
 *   liveTouch(e, time)                        his contacts still held at time (the gone ones dropped), or null
 *   touchBar(w, e, top?)                      his left forearm on the bar before him: the counter's near edge, found
 *                                             ahead of him (bar.aheadFrom … aheadTo) at a counter's height (top: given)
 *   touchDoor(w, k, e)                        his hand on door k's face at its handle as he pushes it open (the hand on
 *                                             the handle's side of him)
 *   touchRail(w, e, p, n, s?)                 a hand on a rail's top (a ship's railing, a balcony's) while he leans on it
 *   touchWall(w, e, p, n, s?)                 a hand flat on a wall (stopped at it)
 *
 * Pure data on the entity: no figure, no three.js.
 */
export const HAND_CONTACT_RULES = RULES;

/** One hand's contact. */
export function touchHand(e, s, p, n, kind, time, hold) {
  if (!e) return null;
  const T = (e.handTouch ??= { L: null, R: null });
  const c = (T[s] ??= { p: [0, 0, 0], n: [0, 1, 0], kind, until: 0 });
  c.p[0] = p[0];
  c.p[1] = p[1];
  c.p[2] = p[2];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  c.n[0] = n[0] / l;
  c.n[1] = n[1] / l;
  c.n[2] = n[2] / l;
  c.kind = kind;
  c.until = (time ?? 0) + (hold ?? 0.25);
  return c;
}

/** A hand (both: s omitted) let go now. */
export function letGo(e, s) {
  if (!e?.handTouch) return;
  if (s) e.handTouch[s] = null;
  else e.handTouch = null;
}

/** His contacts still held at time (those past their until dropped), or null (none, or he is dead). */
export function liveTouch(e, time) {
  const T = e?.handTouch;
  if (!T) return null;
  if (e.dead) return (e.handTouch = null);
  let any = false;
  for (const s of ['L', 'R']) {
    const c = T[s];
    if (c && time != null && c.until < time) T[s] = null;
    else if (c) any = true;
  }
  return any ? T : (e.handTouch = null);
}

/** His forward and left (+x his left at yaw 0) on the ground. */
const fwdOf = (e) => [Math.sin(e.yaw ?? 0), Math.cos(e.yaw ?? 0)];

/**
 * His left forearm on the bar before him (the drinkBar clip's left hand on the counter): the counter's near edge, found
 * ahead of him at bar.side to his left (a counter's height: heightMin … heightMax over his feet), the hand bar.inset
 * in from it. top (m, world): the counter's height where it is known (it is found then only at bar.ahead). → the
 * contact, or null (no counter there).
 */
export function touchBar(w, e, top = null, R = RULES) {
  if (!e?.p) return null;
  const B = R.bar;
  const [fx, fz] = fwdOf(e);
  const lx = fz, lz = -fx; // (his left)
  const at = (d) => [e.p[0] + fx * d + lx * B.side, e.p[2] + fz * d + lz * B.side];
  let p = null;
  if (top != null) {
    const [x, z] = at(B.ahead);
    p = [x, top, z];
  } else if (w) {
    for (let d = B.aheadFrom; d <= B.aheadTo + 1e-6; d += B.step) {
      const [x, z] = at(d);
      const g = groundAt(w, x, z, { from: e.p[1] + B.heightMax + 0.1, depth: B.heightMax - B.heightMin + 0.2 });
      const h = g ? g.y - e.p[1] : -1;
      if (h >= B.heightMin && h <= B.heightMax) {
        const [x2, z2] = at(d + B.inset);
        p = [x2, g.y, z2];
        break;
      }
    }
  }
  if (!p) return null;
  return touchHand(e, 'L', p, [0, 1, 0], 'bar', w?.time ?? 0, B.hold);
}

/**
 * His hand on door k's face at its handle as he pushes it open: the door's thin way (its voxels' extent) its normal,
 * towards him; the handle handleOut m off its middle across it, on the side of the hand that reaches it.
 */
export function touchDoor(w, k, e, R = RULES) {
  const d = w?.doors?.[k];
  if (!d?.center || !e?.p) return null;
  const D = R.door;
  // (its extent across x and z: the thin one is its normal)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  if (d.voxels?.length && w.coords) {
    for (let j = 0; j < d.voxels.length; j += Math.max(1, Math.floor(d.voxels.length / 64))) {
      const c = w.coords(d.voxels[j]);
      x0 = Math.min(x0, c[0]);
      x1 = Math.max(x1, c[0]);
      z0 = Math.min(z0, c[2]);
      z1 = Math.max(z1, c[2]);
    }
  }
  const alongX = !(x1 - x0 < z1 - z0); // (the door runs along x: its normal is z)
  const half = ((alongX ? x1 - x0 : z1 - z0) + 1) * (w.h ?? 0.05) * 0.5 || 0.45;
  const c = d.center;
  const toMe = alongX ? Math.sign(e.p[2] - c[2]) || 1 : Math.sign(e.p[0] - c[0]) || 1;
  const n = alongX ? [0, 0, toMe] : [toMe, 0, 0];
  // (the handle on his right of the door's middle as he faces it: his right hand on it)
  const [fx, fz] = fwdOf(e);
  const rx = -fz, rz = fx; // (his right)
  const ax = alongX ? [1, 0] : [0, 1];
  const sg = Math.sign(ax[0] * rx + ax[1] * rz) || 1;
  const off = Math.min(D.handleOut, half * 0.8) * sg;
  const p = [c[0] + ax[0] * off + n[0] * D.faceOff, e.p[1] + D.handleY, c[2] + ax[1] * off + n[2] * D.faceOff];
  return touchHand(e, 'R', p, n, 'door', w.time ?? 0, D.hold);
}

/** A hand on a rail's top (a ship's railing, a balcony's) while he leans on it: s his hand (default the left). */
export function touchRail(w, e, p, n = [0, 1, 0], s = 'L', R = RULES) {
  return touchHand(e, s, p, n, 'rail', w?.time ?? 0, R.rail.hold);
}

/** A hand flat on a wall (he stopped at it): s his hand (default the right). */
export function touchWall(w, e, p, n, s = 'R', R = RULES) {
  return touchHand(e, s, p, n, 'wall', w?.time ?? 0, R.rail.hold);
}
