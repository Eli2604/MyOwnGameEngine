/**
 * A game in progress as a compact binary snapshot (PLAN3 phase BU): the simulation's whole object
 * graph (the voxels and their temperatures, the fire, the air, the agents, the vehicles and ships,
 * the story's run, the player) written as it is and read back into a freshly built one.
 *
 * Writing (snapshotGraph): every object reachable from the root, once each (shared references and
 * cycles kept), as a list of nodes in JSON, and every typed array's buffer as raw bytes after it:
 *   'FSG1' · u32 JSON length · JSON · (padding to 8) · the buffers, each padded to 8
 * then gzipped (CompressionStream). What cannot be written is left out: functions, the renderer's
 * things (three.js objects, and a class holding one), the browser's own objects (DOM, audio,
 * GPU, workers: any built-in class besides the plain data ones), and whatever the caller names
 * opaque (the view, the sound, the menus).
 *
 * Reading (restoreGraph) goes into a world built afresh from the same scene: the saved graph and
 * the fresh one walked side by side from the root, so that an object found at the same place in
 * both (same class) is kept and written over in place (its typed arrays filled, its skipped
 * fields - meshes, callbacks - kept as they are); an object the save has and the fresh world
 * lacks (a fire's debris, a projectile in flight) is made new, of its class (found in the fresh
 * graph: the classes are those its objects have). Fields the fresh object has that the saved one
 * did not are removed. The simulation's random stream's state (sim/rng.js) goes with it.
 *
 *   snapshotGraph(root, { opaque }) → Uint8Array (uncompressed)
 *   restoreGraph(bytes, freshRoot, { opaque }) → the restored root (freshRoot, written over)
 *   gzip(bytes) / gunzip(bytes) → Promise<Uint8Array>
 *   saveSnapshot(root, meta, opts) → Promise<Uint8Array> (gzipped), loadSnapshot(bytes, fresh, opts) → Promise<{ root, meta }>
 *   readMeta(bytes) → the meta alone (a save slot's description)
 *   readGraph(bytes, { classes }) → { root, meta }: a snapshot made into new objects, no fresh graph
 *     to write into (a scene's bake, sim/bake.js: quicker than restoreGraph, each buffer unpacked once)
 */
import { randomState, setRandomState } from './rng.js';
import { idState, restoreIds } from './ids.js';

const MAGIC = [0x46, 0x53, 0x47, 0x31]; // 'FSG1'

const TYPED = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
  BigInt64Array,
  BigUint64Array,
  DataView,
};
const DATA_NATIVE = new Set([Object, Array, Map, Set, Date, ArrayBuffer, ...Object.values(TYPED)]);
if (typeof SharedArrayBuffer !== 'undefined') DATA_NATIVE.add(SharedArrayBuffer);

/** The renderer's objects (three.js): never written. */
const THREE_FLAGS = [
  'isObject3D',
  'isMaterial',
  'isTexture',
  'isBufferGeometry',
  'isBufferAttribute',
  'isInterleavedBuffer',
  'isInterleavedBufferAttribute',
  'isWebGLRenderTarget',
  'isRenderTarget',
  'isWebGLRenderer',
  'isRenderer',
  'isSkeleton',
  'isAnimationClip',
  'isFog',
  'isNode',
  'isCurve',
];
const THREE_NAMES = new Set(['AnimationMixer', 'AnimationAction', 'PropertyBinding', 'PropertyMixer', 'AnimationObjectGroup', 'WebGLRenderer', 'WebGPURenderer', 'EffectComposer', 'Pass']);
const isThree = (v) => {
  for (const f of THREE_FLAGS) if (v[f] === true) return true;
  return THREE_NAMES.has(v.constructor?.name);
};

const nativeCache = new Map();
/** A built-in class that is not plain data (DOM, audio, GPU, a worker, a promise...). */
function opaqueNative(ctor) {
  if (!ctor || DATA_NATIVE.has(ctor)) return false;
  let r = nativeCache.get(ctor);
  if (r === undefined) {
    try {
      r = /\[native code\]/.test(Function.prototype.toString.call(ctor));
    } catch {
      r = true;
    }
    nativeCache.set(ctor, r);
  }
  return r;
}

/**
 * Functions that capture nothing (a soldier's "then" when he gets there: (q) => (q.arrived = true))
 * are written as their source and made again from it; any other function is left out. A function
 * captures nothing when every name in it is one of its own (its parameters, what it declares) or
 * one of a few globals: a conservative look at its words.
 */
const PURE_OK = new Set('Math Number Infinity NaN undefined true false null Array Object String Boolean JSON return if else for of in new typeof instanceof const let var do while break continue switch case default void delete await async function'.split(' '));
const pureCache = new WeakMap();
const sourceFns = new Map();
export function pureSource(fn) {
  let r = pureCache.get(fn);
  if (r !== undefined) return r;
  r = null;
  try {
    const src = Function.prototype.toString.call(fn);
    if (!/native code|\bthis\b|\bsuper\b|\barguments\b|`|\/\/|\/\*/.test(src) && src.length < 2000) {
      const body = src.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, '""');
      const own = new Set();
      // (parameters: of arrows "(a, b) =>" and "a =>", of "function f(a, b)"; declarations "const a")
      for (const m of body.matchAll(/\(([^()]*)\)\s*=>|([A-Za-z_$][\w$]*)\s*=>|function\s*[\w$]*\s*\(([^()]*)\)|\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g))
        for (const id of (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').match(/[A-Za-z_$][\w$]*/g) ?? []) own.add(id);
      let ok = true;
      for (const m of body.matchAll(/(\.\s*)?([A-Za-z_$][\w$]*)(\s*:)?/g)) {
        if (m[1]) continue; // (a property)
        if (m[3] && /[{,]\s*$/.test(body.slice(0, m.index))) continue; // (a key: not the middle of a ? b : c)
        if (!own.has(m[2]) && !PURE_OK.has(m[2])) {
          ok = false;
          break;
        }
      }
      if (ok) {
        new Function(`return (${src});`); // (it parses as an expression: not a method's shorthand)
        r = src;
      }
    }
  } catch {
    r = null;
  }
  pureCache.set(fn, r);
  return r;
}
const fromSource = (src) => {
  let f = sourceFns.get(src);
  if (!f) sourceFns.set(src, (f = new Function(`return (${src});`)()));
  return f;
};

/** Is value v left out of the snapshot? */
function skipped(v, opaque) {
  const t = typeof v;
  if (t === 'function') return pureSource(v) === null;
  if (t === 'symbol') return true;
  if (t !== 'object' || v === null) return false;
  if (opaque?.has(v)) return true;
  const proto = Object.getPrototypeOf(v);
  if (proto === null || proto === Object.prototype || proto === Array.prototype) return false;
  const ctor = proto.constructor;
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return false;
  if (opaqueNative(ctor)) return true;
  if (opaque?.has(ctor)) return true;
  if (isThree(v)) return true;
  // (a class of the renderer's: one holding a three.js object in a field of its own)
  if (!(v instanceof Map) && !(v instanceof Set) && !(v instanceof Date)) {
    for (const k of Object.keys(v)) {
      const x = v[k];
      if (x && typeof x === 'object' && isThree(x)) return true;
    }
  }
  return false;
}

const protoName = (v) => {
  const p = Object.getPrototypeOf(v);
  if (p === null) return '#null';
  return p.constructor?.name || 'Object';
};

// ------------------------------------------------------------------ writing
/** The object graph from root as an uncompressed snapshot (Uint8Array). meta: any JSON. */
export function snapshotGraph(root, { opaque = null, meta = {} } = {}) {
  const ids = new Map(); // object → id
  const nodes = [];
  const buffers = []; // ArrayBuffer per buffer id
  const bufIds = new Map();
  const queue = [];
  const op = opaque instanceof Set ? opaque : new Set(opaque ?? []);

  const bufferId = (b) => {
    let id = bufIds.get(b);
    if (id === undefined) {
      id = buffers.length;
      buffers.push(b);
      bufIds.set(b, id);
    }
    return id;
  };
  const ref = (o) => {
    let id = ids.get(o);
    if (id === undefined) {
      id = nodes.length;
      ids.set(o, id);
      nodes.push(null);
      queue.push(o);
    }
    return id;
  };
  /** A value in the JSON: primitives as they are, the awkward numbers and objects as { x }. */
  const enc = (v) => {
    switch (typeof v) {
      case 'number':
        if (Number.isFinite(v)) return Object.is(v, -0) ? { n: '-0' } : v;
        return { n: Number.isNaN(v) ? 'NaN' : v > 0 ? 'Inf' : '-Inf' };
      case 'string':
      case 'boolean':
        return v;
      case 'undefined':
        return { u: 1 };
      case 'bigint':
        return { g: v.toString() };
      case 'function':
        return { f: pureSource(v) };
      case 'object':
        return v === null ? null : { r: ref(v) };
    }
    return { u: 1 };
  };

  ref(root);
  for (let q = 0; q < queue.length; q++) {
    const o = queue[q];
    const id = ids.get(o);
    if (ArrayBuffer.isView(o)) {
      const T = o.constructor.name;
      nodes[id] = ['t', T, bufferId(o.buffer), o.byteOffset, o instanceof DataView ? o.byteLength : o.length];
    } else if (o instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && o instanceof SharedArrayBuffer)) {
      nodes[id] = ['b', bufferId(o)];
    } else if (Array.isArray(o)) {
      const a = new Array(o.length);
      for (let k = 0; k < o.length; k++) {
        const v = o[k];
        a[k] = skipped(v, op) ? { u: 1 } : enc(v);
      }
      nodes[id] = ['a', a];
    } else if (o instanceof Map) {
      const e = [];
      for (const [k, v] of o) if (!skipped(k, op) && !skipped(v, op)) e.push([enc(k), enc(v)]);
      nodes[id] = ['m', e];
    } else if (o instanceof Set) {
      const e = [];
      for (const v of o) if (!skipped(v, op)) e.push(enc(v));
      nodes[id] = ['s', e];
    } else if (o instanceof Date) {
      nodes[id] = ['d', o.getTime()];
    } else {
      const f = {};
      let skip = null;
      for (const k of Object.keys(o)) {
        if (k === '__proto__') continue;
        let v;
        try {
          v = o[k];
        } catch {
          (skip ??= []).push(k);
          continue;
        }
        if (skipped(v, op)) (skip ??= []).push(k);
        else f[k] = enc(v);
      }
      nodes[id] = skip ? ['o', protoName(o), f, skip] : ['o', protoName(o), f];
    }
  }

  // the buffers' places after the JSON
  // each buffer as it is, or (mostly one value: the air at its ambient, a field of zeros) sparse
  const packed = buffers.map(sparse);
  const B = [];
  let off = 0;
  packed.forEach((p, k) => {
    const len = p ? p.idx.byteLength + p.val.byteLength : buffers[k].byteLength;
    B.push(p ? [off, buffers[k].byteLength, p.base, p.idx.length, p.w] : [off, buffers[k].byteLength]);
    off += (len + 7) & ~7;
  });
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, meta, nodes, buffers: B }));
  const head = 12 + json.length;
  const start = (head + 7) & ~7;
  const out = new Uint8Array(start + off);
  out.set(MAGIC, 0);
  const dv = new DataView(out.buffer);
  dv.setUint32(4, 1, true);
  dv.setUint32(8, json.length, true);
  out.set(json, 12);
  buffers.forEach((b, k) => {
    const p = packed[k];
    if (!p) return out.set(new Uint8Array(b), start + B[k][0]);
    out.set(new Uint8Array(p.idx.buffer, p.idx.byteOffset, p.idx.byteLength), start + B[k][0]);
    out.set(new Uint8Array(p.val.buffer, p.val.byteOffset, p.val.byteLength), start + B[k][0] + p.idx.byteLength);
  });
  return out;
}

/**
 * A buffer most of whose words are one value (bit for bit), as that value and where the others
 * are: { base, w (bytes a word), idx: Uint32Array, val }; or null (written as it is). A voxel
 * world's fields are mostly air at the ambient, zeros, ones: this keeps a save small and quick to
 * gzip.
 */
function sparse(b) {
  const n = b.byteLength;
  if (n < 4096) return null;
  const w = n % 4 === 0 ? 4 : n % 2 === 0 ? 2 : 1;
  const W = w === 4 ? new Uint32Array(b) : w === 2 ? new Uint16Array(b) : new Uint8Array(b);
  const base = W[0];
  const limit = W.length >> 2; // (a quarter of them different at most: an index and a value each)
  let d = 0;
  for (let i = 0; i < W.length; i++) if (W[i] !== base && ++d > limit) return null;
  const idx = new Uint32Array(d);
  const val = new W.constructor(d);
  for (let i = 0, k = 0; i < W.length; i++)
    if (W[i] !== base) {
      idx[k] = i;
      val[k++] = W[i];
    }
  return { base, w, idx, val };
}

/** A buffer's bytes as they were (a sparse one filled out). */
function unpack(all, start, B) {
  const [off, len, base, n, w] = B;
  if (base === undefined) return all.subarray(start + off, start + off + len);
  const out = new ArrayBuffer(len);
  const T = w === 4 ? Uint32Array : w === 2 ? Uint16Array : Uint8Array;
  const W = new T(out).fill(base);
  // (the indices and values: copied out first, the stored bytes need not be aligned for them)
  const raw = all.slice(start + off, start + off + n * 4 + n * w).buffer;
  const idx = new Uint32Array(raw, 0, n);
  const val = new T(raw, n * 4, n);
  for (let k = 0; k < n; k++) W[idx[k]] = val[k];
  return new Uint8Array(out);
}

/** The JSON part and where the buffers start. */
function parse(bytes) {
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  for (let k = 0; k < 4; k++) if (bytes[k] !== MAGIC[k]) throw new Error('not a saved game');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = dv.getUint32(8, true);
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + n)));
  const start = (12 + n + 7) & ~7;
  return { doc, bytes, start };
}

/** A saved game's meta (its slot's description) without reading the rest. */
export function readMeta(bytes) {
  return parse(bytes).doc.meta;
}

// ------------------------------------------------------------------ reading
/** The classes (prototypes by name) of every object in the fresh graph: what new objects are made of. */
function classesOf(root, op) {
  const P = new Map([['Object', Object.prototype], ['Array', Array.prototype]]);
  const seen = new Set();
  const stack = [root];
  while (stack.length) {
    const o = stack.pop();
    if (!o || typeof o !== 'object' || seen.has(o) || skipped(o, op)) continue;
    seen.add(o);
    if (ArrayBuffer.isView(o) || o instanceof ArrayBuffer) continue;
    const p = Object.getPrototypeOf(o);
    const name = p?.constructor?.name;
    if (p && name && !P.has(name)) P.set(name, p);
    if (o instanceof Map) for (const [k, v] of o) stack.push(k, v);
    else if (o instanceof Set) for (const v of o) stack.push(v);
    else if (Array.isArray(o)) for (const v of o) v && typeof v === 'object' && stack.push(v);
    else
      for (const k of Object.keys(o)) {
        let v;
        try {
          v = o[k];
        } catch {
          continue;
        }
        if (v && typeof v === 'object') stack.push(v);
      }
  }
  return P;
}

/**
 * Read a snapshot back into freshRoot (a world built afresh from the same scene). Returns
 * { root, made, kept, unknownClasses }.
 */
export function restoreGraph(bytes, freshRoot, { opaque = null, classes = null } = {}) {
  const { doc, bytes: all, start } = parse(bytes);
  const { nodes, buffers } = doc;
  const op = opaque instanceof Set ? opaque : new Set(opaque ?? []);
  const P = classesOf(freshRoot, op);
  for (const [k, v] of Object.entries(classes ?? {})) P.set(k, v.prototype ?? v);
  const target = new Array(nodes.length);
  const adopted = new Uint8Array(nodes.length);
  const used = new Set();
  const unknown = new Set();
  const bufCopies = new Map(); // buffer id → a new ArrayBuffer (for typed arrays made new)
  const unpacked = new Map();
  const savedBuf = (b) => {
    let x = unpacked.get(b);
    if (!x) unpacked.set(b, (x = unpack(all, start, buffers[b])));
    return x;
  };
  const newBuf = (b) => {
    let x = bufCopies.get(b);
    if (!x) bufCopies.set(b, (x = savedBuf(b).slice().buffer));
    return x;
  };

  const fits = (n, f) => {
    if (!f || typeof f !== 'object' || used.has(f) || skipped(f, op)) return false;
    switch (n[0]) {
      case 'o':
        return !Array.isArray(f) && !ArrayBuffer.isView(f) && !(f instanceof Map) && !(f instanceof Set) && protoName(f) === n[1];
      case 'a':
        return Array.isArray(f);
      case 't':
        return ArrayBuffer.isView(f) && f.constructor.name === n[1] && (f instanceof DataView ? f.byteLength : f.length) === n[4];
      case 'b':
        return f instanceof ArrayBuffer && f.byteLength === buffers[n[1]][1];
      case 'm':
        return f instanceof Map;
      case 's':
        return f instanceof Set;
      case 'd':
        return f instanceof Date;
    }
    return false;
  };
  const make = (n) => {
    switch (n[0]) {
      case 'o': {
        if (n[1] === '#null') return Object.create(null);
        let p = P.get(n[1]);
        if (!p) {
          unknown.add(n[1]);
          p = Object.prototype;
        }
        return Object.create(p);
      }
      case 'a':
        return [];
      case 't': {
        const T = TYPED[n[1]];
        return n[1] === 'DataView' ? new DataView(newBuf(n[2]), n[3], n[4]) : new T(newBuf(n[2]), n[3], n[4]);
      }
      case 'b':
        return newBuf(n[1]);
      case 'm':
        return new Map();
      case 's':
        return new Set();
      case 'd':
        return new Date(n[1]);
    }
    return {};
  };

  // 1. side by side from the root: the fresh object at the same place, if it fits; else a new one
  const refOf = (v) => (v && typeof v === 'object' && 'r' in v ? v.r : -1);
  const queue = [[0, freshRoot]];
  for (let q = 0; q < queue.length; q++) {
    const [id, f] = queue[q];
    if (target[id] !== undefined) continue;
    const n = nodes[id];
    if (fits(n, f)) {
      target[id] = f;
      adopted[id] = 1;
      used.add(f);
    } else target[id] = make(n);
    const t = adopted[id] ? target[id] : null;
    if (n[0] === 'o') {
      for (const k in n[2]) {
        const r = refOf(n[2][k]);
        if (r >= 0 && target[r] === undefined) {
          let fv;
          try {
            fv = t ? t[k] : undefined;
          } catch {
            fv = undefined;
          }
          queue.push([r, fv]);
        }
      }
    } else if (n[0] === 'a') {
      n[1].forEach((v, k) => {
        const r = refOf(v);
        if (r >= 0 && target[r] === undefined) queue.push([r, t ? t[k] : undefined]);
      });
    } else if (n[0] === 'm') {
      for (const [kv, vv] of n[1]) {
        const rk = refOf(kv), rv = refOf(vv);
        if (rk >= 0 && target[rk] === undefined) queue.push([rk, undefined]);
        if (rv >= 0 && target[rv] === undefined) queue.push([rv, t && rk < 0 ? t.get(dec0(kv)) : undefined]);
      }
    } else if (n[0] === 's') {
      for (const v of n[1]) {
        const r = refOf(v);
        if (r >= 0 && target[r] === undefined) queue.push([r, undefined]);
      }
    }
  }
  for (let id = 0; id < nodes.length; id++) if (target[id] === undefined) target[id] = make(nodes[id]); // (not reached: none)

  // 2. their contents
  const dec = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if ('r' in v) return target[v.r];
    if ('n' in v) return v.n === 'NaN' ? NaN : v.n === 'Inf' ? Infinity : v.n === '-Inf' ? -Infinity : -0;
    if ('g' in v) return BigInt(v.g);
    if ('f' in v) return fromSource(v.f);
    return undefined;
  };
  for (let id = 0; id < nodes.length; id++) {
    const n = nodes[id], t = target[id];
    switch (n[0]) {
      case 'o': {
        const f = n[2];
        if (adopted[id]) {
          const keep = new Set(n[3] ?? []);
          for (const k of Object.keys(t)) {
            if (k in f || keep.has(k)) continue;
            let v;
            try {
              v = t[k];
            } catch {
              continue;
            }
            if (!skipped(v, op)) delete t[k];
          }
        }
        for (const k in f) {
          try {
            t[k] = dec(f[k]);
          } catch {
            /* (a getter only: as it is) */
          }
        }
        break;
      }
      case 'a': {
        const a = n[1];
        t.length = a.length;
        for (let k = 0; k < a.length; k++) t[k] = dec(a[k]);
        break;
      }
      case 't':
        if (adopted[id]) {
          const B = buffers[n[2]];
          const bytesPer = n[1] === 'DataView' ? 1 : TYPED[n[1]].BYTES_PER_ELEMENT;
          const len = n[1] === 'DataView' ? n[4] : n[4] * bytesPer;
          const src = savedBuf(n[2]).subarray(n[3], n[3] + len);
          new Uint8Array(t.buffer, t.byteOffset, len).set(src);
        }
        break;
      case 'b':
        if (adopted[id]) new Uint8Array(t).set(savedBuf(n[1]));
        break;
      case 'm':
        t.clear();
        for (const [k, v] of n[1]) t.set(dec(k), dec(v));
        break;
      case 's':
        t.clear();
        for (const v of n[1]) t.add(dec(v));
        break;
      case 'd':
        t.setTime(n[1]);
        break;
    }
  }
  let kept = 0;
  for (const a of adopted) kept += a;
  return { root: target[0], meta: doc.meta, made: nodes.length - kept, kept, unknownClasses: [...unknown] };
}

/** A map key as it is (primitives only). */
function dec0(v) {
  if (v === null || typeof v !== 'object') return v;
  if ('n' in v) return v.n === 'NaN' ? NaN : v.n === 'Inf' ? Infinity : v.n === '-Inf' ? -Infinity : -0;
  if ('g' in v) return BigInt(v.g);
  return undefined;
}

/**
 * A snapshot made into new objects (PLAN3 DH: a scene's bake, sim/bake.js): nothing to write over,
 * so no walk side by side; each buffer unpacked once into a buffer of its own (a sparse one of
 * zeros only where it is not zero: a new buffer is zeros already), its typed arrays views of it.
 * classes: { name: class } for the objects' prototypes (others plain objects). → { root, meta, unknownClasses }
 */
export function readGraph(bytes, { classes = null } = {}) {
  const { doc, bytes: all, start } = parse(bytes);
  const { nodes, buffers } = doc;
  const P = new Map([['Object', Object.prototype], ['Array', Array.prototype]]);
  for (const [k, v] of Object.entries(classes ?? {})) P.set(k, v.prototype ?? v);
  const unknown = new Set();
  const bufs = new Array(buffers.length);
  const buf = (b) => {
    if (bufs[b]) return bufs[b];
    const [off, len, base, n, w] = buffers[b];
    if (base === undefined) return (bufs[b] = all.slice(start + off, start + off + len).buffer);
    const out = new ArrayBuffer(len);
    const T = w === 4 ? Uint32Array : w === 2 ? Uint16Array : Uint8Array;
    const W = new T(out);
    if (base !== 0) W.fill(base);
    const raw = all.slice(start + off, start + off + n * 4 + n * w).buffer;
    const idx = new Uint32Array(raw, 0, n);
    const val = new T(raw, n * 4, n);
    for (let k = 0; k < n; k++) W[idx[k]] = val[k];
    return (bufs[b] = out);
  };
  const target = nodes.map((n) => {
    switch (n[0]) {
      case 'o': {
        if (n[1] === '#null') return Object.create(null);
        let p = P.get(n[1]);
        if (!p) {
          unknown.add(n[1]);
          p = Object.prototype;
        }
        return p === Object.prototype ? {} : Object.create(p);
      }
      case 'a':
        return new Array(n[1].length);
      case 't':
        return n[1] === 'DataView' ? new DataView(buf(n[2]), n[3], n[4]) : new TYPED[n[1]](buf(n[2]), n[3], n[4]);
      case 'b':
        return buf(n[1]);
      case 'm':
        return new Map();
      case 's':
        return new Set();
      case 'd':
        return new Date(n[1]);
    }
    return {};
  });
  const dec = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if ('r' in v) return target[v.r];
    if ('n' in v) return v.n === 'NaN' ? NaN : v.n === 'Inf' ? Infinity : v.n === '-Inf' ? -Infinity : -0;
    if ('g' in v) return BigInt(v.g);
    if ('f' in v) return fromSource(v.f);
    return undefined;
  };
  for (let id = 0; id < nodes.length; id++) {
    const n = nodes[id], t = target[id];
    switch (n[0]) {
      case 'o':
        for (const k in n[2]) t[k] = dec(n[2][k]);
        break;
      case 'a': {
        const a = n[1];
        for (let k = 0; k < a.length; k++) t[k] = dec(a[k]);
        break;
      }
      case 'm':
        for (const [k, v] of n[1]) t.set(dec(k), dec(v));
        break;
      case 's':
        for (const v of n[1]) t.add(dec(v));
        break;
    }
  }
  return { root: target[0], meta: doc.meta, unknownClasses: [...unknown] };
}

// ------------------------------------------------------------------ compression
async function through(bytes, stream) {
  const s = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export const gzip = (bytes) => through(bytes, new CompressionStream('gzip'));
export const gunzip = (bytes) => through(bytes, new DecompressionStream('gzip'));
/** Gzipped (its first two bytes 1f 8b) or as it is. */
const isGzip = (b) => b[0] === 0x1f && b[1] === 0x8b;

/** The root's snapshot, gzipped, the simulation stream's state (sim/rng.js) and the id counters (sim/ids.js) in its meta. */
export async function saveSnapshot(root, meta = {}, opts = {}) {
  const raw = snapshotGraph(root, { ...opts, meta: { ...meta, rng: randomState(), ids: idState() } });
  return gzip(raw);
}

/** A snapshot (gzipped or not) read back into freshRoot; the simulation stream's state back as it was. */
export async function loadSnapshot(bytes, freshRoot, opts = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const raw = isGzip(b) ? await gunzip(b) : b;
  const r = restoreGraph(raw, freshRoot, opts);
  if (r.meta?.rng) setRandomState(r.meta.rng);
  if (r.meta?.ids) restoreIds(r.meta.ids); // (ids given from now on past the loaded ones: sim/ids.js)
  return r;
}

/** The meta of a (gzipped) snapshot. */
export async function snapshotMeta(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return readMeta(isGzip(b) ? await gunzip(b) : b);
}
