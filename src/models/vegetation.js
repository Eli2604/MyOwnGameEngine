import { TREE_KINDS, GROWTH, grownSize } from '../sim/treeKinds.js';
import { scatterSize } from './crownForm.js';
import { parkMiller } from '../sim/rng.js';
import CROWNS from '../files/rules/crowns.json' with { type: 'json' };
// (the vegetation's tables, its fields and the scatter's numbers: src/files/rules/vegetation.json, read once here; FEAT-490
// WP-AUDITPORT4)
import VEG from '../files/rules/vegetation.json' with { type: 'json' };

/**
 * Vegetation put on the ground (PLAN3 N): trees by kind (or a mix: rainforest, temperate,
 * conifers, alpine), shrubs, flowers, stones; per area of a terrain (world/gen/terrain/terrain.js: its areas'
 * vegetation fields) or as a patch of its own (this model). Their properties: how many (per 100 m²,
 * flowers per m²), their age in years (the trees grow with it: sim/treeKinds.js grownSize: a
 * young stand slim and low, an old one tall and broad), how much the ages vary, the stones' size,
 * the seed. Scattered on a jittered grid inside the outline; each tree an object of its own (it
 * burns, sheds its leaves, sways: models/tree.js), the stones boulders of rock, the flowers drawn
 * (render/flowers.js). expandVegetation turns these settings into objects when a scene is built
 * (models/voxelizer.js), after the scene's own objects.
 */
export const VEG_MIXES = VEG.mixes;
/** The undergrowth's mixes (a shrub kind 'mix: …'): what grows under each forest's trees. */
export const SHRUB_MIXES = VEG.shrubMixes;
/**
 * The forests (PLAN3 CW), painted by area or with the Plant brush: the vegetation fields each sets
 * (its trees, how dense and old, its undergrowth, the forest floor's dead wood and mushrooms). The
 * densities are kept to what the tiers carry (render/trees.js: far trees as billboards, the
 * undergrowth's small plants dropped first with the distance).
 */
export const FORESTS = VEG.forests;
/** The fields (FEAT-473), painted by area or with the Plant brush beside the forests: a corn field, maize in rows and nothing else (sim/crops.js). */
export const CROP_FIELDS = VEG.cropFields;
const KIND_OPTIONS = ['none', ...Object.keys(VEG_MIXES).map((k) => 'mix: ' + k), ...Object.keys(TREE_KINDS)];
const SHRUB_OPTIONS = [...VEG.shrubKinds, ...Object.keys(SHRUB_MIXES).map((k) => 'mix: ' + k)];

/**
 * The vegetation fields (an area's, a patch's): their defaults and how the editor shows them (vegetation.json `fields`;
 * the trees' and the shrubs' options the kinds and the mixes). The ground cover (PLAN3 BP): mushrooms, grass of several
 * kinds, wildflowers, placed by their ecology once the scene is built (sim/groundCover.js); a corn (maize) field (FEAT-473):
 * stalks in rows (sim/crops.js).
 */
export const VEG_PARAMS = Object.fromEntries(Object.entries(VEG.fields).map(([k, S]) => [k, k === 'trees' ? { ...S, options: KIND_OPTIONS } : k === 'shrubKind' ? { ...S, options: SHRUB_OPTIONS } : S]));
export const VEG_KEYS = Object.keys(VEG_PARAMS);
const D = Object.fromEntries(VEG_KEYS.map((k) => [k, VEG_PARAMS[k].value]));
/** Does this setting put anything down? */
export const hasVegetation = (v) => !!v && ((v.trees && v.trees !== 'none' && v.treeDensity > 0) || v.shrubs > 0 || v.flowers > 0 || v.stones > 0 || v.mushrooms > 0 || v.grassTufts > 0 || v.deadWood > 0 || v.webs > 0 || v.corn > 0);
/** Does this setting put down ground cover or webs (its groundCover object, sim/groundCover.js)? */
const hasCover = (v) => v.mushrooms > 0 || v.grassTufts > 0 || v.webs > 0 || v.corn > 0 || (v.flowers > 0 && v.flowerColor === 'wildflowers');

export const FLOWER_COLOURS = VEG.flowerColours;

const rng = (seed) => parkMiller(seed, false);
function pickKind(trees, r, MIXES = VEG_MIXES) {
  if (!trees || trees === 'none') return null;
  if (trees.startsWith('mix: ')) {
    const M = MIXES[trees.slice(5)] ?? MIXES.temperate ?? Object.values(MIXES)[0];
    const tot = M.reduce((s, [, w]) => s + w, 0);
    let x = r() * tot;
    for (const [k, w] of M) if ((x -= w) <= 0) return k;
    return M[0][0];
  }
  return TREE_KINDS[trees] ? trees : null;
}

/**
 * The objects of a vegetation setting v over an outline: inside(x, z) in its frame, its box
 * [x0, z0, x1, z1]; at(x, z) → { x, z } (where that point is in the world). → [objects].
 */
export function scatter(v0, inside, box, at, opts = {}) {
  const v = { ...D, ...v0 };
  const out = [];
  const [x0, z0, x1, z1] = box;
  const area = Math.max(0.01, (x1 - x0) * (z1 - z0));
  const SC = VEG.scatter;
  const max = opts.max ?? SC.max;
  // a jittered grid at the density: one candidate per cell
  const grid = (perM2, fn, seed) => {
    if (!(perM2 > 0)) return;
    const r = rng(v.vegSeed * SC.seedMul + seed);
    const cell = Math.sqrt(1 / perM2);
    const n = Math.ceil((x1 - x0) / cell) * Math.ceil((z1 - z0) / cell);
    if (n > max * SC.overGrid) return grid(max / area, fn, seed);
    for (let z = z0 + cell / 2; z < z1; z += cell)
      for (let x = x0 + cell / 2; x < x1; x += cell) {
        const px = x + (r() - 0.5) * cell * SC.jitter, pz = z + (r() - 0.5) * cell * SC.jitter;
        // (not past the box: the jitter of a sparse grid put trees outside the world, their crowns
        // cut off at its edge and hanging there loose)
        if (px < x0 || px > x1 || pz < z0 || pz > z1 || !inside(px, pz) || out.length >= max) continue;
        fn(px, pz, r);
      }
  };
  const tree = (kind, age, x, z, r) => {
    const g = grownSize(kind, age);
    const p = at(x, z);
    const seed = Math.floor(r() * SC.seedMax) + 1;
    // (each its own size about its age's, by its seed: no two trees of one age alike; AAA-8, models/crownForm.js)
    const v = scatterSize(kind, seed);
    out.push({ type: 'tree', params: { species: kind, height: +Math.min(GROWTH[kind]?.max ?? Infinity, g.height * v.height).toFixed(2), crownRadius: +(g.crownRadius * v.crown).toFixed(2), trunkRadius: +(g.trunkRadius * Math.sqrt(v.height * v.crown)).toFixed(3), seed, varied: 1 }, x: p.x, z: p.z, y: 'auto', rotation: Math.floor(r() * 360), generated: true });
  };
  const ageOf = (r) => Math.max(1, v.treeAge * (1 - v.ageSpread + v.ageSpread * 2 * r() ** SC.ageCurve));
  grid(v.treeDensity / 100, (x, z, r) => {
    const k = pickKind(v.trees, r);
    if (k) tree(k, ageOf(r), x, z, r);
  }, SC.streams.trees);
  grid(v.shrubs / 100, (x, z, r) => {
    // (a forest's undergrowth: a mix of its plants, SHRUB_MIXES)
    const k = pickKind(v.shrubKind, r, SHRUB_MIXES) ?? 'shrub';
    tree(k, ageOf(r) * SC.shrubAge[0] + SC.shrubAge[1], x, z, r);
  }, SC.streams.shrubs);
  grid(v.stones / 100, (x, z, r) => {
    const p = at(x, z);
    out.push({ type: 'boulder', params: { size: +(v.stoneSize * (SC.stoneSize + r())).toFixed(2), seed: Math.floor(r() * SC.seedMax) + 1 }, x: p.x, z: p.z, y: 'auto', rotation: Math.floor(r() * 360), generated: true });
  }, SC.streams.stones);
  // the flowers: one bed object over the whole outline, its flowers its own (render/flowers.js)
  // dead wood: fallen logs and stumps (mossy, rotting: the mushrooms grow on and by them)
  grid(v.deadWood / 100, (x, z, r) => {
    const p = at(x, z);
    const DW = SC.deadWood;
    const stump = r() < DW.stump;
    const len = stump ? DW.stumpLength[0] + r() * DW.stumpLength[1] : DW.logLength[0] + r() * DW.logLength[1];
    out.push({ type: 'deadWood', params: { kind: stump ? 'stump' : 'log', length: +len.toFixed(2), radius: +(DW.radius[0] + r() * DW.radius[1]).toFixed(2), decay: +(DW.decay[0] + r() * DW.decay[1]).toFixed(2), seed: Math.floor(r() * SC.seedMax) + 1 }, x: p.x, z: p.z, y: 'auto', rotation: Math.floor(r() * 360), generated: true });
  }, SC.streams.deadWood);
  // the ground cover and the webs: one object over the whole outline, its candidates (x, z, type
  // 0 mushroom / 1 grass / 2 wildflower / 3 corn stalk, seed; a corn stalk's leaves' way too); sim/groundCover.js keeps those whose place suits
  // them once the trees, the dead wood and the ground are there, and hangs the webs in the trees
  if (hasCover(v)) {
    const cap = opts.maxCover ?? SC.maxCover;
    // (how much of the box is inside the outline: the counts are per m² of it)
    const rf = rng(v.vegSeed * SC.seedMul + SC.streams.inside);
    let hits = 0;
    for (let k = 0; k < SC.insideSamples; k++) if (inside(x0 + rf() * (x1 - x0), z0 + rf() * (z1 - z0))) hits++;
    const inArea = (area * Math.max(1, hits)) / SC.insideSamples;
    const cand = (perM2, type, seed) => {
      const pts = [];
      if (!(perM2 > 0)) return pts;
      const r = rng(v.vegSeed * SC.seedMul + seed);
      const n = Math.min(cap, Math.round(perM2 * inArea));
      for (let k = 0, tries = 0; k < n && tries < (n * SC.coverTries * area) / inArea; tries++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
        if (!inside(x, z)) continue;
        const p = at(x, z);
        pts.push([+p.x.toFixed(2), +p.z.toFixed(2), type, Math.floor(r() * SC.seedMax)]);
        k++;
      }
      return pts;
    };
    const points = [...cand(v.mushrooms, 0, SC.streams.mushrooms), ...cand(v.grassTufts, 1, SC.streams.grass), ...(v.flowerColor === 'wildflowers' ? cand(v.flowers, 2, SC.streams.flowers) : [])];
    // the corn: sown in rows (type 3, its leaves' way the fifth: sim/crops.js plants them)
    if (v.corn > 0) points.push(...sowRows(v.corn, v.cornRowAngle ?? 0, inside, box, at, rng(v.vegSeed * SC.seedMul + SC.streams.corn), opts.maxCorn ?? CORN.max));
    // fairy rings: a few where there are mushrooms (about one in 150 m²; they keep to the open)
    const rings = [];
    if (v.mushrooms > 0) {
      const RG = SC.rings;
      const r = rng(v.vegSeed * SC.seedMul + SC.streams.rings);
      const n = Math.min(RG.max, Math.round((inArea / RG.perArea) * Math.min(1, v.mushrooms * RG.byMushrooms)));
      for (let k = 0, tries = 0; k < n && tries < (n * RG.tries * area) / inArea; tries++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
        if (!inside(x, z)) continue;
        const p = at(x, z);
        rings.push([+p.x.toFixed(2), +p.z.toFixed(2), +(RG.radius[0] + r() * RG.radius[1]).toFixed(2), Math.floor(r() * SC.seedMax)]);
        k++;
      }
    }
    // the box (in the scene's frame) its webs are hung in, and how many
    const cs = [at(x0, z0), at(x1, z1), at(x0, z1), at(x1, z0)];
    const region = [Math.min(...cs.map((c) => c.x)), Math.min(...cs.map((c) => c.z)), Math.max(...cs.map((c) => c.x)), Math.max(...cs.map((c) => c.z))];
    out.push({ type: 'groundCover', params: { points, rings, mushroomKind: v.mushroomKind, ecology: v.ecology, webCount: Math.round((v.webs * inArea) / 100), region, seed: v.vegSeed }, x: 0, z: 0, y: 0, absolute: true, generated: true });
  }
  // the flowers of a colour: one bed object over the whole outline, its flowers its own (render/flowers.js)
  if (v.flowers > 0 && v.flowerColor !== 'wildflowers') {
    const FL = SC.flowers;
    const r = rng(v.vegSeed * SC.seedMul + SC.streams.flowers);
    const cols = FLOWER_COLOURS[v.flowerColor] ?? FLOWER_COLOURS.mixed;
    const n = Math.min(opts.maxFlowers ?? FL.max, Math.round(v.flowers * area));
    const pts = [];
    for (let k = 0, tries = 0; k < n && tries < n * FL.tries; tries++) {
      const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
      if (!inside(x, z)) continue;
      const p = at(x, z);
      pts.push([+p.x.toFixed(2), +p.z.toFixed(2), Math.floor(r() * cols.length), +(FL.size[0] + r() * FL.size[1]).toFixed(2)]);
      k++;
    }
    out.push({ type: 'flowerBed', params: { colors: cols, points: pts }, x: 0, z: 0, y: 0, absolute: true, generated: true });
  }
  return out;
}

/** A patch's outline, in its own frame (centred). */
export function patchInside(p) {
  const a = p.width / 2, b = p.depth / 2;
  return p.shape === 'rectangle' ? (x, z) => Math.abs(x) <= a && Math.abs(z) <= b : (x, z) => (x / a) ** 2 + (z / b) ** 2 <= 1;
}

const CORN = CROWNS.corn;
/**
 * The stalks of a field sown in rows over an outline (models/vegetation.js scatter: its frame's inside(x, z), its box,
 * at(x, z) the world's point): rows rowAngle° from the frame's z axis, CORN.rowSpacing apart, perM2 stalks a m² along
 * them, each jittered; its leaves across the row (maize turns its leaves to the gaps). rnd() a random number (0..1).
 * → [[x, z, 3, seed, yaw]] in the world (the ground cover's candidates, type 3), at most max.
 */
export function sowRows(perM2, rowAngle, inside, box, at, rnd, max = CORN.max) {
  const out = [];
  if (!(perM2 > 0)) return out;
  const [x0, z0, x1, z1] = box;
  const a = (rowAngle * Math.PI) / 180;
  const ux = Math.sin(a), uz = Math.cos(a); // along a row
  const vx = uz, vz = -ux; // across the rows
  const rs = CORN.rowSpacing, step = 1 / (perM2 * rs);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const R = Math.hypot(x1 - x0, z1 - z0) / 2;
  const [ja, jb] = CORN.jitter;
  // (the row's way in the world: at() may turn the frame)
  const p0 = at(cx, cz), p1 = at(cx + ux, cz + uz);
  const rowYaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
  for (let s = -R; s <= R && out.length < max; s += rs)
    for (let t = -R; t <= R && out.length < max; t += step) {
      const ja0 = (rnd() - 0.5) * 2 * ja, jb0 = (rnd() - 0.5) * 2 * jb;
      const x = cx + vx * (s + ja0) + ux * (t + jb0), z = cz + vz * (s + ja0) + uz * (t + jb0);
      if (x < x0 || x > x1 || z < z0 || z > z1 || !inside(x, z)) continue;
      const p = at(x, z);
      const seed = Math.floor(rnd() * VEG.scatter.seedMax);
      out.push([+p.x.toFixed(2), +p.z.toFixed(2), 3, seed, +(rowYaw + Math.PI / 2 + (rnd() - 0.5) * VEG.scatter.rowYawJitter).toFixed(3)]);
    }
  return out;
}
