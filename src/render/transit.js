import * as THREE from 'three';
import { routeGroundY } from './routeProps.js';
import { serviceVehicles } from '../world/transport/service.js';
import { VEHICLE_KINDS } from '../world/transport/routes.js';

/**
 * The scene's lines running (FEAT-238; world/transport/service.js, stepped by sim/simulation.js stepTransit): each
 * vehicle of the service drawn where it is, turned along its way, on the ground (a road or rail one), on the sea (a
 * ferry) or at its route's height (a flight): a body of its kind's length in its line's colour, its windows a darker
 * band. Library vehicles (the city's bus, the train, the ferry) in their place are WP-RT4's; this shows the service
 * at work. One instanced mesh for the bodies, one for the window bands; a few matrices a frame.
 */
const COLOURS = [0xd8a21a, 0x2f7fd0, 0xc8402e, 0x3a9a4a, 0x8a4ac0, 0xe07a20];
const HEIGHT = { bus: 3.1, coach: 3.4, tram: 3.3, train: 3.8, metro: 3.6, ferry: 6, boat: 1.4, ship: 12, plane: 4, helicopter: 3.5 };
const WIDTH = { bus: 2.5, coach: 2.5, tram: 2.6, train: 2.9, metro: 2.9, ferry: 10, boat: 2.2, ship: 12, plane: 4, helicopter: 2.5 };

export class TransitRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'transit';
    parent.add(this.group);
    this.cap = 0;
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.box.translate(0, 0.5, 0);
    this.body = null;
    this.band = null;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.p = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.c = new THREE.Color();
  }

  setWorld(world) {
    this.world = world;
    this.make(0);
  }

  /** Room for n vehicles (the meshes made again, larger, when there are more). */
  make(n) {
    for (const m of [this.body, this.band]) if (m) this.group.remove(m);
    this.body?.dispose();
    this.band?.dispose();
    this.body = this.band = null;
    this.cap = n;
    if (!n) return;
    this.body = new THREE.InstancedMesh(this.box, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2 }), n);
    this.band = new THREE.InstancedMesh(this.box, new THREE.MeshStandardMaterial({ color: 0x1c2630, roughness: 0.2, metalness: 0.4 }), n);
    for (const m of [this.body, this.band]) {
      m.castShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
    }
  }

  update() {
    const svc = this.world?.transit?.svc;
    const V = svc ? serviceVehicles(svc) : [];
    if (V.length > this.cap) this.make(Math.max(8, V.length * 2));
    if (!this.body) return;
    const lines = new Map();
    let n = 0;
    for (const v of V) {
      // (a flight: drawn by render/airports.js, its phases and its aircraft)
      if (v.y != null) continue;
      const K = VEHICLE_KINDS[v.kind] ?? VEHICLE_KINDS.bus;
      const len = K.length, h = HEIGHT[v.kind] ?? 3, w = WIDTH[v.kind] ?? 2.5;
      const mode = K.mode;
      const y = mode === 'sea' ? this.world.sea?.level ?? 0 : mode === 'air' ? (this.world.transit.routes.find((r) => r.mode === 'air')?.altitude ?? 300) : routeGroundY(this.world, v.x, v.z, 0);
      if (!lines.has(v.line)) lines.set(v.line, COLOURS[lines.size % COLOURS.length]);
      // (its length along its way: the box's x turned to the heading, atan2(dz, dx) → a turn of −heading about y)
      this.q.setFromAxisAngle(this.up, -v.heading);
      this.m4.compose(this.p.set(v.x, y, v.z), this.q, this.s.set(len, h, w));
      this.body.setMatrixAt(n, this.m4);
      this.body.setColorAt(n, this.c.setHex(lines.get(v.line)));
      this.m4.compose(this.p.set(v.x, y + h * 0.55, v.z), this.q, this.s.set(len * 0.94, h * 0.25, w * 1.02));
      this.band.setMatrixAt(n, this.m4);
      n++;
    }
    for (const m of [this.body, this.band]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.make(0);
    this.box.dispose();
    this.group.parent?.remove(this.group);
  }
}
