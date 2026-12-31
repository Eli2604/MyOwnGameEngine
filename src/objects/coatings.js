/**
 * An object's coatings (FEAT-309, WP-OBRUSH): 🌿 Ivy and 🪨 Boulders painted on an object in the 📦 Objects
 * editor (objects/coatingPanel.js), each a look and a behaviour, saved with the object (its entry's `coatings`)
 * so every copy of it, wherever it is placed, has both.
 *
 *  - The look: a material layer of the painted regions (objects/materialLayers.js), made from a built-in look of
 *    the material browser (the rules' `look`: Moss for ivy, Rock for boulders; no material of its own), its mask
 *    the dabs painted. The layer carries `coat: { kind, seed, n }`: the dabs' normals beside its mask's strokes.
 *  - Only where the brush passed (FEAT-326, WP-COAT2): every part of a coating is built from its dabs alone (the
 *    climb faces from the painted cells of a wall, the leaves in the dabs' discs, the boulders at the dabs), never
 *    from the object's bounds or all its faces.
 *  - The behaviour, read from the entry when the object is built (library/models/imported.json), or from a scene's copy of
 *    any object (its `coatings`, brushed in Edit world: editor/coatBrush.js; the voxelizer's withCoatings):
 *      ivy       climbable: the painted wall patches become climb faces (models/climbRock.js records with
 *                `coating: 'ivy'`; no ivy grown over the face), their holds found by the existing hold interface
 *                (extractHolds / climbAI holdsOf / climbLanes); its stems and leaves on the dabs (ivyGrowth,
 *                the built object's `ivy`: world.ivy, render/ivy.js);
 *      boulders  collision and cover: stone boulders (the boulder model's lumps, library/models/boulder.json) where painted: on the ground
 *                against a wall painted low down, set into it higher up, on its painted tops; its own voxels.
 *
 * Old painted ivy and boulders (a place's surfacePaint ivy strokes, boulder objects, a terrain's ivy cells)
 * are not touched: they load and build as before (world/gen/terrain/surfacePaint.js, world/gen/terrain/ivyPaint.js).
 * The numbers: src/files/rules/coatings.json. No DOM, no three.js: test/coatings.test.js.
 *
 *   COAT_KINDS, COAT_RULES
 *   normalizeCoatings(list)          an entry's coatings cleaned ([] none)
 *   coatingsFromRegions(regions)     the coatings the regions' coat layers say (what the entry keeps)
 *   addCoatDab(layer, p, n, r)       a dab on a coat layer (a new layer); eraseCoatDabs(layer, p, r)
 *   bestRect(g, nu, nv, …)           the largest filled rectangle of a grid within sizes
 *   wallPatches(dabs, R)             the painted wall patches (near-vertical, grouped by facing and plane, the painted cells only)
 *   ivyGrowth(coating, k)            the ivy's stems and leaves on the dabs ({ vines })
 *   ivyClimbFaces(coating, k)        climbRocks records of an ivy coating (k: the placed scale)
 *   boulderPrims(coating, k, ground) the boulders' prims of a boulders coating
 *   coatingsBuild(list, k, ground)   { prims, climbRocks, ivy } of coatings; coatingBuild(E, k) an entry's
 *   withCoatings(built, list)        a built object with a scene copy's coatings added
 *   addCoatingDabs, eraseCoatingDabs, coatStroke(list, frame, kind, pts, r), toObjectFrame, dirToObjectFrame
 */
import RULES from '../files/rules/coatings.json' with { type: 'json' };
import { rockSpec } from '../models/climbRock.js';
import { fileModel } from '../models/fileModel.js';
// (the boulder's model file, public/library/models/boulder.json: WP-MODELFILES5; made when first asked for, after the model
// files are read: this module is imported while they are)
let BOULDER = null;
const boulder = { build: (p, ctx) => (BOULDER ??= fileModel('boulder')).build(p, ctx) };
import { mulberry32 } from '../sim/rng.js';

export const COAT_RULES = RULES;
export const COAT_KINDS = ['ivy', 'boulders'];

const r3 = (v) => Math.round(v * 1000) / 1000;
const fin = (a, n) => Array.isArray(a) && a.length >= n && a.slice(0, n).every((x) => Number.isFinite(+x));

/** One coating cleaned (null: not one). */
export function normalizeCoating(c) {
  if (!c || !COAT_KINDS.includes(c.kind)) return null;
  const dabs = (Array.isArray(c.dabs) ? c.dabs : [])
    .filter((d) => fin(d, 7))
    .slice(-RULES.maxDabs)
    .map((d) => {
      const l = Math.hypot(+d[3], +d[4], +d[5]) || 1;
      return [r3(+d[0]), r3(+d[1]), r3(+d[2]), r3(d[3] / l), r3(d[4] / l), r3(d[5] / l), r3(Math.max(0.005, Math.min(5, +d[6])))];
    });
  if (!dabs.length) return null;
  return { kind: c.kind, seed: Math.max(1, Math.round(Number.isFinite(+c.seed) ? +c.seed : 1)), dabs };
}
/** An entry's coatings cleaned: one per kind at most. */
export function normalizeCoatings(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    const n = normalizeCoating(c);
    if (!n) continue;
    const had = out.find((q) => q.kind === n.kind);
    if (had) had.dabs = [...had.dabs, ...n.dabs].slice(-RULES.maxDabs);
    else out.push(n);
  }
  return out;
}

/** The coatings the regions' coat layers say (a layer's mask strokes and its coat's normals), one per kind. */
export function coatingsFromRegions(regions) {
  const list = [];
  for (const r of regions ?? [])
    for (const l of r?.layers ?? []) {
      if (!l?.coat || !COAT_KINDS.includes(l.coat.kind)) continue;
      const S = l.mask?.strokes ?? [], N = l.coat.n ?? [];
      const dabs = S.map((s, i) => [s[0], s[1], s[2], ...(fin(N[i], 3) ? N[i] : [0, 0, 1]), s[3]]);
      list.push({ kind: l.coat.kind, seed: l.coat.seed ?? 1, dabs });
    }
  return normalizeCoatings(list);
}

/** A dab on a coat layer: its point p and radius r in the mask's strokes, its normal n beside them. → a new layer. */
export function addCoatDab(layer, p, n, r) {
  const S = [...(layer.mask?.strokes ?? []), [r3(p[0]), r3(p[1]), r3(p[2]), r3(r), 1]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  const N = [...(layer.coat?.n ?? []), [r3(n[0] / l), r3(n[1] / l), r3(n[2] / l)]];
  const cut = Math.max(0, S.length - RULES.maxDabs);
  return { ...layer, mask: { ...layer.mask, src: 'paint', strokes: S.slice(cut) }, coat: { ...layer.coat, n: N.slice(cut) } };
}
/** The dabs of a coat layer within r of p taken away. → a new layer (its strokes may be none). */
export function eraseCoatDabs(layer, p, r) {
  const S = layer.mask?.strokes ?? [], N = layer.coat?.n ?? [];
  const keep = S.map((s, i) => i).filter((i) => Math.hypot(S[i][0] - p[0], S[i][1] - p[1], S[i][2] - p[2]) > r);
  return { ...layer, mask: { ...layer.mask, strokes: keep.map((i) => S[i]) }, coat: { ...layer.coat, n: keep.map((i) => N[i] ?? [0, 0, 1]) } };
}

/**
 * The largest filled rectangle of a grid (cell (i, j) at g[i + nu * j], 1 filled) whose width w (columns) and
 * height h (rows) lie within [minW, maxW] and [minH, maxH]: the histogram method row by row, each maximal
 * rectangle clipped to the maximum and checked against the minimum. → { i, j, w, h } (i, j its lowest cell) or null.
 */
export function bestRect(g, nu, nv, minW, minH, maxW, maxH) {
  const H = new Int32Array(nu);
  let best = null, area = 0;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) H[i] = g[i + nu * j] ? H[i] + 1 : 0;
    const st = [];
    for (let i = 0; i <= nu; i++) {
      const hi = i < nu ? H[i] : 0;
      while (st.length && H[st[st.length - 1]] >= hi) {
        const hh = H[st.pop()];
        const left = st.length ? st[st.length - 1] + 1 : 0;
        const w = Math.min(maxW, i - left), h = Math.min(maxH, hh);
        if (w >= minW && h >= minH && w * h > area) (area = w * h), (best = { i: left, j: j - h + 1, w, h });
      }
      st.push(i);
    }
  }
  return best;
}

/**
 * The painted wall patches (FEAT-326: only where the brush went): the dabs on near-vertical surfaces
 * (|ny| < R.maxNormalY), grouped by the way they face (R.binDeg) and their plane (R.binDepth); each group's
 * dabs laid on a grid of the wall (R.cell m: a cell is painted when its middle is inside a dab's disc), and the
 * painted cells cut into filled rectangles, the largest first, each at least R.minWidth × R.minHeight and at most
 * R.maxWidth × R.maxHeight (R.maxFaces at most a group). A cell the brush did not cover is in none: two strokes
 * apart on a wall are two patches, not one over the wall between them.
 * → [{ p (its foot's middle on the wall), heading (radians: its front, local +z, along the wall's normal), w, h, n }].
 */
export function wallPatches(dabs, R) {
  const step = (R.binDeg * Math.PI) / 180;
  const cell = R.cell ?? 0.2;
  const groups = new Map();
  for (const d of dabs) {
    const [x, y, z, nx, ny, nz, r] = d;
    if (Math.abs(ny) >= (R.maxNormalY ?? 0.5)) continue;
    const hb = Math.round(Math.atan2(nx, nz) / step);
    const hx = Math.sin(hb * step), hz = Math.cos(hb * step);
    const dist = x * hx + z * hz;
    const key = `${hb},${Math.round(dist / R.binDepth)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { hb, hx, hz, list: [] }));
    g.list.push({ x, y, z, r, dist });
  }
  const out = [];
  for (const g of groups.values()) {
    const ax = g.hz, az = -g.hx;
    let umin = Infinity, umax = -Infinity, ymin = Infinity, ymax = -Infinity, dsum = 0;
    for (const q of g.list) {
      q.u = q.x * ax + q.z * az;
      umin = Math.min(umin, q.u - q.r);
      umax = Math.max(umax, q.u + q.r);
      ymin = Math.min(ymin, q.y - q.r);
      ymax = Math.max(ymax, q.y + q.r);
      dsum += q.dist;
    }
    const nu = Math.max(1, Math.ceil((umax - umin) / cell)), nv = Math.max(1, Math.ceil((ymax - ymin) / cell));
    if (nu * nv > 4e6) continue;
    const grid = new Uint8Array(nu * nv);
    for (const q of g.list) {
      const i0 = Math.max(0, Math.floor((q.u - q.r - umin) / cell)), i1 = Math.min(nu - 1, Math.floor((q.u + q.r - umin) / cell));
      const j0 = Math.max(0, Math.floor((q.y - q.r - ymin) / cell)), j1 = Math.min(nv - 1, Math.floor((q.y + q.r - ymin) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) if (((umin + (i + 0.5) * cell - q.u) ** 2 + (ymin + (j + 0.5) * cell - q.y) ** 2) <= q.r * q.r) grid[i + nu * j] = 1;
    }
    const dm = dsum / g.list.length;
    const minW = Math.ceil(R.minWidth / cell - 1e-6), minH = Math.ceil(R.minHeight / cell - 1e-6);
    const maxW = Math.max(minW, Math.floor(R.maxWidth / cell)), maxH = Math.max(minH, Math.floor(R.maxHeight / cell));
    for (let f = 0; f < (R.maxFaces ?? 12); f++) {
      const b = bestRect(grid, nu, nv, minW, minH, maxW, maxH);
      if (!b) break;
      for (let j = b.j; j < b.j + b.h; j++) grid.fill(0, b.i + nu * j, b.i + b.w + nu * j);
      const u0 = umin + b.i * cell, w = b.w * cell, y0 = ymin + b.j * cell, h = b.h * cell;
      const uc = u0 + w / 2;
      const n = g.list.filter((q) => q.u >= u0 && q.u <= u0 + w && q.y >= y0 && q.y <= y0 + h).length;
      out.push({ p: [r3(g.hx * dm + ax * uc), r3(y0), r3(g.hz * dm + az * uc)], heading: r3(g.hb * step), w: r3(w), h: r3(h), n });
    }
  }
  return out;
}

/**
 * An ivy coating's climb faces: a plain easy face (models/climbRock.js rockSpec, its holds the climbing AI's) over
 * each painted wall patch (only the painted area: wallPatches), a little out from the wall, `coating: 'ivy'`
 * (render/climbRock.js draws no rock for it: the wall is the object's own). Its ivy is not grown over the face:
 * the leaves and stems are the dabs' own (ivyGrowth). k: the placed scale.
 */
export function ivyClimbFaces(c, k = 1) {
  const C = RULES.ivy.climb;
  const dabs = c.dabs.map((d) => [d[0] * k, d[1] * k, d[2] * k, d[3], d[4], d[5], d[6] * k]);
  return wallPatches(dabs, C).map((P, i) => {
    const seed = ((c.seed ?? 1) * 31 + i * 7) % 997 + 1;
    const spec = rockSpec({ kind: 'cliff', width: P.w, height: P.h, lean: 0, grade: C.grade, relief: 'plain', depth: 0.3, seed });
    const out = C.out;
    return { spec, coating: 'ivy', p: [r3(P.p[0] + Math.sin(P.heading) * out), P.p[1], r3(P.p[2] + Math.cos(P.heading) * out)], heading: P.heading };
  });
}

/**
 * An ivy coating's growth, only on the painted dabs (FEAT-326; render/ivy.js draws it from world.ivy, the
 * voxelizer puts it in the world's frame): a stem along each run of the stroke's dabs (a new stem where the next
 * dab is further than G.link of their radii or faces another way), leaves scattered in each dab's disc on the
 * surface, at most one per G.step cell. → { vines: [{ r, pts: [[x, y, z, nx, ny, nz]], leaves: [{ p, n, s, v, yaw }] }] }
 * in the object's frame (k: the placed scale).
 */
export function ivyGrowth(c, k = 1) {
  const G = RULES.ivy.growth, dens = RULES.ivy.density;
  const R = mulberry32(((c.seed ?? 1) * 40503 + 7) >>> 0);
  const used = new Set();
  const vines = [];
  let cur = null, last = null, nLeaves = 0;
  for (const d of c.dabs) {
    const p = [d[0] * k, d[1] * k, d[2] * k], n = [d[3], d[4], d[5]], r = d[6] * k;
    const far = !last || Math.hypot(p[0] - last.p[0], p[1] - last.p[1], p[2] - last.p[2]) > G.link * Math.max(r, last.r) || n[0] * last.n[0] + n[1] * last.n[1] + n[2] * last.n[2] < G.turn;
    if (far) vines.push((cur = { r: r3(G.stemR[0] + R() * (G.stemR[1] - G.stemR[0])), pts: [], leaves: [] }));
    last = { p, n, r };
    cur.pts.push([r3(p[0] + n[0] * G.out), r3(p[1] + n[1] * G.out), r3(p[2] + n[2] * G.out), n[0], n[1], n[2]]);
    // (the dab's disc on the surface: two directions across its normal)
    const up = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let t = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
    const tl = Math.hypot(...t) || 1;
    t = t.map((x) => x / tl);
    const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    const many = Math.max(1, Math.round(G.perDab * dens * Math.min(4, (r / G.step) ** 2)));
    for (let q = 0; q < many && nLeaves < G.maxLeaves; q++) {
      const a = R() * Math.PI * 2, s = Math.sqrt(R()) * r;
      const lp = [0, 1, 2].map((e) => p[e] + (t[e] * Math.cos(a) + b[e] * Math.sin(a)) * s);
      const key = `${Math.floor(lp[0] / G.step)},${Math.floor(lp[1] / G.step)},${Math.floor(lp[2] / G.step)}`;
      if (used.has(key)) continue;
      used.add(key);
      const off = G.leafOut[0] + R() * (G.leafOut[1] - G.leafOut[0]);
      cur.leaves.push({ p: lp.map((v, e) => r3(v + n[e] * off)), n: n.map(r3), s: r3(G.leafSize[0] + R() * (G.leafSize[1] - G.leafSize[0])), v: r3(R()), yaw: r3((R() - 0.5) * 2.8) });
      nLeaves++;
    }
  }
  return { vines };
}

/**
 * A boulders coating's boulders, only where painted: along the painted dabs every `every` m, a boulder
 * (the boulder model's lumps of a rock of the rules): on a painted top where it was painted; against a painted
 * wall low down (within footReach of the object's foot; ground: its lowest y) on the ground in front of it; higher
 * up a wall, set into the wall where it was painted. → prims in the object's frame (k: the placed scale).
 */
export function boulderPrims(c, k = 1, ground = 0) {
  const B = RULES.boulders;
  const R = mulberry32(((c.seed ?? 1) * 2654435761) >>> 0);
  const prims = [];
  let n = 0, last = null;
  for (const d of c.dabs) {
    if (n >= B.max) break;
    const p = [d[0] * k, d[1] * k, d[2] * k];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < B.every) continue;
    last = p;
    const size = B.size[0] + R() * (B.size[1] - B.size[0]);
    const rock = B.rocks[Math.floor(R() * B.rocks.length)];
    const top = d[4] >= B.onTopNormalY;
    const hl = Math.hypot(d[3], d[5]) || 1;
    const low = p[1] - ground <= B.footReach;
    const at = top ? p : low ? [p[0] + (d[3] / hl) * (size / 2 + B.gap), ground, p[2] + (d[5] / hl) * (size / 2 + B.gap)] : [p[0] + (d[3] / hl) * size * B.wallSink, p[1] - size * 0.35, p[2] + (d[5] / hl) * size * B.wallSink];
    for (const q of boulder.build({ size, rock, seed: 1 + Math.floor(R() * 9998) }).prims) prims.push({ ...q, c: [q.c[0] + at[0], q.c[1] + at[1], q.c[2] + at[2]], coating: 'boulders' });
    n++;
  }
  return prims;
}

/** What coatings add to an object when it is built: { prims, climbRocks, ivy } (none: empty lists, ivy null). k: its scale, ground: its foot's y. */
export function coatingsBuild(list, k = 1, ground = 0) {
  const prims = [], climbRocks = [], vines = [];
  for (const c of normalizeCoatings(list)) {
    if (c.kind === 'ivy') {
      climbRocks.push(...ivyClimbFaces(c, k));
      vines.push(...ivyGrowth(c, k).vines);
    } else if (c.kind === 'boulders') prims.push(...boulderPrims(c, k, ground));
  }
  return { prims, climbRocks, ivy: vines.length ? { vines } : null };
}
/** What an entry's coatings add when it is built: { prims, climbRocks, ivy }. k: its scale. */
export function coatingBuild(E, k = 1) {
  return coatingsBuild(E?.coatings, k, (E?.shape?.min?.[1] ?? 0) * k);
}

/**
 * A built object with coatings of its own added (FEAT-326: a scene's copy of an object, painted in Edit world;
 * its `coatings` in its own frame, metres): their boulders' prims, ivy's climb faces and growth. → a new built.
 */
export function withCoatings(built, list) {
  if (!Array.isArray(list) || !list.length || !built) return built;
  const C = coatingsBuild(list, 1, 0);
  const out = { ...built };
  if (C.prims.length) out.prims = [...(built.prims ?? []), ...C.prims];
  if (C.climbRocks.length) out.climbRocks = [...(built.climbRocks ?? []), ...C.climbRocks];
  if (C.ivy) out.ivy = { ...(built.ivy ?? {}), vines: [...(built.ivy?.vines ?? []), ...C.ivy.vines] };
  return out;
}

/** Dabs of a kind added to a coatings list (one coating per kind; seed when new). → a new list. */
export function addCoatingDabs(list, kind, dabs, seed = 1) {
  const L = normalizeCoatings(list);
  const had = L.find((c) => c.kind === kind);
  return normalizeCoatings(had ? L.map((c) => (c === had ? { ...c, dabs: [...c.dabs, ...dabs] } : c)) : [...L, { kind, seed, dabs }]);
}
/** The dabs of every coating within r of p taken away (a coating with none left goes). → a new list. */
export function eraseCoatingDabs(list, p, r) {
  return normalizeCoatings(normalizeCoatings(list).map((c) => ({ ...c, dabs: c.dabs.filter((d) => Math.hypot(d[0] - p[0], d[1] - p[1], d[2] - p[2]) > r) })));
}

/** A point of the world in an object's frame (o: where its origin went in the world, R: its turn, models/composite.js rotationMatrix). */
export function toObjectFrame(o, R, p) {
  const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  return dirToObjectFrame(R, d);
}
/** A direction of the world in an object's frame (R: its turn). */
export function dirToObjectFrame(R, d) {
  return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
}

/**
 * A stroke of the coating brush on an object placed in a scene (FEAT-326; editor/coatBrush.js): its points
 * [[x, y, z, nx, ny, nz]] in the world's frame, each a dab of radius r there, put in the object's frame (frame:
 * { o, R }) and added to its coatings of that kind ('ivy', 'boulders'), or, kind 'erase', the dabs under them
 * taken away. → the coatings after (the scene's copy keeps them: its `coatings`).
 */
export function coatStroke(coatings, frame, kind, pts, r, seed = 1) {
  const dabs = pts.map((q) => [...toObjectFrame(frame.o, frame.R, q), ...dirToObjectFrame(frame.R, [q[3], q[4], q[5]]), r]);
  if (kind === 'erase') return dabs.reduce((L, d) => eraseCoatingDabs(L, d, r), coatings);
  return addCoatingDabs(coatings, kind, dabs, seed);
}
