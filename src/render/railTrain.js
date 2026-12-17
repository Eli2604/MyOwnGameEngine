import * as THREE from 'three';
import { textTexture, panel } from './railKit.js';
import { TRAIN, carOf, trainColliders, carDoors } from '../rail/trainData.js';
import { RigPointLight } from './lightRig.js';
import { drawsFrom, objectModel, objectFileReady, loadObjectFiles } from './objectFiles.js';

/**
 * The Port city railway's electric multiple unit, drawn from its files (FEAT-200, PLAN3 GX; src/rail/trainData.js
 * gives its numbers; src/rail/train.js gives this with them):
 *
 *   buildTrain(cars = 3, { doors, destination }) -> {
 *     group,                        a THREE.Group: one child group per car (car k's: cars[k].group)
 *     cars: [{ k, group, x, cab, doors: [{ id, side, i, leaves, open }], light, shut, model }],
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
 * A car is the library object of its place in the train (TRAIN_CAR_OBJECTS: a cab at its front or back or both,
 * the pantograph on its roof, its bogies powered or not), public/library/objects/<id>/: the white body with its dark
 * window band and blue stripe, the doorways cut out, the curved roof with its air-conditioning units, two bogies and
 * the equipment cases between them, the cab (its windscreen, its lights lit, the coupler, the plough) or the
 * gangway, and inside (piece 'Inside': it throws no shadow; the body does) the floor, lining, seats in bays of
 * four, the vestibules' poles and screens, the cab's desk and the partition. Its materials are the railway's
 * textured ones (render/pbr.js), kept in the file as its regions' looks. Its doors shut are its piece 'Doors shut'
 * (one draw a material for all its leaves); open, each leaf is example-train-door (a leaf in its own frame: its
 * closing edge at x = 0; mirrored for the other leaf and the other side), drawn only while a door of the car is
 * open. Not in the file: the destination display (its text the train's) and the saloon's lamp.
 */

const L = TRAIN.length / 2;
const HW = TRAIN.width / 2;
const F = TRAIN.floor;
const C = TRAIN.ceiling;
const DW = TRAIN.door.width / 2;

/** The car's object by its place in the train (trainData.js carOf): its cabs, its pantograph. */
export const TRAIN_CAR_OBJECTS = {
  both: 'example-train-car',
  front: 'example-train-car-front',
  middle: 'example-train-car-middle',
  pantograph: 'example-train-car-pantograph',
  back: 'example-train-car-back',
  backPantograph: 'example-train-car-back-pantograph',
};
export const TRAIN_DOOR_OBJECT = 'example-train-door';
drawsFrom(...Object.values(TRAIN_CAR_OBJECTS), TRAIN_DOOR_OBJECT);

/** The object of a car (trainData.js carOf). */
export function trainCarObject(car) {
  if (car.cab === 'both') return TRAIN_CAR_OBJECTS.both;
  if (car.cab === 'front') return TRAIN_CAR_OBJECTS.front;
  if (car.cab === 'back') return car.pantograph ? TRAIN_CAR_OBJECTS.backPantograph : TRAIN_CAR_OBJECTS.back;
  return car.pantograph ? TRAIN_CAR_OBJECTS.pantograph : TRAIN_CAR_OBJECTS.middle;
}

/** The train's files read (every car's and the door's). */
export const trainFiles = () => loadObjectFiles([...Object.values(TRAIN_CAR_OBJECTS), TRAIN_DOOR_OBJECT]);

/** Its shadows as the railway draws them: the glass throws none and takes none (drawn after the rest); inside, none thrown. */
function shadowsOf(group, inside = null) {
  group.traverse((m) => {
    if (m.isMesh && m.material?.transparent) {
      m.castShadow = m.receiveShadow = false;
      m.renderOrder = 2;
    }
  });
  inside?.traverse((m) => m.isMesh && (m.castShadow = false));
}

function buildCar(car, o) {
  const M = objectModel(trainCarObject(car));
  if (!M) return null;
  const g = M.group;
  g.name = `car${car.k}`;
  shadowsOf(g, M.pieces.get('Inside'));
  const shut = M.pieces.get('Doors shut') ?? new THREE.Group();
  // the doors: their leaves (each a copy of the leaf, mirrored to its side and the way it opens, to slide)
  const doors = [];
  for (const d of carDoors()) {
    const s = d.side === 'left' ? -1 : 1;
    const leaves = [-1, 1].map((k) => {
      const lg = objectModel(TRAIN_DOOR_OBJECT).group;
      lg.name = 'leaf';
      shadowsOf(lg);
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
  const ends = [];
  if (car.cab === 'front' || car.cab === 'both') ends.push(1);
  if (car.cab === 'back' || car.cab === 'both') ends.push(-1);
  for (const e of ends) {
    const tex = textTexture(o.destination ?? 'Eastgate', { w: 512, h: 96, bg: '#050505', fg: '#ffb22e', font: 'bold 64px Arial, Helvetica, sans-serif' });
    if (tex) g.add(panel(tex, 1.2, 0.22, e * (L + 0.005), 3.16, 0, e > 0 ? Math.PI / 2 : -Math.PI / 2, { emissive: 1.4 }));
  }
  return { group: g, doors, light, shut, model: M };
}

/**
 * The train: cars (a number, 2–4), its doors open or closed, its destination. Each car's group in
 * its own frame, laid out along the train's −x from its head at 0. null: its files not read yet.
 */
export function buildTrain(cars = TRAIN.cars, o = {}) {
  const n = typeof cars === 'number' ? cars : cars.length;
  const group = new THREE.Group();
  group.name = 'train';
  const list = [];
  for (let k = 0; k < n; k++) {
    const car = carOf(k, n);
    const built = objectFileReady(TRAIN_DOOR_OBJECT) ? buildCar(car, o) : null;
    if (!built) {
      trainFiles();
      return null;
    }
    built.group.position.x = car.x;
    group.add(built.group);
    list.push({ k, x: car.x, cab: car.cab, group: built.group, doors: built.doors, light: built.light, shut: built.shut, model: built.model });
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
