import RULES from '../files/rules/crowns.json' with { type: 'json' };
import { emitSound } from '../ai/perception.js';
import { twigSnap } from '../audio/physics.js';

/**
 * A crop field: corn (maize) (FEAT-473, WP-CORNFIELD), the grass's neighbour. Every number: src/files/rules/crowns.json
 * `corn`.
 *
 * Sown by a vegetation setting (models/vegetation.js `corn` stalks a m², in rows at `cornRowAngle`: the ground cover's
 * candidates of type 3, so the Plant brush, a terrain's areas and a vegetation patch all sow it the same way), placed
 * once the scene is built (sim/groundCover.js placeGroundCover → plantCrops: each on the ground's top, on soil, grass or
 * mud), drawn by render/cornField.js (inside the ground cover's renderer, by the same rungs as the grass tufts).
 *
 * w.crops: one field of typed arrays (the save, sim/snapshot.js, takes it as it is, as it takes the ground's marks):
 *   x, y, z     each stalk's foot (m)             h, yaw, hash   its height (m), its leaves' way, its own number (0..1)
 *   lean, dir   how far it is bent (rad from upright) and which way (atan2(dx, dz))
 *   snap, fall  broken: the height it snapped at (m; 0 whole) and how far its top has fallen from upright (rad)
 *   strain      what the passes before have put on it; cur the pass going on now's (a pass: one maker, key, within
 *               break.passGap s of its last touch, t); passes; stamp: the version it last changed at (the renderer's)
 *   grid        the stalks by 1 m cells (cs, ox, oz, gx, gz, start, idx)
 *   cover       the standing stalks by hide.cell cells: how many, their tops' sum and the ground's height (the sight)
 *   version     counts the changes (the renderer redraws what changed); broken: how many are broken
 *
 * Going through it (cropContacts, from the one contact image: sim/groundMarks.js stampContacts, so a man's boots, a
 * horse's hooves, a dog's paws, a car's tyres and a tank's tracks, a body falling, a cart's wheels all reach it the
 * same way): each part on the ground stands for its maker's body (its class: classes, by its `by` or an animal's
 * weight): a foot's print for the stride behind it, a wheel's patch for itself, widened to the class's r. The stalks
 * in its way take push × their share × the speed's (pushCrop); where that adds up to break.at they snap and fall the
 * way it went, parted outwards; short of it they bend. A broken stalk stays broken (no springing back); another pass
 * lays it flatter and lower. So a man leaves a narrow trail, a horse a wider one, a car or a tank a swath, and the
 * edges of a path used again and again give way too.
 *
 * Read: cropAround(w, p, r) (the walker's slow and his bend: sim/undergrowth.js brushThrough), cropSight(w, a, b) (what
 * the field leaves of a line of sight: ai/perception.js), cropAt(w, i).
 */
export const CORN = RULES.corn;
const B = CORN.break;
const GRID = 1;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (x) => x - Math.floor(x);

/** The field's grid of the stalks (by 1 m cells) and its cover cells (the standing ones, for the sight). */
function index(C) {
  const n = C.n;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, C.x[i]);
    z0 = Math.min(z0, C.z[i]);
    x1 = Math.max(x1, C.x[i]);
    z1 = Math.max(z1, C.z[i]);
  }
  const ox = Math.floor(x0) - 1, oz = Math.floor(z0) - 1;
  const gx = Math.ceil(x1 - ox) + 2, gz = Math.ceil(z1 - oz) + 2;
  const start = new Int32Array(gx * gz + 1), idx = new Int32Array(n);
  const cellOf = (i) => Math.floor((C.x[i] - ox) / GRID) + gx * Math.floor((C.z[i] - oz) / GRID);
  for (let i = 0; i < n; i++) start[cellOf(i) + 1]++;
  for (let c = 0; c < gx * gz; c++) start[c + 1] += start[c];
  const fill = start.slice(0, gx * gz);
  for (let i = 0; i < n; i++) idx[fill[cellOf(i)]++] = i;
  C.grid = { cs: GRID, ox, oz, gx, gz, start, idx };
  const hs = CORN.hide.cell;
  const hx = Math.ceil((gx * GRID) / hs), hz = Math.ceil((gz * GRID) / hs);
  C.cover = { cs: hs, ox, oz, gx: hx, gz: hz, count: new Uint16Array(hx * hz), sum: new Float32Array(hx * hz), base: new Float32Array(hx * hz).fill(1e9) };
  for (let i = 0; i < n; i++) {
    const c = coverCell(C, C.x[i], C.z[i]);
    if (c < 0) continue;
    C.cover.base[c] = Math.min(C.cover.base[c], C.y[i]);
    if (C.snap[i] > 0) continue;
    C.cover.count[c]++;
    C.cover.sum[c] += C.y[i] + C.h[i];
  }
}

function coverCell(C, x, z) {
  const V = C.cover;
  const cx = Math.floor((x - V.ox) / V.cs), cz = Math.floor((z - V.oz) / V.cs);
  return cx < 0 || cz < 0 || cx >= V.gx || cz >= V.gz ? -1 : cx + V.gx * cz;
}

/**
 * The field from the stalks placed (sim/groundCover.js): [{ x, y, z, yaw, seed }]. Each its height from its seed
 * (CORN.height), a slight lean of its own. → w.crops (or null: none).
 */
export function plantCrops(w, list) {
  if (!list?.length) return null;
  const n = Math.min(list.length, CORN.max * 4);
  const F = () => new Float32Array(n);
  const C = { kind: 'corn', n, x: F(), y: F(), z: F(), h: F(), yaw: F(), hash: F(), lean: F(), dir: F(), snap: F(), fall: F(), strain: F(), cur: F(), t: F().fill(-1e9), key: new Int32Array(n), passes: new Uint8Array(n), stamp: new Uint32Array(n), version: 1, broken: 0, grid: null, cover: null };
  const [h0, h1] = CORN.height;
  for (let i = 0; i < n; i++) {
    const s = list[i];
    const u = frac(Math.sin((s.seed + 1) * 12.9898) * 43758.5453);
    C.x[i] = s.x;
    C.y[i] = s.y;
    C.z[i] = s.z;
    C.hash[i] = u;
    C.h[i] = h0 + (h1 - h0) * frac(u * 7.31 + 0.13);
    C.yaw[i] = s.yaw ?? u * Math.PI * 2;
    C.lean[i] = CORN.lean * frac(u * 3.71);
    C.dir[i] = frac(u * 5.13) * Math.PI * 2;
  }
  index(C);
  w.crops = C;
  return C;
}

/** Every stalk within r m of the segment a-b's box (by the grid): fn(i). */
function eachNear(C, ax, az, bx, bz, r, fn) {
  const G = C.grid;
  const cx0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - G.ox) / G.cs)), cx1 = Math.min(G.gx - 1, Math.floor((Math.max(ax, bx) + r - G.ox) / G.cs));
  const cz0 = Math.max(0, Math.floor((Math.min(az, bz) - r - G.oz) / G.cs)), cz1 = Math.min(G.gz - 1, Math.floor((Math.max(az, bz) + r - G.oz) / G.cs));
  for (let cz = cz0; cz <= cz1; cz++)
    for (let cx = cx0; cx <= cx1; cx++) {
      const c = cx + G.gx * cz;
      for (let k = G.start[c]; k < G.start[c + 1]; k++) fn(G.idx[k]);
    }
}

// (a maker's key for its passes: an object by its own number, a name by its hash)
const KEYS = new WeakMap();
let nextKey = 1;
function keyOf(who) {
  if (who == null) return 0;
  if (typeof who === 'object') {
    let k = KEYS.get(who);
    if (!k) KEYS.set(who, (k = nextKey++ & 0x3fffffff));
    return k;
  }
  let h = 2166136261;
  const s = String(who);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 2) | 0x40000000;
}

/**
 * A maker's class (CORN.classes) by the contact's maker: its `by` (byClass), a wheel's or track's patch a vehicle, an
 * animal by its weight (kg): a beast scaled by it, a small one. → { r, push, stride, snap }.
 */
export function cropClass(by, kg = null, strip = false) {
  const K = CORN.classes;
  const named = CORN.byClass[by];
  if (named) return K[named];
  if (strip) return K.vehicle;
  if (Number.isFinite(kg) && kg > 0) {
    if (kg < CORN.smallKg) return K.small;
    const q = kg / K.beast.kg;
    return { ...K.beast, r: K.beast.r * Math.cbrt(q), push: K.beast.push * Math.sqrt(q), stride: K.beast.stride * Math.cbrt(q) };
  }
  return K.object;
}

/** The speed's share of a pass's push (√ of the pace over a walk's, past easing through; null: as a walk). */
export const speedShare = (sp) => (sp == null ? 1 : Math.sqrt(clamp((sp - B.ease) / (B.walk - B.ease), 0, B.speedMax)));

/** How far a stalk's top of length L broken at snap m may fall from upright: till its tip lies on the ground. */
const maxFall = (snap, L) => Math.acos(clamp(-(snap - 0.03) / Math.max(0.05, L), -1, 1));

/**
 * One pass's push on the stalks along a-b (m), r m either side in full (CORN.margin more, less and less). o: { push,
 * snap ([lowest, highest] m), speed (m/s; null: a walk's), key (the maker's: keyOf), dir (its way, rad, when a = b) }.
 * → { touched, bent, broke, flattened, at: [the broken stalks' places] }.
 */
export function pushCrop(w, ax, az, bx, bz, r, o = {}) {
  const C = w?.crops;
  const out = { touched: 0, bent: 0, broke: 0, flattened: 0, at: [] };
  if (!C?.n || !C.grid) return out;
  const R = r + CORN.margin;
  const sx = bx - ax, sz = bz - az, L2 = sx * sx + sz * sz;
  const td = L2 > 1e-8 ? Math.atan2(sx, sz) : o.dir ?? 0;
  const sK = speedShare(o.speed);
  const push = (o.push ?? CORN.classes.person.push) * sK;
  if (!(push > 1e-4)) return out;
  const snapR = o.snap ?? CORN.classes.person.snap;
  const now = w.time ?? 0, k = o.key ?? 0;
  let changed = false;
  eachNear(C, ax, az, bx, bz, R, (i) => {
    const px = C.x[i] - ax, pz = C.z[i] - az;
    const t = L2 > 1e-8 ? clamp((px * sx + pz * sz) / L2, 0, 1) : 0;
    const qx = px - sx * t, qz = pz - sz * t;
    const d = Math.hypot(qx, qz);
    if (d > R) return;
    const share = d <= r ? 1 : 1 - (d - r) / CORN.margin;
    const dP = push * share;
    if (!(dP > 1e-3)) return;
    out.touched++;
    const same = C.key[i] === k && now - C.t[i] < B.passGap;
    if (same) C.cur[i] = Math.max(C.cur[i], dP);
    else {
      C.strain[i] += C.cur[i];
      C.cur[i] = dP;
      if (C.passes[i] < 255) C.passes[i]++;
    }
    C.key[i] = k;
    C.t[i] = now;
    const e = C.strain[i] + C.cur[i];
    // (parted outwards: the side of the way it is on)
    const side = L2 > 1e-8 ? Math.sign(sx * pz - sz * px) || 1 : C.hash[i] < 0.5 ? -1 : 1;
    const part = -side * B.part * Math.min(1, d / Math.max(0.05, r));
    const H = C.h[i];
    if (C.snap[i] > 0) {
      // broken already: another pass lays it flatter and breaks it lower
      if (same) return;
      C.snap[i] = Math.max(B.minSnap, C.snap[i] * B.flattenSnap);
      C.fall[i] = Math.min(maxFall(C.snap[i], H - C.snap[i]), C.fall[i] + B.flattenFall);
      C.stamp[i] = C.version + 1;
      out.flattened++;
      changed = true;
    } else if (e >= B.at) {
      // it breaks: snapped at the class's height, its top fallen the way the maker went
      const u = frac(C.hash[i] * 97.31 + C.passes[i] * 0.618);
      const sn = Math.min(H - 0.3, snapR[0] + (snapR[1] - snapR[0]) * u);
      C.snap[i] = Math.max(B.minSnap, sn);
      C.dir[i] = td + part + (frac(u * 13.7) - 0.5) * 2 * B.scatter;
      C.fall[i] = Math.min(maxFall(C.snap[i], H - C.snap[i]), B.fall[0] + (B.fall[1] - B.fall[0]) * clamp((e - B.at) / B.at, 0, 1));
      C.lean[i] = 0;
      C.stamp[i] = C.version + 1;
      C.broken++;
      out.broke++;
      if (out.at.length < 8) out.at.push([C.x[i], C.y[i] + C.snap[i], C.z[i]]);
      const c = coverCell(C, C.x[i], C.z[i]);
      if (c >= 0 && C.cover.count[c] > 0) {
        C.cover.count[c]--;
        C.cover.sum[c] = C.cover.count[c] ? Math.max(0, C.cover.sum[c] - (C.y[i] + H)) : 0;
      }
      changed = true;
    } else {
      // bent aside: a share of it stays
      const lean = Math.min(B.leanMax, (e / B.at) * B.leanMax * B.leanKeep);
      if (lean > C.lean[i] + 0.01) {
        C.lean[i] = lean;
        C.dir[i] = td + part * 2;
        C.stamp[i] = C.version + 1;
        out.bent++;
        changed = true;
      }
    }
  });
  if (changed) C.version++;
  return out;
}

/**
 * The parts of one contact image going through the field (sim/groundMarks.js stampContacts: every foot, hoof, paw,
 * wheel, track, slide, body): each its maker's way, by its class, pushed through the stalks (pushCrop); the snaps heard
 * (twigSnap: the world's noises, ai/perception.js, and w.plantEvents for the listener's ears). → the stalks broken.
 */
export function cropContacts(w, contacts) {
  const C = w?.crops;
  if (!C?.n || !contacts?.length) return 0;
  let broke = 0;
  const at = [];
  let loud = 0;
  for (const c of contacts) {
    if (!c) continue;
    const K = cropClass(c.by, c.kg ?? null, !!c.strip);
    let ax, az, bx, bz, r;
    if (c.shape === 'capsule') {
      ax = c.ax;
      az = c.az;
      bx = c.bx ?? c.ax;
      bz = c.bz ?? c.az;
      r = Math.max(c.r ?? 0, K.r);
    } else {
      const yaw = c.yaw ?? 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
      if (c.print && K.stride > 0) {
        // a print: its maker's body over the stride behind it
        bx = c.x;
        bz = c.z;
        ax = c.x - fx * K.stride;
        az = c.z - fz * K.stride;
        r = K.r;
      } else {
        // a body, a crate, a wheel's ellipse: its own outline
        const hl = (c.L ?? 0.3) / 2;
        ax = c.x - fx * hl;
        az = c.z - fz * hl;
        bx = c.x + fx * hl;
        bz = c.z + fz * hl;
        r = Math.max((c.W ?? 0.3) / 2, c.print ? K.r : 0);
      }
    }
    if (!Number.isFinite(ax + az + bx + bz)) continue;
    // (the box of the field: past it, nothing)
    const G = C.grid;
    if (Math.max(ax, bx) + r < G.ox || Math.min(ax, bx) - r > G.ox + G.gx * G.cs || Math.max(az, bz) + r < G.oz || Math.min(az, bz) - r > G.oz + G.gz * G.cs) continue;
    const sp = c.speed ?? (c.strip ? null : Math.hypot(c.vx ?? 0, c.vz ?? 0) || null);
    const res = pushCrop(w, ax, az, bx, bz, r, { push: K.push, snap: K.snap, speed: sp, key: keyOf(c.who ?? c.by), dir: c.yaw });
    if (res.broke) {
      broke += res.broke;
      at.push(...res.at);
      loud = Math.max(loud, sp ?? B.walk);
    }
  }
  if (broke) {
    const S = CORN.sound;
    const snap = twigSnap({ d: S.snapD, speed: loud, moist: S.moist });
    const n = Math.min(S.snapsMax, at.length);
    for (let k = 0; k < n; k++) {
      const pos = at[k];
      emitSound(w, { pos, loudness_dB: snap.dB, kind: 'snap', source: contacts[0]?.who ?? null });
      (w.plantEvents ??= []).push({ ...snap, kind: 'snap', pos, time: w.time ?? 0, crop: 'corn' });
    }
  }
  return broke;
}

/** The stalks within r m of p (its feet): { standing, broken }. */
export function cropAround(w, p, r = CORN.slow.r) {
  const C = w?.crops;
  const out = { standing: 0, broken: 0 };
  if (!C?.n || !C.grid) return out;
  const r2 = r * r;
  eachNear(C, p[0], p[2], p[0], p[2], r, (i) => {
    const dx = C.x[i] - p[0], dz = C.z[i] - p[2];
    if (dx * dx + dz * dz > r2) return;
    // (only what reaches his body: not a stalk standing on a ledge far below or above his feet)
    if (Math.abs(C.y[i] - p[1]) > 1.5) return;
    if (C.snap[i] > 0) out.broken++;
    else out.standing++;
  });
  return out;
}

/** A walker's pace × this among the stalks a (cropAround). */
export const cropSlow = (a) => Math.max(CORN.slow.min, 1 - CORN.slow.perStalk * (a?.standing ?? 0));

/**
 * What the field leaves of a line of sight from a to b (0..1): e^−τ, τ the standing stalks a m² below their tops along
 * it × hide.perStalk × each step's length (the ends' own places skipped).
 */
export function cropSight(w, a, b) {
  const C = w?.crops;
  if (!C?.n || !C.cover) return 1;
  const H = CORN.hide, V = C.cover;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const L = Math.hypot(dx, dy, dz);
  const span = L - 2 * H.skip;
  if (!(span > 0)) return 1;
  // (a line wholly off the field's box: nothing)
  const x0 = V.ox, z0 = V.oz, x1 = V.ox + V.gx * V.cs, z1 = V.oz + V.gz * V.cs;
  if (Math.max(a[0], b[0]) < x0 || Math.min(a[0], b[0]) > x1 || Math.max(a[2], b[2]) < z0 || Math.min(a[2], b[2]) > z1) return 1;
  const n = Math.max(1, Math.ceil(span / H.step));
  const st = span / n, per = H.perStalk / (V.cs * V.cs);
  let tau = 0;
  for (let k = 0; k < n; k++) {
    const t = (H.skip + (k + 0.5) * st) / L;
    const x = a[0] + dx * t, y = a[1] + dy * t, z = a[2] + dz * t;
    const c = coverCell(C, x, z);
    if (c < 0) continue;
    const cnt = V.count[c];
    if (!cnt) continue;
    if (y > V.sum[c] / cnt || y < V.base[c] - 0.2) continue;
    tau += per * cnt * st;
    if (tau > H.maxTau) break;
  }
  return Math.exp(-tau);
}

/** Stalk i as it is: { p, h, yaw, lean, dir, snap, fall, broken, passes, strain }. */
export function cropAt(w, i) {
  const C = w?.crops;
  if (!C || !(i >= 0 && i < C.n)) return null;
  return { p: [C.x[i], C.y[i], C.z[i]], h: C.h[i], yaw: C.yaw[i], lean: C.lean[i], dir: C.dir[i], snap: C.snap[i], fall: C.fall[i], broken: C.snap[i] > 0, passes: C.passes[i], strain: C.strain[i] + C.cur[i] };
}
