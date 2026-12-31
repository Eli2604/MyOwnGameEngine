import { hideParts, partMesh, dentsOf, poseArms } from './suvParts.js';
import { occludeeOf, cullFigure } from './culling.js';
import { deformBody, hideTorn, cutGlass, shatterScreen, buildAirbags, poseAirbags, puddleMesh, plume, wheelHarm, sagOf, pieceBox, sideWindowOf } from './crashDamage.js';
import { dimsOf } from '../sim/crashDeform.js';
import { windscreenOf } from '../sim/crashGlass.js';
import { carToWorld } from '../sim/carPhysics.js';
import { buildSuvMesh, poseSuvParts, suvDebris, SUV_OBJECT } from '../rig/suvMesh.js';
import { buildTankMesh, TANK_OBJECT } from '../rig/tankMesh.js';
import { buildRocketTruckMesh, ROCKET_TRUCK_OBJECT } from '../rig/rocketTruckMesh.js';
import { objectFileReady, wantObjectFile } from './objectFiles.js';
import { buildMotorcycleMesh, BIKE_OBJECTS } from '../rig/motorcycleMesh.js';
import { riderAnim, bikeToWorld } from '../sim/bikeDynamics.js';
import { riderIK } from './riderIK.js';
import { SUV_PARTS } from '../sim/suvPartList.js';
import * as THREE from 'three';
import { buildCarMesh, carDebris, CAR_OBJECT } from '../rig/vehicleMeshes.js';
import { mat, matUnique, isSharedMaterial } from './materials.js';
import { bodyLeft } from '../sim/carBody.js';
import { SEAT_DROP, SHAPE_LEFT } from '../sim/cars.js';
import { ownerCells } from '../sim/carBody.js';
import { carRot } from '../sim/carPhysics.js';
import { F_BURNING, F_HIDDEN } from '../sim/world.js';
import { MATERIALS } from '../sim/materials.js';
import { buildShapedCar, shapedObjectOf, poseShapedDoors, poseShapedWipers } from './carShape.js';
import { doorOpenness } from '../sim/carDoors.js';
import { carShapeOf } from '../sim/carShape.js';
import { wheelPhase } from '../sim/carPhysics.js';
import { wearDents, paintDents } from './hailDents.js';
import { loadOperatorAssets, OperatorFigure, CAR_WHEEL } from '../operator/rig.js';
import { people, dressFigure, LEVEL } from './people.js';
import { buildMirrors, poseMirrors, disposeMirrors } from './carMirrors.js';
import { carLampOn, worldLampCtx } from '../models/pieceLightWorld.js';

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
const _camP = new THREE.Vector3(), _figP = new THREE.Vector3();
/** A seat's place for the figure's eyes (his feet + this): not drawn when the camera is there. */
const EYE = 1.15;

/** The steering wheel (rim, hub, three spokes) on its column's axis: { group (in the car's frame), spin (turns it) }. */
export function buildSteeringWheel() {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);
  const wheelMat = mat('rubber', { color: 0x1a1a1c, rough: 0.6, rain: 0 }); // (a leather-grained rubber rim)
  const r = CAR_WHEEL.r;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 8, 28), wheelMat);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12).rotateX(Math.PI / 2), wheelMat);
  spin.add(rim, hub);
  // spokes at 3, 9 and 6 o'clock (x' to his right, y' up the rim)
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(r, 0.025, 0.012), wheelMat);
    s.position.set((Math.cos(a) * r) / 2, (Math.sin(a) * r) / 2, 0);
    s.rotation.z = a;
    spin.add(s);
  }
  // the column, down into the dashboard
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.3, 8).rotateX(Math.PI / 2), wheelMat);
  col.position.z = -0.17;
  group.add(col);
  return { group, spin, dispose: () => group.traverse((o) => o.geometry?.dispose()) };
}

/**
 * How far a core car's wheel is drawn up from its chassis mount (m) to where its tyre meets the
 * ground: its spring's compression (gap < 0: the mount under the ground, physics/carCore.js), or
 * down by what it hangs (gap > 0, at most its droop).
 */
export const wheelLift = (gap) => Math.max(-0.12, Math.min(0.3, -gap));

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

/** Is c a plain car (library/models/car.json: its shaped body drawn over its voxels, render/carShape.js)? */
/** How far (rad) the plain car's front doors swing at openness 1 (as the car rig's: rig/rigParts.js car doorFL). */
const PLAIN_DOOR_OPEN = 1.15;
export const isShaped = (c) => !!c && !c.bk && !c.rl && !c.spec?.dyn && !c.spec?.tracked && !c.td;
/**
 * Is c drawn from its 📦 file standing too, its voxels hidden under it (FEAT-304)? Every vehicle of the world: the plain
 * car (its shaped body), the luxury SUV (rig/suvMesh.js), the tank (rig/tankMesh.js), the rocket truck
 * (rig/rocketTruckMesh.js), the motorcycle and the bicycle (rig/motorcycleMesh.js). Before, one that never moved was
 * its voxels' boxes until the world stepped (sim/cars.js stepCars takes their voxels up as their bodies): in a held
 * world (the editor's stage modes, view.paused) rainyYard's SUV, armourRange's tank and rocket truck, motocross's
 * parked bike.
 */
export const drawnStanding = (c) => isShaped(c) || (!!c && (c.spec?.dyn === 'multibody' || c.spec?.dyn === 'tracked' || !!c.rl || !!c.bk));
/** The 📦 object a car of the world is drawn from. */
export const carFileOf = (c) => (isShaped(c) ? shapedObjectOf(c) : c.bk ? BIKE_OBJECTS[c.bk.kind] ?? BIKE_OBJECTS.motorcycle : c.spec?.dyn === 'multibody' ? SUV_OBJECT : c.spec?.dyn === 'tracked' ? TANK_OBJECT : c.rl ? ROCKET_TRUCK_OBJECT : CAR_OBJECT);

/** A car's world pose's inverse on a world point: its frame's. */
function toLocal(c, p) {
  const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  const d = [p[0] - c.x, p[1] - c.y, p[2] - c.z];
  return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
}
const isGlassMat = (m) => MATERIALS[m]?.name === 'glass';

/** A never-moved car's voxels as built (its owner's cells, in its frame): { cells, l, glass, n }. */
export function voxelSnap(w, c, cells = ownerCells(w, c.owner)) {
  const n = cells.length, l = new Float32Array(n * 3), glass = new Uint8Array(n);
  const h = w.h;
  cells.forEach((i, k) => {
    const x = i % w.nx, y = Math.floor(i / w.nx) % w.ny, z = Math.floor(i / (w.nx * w.ny));
    l.set(toLocal(c, [(x + 0.5) * h, (y + 0.5) * h, (z + 0.5) * h]), k * 3);
    glass[k] = isGlassMat(w.mat[i]) ? 1 : 0;
  });
  return { cells, l, glass, n, bodied: false };
}

/** A moving body's voxels (sim/carBody.js: B.local, its slots kept when they go): { l, glass, n }. */
export function bodySnap(w, c) {
  const B = c.body, n = B.n, glass = new Uint8Array(n);
  B.mat0 ??= Uint8Array.from(B.s.mat);
  for (let k = 0; k < n; k++) glass[k] = isGlassMat(B.mat0[k]) ? 1 : 0;
  return { l: Float32Array.from(B.local.slice(0, n * 3)), glass, n, bodied: true };
}

/** Its voxels' state now: { gone: 0/1 each, char each, goneN }. */
export function snapState(w, c, S) {
  const gone = new Uint8Array(S.n), char = new Float32Array(S.n);
  let goneN = 0;
  for (let k = 0; k < S.n; k++) {
    let alive, ch;
    if (S.bodied) {
      alive = !!c.body.s.mat[k];
      ch = alive ? c.body.s.char[k] : 1;
    } else {
      const i = S.cells[k];
      alive = !!w.mat[i] && w.owner[i] === c.owner;
      ch = alive ? w.char[i] : 1;
    }
    if (!alive) (gone[k] = 1), goneN++;
    char[k] = ch;
  }
  return { gone, char, goneN };
}

/** Each vertex (rest positions, the car's frame) its nearest voxel of the snap (−1: none within 0.5 m). */
function nearestOf(S, rest) {
  // (a number for a key, not a string: 45 ms for the harbour's cars with strings; PLAN3 GF)
  const cs = 0.25, key = (x, y, z) => ((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024);
  const grid = new Map();
  for (let i = 0; i < S.n; i++) {
    if (S.glass[i]) continue;
    const k = key(Math.floor(S.l[i * 3] / cs), Math.floor(S.l[i * 3 + 1] / cs), Math.floor(S.l[i * 3 + 2] / cs));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  const out = new Int32Array(rest.length / 3).fill(-1);
  for (let v = 0; v < out.length; v++) {
    const x = rest[v * 3], y = rest[v * 3 + 1], z = rest[v * 3 + 2];
    const gx = Math.floor(x / cs), gy = Math.floor(y / cs), gz = Math.floor(z / cs);
    let best = 0.5 * 0.5, bi = -1;
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        for (let d = -2; d <= 2; d++)
          for (const i of grid.get(key(gx + a, gy + b, gz + d)) ?? []) {
            const e = (S.l[i * 3] - x) ** 2 + (S.l[i * 3 + 1] - y) ** 2 + (S.l[i * 3 + 2] - z) ** 2;
            if (e < best) (best = e), (bi = i);
          }
    out[v] = bi;
  }
  return out;
}

/** A never-moved car's voxels hidden (its shaped body drawn over them) or shown. */
function hideCells(w, c, S, hide) {
  if (!w?.mat || !S?.cells) return;
  for (const i of S.cells)
    if (w.mat[i] && w.owner[i] === c.owner) {
      if (hide) w.flags[i] |= F_HIDDEN;
      else w.flags[i] &= ~F_HIDDEN;
    }
  w.geomVersion = (w.geomVersion ?? 0) + 1;
}

export class CarRenderer {
  /** shapes: plain cars drawn as shaped bodies (render/carShape.js) over their voxels, standing too. */
  constructor(parent, { assets = null, shapes = true } = {}) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.shapes = shapes;
    this.detail = 1;
    this.snaps = new WeakMap(); // never-moved car → its voxels as built
    this.items = new Map(); // car → mesh
    this.wheels = new Map(); // car → steering wheel
    this.figures = new Map(); // key → { fig, c, who }
    this.A = assets;
    this.ids = new WeakMap();
    this.nid = 0;
  }

  setWorld(world) {
    // (the world left's shaped bodies kept built, off the scene, while the tier keeps places (render/quality.js
    // keepPlaces, `keep` set by the view): a walk back over a border is not their building and their look from
    // the voxels again, 80 ms in the frame after the crossing on the harbour; PLAN3 GF)
    if (this.world && this.world !== world && (this.keep ?? 0) > 0 && this.items.size) {
      this.kept ??= new Map();
      for (const m of this.items.values()) this.group.remove(m.group);
      this.kept.delete(this.world);
      this.kept.set(this.world, this.items);
      this.items = new Map();
      while (this.kept.size > this.keep) {
        const [w0, items] = this.kept.entries().next().value;
        this.kept.delete(w0);
        for (const m of items.values()) {
          disposeMirrors(m.mirrors);
          m.dispose();
        }
      }
    }
    this.clear();
    this.world = world;
    const K = this.kept?.get(world);
    if (K) {
      this.kept.delete(world);
      this.items = K;
      for (const m of K.values()) this.group.add(m.group);
    }
    // (its plain cars' voxels hidden standing too while their shaped bodies are drawn: sim/cars.js restamp)
    if (world) world.carShapes = this.shapes;
  }

  /** The tier's detail (render/quality.js carBody: 0..2): the shaped bodies and the bikes (rig/motorcycleMesh.js) rebuilt at it. */
  setQuality(P) {
    const d = P?.carBody ?? 1;
    if (d === this.detail) return;
    this.detail = d;
    for (const [c, m] of [...this.items]) if (m.shaped || m.isBike) this.drop(c, m);
  }

  clear() {
    for (const m of this.items.values()) {
      this.group.remove(m.group);
      disposeMirrors(m.mirrors);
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
        // (from its car's file: its own pieces, FEAT-200; else a slab of its size)
        const C = q.car;
        const fromFile = !C || C.bk || C.spec?.dyn === 'tracked' || C.rl ? null : C.spec?.dyn === 'multibody' ? suvDebris(q, C.params?.bodyColor) : carDebris(q);
        pm = fromFile ?? partMesh(q, q.car?.params?.bodyColor);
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
    const lampCtx = worldLampCtx(this.world);
    for (const c of w?.cars ?? []) {
      // a plain car: its shaped body drawn over its voxels, moving or not (unless it burns, or most of it is gone)
      const shaped = this.shapes && isShaped(c);
      // (a car driven in from the area beside has no voxels here: drawn as itself, sim/areas.js carryCar)
      // a vehicle that never moved (the SUV, a tank, a rocket truck, a bike): drawn from its file over its hidden voxels
      // as a shaped body is, once its file is read (FEAT-304)
      const standFile = this.shapes && !shaped && !c.body && !c.carried && drawnStanding(c) ? carFileOf(c) : null;
      const fileStanding = !!standFile && objectFileReady(standFile);
      if (standFile && !fileStanding) wantObjectFile(standFile).catch((e) => console.warn('vehicle file', standFile, e?.message ?? e));
      if (shaped || fileStanding ? !this.showShaped(w, c) : !(c.body?.hidden || c.carried)) continue;
      live.add(c);
      let m = this.items.get(c);
      if (m && !!m.shaped !== shaped) {
        this.drop(c, m);
        m = null;
      }
      if (!m && shaped) {
        m = buildShapedCar(c, { detail: this.detail });
        // (its family's file not read yet, FEAT-200: main.js reads it before a scene opens)
        if (!m) {
          wantObjectFile(shapedObjectOf(c)).catch((e) => console.warn('shaped car file', e?.message ?? e));
          live.delete(c);
          continue;
        }
        m.group.rotation.order = 'YZX';
        m.body.rotation.order = 'ZXY';
        // (behind a wall or a hill it is left out of the eye's draws: render/culling.js)
        occludeeOf(m.group, { kind: 'vehicle', grow: 1.15, min: 1.2, pad: 0.5 });
        this.group.add(m.group);
        this.items.set(c, m);
        m.tick = -1;
      }
      // (a tank, a rocket truck, the SUV or a plain car drawn from its file, FEAT-200: once it is read; main.js reads it before a scene opens)
      // (a plain car not shaped, this.shapes off: its boxes from car, rig/vehicleMeshes.js buildCarMesh)
      const fileOf = isShaped(c) ? CAR_OBJECT : carFileOf(c);
      if (!m && fileOf && !objectFileReady(fileOf)) {
        wantObjectFile(fileOf).catch((e) => console.warn('vehicle file', fileOf, e?.message ?? e));
        live.delete(c);
        continue;
      }
      if (!m) {
        // (the luxury SUV: its own body, of parts: rig/suvMesh.js)
        // (a tank: hull, turret, tracks, rig/tankMesh.js; a rocket truck and its pod, rig/rocketTruckMesh.js)
        m = c.bk ? buildMotorcycleMesh({ ...(c.params ?? {}), kind: c.bk.kind, detail: this.detail }) : c.spec?.dyn === 'multibody' ? buildSuvMesh(c.params ?? {}) : c.spec?.dyn === 'tracked' ? buildTankMesh(c.params ?? {}) : c.rl ? buildRocketTruckMesh(c.params ?? {}) : buildCarMesh(c.params ?? {});
        m.group.rotation.order = 'YZX'; // (R = Ry(yaw) · Rz(pitch) · Rx(roll): sim/carPhysics.js carRot)
        m.body.rotation.order = 'ZXY';
        // (behind a wall or a hill it is left out of the eye's draws: render/culling.js)
        occludeeOf(m.group, { kind: 'vehicle', grow: 1.15, min: 1.2, pad: 0.5 });
        this.group.add(m.group);
        this.items.set(c, m);
        m.tick = -1;
      }
      // (its voxels hidden under it standing: shown again when it goes, drop)
      if (fileStanding && !m.snap) m.snap = this.snaps.get(c);
      // its mirrors (render/carMirrors.js: placed by its body, their glass the view's reflecting surfaces), as sim/carMirrors.js has them
      if (m.mirrors === undefined) m.mirrors = buildMirrors(c, m.body, { reflections: this.reflections ?? null, paint: m.paintMat ?? null });
      poseMirrors(m.mirrors, c);
      m.group.position.set(c.x, c.y, c.z);
      // the ground's slope on the whole; the springs on the body
      m.group.rotation.set(c.rollG ?? 0, c.yaw, c.pitchG ?? 0);
      m.body.rotation.set(c.rollS ?? 0, 0, c.pitchS ?? 0);
      // crushed flat under a tank (sim/tankCrush.js): its roof down to the sills
      m.body.scale.y = 1 - (c.crushed?.flat ?? 0);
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
      // a shaped body: its voxels' state on it (dents where they are gone, the glass broken, the paint burnt)
      if (m.shaped) this.voxelLook(m, c, w);
      // the hail's dents on its paint (sim/hail.js c.dents: render/hailDents.js), on a change only
      if (m.paintMat && Array.isArray(c.dents) && (c.dentVer ?? c.dents.length) !== m.hailDentVer) {
        m.hailDentVer = c.dentVer ?? c.dents.length;
        paintDents((m.dentU ??= wearDents(m.paintMat)), c.dents, { L: m.shape.L, W: m.shape.W });
      }
      if (c.parts || c.wreck || c.glassVer || m.voxVer) {
        const D = c.parts ? dentsOf(c) : { list: [], ver: 0 };
        const ver = D.ver + 1000 * (c.wreck?.ver ?? 0) + 1e6 * (c.glassVer ?? 0) + 1e9 * (m.voxVer ?? 0);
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
      // (a bike has none: its rider thrown over the bars set it 'burst' and a pane was drawn over the bars)
      if (c.windscreen === 'burst' && !m.crazed && !c.bk) m.crazed = crazeWindscreen(m, c);
      if (c.windscreen === 'shattered' && !c.bk) {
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
      // (FEAT-176: a car of the file's joints turns its wheels by them: rig/vehicleMeshes.js pose)
      if (m.pose) m.pose(c);
      // its doors as the sim has them open (FEAT-260: sim/occupants.js setDoor): a shaped body's swung on their
      // hinges (render/carShape.js poseShapedDoors); the plain car's front doors on their file's pivots
      // (FEAT-356: and its wipers as the sim has them, parked or sweeping, the drops off behind them: poseShapedWipers)
      if (m.shaped) (poseShapedDoors(m, c), poseShapedWipers(m, c));
      else if (m.doors?.length && !c.parts) for (const n of m.doors) n.rotation.y = (n.userData.side ?? 0) * PLAIN_DOOR_OPEN * doorOpenness(c, `doorF${n.userData.side < 0 ? 'L' : 'R'}`);
      for (const wl of m.wheels) {
        // (bent or broken in a crash: toed out, cambered: render/crashDamage.js)
        const WH = c.wreck && !c.bk ? wheelHarm(c.wreck, wl) : null;
        if (m.pose) {
          if (WH?.toe) wl.steer.rotation.y += WH.toe;
        } else wl.steer.rotation.y = (wl.front ? c.steer : 0) + (WH?.toe ?? 0);
        if (WH || c.susp) wl.steer.rotation.x = WH?.camber ?? 0; // (the arms' camber over it: poseArms)
        if (!m.pose) wl.spin.rotation.z = -(wl.front ? c.spinF : c.spinR);
        // (a car on the rigid-body core: its chassis dips on its springs braking, loaded, landing,
        // and the wheels drawn on it went into the road with it; each drawn where its tyre meets the
        // ground: up by what its spring is compressed, down by what it hangs, physics/carCore.js gap)
        const CW = c.core?.wheels;
        if (CW && wl.steer && wl.front !== undefined && wl.side !== undefined && !c.upturned) {
          const gap = CW[(wl.front ? 0 : 2) + (wl.side > 0 ? 1 : 0)]?.gap ?? 0;
          wl.y0 ??= wl.steer.position.y;
          wl.steer.position.y = wl.y0 + wheelLift(gap);
        }
      }
      // the SUV's jointed arms (physics/suspension.js): the wheels on their hubs as the arms swing them
      if (c.susp) poseArms(m, c);
      // its own moving parts (a tank's turret, gun and tracks; a rocket truck's pod)
      m.animate?.(c, c.t ?? 0);
      // the rime on its paint (sim/carWinter.js), on what faces the sky
      if (m.paintMat) {
        const U = m.paintMat.userData.rime;
        U.uRime.value = c.winter ? Math.min(1, c.winter.bodyFrost * (1 - 0.8 * Math.min(1, Math.max(0, ((c.engineT ?? -99) - 15) / 30)))) : 0;
        if (camera?.matrixWorldInverse) U.uUpView.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
      }
      // its char (every half second: a shaped body's per vertex, voxelLook)
      const k = Math.floor((c.t ?? 0) * 2);
      // (its lamps lit while its engine runs and their own piece schedule is on: models/pieceLightWorld.js)
      const engineOn = !!c.running && !c.wreck;
      const headLit = engineOn && carLampOn(c, 'head', lampCtx);
      const tailLit = engineOn && carLampOn(c, 'tail', lampCtx);
      const lampsLit = headLit || tailLit;
      if (m.lamps) {
        const H = m.headLamps ?? m.lamps.userData?.head;
        const T = m.tailLamps ?? m.lamps.userData?.tail;
        const IL = m.indicatorLamps ?? m.lamps.userData?.indicatorL;
        const IR = m.indicatorRLamps ?? m.lamps.userData?.indicatorR;
        const FF = m.fogFrontLamps ?? m.lamps.userData?.fogFront;
        const FR = m.fogRearLamps ?? m.lamps.userData?.fogRear;
        const ind = (c.indicator ?? c.indicators ?? c.turnSignal ?? c.turn);
        const leftOn = (ind === 'left' || ind === 'L' || !!c.indicatorLeft || !!c.leftIndicator || !!c.blinkLeft || !!c.indicatorL || ((ind === 'hazard' || ind === 'both' || !!c.hazard || !!c.hazards || !!c.flashers)));
        const rightOn = (ind === 'right' || ind === 'R' || !!c.indicatorRight || !!c.rightIndicator || !!c.blinkRight || !!c.indicatorR || ((ind === 'hazard' || ind === 'both' || !!c.hazard || !!c.hazards || !!c.flashers)));
        const fog = (typeof c.fog === 'boolean') ? c.fog : (c.fog && typeof c.fog === 'object' ? c.fog : null);
        let fogFrontOn, fogRearOn;
        if (fog === true) { fogFrontOn = true; fogRearOn = true; }
        else if (fog === false) { fogFrontOn = false; fogRearOn = false; }
        else { fogFrontOn = !!(fog && fog.front) || !!c.fogFront || !!c.frontFog || !!c.fogLightsFront; fogRearOn = !!(fog && fog.rear) || !!c.fogRear || !!c.rearFog || !!c.fogLightsRear; }
        const fogFrontFinal = fogFrontOn;
        const fogRearFinal = fogRearOn;
        const blink = (Math.floor(((this.world?.time ?? 0)) * 1.6) % 2) === 0;
        if (H && T) {
          H.visible = headLit;
          T.visible = tailLit;
          if (IL) IL.visible = leftOn && blink;
          if (IR) IR.visible = rightOn && blink;
          if (FF) FF.visible = fogFrontFinal;
          if (FR) FR.visible = fogRearFinal;
          m.lamps.visible = headLit || tailLit || (IL?.visible) || (IR?.visible) || (FF?.visible) || (FR?.visible);
        } else m.lamps.visible = lampsLit;
      }
      // (a vehicle standing, no moving body yet: its voxels' char weighed by showShaped, FEAT-304)
      if (m.shaped || !c.body) m.group.visible = true;
      else if (k !== m.tick) {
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
        const own = (m.ownMats ??= new Map());
        m.group.traverse((o) => {
          if (!o.isMesh || !o.material?.color) return;
          // (a library material is shared by every car, render/materials.js: this car's own copy before its colour or lamps
          // change; one copy a car, not a mesh; a clean car with no lamps lit keeps the shared one)
          if (isSharedMaterial(o.material)) {
            const lamp = o.material.emissive && o.material.emissive.getHex() !== 0;
            if (dark > 0.999 && !lamp) return;
            let u = own.get(o.material);
            if (!u) own.set(o.material, (u = o.material.clone()));
            o.material = u;
          }
          o.material.userData.base ??= o.material.color.clone();
          o.material.color.copy(o.material.userData.base).multiplyScalar(dark);
          if (o.material.emissive && o.material.userData.em === undefined) o.material.userData.em = o.material.emissiveIntensity;
          if (o.material.userData.em !== undefined) o.material.emissiveIntensity = lampsLit ? 1.6 : o.material.userData.em * 0.3;
        });
      }
    }
    for (const [c, m] of this.items) if (!live.has(c)) this.drop(c, m);
    this.cabs(dt, camera);
  }

  /** A car's mesh gone (its voxels drawn again: a never-moved car's unhidden here). */
  drop(c, m) {
    this.group.remove(m.group);
    if (m.plume) {
      this.group.remove(m.plume.group);
      m.plume.dispose();
    }
    if (m.snap && !c.body) {
      hideCells(this.world, c, m.snap, false);
      // (shown again: weighed afresh by showShaped, so a body built again at another tier, setQuality,
      // hides them again; it kept show true and left the voxels drawn round the shaped body: the
      // parked car in a dark-blue box of its own voxels, frosted at its edges, winterPass)
      m.snap.show = null;
    }
    disposeMirrors(m.mirrors);
    m.dispose();
    this.items.delete(c);
  }

  /**
   * Is a plain car's shaped body drawn now? On the move or with a moving body: when its voxels
   * are hidden (sim/cars.js restamp: w.carShapes hides them standing too, unless it burns or most
   * of it is gone). Never moved (no body yet): unless one of its voxels burns or most are gone;
   * its voxels hidden here (F_HIDDEN, its owner's cells), shown again when it is not.
   */
  showShaped(w, c) {
    if (c.body) return !!c.body.hidden && bodyLeft(c.body) > SHAPE_LEFT;
    if (c.carried) return !c.burning;
    if (!w?.mat || c.owner == null || c.owner < 0) return false;
    let m = this.items.get(c);
    if (!m?.snap && !this.snaps.has(c)) {
      // (every never-moved car's cells in one pass over the solids: a yard of them at once)
      if (this.ownersOf?.w !== w) {
        if (w.listDirty) w.rebuildLists();
        const want = new Map((w.cars ?? []).filter((q) => !q.body && q.owner >= 0).map((q) => [q.owner, []]));
        for (let k = 0; k < w.solidCount; k++) want.get(w.owner[w.solids[k]])?.push(w.solids[k]);
        this.ownersOf = { w, want };
      }
      this.snaps.set(c, voxelSnap(w, c, this.ownersOf.want.get(c.owner) ?? ownerCells(w, c.owner)));
    }
    const snap = m?.snap ?? this.snaps.get(c);
    // (checked every half second)
    const k = Math.floor((w.time ?? 0) * 2);
    if (snap.k !== k || snap.show == null) {
      snap.k = k;
      let alive = 0, burning = false;
      for (const i of snap.cells)
        if (w.mat[i] && w.owner[i] === c.owner) {
          alive++;
          if (w.flags[i] & F_BURNING) burning = true;
        }
      const show = !burning && alive > snap.cells.length * SHAPE_LEFT && snap.cells.length > 0;
      if (show !== snap.show) hideCells(w, c, snap, show);
      snap.show = show;
    }
    return snap.show;
  }

  /**
   * A shaped body's look from its voxels (every half second, laid on when it changed): where they
   * are gone the body dented in (and its glass gone where its glass voxels are), its paint burnt
   * as they char (per vertex: the nearest voxel's char).
   */
  voxelLook(m, c, w) {
    const k = Math.floor((w?.time ?? c.t ?? 0) * 2);
    if (k === m.vtick) return;
    m.vtick = k;
    if (!m.snap || m.snap.bodied !== !!c.body) m.snap = c.body ? bodySnap(w, c) : this.snaps.get(c) ?? voxelSnap(w, c);
    const S = m.snap;
    if (!S.n) return;
    const st = snapState(w, c, S);
    // the paint's char, per vertex
    const P = m.paint;
    if (!P.userData.near) P.userData.near = nearestOf(S, P.userData.rest, m.shape);
    let dch = 0;
    for (let i = 0; i < S.n; i++) dch += Math.abs(st.char[i] - (S.charSeen?.[i] ?? 0));
    if (dch > 0.02 * S.n || !S.charSeen) {
      S.charSeen = st.char.slice();
      const col = P.geometry.attributes.color, base = P.userData.base, near = P.userData.near;
      for (let v = 0; v < col.count; v++) {
        const j = near[v];
        const ch = j >= 0 ? Math.max(st.char[j], st.gone[j] ? 0.55 : 0) : 0;
        const f = 1 - 0.9 * ch;
        // (burnt: the paint blistered off to dark grey-brown steel; trim as dark)
        col.setXYZ(v, base[v * 3] * f + 0.05 * ch, base[v * 3 + 1] * f + 0.04 * ch, base[v * 3 + 2] * f + 0.035 * ch);
      }
      col.needsUpdate = true;
    }
    // what is gone: dents, broken glass
    if (st.goneN !== m.goneN) {
      m.goneN = st.goneN;
      m.voxVer = (m.voxVer ?? 0) + 1;
      const h = w?.h ?? 0.1;
      const dents = [];
      const { L, W, H } = { L: m.shape.L, W: m.shape.W, H: m.shape.H };
      for (let i = 0; i < S.n; i++) {
        if (!st.gone[i] || S.glass[i]) continue;
        const x = S.l[i * 3], y = S.l[i * 3 + 1], z = S.l[i * 3 + 2];
        // (pushed in along the face it is nearest: the side, the roof, the nose or tail)
        const ax = Math.abs(x) / (L / 2), ay = y / H, az = Math.abs(z) / (W / 2);
        const n = az >= ax && az >= ay ? [0, 0, -Math.sign(z)] : ay >= ax ? [0, -1, 0] : [-Math.sign(x), 0, 0];
        dents.push({ at: [x, y, z], r: 1.9 * h, depth: 0.5 * h, n });
      }
      // (at most ~160 of them: every so many)
      const every = Math.ceil(dents.length / 160);
      m.voxDents = every > 1 ? dents.filter((_, i) => i % every === 0).map((d) => ({ ...d, r: d.r * Math.sqrt(every), depth: d.depth })) : dents;
      m.glassGone = S.glass.some((g, i) => g && st.gone[i]) ? st.gone.slice() : null;
    }
  }

  /**
   * A crashed car's mesh as its damage has it (on a change only): crushed and dented, what came off
   * hidden, the burst side windows' glass gone (render/crashDamage.js).
   */
  damageLook(m, c, D) {
    const dims = dimsOf(c);
    const SW = Object.keys(c.sideWindows ?? {});
    if (m.shaped) {
      // its glass: the burst side windows' and where its glass voxels are gone (each triangle: its nearest glass voxel's)
      const boxes = SW.map((k) => sideWindowOf(c, k));
      const S = m.snap, gone = m.glassGone;
      const G = windscreenOf(c);
      // (the rear window burst, sim/crashGlass.js burstRearWindow: its pane, behind its top line)
      const RW = c.rearWindow ? carShapeOf(c).rear : null;
      cutGlass(m, (p) => {
        if (RW && p.x < RW.top[0] + 0.04 && p.x > RW.foot[0] - 0.1 && p.y > RW.foot[1] - 0.06) return true;
        if (boxes.length) {
          const xw = G.foot[0] + ((G.top[0] - G.foot[0]) * (p.y - G.foot[1])) / (G.top[1] - G.foot[1]);
          if (p.x < xw - 0.06 && boxes.some((P) => p.x > P.x0 - 0.04 && p.x < P.x1 + 0.04 && p.y > P.y0 - 0.06 && p.y < P.y1 + 0.08 && Math.sign(p.z) === Math.sign(P.z) && Math.abs(p.z) > Math.abs(P.z) - 0.35)) return true;
        }
        if (!gone || !S) return false;
        let best = 1e9, bi = -1;
        for (let i = 0; i < S.n; i++) {
          if (!S.glass[i]) continue;
          const d = (S.l[i * 3] - p.x) ** 2 + (S.l[i * 3 + 1] - p.y) ** 2 + (S.l[i * 3 + 2] - p.z) ** 2;
          if (d < best) (best = d), (bi = i);
        }
        return bi >= 0 && !!gone[bi];
      });
    } else if (SW.length && m.sideCut !== SW.join()) {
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
    deformBody(m.body, { hits: c.wreck?.hits ?? [], dents: m.voxDents?.length ? [...D.list, ...m.voxDents] : D.list, dims });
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
      // (crushed flat under a tank: down with the roof, and gone into the dash once it is folded in;
      // left at its height it hung in the air over the flattened body)
      const flat = c.crushed?.flat ?? 0;
      sw.root.scale.y = 1 - flat;
      sw.root.visible = flat < 0.35;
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
          // (dressed as he is, or as the scene casts him: render/people.js; a soldier's kit only on a soldier,
          // not on the winter morning's driver)
          dressFigure(fig, m, w);
          this.group.add(fig.group);
          cullFigure(fig.group); // (his parts by their bones: render/culling.js)
          it = { fig, c, who: m, key, lod: {}, dt: 0 };
          this.figures.set(key, it);
        }
        it.seen = true;
        it.c = c;
        // (his level and how often he is posed, as everyone's: render/people.js; a rider every frame within
        // the figures' reach, his hands on the grips)
        const d = camera ? it.fig.group.getWorldPosition(_figP).distanceTo(camera.getWorldPosition ? camera.getWorldPosition(_camP) : camera.position) : 0;
        const lv = people.ask('cars', m, d, { crowd: false, state: it.lod });
        it.fig.autoDetail = false;
        it.fig.setDetail?.(lv === LEVEL.DETAIL);
        it.dt += dt;
        if (!it.posed || (c.bk && lv < LEVEL.CROWD && d < 40) || people.due(it.lod, d)) {
          this.pose(it.fig, c, s, it.dt);
          it.dt = 0;
          it.posed = true;
        } else this.place(it.fig, c, s);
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

  /** Between his posings (render/people.js every): only where his seat is now, turned with the car. */
  place(fig, c, s) {
    const g = fig.group;
    if (c.bk) {
      g.position.set(...bikeToWorld(c, [s.at[0], s.at[1] - SEAT_DROP, s.at[2]]));
      g.quaternion.setFromEuler(_e.set(c.rollG ?? c.roll ?? 0, c.yaw, (c.pitchG ?? 0) + (c.bk.fallen ? 0 : c.pitchS ?? 0), 'YZX')).multiply(_q.setFromAxisAngle(_Y, Math.PI / 2));
      return;
    }
    g.position.set(...this.seatRoot(c, s));
    g.quaternion.setFromEuler(_e.set(c.roll ?? 0, c.yaw, c.pitch ?? 0, 'YZX')).multiply(_q.setFromAxisAngle(_Y, Math.PI / 2));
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
      // his hips on the saddle, his hands on the grips, his feet on the pegs or pedals (render/riderIK.js)
      fig.group.updateMatrixWorld(true);
      fig.setIKPose(riderIK(fig, c, s, { anim, phase: A.phase }, dt));
      fig.update(dt);
      return;
    }
    fig.setIKPose(null);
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
  if (c.spec?.dyn === 'multibody' || m.shaped) {
    // (the SUV's lines; a shaped body's raked windscreen: sim/carShape.js)
    const G = windscreenOf(c);
    foot = G.foot.slice();
    top = G.top.slice();
    hf = G.hf;
    ht = G.ht;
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
  const pane = new THREE.Mesh(geo, matUnique('glass', { map: crazedTexture(), color: 0xffffff, opacity: 1, rough: 0.6, side: THREE.DoubleSide, rain: 0 }));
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
