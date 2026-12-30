/**
 * The scene's curves seen and edited in Edit world (WP-CABLES3, FEAT-395). A curve object (models/curve.js)
 * has no voxels: every curve is drawn as its line (its type's polyline: bezier, NURBS, poly) and, selected,
 * a handle at each control point (and its control polygon, dashed).
 *
 *  - Click its line: the curve is selected (Properties: its kind, closed, its points; the gizmo moves it whole).
 *  - Drag a handle of the selected curve: that point moves in the plane through it facing the view (or onto
 *    what is under the pointer with Shift), drawn live; let go: one undo step, and every cable with a node
 *    on the curve follows it (models/cableSources.js resolveCableSources).
 *  - Properties' Curve folder (curveFolder): each point's x, y, z in its frame, ＋ a point at its end, − the
 *    last, and 🔌 a cable along it (models/cableCommands.js cableFromCurve: it follows the curve).
 *
 * Numbers: src/files/rules/cableShapes.json marker.
 */
import * as THREE from 'three';
import RULES from '../files/rules/cableShapes.json' with { type: 'json' };
import { curveOfNode } from '../models/curve.js';
import { curvePolyline, normalizeCurve } from '../models/curveMath.js';
import { objectToWorld, worldToObject, resolveCableSources, sceneObjectList } from '../models/cableSources.js';
import { cableFromCurve } from '../models/cableCommands.js';
import { rayPlane } from './lightIcons.js';

const M = RULES.marker;
const hex = (c) => new THREE.Color(c).getHex();

/** The world points of a curve node's line and its control points (the scene's voxel size h). */
export function curveDrawing(node, h = 0.25) {
  const C = curveOfNode(node);
  const line = (curvePolyline(C) ?? []).map((q) => objectToWorld(node, q, h));
  const controls = C.points.map((q) => objectToWorld(node, q, h));
  return { line, controls, closed: !!C.closed, type: C.type };
}

/** A control point moved to world point p: the curve's points written (its frame), a copy of the curve given back. */
export function moveCurvePoint(node, i, p, h = 0.25) {
  const C = curveOfNode(node);
  if (!C.points[i]) return null;
  C.points[i] = worldToObject(node, p, h);
  node.curve = normalizeCurve({ ...C, closed: undefined }) ?? node.curve;
  return node.curve;
}

/** Points (the root's frame) on the screen: [x, y] px each, null behind the camera. */
export function toScreen(pts, cam, root, rect) {
  const v = new THREE.Vector3();
  return pts.map((p) => {
    v.set(p[0], p[1], p[2]).applyMatrix4(root.matrixWorld).project(cam);
    return v.z > 1 ? null : [rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height];
  });
}

/**
 * The point of a polyline (the root's frame) nearest a screen point: { d (px), segment, t (along it), point
 * (the root's frame, the world point there) }, or null.
 */
export function screenNearest(pts, cam, root, rect, x, y) {
  const scr = toScreen(pts, cam, root, rect);
  let best = null;
  for (let i = 0; i + 1 < scr.length; i++) {
    const a = scr[i], b = scr[i + 1];
    if (!a || !b) continue;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0;
    const d = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
    if (!best || d < best.d) best = { d, segment: i, t, point: pts[i].map((v, k) => v + (pts[i + 1][k] - v) * t) };
  }
  if (!best && scr.length === 1 && scr[0]) best = { d: Math.hypot(x - scr[0][0], y - scr[0][1]), segment: 0, t: 0, point: pts[0].slice() };
  return best;
}

/** The distance in pixels from a screen point to a projected polyline (camera, the root's matrixWorld, the canvas rect). */
export function screenDistance(pts, cam, root, rect, x, y) {
  return screenNearest(pts, cam, root, rect, x, y)?.d ?? Infinity;
}

export class CurveMarkers {
  constructor(ed) {
    this.ed = ed;
    const v = (this.view = ed.ctx.view);
    this.group = new THREE.Group();
    this.group.name = 'curves';
    this.group.renderOrder = 8;
    v.root.add(this.group);
    this.handles = [];
    this.drag = null;
    v.renderer?.domElement?.addEventListener?.('pointerdown', (e) => this.handleDown(e), true);
  }

  get h() {
    const C = this.ed.ctx;
    return C.scene?.world?.h ?? C.sim?.world?.h ?? 0.25;
  }

  /** The scene's curve objects with their index in the editor's list. */
  curves() {
    const entries = this.ed.entries?.() ?? [];
    const out = [];
    entries.forEach((e, i) => e?.node?.type === 'curve' && out.push({ node: e.node, index: i }));
    return out;
  }

  clear() {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    this.handles = [];
  }

  /** Every curve drawn again (the world rebuilt, a curve selected or moved). */
  draw() {
    this.clear();
    this.group.visible = this.ed.mode === 'edit';
    if (!this.group.visible) return;
    const h = this.h;
    const sel = this.ed.sel;
    for (const { node, index } of this.curves()) {
      const D = curveDrawing(node, h);
      const picked = index === sel;
      const colour = picked ? M.pickedColour : node.params?.colour ?? M.lineColour;
      if (D.line.length >= 2) {
        const L = new THREE.Line(new THREE.BufferGeometry().setFromPoints(D.line.map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: hex(colour), depthTest: false, transparent: true, opacity: 0.95 }));
        L.renderOrder = 9;
        this.group.add(L);
      }
      if (!picked) continue;
      // (its control polygon, dashed, and a handle at each point)
      const P = new THREE.Line(new THREE.BufferGeometry().setFromPoints(D.controls.map((p) => new THREE.Vector3(...p))), new THREE.LineDashedMaterial({ color: hex(M.handleColour), dashSize: 0.15, gapSize: 0.1, depthTest: false, transparent: true, opacity: 0.6 }));
      P.computeLineDistances();
      P.renderOrder = 9;
      this.group.add(P);
      const geo = new THREE.SphereGeometry(M.handleSize, 10, 8);
      D.controls.forEach((p, i) => {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: hex(M.handleColour), depthTest: false, transparent: true, opacity: 0.95 }));
        m.position.set(...p);
        m.renderOrder = 10;
        m.userData = { curve: index, point: i };
        this.group.add(m);
        this.handles.push(m);
      });
    }
  }

  setMode() {
    this.draw();
  }

  /** The ray under the pointer in the root's frame. */
  rayAt(e) {
    const v = this.view;
    const r = v.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    v.raycaster.setFromCamera(ndc, v.camera);
    const o = v.root.worldToLocal(v.raycaster.ray.origin.clone());
    const d = v.root.worldToLocal(v.raycaster.ray.origin.clone().add(v.raycaster.ray.direction)).sub(o).normalize();
    return { origin: [o.x, o.y, o.z], dir: [d.x, d.y, d.z] };
  }

  /** A click in Edit world on a curve's line: that curve selected (true: taken). */
  click(e) {
    if (this.ed.mode !== 'edit') return false;
    const v = this.view;
    const rect = v.renderer.domElement.getBoundingClientRect();
    const h = this.h;
    let best = null;
    for (const c of this.curves()) {
      const d = screenDistance(curveDrawing(c.node, h).line, v.camera, v.root, rect, e.clientX, e.clientY);
      if (d <= M.pickPx && (!best || d < best.d)) best = { ...c, d };
    }
    if (!best) return false;
    this.ed.select(best.index, true);
    this.ed.setHint(`〰 ${best.node.params?.name ?? 'Curve'}: drag a handle to move its point (Shift: onto what is under the pointer); the gizmo moves it whole; its points and 🔌 a cable along it in Properties. Cables on it follow it.`);
    return true;
  }

  handleDown(e) {
    if (e.button !== 0 || this.ed.mode !== 'edit' || !this.handles.length) return;
    this.rayAt(e);
    this.group.updateMatrixWorld(true);
    const hit = this.view.raycaster.intersectObjects(this.handles, false)[0];
    if (!hit) return;
    const { curve, point } = hit.object.userData;
    const node = this.ed.entries?.()[curve]?.node;
    if (!node || curve !== this.ed.sel) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const v = this.view;
    // (one undo step: the scene as it was before the drag)
    this.ed.snapshot();
    this.drag = { node, point, controls: v.controls?.enabled };
    if (v.controls) v.controls.enabled = false;
    const move = (ev) => this.dragTo(ev);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (v.controls) v.controls.enabled = this.drag?.controls ?? true;
      this.endDrag();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  dragTo(e) {
    const D = this.drag;
    if (!D) return;
    const h = this.h;
    const at = curveDrawing(D.node, h).controls[D.point];
    let p = null;
    if (e.shiftKey) p = this.view.pick?.(e.clientX, e.clientY)?.point?.slice() ?? null;
    if (!p) {
      const ray = this.rayAt(e);
      const c = this.view.root.worldToLocal(this.view.camera.getWorldPosition(new THREE.Vector3()));
      p = rayPlane(ray, at, [c.x - at[0], c.y - at[1], c.z - at[2]]);
    }
    if (!p) return;
    moveCurvePoint(D.node, D.point, p, h);
    this.draw();
  }

  endDrag() {
    const D = this.drag;
    this.drag = null;
    if (!D) return;
    const C = this.ed.ctx;
    resolveCableSources(C.scene, this.h);
    this.ed.rebuild();
  }
}

/** The Curve folder of a selected curve's Properties: its points, ＋/− a point, 🔌 a cable along it. */
export function curveFolder(ed, gui, ob, change) {
  const C = ed.ctx, S = C.scene;
  const h = S.world?.h ?? C.sim?.world?.h ?? 0.25;
  ob.curve = curveOfNode(ob);
  delete ob.curve.closed;
  const f = gui.addFolder('Curve points (its own frame, m)');
  const after = () => (resolveCableSources(S, h), change());
  ob.curve.points.forEach((p, i) => {
    const row = f.addFolder(`Point ${i + 1}${ob.curve.type === 'bezier' ? (i % 3 === 0 ? ' (anchor)' : ' (handle)') : ''}`);
    for (const [k, name] of [[0, 'x'], [1, 'y'], [2, 'z']]) row.add(p, String(k), -100, 100, 0.01).name(name).onFinishChange(after);
    row.close?.();
  });
  const ops = {
    add: () => {
      const P = ob.curve.points;
      const a = P[P.length - 2], b = P[P.length - 1];
      // (bezier: a whole span more, its two handles and its anchor; else one point, on past the last)
      const k = ob.curve.type === 'bezier' ? 3 : 1;
      for (let q = 1; q <= k; q++) P.push(b.map((v, j) => +(v + (b[j] - a[j]) * q).toFixed(4)));
      after();
    },
    remove: () => {
      const P = ob.curve.points;
      const k = ob.curve.type === 'bezier' && P.length >= 7 ? 3 : 1;
      if (P.length - k < 2) return ed.setHint('A curve keeps two points at least.');
      P.splice(P.length - k, k);
      after();
    },
    cable: () => {
      try {
        const node = cableFromCurve(S, { curve: sceneObjectList(S).indexOf(ob) }, h);
        ed.snapshot();
        S.objects.push(node);
        resolveCableSources(S, h);
        ed.selectNode(node);
        ed.rebuild();
        ed.setHint(`🔌 A cable along ${ob.params?.name ?? 'the curve'}: ${node.cable.strands[0].path.length} nodes on it; it follows the curve when its points move.`);
      } catch (err) {
        ed.setHint(`Cable along the curve: ${err?.message ?? err}`);
      }
    },
  };
  f.add(ops, 'add').name(ob.curve.type === 'bezier' ? '＋ A span at its end' : '＋ A point at its end');
  f.add(ops, 'remove').name('− The last point');
  gui.add(ops, 'cable').name('🔌 A cable along it (follows it)');
}
