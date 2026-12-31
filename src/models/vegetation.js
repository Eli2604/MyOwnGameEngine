import { TREE_KINDS, GROWTH, grownSize } from '../sim/treeKinds.js';
import { scatterSize } from './crownForm.js';
import { parkMiller } from '../sim/rng.js';
import CROWNS from '../files/rules/crowns.json' with { type: 'json' };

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
export const VEG_MIXES = {
  rainforest: [['kapok', 1], ['fig', 2], ['palm', 2], ['treeFern', 3]],
  temperate: [['oak', 3], ['maple', 2], ['birch', 2], ['plane', 1]],
  conifers: [['spruce', 3], ['fir', 2], ['pine', 2]],
  alpine: [['larch', 2], ['dwarfPine', 3], ['juniper', 2]],
  orchard: [['apple', 1]],
  // the Terrain editor's forests (PLAN3 CW): FORESTS below
  needle: [['spruce', 4], ['fir', 3], ['pine', 3], ['larch', 1]],
  broadleaf: [['oak', 4], ['beech', 3], ['maple', 2], ['birch', 2], ['plane', 1]],
  jungle: [['jungleGiant', 2], ['kapok', 1], ['fig', 2], ['palm', 3], ['treeFern', 2]],
  // the bamboo grove (PLAN3 DE): clumps of culms, little else under them
  bamboo: [['bamboo', 1]],
};
/** The undergrowth's mixes (a shrub kind 'mix: …'): what grows under each forest's trees. */
export const SHRUB_MIXES = {
  needle: [['juniper', 2], ['fern', 2], ['shrub', 1]],
  broadleaf: [['shrub', 3], ['fern', 2]],
  jungle: [['fern', 4], ['banana', 3], ['treeFern', 1], ['shrub', 1]],
  bamboo: [['fern', 3], ['shrub', 1]],
};
/**
 * The forests (PLAN3 CW), painted by area or with the Plant brush: the vegetation fields each sets
 * (its trees, how dense and old, its undergrowth, the forest floor's dead wood and mushrooms). The
 * densities are kept to what the tiers carry (render/trees.js: far trees as billboards, the
 * undergrowth's small plants dropped first with the distance).
 */
export const FORESTS = {
  needle: { trees: 'mix: needle', treeDensity: 7, treeAge: 60, ageSpread: 0.5, shrubs: 6, shrubKind: 'mix: needle', deadWood: 1.5, mushrooms: 0.1, grassTufts: 0.5, flowers: 0 },
  broadleaf: { trees: 'mix: broadleaf', treeDensity: 4, treeAge: 70, ageSpread: 0.6, shrubs: 8, shrubKind: 'mix: broadleaf', deadWood: 2, mushrooms: 0.15, grassTufts: 1, flowers: 0.5, flowerColor: 'wildflowers' },
  jungle: { trees: 'mix: jungle', treeDensity: 6, treeAge: 50, ageSpread: 0.7, shrubs: 24, shrubKind: 'mix: jungle', deadWood: 1, mushrooms: 0.05, grassTufts: 0, flowers: 0.3, flowerColor: 'mixed' },
  // (a clump every ~2.5 m, their culms 8–16 m; the dense shade leaves only a few ferns and the litter)
  bamboo: { trees: 'mix: bamboo', treeDensity: 16, treeAge: 8, ageSpread: 0.5, shrubs: 3, shrubKind: 'mix: bamboo', deadWood: 0.5, mushrooms: 0.05, grassTufts: 0, flowers: 0 },
};
/** The fields (FEAT-473), painted by area or with the Plant brush beside the forests: a corn field, maize in rows and nothing else (sim/crops.js). */
export const CROP_FIELDS = {
  corn: { trees: 'none', treeDensity: 0, shrubs: 0, deadWood: 0, mushrooms: 0, grassTufts: 0, flowers: 0, webs: 0, corn: 7.5, cornRowAngle: 0 },
};
const KIND_OPTIONS = ['none', ...Object.keys(VEG_MIXES).map((k) => 'mix: ' + k), ...Object.keys(TREE_KINDS)];
const SHRUB_OPTIONS = ['shrub', 'juniper', 'dwarfPine', 'treeFern', 'fern', 'banana', 'bamboo', ...Object.keys(SHRUB_MIXES).map((k) => 'mix: ' + k)];

/** The vegetation fields (an area's, a patch's): their defaults and how the editor shows them. */
export const VEG_PARAMS = {
  trees: { value: 'none', options: KIND_OPTIONS, label: 'Trees (a kind, or a mix)' },
  treeDensity: { value: 2, min: 0, max: 60, step: 0.5, label: 'Trees per 100 m²' },
  treeAge: { value: 40, min: 1, max: 300, step: 1, label: 'Age of the trees (years)' },
  ageSpread: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Ages varied (0 all alike .. 1 seedlings to old)' },
  shrubs: { value: 0, min: 0, max: 80, step: 0.5, label: 'Shrubs per 100 m²' },
  shrubKind: { value: 'shrub', options: SHRUB_OPTIONS, label: 'Shrub kind (or a forest’s undergrowth: mix)' },
  flowers: { value: 0, min: 0, max: 40, step: 0.5, label: 'Flowers per m²' },
  flowerColor: { value: 'mixed', options: ['mixed', 'red', 'yellow', 'white', 'blue', 'purple', 'alpine', 'wildflowers'], label: 'Flowers (a colour, or wildflowers: daisies, poppies, cornflowers… in the sun)' },
  // the ground cover (PLAN3 BP): mushrooms, grass of several kinds, wildflowers, placed by their
  // ecology once the scene is built (sim/groundCover.js): mushrooms in damp shade under the crowns,
  // on and by dead wood, in the leaf litter (and in fairy rings out in the open); flowers in the
  // sun of clearings and meadows; grass on open ground, thinning in the shade
  mushrooms: { value: 0, min: 0, max: 10, step: 0.05, label: 'Mushrooms (clusters per m², where it is shady and damp)' },
  mushroomKind: { value: 'mixed', options: ['mixed', 'flyAgaric', 'porcini', 'chanterelle', 'honey', 'champignon', 'bracket'], label: 'Mushrooms (a kind, or each where it grows)' },
  grassTufts: { value: 0, min: 0, max: 30, step: 0.25, label: 'Grass tufts per m² (tussocks, seed heads, sedge, fescue: in the open)' },
  deadWood: { value: 0, min: 0, max: 20, step: 0.25, label: 'Dead wood per 100 m² (fallen logs, stumps)' },
  webs: { value: 0, min: 0, max: 20, step: 0.25, label: 'Spider webs per 100 m² (in the trees and shrubs, seen close up)' },
  // a corn (maize) field (FEAT-473): stalks in rows, swaying, broken along the trail of whoever goes through (sim/crops.js)
  corn: { value: 0, min: 0, max: 12, step: 0.5, label: 'Corn (maize) stalks per m², in rows (a field: 7–9)' },
  cornRowAngle: { value: 0, min: 0, max: 180, step: 5, label: 'Corn rows’ way (° from north–south)' },
  ecology: { value: 1, min: 0, max: 1, step: 0.05, label: 'Placed by ecology (0 anywhere .. 1 only where each grows)' },
  stones: { value: 0, min: 0, max: 30, step: 0.25, label: 'Stones per 100 m²' },
  stoneSize: { value: 0.5, min: 0.1, max: 3, step: 0.05, label: 'Stone size (m)' },
  vegSeed: { value: 1, min: 1, max: 9999, step: 1, label: 'Seed (another scatter)' },
};
export const VEG_KEYS = Object.keys(VEG_PARAMS);
const D = Object.fromEntries(VEG_KEYS.map((k) => [k, VEG_PARAMS[k].value]));
/** Does this setting put anything down? */
export const hasVegetation = (v) => !!v && ((v.trees && v.trees !== 'none' && v.treeDensity > 0) || v.shrubs > 0 || v.flowers > 0 || v.stones > 0 || v.mushrooms > 0 || v.grassTufts > 0 || v.deadWood > 0 || v.webs > 0 || v.corn > 0);
/** Does this setting put down ground cover or webs (its groundCover object, sim/groundCover.js)? */
const hasCover = (v) => v.mushrooms > 0 || v.grassTufts > 0 || v.webs > 0 || v.corn > 0 || (v.flowers > 0 && v.flowerColor === 'wildflowers');

export const FLOWER_COLOURS = {
  red: [[0.82, 0.12, 0.1]], yellow: [[0.95, 0.82, 0.15]], white: [[0.95, 0.95, 0.92]], blue: [[0.25, 0.4, 0.9]], purple: [[0.55, 0.25, 0.75]],
  mixed: [[0.82, 0.12, 0.1], [0.95, 0.82, 0.15], [0.95, 0.95, 0.92], [0.25, 0.4, 0.9], [0.9, 0.45, 0.6]],
  alpine: [[0.3, 0.35, 0.9], [0.95, 0.95, 0.9], [0.95, 0.85, 0.2], [0.8, 0.3, 0.6]],
};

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
  const max = opts.max ?? 4000;
  // a jittered grid at the density: one candidate per cell
  const grid = (perM2, fn, seed) => {
    if (!(perM2 > 0)) return;
    const r = rng(v.vegSeed * 31 + seed);
    const cell = Math.sqrt(1 / perM2);
    const n = Math.ceil((x1 - x0) / cell) * Math.ceil((z1 - z0) / cell);
    if (n > max * 4) return grid(max / area, fn, seed);
    for (let z = z0 + cell / 2; z < z1; z += cell)
      for (let x = x0 + cell / 2; x < x1; x += cell) {
        const px = x + (r() - 0.5) * cell * 0.9, pz = z + (r() - 0.5) * cell * 0.9;
        // (not past the box: the jitter of a sparse grid put trees outside the world, their crowns
        // cut off at its edge and hanging there loose)
        if (px < x0 || px > x1 || pz < z0 || pz > z1 || !inside(px, pz) || out.length >= max) continue;
        fn(px, pz, r);
      }
  };
  const tree = (kind, age, x, z, r) => {
    const g = grownSize(kind, age);
    const p = at(x, z);
    const seed = Math.floor(r() * 9999) + 1;
    // (each its own size about its age's, by its seed: no two trees of one age alike; AAA-8, models/crownForm.js)
    const v = scatterSize(kind, seed);
    out.push({ type: 'tree', params: { species: kind, height: +Math.min(GROWTH[kind]?.max ?? Infinity, g.height * v.height).toFixed(2), crownRadius: +(g.crownRadius * v.crown).toFixed(2), trunkRadius: +(g.trunkRadius * Math.sqrt(v.height * v.crown)).toFixed(3), seed, varied: 1 }, x: p.x, z: p.z, y: 'auto', rotation: Math.floor(r() * 360), generated: true });
  };
  const ageOf = (r) => Math.max(1, v.treeAge * (1 - v.ageSpread + v.ageSpread * 2 * r() ** 1.5));
  grid(v.treeDensity / 100, (x, z, r) => {
    const k = pickKind(v.trees, r);
    if (k) tree(k, ageOf(r), x, z, r);
  }, 1);
  grid(v.shrubs / 100, (x, z, r) => {
    // (a forest's undergrowth: a mix of its plants, SHRUB_MIXES)
    const k = pickKind(v.shrubKind, r, SHRUB_MIXES) ?? 'shrub';
    tree(k, ageOf(r) * 0.4 + 2, x, z, r);
  }, 2);
  grid(v.stones / 100, (x, z, r) => {
    const p = at(x, z);
    out.push({ type: 'boulder', params: { size: +(v.stoneSize * (0.5 + r())).toFixed(2), seed: Math.floor(r() * 9999) + 1 }, x: p.x, z: p.z, y: 'auto', rotation: Math.floor(r() * 360), generated: true });
  }, 3);
  // the flowers: one bed object over the whole outline, its flowers its own (render/flowers.js)
  // dead wood: fallen logs and stumps (mossy, rotting: the mushrooms grow on and by them)
  grid(v.deadWood / 100, (x, z, r) => {
    const p = at(x, z);
    const stump = r() < 0.35;
    const len = stump ? 0.25 + r() * 0.35 : 1.4 + r() * 2.4;
    out.push({ type: 'deadWood', params: { kind: stump ? 'stump' : 'log', length: +len.toFixed(2), radius: +(0.12 + r() * 0.14).toFixed(2), decay: +(0.3 + r() * 0.7).toFixed(2), seed: Math.floor(r() * 9999) + 1 }, x: p.x, z: p.z, y: 'auto', rotation: Math.floor(r() * 360), generated: true });
  }, 5);
  // the ground cover and the webs: one object over the whole outline, its candidates (x, z, type
  // 0 mushroom / 1 grass / 2 wildflower / 3 corn stalk, seed; a corn stalk's leaves' way too); sim/groundCover.js keeps those whose place suits
  // them once the trees, the dead wood and the ground are there, and hangs the webs in the trees
  if (hasCover(v)) {
    const cap = opts.maxCover ?? 30000;
    // (how much of the box is inside the outline: the counts are per m² of it)
    const rf = rng(v.vegSeed * 31 + 9);
    let hits = 0;
    for (let k = 0; k < 400; k++) if (inside(x0 + rf() * (x1 - x0), z0 + rf() * (z1 - z0))) hits++;
    const inArea = (area * Math.max(1, hits)) / 400;
    const cand = (perM2, type, seed) => {
      const pts = [];
      if (!(perM2 > 0)) return pts;
      const r = rng(v.vegSeed * 31 + seed);
      const n = Math.min(cap, Math.round(perM2 * inArea));
      for (let k = 0, tries = 0; k < n && tries < (n * 3 * area) / inArea; tries++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
        if (!inside(x, z)) continue;
        const p = at(x, z);
        pts.push([+p.x.toFixed(2), +p.z.toFixed(2), type, Math.floor(r() * 9999)]);
        k++;
      }
      return pts;
    };
    const points = [...cand(v.mushrooms, 0, 6), ...cand(v.grassTufts, 1, 7), ...(v.flowerColor === 'wildflowers' ? cand(v.flowers, 2, 4) : [])];
    // the corn: sown in rows (type 3, its leaves' way the fifth: sim/crops.js plants them)
    if (v.corn > 0) points.push(...sowRows(v.corn, v.cornRowAngle ?? 0, inside, box, at, rng(v.vegSeed * 31 + 10), opts.maxCorn ?? CORN.max));
    // fairy rings: a few where there are mushrooms (about one in 150 m²; they keep to the open)
    const rings = [];
    if (v.mushrooms > 0) {
      const r = rng(v.vegSeed * 31 + 8);
      const n = Math.min(40, Math.round((inArea / 150) * Math.min(1, v.mushrooms * 2)));
      for (let k = 0, tries = 0; k < n && tries < (n * 4 * area) / inArea; tries++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
        if (!inside(x, z)) continue;
        const p = at(x, z);
        rings.push([+p.x.toFixed(2), +p.z.toFixed(2), +(0.8 + r() * 1.6).toFixed(2), Math.floor(r() * 9999)]);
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
    const r = rng(v.vegSeed * 31 + 4);
    const cols = FLOWER_COLOURS[v.flowerColor] ?? FLOWER_COLOURS.mixed;
    const n = Math.min(opts.maxFlowers ?? 20000, Math.round(v.flowers * area));
    const pts = [];
    for (let k = 0, tries = 0; k < n && tries < n * 3; tries++) {
      const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
      if (!inside(x, z)) continue;
      const p = at(x, z);
      pts.push([+p.x.toFixed(2), +p.z.toFixed(2), Math.floor(r() * cols.length), +(0.15 + r() * 0.3).toFixed(2)]);
      k++;
    }
    out.push({ type: 'flowerBed', params: { colors: cols, points: pts }, x: 0, z: 0, y: 0, absolute: true, generated: true });
  }
  return out;
}

/** A patch of vegetation of its own: an ellipse or a rectangle (this model's params: its shape and the fields). */
export default {
  label: 'Vegetation patch (trees, shrubs, flowers, mushrooms, grass, corn, webs, stones)',
  params: {
    shape: { value: 'ellipse', options: ['ellipse', 'rectangle'], label: 'Shape' },
    width: { value: 20, min: 1, max: 500, step: 0.5, label: 'Width (m)' },
    depth: { value: 20, min: 1, max: 500, step: 0.5, label: 'Depth (m)' },
    ...VEG_PARAMS,
    trees: { ...VEG_PARAMS.trees, value: 'mix: temperate' },
  },
  build() {
    return { prims: [] };
  },
};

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
      const seed = Math.floor(rnd() * 9999);
      out.push([+p.x.toFixed(2), +p.z.toFixed(2), 3, seed, +(rowYaw + Math.PI / 2 + (rnd() - 0.5) * 0.5).toFixed(3)]);
    }
  return out;
}
