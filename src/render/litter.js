import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { MAX_FLYING, MAX_GROUND } from '../sim/foliage.js';
import { mat } from './materials.js';

/**
 * The leaves, petals and needles shed by the trees (sim/foliage.js w.litter): small double-sided
 * cards, each its colour, tumbling as they fall, lying flat where they came down (wet ones
 * darker), whirled up again by the wind.
 */
export class LitterRenderer {
  constructor(parent) {
    const geo = new THREE.PlaneGeometry(1, 0.62);
    const paper = mat('paper', { color: 0xffffff, side: THREE.DoubleSide, rough: 0.85 });
    this.mesh = new THREE.InstancedMesh(geo, paper, MAX_FLYING + MAX_GROUND);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((MAX_FLYING + MAX_GROUND) * 3), 3);
    this.mesh.count = 0;
    cullDynamic(this.mesh);
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3();
    this.p = new THREE.Vector3();
  }
  setWorld(world) {
    this.world = world;
    this.mesh.count = 0;
  }
  update() {
    const L = this.world?.litter;
    if (!L) {
      this.mesh.count = 0;
      return;
    }
    let n = 0;
    const col = this.mesh.instanceColor.array;
    const put = (q, flat) => {
      this.p.set(q.p[0], q.p[1], q.p[2]);
      if (flat) this.e.set(-Math.PI / 2 + Math.sin(q.ph) * 0.15, q.ph * 3, 0);
      else this.e.set(q.spin[0], q.spin[1], q.spin[2]);
      this.q.setFromEuler(this.e);
      this.s.setScalar(q.size);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      const d = 1 - 0.45 * Math.min(1, q.wet ?? 0);
      col[n * 3] = q.colour[0] * d;
      col[n * 3 + 1] = q.colour[1] * d;
      col[n * 3 + 2] = q.colour[2] * d;
      n++;
    };
    for (const q of L.flying) put(q, false);
    for (const q of L.ground) put(q, true);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}
