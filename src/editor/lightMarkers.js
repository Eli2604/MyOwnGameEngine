/**
 * The scene's lights seen and handled in Edit world (WP-LIGHTUX, FEAT-452). A light (library/models/light.json)
 * has no voxels, so a click in the view never landed on it: every light of the world (world.lights:
 * the scene's lights, a flood light's lamps) is drawn as an icon (editor/lightIcons.js), a bulb for
 * omni, a spotlight with its cone and aim line for directional.
 *
 *  - Click an icon: its object is selected (Properties: its settings; the gizmo at its foot moves it).
 *  - A selected directional light shows two handles: drag the aim handle (the aim line's end) and the
 *    light aims at the pointer (on what is under it, else in the plane through the handle facing the
 *    view); drag the rim handle and the cone takes the angle to the pointer. Its pan, tilt and cone
 *    are written as you drag (the drawn light follows live), kept as one undo step when let go.
 *  - The icons keep their size on screen (models/lightAim.js iconScale); they are hidden outside Edit
 *    world (Play) and while a film plays or is recorded (editor/cinemaPanel.js director).
 *  - Properties' changes to a light show live (live(): its world light patched, no rebuild until let go).
 *
 * Cameras keep their own drawn pick (editor/cinemaPanel.js); a cable is picked through its drawn line.
 */
import * as THREE from 'three';
import { fileModel } from '../models/fileModel.js';
// (a light: its model file, library/models/light.json; FEAT-200 WP-MODELFILES4B)
const LIGHT = fileModel('light');
import { rotationMatrix } from '../models/composite.js';
import { aimAt, coneAt, iconScale, toWorldDir } from '../models/lightAim.js';
import { LightIcon, rayPlane } from './lightIcons.js';

/** A light of the world as its icon draws it: { owner, p, dir, cone (° across), kind, colour, editable (a library/models/light.json light) }. */
export function iconOf(L, node) {
  const editable = node?.type === 'light';
  const coneDeg = editable && Number.isFinite(+node.params?.cone) ? +node.params.cone : (((L.cone ?? 0.45) * 2 * 180) / Math.PI);
  return { owner: L.owner, p: L.p, dir: L.dir, cone: coneDeg, kind: L.kind === 'directional' ? 'directional' : 'omni', colour: L.colour, editable };
}

export class LightMarkers {
  constructor(ed) {
    this.ed = ed;
    const v = (this.view = ed.ctx.view);
    this.group = new THREE.Group();
    this.group.name = 'light icons';
    this.group.visible = false;
    v.root.add(this.group);
    this.icons = [];
    this.world = null;
    this.drag = null;
    this.raf = 0;
    const cv = v.renderer?.domElement;
    // (a press on a handle: its drag, before the orbit and the gizmo see it)
    cv?.addEventListener?.('pointerdown', (e) => this.handleDown(e), true);
  }

  get visible() {
    const ed = this.ed;
    return ed.mode === 'edit' && !ed.cinema?.director?.active;
  }

  /** The world's lights with their scene node. */
  lights() {
    const w = this.ed.ctx.sim?.world;
    const entries = this.ed.entries?.() ?? [];
    return (w?.lights ?? []).filter((L) => L?.p).map((L) => ({ L, node: entries[L.owner]?.node ?? null }));
  }

  /** The camera's place in the root's frame (the icons' distance). */
  cameraAt() {
    const v = this.view;
    return v.camera ? v.root.worldToLocal(v.camera.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3();
  }

  /** Draw every light's icon again (the world rebuilt, a light selected or changed). */
  draw() {
    const w = this.ed.ctx.sim?.world ?? null;
    this.world = w;
    const list = this.lights();
    while (this.icons.length > list.length) this.icons.pop().dispose();
    while (this.icons.length < list.length) {
      const I = new LightIcon();
      this.group.add(I.group);
      this.icons.push(I);
    }
    const cam = this.cameraAt();
    const sel = this.ed.sel;
    list.forEach(({ L, node }, k) => {
      const I = this.icons[k];
      const it = iconOf(L, node);
      I.item = it;
      const origin = w?.origins?.[L.owner];
      I.update({
        ...it,
        scale: iconScale(cam.distanceTo(new THREE.Vector3(...L.p))),
        selected: sel === L.owner,
        foot: it.editable && origin ? origin : null,
        handles: it.editable && sel === L.owner,
      });
    });
    this.group.visible = this.visible;
    this.loop();
  }

  /** While shown: the icons keep their size as the camera moves; a world built again is drawn again. */
  loop() {
    if (this.raf || typeof requestAnimationFrame !== 'function') return;
    const step = () => {
      this.raf = 0;
      if (!this.visible) return void (this.group.visible = false);
      if (this.ed.ctx.sim?.world !== this.world) return this.draw();
      const cam = this.cameraAt();
      for (const I of this.icons) {
        const s = I.state;
        if (!s?.p || this.drag) continue;
        const scale = iconScale(cam.distanceTo(new THREE.Vector3(...s.p)));
        if (Math.abs(scale - s.scale) > s.scale * 0.03) I.update({ ...I.item, scale, selected: this.ed.sel === I.item.owner, foot: I.item.editable ? this.world?.origins?.[I.item.owner] : null, handles: I.item.editable && this.ed.sel === I.item.owner });
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  setMode() {
    this.group.visible = this.visible;
    if (this.group.visible) this.draw();
  }

  /** The ray under the pointer in the root's frame: { origin, dir }. */
  rayAt(e) {
    const v = this.view;
    const r = v.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    v.raycaster.setFromCamera(ndc, v.camera);
    const o = v.root.worldToLocal(v.raycaster.ray.origin.clone());
    const d = v.root.worldToLocal(v.raycaster.ray.origin.clone().add(v.raycaster.ray.direction)).sub(o).normalize();
    return { origin: [o.x, o.y, o.z], dir: [d.x, d.y, d.z] };
  }

  /** What the pointer is over: { icon, handle } (handle: 'aim' | 'cone' | null), or null. */
  hitAt(e) {
    if (!this.group.visible || !this.icons.length) return null;
    this.rayAt(e);
    this.group.updateMatrixWorld(true);
    const hit = this.view.raycaster.intersectObjects(this.icons.flatMap((I) => I.pickables()), false)[0];
    if (!hit) return null;
    const icon = this.icons.find((I) => I.pickables().includes(hit.object));
    return icon ? { icon, handle: hit.object.userData.handle ?? null } : null;
  }

  /** A click in Edit world: on a light's icon, its object selected (true: taken). */
  click(e) {
    if (this.ed.mode !== 'edit') return false;
    const h = this.hitAt(e);
    if (!h || h.handle) return !!h;
    this.ed.select(h.icon.item.owner, true);
    this.ed.setHint(`💡 ${this.ed.node()?.params?.name ?? 'Light'}: drag the arrows to move it${h.icon.item.kind === 'directional' && h.icon.item.editable ? ', the orange ball to aim it, the diamond on the cone’s rim to widen or narrow its beam' : ''} · its settings in Properties`);
    return true;
  }

  /** The node, its world record's turn and its world light of the selected light. */
  selectedLight() {
    const ed = this.ed, i = ed.sel, node = ed.node();
    if (!node || node.type !== 'light') return null;
    const w = ed.ctx.sim?.world;
    const rec = w?.objectTree?.[i]?.rec ?? node;
    return { i, node, rec, R: rotationMatrix(rec.rotation, rec.tiltX, rec.tiltZ), L: (w?.lights ?? []).find((L) => L.owner === i) ?? null };
  }

  handleDown(e) {
    if (e.button !== 0 || this.ed.mode !== 'edit' || !this.group.visible) return;
    const h = this.hitAt(e);
    if (!h?.handle || h.icon.item.owner !== this.ed.sel) return;
    const S = this.selectedLight();
    if (!S?.L) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const v = this.view;
    this.drag = { handle: h.handle, icon: h.icon, ...S, controls: v.controls?.enabled };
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

  /** The point a handle is dragged to: aim on what is under the pointer (else the plane facing the view); the rim in the plane across the beam at its aim's end. */
  pointFor(e, D) {
    const ray = this.rayAt(e);
    const I = D.icon;
    if (D.handle === 'aim') {
      const hit = this.view.pick?.(e.clientX, e.clientY);
      if (hit?.point) return hit.point.slice();
      const c = this.cameraAt(), a = I.aimPoint;
      return rayPlane(ray, a, [c.x - a[0], c.y - a[1], c.z - a[2]]);
    }
    return rayPlane(ray, I.aimPoint, D.L.dir) ?? (() => {
      const c = this.cameraAt(), a = I.rimPoint;
      return rayPlane(ray, a, [c.x - a[0], c.y - a[1], c.z - a[2]]);
    })();
  }

  dragTo(e) {
    const D = this.drag;
    if (!D) return;
    const p = this.pointFor(e, D);
    if (!p) return;
    return this.applyHandle(D, p);
  }

  /** A handle moved to point p: the light's pan and tilt (aim) or its cone, written and shown live. */
  applyHandle(D, p) {
    const P = D.node.params;
    if (D.handle === 'aim') {
      const a = aimAt(D.L.p, p, D.R);
      if (!a) return null;
      P.pan = a.pan;
      P.tilt = a.tilt;
    } else {
      const c = coneAt(D.L.p, D.L.dir, p);
      if (c == null) return null;
      P.cone = c;
    }
    this.live(D.node, D.i);
    return { pan: P.pan, tilt: P.tilt, cone: P.cone };
  }

  endDrag() {
    const D = this.drag;
    this.drag = null;
    if (!D) return;
    // (one undo step; the world's light already patched, so no rebuild)
    this.ed.commitLight?.();
    this.ed.redrawProps?.();
    this.draw();
  }

  /**
   * A light's params changed (Properties, a handle): its world light (and the drawn one) patched at
   * once, without building the world again: colour, strength, reach, cone, shadow, aim and height.
   * Its kind changing needs the rebuild (another kind of light): Properties do it when let go.
   */
  live(node, i = this.ed.entries?.().findIndex((e) => e.node === node)) {
    if (node?.type !== 'light' || !(i >= 0)) return null;
    const w = this.ed.ctx.sim?.world;
    const built = LIGHT.build({ ...Object.fromEntries(Object.entries(LIGHT.params).map(([k, s]) => [k, s.value])), ...node.params }).light;
    const rec = w?.objectTree?.[i]?.rec ?? node;
    const R = rotationMatrix(rec.rotation, rec.tiltX, rec.tiltZ);
    const o = w?.origins?.[i];
    const patch = { colour: built.colour, intensity: built.intensity, range: built.range, cone: built.cone, castShadow: built.castShadow, when: built.when, dir: toWorldDir(built.dir, R) };
    if (o) patch.p = [o[0] + R[1] * built.p[1], o[1] + R[4] * built.p[1], o[2] + R[7] * built.p[1]];
    const seen = new Set();
    for (const L of [...(w?.lights ?? []), ...(this.view.sceneLights?.items ?? []).map((it) => it.L)])
      if (L && L.owner === i && !seen.has(L)) {
        seen.add(L);
        Object.assign(L, patch, { p: patch.p ?? L.p });
      }
    this.draw();
    return patch;
  }
}
