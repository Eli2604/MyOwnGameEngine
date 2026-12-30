/**
 * The Rig's rigged parts (PLAN3 DA): a vehicle (car, SUV, van, tank, helicopter, boat, jet) or one
 * of the world's doors and gates (hinged, sliding, double, a barrier arm) on the stage, its moving
 * parts on their pivots (rig/rigParts.js RIGS: the mesh's own doors, bonnet and tailgate where it
 * has them, panels where it does not), and its clips played on the Rig's one transport: each part's
 * open and close, and the two-actor clips (a person and the part together: getting in and out,
 * up a tank and down its hatch, over a boat's side, into a helicopter) with the person drawn as
 * the Rig's figure playing his clips.
 *
 * The pane (ui): the kind; each part with its value (within its limits, keyed at the time shown when
 * a clip is on the bar), its limits (edited: kept), pivot and axis; the clips; for a two-actor clip
 * the person's line (in, up, turn) keyed the same way; the keys at the time shown deleted; Save and
 * Revert (rig/rigParts.js's library, in the browser); the Soundtrack panel (editor/soundtrackPanel.js)
 * on the clip shown. The transport (rig/clipTransport.js) plays it: trState, pause, play, step, seek.
 */
import * as THREE from 'three';
import { RIGS, RIG_PART_KINDS, partDef, partTransform, clampPart, openness, partValue, clipsOf, partClip, samplePartClip, anchors, personAt, DEFAULT_SEAT, trackPart, setTrackKey, deleteTrackKey, keyTimes, normalizePartClip, partLibrary, savePartLibrary, loadPartLibrary, builtinPartClips, isPartClipEdited } from './rigParts.js';
import { fireCues } from '../audio/cues.js';
import { mountSoundtrack } from '../editor/soundtrackPanel.js';
import { buildCarMesh, buildBoatMesh, buildJet, disposeTree } from './vehicleMeshes.js';
import { buildSuvMesh } from './suvMesh.js';
import { buildTankMesh } from './tankMesh.js';
import { buildHeliMesh } from '../render/heliMesh.js';
import { mk } from '../ui/dom.js';
import { mat } from '../render/materials.js';

const R2D = 180 / Math.PI;
const shadow = (m) => ((m.castShadow = m.receiveShadow = true), m);
const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** A van: a cab and a box behind it, glass, wheels (the parts are panels over it). */
function buildVan() {
  const group = new THREE.Group();
  const white = mat('carPaint', { color: 0xe8e8e4, rough: 0.45 });
  const dark = mat('rubber', { color: 0x1b1c1e, rough: 0.8 });
  const glass = mat('glass', { color: 0x23323c, rough: 0.08, opacity: 0.6 });
  const box = (sx, sy, sz, x, y, z, m = white) => {
    const b = shadow(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m));
    b.position.set(x, y, z);
    group.add(b);
    return b;
  };
  box(4.3, 1.95, 2.0, -0.45, 1.33, 0); // the box
  box(1.0, 1.15, 1.98, 2.2, 0.95, 0); // the nose
  box(0.05, 0.75, 1.8, 2.0, 1.75, 0, glass).rotation.z = -0.35; // the windscreen
  box(5.25, 0.18, 2.02, 0, 0.42, 0, dark); // the sill and bumpers
  for (const [x, s] of [[1.7, -1], [1.7, 1], [-1.7, -1], [-1.7, 1]]) {
    const w = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 20).rotateX(Math.PI / 2), dark));
    w.position.set(x, 0.36, s * 0.92);
    group.add(w);
  }
  return { group, dims: [5.2, 2.3, 2.0], paint: white, dispose: () => disposeTree(group) };
}
/** A doorway or a gate's posts (the leaf or arm is a part). */
function buildFrame(k) {
  const group = new THREE.Group();
  const wall = mat('plaster', { color: 0xb9ad98 });
  const wood = mat('wood', { color: 0x6b4a2c, rough: 0.7 });
  const box = (sx, sy, sz, x, y, z, m = wall) => {
    const b = shadow(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m));
    b.position.set(x, y, z);
    group.add(b);
  };
  const W = RIGS[k].dims[0];
  if (k === 'gate') {
    box(0.3, 1.2, 0.3, -2.25, 0.6, 0, mat('paint', { color: 0x3c4146, rough: 0.6, wear: 0.2 }));
    box(0.12, 0.9, 0.12, 2.1, 0.45, 0, mat('paint', { color: 0x3c4146, rough: 0.6, wear: 0.2 }));
  } else {
    // a wall either side and over the opening, the frame's jambs and head
    box(1.6, 2.6, 0.24, -W / 2 - 0.8 - 0.06, 1.3, -0.1);
    box(1.6, 2.6, 0.24, W / 2 + 0.8 + 0.06, 1.3, -0.1);
    box(W + 0.12, 0.5, 0.24, 0, 2.35, -0.1);
    box(0.06, 2.1, 0.2, -W / 2 - 0.03, 1.05, -0.08, wood);
    box(0.06, 2.1, 0.2, W / 2 + 0.03, 1.05, -0.08, wood);
  }
  return { group, dims: RIGS[k].dims, dispose: () => disposeTree(group) };
}
/** A part's panel where the mesh has none: a slab (a door, a lid), a disc (a hatch), a ladder, a striped arm. */
function panelFor(k, id, P, paint) {
  const g = new THREE.Group();
  const m = paint ?? mat('paint', { color: 0x8a8f94, rough: 0.5, wear: 0.15 });
  const [sx, sy, sz] = P.size ?? [0.5, 0.05, 0.5];
  let mesh;
  if (P.ladder) {
    const steel = mat('steel', { color: 0xc8ccd0, rough: 0.25 });
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, sy, 8), steel);
      r.position.set(0, 0, (s * sz) / 2);
      g.add(r);
    }
    for (let i = 0; i < 5; i++) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, sz, 8).rotateX(Math.PI / 2), steel);
      r.position.set(0, -sy / 2 + ((i + 0.5) * sy) / 5, 0);
      g.add(r);
    }
  } else if (P.round) {
    mesh = shadow(new THREE.Mesh(new THREE.CylinderGeometry(sx / 2, sx / 2, sy, 20), m));
    g.add(mesh);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(sx / 2 - 0.02, 0.018, 6, 20).rotateX(Math.PI / 2), mat('rubber', { color: 0x2a2b27, rough: 0.8 }));
    ring.position.y = sy / 2;
    g.add(ring);
  } else if (k === 'gate') {
    mesh = shadow(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat('paint', { color: 0xf2f2f2, rough: 0.55 })));
    g.add(mesh);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(sx / 10, sy + 0.004, sz + 0.004), mat('paint', { color: 0xc8221c, rough: 0.55 }));
      s.position.x = -sx / 2 + sx / 10 + (i * sx) / 5;
      g.add(s);
    }
  } else {
    mesh = shadow(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m));
    g.add(mesh);
    if (RIGS[k].world) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), mat('brass', { color: 0xc9a24a, rough: 0.3 }));
      knob.position.set(sx > 0.5 ? (P.at[0] > 0 ? sx / 2 - 0.08 : -sx / 2 + 0.08) : 0, 0, sz / 2 + 0.03);
      g.add(knob);
    }
  }
  g.position.set(...(P.at ?? [0, 0, 0]));
  return g;
}

/** A rig kind's mesh: the vehicle's own, a van's, a doorway's or a gate's frame. */
function buildRigMesh(k) {
  return k === 'car' ? buildCarMesh({}) : k === 'suv' ? buildSuvMesh({}) : k === 'van' ? buildVan() : k === 'tank' ? buildTankMesh({}) : k === 'helicopter' ? buildHeliMesh({}) : k === 'boat' ? buildBoatMesh({}) : k === 'jet' ? buildJet({}) : buildFrame(k);
}
/**
 * A rig kind's mesh with its moving parts on their pivots, on its own (FEAT-456 WP-SKILLDOOR: the object a clip keeps, drawn
 * with it in the Rig's clip view: rig/clipObjectPreview.js): { group, dims, kind, pose(id, v), dispose() }; pose turns or
 * runs part id to value v (rad or m, within its limits) as the parts pane does.
 */
export function partsModel(k) {
  if (!RIGS[k]) return null;
  const self = { m: buildRigMesh(k) };
  self.dims = self.m.dims ?? RIGS[k].dims;
  const pivots = {};
  for (const id of Object.keys(RIGS[k].parts)) pivots[id] = PartsRig.prototype.rigPart.call(self, k, id);
  return {
    group: self.m.group, dims: self.dims, kind: k, pivots,
    pose(id, v) {
      const R = pivots[id];
      if (!R) return;
      const P = partDef(k, id);
      const T = partTransform(P, v);
      R.o.position.copy(R.base.pos);
      R.o.rotation.copy(R.base.rot);
      if (T.rot) R.o.rotation[P.axis] = R.base.rot[P.axis] + T.rot['xyz'.indexOf(P.axis)];
      else R.o.position[P.axis] = R.base.pos[P.axis] + T.pos['xyz'.indexOf(P.axis)];
      if (k === 'helicopter') self.m.group.updateMatrix();
    },
    dispose: () => self.m.dispose?.(),
  };
}

export class PartsRig {
  constructor({ scene, camera, controls, clock, makeFigure = () => null, toast = () => {}, storage = globalThis.localStorage }) {
    Object.assign(this, { scene, camera, controls, clock, makeFigure, toast, storage });
    this.holder = new THREE.Group();
    this.holder.visible = false;
    scene.add(this.holder);
    this.active = false;
    this.kind = null;
    this.m = null;
    this.pivots = {};
    this.manual = {};
    this.clipId = null;
    this.draft = null;
    this.dirty = false;
    this.lastT = 0;
    this.fig = null;
    this.figClip = null;
    loadPartLibrary(storage);
  }

  /* ---------------- on the stage ---------------- */
  setActive(on, kind = this.kind ?? 'car') {
    const was = this.active;
    this.active = !!on;
    this.holder.visible = this.active;
    if (!on) {
      this.clock.playing = false;
      // the stage as it was: its figures and props shown again, the camera back
      this.hidden?.forEach((o) => (o.visible = true));
      this.hidden = null;
      if (was && this.cam) {
        this.camera.position.copy(this.cam.p);
        this.controls.target.copy(this.cam.t);
      }
      return;
    }
    if (!was) {
      this.hidden = new Set();
      this.cam = { p: this.camera.position.clone(), t: this.controls.target.clone() };
    }
    this.hideRange();
    if (kind !== this.kind || !this.m) this.setKind(kind);
    this.frame();
  }
  frame() {
    const [L, H] = this.m?.dims ?? [4, 1.5];
    const d = Math.max(3.4, L * 1.25);
    this.camera.position.set(d * 0.75, H * 0.9 + 1.4, d * 1.05);
    this.controls.target.set(0, H * 0.45, 0);
    this.controls.update?.();
  }
  setKind(k) {
    if (!RIGS[k]) k = 'car';
    this.free();
    this.kind = k;
    const m = (this.m = buildRigMesh(k));
    this.holder.add(m.group);
    if (k === 'helicopter') m.group.updateMatrix();
    this.dims = m.dims ?? RIGS[k].dims;
    this.pivots = {};
    this.manual = {};
    for (const id of Object.keys(RIGS[k].parts)) this.pivots[id] = this.rigPart(k, id);
    // the boat floats at its waterline in the Rig too (on a flat stage: lifted to its keel)
    if (k === 'boat') m.group.position.y = 0.55;
    const first = clipsOf(k)[0];
    this.select(first?.id ?? null, false);
    this.ui?.rebuild();
  }
  /** A part's pivot: the mesh's own part where it has one, else a pivot with a panel at the rig's place (fitted to the mesh's size). */
  rigPart(k, id) {
    const P = partDef(k, id), m = this.m;
    const [node, name] = (P.node ?? '').split(':');
    let o = null, base = null;
    if (node === 'car' && (name === 'doorFL' || name === 'doorFR')) o = m.doors?.[name === 'doorFL' ? 0 : 1];
    else if (node === 'suv') o = m.parts?.[name];
    else if (node === 'heli') o = m.doors?.[name];
    // (the jet's canopy on its hinge at its back edge: a pivot of its 📦 object's file, FEAT-200)
    else if (node === 'jet') o = m.model?.nodes.get(name) ?? null;
    if (o) {
      base = { pos: o.position.clone(), rot: o.rotation.clone() };
      return { o, base, P, own: true };
    }
    // a panel on a pivot at the rig's place, scaled to the mesh's length and width
    const D = RIGS[k].dims, d = this.dims;
    const piv = new THREE.Group();
    const p = P.pivot.slice();
    if (!RIGS[k].world) {
      p[0] *= d[0] / D[0];
      p[2] *= d[2] / D[2];
    }
    // (a tank's hatches on its turret's roof, the driver's on the hull: where its mesh has them)
    if (k === 'tank') {
      const bb = new THREE.Box3().setFromObject(id === 'hatchDriver' ? m.body : m.turret ?? m.body);
      p[1] = bb.max.y + 0.02;
    }
    piv.position.set(...p);
    piv.add(panelFor(k, id, P, k === 'van' || k === 'car' ? m.paint : k === 'tank' ? m.paint : null));
    (m.body ?? m.group).add(piv);
    base = { pos: piv.position.clone(), rot: piv.rotation.clone() };
    return { o: piv, base, P, own: false };
  }
  free() {
    this.m?.dispose?.();
    if (this.m) this.holder.remove(this.m.group);
    this.m = null;
  }
  /** A part posed at value v (within its limits). */
  pose(id, v) {
    const R = this.pivots[id];
    if (!R) return;
    const P = partDef(this.kind, id);
    const T = partTransform(P, v);
    R.o.position.copy(R.base.pos);
    R.o.rotation.copy(R.base.rot);
    if (T.rot) R.o.rotation[P.axis] = R.base.rot[P.axis] + T.rot['xyz'.indexOf(P.axis)];
    else R.o.position[P.axis] = R.base.pos[P.axis] + T.pos['xyz'.indexOf(P.axis)];
    R.v = clampPart(P, v);
    if (this.kind === 'helicopter') this.m.group.updateMatrix();
  }
  /** What each part is at now. */
  values() {
    return Object.fromEntries(Object.entries(this.pivots).map(([id, R]) => [id, R.v ?? partDef(this.kind, id).closed]));
  }

  /* ---------------- the clip shown ---------------- */
  get clip() {
    return this.draft;
  }
  select(id, play = true) {
    this.clipId = id;
    const c = id ? partClip(id) : null;
    this.draft = c ? JSON.parse(JSON.stringify(c)) : null;
    this.dirty = false;
    this.clock.t = 0;
    this.lastT = -1;
    this.clock.playing = !!(play && c);
    this.ui?.refreshClip();
    this.apply(0, true);
  }
  seat() {
    return DEFAULT_SEAT[this.kind] ?? [0, 0, -1];
  }
  T() {
    return this.draft?.length ?? 1;
  }
  /** The clip at time t on the stage: its parts, the person. */
  apply(t, fire = false) {
    for (const [id, v] of Object.entries(this.manual)) this.pose(id, v);
    const c = this.draft;
    if (!c) {
      for (const id of Object.keys(this.pivots)) if (!(id in this.manual)) this.pose(id, partDef(this.kind, id).closed);
      this.showPerson(null);
      return null;
    }
    const S = samplePartClip(c, t, this.seat());
    for (const [id, v] of Object.entries(S.parts)) this.pose(id, v);
    for (const id of Object.keys(this.pivots)) if (!(id in S.parts) && !(id in this.manual)) this.pose(id, partDef(this.kind, id).closed);
    this.showPerson(S);
    if (fire) this.lastT = t;
    return S;
  }
  showPerson(S) {
    if (!S?.person) {
      if (this.fig) this.fig.group.visible = false;
      return;
    }
    this.fig ??= this.makeFigure();
    const f = this.fig;
    if (!f) return;
    if (f.group.parent !== this.holder) this.holder.add(f.group);
    f.group.visible = true;
    const A = anchors(this.kind, this.seat(), { dims: this.dims });
    const P = personAt(A, S.person.w, S.person.up, S.person.turn);
    f.group.position.set(P.p[0], P.p[1] + (this.kind === 'boat' ? 0.55 : 0), P.p[2]);
    // (a man's yaw: his front (sin yaw, cos yaw); his front here (cos h, sin h) in x, z)
    f.group.rotation.set(0, Math.atan2(Math.cos(P.h), Math.sin(P.h)), 0);
    if (S.pose) {
      if (this.figClip !== S.pose.clip) {
        f.play(S.pose.clip, { fade: 0, restart: true, force: true });
        this.figClip = S.pose.clip;
      }
      f.setPhase(S.pose.u);
    }
    f.update(1 / 60);
  }
  /** The rest of the stage hidden while it is shown (its figures, props; not the ground or the lights). */
  hideRange() {
    if (!this.hidden) return;
    for (const o of this.scene.children) {
      const ground = o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.geometry.parameters?.width >= 100;
      if (o === this.holder || o.isLight || ground || !(o.visible || this.hidden.has(o))) continue;
      o.visible = false;
      this.hidden.add(o);
    }
  }
  /** Each frame: the clock on (playing), the clip applied, its cues heard as it passes them. */
  update(dt) {
    if (!this.active) return;
    this.hideRange();
    const c = this.draft;
    if (c && this.clock.playing) {
      const t0 = this.clock.t;
      this.clock.advance(dt, c.length, false);
      let t = this.clock.shown(c.length, false);
      if (t >= c.length - 1e-6 && !this.clock.loop) this.clock.playing = false;
      if (this.clock.loop && t < t0) fireCues(c, t0, c.length, { loops: false });
      fireCues(c, t < t0 ? -1 : this.lastT < 0 ? -1 : t0, t, { loops: false });
      this.lastT = t;
      this.apply(t);
    } else if (c) this.apply(this.clock.shown(c.length, false));
    else this.apply(0);
    this.ui?.tick();
  }
  trState() {
    const c = this.draft;
    if (!c) return { only: 'skeleton', label: `${RIGS[this.kind]?.label ?? 'Parts'}: pick a clip (the pane on the right)` };
    return { id: c.id, label: c.label, T: c.length, loops: false, builtin: !!builtinPartClips()[c.id], overridden: isPartClipEdited(c.id), edited: this.dirty, canUndo: false, canRedo: false };
  }
  pause() {
    this.clock.playing = false;
  }
  play() {
    const c = this.draft;
    if (!c) return;
    if (this.clock.t >= c.length - 1e-3) {
      this.clock.t = 0;
      this.lastT = -1;
    }
    this.clock.playing = true;
  }
  step(k) {
    if (!this.draft) return;
    this.clock.playing = false;
    this.clock.step(k, this.draft.length, false);
  }
  seek(u) {
    if (!this.draft) return;
    this.clock.playing = false;
    this.clock.seek(u, this.draft.length);
  }
  now() {
    return this.draft ? this.clock.shown(this.draft.length, false) : 0;
  }

  /* ---------------- editing ---------------- */
  edited() {
    this.dirty = true;
    this.ui?.refreshClip();
  }
  /** The track that moves part id in the clip shown ('@door' when it is the seat's door). */
  trackOf(id) {
    const c = this.draft;
    if (!c) return null;
    return Object.keys(c.parts).find((k) => trackPart(c.kind, k, this.seat()) === id) ?? id;
  }
  /** Part id set to v: keyed at the time shown on the clip shown (paused there), else posed by hand. */
  setPart(id, v) {
    const P = partDef(this.kind, id);
    v = clampPart(P, v);
    if (!this.draft) {
      this.manual[id] = v;
      this.pose(id, v);
      return v;
    }
    this.clock.playing = false;
    const k = this.trackOf(id);
    setTrackKey((this.draft.parts[k] ??= []), +this.now().toFixed(3), openness(P, v));
    this.edited();
    return v;
  }
  /** The person's line (w: in, up, turn) keyed at the time shown. */
  setPerson(ch, v) {
    if (!this.draft?.person) return;
    this.clock.playing = false;
    setTrackKey(this.draft.person[ch], +this.now().toFixed(3), v);
    this.edited();
  }
  /** His figure clip from the time shown. */
  setPose(name) {
    if (!this.draft) return;
    const t = +this.now().toFixed(3);
    const P = this.draft.poses;
    const i = P.findIndex((p) => Math.abs(p[0] - t) < 1e-3);
    if (i >= 0) P[i][1] = name;
    else {
      P.push([t, name]);
      P.sort((a, b) => a[0] - b[0]);
    }
    this.figClip = null;
    this.edited();
  }
  /** Every key at the time shown taken out. */
  deleteKeysHere() {
    const c = this.draft;
    if (!c) return 0;
    const t = this.now();
    let n = 0;
    for (const K of [...Object.values(c.parts), ...Object.values(c.person ?? {})]) {
      const l = K.length;
      deleteTrackKey(K, +t.toFixed(3));
      n += l - K.length;
    }
    if (n) this.edited();
    return n;
  }
  save() {
    if (!this.draft) return 'No clip';
    const L = partLibrary();
    L.clips[this.draft.id] = normalizePartClip(this.draft);
    const ok = savePartLibrary(L, this.storage);
    this.dirty = false;
    this.ui?.refreshClip();
    return ok ? `Saved: ${this.draft.label} (played this way wherever it is: the AI and you getting in and out, the doors)` : '⚠ the browser would not keep it';
  }
  revert() {
    if (!this.clipId) return '';
    const L = partLibrary();
    delete L.clips[this.clipId];
    savePartLibrary(L, this.storage);
    this.select(this.clipId, false);
    return `${partClip(this.clipId)?.label ?? this.clipId}: as made`;
  }
  /** A part's limits edited (kept in the library: rig/rigParts.js partDef). */
  setLimits(id, min, max) {
    const L = partLibrary();
    ((L.limits[this.kind] ??= {})[id] = [+min, +max]);
    savePartLibrary(L, this.storage);
    this.pivots[id].P = partDef(this.kind, id);
    this.ui?.rebuild();
  }

  /* ---------------- the pane ---------------- */
  /** The pane's contents in el (rig/stage.js's section[data-pane="parts"]); preview(cue, clip): heard now. */
  mountUI(el, { preview = () => {}, $ = null } = {}) {
    const self = this;
    const btn = (label, title, fn, id) => {
      const b = mk('button', '', label);
      b.type = 'button';
      b.title = title;
      if (id) b.dataset.id = id;
      b.addEventListener('click', fn);
      return b;
    };
    el.replaceChildren();
    const kindSel = mk('select');
    kindSel.dataset.id = 'prKind';
    for (const k of RIG_PART_KINDS) {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = RIGS[k].label;
      kindSel.append(o);
    }
    kindSel.addEventListener('change', () => self.setKind(kindSel.value));
    const kindRow = mk('label', 'sl');
    kindRow.append(mk('span', '', 'Rig'), kindSel);
    const partsBox = mk('div', 'prParts');
    partsBox.dataset.id = 'prParts';
    const clipsBox = mk('div', 'grid prClips');
    clipsBox.dataset.id = 'prClips';
    const personBox = mk('div', 'prPerson');
    personBox.dataset.id = 'prPerson';
    const keysBox = mk('div', 'prKeys');
    keysBox.dataset.id = 'prKeys';
    const saveRow = mk('div', 'row');
    const status = mk('p', 'hint');
    status.dataset.id = 'prStatus';
    saveRow.append(
      btn('💾 Save clip', 'Keep this clip as edited (the world plays it: the AI and you getting in and out, the doors)', () => (status.textContent = self.save()), 'prSave'),
      btn('↺ Revert', 'Back to the clip as made', () => (status.textContent = self.revert()), 'prRevert'),
      btn('✕ Keys here', 'Take out every key at the time shown', () => (status.textContent = `${self.deleteKeysHere()} key(s) taken out at ${self.now().toFixed(2)} s`), 'prDelKeys'),
    );
    const stBox = mk('details', 'clipEdit');
    stBox.open = true;
    stBox.dataset.id = 'prSoundtrack';
    stBox.append(Object.assign(mk('summary', 'lab'), { textContent: '🔊 Soundtrack (sounds, music)' }));
    el.append(kindRow, mk('div', 'lab', 'Parts (pivot, axis, limits)'), partsBox, mk('div', 'lab', 'Clips (👥 a person and the part together)'), clipsBox, mk('div', 'lab', 'The person (a two-actor clip)'), personBox, keysBox, saveRow, status, stBox);
    const st = mountSoundtrack(stBox, { get: () => self.draft, changed: () => self.edited(), time: () => self.now(), length: () => self.T(), seek: (t) => self.seek(t / self.T()), preview });
    const sliders = {};
    function rebuild() {
      // (before a kind is on the stage: nothing yet; setKind builds it)
      if (!RIGS[self.kind]) return;
      kindSel.value = self.kind;
      partsBox.replaceChildren();
      for (const id of Object.keys(RIGS[self.kind].parts)) {
        const P = partDef(self.kind, id), deg = P.type === 'hinge';
        const row = mk('div', 'prPart');
        row.dataset.part = id;
        const lab = mk('label', 'sl');
        const r = mk('input');
        Object.assign(r, { type: 'range', min: String(deg ? P.min * R2D : P.min), max: String(deg ? P.max * R2D : P.max), step: deg ? '1' : '0.01' });
        r.dataset.id = 'prPart_' + id;
        const out = mk('output');
        r.addEventListener('input', () => {
          const v = self.setPart(id, deg ? +r.value / R2D : +r.value);
          out.textContent = deg ? `${Math.round(v * R2D)}°` : `${v.toFixed(2)} m`;
        });
        lab.append(mk('span', '', P.label), r, out);
        const lim = mk('div', 'prLim');
        const lo = mk('input'), hi = mk('input');
        for (const [i, v] of [[lo, P.min], [hi, P.max]]) {
          Object.assign(i, { type: 'number', step: deg ? '1' : '0.01', value: String(deg ? Math.round(v * R2D) : +v.toFixed(2)) });
          i.addEventListener('change', () => self.setLimits(id, deg ? +lo.value / R2D : +lo.value, deg ? +hi.value / R2D : +hi.value));
        }
        lo.dataset.id = 'prMin_' + id;
        hi.dataset.id = 'prMax_' + id;
        lim.append(mk('span', 'hint', `${P.type} · axis ${P.axis} · pivot ${P.pivot.map((x) => x.toFixed(2)).join(', ')} · limits`), lo, hi, mk('span', 'hint', deg ? '°' : 'm'));
        row.append(lab, lim);
        partsBox.append(row);
        sliders[id] = { r, out, deg };
      }
      clipsBox.replaceChildren(...clipsOf(self.kind).map((c) => {
        const b = btn(`${c.two ? '👥 ' : ''}${c.label.replace(/^[^:]+: /, '')}${isPartClipEdited(c.id) ? ' ●' : ''}`, `${c.id} · ${c.length.toFixed(2)} s${c.cues.length ? ` · ${c.cues.length} sound cue(s)` : ''}`, () => self.select(c.id, true));
        b.dataset.clip = c.id;
        return b;
      }));
      refreshClip();
    }
    const W = { w: ['In (0 outside … 1 in the seat)', 0, 1, 0.01], up: ['Up (m: a climb)', -1.5, 2.5, 0.01], turn: ['Turn (0 in, 1 along, 2 out)', 0, 2, 0.01] };
    const personIn = {};
    function refreshClip() {
      for (const b of clipsBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.clip === self.clipId));
      const c = self.draft;
      personBox.replaceChildren();
      for (const k of Object.keys(personIn)) delete personIn[k];
      if (c?.person) {
        for (const [ch, [label, min, max, step]] of Object.entries(W)) {
          const lab = mk('label', 'sl');
          const r = mk('input');
          Object.assign(r, { type: 'range', min: String(min), max: String(max), step: String(step) });
          r.dataset.id = 'prPerson_' + ch;
          const out = mk('output');
          r.addEventListener('input', () => {
            self.setPerson(ch, +r.value);
            out.textContent = (+r.value).toFixed(2);
          });
          lab.append(mk('span', '', label), r, out);
          personBox.append(lab);
          personIn[ch] = { r, out };
        }
        const pose = mk('input');
        pose.type = 'text';
        pose.placeholder = 'his clip from here (carEnter, crouch, boatSit…)';
        pose.dataset.id = 'prPose';
        pose.addEventListener('change', () => pose.value && self.setPose(pose.value.trim()));
        personBox.append(pose);
      } else personBox.append(mk('p', 'hint', c ? 'A part clip: the part alone.' : 'Pick a clip, or move a part by hand.'));
      keysBox.textContent = c ? `Keys: ${keyTimes(c).map((t) => t.toFixed(2)).join(' · ') || 'none'}${self.dirty ? ' · ● edited, not saved' : isPartClipEdited(c.id) ? ' · ● saved over the built-in' : ''}` : '';
      st.refresh();
    }
    function tick() {
      const S = self.draft ? samplePartClip(self.draft, self.now(), self.seat()) : null;
      for (const [id, s] of Object.entries(sliders)) {
        if (document.activeElement === s.r) continue;
        const v = self.pivots[id]?.v ?? 0;
        s.r.value = String(s.deg ? v * R2D : v);
        s.out.textContent = s.deg ? `${Math.round(v * R2D)}°` : `${v.toFixed(2)} m`;
      }
      if (S?.person) for (const [ch, s] of Object.entries(personIn)) if (document.activeElement !== s.r) (s.r.value = String(S.person[ch])), (s.out.textContent = S.person[ch].toFixed(2));
      st.tick();
    }
    this.ui = { rebuild, refreshClip, tick, st, el };
    rebuild();
    return this.ui;
  }
  dispose() {
    this.free();
    this.fig?.dispose?.();
    this.scene.remove(this.holder);
  }
}
/** (tests) a part's openness (0..1) by value (rig/rigParts.js). */
export { openness, partValue };
export const AXES = AX;
