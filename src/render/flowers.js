import * as THREE from 'three';

/**
 * The flowers (models/flowerBed.js: world.flowers [{ p, c, s }]): a green stem and a head of its
 * colour each. Instanced: tens of thousands are cheap.
 */
export class FlowerRenderer {
  constructor(parent) {
    this.parent = parent;
    this.mesh = null;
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
    const F = world?.flowers;
    if (!F?.length) return;
    const n = F.length;
    const stemGeo = new THREE.CylinderGeometry(0.004, 0.006, 1, 4);
    stemGeo.translate(0, 0.5, 0);
    const headGeo = new THREE.IcosahedronGeometry(1, 0);
    headGeo.scale(1, 0.55, 1);
    const stems = new THREE.InstancedMesh(stemGeo, this.material(0x3f6b2a), n);
    const heads = new THREE.InstancedMesh(headGeo, this.material(0xffffff), n);
    heads.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    F.forEach((f, k) => {
      p.set(f.p[0], f.p[1], f.p[2]);
      s.set(1, f.s, 1);
      m.compose(p, q, s);
      stems.setMatrixAt(k, m);
      p.y += f.s;
      s.setScalar(0.025 + f.s * 0.05);
      m.compose(p, q, s);
      heads.setMatrixAt(k, m);
      heads.instanceColor.setXYZ(k, f.c[0], f.c[1], f.c[2]);
    });
    for (const mm of [stems, heads]) {
      mm.frustumCulled = false;
      mm.receiveShadow = true;
      this.parent.add(mm);
    }
    this.mesh = [stems, heads];
  }

}
