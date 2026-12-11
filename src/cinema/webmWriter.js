/**
 * A WebM file written from encoded video frames (PLAN3 FR: the assistant's recording, cinema/recorder.js), with no
 * library: the EBML header, one segment with its info (duration), one video track (VP8 or VP9), clusters of
 * SimpleBlocks (a new one at each key frame, or every 30 s of timecode), and the cues (each cluster's key frame) so a
 * player can seek. Pure JS (no DOM): node tests it (test/assistant.test.js).
 *
 *   const W = new WebmWriter({ width: 1280, height: 720, codec: 'V_VP9', fps: 30 });
 *   W.add(bytes, timestampMicroseconds, isKey);   // each encoded frame, in order
 *   const file = W.finish();                      // Uint8Array: the .webm
 */

const ID = {
  EBML: [0x1a, 0x45, 0xdf, 0xa3], EBMLVersion: [0x42, 0x86], EBMLReadVersion: [0x42, 0xf7], EBMLMaxIDLength: [0x42, 0xf2], EBMLMaxSizeLength: [0x42, 0xf3],
  DocType: [0x42, 0x82], DocTypeVersion: [0x42, 0x87], DocTypeReadVersion: [0x42, 0x85],
  Segment: [0x18, 0x53, 0x80, 0x67], Info: [0x15, 0x49, 0xa9, 0x66], TimecodeScale: [0x2a, 0xd7, 0xb1], Duration: [0x44, 0x89], MuxingApp: [0x4d, 0x80], WritingApp: [0x57, 0x41],
  Tracks: [0x16, 0x54, 0xae, 0x6b], TrackEntry: [0xae], TrackNumber: [0xd7], TrackUID: [0x73, 0xc5], CodecID: [0x86], TrackType: [0x83], FlagLacing: [0x9c], DefaultDuration: [0x23, 0xe3, 0x83],
  Video: [0xe0], PixelWidth: [0xb0], PixelHeight: [0xba],
  Cluster: [0x1f, 0x43, 0xb6, 0x75], Timecode: [0xe7], SimpleBlock: [0xa3],
  Cues: [0x1c, 0x53, 0xbb, 0x6b], CuePoint: [0xbb], CueTime: [0xb3], CueTrackPositions: [0xb7], CueTrack: [0xf7], CueClusterPosition: [0xf1],
};

const total = (parts) => parts.reduce((s, p) => s + p.length, 0);
function concat(parts) {
  const out = new Uint8Array(total(parts));
  let o = 0;
  for (const p of parts) (out.set(p, o), (o += p.length));
  return out;
}
/** An element's size as an 8-byte EBML number (simple, and always room). */
function size8(n) {
  const b = new Uint8Array(8);
  b[0] = 0x01;
  for (let i = 7; i >= 1; i--) (b[i] = n % 256), (n = Math.floor(n / 256));
  return b;
}
function uint(n) {
  const a = [];
  do (a.unshift(n % 256), (n = Math.floor(n / 256)));
  while (n > 0);
  return new Uint8Array(a);
}
function float64(x) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, x);
  return b;
}
const text = (s) => new TextEncoder().encode(s);
/** An element: its id, its size, its body (bytes, or a list of elements). */
export function element(id, body) {
  const data = Array.isArray(body) ? concat(body) : body;
  return concat([new Uint8Array(id), size8(data.length), data]);
}
const U = (id, n) => element(id, uint(n));

export class WebmWriter {
  constructor({ width, height, codec = 'V_VP9', fps = 30, app = 'fire-simulation engine' } = {}) {
    Object.assign(this, { width, height, codec, fps, app });
    this.clusters = []; // [{ tc (ms), blocks: [Uint8Array] }]
    this.last = 0;
    this.frames = 0;
  }
  /** One encoded frame: its bytes, its time (µs), whether it is a key frame. */
  add(bytes, us, key = false) {
    const ms = Math.round(us / 1000);
    let C = this.clusters[this.clusters.length - 1];
    if (!C || key || ms - C.tc > 30000) {
      if (!C && !key) throw new Error('webm: the first frame must be a key frame');
      this.clusters.push((C = { tc: ms, blocks: [], key }));
    }
    const head = new Uint8Array(4);
    head[0] = 0x81; // (track 1)
    new DataView(head.buffer).setInt16(1, ms - C.tc);
    head[3] = key ? 0x80 : 0;
    C.blocks.push(element(ID.SimpleBlock, [head, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)]));
    this.last = Math.max(this.last, ms);
    this.frames++;
  }
  /** The duration (ms): the last frame's time and one frame more. */
  get duration() {
    return this.frames ? this.last + 1000 / this.fps : 0;
  }
  /** The whole file. */
  finish() {
    const header = element(ID.EBML, [U(ID.EBMLVersion, 1), U(ID.EBMLReadVersion, 1), U(ID.EBMLMaxIDLength, 4), U(ID.EBMLMaxSizeLength, 8), element(ID.DocType, text('webm')), U(ID.DocTypeVersion, 2), U(ID.DocTypeReadVersion, 2)]);
    const info = element(ID.Info, [U(ID.TimecodeScale, 1000000), element(ID.Duration, float64(this.duration)), element(ID.MuxingApp, text(this.app)), element(ID.WritingApp, text(this.app))]);
    const track = element(ID.TrackEntry, [U(ID.TrackNumber, 1), U(ID.TrackUID, 1), U(ID.FlagLacing, 0), element(ID.CodecID, text(this.codec)), U(ID.TrackType, 1), U(ID.DefaultDuration, Math.round(1e9 / this.fps)), element(ID.Video, [U(ID.PixelWidth, this.width), U(ID.PixelHeight, this.height)])]);
    const tracks = element(ID.Tracks, [track]);
    const clusters = this.clusters.map((C) => element(ID.Cluster, [U(ID.Timecode, C.tc), ...C.blocks]));
    // (the cues: each cluster's place from the segment's data start)
    let at = info.length + tracks.length;
    const points = [];
    clusters.forEach((c, i) => {
      if (this.clusters[i].key) points.push(element(ID.CuePoint, [U(ID.CueTime, this.clusters[i].tc), element(ID.CueTrackPositions, [U(ID.CueTrack, 1), U(ID.CueClusterPosition, at)])]));
      at += c.length;
    });
    const cues = element(ID.Cues, points);
    return concat([header, element(ID.Segment, [info, tracks, ...clusters, cues])]);
  }
}

/** An EBML file read back as a tree (for tests): [{ id (hex), size, start, kids? }], the masters given. */
export function readEbml(bytes, masters = new Set(['1a45dfa3', '18538067', '1549a966', '1654ae6b', 'ae', 'e0', '1f43b675', '1c53bb6b', 'bb', 'b7']), from = 0, to = bytes.length) {
  const out = [];
  let i = from;
  const vint = (keep) => {
    const b = bytes[i];
    let len = 1;
    while (len <= 8 && !(b & (0x80 >> (len - 1)))) len++;
    let v = keep ? b : b & (0xff >> len);
    for (let k = 1; k < len; k++) v = v * 256 + bytes[i + k];
    const raw = [...bytes.slice(i, i + len)];
    i += len;
    return { v, raw };
  };
  while (i < to) {
    const id = vint(true).raw.map((x) => x.toString(16).padStart(2, '0')).join('');
    const { v: size } = vint(false);
    const e = { id, size, start: i };
    if (masters.has(id)) e.kids = readEbml(bytes, masters, i, i + size);
    out.push(e);
    i += size;
  }
  return out;
}
