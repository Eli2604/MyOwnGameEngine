import { groundTop, surfaceAt } from './groundContact.js';
import { raiseDust } from './groundDust.js';
import { stepOnDust } from './dustLayer.js';
import { lcgOn } from './rng.js';
import { GC, newContactImage, drawContacts, contactMid, contactWidth, texelXZ, effPressure, snowPress, bekkerSink } from './contactImage.js';
import { cropContacts } from './crops.js';

/**
 * The ground's marks and deformation, one field for every scene (PLAN3 DT): what wheels, tracks,
 * feet, hooves, keels and bodies leave on the ground's surface, read by the physics (the rut a
 * wheel runs in, the water standing in it: sim/groundContact.js) and drawn by render/groundMarks.js
 * (relief shading, damp soil in the ruts, loose soil in the berms, crushed grass, prints).
 *
 * 1. The field (w.groundMarks.tiles): over the voxels' top, in tiles of MARK_TILE² cells of
 *    MARK_CELL m (64 × 5 cm: 3.2 m a side), made where something marks the ground and kept with the
 *    world (a plain object of typed arrays: the save, sim/snapshot.js, takes it as it is). Per cell:
 *      dh     height off the ground as it was (Int16, 0.1 mm: − pressed or dug, + a berm of what was pushed aside)
 *      water  water standing in it (Uint16, 0.1 mm: the rain gathered in a rut)
 *      crush  0..255: grass laid flat, ground scuffed, a wet tyre's mark on tarmac
 *      dust   0..255: the thin layer of dust settled on it (sim/groundDust.js)
 *      kind   the ground (MARK_KINDS: soil, mud, sand, grass, ...): how it keeps a mark, its colour
 *      y0     the ground's top there when it was first marked (m)
 * 2. The prints (w.groundMarks.prints): a foot's, a boot's, a hoof's: each its place, turn, side,
 *    sole, depth (by the weight on it and the ground's give: Bekker), heel and toe (by the gait),
 *    scuff (a turn on it, a fight), each drawn with its own sole's shape (sharper than the field).
 * 3. What writes it: stampMark(w, o), the one way anything that moves marks the ground (FEAT-218:
 *    feet, hooves, paws, tyres, tracks, a keel, a body, a slide, a clod's scuff; the surface decides
 *    the mark: snow packed in the snow field, mud and soil rutted, sand printed loose, grass laid
 *    flat, a wet road darkened; counted by kind and by who). Under it:
 *      stampStrip(w, o)        the general press: a capsule from a to b (a wheel's or a track's patch
 *                              over a frame), pressed to a depth with a tread's pattern, dug, the
 *                              displaced soil heaped in berms beside it (more to one side: a pivot turn)
 *      footfall(w, st, p, dir, dist, dt, o)   a walker's feet: a print a stride, left and right
 *      stampBody(w, o)         a body falling or lying on the ground: a shallow dent, grass flattened
 *      addDust(w, x, z, mm)    dust settling (sim/groundDust.js)
 * 4. Weathering (stepMarks, once a second, a slice of the tiles each time): rain gathers in the
 *    ruts and soaks away; rain slowly softens the marks in soil and sand; the wind over ~6 m/s
 *    smooths sand (marks and prints) within minutes; mud prints fill in over half an hour; crushed
 *    grass rises again over hours; a wet tyre's mark on tarmac dries in a minute.
 *
 * Read: rutAt(w, x, z) (m deep, the cell's 3×3 mean), markAt(w, x, z) ({ d, berm, water, kind,
 * crush } or null), marksStats(w).
 */
export const MARK_CELL = 0.05;
export const MARK_TILE = 64;
const N = MARK_TILE * MARK_TILE;
const DH = 1e-4; // m per unit of dh and water
const DH_MIN = -0.45, DH_MAX = 0.2;
export const PRINT_MAX = 4000;
const SPRAY_MAX = 1500;

/** The ground kinds a mark knows (index: tile.kind). */
export const MARK_KINDS = ['', 'soil', 'soilWet', 'mud', 'sand', 'sandWet', 'gravel', 'grass', 'grassWet', 'tephra', 'snow', 'slush', 'asphalt', 'cobbles', 'tiles', 'rock', 'wood', 'metal', 'frozen', 'ice', 'frost', 'other'];
const KIND_ID = Object.fromEntries(MARK_KINDS.map((k, i) => [k, i]));
export const kindId = (k) => KIND_ID[k] ?? KIND_ID.other;
/**
 * How each kind keeps a mark: hold (the tread's detail it keeps, 0..1), loose (how much of what is
 * pressed goes into a berm beside it), wind (sand: the wind smooths it), rain (s of rain at 10 mm/h to
 * soften a mark by 1/e), fill (s for a print to fill in on its own: mud), crush (grass: laid flat).
 */
export const MARK_GROUND = {
  soil: { hold: 0.8, loose: 0.45, rain: 6 * 3600, fill: 0 },
  soilWet: { hold: 1, loose: 0.6, rain: 4 * 3600, fill: 0 },
  mud: { hold: 1, loose: 0.8, rain: 2 * 3600, fill: 1800 },
  sand: { hold: 0.35, loose: 0.9, wind: 1, rain: 3 * 3600, fill: 0 },
  sandWet: { hold: 0.9, loose: 0.6, wind: 0.2, rain: 3 * 3600, fill: 0 },
  gravel: { hold: 0.25, loose: 0.5, rain: 0, fill: 0 },
  grass: { hold: 0.5, loose: 0.3, rain: 0, fill: 0, crush: 1 },
  grassWet: { hold: 0.7, loose: 0.4, rain: 0, fill: 0, crush: 1 },
  tephra: { hold: 0.5, loose: 0.9, wind: 0.6, rain: 3 * 3600, fill: 0 },
  snow: { hold: 1, loose: 0.3, rain: 3600, fill: 0 },
  slush: { hold: 0.4, loose: 0.6, rain: 1200, fill: 600 },
};
const GROUND_OF = MARK_KINDS.map((k) => MARK_GROUND[k] ?? null);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const tkey = (tx, tz) => (tx + 32768) * 65536 + (tz + 32768);

/** The marks of a world (made when first needed): the field's tiles, the prints, the wheels' spray, a boat's wake. */
export function marksOf(w) {
  const M = w.groundMarks;
  if (M?.tiles) return M;
  w.groundMarks = {
    cell: MARK_CELL, tile: MARK_TILE, tiles: new Map(), version: 0, prints: [], printsV: 0,
    spray: [], wake: [], seed: 12345, rainWet: 0, fxT: -1, wear: new Map(), weatherT: 0, weatherK: 0, anyWater: false,
  };
  return w.groundMarks;
}

function newTile(tx, tz) {
  return {
    tx, tz, dh: new Int16Array(N), water: new Uint16Array(N), crush: new Uint8Array(N), dust: new Uint8Array(N), kind: new Uint8Array(N), y0: new Float32Array(N),
    v: 0, t: 0, live: 0,
  };
}

/** The tile holding cell (cx, cz) (made if `make`), or null. */
export function tileAt(M, cx, cz, make = false) {
  const tx = Math.floor(cx / MARK_TILE), tz = Math.floor(cz / MARK_TILE);
  const k = tkey(tx, tz);
  let T = M.tiles.get(k);
  if (!T && make) M.tiles.set(k, (T = newTile(tx, tz)));
  return T ?? null;
}
const cellIdx = (cx, cz) => (cx - Math.floor(cx / MARK_TILE) * MARK_TILE) + MARK_TILE * (cz - Math.floor(cz / MARK_TILE) * MARK_TILE);

/** A cell's record (made if `make`): { T, j }. Reuses `out`. */
function cellRef(M, cx, cz, make, out) {
  const T = tileAt(M, cx, cz, make);
  if (!T) return null;
  out.T = T;
  out.j = cellIdx(cx, cz);
  return out;
}
const REF = { T: null, j: 0 };

/** Rut depth (m below the ground as it was) at (x, z): the mean over its cell and the eight round it (a wheel's width, not one tread block). */
export function rutAt(w, x, z) {
  const M = w.groundMarks;
  if (!M?.tiles?.size) return 0;
  const cx = Math.floor(x / MARK_CELL), cz = Math.floor(z / MARK_CELL);
  let s = 0;
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const r = cellRef(M, cx + dx, cz + dz, false, REF);
      if (r) {
        const v = r.T.dh[r.j];
        if (v < 0) s -= v;
      }
    }
  return (s / 9) * DH;
}

/** The mark at (x, z): { d (m deep), berm (m up), water (m), kind, crush (0..1), dust (mm) }, or null (none there). */
export function markAt(w, x, z) {
  const M = w.groundMarks;
  if (!M?.tiles?.size) return null;
  const r = cellRef(M, Math.floor(x / MARK_CELL), Math.floor(z / MARK_CELL), false, REF);
  if (!r) return null;
  const { T, j } = r;
  const dh = T.dh[j];
  if (!dh && !T.water[j] && !T.crush[j] && !T.dust[j]) return null;
  return { d: Math.max(0, -dh) * DH, berm: Math.max(0, dh) * DH, water: T.water[j] * DH, kind: MARK_KINDS[T.kind[j]], crush: T.crush[j] / 255, dust: T.dust[j] / 510, y0: T.y0[j] };
}

/** Counts over the field: { tiles, cells (marked), deepest (m), highest berm (m), water cells, crushed, prints, stamps (stampMark calls by kind), stampsBy (by who) }. */
export function marksStats(w) {
  const M = w.groundMarks;
  const o = { tiles: 0, cells: 0, deepest: 0, berm: 0, water: 0, crushed: 0, dusted: 0, prints: M?.prints?.length ?? 0, stamps: { ...(M?.stamps ?? {}) }, stampsBy: { ...(M?.stampsBy ?? {}) } };
  if (!M?.tiles) return o;
  for (const T of M.tiles.values()) {
    o.tiles++;
    for (let j = 0; j < N; j++) {
      const d = T.dh[j];
      if (d || T.crush[j]) o.cells++;
      if (-d * DH > o.deepest) o.deepest = -d * DH;
      if (d * DH > o.berm) o.berm = d * DH;
      if (T.water[j]) o.water++;
      if (T.crush[j] > 20) o.crushed++;
      if (T.dust[j]) o.dusted++;
    }
  }
  return o;
}

const rand = lcgOn;

/* ------------------------------------------------------------------ treads */

/**
 * A tread's pattern at (u along the way it rolls, m; v across it, −1..1): −1 (a groove: less
 * pressed) .. +1 (a block or a grouser: pressed deeper). Fixed to the ground as it rolls (u is the
 * world's distance along the way): the imprint of a tyre that grips.
 */
export function treadAt(kind, u, v) {
  const fr = (x) => x - Math.floor(x);
  switch (kind) {
    case 'knobby': {
      // a motocross tyre: square knobs in staggered rows (pitch 10 cm), open between them
      const row = v < 0 ? 0 : 0.5;
      const a = fr(u / 0.1 + row);
      return a < 0.45 && Math.abs(v) < 0.92 ? 1 : -0.6;
    }
    case 'allTerrain': {
      // an off-roader's: chevron blocks, the voids between them running out to the shoulders
      const a = fr(u / 0.12 + Math.abs(v) * 0.45);
      return a < 0.55 ? 0.8 : -0.8;
    }
    case 'grouser': {
      // a tank's track: a bar across each shoe (pitch ~0.18 m), the gaps between the shoes, the
      // end connectors at the edges pressed flatter
      const a = fr(u / 0.18);
      const bar = a < 0.32 ? 1 : a > 0.92 ? -1 : 0.1;
      return Math.abs(v) > 0.86 ? bar * 0.4 - 0.2 : bar;
    }
    case 'road': {
      // a road tyre: ribs along it, four grooves round it, fine sipes across the ribs
      const g = fr((v + 1) * 2.5);
      return g < 0.18 ? -1 : 0.4 + 0.3 * (fr(u / 0.035) < 0.5 ? 1 : -1);
    }
    case 'bicycle':
      return fr(u / 0.04 + (v < 0 ? 0.5 : 0)) < 0.5 ? 0.4 : -0.3;
    case 'lugs': {
      // a boot's chevron lugs (pitch ~3.5 cm), the gaps between them, a gap at the waist
      const a = fr(u / 0.035 + Math.abs(v) * 0.35);
      return Math.abs(v) > 0.94 ? -0.6 : a < 0.55 ? 1 : -0.9;
    }
    case 'blocks': {
      // a shoe's fine blocks
      const a = fr(u / 0.022), b = fr((v + 1) * 3.5);
      return a < 0.5 && b < 0.55 ? 0.8 : -0.7;
    }
    case 'ribs': {
      // ribs across the sole, the grooves between them
      const a = fr(u / 0.03);
      return a < 0.5 ? 0.7 : -1;
    }
    case 'smooth':
      return 0;
    default:
      return 0;
  }
}

/* ------------------------------------------------------------------ the press */

/**
 * Press a strip into the field: the capsule from (ax, az) to (bx, bz), r m either side of its
 * middle. o: {
 *   ax, az, bx, bz, r, y0 (the ground's top), kind (MARK_KINDS name),
 *   press  m: pressed as deep as this (where it is not deeper already) — the sinkage
 *   add    m: deeper by this on each pass (soft ground pushed aside), × frac (the share of the patch rolled)
 *   dig    m: dug out this frame (a spinning wheel; what is dug is thrown: the return)
 *   maxD   m: no deeper than this
 *   tread  the pattern (treadAt) and its amplitude (m, × the kind's hold): tread, amp
 *   fx, fz the way it runs (for the pattern, when it does not move: spinning on the spot)
 *   bumps  braking: the strip's depth rippled along it (braking bumps, growing each lap), 0..1
 *   loose  share of the pressed soil heaped in the berms (default the kind's)
 *   side   +1 / −1: the berm heaped more to that side (the outside of a pivot turn), sideK 0..1
 *   crush  0..1: grass laid flat (or a wet mark on tarmac) under it
 *   bermW  m: the berm's width beside it (default ~0.6 r, at least 6 cm)
 * } → { thrown (m³ dug out), pressed (m³), cells }.
 */
export function stampStrip(w, o) {
  const M = marksOf(w);
  const c = MARK_CELL;
  const { ax, az } = o;
  const bx = o.bx ?? ax, bz = o.bz ?? az;
  const r = Math.max(c * 0.6, o.r);
  const bw = o.bermW ?? Math.max(0.06, r * 0.6);
  const rb = r + bw;
  const sx = bx - ax, sz = bz - az, L2 = sx * sx + sz * sz, L = Math.sqrt(L2);
  let fx = o.fx, fz = o.fz;
  if (L > 1e-4) (fx = sx / L), (fz = sz / L);
  if (!(fx * fx + fz * fz > 0)) (fx = 1), (fz = 0);
  const k = kindId(o.kind);
  const G = GROUND_OF[k];
  const hold = G?.hold ?? 0;
  const loose = o.loose ?? G?.loose ?? 0;
  const amp = o.tread ? (o.amp ?? Math.min(0.012, 0.3 * (o.press ?? 0) + 0.003)) * hold : 0;
  const press = o.press ?? 0, add = o.add ?? 0, dig = o.dig ?? 0;
  const maxD = Math.min(-DH_MIN, o.maxD ?? 0.4);
  const crush = clamp(o.crush ?? 0, 0, 1) * 255;
  const x0 = Math.floor((Math.min(ax, bx) - rb) / c), x1 = Math.floor((Math.max(ax, bx) + rb) / c);
  const z0 = Math.floor((Math.min(az, bz) - rb) / c), z1 = Math.floor((Math.max(az, bz) + rb) / c);
  const area = c * c;
  let pressedV = 0, thrown = 0, cells = 0;
  const berm = (M._berm ??= []);
  berm.length = 0;
  let bwSum = 0;
  const now = w.time ?? 0;
  for (let cz = z0; cz <= z1; cz++)
    for (let cx = x0; cx <= x1; cx++) {
      const px = (cx + 0.5) * c, pz = (cz + 0.5) * c;
      const t = L2 > 1e-12 ? clamp(((px - ax) * sx + (pz - az) * sz) / L2, 0, 1) : 0;
      const qx = px - (ax + sx * t), qz = pz - (az + sz * t);
      const d = Math.hypot(qx, qz);
      if (d > rb) continue;
      const across = (qx * -fz + qz * fx) / r; // −1..1 across it (signed)
      if (d <= r) {
        const ref = cellRef(M, cx, cz, true, REF);
        const { T, j } = ref;
        // the rut's section: flat-bottomed, its shoulders rounded
        const e = d < 0.7 * r ? 1 : Math.cos(((d - 0.7 * r) / (0.3 * r)) * Math.PI * 0.5) ** 0.7;
        const u = px * fx + pz * fz;
        let target = press * e;
        if (amp > 0 && press > 0.001) target += amp * treadAt(o.tread, u, across) * e;
        if (o.bumps) target *= 1 + 0.35 * o.bumps * Math.sin((u / 0.85) * Math.PI * 2);
        const cur = -T.dh[j] * DH;
        let nd = Math.max(cur, target);
        nd += (add * e) * (o.bumps ? 1 + 0.6 * Math.sin((u / 0.85) * Math.PI * 2) : 1);
        nd += dig * e;
        nd = Math.min(nd, maxD);
        if (!T.live) T.y0.fill(o.y0 ?? 0);
        if (T.kind[j] === 0 || nd > cur) T.kind[j] = k;
        if (T.y0[j] === 0 || !T.dh[j]) T.y0[j] = o.y0 ?? T.y0[j];
        if (crush > T.crush[j]) T.crush[j] = crush * e;
        if (nd > cur + 1e-5) {
          const dd = nd - cur;
          T.dh[j] = Math.round(-nd / DH);
          pressedV += dd * area;
          thrown += Math.min(dd, dig * e) * area;
          cells++;
        }
        T.v++;
        T.t = now;
        T.live = 1;
      } else if (loose > 0) {
        // beside it: where the pushed soil goes (more to one side in a turn)
        let wgt = 1 - (d - r) / bw;
        if (o.side) wgt *= 1 + (o.sideK ?? 0.6) * Math.sign(across) * o.side;
        if (wgt > 0) {
          berm.push(cx, cz, wgt);
          bwSum += wgt;
        }
      }
    }
  // the berms: what was pressed (less what was dug out and thrown), heaped beside the strip
  const heap = (pressedV - thrown) * loose * 0.8;
  if (heap > 1e-7 && bwSum > 0) {
    for (let q = 0; q < berm.length; q += 3) {
      const ref = cellRef(M, berm[q], berm[q + 1], true, REF);
      const { T, j } = ref;
      const add2 = (heap * berm[q + 2]) / bwSum / area;
      const nv = Math.min(DH_MAX, T.dh[j] * DH + add2);
      if (!T.live) T.y0.fill(o.y0 ?? 0);
      if (!T.kind[j]) T.kind[j] = k;
      if (!T.dh[j]) T.y0[j] = o.y0 ?? T.y0[j];
      T.dh[j] = Math.round(nv / DH);
      T.v++;
      T.t = now;
      T.live = 1;
    }
  }
  if (cells || heap > 0 || crush > 0) M.version++;
  return { thrown, pressed: pressedV, cells };
}

/** Dust settling at (x, z): mm laid on what is marked there (where the field has a tile: the tracks, the paths). → laid or not. */
export function addDust(w, x, z, mm) {
  const M = w.groundMarks;
  if (!M?.tiles?.size || !(mm > 0)) return false;
  const ref = cellRef(M, Math.floor(x / MARK_CELL), Math.floor(z / MARK_CELL), false, REF);
  if (!ref) return false;
  const { T, j } = ref;
  const nv = Math.min(255, T.dust[j] + mm * 510);
  if ((nv | 0) === T.dust[j]) return true;
  T.dust[j] = nv;
  T.v++;
  return true;
}

/* ------------------------------------------------------------------ feet */

/**
 * Soles: their length, width (m), area on the ground (m²), and how a print of them looks (render/
 * groundMarks.js PRINT_SHAPES: 0 boot, 1 shoe, 2 bare foot, 3 hoof, 4 paw).
 */
export const SOLES = {
  boot: { L: 0.3, W: 0.11, A: 0.026, shape: 0, tread: 'lugs' },
  shoe: { L: 0.27, W: 0.1, A: 0.022, shape: 1, tread: 'blocks' },
  bare: { L: 0.25, W: 0.095, A: 0.016, shape: 2, tread: 'smooth' },
  hoof: { L: 0.14, W: 0.13, A: 0.013, shape: 3, tread: 'smooth' },
  paw: { L: 0.1, W: 0.08, A: 0.005, shape: 4, tread: 'smooth' },
};
/** The tread patterns a print carries (render/groundMarks.js sole reads their index): lugs, blocks, ribs, knobby, smooth. */
export const TREAD_PATTERNS = ['lugs', 'blocks', 'ribs', 'knobby', 'smooth'];
export const treadId = (t) => {
  const i = TREAD_PATTERNS.indexOf(t);
  return i < 0 ? 0 : i;
};

/**
 * Sinkage of a sole pressing p (kPa) into surface S (sim/groundContact.js surfaceAt: Bekker's n, kc,
 * kφ), width b (m): z = (p / (kc/b + kφ))^(1/n), m (a rigid plate's; no deeper than 0.15 m).
 */
export function soleSink(S, pKPa, b) {
  const B = S?.bek;
  if (!B || S.frozen) return 0;
  return Math.min(0.15, Math.pow(pKPa / (B.kc / b + B.kphi), 1 / B.n));
}

/**
 * A walker's feet (each step of a man, the player, an animal): a print left and right a stride
 * apart, pressed by his weight into the ground there. st: his state ({} the first time: the
 * stride, the side, the way he faced); p: his feet (m), dir: the way he went (radians, atan2(dx,
 * dz)), dist: m this step. o: { weight (kg, all of him and what he carries), sole ('boot', 'shoe',
 * 'bare', 'hoof', 'paw'), foot (his footwear's sole spec, ai/agentKit.js footSpecOf: L, W, A, sole,
 * tread, groove), speed (m/s), crawl, fight (0..1: stepping about in a fight), legs (2 or 4),
 * gauge (m between the feet: 0.2), order (four-legged: its feet in turn, 'LH', 'LF', 'RH', 'RF'), along (m from
 * its middle to its fore and hind feet) }. The print's size, grooves and depth come from the sole and
 * his weight; it lands through stampMark (o.by: who). On snow the sole packs the snow field and
 * its print is kept; on hard ground no print. → the print made (or null).
 */
export function footfall(w, st, p, dir, dist, dt, o = {}) {
  if (!w?.mat || !st) return null;
  const sp = o.speed ?? (dt > 0 ? dist / dt : 0);
  // turning: how fast his heading swings (rad/s, smoothed)
  if (st.dir !== undefined && dist > 1e-4) {
    let a = dir - st.dir;
    a -= Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
    st.turn = (st.turn ?? 0) * Math.exp(-dt * 3) + Math.abs(a);
  } else st.turn = (st.turn ?? 0) * Math.exp(-dt * 3);
  if (dist > 1e-4) st.dir = dir;
  st.stride = (st.stride ?? 0) + Math.max(0, dist);
  // (in a fight he shuffles: steps come with little ground covered)
  const fight = o.fight ?? 0;
  if (fight > 0 && dt > 0) st.stride += dt * fight * 0.6;
  const legs = o.legs ?? 2;
  const pace = o.pace ?? (o.crawl ? 0.45 : legs > 2 ? clamp(0.5 + 0.18 * sp, 0.5, 1.6) : clamp(0.55 + 0.22 * sp, 0.62, 1.7));
  if (st.stride < pace) return null;
  st.stride = Math.min(st.stride - pace, pace);
  st.n = (st.n ?? 0) + 1;
  // four-legged with its feet's order (o.order: 'LH', 'LF', 'RH', 'RF') and o.along (m from its middle
  // to a fore or hind foot): each foot in its turn, the fore ones ahead, the hind ones behind (FEAT-278);
  // otherwise left and right in turn under its middle
  const limb = legs > 2 && o.order?.length ? o.order[(st.n - 1) % o.order.length] : null;
  st.side = limb ? (limb[0] === 'L' ? 1 : -1) : -(st.side || -1);
  const along = limb ? (limb[1] === 'F' ? 1 : -1) * (o.along ?? 0) : 0;
  const yaw = st.dir ?? dir;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const gauge = (o.gauge ?? (legs > 2 ? 0.28 : 0.2)) / 2;
  const x = p[0] + c * gauge * st.side + s * along, z = p[2] - s * gauge * st.side + c * along;
  const turn = clamp((st.turn ?? 0) / 1.2 + fight * 0.5, 0, 1);
  const sk = o.foot?.sole ?? o.sole ?? (legs > 2 ? 'hoof' : 'boot');
  return stampMark(w, { ...o, kind: sk === 'hoof' ? 'hoof' : sk === 'paw' ? 'paw' : 'foot', x, z, y: p[1], yaw, side: st.side, turn, speed: sp });
}

/**
 * A hoofed or pawed animal's bare foot from its build: a paw (a pad and its toes) or a hoof (a
 * cloven ring) of its own length and width (m: L along, W across, at size 1: its species' foot,
 * library/models/animal.json) and the pads' area on the ground (A m²: what bears its weight), smooth. size:
 * the individual × its species (length and width × size, its weight × size³). → a foot spec for
 * footfall (o.foot).
 */
export function beastFoot(o = {}) {
  const size = o.size ?? 1;
  const sole = o.sole === 'hoof' ? 'hoof' : 'paw';
  const L = Math.max(0.012, (o.L ?? (sole === 'hoof' ? 0.09 : 0.08)) * size);
  const W = Math.max(0.01, (o.W ?? L * (sole === 'hoof' ? 0.82 : 0.88)) * size);
  const A = Math.max(0.0002, L * W * (sole === 'hoof' ? 0.8 : 0.55));
  return { sole, L, W, A, tread: 'smooth', groove: 0 };
}

/**
 * A beast's steps since its last one (e: its place e.p now, kept here as e.pawAt; its state
 * e._paw): prints on soft ground as it goes, 1 mm to 3 m since then (footfall: each foot a stride
 * apart, left and right by the gauge), with o: foot (beastFoot), weight (kg), legs: 4, gauge,
 * pace. → the print made (or null).
 */
export function trackFeet(w, e, dt, o) {
  const q = e.pawAt ?? e.p;
  // (the way it went taken before its last place is moved on: e.pawAt is that same array; FEAT-278:
  // read after, every print faced north, its gauge east-west whichever way it walked)
  const dx = e.p[0] - q[0], dz = e.p[2] - q[2];
  const d = Math.hypot(dx, dz);
  if (e.pawAt) {
    e.pawAt[0] = e.p[0];
    e.pawAt[1] = e.p[1];
    e.pawAt[2] = e.p[2];
  } else e.pawAt = [e.p[0], e.p[1], e.p[2]];
  if (!(d > 1e-3 && d < 3)) return null;
  return footfall(w, (e._paw ??= {}), e.p, Math.atan2(dx, dz), d, dt, o);
}

/**
 * A hoofed beast's hooves landing since its last step (FEAT-323): each print where its drawn hoof lands, when it lands
 * (downs: sim/hoofGait.js hoofSteps, each { f: when in this step 0..1, side, at: its sole's middle in its figure's
 * frame at size 1 }), its body then between where it was (e.pawAt, kept here) and where it is (e.p), turned by its
 * yaw (e.yaw), × its size (e.size); pressed as footfall presses (o as footfall's: foot, weight, legs, load, traction,
 * by). → the last print made (or null).
 */
export function trackHooves(w, e, dt, downs, o = {}) {
  const q = e.pawAt ?? e.p;
  const q0 = q[0], q1 = q[1], q2 = q[2];
  const dx = e.p[0] - q0, dz = e.p[2] - q2;
  const d = Math.hypot(dx, dz);
  if (e.pawAt) {
    e.pawAt[0] = e.p[0];
    e.pawAt[1] = e.p[1];
    e.pawAt[2] = e.p[2];
  } else e.pawAt = [e.p[0], e.p[1], e.p[2]];
  // turning: how fast its heading swings (rad/s, smoothed: footfall's)
  const st = (e._paw ??= {});
  const dir = Math.atan2(dx, dz);
  if (st.dir !== undefined && d > 1e-4) {
    let a = dir - st.dir;
    a -= Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
    st.turn = (st.turn ?? 0) * Math.exp(-dt * 3) + Math.abs(a);
  } else st.turn = (st.turn ?? 0) * Math.exp(-dt * 3);
  if (d > 1e-4) st.dir = dir;
  if (!w?.mat || !downs?.length || !(d < 3)) return null;
  const sp = o.speed ?? (dt > 0 ? d / dt : 0);
  const turn = clamp((st.turn ?? 0) / 1.2, 0, 1);
  const yaw = e.yaw ?? st.dir ?? dir, c = Math.cos(yaw), s = Math.sin(yaw), size = e.size ?? 1;
  const sk = o.foot?.sole ?? o.sole ?? 'hoof';
  let last = null;
  for (const h of downs) {
    if (!h.at) continue;
    const px = q0 + dx * h.f, py = q1 + (e.p[1] - q1) * h.f, pz = q2 + dz * h.f;
    const x = px + (h.at[0] * c + h.at[2] * s) * size, z = pz + (-h.at[0] * s + h.at[2] * c) * size;
    st.n = (st.n ?? 0) + 1;
    last = stampMark(w, { ...o, legs: 4, kind: sk === 'paw' ? 'paw' : 'hoof', x, z, y: py, yaw, side: h.side, turn, speed: sp, leg: h.id }) ?? last;
  }
  return last;
}

/**
 * One foot pressing the ground at (x, z), its height yRef (m), facing yaw, on the walker's side
 * (side ±1), scuffed by turn (0..1: a turn on it, a fight), at speed sp (m/s), o (foot, weight,
 * crawl, fight, legs, speed, load (N more on it: what he carries, a rider), traction (N: what he
 * pulls or pushes)): the sole drawn as a part into the contact image (FEAT-246: its load over its
 * area, to the heel walking, to the toe running or pushing; a turn on it slides) and the image applied
 * to the surface (applyContactImage: snow packed, soft ground pressed with its berms, grass laid flat);
 * the print kept with the others (its size, tread, grooves and depth from the sole and the image).
 * On hard ground no print. → the print made (or null). (Called through stampMark: foot, hoof, paw.)
 */
export function pressFoot(w, x, z, yRef, yaw, side, turn = 0, sp = 0, o = {}) {
  if (!w?.mat) return null;
  const legs = o.legs ?? 2;
  // (his own footwear: the sole's shape, size, area, tread and grooves; else the named sole)
  const F = o.foot;
  const shapeKey = F?.sole ?? o.sole ?? (legs > 2 ? 'hoof' : 'boot');
  const base = SOLES[shapeKey] ?? SOLES.boot;
  const sole = F
    ? { L: F.L ?? base.L, W: F.W ?? base.W, A: F.A ?? base.A, shape: base.shape, tread: F.tread ?? base.tread, groove: F.groove ?? 0 }
    : { ...base, groove: base.groove ?? 0 };
  const g = groundTop(w, x, z, (yRef ?? 0) + 0.6);
  if (!g) return null;
  const S = surfaceAt(w, g, x, z);
  // (a foot on the settled layer: its print pressed into it, a puff at the feet: sim/dustLayer.js)
  if (w.dustLayer) stepOnDust(w, x, S.y, z, yaw, sp);
  if (S.ice || S.water > 0.03) return null;
  const run = clamp((sp - 2.2) / 2.5, 0, 1);
  const LD = GC.load;
  // the load on the foot: his weight (and what he carries), more at a heel strike, much more running
  const Wt = ((o.weight ?? 85) * 9.81 + (o.load ?? 0)) * (legs > 2 ? 0.5 : 1) * (1 + LD.heelStrike + LD.runPeak * run);
  // (on the area the sole bears with: its own, else its outline's)
  const L = sole.L * (o.crawl ? 1.6 : 1), Wd = sole.W * (o.crawl ? 1.3 : 1);
  const heel = legs > 2 ? 1 : 1 - 0.65 * run;
  const toe = legs > 2 ? 1 : 0.8 + 0.45 * run;
  const M = marksOf(w);
  const sdir = rand(M) < 0.5 ? -1 : 1;
  const a = yaw + sdir * 0.8;
  const c = {
    shape: 'ellipse', x, z, yaw, L, W: Wd, load: Wt * ((L * Wd * Math.PI) / 4 / Math.max(1e-4, sole.A)), traction: o.traction ?? 0,
    // walking the heel strikes first, running the forefoot; pushing or pulling, the toe
    bias: legs > 2 ? 0 : (o.traction ?? 0) > 0 ? LD.toeShift : run > 0 ? run * LD.toeShift : -0.3,
    slip: turn > 0.25 ? turn * 0.6 : 0, vx: Math.sin(a) * turn, vz: Math.cos(a) * turn, kick: run, S, y: S.y, by: o.by,
    // (who and how fast and heavy: what a crop field takes of his way, sim/crops.js)
    who: o.src ?? null, speed: sp, kg: o.weight ?? null,
    print: { shape: sole.shape, L, W: Wd, tread: treadId(sole.tread), groove: clamp((sole.groove ?? 0) * 100, 0, 1.5), side, heel, toe, scuff: turn, sdir, new: true },
  };
  stampContacts(w, [c]);
  return c._print ?? null;
}

/**
 * A walker sliding (downhill, into cover, a body on the ground) dist m this step at p, heading
 * dir: the drag of his body, legs and boots along the ground, a part drawn into the contact image
 * (a capsule from where he was, as wide as his body, his weight over it, sliding at his speed) and
 * applied: pressed and smeared into the field, the soil ploughed up ahead and beside it, grass laid
 * flat, dust raised on dry sand or soil, bits of mud thrown off wet ground; on snow the snow packed and
 * ploughed. o: { weight, foot, speed, from ([x, z] where he was), width }. → { thrown, pressed, cells } or
 * null (ice, water or hard ground: no mark). (Called through stampMark: slide.)
 */
export function slideMark(w, p, dir, dist, dt, o = {}) {
  if (!w?.mat || !(dist > 1e-4)) return null;
  const x = p[0], z = p[2], fx = Math.sin(dir), fz = Math.cos(dir);
  const g = groundTop(w, x, z, (p[1] ?? 0) + 0.6);
  if (!g) return null;
  const S = surfaceAt(w, g, x, z);
  if (S.ice || S.water > 0.03) return null;
  const G = GROUND_OF[kindId(S.kind)];
  if (!S.snow && !S.bek && !G?.crush) return null;
  const foot = o.foot ?? {};
  const width = o.width ?? Math.max(0.16, (foot.W ?? 0.11) * 1.9);
  const ax = o.from ? o.from[0] : x - fx * dist, az = o.from ? o.from[1] : z - fz * dist;
  if (Math.hypot(x - ax, z - az) < 1e-4) return null;
  const sp = o.speed ?? (dt > 0 ? dist / dt : 2);
  const c = { shape: 'capsule', ax, az, bx: x, bz: z, r: width / 2, load: (o.weight ?? 85) * 9.81 * 0.85, slip: sp, vx: fx * sp, vz: fz * sp, S, y: S.y, by: o.by, kg: o.weight ?? null, speed: sp };
  const r = stampContacts(w, [c]);
  if (S.kind === 'mud' || S.kind === 'slush' || S.kind === 'soilWet' || S.kind === 'sandWet') {
    const M = marksOf(w);
    const n = Math.min(4, Math.ceil(sp * dt * 3));
    for (let i = 0; i < n; i++) pushSpray(w, [x, S.y + 0.03, z], [-fx * (0.4 + rand(M)), 0.5 + rand(M) * 0.6, -fz * (0.4 + rand(M))], S.spray ?? [0.35, 0.3, 0.24], { floor: S.y });
  }
  return S.snow ? (r.snow ? { thrown: 0, pressed: r.sank, cells: r.snow, surface: 'snow' } : null) : r.cells || r.crushed ? r : null;
}

/** A body falling or lying on the ground (a thrown man, a fallen one): a part of its length and width in the contact image, its weight × impact on it: a shallow dent, grass flattened, the snow packed. o: { x, z, yaw, len, wid, weight, impact } */
export function stampBody(w, o) {
  const g = groundTop(w, o.x, o.z, (o.y ?? w.ny * w.h) + 0.5);
  if (!g) return null;
  const S = surfaceAt(w, g, o.x, o.z);
  if (S.ice) return null;
  const len = o.len ?? 1.7, wid = o.wid ?? 0.45;
  // (a body bears on about 60 % of its outline)
  const c = { shape: 'ellipse', x: o.x, z: o.z, yaw: o.yaw ?? 0, L: len, W: wid, load: ((o.weight ?? 80) * 9.81 * (o.impact ?? 2.5)) / 0.6 * (Math.PI / 4), S, y: S.y, by: o.by };
  const r = stampContacts(w, [c]);
  if (S.snow) return r.snow ? { thrown: 0, pressed: r.sank, cells: r.snow, surface: 'snow' } : null;
  return r;
}

/* ------------------------------------------------------------------ the contact image applied (FEAT-246) */

const IMG = { I: null };
/** The world's scratch contact image (the ground marks' cell). */
export function contactImageOf() {
  return (IMG.I ??= newContactImage(GC.image.size, MARK_CELL));
}

/**
 * Parts on the ground drawn into the contact image and applied (FEAT-246): each part's surface found
 * (part.S, else under its middle), its load and traction as set (sim/contactImage.js shareLoads for
 * bodies with links), framed round them. o: { image (else the scratch one), at ([x, z] its frame's
 * middle) }. → applyContactImage's result. The same parts go through a crop field where there is one
 * (sim/crops.js cropContacts, FEAT-473: the corn parted, bent and broken by the body each stands for).
 */
export function stampContacts(w, contacts, o = {}) {
  if (w?.crops) cropContacts(w, contacts);
  const I = o.image ?? contactImageOf();
  for (const c of contacts) {
    if (!c || c.S) continue;
    const [mx, mz] = contactMid(c);
    const g = groundTop(w, mx, mz, (c.y ?? w.ny * w.h) + 0.5);
    c.S = g ? surfaceAt(w, g, mx, mz) : null;
  }
  drawContacts(I, contacts, o);
  return applyContactImage(w, I);
}

const SNOWJ = new Map();
const BERM = { w: null, list: null, n: 0 };
/**
 * The contact image applied to the world's ground by each surface's rules (FEAT-246; the numbers:
 * public/library/ground/contact.json `surfaces`):
 *   snow      each snow cell under it packed towards the density its pressure (and traction) gives,
 *             thinner (its mass kept); a sliding part ploughs a share of it ahead
 *   soft      (soil, mud, sand, grass, ash: Bekker) each texel (a field cell) pressed to the sinkage of its
 *             pressure over the part's width (deeper each time only where it presses harder); what is
 *             pressed, × the kind's looseness, heaped round the footprint, more ahead of a sliding part
 *   grass     laid flat by the pressure
 *   wet road  a moving part's mark, dark, drying in a minute
 *   dust      off dry loose ground under a part that slides or kicks off
 *   prints    a part with a print (a sole, a hoof, a paw) leaves it, as deep as it pressed; a part that
 *             stays on it (part.printRec: the print it made) deepens it as it presses harder
 * Hard ground, ice and water take nothing. The image's cell must be the field's (MARK_CELL).
 * → { cells (field cells pressed), pressed (m³), crushed, snow (snow cells packed), sank (m: the most
 * snow taken), prints }. Each part: _d (m pressed under it), _sank (m of snow), _print.
 */
export function applyContactImage(w, I) {
  const out = { cells: 0, pressed: 0, crushed: 0, snow: 0, sank: 0, prints: 0 };
  if (!w?.mat || !I.count) return out;
  const M = marksOf(w);
  const R = GC.surfaces, planted = GC.image.planted;
  const n = I.n, area = I.cell * I.cell, now = w.time ?? 0;
  const C = I.contacts;
  for (const c of C) (c._d = 0), (c._sank = 0), (c._print = null), (c._thrown = 0), (c._heap = 0);
  const wetRoad = (M.rainWet ?? 0) > R.wet.rain;
  SNOWJ.clear();
  if (!BERM.w || BERM.w.length < n * n) (BERM.w = new Float32Array(n * n)), (BERM.list = new Int32Array(n * n));
  BERM.n = 0;
  let heap = 0, bermKind = 0, bermY = 0;
  const xz = [0, 0];
  for (let k = 0; k < I.count; k++) {
    const t = I.list[k];
    const p = I.p[t];
    if (!(p > 0)) continue;
    const c = C[I.part[t] - 1];
    const S = c?.S;
    // (a wheel's rut is pressed under shallow water too: a puddle, a ford)
    if (!S || S.ice || (S.water > 0.03 && !c.strip)) continue;
    const pe = effPressure(p, I.tr[t]);
    texelXZ(I, t, xz);
    const moving = c.rolling || I.slip[t] > planted || (c.kick ?? 0) > 0;
    if (S.snow) {
      // (the snow cells under it: the hardest press on each)
      const F = w.snow;
      const j = F ? F.cell(xz[0], xz[1]) : -1;
      if (j < 0) continue;
      const e = SNOWJ.get(j);
      if (!e) SNOWJ.set(j, { pe, c, t });
      else if (pe > e.pe) (e.pe = pe), (e.c = c), (e.t = t);
      continue;
    }
    const kd = kindId(S.kind);
    const G = GROUND_OF[kd];
    const sp = c.strip;
    const crush = G?.crush ? Math.max(Math.min(1, pe / R.grass.crushPa), sp?.crush ?? 0) : 0;
    const wetMark = !S.bek && wetRoad && moving && (S.kind === 'asphalt' || S.kind === 'cobbles') ? R.wet.mark : 0;
    const soft = S.bek && !S.frozen;
    // (a tyre's or a track's rut: the vehicle's own sinkage, passes and digging, FEAT-258; else Bekker's by the pressure)
    const d = soft && !sp ? bekkerSink(S.bek, pe, contactWidth(c)) : 0;
    if (!(d > 1e-4) && !(soft && sp) && !crush && !wetMark) continue;
    const cx = I.ox + (t % n), cz = I.oz + Math.floor(t / n);
    const { T, j } = cellRef(M, cx, cz, true, REF);
    if (!T.live) T.y0.fill(S.y);
    const cur = -T.dh[j] * DH;
    let nd = Math.min(-DH_MIN, Math.max(cur, d)), dug = 0;
    if (soft && sp) {
      const q = stripDepth(sp, xz[0], xz[1], cur);
      if (q) (nd = Math.min(-DH_MIN, q.nd)), (dug = Math.min(Math.max(0, nd - cur), q.dug));
    }
    if (T.kind[j] === 0 || nd > cur) T.kind[j] = kd;
    if (T.y0[j] === 0 || !T.dh[j]) T.y0[j] = S.y;
    const cr = Math.max(crush, wetMark) * 255;
    if (cr > T.crush[j]) (T.crush[j] = cr), out.crushed++;
    if (nd > cur + 1e-5) {
      T.dh[j] = Math.round(-nd / DH);
      out.pressed += (nd - cur) * area;
      out.cells++;
      c._thrown += dug * area;
      if (sp) {
        // (a rut's berms beside it, as wide as its own, more to the outside of a pivot turn: stripBerms after; what was
        // dug out is thrown, not heaped: the vehicle throws it, sim/groundContact.js)
        c._heap = (c._heap ?? 0) + (nd - cur - dug) * area * (sp.loose ?? G?.loose ?? 0) * R.soft.bermShare;
        c._bk = kd;
      } else {
        heap += (nd - cur) * area * (G?.loose ?? 0.4) * R.soft.bermShare;
        bermKind = kd;
        bermY = S.y;
        // (round it, where the pushed soil goes: more ahead of a sliding part)
        const i = t % n, jj = Math.floor(t / n);
        const sl = I.slip[t] > planted && !c.rolling;
        const vl = Math.hypot(I.vx[t], I.vz[t]) || 1;
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dz) continue;
            const ii = i + dx, kk = jj + dz;
            if (ii < 0 || kk < 0 || ii >= n || kk >= n) continue;
            const q = ii + n * kk;
            if (I.p[q] > 0) continue;
            let wq = 1;
            if (sl) wq += R.soft.plough * Math.max(0, (dx * I.vx[t] + dz * I.vz[t]) / (vl * Math.hypot(dx, dz)));
            if (!BERM.w[q]) BERM.list[BERM.n++] = q;
            BERM.w[q] += wq;
          }
      }
    }
    if (Math.max(d, nd - cur) > c._d) c._d = Math.max(d, nd - cur);
    T.v++;
    T.t = now;
    T.live = 1;
  }
  // the berms: what was pressed, × the ground's looseness, heaped round the footprints
  if (heap > 1e-8 && BERM.n) {
    let sw = 0;
    for (let k = 0; k < BERM.n; k++) sw += BERM.w[BERM.list[k]];
    for (let k = 0; k < BERM.n; k++) {
      const q = BERM.list[k];
      const add = (heap * BERM.w[q]) / sw / area;
      BERM.w[q] = 0;
      const { T, j } = cellRef(M, I.ox + (q % n), I.oz + Math.floor(q / n), true, REF);
      if (!T.live) T.y0.fill(bermY);
      if (!T.kind[j]) T.kind[j] = bermKind;
      if (!T.dh[j]) T.y0[j] = bermY;
      T.dh[j] = Math.round(Math.min(DH_MAX, T.dh[j] * DH + add) / DH);
      T.v++;
      T.t = now;
      T.live = 1;
    }
  } else for (let k = 0; k < BERM.n; k++) BERM.w[BERM.list[k]] = 0;
  // (a rut's berms beside it: FEAT-258)
  for (const c of C) if (c.strip && c._heap > 1e-9) stripBerms(M, c, now);
  if (out.cells || out.crushed) M.version++;
  // the snow: packed (its mass kept) and ploughed ahead by what slides
  if (SNOWJ.size) {
    const F = w.snow;
    let changed = false;
    for (const [j, e] of SNOWJ) {
      const d = F.depth[j];
      const c = e.c;
      if (d <= 0.002) continue;
      if (Math.abs((c.S.snow?.base ?? c.y ?? 0) - F.base[j]) > d + R.snow.reach) continue;
      // (packed by its pressure; the top layer pressed further where a sole, hoof or paw lands: firm snow takes a print too)
      let P = snowPress(d, F.rho[j], e.pe, !!c.print);
      const sp = c.strip;
      if (sp) {
        // (a tyre or a track: no deeper than the vehicle sinks in it; its spin digs it out and throws it, FEAT-258)
        if (P && sp.sink != null) {
          const nd0 = Math.max(P.d, d - sp.sink);
          P = nd0 < d - 1e-6 ? { d: nd0, rho: (d * F.rho[j]) / nd0 } : null;
        }
        const take = Math.min(P?.d ?? d, (sp.dig ?? 0));
        if (take > 1e-6) {
          P = { d: (P?.d ?? d) - take, rho: P?.rho ?? F.rho[j] };
          c._thrown += take * F.sh * F.sh;
        }
      }
      if (!P) continue;
      const target = P.rho;
      let nd = P.d;
      const sl = I.slip[e.t] > planted && !c.rolling;
      if (sl) {
        // (a sliding part pushes some of it ahead of it)
        const vl = Math.hypot(I.vx[e.t], I.vz[e.t]) || 1;
        texelXZ(I, e.t, xz);
        const j2 = F.cell(xz[0] + (I.vx[e.t] / vl) * F.sh, xz[1] + (I.vz[e.t] / vl) * F.sh);
        const take = R.snow.plough * (d - nd);
        if (j2 >= 0 && j2 !== j && F.depth[j2] > 0.002 && !SNOWJ.has(j2)) {
          F.depth[j2] += (take * target) / F.rho[j2];
          nd -= take;
        }
      }
      if (d - nd > c._sank) c._sank = d - nd;
      if (d - nd > out.sank) out.sank = d - nd;
      F.depth[j] = nd;
      F.rho[j] = target;
      out.snow++;
      changed = true;
    }
    if (changed) F.version++;
  }
  // dust off dry loose ground: a part sliding or kicking off; and the prints
  const D = R.dust;
  for (const c of C) {
    const S = c.S;
    if (!S) continue;
    const slip = c.rolling ? 0 : c.slip ?? 0;
    const kick = slip > planted ? slip : 0;
    // (a vehicle raises its own dust and roost: sim/groundContact.js)
    if (!c.strip && (kick > 0 || (c.kick ?? 0) > 0.2) && D.kinds.includes(S.kind) && !(S.wet > D.dryUnder)) {
      const [mx, mz] = contactMid(c);
      const kg = D.kgPerM2 * (c._area ?? 0.03) * (kick + (c.kick ?? 0)) * (S.kind === 'soil' ? D.soil : 1);
      const vl = Math.hypot(c.vx ?? 0, c.vz ?? 0) || 1;
      if (kg > 0) raiseDust(w, [mx, S.y + 0.05, mz], kg, { color: S.spray, v: [(-(c.vx ?? 0) / vl) * 0.5, 0.4, (-(c.vz ?? 0) / vl) * 0.5], r: 0.25 });
    }
    if (c.print) {
      const pr = printOf(w, M, c, S, wetRoad);
      if (pr) (c._print = pr), out.prints++;
    } else if (c.printRec) {
      // (a part still pressing on the print it made as it landed: the print as deep as it is now pressed)
      const pr = c.printRec;
      if (S.snow && c._sank > 0) (pr.d += c._sank), (pr.d0 += c._sank), (pr.y -= c._sank), M.printsV++;
      else if (!S.snow && c._d > pr.d0) (pr.d = Math.max(pr.d, c._d)), (pr.d0 = c._d), M.printsV++;
    }
  }
  return out;
}

/** What a tyre's or a track's rut pressed (c._heap m³) heaped in berms beside it, bermW wide, more to one side in a pivot turn (FEAT-258: stampStrip's berms). */
function stripBerms(M, c, now) {
  const s = c.strip, cell = MARK_CELL;
  const r = s.r, bw = s.bermW, rb = r + bw;
  const sx = s.bx - s.ax, sz = s.bz - s.az, L2 = sx * sx + sz * sz;
  const x0 = Math.floor((Math.min(s.ax, s.bx) - rb) / cell), x1 = Math.floor((Math.max(s.ax, s.bx) + rb) / cell);
  const z0 = Math.floor((Math.min(s.az, s.bz) - rb) / cell), z1 = Math.floor((Math.max(s.az, s.bz) + rb) / cell);
  const berm = (M._berm ??= []);
  berm.length = 0;
  let sw = 0;
  for (let cz = z0; cz <= z1; cz++)
    for (let cx = x0; cx <= x1; cx++) {
      const px = (cx + 0.5) * cell, pz = (cz + 0.5) * cell;
      const t = L2 > 1e-12 ? clamp(((px - s.ax) * sx + (pz - s.az) * sz) / L2, 0, 1) : 0;
      const qx = px - (s.ax + sx * t), qz = pz - (s.az + sz * t);
      const d = Math.hypot(qx, qz);
      if (d <= r || d > rb) continue;
      let wq = 1 - (d - r) / bw;
      if (s.side) wq *= 1 + s.sideK * Math.sign(qx * -s.fz + qz * s.fx) * s.side;
      if (wq > 0) berm.push(cx, cz, wq), (sw += wq);
    }
  if (!(sw > 0)) return;
  const y0 = c.S?.y ?? 0, area = cell * cell;
  for (let q = 0; q < berm.length; q += 3) {
    const { T, j } = cellRef(M, berm[q], berm[q + 1], true, REF);
    if (!T.live) T.y0.fill(y0);
    if (!T.kind[j]) T.kind[j] = c._bk;
    if (!T.dh[j]) T.y0[j] = y0;
    T.dh[j] = Math.round(Math.min(DH_MAX, T.dh[j] * DH + (c._heap * berm[q + 2]) / sw / area) / DH);
    T.v++;
    T.t = now;
    T.live = 1;
  }
  M.version++;
}

/** A part's print (a sole, a hoof, a paw) as deep as the image pressed it, kept with the others; null where it left none. */
function printOf(w, M, c, S, wetRoad) {
  const P = c.print;
  let pr;
  if (S.snow) {
    const sank = c._sank;
    if (!(sank > 0.002)) return null;
    pr = { x: c.x, z: c.z, y: S.snow.base + S.snow.depth - sank, yaw: c.yaw ?? 0, side: P.side ?? 1, shape: P.shape ?? 0, L: P.L ?? c.L, W: P.W ?? c.W, d: sank, d0: sank, heel: 1, toe: 1, scuff: P.scuff ?? 0, sdir: P.sdir ?? 1, kind: 'snow', crush: 0, t: w.time ?? 0, tread: P.tread ?? 0, groove: P.groove ?? 0, wet: 0 };
  } else {
    const d = c._d;
    const crush = GROUND_OF[kindId(S.kind)]?.crush ? 1 : 0;
    const wetTar = !S.bek && wetRoad && S.kind === 'asphalt';
    if (d < 0.0015 && !crush && !wetTar) return null;
    pr = {
      x: c.x, z: c.z, y: S.y, yaw: c.yaw ?? 0, side: P.side ?? 1, shape: P.shape ?? 0, L: P.L ?? c.L, W: P.W ?? c.W,
      d: Math.max(d, crush ? 0.004 : 0), d0: d, heel: P.heel ?? 1, toe: P.toe ?? 1, scuff: P.scuff ?? 0, sdir: P.sdir ?? 1, kind: S.kind, crush, t: w.time ?? 0,
      tread: P.tread ?? 0, groove: P.groove ?? 0,
      wet: wetTar ? 1 : S.kind === 'mud' || S.kind === 'soilWet' || S.kind === 'sandWet' ? 1 : 0,
    };
  }
  if (M.prints.length >= PRINT_MAX) M.prints.shift();
  M.prints.push(pr);
  M.printsV++;
  return pr;
}

/* ------------------------------------------------------------------ the one way to mark the ground (FEAT-218) */

/** What can mark the ground: the kinds stampMark takes (o.kind). */
export const MARK_BY = ['foot', 'hoof', 'paw', 'tyre', 'track', 'skid', 'slide', 'body', 'scuff', 'keel'];

/**
 * The one way anything that moves marks the ground (FEAT-218): people's feet, animals' paws and
 * hooves, wheels, tracks, a keel, a body, a slide, a clod's scuff. The surface under it decides the
 * mark, the same for every mover:
 *   snow      packed (the snow field, sim/snow.js: thinner and denser; a foot's print kept as a print)
 *   mud, soil a rut or a print pressed to its Bekker sinkage, the soil heaped beside it
 *   sand      a print or a rut, loose (wide berms, smoothed by the wind)
 *   grass     laid flat (crushed), pressed where it gives
 *   wet road  a tyre's dark line drying in a minute; dry tarmac, rock, ice, water: nothing
 * o: { kind (MARK_BY), by (who, for the counts: 'person', 'player', 'dog', 'horse', 'car', 'moto',
 * 'tank', ...), src (a print's maker itself: kept on it as pr.who for the trackers, sim/tracking.js), and by kind:
 *   foot, hoof, paw: x, z, y (feet), yaw, side, turn, speed, weight, foot (sole spec), legs, crawl, fight
 *   tyre, track, skid, scuff, keel: ax, az, bx, bz (the patch's run this frame), r (half its width),
 *     surface (surfaceAt's, when the caller has it), y (else), and the press (stampStrip's: press,
 *     add, dig, maxD, tread, amp, fx, fz, bumps, loose, crush, bermW, side, sideK); on snow: sink (m)
 *   slide: x, z, y, yaw, dist, dt, weight, foot, from, speed
 *   body: x, z, y, yaw, len, wid, weight, impact }
 * → what was made (a print, { thrown, pressed, cells }) or null. Counted in w.groundMarks.stamps
 * (by kind) and stampsBy (by who); marksStats(w).stamps.
 */
export function stampMark(w, o) {
  if (!w?.mat || !o) return null;
  const M = marksOf(w);
  const kind = o.kind ?? 'foot';
  const C = (M.stamps ??= {});
  C[kind] = (C[kind] ?? 0) + 1;
  if (o.by) {
    const B = (M.stampsBy ??= {});
    B[o.by] = (B[o.by] ?? 0) + 1;
  }
  switch (kind) {
    case 'foot':
    case 'hoof':
    case 'paw': {
      const pr = pressFoot(w, o.x, o.z, o.y, o.yaw ?? 0, o.side ?? 1, o.turn ?? 0, o.speed ?? 0, o);
      // (whose print it is, o.src: a man, a dog, a beast, 'player'; read by a tracker, sim/tracking.js)
      if (pr && o.src != null) pr.who = o.src;
      return pr;
    }
    case 'slide':
      return slideMark(w, [o.x, o.y, o.z], o.yaw ?? 0, o.dist ?? 0, o.dt ?? 0, o);
    case 'body':
      return stampBody(w, o);
    default:
      return stripMark(w, kind, o);
  }
}

/** The kinds whose marks are drawn into the contact image as parts (FEAT-258): a vehicle's tyres and tracks. */
export const IMAGE_STRIPS = ['tyre', 'skid', 'track'];

/**
 * A wheel's patch over this frame's run, or a track's whole run, as a part of the contact image (FEAT-258): a capsule
 * from a to b, r either side, at its patch's pressure (o.pressure, else public/library/ground/contact.json strips'
 * for its kind) and slip (a skid slides; a tyre or a track rolls), moving along it; its rut's own numbers (the
 * vehicle's sinkage `press` and `sink`, its passes `add`, its spin's `dig`, `maxD`, tread and its amplitude, braking
 * `bumps`, `loose`, a pivot's berm to one `side`, `bermW`, `crush`) kept with it as `strip`, which the surfaces'
 * rules read (applyContactImage). S: the surface under it.
 */
export function stripPart(kind, o, S) {
  const bx = o.bx ?? o.ax, bz = o.bz ?? o.az;
  const V = GC.strips[kind] ?? GC.strips.tyre;
  const sx = bx - o.ax, sz = bz - o.az, L = Math.hypot(sx, sz);
  let fx = o.fx, fz = o.fz;
  if (L > 1e-4) (fx = sx / L), (fz = sz / L);
  if (!(fx * fx + fz * fz > 0)) (fx = 1), (fz = 0);
  const r = Math.max(MARK_CELL * 0.6, o.r ?? 0.1);
  const slip = o.slip ?? V.slip ?? 0;
  return {
    shape: 'capsule', ax: o.ax, az: o.az, bx, bz, r, pressure: o.pressure ?? V.pressure, load: 1, rolling: !(slip > GC.image.planted), slip,
    vx: fx * (o.speed ?? slip), vz: fz * (o.speed ?? slip), S, y: S?.y ?? o.y0 ?? 0, by: o.by, kind,
    strip: { ax: o.ax, az: o.az, bx, bz, r, fx, fz, press: o.press ?? 0, add: o.add ?? 0, dig: o.dig ?? 0, maxD: Math.min(-DH_MIN, o.maxD ?? 0.4), tread: o.tread ?? null, amp: o.amp, bumps: o.bumps ?? 0, loose: o.loose, side: o.side ?? 0, sideK: o.sideK ?? 0.6, bermW: o.bermW ?? Math.max(0.06, r * 0.6), crush: o.crush ?? 0, sink: o.sink },
  };
}

/**
 * The rut a strip part presses at (px, pz), its depth there now cur (m): flat-bottomed with rounded shoulders, its
 * tread's pattern, braking bumps, deeper by its passes and its spin's digging, no deeper than maxD (what stampStrip
 * did, now per texel of the contact image). → { nd (m), e (its section there, 0..1), dug (m), across (−1..1) } or null
 * (outside it).
 */
export function stripDepth(s, px, pz, cur, tread = treadAt) {
  const sx = s.bx - s.ax, sz = s.bz - s.az, L2 = sx * sx + sz * sz;
  const t = L2 > 1e-12 ? clamp(((px - s.ax) * sx + (pz - s.az) * sz) / L2, 0, 1) : 0;
  const qx = px - (s.ax + sx * t), qz = pz - (s.az + sz * t);
  const r = s.r, d = Math.hypot(qx, qz);
  if (d > r) return null;
  const across = (qx * -s.fz + qz * s.fx) / r;
  const e = d < 0.7 * r ? 1 : Math.cos(((d - 0.7 * r) / (0.3 * r)) * Math.PI * 0.5) ** 0.7;
  const u = px * s.fx + pz * s.fz;
  const wave = Math.sin((u / 0.85) * Math.PI * 2);
  const press = s.press ?? 0, amp = s.amp ?? 0;
  let target = press * e;
  if (amp > 0 && press > 0.001 && s.tread) target += amp * tread(s.tread, u, across) * e;
  if (s.bumps) target *= 1 + 0.35 * s.bumps * wave;
  const dug = (s.dig ?? 0) * e;
  const nd = Math.min(Math.max(cur, target) + (s.add ?? 0) * e * (s.bumps ? 1 + 0.6 * wave : 1) + dug, s.maxD ?? 0.4);
  return { nd, e, dug, across };
}

const STRIP_IMG = { I: null };
/** A strip drawn into the contact image and applied (FEAT-258): its rut pressed, the snow packed, grass laid, a wet road marked. */
function stripImage(w, kind, o, S) {
  const c = stripPart(kind, o, S);
  // (the amplitude of the tread as stampStrip set it: × the ground's hold, by the press)
  const G = GROUND_OF[kindId(S.kind)];
  if (c.strip.tread) c.strip.amp = (o.amp ?? Math.min(0.012, 0.3 * (o.press ?? 0) + 0.003)) * (G?.hold ?? 0);
  const I = (STRIP_IMG.I ??= newContactImage(GC.strips.image ?? 128, MARK_CELL));
  const r = stampContacts(w, [c], { image: I });
  if (S.snow) return { thrown: c._thrown ?? 0, pressed: 0, cells: r.snow, surface: 'snow' };
  return r.cells || r.crushed ? { thrown: c._thrown ?? 0, pressed: r.pressed, cells: r.cells, surface: S.kind } : null;
}

/** A strip's mark (a wheel's patch, a track's run, a keel, a scuff) on the surface under it. */
function stripMark(w, kind, o) {
  const bx = o.bx ?? o.ax, bz = o.bz ?? o.az;
  let S = o.surface;
  if (!S) {
    const mx = (o.ax + bx) / 2, mz = (o.az + bz) / 2;
    const g = groundTop(w, mx, mz, (o.y ?? w.ny * w.h) + 0.5);
    if (!g) return null;
    S = surfaceAt(w, g, mx, mz);
  }
  // a vehicle's tyres and tracks: parts of the contact image, as every foot, hoof and wheel is (FEAT-258)
  if (IMAGE_STRIPS.includes(kind)) return S.ice ? null : stripImage(w, kind, o, S);
  if (S.snow) {
    const thrown = packSnowStrip(w, o.ax, o.az, bx, bz, o.r, S.snow.base, o.sink ?? Math.max(0.02, o.press ?? 0), o.dig ?? 0);
    return { thrown, pressed: 0, cells: 0, surface: 'snow' };
  }
  if (S.ice) return null;
  // (soft ground marks under shallow water too: a keel's furrow, a wheel through a puddle)
  if (S.bek && !S.frozen) return { ...stampStrip(w, { ...o, bx, bz, y0: o.y0 ?? S.y, kind: S.kind }), surface: S.kind };
  // hard ground: a wet road takes a tyre's line (darker, drying in a minute); grass is crushed
  const M = marksOf(w);
  const wetRoad = (kind === 'tyre' || kind === 'skid') && (M.rainWet ?? 0) > 0.3 && (S.kind === 'asphalt' || S.kind === 'cobbles');
  if (wetRoad || (o.crush > 0 && GROUND_OF[kindId(S.kind)]?.crush))
    return { ...stampStrip(w, { ax: o.ax, az: o.az, bx, bz, r: o.r, y0: S.y, kind: S.kind, crush: wetRoad ? 0.7 : o.crush }), surface: S.kind };
  return null;
}

/**
 * The snow field (sim/snow.js w.snow) packed under a sole, a hoof, a paw, a body: the ellipse L
 * along yaw, W across, centred on (x, z), at pressure pPa (packed to ~230 + p/80 kg/m³, at most
 * 550; its mass kept: thinner). Sliding, the patch's edge is soft. → the depth (m) taken off the
 * snow at its middle (0: none there, or already as packed).
 */
export function packSnowSole(w, x, z, y, yaw, L, W, pPa, sliding = false) {
  const F = w.snow;
  if (!F) return 0;
  const sh = F.sh, sx = F.sx, sz = F.sz;
  const target = Math.min(550, 230 + pPa / 80);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const a = L * 0.5 + sh * (sliding ? 1 : 0.5), b = W * 0.5 + sh * (sliding ? 1 : 0.5);
  const R = Math.ceil(Math.max(a, b) / sh);
  const cx = Math.floor(x / sh), cz = Math.floor(z / sh);
  let sank = 0;
  for (let dz = -R; dz <= R; dz++)
    for (let dx = -R; dx <= R; dx++) {
      const gx = cx + dx, gz = cz + dz;
      if (gx < 0 || gz < 0 || gx >= sx || gz >= sz) continue;
      const qx = (gx + 0.5) * sh - x, qz = (gz + 0.5) * sh - z;
      const along = qx * fx + qz * fz, across = qx * -fz + qz * fx;
      if ((along / a) ** 2 + (across / b) ** 2 > 1) continue;
      const j = gx + sx * gz;
      const d = F.depth[j];
      if (d <= 0 || F.rho[j] >= target) continue;
      if (Math.abs(y - F.base[j]) > d + 0.35) continue;
      const nd = (d * F.rho[j]) / target;
      if (d - nd > sank) sank = d - nd;
      F.depth[j] = nd;
      F.rho[j] = target;
    }
  if (sank > 0) F.version++;
  return sank;
}

/**
 * The snow under a wheel's or a track's patch packed down over its run this frame, (ax, az) to
 * (bx, bz), r m either side (its mass kept, no denser than ~600 kg/m³), to the tyre's sinkage `sink`
 * (m), and dug out by a spinning wheel (`dig` m). base: the snow's floor there (only the snow on the
 * same ground). → m³ thrown.
 */
export function packSnowStrip(w, ax, az, bx, bz, r0, base, sink, dig = 0) {
  const F = w.snow;
  if (!F) return 0;
  const sh = F.sh;
  const r = r0 + sh * 0.3;
  const sx = bx - ax, sz = bz - az, L2 = sx * sx + sz * sz;
  const x0 = Math.floor((Math.min(ax, bx) - r) / sh), x1 = Math.floor((Math.max(ax, bx) + r) / sh);
  const z0 = Math.floor((Math.min(az, bz) - r) / sh), z1 = Math.floor((Math.max(az, bz) + r) / sh);
  const hy = (w.h ?? 0.2) * 1.1;
  let thrown = 0;
  let changed = false;
  for (let cz = z0; cz <= z1; cz++)
    for (let cx = x0; cx <= x1; cx++) {
      if (cx < 0 || cz < 0 || cx >= F.sx || cz >= F.sz) continue;
      const px = (cx + 0.5) * sh, pz = (cz + 0.5) * sh;
      const t = L2 > 1e-12 ? clamp(((px - ax) * sx + (pz - az) * sz) / L2, 0, 1) : 0;
      if (Math.hypot(px - (ax + sx * t), pz - (az + sz * t)) > r) continue;
      const j = cx + F.sx * cz;
      const d = F.depth[j];
      if (d <= 0.002 || Math.abs(F.base[j] - base) > hy) continue;
      // pressed: to the tyre's sinkage, no denser than packed snow (~550 kg/m³)
      const rho = F.rho[j];
      const zz = Math.min(sink, d * Math.max(0, 1 - rho / 550));
      let nd = d - zz;
      const nr = nd > 0 ? (rho * d) / nd : rho;
      // dug out by the spin
      const take = Math.min(nd, dig);
      if (take > 0) {
        thrown += take * sh * sh;
        nd -= take;
      }
      if (nd < d - 1e-5) {
        F.depth[j] = nd;
        F.rho[j] = Math.min(600, nr);
        changed = true;
      }
    }
  if (changed) F.version++;
  return thrown;
}

/* ------------------------------------------------------------------ the spray list (shared by wheels, feet) */

/** Bits of the ground thrown (wet ground: mud, water) at p with velocity v: drawn as points (render/groundMarks.js). */
export function pushSpray(w, p, v, color, o = {}) {
  const M = marksOf(w);
  if (M.spray.length >= SPRAY_MAX) M.spray.shift();
  M.spray.push({ p: p.slice(), v: v.slice(), age: 0, life: o.life ?? 0.6 + 0.6 * rand(M), floor: o.floor ?? p[1] - 0.3, color, size: o.size ?? 0.035 + 0.04 * rand(M), water: !!o.water });
}

/* ------------------------------------------------------------------ weathering */

/**
 * Once a second (sim/simulation.js; a share of the tiles each time, all within ~8 s): the rain
 * gathers in the ruts and the prints and soaks away, softens the marks; the wind over ~6 m/s smooths
 * sand; mud prints fill; crushed grass rises; a wet tyre's mark on tarmac dries. Prints weather by
 * the same rules. ctx: { rain (mm/h), wind (m/s at 2 m) } (else the simulation's weather).
 */
export function stepMarks(w, dt, sim = null, ctx = {}) {
  const M = w.groundMarks;
  if (!M?.tiles) return;
  // (once a step of the world: called by the simulation and by the vehicles' ground work both)
  if (M.marksT === w.time && w.time !== undefined) return;
  M.marksT = w.time;
  M.weatherT = (M.weatherT ?? 0) + dt;
  if (M.weatherT < 1) return;
  const T0 = M.weatherT;
  M.weatherT = 0;
  const rain = ctx.rain ?? sim?.weather?.rain ?? 0; // mm/h
  const wind = ctx.wind ?? w.sand?.u ?? sim?.weather?.windSpeed ?? 0;
  const windK = Math.max(0, wind - 6) / 6; // (sand moving: ~1/e in a few minutes at 12 m/s)
  // the prints: all of them each tick (they are few)
  const P = M.prints;
  if (P?.length) {
    let k = 0;
    for (const pr of P) {
      const G = MARK_GROUND[pr.kind];
      let f = 1;
      // (a print in snow goes with the snow: melted from under it)
      if (pr.kind === 'snow' && !(w.snow?.depthAt(pr.x, pr.z) > 0.01)) f = 0;
      if (G?.wind && windK > 0) f *= Math.exp(-T0 * windK * G.wind / 240);
      if (G?.rain && rain > 0) f *= Math.exp(-T0 * (rain / 10) / G.rain);
      if (G?.fill) f *= Math.exp(-T0 / G.fill);
      if (pr.crush) pr.crush *= Math.exp(-T0 / 7200);
      if (pr.wet && !G) pr.wet *= Math.exp(-T0 / 60);
      pr.d *= f;
      if (pr.d > 0.0015 || pr.crush > 0.05 || (pr.wet > 0.05 && !G)) P[k++] = pr;
    }
    if (k !== P.length) {
      P.length = k;
      M.printsV++;
    } else if (rain > 0 || windK > 0) M.printsV++;
  }
  if (!M.tiles.size) return;
  // the tiles: a share of them each tick
  const tiles = [...M.tiles.values()];
  const share = Math.max(1, Math.ceil(tiles.length / 8));
  const start = (M.weatherK ?? 0) % tiles.length;
  M.weatherK = start + share;
  const span = T0 * Math.min(8, tiles.length / share);
  // (the rut gathers the rain off ~3 times its own area; it soaks away and dries at ~1 mm/h: in whole 0.1 mm, the rest carried)
  const addM = ((rain / 1000 / 3600) * 3 * span) / DH, loseM = ((1 / 1000 / 3600) * span) / DH;
  let anyWater = false;
  for (let q = 0; q < share; q++) {
    const T = tiles[(start + q) % tiles.length];
    let changed = false, live = 0;
    T.addAcc = (T.addAcc ?? 0) + addM;
    T.loseAcc = (T.loseAcc ?? 0) + loseM;
    const add = Math.floor(T.addAcc), lose = Math.floor(T.loseAcc);
    T.addAcc -= add;
    T.loseAcc -= lose;
    const kinds = T.kind, dh = T.dh, water = T.water, crush = T.crush;
    for (let j = 0; j < N; j++) {
      const v = dh[j];
      if (!v && !water[j] && !crush[j] && !T.dust[j]) continue;
      const G = GROUND_OF[kinds[j]];
      // the rain: water gathered in a hollow (up to its depth), soaking away
      if (v < 0 && (add > 0 || water[j])) {
        const nw = clamp(water[j] + add - lose, 0, -v);
        if (nw !== water[j]) (water[j] = nw), (changed = true);
      } else if (water[j]) (water[j] = 0), (changed = true);
      if (water[j]) anyWater = true;
      // softened: the wind on dry sand, the rain on soil and sand
      let f = 1;
      if (G?.wind && windK > 0) f *= Math.exp(-span * windK * G.wind / 240);
      if (G?.rain && rain > 0) f *= Math.exp(-span * (rain / 10) / G.rain);
      if (f < 1 && v) {
        const nv = Math.trunc(v * f);
        if (nv !== v) (dh[j] = nv), (changed = true);
      }
      // grass rising again; a wet mark on tarmac drying
      if (crush[j]) {
        const tau = G?.crush ? 7200 : 60;
        const nc = Math.floor(crush[j] * Math.exp(-span / tau));
        if (nc !== crush[j]) (crush[j] = nc), (changed = true);
      }
      if (dh[j] || water[j] || crush[j] || T.dust[j]) live++;
    }
    if (changed) {
      T.v++;
      M.version++;
    }
    if (!live) {
      M.tiles.delete(tkey(T.tx, T.tz));
      M.version++;
    }
  }
  M.anyWater = anyWater || (M.anyWater && rain > 0);
}
