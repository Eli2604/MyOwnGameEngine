/**
 * The object library (the 📦 Objects module): the model library's entries (models/modelLibrary.js,
 * kept in IndexedDB by editor/modelStore.js) as named objects, by heading, made, copied, renamed and
 * deleted, and designed ones kept:
 *
 *   imported   a 3D file as it came (glTF / GLB, OBJ, FBX, STL, PLY): the object editor's settings
 *   designed   sculpted from a primitive or a voxel block, cut and joined with booleans, painted
 *   scan       a photogrammetry mesh or a point cloud meshed in the browser (objects/scan.js)
 *   photo      a photo as a relief, or its silhouette extruded or lathed (objects/photo.js)
 *
 * A designed object (and a scan, a photo) is kept as a .glb this module writes (objects/glb.js: a
 * primitive a region, its sim material in the material's extras) with its photo beside it: the world
 * draws it as any imported model (render/importedModels.js), the voxels come from its shape. Its
 * mesh is read back to sculpt more (loadDesign); an imported file can be made sculptable the same way
 * (its parts become regions, each with its colour map and the uv: objects/textures.js; kept in the
 * .glb written, a texture a region).
 */
import * as THREE from 'three';
import { normalizeEntry, newId } from '../models/modelLibrary.js';
import { computeShape, meshParts, entryMatrix, parseModel } from '../models/meshTools.js';
import { toGeometry, fromObject3D, primitive, voxelBlock, meshBounds, weldExact, PRIMITIVES, CREASE_DEFAULT, defaultRegion } from './design.js';
import { normalizeLayers, hasLayers, bakedMaps } from './materialLayers.js';
import { writeGlb, compactRegions, glbRegionMaterials } from './glb.js';
import { regionMaps, regionSlotMaps, uvFlipFor } from './textures.js';

/** The picker's headings, by source (an entry's own category first). */
export const SOURCE_HEADINGS = { designed: 'Designed', scan: 'Scans and point clouds', photo: 'From photos', imported: 'Imported files' };
export const DESIGN_FILE = 'object.glb';

// (an imported file sculpted is kept as a designed one (its .glb this module writes) but still listed
// and labelled where it came from: design.imported, its file's name)
export const categoryOf = (e) => e.category || (e.design?.imported ? SOURCE_HEADINGS.imported : SOURCE_HEADINGS[e.source]) || 'Imported files';
export const isDesigned = (e) => e?.source === 'designed' || e?.source === 'scan' || e?.source === 'photo';

/**
 * The picker's list: the entries matching a search (name, tags, category, a part's material: every
 * word), under their headings (the sources' order, then the others by name). → [{ heading, entries }].
 */
export function objectMenu(entries, query = '') {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const ok = (e) => words.every((w) => [e.name, categoryOf(e), ...(e.tags ?? []), ...(e.parts ?? []).map((p) => p.material)].some((s) => String(s).toLowerCase().includes(w)));
  const by = new Map();
  for (const e of entries.filter(ok)) {
    const h = categoryOf(e);
    if (!by.has(h)) by.set(h, []);
    by.get(h).push(e);
  }
  const order = Object.values(SOURCE_HEADINGS);
  return [...by.entries()]
    .sort((a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99) || a[0].localeCompare(b[0]))
    .map(([heading, list]) => ({ heading, entries: list.sort((a, b) => a.name.localeCompare(b.name)) }));
}

/** A name not taken yet in the library (Box, Box 2, …). */
export function uniqueName(entries, name) {
  const base = String(name || 'Object').trim().slice(0, 56) || 'Object';
  const taken = new Set(entries.map((e) => e.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let k = 2; ; k++) if (!taken.has(`${base} ${k}`.toLowerCase())) return `${base} ${k}`;
}

/** An object's crease angle (degrees: its edges sharper than it drawn sharp), as its entry keeps it. */
export const creaseOf = (E) => (Number.isFinite(E?.design?.crease) ? Math.max(0, Math.min(180, E.design.crease)) : CREASE_DEFAULT);

/** A designed mesh as a three.js model (one mesh, a material a region, named as the regions; its sharp edges split). */
export function designRoot(mesh0, { texture = null, crease = CREASE_DEFAULT } = {}) {
  const m = compactRegions(mesh0);
  const geo = toGeometry(m, { crease });
  const mats = m.regions.map((r) => new THREE.MeshStandardMaterial({ name: r.name, color: texture || m.col ? 0xffffff : r.color, map: texture, vertexColors: !!m.col, roughness: 0.8, side: THREE.DoubleSide }));
  const mesh = new THREE.Mesh(geo, mats.length > 1 ? mats : mats[0]);
  mesh.name = 'object';
  const g = new THREE.Group();
  g.add(mesh);
  return { root: g, mesh: m };
}

/** A sensible voxel size for its shape: about 32 along its longest side. */
const cellFor = (size) => Math.min(0.25, Math.max(0.01, Math.round((Math.max(...size, 0.05) / 32) * 100) / 100 || 0.05));

/**
 * A designed mesh kept as an object: its .glb (and photo) in the store, its entry (new, or `entry`
 * updated: its name, tags, collision, weight kept) with its shape from the mesh, its parts its regions.
 * thumb(root, entry): its picture (a browser). → the entry saved.
 */
export async function saveDesign(store, mesh0, { entry = null, name = 'Object', source = 'designed', design = null, category = null, thumb = null, maps = null } = {}) {
  // (an imported file saved as a design (sculpted, painted): where it came from kept, design.imported)
  if (entry?.source === 'imported') design = { ...(design ?? entry.design ?? {}), imported: entry.design?.imported ?? entry.main ?? entry.name };
  const crease = creaseOf({ design: design ?? entry?.design });
  const { root, mesh } = designRoot(mesh0, { crease });
  // (its regions' material layers baked into their maps, PLAN3 GE: maps(mesh) the page's (objects/layerTextures.js: the
  // looks' patterns, the quality's size); else here, plain, at 256; and separate roughness + metalness maps packed)
  const made = maps ? await maps(mesh).catch((e) => (console.warn('objects: the layers not baked', e), {})) : await layerMapsHere(mesh);
  const files = [{ name: DESIGN_FILE, data: writeGlb(mesh, { name: entry?.name ?? name, crease, baked: made.baked ?? null, packedRM: made.packedRM ?? null }) }];
  if (mesh.texture?.data) files.push({ name: mesh.texture.name || 'photo.jpg', data: mesh.texture.data });
  const B = meshBounds(mesh);
  const E = normalizeEntry({
    ...(entry ?? { id: newId(name), name, tags: [], created: Date.now() }),
    source: entry?.source && entry.source !== 'imported' ? entry.source : source,
    ...(design || entry?.design ? { design: design ?? entry.design } : {}),
    ...(category || entry?.category ? { category: category ?? entry.category } : {}),
    files: files.map((f) => ({ name: f.name, type: f.name.endsWith('.glb') ? 'model/gltf-binary' : 'image/jpeg', size: f.data.length })),
    main: DESIGN_FILE,
    // (its mesh is in its own frame already: what an imported file's transform did is baked in)
    transform: { scale: 1, up: 'y', rot: [0, 0, 0], pivot: entry?.transform?.pivot ?? 'base' },
    collision: entry?.collision ?? { mode: 'voxels', cell: cellFor(B.size) },
    // (a region's look, PLAN3 FZ: kept with its part; drawn here and in the world, objects/looks.js)
    // (its physics, FEAT-165: the part's role, wind, stiffness, what a hit does; objects/partPhysics.js)
    parts: mesh.regions.map((r) => ({ name: `object / ${r.name}`, color: r.color, material: r.material, ...(r.look ? { look: r.look } : {}), ...(r.layers?.length ? { layers: r.layers } : {}), ...(r.phys ? { phys: r.phys } : {}) })),
    rev: (entry?.rev ?? 0) + 1,
  });
  E.shape = computeShape(root, E, meshParts(root)).shape;
  if (thumb) E.thumb = await thumb(root, E);
  // (the old files gone: a photo may have been dropped)
  if (entry) for (const f of entry.files ?? []) if (!files.some((q) => q.name === f.name)) await store.db.del('files', `${E.id}/${f.name}`);
  await store.putFiles(E.id, files);
  return store.save(E);
}

/**
 * An object's mesh to sculpt: a designed one's own (its regions named and made of what its entry
 * says, its photo, its regions' own maps), an imported one's mesh turned as its entry says (its parts
 * as regions, their textures and uv kept). null: its files are not in this browser.
 */
export async function loadDesign(store, id) {
  const E = await store.get(id);
  if (!E) return null;
  const files = await store.files(id);
  if (!files.length) return null;
  const root = await parseModel(files);
  if (root.userData.pointCloud) return null;
  let m;
  if (isDesigned(E)) {
    m = fromObject3D(root);
    // (its sharp edges' twins, split for drawing, one vertex again: the sculpt's mesh)
    m = weldExact(m);
    const glb = files.find((f) => f.name === E.main);
    const named = glb ? glbRegionMaterials(glb.data) : [];
    m.regions = m.regions.map((r, k) => {
      const part = E.parts[k];
      const n = named[k];
      const layers = part?.layers ?? n?.layers ?? null;
      return { name: n?.name ?? String(part?.name ?? r.name).replace(/^object \/ /, ''), color: n?.color ?? part?.color ?? r.color, material: part?.material ?? n?.material ?? r.material, ...(n?.map ? { map: n.map } : {}), ...(n?.maps ? { maps: n.maps } : {}), ...(n?.tex ? { tex: n.tex } : {}), ...(part?.look ? { look: part.look } : n?.look ? { look: n.look } : {}), ...(layers?.length ? { layers: normalizeLayers(layers) } : {}), ...(part?.phys ? { phys: part.phys } : {}) };
    });
    // (glTF's v runs down the image: back to three.js's)
    if (m.uv) for (let i = 1; i < m.uv.length; i += 2) m.uv[i] = 1 - m.uv[i];
    const tex = files.find((f) => /\.(jpe?g|png|webp)$/i.test(f.name));
    if (tex && m.uv) m.texture = { name: tex.name, mime: /png$/i.test(tex.name) ? 'image/png' : /webp$/i.test(tex.name) ? 'image/webp' : 'image/jpeg', data: tex.data };
    if (!m.uv) m.texture = null;
  } else {
    const parts = meshParts(root);
    m = fromObject3D(root, entryMatrix(root, parts, E.transform).matrix, { materials: true });
    // (its textures kept: each region's colour map, its uv; a glTF's v turned to run up the image)
    const maps = m.uv ? await regionMaps(root, files, m.materials) : [];
    // (its other maps kept too, each in its slot: normal, roughness (+ metalness, glTF's), occlusion, emissive)
    const slots = m.uv ? await regionSlotMaps(root, files, m.materials) : [];
    delete m.materials;
    m.regions = m.regions.map((r, k) => ({ ...r, material: E.parts[k]?.material ?? r.material, ...(maps[k] ? { map: maps[k] } : {}), ...(slots[k] ? { maps: slots[k] } : {}), ...(E.parts[k]?.look ? { look: E.parts[k].look } : {}), ...(E.parts[k]?.layers?.length ? { layers: normalizeLayers(E.parts[k].layers) } : {}), ...(E.parts[k]?.phys ? { phys: E.parts[k].phys } : {}) }));
    if (!maps.some(Boolean) && !slots.some(Boolean)) m.uv = null;
    else if (uvFlipFor(files)) for (let i = 1; i < m.uv.length; i += 2) m.uv[i] = 1 - m.uv[i];
  }
  // (welded later by the sculpt: weldMap)
  return { entry: E, mesh: m };
}

/** Layered regions' maps baked here (no page: node, the tests): plain (no pattern), at 256. → { baked } */
async function layerMapsHere(mesh) {
  if (!mesh.uv || !mesh.regions.some(hasLayers)) return {};
  const baked = await Promise.all(mesh.regions.map((r, k) => (hasLayers(r) && mesh.reg.includes(k) ? bakedMaps(mesh, k, { size: 256 }) : null)));
  return { baked };
}

/** A new object's mesh: a primitive, or a voxel block (n a side). */
export function startMesh(from = 'sphere', { size = 1, n = 8 } = {}) {
  if (from === 'voxels') return voxelBlock(n, size);
  return primitive(PRIMITIVES[from] ? from : 'sphere', { size });
}

/** One or more regions extracted as their own editable mesh, independent of the source object. */
export function meshOfRegions(mesh, regionIndices) {
  const wanted = new Set((Array.isArray(regionIndices) ? regionIndices : [regionIndices]).map((k) => Number(k)).filter((k) => Number.isInteger(k) && k >= 0));
  if (!wanted.size) throw new Error('Name at least one region to split.');
  const oldToNew = new Map();
  const pos = [];
  const uv = mesh.uv ? [] : null;
  const col = mesh.col ? [] : null;
  const idx = [];
  for (let t = 0; t < mesh.idx.length; t += 3) {
    if (!wanted.has(mesh.reg[t / 3])) continue;
    for (let q = 0; q < 3; q++) {
      const oldV = mesh.idx[t + q];
      let newV = oldToNew.get(oldV);
      if (newV == null) {
        newV = pos.length / 3;
        oldToNew.set(oldV, newV);
        pos.push(mesh.pos[oldV * 3], mesh.pos[oldV * 3 + 1], mesh.pos[oldV * 3 + 2]);
        if (uv) uv.push(mesh.uv[oldV * 2], mesh.uv[oldV * 2 + 1]);
        if (col) col.push(mesh.col[oldV * 3], mesh.col[oldV * 3 + 1], mesh.col[oldV * 3 + 2]);
      }
      idx.push(newV);
    }
  }
  if (!idx.length) throw new Error('Those regions have no faces.');
  const regions = [...wanted].map((k) => ({ ...(mesh.regions[k] ?? defaultRegion(k)) }));
  return {
    pos: Float32Array.from(pos),
    idx: Uint32Array.from(idx),
    reg: new Uint8Array(idx.length / 3).fill(0),
    regions,
    col: col ? Float32Array.from(col) : null,
    uv: uv ? Float32Array.from(uv) : null,
    texture: mesh.texture ?? null,
  };
}

/** A height-based split for imported plants whose GLB has one merged mesh and one material. */
export function meshOfHeightBands(mesh, threshold = 0.52) {
  let y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < mesh.pos.length; k += 3) {
    y0 = Math.min(y0, mesh.pos[k + 1]);
    y1 = Math.max(y1, mesh.pos[k + 1]);
  }
  const cut = y0 + (y1 - y0) * threshold;
  const bands = [
    { name: 'Trunk', band: 'trunk', keep: (y) => y <= cut },
    { name: 'Leaves', band: 'leaves', keep: (y) => y > cut },
  ];
  const out = [];
  for (const band of bands) {
    const oldToNew = new Map();
    const pos = [], uv = mesh.uv ? [] : null, col = mesh.col ? [] : null, idx = [];
    for (let t = 0; t < mesh.idx.length; t += 3) {
      const ys = [mesh.pos[mesh.idx[t] * 3 + 1], mesh.pos[mesh.idx[t + 1] * 3 + 1], mesh.pos[mesh.idx[t + 2] * 3 + 1]];
      const y = (ys[0] + ys[1] + ys[2]) / 3;
      if (!band.keep(y)) continue;
      for (let q = 0; q < 3; q++) {
        const oldV = mesh.idx[t + q];
        let newV = oldToNew.get(oldV);
        if (newV == null) {
          newV = pos.length / 3;
          oldToNew.set(oldV, newV);
          pos.push(mesh.pos[oldV * 3], mesh.pos[oldV * 3 + 1], mesh.pos[oldV * 3 + 2]);
          if (uv) uv.push(mesh.uv[oldV * 2], mesh.uv[oldV * 2 + 1]);
          if (col) col.push(mesh.col[oldV * 3], mesh.col[oldV * 3 + 1], mesh.col[oldV * 3 + 2]);
        }
        idx.push(newV);
      }
    }
    if (!idx.length) continue;
    out.push({
      name: band.name,
      mesh: {
        pos: Float32Array.from(pos),
        idx: Uint32Array.from(idx),
        reg: new Uint8Array(idx.length / 3).fill(0),
        regions: [{ ...defaultRegion(0), name: band.name, material: band.band === 'leaves' ? 'cotton' : 'wood' }],
        col: col ? Float32Array.from(col) : null,
        uv: uv ? Float32Array.from(uv) : null,
        texture: mesh.texture ?? null,
      },
    });
  }
  return out;
}

/** Split named/numbered regions into independent library objects linked to their parent. */
export async function splitObject(store, id, { regions = [], names = null, category = null } = {}) {
  const parent = await store.get(id);
  if (!parent) throw new Error(`No object "${id}" in the library.`);
  const D = await loadDesign(store, id);
  if (!D?.mesh) throw new Error(`${parent.name}: its mesh cannot be read for splitting.`);
  const plantName = /palm|tree|plant|shrub|bush|foliage/i.test(parent.name);
  if (plantName && D.mesh.regions.length === 1) {
    const bands = meshOfHeightBands(D.mesh, 0.52);
    const all = await store.list();
    const children = [];
    for (const band of bands) {
      const child = await saveDesign(store, band.mesh, {
        name: uniqueName(all.concat(children.map((c) => c.entry)), band.name),
        source: 'designed',
        design: { from: 'subobject', parentId: parent.id, heightBand: band.name.toLowerCase() },
        category: parent.category ?? categoryOf(parent),
        thumb: null,
      });
      const physics = band.name === 'Leaves'
        ? normalizeEntry({ ...child, parentId: parent.id, kind: 'plant', parts: [{ name: 'object / Leaves', color: '#7f9f3f', material: 'cotton', phys: { role: 'leaves', wind: 'flutter', stiffness: 0.12, hit: 'weak' } }], wind: { leaves: 'parts', strength: 1, leafFrom: 0.45 } })
        : normalizeEntry({ ...child, parentId: parent.id, kind: 'plant', parts: [{ name: 'object / Trunk', color: '#8a6842', material: 'wood', phys: { role: 'trunk', wind: 'bend', stiffness: 0.65, hit: 'vital' } }] });
      const saved = await store.save(physics);
      children.push({ entry: saved, region: 0 });
    }
    await store.save(normalizeEntry({ ...parent, kind: 'plant', children: [...(parent.children ?? []), ...children.map((c) => c.entry.id)] }));
    return { parentId: parent.id, children: children.map((c) => ({ id: c.entry.id, name: c.entry.name, region: c.region })) };
  }
  const indices = [];
  for (const ref of regions) {
    if (Number.isInteger(ref) && D.mesh.regions[ref]) indices.push(ref);
    else {
      const w = String(ref).trim().toLowerCase();
      const k = D.mesh.regions.findIndex((r) => r.name.toLowerCase() === w);
      if (k >= 0) indices.push(k);
    }
  }
  if (!indices.length) throw new Error(`No regions matched (${D.mesh.regions.map((r, k) => `${k}: ${r.name}`).join(', ')}).`);
  const all = await store.list();
  const children = [];
  for (const k of [...new Set(indices)]) {
    const region = D.mesh.regions[k];
    const name = names?.[String(k)] ?? names?.[region.name] ?? region.name.replace(/^object \/ /, '');
    const childMesh = meshOfRegions(D.mesh, [k]);
    const child = await saveDesign(store, childMesh, {
      name: uniqueName(all.concat(children.map((c) => c.entry)), name),
      source: 'designed',
      design: { from: 'subobject', parentId: parent.id, region: k },
      category: category ?? parent.category ?? categoryOf(parent),
      thumb: null,
    });
    const entry = normalizeEntry({
      ...child,
      parentId: parent.id,
      kind: parent.kind ?? null,
      parts: child.parts.map((p) => ({ ...p, ...((region.phys ?? null) ? { phys: region.phys } : {}) })),
    });
    const saved = await store.save(entry);
    children.push({ entry: saved, region: k });
  }
  await store.save(normalizeEntry({ ...parent, children: [...(parent.children ?? []), ...children.map((c) => c.entry.id)] }));
  return {
    parentId: parent.id,
    children: children.map((c) => ({ id: c.entry.id, name: c.entry.name, region: c.region })),
  };
}

/** A copy of an object (its files too), named "<name> copy". → the new entry. */
export async function duplicateObject(store, id) {
  const E = await store.get(id);
  if (!E) return null;
  const all = await store.list();
  const C = normalizeEntry({ ...E, id: newId(E.name), name: uniqueName(all, `${E.name} copy`), created: Date.now() });
  await store.putFiles(C.id, await store.files(id));
  return store.save(C);
}

/** Renamed (a name not taken). → the entry, or null (taken, empty, not there). */
export async function renameObject(store, id, name) {
  const to = String(name ?? '').trim().slice(0, 60);
  const E = await store.get(id);
  if (!E || !to) return null;
  const all = await store.list();
  if (all.some((e) => e.id !== id && e.name.toLowerCase() === to.toLowerCase())) return null;
  return store.save({ ...E, name: to });
}

export async function deleteObject(store, id) {
  await store.remove(id);
}

/** The objects named in the library, for other modules (the Rig's props, the Story): [{ id, name, category }]. */
export function objectNames(entries) {
  return entries.map((e) => ({ id: e.id, name: e.name, category: categoryOf(e) })).sort((a, b) => a.name.localeCompare(b.name));
}
