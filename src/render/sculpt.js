/**
 * Sculpting a creature's body as one skin (render/apes.js): not tubes and blobs put together, but
 * a surface drawn round its anatomy. The body is described as masses (prims): the bones' flesh as
 * round cones (a thigh, a forearm, a finger's joint), the muscles and the skull's forms as
 * ellipsoids turned along their fibres (a deltoid, a pectoral, the brow ridge, the crest), hollows
 * carved out (an eye socket, a nostril, the mouth's line). Their distance fields are melted into
 * each other (a smooth minimum, each prim its own blend radius: a muscle swells out of the limb, a
 * finger stays a finger), sampled on a grid, and the surface where the field is zero is taken out
 * of it as a mesh of quads (surface nets: one vertex a cell the surface passes through, placed at
 * the mean of its crossings: smooth, evenly spread, far fewer triangles than marching cubes).
 *
 * Every vertex is weighted to the bones of the prims it lies on (by how near each is, so the skin
 * runs smoothly over a joint from one bone to the next), and takes its colour, its fur's length
 * and how bare it is from them the same way (a bare face runs into the fur round it).
 *
 * The grid's cell is the sculpt's level of detail: the same prims at 4 mm give a hand with its
 * fingers apart, at 12 mm a body, at 40 mm what is drawn far off: render/apes.js sculpts each
 * part at its own cell and each again coarser for the distance, by the quality tier.
 *
 *   prim: { type: 'cap', a, b, ra, rb } | { type: 'ell', c, r: [rx, ry, rz], ax (its y axis' direction), ax2 (its z axis, about) }
 *         k (blend radius, m), carve (true: cut out), bone (index | [[index, weight], …]), bones along a
 *         cap: boneB (from bone at a to boneB at b over `joint`), col [r, g, b], fur (m), bare (0..1; 2: an eye)
 *   sculpt(prims, { cell, pad })  → { position, normal, index (triangles), skinIndex, skinWeight,
 *                                     color, fur, bare, vertices, triangles }
 *   fieldAt(prims, x, y, z)       the melted field at a point (the tests)
 */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const L = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / L, a[1] / L, a[2] / L];
};

/** Made ready: each prim its box (grown by its blend), an ellipsoid its axes. */
function prepare(prims) {
  return prims.map((p, id) => {
    // (every prim the same fields in the same order: the loops over them stay fast)
    const q = {
      cap: p.type === 'cap', id, k: p.k ?? 0.02, carve: !!p.carve, a: p.a ?? null, b: p.b ?? null, ra: p.ra ?? 0, rb: p.rb ?? p.ra ?? 0, e: null, e2: 1,
      c: p.c ?? null, r: p.r ?? null, ax: p.ax ?? null, ax2: p.ax2 ?? null, X: null, Y: null, Z: null, rmin: 0, lo: null, hi: null,
      bone: p.bone ?? 0, boneB: p.boneB ?? null, joint: p.joint ?? null, col: p.col ?? null, fur: p.fur ?? 0, bare: p.bare ?? 0, w: p.w ?? null, dark: p.dark ?? 0.6,
    };
    if (q.cap) {
      const r = Math.max(q.ra, q.rb ?? q.ra);
      q.rb ??= q.ra;
      q.lo = [Math.min(q.a[0], q.b[0]) - r, Math.min(q.a[1], q.b[1]) - r, Math.min(q.a[2], q.b[2]) - r];
      q.hi = [Math.max(q.a[0], q.b[0]) + r, Math.max(q.a[1], q.b[1]) + r, Math.max(q.a[2], q.b[2]) + r];
      q.e = sub(q.b, q.a);
      q.e2 = q.e[0] * q.e[0] + q.e[1] * q.e[1] + q.e[2] * q.e[2] || 1e-9;
    } else {
      // its frame: y along ax, z as near ax2 (or the world's z) as may be, x the third
      const y = norm(q.ax ?? [0, 1, 0]);
      let z = q.ax2 ?? (Math.abs(y[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]);
      const d = z[0] * y[0] + z[1] * y[1] + z[2] * y[2];
      z = norm([z[0] - y[0] * d, z[1] - y[1] * d, z[2] - y[2] * d]);
      const x = cross(y, z);
      q.X = x;
      q.Y = y;
      q.Z = z;
      // (its box: how far it reaches along each of the world's axes, turned as it is)
      const ext = [0, 1, 2].map((a) => Math.hypot(q.r[0] * x[a], q.r[1] * y[a], q.r[2] * z[a]));
      q.lo = [q.c[0] - ext[0], q.c[1] - ext[1], q.c[2] - ext[2]];
      q.hi = [q.c[0] + ext[0], q.c[1] + ext[1], q.c[2] + ext[2]];
      q.rmin = Math.min(q.r[0], q.r[1], q.r[2]);
    }
    return q;
  });
}

/** A prim's distance at a point (under 0 inside); T[0]: how far along a cap (0 at a .. 1 at b). */
const T = [0];
function dist(q, x, y, z) {
  if (q.cap) {
    const px = x - q.a[0], py = y - q.a[1], pz = z - q.a[2];
    let t = (px * q.e[0] + py * q.e[1] + pz * q.e[2]) / q.e2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    T[0] = t;
    const dx = px - q.e[0] * t, dy = py - q.e[1] * t, dz = pz - q.e[2] * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (q.ra + (q.rb - q.ra) * t);
  }
  const px = x - q.c[0], py = y - q.c[1], pz = z - q.c[2];
  const lx = (px * q.X[0] + py * q.X[1] + pz * q.X[2]) / q.r[0];
  const ly = (px * q.Y[0] + py * q.Y[1] + pz * q.Y[2]) / q.r[1];
  const lz = (px * q.Z[0] + py * q.Z[1] + pz * q.Z[2]) / q.r[2];
  const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz);
  if (k0 < 1e-6) return -q.rmin;
  const k1 = Math.sqrt((lx / q.r[0]) ** 2 + (ly / q.r[1]) ** 2 + (lz / q.r[2]) ** 2);
  return (k0 * (k0 - 1)) / k1;
}

/** Two fields melted (a smooth minimum over k). */
function smin(a, b, k) {
  const h = k - Math.abs(a - b);
  return h > 0 ? Math.min(a, b) - (h * h) / (4 * k) : Math.min(a, b);
}

/** The melted field at a point (slow: every prim; the tests and the odd look-up). */
export function fieldAt(prims, x, y, z) {
  const P = prims[0]?.lo && prims[0].cap !== undefined ? prims : prepare(prims);
  let f = 1e3;
  for (const q of P) {
    const d = dist(q, x, y, z);
    f = q.carve ? -smin(-f, d, q.k) : smin(f, d, q.k);
  }
  return f;
}

/**
 * The surface of the prims as a mesh: cell (m) its grid; pad (m) the room round them. The prims
 * are melted in their order (carves after what they cut).
 */
export function sculpt(prims, { cell = 0.01, pad = 0.03 } = {}) {
  const P = prepare(prims);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const q of P) {
    if (q.carve) continue;
    for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], q.lo[a])), (hi[a] = Math.max(hi[a], q.hi[a]));
  }
  for (let a = 0; a < 3; a++) (lo[a] -= pad), (hi[a] += pad);
  const nx = Math.ceil((hi[0] - lo[0]) / cell), ny = Math.ceil((hi[1] - lo[1]) / cell), nz = Math.ceil((hi[2] - lo[2]) / cell);
  const sx = nx + 1, sy = ny + 1, sxy = sx * sy;
  const F = new Float32Array(sx * sy * (nz + 1)).fill(1e3);
  // each prim melted into the nodes round it (its box and its blend's reach: beyond, it changes nothing that the surface is read from)
  for (const q of P) {
    const g = Math.max(q.k, cell * 2.5);
    const i0 = Math.max(0, Math.floor((q.lo[0] - g - lo[0]) / cell)), i1 = Math.min(nx, Math.ceil((q.hi[0] + g - lo[0]) / cell));
    const j0 = Math.max(0, Math.floor((q.lo[1] - g - lo[1]) / cell)), j1 = Math.min(ny, Math.ceil((q.hi[1] + g - lo[1]) / cell));
    const k0 = Math.max(0, Math.floor((q.lo[2] - g - lo[2]) / cell)), k1 = Math.min(nz, Math.ceil((q.hi[2] + g - lo[2]) / cell));
    const k = q.k;
    for (let kk = k0; kk <= k1; kk++) {
      const z = lo[2] + kk * cell;
      for (let j = j0; j <= j1; j++) {
        const y = lo[1] + j * cell;
        let n = i0 + sx * j + sxy * kk;
        for (let i = i0; i <= i1; i++, n++) {
          const d = dist(q, lo[0] + i * cell, y, z);
          const f = F[n];
          if (q.carve) {
            // (cut out: the smooth maximum with what is outside it)
            const h = k - Math.abs(f + d);
            F[n] = h > 0 ? Math.max(f, -d) + (h * h) / (4 * k) : Math.max(f, -d);
          } else {
            const h = k - Math.abs(f - d);
            F[n] = h > 0 ? Math.min(f, d) - (h * h) / (4 * k) : Math.min(f, d);
          }
        }
      }
    }
  }
  // surface nets: a vertex in every cell the surface passes through
  const cellV = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const CO = [0, 1, sx, sx + 1, sxy, sxy + 1, sxy + sx, sxy + sx + 1];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  const far = cell * 6;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const n = i + sx * j + sxy * k;
        // (well off the surface: no crossing in this cell)
        const f0 = F[n];
        if (f0 > far || f0 < -far) continue;
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = (cv[c] = F[n + CO[c]]);
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let x = 0, y = 0, z = 0, m = 0;
        for (let e = 0; e < 12; e++) {
          const a = EDGES[e][0], b = EDGES[e][1];
          const fa = cv[a], fb = cv[b];
          if (fa < 0 === fb < 0) continue;
          const t = fa / (fa - fb);
          x += (a & 1) + ((b & 1) - (a & 1)) * t;
          y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          z += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          m++;
        }
        cellV[i + nx * (j + ny * k)] = pos.length / 3;
        pos.push(lo[0] + (i + x / m) * cell, lo[1] + (j + y / m) * cell, lo[2] + (k + z / m) * cell);
      }
  // a quad round every grid edge the surface crosses (facing out of the body)
  const idx = [];
  const cvAt = (i, j, k) => cellV[i + nx * (j + ny * k)];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, d, c, a, c, b);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz; k++)
    for (let j = 1; j < ny; j++)
      for (let i = 1; i < nx; i++) {
        const n = i + sx * j + sxy * k;
        const f0 = F[n] < 0;
        if (f0 !== F[n + 1] < 0) quad(cvAt(i, j - 1, k - 1), cvAt(i, j, k - 1), cvAt(i, j, k), cvAt(i, j - 1, k), !f0);
        if (f0 !== F[n + sx] < 0) quad(cvAt(i - 1, j, k - 1), cvAt(i - 1, j, k), cvAt(i, j, k), cvAt(i, j, k - 1), !f0);
        if (f0 !== F[n + sxy] < 0) quad(cvAt(i - 1, j - 1, k), cvAt(i, j - 1, k), cvAt(i, j, k), cvAt(i - 1, j, k), !f0);
      }
  const nv = pos.length / 3;
  const position = Float32Array.from(pos);
  // its normals: the field's slope (smooth: of the melted forms, not of the quads)
  const normal = new Float32Array(nv * 3);
  const fAt = (x, y, z) => {
    const gx = Math.min(nx - 1e-4, Math.max(0, (x - lo[0]) / cell)), gy = Math.min(ny - 1e-4, Math.max(0, (y - lo[1]) / cell)), gz = Math.min(nz - 1e-4, Math.max(0, (z - lo[2]) / cell));
    const i = Math.floor(gx), j = Math.floor(gy), k = Math.floor(gz);
    const u = gx - i, v = gy - j, w = gz - k;
    const n = i + sx * j + sxy * k;
    const a = F[n] + (F[n + 1] - F[n]) * u, b = F[n + sx] + (F[n + sx + 1] - F[n + sx]) * u;
    const c = F[n + sxy] + (F[n + sxy + 1] - F[n + sxy]) * u, d = F[n + sxy + sx] + (F[n + sxy + sx + 1] - F[n + sxy + sx]) * u;
    const e = a + (b - a) * v, g = c + (d - c) * v;
    return e + (g - e) * w;
  };
  const h = cell * 0.9;
  for (let v = 0; v < nv; v++) {
    const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
    const gx = fAt(x + h, y, z) - fAt(x - h, y, z), gy = fAt(x, y + h, z) - fAt(x, y - h, z), gz = fAt(x, y, z + h) - fAt(x, y, z - h);
    const L = Math.hypot(gx, gy, gz) || 1;
    normal[v * 3] = gx / L;
    normal[v * 3 + 1] = gy / L;
    normal[v * 3 + 2] = gz / L;
  }
  // each vertex by the prims it lies on: its bones, its colour, its fur, how bare
  const skinIndex = new Uint16Array(nv * 4), skinWeight = new Float32Array(nv * 4);
  const color = new Float32Array(nv * 3), fur = new Float32Array(nv), bare = new Float32Array(nv);
  const solid = P.filter((q) => !q.carve);
  const cut = P.filter((q) => q.carve);
  const NB = 64;
  const bw = new Float32Array(NB);
  const near = [];
  const top = [0, 0, 0, 0], topW = [0, 0, 0, 0];
  for (let v = 0; v < nv; v++) {
    const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
    near.length = 0;
    let dmin = Infinity;
    for (const q of solid) {
      const m = q.k + 0.02;
      if (x < q.lo[0] - m || x > q.hi[0] + m || y < q.lo[1] - m || y > q.hi[1] + m || z < q.lo[2] - m || z > q.hi[2] + m) continue;
      const d = dist(q, x, y, z);
      near.push(q, d, T[0]);
      if (d < dmin) dmin = d;
    }
    bw.fill(0);
    let ws = 0, cr = 0, cg = 0, cb = 0, fl = 0, br = 0, eye = 0, eyeC = null;
    for (let n = 0; n < near.length; n += 3) {
      const q = near[n], d = near[n + 1], t = near[n + 2];
      // (an eye in its socket: the socket is cut out of the face round it, so the face's own field says nothing here; on the eye's surface it is the eye)
      if (q.bare > 1.5 && Math.abs(d) < cell * 0.7) (eye = 1), (eyeC = q.col);
      // (as near as the nearest: all of it; a blend's width further: none)
      const u = 1 - (d - dmin) / (q.w ?? Math.max(q.k * 1.5, 0.012));
      if (u <= 0) continue;
      const wt = u * u;
      ws += wt;
      if (q.boneB != null) {
        // along a cap from one bone to the next, over its joint's stretch
        const J = q.joint ?? [0.35, 0.65];
        let s = (t - J[0]) / (J[1] - J[0]);
        s = s < 0 ? 0 : s > 1 ? 1 : s;
        s = s * s * (3 - 2 * s);
        bw[q.bone] += wt * (1 - s);
        bw[q.boneB] += wt * s;
      } else if (typeof q.bone === 'number') bw[q.bone] += wt;
      else for (const [b, k] of q.bone) bw[b] += wt * k;
      const c = q.col ?? [0.5, 0.5, 0.5];
      cr += c[0] * wt;
      cg += c[1] * wt;
      cb += c[2] * wt;
      fl += (q.fur ?? 0) * wt;
      if (q.bare <= 1.5) br += q.bare * wt;
    }
    if (ws <= 0) ws = 1;
    // the four bones that hold it most
    let tw = 0;
    for (let n = 0; n < 4; n++) {
      let bi = -1, bv = 0;
      for (let b = 0; b < NB; b++) if (bw[b] > bv) (bv = bw[b]), (bi = b);
      top[n] = bi;
      topW[n] = bv;
      tw += bv;
      if (bi >= 0) bw[bi] = 0;
    }
    for (let n = 0; n < 4; n++) {
      skinIndex[v * 4 + n] = top[n] < 0 ? 0 : top[n];
      skinWeight[v * 4 + n] = top[n] < 0 ? 0 : topW[n] / (tw || 1);
    }
    if (top[0] < 0) skinWeight[v * 4] = 1;
    // (in a hollow cut out of it: darker, bare)
    let hollow = 0;
    for (const q of cut) {
      if (x < q.lo[0] - 0.01 || x > q.hi[0] + 0.01 || y < q.lo[1] - 0.01 || y > q.hi[1] + 0.01 || z < q.lo[2] - 0.01 || z > q.hi[2] + 0.01) continue;
      const d = dist(q, x, y, z);
      if (d < 0.004) hollow = Math.max(hollow, Math.min(1, (0.004 - d) / 0.006) * (q.dark ?? 0.6));
    }
    const isEye = eye > 0;
    const sh = isEye ? 1 : 1 - hollow;
    color[v * 3] = isEye ? eyeC[0] : (cr / ws) * sh;
    color[v * 3 + 1] = isEye ? eyeC[1] : (cg / ws) * sh;
    color[v * 3 + 2] = isEye ? eyeC[2] : (cb / ws) * sh;
    fur[v] = isEye ? 0 : (fl / ws) * (hollow > 0.2 ? 0 : 1);
    bare[v] = isEye ? 2 : Math.max(br / ws, hollow > 0.2 ? 1 : 0);
  }
  const index = nv > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx);
  return { position, normal, index, skinIndex, skinWeight, color, fur, bare, vertices: nv, triangles: idx.length / 3, cell };
}

/** Several sculpts as one mesh (each part sculpted at its own cell). */
export function mergeSculpts(parts) {
  const nv = parts.reduce((s, p) => s + p.vertices, 0), ni = parts.reduce((s, p) => s + p.index.length, 0);
  const out = { position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), index: nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), skinIndex: new Uint16Array(nv * 4), skinWeight: new Float32Array(nv * 4), color: new Float32Array(nv * 3), fur: new Float32Array(nv), bare: new Float32Array(nv), vertices: nv, triangles: ni / 3 };
  let v0 = 0, i0 = 0;
  for (const p of parts) {
    out.position.set(p.position, v0 * 3);
    out.normal.set(p.normal, v0 * 3);
    out.skinIndex.set(p.skinIndex, v0 * 4);
    out.skinWeight.set(p.skinWeight, v0 * 4);
    out.color.set(p.color, v0 * 3);
    out.fur.set(p.fur, v0);
    out.bare.set(p.bare, v0);
    for (let i = 0; i < p.index.length; i++) out.index[i0 + i] = p.index[i] + v0;
    v0 += p.vertices;
    i0 += p.index.length;
  }
  return out;
}
