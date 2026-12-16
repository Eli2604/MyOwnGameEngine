/**
 * Retopology and remeshing (FEAT-144, PLAN3 GQ): the 📦 Objects module's Remesh (objects/panel.js, Model › Shape)
 * and the assistant's remesh / quadRemesh (editor/assistantObjects.js). Imports nothing bare: the worker
 * (objects/remesh.worker.js) runs it whole; in node and where there are no workers it runs here.
 *
 *   remeshMesh(mesh, { method, voxel, faces, symmetry, sharp, pure, normalMap, bakeSize, crease, images })
 *     method 'voxel'     closed at a voxel size (objects/voxelRemesh.js)
 *            'quad'      mostly quads at a face count, along a cross field (objects/quadRemesh.js)
 *            'decimate'  fewer faces, its uv kept (objects/decimate.js; also objects/lod.js's levels)
 *   → { mesh, srcFace (the original face each new face came from), stats: { ms, faces, quads, tris, closed, … } }
 *
 * After voxel and quad (new faces, nothing of the old kept on them): each new face takes the region of the original
 * face nearest its middle (a quad's two triangles the first's), each vertex the colour of the nearest original point;
 * where the original had uv (or maps, a photo) the new mesh is unwrapped (objects/uv.js smart) and the original's
 * maps baked into it (objects/bake.js): base colour, roughness + metalness, occlusion, emissive; normalMap (the quad
 * method's default) the original's surface as a normal map in every region's normal slot. The regions' tiling
 * (tex) is dropped with the old uv; a sculpt's layers base (base) too.
 *   remapPieces(pieces, srcFace)       an object's pieces' faces (triangle numbers) carried to the new faces
 *   remeshAsync(mesh, opts)            the same in the worker (progress by onProgress), here where there is none
 */
import { workers } from '../ui/workers.js';
import { voxelRemesh, welded } from './voxelRemesh.js';
import { quadRemesh } from './quadRemesh.js';
import { decimate } from './decimate.js';
import { bakeFrom } from './bake.js';
import { unwrap } from './uv.js';
import { encodePng } from './materialLayers.js';
import { TriGrid } from './meshQuery.js';

export const REMESH_METHODS = { voxel: 'Voxel (closed, even triangles)', quad: 'Quads (clean, along the surface)', decimate: 'Decimate (fewer faces, uv kept)' };
const SLOTS = ['map', 'rough', 'metal', 'ao', 'emissive'];

/** Is every edge in exactly two faces (by position)? */
export function isClosed(pos, idx) {
  const W = welded({ pos, idx });
  const E = new Map();
  const n = W.pos.length / 3;
  for (let t = 0; t < W.idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = W.idx[t + k], b = W.idx[t + ((k + 1) % 3)];
      const key = a < b ? a * n + b : b * n + a;
      E.set(key, (E.get(key) ?? 0) + 1);
    }
  for (const c of E.values()) if (c !== 2) return false;
  return E.size > 0;
}

/** The images of a mesh's regions' maps, decoded (RGBA, rows from the top) where they can be here: [{ slot, region, w, h, data }]. */
export async function decodeImages(mesh) {
  const out = [];
  const one = async (T, slot, region) => {
    if (!T) return;
    if (T.rgba?.data) return void out.push({ slot, region, w: T.rgba.w, h: T.rgba.h, data: T.rgba.data });
    if (!T.data || typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    try {
      const bmp = await createImageBitmap(new Blob([T.data], { type: T.mime || 'image/png' }));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      out.push({ slot, region, w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data });
    } catch (e) {
      console.warn('remesh: an image not read', e);
    }
  };
  if (mesh.texture) await one(mesh.texture, 'map', -1);
  for (let k = 0; k < (mesh.regions?.length ?? 0); k++) {
    const r = mesh.regions[k];
    await one(r.map, 'map', k);
    // (a packed roughness + metalness is one image: the rough slot's)
    for (const s of SLOTS.slice(1)) await one(r.maps?.[s], s, k);
  }
  return out;
}

/** The new mesh's faces given the original's regions and colours, by the nearest. → srcFace. */
function transfer(out, mesh, quadsFirst = 0) {
  const G = new TriGrid(mesh.pos, mesh.idx);
  const nt = out.idx.length / 3;
  const srcFace = new Int32Array(nt);
  const reg = new Uint8Array(nt);
  const hit = {};
  const P = out.pos, I = out.idx;
  for (let t = 0; t < nt; t++) {
    // (a quad's second triangle takes its first's: a quad is not split by a region)
    if (t < quadsFirst * 2 && t % 2 === 1) {
      srcFace[t] = srcFace[t - 1];
      reg[t] = reg[t - 1];
      continue;
    }
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const x = (P[a] + P[b] + P[c]) / 3, y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    srcFace[t] = G.closest(x, y, z, Infinity, hit) ? hit.t : 0;
    reg[t] = mesh.reg?.[srcFace[t]] ?? 0;
  }
  let col = null;
  if (mesh.col) {
    const nv = P.length / 3;
    col = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      if (!G.closest(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], Infinity, hit)) continue;
      const B = [hit.b0, hit.b1, hit.b2];
      for (let k = 0; k < 3; k++) {
        const s = mesh.idx[hit.t * 3 + k] * 3;
        for (let q = 0; q < 3; q++) col[v * 3 + q] += mesh.col[s + q] * B[k];
      }
    }
  }
  return { srcFace, reg, col };
}

/** An object's pieces with their face lists carried over (a piece of regions only is as it was). */
export function remapPieces(pieces, srcFace) {
  if (!Array.isArray(pieces)) return pieces;
  return pieces.map((p) => {
    if (!p.faces?.length) return p;
    const S = new Set(p.faces);
    const faces = [];
    for (let t = 0; t < srcFace.length; t++) if (S.has(srcFace[t])) faces.push(t);
    return { ...p, faces };
  });
}

export async function remeshMesh(mesh, opts = {}) {
  const { method = 'quad', voxel = null, faces = null, symmetry = null, sharp = 40, pure = false, crease = 35, onProgress = () => {} } = opts;
  const t0 = Date.now();
  const nt0 = mesh.idx.length / 3;
  if (method === 'decimate') {
    const D = decimate(mesh, { faces: faces ?? Math.round(nt0 / 2), onProgress });
    const srcFace = new Int32Array(D.idx.length / 3).fill(-1);
    return { mesh: D, srcFace, stats: { method, ms: Date.now() - t0, before: nt0, faces: D.idx.length / 3, tris: D.idx.length / 3, quads: 0, closed: isClosed(D.pos, D.idx) } };
  }
  let geo, quads = 0, tris = 0, wire = null, extra = {};
  if (method === 'voxel') {
    const V = voxelRemesh(mesh, { voxel, symmetry, onProgress: (f, w) => onProgress(f * 0.5, w) });
    geo = { pos: V.pos, idx: V.idx };
    tris = V.idx.length / 3;
    extra = { voxel: V.voxel, grid: V.grid };
  } else {
    const Q = quadRemesh(mesh, { faces: faces ?? 2000, symmetry, sharp, pure, onProgress: (f, w) => onProgress(f * 0.6, w) });
    geo = { pos: Q.pos, idx: Q.idx };
    ({ quads, tris, wire } = Q);
    extra = { edge: Q.edge, base: Q.base };
  }
  onProgress(0.62, 'regions');
  const { srcFace, reg, col } = transfer(geo, mesh, quads);
  const regions = mesh.regions.map(({ tex, ...r }) => ({ ...r, ...(r.maps ? { maps: { ...r.maps } } : {}) }));
  let out = { pos: geo.pos, idx: geo.idx, reg, regions, col, uv: null, texture: null };
  const images = opts.images ?? (await decodeImages(mesh));
  const normalMap = opts.normalMap ?? method === 'quad';
  const wantUv = !!(mesh.uv || mesh.texture || images.length || normalMap || mesh.regions.some((r) => r.map || r.maps));
  if (wantUv) {
    onProgress(0.66, 'uv');
    out = unwrap(out, 'smart', { angle: 50 });
    out.texture = null;
    // (the old maps do not fit the new uv: replaced by what is baked, else dropped)
    for (const r of out.regions) (delete r.map, delete r.maps);
    if (normalMap || images.length) {
      const size = opts.bakeSize ?? 1024;
      const B = bakeFrom(out, mesh, { size, normal: normalMap, images, crease, onProgress: (f, w) => onProgress(0.7 + f * 0.25, w) });
      onProgress(0.96, 'encoding');
      const png = async (rgba, name) => ({ name, mime: 'image/png', data: await encodePng(rgba, size, size) });
      const nrm = B.normal ? await png(B.normal, 'remesh_normal.png') : null;
      const made = {};
      for (const [slot, rgba] of Object.entries(B.slots)) made[slot] = await png(rgba, `remesh_${slot}.png`);
      const had = (k, slot) => images.some((im) => im.slot === slot && (im.region === k || im.region === -1));
      out.regions.forEach((r, k) => {
        if (made.map && had(k, 'map')) r.map = made.map;
        const maps = {};
        if (nrm) maps.normal = nrm;
        for (const s of SLOTS.slice(1)) if (made[s] && had(k, s)) maps[s] = { ...made[s], ...(mesh.regions[k].maps?.[s]?.packed ? { packed: true } : {}) };
        if (Object.keys(maps).length) r.maps = maps;
      });
    }
  }
  // (quad edges: the wire drawn in the preview, its vertices as the unwrapped mesh numbers them by position)
  onProgress(1, 'done');
  return {
    mesh: out,
    srcFace,
    wire: wire ? wireAfterUnwrap(geo, out, wire) : null,
    stats: { method, ms: Date.now() - t0, before: nt0, faces: quads + tris, quads, tris, triangles: out.idx.length / 3, closed: isClosed(out.pos, out.idx), ...extra },
  };
}

/** The quad wire's edges as positions (6 numbers an edge): unchanged by the uv's splits. */
function wireAfterUnwrap(geo, _out, wire) {
  const W = new Float32Array(wire.length * 3);
  for (let i = 0; i < wire.length; i++) W.set(geo.pos.subarray(wire[i] * 3, wire[i] * 3 + 3), i * 3);
  return W;
}

export const REMESH_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./remesh.worker.js', import.meta.url), { type: 'module' }) };
workers.kind('remesh', { make: () => REMESH_WORKER.make(), on: () => REMESH_WORKER.on, max: 1, perWorker: 1, scene: false });

/** What the worker is sent: the arrays and the regions (their maps' bytes for the bake). */
const plain = (m) => ({ pos: m.pos, idx: m.idx, reg: m.reg, regions: m.regions.map(({ anim, ...r }) => r), col: m.col ?? null, uv: m.uv ?? null, texture: m.texture ?? null });

/** remeshMesh in the worker (its progress by onProgress), here where there is none. Animated textures kept by region name. */
export async function remeshAsync(mesh, opts = {}) {
  const { onProgress = null, ...rest } = opts;
  const back = (R) => {
    const anims = new Map(mesh.regions.filter((r) => r.anim).map((r) => [r.name, r.anim]));
    R.mesh.regions = R.mesh.regions.map((r) => (anims.has(r.name) ? { ...r, anim: anims.get(r.name) } : r));
    return R;
  };
  if (REMESH_WORKER.on) {
    try {
      const R = await workers.run('remesh', { mesh: plain(mesh), opts: rest }, [], { onProgress });
      if (R.error) throw new Error(R.error);
      return back(R.result);
    } catch (e) {
      if (!/worker/i.test(e.message)) throw e;
    }
  }
  return back(await remeshMesh(mesh, { ...rest, onProgress: onProgress ?? (() => {}) }));
}
