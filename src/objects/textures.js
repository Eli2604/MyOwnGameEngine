/**
 * The textures of an imported model kept when it is made sculptable (the 📦 Objects module): each
 * region's colour map as the bytes of its image ({ name, mime, data }), found where the file has it:
 *
 *   glTF / GLB   the material's baseColorTexture, by the loader's associations (models/meshTools.js
 *                GLTF_INFO): its image in the GLB's binary chunk, a data: URI, or a file beside it
 *   OBJ          the .mtl's map_Kd for the material's name: the file of that name beside it
 *   any other    (an FBX, …) a file whose name the texture names; else, in a browser, the image the
 *                loader decoded, drawn and written as a PNG
 *
 * The uv come with the mesh (objects/design.js fromObject3D); a glTF's v runs down the image, the
 * others' up (the library turns a glTF's over: uvFlipFor). Pure JS but for the last fallback, so
 * node tests it.
 */
import { GLTF_INFO, ext } from '../models/meshTools.js';

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const base = (s) => decodeURIComponent(String(s ?? '').split(/[?#]/)[0].split(/[\\/]/).pop() ?? '').toLowerCase();
const bytesOf = (d) => (d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
const fileNamed = (files, name) => {
  const b = base(name);
  return b ? files.find((f) => base(f.name) === b) ?? null : null;
};
const asMap = (f) => (f ? { name: base(f.name) || 'texture.png', mime: MIME[ext(f.name)] ?? 'image/png', data: bytesOf(f.data) } : null);

/** Does this model's uv run down its image (glTF): turned over to three.js's way (v up) when kept. */
export const uvFlipFor = (files) => {
  const main = files.find((f) => ext(f.name) === 'glb') ?? files.find((f) => ext(f.name) === 'gltf');
  return !!main;
};

/** A GLB's chunks: { json, bin (Uint8Array) } (null: not a GLB). */
export function glbChunks(data) {
  const b = bytesOf(data);
  if (b.length < 20 || new TextDecoder().decode(b.subarray(0, 4)) !== 'glTF') return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + jl)));
  let bin = null;
  const o = 20 + jl;
  if (o + 8 <= b.length && dv.getUint32(o + 4, true) === 0x004e4942) bin = b.subarray(o + 8, o + 8 + dv.getUint32(o, true));
  return { json, bin };
}

/** A glTF image's bytes: { name, mime, data } or null (its bufferView in bin, a data: URI, a file of its name). */
export function gltfImage(J, si, bin, files = []) {
  const im = J.images?.[si];
  if (!im) return null;
  if (im.bufferView != null && bin) {
    const v = J.bufferViews[im.bufferView];
    const data = bin.slice(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const mime = im.mimeType ?? 'image/png';
    return { name: `${im.name || `image${si}`}.${mime.split('/')[1] === 'jpeg' ? 'jpg' : mime.split('/')[1] ?? 'png'}`.toLowerCase(), mime, data };
  }
  if (im.uri?.startsWith('data:')) {
    const [head, b64] = im.uri.split(',');
    const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'image/png';
    const s = atob(b64);
    const data = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) data[i] = s.charCodeAt(i);
    return { name: `image${si}.${mime.split('/')[1] === 'jpeg' ? 'jpg' : 'png'}`, mime, data };
  }
  return asMap(fileNamed(files, im.uri));
}

/** A glTF material's colour map (its index in J.materials). */
function gltfMaterialMap(J, mi, bin, files) {
  const ti = J.materials?.[mi]?.pbrMetallicRoughness?.baseColorTexture?.index;
  const T = ti != null ? J.textures?.[ti] : null;
  if (!T) return null;
  const si = T.source ?? T.extensions?.EXT_texture_webp?.source ?? T.extensions?.KHR_texture_basisu?.source;
  return gltfImage(J, si, bin, files);
}

/** A glTF material's other maps: { normal, rough (metallicRoughness: packed), ao, emissive } (null: none). */
function gltfSlotMaps(J, mi, bin, files) {
  const q = J.materials?.[mi];
  if (!q) return null;
  const img = (ref) => {
    const T = ref?.index != null ? J.textures?.[ref.index] : null;
    return T ? gltfImage(J, T.source ?? T.extensions?.EXT_texture_webp?.source, bin, files) : null;
  };
  const out = {};
  const n = img(q.normalTexture), r = img(q.pbrMetallicRoughness?.metallicRoughnessTexture), a = img(q.occlusionTexture), e = img(q.emissiveTexture);
  if (n) out.normal = n;
  if (r) out.rough = { ...r, packed: true };
  if (a) out.ao = a;
  if (e) out.emissive = e;
  return Object.keys(out).length ? out : null;
}
/** An .mtl's other maps (norm / bump, map_Pr, map_Pm, map_Ke, map_ao): { material: { slot: file } }. */
export function mtlSlotMaps(text) {
  const out = {};
  let cur = null;
  const key = { norm: 'normal', map_bump: 'normal', bump: 'normal', map_pr: 'rough', map_pm: 'metal', map_ke: 'emissive', map_ao: 'ao' };
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim();
    const m = /^newmtl\s+(.+)$/.exec(t);
    if (m) cur = m[1].trim();
    else if (cur) {
      const k = key[t.split(/\s+/)[0].toLowerCase()];
      if (k) (out[cur] ??= {})[k] = t.split(/\s+/).pop();
    }
  }
  return out;
}
/**
 * Each region's other maps (normal, roughness, metalness, occlusion, emissive) for the materials it came
 * from: a glTF's by its material, an OBJ's by its .mtl, else the images the loader decoded (an FBX's).
 * → [{ slot: map } | null].
 */
export async function regionSlotMaps(root, files, mats) {
  const G = GLTF_INFO.get(root);
  const glb = files.find((f) => ext(f.name) === 'glb');
  const bin = G && glb ? glbChunks(glb.data)?.bin ?? null : null;
  const mtl = files.find((f) => ext(f.name) === 'mtl');
  const obj = mtl ? mtlSlotMaps(typeof mtl.data === 'string' ? mtl.data : new TextDecoder().decode(bytesOf(mtl.data))) : null;
  const out = [];
  for (const M of mats) {
    let got = null;
    const mi = M && G ? G.associations?.get(M)?.materials : null;
    if (mi != null) got = gltfSlotMaps(G.json, mi, bin, files);
    else if (M && obj?.[M.name]) {
      got = {};
      for (const [k, f] of Object.entries(obj[M.name])) {
        const im = asMap(fileNamed(files, f));
        if (im) got[k] = im;
      }
    } else if (M) {
      got = {};
      for (const [k, p] of [['normal', 'normalMap'], ['rough', 'roughnessMap'], ['metal', 'metalnessMap'], ['ao', 'aoMap'], ['emissive', 'emissiveMap']]) {
        const T = M[p];
        if (!T) continue;
        const im = asMap(fileNamed(files, T.name) ?? fileNamed(files, T.image?.src ?? T.source?.data?.src)) ?? (await decodedMap(T));
        if (im) got[k] = im;
      }
    }
    out.push(got && Object.keys(got).length ? got : null);
  }
  return out;
}

/** An .mtl's colour maps: { material name: file name }. */
export function mtlMaps(text) {
  const out = {};
  let cur = null;
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim();
    const m = /^newmtl\s+(.+)$/.exec(t);
    if (m) cur = m[1].trim();
    else if (cur && /^map_Kd\s/i.test(t)) out[cur] = t.split(/\s+/).pop();
  }
  return out;
}

/** (in a browser: the image a loader decoded, as PNG bytes) */
async function decodedMap(tex) {
  const img = tex?.image;
  if (!img?.width || typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d').drawImage(img, 0, 0);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    return blob ? { name: `${(tex.name || 'texture').replace(/\.[^.]+$/, '')}.png`.toLowerCase(), mime: 'image/png', data: new Uint8Array(await blob.arrayBuffer()) } : null;
  } catch {
    return null;
  }
}

/**
 * Each region's colour map, for the materials it came from (fromObject3D's `materials`): → [map | null].
 * root: the scene parseModel read from files.
 */
export async function regionMaps(root, files, mats) {
  const G = GLTF_INFO.get(root);
  const glb = files.find((f) => ext(f.name) === 'glb');
  const bin = G && glb ? glbChunks(glb.data)?.bin ?? null : null;
  const mtl = files.find((f) => ext(f.name) === 'mtl');
  const obj = mtl ? mtlMaps(typeof mtl.data === 'string' ? mtl.data : new TextDecoder().decode(bytesOf(mtl.data))) : null;
  const out = [];
  for (const M of mats) {
    let map = null;
    if (M && G) {
      const mi = G.associations?.get(M)?.materials;
      if (mi != null) map = gltfMaterialMap(G.json, mi, bin, files);
    }
    if (!map && M && obj?.[M.name]) map = asMap(fileNamed(files, obj[M.name]));
    if (!map && M?.map) map = asMap(fileNamed(files, M.map.name) ?? fileNamed(files, M.map.image?.src ?? M.map.source?.data?.src)) ?? (await decodedMap(M.map));
    out.push(map);
  }
  return out;
}
