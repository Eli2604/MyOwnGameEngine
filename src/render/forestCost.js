/**
 * What a forest costs to draw at a tier (AAA roadmap A9, FEAT-333): its trees' triangles and draw calls from a camera,
 * as render/trees.js draws them (bark 8-sided, 16 triangles a segment; leaf cards 2 each, the share leafShare draws at
 * their distance; the trees of a kind in a 64 m cell one batch, bark and leaves a draw each, the sun's shadow pass the
 * same again while they cast), with the far ones on their impostors (render/impostors.js: 2 triangles, one draw an
 * atlas). An estimate from the scene's tree objects, without building its world: each tree grown from its model as the
 * voxelizer grows it (its skeleton, its leaf primitives' volume in voxels). Not culled by the view (an upper bound).
 *
 *   treeCostOf(obj, h, seedIx)                  { segs, leafVox, cards, kind, family, height } of one tree object
 *   forestCost(trees, cam, tier, opts)          { draws, triangles, impostors, near, shadow } at a tier
 *   crownLevels(tier)                           a crown's ladder at a tier: its full cards, its thinned cards, its impostor
 *
 * Its budget for pasture: src/files/rules/crowns.json `budget` (test/crowns.test.js).
 */
import { MODELS, resolveParams } from '../models/index.js';
import { TREE_KINDS, treeKind } from '../models/treeKinds.js';
import { QUALITY_PRESETS } from './quality.js';
import { leafShare, TREE_BATCH_CELL } from './trees.js';
import { barkKey } from './barkLook.js';
import { crownOf } from './crowns.js';
import { impostorKind, impostorKey, ageClassOf, onImpostor, impostorFade, impostorSwitch, IMPOSTOR } from './impostors.js';

const PI = Math.PI;
const vol = (q) => (q.shape === 'sphere' ? (4 / 3) * PI * q.r ** 3 : q.shape === 'capsule' ? PI * q.r * q.r * Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]) + (4 / 3) * PI * q.r ** 3 : 0);

/**
 * One tree object (a scene's or a scatter's: { params, seedAt? }) grown as models/voxelizer.js grows it at voxel size h:
 * its skeleton's segments, its leaf voxels (its leaf primitives' volume × their fill, in voxels: overlaps counted twice,
 * so above what is laid), its leaf cards (render/trees.js build: the kind's cards a voxel).
 */
export function treeCostOf(obj, h, seedIx = 0) {
  const model = MODELS.tree;
  const params = resolveParams(model, obj.params);
  const ix = obj.seedAt != null ? 50000 + obj.seedAt : seedIx;
  let seed = (params.seed ?? 1) * 7919 + ix * 104729 + 17;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const built = model.build(params, { h, rng, y: 0 });
  const kind = treeKind(params.species);
  const family = TREE_KINDS[kind].render;
  let leafVox = 0;
  for (const q of built.prims) if (q.mode === 'fill' && q.fill != null && (q.material === 'leaves' || q.material === 'needles')) leafVox += (vol(q) * q.fill) / h ** 3;
  const coarse = h >= 0.5;
  const C = crownOf(kind);
  const per = Math.max(1, Math.round((coarse ? (family === 'willow' ? 5 : 7) : family === 'willow' ? 2 : 3) * C.density));
  return { segs: built.tree.skeleton.length, leafVox: Math.round(leafVox), cards: Math.round(leafVox) * per, kind, family, height: params.height };
}

/**
 * The forest's cost from camera cam ([x, y, z] m, in the trees' frame) at tier: trees [{ x, z, y?, cost: treeCostOf }].
 * opts: { impostors: true (the kinds baked for on their impostors past the tier's distance) }.
 * → { draws, triangles, near: trees drawn with cards, impostors: trees on impostors, shadow: { draws, triangles } }.
 */
export function forestCost(trees, cam, tier, { impostors = true } = {}) {
  const P = QUALITY_PRESETS[tier];
  const batches = new Map();
  const atlases = new Set();
  let tris = 0, shTris = 0, near = 0, imp = 0;
  for (const t of trees) {
    const c = t.cost;
    const d = Math.hypot(cam[0] - t.x, cam[1] - (t.y ?? 0), cam[2] - t.z);
    if (impostors && impostorKind(c.kind, c.height) && onImpostor(d, tier)) {
      imp++;
      tris += 2;
      atlases.add(impostorKey(c.kind, ageClassOf(c.kind, c.height)));
      // (dissolving in over its cards, AAA-8: both drawn until it is whole)
      if (impostorFade(d, tier) >= 1) continue;
    }
    near++;
    const f = leafShare(d, P.leafNear);
    const cards = Math.max(1, Math.round(c.cards * f));
    const bark = c.segs * 16;
    tris += bark + cards * 2;
    const key = `${c.family}|${barkKey(c.family, c.kind)}|${Math.floor(t.x / TREE_BATCH_CELL)},${Math.floor(t.z / TREE_BATCH_CELL)}`;
    const B = batches.get(key) ?? batches.set(key, { leafShadow: false }).get(key);
    if (P.shadows) {
      shTris += bark;
      if (d < P.leafShadow) {
        shTris += cards * 2;
        B.leafShadow = true;
      }
    }
  }
  let draws = batches.size * 2 + atlases.size;
  let shDraws = 0;
  if (P.shadows) for (const B of batches.values()) shDraws += 1 + (B.leafShadow ? 1 : 0);
  draws += shDraws;
  return { draws, triangles: tris + shTris, near, impostors: imp, shadow: { draws: shDraws, triangles: shTris } };
}

/**
 * A crown's levels at a tier (AAA-8; the distances in m as they count on the screen, render/lod.js): near, every leaf
 * card within it (render/quality.js leafNear); mid, from there to the impostor's switch fewer and bigger cards (the
 * share leafShare draws: down to midShare at the switch), its leaves casting a shadow within leafShadow; far, its
 * impostor dissolving in from the switch (render/impostors.js impostorFade) over its cards, whole (and the cards gone)
 * at whole. → { near, mid: [from, to], midShare, far, whole, leafShadow }.
 */
export function crownLevels(tier) {
  const P = QUALITY_PRESETS[tier] ?? QUALITY_PRESETS.medium;
  const s = impostorSwitch(tier);
  return { near: P.leafNear, mid: [P.leafNear, s], midShare: leafShare(s, P.leafNear), far: s, whole: s * (1 + (IMPOSTOR.fade ?? 0)), leafShadow: P.leafShadow };
}
