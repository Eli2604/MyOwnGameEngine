import * as THREE from 'three';
import { textTexture, panel } from './railKit.js';
import { TRAIN, carOf, trainColliders, carDoors } from '../rail/trainData.js';
import { RigPointLight } from './lightRig.js';
import { drawsFrom, objectModel, objectFileReady, loadObjectFiles } from './objectFiles.js';
import { mergeByMaterial } from './mergeStatic.js';

/**
 * The Port city railway's electric multiple unit, drawn from its files (FEAT-200, PLAN3 GX; src/rail/trainData.js
 * gives its numbers; src/rail/train.js gives this with them):
 *
 *   buildTrain(cars = 3, { doors, destination }) -> {
 *     group,                        a THREE.Group: one child group per car (car k's: cars[k].group)
 *     cars: [{ k, group, x, cab, doors: [{ id, side, i, leaves, open }], light, shut, parts }],
 *     colliders: trainColliders(cars) (per car: its walk boxes and seats, src/rail/trainData.js),
 *     setDoors(side, k),            'left' | 'right' | 'both' | 'none', k open 0..1 (the leaves slide)
 *     setLights(on),                headlights, the saloon's lights
 *   }
 *   null: its files not read yet (asked for; trainFiles() → the promise of them)
 *
 * Each car's group is in the car's own frame (its middle at the origin, x towards the head, y up
 * from the rails' top, +z its right side): put it at the car's pose on the track (trainData.js
 * carPose). Laid out as a train (each car at its x in the train's frame) until moved.
 *
 * A car is put together from the library's parts (FEAT-200), public/library/objects/<id>/: the body (vehicles/rail/train-car-body:
 * the white body with its dark window band and blue stripe, the doorways cut out, the curved roof, two bogies and the
 * equipment cases between them; inside the floor, lining, seats in bays of four, the vestibules' poles and screens;
 * its pieces Gangway A and B, its ends to the next car (+x, −x), Roof units, its air-conditioning units, Motors, the
 * traction motors of a powered car's bogies, and Doors shut), a cab (vehicles/rail/train-cab: the windscreen, its lights lit,
 * the coupler and the plough, the cab's side windows, the driver's desk and the partition; at +x, turned round at the
 * back, in place of that gangway) and the pantograph (vehicles/rail/train-pantograph, with its car's own roof units).
 * TRAIN_LAYOUT says which a car takes (trainData.js carOf: its cabs, its pantograph; its motors where it is powered).
 * Its materials are the railway's textured ones (render/pbr.js), kept in the files as their regions' looks; the pieces
 * named '… inside' throw no shadow. A car's parts are merged per material once placed (a draw a material, as the
 * builder drew it). Its doors shut are the body's piece; open, each leaf is vehicles/rail/train-door (a leaf in its own
 * frame: its closing edge at x = 0; mirrored for the other leaf and the other side), drawn only while a door of the car
 * is open. Not in the files: the destination display (its text the train's) and the saloon's lamp.
 */

const L = TRAIN.length / 2;
const HW = TRAIN.width / 2;
const F = TRAIN.floor;
const C = TRAIN.ceiling;
const DW = TRAIN.door.width / 2;

/** The train's parts. */
export const TRAIN_OBJECTS = { body: 'vehicles/rail/train-car-body', cab: 'vehicles/rail/train-cab', pantograph: 'vehicles/rail/train-pantograph', door: 'vehicles/rail/train-door' };
drawsFrom(...Object.values(TRAIN_OBJECTS));

/** What car k of n takes: its cabs ('front' at +x, 'back' at −x, 'both'), the pantograph, its motors (the head car's and the pantograph's are powered). */
export function carLayout(k, n) {
  const car = carOf(k, n);
  return { cab: car.cab, pantograph: car.pantograph, motors: k === 0 || car.pantograph };
}
/** A train's layout, car by car (carLayout). */
export const trainLayout = (n) => Array.from({ length: n }, (_, k) => carLayout(k, n));

/** The train's files read. */
export const trainFiles = () => loadObjectFiles(Object.values(TRAIN_OBJECTS));

/** Its shadows as the railway draws them: the glass throws none and takes none (drawn after the rest); inside, none thrown. */
function shadowsOf(M) {
  for (const [name, p] of M.pieces) {
    p.traverse((m) => {
      if (!m.isMesh) return;
      if (/ inside$/.test(name)) m.castShadow = false;
      if (m.material?.transparent) {
        m.castShadow = m.receiveShadow = false;
        m.renderOrder = 2;
      }
    });
  }
}

function buildCar(car, lay, o) {
  const g = new THREE.Group();
  g.name = `car${car.k}`;
  const front = lay.cab === 'front' || lay.cab === 'both', back = lay.cab === 'back' || lay.cab === 'both';
  const B = objectModel(TRAIN_OBJECTS.body);
  const show = { 'Gangway A': !front, 'Gangway A inside': !front, 'Gangway B': !back, 'Gangway B inside': !back, 'Roof units': !lay.pantograph, Motors: !!lay.motors };
  for (const [name, on] of Object.entries(show)) {
    const p = B.pieces.get(name);
    if (p) p.visible = on;
  }
  shadowsOf(B);
  g.add(B.group);
  const parts = [B];
  for (const [on, turn] of [[front, 0], [back, Math.PI]]) {
    if (!on) continue;
    const Cb = objectModel(TRAIN_OBJECTS.cab);
    Cb.group.rotation.y = turn;
    shadowsOf(Cb);
    g.add(Cb.group);
    parts.push(Cb);
  }
  if (lay.pantograph) {
    const P = objectModel(TRAIN_OBJECTS.pantograph);
    shadowsOf(P);
    g.add(P.group);
    parts.push(P);
  }
  const shut = B.pieces.get('Doors shut') ?? new THREE.Group();
  // (its parts merged per material: a draw a material for the car; the doors shut kept, to hide)
  mergeByMaterial(g, new Set([shut]));
  for (const p of [...g.children]) if (!p.isMesh && !hasMesh(p)) g.remove(p);
  // the doors: their leaves (each a copy of the leaf, mirrored to its side and the way it opens, to slide)
  const doors = [];
  for (const d of carDoors()) {
    const s = d.side === 'left' ? -1 : 1;
    const leaves = [-1, 1].map((k) => {
      const M = objectModel(TRAIN_OBJECTS.door);
      shadowsOf(M);
      const lg = M.group;
      lg.name = 'leaf';
      lg.scale.set(k, 1, s);
      lg.position.set(d.x, F, s * (HW - 0.03));
      lg.userData.closed = d.x;
      lg.userData.dir = k;
      lg.userData.out = s;
      g.add(lg);
      return lg;
    });
    doors.push({ id: d.id, side: d.side, i: Number(d.id.slice(-1)), leaves, open: 0 });
  }
  // the saloon's light (a lamp of its own: the cars are lit inside)
  const light = new RigPointLight(0xfff1dc, 2.2, 14, 1.6);
  light.position.set(0, C - 0.15, 0);
  light.castShadow = false;
  g.add(light);
  // the destination display of a cab
  for (const e of [...(front ? [1] : []), ...(back ? [-1] : [])]) {
    const tex = textTexture(o.destination ?? 'Eastgate', { w: 512, h: 96, bg: '#050505', fg: '#ffb22e', font: 'bold 64px Arial, Helvetica, sans-serif' });
    if (tex) g.add(panel(tex, 1.2, 0.22, e * (L + 0.005), 3.16, 0, e > 0 ? Math.PI / 2 : -Math.PI / 2, { emissive: 1.4 }));
  }
  return { group: g, doors, light, shut, parts };
}

/** Whether a node holds a mesh still drawn. */
function hasMesh(n) {
  let any = false;
  n.traverse((m) => m.isMesh && (any = true));
  return any;
}

/**
 * The train: cars (a number, 2–4), its doors open or closed, its destination. Each car's group in
 * its own frame, laid out along the train's −x from its head at 0. null: its files not read yet.
 */
export function buildTrain(cars = TRAIN.cars, o = {}) {
  const n = typeof cars === 'number' ? cars : cars.length;
  if (!Object.values(TRAIN_OBJECTS).every(objectFileReady)) {
    trainFiles();
    return null;
  }
  const group = new THREE.Group();
  group.name = 'train';
  const list = [];
  for (let k = 0; k < n; k++) {
    const car = carOf(k, n);
    const built = buildCar(car, carLayout(k, n), o);
    built.group.position.x = car.x;
    group.add(built.group);
    list.push({ k, x: car.x, cab: car.cab, group: built.group, doors: built.doors, light: built.light, shut: built.shut, parts: built.parts });
  }
  const T = {
    group,
    cars: list,
    colliders: trainColliders(n),
    setDoors(side = 'none', k = 1) {
      for (const c of list) {
        let open = false;
        for (const d of c.doors) {
          const on = side === 'both' || side === d.side ? k : 0;
          d.open = on;
          for (const lf of d.leaves) {
            // (plug doors: out a little first, then along the side)
            lf.position.x = lf.userData.closed + lf.userData.dir * Math.max(0, on * 1.15 - 0.15) * DW * 1.02;
            lf.position.z = lf.userData.out * (HW - 0.03 + Math.min(1, on * 6) * 0.06);
          }
          open ||= on > 0;
        }
        // (all shut: the merged leaves; else each leaf, sliding)
        c.shut.visible = !open;
        for (const d of c.doors) for (const lf of d.leaves) lf.visible = open;
      }
    },
    setLights(on) {
      for (const c of list) c.light.visible = !!on;
    },
  };
  T.setDoors(o.doors ?? 'none', 1);
  return T;
}
