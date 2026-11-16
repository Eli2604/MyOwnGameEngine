import * as THREE from 'three';

/**
 * Glass shards: when a pane breaks (a `glass` event: a round, a blow, the heat, a blast) a burst
 * of glinting slivers falls from it, bounces once on what is under it and lies a moment. Drawn
 * only (the pane's voxels fall through the structure solver as before).
 */
const MAX = 600;
const LIFE = 2.5;

export class ShardRenderer {
  constructor(root) {
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({ color: 0xdff2ff, size: 0.018, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
    this.points.frustumCulled = false;
    root.add(this.points);
    this.list = [];
    this.seen = 0;
    this.world = null;
  }

  setWorld(world) {
    this.world = world;
    this.list = [];
    this.seen = world?.events?.length ?? 0;
  }

  /** A burst at p (n slivers). */
  burst(p, n = 40) {
    for (let k = 0; k < n && this.list.length < MAX; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.5 + Math.random() * 2.5;
      this.list.push({ p: [p[0] + (Math.random() - 0.5) * 0.3, p[1] + (Math.random() - 0.5) * 0.3, p[2] + (Math.random() - 0.5) * 0.3], v: [Math.cos(a) * s, Math.random() * 1.5, Math.sin(a) * s], life: LIFE * (0.6 + 0.4 * Math.random()), bounced: false });
    }
  }

  update(dt) {
    const w = this.world;
    if (!w) return;
    const ev = w.events ?? [];
    if (this.seen > ev.length) this.seen = 0;
    for (; this.seen < ev.length; this.seen++) if (ev[this.seen].type === 'glass') this.burst(ev[this.seen].pos);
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
