/**
 * The human figure's sculpted parts as files (WP-RIGFAST, FEAT-372; FEAT-200: the files are the source). The soldier's
 * and the bare body's parts (operator/sculpt.js CHUNKS: person, carrier, legs, face, hands, gun, mag; personBare,
 * faceBare, handsBare, anat) are baked by scripts/bakeFigureParts.mjs at the spacings the figures use (operator/rig.js
 * LOD: game and low; full for the first-person arms' four), one .glb per part and spacing, in the human's library
 * folder (public/library/objects/creatures/humans/human/sculpt/, its index.json listing them). operator/rig.js
 * sculptParts reads a part from its file when there is one, in place of sculpting it in workers (seconds a part);
 * what has no file is sculpted as before.
 *
 * A file holds the sculpt's own output exactly (the same arrays, the same order, no quantisation: what
 * SC.polygonize returns, in its own attributes POSITION, NORMAL, _UV, _ID, _AO, _LB, _SK, the face's rig numbers in
 * the mesh's extras); the model pipeline (scripts/optimizeModels.mjs) leaves it alone: it is no 📦 object's file
 * (the entry lists none) and its attributes are its own (objects/meshOpt.js glbEligible).
 *
 * Each file records the hash of the code it was sculpted by (partCodeVersion: sculpt.js; the faces' also faceRig.js
 * and faceTeeth.js). Where those sources can be read (node, the dev server) a file of other code is not used: the part
 * is sculpted (a change to the sculpt shows at once, before the files are baked again; `bakeFigureParts --check`
 * fails till then). A built page has no sources: it takes the files. ?sculptLive=1 sculpts everything.
 *
 *   partKey(name, h) / partFile(name, h)   'person@0.006' / 'person@0.006.glb'
 *   encodePart(d, meta) → Uint8Array        the sculpt's part data as a .glb; decodePart(bytes) → the data again
 *   partCodeVersion(name) → Promise<hash | null>   the hash of the code that part is sculpted by (null: not readable)
 *   codeClosureVersion(entries) → Promise<hash | null>   the hash of these modules (paths under src/) and every module
 *                                           they import, on and on (the figure cache's builders, operator/figureCache.js)
 *   bakedIndex() → Promise<index | null>    the folder's index.json (read once)
 *   loadBakedParts(names, H) → Promise<{ name: data }>   the parts with a file of the current code (the rest left out)
 *
 * Pure but for the reads (files/publicFiles.js): no three.js, no DOM.
 */
import { isNode, readNodeText, readPublicBytes, readPublicJson } from './publicFiles.js';

/** The folder (in public/) the parts are baked into. */
export const SCULPT_FILES = 'library/objects/creatures/humans/human/sculpt/';
export const SCULPT_FORMAT = 'figure-sculpt/1';
export const SCULPT_GENERATOR = 'MyOwnGameEngine figure sculpt (scripts/bakeFigureParts.mjs)';
/** Switches: off: no files read (everything sculpted, as before); the page's ?sculptLive=1 or ?sculptFiles=0 too. */
export const FIGURE_FILES = { off: false };

export const partKey = (name, h) => `${name}@${h}`;
export const partFile = (name, h) => `${partKey(name, h)}.glb`;

/** The sources a part's sculpt depends on (operator/, beside sculpt.js): the faces' rig and teeth only for the two faces. */
export function partSources(name) {
  return name === 'face' || name === 'faceBare' || name === 'head' ? ['sculpt.js', 'faceRig.js', 'faceTeeth.js'] : ['sculpt.js'];
}
const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
};
/** The hash of sources' texts (line endings as LF: a checkout's CRLF the same code). */
export const codeHash = (texts) => fnv(texts.map((t) => String(t).replace(/\r\n/g, '\n')).join('\n'));

const SRC = new Map();
/** A source read by its address (node: the disk; a page: fetched as served), or null (a built page: one bundle; none there). */
function srcText(url) {
  const k = String(url);
  if (!SRC.has(k))
    SRC.set(
      k,
      (async () => {
        try {
          let t;
          if (isNode) t = readNodeText(url);
          else {
            const r = await fetch(url);
            t = r.ok ? await r.text() : '';
          }
          // (a page's own HTML, a built bundle's 404: not the source; a rules file: its JSON; a module: one that imports or
          // exports, a worker that sets its listener first and imports its modules after, import('./x.js'), among them:
          // WP-DESIGNTHUMBS5's hair and drape workers. Those dynamic imports are not followed: a builder lists those modules too)
          const json = /\.json$/.test(url.pathname);
          return t && !/^\s*</.test(t) && (json ? /^\s*[[{]/.test(t) : /\b(export|import)\s|\bimport\(/.test(t)) ? t : null;
        } catch {
          return null;
        }
      })(),
    );
  return SRC.get(k);
}
/** A source of operator/ read, or null. */
const sourceText = (file) => srcText(new URL(`../operator/${file}`, import.meta.url));

// (a module's own imports of the engine's files: `import … from './x.js'`, `export … from '../y.json'`, `import './z.js'`;
// each at a line's start, so a comment's mention is not one. three.js and the other packages are not followed)
const IMPORT_FROM = /^[ \t]*(?:import|export)\b[^;'"]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
const IMPORT_BARE = /^[ \t]*import\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
const CLOSURES = new Map();
/**
 * The hash of the code these modules (paths under src/: 'operator/ictHead.js') are, with every engine module and rules
 * file they import, and those import, on and on (their texts in order of their paths, line endings as LF): a change
 * anywhere a builder reaches is a new version (operator/figureCache.js; WP-SCULPTCACHE2). null where an entry cannot be
 * read (a built page); an import that cannot be read is left out (a path in a string that is no file).
 */
export function codeClosureVersion(entries) {
  const k = entries.join('|');
  if (!CLOSURES.has(k))
    CLOSURES.set(
      k,
      (async () => {
        const root = new URL('../', import.meta.url).href;
        const texts = new Map();
        let level = entries.map((e) => new URL(e, root));
        const first = await Promise.all(level.map(srcText));
        if (first.some((t) => t == null)) return null;
        while (level.length) {
          const T = await Promise.all(level.map(srcText));
          const next = [];
          level.forEach((u, i) => {
            const t = T[i];
            if (t == null || texts.has(u.href)) return;
            texts.set(u.href, t);
            if (/\.json$/.test(u.pathname)) return;
            for (const re of [IMPORT_FROM, IMPORT_BARE])
              for (const m of t.matchAll(re)) {
                const v = new URL(m[1], u);
                if (!texts.has(v.href) && !next.some((x) => x.href === v.href)) next.push(v);
              }
          });
          level = next;
        }
        const keys = [...texts.keys()].sort();
        return codeHash(keys.map((u) => u.slice(root.length) + '\n' + texts.get(u)));
      })().catch(() => null),
    );
  return CLOSURES.get(k);
}
const VERSIONS = new Map();
/** The hash of the code a part is sculpted by, or null where its sources cannot be read. */
export function partCodeVersion(name) {
  const files = partSources(name);
  const k = files.join('|');
  if (!VERSIONS.has(k))
    VERSIONS.set(
      k,
      Promise.all(files.map(sourceText)).then((T) => (T.every((t) => t != null) ? codeHash(T) : null)),
    );
  return VERSIONS.get(k);
}
/** Forget the sources read (tests that change them). */
export function forgetSources() {
  SRC.clear();
  VERSIONS.clear();
  CLOSURES.clear();
  INDEX = null;
}

/* ---- the .glb ---- */
// the part data's arrays: [key, attribute, components, glTF component type]
const ATTRS = [
  ['pos', 'POSITION', 3],
  ['nrm', 'NORMAL', 3],
  ['uv', '_UV', 2],
  ['id', '_ID', 1],
  ['ao', '_AO', 1],
  ['lb', '_LB', 1],
  ['sk', '_SK', 1],
];
const TYPE = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3' };
const FLOAT = 5126, U16 = 5123, U32 = 5125;

/**
 * The sculpt's part data ({ pos, nrm, uv, id, ao, idx; lb, sk where it has them; face: the face rig's numbers }) as a
 * .glb: every array as it is (Float32; lb, Uint8 in the data, kept as floats: glTF's attributes are 4-byte aligned;
 * the indices Uint16 or Uint32 as the sculpt made them). meta: more for its extras (the part's name, spacing, code hash).
 */
export function encodePart(d, meta = {}) {
  const nv = d.pos.length / 3;
  const views = [], accessors = [], attributes = {}, chunks = [];
  let off = 0;
  const add = (arr, ctype, type, count, extra = {}) => {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    views.push({ buffer: 0, byteOffset: off, byteLength: bytes.byteLength, ...(extra.target ? { target: extra.target } : {}) });
    accessors.push({ bufferView: views.length - 1, componentType: ctype, count, type, ...(extra.min ? { min: extra.min, max: extra.max } : {}) });
    chunks.push(bytes);
    if (pad) chunks.push(new Uint8Array(pad));
    off += bytes.byteLength + pad;
    return accessors.length - 1;
  };
  for (const [k, name, n] of ATTRS) {
    if (!d[k]) continue;
    const a = d[k] instanceof Float32Array ? d[k] : Float32Array.from(d[k]);
    let mm = {};
    if (k === 'pos') {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < a.length; i++) (min[i % 3] = Math.min(min[i % 3], a[i])), (max[i % 3] = Math.max(max[i % 3], a[i]));
      mm = { min, max };
    }
    attributes[name] = add(a, FLOAT, TYPE[n], nv, { target: 34962, ...mm });
  }
  const i16 = d.idx instanceof Uint16Array;
  const indices = add(d.idx, i16 ? U16 : U32, 'SCALAR', d.idx.length, { target: 34963 });
  const extras = { sculpt: { ...meta, lb: d.lb ? d.lb.constructor.name : null, ...(d.face ? { face: d.face } : {}) } };
  const json = {
    asset: { version: '2.0', generator: SCULPT_GENERATOR },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: meta.part ?? 'part' }],
    meshes: [{ name: meta.part ?? 'part', primitives: [{ attributes, indices, mode: 4 }], extras }],
    buffers: [{ byteLength: off }],
    bufferViews: views,
    accessors,
  };
  let js = new TextEncoder().encode(JSON.stringify(json));
  const jpad = (4 - (js.length % 4)) % 4;
  if (jpad) {
    const j2 = new Uint8Array(js.length + jpad).fill(0x20);
    j2.set(js);
    js = j2;
  }
  const total = 12 + 8 + js.length + 8 + off;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, js.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  let at = 20 + js.length;
  dv.setUint32(at, off, true);
  dv.setUint32(at + 4, 0x004e4942, true);
  at += 8;
  for (const c of chunks) (out.set(c, at), (at += c.byteLength));
  return out;
}

/** A part's .glb (encodePart's) as the sculpt's data again: fresh arrays (the figure turns them in place), its meta as `meta`. */
export function decodePart(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb');
  const jl = dv.getUint32(12, true);
  const J = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + jl)));
  const bin0 = 20 + jl + 8;
  const prim = J.meshes[0].primitives[0];
  const read = (ai) => {
    const A = J.accessors[ai], V = J.bufferViews[A.bufferView];
    const start = bin0 + (V.byteOffset ?? 0) + (A.byteOffset ?? 0);
    const T = A.componentType === FLOAT ? Float32Array : A.componentType === U16 ? Uint16Array : Uint32Array;
    const n = A.count * { SCALAR: 1, VEC2: 2, VEC3: 3 }[A.type];
    // (copied out: aligned, and the figure's own)
    return new T(b.buffer.slice(b.byteOffset + start, b.byteOffset + start + n * T.BYTES_PER_ELEMENT));
  };
  const meta = J.meshes[0].extras?.sculpt ?? {};
  const d = {};
  for (const [k, name] of ATTRS) if (prim.attributes[name] != null) d[k] = read(prim.attributes[name]);
  if (d.lb) d.lb = Uint8Array.from(d.lb);
  d.idx = read(prim.indices);
  if (meta.face) d.face = meta.face;
  d.meta = meta;
  return d;
}

/* ---- the folder ---- */
let INDEX = null;
/** The baked parts' index (SCULPT_FILES index.json: { format, parts: { key: { file, code, v, t, bytes } } }), or null. */
export function bakedIndex() {
  return (INDEX ??= readPublicJson(SCULPT_FILES + 'index.json').then(
    (j) => (j?.format === SCULPT_FORMAT ? j : null),
    () => null,
  ));
}
const filesOff = () => FIGURE_FILES.off || /[?&](sculptLive=1|sculptFiles=0)/.test(globalThis.location?.search ?? '');

/**
 * The parts (names at their spacings H[name]) that have a file of the code they are sculpted by now, read: → { name:
 * data } (the others left out: to be sculpted). Never throws (a file that can't be read: sculpted).
 */
export async function loadBakedParts(names, H) {
  if (filesOff() || !names.length) return {};
  const I = await bakedIndex();
  if (!I?.parts) return {};
  const out = {};
  await Promise.all(
    names.map(async (n) => {
      const e = I.parts[partKey(n, H[n])];
      if (!e) return;
      const v = await partCodeVersion(n);
      // (sources readable and not the code it was baked by: sculpted, so a change shows before the bake)
      if (v != null && e.code !== v) return;
      try {
        out[n] = decodePart(await readPublicBytes(SCULPT_FILES + e.file));
      } catch {
        // (not there: sculpted)
      }
    }),
  );
  return out;
}
