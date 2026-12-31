/**
 * Brush sculpting on a man's body (the sculpting tool's phase 2, PLAN3 CM): the skin's surface
 * pushed, pulled, smoothed, inflated, pinched, flattened, creased and grabbed, on top of his bones,
 * muscle and fat (sim/body.js, sim/bodyLayers.js). Pure JS (no three.js): the Rig's sculpt mode
 * (rig/sculptPanel.js) drives it, the figure bakes it (operator/sculptLayers.js), node tests it.
 *
 * **Kept as offsets on the base body in its bind pose**, so it skins and animates with every clip
 * and with the skeleton's proportions (phase 1's bone maps carry it like the rest of the sculpt):
 *  - in a sparse lattice over the bind pose (cells of H = 6 mm, in bricks of 8³ while it is edited),
 *    each cell an offset (x, y, z); a vertex takes the lattice's value where it is (trilinear). So
 *    the offsets belong to places on the body, not to one mesh's vertices: the near, the coarse and
 *    the bare (seaman's) meshes all take the same sculpt, and a re-sculpted base keeps it;
 *  - in **layers**, each named, with a strength to dial it in or out (0 off, 1 as sculpted, more
 *    to exaggerate): the surface is the sum of each layer's offsets × its strength;
 *  - a **mask** (0..1 per cell, invertible): where it is, the brushes do not reach;
 *  - saved **sparse, quantized and delta-coded** (`encodeField`): the touched cells as rows along x
 *    (a start and a length each), their offsets at the layer's own step (its largest offset / 127, at
 *    least 0.25 mm) as the change from the cell before in the row, Rice-coded (a few bits a value),
 *    in base64 (`SculptDoc.bytes`).
 *
 * The brushes work on the displayed mesh's vertices (`SculptSession`: its bind positions with the
 * layers and the sculpt so far, normals, neighbours), each vertex's change written back into the
 * active layer's lattice (spread to its cells by the trilinear weights, so a re-sampled vertex
 * moves by what the brush asked of it and its neighbours). Symmetry: each dab mirrored across the
 * body's middle (`mirrorHit`: the trunk, head and legs by x; an arm onto the other arm by its own
 * frame: along it, towards the bend, across, the last turned over, as the arms hold the rifle
 * differently). Undo and redo by stroke.
 */
import { NCH, surfaceWeights, surfaceOffset } from './bodyLayers.js';
import SCULPT_RULES from '../files/rules/bodySculpt.json' with { type: 'json' };

/** The lattice: its origin (m, bind space), cell (m) and size in cells. */
export const LAT = { O: [-1.0, -0.1, -0.8], H: 0.006, NX: 334, NY: 350, NZ: 267 };
const BX = Math.ceil(LAT.NX / 8), BY = Math.ceil(LAT.NY / 8);
export const BRUSHES = {
  push: { label: 'Push', note: 'into the body' },
  pull: { label: 'Pull', note: 'out of it' },
  smooth: { label: 'Smooth', note: 'the surface evened out' },
  inflate: { label: 'Inflate', note: 'each point out along its own normal' },
  pinch: { label: 'Pinch', note: 'drawn in towards the brush' },
  flatten: { label: 'Flatten', note: 'onto the plane under the brush' },
  crease: { label: 'Crease', note: 'a sharp line pressed in' },
  grab: { label: 'Grab', note: 'what is under the brush moved with the mouse' },
};
export const BRUSH_KEYS = Object.keys(BRUSHES);
export const FALLOFFS = {
  smooth: (x) => {
    const t = 1 - x * x;
    return t * t;
  },
  linear: (x) => 1 - x,
  sharp: (x) => (1 - x) ** 3,
  constant: (x) => (x < 0.85 ? 1 : (1 - x) / 0.15),
};

/* ---------- a sparse field over the lattice (comps 3: offsets; 1: the mask) ---------- */
export class Field {
  constructor(comps = 3) {
    this.c = comps;
    this.bricks = new Map(); // brick key → Float32Array(512 × comps)
  }
  static key(ix, iy, iz) {
    return ix + LAT.NX * (iy + LAT.NY * iz);
  }
  /** The cell's values (a view), made if `make`; null where nothing is. */
  cell(ix, iy, iz, make = false) {
    if (ix < 0 || iy < 0 || iz < 0 || ix >= LAT.NX || iy >= LAT.NY || iz >= LAT.NZ) return null;
    const bk = (ix >> 3) + BX * ((iy >> 3) + BY * (iz >> 3));
    let b = this.bricks.get(bk);
    if (!b) {
      if (!make) return null;
      this.bricks.set(bk, (b = new Float32Array(512 * this.c)));
    }
    const o = ((ix & 7) + 8 * ((iy & 7) + 8 * (iz & 7))) * this.c;
    return b.subarray(o, o + this.c);
  }
  cellAt(key, make = false) {
    const ix = key % LAT.NX, r = (key - ix) / LAT.NX, iy = r % LAT.NY, iz = (r - iy) / LAT.NY;
    return this.cell(ix, iy, iz, make);
  }
  get empty() {
    return this.bricks.size === 0;
  }
  /** Its value at a point (trilinear), × k, added into out at o. */
  sample(x, y, z, out, o = 0, k = 1) {
    if (!this.bricks.size) return;
    const fx = (x - LAT.O[0]) / LAT.H, fy = (y - LAT.O[1]) / LAT.H, fz = (z - LAT.O[2]) / LAT.H;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const tx = fx - ix, ty = fy - iy, tz = fz - iz;
    for (let c = 0; c < 8; c++) {
      const dx = c & 1, dy = (c >> 1) & 1, dz = c >> 2;
      const v = this.cell(ix + dx, iy + dy, iz + dz);
      if (!v) continue;
      const w = k * (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz);
      for (let j = 0; j < this.c; j++) out[o + j] += w * v[j];
    }
  }
  /** Each non-zero cell: fn(key, values). */
  forEach(fn) {
    for (const [bk, b] of this.bricks) {
      const bx = bk % BX, r = (bk - bx) / BX, by = r % BY, bz = (r - by) / BY;
      for (let l = 0; l < 512; l++) {
        const o = l * this.c;
        let nz = false;
        for (let j = 0; j < this.c; j++) if (b[o + j] !== 0) nz = true;
        if (!nz) continue;
        const ix = bx * 8 + (l & 7), iy = by * 8 + ((l >> 3) & 7), iz = bz * 8 + (l >> 6);
        fn(Field.key(ix, iy, iz), b.subarray(o, o + this.c));
      }
    }
  }
  count() {
    let n = 0;
    this.forEach(() => n++);
    return n;
  }
  clear() {
    this.bricks.clear();
  }
  clone() {
    const f = new Field(this.c);
    for (const [k, b] of this.bricks) f.bricks.set(k, b.slice());
    return f;
  }
}

/* ---------- the codec: sparse, quantized, base64 ---------- */
const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => {
  const t = atob(s);
  const u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u;
};
function pushVar(arr, v) {
  while (v >= 0x80) {
    arr.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  arr.push(v);
}
/* (a bit stream: Rice codes of zig-zagged deltas) */
class Bits {
  constructor() {
    this.out = [];
    this.acc = 0;
    this.n = 0;
  }
  put(v, nb) {
    for (let i = nb - 1; i >= 0; i--) this.bit((v >>> i) & 1);
  }
  bit(b) {
    this.acc = (this.acc << 1) | b;
    if (++this.n === 8) this.out.push(this.acc), (this.acc = 0), (this.n = 0);
  }
  rice(v, k) {
    let q = v >>> k;
    // (a long run of ones is cut: 24 of them, then the value raw in 16 bits)
    if (q >= 24) {
      for (let i = 0; i < 24; i++) this.bit(1);
      this.put(v, 16);
      return;
    }
    while (q-- > 0) this.bit(1);
    this.bit(0);
    if (k) this.put(v & ((1 << k) - 1), k);
  }
  bytes() {
    return this.n ? [...this.out, this.acc << (8 - this.n)] : this.out;
  }
}
const riceLen = (v, k) => ((v >>> k) >= 24 ? 40 : (v >>> k) + 1 + k);
const zz = (v) => (v < 0 ? -2 * v - 1 : 2 * v);
const unzz = (u) => (u & 1 ? -(u + 1) / 2 : u / 2);
/**
 * A field as a string (version 2): [2][comps][step: float32][count: varint][runs: varint count, then
 * per run (gap from the last run's end, length) as varints: the touched cells in rows along x]
 * [per component: its Rice parameter, then each cell's quantized value (offsets: × step, a mask:
 * × 1/255) as the change from the cell before it in its row, zig-zagged and Rice-coded], base64.
 * A stroke's cells are rows of neighbours whose offsets change little from one to the next: a few
 * bits a value, a couple of bytes a row. '' for an empty field. (Version 1, one byte a value, is read.)
 */
export function encodeField(F) {
  const cells = [];
  let max = 0;
  F.forEach((k, v) => {
    cells.push([k, Array.from(v)]);
    for (const x of v) max = Math.max(max, Math.abs(x));
  });
  if (!cells.length) return '';
  const mask = F.c === 1;
  const step = mask ? 1 / 255 : Math.max(max / 127, 0.00025);
  const q = (x) => (mask ? Math.round(Math.min(1, Math.max(0, x)) * 255) : Math.max(-127, Math.min(127, Math.round(x / step))));
  const kept = cells.map(([k, v]) => [k, v.map(q)]).filter(([, v]) => v.some((x) => x !== 0)).sort((a, b) => a[0] - b[0]);
  if (!kept.length) return '';
  const head = new Uint8Array(6);
  head[0] = 2;
  head[1] = F.c;
  new DataView(head.buffer).setFloat32(2, step, true);
  const out = [...head];
  pushVar(out, kept.length);
  // the rows: runs of consecutive keys
  const runs = [];
  for (let i = 0; i < kept.length; i++) {
    const k = kept[i][0];
    const r = runs[runs.length - 1];
    if (r && k === r[0] + r[1]) r[1]++;
    else runs.push([k, 1]);
  }
  pushVar(out, runs.length);
  let end = 0;
  for (const [k, n] of runs) {
    pushVar(out, k - end);
    pushVar(out, n);
    end = k + n;
  }
  // the values: each the change from the one before it in its row
  const B = new Bits();
  for (let c = 0; c < F.c; c++) {
    const d = new Array(kept.length);
    let i = 0;
    for (const [, n] of runs)
      for (let j = 0; j < n; j++, i++) d[i] = zz(kept[i][1][c] - (j ? kept[i - 1][1][c] : 0));
    let best = 0, bl = Infinity;
    for (let k = 0; k < 8; k++) {
      let l = 0;
      for (const v of d) l += riceLen(v, k);
      if (l < bl) (bl = l), (best = k);
    }
    B.put(best, 3);
    for (const v of d) B.rice(v, best);
  }
  return b64(Uint8Array.from([...out, ...B.bytes()]));
}
/** A field back from encodeField's string (empty: an empty field). */
export function decodeField(s, comps = 3) {
  const F = new Field(comps);
  if (!s) return F;
  const u = unb64(s);
  if (u[0] !== 1 && u[0] !== 2) return F;
  const c = u[1];
  const step = new DataView(u.buffer, u.byteOffset).getFloat32(2, true);
  let i = 6;
  const rd = () => {
    let v = 0, m = 1, b;
    do {
      b = u[i++];
      v += (b & 0x7f) * m;
      m *= 128;
    } while (b & 0x80);
    return v;
  };
  const n = rd();
  const keys = new Array(n);
  const R = new Field(c);
  const val = (b) => (c === 1 ? b / 255 : b * step);
  if (u[0] === 1) {
    let k = 0;
    for (let j = 0; j < n; j++) keys[j] = k += rd();
    for (let j = 0; j < n; j++) {
      const v = R.cellAt(keys[j], true);
      for (let q = 0; q < c; q++) {
        const b = u[i++];
        v[q] = val(c === 1 ? b : b > 127 ? b - 256 : b);
      }
    }
    return R;
  }
  const nr = rd();
  const first = [];
  let end = 0, j = 0;
  for (let r = 0; r < nr; r++) {
    const k0 = end + rd(), len = rd();
    for (let t = 0; t < len; t++) (keys[j + t] = k0 + t), first.push(t === 0);
    j += len;
    end = k0 + len;
  }
  // (the bit stream)
  let byte = i, bit = 0;
  const get = () => {
    const b = (u[byte] >> (7 - bit)) & 1;
    if (++bit === 8) (bit = 0), byte++;
    return b;
  };
  const getN = (nb) => {
    let v = 0;
    for (let t = 0; t < nb; t++) v = (v << 1) | get();
    return v;
  };
  const vals = keys.map(() => new Int16Array(c));
  for (let q = 0; q < c; q++) {
    const k = getN(3);
    for (let t = 0; t < n; t++) {
      let ones = 0;
      while (ones < 24 && get()) ones++;
      const v = ones === 24 ? getN(16) : (ones << k) | (k ? getN(k) : 0);
      vals[t][q] = unzz(v) + (first[t] ? 0 : vals[t - 1][q]);
    }
  }
  for (let t = 0; t < n; t++) {
    const v = R.cellAt(keys[t], true);
    for (let q = 0; q < c; q++) v[q] = val(vals[t][q]);
  }
  return R;
}

/* ---------- the document: layers, the mask, the history ---------- */
const MAX_LAYERS = 8;
const MAX_HISTORY = 64;
/**
 * A body's sculpt as saved (sim/body.js `B.sculpt`): { layers: [{ name, k, d (encodeField) }],
 * mask?, maskInv? }; null when nothing is sculpted. Strings are kept as they are (validated as base64).
 */
export function normalizeSculpt(S) {
  if (!S || typeof S !== 'object' || !Array.isArray(S.layers)) return null;
  const ok = (d) => typeof d === 'string' && /^[A-Za-z0-9+/=]*$/.test(d);
  const layers = S.layers
    .filter((l) => l && ok(l.d ?? ''))
    .slice(0, MAX_LAYERS)
    .map((l, i) => ({ name: String(l.name ?? `Layer ${i + 1}`).slice(0, 40), k: Math.round(Math.max(0, Math.min(2, Number.isFinite(l.k) ? l.k : 1)) * 100) / 100, d: l.d ?? '' }));
  const mask = ok(S.mask ?? '') ? S.mask ?? '' : '';
  if (!layers.some((l) => l.d) && !mask) return null;
  return { layers, ...(mask ? { mask } : {}), ...(S.maskInv && mask ? { maskInv: true } : {}) };
}
/** Its size as saved (bytes of the JSON of its strings). */
export const sculptBytes = (S) => (S ? JSON.stringify(S).length : 0);
/** A short key (for caching the baked surface): a hash of its layers and strengths. */
export function sculptKey(S) {
  if (!S) return '';
  let h = 2166136261;
  const s = S.layers.map((l) => l.k + ':' + l.d).join('|');
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + '.' + s.length;
}

/** The sculpt being edited: decoded layers, the mask, undo and redo. */
export class SculptDoc {
  constructor(S = null) {
    const N = normalizeSculpt(S);
    this.layers = (N?.layers ?? []).map((l) => ({ name: l.name, k: l.k, field: decodeField(l.d) }));
    if (!this.layers.length) this.layers.push({ name: 'Layer 1', k: 1, field: new Field(3) });
    this.active = this.layers.length - 1;
    this.mask = decodeField(N?.mask ?? '', 1);
    this.maskInv = !!N?.maskInv;
    this.undoStack = [];
    this.redoStack = [];
    this.rec = null;
  }
  /** As saved (normalizeSculpt's form; null: nothing). */
  toJSON() {
    return normalizeSculpt({ layers: this.layers.map((l) => ({ name: l.name, k: l.k, d: encodeField(l.field) })), mask: encodeField(this.mask), maskInv: this.maskInv });
  }
  bytes() {
    return sculptBytes(this.toJSON());
  }
  /** The total offset at a bind-space point (Σ layer × strength), added into out at o. */
  offsetAt(x, y, z, out, o = 0) {
    for (const l of this.layers) if (l.k) l.field.sample(x, y, z, out, o, l.k);
  }
  /** The mask at a point (0 free .. 1 held), inversion applied. */
  maskAt(x, y, z) {
    const t = [0];
    this.mask.sample(x, y, z, t, 0, 1);
    const m = Math.min(1, Math.max(0, t[0]));
    return this.maskInv ? 1 - m : m;
  }
  /* --- layers (each an undoable step) --- */
  addLayer(name = `Layer ${this.layers.length + 1}`) {
    if (this.layers.length >= MAX_LAYERS) return null;
    const L = { name, k: 1, field: new Field(3) };
    const at = this.layers.length, prev = this.active;
    this.op(() => (this.layers.splice(at, 1), (this.active = prev)), () => (this.layers.splice(at, 0, L), (this.active = at)));
    return L;
  }
  removeLayer(i) {
    if (this.layers.length <= 1 || !this.layers[i]) return;
    const L = this.layers[i], prev = this.active;
    this.op(() => (this.layers.splice(i, 0, L), (this.active = prev)), () => (this.layers.splice(i, 1), (this.active = Math.min(this.active, this.layers.length - 1))));
  }
  setStrength(i, k) {
    const L = this.layers[i];
    if (!L) return;
    const was = L.k;
    k = Math.max(0, Math.min(2, k));
    const top = this.undoStack[this.undoStack.length - 1];
    // (one slider drag: one step)
    if (top?.kind === 'k' + i) {
      top.redo = () => (L.k = k);
      L.k = k;
      return;
    }
    this.op(() => (L.k = was), () => (L.k = k), 'k' + i);
  }
  renameLayer(i, name) {
    if (this.layers[i]) this.layers[i].name = String(name).slice(0, 40);
  }
  /* --- the mask --- */
  invertMask() {
    this.op(() => (this.maskInv = !this.maskInv), () => (this.maskInv = !this.maskInv));
  }
  clearMask() {
    const m = this.mask.clone(), inv = this.maskInv;
    this.op(() => ((this.mask = m), (this.maskInv = inv)), () => (this.mask.clear(), (this.maskInv = false)));
  }
  /* --- history --- */
  op(undo, redo, kind = '') {
    redo();
    this.undoStack.push({ undo, redo, kind });
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack.length = 0;
  }
  /** A stroke begins: what its cells were, recorded as it first touches them. */
  begin() {
    this.rec = { cells: new Map(), mask: new Map() };
  }
  /** (a cell about to change: its value before the stroke kept) */
  touch(field, key) {
    if (!this.rec) return;
    const m = field === this.mask ? this.rec.mask : this.rec.cells;
    if (m.has(key)) return;
    const v = field.cellAt(key);
    m.set(key, { field, was: v ? v.slice() : null });
  }
  end() {
    const R = this.rec;
    this.rec = null;
    if (!R || (!R.cells.size && !R.mask.size)) return false;
    const entries = [...R.cells, ...R.mask].map(([key, { field, was }]) => ({ field, key, was, now: field.cellAt(key)?.slice() ?? null }));
    const put = (which) => {
      for (const e of entries) {
        const v = e.field.cellAt(e.key, true);
        if (e[which]) v.set(e[which]);
        else v.fill(0);
      }
    };
    this.undoStack.push({ undo: () => put('was'), redo: () => put('now'), kind: 'stroke', cells: entries.map((e) => e.key) });
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack.length = 0;
    return true;
  }
  undo() {
    const e = this.undoStack.pop();
    if (!e) return null;
    e.undo();
    this.redoStack.push(e);
    return e;
  }
  redo() {
    const e = this.redoStack.pop();
    if (!e) return null;
    e.redo();
    this.undoStack.push(e);
    return e;
  }
}

/* ---------- symmetry ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nz = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const perp = (v, u) => nz(sub(v, u.map((x) => x * dot(v, u))));
/** An arm bone's frame: origin, along, towards its bend, across (sim/bodyLayers.js armFrames). */
function armFrame(A, fore) {
  if (!fore) return { o: A.S, u: A.u, b: A.b, c: cross(A.u, A.b), l: A.lu };
  const b = perp(A.u.map((x) => -x), A.f);
  return { o: A.E, u: A.f, b, c: cross(A.f, b), l: A.lf };
}
/**
 * A dab mirrored across the body's middle: { p, n, d? } (bind space; d a grab's move). g: where the
 * vertex is ([region, along]: an arm (1) or a hand (4) mapped onto the other arm by its frame);
 * F: sim/bodyLayers.js armFrames.
 */
export function mirrorHit(p, n, g, F, d = null) {
  const rg = Math.round(g?.[0] ?? 0);
  if ((rg === 1 || rg === 4) && F) {
    const s = p[0] < 0 ? 'R' : 'L', o = s === 'R' ? 'L' : 'R';
    const fore = rg === 4 || (g[1] ?? 0) >= 1;
    const a = armFrame(F[s], fore), b = armFrame(F[o], fore);
    const loc = (v) => [dot(v, a.u), dot(v, a.b), dot(v, a.c)];
    const glob = (q) => [0, 1, 2].map((i) => b.u[i] * q[0] + b.b[i] * q[1] - b.c[i] * q[2]);
    const lp = loc(sub(p, a.o));
    const k = b.l / a.l;
    const P = glob([lp[0] * k, lp[1], lp[2]]).map((x, i) => x + b.o[i]);
    return { p: P, n: nz(glob(loc(n))), ...(d ? { d: glob(loc(d)) } : {}) };
  }
  return { p: [-p[0], p[1], p[2]], n: [-n[0], n[1], n[2]], ...(d ? { d: [-d[0], d[1], d[2]] } : {}) };
}

/* ---------- the surface baked: layers and sculpt on a mesh's vertices ---------- */
/**
 * Each vertex's share of the layers' channels (Uint8Array n × NCH, /255): worked out once per base
 * mesh (shared by every body). base, nrm: positions and normals (bind space); aG: [region, along] per
 * vertex (operator/rig.js), or none (all trunk); F: armFrames; index: the mesh's triangles (the
 * shares then evened over its neighbours a few times: no step where a vertex's region changes, at
 * the shoulder's cap or a hem).
 */
export function surfaceBasis(base, nrm, aG, F, index = null, passes = 4) {
  const n = base.length / 3;
  const W = new Uint8Array(n * NCH);
  const w = new Float32Array(NCH);
  const p = [0, 0, 0], q = [0, 0, 0], g = [0, 0];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) (p[k] = base[i * 3 + k]), (q[k] = nrm[i * 3 + k]);
    g[0] = aG ? aG[i * 2] : 0;
    g[1] = aG ? aG[i * 2 + 1] : 0;
    surfaceWeights(p, q, g, F, w);
    for (let c = 0; c < NCH; c++) W[i * NCH + c] = Math.round(w[c] * 255);
  }
  if (index && passes > 0) {
    // (each vertex's shares averaged with its neighbours', on the mesh's edges)
    const sum = new Float32Array(n * NCH), cnt = new Uint16Array(n);
    for (let p = 0; p < passes; p++) {
      sum.fill(0);
      cnt.fill(0);
      for (let t = 0; t < index.length; t += 3)
        for (let e = 0; e < 3; e++) {
          const a = index[t + e], b = index[t + ((e + 1) % 3)];
          for (let c = 0; c < NCH; c++) (sum[a * NCH + c] += W[b * NCH + c]), (sum[b * NCH + c] += W[a * NCH + c]);
          cnt[a]++;
          cnt[b]++;
        }
      for (let i = 0; i < n; i++) if (cnt[i]) for (let c = 0; c < NCH; c++) W[i * NCH + c] = Math.round(0.5 * W[i * NCH + c] + (0.5 * sum[i * NCH + c]) / cnt[i]);
    }
  }
  return W;
}
/**
 * Where each vertex of a base mesh reads the sculpt and the layers' shares (Float32Array n × 3, bind
 * space): on the bare body's skin under it. depth: per vertex, how far it is out from the skin (m: a
 * garment's, operator/rig.js geometry userData.skinDepth), or one depth for all (inward); none: the
 * vertex itself (the skin's own mesh).
 */
export function anchorsOf(base, nrm, depth = null, inward = 0) {
  const n = base.length / 3;
  if (!depth && !inward) return base;
  const out = new Float32Array(base.length);
  for (let i = 0; i < n; i++) {
    const d = depth ? Math.max(-0.015, Math.min(0.09, depth[i])) : inward;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = base[i * 3 + k] - nrm[i * 3 + k] * d;
  }
  return out;
}
/**
 * The directions the layers move the vertices along: the normals evened over the mesh's neighbours
 * (passes), so a small pit or bump (the navel, a knuckle) does not fold in on itself when muscle and
 * fat move the surface out by centimetres.
 */
export function smoothDirs(nrm, index, passes = 6) {
  const n = nrm.length / 3;
  let a = Float32Array.from(nrm), b = new Float32Array(nrm.length);
  for (let p = 0; p < passes; p++) {
    b.set(a);
    for (let t = 0; t < index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const i = index[t + e] * 3, j = index[t + ((e + 1) % 3)] * 3;
        for (let k = 0; k < 3; k++) (b[i + k] += a[j + k]), (b[j + k] += a[i + k]);
      }
    for (let i = 0; i < n; i++) {
      const o = i * 3, l = Math.hypot(b[o], b[o + 1], b[o + 2]) || 1;
      for (let k = 0; k < 3; k++) b[o + k] /= l;
    }
    [a, b] = [b, a];
  }
  return a;
}
/** Each vertex's area-weighted normal from the mesh (Float32Array n × 3, unit). */
export function meshNormals(pos, index, out = new Float32Array(pos.length)) {
  out.fill(0);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz2 = ux * vy - uy * vx;
    for (const o of [a, b, c]) (out[o] += nx), (out[o + 1] += ny), (out[o + 2] += nz2);
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    out[i] /= l;
    out[i + 1] /= l;
    out[i + 2] /= l;
  }
  return out;
}
/**
 * The surface for a body on a mesh: { pos (Float32Array n × 3: bind positions moved by the layers
 * along their normals and by the sculpt's offsets), nrm (unit normals: the base's turned by what the
 * move did to the mesh's own), layer (the layers' part of the move) }.
 * M: { base, nrm, index, W (surfaceBasis), meshN (meshNormals of base), at (anchorsOf: where each vertex
 * reads the sculpt, on the skin under it; none: the vertex) }; V: sim/bodyLayers.js surfaceValues (null:
 * none); doc: a SculptDoc, or decoded layers [{ k, field }] (none: no sculpt).
 */
/** The neck's seam (m, the bind pose): the layers fade out from [0] to [1], none to [1] + 5 cm, back by [2]. */
export const NECK_SEAM = [1.38, 1.45, 1.56];
/**
 * (FEAT-495, WP-SCRIPTRUN4) How far round the neck's axis the seam's hold reaches (m, bind): whole within [0], none past [1],
 * eased between (bodySculpt.json neckSeam.r). It ended at 11 cm at once: on a slim woman (her neck, shoulders and back
 * well under the average) the skin past it sank by millimetres and the skin inside it did not, a saw-tooth ring round the
 * neck's base along the vertices either side of that radius, its shading broken there too.
 */
export const NECK_SEAM_R = SCULPT_RULES.neckSeam?.r ?? [0.11, 0.11];
const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export function bakeSurface(M, V, doc) {
  const n = M.base.length / 3;
  const pos = new Float32Array(M.base);
  const layer = new Float32Array(n * 3);
  const w = new Float32Array(NCH);
  const layers = doc ? (doc.layers ?? doc) : null;
  const at = M.at ?? M.base;
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    if (V) {
      for (let c = 0; c < NCH; c++) w[c] = M.W[i * NCH + c] / 255;
      let d = surfaceOffset(w, V);
      // (where his body meets his head's own mesh at the neck, both sides of the seam held to the base: a
      // thinned neck (the skinny man, the woman) opened a dark gap there, a thick one a step)
      const sy = M.base[o + 1], sr = Math.hypot(M.base[o], M.base[o + 2] - 0.005);
      if (sy > NECK_SEAM[0] && sy < NECK_SEAM[2] && sr < NECK_SEAM_R[1]) {
        const f = sy < NECK_SEAM[1] ? 1 - smooth01((sy - NECK_SEAM[0]) / (NECK_SEAM[1] - NECK_SEAM[0])) : sy > NECK_SEAM[1] + 0.05 ? smooth01((sy - NECK_SEAM[1] - 0.05) / (NECK_SEAM[2] - NECK_SEAM[1] - 0.05)) : 0;
        const out = NECK_SEAM_R[1] > NECK_SEAM_R[0] ? smooth01((sr - NECK_SEAM_R[0]) / (NECK_SEAM_R[1] - NECK_SEAM_R[0])) : 0;
        d *= f + (1 - f) * out;
      }
      const dn = M.dn ?? M.nrm;
      for (let k = 0; k < 3; k++) layer[o + k] = dn[o + k] * d;
    }
    if (layers) for (const l of layers) if (l.k) l.field.sample(at[o], at[o + 1], at[o + 2], pos, o, l.k);
    for (let k = 0; k < 3; k++) pos[o + k] += layer[o + k];
  }
  return { pos, nrm: turnNormals(M, pos), layer };
}
/** The base normals turned by what the move did to the mesh's own (keeps the sculpt's smooth normals). */
export function turnNormals(M, pos, out = new Float32Array(pos.length), idx = null, scratch = null) {
  const mn = scratch ?? meshNormals(pos, M.index);
  const one = (o) => {
    const x = M.nrm[o] + mn[o] - M.meshN[o], y = M.nrm[o + 1] + mn[o + 1] - M.meshN[o + 1], z = M.nrm[o + 2] + mn[o + 2] - M.meshN[o + 2];
    const l = Math.hypot(x, y, z) || 1;
    out[o] = x / l;
    out[o + 1] = y / l;
    out[o + 2] = z / l;
  };
  if (idx) for (const i of idx) one(i * 3);
  else for (let o = 0; o < pos.length; o += 3) one(o);
  return out;
}

/* ---------- the session: brushes on the displayed meshes ---------- */
/** A displayed mesh for the session: the bake's arrays, its neighbours and a grid to find what is under the brush. */
export function makePart(M, baked) {
  const n = M.base.length / 3;
  // neighbours and the triangles round each vertex (CSR)
  const deg = new Uint32Array(n + 1), tdeg = new Uint32Array(n + 1);
  const I = M.index;
  for (let t = 0; t < I.length; t++) (deg[I[t] + 1] += 2), (tdeg[I[t] + 1] += 1);
  for (let i = 0; i < n; i++) (deg[i + 1] += deg[i]), (tdeg[i + 1] += tdeg[i]);
  const nb = new Uint32Array(deg[n]), tri = new Uint32Array(tdeg[n]);
  const fill = deg.slice(), tfill = tdeg.slice();
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + ((e + 1) % 3)], c = I[t + ((e + 2) % 3)];
      nb[fill[a]++] = b;
      nb[fill[a]++] = c;
      tri[tfill[a]++] = t;
    }
  // a grid of 4 cm cells over the base positions
  const G = 0.04, grid = new Map();
  for (let i = 0; i < n; i++) {
    const k = gk(M.base[i * 3], M.base[i * 3 + 1], M.base[i * 3 + 2], G);
    let a = grid.get(k);
    if (!a) grid.set(k, (a = []));
    a.push(i);
  }
  return { M, n, pos: baked.pos, nrm: baked.nrm, layer: baked.layer, nbOff: deg, nb, triOff: tdeg, tri, grid, G, mn: meshNormals(baked.pos, M.index) };
}
const gk = (x, y, z, G) => Math.floor(x / G) + 1000 * (Math.floor(y / G) + 1000 * Math.floor(z / G));
/** The vertices of a part within r of p (bind space, on the displayed surface): [index, distance]. */
export const nearVertices = (P, p, r) => near(P, p, r);
function near(P, p, r) {
  const out = [];
  const reach = r + 0.08; // (the base: the displayed surface may be a few cm off it)
  const G = P.G;
  const x0 = Math.floor((p[0] - reach) / G), x1 = Math.floor((p[0] + reach) / G);
  const y0 = Math.floor((p[1] - reach) / G), y1 = Math.floor((p[1] + reach) / G);
  const z0 = Math.floor((p[2] - reach) / G), z1 = Math.floor((p[2] + reach) / G);
  for (let z = z0; z <= z1; z++)
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const a = P.grid.get(x + 1000 * (y + 1000 * z));
        if (!a) continue;
        for (const i of a) {
          const d = Math.hypot(P.pos[i * 3] - p[0], P.pos[i * 3 + 1] - p[1], P.pos[i * 3 + 2] - p[2]);
          if (d < r) out.push([i, d]);
        }
      }
  return out;
}

/**
 * One vertex's move under a brush (shared by the body's sculpt and any mesh's: objects/sculptMesh.js).
 * kind: BRUSH_KEYS; v: the vertex, nv: its normal; c, n: the middle and normal of what the brush covers;
 * step: the dab's depth (radius × 0.2 × strength); s: the strength; w: the vertex's weight (falloff ×
 * mask); avg: its neighbours' middle (smooth); gd: the grab's move. → out ([dx, dy, dz]).
 */
export function brushMove(kind, v, nv, c, n, step, s, w, avg, gd, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  if (kind === 'push' || kind === 'pull') {
    const g = (kind === 'push' ? -1 : 1) * step * w;
    for (let k = 0; k < 3; k++) out[k] = n[k] * g;
  } else if (kind === 'inflate') {
    for (let k = 0; k < 3; k++) out[k] = nv[k] * step * w;
  } else if (kind === 'pinch' || kind === 'crease') {
    const t = sub(c, v);
    const a = dot(t, n);
    for (let k = 0; k < 3; k++) out[k] = (t[k] - n[k] * a) * 0.3 * s * w;
    if (kind === 'crease') for (let k = 0; k < 3; k++) out[k] -= n[k] * step * 0.6 * w * w;
  } else if (kind === 'flatten') {
    const a = dot(sub(v, c), n);
    for (let k = 0; k < 3; k++) out[k] = -n[k] * a * 0.4 * s * w;
  } else if (kind === 'smooth' && avg) {
    for (let k = 0; k < 3; k++) out[k] = (avg[k] - v[k]) * 0.6 * s * w;
  } else if (kind === 'grab' && gd) {
    for (let k = 0; k < 3; k++) out[k] = gd[k] * w;
  }
  return out;
}

/**
 * Brushes on a body's displayed meshes. parts: makePart's (each mesh in bind space, its layers and
 * sculpt baked in); doc: the SculptDoc; F: armFrames (symmetry).
 * stroke(brush, hit, o): one dab. brush: { kind (BRUSH_KEYS, 'mask', 'unmask'), radius (m), strength
 * (0..1), falloff (FALLOFFS), mirror (bool) }; hit: { p, n (bind space, on the displayed surface),
 * g ([region, along] of the vertex under it), d (grab: the move, bind space) }. → the vertices
 * moved, per part (Sets), whose positions and normals in `pos` and `nrm` are new.
 */
export class SculptSession {
  constructor(doc, parts, F = null) {
    this.doc = doc;
    this.parts = parts;
    this.F = F;
    this.grab = null;
  }
  begin() {
    this.doc.begin();
    this.grab = null;
  }
  end() {
    this.grab = null;
    return this.doc.end();
  }
  stroke(brush, hit) {
    const dabs = [hit];
    if (brush.mirror && Math.abs(hit.p[0]) > 0.004) dabs.push({ ...hit, ...mirrorHit(hit.p, hit.n, hit.g, this.F, hit.d) });
    const changed = this.parts.map(() => new Set());
    dabs.forEach((h, j) => this.dab(brush, h, changed, j));
    return changed;
  }
  dab(brush, h, changed, which) {
    const doc = this.doc;
    const R = brush.radius, s = brush.strength ?? 0.5;
    const fall = FALLOFFS[brush.falloff] ?? FALLOFFS.smooth;
    const kind = brush.kind;
    // the vertices under it, and their weights
    let under;
    if (kind === 'grab') {
      // (the grab holds what it took at the stroke's start)
      this.grab ??= [];
      if (!this.grab[which]) this.grab[which] = this.parts.map((P) => near(P, h.p, R).map(([i, d]) => [i, fall(d / R) * (1 - doc.maskAt(P.M.base[i * 3], P.M.base[i * 3 + 1], P.M.base[i * 3 + 2]))]));
      under = this.grab[which];
    } else under = this.parts.map((P) => near(P, h.p, R).map(([i, d]) => [i, fall(d / R)]));
    if (kind === 'mask' || kind === 'unmask') {
      // the mask painted (on the lattice: where the brush is)
      const val = kind === 'mask' ? 1 : 0;
      under.forEach((U, pi) => {
        const P = this.parts[pi];
        for (const [i, w] of U) {
          const b = P.M.base;
          this.splat(doc.mask, b[i * 3], b[i * 3 + 1], b[i * 3 + 2], null, w * Math.max(0.2, s), val);
          changed[pi].add(i);
        }
      });
      return;
    }
    // the plane under it (flatten, pinch): the weighted middle and normal of what it covers
    const c = [0, 0, 0], N = [0, 0, 0];
    let ws = 0;
    under.forEach((U, pi) => {
      const P = this.parts[pi];
      for (const [i, w] of U) {
        for (let k = 0; k < 3; k++) (c[k] += P.pos[i * 3 + k] * w), (N[k] += P.nrm[i * 3 + k] * w);
        ws += w;
      }
    });
    if (!ws) return;
    for (let k = 0; k < 3; k++) c[k] /= ws;
    const n = Math.hypot(...N) > 1e-6 ? nz(N) : nz(h.n);
    const L = doc.layers[doc.active];
    if (!L || !L.k) return;
    // (a dab at the default radius and strength moves the middle ~4 mm: a stroke reads at once)
    const step = R * 0.2 * s;
    const d = [0, 0, 0];
    // each vertex's change (on the displayed surface), then into the active layer's lattice
    const acc = new Map();
    under.forEach((U, pi) => {
      const P = this.parts[pi];
      for (const [i, w0] of U) {
        const o = i * 3;
        const m = kind === 'grab' ? 1 : 1 - doc.maskAt(P.M.base[o], P.M.base[o + 1], P.M.base[o + 2]);
        const w = w0 * m;
        if (w <= 1e-4) continue;
        const v = [P.pos[o], P.pos[o + 1], P.pos[o + 2]];
        let avg = null;
        if (kind === 'smooth') {
          let cnt = 0;
          avg = [0, 0, 0];
          for (let e = P.nbOff[i]; e < P.nbOff[i + 1]; e++) {
            const j = P.nb[e] * 3;
            for (let k = 0; k < 3; k++) avg[k] += P.pos[j + k];
            cnt++;
          }
          if (!cnt) continue;
          for (let k = 0; k < 3; k++) avg[k] /= cnt;
        }
        brushMove(kind, v, [P.nrm[o], P.nrm[o + 1], P.nrm[o + 2]], c, n, step, s, w, avg, h.d, d);
        if (!d[0] && !d[1] && !d[2]) continue;
        // (the layer's strength: what it moves shows × k)
        const at = P.M.at ?? P.M.base;
        this.gather(acc, at[o], at[o + 1], at[o + 2], d, 1 / L.k);
      }
    });
    // the lattice's cells: each the weighted mean of what its vertices asked
    for (const [key, a] of acc) {
      doc.touch(L.field, key);
      const v = L.field.cellAt(key, true);
      for (let k = 0; k < 3; k++) v[k] += a[k] / a[3];
    }
    // the vertices re-read from the lattice (those under the brush and a cell round it)
    this.refresh(h.p, R + LAT.H * 2, changed);
  }
  /** (a vertex's change spread to its 8 cells by the trilinear weights) */
  gather(acc, x, y, z, d, k) {
    const fx = (x - LAT.O[0]) / LAT.H, fy = (y - LAT.O[1]) / LAT.H, fz = (z - LAT.O[2]) / LAT.H;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const tx = fx - ix, ty = fy - iy, tz = fz - iz;
    for (let c = 0; c < 8; c++) {
      const dx = c & 1, dy = (c >> 1) & 1, dz = c >> 2;
      const X = ix + dx, Y = iy + dy, Z = iz + dz;
      if (X < 0 || Y < 0 || Z < 0 || X >= LAT.NX || Y >= LAT.NY || Z >= LAT.NZ) continue;
      const w = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz);
      if (w < 1e-4) continue;
      const key = Field.key(X, Y, Z);
      let a = acc.get(key);
      if (!a) acc.set(key, (a = [0, 0, 0, 0]));
      for (let q = 0; q < 3; q++) a[q] += w * d[q] * k;
      a[3] += w;
    }
  }
  /** (the mask painted towards val at a point, by w) */
  splat(F, x, y, z, _d, w, val) {
    const fx = (x - LAT.O[0]) / LAT.H, fy = (y - LAT.O[1]) / LAT.H, fz = (z - LAT.O[2]) / LAT.H;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    for (let c = 0; c < 8; c++) {
      const X = ix + (c & 1), Y = iy + ((c >> 1) & 1), Z = iz + (c >> 2);
      if (X < 0 || Y < 0 || Z < 0 || X >= LAT.NX || Y >= LAT.NY || Z >= LAT.NZ) continue;
      const key = Field.key(X, Y, Z);
      this.doc.touch(F, key);
      const v = F.cellAt(key, true);
      if (!v) continue;
      const want = this.doc.maskInv ? 1 - val : val;
      v[0] += (want - v[0]) * Math.min(1, w);
    }
  }
  /** After an undo or redo: the vertices round the lattice cells it changed re-read (all of them, for a layer's step). */
  refreshCells(keys) {
    if (!keys?.length) return this.refresh(null);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const key of keys) {
      const ix = key % LAT.NX, r = (key - ix) / LAT.NX, iy = r % LAT.NY, iz = (r - iy) / LAT.NY;
      [ix, iy, iz].forEach((v, k) => {
        const x = LAT.O[k] + v * LAT.H;
        lo[k] = Math.min(lo[k], x);
        hi[k] = Math.max(hi[k], x);
      });
    }
    const c = lo.map((v, k) => (v + hi[k]) / 2);
    return this.refresh(c, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + LAT.H * 3);
  }
  /** The vertices within r of p (bind space) re-read: their positions from the layers and the sculpt, their normals turned. */
  refresh(p, r, changed = this.parts.map(() => new Set())) {
    const off = [0, 0, 0];
    this.parts.forEach((P, pi) => {
      const ids = p ? near(P, p, r).map(([i]) => i) : Array.from({ length: P.n }, (_, i) => i);
      if (!ids.length) return;
      const M = P.M, at = M.at ?? M.base;
      for (const i of ids) {
        const o = i * 3;
        off[0] = off[1] = off[2] = 0;
        this.doc.offsetAt(at[o], at[o + 1], at[o + 2], off, 0);
        for (let k = 0; k < 3; k++) P.pos[o + k] = M.base[o + k] + P.layer[o + k] + off[k];
        changed[pi].add(i);
      }
      // the mesh's normals round what moved (its triangles), then the displayed normals turned by them
      const ring = new Set();
      for (const i of ids) for (let e = P.nbOff[i]; e < P.nbOff[i + 1]; e++) ring.add(P.nb[e]);
      for (const i of ids) ring.add(i);
      for (const i of ring) P.mn[i * 3] = P.mn[i * 3 + 1] = P.mn[i * 3 + 2] = 0;
      const I = M.index, pos = P.pos;
      const tris = new Set();
      for (const i of ring) for (let e = P.triOff[i]; e < P.triOff[i + 1]; e++) tris.add(P.tri[e]);
      for (const t of tris) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz2 = ux * vy - uy * vx;
        for (const q of [a, b, c]) if (ring.has(q / 3)) (P.mn[q] += nx), (P.mn[q + 1] += ny), (P.mn[q + 2] += nz2);
      }
      for (const i of ring) {
        const o = i * 3;
        const l = Math.hypot(P.mn[o], P.mn[o + 1], P.mn[o + 2]) || 1;
        P.mn[o] /= l;
        P.mn[o + 1] /= l;
        P.mn[o + 2] /= l;
        changed[pi].add(i);
      }
      turnNormals(M, P.pos, P.nrm, ring, P.mn);
    });
    return changed;
  }
}
