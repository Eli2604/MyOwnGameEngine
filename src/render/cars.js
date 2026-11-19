import { hideParts, partMesh, dentsOf } from './suvParts.js';
import { deformBody, hideTorn, cutGlass, shatterScreen, buildAirbags, poseAirbags, puddleMesh, plume, wheelHarm, sagOf, pieceBox, sideWindowOf } from './crashDamage.js';
import { dimsOf } from '../sim/crashDeform.js';
import { windscreenOf } from '../sim/crashGlass.js';
import { carToWorld } from '../sim/carPhysics.js';
import { buildSuvMesh, poseSuvParts } from '../rig/suvMesh.js';
import { buildTankMesh } from '../rig/tankMesh.js';
import { buildRocketTruckMesh } from '../rig/rocketTruckMesh.js';
import { buildMotorcycleMesh } from '../rig/motorcycleMesh.js';
import { riderAnim, bikeToWorld } from '../sim/bikeDynamics.js';
import { SUV_PARTS } from '../models/suv.js';
import * as THREE from 'three';
import { buildCarMesh } from '../rig/vehicleMeshes.js';
import { bodyLeft } from '../sim/carBody.js';
import { SEAT_DROP } from '../sim/cars.js';
import { wheelPhase } from '../sim/carPhysics.js';
import { loadOperatorAssets, OperatorFigure, CAR_WHEEL } from '../operator/rig.js';

/**
 * The cars of the world (sim/cars.js world.cars) drawn while they move: a car's voxels are hidden
 * on the move (they snap from cell to cell; they still heat, burn and char where they are) and
 * this draws it in its pose (rig/vehicleMeshes.js buildCarMesh: the same boxes and wheels its
 * voxels are made of), smoothly: the body on its springs (pitching under the brakes, rolling in a
 * turn), the wheels turning (each axle's own spin: wheelspin, locked wheels) and steering. It
 * darkens with its voxels' char. At rest its voxels are drawn again and the mesh goes. Its lamps
 * light up while it runs.
 *
 * In every car (moving or not) its steering wheel, turned by the car's (c.wheelAngle: the road
 * wheels' angle × the steering ratio, sim/carPhysics.js), and the people in it nobody else draws
 * (you, whose camera is behind the car; anyone seated by other code): the operator figure
 * (operator/rig.js) in his seat, the driver's hands on the rim where it has turned (the clip
 * 'carDrive' held at wheelPhase), the others seated ('carSit'). The world's soldiers in a car are
 * render/enemies.js's (posed the same way: sim/cars.js placeAboard).
 *
 * A motorcycle or a bicycle (sim/bikeDynamics.js): its own mesh (rig/motorcycleMesh.js) leaning
 * with it, its front up in a wheelie (the body pivoted on the rear wheel), no steering wheel; you
 * on it astride (operator/rig.js bikeClipPose: the clip sim/bikeDynamics.js riderAnim picks).
 *
 *   const R = new CarRenderer(parent, { assets })   // assets: operator/rig.js's (else loaded in the browser)
 *   R.setWorld(world); R.update(dt, camera)
 *   R.items (car → mesh), R.wheels (car → steering wheel), R.figures (key → { fig, c, who })
 */
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX'), _Y = new THREE.Vector3(0, 1, 0);
/** A seat's place for the figure's eyes (his feet + this): not drawn when the camera is there. */
const EYE = 1.15;

/** The steering wheel (rim, hub, three spokes) on its column's axis: { group (in the car's frame), spin (turns it) }. */
export function buildSteeringWheel() {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.6 });
  const r = CAR_WHEEL.r;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 8, 28), mat);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12).rotateX(Math.PI / 2), mat);
  spin.add(rim, hub);
  // spokes at 3, 9 and 6 o'clock (x' to his right, y' up the rim)
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(r, 0.025, 0.012), mat);
    s.position.set((Math.cos(a) * r) / 2, (Math.sin(a) * r) / 2, 0);
    s.rotation.z = a;
    spin.add(s);
  }
  // the column, down into the dashboard
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.3, 8).rotateX(Math.PI / 2), mat);
  col.position.z = -0.17;
  group.add(col);
  return { group, spin, dispose: () => group.traverse((o) => o.geometry?.dispose()) };
}

/** The steering wheel's centre in the car's frame and its basis (x' his right, y' up its rim, z' up the column to him), for a driver's seat. */
export function steeringWheelFrame(seat) {
  const t = CAR_WHEEL.tilt;
  const [fx, fy, fz] = CAR_WHEEL.c; // (figure space: +x his left, +z ahead)
  const root = [seat.at[0], seat.at[1] - SEAT_DROP, seat.at[2]];
  return {
    c: [root[0] + fz, root[1] + fy, root[2] - fx],
    x: [0, 0, 1],
    y: [Math.sin(t), Math.cos(t), 0],
    z: [-Math.cos(t), Math.sin(t), 0],
  };
}

export class CarRenderer {
  constructor(parent, { assets = null } = {}) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = new Map(); // car → mesh
    this.wheels = new Map(); // car → steering wheel
    this.figures = new Map(); // key → { fig, c, who }
    this.A = assets;
    this.ids = new WeakMap();
    this.nid = 0;
  }

  setWorld(world) {
    this.clear();
    this.world = world;
  }

  clear() {
    for (const m of this.items.values()) {
      this.group.remove(m.group);
      m.dispose();
    }
    this.items.clear();
    for (const s of this.wheels.values()) {
      this.group.remove(s.root);
      s.dispose();
    }
    this.wheels.clear();
    for (const it of this.figures.values()) {
      this.group.remove(it.fig.group);
      it.fig.dispose?.();
    }
    this.figures.clear();
    for (const pm of this.puddles?.values() ?? []) this.group.remove(pm);
    this.puddles?.clear();
    for (const pm of this.partMeshes?.values() ?? []) this.group.remove(pm);
    this.partMeshes?.clear();
  }

  /** The operator's assets: given, or loaded once in the browser (null until then: nobody drawn). */
  assets() {
    if (this.A) return this.A;
    if (!this.loading && typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      this.loading = true;
      loadOperatorAssets({ lod: 'game' }).then((a) => (this.A = a), () => {});
    }
    return null;
  }

  update(dt = 0, camera = null) {
    const w = this.world;
    const live = new Set();
    // the parts that came off cars, where they lie (sim/suvParts.js)
    this.partMeshes ??= new Map();
    for (const q of w?.carParts ?? []) {
      let pm = this.partMeshes.get(q);
      if (!pm) {
        pm = partMesh(q, q.car?.params?.bodyColor);
        pm.rotation.order = 'YXZ';
        this.group.add(pm);
        this.partMeshes.set(q, pm);
      }
      pm.position.set(q.p[0], q.p[1], q.p[2]);
      pm.rotation.set(q.pitch, q.yaw, q.roll);
    }
    for (const [q, pm] of this.partMeshes)
      if (!(w?.carParts ?? []).includes(q)) {
        this.group.remove(pm);
        this.partMeshes.delete(q);
      }
    for (const c of w?.cars ?? []) {
      if (!c.body?.hidden) continue;
      live.add(c);
      let m = this.items.get(c);
      if (!m) {
        // (the luxury SUV: its own body, of parts: rig/suvMesh.js)
        // (a tank: hull, turret, tracks, rig/tankMesh.js; a rocket truck and its pod, rig/rocketTruckMesh.js)
        m = c.bk ? buildMotorcycleMesh({ ...(c.params ?? {}), kind: c.bk.kind }) : c.spec?.dyn === 'multibody' ? buildSuvMesh(c.params ?? {}) : c.spec?.dyn === 'tracked' ? buildTankMesh(c.params ?? {}) : c.rl ? buildRocketTruckMesh(c.params ?? {}) : buildCarMesh(c.params ?? {});
        m.group.rotation.order = 'YZX'; // (R = Ry(yaw) · Rz(pitch) · Rx(roll): sim/carPhysics.js carRot)
        m.body.rotation.order = 'ZXY';
        this.group.add(m.group);
        this.items.set(c, m);
        m.tick = -1;
      }
      m.group.position.set(c.x, c.y, c.z);
      // the ground's slope on the whole; the springs on the body
      m.group.rotation.set(c.rollG ?? 0, c.yaw, c.pitchG ?? 0);
      m.body.rotation.set(c.rollS ?? 0, 0, c.pitchS ?? 0);
      // sagging onto a broken corner (render/crashDamage.js)
      if (c.wreck && !c.bk) {
        const g = sagOf(c.wreck, dimsOf(c));
        m.body.rotation.x += g.roll;
        m.body.rotation.z += g.pitch;
        m.body.position.y = g.y;
      }
      // the SUV: its dents in the mesh, the parts gone off it (sim/suvParts.js, render/suvParts.js)
      // any car: crushed in a crash, what came off it hidden, its glass broken (sim/crashDeform.js,
      // sim/crashGlass.js: render/crashDamage.js), laid on once per change, not per frame
      if (c.parts || c.wreck || c.glassVer) {
        const D = c.parts ? dentsOf(c) : { list: [], ver: 0 };
        const ver = D.ver + 1000 * (c.wreck?.ver ?? 0) + 1e6 * (c.glassVer ?? 0);
        const off = c.parts ? Object.entries(c.parts).filter(([, st]) => !st.attached).length : 0;
        if (ver !== m.dentVer || off !== m.offN) {
          m.dentVer = ver;
          m.offN = off;
          this.damageLook(m, c, D);
          if (c.parts && !m.parts) hideParts(m.body, SUV_PARTS.filter((P) => c.parts[P.id] && !c.parts[P.id].attached).map((P) => P.box));
        }
        if (m.parts) poseSuvParts(m, c);
      }
      // the windscreen: crazed white (a head against it), or shattered (a hard one; a body through it)
      if (c.windscreen === 'burst' && !m.crazed) m.crazed = crazeWindscreen(m, c);
      if (c.windscreen === 'shattered') {
        if (!m.shatter) {
          if (m.crazed && m.crazed !== true) m.body.remove(m.crazed);
          m.crazed = true;
          m.shatter = shatterScreen(m, c);
        }
        if (m.shatterThrough !== !!c.ws?.through) {
          m.shatterThrough = !!c.ws?.through;
          m.shatter.done = false;
        }
        m.shatter.update(this.world?.time ?? 0);
      }
      this.wreckLook(m, c, dt);
      for (const wl of m.wheels) {
        // (bent or broken in a crash: toed out, cambered: render/crashDamage.js)
        const WH = c.wreck && !c.bk ? wheelHarm(c.wreck, wl) : null;
        wl.steer.rotation.y = (wl.front ? c.steer : 0) + (WH?.toe ?? 0);
        if (WH) wl.steer.rotation.x = WH.camber;
        wl.spin.rotation.z = -(wl.front ? c.spinF : c.spinR);
      }
      // its own moving parts (a tank's turret, gun and tracks; a rocket truck's pod)
      m.animate?.(c, c.t ?? 0);
      // its char (every half second)
      const k = Math.floor((c.t ?? 0) * 2);
      if (k !== m.tick) {
        m.tick = k;
        const B = c.body;
        let ch = 0, n = 0;
        for (let i = 0; i < B.n; i += 3)
          if (B.s.mat[i]) {
            ch += B.state.char[i];
            n++;
          }
        const dark = 1 - 0.85 * (n ? ch / n : 0);
        m.group.visible = bodyLeft(B) > 0.35;
        m.group.traverse((o) => {
          if (!o.isMesh || !o.material?.color) return;
          o.material.userData.base ??= o.material.color.clone();
          o.material.color.copy(o.material.userData.base).multiplyScalar(dark);
          if (o.material.emissive && o.material.userData.em === undefined) o.material.userData.em = o.material.emissiveIntensity;
          if (o.material.userData.em !== undefined) o.material.emissiveIntensity = c.running ? 1.6 : o.material.userData.em * 0.3;
        });
      }
    }
    for (const [c, m] of this.items)
      if (!live.has(c)) {
        this.group.remove(m.group);
        if (m.plume) {
          this.group.remove(m.plume.group);
          m.plume.dispose();
        }
        m.dispose();
        this.items.delete(c);
      }
    this.cabs(dt, camera);
  }

  /**
   * A crashed car's mesh as its damage has it (on a change only): crushed and dented, what came off
   * hidden, the burst side windows' glass gone (render/crashDamage.js).
   */
  damageLook(m, c, D) {
    const dims = dimsOf(c);
    const SW = Object.keys(c.sideWindows ?? {});
    if (SW.length && m.sideCut !== SW.join()) {
      m.sideCut = SW.join();
      const G = windscreenOf(c);
      const boxes = SW.map((k) => sideWindowOf(c, k));
      cutGlass(m, (p) => {
        // (behind the windscreen: its sides are not the door's glass)
        const xw = G.foot[0] + ((G.top[0] - G.foot[0]) * (p.y - G.foot[1])) / (G.top[1] - G.foot[1]);
        if (p.x > xw - 0.06) return false;
        return boxes.some((P) => p.x > P.x0 - 0.04 && p.x < P.x1 + 0.04 && p.y > P.y0 - 0.06 && p.y < P.y1 + 0.08 && Math.sign(p.z) === Math.sign(P.z) && Math.abs(p.z) > Math.abs(P.z) - 0.35);
      });
    }
    deformBody(m.body, { hits: c.wreck?.hits ?? [], dents: D.list, dims });
    const torn = (c.wreck?.torn ?? []).map((id) => pieceBox(id, dims)).filter(Boolean);
    hideTorn(m.body, torn);
  }

  /** Its airbags, the puddle under it, the steam and smoke from its bay (each frame, cheap). */
  wreckLook(m, c, dt) {
    const W = c.wreck;
    if (!W || c.bk) return;
    const now = this.world?.time ?? 0;
    if (W.airbags && !m.bags) {
      const ds = c.seats?.find((s) => s.drive);
      m.bags = buildAirbags(m, c, ds ? steeringWheelFrame(ds) : null);
      m.bagT0 = now;
    }
    if (m.bags && !m.bagsDone) {
      poseAirbags(m.bags, now - m.bagT0);
      m.bagsDone = now - m.bagT0 > 1;
    }
    for (const pd of W.puddles ?? []) {
      this.puddles ??= new Map();
      let pm = this.puddles.get(pd);
      if (!pm) {
        pm = puddleMesh(pd.kind);
        pm.position.set(pd.p[0], pd.p[1] + 0.02, pd.p[2]);
        pm.rotation.y = c.yaw ?? 0;
        this.group.add(pm);
        this.puddles.set(pd, pm);
      }
      pm.scale.setScalar(Math.max(0.05, pd.r ?? 0.1));
    }
    if ((W.steam > 0 || W.smoke > 0) && !m.plume) {
      m.plume = plume();
      this.group.add(m.plume.group);
    }
    m.plume?.update(dt, c, (l) => carToWorld(c, l));
  }

  /** Each car's steering wheel and the people in it this draws. */
  cabs(dt, camera) {
    const w = this.world;
    const enemies = new Set(w?.enemies ?? []);
    const cars = new Set();
    const want = [];
    for (const c of w?.cars ?? []) {
      if (c.body && bodyLeft(c.body) < 0.35) continue;
      cars.add(c);
      if (c.bk) {
        // (a bike: no steering wheel; its rider and pillion)
        c.seats.forEach((s, i) => {
          const m = s.who;
          if (!m || enemies.has(m) || m.dead) return;
          if (m.player && camera) {
            const e = bikeToWorld(c, [s.at[0], s.at[1] - SEAT_DROP + EYE, s.at[2]]);
            const cp = camera.getWorldPosition ? camera.getWorldPosition(new THREE.Vector3()) : camera.position;
            if (Math.hypot(cp.x - e[0], cp.y - e[1], cp.z - e[2]) < 0.6) return;
          }
          want.push([c, s, m, this.keyOf(m, c, i)]);
        });
        continue;
      }
      let sw = this.wheels.get(c);
      if (!sw) {
        // on its column in the car's frame (in front of the driver's seat), the car's pose over it
        const F = steeringWheelFrame(c.seats.find((s) => s.drive) ?? c.seats[0]);
        sw = buildSteeringWheel();
        const col = new THREE.Group();
        col.position.set(...F.c);
        col.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.x), new THREE.Vector3(...F.y), new THREE.Vector3(...F.z)));
        col.add(sw.group);
        sw.root = new THREE.Group();
        sw.root.rotation.order = 'YZX';
        sw.root.add(col);
        sw.frame = F;
        this.group.add(sw.root);
        this.wheels.set(c, sw);
      }
      sw.root.position.set(c.x, c.y, c.z);
      sw.root.rotation.set(c.roll ?? 0, c.yaw, c.pitch ?? 0);
      // (+ left: anticlockwise as the driver sees it, about the column towards him)
      sw.spin.rotation.z = c.wheelAngle ?? 0;
      c.seats.forEach((s, i) => {
        const m = s.who;
        if (!m || enemies.has(m) || m.dead) return;
        if (m.player && camera) {
          // you: not when the camera is at your eyes
          const e = this.seatRoot(c, s, EYE);
          const cp = camera.getWorldPosition ? camera.getWorldPosition(new THREE.Vector3()) : camera.position;
          if (Math.hypot(cp.x - e[0], cp.y - e[1], cp.z - e[2]) < 0.6) return;
        }
        want.push([c, s, m, this.keyOf(m, c, i)]);
      });
    }
    for (const [c, sw] of this.wheels)
      if (!cars.has(c)) {
        this.group.remove(sw.root);
        sw.dispose();
        this.wheels.delete(c);
      }
    const A = want.length ? this.assets() : this.A;
    for (const it of this.figures.values()) it.seen = false;
    if (A)
      for (const [c, s, m, key] of want) {
        let it = this.figures.get(key);
        if (!it) {
          const fig = new OperatorFigure(A, { zones: false, loadout: m.player ? 'rifle' : m.loadout ?? 'unarmed' });
          fig.autoFlash = false;
          this.group.add(fig.group);
          it = { fig, c, who: m, key };
          this.figures.set(key, it);
        }
        it.seen = true;
        it.c = c;
        this.pose(it.fig, c, s, dt);
      }
    for (const [key, it] of this.figures)
      if (!it.seen) {
        this.group.remove(it.fig.group);
        it.fig.dispose?.();
        this.figures.delete(key);
      }
  }

  keyOf(m, c, i) {
    if (!this.ids.has(m)) this.ids.set(m, ++this.nid);
    return `m${this.ids.get(m)}`;
  }

  /** A seat's figure root (his feet) in the world, up `up` m. */
  seatRoot(c, s, up = 0) {
    const l = [s.at[0], s.at[1] - SEAT_DROP + up, s.at[2]];
    const v = new THREE.Vector3(...l).applyEuler(_e.set(c.roll ?? 0, c.yaw, c.pitch ?? 0, 'YZX'));
    return [c.x + v.x, c.y + v.y, c.z + v.z];
  }

  /** The figure in his seat, turned with the car (his +z its +x), the driver's clip at the wheel's angle. */
  pose(fig, c, s, dt) {
    const g = fig.group;
    if (c.bk) {
      // astride: tilted with the bike's lean and its wheelie (about its rear wheel)
      g.position.set(...bikeToWorld(c, [s.at[0], s.at[1] - SEAT_DROP, s.at[2]]));
      g.quaternion.setFromEuler(_e.set(c.rollG ?? c.roll ?? 0, c.yaw, (c.pitchG ?? 0) + (c.bk.fallen ? 0 : c.pitchS ?? 0), 'YZX')).multiply(_q.setFromAxisAngle(_Y, Math.PI / 2));
      const A = riderAnim(c, s, s.who);
      const anim = s.who?.down ? 'woundedDown' : A.anim;
      if (fig.shown !== anim) fig.play(anim, { fade: 0.25 });
      fig.setPhase(A.phase);
      fig.update(dt);
      return;
    }
    g.position.set(...this.seatRoot(c, s));
    g.quaternion.setFromEuler(_e.set(c.roll ?? 0, c.yaw, c.pitch ?? 0, 'YZX')).multiply(_q.setFromAxisAngle(_Y, Math.PI / 2));
    const anim = s.who?.down ? 'woundedDown' : s.drive ? 'carDrive' : 'carSit';
    if (fig.shown !== anim) fig.play(anim, { fade: 0.3 });
    fig.setPhase(anim === 'carDrive' ? wheelPhase(c.wheelAngle ?? 0) : null);
    fig.update(dt);
  }
}

/**
 * A burst windscreen drawn over the car's (m: its mesh; c: the car): a pane of crazed laminated
 * glass, milky with a spider's web of cracks round where he went through, holed there. The SUV's
 * windscreen from its glasshouse's lines (rig/suvMesh.js BODY); any other car's the front face of
 * its glass. Returns the pane (added to m.body).
 */
function crazeWindscreen(m, c) {
  let foot, top, hf, ht;
  if (c.spec?.dyn === 'multibody') {
    foot = [1.075, 1.045];
    top = [0.27, 1.575];
    hf = 0.85;
    ht = 0.69;
  } else {
    m.body.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(m.body.matrixWorld).invert();
    const box = new THREE.Box3();
    for (const g of m.glass ?? []) {
      if (!g.geometry) continue;
      g.geometry.computeBoundingBox();
      box.union(g.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, g.matrixWorld)));
    }
    if (box.isEmpty()) return true;
    const h = box.max.y - box.min.y;
    foot = [box.max.x + 0.012, box.min.y + 0.08 * h];
    top = [box.max.x + 0.012 - 0.12 * h, box.max.y - 0.04 * h];
    hf = ht = ((box.max.z - box.min.z) / 2) * 0.96;
  }
  const geo = new THREE.BufferGeometry();
  // (a hair outside the glass: from the foot, left to right, to the top)
  geo.setAttribute('position', new THREE.Float32BufferAttribute([foot[0] + 0.01, foot[1], -hf, foot[0] + 0.01, foot[1], hf, top[0] + 0.01, top[1], ht, top[0] + 0.01, top[1], -ht], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  const pane = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: crazedTexture(), transparent: true, depthWrite: false, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }));
  pane.castShadow = false;
  m.body.add(pane);
  return pane;
}

/** The crazed glass: milky, cracks out from the hole (the driver's side: u 0.3) and rings round it. */
function crazedTexture() {
  const N = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(222,230,234,0.5)';
  g.fillRect(0, 0, N, N);
  const cx = 0.3 * N, cy = 0.55 * N;
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 1.2;
  const rays = 30;
  for (let k = 0; k < rays; k++) {
    let a = (k / rays) * Math.PI * 2 + Math.random() * 0.15, x = cx, y = cy;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      a += (Math.random() - 0.5) * 0.35;
      x += Math.cos(a) * 14;
      y += Math.sin(a) * 14;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let r = 18; r < N * 0.7; r += 14 + Math.random() * 16) {
    g.beginPath();
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2, rr = r * (0.85 + 0.3 * Math.random());
      g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.globalAlpha = 0.7;
    g.stroke();
    g.globalAlpha = 1;
  }
  // the hole he went through
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.ellipse(cx, cy, 30, 24, 0, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
