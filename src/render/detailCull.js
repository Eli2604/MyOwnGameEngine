import * as THREE from 'three';

/**
 * Small things far off left out of a frame (render/view.js, the tiers' `detailPx` and `shadowPx`:
 * render/quality.js). On the integrated GPU the frame is mostly the CPU's (the draw calls, their
 * uniforms and state: docs/engine/performance-and-rendering.md), and a draw for a thing a pixel
 * across costs as much as one for a wall. So on medium and below:
 *
 *   - a mesh whose bounding sphere is under `detailPx` pixels across on the screen is not drawn
 *     (it is under a pixel or two at the frame's resolution: nothing is seen to go);
 *   - a mesh under `shadowPx` pixels across casts no shadow into the sun's map (a bin, a bottle,
 *     a lamp post's lantern 60 m off: their shadows a few texels, lost in the map's softness).
 *
 * Only what is drawn normally is looked at: a mesh with frustumCulled off (the sky, the sea, what
 * places itself), points and lines, a mesh with others under it, and anything without a bounding
 * sphere are left as they are.
 * What was hidden is put back after the frame (restore), so nothing else sees a change.
 *
 *   const C = new DetailCull();
 *   C.apply(scene, camera, heightPx, { detailPx, shadowPx, shadows })   (before the render)
 *   C.restore()                                                     (after it)
 */
export class DetailCull {
  constructor() {
    this.hid = [];
    this.noCast = [];
    this.stats = { looked: 0, hidden: 0, noCast: 0 };
    this._s = new THREE.Sphere();
    this._c = new THREE.Vector3();
  }

  apply(scene, camera, heightPx, { detailPx = 0, shadowPx = 0, shadows = true } = {}) {
    this.restore();
    const st = this.stats;
    st.looked = st.hidden = st.noCast = 0;
    const castCull = shadows && shadowPx > 0;
    if (!(detailPx > 0) && !castCull) return st;
    if (!camera?.isPerspectiveCamera) return st;
    // pixels across per (metre of diameter / metre of distance)
    const k = heightPx / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const cam = this._c.setFromMatrixPosition(camera.matrixWorld);
    const S = this._s;
    const visit = (o) => {
      if (!o.visible) return;
      if ((o.isMesh || o.isInstancedMesh) && o.frustumCulled !== false) {
        // (its own sphere where the culling gave it one: render/culling.js)
        const bs = o.isInstancedMesh ? o.boundingSphere : (o.boundingSphere ?? o.geometry?.boundingSphere);
        if (bs) {
          st.looked++;
          S.copy(bs).applyMatrix4(o.matrixWorld);
          const d = Math.max(1e-3, S.center.distanceTo(cam) - S.radius);
          const px = projectedPx(S.radius, d, k);
          if (px < detailPx && !o.children.length) {
            o.visible = false;
            this.hid.push(o);
            st.hidden++;
            return;
          }
          if (castCull && o.castShadow && px < shadowPx) {
            o.castShadow = false;
            this.noCast.push(o);
            st.noCast++;
          }
        }
      }
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) visit(ch[i]);
    };
    visit(scene);
    return st;
  }

  restore() {
    for (const o of this.hid) o.visible = true;
    for (const o of this.noCast) o.castShadow = true;
    this.hid.length = 0;
    this.noCast.length = 0;
  }
}

/** Pixels across of a sphere of radius r (m) at distance d (m), k: pixels per unit of angle (heightPx / (2 tan(fov/2))). */
export const projectedPx = (r, d, k) => (2 * r * k) / Math.max(1e-3, d);
