/**
 * A person from a picture, step by step (FEAT-166, WP-PICPIPE): the steps scripts/personFromPicture.mjs runs on the
 * mesh TRELLIS made of a picture, each with its numbers and its checks (pass or fail), so a run says where it went
 * wrong. Three-free (node runs them; the page tools/personFromPicture.js only draws what they found). The numbers:
 * src/files/rules/personFromPicture.json.
 *
 *   pictureInfo(bytes)                  → { type ('png' | 'jpeg'), width, height, alpha } (the file's header only)
 *   pictureStep(bytes, R)               → step 1: the picture's size checked
 *   readPlacedMesh(glb)                 → { pos (every primitive's points, its nodes' moves applied: as three's loader
 *                                         places them), idx (one list over pos), prims: [{ mesh, prim, first, count, idx }] }
 *   meshStep(glb, R)                    → step 2: what TRELLIS gave (triangles, vertices, bounds)
 *   cleanMesh(M, R)                     → step 3: its floaters and degenerate triangles dropped, its triangles in
 *                                         vertex-cache order: { keep: [Uint32Array a primitive], numbers, checks }
 *   rewriteGlbIndices(glb, M, keep, extras) → the .glb with those triangles (its points, uv and textures as they were)
 *   sizeStep(pos, R, height)            → step 4: made a person's height, on the ground, looking along +z
 *   rigStep(pos, size, R)               → step 5: the person's skeleton fitted (objects/humanFit.js) and its weights
 *   clotheStep(rigged, garments, R)     → step 6: each garment's matrix in the bones' frame, its fit checked
 *   groomStep(rigged, idx, R)           → step 7: the scalp found, hair grown on it (objects/hairGroom.js)
 *   animationPlan(R, { clips })         → the frames: the turntable's views and each clip's (a walk across the bench), named
 *   animateStep(plan, made, moves, R, drawn) → step 8: the frames drawn and kept, the clips moving, the walk's way
 *   moviePlan(stills, plan, R)          → the movie's items: [{ file, sec, kind }] (frameChange.js movieList keeps the changed)
 *   ffmpegCommand(dir, R)               → how to join them (movie/movie.txt; FFmpeg is not needed to run)
 *   glbFromMesh(pos, idx, colour)       → a plain .glb of a mesh (the mock's stand-in for TRELLIS's)
 *   farKeep(M, keep, cell)              → the far version's triangles over the same points (each corner moved to the
 *                                         first point of its cell: fewer triangles, its uv and textures as they were)
 *   shellEntryId(name, glb, R)          → the library id the --shell run's shell is kept under (rules library.idPrefix)
 *   shellEntry({ … }, R)                → its 📦 entry (objects/modelLibrary.js's): its files, its rig, its LOD level
 *   libraryStep(entry, far, kept, R)    → the --shell run's step: the shell kept in the local library, its agent on it
 *
 * A check: { name, ok, value, want }. A step: { id, title, ok, numbers, checks }.
 */
import RULES from '../files/rules/personFromPicture.json' with { type: 'json' };
import { readGlb, glbAccessor } from './glbRead.js';
import { connectedPieces } from './pieces.js';
import { optimizeVertexCache, acmr } from './meshOpt.js';
import { facingOf, turnY, fitHuman, legsUnderSkirt, toHumanFrame, humanWeights, humanSummary, HUMAN_BONES, HUMAN_CLIPS } from './humanFit.js';
import { GARMENT_KINDS } from './garmentTag.js';
import { resolveObjectGroom, objectHairFaces, shellArrays, cardArrays } from './hairGroom.js';

export const PICTURE_RULES = RULES;

/** A check of a step: its name, whether it holds, the value found and what was wanted. */
export const check = (name, ok, value, want) => ({ name, ok: !!ok, value, want });
const inRange = (v, r) => Number.isFinite(v) && v >= r[0] && v <= r[1];
const r3 = (v) => Math.round(v * 1000) / 1000;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
/** A step's record: ok when every check holds. */
export const stepOf = (id, title, numbers, checks) => ({ id, title, ok: checks.every((c) => c.ok), numbers, checks });

/* ------------------------------------------------------------------ 1. the picture */

/** The picture's kind and size from its header (PNG or JPEG). Throws on anything else. */
export function pictureInfo(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length > 26 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const ct = b[25];
    return { type: 'png', width: dv.getUint32(16), height: dv.getUint32(20), alpha: ct === 4 || ct === 6 };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const m = b[i + 1];
      const len = (b[i + 2] << 8) | b[i + 3];
      // (a frame's header: SOF0..SOF15 but DHT, JPG and DAC)
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: 'jpeg', width: (b[i + 7] << 8) | b[i + 8], height: (b[i + 5] << 8) | b[i + 6], alpha: false };
      i += 2 + (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) ? 0 : len);
    }
    throw new Error('A JPEG without a frame header.');
  }
  throw new Error('Not a PNG or a JPEG picture.');
}

/** Step 1: the picture is one TRELLIS can take (a PNG or JPEG, big enough, not a strip). */
export function pictureStep(bytes, R = RULES) {
  const P = R.picture;
  let info = null, why = null;
  try {
    info = pictureInfo(bytes);
  } catch (e) {
    why = e.message;
  }
  const short = info ? Math.min(info.width, info.height) : 0;
  const aspect = info ? Math.max(info.width, info.height) / Math.max(1, short) : Infinity;
  return stepOf('picture', 'The picture', info ? { ...info, bytes: bytes.length } : { error: why }, [
    check('a PNG or JPEG', !!info, info?.type ?? why, 'png | jpeg'),
    check('its shorter side', short >= P.minSide, short, `>= ${P.minSide} px`),
    check('its aspect', aspect <= P.maxAspect, r3(aspect), `<= ${P.maxAspect}`),
  ]);
}

/* ------------------------------------------------------------------ 2. the mesh (a .glb) */

const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** a × b (column-major 4 × 4). */
function mul4(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
/** A node's own matrix (its matrix, or its translation × rotation × scale). */
function nodeMatrix(N) {
  if (Array.isArray(N.matrix) && N.matrix.length === 16) return N.matrix.slice();
  const [x, y, z, w] = N.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = N.scale ?? [1, 1, 1];
  const [tx, ty, tz] = N.translation ?? [0, 0, 0];
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

/**
 * A .glb's triangles as three's loader places them (each mesh once, at the first node that draws it, its nodes'
 * moves applied: a quantised file's points back in its units). → { pos, idx, prims, triangles, vertices }. Throws when
 * it is not a .glb or has no triangles.
 */
export function readPlacedMesh(glb) {
  const G = readGlb(glb);
  if (!G?.bin) throw new Error('Not a .glb with a binary chunk.');
  const J = G.json;
  const world = new Map(); // mesh index → its first node's world matrix
  const walk = (ni, parent) => {
    const N = J.nodes?.[ni];
    if (!N) return;
    const M = mul4(parent, nodeMatrix(N));
    if (Number.isInteger(N.mesh) && !world.has(N.mesh)) world.set(N.mesh, M);
    for (const c of N.children ?? []) walk(c, M);
  };
  const roots = J.scenes?.[J.scene ?? 0]?.nodes ?? (J.nodes ?? []).map((_, i) => i);
  for (const r of roots) walk(r, I4());
  const prims = [];
  const chunks = [];
  let nv = 0;
  for (const [m, M] of world) {
    (J.meshes[m].primitives ?? []).forEach((p, k) => {
      if ((p.mode ?? 4) !== 4 || p.attributes?.POSITION == null) return;
      const raw = glbAccessor(J, G.bin, p.attributes.POSITION);
      const count = raw.length / 3;
      const pos = new Float32Array(raw.length);
      for (let i = 0; i < count; i++) {
        const x = raw[i * 3], y = raw[i * 3 + 1], z = raw[i * 3 + 2];
        pos[i * 3] = M[0] * x + M[4] * y + M[8] * z + M[12];
        pos[i * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
        pos[i * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
      }
      const ix = p.indices != null ? Uint32Array.from(glbAccessor(J, G.bin, p.indices)) : Uint32Array.from({ length: count - (count % 3) }, (_, i) => i);
      prims.push({ mesh: m, prim: k, first: nv, count, idx: ix });
      chunks.push(pos);
      nv += count;
    });
  }
  if (!prims.length) throw new Error('The .glb has no triangles.');
  const pos = new Float32Array(nv * 3);
  let o = 0;
  for (const c of chunks) pos.set(c, o), (o += c.length);
  const idx = new Uint32Array(prims.reduce((s, p) => s + p.idx.length, 0));
  o = 0;
  for (const p of prims) for (let i = 0; i < p.idx.length; i++) idx[o++] = p.idx[i] + p.first;
  return { pos, idx, prims, triangles: idx.length / 3, vertices: nv };
}

/** The bounds of xyz points: { mn, mx, size }. */
export function boundsOf(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = pos[i + k];
      if (v < mn[k]) mn[k] = v;
      if (v > mx[k]) mx[k] = v;
    }
  return { mn, mx, size: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]] };
}

/** Step 2: the mesh TRELLIS made: a .glb of triangles, as many as a person needs and not too many to rig. */
export function meshStep(glb, R = RULES) {
  let M = null, why = null;
  try {
    M = readPlacedMesh(glb);
  } catch (e) {
    why = e.message;
  }
  const T = R.trellis;
  const b = M ? boundsOf(M.pos) : null;
  const J = M ? readGlb(glb).json : null;
  const numbers = M
    ? { bytes: glb.length, triangles: M.triangles, vertices: M.vertices, primitives: M.prims.length, textures: J.images?.length ?? 0, size: b.size.map(r3), min: b.mn.map(r3), max: b.mx.map(r3) }
    : { error: why };
  return {
    mesh: M,
    step: stepOf('mesh', 'The mesh (TRELLIS)', numbers, [
      check('a .glb of triangles', !!M, M ? 'yes' : why, 'a .glb'),
      check('its triangles', M && M.triangles >= T.minTriangles && M.triangles <= T.maxTriangles, M?.triangles ?? 0, `${T.minTriangles}..${T.maxTriangles}`),
      check('it has a size', b && b.size.every((v) => v > 1e-6), b?.size.map(r3), '> 0 each way'),
    ]),
  };
}

/* ------------------------------------------------------------------ 3. cleaned */

/**
 * Step 3: its floaters dropped (connected pieces far smaller than it), its degenerate triangles dropped, each
 * primitive's triangles in vertex-cache order. M: readPlacedMesh's. → { keep: [Uint32Array (a primitive's own
 * indices)], step }.
 */
export function cleanMesh(M, R = RULES) {
  const C = R.clean;
  const nt = M.idx.length / 3;
  const B = boundsOf(M.pos);
  const ext = Math.max(...B.size);
  const drop = new Uint8Array(nt);
  // (the floaters: whole pieces under the share of its size)
  const pieces = connectedPieces({ pos: M.pos, idx: M.idx }, 1);
  let floaters = 0, floaterTris = 0;
  for (const pc of pieces) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const t of pc.faces)
      for (let q = 0; q < 3; q++) {
        const v = M.idx[t * 3 + q];
        for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], M.pos[v * 3 + k])), (mx[k] = Math.max(mx[k], M.pos[v * 3 + k]));
      }
    if (Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) < C.minPieceShare * ext) {
      floaters++;
      floaterTris += pc.faces.length;
      for (const t of pc.faces) drop[t] = 1;
    }
  }
  // (degenerate: no area)
  let degenerate = 0;
  const P = M.pos;
  for (let t = 0; t < nt; t++) {
    if (drop[t]) continue;
    const a = M.idx[t * 3] * 3, b = M.idx[t * 3 + 1] * 3, c = M.idx[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (!(area >= C.minArea)) (drop[t] = 1), degenerate++;
  }
  // each primitive: its kept triangles, in the cache's order
  const keep = [];
  let t0 = 0, kept = 0, missBefore = 0, missAfter = 0;
  for (const p of M.prims) {
    const n = p.idx.length / 3;
    const L = [];
    for (let t = 0; t < n; t++) if (!drop[t0 + t]) L.push(p.idx[t * 3], p.idx[t * 3 + 1], p.idx[t * 3 + 2]);
    t0 += n;
    const asWas = Uint32Array.from(L);
    const tipsify = optimizeVertexCache(asWas, p.count, C.cache);
    // (the file's own order where it is already the better: a mesh made ring by ring)
    const a0 = acmr(asWas, C.cache), a1 = acmr(tipsify, C.cache);
    const ordered = a1 <= a0 ? tipsify : asWas;
    keep.push(ordered);
    const m = ordered.length / 3;
    kept += m;
    missBefore += a0 * m;
    missAfter += Math.min(a0, a1) * m;
  }
  const share = kept / Math.max(1, nt);
  const acmrBefore = missBefore / Math.max(1, kept), acmrAfter = missAfter / Math.max(1, kept);
  return {
    keep,
    step: stepOf(
      'clean',
      'Cleaned and optimised',
      { trianglesBefore: nt, trianglesAfter: kept, pieces: pieces.length, floaters, floaterTriangles: floaterTris, degenerate, keptShare: r3(share), acmrBefore: r3(acmrBefore), acmrAfter: r3(acmrAfter) },
      [
        check('most of it kept', share >= C.keepMin, r3(share), `>= ${C.keepMin}`),
        check('one main body left', pieces.length - floaters >= 1, pieces.length - floaters, '>= 1'),
        check('no more cache misses than before', acmrAfter <= acmrBefore + 1e-9, r3(acmrAfter), `<= ${r3(acmrBefore)}`),
      ],
    ),
  };
}

/**
 * The .glb with each primitive's triangles replaced by keep's (new index accessors at the end of its binary chunk;
 * its points, uv, materials and textures as they were). extras: put on asset.extras.personFromPicture.
 */
export function rewriteGlbIndices(glb, M, keep, extras = null) {
  const G = readGlb(glb);
  const J = structuredClone(G.json);
  const parts = [G.bin];
  let len = G.bin.length;
  const pad = () => {
    const n = (4 - (len % 4)) % 4;
    if (n) parts.push(new Uint8Array(n)), (len += n);
  };
  M.prims.forEach((p, k) => {
    pad();
    const ix = keep[k];
    const small = p.count <= 65535;
    const data = small ? Uint16Array.from(ix) : Uint32Array.from(ix);
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    J.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: bytes.length, target: 34963 });
    J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: small ? 5123 : 5125, count: ix.length, type: 'SCALAR' });
    J.meshes[p.mesh].primitives[p.prim].indices = J.accessors.length - 1;
    parts.push(bytes);
    len += bytes.length;
  });
  pad();
  J.buffers[0].byteLength = len;
  if (extras) J.asset = { ...J.asset, extras: { ...(J.asset?.extras ?? {}), personFromPicture: extras } };
  return packGlb(J, parts, len);
}

/** A .glb from its JSON and its binary chunk's parts (len bytes, a multiple of 4). */
export function packGlb(J, parts, len) {
  let js = new TextEncoder().encode(JSON.stringify(J));
  const jl = (js.length + 3) & ~3;
  const total = 12 + 8 + jl + 8 + len;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  for (let i = 20 + js.length; i < 20 + jl; i++) out[i] = 0x20;
  let o = 20 + jl;
  dv.setUint32(o, len, true);
  dv.setUint32(o + 4, 0x004e4942, true);
  o += 8;
  for (const p of parts) out.set(p, o), (o += p.length);
  js = null;
  return out;
}

/** A plain .glb of one mesh (its normals made, one material of that colour): the mock's stand-in for TRELLIS's. */
export function glbFromMesh(pos, idx, colour = '#8a6a52') {
  const P = Float32Array.from(pos), n = P.length / 3;
  const I = Uint32Array.from(idx);
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const f = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v + k] += f[k];
  }
  for (let v = 0; v < n; v++) {
    const L = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) N[v * 3 + k] /= L;
  }
  const B = boundsOf(P);
  const lin = (h) => {
    const c = parseInt(String(h).slice(1), 16);
    return [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((x) => {
      const s = x / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
  };
  const views = [P, N, I].map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  const J = {
    asset: { version: '2.0', generator: 'personFromPicture mock' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'person', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ name: 'person', pbrMetallicRoughness: { baseColorFactor: [...lin(colour), 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: B.mn, max: B.mx },
      { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' },
      { bufferView: 2, componentType: 5125, count: I.length, type: 'SCALAR' },
    ],
    bufferViews: [],
    buffers: [{ byteLength: 0 }],
  };
  let len = 0;
  for (const [k, v] of views.entries()) {
    J.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: v.length, target: k === 2 ? 34963 : 34962 });
    len += v.length;
  }
  J.buffers[0].byteLength = len;
  return packGlb(J, views, len);
}

/* ------------------------------------------------------------------ 4. sized */

const YAW = { '+z': 0, '-z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 };

/**
 * Step 4: a person's height (m), standing on y = 0, looking along +z: its way found (objects/humanFit.js facingOf), its
 * scale and floor (as fitHuman will take them). pos: the placed mesh's points. → { size: { forward, yaw, scale, floor,
 * height, width, depth }, step }.
 */
export function sizeStep(pos, R = RULES, height = R.size.height, o = {}) {
  const S = R.size;
  const raw = boundsOf(pos);
  const upright = raw.size[1] / Math.max(1e-9, raw.size[0], raw.size[2]);
  // (o.forward: its way when known: a mesh the editor gave back in the person's frame looks along +z, FEAT-495)
  const forward = YAW[o.forward] != null ? o.forward : facingOf(pos);
  const yaw = YAW[forward];
  const T = boundsOf(turnY(pos, yaw));
  const H0 = T.size[1];
  const scale = H0 > 1e-9 ? height / H0 : 1;
  const size = { forward, yaw: r4(yaw), scale: r4(scale), floor: r4(T.mn[1]), height: r3(H0 * scale), width: r3(T.size[0] * scale), depth: r3(T.size[2] * scale) };
  const w = size.width / Math.max(1e-9, size.height), d = size.depth / Math.max(1e-9, size.height);
  return {
    size,
    step: stepOf('size', 'Sized as a person', { ...size, rawSize: raw.size.map(r3), upright: r3(upright) }, [
      check('standing (its tallest way up)', upright >= S.uprightMin, r3(upright), `>= ${S.uprightMin} of its widest`),
      check('its height', Math.abs(size.height - height) <= S.tolerance, size.height, `${height} ± ${S.tolerance} m`),
      check('its width over its height', inRange(w, S.widthShare), r3(w), S.widthShare.join('..')),
      check('its depth over its height', inRange(d, S.depthShare), r3(d), S.depthShare.join('..')),
    ]),
  };
}

/* ------------------------------------------------------------------ 5. rigged */

const BI = Object.fromEntries(HUMAN_BONES.map((b, k) => [b, k]));
const TRUNK = new Set(['root', 'hips', 'spine', 'chest'].map((b) => BI[b]));

/**
 * Step 5: the engine's person skeleton fitted (objects/humanFit.js fitHuman, looking the way the size step found, at
 * its height) and its skin weights (humanWeights). → { rigged: { rig, P (its points in the bones' frame), main (each
 * point's main bone: HUMAN_BONES' index), share }, step }.
 */
export function rigStep(pos, size, R = RULES, o = {}) {
  const G = R.rig;
  let rig = null, why = null;
  try {
    // (o.rig: a person's rig given, its joints as moved by hand in the editor's Rig, FEAT-495: taken as it is, not fitted)
    rig = o.rig ?? fitHuman(pos, { forward: size.forward, height: size.height });
    // (FEAT-495: under a long skirt or a gown her legs by her proportions and the ankle or the slit's leg it shows)
    if (o.skirt && !o.rig) rig = legsUnderSkirt(rig, toHumanFrame(pos, rig), G.skirtLegs, { heel: o.skirt.heel });
  } catch (e) {
    why = e.message;
  }
  if (!rig) return { rigged: null, step: stepOf('rig', 'Rigged', { error: why }, [check('a skeleton fitted', false, why, 'fitted')]) };
  const P = toHumanFrame(pos, rig);
  const w = humanWeights(P, rig);
  const n = P.length / 3;
  const main = new Uint8Array(n);
  let worst = 0;
  for (let k = 0; k < n; k++) {
    main[k] = w.index[k * 4];
    const s = w.weight[k * 4] + w.weight[k * 4 + 1] + w.weight[k * 4 + 2] + w.weight[k * 4 + 3];
    worst = Math.max(worst, Math.abs(s - 1));
  }
  const share = humanSummary(w);
  const B = rig.bones, H = rig.height;
  const finite = HUMAN_BONES.every((b) => B[b].every(Number.isFinite));
  const up = B.hips[1] < B.spine[1] && B.spine[1] < B.chest[1] && B.chest[1] < B.neck[1] && B.neck[1] < B.head[1] && B.head[1] < rig.ends.headTop[1];
  const hips = B.hips[1] / H;
  const feet = Math.max(B.footL[1], B.footR[1]) / H;
  const legs = Math.abs(B.thighL[1] - B.thighR[1]) / H;
  const knees = (B.shinL[1] + B.shinR[1]) / 2 / H;
  const checks = [
    check('every bone placed', finite, finite ? HUMAN_BONES.length : 'NaN', `${HUMAN_BONES.length} bones`),
    check('the same size as sized', Math.abs(rig.scale - size.scale) <= 1e-3 * Math.max(1, size.scale) && rig.forward === size.forward, `${rig.scale} ${rig.forward}`, `${size.scale} ${size.forward}`),
    check('its trunk goes up (hips, spine, chest, neck, head, its top)', up, up ? 'yes' : 'no', 'in order'),
    check('its hips over its height', inRange(hips, G.hipsShare), r3(hips), G.hipsShare.join('..')),
    check('its feet on the ground', feet <= G.feetMax, r3(feet), `<= ${G.feetMax} of its height`),
    check('its legs alike', legs <= G.legsAlike, r3(legs), `<= ${G.legsAlike} of its height`),
    check('its weights sum to 1', worst <= G.weightSum, r4(worst), `<= ${G.weightSum}`),
  ];
  // (legs under a skirt: put by her proportions, their share of the cone of cloth not checked; their knees between hips and feet)
  for (const part of ['head', 'trunk', 'arms', 'legs']) if (!(part === 'legs' && rig.legs === 'skirt')) checks.push(check(`the ${part}'s share of its points`, inRange(share[part], G.shares[part]), share[part], G.shares[part].join('..')));
  if (rig.legs === 'skirt') checks.push(check('its legs by her proportions under the skirt (knees between the hips and the feet)', knees > feet && knees < hips, r3(knees), `${r3(feet)}..${r3(hips)}`));
  const numbers = { ...(rig.legs ? { legs: rig.legs, seenAnkles: rig.seenAnkles } : {}), from: rig.from, forward: rig.forward, height: rig.height, width: rig.width, depth: rig.depth, hips: r3(B.hips[1]), shoulders: r3(Math.abs(B.upperArmL[0] - B.upperArmR[0])), share, vertices: n };
  return { rigged: { rig, P, main, share }, step: stepOf('rig', 'Rigged', numbers, checks) };
}

/* ------------------------------------------------------------------ 6. clothed */

/** p × the column-major matrix M. */
const apply = (M, x, y, z) => [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
const scaleMove = (s, t) => [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, t[0], t[1], t[2], 1];

/** A ring garment (a belt, a sash) round the trunk: its matrix in the bones' frame, its fit checked by bearings. */
function fitRing(rigged, spec, src, C) {
  const { rig, P, main } = rigged;
  const H = rig.height, s = H / C.sourceStature;
  const sb = boundsOf(src);
  const cs = sb.mn.map((v, k) => (v + sb.mx[k]) / 2), hs = sb.size.map((v) => v / 2);
  const yt = rig.bones.hips[1] + (cs[1] - C.sourceHipsY) * s;
  const band = Math.max(hs[1] * s, 0.02 * H);
  const idx = [];
  for (let k = 0; k < P.length / 3; k++) if (TRUNK.has(main[k]) && Math.abs(P[k * 3 + 1] - yt) <= band) idx.push(k);
  if (idx.length < 8) return { matrix: null, numbers: { bandPoints: idx.length, at: r3(yt) }, checks: [check('its trunk at its height', false, idx.length, '>= 8 points')] };
  const xs = idx.map((k) => P[k * 3]), zs = idx.map((k) => P[k * 3 + 2]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const bx = Math.max(1e-3, (Math.max(...xs) - Math.min(...xs)) / 2), bz = Math.max(1e-3, (Math.max(...zs) - Math.min(...zs)) / 2);
  // (an ellipse round every point of the band: its corners too)
  let k0 = 1;
  for (let i = 0; i < idx.length; i++) k0 = Math.max(k0, Math.hypot((xs[i] - cx) / bx, (zs[i] - cz) / bz));
  const off = GARMENT_KINDS[spec.kind]?.off ?? 0.01;
  const ax = bx * k0 + off, az = bz * k0 + off;
  const sc = [ax / Math.max(1e-6, hs[0]), s, az / Math.max(1e-6, hs[2])];
  const matrix = scaleMove(sc, [cx - cs[0] * sc[0], yt - cs[1] * sc[1], cz - cs[2] * sc[2]]);
  // its fit by bearings: the body's furthest point in each, against the garment's points there
  const nb = C.bearings, bin = (x, z) => ((Math.floor(((Math.atan2(z - cz, x - cx) / (2 * Math.PI)) + 1) * nb) % nb) + nb) % nb;
  const body = new Float64Array(nb);
  for (let i = 0; i < idx.length; i++) {
    const b = bin(xs[i], zs[i]);
    body[b] = Math.max(body[b], Math.hypot(xs[i] - cx, zs[i] - cz));
  }
  let inside = 0;
  const n = src.length / 3;
  for (let i = 0; i < n; i++) {
    const [x, , z] = apply(matrix, src[i * 3], src[i * 3 + 1], src[i * 3 + 2]);
    if (Math.hypot(x - cx, z - cz) < body[bin(x, z)] - C.insideTol) inside++;
  }
  let gap = 0, gn = 0;
  for (let b = 0; b < nb; b++) {
    if (!body[b]) continue;
    const t = ((b + 0.5) / nb) * 2 * Math.PI;
    const re = 1 / Math.hypot(Math.cos(t) / ax, Math.sin(t) / az);
    gap += re - body[b];
    gn++;
  }
  const girth = Math.PI * (3 * (ax + az) - Math.sqrt((3 * ax + az) * (ax + 3 * az)));
  const insideShare = inside / Math.max(1, n);
  return {
    matrix,
    numbers: { at: r3(yt), girth: r3(girth), bodyWidth: r3(2 * bx), bodyDepth: r3(2 * bz), meanGap: r3(gap / Math.max(1, gn)), insideShare: r3(insideShare), scale: sc.map(r3) },
    checks: [
      check(`${spec.id}: its trunk at its height`, true, idx.length, '>= 8 points'),
      check(`${spec.id}: its points outside the body`, insideShare <= spec.insideMax, r3(insideShare), `<= ${spec.insideMax} inside`),
      check(`${spec.id}: at the hips`, Math.abs(yt - rig.bones.hips[1]) <= 0.1 * H, r3(yt), `hips ${r3(rig.bones.hips[1])} ± ${r3(0.1 * H)}`),
    ],
  };
}

/** A hat at the head's point: scaled by the head's width, lifted till its crown clears the head's top. */
function fitHead(rigged, spec, src, C) {
  const { rig, P, main } = rigged;
  const hb = BI[spec.bone ?? 'head'];
  const hx = [], hy = [], hz = [];
  for (let k = 0; k < P.length / 3; k++) if (main[k] === hb) hx.push(P[k * 3]), hy.push(P[k * 3 + 1]), hz.push(P[k * 3 + 2]);
  if (hx.length < 8) return { matrix: null, numbers: { headPoints: hx.length }, checks: [check(`${spec.id}: a head to put it on`, false, hx.length, '>= 8 points')] };
  const width = Math.max(...hx) - Math.min(...hx);
  const ratio = width / C.sourceHeadWidth;
  const k = Math.min(spec.scale[1], Math.max(spec.scale[0], ratio));
  const at = spec.at ?? [0, 0, 0];
  const o = rig.bones.head.map((v, a) => v + at[a] * k);
  // its crown: the upper half of the hat (its footprint an ellipse round it)
  const sb = boundsOf(src);
  const n = src.length / 3;
  let top = -Infinity, cx0 = Infinity, cx1 = -Infinity, cz0 = Infinity, cz1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = src[i * 3 + 1];
    top = Math.max(top, o[1] + y * k);
    if (y < sb.mn[1] + 0.5 * sb.size[1]) continue;
    const x = o[0] + src[i * 3] * k, z = o[2] + src[i * 3 + 2] * k;
    (cx0 = Math.min(cx0, x)), (cx1 = Math.max(cx1, x)), (cz0 = Math.min(cz0, z)), (cz1 = Math.max(cz1, z));
  }
  const headTop = Math.max(...hy);
  const want = headTop + spec.clearance - top;
  const lift = Math.min(spec.maxLift, Math.max(0, want));
  const matrix = scaleMove([k, k, k], [o[0], o[1] + lift, o[2]]);
  // what of the head under its crown comes through it
  const ccx = (cx0 + cx1) / 2, ccz = (cz0 + cz1) / 2, rx = Math.max(1e-3, (cx1 - cx0) / 2), rz = Math.max(1e-3, (cz1 - cz0) / 2);
  let under = 0, poke = 0;
  for (let i = 0; i < hx.length; i++) {
    if (Math.hypot((hx[i] - ccx) / rx, (hz[i] - ccz) / rz) > 1) continue;
    under++;
    if (hy[i] > top + lift) poke++;
  }
  const pokeShare = poke / Math.max(1, under);
  return {
    matrix,
    numbers: { headWidth: r3(width), headTop: r3(headTop), scale: r3(k), ratio: r3(ratio), lift: r3(lift), crownTop: r3(top + lift), pokeShare: r3(pokeShare) },
    checks: [
      check(`${spec.id}: the head's width fits its range`, ratio >= spec.scale[0] && ratio <= spec.scale[1], r3(ratio), spec.scale.join('..') + ' × its own head'),
      check(`${spec.id}: lifted no more than it may`, want <= spec.maxLift, r3(Math.max(0, want)), `<= ${spec.maxLift} m`),
      check(`${spec.id}: the head under its crown inside it`, pokeShare <= spec.pokeMax, r3(pokeShare), `<= ${spec.pokeMax}`),
    ],
  };
}

/**
 * Step 6: an outfit fitted. rigged: rigStep's; garments: [{ spec (the rules' garment), pos (its points, as its file has
 * them) } | { spec, error }]. → { worn: [{ id, bone, matrix (column-major 4 × 4, in the bones' frame) }], step }.
 */
export function clotheStep(rigged, garments, R = RULES) {
  const C = R.clothe;
  const worn = [], numbers = {}, checks = [];
  for (const g of garments) {
    const id = g.spec.id;
    if (!g.pos) {
      checks.push(check(`${id}: read`, false, g.error ?? 'missing', 'its file'));
      continue;
    }
    const f = g.spec.fit === 'ring' ? fitRing(rigged, g.spec, g.pos, C) : fitHead(rigged, g.spec, g.pos, C);
    numbers[id] = f.numbers;
    checks.push(...f.checks);
    if (f.matrix) worn.push({ id, bone: g.spec.bone, matrix: f.matrix.map((v) => Math.round(v * 1e6) / 1e6) });
  }
  if (!garments.length) checks.push(check('an outfit', false, 0, '>= 1 garment'));
  return { worn, step: stepOf('clothe', 'Clothed', { garments: worn.length, ...numbers }, checks) };
}

/* ------------------------------------------------------------------ 7. groomed */

/**
 * Step 7: hair grown on the scalp: the head's triangles above scalpFrom of its height, less the face; as a hair
 * piece of its own mesh (objects/hairGroom.js: the human groom's base, shells and long-hair cards). rigged: rigStep's;
 * idx: the mesh's triangles (readPlacedMesh's idx, its floaters left out or not). → { hair: { pos, idx, reg, regions,
 * pieces } (the scalp's own small mesh, in the bones' frame), step }.
 */
export function groomStep(rigged, idx, R = RULES) {
  const G = R.groom;
  const { rig, P, main } = rigged;
  const hb = BI.head;
  const B = rig.bones;
  const top = rig.ends.headTop[1], span = Math.max(1e-6, top - B.head[1]);
  let z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k < P.length / 3; k++) if (main[k] === hb) (z0 = Math.min(z0, P[k * 3 + 2])), (z1 = Math.max(z1, P[k * 3 + 2]));
  const half = Math.max(1e-6, (z1 - z0) / 2), zc = (z0 + z1) / 2;
  const scalp = [];
  let headTris = 0;
  for (let t = 0; t < idx.length / 3; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    if (main[a] !== hb || main[b] !== hb || main[c] !== hb) continue;
    headTris++;
    const y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, z = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3;
    const u = (y - B.head[1]) / span;
    if (u < G.scalpFrom) continue;
    // (the face: ahead, below the brow)
    if (z > zc + G.faceAhead * half && u < G.browAt) continue;
    scalp.push(t);
  }
  // the scalp's own mesh (its points once)
  const remap = new Map(), pos = [], sidx = [];
  for (const t of scalp)
    for (let q = 0; q < 3; q++) {
      const v = idx[t * 3 + q];
      if (!remap.has(v)) remap.set(v, pos.length / 3), pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      sidx.push(remap.get(v));
    }
  const hair = { pos: Float32Array.from(pos), idx: Uint32Array.from(sidx), reg: new Int32Array(scalp.length), regions: [{ name: 'Hair', color: G.colour }], pieces: [{ name: G.piece, regions: [], faces: scalp.map((_, i) => i), phys: { role: 'hair' } }] };
  let shells = 0, cards = 0, why = null;
  if (scalp.length)
    try {
      const Gr = resolveObjectGroom({}, hair.pieces, hair);
      const hf = objectHairFaces({}, hair.pieces, hair);
      shells = shellArrays(hair, Gr, hf)?.userData.verts ?? 0;
      cards = cardArrays(hair, Gr, hf)?.userData?.verts ?? 0;
    } catch (e) {
      why = e.message;
    }
  const share = scalp.length / Math.max(1, headTris);
  return {
    hair,
    step: stepOf('groom', 'Groomed', { scalpTriangles: scalp.length, headTriangles: headTris, scalpShare: r3(share), shellVertices: shells, cardVertices: cards, colour: G.colour, style: /long/i.test(G.piece) ? 'long' : 'short' }, [
      check('a scalp found', scalp.length >= G.minFaces, scalp.length, `>= ${G.minFaces} triangles`),
      check('the scalp a share of the head', inRange(share, G.scalpShare), r3(share), G.scalpShare.join('..')),
      check('hair grown', shells > 0 || cards > 0, why ?? shells + cards, '> 0 vertices'),
    ]),
  };
}

/* ------------------------------------------------------------------ 8. on the bench, animated */

const pad = (n, d) => String(n).padStart(d, '0');

/**
 * The frames: the turntable (the person seen from the rules' views sides, one picture each) and each clip, named;
 * → { fps, turntable, clips: [{ id, known, travel, frames: [{ name, turn, clip, t, x, cam, sec }] }] }. o.clips: the clips
 * to play (default the rules'; an animal or an object of WP-PICPERSON: none, the turntable only; a person's figure the
 * rules' sequence, FEAT-495 WP-GOWN3: his calm rest, a walk across the bench, his rest again). A travel clip carries him
 * along +x at walk.speed (the walks centred on the bench), turned to his way over walk.turnSec and back after; x the
 * figure's place (m), cam the camera's shift (x × walk.follow), turn its turn (rad), sec how long a frame stands for.
 */
export function animationPlan(R = RULES, o = {}) {
  // (o.speed: her walk's own pace, a gown's shorter steps slower: sim/clothPattern.js gaitOf, FEAT-495 WP-SCRIPTRUN2)
  const A = R.animate, W = { ...(A.walk ?? { speed: 0, turnSec: 0.5, follow: 0 }), ...(o.speed > 0 ? { speed: o.speed } : {}) };
  const nt = Math.max(1, A.turntable.views ?? Math.round((A.turntable.sec ?? 4) * A.fps));
  const turnSec = R.movie?.turnSec ?? 1 / A.fps;
  const turntable = Array.from({ length: nt }, (_, i) => ({ name: `turntable-${pad(i + 1, 4)}.png`, turn: r4((2 * Math.PI * i) / nt), clip: 'stand', t: 0, x: 0, cam: 0, sec: turnSec }));
  const list = o.clips ?? A.clips;
  const travel = list.reduce((s2, c) => s2 + (c.travel ? c.sec * W.speed : 0), 0);
  const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  let k = 0, x = -travel / 2, after = false;
  const clips = list.map((c) => {
    const n = Math.max(1, Math.round(c.sec * A.fps)), x0 = x;
    const frames = Array.from({ length: n }, (_, i) => {
      const t = i / A.fps;
      const xi = c.travel ? x0 + W.speed * t : x0;
      const turn = c.travel ? (Math.PI / 2) * ease(t / W.turnSec) : after ? (Math.PI / 2) * (1 - ease(t / W.turnSec)) : 0;
      return { name: `anim-${pad(++k, 4)}.png`, turn: r4(turn), clip: c.id, t: r4(t), x: r4(xi), cam: r4(xi * (W.follow ?? 0)), sec: r4(1 / A.fps) };
    });
    if (c.travel) x = x0 + W.speed * c.sec;
    after = !!c.travel;
    return { id: c.id, known: !!HUMAN_CLIPS[c.id], travel: !!c.travel, frames };
  });
  return { fps: A.fps, turntable, clips };
}

/**
 * Step 8: on the bench, animated. plan: animationPlan's; made: the frames' names kept (FEAT-495, WP-GOWN3: only those that
 * changed from the last kept, objects/frameChange.js); moves: { clip id: the furthest its hands and feet went from where
 * they stand (m) } or null (no pictures drawn: not measured); drawn: how many frames were drawn (default made's).
 */
export function animateStep(plan, made, moves, R = RULES, drawn = made.length) {
  const A = R.animate;
  const all = [...plan.turntable, ...plan.clips.flatMap((c) => c.frames)].map((f) => f.name);
  const checks = [check('every frame drawn', drawn >= all.length && made.length > 0, drawn, `${all.length} frames`)];
  for (const c of plan.clips) {
    checks.push(check(`the clip ${c.id} known`, c.known, c.known ? 'yes' : 'no', 'objects/humanFit.js HUMAN_CLIPS'));
    if (moves && c.id !== 'stand') checks.push(check(`the clip ${c.id} moves him`, (moves[c.id] ?? 0) >= A.minMove, r3(moves[c.id] ?? 0), `>= ${A.minMove} m`));
  }
  const way = plan.clips.flatMap((c) => c.frames).map((f) => f.x ?? 0);
  const travel = way.length ? r3(Math.max(...way) - Math.min(...way)) : 0;
  if (plan.clips.some((c) => c.travel)) checks.push(check('the walk carries him across the bench', travel >= (A.walk?.minTravel ?? 0), travel, `>= ${A.walk?.minTravel ?? 0} m`));
  return stepOf('animate', 'On the bench, animated', { fps: plan.fps, turntable: plan.turntable.length, clips: Object.fromEntries(plan.clips.map((c) => [c.id, c.frames.length])), drawn, kept: made.length, travel, moves: moves ?? 'not measured (no pictures)' }, checks);
}

/**
 * The movie's items in order (FEAT-495, WP-GOWN3: frameChange.js movieList makes the movie of those kept): each step's
 * picture (held R.movie.holdSec), then the turntable's and the clips' frames (each its own sec). → [{ file, sec, kind }].
 */
export function moviePlan(stills, plan, R = RULES) {
  return [
    ...stills.map((s) => ({ file: s, sec: R.movie.holdSec, kind: 'still' })),
    ...[...plan.turntable, ...plan.clips.flatMap((c) => c.frames)].map((f) => ({ file: `frames/${f.name}`, sec: f.sec ?? 1 / plan.fps, kind: 'frame', name: f.name })),
  ];
}

/** How to join the movie with FFmpeg (not needed to run the script): its kept pictures and how long each shows (movie/movie.txt). */
export function ffmpegCommand(dir, R = RULES) {
  const q = (p) => `"${p.replace(/\\/g, '/')}"`;
  return [`ffmpeg -y -f concat -safe 0 -i ${q(`${dir}/movie/movie.txt`)} -fps_mode vfr -c:v libx264 -pix_fmt yuv420p -crf 18 ${q(`${dir}/person-from-picture.mp4`)}`];
}

/* ------------------------------------------------------------------ --shell: the shell kept in the library (WP-SHELLWORLD) */

/**
 * The far version of a cleaned mesh (its LOD level, WP-SHELLWORLD: his figure rung in the world): each primitive's
 * triangles (keep: cleanMesh's) with every corner moved to the first point of its cell (cell: m, in the file's units, the
 * points readPlacedMesh placed), those left with no area or the same as another dropped. Over the same points, so the
 * file keeps its uv, colours and textures (rewriteGlbIndices): the triangles are what costs far off. → { keep, triangles }.
 */
export function farKeep(M, keep, cell) {
  const out = [];
  let triangles = 0;
  M.prims.forEach((p, k) => {
    const ix = keep[k];
    const rep = new Map();
    const at = new Int32Array(p.count).fill(-1);
    const repOf = (v) => {
      if (at[v] >= 0) return at[v];
      const o = (p.first + v) * 3;
      const key = `${Math.floor(M.pos[o] / cell)},${Math.floor(M.pos[o + 1] / cell)},${Math.floor(M.pos[o + 2] / cell)}`;
      let r = rep.get(key);
      if (r == null) rep.set(key, (r = v));
      return (at[v] = r);
    };
    const seen = new Set();
    const L = [];
    for (let t = 0; t < ix.length; t += 3) {
      const a = repOf(ix[t]), b = repOf(ix[t + 1]), c = repOf(ix[t + 2]);
      if (a === b || b === c || a === c) continue;
      const lo = Math.min(a, b, c), hi = Math.max(a, b, c), key = `${lo},${a + b + c - lo - hi},${hi}`;
      if (seen.has(key)) continue;
      seen.add(key);
      L.push(a, b, c);
    }
    out.push(Uint32Array.from(L));
    triangles += L.length / 3;
  });
  return { keep: out, triangles };
}

/** A name as a plain id part (lower case, dashes). */
const slugOf = (s) => String(s ?? '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'person';

/**
 * The library id the --shell run's shell is kept under: the rules' library.idPrefix, the person's name and a short hash
 * of the cleaned file (the same picture and mesh: the same id, kept again in its place). → 'local/pictures/<name>-<hash>'.
 */
export function shellEntryId(name, glb, R = RULES) {
  let h = 0x811c9dc5;
  for (let i = 0; i < glb.length; i++) h = Math.imul(h ^ glb[i], 0x01000193) >>> 0;
  return `${R.library.idPrefix}/${slugOf(name)}-${h.toString(36).slice(0, 6)}`;
}

/**
 * The shell's 📦 entry as the local library keeps it (objects/modelLibrary.js's entry; as the library's pirate's): its
 * cleaned file as it is (pivot at the file's origin, scale 1: the rig fitted to those points), its far version an LOD
 * level, its person's rig (objects/humanFit.js: the world and the Rig use it, not fitted again), what it is in its notes,
 * local-only (design.localOnly: a picture of the user's, TRELLIS's output; never in git, an export or a build).
 * o: { id, name, rig, size (bytes of the main file), farSize, farTriangles, triangles, vertices, picture (its file's
 * name), at (ms) }.
 */
export function shellEntry(o, R = RULES) {
  const L = R.library;
  const files = [{ name: 'object.glb', type: 'model/gltf-binary', size: o.size }];
  if (o.farSize) files.push({ name: 'lod1.glb', type: 'model/gltf-binary', size: o.farSize });
  return {
    id: o.id,
    name: o.name,
    tags: [...L.tags],
    notes: `A person made from a picture (${o.picture || 'a picture'}) by TRELLIS: one standing shell, cleaned, rigged as a person (scripts/personFromPicture.mjs --shell, ${new Date(o.at ?? 0).toISOString().slice(0, 10)}). His agent (person.agent.json: looks.shell) wears his clothes over it as any person, in the Rig and the world (FEAT-472). Local-only: a picture of yours made into a mesh, not shared (${L.dir}/, git-ignored).`,
    source: 'photo',
    created: o.at ?? 0,
    files,
    main: 'object.glb',
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    collision: { mode: 'box', cell: 0.06 },
    category: L.category,
    design: { from: 'photo', by: 'scripts/personFromPicture.mjs --shell', picture: o.picture ?? null, license: L.licence, localOnly: true },
    rig: o.rig,
    ...(o.farSize ? { lod: { thresholds: [L.farPx], levels: [{ file: 'lod1.glb', triangles: o.farTriangles, vertices: o.vertices, method: 'import', params: {}, from: 0, locked: true, drop: 0, materials: 0 }] } } : {}),
    rev: 1,
  };
}

/**
 * The --shell run's step: the shell kept in the local library (its folder, its entry, its far version) and his agent's
 * looks.shell on it. entry: shellEntry's; far: farKeep's { triangles } (or null); kept: { dir, written: [paths], shell (the
 * agent's looks.shell) }. → a step.
 */
export function libraryStep(entry, far, kept, R = RULES) {
  const L = R.library;
  const tri = entry.lod?.levels?.[0]?.triangles ?? 0, full = kept.triangles ?? 0;
  const share = full ? tri / full : 0;
  return stepOf('library', 'The shell kept in the library, his agent on it', { id: entry.id, dir: kept.dir, files: entry.files.map((f) => f.name), triangles: full, farTriangles: tri, farShare: r3(share), localOnly: !!entry.design?.localOnly }, [
    check('its entry and files written', kept.written.length >= entry.files.length + 1, kept.written.length, `${entry.files.length + 1} files`),
    check('rigged as a person', entry.rig?.kind === 'human', entry.rig?.kind ?? 'none', 'human'),
    check('its far version fewer triangles', !!far && share >= L.farShare[0] && share <= L.farShare[1], r3(share), L.farShare.join('..') + ' of its own'),
    check('kept local-only (a picture of yours)', !!entry.design?.localOnly, entry.design?.localOnly ? 'yes' : 'no', 'yes'),
    check('his agent points at it', kept.shell === entry.id, kept.shell ?? 'none', entry.id),
  ]);
}
