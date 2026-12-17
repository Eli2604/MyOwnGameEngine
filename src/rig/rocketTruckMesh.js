import * as THREE from 'three';
import { RigPointLight } from '../render/lightRig.js';
import { mat } from '../render/materials.js';
import { drawsFrom, objectModel } from '../render/objectFiles.js';
import { rigOf, compileJoints, jointsPose } from './rigFiles.js';

/** The launcher's rig (public/examples/rigs/rocket-truck.rig.json): its object, the turntable's and cradle's joints, the tubes, the paint. */
const RIG = rigOf('rocket-truck');
export const ROCKET_TRUCK_OBJECT = RIG.object;
drawsFrom(ROCKET_TRUCK_OBJECT);

/**
 * A rocket launcher truck's mesh (PLAN2 I, sim/launchers.js; after the HIMARS class: a 6×6 truck, a
 * flat-fronted armoured cab, the launcher's turntable over the rear axles and its pod of six tubes; an
 * original model, no markings), drawn from its library object (FEAT-200: public/library/objects/
 * vehicles/military/rocket-truck; its pivots the turntable, the cradle and the six wheels). The car's frame: x forward, y up, z right.
 *   m.animate(c, time): the pod round and up, the wheels turning, a flash at a tube as it fires; its level of detail.
 * Throws when the object's files are not read yet (main.js reads them before a scene opens).
 */
export function buildRocketTruckMesh(p = {}) {
  const color = p.bodyColor ?? RIG.paint?.color ?? '#5e6448';
  const tint = RIG.paint && color !== RIG.paint.color ? { kind: RIG.paint.kind, from: RIG.paint.color, to: color } : null;
  const model = objectModel(ROCKET_TRUCK_OBJECT, { tint });
  if (!model) throw new Error(`buildRocketTruckMesh: ${ROCKET_TRUCK_OBJECT}'s files are not read yet`);
  // the body (it sways on its springs: render/cars.js) and the wheels beside it, on the ground
  const group = new THREE.Group();
  const body = model.group;
  group.add(body);
  const wheels = [...model.nodes.values()].filter((n) => /^wheel\d/.test(n.name));
  for (const w of wheels) group.add(w);
  // (a stand-in: the light rig lights it, in the world and on the editor's stage; no light added to the scene)
  const flash = new RigPointLight(0xffb060, 0, 25, 2);
  flash.position.set(...RIG.anchors.flash);
  model.nodes.get('cradle').add(flash);
  // the tubes: dark, steel once fired
  const emptied = mat(RIG.emptied.kind, RIG.emptied.draw);
  const loaded = model.meshesOf(RIG.tubes[0])[0]?.material ?? null;
  let fired0 = -1, level0 = -1;
  const joints = compileJoints(RIG.joints, Object.fromEntries(model.nodes));
  const paint = model.materials.find((m) => m.userData.matSrc?.kind === 'paint') ?? null;
  let lodT = -Infinity;
  return {
    group, body, wheels: [], doors: [], paint, model, dims: [7.0, 3.1, 2.4],
    animate(c, time) {
      const R = c.rl ?? {};
      jointsPose(joints, c);
      // (its level of detail, twice a second)
      if (Math.abs(time - lodT) > 0.5) {
        lodT = time;
        model.lodAt(c.x ?? 0, c.y ?? 0, c.z ?? 0);
      }
      const fired = RIG.tubes.length - (R.rockets ?? RIG.tubes.length);
      if (fired !== fired0 || model.level !== level0) {
        fired0 = fired;
        level0 = model.level;
        RIG.tubes.forEach((name, k) => model.meshesOf(name).forEach((m) => (m.material = k < fired ? emptied : loaded)));
      }
      flash.intensity = R.ripple && (R.next ?? 1) > 0.45 ? 60 : 0;
      const spin = (c.spinR ?? 0) + (c.odo ?? 0);
      for (const wg of wheels) wg.rotation.z = -spin;
    },
    dispose() {
      model.dispose();
    },
  };
}
