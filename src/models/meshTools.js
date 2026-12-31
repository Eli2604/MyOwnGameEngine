/**
 * Real 3D files into the world (PLAN2 L): reading a glTF / GLB or OBJ (with its .bin, .mtl and
 * textures, when they come with it), an STL, a PLY (a mesh; a PLY of points only is marked as a point
 * cloud for objects/scan.js to mesh) or an FBX, with three.js's loaders, its parts (a mesh, or a material of
 * one), turning it the way the object editor says (up axis, quarter turns, scale or real height,
 * the pivot at its base), and its solid shape from the mesh: cells (which part fills each), and
 * its convex hull. library/models/imported.json builds a world object from that shape (objects/modelLibrary.js
 * keeps it on the library entry). Runs in node too (the tests read the fixtures in test/fixtures).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { encodeCells, guessMaterial, normalizeEntry, newId, toBase64 } from '../objects/modelLibrary.js';
import { matUnique } from '../render/materials.js';
import { patchesOf } from '../render/shaderPatch.js';

/** The files a model can be read from (the one read), and those that may come with it. */
export const MODEL_EXT = ['glb', 'gltf', 'obj', 'fbx', 'ply', 'stl'];
export const EXTRA_EXT = ['bin', 'mtl', 'png', 'jpg', 'jpeg', 'webp', 'ktx2'];
export const ext = (name) => String(name).toLowerCase().split('.').pop();

const bytes = (d) => (d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
const text = (d) => (typeof d === 'string' ? d : new TextDecoder().decode(bytes(d)));
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bin: 'application/octet-stream', mtl: 'text/plain', gltf: 'model/gltf+json', glb: 'model/gltf-binary', obj: 'text/plain' };

/** A glTF's own JSON and its loader's associations, by the scene read from it (objects/textures.js finds a material's image by them). */
export const GLTF_INFO = new WeakMap();

/** Which of the files is the model (a .glb, else a .gltf, an .obj, an .fbx, a .ply, an .stl), or null. */
export function mainFile(files) {
  for (const e of MODEL_EXT) {
    const f = files.find((q) => ext(q.name) === e);
    if (f) return f;
  }
  return null;
}

/**
 * A loading manager that finds the files a model names (its .bin, textures, .mtl) among those
 * given: by their name, wherever the model says they are. In a browser as object URLs, in node
 * as data URLs. → { manager, done() } (done frees the URLs).
 */
function fileManager(files) {
  const urls = new Map();
  const made = [];
  const browser = typeof document !== 'undefined' && typeof URL.createObjectURL === 'function';
  for (const f of files) {
    const b = bytes(f.data);
    const type = MIME[ext(f.name)] ?? 'application/octet-stream';
    let u;
    if (browser) {
      u = URL.createObjectURL(new Blob([b], { type }));
      made.push(u);
    } else u = `data:${type};base64,${toBase64(b)}`;
    urls.set(f.name.toLowerCase(), u);
  }
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
    const base = decodeURIComponent(url.split(/[?#]/)[0].split(/[\\/]/).pop() ?? '').toLowerCase();
    return urls.get(base) ?? url;
  });
  return { manager, done: () => made.forEach((u) => URL.revokeObjectURL(u)) };
}

/**
 * Read a model from its files: [{ name, data (ArrayBuffer, Uint8Array or text) }]. → its scene
 * (an Object3D), as the file has it. Throws when there is no model among them, or it cannot be read.
 */
/** Its skinned meshes as plain ones in their rest pose (their bones left as empty nodes). */
function unskin(root) {
  const list = [];
  root.traverse((o) => o.isSkinnedMesh && list.push(o));
  for (const sm of list) {
    const m = new THREE.Mesh(sm.geometry, sm.material);
    m.name = sm.name;
    m.position.copy(sm.position);
    m.quaternion.copy(sm.quaternion);
    m.scale.copy(sm.scale);
    m.userData = sm.userData;
    sm.parent.add(m);
    sm.parent.remove(sm);
  }
}
/**
 * A file of the model pipeline (FEAT-330, objects/meshOpt.js: quantised, its dequantising move on its mesh node) read
 * back as the file it was made from: float attributes, the move baked into the points, every node at rest. So what reads
 * a model's arrays (the editor, the shape's cells, the levels made from it) sees the same numbers as before.
 */
function dequantize(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const meshes = [];
  root.traverse((o) => o.isMesh && meshes.push(o));
  for (const m of meshes) {
    const g = m.geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      const a = g.attributes[name];
      if (a.array instanceof Float32Array && !a.normalized && !a.isInterleavedBufferAttribute) continue;
      if (/^skin/.test(name)) continue;
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = a.getComponent(i, k);
      g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
    }
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    g.boundingBox = g.boundingSphere = null;
    m.geometry = g;
  }
  root.traverse((o) => o !== root && (o.position.set(0, 0, 0), o.quaternion.identity(), o.scale.set(1, 1, 1)));
  root.updateMatrixWorld(true);
}
/** A .glb's json chunk, parsed. */
const glbJson = (ab) => JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 20, new DataView(ab).getUint32(12, true))));
/** A .glb's bytes with its images, textures and samplers left out (and its materials' references to them). */
function glbWithoutImages(ab) {
  const dv = new DataView(ab);
  if (dv.getUint32(0, true) !== 0x46546c67) return ab;
  const jl = dv.getUint32(12, true);
  const J = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 20, jl)));
  if (!J.images?.length) return ab;
  delete J.images;
  delete J.textures;
  delete J.samplers;
  for (const M of J.materials ?? []) {
    for (const k of ['normalTexture', 'occlusionTexture', 'emissiveTexture']) delete M[k];
    if (M.pbrMetallicRoughness) for (const k of ['baseColorTexture', 'metallicRoughnessTexture']) delete M.pbrMetallicRoughness[k];
  }
  let js = new TextEncoder().encode(JSON.stringify(J));
  const pad = (4 - (js.length % 4)) % 4;
  const rest = new Uint8Array(ab, 20 + jl);
  const out = new Uint8Array(20 + js.length + pad + rest.length);
  const o = new DataView(out.buffer);
  o.setUint32(0, 0x46546c67, true);
  o.setUint32(4, 2, true);
  o.setUint32(8, out.length, true);
  o.setUint32(12, js.length + pad, true);
  o.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  out.fill(0x20, 20 + js.length, 20 + js.length + pad);
  out.set(rest, 20 + js.length + pad);
  return out.buffer;
}
export async function parseModel(files) {
  const main = mainFile(files);
  if (!main) throw new Error('No .glb, .gltf, .obj, .fbx, .ply or .stl among the files');
  const { manager, done } = fileManager(files);
  try {
    const e = ext(main.name);
    if (e === 'glb' || e === 'gltf') {
      const b = bytes(main.data);
      let ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      // (node has no image decoder: a .glb's images left out there; its regions' maps are read from its bytes, objects/glb.js,
      // by the file's own json: GLTF_INFO keeps that one, its images and textures in it, objects/textures.js regionMaps)
      let json = null;
      if (e === 'glb' && typeof createImageBitmap === 'undefined' && typeof document === 'undefined') {
        const lean = glbWithoutImages(ab);
        if (lean !== ab) (json = glbJson(ab)), (ab = lean);
      }
      const gltf = await new GLTFLoader(manager).parseAsync(e === 'glb' ? ab : text(main.data), '');
      const root = gltf.scene;
      root.name ||= main.name;
      GLTF_INFO.set(root, { json: json ?? gltf.parser.json, associations: gltf.parser.associations });
      // (a rigged object exported here, objects/riggedGlb.js: its mesh as it stands; the world skins it again from its rig)
      if (gltf.parser.json.scenes?.[0]?.extras?.fireSim) unskin(root);
      // (an optimised file of the library, FEAT-330: its numbers as the file it was made from)
      if (gltf.parser.json.asset?.extras?.optimized) dequantize(root);
      // (its textures load after this: the manager waits for them in a browser)
      return root;
    }
    if (e === 'stl' || e === 'ply') {
      const b = bytes(main.data);
      const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      const geo = e === 'stl' ? new STLLoader(manager).parse(ab) : new PLYLoader(manager).parse(ab);
      const root = new THREE.Group();
      root.name = main.name;
      const faces = geo.index ? geo.index.count : e === 'stl' ? geo.getAttribute('position').count : 0;
      if (!faces) {
        // (a PLY of points only: a point cloud, meshed by objects/scan.js)
        root.userData.pointCloud = geo;
        root.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.01, vertexColors: !!geo.getAttribute('color') })));
        return root;
      }
      if (!geo.getAttribute('normal')) geo.computeVertexNormals();
      const base = main.name.replace(/\.[^.]+$/, '');
      // (one of its own: the Objects editor names and recolours an imported model's material; render/materials.js)
      const surf = matUnique('plasticMatte', { color: geo.getAttribute('color') ? 0xffffff : 0xb0aaa0, vertexColors: !!geo.getAttribute('color'), rough: 0.8 });
      surf.name = base;
      const mesh = new THREE.Mesh(geo, surf);
      mesh.name = base;
      root.add(mesh);
      return root;
    }
    if (e === 'fbx') {
      const b = bytes(main.data);
      const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      const root = new FBXLoader(manager).parse(ab, '');
      root.name ||= main.name;
      // (an FBX is often in centimetres: entryFromModel takes a tall one as such)
      return root;
    }
    // an OBJ, with its materials (.mtl) if they came with it
    const src = text(main.data);
    const obj = new OBJLoader(manager);
    const lib = /^\s*mtllib\s+(.+)$/m.exec(src)?.[1]?.trim();
    const mtl = files.find((f) => ext(f.name) === 'mtl' && (!lib || f.name.toLowerCase() === lib.split(/[\\/]/).pop().toLowerCase())) ?? files.find((f) => ext(f.name) === 'mtl');
    if (mtl) {
      const mats = new MTLLoader(manager).parse(text(mtl.data), '');
      mats.preload();
      obj.setMaterials(mats);
    }
    const root = obj.parse(src);
    root.name ||= main.name;
    return root;
  } finally {
    // (object URLs are read when the textures load: freed a while later)
    // (unref'd in node: nothing waits for it, so a script or a test is not held 30 s at its end)
    if (typeof setTimeout === 'function') setTimeout(done, 30000)?.unref?.();
  }
}

const hex = (c) => (c?.isColor ? `#${c.getHexString()}` : '#999999');

/**
 * Its parts: every mesh, or every material of a mesh drawn with several (geometry groups), in
 * order: [{ mesh, mat (its material index, -1: the one), name, matName, color, metalness, opacity, tris }].
 */
export function meshParts(root) {
  const out = [];
  root.updateMatrixWorld(true);
  root.traverse((m) => {
    if (!m.isMesh || !m.geometry?.getAttribute('position')) return;
    const g = m.geometry;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    const multi = Array.isArray(m.material) && g.groups.length > 1;
    const used = multi ? [...new Set(g.groups.map((q) => q.materialIndex ?? 0))] : [-1];
    for (const k of used) {
      const M = k < 0 ? mats[0] : mats[k];
      const n = multi ? g.groups.filter((q) => (q.materialIndex ?? 0) === k).reduce((s, q) => s + q.count / 3, 0) : tris;
      const name = [m.name || 'mesh', M?.name].filter(Boolean).join(' / ');
      out.push({ mesh: m, mat: k, name, matName: M?.name ?? '', color: hex(M?.color), metalness: M?.metalness ?? 0, opacity: M?.transparent ? M.opacity ?? 1 : 1, tris: Math.round(n) });
    }
  });
  return out;
}

/** The parts with a guessed material each (by their names, finish, colour), as an entry has them. */
export function guessParts(parts) {
  return parts.map((p) => ({ name: p.name, color: p.color, material: guessMaterial(`${p.name} ${p.matName}`, p.color, p), tris: p.tris }));
}

/** The turn that brings a file's up axis up (+y), then its quarter turns about x, y, z. */
export function orientMatrix({ up = 'y', rot = [0, 0, 0] } = {}) {
  const U = new THREE.Matrix4();
  const q = Math.PI / 2;
  if (up === 'z') U.makeRotationX(-q);
  else if (up === '-z') U.makeRotationX(q);
  else if (up === 'x') U.makeRotationZ(q);
  else if (up === '-x') U.makeRotationZ(-q);
  else if (up === '-y') U.makeRotationX(Math.PI);
  const R = new THREE.Matrix4()
    .makeRotationZ((rot[2] ?? 0) * q)
    .multiply(new THREE.Matrix4().makeRotationY((rot[1] ?? 0) * q))
    .multiply(new THREE.Matrix4().makeRotationX((rot[0] ?? 0) * q));
  const M = R.multiply(U);
  // (quarter turns: whole numbers, not 6e-17)
  for (let i = 0; i < 16; i++) M.elements[i] = Math.round(M.elements[i] * 1e9) / 1e9;
  return M;
}

/**
 * Its triangles in a frame (matrix M after the model's own): { pos: Float32Array (9 a triangle),
 * part: Uint16Array (its part's number in meshParts order) }.
 */
export function collectTriangles(root, parts, M = new THREE.Matrix4()) {
  root.updateMatrixWorld(true);
  const P = [];
  const Q = [];
  const v = new THREE.Vector3();
  const byMesh = new Map();
  parts.forEach((p, k) => {
    if (!byMesh.has(p.mesh)) byMesh.set(p.mesh, []);
    byMesh.get(p.mesh).push([p.mat, k]);
  });
  for (const [mesh, list] of byMesh) {
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    const idx = g.index;
    const W = new THREE.Matrix4().multiplyMatrices(M, mesh.matrixWorld);
    const count = idx ? idx.count : pos.count;
    const partAt = (i) => {
      if (list.length === 1 && list[0][0] < 0) return list[0][1];
      const grp = g.groups.find((q) => i >= q.start && i < q.start + q.count);
      const mi = grp?.materialIndex ?? 0;
      return (list.find((q) => q[0] === mi) ?? list[0])[1];
    };
    for (let i = 0; i + 2 < count; i += 3) {
      const part = partAt(i);
      for (let j = 0; j < 3; j++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(W);
        P.push(v.x, v.y, v.z);
      }
      Q.push(part);
    }
  }
  return { pos: Float32Array.from(P), part: Uint16Array.from(Q) };
}

function bounds(pos) {
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      if (pos[i + k] < mn[k]) mn[k] = pos[i + k];
      if (pos[i + k] > mx[k]) mx[k] = pos[i + k];
    }
  if (!(mn[0] <= mx[0])) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min: mn, max: mx };
}

/**
 * The whole turn of a model as an entry's transform says (its up axis, quarter turns, scale or
 * real height, its pivot at its base's centre or where the file has it): { matrix, scale, size,
 * rawSize } (size: after it, metres; rawSize: turned, not scaled).
 */
export function entryMatrix(root, parts, transform = {}) {
  const O = orientMatrix(transform);
  const raw = bounds(collectTriangles(root, parts, O).pos);
  const rawSize = [0, 1, 2].map((k) => raw.max[k] - raw.min[k]);
  const s = transform.height ? transform.height / Math.max(1e-6, rawSize[1]) : transform.scale ?? 1;
  const S = new THREE.Matrix4().makeScale(s, s, s);
  const T = new THREE.Matrix4();
  if ((transform.pivot ?? 'base') === 'base') T.makeTranslation(-((raw.min[0] + raw.max[0]) / 2) * s, -raw.min[1] * s, -((raw.min[2] + raw.max[2]) / 2) * s);
  const matrix = T.multiply(S).multiply(O);
  return { matrix, scale: s, size: rawSize.map((v) => v * s), rawSize };
}

/**
 * A triangle mesh as cells (PLAN2 L: the scannedProp path from the mesh itself): its surface (every
 * cell a triangle passes through) and what it closes in (along rows in x: in between an even
 * number of crossings). cell: the cell size (m); no more than maxCells along its longest side (the
 * cell grows). Each cell holds its part's number + 1 (0: empty). → { min (the grid's corner),
 * cell, n: [nx, ny, nz], cells: Uint8Array, count }.
 */
export function voxelizeTriangles(pos, part, { cell = 0.05, maxCells = 64 } = {}) {
  const B = bounds(pos);
  const ext3 = [0, 1, 2].map((k) => B.max[k] - B.min[k]);
  const longest = Math.max(...ext3, 1e-6);
  if (longest / cell > maxCells) cell = longest / maxCells;
  const n = ext3.map((e) => Math.max(1, Math.ceil(e / cell - 1e-9)));
  const min = [0, 1, 2].map((k) => B.min[k] - (n[k] * cell - ext3[k]) / 2);
  const [nx, ny, nz] = n;
  const cells = new Uint8Array(nx * ny * nz);
  const at = (i, j, k) => i + nx * (j + ny * k);
  const ci = (x, k) => Math.min(n[k] - 1, Math.max(0, Math.floor((x - min[k]) / cell)));
  const tris = part.length;
  // the surface: points over each triangle closer than half a cell apart
  for (let t = 0; t < tris; t++) {
    const o = t * 9;
    const a = [pos[o], pos[o + 1], pos[o + 2]], b = [pos[o + 3], pos[o + 4], pos[o + 5]], c = [pos[o + 6], pos[o + 7], pos[o + 8]];
    const L = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    const steps = Math.min(512, Math.max(1, Math.ceil(L / (cell * 0.5))));
    const v = Math.min(255, part[t] + 1);
    for (let u = 0; u <= steps; u++)
      for (let w = 0; w <= steps - u; w++) {
        const s1 = u / steps, s2 = w / steps, s0 = 1 - s1 - s2;
        const q = at(ci(a[0] * s0 + b[0] * s1 + c[0] * s2, 0), ci(a[1] * s0 + b[1] * s1 + c[1] * s2, 1), ci(a[2] * s0 + b[2] * s1 + c[2] * s2, 2));
        if (!cells[q]) cells[q] = v;
      }
  }
  // the inside: a row of cells along x at each (y, z) cell centre; the triangles each row meets
  const rows = Array.from({ length: ny * nz }, () => []);
  const jy = cell * 1.37e-3, jz = cell * 2.11e-3; // (off the cells' centres: not along an edge)
  for (let t = 0; t < tris; t++) {
    const o = t * 9;
    const y0 = Math.min(pos[o + 1], pos[o + 4], pos[o + 7]), y1 = Math.max(pos[o + 1], pos[o + 4], pos[o + 7]);
    const z0 = Math.min(pos[o + 2], pos[o + 5], pos[o + 8]), z1 = Math.max(pos[o + 2], pos[o + 5], pos[o + 8]);
    const j0 = Math.max(0, Math.ceil((y0 - min[1] - jy) / cell - 0.5)), j1 = Math.min(ny - 1, Math.floor((y1 - min[1] - jy) / cell - 0.5));
    const k0 = Math.max(0, Math.ceil((z0 - min[2] - jz) / cell - 0.5)), k1 = Math.min(nz - 1, Math.floor((z1 - min[2] - jz) / cell - 0.5));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) rows[j + ny * k].push(t);
  }
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) {
      const list = rows[j + ny * k];
      if (list.length < 2) continue;
      const y = min[1] + (j + 0.5) * cell + jy, z = min[2] + (k + 0.5) * cell + jz;
      const hits = [];
      for (const t of list) {
        const o = t * 9;
        // where the line (y, z) along x crosses the triangle (its projection on y-z)
        const ay = pos[o + 1], az = pos[o + 2], by = pos[o + 4], bz = pos[o + 5], cy = pos[o + 7], cz = pos[o + 8];
        const d = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
        if (Math.abs(d) < 1e-14) continue;
        const s = ((y - ay) * (cz - az) - (z - az) * (cy - ay)) / d;
        const r = ((by - ay) * (z - az) - (bz - az) * (y - ay)) / d;
        if (s < 0 || r < 0 || s + r > 1) continue;
        hits.push([pos[o] + s * (pos[o + 3] - pos[o]) + r * (pos[o + 6] - pos[o]), part[t]]);
      }
      if (hits.length < 2 || hits.length % 2) continue; // (not closed along this row: its surface only)
      hits.sort((p, q) => p[0] - q[0]);
      for (let h = 0; h + 1 < hits.length; h += 2) {
        const v = Math.min(255, hits[h][1] + 1);
        const i0 = Math.max(0, Math.ceil((hits[h][0] - min[0]) / cell - 0.5)), i1 = Math.min(nx - 1, Math.floor((hits[h + 1][0] - min[0]) / cell - 0.5));
        for (let i = i0; i <= i1; i++) {
          const q = at(i, j, k);
          if (!cells[q]) cells[q] = v;
        }
      }
    }
  let count = 0;
  for (const c of cells) if (c) count++;
  return { min, cell, n, cells, count };
}

/**
 * Its convex hull as planes [nx, ny, nz, d] (inside: n·p <= d), or null (flat, or too few points).
 * A big mesh's points are thinned out first (every k-th).
 */
export function hullPlanes(pos, maxPoints = 6000) {
  const nv = pos.length / 3;
  const step = Math.max(1, Math.floor(nv / maxPoints));
  const pts = [];
  for (let i = 0; i < nv; i += step) pts.push(new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
  if (pts.length < 4) return null;
  try {
    const H = new ConvexHull().setFromPoints(pts);
    const seen = new Set();
    const out = [];
    for (const f of H.faces) {
      const p = [f.normal.x, f.normal.y, f.normal.z, f.constant].map((x) => Math.round(x * 1e5) / 1e5);
      const key = p.join(',');
      if (!seen.has(key) && p.every(Number.isFinite)) seen.add(key), out.push(p);
    }
    return out.length >= 4 ? out : null;
  } catch {
    return null;
  }
}

/**
 * An entry's shape from its mesh, as its transform and collision say: { min, max, size, cell, n,
 * cells (base64 runs), hull, count } (objects/modelLibrary.js), and its matrix.
 */
export function computeShape(root, entry, parts = meshParts(root)) {
  const E = normalizeEntry(entry);
  const { matrix, size, scale } = entryMatrix(root, parts, E.transform);
  const tris = collectTriangles(root, parts, matrix);
  const B = bounds(tris.pos);
  const G = voxelizeTriangles(tris.pos, tris.part, { cell: E.collision.cell });
  const hull = hullPlanes(tris.pos);
  return {
    matrix,
    scale,
    shape: { min: B.min, max: B.max, size, cell: G.cell, origin: G.min, n: G.n, cells: encodeCells(G.cells), count: G.count, hull, tris: tris.part.length },
    grid: G,
  };
}

/**
 * A new library entry from files just read: its name (the file's), its parts with guessed
 * materials, its shape. A model in centimetres (taller than 30 m) is taken as such.
 */
export function entryFromModel(root, files, extra = {}) {
  const main = mainFile(files);
  const parts = meshParts(root);
  const raw = entryMatrix(root, parts, { scale: 1 }).size;
  const scale = raw[1] > 30 && raw[1] * 0.01 >= 0.05 ? 0.01 : 1;
  const longest = Math.max(...raw) * scale;
  const cell = Math.min(0.25, Math.max(0.01, Math.round((longest / 32) * 100) / 100 || 0.05));
  const name = (main?.name ?? 'model').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  const e = normalizeEntry({
    id: newId(name),
    name,
    tags: [],
    source: 'imported',
    files: files.map((f) => ({ name: f.name, type: MIME[ext(f.name)] ?? '', size: bytes(f.data).length })),
    main: main?.name,
    transform: { scale, up: 'y', rot: [0, 0, 0], pivot: 'base' },
    collision: { mode: 'voxels', cell },
    parts: guessParts(parts),
    ...extra,
  });
  e.shape = computeShape(root, e, parts).shape;
  return e;
}

/** The model as it stands in its entry's frame (turned, scaled, its pivot at the origin): a group. */
export function placedModel(root, entry, parts = meshParts(root)) {
  const { matrix } = entryMatrix(root, parts, normalizeEntry(entry).transform);
  const inner = root.clone(true);
  inner.applyMatrix4(matrix);
  // (its own materials: drawn without an environment to reflect, a full metal would be black)
  const own = new Map();
  const mat = (m) => {
    if (!m?.isMaterial) return m;
    if (!own.has(m)) {
      // (a patched one kept as it is, PLAN3 HL: three's clone drops its patches, a figure's fur or a library look drawn
      // plain white; its userData's uniforms made plain data)
      if (patchesOf(m).length) return own.set(m, m), m;
      const c = m.clone();
      if (c.metalness > 0.4) c.metalness = 0.4;
      own.set(m, c);
    }
    return own.get(m);
  };
  inner.traverse((o) => {
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(mat) : mat(o.material);
  });
  const g = new THREE.Group();
  g.name = `imported:${entry.id}`;
  g.add(inner);
  return g;
}
