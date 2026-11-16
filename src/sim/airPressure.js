/**
 * Wind that keeps its mass: a pressure solve on the air grid (`world.airPressure`, opt-in).
 *
 * Without it the wind is a factor per cell (air.js `windShelter`: 1 in the open, 0.12 under any
 * roof, 0 in a closed room), so a door opening hardly changes anything indoors. With it the
 * wind is made divergence-free round what stands in it: it goes round a building and over its
 * roof, a closed room has none, a room with openings on one side hardly any, and a room with a
 * door on the windward side and an opening on the leeward one has a draught straight through.
 *
 * How:
 *  - The weather's wind is laid on the cells under the open sky (with its height profile, the
 *    one stepAir uses) and blows into the domain through its open sides and top (the potential
 *    φ = 0 there); the ground and every closed face hold it back (the faces' open fractions
 *    `passX/Y/Z`, sim/world.js updatePass, are the weights). The solve takes out what does not
 *    keep its mass: u = u_laid − ∇φ with ∇·u = 0, so how much gets in under a roof, and where
 *    to, is the solve's to say.
 *  - It is linear in the wind, so it is done once for a unit wind along x and once along z, and
 *    every step the field is windX · U_x + windZ · U_z: gusts and veering cost nothing.
 *  - The two are solved again only when the geometry changes (a door opens or closes, a wall
 *    burns through: `world.regionHash`): conjugate gradients preconditioned by a multigrid
 *    V-cycle, a few iterations a step (`ITERS`). The air goes on with the last converged field
 *    until the new one has converged (at the start: solved to the end before the first step),
 *    then follows it with a little inertia (`TAU`): a door flung open gives a gust that settles.
 *
 * Fields: `w.windU/V/W` (m/s, per air cell): what stepAir uses for the wind instead of
 * wind × shelter. (Every voxel touches a face of the air grid, so a wall even one voxel thick
 * closes the faces it stands on; a gap between voxels is a gap for the air.)
 */

const TAU = 0.6; // s, how quickly the wind indoors follows a change
const SMOOTH = 2; // red-black Gauss-Seidel sweeps before and after each coarse correction
const COARSE_SWEEPS = 30; // on the coarsest level
const TOL = 2e-3; // relative residual at which a solve counts as converged
const ITERS = 2; // preconditioned CG iterations per basis field per step while converging
const START_ITERS = 400; // at the start: solved to the end

/** The wind's height profile, as stepAir has it (×1 at 2 m, at most ×1.3). */
export function windProfile(height) {
  const p = Math.pow(Math.max(height, 0.05) / 2, 0.2);
  return p > 1.3 ? 1.3 : p;
}

// ---------------------------------------------------------------- the multigrid levels

/**
 * One level: its size, the weight of every face (WX/WY/WZ, for coarsening; WX[i + (nx+1)(y +
 * ny z)] is the face between cells i−1 and i, 0 and nx being the domain's sides) and, per cell,
 * the weights of its six faces (wl, wr, wd, wu, wb, wf: −x, +x, −y, +y, −z, +z).
 */
function makeLevel(nx, ny, nz) {
  const n = nx * ny * nz;
  const f = () => new Float32Array(n);
  return {
    nx, ny, nz, n,
    WX: new Float32Array((nx + 1) * ny * nz),
    WY: new Float32Array(nx * (ny + 1) * nz),
    WZ: new Float32Array(nx * ny * (nz + 1)),
    wl: f(), wr: f(), wd: f(), wu: f(), wb: f(), wf: f(),
    diag: f(),
    phi: f(), // the solution on this level (on the finest: the preconditioner's output)
    b: f(),
    r: f(),
  };
}

const fx = (L, i, y, z) => i + (L.nx + 1) * (y + L.ny * z);
const fy = (L, x, j, z) => x + L.nx * (j + (L.ny + 1) * z);
const fz = (L, x, y, k) => x + L.nx * (y + L.ny * k);

/** The per-cell face weights and diagonals from the face arrays. */
function cellWeights(L) {
  const { nx, ny, nz, WX, WY, WZ, wl, wr, wd, wu, wb, wf, diag } = L;
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const c = x + nx * (y + ny * z);
        wl[c] = WX[fx(L, x, y, z)];
        wr[c] = WX[fx(L, x + 1, y, z)];
        wd[c] = WY[fy(L, x, y, z)];
        wu[c] = WY[fy(L, x, y + 1, z)];
        wb[c] = WZ[fz(L, x, y, z)];
        wf[c] = WZ[fz(L, x, y, z + 1)];
        diag[c] = wl[c] + wr[c] + wd[c] + wu[c] + wb[c] + wf[c];
      }
}

/** The finest level from the world's faces; open boundaries at the sides and top, the ground closed. */
function fineLevel(w) {
  const { anx, any, anz, passX, passY, passZ, occ } = w;
  const L = makeLevel(anx, any, anz);
  const solid = (a) => occ[a] > 0.95;
  for (let z = 0; z < anz; z++)
    for (let y = 0; y < any; y++)
      for (let x = 0; x < anx; x++) {
        const a = x + anx * (y + any * z);
        const s = solid(a);
        const open = s ? 0 : 1 - occ[a];
        L.WX[fx(L, x, y, z)] = x === 0 ? open : s || solid(a - 1) ? 0 : passX[a - 1];
        if (x === anx - 1) L.WX[fx(L, anx, y, z)] = open;
        L.WY[fy(L, x, y, z)] = y === 0 ? 0 : s || solid(a - anx) ? 0 : passY[a - anx];
        if (y === any - 1) L.WY[fy(L, x, any, z)] = open;
        L.WZ[fz(L, x, y, z)] = z === 0 ? open : s || solid(a - anx * any) ? 0 : passZ[a - anx * any];
        if (z === anz - 1) L.WZ[fz(L, x, y, anz)] = open;
      }
  cellWeights(L);
  return L;
}

/**
 * The next coarser level (2×2×2 cells into one). A coarse face's weight is the sum of the (up
 * to 4) fine faces it covers: the Galerkin operator of piecewise-constant aggregation (RAP),
 * symmetric and positive like the fine one, as the conjugate gradients need of their
 * preconditioner.
 */
function coarsen(F) {
  const nx = Math.ceil(F.nx / 2);
  const ny = Math.ceil(F.ny / 2);
  const nz = Math.ceil(F.nz / 2);
  const C = makeLevel(nx, ny, nz);
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let i = 0; i <= nx; i++) {
        const fi = Math.min(2 * i, F.nx);
        let s = 0;
        for (let dz = 0; dz < 2; dz++)
          for (let dy = 0; dy < 2; dy++) {
            const yy = 2 * y + dy;
            const zz = 2 * z + dz;
            if (yy < F.ny && zz < F.nz) s += F.WX[fx(F, fi, yy, zz)];
          }
        C.WX[fx(C, i, y, z)] = s;
      }
  for (let z = 0; z < nz; z++)
    for (let j = 0; j <= ny; j++)
      for (let x = 0; x < nx; x++) {
        const fj = Math.min(2 * j, F.ny);
        let s = 0;
        for (let dz = 0; dz < 2; dz++)
          for (let dx = 0; dx < 2; dx++) {
            const xx = 2 * x + dx;
            const zz = 2 * z + dz;
            if (xx < F.nx && zz < F.nz) s += F.WY[fy(F, xx, fj, zz)];
          }
        C.WY[fy(C, x, j, z)] = s;
      }
  for (let k = 0; k <= nz; k++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const fk = Math.min(2 * k, F.nz);
        let s = 0;
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            const xx = 2 * x + dx;
            const yy = 2 * y + dy;
            if (xx < F.nx && yy < F.ny) s += F.WZ[fz(F, xx, yy, fk)];
          }
        C.WZ[fz(C, x, y, k)] = s;
      }
  cellWeights(C);
  return C;
}

/** out = A v: Σ_faces W (v_c − v_nb), the boundary's v being 0. */
function applyA(L, v, out) {
  const { nx, ny, nz, wl, wr, wd, wu, wb, wf, diag } = L;
  const sxy = nx * ny;
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++) {
      let c = nx * (y + ny * z);
      for (let x = 0; x < nx; x++, c++) {
        if (!(diag[c] > 0)) {
          out[c] = 0;
          continue;
        }
        let s = diag[c] * v[c];
        if (x > 0) s -= wl[c] * v[c - 1];
        if (x + 1 < nx) s -= wr[c] * v[c + 1];
        if (y > 0) s -= wd[c] * v[c - nx];
        if (y + 1 < ny) s -= wu[c] * v[c + nx];
        if (z > 0) s -= wb[c] * v[c - sxy];
        if (z + 1 < nz) s -= wf[c] * v[c + sxy];
        out[c] = s;
      }
    }
}

/** Red-black Gauss-Seidel sweeps of Aφ = b; `back`: black first (so a V-cycle is symmetric). */
function smooth(L, sweeps, back = false) {
  const { nx, ny, nz, wl, wr, wd, wu, wb, wf, diag, phi, b } = L;
  const sxy = nx * ny;
  for (let it = 0; it < sweeps; it++)
    for (let k = 0; k < 2; k++) {
      const colour = back ? 1 - k : k;
      for (let z = 0; z < nz; z++)
        for (let y = 0; y < ny; y++) {
          const x0 = (y + z + colour) & 1;
          let c = x0 + nx * (y + ny * z);
          for (let x = x0; x < nx; x += 2, c += 2) {
            const d = diag[c];
            if (!(d > 0)) continue;
            let s = b[c];
            if (x > 0) s += wl[c] * phi[c - 1];
            if (x + 1 < nx) s += wr[c] * phi[c + 1];
            if (y > 0) s += wd[c] * phi[c - nx];
            if (y + 1 < ny) s += wu[c] * phi[c + nx];
            if (z > 0) s += wb[c] * phi[c - sxy];
            if (z + 1 < nz) s += wf[c] * phi[c + sxy];
            phi[c] = s / d;
          }
        }
    }
}

/** A symmetric V-cycle from φ = 0 on level k (its `b` set): the preconditioner. */
function vcycle(levels, k) {
  const L = levels[k];
  L.phi.fill(0);
  if (k === levels.length - 1) {
    smooth(L, COARSE_SWEEPS);
    smooth(L, COARSE_SWEEPS, true);
    return;
  }
  smooth(L, SMOOTH);
  applyA(L, L.phi, L.r);
  for (let c = 0; c < L.n; c++) L.r[c] = L.b[c] - L.r[c];
  const C = levels[k + 1];
  C.b.fill(0);
  for (let z = 0; z < L.nz; z++)
    for (let y = 0; y < L.ny; y++) {
      const cy = C.nx * ((y >> 1) + C.ny * (z >> 1));
      let c = L.nx * (y + L.ny * z);
      for (let x = 0; x < L.nx; x++, c++) C.b[(x >> 1) + cy] += L.r[c];
    }
  vcycle(levels, k + 1);
  for (let z = 0; z < L.nz; z++)
    for (let y = 0; y < L.ny; y++) {
      const cy = C.nx * ((y >> 1) + C.ny * (z >> 1));
      let c = L.nx * (y + L.ny * z);
      for (let x = 0; x < L.nx; x++, c++) if (L.diag[c] > 0) L.phi[c] += C.phi[(x >> 1) + cy];
    }
  smooth(L, SMOOTH, true);
}

/** z = M⁻¹ r (a V-cycle on the finest level). */
function precondition(levels, r, z) {
  const L = levels[0];
  L.b.set(r);
  vcycle(levels, 0);
  z.set(L.phi);
}

// ---------------------------------------------------------------- the laid-on wind

/**
 * Cells under the open sky (1) or under a roof (0): the weather's wind is laid on the open-sky
 * cells only, and the solve decides how much of it gets in under roofs and through doorways.
 * (Laid on everywhere, the wind's shear with height would leave an eddy in a sealed room.)
 */
function skyMask(w) {
  const { anx, any, anz, passY, occ } = w;
  const sky = new Float32Array(w.NA);
  for (let az = 0; az < anz; az++)
    for (let ax = 0; ax < anx; ax++) {
      let covered = false;
      for (let ay = any - 1; ay >= 0; ay--) {
        const a = ax + anx * (ay + any * az);
        if (occ[a] > 0.6 || (ay + 1 < any && passY[a] < 0.25)) covered = true;
        sky[a] = covered ? 0 : 1;
      }
    }
  return sky;
}

/** The laid-on wind (unit, with the height profile) through the face between cells c0 and c1 (−1: outside). */
function faceWind(sky, prof, c0, c1) {
  if (c0 < 0) return prof * sky[c1];
  if (c1 < 0) return prof * sky[c0];
  return prof * 0.5 * (sky[c0] + sky[c1]);
}

/**
 * The right-hand side for a unit wind along `axis` (0: x, 2: z): b = −ah · (the laid-on wind's
 * outward flux), so that Aφ = b makes u − ∇φ divergence-free.
 */
function rhsFor(L, w, axis, sky, b) {
  const { nx, ny, nz, wl, wr, wb, wf } = L;
  const sxy = nx * ny;
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++) {
      const u = windProfile((y + 0.5) * w.ah);
      for (let x = 0; x < nx; x++) {
        const c = x + nx * (y + ny * z);
        const out =
          axis === 0
            ? wr[c] * faceWind(sky, u, c, x + 1 < nx ? c + 1 : -1) - wl[c] * faceWind(sky, u, x > 0 ? c - 1 : -1, c)
            : wf[c] * faceWind(sky, u, c, z + 1 < nz ? c + sxy : -1) - wb[c] * faceWind(sky, u, z > 0 ? c - sxy : -1, c);
        b[c] = L.diag[c] > 0 ? -w.ah * out : 0;
      }
    }
}

/** The cell velocities of a solved basis: face flux − W∇φ, averaged per cell. */
function basisVelocity(L, w, axis, phi, U, V, Wv, sky) {
  const { nx, ny, nz, wl, wr, wd, wu, wb, wf } = L;
  const ah = w.ah;
  const sxy = nx * ny;
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++) {
      const prof = windProfile((y + 0.5) * ah);
      const px = axis === 0 ? prof : 0;
      const pz = axis === 2 ? prof : 0;
      for (let x = 0; x < nx; x++) {
        const c = x + nx * (y + ny * z);
        const p = phi[c];
        const ul = px && faceWind(sky, px, x > 0 ? c - 1 : -1, c);
        const ur = px && faceWind(sky, px, c, x + 1 < nx ? c + 1 : -1);
        const ub = pz && faceWind(sky, pz, z > 0 ? c - sxy : -1, c);
        const uf = pz && faceWind(sky, pz, c, z + 1 < nz ? c + sxy : -1);
        // velocity through each face: the wind laid on there less the potential's gradient, times how open it is
        const left = wl[c] * (ul - (p - (x > 0 ? phi[c - 1] : 0)) / ah);
        const right = wr[c] * (ur - ((x + 1 < nx ? phi[c + 1] : 0) - p) / ah);
        const down = wd[c] * (0 - (p - (y > 0 ? phi[c - nx] : 0)) / ah);
        const up = wu[c] * (0 - ((y + 1 < ny ? phi[c + nx] : 0) - p) / ah);
        const back = wb[c] * (ub - (p - (z > 0 ? phi[c - sxy] : 0)) / ah);
        const front = wf[c] * (uf - ((z + 1 < nz ? phi[c + sxy] : 0) - p) / ah);
        U[c] = 0.5 * (left + right);
        V[c] = 0.5 * (down + up);
        Wv[c] = 0.5 * (back + front);
      }
    }
}

// ---------------------------------------------------------------- the solve

/** Conjugate gradients, preconditioned by the V-cycle: `iters` more iterations on basis B. */
function iterate(P, B, iters) {
  const L0 = P.levels[0];
  const { x, r, z, p, Ap } = B;
  const n = L0.n;
  for (let it = 0; it < iters; it++) {
    if (B.rel < TOL) return;
    applyA(L0, p, Ap);
    let pAp = 0;
    for (let c = 0; c < n; c++) pAp += p[c] * Ap[c];
    if (!(pAp > 0)) {
      B.rel = 0;
      return;
    }
    const alpha = B.rz / pAp;
    let rr = 0;
    for (let c = 0; c < n; c++) {
      x[c] += alpha * p[c];
      r[c] -= alpha * Ap[c];
      rr += r[c] * r[c];
    }
    B.iters++;
    B.rel = Math.sqrt(rr / B.norm0);
    if (B.rel < TOL) return;
    precondition(P.levels, r, z);
    let rz = 0;
    for (let c = 0; c < n; c++) rz += r[c] * z[c];
    const beta = rz / B.rz;
    B.rz = rz;
    for (let c = 0; c < n; c++) p[c] = z[c] + beta * p[c];
  }
}

/** Start basis B's solve over (the geometry changed): from its last solution, as a warm start. */
function restart(P, B, w) {
  const L0 = P.levels[0];
  const n = L0.n;
  rhsFor(L0, w, B.axis, P.sky, B.b);
  let nb = 0;
  for (let c = 0; c < n; c++) nb += B.b[c] * B.b[c];
  B.norm0 = nb || 1;
  // (a cell that is solid now keeps nothing of its old potential)
  for (let c = 0; c < n; c++) if (!(L0.diag[c] > 0)) B.x[c] = 0;
  applyA(L0, B.x, B.r);
  let rr = 0;
  for (let c = 0; c < n; c++) {
    B.r[c] = B.b[c] - B.r[c];
    rr += B.r[c] * B.r[c];
  }
  B.rel = Math.sqrt(rr / B.norm0);
  B.iters = 0;
  if (nb === 0 || B.rel < TOL) {
    B.rel = 0;
    return;
  }
  precondition(P.levels, B.r, B.z);
  let rz = 0;
  for (let c = 0; c < n; c++) rz += B.r[c] * B.z[c];
  B.rz = rz;
  B.p.set(B.z);
}

/** Build (or rebuild, the geometry having changed) the levels and start the solves over. */
function rebuild(w) {
  const P = w.airP;
  const levels = [fineLevel(w)];
  while (levels.length < 10) {
    const L = levels[levels.length - 1];
    if (Math.max(L.nx, L.ny, L.nz) <= 4 || L.n <= 64) break;
    levels.push(coarsen(L));
  }
  P.levels = levels;
  P.hash = w.regionHash;
  P.sky = skyMask(w);
  for (const B of P.basis) restart(P, B, w);
}

function initPressure(w) {
  const NA = w.NA;
  const f = () => new Float32Array(NA);
  w.airP = {
    levels: null,
    hash: undefined,
    sky: null,
    // per basis: the solve's state (x: φ, r, z, p, Ap, b) and the velocity in use (U, V, W)
    basis: [0, 2].map((axis) => ({ axis, x: f(), r: f(), z: f(), p: f(), Ap: f(), b: f(), U: f(), V: f(), W: f(), rz: 0, norm0: 1, rel: 1, iters: 0, solved: false })),
    relRes: 1,
    fresh: true,
  };
  w.windU = f();
  w.windV = f();
  w.windW = f();
}

/**
 * Solve both bases to the end now (while a scene loads), so the first step does not.
 */
export function primeWindPressure(w) {
  if (!w.airP) initPressure(w);
  const P = w.airP;
  if (P.hash !== w.regionHash || !P.levels) rebuild(w);
  for (const B of P.basis)
    if (B.rel >= TOL) {
      iterate(P, B, START_ITERS);
      B.rel = 0;
      basisVelocity(P.levels[0], w, B.axis, B.x, B.U, B.V, B.W, P.sky);
    }
  P.relRes = 0;
}

/**
 * Advance the solve (when the geometry changed) and the wind field the air feels. `D` is the
 * derived weather (windX, windZ). Returns the largest relative residual of the two solves (0:
 * both converged).
 */
export function stepWindPressure(w, D, dt) {
  if (!w.airP) initPressure(w);
  const P = w.airP;
  if (P.hash !== w.regionHash || !P.levels) rebuild(w);
  let worst = 0;
  for (const B of P.basis) {
    if (B.rel >= TOL) {
      iterate(P, B, P.fresh ? START_ITERS : ITERS);
      // converged: the air takes the new field (until then it goes on with the old one)
      if (B.rel < TOL || B.iters >= START_ITERS) {
        B.rel = 0;
        basisVelocity(P.levels[0], w, B.axis, B.x, B.U, B.V, B.W, P.sky);
      }
    }
    worst = Math.max(worst, B.rel);
  }
  P.relRes = worst;
  const [X, Z] = P.basis;
  const k = P.fresh ? 1 : 1 - Math.exp(-dt / TAU);
  P.fresh = false;
  const { windU, windV, windW } = w;
  const wx = D.windX;
  const wz = D.windZ;
  for (let a = 0; a < w.NA; a++) {
    windU[a] += (wx * X.U[a] + wz * Z.U[a] - windU[a]) * k;
    windV[a] += (wx * X.V[a] + wz * Z.V[a] - windV[a]) * k;
    windW[a] += (wx * X.W[a] + wz * Z.W[a] - windW[a]) * k;
  }
  return worst;
}

/**
 * The net outward flux of the unit-wind basis along `axis` (0 or 2) at cell `a` (velocity ×
 * open fraction summed over its faces): ~0 once converged. (Tests.)
 */
export function basisDivergence(w, axis, a) {
  const P = w.airP;
  const L = P.levels[0];
  const B = P.basis.find((q) => q.axis === axis);
  const Ax = new Float32Array(L.n);
  applyA(L, B.x, Ax);
  return (B.b[a] - Ax[a]) / -w.ah;
}
