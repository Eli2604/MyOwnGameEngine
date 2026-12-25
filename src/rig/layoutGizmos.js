import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { layoutOf, layoutParts, layoutPoints, layoutBoxes, layoutSpaces, frameMatrix, readParts } from './rigLayout.js';
import { POINT_TYPES, seatSegments } from './rigLayoutEdit.js';
import NAV from '../files/rules/rigLayout.json' with { type: 'json' };

/**
 * A layout drawn over the model on the Rig's stage (PLAN3 HH, R3): its frames as axes, its points as an icon each (by
 * type; a seat as a person sitting there in its pose, FEAT-381: rig/rigLayoutEdit.js seatSegments), its boxes and spaces as wire boxes, its parts as their placed copies (the library objects' own models when
 * their files are read, a wire box until then). One is picked with a click; the gizmo (three's TransformControls,
 * the Rig's own) moves or turns it; Delete removes it. What changes is the workbench's (rig/rigWorkbenchPanel.js): it
 * is told (onMove, onDelete, onSelect) and draws the layout again.
 *
 *   const G = layoutGizmos({ scene, camera, dom, controls, onMove(ref, { at, rot }), onDelete(ref), onSelect(ref) })
 *   G.show(layout, ctx)  G.hide()  G.select(ref)  G.mode('translate' | 'rotate')  G.group  G.picks()
 *   ref: 'part:<id>', 'point:<name>', 'frame:<name>', 'box:<name>', 'space:<name>'
 */
const COLOURS = { frame: 0xffcc33, point: 0x33ddff, box: 0x88ff88, space: 0xff88cc, part: 0xffffff };

/** A canvas sprite with an icon (none without a DOM: a dot). */
function iconSprite(text, colour) {
  let map = null;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(20,24,30,0.75)';
    g.beginPath();
    g.arc(32, 32, 30, 0, Math.PI * 2);
    g.fill();
    g.font = '36px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 32, 35);
    map = new THREE.CanvasTexture(c);
  } catch {
    /* (no canvas) */
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: map ? 0xffffff : colour, depthTest: false, transparent: true }));
  s.scale.setScalar(0.35);
  s.renderOrder = 10;
  return s;
}
/** FEAT-381: a seat's person, seated in its pose (its limbs as see-through rods and balls, in the point's frame), with its icon over the head. */
function seatFigure(pose) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: NAV.seat.colour, transparent: true, opacity: 0.55, depthTest: false });
  const a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const S of seatSegments(pose)) {
    a.fromArray(S.a);
    b.fromArray(S.b);
    const len = a.distanceTo(b);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(S.r, 10, 8), mat);
    ball.position.copy(b);
    g.add(ball);
    if (len < 1e-6) continue;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(S.r, S.r, len, 10), mat);
    rod.position.copy(a).add(b).multiplyScalar(0.5);
    rod.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    g.add(rod);
  }
  g.traverse((m) => ((m.renderOrder = 9), (m.userData.ownGizmo = true)));
  const icon = iconSprite(POINT_TYPES.seat.icon, COLOURS.point);
  icon.position.set(0, 1.0, 0);
  g.add(icon);
  g.userData.seat = pose ?? 'sit';
  return g;
}
function wireBox(min, max, colour) {
  const b = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
  const h = new THREE.Box3Helper(b, colour);
  h.material.depthTest = false;
  h.renderOrder = 9;
  return h;
}

export function layoutGizmos({ scene, camera, dom, controls = null, onMove = null, onDelete = null, onSelect = null, models = null, layer = 0 } = {}) {
  const group = new THREE.Group();
  group.name = 'layoutGizmos';
  scene.add(group);
  const drag = new TransformControls(camera, dom);
  drag.setSize(0.8);
  const helper = drag.getHelper?.() ?? drag;
  scene.add(helper);
  // (a camera layer of its own too: the Rig's Layout stage shows the item and these alone)
  const onLayer = (o) => layer && o.traverse((m) => m.layers.enable(layer));
  onLayer(helper);
  const proxy = new THREE.Object3D();
  scene.add(proxy);
  let L = null, ctx = {}, picked = null, dragging = false;
  const pickables = [];
  const byRef = new Map();

  drag.addEventListener('dragging-changed', (ev) => {
    dragging = ev.value;
    if (controls) controls.enabled = !ev.value;
    if (!ev.value && picked) commit();
  });
  /** The proxy's place and turn back in its entry's frame: { at, rot (°) }. */
  function commit() {
    const [kind, name] = picked.split(':');
    const E = kind === 'part' ? readParts(layoutOf(L).parts).find((P) => P.id === name) : layoutOf(L)[{ point: 'points', frame: 'frames', box: 'boxes', space: 'spaces' }[kind]]?.[name];
    if (!E) return;
    const F = new THREE.Matrix4();
    if (kind === 'frame') {
      if (E.parent) F.fromArray(frameMatrix(layoutOf(L), E.parent, ctx));
    } else if (E.frame) F.fromArray(frameMatrix(layoutOf(L), E.frame, ctx));
    const local = F.clone().invert().multiply(proxy.matrixWorld.clone());
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    local.decompose(p, q, s);
    if (E.turn) q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (-E.turn * Math.PI) / 180));
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    const r = (v) => Math.round(v * 1000) / 1000 + 0;
    // (a box or space: moved by how far its middle went, in its frame)
    if (kind === 'box' || kind === 'space') {
      const c = byRef.get(picked)?.center;
      if (c) onMove?.(picked, { by: [p.x, p.y, p.z].map((v, k) => r(v - new THREE.Vector3(...c).applyMatrix4(F.clone().invert()).toArray()[k])) });
      return;
    }
    onMove?.(picked, { at: [p.x, p.y, p.z].map(r), rot: [e.x, e.y, e.z].map((v) => r((v * 180) / Math.PI)) });
  }
  function add(ref, obj, matrix = null) {
    if (matrix) {
      obj.matrixAutoUpdate = false;
      obj.matrix.fromArray(matrix);
    }
    obj.userData.layoutRef = ref;
    obj.traverse((o) => (o.userData.layoutRef = ref));
    onLayer(obj);
    group.add(obj);
    if (!byRef.has(ref)) byRef.set(ref, { obj, matrix });
    pickables.push(obj);
  }
  function clear() {
    for (const o of [...group.children]) {
      group.remove(o);
      o.traverse?.((m) => {
        if (m.isSprite || m.isLineSegments || m.userData.ownGizmo) (m.geometry?.dispose?.(), m.material?.map?.dispose?.(), m.material?.dispose?.());
      });
    }
    pickables.length = 0;
    byRef.clear();
  }

  const api = {
    group,
    /** What the gizmo moves (the picked one's stand-in). */
    proxy,
    /** The gizmo's own drawing. */
    helper,
    show(layout, context = {}) {
      L = layout;
      ctx = context;
      clear();
      if (!L) return api.hide();
      group.visible = true;
      const lay = layoutOf(L);
      for (const name of Object.keys(lay.frames ?? {})) {
        const a = new THREE.AxesHelper(0.6);
        a.material.depthTest = false;
        a.renderOrder = 9;
        add(`frame:${name}`, a, frameMatrix(lay, name, ctx));
      }
      for (const P of layoutPoints(lay, null, ctx)) add(`point:${P.name}`, P.type === 'seat' ? seatFigure(P.pose) : iconSprite(POINT_TYPES[P.type]?.icon ?? '•', COLOURS.point), P.matrix);
      for (const B of layoutBoxes(lay, null, ctx)) add(`box:${B.name}`, wireBox(B.min, B.max, COLOURS.box));
      for (const B of layoutSpaces(lay, null, ctx)) add(`space:${B.name}`, wireBox(B.min, B.max, COLOURS.space));
      for (const P of layoutParts(lay, ctx)) {
        const m = models?.(P.object);
        if (m) add(`part:${P.id}`, m, P.matrix);
        else {
          const box = wireBox([-0.3, 0, -0.3], [0.3, 0.6, 0.3], COLOURS.part);
          box.matrixAutoUpdate = false;
          add(`part:${P.id}`, box, P.matrix);
        }
      }
      if (picked && byRef.has(picked)) api.select(picked);
      else api.select(null);
      return api;
    },
    hide() {
      clear();
      group.visible = false;
      drag.detach();
      picked = null;
      return api;
    },
    /** One picked (its first copy): the gizmo on it. */
    select(ref) {
      picked = ref && byRef.has(ref) ? ref : null;
      if (!picked) {
        drag.detach();
        return null;
      }
      const it = byRef.get(picked);
      const m = new THREE.Matrix4();
      if (it.matrix) m.fromArray(it.matrix);
      else {
        // (a box or space: its middle, as its at)
        const b = new THREE.Box3().setFromObject(it.obj);
        it.center = b.getCenter(new THREE.Vector3()).toArray();
        m.makeTranslation(...it.center);
      }
      m.decompose(proxy.position, proxy.quaternion, proxy.scale);
      proxy.scale.set(1, 1, 1);
      proxy.updateMatrixWorld(true);
      drag.attach(proxy);
      onSelect?.(picked);
      return picked;
    },
    mode(m) {
      drag.setMode(m === 'rotate' ? 'rotate' : 'translate');
      return api;
    },
    get picked() {
      return picked;
    },
    get dragging() {
      return dragging;
    },
    /** The refs drawn (the test's and the screenshot's check). */
    picks: () => [...byRef.keys()],
    /** A click on the stage: what it hits picked (null: nothing). */
    pickAt(ndc) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(ndc[0], ndc[1]), camera);
      const hit = ray.intersectObjects(pickables, true)[0];
      return api.select(hit?.object?.userData?.layoutRef ?? null);
    },
    /** The end of a drag (the gizmo's own, or a test's): the picked one's place written back. */
    commitDrag() {
      if (picked) commit();
    },
    deleteSelected() {
      if (picked) onDelete?.(picked);
    },
    dispose() {
      api.hide();
      scene.remove(group, helper, proxy);
      drag.dispose?.();
    },
  };
  return api;
}
