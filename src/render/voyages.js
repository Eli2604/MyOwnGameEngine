import * as THREE from 'three';
import { buildRowBoatMesh } from './rowBoatMesh.js';
import { placeRowBoat } from '../models/rowBoat.js';

/**
 * What of the voyages (src/voyage/voyages.js) is not a float or a person of the place that runs:
 *  - the boats off stage (under way out of the place's box, or lying at a stop of another place):
 *    each drawn where the voyage's arithmetic has it (its leg's point and heading, at its draft on
 *    the sea, rocking a little with the waves drawn), seen from the place you are in;
 *  - a camp's gear at its site (models/voyage.js campSite) as the crew has it: the tent pitched,
 *    the bedrolls laid out (rolled up again when they strike camp), the wood they gathered by the
 *    pit, the pot on its tripod over the fire while they cook and eat.
 * Per frame: a few matrices; meshes are made once a boat, once a site.
 */
export class VoyageRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'voyages';
    parent.add(this.group);
    this.boats = new Map(); // voyage id → { m, keel }
    this.camps = new Map(); // spot → gear
    this.mats = {
      canvas: new THREE.MeshStandardMaterial({ color: 0xc9b98f, roughness: 0.95, side: THREE.DoubleSide }),
      roll: new THREE.MeshStandardMaterial({ color: 0x5a6a48, roughness: 0.9 }),
      roll2: new THREE.MeshStandardMaterial({ color: 0x7a3a2a, roughness: 0.9 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x6a4a2e, roughness: 0.9 }),
      pot: new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.5, metalness: 0.6 }),
    };
  }

  setWorld(world) {
    this.world = world;
    for (const g of this.camps.values()) this.group.remove(g.group);
    this.camps.clear();
    for (const b of this.boats.values()) {
      this.group.remove(b.m.group);
      b.m.dispose();
    }
    this.boats.clear();
  }

  update(dt, time = 0) {
    const w = this.world;
    const R = w?.voyages;
    const seen = new Set();
    if (R?.svc) {
      const svc = R.svc;
      const o = R.origin ?? null;
      const level = w.sea?.level ?? 0;
      for (const V of svc.voyages) {
        if (V.physical || V.phase === 'lost' || !o) continue;
        const lx = V.pos[0] - o[0], lz = V.pos[1] - o[2];
        // (only what can be seen from the place: within a couple of kilometres of it)
        if (Math.hypot(lx - w.size[0] / 2, lz - w.size[2] / 2) > 2000) continue;
        let b = this.boats.get(V.id);
        if (!b) {
          const f = placeRowBoat({ ...V.boat, label: V.name }, [0, 0, 0], 0.25, 0).floats[0];
          const m = buildRowBoatMesh(f.params ?? {});
          m.group.rotation.order = 'YXZ';
          this.group.add(m.group);
          b = { m, keel: f.spec?.keelY ?? -0.12 };
          this.boats.set(V.id, b);
        }
        seen.add(V.id);
        const wave = w.waveAt ? w.waveAt(lx, lz) : 0;
        b.m.group.visible = true;
        b.m.group.position.set(lx, level + wave + b.keel, lz);
        const rock = 0.04 * Math.sin(time * 1.3 + V.id.length) + (V.phase === 'underway' ? 0.02 : 0);
        b.m.group.rotation.set(rock, V.heading ?? 0, 0.03 * Math.sin(time * 0.9));
      }
    }
    for (const [id, b] of this.boats) if (!seen.has(id)) b.m.group.visible = false;
    // the camps' gear
    for (const s of w?.voyageSpots ?? []) {
      if (s.kind !== 'camp') continue;
      let g = this.camps.get(s);
      if (!g) this.camps.set(s, (g = this.campGear(s)));
      const C = s.state;
      g.tent.visible = !!C?.pitched && !!s.tent;
      g.beds.forEach((b, k) => (b.visible = !!C && C.beds > k));
      g.rolled.forEach((b, k) => (b.visible = !!C && C.pitched && !(C.beds > k)));
      g.wood.forEach((b, k) => (b.visible = !!C && !C.lit && C.wood > k));
      g.pot.visible = !!C?.lit && !C.out && (C.potOn || C.cooked);
    }
  }

  /** A camp's gear (hidden till the crew has it out). */
  campGear(s) {
    const group = new THREE.Group();
    this.group.add(group);
    const M = this.mats;
    // the tent: an A-frame of canvas over its ridge pole, its door to the fire
    const tent = new THREE.Group();
    if (s.tent) {
      const L = 2.1, W = 1.7, H = 1.15;
      const shape = new THREE.BufferGeometry();
      const v = new Float32Array([
        -W / 2, 0, -L / 2, 0, H, -L / 2, 0, H, L / 2, -W / 2, 0, -L / 2, 0, H, L / 2, -W / 2, 0, L / 2,
        W / 2, 0, -L / 2, 0, H, L / 2, 0, H, -L / 2, W / 2, 0, -L / 2, W / 2, 0, L / 2, 0, H, L / 2,
        // the back wall
        -W / 2, 0, -L / 2, W / 2, 0, -L / 2, 0, H, -L / 2,
      ]);
      shape.setAttribute('position', new THREE.BufferAttribute(v, 3));
      shape.computeVertexNormals();
      tent.add(new THREE.Mesh(shape, M.canvas));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, L + 0.2, 6), M.wood);
      pole.rotation.x = Math.PI / 2;
      pole.position.y = H;
      tent.add(pole);
      tent.position.set(s.tent[0], s.tent[1], s.tent[2]);
      // (its door, +z, towards the fire)
      tent.rotation.y = Math.atan2(s.fire[0] - s.tent[0], s.fire[2] - s.tent[2]);
      tent.traverse((m) => (m.castShadow = m.receiveShadow = true));
    }
    group.add(tent);
    // bedrolls laid out (a long low roll of blanket on a mat), and rolled up by the tent
    const beds = (s.beds ?? []).map((b, k) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 1.85), k % 2 ? M.roll2 : M.roll);
      m.position.set(b[0], b[1] + 0.05, b[2]);
      m.rotation.y = Math.atan2(b[3] ?? 0, b[4] ?? 1);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      return m;
    });
    const rolled = (s.beds ?? []).map((b, k) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.62, 10), k % 2 ? M.roll2 : M.roll);
      m.rotation.z = Math.PI / 2;
      const t = s.tent ?? s.fire;
      m.position.set(t[0] + 0.9 + 0.3 * k, t[1] + 0.12, t[2] + 0.6);
      m.castShadow = true;
      group.add(m);
      return m;
    });
    // the wood they brought, by the pit
    const wood = [0, 1, 2].map((k) => {
      const g = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.8, 6), M.wood);
        l.rotation.z = Math.PI / 2;
        l.rotation.y = 0.3 * j - 0.4;
        l.position.set(0, 0.05 + 0.07 * (j % 2), 0.08 * j);
        l.castShadow = true;
        g.add(l);
      }
      const a = 2.4 + k * 0.5;
      g.position.set(s.fire[0] + Math.cos(a) * 1.25, s.fire[1], s.fire[2] + Math.sin(a) * 1.25);
      group.add(g);
      return g;
    });
    // the pot on its tripod over the fire
    const pot = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.25, 5), M.wood);
      leg.position.set(Math.cos(a) * 0.32, 0.55, Math.sin(a) * 0.32);
      // (leaning in: their tops together over the pot)
      leg.rotation.set(-Math.sin(a) * 0.28, 0, Math.cos(a) * 0.28);
      pot.add(leg);
    }
    const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.18, 12), M.pot);
    kettle.position.y = 0.62;
    pot.add(kettle);
    pot.position.set(s.fire[0], s.fire[1], s.fire[2]);
    group.add(pot);
    return { group, tent, beds, rolled, wood, pot };
  }
}
