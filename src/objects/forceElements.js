/**
 * The 📦 Objects editor's force tests (FEAT-382), pure (no three.js, no DOM; the numbers in
 * files/rules/objectForces.json):
 *
 *  - Push it by a click: where the object is clicked it is pushed at once (into the surface from the camera, or
 *    along an axis); a drag from the point sets the way and how hard (pushOfClick, pushOfDrag).
 *  - Forces as elements in the view: a wind, a fan (sim/stirrers.js jetWind: the world's wind jets), a blast
 *    (sim/blastLaw.js blastAt) and a gravity well, each { id, type, on, p, dir, size } in the object's frame;
 *    forceAt(el, p) its pressure (Pa, a vector) at a point, fieldPushed(mesh, elements) the mesh as they push it.
 *  - createForceSet(): the elements of each object for this session (not saved with the object: the editor keeps
 *    no test setups; Splat it's settings are per session too).
 *
 *   FORCE_TYPES                 { wind, fan, blast, well }: label, icon, colour, law and its numbers
 *   PUSH_DIRS                   the push's ways: 'view' (into the surface from the camera) and the six axes
 *   pushOfClick(o)              → { direction, strength } for a click (o: { dir, strength, viewDir })
 *   pushOfDrag(a, b)            → { direction, strength } from a drag (a, b: points in the object's frame) or null
 *   normalizeForceElement(e)    → a checked element
 *   placeElement(type, bounds, n)  → a new element out from the object's side, aimed at its middle
 *   forceAt(el, p, out)         → the pressure vector (Pa) of one element at p (0 while off)
 *   fieldPushed(mesh, els, o)   → { pos (a copy, moved), peak (m) }; o.flex(region) its part's flexibility (0–1)
 *   createForceSet()            → { of(objectId), add, set, toggle, remove, clear, onChange(fn) }
 */
import RULES from '../files/rules/objectForces.json' with { type: 'json' };
import { jetWind } from '../sim/stirrers.js';
import { blastAt } from '../sim/blastLaw.js';

export const FORCE_RULES = RULES;
export const FORCE_TYPES = RULES.types;
export const FORCE_TYPE_KEYS = Object.keys(FORCE_TYPES);
export const PUSH_DIRS = { view: null, '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
export const PUSH_DIR_LABELS = { view: 'Into the surface (from the camera)', '+x': '+x (right)', '-x': '−x (left)', '+y': '+y (up)', '-y': '−y (down)', '+z': '+z (towards you)', '-z': '−z (away)' };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const unit = (v, fall = [1, 0, 0]) => {
  const n = Math.hypot(v?.[0] ?? 0, v?.[1] ?? 0, v?.[2] ?? 0);
  return n > 1e-9 ? [v[0] / n, v[1] / n, v[2] / n] : fall.slice();
};
const strengthOf = (s) => clamp(+s || RULES.push.strength, RULES.push.minN, RULES.push.maxN);

/** A click's push: its way (PUSH_DIRS; 'view': along viewDir, the camera's ray in the object's frame) and how hard. */
export function pushOfClick({ dir = 'view', strength = RULES.push.strength, viewDir = null } = {}) {
  const d = dir === 'view' || !PUSH_DIRS[dir] ? unit(viewDir, [0, 0, -1]) : PUSH_DIRS[dir].slice();
  return { direction: d, strength: strengthOf(strength) };
}
/** A drag's push: from a to b (the object's frame), how hard by its length; null: too short to be a drag. */
export function pushOfDrag(a, b, { px = Infinity } = {}) {
  if (!a || !b || px < RULES.push.dragPx) return null;
  const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-6) return null;
  return { direction: unit(v), strength: strengthOf(len * RULES.push.dragNPerMetre) };
}

/** An element checked: its type known, its direction a unit vector, its size within the file's. */
export function normalizeForceElement(e = {}) {
  const type = FORCE_TYPES[e.type] ? e.type : 'wind';
  const p = Array.isArray(e.p) && e.p.length === 3 && e.p.every(Number.isFinite) ? e.p.slice() : [0, 0, 0];
  return {
    id: String(e.id ?? `${type}-${Math.random().toString(36).slice(2, 8)}`),
    type,
    on: e.on !== false,
    p,
    dir: unit(e.dir, [1, 0, 0]),
    size: clamp(Number.isFinite(+e.size) && e.size !== null ? +e.size : 1, RULES.field.minSize, RULES.field.maxSize),
  };
}

/** A new element out from the object's side (the n-th: round it), aimed at its middle. bounds: objects/design.js meshBounds. */
export function placeElement(type, bounds, n = 0) {
  const c = bounds?.center ?? [0, 0, 0];
  const s = bounds?.size ?? [1, 1, 1];
  const R = Math.max(s[0], s[2]) / 2 + RULES.field.standOff;
  // (the first from −x pushing along +x, the next round it a quarter at a time)
  const a = Math.PI + n * (Math.PI / 2);
  const p = [c[0] + R * Math.cos(a), c[1], c[2] + R * Math.sin(a)];
  // (aimed at its middle: a jet's way; a blast and a well act all round, their arrow still shows the object)
  const dir = [c[0] - p[0], 0, c[2] - p[2]];
  return normalizeForceElement({ id: `${type}-${n + 1}`, type, p, dir, size: 1, on: true });
}

const JET = { kind: 'jet', p: [0, 0, 0], dir: [1, 0, 0], speed: 0, nozzle: 0, spread: 0, range: 0 };
const V = [0, 0, 0];
/** One element's pressure (Pa) at p as a vector (into out); nothing while it is off. */
export function forceAt(el, p, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  if (!el?.on) return out;
  const T = FORCE_TYPES[el.type];
  if (!T) return out;
  const F = RULES.field;
  const dx = p[0] - el.p[0], dy = p[1] - el.p[1], dz = p[2] - el.p[2];
  const r = Math.hypot(dx, dy, dz);
  if (T.law === 'jet') {
    // (the world's wind jet: sim/stirrers.js; its pressure on what it meets, 0.5 ρ v² Cd)
    JET.p = el.p;
    JET.dir = el.dir;
    JET.speed = T.speed * el.size;
    JET.nozzle = T.nozzle;
    JET.spread = T.spread;
    JET.range = T.range;
    V[0] = V[1] = V[2] = 0;
    jetWind(JET, p, V);
    const v = Math.hypot(V[0], V[1], V[2]);
    if (v < 1e-9) return out;
    const q = 0.5 * F.airDensity * v * v * F.drag;
    out[0] = (V[0] / v) * q;
    out[1] = (V[1] / v) * q;
    out[2] = (V[2] / v) * q;
  } else if (T.law === 'blast') {
    // (side-on overpressure out from it: sim/blastLaw.js)
    if (r < 1e-6) return out;
    const dP = blastAt(T.kg * el.size, r).dP;
    out[0] = (dx / r) * dP;
    out[1] = (dy / r) * dP;
    out[2] = (dz / r) * dP;
  } else if (T.law === 'well') {
    if (r < 1e-6) return out;
    const k = (T.pa * el.size) / (1 + (r / T.radius) ** 2);
    out[0] = (-dx / r) * k;
    out[1] = (-dy / r) * k;
    out[2] = (-dz / r) * k;
  }
  return out;
}

const P = [0, 0, 0], Fv = [0, 0, 0];
/**
 * The mesh as the elements push it: each vertex moved by the pressures summed (shiftPerPa of the object's size
 * per Pa, at most maxShare of it), times its part's flexibility. → { pos (a copy), peak (m) }.
 */
export function fieldPushed(mesh, elements = [], { flex = null } = {}) {
  const pos = mesh.pos.slice();
  const on = elements.filter((e) => e?.on);
  if (!on.length) return { pos, peak: 0 };
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], pos[i + k])), (mx[k] = Math.max(mx[k], pos[i + k]));
  const size = Math.max(1e-3, Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]));
  const F = RULES.field;
  // (a vertex's flexibility: its faces' part's, the most of them)
  let fl = null;
  if (flex && mesh.reg && mesh.idx) {
    fl = new Float32Array(pos.length / 3);
    for (let t = 0; t < mesh.reg.length; t++) {
      const f = clamp(+flex(mesh.reg[t]) || 0, 0, 1);
      for (let q = 0; q < 3; q++) {
        const v = mesh.idx[t * 3 + q];
        if (f > fl[v]) fl[v] = f;
      }
    }
  }
  let peak = 0;
  const cap = F.maxShare * size;
  for (let i = 0; i < pos.length; i += 3) {
    P[0] = pos[i];
    P[1] = pos[i + 1];
    P[2] = pos[i + 2];
    let sx = 0, sy = 0, sz = 0;
    for (const e of on) {
      forceAt(e, P, Fv);
      sx += Fv[0];
      sy += Fv[1];
      sz += Fv[2];
    }
    const pa = Math.hypot(sx, sy, sz);
    if (pa < 1e-9) continue;
    const m = Math.min(cap, pa * F.shiftPerPa * size) * (fl ? fl[i / 3] : 1);
    pos[i] += (sx / pa) * m;
    pos[i + 1] += (sy / pa) * m;
    pos[i + 2] += (sz / pa) * m;
    if (m > peak) peak = m;
  }
  return { pos, peak };
}

/** The elements of each object for this session: { of(id), add(id, el), set(id, elId, patch), toggle, remove, clear, onChange }. */
export function createForceSet() {
  const by = new Map();
  const subs = new Set();
  const list = (id) => by.get(id) ?? (by.set(id, []), by.get(id));
  const changed = (id, what) => {
    for (const f of subs) f(id, what);
  };
  return {
    of: (id) => list(id),
    add(id, el) {
      const L = list(id);
      const E = normalizeForceElement(el);
      // (an id once: a second wind is wind-2)
      let n = L.length + 1;
      while (L.some((x) => x.id === E.id)) E.id = `${E.type}-${++n}`;
      L.push(E);
      changed(id, 'add');
      return E;
    },
    set(id, elId, patch = {}) {
      const L = list(id);
      const k = L.findIndex((x) => x.id === elId);
      if (k < 0) return null;
      L[k] = normalizeForceElement({ ...L[k], ...patch, id: elId });
      changed(id, 'set');
      return L[k];
    },
    toggle(id, elId, on) {
      const E = list(id).find((x) => x.id === elId);
      if (!E) return null;
      E.on = on ?? !E.on;
      changed(id, 'toggle');
      return E;
    },
    remove(id, elId) {
      const L = list(id);
      const k = L.findIndex((x) => x.id === elId);
      if (k >= 0) L.splice(k, 1);
      changed(id, 'remove');
      return k >= 0;
    },
    clear(id) {
      by.delete(id);
      changed(id, 'clear');
    },
    onChange(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
