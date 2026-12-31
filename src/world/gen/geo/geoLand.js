/**
 * The land of an island group (FEAT-474, WP-GEOISLANDS): the focus areas (full detail round the towns and harbours) and
 * the far places (the rest of the region at its coarse step) on one lattice, side by side and never overlapping; each
 * place's heights (the real ones, the sea bed held to the terrain's base) with the procedural detail on top in the focus
 * areas (noise, ridges and gullies, cliffs at the coast, outcrops on steep ground, beaches), and its cover (OSM's land
 * cover where it has it, else the biome's rules by height, slope, exposure and distance to the sea), all painted into
 * each place's terrain layer as the Terrain mode's brushes paint it (world/gen/terrain/terrainLayer.js): heights in `h`, surfaces
 * in `s`, vegetation in `v`, so the editor opens and edits it like any painted land. Lakes are the terrain's water
 * areas at their own level. The numbers: src/files/rules/geoIslands.json. Pure: no DOM, no node.
 *
 *   distanceField(G, isSource, value?)  chamfer distance (m) from the source nodes (and the nearest source's value)
 *   pickFocus(feat, far, R)             the focus areas: [{ id, name, kind, at, rank, rect }]
 *   layoutPlaces(bounds, focus, landShare, R)  the lattice: { focusTiles: [rect], farRects: [rect] }
 *   makePlaceLand(rect, kind, src, feat, R, biome)  one place's land: { rect, kind, cell, D (the working layer),
 *                                       grid, h, cls, classes, datum, base, hasSea, areas, stats }; OSM's multipolygons
 *                                       with their holes (WP-ISLANDS3): a lake's islands land, a wood's lake not wood
 *   classifyNode(q, B, R)               a node's cover class by the biome's rules (q: { h, slope, sea, exposure, noise })
 *   coastSide(G, lines, band)           the signed distance to OSM's coastline (+ land side) near it (WP-ISLANDS2)
 *   followCoast(G, h, dry, lines, band, CO)  the heights made to follow that coastline, finer than the heights' step
 *   boundDepth(d, S)                    a sea depth bounded softly (geoIslands.json seaBed)
 *   seaBedField(far, landDist, rects, corner, R)  the region's sea bed, deeper than the voxels' base, as the scene's
 *                                       archipelago field (drawn round the place you are in)
 */
import { gridOver, sampleGrid, slopeAt, fbm, ridged, valueNoise, fillPolygon, polygonArea, nodeXZ, simplify, r2 } from './geoFrame.js';
import { surfaceId, vegId, encodeRle } from '../terrain/terrainLayer.js';

/**
 * Chamfer distance (m) on a grid from every node where isSource(c): two passes (3-4 weights). With value: the source's
 * value carried to each node (the nearest source's). → { d: Float32Array, v: Float32Array | null }.
 */
export function distanceField(G, isSource, value = null) {
  const { nx, nz } = G;
  const N = nx * nz;
  const d = new Float32Array(N).fill(Infinity);
  const v = value ? new Float32Array(N).fill(NaN) : null;
  for (let c = 0; c < N; c++) if (isSource(c)) (d[c] = 0), v && (v[c] = value(c));
  const a = G.cell, b = G.cell * Math.SQRT2;
  const relax = (c, o, w) => {
    if (d[o] + w < d[c]) (d[c] = d[o] + w), v && (v[c] = v[o]);
  };
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const c = i + nx * k;
      if (i > 0) relax(c, c - 1, a);
      if (k > 0) {
        relax(c, c - nx, a);
        if (i > 0) relax(c, c - nx - 1, b);
        if (i < nx - 1) relax(c, c - nx + 1, b);
      }
    }
  for (let k = nz - 1; k >= 0; k--)
    for (let i = nx - 1; i >= 0; i--) {
      const c = i + nx * k;
      if (i < nx - 1) relax(c, c + 1, a);
      if (k < nz - 1) {
        relax(c, c + nx, a);
        if (i < nx - 1) relax(c, c + nx + 1, b);
        if (i > 0) relax(c, c + nx - 1, b);
      }
    }
  return { d, v };
}

/**
 * The focus areas: round each settled place (OSM place: city, town, village, hamlet) and harbour on or by land, ranked
 * (the rules' rank; a harbour adds to a place within merge m), merged when within merge m, the best max kept.
 * far: the far grid (its heights: a place out at sea is left out). → [{ id, name, kind, at, rank, rect }].
 */
export function pickFocus(feat, far, R) {
  const FR = R.focus;
  const cand = [];
  for (const p of feat.places) cand.push({ id: p.id, name: p.name, kind: p.kind, at: p.at, rank: FR.rank[p.kind] ?? 1 });
  for (const h of feat.harbours) cand.push({ id: h.id, name: h.name, kind: 'harbour', at: h.at, rank: FR.rank.harbour ?? 1 });
  // (on the region, near land: within a far cell or two of ground over the sea)
  const nearLand = (at) => {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) if (sampleGrid(far, at[0] + dx * far.cell * 2, at[1] + dz * far.cell * 2) > 0) return true;
    return false;
  };
  const ok = cand.filter((c) => nearLand(c.at));
  ok.sort((a, b) => b.rank - a.rank || String(a.id).localeCompare(String(b.id)));
  const groups = [];
  for (const c of ok) {
    const g = groups.find((G) => Math.hypot(G.at[0] - c.at[0], G.at[1] - c.at[1]) < FR.merge);
    if (g) {
      g.rank += c.rank * 0.5;
      g.members.push(c);
      if (c.kind !== 'harbour' && g.kind === 'harbour') Object.assign(g, { name: c.name, kind: c.kind, at: c.at, id: c.id });
    } else groups.push({ ...c, members: [c] });
  }
  groups.sort((a, b) => b.rank - a.rank || String(a.id).localeCompare(String(b.id)));
  const half = FR.size / 2;
  return groups.slice(0, FR.max).map((g) => ({ id: g.id, name: g.name, kind: g.kind, at: g.at, rank: r2(g.rank), members: g.members.map((m) => m.name), rect: [g.at[0] - half, g.at[1] - half, g.at[0] + half, g.at[1] + half] }));
}

/**
 * The places on one lattice over the region's bounds: the focus tiles (focus.tile m) under the focus areas; the far
 * tiles (a whole number of focus tiles) with land; a focus tile only where keepFocus(rect) (land, a harbour, a pier, a ferry's end) (landShare(rect) ≥ far.minLandShare), each less the focus tiles in it
 * cut into rectangles (rows of free cells joined, greedily). → { origin, focusTiles: [rect], farRects: [rect], farTile }.
 */
export function layoutPlaces(bounds, focus, landShare, R, keepFocus = () => true) {
  const t = R.focus.tile;
  const per = Math.max(1, Math.round(R.far.tile / t));
  const T = t * per;
  const [bx0, bz0, bx1, bz1] = bounds;
  const key = (i, k) => `${i},${k}`;
  const focusSet = new Set();
  for (const f of focus) {
    const [x0, z0, x1, z1] = f.rect;
    for (let k = Math.floor((z0 - bz0) / t); k < Math.ceil((z1 - bz0) / t); k++)
      for (let i = Math.floor((x0 - bx0) / t); i < Math.ceil((x1 - bx0) / t); i++) {
        // (a tile of open sea with nothing on it is left to the far places)
        const r = [bx0 + i * t, bz0 + k * t, bx0 + (i + 1) * t, bz0 + (k + 1) * t];
        if (keepFocus(r)) focusSet.add(key(i, k));
      }
  }
  const cellRect = (i, k, w = 1, d = 1) => [bx0 + i * t, bz0 + k * t, bx0 + (i + w) * t, bz0 + (k + d) * t].map(r2);
  const focusTiles = [...focusSet].map((s) => s.split(',').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([i, k]) => cellRect(i, k));
  const farRects = [];
  const FX = Math.ceil((bx1 - bx0) / T), FZ = Math.ceil((bz1 - bz0) / T);
  for (let K = 0; K < FZ; K++)
    for (let I = 0; I < FX; I++) {
      const rect = [bx0 + I * T, bz0 + K * T, bx0 + (I + 1) * T, bz0 + (K + 1) * T];
      if (landShare(rect) < R.far.minLandShare) continue;
      const used = new Uint8Array(per * per);
      for (let k = 0; k < per; k++) for (let i = 0; i < per; i++) if (focusSet.has(key(I * per + i, K * per + k))) used[i + per * k] = 1;
      for (let k = 0; k < per; k++)
        for (let i = 0; i < per; i++) {
          if (used[i + per * k]) continue;
          let w = 1;
          while (i + w < per && !used[i + w + per * k]) w++;
          let d = 1;
          while (k + d < per) {
            let free = true;
            for (let ii = i; ii < i + w && free; ii++) if (used[ii + per * (k + d)]) free = false;
            if (!free) break;
            d++;
          }
          for (let kk = k; kk < k + d; kk++) for (let ii = i; ii < i + w; ii++) used[ii + per * kk] = 1;
          const r = cellRect(I * per + i, K * per + k, w, d);
          // (cut to the region's bounds, on whole far cells)
          const fc = R.far.cell;
          r[2] = Math.min(r[2], r2(bx0 + Math.ceil((bx1 - bx0) / fc) * fc));
          r[3] = Math.min(r[3], r2(bz0 + Math.ceil((bz1 - bz0) / fc) * fc));
          if (r[2] - r[0] >= fc && r[3] - r[1] >= fc && landShare(r) >= R.far.minLandShare) farRects.push(r);
        }
    }
  return { origin: [bx0, bz0], focusTiles, farRects, farTile: T };
}

/** A node's cover class by the biome's rules: the first that holds, else its default. q: { h, slope, sea, exposure, noise }. */
export function classifyNode(q, B) {
  const ok = (v, lo, hi) => (lo == null || v >= lo) && (hi == null || v <= hi);
  for (const r of B.rules)
    if (ok(q.h, r.hMin, r.hMax) && ok(q.slope, r.slopeMin, r.slopeMax) && ok(q.sea, r.seaMin, r.seaMax) && ok(q.exposure, r.exposureMin, r.exposureMax) && (r.noiseMin == null || q.noise >= r.noiseMin)) return r.class;
  return B.default;
}
/** The sea bed's class by depth and distance to land. */
export function seaClass(depth, landDist, B) {
  for (const r of B.sea) if ((r.depthMin == null || depth >= r.depthMin) && (r.depthMax == null || depth <= r.depthMax) && (r.seaMax == null || landDist <= r.seaMax)) return r.class;
  return B.sea.at(-1).class;
}

/**
 * One place's land. rect: [x0, z0, x1, z1] in the region's frame; kind 'focus' (detail, cell focusCell, padded so the
 * coast's bands see past its edge) or 'far' (cell far.cell); src: { height(x, z) (the real height, m: the focus
 * tiles' or the far grid's), far (the far grid), farSea, farLand (its distance fields) }; feat: the OSM features;
 * biome: the biome's key. → the place's land (its working layer D, the grid of its final heights h and classes cls).
 */
export function makePlaceLand(rect, kind, src, feat, R, biome) {
  const B = R.biomes[biome];
  const focus = kind === 'focus';
  const cell = focus ? R.grid.focusCell : R.far.cell;
  const DT = R.detail;
  const pad = focus ? Math.ceil(Math.max(DT.beaches.band, DT.cliffs.band * 2) / cell) + 1 : 0;
  // (the grid's nodes on the layer's cell centres, padded)
  const G = gridOver([rect[0] + cell / 2 - pad * cell, rect[1] + cell / 2 - pad * cell, rect[2] - cell / 2 + pad * cell, rect[3] - cell / 2 + pad * cell], cell);
  const N = G.nx * G.nz;
  const h0 = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    const [x, z] = nodeXZ(G, c);
    const v = src.height(x, z);
    h0[c] = Number.isFinite(v) ? v : -R.sea.maxDepth;
  }
  // (OSM's land cover, the buildings and lakes: rasterised)
  const classes = Object.keys(B.classes);
  const ci = (name) => Math.max(0, classes.indexOf(name in B.classes ? name : B.default));
  const osmCls = new Int16Array(N).fill(-1);
  const gx1 = G.x0 + G.nx * cell, gz1 = G.z0 + G.nz * cell;
  const inBox = (poly) => {
    const b = boxOf(poly);
    return b[2] >= G.x0 && b[0] <= gx1 && b[3] >= G.z0 && b[1] <= gz1;
  };
  // (big ones first, small over them: a wood's clearing painted after the wood)
  const cov = feat.cover.filter((f) => f.poly && inBox(f.poly)).map((f) => ({ f, a: polygonArea(f.poly).area })).sort((p, q) => q.a - p.a);
  // (a multipolygon's holes left out, WP-ISLANDS3: a lake in a wood is not wood, nor dry)
  for (const { f } of cov) fillPolygon(G, f.poly, (c) => (osmCls[c] = ci(f.cls)), f.holes);
  const dry = new Uint8Array(N);
  if (focus) for (const b of feat.buildings) if (inBox(b.poly)) fillPolygon(G, b.poly, (c) => ((dry[c] = 1), osmCls[c] < 0 && (osmCls[c] = ci('town'))), b.holes);
  for (const { f } of cov) if (f.cls !== 'reef' && f.cls !== 'beach') fillPolygon(G, f.poly, (c) => (dry[c] = 1), f.holes);
  for (let c = 0; c < N; c++) if (dry[c] && h0[c] < R.sea.minLand) h0[c] = R.sea.minLand;
  // (the coast from OSM's coastline, finer than the heights: WP-ISLANDS2)
  const coastFixed = followCoast(G, h0, dry, feat.coast, focus ? R.coast.band : Math.max(R.coast.band, cell * R.coast.farCells), R.coast);
  // (the distances to the sea and to land; a focus tile's from its padded grid, else the far grid's)
  const local = distanceField(G, (c) => h0[c] <= 0);
  const localLand = distanceField(G, (c) => h0[c] > 0, (c) => h0[c]);
  const seaDist = new Float32Array(N), landDist = new Float32Array(N), landH = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    const [x, z] = nodeXZ(G, c);
    const fs = sampleGrid(src.far, x, z, src.farSea), fl = sampleGrid(src.far, x, z, src.farLand);
    seaDist[c] = Math.min(local.d[c], Number.isFinite(fs) ? Math.max(0, fs - (focus ? src.far.cell : 0)) : Infinity);
    landDist[c] = Math.min(localLand.d[c], Number.isFinite(fl) ? Math.max(0, fl - (focus ? src.far.cell : 0)) : Infinity);
    landH[c] = Number.isFinite(localLand.v[c]) ? localLand.v[c] : 0;
  }
  // (the procedural detail: focus areas only)
  const h = h0.slice();
  const rock = new Uint8Array(N);
  const beachCls = ci('beach');
  const counts = { cliffs: 0, beaches: 0, outcrops: 0, ridged: 0 };
  if (focus) {
    for (let c = 0; c < N; c++) {
      const [x, z] = nodeXZ(G, c);
      const s = slopeAt(G, c, h0);
      if (h0[c] > 0) {
        const lim = Math.min(DT.maxAbs, Math.max(0.3, DT.maxShare * Math.min(h0[c], DT.relief)));
        let d = fbm(x, z, DT.noise.scale, DT.noise.octaves, DT.noise.gain, DT.seed) * DT.noise.amp * Math.min(1, 0.25 + h0[c] / DT.relief);
        if (s.slope > DT.ridges.ridgeSlope) {
          d += (ridged(x, z, DT.ridges.scale, 3, DT.seed + 1) - 0.5) * DT.ridges.amp * Math.min(1, s.slope / (DT.ridges.ridgeSlope * 3));
          counts.ridged++;
        }
        if (s.slope > DT.outcrops.rockSlope) {
          d += valueNoise(x / DT.outcrops.scale, z / DT.outcrops.scale, DT.seed + 2) * DT.outcrops.amp;
          rock[c] = 1;
          counts.outcrops++;
        }
        d = Math.max(-lim, Math.min(lim, d));
        // (beaches: low, gentle ground by the sea (or OSM's): smoothed down to the water, no noise)
        const isBeach = osmCls[c] === beachCls || (seaDist[c] < DT.beaches.band && h0[c] < DT.beaches.max && s.slope < DT.beaches.slope && valueNoise(x / DT.beaches.patch, z / DT.beaches.patch, DT.seed + 3) > DT.beaches.noise);
        if (isBeach && seaDist[c] < DT.beaches.band) {
          h[c] = Math.max(0.15, Math.min(h0[c], (DT.beaches.max * seaDist[c]) / DT.beaches.band));
          if (osmCls[c] < 0) osmCls[c] = beachCls;
          counts.beaches++;
        } else h[c] = Math.max(dry[c] ? R.sea.minLand : 0.05, h0[c] + d);
      } else {
        h[c] = h0[c] + fbm(x, z, DT.noise.scale, 2, 0.5, DT.seed + 5) * 0.3;
        // (cliffs: the sea beside high land cut down to the bed)
        if (landDist[c] < DT.cliffs.band && landH[c] > DT.cliffs.min) {
          h[c] = Math.min(h[c], -R.sea.maxDepth * DT.cliffs.drop);
          counts.cliffs++;
        }
      }
    }
  }
  for (let c = 0; c < N; c++) h[c] = Math.max(-(R.sea.maxDepth), h[c]);
  // (the cover: OSM's, else the rules)
  const cls = new Uint8Array(N);
  const ws = ((B.wind ?? 270) * Math.PI) / 180;
  const wind = [Math.sin(ws), -Math.cos(ws)];
  for (let c = 0; c < N; c++) {
    const [x, z] = nodeXZ(G, c);
    if (h[c] <= 0) {
      const own = osmCls[c] >= 0 && classes[osmCls[c]] === 'reef';
      cls[c] = own ? ci('reef') : ci(seaClass(-h[c], landDist[c], B));
      continue;
    }
    if (osmCls[c] >= 0) {
      cls[c] = osmCls[c];
      continue;
    }
    const s = slopeAt(G, c, h);
    const exposure = (s.nx * wind[0] + s.nz * wind[1]) * Math.min(1, s.slope / 10);
    const noise = valueNoise(x / R.cover.noiseScale, z / R.cover.noiseScale, 11) * 0.7 + valueNoise(x / (R.cover.noiseScale / 4), z / (R.cover.noiseScale / 4), 12) * 0.3;
    cls[c] = rock[c] ? ci('rock') : ci(classifyNode({ h: h[c], slope: s.slope, sea: seaDist[c], exposure, noise }, B));
  }
  // (the place's datum: the sea's level when it has sea, else its lowest ground)
  let minH = Infinity, maxH = -Infinity, land = 0, inner = 0;
  const hist = {};
  const inside = (c) => {
    const i = c % G.nx, k = Math.floor(c / G.nx);
    return i >= pad && k >= pad && i < G.nx - pad && k < G.nz - pad;
  };
  for (let c = 0; c < N; c++) {
    if (!inside(c)) continue;
    inner++;
    minH = Math.min(minH, h[c]);
    maxH = Math.max(maxH, h[c]);
    if (h[c] > 0) land++;
    hist[classes[cls[c]]] = (hist[classes[cls[c]]] ?? 0) + 1;
  }
  const hasSea = minH <= 0;
  const base = focus ? R.focus.base : R.far.base;
  const datum = hasSea ? 0 : Math.floor(minH);
  // (the working layer: world/gen/terrain/terrainLayer.js's form, its cells the inner grid's nodes)
  const w = rect[2] - rect[0], d = rect[3] - rect[1];
  const nx = Math.round(w / cell), nz = Math.round(d / cell);
  const D = { cell, nx, nz, x0: -w / 2, z0: -d / 2, dh: new Float32Array(nx * nz), surf: new Uint8Array(nx * nz), veg: new Uint8Array(nx * nz), ivy: new Uint8Array(nx * nz), surfaces: [], vegs: [], water: 0, rivers: [], routes: [], reefs: [], dunes: [], ivies: [], lavaStreams: [], swarms: [] };
  const sid = classes.map((n) => surfaceId(D, B.classes[n].surface));
  const vid = classes.map((n, j) => (Object.keys(B.classes[n].veg ?? {}).length ? vegId(D, { ...B.classes[n].veg, vegSeed: j + 1 }) : 0));
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const c = i + pad + G.nx * (k + pad), q = i + nx * k;
      D.dh[q] = h[c] - datum;
      D.surf[q] = sid[cls[c]];
      D.veg[q] = vid[cls[c]];
    }
  // (lakes: the terrain's water areas at their own level, the bed a metre under; a multipolygon's islands (its holes,
  // WP-ISLANDS3) kept as land: their ground and cover, the area's metre given back over them)
  const areas = [];
  let isles = 0;
  const layerCell = (c) => {
    const i = (c % G.nx) - pad, k = Math.floor(c / G.nx) - pad;
    return i >= 0 && k >= 0 && i < nx && k < nz ? i + nx * k : -1;
  };
  for (const L of feat.water) {
    if (!inBox(L.poly)) continue;
    const { area, centroid } = polygonArea(L.poly);
    if (area < cell * cell * 4) continue;
    let lvl = Infinity;
    fillPolygon(G, L.poly, (c) => (lvl = Math.min(lvl, h[c])), L.holes);
    if (!Number.isFinite(lvl) || lvl <= 0.2) continue;
    const pts = simplify(L.poly, Math.min(cell / 4, 4)).map(([x, z]) => [r2(x - centroid[0]), r2(z - centroid[1])]);
    if (pts.length < 3) continue;
    // (the area digs a metre under the base, the layer's heights over it: the bed lands depth under the lake's level; the
    // lake's cells left unpainted, so the area's water is what shows there, not the cover's land)
    const depth = DT.lakeDepth;
    fillPolygon(G, L.poly, (c) => {
      const q = layerCell(c);
      if (q >= 0) (D.dh[q] = lvl - datum - depth + 1), (D.surf[q] = 0), (D.veg[q] = 0);
    }, L.holes);
    for (const hole of L.holes ?? []) {
      isles++;
      fillPolygon(G, hole, (c) => {
        const q = layerCell(c);
        if (q >= 0) D.dh[q] = Math.max(D.dh[q], lvl - datum + R.water.isleMin) + 1;
      });
    }
    areas.push({ name: L.name ?? 'Lake', shape: 'polygon', x: r2(centroid[0] - (rect[0] + rect[2]) / 2), z: r2(centroid[1] - (rect[1] + rect[3]) / 2), points: pts, height: -1, mode: 'add', slope: 0.5, profile: 'smooth', surface: 'water', level: r2(lvl - datum - 0.05) });
  }
  const stats = { cells: nx * nz, landShare: r2(land / Math.max(1, inner)), minH: r2(minH), maxH: r2(maxH), classes: hist, ...counts, coast: coastFixed, isles };
  return { rect: rect.map(r2), kind, cell, pad, grid: G, h, cls, classes, D, datum, base, hasSea, areas, stats, biome };
}

const BOXES = new WeakMap();
/** A polygon's bounds [x0, z0, x1, z1] (kept). */
export function boxOf(poly) {
  let b = BOXES.get(poly);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of poly) (b[0] = Math.min(b[0], x)), (b[1] = Math.min(b[1], z)), (b[2] = Math.max(b[2], x)), (b[3] = Math.max(b[3], z));
    BOXES.set(poly, b);
  }
  return b;
}

/** The share of land (height > 0) of the far grid in a rectangle (sampled at its cells). */
export function landShareOf(far, rect) {
  let n = 0, land = 0;
  const step = far.cell;
  for (let z = rect[1] + step / 2; z < rect[3]; z += step)
    for (let x = rect[0] + step / 2; x < rect[2]; x += step) {
      const v = sampleGrid(far, x, z);
      if (Number.isNaN(v)) continue;
      n++;
      if (v > 0) land++;
    }
  return n ? land / n : 0;
}

/**
 * The signed distance (m) from each node of a grid to OSM's coastline within band m of it (WP-ISLANDS2): + on the land
 * side (OSM draws a coastline with the land on its left, as seen on a map with north up), − on the sea's, NaN farther.
 * lines: [{ line: [[x, z], …] }] in the region's frame (x east, z south). Where two pieces are as near (at a corner)
 * the one the node faces more squarely says the side.
 */
export function coastSide(G, lines, band) {
  const N = G.nx * G.nz;
  const out = new Float32Array(N).fill(NaN);
  const best = new Float32Array(N).fill(Infinity);
  const face = new Float32Array(N);
  const { cell, nx, nz, x0, z0 } = G;
  for (const { line } of lines ?? []) {
    if (!line || line.length < 2) continue;
    for (let s = 0; s + 1 < line.length; s++) {
      const [ax, az] = line[s], [bx, bz] = line[s + 1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      if (!(L2 > 0)) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - band - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) + band - x0) / cell));
      const k0 = Math.max(0, Math.ceil((Math.min(az, bz) - band - z0) / cell)), k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz) + band - z0) / cell));
      if (i0 > i1 || k0 > k1) continue;
      const L = Math.sqrt(L2);
      for (let k = k0; k <= k1; k++)
        for (let i = i0; i <= i1; i++) {
          const x = x0 + i * cell, z = z0 + k * cell;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
          const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
          if (d > band) continue;
          // (the land on the left: on a map (east, north) = (x, −z), the cross product's sign)
          const side = (dz * (x - ax) - dx * (z - az)) / L;
          const c = i + nx * k;
          if (d < best[c] - 1e-6 || (d <= best[c] + 1e-6 && Math.abs(side) > Math.abs(face[c]))) {
            best[c] = d;
            face[c] = side;
            out[c] = side >= 0 ? d : -d;
          }
        }
    }
  }
  return out;
}

/**
 * The heights h (on grid G) made to follow OSM's coastline within band m of it (WP-ISLANDS2; rules CO: geoIslands.json
 * coast): land-side nodes under the sea raised, sea-side nodes over it sunk (not where dry: OSM's land, a building).
 * → how many nodes changed.
 */
export function followCoast(G, h, dry, lines, band, CO) {
  if (!lines?.length) return 0;
  const S = coastSide(G, lines, band);
  let n = 0;
  for (let c = 0; c < S.length; c++) {
    const s = S[c];
    if (!Number.isFinite(s)) continue;
    if (s >= 0 && h[c] <= 0) (h[c] = Math.min(CO.landMax, CO.landMin + s * CO.landSlope)), n++;
    else if (s < 0 && h[c] > 0 && !dry?.[c]) (h[c] = -(CO.seaMin - s * CO.seaSlope)), n++;
  }
  return n;
}

/** A depth (m, ≥ 0) bounded softly (S: geoIslands.json seaBed): as it is to S.knee, then easing towards S.maxDepth, never past it. */
export function boundDepth(d, S) {
  if (!(d > S.knee)) return Math.max(0, d || 0);
  const span = S.maxDepth - S.knee;
  return span > 0 ? S.knee + span * Math.tanh((d - S.knee) / span) : S.knee;
}

/**
 * The region's sea bed as the scene's archipelago field (WP-ISLANDS2; world/gen/terrain/archipelago.js): the far grid
 * resampled at seaBed.cell m (coarser to stay within maxCells), heights in decimetres over the sea in the frame of the
 * zones' origins (from corner). The bed slopes off the coast (at most shore + slope × the distance to land) and is
 * bounded (boundDepth); land in a place's box (rects) sinks underPlace m under the sea, land outside every place keeps
 * its height. far: the far grid; landDist: its distance to land (geoBuilt farDistances .land).
 * → { x0, z0, cell, nx, nz, h (run-length text, dm), deepest (m) }.
 */
export function seaBedField(far, landDist, rects, corner, R) {
  const S = R.seaBed;
  const w = (far.nx - 1) * far.cell, d = (far.nz - 1) * far.cell;
  let cell = Math.max(far.cell, S.cell);
  const cells = (w / cell + 1) * (d / cell + 1);
  if (cells > S.maxCells) cell = Math.ceil(Math.sqrt((w * d) / S.maxCells) / 50) * 50;
  const nx = Math.max(2, Math.floor(w / cell) + 1), nz = Math.max(2, Math.floor(d / cell) + 1);
  const dm = new Int32Array(nx * nz);
  const inPlace = (x, z) => rects.some((r) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]);
  let deepest = 0;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = far.x0 + i * cell, z = far.z0 + k * cell;
      let h = sampleGrid(far, x, z);
      if (!Number.isFinite(h)) h = -R.sea.maxDepth;
      if (h > 0) h = inPlace(x, z) ? -S.underPlace : h;
      else {
        const ld = sampleGrid(far, x, z, landDist);
        const cap = Number.isFinite(ld) ? S.shore + ld * S.slope : Infinity;
        h = -boundDepth(Math.min(-h, cap), S);
        deepest = Math.max(deepest, -h);
      }
      dm[i + nx * k] = Math.round(h * 10);
    }
  return { x0: r2(far.x0 - corner[0]), z0: r2(far.z0 - corner[1]), cell, nx, nz, h: encodeRle(dm), deepest: r2(deepest) };
}

/** A place's height at a point in the region's frame (m over the sea; NaN off it). */
export function placeHeight(P, x, z) {
  return sampleGrid(P.grid, x, z, P.h);
}
