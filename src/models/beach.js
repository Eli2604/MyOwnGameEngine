/**
 * A sandy beach (PLAN3 AB): from the sea up, a wet strand at the waterline (the sea washes it:
 * dark, firm, the wind does not lift it), the dry sand above it (pale; the wind blows it when it
 * is strong enough: sim/sand.js), a line of driftwood where the high tides left it, and behind
 * it low dunes, marram grass in tufts on them, easing into the land behind.
 *
 * One profile for every beach: by s, the metres inland from the waterline, and the distance
 * along the shore (the dunes' crest rises and falls along it). The camp island's south shore is
 * one (models/campIsland.js); this model is one of its own to put anywhere: a straight stretch of
 * shore, the sea along its south (+z) edge, the land rising north (−z).
 *
 * Its frame: x along the shore, z from the land (−) to the sea (+), y up from its base.
 */

/** The bands (m inland from the waterline) and the dunes' height (m over the dry beach). */
export const BEACH = { strand: 4, dry: 6, dunes: 7, duneHeight: 1.2, back: 1.4 };

const hash2 = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * The beach's ground s metres inland from the waterline, `along` metres along the shore: its
 * height over the sea (m) and its band ('sea' under the water, 'strand', 'dry', 'dune', 'back').
 * The strand stays under ~0.25 m over the sea (washed by it), the dry beach rises gently to a
 * berm, the dunes stand ~1–2 m over the sea, their crest (and how high it is) wandering along
 * the shore, and behind them the ground eases up to `back`.
 */
export function beachGround(s, along, o = {}) {
  const strand = o.strand ?? BEACH.strand;
  const dry = o.dry ?? BEACH.dry;
  const dunes = o.dunes ?? BEACH.dunes;
  const dh = o.duneHeight ?? BEACH.duneHeight;
  const back = o.back ?? BEACH.back;
  const seed = o.seed ?? 1;
  if (s < 0) return { y: Math.max(-1.6, -0.1 + 0.2 * s), band: 'sea' };
  if (s < strand) return { y: -0.1 + (0.32 * s) / strand, band: 'strand' };
  const s1 = s - strand;
  if (s1 < dry) return { y: 0.22 + (0.4 * s1) / dry, band: 'dry' };
  const t = (s1 - dry) / dunes;
  const wave = 0.75 + 0.25 * Math.sin(along * 0.45 + seed) + 0.15 * Math.sin(along * 1.3 + seed * 2.1);
  const at = 0.45 + 0.12 * Math.sin(along * 0.21 + seed * 0.7); // (the crest nearer the sea here, further there)
  const crest = dh * wave * Math.exp(-(((t - at) / 0.22) ** 2));
  return { y: 0.62 + (back - 0.62) * smooth(t) + crest, band: t < 1 ? 'dune' : 'back' };
}

/** The colour of a band's sand (n: a little noise). */
export function beachColor(band, n = 0) {
  if (band === 'strand' || band === 'sea') return [0.6 + n, 0.53 + n, 0.38 + n * 0.5]; // wet: darker
  if (band === 'dune') return [0.85 + n, 0.78 + n, 0.6 + n * 0.5];
  return [0.82 + n, 0.74 + n, 0.54 + n * 0.5];
}

/**
 * What stands on a beach's cell (i, k: its whole cell coordinates; s, along as above; y its top,
 * m in the builder's frame): a tuft of marram grass on the dunes (a voxel of grass over the sand,
 * grey-green, in clumps), a log of driftwood along the drift line. Prims, in the builder's frame
 * (x, z: the cell's corner; step: its size; yaw: which way the shore runs, radians).
 */
export function beachDressing(i, k, s, along, x, z, y, step, o = {}) {
  const strand = o.strand ?? BEACH.strand;
  const dry = o.dry ?? BEACH.dry;
  const dunes = o.dunes ?? BEACH.dunes;
  const seed = o.seed ?? 1;
  const out = [];
  const s1 = s - strand - dry;
  // marram in clumps: thick on the dunes' crest and lee, thinning towards the beach
  if (s1 > 0.5 && s1 < dunes + 2 && (o.marram ?? 0.45) > 0) {
    const clump = 0.5 + 0.5 * Math.sin(along * 0.9 + seed) * Math.sin(s * 1.1 + seed * 0.3);
    const p = (o.marram ?? 0.45) * Math.min(1, s1 / 2) * (0.4 + 0.9 * clump);
    if (hash2(i, k, seed + 11) < p) {
      const g = hash2(i, k, seed + 13) * 0.06;
      out.push({ shape: 'box', min: [x, y, z], max: [x + step, y + Math.max(step, 0.5), z + step], material: 'grass', moisture: 0.35, color: [0.55 + g, 0.6 + g, 0.4], fill: 0.85, variation: 0.12, anchored: true });
    }
  }
  // driftwood on the drift line (the top of the strand), now and then
  const dl = s - strand;
  if ((o.driftwood ?? 1) > 0 && dl > 0.4 && dl <= 0.4 + step && hash2(i, k, seed + 17) < 0.07 * (o.driftwood ?? 1)) {
    const L = 1.4 + hash2(i, k, seed + 19) * 1.8;
    const a = (o.yaw ?? 0) + (hash2(i, k, seed + 23) - 0.5) * 0.9;
    const r = 0.1 + hash2(i, k, seed + 29) * 0.06;
    const cx = x + step / 2, cz = z + step / 2;
    const dx = (Math.cos(a) * L) / 2, dz = (-Math.sin(a) * L) / 2;
    out.push({ shape: 'capsule', a: [cx - dx, y + r, cz - dz], b: [cx + dx, y + r, cz + dz], r, material: 'wood', color: [0.66, 0.62, 0.55], variation: 0.1, moisture: 0.12, anchored: true, driftwood: true });
  }
  return out;
}

export default {
  label: 'Beach (wet strand, dry sand, dunes with marram, driftwood; the sea along its +Z edge)',
  about: 'A stretch of sandy shore: the wind blows its dry sand (sim/sand.js), not the wet strand',
  params: {
    length: { value: 30, min: 6, max: 160, step: 0.5, label: 'Length along the shore, X (m)' },
    depth: { value: 26, min: 8, max: 80, step: 0.5, label: 'Depth from the land to the sea, Z (m)' },
    seaLevel: { value: 1.5, min: 0.3, max: 6, step: 0.1, label: 'Sea level (m above its base)' },
    offshore: { value: 4, min: 0, max: 20, step: 0.5, label: 'Sea floor beyond the waterline (m)' },
    strand: { value: BEACH.strand, min: 1, max: 15, step: 0.5, label: 'Wet strand (m)' },
    dry: { value: BEACH.dry, min: 1, max: 30, step: 0.5, label: 'Dry beach (m)' },
    dunes: { value: BEACH.dunes, min: 0, max: 30, step: 0.5, label: 'Dunes (m)' },
    duneHeight: { value: BEACH.duneHeight, min: 0, max: 4, step: 0.1, label: 'Dune height (m)' },
    marram: { value: 0.45, min: 0, max: 1, step: 0.05, label: 'Marram grass on the dunes (share)' },
    driftwood: { value: 1, min: 0, max: 4, step: 0.5, label: 'Driftwood (how much)' },
    sea: { value: true, label: 'The sea beyond it (the world has a sea at its level)' },
    seed: { value: 3, min: 1, max: 999, step: 1, label: 'Random seed' },
  },
  build(p, { h }) {
    const prims = [];
    const step = h;
    const L = p.length / 2;
    const D = p.depth / 2;
    const sea = p.seaLevel;
    const zw = D - p.offshore; // the waterline
    const o = { ...p, back: BEACH.back, yaw: 0 };
    const at = (x, z) => beachGround(zw - z, x, o);
    for (let x = -L, i = 0; x < L - 1e-6; x += step, i++)
      for (let z = -D, k = 0; z < D - 1e-6; z += step, k++) {
        const cx = x + step / 2, cz = z + step / 2;
        const g = at(cx, cz);
        const y = Math.max(h, sea + Math.max(g.y, -sea + h));
        const nb = Math.min(...[[cx - step, cz], [cx + step, cz], [cx, cz - step], [cx, cz + step]].map(([a, b]) => sea + at(a, b).y));
        const bottom = Math.max(0, Math.min(y - Math.max(2.2 * h, 0.6), nb - h));
        const n = (hash2(i, k, p.seed) - 0.5) * 0.05;
        prims.push({ shape: 'box', min: [x, bottom, z], max: [x + step, y, z + step], material: 'beachSand', anchored: true, color: beachColor(g.band, n), variation: 0.05 });
        prims.push(...beachDressing(i, k, zw - cz, cx, x, z, y, step, o));
      }
    return { prims, ...(p.sea ? { sea: { level: sea, box: [0, 0, 0, 0] } } : {}) };
  },
};
