/**
 * The 🔌 Cable tool (FEAT-394..398; its UX WP-CABLEUX, FEAT-394 round 342): link objects with a cable
 * in Edit world by clicking them.
 *
 * The scene's sub-navigation bar keeps only the 🔌 Cable button (lit while the tool is on). The
 * tool's settings are in the Properties pane while it is on (a "Cable tool" folder: folder(gui)):
 *   Node kind  auto (default): a click on an object makes an attach node hooked to that object at the
 *              point clicked; a click on the ground, terrain or nothing solid makes a point node
 *              anchored there. The other kinds stay as options:
 *                Point    a point on the geometry clicked (a plain anchor)
 *                Attach   a point attached to an object (follows that object; object hook by default)
 *                Curve    a point at t along a curve/path object in the scene (follows the curve)
 *                Edges    the two vertices of the nearest edge of an object (follows the object)
 *                Surface  a point on the surface clicked (follows the object or stays on the plane)
 *   Hook       auto (anchor, or object for an attach node), anchor, load (its kg), object, free, none
 *   New cable  its kind, profile, material, diameter and slack (the cable's own parameters)
 *
 *  - Click: adds the picked node (Edges adds its two end vertices); object A then object B is a cable
 *    between them. The object under the cursor is boxed and the next segment is previewed.
 *  - Enter, or a double click (src/files/rules/cableTool.json doubleClick): finishes the cable (at
 *    least two nodes): a `cable` scene object (models/cable.js), each node's source/attach kept and
 *    resolved (objects/cableSources.js), one undo step, then selected (its own Properties folders).
 *  - Backspace / Delete: removes the last node.  Esc: cancels.
 *
 * WP-CABLES3 (FEAT-395, 397, 398, 404, 407), the shapes shared with the Objects editor's 🔌 Lines tool
 * (objects/cableShapes.js):
 *   Curve      a click snaps to a curve's end or control point (the rules' snap), else the point at that
 *              distance along it; a second click on the same curve lays the nodes between (Follow the curve)
 *              so the cable runs along it and follows it when its points move (editor/curveMarkers.js).
 *   Edges      the drawn mesh under the pointer read for its edges (its faces bent more than the feature
 *              angle; all edges for a terrain's grid), the nearest one taken: alone, its chain (on through
 *              its straightest next edge) or its loop; the object's own edges or its box with no mesh.
 *   Lay        straight, or hanging: in its catenary between its anchors (slack a share of each span), one
 *              anchor a cable hanging down from it (its drop, its length, coiled at its foot).
 *   Part       (WP-CABLES4, FEAT-404 stage 2) an attach node on a part of the object clicked: the drawn node hit
 *              (a mast, a yard, a door's leaf, a bone of a rig: render/cableFollow.js pickPart), saved by its name and
 *              the point in its frame, followed in Play (sim/pinFollow.js); off, or no named part there: the whole.
 *   On a selected cable (its Properties: cablePanel.js): 🪝 hooks by clicking on it (a click on the cable
 *   puts a hook there, on a hook takes it off) and 📎 a point attached to the object clicked.
 *
 * setNodeKind, setHookType and setHookLoad stay the tool's API (the assistant and tests call them).
 * The cable is drawn by the line simulation and render/ropes.js; this tool shows the picked nodes
 * and path while drawing.
 *
 * The picking itself (the path's nodes, the double click, the keys, ground or object) is the shared
 * core in objects/cablePick.js (WP-OBJCABLE), the Objects editor's 🔌 Lines tool's too
 * (objects/objCableTool.js); isGroundTarget, pickKindFor and isDoubleClick are re-exported here.
 */
import * as THREE from 'three';
import { el } from '../ui/dom.js';
import RULES from '../files/rules/cableTool.json' with { type: 'json' };
import { cableObjectFromStrands, pathLength, CABLE_KINDS, CABLE_PROFILES, CABLE_MATERIALS } from '../models/cable.js';
import { CABLE_NODE_KINDS as NODE_KINDS, cableNodeKind, edgesOf, pointNode, attachNode, curveNode, surfaceNode, pickerHook, objectRef, resolveCableSources, pickOnCurve, curveStretchNodes, resolveCableNode } from '../objects/cableSources.js';
import { SHAPE_RULES, EDGE_MODES, meshEdges, nearestMeshEdge, edgeChain, edgesFromSegments } from '../objects/cableShapes.js';
import { createHangingCable, edgePointNodes, insertCableHook, removeCableHookAt, attachCablePoint, cableLocalToWorld } from './cableCommands.js';
import { screenNearest, toScreen } from './curveMarkers.js';
import { CablePicker, isGroundTarget, pickKindFor, isDoubleClick, pickKeyAction } from '../objects/cablePick.js';
import { pickPart } from '../render/cableFollow.js';

export { isGroundTarget, pickKindFor, isDoubleClick };
export const CABLE_TOOL_RULES = RULES;
/** The node kinds the tool offers: auto first (attach on an object, point elsewhere). */
export const PICK_KINDS = ['auto', ...NODE_KINDS];
/** The hook types the tool offers for each new node. */
export const HOOK_TYPES = ['auto', 'anchor', 'load', 'object', 'free', 'none'];
/** How the new cable is laid: straight through its nodes, or hanging between them (FEAT-398). */
export const LAY_KINDS = ['straight', 'hang'];
export { EDGE_MODES };

const inRange = (v, r, fallback) => {
  const x = +v;
  return Number.isFinite(x) ? Math.min(r[1], Math.max(r[0], x)) : fallback;
};

/** The new cable's options for cableObjectFromStrands from the tool's settings (unknown values left to the model's defaults). */
export function newCableOptions(s = {}) {
  const D = RULES.defaults, R = RULES.ranges;
  const o = {};
  if (CABLE_KINDS.includes(s.kind)) o.kind = s.kind;
  if (CABLE_PROFILES.includes(s.profile)) o.profile = s.profile;
  if (CABLE_MATERIALS.includes(s.material)) o.material = s.material;
  o.diameter = inRange(s.diameter, R.diameter, D.diameter);
  o.slack = inRange(s.slack, R.slack, D.slack);
  return o;
}

const colour = (c) => new THREE.Color(c).getHex();

export class CableTool {
  constructor(ed) {
    this.ed = ed;
    // (the path being picked: its nodes and the last click, objects/cablePick.js)
    this.picker = new CablePicker({ pointOf: (n) => n.point });
    this.active = false;
    const D = RULES.defaults;
    this.nodeKind = D.nodeKind;
    this.hookType = D.hookType;
    this.hookLoad = D.hookLoad;
    // the new cable's own parameters (Properties' "New cable"; the finished cable's Parameters)
    this.style = { kind: D.kind, profile: D.profile, material: D.material, diameter: D.diameter, slack: D.slack };
    // (WP-CABLES3: curves followed, edges by chain, laid hanging; numbers in cableShapes.json)
    const H = SHAPE_RULES.hang;
    this.followCurve = D.followCurve ?? true;
    this.edgeMode = D.edgeMode ?? 'chain';
    this.allEdges = false;
    this.lay = D.lay ?? 'straight';
    // (WP-CABLES4: an attach node on the part of the object clicked, not the whole)
    this.toPart = D.attachPart ?? true;
    this.hang = { slack: H.slack, drop: H.drop, length: 0, coil: false };
    // (on a selected cable: hooks by clicking on it, or one of its points attached to an object: cablePanel.js)
    this.onCable = null;
    this.hover = null;
    this.ctrls = [];
    const v = ed.ctx.view;
    this.group = new THREE.Group();
    this.group.renderOrder = 8;
    v.root.add(this.group);
    // the hover: the object under the cursor boxed, the next segment and node previewed
    this.hoverGroup = new THREE.Group();
    this.hoverGroup.renderOrder = 8;
    v.root.add(this.hoverGroup);
    this.hoverBox = new THREE.Box3Helper(new THREE.Box3(), colour(RULES.hover.objectColour));
    this.hoverBox.visible = false;
    this.hoverBox.material.depthTest = false;
    this.hoverBox.renderOrder = 9;
    v.root.add(this.hoverBox);
    // the sub-navigation keeps only the button; the settings are in Properties while the tool is on
    this.btn = el('button', { class: 'cableTool', title: 'Link objects with a cable: click an object (or the ground) for each node; Enter or a double click finishes, Backspace removes the last node, Esc cancels. Its settings are in Properties while it is on.', onclick: () => this.toggle() }, '🔌 Cable');
    this.bar = el('span', { class: 'cableBar' }, this.btn);
    (ed.sceneTools ?? ed.bar).append(this.bar);
    this.cv = v.renderer.domElement;
    // (the hover, at most once a frame)
    let queued = null;
    this.cv?.addEventListener?.('pointermove', (e) => {
      if (!this.active) return;
      const at = { clientX: e.clientX, clientY: e.clientY };
      if (queued) return void (queued.at = at);
      queued = { at };
      const run = () => {
        const q = queued;
        queued = null;
        this.hoverAt(q.at);
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
      else run();
    });
    this.cv?.addEventListener?.('pointerleave', () => this.clearHover());
  }

  /** The picked nodes (the shared picker's). */
  get nodes() {
    return this.picker.nodes;
  }
  set nodes(v) {
    this.picker.nodes = v;
  }
  get lastClick() {
    return this.picker.lastClick;
  }
  set lastClick(v) {
    this.picker.lastClick = v;
  }

  /** The picked world points (for hints and drawing). */
  get points() {
    return this.picker.points;
  }

  setNodeKind(kind) {
    if (!PICK_KINDS.includes(kind)) return;
    this.nodeKind = kind;
    this.syncProps();
    this.hint();
    this.draw();
  }

  setHookType(type) {
    if (!HOOK_TYPES.includes(type)) return;
    this.hookType = type;
    this.syncProps();
    this.hint();
  }

  setHookLoad(kg) {
    const v = +kg;
    this.hookLoad = Number.isFinite(v) && v >= 0 ? v : RULES.defaults.hookLoad;
    this.syncProps();
  }

  /** The Properties' controls shown again with the tool's values (the load only for a load hook). */
  syncProps() {
    for (const c of this.ctrls) c?.updateDisplay?.();
    this.loadCtrl?.show?.(this.hookType === 'load');
  }

  toggle() {
    if (this.active) this.cancel();
    else this.start();
  }

  async start() {
    const ed = this.ed;
    if (ed.mode !== 'edit') {
      await ed.setMode('edit');
      if (ed.mode !== 'edit') return;
    }
    ed.placing = null;
    if (ed.palette) ed.palette.hidden = true;
    this.active = true;
    this.nodes = [];
    this.lastClick = null;
    this.btn.classList.add('on');
    this.cv.style.cursor = 'crosshair';
    // (nothing selected: the gizmo out of the way, Properties show the tool's settings)
    if (ed.select) ed.select(-1);
    else ed.redrawProps?.();
    this.hint();
    this.draw();
  }

  cancel() {
    if (!this.active && !this.nodes.length) return;
    this.active = false;
    this.nodes = [];
    this.lastClick = null;
    this.btn.classList.remove('on');
    this.cv.style.cursor = '';
    this.clearHover();
    this.ctrls = [];
    this.loadCtrl = null;
    this.countCtrl = null;
    this.ed.redrawProps?.();
    this.hint();
    this.draw();
  }

  hint() {
    const ed = this.ed;
    if (!this.active) return;
    const n = this.nodes.length;
    const modes = { auto: 'click an object to link (or the ground for a point)', point: 'click geometry', attach: 'click an object to attach to', curve: 'click near a curve or path object', edges: 'click an object near an edge', surface: 'click a surface' };
    ed.setHint(
      ed.mode === 'edit'
        ? `🔌 Cable [${this.nodeKind}]${this.hookType === 'auto' ? '' : `, hook ${this.hookType}${this.hookType === 'load' ? ` ${this.hookLoad} kg` : ''}`}: ${modes[this.nodeKind] ?? modes.auto} (${n} node${n === 1 ? '' : 's'}${n >= 2 ? `, ${pathLength(this.points).toFixed(2)} m` : ''})${this.hover?.part ? ` · under the pointer: its part ${this.hover.part}` : ''} · Enter or double click: finish · Backspace: remove the last · Esc: cancel · settings in Properties`
        : undefined,
    );
  }

  /** The scene entry a pick landed on (from its voxel owner): { index, entry, target }, or null. */
  entryAtHit(hit) {
    const ed = this.ed;
    const w = ed.ctx.sim?.world;
    if (!w || hit?.voxel == null || hit.voxel < 0) return null;
    const k = w.owner?.[hit.voxel];
    if (!(k >= 0)) return null;
    const entry = ed.entries?.()[k];
    return entry ? { index: k, entry, target: entry.node ?? null } : null;
  }

  /** The scene object a pick landed on (from its voxel owner), or null. */
  objectAtHit(hit) {
    return this.entryAtHit(hit)?.target ?? null;
  }

  /** The box round an entry's voxels (and those of what is in it), as the selection box. */
  entryBox(index, entry) {
    const w = this.ed.ctx.sim?.world;
    const b = new THREE.Box3();
    if (!w?.owner) return b;
    const own = w.owner, end = entry?.end ?? index + 1;
    for (let i = 0; i < own.length; i++)
      if (own[i] >= index && own[i] < end && w.mat?.[i] !== 0) {
        const c = w.center(...w.coords(i));
        b.expandByPoint(new THREE.Vector3(c[0], c[1], c[2]));
      }
    if (!b.isEmpty()) b.expandByScalar(w.h / 2);
    return b;
  }

  /** The pointer moved over the view while the tool is on: what a click there would pick, shown. */
  hoverAt(e) {
    const ed = this.ed;
    if (!this.active || ed.mode !== 'edit') return this.clearHover();
    const hit = ed.ctx.view.pick(e.clientX, e.clientY);
    if (!hit?.point) return this.clearHover();
    const at = this.entryAtHit(hit);
    const target = at?.target ?? null;
    const kind = pickKindFor(this.nodeKind, target);
    const index = target && !isGroundTarget(target) ? at.index : -1;
    const prev = this.hover;
    this.hover = { point: [hit.point[0], hit.point[1], hit.point[2]], target, index, kind, part: kind === 'attach' && index >= 0 ? this.partAt(index, hit.point)?.part ?? null : null };
    if (!prev || prev.index !== index) {
      if (index >= 0) {
        this.hoverBox.box.copy(this.entryBox(index, at.entry));
        this.hoverBox.visible = !this.hoverBox.box.isEmpty();
      } else this.hoverBox.visible = false;
    }
    if ((prev?.part ?? null) !== this.hover.part) this.hint();
    this.drawHover();
    return this.hover;
  }

  /**
   * The part of the scene object (its entry index) under the pointer just picked (WP-CABLES4): { part, partLocal, point }
   * or null (the whole object: the tool's Part off, nothing drawn of it there, or no part with a name of its own).
   */
  partAt(index, at = null) {
    if (!this.toPart || !(index >= 0)) return null;
    const v = this.ed.ctx.view;
    if (!v?.raycaster || !v.props?.group) return null;
    try {
      return pickPart(v.raycaster, v.props.group, v.root, index, at ? [at[0], at[1], at[2]] : null);
    } catch {
      return null;
    }
  }

  clearHover() {
    this.hover = null;
    if (this.hoverBox) this.hoverBox.visible = false;
    this.drawHover();
  }

  drawHover() {
    const g = this.hoverGroup;
    if (!g) return;
    for (const c of [...g.children]) {
      g.remove(c);
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    const H = this.hover;
    if (!this.active || !H) return;
    const HR = RULES.hover;
    const m = new THREE.Mesh(new THREE.SphereGeometry(HR.markerSize, 10, 8), new THREE.MeshBasicMaterial({ color: colour(RULES.nodes.colours[H.kind] ?? RULES.nodes.colours.point), depthTest: false, transparent: true, opacity: HR.previewOpacity }));
    m.position.set(...H.point);
    m.renderOrder = 10;
    g.add(m);
    const last = this.nodes[this.nodes.length - 1];
    if (last) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...last.point), new THREE.Vector3(...H.point)]);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: colour(HR.previewColour), depthTest: false, transparent: true, opacity: HR.previewOpacity }));
      line.renderOrder = 9;
      g.add(line);
    }
  }

  /** A click in the view while the tool is on: adds the node(s) picked for the node kind (auto: attach on an object, point elsewhere). */
  click(e) {
    if (this.onCable && this.ed.mode === 'edit') return this.cableClick(e);
    if (!this.active || this.ed.mode !== 'edit') return false;
    const ed = this.ed, C = ed.ctx, S = C.scene;
    // (the second click of a double click: finishes, without a second node at the same place)
    if (this.picker.doubleClick(e)) {
      if (this.picker.canFinish) this.finish();
      return true;
    }
    const h = S.world?.h ?? C.sim?.world?.h ?? 0.25;
    const hit = C.view.pick(e.clientX, e.clientY);
    if (!hit?.point) return true;
    const p = [+hit.point[0].toFixed(4), +hit.point[1].toFixed(4), +hit.point[2].toFixed(4)];
    const target = this.objectAtHit(hit);
    const ref = target ? objectRef(S, target) ?? target.params?.name ?? null : null;
    const kind = pickKindFor(this.nodeKind, target);
    const hk = pickerHook(kind, ref, this.hookType, this.hookLoad);
    try {
      if (kind === 'attach') {
        if (!target) {
          ed.setHint('Attach: click an object or geometry to attach the node to.');
          return true;
        }
        // (on the part clicked, when it has a name of its own: followed in Play, WP-CABLES4)
        const pk = this.partAt(this.entryAtHit(hit)?.index, p);
        this.nodes.push(attachNode(S, p, ref, h, { hook: hk ?? { type: 'object', object: ref }, ...(pk ? { part: pk.part, partLocal: pk.partLocal } : {}) }));
      } else if (kind === 'curve') {
        // (the clicked curve, or the nearest: its end or control point within the snap, else the point there)
        const pick = pickOnCurve(S, p, target, h);
        if (!pick) {
          ed.setHint('Curve: no curve in the scene. Add a Curve (+ Add › Other) or draw a patrol path or a lap, or use another node kind.');
          return true;
        }
        const last = this.nodes[this.nodes.length - 1];
        const same = last?.source?.type === 'curve' && String(last.source.curve) === String(pick.ref);
        if (this.followCurve && same && Math.abs(pick.t - last.source.t) > 1e-4) {
          // (along the curve from the last node: the nodes between, so the cable follows its bends)
          const run = curveStretchNodes(S, pick.ref, last.source.t, pick.t, h, { endHook: hk ?? undefined });
          for (const q of run.slice(1)) this.picker.add(q);
        } else this.nodes.push(curveNode(S, pick.ref, pick.t, h, { hook: hk }));
        if (pick.snapped) ed.setHint(`Curve: on its ${pick.snapped === 'end' ? 'end' : 'control point'}.`);
      } else if (kind === 'edges') {
        const E = this.edgesAt(e, p, target);
        const near = E && nearestMeshEdge(E, p);
        if (!near) {
          ed.setHint('Edges: nothing with edges there (click a drawn mesh, an object, or the terrain with All edges).');
          return true;
        }
        const chain = edgeChain(E, near.index, this.edgeMode);
        const pts = chain.closed ? [...chain.points] : chain.points;
        const nodes = edgePointNodes(S, target && !isGroundTarget(target) ? ref : null, pts, h, { hook: hk ?? undefined });
        let added = 0;
        for (const q of nodes) added += this.picker.add(q) ? 1 : 0;
        ed.setHint(`Edges: ${this.edgeMode === 'edge' ? 'an edge' : chain.closed ? 'a loop' : 'a chain'} of ${pts.length - (chain.closed ? 1 : 0)} vertices (${added} nodes added).`);
      } else if (kind === 'surface') {
        this.nodes.push(surfaceNode(S, p, target ? ref : null, target ? hit.voxel : undefined, h, { hook: hk, normal: hit.normal }));
      } else {
        this.nodes.push(pointNode(p, { hook: hk }));
      }
    } catch (err) {
      ed.setHint(`Cable path: ${err?.message ?? err}`);
      return true;
    }
    this.hint();
    this.draw();
    this.drawHover();
    return true;
  }

  key(e) {
    if (this.onCable && pickKeyAction(e) === 'cancel') return this.armOnCable(null), true;
    if (!this.active) return false;
    const act = pickKeyAction(e);
    if (act === 'cancel') {
      this.cancel();
      this.ed.setHint(null);
      return true;
    }
    if (act === 'finish') {
      e.preventDefault?.();
      this.finish();
      return true;
    }
    if (act === 'removeLast') {
      e.preventDefault?.();
      this.removeLast();
      return true;
    }
    return false;
  }

  removeLast() {
    this.picker.removeLast();
    this.hint();
    this.draw();
    this.drawHover();
  }

  /** The editor's mode changed: the tool stops outside Edit world. */
  setMode(m) {
    if (m !== 'edit' && this.active) this.cancel();
    if (m !== 'edit' && this.onCable) this.armOnCable(null);
  }

  finish() {
    const ed = this.ed;
    if (this.lay === 'hang' && this.nodes.length === 1) return this.finishHanging();
    if (this.lay === 'hang' && this.nodes.length >= 2) return this.finishHanging();
    if (this.nodes.length < 2) {
      this.cancel();
      ed.setHint('A cable needs at least two path nodes. Click the 🔌 Cable button again to start.');
      return null;
    }
    const C = ed.ctx;
    const h = C.scene?.world?.h ?? C.sim?.world?.h ?? 0.25;
    const nodes = this.nodes.map((n) => ({ ...n, point: n.point.slice() }));
    const node = cableObjectFromStrands([{ path: nodes }], h, newCableOptions(this.style));
    this.cancel();
    ed.snapshot();
    C.scene.objects.push(node);
    resolveCableSources(C.scene, h);
    ed.selectNode(node);
    ed.rebuild();
    const kinds = [...new Set(nodes.map((n) => cableNodeKind(n)))].join(', ');
    ed.setHint(`Cable added: ${node.cable.strands[0].path.length} nodes (${kinds}), ${pathLength(nodes.map((q) => q.point)).toFixed(2)} m. Its kind, profile, material, diameter, slack and hooks are in Properties; Play makes it sag and swing.`);
    return node;
  }

  /** Finish a hanging cable (FEAT-398): between its anchors in its catenary, or from one anchor down. */
  finishHanging() {
    const ed = this.ed, C = ed.ctx;
    const h = C.scene?.world?.h ?? C.sim?.world?.h ?? 0.25;
    const nodes = this.nodes.map((n) => ({ ...n, point: n.point.slice() }));
    let node;
    try {
      node = createHangingCable(C.scene, { anchors: nodes, hangSlack: this.hang.slack, drop: this.hang.drop, ...(this.hang.length > 0 ? { length: this.hang.length } : {}), coil: this.hang.coil }, h);
    } catch (err) {
      ed.setHint(`Hanging cable: ${err?.message ?? err}`);
      return null;
    }
    Object.assign(node.params, newCableOptions(this.style), { name: node.params.name });
    this.cancel();
    ed.snapshot();
    C.scene.objects.push(node);
    resolveCableSources(C.scene, h);
    ed.selectNode(node);
    ed.rebuild();
    ed.setHint(nodes.length === 1 ? `Hanging cable added: from one anchor, ${this.hang.drop} m down${this.hang.length > 0 ? `, ${this.hang.length} m long${this.hang.coil ? ' (the rest coiled at its foot)' : ''}` : ''}. Play makes it swing.` : `Hanging cable added between ${nodes.length} anchors, ${Math.round(this.hang.slack * 100)} % slack a span. Play makes it sag and swing.`);
    return node;
  }

  /**
   * The edges under the pointer (FEAT-397): the drawn mesh hit there read for its edges (objects/cableShapes.js
   * meshEdges, round the click), else the object's own edges or its box (edgesOf). → { verts, edges, adj } or null.
   */
  edgesAt(e, p, target) {
    const ed = this.ed, C = ed.ctx, v = C.view;
    const h = C.scene?.world?.h ?? C.sim?.world?.h ?? 0.25;
    const R = SHAPE_RULES.edges;
    const skip = new Set([this.group, this.hoverGroup, this.hoverBox, ed.curves?.group].filter(Boolean));
    const meshes = [];
    v.root.traverseVisible?.((o) => {
      if (skip.has(o) || (o.parent && skip.has(o.parent))) return;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position) meshes.push(o);
    });
    const hit = v.raycaster ? v.raycaster.intersectObjects(meshes, false).find((q) => {
      const l = v.root.worldToLocal(q.point.clone());
      return Math.hypot(l.x - p[0], l.y - p[1], l.z - p[2]) <= R.radius / 2;
    }) : null;
    if (hit) {
      const M = new THREE.Matrix4().copy(v.root.matrixWorld).invert().multiply(hit.object.matrixWorld);
      const q = new THREE.Vector3();
      const geo = hit.object.geometry;
      const E = meshEdges(geo.attributes.position.array, geo.index?.array ?? null, { near: p, featureAngle: this.allEdges ? 0 : R.featureAngle, toWorld: (a) => (q.set(a[0], a[1], a[2]).applyMatrix4(M), [q.x, q.y, q.z]) });
      if (E.edges.length) return E;
    }
    if (target && !isGroundTarget(target)) {
      const E = edgesFromSegments(edgesOf(target, h));
      if (E.edges.length) return E;
    }
    return null;
  }

  /* ---------------- on a selected cable: hooks by clicking (FEAT-407), a point attached (FEAT-404) ---------------- */

  /** Start clicking on a cable: mode 'hook' (a click on it adds a hook there, on a hook removes it) or 'attach' (its node index: the next click on an object attaches it). */
  armOnCable(node, mode, opts = {}) {
    if (this.active) this.cancel();
    this.onCable = node ? { node, mode, type: opts.type ?? 'anchor', load: opts.load ?? SHAPE_RULES.hooks.load, strand: opts.strand ?? 0, index: opts.index ?? 0 } : null;
    this.cv.style.cursor = this.onCable ? 'crosshair' : '';
    this.drawOnCable();
    if (this.onCable) this.ed.setHint(mode === 'hook' ? `🪝 Hooks on ${node.params?.name ?? 'the cable'}: click on the cable to hook it there (${this.onCable.type}${this.onCable.type === 'load' ? ` ${this.onCable.load} kg` : ''}), click a hook to take it off · Esc: done` : `📎 Click the object to attach node ${this.onCable.index + 1} to (where you click) · Esc: cancel`);
    else this.ed.setHint(null);
    return this.onCable;
  }

  /** The selected cable's strands in the world (resolved): [[x, y, z], …] each. */
  cableWorldStrands(node) {
    const C = this.ed.ctx;
    const h = C.scene?.world?.h ?? C.sim?.world?.h ?? 0.25;
    const r = resolveCableNode(node, C.scene, h);
    return (r?.cable?.strands ?? []).map((S) => S.path.map((n) => cableLocalToWorld(r, n.point, h)));
  }

  cableClick(e) {
    const O = this.onCable, ed = this.ed, C = ed.ctx, S = C.scene;
    const h = S.world?.h ?? C.sim?.world?.h ?? 0.25;
    if (!S.objects.includes(O.node) && !ed.entries?.().some((q) => q.node === O.node)) return void this.armOnCable(null), false;
    const HK = SHAPE_RULES.hooks;
    try {
      if (O.mode === 'attach') {
        const hit = C.view.pick(e.clientX, e.clientY);
        const target = hit ? this.objectAtHit(hit) : null;
        if (!target || isGroundTarget(target) || target === O.node) {
          ed.setHint('📎 Attach: click an object (not the ground). Esc: cancel.');
          return true;
        }
        const pk = this.partAt(this.entryAtHit(hit)?.index, hit.point);
        ed.snapshot();
        const r = attachCablePoint(O.node, S, { strand: O.strand, point: O.index, object: objectRef(S, target), at: hit.point.slice(), ...(pk ? { part: pk.part, partLocal: pk.partLocal } : {}) }, h);
        this.armOnCable(null);
        resolveCableSources(S, h);
        ed.rebuild();
        ed.setHint(`📎 Node ${r.index + 1} attached to ${target.params?.name ?? target.type}${pk ? ` (its part ${pk.part})` : ''}: it follows it when it moves.`);
        return true;
      }
      // hook: the nearest strand on the screen, its node when within nodePx, else the point there
      const v = C.view;
      const rect = v.renderer.domElement.getBoundingClientRect();
      const strands = this.cableWorldStrands(O.node);
      let best = null;
      strands.forEach((pts, k) => {
        const scr = toScreen(pts, v.camera, v.root, rect);
        scr.forEach((q, i) => {
          if (!q) return;
          const d = Math.hypot(q[0] - e.clientX, q[1] - e.clientY);
          if (d <= HK.nodePx && (!best || best.node === undefined || d < best.d)) best = { d, strand: k, node: i };
        });
        if (best?.node !== undefined) return;
        const near = screenNearest(pts, v.camera, v.root, rect, e.clientX, e.clientY);
        if (near && near.d <= HK.pickPx && (!best || near.d < best.d)) best = { d: near.d, strand: k, point: near.point };
      });
      if (!best) {
        ed.setHint('🪝 Click on the cable (or on a hook to take it off). Esc: done.');
        return true;
      }
      const path = O.node.cable.strands[best.strand].path;
      const n = best.node !== undefined ? path[best.node] : null;
      ed.snapshot();
      if (n && (n.hook && n.hook.type !== 'free')) {
        const r = removeCableHookAt(O.node, { strand: best.strand, point: best.node }, h);
        ed.setHint(`🪝 Hook taken off node ${r.index + 1}${r.removed === 'node' ? ' (and the node put in for it)' : r.removed === 'free' ? ' (it hangs free there)' : ' (a plain anchor again)'}.`);
      } else {
        const at = n ? cableLocalToWorld(O.node, n.point, h) : best.point;
        const r = insertCableHook(O.node, { strand: best.strand, near: at, type: O.type, ...(O.type === 'load' ? { load: O.load } : {}) }, h);
        ed.setHint(`🪝 A ${O.type} hook at node ${r.index + 1}${r.added ? ' (put in there)' : ''}.`);
      }
      resolveCableSources(S, h);
      ed.rebuild();
      this.drawOnCable();
    } catch (err) {
      ed.setHint(`Cable: ${err?.message ?? err}`);
    }
    return true;
  }

  /** The cable being hooked: its nodes and their hooks drawn (the handles). */
  drawOnCable() {
    const g = this.group;
    for (const c of [...g.children]) {
      g.remove(c);
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    const O = this.onCable;
    if (!O) return;
    const N = RULES.nodes, HK = RULES.hooks;
    const strands = this.cableWorldStrands(O.node);
    const r = O.node.cable?.strands ?? [];
    strands.forEach((pts, k) => {
      pts.forEach((p, i) => {
        const n = r[k]?.path?.[i];
        const hk = n?.hook;
        const size = hk ? HK.sizes[hk.type] ?? HK.sizes.other : N.size * 0.6;
        const m = new THREE.Mesh(hk?.type === 'object' ? new THREE.BoxGeometry(size, size, size) : new THREE.SphereGeometry(size, 10, 8), new THREE.MeshBasicMaterial({ color: colour(hk ? HK.colours[hk.type] ?? HK.colours.other : N.colours.point), depthTest: false, transparent: true, opacity: 0.95 }));
        m.position.set(...p);
        m.renderOrder = 11;
        g.add(m);
      });
    });
  }

  /**
   * The tool's settings in the Properties pane while it is on (editor.js buildProps): node kind, hook,
   * load (a load hook only), the new cable's kind, profile, material, diameter and slack, and its actions.
   */
  folder(gui) {
    const R = RULES.ranges;
    gui.title?.('🔌 Cable tool');
    this.ctrls = [];
    const keep = (c) => (this.ctrls.push(c), c);
    const f = gui.addFolder('Cable tool');
    const self = this;
    const info = {
      get path() {
        return self.picker.summary();
      },
    };
    this.countCtrl = keep(f.add(info, 'path').name('Path').disable());
    keep(f.add(this, 'nodeKind', PICK_KINDS).name('Node kind (auto: attach on an object, point elsewhere)').onChange((v) => this.setNodeKind(v)));
    keep(f.add(this, 'hookType', HOOK_TYPES).name('Hook (auto: object on an object, anchor elsewhere)').onChange((v) => this.setHookType(v)));
    this.loadCtrl = keep(f.add(this, 'hookLoad', ...R.hookLoad).name('Load (kg)').onFinishChange((v) => this.setHookLoad(v)));
    // (WP-CABLES3: a curve followed between two of its points; edges alone, in a chain or a loop; laid hanging)
    keep(f.add(this, 'followCurve').name('Curve: follow it between two points'));
    keep(f.add(this, 'edgeMode', EDGE_MODES).name('Edges: one edge, its chain or its loop'));
    keep(f.add(this, 'allEdges').name('Edges: every edge (a terrain’s grid), not only the bends'));
    keep(f.add(this, 'toPart').name('Attach: to the part clicked (a mast, a door, a limb), not the whole'));
    const fl = gui.addFolder('Lay (straight or hanging)');
    keep(fl.add(this, 'lay', LAY_KINDS).name('Lay it (hang: one anchor is enough)'));
    keep(fl.add(this.hang, 'slack', ...R.hangSlack).name('Hang: slack (a share of each span)'));
    keep(fl.add(this.hang, 'drop', ...R.hangDrop).name('One anchor: its drop (m)'));
    keep(fl.add(this.hang, 'length', ...R.hangLength).name('One anchor: its length (m; 0: the drop)'));
    keep(fl.add(this.hang, 'coil').name('One anchor: the rest coiled at its foot'));
    const fs = gui.addFolder('New cable');
    keep(fs.add(this.style, 'kind', CABLE_KINDS).name('Kind'));
    keep(fs.add(this.style, 'profile', CABLE_PROFILES).name('Drawn profile'));
    keep(fs.add(this.style, 'material', CABLE_MATERIALS).name('Material'));
    keep(fs.add(this.style, 'diameter', ...R.diameter).name('Diameter (m; 0: the kind’s)'));
    keep(fs.add(this.style, 'slack', ...R.slack).name('Extra length (slack, m)'));
    const act = { finish: () => this.finish(), removeLast: () => this.removeLast(), cancel: () => (this.cancel(), this.ed.setHint(null)) };
    gui.add(act, 'finish').name('✔ Finish the cable (Enter, double click)');
    gui.add(act, 'removeLast').name('⌫ Remove the last node (Backspace)');
    gui.add(act, 'cancel').name('✕ Cancel (Esc)');
    this.syncProps();
    return f;
  }

  draw() {
    const g = this.group;
    for (const c of [...g.children]) {
      g.remove(c);
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    this.countCtrl?.updateDisplay?.();
    if (!this.active || !this.nodes.length) return;
    const N = RULES.nodes;
    const pts = this.points;
    if (pts.length >= 2) {
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p)));
      const mat = new THREE.LineBasicMaterial({ color: colour(N.pathColour), depthTest: false, transparent: true, opacity: 0.95 });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 9;
      g.add(line);
    }
    const geo = new THREE.SphereGeometry(N.size, 10, 8);
    const mats = {};
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const kind = cableNodeKind(n);
      const mat = (mats[kind] ??= new THREE.MeshBasicMaterial({ color: colour(N.colours[kind] ?? N.colours.point), depthTest: false, transparent: true, opacity: 0.95 }));
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pts[i]);
      m.renderOrder = 10;
      g.add(m);
      // (a hook marker as a small ring beside the node: load is bigger, object is a box, free is thin)
      if (n.hook) {
        const hk = n.hook;
        const HK = RULES.hooks;
        const size = HK.sizes[hk.type] ?? HK.sizes.other;
        const hgeo = hk.type === 'object' ? new THREE.BoxGeometry(size, size, size) : new THREE.TorusGeometry(size, HK.ring, 6, 12);
        const hmat = new THREE.MeshBasicMaterial({ color: colour(HK.colours[hk.type] ?? HK.colours.other), depthTest: false, transparent: true, opacity: 0.95 });
        const hm = new THREE.Mesh(hgeo, hmat);
        hm.position.set(pts[i][0], pts[i][1] + HK.lift, pts[i][2]);
        hm.renderOrder = 11;
        g.add(hm);
      }
    }
  }
}

export { CableTool as CablePathTool, CableTool as PathPickerTool };
