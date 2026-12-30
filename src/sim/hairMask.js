/**
 * Hair growth zones (FEAT-417, WP-HAIRZONE1: stage 1 of docs/plans/history/hair-growth-brushes.md): where a hair system grows,
 * painted, and what grows there. Pure JS (no three.js, no DOM): the groom keeps the zones (sim/groom.js normalizeGroom:
 * `groom.zones`), the assistant paints them (editor/assistantAuthoring.js paintHair, setHairZone), the generators read
 * them from stage 2 on (the beard's cards, the scalp's strands, the brows, the body hair's chart texture).
 *
 * **A zone** is one hair system: { base (the generator: scalp, beard, brows, body), label, mask (its painted grid,
 * encoded), h (its cell when not its frame's), len, dens, clump, curl, lie, thick, rootDark, turn, root, tip (#rrggbb),
 * flow (beard | comb), preset (the preset it was made from) }. A **built-in** zone (scalp, brows, beard: their fields in
 * groom.regions, the zone only adds its mask; body, arms, chest, armpits, legs, back, hands: the body hair's) keeps its
 * formula as the default and its mask is the brush's delta: grow(p) = clamp(default(p) + mask(p), 0, 1). Nothing
 * painted: the default exactly (`zoneGrow`, `growFn` return it untouched). A zone of the user's own (a goatee,
 * sideburns…) has no default (0).
 *
 * **The mask** (`HairMask`): a sparse grid of signed bytes (−127..127 → −1..1) in its zone's frame (src/files/rules/
 * hairMask.json frames): head (head-local rest m, 3 mm cells), bind (the bind pose, 8 mm), object (the object's own,
 * its groom's cell). Strokes as data (`{ pts, n, r, strength, falloff, op: grow | shave | erase, depth, tube }`): each
 * cell takes the most any dab of the stroke gives it (a stroke does not build up over itself), grow adds, shave takes
 * away, erase goes back towards the default; mirrored by the frame's x (or y, z); undo and redo by stroke. Sampled
 * trilinear. Saved as base64 of runs (a version byte, then per run of equal values on consecutive keys: the gap, the
 * run's length, the value): a goatee ~1–2 kB, a shaved chest ~3 kB.
 *
 * **Presets** (hairMask.json presets): named areas made into a mask the same way as a stroke (goatee, chinstrap,
 * sideburns, a receding hairline, chest, armpits, arms…); `paintZone(groom, zone, strokes)` and `setZone(groom, zone,
 * spec)` are the pure operations the tools and the panel use (a new groom out, the old one untouched).
 *
 * **WP-FURBRUSH** (the user's answers 657, 693, 698, 700; 2026-12-30): a creature's zones (a dog's, a horse's, the dog head
 * object's: `normalizeZones(Z, { creature: true })`) are its coat's, in its rest frame (frame coat): the built-in `coat` (the
 * coat as its kind has it is the default, 1 everywhere: a shave takes it away, a grow puts it back) and zones of its own of base
 * coat (a longer ruff, a clipped patch of another colour); sim/coatZones.js applies them. The built-in scalp, brows and beard
 * keep a thickness and a root darkness of their own (`builtInLook`; zoneFields reads them). An object's zone keeps the pieces
 * its brush was on (`pieces`): it grows on those alone.
 */
import RULES from '../files/rules/hairMask.json' with { type: 'json' };
import HAIR_RULES from '../files/rules/hairStyles.json' with { type: 'json' };

export const HAIR_MASK = RULES;
/** The bases a man's or an object's zone can use (a creature's coat base is not one of them). */
export const ZONE_BASES = Object.keys(RULES.bases).filter((b) => !RULES.bases[b].creature);
export const BUILT_IN_ZONES = Object.keys(RULES.builtIn);
/** (WP-FURBRUSH, the user's 657) A creature's zones: its built-in one (coat) and the base of its own (coat), in its rest frame (coat). */
export const CREATURE_BUILT_IN = RULES.creature.builtIn;
export const CREATURE_ZONE_BASES = Object.keys(RULES.bases).filter((b) => RULES.bases[b].creature);
/** (WP-FURBRUSH, the user's 693, 698) What a built-in scalp, brows or beard zone keeps of its own (thickness, root darkness). */
export const BUILT_IN_LOOK = RULES.builtInLook;
/** The built-in a zone's name is (a man's or an object's; a creature's with creature): its base, or undefined. */
export const builtInOf = (name, creature = false) => (creature ? RULES.creature.builtIn[name] : RULES.builtIn[name]);
export const ZONE_PROPS = ['len', 'dens', 'clump', 'curl', 'lie', 'thick', 'rootDark', 'turn'];
export const ZONE_OPS = ['grow', 'shave', 'erase'];
/** The brushes' falloffs (sim/groom.js GROOM_FALLOFFS is this table). x: the distance over the radius, 0..1. */
export const FALLOFFS = {
  smooth: (x) => (1 - x * x) ** 2,
  linear: (x) => 1 - x,
  sharp: (x) => (1 - x) ** 3,
  constant: (x) => (x < 0.85 ? 1 : (1 - x) / 0.15),
};

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const hexRe = /^#?([0-9a-f]{6})$/i;
const nameRe = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const isV3 = (v) => Array.isArray(v) && v.length >= 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
const AXIS = { x: 0, y: 1, z: 2 };
const flip = (v, a) => (v ? v.map((x, i) => (i === a ? -x : x)) : v);

/* ---------- the grid's keys (as sim/groom.js: within 2^51, exact as a number) ---------- */
const OFF = 1 << 16;
const SPAN = 1 << 17;
const keyOf = (i, j, k) => (i + OFF) + (j + OFF) * SPAN + (k + OFF) * SPAN * SPAN;
const unkey = (key) => {
  const i = (key % SPAN) - OFF;
  const r = Math.floor(key / SPAN);
  return [i, (r % SPAN) - OFF, Math.floor(r / SPAN) - OFF];
};
const q8 = (x) => (x > 127 ? 127 : x < -127 ? -127 : Math.round(x));

/** A frame's cell (m): the zone's own h, else the frame's (hairMask.json frames). */
export const frameCell = (frame, h = null) => (Number.isFinite(h) && h > 0 ? h : RULES.frames[frame]?.cell ?? RULES.frames.head.cell);

export class HairMask {
  /** h: the grid's cell (m); frame: head | bind | object (its mirror's axis and the dabs' default normal). */
  constructor(h = RULES.frames.head.cell, frame = 'head') {
    this.h = h;
    this.frame = frame;
    this.cells = new Map(); // key → −127..127 (never 0)
    this.undos = [];
    this.redos = [];
    this.cur = null;
    this.ver = 0;
  }
  get size() {
    return this.cells.size;
  }
  get empty() {
    return this.cells.size === 0;
  }
  /** The value at a cell (−1..1). */
  cellAt(i, j, k) {
    return (this.cells.get(keyOf(i, j, k)) ?? 0) / 127;
  }
  /** A stroke begins: op grow | shave | erase, its strength 0..1 (undo takes it back whole). */
  begin(op = 'grow', strength = RULES.brush.strength[2]) {
    this.cur = { op: ZONE_OPS.includes(op) ? op : 'grow', s: clamp(strength), prev: new Map(), w: new Map() };
  }
  /**
   * A dab of the open stroke: { p, n (the surface's normal: a disc ±depth thick; none: a ball), r, falloff, depth (m),
   * tube: [inner, outer] with p2 (a shell round the segment p..p2: a limb) }. Each cell takes the most this stroke gives
   * it. Returns the cells it reached.
   */
  dab(D) {
    if (!this.cur) this.begin();
    const h = this.h, r = Math.max(D.r ?? RULES.brush.radius[this.frame] ?? 0.01, h * 0.5);
    const fall = FALLOFFS[D.falloff] ?? FALLOFFS.smooth;
    const p = D.p, n = isV3(D.n) ? unit(D.n) : null, depth = D.depth ?? h * RULES.brush.depth;
    const tube = Array.isArray(D.tube) && isV3(D.p2) ? D.tube : null;
    const lo = tube ? [Math.min(p[0], D.p2[0]), Math.min(p[1], D.p2[1]), Math.min(p[2], D.p2[2])] : p;
    const hi = tube ? [Math.max(p[0], D.p2[0]), Math.max(p[1], D.p2[1]), Math.max(p[2], D.p2[2])] : p;
    const R = tube ? tube[1] : r;
    const i0 = Math.floor((lo[0] - R) / h), i1 = Math.ceil((hi[0] + R) / h);
    const j0 = Math.floor((lo[1] - R) / h), j1 = Math.ceil((hi[1] + R) / h);
    const k0 = Math.floor((lo[2] - R) / h), k1 = Math.ceil((hi[2] + R) / h);
    const seg = tube ? sub(D.p2, p) : null, sl = seg ? dot(seg, seg) || 1 : 1;
    let reached = 0;
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const q = [i * h - p[0], j * h - p[1], k * h - p[2]];
          let w;
          if (tube) {
            // (a shell round the segment: the limb's skin lies somewhere between its inner and outer radius)
            const t = clamp(dot(q, seg) / sl);
            const d = Math.hypot(q[0] - seg[0] * t, q[1] - seg[1] * t, q[2] - seg[2] * t);
            if (d < tube[0] || d > tube[1]) continue;
            w = 1;
          } else {
            const d = Math.hypot(q[0], q[1], q[2]);
            if (d > r) continue;
            // (a disc under the brush, not the ball round it, when the surface's normal is known)
            if (n && Math.abs(dot(q, n)) > depth) continue;
            w = fall(d / r);
          }
          if (w <= 1e-4) continue;
          this._put(keyOf(i, j, k), w);
          reached++;
        }
    return reached;
  }
  _put(key, w) {
    const C = this.cur;
    if (!C.prev.has(key)) C.prev.set(key, this.cells.get(key) ?? 0);
    const w0 = C.w.get(key) ?? 0;
    if (w <= w0) return;
    C.w.set(key, w);
    const prev = C.prev.get(key), a = C.s * w;
    const v = C.op === 'erase' ? q8(prev * (1 - Math.min(1, a))) : q8(prev + (C.op === 'shave' ? -1 : 1) * a * RULES.brush.gain * 127);
    if (v) this.cells.set(key, v);
    else this.cells.delete(key);
  }
  /** The stroke ends: the cells it changed (kept for undo when any). */
  end() {
    const C = this.cur;
    this.cur = null;
    if (!C) return 0;
    let changed = 0;
    const undo = new Map();
    for (const [k, prev] of C.prev) {
      if ((this.cells.get(k) ?? 0) === prev) continue;
      undo.set(k, prev);
      changed++;
    }
    if (!changed) return 0;
    this.undos.push(undo);
    if (this.undos.length > 64) this.undos.shift();
    this.redos.length = 0;
    this.ver++;
    return changed;
  }
  _swap(from, to) {
    const s = from.pop();
    if (!s) return false;
    const back = new Map();
    for (const [k, prev] of s) {
      back.set(k, this.cells.get(k) ?? 0);
      if (prev) this.cells.set(k, prev);
      else this.cells.delete(k);
    }
    to.push(back);
    this.ver++;
    return true;
  }
  undo() {
    return this._swap(this.undos, this.redos);
  }
  redo() {
    return this._swap(this.redos, this.undos);
  }
  /** Every cell back to nothing (one undo step). */
  clear() {
    if (!this.cells.size) return 0;
    this.begin('erase', 1);
    for (const k of this.cells.keys()) this.cur.prev.set(k, this.cells.get(k));
    this.cells.clear();
    return this.end();
  }
  /**
   * A whole stroke (data: { pts: [[x, y, z], …] a point or a polyline, n, r, strength, falloff, op, depth, tube }),
   * mirrored when `mirror` (true: x; 'x' | 'y' | 'z'). One undo step. Returns the cells changed.
   */
  stroke(S, mirror = false) {
    this.begin(S.op, S.strength ?? RULES.brush.strength[2]);
    const sides = [S];
    const ax = mirror === true ? 0 : AXIS[mirror];
    if (ax !== undefined) sides.push({ ...S, pts: S.pts.map((p) => flip(p, ax)), ...(S.n ? { n: flip(S.n, ax) } : {}) });
    for (const T of sides) for (const D of strokeDabs(T, this.frame)) this.dab(D);
    return this.end();
  }
  /** The value at p (−1..1; trilinear over the 8 cells round it; 0 where nothing is painted). */
  sample(p) {
    if (!this.cells.size) return 0;
    const h = this.h;
    const fx = p[0] / h, fy = p[1] / h, fz = p[2] / h;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    const tx = fx - i, ty = fy - j, tz = fz - k;
    let v = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = (c >> 1) & 1, e = c >> 2;
      const x = this.cells.get(keyOf(i + a, j + b, k + e));
      if (!x) continue;
      v += x * (a ? tx : 1 - tx) * (b ? ty : 1 - ty) * (e ? tz : 1 - tz);
    }
    return v / 127;
  }
  /** Each cell's centre and value: [[x, y, z, v (−1..1)], …] (the panel's overlay, a test). */
  entries() {
    const h = this.h;
    return [...this.cells].map(([key, v]) => {
      const [i, j, k] = unkey(key);
      return [i * h, j * h, k * h, v / 127];
    });
  }
  /**
   * Saved (WP-CROWDHAIR: packed, version 2): a version byte, the scan's axis order (hairMask.json pack.orders: the shortest of
   * them kept), the cells' box (its low corner, its size along the first two axes, varints), then runs over consecutive cells
   * of that box's scan, each: the gap from the last run's end (a varint), its length × 4 + its mode (0: one value, then that
   * byte; 1: a byte a cell; 2: the first byte, then each next one's step from the last in a nibble, two a byte); base64. ''
   * when empty. Lossless: the same cells back. A version 1 text (runs over the grid's own keys) still decodes.
   */
  encode() {
    if (!this.cells.size) return '';
    let best = null;
    for (let o = 0; o < PACK.orders.length; o++) {
      const s = this._encode2(o);
      if (!best || s.length < best.length) best = s;
    }
    return best;
  }
  /** (encode's) the version 2 bytes in one axis order, as a latin1 string base64'd. */
  _encode2(o) {
    const ax = PACK.orders[o];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const ijk = [];
    for (const [key, v] of this.cells) {
      const c = unkey(key);
      for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], c[a])), (hi[a] = Math.max(hi[a], c[a]));
      ijk.push([c, v]);
    }
    const n = [hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1];
    const na = n[ax[0]], nb = n[ax[1]];
    const idx = ijk.map(([c, v]) => [c[ax[0]] - lo[ax[0]] + na * (c[ax[1]] - lo[ax[1]] + nb * (c[ax[2]] - lo[ax[2]])), v]).sort((a, b) => a[0] - b[0]);
    const out = [2, o];
    const varint = (d) => {
      while (d >= 128) {
        out.push((d % 128) | 128);
        d = Math.floor(d / 128);
      }
      out.push(d);
    };
    for (let a = 0; a < 3; a++) varint(lo[a] + OFF);
    varint(na);
    varint(nb);
    const same = (a, e) => {
      let b = a + 1;
      while (b < e && idx[b][1] === idx[a][1]) b++;
      return b - a;
    };
    const nib = (p, q) => {
      for (let c = p + 1; c < q; c++) {
        const d = idx[c][1] - idx[c - 1][1];
        if (d < -8 || d > 7) return false;
      }
      return true;
    };
    let next = 0;
    for (let a = 0; a < idx.length; ) {
      let e = a + 1;
      while (e < idx.length && idx[e][0] === idx[e - 1][0] + 1) e++;
      for (let p = a; p < e; ) {
        const L = same(p, e);
        varint(idx[p][0] - next);
        if (L >= 3) {
          varint(L * 4);
          out.push(idx[p][1] & 255);
          p += L;
        } else {
          let q = p + L;
          while (q < e && same(q, e) < 3) q += same(q, e);
          if (q - p >= 3 && nib(p, q)) {
            varint((q - p) * 4 + 2);
            out.push(idx[p][1] & 255);
            for (let c = p + 1; c < q; c += 2) {
              const d0 = idx[c][1] - idx[c - 1][1] + 8, d1 = c + 1 < q ? idx[c + 1][1] - idx[c][1] + 8 : 8;
              out.push((d0 & 15) | ((d1 & 15) << 4));
            }
          } else {
            varint((q - p) * 4 + 1);
            for (let c = p; c < q; c++) out.push(idx[c][1] & 255);
          }
          p = q;
        }
        next = idx[p - 1][0] + 1;
      }
      a = e;
    }
    let s = '';
    for (let i = 0; i < out.length; i += 4096) s += String.fromCharCode(...out.slice(i, i + 4096));
    return b64(s);
  }
  /** (the old saves' writer, version 1: runs over the grid's own keys; kept for the size comparison and a test) */
  encodeV1() {
    const keys = [...this.cells.keys()].sort((a, b) => a - b);
    if (!keys.length) return '';
    const out = [1];
    const varint = (d) => {
      while (d >= 128) {
        out.push((d % 128) | 128);
        d = Math.floor(d / 128);
      }
      out.push(d);
    };
    const vals = keys.map((k) => this.cells.get(k));
    // (the length of the equal run from a, within the block of consecutive keys ending before e)
    const same = (a, e) => {
      let b = a + 1;
      while (b < e && vals[b] === vals[a]) b++;
      return b - a;
    };
    let next = 0;
    for (let a = 0; a < keys.length; ) {
      let e = a + 1;
      while (e < keys.length && keys[e] === keys[e - 1] + 1) e++;
      // (the block a..e split into equal runs of 3 or more and the cells between them as they are)
      for (let p = a; p < e; ) {
        const L = same(p, e);
        if (L >= 3) {
          varint(keys[p] - next);
          varint(L * 2 + 1);
          out.push(vals[p] & 255);
          p += L;
        } else {
          let q = p + L;
          while (q < e && same(q, e) < 3) q += same(q, e);
          varint(keys[p] - next);
          varint((q - p) * 2);
          for (let c = p; c < q; c++) out.push(vals[c] & 255);
          p = q;
        }
        next = keys[p - 1] + 1;
      }
      a = e;
    }
    let s = '';
    for (let i = 0; i < out.length; i += 4096) s += String.fromCharCode(...out.slice(i, i + 4096));
    return b64(s);
  }
  static decode(str, h = RULES.frames.head.cell, frame = 'head') {
    const M = new HairMask(h, frame);
    if (!str || typeof str !== 'string') return M;
    let s;
    try {
      s = unb64(str);
    } catch {
      return M;
    }
    if (s.charCodeAt(0) === 2) return decode2(M, s);
    if (s.charCodeAt(0) !== 1) return M;
    let i = 1, next = 0;
    const varint = () => {
      let d = 0, m = 1, b;
      do {
        b = s.charCodeAt(i++);
        d += (b & 127) * m;
        m *= 128;
      } while (b & 128 && i < s.length);
      return d;
    };
    while (i < s.length) {
      const key = next + varint();
      if (i >= s.length) break;
      const L = varint(), n = L >> 1;
      if (!n || i >= s.length) break;
      const byte = () => (s.charCodeAt(i++) << 24) >> 24;
      if (L & 1) {
        const v = byte();
        if (v) for (let q = 0; q < n; q++) M.cells.set(key + q, v);
      } else
        for (let q = 0; q < n && i < s.length; q++) {
          const v = byte();
          if (v) M.cells.set(key + q, v);
        }
      next = key + n;
    }
    return M;
  }
}
const b64 = (s) => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'latin1').toString('base64'));
const unb64 = (s) => (typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('latin1'));
/** (HairMask.decode's) a version 2 text (encode's) into M's cells. A broken text: what was read before the break. */
function decode2(M, s) {
  let i = 1;
  const varint = () => {
    let d = 0, m = 1, b;
    do {
      b = s.charCodeAt(i++);
      d += (b & 127) * m;
      m *= 128;
    } while (b & 128 && i < s.length);
    return d;
  };
  const ax = PACK.orders[s.charCodeAt(i++)];
  if (!ax) return M;
  const lo = [varint() - OFF, varint() - OFF, varint() - OFF];
  const na = varint(), nb = varint();
  if (!(na > 0 && nb > 0)) return M;
  const c = [0, 0, 0];
  const put = (x, v) => {
    if (!v) return;
    const a = x % na, r = Math.floor(x / na);
    c[ax[0]] = a + lo[ax[0]];
    c[ax[1]] = (r % nb) + lo[ax[1]];
    c[ax[2]] = Math.floor(r / nb) + lo[ax[2]];
    M.cells.set(keyOf(c[0], c[1], c[2]), v);
  };
  const byte = () => (s.charCodeAt(i++) << 24) >> 24;
  let next = 0;
  while (i < s.length) {
    const x = next + varint();
    if (i >= s.length) break;
    const L = varint(), n = L >> 2, mode = L & 3;
    if (!n || i >= s.length) break;
    if (mode === 0) {
      const v = byte();
      for (let q = 0; q < n; q++) put(x + q, v);
    } else if (mode === 1) for (let q = 0; q < n && i < s.length; q++) put(x + q, byte());
    else {
      let v = byte();
      put(x, v);
      for (let q = 1; q < n && i < s.length; q += 2) {
        const b = s.charCodeAt(i++);
        v += (b & 15) - 8;
        put(x + q, v);
        if (q + 1 < n) {
          v += ((b >> 4) & 15) - 8;
          put(x + q + 1, v);
        }
      }
    }
    next = x + n;
  }
  return M;
}

/* ---------- packed and shared (WP-CROWDHAIR, round 328) ---------- */
/**
 * The packing (hairMask.json pack): the scan orders encode tries; coarse: by frame, the factor a man's stored mask's cell is of
 * its frame's (the body's bind frame 2: 16 mm, as fine as the body hair's chart reads it; the head 1, a moustache's edge kept).
 */
const PACK = RULES.pack;
/** The cell a man's zone's mask is kept at in its frame (hairMask.json pack.coarse × the frame's cell). */
export const packCell = (frame) => frameCell(frame) * (PACK.coarse?.[frame] ?? 1);
/**
 * A mask on a grid f times coarser (f an integer ≥ 2): each coarse cell the value of most weight among the fine cells nearest
 * it (a thin shell kept whole, not dimmed by the empty cells round it), rounded away from 0 alike on both sides, so a mask
 * mirrored in x stays mirrored. → a new HairMask (h × f).
 */
export function coarsen(M, f) {
  if (!(f >= 2)) return M;
  const C = new HairMask(M.h * f, M.frame);
  const c = (i) => (i < 0 ? -Math.round(-i / f) : Math.round(i / f));
  for (const [key, v] of M.cells) {
    const [i, j, k] = unkey(key);
    const K = keyOf(c(i), c(j), c(k));
    const o = C.cells.get(K) ?? 0;
    if (Math.abs(v) > Math.abs(o)) C.cells.set(K, v);
  }
  return C;
}
/** A full mask (text, at cell h0 of its frame) brought to its frame's packed cell where coarser (pack.coarse). → [HairMask, h]. */
function packed(M, frame) {
  const target = packCell(frame), f = Math.round(target / M.h);
  if (f >= 2 && Math.abs(f * M.h - target) < 1e-9) return [coarsen(M, f), target];
  return [M, M.h];
}

const REF = RULES.ref;
const PRESET_MASKS = new Map();
/**
 * A preset's mask (its strokes painted with its own grow or shave, mirrored as it says), at its frame's packed cell: made once
 * and shared by every zone that names it (a crowd's goatees are one mask, not one each). Do not change it. null: no preset.
 */
export function presetMask(name) {
  const P = HAIR_PRESETS[name];
  if (!P) return null;
  let M = PRESET_MASKS.get(name);
  if (!M) {
    const frame = RULES.bases[P.base].frame, S = presetStrokes(name);
    M = new HairMask(frameCell(frame), frame);
    for (const T of S.strokes) M.stroke(T, S.mirror);
    M.undos.length = 0;
    [M] = packed(M, frame);
    PRESET_MASKS.set(name, M);
  }
  return M;
}
/** Whether a zone keeps its mask as a preset's reference ({ preset, amt, own? }), not a mask of its own. */
export const zoneIsRef = (z) => !!z && !z.mask && typeof z.preset === 'string' && !!HAIR_PRESETS[z.preset] && Number.isFinite(z.amt);
/** Whether a zone has anything painted: its own mask, or a preset's reference with an amount or changes. */
export const hasZoneMask = (z) => !!z && ((typeof z.mask === 'string' && z.mask.length > 0) || (zoneIsRef(z) && (z.amt > 0 || !!z.own)));
/** What a zone's mask is made from, as text (a cache's key, a chart's): its mask, or its reference's preset, amount and changes. */
export const zoneMaskKey = (z) => (!z ? '' : zoneIsRef(z) ? `ref:${z.preset}:${z.amt}:${z.own ?? ''}` : z.mask ?? '');
const qAmt = (a) => {
  const s = REF.amtStep, [lo, hi] = REF.amt;
  return clamp(Math.round(a / s) * s, lo, hi);
};

/**
 * A preset's reference with his own changes over it, as a mask the generators read (sample, empty, size, entries, cells): the
 * shared preset's mask × amt plus his own (a signed delta at the same cell), clamped to −1..1. Nothing is copied for the
 * reading; entries and cells make the whole mask once (the Rig's overlay, a box) and keep it.
 */
export class RefMask {
  constructor(base, amt, own = null) {
    this.base = base;
    this.amt = amt;
    this.own = own && !own.empty ? own : null;
    this.h = base.h;
    this.frame = base.frame;
    this._full = null;
  }
  get empty() {
    return (this.base.empty || !this.amt) && !this.own;
  }
  get size() {
    return this.full().size;
  }
  get cells() {
    return this.full().cells;
  }
  sample(p) {
    const v = (this.amt ? this.base.sample(p) * this.amt : 0) + (this.own ? this.own.sample(p) : 0);
    return v > 1 ? 1 : v < -1 ? -1 : v;
  }
  entries() {
    return this.full().entries();
  }
  /** The whole mask (a HairMask at the preset's cell: each cell q8(preset × amt) + his own, clamped). Made once. */
  full() {
    if (this._full) return this._full;
    const F = new HairMask(this.h, this.frame);
    if (this.amt) for (const [k, v] of this.base.cells) F.cells.set(k, q8(v * this.amt));
    if (this.own)
      for (const [k, v] of this.own.cells) {
        const w = q8((F.cells.get(k) ?? 0) + v);
        if (w) F.cells.set(k, w);
        else F.cells.delete(k);
      }
    return (this._full = F);
  }
  encode() {
    return this.full().encode();
  }
}
/**
 * A zone with a full mask M (at the preset's packed cell) put as its preset's reference: amt (its own, else 1) and his own
 * changes (M − the preset × amt, cell by cell), when that gives M back exactly and is smaller than M itself; else M kept as its
 * mask. Writes z (mask, h, amt, own) and returns it.
 */
export function asRef(z, M, preset = z?.preset) {
  const base = presetMask(preset);
  if (!base || base.frame !== M.frame || Math.abs(base.h - M.h) > 1e-9) return keepFull(z, M);
  const amt = qAmt(Number.isFinite(z.amt) ? z.amt : 1);
  const own = new HairMask(M.h, M.frame);
  const keys = new Set([...M.cells.keys(), ...base.cells.keys()]);
  for (const k of keys) {
    const want = M.cells.get(k) ?? 0, d = want - q8((base.cells.get(k) ?? 0) * amt);
    if (d > 127 || d < -127) return keepFull(z, M);
    if (d) own.cells.set(k, d);
  }
  const o = own.encode(), full = M.encode();
  if (o.length >= full.length) return keepFull(z, M);
  delete z.mask;
  delete z.h;
  z.amt = amt;
  if (o) z.own = o;
  else delete z.own;
  return z;
}
function keepFull(z, M) {
  delete z.amt;
  delete z.own;
  const s = M.encode();
  if (s) z.mask = s;
  else delete z.mask;
  if (s && Math.abs(M.h - frameCell(M.frame)) > 1e-9) z.h = M.h;
  else delete z.h;
  return z;
}

/**
 * A stroke's dabs: its polyline resampled every r × brush.spacing (a point alone: one dab); a tube stroke one dab per
 * segment (its shell). Each dab's normal: the stroke's n, else on the head away from frames.head.centre, else none (a ball).
 */
export function strokeDabs(S, frame = 'head') {
  const pts = (S.pts ?? []).filter(isV3).map((p) => p.slice(0, 3));
  if (!pts.length) return [];
  const r = S.r ?? RULES.brush.radius[frame] ?? 0.01;
  const base = { r, falloff: S.falloff, ...(Number.isFinite(S.depth) ? { depth: S.depth } : {}) };
  if (Array.isArray(S.tube) && S.tube.length === 2) {
    if (pts.length === 1) return [{ ...base, p: pts[0], p2: pts[0], tube: S.tube }];
    return pts.slice(1).map((p2, k) => ({ ...base, p: pts[k], p2, tube: S.tube }));
  }
  const nOf = (p) => (isV3(S.n) ? S.n : frame === 'head' ? unit(sub(p, RULES.frames.head.centre)) : null);
  const step = Math.max(r * RULES.brush.spacing, 1e-4);
  const out = [{ ...base, p: pts[0], n: nOf(pts[0]) }];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], d = sub(b, a), l = Math.hypot(d[0], d[1], d[2]);
    const m = Math.max(1, Math.ceil(l / step));
    for (let q = 1; q <= m; q++) {
      const p = [a[0] + (d[0] * q) / m, a[1] + (d[1] * q) / m, a[2] + (d[2] * q) / m];
      out.push({ ...base, p, n: nOf(p) });
    }
  }
  return out;
}

/* ---------- where it may grow, and how much ---------- */
const inEllipsoid = (p, E) => ((Math.abs(p[0]) - E.c[0]) / E.r[0]) ** 2 + ((p[1] - E.c[1]) / E.r[1]) ** 2 + ((p[2] - E.c[2]) / E.r[2]) ** 2 < 1;
/**
 * Whether a head-local point is never painted into: the lips (hairStyles.json beard.lips, as operator/hairStrands.js
 * lipDistance), the eyelids, the nostrils and (WP-BEARDGROOM, the user's answer 653) the eyeballs.
 */
export function excludedAt(p, L = HAIR_RULES.beard.lips) {
  const ry = p[1] >= L.y ? L.up : L.down;
  if ((Math.hypot(p[0] / L.x, (p[1] - L.y) / ry) - 1) * Math.min(L.x, ry) - L.clear < 0) return true;
  for (const E of RULES.exclude.eyelids) if (inEllipsoid(p, E)) return true;
  for (const E of RULES.exclude.nostrils) if (inEllipsoid(p, E)) return true;
  return eyeballAt(p);
}
/** (WP-BEARDGROOM) Whether a head-local point is in an eyeball (hairMask.json exclude.eyeballs): no hair, card, strand or guide is rooted there. */
export function eyeballAt(p) {
  for (const E of RULES.exclude.eyeballs ?? []) if (inEllipsoid(p, E)) return true;
  return false;
}
/**
 * How much hair grows at p: its default (the formula's value, 0 for a zone of the user's own) and the mask's delta,
 * clamped 0..1. No mask, or nothing painted here: the default itself. On the head the excluded places only lose hair.
 */
export function zoneGrow(mask, p, def = 0, frame = mask?.frame ?? 'head') {
  if (!mask || mask.empty) return def;
  const m = mask.sample(p);
  if (m === 0) return def;
  const g = clamp(def + m);
  return frame === 'head' && g > def && excludedAt(p) ? def : g;
}
/**
 * A formula with a zone's mask over it, for the generators (stage 2 on): def(p, …rest) → grow. A zone with nothing
 * painted gives def back itself (the same function: every result as before, bit for bit).
 */
export function growFn(zone, def, { frame = null, object = false } = {}) {
  const fr = frame ?? zoneFrame(zone, object);
  const M = zoneMask(zone, fr);
  if (!M || M.empty) return def;
  return (p, ...rest) => zoneGrow(M, p, def ? def(p, ...rest) : 0, fr);
}

/** A zone's frame: an object's zones its own frame, else its base's (scalp, beard, brows: head; body: bind). */
export const zoneFrame = (zone, object = false) => (object ? 'object' : RULES.bases[zone?.base]?.frame ?? 'head');
const MASKS = new Map();
/** A zone's mask decoded (cached by its text), or null when it has none. */
export function zoneMask(zone, frame = zoneFrame(zone)) {
  // (WP-CROWDHAIR: a preset's reference: the shared preset's mask × its amount and his own changes, one view a reference)
  if (zoneIsRef(zone)) {
    const base = presetMask(zone.preset);
    if (!base || base.frame !== frame) return null;
    const k = 'ref|' + zone.preset + '|' + zone.amt + '|' + (zone.own ?? '');
    let R = MASKS.get(k);
    if (!R) {
      R = new RefMask(base, zone.amt, typeof zone.own === 'string' && zone.own ? HairMask.decode(zone.own, base.h, frame) : null);
      MASKS.set(k, R);
      if (MASKS.size > REF.cache) MASKS.delete(MASKS.keys().next().value);
    }
    return R;
  }
  if (!zone?.mask) return null;
  const h = frameCell(frame, zone.h);
  const k = frame + '|' + h + '|' + zone.mask;
  let M = MASKS.get(k);
  if (!M) {
    M = HairMask.decode(zone.mask, h, frame);
    MASKS.set(k, M);
    if (MASKS.size > REF.cache) MASKS.delete(MASKS.keys().next().value);
  }
  return M;
}
/**
 * (WP-CROWDHAIR) A zone's whole mask as a HairMask of its own to paint on (the Rig's panel, paintZone): a reference's preset ×
 * amount and his changes made whole, else its mask decoded at its cell (h: the cell to use where it has none of its own).
 */
export function zoneFullMask(z, frame = zoneFrame(z), h = null) {
  if (zoneIsRef(z)) {
    const R = zoneMask(z, frame), F = new HairMask(R?.h ?? packCell(frame), frame);
    if (R) for (const [k, v] of R.full().cells) F.cells.set(k, v);
    return F;
  }
  return HairMask.decode(z?.mask ?? '', frameCell(frame, Number.isFinite(z?.h) && z.h > 0 ? z.h : h), frame);
}

/* ---------- the presets ---------- */
/** The presets with the R twins of the one-sided ones (a name ending in L, not mirrored: x negated). */
export const HAIR_PRESETS = (() => {
  const P = {};
  for (const [k, v] of Object.entries(RULES.presets)) {
    P[k] = v;
    if (k.endsWith('L') && !v.mirror) P[k.slice(0, -1) + 'R'] = { ...v, label: v.label.replace(/\bleft\b/, 'right'), strokes: v.strokes.map((s) => ({ ...s, pts: s.pts.map((p) => flip(p, 0)), ...(s.n ? { n: flip(s.n, 0) } : {}) })) };
  }
  return P;
})();
export const HAIR_PRESET_KEYS = Object.keys(HAIR_PRESETS);
/** A preset's strokes as data (its op and the strength given on each), its zone, base, mirror and a new zone's properties; null if none. */
export function presetStrokes(name, { op = null, strength = 1 } = {}) {
  const P = HAIR_PRESETS[name];
  if (!P) return null;
  return {
    zone: P.zone,
    base: P.base,
    mirror: !!P.mirror,
    props: P.props ? { ...P.props } : null,
    strokes: P.strokes.map((s) => ({ ...s, pts: s.pts.map((p) => p.slice()), op: op ?? P.op ?? 'grow', strength: s.strength ?? strength, falloff: s.falloff ?? 'smooth', depth: s.depth ?? RULES.brush.presetDepth[RULES.bases[P.base].frame] })),
  };
}

/* ---------- the zones kept with the groom ---------- */
const rng = (k, base) => (k === 'len' ? RULES.bases[base]?.len ?? [0, 1.2] : RULES.props[k] ?? [0, 1]);
/**
 * The zones cleaned (sim/groom.js normalizeGroom): { name: { base, label?, mask?, h?, preset?, props…, root?, tip?,
 * flow? } }. A built-in zone keeps its base; scalp, brows and beard only their mask (their fields are groom.regions');
 * a mask that decodes to nothing dropped, the rest re-encoded; a built-in zone with nothing left dropped. object: an
 * object's groom (its zones' cells by its own frame). null when none.
 */
export function normalizeZones(Z, { object = false, creature = false } = {}) {
  if (!Z || typeof Z !== 'object' || Array.isArray(Z)) return null;
  const out = {};
  let n = 0;
  for (const [name, z] of Object.entries(Z)) {
    if (n >= RULES.maxZones) break;
    if (!nameRe.test(name) || !z || typeof z !== 'object') continue;
    // (WP-FURBRUSH: a creature's zones are its coat's: the built-in coat, its own all of base coat, in its rest frame)
    const builtIn = builtInOf(name, creature);
    const base = builtIn ?? (creature ? CREATURE_ZONE_BASES[0] : ZONE_BASES.includes(z.base) ? z.base : 'beard');
    const o = { base };
    const regionOnly = !!builtIn && RULES.builtInRegion.includes(name);
    if (!builtIn && typeof z.label === 'string' && z.label.trim()) o.label = z.label.trim().slice(0, RULES.maxLabel);
    if (!builtIn && typeof z.preset === 'string' && HAIR_PRESETS[z.preset]) o.preset = z.preset;
    const frame = zoneFrame(o, object);
    const own = object || creature;
    if (own) {
      if (Number.isFinite(z.h) && z.h > 0) o.h = clamp(z.h, RULES.frames[frame].min, RULES.frames[frame].max);
      if (typeof z.mask === 'string' && z.mask.length && z.mask.length <= RULES.maxMask) {
        const M = HairMask.decode(z.mask, frameCell(frame, o.h), frame);
        if (M.size) o.mask = M.encode();
      }
      if (!o.mask) delete o.h;
    } else {
      // (WP-CROWDHAIR: a man's mask packed (pack.coarse by frame) and, made from a preset of his zone's own base (a built-in's: a
      // preset of that zone), kept as the preset's reference: its id, its amount and his own changes. An old save's full mask is
      // converted so when that gives it back exactly; else kept whole. A mask wins over a reference it comes with (the panel's)).
      const P = typeof z.preset === 'string' ? HAIR_PRESETS[z.preset] : null;
      const refOk = !!P && P.base === base && (!builtIn || P.zone === name);
      const h0 = Number.isFinite(z.h) && z.h > 0 ? z.h : null;
      if (typeof z.mask === 'string' && z.mask.length && z.mask.length <= RULES.maxMask) {
        const M = HairMask.decode(z.mask, frameCell(frame, h0), frame);
        if (M.size) {
          const [Mp] = packed(M, frame);
          if (refOk && REF.convert) {
            o.preset = z.preset;
            if (Number.isFinite(z.amt)) o.amt = z.amt;
            asRef(o, Mp);
          } else keepFull(o, Mp);
        }
      } else if (refOk && Number.isFinite(z.amt)) {
        // (the preset's mask made only where his changes need its cell: a crowd's references cost nothing here)
        const amt = qAmt(z.amt);
        const Own = typeof z.own === 'string' && z.own.length && z.own.length <= RULES.maxMask ? HairMask.decode(z.own, presetMask(z.preset).h, frame) : null;
        if (amt > 0 || Own?.size) {
          o.preset = z.preset;
          o.amt = amt;
          if (Own?.size) o.own = Own.encode();
        } else continue; // (a reference at amount 0 with no changes of his own grows nothing: dropped, as a zone with no mask)
      }
      if (builtIn && !zoneIsRef(o)) delete o.preset;
    }
    // (WP-FURBRUSH, the user's 700: an object's zone grows only on the pieces its brush was on: their names)
    if (object && Array.isArray(z.pieces)) {
      const P = [...new Set(z.pieces.filter((p) => typeof p === 'string' && p.trim()).map((p) => p.trim().slice(0, 60)))].slice(0, RULES.objectPieces);
      if (P.length) o.pieces = P;
    }
    // (WP-FURBRUSH, the user's 693, 698: a built-in scalp, brows or beard keeps its own thickness and root darkness, baked as a
    // zone of his own bakes them; its other fields are its groom region's)
    if (regionOnly)
      for (const k of BUILT_IN_LOOK) {
        if (!Number.isFinite(z[k])) continue;
        const [a, b] = rng(k, base);
        o[k] = clamp(z[k], a, b);
      }
    if (!regionOnly) {
      for (const k of ZONE_PROPS) {
        if (!Number.isFinite(z[k])) continue;
        if (k === 'turn' && base !== 'body') continue;
        const [a, b] = rng(k, base);
        o[k] = clamp(z[k], a, b);
      }
      for (const k of ['root', 'tip']) if (hexRe.test(String(z[k] ?? ''))) o[k] = '#' + hexRe.exec(z[k])[1].toLowerCase();
      if (base === 'beard' && RULES.flows.includes(z.flow)) o.flow = z.flow;
    }
    if (builtIn && Object.keys(o).length === 1) continue;
    out[name] = o;
    n++;
  }
  return Object.keys(out).length ? out : null;
}
/** The zones' part of a groom's key (sim/groom.js groomKey): '' when there are none (the key as before). */
export function zonesKey(zones) {
  if (!zones) return '';
  return hashStr(JSON.stringify(zones));
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + s.length;
}
/**
 * A zone's properties as a generator reads them: scalp, brows and beard from their region (resolveGroom's
 * regions), the rest its base's defaults (hairMask.json bases) with the colours of its base's region under its own.
 */
export function zoneFields(name, zone, regions = {}) {
  const base = RULES.builtIn[name] ?? (RULES.bases[zone?.base] ? zone.base : 'beard');
  const reg = regions[base] ?? {};
  if (RULES.builtInRegion.includes(name)) {
    // (WP-FURBRUSH: its look its own, the rest its region's)
    const o = { ...RULES.bases[base].props, ...reg, base };
    for (const k of BUILT_IN_LOOK) if (Number.isFinite(zone?.[k])) o[k] = zone[k];
    return o;
  }
  const o = { ...RULES.bases[base].props, root: reg.root ?? null, tip: reg.tip ?? null, base };
  for (const k of [...ZONE_PROPS, 'root', 'tip', 'flow']) if (zone?.[k] !== undefined) o[k] = zone[k];
  return o;
}
/** Strands a cm² at a density (the panel shows the density so): its base's at density 1 × dens. */
export const strandsPerCm2 = (base, dens) => Math.round((RULES.bases[base]?.perCm2 ?? 0) * clamp(dens ?? 0));

/* ---------- the pure operations (the tools, the panel) ---------- */
/** A groom's zones copied (nothing shared with it). */
const zonesOf = (g) => JSON.parse(JSON.stringify(g?.zones ?? {}));
/**
 * Strokes painted into a zone of a groom: a new groom (the given one untouched) and the cells changed. strokes: data
 * ({ pts, n, r, strength, falloff, op, depth, tube }); mirror: true (x) | 'x' | 'y' | 'z' | false. A zone not there yet is
 * made (base: opts.base, the preset's, a built-in's; props: opts.props). The groom as stored (sim/groom.js
 * normalizeGroom cleans it after).
 */
export function paintZone(g, name, strokes, { mirror = true, base = null, props = null, preset = null, object = false, creature = false } = {}) {
  if (!nameRe.test(String(name ?? ''))) throw new Error(`A zone's name: a letter, then letters, digits, _ or - (32 at most): "${name}".`);
  const Z = zonesOf(g);
  const z = Z[name] ?? { base: builtInOf(name, creature) ?? (creature ? CREATURE_ZONE_BASES[0] : ZONE_BASES.includes(base) ? base : 'beard'), ...(props ?? {}), ...(preset ? { preset } : {}) };
  const frame = zoneFrame(z, object);
  // (WP-CROWDHAIR: a reference painted on whole, then kept as the reference again with his changes where it can be)
  const M = zoneFullMask(z, frame);
  let cells = 0;
  for (const S of strokes) cells += M.stroke(S, mirror);
  if (object || creature) {
    z.mask = M.encode();
    if (!z.mask) delete z.mask;
  } else {
    const [Mp] = packed(M, frame), P = HAIR_PRESETS[z.preset];
    if (P && P.base === z.base && (!builtInOf(name) || P.zone === name)) asRef(z, Mp);
    else keepFull(z, Mp);
  }
  Z[name] = z;
  return { groom: { ...(g ?? { v: 1 }), v: 1, zones: Z }, cells, painted: M.size };
}
/**
 * A zone set: { base, label, props: { len, dens, clump, curl, lie, thick, rootDark, turn, root, tip, flow }, clear (its
 * mask cleared), remove (the zone gone) }. A new groom (the given one untouched).
 */
export function setZone(g, name, spec = {}) {
  if (!nameRe.test(String(name ?? ''))) throw new Error(`A zone's name: a letter, then letters, digits, _ or - (32 at most): "${name}".`);
  const Z = zonesOf(g);
  if (spec.remove) delete Z[name];
  else {
    const z = Z[name] ?? { base: RULES.builtIn[name] ?? 'beard' };
    if (!RULES.builtIn[name] && ZONE_BASES.includes(spec.base)) z.base = spec.base;
    if (typeof spec.label === 'string') z.label = spec.label;
    for (const [k, v] of Object.entries(spec.props ?? {})) if (v === null) delete z[k];
    else z[k] = v;
    if (spec.clear) {
      delete z.mask;
      delete z.amt;
      delete z.own;
    }
    Z[name] = z;
  }
  const out = { ...(g ?? { v: 1 }), v: 1, zones: Z };
  if (!Object.keys(Z).length) delete out.zones;
  return out;
}
