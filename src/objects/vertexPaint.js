/**
 * Vertex paint on a placed object (FEAT-367 stage 1, WP-MODKIT1; docs/engine/world/modular-kit.md): the AAA modular
 * kit's way of making each copy of the same piece different. A copy in a scene keeps its own paint (the scene node's
 * `vpaint`, never the library's shared mesh): four layer weights (RGBA) on its mesh's vertices, blended over its base
 * by the material (render/vertexPaintShader.js on WebGL, render/tslVertexPaint.js on WebGPU), each layer one of the
 * material layers' looks (objects/materialLayers.js LAYER_PRESETS with what differs: moss, dirt, damp, soot, damage),
 * its edge broken by a noise height. The weights are made where the mesh is drawn (render/statue.js) from what is kept:
 *
 *   - the rules (✦ By rules): damp low on the walls, moss on top faces and in the shade, soot and grime under
 *     overhangs (eaves, trims, sills) and on faces turned down, dirt near the ground; seeded per copy (its seed, else
 *     where it stands), so a street of the same pieces differs;
 *   - the brush's strokes, in the library object's own frame (so they outlive a new mesh, a level of detail):
 *     [x, y, z, radius, strength, channel, op], op 0 paint (strength < 0 erases), 1 soften, 2 fill.
 *
 * Pure (no three.js, no DOM): test/vertexPaint.test.js. Numbers: src/files/rules/vertexPaint.json.
 *
 *   VP_RULES, VP_KINDS, VP_CHANNELS              the rules file, the five kinds, the four default channels
 *   normalizeVertexPaint(v)                      cleaned, or null (nothing painted, no rules)
 *   paintLayersOf(vp)                            its four kinds (channels R, G, B, A)
 *   addPaintStrokes(vp, strokes)                 strokes added (a fill drops the channel's earlier ones) → a new vpaint
 *   paintLooks(kinds)                            each kind's look for the shader: colours (linear), rough, metal,
 *                                                blend, opacity, noise scale, contrast, soft
 *   layerCover(w, h, contrast, soft, bh, hb)     how much of a layer shows at a weight w, noise height h and the base's
 *                                                own height bh by heightBlend hb (the shader's)
 *   reliefHeight(layers)                         the layers' relief height (m) at a point (the shader's, WP-MODKIT2)
 *   occlusion(P, N, idx, o)                      how shut in each point is (the shade baked, WP-MODKIT2)
 *   seedOf(vp, at)                               its seed (its own, else from where it stands: at = [x, z])
 *   vertexWeights(G, vp, opts)                   → Float32Array(n × 4): G { pos, nrm, idx? } in the library's frame;
 *                                                opts { scale, heading (rad), at: [x, z], aboveAt(i) → m or Infinity,
 *                                                occludedAt(i, dx, dy, dz) → m or Infinity }
 *   weightsToBytes(W)                            → Uint8Array (the attribute's)
 *   kitSnapOf(entry)                             the grid a modular kit piece snaps to ({ step, turn }), or null
 *   snapRecord(fields, snap)                     a gizmo's record put on the grid
 */
import RULES from '../files/rules/vertexPaint.json' with { type: 'json' };
import { newLayer, fbm } from './materialLayers.js';

export const VP_RULES = RULES;
export const VP_KINDS = Object.keys(RULES.looks).filter((k) => k !== '_');
export const VP_CHANNELS = RULES.channels.slice(0, 4);
const MAX_STROKES = RULES.brush.maxStrokes;
export const OP = { paint: 0, soften: 1, fill: 2 };

const num = (v, lo, hi, d) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const sstep = (a, b, x) => {
  if (b === a) return x < a ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** A stroke cleaned (null: not one). */
function cleanStroke(s) {
  if (!Array.isArray(s) || s.length < 7 || !s.slice(0, 7).every((x) => Number.isFinite(+x))) return null;
  const op = Math.round(+s[6]);
  if (op < 0 || op > 2) return null;
  const ch = Math.round(+s[5]);
  if (ch < 0 || ch > 3) return null;
  const lo = op === OP.paint ? -1 : 0;
  return [r4(+s[0]), r4(+s[1]), r4(+s[2]), r4(Math.max(op === OP.fill ? 0 : 1e-3, Math.min(20, +s[3]))), Math.round(Math.max(lo, Math.min(1, +s[4])) * 100) / 100, ch, op];
}

/** A copy's paint cleaned: { layers?, rules?, seed?, strokes? }, or null (nothing to draw). */
export function normalizeVertexPaint(v) {
  if (!v || typeof v !== 'object') return null;
  const layers = Array.isArray(v.layers) && v.layers.length === 4 && v.layers.every((k) => VP_KINDS.includes(k)) ? v.layers.slice() : null;
  const strokes = Array.isArray(v.strokes) ? v.strokes.map(cleanStroke).filter(Boolean).slice(-MAX_STROKES) : [];
  const rules = v.rules === true;
  const seed = v.seed != null && Number.isFinite(+v.seed) ? Math.round(num(v.seed, 0, 999999, 0)) : null;
  const swapped = !!layers && layers.some((k, i) => k !== VP_CHANNELS[i]);
  if (!rules && !strokes.length && !swapped) return null;
  return {
    ...(swapped ? { layers } : {}),
    ...(rules ? { rules: true } : {}),
    ...(seed != null ? { seed } : {}),
    ...(strokes.length ? { strokes } : {}),
  };
}
/** Its four kinds (R, G, B, A). */
export const paintLayersOf = (vp) => (Array.isArray(vp?.layers) && vp.layers.length === 4 && vp.layers.every((k) => VP_KINDS.includes(k)) ? vp.layers.slice() : VP_CHANNELS.slice());

/**
 * Strokes added to a copy's paint (each [x, y, z, r, s, ch, op]); a fill drops its channel's earlier strokes (it
 * covers them). Its layers, rules and seed kept. → the new paint (null: nothing left).
 */
export function addPaintStrokes(vp, strokes, keep = {}) {
  const base = { ...(normalizeVertexPaint(vp) ?? {}), ...keep };
  let S = (base.strokes ?? []).slice();
  for (const raw of strokes) {
    const s = cleanStroke(raw);
    if (!s) continue;
    if (s[6] === OP.fill) S = S.filter((q) => q[5] !== s[5]);
    S.push(s);
  }
  return normalizeVertexPaint({ ...base, strokes: S });
}

/* ---------------- the looks ---------------- */
const lin = (hex) => {
  const v = parseInt(String(hex).slice(1), 16);
  return [16, 8, 0].map((s) => {
    const c = ((v >> s) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
};
/**
 * Each kind's look for the shader, from the material layers' preset it names and what differs (the rules file's
 * looks): { kind, color, color2 (linear rgb), rough, metal, blend (0 normal, 1 multiply), opacity, grain, grainScale, scale, contrast, soft }.
 */
export function paintLooks(kinds = VP_CHANNELS) {
  return kinds.map((kind) => {
    const L = RULES.looks[kind] ?? RULES.looks.dirt;
    const layer = newLayer(L.preset, { ...(L.over ?? {}), id: `vp-${kind}` });
    return {
      kind,
      color: lin(layer.color),
      color2: lin(layer.color2),
      rough: layer.rough,
      metal: layer.metal,
      blend: layer.blend === 'multiply' ? 1 : 0,
      opacity: layer.opacity,
      grain: layer.grain,
      grainScale: layer.grainScale,
      scale: L.scale,
      contrast: L.contrast,
      soft: L.soft,
      // (WP-MODKIT2: its relief and the base's height in its edge)
      relief: L.relief ?? 0,
      reliefGrain: L.reliefGrain ?? 0,
      heightBlend: L.heightBlend ?? 0,
    };
  });
}
/**
 * How much of a layer shows (0..1) at weight w (0..1) and noise height h (0..1): the noise moves the edge most at
 * w = ½ and not at all at 0 or 1 (painted full is full, not painted is bare). The base texture's own height bh (0..1,
 * the PBR set's) moves it too, by heightBlend (WP-MODKIT2: negative, into the joints first; positive, on the high
 * points first). The shader's own formula.
 */
export function layerCover(w, h, contrast, soft, bh = 0.5, heightBlend = 0) {
  if (w <= 0.004) return 0;
  const k = 4 * w * (1 - w);
  const t = w + (h - 0.5) * contrast * k + (bh - 0.5) * heightBlend * k;
  return sstep(0.5 - soft, 0.5 + soft, t);
}
/**
 * The relief's height (m) under the layers (the shader's, its normal bent by its slope): each covering layer's
 * relief plus its grain's bumps (g 0..1 its grain noise), laid over what is under it by its cover a.
 * layers: [{ a, relief, reliefGrain, g }] in drawing order.
 */
export function reliefHeight(layers) {
  let rh = 0;
  for (const L of layers) {
    const a = clamp01(L.a ?? 0);
    if (a < 0.002) continue;
    rh += ((L.relief ?? 0) + (L.reliefGrain ?? 0) * ((L.g ?? 0.5) - 0.5) * 2 - rh) * a;
  }
  return rh;
}

/* ---------------- the seed ---------------- */
function hash01(seed, k) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h >>> 0) % 100000) / 100000;
}
/** Its seed: its own, else one from where it stands (so copies of the same piece differ). */
export function seedOf(vp, at = [0, 0]) {
  if (vp?.seed != null && Number.isFinite(+vp.seed)) return Math.round(+vp.seed);
  const x = Math.round((at?.[0] ?? 0) * 10), z = Math.round((at?.[1] ?? 0) * 10);
  return ((Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0) % 999983;
}

/* ---------------- overhangs (the object's own triangles over a point) ---------------- */
/**
 * For each point (P, placed metres) lifted off its face by `lift` (along its normal, never down: a face turned down does
 * not see itself): the height to the object's own nearest
 * triangle straight above it, up to reach (Infinity: none). Triangles bucketed by their xz extent.
 */
export function overhangs(P, N, idx, reach, lift) {
  const n = P.length / 3;
  const nt = idx ? idx.length / 3 : n / 3;
  const cell = Math.max(0.2, reach / 2);
  const grid = new Map();
  const corner = (t, j) => (idx ? idx[t * 3 + j] : t * 3 + j);
  for (let t = 0; t < nt; t++) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let j = 0; j < 3; j++) {
      const v = corner(t, j);
      x0 = Math.min(x0, P[v * 3]), x1 = Math.max(x1, P[v * 3]);
      z0 = Math.min(z0, P[v * 3 + 2]), z1 = Math.max(z1, P[v * 3 + 2]);
    }
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++)
      for (let k = Math.floor(z0 / cell); k <= Math.floor(z1 / cell); k++) {
        const key = `${i},${k}`;
        const L = grid.get(key);
        L ? L.push(t) : grid.set(key, [t]);
      }
  }
  const out = new Float32Array(n).fill(Infinity);
  for (let v = 0; v < n; v++) {
    const ox = P[v * 3] + N[v * 3] * lift, oy = P[v * 3 + 1] + Math.max(0, N[v * 3 + 1]) * lift, oz = P[v * 3 + 2] + N[v * 3 + 2] * lift;
    const L = grid.get(`${Math.floor(ox / cell)},${Math.floor(oz / cell)}`);
    if (!L) continue;
    let best = Infinity;
    for (const t of L) {
      const a = corner(t, 0), b = corner(t, 1), c = corner(t, 2);
      const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue; // (a wall's own face: edge-on from above)
      const l1 = ((bz - cz) * (ox - cx) + (cx - bx) * (oz - cz)) / d;
      const l2 = ((cz - az) * (ox - cx) + (ax - cx) * (oz - cz)) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const y = l1 * P[a * 3 + 1] + l2 * P[b * 3 + 1] + l3 * P[c * 3 + 1];
      const dy = y - oy;
      if (dy > 1e-3 && dy < best) best = dy;
    }
    if (best <= reach) out[v] = best;
  }
  return out;
}

/* ---------------- the shade baked (occlusion) ---------------- */
/** n directions over the hemisphere about +z, cosine-spread (a fixed spiral: the same every time). */
export function hemisphereDirs(n) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n;
    const r = Math.sqrt(u), a = k * 2.399963229728653;
    out.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]);
  }
  return out;
}
/**
 * How shut in each point is (WP-MODKIT2; Float32Array n, 0 open .. 1 shut in): from each point (P, placed metres;
 * lifted lift along its normal N) `rays` rays over its hemisphere up to reach against the object's own triangles (idx;
 * else every three points one) and other(i, dx, dy, dz) → the distance to something else along that way (m, or
 * Infinity: the world's voxels, render/vertexPaintShader.js). A hit at t blocks 1 − falloff × t / reach; the mean.
 * Points alike (the same place to the mm and normal) are worked out once.
 */
export function occlusion(P, N, idx, { rays = 12, reach = 0.9, lift = 0.02, falloff = 0.6, other = null } = {}) {
  const n = P.length / 3;
  const out = new Float32Array(n);
  if (!(rays > 0) || !(reach > 0) || !n) return out;
  const nt = idx ? idx.length / 3 : Math.floor(n / 3);
  const corner = (t, j) => (idx ? idx[t * 3 + j] : t * 3 + j);
  // (the triangles in a grid of cells a third of the reach)
  const cell = Math.max(0.05, reach / 3);
  const grid = new Map();
  const key = (i, j, k) => `${i},${j},${k}`;
  for (let t = 0; t < nt; t++) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let j = 0; j < 3; j++) {
      const v = corner(t, j);
      for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], P[v * 3 + a])), (hi[a] = Math.max(hi[a], P[v * 3 + a]));
    }
    for (let i = Math.floor(lo[0] / cell); i <= Math.floor(hi[0] / cell); i++)
      for (let j = Math.floor(lo[1] / cell); j <= Math.floor(hi[1] / cell); j++)
        for (let k = Math.floor(lo[2] / cell); k <= Math.floor(hi[2] / cell); k++) {
          const K = key(i, j, k);
          const L = grid.get(K);
          L ? L.push(t) : grid.set(K, [t]);
        }
  }
  const D = hemisphereDirs(Math.round(rays));
  // (Möller–Trumbore: the distance along d from o to triangle t, or Infinity)
  const hitTri = (t, ox, oy, oz, dx, dy, dz) => {
    const a = corner(t, 0), b = corner(t, 1), c = corner(t, 2);
    const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2];
    const e2x = P[c * 3] - P[a * 3], e2y = P[c * 3 + 1] - P[a * 3 + 1], e2z = P[c * 3 + 2] - P[a * 3 + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) return Infinity;
    const inv = 1 / det;
    const sx = ox - P[a * 3], sy = oy - P[a * 3 + 1], sz = oz - P[a * 3 + 2];
    const u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) return Infinity;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) return Infinity;
    const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return d > 1e-4 ? d : Infinity;
  };
  const seen = new Map();
  for (let v = 0; v < n; v++) {
    let nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-6) continue;
    (nx /= nl), (ny /= nl), (nz /= nl);
    const sk = `${Math.round(P[v * 3] * 1000)},${Math.round(P[v * 3 + 1] * 1000)},${Math.round(P[v * 3 + 2] * 1000)},${Math.round(nx * 20)},${Math.round(ny * 20)},${Math.round(nz * 20)}`;
    if (seen.has(sk)) {
      out[v] = seen.get(sk);
      continue;
    }
    // (a frame about the normal)
    let tx = Math.abs(ny) < 0.9 ? -nz : 0, ty = Math.abs(ny) < 0.9 ? 0 : nz, tz = Math.abs(ny) < 0.9 ? nx : -ny;
    const tl = Math.hypot(tx, ty, tz) || 1;
    (tx /= tl), (ty /= tl), (tz /= tl);
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const ox = P[v * 3] + nx * lift, oy = P[v * 3 + 1] + ny * lift, oz = P[v * 3 + 2] + nz * lift;
    let sum = 0;
    for (const [a, b, c] of D) {
      const dx = tx * a + bx * b + nx * c, dy = ty * a + by * b + ny * c, dz = tz * a + bz * b + nz * c;
      // (the cells along the ray)
      const cand = new Set();
      for (let s = 0; s <= reach + cell * 0.5; s += cell * 0.5) {
        const L = grid.get(key(Math.floor((ox + dx * s) / cell), Math.floor((oy + dy * s) / cell), Math.floor((oz + dz * s) / cell)));
        if (L) for (const t of L) cand.add(t);
      }
      let best = Infinity;
      for (const t of cand) best = Math.min(best, hitTri(t, ox, oy, oz, dx, dy, dz));
      if (other) best = Math.min(best, other(v, dx, dy, dz));
      if (best <= reach) sum += 1 - falloff * (best / reach);
    }
    out[v] = sum / D.length;
    seen.set(sk, out[v]);
  }
  return out;
}

/* ---------------- the rules ---------------- */
/**
 * The rules' weights (channels by their kinds) into W (n × 4), on the placed object's points: P, N its frame
 * (metres, unit normals), sun the sun's side in that frame (x, z), above(i) → the height to something over point i,
 * occ (Float32Array n or null) how shut in each point is (the shade baked: occlusion, WP-MODKIT2).
 */
function ruleWeights(W, P, N, kinds, seed, sun, above, occ = null) {
  const R = RULES.rules;
  const n = P.length / 3;
  let y0 = Infinity;
  for (let i = 0; i < n; i++) y0 = Math.min(y0, P[i * 3 + 1]);
  const off = [hash01(seed, 1) * 97, hash01(seed, 2) * 97, hash01(seed, 3) * 97];
  const jit = (k, vary) => 1 + vary * (2 * hash01(seed, k) - 1);
  const z = R.noise;
  const nse = (i, salt, sx = 1, sy = 1) => fbm((P[i * 3] + off[0]) / (z * sx) + salt * 7.1, (P[i * 3 + 1] + off[1]) / (z * sy) + salt * 3.3, (P[i * 3 + 2] + off[2]) / (z * sx) + salt * 5.7, seed % 9973, 3);
  const damp = { H: R.damp.height * jit(10, R.damp.vary), a: R.damp.amount };
  const dirt = { H: R.dirt.height * jit(11, R.dirt.vary), a: R.dirt.amount * jit(12, R.dirt.vary * 0.5) };
  const moss = { a: jit(13, R.moss.vary) };
  const soot = { a: R.soot.amount * jit(14, R.soot.vary) };
  kinds.forEach((kind, c) => {
    for (let i = 0; i < n; i++) {
      const ny = N[i * 3 + 1];
      const side = 1 - Math.abs(ny);
      const hgt = P[i * 3 + 1] - y0;
      let w = 0;
      if (kind === 'damp') {
        const H = damp.H + (nse(i, 1) - 0.5) * R.damp.breakup * damp.H;
        w = damp.a * sstep(R.damp.minSide * 0.5, R.damp.minSide, side) * (1 - sstep(H - R.damp.edge, H, hgt));
      } else if (kind === 'moss') {
        const up = sstep(R.moss.up[0], R.moss.up[1], ny) * R.moss.top;
        const hl = Math.hypot(N[i * 3], N[i * 3 + 2]) || 1;
        const away = 1 - Math.max(0, (N[i * 3] * sun[0] + N[i * 3 + 2] * sun[1]) / hl);
        const d = above(i);
        const under = Number.isFinite(d) ? 1 - Math.min(1, d / RULES.rules.soot.reach) : 0;
        // (the shade: the side turned from the sun, under overhangs, and where it is shut in: the baked occlusion)
        const shut = occ ? occ[i] * (R.moss.occlusion ?? 0) : 0;
        w = Math.max(up, side * R.moss.shadeSide * away, under * R.moss.shade, shut);
        w *= 1 - R.moss.breakup + R.moss.breakup * sstep(0.35, 0.65, nse(i, 2));
        w *= moss.a;
      } else if (kind === 'soot') {
        const d = above(i);
        const under = Number.isFinite(d) ? 1 - Math.min(1, d / R.soot.reach) : 0;
        const down = ny < -0.3 ? R.soot.down * sstep(0.3, 0.8, -ny) : 0;
        // (streaks: a noise stretched up and down)
        const st = sstep(0.3, 0.7, nse(i, 3, 0.2, 2.5));
        const shut = occ ? occ[i] * (R.soot.occlusion ?? 0) : 0;
        w = soot.a * Math.max(under, down, shut) * (1 - R.soot.streak + R.soot.streak * st);
      } else if (kind === 'dirt') {
        const H = dirt.H * (1 + (nse(i, 4) - 0.5) * R.dirt.breakup);
        const splash = 1 - sstep(H * 0.35, H, hgt);
        const floor = ny > 0.6 ? R.dirt.floor * (1 - sstep(H, H * 2.5, hgt)) : 0;
        const shut = occ ? occ[i] * (R.dirt.occlusion ?? 0) : 0;
        w = dirt.a * Math.max(splash * (1 - R.dirt.breakup + R.dirt.breakup * nse(i, 5)), floor, shut);
      } else if (kind === 'damage' && R.damage.amount > 0) {
        w = R.damage.amount * sstep(0.6, 0.75, nse(i, 6));
      }
      W[i * 4 + c] = clamp01(w);
    }
  });
}

/* ---------------- the strokes ---------------- */
function applyStroke(pos, W, s) {
  const [x, y, z, r, str, ch, op] = s;
  const n = pos.length / 3;
  if (op === OP.fill) {
    for (let i = 0; i < n; i++) W[i * 4 + ch] = clamp01(str);
    return;
  }
  const r2 = r * r;
  const hit = [];
  for (let i = 0; i < n; i++) {
    const dx = pos[i * 3] - x;
    if (dx > r || dx < -r) continue;
    const dy = pos[i * 3 + 1] - y, dz = pos[i * 3 + 2] - z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r2) continue;
    const f = 1 - d2 / r2;
    hit.push(i, f * f * (3 - 2 * f));
  }
  if (op === OP.paint) {
    for (let k = 0; k < hit.length; k += 2) W[hit[k] * 4 + ch] = clamp01(W[hit[k] * 4 + ch] + str * hit[k + 1]);
    return;
  }
  // soften: each towards the dab's weighted mean
  let sum = 0, wsum = 0;
  for (let k = 0; k < hit.length; k += 2) (sum += W[hit[k] * 4 + ch] * hit[k + 1]), (wsum += hit[k + 1]);
  if (!wsum) return;
  const mean = sum / wsum;
  for (let k = 0; k < hit.length; k += 2) {
    const v = hit[k] * 4 + ch;
    W[v] += (mean - W[v]) * str * hit[k + 1];
  }
}

/**
 * The four weights of each vertex of a copy (Float32Array n × 4, 0..1). G: { pos, nrm, idx? } its mesh in the library
 * object's frame (several meshes put together; idx: its triangles, else every three points one). opts: scale (the
 * copy's), heading (its turn about the vertical, radians), at ([x, z] where it stands: its seed when it has none),
 * aboveAt(i) (something else over point i, m: the world's voxels, render/statue.js), occludedAt(i, dx, dy, dz) (the
 * distance to something else from point i along a way in the library's frame, m or Infinity: the world's voxels for the
 * baked occlusion, WP-MODKIT2).
 */
export function vertexWeights(G, vp, opts = {}) {
  const V = normalizeVertexPaint(vp);
  const n = G.pos.length / 3;
  const W = new Float32Array(n * 4);
  if (!V) return W;
  if (V.rules) {
    const k = opts.scale > 0 ? opts.scale : 1;
    const P = new Float32Array(G.pos.length);
    for (let i = 0; i < P.length; i++) P[i] = G.pos[i] * k;
    const N = G.nrm ?? new Float32Array(G.pos.length);
    const R = RULES.rules;
    const own = overhangs(P, N, G.idx ?? null, R.soot.reach, R.soot.lift);
    const other = typeof opts.aboveAt === 'function' ? opts.aboveAt : null;
    const above = (i) => Math.min(own[i], other ? other(i) : Infinity);
    // (the sun's side in the copy's frame: world = Ry(heading) · own)
    const h = opts.heading ?? 0, sx = R.moss.sunFrom[0], sz = R.moss.sunFrom[1];
    const sl = Math.hypot(sx, sz) || 1;
    const sun = [(Math.cos(h) * sx - Math.sin(h) * sz) / sl, (Math.sin(h) * sx + Math.cos(h) * sz) / sl];
    // (the shade baked: the object's own triangles and, given, the world's voxels round it, WP-MODKIT2)
    const O = R.occlusion;
    const occ = O && O.rays > 0 ? occlusion(P, N, G.idx ?? null, { rays: O.rays, reach: O.reach, lift: O.lift, falloff: O.falloff, other: typeof opts.occludedAt === 'function' ? opts.occludedAt : null }) : null;
    ruleWeights(W, P, N, paintLayersOf(V), seedOf(V, opts.at), sun, above, occ);
  }
  for (const s of V.strokes ?? []) applyStroke(G.pos, W, s);
  for (let i = 0; i < W.length; i++) W[i] = clamp01(W[i]);
  return W;
}
/** The weights as bytes (the vertex attribute's, normalised). */
export const weightsToBytes = (W) => Uint8Array.from(W, (v) => Math.round(clamp01(v) * 255));

/* ---------------- the modular kit's grid ---------------- */
/** The grid a modular kit piece (tagged `modular`) is placed on: { step (m), turn (°) }, or null. */
export function kitSnapOf(E) {
  return Array.isArray(E?.tags) && E.tags.includes('modular') ? { step: RULES.kit.snap, turn: RULES.kit.turn } : null;
}
/** A gizmo's record (x, z, rotation) put on the grid: x, z to the step, the turn to the turn's step. */
export function snapRecord(fields, snap) {
  if (!snap) return fields;
  const q = (v, s) => +(Math.round(v / s) * s).toFixed(3);
  return { ...fields, x: q(fields.x, snap.step), z: q(fields.z, snap.step), rotation: ((q(fields.rotation ?? 0, snap.turn) % 360) + 360) % 360 };
}
