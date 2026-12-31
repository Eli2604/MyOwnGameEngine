import * as THREE from 'three';
import { mat } from './materials.js';
import { ivyTextureData, ivyFaceGrowth } from '../world/gen/terrain/ivyPaint.js';

/**
 * Climbing plants (world/gen/terrain/ivyPaint.js): the Terrain mode's Ivy brush, drawn from world.ivy (the
 * vines routed over a terrain's ground) and from every world.climbRocks record whose spec.ivy
 * is set (ivy grown up a climbable cliff face; models/climbRock.js format).
 * Two kinds of mesh: the stems (thin tubes along each vine's points) and the leaves (a lobed
 * leaf, folded along its midrib, with a procedural texture from ivyTextureData: one texture per
 * kind, ivy or creeper — the brush's procedural texture — and instance-made greens).
 */

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
let leafGeo = null;
/** One ivy leaf: outline in the x-z plane (tip at z = 1, stalk at z = 0), folded in y, UV over it. */
function leafGeometry() {
  if (leafGeo) return leafGeo;
  const half = [
    [0.0, 0.0], [0.18, 0.12], [0.55, 0.1], [0.38, 0.34], [0.78, 0.45],
    [0.42, 0.62], [0.66, 0.86], [0.26, 0.82], [0.0, 1.0],
  ];
  // the full outline: up one side, back down the other
  const out = [];
  for (let i = 0; i < half.length; i++) out.push([half[i][0], half[i][1]]);
  for (let i = half.length - 2; i >= 1; i--) out.push([-half[i][0], half[i][1]]);
  const pos = [], uv = [], idx = [];
  const put = (x, z) => {
    pos.push(x, -0.2 * Math.abs(x) + 0.05 * Math.sin(z * 3.1), z);
    uv.push(Math.max(0, Math.min(1, 0.5 + x * 0.62)), Math.max(0, Math.min(1, z * 0.92 + 0.04)));
    return pos.length / 3 - 1;
  };
  // a fan from the middle, and the outline closed onto it
  const c = put(0, 0.46);
  let prev = put(out[0][0], out[0][1]);
  for (let i = 1; i < out.length; i++) {
    const cur = put(out[i][0], out[i][1]);
    if (out[i][1] >= out[i - 1][1] - 0.3) idx.push(c, prev, cur);
    else idx.push(c, cur, prev);
    prev = cur;
  }
  idx.push(c, prev, put(out[0][0], out[0][1]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  leafGeo = g;
  return g;
}

export class IvyRenderer {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'ivy';
    parent.add(this.root);
    this.mats = new Map(); // kind → its leaf material (its own texture)
    // (the library's, render/materials.js: shared; its dispose() does nothing)
    this.stemMat = mat('organic', { color: '#4a3a24', rough: 0.9, metal: 0 });
    this.meshes = [];
    this.tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), d: new THREE.Vector3(), b: new THREE.Matrix4() };
  }

  /** The leaf material of a kind: its procedural texture (ivy: deep green, creeper: lighter and warmer, a few red leaves). */
  leafMaterial(kind) {
    let m = this.mats.get(kind);
    if (!m) {
      const { size, data } = ivyTextureData(64, kind, 1);
      const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
      this.mats.set(kind, m);
    }
    return m;
  }

  clear() {
    for (const m of this.meshes) {
      this.root.remove(m);
      m.geometry?.dispose?.();
      m.dispose?.();
    }
    this.meshes = [];
  }

  /** Build the ivy meshes from a world: its ground vines, and the climb faces whose spec has ivy. */
  setWorld(world) {
    this.clear();
    // every growth in the world's frame: its stems (points [[x, y, z], …] and a radius) and its leaves
    const growths = [];
    for (const v of world?.ivy?.vines ?? [])
      growths.push({ kind: v.kind ?? 'ivy', stems: [{ r: v.r, pts: v.pts.map((q) => [q[0], q[1], q[2]]) }], leaves: v.leaves ?? [] });
    for (const rec of world?.climbRocks ?? []) {
      const spec = rec.spec;
      if (!spec?.ivy || !(spec.w > 0) || !(spec.h > 0)) continue;
      const g = ivyFaceGrowth(spec, spec.ivy);
      const R = rec.R ?? IDENTITY, o = rec.origin ?? [0, 0, 0];
      const P = (q) => [o[0] + R[0] * q[0] + R[1] * q[1] + R[2] * q[2], o[1] + R[3] * q[0] + R[4] * q[1] + R[5] * q[2], o[2] + R[6] * q[0] + R[7] * q[1] + R[8] * q[2]];
      const D = (d) => [R[0] * d[0] + R[1] * d[1] + R[2] * d[2], R[3] * d[0] + R[4] * d[1] + R[5] * d[2], R[6] * d[0] + R[7] * d[1] + R[8] * d[2]];
      growths.push({
        kind: spec.ivy.kind === 'creeper' ? 'creeper' : 'ivy',
        stems: g.vines.map((v) => ({ r: v.r, pts: v.pts.map(P) })),
        // (a leaf's turn is about its normal: the same axis in the face's frame and in the world's, so its yaw needs no turn of the rock)
        leaves: g.leaves.map((l) => ({ p: P(l.p), n: D(l.n), s: l.s, v: l.v, yaw: l.yaw })),
      });
    }
    // stems: a tube per straight stretch of every vine, in one instanced mesh
    const segs = [];
    for (const g of growths) for (const s of g.stems) for (let i = 1; i < s.pts.length; i++) segs.push([s.pts[i - 1], s.pts[i], s.r]);
    if (segs.length) this.buildStems(segs);
    // leaves: an instanced mesh per kind, with that kind's own leaf texture
    for (const kind of new Set(growths.map((g) => g.kind))) {
      const leaves = growths.filter((g) => g.kind === kind).flatMap((g) => g.leaves);
      if (leaves.length) this.buildLeaves(leaves, this.leafMaterial(kind));
    }
  }

  buildLeaves(leaves, mat) {
    const T = this.tmp;
    const mesh = new THREE.InstancedMesh(leafGeometry(), mat, leaves.length);
    for (let i = 0; i < leaves.length; i++) {
      const l = leaves[i];
      // the leaf's +y lies along the surface's normal, its tip (+z) runs off at yaw about it
      T.y.set(l.n[0], l.n[1], l.n[2]);
      if (T.y.lengthSq() < 1e-8) T.y.copy(T.up);
      T.y.normalize();
      T.x.crossVectors(T.y, T.up);
      if (T.x.lengthSq() < 1e-4) T.x.set(1, 0, 0);
      T.x.normalize();
      T.z.crossVectors(T.x, T.y);
      // turn the leaf about its normal
      T.q.setFromAxisAngle(T.y, l.yaw ?? 0);
      T.x.applyQuaternion(T.q);
      T.z.applyQuaternion(T.q);
      T.b.makeBasis(T.x, T.y, T.z);
      const s = l.s ?? 0.09;
      T.m.copy(T.b).scale(T.s.set(s, s, s)).setPosition(l.p[0], l.p[1], l.p[2]);
      mesh.setMatrixAt(i, T.m);
      const v = l.v ?? 0.5;
      mesh.setColorAt(i, T.c.setRGB(0.78 + 0.3 * v, 0.84 + 0.26 * v, 0.7 + 0.3 * v));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.root.add(mesh);
    this.meshes.push(mesh);
  }

  buildStems(segs) {
    const T = this.tmp;
    const geo = new THREE.CylinderGeometry(0.75, 1, 1, 5, 1, true).translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, this.stemMat, segs.length);
    let n = 0;
    for (const [a, b, r] of segs) {
      T.d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const L = T.d.length();
      if (L < 1e-3) continue;
      T.q.setFromUnitVectors(T.up, T.d.multiplyScalar(1 / L));
      T.p.set(a[0], a[1], a[2]);
      T.m.compose(T.p, T.q, T.s.set(r, L, r));
      mesh.setMatrixAt(n++, T.m);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.root.add(mesh);
    this.meshes.push(mesh);
  }

  dispose() {
    this.clear();
    for (const m of this.mats.values()) {
      m.map?.dispose();
      m.dispose();
    }
    this.mats.clear();
    this.stemMat.dispose();
    this.root.removeFromParent();
  }
}
