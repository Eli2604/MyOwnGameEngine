/**
 * Curves for cables (WP-CABLES3, FEAT-395): a curve object's control points made whole and drawn as a
 * polyline, the same for a bezier path, a NURBS curve (clamped, uniform, with weights) and a plain
 * polyline. Pure: no three.js, no DOM (models/curve.js is the scene object, objects/cableSources.js reads
 * curves for the cable's curve nodes, editor/curveMarkers.js draws them and their handles).
 *
 *   curve: { type: 'bezier' | 'nurbs' | 'poly', points: [[x, y, z], …] (its own frame), weights?, degree?, closed? }
 *
 * A bezier path is cubic: its points are anchor, handle, handle, anchor, handle, handle, anchor … (a
 * last incomplete span is drawn straight to its last point). Numbers: src/files/rules/cableShapes.json curve.
 */
import RULES from '../files/rules/cableShapes.json' with { type: 'json' };

export const CURVE_RULES = RULES.curve;
export const CURVE_TYPES = ['bezier', 'nurbs', 'poly'];

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const finite = (v) => Number.isFinite(+v);
const vec3 = (v) => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(finite) ? v.slice(0, 3).map((q) => r4(+q)) : null);

/** A curve made whole: its type, its control points (at least two), weights (NURBS), degree, closed; or null. */
export function normalizeCurve(c) {
  if (!c) return null;
  const raw = Array.isArray(c) ? { points: c } : typeof c === 'object' ? c : null;
  if (!raw) return null;
  const list = Array.isArray(raw.points) ? raw.points : Array.isArray(raw.controls) ? raw.controls : [];
  const points = list.map((q) => vec3(Array.isArray(q) ? q : q?.point ?? q?.p)).filter(Boolean);
  if (points.length < 2) return null;
  const type = CURVE_TYPES.includes(String(raw.type).toLowerCase()) ? String(raw.type).toLowerCase() : raw.smooth ? 'nurbs' : 'poly';
  const out = { type, points };
  if (type === 'nurbs') {
    const w = Array.isArray(raw.weights) ? raw.weights.map((v) => (finite(v) && +v > 0 ? +v : 1)) : null;
    if (w && w.some((v) => v !== 1)) out.weights = points.map((_, i) => w[i] ?? 1);
    const d = Math.round(+raw.degree);
    if (Number.isInteger(d) && d >= 1 && d !== RULES.curve.degree) out.degree = Math.min(5, d);
  }
  if (raw.closed) out.closed = true;
  return out;
}

/** The default curve of a new curve object (the rules'). */
export function defaultCurve() {
  return { type: RULES.curve.defaultType, points: RULES.curve.default.map((p) => p.slice()) };
}

function bezier(P, steps) {
  const out = [P[0].slice()];
  let i = 0;
  for (; i + 3 < P.length; i += 3) {
    const [a, b, c, d] = [P[i], P[i + 1], P[i + 2], P[i + 3]];
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      out.push([0, 1, 2].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]));
    }
  }
  // (an incomplete last span: straight on through its points)
  for (i = i + 1; i < P.length; i++) if (i > 0) out.push(P[i].slice());
  return out;
}

/** A clamped uniform knot vector for n control points of degree p. */
export function clampedKnots(n, p) {
  const m = n + p + 1;
  const U = [];
  for (let i = 0; i < m; i++) U.push(i <= p ? 0 : i >= m - p - 1 ? 1 : (i - p) / (n - p));
  return U;
}

/** A point of a NURBS curve at u (0..1): de Boor on homogeneous points. */
export function nurbsAt(P, W, p, U, u) {
  const n = P.length;
  const uu = Math.min(1 - 1e-9, Math.max(0, u));
  let k = p;
  while (k < n - 1 && U[k + 1] <= uu) k++;
  const d = [];
  for (let j = 0; j <= p; j++) {
    const i = Math.min(n - 1, Math.max(0, j + k - p));
    const w = W[i];
    d.push([P[i][0] * w, P[i][1] * w, P[i][2] * w, w]);
  }
  for (let r = 1; r <= p; r++)
    for (let j = p; j >= r; j--) {
      const i = j + k - p;
      const den = U[i + p - r + 1] - U[i];
      const a = den > 0 ? (uu - U[i]) / den : 0;
      for (let q = 0; q < 4; q++) d[j][q] = (1 - a) * d[j - 1][q] + a * d[j][q];
    }
  const w = d[p][3] || 1;
  return [d[p][0] / w, d[p][1] / w, d[p][2] / w];
}

/** A curve's polyline in its own frame (its type's, the rules' steps). */
export function curvePolyline(curve, rules = RULES.curve) {
  const C = normalizeCurve(curve);
  if (!C) return null;
  const P = C.closed ? [...C.points, C.points[0]] : C.points;
  if (C.type === 'bezier' && P.length >= 4) return bezier(P, rules.bezierSteps).map((q) => q.map(r4));
  if (C.type === 'nurbs' && P.length >= 3) {
    const p = Math.min(C.degree ?? rules.degree, P.length - 1);
    const W = P.map((_, i) => C.weights?.[i % C.points.length] ?? 1);
    const U = clampedKnots(P.length, p);
    const steps = Math.max(8, rules.nurbsSteps * P.length);
    const out = [];
    for (let s = 0; s <= steps; s++) out.push(s === steps ? P[P.length - 1].slice() : nurbsAt(P, W, p, U, s / steps));
    return out.map((q) => q.map(r4));
  }
  return P.map((q) => q.slice());
}

/** The control points worth snapping to: its ends and (bezier) anchors, or every point; with their index. */
export function curveSnapPoints(curve) {
  const C = normalizeCurve(curve);
  if (!C) return [];
  if (C.type === 'bezier') return C.points.map((p, i) => ({ i, p, end: i === 0 || i === C.points.length - 1 })).filter((q) => q.i % 3 === 0 || q.end);
  return C.points.map((p, i) => ({ i, p, end: i === 0 || i === C.points.length - 1 }));
}

/** How many nodes to lay along a stretch of `len` m of curve so the cable follows it (the rules'). */
export function alongCount(len, rules = RULES.curve) {
  return Math.max(rules.alongMin, Math.min(rules.alongMax, Math.round(len * rules.alongSamples) + 1));
}
