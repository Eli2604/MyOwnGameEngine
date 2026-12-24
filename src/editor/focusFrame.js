/**
 * The editor's ⌖ Focus (FEAT-266): the whole object in the view.
 *
 * liveBounds: where the selected object really is now, not only its voxels at their place: a frigate
 * under way (her voxels stashed at her berth, src/vehicles/ship/frigateWorld.js) where she sails, a kraken
 * (src/sim/kraken.js) its body and every arm's points, under water or out of it, people, animals, dogs,
 * dragons and the other live things a record put in the world (their owner, or objIndex).
 *
 * frameSphere: the camera outside them, at the distance that fits their bounding sphere into the view
 * (the narrower of the vertical and horizontal field), looking at their middle.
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

/** A frigate's stashed voxels (she is under way) carried from her berth's frame into where she is now. */
function frigateNow(w, F, b) {
  const S = F.stash, B = F.berthBody, ship = F.ship;
  if (!S?.idx?.length || !B || !ship?.body || !ship.H) return false;
  const now = ship.body, R0 = B.R, R1 = now.R, h = w.h / 2;
  const step = Math.max(1, Math.ceil(S.idx.length / RULES.maxSamples));
  for (let j = 0; j < S.idx.length; j += step) {
    const [x, y, z] = w.coords(S.idx[j]);
    const c = w.center(x, y, z);
    // (in her frame: Rᵀ·(c − berth), then out again where she is)
    const dx = c[0] - B.X, dy = c[1] - B.Y, dz = c[2] - B.Z;
    const lx = R0[0] * dx + R0[3] * dy + R0[6] * dz, ly = R0[1] * dx + R0[4] * dy + R0[7] * dz, lz = R0[2] * dx + R0[5] * dy + R0[8] * dz;
    const X = now.X + R1[0] * lx + R1[1] * ly + R1[2] * lz;
    const Y = now.Y + R1[3] * lx + R1[4] * ly + R1[5] * lz;
    const Z = now.Z + R1[6] * lx + R1[7] * ly + R1[8] * lz;
    grow(b, X - h, Y - h, Z - h);
    grow(b, X + h, Y + h, Z + h);
  }
  return true;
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
  // a frigate: her whole frame (hull, masts, yards, sails) where she is now; under way her voxels are
  // away from her berth (stashed): those too, carried to where she sails
  for (const F of w.frigates ?? [])
    if (mine(F.ownerHome ?? F.owner) || mine(F.pr?.owner)) {
      frigateFrame(F, b);
      frigateNow(w, F, b);
    }
  // (and its voxels where they are: at her berth what is not stashed, a jetty, her boats)
  if (!isEmptyBox(voxels)) {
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
