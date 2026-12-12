/**
 * The Terrain mode (⛰ Terrain in the editor's bar): the world's ground seen from above and shaped
 * there. The scene's terrain is the one edited (several: picked in the panel; none: + New terrain
 * covering the world). The view looks straight down over the whole world (or the place you are
 * in); the wheel zooms, the right button pans, V tilts it to look at it in 3D (the middle button,
 * or Alt + drag, then turns it), F fits it again.
 *
 * Tools (the panel on the left, roomy):
 *   Areas      the terrain's areas (models/terrain.js) as in Edit world: the list, the presets, the
 *              picked one's fields; in the view their outlines, and on the picked one its handles:
 *              drag its centre (or inside it) to move it, its side handles to size it, the one
 *              beyond its edge to turn it, a polygon's corners (Shift + click on an edge: a new
 *              corner there, Ctrl + click on a corner: away with it).
 *   Brushes    raise, lower, smooth, flatten, noise the ground; paint a surface; paint vegetation
 *              (trees by kind or a mix, shrubs, flowers, stones: density and age per stroke);
 *              erase what the brushes did: with a radius, a strength and a falloff ([ and ]: the
 *              radius). A stroke is previewed over the ground as you draw it, and applied when
 *              you let go: one undo step, the scene rebuilt once.
 *   Road       a polyline: click its points, Enter (or a double click) lays it: a strip of its
 *              surface, its width, flattened along it; Esc drops it, Backspace its last point.
 *
 * Over them (PLAN3 CW): 🗺 Map (M), a topographic map over the ground in the top and the tilted view
 * (contour lines at an interval, the ground coloured by height or by what it is, the trees by their
 * kind, a legend: editor/topoMap.js); 🌬 Wind (W), the wind's arrows or streamlines on the map and in
 * the tilted view (PLAN3 DE: editor/windMap.js); ☁ Weather, the scene's wind, rain and snow, temperature,
 * time of day and season set here and seen at once, the simulation run at a chosen speed to watch
 * the trees sway, the rain fall, the snow build and the ground get wet; the Plant brush's forests
 * (needle, broadleaf, jungle) in one click.
 *
 * What the brushes do is the terrain's brush layer (models/terrainLayer.js), saved with the scene
 * and applied when the terrain builds, after its areas. Ctrl+Z / Ctrl+Y undo and redo here too.
 */
import * as THREE from 'three';
import GUI from 'lil-gui';
import { MODELS, defaultParams, resolveParams } from '../models/index.js';
import { SURFACES, SURFACE_KEYS, terrainField, resolveArea, areaPolygon, toArea, fromArea, areaInside, grassColor } from '../models/terrain.js';
import { VEG_PARAMS, VEG_KEYS } from '../models/vegetation.js';
import { layerFor, encodeLayer, decodeLayer, layerEmpty, applyStroke, strokeCells, emptyLayer } from '../models/terrainLayer.js';
import { MATERIALS, MAT } from '../sim/materials.js';
import { isPlace } from '../models/composite.js';
import { startTakeover, isTakeover } from '../models/groundTakeover.js';
import { regroundTerrain } from '../models/terrainRebuild.js';
import { terrainFrame, areaAt } from './terrainPanel.js';
import { norm360 } from './gizmoPose.js';
import { TopoOverlay, topoGrid, contourLines, legendItems, flowLayer } from './topoMap.js';
import { WindOverlay, windSamples, arrowShapes, streamlines, streamShapes, windLegend } from './windMap.js';
import { FORESTS } from '../models/vegetation.js';
import { SEASONS } from '../sim/weather.js';
import { natureAction } from '../sim/nature.js';
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import { cullDynamic, alwaysDrawn } from '../render/culling.js';
import { askConfirm } from '../ui/dialogs.js';

const DEG = 180 / Math.PI;
// (a brush layer's place in the scene's JSON, for undo of a stroke alone: TerrainMode.quickRestore)
const MARK = '\u0001layer\u0001';
const MARK_JSON = JSON.stringify(MARK);
const r2 = (v) => +(+v).toFixed(2);


/** The tools: [key, label, tooltip]. */
export const TOOLS = [
  ['areas', '◩ Areas', 'Pick an area, drag its centre, size and turn handles, a polygon’s corners'],
  ['raise', '▲ Raise', 'Raise the ground by the strength (m)'],
  ['lower', '▼ Lower', 'Lower the ground by the strength (m)'],
  ['smooth', '≈ Smooth', 'Smooth the ground (strength 1: fully)'],
  ['flatten', '▬ Flatten', 'Level the ground at the height where the stroke begins (strength 1: fully)'],
  ['noise', '∿ Noise', 'Roughen the ground (± the strength, m)'],
  ['paint', '🖌 Paint', 'Paint a surface: grass, sand, mud, gravel, rock, snow, water…'],
  ['vegetation', '🌲 Plant', 'Paint vegetation: trees (a kind or a mix), shrubs, flowers, mushrooms, grass tufts, dead wood, spider webs, stones (nothing: clears it)'],
  ['erase', '⌫ Erase', 'Undo the brushes where you paint (heights back, paint and planting away)'],
  ['road', '⛙ Road', 'Click the points of a road or path, Enter lays it (Esc: drop it)'],
];
const PREVIEW = { raise: 0xff8a3d, lower: 0x3d8aff, smooth: 0x7dff9a, flatten: 0xffe14d, noise: 0xc58aff, vegetation: 0x2f9e44, erase: 0xff4040, road: 0xd9c9a3 };

/**
 * Where the camera goes to see a box of the world (cx, cz its centre, sx, sz its size, y its
 * ground) whole: straight down (tilt false) or tilted to look at it in 3D; fov in degrees, aspect
 * the view's width over its height. → { position: [x, y, z], target: [x, y, z] }.
 */
export function viewFor({ cx, cz, sx, sz, y = 0 }, fov, aspect, tilt = false) {
  const half = Math.tan(((fov ?? 50) * Math.PI) / 360);
  const d = (1.12 * Math.max(sz, sx / Math.max(0.2, aspect ?? 1))) / (2 * half);
  if (!tilt) return { position: [cx, y + d, cz + d * 1e-3], target: [cx, y, cz] };
  return { position: [cx, y + d * 0.72, cz + d * 0.78], target: [cx, y, cz] };
}

/**
 * The handles of an area (the terrain's frame): its centre, its width and depth (on its sides,
 * not a polygon's), its turn (beyond its near edge), a polygon's corners.
 * → [{ kind: 'centre' | 'width' | 'depth' | 'turn' | 'point', n?, x, z }].
 */
export function areaHandles(a0) {
  const a = resolveArea(a0);
  const out = [{ kind: 'centre', x: a.x, z: a.z }];
  if (a.shape === 'polygon') {
    areaPolygon(a).forEach(([lx, lz], n) => {
      const [x, z] = fromArea(a, lx, lz);
      out.push({ kind: 'point', n, x, z });
    });
    const far = Math.max(...areaPolygon(a).map(([, lz]) => -lz));
    const [x, z] = fromArea(a, 0, -far - 1);
    out.push({ kind: 'turn', x, z });
    return out;
  }
  const [wx, wz] = fromArea(a, a.width / 2, 0);
  const [dx, dz] = fromArea(a, 0, a.depth / 2);
  const [tx, tz] = fromArea(a, 0, -a.depth / 2 - 1);
  out.push({ kind: 'width', x: wx, z: wz }, { kind: 'depth', x: dx, z: dz }, { kind: 'turn', x: tx, z: tz });
  return out;
}

/**
 * An area's fields for a handle dragged to (x, z) (the terrain's frame; grab: where on the
 * centre it was taken, [dx, dz]). → the fields to write.
 */
export function dragArea(a0, h, x, z, grab = [0, 0]) {
  const a = resolveArea(a0);
  if (h.kind === 'centre') return { x: r2(x - grab[0]), z: r2(z - grab[1]) };
  if (h.kind === 'width') return { width: r2(Math.max(0.2, 2 * Math.abs(toArea(a, x, z)[0]))) };
  if (h.kind === 'depth') return { depth: r2(Math.max(0.2, 2 * Math.abs(toArea(a, x, z)[1]))) };
  if (h.kind === 'turn') {
    // (the handle sits at the area's local (0, −L): its offset in the terrain is (−sin r, −cos r) L)
    const dx = x - a.x, dz = z - a.z;
    if (Math.hypot(dx, dz) < 1e-6) return {};
    return { rotation: Math.round(norm360(Math.atan2(-dx, -dz) * DEG)) };
  }
  if (h.kind === 'point') {
    const P = areaPolygon(a).map((q) => q.slice());
    const [lx, lz] = toArea(a, x, z);
    P[h.n] = [r2(lx), r2(lz)];
    return { points: P };
  }
  return {};
}

/** A polygon's corners with a new one on the edge nearest (lx, lz) (its own frame). */
export function insertPolygonPoint(P, lx, lz) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
    const ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((lx - ax) * ex + (lz - az) * ez) / (ex * ex + ez * ez || 1e-9)));
    const d = Math.hypot(lx - ax - ex * t, lz - az - ez * t);
    if (d < bd) (bd = d), (best = i);
  }
  const out = P.map((q) => q.slice());
  out.splice(best + 1, 0, [r2(lx), r2(lz)]);
  return out;
}

/** A sampler of a height field's ground (m, the terrain's frame), between its cells. */
export function groundSampler(F) {
  return (x, z) => {
    const fx = Math.max(0, Math.min(F.nx - 1, x / F.h + F.hx));
    const fz = Math.max(0, Math.min(F.nz - 1, z / F.h + F.hz));
    const i = Math.min(F.nx - 2, Math.floor(fx)), k = Math.min(F.nz - 2, Math.floor(fz));
    if (i < 0 || k < 0) return F.ground[0];
    const tx = fx - i, tz = fz - k;
    const g = (a, b) => F.ground[a + F.nx * b];
    const top = g(i, k) + (g(i + 1, k) - g(i, k)) * tx;
    const bot = g(i, k + 1) + (g(i + 1, k + 1) - g(i, k + 1)) * tx;
    return top + (bot - top) * tz;
  };
}

/** The colour a surface is previewed in. */
function surfaceColor(k) {
  const S = SURFACES[k];
  if (!S) return [0.8, 0.8, 0.8];
  if (S.fluid === 'water') return [0.2, 0.45, 0.85];
  if (S.fluid) return [0.95, 0.35, 0.1];
  if (S.snow) return [0.95, 0.96, 1];
  if (S.grass) return grassColor(0.35);
  return S.color ?? MATERIALS[MAT[S.top]]?.color ?? [0.7, 0.7, 0.7];
}

export class TerrainMode {
  constructor(ed) {
    this.ed = ed;
    this.tool = 'raise';
    this.brush = { radius: 3, strength: 0.6, falloff: 0.6, surface: 'sand', fixed: false, height: 1 };
    this.veg = { ...Object.fromEntries(VEG_KEYS.filter((k) => k !== 'vegSeed').map((k) => [k, VEG_PARAMS[k].value])), trees: 'mix: temperate', treeDensity: 4 };
    this.road = { width: 3, shoulder: 1.5, surface: 'gravel' };
    this.tilt = false;
    this.k = -1; // the terrain edited (its number in the world, as the editor numbers objects)
    this.stroke = null;
    this.drag = null;
    this.roadPts = [];
    const v = ed.ctx.view;
    this.cv = v.renderer.domElement;
    // the view's overlay: the brush's ring, the stroke's preview, the road, the picked area's handles
    this.group = new THREE.Group();
    this.group.visible = false;
    v.root.add(this.group);
    const line = (color) => {
      const l = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }));
      l.renderOrder = 8;
      cullDynamic(l);
      this.group.add(l);
      return l;
    };
    this.ring = line(0xffffff);
    this.roadLine = line(0xffd27a);
    this.preview = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 0.4, vertexColors: true, transparent: true, opacity: 0.75, depthTest: false }));
    this.preview.renderOrder = 7;
    cullDynamic(this.preview, { pad: 0.5 });
    this.group.add(this.preview);
    this.handles = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 11, sizeAttenuation: false, vertexColors: true, depthTest: false }));
    this.handles.renderOrder = 9;
    alwaysDrawn(this.handles, "the editor's handles, sized in pixels; only while the Terrain editor is open");
    this.group.add(this.handles);
    this.handleList = [];
    // the topographic map (editor/topoMap.js) and its legend; the weather's preview run
    this.topo = { on: false, mode: 'height', interval: 1, trees: true, flood: 0.5 };
    this.topoOverlay = new TopoOverlay(v.root);
    this.legend = el('div', { id: 'topoLegend', hidden: true });
    document.body.append(this.legend);
    this.run = { on: false, speed: 20, snowSpeed: 60 };
    // the wind on the map and in the view (editor/windMap.js, PLAN3 DE)
    this.wind = { on: false, mode: 'arrows', above: 2, spacing: 4 };
    this.windOverlay = new WindOverlay(v.root);
    this.windLegendEl = el('div', { id: 'windLegend', hidden: true });
    document.body.append(this.windLegendEl);
    // the panel
    this.panel = el('div', { id: 'terrainMode', hidden: true });
    document.body.append(this.panel);
    // (folds to a tab at its edge: ui/panes.js)
    registerPane(this.panel, { module: 'scene', id: 'terrain', label: 'Terrain', side: 'left' });
    // the pointer: before the orbit controls and the Play tools (a left press here is a stroke)
    window.addEventListener('pointerdown', (e) => this.down(e), true);
    window.addEventListener('pointermove', (e) => this.move(e), true);
    window.addEventListener('pointerup', (e) => this.up(e), true);
    this.cv.addEventListener('dblclick', (e) => {
      if (this.on() && this.tool === 'road') this.layRoad();
      void e;
    });
  }

  on() {
    return this.ed.mode === 'terrain';
  }

  /* ---------------- entering and leaving ---------------- */
  enter() {
    const c = this.ed.ctx.view.controls;
    this.saved = { buttons: { ...c.mouseButtons }, minPolar: c.minPolarAngle, maxPolar: c.maxPolarAngle, ssp: c.screenSpacePanning, cam: this.ed.ctx.view.camera.position.clone(), target: c.target.clone() };
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    c.screenSpacePanning = false;
    this.panel.hidden = false;
    this.group.visible = true;
    this.ensure();
    this.fit();
    this.refresh();
  }
  leave() {
    const c = this.ed.ctx.view.controls;
    if (this.saved) {
      c.mouseButtons = this.saved.buttons;
      c.minPolarAngle = this.saved.minPolar;
      c.maxPolarAngle = this.saved.maxPolar;
      c.screenSpacePanning = this.saved.ssp;
      c.update();
    }
    this.stroke = this.drag = null;
    this.roadPts = [];
    this.panel.hidden = true;
    this.group.visible = false;
    this.topoOverlay.show(false);
    this.legend.hidden = true;
    this.showWind(false);
    if (this.run.on) this.runWeather(false);
    this.gui?.destroy();
    this.gui = null;
  }

  /* ---------------- the terrain edited ---------------- */
  /** The scene's terrains: [{ k, node }] (k: its number in the world). */
  terrains() {
    return this.ed
      .entries()
      .map((e, k) => ({ k, node: e.node, depth: e.depth }))
      .filter((e) => e.node?.type === 'terrain');
  }
  /** Make the edited terrain the editor's selection (the first one, if none of them is). */
  ensure() {
    const ed = this.ed;
    const T = this.terrains();
    if (!T.length) return (this.k = -1);
    const keep = T.find((t) => t.k === ed.sel) ?? T.find((t) => t.k === this.k) ?? T[0];
    if (ed.sel !== keep.k) {
      ed.terrain.selectObject(keep.k, ed.sel);
      ed.sel = keep.k;
    }
    this.k = keep.k;
    ed.terrain.areas(keep.node);
    return this.k;
  }
  /** The edited terrain: { ob, frame, areas, p (its params resolved) }, or null. */
  cur() {
    if (this.k < 0) return null;
    const T = this.ed.terrain.terrain();
    if (!T) return null;
    return { ...T, p: resolveParams(MODELS.terrain, T.ob.params) };
  }
  /** + New terrain: flat, covering the world (first in the scene; what stood on the ground stands on it). */
  newTerrain() {
    const ed = this.ed;
    const C = ed.ctx;
    const [sx, , sz] = C.scene.world.size;
    let o = { type: 'terrain', params: defaultParams('terrain'), x: sx / 2, z: sz / 2, rotation: 0, ignite: false };
    o = MODELS.terrain.create(o);
    Object.assign(o.params, { width: sx, depth: sz, areas: [] });
    ed.snapshot();
    for (const q of C.scene.objects) if (!isPlace(q) && q.y === undefined) q.y = 'auto';
    C.scene.objects.unshift(o);
    ed.selectNode(o);
    this.k = ed.sel;
    ed.rebuild();
    this.fit();
  }

  /**
   * Take over this ground: the scene's voxel ground (laid by its generators) sampled into a terrain
   * with a height map (models/groundTakeover.js), a few rows of columns a frame with a progress
   * line, then put in the scene (last: the other objects keep their numbers, and so their seeds)
   * and the scene rebuilt from it, the generator's ground stripped (models/voxelizer.js). One undo step.
   */
  takeOver() {
    if (this.taking) return Promise.resolve(null);
    const ed = this.ed;
    const C = ed.ctx;
    // (sampled from the world as built: one that has run since, burnt or dug, is built afresh first)
    if (C.sim?.world?.time > 0) C.restart();
    const w = C.sim?.world;
    if (!w) return Promise.resolve(null);
    const T = startTakeover(w, { name: C.scene.name ?? '' });
    const t0 = performance.now();
    this.taking = { line: 'Taking over the ground: 0 %' };
    this.refresh();
    const show = (t) => {
      this.taking.line = t;
      if (this.progressEl) this.progressEl.textContent = t;
    };
    return new Promise((resolve) => {
      const tick = () => {
        // (about 8 ms of it a frame)
        const f0 = performance.now();
        let r;
        do r = T.step(8);
        while (!r.done && performance.now() - f0 < 8);
        show(`Taking over the ground: ${Math.round(r.progress * 100)} % (${w.nx} × ${w.nz} columns)`);
        if (!r.done) return void requestAnimationFrame(tick);
        const { object, stats } = T.result();
        this.taking = null;
        ed.snapshot();
        C.scene.objects.push(object);
        ed.selectNode(object);
        this.k = ed.sel;
        const kb = (b) => (b / 1024).toFixed(0);
        this.tookOver = `Took over ${stats.columns} of ${stats.of} columns (${stats.palette} kinds of ground) in ${((performance.now() - t0) / 1000).toFixed(1)} s · height map ${kb(stats.text)} KB saved, ${kb(stats.working)} KB in memory.`;
        ed.rebuild();
        this.fit();
        this.refresh();
        resolve(stats);
      };
      requestAnimationFrame(tick);
    });
  }

  /* ---------------- the camera ---------------- */
  /** The camera over the terrain (or the world), straight down or tilted. */
  fit() {
    const v = this.ed.ctx.view;
    const w = this.ed.ctx.sim?.world;
    if (!w) return;
    const T = this.cur();
    let box = { cx: w.size[0] / 2, cz: w.size[2] / 2, sx: w.size[0], sz: w.size[2], y: w.h };
    if (T) {
      const [cx, cy, cz] = T.frame.toWorld(0, 0, 0);
      box = { cx, cz, sx: Math.min(T.p.width, w.size[0] * 2), sz: Math.min(T.p.depth, w.size[2] * 2), y: cy + (T.p.base ?? 1) };
    }
    const r = this.cv.getBoundingClientRect();
    const { position, target } = viewFor(box, v.camera.fov, r.width / Math.max(1, r.height), this.tilt);
    const c = v.controls;
    c.target.copy(v.root.localToWorld(new THREE.Vector3(...target)));
    v.camera.position.copy(v.root.localToWorld(new THREE.Vector3(...position)));
    this.setTilt(this.tilt);
  }
  /** Straight down (the controls only spin it), or free to look at it in 3D. */
  setTilt(t) {
    const c = this.ed.ctx.view.controls;
    this.tilt = t;
    c.minPolarAngle = 0;
    c.maxPolarAngle = t ? Math.PI * 0.48 : 0;
    c.update();
    this.topoOverlay.setTop(!t);
    this.windOverlay.setTop(!t);
    if (this.wind.on) this.drawWind();
    this.panel.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', (b.dataset.view === 'tilt') === t));
  }
  toggleTilt() {
    const v = this.ed.ctx.view;
    const c = v.controls;
    const d = v.camera.position.distanceTo(c.target);
    const t = !this.tilt;
    // (about the same spot: tilted back to ~45°, or up over it)
    const off = t ? new THREE.Vector3(0, d * 0.68, d * 0.73) : new THREE.Vector3(0, d, d * 1e-3);
    v.camera.position.copy(c.target).add(off);
    this.setTilt(t);
  }

  /* ---------------- the ground under the pointer ---------------- */
  /** The ray under the pointer in the world's own coordinates. */
  ray(e) {
    const v = this.ed.ctx.view;
    const r = this.cv.getBoundingClientRect();
    const rc = (this._rc ??= new THREE.Raycaster());
    rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), v.camera);
    const o = v.root.worldToLocal(rc.ray.origin.clone());
    const d = v.root.worldToLocal(rc.ray.origin.clone().add(rc.ray.direction)).sub(o).normalize();
    return { o, d };
  }
  /**
   * Where the pointer meets the ground: marched over the world's columns (their tops), else the
   * terrain's base plane. → [x, y, z] in the world, or null.
   */
  groundHit(e) {
    const w = this.ed.ctx.sim?.world;
    if (!w) return null;
    const { o, d } = this.ray(e);
    const [sx, sy, sz] = w.size;
    const h = w.h;
    // (the ray's span inside the world's box)
    let t0 = 0, t1 = 1e5;
    for (const [oa, da, lo, hi] of [[o.x, d.x, 0, sx], [o.y, d.y, 0, sy + 50], [o.z, d.z, 0, sz]]) {
      if (Math.abs(da) < 1e-9) {
        if (oa < lo || oa > hi) return this.planeHit(o, d);
        continue;
      }
      let a = (lo - oa) / da, b = (hi - oa) / da;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
    }
    if (t1 > t0) {
      const step = h * 0.5;
      for (let t = t0; t <= t1; t += step) {
        const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
        const cx = Math.floor(x / h), cz = Math.floor(z / h);
        if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) continue;
        const top = (w.colTop[cx + w.nx * cz] + 1) * h;
        if (y <= top) return [x, top, z];
      }
    }
    return this.planeHit(o, d);
  }
  planeHit(o, d) {
    const T = this.cur();
    const y = T ? T.frame.toWorld(0, T.p.base ?? 1, 0)[1] : 0;
    if (Math.abs(d.y) < 1e-6) return null;
    const t = (y - o.y) / d.y;
    return t > 0 ? [o.x + d.x * t, y, o.z + d.z * t] : null;
  }
  /** The ground under the pointer in the terrain's frame ([x, z]), or null. */
  terrainPoint(e, T = this.cur()) {
    const p = T && this.groundHit(e);
    if (!p) return null;
    const [x, , z] = T.frame.toLocal(...p);
    return [x, z];
  }
  /** The top of the world's ground at a terrain point (world y, a little above it). */
  drape(T, x, z, up = 0.08) {
    const w = this.ed.ctx.sim.world;
    const p = T.frame.toWorld(x, 0, z);
    const cx = Math.floor(p[0] / w.h), cz = Math.floor(p[2] / w.h);
    const top = cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz ? w.colTop[cx + w.nx * cz] : -1;
    return [p[0], (top + 1) * w.h + up, p[2]];
  }
  /** A world point on screen ([x, y, depth]). */
  screen(p) {
    const v = this.ed.ctx.view;
    const q = v.root.localToWorld(new THREE.Vector3(...p)).project(v.camera);
    const r = this.cv.getBoundingClientRect();
    return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height, q.z];
  }

  /* ---------------- the pointer ---------------- */
  down(e) {
    if (!this.on() || e.target !== this.cv || e.button !== 0 || e.altKey) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const T = this.cur();
    if (!T) return;
    const q = this.terrainPoint(e, T);
    if (this.tool === 'areas') return this.areaDown(e, T, q);
    if (!q) return;
    if (this.tool === 'road') {
      if (e.detail >= 2) return; // (the double click lays it)
      this.roadPts.push([r2(q[0]), r2(q[1])]);
      this.drawRoad(T);
      this.hint(`Road: ${this.roadPts.length} point${this.roadPts.length > 1 ? 's' : ''} · Enter or double click lays it · Backspace: the last one away · Esc: drop it`);
      return;
    }
    // a stroke: on a working copy of the layer, previewed until you let go
    const D = layerFor(T.p);
    this.stroke = { T, D, points: [q], cells: new Map(), pending: true };
    this.cv.setPointerCapture?.(e.pointerId);
    this.extendStroke([q]);
  }
  move(e) {
    if (!this.on()) return;
    if (this.drag) return void this.drag.move(e);
    const T = this.cur();
    if (!T) return;
    const q = e.target === this.cv || this.stroke ? this.terrainPoint(e, T) : null;
    this.cursor = q;
    this.drawRing(T);
    if (this.stroke && q) {
      const last = this.stroke.points[this.stroke.points.length - 1];
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= Math.max(0.1, this.brush.radius / 8)) {
        this.stroke.points.push(q);
        this.extendStroke([last, q]);
      }
    }
  }
  up(e) {
    if (!this.on() || e.button !== 0) return;
    if (this.drag) {
      e.stopImmediatePropagation();
      return void this.drag.up(e);
    }
    if (!this.stroke) {
      if (e.target === this.cv && !e.altKey) e.stopImmediatePropagation(); // (no Play tool's click here)
      return;
    }
    e.stopImmediatePropagation();
    const S = this.stroke;
    this.stroke = null;
    this.clearPreview();
    this.commitStroke(S);
  }

  /** More of the stroke: its new cells shown over the ground. */
  extendStroke(pts) {
    const S = this.stroke;
    const b = this.brush;
    strokeCells(S.D, pts, b.radius, b.falloff, S.cells);
    this.drawPreview(S.T, S.D, S.cells);
  }
  /** The stroke into the terrain's layer: one undo step, the scene rebuilt. */
  commitStroke(S) {
    const ed = this.ed;
    const T = this.cur();
    if (!T) return;
    const h = ed.ctx.sim.world.h;
    const ground = groundSampler(terrainField(T.p, h));
    const b = this.brush;
    const stroke = { tool: this.tool, points: S.points, radius: b.radius, strength: b.strength, falloff: b.falloff, surface: b.surface, veg: { ...this.veg }, seed: (S.D.vegs.length + S.points.length) % 997 + 1 };
    if (this.tool === 'flatten' && b.fixed) stroke.target = (T.p.base ?? 1) + b.height;
    const D = layerFor(T.p);
    applyStroke(D, stroke, ground);
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = layerEmpty(D) ? null : encodeLayer(D);
    // (painted vegetation puts objects down: the scene built again whole)
    if (this.tool === 'vegetation' || !this.reground(old)) ed.rebuild();
  }
  /**
   * A taken-over ground laid again only in the columns its params' change touched
   * (models/terrainRebuild.js), not the whole scene rebuilt (that took 50–85 s on the city and the
   * forest). old: its params before. → done (false: rebuild the scene).
   */
  reground(old) {
    const ed = this.ed;
    const C = ed.ctx;
    const w = C.sim?.world;
    const ob = ed.node();
    if (!w || !ob || !isTakeover(ob) || !isTakeover({ type: 'terrain', params: old })) return false;
    const rec0 = w.objectTree?.[ed.sel]?.rec;
    if (!rec0) return false;
    const rec = rec0 === ob ? ob : { ...rec0, params: ob.params };
    const seen = w.geomVersion;
    const r = regroundTerrain(w, rec, ed.sel, old, { nOwn: ed.entries().length });
    if (!r.ok) return false;
    // (the smooth surface meshes the chunks round the box again, not the whole world hashed for it)
    if (r.box) C.view?.surface?.markColumns?.(r.box, seen);
    this.lastReground = r;
    if (r.box) this.hint(`Ground laid again in ${r.box[2] - r.box[0] + 1} × ${r.box[3] - r.box[1] + 1} columns (${r.changed} voxels) in ${r.ms.toFixed(0)} ms.`);
    ed.select(ed.sel);
    return true;
  }
  /**
   * Undo or redo to a scene that differs from this one only in the picked taken-over terrain's
   * brush layer: that layer back, the ground laid again where it changed (reground). json: the
   * scene to go to (as undo keeps it). → done (false: the editor loads it whole).
   */
  quickRestore(json) {
    const ed = this.ed;
    const ob = ed.node();
    if (!ob || !isTakeover(ob)) return false;
    // (this scene as undo keeps it, the layer a marker: what is round the marker must be the same)
    const keep = ob.params.layer;
    ob.params.layer = MARK;
    const S = ed.state();
    ob.params.layer = keep;
    // (the marker may be there more than once: a scene of places keeps the place's objects twice, as
    // its objects and in its zone, editor.js sceneJson; with the first alone the rest never matched, and
    // every undo on the Port city's ground loaded the scene whole: a second, the look reset, grey cubes)
    const parts = S.split(MARK_JSON);
    const k = parts.length - 1;
    if (k < 1) return false;
    const fixed = parts.reduce((a, p) => a + p.length, 0);
    const len = (json.length - fixed) / k;
    if (!(len >= 0) || len !== Math.floor(len) || !json.startsWith(parts[0])) return false;
    const text = json.slice(parts[0].length, parts[0].length + len);
    if (parts.join(text) !== json) return false;
    let layer;
    try {
      layer = JSON.parse(text);
    } catch {
      return false;
    }
    const old = { ...ob.params };
    ob.params.layer = layer;
    if (this.reground(old)) return true;
    ob.params.layer = keep;
    return false;
  }
  /** The road drawn: laid into the layer (one undo step). */
  layRoad() {
    const T = this.cur();
    const P = this.roadPts;
    this.roadPts = [];
    if (!T || P.length < 2) return this.drawRoad(T);
    const ed = this.ed;
    const ground = groundSampler(terrainField(T.p, ed.ctx.sim.world.h));
    const D = layerFor(T.p);
    applyStroke(D, { tool: 'road', points: P, width: this.road.width, shoulder: this.road.shoulder, surface: this.road.surface }, ground);
    ed.snapshot();
    const old = { ...T.ob.params };
    T.ob.params.layer = encodeLayer(D);
    if (!this.reground(old)) ed.rebuild();
    this.hint(`Road laid: ${P.length} points, ${this.road.width} m of ${this.road.surface}.`);
  }

  /* ---------------- areas: picking and their handles ---------------- */
  areaDown(e, T, q) {
    const ed = this.ed;
    const TE = ed.terrain;
    const a = T.areas[TE.area];
    // a handle of the picked area under the pointer?
    let h = null;
    let bd = 12;
    for (const hd of this.handleList) {
      const [sx, sy, sz] = this.screen(hd.p);
      if (sz > 1) continue;
      const d = Math.hypot(sx - e.clientX, sy - e.clientY);
      if (d < bd) (bd = d), (h = hd);
    }
    if (a && h && h.kind === 'point' && e.ctrlKey && areaPolygon(resolveArea(a)).length > 3) {
      // (Ctrl + click on a corner: away with it)
      ed.snapshot();
      const P = areaPolygon(resolveArea(a)).map((p) => p.slice());
      P.splice(h.n, 1);
      a.points = P;
      return ed.rebuild();
    }
    if (a && !h && q && e.shiftKey && resolveArea(a).shape === 'polygon') {
      ed.snapshot();
      a.points = insertPolygonPoint(areaPolygon(resolveArea(a)), ...toArea(resolveArea(a), q[0], q[1]));
      return ed.rebuild();
    }
    // inside the picked area: drag it by its centre
    if (a && !h && q && areaInside(resolveArea(a), q[0], q[1]) > 0) h = { kind: 'centre' };
    if (!h) {
      // another area (the topmost there), or none
      const j = q ? areaAt(T.areas, q[0], q[1]) : -1;
      TE.area = j;
      this.refresh();
      return;
    }
    const before = ed.state();
    const grab = q && h.kind === 'centre' ? [q[0] - resolveArea(a).x, q[1] - resolveArea(a).z] : [0, 0];
    let moved = false;
    this.drag = {
      move: (ev) => {
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return;
        const p = this.terrainPoint(ev, T);
        if (!p) return;
        moved = true;
        Object.assign(a, dragArea(a, h, p[0], p[1], grab));
        TE.drawOutlines();
        this.drawHandles(T);
      },
      up: () => {
        this.drag = null;
        if (!moved) return;
        ed.undo.push(before);
        ed.redo.length = 0;
        ed.rebuild();
      },
    };
  }

  /* ---------------- drawing ---------------- */
  drawRing(T) {
    const g = this.ring.geometry;
    if (!this.cursor || this.tool === 'areas') {
      g.setFromPoints([]);
      return;
    }
    const r = this.tool === 'road' ? this.road.width / 2 : this.brush.radius;
    const [cx, cz] = this.cursor;
    const pts = [];
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      pts.push(new THREE.Vector3(...this.drape(T, cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.12)));
    }
    g.setFromPoints(pts);
    this.ring.material.color.set(PREVIEW[this.tool] ?? 0xffffff);
    if (this.tool === 'road') this.drawRoad(T);
  }
  drawPreview(T, D, cells) {
    const n = cells.size;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const base = new THREE.Color(this.tool === 'paint' ? new THREE.Color(...surfaceColor(this.brush.surface)) : PREVIEW[this.tool] ?? 0xffffff);
    let j = 0;
    for (const [c, w] of cells) {
      const x = D.x0 + ((c % D.nx) + 0.5) * D.cell, z = D.z0 + (Math.floor(c / D.nx) + 0.5) * D.cell;
      const p = this.drape(T, x, z, 0.1);
      pos.set(p, j * 3);
      const f = this.tool === 'paint' || this.tool === 'vegetation' ? (w >= 0.4 ? 1 : 0.25) : 0.35 + 0.65 * w;
      col.set([base.r * f, base.g * f, base.b * f], j * 3);
      j++;
    }
    const g = this.preview.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    // (a point's size, attenuated, is in units of half the view's height at a distance of 1: a cell across)
    this.preview.material.size = (D.cell * 0.95) / Math.tan(((this.ed.ctx.view.camera.fov ?? 50) * Math.PI) / 360);
  }
  clearPreview() {
    const g = this.preview.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
  }
  drawRoad(T) {
    const pts = T ? [...this.roadPts, ...(this.cursor && this.roadPts.length ? [this.cursor] : [])].map(([x, z]) => new THREE.Vector3(...this.drape(T, x, z, 0.15))) : [];
    this.roadLine.geometry.setFromPoints(pts);
  }
  /** The picked area's handles (the Areas tool). */
  drawHandles(T = this.cur()) {
    const a = T && this.tool === 'areas' ? T.areas[this.ed.terrain.area] : null;
    this.handleList = a ? areaHandles(a).map((hd) => ({ ...hd, p: this.drape(T, hd.x, hd.z, 0.2) })) : [];
    const COL = { centre: [1, 0.7, 0.28], width: [0.3, 0.8, 1], depth: [0.3, 0.8, 1], turn: [0.4, 1, 0.45], point: [1, 1, 1] };
    const g = this.handles.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.handleList.flatMap((hd) => hd.p)), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.handleList.flatMap((hd) => COL[hd.kind])), 3));
  }

  /* ---------------- keys ---------------- */
  key(e) {
    const ed = this.ed;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') return void (e.preventDefault(), e.shiftKey ? ed.doRedo() : ed.doUndo());
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') return void (e.preventDefault(), ed.doRedo());
    if (this.tool === 'areas' && ed.terrain.area >= 0) {
      if (e.code === 'Escape') return void ((ed.terrain.area = -1), this.refresh());
      if (ed.terrain.key(e)) return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyV') return this.toggleTilt();
    if (e.code === 'KeyM') return void ((this.topo.on = !this.topo.on), this.refresh());
    if (e.code === 'KeyW') return void ((this.wind.on = !this.wind.on), this.refresh());
    if (e.code === 'KeyF') return this.fit();
    if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      const b = this.brush;
      b.radius = r2(Math.max(0.3, Math.min(40, b.radius * (e.code === 'BracketLeft' ? 1 / 1.2 : 1.2))));
      this.gui?.controllersRecursive().forEach((c) => c.updateDisplay());
      const T = this.cur();
      if (T) this.drawRing(T);
      return;
    }
    if (this.tool === 'road') {
      if (e.code === 'Enter') return void (e.preventDefault(), this.layRoad());
      if (e.code === 'Escape') return void ((this.roadPts = []), this.drawRoad(this.cur()), this.hint(''));
      if (e.code === 'Backspace') return void (e.preventDefault(), this.roadPts.pop(), this.drawRoad(this.cur()));
    }
    const n = e.code.match(/^Digit(\d)$/)?.[1];
    if (n != null && TOOLS[(+n + 9) % 10]) this.setTool(TOOLS[(+n + 9) % 10][0]);
  }

  setTool(t) {
    if (this.tool === 'road' && t !== 'road') this.roadPts = [];
    this.tool = t;
    this.refresh();
  }
  hint(t) {
    if (this.hintEl) this.hintEl.textContent = t ?? '';
  }

  /* ---------------- the panel ---------------- */
  /** The panel and the view's drawings again (the terrain, its areas, the layer as they are now). */
  refresh() {
    if (!this.on()) return;
    const ed = this.ed;
    this.ensure();
    const T = this.cur();
    ed.terrain.drawOutlines();
    this.drawHandles(T);
    this.drawRoad(T);
    const P = this.panel;
    const scroll = P.scrollTop;
    this.gui?.destroy();
    this.gui = null;
    P.replaceChildren();
    const terrains = this.terrains();
    P.append(el('h3', {}, '⛰ Terrain', el('span', { class: 'muted' }, ed.ctx.scene.name ?? '')));
    if (terrains.length > 1)
      P.append(
        el('select', { title: 'The terrain you edit', onchange: (e) => ((this.k = +e.target.value), (ed.sel = this.k), (ed.terrain.area = -1), this.fit(), this.refresh()) }, ...terrains.map((t) => el('option', { value: t.k, selected: t.k === this.k }, `${t.node.params?.name ?? 'Terrain'} #${t.k + 1} (${t.node.params?.width ?? 30} × ${t.node.params?.depth ?? 30} m)`))),
      );
    if (!T) {
      const busy = !!this.taking;
      P.append(
        el('p', { class: 'muted' }, 'This scene has no terrain: its ground is built in code. Take it over to shape the real landscape with the brushes and areas (its buildings, quays, trees and props stay as they are), or lay a new flat terrain over the world.'),
        el('div', { class: 'row' }, el('button', { class: 'wide', id: 'takeOverGround', disabled: busy, title: 'Sample the scene’s ground (its heights, surfaces and water) into a terrain that then lays it: the brushes, areas, roads and water edit it. Saving the scene keeps it.', onclick: () => this.takeOver() }, '⛰ Take over this ground'), el('button', { class: 'wide', disabled: busy, onclick: () => this.newTerrain() }, '+ New terrain')),
      );
      this.progressEl = el('p', { class: 'hint' }, this.taking?.line ?? '');
      P.append(this.progressEl);
      return;
    }
    if (T.p.heightmap && this.tookOver) P.append(el('p', { class: 'hint' }, this.tookOver));
    // the view
    P.append(
      el('div', { class: 'row' }, el('button', { 'data-view': 'top', class: this.tilt ? '' : 'on', title: 'Straight down (V)', onclick: () => this.tilt && this.toggleTilt() }, '⊤ Top'), el('button', { 'data-view': 'tilt', class: this.tilt ? 'on' : '', title: 'Tilted, to look at it in 3D: the middle button or Alt + drag turns it (V)', onclick: () => this.tilt || this.toggleTilt() }, '◿ Tilt 3D'), el('button', { title: 'The whole terrain in view (F)', onclick: () => this.fit() }, '⤢ Fit'), el('button', { class: this.topo.on ? 'on' : '', title: 'A topographic map over the ground: contour lines, the ground by height or by what it is, the trees (M)', onclick: () => ((this.topo.on = !this.topo.on), this.refresh()) }, '🗺 Map'), el('button', { class: this.wind.on ? 'on' : '', title: 'The wind: its direction and strength as arrows (or streamlines) over the map and in the tilted view (W)', onclick: () => ((this.wind.on = !this.wind.on), this.refresh()) }, '🌬 Wind'), el('button', { class: this.run.on ? 'on' : '', title: 'Run the weather here at its speed: the trees sway, the rain falls, the snow builds, the ground gets wet', onclick: () => this.runWeather(!this.run.on) }, this.run.on ? '⏸ Weather' : '▶ Weather')),
      el('p', { class: 'muted small' }, 'Wheel: zoom · right drag: pan · [ ]: brush size · 1–0: tools · Ctrl+Z: undo'),
    );
    // the tools
    P.append(el('div', { class: 'tools' }, ...TOOLS.map(([k, label, title], n) => el('button', { class: this.tool === k ? 'on' : '', title: `${title} (${(n + 1) % 10})`, onclick: () => this.setTool(k) }, label))));
    this.hintEl = el('p', { class: 'hint' });
    P.append(this.hintEl);
    const box = el('div', { class: 'gui' });
    P.append(box);
    const gui = (this.gui = new GUI({ container: box, title: TOOLS.find(([k]) => k === this.tool)?.[1] ?? 'Terrain', width: 330 }));
    // (a field of the terrain changed: undo goes back to the scene before it)
    const before = ed.state();
    const change = () => {
      ed.undo.push(before);
      ed.redo.length = 0;
      ed.rebuild();
    };
    const b = this.brush;
    const redraw = () => this.drawRing(T);
    if (this.tool === 'areas') {
      ed.terrain.folder(gui, T.ob, change);
      this.hint('Click an area to pick it · drag its centre, its blue handles to size it, the green one to turn it · Shift+click: a corner on a polygon’s edge, Ctrl+click a corner: away · Del · Ctrl+D');
    } else if (this.tool === 'road') {
      gui.add(this.road, 'width', 0.5, 20, 0.1).name('Width (m)').onChange(redraw);
      gui.add(this.road, 'shoulder', 0, 10, 0.1).name('Shoulders (m, blending in)');
      gui.add(this.road, 'surface', ['gravel', 'paving', 'soil', 'sand', 'mud', 'rock', 'volcanic', 'ash']).name('Surface');
      gui.add({ lay: () => this.layRoad() }, 'lay').name('Lay the road (Enter)');
      this.hint('Click the points of the road · Enter or double click lays it · Backspace: its last point · Esc: drop it');
    } else {
      gui.add(b, 'radius', 0.3, 40, 0.1).name('Radius (m)  [ ]').onChange(redraw);
      if (this.tool !== 'paint' && this.tool !== 'vegetation') gui.add(b, 'strength', 0.02, this.tool === 'smooth' || this.tool === 'flatten' ? 1 : 10, 0.01).name(this.tool === 'smooth' || this.tool === 'flatten' ? 'Strength (1: fully)' : this.tool === 'erase' ? 'Strength' : 'Strength (m)');
      gui.add(b, 'falloff', 0, 1, 0.05).name('Falloff (0: a hard edge)');
      if (this.tool === 'flatten') {
        gui.add(b, 'fixed').name('At a height (else: where it begins)');
        gui.add(b, 'height', -10, 20, 0.05).name('Height (m above the base)');
      }
      if (this.tool === 'paint') gui.add(b, 'surface', SURFACE_KEYS).name('Surface');
      if (this.tool === 'vegetation') {
        // the forests (PLAN3 CW): their trees, undergrowth and forest floor in one click
        const ff = gui.addFolder('Forests (fill the fields below)');
        const names = { needle: '🌲 Needle forest (spruce, fir, pine)', broadleaf: '🌳 Oak and mixed broadleaf', jungle: '🌴 Jungle (giants, palms, lianas, ferns)', bamboo: '🎋 Bamboo grove (clumps of culms)' };
        for (const [k, v] of Object.entries(FORESTS)) ff.add({ go: () => (Object.assign(this.veg, v), this.refresh()) }, 'go').name(names[k] ?? k);
        for (const k of VEG_KEYS) {
          if (k === 'vegSeed') continue;
          const s = VEG_PARAMS[k];
          (s.options ? gui.add(this.veg, k, s.options) : gui.add(this.veg, k, s.min, s.max, s.step)).name(s.label);
        }
        this.hint('Each stroke plants these (trees none and nothing else: clears the planting, the areas’ too)');
      } else this.hint(TOOLS.find(([k]) => k === this.tool)?.[2] ?? '');
    }
    this.mapFolder(gui);
    this.windFolder(gui);
    this.weatherFolder(gui);
    this.natureFolder(gui);
    // water: the painted water's level, the base surface's
    const D = decodeLayer(T.ob.params.layer);
    const fw = gui.addFolder('Water level').close();
    const lv = { get painted() { return D?.water ?? T.p.level ?? -0.2; }, set painted(v) { const L = layerFor(T.p); L.water = v; T.ob.params.layer = encodeLayer(L); } };
    fw.add(lv, 'painted', -10, 20, 0.05).name('Painted water (m above the base)').onFinishChange(change);
    T.ob.params.level ??= T.p.level;
    fw.add(T.ob.params, 'level', -10, 20, 0.05).name('Base water / lava (m)').onFinishChange(change);
    // the open sea at the base water level: its tide, the wind's fetch over it (PLAN3 CX: sim/seaState.js)
    for (const k of ['sea', 'tideRange', 'fetch']) {
      const s = MODELS.terrain.params[k];
      T.ob.params[k] ??= s.value;
      (typeof s.value === 'boolean' ? fw.add(T.ob.params, k) : fw.add(T.ob.params, k, s.min, s.max, s.step)).name(s.label).onFinishChange(change);
    }
    // the ground itself
    const fg = gui.addFolder('Ground (the terrain’s own)').close();
    for (const k of ['width', 'depth', 'base', 'surface', 'moisture', 'tall', 'edge', 'seed']) {
      const s = MODELS.terrain.params[k];
      T.ob.params[k] ??= s.value;
      (s.options ? fg.add(T.ob.params, k, s.options) : fg.add(T.ob.params, k, s.min, s.max, s.step)).name(s.label).onFinishChange(change);
    }
    // the brush layer
    const fl = gui.addFolder('Brush layer').close();
    const stats = layerStats(D);
    fl.add({ s: stats }, 's').name('Cells').disable();
    fl.add({ clear: async () => { if (!D || !(await askConfirm('Clear everything the brushes did on this terrain?', { ok: 'Clear', danger: true }))) return; ed.snapshot(); T.ob.params.layer = null; ed.rebuild(); } }, 'clear').name('Clear the brush layer');
    P.scrollTop = scroll;
    this.drawTopo(T);
    this.showWind(this.wind.on);
  }

  /* ---------------- the topographic map (PLAN3 CW) ---------------- */
  mapFolder(gui) {
    const f = gui.addFolder('🗺 Topographic map (M)');
    if (!this.topo.on) f.close();
    const redraw = () => this.drawTopo();
    f.add(this.topo, 'on').name('Show it').onChange(() => this.refresh());
    f.add(this.topo, 'interval', 0.1, 20, 0.1).name('Contour interval (m)').onFinishChange(redraw);
    f.add(this.topo, 'mode', { 'By height': 'height', 'By ground (materials)': 'materials', 'Run-off and floods': 'flow', 'Lines only': 'none' }).name('Colour').onChange(redraw);
    f.add(this.topo, 'flood', 0.1, 5, 0.1).name('Flood: the water rising (m)').onFinishChange(redraw);
    f.add(this.topo, 'trees').name('Trees and plants').onChange(redraw);
  }
  /** The map over the ground as it is now (its legend too); hidden when it is off. */
  drawTopo(T = this.cur()) {
    const show = this.topo.on && !!T && this.on();
    this.topoOverlay.show(show);
    this.legend.hidden = !show;
    if (!show) return;
    const w = this.ed.ctx.sim?.world;
    if (!w) return;
    const F = terrainField(T.p, w.h);
    const G = topoGrid(F);
    const lines = contourLines(G, Math.max(0.05, this.topo.interval));
    // where the rain runs and gathers, the low ground a rise of the water floods (PLAN3 CX), and where
    // the simulation has it running now (the rain water's field, sim/rainPuddles.js)
    if (this.topo.mode === 'flow') flowLayer(G, this.topo.flood, w, T);
    // the trees in the terrain's box (their trunk's foot, their crown's reach)
    const trees = [];
    if (this.topo.trees)
      for (const t of w.trees ?? []) {
        const s0 = t.segs?.[0];
        if (!s0) continue;
        const [lx, , lz] = T.frame.toLocal(...s0.a);
        if (Math.abs(lx) > T.p.width / 2 || Math.abs(lz) > T.p.depth / 2) continue;
        let r = 0.5;
        for (let n = 0; n < t.segs.length; n += 4) r = Math.max(r, Math.hypot(t.segs[n].b[0] - s0.a[0], t.segs[n].b[2] - s0.a[2]));
        trees.push({ x: s0.a[0], y: s0.a[1], z: s0.a[2], r, kind: t.kind });
      }
    this.topoOverlay.setTop(!this.tilt);
    this.topoOverlay.draw(G, lines, { mode: this.topo.mode, trees, toWorld: (x, y, z) => T.frame.toWorld(x, y, z), lift: w.h * 0.6 + 0.04, SURFACE_KEYS, showTrees: this.topo.trees });
    const items = legendItems(G, this.topo.mode === 'none' ? 'height' : this.topo.mode, SURFACE_KEYS, trees.map((t) => t.kind));
    const hex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
    this.legend.replaceChildren(
      el('h4', {}, this.topo.mode === 'materials' ? 'Ground and vegetation' : this.topo.mode === 'flow' ? 'Run-off and floods' : 'Height and vegetation'),
      el('div', { class: 'item' }, el('span', { class: 'sw line' }), `Contours every ${this.topo.interval} m (thick: every ${+(this.topo.interval * 5).toFixed(2)} m)`),
      ...items.map(([c, label]) => el('div', { class: 'item' }, el('span', { class: 'sw', style: `background:${hex(c)}` }), label)),
      el('div', { class: 'muted small' }, `${G.min.toFixed(1)}–${G.max.toFixed(1)} m above the world's ground · ${lines.length} contour levels · ${trees.length} trees`),
    );
    this.lastTopo = { levels: lines.length, trees: trees.length, cells: G.nx * G.nz };
  }

  /* ---------------- the wind on the map and in the view (PLAN3 DE) ---------------- */
  windFolder(gui) {
    const f = gui.addFolder('🌬 Wind on the map (W)');
    if (!this.wind.on) f.close();
    const redraw = () => this.drawWind();
    f.add(this.wind, 'on').name('Show it').onChange(() => this.refresh());
    f.add(this.wind, 'mode', { 'Arrows': 'arrows', 'Streamlines': 'streamlines' }).name('As').onChange(redraw);
    f.add(this.wind, 'above', 0.5, 40, 0.5).name('Height over the ground (m)').onFinishChange(redraw);
    f.add(this.wind, 'spacing', 1, 20, 0.5).name('Spacing (m)').onFinishChange(redraw);
  }
  /** The wind shown (and drawn again twice a second while it is: the weather may be running) or hidden. */
  showWind(on) {
    const show = !!on && this.on() && !!this.cur();
    this.windOverlay.show(show);
    this.windLegendEl.hidden = !show;
    clearInterval(this.windTimer);
    this.windTimer = null;
    if (!show) return;
    this.drawWind();
    this.windTimer = setInterval(() => {
      if (!this.on() || !this.wind.on) return this.showWind(false);
      if (this.ed.ctx.state?.running) this.drawWind();
    }, 500);
  }
  /** The wind over the terrain as it is now: arrows or streamlines, their legend. */
  drawWind(T = this.cur()) {
    const sim = this.ed.ctx.sim;
    if (!T || !sim?.world) return;
    const t0 = performance.now();
    const F = (this.windF?.p === T.p && this.windF.h === sim.world.h ? this.windF : (this.windF = { p: T.p, h: sim.world.h, F: terrainField(T.p, sim.world.h) })).F;
    const ground = groundSampler(F);
    const W = this.wind;
    const o = { width: T.p.width, depth: T.p.depth, spacing: W.spacing, above: W.above, ground, toWorld: (x, y, z) => T.frame.toWorld(x, y, z), toLocal: (x, y, z) => T.frame.toLocal(x, y, z) };
    const lift = sim.world.h * 0.6 + 0.1;
    let shapes, max = 0;
    if (W.mode === 'streamlines') {
      const lines = streamlines(sim, { ...o, seedEvery: W.spacing * 2, step: Math.max(0.5, W.spacing / 3), steps: 40 });
      for (const L of lines) for (const v of L.speeds) max = Math.max(max, v);
      shapes = streamShapes(lines, { lift, head: Math.max(0.4, W.spacing * 0.25) });
    } else {
      const S = windSamples(sim, o);
      max = S.max;
      shapes = arrowShapes(S, { flat: !this.tilt, lift });
    }
    this.windOverlay.setTop(!this.tilt);
    this.windOverlay.draw(shapes);
    const Wx = sim.weather ?? {};
    const hex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
    this.windLegendEl.replaceChildren(
      el('h4', {}, `Wind ${W.above} m over the ground`),
      ...windLegend(max).map(([c, label]) => el('div', { class: 'item' }, el('span', { class: 'sw', style: `background:${hex(c)}` }), label)),
      el('div', { class: 'muted small' }, `The weather's: ${Wx.windSpeed ?? 0} m/s towards ${Wx.windDir ?? 0}° · here up to ${max.toFixed(1)} m/s`),
    );
    this.lastWind = { mode: W.mode, max, segs: shapes.lines.length / 6, ms: performance.now() - t0 };
  }

  /* ---------------- the weather, seen at once (PLAN3 CW) ---------------- */
  /** The scene's weather here: set it and it is in the simulation and the view at once (no rebuild). */
  weatherFolder(gui) {
    const C = this.ed.ctx;
    const W = C.weatherHere?.();
    if (!W) return;
    const f = gui.addFolder('☁ Weather (seen at once)');
    if (!this.run.on) f.close();
    const apply = () => {
      C.applyWeather?.();
      if (this.wind.on) this.drawWind();
      this.hint(`Weather: ${W.ambient} °C, wind ${W.windSpeed} m/s towards ${W.windDir}°, ${W.rain} mm/h ${W.ambient <= 0 ? 'snow' : 'rain'}, ${W.season}${this.run.on ? ` · running ×${this.run.speed}` : ' · ▶ Weather runs it'}`);
    };
    f.add(W, 'windSpeed', 0, 35, 0.1).name('Wind (m/s)').onChange(apply);
    f.add(W, 'windDir', 0, 360, 5).name('Wind towards (°)').onChange(apply);
    f.add(W, 'rain', 0, 50, 0.5).name('Rain / snow (mm/h; snow at ≤ 0 °C)').onChange(apply);
    f.add(W, 'ambient', -25, 45, 0.5).name('Temperature (°C)').onChange(apply);
    f.add(W, 'humidity', 0, 1, 0.01).name('Humidity').onChange(apply);
    f.add(W, 'sunshine', 0, 1, 0.05).name('Sunshine').onChange(apply);
    f.add(W, 'fog', 0, 1, 0.01).name('Fog').onChange(apply);
    W.time ??= 12;
    f.add(W, 'time', 0, 23.99, 0.25).name('Time of day (h)').onChange(apply);
    f.add(W, 'season', ['spring', 'summer', 'autumn', 'winter']).name('Season').onChange((s) => {
      // (a season's typical day: its air, rain, sun; the rest as set)
      const S = SEASONS[s];
      if (S) for (const k of ['ambient', 'humidity', 'sunshine']) W[k] = S[k];
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      apply();
    });
    // the preview run: the simulation at a speed, the snow and its melt faster still
    f.add(this.run, 'speed', 1, 200, 1).name('Run at (× real time)').onChange(() => this.run.on && (C.state.timeScale = this.run.speed));
    f.add(this.run, 'snowSpeed', 1, 600, 1).name('Snow builds / melts faster (×)').onChange((v) => ((W.snowSpeed = v), apply()));
    f.add({ go: () => this.runWeather(!this.run.on) }, 'go').name(this.run.on ? '⏸ Stop the weather' : '▶ Run the weather');
    f.add({ reset: () => (this.runWeather(false), C.restart()) }, 'reset').name('⟲ Back to the ground as edited');
  }
  /**
   * Nature's forces (PLAN3 CZ: sim/nature.js), started here at the middle of the view (where the
   * camera looks): an earthquake (its magnitude; under the sea: its tsunami too), a tsunami, a
   * tornado (its EF) or a dust devil, a meteor strike (its size), a meteor shower, a comet. The
   * simulation runs to show it (▶ Weather's run at real time if it was stopped).
   */
  natureFolder(gui) {
    const C = this.ed.ctx;
    const f = gui.addFolder('🌋 Nature’s forces').close();
    const N = (this.natureP ??= { magnitude: 6.8, undersea: false, height: 4, ef: 2, size: 0.5 });
    const here = () => {
      const t = C.view?.controls?.target;
      if (!t) return null;
      const l = C.view.root ? C.view.root.worldToLocal(t.clone()) : t;
      return [l.x, l.z];
    };
    const go = (a, what) => {
      const sim = C.sim;
      if (!sim?.world) return;
      natureAction(sim, a);
      if (!C.state.running) {
        C.state.timeScale = 1;
        C.state.running = true;
      }
      this.hint(`${what}: started (the simulation runs to show it)`);
    };
    f.add(N, 'magnitude', 3, 9.5, 0.1).name('Quake magnitude (M)');
    f.add(N, 'undersea').name('…under the sea (a tsunami)');
    f.add({ q: () => go({ earthquake: { magnitude: N.magnitude, epicentre: here(), undersea: N.undersea || undefined } }, `An M ${N.magnitude} earthquake`) }, 'q').name('〰 Earthquake here');
    f.add(N, 'height', 0.5, 20, 0.5).name('Tsunami height (m)');
    f.add({ t: () => go({ tsunami: { height: N.height } }, `A ${N.height} m tsunami`) }, 't').name('🌊 Tsunami');
    f.add(N, 'ef', 0, 5, 1).name('Tornado strength (EF)');
    f.add({ t: () => go({ tornado: { strength: N.ef, at: here() } }, `An EF${N.ef} tornado`) }, 't').name('🌪 Tornado here');
    f.add({ d: () => go({ dustDevil: { at: here() } }, 'A dust devil') }, 'd').name('Dust devil here');
    f.add(N, 'size', 0.1, 3, 0.05).name('Meteor size (m)');
    f.add({ m: () => go({ meteor: { size: N.size, at: here() } }, `A ${N.size} m meteor`) }, 'm').name('☄ Meteor strike here');
    f.add({ s: () => go({ meteorShower: { duration: 180 } }, 'A meteor shower') }, 's').name('✨ Meteor shower');
    f.add({ c: () => go({ comet: C.sim?.world?.nature?.comet ? false : { az: 250, alt: 22 } }, 'A comet') }, 'c').name('Comet in the sky (on / off)');
  }

  /** Run (or stop) the simulation here, at the preview's speed: the weather's effect seen at once. */
  runWeather(on) {
    const C = this.ed.ctx;
    this.run.on = !!on;
    if (on) {
      this.run.scale0 ??= C.state.timeScale;
      C.state.timeScale = this.run.speed;
      const W = C.weatherHere?.();
      if (W) W.snowSpeed = this.run.snowSpeed;
      C.applyWeather?.();
    } else if (this.run.scale0 != null) {
      C.state.timeScale = this.run.scale0;
      this.run.scale0 = null;
    }
    C.state.running = this.run.on;
    if (this.on()) this.refresh();
  }
}

/** What a layer holds, in words. */
export function layerStats(D) {
  if (!D) return 'none yet';
  let h = 0, s = 0, v = 0;
  for (let c = 0; c < D.dh.length; c++) {
    if (Math.abs(D.dh[c]) >= 0.005) h++;
    if (D.surf[c]) s++;
    if (D.veg[c]) v++;
  }
  return `${h} shaped, ${s} painted, ${v} planted (${D.cell} m)`;
}

// (for the tests: an empty layer over a terrain of these params)
export { emptyLayer };
