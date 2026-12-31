/**
 * The lands' files from their generators (FEAT-200 stage 7, WP-MODELFILES7: "the lands become land files: heights and
 * features, baked by an authoring tool, laid from the file at run time"). The generators are authoring code
 * (tools/authoring/lands/: island with its waterfall, canal, pond and cenote; the camp island with its beach; the beach;
 * the rocky coast and the wreck coast; the dragon isle's windows); the engine lays what they made from the files
 * (src/world/gen/terrain/landFile.js, src/files/landFiles.js, src/models/landModel.js).
 *
 * For each set of parameters a scene places a land with (public/examples/scenes/**, at its world's voxel size) and the
 * land's defaults, the generator is run and what it built is kept:
 *   - its ground as a column per cell (bottom, top and water tops as made, float64; its kind from the land's KINDS below, its colour the kind's plus the cell's noise, the build's rng as the generator
 *     drew it; a colour not a kind's plus noise kept as made), what stands on a cell (marram, driftwood) after it;
 *   - height-field prims (columns) as they were (float32);
 *   - the rest of its prims as data, a cenote's carves as its record (src/world/gen/terrain/cenote.js cenoteCarves);
 *   - what else it returned (the sea, portals, boats, spawn, rivers, the cenote's record, a shore's small things).
 * public/library/lands/generated/<model>/<hash>-h<cm>.land.json and .land.bin, listed in its index.json. Every
 * file is checked as it is written: laid again from what was written, the same prims.
 *
 * An authoring tool (docs/engine/scripts.md), not an engine script: the files it wrote are committed and are what the
 * world reads. Run it after changing a generator, or for a set of parameters no scene had (models/landModel.js says
 * which file a placement needs).
 *
 *   node tools/authoring/landFiles.mjs [<model> …]      write the files of those models (all: none named)
 *   node tools/authoring/landFiles.mjs --list           the cases, no files written
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { encodeLandArrays, decodeLandArrays, LAND_DIR } from '../../src/files/landFiles.js';
import { landFileId } from '../../src/models/landModel.js';
import { layLand, hash2 } from '../../src/world/gen/terrain/landFile.js';
import { boatCalls } from './lands/boats.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

/* ---------------------------------------------------------------- the generators and their kinds of ground */

/** A beach's bands' sand (tools/authoring/lands/beach.js beachColor): the strand, the dry beach, the dunes, a bank's crest. */
const SAND = [[0.6, 0.53, 0.38], [0.82, 0.74, 0.54], [0.85, 0.78, 0.6], [0.72, 0.65, 0.48]];
const SWARD = (moisture) => ({ material: 'grass', moisture, variation: 0.04, under: [0.3, 0.24, 0.16] });
/** The land generators: their module, their cells' grid (as their loops make it), their kinds of column. */
export const LANDS = {
  island: {
    gen: async () => (await import('./lands/island.js')).default,
    grid: (p, h) => {
      const W = p.width / 2, D = p.depth / 2, M = p.land ? p.margin : 0;
      return { xs: run(-W - M, (x) => x < W + M - 1e-6, h), zs: run(-D - M, (z) => z < D + M - 1e-6, h) };
    },
    noise: 0.08,
    kinds: [
      { material: 'bedrock', color: [0.74, 0.71, 0.62], noise: [1, 1, 1], variation: 0.05 },
      { material: 'hillRock', color: [0.36, 0.34, 0.31], noise: [1, 1, 1], variation: 0.05 },
      { material: 'beachSand', color: [0.78, 0.7, 0.5], noise: [1, 1, 0], variation: 0.05 },
      { material: 'quarrySand', color: [0.5, 0.44, 0.33], noise: [1, 1, 1], variation: 0.05 },
      { material: 'soil', color: [0.32, 0.42, 0.2], noise: [1, 1, 0], variation: 0.05, sward: SWARD(0.2) },
      { material: 'soil', color: [0.32, 0.42, 0.2], noise: [1, 1, 0], variation: 0.05 },
    ],
  },
  campIsland: {
    gen: async () => (await import('./lands/campIsland.js')).default,
    grid: (p, h) => ({ xs: run(-p.width / 2, (x) => x < p.width / 2, h), zs: run(-p.depth / 2, (z) => z < p.depth / 2, h) }),
    noise: 0.08,
    kinds: [
      { material: 'hillRock', color: [0.38, 0.36, 0.32], noise: [1, 1, 1], variation: 0.05 },
      { material: 'beachSand', color: [0.78, 0.7, 0.5], noise: [1, 1, 0], variation: 0.05 },
      { material: 'quarrySand', color: [0.47, 0.42, 0.33], noise: [1, 1, 1], variation: 0.05 },
      { material: 'soil', color: [0.33, 0.43, 0.21], noise: [1, 1, 0], variation: 0.05, sward: SWARD(0.25) },
      // (its beach: the bands' colours, the noise less 0.04; where they fade into each other a blend, its fades kept)
      ...SAND.map((color) => ({ material: 'beachSand', color, noise: [1, 1, 0.5], shift: -0.04, variation: 0.05 })),
      { material: 'beachSand', blend: SAND.slice(0, 3), noise: [1, 1, 0.5], shift: -0.04, variation: 0.05 },
    ],
    fades: async (p) => {
      const { campIslandLayout } = await import('./lands/campIsland.js');
      const { bandFades } = await import('./lands/beach.js');
      const L = campIslandLayout(p);
      return (cx, cz) => {
        const bb = L.beach?.at(cx, cz);
        return bb ? bandFades({ s: bb.s, along: bb.along, seed: p.seed }) : null;
      };
    },
  },
  beach: {
    gen: async () => (await import('./lands/beach.js')).default,
    grid: (p, h) => ({ xs: run(-p.length / 2, (x) => x < p.length / 2 - 1e-6, h), zs: run(-p.depth / 2, (z) => z < p.depth / 2 - 1e-6, h) }),
    hash: (p) => ({ seed: p.seed, amp: 0.05 }),
    kinds: [...SAND.map((color) => ({ material: 'beachSand', color, noise: [1, 1, 0.5], variation: 0.05 })), { material: 'beachSand', blend: SAND.slice(0, 3), noise: [1, 1, 0.5], variation: 0.05 }],
    fades: async (p) => {
      const { bandFades } = await import('./lands/beach.js');
      const zw = p.depth / 2 - p.offshore;
      return (cx, cz) => bandFades({ s: zw - cz, along: cx, strand: p.strand, dry: p.dry, seed: p.seed });
    },
  },
  seaRocks: { gen: async () => (await import('./lands/seaRocks.js')).default },
  wreckCoast: { gen: async () => (await import('./lands/wreckCoast.js')).default },
  fantasyLand: { gen: async () => (await import('./lands/dragonIsle.js')).fantasyLand },
};

/** The corners a generator's loop visits: from a, while `go`, adding step (the float sums its loop makes). */
function run(a, go, step) {
  const out = [];
  for (let x = a; go(x); x += step) out.push(x);
  return out;
}

/* ---------------------------------------------------------------- the scenes' placements */

/** Every placement of a model in the example scenes: [{ scene, params, h, y }]. */
export function placements(model) {
  const out = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.scene.json')) {
        const S = JSON.parse(readFileSync(p, 'utf8'));
        const world = (W, name) => {
          if (!W || typeof W !== 'object') return;
          const h = W.world?.h ?? 0.25;
          (W.objects ?? []).forEach((o, k) => {
            if (o?.type === model) out.push({ scene: name, params: o.params ?? {}, h, y: typeof o.y === 'number' ? o.y : 0, owner: k, size: W.world?.size, x: o.x, z: o.z });
          });
          for (const [z, Z] of Object.entries(W.zones ?? {})) world(Z, `${name}/${z}`);
        };
        world(S.scene ?? S, f.replace('.scene.json', ''));
      }
    }
  };
  walk(join(ROOT, 'public/examples/scenes'));
  return out;
}

/** The model's parameters resolved (its defaults filled in), as the voxelizer does. */
export function resolved(G, given) {
  return Object.fromEntries(Object.entries(G.params).map(([k, s]) => [k, given[k] ?? s.value]));
}

/* ---------------------------------------------------------------- what a generator built, as a land file */

const isBox = (q) => q && q.shape === 'box' && Array.isArray(q.min) && Array.isArray(q.max);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const keysOnly = (q, keys) => Object.keys(q).every((k) => keys.includes(k));

/** The cells block of what a generator built: its ground's prims from i0, parsed by the land's kinds. → { cells, next } */
function encodeCells(L, prims, grid, h, noises, hashN, fadeAt) {
  const { xs, zs } = grid;
  const nz = zs.length, N = xs.length * nz;
  const top = new Float64Array(N), bottom = new Float64Array(N), kind = new Uint8Array(N), water1 = new Float64Array(N), water2 = new Float64Array(N);
  const blends = L.kinds.some((K) => K.blend);
  const fadeA = blends ? new Float64Array(N) : null, fadeB = blends ? new Float64Array(N) : null;
  const dressing = [];
  let i = 0;
  const atCell = (q, x, z) => isBox(q) && q.min[0] === x && q.min[2] === z && q.max[0] === x + h && q.max[2] === z + h;
  for (let ix = 0; ix < xs.length; ix++)
    for (let iz = 0; iz < nz; iz++) {
      const x = xs[ix], z = zs[iz], c = ix * nz + iz;
      const n0 = L.noise ? noises[c] * L.noise : hashN ? (hash2(ix, iz, hashN.seed) - 0.5) * hashN.amp : 0;
      const g = prims[i];
      if (!atCell(g, x, z)) throw new Error(`cell ${c} (${x}, ${z}): its ground box is not prim ${i}`);
      let k = -1, y, fades = null;
      for (let j = 0; j < L.kinds.length && k < 0; j++) {
        const K = L.kinds[j];
        const n = K.shift ? n0 + K.shift : n0;
        const tint = (base) => base.map((b, m) => (K.noise[m] ? b + n * K.noise[m] : b));
        let col;
        if (K.blend) {
          // (the generator's blend, in its order: tools/authoring/lands/beach.js beachColor)
          const F = fadeAt?.(x + h / 2, z + h / 2);
          if (!F) continue;
          const [A, B2, C2] = K.blend.map(tint);
          col = A.map((v, m) => v + (B2[m] - v) * F.t).map((v, m) => v + (C2[m] - v) * F.u);
          fades = F;
        } else col = tint(K.color);
        if (g.material !== K.material || g.anchored !== true || g.variation !== K.variation) continue;
        if (K.sward) {
          const s = prims[i + 1];
          const S = K.sward;
          if (!atCell(s, x, z) || s.material !== S.material || s.moisture !== S.moisture || s.variation !== S.variation || s.anchored !== true || !same(s.color, col) || !same(g.color, S.under)) continue;
          if (s.min[1] !== g.max[1] || g.max[1] !== s.max[1] - h) continue;
          if (!keysOnly(s, ['shape', 'min', 'max', 'material', 'moisture', 'color', 'variation', 'anchored'])) continue;
          y = s.max[1];
        } else {
          if (!same(g.color, col)) continue;
          y = g.max[1];
        }
        if (!keysOnly(g, ['shape', 'min', 'max', 'material', 'anchored', 'color', 'variation'])) continue;
        k = j;
      }
      if (k < 0) throw new Error(`cell ${c}: no kind for ${JSON.stringify(g)} (${JSON.stringify(prims[i + 1])}), noise ${n}`);
      kind[c] = k;
      if (L.kinds[k].blend) (fadeA[c] = fades.t), (fadeB[c] = fades.u);
      top[c] = y;
      bottom[c] = g.min[1];
      i += L.kinds[k].sward ? 2 : 1;
      // (its water: a pond's, a river's; on its top)
      for (const W of [water1, water2]) {
        const w = prims[i];
        if (atCell(w, x, z) && w.material === 'water' && w.min[1] === y && keysOnly(w, ['shape', 'min', 'max', 'material'])) {
          W[c] = w.max[1];
          if (!W[c]) throw new Error(`cell ${c}: water to 0`);
          i++;
        }
      }
      // (what stands on it, up to the next cell's ground)
      const last = c === N - 1;
      const nx2 = iz + 1 < nz ? [x, zs[iz + 1]] : ix + 1 < xs.length ? [xs[ix + 1], zs[0]] : null;
      while (i < prims.length) {
        const q = prims[i];
        if (nx2 && atCell(q, nx2[0], nx2[1]) && q.anchored === true && L.kinds.some((K) => K.material === q.material)) break;
        if (last && !(q.driftwood || (atCell(q, x, z) && q.material === 'grass' && q.fill != null))) break;
        if (!nx2 && !last) break;
        dressing.push([c, q]);
        i++;
      }
    }
  const arrays = [
    { at: 'cells.top', type: 'f64x', data: top },
    // (a column's bottom mostly its top less its shell: the generators' Math.max(2.2 h, 0.6))
    { at: 'cells.bottom', type: 'f64r', data: bottom, ref: 'cells.top', refData: top, minus: Math.max(2.2 * h, 0.6) },
    { at: 'cells.kind', type: 'u8', data: kind },
    ...(water1.some((v) => v) ? [{ at: 'cells.water1', type: 'f64x', data: water1 }] : []),
    ...(water2.some((v) => v) ? [{ at: 'cells.water2', type: 'f64x', data: water2 }] : []),
    ...(blends ? [{ at: 'cells.fadeA', type: 'f64x', data: fadeA }, { at: 'cells.fadeB', type: 'f64x', data: fadeB }] : []),
    ...(dressing.length ? [{ at: 'cells.dressing', type: 'json', data: dressing }] : []),
  ];
  return { cells: { xs, zs, step: h, ...(L.noise ? { noise: L.noise } : {}), ...(hashN ? { hash: hashN } : {}), kinds: L.kinds }, arrays, next: i };
}

/** Throws unless a value is plain data (a number finite, no function, no typed array). */
function plain(v, where) {
  if (typeof v === 'function') throw new Error(`${where}: a function`);
  if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${where}: ${v}`);
  if (ArrayBuffer.isView(v)) throw new Error(`${where}: a typed array`);
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) plain(x, `${where}.${k}`);
}

/**
 * What the generator of `model` builds for these parameters at h, as a land file: { file (its JSON, arrays decoded), json,
 * bin (deflated), id }.
 */
export async function bakeLand(model, given, h) {
  const L = LANDS[model];
  const G = await L.gen();
  const p = resolved(G, given);
  const noises = [];
  let seed = 12345;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    noises.push(seed / 4294967296);
    return seed / 4294967296;
  };
  boatCalls.length = 0;
  const out = G.build(p, { h, rng });
  const boats = boatCalls.map((b) => ({ ...b }));
  const arrays = [];
  const file = { format: 'fireSim.land', version: 1, model, params: p, h };
  let i = 0;
  if (L.kinds) {
    const C = encodeCells(L, out.prims, L.grid(p, h), h, noises, L.hash?.(p), await L.fades?.(p));
    file.cells = C.cells;
    arrays.push(...C.arrays);
    i = C.next;
  }
  // (height fields as they were)
  const columns = [];
  while (i < out.prims.length && out.prims[i]?.shape === 'columns') {
    const { lo, hi, ...rest } = out.prims[i];
    arrays.push({ at: `columns.${columns.length}.lo`, type: 'f32', data: lo }, { at: `columns.${columns.length}.hi`, type: 'f32', data: hi });
    columns.push(rest);
    i++;
  }
  if (columns.length) file.columns = columns;
  // (the rest: a cenote's carves its record and exit, the island's cenote: tools/authoring/lands/island.js islandTerrain)
  const rest = out.prims.slice(i);
  const prims = [];
  const features = [];
  for (let k = 0; k < rest.length; k++) {
    const q = rest[k];
    // (a boat: the call that made it)
    const boat = boats.find((b) => b.prims.length && b.prims[0] === q);
    if (boat) {
      if (boat.prims.some((x, j) => rest[k + j] !== x)) throw new Error(`${model}: a boat's prims are not together`);
      plain(boat.args, 'a boat');
      prims.push({ '@boat': boat.args });
      k += boat.prims.length - 1;
      continue;
    }
    if (q?.shape === 'custom') {
      const { islandTerrain, cenoteFeature } = await import('./lands/island.js');
      const T = islandTerrain(p, h);
      if (!T.cen) throw new Error(`${model}: a custom prim that is not a cenote's`);
      const W = p.width / 2, D = p.depth / 2;
      features.push({ kind: 'cenote', feature: cenoteFeature(p, W, D), sea: T.sea, W, D, h, exit: T.cen.exit });
      if (T.cen.prims.length !== 2 || rest[k + 1]?.shape !== 'custom') throw new Error(`${model}: the cenote's carves are not two`);
      prims.push({ '@cenote': features.length - 1 });
      k++;
      continue;
    }
    plain(q, `prims[${i + k}]`);
    prims.push(q);
  }
  if (prims.length) arrays.push({ at: 'prims', type: 'json', data: prims });
  if (features.length) file.features = features;
  const { prims: _, ...built } = out;
  plain(built, 'built');
  arrays.push({ at: 'built', type: 'json', data: built });
  const { table, bytes } = encodeLandArrays(arrays);
  file.arrays = table;
  const json = JSON.stringify(file);
  const bin = deflateSync(bytes, { level: 9 });
  // (the check: laid again from what is written, the same prims)
  const back = decodeLandArrays(JSON.parse(json), new Uint8Array(inflateSync(bin)));
  let s2 = 12345;
  const rng2 = () => ((s2 = (s2 * 1664525 + 1013904223) >>> 0), s2 / 4294967296);
  const laid = layLand(back, { h, rng: rng2 });
  const diff = comparePrims(out.prims, laid.prims);
  if (diff) throw new Error(`${model} ${JSON.stringify(given)} at ${h}: laid again it differs: ${diff}`);
  const { prims: _p, ...laidBuilt } = laid;
  if (!same(JSON.parse(JSON.stringify(built)), laidBuilt)) throw new Error(`${model}: what it built besides its prims differs`);
  return { file: back, json, bin, id: landFileId(model, p, h) };
}

/** The first difference of two prim lists (a carve's test compared by its bounds; height fields by their arrays), else null. */
export function comparePrims(A, B) {
  if (A.length !== B.length) return `${A.length} prims, laid ${B.length}`;
  for (let k = 0; k < A.length; k++) {
    const a = A[k], b = B[k];
    if (a?.shape === 'custom') {
      if (b?.shape !== 'custom' || !same(a.bounds, b.bounds) || a.mode !== b.mode) return `prim ${k}: its carve`;
      continue;
    }
    if (a?.shape === 'columns') {
      const { lo, hi, ...r } = a;
      const { lo: lo2, hi: hi2, ...r2 } = b;
      if (!same(r, r2) || lo.length !== lo2.length || lo.some((v, j) => v !== lo2[j]) || hi.some((v, j) => v !== hi2[j])) return `prim ${k}: its columns`;
      continue;
    }
    if (!same(a, b)) return `prim ${k}: ${JSON.stringify(a).slice(0, 300)} laid ${JSON.stringify(b).slice(0, 300)}`;
  }
  return null;
}

/* ---------------------------------------------------------------- the files */

const OUT = join(ROOT, 'public', LAND_DIR);

/**
 * Sets of parameters no scene has that the tests build (test/hullSpray, seaShelter, waveSpray: a small rocky coast; test/sand:
 * a short beach; test/shores: the dunes scene's beach cut down): (its placements) → [{ scene, params, h }].
 */
const ROCKS = { width: 60, depth: 50, seaLevel: 8, land: 8, deep: 6, slope: 12, pillarX: -12, pillarZ: 8, pillarRadius: 3, pillarHeight: 10, wallX: 12, wallZ: 10, wallLength: 16, wallThick: 2, wallCrest: 3, causeway: true, causewayHeight: 0.5, seed: 4 };
const EXTRA = {
  seaRocks: () => [{ scene: 'the tests\' small coast', params: ROCKS, h: 0.5 }],
  beach: (P) => [
    { scene: 'the tests\' short beach', params: { length: 24, depth: 30, seaLevel: 1.5, offshore: 4, seed: 3 }, h: 0.25 },
    ...P.filter((c) => c.scene === 'dunes').map((c) => ({ scene: 'the tests\' strip of the dunes', params: { ...c.params, length: 14, depth: 58, offshore: 12 }, h: 0.25 })),
  ],
};

/** The cases of a model: every placement, the tests' (EXTRA), and its defaults at the voxel size its scenes use most (of those, nearest 0.25 m). */
export function casesOf(model, G) {
  const P = placements(model);
  const out = [...P.map((c) => ({ ...c, params: c.params })), ...(EXTRA[model]?.(P) ?? [])];
  const count = {};
  for (const c of P) count[c.h] = (count[c.h] ?? 0) + 1;
  const h = Number(Object.entries(count).sort((a, b) => b[1] - a[1] || Math.abs(Math.log(a[0] / 0.25)) - Math.abs(Math.log(b[0] / 0.25)))[0]?.[0] ?? 0.25);
  out.push({ scene: '(its defaults)', params: {}, h, y: 0 });
  return out;
}

/** Write the files of these models (and the index of all files). → [{ id, bytes }] */
export async function writeLands(models = Object.keys(LANDS), { log = console.log } = {}) {
  const written = [];
  for (const model of models) {
    const G = await LANDS[model].gen();
    rmSync(join(OUT, model), { recursive: true, force: true });
    mkdirSync(join(OUT, model), { recursive: true });
    const done = new Set();
    for (const c of casesOf(model, G)) {
      const B = await bakeLand(model, c.params, c.h);
      if (done.has(B.id)) continue;
      done.add(B.id);
      writeFileSync(join(OUT, `${B.id}.land.json`), `${JSON.stringify(JSON.parse(B.json), null, 1)}\n`.replace(/\n/g, '\r\n'));
      writeFileSync(join(OUT, `${B.id}.land.bin`), B.bin);
      const bytes = statSync(join(OUT, `${B.id}.land.json`)).size + B.bin.length;
      written.push({ id: B.id, bytes, scene: c.scene });
      log(`${B.id}: ${c.scene}, ${(bytes / 1024).toFixed(1)} KB`);
    }
  }
  // (the index: every file there)
  const ids = [];
  for (const m of existsSync(OUT) ? readdirSync(OUT) : []) {
    if (!statSync(join(OUT, m)).isDirectory()) continue;
    for (const f of readdirSync(join(OUT, m)).sort()) if (f.endsWith('.land.json')) ids.push(`${m}/${f.slice(0, -'.land.json'.length)}`);
  }
  const index = { about: 'The land files (FEAT-200 stage 7): written by tools/authoring/landFiles.mjs from the lands\u2019 generators (tools/authoring/lands/), read by src/files/landFiles.js. Not edited by hand. Format: docs/engine/world/models.md (Land files).', files: ids };
  writeFileSync(join(OUT, 'index.json'), `${JSON.stringify(index, null, 1)}\n`.replace(/\n/g, '\r\n'));
  return written;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('tools/authoring/landFiles.mjs')) {
  const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const bad = names.filter((n) => !LANDS[n]);
  if (bad.length) {
    console.log(`node tools/authoring/landFiles.mjs [<model> …]: models ${Object.keys(LANDS).join(', ')}`);
    process.exitCode = 1;
  } else if (process.argv.includes('--list')) {
    for (const m of names.length ? names : Object.keys(LANDS)) for (const c of casesOf(m, await LANDS[m].gen())) console.log(m, c.scene, c.h, c.y, JSON.stringify(c.params));
  } else {
    const W = await writeLands(names.length ? names : Object.keys(LANDS));
    console.log(`${W.length} files, ${(W.reduce((s, w) => s + w.bytes, 0) / 1024).toFixed(0)} KB`);
  }
}
