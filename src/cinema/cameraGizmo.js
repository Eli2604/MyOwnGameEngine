/**
 * The film camera's figure (library/models/camera.json) as the editor draws it (editor/cinemaPanel.js): its body, its lens
 * (along +z) and its film magazine's two reels, so it reads as a film camera from any side; also the library's
 * object of it (objects/bakedModels.js). m(geometry) → a mesh of the caller's material.
 * → [body, lens, reel, reel].
 */
import * as THREE from 'three';

export function filmCameraMeshes(m) {
  const body = m(new THREE.BoxGeometry(0.22, 0.28, 0.42));
  body.position.z = -0.12;
  const lens = m(new THREE.CylinderGeometry(0.07, 0.09, 0.16, 12));
  lens.rotation.x = Math.PI / 2;
  lens.position.z = 0.15;
  const reel = (z) => {
    const r = m(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 16));
    r.rotation.z = Math.PI / 2;
    r.position.set(0, 0.23, z);
    return r;
  };
  return [body, lens, reel(-0.02), reel(-0.24)];
}
