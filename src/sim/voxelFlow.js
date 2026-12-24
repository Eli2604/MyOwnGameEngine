import RULES from '../files/rules/voxelFlow.json' with { type: 'json' };
import { MAT } from './materials.js';
import { F_LIQUID, F_FALLING } from './world.js';

/**
 * The voxel water's own velocity (FEAT-26 stage 1). The water voxels (sim/water.js, sim/simulation.js structure:
 * a cellular liquid, a cell a step by chance, no momentum) get a flow on their columns: the shallow-water
 * equations' local inertial form (Bates, Horritt and Fewtrell 2010, as the ground's sheet, sim/runoff.js) between
 * neighbouring columns, so a breach in a pond's bank floods out with a front at the speed its head drives, and the
 * water's velocity there is the one current's (sim/stirrers.js waterStirAt): what floats, wades or stands in it is
 * pushed through the buoyancy's drag (physics/forces.js buoyancy flow), the men's wading (sim/wading.js) and a car's
 * hull (sim/waterForce.js carWater). Numbers: src/files/rules/voxelFlow.json.
 *
 *  - A column: its water voxels (free liquid water, not falling, not in a vessel) as a list, its top first; its depth
 *    the sum of their fill × h, its bed the lowest one's floor, its surface bed + depth. A dry column next to a wet
 *    one: its floor (the first solid down from the wet one's top).
 *  - A face between two columns: a discharge per metre q (m²/s) driven by the surfaces' difference less a dead band
 *    (a voxel: a level pond's one-voxel steps drive nothing), slowed by Manning's n, no faster than capFroude ×
 *    √(g·hf), through the layers open on both sides (a wall with a hole at its foot passes what the hole lets by).
 *    Only a wet column gives. Sub-stepped by the waves' stability limit (cfl · h / √(g·d)).
 *  - What a face has carried is moved as whole voxels: the giving column's top voxel to the first free cell of the
 *    other column up to its height (w.moveVoxel, the solids' list kept in step): the water is moved, never made or
 *    lost. A column that gets water joins the field in the same sub-step, so the front runs several columns a step.
 *  - The column's velocity: the mean of its faces' q over its depth, capped; read by voxelFlowAt.
 *  - Asleep while still (no face driven, no flow over `still`): a look at its voxels every idleSurvey s.
 *
 *   stepVoxelFlow(sim, dt, movers?)   one step (sim/simulation.js after structure: movers its list of k into w.solids)
 *   voxelFlowAt(w, x, z, out)         the voxel water's velocity at (x, z): [vx, vz] added to out (m/s)
 *   inertialFlux(q, hf, dEta, dx, dt, n, g)  the face's discharge after a sub-step (exported for the tests)
 *   voxelWaterMass(w)                 kg of water in the free water voxels (the tests' ledger)
 */
export const VOXEL_FLOW = RULES;
const G = 9.81;

/** The local inertial update of a face's discharge per metre q (m²/s); dEta downstream less upstream surface (m). */
export function inertialFlux(q, hf, dEta, dx, dt, n, g = G) {
  if (hf <= 1e-4) return 0;
  const qn = (q - (g * hf * dt * dEta) / dx) / (1 + (g * dt * n * n * Math.abs(q)) / hf ** (7 / 3));
  const cap = hf * RULES.capFroude * Math.sqrt(g * hf);
  return qn > cap ? cap : qn < -cap ? -cap : qn;
}

/** kg of water in the free water voxels (their fill). */
export function voxelWaterMass(w) {
  const id = MAT.water;
  let s = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] === id) s += w.fuel[i];
  return s * 1000 * w.h ** 3;
}

function stateOf(w) {
  const C = w.nx * w.nz;
  let F = w.voxelFlow;
  if (F && F.C === C) return F;
  F = w.voxelFlow = {
    C,
    stamp: 0,
    awake: false,
    sleepUntil: -Infinity,
    head: new Int32Array(C).fill(-1),
    seen: new Uint32Array(C),
    vol: new Float32Array(C),
    top: new Int16Array(C),
    bot: new Int16Array(C),
    floor: new Int16Array(C),
    floorSeen: new Uint32Array(C),
    qx: new Float32Array(C),
    qz: new Float32Array(C),
    ax: new Float32Array(C),
    az: new Float32Array(C),
    fSeen: new Uint32Array(2 * C),
    u: new Float32Array(C),
    v: new Float32Array(C),
    ek: new Int32Array(1024),
    enext: new Int32Array(1024),
    en: 0,
    wet: [],
    faces: [],
    lastFaces: [],
    moving: [],
    stats: { ms: 0, last: 0, wet: 0, faces: 0, sub: 0, moved: 0, maxSpeed: 0, steps: 0, skipped: 0 },
  };
  return F;
}

function entry(F, k) {
  if (F.en >= F.ek.length) {
    const ek = new Int32Array(F.ek.length * 2), en = new Int32Array(F.ek.length * 2);
    ek.set(F.ek);
    en.set(F.enext);
    F.ek = ek;
    F.enext = en;
  }
  F.ek[F.en] = k;
  return F.en++;
}

const isWet = (F, c) => F.seen[c] === F.stamp && F.head[c] >= 0;

/** Put solids[k] (cell i at layer y) into column c's list (its top first). */
function addTo(F, w, c, k, y) {
  const e = entry(F, k);
  if (F.seen[c] !== F.stamp) {
    F.seen[c] = F.stamp;
    F.head[c] = -1;
    F.vol[c] = 0;
    F.top[c] = y;
    F.bot[c] = y;
    F.wet.push(c);
  } else if (F.head[c] >= 0 && y > F.top[c] + 1) {
    // (water over a gap: over a hull, a floor, a floating thing: the column's water is its top run, the water under
    // it is not its surface's and stands out of the field)
    F.head[c] = -1;
    F.vol[c] = 0;
    F.top[c] = y;
    F.bot[c] = y;
  }
  const h0 = F.head[c];
  if (h0 < 0 || y >= F.top[c]) {
    F.enext[e] = h0;
    F.head[c] = e;
    F.top[c] = y;
  } else {
    F.enext[e] = F.enext[h0];
    F.enext[h0] = e;
  }
  if (h0 < 0) F.bot[c] = y;
  else if (y < F.bot[c]) F.bot[c] = y;
  F.vol[c] += w.fuel[w.solids[k]];
  return e;
}

/** The free water voxels into their columns (ks: indices into w.solids; null: all of them). */
function survey(F, w, ks) {
  F.stamp = (F.stamp + 1) >>> 0;
  F.en = 0;
  F.wet.length = 0;
  const { nx, ny, mat, flags, vesselTag, solids, fuel } = w;
  const id = MAT.water, sea = w.seaMask;
  const n = ks ? ks.length : w.solidCount;
  for (let t = 0; t < n; t++) {
    const k = ks ? ks[t] : t;
    const i = solids[k];
    if (mat[i] !== id || !(flags[i] & F_LIQUID) || flags[i] & F_FALLING || vesselTag[i] !== 0 || !(fuel[i] > 0)) continue;
    if (sea && sea[i]) continue;
    const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
    addTo(F, w, x + nx * z, k, y);
  }
}

/** The floor layer of column c (x, z) under layer `from`: the first cell down that is not empty (water counts as a floor only for a dry column's own water: none here). */
function floorOf(F, w, c, from) {
  if (F.floorSeen[c] === F.stamp) return F.floor[c];
  const { nx, ny, mat } = w;
  const x = c % nx, z = (c - x) / nx;
  let y = Math.min(ny - 1, from);
  for (; y >= 0; y--) if (mat[x + nx * (y + ny * z)]) break;
  F.floorSeen[c] = F.stamp;
  return (F.floor[c] = y + 1);
}

/** List face f (2c: c to c+1 along x; 2c+1: c to c+nx along z) once a step. */
function listFace(F, f) {
  if (F.fSeen[f] === F.stamp) return;
  F.fSeen[f] = F.stamp;
  F.faces.push(f);
}

function listFacesOf(F, w, c) {
  const { nx, nz } = w;
  const x = c % nx, z = (c - x) / nx;
  if (x + 1 < nx) listFace(F, 2 * c);
  if (x > 0) listFace(F, 2 * (c - 1));
  if (z + 1 < nz) listFace(F, 2 * c + 1);
  if (z > 0) listFace(F, 2 * (c - nx) + 1);
}

/** Layer of solids[k]. */
const layerOf = (w, i) => ((i / w.nx) | 0) % w.ny;

const cellOk = (m, id) => m === 0 || m === id;

/**
 * Move the top voxel of column `from` into column `to` (the first free cell from its bed or floor up to the giver's
 * top layer, open on the giver's side too). Returns the fill moved (0: none could go).
 */
function moveTop(F, w, from, to) {
  const e = F.head[from];
  if (e < 0) return 0;
  const { nx, ny, mat, solids } = w;
  const id = MAT.water;
  const k = F.ek[e];
  const i = solids[k];
  if (mat[i] !== id) {
    // (taken by something else since the survey: dropped from the list)
    F.head[from] = F.enext[e];
    return 0;
  }
  const yTop = layerOf(w, i);
  const xa = from % nx, za = (from - xa) / nx, xb = to % nx, zb = (to - xb) / nx;
  const wetTo = isWet(F, to);
  const y0 = wetTo ? F.bot[to] : floorOf(F, w, to, yTop + 1);
  const sea = w.seaMask;
  let j = -1;
  for (let y = Math.max(0, y0); y <= yTop && y < ny; y++) {
    const cb = xb + nx * (y + ny * zb);
    if (mat[cb] || (sea && sea[cb])) continue;
    if (!cellOk(mat[xa + nx * (y + ny * za)], id)) continue;
    j = cb;
    break;
  }
  if (j < 0) return 0;
  const fu = w.fuel[i];
  w.moveVoxel(i, j);
  solids[k] = j;
  // the giver: its next voxel its top
  F.head[from] = F.enext[e];
  F.vol[from] -= fu;
  if (F.head[from] < 0) {
    F.vol[from] = 0;
    F.floor[from] = F.bot[from];
    F.floorSeen[from] = F.stamp;
  } else F.top[from] = layerOf(w, solids[F.ek[F.head[from]]]);
  // the taker: the voxel its top (a dry column joins the field and its faces the list)
  const y = layerOf(w, j);
  if (!isWet(F, to)) {
    // (a column dried this step is in the wet list already)
    if (F.seen[to] !== F.stamp) F.wet.push(to);
    F.seen[to] = F.stamp;
    F.head[to] = -1;
    F.vol[to] = 0;
    F.top[to] = y;
    F.bot[to] = y;
    listFacesOf(F, w, to);
  }
  const h0 = F.head[to];
  F.enext[e] = h0;
  F.head[to] = e;
  if (h0 < 0 || y >= F.top[to]) F.top[to] = y;
  if (h0 < 0 || y < F.bot[to]) F.bot[to] = y;
  F.vol[to] += fu;
  return fu;
}

/** A column's bed layer, surface (m) and top layer, wet or dry (dry: its floor under `from`). */
function colOf(F, w, c, from, out) {
  if (isWet(F, c)) {
    out.wet = true;
    out.bed = F.bot[c];
    out.top = F.top[c];
    out.eta = (F.bot[c] + F.vol[c]) * w.h;
    // (covered: a solid right over its water, a hull, a floating thing, a roof: its surface is not free)
    const y1 = F.top[c] + 1;
    if (y1 < w.ny) {
      const x = c % w.nx, m = w.mat[x + w.nx * (y1 + w.ny * ((c - x) / w.nx))];
      out.cov = m !== 0 && m !== MAT.water;
    } else out.cov = true;
  } else {
    out.cov = false;
    const fl = floorOf(F, w, c, from);
    out.wet = false;
    out.bed = fl;
    out.top = fl - 1;
    out.eta = fl * w.h;
  }
  return out;
}

const A = { wet: false, bed: 0, top: 0, eta: 0, cov: false };
const B = { wet: false, bed: 0, top: 0, eta: 0, cov: false };

/** One sub-step over the listed faces: their discharges, what they carried, the voxels moved. */
function subStep(F, w, dts) {
  const { nx, ny, nz, mat } = w;
  const h = w.h, id = MAT.water;
  const n = RULES.manning, dbW = RULES.deadbandWet * h, dbD = RULES.deadbandDry * h, accMax = RULES.accMax;
  let driven = 0, moved = 0;
  const damp = Math.exp(-dts / RULES.bandDamp);
  const faces = F.faces;
  const n0 = faces.length;
  // 1. every face's discharge from the columns as they stand at the sub-step's start (all at once: a sweep that moved
  // water as it went would carry it along the sweep's own direction)
  for (let t = 0; t < n0; t++) {
    const f = faces[t];
    const c = f >> 1, alongZ = f & 1;
    const d = alongZ ? c + nx : c + 1;
    const q0 = alongZ ? F.qz[c] : F.qx[c];
    const wa = isWet(F, c), wb = isWet(F, d);
    let q = 0;
    if (wa || wb) {
      const from = Math.max(wa ? F.top[c] : -1, wb ? F.top[d] : -1) + 1;
      colOf(F, w, c, from, A);
      colOf(F, w, d, from, B);
      const ylo = Math.max(A.bed, B.bed), yhi = Math.max(A.top, B.top);
      // the layers open on both sides between the higher bed and the higher top
      let open = 0;
      const xa = c % nx, za = (c - xa) / nx, xb = d % nx, zb = (d - xb) / nx;
      for (let y = Math.max(0, ylo); y <= yhi && y < ny; y++) if (cellOk(mat[xa + nx * (y + ny * za)], id) && cellOk(mat[xb + nx * (y + ny * zb)], id)) open++;
      const hf = Math.min(Math.max(A.eta, B.eta) - ylo * h, open * h);
      if (hf > 1e-3) {
        const dEta = B.eta - A.eta;
        const db = wa && wb ? dbW : dbD;
        // (a covered column's water is under the pressure of the water round it, not lower: no head across its faces;
        // what goes under a lifted hull is the cellular spread's)
        const dd = A.cov || B.cov ? 0 : dEta > db ? dEta - db : dEta < -db ? dEta + db : 0;
        q = inertialFlux(q0, hf, dd, h, dts, n);
        // (two wet columns level within the dead band: what discharge is left dies away over bandDamp s, the water
        // settles rather than sloshing a voxel's height to and fro with no head to brake it)
        if (dd === 0 && wa && wb) q *= damp;
        // (only a wet column gives)
        if ((q > 0 && !wa) || (q < 0 && !wb)) q = 0;
        if (dd !== 0 && ((dd < 0 && wa) || (dd > 0 && wb))) driven++;
      }
    }
    let acc = q === 0 ? 0 : (alongZ ? F.az[c] : F.ax[c]) + (q * dts) / (h * h);
    if (acc > accMax) acc = accMax;
    else if (acc < -accMax) acc = -accMax;
    if (alongZ) (F.qz[c] = q), (F.az[c] = acc);
    else (F.qx[c] = q), (F.ax[c] = acc);
  }
  // 2. what each carried, as whole voxels (the faces taken forwards and backwards in turn)
  const back = (F.flip = !F.flip);
  for (let u = 0; u < n0; u++) {
    const f = faces[back ? n0 - 1 - u : u];
    const c = f >> 1, alongZ = f & 1;
    const d = alongZ ? c + nx : c + 1;
    let q = alongZ ? F.qz[c] : F.qx[c];
    let acc = alongZ ? F.az[c] : F.ax[c];
    if (acc < 1 - 1e-6 && acc > -1 + 1e-6) continue;
    let here = 0, blocked = false;
    for (let m = 0; m < RULES.maxMovesPerFace; m++) {
      if (acc >= 1 - 1e-6) {
        const fu = moveTop(F, w, c, d);
        if (!fu) {
          blocked = !isWet(F, d) || F.top[d] < F.top[c];
          break;
        }
        acc -= fu;
        here++;
      } else if (acc <= -1 + 1e-6) {
        const fu = moveTop(F, w, d, c);
        if (!fu) {
          blocked = !isWet(F, c) || F.top[c] < F.top[d];
          break;
        }
        acc += fu;
        here++;
      } else break;
    }
    // (no room on the other side for what it carried though its water is lower: a hull or a floating thing over the
    // column, a wall: the face is shut, it carries nothing and its water stands. Water as high on both sides (the bulk
    // of a pond running out) keeps its discharge: its voxels move when the water ahead has gone down)
    if (blocked && !here) q = acc = 0;
    moved += here;
    if (alongZ) (F.qz[c] = q), (F.az[c] = acc);
    else (F.qx[c] = q), (F.ax[c] = acc);
    // (the water that crossed carries its momentum on to the next face the same way: a front runs on over the
    // dry floor at the speed it came with, slowed by its friction, rather than waiting for a voxel's head to build)
    if (here && q !== 0) {
      const to = q > 0 ? d : c;
      const x2 = to % nx, z2 = (to - x2) / nx;
      let nf = -1;
      if (q > 0) nf = alongZ ? (z2 + 1 < nz ? 2 * to + 1 : -1) : x2 + 1 < nx ? 2 * to : -1;
      else nf = alongZ ? (z2 > 0 ? 2 * (to - nx) + 1 : -1) : x2 > 0 ? 2 * (to - 1) : -1;
      if (nf >= 0) {
        const arr = nf & 1 ? F.qz : F.qx, cn = nf >> 1, qc = q * RULES.carry;
        if ((q > 0 && arr[cn] < qc) || (q < 0 && arr[cn] > qc)) arr[cn] = qc;
        listFace(F, nf);
      }
    }
  }
  return { driven, moved };
}

/** The columns' velocities from their faces (m/s), capped by the shallow wave speed; the moving list. */
function velocities(F, w) {
  const { nx, nz } = w;
  const h = w.h, cap = RULES.capFroude;
  for (const c of F.moving) F.u[c] = F.v[c] = 0;
  F.moving.length = 0;
  // each wet column's discharge (the mean of its two faces each way, m²/s) into qcx, qcz
  const qcx = (F.qcx ??= new Float32Array(F.C)), qcz = (F.qcz ??= new Float32Array(F.C));
  for (const c of F.wet) {
    if (!isWet(F, c)) continue;
    const x = c % nx, z = (c - x) / nx;
    qcx[c] = ((x > 0 ? F.qx[c - 1] : 0) + (x + 1 < nx ? F.qx[c] : 0)) / 2;
    qcz[c] = ((z > 0 ? F.qz[c - nx] : 0) + (z + 1 < nz ? F.qz[c] : 0)) / 2;
  }
  // the velocity: the discharge over the depth across the column and its eight neighbours (the voxels' steps make a
  // single column's flow jump; the 3 × 3 mean is the current a body a metre across feels)
  let vmax = 0;
  for (const c of F.wet) {
    if (!isWet(F, c)) continue;
    const d = F.vol[c] * h;
    if (d < 0.5 * h) continue;
    const x = c % nx, z = (c - x) / nx;
    let sx = 0, sz = 0, sd = 0;
    for (let oz = -1; oz <= 1; oz++)
      for (let ox = -1; ox <= 1; ox++) {
        const xx = x + ox, zz = z + oz;
        if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue;
        const n = xx + nx * zz;
        if (!isWet(F, n)) continue;
        sx += qcx[n];
        sz += qcz[n];
        sd += F.vol[n] * h;
      }
    let u = sx / sd, v = sz / sd;
    const sp = Math.hypot(u, v), lim = cap * Math.sqrt(G * d);
    if (sp > lim) (u *= lim / sp), (v *= lim / sp);
    if (Math.hypot(u, v) < RULES.still) continue;
    F.u[c] = u;
    F.v[c] = v;
    F.moving.push(c);
    vmax = Math.max(vmax, Math.hypot(u, v));
  }
  return vmax;
}

/** Is every wet column's surface within the dead band of its neighbours' (and of a dry neighbour's floor)? */
function level(F, w) {
  const { nx, nz } = w;
  const h = w.h, dbW = RULES.deadbandWet * h + 1e-6, dbD = RULES.deadbandDry * h + 1e-6;
  for (const c of F.wet) {
    if (!isWet(F, c)) continue;
    const eta = (F.bot[c] + F.vol[c]) * h;
    const x = c % nx, z = (c - x) / nx;
    for (let k = 0; k < 4; k++) {
      const xx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), zz = z + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue;
      const n = xx + nx * zz;
      if (isWet(F, n)) {
        if (Math.abs((F.bot[n] + F.vol[n]) * h - eta) > dbW) return false;
      } else if (eta - floorOf(F, w, n, F.top[c] + 1) * h > dbD) return false;
    }
  }
  return true;
}

/** The bodies asleep in the water where it now runs (the rigid bodies' world, the worlds sim/waterBody.js waterForces serves): woken, so the current carries them. */
function wakeBodies(F, w) {
  const h = w.h;
  const worlds = w._physicsWorld ? [w._physicsWorld, ...(w.waterWorlds ?? [])] : (w.waterWorlds ?? []);
  for (const pw of worlds)
    for (const b of pw.bodies ?? []) {
      if (!b.sleeping || !(b.submerged > 0)) continue;
      const cx = Math.floor(b.pos[0] / h), cz = Math.floor(b.pos[2] / h);
      if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) continue;
      const c = cx + w.nx * cz;
      if (Math.hypot(F.u[c], F.v[c]) >= RULES.wakeFlow) b.wake();
    }
}

function sleep(F, w) {
  for (const c of F.moving) F.u[c] = F.v[c] = 0;
  F.moving.length = 0;
  for (const f of F.faces) {
    const c = f >> 1;
    if (f & 1) (F.qz[c] = 0), (F.az[c] = 0);
    else (F.qx[c] = 0), (F.ax[c] = 0);
  }
  F.awake = false;
  F.sleepUntil = (w.time ?? 0) + RULES.idleSurvey;
}

/**
 * One step of the voxel water's flow (after sim/simulation.js structure). movers: its list of indices into w.solids
 * (every free liquid among them), or null to look at all the solids. Returns the stats.
 */
export function stepVoxelFlow(sim, dt, movers = null) {
  const w = sim.world ?? sim;
  if (!w.mat || !(dt > 0) || w.voxelFlowOff) return null;
  const t0 = performance.now();
  const F = stateOf(w);
  const S = F.stats;
  S.steps++;
  if (!F.awake && (w.time ?? 0) < F.sleepUntil) {
    S.last = performance.now() - t0;
    S.ms = S.ms * 0.95 + S.last * 0.05;
    return S;
  }
  if (w.listDirty) w.rebuildLists();
  survey(F, w, movers);
  S.wet = F.wet.length;
  if (!F.wet.length || F.wet.length > RULES.maxColumns) {
    if (F.wet.length) S.skipped++;
    sleep(F, w);
    S.last = performance.now() - t0;
    S.ms = S.ms * 0.95 + S.last * 0.05;
    return S;
  }
  // (asleep: a look whether anything is off level before the faces are stepped; a level pond goes back to sleep)
  if (!F.awake && level(F, w)) {
    sleep(F, w);
    S.last = performance.now() - t0;
    S.ms = S.ms * 0.95 + S.last * 0.05;
    return S;
  }
  // the faces of the wet columns (those of last step's not listed again: still)
  const last = F.faces;
  F.faces = F.lastFaces;
  F.faces.length = 0;
  F.lastFaces = last;
  for (let t = 0; t < F.wet.length; t++) listFacesOf(F, w, F.wet[t]);
  for (const f of last)
    if (F.fSeen[f] !== F.stamp) {
      const c = f >> 1;
      if (f & 1) (F.qz[c] = 0), (F.az[c] = 0);
      else (F.qx[c] = 0), (F.ax[c] = 0);
    }
  // sub-steps by the deepest water's wave speed
  let dmax = 0;
  for (const c of F.wet) dmax = Math.max(dmax, F.vol[c] * w.h);
  const lim = (RULES.cfl * w.h) / Math.sqrt(G * Math.max(w.h, dmax));
  const nSub = Math.min(RULES.maxSub, Math.max(1, Math.ceil(dt / lim)));
  const dts = dt / nSub;
  let driven = 0, moved = 0;
  for (let s = 0; s < nSub; s++) {
    const r = subStep(F, w, dts);
    driven += r.driven;
    moved += r.moved;
  }
  const vmax = velocities(F, w);
  if (moved) {
    if (w.lazyDerived) w.derivedDirty = true;
    else w.updateDerived?.();
  }
  F.awake = true;
  if (vmax >= RULES.wakeFlow) wakeBodies(F, w);
  if (!driven && !moved && vmax < RULES.still) sleep(F, w);
  S.faces = F.faces.length;
  S.sub = nSub;
  S.moved = moved;
  S.maxSpeed = vmax;
  S.last = performance.now() - t0;
  S.ms = S.ms * 0.95 + S.last * 0.05;
  return S;
}

/** The voxel water's velocity at (x, z) added to out ([vx, vz], m/s): nothing where it is still or dry. */
export function voxelFlowAt(w, x, z, out = [0, 0]) {
  const F = w.voxelFlow;
  if (!F?.awake || !F.moving.length) return out;
  const h = w.h, cx = Math.floor(x / h), cz = Math.floor(z / h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return out;
  const c = cx + w.nx * cz;
  out[0] += F.u[c];
  out[1] += F.v[c];
  return out;
}
