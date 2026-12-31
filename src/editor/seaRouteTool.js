import * as THREE from 'three';
import { terrainField } from '../world/gen/terrain/terrain.js';
import { layerFor, encodeLayer } from '../world/gen/terrain/terrainLayer.js';
import { SEA_VESSELS, SEA_ROUTE, needDepth, normalizeSeaRoute, snapToWater, checkSeaLine, seaRoutePath } from '../world/transport/sea/drawnRoute.js';
import { cullDynamic } from '../render/culling.js';
import { el } from '../ui/dom.js';

/**
 * Terrain › Polyline › ⛴ Sea route (FEAT-236 SR1; editor/terrainMode.js hands it the tool): the
 * points of a boats' route clicked over the water, each snapped off the land into water deep
 * enough for the vessel's draught; the line checked as it is drawn (green: deep enough, red: over
 * land or too shallow; world/transport/sea/drawnRoute.js checkSeaLine); Enter (or a double click)
 * keeps it in the terrain layer's route list as `kind: 'sea'` (one undo step); Backspace takes the
 * last point away, Esc drops the line. The routes kept show the way a boat sails them (cyan: the
 * planner's way round where a drawn leg crosses land). A voyage sails one by its name (the Voyage
 * object's `route`). Stops on the route and its service: WP-TR (FEAT-236 SR2).
 */

const pairs = (pos, col, a, b, c) => {
  pos.push(...a, ...b);
  col.push(c.r, c.g, c.b, c.r, c.g, c.b);
};
const GREEN = new THREE.Color(0x4dff7a), RED = new THREE.Color(0xff3b3b), KEPT = new THREE.Color(0x2fb8c8), PICK = new THREE.Color(0x9af4ff), FILL = new THREE.Color(0x48e6ff);

export class SeaRouteTool {
  /** mode: the Terrain mode; samplers: its groundSampler and waterSampler (editor/terrainMode.js). */
  constructor(mode, { groundSampler, waterSampler }) {
    this.mode = mode;
    this.samplers = { groundSampler, waterSampler };
    this.pts = [];
    this.o = { name: '', vessel: 'motor', draught: SEA_VESSELS.motor.draught, loop: false, pick: 0 };
    this.segs = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 }));
    this.segs.renderOrder = 9;
    cullDynamic(this.segs, { pad: 1 });
    mode.group.add(this.segs);
    this.F = null;
  }

  /** The water's depth at a point of the terrain's frame (m; ≤ 0: land), from its height field (kept while it is the same). */
  depthAt(T) {
    const w = this.mode.ed.ctx.sim.world;
    if (!this.F || this.F.p !== T.p || this.F.layer !== T.p.layer) {
      const F = terrainField(T.p, w.h);
      const ground = this.samplers.groundSampler(F);
      const water = this.samplers.waterSampler(F, T.p);
      this.F = { p: T.p, layer: T.p.layer, at: (x, z) => water(x, z) - ground(x, z), ways: new Map() };
    }
    return this.F.at;
  }
  /** The way a boat sails a kept route (drawnRoute.js seaRoutePath: the planner's A* where a leg is filled), kept while the ground is the same. */
  way(T, r) {
    const depthAt = this.depthAt(T);
    const k = JSON.stringify([r.points, r.loop, r.draught]);
    let w = this.F.ways.get(k);
    if (!w) this.F.ways.set(k, (w = seaRoutePath(r, depthAt)));
    return w;
  }
  need() {
    return needDepth(this.o.draught);
  }

  /** A click: the point snapped into deep enough water (none within reach: kept, red). */
  down(T, q) {
    const s = snapToWater(q, this.depthAt(T), this.need());
    this.pts.push(s.p);
    this.draw(T);
    const n = this.pts.length;
    this.mode.hint(`Sea route: ${n} point${n > 1 ? 's' : ''}${s.moved ? ` (moved ${s.moved} m off the shallows)` : ''}${s.ok ? '' : ' ⚠ no water deep enough near it'} · ${this.status(T)} · Enter or double click lays it · Backspace: the last one away · Esc: drop it`);
  }
  status(T) {
    const c = checkSeaLine(this.pts, this.depthAt(T), { need: this.need(), loop: this.o.loop });
    const bad = c.pieces.filter((p) => !p.ok).length;
    return c.ok ? `deep enough all the way (${c.need.toFixed(1)} m)` : `⚠ ${bad} stretch${bad === 1 ? '' : 'es'} over land or under ${c.need.toFixed(1)} m (red)`;
  }
  /** Enter, Esc, Backspace: handled (true). */
  key(e) {
    if (e.code === 'Enter') {
      e.preventDefault();
      this.lay();
    } else if (e.code === 'Escape') {
      this.pts = [];
      this.draw(this.mode.cur());
      this.mode.hint('');
    } else if (e.code === 'Backspace') {
      e.preventDefault();
      this.pts.pop();
      this.draw(this.mode.cur());
    } else return false;
    return true;
  }
  clear() {
    this.pts = [];
    this.segs.geometry.setFromPoints([]);
  }

  /** The line being drawn (green / red by the check) and the routes kept (the way a boat sails them). */
  draw(T = this.mode.cur()) {
    const g = this.segs.geometry;
    if (!T) return void g.setFromPoints([]);
    const M = this.mode;
    const at = (q, up = 0.2) => M.drape(T, q[0], q[1], up);
    const depthAt = this.depthAt(T);
    const pos = [], col = [];
    const live = [...this.pts, ...(M.cursor && this.pts.length ? [M.cursor] : [])];
    const c = checkSeaLine(live, depthAt, { need: this.need(), loop: this.o.loop && !M.cursor });
    for (const p of c.pieces) pairs(pos, col, at(p.a), at(p.b), p.ok ? GREEN : RED);
    // (each point a small cross, its colour its own check's)
    for (const q of c.points) {
      const k = q.why ? RED : GREEN;
      pairs(pos, col, at([q.p[0] - 0.6, q.p[1]]), at([q.p[0] + 0.6, q.p[1]]), k);
      pairs(pos, col, at([q.p[0], q.p[1] - 0.6]), at([q.p[0], q.p[1] + 0.6]), k);
    }
    this.routes(T).forEach((r, k) => {
      const way = this.way(T, r);
      const kc = k === +this.o.pick ? PICK : KEPT;
      for (let i = 1; i < way.pts.length; i++) pairs(pos, col, at(way.pts[i - 1], 0.18), at(way.pts[i], 0.18), kc);
      // (the planner's way round, where it filled one: over it in cyan)
      if (way.filled.length) for (let i = 1; i < r.points.length + (r.loop ? 1 : 0); i++) {
        if (!way.filled.includes(i - 1)) continue;
        const a = r.points[i - 1], b = r.points[i % r.points.length];
        pairs(pos, col, at(a, 0.22), at(b, 0.22), FILL.clone().multiplyScalar(0.45));
      }
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
  }

  /** The sea routes kept in the terrain's layer ([{ ...route, at: its index in the layer's list }]). */
  routes(T) {
    const R = T.p.layer?.routes ?? [];
    return R.map((r, at) => ({ r, at })).filter(({ r }) => r?.kind === 'sea').map(({ r, at }) => ({ ...normalizeSeaRoute(r, at), at }));
  }

  /** Enter: the line kept in the terrain layer's route list (one undo step). */
  lay() {
    const M = this.mode, T = M.cur();
    const P = this.pts;
    this.pts = [];
    if (!T || P.length < 2) return this.draw(T);
    const c = checkSeaLine(P, this.depthAt(T), { need: this.need(), loop: this.o.loop });
    const D = layerFor(T.p);
    const route = normalizeSeaRoute({ name: this.o.name || undefined, points: P, loop: this.o.loop, vessel: this.o.vessel, draught: this.o.draught }, D.routes?.length ?? 0);
    D.routes ??= [];
    // (a name already there: that route replaced)
    const was = this.o.name ? D.routes.findIndex((r) => r.kind === 'sea' && r.name === route.name) : -1;
    if (was >= 0) D.routes[was] = { ...route, id: D.routes[was].id };
    else {
      while (D.routes.some((r) => r.id === route.id)) route.id += '-2';
      D.routes.push(route);
    }
    this.commit(T, D);
    this.o.pick = Math.max(0, this.routes(T).length - 1);
    M.hint(`Sea route “${route.name}” laid: ${P.length} points, ${route.loop ? 'a loop' : 'there and back'}, for a ${SEA_VESSELS[route.vessel].label.toLowerCase()} (${route.draught} m draught)${c.ok ? '' : ` · ⚠ ${c.bad} point(s) or stretches over land or shallows: a boat goes round them by the planner's way (cyan)`}.`);
    M.refresh();
  }
  commit(T, D) {
    const ed = this.mode.ed;
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = encodeLayer(D);
    if (!this.mode.reground(old)) ed.rebuild();
  }
  /** A kept sea route's field changed, or the route taken away (one undo step each). */
  edit(k, change) {
    const T = this.mode.cur();
    const cur = T && this.routes(T)[k];
    if (!cur) return;
    const D = layerFor(T.p);
    if (change === null) D.routes.splice(cur.at, 1);
    else D.routes[cur.at] = normalizeSeaRoute({ ...D.routes[cur.at], ...change }, cur.at);
    this.commit(T, D);
    if (change === null) this.o.pick = Math.max(0, k - 1);
    this.mode.refresh();
  }

  /** The panel: the vessel, its draught, loop or there and back, the name; the routes kept. */
  panel(gui, T, P) {
    const o = this.o;
    const redraw = () => this.draw(T);
    gui.add(o, 'vessel', Object.fromEntries(Object.entries(SEA_VESSELS).map(([k, v]) => [`${v.label} (${v.draught} m)`, k]))).name('Vessel').onChange((k) => {
      o.draught = SEA_VESSELS[k].draught;
      this.mode.refresh();
    });
    gui.add(o, 'draught', SEA_ROUTE.draught[0], SEA_ROUTE.draught[1], 0.05).name('Draught (m)').onChange(redraw);
    gui.add(o, 'loop').name('Loop (off: there and back)').onChange(redraw);
    gui.add(o, 'name').name('Name (new route)');
    gui.add({ lay: () => this.lay() }, 'lay').name('Lay the sea route (Enter)');
    const kept = this.routes(T);
    if (kept.length) {
      const f = gui.addFolder('Sea routes in this terrain');
      o.pick = Math.min(+o.pick || 0, kept.length - 1);
      f.add(o, 'pick', Object.fromEntries(kept.map((r, k) => [`${k + 1}. ${r.name}`, k]))).name('Route').onChange(() => this.mode.refresh());
      const cur = kept[+o.pick];
      const view = { name: cur.name, vessel: cur.vessel, draught: cur.draught, loop: cur.loop };
      const k = +o.pick;
      f.add(view, 'name').name('Name').onFinishChange((v) => this.edit(k, { name: v }));
      f.add(view, 'vessel', Object.keys(SEA_VESSELS)).name('Vessel').onChange((v) => this.edit(k, { vessel: v, draught: SEA_VESSELS[v].draught }));
      f.add(view, 'draught', SEA_ROUTE.draught[0], SEA_ROUTE.draught[1], 0.05).name('Draught (m)').onFinishChange((v) => this.edit(k, { draught: v }));
      f.add(view, 'loop').name('Loop').onChange((v) => this.edit(k, { loop: v }));
      f.add({ remove: () => this.edit(k, null) }, 'remove').name('Remove this sea route');
      const c = checkSeaLine(cur.points, this.depthAt(T), { draught: cur.draught, loop: cur.loop });
      const way = this.way(T, cur);
      P.append(el('p', { class: 'muted small' }, `${cur.name}: ${cur.points.length} points · ${cur.loop ? 'loop' : 'there and back'} · ${Math.round(way.length)} m sailed · ${c.ok ? 'deep enough all the way' : `⚠ ${c.bad} point(s) over land or shallows`}${way.filled.length ? ` · the planner's way round on ${way.filled.length} leg(s)` : ''}${way.failed.length ? ` · ⚠ no way by water on ${way.failed.length} leg(s)` : ''} · a Voyage sails it by its name (its “Sea route” field)`));
    }
    this.mode.hint('Click the points of the sea route over the water (each moved off the shallows) · green: deep enough for the vessel, red: land or too shallow · Enter or double click lays it · Backspace: its last point · Esc: drop it');
    this.draw(T);
  }
}
