import * as THREE from 'three';
import { fromHead, fromHeadDir, toHeadDir } from './hairBuild.js';
import { GUIDE_EDIT, applyGuideEdits, clumpOf, mirrorClump, mirrorDir, dragGuide, pullGuide, withGuideEdit, editAt, normalizeGuideEdits, guideZone } from '../sim/hairGuideEdits.js';
import { heightSkin, hairSkin } from './hairChains.js';

/**
 * A figure's hair guides drawn over his head to be picked and edited (FEAT-374, WP-HAIRSTRAND): each guide strand (his
 * groom's, operator/hairGroom.js HairRig guideSet: the locks' guides the strands and clump cards are drawn round) a line, the
 * picked one and its clump coloured, the picked one's points as handles; following him as the cards do (WP-HAIRSTRAND2: each
 * point skinned as the cards are, hairChains.js: by height to his head, neck and chest above the nape, below it to the chains
 * of the card mesh drawn now where his hair hangs on chains; so long hair over a turned neck is drawn where the hair is, not as
 * if the neck were straight. Done here on the CPU for the overlay alone: nothing a frame for a figure nobody edits). Editing (sim/hairGuideEdits.js): grab a point and drag it (Move: the strand's polyline, its tail
 * with it), or pull it out along the strand (Lengthen), on the picked guide and the ones round it (the clump's radius);
 * thickness, cross-section, lengthen by a step and reset on the picked clump; mirrored (WP-HAIRSTRAND2: setMirror(true), every
 * edit made on the guides across the head's middle too, mirrorClump). Each change ends in onChange(edits, true)
 * (the caller saves the groom and grows the hair again: HairRig.setGuides); while a drag goes on, the overlay alone shows it.
 * Its numbers and colours: src/files/rules/hairGuideEdit.json (overlay, pick, clump).
 *
 *   new HairGuideOverlay(fig, scene, { onChange(edits, done), edits })
 *   refresh()                → the guides read again from his hair (after his groom changed); false: none to edit
 *   follow(camera, viewH)    → the overlay skinned to his pose now, the guides facing away left out (each frame; viewH the view's pixels high)
 *   pick(ray, pxAngle)       → { gi, j } the guide point nearest the ray within the pick's angle, or null
 *   down(ray, pxAngle)       → true: a guide picked (a drag begins); move(ray), up() → the drag's edits (or null)
 *   select(gi)               → the guide picked (its clump by the radius, its partners across the head if mirrored); setMode('move' | 'length'); setRadius(m); setMirror(b)
 *   setWidth(w), setSection(x), lengthen(f), reset() → the picked clump changed (onChange)
 *   undo(), redo(), dispose(); edits, guides, sel, clump, mclump (the mirrored partners), mirror, mode, radius
 *   skinRig()                → how a point is skinned now: { skel, ch (the chains, or null: by height), B } or null (no skeleton: his group)
 *   setOnly(zone)            → (WP-BEARDGROOM) only one zone's guides drawn and picked: 'scalp', 'beard', 'brows' (null: all). The
 *                              face's guides (HairRig.guideSet: the beard's, the brows') are edited as the scalp's, each edit
 *                              tagged with its zone (sim/hairGuideEdits.js), a clump and its mirror within its zone.
 */
const C = GUIDE_EDIT.overlay;
const col = (h) => new THREE.Color(h);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _h = new THREE.Matrix4();
/** A skeleton's head, neck and chest (the cards' bones by height) and its bone count (the chains' links after them). */
function boneIdxOf(sk) {
  const b = sk.bones.map((x) => x.name);
  return { head: Math.max(0, b.indexOf('head')), neck: Math.max(0, b.indexOf('neck')), chest: Math.max(0, b.indexOf('chest')), nFig: b.length };
}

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
    this.mclump = [];
    this.mirror = !!GUIDE_EDIT.mirror.on;
    this.only = null; // (WP-BEARDGROOM: one zone's guides alone: 'scalp', 'beard', 'brows'; null all)
    this.undoS = [];
    this.redoS = [];
    this.drag = null;
    this.set = null; // (HairRig.guideSet: the guides as grown, the edits on them)
    this.guides = [];
    this.group = new THREE.Group();
    // (WP-HAIRSTRAND2: the points skinned to the world here, so the group stays where the scene is)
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
    this.skinKey = null;
    this.mats = new Map();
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
    const inClump = new Map([...this.clump, ...this.mclump]);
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
      L.world = new Float32Array(F.length * 3);
    });
    const g = this.lines.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    g.setIndex(null);
    this.visKey = '';
    this.skinKey = null;
    this.skin();
    this.placeHandles();
  }
  /**
   * (WP-HAIRSTRAND2) How his hair is skinned now: the card mesh drawn now whose hair hangs on chains (its skeleton: his bones,
   * then the links; its geometry's chains: hairChains.js chainSkin), else his own skeleton by height (heightSkin: head, neck,
   * chest). null: no skeleton (his group alone).
   */
  skinRig() {
    const f = this.fig, h = f.hair, sk = f.skel;
    if (!sk?.bones?.length || !sk.boneInverses) return null;
    const B = h?.boneIdx?.() ?? boneIdxOf(sk);
    // (WP-HAIRCHAINS: or on its locks: a fringe, a bob's sides, a knot)
    const m = [h?.clump, h?.cards].find((x) => x && x.visible !== false && x.skeleton?.bones && x.skeleton !== sk && (x.geometry?.userData?.chains || x.geometry?.userData?.locks));
    return m ? { skel: m.skeleton, ch: m.geometry.userData.chains ?? null, lk: m.geometry.userData.locks ?? null, B } : { skel: sk, ch: null, lk: null, B };
  }
  /** A bone's skinning matrix now (its world × its bind's inverse: three's own), kept for this frame. */
  boneMat(R, b) {
    let M = this.mats.get(b);
    if (M) return M;
    const bone = R.skel.bones[b];
    M = new THREE.Matrix4();
    if (bone) {
      bone.updateWorldMatrix(true, false);
      M.multiplyMatrices(bone.matrixWorld, R.skel.boneInverses[b]);
    }
    this.mats.set(b, M);
    return M;
  }
  /** A guide point's skinning now: the blend of its bones' matrices by its weights (or his head's, without a skeleton). */
  pointMatrix(gi, j, out = new THREE.Matrix4()) {
    const W = this.guides[gi]?.sw?.[j];
    if (!this.rig || !W) return this.headMatrix(out);
    const e = out.elements.fill(0);
    for (const [b, w] of W) {
      const m = this.boneMat(this.rig, b).elements;
      for (let k = 0; k < 16; k++) e[k] += m[k] * w;
    }
    return out;
  }
  /**
   * (WP-HAIRSTRAND2) Each guide's points skinned to his pose now (L.world, and the lines drawn from them): weighed as the cards
   * are (again only when the guides or how he is skinned change), the bones' matrices read once a frame.
   */
  skin() {
    const R = (this.rig = this.skinRig());
    this.mats.clear();
    const key = R ? R.skel.uuid + '|' + (R.ch?.key ?? '-') + '|' + (R.lk?.key ?? '-') : '';
    if (key !== this.skinKey) {
      this.skinKey = key;
      for (const L of this.guides) L.sw = R ? L.fig.map((q) => (R.ch || R.lk ? hairSkin(q, R.ch, R.lk, R.B) : heightSkin(q, R.B))) : null;
    }
    const M0 = R ? null : this.headMatrix(_h).elements;
    const pos = this.lines.geometry.getAttribute('position');
    for (let gi = 0; gi < this.guides.length; gi++) {
      const L = this.guides[gi], Wd = L.world;
      for (let s = 0; s < L.fig.length; s++) {
        const [x, y, z] = L.fig[s];
        let ox = 0, oy = 0, oz = 0;
        for (const [b, w] of R ? L.sw[s] : [[0, 1]]) {
          const m = R ? this.boneMat(R, b).elements : M0;
          ox += (m[0] * x + m[4] * y + m[8] * z + m[12]) * w;
          oy += (m[1] * x + m[5] * y + m[9] * z + m[13]) * w;
          oz += (m[2] * x + m[6] * y + m[10] * z + m[14]) * w;
        }
        Wd[s * 3] = ox;
        Wd[s * 3 + 1] = oy;
        Wd[s * 3 + 2] = oz;
      }
      if (!pos || !this.spans?.[gi]) continue;
      // (the line's segments: each point twice but the ends)
      let v = this.spans[gi][0];
      for (let s = 0; s < L.fig.length - 1; s++)
        for (const t of [s, s + 1]) pos.setXYZ(v++, Wd[t * 3], Wd[t * 3 + 1], Wd[t * 3 + 2]);
    }
    if (pos) pos.needsUpdate = true;
  }
  /** A guide's point j in the world now. */
  worldAt(L, j, out = _v) {
    return out.fromArray(L.world, j * 3);
  }
  /** The picked guide's points as handles (sized on screen by follow). */
  placeHandles() {
    const L = this.guides[this.sel];
    const n = L ? Math.min(L.fig.length, this.handles.instanceMatrix.count) : 0;
    this.handles.count = n;
    const cH = col(C.points);
    for (let s = 0; s < n; s++) {
      const sc = this.hScale?.[s] ?? 0.002;
      _m.compose(this.worldAt(L, s), _q, _s.set(sc, sc, sc));
      this.handles.setMatrixAt(s, _m);
      this.handles.setColorAt(s, s === (this.drag?.j ?? -1) ? col(C.picked) : cH);
    }
    this.handles.instanceMatrix.needsUpdate = true;
    if (this.handles.instanceColor) this.handles.instanceColor.needsUpdate = true;
  }
  /** His head's skinning now: the figure's bind space to the world (the head bone's; his group's without one). */
  headMatrix(out = new THREE.Matrix4()) {
    const f = this.fig, b = f.bones?.head, sk = f.skel;
    const i = sk?.bones?.indexOf(b) ?? -1;
    if (!b || i < 0) return out.copy(f.group?.matrixWorld ?? out.identity());
    b.updateWorldMatrix(true, false);
    return out.multiplyMatrices(b.matrixWorld, sk.boneInverses[i]);
  }
  /** Skinned to his pose now; the guides whose roots face away from the camera left out (overlay.frontOnly); the handles sized on screen. */
  follow(camera, viewH = 800) {
    this.skin();
    if (!camera) return;
    const eye = _w.setFromMatrixPosition(camera.matrixWorld);
    if ((C.frontOnly || this.only) && this.spans?.length) {
      // (the roots are on his scalp: their normals turned by his head)
      _n.getNormalMatrix(this.headMatrix(_h));
      const keepAll = new Set([this.sel, ...this.clump.map(([k]) => k), ...this.mclump.map(([k]) => k)]);
      let key = '';
      const keep = [];
      this.guides.forEach((L, gi) => {
        this.worldAt(L, 0);
        const toEye = _s.copy(eye).sub(_v).normalize();
        const nd = _v.set(...(L.dir ??= fromHeadDir(L.r?.h ?? L.pts[0]))).applyMatrix3(_n).normalize();
        const on = (keepAll.has(gi) || !C.frontOnly || nd.dot(toEye) > C.frontDot) && this.zoneOk(L);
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
        const d = this.worldAt(L, s).distanceTo(eye), sc = (d * px * C.point) / 2;
        this.hScale.push(sc);
        _m.compose(this.worldAt(L, s), _q, _s.set(sc, sc, sc));
        this.handles.setMatrixAt(s, _m);
      }
      this.handles.instanceMatrix.needsUpdate = true;
    }
  }
  /** The guide point nearest the ray (world) within the pick's angle (or pxAngle × minPx, the larger). → { gi, j } or null. */
  pick(ray, pxAngle = 0) {
    const tol = Math.max(GUIDE_EDIT.pick.angle, pxAngle * GUIDE_EDIT.pick.minPx);
    let best = null, bd = tol;
    const vis = this.visKey;
    this.guides.forEach((L, gi) => {
      if (vis && vis[gi] === '0') return;
      L.fig.forEach((q, j) => {
        this.worldAt(L, j).sub(ray.origin);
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
    // (WP-HAIRSTRAND2: mirrored, the clump's partners across the head edited with it)
    this.mclump = gi >= 0 && this.mirror ? mirrorClump(this.guides, this.clump) : [];
    this.build();
  }
  /** (WP-BEARDGROOM) Whether a guide is of the zone shown (setOnly). */
  zoneOk(L) {
    return !this.only || (guideZone(L) ?? 'scalp') === this.only;
  }
  /** (WP-BEARDGROOM) Only one zone's guides drawn and picked ('scalp', 'beard', 'brows'; null: all); the pick dropped if it is not of it. */
  setOnly(zone) {
    this.only = zone && zone !== 'all' ? zone : null;
    this.visKey = '';
    if (this.sel >= 0 && !this.zoneOk(this.guides[this.sel])) this.select(-1);
    if (!this.only && !C.frontOnly) this.lines.geometry.setIndex(null);
    return this.only;
  }
  /** How many guides each zone has: { scalp, beard, brows }. */
  zones() {
    const o = { scalp: 0, beard: 0, brows: 0 };
    for (const L of this.guides) o[guideZone(L) ?? 'scalp'] = (o[guideZone(L) ?? 'scalp'] ?? 0) + 1;
    return o;
  }
  /** (WP-HAIRSTRAND2) Edits mirrored across the head's middle (on) or not. */
  setMirror(b) {
    this.mirror = !!b;
    if (this.sel >= 0) this.select(this.sel);
    else this.mclump = [];
  }
  /** The guides an edit is made on now: [[index, weight, mirrored]] (the clump, then its partners across the head). */
  targets() {
    return [...this.clump.map(([g, w]) => [g, w, false]), ...this.mclump.map(([g, w]) => [g, w, true])];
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
    const p = this.worldAt(this.guides[h.gi], h.j).clone();
    // (the drag's step taken back to his bind by the picked point's own skinning: a point low on chains by its links')
    this.drag = { j: Math.max(1, h.j), p, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(ray.direction.clone().negate(), p), edits0: this.edits, guides0: this.guides, inv: this.pointMatrix(h.gi, h.j).invert() };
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
    for (const [gi, w, mir] of this.targets()) {
      const L = D.guides0[gi], d = mir ? mirrorDir(dH) : dH;
      E = withGuideEdit(E, L, (e) => (this.mode === 'length' ? pullGuide(e, L, d, w) : dragGuide(e, L, D.j, d, w)));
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
  /** Each guide of the picked clump (and its partners, mirrored) changed by fn(edit, guide, weight). */
  each(fn) {
    if (this.sel < 0) return null;
    let E = this.edits;
    for (const [gi, w] of this.targets()) {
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
  /** The picked clump's colour (a '#rrggbb' hex; the root and tip both set to it). */
  setColour(c) {
    return this.each((e) => ({ ...e, c }));
  }
  /** The picked clump lengthened (× f; the edge by its weight). */
  lengthen(f) {
    return this.each((e, L, k) => ({ ...e, k: (e.k ?? 1) * (1 + (f - 1) * k) }));
  }
  /** The picked clump's edits taken off. */
  reset() {
    if (this.sel < 0) return null;
    const drop = new Set(this.targets().map(([gi]) => editAt(this.edits, this.guides[gi])).filter((i) => i >= 0));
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
    return { gi: this.sel, zone: guideZone(L) ?? 'scalp', len: L.len, k: e.k ?? 1, w: e.w ?? 1, x: e.x ?? 'flat', c: e.c ?? null, root: L.root ?? null, points: L.pts.length, clump: this.clump.length, mirrored: this.mclump.length };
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
