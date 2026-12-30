/**
 * Edge decals (FEAT-366, AAA; docs/engine/rendering/materials.md#edge-decals; numbers in src/files/rules/edgeDecals.json):
 * thin strips laid along a mesh's sharp edges (convex: chipped paint, a bevel's highlight, dents; concave: grime) and
 * along the seams where two placed pieces meet (a joint line), drawing a procedural decal atlas over the surface: hard
 * edges look worn and bevelled, modular pieces' joints are hidden, without more geometry. Pure JS (no three.js): the
 * strips as arrays, drawn by render/edgeDecals.js (merged per object, near only, by the quality's tier).
 *
 * An object's edge decals are a material layer of the kind 'edgeDecal' on a region (objects/materialLayers.js: kept,
 * undone, saved and read back as its other layers; not baked into its maps): its `edge` the rule (which edges), its
 * mask's painted dabs the brush's (+ adds the strips of the edges under a dab, − takes them away), its colour a tint
 * over the atlas, its opacity theirs.
 *
 *   EDGE_RULES, EDGE_CELLS                  the file's numbers; the atlas's cells (chips, bevel, grime, dents, seam)
 *   normalizeEdgeRule(o)                    a rule cleaned, the file's defaults under it
 *   meshEdges(m)                            the mesh's sharp edges: [{ a, b, len, na, nb, ta, tb, ha, hb, angle, convex, fa, fb, buried? }]
 *   selectEdges(m, rule, { region, strokes }) the edges the rule (and the brush's dabs) keep: [{ ...edge, cell, on }]
 *   edgeStrips(m, rule, opts)               → strips { pos, nrm, uv, col, idx, edges } (opts: region, strokes, tint, opacity)
 *   objectEdgeStrips(m)                     every region's edge-decal layers' strips, merged (null: none)
 *   seamStrips(pieces, opts)                the joints where pieces ({ pos, idx } in one frame) meet → strips
 *   boxPiece(min, max)                      a box as a piece ({ pos, idx }, its faces outward)
 *   mergeStrips(list)                       strips merged into one
 *   splitStrips(S, cell)                    strips cut into cell-m squares (a street's seams drawn near only, square by square)
 *   libraryEdgeLook(id, part), libraryEdgeIds()  the file's edge decals for the library's crates, barrels and kit pieces
 *   edgeAtlas(rules)                        the atlas made from the file's numbers: { w, h, color, normal, packed, cells }
 *   edgeTierOf(name), edgeDecalShown(dist, radius, tier)   the quality's cut-off: drawn only near
 */
import RULES from '../files/rules/edgeDecals.json' with { type: 'json' };

export const EDGE_RULES = RULES;
export const EDGE_CELLS = ['chips', 'bevel', 'grime', 'dents', 'seam'];
export const EDGE_LAYER_KIND = 'edgeDecal';

const num = (v, lo, hi, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const smooth = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1e-9)));
  return t * t * (3 - 2 * t);
};
/** A seeded 0..1 of a place (quantized to 0.1 mm: the same edge keeps its number when the mesh is read again). */
function hashAt(p, seed, k = 0) {
  let h = Math.imul(Math.round(p[0] * 1e4), 374761393) ^ Math.imul(Math.round(p[1] * 1e4), 668265263) ^ Math.imul(Math.round(p[2] * 1e4), 1274126177) ^ Math.imul(seed + 1, 144665) ^ Math.imul(k + 7, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* ---------------- the rule ---------------- */
/** A rule cleaned: { angle, convex, concave, density, seed, minLength, mix, width, concaveWidth, offset, tile, maxSeg }. */
export function normalizeEdgeRule(o = {}) {
  const R = RULES.rule, S = RULES.strip;
  const e = o && typeof o === 'object' ? o : {};
  const mix = {};
  for (const k of ['chips', 'bevel', 'dents']) mix[k] = num(e.mix?.[k], 0, 1, R.mix[k]);
  if (!(mix.chips + mix.bevel + mix.dents > 0)) mix.chips = 1;
  return {
    angle: num(e.angle, 1, 179, R.angle),
    convex: e.convex === undefined ? R.convex : !!e.convex,
    concave: e.concave === undefined ? R.concave : !!e.concave,
    density: num(e.density, 0, 1, R.density),
    seed: Math.round(num(e.seed, 0, 9999, R.seed)),
    minLength: num(e.minLength, 0, 10, R.minLength),
    mix,
    width: num(e.width, 0.001, 0.5, S.width),
    concaveWidth: num(e.concaveWidth, 0.001, 0.5, S.concaveWidth),
    offset: num(e.offset, 0, 0.02, S.offset),
    tile: num(e.tile, 0.01, 20, S.tile),
    maxSeg: num(e.maxSeg, 0.01, 100, S.maxSeg),
  };
}

/* ---------------- the mesh's sharp edges ---------------- */
const edgeCache = new WeakMap();
/**
 * Every edge between two faces of the mesh ({ pos, idx }; vertices at one point as one), with what a strip needs:
 * its ends a, b, its length, its faces' normals na, nb and their directions into each face from the edge ta, tb, the
 * faces' widths there ha, hb (the third corner's distance), the angle (°) between the faces, convex or not, the faces fa, fb.
 * Coplanar ones (under 1°) left out.
 */
export function meshEdges(m) {
  const hit = edgeCache.get(m.pos);
  if (hit && hit.idx === m.idx) return hit.E;
  const P = m.pos, I = m.idx ?? Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
  const n = P.length / 3, nt = I.length / 3;
  const key = new Map(), place = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    const q = key.get(k);
    if (q === undefined) key.set(k, (place[i] = i));
    else place[i] = q;
  }
  const at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const fn = [], fc = [];
  for (let t = 0; t < nt; t++) {
    const a = at(I[t * 3]), b = at(I[t * 3 + 1]), c = at(I[t * 3 + 2]);
    fn.push(norm(cross(sub(b, a), sub(c, a))));
    fc.push(mul(add(add(a, b), c), 1 / 3));
  }
  const edges = new Map();
  for (let t = 0; t < nt; t++)
    for (let j = 0; j < 3; j++) {
      const a = place[I[t * 3 + j]], b = place[I[t * 3 + ((j + 1) % 3)]];
      if (a === b) continue;
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      const L = edges.get(k);
      L ? L.push(t) : edges.set(k, [t]);
    }
  const third = (t, a, b) => {
    for (let j = 0; j < 3; j++) {
      const v = place[I[t * 3 + j]];
      if (v !== a && v !== b) return at(v);
    }
    return fc[t];
  };
  // (its triangles by plane: a face lying back to back against another of the mesh is buried, WP-EDGEKIT: the window
  // piece's wall of four boxes whose faces are cut at other steps, so their touching ends are not merged away)
  const plane = (n, d) => `${Math.round(n[0] * 500)},${Math.round(n[1] * 500)},${Math.round(n[2] * 500)},${Math.round(d * 2000)}`;
  const byPlane = new Map();
  for (let t = 0; t < nt; t++) {
    const k = plane(fn[t], dot(fn[t], fc[t]));
    const L = byPlane.get(k);
    L ? L.push(t) : byPlane.set(k, [t]);
  }
  const tri = (t) => ({ a: at(I[t * 3]), b: at(I[t * 3 + 1]), c: at(I[t * 3 + 2]), n: fn[t] });
  /** Is the point p of face t (just in from an edge) covered by a face of the mesh facing the other way in its plane? */
  const buriedAt = (t, p) => {
    const L = byPlane.get(plane(mul(fn[t], -1), -dot(fn[t], fc[t])));
    return !!L?.some((q) => onTri(p, tri(q), 1e-4));
  };
  const E = [];
  for (const [k, F] of edges) {
    if (F.length !== 2) continue;
    const [f, g] = F;
    const d = dot(fn[f], fn[g]);
    const angle = (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
    if (angle < 1) continue;
    const [ia, ib] = k.split(',').map(Number);
    const a = at(ia), b = at(ib);
    const L = len(sub(b, a));
    if (!(L > 0)) continue;
    const e = mul(sub(b, a), 1 / L);
    const side = dot(fn[f], sub(fc[g], fc[f]));
    const inFace = (t) => {
      const c = third(t, ia, ib);
      let dir = norm(cross(fn[t], e));
      if (dot(dir, sub(c, a)) < 0) dir = mul(dir, -1);
      return { dir, h: len(cross(sub(c, a), e)) };
    };
    const A = inFace(f), B = inFace(g);
    const mid = mul(add(a, b), 0.5);
    const buried = buriedAt(f, add(mid, mul(A.dir, Math.min(0.005, A.h * 0.25)))) || buriedAt(g, add(mid, mul(B.dir, Math.min(0.005, B.h * 0.25))));
    E.push({ a, b, len: L, na: fn[f], nb: fn[g], ta: A.dir, tb: B.dir, ha: A.h, hb: B.h, angle, convex: side < 0, fa: f, fb: g, ...(buried ? { buried } : {}) });
  }
  edgeCache.set(m.pos, { idx: m.idx, E });
  return E;
}

/** The nearest distance from p to the segment a–b. */
function segDist(p, a, b) {
  const d = sub(b, a), ll = dot(d, d) || 1e-12;
  const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / ll));
  return len(sub(p, add(a, mul(d, t))));
}

/** The convex edges' cell by the rule's mix (u: 0..1 seeded); the concave ones grime. */
function cellOf(edge, rule, u) {
  if (!edge.convex) return 'grime';
  const M = rule.mix, s = M.chips + M.bevel + M.dents;
  const x = u * s;
  return x < M.chips ? 'chips' : x < M.chips + M.bevel ? 'bevel' : 'dents';
}

/**
 * The edges a rule keeps (sharper than its angle, convex and/or concave, its density seeded by the edge's place,
 * no shorter than minLength), the brush's dabs ([x, y, z, r, s]: s > 0 adds the edges within reach × r, s < 0 takes
 * them away, in order) over it; region: only edges with a face in it. → [{ ...edge, cell, by: 'rule'|'brush' }].
 */
export function selectEdges(m, rule0, { region = null, strokes = null } = {}) {
  const rule = normalizeEdgeRule(rule0);
  const reach = RULES.brush.reach;
  const out = [];
  for (const e of meshEdges(m)) {
    if (region != null && m.reg && m.reg[e.fa] !== region && m.reg[e.fb] !== region) continue;
    const mid = mul(add(e.a, e.b), 0.5);
    // (a buried edge, a face of it back to back against another of the mesh: none by the rule, the brush may still add one)
    let on = !e.buried && e.angle >= rule.angle && (e.convex ? rule.convex : rule.concave) && e.len >= rule.minLength && hashAt(mid, rule.seed, 1) < rule.density;
    let by = 'rule';
    if (strokes?.length)
      for (const s of strokes) {
        if (segDist(s, e.a, e.b) > s[3] * reach) continue;
        if (s[4] > 0 && e.angle >= 1) (on = true), (by = 'brush');
        else if (s[4] < 0) (on = false), (by = 'brush');
      }
    if (on) out.push({ ...e, cell: cellOf(e, rule, hashAt(mid, rule.seed, 2)), by });
  }
  return out;
}

/* ---------------- the strips ---------------- */
/** The atlas's cell rows as uv's v (the texture not flipped: v 0 its first row): { cell: [v0, v1] }. */
export function atlasCells(rules = RULES) {
  const A = rules.atlas, H = A.h * EDGE_CELLS.length;
  return Object.fromEntries(EDGE_CELLS.map((c, i) => [c, [(i * A.h + A.pad) / H, ((i + 1) * A.h - A.pad) / H]]));
}
const CELLS = atlasCells();
const hexLin = (h) => {
  const v = parseInt(String(h ?? '#ffffff').replace('#', ''), 16) || 0;
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return [lin(((v >> 16) & 255) / 255), lin(((v >> 8) & 255) / 255), lin((v & 255) / 255)];
};

/**
 * Strips from segments ({ a, b, na, nb, ta, tb, wa, wb, cell, u0 }: an edge's line, each side's normal, direction into
 * its face and width; the cell's row; where along the atlas it starts): six vertices each (side A's rim, the edge's
 * line lifted along the faces' bisector, side B's rim), four triangles facing out. uv: u along the edge (m / tile),
 * v across the cell (A's rim, the edge at its middle, B's rim). col: RGBA (linear tint, opacity).
 */
function buildStrips(segs, { offset, tile, tint = '#ffffff', opacity = 1 }) {
  const n = segs.length;
  const pos = new Float32Array(n * 18), nrm = new Float32Array(n * 18), uv = new Float32Array(n * 12), col = new Float32Array(n * 24);
  const idx = new Uint32Array(n * 12);
  const c = hexLin(tint);
  let t = 0;
  segs.forEach((s, i) => {
    let bis = add(s.na, s.nb);
    bis = len(bis) > 1e-4 ? norm(bis) : s.na;
    const L = len(sub(s.b, s.a));
    const [v0, v1] = CELLS[s.cell] ?? CELLS.chips;
    const vm = (v0 + v1) / 2;
    const u0 = s.u0, u1 = s.u0 + L / tile;
    const lift = (p, nn) => add(p, mul(nn, offset));
    const V = [
      [lift(add(s.a, mul(s.ta, s.wa)), s.na), s.na, u0, v0],
      [lift(add(s.b, mul(s.ta, s.wa)), s.na), s.na, u1, v0],
      [lift(s.a, bis), bis, u0, vm],
      [lift(s.b, bis), bis, u1, vm],
      [lift(add(s.a, mul(s.tb, s.wb)), s.nb), s.nb, u0, v1],
      [lift(add(s.b, mul(s.tb, s.wb)), s.nb), s.nb, u1, v1],
    ];
    V.forEach(([p, nn, u, v], j) => {
      pos.set(p, (i * 6 + j) * 3);
      nrm.set(nn, (i * 6 + j) * 3);
      uv.set([u, v], (i * 6 + j) * 2);
      col.set([c[0], c[1], c[2], opacity], (i * 6 + j) * 4);
    });
    const o = i * 6;
    const tri = (p, q, r, nn) => {
      const A = V[p - o][0], B = V[q - o][0], C = V[r - o][0];
      if (dot(cross(sub(B, A), sub(C, A)), nn) < 0) idx.set([p, r, q], t);
      else idx.set([p, q, r], t);
      t += 3;
    };
    tri(o, o + 2, o + 1, s.na);
    tri(o + 1, o + 2, o + 3, s.na);
    tri(o + 2, o + 4, o + 3, s.nb);
    tri(o + 3, o + 4, o + 5, s.nb);
  });
  return { pos, nrm, uv, col, idx, count: n };
}

/** An edge cut into pieces no longer than maxSeg, each its own cell and start along the atlas. */
function segmentsOf(e, rule, w, cellFn) {
  const k = Math.max(1, Math.ceil(e.len / rule.maxSeg));
  const out = [];
  for (let q = 0; q < k; q++) {
    const a = add(e.a, mul(sub(e.b, e.a), q / k)), b = add(e.a, mul(sub(e.b, e.a), (q + 1) / k));
    const mid = mul(add(a, b), 0.5);
    out.push({ a, b, na: e.na, nb: e.nb, ta: e.ta, tb: e.tb, wa: Math.min(w, RULES.strip.share * (e.ha ?? w / RULES.strip.share)), wb: Math.min(w, RULES.strip.share * (e.hb ?? w / RULES.strip.share)), cell: cellFn(mid, q), u0: Math.floor(hashAt(mid, rule.seed, 3) * 16) / 4 });
  }
  return out;
}

/** The strips of the edges a rule keeps (opts: region, strokes, tint, opacity). → { pos, nrm, uv, col, idx, count, edges }. */
export function edgeStrips(m, rule0, { region = null, strokes = null, tint = '#ffffff', opacity = 1 } = {}) {
  const rule = normalizeEdgeRule(rule0);
  const edges = selectEdges(m, rule, { region, strokes }).slice(0, RULES.strip.maxEdges);
  const segs = [];
  for (const e of edges) {
    const w = e.convex ? rule.width : rule.concaveWidth;
    // (a long edge: each piece its own cell among the convex ones' mix)
    segs.push(...segmentsOf(e, rule, w, (mid, q) => (q === 0 || !e.convex ? e.cell : cellOf(e, rule, hashAt(mid, rule.seed, 2)))));
  }
  return { ...buildStrips(segs, { offset: rule.offset, tile: rule.tile, tint, opacity }), edges };
}

/** Strips merged into one ({ pos, nrm, uv, col, idx, count }); null: none. */
export function mergeStrips(list) {
  const L = list.filter((s) => s?.count);
  if (!L.length) return null;
  const nv = L.reduce((s, q) => s + q.pos.length / 3, 0), ni = L.reduce((s, q) => s + q.idx.length, 0);
  const out = { pos: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), col: new Float32Array(nv * 4), idx: new Uint32Array(ni), count: 0 };
  let v = 0, i = 0;
  for (const q of L) {
    out.pos.set(q.pos, v * 3);
    out.nrm.set(q.nrm, v * 3);
    out.uv.set(q.uv, v * 2);
    out.col.set(q.col, v * 4);
    for (let k = 0; k < q.idx.length; k++) out.idx[i + k] = q.idx[k] + v;
    v += q.pos.length / 3;
    i += q.idx.length;
    out.count += q.count;
  }
  return out;
}

/** A region's edge-decal layers that are on. */
export const edgeLayersOf = (r) => (Array.isArray(r?.layers) ? r.layers.filter((l) => l && l.kind === EDGE_LAYER_KIND && l.on !== false && (l.opacity ?? 1) > 0) : []);
/** Does any region of the mesh have edge decals? */
export const hasEdgeDecals = (m) => !!m?.regions?.some((r) => edgeLayersOf(r).length);

/** Every region's edge-decal layers' strips, merged (null: none). */
export function objectEdgeStrips(m) {
  if (!m?.regions) return null;
  const list = [];
  m.regions.forEach((r, k) => {
    for (const l of edgeLayersOf(r)) list.push(edgeStrips(m, l.edge, { region: k, strokes: l.mask?.strokes ?? null, tint: l.color, opacity: l.opacity ?? 1 }));
  });
  return mergeStrips(list);
}

/**
 * Strips cut into squares of cell m (x, z: each strip by its first vertex), each its own: a street's seams drawn near
 * only cell by cell, not as one mesh as big as the street (render/kitSeams.js). → [{ key, strips }].
 */
export function splitStrips(S, cell = RULES.kitSeams.cell) {
  if (!S?.count) return [];
  const by = new Map();
  for (let i = 0; i < S.count; i++) {
    const k = `${Math.floor(S.pos[i * 18] / cell)},${Math.floor(S.pos[i * 18 + 2] / cell)}`;
    const L = by.get(k);
    L ? L.push(i) : by.set(k, [i]);
  }
  return [...by].map(([key, L]) => {
    const n = L.length;
    const out = { pos: new Float32Array(n * 18), nrm: new Float32Array(n * 18), uv: new Float32Array(n * 12), col: new Float32Array(n * 24), idx: new Uint32Array(n * 12), count: n };
    L.forEach((i, j) => {
      out.pos.set(S.pos.subarray(i * 18, i * 18 + 18), j * 18);
      out.nrm.set(S.nrm.subarray(i * 18, i * 18 + 18), j * 18);
      out.uv.set(S.uv.subarray(i * 12, i * 12 + 12), j * 12);
      out.col.set(S.col.subarray(i * 24, i * 24 + 24), j * 24);
      for (let k = 0; k < 12; k++) out.idx[j * 12 + k] = S.idx[i * 12 + k] - i * 6 + j * 6;
    });
    return { key, strips: out };
  });
}

/* ---------------- the library's own ---------------- */
/** A library part's short name (after 'object / '). */
const partShort = (name) => String(name ?? '').replace(/^.*? \/ /, '');
/**
 * The edge-decal look the file gives a part of a library object (`library`: WP-EDGEKIT, the crates, barrels and the
 * modular kit's pieces): { look, name, color, opacity, edge } or null. Matched by the part's name after 'object / '
 * starting with the file's key (a village barrel's "Hoops (iron, drawn, when count ≥ 2)" by "Hoops").
 */
export function libraryEdgeLook(id, partName, rules = RULES) {
  const O = rules.library?.objects?.[id];
  if (!O) return null;
  const s = partShort(partName);
  const key = Object.keys(O).find((k) => k !== '_' && s.startsWith(k));
  const look = key ? O[key] : null;
  const L = look ? rules.library.looks?.[look] : null;
  return L ? { look, name: L.name, color: L.color, opacity: L.opacity, edge: { ...L.edge, ...(L.edge?.mix ? { mix: { ...L.edge.mix } } : {}) } } : null;
}
/** The library objects given edge decals by the file. */
export const libraryEdgeIds = (rules = RULES) => Object.keys(rules.library?.objects ?? {}).filter((k) => k !== '_');

/* ---------------- seams: where two placed pieces meet ---------------- */
/** A box as a piece: 8 corners, 12 triangles facing out. */
export function boxPiece(min, max) {
  const pos = new Float32Array(24);
  for (let i = 0; i < 8; i++) pos.set([i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]], i * 3);
  const Q = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
  const idx = new Uint32Array(36);
  Q.forEach(([a, b, c, d], k) => idx.set([a, b, c, a, c, d], k * 6));
  return { pos, idx };
}
function boundsOf(P) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], P[i + k])), (mx[k] = Math.max(mx[k], P[i + k]));
  return { mn, mx };
}
/** A piece's triangles: { a, b, c, n }. */
function trisOf(pc) {
  const P = pc.pos, I = pc.idx, out = [];
  const at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  for (let t = 0; t < I.length; t += 3) {
    const a = at(I[t]), b = at(I[t + 1]), c = at(I[t + 2]);
    const n = cross(sub(b, a), sub(c, a));
    if (len(n) > 1e-12) out.push({ a, b, c, n: norm(n) });
  }
  return out;
}
/** Is p on the triangle (within eps of its plane, inside it with eps to spare)? */
function onTri(p, T, eps) {
  if (Math.abs(dot(sub(p, T.a), T.n)) > eps) return false;
  for (const [u, v] of [[T.a, T.b], [T.b, T.c], [T.c, T.a]]) {
    // (the edge's inward normal in the plane: p's distance outside the triangle across it)
    const inward = norm(cross(T.n, sub(v, u)));
    if (dot(sub(p, u), inward) < -eps) return false;
  }
  return true;
}
/**
 * The joints where placed pieces meet ([{ pos, idx }], in one frame: the world's): an edge of one lying on the other's
 * surface (within eps). Two kinds: flat (a face of each in one plane, end to end: two wall pieces, a jamb against the
 * head of a frame) a strip across the joint in that plane; folded (one stands on the other's face: a frame on the wall)
 * a strip half up the one's side, half on the other's face, the grime in the corner. The far side must lie on the other
 * piece (no strip over an opening). → strips (the 'seam' cell), or null.
 */
export function seamStrips(pieces, { eps = RULES.seam.eps, width = RULES.seam.width, minLength = RULES.seam.minLength, offset = RULES.strip.offset, tile = RULES.strip.tile, seed = RULES.rule.seed, tint = '#ffffff', opacity = 1 } = {}) {
  const P = pieces.filter((p) => p?.pos?.length && p?.idx?.length).map((p) => {
    const T = trisOf(p);
    // (its triangles by facing: a kit piece's faces are cut into many quads, WP-EDGEKIT; an edge is tried against each facing once)
    const F = [];
    for (const t of T) {
      const f = F.find((q) => dot(q.n, t.n) > 0.99);
      f ? f.T.push(t) : F.push({ n: t.n, T: [t] });
    }
    return { ...p, B: boundsOf(p.pos), T, F, E: meshEdges(p) };
  });
  const seen = new Set();
  const segs = [];
  const qk = (p) => p.map((v) => Math.round(v / (eps * 2))).join(',');
  const overlap = (A, B) => [0, 1, 2].every((k) => A.mn[k] <= B.mx[k] + eps && B.mn[k] <= A.mx[k] + eps);
  const inside = (p, b) => [0, 1, 2].every((k) => p[k] >= b.mn[k] - eps && p[k] <= b.mx[k] + eps);
  for (const A of P)
    for (const B of P) {
      // (pieces of one group, the wall's round a window, have no seams between them)
      if (A === B || (A.group != null && A.group === B.group) || !overlap(A.B, B.B)) continue;
      const onB = (p, n) => B.F.some((f) => dot(f.n, n) > 0.98 && f.T.some((T) => dot(T.n, n) > 0.99 && onTri(p, T, eps)));
      for (const e of A.E) {
        if (e.len < minLength) continue;
        const mid = mul(add(e.a, e.b), 0.5);
        // (an edge outside B's box lies on none of its faces)
        if (!inside(e.a, B.B) || !inside(e.b, B.B)) continue;
        // (B's faces the edge lies on: each of its ends and its middle on a triangle of that facing, not one triangle:
        // a face of two triangles has its diagonal across the edge)
        const nBs = [];
        for (const f of B.F) if (!nBs.some((n) => dot(n, f.n) > 0.99) && onB(e.a, f.n) && onB(e.b, f.n) && onB(mid, f.n)) nBs.push(f.n);
        if (!nBs.length) continue;
        const key = [qk(e.a), qk(e.b)].sort().join('|');
        if (seen.has(key)) continue;
        const step = Math.min(width, e.len) * 0.5;
        let seg = null;
        // flat: one of A's faces in the plane of one of B's, facing the same way
        for (const [n, t, h] of [[e.na, e.ta, e.ha], [e.nb, e.tb, e.hb]]) {
          if (seg || !nBs.some((q) => dot(q, n) > 0.99)) continue;
          if (!onB(add(mid, mul(t, -step)), n)) continue;
          const w = Math.min(width, RULES.strip.share * h);
          seg = { a: e.a, b: e.b, na: n, nb: n, ta: t, tb: mul(t, -1), wa: w, wb: width, cell: 'seam' };
        }
        // folded: A stands on B's face; its side up from the corner, B's face out from it
        if (!seg)
          for (const [n, t, h] of [[e.na, e.ta, e.ha], [e.nb, e.tb, e.hb]]) {
            if (seg || nBs.some((q) => dot(q, n) < -0.9)) continue;
            const nB = nBs.find((q) => Math.abs(dot(q, n)) < 0.3);
            if (!nB) continue;
            const ed = norm(sub(e.b, e.a));
            let d2 = norm(cross(nB, ed));
            if (dot(d2, n) < 0) d2 = mul(d2, -1);
            if (!onB(add(mid, mul(d2, step)), nB)) continue;
            seg = { a: e.a, b: e.b, na: n, nb: nB, ta: t, tb: d2, wa: Math.min(width, RULES.strip.share * h), wb: width, cell: 'seam' };
          }
        if (!seg) continue;
        seen.add(key);
        seg.u0 = Math.floor(hashAt(mid, seed, 3) * 16) / 4;
        segs.push(seg);
      }
    }
  return segs.length ? buildStrips(segs, { offset, tile, tint, opacity }) : null;
}

/* ---------------- the atlas ---------------- */
/** Value noise tiling every `period` along x (0..1). */
function tnoise(x, y, period, seed) {
  const h = (i, j) => hashAt([((i % period) + period) % period, j, 0], seed, 11);
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
/** Two octaves of it (the second at twice the frequency, its period twice). */
const tfbm = (x, y, period, seed) => (tnoise(x, y, period, seed) * 2 + tnoise(x * 2, y * 2, period * 2, seed + 1)) / 3;
const hexRgb = (h) => {
  const v = parseInt(String(h).replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};

/**
 * The decal atlas made from the file's numbers (no hand-painted image): w wide, one cell of h rows a kind, one above the
 * other (EDGE_CELLS' order), each tiling along x (the edge). Per texel: colour (sRGB) and alpha, a height whose slopes
 * make the normal (tangent space: x along the edge, y across), roughness (G) and metalness (B) packed as glTF's.
 * → { w, h, color, normal, packed (RGBA bytes, rows from the top), cells ({ name: [v0, v1] }) }.
 */
export function edgeAtlas(rules = RULES) {
  const A = rules.atlas, W = A.w, CH = A.h, H = CH * EDGE_CELLS.length, N = W * H;
  const color = new Uint8ClampedArray(N * 4), normal = new Uint8ClampedArray(N * 4), packed = new Uint8ClampedArray(N * 4);
  const hgt = new Float32Array(N), relief = new Float32Array(N);
  EDGE_CELLS.forEach((name, ci) => {
    const C = A.cells[name];
    const col = hexRgb(C.color), under = hexRgb(C.under ?? C.color);
    const ns = C.noise ?? 8, period = Math.max(1, Math.round(W / ns));
    // (the dents' places along the cell: seeded, the same each time)
    const dents = name === 'dents' ? Array.from({ length: C.count ?? 6 }, (_, k) => [hashAt([k, ci, 0], A.seed, 21) * W, 0.5 + (hashAt([k, ci, 0], A.seed, 22) - 0.5) * C.reach, (0.35 + hashAt([k, ci, 0], A.seed, 23) * 0.65) * CH * C.reach * 0.5]) : [];
    for (let y = ci * CH; y < (ci + 1) * CH; y++) {
      const across = Math.max(0, Math.min(1, (y - ci * CH - A.pad) / (CH - 2 * A.pad)));
      const d = Math.abs(across - 0.5) * 2; // (0 at the edge, 1 at the strip's rims)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const n = tfbm(x / ns, (y - ci * CH) / ns, period, A.seed + ci * 13);
        let a = 0, h = 0, mix = 0;
        switch (name) {
          case 'chips': {
            // chipped paint: ragged flakes off the edge, the bare under-colour at their core
            const reach = C.reach * (0.25 + n * 1.3);
            a = 1 - smooth(reach * 0.85, reach, d);
            mix = 1 - smooth(0, reach * 0.6, d);
            h = -a;
            break;
          }
          case 'bevel':
            // a bevel's highlight: a rounded profile across the edge, brightest on it
            a = 1 - smooth(0, C.reach, d);
            h = Math.max(0, 1 - (d / C.reach) ** 2);
            break;
          case 'grime': {
            const reach = C.reach * (0.45 + n * 0.9);
            a = (1 - smooth(0, reach, d)) * (0.6 + n * 0.4);
            break;
          }
          case 'dents': {
            for (const [dx, dv, r] of dents) {
              let ex = Math.abs(x - dx);
              ex = Math.min(ex, W - ex);
              const q = Math.hypot(ex, (across - dv) * CH) / r;
              if (q < 1) (a = Math.max(a, 1 - q * q)), (h = Math.min(h, -(1 - q * q)));
            }
            a *= 0.6 + n * 0.4;
            break;
          }
          case 'seam': {
            const reach = C.reach * (0.6 + n * 0.5);
            a = 1 - smooth(0, reach, d);
            h = -(1 - smooth(0, reach * 0.5, d));
            break;
          }
        }
        a = Math.max(0, Math.min(1, a)) * C.alpha;
        for (let k = 0; k < 3; k++) color[i * 4 + k] = Math.round(col[k] + (under[k] - col[k]) * mix);
        color[i * 4 + 3] = Math.round(a * 255);
        hgt[i] = h;
        relief[i] = C.relief ?? 0;
        packed[i * 4] = 255;
        packed[i * 4 + 1] = Math.round(C.rough * 255);
        packed[i * 4 + 2] = Math.round(C.metal * 255);
        packed[i * 4 + 3] = 255;
      }
    }
  });
  // the normal from the height's slopes, within each cell (x wraps: it tiles)
  for (let y = 0; y < H; y++) {
    const c0 = Math.floor(y / CH) * CH;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const xl = y * W + ((x + W - 1) % W), xr = y * W + ((x + 1) % W);
      const yu = Math.max(c0, y - 1) * W + x, yd = Math.min(c0 + CH - 1, y + 1) * W + x;
      const k = relief[i] * 2;
      let nx = -(hgt[xr] - hgt[xl]) * k, ny = (hgt[yd] - hgt[yu]) * k, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      normal[i * 4] = Math.round(((nx / l) * 0.5 + 0.5) * 255);
      normal[i * 4 + 1] = Math.round(((ny / l) * 0.5 + 0.5) * 255);
      normal[i * 4 + 2] = Math.round(((nz / l) * 0.5 + 0.5) * 255);
      normal[i * 4 + 3] = 255;
    }
  }
  return { w: W, h: H, color, normal, packed, cells: atlasCells(rules) };
}

/* ---------------- drawn near only ---------------- */
/** The quality's tier of the edge decals ({ on, far, fade }; render/quality.js TIER_SECTIONS.edgeDecals). */
export const edgeTierOf = (name) => RULES.tiers[name] ?? RULES.tiers.high;
/** Are an object's strips drawn, its nearest point dist − radius m from the eye? (off on a tier without them) */
export function edgeDecalShown(dist, radius, tier) {
  const T = tier ?? RULES.tiers.high;
  return !!T.on && T.far > 0 && dist - radius < T.far;
}
