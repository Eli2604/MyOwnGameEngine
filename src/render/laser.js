import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { RigPointLight } from './lightRig.js';
import { particlesFor } from './particles.js';
import { mat, matUnique } from './materials.js';

/**
 * The laser cutter's beam (sim/laserCutter.js: w.laserBeams, the last moments'), the glow where it
 * bites, the sparks thrown off the kerf (hot steel: orange, many; wood: a few, dim); and the
 * charges set on walls (sim/acts.js: w.charges), a grey block with a blinking light.
 */
export class LaserRenderer {
  constructor(parent) {
    const g = new THREE.BufferGeometry();
    this.bpos = new Float32Array(32 * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.bpos, 3));
    this.beams = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xff4020, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    cullDynamic(this.beams);
    this.glow = new RigPointLight(0xff7030, 0, 3, 2);
    this.max = 600;
    this.spos = new Float32Array(this.max * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.spos, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffb050, size: 0.025, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    cullDynamic(this.sparks);
    this.list = [];
    this.charges = new THREE.Group();
    parent.add(this.beams, this.glow, this.sparks, this.charges);
    this.chargeMeshes = new Map();
  }

  setWorld(world) {
    this.world = world;
    this.list = [];
    for (const m of this.chargeMeshes.values()) this.charges.remove(m);
    this.chargeMeshes.clear();
  }

  update(dt, time) {
    const w = this.world;
    if (!w) return;
    const now = w.time ?? 0;
    const B = (w.laserBeams ?? []).filter((b) => b.t > now - 0.12);
    let n = 0;
    let lit = null;
    for (const b of B) {
      if (n >= 32) break;
      this.bpos.set([...b.from, ...b.to], n * 6);
      n++;
      if (b.hit >= 0) {
        lit = b;
        // sparks off the kerf: hot metal throws many, bright; wood and stone fewer
        const metal = /steel|aluminium|copper|brass/.test(b.material ?? '');
        const k = Math.round((metal ? 60 : 15) * dt * 10);
        // (the one particle system's sparks where the view has one: streaks, white-hot cooling to orange, PLAN3 EB)
        const fx = particlesFor(this.sparks);
        if (fx) {
          for (let j = 0; j < k; j++) {
            const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * (metal ? 4 : 2);
            fx.emit('spark', { pos: b.to, vel: [Math.cos(a) * s * 0.6, Math.random() * s, Math.sin(a) * s * 0.6], life: 0.3 + Math.random() * (metal ? 0.6 : 0.3), jitter: 0, heat: metal ? 1 : 0.4, drag: 0, lod: false });
          }
          continue;
        }
        for (let j = 0; j < k && this.list.length < this.max; j++) {
          const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * (metal ? 4 : 2);
          this.list.push({ p: b.to.slice(), v: [Math.cos(a) * s * 0.6, Math.random() * s, Math.sin(a) * s * 0.6], life: 0.3 + Math.random() * (metal ? 0.6 : 0.3) });
        }
      }
    }
    this.beams.geometry.setDrawRange(0, n * 2);
    this.beams.geometry.attributes.position.needsUpdate = true;
    this.beams.visible = n > 0;
    this.glow.intensity = lit ? 3 : 0;
    if (lit) this.glow.position.set(...lit.to);
    // the sparks fly and fall
    let m = 0;
    for (const s of this.list) {
      s.life -= dt;
      if (s.life <= 0) continue;
      s.v[1] -= 9.81 * dt;
      for (let e = 0; e < 3; e++) s.p[e] += s.v[e] * dt;
      this.list[m++] = s;
    }
    this.list.length = m;
    for (let k = 0; k < m; k++) this.spos.set(this.list[k].p, k * 3);
    this.sparks.geometry.setDrawRange(0, m);
    this.sparks.geometry.attributes.position.needsUpdate = true;
    this.sparks.visible = m > 0;
    // the charges on the walls
    const live = new Set(w.charges ?? []);
    for (const [c, mesh] of this.chargeMeshes)
      if (!live.has(c)) {
        this.charges.remove(mesh);
        this.chargeMeshes.delete(c);
      }
    for (const c of live) {
      let mesh = this.chargeMeshes.get(c);
      if (!mesh) {
        mesh = new THREE.Group();
        const block = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.06), mat('plasticMatte', { color: 0x8a8a7a, rough: 0.8 }));
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), matUnique('plastic', { color: 0x300000, emissive: 0xff0000, emissiveIntensity: 0 }));
        led.position.set(0.09, 0.05, 0.035);
        mesh.add(block, led);
        mesh.userData.led = led;
        mesh.position.set(c.p[0] + c.n[0] * 0.03, c.p[1], c.p[2] + c.n[2] * 0.03);
        mesh.lookAt(c.p[0] + c.n[0], c.p[1], c.p[2] + c.n[2]);
        this.charges.add(mesh);
        this.chargeMeshes.set(c, mesh);
      }
      mesh.userData.led.material.emissiveIntensity = Math.sin(time * 8) > 0.6 ? 3 : 0;
    }
  }
}
