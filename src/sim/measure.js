/**
 * Body measurements (FEAT-514, WP-MEASURE): a person's girths and lengths read from his body's surface at rest, as a
 * tailor's tape takes them, and his body sized to measurements typed in. Pure: no three, numbers and the named levels in
 * src/files/rules/measure.json.
 *
 * The surface (`restSurface`): his body's meshes (the figure's bind positions, his muscle and fat baked in) put where his
 * skeleton's layout takes them at rest (sim/body.js layout: v' = J'(bone) + M(bone) (v − J(bone)), by each vertex's skin
 * weights), each vertex with its main bone. operator/measureFig.js gathers them from a figure or its assets.
 *
 *  - **A girth** (`girthAt`, `measureBody`): the cross-section of the body's parts skinned to the level's bones (the arm's
 *    triangles are not the chest's) cut by a plane across the level's axis (two joints), the tape's path round it: the
 *    perimeter of the section's convex hull (a tape bridges the hollows, as on a body). Its place: a fraction of those
 *    vertices' extent along the axis, or the narrowest (the waist) or the widest (the hips, the head) over a range of it.
 *  - **A length**: the height (the top of the body over the floor), a sum of joint-to-joint segments (the arm, by his bones,
 *    straight whatever pose the bind has), a distance between joints (the shoulders), a height of a landmark (the crotch:
 *    the lowest of the trunk between the legs), between two levels (the back: the nape to the waist), a girth's extent (the
 *    head's length and breadth), a bone's reach (the hand: the wrist to the farthest fingertip; the foot: heel to toe).
 *  - **Sizing** (`solveSizing`): targets (cm) reached by moving one knob each (src/files/rules/measure.json solve: the
 *    head's size for its circumference, fatness for the waist, the frame's widths, the long bones for the height),
 *    passes over all of them till each is within the tolerance (they pull on each other: the torso's width moves the
 *    waist too). The measuring is the caller's (a function body → measurements): the mesh it reads is the figure's.
 *  - **The ruler** (`rulerMarks`): its marks by height, every cm, labelled every 10, with feet and inches on its other side.
 */
import R from '../files/rules/measure.json' with { type: 'json' };
import { normalizeBody, BODY_FIELDS } from './body.js';
import SCULPT from '../files/rules/bodySculpt.json' with { type: 'json' };
import { setFatness, fatnessOf, setMuscle, muscleOf } from './bodyDesign.js';

export const MEASURE = R;
/** The girths and the lengths, in the panel's order: { key: { label, … } }. */
export const GIRTHS = R.girths;
export const LENGTHS = R.lengths;
export const GIRTH_KEYS = Object.keys(R.girths);
export const LENGTH_KEYS = Object.keys(R.lengths);
export const MEASURE_KEYS = [...LENGTH_KEYS, ...GIRTH_KEYS];
/** A measurement's definition (girth or length). */
export const measureDef = (k) => R.girths[k] ?? R.lengths[k] ?? null;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * His body's surface at rest. parts: [{ pos (bind positions, Float32Array xyz), si, sw (skin indices and weights, 4 a
 * vertex), index (triangles), name?: string }]; boneName(i) → the layout's joint a skeleton bone index stands for (a
 * finger's bone: its hand's; null: left out); map(name, p) → p (bind) where that joint's map takes it (sim/body.js layout
 * map). → { parts: [{ pos (rest), index, bone: [name per vertex], name }] }.
 */
export function restSurface(parts, boneName, map) {
  const out = [];
  for (const P of parts) {
    const n = P.pos.length / 3, pos = new Float32Array(n * 3), bone = new Array(n);
    for (let v = 0; v < n; v++) {
      const p = [P.pos[v * 3], P.pos[v * 3 + 1], P.pos[v * 3 + 2]];
      let x = 0, y = 0, z = 0, ws = 0, best = -1, bw = -1;
      for (let k = 0; k < 4; k++) {
        const w = P.sw[v * 4 + k];
        if (!w) continue;
        const nm = boneName(P.si[v * 4 + k]);
        if (!nm) continue;
        const q = map(nm, p);
        x += w * q[0], y += w * q[1], z += w * q[2], ws += w;
        if (w > bw) (bw = w), (best = nm);
      }
      if (ws > 0) (pos[v * 3] = x / ws), (pos[v * 3 + 1] = y / ws), (pos[v * 3 + 2] = z / ws);
      else (pos[v * 3] = p[0]), (pos[v * 3 + 1] = p[1]), (pos[v * 3 + 2] = p[2]);
      bone[v] = best === -1 ? null : best;
    }
    out.push({ pos, index: P.index, bone, name: P.name ?? '' });
  }
  return { parts: out };
}

/** The 2-D convex hull of points [[u, w, i]] (monotone chain): the points in order round it. */
export function hull2(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
/** A closed loop's length (points [x, y, z]). */
export function loopLength(L) {
  let s = 0;
  for (let i = 0; i < L.length; i++) s += len(sub(L[(i + 1) % L.length], L[i]));
  return s;
}
/** Two unit vectors across n (u, w: u as near his x as n lets it, else his up). */
function across(n) {
  const ref = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = norm(sub(ref, n.map((c) => c * dot(ref, n))));
  return [u, cross(n, u)];
}
/** Whether a vertex counts for a set of bones (a Set of names). */
const inSet = (S, b) => b != null && S.has(b);

/** (girthAt's) a surface's triangles skinned to a set of bones (two of their three vertices): 9 floats each, kept per set. */
const TRIS = new WeakMap();
function trisOf(S, bones) {
  let m = TRIS.get(S);
  if (!m) TRIS.set(S, (m = new Map()));
  const key = [...bones].sort().join(',');
  let T = m.get(key);
  if (T) return T;
  const out = [];
  for (const P of S.parts) {
    const { pos, index, bone } = P;
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      if ((inSet(bones, bone[a]) ? 1 : 0) + (inSet(bones, bone[b]) ? 1 : 0) + (inSet(bones, bone[c]) ? 1 : 0) < 2) continue;
      for (const i of [a, b, c]) out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    }
  }
  m.set(key, (T = Float32Array.from(out)));
  return T;
}
/**
 * The tape round the body at a plane (point p, unit normal n) over the parts' triangles skinned to bones (a Set of joint
 * names: two of a triangle's three vertices). side: [axis, sign] keeps only the section on that side of the axis's middle
 * (a thigh: the one leg). → { cm (its length, cm), loop: [[x, y, z]…] (the hull, in order) } or null (nothing cut).
 */
export function girthAt(S, bones, p, n, { side = null } = {}) {
  const [u, w] = across(n);
  const T = trisOf(S, bones);
  const pts = [], d = [0, 0, 0];
  for (let t = 0; t < T.length; t += 9) {
    for (let k = 0; k < 3; k++) d[k] = (T[t + k * 3] - p[0]) * n[0] + (T[t + k * 3 + 1] - p[1]) * n[1] + (T[t + k * 3 + 2] - p[2]) * n[2];
    if ((d[0] > 0 && d[1] > 0 && d[2] > 0) || (d[0] <= 0 && d[1] <= 0 && d[2] <= 0)) continue;
    for (let e = 0; e < 3; e++) {
      const f = (e + 1) % 3, d0 = d[e], d1 = d[f];
      if ((d0 > 0) === (d1 > 0) || d0 === d1) continue;
      const s = d0 / (d0 - d1), A = t + e * 3, B = t + f * 3;
      const q = [T[A] + (T[B] - T[A]) * s, T[A + 1] + (T[B + 1] - T[A + 1]) * s, T[A + 2] + (T[B + 2] - T[A + 2]) * s];
      if (side && Math.sign(q[side[0]]) !== side[1]) continue;
      const r = sub(q, p);
      pts.push([dot(r, u), dot(r, w)]);
    }
  }
  if (pts.length < 3) return null;
  const H = hull2(pts);
  const loop = H.map(([a, b]) => [p[0] + u[0] * a + w[0] * b, p[1] + u[1] * a + w[1] * b, p[2] + u[2] * a + w[2] * b]);
  return { cm: +(loopLength(loop) * 100).toFixed(1), loop };
}

/** The extent of a set of bones' vertices along a unit axis from a point: [lo, hi] (m), or null. */
export function extentAlong(S, bones, o, ax, side = null) {
  let lo = Infinity, hi = -Infinity;
  for (const P of S.parts)
    for (let v = 0; v < P.bone.length; v++) {
      if (!inSet(bones, P.bone[v])) continue;
      const q = [P.pos[v * 3], P.pos[v * 3 + 1], P.pos[v * 3 + 2]];
      if (side && Math.sign(q[side[0]]) !== side[1]) continue;
      const t = dot(sub(q, o), ax);
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    }
  return lo <= hi ? [lo, hi] : null;
}
/** A girth's axis: [origin, unit axis] from its joints (J: name → [x, y, z]); 'up' the vertical through the first. */
function axisOf(def, J) {
  const a = J[def.axis[0]];
  if (def.axis[1] === 'up') return [a, [0, 1, 0]];
  return [a, norm(sub(J[def.axis[1]], a))];
}
/** A level's side: the right ('R' in its first bone's name: his right, x < 0) or the left, for a limb's girth. */
const sideOf = (def) => (def.side === 'R' ? [0, -1] : def.side === 'L' ? [0, 1] : null);
/** A tilt of the plane's normal about his x (radians): the head's tape lower over the brow than at the back. */
function tilt(n, a) {
  if (!a) return n;
  const c = Math.cos(a), s = Math.sin(a);
  return norm([n[0], n[1] * c - n[2] * s, n[1] * s + n[2] * c]);
}

/**
 * A girth by its definition (src/files/rules/measure.json girths: bones, axis, at | range + mode 'min' | 'max', tilt,
 * side, extentBones). → { cm, loop, at (the fraction of the extent it was taken at), p, n } or null.
 */
export function girthOf(S, J, key) {
  const def = R.girths[key];
  if (!def) return null;
  const bones = new Set(def.bones);
  const [o, ax] = axisOf(def, J);
  const sd = sideOf(def);
  // (span 'joints': the fractions along the axis's two joints, not the vertices' extent: the neck, the wrist)
  const E = def.span === 'joints' ? [0, len(sub(J[def.axis[1]], J[def.axis[0]]))] : extentAlong(S, def.extentBones ? new Set(def.extentBones) : bones, o, ax, sd);
  if (!E) return null;
  const n = tilt(ax, def.tilt ?? 0);
  const at = (f) => {
    const t = E[0] + (E[1] - E[0]) * f;
    const p = [o[0] + ax[0] * t, o[1] + ax[1] * t, o[2] + ax[2] * t];
    const g = girthAt(S, bones, p, n, { side: sd });
    return g ? { ...g, at: f, p, n } : null;
  };
  if (!def.mode) return at(def.at);
  const [f0, f1] = def.range, N = R.search.steps;
  let best = null;
  for (let i = 0; i <= N; i++) {
    const g = at(f0 + ((f1 - f0) * i) / N);
    if (!g) continue;
    if (!best || (def.mode === 'min' ? g.cm < best.cm : g.cm > best.cm)) best = g;
  }
  return best;
}
/** The highest and lowest point of every part: [min y, max y]. */
function heightRange(S, bones = null) {
  let lo = Infinity, hi = -Infinity;
  for (const P of S.parts)
    for (let v = 0; v < P.bone.length; v++) {
      if (bones && !inSet(bones, P.bone[v])) continue;
      const y = P.pos[v * 3 + 1];
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
  return [lo, hi];
}
/** The lowest of a set of bones' vertices within a band about his middle (|x| < band): the crotch. */
function lowestNear(S, bones, band) {
  let lo = Infinity, at = null;
  for (const P of S.parts)
    for (let v = 0; v < P.bone.length; v++) {
      if (!inSet(bones, P.bone[v]) || Math.abs(P.pos[v * 3]) > band) continue;
      const y = P.pos[v * 3 + 1];
      if (y < lo) (lo = y), (at = [P.pos[v * 3], y, P.pos[v * 3 + 2]]);
    }
  return at;
}
/** The farthest of a set of bones' vertices from a point: [its distance, the point]. */
function farthest(S, bones, o, ax = null) {
  let d = -1, at = null;
  for (const P of S.parts)
    for (let v = 0; v < P.bone.length; v++) {
      if (!inSet(bones, P.bone[v])) continue;
      const q = [P.pos[v * 3], P.pos[v * 3 + 1], P.pos[v * 3 + 2]];
      const r = ax ? Math.abs(dot(sub(q, o), ax)) : len(sub(q, o));
      if (r > d) (d = r), (at = q);
    }
  return [d, at];
}

/**
 * A length by its definition (src/files/rules/measure.json lengths: kind height | chain | between | crotch | levels |
 * extent | reach, add (m)). G: the girths taken (the levels and the head's section). → { cm, line: [[x,y,z], [x,y,z]] } or null.
 */
export function lengthOf(S, J, key, G = {}) {
  const def = R.lengths[key];
  if (!def) return null;
  const add = def.add ?? 0;
  const out = (m, a, b) => ({ cm: +((m + add) * 100).toFixed(1), line: [a, b] });
  switch (def.kind) {
    case 'height': {
      const [lo, hi] = heightRange(S);
      const x = R.ruler.at[0];
      return out(hi - Math.min(0, lo), [x * 0.5, 0, 0], [x * 0.5, hi, 0]);
    }
    case 'chain': {
      let m = 0;
      for (let i = 0; i + 1 < def.joints.length; i++) m += len(sub(J[def.joints[i + 1]], J[def.joints[i]]));
      return out(m, J[def.joints[0]], J[def.joints[def.joints.length - 1]]);
    }
    case 'between':
      return out(len(sub(J[def.joints[1]], J[def.joints[0]])), J[def.joints[0]], J[def.joints[1]]);
    case 'crotch': {
      const c = lowestNear(S, new Set(def.bones), def.band);
      if (!c) return null;
      return out(c[1], [c[0], 0, c[2]], c);
    }
    case 'levels': {
      const a = def.from === 'joint' ? J[def.joint] : null, g = G[def.to] ?? girthOf(S, J, def.to);
      if (!a || !g) return null;
      const b = [a[0], g.p[1], a[2]];
      return out(a[1] - g.p[1], a, b);
    }
    case 'extent': {
      const g = G[def.girth] ?? girthOf(S, J, def.girth);
      if (!g) return null;
      const ax = def.along === 'x' ? 0 : def.along === 'y' ? 1 : 2;
      let lo = null, hi = null;
      for (const q of g.loop) {
        if (!lo || q[ax] < lo[ax]) lo = q;
        if (!hi || q[ax] > hi[ax]) hi = q;
      }
      return out(hi[ax] - lo[ax], lo, hi);
    }
    case 'reach': {
      const o = J[def.joint];
      const ax = def.axis ? norm(sub(J[def.axis[1]], J[def.axis[0]])) : null;
      if (def.span) {
        // (heel to toe: the bone's vertices' extent along his forward)
        const E = extentAlong(S, new Set(def.bones), o, [0, 0, 1]);
        if (!E) return null;
        return out(E[1] - E[0], [o[0], 0.01, o[2] + E[0]], [o[0], 0.01, o[2] + E[1]]);
      }
      const [d, at] = farthest(S, new Set(def.bones), o, ax);
      return at ? out(d, o, at) : null;
    }
    default:
      return null;
  }
}

/**
 * Every measurement of a body's surface: { key: { cm, in, loop? | line?, label, kind: 'girth' | 'length' } }. J: the layout's
 * joints at rest. The girths a sex has not (under-bust: a woman's) left out for him (sex 'male').
 */
export function measureBody(S, J, { sex = null, only = null } = {}) {
  const M = {}, G = {};
  for (const k of GIRTH_KEYS) {
    const d = R.girths[k];
    if (d.sex && sex && d.sex !== sex) continue;
    if (only && !only.includes(k) && !needed(k, only)) continue;
    const g = girthOf(S, J, k);
    if (!g) continue;
    G[k] = g;
    M[k] = { cm: g.cm, in: +(g.cm / 2.54).toFixed(1), loop: g.loop, label: d.label, kind: 'girth' };
  }
  for (const k of LENGTH_KEYS) {
    if (only && !only.includes(k)) continue;
    const l = lengthOf(S, J, k, G);
    if (l) M[k] = { cm: l.cm, in: +(l.cm / 2.54).toFixed(1), line: l.line, label: R.lengths[k].label, kind: 'length' };
  }
  if (only) for (const k of Object.keys(M)) if (!only.includes(k)) delete M[k];
  return M;
}
/** Whether girth k is read by one of the lengths asked for (the waist for the back's length). */
const needed = (k, only) => only.some((l) => R.lengths[l] && (R.lengths[l].to === k || R.lengths[l].girth === k));
/** Just the numbers: { key: cm }. */
export const measureNumbers = (M) => Object.fromEntries(Object.entries(M).map(([k, v]) => [k, v.cm]));

/** The free tape: two points on the skin, the straight distance between them (cm). */
export const tapeCm = (a, b) => +(len(sub(b, a)) * 100).toFixed(1);

/* ------------------------------------------------------------------ sizing by measurements */

/** A body's height factor as sexBody gives it (bodySculpt.json person.heightOn): the long bones over his sex's preset's, weighted. */
const HEIGHT_ON = SCULPT.person.heightOn;
/**
 * The knobs a measurement is sized by (src/files/rules/measure.json solve.knobs): get(B) → its value, set(B, v) → the body
 * (normalized), [min, max].
 */
export function knob(name) {
  const K = R.solve.knobs[name];
  if (!K) return null;
  if (K.kind === 'bone') {
    const F = BODY_FIELDS[K.field];
    return { name, min: F.min, max: F.max, get: (B) => B?.[K.field] ?? 1, set: (B, v) => normalizeBody({ ...(B ?? {}), [K.field]: clamp(v, F.min, F.max) }) ?? null };
  }
  if (K.kind === 'bones') {
    // (several bones by one factor over their values now: the arm's two, the long bones for the height by their shares)
    const W = K.fields === 'heightOn' ? HEIGHT_ON : Object.fromEntries(K.fields.map((f) => [f, 1]));
    return {
      name, min: K.min, max: K.max, rel: true,
      get: () => 1,
      set: (B, v) => {
        const o = { ...(B ?? {}) };
        for (const [f, w] of Object.entries(W)) {
          const F = BODY_FIELDS[f];
          if (F) o[f] = clamp((B?.[f] ?? 1) * (1 + (v - 1) * w), F.min, F.max);
        }
        return normalizeBody(o);
      },
    };
  }
  if (K.kind === 'fatness') return { name, min: 0, max: 1, get: (B) => fatnessOf(B), set: (B, v) => setFatness(B ?? { preset: 'average' }, clamp(v, 0, 1)) };
  if (K.kind === 'muscle') return { name, min: 0, max: 1, get: (B) => muscleOf(B), set: (B, v) => setMuscle(B ?? { preset: 'average' }, clamp(v, 0, 1)) };
  return null;
}
/** The knob a measurement is sized by (null: none; it follows the others). */
export const knobOf = (k) => (measureDef(k)?.solve ? knob(measureDef(k).solve) : null);
/** The measurements that can be typed in (sized by a knob of their own). */
export const SIZABLE = MEASURE_KEYS.filter((k) => measureDef(k)?.solve);

/**
 * A body sized to measurements. B: the body to start from (null: the average man); targets: { key: cm } (keys SIZABLE;
 * others ignored); measure(B, keys) → { key: cm } (the caller's: the figure's mesh). Every target's knob moved together
 * (they pull on each other: fatness fills the hips as well as the waist): a damped Gauss-Newton step on the knobs'
 * values, each knob's slope on each measurement by a forward difference of half its probe, the step kept in the knobs'
 * ranges; stops when every target is within tol (cm), or when a step gains nothing (a target out of reach: the nearest
 * body), or after the passes. Knobs of several bones (the height's, the arm's) are factors over the starting body's
 * bones, set first; a bone of their own set after them (the head's size over the height's share of it).
 * → { body, got: { key: cm }, off: { key: cm (got − target) }, ok, passes, evals }.
 */
export function solveSizing(B, targets, measure, { tol = R.solve.tolCm, passes = R.solve.passes } = {}) {
  const keys = R.solve.order.filter((k) => Number.isFinite(targets?.[k]) && knobOf(k));
  const B0 = normalizeBody(B) ?? null;
  // (one knob per name: two targets on one knob (none today) would share it)
  const K = [...new Map(keys.map((k) => [knobOf(k).name, knobOf(k)])).values()].sort((a, b) => (b.rel ? 1 : 0) - (a.rel ? 1 : 0));
  const x0 = K.map((k) => (k.rel ? 1 : k.get(B0)));
  const bodyAt = (x) => K.reduce((b, k, i) => k.set(b, x[i]), B0);
  let evals = 0;
  const read = (b) => (evals++, measure(b, keys));
  const err = (g) => keys.map((k) => (Number.isFinite(g[k]) ? targets[k] - g[k] : 0));
  const cost = (r) => r.reduce((s, v) => s + v * v, 0);
  let x = x0.slice(), body = bodyAt(x), got = keys.length ? read(body) : {}, r = err(got);
  let pass = 0, lambda = R.solve.damping;
  for (; pass < passes && r.some((v) => Math.abs(v) > tol); pass++) {
    // the slopes: d(measurement) / d(knob)
    const Jm = keys.map(() => new Array(K.length).fill(0));
    K.forEach((k, j) => {
      const h0 = R.solve.probe[k.name] / 2;
      // (forward, or backward at the top of its range)
      const h = x[j] + h0 > k.max ? -h0 : h0;
      const xs = x.slice();
      xs[j] = x[j] + h;
      const g = read(bodyAt(xs));
      keys.forEach((m, i) => (Jm[i][j] = Number.isFinite(g[m]) && Number.isFinite(got[m]) ? (g[m] - got[m]) / h : 0));
    });
    // (JᵀJ + λ diag) dx = Jᵀ r, each knob's column scaled by its probe so the damping weighs them alike
    let improved = false;
    for (let tries = 0; tries < 4 && !improved; tries++) {
      // (a knob at the end of its range that the step pushes further held there, the step solved again without it: the
      // others are not moved as if it had gone on, a target out of reach no excuse to miss the rest)
      const sc = K.map((k) => R.solve.probe[k.name]);
      let dx = dampedStep(Jm, r, lambda, sc);
      for (let held = 0; held < K.length; held++) {
        const j = K.findIndex((k, q) => sc[q] && ((x[q] <= k.min + 1e-9 && dx[q] < 0) || (x[q] >= k.max - 1e-9 && dx[q] > 0)));
        if (j < 0) break;
        sc[j] = 0;
        dx = dampedStep(Jm, r, lambda, sc);
      }
      const xn = x.map((v, j) => clamp(v + dx[j], K[j].min, K[j].max));
      if (xn.every((v, j) => Math.abs(v - x[j]) < 1e-6)) break;
      const bn = bodyAt(xn), gn = read(bn), rn = err(gn);
      if (cost(rn) < cost(r)) ((x = xn), (body = bn), (got = gn), (r = rn), (improved = true), (lambda = Math.max(1e-4, lambda / 3)));
      else lambda *= 4;
    }
    if (!improved) break;
  }
  const off = Object.fromEntries(keys.map((k) => [k, +(got[k] - targets[k]).toFixed(1)]));
  return { body, got: Object.fromEntries(keys.map((k) => [k, got[k]])), off, ok: keys.every((k) => Math.abs(off[k]) <= tol), passes: pass, evals };
}
/**
 * Sizing on two meshes: solved on the coarse one (fast: its many readings), then the fine one (the one drawn) read once
 * and the targets moved by what the two differ by there, solved again from there on the coarse one, read on the fine one.
 * coarse, fine: measure functions as solveSizing's (fine null: the coarse alone). → solveSizing's result, got and off
 * the fine mesh's.
 */
export function sizeBody(B, targets, coarse, fine = null, opts = {}) {
  let r = solveSizing(B, targets, coarse, opts);
  if (!fine) return r;
  const keys = Object.keys(r.got);
  if (!keys.length) return r;
  const tol = opts.tol ?? R.solve.tolCm;
  let f = fine(r.body, keys);
  for (let i = 0; i < 2 && keys.some((k) => Math.abs(f[k] - targets[k]) > tol); i++) {
    const T2 = Object.fromEntries(keys.map((k) => [k, targets[k] - (f[k] - r.got[k])]));
    r = solveSizing(r.body, T2, coarse, opts);
    f = fine(r.body, keys);
  }
  const off = Object.fromEntries(keys.map((k) => [k, +(f[k] - targets[k]).toFixed(1)]));
  return { ...r, got: Object.fromEntries(keys.map((k) => [k, f[k]])), off, ok: keys.every((k) => Math.abs(off[k]) <= tol) };
}
/** (solveSizing's) the damped least-squares step: J (m × n, rows the measurements), r (m), λ, s (n: each column's scale). */
export function dampedStep(J, r, lambda, s) {
  const n = s.length, m = r.length;
  const A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  for (let a = 0; a < n; a++) {
    for (let c = 0; c < n; c++) {
      let v = 0;
      for (let i = 0; i < m; i++) v += J[i][a] * s[a] * J[i][c] * s[c];
      A[a][c] = v;
    }
    let v = 0;
    for (let i = 0; i < m; i++) v += J[i][a] * s[a] * r[i];
    b[a] = v;
  }
  for (let a = 0; a < n; a++) A[a][a] += lambda * (A[a][a] || 1);
  // (Gauss with partial pivoting)
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let q = c + 1; q < n; q++) if (Math.abs(A[q][c]) > Math.abs(A[p][c])) p = q;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    if (Math.abs(A[c][c]) < 1e-12) continue;
    for (let q = c + 1; q < n; q++) {
      const f = A[q][c] / A[c][c];
      for (let k = c; k < n; k++) A[q][k] -= f * A[c][k];
      b[q] -= f * b[c];
    }
  }
  const y = new Array(n).fill(0);
  for (let c = n - 1; c >= 0; c--) {
    let v = b[c];
    for (let k = c + 1; k < n; k++) v -= A[c][k] * y[k];
    y[c] = Math.abs(A[c][c]) < 1e-12 ? 0 : v / A[c][c];
  }
  return y.map((v, a) => v * s[a]);
}

/* ------------------------------------------------------------------ the ruler */

/**
 * A ruler's marks up to a height h (m): { cm: [{ y, major (every 10 cm), label? }], inch: [{ y, foot (every 12 in), label? }], top }.
 * Its spacing, labels and reach in src/files/rules/measure.json ruler.
 */
export function rulerMarks(h) {
  const RU = R.ruler;
  const top = Math.max(RU.minM, Math.ceil((h + RU.overM) * 10) / 10);
  const cm = [];
  for (let c = 0; c <= Math.round(top * 100); c += RU.minorCm) {
    const major = c % RU.majorCm === 0;
    cm.push({ y: c / 100, major, ...(major ? { label: String(c) } : {}) });
  }
  const inch = [];
  for (let i = 0; i * 0.0254 <= top + 1e-9; i++) {
    const foot = i % 12 === 0;
    inch.push({ y: +(i * 0.0254).toFixed(4), foot, ...(foot ? { label: `${i / 12}′` } : i % RU.inchLabel === 0 ? { label: `${i % 12}″` } : {}) });
  }
  return { cm, inch, top };
}
/** A height (cm) in feet and inches ("5′ 10″"). */
export function feetInches(cm) {
  const t = Math.round(cm / 2.54);
  return `${Math.floor(t / 12)}′ ${t % 12}″`;
}
