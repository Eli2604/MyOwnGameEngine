import { MATERIALS, MAT } from './materials.js';

/**
 * Water running off the ground (PLAN3 CX): the rain the ground cannot take up runs downhill as a
 * sheet, gathers into rills and streams in the hollows and valleys, and runs into the ponds, the
 * rivers and the sea; on loose ground a heavy flow picks up earth and carries it down as a
 * mudflow, dropping it where the slope eases and the flow slows.
 *
 * It works on the rain water's own field (sim/rainPuddles.js PuddleField: a depth of water per
 * voxel column over the ground it lies on), a heightfield on the world's column grid, stepped on
 * the puddles' schedule (4 times a second at most; nothing at all while it is dry):
 *
 *  - The flow: the local inertial form of the shallow-water equations (Bates, Horritt and Fewtrell
 *    2010, LISFLOOD-FP), a discharge per metre q on every face between two columns:
 *      q ← (q − g·h_f·Δt·∂η/∂x) / (1 + g·Δt·n²·|q| / h_f^(7/3))
 *    η the water's surface (ground + depth), h_f the depth of water over the higher of the two
 *    grounds, n Manning's roughness of the ground (paving 0.015, bare ground 0.03, grass 0.045).
 *    It is stable for Δt ≤ 0.7·Δx / √(g·d_max): the step is cut into as many as that needs. No
 *    face carries more than critical flow (h_f·√(g·h_f): a step of the voxel ground is a weir),
 *    and no column gives more than it holds (the outflows scaled down): the volume is conserved
 *    exactly. The speed in a column is q / d (its two faces' mean, each way): a sheet a millimetre
 *    deep hardly moves, a stream 5 cm deep on a 1:5 slope runs at ~1 m/s.
 *  - The ponds, rivers and the sea (a column whose top is water, or under the sea's level) take
 *    what runs in and give nothing back: their water is the voxels' (handOff: a voxel's worth of
 *    it becomes a water voxel on the pond: sim/water.js run-off), the sea's is the sea.
 *  - The world's edge (an open field: the land goes on past it): what reaches it runs on out at
 *    its normal depth (Manning: q = d^(5/3)·√S / n, S the slope down to the edge, at least 0.2 %
 *    on the flat; none where the ground rises to the edge, a rim).
 *  - Earth (sediment): the flow's shear on the ground, τ = ρ·g·d·S (S the slope of its surface), over the
 *    ground's own critical shear (loose soil ~2 Pa, sand ~0.4, turf held by its roots ~15,
 *    gravel ~8; rock and paving not at all) lets it carry earth up to a share by volume
 *    C = min(0.55, 0.06·(τ − τc)) of its water: it picks it up where it carries less, at
 *    E = k·(τ − τc)·(1 − c/C) (Partheniades; k = 5·10⁻⁵ m/(s·Pa) for loose soil: a cloudburst on
 *    a bare 1:2 slope cuts ~0.2 m in twenty minutes), carries it with the water, and lets it settle where it carries more (the
 *    slope eases, the stream spreads, the water stands): settling at ~1 cm/s. A flow carrying
 *    more than a fifth of earth is a mudflow. Earth taken from a column a voxel's worth at a time
 *    lowers the ground a voxel (the top voxel removed); earth laid down a voxel's worth is a
 *    voxel of mud on top.
 */
export const RUNOFF = {
  g: 9.81,
  cfl: 0.7,
  maxSub: 24, // sub-steps a step at most (a world of deep water: it runs slower than real time rather than blowing up)
  wet: 1e-6, // m: a column with less is dry
  edgeSlope: 0.002, // the slope assumed past an open world's edge
  // earth
  maxConc: 0.55, // the most earth a flow carries (by volume)
  mudConc: 0.2, // a mudflow from here on
  kCap: 0.06, // 1/Pa: the share of earth a flow can carry, by its shear over the ground's threshold
  kErode: 5e-5, // m/(s·Pa): how fast a flow under its capacity takes up earth, by its excess shear (Partheniades)
  settle: 0.01, // m/s: the earth's settling speed out of a flow over its capacity
  maxVoxels: 120, // voxels changed a step at most (the rest waits)
};

/** Manning's n by the ground (s/m^⅓). */
export const ROUGHNESS = { paved: 0.015, grass: 0.045, plants: 0.06, bare: 0.03 };

/**
 * The ground's resistance to a flow taking it away: τc (Pa) its critical shear, and how readily
 * (erodibility, 0: not at all). Loose soil and mud, ash, sand, then gravel and turf.
 */
export const ERODE = {
  soil: { tc: 2, k: 1 },
  mud: { tc: 1.2, k: 1.3 },
  tephra: { tc: 1.5, k: 1.2 },
  ash: { tc: 0.6, k: 1.5 },
  grass: { tc: 15, k: 0.6 },
  beachSand: { tc: 0.4, k: 0.8 },
  quarrySand: { tc: 0.6, k: 0.7 },
  whiteSand: { tc: 0.4, k: 0.8 },
  blackSand: { tc: 0.5, k: 0.8 },
  desertSand: { tc: 0.3, k: 0.9 },
  pebbles: { tc: 8, k: 0.3 },
  leaves: { tc: 3, k: 0.5 },
  needles: { tc: 3, k: 0.5 },
};

/** Per column: Manning's n and the ground's resistance (after the field's layout). */
export function layoutGround(P, w) {
  const n = P.depth.length;
  P.rough ??= new Float32Array(n);
  P.tc ??= new Float32Array(n);
  P.erod ??= new Float32Array(n);
  for (let c = 0; c < n; c++) groundAt(P, w, c);
}

const PAVED = new Set(['concrete', 'brick', 'stone', 'ashlar', 'tiles', 'basalt', 'bedrock', 'sandstone', 'steel', 'deckSteel', 'aluminium', 'hillRock', 'sinter', 'coral', 'glacierIce']);
function groundAt(P, w, c) {
  const i = P.top[c];
  const name = i >= 0 && w.mat[i] ? MATERIALS[w.mat[i]].name : 'soil';
  P.rough[c] = PAVED.has(name) ? ROUGHNESS.paved : name === 'grass' ? ROUGHNESS.grass : ROUGHNESS.bare;
  const E = ERODE[name];
  P.tc[c] = E ? E.tc : 0;
  P.erod[c] = E ? E.k : 0;
}

/** The arrays the flow keeps, made on its first use. */
function arrays(P) {
  if (P.qx) return;
  const n = P.depth.length;
  P.qx = new Float32Array(n); // m²/s across the face between c and c + 1 (+: towards c + 1)
  P.qz = new Float32Array(n); // between c and c + nx
  P.vx = new Float32Array(n); // m/s in the column (for the earth and for drawing it)
  P.vz = new Float32Array(n);
  P.sed = new Float32Array(n); // m of earth carried in the column's water (its volume over the column's area)
  P.dz = new Float32Array(n); // m of earth taken from (+) or laid on (−) the column, short of a voxel
  P.scale = new Float32Array(n);
  P.conc = new Float32Array(n);
  P.edge = new Float32Array(n); // m²/s run out over the world's edge (an open field)
  P.ledger ??= { offEdge: 0, toSea: 0, toPond: 0, boiled: 0, eroded: 0, laid: 0 }; // (the world's: sim/openWater.js ledgerOf)
}

/** The box of columns with water (and one round it), or null: the flow looks only there. */
function wetBox(P) {
  const { nx, nz, depth } = P;
  let x0 = nx, z0 = nz, x1 = -1, z1 = -1, dmax = 0;
  for (let cz = 0; cz < nz; cz++) {
    const row = nx * cz;
    for (let cx = 0; cx < nx; cx++) {
      const d = depth[row + cx];
      if (d <= RUNOFF.wet) continue;
      if (cx < x0) x0 = cx;
      if (cx > x1) x1 = cx;
      if (cz < z0) z0 = cz;
      if (cz > z1) z1 = cz;
      if (d > dmax) dmax = d;
    }
  }
  if (x1 < 0) return null;
  return { x0: Math.max(0, x0 - 1), z0: Math.max(0, z0 - 1), x1: Math.min(nx - 1, x1 + 1), z1: Math.min(nz - 1, z1 + 1), dmax };
}

/**
 * dt s of the flow: as many stable sub-steps as it needs. Returns the sub-steps taken (0: dry).
 */
export function flowSheet(P, dt) {
  arrays(P);
  const B = wetBox(P);
  if (!B) {
    P.flowing = false;
    return 0;
  }
  const dSub = (RUNOFF.cfl * P.h) / Math.sqrt(RUNOFF.g * Math.max(B.dmax, 0.005));
  const n = Math.min(RUNOFF.maxSub, Math.max(1, Math.ceil(dt / dSub)));
  const sub = dt / n;
  const sedOn = P.sedAny;
  for (let s = 0; s < n; s++) subStep(P, sub, B, sedOn);
  P.flowing = true;
  return n;
}

/** The discharge across one face (m²/s, + from a to b): the local inertial step, limited to critical flow. */
function faceQ(q, ea, eb, za, zb, na, nb, dt, h, sa, sb) {
  const hf = (ea > eb ? ea : eb) - (za > zb ? za : zb);
  if (hf <= RUNOFF.wet) return 0;
  const g = RUNOFF.g;
  const nn = 0.5 * (na + nb);
  q = (q - g * hf * dt * ((eb - ea) / h)) / (1 + (g * dt * nn * nn * (q < 0 ? -q : q)) / (hf * hf * Math.cbrt(hf)));
  // (no more than critical flow: over a voxel's step it pours as over a weir)
  const qc = hf * Math.sqrt(g * hf);
  if (q > qc) q = qc;
  else if (q < -qc) q = -qc;
  // (a pond, a river, the sea take what runs in and give nothing back)
  if ((q > 0 && sa) || (q < 0 && sb)) return 0;
  return q;
}

function subStep(P, dt, B, sedOn) {
  const { nx, nz, h, depth, base, sink, qx, qz, rough, scale, sed, conc, edge } = P;
  const { x0, z0, x1, z1 } = B;
  const wet = RUNOFF.wet;
  const open = !!P.open;
  // 1. the discharge across each face from the slope of the water's surface
  for (let cz = z0; cz <= z1; cz++) {
    const row = nx * cz;
    for (let cx = x0; cx <= x1; cx++) {
      const c = row + cx;
      const dc = depth[c];
      const ec = base[c] + dc;
      if (cx + 1 < nx) {
        const j = c + 1;
        qx[c] = dc <= wet && depth[j] <= wet ? 0 : faceQ(qx[c], ec, base[j] + depth[j], base[c], base[j], rough[c], rough[j], dt, h, sink[c], sink[j]);
      } else qx[c] = 0;
      if (cz + 1 < nz) {
        const j = c + nx;
        qz[c] = dc <= wet && depth[j] <= wet ? 0 : faceQ(qz[c], ec, base[j] + depth[j], base[c], base[j], rough[c], rough[j], dt, h, sink[c], sink[j]);
      } else qz[c] = 0;
      // over an open field's edge: it runs on at its normal depth
      if (open && dc > wet && !sink[c] && (cx === 0 || cz === 0 || cx === nx - 1 || cz === nz - 1)) {
        // (the ground going on past the edge as it comes to it: falling, flat (a gentle fall
        // assumed), or rising (the edge a rim: nothing runs out over it))
        let q = 0;
        const out = (inner) => {
          const S = (base[inner] - base[c]) / h;
          if (S > -0.001) q += Math.sqrt(Math.min(1, Math.max(RUNOFF.edgeSlope, S)));
        };
        if (cx === 0) out(c + 1);
        if (cx === nx - 1) out(c - 1);
        if (cz === 0) out(c + nx);
        if (cz === nz - 1) out(c - nx);
        edge[c] = (q * Math.pow(dc, 5 / 3)) / rough[c];
      } else edge[c] = 0;
    }
  }
  // 2. no column gives more than it holds: its outflows scaled down
  const k = dt / h;
  for (let cz = z0; cz <= z1; cz++) {
    const row = nx * cz;
    for (let cx = x0; cx <= x1; cx++) {
      const c = row + cx;
      let out = edge[c];
      const a = qx[c], b = qz[c];
      if (a > 0) out += a;
      if (b > 0) out += b;
      if (cx > 0 && qx[c - 1] < 0) out -= qx[c - 1];
      if (cz > 0 && qz[c - nx] < 0) out -= qz[c - nx];
      const vol = out * k; // m of depth
      const d = depth[c];
      scale[c] = vol > d ? d / vol : 1;
      if (sedOn) conc[c] = d > wet ? Math.min(1, sed[c] / d) : 0;
    }
  }
  // 3. move the water (and the earth it carries) across the faces
  let off = 0;
  for (let cz = z0; cz <= z1; cz++) {
    const row = nx * cz;
    for (let cx = x0; cx <= x1; cx++) {
      const c = row + cx;
      let q = qx[c];
      if (q !== 0) {
        const j = c + 1;
        q *= scale[q > 0 ? c : j];
        qx[c] = q;
        const m = q * k; // m of depth from c to j
        depth[c] -= m;
        depth[j] += m;
        if (sedOn) {
          const s = m * conc[q > 0 ? c : j];
          sed[c] -= s;
          sed[j] += s;
        }
      }
      q = qz[c];
      if (q !== 0) {
        const j = c + nx;
        q *= scale[q > 0 ? c : j];
        qz[c] = q;
        const m = q * k;
        depth[c] -= m;
        depth[j] += m;
        if (sedOn) {
          const s = m * conc[q > 0 ? c : j];
          sed[c] -= s;
          sed[j] += s;
        }
      }
      if (edge[c] > 0) {
        const m = edge[c] * scale[c] * k;
        depth[c] -= m;
        off += m;
        if (sedOn) sed[c] -= m * conc[c];
      }
    }
  }
  if (off) P.ledger.offEdge += off * h * h * 1000;
  for (let cz = z0; cz <= z1; cz++) {
    const row = nx * cz;
    for (let cx = x0; cx <= x1; cx++) {
      const c = row + cx;
      if (depth[c] < 0) depth[c] = 0;
      if (sedOn && sed[c] < 0) sed[c] = 0;
    }
  }
}

/** The speed of the water in each wet column (m/s, each way), from its faces' discharge. */
export function velocities(P) {
  const { nx, nz, depth, qx, qz, vx, vz } = P;
  if (!qx) return;
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      const c = cx + nx * cz;
      const d = depth[c];
      if (d < 1e-4) {
        vx[c] = vz[c] = 0;
        continue;
      }
      const a = 0.5 * (qx[c] + (cx > 0 ? qx[c - 1] : 0));
      const b = 0.5 * (qz[c] + (cz > 0 ? qz[c - nx] : 0));
      vx[c] = a / d;
      vz[c] = b / d;
    }
}

/**
 * The earth: picked up where the flow can carry more than it does, laid down where it carries
 * more than it can (t: the step, s). Then a voxel's worth taken or laid changes the ground.
 */
export function stepEarth(P, w, t) {
  if (!P.qx) return;
  // (once a second: the earth moves slowly against the water)
  P.earthAcc = (P.earthAcc ?? 0) + t;
  if (P.earthAcc < 1 && !P.earthNow) return;
  t = P.earthAcc;
  P.earthAcc = 0;
  velocities(P);
  const { nx, nz, h, depth, tc, erod, sed, dz } = P;
  const R = RUNOFF;
  let any = false;
  for (let c = 0; c < depth.length; c++) {
    const d = depth[c];
    if (d < 1e-4) {
      // dried up: what it carried is left lying there
      if (sed[c] > 0) {
        dz[c] -= sed[c];
        P.ledger.laid += sed[c] * h * h;
        sed[c] = 0;
      }
      continue;
    }
    // (a sheet too thin to stir anything, carrying nothing: as it was)
    if (!(sed[c] > 0) && (!erod[c] || 1000 * R.g * d < tc[c])) continue;
    // the slope of the water's surface (each way, over the column's neighbours)
    const cx = c % nx, cz = (c - cx) / nx;
    const a = cx > 0 ? c - 1 : c, b = cx < nx - 1 ? c + 1 : c;
    const e = cz > 0 ? c - nx : c, f = cz < nz - 1 ? c + nx : c;
    const sx = (P.base[b] + depth[b] - P.base[a] - depth[a]) / ((b - a) * h);
    const sz = (P.base[f] + depth[f] - P.base[e] - depth[e]) / (((f - e) / nx) * h);
    const tau = 1000 * R.g * d * Math.min(1, Math.hypot(sx, sz));
    const ex = Math.max(0, tau - (tc[c] || 1e9));
    const cap = Math.min(R.maxConc, R.kCap * ex);
    const conc = sed[c] / d;
    if (conc < cap && erod[c] > 0) {
      const e = Math.min(R.kErode * erod[c] * ex * (1 - conc / cap) * t, (cap - conc) * d);
      sed[c] += e;
      dz[c] += e;
      P.ledger.eroded += e * h * h;
      any = true;
    } else if (conc > cap) {
      const s = Math.min(sed[c] - cap * d, (conc - cap) * Math.min(d, R.settle * t));
      sed[c] -= s;
      dz[c] -= s;
      P.ledger.laid += s * h * h;
      any = true;
    }
    if (sed[c] > 0) any = true;
  }
  P.sedAny = any;
  // the mud on the ground where a mudflow runs (sim/mud.js)
  const M = w.mud;
  if (M?.m?.length === depth.length)
    for (let c = 0; c < depth.length; c++) {
      if (!M.ground[c] || depth[c] < 1e-3) continue;
      const k = sed[c] / depth[c] / R.mudConc;
      if (k > 0.2 && M.m[c] < k) {
        M.m[c] = Math.min(1, k);
        M.version++;
      }
    }
  groundChanges(P, w);
}

/** A voxel's worth of earth taken from a column: its top voxel gone; laid on it: a voxel of mud. */
function groundChanges(P, w) {
  const { nx, h, dz, top, base } = P;
  const { mat } = w;
  const ny = w.ny;
  let n = 0;
  for (let c = 0; c < dz.length && n < RUNOFF.maxVoxels; c++) {
    const d = dz[c];
    if (d > -h && d < h) continue;
    const i = top[c];
    if (i < 0) {
      dz[c] = 0;
      continue;
    }
    const y = Math.floor(i / nx) % ny;
    if (d >= h) {
      // washed away: the top voxel goes (if it is earth, and something is under it)
      if (!P.erod[c] || y <= 0 || !mat[i - nx]) {
        dz[c] = Math.min(d, h * 0.99);
        continue;
      }
      w.clearVoxel(i);
      dz[c] -= h;
      top[c] = i - nx;
      base[c] -= h;
      n++;
    } else {
      // laid down: a voxel of mud on top (room for it)
      if (y + 1 >= ny || mat[i + nx]) {
        dz[c] = Math.max(d, -h * 0.99);
        continue;
      }
      w.setVoxel(i + nx, MAT.mud, { temp: w.ambient, variation: 0.1 });
      dz[c] += h;
      top[c] = i + nx;
      base[c] += h;
      n++;
    }
    P.groundV = (P.groundV ?? 0) + 1;
    groundAt(P, w, c);
  }
  if (n) P.version++;
  return n;
}

/**
 * The water that ran into a pond, a river, the sea this step: into the pond's voxels (a voxel's
 * worth becomes a water voxel on it: sim/water.js run-off), the sea takes it, lava boils it off.
 */
export function handOff(P, w) {
  const { nx, ny } = w;
  const { depth, sink, top, h } = P;
  const area = h * h * 1000; // kg per m of depth
  let any = false;
  for (let c = 0; c < depth.length; c++) {
    if (!sink[c]) continue;
    const d = depth[c];
    if (d <= 0) continue;
    const kg = d * area;
    const i = top[c];
    if (P.seaSink?.[c] || i < 0) {
      depth[c] = 0;
      if (P.sed) P.sed[c] = 0;
      P.ledger.toSea += kg;
      continue;
    }
    if (w.mat[i] !== MAT.water) {
      if (w.mat[i] && w.temp[i] > 100) {
        // (lava, a hot liquid: it boils off)
        depth[c] = 0;
        P.ledger.boiled += kg;
        if (w.steam && w.faceAir) w.steam[w.faceAir[i]] += kg;
      } else {
        // (the water there has gone since the field's layout, a flood's sheet handed back: the
        // ground again, till the layout catches up)
        P.sink[c] = 0;
        P.liquid[c] = 0;
      }
      continue;
    }
    depth[c] = 0;
    if (P.sed) P.sed[c] = 0;
    const y = Math.floor(i / nx) % ny;
    w.runoff[c] += kg;
    (w.runoffY ??= new Int16Array(nx * w.nz))[c] = y;
    P.ledger.toPond += kg;
    any = true;
  }
  return any;
}

/**
 * Where water would run on a height grid (the Terrain editor's map): the area draining through
 * each cell (m²), by the steepest way down from each (D8), the highest cells first. H: heights,
 * nx × nz cells of `cell` m. → Float32Array of contributing areas.
 */
export function flowAccumulation(H, nx, nz, cell) {
  const n = nx * nz;
  const acc = new Float32Array(n).fill(cell * cell);
  const order = Array.from({ length: n }, (_, k) => k).sort((a, b) => H[b] - H[a]);
  for (const c of order) {
    const cx = c % nx, cz = (c - cx) / nx;
    let best = -1, drop = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const x = cx + dx, z = cz + dz;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        const j = x + nx * z;
        const s = (H[c] - H[j]) / (dx && dz ? Math.SQRT2 : 1);
        if (s > drop) (drop = s), (best = j);
      }
    if (best >= 0) acc[best] += acc[c];
  }
  return acc;
}

/**
 * The low ground a body of water floods when it rises by `rise` m (the Terrain editor's map):
 * spreading out from the water (W: its level per cell, NaN for none), each dry cell takes the raised
 * level of the water nearest it and is flooded if its ground lies under that; the flood spreads
 * on only through flooded cells. → Uint8Array (1: flooded).
 */
export function floodZone(H, W, nx, nz, rise) {
  const n = nx * nz;
  const out = new Uint8Array(n);
  const lvl = new Float32Array(n).fill(NaN);
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  for (let c = 0; c < n; c++)
    if (W[c] === W[c]) {
      lvl[c] = W[c] + rise;
      q[qt++] = c;
    }
  while (qh < qt) {
    const c = q[qh++];
    const cx = c % nx, cz = (c - cx) / nx;
    for (let e = 0; e < 4; e++) {
      const x = cx + (e === 0 ? 1 : e === 1 ? -1 : 0), z = cz + (e === 2 ? 1 : e === 3 ? -1 : 0);
      if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
      const j = x + nx * z;
      if (lvl[j] === lvl[j]) continue; // (reached already: by water nearer it)
      lvl[j] = lvl[c];
      if (H[j] >= lvl[c]) continue;
      out[j] = 1;
      q[qt++] = j;
    }
  }
  return out;
}
