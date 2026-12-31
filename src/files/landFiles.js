/**
 * The land files (FEAT-200 stage 7, WP-MODELFILES7): the lands the scenes place (the islands, the camp island, a beach,
 * the rocky coasts, the dragon isle's windows) baked by tools/authoring/landFiles.mjs from their generators, one file
 * per set of parameters and voxel size, laid by src/world/gen/terrain/landFile.js (models/landModel.js makes them
 * models). Their index is read before anything that imports this module runs (top-level await, the pattern of
 * files/landMaps.js); a file itself when it is needed: in node from the disk when asked (landFile), in the page and a
 * module worker before a scene is built (loadLandFiles: main.js and sim/prebuild.worker.js read a scene's lands,
 * models/landModel.js sceneLandIds).
 *
 *   LAND_DIR                       'library/lands/generated'
 *   LAND_FILES                     the ids listed (its index.json): '<model>/<hash>-h<cm>'
 *   landFile(id)                   → the file, its arrays decoded, or null (not listed, or not read; node reads it now)
 *   registerLandFile(id, file)     one made in memory (the authoring tool's check, the tests)
 *   landFileId(model, params, h)   a file's id: <model>/<hash of its parameters (all: resolved)>-h<cm>
 *   landFileNear(id)               it, else the one of its parameters made at the nearest voxel size, else null
 *   sceneLandIds(scene)            the files a scene's lands read (each at its world's voxel size; the lands: the model
 *                                  files of shape 'land', files/modelFiles.js)
 *   landsReady(scene), loadSceneLands(scene)   whether they are read, read them (the page and the prebuild worker,
 *                                  before a scene is built: main.js, sim/prebuild.worker.js)
 *   loadLandFiles(ids?)            read them (those not read yet; all listed: none given, the index read again first)
 *   landFilesRead(ids)             whether they are all read
 *   encodeLandArrays(arrays)       → { table, bytes } (before deflating: the authoring tool deflates them)
 *   decodeLandArrays(file, bytes)  its arrays into the file, in place (bytes: inflated)
 *
 * A file: <id>.land.json (format 'fireSim.land': its model, parameters, voxel size, its blocks: cells, columns, prims,
 * features, built; landFile.js says what each holds) and <id>.land.bin (its arrays, one after another, deflated):
 * `arrays` [{ at: 'cells.top' (where it goes), type, n }] in that order, a type one of
 *   i16d  whole numbers kept as differences (each from the one before), int16 little-endian
 *   u8    bytes
 *   f32   float32 (a height field's lo and hi, as made)
 *   f64   float64 (as made)
 *   f64x  float64 kept as the bits' difference (xor) from the one before: a smooth field's levels (as made: the same
 *         numbers, the same voxels; the xor of neighbours mostly zero bytes, which deflate well)
 *   f64r  float64 kept as the bits' difference from a guess: `ref` (an array read before it) less `minus` (a column's
 *         bottom from its top: mostly the same number, zero bytes)
 *   json  a value as JSON text (utf-8; n its bytes): what stands on the cells, the rest of the prims, what else it built
 *
 * Pure: no three.js, no DOM.
 */
import { readPublicJson, readPublicBytes, isNode } from './publicFiles.js';
import { MODEL_DEFS } from './modelFiles.js';

export const LAND_DIR = 'library/lands/generated';
export const LAND_FILES = [];
const FILES = {};

const SIZE = { i16d: 2, u8: 1, f32: 4, f64: 8, f64x: 8, f64r: 8 };
const getAt = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);

/** The arrays' bytes (before deflating) and their table: arrays [{ at, type, data, ref?, minus? }] (f64r: refData its guess's array). */
export function encodeLandArrays(arrays) {
  arrays = arrays.map((A) => (A.type === 'json' ? { ...A, data: new TextEncoder().encode(JSON.stringify(A.data)) } : A));
  const n = arrays.reduce((s, A) => s + A.data.length * (SIZE[A.type] ?? 1), 0);
  const bytes = new Uint8Array(n);
  const dv = new DataView(bytes.buffer);
  let o = 0;
  for (const A of arrays) {
    const d = A.data;
    if (A.type === 'i16d') {
      let prev = 0;
      for (let i = 0; i < d.length; i++) {
        const v = d[i] - prev;
        if (v < -32768 || v > 32767 || !Number.isInteger(d[i])) throw new Error(`landFiles: ${A.at}[${i}] = ${d[i]} does not fit`);
        dv.setInt16(o, v, true);
        o += 2;
        prev = d[i];
      }
    } else if (A.type === 'u8' || A.type === 'json') for (let i = 0; i < d.length; i++) dv.setUint8(o++, d[i]);
    else if (A.type === 'f64r') {
      const F = new Float64Array(d), U = new Uint32Array(F.buffer), G = new Float64Array(d.length), V = new Uint32Array(G.buffer);
      for (let i = 0; i < d.length; i++) G[i] = A.refData[i] - A.minus;
      for (let i = 0; i < F.length; i++, o += 8) {
        dv.setUint32(o, U[2 * i] ^ V[2 * i], true);
        dv.setUint32(o + 4, U[2 * i + 1] ^ V[2 * i + 1], true);
      }
    }
    else if (A.type === 'f32') for (let i = 0; i < d.length; i++, o += 4) dv.setFloat32(o, d[i], true);
    else if (A.type === 'f64') for (let i = 0; i < d.length; i++, o += 8) dv.setFloat64(o, d[i], true);
    else if (A.type === 'f64x') {
      const F = new Float64Array(d), U = new Uint32Array(F.buffer);
      for (let i = 0; i < F.length; i++, o += 8) {
        dv.setUint32(o, U[2 * i] ^ (i ? U[2 * i - 2] : 0), true);
        dv.setUint32(o + 4, U[2 * i + 1] ^ (i ? U[2 * i - 1] : 0), true);
      }
    } else throw new Error(`landFiles: no type ${A.type}`);
  }
  return { table: arrays.map((A) => ({ at: A.at, type: A.type, n: A.data.length, ...(A.type === 'f64r' ? { ref: A.ref, minus: A.minus } : {}) })), bytes };
}

/** Put a path's value into an object ('cells.top', 'columns.2.lo'). */
function putAt(obj, path, v) {
  const k = path.split('.');
  let o = obj;
  for (let i = 0; i < k.length - 1; i++) o = o[k[i]];
  o[k[k.length - 1]] = v;
}

/** The file's arrays from its (inflated) bytes, put where its table says. */
export function decodeLandArrays(file, bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  for (const A of file.arrays ?? []) {
    let d;
    if (A.type === 'i16d') {
      d = new Int32Array(A.n);
      let prev = 0;
      for (let i = 0; i < A.n; i++, o += 2) d[i] = prev += dv.getInt16(o, true);
    } else if (A.type === 'u8') {
      d = bytes.slice(o, o + A.n);
      o += A.n;
    } else if (A.type === 'json') {
      d = JSON.parse(new TextDecoder().decode(bytes.subarray(o, o + A.n)));
      o += A.n;
    } else if (A.type === 'f64r') {
      d = new Float64Array(A.n);
      const R = getAt(file, A.ref), G = new Float64Array(A.n), V = new Uint32Array(G.buffer), U = new Uint32Array(d.buffer);
      for (let i = 0; i < A.n; i++) G[i] = R[i] - A.minus;
      for (let i = 0; i < A.n; i++, o += 8) {
        U[2 * i] = dv.getUint32(o, true) ^ V[2 * i];
        U[2 * i + 1] = dv.getUint32(o + 4, true) ^ V[2 * i + 1];
      }
    } else if (A.type === 'f32') {
      d = new Float32Array(A.n);
      for (let i = 0; i < A.n; i++, o += 4) d[i] = dv.getFloat32(o, true);
    } else if (A.type === 'f64') {
      d = new Float64Array(A.n);
      for (let i = 0; i < A.n; i++, o += 8) d[i] = dv.getFloat64(o, true);
    } else if (A.type === 'f64x') {
      d = new Float64Array(A.n);
      const U = new Uint32Array(d.buffer);
      for (let i = 0; i < A.n; i++, o += 8) {
        U[2 * i] = dv.getUint32(o, true) ^ (i ? U[2 * i - 2] : 0);
        U[2 * i + 1] = dv.getUint32(o + 4, true) ^ (i ? U[2 * i - 1] : 0);
      }
    } else throw new Error(`landFiles: no type ${A.type}`);
    putAt(file, A.at, d);
  }
  if (o !== bytes.length) throw new Error(`landFiles: ${bytes.length} bytes for ${o}`);
  return file;
}

async function inflate(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}

/** Read the index of the land files (again). */
async function loadIndex() {
  try {
    const list = (await readPublicJson(`${LAND_DIR}/index.json`)).files ?? [];
    LAND_FILES.splice(0, LAND_FILES.length, ...list);
  } catch (e) {
    console.warn(`landFiles: ${LAND_DIR}/index.json not read: ${e.message}`);
  }
}

/** Read the land files (the ids given, those listed and not read yet; none given: all listed, the index again). → the ids read */
export async function loadLandFiles(ids = null) {
  if (ids == null) {
    await loadIndex();
    ids = LAND_FILES;
  } else ids = ids.filter((id) => !FILES[id] && LAND_FILES.includes(id));
  await Promise.all(ids.map(async (id) => {
    try {
      const file = await readPublicJson(`${LAND_DIR}/${id}.land.json`);
      FILES[id] = decodeLandArrays(file, await inflate(await readPublicBytes(`${LAND_DIR}/${id}.land.bin`)));
    } catch (e) {
      delete FILES[id];
      console.warn(`landFiles: ${LAND_DIR}/${id} not read: ${e.message}`);
    }
  }));
  return ids.filter((id) => FILES[id]);
}

/** A land file made in memory (decoded), under its id. */
export function registerLandFile(id, file) {
  FILES[id] = file;
  if (!LAND_FILES.includes(id)) LAND_FILES.push(id);
}

/** Whether these land files are all read (those not listed count as read: there is nothing to read). */
export const landFilesRead = (ids) => ids.every((id) => FILES[id] || !LAND_FILES.includes(id));

/** Node: a listed file read from the disk now (the page reads them before a scene is built). */
function readNow(id) {
  if (!(isNode && typeof process.getBuiltinModule === 'function') || !LAND_FILES.includes(id)) return null;
  try {
    const fs = process.getBuiltinModule('node:fs'), zlib = process.getBuiltinModule('node:zlib');
    const at = (ext) => new URL(`../../public/${LAND_DIR}/${id}.land.${ext}`, import.meta.url);
    return (FILES[id] = decodeLandArrays(JSON.parse(fs.readFileSync(at('json'), 'utf8')), new Uint8Array(zlib.inflateSync(fs.readFileSync(at('bin'))))));
  } catch (e) {
    console.warn(`landFiles: ${LAND_DIR}/${id} not read: ${e.message}`);
    return null;
  }
}

/** A short hash of a string (FNV-1a, 32 bits, hex; models/primFile.js's). */
function hash(s) {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return x.toString(16).padStart(8, '0');
}

/** The parameters in a stable order (models/primFile.js shapeParams: every one shapes a land). */
const shapeParams = (params) => Object.fromEntries(Object.keys(params).sort().filter((k) => params[k] !== undefined).map((k) => [k, params[k]]));

/**
 * Its file's id for these parameters (resolved: the model's defaults filled in; every one shapes it) at the voxel size h
 * it is made for (its levels are kept as made: one file wherever its frame stands).
 */
export function landFileId(model, params, h = 0.25) {
  return `${model}/${hash(JSON.stringify(shapeParams(params)))}-h${Math.round(h * 1000) / 10}`;
}

/**
 * The file for an id, else the one of its parameters made at the nearest voxel size (a scene built finer or coarser:
 * main.js voxelScale; laid as made, its cells that size, voxelized at the world's), else null.
 */
export function landFileNear(id) {
  if (LAND_FILES.includes(id)) return id;
  const stem = id.slice(0, id.lastIndexOf('-h') + 2), h = parseFloat(id.slice(stem.length));
  let best = null, d = Infinity;
  for (const f of LAND_FILES) if (f.startsWith(stem)) {
    const dd = Math.abs(Math.log(parseFloat(f.slice(stem.length)) / h));
    if (dd < d) (d = dd), (best = f);
  }
  return best;
}

/** The land files a scene's lands read: each placement's parameters (its model's defaults filled in) at its world's voxel size. */
export function sceneLandIds(scene) {
  const out = new Set();
  const seen = new Set();
  const walk = (o, h) => {
    if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o)) return;
    seen.add(o);
    if (Array.isArray(o)) return o.forEach((v) => walk(v, h));
    const hh = typeof o.world?.h === 'number' ? o.world.h : h;
    const D = typeof o.type === 'string' ? MODEL_DEFS[o.type] : null;
    const M = D?.shape?.kind === 'land' ? D : null;
    if (M) out.add(landFileId(o.type, Object.fromEntries(Object.entries(M.params).map(([k, S]) => [k, o.params?.[k] ?? S.value])), hh));
    for (const v of Object.values(o)) walk(v, hh);
  };
  const k = scene?.voxelScale && scene.voxelScale !== 1 ? scene.voxelScale : 1;
  walk(scene, 0.25);
  return [...out].map((id) => {
    if (k === 1) return landFileNear(id) ?? id;
    const stem = id.slice(0, id.lastIndexOf('-h') + 2);
    return landFileNear(`${stem}${Math.round(parseFloat(id.slice(stem.length)) * k * 10) / 10}`) ?? id;
  });
}

export const landsReady = (scene) => landFilesRead(sceneLandIds(scene));
export const loadSceneLands = (scene) => loadLandFiles(sceneLandIds(scene));

/** A land file by its id, or null. */
export const landFile = (id) => FILES[id] ?? readNow(id);

await loadIndex();
