/**
 * Climbing plants painted in the terrain editor: the Ivy brush (world/gen/terrain/terrainLayer.js applyIvy)
 * and what the terrain builds from its ivy strokes (world/gen/terrain/terrain.js terrainIvy).
 *
 * A painted ivy is grown at build time: roots on the painted cells, vines routed uphill over the
 * height field (each step takes the ground's gradient, wanders a little, and keeps to painted
 * cells), leaves spread on either side. Where the painted cells are a steep rock face (a cliff),
 * the ivy also makes a climb face there: a rock record (models/climbRock.js format) whose spec
 * carries `ivy`, so the existing climbing holds and lanes (extractHolds, climbLanes) work on it,
 * and the renderer (render/ivy.js) grows ivy up it.
 */
import { mulberry32 } from '../../../sim/rng.js';
import { faceFrame, facePoint, rockSpec } from '../../../models/climbRock.js';

export const IVY_KINDS = ['ivy', 'creeper'];
export const IVY_DEFAULTS = { kind: 'ivy', density: 0.7, climb: true };
/** What a painted face needs, to be a climb: the dry steep part's height, width and slope (|dh/dx|). */
export const IVY_CLIMB = { minHeight: 1.8, minWidth: 1.2, minSlope: 1.0 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------------- the leaf's procedural texture ---------------- */

function hash2(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(ix, iy, seed), hash2(ix + 1, iy, seed), sx), lerp(hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed), sx), sy);
}

/**
 * The leaf texture: RGBA pixels, size × size, a lobed leaf (midrib from v = 0 to v = 1, side veins,
 * mottled greens, darker rim). Seeded: the same arguments give the same pixels.
 * kind: 'ivy' (deep green) or 'creeper' (lighter, warmer green with a few red leaves).
 */
export function ivyTextureData(size = 64, kind = 'ivy', seed = 1) {
  const data = new Uint8Array(size * size * 4);
  const deep = kind === 'creeper' ? [0.34, 0.46, 0.17] : [0.19, 0.36, 0.14];
  const pale = kind === 'creeper' ? [0.66, 0.72, 0.34] : [0.48, 0.62, 0.3];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size;
      const n = vnoise(u * 9, v * 9, seed) * 0.65 + vnoise(u * 21, v * 21, seed + 7) * 0.35;
      const m = vnoise(u * 4 + 3.1, v * 4, seed + 13);
      const t = clamp(0.15 + n * 0.9 + (m - 0.5) * 0.5, 0, 1);
      let c = [lerp(deep[0], pale[0], t), lerp(deep[1], pale[1], t), lerp(deep[2], pale[2], t)];
      if (kind === 'creeper' && vnoise(u * 3 + 5, v * 3 + 2, seed + 29) > 0.78) c = [0.62, 0.26, 0.14];
      // midrib: a bright line up the middle; side veins: angled pairs off it
      const dx = Math.abs(u - 0.5);
      const mid = Math.exp(-Math.pow(dx / 0.045, 2)) * clamp(1.1 - v, 0, 1);
      const side = Math.exp(-Math.pow(((v * 5 + dx * 2.6) % 1) - 0.5, 2) / 0.004) * clamp(0.35 - dx * 0.8, 0, 1) * 1.8;
      const vein = clamp(mid + side, 0, 1) * 0.32;
      // darker rim and a faint sheen along the fold
      const rr = Math.hypot((u - 0.5) / 0.52, (v - 0.5) / 0.54);
      const rim = clamp((rr - 0.72) * 2.4, 0, 1) * 0.38;
      const sheen = Math.exp(-Math.pow((u - 0.36) / 0.13, 2)) * Math.exp(-Math.pow((v - 0.42) / 0.3, 2)) * 0.1;
      const k = 1 - rim;
      const i = (x + y * size) * 4;
      data[i] = Math.round(clamp((c[0] * k + vein * 0.75 + sheen) * 255, 0, 255));
      data[i + 1] = Math.round(clamp((c[1] * k + vein * 0.82 + sheen) * 255, 0, 255));
      data[i + 2] = Math.round(clamp((c[2] * k + vein * 0.6 + sheen) * 255, 0, 255));
      data[i + 3] = 255;
    }
  }
  return { size, data };
}

/* ---------------- growth over the terrain ---------------- */

/** A point at (x, z) on the ground height field F: its height, slope (|dh/dx|) and surface normal. */
function groundAt(F, x, z) {
  const gx = clamp(Math.round(x / F.h) + F.hx, 0, F.nx - 1);
  const gz = clamp(Math.round(z / F.h) + F.hz, 0, F.nz - 1);
  const y = F.ground[gx + F.nx * gz];
  const hx0 = F.ground[Math.max(0, gx - 1) + F.nx * gz], hx1 = F.ground[Math.min(F.nx - 1, gx + 1) + F.nx * gz];
  const hz0 = F.ground[gx + F.nx * Math.max(0, gz - 1)], hz1 = F.ground[gx + F.nx * Math.min(F.nz - 1, gz + 1)];
  const ddx = (hx1 - hx0) / (2 * F.h), ddz = (hz1 - hz0) / (2 * F.h);
  const l = Math.hypot(ddx, 1, ddz);
  return { y, slope: Math.hypot(ddx, ddz), g: [ddx, ddz], n: [-ddx / l, 1 / l, -ddz / l] };
}

const cellCentreOf = (D, c) => [D.x0 + ((c % D.nx) + 0.5) * D.cell, D.z0 + (Math.floor(c / D.nx) + 0.5) * D.cell];
function cellAtXZ(D, x, z) {
  const i = Math.floor((x - D.x0) / D.cell), k = Math.floor((z - D.z0) / D.cell);
  return i < 0 || k < 0 || i >= D.nx || k >= D.nz ? -1 : i + D.nx * k;
}

/**
 * All ivy of a terrain layer, grown: the vines of its ground growth and the climb faces its steep
 * parts make. D: the working layer (world/gen/terrain/terrainLayer.js decodeLayer). F: the terrain's field
 * (world/gen/terrain/terrain.js terrainField).
 * → { vines: [{ r, pts, leaves }], climbs: [{ spec, object, p, heading }] }
 * (a point in pts: [x, y, z, nx, ny, nz] in the terrain's frame; a leaf: { p, n, s, v, yaw }).
 */
export function terrainIvy(D, F) {
  const out = { vines: [], climbs: [] };
  if (!D?.ivies?.length) return out;
  const wet = (x, z) => {
    if (!F.fluid) return false;
    const gx = clamp(Math.round(x / F.h) + F.hx, 0, F.nx - 1), gz = clamp(Math.round(z / F.h) + F.hz, 0, F.nz - 1);
    return F.fluid[gx + F.nx * gz] > F.ground[gx + F.nx * gz] + 0.02;
  };
  D.ivies.forEach((rec, j) => {
    const vid = j + 1;
    const painted = (x, z) => {
      const c = cellAtXZ(D, x, z);
      return c >= 0 && D.ivy[c] === vid;
    };
    // its painted cells: the roots and the steep part (a climb face) come from them
    const [x0, z0, x1, z1] = rec.box ?? [0, 0, 0, 0];
    const i0 = clamp(Math.floor((x0 - D.x0) / D.cell), 0, D.nx - 1), i1 = clamp(Math.floor((x1 - D.x0) / D.cell), 0, D.nx - 1);
    const k0 = clamp(Math.floor((z0 - D.z0) / D.cell), 0, D.nz - 1), k1 = clamp(Math.floor((z1 - D.z0) / D.cell), 0, D.nz - 1);
    const cells = [], steep = [];
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        const c = i + D.nx * k;
        if (D.ivy[c] !== vid) continue;
        const [x, z] = cellCentreOf(D, c);
        if (wet(x, z)) continue;
        const G = groundAt(F, x, z);
        cells.push([x, z, G.slope]);
        if (G.slope >= IVY_CLIMB.minSlope) steep.push([x, z, G.slope, G.g[0], G.g[1], G.y]);
      }
    }
    if (!cells.length) return;
    const rnd = mulberry32(((rec.seed ?? 1) * 40503 + j * 97 + 11) >>> 0);
    const density = rec.density ?? IVY_DEFAULTS.density;

    // ground growth: vines from the painted cells' centres, routed uphill over the surface
    const walks = clamp(Math.round(cells.length * 0.22 * density), 1, 26);
    const step = 0.3;
    const maxSteps = 42;
    const walk = (x, z, dir, depth) => {
      const R = mulberry32(((rec.seed ?? 1) * 131 + j * 17 + Math.round((x + 500) * 13) + Math.round((z + 500) * 7) * 31 + depth * 101) >>> 0);
      const pts = [], leaves = [];
      let len = 0;
      for (let n = 0; n < maxSteps - depth * 12; n++) {
        const G = groundAt(F, x, z);
        // route: straight up the gradient on steep ground, a wandering walk on flat ground
        let a = G.slope > 0.55 ? Math.atan2(G.g[0], G.g[1]) : dir;
        a += (R() - 0.5) * (G.slope > 0.55 ? 0.7 : 1.0);
        const nx = x + Math.sin(a) * step, nz = z + Math.cos(a) * step;
        if (!painted(nx, nz) || wet(nx, nz)) break;
        const G2 = groundAt(F, nx, nz);
        if (G2.slope > 1.5) break; // (a cliff: its own ivy climbs the face, see below)
        if (G.slope > 0.55 && G2.y < G.y - 0.02 && depth === 0) break; // (not down the face)
        x = nx; z = nz; dir = a; len += step;
        pts.push([r3(x), r3(G2.y + 0.03), r3(z), r3(G2.n[0]), r3(G2.n[1]), r3(G2.n[2])]);
        // leaves: near the stem, a fan of them out on both sides
        const many = 1 + Math.floor(R() * (1 + 3 * density));
        for (let q = 0; q < many; q++) {
          const side = R() < 0.5 ? -1 : 1;
          const outd = (0.06 + R() * 0.3) * (0.55 + density * 0.7);
          const lx = x + Math.cos(a) * side * outd - Math.sin(a) * (R() - 0.5) * 0.16;
          const lz = z - Math.sin(a) * side * outd - Math.cos(a) * (R() - 0.5) * 0.16;
          if (!painted(lx, lz)) continue;
          const GL = groundAt(F, lx, lz);
          const off = 0.025 + R() * 0.04;
          leaves.push({ p: [r3(lx + GL.n[0] * off), r3(GL.y + GL.n[1] * off), r3(lz + GL.n[2] * off)], n: GL.n.map(r3), s: r3(0.11 + R() * 0.09), v: r3(R()), yaw: r3(side * (0.5 + R() * 0.9)) });
        }
        // a side shoot off the first part of a young vine
        if (depth === 0 && len > 0.9 && len < 2.6 && R() < 0.16) walk(x, z, a + (R() < 0.5 ? -1 : 1) * (0.8 + R() * 0.5), 1);
      }
      // (its kind with it: the renderer picks the leaf texture by it)
      if (pts.length > 1) out.vines.push({ r: r3(0.005 + 0.004 * R()), kind: rec.kind ?? IVY_DEFAULTS.kind, pts, leaves });
    };
    for (let k = 0; k < walks; k++) {
      const [x, z, slope] = cells[Math.floor(rnd() * cells.length)];
      if (slope > 1.5) continue;
      walk(x + (rnd() - 0.5) * D.cell * 0.5, z + (rnd() - 0.5) * D.cell * 0.5, rnd() * Math.PI * 2, 0);
    }

    // the steep part's climb face: a rock there, if it is tall and wide enough
    if (!rec.climb || !steep.length) return;
    // (the slope-weighted uphill direction; the face looks downhill, so its front, local +z, is -uphill.
    // A cliff band or a ridge's side has one fall line; round a hill the slopes cancel, and the face
    // is put at the steepest point, the one furthest in +z, so it is seen from the terrain's front)
    let ux = 0, uz = 0, sw = 0;
    for (const q of steep) (ux += q[3] * q[2]), (uz += q[4] * q[2]), (sw += q[2]);
    if (Math.hypot(ux, uz) < 0.35 * sw) {
      let best = steep[0];
      for (const q of steep)
        if (q[2] > best[2] + 1e-6 || (Math.abs(q[2] - best[2]) <= 1e-6 && (q[1] > best[1] || (q[1] === best[1] && q[0] > best[0])))) best = q;
      ux = best[3] * best[2]; uz = best[4] * best[2];
    }
    const ul = Math.hypot(ux, uz);
    if (ul < 1e-9) return;
    ux /= ul; uz /= ul;
    const dx = -ux, dz = -uz; // downhill
    const across = [dz, -dx]; // across the fall line: the face's local +x, in the terrain's frame
    // (the face's patch of cliff: the steep cells near the one furthest downhill along the fall line;
    // for a ring round a hill that is its downhill side, for a cliff band the band itself)
    let a0 = -Infinity, c0 = 0;
    for (const [x, z] of steep) {
      const a = x * dx + z * dz;
      if (a > a0) (a0 = a), (c0 = x * across[0] + z * across[1]);
    }
    const patch = steep.filter(([x, z]) => {
      const a = x * dx + z * dz, c = x * across[0] + z * across[1];
      return Math.abs(a - a0) <= 3 && Math.abs(c - c0) <= 4;
    });
    if (patch.length < 2) return;
    let sx = 0, sz = 0, lo = Infinity, hi = -Infinity, pux = 0, puz = 0, cMin = Infinity, cMax = -Infinity;
    for (const [x, z, s, ax, az, y] of patch) {
      sx += x; sz += z; lo = Math.min(lo, y); hi = Math.max(hi, y);
      pux += ax * s; puz += az * s;
      const c = x * across[0] + z * across[1];
      cMin = Math.min(cMin, c); cMax = Math.max(cMax, c);
    }
    const h = hi - lo;
    const w0 = cMax - cMin + D.cell; // how far the patch spreads across the fall line
    if (h < IVY_CLIMB.minHeight || w0 < IVY_CLIMB.minWidth) return;
    const w = r3(Math.min(8, w0));
    const H = r3(Math.min(12, h));
    const hd = Math.hypot(pux, puz) > 1e-6 ? Math.atan2(-pux, -puz) : Math.atan2(dx, dz);
    const spec = rockSpec({ kind: 'cliff', width: w, height: H, lean: 0, grade: 'easy', relief: 'natural', seed: rec.seed ?? 1 });
    // (a bare cliff leaves off the vertical a little: steep enough to climb, no overhang)
    spec.lean = 0;
    spec.ivy = { kind: rec.kind ?? 'ivy', density, seed: rec.seed ?? 1 };
    out.climbs.push({
      spec,
      object: 'nature/rocks/climb-rock',
      // the face stands at the cliff's foot on its downhill side; its front (local +z) looks downhill
      p: [r3(sx / patch.length + dx * 0.25), r3(lo), r3(sz / patch.length + dz * 0.25)],
      heading: r3(hd),
    });
  });
  return out;
}

/* ---------------- growth up a climb face ---------------- */

/** The face's outward normal at (u, v) on the rock spec's face frame F. */
function faceNormal(F, u, v, e = 0.04) {
  const a = facePoint(F, u - e, v), b = facePoint(F, u + e, v);
  const c = facePoint(F, u, v - e), d = facePoint(F, u, v + e);
  const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const dv = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
  let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l];
  if (n[0] * F.N[0] + n[1] * F.N[1] + n[2] * F.N[2] < 0) n = n.map((q) => -q);
  return n;
}

/**
 * Ivy growing up a climb face: in the face's own frame (the rock's local frame, u across −w/2..w/2,
 * v up 0..h, the front towards +z before the rock's turn). spec: the rock spec. ivy: { kind, density, seed }.
 * → { vines: [{ r, pts }], leaves: [{ p, n, s, v, yaw }] } (pts as in terrainIvy).
 */
export function ivyFaceGrowth(spec, ivy = {}) {
  const out = { vines: [], leaves: [] };
  const w = spec.w, h = spec.h;
  const lean = spec.lean ?? 0;
  const density = clamp(ivy.density ?? IVY_DEFAULTS.density, 0.05, 1);
  const F = faceFrame(lean, spec);
  const nVine = clamp(Math.round(w * (0.55 + density * 0.8)), 2, 10);
  const leaf = (u, v, side, R) => {
    const lu = clamp(u + side * (0.05 + R() * 0.22) * (0.6 + density * 0.7), -w / 2 + 0.05, w / 2 - 0.05);
    const lv = clamp(v + (R() - 0.5) * 0.14, 0.03, h - 0.03);
    const p = facePoint(F, lu, lv);
    const nr = faceNormal(F, lu, lv);
    const off = 0.025 + R() * 0.04;
    return { p: [r3(p[0] + nr[0] * off), r3(p[1] + nr[1] * off), r3(p[2] + nr[2] * off)], n: nr.map(r3), s: r3(0.11 + R() * 0.09), v: r3(R()), yaw: r3(side * (0.5 + R() * 0.9)) };
  };
  for (let k = 0; k < nVine; k++) {
    const R = mulberry32(((ivy.seed ?? 1) * 839 + k * 311 + 5) >>> 0);
    let u = -w / 2 + 0.14 + ((k + 0.5) / nVine) * (w - 0.28) + (R() - 0.5) * 0.25;
    let v = 0.03 + R() * 0.1;
    const pts = [];
    let drift = (R() - 0.5) * 0.5;
    for (let s = 0; s < 150 && v < h - 0.03; s++) {
      const p = facePoint(F, u, v);
      const nr = faceNormal(F, u, v);
      pts.push([r3(p[0]), r3(p[1]), r3(p[2]), r3(nr[0]), r3(nr[1]), r3(nr[2])]);
      const many = R() < 0.25 + density * 0.6 ? 1 + Math.floor(R() * (1 + 2 * density)) : 0;
      for (let q = 0; q < many; q++) out.leaves.push(leaf(u, v, R() < 0.5 ? -1 : 1, R));
      drift = (drift + (R() - 0.5) * 0.5) * 0.82;
      u = clamp(u + drift * 0.22, -w / 2 + 0.1, w / 2 - 0.1);
      v += 0.14 + R() * 0.12;
    }
    if (pts.length > 1) out.vines.push({ r: r3(0.005 + 0.004 * R()), pts });
  }
  return out;
}

