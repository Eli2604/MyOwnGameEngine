/**
 * The Rig stage's solid objects picked, moved, taken off, and in the figures' way (WP-RIGFIX5, FEAT-445; the user: "the box
 * isn't an obstacle with it and can't be selected to be deleted, moved"). The objects: the force test's object (Hit it ›
 * Forces' crate, container, wall …: rig/rigBench.js forceObject) and the 📦 objects on the bench (Animations › Objects with
 * it: rig/benchPropsStage.js). Kept apart from rig/stage.js.
 *
 *  - **Picked** by a click on it (not a drag: the view's orbit keeps those): outlined by the stage's gizmo, a ✕ chip over it
 *    with its name. The click is its own (the men's click, a hit zone's, never sees it). A click on nothing lets it go.
 *  - **Moved** with the gizmo: the force test's object along the ground (rig/rigBench.js placeForceObject: it stays where it
 *    was put when its clip starts again); a bench object by the workbench's own ✥ (rig/benchPropsWire.js gizmo: keyed or
 *    put there, as its ✥ in the panel does).
 *  - **Taken off** by ✕ or the Delete key (Backspace too; not while typing): the force test stopped (its object goes with
 *    it, rig/rigWorkbenchPanel.js stopForces), a bench object off the bench (removeProp).
 *  - **In the way** (rig/stageObstacles.js, src/files/rules/rigObstacles.json): keepOut(man) before his figure is placed
 *    (his root out of what he cannot step onto, onto what he can; his feet's IK on its top: fig.groundProbe, the stage's
 *    figure marked near: fig.motionNear, while there is one), hands(man, dt) after his pose (a palm in or at a face laid on
 *    it: fig.handTouch, operator/handReach.js).
 *
 *   const O = stageObjects({ scene, camera, renderer, controls, host, bench, props, propsWire, panel })
 *       bench() the RigBench, props() the benchPropsStage, propsWire() rig/benchPropsWire.js's, panel() the workbench panel
 *   O.obstacles() → [{ c, h, yaw, id }]   O.pickAt(ndc) → what it picked or null   O.select(sel | null)   O.remove()
 *   O.keepOut(man)   O.hands(man, dt)   O.update()  (each frame: the gizmo and the chip kept on it)   O.selected
 */
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { probeOf, standOn, pushOut, handContact, OBSTACLE_RULES as R } from './stageObstacles.js';
import { palmPoint } from '../operator/handReach.js';

const SIDES = ['L', 'R'];

export function stageObjects({ scene, camera, renderer, controls = null, host = null, bench = () => null, props = () => null, propsWire = () => null, panel = () => null } = {}) {
  const ray = new THREE.Raycaster();
  const proxy = new THREE.Object3D();
  proxy.name = 'stageObject:handle';
  let gizmo = null, sel = null, down = null, frameKey = -1, list = [], probe = null, probeKey = '';
  const el = renderer?.domElement ?? null;

  /* ---------- what is on the stage ---------- */
  function propEntries() {
    const S = props();
    const out = [];
    for (const [id, h] of S?.holders ?? []) if (h.group?.visible && h.model) out.push({ id, h });
    return out;
  }
  const _b = new THREE.Box3(), _c = new THREE.Vector3(), _s = new THREE.Vector3();
  /** The obstacles now (each frame's once). */
  function obstacles() {
    const k = renderer?.info?.render?.frame ?? performance.now();
    if (k === frameKey) return list;
    frameKey = k;
    list = [];
    const F = bench()?.forceObstacle?.();
    if (F) list.push(F);
    for (const { id, h } of propEntries()) {
      // (held, or being carried by his hands: not in his way)
      if (h.pose?.held) continue;
      h.group.updateMatrixWorld(true);
      _b.setFromObject(h.model);
      if (_b.isEmpty()) continue;
      _b.getCenter(_c);
      _b.getSize(_s);
      list.push({ c: _c.toArray(), h: [_s.x / 2, _s.y / 2, _s.z / 2], yaw: 0, id: `prop:${id}` });
    }
    return list;
  }

  /* ---------- picked, moved, taken off ---------- */
  function makeGizmo() {
    const g = new TransformControls(camera, el);
    g.setSize(0.6);
    g.showY = false; // (on the ground)
    scene.add(g.getHelper());
    g.addEventListener('dragging-changed', (ev) => controls && (controls.enabled = !ev.value));
    g.addEventListener('objectChange', () => sel?.kind === 'force' && bench()?.placeForceObject?.(proxy.position));
    return g;
  }
  let chip = null;
  function makeChip() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('div');
    c.dataset.id = 'stageObjectChip';
    c.style.cssText = 'position:absolute;z-index:25;display:none;gap:6px;align-items:center;transform:translate(-50%,-100%);background:rgba(20,24,30,.85);color:#eee;border:1px solid #556;border-radius:6px;padding:2px 6px;font:12px system-ui;pointer-events:auto';
    const name = document.createElement('span');
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '✕';
    x.title = 'Take it off the stage (Delete)';
    x.dataset.id = 'stageObjectRemove';
    x.addEventListener('click', (e) => (e.stopPropagation(), remove()));
    c.append(name, x);
    c.nameEl = name;
    (host ?? el?.parentElement)?.append?.(c);
    return c;
  }
  function select(s) {
    if (sel?.kind === 'prop') propsWire()?.off?.();
    gizmo?.detach();
    sel = s ?? null;
    if (!sel) return chipShow(false), null;
    if (sel.kind === 'force') {
      const B = bench()?.forceObject?.();
      if (!B) return (sel = null), chipShow(false), null;
      if (!proxy.parent) scene.add(proxy);
      proxy.position.copy(B.position);
      proxy.updateMatrixWorld(true);
      gizmo ??= makeGizmo();
      gizmo.setMode('translate');
      gizmo.attach(proxy);
    } else propsWire()?.gizmo?.(sel.id, 'move');
    chipShow(true);
    return sel;
  }
  function remove() {
    const s = sel;
    if (!s) return false;
    select(null);
    if (s.kind === 'force') panel()?.stopForces?.();
    else panel()?.removeProp?.(s.id);
    return true;
  }
  /** What a ray from the camera through ndc ([x, y], −1..1) hits first of the stage's objects, or null. */
  function pickAt(ndc) {
    ray.setFromCamera(new THREE.Vector2(ndc[0], ndc[1]), camera);
    let best = null;
    const B = bench()?.forceObject?.();
    if (B) {
      const h = ray.intersectObject(B, false)[0];
      if (h) best = { d: h.distance, s: { kind: 'force', id: 'forceObject', label: B.userData.test ?? 'test object' } };
    }
    for (const { id, h } of propEntries()) {
      const x = ray.intersectObject(h.model, true)[0];
      if (x && (!best || x.distance < best.d)) best = { d: x.distance, s: { kind: 'prop', id, label: id } };
    }
    return best?.s ?? null;
  }
  const typing = () => /INPUT|TEXTAREA|SELECT/.test(globalThis.document?.activeElement?.tagName ?? '');
  if (el?.addEventListener) {
    el.addEventListener('pointerdown', (e) => (down = e.button === 0 ? [e.clientX, e.clientY] : null), true);
    // (capture: before the men's click and the hit zones' on the same canvas; a pick is its own)
    el.addEventListener('pointerup', (e) => {
      if (!down || gizmo?.dragging || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      down = null;
      const r = el.getBoundingClientRect();
      const s = pickAt([((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]);
      if (s) {
        if (!(sel && sel.kind === s.kind && sel.id === s.id)) select(s);
        e.stopImmediatePropagation();
      } else if (sel && !gizmo?.axis) select(null);
    }, true);
  }
  globalThis.addEventListener?.('keydown', (e) => {
    if (!sel || typing() || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
    e.preventDefault?.();
    remove();
  });
  function chipShow(on) {
    chip ??= makeChip();
    if (!chip) return;
    chip.style.display = on ? 'flex' : 'none';
    if (on) chip.nameEl.textContent = sel.kind === 'force' ? `Test object: ${sel.label}` : `📦 ${sel.label}`;
  }
  const _p = new THREE.Vector3();
  /** Each frame: what is picked still there (else let go), the gizmo's handle on it, the chip over it. */
  function update() {
    if (!sel) return;
    let top = null;
    if (sel.kind === 'force') {
      const B = bench()?.forceObject?.();
      if (!B) return void select(null);
      if (!gizmo?.dragging) (proxy.position.copy(B.position), proxy.updateMatrixWorld(true));
      top = _p.copy(B.position).add(new THREE.Vector3(0, (B.userData.size?.[1] ?? 0) / 2 + R.chipUp, 0));
    } else {
      const E = propEntries().find((x) => x.id === sel.id);
      if (!E) return void select(null);
      _b.setFromObject(E.h.model);
      _b.getCenter(_c);
      top = _p.set(_c.x, _b.max.y + R.chipUp, _c.z);
    }
    if (!chip || !el) return;
    top.project(camera);
    const r = el.getBoundingClientRect(), pr = (chip.parentElement ?? el).getBoundingClientRect?.() ?? r;
    chip.style.left = `${r.left - pr.left + ((top.x + 1) / 2) * r.width}px`;
    chip.style.top = `${r.top - pr.top + ((1 - top.y) / 2) * r.height}px`;
    chip.style.visibility = top.z < 1 ? 'visible' : 'hidden';
  }

  /* ---------- in the figures' way ---------- */
  /** Before his figure is placed: his root out of what he cannot step onto, onto what he can; his feet's IK on it. */
  function keepOut(man) {
    const f = man?.fig, d = man?.d;
    if (!f || !d) return;
    const L = obstacles();
    if (!L.length) {
      if (f.stageObst) {
        f.groundProbe = f.stageObst.probe ?? null;
        f.motionNear = f.stageObst.near;
        f.stageObst = null;
      }
      return;
    }
    f.stageObst ??= { probe: f.groundProbe ?? null, near: f.motionNear, touch: { L: 0, R: 0 } };
    const foot = d.p[1] ?? 0;
    const [x, z] = pushOut(L, d.p[0], d.p[2], 0);
    d.p[0] = x;
    d.p[2] = z;
    if (!man.pk) d.p[1] = standOn(L, x, z, 0);
    else d.p[1] = Math.max(foot, 0);
    const key = L.map((o) => `${o.c.map((v) => v.toFixed(3))}|${o.h}|${o.yaw.toFixed(3)}`).join(';');
    if (key !== probeKey) (probeKey = key), (probe = probeOf(L));
    f.groundProbe = probe;
    // (his feet and hands fitted at the stage's close range: operator/groundIK.js, handReach.js read it)
    f.motionNear = true;
  }
  /** After his pose: a palm in a box, or at one of its faces, laid on that face (held hold s after it was last near). */
  const _pp = new THREE.Vector3();
  function hands(man, dt = 0) {
    const f = man?.fig;
    if (!f?.stageObst || !f.bones?.handL) return;
    const L = obstacles();
    const T = (f.handTouch ??= {});
    for (const s of SIDES) {
      palmPoint(f, s, _pp);
      const c = handContact(L, _pp.toArray());
      const H = f.stageObst.touch;
      if (c) (T[s] = { p: c.p, n: c.n, kind: c.kind, stage: true }), (H[s] = R.hold);
      else if (T[s]?.stage && (H[s] -= dt) <= 0) delete T[s];
    }
  }
  return {
    obstacles,
    pickAt,
    select,
    remove,
    update,
    keepOut,
    hands,
    get selected() {
      return sel;
    },
  };
}
