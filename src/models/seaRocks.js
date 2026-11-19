/**
 * A stretch of rocky coast for the waves to break on (sim/waveSpray.js): the land along its north
 * (−z) edge and a beach, the bed falling away to deep water in the south, and standing in the sea
 * a rock pillar (a sea stack, its sides vertical), a breakwater (a concrete wall, its seaward face
 * vertical) and a low causeway of rubble from the beach out to the pillar, its top a little over
 * the still level (a storm's waves run over it). Its frame: x along the shore, z out to sea, y up
 * from its base.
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

/** The ground and what stands on it at (x, z) in its frame: { bed, top, kind } (kind: sand, soil, rock, wall, causeway). */
export function seaRocksAt(p, x, z) {
  const D = p.depth / 2;
  const sea = p.seaLevel;
  const shore = -D + p.land;
  const s = z - shore;
  let bed;
  if (s < 0) bed = sea + Math.min(2.5, -s * 0.18) + 0.5 * vnoise(x / 6, z / 6, p.seed) * Math.min(1, -s / 5);
  else bed = sea - 0.2 - (p.deep - 0.2) * sstep(s / p.slope) - 0.4 * vnoise(x / 5, z / 5, p.seed + 2);
  let top = bed, kind = s < -6 ? 'soil' : 'sand';
  // the pillar: a rough round stack, its sides sheer, its top a little domed
  const dx = x - p.pillarX, dz = z - p.pillarZ;
  const ang = Math.atan2(dz, dx);
  const R = p.pillarRadius * (1 + 0.12 * (vnoise(ang * 2.2 + 10, 0.3, p.seed + 5) - 0.5) * 2);
  const r = Math.hypot(dx, dz);
  if (r < R) {
    top = Math.max(top, sea + p.pillarHeight * (1 - 0.18 * (r / R) ** 2) + 0.6 * vnoise(x / 1.5, z / 1.5, p.seed + 7));
    kind = 'rock';
  }
  // the breakwater: a wall along x, its faces vertical
  if (p.wallLength > 0 && Math.abs(x - p.wallX) < p.wallLength / 2 && Math.abs(z - p.wallZ) < p.wallThick / 2) {
    top = Math.max(top, sea + p.wallCrest);
    kind = 'wall';
  }
  // the causeway: from the beach out to the pillar, a flat top 3 m wide, its sides of rubble (1:1)
  if (p.causeway && z > shore - 3 && z < p.pillarZ) {
    const off = Math.abs(x - p.pillarX);
    const crest = sea + p.causewayHeight;
    const y = off < 1.5 ? crest : crest - (off - 1.5);
    if (y > top) {
      top = y;
      kind = off < 1.5 ? 'causeway' : 'rock';
    }
  }
  return { bed, top, kind };
}

export const seaRocks = {
  label: 'Rocky coast for breaking waves (a sea stack, a breakwater, a low causeway; the sea to its +Z)',
  about: 'The waves break on what stands in the sea and throw spray (sim/waveSpray.js): try it in a storm',
  params: {
    width: { value: 100, min: 20, max: 300, step: 1, label: 'Length along the shore, X (m)' },
    depth: { value: 80, min: 20, max: 300, step: 1, label: 'From the land to the sea, Z (m)' },
    seaLevel: { value: 9, min: 2, max: 30, step: 0.1, label: 'Sea level (m over its base)' },
    land: { value: 12, min: 4, max: 100, step: 1, label: 'Land and beach (m from the north edge to the waterline)' },
    deep: { value: 7, min: 1, max: 28, step: 0.5, label: 'Deep water (m)' },
    slope: { value: 30, min: 2, max: 120, step: 1, label: 'The bed falling away (m)' },
    pillarX: { value: -18, min: -150, max: 150, step: 0.5, label: 'Pillar: x' },
    pillarZ: { value: 14, min: -150, max: 150, step: 0.5, label: 'Pillar: z' },
    pillarRadius: { value: 4, min: 0.5, max: 20, step: 0.1, label: 'Pillar: radius (m)' },
    pillarHeight: { value: 13, min: 1, max: 60, step: 0.5, label: 'Pillar: height over the sea (m)' },
    wallX: { value: 20, min: -150, max: 150, step: 0.5, label: 'Breakwater: x' },
    wallZ: { value: 18, min: -150, max: 150, step: 0.5, label: 'Breakwater: z' },
    wallLength: { value: 30, min: 0, max: 300, step: 1, label: 'Breakwater: length (0: none)' },
    wallThick: { value: 3, min: 0.5, max: 20, step: 0.5, label: 'Breakwater: thickness (m)' },
    wallCrest: { value: 3.5, min: 0, max: 20, step: 0.1, label: 'Breakwater: crest over the sea (m)' },
    causeway: { value: true, label: 'A causeway from the beach to the pillar' },
    causewayHeight: { value: 0.6, min: 0, max: 5, step: 0.1, label: 'Causeway: its top over the sea (m)' },
    seed: { value: 4, min: 1, max: 999, step: 1, label: 'Random seed' },
  },
  build(p, { h }) {
    const cell = h;
    const nx = Math.round(p.width / cell), nz = Math.round(p.depth / cell);
    const x0 = -p.width / 2, z0 = -p.depth / 2;
    const N = nx * nz;
    const mk = () => ({ lo: new Float32Array(N), hi: new Float32Array(N) });
    const L = { sand: mk(), soil: mk(), grass: mk(), rock: mk(), wall: mk(), causeway: mk() };
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = i + nx * k;
        const g = seaRocksAt(p, x0 + (i + 0.5) * cell, z0 + (k + 0.5) * cell);
        const bed = Math.max(h, Math.round(g.bed / h) * h);
        const top = Math.max(bed, Math.round(g.top / h) * h);
        // the bed (sand under the sea and on the beach, soil and grass inland)
        if (g.kind === 'soil') {
          L.soil.hi[c] = bed - h;
          L.grass.lo[c] = bed - h;
          L.grass.hi[c] = bed;
        } else L.sand.hi[c] = bed;
        if (top > bed) {
          const M = g.kind === 'wall' ? L.wall : g.kind === 'causeway' ? L.causeway : L.rock;
          M.lo[c] = bed - h;
          M.hi[c] = top;
          L.sand.hi[c] = Math.min(L.sand.hi[c], bed - h);
        }
      }
    const col = (o, material, color, extra = {}) => ({ shape: 'columns', x0, z0, cell, nx, nz, lo: o.lo, hi: o.hi, material, color, variation: 0.06, anchored: true, ...extra });
    const prims = [
      col(L.sand, 'beachSand', [0.76, 0.69, 0.52]),
      col(L.soil, 'soil', [0.3, 0.24, 0.16]),
      col(L.grass, 'grass', [0.32, 0.42, 0.2], { moisture: 0.4 }),
      col(L.rock, 'hillRock', [0.36, 0.34, 0.31], { variation: 0.12 }),
      col(L.wall, 'concrete', [0.6, 0.6, 0.58]),
      col(L.causeway, 'stone', [0.5, 0.48, 0.44]),
    ];
    return { prims, sea: { level: p.seaLevel, box: [0, 0, 0, 0] } };
  },
};

export default seaRocks;
