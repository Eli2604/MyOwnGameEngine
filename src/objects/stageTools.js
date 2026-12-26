/**
 * The 📦 Objects stage's tools (PLAN3 FZ), beside its brush (objects/stage.js):
 *
 *   view modes   shaded, wireframe, shaded + wireframe, x-ray, flat colours per region, normals, clay
 *                (a matcap), a uv checker: the menu on the stage, or Z then 1–8; remembered
 *                (localStorage fireSim.objects.view)
 *   the ghost    Shape › Booleans with "Show it first": the tool drawn see-through (green adds, red cuts,
 *                yellow keeps the overlap) where the mouse is on the object, its up turned to the surface
 *                (grid snap: its middle to a step); the result computed live in the worker on a coarser
 *                tool while it moves (throttled), in full once it rests; a click or Enter applies it (one
 *                step of the undo), G / R / S give it the gizmo (render's TransformControls, as Edit
 *                world's), X / Y / Z one axis, Esc stops
 *   edit mode    Edit: the object's edges drawn, its vertices in vertex mode; a click picks (Shift or Ctrl/Cmd adds,
 *                Alt+click or a double click a loop / the linked faces), a drag a box; the gizmo on what
 *                is picked (G / R / S, X / Y / Z), applied as one step of the undo; 1 / 2 / 3 the mode,
 *                A all, Alt+A none, L linked, E extrude, I inset, B bevel, Ctrl+R loop cut, M merge,
 *                X / Delete delete, F fill holes
 *   looks        the regions' materials (objects/looks.js) built for the stage; a look hovered in the
 *                browser shown on the object; dropped on it, given to the region under the mouse; the
 *                browser's balls drawn by the editor's stage (render/stage.js thumb), cached
 *
 *   const T = stageTools({ scene, camera, renderer, canvas, holder, root, panel: () => panel, view: () => mesh, hitAt, redraw });
 */
import * as THREE from 'three';
import { registerViewOptions, viewOptionsChanged } from '../ui/panes.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { cloneMesh, toGeometry, weldMap, primitive } from './design.js';
import { booleanAsync } from './csg.js';
import { selVerts, selCenter, moveVerts, edgeLoop, linked, edgeKey, emptySel, faceNormal } from './meshEdit.js';
import { regionLook, lookMaterial, lookKey } from './looks.js';
import { stagePatterns, fillStagePatterns } from './layerTextures.js';
import { seamKey } from './uv.js';

export const VIEW_MODES = { shaded: 'Shaded', wire: 'Wireframe', shadedWire: 'Shaded + wireframe', xray: 'X-ray', flat: 'Flat colours per region', normals: 'Normals', clay: 'Clay (matcap)', checker: 'UV checker', blueprint: 'Blueprint' };
const VIEW_KEY = 'fireSim.objects.view';
const OP_COLOR = { add: 0x4cd964, subtract: 0xff4d4d, intersect: 0xffd23f };
const remembered = () => {
  try {
    const v = globalThis.localStorage?.getItem(VIEW_KEY);
    return VIEW_MODES[v] ? v : 'shaded';
  } catch {
    return 'shaded';
  }
};

export function stageTools(ctx) {
  const { scene, camera, renderer, canvas, holder, root } = ctx;
  const P = () => ctx.panel();
  const S = { view: remembered(), section: 'shape' };

  /* ---------------- view modes ---------------- */
  const modeMats = {};
  const flatMats = [];
  let wire = null; // (the wireframe drawn over: shaded + wireframe, x-ray)
  let wireOf = null;
  function matcap() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(48, 40, 6, 64, 64, 64);
    gr.addColorStop(0, '#f4e6d8');
    gr.addColorStop(0.5, '#b8987c');
    gr.addColorStop(0.9, '#4a3a30');
    gr.addColorStop(1, '#2a201a');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function checkerTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 ? '#e8e8e8' : '#3a6ea8';
        g.fillRect(x * 32, y * 32, 32, 32);
      }
    g.fillStyle = '#d04040';
    g.fillRect(0, 0, 32, 32);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 4);
    return t;
  }
  const modeMat = (k) => {
    if (modeMats[k]) return modeMats[k];
    if (k === 'wire') modeMats[k] = new THREE.MeshBasicMaterial({ color: 0xd8dce2, wireframe: true });
    else if (k === 'normals') modeMats[k] = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    else if (k === 'clay') modeMats[k] = new THREE.MeshMatcapMaterial({ matcap: matcap(), side: THREE.DoubleSide });
    else if (k === 'checker') modeMats[k] = new THREE.MeshLambertMaterial({ map: checkerTex(), side: THREE.DoubleSide });
    else if (k === 'xray') modeMats[k] = new THREE.MeshLambertMaterial({ color: 0x9ab8d8, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    return modeMats[k];
  };
  /** A distinct colour a region (flat view). */
  const flatMat = (k) => (flatMats[k] ??= new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(((k * 0.618034) % 1 + 0.08) % 1, 0.62, 0.56), side: THREE.DoubleSide }));
  /** The view's materials for the mode (its own region materials when shaded). */
  function applyView(view = ctx.view(), regionMats = view?.userData.regionMats) {
    if (!view) return;
    view.userData.regionMats = regionMats;
    const k = S.view;
    const n = regionMats?.length ?? 1;
    if (k === 'shaded' || k === 'shadedWire' || k === 'blueprint') view.material = regionMats;
    else if (k === 'flat') view.material = Array.from({ length: n }, (_, i) => flatMat(i));
    else view.material = Array.from({ length: n }, () => modeMat(k));
    view.castShadow = k === 'shaded' || k === 'shadedWire' || k === 'blueprint' || k === 'clay';
    // the wireframe over it
    const want = k === 'shadedWire' || k === 'xray';
    if (want && (wireOf !== view.geometry || !wire)) {
      if (wire) (wire.parent?.remove(wire), wire.geometry.dispose());
      wire = new THREE.LineSegments(new THREE.WireframeGeometry(view.geometry), new THREE.LineBasicMaterial({ color: k === 'xray' ? 0x9fd0ff : 0x101418, transparent: true, opacity: k === 'xray' ? 0.55 : 0.5, depthTest: k !== 'xray' }));
      wireOf = view.geometry;
    }
    if (wire) {
      wire.material.color.set(k === 'xray' ? 0x9fd0ff : 0x101418);
      wire.material.depthTest = k !== 'xray';
      if (want && wire.parent !== view) view.add(wire);
      if (!want && wire.parent) wire.parent.remove(wire);
    }
    // the blueprint style over this stage's picture (the shared stage's per-view pass: render/stage.js)
    ctx.sv?.setBlueprint?.(k === 'blueprint');
    viewOptionsChanged('objects');
  }
  function setView(k) {
    if (!VIEW_MODES[k]) return;
    S.view = k;
    try {
      globalThis.localStorage?.setItem(VIEW_KEY, k);
    } catch {
      /* (no storage) */
    }
    applyView();
    pie.hidden = true;
  }
  // how the object is drawn: in the top bar's View menu (not a pane of its own), and the Z menu on the stage
  registerViewOptions('objects', () => [{ title: 'Display (Z)', items: Object.entries(VIEW_MODES).map(([k, l], i) => ({ key: k, label: l, hint: String(i + 1), on: S.view === k, select: () => setView(k) })) }]);
  const pie = document.createElement('div');
  pie.className = 'obj-viewpie';
  pie.hidden = true;
  Object.entries(VIEW_MODES).forEach(([k, l], i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${i + 1}  ${l}`;
    b.dataset.view = k;
    b.addEventListener('click', () => setView(k));
    pie.append(b);
  });
  root.append(pie);

  /* ---------------- the gizmo ---------------- */
  const gizmo = new TransformControls(camera, renderer.domElement);
  gizmo.setSize(0.8);
  const gizmoHelper = gizmo.getHelper();
  scene.add(gizmoHelper);
  gizmo.enabled = false;
  gizmoHelper.visible = false;
  const pivot = new THREE.Object3D();
  holder.add(pivot);
  let gizmoFor = null; // 'ghost' | 'edit'
  function gizmoOn(on, mode = 'translate') {
    gizmo.enabled = on;
    gizmoHelper.visible = on;
    if (on) {
      gizmo.attach(pivot);
      gizmo.setMode(mode);
      gizmo.setSpace(mode === 'translate' ? 'world' : 'local');
      gizmo.showX = gizmo.showY = gizmo.showZ = true;
    } else {
      gizmo.detach();
      gizmoFor = null;
    }
  }
  function axisLock(a) {
    if (!gizmo.enabled) return;
    const only = gizmo.showX && gizmo.showY && gizmo.showZ;
    gizmo.showX = only ? a === 'x' : true;
    gizmo.showY = only ? a === 'y' : true;
    gizmo.showZ = only ? a === 'z' : true;
  }

  /* ---------------- the ghost ---------------- */
  const G = { on: false, placed: false, mesh: null, wire: null, tool: null, live: null, liveMats: null, ready: null, busy: false, pending: null, t: 0, settle: 0, size0: 1 };
  const ghostRoot = new THREE.Group();
  pivot.add(ghostRoot);
  function ghostShape() {
    const B = P().boolean;
    if (G.tool !== B.tool) {
      G.tool = B.tool;
      if (G.mesh) (ghostRoot.remove(G.mesh), G.mesh.geometry.dispose());
      if (G.wire) (ghostRoot.remove(G.wire), G.wire.geometry.dispose());
      const g = toGeometry(primitive(B.tool, { size: 1, detail: 0.35 }));
      G.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
      G.mesh.renderOrder = 5;
      G.wire = new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.6, depthTest: false }));
      G.wire.renderOrder = 6;
      ghostRoot.add(G.mesh, G.wire);
    }
    const c = OP_COLOR[B.op] ?? 0xffffff;
    G.mesh.material.color.set(c);
    G.wire.material.color.set(c);
  }
  /** The ghost where the tool is (its middle, its turn, its size). */
  function placeGhost() {
    const B = P().boolean;
    if (gizmo.dragging && gizmoFor === 'ghost') return;
    pivot.position.fromArray(B.at);
    pivot.rotation.set(...B.rot.map((d) => (d * Math.PI) / 180), 'XYZ');
    pivot.scale.set(1, 1, 1);
    // (its size on each axis of its own: S then X, Y or Z scales one, PLAN3 GE)
    const k = B.scale ?? [1, 1, 1];
    ghostRoot.scale.set(B.size * k[0], B.size * k[1], B.size * k[2]);
  }
  function ghostVisible() {
    const pnl = P();
    const want = S.section === 'shape' && pnl.boolean.preview && !!pnl.doc().mesh;
    if (want !== G.on) {
      G.on = want;
      if (!want) stopGhost();
    }
    ghostRoot.visible = want;
    if (want) (ghostShape(), placeGhost());
  }
  function stopGhost() {
    G.placed = false;
    if (gizmoFor === 'ghost') gizmoOn(false);
    hideLive();
    G.ready = null;
  }
  function hideLive() {
    if (G.live) {
      holder.remove(G.live);
      G.live.geometry.dispose();
      for (const m of G.liveMats ?? []) m.dispose?.();
      G.live = null;
    }
    const v = ctx.view();
    if (v) v.visible = true;
  }
  /** The result computed (coarse while it moves, full once it rests): in the worker, one at a time, the latest wins. */
  function scheduleLive() {
    clearTimeout(G.t);
    clearTimeout(G.settle);
    G.ready = null;
    G.t = setTimeout(() => runLive(false), 120);
    G.settle = setTimeout(() => runLive(true), 650);
  }
  async function runLive(full) {
    if (!G.on) return;
    if (G.busy) return void (G.pending = full || G.pending === true ? true : false);
    const pnl = P();
    const D = pnl.doc();
    if (!D.mesh) return;
    const key = pnl.boolKey();
    G.busy = true;
    let R = null;
    try {
      R = await booleanAsync(D.mesh, pnl.boolTool(full ? 0.5 : 0.25), pnl.boolean.op);
    } catch (e) {
      console.warn('objects: the preview', e);
    } finally {
      G.busy = false;
    }
    if (R && G.on && key === pnl.boolKey()) {
      if (full) G.ready = { key, mesh: R };
      await showLive(R);
    }
    if (G.pending !== null) {
      const f = G.pending;
      G.pending = null;
      runLive(f);
    }
  }
  async function showLive(R) {
    const D = P().doc();
    const g = toGeometry(R, { crease: P().crease() });
    const mats = await Promise.all(R.regions.map((r) => lookMaterial(regionLook(r), { color: r.color, side: THREE.DoubleSide, vertexColors: !!R.col, textured: false }).catch(() => flatMat(0))));
    if (!G.on) return void (g.dispose(), mats.forEach((m) => m.dispose?.()));
    hideLive();
    G.live = new THREE.Mesh(g, mats);
    G.liveMats = mats;
    G.live.castShadow = G.live.receiveShadow = true;
    holder.add(G.live);
    const v = ctx.view();
    if (v) v.visible = false;
    if (S.view !== 'shaded' && S.view !== 'blueprint') {
      // (its view mode on the preview too)
      G.live.material = S.view === 'flat' ? R.regions.map((_, i) => flatMat(i)) : S.view === 'shadedWire' ? mats : R.regions.map(() => modeMat(S.view));
    }
    void D;
  }
  /** The tool under the mouse: its middle on the surface, its up the surface's normal (when it turns to it), snapped. */
  function followMouse(e) {
    const h = ctx.hitAt(e);
    if (!h) return false;
    const B = P().boolean;
    const snap = (v) => (B.snap > 0 ? Math.round(v / B.snap) * B.snap : v);
    B.at = h.p.map(snap);
    if (B.align) {
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...h.n).normalize());
      const E = new THREE.Euler().setFromQuaternion(q, 'XYZ');
      B.rot = [E.x, E.y, E.z].map((r) => +((r * 180) / Math.PI).toFixed(2));
    }
    P().syncBool();
    placeGhost();
    scheduleLive();
    return true;
  }
  function applyGhost() {
    const pnl = P();
    const ready = G.ready;
    hideLive();
    pnl.applyBoolean(ready);
  }
  function ghostGizmo(mode) {
    G.placed = true;
    gizmoFor = 'ghost';
    placeGhost();
    gizmoOn(true, mode);
  }

  /* ---------------- edit mode ---------------- */
  const E = { pick: null, edges: null, verts: null, selFaces: null, selEdges: null, selVerts: null, W: null, of: null, drag: null, box: null, orig: null };
  const ovMat = {
    edge: new THREE.LineBasicMaterial({ color: 0x0c0e10, transparent: true, opacity: 0.55 }),
    vert: new THREE.PointsMaterial({ color: 0x101418, size: 5, sizeAttenuation: false }),
    selFace: new THREE.MeshBasicMaterial({ color: 0xff9a4a, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    selEdge: new THREE.LineBasicMaterial({ color: 0xffb070, depthTest: true }),
    selVert: new THREE.PointsMaterial({ color: 0xffb070, size: 8, sizeAttenuation: false }),
    seam: new THREE.LineBasicMaterial({ color: 0xff3030 }),
  };
  const editRoot = new THREE.Group();
  holder.add(editRoot);
  function clearEdit() {
    for (const o of [...editRoot.children]) (editRoot.remove(o), o.geometry?.dispose());
    E.pick = E.edges = E.verts = E.selFaces = E.selEdges = E.selVerts = null;
  }
  /** The overlay drawn again (the mesh or what is picked changed). */
  function drawEdit() {
    clearEdit();
    const pnl = P();
    const m = pnl.doc().mesh;
    if (S.section !== 'edit' || !m) {
      if (gizmoFor === 'edit') gizmoOn(false);
      return;
    }
    E.W = weldMap(m.pos);
    // the faces to pick (as the mesh has them, in its order: the drawn mesh's are split at sharp edges)
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    pg.setIndex(new THREE.BufferAttribute(m.idx, 1));
    E.pick = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
    editRoot.add(E.pick);
    // its edges
    const seg = [];
    const seen = new Set();
    for (let t = 0; t < m.idx.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = m.idx[t + k], b = m.idx[t + ((k + 1) % 3)];
        const key = edgeKey(E.W[a], E.W[b]);
        if (seen.has(key)) continue;
        seen.add(key);
        seg.push(a, b);
      }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    eg.setIndex(seg);
    E.edges = new THREE.LineSegments(eg, ovMat.edge);
    editRoot.add(E.edges);
    // the seams marked (the smart unwrap parts there): red
    const seams = pnl.edit.seams;
    if (seams?.size) {
      const sx = [];
      for (let q = 0; q < seg.length; q += 2) if (seams.has(seamKey(m, seg[q], seg[q + 1]))) sx.push(seg[q], seg[q + 1]);
      if (sx.length) {
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
        sg.setIndex(sx);
        editRoot.add(new THREE.LineSegments(sg, ovMat.seam));
      }
    }
    const sel = pnl.edit.sel;
    if (sel.mode === 'vert') {
      const firsts = [];
      for (let i = 0; i < E.W.length; i++) if (E.W[i] === i) firsts.push(i);
      const vg = new THREE.BufferGeometry();
      vg.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
      vg.setIndex(firsts);
      E.verts = new THREE.Points(vg, ovMat.vert);
      editRoot.add(E.verts);
    }
    // what is picked
    const pickedFaces = sel.mode === 'face' ? [...sel.faces] : [];
    if (pickedFaces.length) {
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
      const ix = [];
      for (const t of pickedFaces) ix.push(m.idx[t * 3], m.idx[t * 3 + 1], m.idx[t * 3 + 2]);
      fg.setIndex(ix);
      E.selFaces = new THREE.Mesh(fg, ovMat.selFace);
      E.selFaces.renderOrder = 3;
      editRoot.add(E.selFaces);
    }
    if (sel.mode === 'edge' && sel.edges.size) {
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
      sg.setIndex([...sel.edges].flatMap((k) => k.split(',').map(Number)));
      E.selEdges = new THREE.LineSegments(sg, ovMat.selEdge);
      editRoot.add(E.selEdges);
    }
    if (sel.mode === 'vert' && sel.verts.size) {
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
      sg.setIndex([...sel.verts]);
      E.selVerts = new THREE.Points(sg, ovMat.selVert);
      editRoot.add(E.selVerts);
    }
    const c = selCenter(m, sel);
    if (c && !(gizmo.dragging && gizmoFor === 'edit')) {
      pivot.position.fromArray(c);
      pivot.rotation.set(0, 0, 0);
      pivot.scale.set(1, 1, 1);
      ghostRoot.visible = false;
      if (gizmoFor !== 'edit') (gizmoFor = 'edit'), gizmoOn(true, gizmo.mode || 'translate'), (gizmoFor = 'edit');
    } else if (!c && gizmoFor === 'edit') gizmoOn(false);
  }
  /** The overlay's positions after a live move (the same arrays: only told they changed). */
  function touchEdit() {
    for (const o of editRoot.children) {
      const a = o.geometry?.getAttribute('position');
      if (a) a.needsUpdate = true;
      o.geometry?.computeBoundingSphere();
    }
  }
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pickAt(e) {
    if (!E.pick) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObject(E.pick, false)[0];
    if (!h) return null;
    const m = P().doc().mesh;
    const t = h.faceIndex;
    const p = editRoot.worldToLocal(h.point.clone());
    const c = [0, 1, 2].map((k) => m.idx[t * 3 + k]);
    const d2 = (i) => (m.pos[i * 3] - p.x) ** 2 + (m.pos[i * 3 + 1] - p.y) ** 2 + (m.pos[i * 3 + 2] - p.z) ** 2;
    const vert = E.W[c.reduce((a, b) => (d2(a) <= d2(b) ? a : b))];
    // the edge nearest: the one whose line passes nearest
    let edge = null, ed = Infinity;
    for (let k = 0; k < 3; k++) {
      const a = c[k], b = c[(k + 1) % 3];
      const A = new THREE.Vector3().fromArray(m.pos, a * 3), B = new THREE.Vector3().fromArray(m.pos, b * 3);
      const d = new THREE.Line3(A, B).closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p);
      if (d < ed) (ed = d), (edge = [E.W[a], E.W[b]]);
    }
    return { t, vert, edge };
  }
  function clickEdit(e) {
    const pnl = P();
    const m = pnl.doc().mesh;
    const h = pickAt(e);
    const sel = pnl.edit.sel;
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    const loop = e.altKey || e.detail >= 2;
    if (!h) {
      if (!add) pnl.edit.sel = emptySel(sel.mode);
    } else if (sel.mode === 'face') {
      const set = loop ? linked(m, new Set([h.t])) : new Set([h.t]);
      if (!add) sel.faces = new Set();
      for (const t of set) add && !loop && sel.faces.has(t) ? sel.faces.delete(t) : sel.faces.add(t);
    } else if (sel.mode === 'edge') {
      const keys = loop ? edgeLoop(m, h.edge[0], h.edge[1]).edges : new Set([edgeKey(...h.edge)]);
      if (!add) sel.edges = new Set();
      for (const k of keys) add && !loop && sel.edges.has(k) ? sel.edges.delete(k) : sel.edges.add(k);
    } else {
      const set = loop ? edgeLoop(m, h.edge[0], h.edge[1]).places : new Set([h.vert]);
      if (!add) sel.verts = new Set();
      for (const v of set) add && !loop && sel.verts.has(v) ? sel.verts.delete(v) : sel.verts.add(v);
    }
    pnl.redraw();
    drawEdit();
  }
  /** A box dragged on the screen: what is in it picked (its faces facing the view, unless x-ray). */
  function boxSelect(x0, y0, x1, y1, add) {
    const pnl = P();
    const m = pnl.doc().mesh;
    const sel = pnl.edit.sel;
    const r = canvas.getBoundingClientRect();
    const [lx, hx, ly, hy] = [Math.min(x0, x1) - r.left, Math.max(x0, x1) - r.left, Math.min(y0, y1) - r.top, Math.max(y0, y1) - r.top];
    const v = new THREE.Vector3();
    holder.updateMatrixWorld(true);
    const inBox = (p) => {
      v.set(p[0], p[1], p[2]).applyMatrix4(holder.matrixWorld).project(camera);
      const sx = ((v.x + 1) / 2) * r.width, sy = ((1 - v.y) / 2) * r.height;
      return v.z < 1 && sx >= lx && sx <= hx && sy >= ly && sy <= hy;
    };
    const camLocal = holder.worldToLocal(camera.position.clone());
    const facing = (t) => {
      if (S.view === 'xray' || S.view === 'wire') return true;
      const n = faceNormal(m, t);
      const i = m.idx[t * 3] * 3;
      return n[0] * (camLocal.x - m.pos[i]) + n[1] * (camLocal.y - m.pos[i + 1]) + n[2] * (camLocal.z - m.pos[i + 2]) > 0;
    };
    if (!add) Object.assign(sel, emptySel(sel.mode));
    const P3 = (i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
    const W = E.W ?? weldMap(m.pos);
    const nt = m.idx.length / 3;
    // (a place counts when a face round it faces the view)
    const seenPlace = new Set();
    for (let t = 0; t < nt; t++) {
      if (!facing(t)) continue;
      const c = [0, 1, 2].map((k) => m.idx[t * 3 + k]);
      if (sel.mode === 'face') {
        const mid = [0, 1, 2].map((k) => (m.pos[c[0] * 3 + k] + m.pos[c[1] * 3 + k] + m.pos[c[2] * 3 + k]) / 3);
        if (inBox(mid)) sel.faces.add(t);
      } else
        for (let k = 0; k < 3; k++) {
          const a = W[c[k]], b = W[c[(k + 1) % 3]];
          if (sel.mode === 'vert' && !seenPlace.has(a)) {
            seenPlace.add(a);
            if (inBox(P3(a))) sel.verts.add(a);
          } else if (sel.mode === 'edge' && inBox(P3(a)) && inBox(P3(b))) sel.edges.add(edgeKey(a, b));
        }
    }
    pnl.redraw();
    drawEdit();
  }
  const boxEl = document.createElement('div');
  boxEl.className = 'obj-boxsel';
  boxEl.hidden = true;
  root.append(boxEl);

  // the gizmo moved: the ghost's tool, or what is picked (live, its positions in place; one undo step on release)
  gizmo.addEventListener('mouseDown', () => {
    if (gizmoFor === 'edit') {
      const D = P().doc();
      E.orig = cloneMesh(D.mesh);
      pivot.updateMatrix();
      E.start = pivot.matrix.clone();
      E.places = selVerts(D.mesh, P().edit.sel);
    } else if (gizmoFor === 'ghost') {
      const B = P().boolean;
      G.size0 = B.size;
      G.dims0 = (B.scale ?? [1, 1, 1]).map((k) => k * B.size);
    }
  });
  gizmo.addEventListener('objectChange', () => {
    const pnl = P();
    if (gizmoFor === 'edit' && E.orig) {
      pivot.updateMatrix();
      const delta = pivot.matrix.clone().multiply(E.start.clone().invert());
      const R = moveVerts(E.orig, E.places, delta.elements);
      const D = pnl.doc();
      D.mesh.pos.set(R.pos);
      E.moved = R;
      ctx.redraw(D, 'dab');
      touchEdit();
    } else if (gizmoFor === 'ghost') {
      const B = pnl.boolean;
      B.at = pivot.position.toArray().map((v) => +v.toFixed(4));
      B.rot = [pivot.rotation.x, pivot.rotation.y, pivot.rotation.z].map((r) => +((r * 180) / Math.PI).toFixed(2));
      const s = pivot.scale;
      // (each axis its own: the gizmo's one handle scales one; its middle all evenly)
      const dims = G.dims0.map((v, i) => Math.max(0.01, v * [s.x, s.y, s.z][i]));
      const top = Math.max(...dims);
      B.size = +top.toFixed(4);
      B.scale = dims.every((v) => Math.abs(v - top) < 1e-4) ? null : dims.map((v) => +(v / top).toFixed(4));
      pnl.syncBool();
      scheduleLive();
    }
  });
  gizmo.addEventListener('mouseUp', () => {
    const pnl = P();
    if (gizmoFor === 'edit' && E.orig) {
      const D = pnl.doc();
      const moved = E.moved;
      D.mesh.pos.set(E.orig.pos);
      E.orig = E.moved = null;
      const keep = pnl.edit.sel;
      if (moved) {
        pnl.applyMesh({ ...moved }, 'stroke', 'Moved (undo takes it back).');
        // (what was picked still picked: the same faces, the same places)
        pnl.edit.sel = keep;
        pnl.redraw();
      }
      drawEdit();
    } else if (gizmoFor === 'ghost') placeGhost();
  });

  /* ---------------- the loop cut slid by the mouse, the knife (PLAN3 GE) ---------------- */
  const cutMode = { kind: null, at: null, from: null, last: null };
  const cutPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
  cutPlane.renderOrder = 7;
  cutPlane.visible = false;
  const knifeLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffd23f, depthTest: false }));
  knifeLine.renderOrder = 8;
  knifeLine.visible = false;
  ctx.holder.add(cutPlane, knifeLine);
  function startCut(kind) {
    if (!P().doc().mesh) return;
    Object.assign(cutMode, { kind, at: null, from: null, last: null });
    P().say(kind === 'slide' ? `Loop cut: move the mouse along ${P().edit.axis} (X, Y, Z: another axis), click to cut, Esc to stop.` : 'Knife: click where the cut starts, then where it ends (Esc stops).');
  }
  function cutOff() {
    cutMode.kind = null;
    cutPlane.visible = knifeLine.visible = false;
  }
  /** The loop cut's plane where the mouse is on the object (square to the axis). */
  function slideAt(h) {
    if (!h) return;
    cutMode.last = h;
    const m = P().doc().mesh;
    const a = { x: 0, y: 1, z: 2 }[P().edit.axis];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], m.pos[i + k])), (hi[k] = Math.max(hi[k], m.pos[i + k]));
    const at = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    at[a] = h.p[a];
    cutMode.at = at;
    cutPlane.position.fromArray(at);
    cutPlane.rotation.set(a === 1 ? -Math.PI / 2 : 0, a === 0 ? Math.PI / 2 : 0, 0);
    const span = hi.map((v, k) => (v - lo[k]) * 1.15 + 0.02);
    const [w, h2] = a === 0 ? [span[2], span[1]] : a === 1 ? [span[0], span[2]] : [span[0], span[1]];
    cutPlane.scale.set(w, h2, 1);
    cutPlane.visible = true;
  }
  /** A click while cutting: the loop cut made, or the knife's start, then its end (the cut). → handled. */
  function cutClick(e) {
    const h = ctx.hitAt(e);
    if (!h) return false;
    const pnl = P();
    if (cutMode.kind === 'slide') {
      slideAt(h);
      pnl.editOp('loopcutAt', cutMode.at);
      cutOff();
      return true;
    }
    if (!cutMode.from) {
      cutMode.from = h.p;
      knifeLine.geometry.setFromPoints([new THREE.Vector3(...h.p), new THREE.Vector3(...h.p)]);
      knifeLine.visible = true;
      return true;
    }
    const v = ctx.camera.getWorldDirection(new THREE.Vector3());
    pnl.editOp('knife', { from: cutMode.from, to: h.p, view: [v.x, v.y, v.z] });
    cutOff();
    return true;
  }
  /** For the captures: the loop cut where the view's pixel falls (x, y), shown, not made. */
  function slidePreview(x, y) {
    const r = canvas.getBoundingClientRect();
    startCut('slide');
    slideAt(ctx.hitAt({ clientX: r.left + x, clientY: r.top + y }));
    return cutMode.at;
  }

  /* ---------------- the pointer and the keys ---------------- */
  let down = null;
  /**
   * Does the tool want this left press (else the view turns, as in the Rig and the Groups)? The gizmo's
   * handle; in Edit a cut, a press on the object (a pick, a box), Shift or Ctrl (a box from anywhere);
   * the boolean's ghost on the object.
   */
  function wantsLeft(e) {
    if (gizmo.enabled && gizmo.axis) return true;
    if (S.section === 'edit') return !!cutMode.kind || e.shiftKey || e.ctrlKey || !!ctx.hitAt(e);
    if (S.section === 'shape' && G.on && !G.placed) return !!ctx.hitAt(e);
    return false;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (cutMode.kind && S.section === 'edit') return void (cutClick(e) && drawEdit());
    if (gizmo.enabled && gizmo.axis) return; // (the gizmo's)
    // (off the object, no Shift or Ctrl: the view turns; a click there without a drag still lets go of the pick)
    if (S.section === 'edit' || (S.section === 'shape' && G.on)) down = { x: e.clientX, y: e.clientY, moved: false, orbit: !wantsLeft(e) };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (cutMode.kind && S.section === 'edit') {
      const h = ctx.hitAt(e);
      if (cutMode.kind === 'slide') slideAt(h);
      else if (cutMode.from && h) (knifeLine.geometry.setFromPoints([new THREE.Vector3(...cutMode.from), new THREE.Vector3(...h.p)]), (knifeLine.visible = true));
      return;
    }
    if (down && S.section === 'edit') {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
      if (down.moved && !down.orbit) {
        const r = root.getBoundingClientRect();
        Object.assign(boxEl.style, { left: `${Math.min(down.x, e.clientX) - r.left}px`, top: `${Math.min(down.y, e.clientY) - r.top}px`, width: `${Math.abs(e.clientX - down.x)}px`, height: `${Math.abs(e.clientY - down.y)}px` });
        boxEl.hidden = false;
      }
      return;
    }
    if (S.section === 'shape' && G.on && !G.placed && !gizmo.dragging) followMouse(e);
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = down;
    down = null;
    boxEl.hidden = true;
    if (!d || e.button !== 0) return;
    if (S.section === 'edit') {
      if (d.orbit) {
        if (!d.moved) clickEdit(e);
      } else if (d.moved) boxSelect(d.x, d.y, e.clientX, e.clientY, e.shiftKey || e.ctrlKey || e.metaKey);
      else clickEdit(e);
    } else if (S.section === 'shape' && G.on && !G.placed && !d.moved && ctx.hitAt(e)) applyGhost();
  });
  canvas.addEventListener('dblclick', (e) => S.section === 'edit' && clickEdit({ ...e, clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: true }));
  // a look dropped on the object: the region under the mouse given it
  canvas.addEventListener('dragover', (e) => e.preventDefault());
  canvas.addEventListener('drop', (e) => {
    e.preventDefault();
    const s = e.dataTransfer?.getData('text/x-look');
    const h = s && ctx.hitAt(e);
    if (h) P().assignLook(h.region ?? 0, JSON.parse(s));
  });

  /** A key in the Objects (not typing): → true when it was the tools'. */
  function key(e) {
    const pnl = P();
    const k = e.key;
    if (!pie.hidden) {
      const i = +k - 1;
      const keys = Object.keys(VIEW_MODES);
      if (i >= 0 && i < keys.length) return setView(keys[i]), true;
      pie.hidden = true;
      return k === 'Escape';
    }
    if ((k === 'z' || k === 'Z') && !e.ctrlKey && !e.metaKey) {
      pie.hidden = false;
      return true;
    }
    const gz = { g: 'translate', r: 'rotate', s: 'scale' }[k.toLowerCase()];
    if (S.section === 'shape' && G.on) {
      if (gz && !e.ctrlKey) return ghostGizmo(gz), true;
      if ('xyz'.includes(k.toLowerCase()) && gizmo.enabled && !e.ctrlKey) return axisLock(k.toLowerCase()), true;
      if (k === 'Enter') return applyGhost(), true;
      if (k === 'Escape') {
        if (G.placed) {
          G.placed = false;
          gizmoOn(false);
        } else {
          pnl.boolean.preview = false;
          ghostVisible();
          pnl.redraw();
        }
        return true;
      }
      return false;
    }
    if (S.section !== 'edit') return false;
    // (the loop cut slid by the mouse, the knife: PLAN3 GE)
    if (cutMode.kind) {
      if (k === 'Escape') return cutOff(), true;
      if ('xyz'.includes(k.toLowerCase()) && cutMode.kind === 'slide') return (pnl.edit.axis = k.toLowerCase()), slideAt(cutMode.last), pnl.redraw(), true;
    }
    if (e.ctrlKey && (k === 'r' || k === 'R')) return startCut('slide'), true;
    if (e.ctrlKey && (k === 'b' || k === 'B')) return pnl.editOp('bevelEdges'), drawEdit(), true;
    if (e.ctrlKey || e.metaKey) return false;
    if ((k === 'k' || k === 'K') && !gizmo.dragging) return startCut('knife'), true;
    if (gz && gizmo.enabled) return gizmo.setMode(gz), gizmo.setSpace(gz === 'translate' ? 'world' : 'local'), (gizmo.showX = gizmo.showY = gizmo.showZ = true), true;
    if ('xyz'.includes(k) && gizmo.enabled && k !== 'x') return axisLock(k), true;
    if (k === 'x' && gizmo.enabled && e.shiftKey) return axisLock('x'), true;
    const op = { 1: () => pnl.setEditMode('vert'), 2: () => pnl.setEditMode('edge'), 3: () => pnl.setEditMode('face'), a: () => pnl.editOp(e.altKey ? 'none' : 'all'), l: () => pnl.editOp('linked'), e: () => pnl.editOp('extrude'), i: () => pnl.editOp('inset'), b: () => pnl.editOp('bevel'), m: () => pnl.editOp('merge'), x: () => pnl.editOp('delete'), Delete: () => pnl.editOp('delete'), f: () => pnl.editOp('fill') }[k.length === 1 ? k.toLowerCase() : k];
    if (op) return op(), drawEdit(), true;
    if (k === 'Escape' && gizmo.dragging) return true;
    return false;
  }

  /* ---------------- looks ---------------- */
  const thumbs = new Map();
  let ball = null;
  /**
   * A look's ball (a data URL), kept: drawn by the world's renderer where there is one (its patterns'
   * textures are baked there: render/pbr.js), one small render target, one ball at a time; else by the
   * editor's stage without its pattern.
   */
  function lookThumb(look) {
    const k = lookKey(look);
    if (!thumbs.has(k)) {
      // (made once in this browser: kept between visits, as each takes a shader and its pattern's bake)
      const kept = keptThumbs()[k];
      thumbs.set(k, kept ? Promise.resolve(kept) : (queue = queue.then(() => drawBall(look)).then((url) => (url && keepThumb(k, url), url)).catch(() => null)));
    }
    return thumbs.get(k);
  }
  const THUMB_KEY = 'fireSim.lookThumbs.v1';
  let kept = null;
  function keptThumbs() {
    if (kept) return kept;
    try {
      kept = JSON.parse(globalThis.localStorage?.getItem(THUMB_KEY) ?? '{}') ?? {};
    } catch {
      kept = {};
    }
    return kept;
  }
  function keepThumb(k, url) {
    keptThumbs()[k] = url;
    try {
      globalThis.localStorage?.setItem(THUMB_KEY, JSON.stringify(kept));
    } catch {
      // (full: kept for this visit only)
    }
  }
  let queue = Promise.resolve();
  const TS = 72;
  let tb = null;
  async function drawBall(look) {
    ball ??= new THREE.SphereGeometry(0.5, 40, 24);
    // (the world's renderer draws the ball; on the WebGPU path the stage does, as with no world: FEAT-332)
    const R0 = globalThis.window?.fire?.view?.renderer;
    const R = R0?.isWebGPURenderer ? null : R0;
    if (!R) {
      const { editorStage } = await import('../render/stage.js');
      const m = await lookMaterial(look, { textured: false });
      const url = await editorStage().thumb(new THREE.Mesh(ball, m), { size: TS });
      m.dispose?.();
      return url;
    }
    if (!tb) {
      const sc = new THREE.Scene();
      sc.background = new THREE.Color(0x2a2c30);
      const key = new THREE.DirectionalLight(0xfff2dd, 2.6);
      key.position.set(-1.2, 1.6, 1.4);
      const rim = new THREE.DirectionalLight(0xa8ccff, 0.9);
      rim.position.set(1, 0.6, -1.4);
      sc.add(key, rim, new THREE.HemisphereLight(0xdfeeff, 0x4a3f30, 0.9));
      sc.environment = globalThis.window.fire.view.scene?.environment ?? null;
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
      cam.position.set(0, 0.15, 2.05);
      cam.lookAt(0, 0, 0);
      const rt = new THREE.WebGLRenderTarget(TS, TS, { samples: 4 });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      const cv = document.createElement('canvas');
      cv.width = cv.height = TS;
      tb = { sc, cam, rt, cv, px: new Uint8Array(TS * TS * 4) };
    }
    const m = await lookMaterial(look);
    const o = new THREE.Mesh(ball, m);
    tb.sc.add(o);
    const shot = () => {
      const was = R.getRenderTarget();
      R.setRenderTarget(tb.rt);
      R.render(tb.sc, tb.cam);
      R.readRenderTargetPixels(tb.rt, 0, 0, TS, TS, tb.px);
      R.setRenderTarget(was);
    };
    // (its pattern's layer baked first: render/pbr.js bakes what is asked for at its tick, which the
    // world's frame calls; the world is not drawn while the Objects are shown, so here)
    if (m.userData.pbr) {
      const { pbrTick } = await import('../render/pbr.js');
      const job = pbrTick(R);
      if (job) await Promise.race([job, new Promise((r) => setTimeout(r, 4000))]);
    }
    shot();
    tb.sc.remove(o);
    m.dispose?.();
    const g = tb.cv.getContext('2d');
    const img = g.createImageData(TS, TS);
    // (rows bottom-up in the target)
    for (let y = 0; y < TS; y++) img.data.set(tb.px.subarray((TS - 1 - y) * TS * 4, (TS - y) * TS * 4), y * TS * 4);
    g.putImageData(img, 0, 0);
    return tb.cv.toDataURL('image/png');
  }
  let hoverMats = null;
  /** A look shown on the object while the browser's ball is hovered: on region k (-1: the whole); null: as it was. */
  async function previewLook(look, k = -1) {
    const v = ctx.view();
    if (!v) return;
    const mats = v.userData.regionMats;
    if (!look) {
      if (hoverMats) (hoverMats.forEach((m) => m.dispose?.()), (hoverMats = null));
      applyView(v, mats);
      return;
    }
    // (its pattern with the stage's copies of the patterns' textures: PLAN3 GE)
    const ctxP = await stagePatterns().catch(() => null);
    const m = await lookMaterial(look, { side: THREE.DoubleSide, textured: !!ctxP, context: ctxP });
    if (ctxP) fillStagePatterns().catch(() => {});
    const D = P().doc();
    if (hoverMats) hoverMats.forEach((q) => q.dispose?.());
    hoverMats = [m];
    v.material = (mats ?? []).map((q, i) => (k < 0 || i === k ? m : q));
    void D;
  }

  return {
    VIEW_MODES,
    state: S,
    setView,
    applyView,
    key,
    wantsLeft,
    lookThumb,
    previewLook,
    gizmo,
    /** The section shown: its tools on, the others off. */
    section(k) {
      S.section = k;
      ghostVisible();
      if (k !== 'shape') hideLive();
      drawEdit();
      if (k !== 'edit' && gizmoFor === 'edit') gizmoOn(false);
    },
    /** The panel's tool changed (the boolean's fields, the edit's selection, an operation applied). */
    tool(what) {
      if (what === 'boolean') {
        ghostVisible();
        if (G.on) scheduleLive();
      } else if (what === 'applied') {
        hideLive();
        G.ready = null;
        if (G.placed) placeGhost();
      } else if (what === 'edit') drawEdit();
      else if (what === 'scale') {
        drawEdit();
        if (gizmoFor === 'edit') gizmoOn(true, 'scale');
      }
      else if (what === 'translate' || what === 'rotate') {
        drawEdit();
        if (gizmoFor === 'edit') gizmoOn(true, what);
      }
      else if (what === 'slide' || what === 'knife') startCut(what);
    },
    /** The mesh changed (drawn again): the overlays follow. */
    mesh(what) {
      if (what === 'dab') return;
      if (S.section === 'edit' && !(gizmo.dragging && gizmoFor === 'edit')) drawEdit();
      if (G.on && what !== 'regions') (hideLive(), (G.ready = null));
    },
    /** For the captures: the ghost at the tool now, its result computed in full (awaited). */
    async preview() {
      ghostVisible();
      placeGhost();
      clearTimeout(G.t);
      clearTimeout(G.settle);
      await runLive(true);
      return G.ready;
    },
    startCut,
    cutOff,
    slidePreview,
    ghostGizmo,
    followMouse,
    boxSelect,
    clickEdit,
    drawEdit,
  };
}
