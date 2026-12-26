import * as THREE from 'three';

/**
 * A rigid part drawn as a skinned mesh (WP-RIGLOAD, FEAT-372): what hangs on a bone of a figure (his rifle, its
 * magazine, the carbine across his back, his helmet and pack) was a plain mesh with his material, so the figure's
 * program (operator/shader.js, ~217 k characters, ~80 s to compile on D3D11 from a cold cache: the lead's timing of
 * the Rig's open) was compiled twice, once skinned for his body and once not for these. Drawn as a skinned mesh whose
 * every vertex follows the mesh itself, the parts share his body's skinned program (and his stand-in's, and the
 * shadow pass's skinned depth program): one program fewer of the largest kind.
 *
 *  - its skeleton: the mesh itself, twice (no bone added to the figure's tree): bone matrix = the mesh's world matrix,
 *    the bind matrix identity and attached (three keeps its inverse as the inverse of the mesh's world matrix), so a
 *    vertex comes out where it is in the mesh's own frame, wherever the mesh hangs or is thrown;
 *  - its weights: (2, -1, 0, 0) on bones (0, 1): the same matrix twice, so 2M - M = M; the negative weight is the mark
 *    the figure's vertex stage reads (operator/shader.js: vSk 0, what hangs on a bone is not cut by his clothes' cover),
 *    never a body's (a body's weights are never negative);
 *  - the attributes made for the geometry it draws, whenever it changes or is filled in place (operator/rig.js
 *    fillGeometry drops attributes the file does not have): before each draw and each shadow pass;
 *  - its bounds, ray casts and vertex positions its geometry's own (rigid: no bone transform to work out).
 *
 *   const m = new RigidSkinnedMesh(geometry, material)   // in place of new THREE.Mesh(geometry, material)
 *   rigidSkin(geometry)                                  // the attributes (idempotent), → geometry
 */
export const RIGID_WEIGHT = [2, -1, 0, 0];

/** The rigid skin's attributes on a geometry (skinIndex (0, 1, 0, 0), skinWeight RIGID_WEIGHT), made again if its vertex count changed. */
export function rigidSkin(g) {
  const n = g?.attributes?.position?.count ?? 0;
  if (!g || !g.attributes) return g;
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  if (si && sw && si.count === n && sw.count === n && g.userData?.rigidSkin === n) return g;
  const I = new Uint16Array(n * 4), W = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    I[i * 4 + 1] = 1;
    W[i * 4] = RIGID_WEIGHT[0];
    W[i * 4 + 1] = RIGID_WEIGHT[1];
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(I, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
  (g.userData ??= {}).rigidSkin = n;
  return g;
}

const ID = new THREE.Matrix4();

export class RigidSkinnedMesh extends THREE.SkinnedMesh {
  constructor(geometry, material) {
    super(rigidSkin(geometry), material);
    this.isRigidSkin = true;
    this.userData.rigidSkin = true;
    this.bind(new THREE.Skeleton([this, this], [new THREE.Matrix4(), new THREE.Matrix4()]), ID);
    this.bindMode = THREE.AttachedBindMode;
  }
  get geometry() {
    return this._geo;
  }
  set geometry(g) {
    this._geo = g ? rigidSkin(g) : g;
    this._bs = null;
  }
  // (its bounds: its geometry's, in its own frame, as a plain mesh's; never cached past a change of geometry)
  get boundingSphere() {
    const g = this._geo;
    if (!g) return null;
    if (!g.boundingSphere) g.computeBoundingSphere();
    return g.boundingSphere;
  }
  set boundingSphere(v) {}
  get boundingBox() {
    const g = this._geo;
    if (!g) return null;
    if (!g.boundingBox) g.computeBoundingBox();
    return g.boundingBox;
  }
  set boundingBox(v) {}
  computeBoundingSphere() {}
  computeBoundingBox() {}
  onBeforeRender() {
    rigidSkin(this._geo);
  }
  onBeforeShadow() {
    rigidSkin(this._geo);
  }
  raycast(raycaster, hits) {
    return THREE.Mesh.prototype.raycast.call(this, raycaster, hits);
  }
  getVertexPosition(index, target) {
    return THREE.Mesh.prototype.getVertexPosition.call(this, index, target);
  }
  // (a copy is a rigid part of its own: three's would keep the original's skeleton, the original's matrix)
  clone(recursive) {
    const c = new RigidSkinnedMesh(this._geo, this.material);
    THREE.Object3D.prototype.copy.call(c, this, recursive);
    c.bind(new THREE.Skeleton([c, c], [new THREE.Matrix4(), new THREE.Matrix4()]), ID);
    return c;
  }
}
