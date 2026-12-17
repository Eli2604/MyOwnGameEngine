import * as THREE from 'three';
import { objectModel, objectFileReady, wantObjectFile } from './objectFiles.js';
import { mergeByMaterial } from './mergeStatic.js';
import { F_HIDDEN, F_FALLING } from '../sim/world.js';

/**
 * A voxel model drawn from its file over its voxels, which its model hides (simulated still: they burn, char,
 * hold the air, are blown away). Each triangle of the file knows the voxels just behind it; once one of them is
 * gone or they have charred, the triangle is dropped and what is left of its voxels shown (a hole, char, as they
 * are); what tears loose and flies is shown as voxels. Used by the spaceship (render/spaceship.js), the
 * catapult's frame (render/catapult.js) and the drone camp (render/campPower.js).
 *
 * new VoxelShell(world, owner, id, { at: [x, y, z], heading, fits, keep }): its file placed with its origin at
 * `at` (world metres) turned by `heading` about y; `fits` false: drawn as its voxels (they are shown); `keep(i)`:
 * which of the owner's hidden voxels it draws (default: all but a door's, render/doors.js's).
 * `group` is in the file's own frame: its parent places it at `at`, `heading`.
 */
export class VoxelShell {
  constructor(world, owner, id, o = {}) {
    this.world = world;
    this.owner = owner;
    this.id = id;
    this.o = o;
    this.group = new THREE.Group();
    this.group.name = id;
    this.meshes = [];
    this.check = 0;
    const w = world;
    const keep = o.keep ?? ((i) => !w.doorTag?.[i]);
    this.hidden = [];
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      if (w.owner[i] === owner && w.flags[i] & F_HIDDEN && keep(i)) this.hidden.push(i);
    }
    if (o.fits === false) this.reveal(this.hidden);
    else if (objectFileReady(id)) this.build();
    else
      wantObjectFile(id).then(
        () => this.build(),
        () => this.reveal(this.hidden),
      );
  }

  /** Voxels shown again (drawn as voxels from now on). */
  reveal(list) {
    const w = this.world;
    let any = false;
    for (const i of list)
      if (w.mat[i] && w.flags[i] & F_HIDDEN) {
        w.flags[i] &= ~F_HIDDEN;
        any = true;
      }
    if (any) w.geomVersion++;
  }

  build() {
    const w = this.world;
    const M = objectModel(this.id, { level: 0 });
    const g = M.group;
    // (a mesh a material)
    mergeByMaterial(g);
    g.updateMatrixWorld(true);
    const at = this.o.at ?? [0, 0, 0];
    const place = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.o.heading ?? 0), new THREE.Vector3(1, 1, 1));
    const mark = new Uint8Array(w.mat.length);
    for (const i of this.hidden) mark[i] = 1;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), m4 = new THREE.Matrix4();
    const voxelAt = (v) => {
      const x = Math.floor(v.x / w.h), y = Math.floor(v.y / w.h), z = Math.floor(v.z / w.h);
      if (x < 0 || y < 0 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) return -1;
      return x + w.nx * (y + w.ny * z);
    };
    g.traverse((o) => {
      if (!o.isMesh) return;
      // (its own geometry: its triangles are dropped as it is holed)
      const geo = o.geometry.clone();
      if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
      o.geometry = geo;
      m4.multiplyMatrices(place, o.matrixWorld);
      const pos = geo.attributes.position;
      const idx = geo.index.array;
      const T = idx.length / 3;
      const start = new Int32Array(T + 1);
      const list = [];
      for (let t = 0; t < T; t++) {
        start[t] = list.length;
        A.fromBufferAttribute(pos, idx[t * 3]).applyMatrix4(m4);
        B.fromBufferAttribute(pos, idx[t * 3 + 1]).applyMatrix4(m4);
        C.fromBufferAttribute(pos, idx[t * 3 + 2]).applyMatrix4(m4);
        e1.subVectors(B, A);
        e2.subVectors(C, A);
        n.crossVectors(e1, e2);
        if (n.lengthSq() < 1e-12) continue;
        n.normalize();
        // points over it a voxel or less apart, half a voxel in: the voxels under it
        const N = Math.max(1, Math.ceil(Math.max(e1.length(), e2.length(), B.distanceTo(C)) / (w.h * 0.8)));
        const seen = new Set();
        for (let i = 0; i < N; i++)
          for (let j = 0; i + j < N; j++) {
            q.copy(A)
              .addScaledVector(e1, (i + 1 / 3) / N)
              .addScaledVector(e2, (j + 1 / 3) / N)
              .addScaledVector(n, -w.h * 0.5);
            const v = voxelAt(q);
            if (v >= 0 && mark[v] && !seen.has(v)) {
              seen.add(v);
              list.push(v);
            }
          }
      }
      start[T] = list.length;
      this.meshes.push({ o, geo, start, voxels: Int32Array.from(list), gone: new Uint8Array(T), first: idx[0] ?? 0 });
    });
    this.group.add(g);
    this.version = -1;
    this.built = true;
  }

  /** Triangles dropped so far. */
  get dropped() {
    return this.meshes.reduce((s, m) => s + m.gone.reduce((a, b) => a + b, 0), 0);
  }

  update(dt) {
    if (!this.built) return;
    this.check -= dt;
    if (this.check > 0) return;
    this.check = 0.5;
    const w = this.world;
    // (only when its voxels may have changed: one gone; their char every 2 s)
    this.charTick = ((this.charTick ?? 0) + 1) % 4;
    if (w.geomVersion === this.version && this.charTick) return;
    this.version = w.geomVersion;
    const owner = this.owner;
    const show = [];
    for (const m of this.meshes) {
      const idx = m.geo.index.array;
      let dropped = false;
      for (let t = 0; t < m.gone.length; t++) {
        if (m.gone[t]) continue;
        const a = m.start[t], b = m.start[t + 1];
        if (a === b) continue;
        let left = 0, ch = 0;
        for (let k = a; k < b; k++) {
          const i = m.voxels[k];
          if (w.mat[i] && w.owner[i] === owner) {
            left++;
            ch += w.char[i];
          }
        }
        if (left === b - a && ch < 0.3 * left) continue;
        m.gone[t] = 1;
        idx[t * 3] = idx[t * 3 + 1] = idx[t * 3 + 2] = m.first;
        dropped = true;
        for (let k = a; k < b; k++) show.push(m.voxels[k]);
      }
      if (dropped) m.geo.index.needsUpdate = true;
    }
    // what tore loose and flies: drawn as voxels
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      if (w.flags[i] & F_FALLING && w.flags[i] & F_HIDDEN && w.owner[i] === owner) show.push(i);
    }
    if (show.length) {
      this.reveal(show);
      this.version = w.geomVersion;
    }
  }
}
