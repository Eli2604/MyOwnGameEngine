import { MATERIALS, MAT } from '../../../sim/materials.js';
import { hash3, F_ANCHOR } from '../../../sim/world.js';
import { encodeHeightmap } from './terrainHeightmap.js';

/**
 * Taking over the ground of a scene built in code (the Terrain mode's "Take over this ground",
 * editor/terrainMode.js): its voxels sampled into a terrain (world/gen/terrain/terrain.js) with a height map
 * (world/gen/terrain/terrainHeightmap.js), which then lays that ground in place of the generator's
 * (models/voxelizer.js buildScene), so the brushes, areas, roads and water edit the real landscape.
 *
 * Where the ground ends and the structures begin (per voxel column, from the bottom up):
 *
 *  - The land: who laid the ground. The world's own ground layer (owner −1), and every object whose
 *    voxels of natural ground (GROUND_SURFACE, not paving) are the lowest solid voxel above the
 *    ground layer in at least LAND_MIN columns (and 1 % of the world's): fantasyLand, portLand,
 *    the island, the city's streets. Not a tree; not a boulder or a camp's sand (too small).
 *  - The ground of a column: from its lowest solid voxel above the world's ground layer (y ≥ 1),
 *    upwards, every voxel of a ground material (natural ground, or concrete paving: a street;
 *    not cut stone, sandstone or flagstones: masonry, a statue) laid by the land; then the land's water standing on it. The first voxel that is
 *    not (a quay's masonry, a building's slab, a tree's root, a prop, a boat) is where the
 *    structures begin: it and all above it stay as they are, and so does ground above it (a roof
 *    garden), or under a structure that is lowest in its column (a cellar's floor).
 *  - Left alone: the world's ground layer (y = 0), every structure, every voxel of an object that
 *    is not the land.
 *
 * The same rule strips the generator's ground again each time the scene builds (stripGround), so a
 * lowered spot stays lowered.
 */

/** The ground materials and the terrain surface each is (world/gen/terrain/terrain.js SURFACES). */
export const GROUND_SURFACE = {
  grass: 'grass', soil: 'soil', mud: 'mud', beachSand: 'sand', quarrySand: 'gravel', hillRock: 'rock', bedrock: 'rock',
  basalt: 'volcanic', tephra: 'ash', concrete: 'paving',
  // (the Terrain editor's grounds, PLAN3 CW)
  whiteSand: 'whiteSand', blackSand: 'blackSand', desertSand: 'desert', pebbles: 'pebbles', coral: 'coral', sinter: 'hotSpring', glacierIce: 'glacier',
};
const PAVING = new Set(['concrete']);
const IS_GROUND = new Uint8Array(MATERIALS.length);
const IS_NATURAL = new Uint8Array(MATERIALS.length);
for (const [m, s] of Object.entries(GROUND_SURFACE)) {
  if (MAT[m] === undefined) continue;
  IS_GROUND[MAT[m]] = 1;
  if (!PAVING.has(m)) IS_NATURAL[MAT[m]] = 1;
  void s;
}
/** The most kinds of ground (columns of different makes or colours) a height map keeps. */
export const MAX_KINDS = 1024;
/** The fewest columns an object's natural ground must be lowest in, to be the land. */
export const LAND_MIN = 64;

/**
 * The owners that laid the land (a Set of owner indices; −1 always): see above. trees: the owners
 * that are trees (world.trees), never land.
 */
export function landOwners(world) {
  const { nx, ny, nz, mat, owner } = world;
  const trees = new Set((world.trees ?? []).map((t) => t.owner));
  const count = new Map();
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      for (let y = 1; y < ny; y++) {
        const i = x + nx * (y + ny * z);
        const m = mat[i];
        if (!m) continue;
        if (IS_NATURAL[m] && !trees.has(owner[i])) count.set(owner[i], (count.get(owner[i]) ?? 0) + 1);
        break;
      }
    }
  const min = Math.max(LAND_MIN, Math.round(nx * nz * 0.01));
  const land = new Set([-1]);
  for (const [o, n] of count) if (n >= min) land.add(o);
  return land;
}

/**
 * The ground of the column (x, z) (voxel indices): { lo, top, wtop } (its lowest and top ground
 * voxels' y, and the top of the water on it: wtop = top when none), or null: no ground here. whole: owners all of whose
 * voxels are ground, whatever they are made of (a coast's rails flush in its quay: the voxel coast, tools/authoring/lands/portCoast.js coastLand, baked
 * into a terrain by src/world/gen/port/coastBake.js, FEAT-269).
 */
export function groundRun(world, x, z, land, whole = null) {
  const { nx, ny, mat, owner } = world;
  const at = (y) => x + nx * (y + ny * z);
  let y = 1;
  while (y < ny && !mat[at(y)]) y++;
  const lo = y;
  while (y < ny) {
    const i = at(y);
    if (!mat[i] || (!IS_GROUND[mat[i]] && !whole?.has(owner[i])) || !land.has(owner[i])) break;
    y++;
  }
  if (y === lo) return null;
  const top = y - 1;
  while (y < ny && mat[at(y)] === MAT.water && land.has(owner[at(y)])) y++;
  return { lo, top, wtop: y - 1 };
}

/**
 * The generator's ground cleared from the world (its voxels in the columns of [cx0, cx1) ×
 * [cz0, cz1), by the rule above; land: landOwners, of the world as the generators left it).
 * → how many voxels went.
 */
export function stripGround(world, land = landOwners(world), [cx0, cz0, cx1, cz1] = [0, 0, world.nx, world.nz]) {
  const { nx, ny } = world;
  let n = 0;
  for (let z = Math.max(0, cz0); z < Math.min(world.nz, cz1); z++)
    for (let x = Math.max(0, cx0); x < Math.min(nx, cx1); x++) {
      const r = groundRun(world, x, z, land);
      if (!r) continue;
      for (let y = r.lo; y <= r.wtop; y++) {
        world.clearVoxel(x + nx * (y + ny * z));
        n++;
      }
    }
  return n;
}

/* ---------------- the colours: the generator's, back from the voxels' tints ---------------- */
// (a voxel's tint is its prim's colour × (1 + (hash3(i) − ½)·2·variation), floored to a byte: for
// the variation the prim had, tint ÷ that factor gives every voxel of one colour the same colour)
const VARIATIONS = [0.06, 0.08, 0.12, 0.1, 0.05, 0.04, 0.03, 0.15, 0.18, 0.2, 0.02, 0];
const factor = (i, v) => 1 + (hash3(i) - 0.5) * 2 * v;
const baseOf = (world, i, v, out) => {
  const n = factor(i, v) * 255;
  for (let k = 0; k < 3; k++) out[k] = (world.tint[i * 3 + k] + 0.5) / n;
  return out;
};
/**
 * The colours of a group of voxels (one material of one owner): its variation (the one that
 * gathers them into the fewest colours) and each voxel's colour (one of at most `max` clusters).
 * → { variation, colorOf: Float32Array(3n), key: Int32Array(n) (the cluster of each) , colors }.
 */
export function groupColours(world, voxels, max = 12) {
  const n = voxels.length;
  const c = [0, 0, 0];
  // the variation: tried on a sample
  const step = Math.max(1, Math.floor(n / 3000));
  let best = 0.06, bestN = Infinity;
  for (const v of VARIATIONS) {
    const seen = new Set();
    for (let j = 0; j < n; j += step) {
      baseOf(world, voxels[j], v, c);
      seen.add(Math.round(c[0] * 100) * 1e6 + Math.round(c[1] * 100) * 1e3 + Math.round(c[2] * 100));
    }
    if (seen.size < bestN) (bestN = seen.size), (best = v);
  }
  // the colours at 1/100: each voxel's, and how many share it
  const q = 100;
  const sums = new Map();
  const key = new Int32Array(n);
  for (let j = 0; j < n; j++) {
    baseOf(world, voxels[j], best, c);
    const k = Math.round(c[0] * q) * 1e6 + Math.round(c[1] * q) * 1e3 + Math.round(c[2] * q);
    key[j] = k;
    let S = sums.get(k);
    if (!S) sums.set(k, (S = [0, 0, 0, 0]));
    S[0] += c[0];
    S[1] += c[1];
    S[2] += c[2];
    S[3]++;
  }
  const bins = [...sums.entries()].map(([k, S]) => ({ k, n: S[3], c: [S[0] / S[3], S[1] / S[3], S[2] / S[3]], S }));
  bins.sort((a, b) => b.n - a.n);
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // the clusters: one colour split by the rounding (bins within a step) joined into the bigger; a
  // generator that shades each column its own way (the island, the dunes) has more than `max`:
  // then `max` centres (the commonest, then the ones furthest from those, by how many they hold)
  // and a few rounds of moving each to the mean of the bins nearest it
  let centres = [];
  for (const b of bins) if (!centres.some((h) => d2(h, b.c) < (1.5 / q) ** 2)) centres.push(b.c.slice());
  if (centres.length > max) {
    centres = [bins[0].c.slice()];
    const near = bins.map((b) => d2(b.c, centres[0]));
    while (centres.length < max) {
      let bj = -1, bs = 0;
      bins.forEach((b, j) => {
        const s = b.n * near[j];
        if (s > bs) (bs = s), (bj = j);
      });
      if (bj < 0) break;
      centres.push(bins[bj].c.slice());
      bins.forEach((b, j) => (near[j] = Math.min(near[j], d2(b.c, centres[centres.length - 1]))));
    }
  }
  const assign = new Int32Array(bins.length);
  for (let round = 0; round < 4; round++) {
    const acc = centres.map(() => [0, 0, 0, 0]);
    bins.forEach((b, j) => {
      let bi = 0, bd = Infinity;
      centres.forEach((h, t) => {
        const d = d2(h, b.c);
        if (d < bd) (bd = d), (bi = t);
      });
      assign[j] = bi;
      for (let t = 0; t < 3; t++) acc[bi][t] += b.S[t];
      acc[bi][3] += b.n;
    });
    centres = centres.map((h, t) => (acc[t][3] ? [acc[t][0] / acc[t][3], acc[t][1] / acc[t][3], acc[t][2] / acc[t][3]] : h));
  }
  const colors = centres.map((h) => h.map((v) => Math.round(v * 1000) / 1000));
  const binOf = new Map(bins.map((b, j) => [b.k, assign[j]]));
  const cl = new Int32Array(n);
  for (let j = 0; j < n; j++) cl[j] = binOf.get(key[j]);
  return { variation: best, colors, cluster: cl };
}

/* ---------------- sampling ---------------- */
/**
 * Start taking over a world's ground: step(rows) samples the next rows of voxel columns (call it
 * till it says done: the editor spreads it over frames), result() makes the terrain object.
 * opts: { name } (the scene's, for the record); owners (a Set: the land is these owners', every voxel of theirs its
 * ground: a coast baked into a terrain, src/world/gen/port/coastBake.js).
 */
export function startTakeover(world, opts = {}) {
  const { nx, ny, nz, mat, owner, h } = world;
  const t0 = Date.now();
  const land = opts.owners ? new Set(opts.owners) : landOwners(world);
  const whole = opts.owners ? land : null;
  const N = nx * nz;
  const top = new Int16Array(N);
  const depth = new Int16Array(N);
  const fl = new Int16Array(N);
  const has = new Uint8Array(N);
  // what each column is made of, from its top down: up to RUNS runs of one material (the last
  // one: the rest of it), each with how many cells and one voxel of it (for its colour)
  const RUNS = 4;
  const nRuns = new Uint8Array(N);
  const runMat = new Uint8Array(N * RUNS);
  const runN = new Int16Array(N * RUNS);
  const runVox = new Int32Array(N * RUNS).fill(-1);
  let mixed = 0; // (columns of more runs than kept: the rest as the last kept one)
  let row = 0;
  const at = (x, y, z) => x + nx * (y + ny * z);
  const step = (rows = 16) => {
    const end = Math.min(nz, row + rows);
    for (let z = row; z < end; z++)
      for (let x = 0; x < nx; x++) {
        const c = x + nx * z;
        const r = groundRun(world, x, z, land, whole);
        if (!r) {
          // bare ground of the world's own layer (y = 0): no ground to lay, but what a brush
          // raises there is of its material
          const i0 = at(x, 0, z);
          if (ny > 1 && mat[i0] && owner[i0] === -1 && IS_GROUND[mat[i0]] && !mat[at(x, 1, z)]) {
            has[c] = 1;
            nRuns[c] = 1;
            runMat[c * RUNS] = mat[i0];
            runVox[c * RUNS] = i0;
          }
          continue;
        }
        has[c] = 1;
        // (the terrain's frame: its y 0 on the voxel over the world's ground layer: a top voxel y is ground y − 1 cells)
        top[c] = r.top;
        depth[c] = r.top - r.lo + 1;
        fl[c] = r.wtop - r.top;
        let y = r.top;
        let k = 0;
        while (y >= r.lo) {
          const m = mat[at(x, y, z)];
          const y1 = y;
          while (y >= r.lo && mat[at(x, y, z)] === m) y--;
          if (k === RUNS) {
            mixed++;
            break;
          }
          runMat[c * RUNS + k] = m;
          runN[c * RUNS + k] = y1 - y;
          runVox[c * RUNS + k] = at(x, y1, z);
          k++;
        }
        nRuns[c] = k;
      }
    row = end;
    return { done: row >= nz, progress: row / nz };
  };
  const result = () => {
    while (row < nz) step(64);
    // the colours: per run (top, the one under it…), material and owner
    const groups = new Map();
    for (let c = 0; c < N; c++)
      for (let k = 0; k < nRuns[c]; k++) {
        const i = runVox[c * RUNS + k];
        const key = `${k}|${mat[i]}|${owner[i]}`;
        let G = groups.get(key);
        if (!G) groups.set(key, (G = { vox: [], at: [] }));
        G.vox.push(i);
        G.at.push(c * RUNS + k);
      }
    const runCol = new Int32Array(N * RUNS).fill(-1);
    const colours = []; // [color, variation]
    for (const G of groups.values()) {
      const R = groupColours(world, G.vox);
      const base = colours.length;
      for (const col of R.colors) colours.push([col, R.variation]);
      G.at.forEach((q, j) => (runCol[q] = base + R.cluster[j]));
    }
    // grass moisture: per top colour
    const moistSum = new Map();
    for (let c = 0; c < N; c++)
      if (has[c] && runMat[c * RUNS] === MAT.grass) {
        const S = moistSum.get(runCol[c * RUNS]) ?? [0, 0];
        S[0] += world.moist[runVox[c * RUNS]];
        S[1]++;
        moistSum.set(runCol[c * RUNS], S);
      }
    // the palette: what each column is made of
    const palette = [];
    const pIndex = new Map();
    const s = new Uint16Array(N);
    let over = 0;
    for (let c = 0; c < N; c++) {
      if (!has[c]) continue;
      const L = nRuns[c];
      let key = '';
      for (let k = 0; k < L; k++) key += `${runMat[c * RUNS + k]}:${k === L - 1 ? 0 : runN[c * RUNS + k]}:${runCol[c * RUNS + k]}:${world.flags[runVox[c * RUNS + k]] & F_ANCHOR ? 1 : 0}|`;
      let j = pIndex.get(key);
      if (j === undefined) {
        if (palette.length >= MAX_KINDS) {
          over++;
          j = 0; // (more kinds than kept: the first one)
        } else {
          const tm = MATERIALS[runMat[c * RUNS]].name;
          const layers = [];
          for (let k = 0; k < L; k++) {
            const [color, v] = colours[runCol[c * RUNS + k]];
            layers.push({ m: MATERIALS[runMat[c * RUNS + k]].name, n: k === L - 1 ? 0 : runN[c * RUNS + k], color, v, ...(world.flags[runVox[c * RUNS + k]] & F_ANCHOR ? {} : { loose: true }) });
          }
          const e = { surface: GROUND_SURFACE[tm] ?? 'soil', top: tm, layers };
          if (tm === 'grass') {
            const S = moistSum.get(runCol[c * RUNS]);
            e.moisture = S ? Math.round((S[0] / S[1]) * 100) / 100 : 0.2;
          }
          j = palette.length;
          palette.push(e);
          pIndex.set(key, j);
        }
      }
      s[c] = j + 1;
    }
    // the terrain's frame: its origin on the centre of the world's middle column (nx and nz are even)
    const hx = nx / 2, hz = nz / 2;
    const M = { cell: h, nx, nz, x0: -hx * h, z0: -hz * h, top: Int16Array.from(top, (v, c) => (has[c] ? v : 0)), depth, s, fl, palette, from: { scene: opts.name ?? '', voxel: h, sampled: new Date().toISOString().slice(0, 10) } };
    const heightmap = encodeHeightmap(M);
    // its base: the most common ground height (areas level at it, water stands above it); its surface the commonest
    const hist = new Map();
    const surfN = new Map();
    for (let c = 0; c < N; c++)
      if (has[c]) {
        hist.set(top[c], (hist.get(top[c]) ?? 0) + 1);
        const sf = palette[s[c] - 1].surface;
        surfN.set(sf, (surfN.get(sf) ?? 0) + 1);
      }
    const mode = [...hist].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
    const surface = [...surfN].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'grass';
    const moist = palette.find((e) => e.moisture != null)?.moisture ?? 0.2;
    const params = { name: 'Taken-over ground', width: nx * h, depth: nz * h, base: +Math.max(0.2, mode * h).toFixed(2), surface, moisture: moist, tall: 0, level: -0.2, snow: 0.3, edge: 0, shell: 1.2, seed: 1, areas: [], layer: null, heightmap };
    const object = { type: 'terrain', x: +((hx + 0.5) * h).toFixed(4), z: +((hz + 0.5) * h).toFixed(4), y: 0, rotation: 0, ignite: false, params };
    let cols = 0;
    for (let c = 0; c < N; c++) cols += has[c];
    return { object, stats: { columns: cols, of: N, palette: palette.length, over, land: [...land], ms: Date.now() - t0, text: JSON.stringify(heightmap).length, working: N * 8, mixed } };
  };
  return { step, result, rows: nz };
}

/** The whole take-over at once (tests, headless). → { object, stats }. */
export function takeOverGround(world, opts) {
  const T = startTakeover(world, opts);
  while (!T.step(64).done);
  return T.result();
}

/** Is this a terrain that took over a scene's ground? */
export const isTakeover = (o) => o?.type === 'terrain' && !!o.params?.heightmap;
