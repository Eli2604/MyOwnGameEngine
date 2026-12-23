/**
 * The modifier stack (FEAT-143): an object's operations kept as a list, not done to its mesh. The mesh edited and
 * sculpted (its base) stays as it is; what is shown, saved for the world and made into LOD levels is the base with
 * each modifier that is on applied in turn. Plain data, in a browser and in node:
 *
 *   modifier   { id, kind, on, ...its parameters }   (normalizeModifier fills what is missing)
 *   stack      [modifier, …]                         kept in the object's entry: entry.design.modifiers
 *
 * The kinds (MODIFIERS): mirror, array, bevel, boolean (a primitive, or an object of the library: a live tool, read
 * again when it changes), subdivide (Loop, or plain), solidify, decimate, remesh (voxel), displace (by noise, ridges,
 * waves, or its own texture), smooth, weld.
 *
 *   evaluateStack(base, stack, ctx) → { mesh, steps: [{ id, kind, faces, ms, error? }] }   (async: a boolean, a
 *       remesh may run in a worker; ctx: { objects: Map(id → mesh) the boolean's tools, boolean(a, b, op),
 *       remesh(mesh, opts), cache: a StackCache, maxFaces, upTo (how many of the stack) })
 *   applyModifier(base, stack, k, ctx) → { mesh, stack }   the modifiers up to k baked into the base, taken out
 *   editStack(stack, action) → stack                        add, set, remove, move, toggle (the assistant's, the panel's)
 *   meshKey(m)                                              a hash of a mesh's arrays (what the cache keys on)
 *
 * A modifier that fails is passed over (its step says why): a stack never leaves an object with nothing.
 */
import { cloneMesh, meshBounds, transformMesh, weldMap, primitive, defaultRegion, PRIMITIVES } from './design.js';
import { mirror as mirrorMesh, loopCut, dropDegenerate, compact, bevelEdges } from './meshEdit.js';
import { booleanMesh, weldNear } from './csg.js';
import { decimate as decimateMesh } from './decimate.js';

const AXES = { x: 0, y: 1, z: 2 };
const AXIS_OPTS = { x: 'X', y: 'Y', z: 'Z' };

/**
 * The kinds: their label, what they do, and their parameters ({ type: num | int | bool | pick | vec | text, def,
 * min, max, step, opts, label }).
 */
export const MODIFIERS = {
  mirror: { label: 'Mirror', note: 'its other half made from this one, across an axis through its origin', params: {
    axis: { type: 'pick', def: 'x', opts: AXIS_OPTS, label: 'Axis' },
    bisect: { type: 'bool', def: true, label: 'Cut at the middle first' },
    flip: { type: 'bool', def: false, label: 'Keep the − side' },
    weld: { type: 'num', def: 0.001, min: 0, max: 0.1, step: 0.001, label: 'Join within (m)' },
  } },
  array: { label: 'Array', note: 'copies of it in a row (or round its upright axis)', params: {
    count: { type: 'int', def: 3, min: 1, max: 64, label: 'Copies' },
    axis: { type: 'pick', def: 'x', opts: AXIS_OPTS, label: 'Along' },
    gap: { type: 'num', def: 0.05, min: -10, max: 100, step: 0.01, label: 'Gap (m)' },
    turn: { type: 'num', def: 0, min: -360, max: 360, step: 1, label: 'Turn each (°, about y: round, not in a row)' },
  } },
  bevel: { label: 'Bevel', note: 'its sharp edges chamfered', params: {
    amount: { type: 'num', def: 0.02, min: 0.0005, max: 1, step: 0.005, label: 'Width (m)' },
    angle: { type: 'num', def: 30, min: 1, max: 179, step: 1, label: 'Edges sharper than (°)' },
  } },
  boolean: { label: 'Boolean', note: 'a shape or another object added, cut away or intersected, live', params: {
    op: { type: 'pick', def: 'subtract', opts: { add: 'Add', subtract: 'Subtract', intersect: 'Intersect' }, label: 'Operation' },
    tool: { type: 'pick', def: 'sphere', opts: { ...Object.fromEntries(Object.entries(PRIMITIVES).filter(([k]) => k !== 'plane')), object: 'An object of the library' }, label: 'Tool' },
    object: { type: 'text', def: '', label: 'Object (its id)' },
    size: { type: 'num', def: 0.5, min: 0.001, max: 100, step: 0.01, label: 'Size (m)' },
    at: { type: 'vec', def: [0, 0.5, 0], step: 0.01, label: 'At (m)' },
    rot: { type: 'vec', def: [0, 0, 0], step: 1, label: 'Turned (°)' },
  } },
  subdivide: { label: 'Subdivide', note: 'each face made four, smoothed (Loop) or not', params: {
    levels: { type: 'int', def: 1, min: 1, max: 4, label: 'Levels' },
    smooth: { type: 'bool', def: true, label: 'Smooth' },
  } },
  solidify: { label: 'Solidify', note: 'a thin surface given a thickness (a shell, its rims closed)', params: {
    thickness: { type: 'num', def: 0.02, min: -1, max: 1, step: 0.005, label: 'Thickness (m)' },
    offset: { type: 'num', def: -1, min: -1, max: 1, step: 0.1, label: 'Offset (−1 in, 1 out)' },
    rim: { type: 'bool', def: true, label: 'Close the rims' },
  } },
  decimate: { label: 'Decimate', note: 'fewer faces, its uv kept', params: {
    ratio: { type: 'num', def: 0.5, min: 0.01, max: 1, step: 0.05, label: 'Faces kept (share)' },
  } },
  remesh: { label: 'Remesh', note: 'remade closed, of even faces, at a voxel size', params: {
    voxel: { type: 'num', def: 0, min: 0, max: 1, step: 0.005, label: 'Voxel (m; 0: its size / 32)' },
  } },
  displace: { label: 'Displace', note: 'its surface pushed along its normals by a map', params: {
    map: { type: 'pick', def: 'noise', opts: { noise: 'Noise', ridges: 'Ridges', waves: 'Waves', texture: 'Its texture (brightness)' }, label: 'Map' },
    strength: { type: 'num', def: 0.02, min: -1, max: 1, step: 0.005, label: 'Strength (m)' },
    scale: { type: 'num', def: 0.2, min: 0.001, max: 100, step: 0.01, label: 'Feature size (m)' },
    seed: { type: 'int', def: 1, min: 0, max: 9999, label: 'Seed' },
    along: { type: 'pick', def: 'normal', opts: { normal: 'Its normals', x: 'X', y: 'Y', z: 'Z' }, label: 'Along' },
  } },
  smooth: { label: 'Smooth', note: 'its points eased towards their neighbours', params: {
    iterations: { type: 'int', def: 2, min: 1, max: 50, label: 'Times' },
    factor: { type: 'num', def: 0.5, min: 0, max: 1, step: 0.05, label: 'Factor' },
    rims: { type: 'bool', def: false, label: 'Its open rims too' },
  } },
  weld: { label: 'Weld', note: 'points closer than a distance made one (its uv seams kept)', params: {
    distance: { type: 'num', def: 0.001, min: 0, max: 1, step: 0.0005, label: 'Within (m)' },
  } },
};
export const MODIFIER_KINDS = Object.keys(MODIFIERS);
/** The most faces a stack makes (a step that would make more is passed over). */
export const MAX_FACES = 1500000;

let SEQ = 0;
const newModId = (kind) => `${kind}-${Date.now().toString(36)}${(SEQ++).toString(36)}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A modifier with every parameter (its kind's defaults where missing or wrong). null: no such kind. */
export function normalizeModifier(d = {}) {
  const K = MODIFIERS[d?.kind];
  if (!K) return null;
  const out = { id: typeof d.id === 'string' && d.id ? d.id : newModId(d.kind), kind: d.kind, on: d.on !== false };
  if (typeof d.name === 'string' && d.name.trim()) out.name = d.name.trim().slice(0, 60);
  for (const [k, P] of Object.entries(K.params)) {
    const v = d[k];
    if (P.type === 'num') out[k] = Number.isFinite(+v) && v !== null && v !== '' ? clamp(+v, P.min ?? -Infinity, P.max ?? Infinity) : P.def;
    else if (P.type === 'int') out[k] = Number.isFinite(+v) && v !== null && v !== '' ? clamp(Math.round(+v), P.min ?? -Infinity, P.max ?? Infinity) : P.def;
    else if (P.type === 'bool') out[k] = typeof v === 'boolean' ? v : P.def;
    else if (P.type === 'pick') out[k] = Object.hasOwn(P.opts, v) ? v : P.def;
    else if (P.type === 'vec') out[k] = Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(+x)) ? v.map(Number) : P.def.slice();
    else out[k] = typeof v === 'string' ? v : P.def;
  }
  // (a boolean given an object: its tool is the object)
  if (d.kind === 'boolean' && out.object && d.tool == null) out.tool = 'object';
  return out;
}
/** A stack: its modifiers normalized (unknown kinds dropped, ids made unique). */
export function normalizeStack(S) {
  const seen = new Set();
  const out = [];
  for (const d of Array.isArray(S) ? S : []) {
    const m = normalizeModifier(d);
    if (!m) continue;
    if (seen.has(m.id)) m.id = newModId(m.kind);
    seen.add(m.id);
    out.push(m);
  }
  return out;
}
/** Has the stack anything that changes the mesh? */
export const stackActive = (S) => Array.isArray(S) && S.some((m) => m && m.on !== false && MODIFIERS[m.kind]);
/** A modifier's line: its kind, its main values. */
export function describeModifier(m) {
  const K = MODIFIERS[m.kind];
  if (!K) return String(m.kind);
  const v = {
    mirror: () => `${m.axis}${m.bisect ? ', cut' : ''}`,
    array: () => `${m.count} along ${m.axis}${m.turn ? `, ${m.turn}° each` : ''}`,
    bevel: () => `${m.amount} m over ${m.angle}°`,
    boolean: () => `${m.op} ${m.tool === 'object' ? m.object || '(no object)' : m.tool} ${m.size} m`,
    subdivide: () => `${m.levels}× ${m.smooth ? 'smooth' : 'flat'}`,
    solidify: () => `${m.thickness} m`,
    decimate: () => `${Math.round(m.ratio * 100)} %`,
    remesh: () => (m.voxel ? `${m.voxel} m` : 'auto'),
    displace: () => `${m.map} ${m.strength} m`,
    smooth: () => `${m.iterations}× ${m.factor}`,
    weld: () => `${m.distance} m`,
  }[m.kind]?.();
  return `${m.name ?? K.label}${v ? ` (${v})` : ''}${m.on === false ? ' · off' : ''}`;
}

/**
 * The stack changed by an action (the panel's, the assistant's): → a new stack.
 *   { action: 'add', modifier: { kind, … }, at? }   added (at the end, or at `at`)
 *   { action: 'set', index | id, modifier: { … } }   its parameters changed
 *   { action: 'remove', index | id }                taken out
 *   { action: 'move', index | id, to }              moved to `to` (or by: -1 up, 1 down)
 *   { action: 'toggle', index | id, on? }           on or off
 *   { action: 'clear' }                             all taken out
 */
export function editStack(stack, a = {}) {
  const S = normalizeStack(stack);
  const find = () => {
    const k = a.id != null ? S.findIndex((m) => m.id === a.id) : Number.isInteger(+a.index) ? +a.index : -1;
    if (!(k >= 0 && k < S.length)) throw new Error(`No modifier ${a.id ?? a.index} (the stack: ${S.map((m, i) => `${i} ${m.kind}`).join(', ') || 'empty'}).`);
    return k;
  };
  switch (a.action ?? 'add') {
    case 'add': {
      const m = normalizeModifier(a.modifier ?? { kind: a.kind });
      if (!m) throw new Error(`No modifier kind "${a.modifier?.kind ?? a.kind}" (${MODIFIER_KINDS.join(', ')}).`);
      const at = Number.isInteger(+a.at) ? clamp(+a.at, 0, S.length) : S.length;
      S.splice(at, 0, m);
      return S;
    }
    case 'set': {
      const k = find();
      const { id: _i, kind: _k, ...patch } = a.modifier ?? {};
      S[k] = normalizeModifier({ ...S[k], ...patch, ...(patch.object && !patch.tool && S[k].kind === 'boolean' ? { tool: 'object' } : {}) });
      return S;
    }
    case 'remove':
      S.splice(find(), 1);
      return S;
    case 'move': {
      const k = find();
      const to = clamp(a.to != null ? Math.round(+a.to) : k + Math.sign(+a.by || 0), 0, S.length - 1);
      const [m] = S.splice(k, 1);
      S.splice(to, 0, m);
      return S;
    }
    case 'toggle': {
      const k = find();
      S[k] = { ...S[k], on: typeof a.on === 'boolean' ? a.on : !S[k].on };
      return S;
    }
    case 'clear':
      return [];
    default:
      throw new Error(`No action "${a.action}" (add, set, remove, move, toggle, clear).`);
  }
}

/* ---------------- a mesh's key (FNV-1a over its arrays) ---------------- */
function fnv(h, arr) {
  if (!arr) return Math.imul(h ^ 0x9e37, 16777619) >>> 0;
  const n4 = arr.byteOffset % 4 ? 0 : arr.byteLength >> 2;
  const u = new Uint32Array(arr.buffer, arr.byteOffset, n4);
  for (let i = 0; i < n4; i++) h = Math.imul(h ^ u[i], 16777619);
  const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  for (let i = n4 << 2; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619);
  return h >>> 0;
}
/** A key for a mesh's shape and what a modifier carries (positions, faces, regions, uv, colours). */
export function meshKey(m) {
  let h = 2166136261;
  for (const a of [m.pos, m.idx, m.reg, m.uv, m.col]) h = fnv(h, a);
  return `${h.toString(36)}.${m.pos.length}.${m.idx.length}.${m.regions?.length ?? 0}`;
}

/** The results of a stack's steps kept by what made them (the base, the modifiers up to each): only what changed is made again. */
export class StackCache {
  constructor(max = 16) {
    this.max = max;
    this.map = new Map();
  }
  get(k) {
    const v = this.map.get(k);
    if (v) (this.map.delete(k), this.map.set(k, v));
    return v;
  }
  set(k, v) {
    this.map.set(k, v);
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
  clear() {
    this.map.clear();
  }
}

/* ---------------- helpers ---------------- */
/** Its places (weldMap) as compact numbers: { W, placeOf, firsts, np }. */
function placesOf(m) {
  const W = weldMap(m.pos);
  const n = W.length;
  const placeOf = new Int32Array(n);
  const firsts = [];
  for (let i = 0; i < n; i++) {
    if (W[i] === i) (placeOf[i] = firsts.length), firsts.push(i);
    else placeOf[i] = placeOf[W[i]];
  }
  return { W, placeOf, firsts, np: firsts.length };
}
/** The edges between places: key → { a, b, n (faces), opp: [the third place of each face] }. */
function placeEdges(m, placeOf) {
  const E = new Map();
  const I = m.idx;
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = placeOf[I[t + k]], b = placeOf[I[t + ((k + 1) % 3)]], c = placeOf[I[t + ((k + 2) % 3)]];
      if (a === b) continue;
      const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
      const e = E.get(key);
      if (e) (e.n++, e.opp.push(c));
      else E.set(key, { a: Math.min(a, b), b: Math.max(a, b), n: 1, opp: [c] });
    }
  return E;
}
/** Each place's normal (area weighted, unit). */
function placeNormals(m, P) {
  const N = new Float64Array(P.np * 3);
  const p = m.pos, I = m.idx;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) {
      const q = P.placeOf[I[t + k]] * 3;
      (N[q] += nx), (N[q + 1] += ny), (N[q + 2] += nz);
    }
  }
  for (let q = 0; q < N.length; q += 3) {
    const l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1;
    (N[q] /= l), (N[q + 1] /= l), (N[q + 2] /= l);
  }
  return N;
}
/** Meshes of the same regions as one (their vertices after each other). */
function concat(list, like) {
  const nv = list.reduce((s, m) => s + m.pos.length / 3, 0), ni = list.reduce((s, m) => s + m.idx.length, 0);
  const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni), reg = new Uint8Array(ni / 3);
  const uv = like.uv ? new Float32Array(nv * 2) : null, col = like.col ? new Float32Array(nv * 3) : null;
  let v = 0, i = 0;
  for (const m of list) {
    pos.set(m.pos, v * 3);
    if (uv && m.uv) uv.set(m.uv, v * 2);
    if (col && m.col) col.set(m.col, v * 3);
    for (let k = 0; k < m.idx.length; k++) idx[i + k] = m.idx[k] + v;
    reg.set(m.reg, i / 3);
    v += m.pos.length / 3;
    i += m.idx.length;
  }
  return { ...like, pos, idx, reg, uv, col, regions: like.regions.map((r) => ({ ...r })) };
}
const rotY = (deg) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
};
/** three.js's Euler XYZ (degrees) and a move, column-major. */
function eulerMatrix(rot, at, k = [1, 1, 1]) {
  const [x, y, z] = rot.map((d) => (d * Math.PI) / 180);
  const ca = Math.cos(x), sa = Math.sin(x), cb = Math.cos(y), sb = Math.sin(y), cc = Math.cos(z), sc = Math.sin(z);
  const R = [cb * cc, ca * sc + sa * sb * cc, sa * sc - ca * sb * cc, -cb * sc, ca * cc - sa * sb * sc, sa * cc + ca * sb * sc, sb, -sa * cb, ca * cb];
  return [R[0] * k[0], R[1] * k[0], R[2] * k[0], 0, R[3] * k[1], R[4] * k[1], R[5] * k[1], 0, R[6] * k[2], R[7] * k[2], R[8] * k[2], 0, at[0], at[1], at[2], 1];
}

/* ---------------- the modifiers ---------------- */
/** Mirror: (cut at the plane, one side kept,) mirrored, the points on the plane joined to their mirror. */
export function mirrorMod(m, { axis = 'x', bisect = true, flip = false, weld = 0.001 } = {}) {
  const k = AXES[axis] ?? 0;
  let H = m;
  if (bisect) {
    const n = [0, 0, 0];
    n[k] = 1;
    const C = loopCut(m, [0, 0, 0], n);
    delete C.cuts;
    const s = flip ? -1 : 1;
    const eps = Math.max(1e-7, weld * 0.01);
    const idx = [], reg = [];
    for (let t = 0; t < C.idx.length; t += 3) {
      const c = (C.pos[C.idx[t] * 3 + k] + C.pos[C.idx[t + 1] * 3 + k] + C.pos[C.idx[t + 2] * 3 + k]) / 3;
      if (c * s >= -eps) idx.push(C.idx[t], C.idx[t + 1], C.idx[t + 2]), reg.push(C.reg[t / 3]);
    }
    H = compact({ ...C, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg) });
  }
  const n = H.pos.length / 3;
  const M = mirrorMesh(H, axis, true);
  if (weld > 0) {
    const tol = Math.max(weld, 1e-7);
    const map = new Uint32Array(n * 2).map((_, i) => i);
    for (let i = 0; i < n; i++) {
      if (Math.abs(M.pos[i * 3 + k]) > tol) continue;
      M.pos[i * 3 + k] = 0;
      M.pos[(i + n) * 3 + k] = 0;
      map[i + n] = i;
    }
    M.idx = Uint32Array.from(M.idx, (i) => map[i]);
    return dropDegenerate(M);
  }
  return M;
}
/** Array: count copies, each a step along the axis (its size plus the gap), turned about y by turn more. */
export function arrayMod(m, { count = 3, axis = 'x', gap = 0.05, turn = 0 } = {}) {
  const k = AXES[axis] ?? 0;
  const B = meshBounds(m);
  const step = B.size[k] + gap;
  const list = [];
  for (let i = 0; i < count; i++) {
    const c = cloneMesh(m);
    if (turn) transformMesh(c, rotY(turn * i));
    const e = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    e[12 + k] = step * i;
    if (!turn) transformMesh(c, e);
    list.push(c);
  }
  return concat(list, m);
}
/** Bevel: the edges sharper than angle chamfered. */
export function bevelMod(m, { amount = 0.02, angle = 30 } = {}) {
  const R = bevelEdges(m, null, amount, { sharp: angle });
  delete R.bevelled;
  delete R.sel;
  delete R.cuts;
  return R;
}
/** The boolean's tool as a mesh in the object's frame: a primitive, or an object's mesh (its height `size`, its middle at `at`). */
export function booleanTool(mod, { objects = null, regions = 1 } = {}) {
  let T;
  if (mod.tool === 'object') {
    const src = objects?.get?.(mod.object);
    if (!src) throw new Error(mod.object ? `its tool object ${mod.object} is not loaded` : 'no tool object picked');
    const B = meshBounds(src);
    T = cloneMesh(src);
    const s = mod.size / Math.max(1e-6, B.size[1]);
    transformMesh(T, [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -B.center[0] * s, -B.center[1] * s, -B.center[2] * s, 1]);
    T.regions = T.regions.map((r) => ({ ...r }));
    if (mod.op === 'subtract') T = { ...T, reg: new Uint8Array(T.reg.length), regions: [{ ...defaultRegion(regions), name: 'Cut' }] };
  } else {
    T = primitive(mod.tool, { size: mod.size, detail: 0.5 });
    T.regions = [{ ...defaultRegion(regions), name: mod.op === 'subtract' ? 'Cut' : PRIMITIVES[mod.tool] ?? 'Tool' }];
  }
  transformMesh(T, eulerMatrix(mod.rot, mod.at));
  T.uv = null;
  T.col = null;
  T.texture = null;
  return T;
}

/** Loop subdivision (smooth) or each edge split at its middle (not): every face made four. Twins kept twins (uv seams). */
export function subdivideMod(m, { levels = 1, smooth = true } = {}) {
  let R = m;
  for (let l = 0; l < levels; l++) R = subdivideOnce(R, smooth);
  return R;
}
function subdivideOnce(m, smooth) {
  const P = placesOf(m);
  const E = placeEdges(m, P.placeOf);
  const p = m.pos;
  const pp = (q, k) => p[P.firsts[q] * 3 + k];
  // the places' new positions
  const newP = new Float64Array(P.np * 3);
  for (let q = 0; q < P.np; q++) for (let k = 0; k < 3; k++) newP[q * 3 + k] = pp(q, k);
  if (smooth) {
    const nb = Array.from({ length: P.np }, () => []);
    const rim = Array.from({ length: P.np }, () => []);
    for (const e of E.values()) {
      nb[e.a].push(e.b), nb[e.b].push(e.a);
      if (e.n !== 2) rim[e.a].push(e.b), rim[e.b].push(e.a);
    }
    for (let q = 0; q < P.np; q++) {
      const R = rim[q];
      if (R.length === 2) {
        for (let k = 0; k < 3; k++) newP[q * 3 + k] = 0.75 * pp(q, k) + 0.125 * (pp(R[0], k) + pp(R[1], k));
      } else if (R.length === 0 && nb[q].length >= 3) {
        const n = nb[q].length;
        const b = n === 3 ? 3 / 16 : 3 / (8 * n);
        for (let k = 0; k < 3; k++) {
          let s = 0;
          for (const j of nb[q]) s += pp(j, k);
          newP[q * 3 + k] = (1 - n * b) * pp(q, k) + b * s;
        }
      }
      // (a corner of rims, a point of a non-manifold edge: stays)
    }
  }
  // the edges' points (by places): Loop's 3/8, 1/8 inside; the middle on a rim
  const edgeP = new Map();
  for (const [key, e] of E) {
    const out = [0, 0, 0];
    if (smooth && e.n === 2) for (let k = 0; k < 3; k++) out[k] = 0.375 * (pp(e.a, k) + pp(e.b, k)) + 0.125 * (pp(e.opp[0], k) + pp(e.opp[1], k));
    else for (let k = 0; k < 3; k++) out[k] = 0.5 * (pp(e.a, k) + pp(e.b, k));
    edgeP.set(key, out);
  }
  // the new mesh: old vertices (moved), a vertex per edge of vertices (twins: their own, at the same point)
  const nv0 = p.length / 3;
  const pos = Array.from({ length: nv0 * 3 }, (_, i) => newP[P.placeOf[(i / 3) | 0] * 3 + (i % 3)]);
  const uv = m.uv ? Array.from(m.uv) : null, col = m.col ? Array.from(m.col) : null;
  const mid = new Map();
  const midOf = (i, j) => {
    const key = i < j ? i * 4294967296 + j : j * 4294967296 + i;
    let v = mid.get(key);
    if (v != null) return v;
    const a = P.placeOf[i], b = P.placeOf[j];
    const q = edgeP.get(a < b ? a * 4294967296 + b : b * 4294967296 + a);
    v = pos.length / 3;
    pos.push(q[0], q[1], q[2]);
    if (uv) uv.push((m.uv[i * 2] + m.uv[j * 2]) / 2, (m.uv[i * 2 + 1] + m.uv[j * 2 + 1]) / 2);
    if (col) for (let k = 0; k < 3; k++) col.push((m.col[i * 3 + k] + m.col[j * 3 + k]) / 2);
    mid.set(key, v);
    return v;
  };
  const I = m.idx;
  const idx = new Uint32Array(I.length * 4), reg = new Uint8Array(I.length * 4 / 3);
  for (let t = 0, o = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ab = midOf(a, b), bc = midOf(b, c), ca = midOf(c, a);
    idx.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], o);
    reg.fill(m.reg[t / 3], o / 3, o / 3 + 4);
    o += 12;
  }
  const R = { ...m, pos: Float32Array.from(pos), idx, reg, uv: uv ? Float32Array.from(uv) : null, col: col ? Float32Array.from(col) : null, regions: m.regions.map((r) => ({ ...r })) };
  delete R.base;
  return R;
}
/** Solidify: the surface and a copy of it thickness along its normals (offset: −1 the copy inside, 1 outside, 0 both halves), the rims walled. */
export function solidifyMod(m, { thickness = 0.02, offset = -1, rim = true } = {}) {
  const P = placesOf(m);
  const N = placeNormals(m, P);
  const n = m.pos.length / 3;
  const outK = (thickness * (offset + 1)) / 2, inK = (thickness * (offset - 1)) / 2;
  const pos = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const q = P.placeOf[i] * 3;
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = m.pos[i * 3 + k] + N[q + k] * outK;
      pos[(i + n) * 3 + k] = m.pos[i * 3 + k] + N[q + k] * inK;
    }
  }
  const I = m.idx;
  const idx = [], reg = [];
  for (let t = 0; t < I.length; t += 3) {
    idx.push(I[t], I[t + 1], I[t + 2]);
    reg.push(m.reg[t / 3]);
  }
  for (let t = 0; t < I.length; t += 3) {
    idx.push(I[t] + n, I[t + 2] + n, I[t + 1] + n);
    reg.push(m.reg[t / 3]);
  }
  if (rim) {
    const E = placeEdges(m, P.placeOf);
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const i = I[t + k], j = I[t + ((k + 1) % 3)];
        const a = P.placeOf[i], b = P.placeOf[j];
        if (a === b || E.get(a < b ? a * 4294967296 + b : b * 4294967296 + a).n !== 1) continue;
        // (the face runs i → j; its wall faces away from it: j, i, i′ and j, i′, j′)
        idx.push(j, i, i + n, j, i + n, j + n);
        reg.push(m.reg[t / 3], m.reg[t / 3]);
      }
  }
  const dup = (a) => {
    if (!a) return null;
    const o = new Float32Array(a.length * 2);
    o.set(a);
    o.set(a, a.length);
    return o;
  };
  const R = { ...m, pos, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), uv: dup(m.uv), col: dup(m.col), regions: m.regions.map((r) => ({ ...r })) };
  delete R.base;
  // (a negative thickness turns it inside out: turned back)
  if (thickness < 0) for (let t = 0; t < R.idx.length; t += 3) [R.idx[t + 1], R.idx[t + 2]] = [R.idx[t + 2], R.idx[t + 1]];
  return R;
}
/** Decimate: a share of its faces kept. */
export function decimateMod(m, { ratio = 0.5 } = {}) {
  if (ratio >= 0.999) return m;
  const R = decimateMesh(m, { ratio });
  delete R.base;
  return R;
}

/* the displacement maps: value noise (smooth, its seed), ridges, waves */
function hash3(x, y, z, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s + 1, 144665);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
/** A map's value at a point (about −0.5…0.5; the texture's brightness 0…1 less 0.5). */
export function displaceValue(map, p, scale, seed) {
  const x = p[0] / scale, y = p[1] / scale, z = p[2] / scale;
  if (map === 'waves') return 0.5 * Math.sin(2 * Math.PI * x) * Math.cos(2 * Math.PI * z) + 0.25 * Math.sin(2 * Math.PI * y + seed);
  let f = 0, a = 0.5, q = 1;
  for (let o = 0; o < 3; o++) {
    const nv = valueNoise(x * q, y * q, z * q, seed + o * 31);
    f += a * (map === 'ridges' ? 1 - Math.abs(2 * nv - 1) : nv);
    (a *= 0.5), (q *= 2);
  }
  return f / 0.875 - 0.5;
}
/** Displace: each place moved strength × the map there along its normal (or an axis); twins with it. image: { w, h, data } for 'texture'. */
export function displaceMod(m, { map = 'noise', strength = 0.02, scale = 0.2, seed = 1, along = 'normal' } = {}, image = null) {
  if (map === 'texture' && !(image && m.uv)) throw new Error(m.uv ? 'its texture could not be read' : 'it has no uv: unwrap it, or give it a texture');
  const P = placesOf(m);
  const N = along === 'normal' ? placeNormals(m, P) : null;
  const ax = AXES[along];
  const R = cloneMesh(m);
  delete R.base;
  const off = new Float64Array(P.np);
  for (let q = 0; q < P.np; q++) {
    const i = P.firsts[q];
    let v;
    if (map === 'texture') {
      const u = m.uv[i * 2] - Math.floor(m.uv[i * 2]), w = m.uv[i * 2 + 1] - Math.floor(m.uv[i * 2 + 1]);
      const px = Math.min(image.w - 1, Math.floor(u * image.w)), py = Math.min(image.h - 1, Math.floor((1 - w) * image.h));
      const o = (py * image.w + px) * 4;
      v = (0.2126 * image.data[o] + 0.7152 * image.data[o + 1] + 0.0722 * image.data[o + 2]) / 255 - 0.5;
    } else v = displaceValue(map, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], scale, seed);
    off[q] = v * 2 * strength;
  }
  for (let i = 0; i < R.pos.length / 3; i++) {
    const q = P.placeOf[i];
    if (N) for (let k = 0; k < 3; k++) R.pos[i * 3 + k] += N[q * 3 + k] * off[q];
    else R.pos[i * 3 + ax] += off[q];
  }
  return R;
}
/** Smooth: each place eased towards its neighbours' middle, times over (its open rims along their rim, or kept). */
export function smoothMod(m, { iterations = 2, factor = 0.5, rims = false } = {}) {
  const P = placesOf(m);
  const E = placeEdges(m, P.placeOf);
  const nb = Array.from({ length: P.np }, () => []);
  const rim = new Uint8Array(P.np);
  for (const e of E.values()) {
    nb[e.a].push(e.b), nb[e.b].push(e.a);
    if (e.n === 1) (rim[e.a] = 1), (rim[e.b] = 1);
  }
  // (a rim point: only along its rim)
  const rimNb = Array.from({ length: P.np }, () => []);
  for (const e of E.values()) if (e.n === 1) rimNb[e.a].push(e.b), rimNb[e.b].push(e.a);
  let X = new Float64Array(P.np * 3);
  for (let q = 0; q < P.np; q++) for (let k = 0; k < 3; k++) X[q * 3 + k] = m.pos[P.firsts[q] * 3 + k];
  for (let it = 0; it < iterations; it++) {
    const Y = X.slice();
    for (let q = 0; q < P.np; q++) {
      const L = rim[q] ? (rims ? rimNb[q] : null) : nb[q];
      if (!L?.length) continue;
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (const j of L) s += X[j * 3 + k];
        Y[q * 3 + k] = X[q * 3 + k] + factor * (s / L.length - X[q * 3 + k]);
      }
    }
    X = Y;
  }
  const R = cloneMesh(m);
  delete R.base;
  for (let i = 0; i < R.pos.length / 3; i++) for (let k = 0; k < 3; k++) R.pos[i * 3 + k] = X[P.placeOf[i] * 3 + k];
  return R;
}
/** Weld: points within distance made one (at the first's place); a uv or colour seam's twins kept apart (at that place too). */
export function weldMod(m, { distance = 0.001 } = {}) {
  if (!(distance > 0)) return m;
  const G = weldNear(m.pos, distance);
  const n = G.length;
  const R = cloneMesh(m);
  delete R.base;
  const map = new Uint32Array(n);
  const reps = new Map();
  const same = (i, j) => (!m.uv || (Math.abs(m.uv[i * 2] - m.uv[j * 2]) < 1e-4 && Math.abs(m.uv[i * 2 + 1] - m.uv[j * 2 + 1]) < 1e-4)) && (!m.col || [0, 1, 2].every((k) => Math.abs(m.col[i * 3 + k] - m.col[j * 3 + k]) < 1e-3));
  for (let i = 0; i < n; i++) {
    const g = G[i];
    for (let k = 0; k < 3; k++) R.pos[i * 3 + k] = m.pos[g * 3 + k];
    const L = reps.get(g) ?? reps.set(g, []).get(g);
    const j = L.find((r) => same(r, i));
    if (j == null) (L.push(i), (map[i] = i));
    else map[i] = j;
  }
  R.idx = Uint32Array.from(m.idx, (i) => map[i]);
  return dropDegenerate(R);
}

/* ---------------- the stack ---------------- */
/** How many faces a modifier leaves (roughly: to refuse one that makes too many before it is made). */
function facesAfter(mod, nt) {
  if (mod.kind === 'subdivide') return nt * 4 ** mod.levels;
  if (mod.kind === 'array') return nt * mod.count;
  if (mod.kind === 'mirror' || mod.kind === 'solidify') return nt * 2 + 64;
  return nt;
}
/** One modifier on a mesh (async: a boolean, a remesh, an image). → the new mesh. */
export async function runModifier(m, mod, ctx = {}) {
  switch (mod.kind) {
    case 'mirror':
      return mirrorMod(m, mod);
    case 'array':
      return arrayMod(m, mod);
    case 'bevel':
      return bevelMod(m, mod);
    case 'boolean': {
      const T = booleanTool(mod, { objects: ctx.objects, regions: m.regions.length });
      const R = await (ctx.boolean ?? booleanMesh)(m, T, mod.op);
      if (!R?.idx?.length) throw new Error('it leaves nothing');
      return { ...R, texture: R.texture ?? m.texture ?? null };
    }
    case 'subdivide':
      return subdivideMod(m, mod);
    case 'solidify':
      return solidifyMod(m, mod);
    case 'decimate':
      return decimateMod(m, mod);
    case 'remesh': {
      const B = meshBounds(m);
      const voxel = mod.voxel > 0 ? mod.voxel : Math.max(...B.size, 1e-3) / 32;
      const remesh = ctx.remesh ?? (await import('./remesh.js')).remeshMesh;
      // (no uv, no maps: nothing unwrapped or baked on every change; its regions' colours and materials kept)
      const R = await remesh({ ...m, uv: null, texture: null, regions: m.regions.map(({ map: _m, maps: _s, tex: _t, ...r }) => r) }, { method: 'voxel', voxel, normalMap: false, images: [] });
      return R.mesh;
    }
    case 'displace': {
      let image = null;
      if (mod.map === 'texture') image = (await ctx.image?.(m)) ?? null;
      return displaceMod(m, mod, image);
    }
    case 'smooth':
      return smoothMod(m, mod);
    case 'weld':
      return weldMod(m, mod);
    default:
      throw new Error(`no modifier "${mod.kind}"`);
  }
}
/** What a boolean's tool object adds to its key (its revision: the tool changed, the result made again). */
const toolKey = (mod, ctx) => (mod.kind === 'boolean' && mod.tool === 'object' ? `|${mod.object}@${ctx.objectRev?.(mod.object) ?? (ctx.objects?.has?.(mod.object) ? 'in' : 'none')}` : '');
const modKey = (mod) => JSON.stringify(mod, (k, v) => (k === 'id' || k === 'name' ? undefined : v));

/**
 * The base with the stack's modifiers that are on, in turn. ctx.upTo: only the first upTo of the stack. A step's
 * result kept in ctx.cache (a StackCache) by the base's key and the modifiers up to it.
 * → { mesh (the base itself when nothing is on), steps: [{ id, kind, faces, ms, error?, cached? }] }
 */
export async function evaluateStack(base, stack, ctx = {}) {
  const S = (Array.isArray(stack) ? stack : []).slice(0, ctx.upTo ?? Infinity);
  const maxFaces = ctx.maxFaces ?? MAX_FACES;
  const steps = [];
  let m = base;
  let key = ctx.cache && S.some((x) => x?.on !== false) ? meshKey(base) : null;
  for (const raw of S) {
    const mod = normalizeModifier(raw);
    if (!mod) continue;
    if (!mod.on) {
      steps.push({ id: mod.id, kind: mod.kind, off: true, faces: m.idx.length / 3 });
      continue;
    }
    const t0 = Date.now();
    if (key != null) {
      key = `${key}>${modKey(mod)}${toolKey(mod, ctx)}`;
      const hit = ctx.cache.get(key);
      if (hit) {
        m = hit;
        steps.push({ id: mod.id, kind: mod.kind, faces: m.idx.length / 3, ms: 0, cached: true });
        continue;
      }
    }
    const nt = m.idx.length / 3;
    if (facesAfter(mod, nt) > maxFaces) {
      steps.push({ id: mod.id, kind: mod.kind, faces: nt, ms: 0, error: `it would make ${facesAfter(mod, nt).toLocaleString()} faces (more than ${maxFaces.toLocaleString()})` });
      continue;
    }
    try {
      const R = await runModifier(m, mod, ctx);
      if (!R?.idx?.length) throw new Error('it leaves nothing');
      if (!R.texture && m.texture) R.texture = m.texture;
      m = R;
      steps.push({ id: mod.id, kind: mod.kind, faces: m.idx.length / 3, ms: Date.now() - t0 });
      if (key != null) ctx.cache.set(key, m);
    } catch (e) {
      steps.push({ id: mod.id, kind: mod.kind, faces: nt, ms: Date.now() - t0, error: e.message });
      // (passed over: the next ones go on from what was before it)
      if (key != null) key = `${key}!`;
    }
  }
  if (m !== base && m.base) {
    m = { ...m };
    delete m.base;
  }
  return { mesh: m, steps };
}

/**
 * The modifiers up to k (those on) baked into the base, and taken out of the stack (those off too): what is
 * left of the stack goes on from the new base. → { mesh, stack, steps }
 */
export async function applyModifier(base, stack, k, ctx = {}) {
  const S = normalizeStack(stack);
  if (!(k >= 0 && k < S.length)) throw new Error(`No modifier ${k}`);
  const { mesh, steps } = await evaluateStack(base, S, { ...ctx, upTo: k + 1 });
  const bad = steps.find((s) => s.error);
  if (bad) throw new Error(`${MODIFIERS[bad.kind].label}: ${bad.error}`);
  return { mesh: mesh === base ? cloneMesh(base) : mesh, stack: S.slice(k + 1), steps };
}
