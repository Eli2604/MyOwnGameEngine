/**
 * The second pass of FEAT-177: the trees, the nature, the props, vehicles, buildings, the frigate's gun, anchor and
 * capstan, the drone camp's pieces and the port's boxes and cranes, baked from what the world builds and draws:
 *  - a model's prims (models/*.js, objects/primsObject.js: exact shapes, or the world's voxels meshed where it carves);
 *  - a drawing's own meshes, made as the world makes them: the model placed in a small World (models/voxelizer.js
 *    placeObject) and its renderer (render/*) given that world, or a drawing class built on its prop.
 * Not rewritten: read. objects/bakedObjects.js bakeObject makes each an object (a piece per part, pivots, hit zones);
 * objects/codeObjects.js lists these recipes; scripts/codeObjects.mjs writes them to public/library/objects/.
 *
 * Node or a browser (each builder imported only when its object is made).
 */
import * as THREE from 'three';
import { bakeObject } from './bakedObjects.js';
import { primsObject, buildModel } from './primsObject.js';
import { bakeMaterial } from './library.js';
import { TREE_KINDS } from '../models/treeKinds.js';

const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ helpers */

/**
 * A drawing's meshes made plain for the bake: an instanced mesh as one mesh of its instances (their colours in its
 * vertices), a vertex colour multiplied by its material's colour (a tint), a light's glow (additive, see-through
 * cones and pools) left out. In place; → the meshes left out.
 */
function plain(root) {
  root.updateMatrixWorld(true);
  const out = [];
  const list = [];
  root.traverse((m) => m.isMesh && list.push(m));
  for (const m of list) {
    const M = Array.isArray(m.material) ? m.material[0] : m.material;
    if (M && (M.blending === THREE.AdditiveBlending || (M.transparent && M.depthWrite === false && (M.opacity ?? 1) < 0.6) || M.isShaderMaterial || M.isPointsMaterial)) {
      out.push(m);
      continue;
    }
    let g = m.geometry;
    if (!g?.getAttribute('position')) continue;
    if (m.isInstancedMesh) {
      const n = Math.min(m.count, 4000);
      if (!n) {
        out.push(m);
        continue;
      }
      const src = g.index ? g.toNonIndexed() : g;
      const P = src.getAttribute('position'), C0 = src.getAttribute('color');
      const pos = new Float32Array(P.count * 3 * n), col = new Float32Array(P.count * 3 * n);
      const mat = new THREE.Matrix4(), v = new THREE.Vector3(), c = new THREE.Color();
      for (let k = 0; k < n; k++) {
        m.getMatrixAt(k, mat);
        if (m.instanceColor) m.getColorAt(k, c);
        else c.setRGB(1, 1, 1);
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(mat);
          const o = (k * P.count + i) * 3;
          pos[o] = v.x, pos[o + 1] = v.y, pos[o + 2] = v.z;
          col[o] = c.r * (C0 ? C0.getX(i) : 1), col[o + 1] = c.g * (C0 ? C0.getY(i) : 1), col[o + 2] = c.b * (C0 ? C0.getZ(i) : 1);
        }
      }
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mesh = new THREE.Mesh(g, M);
      mesh.name = m.name;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(m.matrix);
      m.parent.add(mesh);
      out.push(m);
      m.userData.bakedAs = mesh;
      tint(mesh, true);
      continue;
    }
    tint(m, !!M?.vertexColors);
  }
  root.updateMatrixWorld(true);
  return out;
}

/** Its vertex colours times its material's colour (a tint), or none where the material does not use them. */
function tint(m, uses) {
  const M = Array.isArray(m.material) ? m.material[0] : m.material;
  const C = m.geometry.getAttribute('color');
  if (!C) return;
  const g = m.geometry.clone();
  if (!uses) {
    g.deleteAttribute('color');
    m.geometry = g;
    return;
  }
  const k = M?.color?.isColor ? M.color : new THREE.Color(1, 1, 1);
  const A = new Float32Array(C.count * 3);
  for (let i = 0; i < C.count; i++) (A[i * 3] = C.getX(i) * k.r), (A[i * 3 + 1] = C.getY(i) * k.g), (A[i * 3 + 2] = C.getZ(i) * k.b);
  g.setAttribute('color', new THREE.BufferAttribute(A, 3));
  m.geometry = g;
  // (the colour now in its vertices: the material's white, so a region is not tinted twice)
  m.material = bakeMaterial({ color: 0xffffff, vertexColors: true, metalness: M?.metalness ?? 0, transparent: !!M?.transparent, opacity: M?.opacity ?? 1 });
}

/** A mesh split into meshes by where its triangles are (key(centre) → a name, its parent's child). → Map name → Mesh. */
function splitMesh(m, key) {
  const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
  const P = g.getAttribute('position'), C = g.getAttribute('color');
  const by = new Map();
  const v = new THREE.Vector3();
  for (let t = 0; t < P.count / 3; t++) {
    v.set(0, 0, 0);
    for (let k = 0; k < 3; k++) v.x += P.getX(t * 3 + k) / 3, v.y += P.getY(t * 3 + k) / 3, v.z += P.getZ(t * 3 + k) / 3;
    const name = key(v);
    if (!by.has(name)) by.set(name, []);
    by.get(name).push(t);
  }
  const out = new Map();
  for (const [name, tris] of by) {
    const pos = new Float32Array(tris.length * 9), col = C ? new Float32Array(tris.length * 9) : null;
    tris.forEach((t, j) => {
      for (let k = 0; k < 9; k++) pos[j * 9 + k] = P.array[t * 9 + k];
      if (col) for (let k = 0; k < 9; k++) col[j * 9 + k] = C.array[t * 9 + k];
    });
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (col) G.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const s = new THREE.Mesh(G, m.material);
    s.name = name;
    s.position.copy(m.position), s.quaternion.copy(m.quaternion), s.scale.copy(m.scale);
    m.parent.add(s);
    out.set(name, s);
  }
  m.parent.remove(m);
  return out;
}

/** A point of a pivot (an Object3D at `at`, in root's frame), for bakeObject's pivots. */
function at(root, p, axis = null) {
  const o = new THREE.Object3D();
  o.position.set(...p);
  root.add(o);
  root.updateMatrixWorld(true);
  return o;
}

/** A model placed in a small World of its own (models/voxelizer.js placeObject): what the world keeps of it. */
async function placed(type, params = {}, { size = [12, 12, 12], h = 0.05 } = {}) {
  const { World } = await import('../sim/world.js');
  const { placeObject } = await import('../models/voxelizer.js');
  const w = new World({ size, h });
  placeObject(w, { type, params, x: size[0] / 2, z: size[2] / 2, y: 0 }, 0);
  // (its place in that world: where its origin went, to draw it back at the origin)
  const o = w.origins?.[0] ?? [size[0] / 2, h, size[2] / 2];
  return { w, origin: o };
}

/** A renderer (render/*) given a world, built: its group, moved so the model's origin is at 0. */
function drawn(Renderer, w, origin, o = {}) {
  const parent = new THREE.Group();
  const r = new Renderer(parent, o.arg ?? null);
  r.setWorld?.(w);
  if (o.build) o.build(r);
  else if (r.build && r.built === false) r.build();
  const g = new THREE.Group();
  g.position.set(-origin[0], -origin[1], -origin[2]);
  g.add(parent);
  return { group: g, r };
}

/** The model's own prims (those the world draws as voxels: not hidden, unless `hidden`) as a group. */
async function primsOf(type, params = {}, o = {}) {
  const b = await buildModel(type, params);
  const prims = (b.prims ?? []).filter((p, i) => (o.hidden || !p.hidden) && (!o.keep || o.keep(p, i)));
  return { built: b, ...primsObject(prims, o) };
}

/** Prims and drawn groups under one root: [[name, Object3D]] its parts; material { part: material }. */
function together(...bits) {
  const root = new THREE.Group();
  const parts = [], material = {};
  for (const b of bits) {
    if (!b) continue;
    root.add(b.root);
    parts.push(...(b.parts ?? []));
    Object.assign(material, b.material ?? {});
  }
  root.updateMatrixWorld(true);
  return { root, parts, material };
}

/** Bake: the parts' meshes plain, pivots at their points. */
function bake(T, o = {}) {
  const skip = [...plain(T.root), ...(Array.isArray(o.skip) ? o.skip : [])];
  // (an instanced part: the plain mesh made of it)
  T = { ...T, parts: T.parts.map(([n, x]) => [n, [x].flat().map((q) => q?.userData?.bakedAs ?? q)]) };
  const pivots = (o.pivots ?? []).map((P) => (P.at ? { ...P, of: at(T.root, P.at) } : P));
  return bakeObject(T.root, T.parts, { ...o, skip, pivots, material: { ...T.material, ...(o.material ?? {}) } });
}

/** A model's prims alone, baked: o.partOf, o.pivots ({ at }), o.voxel, o.h, o.keep. */
async function model(type, params = {}, o = {}) {
  const P = await primsOf(type, params, { hidden: true, ...o });
  return bake(P, o);
}

/* ------------------------------------------------------------------ trees */

const FOLIAGE = new Set(['leaves', 'needles']);

/** A tree kind as the world builds it (models/tree.js): trunk, branches and dead wood as their capsules, the foliage
 *  as clumps where its leaf prims are (each its colour, varied as the voxels are). */
async function tree(kind) {
  const b = await buildModel(`${kind}Tree`, {});
  const wood = b.prims.filter((p) => !FOLIAGE.has(p.material) && p.material);
  const W = primsObject(wood, { partOf: (p) => (p.material === 'bark' ? 'Trunk' : p.material === 'deadWood' ? 'Dead wood' : 'Branches'), seg: 8, capsule: false, open: true });
  // the foliage: a lumpy clump a leaf prim, its colour in its vertices
  const leaves = b.prims.filter((p) => FOLIAGE.has(p.material) && (p.fill ?? 1) >= 0.05);
  const pos = [], col = [];
  let s = 1234567;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const p of leaves) {
    const big = (Array.isArray(p.r) ? Math.max(...p.r) : p.r) > 0.35;
    const G = new THREE.IcosahedronGeometry(1, big && leaves.length < 120 ? 1 : 0);
    const P = G.getAttribute('position');
    // (the clump's own lumps: each corner in or out a little, the same at the same place)
    const lump = new Map();
    const c0 = p.color ?? [0.25, 0.4, 0.15];
    const vary = (p.variation ?? 0.15) * (rnd() - 0.5);
    const c = c0.map((x) => Math.max(0, Math.min(1, x * (1 + vary))));
    let len = 0, mat = null;
    if (p.shape === 'capsule' || p.shape === 'cylinder') {
      v.set(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
      len = v.length();
      q.setFromUnitVectors(up, v.clone().normalize());
      mat = new THREE.Matrix4().compose(new THREE.Vector3((p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2), q, new THREE.Vector3(p.r, p.r + len / 2, p.r));
    } else {
      const r = Array.isArray(p.r) ? p.r : [p.r, p.r, p.r];
      mat = new THREE.Matrix4().compose(new THREE.Vector3(...p.c), q.identity(), new THREE.Vector3(...r));
    }
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
      if (!lump.has(k)) lump.set(k, 0.8 + 0.35 * rnd());
      v.multiplyScalar(lump.get(k) * Math.cbrt(Math.max(0.3, p.fill ?? 1))).applyMatrix4(mat);
      pos.push(v.x, v.y, v.z);
      const shade = 0.85 + 0.3 * ((v.y - (p.c?.[1] ?? v.y)) / 4 + 0.5);
      col.push(c[0] * shade, c[1] * shade, c[2] * shade);
    }
  }
  const root = W.root;
  const parts = [...W.parts];
  if (pos.length) {
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3));
    G.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(col), 3));
    const L = new THREE.Mesh(G, bakeMaterial({ color: 0xffffff, vertexColors: true }));
    const g = new THREE.Group();
    g.add(L);
    root.add(g);
    parts.push(['Leaves', g]);
  }
  return bakeObject(root, parts, { material: { ...W.material, Leaves: 'wood' }, hp: 400, zones: 3, effect: 'fire' });
}

/* ------------------------------------------------------------------ nature */

async function groundCover(kind) {
  const G = await import('../render/groundCoverMeshes.js');
  const set = { mushrooms: G.MUSHROOM_MESHES, grass: G.GRASS_MESHES, flowers: G.FLOWER_MESHES }[kind];
  const root = new THREE.Group();
  const parts = [];
  const keys = Object.keys(set);
  const gap = kind === 'mushrooms' ? 0.09 : kind === 'grass' ? 0.35 : 0.22;
  const cols = Math.ceil(Math.sqrt(keys.length));
  keys.forEach((k, i) => {
    const g = new THREE.Group();
    g.position.set(((i % cols) - (cols - 1) / 2) * gap, 0, (Math.floor(i / cols) - (Math.ceil(keys.length / cols) - 1) / 2) * gap);
    g.add(new THREE.Mesh(set[k](), bakeMaterial({ color: 0xffffff, vertexColors: true })));
    root.add(g);
    parts.push([k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), g]);
  });
  const material = Object.fromEntries(parts.map(([n]) => [n, kind === 'mushrooms' ? 'skin' : 'wood']));
  return bakeObject(root, parts, { material, hp: 5, zones: 2 });
}

async function spiderWeb(kind) {
  const { webGeometry } = await import('../render/webs.js');
  const { w, origin } = await placed('spiderWeb', { kind, dew: 'none' }, { size: [4, 4, 4], h: 0.02 });
  const web = w.webs[0];
  // (hung in its frame: anchored all round at its radius, as on the twigs or the walls round it: sim/webs.js anchorWeb)
  const { webBasis } = await import('../sim/webs.js');
  const [u, v] = Object.values(webBasis(web.n)).slice(0, 2);
  web.anchors = Array.from({ length: 7 }, (_, k) => {
    const a = (k / 7) * TAU + 0.2, r = web.radius * (1.05 + 0.15 * ((k * 37) % 5) / 5);
    return { a, r, p: [0, 1, 2].map((i) => web.p[i] + (Math.cos(a) * (u?.[i] ?? 0) + Math.sin(a) * (v?.[i] ?? 0)) * r) };
  });
  const geo = webGeometry(web);
  const root = new THREE.Group();
  const g = new THREE.Group();
  g.position.set(-origin[0], -origin[1], -origin[2]);
  const silk = bakeMaterial({ color: 0xe8e8ec, transparent: true, opacity: 0.85 });
  // (its threads, the renderer's line segments, as thin ribbons in the web's plane: 1.5 mm across, both faces)
  const S = geo.pos, out = [];
  const n = new THREE.Vector3(...web.n), d = new THREE.Vector3(), x = new THREE.Vector3();
  for (let i = 0; i + 5 < S.length; i += 6) {
    d.set(S[i + 3] - S[i], S[i + 4] - S[i + 1], S[i + 5] - S[i + 2]);
    x.crossVectors(d, n).normalize().multiplyScalar(0.00075);
    const a0 = [S[i] - x.x, S[i + 1] - x.y, S[i + 2] - x.z], a1 = [S[i] + x.x, S[i + 1] + x.y, S[i + 2] + x.z];
    const b0 = [S[i + 3] - x.x, S[i + 4] - x.y, S[i + 5] - x.z], b1 = [S[i + 3] + x.x, S[i + 4] + x.y, S[i + 5] + x.z];
    out.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1, ...a0, ...b1, ...b0, ...a0, ...a1, ...b1);
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(out), 3));
  g.add(new THREE.Mesh(G, silk));
  root.add(g);
  return bakeObject(root, [['Silk', g]], { material: { Silk: 'cotton' }, hp: 2, zones: 1, effect: 'break' });
}

async function climbRock() {
  const { rockSpec } = await import('../models/climbRock.js');
  const { rockFaceMesh } = await import('../render/climbRock.js');
  const b = await buildModel('climbRock', { kind: 'boulder', width: 3, height: 2.6 });
  const spec = b.climbRocks?.[0]?.spec ?? b.climbRocks?.[0] ?? rockSpec({ kind: 'boulder', width: 3, height: 2.6 });
  const M = rockFaceMesh(spec, 0.06, 0.3);
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(M.positions), 3));
  G.setIndex(Array.from(M.indices));
  const root = new THREE.Group();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(G, bakeMaterial({ color: 0x8d877c })));
  root.add(g);
  return bakeObject(root, [['Rock', g]], { material: { Rock: 'stone' }, hp: 5000, zones: 1 });
}

/* ------------------------------------------------------------------ props drawn by their renderers */

/** The renderers drawn from (each imported only when used). */
const RENDERERS = { 'lamps.js': () => import('../render/lamps.js'), 'tea.js': () => import('../render/tea.js'), 'surveil.js': () => import('../render/surveil.js'), 'windows.js': () => import('../render/windows.js') };

/** A model drawn by a renderer (file, class; o.build(r) its own build), with its prims that show as voxels. */
async function rendered(type, params, file, cls, o = {}) {
  const { w, origin } = await placed(type, params, o.world);
  const mod = await RENDERERS[file]();
  const D = drawn(mod[cls], w, origin, o);
  const parts = o.parts?.(D) ?? [[o.name ?? 'Body', D.group]];
  const P = o.prims === false ? null : await primsOf(type, params, { keep: o.keep, partOf: o.partOf });
  const T = together(P, { root: D.group, parts, material: o.material ?? {} });
  return bake(T, o);
}

async function looseProp(kind) {
  const { w, origin } = await placed('looseProps', { kind, count: 1 });
  const { LooseRenderer } = await import('../render/loose.js');
  const r = new LooseRenderer(new THREE.Group());
  const L = w.loose[0];
  const g = r.build(L);
  g.position.set(L.p[0] - origin[0], L.p[1] - origin[1], L.p[2] - origin[2]);
  const root = new THREE.Group();
  root.add(g);
  return bake({ root, parts: [[kind === 'drum' ? 'Drum' : 'Crate', g]], material: { Drum: 'steel', Crate: 'wood' } }, { hp: 120, zones: 1 });
}

async function candle() {
  const { w, origin } = await placed('candle', {}, { size: [2, 2, 2], h: 0.05 });
  const { TorchRenderer } = await import('../render/torches.js');
  const r = new TorchRenderer(new THREE.Group());
  r.setWorld(w);
  const built = r.buildCandle(w.heaters.find((h) => h.candle));
  const g = built.obj ?? built.group ?? built;
  const root = new THREE.Group();
  const holder = new THREE.Group();
  holder.position.set(-origin[0], -origin[1], -origin[2]);
  holder.add(g);
  root.add(holder);
  // (its flame drawn by the fire, not a part: the glow left out)
  return bake({ root, parts: [['Candle', holder]], material: { Candle: 'wax' } }, { hp: 5, zones: 1, effect: 'fire' });
}

async function spikeStrip() {
  const { w, origin } = await placed('spikeStrip', {});
  const { TyreRenderer } = await import('../render/tyres.js');
  const r = new TyreRenderer(new THREE.Group());
  const g = r.build(w.tyreHazards[0]);
  g.position.x -= origin[0], g.position.y -= origin[1], g.position.z -= origin[2];
  const root = new THREE.Group();
  root.add(g);
  return bake({ root, parts: [['Strip', g]], material: { Strip: 'steel' } }, { hp: 60, zones: 1 });
}

async function teaCup() {
  return rendered('teaCup', {}, 'tea.js', 'TeaRenderer', { world: { size: [2, 2, 2], h: 0.01 }, name: 'Cup', material: { Cup: 'ceramic' }, prims: false, hp: 5, zones: 1, effect: 'break' });
}

async function laundry() {
  const { w, origin } = await placed('clothesline', {});
  const { buildLaundry } = await import('../render/laundry.js');
  const pr = w.props.find((p) => p.wash || p.line);
  const g = buildLaundry(pr);
  const holder = new THREE.Group();
  holder.position.set(pr.p[0] - origin[0], pr.p[1] - origin[1], pr.p[2] - origin[2]);
  if (pr.heading) holder.rotation.y = pr.heading;
  holder.add(g);
  const P = await primsOf('clothesline', {}, { keep: (p) => p.material === 'wood', partOf: () => 'Posts' });
  return bake(together(P, { root: holder, parts: [['Line and wash', holder]], material: { 'Line and wash': 'cotton' } }), { hp: 40, zones: 2 });
}

/** The camp island's power drawings (render/campPower.js) on their prop. */
async function campDrawing(type, params, edit = (pr) => pr) {
  const { w } = await placed(type, params, { size: [40, 30, 40], h: 0.25 });
  const C = await import('../render/campPower.js');
  const pr0 = w.props.find((p) => p.type === type);
  const pr = edit({ ...pr0, p: [0, 0, 0], cable: null });
  const D = C.campPowerDrawing(pr, null);
  return { D, pr };
}

async function windTurbine() {
  const { D } = await campDrawing('windTurbine', {});
  const P = await primsOf('windTurbine', {}, { partOf: () => 'Foundation' });
  const T = together(P, { root: D.group, parts: [['Rotor', D.rotor], ['Nacelle', D.nacelle], ['Tower', D.group]], material: { Rotor: 'steel', Nacelle: 'steel', Tower: 'steel' } });
  return bake(T, {
    like: 'other',
    pivots: [
      { name: 'yaw', label: 'Nacelle (yaw)', of: D.nacelle, axis: [0, 1, 0], min: -Math.PI, max: Math.PI, parts: ['Nacelle', 'Rotor'] },
      { name: 'rotor', label: 'Rotor', of: D.rotor, axis: [1, 0, 0], parts: ['Rotor'] },
    ],
    hp: 3000, zones: 3,
  });
}

async function solarRow() {
  const { D } = await campDrawing('solarPark', { rows: 1, columns: 8 });
  const T = { root: D.group, parts: [['Panels', D.panels], ['Frames', D.frames], ['Rack', D.group]], material: { Panels: 'glass', Frames: 'aluminium', Rack: 'steel' } };
  const out = bake(T, { hp: 400, zones: 3, effect: 'break' });
  return out;
}

/** The drone camp's drawing (render/campPower.js CampDrawing) for one of its pieces. */
async function campPiece(which) {
  const { D, pr } = await campDrawing('droneCamp', {}, (pr) => ({
    ...pr,
    monitors: which === 'desk' ? pr.monitors : 0,
    lamps: [],
    pads: which === 'drone' ? [[0, 0, 0]] : [],
    drones: which === 'drone' ? 1 : 0,
    jammers: which === 'jammer' ? [{ ...pr.jammers[0], p: [0, 0, 0] }] : [],
    mast: which === 'mast' ? [0, 0, 0] : pr.mast,
    desk: which === 'desk' ? [0, 0, 0] : pr.desk,
  }));
  const mast = D.fine[D.fine.length - 1];
  const [chair, , drones, jams] = D.detail;
  const b = await buildModel('droneCamp', {});
  const prims = b.prims;
  const near = (p, c, r) => {
    const m = p.min ? [(p.min[0] + p.max[0]) / 2, (p.min[2] + p.max[2]) / 2] : p.a ? [p.a[0], p.a[2]] : null;
    return m && Math.hypot(m[0] - c[0], m[1] - c[2]) < r;
  };
  const shift = (P, c) => (P.root.position.set(-c[0], 0, -c[2]), P);
  if (which === 'drone') {
    // (its four rotors: the merged rotor discs split by their corner)
    plain(drones);
    let rotors = null;
    drones.traverse((m) => m.isMesh && m.material?.opacity < 0.9 && !rotors && (rotors = m));
    const named = rotors ? splitMesh(rotors, (v) => `Rotor ${v.z < 0 ? 'L' : 'R'}${v.x > 0 ? 'F' : 'B'}`) : new Map();
    const d = drones.children[0] ?? drones;
    d.updateMatrixWorld(true);
    const parts = [...named].map(([n, m]) => [n, m]);
    const T = { root: drones, parts: [...parts, ['Body', drones]], material: { Body: 'plastic', ...Object.fromEntries(parts.map(([n]) => [n, 'plastic'])) } };
    const pivots = [...named.keys()].map((n) => {
      const x = n.endsWith('F') ? 0.28 : -0.28, z = n.includes(' L') ? -0.28 : 0.28;
      const o = new THREE.Object3D();
      o.position.set(x, 0.1, z);
      d.add(o);
      return { name: n.replace(' ', '').replace(/^./, (c) => c.toLowerCase()), label: n, role: 'rotor', of: o, axis: [0, 1, 0], parts: [n] };
    });
    return bake(T, { like: 'drone', pivots, physics: { environment: 'air', gravity: 1, buoyancy: 0, wind: 1 }, hp: 20, zones: 2 });
  }
  if (which === 'desk') {
    const P = shift(primsObject(prims.filter((p) => near(p, pr.desk ? [2.6, 0, 0] : [0, 0, 0], 1.7) && /wood|steel/.test(p.material) && !p.hidden), { partOf: (p) => (p.material === 'wood' ? 'Desk' : 'Desk frame') }), [2.6, 0, 0]);
    const skip = [mast, ...(jams ? [jams] : []), ...(drones ? [drones] : [])];
    return bake(together(P, { root: D.group, parts: [['Chair', chair], ['Monitors', D.group]], material: { Chair: 'plastic', Monitors: 'plastic' } }), { skip, hp: 80, zones: 3, effect: 'break' });
  }
  if (which === 'jammer') {
    const J = pr.jammers[0];
    const j0 = b.props?.[0]?.jammers?.[0]?.p ?? [-6.6, 0, -1.8];
    const P = shift(primsObject(prims.filter((p) => p.material === 'plastic' && near(p, j0, 0.6)), { partOf: () => 'Case' }), j0);
    void J;
    return bake(together(P, { root: jams, parts: [['Antennas', jams]], material: { Antennas: 'steel' } }), { hp: 40, zones: 2 });
  }
  const m0 = b.props?.[0]?.mast ?? [-6.8, 0, 1.6];
  const P = shift(primsObject(prims.filter((p) => p.material === 'concrete' && near(p, m0, 0.7)), { partOf: () => 'Base' }), m0);
  return bake(together(P, { root: mast, parts: [['Mast', mast]], material: { Mast: 'steel' } }), { hp: 300, zones: 2 });
}

async function filmCamera() {
  const { filmCameraMeshes } = await import('../cinema/cameraGizmo.js');
  const root = new THREE.Group();
  const { rigOf } = await import('../rig/rigFiles.js');
  const g = new THREE.Group();
  // (the head on its pan pivot: the film camera's rig file, public/examples/rigs/film-camera.rig.json)
  g.position.y = rigOf('film-camera').joints.pan.pivot[1];
  const [body, lens, ...reels] = filmCameraMeshes((geo) => new THREE.Mesh(geo, bakeMaterial({ color: 0x2b2d30, metalness: 0.4 })));
  lens.material = bakeMaterial({ color: 0x15171a, metalness: 0.5 });
  g.add(body, lens, ...reels);
  // (on a tripod: three legs to the floor)
  const legs = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU;
    const L = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 1.55, 6), bakeMaterial({ color: 0x1c1c1c }));
    L.position.set(Math.sin(a) * 0.25, 0.68, Math.cos(a) * 0.25);
    L.rotation.set(Math.cos(a) * 0.17, 0, -Math.sin(a) * 0.17);
    legs.add(L);
  }
  root.add(g, legs);
  return bakeObject(root, [['Lens', lens], ['Magazine', reels], ['Camera', g], ['Tripod', legs]], {
    material: { Lens: 'glass', Magazine: 'aluminium', Camera: 'aluminium', Tripod: 'aluminium' },
    pivots: [{ name: 'pan', label: 'Pan and tilt head', of: g, axis: [0, 1, 0], min: -Math.PI, max: Math.PI, parts: ['Camera', 'Lens', 'Magazine'] }],
    hp: 30, zones: 2,
  });
}

/* ------------------------------------------------------------------ vehicles */

async function bike(kind) {
  const { buildMotorcycleMesh } = await import('../rig/motorcycleMesh.js');
  const B = buildMotorcycleMesh({ kind, detail: 1 });
  const W = B.tyreNodes;
  const steer = W[0].spin.parent.parent;
  const parts = [['Front wheel', W[0].spin], ['Rear wheel', W[1].spin], ['Steering', steer]];
  if (kind === 'bicycle') {
    let cranks = null;
    B.group.traverse((o) => o.name === 'pedalL' && (cranks = o.parent));
    if (cranks) parts.push(['Cranks', cranks]);
  }
  parts.push(['Frame', B.group]);
  return bake({ root: B.group, parts, material: { 'Front wheel': 'rubber', 'Rear wheel': 'rubber', Steering: 'steel', Cranks: 'aluminium', Frame: kind === 'bicycle' ? 'aluminium' : 'steel' } }, {
    skip: B.lod.far,
    like: 'motorcycle',
    pivots: [
      { name: 'steer', label: 'Steering', role: 'steer', of: steer, axis: [0, 1, 0], min: -0.7, max: 0.7, parts: ['Steering', 'Front wheel'] },
      { name: 'wheelF', label: 'Front wheel', role: 'wheel', of: W[0].spin, axis: [0, 0, 1], min: -4, max: 4, parts: ['Front wheel'] },
      { name: 'wheelR', label: 'Rear wheel', role: 'wheel', of: W[1].spin, axis: [0, 0, 1], min: -4, max: 4, parts: ['Rear wheel'] },
      ...(kind === 'bicycle' ? [{ name: 'cranks', label: 'Cranks', of: parts.find((p) => p[0] === 'Cranks')?.[1], axis: [0, 0, 1], parts: ['Cranks'] }] : []),
    ],
    hp: kind === 'bicycle' ? 60 : 200,
  });
}

async function rocketTruck() {
  const { buildRocketTruckMesh } = await import('../rig/rocketTruckMesh.js');
  const T = buildRocketTruckMesh({});
  const turntable = T.body.children.find((c) => c.isGroup);
  const cradle = turntable.children.find((c) => c.isGroup);
  const wheels = T.group.children.filter((c) => c.isGroup && c !== T.body);
  const names = wheels.map((w, k) => `Wheel ${Math.floor(k / 2) + 1}${k % 2 ? 'R' : 'L'}`);
  const parts = [['Launcher pod', cradle], ['Turntable', turntable], ...wheels.map((w, k) => [names[k], w]), ['Truck', T.group]];
  return bake({ root: T.group, parts, material: { 'Launcher pod': 'steel', Turntable: 'steel', Truck: 'steel', ...Object.fromEntries(names.map((n) => [n, 'rubber'])) } }, {
    like: 'truck',
    pivots: [
      { name: 'turntable', label: 'Turntable', of: turntable, axis: [0, 1, 0], min: -Math.PI, max: Math.PI, parts: ['Turntable', 'Launcher pod'] },
      { name: 'elevation', label: 'Launcher elevation', of: cradle, axis: [0, 0, 1], min: 0, max: 1.1, parts: ['Launcher pod'] },
      ...wheels.map((w, k) => ({ name: `wheel${k}`, label: names[k], role: 'wheel', of: w, axis: [0, 0, 1], min: -4, max: 4, parts: [names[k]] })),
    ],
    hp: 900,
  });
}

async function submarine() {
  const { Submarine } = await import('../sub/subSim.js');
  const { SubmarineDrawing } = await import('../render/submarine.js');
  const D = new SubmarineDrawing({ pr: { p: [0, 0, 0] }, sub: new Submarine({}), level: 0 });
  const G = D.group;
  const list = (x) => (Array.isArray(x) ? x : x ? Object.values(x) : []).map((o) => o?.group ?? o?.pivot ?? o).filter((o) => o?.isObject3D);
  const bow = list(D.bowPlanes), stern = list(D.sternPlanes), props = list(D.props), hatches = list(D.hatches), scopes = list(D.scopes);
  const rudder = [D.rudder].flat().map((o) => o?.group ?? o?.pivot ?? o).filter((o) => o?.isObject3D);
  const parts = [...bow.map((o, k) => [`Bow plane ${k + 1}`, o]), ...stern.map((o, k) => [`Stern plane ${k + 1}`, o]), ...rudder.map((o, k) => [`Rudder${k ? ` ${k + 1}` : ''}`, o]), ...props.map((o, k) => [`Screw ${k + 1}`, o]), ...hatches.map((o, k) => [`Hatch ${k + 1}`, o]), ...scopes.map((o, k) => [`Periscope ${k + 1}`, o]), ['Hull', G]];
  const P = (name, objs, axis, min, max, role = 'other') => objs.map((o, k) => ({ name: `${name}${k + 1}`, label: `${title(name)} ${k + 1}`, role, of: o, axis, min, max, parts: [parts.find((p) => p[1] === o)?.[0]].filter(Boolean) }));
  const skip = [];
  G.traverse((o) => /crew|jumping wires/.test(o.name) && skip.push(o));
  return bake({ root: G, parts, material: Object.fromEntries(parts.map(([n]) => [n, 'steel'])) }, {
    skip,
    like: 'boat',
    pivots: [...P('bowPlane', bow, [0, 0, 1], -0.4, 0.4), ...P('sternPlane', stern, [0, 0, 1], -0.4, 0.4), ...P('rudder', rudder, [0, 1, 0], -0.6, 0.6), ...P('screw', props, [1, 0, 0], -TAU, TAU, 'wheel'), ...P('hatch', hatches, [0, 0, 1], 0, 1.8)],
    physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 0 },
    hp: 6000, zones: 4,
  });
}
const title = (s) => s.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

/* ------------------------------------------------------------------ the frigate's gun, anchor and capstan */

/** A FrigateDrawing method run on its layout alone (render/frigate.js: buildGuns, buildAnchors, buildCapstan). */
async function frigatePart(method) {
  const { FrigateDrawing } = await import('../render/frigate.js');
  const { frigateLayout } = await import('../ship/frigateLayout.js');
  const L = frigateLayout();
  const stillGeo = [];
  const self = {
    L: { ...L, guns: [], anchors: [], lanterns: [] },
    rig: new THREE.Group(),
    still: { add: (key, geo) => stillGeo.push([key, geo]) },
    setGun() {},
    setAnchor() {},
    setLid() {},
  };
  FrigateDrawing.prototype[method].call(self);
  return { self, L, stillGeo };
}

async function shipGun() {
  const { self, L } = await frigatePart('buildGuns');
  const G = L.guns.find((g) => g.deck === 'gun') ?? L.guns[0];
  const root = new THREE.Group();
  const carriage = new THREE.Mesh(self.gunCarriages.geometry, self.gunCarriages.material);
  const barrel = new THREE.Mesh(self.gunBarrels.geometry, bakeMaterial({ color: 0x4a4a4e, metalness: 0.6 }));
  const piv = new THREE.Group();
  piv.position.set(G.trunnion[0] - G.at[0], G.trunnion[1] - G.at[1], G.trunnion[2] - G.at[2]);
  piv.position.x = 0;
  if (Math.sign(G.axis[2]) < 0) piv.position.z *= -1;
  piv.add(barrel);
  root.add(carriage, piv);
  return bake({ root, parts: [['Barrel', piv], ['Carriage', carriage]], material: { Barrel: 'steel', Carriage: 'oak' } }, {
    pivots: [{ name: 'elevation', label: 'Elevation (quoin)', of: piv, axis: [-1, 0, 0], min: -0.09, max: 0.14, parts: ['Barrel'] }],
    hp: 1500, zones: 2,
  });
}

async function anchor() {
  const { self } = await frigatePart('buildAnchors');
  const root = new THREE.Group();
  const iron = new THREE.Mesh(self.anchorIron.geometry, bakeMaterial({ color: 0x3a3a3c, metalness: 0.5 }));
  const stock = new THREE.Mesh(self.anchorStock.geometry, bakeMaterial({ color: 0x8a6e4e }));
  // (its own frame: the ring at the origin, the shank down: stood on its crown)
  const g = new THREE.Group();
  g.add(iron, stock);
  root.add(g);
  return bake({ root, parts: [['Stock', stock], ['Shank and arms', iron]], material: { Stock: 'oak', 'Shank and arms': 'steel' } }, { hp: 3000, zones: 2 });
}

async function capstan() {
  const { self, L, stillGeo } = await frigatePart('buildCapstan');
  const C = self.capstan;
  C.position.set(0, 0, 0);
  const root = new THREE.Group();
  root.add(C);
  const base = new THREE.Group();
  const [x, y, z] = L.capstan.at;
  for (const [key, geo] of stillGeo) {
    const m = new THREE.Mesh(geo, bakeMaterial({ color: key === 'shipIron' ? 0x3a3a3c : 0x8a6e4e }));
    m.position.set(-x, -y, -z);
    base.add(m);
  }
  root.add(base);
  return bake({ root, parts: [['Bars', self.capstanBars.userData.bakedAs ?? self.capstanBars], ['Drum and head', C], ['Pawls', base]], material: { Bars: 'wood', 'Drum and head': 'oak', Pawls: 'steel' } }, {
    pivots: [{ name: 'capstan', label: 'Capstan', of: C, axis: [0, 1, 0], parts: ['Drum and head', 'Bars'] }],
    hp: 800, zones: 2,
  });
}

/* ------------------------------------------------------------------ the mill's wheel */

async function mill() {
  const { WaterworksRenderer } = await import('../render/waterworks.js');
  const b = await buildModel('mill', {});
  const ww = new WaterworksRenderer(new THREE.Group());
  const wh = ww.buildWheel(b.mills[0]);
  const P = primsObject(b.prims.filter((p) => !p.hidden), {});
  const parts = [['Water wheel', wh.spin], ...P.parts];
  const T = together(P, { root: wh.root, parts: [['Water wheel', wh.spin]], material: { 'Water wheel': 'wood' } });
  const sprays = [];
  ww.group.traverse((o) => o.isPoints && sprays.push(o));
  return bake(T, {
    skip: [wh.simple],
    pivots: [{ name: 'wheel', label: 'Water wheel', role: 'wheel', of: wh.spin, axis: [0, 0, 1], parts: ['Water wheel'] }],
    hp: 2000, zones: 4,
  });
  void parts;
  void sprays;
}

/* ------------------------------------------------------------------ the recipes */

const N = 'From the code: nature';
const P = 'From the code: props';
const V = 'From the code: vehicles';
const B = 'From the code: buildings and props';
const S = 'From the code: ship and port';

const TREE_LABEL = { treeFern: 'Tree fern', dwarfPine: 'Dwarf pine', ancientOak: 'Ancient oak', jungleGiant: 'Jungle giant', plane: 'Plane tree', fig: 'Fig tree', apple: 'Apple tree' };
const TREE_KG = { oak: 3000, willow: 1500, pine: 1800, birch: 800, maple: 1500, plane: 2500, poplar: 1200, spruce: 2000, fir: 1800, apple: 400, palm: 600, kapok: 8000, fig: 2500, treeFern: 200, larch: 1500, dwarfPine: 150, juniper: 120, shrub: 60, ancientOak: 12000, beech: 3000, jungleGiant: 15000, banana: 150, fern: 5, bamboo: 300, sakura: 600 };

const kebab = (s) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();

/** Every kind of tree (models/treeKinds.js): its recipe. */
function treeRecipes() {
  return Object.entries(TREE_KINDS).map(([k, K]) => ({
    id: k === 'treeFern' ? 'example-treefern' : `example-tree-${kebab(k)}`, name: TREE_LABEL[k] ?? K.label, tags: [k, 'tree', 'nature', 'plant'], category: N, kind: 'thing', kg: TREE_KG[k] ?? 1000,
    notes: `The ${(TREE_LABEL[k] ?? K.label).toLowerCase()} the world grows (models/tree.js, its kind's own parameters: models/treeObjects.js ${k}Tree) baked as an object: trunk, branches${K.form === 'pine' ? ', dead lower branches' : ''} and its foliage's clumps where its leaf prims are.`,
    build: () => tree(k),
  }));
}

const M = (type, params, o) => () => model(type, params, o);

// (the straddle carrier's spreader at its default lift (0.3 of its 14 m: 0.5 + 9.5 × 0.3 m), sliding from the ground to
// the top of its legs: models/port.js straddleCarrier)
const STRADDLE_YS = 0.5 + (14 - 4.5) * 0.3;
const STRADDLE_HOIST = { name: 'hoist', label: 'Spreader hoist', role: 'hoist', joint: 'slide', at: [0, STRADDLE_YS + 2.9, 0], axis: [0, 1, 0], min: 0.5 - STRADDLE_YS, max: 14 - 4.5 + 0.5 - STRADDLE_YS, parts: ['Spreader', 'Container'] };

export const BAKED_MODEL_RECIPES = [
  // nature
  { id: 'example-hedge', name: 'Hedge (conifer)', tags: ['hedge', 'nature', 'plant'], category: N, kind: 'thing', kg: 300, notes: 'The hedge of models/hedge.js (conifer, 6 m) baked as an object: its stems and its foliage.', build: M('hedge', { length: 4 }, { partOf: (p) => (p.material === 'bark' ? 'Stems' : 'Foliage'), hp: 200, zones: 2 }) },
  { id: 'example-hedge-privet', name: 'Hedge (privet)', tags: ['hedge', 'privet', 'nature', 'plant'], category: N, kind: 'thing', kg: 300, notes: 'The privet hedge of models/hedge.js baked as an object: its stems and its foliage.', build: M('hedge', { kind: 'privet', length: 4 }, { partOf: (p) => (p.material === 'bark' ? 'Stems' : 'Foliage'), hp: 200, zones: 2 }) },
  { id: 'example-dead-log', name: 'Dead log', tags: ['log', 'deadwood', 'nature', 'wood'], category: N, kind: 'thing', kg: 120, notes: 'A fallen log (models/deadWood.js, log) baked as an object.', build: M('deadWood', { kind: 'log' }, { partOf: () => 'Log', hp: 150, zones: 1 }) },
  { id: 'example-dead-stump', name: 'Tree stump', tags: ['stump', 'deadwood', 'nature', 'wood'], category: N, kind: 'thing', kg: 80, notes: 'A rotting stump (models/deadWood.js, stump) baked as an object.', build: M('deadWood', { kind: 'stump', length: 0.7, radius: 0.3 }, { partOf: () => 'Stump', hp: 150, zones: 1 }) },
  { id: 'example-boulder', name: 'Boulder', tags: ['boulder', 'rock', 'stone', 'nature'], category: N, kind: 'thing', kg: 900, notes: 'A boulder of models/boulder.js (its three lumps of hill rock) baked as an object.', build: M('boulder', { size: 0.9 }, { partOf: () => 'Rock', seg: 20, hp: 4000, zones: 1 }) },
  { id: 'example-climb-rock', name: 'Climbing boulder', tags: ['climbing', 'rock', 'boulder', 'nature'], category: N, kind: 'thing', kg: 20000, notes: 'A climbing boulder (models/climbRock.js boulder) as the world draws its face (render/climbRock.js rockFaceMesh: its relief and holds), baked as an object.', build: climbRock },
  { id: 'example-mushrooms', name: 'Mushrooms', tags: ['mushroom', 'fungus', 'nature', 'groundcover'], category: N, kind: 'thing', kg: 0.3, notes: 'The forest floor’s mushrooms (render/groundCoverMeshes.js MUSHROOM_MESHES): fly agaric, porcini, chanterelle, honey fungus, champignon and a bracket, each a piece.', build: () => groundCover('mushrooms') },
  { id: 'example-grass-tufts', name: 'Grass tufts', tags: ['grass', 'tuft', 'nature', 'groundcover'], category: N, kind: 'thing', kg: 0.5, notes: 'The ground cover’s grasses (render/groundCoverMeshes.js GRASS_MESHES): a tussock, seed heads, sedge and fescue, each a piece.', build: () => groundCover('grass') },
  { id: 'example-flower-bed', name: 'Flower bed (sample)', tags: ['flowers', 'flowerbed', 'nature', 'groundcover'], category: N, kind: 'thing', kg: 0.5, notes: 'The wild flowers the world draws in its beds and meadows (render/groundCoverMeshes.js FLOWER_MESHES): daisy, poppy, cornflower, buttercup, bluebell, clover and foxglove, each a piece.', build: () => groundCover('flowers') },
  // props
  { id: 'example-alarm-siren', name: 'Alarm (siren)', tags: ['alarm', 'siren', 'prop', 'security'], category: P, kind: 'thing', kg: 15, notes: 'An alarm on its pole (models/alarm.js, siren) as the world draws it (render/lamps.js): pole, button box and the siren’s housing and beacon.', build: () => rendered('alarm', { sound: 'siren' }, 'lamps.js', 'LampRenderer', { name: 'Siren', partOf: (p) => (p.material === 'plastic' ? 'Button' : 'Pole'), keep: (p) => !p.hidden, material: { Siren: 'steel' }, hp: 40, zones: 2 }) },
  { id: 'example-alarm-bell', name: 'Alarm (bell)', tags: ['alarm', 'bell', 'prop', 'security'], category: P, kind: 'thing', kg: 15, notes: 'An alarm bell on a wall (models/alarm.js, bell, wall mount) as the world draws it (render/lamps.js).', build: () => rendered('alarm', { sound: 'bell', mount: 'wall' }, 'lamps.js', 'LampRenderer', { name: 'Bell', keep: (p) => !p.hidden, material: { Bell: 'steel' }, hp: 40, zones: 1 }) },
  { id: 'example-burner', name: 'Gas burner', tags: ['burner', 'gas', 'fire', 'prop'], category: P, kind: 'thing', kg: 6, notes: 'The gas burner of models/burner.js baked as an object.', build: M('burner', {}, { partOf: () => 'Burner', hp: 30, zones: 1 }) },
  { id: 'example-candle', name: 'Candle', tags: ['candle', 'wax', 'fire', 'prop'], category: P, kind: 'thing', kg: 0.1, notes: 'A candle (models/candle.js) as the world draws it (render/torches.js buildCandle): its wax and wick; its flame is the fire’s.', build: candle },
  { id: 'example-tea-cup', name: 'Tea cup', tags: ['tea', 'cup', 'saucer', 'prop'], category: P, kind: 'thing', kg: 0.25, notes: 'A tea cup on its saucer (models/teaCup.js) as the world draws it (render/tea.js).', build: teaCup },
  { id: 'example-metal-bar', name: 'Metal bar on bricks', tags: ['metal', 'bar', 'heat', 'prop'], category: P, kind: 'thing', kg: 20, notes: 'The heated steel bar on its bricks (models/metalBar.js) baked as an object.', build: M('metalBar', {}, { hp: 60, zones: 2 }) },
  { id: 'example-gas-cylinder', name: 'Gas cylinder', tags: ['gas', 'cylinder', 'propane', 'prop'], category: P, kind: 'thing', kg: 20, notes: 'A propane cylinder (models/gasCylinder.js) baked as an object: its steel shell, collar and valve.', build: M('gasCylinder', {}, { skip: (p) => !p.material || p.material === 'propane' || p.material === 'butane', partOf: (p, i) => (i === 0 ? 'Shell' : 'Fittings'), hp: 80, zones: 1 }) },
  { id: 'example-spike-strip', name: 'Spike strip', tags: ['spikes', 'stinger', 'road', 'police', 'prop'], category: P, kind: 'thing', kg: 8, notes: 'A spike strip across a road (models/spikeStrip.js) as the world draws it (render/tyres.js): its hinged strip and its rows of hollow spikes.', build: spikeStrip },
  { id: 'example-spider-web-orb', name: 'Spider web (orb)', tags: ['web', 'spider', 'nature', 'prop'], category: N, kind: 'thing', kg: 0.001, notes: 'An orb web (models/spiderWeb.js) as the world draws it (render/webs.js webGeometry): its radials and spiral.', build: () => spiderWeb('orb') },
  { id: 'example-spider-web-tangle', name: 'Spider web (tangle)', tags: ['web', 'spider', 'cobweb', 'nature', 'prop'], category: N, kind: 'thing', kg: 0.001, notes: 'A tangle web (models/spiderWeb.js) as the world draws it (render/webs.js webGeometry).', build: () => spiderWeb('tangle') },
  { id: 'example-range-target', name: 'Range target (steel)', tags: ['target', 'range', 'shooting', 'prop'], category: P, kind: 'thing', kg: 90, notes: 'A shooting range’s steel target plate (models/rangeTarget.js) baked as an object.', build: M('rangeTarget', {}, { partOf: () => 'Plate', hp: 2000, zones: 1 }) },
  { id: 'example-range-target-wood', name: 'Range target (pine)', tags: ['target', 'range', 'shooting', 'wood', 'prop'], category: P, kind: 'thing', kg: 30, notes: 'A pine target board (models/rangeTarget.js, pine) baked as an object.', build: M('rangeTarget', { material: 'pine' }, { partOf: () => 'Board', hp: 200, zones: 1, effect: 'break' }) },
  { id: 'example-gun-rest', name: 'Gun rest', tags: ['gun', 'rest', 'range', 'shooting', 'prop'], category: P, kind: 'thing', kg: 25, notes: 'A shooting bench’s rest (models/gunRest.js) baked as an object.', build: M('gunRest', {}, { partOf: () => 'Rest', hp: 80, zones: 1 }) },
  { id: 'example-training-dummy', name: 'Training dummy', tags: ['dummy', 'training', 'target', 'prop'], category: P, kind: 'thing', kg: 25, notes: 'A straw training dummy (models/trainingDummy.js) baked as an object: post, sack body, head and arms.', build: M('trainingDummy', {}, { partOf: (p) => ({ wood: 'Post', fabric: 'Body', twigs: 'Arms' })[p.material] ?? 'Body', hp: 100, zones: 3 }) },
  { id: 'example-flood-light-pole', name: 'Flood light (pole)', tags: ['flood', 'light', 'lamp', 'pole', 'prop'], category: P, kind: 'thing', kg: 60, notes: 'A flood light on its pole (models/floodLight.js) as the world draws it (render/lamps.js): pole, base and its lamp head.', build: () => rendered('floodLight', { mount: 'pole' }, 'lamps.js', 'LampRenderer', { name: 'Lamp', keep: (p) => !p.hidden, partOf: (p) => (p.material === 'concrete' ? 'Base' : 'Pole'), material: { Lamp: 'aluminium' }, hp: 60, zones: 2 }) },
  { id: 'example-flood-light-wall', name: 'Flood light (wall bracket)', tags: ['flood', 'light', 'lamp', 'wall', 'prop'], category: P, kind: 'thing', kg: 8, notes: 'A flood light on a wall bracket (models/floodLight.js, wall) as the world draws it (render/lamps.js).', build: () => rendered('floodLight', { mount: 'wall', height: 3 }, 'lamps.js', 'LampRenderer', { name: 'Lamp', keep: (p) => !p.hidden, partOf: () => 'Bracket', material: { Lamp: 'aluminium' }, hp: 40, zones: 2 }) },
  { id: 'example-film-camera', name: 'Film camera', tags: ['camera', 'film', 'cinema', 'prop', 'rigged'], category: P, kind: 'thing', kg: 12, notes: 'The film camera of models/camera.js as the editor draws it (cinema/cameraGizmo.js: body, lens and its film magazine’s two reels), on a tripod; its head on a pan pivot.', build: filmCamera },
  { id: 'example-cctv', name: 'Security camera', tags: ['cctv', 'camera', 'security', 'prop'], category: P, kind: 'thing', kg: 3, notes: 'A fixed security camera on its wall bracket (models/surveillance.js cctv) as the world draws it (render/surveil.js).', build: () => rendered('cctv', {}, 'surveil.js', 'SurveilRenderer', { name: 'Camera', keep: (p) => !p.hidden, material: { Camera: 'plastic' }, hp: 20, zones: 1, effect: 'break' }) },
  { id: 'example-cctv-dome', name: 'Security camera (dome)', tags: ['cctv', 'camera', 'dome', 'security', 'prop'], category: P, kind: 'thing', kg: 2, notes: 'A dome security camera under a ceiling (models/surveillance.js cctv, dome) as the world draws it (render/surveil.js).', build: () => rendered('cctv', { kind: 'dome', mount: 'ceiling' }, 'surveil.js', 'SurveilRenderer', { name: 'Camera', keep: (p) => !p.hidden, material: { Camera: 'plastic' }, hp: 20, zones: 1, effect: 'break' }) },
  { id: 'example-side-table', name: 'Side table', tags: ['table', 'furniture', 'prop'], category: P, kind: 'thing', kg: 8, notes: 'The side table of models/sideTable.js baked as an object: top, legs and what lies on it.', build: M('sideTable', {}, { partOf: (p) => (p.material === 'paper' ? 'Book' : p.shape === 'cylinder' ? 'Legs' : 'Table'), hp: 40, zones: 2 }) },
  { id: 'example-clothesline', name: 'Clothesline', tags: ['clothesline', 'laundry', 'washing', 'prop'], category: P, kind: 'thing', kg: 20, notes: 'A washing line between its posts (models/clothesline.js) as the world draws it (render/laundry.js buildLaundry): posts, line, pegs and the wash.', build: laundry },
  { id: 'example-curtain', name: 'Curtains', tags: ['curtain', 'cloth', 'prop'], category: P, kind: 'thing', kg: 6, notes: 'A pair of curtains on their rail between posts (models/clothWorks.js curtain) baked as an object: posts, rail and the cloth as it hangs at rest.', build: M('curtain', {}, { partOf: (p) => (p.material === 'cotton' || p.material === 'linen' ? 'Curtain' : p.material === 'steel' ? 'Rail' : 'Posts'), hp: 30, zones: 2 }) },
  { id: 'example-garden-fountain', name: 'Garden fountain', tags: ['fountain', 'water', 'garden', 'prop'], category: P, kind: 'thing', kg: 900, notes: 'The garden fountain of models/waterJet.js baked as an object: its stone basin, the water in it and its brass nozzle (the jet is the water’s).', build: M('waterJet', {}, { partOf: (p) => ({ stone: 'Basin', water: 'Water', brass: 'Nozzle' })[p.material] ?? 'Basin', hp: 2000, zones: 2 }) },
  { id: 'example-window', name: 'Window', tags: ['window', 'glass', 'building', 'prop'], category: P, kind: 'thing', kg: 40, notes: 'A wooden window of four panes (models/window.js) as the world draws it (render/windows.js): frame, bars and glass.', build: () => rendered('window', { inlets: 'grid' }, 'windows.js', 'WindowRenderer', { name: 'Window', prims: false, material: { Window: 'wood' }, hp: 50, zones: 1, effect: 'break' }) },
  { id: 'example-wall-segment', name: 'Wall segment (brick)', tags: ['wall', 'brick', 'building', 'prop'], category: P, kind: 'thing', kg: 1800, notes: 'A brick garden wall (models/wall.js, 3 m) baked as an object.', build: M('wall', {}, { partOf: () => 'Wall', hp: 3000, zones: 1 }) },
  { id: 'example-wall-razor', name: 'Wall segment (concrete, razor wire)', tags: ['wall', 'concrete', 'wire', 'building', 'prop'], category: P, kind: 'thing', kg: 2500, notes: 'A concrete wall (models/wall.js) baked as an object.', build: M('wall', { material: 'concrete', height: 2.2 }, { partOf: () => 'Wall', hp: 4000, zones: 1 }) },
  { id: 'example-wood-pile', name: 'Wood pile (fire)', tags: ['woodpile', 'firewood', 'fire', 'prop'], category: P, kind: 'thing', kg: 120, notes: 'The wood pile of models/woodPile.js baked as an object: its logs, kindling and the ring of stones round it.', build: M('woodPile', {}, { skip: (p) => (p.fill ?? 1) < 0.3, partOf: (p) => ({ wood: 'Logs', twigs: 'Kindling', concrete: 'Stones' })[p.material] ?? 'Logs', hp: 100, zones: 2, effect: 'fire' }) },
  { id: 'example-loose-drum', name: 'Steel drum (loose)', tags: ['drum', 'barrel', 'steel', 'loose', 'prop'], category: P, kind: 'thing', kg: 25, notes: 'A loose steel drum as the world draws it (models/looseProps.js drum, render/loose.js): it rolls and dents.', build: () => looseProp('drum') },
  { id: 'example-loose-crate', name: 'Crate (loose)', tags: ['crate', 'box', 'wood', 'loose', 'prop'], category: P, kind: 'thing', kg: 20, notes: 'A loose crate as the world draws it (models/looseProps.js crate, render/loose.js).', build: () => looseProp('crate') },
  { id: 'example-wind-turbine', name: 'Wind turbine', tags: ['wind', 'turbine', 'power', 'rigged'], category: P, kind: 'thing', kg: 30000, notes: 'The camp island’s wind turbine (models/windTurbine.js) as the world draws it (render/campPower.js TurbineDrawing): tower, nacelle on its yaw pivot, the rotor’s three blades on theirs.', build: windTurbine },
  { id: 'example-solar-row', name: 'Solar panel row', tags: ['solar', 'panel', 'power'], category: P, kind: 'thing', kg: 800, notes: 'A row of the solar park (models/solarPark.js, one row of eight) as the world draws it (render/campPower.js ParkDrawing): panels, frames and the rack.', build: solarRow },
  // vehicles
  { id: 'example-motorcycle', name: 'Motorcycle', tags: ['motorcycle', 'bike', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 120, notes: 'The trail bike the world rides (rig/motorcycleMesh.js, near build) baked as an object: frame, steering (fork and bars) and both wheels on pivots.', build: () => bike('motorcycle') },
  { id: 'example-bicycle', name: 'Bicycle', tags: ['bicycle', 'bike', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 13, notes: 'The hardtail bicycle the world rides (rig/motorcycleMesh.js) baked as an object: frame, steering and both wheels and the cranks on pivots.', build: () => bike('bicycle') },
  { id: 'example-rocket-truck', name: 'Rocket launcher truck', tags: ['rocket', 'launcher', 'truck', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 16000, notes: 'The rocket launcher truck (rig/rocketTruckMesh.js) baked as an object: its turntable and the pod’s cradle on pivots, six wheels on theirs.', build: rocketTruck },
  { id: 'example-submarine', name: 'Submarine', tags: ['submarine', 'boat', 'vehicle', 'navy', 'rigged'], category: V, kind: 'vehicle', kg: 1500000, notes: 'The submarine the world sails (render/submarine.js SubmarineDrawing, outside) baked as an object: hull, casing, sail, its bow and stern planes, rudder, screws and hatches on pivots.', build: submarine },
  { id: 'example-spaceship', name: 'Spaceship', tags: ['spaceship', 'ship', 'space', 'vehicle'], category: V, kind: 'vehicle', kg: 90000, notes: 'The spaceship of models/spaceship.js (30 m) baked as an object: its hull, windows, interior and cargo by what they are made of.', build: M('spaceship', {}, { skip: (p) => !p.material || p.material === 'gasoline' || p.vessel, hp: 9000, zones: 5, physics: { environment: 'air', gravity: 0, buoyancy: 0, wind: 0 } }) },
  // buildings
  { id: 'example-garage', name: 'Garage', tags: ['garage', 'building', 'rigged'], category: B, kind: 'building', kg: 30000, notes: 'The garage of models/garage.js baked as an object: walls and roof, its up-and-over door on a pivot at its head.', build: M('garage', {}, { partOf: (p) => (p.material === 'steel' ? 'Door' : 'Garage'), pivots: [{ name: 'door', label: 'Door', role: 'door', at: [2.9, 2.05, 0], axis: [0, 0, 1], min: 0, max: 1.5, parts: ['Door'] }], hp: 3000, zones: 3 }) },
  { id: 'example-tiled-shed', name: 'Tiled shed', tags: ['shed', 'building', 'wood'], category: B, kind: 'building', kg: 3000, notes: 'The tiled shed of models/tiledShed.js baked as an object: pine walls and a tiled gable roof.', build: M('tiledShed', {}, { hp: 1500, zones: 2 }) },
  { id: 'example-greenhouse', name: 'Greenhouse', tags: ['greenhouse', 'glass', 'building'], category: B, kind: 'building', kg: 4000, notes: 'The greenhouse of models/greenhouse.js baked as an object: brick base, glass walls and roof, pine frame, its bed.', build: M('greenhouse', {}, { hp: 1200, zones: 3 }) },
  { id: 'example-veranda', name: 'Veranda', tags: ['veranda', 'porch', 'building', 'wood'], category: B, kind: 'building', kg: 1500, notes: 'The veranda of models/veranda.js baked as an object: posts, beams and its shingled roof.', build: M('veranda', {}, { hp: 800, zones: 2 }) },
  { id: 'example-deck', name: 'Lookout deck', tags: ['deck', 'lookout', 'building'], category: B, kind: 'building', kg: 40000, notes: 'The raised deck of models/deck.js baked as an object: its concrete frame, stairs and glass balustrade.', build: M('deck', {}, { hp: 3000, zones: 3 }) },
  { id: 'example-mill', name: 'Water mill', tags: ['mill', 'water', 'wheel', 'building', 'rigged'], category: B, kind: 'building', kg: 120000, notes: 'The water mill of models/mill.js baked as an object (its voxels, windows and doors cut), with the wheel the world turns (render/waterworks.js buildWheel) on its pivot.', build: mill },
  { id: 'example-smithy', name: 'Smithy', tags: ['smithy', 'forge', 'building'], category: B, kind: 'building', kg: 90000, notes: 'The smithy of models/smithy.js baked as an object: its walls, forge, anvil and trough by what they are made of.', build: M('smithy', {}, { hp: 4000, zones: 4 }) },
  { id: 'example-temple', name: 'Temple', tags: ['temple', 'building', 'stone'], category: B, kind: 'building', kg: 900000, notes: 'The temple of models/temple.js baked as an object (its ashlar walls with their doors and slits cut, its altar and furniture).', build: M('temple', {}, { hp: 20000, zones: 4 }) },
  { id: 'example-church', name: 'Church', tags: ['church', 'building', 'stone'], category: B, kind: 'building', kg: 2000000, notes: 'The church of models/church.js baked as an object (its voxels: ashlar walls, windows, tiled roofs and tower).', build: M('church', {}, { hp: 30000, zones: 4 }) },
  { id: 'example-office-block', name: 'Office block', tags: ['office', 'building'], category: B, kind: 'building', kg: 1500000, notes: 'The office block of models/officeBlock.js (unfurnished) baked as an object: its concrete frame, plaster walls and doors.', build: M('officeBlock', { furnished: false }, { hp: 30000, zones: 4 }) },
  ...[['shop', 'Shop', { width: 10, depth: 8, floors: 1 }], ['house', 'Town house', { width: 8, depth: 8, floors: 2 }], ['apartments', 'Apartments', { width: 14, depth: 10, floors: 3 }]].map(([k, name, p]) => ({
    id: `example-city-${k}`, name: `City building (${name.toLowerCase()})`, tags: ['city', k, 'building'], category: B, kind: 'building', kg: 500000,
    notes: `A city building (models/cityBuilding.js ${k}, shell) baked as an object: its walls, windows and floors by what they are made of.`,
    build: M('cityBuilding', { kind: k, detail: 'shell', ...p }, { hp: 20000, zones: 4 }),
  })),
  // ship, camp and port
  { id: 'example-ship-gun', name: '18-pounder on its carriage', tags: ['gun', 'cannon', 'frigate', 'ship', 'rigged'], category: S, kind: 'thing', kg: 2600, notes: 'The frigate’s 18-pounder (render/frigate.js buildGuns: the barrel’s lathe and the red carriage, its trucks oak) baked as an object; the barrel on its trunnions’ pivot.', build: shipGun },
  { id: 'example-bower-anchor', name: 'Bower anchor', tags: ['anchor', 'frigate', 'ship'], category: S, kind: 'thing', kg: 2000, notes: 'The frigate’s bower anchor (render/frigate.js buildAnchors): shank, arms and palms of iron, its oak stock banded.', build: anchor },
  { id: 'example-capstan', name: 'Capstan', tags: ['capstan', 'frigate', 'ship', 'rigged'], category: S, kind: 'thing', kg: 1500, notes: 'The frigate’s capstan (render/frigate.js buildCapstan): drum with its whelps, head, bars shipped, the pawls’ rim; the drum and head on its pivot.', build: capstan },
  { id: 'example-drone', name: 'Quadcopter drone', tags: ['drone', 'quadcopter', 'camp', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 2, notes: 'The drone camp’s quadcopter (render/campPower.js CampDrawing): body, arms, skids and its four rotors on pivots.', build: () => campPiece('drone') },
  { id: 'example-operator-desk', name: 'Drone operator desk', tags: ['desk', 'monitors', 'drone', 'camp', 'prop'], category: P, kind: 'thing', kg: 80, notes: 'The drone camp’s operator desk (models/droneCamp.js) with its monitors, map and chair as the world draws them (render/campPower.js CampDrawing).', build: () => campPiece('desk') },
  { id: 'example-jammer', name: 'Jammer', tags: ['jammer', 'radio', 'drone', 'camp', 'prop'], category: P, kind: 'thing', kg: 25, notes: 'The drone camp’s jammer (render/campPower.js CampDrawing): its case and its array of whip antennas.', build: () => campPiece('jammer') },
  { id: 'example-radio-mast', name: 'Radio mast', tags: ['mast', 'radio', 'antenna', 'camp', 'prop'], category: P, kind: 'thing', kg: 150, notes: 'The drone camp’s radio mast (render/campPower.js CampDrawing): a lattice to 9 m on its concrete base, whips and its beacon.', build: () => campPiece('mast') },
  ...[[0, '40'], [1, '20']].map(([tw, ft]) => ({
    id: `example-container-${ft}`, name: `Shipping container (${ft} ft)`, tags: ['container', 'shipping', 'port', 'steel'], category: S, kind: 'thing', kg: ft === '40' ? 3700 : 2200,
    notes: `A ${ft} ft box of the container terminal (models/port.js containerBlock, one box) baked as an object.`,
    build: M('containerBlock', { bays: 1, rows: 1, tiers: 1, fill: 1, twenty: tw, seed: 2 }, { keep: (p, i) => i === 0, partOf: () => 'Container', hp: 3000, zones: 1 }),
  })),
  { id: 'example-sts-crane', name: 'Ship-to-shore gantry crane', tags: ['crane', 'gantry', 'port', 'rigged'], category: S, kind: 'thing', kg: 1500000, notes: 'The terminal’s ship-to-shore gantry crane (models/port.js stsCrane, as render/terminal.js draws it): portal, its boom raised on a pivot at the seaward legs, the trolley and spreader as pieces.', build: stsCrane },
  { id: 'example-straddle-carrier', name: 'Straddle carrier', tags: ['straddle', 'carrier', 'port', 'vehicle'], category: S, kind: 'vehicle', kg: 70000, notes: 'The terminal’s straddle carrier (models/port.js straddleCarrier) baked as an object: its frame, cab, spreader and the box it carries; the spreader (its hoist ropes and the box with it) slides up and down its legs on a slide joint (objects/rigFit.js joint slide: the Rig’s hoist clip).', build: M('straddleCarrier', {}, { partOf: (p, i) => (i >= 12 ? (i === 15 ? 'Container' : 'Spreader') : i === 10 ? 'Cab' : 'Frame'), like: 'vehicle', pivots: [STRADDLE_HOIST], hp: 5000, zones: 3 }) },
];

/** The crane's boom split at its hinge over the seaward legs (z 13.8), so its outer half lifts on its pivot. */
async function stsCrane() {
  const b = await buildModel('stsCrane', {});
  const Z = 13.8;
  const prims = [];
  b.prims.forEach((p, i) => {
    if ((i === 12 || i === 13) && p.min[2] < Z && p.max[2] > Z) {
      prims.push({ ...p, max: [p.max[0], p.max[1], Z], _i: i }, { ...p, min: [p.min[0], p.min[1], Z], _i: i, _boom: true });
    } else prims.push({ ...p, _i: i, _boom: i >= 12 && i <= 23 && p.min[2] >= Z - 0.5 });
  });
  const partOf = (p) => (p._i >= 34 && p._i <= 35 ? 'Trolley' : p._i >= 36 ? 'Spreader' : p._boom ? 'Boom' : 'Portal');
  const T = primsObject(prims, { partOf });
  return bake(T, { pivots: [{ name: 'boom', label: 'Boom', at: [0, 31.2, Z], axis: [-1, 0, 0], min: 0, max: 1.4, parts: ['Boom', 'Trolley', 'Spreader'] }], hp: 20000, zones: 4 });
}

/** The tree recipes (every kind) and these, for objects/codeObjects.js. */
export const TREE_RECIPES = treeRecipes();
