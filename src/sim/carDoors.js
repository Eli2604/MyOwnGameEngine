/**
 * A shaped car's doors (FEAT-260, no three.js): each door a rigged part of the car's body, a hinge (or a
 * slide) with its numbers in the car's rig file (public/examples/rigs/shaped-cars.rig.json, each family's
 * `doors`), laid along the family's lines at the car's size (sim/carShape.js shapeFor), so the sim (who
 * stands where, the hand on the handle, the seat) and the drawing (render/carShape.js: the body's skin
 * and side glass of each door swung on its hinge) agree.
 *
 *   carDoors(c)                 the doors of car c: { id: door } (null: not a shaped car, or none in its file)
 *   shapeDoors(S)               the same for a shape (cached per shape)
 *     door: { id, side (−1 left, 1 right), type ('hinge' | 'slide'), x0, x1 (its rear and front edge),
 *             y0, y1 (its sill and top), hinge: [x, y, z] (its pivot: the front edge on the skin),
 *             open (rad at openness 1; a slide: m back), depth (how far in from the skin it reaches),
 *             handle: [x, y, z] (the outside handle, shut), inside: [x, y, z] (the inside handle),
 *             arches: [[x, y, r]] (what is not the door: the wheel arches), reach, lean (his hand's to a handle, m) }
 *   seatDoor(c, seat)           the door of a seat (its side, its x nearest): a door or null
 *   doorOpenness(c, id)         0 shut .. 1 open (sim/occupants.js setDoor keeps it)
 *   doorPoint(D, p, u)          a point p of door D (car frame, shut) where it is at openness u
 *   inDoor(D, x, y, z)          is the body's point (car frame, shut) part of door D?
 *   standX(D, seatX)            where a man stands at its opening to get in to a seat at seatX
 */
import { carShapeOf, lerpKeys } from './carShape.js';
import { rigFile } from '../rig/rigFiles.js';

const FILE = 'shaped-cars';
/** sim/occupants.js DOOR_OPEN: setDoor's value at openness 1 (rad, as a car's clip has it). */
const DOOR_FULL = 1.15;

let BY_FAMILY = null;
/** Each family's doors as its rig file has them (the first rig of the family that has any). */
export function doorRigs() {
  if (BY_FAMILY) return BY_FAMILY;
  BY_FAMILY = {};
  const f = rigFile(FILE);
  for (const r of Object.values(f?.rigs ?? {})) {
    const fam = r.family ?? r.id;
    if (r.doors && !BY_FAMILY[fam]) BY_FAMILY[fam] = r.doors;
  }
  return BY_FAMILY;
}
/** (tests, the Rig's edit) read the file again. */
export function resetDoorRigs() {
  BY_FAMILY = null;
}

/** A named line of the shape along x (the rig file's `from`). */
function lineX(S, name) {
  if (name === 'archFront') return S.axles[0] - S.arch;
  if (name === 'archRear') return S.axles[1] + S.arch;
  if (name === 'wsFoot') return S.ws.foot[0];
  if (name === 'sideFront') return S.side.x1f;
  if (name === 'sideRear') return S.side.x0f;
  if (name === 'tail') return -S.L / 2;
  return 0;
}
const at = (S, A) => (typeof A === 'number' ? A : lineX(S, A?.from) + (A?.dx ?? 0));
/** The body's half width at x (its skin, sim/carShape.js S.hw). */
const halfW = (S, x) => lerpKeys(S.hw, x);

const cache = new WeakMap();
/** A shape's doors (see the top). null: none in its family's file. */
export function shapeDoors(S) {
  if (!S) return null;
  if (cache.has(S)) return cache.get(S);
  const R = doorRigs()[S.family];
  let out = null;
  if (R?.list) {
    out = {};
    const top = S.belt + (R.top ?? 0);
    for (const [id, d] of Object.entries(R.list)) {
      const side = d.side < 0 ? -1 : 1;
      const prev = d.after ? out[d.after] : null;
      const x1 = prev ? prev.x0 - (d.gap ?? 0.08) : at(S, d.front ?? R.front);
      const x0 = d.rear != null ? at(S, d.rear) : x1 - (d.length ?? 1);
      if (!(x1 - x0 > 0.2)) continue;
      const type = d.type === 'slide' ? 'slide' : 'hinge';
      const hw = halfW(S, x1);
      const y0 = d.sill ?? R.sill ?? 0.3, y1 = d.top != null ? S.belt + d.top : top;
      const H = R.handle ?? [0.12, -0.07], I = R.inside ?? [0.36, -0.14, 0.12];
      // (a hinge's handles by its rear edge; a slide's by its front: it is pulled back)
      const hx = type === 'slide' ? x1 - H[0] : x0 + H[0], ix = type === 'slide' ? x1 - I[0] : x0 + I[0];
      out[id] = {
        id, side, type, x0, x1, y0, y1,
        hinge: [x1, 0, side * hw],
        open: d.open ?? (type === 'slide' ? 1 : DOOR_FULL),
        depth: R.depth ?? 0.14,
        handle: [hx, S.belt + H[1], side * (halfW(S, hx) + 0.02)],
        inside: [ix, S.belt + I[1], side * (halfW(S, ix) - I[2])],
        arches: S.axles.map((a) => [a, S.wr, S.arch + (R.archClear ?? 0.03)]),
        reach: R.reach ?? 0.72,
        lean: R.lean ?? 0.45,
      };
    }
  }
  cache.set(S, out);
  return out;
}

/** The doors of car c (a shaped car: not the SUV of parts, a tank, a bike). */
export function carDoors(c) {
  if (!c?.spec || c.bk || c.td || c.rl || c.spec.dyn || c.spec.tracked) return null;
  return shapeDoors(carShapeOf(c));
}

/** The door of seat s of car c: on its side, the one whose span is nearest the seat's x (null: none). */
export function seatDoor(c, s) {
  const D = carDoors(c);
  if (!D || !s?.at) return null;
  const side = Math.sign(s.at[2]) || -1, x = s.at[0];
  let best = null, bd = Infinity;
  for (const d of Object.values(D)) {
    if (d.side !== side) continue;
    const dist = x < d.x0 ? d.x0 - x : x > d.x1 ? x - d.x1 : 0;
    if (dist < bd) (bd = dist), (best = d);
  }
  return bd < 1.2 ? best : null;
}

/** Door id of car c: how far open, 0..1 (as sim/occupants.js setDoor keeps it). */
export function doorOpenness(c, id) {
  const v = c?.doorOpen?.[id];
  return v > 0 ? Math.min(1, v / DOOR_FULL) : 0;
}

/** The angle (rad, about y, three.js's sense: + turns +x towards −z) door D is at, open u (a hinge: out from the body on its side). */
export const doorAngle = (D, u) => (D.type === 'hinge' ? D.side * D.open * u : 0);

/** A point p (car frame, the door shut) of door D at openness u. */
export function doorPoint(D, p, u) {
  if (!(u > 0)) return p.slice();
  if (D.type === 'slide') {
    // (out from the body a little, then back along it)
    const out = Math.min(1, u * 4) * 0.07;
    return [p[0] - D.open * u, p[1], p[2] + D.side * out];
  }
  const a = doorAngle(D, u), co = Math.cos(a), si = Math.sin(a);
  const dx = p[0] - D.hinge[0], dz = p[2] - D.hinge[2];
  return [D.hinge[0] + co * dx + si * dz, p[1], D.hinge[2] - si * dx + co * dz];
}

/** Is the body's point (car frame, shut) part of door D (its skin over its span, clear of the wheel arches)? */
export function inDoor(D, x, y, z, S) {
  if (x <= D.x0 || x >= D.x1 || y <= D.y0 || y >= D.y1) return false;
  if (Math.sign(z) !== D.side) return false;
  if (Math.abs(z) < halfW(S, x) - D.depth) return false;
  for (const [ax, ay, r] of D.arches) if ((x - ax) ** 2 + (y - ay) ** 2 < r * r) return false;
  return true;
}

/** Where a man stands (x, car frame) to get in at door D to a seat at seatX: a little behind the seat, within the opening. */
export function standX(D, seatX) {
  const x = seatX - 0.15;
  return D ? Math.max(D.x0 - 0.2, Math.min(D.x1 - 0.3, x)) : x;
}
