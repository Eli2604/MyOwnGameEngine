/**
 * The rig's vehicles as meshes with moving parts. The car is drawn from its library object (FEAT-200: vehicles/road/plain-car,
 * the boxes and wheels of its simulation model, library/models/car.json, sized by its rig file car.rig.json), the jet is render/jetMesh.js
 * (the one that flies, from its 📦 object's file: its flaps are the file's pieces on its hinges), the boat (the motor launch) is
 * its library object too (ships/boats/motor-launch, by its rig file boats.rig.json motorBoat): the island's rowing-boat size
 * with a small cabin and an outboard. Frame: front +x, left -z, up +y.
 * Each returns { group, ..., dispose() } (dispose frees its geometries and materials).
 */
import * as THREE from 'three';
import { wearRain } from '../render/glassRain.js';
import { modelDef } from '../files/modelFiles.js';
import { buildJetMesh } from '../render/jetMesh.js';
import { RigPointLight } from '../render/lightRig.js';
import { mat, matUnique } from '../render/materials.js';
import { drawsFrom, objectModel, pieceDebris } from '../render/objectFiles.js';
import { powertrainOf, tankLiters } from '../sim/carPhysics.js';
import { rigOf, compileJoints, jointsPose } from './rigFiles.js';

/** Frees every geometry and material under `o` (but those in keep: a library object's, every copy's). */
export function disposeTree(o, keep = null) {
  const mats = new Set();
  o.traverse((m) => {
    if (m.geometry && !keep?.has(m.geometry)) m.geometry.dispose();
    for (const x of [m.material].flat()) if (x && !keep?.has(x)) mats.add(x);
  });
  for (const m of mats) {
    m.map?.dispose();
    m.dispose();
  }
}

const shadow = (m) => ((m.castShadow = m.receiveShadow = true), m);

/* ---------------------------------------------------------------- the car */
/** The plain car's rig (public/examples/rigs/car.rig.json): its object, its sizes, joints, paint, glass and seats. */
const CAR_RIG = rigOf('car');
export const CAR_OBJECT = CAR_RIG.object;
drawsFrom(CAR_OBJECT);

/**
 * The plain car (and the jeep, the truck, the cart: library/models/car.json at its size) drawn from its library object
 * (FEAT-200: public/library/objects/vehicles/road/plain-car, made at 4.2 × 1.8 × 1.45 m), sized by its rig (car.rig.json
 * sizes): its body's pieces stretched to the car's length and width, its glasshouse and roof also to its height above
 * the belt line; its doors' hinges and wheels placed along it, kept at its sides; the wheels and the roof gun their own
 * size. Its paint and glass its own (render/cars.js darkens the paint as it chars, cracks the glass); the doors a shade
 * darker; the seats in its upholstery; the roof gun, the fuel tank and the electric pack drawn as its parameters say.
 * The doors' pivots and the wheels' (a spin group in a steer group) are the file's. Throws when the file is not read
 * yet (main.js reads it before a scene opens: render/objectFiles.js drawsFrom).
 */
export function buildCarMesh(params = {}) {
  // (its parameters' defaults: the car's model file, public/library/models/car.json)
  const p = Object.fromEntries(Object.entries(modelDef('car')?.params ?? {}).map(([k, s]) => [k, params[k] ?? s.value]));
  const model = objectModel(CAR_OBJECT);
  if (!model) throw new Error(`buildCarMesh: ${CAR_OBJECT}'s files are not read yet (render/objectFiles.js loadObjectFiles)`);
  const R = CAR_RIG, S = R.sizes, M0 = S.made;
  const L = p.length, W = p.width, H = p.height;
  const sx = L / M0.length, sz = W / M0.width, sy = (H - S.belt) / (M0.height - S.belt);
  const group = new THREE.Group();
  const body = new THREE.Group(); // (sways on its springs; the wheels stay)
  group.add(body);
  body.add(model.group);
  // (the file's geometries are every copy's, its looks the library's: kept when this one is freed)
  const keep = new Set(model.materials);
  model.group.traverse((m) => m.isMesh && keep.add(m.geometry));
  // its own paint, glass and seats
  const paint = matUnique(R.paint.kind, { ...R.paint.draw, color: p.bodyColor });
  const doorMat = paint.clone();
  doorMat.color.multiplyScalar(R.paint.doors);
  const glassMat = wearRain(matUnique(R.glass.kind, R.glass.draw));
  const seatMat = mat(R.upholstery.kind, { ...R.upholstery.draw, color: p.upholstery });
  const glass = [];
  for (const [name, g] of model.pieces)
    g.traverse((m) => {
      if (!m.isMesh) return;
      if (R.glass.pieces.includes(name)) (m.material = glassMat), (m.castShadow = false), glass.push(m);
      else if (R.upholstery.pieces.includes(name)) m.material = seatMat;
      else if (m.material.userData?.matSrc?.kind === R.paint.kind) m.material = S.doors.includes(name) ? doorMat : paint;
      // (a crash folds its shell: render/crashDamage.js divides its triangles first)
      if (S.dent.includes(name)) m.userData.splitToDent = R.glass.pieces.includes(name) ? 'all' : 'zone';
    });
  // its size: each piece stretched about the file's origin (or its pivot); the cabin also up from the belt
  const own = new Set(S.own);
  for (const [name, g] of model.pieces) {
    if (own.has(name)) continue;
    const at = g.parent === model.group ? [0, 0, 0] : g.parent.userData.at;
    const s = S.doors.includes(name) ? [sx, 1, 1] : S.cabin.includes(name) ? [sx, sy, sz] : [sx, 1, sz];
    const o = S.cabin.includes(name) ? [0, S.belt * (1 - sy), 0] : [0, 0, 0];
    g.scale.set(...s);
    g.position.set(o[0] - s[0] * at[0], o[1] - s[1] * at[1], o[2] - s[2] * at[2]);
  }
  // the pivots along it (at the sides: kept there), the wheels on the ground, not on the springs
  const place = (n, J) => {
    const a = n.userData.at;
    n.position.set(a[0] * sx, a[1], a[2] + (J.edge ? Math.sign(a[2]) * (W - M0.width) / 2 : 0));
  };
  const doors = [];
  const wheels = [];
  for (const [name, J] of Object.entries(R.joints)) {
    const n = model.nodes.get(name);
    if (!n || J.parent !== 'body') continue;
    place(n, J);
    if (J.wheel) {
      group.add(n);
      const spin = model.nodes.get(J.wheel);
      // (a front wheel: the one its spin joint drives by the front axle's roll)
      wheels.push({ steer: n, spin, front: R.joints[J.wheel]?.drive === 'spinF', side: Math.sign(n.userData.at[2]), r: n.userData.at[1], x: n.position.x });
    } else {
      n.userData.side = J.side;
      doors.push(n);
    }
  }
  // the roof gun at its place along the roof, on top of it
  for (const name of S.gun.pieces) model.pieces.get(name)?.position.set(S.gun.ofLength * (L - M0.length), H - M0.height, 0);
  // what its parameters show
  const shows = (Q) => (Q.param ? (Q.is != null ? p[Q.param] === Q.is : p[Q.param] !== Q.not) : Q.fuel ? tankLiters(p) > 0 : Q.powertrain ? powertrainOf(p) === Q.powertrain : true);
  for (const [name, Q] of Object.entries(R.show)) if (model.pieces.has(name)) model.pieces.get(name).visible = shows(Q);
  // (FEAT-176: the wheels' steer and spin driven by the file's joints from the car's state: steer, steerRear, spinF, spinR)
  const joints = compileJoints(R.joints, Object.fromEntries(model.nodes));
  return {
    group, body, paint, doors, wheels, glass, model, joints,
    pose: (state) => jointsPose(joints, state),
    dims: [L, H, W],
    params: p,
    dispose: () => disposeTree(group, keep),
  };
}

/** What a crash tore off a plain car (world.carParts: a part's record, its id), drawn from its pieces at the car's size; null: none of its pieces. */
export function carDebris(rec) {
  const names = CAR_RIG.debris?.[rec.id];
  if (!names) return null;
  const M0 = CAR_RIG.sizes.made, P = rec.car?.params ?? {};
  return pieceDebris(CAR_OBJECT, names, { scale: [(P.length ?? M0.length) / M0.length, 1, (P.width ?? M0.width) / M0.width] });
}

/* ---------------------------------------------------------------- the jet */
export function buildJet(params = {}) {
  const j = buildJetMesh(params.color ?? '#7a8590', params.rockets ?? 4);
  // the afterburner's light (a stand-in: the light rig lights it, in the world and on the editor's stage), where the rig file has it
  const glow = new RigPointLight(0xff9a40, 0, 14, 2);
  glow.position.set(...(j.anchors.glow ?? [-8.2, 1.55, 0]));
  j.group.add(glow);
  // (its flaps: the file's pieces on their hinges, j.flaps)
  return { ...j, glow, dims: [17.4, 4.5, 11.2], dispose: () => (j.dispose(), disposeTree(j.group)) };
}

/* ---------------------------------------------------------------- the boat */
/** The motor launch's rig (public/examples/rigs/boats.rig.json motorBoat): its object, its paint and glass, its joints. */
const BOAT_RIG = rigOf('boats', 'motorBoat');
export const BOAT_OBJECT = BOAT_RIG.object;
drawsFrom(BOAT_OBJECT);

/**
 * The Rig's motor launch drawn from its library object (FEAT-200, WP-E: ships/boats/motor-launch, made by
 * git e0001b44:scripts/makeMotorLaunchFile.mjs from the code that built it here): the island's rowing-boat size with a small cabin and
 * an outboard; its hull's paint its own (params.color), its glass its own (wet in the rain: render/glassRain.js); the
 * outboard and its propeller on the file's pivots, driven by the rig file's joints (FEAT-176). Throws when the file is not
 * read yet (main.js reads it before a scene opens: render/objectFiles.js drawsFrom).
 */
export function buildBoatMesh(params = {}) {
  const model = objectModel(BOAT_OBJECT);
  if (!model) throw new Error(`buildBoatMesh: ${BOAT_OBJECT}'s files are not read yet (render/objectFiles.js loadObjectFiles)`);
  const R = BOAT_RIG;
  const group = new THREE.Group(); // (heave, pitch and roll on the waves)
  group.add(model.group);
  // (the file's geometries are every copy's, its looks the library's: kept when this one is freed)
  const keep = new Set(model.materials);
  model.group.traverse((m) => m.isMesh && keep.add(m.geometry));
  const hullMat = matUnique(R.paint.kind, { ...R.paint.draw, color: params.color ?? R.paint.draw.color });
  const glassMat = wearRain(matUnique(R.glass.kind, R.glass.draw));
  for (const name of R.paint.pieces) for (const m of model.meshesOf(name)) m.material = hullMat;
  for (const name of R.glass.pieces) for (const m of model.meshesOf(name)) (m.material = glassMat), (m.castShadow = false);
  const hull = model.pieces.get(R.paint.pieces[0]);
  const glass = model.pieces.get(R.glass.pieces[0]);
  const cabin = model.pieces.get('Cabin');
  const motor = model.nodes.get('motor');
  const prop = model.nodes.get('prop');
  const joints = compileJoints(R.joints, { motor, prop });
  return { group, model, hull, hullMat, cabin, glass, motor, prop, joints, pose: (state) => jointsPose(joints, state), dims: [4.8, 1.4, 1.84], dispose: () => disposeTree(group, keep) };
}

/* ---------------------------------------------------------------- the sea (for the boat) */
/** A patch of sea, its waves moved on the CPU (heights also asked for by the boat: heightAt). */
export class Sea {
  constructor(size = 90, seg = 72) {
    this.geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshStandardMaterial({ color: 0x1f5a7a, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.92 });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.receiveShadow = true;
    this.base = this.geo.attributes.position.array.slice();
    this.amp = 0.08;
    this.t = 0;
  }
  /** The height of the sea at (x, z) (world metres). */
  heightAt(x, z, t = this.t) {
    const A = this.amp;
    return A * (0.55 * Math.sin(x * 0.42 + t * 1.3) + 0.3 * Math.sin(z * 0.61 - t * 1.7 + x * 0.2) + 0.15 * Math.sin((x + z) * 1.3 + t * 2.6));
  }
  update(dt, amp) {
    this.t += dt;
    this.amp += (amp - this.amp) * Math.min(1, dt * 0.8);
    const a = this.geo.attributes.position.array;
    const b = this.base;
    for (let i = 0; i < a.length; i += 3) a[i + 1] = this.heightAt(b[i], b[i + 2]);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
