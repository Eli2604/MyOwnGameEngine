/**
 * Trees, generated procedurally from their kind (sim/treeKinds.js: the parameters of the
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
import { TREE_KINDS, GROWTH, treeKind } from '../sim/treeKinds.js';
import { FORM, formOf, clumpKind, shapeOf, crownShape, crownClumps, leanPoints } from './crownForm.js';
// (the generator's numbers: src/files/rules/trees.json, read once here; FEAT-490 WP-AUDITPORT4)
import TREES from '../files/rules/trees.json' with { type: 'json' };

/**
 * A tree's build (FEAT-490, WP-AUDITPORT4): its model file (public/library/models/tree.json: its label and parameters, the
 * editor's knobs) names this maker (`treeBuild`, models/recordModel.js); the growth stays code (the user's decision,
 * 2026-12-19), its numbers src/files/rules/trees.json. → { prims, ignite, tree }
 */
export function treeBuild(p, ctx) {
  return foliageOverTwigs(growTree(p, ctx), ctx.h);
}

/**
 * In a coarse world (voxels of 0.4 m and more: the camp island's 0.5, the great forest's, the city's 1 m)
 * a twig (a branch thinner than half a voxel: a share of a voxel's wood, its density) is still drawn at
 * least a voxel thick (models/voxelizer.js insideFn: minT), so the twigs of a crown took every voxel of it
 * and its leaves and needles ('fill': only empty voxels) found hardly any left: a 6.5 m pine at 0.5 m had
 * 9 voxels of needles (424 at 0.25 m) and was drawn as a bare pole (render/trees.js: a leaf card per leaf
 * voxel). There the foliage is laid first and the twigs only where it left the voxels empty; the branches
 * are drawn from the skeleton all the same. (Finer worlds as they were.)
 */
const COARSE = TREES.module.COARSE;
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
    const shape = p.varied >= TREES.form.shape ? drawn : null;
    const CR = Math.min(p.crownRadius, H * TREES.form.CR) / Math.sqrt(shape?.aspect ?? 1);
    const moist = p.trunkMoisture;
    // a branch segment; thin ones get their real cross-section as density
    const seg = (a, b, r, material = S.wood) => {
      const density = r < h / 2 ? Math.max(TREES.form.seg.density, (Math.PI * r * r) / (h * h)) : 1;
      prims.push({ shape: 'capsule', a, b, r, material, moisture: material === 'deadWood' ? undefined : moist, density });
      skeleton.push({ a, b, r, dead: material === 'deadWood' });
    };
    // dead, self-pruned branches low on the trunk (from `from` up to `to` m), drooping a little
    const deadBranches = (n, from, to) => {
      for (let k = 0; k < n; k++) {
        const y = from + (n > 1 ? ((to - from) * k) / (n - 1) : 0);
        const a = rng() * Math.PI * 2;
        const l = CR * (TREES.form.deadBranches.l[0] + rng() * TREES.form.deadBranches.l[1]);
        seg([0, y, 0], [Math.cos(a) * l, y - l * TREES.form.deadBranches.seg[0], Math.sin(a) * l], TREES.form.deadBranches.seg[1], 'deadWood');
      }
    };
    const leafBall = (c, r) =>
      prims.push({
        shape: 'sphere', c, r, material: S.leaves, mode: 'fill', fill: p.foliageDensity, moisture: p.foliageMoisture,
        color: S.leafColor, variation: TREES.form.leafBall.primsVariation, seed: rng(),
      });
    const add = (v, d, l) => [v[0] + d[0] * l, v[1] + d[1] * l, v[2] + d[2] * l];
    const norm = (d) => {
      const l = Math.hypot(...d) || 1;
      return [d[0] / l, d[1] / l, d[2] / l];
    };
    // a tapered trunk in a few segments
    const trunk = (top, r0, r1) => {
      const n = TREES.form.trunk.n;
      for (let k = 0; k < n; k++) {
        const y0 = (top * k) / n;
        const y1 = (top * (k + 1)) / n;
        const r = r0 + ((r1 - r0) * (k + TREES.form.trunk.r)) / n;
        prims.push({ shape: 'cylinder', a: [0, y0, 0], b: [0, y1 + h * TREES.form.trunk.primsB, 0], r, material: 'bark', moisture: moist });
        skeleton.push({ a: [0, y0, 0], b: [0, y1 + h * TREES.form.trunk.skeletonB, 0], r: r * (1 + TREES.form.trunk.skeletonR), r1: r0 + ((r1 - r0) * (k + 1)) / n, trunk: true });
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
      trunk(H * TREES.pine.trunk[0], p.trunkRadius, p.trunkRadius * TREES.pine.trunk[1]);
      const crownBase = Math.min(H * TREES.pine.crownBase[0], H * TREES.pine.crownBase[1] * (shape?.base ?? 1));
      // dead, self-pruned branches low on the trunk
      for (let k = 0; k < (p.deadBranches ?? TREES.pine.value); k++) {
        const y = H * (TREES.pine.y[0] + k * TREES.pine.y[1]);
        const a = rng() * Math.PI * 2;
        const l = CR * (TREES.pine.l[0] + rng() * TREES.pine.l[1]);
        seg([0, y, 0], [Math.cos(a) * l, y - l * TREES.pine.seg[0], Math.sin(a) * l], TREES.pine.seg[1], 'deadWood');
      }
      // whorls of branches, shorter towards the top (cone)
      const whorls = Math.max(TREES.pine.whorls[0], Math.round((H - crownBase) / TREES.pine.whorls[1]));
      for (let wi = 0; wi < whorls; wi++) {
        const f = wi / whorls;
        const y = crownBase + (H * TREES.pine.y[2] - crownBase) * f;
        const len = CR * (1 - f) * (TREES.pine.len[0] + rng() * TREES.pine.len[1]) + TREES.pine.len[2];
        const nb = TREES.pine.nb[0] + Math.floor(rng() * TREES.pine.nb[1]);
        const a0 = rng() * Math.PI * 2;
        for (let b = 0; b < nb; b++) {
          const a = a0 + (b / nb) * Math.PI * 2 + (rng() - 0.5) * TREES.pine.a;
          const d = norm([Math.cos(a), -TREES.pine.norm[0] - TREES.pine.norm[1] * (1 - f), Math.sin(a)]);
          const end = add([0, y, 0], d, len);
          seg([0, y, 0], end, Math.max(TREES.pine.seg[2], p.trunkRadius * TREES.pine.seg[3] * (1 - f * TREES.pine.seg[4])));
          // needle clusters along the outer part of the branch, drooping a little at the tip
          const nc = Math.max(1, Math.round(len / TREES.pine.nc));
          for (let c = 1; c <= nc; c++) leafBall(add([0, y, 0], d, (len * c) / nc), TREES.pine.leafBall[0] + TREES.pine.leafBall[1] * (1 - f) * (c / nc));
        }
      }
      leafBall([0, H * TREES.pine.leafBall[2], 0], TREES.pine.leafBall[3]);
      ignite = { p: [0, H * TREES.pine.igniteP, 0], radius: Math.max(TREES.pine.igniteRadius, h * 2), power: TREES.pine.ignitePower };
      return { prims, ignite, tree: tree(), shape };
    }

    if (S.form === 'willow') {
      const tTop = H * TREES.willow.tTop;
      trunk(tTop, p.trunkRadius * TREES.willow.trunk[0], p.trunkRadius * TREES.willow.trunk[1]);
      // limbs rising and arching outwards
      const limbs = p.branches;
      for (let k = 0; k < limbs; k++) {
        const a = (k / limbs) * Math.PI * 2 + rng() * TREES.willow.a;
        const out = CR * (TREES.willow.out[0] + rng() * TREES.willow.out[1]);
        const peak = [Math.cos(a) * out * TREES.willow.peak[0], H * (TREES.willow.peak[1] + rng() * TREES.willow.peak[2]), Math.sin(a) * out * TREES.willow.peak[3]];
        const tip = [Math.cos(a) * out, H * (TREES.willow.tip[0] + rng() * TREES.willow.tip[1]), Math.sin(a) * out];
        const r = p.trunkRadius * TREES.willow.r;
        seg([0, tTop, 0], peak, r);
        seg(peak, tip, r * TREES.willow.seg[0]);
        // long hanging whips with leaves along them, from the arching limb
        const whips = TREES.willow.whips[0] + Math.floor(rng() * TREES.willow.whips[1]);
        for (let wq = 0; wq < whips; wq++) {
          const t = TREES.willow.t[0] + TREES.willow.t[1] * (wq / whips);
          const from = [peak[0] + (tip[0] - peak[0]) * t, peak[1] + (tip[1] - peak[1]) * t, peak[2] + (tip[2] - peak[2]) * t];
          const spread = TREES.willow.spread[0] + rng() * TREES.willow.spread[1];
          const sa = rng() * Math.PI * 2;
          const mid = [from[0] + Math.cos(sa) * spread * TREES.willow.mid[0], from[1] + TREES.willow.mid[1], from[2] + Math.sin(sa) * spread * TREES.willow.mid[2]];
          const drop = from[1] * (TREES.willow.drop[0] + rng() * TREES.willow.drop[1]);
          const end = [mid[0] + Math.cos(sa) * spread * TREES.willow.end[0], Math.max(TREES.willow.end[1], from[1] - drop), mid[2] + Math.sin(sa) * spread * TREES.willow.end[2]];
          seg(from, mid, TREES.willow.seg[1]);
          seg(mid, end, TREES.willow.seg[2]);
          // leaves hang as a narrow curtain along the whip
          prims.push({
            shape: 'capsule', a: mid, b: end, r: TREES.willow.primsR, material: S.leaves, mode: 'fill', fill: p.foliageDensity * TREES.willow.primsFill,
            moisture: p.foliageMoisture, color: S.leafColor, variation: TREES.willow.primsVariation, seed: rng(),
          });
        }
      }
      if (p.deadBranches > 0) deadBranches(p.deadBranches, tTop * TREES.willow.dead.deadBranches[0], tTop * TREES.willow.dead.deadBranches[1]);
      ignite = { p: [0, H * TREES.willow.igniteP, 0], radius: Math.max(TREES.willow.igniteRadius, h * 2), power: TREES.willow.ignitePower };
      return { prims, ignite, tree: tree() };
    }

    // oak: trunk forking into heavy limbs that reach into clumps of leaves (AAA-8: clumped)
    if (clumpKind(kind)) {
      const base = clumped(G, S);
      if (p.deadBranches > 0) deadBranches(p.deadBranches, base * TREES.oakClumped.dead.deadBranches[0], base * TREES.oakClumped.dead.deadBranches[1]);
      ignite = { p: [0, base * TREES.oakClumped.igniteP, 0], radius: Math.max(TREES.oakClumped.igniteRadius, h * 2), power: TREES.oakClumped.ignitePower };
      return { prims, ignite, tree: tree(), shape };
    }
    // (the oak as it grew before the clumps: its kind taken out of crowns.json form.clumps.kinds)
    const tTop = H * TREES.oak.tTop;
    trunk(tTop, p.trunkRadius * TREES.oak.trunk[0], p.trunkRadius * TREES.oak.trunk[1]);
    const grow = (start, dir, len, r, depth) => {
      const end = add(start, dir, len);
      seg(start, end, r);
      if (depth === 0 || len < TREES.oak.grow.value[0]) {
        leafBall(end, Math.max(TREES.oak.grow.leafBall[0], len * TREES.oak.grow.leafBall[1]));
        return;
      }
      const kids = depth === 3 ? 2 : 2 + Math.floor(rng() * 2);
      for (let k = 0; k < kids; k++) {
        const a = rng() * Math.PI * 2;
        const d = norm([dir[0] + Math.cos(a) * TREES.oak.grow.norm[0], dir[1] + TREES.oak.grow.norm[1] + rng() * TREES.oak.grow.norm[2], dir[2] + Math.sin(a) * TREES.oak.grow.norm[3]]);
        // oaks spread wide: limbs flatten out
        d[1] *= TREES.oak.grow.value[1];
        grow(end, norm(d), len * (TREES.oak.grow.grow[0] + rng() * TREES.oak.grow.grow[1]), r * TREES.oak.grow.grow[2], depth - 1);
      }
    };
    for (let k = 0; k < p.branches; k++) {
      const a = (k / p.branches) * Math.PI * 2 + rng() * TREES.oak.a;
      const up = TREES.oak.up[0] + rng() * TREES.oak.up[1];
      const dir = norm([Math.cos(a), up, Math.sin(a)]);
      grow([0, tTop * (TREES.oak.grow_[0] + rng() * TREES.oak.grow_[1]), 0], dir, CR * TREES.oak.grow_[2], p.trunkRadius * TREES.oak.grow_[3], TREES.oak.grow_[4]);
    }
    if (p.deadBranches > 0) deadBranches(p.deadBranches, tTop * TREES.oak.dead.deadBranches[0], tTop * TREES.oak.dead.deadBranches[1]);
    ignite = { p: [0, tTop * TREES.oak.igniteP, 0], radius: Math.max(TREES.oak.igniteRadius, h * 2), power: TREES.oak.ignitePower };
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
  const base = Math.min(H * TREES.clumped.base[0], H * (K.crownBase ?? TREES.clumped.base[1]) * (shape?.base ?? 1));
  const radius = Math.max(TREES.clumped.radius, CR);
  const sh = shape?.shift ?? [0, 0];
  const env = { base, top: H, radius, shape: K.shape ?? 'round', shift: [sh[0] * radius, sh[1] * radius] };
  const clumps = crownClumps(env, rng, age);
  // the bole up to the fork, at the crown's base (the lowest clumps reached by limbs out and a little down)
  const fork = Math.max(h, base * TREES.clumped.fork);
  const rTop = p.trunkRadius * (K.taper ?? TREES.clumped.rTop);
  trunk(fork, p.trunkRadius * TREES.clumped.trunk, rTop);
  const F0 = [0, fork, 0];
  // the limbs round the stem; each clump to the limb nearest its way round (over the stem: the leader)
  const nL = Math.max(2, p.branches);
  const a0 = rng() * Math.PI * 2;
  const limbAz = Array.from({ length: nL }, (_, k) => a0 + (k / nL) * Math.PI * 2 + (rng() - 0.5) * TREES.clumped.value[0]);
  const groups = Array.from({ length: nL + 1 }, () => []);
  const angle = (u, v) => Math.abs(Math.atan2(Math.sin(u - v), Math.cos(u - v)));
  for (const q of clumps) {
    const out = Math.hypot(q.c[0], q.c[2]);
    if (out < radius * TREES.clumped.value[1]) {
      groups[nL].push(q);
      continue;
    }
    const az = Math.atan2(q.c[2], q.c[0]);
    let best = 0;
    for (let k = 1; k < nL; k++) if (angle(az, limbAz[k]) < angle(az, limbAz[best])) best = k;
    groups[best].push(q);
  }
  const rL = Math.max(TREES.clumped.rL[0], rTop / Math.sqrt(nL) * TREES.clumped.rL[1]);
  groups.forEach((G, k) => {
    if (!G.length) return;
    // the limb: to its clumps' middle (limbReach of the way), bent once
    const m = [0, 1, 2].map((e) => G.reduce((s, q) => s + q.c[e], 0) / G.length);
    const E = [0, 1, 2].map((e) => F0[e] + (m[e] - F0[e]) * F.limbReach);
    const M = [(F0[0] + E[0]) / 2 + (rng() - 0.5) * TREES.clumped.M[0], (F0[1] + E[1]) / 2 + (E[1] - F0[1]) * TREES.clumped.M[1] * (rng() - TREES.clumped.M[2]), (F0[2] + E[2]) / 2 + (rng() - 0.5) * TREES.clumped.M[3]];
    const r = k === nL ? rL * TREES.clumped.r : rL;
    seg(F0, M, r);
    seg(M, E, Math.max(TREES.clumped.seg[0], r * TREES.clumped.seg[1]));
    for (const q of G) {
      // (from the limb's nearest point, at least part way out along it)
      const A = nearOnLimb(q.c, F0, M, E);
      seg(A, q.c, Math.max(TREES.clumped.seg[2], r * TREES.clumped.seg[3]));
      // twigs out of the clump's middle, away from the stem, each a leaf ball at its end
      const outDir = norm([q.c[0] - env.shift[0] * TREES.clumped.norm[0], (q.c[1] - (base + H) / 2) * TREES.clumped.norm[1] + q.r * TREES.clumped.norm[2], q.c[2] - env.shift[1] * TREES.clumped.norm[3]]);
      const nt = F.twigs + (rng() < TREES.clumped.nt ? 1 : 0);
      for (let t = 0; t < nt; t++) {
        const d = spreadFrom(outDir, TREES.clumped.spreadFrom[0] + rng() * TREES.clumped.spreadFrom[1], (t / nt) * Math.PI * 2 + rng(), norm);
        const e = add(q.c, d, q.r * F.twigLength * (TREES.clumped.add[0] + rng() * TREES.clumped.add[1]));
        seg(q.c, e, TREES.clumped.seg[4]);
        leafBall(e, q.r * F.ball * (TREES.clumped.leafBall[0] + rng() * TREES.clumped.leafBall[1]));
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
  const p = on(F0, M, TREES.nearOnLimb.on);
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
  const div = (K.divergence ?? TREES.branching.div) * DEG;
  const ang = (K.branchAngle ?? TREES.branching.ang) * DEG;
  let phase = rng() * Math.PI * 2;
  const leaf = K.leafSize ?? TREES.branching.leaf;
  // a branch: two half-segments, the second bent by gravitropism; then its children
  const limb = (start, dir, len, r, depth) => {
    const mid = add(start, dir, len / 2);
    seg(start, mid, r);
    const d2 = norm([dir[0], dir[1] + (K.gravitropism ?? 0), dir[2]]);
    const end = add(mid, d2, len / 2);
    seg(mid, end, Math.max(TREES.branching.limb.seg[0], r * TREES.branching.limb.seg[1]));
    if (K.needlesAlong) leafBall(mid, leaf * TREES.branching.limb.leafBall[0]);
    if (depth <= 1 || len < TREES.branching.limb.value) {
      leafBall(end, Math.max(leaf, len * TREES.branching.limb.leafBall[1]));
      return;
    }
    const kids = K.kids + (rng() < TREES.branching.limb.kids ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      phase += div;
      const t = TREES.branching.limb.t[0] + (TREES.branching.limb.t[1] * (k + 1)) / kids;
      const from = t < TREES.branching.limb.from ? add(start, dir, len * t) : add(mid, d2, len * (t - TREES.branching.limb.add));
      const cd = spreadFrom(t < TREES.branching.limb.spreadFrom[0] ? dir : d2, Math.min(ang, TREES.branching.limb.spreadFrom[1] * DEG) * (TREES.branching.limb.spreadFrom[2] + rng() * TREES.branching.limb.spreadFrom[3]), phase, norm);
      limb(from, cd, len * K.lengthRatio * (TREES.branching.limb.limb[0] + rng() * TREES.branching.limb.limb[1]), Math.max(TREES.branching.limb.limb[2], r * K.radiusRatio), depth - 1);
    }
    if (K.needlesAlong) leafBall(end, Math.max(leaf * TREES.branching.limb.leafBall[2], len * TREES.branching.limb.leafBall[3]));
  };
  const S = 1 + K.lengthRatio + K.lengthRatio ** 2; // (how far a limb and its children reach, in limb lengths)
  let crownBase;
  if (K.excurrent) {
    crownBase = H * Math.min(TREES.branching.excurrent.crownBase, K.crownBase * (shape?.base ?? 1));
    trunk(H * TREES.branching.excurrent.trunk, p.trunkRadius, p.trunkRadius * K.taper);
    const top = H * TREES.branching.excurrent.top;
    // where the laterals leave the leader: in whorls, or one by one round it by the divergence
    const at = [];
    if (K.whorl) {
      const n = Math.max(TREES.branching.excurrent.n[0], Math.round((top - crownBase) / K.whorlGap));
      for (let wi = 0; wi < n; wi++) {
        const nb = K.whorl - 1 + Math.floor(rng() * TREES.branching.excurrent.nb);
        const a0 = rng() * Math.PI * 2;
        for (let b = 0; b < nb; b++) at.push([wi / n, a0 + (b / nb) * Math.PI * 2 + (rng() - 0.5) * TREES.branching.excurrent.at[0]]);
      }
    } else {
      const n = Math.max(TREES.branching.excurrent.n[1], Math.round(p.branches * K.laterals));
      for (let k = 0; k < n; k++) at.push([(k + rng() * TREES.branching.excurrent.at[1]) / n, (phase += div)]);
    }
    for (const [f, a] of at) {
      const y = crownBase + (top - crownBase) * f;
      const reach = CR * crownShape(K.shape, f) * (TREES.branching.excurrent.reach[0] + rng() * TREES.branching.excurrent.reach[1]) + TREES.branching.excurrent.reach[2];
      const d = spreadFrom([0, 1, 0], ang, a, norm);
      const r = Math.max(TREES.branching.excurrent.r[0], p.trunkRadius * TREES.branching.excurrent.r[1] * (1 - f * TREES.branching.excurrent.r[2]));
      limb([0, y, 0], d, reach / (1 + K.lengthRatio * TREES.branching.excurrent.limb), r, K.orders);
    }
    leafBall([0, H * TREES.branching.excurrent.leafBall, 0], leaf);
  } else if (clumpKind(G.kind)) {
    // the bole forking into limbs that reach into clumps of foliage (AAA-8)
    crownBase = clumped(G, K);
  } else {
    // the bole, then limbs from its top reaching out to the crown's edge and up to its top
    crownBase = H * K.crownBase;
    trunk(crownBase, p.trunkRadius * TREES.branching.decurrent.trunk, p.trunkRadius * K.taper);
    const up = H * TREES.branching.decurrent.up - crownBase;
    for (let k = 0; k < p.branches; k++) {
      const a = (k / p.branches) * Math.PI * 2 + rng() * TREES.branching.decurrent.a;
      const out = CR * crownShape(K.shape, TREES.branching.decurrent.crownShape) * (TREES.branching.decurrent.out[0] + rng() * TREES.branching.decurrent.out[1]);
      const d = norm([Math.cos(a) * out, up * (TREES.branching.decurrent.norm[0] + rng() * TREES.branching.decurrent.norm[1]) * (1 + (K.gravitropism ?? 0)), Math.sin(a) * out]);
      const len = Math.hypot(out, up) / (S * TREES.branching.decurrent.len); // (its children spread it wider)
      limb([0, crownBase * (TREES.branching.decurrent.limb[0] + rng() * TREES.branching.decurrent.limb[1]), 0], d, len, p.trunkRadius * TREES.branching.decurrent.limb[2], K.orders);
    }
  }
  if (p.deadBranches > 0) deadBranches(p.deadBranches, Math.max(h, crownBase * TREES.branching.dead.deadBranches[0]), Math.max(h * 2, crownBase * TREES.branching.dead.deadBranches[1]));
  // (PLAN3 CW) a jungle tree's buttresses: thin plank roots flaring out from the bole's foot, each a
  // fin of a few segments falling to the ground; and its lianas: woody vines hanging from the limbs
  // to the undergrowth, swaying with the tree (drawn as its bark), leafy at their tops
  if (K.buttress > 0) {
    const R0 = p.trunkRadius;
    for (let k = 0; k < K.buttress; k++) {
      const a = (k / K.buttress) * Math.PI * 2 + (rng() - 0.5) * TREES.branching.buttress.a;
      const c = Math.cos(a), s = Math.sin(a);
      const up = R0 * (TREES.branching.buttress.up[0] + rng() * TREES.branching.buttress.up[1]), out = R0 * (TREES.branching.buttress.out[0] + rng() * TREES.branching.buttress.out[1]);
      // a fin: stacked thin segments from high on the bole down and out to the ground
      for (let f = 0; f < TREES.branching.buttress.value; f++) {
        const t = f / TREES.branching.buttress.t;
        seg([c * R0 * TREES.branching.buttress.seg[0], up * (1 - t) + TREES.branching.buttress.seg[1], s * R0 * TREES.branching.buttress.seg[2]], [c * (R0 + out * (1 - t * TREES.branching.buttress.seg[3])), TREES.branching.buttress.seg[4] + TREES.branching.buttress.seg[5] * t, s * (R0 + out * (1 - t * TREES.branching.buttress.seg[6]))], Math.max(TREES.branching.buttress.seg[7], R0 * TREES.branching.buttress.seg[8] * (1 - t * TREES.branching.buttress.seg[9])));
      }
    }
  }
  if (K.lianas > 0) {
    for (let k = 0; k < K.lianas; k++) {
      const a = rng() * Math.PI * 2, out = CR * (TREES.branching.lianas.out[0] + rng() * TREES.branching.lianas.out[1]);
      const top = [Math.cos(a) * out, crownBase + (H - crownBase) * (TREES.branching.lianas.top[0] + rng() * TREES.branching.lianas.top[1]), Math.sin(a) * out];
      const low = Math.max(TREES.branching.lianas.low[0], top[1] * (TREES.branching.lianas.low[1] + rng() * TREES.branching.lianas.low[2]));
      // (a slack loop down, then hanging straight)
      const mid = [top[0] * TREES.branching.lianas.mid[0] + (rng() - 0.5), (top[1] + low) / 2, top[2] * TREES.branching.lianas.mid[1] + (rng() - 0.5)];
      seg(top, mid, TREES.branching.lianas.seg[0]);
      seg(mid, [mid[0] * TREES.branching.lianas.seg[1], low, mid[2] * TREES.branching.lianas.seg[2]], TREES.branching.lianas.seg[3]);
      leafBall(top, TREES.branching.lianas.leafBall);
    }
  }
  const ignite = { p: [0, Math.max(h, Math.min(crownBase * TREES.branching.igniteP[0], H * TREES.branching.igniteP[1])), 0], radius: Math.max(TREES.branching.igniteRadius, h * 2), power: TREES.branching.ignitePower };
  return { prims, ignite, tree: tree() };
}

/** A palm: a leaning stem, a crown of arching fronds (leaves along them), dead fronds hanging under it. */
function palm({ p, S: K, h, rng, H, CR, seg, add, norm, tree, prims }) {
  const lean = rng() * Math.PI * 2;
  const bend = H * (TREES.palm.bend[0] + rng() * TREES.palm.bend[1]);
  const n = TREES.palm.n;
  const at = (k) => {
    const f = k / n;
    return [Math.cos(lean) * bend * f * f, H * TREES.palm.at.return * f, Math.sin(lean) * bend * f * f];
  };
  // (a fern: no stem, its fronds from the ground; PLAN3 CW)
  if (!K.stemless) for (let k = 0; k < n; k++) seg(at(k), at(k + 1), p.trunkRadius * (1 - TREES.palm.stem.seg * (k / n)), 'bark');
  const top = K.stemless ? [0, Math.max(h * TREES.palm.top[0], TREES.palm.top[1]), 0] : at(n);
  const fw = K.frondWidth ?? TREES.palm.fw; // (a frond's leaf, either side of its rib: a banana's paddle is broad)
  const fs = K.frondSegs ?? TREES.palm.fs;
  const frond = (a, rise, droop, dead) => {
    let q = top;
    let d = norm([Math.cos(a), rise, Math.sin(a)]);
    const L = CR / fs;
    for (let s = 0; s < fs; s++) {
      const e = add(q, d, L);
      if (dead) seg(q, e, TREES.palm.frond.seg[0], 'deadWood');
      else {
        seg(q, e, TREES.palm.frond.seg[1]);
        prims.push({ shape: 'capsule', a: q, b: e, r: fw, material: K.leaves, mode: 'fill', fill: p.foliageDensity * TREES.palm.frond.primsFill, moisture: p.foliageMoisture, color: K.leafColor, variation: TREES.palm.frond.primsVariation, seed: rng() });
      }
      q = e;
      d = norm([d[0], d[1] - droop, d[2]]);
    }
  };
  for (let k = 0; k < p.branches; k++) frond((k / p.branches) * Math.PI * 2 + rng() * TREES.palm.frond_[0], TREES.palm.frond_[1] + rng() * TREES.palm.frond_[2], TREES.palm.frond_[3] + rng() * TREES.palm.frond_[4], false);
  // the skirt: last years' fronds, dry, hanging down the stem
  for (let k = 0; k < (p.deadBranches ?? 0); k++) frond(rng() * Math.PI * 2, -TREES.palm.frond_[5], TREES.palm.frond_[6], true);
  const ignite = { p: [top[0], top[1] - TREES.palm.igniteP, top[2]], radius: Math.max(TREES.palm.igniteRadius, h * 2), power: TREES.palm.ignitePower };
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
  const spread = Math.min(CR * TREES.bamboo.spread[0], TREES.bamboo.spread[1] + TREES.bamboo.spread[2] * n);
  const leaf = (a, b, r) => prims.push({ shape: 'capsule', a, b, r, material: K.leaves, mode: 'fill', fill: p.foliageDensity * TREES.bamboo.leaf.primsFill, moisture: p.foliageMoisture, color: K.leafColor, variation: TREES.bamboo.leaf.primsVariation, seed: rng() });
  const culm = (c, dead) => {
    const az = (c / n) * Math.PI * 2 + rng() * TREES.bamboo.culm.az;
    const rr = spread * Math.sqrt(rng());
    const dx = Math.cos(az), dz = Math.sin(az);
    const Hc = H * (dead ? TREES.bamboo.culm.Hc[0] + TREES.bamboo.culm.Hc[1] * rng() : TREES.bamboo.culm.Hc[2] + TREES.bamboo.culm.Hc[3] * rng());
    const rc = Math.max(TREES.bamboo.culm.rc[0], r0 * (TREES.bamboo.culm.rc[1] + TREES.bamboo.culm.rc[2] * (Hc / H)));
    // (out from the clump's middle, more for the outer ones; the top bowing out under its leaves)
    const lean = (dead ? TREES.bamboo.culm.lean[0] : TREES.bamboo.culm.lean[1] + TREES.bamboo.culm.lean[2] * rng()) * (TREES.bamboo.culm.lean[3] + rr / Math.max(spread, 1e-3));
    const arch = dead ? TREES.bamboo.culm.arch[0] : TREES.bamboo.culm.arch[1] + TREES.bamboo.culm.arch[2] * rng();
    const at = (f) => {
      const off = (lean * f + arch * f * f * f) * Hc;
      return [rr * dx + dx * off, Hc * f * (1 - TREES.bamboo.culm.at.return * (lean * f) ** 2), rr * dz + dz * off];
    };
    // the nodes (fractions of its length): internodes from ~0.8 % of it at the foot to ~3 % at mid height
    const nodes = [0];
    for (let f = 0; f < 1; ) {
      f += TREES.bamboo.culm.f[0] + TREES.bamboo.culm.f[1] * Math.sin(Math.PI * Math.min(1, f * TREES.bamboo.culm.f[2]));
      nodes.push(Math.min(1, f));
    }
    // the culm: a segment every three internodes, its foot on a node
    for (let k = 0; k + 1 < nodes.length; k += TREES.bamboo.culm.k) {
      const f0 = nodes[k], f1 = nodes[Math.min(nodes.length - 1, k + TREES.bamboo.culm.f1)];
      seg(at(f0), at(f1), rc * (1 - TREES.bamboo.culm.seg[0] * (f0 + f1) * TREES.bamboo.culm.seg[1]), dead ? 'deadWood' : K.wood);
      prims[prims.length - 1].density *= TREES.bamboo.culm.density; // (hollow)
      skeleton[skeleton.length - 1].culm = true;
    }
    if (dead) return;
    // the branches from every other node of its upper part, alternating sides, and their leaves
    let side = rng() < TREES.bamboo.culm.side ? 1 : -1;
    for (let k = 2; k < nodes.length - 1; k += 2) {
      const f = nodes[k];
      if (f < TREES.bamboo.culm.value) continue;
      side = -side;
      const q = at(f);
      const ba = az + side * (TREES.bamboo.culm.ba[0] + TREES.bamboo.culm.ba[1] * rng()) + (rng() - 0.5) * TREES.bamboo.culm.ba[2];
      const reach = CR * (TREES.bamboo.culm.reach[0] + TREES.bamboo.culm.reach[1] * Math.sin((Math.PI * (f - TREES.bamboo.culm.reach[2])) / TREES.bamboo.culm.reach[3])) * (TREES.bamboo.culm.reach[4] + TREES.bamboo.culm.reach[5] * rng());
      const mid = [q[0] + Math.cos(ba) * reach * TREES.bamboo.culm.mid[0], q[1] + reach * TREES.bamboo.culm.mid[1], q[2] + Math.sin(ba) * reach * TREES.bamboo.culm.mid[2]];
      const end = [q[0] + Math.cos(ba) * reach, q[1] + reach * TREES.bamboo.culm.end, q[2] + Math.sin(ba) * reach];
      // (one thin segment: a second for its bend doubled the bark drawn for little seen)
      seg(q, [end[0], end[1] + reach * TREES.bamboo.culm.seg[2], end[2]], TREES.bamboo.culm.seg[3]);
      leaf(mid, [end[0], end[1] - reach * TREES.bamboo.culm.leaf[0], end[2]], TREES.bamboo.culm.leaf[1] + TREES.bamboo.culm.leaf[2] * (reach / Math.max(CR, TREES.bamboo.culm.leaf[3])));
    }
    // the plume at its tip
    leaf(at(TREES.bamboo.culm.at_), at(1), TREES.bamboo.culm.leaf[4]);
  };
  for (let c = 0; c < n; c++) culm(c, false);
  for (let k = 0; k < (p.deadBranches ?? 0); k++) if (rng() < TREES.bamboo.value) culm(rng() * n, true);
  return { prims, ignite: { p: [0, TREES.bamboo.p, 0], radius: Math.max(TREES.bamboo.radius, h * 2), power: TREES.bamboo.power }, tree: tree() };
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
    skeleton.push({ a, b, r: r * TREES.ancientOak.bark.skeletonR, r1, trunk: true });
  };
  // the bole: four lengths leaning and twisting, flared at the foot
  const Tt = Math.max(TREES.ancientOak.Tt[0], H * TREES.ancientOak.Tt[1]);
  const lean = rng() * Math.PI * 2;
  const pts = [];
  for (let k = 0; k <= TREES.ancientOak.value[0]; k++) {
    const f = k / TREES.ancientOak.f;
    const off = TREES.ancientOak.off * f * f * R0;
    pts.push([Math.cos(lean + f * TREES.ancientOak.pts[0]) * off, Tt * f, Math.sin(lean + f * TREES.ancientOak.pts[1]) * off]);
  }
  for (let k = 0; k < TREES.ancientOak.value[1]; k++) {
    const r = R0 * (TREES.ancientOak.r[0] - TREES.ancientOak.r[1] * ((k + TREES.ancientOak.r[2]) / TREES.ancientOak.r[3]));
    bark(pts[k], [pts[k + 1][0], pts[k + 1][1] + h * TREES.ancientOak.bark_[0], pts[k + 1][2]], r, R0 * (TREES.ancientOak.bark_[1] - TREES.ancientOak.bark_[2] * ((k + 1) / TREES.ancientOak.bark_[3])));
  }
  const top = pts[4];
  // the roots: a flare of buttresses running out over the ground and down into it
  const nr = TREES.ancientOak.nr;
  for (let k = 0; k < nr; k++) {
    const a = (k / nr) * Math.PI * 2 + (rng() - 0.5) * TREES.ancientOak.a[0];
    const out = R0 + 1.0 + rng() * TREES.ancientOak.out;
    const c = Math.cos(a), sn = Math.sin(a);
    const r1 = R0 * (TREES.ancientOak.r1[0] + rng() * TREES.ancientOak.r1[1]);
    const p0 = [c * R0 * TREES.ancientOak.p0[0], TREES.ancientOak.p0[1] + rng() * TREES.ancientOak.p0[2], sn * R0 * TREES.ancientOak.p0[3]];
    const p1 = [c * (R0 + TREES.ancientOak.p1[0]), TREES.ancientOak.p1[1], sn * (R0 + TREES.ancientOak.p1[2])];
    const p2 = [c * out + (rng() - 0.5) * TREES.ancientOak.p2[0], TREES.ancientOak.p2[1], sn * out + (rng() - 0.5) * TREES.ancientOak.p2[2]];
    const p3 = [c * (out + TREES.ancientOak.p3[0]), -TREES.ancientOak.p3[1], sn * (out + TREES.ancientOak.p3[2])];
    seg(p0, p1, r1);
    seg(p1, p2, r1 * TREES.ancientOak.seg[0]);
    seg(p2, p3, r1 * TREES.ancientOak.seg[1]);
  }
  // the hollow: a cavity up its heart, open on one side (+x of its frame) at the foot
  prims.push({ shape: 'capsule', a: [0, TREES.ancientOak.primsA[0], 0], b: [top[0] * TREES.ancientOak.primsB[0], Tt * TREES.ancientOak.primsB[1], top[2] * TREES.ancientOak.primsB[2]], r: R0 * TREES.ancientOak.primsR[0], mode: 'carve' });
  prims.push({ shape: 'capsule', a: [R0 * TREES.ancientOak.primsA[1], TREES.ancientOak.primsA[2], 0], b: [R0 * TREES.ancientOak.primsB[3], TREES.ancientOak.primsB[4], 0], r: R0 * TREES.ancientOak.primsR[1], mode: 'carve' });
  const hollow = { p: [R0 * 1.0, TREES.ancientOak.hollowP, 0], n: [1, 0, 0], w: R0 * TREES.ancientOak.hollowW, h: R0 * TREES.ancientOak.hollowH };
  // (its floor: punk, the dry rotten heartwood fallen in: tinder, where a fire in an old oak starts)
  prims.push({ shape: 'sphere', c: [R0 * TREES.ancientOak.primsC[0], TREES.ancientOak.primsC[1], 0], r: R0 * TREES.ancientOak.primsR[2], material: 'deadWood', mode: 'fill', fill: TREES.ancientOak.primsFill });
  // a limb: kinked lengths that twist as they go, sagging (droop) towards the end; branching
  // twice more, heavy leaf clusters at the twigs
  const turn = (d, da, de) => {
    const az = Math.atan2(d[2], d[0]) + da;
    const el = Math.max(-TREES.ancientOak.turn.el[0], Math.min(TREES.ancientOak.turn.el[1], Math.asin(Math.max(-1, Math.min(1, d[1]))) + de));
    return [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
  };
  const limb = (start, dir, len, r, order, droop) => {
    const n = order === 1 ? TREES.ancientOak.limb.n[0] : order === 2 ? TREES.ancientOak.limb.n[1] : 2;
    let q = start;
    let d = dir;
    for (let k = 0; k < n; k++) {
      const L = (len / n) * (TREES.ancientOak.limb.L[0] + rng() * TREES.ancientOak.limb.L[1]);
      const e = add(q, d, L);
      const rr = r * (1 - (TREES.ancientOak.limb.rr * (k + 1)) / n);
      seg(q, e, Math.max(TREES.ancientOak.limb.seg[0], (r * (1 - (TREES.ancientOak.limb.seg[1] * k) / n) + rr) / 2));
      // its children: off the outer lengths
      if (order < TREES.ancientOak.limb.value && k >= (order === 1 ? 1 : 0)) {
        const kids = order === 1 ? 1 + (rng() < TREES.ancientOak.limb.kids[0] ? 1 : 0) : 1 + (rng() < TREES.ancientOak.limb.kids[1] ? 1 : 0);
        for (let c = 0; c < kids; c++) {
          const side = rng() < TREES.ancientOak.limb.side ? -1 : 1;
          const cd = turn(d, side * (TREES.ancientOak.limb.turn[0] + rng() * TREES.ancientOak.limb.turn[1]), TREES.ancientOak.limb.turn[2] + rng() * TREES.ancientOak.limb.turn[3]);
          limb(e, cd, len * (order === 1 ? TREES.ancientOak.limb.limb[0] : TREES.ancientOak.limb.limb[1]) * (TREES.ancientOak.limb.limb[2] + rng() * TREES.ancientOak.limb.limb[3]) * (1 - k / (n + 1)), rr * TREES.ancientOak.limb.limb[4], order + 1, droop * TREES.ancientOak.limb.limb[5]);
        }
      }
      q = e;
      d = turn(d, (rng() - 0.5) * TREES.ancientOak.limb.turn[4], (rng() - 0.5) * TREES.ancientOak.limb.turn[5] - droop * (TREES.ancientOak.limb.turn[6] + k / n));
    }
    leafBall(q, order === 3 ? TREES.ancientOak.limb.leafBall[0] + rng() * TREES.ancientOak.limb.leafBall[1] : 1.0 + rng() * TREES.ancientOak.limb.leafBall[2]);
  };
  const ELEV = [TREES.ancientOak.ELEV[0], TREES.ancientOak.ELEV[1], TREES.ancientOak.ELEV[2], TREES.ancientOak.ELEV[3], TREES.ancientOak.ELEV[4], TREES.ancientOak.ELEV[5], TREES.ancientOak.ELEV[6]];
  const nb = Math.max(TREES.ancientOak.nb, p.branches);
  const a0 = rng() * Math.PI * 2;
  for (let k = 0; k < nb; k++) {
    const a = a0 + (k / nb) * Math.PI * 2 + (rng() - 0.5) * TREES.ancientOak.a[1];
    const el = ELEV[k % ELEV.length];
    const low = el < TREES.ancientOak.low;
    const y0 = Tt * (TREES.ancientOak.y0[0] + rng() * TREES.ancientOak.y0[1]);
    const d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
    const start = [top[0] * TREES.ancientOak.start[0] + Math.cos(a) * R0 * TREES.ancientOak.start[1], y0, top[2] * TREES.ancientOak.start[2] + Math.sin(a) * R0 * TREES.ancientOak.start[3]];
    // (the low limbs reach furthest, sagging; the higher ones climb into the crown)
    const len = CR * (low ? TREES.ancientOak.len[0] : TREES.ancientOak.len[1]) * (TREES.ancientOak.len[2] + rng() * TREES.ancientOak.len[3]) / Math.cos(el * TREES.ancientOak.len[4]);
    limb(start, d, len, R0 * (low ? TREES.ancientOak.limb_[0] : TREES.ancientOak.limb_[1]), 1, low ? TREES.ancientOak.limb_[2] : TREES.ancientOak.limb_[3]);
  }
  // two leaders climbing to the crown's top
  for (let k = 0; k < 2; k++) {
    const a = a0 + Math.PI * (TREES.ancientOak.a[2] + k) + (rng() - 0.5) * TREES.ancientOak.a[3];
    const d = norm([Math.cos(a) * TREES.ancientOak.norm[0], 1, Math.sin(a) * TREES.ancientOak.norm[1]]);
    limb([top[0], Tt * TREES.ancientOak.limb_[4], top[2]], d, (H - Tt) * TREES.ancientOak.limb_[5], R0 * TREES.ancientOak.limb_[6], 1, -TREES.ancientOak.limb_[7]);
  }
  // a stag's head: a dead limb over the crown, bare and silver
  {
    const a = a0 + TREES.ancientOak.a[4];
    const b0 = [top[0] + Math.cos(a) * TREES.ancientOak.b0[0], Tt * TREES.ancientOak.b0[1], top[2] + Math.sin(a) * TREES.ancientOak.b0[2]];
    const b1 = add(b0, norm([Math.cos(a) * TREES.ancientOak.norm[2], 1, Math.sin(a) * TREES.ancientOak.norm[3]]), (H - Tt) * TREES.ancientOak.add[0]);
    seg(b0, b1, R0 * TREES.ancientOak.seg[2], 'deadWood');
    seg(b1, add(b1, norm([Math.cos(a + TREES.ancientOak.norm[4]), TREES.ancientOak.norm[5], Math.sin(a + TREES.ancientOak.norm[6])]), TREES.ancientOak.add[1]), TREES.ancientOak.seg[3], 'deadWood');
    seg(b1, add(b1, norm([Math.cos(a - TREES.ancientOak.norm[7]), TREES.ancientOak.norm[8], Math.sin(a - TREES.ancientOak.norm[9])]), TREES.ancientOak.add[2]), TREES.ancientOak.seg[4], 'deadWood');
  }
  if (p.deadBranches > 0) {
    for (let k = 0; k < p.deadBranches; k++) {
      const a = rng() * Math.PI * 2;
      const y = Tt * (TREES.ancientOak.dead.y[0] + rng() * TREES.ancientOak.dead.y[1]);
      seg([Math.cos(a) * R0 * TREES.ancientOak.dead.seg[0], y, Math.sin(a) * R0 * TREES.ancientOak.dead.seg[1]], [Math.cos(a) * (R0 + TREES.ancientOak.dead.seg[2]), y + TREES.ancientOak.dead.seg[3], Math.sin(a) * (R0 + TREES.ancientOak.dead.seg[4])], TREES.ancientOak.dead.seg[5], 'deadWood');
    }
  }
  const ignite = { p: [R0 * TREES.ancientOak.igniteP[0], TREES.ancientOak.igniteP[1], 0], radius: Math.max(TREES.ancientOak.igniteRadius, h * 2), power: TREES.ancientOak.ignitePower };
  return { prims, ignite, tree: { ...tree(), skeleton, hollow } };
}
