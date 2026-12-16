import * as THREE from 'three';
import { el } from '../ui/dom.js';
import { EYE, rayBlocked } from '../render/culling.js';
import { notesOf, notesHere, notePosition, objectIndex, ensureUid, offsetFrom, filterNotes, noteLabel, changeNotes, addNote, editNote, replyNote, resolveNote, deleteNote, normalizeSketch, groundYOf, pinSize, NOTE_STATUSES, STATUS_MARK } from './annotations.js';

/**
 * Annotations in the editor (PLAN3 FN): the 📌 Note tool, the notes' list in the outliner, the
 * pins in the view, a note's panel (its text, sketch, status, thread). The notes are the scene's
 * (editor/annotations.js); each change one undo step (changeNotes), the world not rebuilt.
 *
 *   📌 Note (the Scene's tools)   click it, then an object (the note is pinned to it: it follows it when it
 *                                 moves or turns) or the ground (a place on the terrain); type the text,
 *                                 draw a sketch if you like, Save
 *   the list (Edit world's outliner, under the objects): filter by status and author; a click flies the
 *                                 camera to the note and opens it
 *   the pins: a label (its mark, its text's start, its sketch) over the point, a little larger far off,
 *                                 hidden past PIN.range m (editor/annotations.js pinSize); three culls each by
 *                                 the eye's frustum; one behind the voxel world (render/culling.js rayBlocked,
 *                                 the occlusion's own ray, a few pins a tick) drawn faint; a click opens it
 *
 *   const A = new AnnotationsUi(editor);  A.refresh();  A.listInto(outliner);  A.click(ev) → took it?
 */
const COLOUR = { open: '#ffc040', question: '#59a8ff', done: '#5ccf78' };
const r2 = (v) => Math.round(v * 100) / 100;

export class AnnotationsUi {
  constructor(ed) {
    this.ed = ed;
    const v = (this.view = ed.ctx.view);
    this.group = new THREE.Group();
    this.group.name = 'annotations';
    v.root.add(this.group);
    this.pins = new Map(); // note id → { sprite, key }
    this.positions = new Map(); // note → [x, y, z] now
    this.filter = { status: 'all', author: 'all' };
    this.placing = false;
    this.ray = new THREE.Raycaster();
    this.occ = 0; // (the next pin looked at for occlusion)
    this.btn = el('button', { class: 'noteTool', title: 'Pin a note: click it, then an object (the note follows it) or the ground. The notes are kept with the scene, read by the 🤖 Assistant', onclick: () => this.toggleTool() }, '📌 Note');
    (ed.sceneTools ?? ed.bar)?.append?.(this.btn);
    window.addEventListener?.(
      'keydown',
      (e) => {
        if (e.code === 'Escape' && this.placing) {
          e.stopPropagation();
          this.toggleTool(false);
        }
      },
      true,
    );
    ed.life?.every?.(120, () => this.tick());
  }

  /* ---------------- the notes and where they are ---------------- */
  scene() {
    return this.ed.ctx.scene;
  }
  place() {
    const S = this.scene();
    return S?.zones ? S.zone ?? null : null;
  }
  world() {
    const w = this.ed.ctx.sim?.world;
    return {
      entries: this.ed.entries(),
      rec: (k) => w?.objectTree?.[k]?.rec ?? null,
      originY: (k) => w?.origins?.[k]?.[1],
      groundY: w?.mat ? (x, z) => groundYOf(w, x, z) : null,
    };
  }
  /** The notes of the place you are in, shown by the list's filter. */
  shownNotes() {
    return filterNotes(notesHere(notesOf(this.scene()), this.place()), this.filter);
  }

  /* ---------------- the pins ---------------- */
  refresh() {
    const list = this.shownNotes();
    const keep = new Set();
    for (const n of list) {
      const key = `${n.status}|${n.author}|${n.text}|${JSON.stringify(n.sketch)}|${n.thread.length}`;
      keep.add(n.id);
      const had = this.pins.get(n.id);
      if (had && had.key === key) continue;
      if (had) this.drop(had);
      const sprite = pinSprite(n);
      sprite.userData.noteId = n.id;
      this.group.add(sprite);
      this.pins.set(n.id, { sprite, key, aspect: sprite.userData.aspect, tall: sprite.userData.tall });
    }
    for (const [id, p] of this.pins) if (!keep.has(id)) (this.drop(p), this.pins.delete(id));
    this.tick(true);
    if (this.ed.mode === 'edit' && !this.ed.dragging) this.ed.refresh?.();
    if (this.panelNote && !notesOf(this.scene()).some((n) => n.id === this.panelNote)) this.closePanel();
    else if (this.panelNote) this.openPanel(this.panelNote);
  }
  drop(p) {
    p.sprite.material.map?.dispose();
    p.sprite.material.dispose();
    this.group.remove(p.sprite);
  }
  /** Each tick: where each pin is (an object's note follows it), its size by distance, hidden far off, faint behind walls. */
  tick(all = false) {
    const ed = this.ed;
    const on = ed.mode === 'edit' || ed.mode === 'terrain';
    this.group.visible = on;
    // (the notes changed behind our back: a scene opened, undone to, a place gone to)
    const S = this.scene();
    // (the scene's own list, not notesOf's: a scene without notes gives a new [] each call, which
    // refreshed the pins and the whole outliner and properties every tick: PLAN3 GL, ENG-81)
    const seen = [S, S?.annotations ?? null, this.place()];
    if (!all && (!this.seen || seen.some((q, k) => q !== this.seen[k]))) {
      this.seen = seen;
      return this.refresh();
    }
    this.seen = seen;
    if (!on || !this.pins.size) return;
    const v = this.view;
    const W = this.world();
    const eyeW = v.camera.position;
    const eye = v.root.worldToLocal(eyeW.clone());
    const w = ed.ctx.sim?.world;
    const notes = new Map(notesOf(this.scene()).map((n) => [n.id, n]));
    const ids = [...this.pins.keys()];
    const _p = new THREE.Vector3();
    ids.forEach((id, i) => {
      const n = notes.get(id);
      const pin = this.pins.get(id);
      if (!n) return;
      const p = notePosition(n, W);
      if (!p) return void (pin.sprite.visible = false);
      this.positions.set(n, p);
      // (where it was last seen, kept with it: the object deleted, the note stays there)
      if (n.target.kind === 'object' && (!n.position || Math.hypot(p[0] - n.position[0], p[1] - n.position[1], p[2] - n.position[2]) > 0.01)) n.position = p.map(r2);
      pin.sprite.position.set(p[0], p[1], p[2]);
      const d = eye.distanceTo(_p.set(p[0], p[1], p[2]));
      const s = pinSize(d);
      pin.sprite.visible = s > 0;
      if (!s) return;
      // (s: the label's height; a sketch over it adds to it)
      pin.sprite.scale.set(s * pin.aspect, s * pin.tall, 1);
      // behind the voxel world (as the eye's occlusion sees it): faint; a few a tick, those in the eye's view
      if (w && (all || (i - this.occ + ids.length) % ids.length < 4)) {
        const inView = !EYE.ok || EYE.frustum.containsPoint(v.root.localToWorld(_p.set(p[0], p[1], p[2])));
        const hidden = inView && rayBlocked(w, [eye.x, eye.y, eye.z], p, d - 0.4);
        pin.sprite.material.opacity = hidden ? 0.35 : 1;
      }
    });
    this.occ = (this.occ + 4) % Math.max(1, ids.length);
  }

  /* ---------------- the tool: pin a note ---------------- */
  toggleTool(on = !this.placing) {
    const ed = this.ed;
    if (on && ed.mode !== 'edit') ed.setMode?.('edit');
    this.placing = on;
    this.btn.classList.toggle('on', on);
    const cv = this.view.renderer?.domElement;
    if (cv) cv.style.cursor = on ? 'crosshair' : '';
    ed.setHint?.(on ? 'Click an object (the note follows it) or the ground to pin a note (Esc: cancel)' : null);
  }
  /** A click in Edit world: a pin opened, or (the tool on) a note pinned there. → took it? */
  click(e) {
    const v = this.view;
    if (!this.placing) {
      const id = this.pinAt(e.clientX, e.clientY);
      if (!id) return false;
      this.openPanel(id);
      return true;
    }
    const hit = v.pick(e.clientX, e.clientY);
    this.toggleTool(false);
    if (!hit) return true;
    this.pinAt3d(hit);
    return true;
  }
  /** The pin under a screen point (its note's id), or null. */
  pinAt(x, y) {
    if (!this.group.visible || !this.pins.size) return null;
    const cv = this.view.renderer.domElement;
    const r = cv.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.view.camera);
    const hits = this.ray.intersectObjects([...this.pins.values()].map((p) => p.sprite).filter((s) => s.visible), false);
    return hits[0]?.object.userData.noteId ?? null;
  }
  /** A new note where the pick hit: on the object it hit, else on the ground there. */
  pinAt3d(hit) {
    const ed = this.ed;
    const w = ed.ctx.sim?.world;
    const E = ed.entries();
    const k = hit.voxel >= 0 && w?.owner ? w.owner[hit.voxel] : -1;
    const p = [r2(hit.point[0]), r2(hit.point[1] + 0.1), r2(hit.point[2])];
    const place = this.place();
    let draft;
    if (E[k] && E[k].node.type !== 'terrain' && E[k].node.type !== 'ground') {
      const rec = w.objectTree?.[k]?.rec ?? E[k].node;
      const oy = w.origins?.[k]?.[1] ?? 0;
      draft = { k, target: { kind: 'object', ref: null, offset: offsetFrom(p, rec, oy), ...(place ? { place } : {}) }, position: p };
    } else draft = { target: { kind: 'terrain', ref: null, offset: [0, 0.1, 0], ...(place ? { place } : {}) }, position: p };
    this.openPanel(null, draft);
  }

  /** Fly the camera to a note: the orbit's centre on it, the eye at a few metres. */
  flyTo(id) {
    const n = notesOf(this.scene()).find((q) => q.id === id);
    const p = n && (notePosition(n, this.world()) ?? n.position);
    if (!p) return false;
    const v = this.view;
    const t = v.root.localToWorld(new THREE.Vector3(p[0], p[1], p[2]));
    const off = v.camera.position.clone().sub(v.controls.target);
    const L = Math.max(5, Math.min(18, off.length()));
    v.controls.target.copy(t);
    v.camera.position.copy(t).add(off.setLength(L));
    v.controls.update?.();
    return true;
  }

  /* ---------------- the changes: one undo step each ---------------- */
  add(draft, fields) {
    const ed = this.ed;
    if (draft.target.kind === 'object' && draft.k >= 0) draft.target.ref = ensureUid(ed.entries()[draft.k].node, (u) => ed.entries().some((q) => q.node.uid === u));
    const n = changeNotes(ed, 'A note', (L) => addNote(L, { target: draft.target, position: draft.position, author: 'user', ...fields }));
    return n.id;
  }
  edit(id, fields) {
    changeNotes(this.ed, 'A note edited', (L) => editNote(L, id, fields));
  }
  reply(id, text, status) {
    changeNotes(this.ed, 'A reply', (L) => replyNote(L, id, { author: 'user', text, status }));
  }
  resolve(id) {
    changeNotes(this.ed, 'A note done', (L) => resolveNote(L, id));
  }
  remove(id) {
    changeNotes(this.ed, 'A note deleted', (L) => deleteNote(L, id));
  }

  /* ---------------- the list (Edit world's outliner) ---------------- */
  listInto(o) {
    const all = notesHere(notesOf(this.scene()), this.place());
    const L = this.shownNotes();
    const sel = (key, opts) => el('select', { title: key === 'status' ? 'Which notes: by status' : 'Whose notes', onchange: (e) => ((this.filter[key] = e.target.value), this.refresh()) }, ...opts.map(([k, t]) => el('option', { value: k, ...(this.filter[key] === k ? { selected: true } : {}) }, t)));
    o.append(
      el('h4', { class: 'muted notesHead' }, `📌 Notes (${all.filter((n) => n.status !== 'done').length} open of ${all.length})`),
      el('div', { class: 'tools notesFilter' }, sel('status', [['all', 'All'], ['unresolved', 'Not done'], ['open', 'Open'], ['question', 'Questions'], ['done', 'Done']]), sel('author', [['all', 'Anyone'], ['user', 'Mine'], ['assistant', '🤖 Assistant’s']])),
    );
    const list = el('div', { class: 'list notes' });
    for (const n of L) {
      const what = n.target.kind === 'object' ? (() => {
        const k = objectIndex(this.ed.entries(), n.target.ref);
        return k >= 0 ? `#${k + 1}` : 'gone';
      })() : n.target.kind;
      list.append(
        el(
          'div',
          { class: `row note ${n.status}` },
          el('button', { title: `${n.text}\n(${n.author === 'assistant' ? 'the assistant' : 'you'}, ${n.status}; click: go there)`, onclick: () => (this.flyTo(n.id), this.openPanel(n.id)) }, el('span', { class: 'n' }, STATUS_MARK[n.status]), el('span', { class: 'ntext' }, n.text || '(a sketch)'), el('span', { class: 'tag' }, `${n.author === 'assistant' ? '🤖 ' : ''}${what}`)),
          el('button', { class: 'x', title: n.status === 'done' ? 'Open it again' : 'Resolve: done', onclick: () => (n.status === 'done' ? this.edit(n.id, { status: 'open' }) : this.resolve(n.id)) }, n.status === 'done' ? '↺' : '✔'),
          el('button', { class: 'x', title: 'Delete the note', onclick: () => this.remove(n.id) }, '✕'),
        ),
      );
    }
    if (!L.length) list.append(el('p', { class: 'muted' }, all.length ? 'None of these.' : 'No notes yet: 📌 Note in the bar, then click an object or the ground.'));
    o.append(list);
  }

  /* ---------------- a note's panel ---------------- */
  closePanel() {
    this.panel?.remove();
    this.panel = null;
    this.panelNote = null;
  }
  /** A note's panel: id (an existing note) or draft (a new one, not yet in the scene). */
  openPanel(id, draft = null) {
    const n = id ? notesOf(this.scene()).find((q) => q.id === id) : null;
    if (id && !n) return this.closePanel();
    this.closePanel();
    this.panelNote = id;
    const text = el('textarea', { rows: 3, placeholder: 'What is it about? (the assistant reads it)' });
    text.value = n?.text ?? '';
    const status = el('select', { title: 'Its status' }, ...NOTE_STATUSES.map((s) => el('option', { value: s, ...((n?.status ?? 'open') === s ? { selected: true } : {}) }, `${STATUS_MARK[s]} ${s}`)));
    const pad = sketchPad(n?.sketch);
    const save = () => {
      const f = { text: text.value.trim(), status: status.value, sketch: pad.sketch() };
      if (!f.text && !f.sketch) return text.focus();
      if (n) this.edit(n.id, f);
      else this.openPanel(this.add(draft, f));
    };
    const where = n ? describeTarget(n, this.ed.entries()) : draft.target.kind === 'object' ? `on ${this.ed.entries()[draft.k]?.node.type ?? 'an object'} #${draft.k + 1} (it follows it)` : `on the ground at ${draft.position[0]}, ${draft.position[2]}`;
    const kids = [
      el('div', { class: 'head' }, el('b', {}, n ? `${STATUS_MARK[n.status]} Note ${n.id}` : '📌 A new note'), el('span', { class: 'muted' }, where), el('button', { class: 'x', title: 'Close', onclick: () => this.closePanel() }, '✕')),
      n ? el('div', { class: 'muted' }, `${n.author === 'assistant' ? '🤖 The assistant' : 'You'}, ${n.created.slice(0, 16).replace('T', ' ')}`) : null,
      text,
      el('div', { class: 'row' }, status, pad.toggle, pad.clear),
      pad.canvas,
    ];
    if (n?.thread.length) kids.push(el('div', { class: 'thread' }, ...n.thread.map((r) => el('div', { class: `reply ${r.author}` }, el('b', {}, r.author === 'assistant' ? '🤖 ' : 'You: '), r.text))));
    const replyBox = el('input', { type: 'text', placeholder: 'Reply…', onkeydown: (e) => e.key === 'Enter' && replyBox.value.trim() && this.reply(n.id, replyBox.value.trim()) });
    if (n) kids.push(el('div', { class: 'row' }, replyBox, el('button', { onclick: () => replyBox.value.trim() && this.reply(n.id, replyBox.value.trim()) }, 'Reply')));
    kids.push(
      el(
        'div',
        { class: 'row' },
        el('button', { class: 'add', onclick: save }, n ? 'Save' : 'Pin it'),
        n ? el('button', { onclick: () => this.flyTo(n.id) }, '⌖ Go to') : null,
        n && n.status !== 'done' ? el('button', { onclick: () => this.resolve(n.id) }, '✔ Done') : null,
        n ? el('button', { onclick: () => this.remove(n.id) }, '✕ Delete') : el('button', { onclick: () => this.closePanel() }, 'Cancel'),
      ),
    );
    this.panel = el('div', { id: 'notePanel' }, ...kids);
    document.body.append(this.panel);
    if (!n) text.focus?.();
    return this.panel;
  }
}

/** What a note points at, in words. */
export function describeTarget(n, entries) {
  const t = n.target;
  if (t.kind === 'object') {
    const k = objectIndex(entries, t.ref);
    return k >= 0 ? `on ${entries[k].node.type} #${k + 1}` : 'its object is gone';
  }
  if (t.kind === 'rig') return `on ${t.ref}’s rig${t.part ? ` (${t.part})` : ''}`;
  if (t.kind === 'clip') return `at ${t.time ?? 0} s of clip ${t.ref}`;
  if (t.kind === 'film') return `at ${t.time ?? 0} s of the film (${t.ref})`;
  return n.position ? `at ${n.position[0]}, ${n.position[2]}` : '';
}

/** A pin: a sprite of its label (the mark, the text's start, its sketch over it), its foot on the point. */
function pinSprite(n) {
  const c = document.createElement('canvas');
  const sk = n.sketch;
  const W = 320, H = sk ? 176 : 56;
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const col = COLOUR[n.status] ?? COLOUR.open;
  if (g) {
    const top = sk ? 120 : 0;
    // (the sketch: its strokes in a square over the label, in the note's own plane: facing the eye)
    if (sk) {
      g.fillStyle = 'rgba(20,20,24,0.55)';
      g.fillRect(100, 0, 120, 116);
      g.strokeStyle = col;
      g.lineWidth = 3;
      g.lineCap = g.lineJoin = 'round';
      for (const st of sk.strokes) {
        g.beginPath();
        st.forEach(([u, v], i) => g[i ? 'lineTo' : 'moveTo'](160 + u * 56, 58 - v * 56));
        g.stroke();
      }
    }
    g.fillStyle = 'rgba(18,18,22,0.85)';
    g.strokeStyle = col;
    g.lineWidth = 3;
    roundRect(g, 4, top + 4, W - 8, 40, 10);
    g.fill();
    g.stroke();
    // (the pin's foot: a point under the label)
    g.beginPath();
    g.moveTo(W / 2 - 8, top + 44);
    g.lineTo(W / 2, H);
    g.lineTo(W / 2 + 8, top + 44);
    g.fillStyle = col;
    g.fill();
    g.fillStyle = '#fff';
    g.font = '22px system-ui, sans-serif';
    g.textBaseline = 'middle';
    g.fillText(`${n.author === 'assistant' ? '🤖' : ''}${noteLabel(n, 22)}`, 14, top + 25, W - 28);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const s = new THREE.Sprite(m);
  s.center.set(0.5, 0);
  s.renderOrder = 999;
  // (sized by the label's line: 56 px of it the pin's height, the sketch over it in proportion)
  s.userData.aspect = W / 56;
  s.userData.tall = H / 56;
  return s;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** The sketch pad: a few strokes drawn with the mouse, kept as u, v in -1 … 1 (editor/annotations.js). */
function sketchPad(sketch) {
  const S = 200;
  const strokes = (sketch?.strokes ?? []).map((st) => st.map((p) => [...p]));
  const canvas = el('canvas', { class: 'sketch', width: S, height: S, hidden: !strokes.length });
  const g = canvas.getContext?.('2d');
  const draw = () => {
    if (!g) return;
    g.clearRect(0, 0, S, S);
    g.strokeStyle = '#ffc040';
    g.lineWidth = 3;
    g.lineCap = g.lineJoin = 'round';
    for (const st of strokes) {
      g.beginPath();
      st.forEach(([u, v], i) => g[i ? 'lineTo' : 'moveTo'](((u + 1) / 2) * S, ((1 - v) / 2) * S));
      g.stroke();
    }
  };
  let cur = null;
  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    return [r2(((e.clientX - r.left) / r.width) * 2 - 1), r2(1 - ((e.clientY - r.top) / r.height) * 2)];
  };
  canvas.addEventListener?.('pointerdown', (e) => {
    cur = [at(e)];
    strokes.push(cur);
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener?.('pointermove', (e) => {
    if (!cur) return;
    cur.push(at(e));
    draw();
  });
  canvas.addEventListener?.('pointerup', () => (cur = null));
  draw();
  const toggle = el('button', { title: 'Draw a sketch with the note (a few strokes)', onclick: () => (canvas.hidden = !canvas.hidden) }, '✎ Sketch');
  const clear = el('button', { title: 'Clear the sketch', onclick: () => ((strokes.length = 0), draw()) }, 'Clear');
  return { canvas, toggle, clear, sketch: () => normalizeSketch({ strokes, size: 1.5 }) };
}
