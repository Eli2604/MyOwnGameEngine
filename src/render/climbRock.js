import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { prefetchHolds } from '../models/climbHolds.js';
import { rockSDF, sdfNormal, rockSpec, CLIMB_ROCK_FILE } from '../models/climbRock.js';
import { material } from './pbr.js';
import { gymWallGroup, gymWallMaterials } from './climbGymWall.js';
import { anchorOf } from '../ai/topRope.js';
import { sagOfSlack, sagPoints } from '../sim/lines.js';
import { lod } from './lod.js';
import { mat } from './materials.js';
import { objectModel, wantObjectFile, drawsFrom } from './objectFiles.js';
import { defineGenerator, entryDefaults } from '../objects/procedural.js';

/**
 * The climbing rocks drawn finely (models/climbRock.js): the face as a mesh of its SDF at a few
 * centimetres (surface nets over a grid sheared along the face, in a band in front of and
 * behind it), the rest of the rock (its back, sides, top) as a plain hull; a gym's wall with its
 * plywood face, resin holds in coloured routes and rope gear (render/climbGymWall.js).
 *
 * The drawing is a procedural region of the library object nature/rocks/climb-rock (its entry's part
 * Rock has gen { kind: 'climbFace' }; objects/procedural.js): the file is the source of what a rock is,
 * the placement's spec its parameters, and the region's generator (climbFaceGroup below) makes the
 * rock's group or the gym's wall. This module draws each world.climbRocks record from that file.
 *
 *   const r = new ClimbRockRenderer(parent);
 *   r.update(world)            // every frame: builds a rock's mesh the first time it is seen
 *   r.chalk(rec, holds)        // mark these holds (local) on that rock; [] clears
 */
drawsFrom(CLIMB_ROCK_FILE);

/**
 * Surface nets over a grid of the SDF: the grid's points p(i, j, k) = at(i, j, k), the field
 * f(p). Returns { positions, normals, indices } (Float32Array, Float32Array, Uint32Array).
 */
export function surfaceNets(f, at, nx, ny, nz, normal = null) {
  const N = nx * ny * nz;
  const val = new Float32Array(N);
  const P = new Float32Array(N * 3);
  const id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const q = at(i, j, k);
        const n = id(i, j, k);
        P[n * 3] = q[0];
        P[n * 3 + 1] = q[1];
        P[n * 3 + 2] = q[2];
        val[n] = f(q[0], q[1], q[2]);
      }
  // a vertex in each cell the surface crosses: the mean of where it crosses the cell's edges
  const cellV = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const corner = new Int32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let neg = 0;
        for (let c = 0; c < 8; c++) {
          const n = id(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1));
          corner[c] = n;
          if (val[n] < 0) neg++;
        }
        if (neg === 0 || neg === 8) continue;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (const [a, b] of E) {
          const va = val[corner[a]], vb = val[corner[b]];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          const A = corner[a] * 3, B = corner[b] * 3;
          sx += P[A] + (P[B] - P[A]) * t;
          sy += P[A + 1] + (P[B + 1] - P[A + 1]) * t;
          sz += P[A + 2] + (P[B + 2] - P[A + 2]) * t;
          cnt++;
        }
        cellV[cid(i, j, k)] = pos.length / 3;
        pos.push(sx / cnt, sy / cnt, sz / cnt);
      }
  // a quad for each grid edge the surface crosses, between the four cells round it
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, b, c, a, c, d);
    else idx.push(a, c, b, a, d, c);
  };
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const v0 = val[id(i, j, k)] < 0;
        // along x
        if (i < nx - 1 && j > 0 && k > 0 && v0 !== val[id(i + 1, j, k)] < 0)
          quad(cellV[cid(i, j - 1, k - 1)], cellV[cid(i, j, k - 1)], cellV[cid(i, j, k)], cellV[cid(i, j - 1, k)], v0);
        // along y
        if (j < ny - 1 && i > 0 && k > 0 && v0 !== val[id(i, j + 1, k)] < 0)
          quad(cellV[cid(i - 1, j, k - 1)], cellV[cid(i - 1, j, k)], cellV[cid(i, j, k)], cellV[cid(i, j, k - 1)], v0);
        // along z
        if (k < nz - 1 && i > 0 && j > 0 && v0 !== val[id(i, j, k + 1)] < 0)
          quad(cellV[cid(i - 1, j - 1, k)], cellV[cid(i, j - 1, k)], cellV[cid(i, j, k)], cellV[cid(i - 1, j, k)], v0);
      }
  const positions = new Float32Array(pos);
  const normals = new Float32Array(pos.length);
  for (let v = 0; v < pos.length; v += 3) {
    const n = normal ? normal(pos[v], pos[v + 1], pos[v + 2]) : [0, 1, 0];
    normals[v] = n[0];
    normals[v + 1] = n[1];
    normals[v + 2] = n[2];
  }
  return { positions, normals, indices: new Uint32Array(idx) };
}

/** The face of a rock as a mesh (local): a band of ±band m about its face, every `step` m. */
export function rockFaceMesh(spec, step = 0.03, band = 0.3) {
  // (drawn with the rock's own relief over it: swells, knobs and bedding a few centimetres deep, the
  // holds grown out of it, where a flat slab with clean spheres and pills read as an indoor wall;
  // the holds the climbers use are found on the plain field, models/climbRock.js extractHolds)
  const plain = rockSDF(spec);
  // (and the holds' clean shapes warped: the pills' straight edges and the spheres broken into lumpy
  // flakes and knobs, a few centimetres either way, so they read as the rock's own, not bolted-on
  // resin; where the climbers' hands go moves no more than that)
  const sdf = (x, y, z) => {
    const [wx, wy, wz] = rockWarp(x, y, z);
    return plain(x + wx, y + wy, z + wz) + rockRelief(x, y, z);
  };
  const t = Math.tan(spec.lean);
  const c = Math.cos(spec.lean);
  const nx = Math.ceil((spec.w + 0.2) / step) + 1;
  const ny = Math.ceil((spec.h + 0.2) / step) + 1;
  const nz = Math.ceil((2 * band) / step) + 1;
  // (sheared: z follows the face up the rock; s across the band along z, so the band is band·cos thick)
  const at = (i, j, k) => {
    const y = -0.1 + j * step;
    return [-spec.w / 2 - 0.1 + i * step, y, y * t - band / c + (k * step) / c];
  };
  return surfaceNets(sdf, at, nx, ny, nz, (x, y, z) => sdfNormal(sdf, x, y, z, step * 0.5));
}

/** The rest of the rock: its back, sides and top as a plain hull (the face is the fine mesh's). */
function hullGeometry(spec) {
  const t = Math.tan(spec.lean);
  const w = spec.w / 2, h = spec.h, D = spec.depth / Math.cos(spec.lean);
  const back = -0.12; // (just behind the face: the fine mesh covers the front)
  const v = [
    [-w, 0, back], [w, 0, back], [w, h, h * t + back], [-w, h, h * t + back],
    [-w, 0, -D], [w, 0, -D], [w, h, h * t - D], [-w, h, h * t - D],
  ];
  const faces = [
    [1, 5, 6, 2], // right side (+x)
    [4, 0, 3, 7], // left side
    [3, 2, 6, 7], // top
    [5, 4, 7, 6], // back
  ];
  const pos = [];
  for (const f of faces) for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...v[f[k]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// (the material library's rock: the scanned set, triplanar on the rock's own frame)
const ROCK_MAT = () => material('rock', { color: '#a39d92', scale: 0.6, space: 'object' });

// ---- the climbing surfaces: the procedural region 'climbFace' of nature/rocks/climb-rock
// (objects/procedural.js): the placement's params are the rock's spec (models/climbRock.js rockSpec);
// with none, the entry's params make it. A gym's wall (surface 'gym') is render/climbGymWall.js's.
let ROCK_M = null,
  GYM_M = null;
function specOf(ctx) {
  const p = ctx.params ?? {};
  if (typeof p.w === 'number' && typeof p.h === 'number' && Array.isArray(p.features) && Number.isFinite(p.lean)) return p;
  return rockSpec({ ...entryDefaults(ctx.entry), ...p });
}
function climbFaceGroup(spec) {
  if (spec.surface === 'gym') return gymWallGroup({ spec, origin: [0, 0, 0] }, (GYM_M ??= gymWallMaterials()));
  const g = new THREE.Group();
  ROCK_M ??= ROCK_MAT();
  const m = rockFaceMesh(spec);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
  geo.setIndex(new THREE.BufferAttribute(m.indices, 1));
  const face = new THREE.Mesh(geo, ROCK_M);
  face.castShadow = face.receiveShadow = true;
  g.add(face);
  const hull = new THREE.Mesh(hullGeometry(spec), ROCK_M);
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);
  return g;
}
const hashN = (i, j, k) => {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5;
};
function vnoise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const fx = s(x - i), fy = s(y - j), fz = s(z - k);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hashN(i, j, k), hashN(i + 1, j, k), fx), l(hashN(i, j + 1, k), hashN(i + 1, j + 1, k), fx), fy), l(l(hashN(i, j, k + 1), hashN(i + 1, j, k + 1), fx), l(hashN(i, j + 1, k + 1), hashN(i + 1, j + 1, k + 1), fx), fy), fz);
}
/** The warp of the face's holds (m): a few centimetres, at a few per metre (rockFaceMesh). */
export function rockWarp(x, y, z) {
  const a = 0.05;
  return [a * vnoise3(x * 7.3 + 3.1, y * 7.3, z * 7.3), a * vnoise3(x * 7.3, y * 7.3 + 9.7, z * 7.3), a * vnoise3(x * 7.3, y * 7.3, z * 7.3 + 5.3)];
}
/** The rock's relief over its plain face (m, added to the SDF): broad swells, knobs, and bedding planes across it. */
export function rockRelief(x, y, z) {
  const swell = 0.05 * vnoise3(x * 0.9, y * 0.9, z * 0.9);
  const knobs = 0.018 * vnoise3(x * 3.7 + 11, y * 3.7, z * 3.7);
  const bed = 0.006 * Math.sin(y * 11 + 3 * vnoise3(x * 0.6, y * 0.6 + 5, z * 0.6));
  return swell + knobs + bed;
}

defineGenerator('climbFace', (_gen, ctx) => climbFaceGroup(specOf(ctx)));

export class ClimbRockRenderer {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'climbRocks';
    parent.add(this.root);
    this.made = new Map(); // rec → group
    this.chalkMat = new THREE.MeshBasicMaterial({ color: '#f4f1e8' });
    this.chalkGeo = new THREE.SphereGeometry(0.012, 6, 4);
  }
  /** Each rock's group: placed and turned as its object, drawn from the library object's procedural region. */
  groupOf(rec) {
    let g = this.made.get(rec);
    if (g) return g;
    // (its holds found off the main thread meanwhile: models/climbHolds.js)
    prefetchHolds(rec);
    g = new THREE.Group();
    const M = new THREE.Matrix4();
    const R = rec.R ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
    M.set(R[0], R[1], R[2], rec.origin[0], R[3], R[4], R[5], rec.origin[1], R[6], R[7], R[8], rec.origin[2], 0, 0, 0, 1);
    g.matrixAutoUpdate = false;
    g.matrix.copy(M);
    g.matrixWorldNeedsUpdate = true;
    g.userData.chalk = new THREE.Group();
    g.add(g.userData.chalk);
    // (the face, its holds and its gear from the file's region, with this rock's spec; in a page the
    // file arrives a moment after the prop)
    const file = rec.object ?? CLIMB_ROCK_FILE;
    // (a coating's face, FEAT-309: the wall is the object's own, its ivy render/ivy.js's; no rock drawn, only the chalk)
    if (rec.coating) {
      this.root.add(g);
      this.made.set(rec, g);
      return g;
    }
    const mount = () => {
      if (g.userData.model) return true;
      const F = objectModel(file, { params: rec.spec });
      if (!F) return false;
      g.userData.model = F;
      g.add(F.group);
      return true;
    };
    if (!mount()) wantObjectFile(file).then(mount).catch((e) => console.warn('climb rock file', file, e?.message ?? e));
    this.root.add(g);
    this.made.set(rec, g);
    return g;
  }
  update(world) {
    const rocks = world?.climbRocks ?? [];
    for (const rec of rocks) this.groupOf(rec);
    this.ropes(world, rocks);
    for (const [rec, g] of this.made)
      if (!rocks.includes(rec)) {
        this.root.remove(g);
        g.traverse((o) => o.geometry?.dispose?.());
        this.made.delete(rec);
      }
  }

/**
   * The top ropes (ai/topRope.js): from each tied-in climber's harness (his hips: an AI climber's
   * m.onRock.pose, yours rec.playerRope) up to the anchor over his lane and back down the face to
   * his belayer at its foot; an anchor bolt on the top over each lane of a roped rock.
   */
  ropes(world, rocks) {
    // (the ropes as thin tubes, a cylinder per straight stretch: a line was a pixel wide at any distance)
    if (!this.ropeMesh) {
      const geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0);
      this.ropeMesh = new THREE.InstancedMesh(geo, mat('rope', { color: 0xffffff, rough: 0.75, maps: false }), 256);
      cullDynamic(this.ropeMesh);
      this.ropeMesh.castShadow = true;
      this.root.add(this.ropeMesh);
      this.ropeTmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), a: new THREE.Vector3(), d: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), s: new THREE.Vector3(), c: new THREE.Color() };
    }
    const I = this.ropeMesh, T = this.ropeTmp;
    let n = 0;
    const seg = (a, b, col = '#d8462a', r = 0.0055) => {
      if (n >= I.count) return;
      T.a.set(a[0], a[1], a[2]);
      T.d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const L = T.d.length();
      if (L < 1e-4) return;
      T.q.setFromUnitVectors(T.up, T.d.multiplyScalar(1 / L));
      // (no thinner than about a pixel from the camera: a 1 cm rope 10 m off breaks into dots)
      const C = lod.cam;
      if (C) r = Math.max(r, 0.0007 * Math.hypot(a[0] + (b[0] - a[0]) / 2 - C[0], a[1] + (b[1] - a[1]) / 2 - C[1], a[2] + (b[2] - a[2]) / 2 - C[2]));
      T.s.set(r, L, r);
      T.m.compose(T.a, T.q, T.s);
      I.setMatrixAt(n, T.m);
      I.setColorAt(n, T.c.set(col));
      n++;
    };
    const Wof = (rec) => {
      const R = rec.R ?? [1, 0, 0, 0, 1, 0, 0, 0, 1], o = rec.origin;
      return (q) => [o[0] + R[0] * q[0] + R[1] * q[1] + R[2] * q[2], o[1] + R[3] * q[0] + R[4] * q[1] + R[5] * q[2], o[2] + R[6] * q[0] + R[7] * q[1] + R[8] * q[2]];
    };
    const COLS = ['#d8462a', '#2a7fd8', '#e3b21f', '#3aa35a'];
    const roped = [];
    for (const m of world?.enemies ?? []) if (m.onRock?.rope && m.onRock.pose?.hips) roped.push({ rec: m.onRock.rec, x: m.onRock.lane.x, hips: m.onRock.pose.hips, anchor: m.onRock.rope.anchor, rope: m.onRock.rope });
    for (const rec of rocks) if (rec.playerRope) roped.push({ rec, ...rec.playerRope });
    const used = new Set();
    for (const r of roped) {
      const W = Wof(r.rec);
      const col = COLS[Math.abs(Math.round(r.x * 3)) % COLS.length];
      used.add(`${r.rec.origin.join()}|${r.x.toFixed(2)}`);
      const hips = [r.hips[0], r.hips[1] - 0.05, r.hips[2]];
      if (r.rope?.auto) {
        // an auto-belay: its strap from the box on the top down to his harness
        const S = r.rec.spec;
        seg(hips, W([r.x, S.h + 0.1, S.h * Math.tan(S.lean) + 0.15]), '#1f3f8f', 0.012);
        continue;
      }
      const belay = r.rope?.belayer ?? W([r.anchor[0] + 0.5, 0.9, 1.6]);
      // (the belayer's hands on it, sim/climbGym.js belayHands: up the strand into his guide hand, through the device,
      // his brake hand, the slack down to its pile by his foot; FEAT-306)
      const H = r.rope?.hands;
      const through = (a) => {
        seg(a, H.guide, col);
        seg(H.guide, H.device, col);
        seg(H.device, H.brake, col);
        seg(H.brake, H.tail, col);
      };
      if (r.rope?.lead) {
        // on lead: from his harness down through the quickdraws he has clipped, to his belayer
        const via = (r.rope.via ?? []).slice().reverse().map(W);
        let a = hips;
        for (const q of via) {
          seg(a, q, col);
          a = q;
        }
        if (H) {
          through(a);
          continue;
        }
        // (the belayer pays out a little slack: it hangs in a bight from the lowest clip to his device: sim/lines.js)
        const L = Math.hypot(belay[0] - a[0], belay[1] - a[1], belay[2] - a[2]);
        const P = sagPoints(a, belay, Math.min(0.6, sagOfSlack(L, r.rope.slack ?? 0.3)), 6);
        for (let k = 1; k < P.length; k++) seg(P[k - 1], P[k], col);
        continue;
      }
      const A = W(r.anchor);
      seg(hips, A, col);
      if (H) through(A);
      else seg(A, belay, col);
    }
    // the top ropes no one is on: both strands down from the anchor to the floor, coiled at its foot
    for (const rec of rocks) {
      const S = rec.spec;
      if (S.surface !== 'gym' || !S.routes) continue;
      const W = Wof(rec);
      for (const rt of S.routes) {
        if (used.has(`${rec.origin.join()}|${rt.u.toFixed(2)}`)) continue;
        if (S.belay === 'top rope') {
          const A = anchorOf(S, rt.u);
          const col = COLS[Math.abs(Math.round(rt.u * 3)) % COLS.length];
          seg(W([A[0] - 0.03, 0.05, 0.45]), W(A), col);
          seg(W(A), W([A[0] + 0.05, 0.05, 0.55]), col);
        } else if (S.belay === 'auto-belay') {
          // its strap hooked low on the wall, ready
          const top = W([rt.u, S.h + 0.1, S.h * Math.tan(S.lean) + 0.15]);
          seg(W([rt.u + 0.35, 1.1, 0.06]), top, '#1f3f8f', 0.012);
        }
      }
    }
    I.count = Math.max(0, n);
    I.instanceMatrix.needsUpdate = true;
    if (I.instanceColor) I.instanceColor.needsUpdate = true;
    I.visible = n > 0;
  }
  /** Chalk on these holds (local points) of a rock. */
  chalk(rec, holds) {
    const g = this.groupOf(rec);
    const C = g.userData.chalk;
    while (C.children.length) C.remove(C.children[0]);
    for (const h of holds ?? []) {
      const m = new THREE.Mesh(this.chalkGeo, this.chalkMat);
      m.position.set(h.p[0] + h.n[0] * 0.006, h.p[1] + h.n[1] * 0.006, h.p[2] + h.n[2] * 0.006);
      C.add(m);
    }
  }
}
