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
 *
 * The shore's finer things (the shores, 2026-11-23):
 *  - sand banks under the shallow water (bars: o.bars): a trough, then a bar along the shore some
 *    metres out, its crest a few hand's breadths under the still sea (pale through the water, the
 *    waves break on it), wandering, cut by a channel now and then (where the water runs back out);
 *    a second, low one close in (a ridge and its runnel);
 *  - dunes shaped by the wind (o.rows: world/gen/terrain/dunes.js): rows of them across the onshore wind,
 *    gentle to the sea, steep to the land, a blow-out and paths through them, marram in tufts
 *    (drawn blade by blade: render/shore.js, from beachShore's list);
 *  - the tide line: shells and wrack (seaweed) where the high water left them (beachShore).
 */
import { duneField, marramCover } from '../../../src/world/gen/terrain/dunes.js';

/** The bands (m inland from the waterline) and the dunes' height (m over the dry beach). */
export const BEACH = { strand: 4, dry: 6, dunes: 7, duneHeight: 1.2, back: 1.4 };

const hash2 = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The sand banks: the outer bar's place (m out from the waterline), half-width, its crest's depth under the still sea; the bottom's slope and its deepest. */
export const BAR = { at: 9, width: 2.6, depth: 0.4, slope: 0.14, floor: -3, inner: 3.2, innerHeight: 0.3 };

/**
 * The sea floor `out` metres seaward of the waterline (bars: 1 the outer bar, 2 and the inner
 * ridge): { y (m over the still sea, negative), bar (0..1: on a bank) }.
 */
export function seaFloor(out, along, o = {}) {
  const seed = o.seed ?? 1;
  let y = Math.max(o.floor ?? BAR.floor, -0.1 - BAR.slope * out);
  // the outer bar: wandering in and out, a channel through it every ~40 m
  const at = (o.barAt ?? BAR.at) + 1.3 * Math.sin(along * 0.14 + seed);
  const gap = smooth((Math.sin(along * 0.16 + seed * 1.7) + 0.9) / 0.45);
  let bar = gap * Math.exp(-(((out - at) / BAR.width) ** 2));
  y += (-(o.barDepth ?? BAR.depth) - y) * bar; // (built up to its crest's depth: the waves plane it off there)
  y -= 0.35 * gap * Math.exp(-(((out - at + 3.8) / 1.5) ** 2)); // (the trough inside it, scoured by the water running along the shore)
  if ((o.bars ?? 1) >= 2) {
    const b2 = Math.exp(-(((out - BAR.inner - 0.5 * Math.sin(along * 0.33 + seed * 2)) / 1.1) ** 2));
    y += BAR.innerHeight * b2;
    bar = Math.max(bar, b2);
  }
  return { y: Math.min(y, -0.06), bar };
}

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
  if (s < 0) {
    if (!(o.bars > 0)) return { y: Math.max(-1.6, -0.1 + 0.2 * s), band: 'sea' };
    const f = seaFloor(-s, along, o);
    return { y: f.y, band: f.bar > 0.45 ? 'bar' : 'sea', bar: f.bar };
  }
  if (s < strand) return { y: -0.1 + (0.32 * s) / strand, band: 'strand' };
  const s1 = s - strand;
  if (s1 < dry) return { y: 0.22 + (0.4 * s1) / dry, band: 'dry' };
  const t = (s1 - dry) / dunes;
  if (o.rows > 0) {
    // shaped by the wind (world/gen/terrain/dunes.js): rows across it, the ground under them easing up to the back
    const d = duneField(s1 - dry, along, o);
    return { y: 0.62 + (back - 0.62) * smooth(t) + d.y, band: t < 1 || d.y > 0.05 ? 'dune' : 'back', dune: d };
  }
  const wave = 0.75 + 0.25 * Math.sin(along * 0.45 + seed) + 0.15 * Math.sin(along * 1.3 + seed * 2.1);
  const at = 0.45 + 0.12 * Math.sin(along * 0.21 + seed * 0.7); // (the crest nearer the sea here, further there)
  const crest = dh * wave * Math.exp(-(((t - at) / 0.22) ** 2));
  return { y: 0.62 + (back - 0.62) * smooth(t) + crest, band: t < 1 ? 'dune' : 'back' };
}

/** How far (m) the bands' colours fade into each other up the beach (beachColor's at), and how far their line wanders along it. */
export const BAND_FADE = { wet: 3.2, dune: 2.4, wander: 1.1 };
/**
 * The colour of a band's sand (n: a little noise). at = { s (m inland of the waterline), along (m),
 * strand, dry, seed } (optional): the wet strand's colour fading into the dry sand's over
 * BAND_FADE.wet up the beach and the dry sand's into the dunes' over BAND_FADE.dune, the lines
 * wandering along the shore (each voxel its band's colour drew a hard straight line down the beach).
 */
/** beachColor's two fades at a spot (at as there): { t (the wet strand into the dry sand), u (into the dunes) }; the land file keeps them (tools/authoring/landFiles.mjs). */
export function bandFades(at) {
  const strand = at.strand ?? BEACH.strand, dry = at.dry ?? BEACH.dry, seed = at.seed ?? 1, a = at.along ?? 0;
  const wig = BAND_FADE.wander * (0.6 * Math.sin(a * 0.37 + seed) + 0.4 * Math.sin(a * 1.13 + seed * 2.3));
  return { t: smooth((at.s - strand + BAND_FADE.wet / 2 + wig) / BAND_FADE.wet), u: smooth((at.s - strand - dry + BAND_FADE.dune / 2 - 0.7 * wig) / BAND_FADE.dune) };
}

export function beachColor(band, n = 0, at = null) {
  if (at && band !== 'bar' && band !== 'sea' && band !== 'back') {
    const strand = at.strand ?? BEACH.strand, dry = at.dry ?? BEACH.dry, seed = at.seed ?? 1, a = at.along ?? 0;
    const wig = BAND_FADE.wander * (0.6 * Math.sin(a * 0.37 + seed) + 0.4 * Math.sin(a * 1.13 + seed * 2.3));
    const wet = beachColor('strand', n), dr = beachColor('dry', n);
    const t = smooth((at.s - strand + BAND_FADE.wet / 2 + wig) / BAND_FADE.wet);
    const c = wet.map((v, k) => v + (dr[k] - v) * t);
    const du = beachColor('dune', n);
    const u = smooth((at.s - strand - dry + BAND_FADE.dune / 2 - 0.7 * wig) / BAND_FADE.dune);
    return c.map((v, k) => v + (du[k] - v) * u);
  }
  if (band === 'bar') return [0.72 + n, 0.65 + n, 0.48 + n * 0.5]; // a bank's crest: washed pale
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

/**
 * The shore's small things, each a list of [x, y, z, size, turn] in the model's frame (x along the
 * shore, the waterline at z = zw, y over the base: the sea at `sea`), over |x| < L:
 *  - marram: the tufts on the dunes (size: a tuft's height, m), by marramCover (world/gen/terrain/dunes.js):
 *    thick on the crests, thinner down the sides, none in the blow-out nor on the paths;
 *  - wrack: seaweed in clumps along the tide line (the top of the wet strand, where the high
 *    water left it), in patches along it, a little along an older, higher line;
 *  - shells: along the tide line too, and scattered thinly down the strand.
 * Each a hash of its cell: the same shore every time.
 */
export function beachShore(L, zw, sea, o = {}) {
  const strand = o.strand ?? BEACH.strand;
  const dry = o.dry ?? BEACH.dry;
  const dunes = o.dunes ?? BEACH.dunes;
  const seed = o.seed ?? 1;
  const out = { marram: [], wrack: [], shells: [] };
  const at = (x, s) => sea + beachGround(s, x, o).y;
  if (o.rows > 0 && (o.marram ?? 0.45) > 0) {
    const g = 0.42;
    for (let i = 0, x = -L; x < L; x += g, i++)
      for (let k = 0, s1 = 0; s1 < dunes + 2.5; s1 += g, k++) {
        const xx = x + hash2(i, k, seed + 31) * g, ss = s1 + hash2(i, k, seed + 37) * g;
        const d = duneField(ss, xx, o);
        // (in clumps: thick here, thin there)
        const clump = 0.55 + 0.45 * Math.sin(xx * 0.9 + seed) * Math.sin(ss * 1.1 + seed * 0.3);
        if (hash2(i, k, seed + 11) >= (o.marram ?? 0.45) * 1.6 * marramCover(d) * clump) continue;
        const s = strand + dry + ss;
        if (s > (o.maxS ?? Infinity) - 0.3 || xx > L - 0.1) continue; // (the model's edges)
        out.marram.push([xx, at(xx, s) - 0.04, zw - s, 0.5 + 0.45 * hash2(i, k, seed + 13) + 0.2 * d.rel, hash2(i, k, seed + 41) * 6.2832]);
      }
  }
  const tide = o.tideLine ?? 1;
  if (tide > 0) {
    const g = 0.3;
    for (let i = 0, x = -L; x < L; x += g, i++) {
      const xx = x + hash2(i, 0, seed + 43) * g;
      // the line the last high water left (wandering: the swash's lobes), and an older one above it
      const line = strand + 0.25 + 0.35 * Math.sin(xx * 0.7 + seed) + 0.2 * Math.sin(xx * 2.3 + seed * 3);
      const patch = smooth((Math.sin(xx * 0.37 + seed * 1.1) + Math.sin(xx * 1.13 + seed) * 0.6 + 0.5) / 0.9);
      if (hash2(i, 1, seed + 47) < 0.5 * tide * (0.15 + 0.85 * patch)) {
        const s = line + (hash2(i, 2, seed + 53) - 0.5) * 0.35;
        out.wrack.push([xx, at(xx, s) + 0.005, zw - s, 0.18 + 0.2 * hash2(i, 3, seed + 59) * (0.5 + patch), hash2(i, 4, seed + 61) * 6.2832]);
      }
      if (hash2(i, 5, seed + 67) < 0.07 * tide) {
        const s = line + 1.4 + hash2(i, 6, seed + 71) * 0.5;
        out.wrack.push([xx, at(xx, s) + 0.005, zw - s, 0.14 + 0.12 * hash2(i, 7, seed + 73), hash2(i, 8, seed + 79) * 6.2832]);
      }
      for (let q = 0; q < 2; q++) {
        if (hash2(i, 9 + q, seed + 83) >= (q ? 0.16 : 0.55) * tide) continue;
        // (most along the line, a few strewn down the strand)
        const s = q ? hash2(i, 12, seed + 89) * strand : line + (hash2(i, 13, seed + 97) - 0.5) * 0.7;
        out.shells.push([xx + hash2(i, 14 + q, seed) * g, at(xx, s) + 0.004, zw - s, 0.035 + 0.05 * hash2(i, 16 + q, seed + 101), hash2(i, 18 + q, seed + 103) * 6.2832]);
      }
    }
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
    rows: { value: 0, min: 0, max: 6, step: 1, label: 'Dunes shaped by the wind: rows of them (0: a low bank, marram as turf)' },
    blowout: { value: true, label: 'A blow-out through the first dune (with rows)' },
    paths: { value: 1, min: 0, max: 4, step: 1, label: 'Paths through the dunes (with rows)' },
    bars: { value: 0, min: 0, max: 2, step: 1, label: 'Sand banks under the shallows (1: a bar offshore; 2: and a ridge close in)' },
    tideLine: { value: 1, min: 0, max: 3, step: 0.25, label: 'Shells and wrack along the tide line (how much)' },
  },
  build(p, { h }) {
    const prims = [];
    const step = h;
    const L = p.length / 2;
    const D = p.depth / 2;
    const sea = p.seaLevel;
    const zw = D - p.offshore; // the waterline
    const o = { ...p, back: BEACH.back, yaw: 0 };
    if (p.rows > 0) {
      // (the blow-out left of the middle, the paths spread along the shore, clear of it)
      o.blowout = p.blowout ? { along: -L * 0.42, width: Math.min(5, Math.max(3, L * 0.22)), row: 0 } : null;
      o.paths = Array.from({ length: Math.round(p.paths) }, (_, k) => ({ along: L * (-0.05 + (0.9 * (k + 0.5)) / Math.max(1, Math.round(p.paths))), width: 1.4 }));
    } else o.paths = null;
    // (with the dunes shaped by the wind the marram is drawn tuft by tuft: beachShore, render/shore.js)
    const od = p.rows > 0 ? { ...o, marram: 0 } : o;
    const at = (x, z) => beachGround(zw - z, x, o);
    for (let x = -L, i = 0; x < L - 1e-6; x += step, i++)
      for (let z = -D, k = 0; z < D - 1e-6; z += step, k++) {
        const cx = x + step / 2, cz = z + step / 2;
        const g = at(cx, cz);
        const y = Math.max(h, sea + Math.max(g.y, -sea + h));
        const nb = Math.min(...[[cx - step, cz], [cx + step, cz], [cx, cz - step], [cx, cz + step]].map(([a, b]) => sea + at(a, b).y));
        const bottom = Math.max(0, Math.min(y - Math.max(2.2 * h, 0.6), nb - h));
        const n = (hash2(i, k, p.seed) - 0.5) * 0.05;
        prims.push({ shape: 'box', min: [x, bottom, z], max: [x + step, y, z + step], material: 'beachSand', anchored: true, color: beachColor(g.band, n, { s: zw - cz, along: cx, strand: p.strand, dry: p.dry, seed: p.seed }), variation: 0.05 });
        prims.push(...beachDressing(i, k, zw - cz, cx, x, z, y, step, od));
      }
    // (the banks are the sea's real floor: the shelf the sea makes up starts beyond them, render/ocean.js)
    return { prims, shore: beachShore(L, zw, sea, { ...o, maxS: zw + D }), ...(p.sea ? { sea: { level: sea, box: [0, 0, 0, 0], ...(p.bars > 0 ? { shelfFrom: BAR.at + 5 } : {}) } } : {}) };
  },
};
