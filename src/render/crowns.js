/**
 * Grass clumps and crowns grown from their branch graphs (AAA roadmap A9, FEAT-333). Plain numbers in, numbers out (no
 * three.js): render/trees.js builds the grass tufts and the leaf cards with these, test/crowns.test.js checks them.
 * The numbers: src/files/rules/crowns.json.
 *
 *   setCrownTier(name), crownTier()      render/view.js setQuality: the tier the grass is built at
 *   grassTier(tier)                      the tier's blades a tuft and its variety
 *   grassClump(x, z, seed, ground)       a tuft's height, lean and colour by its clump, its ground's moisture, the season
 *   crownOf(kind)                        a kind's crown numbers (its own over the default)
 *   twigsOf(segs, rules)                 the twigs of a tree's skeleton (world.trees[].segs)
 *   twigIndex(twigs, cell)               a grid of them, to find the nearest fast
 *   nearestTwig(index, p)                { k, q, d, dir }: the nearest twig to p, its nearest point q
 *   placeOnTwig(p, near, C, r1, r2)      where a leaf card tied to the leaf voxel at p stands on its twig
 *   cardTint(C, r1, r2)                  a card's colour factor [r, g, b] in its kind's range
 *   crownBox(points)                     a crown's middle and half-sizes from its leaves' places (AAA-8)
 *   crownShade(p, box)                   a card's light inside its crown: × 0..1 (its middle and underside darker)
 */
import RULES from '../files/rules/crowns.json' with { type: 'json' };

export const CROWNS = RULES;
const TIERS = ['ultra', 'high', 'medium', 'low', 'lowest'];
let tier = 'medium';

/** The tier the grass and crowns are built at (render/view.js setQuality). */
export function setCrownTier(name) {
  if (TIERS.includes(name)) tier = name;
  return tier;
}
export const crownTier = () => tier;

/** The grass's numbers at a tier: { blades, variety }. */
export const grassTier = (t = tier) => RULES.grass.tiers[t] ?? RULES.grass.tiers.medium;

const lerp = (r, f) => r[0] + (r[1] - r[0]) * f;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** A hash of three integers → [0, 1). */
export function hash3(a, b, c) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A grass tuft at (x, z) m by its clump (the cell of clumpCell m it is in) and its own seed: { height (× the tuft's),
 * lean (rad), leanDir (rad), mul: [r, g, b] (× its ground's colour), dry (0..1 towards the dry colour) }.
 * ground: { moisture (kg/kg, or null: not known), season, variety (× the ranges; the tier's by default) }.
 */
export function grassClump(x, z, seed = 0, ground = {}, G = RULES.grass) {
  const v = ground.variety ?? grassTier().variety;
  const cx = Math.floor(x / G.clumpCell);
  const cz = Math.floor(z / G.clumpCell);
  // (the clump's numbers, then the tuft's own about them)
  const c = (k) => hash3(cx, cz, 9001 + k);
  const j = (k) => (hash3(seed, k, 77) - 0.5) * 2 * G.tuftJitter;
  const mid = (r) => (r[0] + r[1]) / 2;
  const vary = (r, f) => mid(r) + (lerp(r, f) - mid(r)) * v;
  const S = G.season[ground.season] ?? G.season.summer;
  const m = ground.moisture;
  const dry = m == null || !Number.isFinite(m) ? 0 : clamp01((G.dry.moistureGreen - m) / (G.dry.moistureGreen - G.dry.moistureDry));
  let height = vary(G.height, clamp01(c(1) + j(1))) * S.height * (1 - (1 - G.dry.height) * dry);
  const lean = vary(G.lean, clamp01(c(2) + j(2)));
  const leanDir = c(3) * Math.PI * 2 + j(3) * Math.PI;
  const value = vary(G.tint.value, clamp01(c(4) + j(4) * 0.5));
  const yellow = vary(G.tint.yellow, c(5)) + (S.yellow ?? 0);
  const blue = vary(G.tint.blue, c(6));
  height = Math.max(0.05, height);
  const mul = [value * (1 + yellow), value, value * (1 - 1.5 * yellow + blue)].map((e) => Math.max(0, e));
  return { height, lean, leanDir, mul, dry: dry * G.dry.share };
}

/** A kind's crown numbers: its own over the default. */
export function crownOf(kind, C = RULES.crowns) {
  return { ...C.default, ...(C.kinds[kind] ?? {}) };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const near = (a, b, e) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e && Math.abs(a[2] - b[2]) < e;

/**
 * The twigs of a skeleton ([{ a, b, r, trunk?, dead? }], world.trees[].segs): the branches that carry no other (their
 * end b no other's start a, within 2 cm) or thinner than twigRadius; never the trunk, never dead wood.
 */
export function twigsOf(segs, C = RULES.crowns) {
  const live = (segs ?? []).filter((s) => !s.trunk && !s.dead);
  const out = [];
  for (const s of live) {
    const tip = !live.some((o) => o !== s && near(o.a, s.b, 0.02));
    if (tip || s.r <= C.twigRadius) out.push(s);
  }
  return out;
}

/** The twigs in a grid of cells `cell` m (each twig in every cell its box touches). */
export function twigIndex(twigs, cell = 1) {
  const map = new Map();
  twigs.forEach((s, k) => {
    const lo = [0, 1, 2].map((e) => Math.floor(Math.min(s.a[e], s.b[e]) / cell));
    const hi = [0, 1, 2].map((e) => Math.floor(Math.max(s.a[e], s.b[e]) / cell));
    for (let x = lo[0]; x <= hi[0]; x++)
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let z = lo[2]; z <= hi[2]; z++) {
          const key = `${x},${y},${z}`;
          (map.get(key) ?? map.set(key, []).get(key)).push(k);
        }
  });
  return { twigs, cell, map };
}

/** The nearest point on segment a–b to p: [q, t]. */
export function closestOnSegment(p, a, b) {
  const ab = sub(b, a);
  const L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
  const t = clamp01(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / L);
  return [[a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t], t];
}

/**
 * The nearest twig to p within `within` m (the index's cells round p): { k, q, t, d, dir } (dir: the twig's unit
 * direction), or null.
 */
export function nearestTwig(I, p, within = 2) {
  const r = Math.ceil(within / I.cell);
  const cx = Math.floor(p[0] / I.cell), cy = Math.floor(p[1] / I.cell), cz = Math.floor(p[2] / I.cell);
  let best = null;
  const seen = new Set();
  for (let x = cx - r; x <= cx + r; x++)
    for (let y = cy - r; y <= cy + r; y++)
      for (let z = cz - r; z <= cz + r; z++)
        for (const k of I.map.get(`${x},${y},${z}`) ?? []) {
          if (seen.has(k)) continue;
          seen.add(k);
          const s = I.twigs[k];
          const [q, t] = closestOnSegment(p, s.a, s.b);
          const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
          if (d <= within && (!best || d < best.d)) best = { k, q, t, d };
        }
  if (best) {
    const s = I.twigs[best.k];
    const ab = sub(s.b, s.a);
    const l = Math.hypot(...ab) || 1;
    best.dir = [ab[0] / l, ab[1] / l, ab[2] / l];
    best.len = l;
  }
  return best;
}

/**
 * Where a leaf card tied to the leaf voxel at p stands: from its twig's nearest point `near.q` (nearestTwig) the
 * share C.cluster of the way towards p, at most C.reach m from the twig, slid along the twig by up to C.along m
 * (r1, r2: the card's own numbers 0..1). No twig near (null): p itself.
 */
export function placeOnTwig(p, nt, C, r1 = 0.5, r2 = 0.5) {
  if (!nt || C.cluster >= 1) return p.slice();
  // (slid along it, not past its ends)
  const len = nt.len ?? 0;
  const s = Math.max(-nt.t * len, Math.min((1 - nt.t) * len, (r1 - 0.5) * 2 * C.along));
  const q = [nt.q[0] + nt.dir[0] * s, nt.q[1] + nt.dir[1] * s, nt.q[2] + nt.dir[2] * s];
  let o = sub(p, q);
  // (a little out of the twig's line whichever way the voxel lies: a cluster round it, not a row on it)
  const l = Math.hypot(...o);
  const want = Math.min(C.reach * (0.6 + 0.4 * r2), l * C.cluster);
  if (l > 1e-6) o = o.map((e) => (e / l) * want);
  return [q[0] + o[0], q[1] + o[1], q[2] + o[2]];
}

/** A card's colour factor [r, g, b] in its kind's range: brightness in C.value, red against blue by ±C.warm. */
export function cardTint(C, r1, r2) {
  const v = lerp(C.value, r1);
  const w = (r2 - 0.5) * 2 * C.warm;
  return [v * (1 + w), v, v * (1 - w)];
}

/**
 * A crown's middle and half-sizes from its leaves' places ([x, y, z] each): { c: [x, y, z] (x, z their mean, y the
 * middle of their height), rh (m, out from c to the furthest across), rv (m, half their height) }, or null (none).
 */
export function crownBox(points) {
  if (!points?.length) return null;
  let x = 0, z = 0, lo = Infinity, hi = -Infinity;
  for (const p of points) {
    x += p[0];
    z += p[2];
    lo = Math.min(lo, p[1]);
    hi = Math.max(hi, p[1]);
  }
  x /= points.length;
  z /= points.length;
  let rh = 0;
  for (const p of points) rh = Math.max(rh, Math.hypot(p[0] - x, p[2] - z));
  return { c: [x, (lo + hi) / 2, z], rh: Math.max(0.25, rh), rv: Math.max(0.25, (hi - lo) / 2) };
}

/**
 * A leaf card's light inside its crown (AAA-8, the crown shading itself): by how far out it is (rho: 0 at the box's
 * middle, 1 at its edge, the box an ellipsoid) × L.aoMin at the middle up to 1 from L.aoInner of the way out; its
 * underside (below the middle) up to L.under darker again. → a factor 0..1 on its colour.
 */
export function crownShade(p, box, L = RULES.light) {
  const dh = Math.hypot(p[0] - box.c[0], p[2] - box.c[2]) / box.rh;
  const dy = (p[1] - box.c[1]) / box.rv;
  const rho = Math.sqrt(dh * dh + dy * dy);
  const t = clamp01((rho - L.aoInner) / (1 - L.aoInner));
  const ao = L.aoMin + (1 - L.aoMin) * t * t * (3 - 2 * t);
  return ao * (1 - L.under * clamp01(-dy));
}
