import * as THREE from 'three';
import { cupAt } from '../sim/catapult.js';
import { RigPointLight } from './lightRig.js';
import { freeGeometry } from './rendererSet.js';

/**
 * The catapults as seen (sim/catapult.js): the throwing arm on its axle, turning with the shot
 * (hauled down, loosed, slamming into the crossbar), its cup, the bolt in it (its head glowing and
 * burning once lit), the windlass's rope to the arm while it is wound, a pile of bolts; and what the
 * crew carry: a bolt in the loader's hands, a torch in the torch man's.
 */
export class CatapultRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = [];
    this.oak = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.85 });
    this.iron = new THREE.MeshStandardMaterial({ color: 0x2c2c2e, metalness: 0.7, roughness: 0.5 });
    this.tow = new THREE.MeshStandardMaterial({ color: 0x3a2a18, emissive: 0xff5a10, emissiveIntensity: 0, roughness: 1 });
  }

  bolt() {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 8), this.oak);
    shaft.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 6), this.iron);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.8;
    const tow = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), this.tow);
    tow.position.z = 0.6;
    g.add(shaft, head, tow);
    g.userData.tow = tow;
    return g;
  }

  setWorld(world) {
    this.world = world;
    for (const it of this.items) freeGeometry(it.g); // (its own geometry let go; the oak and iron shared)
    this.items = [];
    for (const C of world?.catapults ?? []) {
      const g = new THREE.Group();
      // the arm: on a pivot at its axle, its length up the arm's y; the cup at its end
      const pivot = new THREE.Group();
      pivot.position.set(...C.pivot);
      pivot.rotation.order = 'YXZ'; // (turned to face its way, then the arm tilted about the axle)
      pivot.rotation.y = Math.atan2(C.fwd[0], C.fwd[2]);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, C.arm + 0.4, 0.22), this.oak);
      arm.position.y = C.arm / 2 - 0.2;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.18, 12, 1, true), this.iron);
      cup.position.y = C.arm;
      cup.rotation.x = Math.PI / 2;
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.7, 10), this.iron);
      axle.rotation.z = Math.PI / 2;
      const bolt = this.bolt();
      bolt.position.y = C.arm + 0.05;
      bolt.rotation.x = -Math.PI / 2;
      pivot.add(arm, cup, axle, bolt);
      // the windlass's rope to the arm
      const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x9a8560 }));
      // the pile of bolts
      const pile = new THREE.Group();
      for (let k = 0; k < 7; k++) {
        const b = this.bolt();
        b.position.set(C.pile[0] + C.across[0] * ((k % 4) - 1.5) * 0.18, C.pile[1] + 0.05 + Math.floor(k / 4) * 0.06, C.pile[2] + C.across[2] * ((k % 4) - 1.5) * 0.18);
        b.rotation.y = Math.atan2(C.fwd[0], C.fwd[2]);
        pile.add(b);
      }
      // a light for the burning head
      const glow = new RigPointLight(0xff7a30, 0, 6, 2);
      g.add(pivot, rope, pile, glow);
      this.group.add(g);
      this.items.push({ C, g, pivot, bolt, rope, glow, carried: new Map() });
    }
  }

  update(time) {
    const w = this.world;
    if (!w) return;
    for (const it of this.items) {
      const C = it.C;
      const th = ((C.theta ?? 30) * Math.PI) / 180;
      it.pivot.rotation.x = th;
      // the bolt in the cup: from its loading to its loosing
      const inCup = C.loaded && !C.released && C.state !== 'rest';
      it.bolt.visible = !!inCup;
      const lit = inCup && C.lit;
      it.bolt.userData.tow.material.emissiveIntensity = lit ? 2.5 + Math.sin(time * 17) * 0.6 : 0;
      it.glow.intensity = lit ? 2.5 : 0;
      if (lit) it.glow.position.set(...cupAt(C, C.theta));
      // the rope from the windlass to the arm's end while it is wound down
      const wound = C.state === 'wind' || C.state === 'light' || C.state === 'call';
      it.rope.visible = wound;
      if (wound) {
        const a = it.rope.geometry.attributes.position;
        const tip = cupAt(C, C.theta);
        a.setXYZ(0, ...C.windlass);
        a.setXYZ(1, tip[0], tip[1] - 0.1, tip[2]);
        a.needsUpdate = true;
      }
      // what the crew carry
      for (const e of w.enemies ?? []) {
        if (!e.catapultCrew) continue;
        let m = it.carried.get(e);
        const what = e.carrying;
        if (!what) {
          if (m) m.visible = false;
          continue;
        }
        if (!m || m.userData.what !== what) {
          if (m) it.g.remove(m);
          m = what === 'bolt' ? this.bolt() : new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.6, 6), this.oak);
          if (what === 'torch') {
            const fl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
            fl.position.y = 0.33;
            m.add(fl);
          }
          m.userData.what = what;
          it.g.add(m);
          it.carried.set(e, m);
        }
        m.visible = true;
        // (in his hands in front of him)
        const yaw = e.yaw ?? 0;
        m.position.set(e.p[0] + Math.sin(yaw) * 0.35, e.p[1] + 1.05, e.p[2] + Math.cos(yaw) * 0.35);
        m.rotation.set(0, yaw + Math.PI / 2, what === 'torch' ? 0.3 : 0);
      }
    }
  }
}
