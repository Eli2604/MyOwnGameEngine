import * as THREE from 'three';
import { buildCarMesh } from '../rig/vehicleMeshes.js';
import { lightOf } from '../city/streets.js';
import { posNow } from '../city/life.js';

/**
 * A city's life drawn (src/city/life.js, world.city): cheaply, as instances.
 *
 *  - Its residents out of doors who are not people of the world (those far off: the near ones
 *    are world.enemies records, drawn by render/enemies.js as civilians): a figure of two
 *    instanced shapes (body and head) in their clothes' colour, walking along their ways.
 *  - Its cars (and buses, fire engines, police cars): a body and a cabin, instanced, in their
 *    colours; those under the world's dynamics near the player (src/city/traffic.js syncPhysics)
 *    as the car's own mesh (rig/vehicleMeshes.js), its wheels turning and steering.
 *  - The traffic lights: a lamp at each road's stop line into a junction with lights, red, amber
 *    or green as they are; the emergency services' lights flashing.
 *  - Its focus of detail: the camera (when nobody walks: the near ones are near the camera).
 *
 *   const R = new CityLifeRenderer(parent); R.setWorld(world); R.update(dt, cameraPos)
 */
const MAX_P = 1500, MAX_C = 600;
const KIND = { car: [4.4, 1.8, 1.45], suv: [4.8, 1.95, 1.7], bus: [12, 2.5, 3.1], police: [4.8, 1.9, 1.5], fire: [8.5, 2.5, 3.1] };

export class CityLifeRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    const body = new THREE.CylinderGeometry(0.2, 0.17, 1.45, 8).translate(0, 0.73, 0);
    const head = new THREE.SphereGeometry(0.12, 8, 6).translate(0, 1.6, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc9a07e, roughness: 0.7 });
    this.bodies = new THREE.InstancedMesh(body, mat, MAX_P);
    this.heads = new THREE.InstancedMesh(head, skin, MAX_P);
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.carLow = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }), MAX_C);
    this.carTop = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0x223038, roughness: 0.1, metalness: 0.6 }), MAX_C);
    this.beacons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.15, 0.3), new THREE.MeshBasicMaterial(), 64);
    this.lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), new THREE.MeshBasicMaterial(), 512);
    this.poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 3, 6).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: 0x2a2c2e }), 512);
    for (const m of [this.bodies, this.heads, this.carLow, this.carTop, this.beacons, this.lamps, this.poles]) {
      m.count = 0;
      m.castShadow = m !== this.lamps && m !== this.beacons;
      m.frustumCulled = false;
      this.group.add(m);
    }
    this.meshes = new Map(); // physics car → its mesh
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  setWorld(world) {
    this.world = world;
    for (const m of this.meshes.values()) {
      this.group.remove(m.group);
      m.dispose?.();
    }
    this.meshes.clear();
    this.lights = null;
  }

  put(mesh, k, x, y, z, yaw, sx, sy, sz) {
    this._q.setFromEuler(this._e.set(0, yaw, 0));
    this._m.compose(this._p.set(x, y, z), this._q, this._s.set(sx, sy, sz));
    mesh.setMatrixAt(k, this._m);
  }

  update(dt = 0, cam = null) {
    const city = this.world?.city;
    // (inside one of its buildings, a place of its own: only its people there, render/enemies.js)
    this.group.visible = !!city && !city.view;
    if (!city || city.view) return;
    if (cam) city.focus = [cam.x ?? cam[0], cam.y ?? cam[1], cam.z ?? cam[2]];
    const t = city.t;
    // the residents far off, out of doors
    let n = 0;
    for (const r of city.residents) {
      if (r.near || r.dead || n >= MAX_P) continue;
      posNow(city, r, t);
      if (r.inside) continue;
      this.put(this.bodies, n, r.p[0], r.p[1], r.p[2], r.yaw, 1, r.age === 'child' ? 0.75 : 1, 1);
      this.put(this.heads, n, r.p[0], r.p[1] - (r.age === 'child' ? 0.42 : 0), r.p[2], r.yaw, 1, 1, 1);
      this.bodies.setColorAt(n, this._c.setRGB(...r.cloth));
      n++;
    }
    this.bodies.count = this.heads.count = n;
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    // the cars
    const y0 = city.S.y;
    let c0 = 0, b = 0;
    const flash = Math.floor((this.world.time ?? 0) * 3) % 2;
    const live = new Set();
    for (const c of city.cars) {
      if (c.phys) {
        live.add(c.phys);
        this.carMesh(c.phys);
        continue;
      }
      if (c0 >= MAX_C) break;
      const [L, W, H] = KIND[c.kind] ?? KIND.car;
      const yaw = c.yaw;
      const big = c.kind === 'bus' || c.kind === 'fire';
      this.put(this.carLow, c0, c.x, y0 + 0.25, c.z, yaw, L, big ? H - 0.3 : H * 0.5, W);
      // the cabin: over the middle (a bus's, a fire engine's: its windows along the top)
      const fx = Math.cos(yaw), fz = -Math.sin(yaw);
      const off = big ? 0 : -0.15 * L;
      this.put(this.carTop, c0, c.x + fx * off, y0 + 0.25 + (big ? H - 0.9 : H * 0.5), c.z + fz * off, yaw, big ? L * 0.96 : L * 0.5, big ? 0.5 : H * 0.42, W * 0.92);
      this.carLow.setColorAt(c0, this._c.set(c.color));
      c0++;
      if (c.emergency && (c.state === 'drive' || c.state === 'scene') && b < 64) {
        this.put(this.beacons, b, c.x, y0 + 0.3 + H, c.z, yaw, 1, 1, 1);
        this.beacons.setColorAt(b, this._c.set(flash ? (c.kind === 'fire' ? 0xff2020 : 0x2050ff) : 0xffffff));
        b++;
      }
    }
    this.carLow.count = this.carTop.count = c0;
    this.beacons.count = b;
    for (const m of [this.carLow, this.carTop, this.beacons]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (const [P, m] of this.meshes)
      if (!live.has(P)) {
        this.group.remove(m.group);
        m.dispose?.();
        this.meshes.delete(P);
      }
    this.trafficLights(city, t);
  }

  carMesh(P) {
    let m = this.meshes.get(P);
    if (!m) {
      m = buildCarMesh(P.params ?? {});
      m.group.rotation.order = 'YZX';
      m.body.rotation.order = 'ZXY';
      this.group.add(m.group);
      this.meshes.set(P, m);
    }
    m.group.position.set(P.x, P.y, P.z);
    m.group.rotation.set(P.rollG ?? 0, P.yaw, P.pitchG ?? 0);
    m.body.rotation.set(P.rollS ?? 0, 0, P.pitchS ?? 0);
    for (const wl of m.wheels ?? []) {
      wl.steer.rotation.y = wl.front ? P.steer : 0;
      wl.spin.rotation.z = -(wl.front ? P.spinF : P.spinR);
    }
  }

  trafficLights(city, t) {
    const S = city.S;
    if (!this.lights) {
      // a pole on the right of each road into a junction with lights, at its stop line
      this.lights = [];
      for (const N of S.nodes) {
        if (N.ctrl !== 'signal') continue;
        for (const e of N.edges) {
          const E = S.edges[e];
          const u = N.out.get(e); // (out of the junction; the cars come in along -u, their right is (u_z, -u_x)·-1)
          const d = N.trim.get(e) - 0.5, side = E.halfW + 0.6;
          const x = N.x + u[0] * d + u[1] * side, z = N.z + u[1] * d - u[0] * side;
          this.lights.push({ n: N.i, e, x, z });
        }
      }
      this.lights.forEach((L, k) => this.put(this.poles, k, L.x, S.y, L.z, 0, 1, 1, 1));
      this.poles.count = this.lights.length;
      this.poles.instanceMatrix.needsUpdate = true;
    }
    const col = { green: 0x20e060, amber: 0xffb020, red: 0xff2a20 };
    this.lights.forEach((L, k) => {
      this.put(this.lamps, k, L.x, S.y + 3.2, L.z, 0, 1, 1, 1);
      this.lamps.setColorAt(k, this._c.set(col[lightOf(S, L.n, L.e, t)]));
    });
    this.lamps.count = this.lights.length;
    this.lamps.instanceMatrix.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }
}
