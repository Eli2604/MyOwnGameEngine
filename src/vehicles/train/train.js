/**
 * The Port city railway's train (the contract the simulation runs it by): its numbers and walk
 * colliders as data (src/vehicles/train/trainData.js: no three.js, for the simulation and the tests) and
 * its model (render/railTrain.js: three.js meshes for the renderer).
 *
 *   TRAIN                         the dimensions: car length 20 m, pitch 20.5 m, width 2.84 m,
 *                                 floor 0.8 m over the rails (the platforms' top), the doorways
 *                                 (x ±5.2 along a car, 1.3 m wide, 2.0 m high), bogies, cab, seats
 *   carOf(k, n)                   car k of n: its cab ('front' | 'back'), pantograph, x in the train
 *   trainColliders(cars)          per car: { car, x, cab, colliders: [{ min, max, kind, door? }], seats }
 *   carColliders(car), carSeats(car), carDoors(), seatBays(car)
 *   carPose(pointAt(track, s))    a car's { origin, yaw } on a track (its middle at s)
 *   buildTrain(cars, { doors, destination, lights }) -> { group, cars, colliders, setDoors(side, k), setLights(on) }
 *
 * Walking in a car: its colliders as a walk body (world.walkBodies: sim/walkBodies.js) at its
 * pose, `open` its open doors ({ left0: true, left1: true }).
 */
export * from './trainData.js';
export { buildTrain } from '../../render/railTrain.js';
