/**
 * A creature's figure as a file (FEAT-200, PLAN3 GY: the files are the source): the geometry the world draws it with,
 * as it draws it, kept beside its 📦 library object (public/library/objects/<id>/figure.glb), read by the renderer in
 * place of the code that once built it. A glTF 2.0 binary:
 *
 *  - its skeleton: a node a bone (its name, its rest place from its parent's), the first bone's parent the scene;
 *  - its geometries: a mesh each, named by its key (a variant: 'hide|bay|0|saddle', 'plain|bay|0|saddle'…), skinned to
 *    the skeleton when it has weights; every attribute kept as the renderer reads it: POSITION, NORMAL, COLOR_0,
 *    JOINTS_0, WEIGHTS_0 and its own (aHair → _AHAIR, aPlain → _APLAIN …, their names as three.js has them in the
 *    primitive's extras.names, so they read back the same); float as they were (the look the same to the bit);
 *  - an array the same in several geometries (the positions of a coat's hide and another's) written once, one
 *    accessor they share: read back, one typed array shared (the memory as before or less);
 *  - its own data in the scene's extras.fireSim ({ format: FIGURE_FORMAT, version, … what its renderer reads }).
 *
 * Any glTF reader opens it (Blender: the meshes on their skeleton); the engine reads it with readFigure, no DOM.
 *
 *   writeFigure({ name, bones: [{ name, parent, pos }], geometries: { key: geo }, data })  → Uint8Array
 *   readFigure(bytes)  → { bones, geometries: { key: { attributes: { name: { array, itemSize, normalized } }, index } }, data }
 *   figureFile(id, name = 'figure.glb')  → Promise of its bytes read (the browser's library, else the project's folder; node: the disk)
 *   figureFileNow(id, name)  → its bytes now where they can be read at once (node), else null
 *
 * geo: a three.js BufferGeometry or { attributes: { name: { array, itemSize, normalized } }, index: { array } | null }.
 */
export const FIGURE_FORMAT = 'fireSim.creatureFigure';
export const FIGURE_VERSION = 1;
export const FIGURE_FILE = 'figure.glb';

const enc = new TextEncoder();
const pad4 = (n) => (n + 3) & ~3;
const STD = { position: 'POSITION', normal: 'NORMAL', color: 'COLOR_0', skinIndex: 'JOINTS_0', skinWeight: 'WEIGHTS_0', uv: 'TEXCOORD_0' };
const TYPE = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4' };
const COMP = new Map([
  [Float32Array, 5126],
  [Uint32Array, 5125],
  [Uint16Array, 5123],
  [Int16Array, 5122],
  [Uint8Array, 5121],
  [Int8Array, 5120],
]);
const ARR = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5122: Int16Array, 5121: Uint8Array, 5120: Int8Array };
const gltfName = (n) => STD[n] ?? `_${n.toUpperCase()}`;
const bytesOf = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** A quick hash of an array's bytes (to find the same array in several geometries). */
function hashOf(u8) {
  let h = 2166136261 >>> 0;
  const step = Math.max(1, Math.floor(u8.length / 4096));
  for (let i = 0; i < u8.length; i += step) h = Math.imul(h ^ u8[i], 16777619) >>> 0;
  return `${u8.length}:${h}`;
}
const same = (a, b) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/** The figure as a .glb (see the top). */
export function writeFigure({ name = 'figure', bones = [], geometries = {}, data = {} } = {}) {
  const views = [], accessors = [], chunks = [];
  let off = 0;
  const addView = (bytes, target) => {
    const bv = { buffer: 0, byteOffset: off, byteLength: bytes.byteLength };
    if (target) bv.target = target;
    views.push(bv);
    chunks.push([off, bytes]);
    off = pad4(off + bytes.byteLength);
    return views.length - 1;
  };
  // (one accessor an array: the same bytes in two geometries written once)
  const seen = new Map();
  const accessor = (arr, itemSize, { normalized = false, target = 34962, minmax = false } = {}) => {
    const comp = COMP.get(arr.constructor);
    if (!comp) throw new Error(`figure: an attribute of ${arr.constructor.name} is not kept`);
    const u8 = bytesOf(arr);
    const h = `${comp}|${itemSize}|${normalized ? 1 : 0}|${target}|${hashOf(u8)}`;
    for (const [k, a] of seen.get(h) ?? []) if (same(a, u8)) return k;
    const A = { bufferView: addView(u8.slice(), target), componentType: comp, count: arr.length / itemSize, type: TYPE[itemSize] };
    if (normalized) A.normalized = true;
    if (minmax) {
      const mn = new Array(itemSize).fill(Infinity), mx = new Array(itemSize).fill(-Infinity);
      for (let i = 0; i < arr.length; i += itemSize) for (let c = 0; c < itemSize; c++) (mn[c] = Math.min(mn[c], arr[i + c])), (mx[c] = Math.max(mx[c], arr[i + c]));
      A.min = mn;
      A.max = mx;
    }
    accessors.push(A);
    const k = accessors.length - 1;
    if (!seen.has(h)) seen.set(h, []);
    seen.get(h).push([k, u8]);
    return k;
  };
  // the skeleton: a node a bone, its children by their parents
  const nodes = bones.map((b) => ({ name: b.name, translation: [0, 0, 0] }));
  const at = Object.fromEntries(bones.map((b, k) => [b.name, k]));
  const rootBones = [];
  bones.forEach((b, k) => {
    const p = b.parent != null ? at[b.parent] : undefined;
    const pp = p != null ? bones[p].pos : [0, 0, 0];
    nodes[k].translation = [b.pos[0] - pp[0], b.pos[1] - pp[1], b.pos[2] - pp[2]];
    if (p != null) (nodes[p].children ??= []).push(k);
    else rootBones.push(k);
  });
  let skin = null;
  if (bones.length) {
    const ibm = new Float32Array(bones.length * 16);
    bones.forEach((b, k) => {
      ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.pos[0], -b.pos[1], -b.pos[2], 1], k * 16);
    });
    skin = { joints: bones.map((_, k) => k), inverseBindMatrices: accessor(ibm, 16, { target: null }) };
    if (rootBones.length === 1) skin.skeleton = rootBones[0];
  }
  const meshes = [];
  const meshNodes = [];
  for (const [key, geo] of Object.entries(geometries)) {
    const attributes = {}, names = {};
    let skinned = false;
    for (const [n, a] of Object.entries(geo.attributes)) {
      if (a.isInterleavedBufferAttribute) throw new Error(`figure: ${key}.${n} is interleaved`);
      const g = gltfName(n);
      attributes[g] = accessor(a.array, a.itemSize, { normalized: !!a.normalized, minmax: g === 'POSITION' });
      names[g] = n;
      if (n === 'skinIndex') skinned = true;
    }
    const prim = { attributes, mode: 4, extras: { names } };
    if (geo.index) prim.indices = accessor(geo.index.array, 1, { target: 34963 });
    meshes.push({ name: key, primitives: [prim], extras: { key } });
    const node = { name: key, mesh: meshes.length - 1 };
    if (skinned && skin) node.skin = 0;
    nodes.push(node);
    meshNodes.push(nodes.length - 1);
  }
  const json = {
    asset: { version: '2.0', generator: 'fire-simulation creature figure' },
    scene: 0,
    scenes: [{ name, nodes: [...rootBones, ...meshNodes], extras: { fireSim: { format: FIGURE_FORMAT, version: FIGURE_VERSION, ...data } } }],
    nodes,
    meshes,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: off }],
  };
  if (skin) json.skins = [skin];
  const bin = new Uint8Array(off);
  for (const [o, b] of chunks) bin.set(b, o);
  let js = enc.encode(JSON.stringify(json));
  const jl = pad4(js.length);
  const jsPad = new Uint8Array(jl).fill(0x20);
  jsPad.set(js);
  js = jsPad;
  const total = 12 + 8 + jl + 8 + bin.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  dv.setUint32(20 + jl, bin.length, true);
  dv.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out;
}

/** A figure file read (see the top); throws with the reason when it is not one. */
export function readFigure(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 28 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('figure: not a .glb');
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + jl)));
  const data = json.scenes?.[json.scene ?? 0]?.extras?.fireSim;
  if (data?.format !== FIGURE_FORMAT) throw new Error('figure: not a creature figure (its scene has no fireSim figure data)');
  if (data.version > FIGURE_VERSION) throw new Error(`figure: version ${data.version} is newer than this reader (${FIGURE_VERSION})`);
  const o = 20 + jl;
  const binLen = dv.getUint32(o, true);
  // (its own copy, aligned: typed arrays over it shared by the geometries that share an accessor)
  const bin = b.slice(o + 8, o + 8 + binLen);
  const made = new Map();
  const acc = (k) => {
    if (made.has(k)) return made.get(k);
    const A = json.accessors[k];
    const V = json.bufferViews[A.bufferView];
    const T = ARR[A.componentType];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[A.type];
    if (!T || !size) throw new Error(`figure: accessor ${k} of a kind not kept`);
    const arr = new T(bin.buffer, bin.byteOffset + (V.byteOffset ?? 0) + (A.byteOffset ?? 0), A.count * size);
    const r = { array: arr, itemSize: size, normalized: !!A.normalized };
    made.set(k, r);
    return r;
  };
  // the skeleton: the skin's joints, each one's rest place in the figure's frame
  const nodes = json.nodes ?? [];
  const skin = json.skins?.[0];
  const parentOf = new Map();
  nodes.forEach((n, k) => (n.children ?? []).forEach((c) => parentOf.set(c, k)));
  const bones = [];
  if (skin) {
    const world = new Map();
    const pos = (k) => {
      if (world.has(k)) return world.get(k);
      const t = nodes[k].translation ?? [0, 0, 0];
      const p = parentOf.get(k);
      const pp = p != null && skin.joints.includes(p) ? pos(p) : [0, 0, 0];
      const r = [pp[0] + t[0], pp[1] + t[1], pp[2] + t[2]];
      world.set(k, r);
      return r;
    };
    for (const j of skin.joints) {
      const p = parentOf.get(j);
      bones.push({ name: nodes[j].name, parent: p != null && skin.joints.includes(p) ? nodes[p].name : null, pos: pos(j) });
    }
  }
  const geometries = {};
  for (const m of json.meshes ?? []) {
    const P = m.primitives[0];
    const names = P.extras?.names ?? {};
    const attributes = {};
    for (const [g, k] of Object.entries(P.attributes)) attributes[names[g] ?? g] = acc(k);
    geometries[m.extras?.key ?? m.name] = { attributes, index: P.indices != null ? acc(P.indices) : null };
  }
  return { bones, geometries, data };
}

/* ------------------------------------------------------------------ the file read: the browser's library, the project's folder, the disk */

// (node: its files read from the disk, also where a test has set up a page's globals)
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
const getFs = () => (isNode ? process.getBuiltinModule('node:fs') : null);
const projectPath = (id, name) => new URL(`../../public/library/objects/${encodeURIComponent(id)}/${encodeURIComponent(name)}`, import.meta.url);

/** Its bytes now, where they can be read at once (node: the project's folder), else null. */
export function figureFileNow(id, name = FIGURE_FILE) {
  const fs = getFs();
  if (!fs) return null;
  try {
    return new Uint8Array(fs.readFileSync(projectPath(id, name)));
  } catch {
    return null;
  }
}

const pending = new Map();
/**
 * Its bytes read: the browser's 📦 library's copy (an object the user saved: editor/modelStore.js, fetched from the
 * project when it is not kept), else the project's folder (public/library/objects/<id>/); node: the disk. → Promise of
 * a Uint8Array (rejected without it).
 */
export function figureFile(id, name = FIGURE_FILE) {
  const key = `${id}/${name}`;
  if (pending.has(key)) return pending.get(key);
  const p = (async () => {
    const now = figureFileNow(id, name);
    if (now) return now;
    if (isNode) throw new Error(`figure: ${key} is not in the project`);
    try {
      const { modelStore } = await import('../editor/modelStore.js');
      const S = modelStore();
      const e = await S.get(id);
      if (e?.files?.some((f) => f.name === name)) {
        const kept = await S.db?.get?.('files', key);
        if (kept) return kept instanceof Uint8Array ? kept : typeof kept.arrayBuffer === 'function' ? new Uint8Array(await kept.arrayBuffer()) : new Uint8Array(kept);
        if (S.remote?.has(id)) {
          const got = (await S.fetchFiles(id, [name])).find((f) => f.name === name);
          if (got) return got.data;
        }
      }
    } catch {
      // (no library in this page: the project's folder)
    }
    const { PROJECT_LIBRARY } = await import('./projectLibrary.js');
    const r = await fetch(`${PROJECT_LIBRARY.base}${encodeURIComponent(id)}/${encodeURIComponent(name)}`);
    if (!r.ok) throw new Error(`figure: ${key}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  })();
  pending.set(key, p);
  p.catch(() => pending.delete(key));
  return p;
}

/**
 * A figure file checked (scripts/codeObjects.mjs, the tests): it reads; its default variant is one of its variants;
 * every variant's geometries are in it; each geometry's attributes as long as its positions, its triangles' corners
 * among them; a skinned one's weights summing to 1 and its joints among the skeleton's bones; a variant's bones as
 * many as the skeleton's. → [reasons it is not right] ([] when it is).
 */
export function checkFigure(bytes) {
  const why = [];
  let F;
  try {
    F = readFigure(bytes);
  } catch (e) {
    return [e.message];
  }
  const V = F.data.variants ?? {};
  if (!Object.keys(V).length) why.push('no variants');
  if (F.data.default && !V[F.data.default]) why.push(`its default ${F.data.default} is not a variant`);
  for (const [k, v] of Object.entries(V)) {
    for (const g of [v.hide, v.plain, ...(v.geometries ?? [])].filter(Boolean)) if (!F.geometries[g]) why.push(`${k}: no geometry ${g}`);
    if (v.bones && v.bones.length !== F.bones.length) why.push(`${k}: ${v.bones.length} bones for a skeleton of ${F.bones.length}`);
  }
  for (const [k, G] of Object.entries(F.geometries)) {
    const P = G.attributes.position;
    if (!P) {
      why.push(`${k}: no positions`);
      continue;
    }
    const n = P.array.length / 3;
    for (const [a, A] of Object.entries(G.attributes)) if (A.array.length / A.itemSize !== n) why.push(`${k}.${a}: ${A.array.length / A.itemSize} for ${n} vertices`);
    if (G.index) for (const i of G.index.array) if (i >= n) {
      why.push(`${k}: a triangle's corner past its vertices`);
      break;
    }
    const J = G.attributes.skinIndex, W = G.attributes.skinWeight;
    if (J && W) {
      for (let v = 0; v < n; v++) {
        let s = 0;
        for (let j = 0; j < 4; j++) {
          s += W.array[v * 4 + j];
          if (W.array[v * 4 + j] > 0 && J.array[v * 4 + j] >= F.bones.length) {
            why.push(`${k}: a vertex weighted to a bone not in the skeleton`);
            v = n;
            break;
          }
        }
        if (v < n && Math.abs(s - 1) > 1e-3) {
          why.push(`${k}: a vertex's weights sum to ${s.toFixed(3)}`);
          break;
        }
      }
    }
  }
  return why;
}
