/**
 * The vertex paint brush on a placed object in Edit world (FEAT-367 stage 1, WP-MODKIT1; the object's menu: 🎨 Vertex
 * paint…; docs/engine/world/modular-kit.md). Paints this copy's four layers (moss, dirt, damp, soot by default; a channel
 * can be swapped for damage) on its own vertices, never the library's shared mesh: 🖌 Paint, ⌫ Erase (or Ctrl), ≈ Soften,
 * ▣ Fill and □ Clear a channel; ✦ By rules (damp low, moss on top and in the shade, soot under overhangs, dirt near the
 * ground: objects/vertexPaint.js), 🎲 another seed, ✦ the rules on every copy of it in the scene. Each stroke's dabs,
 * put in the library object's frame, are kept with the scene's copy (its `vpaint`), one undo step, and the scene is
 * built again (render/statue.js draws the weights). Modelled on editor/coatBrush.js.
 *
 *   new VertexPaintBrush(ed)     start() on the selected object, stop(), on
 */
import * as THREE from 'three';
import { mk, slider } from '../ui/dom.js';
import { notify } from '../ui/dialogs.js';
import { rotationMatrix } from '../models/composite.js';
import { toObjectFrame } from '../objects/coatings.js';
import { VP_RULES, VP_KINDS, OP, paintLayersOf, addPaintStrokes, normalizeVertexPaint } from '../objects/vertexPaint.js';

const LABEL = { moss: '🌿 Moss', dirt: '🟫 Dirt', damp: '💧 Damp', soot: '⚫ Soot', damage: '🔨 Damage' };
const COLOR = { paint: 0x7fd37f, erase: 0xff5a5a, soften: 0x7fb6ff };
const BR = VP_RULES.brush;

export class VertexPaintBrush {
  constructor(ed) {
    this.ed = ed;
    this.on = false;
    this.B = { mode: 'paint', ch: 0, radius: BR.radius.value, strength: BR.strength.value };
    this.stroke = null;
    this.bar = null;
    this.hooked = false;
  }
  get view() {
    return this.ed.ctx.view;
  }
  /** The selected node: a placed library object (an `imported` one; its mesh is what is painted). */
  target() {
    const n = this.ed.node?.();
    return n?.type === 'imported' ? n : null;
  }
  /** The brush on the selected object. → started */
  start() {
    const ed = this.ed;
    if (ed.sel < 0 || !this.view?.renderer) return false;
    if (!this.target()) return void notify('🎨 Vertex paint is for a placed library object (📦): pick one first.', { ms: 3000 }), false;
    ed.placeGizmo?.();
    this.sel = ed.sel;
    this.on = true;
    this.hook();
    this.drawBar();
    ed.gizmo && (ed.gizmo.enabled = false);
    ed.setHint?.('🎨 Vertex paint: drag over it (Ctrl: erase). This copy only; the library object stays as it is. Esc or ✓ Done to stop.');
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

  /* ---------------- the bar ---------------- */
  drawBar() {
    this.bar?.remove();
    const node = this.target();
    if (!node) return;
    const vp = normalizeVertexPaint(node.vpaint);
    const kinds = paintLayersOf(vp);
    const bar = (this.bar = mk('div', 'vpaintBar'));
    bar.dataset.id = 'worldVpaintBar';
    Object.assign(bar.style, { position: 'fixed', top: '64px', left: '50%', transform: 'translateX(-50%)', zIndex: 30, background: 'rgba(24,26,30,0.92)', color: '#ddd', padding: '6px 10px', borderRadius: '6px', font: '12px system-ui, sans-serif', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', maxWidth: '92vw' });
    const b = (text, fn, title, id, on = false) => {
      const e = mk('button', on ? 'on' : '', text);
      e.type = 'button';
      e.title = title;
      e.dataset.id = id;
      if (on) e.style.outline = '2px solid #7fd37f';
      e.addEventListener('click', fn);
      return e;
    };
    const redraw = () => this.drawBar();
    const chans = mk('span');
    kinds.forEach((k, i) => chans.append(b(LABEL[k] ?? k, () => ((this.B.ch = i), redraw()), `Paint the ${k} layer (channel ${'RGBA'[i]})`, `worldVpaintCh${i}`, this.B.ch === i)));
    // (the picked channel's kind swapped: damage instead of soot, …)
    const swap = mk('select');
    swap.dataset.id = 'worldVpaintKind';
    swap.title = 'The picked channel shows this layer (this copy only)';
    for (const k of VP_KINDS) {
      const o = mk('option', '', LABEL[k] ?? k);
      o.value = k;
      o.selected = kinds[this.B.ch] === k;
      swap.append(o);
    }
    swap.addEventListener('change', () => this.change((v) => ({ ...(v ?? {}), layers: kinds.map((k, i) => (i === this.B.ch ? swap.value : k)), rules: v?.rules ?? false })));
    const modes = mk('span');
    modes.append(
      b('🖌 Paint', () => ((this.B.mode = 'paint'), redraw()), 'Add the layer where you drag', 'worldVpaintPaint', this.B.mode === 'paint'),
      b('⌫ Erase', () => ((this.B.mode = 'erase'), redraw()), 'Take the layer away where you drag (Ctrl while painting)', 'worldVpaintErase', this.B.mode === 'erase'),
      b('≈ Soften', () => ((this.B.mode = 'soften'), redraw()), 'Even the layer out where you drag (its edges softer)', 'worldVpaintSoften', this.B.mode === 'soften'),
      b('▣ Fill', () => this.fill(this.B.strength), 'The picked layer all over this copy, at the strength', 'worldVpaintFill'),
      b('□ Clear', () => this.fill(0), 'The picked layer off all of this copy', 'worldVpaintClear'),
    );
    const radius = slider('Size (m)', { value: this.B.radius, min: BR.radius.min, max: BR.radius.max, step: 0.01, id: 'worldVpaintRadius' }, (v) => (this.B.radius = v));
    const strength = slider('Strength', { value: this.B.strength, min: BR.strength.min, max: BR.strength.max, step: 0.05, id: 'worldVpaintStrength' }, (v) => (this.B.strength = v));
    const rules = mk('label');
    const cb = mk('input');
    cb.type = 'checkbox';
    cb.checked = !!vp?.rules;
    cb.dataset.id = 'worldVpaintRules';
    cb.addEventListener('change', () => this.change((v) => ({ ...(v ?? {}), rules: cb.checked })));
    rules.title = 'Painted by the rules first (damp low on the walls, moss on top and in the shade, soot under overhangs, dirt near the ground), the brush over them';
    rules.append(cb, ' ✦ By rules');
    const seed = b('🎲', () => this.change((v) => ({ ...(v ?? {}), rules: true, seed: Math.floor(Math.random() * 999999) })), 'Another seed for the rules (this copy)', 'worldVpaintSeed');
    const every = b('✦ Every copy', () => this.everyCopy(), 'The rules on every copy of this object in the scene, each by where it stands (so they differ)', 'worldVpaintEvery');
    const done = b('✓ Done', () => this.stop(), 'Stop painting', 'worldVpaintDone');
    bar.append(mk('span', 'small', `🎨 ${node.params?.name || node.label || 'It'}:`), chans, swap, modes, radius, strength, rules, seed, every, done);
    document.body.append(bar);
  }
  /** Its paint changed by fn (one undo step), the scene built again. */
  change(fn, said = '') {
    const ed = this.ed, node = this.target();
    if (!node) return false;
    const before = JSON.stringify(node.vpaint ?? null);
    const after = normalizeVertexPaint(fn(normalizeVertexPaint(node.vpaint)));
    if (JSON.stringify(after ?? null) === before) return false;
    ed.snapshot();
    if (after) node.vpaint = after;
    else delete node.vpaint;
    ed.rebuild();
    this.drawBar();
    if (said) notify(said, { ms: 2200 });
    return true;
  }
  fill(s) {
    const ch = this.B.ch;
    return this.change((v) => addPaintStrokes(v, [[0, 0, 0, 0, s, ch, OP.fill]]) ?? (v?.rules ? { ...v } : null), s > 0 ? '▣ Filled (this copy).' : '□ Cleared (this copy).');
  }
  /** The rules on every copy of the same library object in the scene (their own strokes kept). */
  everyCopy() {
    const ed = this.ed, node = this.target();
    if (!node) return;
    const id = node.params?.id;
    const all = [];
    const walk = (L) => {
      for (const o of L ?? []) {
        if (o?.type === 'imported' && o.params?.id === id) all.push(o);
        walk(o?.children);
      }
    };
    walk(ed.ctx.scene?.objects);
    ed.snapshot();
    for (const o of all) o.vpaint = normalizeVertexPaint({ ...(o.vpaint ?? {}), layers: paintLayersOf(node.vpaint), rules: true });
    ed.rebuild();
    this.drawBar();
    notify(`✦ The rules on ${all.length} cop${all.length === 1 ? 'y' : 'ies'} of it, each by where it stands (one undo step).`, { ms: 2600 });
  }

  /* ---------------- the surface under the pointer ---------------- */
  frame() {
    const w = this.ed.ctx.sim?.world;
    const rec = w?.objectTree?.[this.sel]?.rec;
    const o = w?.origins?.[this.sel];
    return rec && o ? { o, R: rotationMatrix(rec.rotation, rec.tiltX, rec.tiltZ) } : null;
  }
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
  showRing(h) {
    const root = this.view.root;
    if (!this.ring) {
      this.ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 }));
      this.ring.renderOrder = 999;
      root.add(this.ring);
    }
    this.ring.visible = !!h;
    if (!h) return;
    this.ring.material.color.setHex(COLOR[this.B.mode] ?? 0xffffff);
    this.place(this.ring, h, this.B.radius);
  }
  place(m, h, r) {
    const p = new THREE.Vector3(...h.p), n = new THREE.Vector3(...h.n);
    m.position.copy(p).addScaledVector(n, 0.02);
    m.lookAt(p.clone().add(n.multiplyScalar(2)));
    m.scale.setScalar(r);
  }
  mark(h, mode) {
    const root = this.view.root;
    this.marks ??= [];
    this.markGeo ??= new THREE.CircleGeometry(1, 20);
    const m = new THREE.Mesh(this.markGeo, new THREE.MeshBasicMaterial({ color: COLOR[mode] ?? 0xffffff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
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
    cv.addEventListener('pointerdown', (e) => this.down(e), { capture: true });
    cv.addEventListener('pointermove', (e) => this.move(e), { capture: true });
    cv.addEventListener('pointerup', (e) => this.up(e), { capture: true });
    window.addEventListener('keydown', (e) => {
      if (this.on && e.code === 'Escape') this.stop();
    });
  }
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
    const mode = this.B.mode === 'paint' && (e.ctrlKey || e.metaKey) ? 'erase' : this.B.mode;
    this.stroke = { mode, r: this.B.radius, pts: [h.p], last: h.p };
    this.mark(h, mode);
  }
  move(e) {
    if (!this.live()) return;
    const h = this.hitAt(e);
    this.showRing(h);
    const S = this.stroke;
    if (!S) return;
    e.stopImmediatePropagation();
    if (!h) return;
    if (Math.hypot(h.p[0] - S.last[0], h.p[1] - S.last[1], h.p[2] - S.last[2]) < S.r * BR.spacing) return;
    S.last = h.p;
    S.pts.push(h.p);
    this.mark(h, S.mode);
  }
  up(e) {
    const S = this.stroke;
    if (!S) return;
    e.stopImmediatePropagation();
    this.stroke = null;
    if (this.view.controls) this.view.controls.enabled = true;
    this.ed.down = null;
    this.clearMarks();
    this.apply(S);
  }
  /** A stroke's dabs in the library object's frame (its scale taken out), kept with this copy: one undo step. */
  apply(S) {
    const node = this.target(), F = this.frame();
    if (!node || !F) return false;
    const k = node.params?.scale > 0 ? node.params.scale : 1;
    const s = S.mode === 'erase' ? -this.B.strength : this.B.strength;
    const op = S.mode === 'soften' ? OP.soften : OP.paint;
    const strokes = S.pts.map((p) => {
      const q = toObjectFrame(F.o, F.R, p);
      return [q[0] / k, q[1] / k, q[2] / k, S.r / k, S.mode === 'soften' ? this.B.strength : s, this.B.ch, op];
    });
    return this.change((v) => addPaintStrokes(v, strokes), `🎨 ${strokes.length} dab${strokes.length === 1 ? '' : 's'} (this copy; one undo step).`);
  }
}
