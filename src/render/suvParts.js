import * as THREE from 'three';
import { mat } from './materials.js';

/**
 * The SUV's parts drawn (sim/suvParts.js): dents pushed into its mesh, at vertex level (a hollow
 * at each dent, as deep as it, falling off smoothly to its radius); the meshes of the parts that
 * came off hidden on the car; those parts drawn where they lie (world.carParts).
 */

/**
 * The SUV's jointed arms drawn (physics/suspension.js, its rig c.susp): per corner the lower and the
 * upper control arm, the upright and the spring as the rig has them (the car's frame), the wheel
 * moved to its hub and tilted by its camber; a corner whose arms broke off: its wheel gone (a part
 * where it lies), what is left of its arms hanging.
 */
const ARM_MAT = { steel: null, spring: null };
const _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
export function poseArms(m, c) {
  const rig = c.susp;
  if (!rig || !m.wheels) return;
  ARM_MAT.steel ??= mat('gunmetal', { color: 0x2c2e31, rough: 0.5, dirt: 0.3 });
  ARM_MAT.spring ??= mat('paint', { color: 0xb8401c, rough: 0.45, wear: 0.2 });
  if (!m.arms) {
    m.arms = rig.corners.map(() => {
      const box = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), ARM_MAT.steel);
      const o = { lower: box(), upper: box(), upright: box(), spring: new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 10, 1, true), ARM_MAT.spring) };
      for (const k of Object.keys(o)) (o[k].castShadow = true), m.group.add(o[k]);
      return o;
    });
  }
  m.wheels.forEach((wl, i) => {
    const P = rig.pose(i), A = m.arms[i];
    for (const k of ['lower', 'upper', 'upright']) {
      const b = P[k];
      A[k].visible = !!b;
      if (!b) continue;
      A[k].position.set(b.p[0], b.p[1], b.p[2]);
      A[k].quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]);
      A[k].scale.set(b.size[0], b.size[1], b.size[2]);
    }
    A.spring.visible = !!P.spring;
    if (P.spring) {
      _a.set(...P.spring[0]);
      _b.set(...P.spring[1]);
      A.spring.position.copy(_a).add(_b).multiplyScalar(0.5);
      A.spring.scale.set(1, _a.distanceTo(_b), 1);
      A.spring.quaternion.copy(_q.setFromUnitVectors(_Y, _b.sub(_a).normalize()));
    }
    wl.steer.visible = !P.off;
    if (!P.off) {
      wl.steer.position.y = P.hub[1];
      wl.steer.position.z = P.hub[2];
      wl.steer.rotation.x += P.camber * wl.side;
    }
  });
}

/** The dents of every part (car frame), with a version that changes when one is added. */
export function dentsOf(c) {
  const out = [];
  let ver = 0;
  for (const st of Object.values(c.parts ?? {})) {
    ver += st.dentN ?? 0;
    for (const d of st.dents ?? []) out.push(d);
  }
  return { list: out, ver };
}

/**
 * Push the meshes under `root` in at the dents (their points and normals in root's frame: the
 * car's). Each mesh's geometry its own (cloned once) and its rest positions kept, so the dents are
 * laid on afresh each time.
 */
export function applyDents(root, dents) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    if (!o.userData.ownGeo) {
      o.geometry = o.geometry.clone();
      o.userData.ownGeo = true;
      o.userData.rest = o.geometry.attributes.position.array.slice();
    }
    const pos = o.geometry.attributes.position;
    const rest = o.userData.rest;
    // the mesh's frame in the car's, and back
    const toCar = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const toMesh = new THREE.Matrix4().copy(toCar).invert();
    const nM = new THREE.Matrix3().setFromMatrix4(toMesh);
    let moved = false;
    for (let i = 0; i < pos.count; i++) {
      v.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]).applyMatrix4(toCar);
      let dx = 0, dy = 0, dz = 0;
      for (const d of dents) {
        const ex = v.x - d.at[0], ey = v.y - d.at[1], ez = v.z - d.at[2];
        const q = (ex * ex + ey * ey + ez * ez) / (d.r * d.r);
        if (q >= 1) continue;
        const k = d.depth * (1 - q) * (1 - q);
        dx += d.n[0] * k;
        dy += d.n[1] * k;
        dz += d.n[2] * k;
      }
      if (dx || dy || dz) {
        const off = new THREE.Vector3(dx, dy, dz).applyMatrix3(nM);
        pos.setXYZ(i, rest[i * 3] + off.x, rest[i * 3 + 1] + off.y, rest[i * 3 + 2] + off.z);
        moved = true;
      } else pos.setXYZ(i, rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
    }
    pos.needsUpdate = true;
    if (moved) o.geometry.computeVertexNormals();
  });
}

/** Hide on the car the meshes whose middle is in a part that came off (boxes in the car's frame). */
export function hideParts(root, boxes) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const c = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox?.();
    o.geometry.boundingBox.getCenter(c);
    c.applyMatrix4(o.matrixWorld).applyMatrix4(inv);
    const off = boxes.some(([a, b]) => c.x > a[0] && c.x < b[0] && c.y > a[1] && c.y < b[1] && c.z > a[2] && c.z < b[2]);
    if (off) o.visible = false;
  });
}

/** A part that came off, as a slab of its size in the car's paint (a bumper its black plastic; a headlight its clear lens). */
export function partMesh(rec, color = '#3a3f45') {
  // a wheel off its broken arms (sim/suvParts.js wheelOff): its tyre, rolled along its axle
  if (rec.kind === 'wheel') {
    const r = rec.size[0] / 2;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, rec.size[2], 24).rotateX(Math.PI / 2), mat('rubber', { color: 0x1b1b1c, dirt: 0.3 }));
    m.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, rec.size[2] + 0.01, 20).rotateX(Math.PI / 2), mat('aluminium', { color: 0x9a9da2, rough: 0.35 })));
    m.castShadow = true;
    return m;
  }
  // a door mirror torn off (sim/carMirrors.js, sim/crashDeform.js): its housing in the car's paint, the glass on its face (or its dark backing, burst)
  if (rec.kind === 'mirror') {
    const [d, h, w] = rec.size;
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.04, d), Math.max(0.04, h), Math.max(0.04, w)), mat('carPaint', { color, rough: 0.35 }));
    const g = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.04, w) * 0.9, Math.max(0.04, h) * 0.9).rotateY(-Math.PI / 2), rec.glass === 'burst' ? mat('plasticMatte', { color: 0x0b0c0d }) : mat('mirror', { color: 0xd4dadd, rough: 0.05, rain: 0 }));
    g.position.x = -Math.max(0.04, d) / 2 - 0.002;
    m.add(g);
    m.castShadow = true;
    return m;
  }
  const partMat = rec.lamp
    ? mat('glass', { color: rec.colour ?? '#dfe6ee', rough: 0.08, opacity: 1, transparent: false, emissive: 0x222428 })
    : rec.colour
      ? mat('plasticMatte', { color: rec.colour, rough: 0.45 })
      : mat('carPaint', { color, rough: 0.45 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(...rec.size.map((s) => Math.max(0.04, s))), partMat);
  m.castShadow = true;
  return m;
}
