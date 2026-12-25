/**
 * Trees, generated procedurally from their kind (models/treeKinds.js: the parameters of the
 * generator; the branch structure comes from the seed).
 *
 *  oak    thick trunk forking into heavy limbs, a broad crown of leaf clusters
 *         at the twig ends; dense hardwood whose branches mostly burn in place
 *  willow (weeping) short trunk, limbs rising and arching out, long thin whips
 *         hanging almost to the ground with leaves along them; soft brittle
 *         wood: charred branches snap and drop, burning
 *  pine   straight trunk, whorls of near-horizontal branches getting shorter
 *         towards the top, needle clusters along them, and dead dry branches
 *         low on the trunk; resinous needles carry a crown fire
 *  others (birch, maple, plane, poplar, spruce, fir, apple: 'branching') a leader to the top
 *         with lateral branches (whorled, or spiralled by the divergence angle), or a bole
 *         breaking up into limbs, each branching again by order, bent by gravitropism, their
 *         reach set by the crown's shape; (palm) a leaning stem, arching fronds, a skirt of
 *         dead ones; (bamboo) a clump of jointed culms, branches from the upper nodes, sprays of
 *         narrow leaves (PLAN3 DE)
 *
 * A forest's crowns (AAA-8, models/crownForm.js, src/files/rules/crowns.json `form`): each tree of the kinds
 * varied leans a little its own way, its crown off its stem towards the light, taller or broader, starting higher or
 * lower (by its seed); a broadleaf of the clump kinds (oak, maple, plane, beech, apple, fig, kapok, jungle giant, sakura)
 * forks into limbs that reach into clumps of foliage on its crown's outer shell, with sky between them (clumped).
 *
 * Branches thinner than a voxel get an effective density (real cross-section /
 * voxel cross-section), so they carry the right fuel and burn through quickly.
 * Leaves hang on their twigs: when a branch breaks off (charred past its
 * species' strength), everything beyond it falls.
 */
import { TREE_KINDS, GROWTH, treeKind } from './treeKinds.js';
import { FORM, formOf, clumpKind, shapeOf, crownShape, crownClumps, leanPoints } from './crownForm.js';

export default {
  label: 'Tree',
  params: {
    species: { value: 'oak', options: Object.keys(TREE_KINDS), label: 'Kind' },
    // (up to the tallest kind's full height, models/treeKinds.js GROWTH: a slider that stopped at 16 m held a
    // grown spruce, beech or kapok (35–50 m) at 16; FEAT-217. The world's top is the one real limit: voxelizer.js treeRoom)
    height: { value: 7, min: 0.4, max: 60, step: 0.1, label: 'Height (m)' },
    trunkRadius: { value: 0.22, min: 0.02, max: 2.5, step: 0.01, label: 'Trunk radius (m)' },
    crownRadius: { value: 2.6, min: 0.25, max: 20, step: 0.05, label: 'Crown radius (m)' },
    foliageDensity: { value: 0.6, min: 0.1, max: 1, step: 0.05, label: 'Foliage density' },
    foliageMoisture: { value: 1.0, min: 0.1, max: 2, step: 0.05, label: 'Foliage moisture (kg/kg)' },
    trunkMoisture: { value: 0.5, min: 0.1, max: 1, step: 0.05, label: 'Wood moisture (kg/kg)' },
    branches: { value: 6, min: 2, max: 14, step: 1, label: 'Main branches' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Random seed' },
    // (a flowering tree held in bloom whatever the date: the castle's cherry avenue; sim/foliage.js)
    bloom: { value: -1, min: -1, max: 1, step: 0.05, label: 'Blossom (-1: by the calendar; 0..1: held in bloom)' },
    // (what is placed stays exact, what is procedural is known to vary: the user, 2026-12-25. 1: its own lean, crown
    // shape and offset by its seed, as a scattered tree has (models/vegetation.js, a city's street trees); 0: at rest)
    varied: { value: 0, min: 0, max: 1, step: 1, label: 'Varied by its seed (1: a scattered tree’s own lean and crown; 0: exactly as placed)' },
  },
  build(p, ctx) {
    return foliageOverTwigs(growTree(p, ctx), ctx.h);
  },
};

/**
 * In a coarse world (voxels of 0.4 m and more: the camp island's 0.5, the great forest's, the city's 1 m)
 * a twig (a branch thinner than half a voxel: a share of a voxel's wood, its density) is still drawn at
 * least a voxel thick (models/voxelizer.js insideFn: minT), so the twigs of a crown took every voxel of it
 * and its leaves and needles ('fill': only empty voxels) found hardly any left: a 6.5 m pine at 0.5 m had
 * 9 voxels of needles (424 at 0.25 m) and was drawn as a bare pole (render/trees.js: a leaf card per leaf
 * voxel). There the foliage is laid first and the twigs only where it left the voxels empty; the branches
 * are drawn from the skeleton all the same. (Finer worlds as they were.)
 */
const COARSE = 0.4;
function foliageOverTwigs(out, h) {
  if (!(h >= COARSE) || !out?.prims) return out;
  const twig = (q) => q.shape === 'capsule' && q.density < 1 && q.mode == null;
  const leaf = (q) => q.mode === 'fill' && q.fill != null;
  const twigs = out.prims.filter(twig);
  if (!twigs.length) return out;
  const rest = out.prims.filter((q) => !twig(q));
  const lastLeaf = rest.findLastIndex(leaf);
  // (the twigs after the foliage, where they were before it otherwise: what came after it stays after them)
  out.prims = [...rest.slice(0, lastLeaf + 1), ...twigs.map((q) => ({ ...q, mode: 'fill' })), ...rest.slice(lastLeaf + 1)];
  return out;
}

/** A tree grown, then bent its own way (its trunk's foot where it was, upright there). */
function growTree(p, ctx) {
  const out = growForm(p, ctx);
  const L = out.shape;
  delete out.shape;
  if (L?.lean) {
    const pts = [];
    for (const q of out.prims) pts.push(q.c, q.a, q.b);
    for (const s of out.tree.skeleton) pts.push(s.a, s.b);
    if (out.ignite?.p) pts.push(out.ignite.p);
    leanPoints(pts, L.lean, L.leanDir, p.height);
  }
  return out;
}

function growForm(p, { h, rng }) {
    // (older scenes used 'deciduous' / 'conifer')
    const kind = treeKind(p.species);
    const S = TREE_KINDS[kind];
    const species = S.render; // (the drawn family: render/trees.js)
    const prims = [];
    // the skeleton (every trunk and branch segment): drawn as bark by render/trees.js
    const skeleton = [];
    const H = p.height;
    // (its crown's shape and lean by its seed and its age: models/crownForm.js; a kind not varied: at rest)
    const age = Math.min(1, H / (GROWTH[kind]?.max ?? H));
    // (a tree placed by hand, p.varied 0, stands exactly as placed: its kind's form at rest; a scattered one varies,
    // AAA-12. Drawn either way, so the rest of its build is the same random stream)
    const drawn = formOf(kind) ? shapeOf(kind, rng, age) : null;
    const shape = p.varied >= 0.5 ? drawn : null;
    const CR = Math.min(p.crownRadius, H * 0.6) / Math.sqrt(shape?.aspect ?? 1);
    const moist = p.trunkMoisture;
    // a branch segment; thin ones get their real cross-section as density
    const seg = (a, b, r, material = S.wood) => {
      const density = r < h / 2 ? Math.max(0.02, (Math.PI * r * r) / (h * h)) : 1;
      prims.push({ shape: 'capsule', a, b, r, material, moisture: material === 'deadWood' ? undefined : moist, density });
      skeleton.push({ a, b, r, dead: material === 'deadWood' });
    };
    // dead, self-pruned branches low on the trunk (from `from` up to `to` m), drooping a little
    const deadBranches = (n, from, to) => {
      for (let k = 0; k < n; k++) {
        const y = from + (n > 1 ? ((to - from) * k) / (n - 1) : 0);
        const a = rng() * Math.PI * 2;
        const l = CR * (0.35 + rng() * 0.3);
        seg([0, y, 0], [Math.cos(a) * l, y - l * 0.15, Math.sin(a) * l], 0.025, 'deadWood');
      }
    };
    const leafBall = (c, r) =>
      prims.push({
        shape: 'sphere', c, r, material: S.leaves, mode: 'fill', fill: p.foliageDensity, moisture: p.foliageMoisture,
        color: S.leafColor, variation: 0.18, seed: rng(),
      });
    const add = (v, d, l) => [v[0] + d[0] * l, v[1] + d[1] * l, v[2] + d[2] * l];
    const norm = (d) => {
      const l = Math.hypot(...d) || 1;
      return [d[0] / l, d[1] / l, d[2] / l];
    };
    // a tapered trunk in a few segments
    const trunk = (top, r0, r1) => {
      const n = 4;
      for (let k = 0; k < n; k++) {
        const y0 = (top * k) / n;
        const y1 = (top * (k + 1)) / n;
        const r = r0 + ((r1 - r0) * (k + 0.5)) / n;
        prims.push({ shape: 'cylinder', a: [0, y0, 0], b: [0, y1 + h * 0.5, 0], r, material: 'bark', moisture: moist });
        skeleton.push({ a: [0, y0, 0], b: [0, y1 + h * 0.5, 0], r: r * (1 + 0.04), r1: r0 + ((r1 - r0) * (k + 1)) / n, trunk: true });
      }
    };
    let ignite;

    const tree = (o = {}) => ({ species, kind, skeleton, seed: p.seed, ...(p.bloom >= 0 ? { bloom: p.bloom } : {}), ...o });
    const G = { p, S, h, rng, H, CR, prims, seg, leafBall, trunk, deadBranches, add, norm, tree, skeleton, kind, shape, age };
    const leant = (o) => ({ ...o, shape });
    if (S.form === 'branching') return leant(branching(G));
    if (S.form === 'bamboo') return bamboo(G);
    if (S.form === 'palm') return palm(G);
    if (S.form === 'ancientOak') return ancientOak(G);

    if (S.form === 'pine') {
      trunk(H * 0.97, p.trunkRadius, p.trunkRadius * 0.35);
      const crownBase = Math.min(H * 0.6, H * 0.3 * (shape?.base ?? 1));
      // dead, self-pruned branches low on the trunk
      for (let k = 0; k < (p.deadBranches ?? 4); k++) {
        const y = H * (0.12 + k * 0.045);
        const a = rng() * Math.PI * 2;
        const l = CR * (0.35 + rng() * 0.3);
        seg([0, y, 0], [Math.cos(a) * l, y - l * 0.15, Math.sin(a) * l], 0.025, 'deadWood');
      }
      // whorls of branches, shorter towards the top (cone)
      const whorls = Math.max(3, Math.round((H - crownBase) / 0.6));
      for (let wi = 0; wi < whorls; wi++) {
        const f = wi / whorls;
        const y = crownBase + (H * 0.95 - crownBase) * f;
        const len = CR * (1 - f) * (0.8 + rng() * 0.3) + 0.25;
        const nb = 4 + Math.floor(rng() * 3);
        const a0 = rng() * Math.PI * 2;
        for (let b = 0; b < nb; b++) {
          const a = a0 + (b / nb) * Math.PI * 2 + (rng() - 0.5) * 0.4;
          const d = norm([Math.cos(a), -0.12 - 0.15 * (1 - f), Math.sin(a)]);
          const end = add([0, y, 0], d, len);
          seg([0, y, 0], end, Math.max(0.02, p.trunkRadius * 0.22 * (1 - f * 0.6)));
          // needle clusters along the outer part of the branch, drooping a little at the tip
          const nc = Math.max(1, Math.round(len / 0.45));
          for (let c = 1; c <= nc; c++) leafBall(add([0, y, 0], d, (len * c) / nc), 0.22 + 0.25 * (1 - f) * (c / nc));
        }
      }
      leafBall([0, H * 0.96, 0], 0.35);
      ignite = { p: [0, H * 0.14, 0], radius: Math.max(0.3, h * 2), power: 20000 };
      return { prims, ignite, tree: tree(), shape };
    }

    if (S.form === 'willow') {
      const tTop = H * 0.32;
      trunk(tTop, p.trunkRadius * 1.15, p.trunkRadius * 0.85);
      // limbs rising and arching outwards
      const limbs = p.branches;
      for (let k = 0; k < limbs; k++) {
        const a = (k / limbs) * Math.PI * 2 + rng() * 0.6;
        const out = CR * (0.45 + rng() * 0.25);
        const peak = [Math.cos(a) * out * 0.6, H * (0.85 + rng() * 0.12), Math.sin(a) * out * 0.6];
        const tip = [Math.cos(a) * out, H * (0.78 + rng() * 0.1), Math.sin(a) * out];
        const r = p.trunkRadius * 0.45;
        seg([0, tTop, 0], peak, r);
        seg(peak, tip, r * 0.6);
        // long hanging whips with leaves along them, from the arching limb
        const whips = 5 + Math.floor(rng() * 4);
        for (let wq = 0; wq < whips; wq++) {
          const t = 0.3 + 0.7 * (wq / whips);
          const from = [peak[0] + (tip[0] - peak[0]) * t, peak[1] + (tip[1] - peak[1]) * t, peak[2] + (tip[2] - peak[2]) * t];
          const spread = 0.3 + rng() * 0.5;
          const sa = rng() * Math.PI * 2;
          const mid = [from[0] + Math.cos(sa) * spread * 0.6, from[1] + 0.25, from[2] + Math.sin(sa) * spread * 0.6];
          const drop = from[1] * (0.65 + rng() * 0.3);
          const end = [mid[0] + Math.cos(sa) * spread * 0.4, Math.max(0.4, from[1] - drop), mid[2] + Math.sin(sa) * spread * 0.4];
          seg(from, mid, 0.015);
          seg(mid, end, 0.012);
          // leaves hang as a narrow curtain along the whip
          prims.push({
            shape: 'capsule', a: mid, b: end, r: 0.16, material: S.leaves, mode: 'fill', fill: p.foliageDensity * 0.8,
            moisture: p.foliageMoisture, color: S.leafColor, variation: 0.18, seed: rng(),
          });
        }
      }
      if (p.deadBranches > 0) deadBranches(p.deadBranches, tTop * 0.35, tTop * 0.9);
      ignite = { p: [0, H * 0.25, 0], radius: Math.max(0.3, h * 2), power: 20000 };
      return { prims, ignite, tree: tree() };
    }

    // oak: trunk forking into heavy limbs that reach into clumps of leaves (AAA-8: clumped)
    if (clumpKind(kind)) {
      const base = clumped(G, S);
      if (p.deadBranches > 0) deadBranches(p.deadBranches, base * 0.3, base * 0.85);
      ignite = { p: [0, base * 0.6, 0], radius: Math.max(0.3, h * 2), power: 20000 };
      return { prims, ignite, tree: tree(), shape };
    }
    // (the oak as it grew before the clumps: its kind taken out of crowns.json form.clumps.kinds)
    const tTop = H * 0.35;
    trunk(tTop, p.trunkRadius * 1.1, p.trunkRadius * 0.85);
    const grow = (start, dir, len, r, depth) => {
      const end = add(start, dir, len);
      seg(start, end, r);
      if (depth === 0 || len < 0.35) {
        leafBall(end, Math.max(0.45, len * 0.9));
        return;
      }
      const kids = depth === 3 ? 2 : 2 + Math.floor(rng() * 2);
      for (let k = 0; k < kids; k++) {
        const a = rng() * Math.PI * 2;
        const d = norm([dir[0] + Math.cos(a) * 0.75, dir[1] + 0.15 + rng() * 0.25, dir[2] + Math.sin(a) * 0.75]);
        // oaks spread wide: limbs flatten out
        d[1] *= 0.75;
        grow(end, norm(d), len * (0.62 + rng() * 0.12), r * 0.62, depth - 1);
      }
    };
    for (let k = 0; k < p.branches; k++) {
      const a = (k / p.branches) * Math.PI * 2 + rng() * 0.5;
      const up = 0.6 + rng() * 0.35;
      const dir = norm([Math.cos(a), up, Math.sin(a)]);
      grow([0, tTop * (0.85 + rng() * 0.15), 0], dir, CR * 0.55, p.trunkRadius * 0.5, 3);
    }
    if (p.deadBranches > 0) deadBranches(p.deadBranches, tTop * 0.3, tTop * 0.85);
    ignite = { p: [0, tTop * 0.6, 0], radius: Math.max(0.3, h * 2), power: 20000 };
    return { prims, ignite, tree: tree() };
}

const DEG = Math.PI / 180;

// (crownShape, how far a lateral reaches at a height: models/crownForm.js)

/** A direction `angle` away from axis u, at azimuth `az` round it. */
function spreadFrom(u, angle, az, norm) {
  // a basis across u
  const t = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const v = norm([u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]);
  const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const ca = Math.cos(az);
  const sa = Math.sin(az);
  return norm([0, 1, 2].map((i) => u[i] * c + (v[i] * ca + w[i] * sa) * s));
}

/**
 * A broadleaf's crown as clumps (AAA-8; numbers: src/files/rules/crowns.json form.clumps): its envelope (the kind's
 * shape from its crown base, × the tree's own, to the top; its radius) filled with clumps on its outer shell
 * (models/crownForm.js crownClumps), sky between them and holes through it; the bole up to the fork, the limbs (the
 * tree's branches) out of it each reaching into its share of the clumps (by their way round the stem; those over the
 * stem to a leader), a branch from the limb into each clump, twigs out of it and leaf balls on them. → the crown's base.
 */
function clumped({ p, h, rng, H, CR, seg, leafBall, trunk, add, norm, shape, age }, K) {
  const F = FORM.clumps;
  const base = Math.min(H * 0.7, H * (K.crownBase ?? 0.33) * (shape?.base ?? 1));
  const radius = Math.max(0.3, CR);
  const sh = shape?.shift ?? [0, 0];
  const env = { base, top: H, radius, shape: K.shape ?? 'round', shift: [sh[0] * radius, sh[1] * radius] };
  const clumps = crownClumps(env, rng, age);
  // the bole up to the fork, at the crown's base (the lowest clumps reached by limbs out and a little down)
  const fork = Math.max(h, base * 0.97);
  const rTop = p.trunkRadius * (K.taper ?? 0.8);
  trunk(fork, p.trunkRadius * 1.05, rTop);
  const F0 = [0, fork, 0];
  // the limbs round the stem; each clump to the limb nearest its way round (over the stem: the leader)
  const nL = Math.max(2, p.branches);
  const a0 = rng() * Math.PI * 2;
  const limbAz = Array.from({ length: nL }, (_, k) => a0 + (k / nL) * Math.PI * 2 + (rng() - 0.5) * 0.5);
  const groups = Array.from({ length: nL + 1 }, () => []);
  const angle = (u, v) => Math.abs(Math.atan2(Math.sin(u - v), Math.cos(u - v)));
  for (const q of clumps) {
    const out = Math.hypot(q.c[0], q.c[2]);
    if (out < radius * 0.28) {
      groups[nL].push(q);
      continue;
    }
    const az = Math.atan2(q.c[2], q.c[0]);
    let best = 0;
    for (let k = 1; k < nL; k++) if (angle(az, limbAz[k]) < angle(az, limbAz[best])) best = k;
    groups[best].push(q);
  }
  const rL = Math.max(0.02, rTop / Math.sqrt(nL) * 1.25);
  groups.forEach((G, k) => {
    if (!G.length) return;
    // the limb: to its clumps' middle (limbReach of the way), bent once
    const m = [0, 1, 2].map((e) => G.reduce((s, q) => s + q.c[e], 0) / G.length);
    const E = [0, 1, 2].map((e) => F0[e] + (m[e] - F0[e]) * F.limbReach);
    const M = [(F0[0] + E[0]) / 2 + (rng() - 0.5) * 0.3, (F0[1] + E[1]) / 2 + (E[1] - F0[1]) * 0.12 * (rng() - 0.3), (F0[2] + E[2]) / 2 + (rng() - 0.5) * 0.3];
    const r = k === nL ? rL * 0.9 : rL;
    seg(F0, M, r);
    seg(M, E, Math.max(0.015, r * 0.7));
    for (const q of G) {
      // (from the limb's nearest point, at least part way out along it)
      const A = nearOnLimb(q.c, F0, M, E);
      seg(A, q.c, Math.max(0.015, r * 0.38));
      // twigs out of the clump's middle, away from the stem, each a leaf ball at its end
      const outDir = norm([q.c[0] - env.shift[0] * 0.5, (q.c[1] - (base + H) / 2) * 0.6 + q.r * 0.6, q.c[2] - env.shift[1] * 0.5]);
      const nt = F.twigs + (rng() < 0.4 ? 1 : 0);
      for (let t = 0; t < nt; t++) {
        const d = spreadFrom(outDir, 0.5 + rng() * 0.7, (t / nt) * Math.PI * 2 + rng(), norm);
        const e = add(q.c, d, q.r * F.twigLength * (0.75 + rng() * 0.4));
        seg(q.c, e, 0.018);
        leafBall(e, q.r * F.ball * (0.8 + rng() * 0.35));
      }
      leafBall(q.c, q.r * F.core);
    }
  });
  return base;
}

/** The nearest point to c on a limb F0–M–E, at least 0.35 of the way out along it. */
function nearOnLimb(c, F0, M, E) {
  const on = (a, b, lo) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
    const t = Math.max(lo, Math.min(1, ((c[0] - a[0]) * ab[0] + (c[1] - a[1]) * ab[1] + (c[2] - a[2]) * ab[2]) / L));
    return [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
  };
  const p = on(F0, M, 0.7);
  const q = on(M, E, 0);
  const d = (u) => Math.hypot(u[0] - c[0], u[1] - c[1], u[2] - c[2]);
  return d(p) < d(q) ? p : q;
}

/**
 * The general tree: a leader to the top with laterals (excurrent: conifers, birch, poplar),
 * or a bole that breaks up into limbs (decurrent: maple, plane, fruit trees). Every branch
 * carries `kids` branches of the next order at `branchAngle` from it, turned round it by the
 * divergence angle, `lengthRatio` and `radiusRatio` of it; gravitropism bends each towards
 * the sky (+) or the ground (-) along its length. Leaves (or needles) at the tips, and along
 * the branches for conifers.
 */
function branching(G) {
  const { p, S: K, h, rng, H, CR, seg, leafBall, trunk, deadBranches, add, norm, tree, prims, shape } = G;
  const div = (K.divergence ?? 137.5) * DEG;
  const ang = (K.branchAngle ?? 45) * DEG;
  let phase = rng() * Math.PI * 2;
  const leaf = K.leafSize ?? 0.4;
  // a branch: two half-segments, the second bent by gravitropism; then its children
  const limb = (start, dir, len, r, depth) => {
    const mid = add(start, dir, len / 2);
    seg(start, mid, r);
    const d2 = norm([dir[0], dir[1] + (K.gravitropism ?? 0), dir[2]]);
    const end = add(mid, d2, len / 2);
    seg(mid, end, Math.max(0.01, r * 0.75));
    if (K.needlesAlong) leafBall(mid, leaf * 0.8);
    if (depth <= 1 || len < 0.3) {
      leafBall(end, Math.max(leaf, len * 0.7));
      return;
    }
    const kids = K.kids + (rng() < 0.4 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      phase += div;
      const t = 0.45 + (0.55 * (k + 1)) / kids;
      const from = t < 0.5 ? add(start, dir, len * t) : add(mid, d2, len * (t - 0.5));
      const cd = spreadFrom(t < 0.5 ? dir : d2, Math.min(ang, 70 * DEG) * (0.8 + rng() * 0.4), phase, norm);
      limb(from, cd, len * K.lengthRatio * (0.85 + rng() * 0.3), Math.max(0.01, r * K.radiusRatio), depth - 1);
    }
    if (K.needlesAlong) leafBall(end, Math.max(leaf * 0.8, len * 0.3));
  };
  const S = 1 + K.lengthRatio + K.lengthRatio ** 2; // (how far a limb and its children reach, in limb lengths)
  let crownBase;
  if (K.excurrent) {
    crownBase = H * Math.min(0.6, K.crownBase * (shape?.base ?? 1));
    trunk(H * 0.97, p.trunkRadius, p.trunkRadius * K.taper);
    const top = H * 0.95;
    // where the laterals leave the leader: in whorls, or one by one round it by the divergence
    const at = [];
    if (K.whorl) {
      const n = Math.max(3, Math.round((top - crownBase) / K.whorlGap));
      for (let wi = 0; wi < n; wi++) {
        const nb = K.whorl - 1 + Math.floor(rng() * 3);
        const a0 = rng() * Math.PI * 2;
        for (let b = 0; b < nb; b++) at.push([wi / n, a0 + (b / nb) * Math.PI * 2 + (rng() - 0.5) * 0.4]);
      }
    } else {
      const n = Math.max(4, Math.round(p.branches * K.laterals));
      for (let k = 0; k < n; k++) at.push([(k + rng() * 0.6) / n, (phase += div)]);
    }
    for (const [f, a] of at) {
      const y = crownBase + (top - crownBase) * f;
      const reach = CR * crownShape(K.shape, f) * (0.8 + rng() * 0.3) + 0.2;
      const d = spreadFrom([0, 1, 0], ang, a, norm);
      const r = Math.max(0.015, p.trunkRadius * 0.3 * (1 - f * 0.6));
      limb([0, y, 0], d, reach / (1 + K.lengthRatio * 0.5), r, K.orders);
    }
    leafBall([0, H * 0.96, 0], leaf);
  } else if (clumpKind(G.kind)) {
    // the bole forking into limbs that reach into clumps of foliage (AAA-8)
    crownBase = clumped(G, K);
  } else {
    // the bole, then limbs from its top reaching out to the crown's edge and up to its top
    crownBase = H * K.crownBase;
    trunk(crownBase, p.trunkRadius * 1.05, p.trunkRadius * K.taper);
    const up = H * 0.9 - crownBase;
    for (let k = 0; k < p.branches; k++) {
      const a = (k / p.branches) * Math.PI * 2 + rng() * 0.5;
      const out = CR * crownShape(K.shape, 0.5) * (0.75 + rng() * 0.3);
      const d = norm([Math.cos(a) * out, up * (0.7 + rng() * 0.4) * (1 + (K.gravitropism ?? 0)), Math.sin(a) * out]);
      const len = Math.hypot(out, up) / (S * 1.3); // (its children spread it wider)
      limb([0, crownBase * (0.85 + rng() * 0.15), 0], d, len, p.trunkRadius * 0.5, K.orders);
    }
  }
  if (p.deadBranches > 0) deadBranches(p.deadBranches, Math.max(h, crownBase * 0.3), Math.max(h * 2, crownBase * 0.95));
  // (PLAN3 CW) a jungle tree's buttresses: thin plank roots flaring out from the bole's foot, each a
  // fin of a few segments falling to the ground; and its lianas: woody vines hanging from the limbs
  // to the undergrowth, swaying with the tree (drawn as its bark), leafy at their tops
  if (K.buttress > 0) {
    const R0 = p.trunkRadius;
    for (let k = 0; k < K.buttress; k++) {
      const a = (k / K.buttress) * Math.PI * 2 + (rng() - 0.5) * 0.6;
      const c = Math.cos(a), s = Math.sin(a);
      const up = R0 * (3 + rng() * 2.5), out = R0 * (2.6 + rng() * 1.6);
      // a fin: stacked thin segments from high on the bole down and out to the ground
      for (let f = 0; f < 3; f++) {
        const t = f / 3;
        seg([c * R0 * 0.8, up * (1 - t) + 0.05, s * R0 * 0.8], [c * (R0 + out * (1 - t * 0.2)), 0.02 + 0.08 * t, s * (R0 + out * (1 - t * 0.2))], Math.max(0.03, R0 * 0.16 * (1 - t * 0.4)));
      }
    }
  }
  if (K.lianas > 0) {
    for (let k = 0; k < K.lianas; k++) {
      const a = rng() * Math.PI * 2, out = CR * (0.35 + rng() * 0.5);
      const top = [Math.cos(a) * out, crownBase + (H - crownBase) * (0.2 + rng() * 0.4), Math.sin(a) * out];
      const low = Math.max(0.4, top[1] * (0.05 + rng() * 0.25));
      // (a slack loop down, then hanging straight)
      const mid = [top[0] * 0.8 + (rng() - 0.5), (top[1] + low) / 2, top[2] * 0.8 + (rng() - 0.5)];
      seg(top, mid, 0.035);
      seg(mid, [mid[0] * 0.95, low, mid[2] * 0.95], 0.03);
      leafBall(top, 0.6);
    }
  }
  const ignite = { p: [0, Math.max(h, Math.min(crownBase * 0.6, H * 0.2)), 0], radius: Math.max(0.3, h * 2), power: 20000 };
  return { prims, ignite, tree: tree() };
}

/** A palm: a leaning stem, a crown of arching fronds (leaves along them), dead fronds hanging under it. */
function palm({ p, S: K, h, rng, H, CR, seg, add, norm, tree, prims }) {
  const lean = rng() * Math.PI * 2;
  const bend = H * (0.04 + rng() * 0.06);
  const n = 6;
  const at = (k) => {
    const f = k / n;
    return [Math.cos(lean) * bend * f * f, H * 0.92 * f, Math.sin(lean) * bend * f * f];
  };
  // (a fern: no stem, its fronds from the ground; PLAN3 CW)
  if (!K.stemless) for (let k = 0; k < n; k++) seg(at(k), at(k + 1), p.trunkRadius * (1 - 0.25 * (k / n)), 'bark');
  const top = K.stemless ? [0, Math.max(h * 0.5, 0.05), 0] : at(n);
  const fw = K.frondWidth ?? 0.28; // (a frond's leaf, either side of its rib: a banana's paddle is broad)
  const fs = K.frondSegs ?? 3;
  const frond = (a, rise, droop, dead) => {
    let q = top;
    let d = norm([Math.cos(a), rise, Math.sin(a)]);
    const L = CR / fs;
    for (let s = 0; s < fs; s++) {
      const e = add(q, d, L);
      if (dead) seg(q, e, 0.03, 'deadWood');
      else {
        seg(q, e, 0.025);
        prims.push({ shape: 'capsule', a: q, b: e, r: fw, material: K.leaves, mode: 'fill', fill: p.foliageDensity * 0.8, moisture: p.foliageMoisture, color: K.leafColor, variation: 0.18, seed: rng() });
      }
      q = e;
      d = norm([d[0], d[1] - droop, d[2]]);
    }
  };
  for (let k = 0; k < p.branches; k++) frond((k / p.branches) * Math.PI * 2 + rng() * 0.3, 0.5 + rng() * 0.4, 0.55 + rng() * 0.2, false);
  // the skirt: last years' fronds, dry, hanging down the stem
  for (let k = 0; k < (p.deadBranches ?? 0); k++) frond(rng() * Math.PI * 2, -1.6, 0.3, true);
  const ignite = { p: [top[0], top[1] - 0.5, top[2]], radius: Math.max(0.3, h * 2), power: 20000 };
  return { prims, ignite, tree: tree() };
}

/**
 * A bamboo clump (PLAN3 DE): p.branches culms from a small disc of rhizome (denser in the middle),
 * each its own height (the young ones shorter) and thickness (p.trunkRadius the tallest's at its foot,
 * tapering to under half at its top), leaning out a little and bowing at the top under its leaves.
 * A culm is jointed: internodes short at its foot, longest at mid height, shorter again up top; each
 * skeleton segment is three internodes, its foot on a node (render/trees.js rings the nodes from
 * that). Hollow: its wood a third of a solid stem's (it burns quickly, the charred culms snap). From
 * every other node of its upper part a thin branch, alternating sides, rising then levelling, a spray
 * of leaves along its outer half (shorter toward the top); a plume of leaves at the tip. Dead culms,
 * dry and leaning out of the clump (p.deadBranches: a chance of one each).
 */
function bamboo({ p, h, rng, H, CR, prims, seg, tree, skeleton, S: K }) {
  const n = Math.max(1, Math.round(p.branches));
  const r0 = p.trunkRadius;
  const spread = Math.min(CR * 0.4, 0.12 + 0.045 * n);
  const leaf = (a, b, r) => prims.push({ shape: 'capsule', a, b, r, material: K.leaves, mode: 'fill', fill: p.foliageDensity * 0.75, moisture: p.foliageMoisture, color: K.leafColor, variation: 0.2, seed: rng() });
  const culm = (c, dead) => {
    const az = (c / n) * Math.PI * 2 + rng() * 0.9;
    const rr = spread * Math.sqrt(rng());
    const dx = Math.cos(az), dz = Math.sin(az);
    const Hc = H * (dead ? 0.5 + 0.2 * rng() : 0.62 + 0.38 * rng());
    const rc = Math.max(0.012, r0 * (0.6 + 0.4 * (Hc / H)));
    // (out from the clump's middle, more for the outer ones; the top bowing out under its leaves)
    const lean = (dead ? 0.35 : 0.03 + 0.08 * rng()) * (0.4 + rr / Math.max(spread, 1e-3));
    const arch = dead ? 0.05 : 0.06 + 0.1 * rng();
    const at = (f) => {
      const off = (lean * f + arch * f * f * f) * Hc;
      return [rr * dx + dx * off, Hc * f * (1 - 0.35 * (lean * f) ** 2), rr * dz + dz * off];
    };
    // the nodes (fractions of its length): internodes from ~0.8 % of it at the foot to ~3 % at mid height
    const nodes = [0];
    for (let f = 0; f < 1; ) {
      f += 0.008 + 0.03 * Math.sin(Math.PI * Math.min(1, f * 1.1));
      nodes.push(Math.min(1, f));
    }
    // the culm: a segment every three internodes, its foot on a node
    for (let k = 0; k + 1 < nodes.length; k += 3) {
      const f0 = nodes[k], f1 = nodes[Math.min(nodes.length - 1, k + 3)];
      seg(at(f0), at(f1), rc * (1 - 0.55 * (f0 + f1) * 0.5), dead ? 'deadWood' : K.wood);
      prims[prims.length - 1].density *= 0.35; // (hollow)
      skeleton[skeleton.length - 1].culm = true;
    }
    if (dead) return;
    // the branches from every other node of its upper part, alternating sides, and their leaves
    let side = rng() < 0.5 ? 1 : -1;
    for (let k = 2; k < nodes.length - 1; k += 2) {
      const f = nodes[k];
      if (f < 0.4) continue;
      side = -side;
      const q = at(f);
      const ba = az + side * (0.9 + 0.6 * rng()) + (rng() - 0.5) * 0.6;
      const reach = CR * (0.35 + 0.65 * Math.sin((Math.PI * (f - 0.4)) / 0.62)) * (0.7 + 0.5 * rng());
      const mid = [q[0] + Math.cos(ba) * reach * 0.5, q[1] + reach * 0.32, q[2] + Math.sin(ba) * reach * 0.5];
      const end = [q[0] + Math.cos(ba) * reach, q[1] + reach * 0.12, q[2] + Math.sin(ba) * reach];
      // (one thin segment: a second for its bend doubled the bark drawn for little seen)
      seg(q, [end[0], end[1] + reach * 0.1, end[2]], 0.008);
      leaf(mid, [end[0], end[1] - reach * 0.12, end[2]], 0.16 + 0.1 * (reach / Math.max(CR, 0.1)));
    }
    // the plume at its tip
    leaf(at(0.88), at(1), 0.22);
  };
  for (let c = 0; c < n; c++) culm(c, false);
  for (let k = 0; k < (p.deadBranches ?? 0); k++) if (rng() < 0.6) culm(rng() * n, true);
  return { prims, ignite: { p: [0, 0.3, 0], radius: Math.max(0.3, h * 2), power: 15000 }, tree: tree() };
}

/**
 * An ancient oak (a hero tree, centuries old): a massive short bole leaning a little and twisting,
 * flared at its foot into exposed roots running out over the ground and into it; hollow (a cavity
 * up its heart, open on one side: t.hollow, drawn by render/castleCourt.js); from the top of the
 * bole huge limbs reaching out low and wide, kinked and twisting as they go, the lowest sagging
 * towards their ends, two leaders climbing to the crown's top, every limb branching twice more
 * into twigs with heavy leaf clusters: a broad, low dome; a dead stag's-head limb over it. The
 * limbs' heights and reach (p.branches of them round the bole, from the seed) are its own:
 *  limb k: azimuth round the bole (even, jittered), elevation from a pattern (low 10-20°, higher
 *  30-45°), length to the crown's edge. Wood: oak (dense: it burns where it stands).
 */
function ancientOak({ p, S, h, rng, H, prims, seg, leafBall, add, norm, tree }) {
  const R0 = p.trunkRadius;
  const CR = p.crownRadius;
  const skeleton = tree().skeleton;
  const bark = (a, b, r, r1) => {
    prims.push({ shape: 'cylinder', a, b, r, material: 'bark', moisture: p.trunkMoisture });
    skeleton.push({ a, b, r: r * 1.04, r1, trunk: true });
  };
  // the bole: four lengths leaning and twisting, flared at the foot
  const Tt = Math.max(1.8, H * 0.21);
  const lean = rng() * Math.PI * 2;
  const pts = [];
  for (let k = 0; k <= 4; k++) {
    const f = k / 4;
    const off = 0.16 * f * f * R0;
    pts.push([Math.cos(lean + f * 1.4) * off, Tt * f, Math.sin(lean + f * 1.4) * off]);
  }
  for (let k = 0; k < 4; k++) {
    const r = R0 * (1.18 - 0.36 * ((k + 0.5) / 4));
    bark(pts[k], [pts[k + 1][0], pts[k + 1][1] + h * 0.5, pts[k + 1][2]], r, R0 * (1.18 - 0.36 * ((k + 1) / 4)));
  }
  const top = pts[4];
  // the roots: a flare of buttresses running out over the ground and down into it
  const nr = 7;
  for (let k = 0; k < nr; k++) {
    const a = (k / nr) * Math.PI * 2 + (rng() - 0.5) * 0.5;
    const out = R0 + 1.0 + rng() * 0.9;
    const c = Math.cos(a), sn = Math.sin(a);
    const r1 = R0 * (0.36 + rng() * 0.1);
    const p0 = [c * R0 * 0.55, 0.55 + rng() * 0.25, sn * R0 * 0.55];
    const p1 = [c * (R0 + 0.35), 0.22, sn * (R0 + 0.35)];
    const p2 = [c * out + (rng() - 0.5) * 0.4, 0.02, sn * out + (rng() - 0.5) * 0.4];
    const p3 = [c * (out + 0.9), -0.35, sn * (out + 0.9)];
    seg(p0, p1, r1);
    seg(p1, p2, r1 * 0.55);
    seg(p2, p3, r1 * 0.3);
  }
  // the hollow: a cavity up its heart, open on one side (+x of its frame) at the foot
  prims.push({ shape: 'capsule', a: [0, 0.7, 0], b: [top[0] * 0.5, Tt * 0.8, top[2] * 0.5], r: R0 * 0.52, mode: 'carve' });
  prims.push({ shape: 'capsule', a: [R0 * 0.35, 0.75, 0], b: [R0 * 1.3, 1.15, 0], r: R0 * 0.3, mode: 'carve' });
  const hollow = { p: [R0 * 1.0, 0.95, 0], n: [1, 0, 0], w: R0 * 0.62, h: R0 * 1.15 };
  // (its floor: punk, the dry rotten heartwood fallen in: tinder, where a fire in an old oak starts)
  prims.push({ shape: 'sphere', c: [R0 * 0.15, 0.72, 0], r: R0 * 0.42, material: 'deadWood', mode: 'fill', fill: 0.75 });
  // a limb: kinked lengths that twist as they go, sagging (droop) towards the end; branching
  // twice more, heavy leaf clusters at the twigs
  const turn = (d, da, de) => {
    const az = Math.atan2(d[2], d[0]) + da;
    const el = Math.max(-0.6, Math.min(1.45, Math.asin(Math.max(-1, Math.min(1, d[1]))) + de));
    return [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
  };
  const limb = (start, dir, len, r, order, droop) => {
    const n = order === 1 ? 4 : order === 2 ? 3 : 2;
    let q = start;
    let d = dir;
    for (let k = 0; k < n; k++) {
      const L = (len / n) * (0.85 + rng() * 0.3);
      const e = add(q, d, L);
      const rr = r * (1 - (0.55 * (k + 1)) / n);
      seg(q, e, Math.max(0.012, (r * (1 - (0.55 * k) / n) + rr) / 2));
      // its children: off the outer lengths
      if (order < 3 && k >= (order === 1 ? 1 : 0)) {
        const kids = order === 1 ? 1 + (rng() < 0.6 ? 1 : 0) : 1 + (rng() < 0.4 ? 1 : 0);
        for (let c = 0; c < kids; c++) {
          const side = rng() < 0.5 ? -1 : 1;
          const cd = turn(d, side * (0.5 + rng() * 0.6), 0.15 + rng() * 0.35);
          limb(e, cd, len * (order === 1 ? 0.5 : 0.55) * (0.75 + rng() * 0.4) * (1 - k / (n + 1)), rr * 0.62, order + 1, droop * 0.6);
        }
      }
      q = e;
      d = turn(d, (rng() - 0.5) * 0.55, (rng() - 0.5) * 0.3 - droop * (0.5 + k / n));
    }
    leafBall(q, order === 3 ? 0.75 + rng() * 0.35 : 1.0 + rng() * 0.3);
  };
  const ELEV = [0.2, 0.62, 0.3, 0.78, 0.24, 0.66, 0.42];
  const nb = Math.max(3, p.branches);
  const a0 = rng() * Math.PI * 2;
  for (let k = 0; k < nb; k++) {
    const a = a0 + (k / nb) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const el = ELEV[k % ELEV.length];
    const low = el < 0.35;
    const y0 = Tt * (0.78 + rng() * 0.2);
    const d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
    const start = [top[0] * 0.8 + Math.cos(a) * R0 * 0.45, y0, top[2] * 0.8 + Math.sin(a) * R0 * 0.45];
    // (the low limbs reach furthest, sagging; the higher ones climb into the crown)
    const len = CR * (low ? 0.95 : 0.85) * (0.9 + rng() * 0.2) / Math.cos(el * 0.6);
    limb(start, d, len, R0 * (low ? 0.46 : 0.4), 1, low ? 0.16 : 0.05);
  }
  // two leaders climbing to the crown's top
  for (let k = 0; k < 2; k++) {
    const a = a0 + Math.PI * (0.25 + k) + (rng() - 0.5) * 0.4;
    const d = norm([Math.cos(a) * 0.32, 1, Math.sin(a) * 0.32]);
    limb([top[0], Tt * 0.95, top[2]], d, (H - Tt) * 0.85, R0 * 0.42, 1, -0.04);
  }
  // a stag's head: a dead limb over the crown, bare and silver
  {
    const a = a0 + 1.9;
    const b0 = [top[0] + Math.cos(a) * 0.3, Tt * 0.98, top[2] + Math.sin(a) * 0.3];
    const b1 = add(b0, norm([Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25]), (H - Tt) * 0.75);
    seg(b0, b1, R0 * 0.16, 'deadWood');
    seg(b1, add(b1, norm([Math.cos(a + 0.8), 0.6, Math.sin(a + 0.8)]), 1.4), 0.05, 'deadWood');
    seg(b1, add(b1, norm([Math.cos(a - 0.9), 0.8, Math.sin(a - 0.9)]), 1.1), 0.04, 'deadWood');
  }
  if (p.deadBranches > 0) {
    for (let k = 0; k < p.deadBranches; k++) {
      const a = rng() * Math.PI * 2;
      const y = Tt * (0.45 + rng() * 0.4);
      seg([Math.cos(a) * R0 * 0.8, y, Math.sin(a) * R0 * 0.8], [Math.cos(a) * (R0 + 0.9), y + 0.25, Math.sin(a) * (R0 + 0.9)], 0.07, 'deadWood');
    }
  }
  const ignite = { p: [R0 * 0.15, 0.8, 0], radius: Math.max(0.45, h * 2), power: 30000 };
  return { prims, ignite, tree: { ...tree(), skeleton, hollow } };
}
