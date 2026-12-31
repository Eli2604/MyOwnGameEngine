/**
 * Material layers (PLAN3 GE, FEAT-59): a region's look as a stack: its base (the look: render/materialLibrary.js's
 * shape of a material, its pattern, or the region's own base-colour map) and layers over it (paint, rust, dirt, moss,
 * dust, a decal, one of your own), each with a mask (painted with the Objects' brush, or procedural: the edges' wear,
 * the cavities, the height, the slope, noise; a decal projected), a blend mode and an opacity. The region's sim
 * material (what burns, breaks, conducts) is apart: a layer changes only what it shows.
 *
 * The stack is baked into the region's maps in its uv (base colour, normal, roughness + metalness packed as glTF has
 * them): pure JS, in a worker (materialLayers.worker.js) or here, in a browser and in node. The baked maps are what
 * the stage draws (objects/stage.js), what the world draws (the .glb's material: render/importedModels.js) and what
 * GLB and OBJ export (objects/glb.js); the stack itself is kept with the region (`region.layers`: its entry's part,
 * the .glb's extras, its .object.json) to edit again. Imports only ui/workers.js, which imports nothing (the worker
 * loads it without an import map).
 *
 *   LAYER_KINDS, MASK_SOURCES, BLEND_MODES   the menus' names
 *   newLayer(kind, over)                     a layer of a kind (its preset), over: what differs
 *   normalizeLayer(l) / normalizeLayers(list) cleaned (null / []: none)
 *   addStroke(layer, p, r, s)                a dab of the brush on its mask (s < 0 erases): a new layer
 *   layerGeometry(mesh)                      what the masks read of the mesh (its sharp edges, curvature, box)
 *   maskValue(layer, at, G)                  a layer's mask at a point { p, n, k (curvature) } (0..1)
 *   bakeRegion(mesh, k, { size, pattern, baseMap })  → { size, color, packed, normal, cover } (RGBA bytes,
 *                                            rows from the top: v = 1 at row 0)
 *   layersKey(mesh, k, size)                 what a bake depends on (a cache's key)
 *   encodePng(rgba, w, h)                    → a PNG's bytes (a promise: deflated where CompressionStream is)
 *   bakeRegionAsync(mesh, k, opts)          bakeRegion in the worker (here where there is none)
 *   bakedMaps(mesh, k, opts)                 → { map, normal, rough (packed) } as region maps ({ name, mime, data })
 *   splitPacked(rgba)                        → { rough, metal } grey images of the packed one (for an OBJ)
 */

import { workers } from '../ui/workers.js';

export const MAX_LAYERS = 8;
export const LAYER_KINDS = { paint: 'Paint', rust: 'Rust', dirt: 'Dirt', moss: 'Moss', dust: 'Dust', decal: 'Decal', edgeDecal: 'Edge decals', custom: 'Your own' };
export const MASK_SOURCES = { full: 'All over', paint: 'Painted only', edge: 'Edge wear', cavity: 'Cavities', height: 'Height', slope: 'Facing up', noise: 'Noise', decal: 'Decal (projected)' };
export const BLEND_MODES = { normal: 'Normal', multiply: 'Multiply', overlay: 'Overlay', screen: 'Screen', add: 'Add' };
export const DECAL_SHAPES = { disc: 'Disc', square: 'Square', ring: 'Ring', stripe: 'Stripes', image: 'An image' };

const MASK_DEFAULT = { src: 'full', amount: 1, breakup: 0, soft: 0.15, scale: 0.08, width: 0.03, lo: 0, hi: 1, invert: false, seed: 1 };
/** Each kind's preset (its colour, its variation colour, roughness, metal, relief in metres, grain, its mask). */
export const LAYER_PRESETS = {
  paint: { color: '#3a5a7a', color2: '#33516e', rough: 0.45, metal: 0, relief: 0.0004, grain: 0.15, grainScale: 0.2, blend: 'normal', opacity: 1, mask: { src: 'full' } },
  rust: { color: '#8a4422', color2: '#3e2010', rough: 0.88, metal: 0.1, relief: 0.0012, grain: 0.85, grainScale: 0.025, blend: 'normal', opacity: 1, mask: { src: 'edge', amount: 0.6, breakup: 0.45, soft: 0.12, scale: 0.05, width: 0.05 } },
  dirt: { color: '#4a3e30', color2: '#2a2218', rough: 0.95, metal: 0, relief: 0.0002, grain: 0.6, grainScale: 0.04, blend: 'multiply', opacity: 0.8, mask: { src: 'cavity', amount: 0.7, breakup: 0.35, soft: 0.3, scale: 0.12, width: 0.06 } },
  moss: { color: '#4f6e2c', color2: '#2c4618', rough: 0.95, metal: 0, relief: 0.002, grain: 0.75, grainScale: 0.015, blend: 'normal', opacity: 1, mask: { src: 'slope', amount: 0.55, breakup: 0.5, soft: 0.15, scale: 0.15, lo: 0.3, hi: 0.85 } },
  dust: { color: '#b4a68c', color2: '#9a8c72', rough: 0.97, metal: 0, relief: 0.0001, grain: 0.3, grainScale: 0.05, blend: 'normal', opacity: 0.7, mask: { src: 'slope', amount: 0.6, breakup: 0.25, soft: 0.4, scale: 0.2, lo: 0.4, hi: 0.95 } },
  decal: { color: '#e8e0cc', color2: '#d8cfba', rough: 0.5, metal: 0, relief: 0.0002, grain: 0.05, grainScale: 0.1, blend: 'normal', opacity: 1, mask: { src: 'decal', amount: 1, breakup: 0.15, soft: 0.05, scale: 0.03 }, decal: { at: [0, 0.5, 0.5], n: [0, 0, 1], size: 0.3, rot: 0, shape: 'disc' } },
  // (edge decals, FEAT-366: strips along the sharp edges, not baked: objects/edgeDecals.js; its colour a tint over the atlas)
  edgeDecal: { color: '#ffffff', color2: '#e6e6e6', rough: 0.5, metal: 0, relief: 0, grain: 0, grainScale: 0.1, blend: 'normal', opacity: 1, mask: { src: 'edge', amount: 1, breakup: 0, soft: 0.15 } },
  custom: { color: '#808080', color2: '#707070', rough: 0.6, metal: 0, relief: 0, grain: 0.2, grainScale: 0.1, blend: 'normal', opacity: 1, mask: { src: 'noise', amount: 0.5, breakup: 0, soft: 0.2, scale: 0.2 } },
};

const num = (v, lo, hi, d) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v ?? '')) ? String(v).toLowerCase() : d);
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const vec3 = (v, d) => (Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(+x)) ? v.map((x) => r4(+x)) : d);
let seq = 0;
const newId = () => `L${Date.now().toString(36).slice(-4)}${(++seq).toString(36)}`;

/** A mask cleaned. */
export function normalizeMask(m, kind = 'custom') {
  const P = { ...MASK_DEFAULT, ...(LAYER_PRESETS[kind]?.mask ?? {}) };
  const o = m && typeof m === 'object' ? m : {};
  const strokes = Array.isArray(o.strokes)
    ? o.strokes
        .filter((s) => Array.isArray(s) && s.length >= 5 && s.slice(0, 5).every((x) => Number.isFinite(+x)))
        .slice(-6000)
        .map((s) => [r4(+s[0]), r4(+s[1]), r4(+s[2]), r4(Math.max(1e-3, Math.min(5, +s[3]))), Math.round(Math.max(-1, Math.min(1, +s[4])) * 100) / 100])
    : [];
  return {
    src: MASK_SOURCES[o.src] ? o.src : P.src,
    amount: num(o.amount, 0, 1, P.amount),
    breakup: num(o.breakup, 0, 1, P.breakup),
    soft: num(o.soft, 0, 1, P.soft),
    scale: num(o.scale, 0.002, 10, P.scale),
    width: num(o.width, 0.001, 2, P.width),
    lo: num(o.lo, -1, 1, P.lo),
    hi: num(o.hi, -1, 1, P.hi),
    invert: !!(o.invert ?? P.invert),
    seed: Math.round(num(o.seed, 0, 9999, P.seed)),
    ...(strokes.length ? { strokes } : {}),
  };
}
/** A layer cleaned (null: not one). */
export function normalizeLayer(l) {
  if (!l || typeof l !== 'object') return null;
  const kind = LAYER_KINDS[l.kind] ? l.kind : 'custom';
  const P = LAYER_PRESETS[kind];
  const out = {
    id: String(l.id ?? newId()).slice(0, 24),
    name: String(l.name ?? LAYER_KINDS[kind]).trim().slice(0, 40) || LAYER_KINDS[kind],
    kind,
    on: l.on !== false,
    color: hex(l.color, P.color),
    color2: hex(l.color2, P.color2),
    rough: num(l.rough, 0, 1, P.rough),
    metal: num(l.metal, 0, 1, P.metal),
    relief: num(l.relief, 0, 0.02, P.relief),
    grain: num(l.grain, 0, 1, P.grain),
    grainScale: num(l.grainScale, 0.002, 5, P.grainScale),
    blend: BLEND_MODES[l.blend] ? l.blend : P.blend,
    opacity: num(l.opacity, 0, 1, P.opacity),
    mask: normalizeMask(l.mask, kind),
  };
  // (a coating's layer, FEAT-309: its kind, seed and the dabs' normals beside the mask's strokes; objects/coatings.js)
  if (l.coat && typeof l.coat === 'object' && (l.coat.kind === 'ivy' || l.coat.kind === 'boulders')) {
    const n = (Array.isArray(l.coat.n) ? l.coat.n : []).map((q) => vec3(q, [0, 0, 1]));
    const len = out.mask.strokes?.length ?? 0;
    out.coat = { kind: l.coat.kind, seed: Math.round(num(l.coat.seed, 1, 9999, 1)), n: n.slice(Math.max(0, n.length - len)) };
  }
  // (an edge-decal layer's rule, FEAT-366: its numbers and switches kept as they are, objects/edgeDecals.js normalizeEdgeRule reads them)
  if (kind === 'edgeDecal') out.edge = plainRule(l.edge);
  if (out.mask.src === 'decal' || kind === 'decal') {
    const d = l.decal && typeof l.decal === 'object' ? l.decal : {};
    const D = P.decal ?? LAYER_PRESETS.decal.decal;
    const n = vec3(d.n, D.n);
    const nl = Math.hypot(...n) || 1;
    out.decal = {
      at: vec3(d.at, D.at),
      n: n.map((x) => r4(x / nl)),
      size: num(d.size, 0.005, 20, D.size),
      rot: num(d.rot, -360, 360, D.rot),
      shape: DECAL_SHAPES[d.shape] ? d.shape : D.shape,
      // (an image's as a data URL: kept in JSON as it is, in the entry, the .glb's extras, the .object.json)
      ...(typeof d.image?.url === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(d.image.url) && d.image.url.length < 4e6 ? { image: { name: String(d.image.name ?? 'decal.png').slice(0, 80), url: d.image.url } } : {}),
    };
  }
  return out;
}
/** An edge-decal layer's rule as plain data: its numbers (finite) and switches, its mix's numbers. */
function plainRule(e) {
  const o = {};
  if (!e || typeof e !== 'object') return o;
  for (const [k, v] of Object.entries(e)) {
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) o[k] = v;
    else if (k === 'mix' && v && typeof v === 'object') o.mix = Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'number' && Number.isFinite(x)));
  }
  return o;
}
/** Is it a layer baked into the region's maps? (an edge-decal layer is drawn as strips: objects/edgeDecals.js) */
export const bakedLayer = (l) => !!l && l.kind !== 'edgeDecal';
export function normalizeLayers(list) {
  return (Array.isArray(list) ? list : []).map(normalizeLayer).filter(Boolean).slice(0, MAX_LAYERS);
}
/** A layer of a kind, its preset with what differs (over). */
export function newLayer(kind = 'paint', over = {}) {
  const P = LAYER_PRESETS[kind] ?? LAYER_PRESETS.custom;
  // (a colour given without its second: the grain's a shade of it, not the preset's)
  if (over.color && !over.color2 && /^#[0-9a-f]{6}$/i.test(over.color)) {
    const v = parseInt(over.color.slice(1), 16);
    over = { ...over, color2: `#${[16, 8, 0].map((s) => Math.round(((v >> s) & 255) * 0.78).toString(16).padStart(2, '0')).join('')}` };
  }
  return normalizeLayer({ ...P, ...over, kind, id: over.id ?? newId(), mask: { ...P.mask, ...(over.mask ?? {}) }, ...(P.decal || over.decal ? { decal: { ...(P.decal ?? {}), ...(over.decal ?? {}) } } : {}) });
}
/** A layer kept in JSON (plain: a decal's image a data URL). */
export const layersJSON = (list) => normalizeLayers(list).map((l) => ({ ...l, mask: { ...l.mask, ...(l.mask.strokes ? { strokes: l.mask.strokes.map((s) => s.slice()) } : {}) } }));
/** A copy of a stack (the undo keeps one per step). */
export const cloneLayers = (list) => (Array.isArray(list) ? list.map((l) => ({ ...l, mask: { ...l.mask, ...(l.mask?.strokes ? { strokes: l.mask.strokes.slice() } : {}) }, ...(l.decal ? { decal: { ...l.decal } } : {}), ...(l.edge ? { edge: { ...l.edge } } : {}) })) : list);

/**
 * A dab of the brush on a layer's mask (painted: s > 0 adds, s < 0 erases), its middle p (the object's metres),
 * radius r. A dab over an earlier one of the same sign and size is merged into it. → the layer, a new one.
 */
export function addStroke(layer, p, r, s = 1) {
  const L = normalizeLayer(layer);
  const S = (L.mask.strokes ?? []).slice();
  const last = S[S.length - 1];
  if (last && Math.sign(last[4]) === Math.sign(s) && Math.abs(last[3] - r) < r * 0.05 && Math.hypot(last[0] - p[0], last[1] - p[1], last[2] - p[2]) < r * 0.1) last[4] = Math.max(-1, Math.min(1, Math.round((last[4] + s * 0.25) * 100) / 100));
  else S.push([r4(p[0]), r4(p[1]), r4(p[2]), r4(r), Math.round(Math.max(-1, Math.min(1, s)) * 100) / 100]);
  if (S.length > 6000) S.splice(0, S.length - 6000);
  return { ...L, mask: { ...L.mask, strokes: S } };
}

/* ---------------- noise (value noise in 3D, its fBm) ---------------- */
function hash3(x, y, z, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + Math.imul(s, 144665)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h & 0xffffff) / 0xffffff;
}
export function vnoise(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash3(xi, yi, zi, s), b = hash3(xi + 1, yi, zi, s), c = hash3(xi, yi + 1, zi, s), d = hash3(xi + 1, yi + 1, zi, s);
  const e = hash3(xi, yi, zi + 1, s), f = hash3(xi + 1, yi, zi + 1, s), g = hash3(xi, yi + 1, zi + 1, s), h = hash3(xi + 1, yi + 1, zi + 1, s);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx, ef = e + (f - e) * fx, gh = g + (h - g) * fx;
  const lo = ab + (cd - ab) * fy, hi = ef + (gh - ef) * fy;
  return lo + (hi - lo) * fz;
}
/** fBm of the value noise (0..1, about 0.5), oct octaves. */
export function fbm(x, y, z, s = 0, oct = 4) {
  let v = 0, a = 0.5, t = 0;
  for (let o = 0; o < oct; o++) {
    v += vnoise(x, y, z, s + o * 31) * a;
    t += a;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 3.7;
    z = z * 2.03 + 9.2;
    a *= 0.5;
  }
  return v / t;
}
const smooth = (e0, e1, x) => {
  if (e1 === e0) return x < e0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/* ---------------- what the masks read of the mesh ---------------- */
const geomCache = new WeakMap();
const CREASE = Math.cos((40 * Math.PI) / 180);
/**
 * The mesh's places (vertices at one point as one), each triangle corner's normal (smoothed over the faces of its
 * smoothing group: those turning less than 40° from it), each corner's curvature (1/m: + convex, − concave, over
 * that group), its sharp edges (convex and concave, a weight by how sharp) in a grid, its box.
 */
export function layerGeometry(m) {
  const hit = geomCache.get(m.pos);
  if (hit && hit.idx === m.idx) return hit.G;
  const n = m.pos.length / 3, nt = m.idx.length / 3;
  const P = m.pos;
  // places by position
  const key = new Map();
  const place = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    const q = key.get(k);
    if (q === undefined) key.set(k, (place[i] = i));
    else place[i] = q;
  }
  const fn = new Float32Array(nt * 3), fc = new Float32Array(nt * 3), fa = new Float32Array(nt);
  const facesOf = new Map();
  for (let t = 0; t < nt; t++) {
    const a = m.idx[t * 3] * 3, b = m.idx[t * 3 + 1] * 3, c = m.idx[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z);
    fa[t] = l / 2;
    if (l > 0) (x /= l), (y /= l), (z /= l);
    fn.set([x, y, z], t * 3);
    fc.set([(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3], t * 3);
    for (let j = 0; j < 3; j++) {
      const p = place[m.idx[t * 3 + j]];
      const L = facesOf.get(p);
      L ? L.push(t) : facesOf.set(p, [t]);
    }
  }
  // each corner's normal and curvature, over its smoothing group
  const cn = new Float32Array(nt * 9), ck = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    for (let j = 0; j < 3; j++) {
      const v = m.idx[t * 3 + j];
      const pv = place[v];
      let x = 0, y = 0, z = 0;
      const group = [];
      for (const f of facesOf.get(pv)) {
        const d = fn[f * 3] * fn[t * 3] + fn[f * 3 + 1] * fn[t * 3 + 1] + fn[f * 3 + 2] * fn[t * 3 + 2];
        if (d < CREASE) continue;
        group.push(f);
        x += fn[f * 3] * fa[f];
        y += fn[f * 3 + 1] * fa[f];
        z += fn[f * 3 + 2] * fa[f];
      }
      const l = Math.hypot(x, y, z) || 1;
      (x /= l), (y /= l), (z /= l);
      cn.set([x, y, z], t * 9 + j * 3);
      // curvature: the neighbours of its group, how far they fall below its tangent plane
      let s = 0, w = 0;
      for (const f of group)
        for (let q = 0; q < 3; q++) {
          const u = m.idx[f * 3 + q];
          if (place[u] === pv) continue;
          const dx = P[v * 3] - P[u * 3], dy = P[v * 3 + 1] - P[u * 3 + 1], dz = P[v * 3 + 2] - P[u * 3 + 2];
          s += 2 * (x * dx + y * dy + z * dz);
          w += dx * dx + dy * dy + dz * dz;
        }
      ck[t * 3 + j] = w > 0 ? s / w : 0;
    }
  }
  // sharp edges: two faces turning more than 25° from each other at an edge of places
  const edges = new Map();
  for (let t = 0; t < nt; t++)
    for (let j = 0; j < 3; j++) {
      const a = place[m.idx[t * 3 + j]], b = place[m.idx[t * 3 + ((j + 1) % 3)]];
      if (a === b) continue;
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      const L = edges.get(k);
      L ? L.push(t) : edges.set(k, [t]);
    }
  const convex = [], concave = [];
  const cosSharp = Math.cos((25 * Math.PI) / 180);
  for (const [k, F] of edges) {
    if (F.length !== 2) continue;
    const [f, g] = F;
    const d = fn[f * 3] * fn[g * 3] + fn[f * 3 + 1] * fn[g * 3 + 1] + fn[f * 3 + 2] * fn[g * 3 + 2];
    if (d > cosSharp) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, d)));
    const w = smooth((25 * Math.PI) / 180, (70 * Math.PI) / 180, ang);
    const side = fn[f * 3] * (fc[g * 3] - fc[f * 3]) + fn[f * 3 + 1] * (fc[g * 3 + 1] - fc[f * 3 + 1]) + fn[f * 3 + 2] * (fc[g * 3 + 2] - fc[f * 3 + 2]);
    const [a, b] = k.split(',').map(Number);
    const seg = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2], w];
    (side < 0 ? convex : concave).push(seg);
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], P[i + k])), (mx[k] = Math.max(mx[k], P[i + k]));
  const G = { fn, cn, ck, fa, convex, concave, min: mn, max: mx, place };
  geomCache.set(m.pos, { idx: m.idx, G });
  return G;
}

/** Segments in a grid of cells of size h: the ones near a point found fast. */
function segGrid(segs, h) {
  const cells = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  segs.forEach((s, i) => {
    const lo = [Math.min(s[0], s[3]) - h, Math.min(s[1], s[4]) - h, Math.min(s[2], s[5]) - h];
    const hi = [Math.max(s[0], s[3]) + h, Math.max(s[1], s[4]) + h, Math.max(s[2], s[5]) + h];
    const a = lo.map((v) => Math.floor(v / h)), b = hi.map((v) => Math.floor(v / h));
    // (a very long edge over many cells: capped, it is found from its ends' cells and the ones along it)
    const nC = (b[0] - a[0] + 1) * (b[1] - a[1] + 1) * (b[2] - a[2] + 1);
    if (nC > 20000) {
      const steps = Math.ceil(Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]) / h) + 1;
      for (let q = 0; q <= steps; q++) {
        const t = q / steps;
        const c = [s[0] + (s[3] - s[0]) * t, s[1] + (s[4] - s[1]) * t, s[2] + (s[5] - s[2]) * t].map((v) => Math.floor(v / h));
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
          const k = key(c[0] + dx, c[1] + dy, c[2] + dz);
          const L = cells.get(k);
          if (!L) cells.set(k, [i]);
          else if (L[L.length - 1] !== i) L.push(i);
        }
      }
      return;
    }
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) {
      const k = key(x, y, z);
      const L = cells.get(k);
      L ? L.push(i) : cells.set(k, [i]);
    }
  });
  return {
    /** The nearest weighted closeness (1 at the edge, 0 at width) of the segments to p. */
    near(px, py, pz, width) {
      const L = cells.get(key(Math.floor(px / h), Math.floor(py / h), Math.floor(pz / h)));
      if (!L) return 0;
      let best = 0;
      for (const i of L) {
        const s = segs[i];
        const dx = s[3] - s[0], dy = s[4] - s[1], dz = s[5] - s[2];
        const ll = dx * dx + dy * dy + dz * dz || 1e-12;
        let t = ((px - s[0]) * dx + (py - s[1]) * dy + (pz - s[2]) * dz) / ll;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(px - s[0] - dx * t, py - s[1] - dy * t, pz - s[2] - dz * t);
        if (d >= width) continue;
        const v = (1 - smooth(0, width, d)) * s[6];
        if (v > best) best = v;
      }
      return best;
    },
  };
}
/** The painted dabs in a grid (their sum at a point: + paint, − erase). normals: a coating's dabs' normals (FEAT-326: a dab paints only the side it was put on, not through a thin wall). */
function strokeGrid(strokes, normals = null) {
  if (!strokes?.length) return null;
  const h = Math.max(0.005, Math.max(...strokes.map((s) => s[3])));
  const cells = new Map();
  strokes.forEach((s, i) => {
    const k = `${Math.floor(s[0] / h)},${Math.floor(s[1] / h)},${Math.floor(s[2] / h)}`;
    const L = cells.get(k);
    L ? L.push(i) : cells.set(k, [i]);
  });
  return {
    at(px, py, pz, nx = 0, ny = 0, nz = 0) {
      const cx = Math.floor(px / h), cy = Math.floor(py / h), cz = Math.floor(pz / h);
      let add = 0, cut = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const L = cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
        if (!L) continue;
        for (const i of L) {
          const s = strokes[i];
          const d2 = ((px - s[0]) ** 2 + (py - s[1]) ** 2 + (pz - s[2]) ** 2) / (s[3] * s[3]);
          if (d2 >= 1) continue;
          const q = normals?.[i];
          if (q && q[0] * nx + q[1] * ny + q[2] * nz < 0) continue;
          const f = (1 - d2) * (1 - d2);
          if (s[4] > 0) add += f * s[4];
          else cut -= f * s[4];
        }
      }
      return [add, cut];
    },
  };
}

/** A layer's mask readers made once per bake (its grids). */
function maskReader(L, G) {
  const M = L.mask;
  const w = M.width;
  const conv = M.src === 'edge' ? segGrid(G.convex, Math.max(w, 1e-3)) : null;
  const conc = M.src === 'cavity' ? segGrid(G.concave, Math.max(w, 1e-3)) : null;
  const strokes = strokeGrid(M.strokes, L.coat?.n ?? null);
  const ys = G.max[1] - G.min[1] || 1;
  // a decal's frame
  let dec = null;
  if (M.src === 'decal' && L.decal) {
    const n = L.decal.n;
    const up = Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    let t = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
    const tl = Math.hypot(...t) || 1;
    t = t.map((x) => x / tl);
    let b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    const a = (L.decal.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const t2 = t.map((x, k) => x * ca + b[k] * sa), b2 = b.map((x, k) => b[k] * ca - t[k] * sa);
    dec = { n, t: t2, b: b2, at: L.decal.at, size: L.decal.size, shape: L.decal.shape };
  }
  const shape = (raw, px, py, pz) => {
    // (the breakup only where the mask has something to break: none out on a face's middle, a decal's outside)
    const v = M.breakup > 0 && raw > 0 ? raw + (fbm(px / M.scale, py / M.scale, pz / M.scale, M.seed * 7 + 1, 4) - 0.5) * 2 * M.breakup * smooth(0, 0.25, raw) : raw;
    // (nothing where there is nothing, however much is asked for)
    if (v <= 0) return 0;
    const thr = 1 - M.amount;
    return smooth(thr - M.soft * 0.5, thr + M.soft * 0.5 + 1e-4, v);
  };
  return {
    /** The mask at p (normal n, curvature k); decalUv out: the decal's [u, v] (0..1) where it is. */
    at(px, py, pz, nx, ny, nz, k, out = null) {
      let raw = 0;
      switch (M.src) {
        case 'full':
          raw = 1;
          break;
        case 'paint':
          raw = -1;
          break;
        case 'edge':
          raw = Math.max(conv.near(px, py, pz, w), smooth(0.08, 0.6, k * w)) * (0.45 + vnoise(px / (M.scale * 8), py / (M.scale * 8), pz / (M.scale * 8), M.seed + 3) * 1.1);
          break;
        case 'cavity':
          raw = Math.max(conc.near(px, py, pz, w), smooth(0.08, 0.6, -k * w)) * (0.45 + vnoise(px / (M.scale * 8), py / (M.scale * 8), pz / (M.scale * 8), M.seed + 3) * 1.1);
          break;
        case 'height':
          raw = smooth(Math.min(M.lo, M.hi), Math.max(M.lo, M.hi) + 1e-4, (py - G.min[1]) / ys);
          break;
        case 'slope':
          raw = smooth(Math.min(M.lo, M.hi), Math.max(M.lo, M.hi) + 1e-4, ny);
          break;
        case 'noise':
          raw = fbm(px / M.scale, py / M.scale, pz / M.scale, M.seed * 13 + 5, 4) * 1.6 - 0.3;
          break;
        case 'decal': {
          raw = 0;
          if (!dec) break;
          const dx = px - dec.at[0], dy = py - dec.at[1], dz = pz - dec.at[2];
          const s = dec.size;
          const u = (dx * dec.t[0] + dy * dec.t[1] + dz * dec.t[2]) / s, v = (dx * dec.b[0] + dy * dec.b[1] + dz * dec.b[2]) / s;
          const d = dx * dec.n[0] + dy * dec.n[1] + dz * dec.n[2];
          const facing = nx * dec.n[0] + ny * dec.n[1] + nz * dec.n[2];
          if (Math.abs(u) > 0.5 || Math.abs(v) > 0.5 || Math.abs(d) > s * 0.5 || facing < 0.15) break;
          const e = 0.02;
          const r = Math.hypot(u, v);
          if (dec.shape === 'disc') raw = smooth(0.5, 0.5 - e, r);
          else if (dec.shape === 'ring') raw = smooth(0.5, 0.5 - e, r) * smooth(0.32, 0.32 + e, r);
          else if (dec.shape === 'stripe') raw = smooth(0.5 - e, 0.5 + e, Math.abs((((u + 0.5) * 3) % 1) - 0.5) * 2);
          else raw = 1;
          if (out) (out[0] = u + 0.5), (out[1] = v + 0.5);
          raw *= smooth(0.15, 0.35, facing);
        }
      }
      let m = raw < 0 ? 0 : shape(raw, px, py, pz);
      if (M.invert && M.src !== 'paint') m = 1 - m;
      if (strokes) {
        const [add, cut] = strokes.at(px, py, pz, nx, ny, nz);
        if (add > 0) m = Math.max(m, shape(Math.min(1.2, add), px, py, pz) * Math.min(1, add * 4));
        if (cut > 0) m *= 1 - shape(Math.min(1.2, cut), px, py, pz) * Math.min(1, cut * 4);
      }
      return m;
    },
  };
}
/** A layer's mask at a point: at { p, n, k (curvature, 1/m) }. */
export function maskValue(layer, at, G) {
  const L = normalizeLayer(layer);
  const R = maskReader(L, G);
  const n = at.n ?? [0, 1, 0];
  return R.at(at.p[0], at.p[1], at.p[2], n[0], n[1], n[2], at.k ?? 0);
}

/* ---------------- the bake ---------------- */
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb8 = (c) => {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055;
  return v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
};
const hexLin = (h) => {
  const v = parseInt(String(h).replace('#', ''), 16) || 0;
  return [lin(((v >> 16) & 255) / 255), lin(((v >> 8) & 255) / 255), lin((v & 255) / 255)];
};
const LIN = Array.from({ length: 256 }, (_, i) => lin(i / 255));

/**
 * A region's stack baked in its uv: size² texels (rows from the top: v = 1 at row 0).
 *   base      { color (hex), rough, metal } (the look's; default the region's colour)
 *   pattern   a procedural pattern's texture on the CPU (render/pbr.js pbrLayerPixels): { size, A (RGBA bytes: linear
 *             albedo + height), tile (m a tile), relief (m), tint ([r, g, b] linear), rough (×), metal (-1: its own) }
 *   baseMap   the region's own base colour { w, h, data (RGBA sRGB, rows from the top), repeat, offset, tint (hex) }
 *   images    a decal layer's image decoded, by the layer's id: { w, h, data (RGBA, rows from the top) }
 * → { size, color (sRGB RGBA), packed (glTF's: G roughness, B metalness), normal (tangent space by uv), cover (0/1) }
 */
export function bakeRegion(mesh, k, { size = 512, base = null, pattern = null, baseMap = null, layers = null, images = null } = {}) {
  const m = mesh;
  if (!m.uv) throw new Error('bakeRegion: the mesh has no uv (unwrap it first)');
  const r = m.regions[k] ?? {};
  const look = r.look ?? null;
  const B = base ?? { color: look?.color ?? r.color ?? '#9a9a9a', rough: look?.rough ?? 0.6, metal: look?.metal ?? 0 };
  const L = normalizeLayers(layers ?? r.layers).filter((l) => l.on && l.opacity > 0 && bakedLayer(l));
  const G = layerGeometry(m);
  const W = size, H = size, N = W * H;
  const col = new Float32Array(N * 3), rough = new Float32Array(N), metal = new Float32Array(N), hgt = new Float32Array(N), mpp = new Float32Array(N);
  const cover = new Uint8Array(N);
  const bc = hexLin(B.color);
  const readers = L.map((l) => ({ l, R: maskReader(l, G), c1: hexLin(l.color), c2: hexLin(l.color2) }));
  const tint = baseMap?.tint ? hexLin(baseMap.tint) : [1, 1, 1];
  const rep = baseMap?.repeat ?? [1, 1], off = baseMap?.offset ?? [0, 0];
  const P = m.pos, U = m.uv;
  const dUv = [0, 0];
  // the pattern's texture, triplanar in the object's metres (its tile)
  const pat = pattern?.A ? pattern : null;
  const patSample = (out, x, y, z, nx, ny, nz) => {
    const s = pat.size, A = pat.A, T = pat.tile;
    let wx = Math.abs(nx) ** 4, wy = Math.abs(ny) ** 4, wz = Math.abs(nz) ** 4;
    const ws = wx + wy + wz || 1;
    (wx /= ws), (wy /= ws), (wz /= ws);
    out[0] = out[1] = out[2] = out[3] = 0;
    const tap = (u, v, w) => {
      if (w < 0.01) return;
      const fu = (u / T) * s, fv = (v / T) * s;
      const x0 = Math.floor(fu), y0 = Math.floor(fv);
      const ax = fu - x0, ay = fv - y0;
      const X0 = ((x0 % s) + s) % s, Y0 = ((y0 % s) + s) % s, X1 = (X0 + 1) % s, Y1 = (Y0 + 1) % s;
      for (let c = 0; c < 4; c++) {
        // (the albedo is kept linear in the bytes, as render/pbr.js bakes it)
        const g = (yy, xx) => A[(yy * s + xx) * 4 + c] / 255;
        const v00 = g(Y0, X0), v10 = g(Y0, X1), v01 = g(Y1, X0), v11 = g(Y1, X1);
        out[c] += w * (v00 + (v10 - v00) * ax + (v01 - v00) * ay + (v00 - v10 - v01 + v11) * ax * ay);
      }
    };
    tap(z, y, wx);
    tap(x, z, wy);
    tap(x, y, wz);
  };
  const ps = [0, 0, 0, 0];
  const nt = m.idx.length / 3;
  for (let t = 0; t < nt; t++) {
    if (m.reg[t] !== k) continue;
    const ia = m.idx[t * 3], ib = m.idx[t * 3 + 1], ic = m.idx[t * 3 + 2];
    const ax = U[ia * 2] * W, ay = (1 - U[ia * 2 + 1]) * H, bx = U[ib * 2] * W, by = (1 - U[ib * 2 + 1]) * H, cx = U[ic * 2] * W, cy = (1 - U[ic * 2 + 1]) * H;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const tm = Math.sqrt(G.fa[t] / (Math.abs(area) / 2)); // (metres a texel)
    // (a texel's middle within half a texel of the triangle counts: no cracks at its edges)
    const ex = 0.5 / Math.max(1e-6, Math.hypot(bx - ax, by - ay), Math.hypot(cx - bx, cy - by), Math.hypot(ax - cx, ay - cy));
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx) + 0.5));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy) + 0.5));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        let w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        let w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        let w2 = 1 - w0 - w1;
        if (w0 < -ex * 2 || w1 < -ex * 2 || w2 < -ex * 2) continue;
        const i = y * W + x;
        // (a texel inside one triangle is not taken by its neighbour's border)
        const inside = w0 >= 0 && w1 >= 0 && w2 >= 0;
        if (cover[i] === 2 || (cover[i] === 1 && !inside)) continue;
        if (!inside) {
          w0 = Math.max(0, w0);
          w1 = Math.max(0, w1);
          w2 = Math.max(0, w2);
          const s = w0 + w1 + w2;
          (w0 /= s), (w1 /= s), (w2 /= s);
        }
        cover[i] = inside ? 2 : 1;
        const X = P[ia * 3] * w0 + P[ib * 3] * w1 + P[ic * 3] * w2;
        const Y = P[ia * 3 + 1] * w0 + P[ib * 3 + 1] * w1 + P[ic * 3 + 1] * w2;
        const Z = P[ia * 3 + 2] * w0 + P[ib * 3 + 2] * w1 + P[ic * 3 + 2] * w2;
        let nx = G.cn[t * 9] * w0 + G.cn[t * 9 + 3] * w1 + G.cn[t * 9 + 6] * w2;
        let ny = G.cn[t * 9 + 1] * w0 + G.cn[t * 9 + 4] * w1 + G.cn[t * 9 + 7] * w2;
        let nz = G.cn[t * 9 + 2] * w0 + G.cn[t * 9 + 5] * w1 + G.cn[t * 9 + 8] * w2;
        const nl = Math.hypot(nx, ny, nz) || 1;
        (nx /= nl), (ny /= nl), (nz /= nl);
        const kc = G.ck[t * 3] * w0 + G.ck[t * 3 + 1] * w1 + G.ck[t * 3 + 2] * w2;
        // the base
        let cr = bc[0], cg = bc[1], cb = bc[2], ro = B.rough, me = B.metal, h = 0;
        if (baseMap?.data) {
          const u = U[ia * 2] * w0 + U[ib * 2] * w1 + U[ic * 2] * w2, v = U[ia * 2 + 1] * w0 + U[ib * 2 + 1] * w1 + U[ic * 2 + 1] * w2;
          const fu = u * rep[0] + off[0], fv = v * rep[1] + off[1];
          const sx = Math.min(baseMap.w - 1, Math.floor((fu - Math.floor(fu)) * baseMap.w)), sy = Math.min(baseMap.h - 1, Math.floor((1 - (fv - Math.floor(fv))) * baseMap.h));
          const q = (sy * baseMap.w + sx) * 4;
          cr = LIN[baseMap.data[q]] * tint[0];
          cg = LIN[baseMap.data[q + 1]] * tint[1];
          cb = LIN[baseMap.data[q + 2]] * tint[2];
        } else if (pat) {
          patSample(ps, X, Y, Z, nx, ny, nz);
          cr = ps[0] * pat.tint[0];
          cg = ps[1] * pat.tint[1];
          cb = ps[2] * pat.tint[2];
          h = (ps[3] - 0.5) * pat.relief;
          ro = Math.min(1, B.rough * (0.75 + ps[3] * 0.5));
        } else {
          // (a plain look: a little wandering over its surface, as render/materials.js's)
          const vr = 0.94 + fbm(X * 3, Y * 3, Z * 3, 77, 3) * 0.12;
          (cr *= vr), (cg *= vr), (cb *= vr);
        }
        // the layers, bottom up
        for (const q of readers) {
          const l = q.l;
          let a = q.R.at(X, Y, Z, nx, ny, nz, kc, dUv) * l.opacity;
          if (a <= 0.001) continue;
          const gr = l.grain > 0 ? fbm(X / l.grainScale, Y / l.grainScale, Z / l.grainScale, 211 + l.mask.seed, 3) : 0.5;
          const gk = Math.max(0, Math.min(1, 0.5 + (gr - 0.5) * 2.2 * l.grain));
          let lr = q.c1[0] + (q.c2[0] - q.c1[0]) * gk, lg = q.c1[1] + (q.c2[1] - q.c1[1]) * gk, lb = q.c1[2] + (q.c2[2] - q.c1[2]) * gk;
          if (l.decal?.shape === 'image' && images?.[l.id]) {
            const I = images[l.id];
            const sx = Math.min(I.w - 1, Math.max(0, Math.floor(dUv[0] * I.w))), sy = Math.min(I.h - 1, Math.max(0, Math.floor((1 - dUv[1]) * I.h)));
            const o = (sy * I.w + sx) * 4;
            (lr = LIN[I.data[o]]), (lg = LIN[I.data[o + 1]]), (lb = LIN[I.data[o + 2]]);
            a *= I.data[o + 3] / 255;
          }
          switch (l.blend) {
            case 'multiply':
              (lr *= cr), (lg *= cg), (lb *= cb);
              break;
            case 'screen':
              (lr = 1 - (1 - cr) * (1 - lr)), (lg = 1 - (1 - cg) * (1 - lg)), (lb = 1 - (1 - cb) * (1 - lb));
              break;
            case 'overlay': {
              const ov = (b, s) => (b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s));
              (lr = ov(cr, lr)), (lg = ov(cg, lg)), (lb = ov(cb, lb));
              break;
            }
            case 'add':
              (lr += cr), (lg += cg), (lb += cb);
              break;
          }
          cr += (lr - cr) * a;
          cg += (lg - cg) * a;
          cb += (lb - cb) * a;
          const lro = Math.min(1, Math.max(0.02, l.rough + (gk - 0.5) * 0.2 * l.grain));
          ro += (lro - ro) * a;
          me += (l.metal - me) * a;
          // (a layer's thickness: paint stands proud where it is, rust and moss bumpy by their grain)
          h += l.relief * a * (l.kind === 'paint' || l.kind === 'decal' ? 1 : 0.3 + gk * 1.4);
        }
        col[i * 3] = cr;
        col[i * 3 + 1] = cg;
        col[i * 3 + 2] = cb;
        rough[i] = ro;
        metal[i] = me;
        hgt[i] = h;
        mpp[i] = tm;
      }
  }
  // the height and the texel size spread past the islands' rims (the slopes at their edges read their own)
  const cov = Uint8Array.from(cover, (c) => (c ? 1 : 0));
  dilate(W, H, cov.slice(), [hgt, mpp], 3);
  // the normal from the height: tangent space by the uv (u right, v up the image)
  const nrm = new Uint8ClampedArray(N * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const s = mpp[i] || 1;
      const xl = x > 0 ? i - 1 : i, xr = x < W - 1 ? i + 1 : i, yu = y > 0 ? i - W : i, yd = y < H - 1 ? i + W : i;
      const dhu = (hgt[xr] - hgt[xl]) / ((xr - xl) * s || 1);
      const dhv = (hgt[yu] - hgt[yd]) / (((yd - yu) / W) * s || 1);
      let nx = -dhu, ny = -dhv, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nrm[i * 4] = Math.round(((nx / l) * 0.5 + 0.5) * 255);
      nrm[i * 4 + 1] = Math.round(((ny / l) * 0.5 + 0.5) * 255);
      nrm[i * 4 + 2] = Math.round(((nz / l) * 0.5 + 0.5) * 255);
      nrm[i * 4 + 3] = 255;
    }
  const color = new Uint8ClampedArray(N * 4), packed = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) {
    color[i * 4] = srgb8(col[i * 3]);
    color[i * 4 + 1] = srgb8(col[i * 3 + 1]);
    color[i * 4 + 2] = srgb8(col[i * 3 + 2]);
    color[i * 4 + 3] = 255;
    packed[i * 4] = 255;
    packed[i * 4 + 1] = Math.round(Math.max(0.02, Math.min(1, rough[i])) * 255);
    packed[i * 4 + 2] = Math.round(Math.max(0, Math.min(1, metal[i])) * 255);
    packed[i * 4 + 3] = 255;
  }
  // (the rims spread a few texels: the mip levels and the filter read the island's own colour)
  const pad = Math.max(2, Math.round(size / 128));
  dilateBytes(W, H, cov, [color, packed, nrm], pad);
  return { size, color, packed, normal: nrm, cover: cov };
}

/** Float channels spread from covered texels into their uncovered neighbours, passes times (cov updated). */
function dilate(W, H, cov, chans, passes) {
  for (let p = 0; p < passes; p++) {
    const add = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (cov[i]) continue;
        let n = 0;
        const s = chans.map(() => 0);
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
          if (j < 0 || !cov[j]) continue;
          n++;
          chans.forEach((c, k) => (s[k] += c[j]));
        }
        if (n) add.push([i, s.map((v) => v / n)]);
      }
    for (const [i, s] of add) {
      cov[i] = 1;
      chans.forEach((c, k) => (c[i] = s[k]));
    }
  }
}
/** RGBA byte images spread the same way (cov: the texels covered; not changed). */
function dilateBytes(W, H, cov0, imgs, passes) {
  const cov = cov0.slice();
  for (let p = 0; p < passes; p++) {
    const add = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (cov[i]) continue;
        let j = -1;
        if (x > 0 && cov[i - 1]) j = i - 1;
        else if (x < W - 1 && cov[i + 1]) j = i + 1;
        else if (y > 0 && cov[i - W]) j = i - W;
        else if (y < H - 1 && cov[i + W]) j = i + W;
        if (j >= 0) add.push(i, j);
      }
    if (!add.length) break;
    for (let q = 0; q < add.length; q += 2) {
      const i = add[q], j = add[q + 1];
      cov[i] = 1;
      for (const im of imgs) for (let c = 0; c < 4; c++) im[i * 4 + c] = im[j * 4 + c];
    }
  }
}

/* ---------------- what a bake depends on ---------------- */
const fnvBytes = (h, b) => {
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619);
  return h;
};
const fnvStr = (h, s) => {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h;
};
/** A region's bake key: its stack, its look and maps, the mesh's shape and uv. */
export function layersKey(m, k, size = 512, extra = '') {
  const r = m.regions[k] ?? {};
  let h = 2166136261;
  h = fnvStr(h, JSON.stringify([normalizeLayers(r.layers).filter(bakedLayer).map(({ decal, ...l }) => [l, decal ? { ...decal, image: decal.image ? decal.image.url.length : null } : null]), r.look ?? null, r.color, r.tex ?? null, r.map ? [r.map.name, r.map.data?.length] : null, size, extra]));
  const u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  h = fnvBytes(h, u8(m.pos));
  h = fnvBytes(h, u8(m.idx));
  if (m.uv) h = fnvBytes(h, u8(m.uv));
  h = fnvBytes(h, u8(m.reg));
  return (h >>> 0).toString(36);
}
/** Does a region have layers to bake (on, over something)? */
export const hasLayers = (r) => Array.isArray(r?.layers) && r.layers.some((l) => l && l.on !== false && bakedLayer(l));

/* ---------------- PNG ---------------- */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
/** zlib of bytes without compression (stored blocks): where there is no CompressionStream. */
function zlibStored(raw) {
  const blocks = Math.ceil(raw.length / 65535) || 1;
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let o = 2;
  for (let b = 0; b < blocks; b++) {
    const s = b * 65535, len = Math.min(65535, raw.length - s);
    out[o++] = b === blocks - 1 ? 1 : 0;
    out[o++] = len & 255;
    out[o++] = len >> 8;
    out[o++] = ~len & 255;
    out[o++] = (~len >> 8) & 255;
    out.set(raw.subarray(s, s + len), o);
    o += len;
  }
  let a = 1, d = 0;
  for (let i = 0; i < raw.length; i++) (a = (a + raw[i]) % 65521), (d = (d + a) % 65521);
  new DataView(out.buffer).setUint32(o, ((d << 16) | a) >>> 0);
  return out;
}
async function zlib(raw) {
  if (typeof CompressionStream === 'undefined') return zlibStored(raw);
  try {
    const cs = new CompressionStream('deflate');
    const w = cs.writable.getWriter();
    w.write(raw);
    w.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  } catch {
    return zlibStored(raw);
  }
}
/** An RGBA image (rows from the top) as PNG bytes (RGB where it is opaque). */
export async function encodePng(rgba, w, h, { alpha = false } = {}) {
  const ch = alpha ? 4 : 3;
  const raw = new Uint8Array(h * (1 + w * ch));
  for (let y = 0; y < h; y++) {
    const o = y * (1 + w * ch);
    raw[o] = 2; // (the Up filter: smaller where rows repeat)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < ch; c++) {
        const v = rgba[(y * w + x) * 4 + c];
        const up = y ? rgba[((y - 1) * w + x) * 4 + c] : 0;
        raw[o + 1 + x * ch + c] = (v - up) & 255;
      }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', await zlib(raw)), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) (out.set(p, o), (o += p.length));
  return out;
}
/** A PNG's size ({ w, h }) from its header (null: not a PNG). */
export function pngSize(b) {
  if (!b || b.length < 24 || b[0] !== 137 || b[1] !== 80) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { w: dv.getUint32(16), h: dv.getUint32(20) };
}
/** The packed roughness + metalness image as two grey ones (an OBJ's map_Pr, map_Pm). */
export function splitPacked(rgba) {
  const n = rgba.length / 4;
  const rough = new Uint8ClampedArray(n * 4), metal = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    rough[i * 4] = rough[i * 4 + 1] = rough[i * 4 + 2] = rgba[i * 4 + 1];
    metal[i * 4] = metal[i * 4 + 1] = metal[i * 4 + 2] = rgba[i * 4 + 2];
    rough[i * 4 + 3] = metal[i * 4 + 3] = 255;
  }
  return { rough, metal };
}
const slug = (s) => String(s ?? 'region').replace(/[^\w.-]+/g, '_') || 'region';
/**
 * A region's stack baked as its maps ({ name, mime, data: PNG }): map (base colour), normal, rough (glTF's packed
 * roughness + metalness: `packed`), with the bake's key. opts: bakeRegion's; bake: a bake already made.
 */
export async function bakedMaps(mesh, k, opts = {}) {
  const size = opts.size ?? 512;
  const R = opts.bake ?? bakeRegion(mesh, k, { ...opts, size });
  const n = slug(mesh.regions[k]?.name);
  const [map, normal, rough] = await Promise.all([encodePng(R.color, size, size), encodePng(R.normal, size, size), encodePng(R.packed, size, size)]);
  return { key: opts.key ?? layersKey(mesh, k, size), size, packedRaw: R.packed, map: { name: `${n}_layers_color.png`, mime: 'image/png', data: map }, normal: { name: `${n}_layers_normal.png`, mime: 'image/png', data: normal }, rough: { name: `${n}_layers_roughmetal.png`, mime: 'image/png', data: rough, packed: true } };
}

/* ---------------- off the page's thread ---------------- */
export const LAYERS_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./materialLayers.worker.js', import.meta.url), { type: 'module' }) };
// (one of the page's workers, ui/workers.js; the editor's, not the scene's)
workers.kind('layers', { make: () => LAYERS_WORKER.make(), on: () => LAYERS_WORKER.on, max: 1, perWorker: Infinity, scene: false });
/** What the worker needs of a mesh (its arrays copied: the mesh may change meanwhile). */
const plainOf = (m, k) => ({ pos: m.pos.slice(), idx: m.idx.slice(), reg: m.reg.slice(), uv: m.uv.slice(), regions: m.regions.map((r, i) => (i === k ? { name: r.name, color: r.color, look: r.look ?? null, layers: r.layers ?? [] } : { name: r.name })) });
/** bakeRegion in the worker (on this thread where there is none, or it fails to start). → a promise of the bake. */
export async function bakeRegionAsync(mesh, k, opts = {}) {
  if (LAYERS_WORKER.on) {
    try {
      const { bake } = await workers.run('layers', { mesh: plainOf(mesh, k), k, opts });
      return bake;
    } catch (e) {
      if (!/worker/i.test(e.message)) throw e;
    }
  }
  return bakeRegion(mesh, k, opts);
}
