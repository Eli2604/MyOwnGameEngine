/**
 * The wreck coast (the intro movie's last place, src/intro/): the south shore of a small rocky
 * islet out at sea, and a reef off it that a ship running before a southerly gale is driven onto.
 * Its frame: x along the shore, z out to sea (+z: south, the open sea), y up from its base.
 *
 *  - the land along the north edge: a sand beach (wet strand, dry sand), grass and soil behind it
 *    rising to a low hill, and on the west end a headland of bare rock, its seaward face a cliff;
 *  - the reef: a row of rock stacks across the bay's mouth (`reefX`, `reefZ`), sheer-sided, and
 *    between and round them a ledge of rock `ledge` m under the still sea (a frigate draws ~5.4 m:
 *    her keel strikes it, src/ai/commanders/naval.js stepGrounding);
 *  - inside the reef a sandy lagoon a few metres deep, outside it the bed falling to `deep` m.
 *
 * wreckCoastAt(p, x, z) → { bed, top, kind } (kind: sand, soil, rock) for the tests and the movie.
 */
const hash2 = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x, z, s) {
  const i = Math.floor(x), k = Math.floor(z);
  const fx = x - i, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(i, k, s), b = hash2(i + 1, k, s), c = hash2(i, k + 1, s), d = hash2(i + 1, k + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The reef's stacks in its frame: [x, z, radius, height over the sea] (from the reef's centre). */
export function reefStacks(p) {
  const s = p.reefSpan / 2;
  return [
    [p.reefX - s, p.reefZ + 3, 5.5, p.stackHeight * 0.85],
    [p.reefX - s * 0.42, p.reefZ - 2, 3.2, p.stackHeight * 0.5],
    [p.reefX + s * 0.38, p.reefZ + 1, 4.2, p.stackHeight * 0.7],
    [p.reefX + s, p.reefZ - 3, 6, p.stackHeight],
  ];
}

/** How far (m) a point lies out from the islet's waterline (negative: on the land). */
export function shoreOffset(p, x, z) {
  const ax = p.width * 0.46, az = p.land + 12;
  const zc = -p.depth / 2 - 12;
  const wob = 2.2 * (vnoise(x / 11, 0.7, p.seed + 3) - 0.5);
  const e = Math.hypot(x / ax, (z - zc) / az);
  return (e - 1) * az + wob;
}

/** The ground at (x, z) in its frame: { bed, top, kind }. */
export function wreckCoastAt(p, x, z) {
  const sea = p.seaLevel;
  // (the islet's coast: an ellipse whose middle lies beyond the north edge, so its shore curves
  // round to the sea at the place's east and west ends; s: metres out from it, + at sea)
  const s = shoreOffset(p, x, z);
  let bed, kind;
  if (s < 0) {
    // the land: the beach up from the waterline, then grass rising to the hill behind it
    const up = -s;
    // (the strand up from the waterline, a berm of dry sand above the wash, then the grass rising inland)
    bed = sea + Math.min(2.4, up * 0.24) + Math.max(0, up - 12) * 0.32 + 1.2 * vnoise(x / 9, z / 9, p.seed) * sstep((up - 10) / 8);
    kind = up < 11 ? 'sand' : 'soil';
  } else {
    // the sea bed: the lagoon's sand inside the reef, falling away outside it
    const lagoon = sea - 0.3 - Math.min(p.lagoon, s * 0.35);
    const outside = sea - p.lagoon - (p.deep - p.lagoon) * sstep((z - p.reefZ - p.ledgeWidth / 2 + 1) / 5);
    bed = (z < p.reefZ ? lagoon : Math.min(lagoon, outside)) - 0.5 * vnoise(x / 5, z / 5, p.seed + 2);
    kind = 'sand';
  }
  let top = bed;
  // the headland: bare rock on the west end, its face a cliff to the sea
  const hx = x - p.headX, hz = z - p.headZ;
  const hr = Math.hypot(hx / p.headR, hz / (p.headR * 0.8));
  if (hr < 1.3) {
    // (crags and gullies, broken ledges, boulders at its foot in the wash)
    const rough = 2.2 * (vnoise(x / 2.5, z / 2.5, p.seed + 9) - 0.5) + 1.2 * (vnoise(x / 1.1, z / 1.1, p.seed + 19) - 0.5) + 2.4 * (vnoise(x / 6, z / 6, p.seed + 29) - 0.5);
    const t = hr < 1.12 ? sea + p.headHeight * sstep((1.12 - hr) / 0.4) * (1 - 0.25 * hr) + rough : sea - 0.4 - 5 * (hr - 1.12) + 1.6 * vnoise(x / 1.6, z / 1.6, p.seed + 39);
    if (t > top) {
      top = t;
      kind = 'rock';
    }
  }
  // the reef: its stacks, sheer, and the ledge of rock round and between them
  for (const [sx, sz, R0, H] of reefStacks(p)) {
    const dx = x - sx, dz = z - sz;
    const a = Math.atan2(dz, dx);
    // (an irregular footprint, its sides falling steeply but not sheer, a crown of crags off its middle, broken
    // rock and boulders round its foot in the wash: a sea stack, not a column)
    const R = R0 * (1 + 0.55 * (vnoise(Math.cos(a) * 1.7 + sx, Math.sin(a) * 1.7 + sz, p.seed + 5) - 0.5) + 0.25 * (vnoise(Math.cos(a) * 4 + sz, Math.sin(a) * 4 + sx, p.seed + 15) - 0.5));
    const lean = 0.35 * R0;
    const r = Math.hypot(dx - lean * Math.cos(sx), dz - lean * Math.sin(sx));
    const u = r / R;
    if (u < 1.45) {
      const crag = 1.6 * (vnoise(x / 1.6, z / 1.6, p.seed + 7) - 0.5) + 0.9 * (vnoise(x / 0.8, z / 0.8, p.seed + 17) - 0.5);
      let t;
      if (u < 1) t = sea + H * (1 - sstep((u - 0.25) / 0.75) ** 1.4) * (0.82 + 0.36 * vnoise(x / 4, z / 4, p.seed + 27)) + crag * (0.6 + u);
      else t = sea - 0.3 - 4 * (u - 1) + 1.4 * vnoise(x / 1.3, z / 1.3, p.seed + 37);
      if (t > top) (top = t), (kind = 'rock');
    }
  }
  // the ledge: a band along the reef's line, its top `ledge` m under the sea, ragged
  const across = z - p.reefZ - 2.5 * Math.sin((x - p.reefX) / 9);
  const along = Math.abs(x - p.reefX);
  if (Math.abs(across) < p.ledgeWidth / 2 && along < p.reefSpan / 2 + 6) {
    const edge = sstep((p.ledgeWidth / 2 - Math.abs(across)) / 3) * sstep((p.reefSpan / 2 + 6 - along) / 6);
    const t = sea - p.ledge - 1.2 * (1 - edge) + 0.7 * (vnoise(x / 2, z / 2, p.seed + 11) - 0.5);
    if (t > top) (top = t), (kind = 'rock');
  }
  return { bed, top, kind };
}

/** Where a ship coming in from the open sea strikes the reef (its frame): the ledge's middle. */
export function reefStrike(p) {
  return [p.reefX, p.reefZ];
}

export const WRECK_COAST = {
  width: { value: 120, min: 40, max: 300, step: 1, label: 'Length along the shore, X (m)' },
  depth: { value: 100, min: 40, max: 300, step: 1, label: 'From the land to the sea, Z (m)' },
  seaLevel: { value: 10, min: 2, max: 30, step: 0.1, label: 'Sea level (m over its base)' },
  land: { value: 30, min: 6, max: 120, step: 1, label: 'Land (m from the north edge to the waterline)' },
  lagoon: { value: 3, min: 0.5, max: 10, step: 0.5, label: 'The lagoon inside the reef: its depth (m)' },
  deep: { value: 9.5, min: 2, max: 30, step: 0.5, label: 'Deep water outside the reef (m)' },
  reefX: { value: 8, min: -150, max: 150, step: 0.5, label: 'Reef: x of its middle' },
  reefZ: { value: 18, min: -150, max: 150, step: 0.5, label: 'Reef: z of its line' },
  reefSpan: { value: 56, min: 10, max: 200, step: 1, label: 'Reef: its length (m)' },
  ledge: { value: 1.4, min: 0, max: 8, step: 0.1, label: 'Reef: its ledge under the sea (m)' },
  ledgeWidth: { value: 12, min: 2, max: 40, step: 0.5, label: 'Reef: the ledge’s width (m)' },
  headX: { value: -46, min: -150, max: 150, step: 0.5, label: 'Headland: x' },
  headZ: { value: -24, min: -150, max: 150, step: 0.5, label: 'Headland: z' },
  headR: { value: 16, min: 2, max: 60, step: 0.5, label: 'Headland: radius (m)' },
  headHeight: { value: 14, min: 1, max: 40, step: 0.5, label: 'Headland: height over the sea (m)' },
  shell: { value: 0, min: 0, max: 10, step: 0.5, label: 'Ground only this deep under its surface (m; 0: solid to the base)' },
  stackHeight: { value: 13, min: 1, max: 40, step: 0.5, label: 'Reef: its tallest stack over the sea (m)' },
  seed: { value: 6, min: 1, max: 999, step: 1, label: 'Random seed' },
};

export const wreckCoast = {
  label: 'Wreck coast (an islet’s shore, a beach, a headland, a reef of rock stacks; the sea to its +Z)',
  about: 'Where the intro movie’s frigate is driven onto the rocks (src/intro/)',
  params: WRECK_COAST,
  build(p, { h }) {
    const cell = h;
    // (shell: only that much of the ground under its surface is voxels, the rest of each column empty: a cheap
    // place, its heat and air sleep; the sea bed is still where a keel or an anchor meets it)
    const shell = p.shell > 0 ? Math.max(h * 2, p.shell) : 0;
    const nx = Math.round(p.width / cell), nz = Math.round(p.depth / cell);
    const x0 = -p.width / 2, z0 = -p.depth / 2;
    const N = nx * nz;
    const mk = () => ({ lo: new Float32Array(N), hi: new Float32Array(N) });
    const L = { sand: mk(), wet: mk(), soil: mk(), grass: mk(), rock: mk() };
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = i + nx * k;
        const x = x0 + (i + 0.5) * cell, z = z0 + (k + 0.5) * cell;
        const g = wreckCoastAt(p, x, z);
        const bed = Math.max(h, Math.round(g.bed / h) * h);
        const top = Math.max(bed, Math.round(g.top / h) * h);
        if (g.kind === 'soil') {
          L.soil.hi[c] = bed - h;
          if (shell) L.soil.lo[c] = Math.max(0, bed - h - shell);
          L.grass.lo[c] = bed - h;
          L.grass.hi[c] = bed;
        } else if (shoreOffset(p, x, z) > -3.5 && bed < p.seaLevel + 0.9) {
          // (the wet strand and the sea bed: darker sand)
          L.wet.hi[c] = bed;
          if (shell) L.wet.lo[c] = Math.max(0, bed - shell);
        } else {
          L.sand.hi[c] = bed;
          if (shell) L.sand.lo[c] = Math.max(0, bed - shell);
        }
        if (top > bed) {
          // (rock solid to the base: a crag's sides show no gaps between its columns)
          L.rock.lo[c] = Math.min(bed - h, top - h, shell ? Math.max(0, bed - shell) : bed - h);
          if (shell) L.rock.lo[c] = 0;
          L.rock.hi[c] = top;
          if (L.sand.hi[c] > 0) L.sand.hi[c] = Math.min(L.sand.hi[c], bed - h);
          if (L.wet.hi[c] > 0) L.wet.hi[c] = Math.min(L.wet.hi[c], bed - h);
        }
      }
    const col = (o, material, color, extra = {}) => ({ shape: 'columns', x0, z0, cell, nx, nz, lo: o.lo, hi: o.hi, material, color, variation: 0.06, anchored: true, ...extra });
    const prims = [
      col(L.sand, 'beachSand', [0.78, 0.71, 0.54]),
      col(L.wet, 'beachSand', [0.55, 0.49, 0.38]),
      col(L.soil, 'soil', [0.3, 0.24, 0.16]),
      col(L.grass, 'grass', [0.34, 0.42, 0.2], { moisture: 0.4 }),
      col(L.rock, 'hillRock', [0.33, 0.31, 0.29], { variation: 0.14 }),
    ];
    return { prims, sea: { level: p.seaLevel, box: [0, 0, 0, 0] } };
  },
};

export default wreckCoast;
