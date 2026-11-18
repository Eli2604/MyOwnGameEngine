import * as THREE from 'three';

/**
 * Flood lights and alarms as seen (sim/alarms.js). The lamps: a head aimed along its beam,
 * glowing when on, a faint cone of light in the air (more in fog), and a small pool of real
 * spot lights given to the lit lamps nearest the eye (a fixed number, made once: a light added
 * or removed would recompile every lit shader; render/flashlights.js does the same). The alarms:
 * a red siren box with a beacon that turns and flashes while it sounds, a bell, or a gate camera
 * looking down its road.
 */
export const LAMPS = { pool: 6, shadows: 2, intensity: 40, decay: 1.3 };

export class LampRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.lights = [];
    this.items = [];
    this.alarmItems = [];
  }

  /** The pool of spot lights: made the first time a world has lamps; hidden in one without. */
  pool(on) {
    if (on && !this.lights.length) this.makePool();
    for (const l of this.lights) l.visible = on;
  }

  makePool() {
    for (let i = 0; i < LAMPS.pool; i++) {
      const l = new THREE.SpotLight(0xffffff, 0, 30, 0.5, 0.45, LAMPS.decay);
      l.castShadow = i < LAMPS.shadows;
      if (l.castShadow) {
        l.shadow.mapSize.set(1024, 1024);
        l.shadow.camera.near = 0.3;
        l.shadow.bias = -0.0012;
      }
      this.group.add(l, l.target);
      this.lights.push(l);
    }
  }

  setWorld(world) {
    this.world = world;
    for (const it of [...this.items, ...this.alarmItems]) this.group.remove(it.g);
    this.items = [];
    this.alarmItems = [];
    this.pool(!!world?.lamps?.length);
    for (const L of world?.lamps ?? []) {
      const g = new THREE.Group();
      g.position.set(...L.p);
      g.lookAt(L.p[0] + L.dir[0], L.p[1] + L.dir[1], L.p[2] + L.dir[2]);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.3, 0.26), new THREE.MeshStandardMaterial({ color: 0x55585c, metalness: 0.6, roughness: 0.4 }));
      body.position.z = -0.12;
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.24), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(L.colour ?? '#fff1d6'), emissiveIntensity: 0 }));
      lens.position.z = 0.011;
      // (the beam in the air: a cone, its tip at the lamp, faint)
      const len = Math.min(L.range, 30);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(Math.tan(L.cone) * len, len, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(L.colour ?? '#fff1d6'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }),
      );
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = len / 2;
      g.add(body, lens, cone);
      this.group.add(g);
      this.items.push({ L, g, lens, cone });
    }
    for (const A of world?.alarms ?? []) {
      const g = new THREE.Group();
      g.position.set(...A.p);
      g.lookAt(A.p[0] + A.face[0], A.p[1], A.p[2] + A.face[2]);
      let beacon = null;
      if (A.trigger === 'camera') {
        const cam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.38), new THREE.MeshStandardMaterial({ color: 0xe4e4e0, roughness: 0.5 }));
        cam.rotation.x = 0.25;
        const lensM = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16), new THREE.MeshStandardMaterial({ color: 0x101418, metalness: 0.8, roughness: 0.2 }));
        lensM.rotation.x = Math.PI / 2 + 0.25;
        lensM.position.set(0, -0.05, 0.2);
        g.add(cam, lensM);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.22), new THREE.MeshStandardMaterial({ color: A.sound === 'bell' ? 0xb8221a : 0x9a1712, roughness: 0.6 }));
        if (A.sound === 'bell') {
          const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.8, roughness: 0.3 }));
          dome.rotation.x = Math.PI / 2;
          dome.position.z = 0.11;
          g.add(dome);
        }
        beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x661010, emissive: 0xff2010, emissiveIntensity: 0, transparent: true, opacity: 0.9 }));
        beacon.position.y = 0.21;
        g.add(box, beacon);
      }
      this.group.add(g);
      this.alarmItems.push({ A, g, beacon });
    }
  }

  update(time, camera, fog = 0) {
    if (!this.world) return;
    // the lamps: their heads, their beams; the pool of spot lights to the nearest that are on
    const eye = camera.position;
    const lit = [];
    for (const it of this.items) {
      const on = !!it.L.on;
      it.lens.material.emissiveIntensity = on ? 3 * (it.L.intensity ?? 1) : 0;
      it.cone.material.opacity = on ? 0.018 + 0.05 * fog : 0;
      it.cone.visible = on;
      if (on) lit.push({ it, d: eye.distanceToSquared(it.g.position) });
    }
    lit.sort((a, b) => a.d - b.d);
    this.lights.forEach((l, i) => {
      const r = lit[i];
      if (!r) {
        l.intensity = 0;
        return;
      }
      const L = r.it.L;
      l.color.set(L.colour ?? '#fff1d6');
      l.intensity = LAMPS.intensity * (L.intensity ?? 1);
      l.distance = L.range * 1.4;
      l.angle = Math.min(1.5, L.cone);
      if (l.castShadow) l.shadow.camera.far = L.range * 1.4;
      l.position.set(...L.p);
      l.target.position.set(L.p[0] + L.dir[0] * 10, L.p[1] + L.dir[1] * 10, L.p[2] + L.dir[2] * 10);
      l.target.updateMatrixWorld();
    });
    // the alarms: the beacon turning, flashing
    for (const it of this.alarmItems) {
      if (!it.beacon) continue;
      const on = it.A.active;
      it.beacon.material.emissiveIntensity = on ? 2 + 2 * Math.max(0, Math.sin(time * 9)) : 0;
      it.beacon.rotation.y = on ? time * 6 : 0;
    }
  }
}
