/**
 * Skin weights made, painted and kept (FEAT-175): the influence of each bone of a skeleton (rig/rigSkeleton.js) on
 * each vertex of a skinned mesh, four bones a vertex at most, their weights adding up to 1. The Rig's Skeleton & IK
 * paints them with a brush (rig/weightPaint.js on the stage: pick a bone, then add, subtract, smooth or normalize
 * its influence round where the brush is), shows them as a heat colour (blue none … red all), and saves them with
 * the rig file (its `weights`).
 *
 *   boneSegments(skeleton)                        → [{ name, a, b }] each bone from its pivot to its tip (object frame)
 *   autoWeights(pos, segments, { falloff })       → skin: each vertex to its nearest bones (inverse square of the distance)
 *   paintWeights(skin, pos, { bone, center, radius, strength, mode, falloff })  → how many vertices it changed
 *   normalizeSkin(skin)                           → the skin, each vertex's weights adding up to 1
 *   heatColours(skin, bone, out?)                 → Float32Array rgb a vertex: that bone's weight as a heat colour
 *   weightSummary(skin, names)                    → { bone: vertices it holds most of }
 *   encodeWeights(skin, names, { pos })           → { count, bones, q, points, data }: by the mesh's points (their places kept)
 *   decodeWeights(section, names, { pos })        → { skin, missed }: each vertex the nearest kept point's (bones by name)
 *   skinOf(pos, skeleton, names, section)         → { skin, fromFile }: the kept weights, by nearness where none is kept
 *
 * A skin: { n, index: Uint16Array(n·4), weight: Float32Array(n·4) } (the skinIndex and skinWeight of three.js). The
 * weights are kept by the mesh's points with their places: a mesh read in node and the same mesh drawn in the
 * browser, whose vertices may come in another order or split along their normals, take the same weights.
 * Pure: no three.js, no DOM.
 */
export const PAINT_MODES = ['add', 'subtract', 'smooth', 'normalize'];
export const PAINT_FALLOFFS = ['smooth', 'linear', 'constant'];
const MIN_W = 1 / 255;

/* ---------------------------------------------------------------- the bones as segments */
/**
 * A skeleton's bones as segments in the object's frame: from its pivot (frame 'parent': in its parent's frame, added
 * up the parents; else the object's) to its tip (its own `tip`, from its pivot), else the middle of its children's
 * pivots, else its pivot (a point).
 */
export function boneSegments(skeleton) {
  const bones = skeleton?.bones ?? [];
  const by = new Map(bones.map((b) => [b.name, b]));
  const head = new Map();
  const at = (b, depth = 0) => {
    if (head.has(b.name)) return head.get(b.name);
    const p = b.pivot ?? [0, 0, 0];
    const par = skeleton?.frame === 'parent' && b.parent && by.has(b.parent) && depth < 64 ? at(by.get(b.parent), depth + 1) : [0, 0, 0];
    const h = [par[0] + p[0], par[1] + p[1], par[2] + p[2]];
    head.set(b.name, h);
    return h;
  };
  for (const b of bones) at(b);
  return bones.map((b) => {
    const a = head.get(b.name);
    let tip = null;
    if (Array.isArray(b.tip)) tip = [a[0] + b.tip[0], a[1] + b.tip[1], a[2] + b.tip[2]];
    else {
      const kids = bones.filter((c) => c.parent === b.name).map((c) => head.get(c.name)).filter((h) => h[0] !== a[0] || h[1] !== a[1] || h[2] !== a[2]);
      if (kids.length) tip = [0, 1, 2].map((k) => kids.reduce((s, h) => s + h[k], 0) / kids.length);
    }
    return { name: b.name, a, b: tip ?? a.slice() };
  });
}

/** The squared distance from p to the segment a–b. */
function segDist2(px, py, pz, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const L = dx * dx + dy * dy + dz * dz;
  let t = L > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = a[0] + dx * t - px, y = a[1] + dy * t - py, z = a[2] + dz * t - pz;
  return x * x + y * y + z * z;
}

/* ---------------------------------------------------------------- a skin */
export const emptySkin = (n) => ({ n, index: new Uint16Array(n * 4), weight: new Float32Array(n * 4) });

/** A vertex's influences written back: the four largest kept, the rest dropped, scaled to add up to 1 (none: wholly to bone 0). */
function writeVertex(skin, v, pairs) {
  pairs.sort((p, q) => q[1] - p[1]);
  let sum = 0;
  const n = Math.min(4, pairs.length);
  for (let k = 0; k < n; k++) if (pairs[k][1] >= MIN_W) sum += pairs[k][1];
  for (let k = 0; k < 4; k++) {
    const ok = k < n && pairs[k][1] >= MIN_W && sum > 0;
    skin.index[v * 4 + k] = ok ? pairs[k][0] : 0;
    skin.weight[v * 4 + k] = ok ? pairs[k][1] / sum : 0;
  }
  if (!(sum > 0)) skin.weight[v * 4] = 1;
}
/** A vertex's influences as [[bone, weight]] (each bone once). */
function readVertex(skin, v) {
  const out = [];
  for (let k = 0; k < 4; k++) {
    const w = skin.weight[v * 4 + k];
    if (!(w > 0)) continue;
    const b = skin.index[v * 4 + k];
    const e = out.find((p) => p[0] === b);
    if (e) e[1] += w;
    else out.push([b, w]);
  }
  return out;
}

/**
 * Each vertex (pos: xyz) to its nearest bones: the inverse of its squared distance to each bone's segment to the power
 * `falloff` (2 by default: a joint shared, a bone's middle its own), the four largest kept, normalized.
 */
export function autoWeights(pos, segments, { falloff = 2, near = 1e-6 } = {}) {
  const n = Math.floor(pos.length / 3);
  const skin = emptySkin(n);
  const m = segments.length;
  const d = new Float64Array(m);
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    for (let j = 0; j < m; j++) d[j] = segDist2(x, y, z, segments[j].a, segments[j].b);
    const pairs = [];
    for (let j = 0; j < m; j++) pairs.push([j, 1 / (d[j] + near) ** falloff]);
    writeVertex(skin, v, pairs);
  }
  return skin;
}

/** Each vertex's weights adding up to 1 (the four largest, a weight under 1/255 dropped). */
export function normalizeSkin(skin) {
  for (let v = 0; v < skin.n; v++) writeVertex(skin, v, readVertex(skin, v));
  return skin;
}

/** How much of the brush a vertex at squared distance d2 gets (1 at its centre, 0 at its rim). */
function brushK(d2, r2, falloff) {
  if (d2 > r2) return 0;
  if (falloff === 'constant') return 1;
  const t = 1 - Math.sqrt(d2 / r2);
  return falloff === 'linear' ? t : t * t * (3 - 2 * t);
}

/**
 * One dab of the brush, in place: the vertices within radius of center (the mesh's frame) and their bone `bone`
 * (its index): add raises its weight toward 1 by strength × the brush (the others lowered to make room), subtract
 * lowers it (what it gave up shared by the others; a vertex it held alone given to `fallback`, its parent's), smooth
 * blends each vertex's weights toward the brush's mean (every bone's), normalize keeps them adding up to 1.
 * → how many vertices changed.
 */
export function paintWeights(skin, pos, { bone = 0, center = [0, 0, 0], radius = 0.05, strength = 0.5, mode = 'add', falloff = 'smooth', fallback = 0 } = {}) {
  const r2 = radius * radius;
  const hit = [];
  for (let v = 0; v < skin.n; v++) {
    const dx = pos[v * 3] - center[0], dy = pos[v * 3 + 1] - center[1], dz = pos[v * 3 + 2] - center[2];
    const k = brushK(dx * dx + dy * dy + dz * dz, r2, falloff);
    if (k > 0) hit.push([v, k * Math.min(1, Math.max(0, strength))]);
  }
  if (!hit.length) return 0;
  if (mode === 'smooth') {
    // (the brush's mean of every bone's weight, weighted by the brush)
    const mean = new Map();
    let tot = 0;
    for (const [v, k] of hit) {
      for (const [b, w] of readVertex(skin, v)) mean.set(b, (mean.get(b) ?? 0) + w * k);
      tot += k;
    }
    for (const [b, w] of mean) mean.set(b, w / tot);
    for (const [v, k] of hit) {
      const cur = new Map(readVertex(skin, v));
      const bones = new Set([...cur.keys(), ...mean.keys()]);
      writeVertex(skin, v, [...bones].map((b) => [b, (1 - k) * (cur.get(b) ?? 0) + k * (mean.get(b) ?? 0)]));
    }
    return hit.length;
  }
  for (const [v, k] of hit) {
    const pairs = readVertex(skin, v);
    if (mode === 'normalize') {
      writeVertex(skin, v, pairs);
      continue;
    }
    const e = pairs.find((p) => p[0] === bone);
    const w0 = e ? e[1] : 0;
    const w1 = mode === 'subtract' ? w0 * (1 - k) : w0 + (1 - w0) * k;
    const rest = pairs.filter((p) => p[0] !== bone);
    const restSum = rest.reduce((s, p) => s + p[1], 0);
    if (mode === 'subtract' && restSum <= 0) {
      // (it held the vertex alone: what it gives up goes to its fallback bone)
      writeVertex(skin, v, [[bone, w1], [fallback === bone ? 0 : fallback, w0 - w1]]);
      continue;
    }
    const scale = restSum > 0 ? Math.max(0, 1 - w1) / restSum : 0;
    writeVertex(skin, v, [[bone, w1], ...rest.map(([b, w]) => [b, w * scale])]);
  }
  return hit.length;
}

/** That bone's weight a vertex (0..1). */
export function boneWeight(skin, v, bone) {
  let w = 0;
  for (let k = 0; k < 4; k++) if (skin.index[v * 4 + k] === bone) w += skin.weight[v * 4 + k];
  return w;
}
/** A heat colour of 0..1: blue (none), cyan, green, yellow, red (all). */
export function heat(w, out = [0, 0, 0], o = 0) {
  const t = Math.min(1, Math.max(0, w)) * 4;
  const seg = Math.min(3, Math.floor(t)), f = t - seg;
  const C = [[0.05, 0.1, 0.6], [0, 0.75, 0.9], [0.1, 0.85, 0.15], [1, 0.9, 0], [1, 0.1, 0.05]];
  for (let k = 0; k < 3; k++) out[o + k] = C[seg][k] + (C[seg + 1][k] - C[seg][k]) * f;
  return out;
}
/** Every vertex's colour by that bone's weight (rgb, 0..1). */
export function heatColours(skin, bone, out = new Float32Array(skin.n * 3)) {
  for (let v = 0; v < skin.n; v++) heat(boneWeight(skin, v, bone), out, v * 3);
  return out;
}
/** How many vertices each bone holds most of: { name: count }. */
export function weightSummary(skin, names = []) {
  const out = Object.fromEntries(names.map((n) => [n, 0]));
  for (let v = 0; v < skin.n; v++) {
    let best = 0, bw = -1;
    for (let k = 0; k < 4; k++) if (skin.weight[v * 4 + k] > bw) (bw = skin.weight[v * 4 + k]), (best = skin.index[v * 4 + k]);
    const name = names[best] ?? String(best);
    out[name] = (out[name] ?? 0) + 1;
  }
  return out;
}

/* ---------------------------------------------------------------- kept in the rig file */
const b64 = (u8) => {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(String(s), 'base64'));
  const t = atob(String(s));
  const u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u;
};

/**
 * A mesh's distinct points, by place (rounded to q m): of[v] the point vertex v is, at[p] the first vertex at point p.
 * Vertices split along their normals (the same place) are one point.
 */
export function distinctPoints(pos, q = 1e-5) {
  const n = Math.floor(pos.length / 3);
  const map = new Map();
  const of = new Uint32Array(n);
  const at = [];
  for (let v = 0; v < n; v++) {
    const k = `${Math.round(pos[v * 3] / q)},${Math.round(pos[v * 3 + 1] / q)},${Math.round(pos[v * 3 + 2] / q)}`;
    let p = map.get(k);
    if (p === undefined) map.set(k, (p = at.length)), at.push(v);
    of[v] = p;
  }
  return { of, at, count: at.length };
}

/**
 * The skin as the rig file keeps it, by the mesh's points (pos: its vertices' bind places, in the object's frame):
 * { count, bones (names, by the skin's index), q (m a unit), points (base64: each point's place, three int16 in units
 * of q), data (base64: each point's four bones, then its four weights × 255, a byte each) }. Read back onto any mesh
 * of that object (its vertices in another order, split or not, drawn by another loader): each vertex takes the
 * weights of the point nearest it.
 */
export function encodeWeights(skin, names, { pos } = {}) {
  if (names.length > 255) throw new Error('At most 255 bones are kept in a rig file’s weights');
  if (!pos || pos.length < skin.n * 3) throw new Error('encodeWeights: the mesh’s places (pos) are needed');
  const P = distinctPoints(pos);
  let big = 1e-6;
  for (let i = 0; i < skin.n * 3; i++) big = Math.max(big, Math.abs(pos[i]));
  // (a unit small enough to tell the points apart, large enough to fit the object in int16)
  const q = Math.max(1e-5, Math.ceil((big / 32000) * 1e6) / 1e6);
  const pts = new Int16Array(P.count * 3);
  const u = new Uint8Array(P.count * 8);
  for (let p = 0; p < P.count; p++) {
    const v = P.at[p];
    for (let k = 0; k < 3; k++) pts[p * 3 + k] = Math.round(pos[v * 3 + k] / q);
    // (the weights rounded to bytes so that they still add up to 255)
    const w = [0, 1, 2, 3].map((k) => skin.weight[v * 4 + k] * 255);
    const r = w.map(Math.floor);
    let left = 255 - r.reduce((s, x) => s + x, 0);
    const byFrac = [0, 1, 2, 3].sort((a, b) => w[b] - r[b] - (w[a] - r[a]));
    for (const k of byFrac) if (left > 0 && w[k] > 0) r[k]++, left--;
    for (let k = 0; k < 4; k++) {
      u[p * 8 + k] = r[k] ? skin.index[v * 4 + k] : 0;
      u[p * 8 + 4 + k] = r[k];
    }
  }
  return { count: P.count, bones: names.slice(), q, points: b64(new Uint8Array(pts.buffer)), data: b64(u) };
}

/**
 * A rig file's weights back as a skin of a mesh (pos: its vertices' bind places), each vertex the weights of the
 * kept point nearest it (within `reach` m, else by nearness to its bones: null weights there, see `missed`), its
 * bones matched by name to `names` (the skeleton's now: a bone renamed or deleted since lets its weight go to the
 * others). → { skin, missed } or null (no weights, or not readable).
 */
export function decodeWeights(section, names, { pos, reach = 0.01 } = {}) {
  if (!section?.data || !section?.points || !Array.isArray(section.bones) || !pos) return null;
  const u = unb64(section.data);
  const pb = unb64(section.points);
  const count = Math.floor(u.length / 8);
  if (count !== section.count || pb.length !== count * 6) return null;
  const pts = new Int16Array(pb.buffer, pb.byteOffset, count * 3);
  const q = +section.q || 1e-4;
  // (the kept points in a grid of cells of `reach`: a vertex looks in its cell and the 26 round it)
  const cell = Math.max(reach, q * 4);
  const grid = new Map();
  const ck = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let p = 0; p < count; p++) {
    const k = ck(pts[p * 3] * q, pts[p * 3 + 1] * q, pts[p * 3 + 2] * q);
    (grid.get(k) ?? grid.set(k, []).get(k)).push(p);
  }
  const map = section.bones.map((b) => names.indexOf(b));
  const n = Math.floor(pos.length / 3);
  const skin = emptySkin(n);
  let missed = 0;
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let best = -1, bd = Infinity;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          for (const p of grid.get(`${cx + i},${cy + j},${cz + k}`) ?? []) {
            const d = (pts[p * 3] * q - x) ** 2 + (pts[p * 3 + 1] * q - y) ** 2 + (pts[p * 3 + 2] * q - z) ** 2;
            if (d < bd) (bd = d), (best = p);
          }
    if (best < 0 || bd > reach * reach) {
      missed++;
      skin.weight[v * 4] = 0;
      continue;
    }
    const pairs = [];
    for (let k = 0; k < 4; k++) {
      const w = u[best * 8 + 4 + k];
      const b = map[u[best * 8 + k]];
      if (w && b >= 0) pairs.push([b, w / 255]);
    }
    writeVertex(skin, v, pairs);
  }
  return { skin, missed };
}

/**
 * The weights of a mesh: the kept ones (decodeWeights) where the file has them, by nearness (autoWeights) for the
 * vertices it does not (a mesh changed since); none kept: all by nearness. → { skin, fromFile (share of the vertices
 * the file gave) }.
 */
export function skinOf(pos, skeleton, names, section = null) {
  const segs = boneSegments(skeleton);
  const D = section ? decodeWeights(section, names, { pos }) : null;
  if (!D) return { skin: autoWeights(pos, segs), fromFile: 0 };
  const n = D.skin.n;
  if (D.missed) {
    const A = autoWeights(pos, segs);
    for (let v = 0; v < n; v++)
      if (!(D.skin.weight[v * 4] + D.skin.weight[v * 4 + 1] + D.skin.weight[v * 4 + 2] + D.skin.weight[v * 4 + 3] > 0)) {
        D.skin.index.set(A.index.subarray(v * 4, v * 4 + 4), v * 4);
        D.skin.weight.set(A.weight.subarray(v * 4, v * 4 + 4), v * 4);
      }
  }
  return { skin: D.skin, fromFile: n ? 1 - D.missed / n : 0 };
}
