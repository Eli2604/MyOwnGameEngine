/**
 * Material layers in the page (PLAN3 GE): a region's stack (objects/materialLayers.js) baked with what the page has
 * (the look's pattern read back from the world's renderer, render/pbr.js pbrLayerPixels; the region's own base-colour
 * map and a decal's image decoded) in the worker, kept by its key; as three.js textures for the Objects' stage, and as
 * PNG maps for the .glb the object is kept as (objects/library.js saveDesign) and the exports.
 *
 *   bakeSize()                       the full bake's size by the quality (its `tex`: 512 … 2048)
 *   layerBake(mesh, k, size)         a Promise of the bake (cached by its key; the latest few kept)
 *   layerTextures(mesh, k, { onFull })  the textures to draw now: { map, normal, packed, size } — a quick bake
 *                                    (256) at once, the full one after; onFull() when it is in (draw again)
 *   regionBakedMaps(mesh, size)      every layered region's maps as PNGs ({ key, map, normal, rough }), by region
 *   packedRoughMetal(mesh)           by region, its separate roughness and metalness maps packed into one image (glTF's:
 *                                    G roughness, B metalness), as a map ({ name, mime, data: PNG }); null where none
 *   layerMaps(mesh)                  both, for objects/library.js saveDesign: { baked, packedRM }
 *   stagePatterns()                  the looks' patterns for the Objects' stage (another WebGL context): render/pbr.js's
 *                                    pbrContext, null without the world's renderer; fillStagePatterns() reads the ones
 *                                    its materials asked for back from the world's renderer (→ how many new)
 */
import * as THREE from 'three';
import { bakeRegionAsync, bakedMaps, layersKey, hasLayers, encodePng } from './materialLayers.js';
import { presetOf } from '../render/quality.js';

const QUICK = 256;
const bakes = new Map(); // key → Promise of a bake
const texs = new Map(); // key → { map, normal, packed }
const order = [];
const KEEP = 16;
// (the renderer that bakes the world's PBR layers: the view's own, or on the WebGPU path its hidden WebGL2 baker; FEAT-332)
const world = () => globalThis.window?.fire?.view?.pbrRenderer ?? globalThis.window?.fire?.view?.renderer ?? null;

/** The full bake's size: the quality's texture size (render/quality.js tex), 512 at least, 2048 at most. */
export function bakeSize() {
  const v = globalThis.window?.fire?.view;
  let t = 1024;
  try {
    // (the best the machine runs: ultra twice the texture size)
    t = v?.quality?.level ? presetOf(v.quality.level).tex * (v.quality.level === 'ultra' ? 2 : 1) : t;
  } catch {
    /* (the default) */
  }
  return Math.max(512, Math.min(2048, t || 1024));
}

/* ---------------- what a bake reads besides the mesh ---------------- */
const decoded = new Map();
async function decode(blobOrUrl) {
  const blob = typeof blobOrUrl === 'string' ? await (await fetch(blobOrUrl)).blob() : blobOrUrl;
  const bmp = await createImageBitmap(blob);
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0);
  const d = g.getImageData(0, 0, bmp.width, bmp.height);
  return { w: bmp.width, h: bmp.height, data: new Uint8Array(d.data.buffer) };
}
const decodeOnce = (key, src) => {
  if (!decoded.has(key)) decoded.set(key, decode(src).catch(() => null));
  return decoded.get(key);
};
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** The bake's inputs for region k: its look's pattern (read back from the world's renderer), its own base map, its decals' images. */
export async function bakeInputs(m, k) {
  const r = m.regions[k] ?? {};
  const o = {};
  if (r.map?.data && typeof createImageBitmap !== 'undefined') {
    const px = await decodeOnce(r.map.data, new Blob([r.map.data], { type: r.map.mime || 'image/png' }));
    if (px) o.baseMap = { ...px, repeat: r.tex?.repeat ?? [1, 1], offset: r.tex?.offset ?? [0, 0], tint: r.tex?.tint ?? '#ffffff' };
  }
  const look = r.look;
  const R = world();
  if (!o.baseMap && look?.pattern && look.pattern !== 'none' && R) {
    const { pbrLayerPixels } = await import('../render/pbr.js');
    const px = await pbrLayerPixels(R, look.pattern, 512).catch(() => null);
    if (px) {
      // (the region's colour over the pattern's own mean, as objects/looks.js tints it)
      const hex = String(r.color ?? look.color).replace('#', '');
      const tint = [0, 1, 2].map((q) => Math.min(3, lin(parseInt(hex.slice(q * 2, q * 2 + 2), 16) / 255) / Math.max(1e-3, lin(px.base[q]))));
      o.pattern = { size: px.size, A: px.A, tile: px.tile * (look.scale ?? 1), relief: px.relief * (look.detail?.relief ?? 1), tint };
    }
  }
  for (const l of r.layers ?? []) {
    if (l?.decal?.shape === 'image' && l.decal.image?.url && typeof createImageBitmap !== 'undefined') {
      const px = await decodeOnce(l.decal.image.url, l.decal.image.url);
      if (px) (o.images ??= {})[l.id] = px;
    }
  }
  return o;
}

function remember(key, p) {
  bakes.set(key, p);
  order.push(key);
  while (order.length > KEEP) {
    const old = order.shift();
    bakes.delete(old);
    const T = texs.get(old);
    if (T) (Object.values(T).forEach((t) => t?.dispose?.()), texs.delete(old));
  }
  p.catch(() => bakes.delete(key));
  return p;
}
/** The bake of region k at size (cached by its key: the stack, the look, the mesh, its uv). */
export function layerBake(m, k, size = bakeSize()) {
  const key = layersKey(m, k, size, world() ? 'w' : '');
  if (bakes.has(key)) return bakes.get(key);
  return remember(key, bakeInputs(m, k).then((inp) => bakeRegionAsync(m, k, { size, ...inp })));
}
const canvasTex = (rgba, size, colour) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), size, size), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
};
async function texturesOf(m, k, size) {
  const key = layersKey(m, k, size, world() ? 'w' : '');
  if (texs.has(key)) return texs.get(key);
  const B = await layerBake(m, k, size);
  if (texs.has(key)) return texs.get(key);
  const T = { size, map: canvasTex(B.color, size, true), normal: canvasTex(B.normal, size, false), packed: canvasTex(B.packed, size, false) };
  texs.set(key, T);
  return T;
}
/** Is the full bake of region k in already? */
export const fullReady = (m, k) => texs.has(layersKey(m, k, bakeSize(), world() ? 'w' : ''));
const fullT = new Map();
/**
 * The textures to draw region k with now: the full bake's if it is in, else a quick one (256) at once and the full one
 * started a moment later (the latest change wins); onFull() when it is in.
 */
export async function layerTextures(m, k, { onFull = null, wait = false } = {}) {
  const S = bakeSize();
  if (wait || fullReady(m, k)) return texturesOf(m, k, S);
  const quick = await texturesOf(m, k, QUICK);
  clearTimeout(fullT.get(k));
  fullT.set(
    k,
    setTimeout(() => {
      texturesOf(m, k, S)
        .then(() => onFull?.())
        .catch((e) => console.warn('layers: the full bake failed', e));
    }, 450),
  );
  return quick;
}
/** Every layered region's maps as PNGs (the .glb's, the exports'), by region index (null where none). */
export async function regionBakedMaps(m, size = bakeSize()) {
  if (!m.uv) return [];
  return Promise.all(m.regions.map((r, k) => (hasLayers(r) && m.reg.includes(k) ? layerBake(m, k, size).then((bake) => bakedMaps(m, k, { size, bake })) : null)));
}

/* ---------------- the looks' patterns on the stage (another WebGL context: PLAN3 GE) ---------------- */
let patCtx = null;
/** The stage's copies of the patterns' textures (render/pbr.js pbrStageContext: the editor stage's one, PLAN3 HL); null without the world's renderer. */
export async function stagePatterns() {
  if (!world()) return null;
  if (!patCtx) {
    const { pbrStageContext } = await import('../render/pbr.js');
    patCtx ??= pbrStageContext();
  }
  return patCtx;
}
/** The patterns the stage's materials asked for, read back from the world's renderer. → how many new. */
export async function fillStagePatterns() {
  if (!patCtx || !world()) return 0;
  const { pbrContextFill } = await import('../render/pbr.js');
  return pbrContextFill(patCtx, world());
}

/** By region: its separate roughness and metalness maps packed into one glTF image (G roughness, B metalness). */
export async function packedRoughMetal(m) {
  if (!m.uv || typeof createImageBitmap === 'undefined') return [];
  return Promise.all(
    m.regions.map(async (r) => {
      const R = r.maps?.rough, M = r.maps?.metal;
      if (!R?.data || !M?.data || R.packed) return null;
      const [a, b] = await Promise.all([decodeOnce(R.data, new Blob([R.data], { type: R.mime || 'image/png' })), decodeOnce(M.data, new Blob([M.data], { type: M.mime || 'image/png' }))]);
      if (!a || !b) return null;
      const w = a.w, h = a.h;
      const out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const j = (Math.min(b.h - 1, Math.floor((y * b.h) / h)) * b.w + Math.min(b.w - 1, Math.floor((x * b.w) / w))) * 4;
          out[i] = 255;
          out[i + 1] = a.data[i];
          out[i + 2] = b.data[j];
          out[i + 3] = 255;
        }
      const base = String(R.name ?? 'rough').replace(/\.[^.]+$/, '');
      return { name: `${base}_metal_packed.png`, mime: 'image/png', data: await encodePng(out, w, h), packed: true };
    }),
  );
}
/** What objects/library.js saveDesign writes into the .glb beside the mesh: the layers baked, the packed maps. */
export async function layerMaps(m) {
  const [baked, packedRM] = await Promise.all([regionBakedMaps(m), packedRoughMetal(m)]);
  return { baked, packedRM };
}
