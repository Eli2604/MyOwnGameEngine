import * as THREE from 'three';
import { cullDynamic } from './culling.js';

/**
 * The flowers of a colour (library/models/flowerBed.json: world.flowers [{ p, c, s }]): a green stem and a
 * head of its colour each. Instanced: tens of thousands are cheap. (The wildflowers, those with a
 * kind `k`, are render/groundCover.js's.) In the heat they wilt (`wilt`: the stem bows, the head
 * browns) and burn (`gone`), sim/groundCover.js: redrawn when world.groundCoverVersion changes.
 */
export class FlowerRenderer {
  constructor(parent) {
    this.parent = parent;
    this.mesh = null;
    this.version = -1;
  }

  material(color) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  }

  setWorld(world) {
    if (this.mesh) {
      for (const m of this.mesh) {
        this.parent.remove(m);
        m.geometry.dispose();
      }
      this.mesh = null;
    }
    this.world = world;
    const F = (this.list = (world?.flowers ?? []).filter((f) => f.k == null));
    if (!F.length) return;
    const n = F.length;
    const stemGeo = new THREE.CylinderGeometry(0.004, 0.006, 1, 4);
    stemGeo.translate(0, 0.5, 0);
    const headGeo = new THREE.IcosahedronGeometry(1, 0);
    headGeo.scale(1, 0.55, 1);
    const stems = new THREE.InstancedMesh(stemGeo, this.material(0x3f6b2a), n);
    const heads = new THREE.InstancedMesh(headGeo, this.material(0xffffff), n);
    heads.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    for (const mm of [stems, heads]) {
      cullDynamic(mm);
      mm.receiveShadow = true;
      this.parent.add(mm);
    }
    this.mesh = [stems, heads];
    this.fill();
  }

  fill() {
    const [stems, heads] = this.mesh;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
    this.list.forEach((f, k) => {
      const w = f.wilt ?? 0;
      const g = f.gone ? 0 : 1;
      // (wilted: bowed over, the head hanging)
      const yaw = (f.p[0] * 7.1 + f.p[2] * 3.3) % 6.28;
      e.set(w * 1.1, yaw, 0, 'YXZ');
      q.setFromEuler(e);
      p.set(f.p[0], f.p[1], f.p[2]);
      s.set(g, f.s * g, g);
      m.compose(p, q, s);
      stems.setMatrixAt(k, m);
      const b = w * 1.1;
      p.set(f.p[0] + Math.sin(yaw) * Math.sin(b) * f.s, f.p[1] + f.s * Math.cos(b), f.p[2] + Math.cos(yaw) * Math.sin(b) * f.s);
      s.setScalar((0.025 + f.s * 0.05) * g * (1 - 0.4 * w));
      m.compose(p, q, s);
      heads.setMatrixAt(k, m);
      heads.instanceColor.setXYZ(k, f.c[0] * (1 - 0.5 * w) + 0.25 * w, f.c[1] * (1 - 0.6 * w) + 0.15 * w, f.c[2] * (1 - 0.7 * w) + 0.05 * w);
    });
    stems.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    heads.instanceColor.needsUpdate = true;
    this.version = this.world?.groundCoverVersion ?? 0;
  }

  /** Every frame: redrawn when a fire has wilted or burnt some. */
  update() {
    if (this.mesh && (this.world?.groundCoverVersion ?? 0) !== this.version) this.fill();
  }
}
