/**
 * The 🔌 Cable path picker tool (FEAT-394..398): draw a cable in Edit world with one path-picking
 * tool. A node can be picked as:
 *   Point    a point on the geometry clicked (a plain anchor)
 *   Attach   a point attached to an object (follows that object; object hook by default)
 *   Curve    a point at t along a curve/path object in the scene (follows the curve)
 *   Edges    the two vertices of the nearest edge of an object (follows the object)
 *   Surface  a point on the surface clicked (follows the object or stays on the plane)
 * Each node can get a hook (auto: anchor, or object for Attach; or anchor, load, object, free, none).
 *
 *  - Click: add the picked node (Edges adds its two end vertices).
 *  - Backspace / Delete: removes the last node.
 *  - Enter: finishes the cable (at least two nodes): a `cable` scene object
 *    (models/cable.js) with each node's source/attach kept and resolved (models/cableSources.js).
 *  - Esc: cancels.
 *
 * The cable is drawn by the line simulation and render/ropes.js; this tool shows the picked nodes
 * and path while drawing.
 */
import * as THREE from 'three';
import { el } from '../ui/dom.js';
import { cableObjectFromStrands, pathLength } from '../models/cable.js';
import { CABLE_NODE_KINDS as NODE_KINDS, cableNodeKind, curvePointsOf, nearestOnPolyline, edgesOf, nearestEdge, pointNode, attachNode, curveNode, edgesNodes, surfaceNode, pickerHook, sceneCurves, objectRef, resolveCableSources } from '../models/cableSources.js';

const NODE_COLOURS = { point: 0xffb347, attach: 0x63e06b, curve: 0x39d5ff, edges: 0xff6ad5, surface: 0xb78cff };

export class CableTool {
  constructor(ed) {
    this.ed = ed;
    this.nodes = [];
    this.active = false;
    this.nodeKind = 'point';
    this.hookType = 'auto';
    this.hookLoad = 10;
    const v = ed.ctx.view;
    this.group = new THREE.Group();
    this.group.renderOrder = 8;
    v.root.add(this.group);
    this.btn = el('button', { class: 'cableTool', title: 'Draw a cable with the path picker: choose point, attach, curve, edges or surface nodes and a hook; click for each node, Enter to finish, Backspace to remove the last node, Esc to cancel', onclick: () => this.toggle() }, '🔌 Cable');
    this.kindSel = el(
      'select',
      { class: 'cableKind', title: 'Path node kind: point, attach, curve, edges or surface', onchange: (e) => this.setNodeKind(e.target.value) },
      ...NODE_KINDS.map((k) => el('option', { value: k, selected: k === this.nodeKind }, `Node: ${k}`)),
    );
    this.hookSel = el(
      'select',
      { class: 'cableHook', title: 'Hook for each new node (auto: anchor, or object for attach)', onchange: (e) => this.setHookType(e.target.value) },
      ...['auto', 'anchor', 'load', 'object', 'free', 'none'].map((k) => el('option', { value: k, selected: k === this.hookType }, `Hook: ${k}`)),
    );
    this.loadInp = el('input', { class: 'cableLoad', type: 'number', min: 0, step: 1, value: String(this.hookLoad), title: 'Load for a load hook (kg)', onchange: (e) => this.setHookLoad(e.target.value) });
    this.bar = el('span', { class: 'cableBar' }, this.btn, this.kindSel, this.hookSel, this.loadInp);
    (ed.sceneTools ?? ed.bar).append(this.bar);
    this.cv = v.renderer.domElement;
  }

  /** The picked world points (for hints and drawing). */
  get points() {
    return this.nodes.map((n) => n.point);
  }

  setNodeKind(kind) {
    if (!NODE_KINDS.includes(kind)) return;
    this.nodeKind = kind;
    if (this.kindSel) this.kindSel.value = kind;
    this.hint();
    this.draw();
  }

  setHookType(type) {
    this.hookType = type;
    if (this.hookSel) this.hookSel.value = type;
    if (this.loadInp) this.loadInp.hidden = type !== 'load';
    this.hint();
  }

  setHookLoad(kg) {
    const v = +kg;
    this.hookLoad = Number.isFinite(v) && v >= 0 ? v : 10;
    if (this.loadInp) this.loadInp.value = String(this.hookLoad);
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
    ed.palette.hidden = true;
    this.active = true;
    this.nodes = [];
    this.btn.classList.add('on');
    this.cv.style.cursor = 'crosshair';
    if (this.loadInp) this.loadInp.hidden = this.hookType !== 'load';
    this.hint();
    this.draw();
  }

  cancel() {
    if (!this.active && !this.nodes.length) return;
    this.active = false;
    this.nodes = [];
    this.btn.classList.remove('on');
    this.cv.style.cursor = '';
    this.hint();
    this.draw();
  }

  hint() {
    const ed = this.ed;
    if (!this.active) return;
    const n = this.nodes.length;
    const modes = { point: 'click geometry', attach: 'click an object to attach to', curve: 'click near a curve or path object', edges: 'click an object near an edge', surface: 'click a surface' };
    ed.setHint(
      ed.mode === 'edit'
        ? `Cable path [${this.nodeKind}]${this.hookType === 'auto' ? '' : `, hook ${this.hookType}${this.hookType === 'load' ? ` ${this.hookLoad} kg` : ''}`}: ${modes[this.nodeKind]} (${n} node${n === 1 ? '' : 's'}${n >= 2 ? `, ${pathLength(this.points).toFixed(2)} m` : ''}) · Enter: finish · Backspace: remove the last · Esc: cancel`
        : undefined,
    );
  }

  /** The scene object a pick landed on (from its voxel owner), or null. */
  objectAtHit(hit) {
    const ed = this.ed;
    const w = ed.ctx.sim?.world;
    if (!w || hit?.voxel == null || hit.voxel < 0) return null;
    const k = w.owner?.[hit.voxel];
    return k >= 0 ? ed.entries?.()[k]?.node ?? null : null;
  }

  /** A click in the view while the tool is on: adds the node(s) picked for the current node kind. */
  click(e) {
    if (!this.active || this.ed.mode !== 'edit') return false;
    const ed = this.ed, C = ed.ctx, S = C.scene;
    const h = S.world?.h ?? C.sim?.world?.h ?? 0.25;
    const hit = C.view.pick(e.clientX, e.clientY);
    if (!hit?.point) return true;
    const p = [+hit.point[0].toFixed(4), +hit.point[1].toFixed(4), +hit.point[2].toFixed(4)];
    const target = this.objectAtHit(hit);
    const ref = target ? objectRef(S, target) ?? target.params?.name ?? null : null;
    const kind = this.nodeKind;
    const hk = pickerHook(kind, ref, this.hookType, this.hookLoad);
    try {
      if (kind === 'attach') {
        if (!target) {
          ed.setHint('Attach: click an object or geometry to attach the node to.');
          return true;
        }
        this.nodes.push(attachNode(S, p, ref, h, { hook: hk ?? { type: 'object', object: ref }, part: hit.voxel }));
      } else if (kind === 'curve') {
        // (the clicked curve object, or the nearest curve object in the scene)
        let best = null;
        const curves = sceneCurves(S, h);
        for (const c of curves) {
          if (target && c.node === target) {
            const near = nearestOnPolyline(c.points, p);
            if (near && (!best || near.distance < best.distance)) best = { ...near, ref: c.ref };
          }
        }
        if (!best) for (const c of curves) {
          const near = nearestOnPolyline(c.points, p);
          if (near && (!best || near.distance < best.distance)) best = { ...near, ref: c.ref };
        }
        if (!best) {
          ed.setHint('Curve: no curve or path object in the scene. Add one with a params.curve/path points list, or use another node kind.');
          return true;
        }
        this.nodes.push(curveNode(S, best.ref, best.t, h, { hook: hk }));
      } else if (kind === 'edges') {
        if (!target) {
          ed.setHint('Edges: click an object (its edges, or its box when it has none).');
          return true;
        }
        const edges = edgesOf(target, h);
        const near = nearestEdge(edges, p);
        if (!near) {
          ed.setHint('Edges: that object has no edges.');
          return true;
        }
        const pair = edgesNodes(S, ref, near.index, h, { hook: hk });
        for (const q of pair) {
          const last = this.nodes[this.nodes.length - 1];
          if (!last || Math.hypot(last.point[0] - q.point[0], last.point[1] - q.point[1], last.point[2] - q.point[2]) > 1e-4) this.nodes.push(q);
        }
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
    return true;
  }

  key(e) {
    if (!this.active) return false;
    if (e.code === 'Escape') {
      this.cancel();
      this.ed.setHint(null);
      return true;
    }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault?.();
      this.finish();
      return true;
    }
    if (e.code === 'Backspace' || e.code === 'Delete') {
      e.preventDefault?.();
      this.nodes.pop();
      this.hint();
      this.draw();
      return true;
    }
    return false;
  }

  /** 1..5 on the keyboard pick the node kind (while the tool is on). */
  setMode(m) {
    if (m !== 'edit' && this.active) this.cancel();
  }

  finish() {
    const ed = this.ed;
    if (this.nodes.length < 2) {
      this.cancel();
      ed.setHint('A cable needs at least two path nodes. Click the 🔌 Cable button again to start.');
      return;
    }
    const C = ed.ctx;
    const h = C.scene?.world?.h ?? C.sim?.world?.h ?? 0.25;
    const nodes = this.nodes.map((n) => ({ ...n, point: n.point.slice() }));
    const node = cableObjectFromStrands([{ path: nodes }], h, {});
    this.cancel();
    ed.snapshot();
    C.scene.objects.push(node);
    resolveCableSources(C.scene, h);
    ed.selectNode(node);
    ed.rebuild();
    const kinds = [...new Set(nodes.map((n) => cableNodeKind(n)))].join(', ');
    ed.setHint(`Cable added: ${node.cable.strands[0].path.length} nodes (${kinds}), ${pathLength(this.points.length ? this.points : nodes.map((q) => q.point)).toFixed(2)} m. Change its kind, width, profile and slack in Properties; Play makes it sag and swing.`);
  }

  draw() {
    const g = this.group;
    for (const c of [...g.children]) {
      g.remove(c);
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    if (!this.active || !this.nodes.length) return;
    const pts = this.points;
    if (pts.length >= 2) {
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p)));
      const mat = new THREE.LineBasicMaterial({ color: 0x39d5ff, depthTest: false, transparent: true, opacity: 0.95 });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 9;
      g.add(line);
    }
    const geo = new THREE.SphereGeometry(0.055, 10, 8);
    const mats = {};
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const kind = cableNodeKind(n);
      const mat = (mats[kind] ??= new THREE.MeshBasicMaterial({ color: NODE_COLOURS[kind] ?? 0xffb347, depthTest: false, transparent: true, opacity: 0.95 }));
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pts[i]);
      m.renderOrder = 10;
      g.add(m);
      // (a hook marker as a small ring beside the node: load is bigger, object is a box, free is thin)
      if (n.hook) {
        const hk = n.hook;
        const size = hk.type === 'load' ? 0.085 : hk.type === 'free' ? 0.035 : 0.065;
        const hgeo = hk.type === 'object' ? new THREE.BoxGeometry(size, size, size) : new THREE.TorusGeometry(size, 0.014, 6, 12);
        const hmat = new THREE.MeshBasicMaterial({ color: hk.type === 'load' ? 0xffe14d : hk.type === 'free' ? 0x9aa0a6 : hk.type === 'object' ? 0x63e06b : 0xffffff, depthTest: false, transparent: true, opacity: 0.95 });
        const hm = new THREE.Mesh(hgeo, hmat);
        hm.position.set(pts[i][0], pts[i][1] + 0.08, pts[i][2]);
        hm.renderOrder = 11;
        g.add(hm);
      }
    }
  }
}

export { CableTool as CablePathTool, CableTool as PathPickerTool };
