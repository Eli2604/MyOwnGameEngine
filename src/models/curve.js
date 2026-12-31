/**
 * A curve in the scene (WP-CABLES3, FEAT-395; FEAT-150's bezier and NURBS paths): control points in its own
 * frame, drawn in Edit world as a line with a handle at each point (editor/curveMarkers.js: drag a handle to
 * move the point, one undo step), nothing in Play. Cables pick points of it (the 🔌 Cable tool's curve nodes,
 * the assistant's addCableFromCurve) and follow it when its points move (objects/cableSources.js).
 *
 *   { type: 'curve', params: { name, curveType, closed, colour }, x, z, y, rotation,
 *     curve: { type: 'bezier' | 'nurbs' | 'poly', points: [[x, y, z], …], weights?, degree?, closed? } }
 *
 * Without its `curve` it has the rules' default (src/files/rules/cableShapes.json curve.default).
 */
import { CURVE_TYPES, normalizeCurve, defaultCurve } from '../objects/curveMath.js';

/** The curve object's curve, its params' type and closed applied (a copy). */
export function curveOfNode(node) {
  const C = normalizeCurve(node?.curve) ?? defaultCurve();
  const type = CURVE_TYPES.includes(node?.params?.curveType) ? node.params.curveType : C.type;
  const out = { ...C, type };
  if (node?.params?.closed) out.closed = true;
  else delete out.closed;
  return out;
}

export default {
  label: 'Curve (bezier, NURBS or polyline path)',
  about: 'A curve of control points (bezier, NURBS or a polyline), drawn in Edit world with a handle at each point to drag. Cables are laid between its points or along it with the 🔌 Cable tool (node kind curve) and follow it when it is edited. Nothing in Play.',
  inert: true,
  params: {
    name: { value: 'Curve', label: 'Name' },
    curveType: { value: 'bezier', options: CURVE_TYPES, label: 'Kind of curve (bezier: anchor, handle, handle, anchor…; NURBS: smooth through weighted points; poly: straight)' },
    closed: { value: false, label: 'Closed (back to its first point)' },
    colour: { value: '#39d5ff', color: true, label: 'Colour in the editor' },
  },
  create(o) {
    return { ...o, curve: defaultCurve() };
  },
  build() {
    return { prims: [] };
  },
};
