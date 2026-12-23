import * as THREE from 'three';
import { routeGroundY } from './routeProps.js';
import { serviceVehicles } from '../world/transport/service.js';
import { VEHICLE_KINDS, pointAt } from '../world/transport/routes.js';
import { carFamily, carFamilies, FAMILY_SIZE } from './carBodies.js';
import { buildTrain } from './railTrain.js';
import { TRAIN } from '../vehicles/train/trainData.js';
import { mat } from './materials.js';

/**
 * The scene's lines running (FEAT-238; world/transport/service.js, stepped by sim/simulation.js stepTransit, or the
 * routing panel's preview of a time of day, world/transport/routing.js previewService): each vehicle of the service
 * drawn where it is, turned along its way, on the ground (a road or rail one), on the sea (a ferry) or at its route's
 * height (a flight).
 *
 * Drawn from the library where the kind has an object (RT4; TRANSIT_LOOKS):
 *  - 'bus' (a bus, a coach): the city traffic's bus (render/carBodies.js, vehicles/road/city-bus: its paint, glass and
 *    detail, instanced; its paint the line's colour), scaled to the kind's size;
 *  - 'train' (a train, a metro): the Port city railway's unit (render/railTrain.js buildTrain, from its car files), as
 *    many cars as the kind's length takes, each car on the line behind the one before (round the curves);
 *  - 'plain' (a tram, a ferry, a boat, a ship, a plane, a helicopter: no library object yet), and any kind while its
 *    files are being read: a body of the kind's length in the line's colour, its windows a darker band.
 * One instanced mesh each for the plain bodies, their bands and the buses' three pieces; a train a group of its cars.
 */
const COLOURS = [0xd8a21a, 0x2f7fd0, 0xc8402e, 0x3a9a4a, 0x8a4ac0, 0xe07a20];
const HEIGHT = { bus: 3.1, coach: 3.4, tram: 3.3, train: 3.8, metro: 3.6, ferry: 6, boat: 1.4, ship: 12, plane: 4, helicopter: 3.5 };
const WIDTH = { bus: 2.5, coach: 2.5, tram: 2.6, train: 2.9, metro: 2.9, ferry: 10, boat: 2.2, ship: 12, plane: 4, helicopter: 2.5 };
/** How each vehicle kind is drawn: 'bus' | 'train' (a library object) | 'plain' (none yet). */
export const TRANSIT_LOOKS = { bus: 'bus', coach: 'bus', tram: 'plain', train: 'train', metro: 'train', ferry: 'plain', boat: 'plain', ship: 'plain', plane: 'plain', helicopter: 'plain' };
/** A train kind's cars: as many of the railway's as its length takes (2–4). */
export const trainCars = (kind) => Math.max(2, Math.min(4, Math.round((VEHICLE_KINDS[kind]?.length ?? 60) / TRAIN.pitch)));
const BUS_CAP = 64;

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
    this.bus = null;
    this.trains = new Map(); // vehicle id → { kind, T: buildTrain's }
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
    this.dropTrains(new Set());
  }

  /** Room for n plain vehicles (the meshes made again, larger, when there are more). */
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

  /** The buses' three instanced pieces (render/carBodies.js 'bus'), once its file is read; null till then. */
  buses() {
    if (this.bus) return this.bus;
    const G = carFamily('bus');
    if (!G) {
      if (!this.asked) (this.asked = true), carFamilies().catch(() => {});
      return null;
    }
    const paint = mat('carPaint', { color: 0xffffff, vertexColors: true, rough: 0.34, metal: 0.4, clearcoatRoughness: 0.08, rain: 1 });
    const glass = mat('glass', { color: 0x0e1418, rough: 0.05, metal: 0.85, transparent: false, opacity: 1 });
    const detail = mat('plastic', { color: 0xffffff, vertexColors: true, rough: 0.55, metal: 0.25, dirt: 0.15 });
    const meshes = [[G.paint, paint], [G.glass, glass], [G.detail, detail]].map(([g, m]) => {
      const M = new THREE.InstancedMesh(g, m, BUS_CAP);
      M.castShadow = true;
      M.frustumCulled = false;
      M.count = 0;
      this.group.add(M);
      return M;
    });
    meshes[0].instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BUS_CAP * 3).fill(1), 3);
    return (this.bus = meshes);
  }

  /** The trains no longer in the service taken away (their materials and geometry the library's: shared). */
  dropTrains(keep) {
    for (const [id, t] of this.trains) {
      if (keep.has(id)) continue;
      this.group.remove(t.T.group);
      this.trains.delete(id);
    }
  }

  /** The height a vehicle of mode `mode` stands at, at (x, z). */
  yAt(mode, x, z) {
    if (mode === 'sea') return this.world.sea?.level ?? 0;
    if (mode === 'air') return this.world.transit?.routes?.find((r) => r.mode === 'air')?.altitude ?? 300;
    return routeGroundY(this.world, x, z, 0);
  }

  update(world = this.world) {
    if (world !== this.world) this.setWorld(world);
    const svc = this.world?.transit?.svc;
    const V = svc ? serviceVehicles(svc) : [];
    const lines = new Map();
    const colour = (line) => (lines.has(line) ? lines.get(line) : (lines.set(line, COLOURS[lines.size % COLOURS.length]), lines.get(line)));
    const plain = [], buses = [], keep = new Set();
    for (const v of V) {
      const look = TRANSIT_LOOKS[v.kind] ?? 'plain';
      colour(v.line);
      if (look === 'bus' && this.buses() && buses.length < BUS_CAP) buses.push(v);
      else if (look === 'train' && this.train(svc, v)) keep.add(v.id);
      else plain.push(v);
    }
    this.dropTrains(keep);
    this.drawBuses(buses, colour);
    this.drawPlain(plain, colour);
  }

  /** A train kind's unit placed car by car along its way (false: its files not read yet: drawn plain). */
  train(svc, v) {
    let t = this.trains.get(v.id);
    if (!t) {
      const T = buildTrain(trainCars(v.kind));
      if (!T) return false;
      T.setLights?.(false);
      this.group.add(T.group);
      this.trains.set(v.id, (t = { kind: v.kind, T }));
    }
    const u = svc.vehicles.find((q) => q.id === v.id);
    const path = u?.phase === 'run' ? u.leg?.path : null;
    const y = this.yAt(VEHICLE_KINDS[v.kind]?.mode ?? 'rail', v.x, v.z);
    for (const c of t.T.cars) {
      // (car k's middle −c.x behind the head: on the leg's line while it runs, else straight back from where it stands)
      const back = -c.x;
      let x, z, h;
      if (path && u.s - back >= 0) {
        const p = pointAt(path, u.s - back);
        (x = p.x), (z = p.z), (h = p.heading);
      } else {
        (x = v.x - Math.cos(v.heading) * back), (z = v.z - Math.sin(v.heading) * back), (h = v.heading);
      }
      c.group.position.set(x, y, z);
      c.group.rotation.set(0, -h, 0);
    }
    return true;
  }

  drawBuses(list, colour) {
    const M = this.bus;
    if (!M) return;
    const [L0, W0, H0] = FAMILY_SIZE.bus;
    let n = 0;
    for (const v of list) {
      const K = VEHICLE_KINDS[v.kind] ?? VEHICLE_KINDS.bus;
      const y = this.yAt(K.mode, v.x, v.z);
      this.q.setFromAxisAngle(this.up, -v.heading);
      this.m4.compose(this.p.set(v.x, y, v.z), this.q, this.s.set(K.length / L0, (HEIGHT[v.kind] ?? H0) / H0, (WIDTH[v.kind] ?? W0) / W0));
      for (const m of M) m.setMatrixAt(n, this.m4);
      M[0].setColorAt(n, this.c.setHex(colour(v.line)));
      n++;
    }
    for (const m of M) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  drawPlain(V, colour) {
    if (V.length > this.cap) this.make(Math.max(8, V.length * 2));
    if (!this.body) return;
    let n = 0;
    for (const v of V) {
      // (a flight: drawn by render/airports.js, its phases and its aircraft)
      if (v.y != null) continue;
      const K = VEHICLE_KINDS[v.kind] ?? VEHICLE_KINDS.bus;
      const len = K.length, h = HEIGHT[v.kind] ?? 3, w = WIDTH[v.kind] ?? 2.5;
      const y = this.yAt(K.mode, v.x, v.z);
      // (its length along its way: the box's x turned to the heading, atan2(dz, dx) → a turn of −heading about y)
      this.q.setFromAxisAngle(this.up, -v.heading);
      this.m4.compose(this.p.set(v.x, y, v.z), this.q, this.s.set(len, h, w));
      this.body.setMatrixAt(n, this.m4);
      this.body.setColorAt(n, this.c.setHex(colour(v.line)));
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
    this.dropTrains(new Set());
    for (const m of this.bus ?? []) (this.group.remove(m), m.dispose());
    this.bus = null;
    this.box.dispose();
    this.group.parent?.remove(this.group);
  }
}
