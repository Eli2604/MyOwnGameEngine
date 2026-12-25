/**
 * The editor's ⌖ Focus (FEAT-266, FEAT-310): the whole object in the view.
 *
 * liveBounds: where the selected object really is now, as it is drawn, not its voxels at their place: a frigate
 * her drawn frame (hull, masts, yards, sails: her layout) carried by her pose where she sails, whatever voxels are
 * left at her berth; a kraken (src/sim/kraken.js) its body and every arm's points, under water or out of it, people,
 * animals, dogs, dragons and the other live things a record put in the world (their owner, or objIndex).
 *
 * frameSphere: the camera outside them, at the distance that fits their bounding sphere into the view
 * (the narrower of the vertical and horizontal field), looking at their middle.
 *
 * focusView: frameSphere, and under the sea (the whole of it under the surface: a kraken lurking) the camera under
 * the sea too, level with it, with how thin the water's murk must be to see it all from there (render/submarine.js
 * cameraWater takes it: view.murkCap). The editor follows it after (editor.js followFocus: the camera carried as
 * its middle moves).
 *
 * The numbers are src/files/rules/focus.json's. No DOM, no three.js: test/focusFrame.test.js.
 */
import RULES from '../files/rules/focus.json' with { type: 'json' };
import { frigateLayout } from '../vehicles/ship/frigateLayout.js';

export const FOCUS_RULES = RULES;

/** The lists of live things the voxelizer fills, each entry with p and owner (or objIndex). */
const LISTS = ['enemies', 'animals', 'dogs', 'dragons', 'flights', 'helis', 'phoenixes', 'horses', 'birds', 'walkers'];

function grow(b, x, y, z) {
  if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) return;
  if (x < b.min[0]) b.min[0] = x;
  if (y < b.min[1]) b.min[1] = y;
  if (z < b.min[2]) b.min[2] = z;
  if (x > b.max[0]) b.max[0] = x;
  if (y > b.max[1]) b.max[1] = y;
  if (z > b.max[2]) b.max[2] = z;
}

const empty = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
export const isEmptyBox = (b) => !b || !(b.max[0] >= b.min[0] && b.max[1] >= b.min[1] && b.max[2] >= b.min[2]);

let SHIP_BOX = null;
/** Her whole frame in her own coordinates (x forward, y up, z to port): hull, spars, yards and sails (frigateLayout). */
export function frigateLocalBox() {
  if (SHIP_BOX) return SHIP_BOX;
  const L = frigateLayout(), b = empty();
  const walk = (o, d) => {
    if (d > 8 || !o || typeof o !== 'object') return;
    if (Array.isArray(o) && o.length === 3 && o.every((v) => typeof v === 'number')) return void grow(b, o[0], o[1], o[2]);
    for (const v of Object.values(o)) walk(v, d + 1);
  };
  for (const k of ['masts', 'yards', 'spars', 'sails']) walk(L[k], 0);
  grow(b, b.min[0], L.dims.keel, -L.dims.beam / 2);
  grow(b, b.max[0], b.max[1], L.dims.beam / 2);
  return (SHIP_BOX = b);
}

/** A frigate's frame where she is now: the corners of her box carried by her pose. */
function frigateFrame(F, b) {
  const ship = F.ship;
  if (!ship?.body || typeof ship.toWorld !== 'function') return;
  const L = frigateLocalBox(), q = [0, 0, 0];
  for (let m = 0; m < 8; m++) {
    ship.toWorld([m & 1 ? L.max[0] : L.min[0], m & 2 ? L.max[1] : L.min[1], m & 4 ? L.max[2] : L.min[2]], q);
    grow(b, q[0], q[1], q[2]);
  }
}

/** A kraken: its body round K.p and each arm's chain of points; not yet risen from its prop: its reach. */
function krakenNow(pr, b) {
  const K = pr.kraken, k = RULES.kraken;
  if (!K) {
    const s = pr.params?.size ?? k.size, r = s * k.reach;
    grow(b, pr.p[0] - r, pr.p[1] - (pr.params?.depth ?? s) - s * k.body, pr.p[2] - r);
    grow(b, pr.p[0] + r, pr.p[1] + s * k.body, pr.p[2] + r);
    return;
  }
  const r = K.size * k.body;
  grow(b, K.p[0] - r, K.p[1] - r, K.p[2] - r);
  grow(b, K.p[0] + r, K.p[1] + r, K.p[2] + r);
  for (const a of K.arms ?? []) {
    const x = a.x, t = (a.rad?.[0] ?? 0) + 0.1;
    for (let i = 0; i + 2 < x.length; i += 3) {
      grow(b, x[i] - t, x[i + 1] - t, x[i + 2] - t);
      grow(b, x[i] + t, x[i + 1] + t, x[i + 2] + t);
    }
  }
}

/**
 * The selected object's bounds now: { min:[x,y,z], max:[x,y,z] } or null.
 * voxels: the box of its voxels (owner in [sel, end)), or null; sel, end: its owner range.
 */
export function liveBounds(w, sel, end, voxels = null) {
  const b = empty();
  const mine = (o) => o != null && o >= sel && o < end;
  // a frigate: her whole frame as drawn (hull, masts, yards, sails) where she is now; not the voxels (under
  // way her hull's are stashed, what is left at her berth is not her: FEAT-310), nor her origin
  let ship = false;
  for (const F of w.frigates ?? [])
    if (mine(F.ownerHome ?? F.owner) || mine(F.pr?.owner)) {
      frigateFrame(F, b);
      ship ||= !isEmptyBox(b);
    }
  // (any other object: its voxels where they are)
  if (!ship && !isEmptyBox(voxels)) {
    grow(b, ...voxels.min);
    grow(b, ...voxels.max);
  }
  for (const pr of w.props ?? []) if (pr.type === 'kraken' && mine(pr.owner)) krakenNow(pr, b);
  const P = RULES.person, C = RULES.creature;
  for (const name of LISTS)
    for (const o of w[name] ?? []) {
      if (!Array.isArray(o?.p) && !ArrayBuffer.isView(o?.p)) continue;
      if (!mine(o.owner ?? o.objIndex)) continue;
      const person = name === 'enemies';
      const r = person ? P.radius : (o.radius ?? o.size ?? C.radius), hgt = person ? P.height : (o.height ?? (o.size ?? C.height));
      // (people stand on p; a creature may fly: round it)
      grow(b, o.p[0] - r, o.p[1] - (person ? 0 : r), o.p[2] - r);
      grow(b, o.p[0] + r, o.p[1] + hgt, o.p[2] + r);
    }
  return isEmptyBox(b) ? null : b;
}

/**
 * The camera's place to see a box whole: { target, position, radius, distance }.
 * dir: from the target toward the camera as it is (kept, so the view turns no more than it must);
 * fovDeg: the vertical field of view; aspect: width / height.
 * rules: { margin, minRadius, minElevationDeg, defaultDir } (focus.json's; the library's pictures give their own:
 * src/files/rules/objectThumbs.json, editor/objectThumb.js).
 */
export function frameSphere(box, dir, fovDeg, aspect, rules = FOCUS_RULES) {
  const RULES = { ...FOCUS_RULES, ...rules };
  const c = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
  const R = Math.max(RULES.minRadius, Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2);
  const v = (fovDeg * Math.PI) / 180;
  const hz = 2 * Math.atan(Math.tan(v / 2) * (aspect > 0 ? aspect : 1));
  const half = Math.min(v, hz) / 2;
  const dist = (R / Math.sin(half)) * RULES.margin;
  let [dx, dy, dz] = dir ?? [0, 0, 0];
  let n = Math.hypot(dx, dy, dz);
  if (!(n > 1e-6)) [dx, dy, dz, n] = [...RULES.defaultDir, Math.hypot(...RULES.defaultDir)];
  // (not from straight under it, nor from under the ground when it is buried: lifted to at least the least elevation)
  dx /= n; dy /= n; dz /= n;
  const minUp = Math.sin((RULES.minElevationDeg * Math.PI) / 180);
  if (dy < minUp) {
    const flat = Math.hypot(dx, dz) || 1;
    const k = Math.sqrt(1 - minUp * minUp) / flat;
    dx *= k; dz *= k; dy = minUp;
    if (!(Math.hypot(dx, dz) > 1e-6)) [dx, dz] = [Math.sqrt(1 - minUp * minUp), 0];
  }
  return { target: c, position: [c[0] + dx * dist, c[1] + dy * dist, c[2] + dz * dist], radius: R, distance: dist };
}

/** A direction (any length) turned to the elevation e (degrees) over the level, its way round kept ([1, 0, 0] when it has none). */
export function levelDir(dir, e) {
  const [dx = 0, , dz = 0] = dir ?? [];
  const n = Math.hypot(dx, dz);
  const a = (e * Math.PI) / 180;
  return n > 1e-6 ? [(dx / n) * Math.cos(a), Math.sin(a), (dz / n) * Math.cos(a)] : [Math.cos(a), Math.sin(a), 0];
}
/** The water's murk (fog exp²) that hides share `f` of the light at `d` m: sqrt(−ln(1 − f)) / d. */
export const murkFor = (d, f) => Math.sqrt(-Math.log(1 - f) / d / d);

/**
 * The camera to see a box whole, above the sea or under it: frameSphere's, and when all of the box is under the sea
 * (sea: its level, in the box's frame) the camera under it too, level with its middle (rules.underwater.elevationDeg),
 * at least `below` m under the surface, and murk: the water's fog thin enough to see its far side from there
 * (farFog of the light lost there), else null. → { target, position, radius, distance, under, murk }
 */
export function focusView(box, dir, fovDeg, aspect, { sea = null } = {}, rules = FOCUS_RULES) {
  const U = { ...FOCUS_RULES.underwater, ...rules.underwater };
  const under = Number.isFinite(sea) && box.max[1] < sea;
  if (!under) return { ...frameSphere(box, dir, fovDeg, aspect, rules), under: false, murk: null };
  const f = frameSphere(box, levelDir(dir, U.elevationDeg), fovDeg, aspect, { ...rules, minElevationDeg: U.elevationDeg });
  if (f.position[1] > sea - U.below) f.position[1] = sea - U.below;
  return { ...f, under: true, murk: murkFor(f.distance + f.radius, U.farFog) };
}

/** The middle of a box (null: none). */
/** (FEAT-360) the people (w.enemies) of the selected object (sel .. end: it and what is in it), the editor's 🙂 Face. */
export function peopleOf(w, sel, end) {
  return (w?.enemies ?? []).filter((o) => {
    const k = o?.owner ?? o?.objIndex;
    return Array.isArray(o?.p) && k != null && k >= sel && k < end && !o.gone;
  });
}
export const boxMiddle = (b) => (isEmptyBox(b) ? null : [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2));
