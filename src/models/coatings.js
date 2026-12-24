/**
 * An object's coatings (FEAT-309, WP-OBRUSH): 🌿 Ivy and 🪨 Boulders painted on an object in the 📦 Objects
 * editor (objects/coatingPanel.js), each a look and a behaviour, saved with the object (its entry's `coatings`)
 * so every copy of it, wherever it is placed, has both.
 *
 *  - The look: a material layer of the painted regions (objects/materialLayers.js), made from a built-in look of
 *    the material browser (the rules' `look`: Moss for ivy, Rock for boulders; no material of its own), its mask
 *    the dabs painted. The layer carries `coat: { kind, seed, n }`: the dabs' normals beside its mask's strokes.
 *  - The behaviour, read from the entry when the object is built (models/imported.js):
 *      ivy       climbable: the painted wall patches become climb faces (models/climbRock.js records with
 *                `coating: 'ivy'` and spec.ivy), their holds found by the existing hold interface
 *                (extractHolds / climbAI holdsOf / climbLanes), the ivy grown up them by render/ivy.js;
 *      boulders  collision and cover: stone boulders (models/boulder.js's lumps) against the painted walls at
 *                the object's foot, and on its painted tops, as its own voxels.
 *
 * Old painted ivy and boulders (a place's surfacePaint ivy strokes, boulder objects, a terrain's ivy cells)
 * are not touched: they load and build as before (models/surfacePaint.js, models/ivyPaint.js).
 * The numbers: src/files/rules/coatings.json. No DOM, no three.js: test/coatings.test.js.
 *
 *   COAT_KINDS, COAT_RULES
 *   normalizeCoatings(list)          an entry's coatings cleaned ([] none)
 *   coatingsFromRegions(regions)     the coatings the regions' coat layers say (what the entry keeps)
 *   addCoatDab(layer, p, n, r)       a dab on a coat layer (a new layer); eraseCoatDabs(layer, p, r)
 *   wallPatches(dabs, R)             the painted wall patches (near-vertical, grouped by facing and plane)
 *   ivyClimbFaces(coating, k)        climbRocks records of an ivy coating (k: the placed scale)
 *   boulderPrims(coating, k, ground) the boulders' prims of a boulders coating
 *   coatingBuild(E, k)               { prims, climbRocks } of an entry's coatings
 */
import RULES from '../files/rules/coatings.json' with { type: 'json' };
import { rockSpec } from './climbRock.js';
import boulder from './boulder.js';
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
 * The painted wall patches: the dabs on near-vertical surfaces (|ny| < R.maxNormalY), grouped by the way they
 * face (R.binDeg) and their plane (R.binDepth); each group's extent across and up. → [{ p (its foot's middle on
 * the wall), heading (radians: its front, local +z, along the wall's normal), w, h, n }], the small ones left out.
 */
export function wallPatches(dabs, R) {
  const step = (R.binDeg * Math.PI) / 180;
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
      const u = q.x * ax + q.z * az;
      umin = Math.min(umin, u - q.r);
      umax = Math.max(umax, u + q.r);
      ymin = Math.min(ymin, q.y - q.r);
      ymax = Math.max(ymax, q.y + q.r);
      dsum += q.dist;
    }
    const w = Math.min(R.maxWidth, umax - umin), h = Math.min(R.maxHeight, ymax - ymin);
    if (w < R.minWidth || h < R.minHeight) continue;
    const dm = dsum / g.list.length, uc = (umin + umax) / 2;
    out.push({ p: [r3(g.hx * dm + ax * uc), r3(ymin), r3(g.hz * dm + az * uc)], heading: r3(g.hb * step), w: r3(w), h: r3(h), n: g.list.length });
  }
  return out;
}

/**
 * An ivy coating's climb faces: a plain easy face (models/climbRock.js rockSpec, its holds the climbing AI's) over
 * each painted wall patch, a little out from the wall, carrying the ivy (render/ivy.js grows it up the face) and
 * `coating: 'ivy'` (render/climbRock.js draws no rock for it: the wall is the object's own). k: the placed scale.
 */
export function ivyClimbFaces(c, k = 1) {
  const C = RULES.ivy.climb;
  const dabs = c.dabs.map((d) => [d[0] * k, d[1] * k, d[2] * k, d[3], d[4], d[5], d[6] * k]);
  return wallPatches(dabs, C).map((P, i) => {
    const seed = ((c.seed ?? 1) * 31 + i * 7) % 997 + 1;
    const spec = rockSpec({ kind: 'cliff', width: P.w, height: P.h, lean: 0, grade: C.grade, relief: 'plain', depth: 0.3, seed });
    spec.ivy = { kind: 'ivy', density: RULES.ivy.density, seed };
    const out = C.out;
    return { spec, coating: 'ivy', p: [r3(P.p[0] + Math.sin(P.heading) * out), P.p[1], r3(P.p[2] + Math.cos(P.heading) * out)], heading: P.heading };
  });
}

/**
 * A boulders coating's boulders: along the painted dabs every `every` m, a boulder (models/boulder.js's lumps of
 * a rock of the rules) against a painted wall at the object's foot (ground: its lowest y), or on a painted top.
 * → prims in the object's frame (k: the placed scale).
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
    // (against a wall: out from it by the boulder's half size, on the ground; on a top: where it was painted)
    const at = top ? p : [p[0] + (d[3] / hl) * (size / 2 + B.gap), ground, p[2] + (d[5] / hl) * (size / 2 + B.gap)];
    for (const q of boulder.build({ size, rock, seed: 1 + Math.floor(R() * 9998) }).prims) prims.push({ ...q, c: [q.c[0] + at[0], q.c[1] + at[1], q.c[2] + at[2]], coating: 'boulders' });
    n++;
  }
  return prims;
}

/** What an entry's coatings add when it is built: { prims, climbRocks } (none: empty lists). k: its scale. */
export function coatingBuild(E, k = 1) {
  const list = normalizeCoatings(E?.coatings);
  const prims = [], climbRocks = [];
  const ground = (E?.shape?.min?.[1] ?? 0) * k;
  for (const c of list) {
    if (c.kind === 'ivy') climbRocks.push(...ivyClimbFaces(c, k));
    else if (c.kind === 'boulders') prims.push(...boulderPrims(c, k, ground));
  }
  return { prims, climbRocks };
}
