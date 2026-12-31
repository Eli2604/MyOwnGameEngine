/**
 * The region's frame and its grids (FEAT-474, WP-GEOISLANDS; scripts/islandsFromPlace.mjs): a place on Earth (a preset,
 * a latitude and longitude with a radius) made bounds; latitude and longitude to metres on a local plane round the
 * region's middle (x east, z south: the engine's); the web map's tiles (slippy tiles: the terrain tiles' z/x/y) and the
 * terrarium encoding of heights; a grid of heights sampled bilinearly; the noise, polygon fill, line simplification and
 * clipping the steps share. Pure: no DOM, no node, no three.js.
 *
 *   placeOf(o, R)                      → { name, title, biome, bbox: [s, w, n, e], lat0, lon0, preset }
 *   makeFrame(bbox, R)                 → { lat0, lon0, toXZ(lat, lon), toLatLon(x, z), bounds: [x0, z0, x1, z1] }
 *   tileRange(bbox, z)                 the tiles over the bounds at zoom z: { z, x0, x1, y0, y1, count }
 *   terrariumHeight(r, g, b)           the terrarium tile's height (m)
 *   makeGrid(x0, z0, cell, nx, nz)     a grid of heights (Float32Array h, NaN unknown)
 *   sampleGrid(G, x, z)                bilinear (NaN off the grid)
 *   fbm, ridged, valueNoise            noise in 0..1 (seeded, by world position)
 *   fillPolygon(G, poly, cb)           every node inside a polygon ([x, z] in metres) → cb(index)
 *   simplify(line, tol)                Douglas–Peucker
 *   clipLine(line, rect)               a polyline cut to a rectangle: its pieces inside
 */

const DEG = Math.PI / 180;

/** The place asked for: a preset's, a latitude/longitude with a radius (km), or a resolved name's (o.found). */
export function placeOf(o = {}, R) {
  const L = R.limits;
  if (o.lat != null || o.lon != null) {
    if (!Number.isFinite(o.lat) || !Number.isFinite(o.lon)) throw new Error('--lat and --lon go together (degrees)');
    if (Math.abs(o.lat) > 85) throw new Error('--lat: -85 to 85');
    const r = o.radius ?? L.defaultRadiusKm;
    if (!(r >= L.radiusKm[0] && r <= L.radiusKm[1])) throw new Error(`--radius: ${L.radiusKm[0]} to ${L.radiusKm[1]} km`);
    return { name: o.name ?? `${o.lat.toFixed(3)}, ${o.lon.toFixed(3)}`, title: o.name ?? `The islands at ${o.lat.toFixed(3)}, ${o.lon.toFixed(3)}`, biome: o.biome ?? biomeOf(o.lat, R), bbox: boxRound(o.lat, o.lon, r, R), lat0: o.lat, lon0: o.lon, preset: null };
  }
  const key = o.preset ?? R.defaultPreset;
  const P = R.presets[key];
  if (!P || key === '_') throw new Error(`--preset: one of ${Object.keys(R.presets).filter((k) => k !== '_').join(', ')}`);
  const bbox = P.bbox ? P.bbox.slice() : boxRound(P.lat, P.lon, P.radiusKm, R);
  return { name: key, title: P.title, biome: o.biome ?? P.biome ?? biomeOf((bbox[0] + bbox[2]) / 2, R), bbox, lat0: (bbox[0] + bbox[2]) / 2, lon0: (bbox[1] + bbox[3]) / 2, preset: key };
}

/** A square of half side r km round a point → [s, w, n, e]. */
export function boxRound(lat, lon, r, R) {
  const dLat = (r * 1000) / R.frame.earthR / DEG;
  const dLon = dLat / Math.cos(lat * DEG);
  return [lat - dLat, lon - dLon, lat + dLat, lon + dLon];
}

/** The climate by latitude (the rules' bands). */
export function biomeOf(lat, R) {
  const a = Math.abs(lat);
  return (R.biomes.bands.find((b) => a <= b.maxLat) ?? R.biomes.bands.at(-1)).biome;
}

/** The local frame round the bounds' middle. */
export function makeFrame(bbox, R) {
  const [s, w, n, e] = bbox;
  const lat0 = (s + n) / 2, lon0 = (w + e) / 2;
  const k = R.frame.earthR * DEG;
  const c = Math.cos(lat0 * DEG);
  const toXZ = (lat, lon) => [(lon - lon0) * c * k, -(lat - lat0) * k];
  const toLatLon = (x, z) => [lat0 - z / k, lon0 + x / (c * k)];
  const [ax, az] = toXZ(n, w), [bx, bz] = toXZ(s, e);
  return { lat0, lon0, bbox: bbox.slice(), toXZ, toLatLon, bounds: [ax, az, bx, bz] };
}

/* ---------------- web map tiles ---------------- */
export const lonToTileX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
export const latToTileY = (lat, z) => ((1 - Math.log(Math.tan(lat * DEG) + 1 / Math.cos(lat * DEG)) / Math.PI) / 2) * 2 ** z;
export const tileXToLon = (x, z) => (x / 2 ** z) * 360 - 180;
export const tileYToLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / DEG;
/** The tiles (256 px) over the bounds at zoom z. */
export function tileRange(bbox, z) {
  const [s, w, n, e] = bbox;
  const x0 = Math.floor(lonToTileX(w, z)), x1 = Math.floor(lonToTileX(e, z));
  const y0 = Math.floor(latToTileY(n, z)), y1 = Math.floor(latToTileY(s, z));
  return { z, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1) };
}
/** The ground size of a tile's pixel (m) at a latitude. */
export const pixelMetres = (lat, z, R) => (2 * Math.PI * R.frame.earthR * Math.cos(lat * DEG)) / (256 * 2 ** z);
/** A terrarium pixel's height (m). */
export const terrariumHeight = (r, g, b) => r * 256 + g + b / 256 - 32768;

/* ---------------- grids ---------------- */
/** A grid of nodes cell m apart from (x0, z0): h its heights (NaN: not known yet). */
export function makeGrid(x0, z0, cell, nx, nz) {
  return { x0, z0, cell, nx, nz, h: new Float32Array(nx * nz).fill(NaN) };
}
/** A grid over a rectangle [x0, z0, x1, z1] at cell m (its nodes on the rectangle's corners and between). */
export function gridOver(rect, cell) {
  const nx = Math.max(2, Math.round((rect[2] - rect[0]) / cell) + 1);
  const nz = Math.max(2, Math.round((rect[3] - rect[1]) / cell) + 1);
  return makeGrid(rect[0], rect[1], cell, nx, nz);
}
/** A grid's value at (x, z): bilinear between its nodes (NaN off it). */
export function sampleGrid(G, x, z, a = G.h) {
  const fx = (x - G.x0) / G.cell, fz = (z - G.z0) / G.cell;
  if (!(fx >= 0 && fz >= 0 && fx <= G.nx - 1 && fz <= G.nz - 1)) return NaN;
  const i = Math.min(G.nx - 2, Math.floor(fx)), k = Math.min(G.nz - 2, Math.floor(fz));
  const tx = fx - i, tz = fz - k;
  const c = i + G.nx * k;
  const top = a[c] + (a[c + 1] - a[c]) * tx;
  const bot = a[c + G.nx] + (a[c + G.nx + 1] - a[c + G.nx]) * tx;
  return top + (bot - top) * tz;
}
/** A node's position. */
export const nodeXZ = (G, c) => [G.x0 + (c % G.nx) * G.cell, G.z0 + Math.floor(c / G.nx) * G.cell];
/** The slope at a node (deg) and its downhill normal's horizontal part [nx, nz] (from central differences). */
export function slopeAt(G, c, a = G.h) {
  const i = c % G.nx, k = Math.floor(c / G.nx);
  const at = (ii, kk) => a[Math.max(0, Math.min(G.nx - 1, ii)) + G.nx * Math.max(0, Math.min(G.nz - 1, kk))];
  const dx = (at(i + 1, k) - at(i - 1, k)) / (2 * G.cell);
  const dz = (at(i, k + 1) - at(i, k - 1)) / (2 * G.cell);
  const g = Math.hypot(dx, dz);
  return { slope: Math.atan(g) / DEG, nx: g > 1e-9 ? -dx / g : 0, nz: g > 1e-9 ? -dz / g : 0, grad: g };
}

/* ---------------- noise (seeded, by position) ---------------- */
const hash = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
/** Value noise 0..1 at (x, z) in its own units. */
export function valueNoise(x, z, s = 1) {
  const i = Math.floor(x), k = Math.floor(z);
  let fx = x - i, fz = z - k;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash(i, k, s) + (hash(i + 1, k, s) - hash(i, k, s)) * fx;
  const b = hash(i, k + 1, s) + (hash(i + 1, k + 1, s) - hash(i, k + 1, s)) * fx;
  return a + (b - a) * fz;
}
/** Fractal noise (−1..1 roughly): octaves from scale m, each half the size and gain the height. */
export function fbm(x, z, scale, octaves = 4, gain = 0.5, seed = 1) {
  let sum = 0, amp = 1, norm = 0, f = 1 / scale;
  for (let o = 0; o < octaves; o++) {
    sum += (valueNoise(x * f, z * f, seed + o * 17) * 2 - 1) * amp;
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}
/** Ridged noise 0..1: sharp crests (1) between rounded gullies (0). */
export function ridged(x, z, scale, octaves = 3, seed = 7) {
  let sum = 0, amp = 1, norm = 0, f = 1 / scale;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(valueNoise(x * f, z * f, seed + o * 31) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

/* ---------------- polygons and lines ---------------- */
/** Every node of G inside poly (even–odd, [[x, z], …]) and outside its holes (rings) → cb(index). → how many. */
export function fillPolygon(G, poly, cb, holes = null) {
  if (!poly || poly.length < 3) return 0;
  // (with holes, WP-ISLANDS3: an OSM multipolygon's inner rings (an island in a lake, a lake in a wood) left out: the
  // crossings of every ring together, even–odd)
  const rings = holes?.length ? [poly, ...holes.filter((h) => h?.length >= 3)] : [poly];
  let zmin = Infinity, zmax = -Infinity;
  for (const p of poly) (zmin = Math.min(zmin, p[1])), (zmax = Math.max(zmax, p[1]));
  const k0 = Math.max(0, Math.ceil((zmin - G.z0) / G.cell)), k1 = Math.min(G.nz - 1, Math.floor((zmax - G.z0) / G.cell));
  let n = 0;
  const xs = [];
  for (let k = k0; k <= k1; k++) {
    const z = G.z0 + k * G.cell;
    xs.length = 0;
    for (const ring of rings)
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const [ax, az] = ring[a], [bx, bz] = ring[b];
        if (az > z !== bz > z) xs.push(ax + ((z - az) / (bz - az)) * (bx - ax));
      }
    xs.sort((p, q) => p - q);
    for (let j = 0; j + 1 < xs.length; j += 2) {
      const i0 = Math.max(0, Math.ceil((xs[j] - G.x0) / G.cell)), i1 = Math.min(G.nx - 1, Math.floor((xs[j + 1] - G.x0) / G.cell));
      for (let i = i0; i <= i1; i++) cb(i + G.nx * k), n++;
    }
  }
  return n;
}
/** Is a point inside a polygon (even–odd)? */
export function inPolygon(poly, x, z) {
  let inside = false;
  for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
    const [ax, az] = poly[a], [bx, bz] = poly[b];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inside = !inside;
  }
  return inside;
}
/** Is a point inside a polygon and outside each of its holes (an OSM multipolygon's inner rings; WP-ISLANDS3)? */
export const inPolygonHoles = (poly, holes, x, z) => inPolygon(poly, x, z) && !(holes ?? []).some((h) => inPolygon(h, x, z));
/** A polygon's area (m², unsigned) and centroid. */
export function polygonArea(poly) {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    a += f;
    cx += (poly[j][0] + poly[i][0]) * f;
    cz += (poly[j][1] + poly[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const m = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length], [0, 0]);
    return { area: 0, centroid: m };
  }
  return { area: Math.abs(a / 2), centroid: [cx / (3 * a), cz / (3 * a)] };
}
/** A polygon's oriented box by its longest edge's direction: { cx, cz, width (along), depth, angle (deg, about y) }. */
export function orientedBox(poly) {
  let best = 0, ang = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const L = Math.hypot(poly[i][0] - poly[j][0], poly[i][1] - poly[j][1]);
    if (L > best) (best = L), (ang = Math.atan2(poly[i][1] - poly[j][1], poly[i][0] - poly[j][0]));
  }
  const c = Math.cos(ang), s = Math.sin(ang);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of poly) {
    const u = x * c + z * s, v = -x * s + z * c;
    (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)), (v0 = Math.min(v0, v)), (v1 = Math.max(v1, v));
  }
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return { cx: um * c - vm * s, cz: um * s + vm * c, width: u1 - u0, depth: v1 - v0, angle: (-ang / DEG + 360) % 360 };
}
/** A polyline's length (m). */
export const lineLength = (L) => L.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - L[i - 1][0], p[1] - L[i - 1][1]) : 0), 0);
/** Douglas–Peucker: the points within tol m of the line kept out. */
export function simplify(line, tol) {
  if (line.length < 3 || !(tol > 0)) return line.slice();
  // (a closed ring: cut at its point farthest from its first, each half simplified)
  const [fx, fz] = line[0], [lx, lz] = line.at(-1);
  if (Math.hypot(fx - lx, fz - lz) < 1e-6) {
    let m = 1, md = -1;
    for (let i = 1; i < line.length - 1; i++) {
      const d = Math.hypot(line[i][0] - fx, line[i][1] - fz);
      if (d > md) (md = d), (m = i);
    }
    if (md <= 0) return line.slice();
    return [...simplify(line.slice(0, m + 1), tol).slice(0, -1), ...simplify(line.slice(m), tol)];
  }
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const st = [[0, line.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    const [ax, az] = line[a], [bx, bz] = line[b];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-9;
    let m = -1, md = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((line[i][0] - ax) * dz - (line[i][1] - az) * dx) / L;
      if (d > md) (md = d), (m = i);
    }
    if (m > 0) (keep[m] = 1), st.push([a, m], [m, b]);
  }
  return line.filter((_, i) => keep[i]);
}
/** A polyline cut to the rectangle [x0, z0, x1, z1]: its pieces inside (each at least two points). */
export function clipLine(line, rect) {
  const [x0, z0, x1, z1] = rect;
  const inside = (p) => p[0] >= x0 && p[0] <= x1 && p[1] >= z0 && p[1] <= z1;
  const out = [];
  let cur = [];
  for (let i = 0; i < line.length; i++) {
    const p = line[i];
    if (i > 0) {
      const q = line[i - 1];
      // (the segment q → p cut by the rectangle: Liang–Barsky)
      let t0 = 0, t1 = 1;
      const dx = p[0] - q[0], dz = p[1] - q[1];
      const ok = [[-dx, q[0] - x0], [dx, x1 - q[0]], [-dz, q[1] - z0], [dz, z1 - q[1]]].every(([pp, qq]) => {
        if (pp === 0) return qq >= 0;
        const r = qq / pp;
        if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
        return true;
      });
      if (ok) {
        const a = [q[0] + t0 * dx, q[1] + t0 * dz], b = [q[0] + t1 * dx, q[1] + t1 * dz];
        if (!cur.length) cur.push(a);
        cur.push(b);
        if (t1 < 1) (out.push(cur), (cur = []));
      } else if (cur.length) (out.push(cur), (cur = []));
    } else if (inside(p) && line.length === 1) cur.push(p);
  }
  if (cur.length) out.push(cur);
  return out.filter((L) => L.length >= 2 && lineLength(L) > 0.01);
}
/** The nearest point of a polyline to (x, z): { d, s (m along), x, z, i (its segment) }. */
export function nearestOnLine(L, x, z) {
  let best = { d: Infinity, s: 0, x: L[0][0], z: L[0][1], i: 0 };
  let s0 = 0;
  for (let i = 1; i < L.length; i++) {
    const [ax, az] = L[i - 1], [bx, bz] = L[i];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + t * dx, pz = az + t * dz, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, s: s0 + t * Math.sqrt(l2), x: px, z: pz, i: i - 1 };
    s0 += Math.sqrt(l2);
  }
  return best;
}
/** A seeded random 0..1 (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const r2 = (v) => Math.round(v * 100) / 100;
export const r1 = (v) => Math.round(v * 10) / 10;
