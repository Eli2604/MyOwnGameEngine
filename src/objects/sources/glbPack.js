/**
 * A glTF with its files packed as one GLB (FEAT-336, WP-SOURCES): Poly Haven's models come as a .gltf, a
 * .bin and JPG maps; the library keeps one .glb. Pure: the gltf's JSON and a reader of the files it names
 * in, the GLB's bytes out. Every buffer becomes part of the one binary chunk (its views moved along), every
 * image with a uri a view of it (its mimeType set). Data URIs are decoded. Nothing is re-encoded.
 *
 *   const glb = await packGlb(gltfJson, async (uri) => bytes)
 */

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', ktx2: 'image/ktx2' };
const pad4 = (n) => (n + 3) & ~3;
const u8 = (b) => (b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength));

function fromDataUri(uri) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(uri);
  if (!m) return null;
  if (!m[2]) return { mime: m[1], bytes: new TextEncoder().encode(decodeURIComponent(m[3])) };
  const bin = typeof atob === 'function' ? atob(m[3]) : Buffer.from(m[3], 'base64').toString('binary');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return { mime: m[1], bytes: out };
}

/** The image's MIME type from its uri's extension (or the data URI's own). */
export function imageMime(uri, given) {
  if (given) return given;
  const d = /^data:([^;,]+)/.exec(uri ?? '');
  if (d) return d[1];
  const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(uri ?? '')?.[1]?.toLowerCase();
  return MIME[ext] ?? 'application/octet-stream';
}

/**
 * gltf: the parsed JSON (not changed: a copy is packed). read(uri) → bytes (Uint8Array / ArrayBuffer / Buffer),
 * or a promise of them, for each external uri (decoded, relative to the .gltf). → Uint8Array (the GLB).
 */
export async function packGlb(gltf, read) {
  const G = JSON.parse(JSON.stringify(gltf));
  const chunks = [];
  let length = 0;
  const add = (bytes) => {
    const at = length;
    chunks.push({ at, bytes });
    length = pad4(at + bytes.length);
    return at;
  };
  const get = async (uri) => {
    const d = fromDataUri(uri);
    if (d) return d.bytes;
    return u8(await read(decodeURIComponent(uri)));
  };
  // (every buffer into the one, its views moved by where it went)
  const where = [];
  for (const [i, buf] of (G.buffers ?? []).entries()) {
    if (buf.uri == null) throw new Error(`buffer ${i} has no uri (already a GLB's?)`);
    const bytes = await get(buf.uri);
    where[i] = add(bytes.subarray(0, buf.byteLength ?? bytes.length));
  }
  for (const v of G.bufferViews ?? []) {
    v.byteOffset = (v.byteOffset ?? 0) + (where[v.buffer] ?? 0);
    v.buffer = 0;
  }
  // (every image with a uri: a view of the one buffer)
  G.bufferViews ??= [];
  for (const img of G.images ?? []) {
    if (img.uri == null) continue;
    const bytes = await get(img.uri);
    const at = add(bytes);
    img.mimeType = imageMime(img.uri, img.mimeType);
    img.bufferView = G.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length }) - 1;
    delete img.uri;
  }
  if (!G.bufferViews.length) delete G.bufferViews;
  G.buffers = length ? [{ byteLength: length }] : [];
  if (!G.buffers.length) delete G.buffers;
  const bin = new Uint8Array(length);
  for (const c of chunks) bin.set(c.bytes, c.at);
  const json = new TextEncoder().encode(JSON.stringify(G));
  const jLen = pad4(json.length);
  const total = 12 + 8 + jLen + (length ? 8 + length : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // glTF
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // JSON
  out.set(json, 20);
  out.fill(0x20, 20 + json.length, 20 + jLen);
  if (length) {
    dv.setUint32(20 + jLen, length, true);
    dv.setUint32(24 + jLen, 0x004e4942, true); // BIN
    out.set(bin, 28 + jLen);
  }
  return out;
}

/** The external files a glTF names (its buffers' and images' uris, data URIs left out), decoded. */
export function gltfUris(gltf) {
  return [...(gltf.buffers ?? []), ...(gltf.images ?? [])].map((x) => x.uri).filter((u) => u && !u.startsWith('data:')).map((u) => decodeURIComponent(u));
}

/** Is it a GLB (its magic)? */
export const isGlb = (bytes) => {
  const b = u8(bytes);
  return b.length >= 12 && b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46;
};
