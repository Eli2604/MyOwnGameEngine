import * as THREE from 'three';
import { BIKES, BIKE_GEO } from '../sim/bikeDynamics.js';

/**
 * A motorcycle's or a bicycle's mesh (PLAN3 AE; sim/bikeDynamics.js, models/motorcycle.js): an
 * original trail bike (its tubular frame, the engine and exhaust, the tank, the seat, the
 * swingarm, the forks raked back to the front wheel, the bars with their grips and levers, the
 * lamp, the mudguards, the pegs, the side stand) or a bicycle (its diamond frame, the fork, the
 * bars, the saddle, the chainring, the cranks and pedals, spoked wheels). The car's frame: x
 * forward, y up, z right; its origin on the ground halfway between the wheels.
 *   m.body: pivoted at the rear wheel's contact (render/cars.js pitches it there: a wheelie)
 *   m.animate(c, time): the bars and the front wheel steered, the wheels and the cranks turning,
 *   the side stand down when it stands on it
 */
export function buildMotorcycleMesh(p = {}) {
  const kind = p.kind === 'bicycle' ? 'bicycle' : 'motorcycle';
  const B = BIKES[kind];
  const half = B.wb / 2, R = B.wheelR;
  // (where the rider's hands, feet and seat go: sim/bikeDynamics.js BIKE_GEO, riderPoints)
  const GEO = BIKE_GEO[kind];
  const group = new THREE.Group();
  // (the body's pivot: the rear contact; everything in `frame`, back in the bike's own coordinates)
  const body = new THREE.Group();
  body.position.set(-half, 0, 0);
  group.add(body);
  const frame = new THREE.Group();
  frame.position.set(half, 0, 0);
  body.add(frame);
  const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.bodyColor ?? B.color), roughness: 0.35, metalness: 0.4 });
  const black = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.7, metalness: 0.2 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.95 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc8c9cc, roughness: 0.2, metalness: 0.9 });
  const alu = new THREE.MeshStandardMaterial({ color: 0x8d9095, roughness: 0.45, metalness: 0.7 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xfff2cc, emissiveIntensity: 0.3, roughness: 0.2 });
  const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
  const shadow = (m) => ((m.castShadow = m.receiveShadow = true), m);
  /** A tube from a to b (radius r). */
  const tube = (a, b, r, mat, parent = frame) => {
    const d = b.clone().sub(a);
    const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), mat));
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    parent.add(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z = 0, parent = frame) => {
    const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  /** A wheel at (x, R): the tyre, the rim, the hub; spokes (a bicycle's thin, a motorcycle's a disc too). */
  const wheel = (parent, at) => {
    const g = new THREE.Group();
    g.position.copy(at);
    parent.add(g);
    const spin = new THREE.Group();
    g.add(spin);
    const tw = kind === 'bicycle' ? 0.018 : 0.055;
    spin.add(shadow(new THREE.Mesh(new THREE.TorusGeometry(R - tw, tw, 8, 32), tyre)));
    spin.add(new THREE.Mesh(new THREE.TorusGeometry(R - tw * 2.2, kind === 'bicycle' ? 0.008 : 0.016, 6, 32), alu));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, kind === 'bicycle' ? 0.1 : 0.16, 10).rotateX(Math.PI / 2), alu);
    spin.add(hub);
    const n = kind === 'bicycle' ? 16 : 10;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, R - tw * 2.2, 4), alu);
      s.position.set((Math.cos(a) * (R - tw * 2.2)) / 2, (Math.sin(a) * (R - tw * 2.2)) / 2, (k % 2 ? 1 : -1) * 0.012);
      s.rotation.z = a - Math.PI / 2;
      spin.add(s);
    }
    if (kind === 'motorcycle') spin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.006, 20).rotateX(Math.PI / 2).translate(0, 0, -0.07), chrome)); // (the brake disc)
    return { g, spin };
  };
  const rear = wheel(frame, V(-half, R));
  // the steering: a head tube raked back; the fork, the front wheel and the bars turn about its axis
  const H = V(GEO.head[0], GEO.head[1]);
  const rake = GEO.rake;
  const head = new THREE.Group();
  head.position.copy(H);
  head.rotation.z = rake; // (its -y down the steering axis, forward of straight down)
  frame.add(head);
  const steer = new THREE.Group();
  head.add(steer);
  // the front axle in the steering axis's frame: (x cos r + y sin r, -x sin r + y cos r) of axle - head
  const ax = half - H.x, ay = R - H.y;
  const axle = V(ax * Math.cos(rake) + ay * Math.sin(rake), -ax * Math.sin(rake) + ay * Math.cos(rake));
  const front = wheel(steer, axle);
  front.g.rotation.z = -rake; // (the wheel upright again in the bike's frame)
  // the fork legs from the crown to the axle; the bars over the crown
  for (const s of [-1, 1]) tube(V(0, 0.08, s * (kind === 'bicycle' ? 0.05 : 0.09)), V(axle.x, axle.y, s * (kind === 'bicycle' ? 0.05 : 0.09)), kind === 'bicycle' ? 0.012 : 0.026, kind === 'bicycle' ? paint : chrome, steer);
  const barH = GEO.barH;
  const barHalf = GEO.barHalf;
  tube(V(0, 0.05, 0), V(-0.02, barH, 0), 0.016, black, steer);
  tube(V(-0.04, barH, -barHalf), V(-0.04, barH, barHalf), 0.012, kind === 'bicycle' ? alu : black, steer);
  for (const s of [-1, 1]) {
    tube(V(-0.04, barH, s * (barHalf - 0.12)), V(-0.04, barH, s * barHalf), 0.02, black, steer); // grips
    if (kind === 'motorcycle') tube(V(-0.02, barH + 0.01, s * (barHalf - 0.14)), V(0.06, barH + 0.02, s * (barHalf - 0.02)), 0.006, alu, steer); // levers
  }
  if (kind === 'motorcycle') {
    // the lamp and its number plate, the front mudguard
    const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.07, 16).rotateZ(Math.PI / 2), black);
    lp.position.set(0.1, -0.05, 0);
    steer.add(lp);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 16).rotateY(Math.PI / 2), lamp);
    lens.position.set(0.14, -0.05, 0);
    steer.add(lens);
    box(0.36, 0.02, 0.15, paint, axle.x + 0.02, axle.y + R + 0.05, 0, steer);
    // the frame: down tubes to the engine cradle, the backbone to the seat rail
    tube(V(H.x, H.y), V(0.05, 0.28), 0.025, black);
    tube(V(H.x, H.y), V(-0.25, 0.75), 0.025, black);
    tube(V(-0.25, 0.75), V(-0.8, 0.82), 0.018, black);
    tube(V(-0.25, 0.32), V(-0.6, 0.78), 0.016, black);
    tube(V(0.05, 0.28), V(-0.25, 0.32), 0.025, black);
    // the engine (cylinder, crankcase, gearbox), the exhaust along the right side
    box(0.42, 0.26, 0.28, alu, -0.05, 0.42);
    const cyl = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.22), alu));
    cyl.position.set(0.1, 0.62, 0);
    cyl.rotation.z = -0.35;
    frame.add(cyl);
    for (let k = 0; k < 4; k++) box(0.2, 0.012, 0.25, black, 0.11 - 0.08 * Math.sin(0.35) * k, 0.56 + k * 0.045, 0); // (the fins)
    tube(V(0.18, 0.55, 0.08), V(0.0, 0.3, 0.16), 0.022, chrome);
    tube(V(0.0, 0.3, 0.16), V(-0.6, 0.55, 0.17), 0.026, chrome);
    tube(V(-0.6, 0.55, 0.17), V(-0.95, 0.62, 0.17), 0.045, black); // (the silencer)
    // the tank, the seat, the tail and its mudguard, the side panels
    const tank = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), paint));
    tank.scale.set(1.35, 0.72, 0.85);
    tank.position.set(0.18, 0.9, 0);
    frame.add(tank);
    const seat = box(0.66, 0.08, 0.26, black, -0.32, 0.84);
    seat.geometry.translate(0, 0, 0);
    box(0.4, 0.05, 0.16, paint, -0.82, 0.83);
    box(0.4, 0.18, 0.04, paint, -0.32, 0.68, -0.13);
    box(0.4, 0.18, 0.04, paint, -0.32, 0.68, 0.13);
    box(0.06, 0.04, 0.08, new THREE.MeshStandardMaterial({ color: 0xaa1010, emissive: 0x880000, emissiveIntensity: 0.4 }), -1.0, 0.8);
    // the swingarm to the rear axle, the shock
    for (const s of [-1, 1]) tube(V(-0.22, 0.38, s * 0.1), V(-half, R, s * 0.1), 0.022, alu);
    tube(V(-0.3, 0.75, 0), V(-0.42, 0.42, 0), 0.03, new THREE.MeshStandardMaterial({ color: 0xd8a017, roughness: 0.4, metalness: 0.5 }));
    // the pegs and the gear and brake pedals
    for (const s of [-1, 1]) tube(V(GEO.peg[0], GEO.peg[1], s * 0.12), V(GEO.peg[0], GEO.peg[1], s * 0.25), 0.015, black);
    // (and the pillion's, behind)
    for (const s of [-1, 1]) tube(V(GEO.pillionPeg[0], GEO.pillionPeg[1], s * 0.13), V(GEO.pillionPeg[0], GEO.pillionPeg[1], s * 0.24), 0.012, black);
  } else {
    // the diamond frame: top, down and seat tubes; the chain and seat stays
    const BB = V(-0.05, 0.3), ST = V(-0.2, 0.82), HT = V(H.x - 0.01, H.y + 0.03), HB = V(H.x + 0.04, H.y - 0.13);
    tube(BB, ST, 0.016, paint);
    tube(ST, HT, 0.015, paint);
    tube(HB, BB, 0.018, paint);
    for (const s of [-1, 1]) {
      tube(V(BB.x, BB.y, s * 0.02), V(-half, R, s * 0.06), 0.009, paint);
      tube(V(ST.x, ST.y, s * 0.015), V(-half, R, s * 0.06), 0.009, paint);
    }
    // the seat post and the saddle
    tube(ST, V(-0.23, 0.92), 0.012, alu);
    const sad = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.14), black));
    sad.position.set(-0.22, 0.95, 0);
    frame.add(sad);
  }
  // a bicycle's drive: the chainring, the cranks (turning), the pedals (kept level)
  let cranks = null;
  const pedals = [];
  if (kind === 'bicycle') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 6, 24), alu);
    ring.position.set(-0.05, 0.3, 0.06);
    frame.add(ring);
    tube(V(-0.05, 0.3, 0.06), V(-half, R, 0.06), 0.003, black); // (the chain's top run)
    cranks = new THREE.Group();
    cranks.position.set(GEO.crank[0], GEO.crank[1], 0);
    frame.add(cranks);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, GEO.arm, 0.012), alu);
      arm.position.set(0, (s * GEO.arm) / 2, s * 0.08);
      cranks.add(arm);
      const pd = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.015, 0.07), black);
      pd.position.set(0, s * GEO.arm, s * GEO.pedalZ);
      cranks.add(pd);
      pedals.push(pd);
    }
  }
  // the side stand (down when it stands on it)
  const stand = new THREE.Group();
  stand.position.set(-0.15, 0.3, -0.1);
  frame.add(stand);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.32, 6), black);
  leg.position.y = -0.16;
  stand.add(leg);
  // the rear mudguard over the wheel
  if (kind === 'motorcycle') box(0.36, 0.02, 0.14, paint, -half - 0.05, R + 0.37);
  else box(0.3, 0.012, 0.05, black, -half + 0.02, R + 0.05);
  const bike = {
    group, body, wheels: [], kind,
    animate(c) {
      steer.rotation.y = c.steer ?? 0;
      rear.spin.rotation.z = -(c.bk?.spin ?? c.spinR ?? 0);
      front.spin.rotation.z = -(c.bk?.spin ?? c.spinF ?? 0);
      if (cranks) {
        cranks.rotation.z = -(c.bk?.crank ?? 0);
        for (const pd of pedals) pd.rotation.z = c.bk?.crank ?? 0;
      }
      // (on its stand: the leg swung down and out; ridden: up along the frame)
      const down = c.bk?.stand && !c.seats?.some((s) => s.who) && Math.abs(c.u ?? 0) < 0.3;
      stand.rotation.set(down ? -0.35 : -0.1, 0, down ? -0.15 : -1.35);
    },
    dispose() {
      group.traverse((o) => o.geometry?.dispose());
    },
  };
  return bike;
}
