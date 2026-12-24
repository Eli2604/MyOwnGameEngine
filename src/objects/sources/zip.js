/**
 * A small zip reader (FEAT-336, WP-SOURCES): the ambientCG downloads and the packs dropped on the model
 * library (Kenney, Quaternius) are zips. No dependency: the central directory is read from the end of
 * the file, each entry's data found from its local header, stored entries taken as they are and
 * deflated ones inflated by the browser's DecompressionStream('deflate-raw') (node: zlib's
 * inflateRawSync, passed in by the caller or found when it runs). No zip64, no encryption.
 *
 *   const z = readZip(bytes)                 → { entries: [{ name, size, packed, method, dir }], read(name) }
 *   await z.read('a/b.glb')                  → Uint8Array (the whole file)
 */

const EOCD = 0x06054b50;
const CEN = 0x02014b50;
const LOC = 0x04034b50;

const u8 = (b) => (b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength));

/** The end-of-central-directory record's offset (searched back over its comment), or -1. */
export function findEocd(bytes) {
  const b = u8(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const stop = Math.max(0, b.length - 22 - 0xffff);
  for (let i = b.length - 22; i >= stop; i--) if (dv.getUint32(i, true) === EOCD) return i;
  return -1;
}

/** Raw deflate → bytes: zlib in node, DecompressionStream in the browser. */
async function inflateRaw(data, inflate) {
  if (inflate) return u8(await inflate(data));
  if (typeof DecompressionStream === 'function') {
    const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  const zlib = await import(/* @vite-ignore */ 'node:zlib');
  return u8(zlib.inflateRawSync(data));
}

/**
 * The zip's entries and a reader. bytes: Uint8Array / ArrayBuffer / Buffer. opts.inflate(data) → bytes
 * (or a promise): the raw-deflate decoder to use instead of the built-in one.
 */
export function readZip(bytes, { inflate = null } = {}) {
  const b = u8(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const e = findEocd(b);
  if (e < 0) throw new Error('not a zip file (no end of central directory)');
  const count = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  if (p === 0xffffffff || count === 0xffff) throw new Error('zip64 files are not read here');
  const dec = new TextDecoder();
  const entries = [];
  const at = new Map();
  for (let i = 0; i < count; i++) {
    if (p + 46 > b.length || dv.getUint32(p, true) !== CEN) throw new Error('zip central directory is broken');
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const packed = dv.getUint32(p + 20, true);
    const size = dv.getUint32(p + 24, true);
    const nLen = dv.getUint16(p + 28, true);
    const xLen = dv.getUint16(p + 30, true);
    const cLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nLen)).replace(/\\/g, '/');
    const E = { name, size, packed, method, dir: name.endsWith('/'), encrypted: !!(flags & 1) };
    entries.push(E);
    at.set(name, { ...E, local });
    p += 46 + nLen + xLen + cLen;
  }
  async function read(name) {
    const E = at.get(name);
    if (!E) throw new Error(`no "${name}" in the zip`);
    if (E.encrypted) throw new Error(`"${name}" is encrypted`);
    if (dv.getUint32(E.local, true) !== LOC) throw new Error(`"${name}": its local header is broken`);
    const start = E.local + 30 + dv.getUint16(E.local + 26, true) + dv.getUint16(E.local + 28, true);
    const data = b.subarray(start, start + E.packed);
    if (E.method === 0) return data.slice();
    if (E.method === 8) {
      const out = await inflateRaw(data, inflate);
      if (out.length !== E.size) throw new Error(`"${name}": inflated to ${out.length} bytes, not ${E.size}`);
      return out;
    }
    throw new Error(`"${name}": compression method ${E.method} is not read here`);
  }
  return { entries, read };
}

/** The base name of a zip path (no folders). */
export const baseName = (p) => String(p).split('/').pop();
/** The extension, lower case, no dot. */
export const extOf = (p) => (/\.([a-z0-9]+)$/i.exec(String(p))?.[1] ?? '').toLowerCase();
