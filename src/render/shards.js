import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { cursor, eventsOf } from '../sim/events.js';

/**
 * Glass shards: when a pane breaks (a `glass` event: a round, a blow, the heat, a blast) a burst
 * of glinting slivers falls from it, bounces once on what is under it and lies a moment. Drawn
 * only (the pane's voxels fall through the structure solver as before). Where the simulation threw
 * shards of its own there (w.shards: a window, a glass piece of furniture, a car's glass, drawn by
 * render/windows.js, hurting and picked up: sim/glassHurt.js), no burst: one break drawn once (PLAN3 EA).
 */
const MAX = 600;
const LIFE = 2.5;

/** Whether the world's own shards (w.shards) were thrown near p a moment ago: that break is drawn by render/windows.js. */
export function simShardsAt(w, p, r = 0.8, age = 0.5) {
  for (const q of w?.shards ?? []) if (q.age < age && Math.abs(q.p[0] - p[0]) < r + 2 * age * Math.abs(q.v?.[0] ?? 0) && Math.abs(q.p[2] - p[2]) < r + 2 * age * Math.abs(q.v?.[2] ?? 0) && Math.abs(q.p[1] - p[1]) < r + 3) return true;
  return false;
}

export class ShardRenderer {
  constructor(root) {
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({ color: 0xdff2ff, size: 0.018, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
    cullDynamic(this.points);
    root.add(this.points);
    this.list = [];
    this.world = null;
  }

  setWorld(world) {
    this.world = world;
    this.list = [];
    cursor(this, 'shards', { from: 'now' }).reset(eventsOf(world));
  }

  /** A burst at p (n slivers); none where the simulation's own shards were just thrown (simShardsAt). */
  burst(p, n = 40) {
    if (simShardsAt(this.world, p)) return;
    for (let k = 0; k < n && this.list.length < MAX; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.5 + Math.random() * 2.5;
      this.list.push({ p: [p[0] + (Math.random() - 0.5) * 0.3, p[1] + (Math.random() - 0.5) * 0.3, p[2] + (Math.random() - 0.5) * 0.3], v: [Math.cos(a) * s, Math.random() * 1.5, Math.sin(a) * s], life: LIFE * (0.6 + 0.4 * Math.random()), bounced: false });
    }
  }

  update(dt) {
    const w = this.world;
    if (!w) return;
    for (const e of cursor(this, 'shards', { from: 'now' }).read(w)) if (e.type === 'glass') this.burst(e.pos);
    const d = Math.min(dt, 0.05);
    let n = 0;
    for (let k = this.list.length - 1; k >= 0; k--) {
      const s = this.list[k];
      s.life -= d;
      if (s.life <= 0) {
        this.list.splice(k, 1);
        continue;
      }
      if (!s.rest) {
        s.v[1] -= 9.81 * d;
        const q = [s.p[0] + s.v[0] * d, s.p[1] + s.v[1] * d, s.p[2] + s.v[2] * d];
        const i = q[1] <= 0 ? 0 : w.voxelAt?.(q[0], q[1], q[2]) ?? -1;
        if (q[1] <= 0 || (i >= 0 && w.mat[i])) {
          // on what is under it: a bounce, then it lies there
          if (s.bounced || s.v[1] > -1) s.rest = true;
          else {
            s.v = [s.v[0] * 0.3, -s.v[1] * 0.25, s.v[2] * 0.3];
            s.bounced = true;
          }
        } else s.p = q;
      }
      this.pos[n * 3] = s.p[0];
      this.pos[n * 3 + 1] = s.p[1];
      this.pos[n * 3 + 2] = s.p[2];
      n++;
    }
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.points.visible = n > 0;
  }
}
