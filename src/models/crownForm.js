/**
 * A tree's crown as a forest has it (AAA-8, WP-CROWNS): each tree of its own size, shape and lean, and a broadleaf's
 * crown as clumps of foliage on its limbs with sky between them, not one ball of leaves (a lollipop). Plain numbers in,
 * numbers out (no three.js): models/tree.js grows the trees with these, models/vegetation.js varies a forest's sizes,
 * test/crownForm.test.js checks them. The numbers: src/files/rules/crowns.json `form`.
 *
 *   formOf(kind)                         a kind's numbers (its own over the default), or null: not varied
 *   clumpKind(kind)                      is its crown built of clumps?
 *   scatterSize(kind, seed)              { height, crown }: × a scattered tree's size, by its seed
 *   shapeOf(kind, rng, age)              { lean, leanDir, shift: [x, z], aspect, base }: its crown's shape and lean
 *   crownShape(shape, f)                 how far the crown reaches (of its radius) at height f (0 its base .. 1 top)
 *   crownClumps(env, rng, age)           the clumps filling an envelope: [{ c: [x, y, z], r }]
 *   leanPoints(points, lean, dir, H)     bend a tree's points its lean's way, more towards its top (each array once)
 */
import RULES from '../files/rules/crowns.json' with { type: 'json' };

export const FORM = RULES.form;

/** A kind's numbers (its own over the default), or null: a kind not varied. */
export function formOf(kind, F = FORM) {
  if (!(kind in F.kinds)) return null;
  return { ...F.default, ...F.kinds[kind] };
}

/** Is a kind's crown built as clumps (models/tree.js clumped)? */
export const clumpKind = (kind, F = FORM) => F.clumps.kinds.includes(kind);

const lerp = (r, f) => r[0] + (r[1] - r[0]) * f;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** A hash of two integers → [0, 1). */
export function hash2(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A scattered tree's size against its age's (models/treeKinds.js grownSize), by its seed: { height, crown } (× each).
 * The kinds not varied: 1, 1. The crown's own draw against the height's, so a tall tree may have a narrow crown.
 */
export function scatterSize(kind, seed, F = FORM) {
  if (!formOf(kind, F)) return { height: 1, crown: 1 };
  return { height: lerp(F.scatter.height, hash2(seed, 101)), crown: lerp(F.scatter.crown, hash2(seed, 202)) };
}

/** A kind's age numbers at age a (0 young .. 1 old): the young's and the old's, between. */
export function ageMul(a, F = FORM) {
  const t = clamp01(a);
  const Y = F.age.young, O = F.age.old;
  return { aspect: Y.aspect + (O.aspect - Y.aspect) * t, gap: Y.gap + (O.gap - Y.gap) * t, size: Y.size + (O.size - Y.size) * t };
}

/**
 * A tree's crown shape and lean by its kind, its rng (models/voxelizer.js: its seed) and its age a (0..1): { lean (rad),
 * leanDir (rad), shift: [x, z] (× its crown radius: the crown's middle off the stem), aspect (× its height against its
 * width), base (× where the crown starts) }. A kind not varied: all at rest.
 */
export function shapeOf(kind, rng, a = 0.6, F = FORM) {
  const K = formOf(kind, F);
  if (!K) return { lean: 0, leanDir: 0, shift: [0, 0], aspect: 1, base: 1 };
  const lean = K.lean * Math.sqrt(rng());
  const leanDir = rng() * Math.PI * 2;
  // (the crown grown towards the light: mostly the way it leans, a little off it)
  const sd = leanDir + (rng() - 0.5) * 1.6;
  const s = K.shift * rng();
  const am = ageMul(a, F).aspect;
  return { lean, leanDir, shift: [Math.cos(sd) * s, Math.sin(sd) * s], aspect: lerp(K.aspect, rng()) * am, base: lerp(K.base, rng()) };
}

/** How far a lateral reaches (of the crown radius) at height f (0 crown base .. 1 top). */
export function crownShape(shape, f) {
  if (shape === 'cone') return 1 - f;
  if (shape === 'column') return 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, f * 1.1 + 0.05));
  if (shape === 'ovoid') return Math.sqrt(Math.max(0, 1 - ((f - 0.35) / 0.68) ** 2));
  if (shape === 'umbrella') return 0.35 + 0.65 * Math.sqrt(Math.max(0, 1 - ((f - 0.72) / 0.5) ** 2)); // (a flat wide top: a rainforest emergent)
  return Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)); // round
}

/**
 * The clumps of foliage filling a crown's envelope env: { base, top (m up the stem), radius (m), shape (crownShape's),
 * shift: [x, z] (m) }, by rng and age a (0..1). Each clump on the envelope's outer shell (from shellIn of its radius
 * at that height out to it), of radius the crown's × size (within min..max, each its own × 0.75..1.3), at least
 * spacing × the larger's radius from every other (the sky between them); as many as cover × the shell's volume holds;
 * a share gap of them left out. → [{ c: [x, y, z], r }], the lowest first.
 */
export function crownClumps(env, rng, a = 0.6, F = FORM) {
  const C = F.clumps;
  const A = ageMul(a, F);
  const R = Math.max(0.2, env.radius);
  const Hc = Math.max(0.2, env.top - env.base);
  const r0 = Math.max(C.min, Math.min(C.max, R * C.size * A.size));
  // the shell's volume (the envelope's slices, less their cores) and the clumps it holds
  let shell = 0;
  const n = 16;
  for (let k = 0; k < n; k++) {
    const rr = R * crownShape(env.shape, (k + 0.5) / n);
    shell += Math.PI * rr * rr * (1 - C.shellIn * C.shellIn) * (Hc / n);
  }
  const want = Math.max(C.minClumps, Math.min(C.maxClumps, Math.round((C.cover * shell) / ((4 / 3) * Math.PI * r0 ** 3))));
  // (each height drawn by the slice's share of the shell: the wide middle holds the most)
  const cdf = [];
  let acc = 0;
  for (let k = 0; k < n; k++) {
    acc += crownShape(env.shape, (k + 0.5) / n) ** 2;
    cdf.push(acc);
  }
  const sx = env.shift?.[0] ?? 0, sz = env.shift?.[1] ?? 0;
  const out = [];
  for (let t = 0; t < want * C.tries && out.length < want; t++) {
    const u = rng() * acc;
    let k = cdf.findIndex((v) => v >= u);
    if (k < 0) k = n - 1;
    const f = Math.min(0.97, (k + rng()) / n);
    const rr = R * crownShape(env.shape, f);
    const rho = C.shellIn + (1 - C.shellIn) * Math.sqrt(rng());
    const az = rng() * Math.PI * 2;
    const r = r0 * (0.75 + 0.55 * rng());
    // (within the envelope: its centre a clump's radius in from the edge where it is wide enough)
    const d = Math.max(0, rr * rho - r * 0.35);
    const c = [Math.cos(az) * d + sx, env.base + f * Hc, Math.sin(az) * d + sz];
    if (out.some((o) => Math.hypot(o.c[0] - c[0], o.c[1] - c[1], o.c[2] - c[2]) < C.spacing * Math.max(o.r, r))) continue;
    out.push({ c, r });
  }
  // (a crown's top: its highest clump near the stem's top, so the tree does not end flat)
  const topY = env.base + Hc * 0.97;
  if (!out.some((o) => o.c[1] > env.base + Hc * 0.85)) out.push({ c: [sx * 0.5, topY - r0 * 0.5, sz * 0.5], r: r0 * 0.9 });
  // holes through the crown: a share left out (never so many that fewer than minClumps stay)
  const gap = Math.min(0.6, C.gap * A.gap);
  const keep = out.filter(() => rng() >= gap);
  const res = keep.length >= Math.min(C.minClumps, out.length) ? keep : out;
  return res.sort((p, q) => p.c[1] - q.c[1]);
}

/**
 * Bend a tree of height H its lean's way ([x, y, z] arrays, its foot at the origin): each point moved lean × y² / H m
 * towards the azimuth dir (in x–z), so the stem stands upright at its foot and leans more towards its top, lean (rad)
 * on the whole (its top lean × H off): what climbs or grows on its foot (a squirrel, ants, ivy, the north side's moss)
 * finds it where it stands. An array listed more than once (a segment's end the next one's start) is moved once.
 * → how many arrays were moved.
 */
export function leanPoints(points, lean, dir, H) {
  if (!lean || !(H > 0)) return 0;
  const seen = new Set();
  const dx = Math.cos(dir), dz = Math.sin(dir);
  const k = Math.tan(lean) / H;
  for (const p of points) {
    if (!p || seen.has(p)) continue;
    seen.add(p);
    const m = k * Math.max(0, p[1]) ** 2;
    p[0] += m * dx;
    p[2] += m * dz;
  }
  return seen.size;
}
