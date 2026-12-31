import RULES from '../files/rules/handReach.json' with { type: 'json' };
import { groundAt } from './ground.js';
import { MAT } from './materials.js';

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
 *   touchRung(w, e, p, n, s)                  a hand round a ladder's rung (or its hand rope: kind rail)
 *   findLean(w, e)                            what he could lean on beside him or ahead where he stands: { kind:
 *                                             'wall' | 'rail', hands: [{ s, p, n }] } or null (AAA-23 stage 3)
 *   leanOn(w, e)                              his hand (hands) on it while he stands there (found once a place,
 *                                             e.leanSpot; set again each step by the action that has him stand)
 *   ladderGrip(Ld, p, fwd?)                   his hands on a ladder { foot, top, width } where his feet are (p, in
 *                                             the ladder's frame): { L: { p, n, kind }, R: … } (its rungs, a steep
 *                                             one; its hand ropes, a companion ladder)
 *   touchLadder(w, e, Ld)                     both hands on it (ladderGrip at e.p, world)
 *   ladderFeet(Ld, p, fwd?)                   his feet (their ankles) on a steep ladder's rungs where he is: { L, R }
 *                                             points, or null (a companion ladder: its treads are the clip's)
 *   doorLeaf(w, k)                            door k's leaf as it is now: { pivot, yaw, slide, W, T } (a city
 *                                             building's on its hinge, w.cityRig; as drawn, d.leafDrawn by
 *                                             render/doors.js; else measured from its voxels; AAA-23 stage 4)
 *   closedLeaf(w, k)                          door k's leaf shut: { pivot, yaw, slide, W, T } (FEAT-456, sim/doorWalk.js)
 *   startDoorFollow(w, k, e, s, p, n)         his hand s taking door k's leaf at p (then followDoor)
 *   followDoor(w, e)                          his hand kept where it took door k's leaf as the leaf swings (set by
 *                                             touchDoor: e.doorTouch), each step until he lets go (the swing over,
 *                                             the handle out of his reach, door.follow s)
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
  const t = touchHand(e, 'R', p, n, 'door', w.time ?? 0, D.hold);
  startDoorFollow(w, k, e, 'R', p, n, R);
  return t;
}

/* ---------------------------------------------------------------- a rigged door's swinging leaf (AAA-23 stage 4) */
/**
 * Door k's leaf as it is now: a frame on it (pivot, world; yaw about y; slide, m a sliding one has run along its −x),
 * its width W and thickness T. Where it is from, first found first:
 *  - a city building's door on its hinge (world/gen/city/cityRig.js: w.cityRig.doors, the leaf a body the physics
 *    engine swings): the body's place and turn;
 *  - the door as drawn (render/doors.js publishes d.leafDrawn each frame: its pivot at the hinge edge, the hinge's angle
 *    from the Rig's door clip, a sliding leaf's run);
 *  - nothing drawing it (a test, a headless run): measured from its voxels as render/doors.js measures them, swung by
 *    door.openAngle rad over door.swing s from where it was when F (a follow) began.
 * → { pivot, yaw, slide, W, T } or null.
 */
export function doorLeaf(w, k, F = null, R = RULES) {
  const d = w?.doors?.[k];
  if (!d) return null;
  const G = (d.leafGeo ??= measureLeaf(w, d));
  const C = w.cityRig?.doors?.find((c) => c.state === k);
  if (C?.body?.pos && C.body.quat) {
    const q = C.body.quat;
    return { pivot: C.body.pos, yaw: 2 * Math.atan2(q[1], q[3]), slide: 0, W: G?.W ?? 0.9, T: G?.T ?? 0.05 };
  }
  const L = d.leafDrawn;
  if (L?.pivot && L.yaw != null) return { pivot: L.pivot, yaw: L.yaw, slide: L.slide ?? 0, W: L.W ?? G?.W ?? 0.9, T: G?.T ?? 0.05 };
  if (!G) return null;
  let u = d.open ? 1 : 0;
  if (F && F.k === k) {
    const k2 = Math.min(1, Math.max(0, ((w.time ?? 0) - F.t0) / Math.max(1e-3, R.door.swing)));
    u = F.u0 + (u - F.u0) * k2 * k2 * (3 - 2 * k2);
  }
  return { pivot: G.pivot, yaw: G.yaw0 - R.door.openAngle * u, slide: 0, W: G.W, T: G.T };
}

/**
 * Door k's leaf shut, as measured from its voxels (FEAT-456 WP-SKILLDOOR, sim/doorWalk.js: which side he is on, where its
 * handle is): { pivot, yaw, slide: 0, W, T } or null. Its frame: x along the leaf from the hinge, z the side it swings to.
 */
export function closedLeaf(w, k) {
  const d = w?.doors?.[k];
  const G = d ? (d.leafGeo ??= measureLeaf(w, d)) : null;
  return G ? { pivot: G.pivot, yaw: G.yaw0, slide: 0, W: G.W, T: G.T } : null;
}

/** A door's leaf measured from its voxels (render/doors.js measure, build: the hinge at the low end of its wide axis). */
function measureLeaf(w, d) {
  if (!d.voxels?.length || !w.coords) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of d.voxels) {
    const c = w.coords(i);
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], c[a]);
      hi[a] = Math.max(hi[a], c[a]);
    }
  }
  const h = w.h ?? 0.05;
  const size = [0, 1, 2].map((a) => (hi[a] - lo[a] + 1) * h);
  const thin = size[0] < size[2] ? 0 : 2, wide = thin === 0 ? 2 : 0;
  const mid = ((lo[thin] + hi[thin] + 1) * h) / 2;
  const pivot = wide === 0 ? [lo[0] * h, lo[1] * h, mid] : [mid, lo[1] * h, lo[2] * h];
  return { pivot, yaw0: wide === 0 ? 0 : -Math.PI / 2, W: size[wide], T: size[thin] };
}

/** A world point into the leaf's frame (its pivot, its yaw: three's turn about y, a slide), and back; a direction. */
export function toLeaf(L, p) {
  const dx = p[0] - L.pivot[0], dz = p[2] - L.pivot[2], c = Math.cos(L.yaw), s = Math.sin(L.yaw);
  return [dx * c - dz * s + (L.slide ?? 0), p[1] - L.pivot[1], dx * s + dz * c];
}
export function fromLeaf(L, q) {
  const x = q[0] - (L.slide ?? 0), c = Math.cos(L.yaw), s = Math.sin(L.yaw);
  return [L.pivot[0] + x * c + q[2] * s, L.pivot[1] + q[1], L.pivot[2] - x * s + q[2] * c];
}
const turnY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

/** His hand s taking door k's leaf at p (world, n its normal; the leaf where it was as it starts to swing). */
export function startDoorFollow(w, k, e, s, p, n, R = RULES) {
  const d = w?.doors?.[k];
  if (!d || !e) return null;
  const F = { k, s, t0: w.time ?? 0, u0: d.open ? 0 : 1, at: null, n: null, yaw: null, still: 0, t: w.time ?? 0 };
  const L = doorLeaf(w, k, F, R);
  if (!L) return (e.doorTouch = null);
  F.at = toLeaf(L, p);
  F.n = turnY(n, -L.yaw);
  F.yaw = L.yaw;
  return (e.doorTouch = F);
}

/**
 * His hand kept on door k's leaf where it took it (e.doorTouch, set by touchDoor), turned with the leaf as it swings on
 * its hinge (doorLeaf: the hinge's angle as the drawing or the city's rig has it), set again each step until he lets
 * go: the leaf has not moved for door.settle s, the point is farther than door.letGo m from him (he walked on
 * through), or door.follow s have gone by. → the contact, or null (let go: the hand eases off by its kind's out).
 */
export function followDoor(w, e, R = RULES) {
  const F = e?.doorTouch;
  if (!F) return null;
  const D = R.door, t = w?.time ?? 0;
  const stop = () => (e.doorTouch = null);
  if (e.dead || !w?.doors?.[F.k] || t - F.t0 > D.follow) return stop();
  const L = doorLeaf(w, F.k, F, R);
  if (!L) return stop();
  F.still = Math.abs(L.yaw - F.yaw) < 1e-4 ? F.still + Math.max(0, t - F.t) : 0;
  F.t = t;
  F.yaw = L.yaw;
  if (t - F.t0 > D.settle && F.still > D.settle) return stop();
  const p = fromLeaf(L, F.at);
  if (Math.hypot(p[0] - e.p[0], p[2] - e.p[2]) > D.letGo) return stop();
  return touchHand(e, F.s, p, turnY(F.n, L.yaw), 'door', t, D.hold);
}

/** A hand on a rail's top (a ship's railing, a balcony's) while he leans on it: s his hand (default the left). */
export function touchRail(w, e, p, n = [0, 1, 0], s = 'L', R = RULES) {
  return touchHand(e, s, p, n, 'rail', w?.time ?? 0, R.rail.hold);
}

/** A hand flat on a wall (he stopped at it): s his hand (default the right). */
export function touchWall(w, e, p, n, s = 'R', R = RULES) {
  return touchHand(e, s, p, n, 'wall', w?.time ?? 0, R.rail.hold);
}

/** A hand round a ladder's rung: s his hand. */
export function touchRung(w, e, p, n, s, R = RULES) {
  return touchHand(e, s, p, n, 'rung', w?.time ?? 0, R.ladder.hold);
}

/* ---------------------------------------------------------------- leaning on a wall or a railing (AAA-23 stage 3) */
/** Is the voxel at (x, y, z) m solid (not air, not a liquid)? Off the world: not. */
function solid(w, x, y, z) {
  const i = w?.voxelAt ? w.voxelAt(x, y, z) : -1;
  if (i < 0) return false;
  const m = w.mat[i];
  return m !== 0 && m !== MAT.water;
}

/**
 * What he could lean on where he stands (e.p his feet, e.yaw his heading): beside him (his left, then his right),
 * then ahead, out from lean.from to lean.to m in steps of the world's voxels: a wall (solid at lean.wallY over his feet
 * and lean.wallSpan over that) his hand flat on its face at wallY; else a railing's top (the highest solid between
 * lean.railMin and lean.railMax over his feet, with lean.railRoom free over it) his hand round it (ahead: both hands,
 * railApart apart). → { kind: 'wall' | 'rail', hands: [{ s, p, n }] } or null.
 */
export function findLean(w, e, R = RULES) {
  if (!w?.mat || !e?.p) return null;
  const L = R.lean, h = w.h ?? 0.1;
  const [fx, fz] = fwdOf(e);
  const lx = fz, lz = -fx; // (his left)
  const y0 = e.p[1];
  const dirs = [
    { d: [lx, lz], s: 'L' },
    { d: [-lx, -lz], s: 'R' },
    { d: [fx, fz], s: null },
  ];
  for (const { d, s } of dirs) {
    for (let r = L.from; r <= L.to + 1e-6; r += Math.max(0.02, h)) {
      const x = e.p[0] + d[0] * r, z = e.p[2] + d[1] * r;
      // (a wall: solid at his shoulder's height and over it)
      if (solid(w, x, y0 + L.wallY, z) && solid(w, x, y0 + L.wallY + L.wallSpan, z)) {
        // (its face: back towards him to where the solid starts)
        let rf = r;
        while (rf > 0 && solid(w, e.p[0] + d[0] * (rf - h * 0.25), y0 + L.wallY, e.p[2] + d[1] * (rf - h * 0.25))) rf -= h * 0.25;
        const k = rf - L.faceOff;
        const n = [-d[0], 0, -d[1]];
        return { kind: 'wall', hands: [{ s: s ?? 'R', p: [e.p[0] + d[0] * k, y0 + L.wallY, e.p[2] + d[1] * k], n }] };
      }
      // (a railing: its top between railMin and railMax, room over it)
      let top = null;
      for (let y = y0 + L.railMax; y >= y0 + L.railMin - 1e-6; y -= h * 0.5) {
        if (solid(w, x, y, z)) {
          top = (Math.floor(y / h) + 1) * h;
          break;
        }
      }
      if (top != null && !solid(w, x, top + h * 0.5, z) && !solid(w, x, top + L.railRoom, z)) {
        if (s) return { kind: 'rail', hands: [{ s, p: [x, top, z], n: [0, 1, 0] }] };
        const a = L.railApart / 2;
        return {
          kind: 'rail',
          hands: [
            { s: 'L', p: [x + lx * a, top, z + lz * a], n: [0, 1, 0] },
            { s: 'R', p: [x - lx * a, top, z - lz * a], n: [0, 1, 0] },
          ],
        };
      }
      // (something solid lower down that is neither: not through it)
      if (solid(w, x, y0 + L.railMin * 0.5, z) && !solid(w, x, y0 + h * 0.5, z)) break;
    }
  }
  return null;
}

/**
 * His hand (hands) on what is beside him while he stands there (the patrol's halt, a rest, the player standing still):
 * found once a place (e.leanSpot, again when he has moved more than lean.moved m or turned), set again each step (it
 * lets go by itself when the action stops calling it). → the spot ({ kind, hands, at, yaw }), or null (nothing there).
 */
export function leanOn(w, e, R = RULES) {
  if (!e?.p || e.dead) return null;
  let S = e.leanSpot;
  if (!S || Math.hypot(e.p[0] - S.at[0], e.p[2] - S.at[2]) > R.lean.moved || Math.abs(e.p[1] - S.at[1]) > 0.2 || Math.abs(Math.sin(((e.yaw ?? 0) - S.yaw) / 2)) > 0.17) {
    S = e.leanSpot = { ...(findLean(w, e, R) ?? { kind: null, hands: [] }), at: e.p.slice(), yaw: e.yaw ?? 0 };
  }
  if (!S.kind) return null;
  for (const H of S.hands) (S.kind === 'wall' ? touchWall : touchRail)(w, e, H.p, H.n, H.s, R);
  return S;
}

/* ---------------------------------------------------------------- holding a ladder (AAA-23 stage 3) */
/**
 * His hands on a ladder Ld { foot, top, width? } where his feet are (p; all in the ladder's frame: a ship's own, the
 * caller turns them to the world). fwd ([x, z]): the way he faces, for a ladder straight up (no run along the ground).
 * A steep one (its pitch ≥ ladder.steep°) by its rungs: each hand on the rung nearest ladder.reach over his feet, the
 * left and the right a rung apart by turns as he climbs, ladder.inset in from its sides, palm to the rung's face
 * (towards him); a companion ladder by its hand ropes either side (ladder.ropeOut outside its sides, ladder.ropeY over
 * its treads, ladder.ropeAhead along it ahead of him), closed round them. → { L: { p, n, kind }, R: … }.
 */
export function ladderGrip(Ld, p, fwd = null, R = RULES) {
  const G = R.ladder;
  const f = Ld.foot, t = Ld.top;
  const rise = t[1] - f[1];
  let hx = t[0] - f[0], hz = t[2] - f[2];
  const run = Math.hypot(hx, hz);
  if (run > 1e-4) (hx /= run), (hz /= run);
  else [hx, hz] = fwd ?? [0, 1];
  const ax = -hz, az = hx; // (across it)
  const pitch = Math.atan2(Math.abs(rise), run);
  const half = (Ld.width ?? G.width) / 2;
  // (how far along it a height is: its line from the foot to the top)
  const along = (y) => (Math.abs(rise) > 1e-4 ? ((y - f[1]) / rise) * run : 0);
  const at = (y, side) => {
    const u = along(y);
    return [f[0] + hx * u + ax * side, y, f[2] + hz * u + az * side];
  };
  // (his left: the side to his left as he faces (fwd): up a ladder facing it, the −across side; down a companion
  // ladder facing the way he goes, the +across side)
  const fl = fwd ? Math.sign(fwd[1] * ax - fwd[0] * az) || -1 : -1;
  const out = {};
  if ((pitch * 180) / Math.PI >= G.steep) {
    // (its rungs: the face's normal towards him, square to the ladder's line in its upright plane)
    const n = [-hx * Math.sin(pitch), Math.cos(pitch), -hz * Math.sin(pitch)];
    if (run <= 1e-4) (n[0] = -hx), (n[1] = 0), (n[2] = -hz);
    const lo = Math.min(f[1], t[1]), hi = Math.max(f[1], t[1]);
    const step = Ld.step ?? G.step;
    const k0 = Math.round((p[1] + G.reach - lo) / step);
    const odd = Math.floor((p[1] - lo) / step) % 2 === 1;
    for (const [s, sg, k] of [['L', fl, odd ? k0 : k0 - 1], ['R', -fl, odd ? k0 - 1 : k0]]) {
      const y = Math.min(hi, Math.max(lo + step, lo + k * step));
      out[s] = { p: at(y, sg * (half - G.inset)), n: n.slice(), kind: 'rung' };
    }
  } else {
    // (its hand ropes: over its treads ahead of him, outside its sides)
    const u = Math.max(0, Math.min(run, (Math.hypot(p[0] - f[0], p[2] - f[2]) || along(p[1])) + G.ropeAhead));
    const y = f[1] + (run > 1e-4 ? (u / run) * rise : 0) + G.ropeY;
    for (const [s, sg] of [['L', fl], ['R', -fl]]) {
      const side = sg * (half + G.ropeOut);
      out[s] = { p: [f[0] + hx * u + ax * side, y, f[2] + hz * u + az * side], n: [0, 1, 0], kind: 'rail' };
    }
  }
  return out;
}

/**
 * His feet on a steep ladder's rungs where he is (AAA-23 stage 4; Ld and p as ladderGrip's, Ld.step its rungs' spacing,
 * else ladder.step): each foot's ankle (the IK's foot point) ladder.footUp over a rung at or under his feet and
 * ladder.footBack back from its face towards him, ladder.footOut either side of its middle; the left and the right a
 * rung apart by turns as he climbs, as his hands are. → { L, R } points, or null (a companion ladder: its treads are the
 * walk's).
 */
export function ladderFeet(Ld, p, fwd = null, R = RULES) {
  const G = R.ladder;
  const f = Ld.foot, t = Ld.top;
  const rise = t[1] - f[1];
  let hx = t[0] - f[0], hz = t[2] - f[2];
  const run = Math.hypot(hx, hz);
  if ((Math.atan2(Math.abs(rise), run) * 180) / Math.PI < G.steep) return null;
  if (run > 1e-4) (hx /= run), (hz /= run);
  else [hx, hz] = fwd ?? [0, 1];
  const ax = -hz, az = hx;
  const fl = fwd ? Math.sign(fwd[1] * ax - fwd[0] * az) || -1 : -1;
  const step = Ld.step ?? G.step;
  const lo = Math.min(f[1], t[1]), hi = Math.max(f[1], t[1]);
  const j = Math.max(0, Math.floor((p[1] - lo) / step + 1e-6));
  const odd = j % 2 === 1;
  const out = {};
  for (const [s, sg, k] of [['L', fl, odd ? j : j - 1], ['R', -fl, odd ? j - 1 : j]]) {
    const y = Math.min(hi, lo + Math.max(0, k) * step);
    const u = Math.abs(rise) > 1e-4 ? ((y - f[1]) / rise) * run : 0;
    // (back from the rung's face towards him: against the ladder's lean, level)
    out[s] = [f[0] + hx * (u - G.footBack) + ax * sg * G.footOut, y + G.footUp, f[2] + hz * (u - G.footBack) + az * sg * G.footOut];
  }
  return out;
}

/** Both his hands on ladder Ld (world: foot, top, width) where he is on it. → his contacts. */
export function touchLadder(w, e, Ld, R = RULES) {
  if (!e?.p || !Ld) return null;
  const g = ladderGrip(Ld, e.p, fwdOf(e), R);
  for (const s of ['L', 'R']) touchHand(e, s, g[s].p, g[s].n, g[s].kind, w?.time ?? 0, R.ladder.hold);
  return e.handTouch;
}
