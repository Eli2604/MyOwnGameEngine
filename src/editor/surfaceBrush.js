/**
 * The Terrain mode's brushes on whatever surface the cursor is on (FEAT-264, WP-BRUSH; editor/terrainMode.js
 * hands the pointer here first). Where there is no terrain, where the cursor is on a floor under a roof (the
 * catacombs' galleries, a hall), on a deck, a roof or a wall, a brush stroke is kept as the place's surface
 * paint (world/gen/terrain/surfacePaint.js) and laid on the world as it is built; the object brushes (🌿 Ivy, 🪨
 * Boulders) always go on the surface: ivy grows over the object, boulders are scattered against and on it.
 * A brush that makes no sense there (Plant, Reef, Dunes, Avalanche slope; fish over a dry floor) says why.
 *
 *  - The surface under the pointer: the voxels along the ray (world/gen/terrain/surfacePaint.js rayVoxels), under the
 *    cut-away's height when it is on.
 *  - The cut-away (✂): in a place underground or indoors everything over a height is not drawn (the
 *    renderer's clipping plane) and the pointer goes through it, so the floors under the roof are seen and
 *    painted. On by itself there, at the place's commonest covered floor plus 1.6 m (the numbers:
 *    src/files/rules/surfaceBrushes.json).
 *  - 📍 Walk-in start: a click on a floor sets where the walk-through starts (sim/walkStart.js, main.js
 *    setWalkStartAt), through the cut-away too. Its button here arms the sub navigation's 📍 (editor/sceneStartsBar.js,
 *    FEAT-380), which takes the surface under the pointer from hitAt.
 */
import * as THREE from 'three';
import { SURFACE_TOOLS, OBJECT_TOOLS, SURFACE_RULES, rayVoxels, floorCells, surfaceRefusal, strokeRefusal, swarmRegion, bouldersAlong, eraseSurfaceStrokes, surfaceStroke, coveredCol, applySurfaceStroke } from '../world/gen/terrain/surfacePaint.js';
import { walkHost } from '../sim/walkStart.js';
import { exposureOf } from '../sim/weather.js';
import { MODELS } from '../models/index.js';
import { notify } from '../ui/dialogs.js';
import { el } from '../ui/dom.js';

const CUT = SURFACE_RULES.cutaway;
/**
 * The 📍 walk-in start's mouse cursor (FEAT-308): a map pin, its tip the point clicked (a CSS cursor image; the
 * crosshair where images are not taken). No brush ring then: the pin's marker is drawn on the floor under it.
 */
const PIN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="32" viewBox="0 0 24 32"><path d="M12 31 C12 31 2 18 2 11 A10 10 0 0 1 22 11 C22 18 12 31 12 31 Z" fill="#e8413a" stroke="#ffffff" stroke-width="1.6"/><circle cx="12" cy="11" r="3.6" fill="#ffffff"/></svg>';
export const PIN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(PIN_SVG)}") 12 31, crosshair`;
/** The plants a click on goes to the terrain under them (a stroke over a forest paints the ground). */
const PLANTS = new Set(['tree', 'grass', 'vegetation', 'hedge', 'groundCover', 'deadWood', 'flowerBed', 'spiderWeb']);

/** Is the place enclosed (underground, indoors, an interior)? place: a zone or a scene. */
export function enclosedPlace(place) {
  return !!place && (exposureOf(place) !== 'outdoor' || !!place.interior);
}

/**
 * The commonest covered floor's height (m) of a world: the floors with something over them (a roof, rock),
 * weighted by how many columns have one there. → y or null (none, or too few to count).
 */
export function coveredFloorHeight(w) {
  const counts = new Map();
  let n = 0;
  for (let cz = 0; cz < w.nz; cz += 2)
    for (let cx = 0; cx < w.nx; cx += 2) {
      for (let y = 0; y < w.ny - 2; y++) {
        const m = w.mat[w.idx(cx, y, cz)], up = w.mat[w.idx(cx, y + 1, cz)];
        if (m && !up && coveredCol(w, cx, y + 1, cz)) {
          counts.set(y, (counts.get(y) ?? 0) + 1);
          n++;
          break;
        }
      }
    }
  let best = -1, bc = 0;
  for (const [y, c] of counts) if (c > bc) (bc = c), (best = y);
  if (best < 0 || bc < CUT.minFloorShare * (w.nx * w.nz) / 4) return null;
  return (best + 1) * w.h;
}

export class SurfaceBrush {
  constructor(tm) {
    this.tm = tm;
    this.cut = { on: false, y: 2, set: false };
    this.boulders = { size: 0, rock: '' };
    this.stroke = null;
  }
  get ed() {
    return this.tm.ed;
  }
  world() {
    return this.ed.ctx.sim?.world ?? null;
  }
  /** The place the paint is kept in: its zone (a world of places), or the scene. */
  host() {
    return walkHost(this.ed.ctx.scene);
  }

  /* ---------------- the cut-away ---------------- */
  /** Entering the Terrain mode: the cut-away on by itself in a place underground or indoors. */
  enter() {
    const w = this.world();
    if (w && !this.cut.set) {
      const zd = this.ed.ctx.scene?.zones?.[this.ed.ctx.scene.zone];
      const f = coveredFloorHeight(w);
      this.cut.on = enclosedPlace(zd ?? this.ed.ctx.scene) && f != null;
      this.cut.y = +((f ?? w.h) + CUT.aboveFloor).toFixed(2);
    }
    this.applyCut();
  }
  leave() {
    this.pinCursor(false);
    const R = this.ed.ctx.view?.renderer;
    if (R) R.clippingPlanes = [];
    this.stroke = null;
  }
  /** The renderer's clipping plane at the cut-away's height (the world's frame), or none. */
  applyCut() {
    const v = this.ed.ctx.view;
    if (!v?.renderer) return;
    if (!this.cut.on || !this.tm.on()) {
      v.renderer.clippingPlanes = [];
      return;
    }
    const y = v.root.localToWorld(new THREE.Vector3(0, this.cut.y, 0)).y;
    (this.plane ??= new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)).constant = y;
    v.renderer.clippingPlanes = [this.plane];
  }
  /** The height over which the pointer goes through (the cut-away's), or Infinity. */
  maxY() {
    return this.cut.on ? this.cut.y : Infinity;
  }

  /* ---------------- the surface under the pointer ---------------- */
  /** The surface under the pointer: { voxel, point, normal } (the world's frame), or null. */
  hitAt(e, { water = false } = {}) {
    const w = this.world();
    if (!w) return null;
    const { o, d } = this.tm.ray(e);
    const h = rayVoxels(w, [o.x, o.y, o.z], [d.x, d.y, d.z], { maxY: this.maxY(), water });
    if (h) return h;
    // (a thing drawn only, a deck afloat: the view's pick, when nothing is cut away)
    if (this.cut.on) return null;
    const p = this.ed.ctx.view?.pick?.(e.clientX, e.clientY);
    return p ? { voxel: p.voxel, point: p.point, normal: p.normal } : null;
  }
  /** Is the hit the terrain's open ground (or a plant on it), where its own brushes go? */
  onTerrain(hit, T) {
    if (!T || !hit || hit.voxel < 0) return false;
    const w = this.world();
    const own = w.owner[hit.voxel];
    const [cx, cy, cz] = w.coords(hit.voxel);
    if (coveredCol(w, cx, cy, cz) && !PLANTS.has(w.objectTree?.[own]?.rec?.type)) return false;
    if (own === this.tm.k) return true;
    return PLANTS.has(w.objectTree?.[own]?.rec?.type);
  }
  /** Does this press go to the surface (not the terrain's own brushes)? → the hit, or null. */
  wants(e) {
    const tool = this.tm.tool;
    if (tool !== 'walkstart' && !SURFACE_TOOLS.has(tool)) return null;
    const hit = this.hitAt(e, { water: tool === 'swarm' && this.tm.swarm.kind === 'fish' });
    if (!hit) return null;
    const T = this.tm.cur();
    if (tool === 'walkstart' || !T || OBJECT_TOOLS.has(tool)) return hit;
    return this.onTerrain(hit, T) ? null : hit;
  }

  /* ---------------- the pointer ---------------- */
  down(e) {
    const tool = this.tm.tool;
    if (tool !== 'walkstart' && !SURFACE_TOOLS.has(tool)) return false;
    const hit = this.wants(e);
    if (!hit) {
      // (nothing under the pointer for the surface's own tools, or no terrain: said, not a silent nothing)
      const own = tool === 'walkstart' || OBJECT_TOOLS.has(tool) || !this.tm.cur();
      if (own) this.say(SURFACE_RULES.refusals.noSurface);
      return own;
    }
    if (tool === 'walkstart') {
      this.ed.ctx.setWalkStartAt?.({ point: hit.point, normal: hit.normal, voxel: hit.voxel });
      this.drawMarker();
      return true;
    }
    const w = this.world();
    const [cx, cy, cz] = hit.voxel >= 0 ? w.coords(hit.voxel) : [0, 0, 0];
    const covered = hit.voxel >= 0 && coveredCol(w, cx, cy, cz);
    const why = surfaceRefusal(tool, { covered });
    if (why) {
      this.say(why, true);
      return true;
    }
    const pt = [...hit.point, ...hit.normal];
    this.stroke = { tool, pts: [pt], covered };
    this.tm.cv.setPointerCapture?.(e.pointerId);
    this.preview();
    return true;
  }
  /** The pin cursor on the Terrain mode's canvas (the walk-in start), or the default one. */
  pinCursor(on) {
    const cv = this.tm.cv;
    if (cv?.style) cv.style.cursor = on ? PIN_CURSOR : '';
  }
  move(e) {
    if (!this.tm.on()) return false;
    const tool = this.tm.tool;
    this.pinCursor(tool === 'walkstart');
    if (!this.stroke) {
      if (tool !== 'walkstart' && !SURFACE_TOOLS.has(tool)) return false;
      const hit = e.target === this.tm.cv ? this.wants(e) : null;
      if (!hit) return !this.tm.cur(); // (on the terrain: its own ring)
      this.drawRing(hit);
      return true;
    }
    const hit = this.hitAt(e, { water: tool === 'swarm' && this.tm.swarm.kind === 'fish' });
    if (!hit) return true;
    const S = this.stroke;
    const last = S.pts[S.pts.length - 1];
    const r = this.radius();
    if (Math.hypot(hit.point[0] - last[0], hit.point[1] - last[1], hit.point[2] - last[2]) >= Math.max(0.1, r / 8)) {
      S.pts.push([...hit.point, ...hit.normal]);
      this.preview();
    }
    this.drawRing(hit);
    return true;
  }
  up(e) {
    if (!this.stroke) return false;
    void e;
    const S = this.stroke;
    this.stroke = null;
    this.tm.clearPreview();
    this.commit(S);
    return true;
  }

  /** The radius a stroke paints with (the lava stream: half its width). */
  radius() {
    return this.tm.tool === 'lava' ? this.tm.lava.width / 2 : this.tm.brush.radius;
  }

  /** A stroke as it is kept: its tool's settings with it. */
  record(S) {
    const tm = this.tm, b = tm.brush;
    const host = this.host();
    const seed = ((host.surfacePaint?.length ?? 0) * 7 + S.pts.length) % 997 + 1;
    const o = { radius: this.radius(), strength: b.strength, falloff: b.falloff, seed };
    if (S.tool === 'paint') o.surface = b.surface;
    if (S.tool === 'flatten' && b.fixed) o.target = b.height;
    if (S.tool === 'lava') Object.assign(o, { width: tm.lava.width, depth: tm.lava.depth });
    if (S.tool === 'swarm') Object.assign(o, { kind: tm.swarm.kind, density: tm.swarm.density, near: tm.swarm.near, mix: { ...tm.swarm.mix } });
    if (S.tool === 'ivy') Object.assign(o, { kind: tm.ivy.kind, density: tm.ivy.density });
    if (S.tool === 'boulders') Object.assign(o, { size: this.boulders.size, rock: this.boulders.rock });
    return surfaceStroke(S.tool, S.pts, o);
  }

  /** The stroke into the place: its surface paint (one undo step, the scene built again), or boulders put in. */
  commit(S) {
    const ed = this.ed;
    const w = this.world();
    if (!w) return;
    const host = this.host();
    const s = this.record(S);
    const where = S.covered ? ' (under the roof)' : '';
    if (s.tool === 'swarm') {
      const R = swarmRegion(w, s, host.surfacePaint?.length ?? 0);
      if (!R.region) return void this.say(R.refused === 'dry' ? SURFACE_RULES.refusals.fishDry : 'Nothing painted.', true);
      s.region = R.region;
    }
    if (s.tool === 'boulders') {
      const recs = bouldersAlong(w, s);
      if (!recs.length) return void this.say('🪨 No floor beside or on that surface to put a boulder on.', true);
      ed.snapshot();
      ed.ctx.scene.objects.push(...recs);
      ed.rebuild();
      return void this.say(`🪨 ${recs.length} boulders put against and on it (each an object: move or delete them in Edit world).`);
    }
    const no = strokeRefusal(w, s);
    if (no) return void this.say(no, true);
    // (what it does there: the cells it covers now)
    const cells = s.tool === 'ivy' || s.tool === 'swarm' ? null : floorCells(w, s.pts, s.radius, s.falloff ?? 0.5).size;
    if (cells === 0) return void this.say('Nothing under the brush to paint on: no floor near where you painted.', true);
    ed.snapshot();
    if (s.tool === 'erase') {
      const before = host.surfacePaint?.length ?? 0;
      host.surfacePaint = eraseSurfaceStrokes(host.surfacePaint, s.pts, s.radius);
      if (!host.surfacePaint.length) delete host.surfacePaint;
      this.say(`⌫ ${before - (host.surfacePaint?.length ?? 0)} strokes painted on the surfaces here taken away.`);
    } else {
      (host.surfacePaint ??= []).push(s);
      const label = this.tm.toolLabel?.(s.tool) ?? s.tool;
      this.say(s.tool === 'ivy' ? `🌿 Ivy grown over the surface from ${s.pts.length} points.` : s.tool === 'swarm' ? `${s.kind === 'fish' ? 'Fish' : 'Insects'} painted over ${s.region.area} m²${where}: they come near the eye.` : `${label} painted on the surface${where}: ${cells} cells.`);
    }
    ed.rebuild();
  }

  /* ---------------- drawing ---------------- */
  /** The brush's ring on the surface, in its plane. */
  drawRing(hit) {
    if (this.tm.tool === 'walkstart') return this.drawPin(hit);
    const r = Math.max(this.radius(), 0.15);
    const n = new THREE.Vector3(...hit.normal).normalize();
    const a = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(n, a).normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    const c = new THREE.Vector3(...hit.point).addScaledVector(n, 0.06);
    const pts = [];
    for (let k = 0; k <= 48; k++) {
      const t = (k / 48) * Math.PI * 2;
      pts.push(c.clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r));
    }
    this.tm.ring.geometry.setFromPoints(pts);
    this.tm.ring.material.color.set(this.tm.previewColor?.(this.tm.tool) ?? 0xffffff);
  }
  /**
   * The walk-in start's marker under the pin cursor (FEAT-308; no brush ring): a small circle on the floor and a
   * post up to the eye's height (the walk-in's eyeAbove), where the walk-through would start.
   */
  drawPin(hit) {
    const eye = SURFACE_RULES.walkIn?.eyeAbove ?? 1.6;
    const c = new THREE.Vector3(...hit.point);
    // (on a wall: at its foot, as the click does; the marker stands up all the same)
    c.y += 0.04;
    const pts = [];
    for (let k = 0; k <= 32; k++) {
      const t = (k / 32) * Math.PI * 2;
      pts.push(c.clone().add(new THREE.Vector3(Math.cos(t) * 0.3, 0, Math.sin(t) * 0.3)));
    }
    pts.push(c.clone(), c.clone().add(new THREE.Vector3(0, eye, 0)));
    this.tm.ring.geometry.setFromPoints(pts);
    this.tm.ring.material.color.set(this.tm.previewColor?.('walkstart') ?? 0x4dff7a);
  }
  /** The stroke so far: the floor cells it covers (a wall's points for the object brushes). */
  preview() {
    const S = this.stroke;
    const w = this.world();
    if (!S || !w) return;
    const pos = [];
    if (OBJECT_TOOLS.has(S.tool) || S.tool === 'swarm') for (const p of S.pts) pos.push(p[0] + p[3] * 0.05, p[1] + p[4] * 0.05, p[2] + p[5] * 0.05);
    else for (const C of floorCells(w, S.pts, this.radius(), this.tm.brush.falloff).values()) pos.push((C.cx + 0.5) * w.h, (C.row + 1) * w.h + 0.05, (C.cz + 0.5) * w.h);
    const g = this.tm.preview.geometry;
    const col = new THREE.Color(this.tm.previewColor?.(S.tool) ?? 0xffffff);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 3).map((_, i) => [col.r, col.g, col.b][i % 3]), 3));
    g.computeBoundingSphere();
    this.tm.preview.material.size = (w.h * 0.95) / Math.tan(((this.ed.ctx.view.camera.fov ?? 50) * Math.PI) / 360);
  }
  /** The walk-in start's marker drawn again (the scene's markers). */
  drawMarker() {
    const v = this.ed.ctx.view, sim = this.ed.ctx.sim;
    if (sim?.markers && v?.markers) v.markers.setMarkers(sim.markers, sim.world);
  }
  say(t, warn = false) {
    this.tm.hint(t);
    if (warn) notify(t, { key: 'surface-brush', ms: 5000 });
  }

  /* ---------------- the panel ---------------- */
  /**
   * The cut-away and the walk-in start, at the top of the Terrain panel (FEAT-308: "Where is the turn on ✂ Cut
   * away ??", "it's even not clear to me what cut-away should do"): the switch named for what it does (a section
   * view), a line saying it, whether it is on by itself here, its height slider labelled; the 📍 walk-in start
   * beside it.
   */
  panelRow() {
    const w = this.world();
    const top = w?.size?.[1] ?? 10;
    const on = this.cut.on;
    const auto = !this.cut.set && on;
    const label = el('span', { class: 'muted small' }, `${this.cut.y.toFixed(1)} m`);
    const slider = el('input', { type: 'range', id: 'cutAwayHeight', min: 0.2, max: top, step: 0.1, value: this.cut.y, title: 'Everything above this height (m) is hidden', oninput: (e) => ((this.cut.y = +e.target.value), (this.cut.set = true), this.applyCut(), (label.textContent = `${this.cut.y.toFixed(1)} m`)) });
    const toggle = () => ((this.cut.on = !this.cut.on), (this.cut.set = true), this.applyCut(), this.tm.refresh());
    return el(
      'div',
      { class: 'cutaway' },
      el(
        'div',
        { class: 'row' },
        el('button', { id: 'cutAwayToggle', class: on ? 'on' : '', title: 'A section view: everything above a height is hidden, so the floors under a roof (a gallery underground, the rooms of a building) are seen and painted. Click again to show all.', onclick: toggle }, on ? '✂ Cut away: on (section view)' : '✂ Cut away: off'),
        // (the sub navigation's 📍 Walk-in start armed: one tool for it, beside 🔥 and 🪂, FEAT-380: editor/sceneStartsBar.js)
        el('button', { class: this.ed.starts?.armed === 'walk' ? 'on' : '', title: 'Click a floor: where the walk-through starts (you face the way the camera looks); saved with the scene. The mouse pointer becomes a pin. (The same as 📍 in the bar above.)', onclick: () => (this.ed.starts ? this.ed.starts.arm('walk') : this.tm.setTool('walkstart')) }, '📍 Walk-in start'),
      ),
      el('p', { class: 'muted small' }, on ? `A section view: everything above ${this.cut.y.toFixed(1)} m is hidden, to see and paint the floors under the roof${auto ? ' (on by itself: this place is underground or indoors)' : ''}. The brushes and the 📍 walk-in start go through to the floor.` : 'Off: everything shown. Turn it on to hide everything above a height and see (and paint) the floors under a roof: underground, indoors. It is on by itself in such places.'),
      ...(on ? [el('label', { class: 'row', title: 'Everything above this height is hidden' }, el('span', { class: 'small' }, 'Hide above'), slider, label)] : []),
    );
  }
  /** The fields of the boulders' brush. */
  bouldersFolder(gui) {
    const B = SURFACE_RULES.boulders;
    gui.add(this.tm.brush, 'radius', 0.3, 20, 0.1).name('Spread (m)  [ ]');
    gui.add(this.tm.brush, 'strength', 0.1, 2, 0.05).name('How many (× the rule’s per metre)');
    gui.add(this.boulders, 'size', 0, 4, 0.05).name(`Size (m; 0: ${B.size[0]}–${B.size[1]})`);
    gui.add(this.boulders, 'rock', { 'Mixed': '', ...Object.fromEntries(MODELS.boulder.params.rock.options.map((k) => [k, k])) }).name('Rock');
  }
}

/** For the tests: a stroke laid on a world as the build would (world/gen/terrain/surfacePaint.js). */
export { applySurfaceStroke };
