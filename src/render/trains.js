import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { buildTrain } from './railTrain.js';
import { TRAIN } from '../vehicles/train/trainData.js';
import { freeGeometry } from './rendererSet.js';
import { mat } from './materials.js';

/**
 * The trains running (src/world/transport/rail/trains.js; world.rail: src/vehicles/train/aboard.js) drawn: each unit near
 * the place you are in (its cars within sight) as the EMU's model (render/railTrain.js
 * buildTrain), each car set to its pose (its middle between its bogies, turned to the track,
 * tipped to its grade), its doors as they are (opening on the platform's side), its lights on;
 * its destination shown on the cab's display (the model made again when that changes). The
 * cars on the lane at the level crossing: simple bodies on wheels.
 */

const SIGHT = 900; // m out of the place a unit is still drawn

export class TrainsRenderer {
  constructor(root) {
    this.root = root;
    this.group = new THREE.Group();
    this.group.name = 'trains';
    root.add(this.group);
    this.units = new Map();
    this.world = null;
    this.lane = null;
  }
  setWorld(world) {
    this.world = world;
    // (the line's units are the line's, not a place's (src/world/transport/rail/trains.js: one service through its places):
    // kept built across a change of place, each set to where it is in the new one's frame at the next update;
    // those it no longer has let go there. Built again, a crossing from the highway into the harbour took
    // 93 ms in its first frame; PLAN3 GF)
    if (this.lane) this.lane.visible = false;
  }
  update() {
    const R = this.world?.rail;
    if (!R?.units) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    const size = this.world.size;
    const live = new Set();
    for (const u of R.units) {
      live.add(u.k);
      const c0 = u.cars[0].origin, cN = u.cars.at(-1).origin;
      const out = (p) => Math.max(-p[0], p[0] - size[0], -p[2], p[2] - size[2], 0);
      const near = Math.min(out(c0), out(cN)) < SIGHT;
      let d = this.units.get(u.k);
      const dest = u.route.startsWith('east') ? 'Eastgate' : 'Port City Central';
      if (d && (!near || d.dest !== dest)) {
        freeGeometry(d.T.group); // (let go, not only taken off)
        this.units.delete(u.k);
        d = null;
      }
      if (!near) continue;
      if (!d) {
        const T = buildTrain(u.cars.length, { destination: dest, lights: true, doors: 'none' });
        if (!T) continue; // (its files not read yet: asked for)
        this.group.add(T.group);
        d = { T, dest, doorK: -1, side: null };
        this.units.set(u.k, d);
      }
      u.cars.forEach((c, p) => {
        const g = d.T.cars[p].group;
        g.position.set(c.origin[0], c.origin[1], c.origin[2]);
        g.rotation.set(0, c.yaw, c.pitch ?? 0, 'YXZ');
      });
      const k = u.doors.k, side = u.doors.side ?? 'none';
      if (Math.abs(k - d.doorK) > 1e-3 || side !== d.side) {
        d.T.setDoors(k > 0 ? side : 'none', k);
        d.doorK = k;
        d.side = side;
      }
    }
    for (const [k, d] of this.units)
      if (!live.has(k)) {
        freeGeometry(d.T.group);
        this.units.delete(k);
      }
    this.drawLane(R);
  }
  /** The lane's cars (world.rail.lane: x, z in the world; drawn in the place's frame). */
  drawLane(R) {
    const L = R.lane;
    const O = R.origin ?? [0, 0, 0];
    if (!L?.cars?.length || R.place !== 'railway') {
      if (this.lane) this.lane.visible = false;
      return;
    }
    if (!this.lane) {
      const geo = new THREE.BoxGeometry(4.3, 1.35, 1.8);
      geo.translate(0, 0.95, 0);
      this.lane = new THREE.InstancedMesh(geo, mat('paint', { color: 0xffffff, rough: 0.35, metal: 0.5, dirt: 0.15 }), 8);
      cullDynamic(this.lane);
      this.lane.name = 'laneCars';
      this.group.add(this.lane);
      this._m = new THREE.Matrix4();
      this._q = new THREE.Quaternion();
      this._c = new THREE.Color();
    }
    const G = R.svc?.laneG;
    if (!G) return;
    this.lane.visible = true;
    let n = 0;
    for (const c of L.cars) {
      if (n >= 8) break;
      this._q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
      // (on the lane's right: southbound west of its axis)
      this._m.compose(new THREE.Vector3(G.x - O[0] - c.dir * 1.4, G.y - O[1], c.z - O[2]), this._q, new THREE.Vector3(1, 1, 1));
      this.lane.setMatrixAt(n, this._m);
      this.lane.setColorAt(n, this._c.set(c.color));
      n++;
    }
    this.lane.count = n;
    this.lane.instanceMatrix.needsUpdate = true;
    if (this.lane.instanceColor) this.lane.instanceColor.needsUpdate = true;
  }
}
export { TRAIN };
