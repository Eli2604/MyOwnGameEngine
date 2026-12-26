/**
 * The pictures scripts/rayRef.mjs reads and writes (FEAT-331), in node with no dependency: PNG (8-bit grey, RGB or RGBA,
 * not interlaced: what the browser's screenshots are) and PFM (RayEngine's linear float output: 'PF' colour or 'Pf'
 * grey, the rows bottom up, the byte order by the scale's sign).
 *
 *   readPng(buf)  -> { width, height, channels, data: Uint8Array }     writePng(width, height, rgba) -> Buffer
 *   readPfm(buf)  -> { width, height, data: Float32Array (RGB, top row first) }
 *   writePfm(width, height, rgb) -> Buffer (little-endian, colour)
 */
import zlib from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export function readPng(buf) {
  if (!Buffer.from(buf.subarray(0, 8)).equals(SIG)) throw new Error('readPng: not a PNG');
  let p = 8, width = 0, height = 0, depth = 0, type = 0, interlace = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), kind = buf.toString('latin1', p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8];
      type = body[9];
      interlace = body[12];
    } else if (kind === 'IDAT') idat.push(body);
    else if (kind === 'IEND') break;
    p += 12 + len;
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[type];
  if (depth !== 8 || !channels || interlace) throw new Error(`readPng: 8-bit grey, RGB or RGBA, not interlaced only (depth ${depth}, type ${type}, interlace ${interlace})`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? data[o + x - channels] : 0;
      const b = y > 0 ? data[o - stride + x] : 0;
      const c = x >= channels && y > 0 ? data[o - stride + x - channels] : 0;
      let v = src[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (f !== 0) throw new Error(`readPng: filter ${f}`);
      data[o + x] = v & 0xff;
    }
  }
  return { width, height, channels, data };
}

const chunk = (kind, body) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(kind, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
};

/** RGBA bytes (top row first) → a PNG file. */
export function writePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function readPfm(buf) {
  let p = 0;
  const token = () => {
    while (p < buf.length && /\s/.test(String.fromCharCode(buf[p]))) p++;
    const s = p;
    while (p < buf.length && !/\s/.test(String.fromCharCode(buf[p]))) p++;
    return buf.toString('latin1', s, p);
  };
  const kind = token();
  if (kind !== 'PF' && kind !== 'Pf') throw new Error('readPfm: not a PFM');
  const width = Number(token()), height = Number(token()), scale = Number(token());
  p++; // (the one whitespace after the scale)
  const ch = kind === 'PF' ? 3 : 1;
  const little = scale < 0;
  const data = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const row = height - 1 - y; // (bottom row first in the file)
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        const o = p + ((y * width + x) * ch + (ch === 3 ? c : 0)) * 4;
        data[(row * width + x) * 3 + c] = little ? buf.readFloatLE(o) : buf.readFloatBE(o);
      }
    }
  }
  return { width, height, data };
}

/** Linear RGB floats (top row first) → a little-endian colour PFM. */
export function writePfm(width, height, rgb) {
  const head = Buffer.from(`PF\n${width} ${height}\n-1.0\n`, 'latin1');
  const body = Buffer.alloc(width * height * 12);
  for (let y = 0; y < height; y++) {
    const row = height - 1 - y;
    for (let i = 0; i < width * 3; i++) body.writeFloatLE(rgb[row * width * 3 + i], (y * width * 3 + i) * 4);
  }
  return Buffer.concat([head, body]);
}
