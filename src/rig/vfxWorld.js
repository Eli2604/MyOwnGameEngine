/**
 * The Rig's VFX on the men in Play and in a film's world scene (FEAT-365, WP-LIGHTPAINT2): each effect of the VFX
 * library set for the world (its `world`: { all } everyone, { names } the men of those names; rig/vfxTrail.js
 * vfxOnMan) drawn on each such man's figure as on the Rig's stage (rig/vfxStage.js StageEffect, stepEffect): its
 * particles at his bone or at the tip of the 📦 object in his hand, its light trail through where it went.
 *
 *   stepWorldVfx(scene, list, figOf, dt, o)   each frame, after the men's figures are posed (render/enemies.js
 *                                             updateOperators): list the world's men ({ name, p, dead }), figOf(e)
 *                                             his figure ({ group, bones, carried }) or null; o: { storage, cam:
 *                                             [x, y, z] }. Nothing set for the world: no layer made.
 *   worldVfxLayer()                           the layer ({ clear(), readout() }), or null
 *
 * Its keys are sampled on each man's own clock (from when the effect came on him). A man's figure hidden (far, waiting,
 * devoured) or farther than LP.world.far from the camera: the pen lifted, his trail kept. At most LP.world.maxFigures
 * men at once (the nearest first in the list's order). The world is never dimmed (a trail's dark: the Rig's stage
 * only). The numbers: src/files/rules/lightPaint.json world.
 */
import * as THREE from 'three';
import { StageEffect, stepEffect, VfxLibraryReader, heldOn } from './vfxStage.js';
import { vfxOnMan, VFX_WORLD } from './vfxTrail.js';

/** The effects set for the world in a library (an attach and a world). */
export const worldEffects = (lib) => Object.values(lib?.items ?? {}).filter((d) => d.attach && d.world);

export class WorldVfxLayer {
  constructor(scene, reader = new VfxLibraryReader()) {
    this.scene = scene;
    this.reader = reader;
    this.group = new THREE.Group();
    this.group.name = 'worldVfx';
    scene.add(this.group);
    this.men = new Map(); // e → { fig, items: Map(id → StageEffect), t0, seen }
    this.time = 0;
    this.frame = 0;
    this.quads = 0;
  }
  /** Each frame: the effects set on each man of list, their trails. */
  step(list, figOf, dt = 0, o = {}) {
    this.time += Math.max(0, dt);
    const defs = worldEffects(this.reader.read(o.storage));
    const stamp = ++this.frame;
    this.quads = 0;
    let n = 0;
    const cam = o.cam ?? null, far2 = VFX_WORLD.far * VFX_WORLD.far;
    if (defs.length)
      for (const e of list ?? []) {
        if (n >= VFX_WORLD.maxFigures) break;
        const f = figOf(e);
        if (!f?.group) continue;
        const mine = defs.filter((d) => vfxOnMan(d, e, (bone) => heldOn(f, bone)));
        if (!mine.length) continue;
        n++;
        let M = this.men.get(e);
        if (!M) this.men.set(e, (M = { fig: f, items: new Map(), t0: this.time, seen: 0 }));
        // (another figure for him, the pool's: a new stroke, not a line from where the old one was)
        if (M.fig !== f) {
          M.fig = f;
          for (const it of M.items.values()) it.rec.lift();
        }
        M.seen = stamp;
        for (const [id, it] of M.items) if (!mine.some((d) => d.id === id)) (it.dispose(), M.items.delete(id));
        const P = e.p ?? f.group.position.toArray();
        const near = !cam || (P[0] - cam[0]) ** 2 + (P[1] - cam[1]) ** 2 + (P[2] - cam[2]) ** 2 <= far2;
        const shown = f.group.visible !== false && near;
        const t = this.time - M.t0;
        for (const d of mine) {
          let it = M.items.get(d.id);
          if (!it) M.items.set(d.id, (it = new StageEffect(this.group)));
          this.quads += stepEffect(it, d, f, t, this.time, shown).quads;
        }
      }
    // (a man gone from the world, or the effect off him: its effects gone)
    for (const [e, M] of this.men) {
      if (M.seen === stamp) continue;
      for (const it of M.items.values()) it.dispose();
      this.men.delete(e);
    }
  }
  /** The trails cleared. */
  clear() {
    for (const M of this.men.values()) for (const it of M.items.values()) it.rec.clear();
  }
  /** What is drawn: { men, effects, points, quads }. */
  readout() {
    let effects = 0, points = 0;
    for (const M of this.men.values()) {
      effects += M.items.size;
      for (const it of M.items.values()) points += it.rec.points.length;
    }
    return { men: this.men.size, effects, points, quads: this.quads };
  }
  dispose() {
    for (const M of this.men.values()) for (const it of M.items.values()) it.dispose();
    this.men.clear();
    this.scene.remove(this.group);
  }
}

const READER = new VfxLibraryReader();
let LAYER = null;
/** Each frame (render/enemies.js, Play and a film's world scene): the effects set on the men, their trails. */
export function stepWorldVfx(scene, list, figOf, dt = 0, o = {}) {
  if (!scene) return null;
  if (!LAYER) {
    // (nothing set for the world: no layer; the library looked at again every few frames)
    if (!worldEffects(READER.read(o.storage)).length) return null;
  } else if (LAYER.scene !== scene) {
    LAYER.dispose();
    LAYER = null;
  }
  LAYER ??= new WorldVfxLayer(scene, READER);
  LAYER.step(list, figOf, dt, o);
  return LAYER;
}
/** The world's layer (null: none made yet). */
export const worldVfxLayer = () => LAYER;
