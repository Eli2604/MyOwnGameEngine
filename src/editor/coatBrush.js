/**
 * The coating brush on a placed object in Edit world (FEAT-326, WP-COAT2; the object's menu: 🌿 Ivy brush on it,
 * 🪨 Boulders brush on it): 🌿 Ivy and 🪨 Boulders brushed on part of the selected object, only where the brush
 * passes, with the same row as 📦 Objects › Materials › Coatings (objects/coatingPanel.js coatBrushRow: the
 * kinds, ⌫ Erase, the brush's size). Each stroke stamps the brush's footprint (a dab of its radius every
 * spacing × radius) on the object's surface under the cursor; when the stroke ends its dabs, put in the
 * object's frame, are kept with the scene's copy of the object (its `coatings`: objects/coatings.js coatStroke),
 * one undo step, and the scene is built again: the voxelizer adds their climb faces, ivy and boulders
 * (objects/coatings.js withCoatings). A code-built object (a house generator, a wall) keeps them there as well
 * as a library object's copy; a library object's own coatings (every copy) are painted in 📦 Objects.
 *
 *   new CoatBrush(ed)     start(kind) ('ivy' | 'boulders'), stop(), on
 */
import * as THREE from 'three';
import { mk } from '../ui/dom.js';
import { notify } from '../ui/dialogs.js';
import { COAT_RULES, coatStroke } from '../objects/coatings.js';
import { rotationMatrix } from '../models/composite.js';
import { coatBrushRow, coatRange, coatBrushOf } from '../objects/coatingPanel.js';

const KIND = { coatIvy: 'ivy', coatBoulders: 'boulders', coatErase: 'erase' };
const COLOR = { coatIvy: 0x4f8a2c, coatBoulders: 0xa09888, coatErase: 0xff5a5a };

export class CoatBrush {
  constructor(ed) {
    this.ed = ed;
    this.on = false;
    this.B = { kind: 'coatIvy', radius: COAT_RULES.brush.world.value };
    this.stroke = null;
    this.bar = null;
    this.hooked = false;
  }
  get view() {
    return this.ed.ctx.view;
  }
  /** The brush on the selected object, of a kind ('ivy', 'boulders'). → started */
  start(kind) {
    const ed = this.ed;
    if (ed.sel < 0 || !this.view?.renderer) return false;
    ed.placeGizmo?.();
    const b = ed.box?.box;
    this.ext = b && !b.isEmpty() ? Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) : Infinity;
    this.range = coatRange(COAT_RULES.brush.world, this.ext);
    this.B.kind = coatBrushOf(kind);
    this.B.radius = Math.min(this.range.max, this.B.radius);
    this.sel = ed.sel;
    this.on = true;
    this.hook();
    this.drawBar();
    ed.gizmo && (ed.gizmo.enabled = false);
    ed.setHint?.(`${kind === 'ivy' ? '🌿 Ivy' : '🪨 Boulders'} brush: drag over the part of it to coat (the ring: the brush's footprint). Esc or ✓ Done to stop.`);
    return true;
  }
  stop() {
    if (!this.on) return;
    this.on = false;
    this.stroke = null;
    this.clearMarks();
    if (this.ring) this.ring.visible = false;
    this.bar?.remove();
    this.bar = null;
    if (this.view?.controls) this.view.controls.enabled = true;
    if (this.ed.gizmo && this.ed.sel >= 0 && this.ed.mode === 'edit') this.ed.gizmo.enabled = true;
    this.ed.setHint?.('');
  }
  /** The bar over the view: what is brushed, the coating row (the same as in 📦 Objects), ✓ Done. */
  drawBar() {
    this.bar?.remove();
    const ed = this.ed;
    const name = ed.node()?.label ?? ed.node()?.type ?? 'it';
    const bar = (this.bar = mk('div', 'coatBrushBar'));
    bar.dataset.id = 'worldCoatBar';
    Object.assign(bar.style, { position: 'fixed', top: '64px', left: '50%', transform: 'translateX(-50%)', zIndex: 30, background: 'rgba(24,26,30,0.92)', color: '#ddd', padding: '6px 10px', borderRadius: '6px', font: '12px system-ui, sans-serif', display: 'flex', gap: '10px', alignItems: 'center' });
    const pick = (k) => {
      this.B.kind = k;
      this.drawBar();
    };
    const done = mk('button', '', '✓ Done');
    done.type = 'button';
    done.dataset.id = 'worldCoatDone';
    done.addEventListener('click', () => this.stop());
    bar.append(mk('span', 'small', `Coating ${name}:`), ...coatBrushRow(this.B, pick, { range: this.range, prefix: 'world', onRadius: (v) => (this.B.radius = v) }), done);
    document.body.append(bar);
  }

  /* ---------------- the surface under the pointer ---------------- */
  /** The selected object's frame in the world (where its origin went, its turn): objects/coatings.js coatStroke's. */
  frame() {
    const w = this.ed.ctx.sim?.world;
    const rec = w?.objectTree?.[this.sel]?.rec;
    const o = w?.origins?.[this.sel];
    return rec && o ? { o, R: rotationMatrix(rec.rotation, rec.tiltX, rec.tiltZ) } : null;
  }
  /** The selected object's surface under the pointer: { p, n } (the world's frame), or null (off it). */
  hitAt(e) {
    const w = this.ed.ctx.sim?.world, en = this.ed.cur();
    if (!w || !en) return null;
    const h = this.view.pick(e.clientX, e.clientY);
    if (!h || !(h.voxel >= 0)) return null;
    const k = w.owner[h.voxel];
    if (k < this.sel || k >= en.end) return null;
    const n = h.normal ?? [0, 1, 0];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    return { p: h.point, n: [n[0] / l, n[1] / l, n[2] / l] };
  }
  /** The ring (the brush's footprint) where the pointer is, a dab's mark where the stroke went. */
  showRing(h) {
    const root = this.view.root;
    if (!this.ring) {
      this.ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 }));
      this.ring.renderOrder = 999;
      root.add(this.ring);
    }
    this.ring.visible = !!h;
    if (!h) return;
    this.ring.material.color.setHex(COLOR[this.B.kind] ?? 0xffffff);
    this.place(this.ring, h, this.B.radius);
  }
  place(m, h, r) {
    const p = new THREE.Vector3(...h.p), n = new THREE.Vector3(...h.n);
    m.position.copy(p).addScaledVector(n, 0.02);
    m.lookAt(p.clone().add(n.multiplyScalar(2)));
    m.scale.setScalar(r);
  }
  mark(h) {
    const root = this.view.root;
    this.marks ??= [];
    this.markGeo ??= new THREE.CircleGeometry(1, 20);
    const m = new THREE.Mesh(this.markGeo, new THREE.MeshBasicMaterial({ color: COLOR[this.B.kind] ?? 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
    this.place(m, h, this.B.radius);
    root.add(m);
    this.marks.push(m);
  }
  clearMarks() {
    for (const m of this.marks ?? []) {
      m.removeFromParent();
      m.material.dispose();
    }
    this.marks = [];
  }

  /* ---------------- the pointer ---------------- */
  hook() {
    if (this.hooked) return;
    this.hooked = true;
    const cv = this.view.renderer.domElement;
    // (capture: before the orbit, the gizmo and the picking click; only a press on the object is taken)
    cv.addEventListener('pointerdown', (e) => this.down(e), { capture: true });
    cv.addEventListener('pointermove', (e) => this.move(e), { capture: true });
    cv.addEventListener('pointerup', (e) => this.up(e), { capture: true });
    window.addEventListener('keydown', (e) => {
      if (this.on && e.code === 'Escape') this.stop();
    });
  }
  /** Still on the object it started on, in Edit world? (else the brush stops) */
  live() {
    if (this.on && (this.ed.mode !== 'edit' || this.ed.sel !== this.sel)) this.stop();
    return this.on;
  }
  down(e) {
    if (!this.live() || e.button !== 0) return;
    const h = this.hitAt(e);
    if (!h) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    this.view.renderer.domElement.setPointerCapture?.(e.pointerId);
    if (this.view.controls) this.view.controls.enabled = false;
    this.stroke = { kind: this.B.kind, r: this.B.radius, pts: [[...h.p, ...h.n]], last: h.p };
    this.mark(h);
  }
  move(e) {
    if (!this.live()) return;
    const h = this.hitAt(e);
    this.showRing(h);
    const S = this.stroke;
    if (!S) return;
    e.stopImmediatePropagation();
    if (!h) return;
    // (a dab every spacing × radius along the stroke)
    if (Math.hypot(h.p[0] - S.last[0], h.p[1] - S.last[1], h.p[2] - S.last[2]) < S.r * COAT_RULES.brush.spacing) return;
    S.last = h.p;
    S.pts.push([...h.p, ...h.n]);
    this.mark(h);
  }
  up(e) {
    const S = this.stroke;
    if (!S) return;
    e.stopImmediatePropagation();
    this.stroke = null;
    if (this.view.controls) this.view.controls.enabled = true;
    this.ed.down = null;
    this.apply(S);
  }
  /** A stroke's dabs kept with the scene's copy of the object (one undo step), the scene built again. */
  apply(S) {
    const ed = this.ed, node = ed.node(), F = this.frame();
    this.clearMarks();
    if (!node || !F) return false;
    const kind = KIND[S.kind];
    const before = JSON.stringify(node.coatings ?? []);
    const after = coatStroke(node.coatings, F, kind, S.pts, S.r, (this.sel % 997) + 1);
    if (JSON.stringify(after) === before) return void notify('Nothing to take away there.', { ms: 2000 }), false;
    ed.snapshot();
    if (after.length) node.coatings = after;
    else delete node.coatings;
    ed.rebuild();
    const n = after.reduce((a, c) => a + c.dabs.length, 0);
    notify(kind === 'erase' ? `⌫ Coating taken away where brushed (${n} dabs left).` : `${kind === 'ivy' ? '🌿 Ivy' : '🪨 Boulders'} brushed on (${S.pts.length} dabs, kept with this copy in the scene; one undo step).`, { ms: 2500 });
    return true;
  }
}
