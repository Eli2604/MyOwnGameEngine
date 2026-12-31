/**
 * Drawing patrols (ai/patrol.js) in Edit world: with a squad, a guard post (enemy) or a soldier
 * squad on patrol (campPatrol) selected, its patrol path and patrol area are drawn on the ground
 * in the view and edited there, as the terrain's areas are (editor/terrainPanel.js):
 *
 *  - the path: a line over the ground through its waypoints (numbered handles), an arrow on each
 *    leg the way they walk it (both ways: back and forth; the leg back to the start dashed: a
 *    loop), a ring round a waypoint where they stop;
 *  - the area: its outline, a handle on each corner.
 *  - ✎ Draw path / ✎ Draw area (in the properties' Patrol folder): each click on the ground adds a
 *    waypoint at the end of the path (an area: a corner into its nearest edge); a click on a leg
 *    or an edge puts a point in there. Enter or Esc ends drawing.
 *  - A handle: click it to pick it (its options in the properties: pause, look round, stance,
 *    pace of the leg to it), drag it to move it; Del deletes the picked point; Esc lets go of it.
 *  - ▭ Rect / ◯ Circle: a rectangular or round area (a polygon of 16 corners) round the squad.
 *  - ◇ Patrols (in the mode bar): every squad's path and area in the view, in Edit (from the
 *    scene) and in Play (a debug overlay, from the guards' patrols in the world as they are).
 *
 *  - Home: round it, or a place in the world (FEAT-232): a terrain ◩ area the squad, guard post, camp
 *    patrol or placed group keeps to (its `homeArea`, ai/placeAreas.js), picked from the scene's areas
 *    or made with ◩ New place (a Place area round it, then the Terrain mode's Areas tool on it); the
 *    linked area is drawn in the view (green) with the object selected.
 *
 * The path and the area are the object's params (text, its own frame: they move and turn with it),
 * so every change is a change of the scene: undo, redo, saved with it, and it is rebuilt.
 */
import * as THREE from 'three';
import { parsePath, formatPath, formatPoly, insertPoint, deletePoint, movePoint, insertIndex, nearestSegment, rectPoly, circlePoly, PACES } from '../ai/patrol.js';
import { terrainFrame, PLACE_PRESET } from './terrainPanel.js';
import { sceneAreaList, worldPlaces, findPlace } from '../ai/placeAreas.js';
import { DEFAULT_AREAS, newArea, newAreaId } from '../world/gen/terrain/terrain.js';
import { routeFilm } from '../cinema/routeFilm.js';
import { migrateMovie } from '../cinema/timeline.js';
import { groundAt } from '../sim/ground.js';
import { el } from '../ui/dom.js';

/**
 * What each kind of object has drawn (PLAN3 T): where its path and area are kept, in which frame,
 * and what a point of it says.
 *  - squads, guard posts, camp patrols: the patrol path and area (ai/patrol.js), their own frame;
 *  - a dragon: its round (`route`, ai/dragon.js: "x,z act" in the world's metres: rest, climb,
 *    sniff, fly, fight) and the area it roams (`roamArea`);
 *  - a vehicle (car, jeep, the SUV, the tank, the rocket truck): its route (`lap`, sim/cars.js:
 *    [[x, z, speed m/s, 'drift' | 'ram'], …] from where it stands, turned with it), driven round in
 *    Play by the first of its crew (one is put at the wheel when a route is drawn);
 *  - a boat (rowing boat, motor boat, canoe, sailing dinghy): its route the same way (`lap`), its
 *    patrol (sim/boatPatrol.js): its helmsman takes it round and back to its berth.
 */
const DRAGON_ACTS = ['', 'rest', 'climb', 'sniff', 'fly', 'fight'];
const KINDS = {
  squad: { path: 'patrolPath', area: 'patrolArea', frame: 'object', what: 'Patrol', point: 'waypoint' },
  dragon: { path: 'route', area: 'roamArea', frame: 'world', what: 'Round', point: 'stop' },
  vehicle: { path: 'lap', area: null, frame: 'object', what: 'Route', point: 'waypoint' },
};
const KIND_OF = { squad: 'squad', enemy: 'squad', campPatrol: 'squad', agentGroup: 'squad', dragon: 'dragon', car: 'vehicle', suv: 'vehicle', tank: 'vehicle', rocketTruck: 'vehicle', motorcycle: 'vehicle', rowBoat: 'vehicle', motorBoat: 'vehicle', canoe: 'vehicle', sailBoat: 'vehicle' };
/** The models that have a drawn path (and area). */
export const PATROL_TYPES = Object.fromEntries(Object.keys(KIND_OF).map((t) => [t, 1]));
export const kindOf = (type) => KINDS[KIND_OF[type]] ?? null;
const r1 = (v) => Math.round(v * 10) / 10;
/** A drawn path's points from the params ([{ p: [x, z], …its options }]). */
export function readPath(ob) {
  const K = kindOf(ob.type), p = ob.params ?? {};
  if (!K) return [];
  if (K === KINDS.vehicle)
    return (Array.isArray(p.lap) ? p.lap : []).filter((q) => Array.isArray(q) && q.length >= 2).map(([x, z, speed = 10, ...f]) => ({ p: [x, z], speed: r1(speed * 3.6), drift: f.includes('drift'), ram: f.includes('ram') }));
  if (K === KINDS.dragon)
    return String(p.route ?? '')
      .split(';')
      .map((s) => s.trim().match(/^(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*(.*)$/))
      .filter(Boolean)
      .map((m) => ({ p: [+m[1], +m[2]], act: DRAGON_ACTS.find((a) => a && m[3].toLowerCase().split(/[\s,]+/).includes(a)) ?? '' }));
  return parsePath(p.patrolPath);
}
/** Write a drawn path back into the params. */
export function writePath(ob, W) {
  const K = kindOf(ob.type), p = (ob.params ??= {});
  if (K === KINDS.vehicle) {
    p.lap = W.map((w) => [r2(w.p[0]), r2(w.p[1]), r1((w.speed ?? 36) / 3.6), ...(w.drift ? ['drift'] : []), ...(w.ram ? ['ram'] : [])]);
    // (someone at the wheel to drive it round)
    if (W.length && !(p.crewMen > 0)) p.crewMen = 1;
  } else if (K === KINDS.dragon) p.route = W.map((w) => [`${r2(w.p[0])},${r2(w.p[1])}`, w.act ?? ''].filter(Boolean).join(' ')).join('; ');
  else p.patrolPath = formatPath(W);
}
const PATH_COLOR = 0x4fc3ff;
const AREA_COLOR = 0xffd54a;
const PLACE_COLOR = 0x6fdc7a;
const PICK_COLOR = 0xff8a3d;
const SHOW_KEY = 'fireEditor.showPatrols';
const r2 = (v) => +(+v).toFixed(2);


/**
 * A patrol drawn into a group (world points): path [[x, y, z]…] with its order and stops, area
 * [[x, y, z]…]; pick { kind, i } lights a handle; handles false: lines only (all squads').
 */
export function drawPatrol(group, { path = [], order = 'loop', stops = [], area = [], pick = null, handles = true, dim = false }) {
  const op = dim ? 0.45 : 1;
  const line = (pts, color, loop = false, dashed = false) => {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p)));
    const m = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.5, gapSize: 0.35, depthTest: false, transparent: true, opacity: op }) : new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: op });
    const o = loop ? new THREE.LineLoop(g, m) : new THREE.Line(g, m);
    if (dashed) o.computeLineDistances();
    o.renderOrder = 7;
    group.add(o);
  };
  const mesh = (geo, color, p, o = 1) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: op * o }));
    m.position.set(...p);
    m.renderOrder = 8;
    group.add(m);
    return m;
  };
  const arrow = (a, b, color) => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = d.length();
    if (L < 0.5) return;
    const m = mesh(new THREE.ConeGeometry(0.22, 0.6, 10), color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  if (area.length) {
    if (area.length >= 2) line(area, AREA_COLOR, area.length >= 3);
    if (handles) area.forEach((p, i) => mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), pick?.kind === 'area' && pick.i === i ? PICK_COLOR : AREA_COLOR, p));
  }
  if (path.length) {
    if (path.length >= 2) line(path, PATH_COLOR);
    // the leg back to the start: dashed (a loop)
    if (order === 'loop' && path.length >= 3) line([path[path.length - 1], path[0]], PATH_COLOR, false, true);
    for (let i = 0; i + 1 < path.length; i++) {
      arrow(path[i], path[i + 1], PATH_COLOR);
      if (order === 'pingpong') arrow(path[i + 1], path[i], 0x2a8fd0);
    }
    if (order === 'loop' && path.length >= 3) arrow(path[path.length - 1], path[0], PATH_COLOR);
    path.forEach((p, i) => {
      const on = pick?.kind === 'path' && pick.i === i;
      if (handles || i === 0) mesh(new THREE.SphereGeometry(i === 0 ? 0.32 : 0.26, 14, 10), on ? PICK_COLOR : i === 0 ? 0xffffff : PATH_COLOR, p);
      // a stop: a ring round it (orange: crouched)
      if (stops[i]?.pause > 0) {
        const ring = mesh(new THREE.RingGeometry(0.5, 0.62, 24), stops[i].stance === 'crouch' ? PICK_COLOR : 0xffffff, p, 0.8);
        ring.rotation.x = -Math.PI / 2;
        ring.material.side = THREE.DoubleSide;
      }
    });
  }
}

export class PatrolEditing {
  constructor(ed) {
    this.ed = ed;
    this.tool = null; // 'path' | 'area': clicks on the ground add points
    this.pick = null; // the picked point: { kind: 'path' | 'area', i }
    this.handles = []; // [{ kind, i, p: world }] of the selected object
    try {
      this.showAll = localStorage.getItem(SHOW_KEY) === '1';
    } catch {
      this.showAll = false;
    }
    const v = ed.ctx.view;
    this.group = new THREE.Group();
    v.root.add(this.group);
    // the toggle: every squad's patrol in the view (Edit), a debug overlay (Play); Terrain mode always shows them
    this.btn = el('button', { class: 'patrols', title: "Show every squad's patrol path and area in the view (Edit; in Play: a debug overlay). Terrain mode always shows them", onclick: () => this.toggleAll() }, '◇ Patrols');
    (ed.sceneTools ?? ed.bar).append(this.btn); // (the Scene module's tools: editor/topBar.js)
    this.btn.classList.toggle('on', this.showAll);
    // handles: a press on one picks it and drags it (not the orbit, not the gizmo, not a pick)
    const cv = v.renderer.domElement;
    window.addEventListener('pointerdown', (e) => this.down(e), true);
    window.addEventListener('pointermove', (e) => this.drag?.move(e), true);
    window.addEventListener('pointerup', (e) => this.drag?.up(e), true);
    this.cv = cv;
    // redrawn when the world is rebuilt behind the editor's back (a restart, a scene, Play)
    this.ed.life.every(500, () => {
      const m = this.ed.mode;
      if ((m === 'edit' || m === 'terrain' || (m === 'play' && this.showAll)) && this.drawnWorld?.deref() !== this.ed.ctx.sim?.world) this.draw();
    });
  }

  /* ---------------- the selected object ---------------- */
  /** The selected object if it patrols: its node, its frame in the world, its path and area. */
  target() {
    const ed = this.ed;
    const ob = ed.node();
    return ob && PATROL_TYPES[ob.type] ? this.of(ob, ed.sel) : null;
  }
  of(ob, k) {
    const w = this.ed.ctx.sim.world;
    const origin = w.origins?.[k];
    if (!origin) return null;
    ob.params ??= {};
    const K = kindOf(ob.type);
    // (the world's metres for a dragon's round; the object's own frame for the rest)
    const frame = K.frame === 'world' ? { toWorld: (x, y, z) => [x, y, z], toLocal: (x, y, z) => [x, y, z] } : terrainFrame(w.objectTree?.[k]?.rec ?? ob, origin);
    // (an area being drawn keeps its first corners: one with fewer than 3 is not yet one for the AI)
    return { ob, K, frame, W: readPath(ob), A: K.area ? parsePath(ob.params[K.area]).map((w) => w.p) : [] };
  }
  /** A point of the object's frame on the ground of the world (over what is there). */
  ground(T, x, z) {
    const w = this.ed.ctx.sim.world;
    const p = T.frame.toWorld(x, T.ob.params.level ?? 0, z);
    const h = w.h;
    const cx = Math.floor(p[0] / h);
    const cz = Math.floor(p[2] / h);
    const top = cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz ? w.colTop?.[cx + w.nx * cz] : undefined;
    return [p[0], top != null && top >= 0 ? (top + 1) * h + 0.08 : p[1] + 0.08, p[2]];
  }
  orderOf = (ob) => (kindOf(ob.type) === KINDS.squad ? ({ loop: 'loop', 'back and forth': 'pingpong', 'one way': 'once' })[ob.params.patrolOrder ?? 'loop'] ?? 'loop' : 'loop');

  /** The selection goes to object i (from prev): drawing and the picked point stay with their object. */
  selectObject(i, prev) {
    if (i !== prev) {
      this.tool = null;
      this.pick = null;
    }
  }
  setMode() {
    if (this.ed.mode !== 'edit') this.tool = null;
    this.draw();
  }
  toggleAll() {
    this.showAll = !this.showAll;
    this.btn.classList.toggle('on', this.showAll);
    try {
      localStorage.setItem(SHOW_KEY, this.showAll ? '1' : '0');
    } catch {
      /* (no storage: for this page only) */
    }
    this.draw();
  }

  /* ---------------- the view ---------------- */
  draw() {
    for (const c of this.group.children) {
      c.geometry.dispose();
      c.material.dispose();
    }
    this.group.clear();
    this.handles = [];
    this.others = []; // [{ k, kind, i, p }]: the others' points shown (◇ Patrols)
    const ed = this.ed;
    const w = ed.ctx.sim?.world;
    this.drawnWorld = w ? new WeakRef(w) : null; // (weakly: the last scene's world not kept alive by it)
    if (!w) return;
    if (ed.mode === 'play') {
      // a debug overlay: the guards' patrols as the world has them (world points, turned and moved)
      if (!this.showAll) return;
      const seen = new Set();
      for (const e of w.enemies ?? []) {
        const a = e.area;
        if (!a || seen.has(a)) continue;
        seen.add(a);
        const up = (c) => [c[0], c[1] + 0.12, c[2]];
        if (a.mode === 'route') drawPatrol(this.group, { path: a.corners.map(up), order: a.order ?? 'loop', stops: a.stops ?? [], area: (a.zone ?? []).map(up), handles: false });
        else drawPatrol(this.group, { area: a.corners.map(up), handles: false });
      }
      // the dragons' rounds and areas, the vehicles' routes (PLAN3 T)
      const gy = (x, z) => {
        const h = w.h, cx = Math.floor(x / h), cz = Math.floor(z / h);
        const top = cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz ? w.colTop?.[cx + w.nx * cz] : -1;
        return top >= 0 ? (top + 1) * h + 0.12 : 0.12;
      };
      for (const d of w.dragons ?? []) {
        const path = (d.routePts ?? []).map((q) => [q.p[0], gy(q.p[0], q.p[2]), q.p[2]]);
        const area = (d.roamPoly ?? []).map(([x, z]) => [x, gy(x, z), z]);
        if (path.length || area.length) drawPatrol(this.group, { path, area, handles: false });
      }
      for (const c of w.cars ?? []) if (c.lap?.points?.length) drawPatrol(this.group, { path: c.lap.points.map((q) => [q.x, gy(q.x, q.z), q.z]), handles: false });
      return;
    }
    // (the Terrain mode shows every patrol, dim: the ground is edited around them)
    const terrain = ed.mode === 'terrain';
    if (ed.mode !== 'edit' && !terrain) return;
    // every squad's (dim), then the selected one's with its handles
    // (the others' points can be picked too: a press on one selects its object, down())
    if (this.showAll || terrain)
      ed.entries().forEach(({ node }, k) => {
        if (!PATROL_TYPES[node.type] || (!terrain && k === ed.sel)) return;
        const T = this.of(node, k);
        if (!T) return;
        const path = T.W.map((q) => this.ground(T, ...q.p));
        const area = T.A.map((q) => this.ground(T, ...q));
        drawPatrol(this.group, { path, order: this.orderOf(node), stops: T.W, area, handles: false, dim: true });
        this.others.push(...path.map((p, i) => ({ k, kind: 'path', i, p })), ...area.map((p, i) => ({ k, kind: 'area', i, p })));
      });
    if (terrain) return;
    const T = this.target();
    if (!T) return;
    const path = T.W.map((q) => this.ground(T, ...q.p));
    const area = T.A.map((q) => this.ground(T, ...q));
    drawPatrol(this.group, { path, order: this.orderOf(T.ob), stops: T.W, area, pick: this.pick });
    // its home a place in the world: the terrain area it names, draped over the ground (ai/placeAreas.js)
    const P = T.ob.params.homeArea ? findPlace(worldPlaces(w), T.ob.params.homeArea) : null;
    if (P) this.drawPlace(P);
    this.handles = [...path.map((p, i) => ({ kind: 'path', i, p })), ...area.map((p, i) => ({ kind: 'area', i, p }))];
  }

  /** A place's outline (world [[x, z]…]) over the ground, a point about every metre. */
  drawPlace(P) {
    const w = this.ed.ctx.sim.world;
    const h = w.h;
    const gy = (x, z) => {
      const cx = Math.floor(x / h), cz = Math.floor(z / h);
      const top = cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz ? w.colTop?.[cx + w.nx * cz] : -1;
      return top != null && top >= 0 ? (top + 1) * h + 0.14 : 0.14;
    };
    const pts = [];
    P.poly.forEach((p, k) => {
      const q = P.poly[(k + 1) % P.poly.length];
      const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])));
      for (let s = 0; s < n; s++) {
        const x = p[0] + ((q[0] - p[0]) * s) / n, z = p[1] + ((q[1] - p[1]) * s) / n;
        pts.push(new THREE.Vector3(x, gy(x, z), z));
      }
    });
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: PLACE_COLOR, dashSize: 0.8, gapSize: 0.3, depthTest: false, transparent: true }));
    line.computeLineDistances();
    line.renderOrder = 7;
    this.group.add(line);
  }

  /** A world point on the screen (client pixels). */
  screen(p) {
    const v = this.ed.ctx.view;
    const q = v.root.localToWorld(new THREE.Vector3(...p)).project(v.camera);
    const r = this.cv.getBoundingClientRect();
    return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height, q.z];
  }
  /** The handle under the pointer (within 12 px), or null. */
  handleAt(e, handles = this.handles) {
    let best = null;
    let bd = 12;
    for (const h of handles) {
      const [sx, sy, sz] = this.screen(h.p);
      if (sz > 1) continue;
      const d = Math.hypot(sx - e.clientX, sy - e.clientY);
      if (d < bd) (bd = d), (best = h);
    }
    return best;
  }
  /** The ground under the pointer in the object's frame ([x, z]), or null (a plane at y when nothing is hit). */
  groundAt(T, e, y = null) {
    const v = this.ed.ctx.view;
    const hit = v.pick(e.clientX, e.clientY);
    let p = hit?.point;
    if (!p && y != null) {
      const r = this.cv.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v.camera);
      const o = v.root.worldToLocal(ray.ray.origin.clone());
      const d = v.root.worldToLocal(ray.ray.origin.clone().add(ray.ray.direction)).sub(o);
      if (Math.abs(d.y) > 1e-6) {
        const t = (y - o.y) / d.y;
        if (t > 0) p = [o.x + d.x * t, y, o.z + d.z * t];
      }
    }
    if (!p) return null;
    const [x, , z] = T.frame.toLocal(...p);
    return [r2(x), r2(z)];
  }

  /** A press in the view: on a handle, pick it and drag it. */
  down(e) {
    if (this.ed.mode !== 'edit' || e.button !== 0 || e.target !== this.cv) return;
    let h = this.handles.length ? this.handleAt(e) : null;
    // a point of another object's route or patrol (◇ Patrols shows them all): that object selected, its point picked
    const o = !h && this.others?.length ? this.handleAt(e, this.others) : null;
    if (o) {
      this.ed.select(o.k, true);
      h = this.handles.find((q) => q.kind === o.kind && q.i === o.i) ?? null;
    }
    if (!h) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const T = this.target();
    if (!T) return;
    const changed = !this.pick || this.pick.kind !== h.kind || this.pick.i !== h.i;
    this.pick = { kind: h.kind, i: h.i };
    let moved = false;
    this.drag = {
      move: (ev) => {
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
        const q = this.groundAt(T, ev, h.p[1]);
        if (!q) return;
        if (!moved) this.ed.snapshot(); // (undo: the scene before the drag)
        moved = true;
        this.write(T, h.kind, (P) => movePoint(P, h.i, ...q));
        this.draw();
      },
      up: () => {
        this.drag = null;
        if (moved) this.ed.rebuild();
        else if (changed) this.ed.select(this.ed.sel); // (its options in the properties)
        else this.draw();
      },
    };
    this.draw();
  }

  /** The editor's click in the view (not a drag): while drawing, a point there (true: taken). */
  click(e) {
    if (!this.tool || this.ed.mode !== 'edit') return false;
    const T = this.target();
    if (!T) return (this.tool = null), false;
    const q = this.groundAt(T, e);
    if (!q) return true;
    const kind = this.tool;
    const P = kind === 'path' ? T.W.map((w) => w.p) : T.A;
    // on a leg or an edge (within ~10 px on the screen, or 0.8 m): in there; else at the end (an area: its nearest edge)
    let i = insertIndex(P, q[0], q[1], kind === 'area', 0.8);
    const s = P.length >= 2 ? nearestSegment(P, q[0], q[1], kind === 'area' || (kind === 'path' && this.orderOf(T.ob) === 'loop' && P.length >= 3)) : null;
    if (s) {
      const a = this.screen(this.ground(T, ...P[s.i]));
      const b = this.screen(this.ground(T, ...P[(s.i + 1) % P.length]));
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((e.clientX - a[0]) * dx + (e.clientY - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(a[0] + dx * t - e.clientX, a[1] + dy * t - e.clientY) < 10 && t > 0.05 && t < 0.95) i = s.i + 1;
    }
    // (a point on the loop's closing leg: at the end)
    if (kind === 'path' && i > P.length) i = P.length;
    this.ed.snapshot();
    this.write(T, kind, (L) => insertPoint(L, i, kind === 'path' ? { p: q } : q));
    this.pick = { kind, i };
    this.ed.rebuild();
    return true;
  }

  /** Write the path (waypoints) or the area (corners) back to the params through fn(list). */
  write(T, kind, fn) {
    const p = T.ob.params;
    if (kind === 'path') {
      T.W = fn(T.W);
      writePath(T.ob, T.W);
    } else if (T.K.area) {
      T.A = fn(T.A);
      p[T.K.area] = formatPoly(T.A);
    }
  }
  /** A change (undo keeps the scene before it), then rebuilt. */
  change(fn) {
    const T = this.target();
    if (!T) return;
    this.ed.snapshot();
    fn(T);
    this.ed.rebuild();
  }
  removePick() {
    const k = this.pick;
    if (!k) return;
    this.pick = null;
    this.change((T) => this.write(T, k.kind, (P) => deletePoint(P, k.i)));
  }

  /* ---------------- keys ---------------- */
  /** Esc, Enter, Del on the drawing and the picked point (true: done here). */
  key(e) {
    if (!this.target() || (!this.tool && !this.pick)) return false;
    if (e.code === 'Escape' || e.code === 'Enter') {
      if (this.tool) this.setTool(null);
      else (this.pick = null), this.ed.select(this.ed.sel);
    } else if ((e.code === 'Delete' || e.code === 'Backspace') && this.pick) (e.preventDefault(), this.removePick());
    else return false;
    return true;
  }
  /** Is this object's patrol area being drawn (in its own frame till it is done: then a place in the world, ai/placeConvert.js)? */
  drawingArea(node) {
    return this.tool === 'area' && !!node && this.ed.node?.() === node;
  }
  setTool(t) {
    const was = this.tool;
    this.tool = this.tool === t ? null : t;
    // (an area drawn: a place in the world now, FEAT-232; the rebuild makes it one, editor/editor.js)
    if (was === 'area' && this.tool !== 'area' && this.target()?.A.length >= 3) (this.pick = null), this.ed.rebuild();
    this.ed.setHint(this.tool === 'path' ? 'Drawing the patrol path: click the ground to add a waypoint · click a leg to put one in · drag a point to move it · Del deletes the picked one · Enter / Esc: done' : this.tool === 'area' ? 'Drawing the patrol area: click the ground to add a corner (into the nearest edge) · drag a corner to move it · Del deletes the picked one · Enter / Esc: done' : null);
    this.ed.select(this.ed.sel);
  }

  /* ---------------- the properties ---------------- */
  /** The Patrol folder (gui: the object's lil-gui, change: its commit). */
  folder(gui, ob) {
    if (!PATROL_TYPES[ob.type]) return;
    const T = this.target();
    if (!T) return;
    const K = T.K;
    const f = gui.addFolder(K.area ? `${K.what}: path (${T.W.length} points), area (${T.A.length >= 3 ? `${T.A.length} corners` : 'none'})` : `${K.what} (${T.W.length} points)`);
    const box = el('div', { class: 'terrainAreas patrolPanel' });
    const tb = (label, title, on, fn) => el('button', { title, class: on ? 'on' : '', onclick: fn }, label);
    box.append(
      el(
        'div',
        { class: 'add' },
        tb(this.tool === 'path' ? '✓ Drawing path' : '✎ Draw path', 'Click the ground in the view to add waypoints (Enter / Esc: done)', this.tool === 'path', () => this.setTool('path')),
        K.area ? tb(this.tool === 'area' ? '✓ Drawing area' : '✎ Draw area', 'Click the ground in the view to add corners of the area (Enter / Esc: done)', this.tool === 'area', () => this.setTool('area')) : null,
        K.area ? tb('▭ Rect', 'A rectangular area (16 × 16 m) round it', false, () => this.preset('rect')) : null,
        K.area ? tb('◯ Circle', 'A round area (8 m radius) round it', false, () => this.preset('circle')) : null,
      ),
    );
    box.append(this.homeRow(T));
    const list = el('div', { class: 'list' });
    const row = (kind, i, label, tags) =>
      el(
        'div',
        { class: `row${this.pick?.kind === kind && this.pick.i === i ? ' on' : ''}` },
        el('button', { class: 'name', title: 'Click: pick it (its options below); drag its handle in the view to move it', onclick: () => ((this.pick = this.pick?.kind === kind && this.pick.i === i ? null : { kind, i }), this.ed.select(this.ed.sel)) }, el('span', { class: 'n' }, String(i + 1)), label, ...tags.map((t) => el('span', { class: 'tag' }, t))),
        el('button', { class: 'x', title: 'Delete this point', onclick: () => ((this.pick = { kind, i }), this.removePick()) }, '✕'),
      );
    if (T.W.length) list.append(el('p', { class: 'muted' }, 'Path'));
    const tags = (w) =>
      K === KINDS.vehicle ? [`${w.speed} km/h`, w.drift ? 'drift' : null, w.ram ? 'ram' : null] : K === KINDS.dragon ? [w.act || null] : [w.pause > 0 ? `${w.pause}s` : null, Number.isFinite(w.until) ? `till ${Math.floor(w.until)}:${String(Math.round((w.until % 1) * 60)).padStart(2, '0')}` : null, w.halt ? 'halt' : null, w.look ? 'look' : null, w.stance === 'crouch' ? 'crouch' : null, w.speed && w.speed !== 'walk' ? w.speed : null];
    T.W.forEach((w, i) => list.append(row('path', i, `${w.p[0]}, ${w.p[1]}`, tags(w).filter(Boolean))));
    if (T.A.length) list.append(el('p', { class: 'muted' }, `Area${T.A.length < 3 ? ' (3 corners at least)' : ''}`));
    T.A.forEach((q, i) => list.append(row('area', i, `${q[0]}, ${q[1]}`, [])));
    if (!T.W.length && !T.A.length) list.append(el('p', { class: 'muted' }, 'Nothing drawn: their own patrol. Draw a path or an area:'));
    box.append(list);
    box.append(
      el(
        'div',
        { class: 'add' },
        T.W.length ? tb('Clear path', 'Delete the whole path', false, () => this.change((T2) => this.write(T2, 'path', () => []))) : null,
        T.A.length ? tb('Clear area', 'Delete the whole area', false, () => this.change((T2) => this.write(T2, 'area', () => []))) : null,
        T.W.length >= 2 ? tb('⇄ Reverse', 'Go round the other way', false, () => this.change((T2) => this.write(T2, 'path', (P) => P.slice().reverse()))) : null,
        K === KINDS.vehicle && T.W.length >= 2 ? tb('🎬 Film this route', 'A tracking camera that follows it all the way round, cut-away cameras by the route (where it drifts, else every few waypoints), and a sequence on the movie: 🎬 Movie › ▶ Play movie', false, () => this.filmRoute(T)) : null,
      ),
    );
    f.$children.append(box);
    // the picked waypoint's options (what the guard AI does there: ai/patrol.js)
    const w = this.pick?.kind === 'path' ? T.W[this.pick.i] : null;
    if (!w) return;
    const fw = gui.addFolder(`${K.point[0].toUpperCase() + K.point.slice(1)} ${this.pick.i + 1}`);
    const put = (o) => this.change((T2) => this.write(T2, 'path', (P) => P.map((q, k) => (k === this.pick.i ? { ...q, ...o } : q))));
    if (K === KINDS.vehicle) {
      const o = { speed: w.speed ?? 36, drift: !!w.drift, ram: !!w.ram };
      fw.add(o, 'speed', 5, 160, 1).name('Speed on the way to it (km/h)').onFinishChange(() => put(o));
      fw.add(o, 'drift').name('Drift through it (past the tyres’ grip)').onFinishChange(() => put(o));
      fw.add(o, 'ram').name('Straight at it, whatever is in the way').onFinishChange(() => put(o));
      return;
    }
    if (K === KINDS.dragon) {
      const o = { act: w.act ?? '' };
      fw.add(o, 'act', DRAGON_ACTS).name('There it… (rest, climb, sniff, fly and land, fight)').onFinishChange(() => put(o));
      return;
    }
    // (till: a time of day, -1 none; ai/patrol.js holdAt)
    const opt = { pause: w.pause ?? 0, till: Number.isFinite(w.until) ? w.until : -1, halt: !!w.halt, look: !!w.look, stance: w.stance ?? 'stand', speed: w.speed ?? 'walk' };
    const set = () =>
      this.change((T2) =>
        this.write(T2, 'path', (P) => P.map((q, k) => (k === this.pick.i ? { p: q.p, pause: opt.pause, ...(opt.till >= 0 ? { until: opt.till } : {}), halt: opt.halt, look: opt.look, stance: opt.stance, speed: opt.speed } : q))),
      );
    fw.add(opt, 'pause', 0, 120, 0.5).name('Pause here (s)').onFinishChange(set);
    fw.add(opt, 'till', -1, 23.75, 0.25).name('Hold till (hour by the sky’s clock; −1: no)').onFinishChange(set);
    fw.add(opt, 'halt').name('A halt: the others in a ring round the leader, facing out').onFinishChange(set);
    fw.add(opt, 'look').name('Look round while waiting').onFinishChange(set);
    fw.add(opt, 'stance', ['stand', 'crouch']).name('Stance while waiting').onFinishChange(set);
    fw.add(opt, 'speed', PACES).name('Pace of the leg to it (walk; patrol: at the ready; run)').onFinishChange(set);
  }
  /** "Film this route" (cinema/routeFilm.js): the cameras into the scene, the sequence into the place's movie. */
  filmRoute(T) {
    const ed = this.ed, C = ed.ctx, w = C.sim.world, o = w.origins?.[ed.sel];
    if (!o) return;
    // the vehicle in the world: the car built where it stands
    let car = null, bd = Infinity;
    for (const c of w.cars ?? []) {
      const d = Math.hypot(c.x - o[0], c.z - o[2]);
      if (d < bd) (bd = d), (car = c);
    }
    if (!car) return ed.setHint('No vehicle here to film');
    const label = String(car.label ?? 'car').toLowerCase();
    const id = `car:${label}:${w.cars.filter((c) => String(c.label ?? 'car').toLowerCase() === label).indexOf(car) + 1}`;
    const pts = T.W.map((q) => {
      const p = T.frame.toWorld(q.p[0], 0, q.p[1]);
      return { x: p[0], z: p[2], speed: (q.speed ?? 36) / 3.6, drift: !!q.drift };
    });
    // (the ground's top less a voxel: sim/ground.js, past the cars and the trees)
    const groundY = (x, z) => (groundAt(w, x, z)?.y ?? w.h) - w.h;
    const name = car.label ? car.label[0].toUpperCase() + car.label.slice(1) : 'Car';
    const F = routeFilm(pts, id, name, { groundY });
    if (!F) return;
    ed.snapshot();
    // (filmed again: the old cameras of this film replaced)
    const names = new Set(F.cameras.map((c) => c.params.name));
    C.scene.objects = C.scene.objects.filter((q) => !(q.type === 'camera' && names.has(q.params?.name)) && !(q.type === 'camera' && String(q.params?.name ?? '').startsWith(`${name} cut `)));
    C.scene.objects.push(...F.cameras);
    const place = C.place();
    if (!place.movie || !Array.isArray(place.movie.sequences)) place.movie = migrateMovie(place.movie);
    const S = place.movie.sequences;
    const at = S.findIndex((s) => s.name === F.sequence.name);
    if (at >= 0) S[at] = F.sequence;
    else S.push(F.sequence);
    place.movie.active = S.indexOf(F.sequence);
    ed.rebuild();
    ed.setHint(`Filmed: a tracking camera and ${F.cameras.length - 1} cut-aways, a lap of ~${Math.round(F.lapTime)} s. 🎬 Movie › ▶ Play movie`);
  }

  /* ---------------- its home: a place in the world (FEAT-232) ---------------- */
  /** Home: round it, or one of the scene's terrain areas; ◩ New place. */
  homeRow(T) {
    const ed = this.ed;
    const places = sceneAreaList(ed.ctx.scene?.objects ?? []);
    const cur = T.ob.params.homeArea ?? '';
    const found = cur ? findPlace(places, cur) : null;
    const round = T.ob.type === 'agentGroup' ? 'round it (its own home area)' : T.K === KINDS.squad ? 'round it (as drawn)' : 'round it';
    const sel = el(
      'select',
      { title: 'Where they keep to: round where it stands (its own home area, or the patrol drawn), or a place in the world: a terrain ◩ area (several groups may share one)', onchange: (e) => this.setHome(e.target.value === '' ? null : places[+e.target.value] ?? undefined) },
      el('option', { value: '', selected: !cur }, round),
      ...places.map((P, i) => el('option', { value: String(i), selected: found === P }, `◩ ${P.name} (${P.terrain})`)),
      cur && !found ? el('option', { value: 'missing', selected: true }, `${cur}: not in this scene`) : null,
    );
    return el(
      'div',
      { class: 'add home' },
      el('span', { class: 'muted' }, 'Home: '),
      sel,
      el('button', { title: 'A new place round it: a Place area of the terrain (it changes nothing of the ground), linked as its home; then the Terrain mode’s ◩ Areas tool on it to shape it', onclick: () => this.newPlace() }, '◩ New place'),
    );
  }
  /** Its home: null round it, else a scene area (sceneAreaList's): named by its id (one given now if it has none). */
  setHome(P) {
    if (P === undefined) return;
    this.change((T) => {
      if (!P) return void (T.ob.params.homeArea = '');
      const areas = P.own ? P.node.params.areas : (P.node.params = { ...(P.node.params ?? {}), areas: JSON.parse(JSON.stringify(DEFAULT_AREAS)) }).areas;
      const a = areas[P.index];
      if (a && !a.id) a.id = newAreaId();
      T.ob.params.homeArea = a?.id ?? P.name;
    });
  }
  /** ◩ New place: a Place area round it on the terrain it stands on (else the first), linked; the Terrain mode on it. */
  async newPlace() {
    const ed = this.ed;
    const T = this.target();
    const w = ed.ctx.sim.world;
    const at = w.origins?.[ed.sel];
    if (!T || !at) return;
    const terrains = ed.entries().map((e, k) => ({ k, node: e.node })).filter((e) => e.node?.type === 'terrain' && w.origins?.[e.k]);
    if (!terrains.length) return ed.setHint('This scene has no terrain: lay one in ⛰ Terrain mode (+ New terrain), then a ◩ Place there');
    const local = (t) => terrainFrame(w.objectTree?.[t.k]?.rec ?? t.node, w.origins[t.k]).toLocal(...at);
    const on = terrains.find((t) => {
      const [x, , z] = local(t);
      return Math.abs(x) <= (t.node.params?.width ?? 30) / 2 && Math.abs(z) <= (t.node.params?.depth ?? 30) / 2;
    }) ?? terrains[0];
    const [x, , z] = local(on);
    ed.snapshot();
    const areas = ed.terrain.areas(on.node);
    const a = newArea({ ...JSON.parse(JSON.stringify(PLACE_PRESET)), x: r2(x), z: r2(z), id: newAreaId(), name: `${T.ob.params.name || T.ob.type}’s home` });
    areas.push(a);
    T.ob.params.homeArea = a.id;
    ed.rebuild();
    // (the Terrain mode on that terrain, its Areas tool, the new place picked: drag its corners)
    ed.terrain.pending = { k: on.k, area: areas.length - 1 };
    ed.terrainMode.k = on.k;
    await ed.setMode('terrain');
    ed.terrainMode.setTool?.('areas');
  }

  preset(kind) {
    this.change((T) => {
      // round the squad (its origin), or where the view looks if that is near
      const tg = this.ed.ctx.view.controls?.target;
      let [x, , z] = tg ? T.frame.toLocal(tg.x, tg.y, tg.z) : [0, 0, 0];
      if (Math.hypot(x, z) > 40) x = z = 0;
      this.write(T, 'area', () => (kind === 'rect' ? rectPoly(x, z, 16, 16) : circlePoly(x, z, 8)));
      this.pick = null;
    });
  }
}
