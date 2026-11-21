import * as THREE from 'three';

/**
 * The wire on the walls' tops (sim/wire.js w.wires): barbed wire, three strands on posts every
 * 2.4 m with barbs every 12 cm; razor wire, a coil (a helix of blade tape). One merged mesh each.
 */
export class WireRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.mat = new THREE.MeshStandardMaterial({ color: 0x8b8e90, metalness: 0.85, roughness: 0.4 });
    this.post = new THREE.MeshStandardMaterial({ color: 0x4a4c4a, metalness: 0.6, roughness: 0.6 });
    this.world = null;
  }
  setWorld(w) {
    this.world = w;
    for (const c of this.group.children) c.geometry.dispose();
    this.group.clear();
    this.seen = null;
  }
  update() {
    const w = this.world;
    // (built again when it changes: a run added, a gap cut in one, sim/wire.js cutWire's wiresVersion)
    const key = `${w?.wires?.length ?? 0}:${w?.wiresVersion ?? 0}`;
    if (!w?.wires?.length || this.seen === key) return;
    this.seen = key;
    for (const c of this.group.children) c.geometry.dispose();
    this.group.clear();
    const strands = [], posts = [];
    for (const W of w.wires) {
      const a = new THREE.Vector3(...W.a), b = new THREE.Vector3(...W.b);
      const d = b.clone().sub(a), L = d.length();
      if (L < 0.1) continue;
      const u = d.clone().normalize();
      const side = new THREE.Vector3(-u.z, 0, u.x);
      if (W.kind === 'razor') {
        // a coil ~0.6 m across along the top
        const pts = [], turns = Math.round(L / 0.22), r = W.height / 2;
        for (let k = 0; k <= turns * 16; k++) {
          const t = k / (turns * 16), ang = t * turns * Math.PI * 2;
          pts.push(a.clone().addScaledVector(u, t * L).addScaledVector(side, Math.cos(ang) * r).add(new THREE.Vector3(0, r + Math.sin(ang) * r, 0)));
        }
        strands.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 16, 0.006, 4, false));
        continue;
      }
      for (let x = 0; x <= L + 1e-6; x += Math.min(2.4, L)) {
        const p = a.clone().addScaledVector(u, x);
        const g = new THREE.BoxGeometry(0.04, W.height + 0.05, 0.04);
        g.translate(p.x, p.y + W.height / 2, p.z);
        posts.push(g);
      }
      for (const hy of [0.12, 0.27, 0.42].map((v) => (v * W.height) / 0.45)) {
        const pts = [];
        for (let k = 0; k <= 20; k++) pts.push(a.clone().addScaledVector(u, (k / 20) * L).add(new THREE.Vector3(0, hy - 0.02 * Math.sin((Math.PI * k) / 20), 0)));
        strands.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0025, 4, false));
        // the barbs: little crosses of wire every 12 cm
        for (let x = 0.06; x < L; x += 0.12) {
          const p = a.clone().addScaledVector(u, x).add(new THREE.Vector3(0, hy, 0));
          const g = new THREE.BoxGeometry(0.035, 0.004, 0.004);
          g.rotateY(Math.PI / 4 + (x * 17) % 1);
          g.rotateZ(0.6);
          g.translate(p.x, p.y, p.z);
          strands.push(g);
        }
      }
    }
    const merge = (list, mat) => {
      if (!list.length) return;
      const pos = [], nor = [], idx = [];
      let off = 0;
      for (const g of list) {
        const G = g.index ? g : g.toNonIndexed();
        const P = G.attributes.position.array, N = G.attributes.normal.array;
        for (let i = 0; i < P.length; i++) (pos.push(P[i]), nor.push(N[i]));
        if (G.index) for (const i of G.index.array) idx.push(i + off);
        else for (let i = 0; i < P.length / 3; i++) idx.push(i + off);
        off += P.length / 3;
        g.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setIndex(idx);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      this.group.add(m);
    };
    merge(strands, this.mat);
    merge(posts, this.post);
  }
}
