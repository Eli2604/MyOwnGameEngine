import * as THREE from 'three';
import { fromHead, fromHeadDir, toHeadDir } from './hairBuild.js';
import { GUIDE_EDIT, applyGuideEdits, clumpOf, dragGuide, pullGuide, withGuideEdit, editAt, normalizeGuideEdits } from '../sim/hairGuideEdits.js';

/**
 * A figure's hair guides drawn over his head to be picked and edited (FEAT-374, WP-HAIRSTRAND): each guide strand (his
 * groom's, operator/hairGroom.js HairRig guideSet: the locks' guides the strands and clump cards are drawn round) a line, the
 * picked one and its clump coloured, the picked one's points as handles; following his head as it moves (the head bone's
 * skinning: the cards' own). Editing (sim/hairGuideEdits.js): grab a point and drag it (Move: the strand's polyline, its tail
 * with it), or pull it out along the strand (Lengthen), on the picked guide and the ones round it (the clump's radius);
 * thickness, cross-section, lengthen by a step and reset on the picked clump. Each change ends in onChange(edits, true)
 * (the caller saves the groom and grows the hair again: HairRig.setGuides); while a drag goes on, the overlay alone shows it.
 * Its numbers and colours: src/files/rules/hairGuideEdit.json (overlay, pick, clump).
 *
 *   new HairGuideOverlay(fig, scene, { onChange(edits, done), edits })
 *   refresh()                → the guides read again from his hair (after his groom changed); false: none to edit
 *   follow(camera, viewH)    → the overlay moved with his head, the guides facing away left out (each frame; viewH the view's pixels high)
 *   pick(ray, pxAngle)       → { gi, j } the guide point nearest the ray within the pick's angle, or null
 *   down(ray, pxAngle)       → true: a guide picked (a drag begins); move(ray), up() → the drag's edits (or null)
 *   select(gi)               → the guide picked (its clump by the radius); setMode('move' | 'length'); setRadius(m)
 *   setWidth(w), setSection(x), lengthen(f), reset() → the picked clump changed (onChange)
 *   undo(), redo(), dispose(); edits, guides, sel, clump, mode, radius
 */
const C = GUIDE_EDIT.overlay;
const col = (h) => new THREE.Color(h);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix3();

export class HairGuideOverlay {
  constructor(fig, scene, o = {}) {
    this.fig = fig;
    this.scene = scene;
    this.onChange = o.onChange ?? null;
    this.edits = normalizeGuideEdits(o.edits ?? fig.hair?.looks?.groom?.guides ?? fig.looks?.groom?.guides) ?? [];
    this.mode = 'move';
    this.radius = GUIDE_EDIT.clump.radius[2];
    this.sel = -1;
    this.clump = [];
    this.undoS = [];
    this.redoS = [];
    this.drag = null;
    this.set = null; // (HairRig.guideSet: the guides as grown, the edits on them)
    this.guides = [];
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.group.name = 'hairGuides';
    this.group.renderOrder = 30;
    this.lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: C.opacity, depthTest: false, depthWrite: false });
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), this.lineMat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 30;
    this.handleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true });
    this.handles = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), this.handleMat, 32);
    this.handles.count = 0;
    this.handles.frustumCulled = false;
    this.handles.renderOrder = 31;
    this.group.add(this.lines, this.handles);
    scene?.add(this.group);
    this.visKey = '';
    this.refresh();
  }
  /** The guides read again from his hair (the edits on them as his groom has them). false: no guides to edit. */
  refresh() {
    this.set = this.fig.hair?.guideSet?.() ?? null;
    // (the guides as grown, the edits taken off: the preview puts them on again)
    this.raw = (this.set?.guides ?? []).map((L) => ({ ...L, pts: L.raw ?? L.pts, len: L.rawLen ?? L.len, raw: undefined, rawLen: undefined, base: undefined, wK: undefined, section: undefined, edit: undefined }));
    this.preview(this.edits);
    if (this.sel >= this.guides.length) this.select(-1);
    return this.guides.length > 0;
  }
  /** The guides with these edits on them (drawn). */
  preview(edits) {
    this.guides = this.raw.map((L) => ({ ...L, pts: L.pts.map((p) => p.slice()) }));
    applyGuideEdits(this.guides, edits, this.set?.collide ?? null);
    this.build();
  }
  build() {
    const G = this.guides;
    let n = 0;
    for (const L of G) n += (L.pts.length - 1) * 2;
    const pos = new Float32Array(n * 3), colr = new Float32Array(n * 3);
    const inClump = new Map(this.clump);
    const cG = col(C.guide), cP = col(C.picked), cC = col(C.clump), cE = col(C.edited);
    let v = 0;
    this.spans = [];
    G.forEach((L, gi) => {
      const c = gi === this.sel ? cP : inClump.has(gi) ? cC : L.edit != null ? cE : cG;
      const F = L.pts.map((p) => fromHead(p));
      this.spans.push([v, (F.length - 1) * 2]);
      for (let s = 0; s < F.length - 1; s++)
        for (const q of [F[s], F[s + 1]]) {
          pos.set(q, v * 3);
          colr.set([c.r, c.g, c.b], v * 3);
          v++;
        }
      L.fig = F;
    });
    const g = this.lines.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    g.setIndex(null);
    this.visKey = '';
    this.placeHandles();
  }
  /** The picked guide's points as handles (sized on screen by follow). */
  placeHandles() {
    const L = this.guides[this.sel];
    const n = L ? Math.min(L.fig.length, this.handles.instanceMatrix.count) : 0;
    this.handles.count = n;
    const cH = col(C.points);
    for (let s = 0; s < n; s++) {
      const sc = this.hScale?.[s] ?? 0.002;
      _m.compose(_v.set(...L.fig[s]), _q, _s.set(sc, sc, sc));
      this.handles.setMatrixAt(s, _m);
      this.handles.setColorAt(s, s === (this.drag?.j ?? -1) ? col(C.picked) : cH);
    }
    this.handles.instanceMatrix.needsUpdate = true;
    if (this.handles.instanceColor) this.handles.instanceColor.needsUpdate = true;
  }
  /** His head's skinning now: the figure's bind space to the world (the head bone's, as the cards' scalp is skinned). */
  headMatrix(out = new THREE.Matrix4()) {
    const f = this.fig, b = f.bones?.head, sk = f.skel;
    const i = sk?.bones?.indexOf(b) ?? -1;
    if (!b || i < 0) return out.copy(f.group?.matrixWorld ?? out.identity());
    b.updateWorldMatrix(true, false);
    return out.multiplyMatrices(b.matrixWorld, sk.boneInverses[i]);
  }
  /** Moved with his head; the guides whose roots face away from the camera left out (overlay.frontOnly); the handles sized on screen. */
  follow(camera, viewH = 800) {
    this.headMatrix(this.group.matrix);
    this.group.matrixWorld.copy(this.group.matrix);
    for (const c of this.group.children) c.updateMatrixWorld(true);
    if (!camera) return;
    const eye = _w.setFromMatrixPosition(camera.matrixWorld);
    if (C.frontOnly && this.spans?.length) {
      _n.getNormalMatrix(this.group.matrixWorld);
      let key = '';
      const keep = [];
      this.guides.forEach((L, gi) => {
        const r = L.fig[0];
        _v.set(...r).applyMatrix4(this.group.matrixWorld);
        const toEye = _s.copy(eye).sub(_v).normalize();
        const nd = _v.set(...(L.dir ??= fromHeadDir(L.r?.h ?? L.pts[0]))).applyMatrix3(_n).normalize();
        const on = gi === this.sel || this.clump.some(([k]) => k === gi) || nd.dot(toEye) > C.frontDot;
        key += on ? '1' : '0';
        if (on) keep.push(gi);
      });
      if (key !== this.visKey) {
        this.visKey = key;
        const idx = [];
        for (const gi of keep) {
          const [v0, n] = this.spans[gi];
          for (let k = 0; k < n; k++) idx.push(v0 + k);
        }
        this.lines.geometry.setIndex(idx);
      }
    }
    // (the handles a few pixels across wherever the view is)
    const L = this.guides[this.sel];
    if (L && camera.isPerspectiveCamera) {
      const px = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewH);
      this.hScale = [];
      for (let s = 0; s < this.handles.count; s++) {
        _v.set(...L.fig[s]).applyMatrix4(this.group.matrixWorld);
        const d = _v.distanceTo(eye), sc = (d * px * C.point) / 2 / this.group.matrixWorld.getMaxScaleOnAxis();
        this.hScale.push(sc);
        _m.compose(_v.set(...L.fig[s]), _q, _s.set(sc, sc, sc));
        this.handles.setMatrixAt(s, _m);
      }
      this.handles.instanceMatrix.needsUpdate = true;
    }
  }
  /** The guide point nearest the ray (world) within the pick's angle (or pxAngle × minPx, the larger). → { gi, j } or null. */
  pick(ray, pxAngle = 0) {
    const M = this.group.matrixWorld, tol = Math.max(GUIDE_EDIT.pick.angle, pxAngle * GUIDE_EDIT.pick.minPx);
    let best = null, bd = tol;
    const vis = this.visKey;
    this.guides.forEach((L, gi) => {
      if (vis && vis[gi] === '0') return;
      L.fig.forEach((q, j) => {
        _v.set(...q).applyMatrix4(M).sub(ray.origin);
        const t = _v.dot(ray.direction);
        if (t <= 0) return;
        const a = Math.sqrt(Math.max(0, _v.lengthSq() - t * t)) / t;
        if (a < bd) (bd = a), (best = { gi, j, t });
      });
    });
    return best;
  }
  /** The guide picked (-1: none) and its clump (the guides whose roots are within the radius). */
  select(gi) {
    this.sel = gi;
    this.clump = gi >= 0 ? clumpOf(this.guides, gi, this.radius) : [];
    this.build();
  }
  setMode(m) {
    this.mode = m === 'length' ? 'length' : 'move';
  }
  setRadius(r) {
    const R = GUIDE_EDIT.clump.radius;
    this.radius = Math.min(R[1], Math.max(R[0], +r || 0));
    if (this.sel >= 0) this.select(this.sel);
  }
  /** A drag begins on the guide point the ray picks (false: none picked). */
  down(ray, pxAngle = 0) {
    const h = this.pick(ray, pxAngle);
    if (!h) return false;
    if (h.gi !== this.sel) this.select(h.gi);
    const p = _v.set(...this.guides[h.gi].fig[h.j]).applyMatrix4(this.group.matrixWorld).clone();
    this.drag = { j: Math.max(1, h.j), p, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(ray.direction.clone().negate(), p), edits0: this.edits, guides0: this.guides, inv: this.group.matrixWorld.clone().invert() };
    this.placeHandles();
    return true;
  }
  /** The drag moved: the picked clump's edits from the drag's start, shown (not yet saved). */
  move(ray) {
    const D = this.drag;
    if (!D) return null;
    const q = ray.intersectPlane(D.plane, new THREE.Vector3());
    if (!q) return null;
    // (the drag's way in the head's frame: the world's step back to his bind space, then turned into the head's)
    const a = D.p.clone().applyMatrix4(D.inv), b = q.applyMatrix4(D.inv);
    const dH = toHeadDir([b.x - a.x, b.y - a.y, b.z - a.z]);
    let E = D.edits0;
    for (const [gi, w] of this.clump) {
      const L = D.guides0[gi];
      E = withGuideEdit(E, L, (e) => (this.mode === 'length' ? pullGuide(e, L, dH, w) : dragGuide(e, L, D.j, dH, w)));
    }
    this.edits = E;
    this.preview(E);
    this.onChange?.(E, false);
    return E;
  }
  /** The drag ends: its edits kept (undo), onChange(edits, true). → the edits, or null (no drag). */
  up() {
    const D = this.drag;
    if (!D) return null;
    this.drag = null;
    if (this.edits !== D.edits0) this.commit(D.edits0, this.edits);
    else this.placeHandles();
    return this.edits;
  }
  commit(before, after) {
    this.undoS.push(before);
    if (this.undoS.length > 64) this.undoS.shift();
    this.redoS = [];
    this.edits = after;
    this.preview(after);
    this.onChange?.(after, true);
    return after;
  }
  /** Each guide of the picked clump changed by fn(edit, guide, weight). */
  each(fn) {
    if (this.sel < 0) return null;
    let E = this.edits;
    for (const [gi, w] of this.clump) {
      const L = this.guides[gi];
      E = withGuideEdit(E, L, (e) => fn(e, L, w));
    }
    return this.commit(this.edits, E);
  }
  /** The picked clump's thickness (× the width; the clump's edge by its weight). */
  setWidth(w) {
    return this.each((e, L, k) => ({ ...e, w: 1 + (w - 1) * k }));
  }
  /** The picked clump's cross-section ('flat', 'round', 'ribbon'). */
  setSection(x) {
    return this.each((e) => ({ ...e, x }));
  }
  /** The picked clump lengthened (× f; the edge by its weight). */
  lengthen(f) {
    return this.each((e, L, k) => ({ ...e, k: (e.k ?? 1) * (1 + (f - 1) * k) }));
  }
  /** The picked clump's edits taken off. */
  reset() {
    if (this.sel < 0) return null;
    const drop = new Set(this.clump.map(([gi]) => editAt(this.edits, this.guides[gi])).filter((i) => i >= 0));
    return this.commit(this.edits, this.edits.filter((_, i) => !drop.has(i)));
  }
  /** Every edit taken off. */
  resetAll() {
    return this.commit(this.edits, []);
  }
  undo() {
    if (!this.undoS.length) return false;
    this.redoS.push(this.edits);
    this.edits = this.undoS.pop();
    this.preview(this.edits);
    this.onChange?.(this.edits, true);
    return true;
  }
  redo() {
    if (!this.redoS.length) return false;
    this.undoS.push(this.edits);
    this.edits = this.redoS.pop();
    this.preview(this.edits);
    this.onChange?.(this.edits, true);
    return true;
  }
  /** What the picked guide is now: { gi, len (m), k, w, x, points } or null. */
  info() {
    const L = this.guides[this.sel];
    if (!L) return null;
    const e = this.edits[editAt(this.edits, L)] ?? {};
    return { gi: this.sel, len: L.len, k: e.k ?? 1, w: e.w ?? 1, x: e.x ?? 'flat', points: L.pts.length, clump: this.clump.length };
  }
  dispose() {
    this.group.parent?.remove(this.group);
    this.lines.geometry.dispose();
    this.handles.geometry.dispose();
    this.lineMat.dispose();
    this.handleMat.dispose();
    this.handles.dispose?.();
  }
}
