import * as THREE from 'three';
import { RigPointLight, RigSpotLight } from './lightRig.js';
import { sampleLight } from '../models/lightAnim.js';
import { whenIsOn } from '../models/lightWhen.js';

/**
 * The scene's lights (library/models/light.json): world.lights built by the voxelizer, each an omni light
 * (RigPointLight: all round) or a directional one (RigSpotLight: a beam along its direction).
 * Stand-ins of the view's light rig (render/lightRig.js), so the shader's light count never
 * changes. On when its `when` says so (models/lightWhen.js): always, off, by time of day
 * (night, evening, day, an hour window) and season.
 *
 *   const R = new SceneLightRenderer(parent);
 *   R.setWorld(world); R.update(time, night); R.update(time, { night, hour, season }); R.updatePositions(world);
 */
export class SceneLightRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'scene lights';
    parent.add(this.group);
    this.items = [];
    this.world = null;
  }

  setWorld(world) {
    this.world = world;
    for (const it of this.items) it.l.dispose?.();
    this.group.clear();
    this.items = [];
    for (const L of world?.lights ?? []) this.items.push(this.make(L));
  }

  make(L) {
    const dir = L.kind === 'directional';
    const l = dir
      ? new RigSpotLight(L.colour ?? '#ffffff', 0, L.range ?? 18, Math.min(1.5, Math.max(0.02, L.cone ?? 0.45)), 0.3, 1.4)
      : new RigPointLight(L.colour ?? '#ffffff', 0, L.range ?? 18, 1.4);
    l.castShadow = !!L.castShadow;
    l.priority = 2;
    l.position.set(L.p[0], L.p[1], L.p[2]);
    if (dir) {
      l.target.position.set(L.p[0] + L.dir[0] * 10, L.p[1] + L.dir[1] * 10, L.p[2] + L.dir[2] * 10);
      this.group.add(l.target);
    }
    this.group.add(l);
    return { L, l, dir };
  }

  /** Its position moved in the world (an object moved in Edit world: the world is built again). */
  updatePositions(world) {
    if (world !== this.world) this.setWorld(world);
  }

  update(time = 0, night = false, ctx = null) {
    const tt = this.previewTime ?? time;
    // (night: a flag, or the whole state { night, sunUp, hour, time, season })
    const state = night && typeof night === 'object' ? { ...night } : { ...(ctx ?? {}), night: !!night };
    if (state.hour === undefined && Number.isFinite(+state.time)) state.hour = +state.time;
    for (const { L, l, dir } of this.items) {
      const on = whenIsOn(L.when, state);
      const K = L.keys?.length ? sampleLight({ keys: L.keys }, tt) : {};
      l.intensity = on ? (K.intensity ?? L.intensity) ?? 0 : 0;
      l.color.set(K.colour ?? L.colour ?? '#ffffff');
      l.distance = K.range ?? L.range ?? 18;
      // (its place and shadow as the world's entry has them: Edit world patches them live, WP-LIGHTUX editor/lightMarkers.js)
      l.position.set(L.p[0], L.p[1], L.p[2]);
      if (l.castShadow !== !!L.castShadow) l.castShadow = !!L.castShadow;
      if (dir) {
        // (a key's cone is in degrees, as the light's parameter is; the built light's is in radians)
        const cone = K.cone !== undefined ? (K.cone * Math.PI) / 180 : L.cone ?? 0.45;
        l.angle = Math.min(1.5, Math.max(0.02, cone));
        let D = L.dir;
        if (K.pan !== undefined || K.tilt !== undefined) {
          const pan = ((K.pan ?? 0) * Math.PI) / 180, tilt = ((K.tilt ?? 35) * Math.PI) / 180;
          D = [Math.sin(pan) * Math.cos(tilt), -Math.sin(tilt), Math.cos(pan) * Math.cos(tilt)];
        }
        l.target.position.set(L.p[0] + D[0] * 10, L.p[1] + D[1] * 10, L.p[2] + D[2] * 10);
        l.target.updateMatrixWorld();
      }
    }
  }

  dispose() {
    for (const it of this.items) it.l.dispose?.();
    this.group.parent?.remove(this.group);
    this.items = [];
  }
}
