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
import { toGeometry, fromObject3D, primitive, voxelBlock, meshBounds, weldExact, triangleCount, vertexCount, PRIMITIVES, CREASE_DEFAULT, defaultRegion, mergeMeshes, cloneMesh } from './design.js';
import { normalizeLod, normalizeLodSpec, LOD_METHODS, LOD_MAX_LEVELS, DEFAULT_LOD_THRESHOLDS } from './lod.js';
import { makeLevelMesh } from './lodMake.js';
import { isBakeFile } from './lodBake.js';
import { normalizePieces, defaultPieces, piecesOf, findPiece, meshOfPiece, normalizePiece, proposePieces, hintForName, pieceFaces } from './pieces.js';
import { physicsTags } from './partPhysics.js';
import { normalizeLayers, hasLayers, bakedMaps } from './materialLayers.js';
import { writeGlb, compactRegions, glbRegionMaterials } from './glb.js';
import { regionMaps, regionSlotMaps, uvFlipFor } from './textures.js';
import { animFileName, animMetaOf } from './animTexture.js';
import { garmentTagFor, normalizeGarment, boxOf } from './garmentTag.js';
import { objectFolder, folderLabel } from './libraryIds.js';
import { soundMime } from '../audio/speechTake.js';
import { duplicateRecord } from '../files/duplicate.js';

/** The picker's headings, by source (an entry's own category first). */
export const SOURCE_HEADINGS = { designed: 'Designed', scan: 'Scans and point clouds', photo: 'From photos', imported: 'Imported files' };
export const DESIGN_FILE = 'object.glb';
/** An object with a modifier stack (FEAT-143, objects/modifiers.js): its mesh before the stack, to edit; DESIGN_FILE holds the result. */
export const BASE_FILE = 'base.glb';

// (an imported file sculpted is kept as a designed one (its .glb this module writes) but still listed
// and labelled where it came from: design.imported, its file's name); an object of the project's library in its
// folder (its id its path, PLAN3 HC): the folder's heading, Vehicles › Road
export const categoryOf = (e) => (objectFolder(e.id) && folderLabel(objectFolder(e.id))) || e.category || (e.design?.imported ? SOURCE_HEADINGS.imported : SOURCE_HEADINGS[e.source]) || 'Imported files';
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

/**
 * A plain material of a baked or designed object (its region's name and colour, what the .glb keeps): the
 * object library's one maker of them (scenes draw with render/materials.js mat(); these are files' carriers).
 */
export const bakeMaterial = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });

/** A designed mesh as a three.js model (one mesh, a material a region, named as the regions; its sharp edges split). */
export function designRoot(mesh0, { texture = null, crease = CREASE_DEFAULT } = {}) {
  const m = compactRegions(mesh0);
  const geo = toGeometry(m, { crease });
  const mats = m.regions.map((r) => bakeMaterial({ name: r.name, color: texture || m.col ? 0xffffff : r.color, map: texture, vertexColors: !!m.col, side: THREE.DoubleSide }));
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
export async function saveDesign(store, mesh0, { entry = null, name = 'Object', source = 'designed', design = null, category = null, thumb = null, maps = null, tags = null, base = null } = {}) {
  // (an imported file saved as a design (sculpted, painted): where it came from kept, design.imported)
  if (entry?.source === 'imported') design = { ...(design ?? entry.design ?? {}), imported: entry.design?.imported ?? entry.main ?? entry.name };
  // (a modifier stack kept only with its base: saved without one, the mesh given is the result, the stack baked in)
  if (!base && (design ?? entry?.design)?.modifiers) {
    const { modifiers: _m, ...rest } = design ?? entry.design;
    design = rest;
  }
  const crease = creaseOf({ design: design ?? entry?.design });
  const { root, mesh } = designRoot(mesh0, { crease });
  // (its regions' material layers baked into their maps, PLAN3 GE: maps(mesh) the page's (objects/layerTextures.js: the
  // looks' patterns, the quality's size); else here, plain, at 256; and separate roughness + metalness maps packed)
  const made = maps ? await maps(mesh).catch((e) => (console.warn('objects: the layers not baked', e), {})) : await layerMapsHere(mesh);
  const files = [{ name: DESIGN_FILE, data: writeGlb(mesh, { name: entry?.name ?? name, crease, baked: made.baked ?? null, packedRM: made.packedRM ?? null }) }];
  if (mesh.texture?.data) files.push({ name: mesh.texture.name || 'photo.jpg', data: mesh.texture.data });
  // (an animated texture: its bytes a file beside the .glb; its meta in the .glb's extras and its part)
  const usedR = [...new Set(mesh.reg)].sort((a, b) => a - b);
  const animOf = (r, k) => {
    const ci = usedR.indexOf(k);
    if (!mesh.uv || ci < 0 || !r.anim?.data) return null;
    return animMetaOf(r.anim, animFileName(r.name, ci, r.anim.name));
  };
  mesh.regions.forEach((r, k) => {
    const a = animOf(r, k);
    if (a) files.push({ name: a.file, mime: a.mime, data: r.anim.data });
  });
  // (a modifier stack's base (FEAT-143): its mesh before the stack, edited again; after the .glb, so that is what the world reads)
  if (base && (design ?? entry?.design)?.modifiers?.length) files.push({ name: BASE_FILE, data: writeGlb(compactRegions(base), { name: `${entry?.name ?? name} (base)`, crease }) });
  // (its simplified mesh levels kept: objects/lod.js)
  if (entry?.lod?.levels?.length) {
    const have = await store.files(entry.id);
    for (const lv of entry.lod.levels) {
      const f = have.find((q) => q.name === lv.file);
      if (f) files.push({ name: f.name, data: f.data });
    }
  }
  // (its speech's sound, WP-LIPSYNC2: the file of the entry its head's take names, kept: objects/headFace.js audioTrack.sound)
  const said = entry?.headFace?.audioTrack?.sound;
  if (said && !files.some((f) => f.name === said)) {
    const data = (await store.db?.get?.('files', `${entry.id}/${said}`)) ?? (await store.files(entry.id)).find((q) => q.name === said)?.data ?? null;
    if (data) files.push({ name: said, mime: soundMime(said, entry.headFace.audioTrack.mime), data: data instanceof Uint8Array ? data : new Uint8Array(data) });
  }
  const B = meshBounds(mesh);
  const E = normalizeEntry({
    ...(entry ?? { id: newId(name), name, tags: [], created: Date.now() }),
    ...(tags ? { tags } : {}),
    source: entry?.source && entry.source !== 'imported' ? entry.source : source,
    ...(design || entry?.design ? { design: design ?? entry.design } : {}),
    ...(category || entry?.category ? { category: category ?? entry.category } : {}),
    files: files.map((f) => ({ name: f.name, type: f.mime ?? (f.name.endsWith('.glb') ? 'model/gltf-binary' : 'image/jpeg'), size: f.data.length })),
    main: DESIGN_FILE,
    // (its mesh is in its own frame already: what an imported file's transform did is baked in)
    transform: { scale: 1, up: 'y', rot: [0, 0, 0], pivot: entry?.transform?.pivot ?? 'base' },
    collision: entry?.collision ?? { mode: 'voxels', cell: cellFor(B.size) },
    // (a region's look, PLAN3 FZ: kept with its part; drawn here and in the world, objects/looks.js)
    // (its physics, FEAT-165: the part's role, wind, stiffness, what a hit does; objects/partPhysics.js)
    parts: mesh.regions.map((r, k) => ({ name: `object / ${r.name}`, color: r.color, material: r.material, ...(r.look ? { look: r.look } : {}), ...(r.layers?.length ? { layers: r.layers } : {}), ...(animOf(r, k) ? { anim: animOf(r, k) } : {}), ...(r.tex ? { tex: r.tex } : {}), ...(r.phys ? { phys: r.phys } : {}), ...((tags => (tags.length ? { tags } : {}))([...new Set([...(Array.isArray(r.tags) ? r.tags : []), ...(r.phys ? physicsTags(null, { name: r.name, phys: r.phys, tags: r.tags ?? [] }).filter((t) => t.startsWith('physics:')) : [])])])) })),
    // (its pieces: its entry's, else one per region; objects/pieces.js)
    ...((entry?.pieces?.length ? normalizePieces(entry.pieces) : defaultPieces(mesh, { tags: entry?.tags ?? [] })).length ? { pieces: entry?.pieces?.length ? normalizePieces(entry.pieces) : defaultPieces(mesh, { tags: entry?.tags ?? [] }) } : {}),
    rev: (entry?.rev ?? 0) + 1,
  });
  E.shape = computeShape(root, E, meshParts(root)).shape;
  if (thumb) E.thumb = await thumb(root, E);
  // (the old files gone: a photo may have been dropped)
  if (entry) for (const f of entry.files ?? []) if (!files.some((q) => q.name === f.name)) await store.db.del('files', `${E.id}/${f.name}`);
  await store.putFiles(E.id, files);
  return store.save(E);
}

/** An object's mesh moved between the editor's frame and its own file's (an imported mesh's transform; a designed one's is the same). */
async function fileFrame(store, E, m, { back = false } = {}) {
  if (isDesigned(E)) return m;
  const root = await store.model(E.id);
  if (!root) return m;
  const M = new THREE.Matrix4().copy(entryMatrix(root, meshParts(root), E.transform).matrix);
  if (!back) M.invert();
  const p = new THREE.Vector3();
  for (let i = 0; i < m.pos.length; i += 3) (p.set(m.pos[i], m.pos[i + 1], m.pos[i + 2]).applyMatrix4(M), (m.pos[i] = p.x), (m.pos[i + 1] = p.y), (m.pos[i + 2] = p.z));
  return m;
}
/**
 * Its mesh in its own file frame (for making LOD files): designed raw; an imported mesh put back before its transform.
 */
async function rawLodMesh(store, E) {
  const L = await loadDesign(store, E.id);
  if (!L) throw new Error(`${E.name}: its mesh could not be read`);
  return fileFrame(store, E, cloneMesh(L.mesh));
}

/**
 * Make and keep simpler mesh levels for an object (objects/lod.js, FEAT-199): each level by its recipe (its
 * method and parameters, the level it is made from, its small pieces dropped, its materials merged:
 * objects/lodMake.js) written as lod1.glb, lod2.glb, … into its files; the thresholds and the levels' recipes
 * kept in its entry. A level that is not made by code (hand-made, imported) keeps its file; a locked one too.
 * levels: the recipes (normalizeLodSpec's; none: the entry's when count is theirs, else count decimated ones);
 * remake: the full mesh changed (its locked levels kept and marked stale). Collision, shape, hit zones, pieces,
 * rig and physics are kept as they are. bake (FEAT-464, objects/lodBake.js): each level made here gets the full mesh
 * baked into its own atlas (its normal, occlusion, height, colour and the edge decals' wear: <rung>.normal.png,
 * .orh.png, .color.png beside its .glb; the level's `bake`); a level made again without it loses its maps. → the saved entry.
 */
export async function saveLod(store, id, { count = null, thresholds = null, levels: specs = null, remake = false, bake = false } = {}) {
  const E = await store.get(id);
  if (!E) throw new Error('No such object');
  const was = normalizeLod(E.lod);
  const n = Math.max(1, Math.min(LOD_MAX_LEVELS, Math.round(specs ? specs.length : count ?? was?.levels.length ?? 2) || 2));
  const ownRecipes = !specs && was && (count == null || count === was.levels.length);
  const recipes = Array.from({ length: n }, (_, k) => normalizeLodSpec(specs?.[k] ?? (ownRecipes ? was.levels[k] : {}), k));
  const have = new Set((await store.files(id)).map((f) => f.name));
  const meshes = [await rawLodMesh(store, E)];
  const levelMesh = async (k) => meshes[k] ?? (meshes[k] = await loadLodMesh(store, E, k));
  const put = [];
  const levels = [];
  let images = null;
  for (let i = 0; i < n; i++) {
    const R = recipes[i];
    const file = `lod${i + 1}.glb`;
    const old = was?.levels[i];
    // (kept: not made by code, or locked, and its file there)
    if ((R.locked || !LOD_METHODS[R.method].made) && old?.file === file && have.has(file)) {
      levels.push({ ...old, ...R, ...(remake || old.stale ? { stale: true } : {}) });
      continue;
    }
    if (!LOD_METHODS[R.method].made) throw new Error(`LOD ${i + 1} is ${R.method}: give it its mesh (edit it, or import a file)`);
    const m = (meshes[i + 1] = await makeLevelMesh(await levelMesh(Math.min(R.from, i)), R));
    // (its detail baked from the full mesh into its own atlas, FEAT-464: the next level is made from it without)
    let drawn = m, baked = null;
    if (bake) {
      const LB = await import('./lodBake.js');
      images ??= await (await import('./remesh.js')).decodeImages(meshes[0]).catch(() => []);
      const B = LB.bakeRung(meshes[0], m, { size: LB.rungSize(i + 1, R.method), method: R.method, parts: E.parts, images });
      const F = await LB.bakedFiles(file, B);
      drawn = B.mesh;
      put.push(...F.files);
      baked = F.bake;
    }
    const data = writeGlb(drawn, { name: `${E.name} LOD ${i + 1}`, crease: creaseOf(E) });
    put.push({ name: file, data });
    levels.push({ file, triangles: triangleCount(m), vertices: vertexCount(drawn), ...R, ...(baked ? { bake: baked } : {}) });
  }
  const lod = normalizeLod({ thresholds: thresholds ?? E.lod?.thresholds ?? DEFAULT_LOD_THRESHOLDS, levels });
  const lodNames = new Set(levels.map((l) => l.file));
  const kept = new Set(levels.filter((l) => !put.some((f) => f.name === l.file)).map((l) => l.file));
  // (a kept level's baked maps kept with it; a level made again has its own now, or none)
  const keptBake = new Set(levels.filter((l) => l.bake && kept.has(l.file)).flatMap((l) => [l.bake.normal, l.bake.orh, l.bake.color]));
  const putNames = new Set(put.map((f) => f.name));
  const files = [
    ...E.files.filter((f) => ((!/^lod\d+\.glb$/i.test(f.name) && !lodNames.has(f.name) && !isBakeFile(f.name)) || kept.has(f.name) || keptBake.has(f.name)) && !putNames.has(f.name)),
    ...put.map((f) => ({ name: f.name, type: /\.png$/i.test(f.name) ? 'image/png' : 'model/gltf-binary', size: f.data.length })),
  ];
  for (const f of E.files) if ((/^lod\d+\.glb$/i.test(f.name) && !lodNames.has(f.name)) || (isBakeFile(f.name) && !putNames.has(f.name) && !keptBake.has(f.name))) await store.db.del('files', `${id}/${f.name}`);
  // (old files kept as they are: only the LOD files are written)
  await store.putFiles(id, put);
  return store.save({ ...E, files, lod, rev: (E.rev ?? 0) + 1 });
}
/** The full mesh changed: its unlocked levels made again by their recipes, the locked ones marked stale. → the entry (none: as it was). */
export async function remakeLod(store, id) {
  const E = await store.get(id);
  if (!normalizeLod(E?.lod)) return E ?? null;
  return saveLod(store, id, { remake: true });
}
/**
 * A level's mesh given by hand (edited in the Objects editor: the editor's frame) or an imported file's:
 * written as its file, its method 'hand' (or 'import'), locked, not stale. level: 1, 2, … (one more than it has:
 * added). → the saved entry.
 */
export async function saveLevelMesh(store, id, level, mesh, { method = 'hand', entry = null, frame = 'editor' } = {}) {
  const E = entry ?? (await store.get(id));
  if (!E) throw new Error('No such object');
  const L = normalizeLod(E.lod) ?? { thresholds: [], levels: [] };
  const k = Math.max(1, Math.min(L.levels.length + 1, LOD_MAX_LEVELS, Math.round(level)));
  const m = frame === 'file' ? cloneMesh(mesh) : await fileFrame(store, E, cloneMesh(mesh));
  const file = `lod${k}.glb`;
  const data = writeGlb(m, { name: `${E.name} LOD ${k}`, crease: creaseOf(E) });
  await store.putFiles(id, [{ name: file, data }]);
  const levels = L.levels.slice();
  levels[k - 1] = { ...(levels[k - 1] ?? {}), file, triangles: triangleCount(m), vertices: vertexCount(m), method: method === 'import' ? 'import' : 'hand', locked: true, stale: false, from: k - 1 };
  const lod = normalizeLod({ thresholds: L.thresholds, levels });
  const files = [...E.files.filter((f) => f.name !== file), { name: file, type: 'model/gltf-binary', size: data.length }];
  return store.save({ ...E, files, lod, rev: (E.rev ?? 0) + 1 });
}
/**
 * A level from 3D files (a .glb, or a .gltf with its .bin, an .obj, …: models/meshTools.js parseModel), in the
 * object's own file frame (as its main file is): written as the level's file, its method 'import', locked. → the entry.
 */
export async function importLevelFile(store, id, level, files) {
  const root = await parseModel(files);
  const m = weldExact(fromObject3D(root));
  if (!m?.idx?.length) throw new Error('No mesh in the file');
  // (its texture coordinates as a level's file reads: loadLodMesh)
  if (m.uv) for (let i = 1; i < m.uv.length; i += 2) m.uv[i] = 1 - m.uv[i];
  return saveLevelMesh(store, id, level, m, { method: 'import', frame: 'file' });
}
/** A level's recipe changed (its method, parameters, lock, what it drops): made again when it is made by code. → the entry. */
export async function setLevelRecipe(store, id, level, patch = {}) {
  const E = await store.get(id);
  const L = normalizeLod(E?.lod);
  if (!L?.levels[level - 1]) throw new Error(`No LOD ${level}`);
  const specs = L.levels.map((l, k) => (k === level - 1 ? { ...l, ...patch, ...(patch.method && patch.method !== l.method ? { params: patch.params ?? {} } : {}) } : l));
  const R = normalizeLodSpec(specs[level - 1], level - 1);
  // (only the lock changed: the file stays as it is)
  if (Object.keys(patch).every((k) => k === 'locked') || !LOD_METHODS[R.method].made) {
    const lod = normalizeLod({ thresholds: L.thresholds, levels: specs.map((s, k) => (k === level - 1 ? { ...s, ...R, stale: R.locked ? s.stale : false } : s)) });
    return store.save({ ...E, lod, rev: (E.rev ?? 0) + 1 });
  }
  // (made again: this one unlocked for the making, then its lock as asked; the others as they are)
  const made = await saveLod(store, id, { levels: specs.map((s, k) => (k === level - 1 ? { ...s, locked: false } : { ...s, locked: true })) });
  const back = normalizeLod(made.lod);
  back.levels = back.levels.map((l, k) => ({ ...l, locked: k === level - 1 ? R.locked : L.levels[k].locked, ...(k !== level - 1 && L.levels[k].stale ? { stale: true } : {}), ...(k === level - 1 ? { stale: false } : {}) }));
  return store.save({ ...made, lod: normalizeLod(back) });
}

/** Remove an object's simpler mesh levels and their files. → the saved entry. */
export async function clearLod(store, id) {
  const E = await store.get(id);
  if (!E) return null;
  const old = normalizeLod(E.lod)?.levels?.map((l) => l.file) ?? [];
  for (const name of old) await store.db.del('files', `${id}/${name}`);
  const { lod: _lod, ...rest } = E;
  return store.save({ ...rest, files: E.files.filter((f) => !old.includes(f.name) && !/^lod\d+\.glb$/i.test(f.name)), rev: (E.rev ?? 0) + 1 });
}

/** Read one of an object's LOD meshes (level 1, 2, …): placed: true → in the Objects stage's frame. */
export async function loadLodMesh(store, entry, level, { placed = false } = {}) {
  const L = normalizeLod(entry?.lod);
  const lv = L?.levels?.[Math.max(1, Math.round(level)) - 1];
  if (!lv) return null;
  const file = (await store.files(entry.id)).find((f) => f.name === lv.file);
  if (!file) throw new Error(`LOD ${level} file is missing (${lv.file})`);
  const root = await parseModel([file]);
  let m = weldExact(fromObject3D(root));
  const named = glbRegionMaterials(file.data);
  m.regions = m.regions.map((r, k) => {
    const n = named[k];
    const p = entry.parts.find((q) => String(q.name).replace(/^object \/ /, '') === (n?.name ?? r.name)) ?? entry.parts[k];
    return { ...r, ...(n?.name ? { name: n.name } : {}), color: p?.color ?? n?.color ?? r.color, material: p?.material ?? n?.material ?? r.material, ...(p?.look ? { look: p.look } : {}), ...(p?.phys ? { phys: p.phys } : {}) };
  });
  if (m.uv) for (let i = 1; i < m.uv.length; i += 2) m.uv[i] = 1 - m.uv[i];
  if (placed && !isDesigned(entry)) {
    const raw = await store.model(entry.id);
    if (raw) {
      const M = entryMatrix(raw, meshParts(raw), entry.transform).matrix;
      const p = new THREE.Vector3();
      for (let i = 0; i < m.pos.length; i += 3) (p.set(m.pos[i], m.pos[i + 1], m.pos[i + 2]).applyMatrix4(M), (m.pos[i] = p.x), (m.pos[i + 1] = p.y), (m.pos[i + 2] = p.z));
    }
  }
  return m;
}

/**
 * An object's mesh to sculpt: a designed one's own (its regions named and made of what its entry
 * says, its photo, its regions' own maps), an imported one's mesh turned as its entry says (its parts
 * as regions, their textures and uv kept). null: its files are not in this browser.
 */
export async function loadDesign(store, id, { base = false } = {}) {
  const E = await store.get(id);
  if (!E) return null;
  let files = await store.files(id);
  if (!files.length) return null;
  // (its modifier stack's base, FEAT-143: the mesh to edit, the stack shown on it; its regions matched by name)
  const baseFile = base && E.design?.modifiers?.length && isDesigned(E) ? files.find((f) => f.name === BASE_FILE) : null;
  if (baseFile) files = [baseFile, ...files.filter((f) => !/\.(glb|gltf|obj|fbx|ply|stl)$/i.test(f.name))];
  const root = await parseModel(files);
  if (root.userData.pointCloud) return null;
  let m;
  if (isDesigned(E)) {
    m = fromObject3D(root);
    // (its sharp edges' twins, split for drawing, one vertex again: the sculpt's mesh)
    m = weldExact(m);
    const glb = baseFile ?? files.find((f) => f.name === E.main);
    const named = glb ? glbRegionMaterials(glb.data) : [];
    m.regions = m.regions.map((r, k) => {
      const n = named[k];
      const part = baseFile ? E.parts.find((p) => String(p.name).replace(/^object \/ /, '') === n?.name) : E.parts[k];
      const layers = part?.layers ?? n?.layers ?? null;
      // (its animated texture: the meta from its part or the .glb, the bytes from the file kept beside it)
      const am = part?.anim ?? n?.anim ?? null;
      const af = am?.file ? files.find((f) => f.name === am.file) : null;
      return { name: n?.name ?? String(part?.name ?? r.name).replace(/^object \/ /, ''), color: n?.color ?? part?.color ?? r.color, material: part?.material ?? n?.material ?? r.material, ...(n?.map ? { map: n.map } : {}), ...(n?.maps ? { maps: n.maps } : {}), ...(n?.tex || part?.tex ? { tex: part?.tex ?? n.tex } : {}), ...(af ? { anim: { ...am, data: af.data } } : {}), ...(part?.look ? { look: part.look } : n?.look ? { look: n.look } : {}), ...(layers?.length ? { layers: normalizeLayers(layers) } : {}), ...(part?.phys ? { phys: part.phys } : {}) };
    });
    // (glTF's v runs down the image: back to three.js's)
    if (m.uv) for (let i = 1; i < m.uv.length; i += 2) m.uv[i] = 1 - m.uv[i];
    // (not one of its looks' maps, PLAN3 HL: the frigate's flags were her photo, over the whole ship)
    const lookFiles = new Set(Object.values(E.looks?.variants ?? {}).flatMap((L) => Object.values(L?.maps ?? {})));
    const tex = files.find((f) => /\.(jpe?g|png|webp)$/i.test(f.name) && !lookFiles.has(f.name));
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
/**
 * ⧉ Duplicate (WP-DUPLICATE, files/duplicate.js): a copy of the object, whole: its entry (regions, materials and layers,
 * pieces, lines, LODs, groom, rig, every field the library keeps) and its files (mesh, maps, LOD meshes), "<name> (copy)"
 * (made unique), a fresh id re-pointed where it names itself; its library pieces (children) copied with it, theirs the
 * copy. A project library object (built in) is copied into the user's library: the copy is theirs, editable.
 * o.parentId: (a child's) the copy's parent. → the copy's entry (null: no such object).
 */
export async function duplicateObject(store, id, o = {}) {
  const E = await store.get(id);
  if (!E) return null;
  const all = o.all ?? (await store.list());
  const C0 = duplicateRecord(E, { taken: all.map((e) => e.name), kind: 'object', newId: (name) => newId(name), normalize: normalizeEntry, extra: { created: Date.now(), rev: 0 } });
  delete C0.savedAt;
  if (o.parentId) C0.parentId = o.parentId;
  const taken = all.concat([C0]);
  // (its pieces made library objects: each copied, the copy's)
  if (Array.isArray(E.children) && E.children.length) {
    const kids = [];
    for (const k of E.children) {
      const K = await duplicateObject(store, k, { parentId: C0.id, all: taken }).catch(() => null);
      if (K) (kids.push(K.id), taken.push(K));
    }
    C0.children = kids;
  }
  await store.putFiles(C0.id, await store.files(id));
  return store.save(C0);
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

/** A garment's levels of detail (FEAT-199, FEAT-204): far off, at the figure's rung, a third of its faces. */
export const GARMENT_LEVELS = { thresholds: [25], levels: [{ method: 'decimate', params: { ratio: 0.35 } }] };

/**
 * The figure a piece is taken from, as a box: all his mesh's triangles (the pieces already saved apart are still in it)
 * but his headwear's (a hat's piece or region: a hat makes him no taller), its whole box when that leaves nothing.
 * → [[min], [max]].
 */
export function figureBox(mesh, pieces) {
  const hat = new Set();
  for (const p of pieces) if (garmentTagFor(p.name)?.kind === 'headwear') for (const t of pieceFaces(mesh, p)) hat.add(t);
  const hatRegion = new Set((mesh.regions ?? []).map((r, k) => (garmentTagFor(r.name)?.kind === 'headwear' ? k : -1)).filter((k) => k >= 0));
  const tris = new Set();
  for (let t = 0; t < mesh.idx.length / 3; t++) if (!hat.has(t) && !hatRegion.has(mesh.reg?.[t])) tris.add(t);
  if (!tris.size) return boxOf(mesh.pos);
  const pos = [];
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const v = mesh.idx[t * 3 + k];
    pos.push(mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2]);
  }
  return boxOf(pos);
}

/**
 * A piece of an object converted into an object of the 📦 Objects library: its faces become a
 * designed object (its own .glb, shape and entry, its material, physics, tags and design.from
 * 'piece'), linked to the parent (parentId). The piece leaves the parent's pieces list when the
 * parent has others. garment (FEAT-204): true (its kind proposed by its name, else its place on the figure), a kind
 * (objects/garmentTag.js GARMENT_KINDS) or a tag's fields: saved as a garment another figure can wear (tagged with
 * its kind, what it covers and the figure's frame; its levels of detail made). → { parent, child, piece }.
 */
export async function promotePiece(store, id, ref, { name = null, garment = null } = {}) {
  const P = await store.get(id);
  if (!P) throw new Error(`No object "${id}" in the library.`);
  const D = await loadDesign(store, id);
  if (!D?.mesh) throw new Error(`${P.name}: its mesh cannot be read.`);
  const pieces = piecesOf(P, D.mesh);
  const [piece, k] = findPiece(pieces, ref);
  const childMesh = meshOfPiece(D.mesh, piece);
  let tag = null;
  if (garment) {
    const kind = typeof garment === 'string' ? garment : garment.kind ?? null;
    tag = garmentTagFor(piece.name, boxOf(childMesh.pos), figureBox(D.mesh, pieces), { material: piece.material, from: P.id, piece: piece.name, kind });
    if (!tag) throw new Error(`${piece.name}: not known as a garment (give its kind: headwear, top, shirt, vest, cloak, dress, trousers, skirt, footwear, handwear, belt, scarf, eyewear).`);
    if (typeof garment === 'object') tag = normalizeGarment({ ...tag, ...garment, box: tag.box, source: { ...tag.source, ...(garment.source ?? {}) } });
  }
  const all = await store.list();
  const child = await saveDesign(store, childMesh, {
    name: uniqueName(all, name ?? piece.name),
    source: 'designed',
    design: { from: 'piece', parentId: P.id, pieceId: piece.id },
    category: P.category ?? categoryOf(P),
    thumb: null,
  });
  const savedChild = await store.save(normalizeEntry({
    ...child,
    parentId: P.id,
    tags: [...new Set([...(piece.tags ?? []), ...(P.tags ?? []).filter((t) => ['gear', 'garment'].includes(t)), ...(tag ? ['garment', tag.kind] : [])])],
    ...(tag ? { garment: tag } : {}),
    ...(piece.phys ? { parts: child.parts.map((p) => ({ ...p, phys: piece.phys })) } : {}),
    ...(piece.material ? { parts: child.parts.map((p) => ({ ...p, material: piece.material })) } : {}),
  }));
  // (a garment: its levels of detail, so far off it is drawn at its own: FEAT-199)
  const made = tag ? await saveLod(store, savedChild.id, GARMENT_LEVELS).catch(() => savedChild) : savedChild;
  const left = pieces.filter((_, q) => q !== k);
  const parent = left.length
    ? await saveDesign(store, D.mesh, { entry: normalizeEntry({ ...P, pieces: left, children: [...new Set([...(P.children ?? []), savedChild.id])] }), design: P.design ?? {}, thumb: null })
    : await store.save(normalizeEntry({ ...P, children: [...new Set([...(P.children ?? []), savedChild.id])] }));
  return { parent, child: made, piece };
}

/**
 * Another object of the library pulled into an object as a piece: its mesh joins this object's
 * mesh (its regions after, named '<child> / <region>'), a piece is added for it, and the other
 * object is taken out of the library. → { parent, piece }.
 */
export async function absorbObject(store, parentId, childId, { name = null } = {}) {
  const P = await store.get(parentId);
  const C = await store.get(childId);
  if (!P) throw new Error(`No object "${parentId}" in the library.`);
  if (!C) throw new Error(`No object "${childId}" in the library.`);
  if (parentId === childId) throw new Error('An object cannot be pulled into itself.');
  const PD = await loadDesign(store, parentId);
  const CD = await loadDesign(store, childId);
  if (!PD?.mesh || !CD?.mesh) throw new Error('Its mesh (or the other object’s) cannot be read.');
  const pieces = piecesOf(P, PD.mesh);
  const base = PD.mesh.regions.length;
  const cm = cloneMesh(CD.mesh);
  cm.regions = cm.regions.map((r) => ({ ...r, name: `${C.name} / ${r.name}` }));
  const merged = mergeMeshes(PD.mesh, cm);
  const phys = CD.entry?.parts?.[0]?.phys ?? null;
  const piece = normalizePiece({
    name: name ?? C.name,
    regions: cm.regions.map((_, k) => base + k),
    material: CD.mesh.regions[0]?.material,
    ...(phys ? { phys } : {}),
    tags: C.tags ?? [],
  }, pieces.length);
  const parent = await saveDesign(store, merged, {
    entry: normalizeEntry({ ...P, pieces: [...pieces, piece], children: (P.children ?? []).filter((c) => c !== childId), tags: [...new Set([...(P.tags ?? []), ...(C.tags ?? []).filter((t) => ['gear', 'garment'].includes(t))])] }),
    design: P.design ?? {},
    thumb: null,
  });
  await deleteObject(store, childId);
  return { parent, piece };
}

export { proposePieces };

/** The objects named in the library, for other modules (the Rig's props, the Story): [{ id, name, category }]. */
export function objectNames(entries) {
  return entries.map((e) => ({ id: e.id, name: e.name, category: categoryOf(e) })).sort((a, b) => a.name.localeCompare(b.name));
}
