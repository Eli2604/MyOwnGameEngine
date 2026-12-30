/**
 * Hair growth zones (FEAT-417, WP-HAIRZONE1: stage 1 of docs/plans/hair-growth-brushes.md): where a hair system grows,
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
   * Saved: a version byte, then runs over consecutive keys, each: the gap from the last run's end (a varint), its
   * length × 2 + 1 when its cells share one value (then that byte) or × 2 (then a byte a cell); base64. '' when empty.
   */
  encode() {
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
  if (!mask || !mask.cells.size) return def;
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
  if (!zone?.mask) return null;
  const h = frameCell(frame, zone.h);
  const k = frame + '|' + h + '|' + zone.mask;
  let M = MASKS.get(k);
  if (!M) {
    M = HairMask.decode(zone.mask, h, frame);
    MASKS.set(k, M);
    if (MASKS.size > 64) MASKS.delete(MASKS.keys().next().value);
  }
  return M;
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
    if (Number.isFinite(z.h) && z.h > 0 && (own || z.h !== RULES.frames[frame].cell)) o.h = own ? clamp(z.h, RULES.frames[frame].min, RULES.frames[frame].max) : z.h;
    if (typeof z.mask === 'string' && z.mask.length && z.mask.length <= RULES.maxMask) {
      const M = HairMask.decode(z.mask, frameCell(frame, o.h), frame);
      if (M.size) o.mask = M.encode();
    }
    if (!o.mask) delete o.h;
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
  const M = HairMask.decode(z.mask ?? '', frameCell(frame, z.h), frame);
  let cells = 0;
  for (const S of strokes) cells += M.stroke(S, mirror);
  z.mask = M.encode();
  if (!z.mask) delete z.mask;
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
    if (spec.clear) delete z.mask;
    Z[name] = z;
  }
  const out = { ...(g ?? { v: 1 }), v: 1, zones: Z };
  if (!Object.keys(Z).length) delete out.zones;
  return out;
}
