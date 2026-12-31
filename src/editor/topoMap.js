/**
 * The Terrain mode's topographic map (PLAN3 CW): over the ground, seen straight down or tilted,
 *
 *  - contour lines every `interval` metres (every fifth an index contour, darker and labelled in
 *    the legend), traced by marching squares over the terrain's height field and draped at their
 *    own heights (so they lie on the hills in the tilted view too);
 *  - the ground coloured by its height (a hypsometric ramp: green lowland, yellow, brown, grey rock,
 *    white peaks; water blue, darker as it deepens), or by what it is made of (its surface: grass,
 *    sand, rock, snow, the new grounds…);
 *  - the vegetation: each tree a dot of its kind's colour (needle, broadleaf, jungle and palms,
 *    the undergrowth), as big as its crown;
 *  - a legend of what the colours mean;
 *  - run-off and floods (PLAN3 CX): where the rain gathers and runs (the area draining through
 *    each cell, D8: blue lines thickening down the valleys, sim/runoff.js flowAccumulation), the low
 *    ground a rise of the rivers and ponds by `flood` m would flood (sim/runoff.js floodZone), and
 *    where water stands or runs in the simulation now (the rain water's field).
 *
 * The pure parts (the grid, the contours, the colours) are tested in node (test/terrainCharacter.test.js);
 * TopoOverlay draws them with three.js for the Terrain mode (editor/terrainMode.js).
 */
import * as THREE from 'three';
import { flowAccumulation, floodZone } from '../sim/runoff.js';
import { cullDynamic } from '../render/culling.js';

/** The surfaces' colours on the map and their legend's names (world/gen/terrain/terrain.js SURFACES keys). */
export const SURFACE_MAP = {
  grass: [[0.42, 0.66, 0.3], 'Grass'],
  soil: [[0.55, 0.42, 0.28], 'Soil'],
  mud: [[0.36, 0.28, 0.2], 'Mud'],
  sand: [[0.9, 0.82, 0.55], 'Sand'],
  beach: [[0.95, 0.86, 0.6], 'Beach'],
  whiteSand: [[0.98, 0.97, 0.9], 'White sand'],
  blackSand: [[0.2, 0.19, 0.2], 'Black sand'],
  desert: [[0.93, 0.7, 0.42], 'Desert (dunes)'],
  pebbles: [[0.66, 0.65, 0.62], 'Pebbles'],
  gravel: [[0.58, 0.56, 0.52], 'Gravel'],
  paving: [[0.72, 0.72, 0.72], 'Paving'],
  rock: [[0.47, 0.45, 0.42], 'Rock'],
  volcanic: [[0.25, 0.22, 0.22], 'Basalt'],
  ash: [[0.35, 0.33, 0.32], 'Ash, cinders'],
  hotGround: [[0.75, 0.35, 0.15], 'Hot ground'],
  lava: [[1, 0.35, 0.05], 'Lava'],
  snow: [[0.96, 0.97, 1], 'Snow'],
  glacier: [[0.7, 0.86, 0.98], 'Glacier ice'],
  water: [[0.2, 0.45, 0.85], 'Water'],
  hotSpring: [[0.3, 0.78, 0.85], 'Hot spring'],
  seagrass: [[0.2, 0.55, 0.45], 'Sea grass'],
  kelp: [[0.3, 0.42, 0.25], 'Kelp'],
  coral: [[0.95, 0.5, 0.5], 'Coral'],
  seaweed: [[0.33, 0.45, 0.3], 'Seaweed'],
};

/** The tree kinds' groups on the map: [colour, name]. */
export const TREE_GROUPS = {
  needle: [[0.1, 0.38, 0.22], 'Needle trees'],
  broadleaf: [[0.35, 0.7, 0.2], 'Broadleaf trees'],
  jungle: [[0.05, 0.6, 0.45], 'Jungle and palms'],
  undergrowth: [[0.7, 0.85, 0.3], 'Undergrowth (shrubs, ferns)'],
  bamboo: [[0.55, 0.8, 0.15], 'Bamboo'],
};
const NEEDLE = new Set(['pine', 'spruce', 'fir', 'larch', 'conifer']);
const JUNGLE = new Set(['palm', 'kapok', 'fig', 'treeFern', 'jungleGiant']);
const UNDER = new Set(['shrub', 'juniper', 'dwarfPine', 'fern', 'banana']);
/** A tree kind's group on the map. */
export const treeGroup = (kind) => (kind === 'bamboo' ? 'bamboo' : NEEDLE.has(kind) ? 'needle' : JUNGLE.has(kind) ? 'jungle' : UNDER.has(kind) ? 'undergrowth' : 'broadleaf');

/** The hypsometric ramp: t 0 (lowest) .. 1 (highest) → [r, g, b]. */
const RAMP = [
  [0, [0.25, 0.55, 0.3]],
  [0.25, [0.55, 0.75, 0.38]],
  [0.5, [0.92, 0.85, 0.5]],
  [0.7, [0.72, 0.52, 0.32]],
  [0.86, [0.55, 0.5, 0.48]],
  [1, [0.98, 0.98, 1]],
];
export function hypsoColor(t) {
  const x = Math.max(0, Math.min(1, t));
  for (let k = 1; k < RAMP.length; k++)
    if (x <= RAMP[k][0]) {
      const [a, A] = RAMP[k - 1], [b, B] = RAMP[k];
      const f = (x - a) / (b - a || 1);
      return A.map((v, j) => v + (B[j] - v) * f);
    }
  return RAMP[RAMP.length - 1][1];
}

/**
 * A terrain's height field (world/gen/terrain/terrain.js terrainField) as the map's grid: at most `max` cells
 * a side (sampled), heights H (m above the world's ground), water W (its level, or NaN), surface S
 * (the key's index). → { nx, nz, cell, x0, z0 (the first cell's centre, terrain frame), H, W, S, min, max }.
 */
export function topoGrid(F, max = 360) {
  const step = Math.max(1, Math.ceil(Math.max(F.nx, F.nz) / max));
  const nx = Math.ceil(F.nx / step), nz = Math.ceil(F.nz / step);
  const H = new Float32Array(nx * nz), W = new Float32Array(nx * nz), S = new Uint8Array(nx * nz);
  let min = Infinity, maxH = -Infinity;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const c = Math.min(F.nx - 1, i * step) + F.nx * Math.min(F.nz - 1, k * step);
      const g = F.ground[c];
      H[i + nx * k] = g;
      W[i + nx * k] = F.fluid[c] > g ? F.fluid[c] : NaN;
      S[i + nx * k] = F.surf[c];
      if (g < min) min = g;
      if (g > maxH) maxH = g;
    }
  return { nx, nz, cell: F.h * step, x0: -F.hx * F.h, z0: -F.hz * F.h, H, W, S, min, max: maxH };
}

/**
 * The contour lines of a height grid (H, nx × nz cells at `cell` metres, the first cell's centre at
 * (x0, z0)) every `interval` metres, by marching squares: per level a list of segments
 * [xa, za, xb, zb, …] whose ends lie where the heights between the cells' centres cross the level
 * (linearly). → [{ level, index (every fifth: an index contour), seg: Float32Array }].
 */
export function contourLines(G, interval, { indexEvery = 5, maxLevels = 400 } = {}) {
  const { nx, nz, cell, x0, z0, H } = G;
  if (!(interval > 0) || nx < 2 || nz < 2) return [];
  let lo = Infinity, hi = -Infinity;
  for (const v of H) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  let k0 = Math.ceil(lo / interval - 1e-9), k1 = Math.floor(hi / interval + 1e-9);
  if (k1 - k0 > maxLevels) k1 = k0 + maxLevels;
  const out = [];
  const at = (i, k) => H[i + nx * k];
  for (let lk = k0; lk <= k1; lk++) {
    const L = lk * interval;
    const seg = [];
    // (a corner exactly at the level counts as above it: no doubled segments on a flat at the level)
    for (let k = 0; k < nz - 1; k++)
      for (let i = 0; i < nx - 1; i++) {
        const a = at(i, k), b = at(i + 1, k), c = at(i + 1, k + 1), d = at(i, k + 1);
        const code = (a >= L ? 1 : 0) | (b >= L ? 2 : 0) | (c >= L ? 4 : 0) | (d >= L ? 8 : 0);
        if (code === 0 || code === 15) continue;
        const X = x0 + i * cell, Z = z0 + k * cell;
        const t = (p, q) => (L - p) / (q - p);
        // the crossings on the four edges: top (a-b), right (b-c), bottom (d-c), left (a-d)
        const E = [
          (a >= L) !== (b >= L) ? [X + t(a, b) * cell, Z] : null,
          (b >= L) !== (c >= L) ? [X + cell, Z + t(b, c) * cell] : null,
          (d >= L) !== (c >= L) ? [X + t(d, c) * cell, Z + cell] : null,
          (a >= L) !== (d >= L) ? [X, Z + t(a, d) * cell] : null,
        ];
        const pts = E.filter(Boolean);
        if (pts.length === 2) seg.push(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
        else if (pts.length === 4) {
          // a saddle: decided by the centre's height
          const m = (a + b + c + d) / 4 >= L;
          const [T, R, B, Lf] = E;
          if ((code === 5) === m) seg.push(T[0], T[1], R[0], R[1], B[0], B[1], Lf[0], Lf[1]);
          else seg.push(T[0], T[1], Lf[0], Lf[1], R[0], R[1], B[0], B[1]);
        }
      }
    if (seg.length) out.push({ level: L, index: lk % indexEvery === 0, seg: Float32Array.from(seg) });
  }
  return out;
}

/**
 * The run-off and flood layer of a map grid (in place): G.acc the area draining through each cell
 * (m²), G.flood the low ground a rise of `rise` m floods, G.live the water on the ground in the
 * simulation now (m; w: its world, T: the terrain, its frame), if any.
 */
export function flowLayer(G, rise = 0.5, w = null, T = null) {
  G.acc = flowAccumulation(G.H, G.nx, G.nz, G.cell);
  G.flood = floodZone(G.H, G.W, G.nx, G.nz, rise);
  const P = w?.puddles;
  if (P && T?.frame) {
    G.live = new Float32Array(G.nx * G.nz);
    for (let k = 0; k < G.nz; k++)
      for (let i = 0; i < G.nx; i++) {
        const [x, , z] = T.frame.toWorld(G.x0 + i * G.cell, 0, G.z0 + k * G.cell);
        G.live[i + G.nx * k] = P.depthAt(x, z);
      }
  } else G.live = null;
  return G;
}

/** The colour of a map cell: by height (t of the range) or by its surface; water over it blue. */
export function cellColor(G, c, mode, SURFACE_KEYS) {
  const water = G.W[c] === G.W[c];
  if (mode === 'flow' && G.acc) {
    // the ground pale by its height, the streams blue by the area they drain (log), the flood
    // zone amber, water running in the simulation now bright cyan
    const t = (G.H[c] - G.min) / Math.max(0.5, G.max - G.min);
    let col = water ? [0.25, 0.45, 0.85] : [0.82 + 0.1 * t, 0.82 + 0.08 * t, 0.78 + 0.06 * t];
    if (!water && G.flood?.[c]) col = [0.95, 0.72, 0.35];
    const s = Math.max(0, Math.min(1, Math.log10(G.acc[c] / (G.cell * G.cell)) / 3)); // (1 cell .. 1000 cells)
    if (!water && s > 0.33) {
      const k = (s - 0.33) / 0.67;
      col = [col[0] * (1 - k) + 0.1 * k, col[1] * (1 - k) + 0.35 * k, col[2] * (1 - k) + 0.9 * k];
    }
    const d = G.live?.[c] ?? 0;
    if (d > 0.002) {
      const k = Math.min(1, d / 0.03);
      col = [col[0] * (1 - k), col[1] * (1 - k) + 0.85 * k, col[2] * (1 - k) + 0.95 * k];
    }
    return col;
  }
  if (mode === 'materials') {
    const key = SURFACE_KEYS[G.S[c]];
    const col = SURFACE_MAP[key]?.[0] ?? [0.7, 0.7, 0.7];
    return water && !SURFACE_MAP[key]?.[0] ? SURFACE_MAP.water[0] : col;
  }
  if (water) {
    const d = Math.min(1, (G.W[c] - G.H[c]) / 3);
    return [0.25 - 0.15 * d, 0.55 - 0.25 * d, 0.9 - 0.25 * d];
  }
  return hypsoColor((G.H[c] - G.min) / Math.max(0.5, G.max - G.min));
}

/** What the map's legend lists: [[colour, label], …] for the mode, the surfaces present, the trees. */
export function legendItems(G, mode, SURFACE_KEYS, treeKinds = []) {
  const out = [];
  if (mode === 'flow') {
    out.push([[0.1, 0.35, 0.9], 'Where the rain gathers and runs (darker: more of it)']);
    out.push([[0.95, 0.72, 0.35], 'Floods when the water rises']);
    out.push([[0.25, 0.45, 0.85], 'Water (ponds, rivers, the sea)']);
    out.push([[0, 0.85, 0.95], 'Water on the ground now (the simulation)']);
  } else if (mode === 'materials') {
    const seen = new Set(G.S);
    for (const s of seen) {
      const key = SURFACE_KEYS[s];
      if (SURFACE_MAP[key]) out.push(SURFACE_MAP[key]);
    }
  } else {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) out.push([hypsoColor(t), `${(G.min + t * (G.max - G.min)).toFixed(1)} m`]);
    out.push([[0.2, 0.45, 0.85], 'Water']);
  }
  const groups = new Set(treeKinds.map(treeGroup));
  for (const g of Object.keys(TREE_GROUPS)) if (groups.has(g)) out.push(TREE_GROUPS[g]);
  return out;
}

/**
 * The map drawn over the ground (three.js): a coloured sheet draped on the terrain's heights, the
 * contour lines at their levels, the trees as dots. root: the view's world root; toWorld(x, y, z):
 * the terrain's frame in the world.
 */
export class TopoOverlay {
  constructor(root) {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.renderOrder = 6;
    root.add(this.group);
    this.sheet = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, fog: false }));
    this.index = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1a0f05, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, fog: false }));
    this.trees = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ vertexColors: true, size: 4, sizeAttenuation: true, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    for (const [o, r] of [[this.sheet, 6], [this.lines, 7], [this.index, 7], [this.trees, 8]]) {
      o.renderOrder = r;
      cullDynamic(o, { pad: o.isPoints ? 4 : 0 });
      this.group.add(o);
    }
  }
  /** Seen straight down: on top of everything; tilted: hidden behind the hills. */
  setTop(top) {
    for (const o of [this.sheet, this.lines, this.index, this.trees]) o.material.depthTest = !top;
  }
  /**
   * Draw it. G: topoGrid; lines: contourLines; mode: 'height' | 'materials' | 'none' (the sheet);
   * trees: [{ x, y, z, r, kind }] (world); toWorld; lift (m over the ground); SURFACE_KEYS.
   */
  draw(G, lines, { mode = 'height', trees = [], toWorld, lift = 0.1, SURFACE_KEYS, showTrees = true } = {}) {
    const { nx, nz, cell, x0, z0, H } = G;
    // the sheet: a vertex per cell centre, two triangles per square
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = i + nx * k;
        const top = G.W[c] === G.W[c] ? G.W[c] : H[c];
        pos.set(toWorld(x0 + i * cell, top + lift, z0 + k * cell), c * 3);
        col.set(cellColor(G, c, mode, SURFACE_KEYS), c * 3);
      }
    const idx = [];
    for (let k = 0; k < nz - 1; k++)
      for (let i = 0; i < nx - 1; i++) {
        const a = i + nx * k;
        idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
      }
    const g = this.sheet.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx.length > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    this.sheet.visible = mode !== 'none';
    // the contours at their own heights, a little over the sheet
    const put = (obj, list) => {
      let n = 0;
      for (const L of list) n += L.seg.length / 2;
      const p = new Float32Array(n * 3);
      let j = 0;
      for (const L of list)
        for (let s = 0; s < L.seg.length; s += 2) {
          p.set(toWorld(L.seg[s], L.level + lift * 1.5, L.seg[s + 1]), j);
          j += 3;
        }
      obj.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
      obj.geometry.computeBoundingSphere();
    };
    put(this.lines, lines.filter((L) => !L.index));
    put(this.index, lines.filter((L) => L.index));
    // the trees: a dot each, its group's colour, as wide as its crown
    const tp = new Float32Array(trees.length * 3), tc = new Float32Array(trees.length * 3);
    trees.forEach((t, n) => {
      tp.set([t.x, t.y + lift * 3, t.z], n * 3);
      tc.set(TREE_GROUPS[treeGroup(t.kind)][0], n * 3);
    });
    this.trees.geometry.setAttribute('position', new THREE.BufferAttribute(tp, 3));
    this.trees.geometry.setAttribute('color', new THREE.BufferAttribute(tc, 3));
    this.trees.visible = showTrees && trees.length > 0;
    this.trees.material.size = Math.max(0.6, trees.length ? trees.reduce((s, t) => s + (t.r ?? 1), 0) / trees.length : 1) * 1.6;
  }
  show(on) {
    this.group.visible = !!on;
  }
}
