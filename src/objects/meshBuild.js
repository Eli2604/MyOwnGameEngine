/**
 * A designed object's mesh (objects/design.js: { pos, idx, reg, regions }) put together from pieces: a model built
 * by code (the frigate of the intro movie: objects/shipObject.js; the kraken was, its file now the source: render/fileModels.js) baked into an
 * object of the 📦 Objects library, each piece in its region (its name, colour and sim material: a part of the object).
 *
 *   const M = new MeshBuild();
 *   const hull = M.region('Hull', '#3a2a1c', 'oak', { phys: { role: 'body' } });
 *   M.geometry(threeGeometry, hull, matrix4?)      a three.js geometry (welded by position), its triangles in a region
 *   M.triangles(flatXYZ, indices, regionOf, uv?)   raw triangles; regionOf: a region, or (t, a, b, c) → a region; uv: a
 *                                                  flat u, v a vertex (a flag's cloth: its region's own map), else 0, 0
 *   M.mesh() → { pos, idx, reg, regions, col: null, uv (null when none was given), texture: null }
 *
 * Node or a browser (three.js only).
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export class MeshBuild {
  constructor() {
    this.P = [];
    this.I = [];
    this.R = [];
    this.U = [];
    this.hasUv = false;
    this.regions = [];
    this.byName = new Map();
  }

  /** A region by name (made the first time): its index. extra: { phys, look, … } kept on it. */
  region(name, color, material, extra = {}) {
    if (!this.byName.has(name)) {
      this.byName.set(name, this.regions.length);
      this.regions.push({ name, color, material, ...extra });
    }
    return this.byName.get(name);
  }

  /** Raw triangles: pos flat xyz, idx (or null: in threes), region (a number, or a function of the triangle). */
  triangles(pos, idx, region, uv = null) {
    const base = this.P.length / 3;
    for (let i = 0; i < pos.length; i++) this.P.push(pos[i]);
    if (uv) this.hasUv = true;
    for (let i = 0; i < (pos.length / 3) * 2; i++) this.U.push(uv ? uv[i] : 0);
    const I = idx ?? Array.from({ length: pos.length / 3 }, (_, i) => i);
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (a === b || b === c || a === c) continue;
      // (none that has no area: a point where a hull's ends close)
      const ax = pos[b * 3] - pos[a * 3], ay = pos[b * 3 + 1] - pos[a * 3 + 1], az = pos[b * 3 + 2] - pos[a * 3 + 2];
      const bx = pos[c * 3] - pos[a * 3], by = pos[c * 3 + 1] - pos[a * 3 + 1], bz = pos[c * 3 + 2] - pos[a * 3 + 2];
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
      if (cx * cx + cy * cy + cz * cz < 1e-14) continue;
      this.I.push(base + a, base + b, base + c);
      this.R.push(typeof region === 'function' ? region(t / 3, a, b, c) : region);
    }
    return this;
  }

  /** A three.js geometry (welded by position first), moved by matrix (a Matrix4) if given, into region. */
  geometry(geo, region, matrix = null) {
    let g = geo.index ? geo.clone() : geo.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g = mergeVertices(g, 1e-5);
    if (matrix) g.applyMatrix4(matrix);
    this.triangles(g.getAttribute('position').array, g.index ? g.index.array : null, region);
    g.dispose();
    return this;
  }

  /** How many triangles so far. */
  get count() {
    return this.R.length;
  }

  /** The designed mesh (objects/design.js's form). */
  mesh() {
    return { pos: Float32Array.from(this.P), idx: Uint32Array.from(this.I), reg: Uint8Array.from(this.R), regions: this.regions.map((r) => ({ ...r })), col: null, uv: this.hasUv ? Float32Array.from(this.U) : null, texture: null };
  }
}

/** A tapered round bar from a to b ([x, y, z]), radius r0 at a, r1 at b, sides round it: a three.js geometry. */
export function bar(a, b, r0, r1 = r0, sides = 8, caps = true) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r1, r0, Math.max(1e-4, len), sides, 1, !caps);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1)));
  return g;
}

/** A box of size [x, y, z] at centre c, turned by q (a Quaternion) if given. */
export function block(size, c, q = null) {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...c), q ?? new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
  return g;
}

/** '#rrggbb' of [r, g, b] (0..1). */
export const hexOf = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');

/**
 * The mesh moved so its base's middle is at the origin (its lowest on y = 0, its middle across x and z at 0): what a
 * library entry's 'base' pivot does when it is placed (models/meshTools.js entryMatrix), done here, so the rig fitted
 * or laid on it is where its mesh is when read back. → the offset added [dx, dy, dz].
 */
export function centreOnBase(m) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3) for (let a = 0; a < 3; a++) (mn[a] = Math.min(mn[a], m.pos[i + a])), (mx[a] = Math.max(mx[a], m.pos[i + a]));
  const d = [-(mn[0] + mx[0]) / 2, -mn[1], -(mn[2] + mx[2]) / 2].map((v) => Math.round(v * 1e4) / 1e4);
  for (let i = 0; i < m.pos.length; i += 3) for (let a = 0; a < 3; a++) m.pos[i + a] += d[a];
  return d;
}
