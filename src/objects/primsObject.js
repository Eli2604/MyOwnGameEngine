/**
 * A project model's prims (models/*.js build: the boxes, cylinders, capsules, spheres, ellipsoids, cones, gables and
 * prisms the world voxelises) as an Object3D, for objects/bakedObjects.js to bake into a library object (FEAT-177):
 * not rewritten, read. A part's prims drawn as their exact shapes; a part with a carve (a doorway, a window cut out of
 * a wall) or a shape with no exact form (custom, columns) drawn as the world draws its voxels (render/mesher.js
 * meshChunk, sharp), at a voxel fine enough for its size.
 *
 * Node or a browser.
 */
import * as THREE from 'three';
import { insideFn } from '../models/voxelizer.js';
import { MATERIALS, MAT } from '../sim/materials.js';
import { meshChunk } from '../render/mesher.js';
import { bakeMaterial } from './library.js';

const TAU = Math.PI * 2;

/** A sim material as one an object's part is made of (models/modelLibrary.js PART_MATERIALS). */
const AS_PART = {
  bark: 'wood', deadWood: 'wood', twigs: 'wood', willow: 'wood', shingles: 'wood', leaves: 'wood', needles: 'wood', grass: 'wood', straw: 'wood',
  tiles: 'ceramic', ashlar: 'stone', hillRock: 'stone', soil: 'stone', quarrySand: 'stone', forgeCoal: 'stone', charcoal: 'stone', marble: 'stone', granite: 'stone',
  water: 'glass', gasoline: 'steel', propane: 'steel', cable: 'rubber', ceilingTile: 'plaster', iron: 'steel', gunmetal: 'steel', lead: 'steel', wax: 'wax',
};
const PART_SET = new Set(['wood', 'oak', 'pine', 'plastic', 'rubber', 'foam', 'fabric', 'cotton', 'polyester', 'paper', 'wax', 'steel', 'aluminium', 'copper', 'brass', 'glass', 'ceramic', 'stone', 'sandstone', 'concrete', 'brick', 'plaster', 'skin', 'bone']);
export const partMaterial = (m) => (PART_SET.has(m) ? m : AS_PART[m] ?? 'wood');

/** A prim's colour: its own, else its material's. */
export function primColor(p) {
  const c = p.color ?? MATERIALS[MAT[p.material]]?.color ?? [0.6, 0.6, 0.6];
  return new THREE.Color(c[0], c[1], c[2]);
}

const title = (s) => String(s ?? 'Body').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
const EXACT = new Set(['box', 'cylinder', 'capsule', 'sphere', 'ellipsoid', 'cone', 'gable', 'prism']);

/** A prim as a mesh (its exact shape), or null. */
function primMesh(p, material, seg = 16, capsule = true, open = false) {
  const v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let m = null;
  if (p.shape === 'box') {
    const s = [0, 1, 2].map((k) => Math.max(1e-3, p.max[k] - p.min[k]));
    m = new THREE.Mesh(new THREE.BoxGeometry(...s), material);
    m.position.set(...[0, 1, 2].map((k) => (p.min[k] + p.max[k]) / 2));
  } else if (p.shape === 'cylinder' || p.shape === 'capsule') {
    v.set(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
    const len = v.length();
    const n = Math.max(6, Math.min(seg, Math.round(p.r * 120)));
    if (len < 1e-4) m = new THREE.Mesh(new THREE.SphereGeometry(p.r, n, Math.max(4, n >> 1)), material);
    else m = new THREE.Mesh(p.shape === 'capsule' && capsule ? new THREE.CapsuleGeometry(p.r, len, Math.max(2, n >> 2), n) : new THREE.CylinderGeometry(p.r1 ?? p.r, p.r, len, n, 1, open), material);
    m.position.set((p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2);
    if (len >= 1e-4) m.quaternion.setFromUnitVectors(up, v.normalize());
  } else if (p.shape === 'sphere' || p.shape === 'ellipsoid') {
    const r = Array.isArray(p.r) ? p.r : [p.r, p.r, p.r];
    const n = Math.max(8, Math.min(seg + 4, Math.round(Math.max(...r) * 80)));
    m = new THREE.Mesh(new THREE.SphereGeometry(1, n, Math.max(5, n >> 1)), material);
    m.position.set(...p.c);
    m.scale.set(...r);
  } else if (p.shape === 'cone') {
    const n = Math.max(8, Math.min(seg + 4, Math.round(p.r * 80)));
    m = new THREE.Mesh(new THREE.ConeGeometry(p.r, p.height, n), material);
    m.position.set(p.base[0], p.base[1] + p.height / 2, p.base[2]);
  } else if (p.shape === 'gable') {
    // (a roof's prism along x, its ridge over z 0; along z: x0, x1 its z bounds)
    const sh = new THREE.Shape([new THREE.Vector2(-p.half, 0), new THREE.Vector2(p.half, 0), new THREE.Vector2(0, p.rise)]);
    const g = new THREE.ExtrudeGeometry(sh, { depth: p.x1 - p.x0, bevelEnabled: false });
    m = new THREE.Mesh(g, material);
    // (the shape's x across, y up, extruded along z: turned so its length runs along x, or kept along z)
    if (p.along === 'z') m.position.set(0, p.y0, p.x0);
    else {
      m.rotation.y = Math.PI / 2;
      m.position.set(p.x0, p.y0, 0);
    }
  } else if (p.shape === 'prism') {
    const sh = new THREE.Shape(p.poly.map(([x, z]) => new THREE.Vector2(x, z)));
    if (p.hole) sh.holes.push(new THREE.Path(p.hole.map(([x, z]) => new THREE.Vector2(x, z))));
    m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: p.y1 - p.y0, bevelEnabled: false, curveSegments: 6 }), material);
    // (shape (x, z) extruded along its third axis: that axis made y, a mirror the bake turns the right way out)
    m.matrixAutoUpdate = false;
    m.matrix.set(1, 0, 0, 0, 0, 0, 1, p.y0, 0, 1, 0, 0, 0, 0, 0, 1);
  }
  return m;
}

/** Prims as the world's voxels, meshed (render/mesher.js, sharp): a mesh a colour, in a group. */
function voxelGroup(prims, h, matOf) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const F = prims.map((p) => {
    try {
      return insideFn(p, h);
    } catch {
      return null;
    }
  });
  prims.forEach((p, k) => {
    if (!F[k] || p.mode === 'carve' || p.mode === 'replace' || p.mode === 'finish') return;
    for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], F[k].bounds[0][a])), (hi[a] = Math.max(hi[a], F[k].bounds[1][a]));
  });
  const G = new THREE.Group();
  if (!(lo[0] <= hi[0])) return G;
  const n = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / h) + 1);
  const N = n[0] * n[1] * n[2];
  if (N > 6e6) throw new Error(`${N} voxels: too big to mesh`);
  const cell = new Uint16Array(N);
  const keys = [null];
  const keyOf = new Map();
  const id = (p) => {
    const c = primColor(p);
    const k = `${p.material}|${c.getHexString()}`;
    if (!keyOf.has(k)) keyOf.set(k, keys.push({ material: p.material, color: c }) - 1);
    return keyOf.get(k);
  };
  prims.forEach((p, k) => {
    const f = F[k];
    if (!f || p.mode === 'finish' || (p.fill != null && p.fill < 0.3)) return;
    const val = p.mode === 'carve' ? 0 : id(p);
    const a0 = [0, 1, 2].map((a) => Math.max(0, Math.floor((f.bounds[0][a] - lo[a]) / h)));
    const a1 = [0, 1, 2].map((a) => Math.min(n[a] - 1, Math.ceil((f.bounds[1][a] - lo[a]) / h)));
    for (let z = a0[2]; z <= a1[2]; z++)
      for (let y = a0[1]; y <= a1[1]; y++)
        for (let x = a0[0]; x <= a1[0]; x++) {
          if (!f.test(lo[0] + (x + 0.5) * h, lo[1] + (y + 0.5) * h, lo[2] + (z + 0.5) * h)) continue;
          const i = x + n[0] * (y + n[1] * z);
          if (p.mode === 'fill' && cell[i]) continue;
          if (p.mode === 'replace' && !cell[i]) continue;
          cell[i] = val;
        }
  });
  const sample = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2] ? 0 : cell[x + n[0] * (y + n[1] * z)]);
  const M = meshChunk(sample, [-1, -1, -1, n[0], n[1], n[2]], { sharpOf: () => 1, h });
  if (!M) return G;
  // a geometry a key: its faces by their material (fmat: a face a quad's two triangles)
  const tris = new Map();
  for (let t = 0; t < M.idx.length / 3; t++) {
    const k = M.fmat[t] ?? M.mat[M.idx[t * 3]];
    if (!tris.has(k)) tris.set(k, []);
    tris.get(k).push(M.idx[t * 3], M.idx[t * 3 + 1], M.idx[t * 3 + 2]);
  }
  const pos = new THREE.BufferAttribute(Float32Array.from(M.pos, (v, i) => v + lo[i % 3] + 0.5 * h), 3);
  for (const [k, idx] of tris) {
    const key = keys[k] ?? keys[1];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', pos);
    g.setIndex(idx);
    G.add(new THREE.Mesh(g, matOf(key.material, key.color)));
  }
  return G;
}

/**
 * A model's prims as an Object3D: { root, parts: [[name, Group]], material: { part: material } }.
 * o: open: true (a cylinder's ends left open: a tree's limbs, their ends in the next), capsule: false (a capsule as a
 * cylinder), partOf(prim, i) → a part's name (else its material's), skip(prim, i) → left out, h: the voxel for a part drawn as
 * voxels (else by its size), voxel: true (every part as voxels), seg: a round prim's sides at most.
 */
export function primsObject(prims, o = {}) {
  const root = new THREE.Group();
  const mats = new Map();
  const matOf = (material, color) => {
    const k = `${material}|${color.getHexString()}`;
    if (!mats.has(k)) mats.set(k, bakeMaterial({ color, metalness: /steel|aluminium|brass|copper|iron/.test(material) ? 0.6 : 0, transparent: material === 'glass' || material === 'water', opacity: material === 'glass' ? 0.45 : material === 'water' ? 0.7 : 1 }));
    return mats.get(k);
  };
  const byPart = new Map();
  prims.forEach((p, i) => {
    if (!p?.shape || o.skip?.(p, i)) return;
    if (p.mode !== 'carve' && p.mode !== 'replace' && p.mode !== 'finish' && !p.material) return;
    const name = p.mode === 'carve' || p.mode === 'replace' || p.mode === 'finish' ? null : o.partOf?.(p, i) ?? title(p.material);
    if (name == null) {
      // (a carve cuts every part laid before it)
      for (const L of byPart.values()) L.push(p);
      return;
    }
    if (!byPart.has(name)) byPart.set(name, []);
    byPart.get(name).push(p);
  });
  const parts = [], material = {};
  for (const [name, list] of byPart) {
    const g = new THREE.Group();
    g.name = name;
    root.add(g);
    parts.push([name, g]);
    const solid = list.filter((p) => p.mode !== 'carve' && p.mode !== 'replace' && p.mode !== 'finish');
    if (!solid.length) continue;
    // (its material: the one most of its prims are of)
    const count = {};
    for (const p of solid) count[p.material] = (count[p.material] ?? 0) + 1;
    material[name] = partMaterial(Object.entries(count).sort((a, b) => b[1] - a[1])[0][0]);
    const voxel = o.voxel || list.some((p) => !EXACT.has(p.shape) || p.mode === 'carve' || p.mode === 'replace');
    if (voxel) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const p of solid) {
        try {
          const b = insideFn(p, 0.05).bounds;
          for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], b[0][a])), (hi[a] = Math.max(hi[a], b[1][a]));
        } catch {
          /* a shape it cannot say */
        }
      }
      const size = Math.max(...[0, 1, 2].map((a) => hi[a] - lo[a]));
      g.add(voxelGroup(list, o.h ?? Math.max(0.1, Math.min(0.35, size / 40)), matOf));
    } else for (const p of solid) {
      const m = primMesh(p, matOf(p.material, primColor(p)), o.seg, o.capsule !== false, !!o.open);
      if (m) g.add(m);
    }
  }
  return { root, parts, material };
}

/** A built model: { type, params } built as the world builds it (its default parameters and the given ones), seeded. */
export async function buildModel(type, params = {}, h = 0.05) {
  const { MODELS, resolveParams } = await import('../models/index.js');
  const M = MODELS[type];
  if (!M) throw new Error(`no model ${type}`);
  let seed = ((params.seed ?? 1) * 7919 + 17) >>> 0;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  return M.build(resolveParams(M, params), { h, rng });
}

export { TAU };
