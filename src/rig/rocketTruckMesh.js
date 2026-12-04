import * as THREE from 'three';
import { RigPointLight } from '../render/lightRig.js';

/**
 * A rocket launcher truck's mesh (PLAN2 I, sim/launchers.js; after the HIMARS class: a 6×6 truck,
 * a flat-fronted armoured cab, the launcher's turntable over the rear axles and its pod of six
 * tubes; an original model, no markings). The car's frame: x forward, y up, z right.
 *   m.animate(c, time): the pod round and up, the wheels turning, a flash at a tube as it fires.
 */
export function buildRocketTruckMesh(p = {}) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.bodyColor ?? '#5e6448'), roughness: 0.75, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x232322, roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x3c3e38, roughness: 0.6, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2833, roughness: 0.08, metalness: 0.5 });
  const box = (w, h, d, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  // the chassis, the cab (flat front, its windscreen, the armoured doors), the bed
  box(6.8, 0.3, 1.1, steel, -0.2, 0.95, 0);
  box(2.0, 1.95, 2.4, paint, 2.3, 2.05, 0);
  box(0.06, 0.7, 2.1, glass, 3.31, 2.55, 0);
  for (const s of [-1, 1]) box(1.0, 0.5, 0.05, glass, 2.45, 2.6, s * 1.21);
  box(0.4, 0.35, 2.4, dark, 3.2, 1.2, 0); // the bumper and grille
  box(4.3, 0.25, 2.4, paint, -1.05, 1.25, 0); // the bed
  // the wheels: three axles, big tyres
  const tyre = new THREE.CylinderGeometry(0.56, 0.56, 0.45, 20);
  tyre.rotateX(Math.PI / 2);
  const wheels = [];
  for (const x of [2.35, -1.05, -2.45])
    for (const s of [-1, 1]) {
      const wg = new THREE.Group();
      wg.position.set(x, 0.56, s * 1.0);
      const t = new THREE.Mesh(tyre, dark);
      t.castShadow = true;
      wg.add(t);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.47, 8), steel);
      hub.rotation.x = Math.PI / 2;
      wg.add(hub);
      group.add(wg);
      wheels.push(wg);
    }
  // the launcher: the turntable, the cradle that lifts the pod about its rear, the pod with six tubes
  const turntable = new THREE.Group();
  turntable.position.set(-1.9, 1.4, 0);
  body.add(turntable);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.95, 0.2, 20), steel);
  turntable.add(ring);
  const cradle = new THREE.Group();
  cradle.position.set(-1.2, 0.25, 0); // (its hinge at the back of the pod)
  turntable.add(cradle);
  const pod = new THREE.Group();
  pod.position.set(1.5, 0.42, 0);
  cradle.add(pod);
  const podBox = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.84, 1.6), paint);
  podBox.castShadow = true;
  pod.add(podBox);
  const tubes = [];
  for (let r = 0; r < 2; r++)
    for (let k = 0; k < 3; k++) {
      const t = new THREE.Mesh(new THREE.CircleGeometry(0.17, 14), dark);
      t.position.set(1.505, -0.2 + r * 0.4, -0.48 + k * 0.48);
      t.rotation.y = Math.PI / 2;
      pod.add(t);
      tubes.push(t);
    }
  // (a stand-in: the light rig lights it, in the world and on the editor's stage; no light added to the scene)
  const flash = new RigPointLight(0xffb060, 0, 25, 2);
  flash.position.set(1.8, 0, 0);
  pod.add(flash);
  return {
    group, body, wheels: [], doors: [], paint, dims: [7.0, 3.1, 2.4],
    animate(c, time) {
      const R = c.rl ?? {};
      turntable.rotation.y = R.pod ?? 0;
      cradle.rotation.z = R.el ?? 0;
      // a tube emptied, black; a flash as it goes
      const fired = POD_N - (R.rockets ?? POD_N);
      tubes.forEach((t, k) => (t.material = k < fired ? steel : dark));
      flash.intensity = R.ripple && (R.next ?? 1) > 0.45 ? 60 : 0;
      const spin = (c.spinR ?? 0) + (c.odo ?? 0);
      for (const wg of wheels) wg.rotation.z = -spin;
    },
    dispose() {
      group.traverse((o) => o.geometry?.dispose());
    },
  };
}
const POD_N = 6;
