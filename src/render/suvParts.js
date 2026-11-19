import * as THREE from 'three';

/**
 * The SUV's parts drawn (sim/suvParts.js): dents pushed into its mesh, at vertex level (a hollow
 * at each dent, as deep as it, falling off smoothly to its radius); the meshes of the parts that
 * came off hidden on the car; those parts drawn where they lie (world.carParts).
 */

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
  const mat = rec.lamp
    ? new THREE.MeshStandardMaterial({ color: rec.colour ?? '#dfe6ee', roughness: 0.08, metalness: 0.2, emissive: 0x222428 })
    : new THREE.MeshStandardMaterial({ color: rec.colour ?? color, roughness: 0.45, metalness: rec.colour ? 0.05 : 0.3 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(...rec.size.map((s) => Math.max(0.04, s))), mat);
  m.castShadow = true;
  return m;
}
