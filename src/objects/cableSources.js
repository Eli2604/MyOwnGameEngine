/**
 * Cable path node sources (FEAT-395..398, 404): point, attach, curve, edges and surface nodes.
 * A path node keeps its point in the cable's own frame and may also carry:
 *   attach:  { object, part?, partLocal?, point?, local: [x, y, z] }   a point on an object's frame (follows it;
 *            part: a part of it by name, partLocal the point in that part's frame: followed in Play, WP-CABLES4)
 *   source:  { type: 'attach', object }
 *            { type: 'curve', curve, t }                   a point at t (0..1) on a curve path
 *            { type: 'edges', object, edge, edges, local } a vertex of an object's edge (follows it)
 *            { type: 'surface', object, face?, local }      a point on an object's surface
 *            { type: 'surface', plane: { point, normal } }  a point on a fixed plane
 * A point node has no source (or source.type 'point').
 *
 * Pure model helpers, no DOM and no three.js: the editor path-picker tool, the cable compiler and
 * the tests use them. `resolveCableNode` / `resolveCableSources` recompute the points (and object
 * hooks) from their references when the scene is built or a source object moves.
 */
import { CABLE_NODE_KINDS, normalizeCableNode, normalizeCableHook, cableLocalToWorld, worldToCableLocal } from '../files/cableData.js';
import { rotationMatrix } from '../models/composite.js';
import { CURVE_RULES, normalizeCurve, curvePolyline, defaultCurve, curveSnapPoints, alongCount } from './curveMath.js';
import { parsePath } from '../ai/patrol.js';
import { curveOfNode } from '../models/curve.js';

export { CABLE_NODE_KINDS };

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const finite = (v) => Number.isFinite(+v);
const vec3 = (v) => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(finite) ? v.slice(0, 3).map(Number) : null);
const clone = (v) => JSON.parse(JSON.stringify(v));
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The kind of a path node: point, attach, curve, edges or surface. */
export function cableNodeKind(node) {
  if (!node || typeof node !== 'object') return 'point';
  if (node.source?.type && CABLE_NODE_KINDS.includes(node.source.type)) return node.source.type;
  if (node.attach && node.attach.object !== undefined) return 'attach';
  const s = node.source;
  if (s && typeof s === 'object') {
    if (s.curve !== undefined || s.t !== undefined) return 'curve';
    if (s.edges !== undefined) return 'edges';
    if (s.face !== undefined || s.bary !== undefined || s.plane !== undefined) return 'surface';
    if (s.object !== undefined) return 'attach';
  }
  return 'point';
}

/** The scene's objects in the editor's numbering (depth first, children included). */
export function sceneObjectList(scene) {
  const out = [];
  const walk = (list) => {
    for (const o of list ?? []) {
      if (!o || typeof o !== 'object') continue;
      out.push(o);
      if (Array.isArray(o.children)) walk(o.children);
    }
  };
  walk(scene?.objects);
  for (const z of Object.values(scene?.zones ?? {})) if (Array.isArray(z?.objects)) walk(z.objects);
  return out;
}

/** Find a scene object by its number in the editor's list, or by name/id. */
export function findSceneObject(scene, ref) {
  if (ref === null || ref === undefined) return null;
  const list = Array.isArray(scene) ? scene : sceneObjectList(scene);
  if (typeof ref === 'number' || (typeof ref === 'string' && /^\d+$/.test(ref))) {
    const i = Number(ref);
    return Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : null;
  }
  const s = String(ref);
  return list.find((o) => o?.params?.name === s || o?.name === s || o?.id === s || o?.ref === s) ?? null;
}

/** The object's reference for a source: its number in the list when known, else its name. */
export function objectRef(scene, obj) {
  if (!obj) return null;
  const list = sceneObjectList(scene);
  const i = list.indexOf(obj);
  if (i >= 0) return i;
  return obj.params?.name ?? obj.name ?? obj.id ?? null;
}

/** An object's frame in the world (like placeObject's snapped origin and turn). */
export function objectFrame(obj, h = 0.25) {
  const hh = h > 0 ? h : 0.25;
  const x = finite(obj?.x) ? +obj.x : 0;
  const z = finite(obj?.z) ? +obj.z : 0;
  const y = finite(obj?.y) ? +obj.y : 0;
  return {
    ox: (Math.floor(x / hh) + 0.5) * hh,
    oy: hh + y,
    oz: (Math.floor(z / hh) + 0.5) * hh,
    R: rotationMatrix(obj?.rotation, obj?.tiltX, obj?.tiltZ),
  };
}

export function objectToWorld(obj, local, h = 0.25) {
  const { ox, oy, oz, R } = objectFrame(obj, h);
  return [
    r4(ox + R[0] * local[0] + R[1] * local[1] + R[2] * local[2]),
    r4(oy + R[3] * local[0] + R[4] * local[1] + R[5] * local[2]),
    r4(oz + R[6] * local[0] + R[7] * local[1] + R[8] * local[2]),
  ];
}

export function worldToObject(obj, p, h = 0.25) {
  const { ox, oy, oz, R } = objectFrame(obj, h);
  const d = [p[0] - ox, p[1] - oy, p[2] - oz];
  return [
    r4(R[0] * d[0] + R[3] * d[1] + R[6] * d[2]),
    r4(R[1] * d[0] + R[4] * d[1] + R[7] * d[2]),
    r4(R[2] * d[0] + R[5] * d[1] + R[8] * d[2]),
  ];
}

/* ---------------- curves ---------------- */

/** A patrol path's or a vehicle's lap's points (their object's frame, on the ground: x, z), or null. */
function drawnPathOf(obj) {
  const p = obj?.params ?? {};
  const lift = CURVE_RULES.pathLift;
  if (Array.isArray(p.lap) && p.lap.length >= 2) {
    const pts = p.lap.filter((q) => Array.isArray(q) && q.length >= 2 && finite(q[0]) && finite(q[1])).map((q) => [+q[0], lift, +q[1]]);
    return pts.length >= 2 ? pts : null;
  }
  if (typeof p.patrolPath === 'string' && p.patrolPath.trim()) {
    const pts = parsePath(p.patrolPath).map((w) => [w.p[0], lift, w.p[1]]);
    return pts.length >= 2 ? pts : null;
  }
  return null;
}

/** The curve an object holds (its own frame): a curve object's, params.curve / path, or a drawn patrol path or lap (WP-CABLES3). */
export function curveOf(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.type === 'curve') return curveOfNode(obj);
  const raw = obj.curve ?? obj.params?.curve ?? obj.params?.path ?? obj.path ?? (obj.type === 'curve' || obj.type === 'path' ? obj.params?.points ?? obj.points ?? defaultCurve() : null);
  const C = raw ? normalizeCurve(Array.isArray(raw) ? { points: raw, type: obj.params?.curveType } : { ...raw, type: raw.type ?? obj.params?.curveType }) : null;
  if (C) return C;
  const drawn = drawnPathOf(obj);
  return drawn ? { type: 'poly', points: drawn } : null;
}

/**
 * The points of a curve object (as a polyline in world coordinates), or null when the object has
 * no curve/path points. A curve object (models/curve.js), params.curve / params.path / object.curve /
 * object.path (an array of points or { type: 'bezier' | 'nurbs' | 'poly', points, weights?, degree? },
 * objects/curveMath.js), or a path already in the scene: a squad's patrol path, a vehicle's lap.
 * Curve points are in the object's frame; the result is in the world.
 */
export function curvePointsOf(obj, h = 0.25) {
  const C = curveOf(obj);
  if (!C) return null;
  const local = curvePolyline(C);
  if (!local || local.length < 2) return null;
  return local.map((q) => objectToWorld(obj, q, h));
}

/** A point along a world polyline at t (0..1, by length). */
export function polylineAt(points, t) {
  if (!points?.length) return null;
  if (points.length === 1) return points[0].slice();
  const tt = Math.max(0, Math.min(1, finite(t) ? +t : 0));
  const segs = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const L = len(sub(points[i], points[i - 1]));
    segs.push(L);
    total += L;
  }
  if (!(total > 1e-9)) return points[0].slice();
  let d = total * tt;
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) return lerp(points[i], points[i + 1], segs[i] > 0 ? Math.min(1, d / segs[i]) : 0);
    d -= segs[i];
  }
  return points[points.length - 1].slice();
}

/** The nearest point on a world polyline: { t, point, distance, segment }. */
export function nearestOnPolyline(points, p) {
  if (!points?.length) return null;
  if (points.length === 1) return { t: 0, point: points[0].slice(), distance: len(sub(p, points[0])), segment: 0 };
  const segs = [];
  const cum = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const L = len(sub(points[i], points[i - 1]));
    segs.push(L);
    total += L;
    cum.push(total);
  }
  let best = { t: 0, point: points[0].slice(), distance: Infinity, segment: 0 };
  for (let i = 0; i < segs.length; i++) {
    const a = points[i], b = points[i + 1];
    const ab = sub(b, a);
    const L2 = dot(ab, ab);
    const u = L2 > 1e-12 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)) : 0;
    const q = add(a, mul(ab, u));
    const d = len(sub(p, q));
    if (d < best.distance) best = { t: total > 0 ? (cum[i] + segs[i] * u) / total : 0, point: q, distance: d, segment: i };
  }
  return best;
}

/** All curve objects in a scene: [{ node, ref, points }]. */
export function sceneCurves(scene, h = 0.25) {
  const out = [];
  const list = sceneObjectList(scene);
  for (let i = 0; i < list.length; i++) {
    const node = list[i];
    if (node?.type === 'cable') continue;
    const points = curvePointsOf(node, h);
    if (points?.length >= 2) out.push({ node, ref: i, points });
  }
  return out;
}

/**
 * A click at world point p on the scene's curves (WP-CABLES3, FEAT-395): the curve of `target` if it has
 * one, else the nearest; its end or a control point when within the rules' snap, else the point at that
 * distance along it. → { ref, t, point, snapped: 'end' | 'control' | null, distance } or null.
 */
export function pickOnCurve(scene, p, target = null, h = 0.25, snap = CURVE_RULES.snap) {
  const curves = sceneCurves(scene, h);
  if (!curves.length) return null;
  const own = target ? curves.filter((c) => c.node === target) : [];
  let best = null;
  for (const c of own.length ? own : curves) {
    const near = nearestOnPolyline(c.points, p);
    if (near && (!best || near.distance < best.distance)) best = { ...near, ref: c.ref, c };
  }
  if (!best) return null;
  const C = curveOf(best.c.node);
  let snapped = null;
  for (const q of curveSnapPoints(C)) {
    const w = objectToWorld(best.c.node, q.p, h);
    if (len(sub(w, p)) <= snap) {
      const on = nearestOnPolyline(best.c.points, w);
      if (!snapped || on.distance < snapped.on.distance) snapped = { on, kind: q.end ? 'end' : 'control' };
    }
  }
  if (snapped) return { ref: best.ref, t: r4(snapped.on.t), point: snapped.on.point, snapped: snapped.kind, distance: best.distance };
  return { ref: best.ref, t: r4(best.t), point: best.point, snapped: null, distance: best.distance };
}

/**
 * The curve nodes from t0 to t1 on one curve (both ends included), enough of them that the cable follows
 * the curve's bends (objects/curveMath.js alongCount). Each a curve node (it follows the curve).
 */
export function curveStretchNodes(scene, ref, t0, t1, h = 0.25, extra = {}) {
  const target = findSceneObject(scene, ref);
  const pts = curvePointsOf(target, h);
  if (!pts?.length) throw new Error(`No curve path on object ${String(ref)}.`);
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += len(sub(pts[i], pts[i - 1]));
  const n = alongCount(Math.abs(t1 - t0) * total);
  const out = [];
  for (let k = 0; k < n; k++) {
    const t = t0 + ((t1 - t0) * k) / (n - 1);
    const hook = k === 0 ? extra.startHook : k === n - 1 ? extra.endHook : extra.midHook;
    out.push(curveNode(scene, ref, t, h, hook === undefined ? {} : { hook }));
  }
  return out;
}

/* ---------------- edges ---------------- */

/**
 * An object's edges as world segments: [{ a, b }] (in world metres). Reads object.edges /
 * params.edges with params.vertices / params.positions (indices) or coordinate pairs; else the
 * bounding box from params width/depth/height (or size), whose 12 edges are the fallback.
 */
export function edgesOf(obj, h = 0.25) {
  if (!obj || typeof obj !== 'object') return [];
  const raw = obj.edges ?? obj.params?.edges ?? obj.params?.mesh?.edges ?? obj.mesh?.edges;
  const vertsRaw = obj.vertices ?? obj.params?.vertices ?? obj.params?.mesh?.vertices ?? obj.params?.positions ?? obj.params?.mesh?.positions;
  const verts = (Array.isArray(vertsRaw) ? vertsRaw : []).map((q) => (Array.isArray(q) ? vec3(q) : q && typeof q === 'object' ? vec3(q.point ?? q) : null));
  const local = [];
  if (Array.isArray(raw) && raw.length) {
    for (const e of raw) {
      if (!Array.isArray(e) || e.length < 2) continue;
      let a, b;
      if (Array.isArray(e[0]) && Array.isArray(e[1])) { a = vec3(e[0]); b = vec3(e[1]); }
      else if (verts.length && Number.isInteger(e[0]) && Number.isInteger(e[1])) { a = verts[e[0]]; b = verts[e[1]]; }
      if (a && b) local.push({ a, b });
    }
    if (local.length) {
      // coordinate pairs may already be in the object's frame; transform to world
      return local.map(({ a, b }) => ({ a: objectToWorld(obj, a, h), b: objectToWorld(obj, b, h) }));
    }
  }
  const size = Array.isArray(obj.params?.size) ? obj.params.size : [obj.params?.width ?? obj.params?.w ?? 1, obj.params?.height ?? obj.params?.h ?? 1, obj.params?.depth ?? obj.params?.d ?? 1];
  const [w, ht, d] = size.map((v) => (finite(v) && +v > 0 ? +v : 1));
  const hx = w / 2, hz = d / 2;
  const c = [[-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz], [-hx, ht, -hz], [hx, ht, -hz], [hx, ht, hz], [-hx, ht, hz]];
  const pairs = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  return pairs.map(([i, j]) => ({ a: objectToWorld(obj, c[i], h), b: objectToWorld(obj, c[j], h) }));
}

/** The nearest edge of a world segment list to a world point: { index, a, b, point, t, distance }. */
export function nearestEdge(edges, p) {
  let best = null;
  for (let i = 0; i < edges.length; i++) {
    const { a, b } = edges[i];
    const ab = sub(b, a);
    const L2 = dot(ab, ab);
    const t = L2 > 1e-12 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)) : 0;
    const q = add(a, mul(ab, t));
    const d = len(sub(p, q));
    if (!best || d < best.distance) best = { index: i, a, b, point: q, t, distance: d };
  }
  return best;
}

/* ---------------- node builders (the path picker) ---------------- */

function withHook(node, hook) {
  if (hook == null) return node;
  const hk = normalizeCableHook(hook);
  if (hk) node.hook = hk;
  return node;
}

/** A plain point node (local point given in world coordinates here). */
export function pointNode(point, extra = {}) {
  const p = vec3(point);
  if (!p) throw new Error('point must be [x, y, z] world metres.');
  const out = { ...extra, point: p, source: { type: 'point' } };
  return withHook(out, extra.hook);
}

/**
 * An attach node on an object (follows that object): attach { object, part?, partLocal?, point, local }, hook object.
 * extra.part (WP-CABLES4, FEAT-404 stage 2): the name of a part of the object (a node of its drawn model: a mast, a
 * door's leaf, a bone), with extra.partLocal the point in that part's frame when known (the editor's pick): the node
 * then follows that part in Play (sim/pinFollow.js); in the editor it follows the object (local, its frame).
 */
export function attachNode(scene, point, objRef, h = 0.25, extra = {}) {
  const p = vec3(point);
  if (!p) throw new Error('attach point must be [x, y, z] world metres.');
  const target = findSceneObject(scene, objRef);
  if (!target) throw new Error(`No object to attach to (${String(objRef)}).`);
  const ref = objectRef(scene, target) ?? objRef;
  const local = worldToObject(target, p, h);
  const { part: rawPart, partLocal: rawPartLocal, ...rest } = extra;
  const part = typeof rawPart === 'string' && rawPart.trim() ? rawPart.trim() : null;
  const partLocal = part ? vec3(rawPartLocal) : null;
  // (anything else given as the part, a voxel's number as the tool once gave, is kept as it was: the whole object)
  const other = !part && rawPart !== undefined && rawPart !== null && typeof rawPart !== 'string' ? { part: rawPart } : {};
  const out = {
    ...rest,
    point: p,
    attach: { object: ref, ...(part ? { part } : other), ...(partLocal ? { partLocal: partLocal.map(r4) } : {}), point: p, local },
    source: { type: 'attach', object: ref, local },
  };
  if (extra.hook === undefined) withHook(out, { type: 'object', object: ref, local });
  else withHook(out, extra.hook);
  return out;
}

/** A curve node at t (0..1) on a curve object: follows the curve. */
export function curveNode(scene, objRef, t, h = 0.25, extra = {}) {
  const target = findSceneObject(scene, objRef);
  const pts = curvePointsOf(target, h);
  if (!pts?.length) throw new Error(`No curve path on object ${String(objRef)}.`);
  const tt = Math.max(0, Math.min(1, finite(t) ? +t : 0));
  const ref = objectRef(scene, target) ?? objRef;
  const out = { ...extra, point: polylineAt(pts, tt), source: { type: 'curve', curve: ref, t: r4(tt) } };
  return withHook(out, extra.hook);
}

/** The nodes of an edge on an object (its two vertices, each follows the object). */
export function edgesNodes(scene, objRef, edgeIndex, h = 0.25, extra = {}) {
  const target = findSceneObject(scene, objRef);
  if (!target) throw new Error(`No object to read edges from (${String(objRef)}).`);
  const edges = edgesOf(target, h);
  const i = Number(edgeIndex);
  if (!Number.isInteger(i) || !edges[i]) throw new Error(`No edge ${edgeIndex} on object ${String(objRef)} (it has ${edges.length}).`);
  const ref = objectRef(scene, target) ?? objRef;
  const e = edges[i];
  const mk = (worldP) => {
    const local = worldToObject(target, worldP, h);
    const out = { point: worldP, source: { type: 'edges', object: ref, edge: i, edges: [i], local } };
    return withHook(out, extra.hook);
  };
  return [mk(e.a), mk(e.b)];
}

/** A surface node on an object (with a local point) or on a fixed plane. */
export function surfaceNode(scene, point, objRef, face, h = 0.25, extra = {}) {
  const p = vec3(point);
  if (!p) throw new Error('surface point must be [x, y, z] world metres.');
  const target = findSceneObject(scene, objRef);
  if (target) {
    const ref = objectRef(scene, target) ?? objRef;
    const local = worldToObject(target, p, h);
    const out = { ...extra, point: p, source: { type: 'surface', object: ref, ...(face !== undefined ? { face } : {}), local } };
    return withHook(out, extra.hook);
  }
  const n = vec3(extra.normal) ?? [0, 1, 0];
  const out = { ...extra, point: p, source: { type: 'surface', plane: { point: p.slice(), normal: n }, ...(face !== undefined ? { face } : {}) } };
  return withHook(out, extra.hook);
}

/** A hook for the path picker's mode: auto picks object for attach, anchor otherwise. */
export function pickerHook(kind, objectRefValue, mode = 'auto', load = 10, extra = {}) {
  const m = mode ?? 'auto';
  if (m === 'none') return null;
  if (m === 'auto') return kind === 'attach' && objectRefValue != null ? { type: 'object', object: objectRefValue, ...extra } : { type: 'anchor', ...extra };
  if (m === 'load') return { type: 'load', load: finite(load) && +load >= 0 ? +load : 10 };
  if (m === 'object') return objectRefValue != null ? { type: 'object', object: objectRefValue, ...extra } : { type: 'anchor', ...extra };
  if (m === 'free') return { type: 'free' };
  return { type: 'anchor', ...extra };
}

/* ---------------- following in Play (WP-CABLES4) ---------------- */

/** The part a node is attached to (its name), or null: the whole object (an older scene's number there is not a name). */
export function cablePartOf(node) {
  const p = node?.attach?.part;
  return typeof p === 'string' && p ? p : null;
}

/**
 * What a path node follows in Play (sim/pinFollow.js), or null: an attach node, an object hook, an edges or a surface
 * node on an object → { object (its reference), name? (the object's name, when the scene is given: found again by it
 * when the scene's numbering has changed), part?, partLocal? }. A curve node follows its curve only in the editor.
 */
export function cableFollowOf(node, scene = null) {
  if (!node || typeof node !== 'object') return null;
  const src = node.source ?? {};
  let ref = node.attach?.object;
  if (ref === undefined && node.hook?.type === 'object') ref = node.hook.object;
  if (ref === undefined && (src.type === 'attach' || src.type === 'edges' || (src.type === 'surface' && src.object != null))) ref = src.object;
  if (ref === undefined || ref === null || ref === '') return null;
  const out = { object: ref };
  const target = scene ? findSceneObject(scene, ref) : null;
  const name = target ? target.params?.name ?? target.name ?? target.id : typeof ref === 'string' ? ref : null;
  if (name != null && name !== '') out.name = String(name);
  const part = cablePartOf(node);
  if (part) {
    out.part = part;
    const pl = vec3(node.attach.partLocal);
    if (pl) out.partLocal = pl;
  }
  return out;
}

/* ---------------- resolution ---------------- */

function nodeSourceWorld(scene, node, h) {
  const kind = cableNodeKind(node);
  const src = node.source ?? {};
  if (kind === 'attach' || node.attach) {
    const ref = node.attach?.object ?? src.object;
    const target = findSceneObject(scene, ref);
    const local = vec3(node.attach?.local ?? src.local);
    if (target && local) return objectToWorld(target, local, h);
    if (target && vec3(node.attach?.point)) return vec3(node.attach.point);
    return null;
  }
  if (kind === 'curve') {
    const target = findSceneObject(scene, src.curve ?? src.object);
    const pts = curvePointsOf(target, h);
    if (!pts?.length) return null;
    return polylineAt(pts, src.t ?? 0);
  }
  if (kind === 'edges') {
    const target = findSceneObject(scene, src.object);
    const local = vec3(src.local);
    if (target && local) return objectToWorld(target, local, h);
    return null;
  }
  if (kind === 'surface') {
    if (src.object !== undefined && src.object !== null) {
      const target = findSceneObject(scene, src.object);
      const local = vec3(src.local);
      if (target && local) return objectToWorld(target, local, h);
      return null;
    }
    if (src.plane) {
      const pp = vec3(src.plane.point), n = vec3(src.plane.normal) ?? [0, 1, 0];
      // (project the node's current point onto the plane; its current point is resolved by caller)
      return { plane: { point: pp, normal: n } };
    }
  }
  return null;
}

/** A cable node with every sourced point and object hook resolved against the scene (a copy). */
export function resolveCableNode(node, scene, h = 0.25) {
  const out = normalizeCableNode(clone(node));
  if (!out || out.type !== 'cable' || !scene) return out;
  for (const S of out.cable.strands) {
    for (const n of S.path) {
      const w = nodeSourceWorld(scene, n, h);
      if (Array.isArray(w)) n.point = worldToCableLocal(out, w, h);
      else if (w?.plane) {
        const cur = cableLocalToWorld(out, n.point, h);
        const d = dot(sub(cur, w.plane.point), w.plane.normal);
        const q = sub(cur, mul(w.plane.normal, d));
        n.point = worldToCableLocal(out, q, h);
      }
      if (n.hook?.type === 'object' && n.hook.object !== undefined && n.hook.object !== null) {
        const target = findSceneObject(scene, n.hook.object);
        const local = vec3(n.attach?.local ?? n.hook.local ?? n.source?.local);
        if (target && local) n.hook.at = worldToCableLocal(out, objectToWorld(target, local, h), h);
      }
    }
  }
  return out;
}

/** Resolve every cable in a scene in place (sources and object hooks follow their objects). */
export function resolveCableSources(scene, h = 0.25) {
  let changed = 0;
  for (const o of sceneObjectList(scene)) {
    if (o?.type !== 'cable') continue;
    const r = resolveCableNode(o, scene, h);
    if (!r || r.type !== 'cable') continue;
    if (JSON.stringify(r) !== JSON.stringify(o)) {
      for (const k of Object.keys(o)) delete o[k];
      Object.assign(o, r);
      changed++;
    }
  }
  return changed;
}

export default { CABLE_NODE_KINDS, cableNodeKind, curvePointsOf, edgesOf, resolveCableNode, resolveCableSources };
