import { readPublicJson } from '../files/publicFiles.js';

/**
 * The ground's contact image (FEAT-246): what every rigged thing presses into the ground, drawn as one
 * image of the soil level seen from below. Not a stamp per kind of foot: a foot, a hoof, a paw, a cart's
 * wheel, a ball, a crate's base, a body lying or dragged are all parts touching the ground, each drawn
 * into the image by its shape, and the engine applies the image to whatever lies there by that
 * surface's own rules (sim/groundMarks.js applyContactImage: snow packed and ploughed, soft ground
 * pressed with its berms, grass laid flat, a wet road darkened, dust kicked up; the Rig's ground view,
 * rig/groundView.js, the same rules on its own bed).
 *
 * **The image**: square, `size` texels a side of `cell` m (the ground marks' cell: a texel is a field
 * cell, so applying it is one to one), framed on the world's grid round what it draws. Per texel:
 *   p      the pressure (Pa): the part's share of the weight over its area (what it carries, what is
 *          hitched to it, a rider: their share too)
 *   tr     the traction (Pa): the horizontal stress it puts into the ground (a horse pulling a cart, a
 *          man pushing a crate: the other's resistance through his feet; slip sinkage presses deeper)
 *   slip   m/s: how fast its bottom moves over the ground (planted ~0, a rolling wheel ~0 while it
 *          moves, a sliding crate its speed)
 *   vx, vz the part's motion (m/s: the way a ploughing part heaps what it pushes)
 *   part   which part (its index in `contacts` + 1: the one pressing hardest there)
 * "Seen from below": only what is at the soil level is in it; the parts above the band are not.
 *
 * **A part** (a contact): { shape: 'ellipse' | 'box' (x, z, yaw, L along, W across) | 'disc' (x, z, r) |
 * 'capsule' (ax, az, bx, bz, r) | 'points' (pts [x, z, …], np: a model's own vertices at the ground),
 * load (N), pressure (Pa: its own, instead of load / area: a tyre's patch swept over its run), traction (N), bias (−1 heel … +1 toe: the load along it), slip, vx, vz, rolling, print (a
 * sole's print kept: { shape, L, W, tread, groove, side, heel, toe, scuff }), S (the surface under it),
 * by (who) }.
 *
 * **The loads** (shareLoads): bodies ({ id, mass, contacts }) and links between them: carry (a rider's
 * weight onto his horse), hitch (a cart's tongue weight onto the horse, and its rolling resistance
 * pulled through the horse's feet), push (a crate's sliding friction pushed through the man's feet),
 * pull. Each body's weight, less what it hands on, shared over its parts on the ground.
 *
 * Its numbers (the cell, the band, the surfaces' rules, the soils of the Rig's ground view) are the
 * file public/library/ground/contact.json (GC here), not code. Pure: no world, no three.js.
 */

export const GROUND_CONTACT_FILE = 'library/ground/contact.json';
export const GROUND_CONTACT_KIND = 'fireSim.groundContact';
export const SHAPES = ['ellipse', 'box', 'disc', 'capsule', 'points'];
export const G = 9.81;

/** The file read and checked (throws with the reason). */
export function readGroundContact(d) {
  if (!d || d.kind !== GROUND_CONTACT_KIND) throw new Error(`Not a ground contact file (kind ${JSON.stringify(d?.kind ?? null)})`);
  for (const k of ['image', 'load', 'surfaces', 'soils', 'strips']) if (!d[k] || typeof d[k] !== 'object') throw new Error(`${GROUND_CONTACT_FILE}: no ${k}`);
  const I = d.image;
  if (!(I.cell > 0) || !(I.size >= 8) || I.size % 2) throw new Error(`${GROUND_CONTACT_FILE}: image.cell > 0 and an even image.size ≥ 8`);
  return d;
}
/** The numbers (public/library/ground/contact.json), read before anything uses them. */
export const GC = readGroundContact(await readPublicJson(GROUND_CONTACT_FILE));

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ------------------------------------------------------------------ the surfaces' rules (shared by the world and the Rig's bed) */

/** The density (kg/m³) snow is packed to under a pressure p (Pa): from fresh snow's towards rhoMax (a ball ~110, a boot ~390, a hoof or a tyre ~540); denser snow is not packed by it. */
export function snowTarget(p, R = GC.surfaces.snow) {
  return R.rhoMax - (R.rhoMax - R.rhoFresh) * Math.exp(-Math.max(0, p) / R.p0);
}
/**
 * A snow column (d m deep, rho kg/m³) pressed at pe Pa: packed to snowTarget(pe) where it is less dense
 * (its mass kept: thinner); and where a sole, a hoof or a paw lands (landing: a part with a print), its
 * top layer (skin m) compressed and sheared further towards skinMax by its pressure (over pSkin), even
 * where the column is already as dense as that pressure packs it: firm, settled or trodden snow still
 * takes a print a few mm deep, fresh powder over it a deeper one; a ball, a wheel, a crate (no print)
 * pack only what is softer than their pressure packs it. → { d, rho } (mass kept), or null: no change.
 */
export function snowPress(d, rho, pe, landing = false, R = GC.surfaces.snow) {
  if (!(d > 0) || !(pe > 0)) return null;
  const m = d * rho;
  const r = Math.max(rho, snowTarget(pe, R));
  let nd = m / r;
  if (landing && R.skin > 0) {
    const rs = r + (R.skinMax - r) * (1 - Math.exp(-pe / R.pSkin));
    if (rs > r) nd -= Math.min(R.skin, nd) * (1 - r / rs);
  }
  return nd < d - 1e-6 ? { d: nd, rho: m / nd } : null;
}
/** Bekker's sinkage (m) of a plate b m wide at p Pa on a soil { n, kc, kphi } (kN units), no deeper than maxSink. */
export function bekkerSink(bek, p, b, maxSink = GC.surfaces.soft.maxSink) {
  if (!bek || !(p > 0)) return 0;
  return Math.min(maxSink, Math.pow(p / 1000 / (bek.kc / Math.max(0.01, b) + bek.kphi), 1 / bek.n));
}
/** The pressure a texel's ground is compacted by: the normal pressure and the traction's share (slip sinkage). */
export const effPressure = (p, tr) => p + GC.load.tractionK * (tr > 0 ? tr : 0);
/** A rolling part's resistance coefficient on a surface kind. */
export const rollingResistance = (kind) => GC.load.crr[kind] ?? GC.load.crr.default;

/* ------------------------------------------------------------------ the image */

/** A new image (size texels a side of cell m). */
export function newContactImage(n = GC.image.size, cell = GC.image.cell) {
  const NN = n * n;
  return {
    n, cell, ox: 0, oz: 0,
    p: new Float32Array(NN), tr: new Float32Array(NN), slip: new Float32Array(NN), vx: new Float32Array(NN), vz: new Float32Array(NN),
    part: new Int16Array(NN), list: new Int32Array(NN), count: 0, contacts: [],
  };
}
/** Cleared (only what was drawn), its parts forgotten. */
export function clearImage(I) {
  for (let k = 0; k < I.count; k++) {
    const t = I.list[k];
    I.p[t] = I.tr[t] = I.slip[t] = I.vx[t] = I.vz[t] = 0;
    I.part[t] = 0;
  }
  I.count = 0;
  I.contacts.length = 0;
  return I;
}
/** Framed round (x, z) on the world's grid of its cell (cleared). */
export function frameImage(I, x, z) {
  clearImage(I);
  I.ox = Math.floor(x / I.cell) - I.n / 2;
  I.oz = Math.floor(z / I.cell) - I.n / 2;
  return I;
}
/** The texel at (x, z), or −1 off the image. */
export function texelAt(I, x, z) {
  const i = Math.floor(x / I.cell) - I.ox, j = Math.floor(z / I.cell) - I.oz;
  return i < 0 || j < 0 || i >= I.n || j >= I.n ? -1 : i + I.n * j;
}
/** A texel's middle in the world: [x, z]. */
export function texelXZ(I, t, out = [0, 0]) {
  out[0] = (I.ox + (t % I.n) + 0.5) * I.cell;
  out[1] = (I.oz + Math.floor(t / I.n) + 0.5) * I.cell;
  return out;
}

/** A part's area on the ground (m²) by its shape. */
export function contactArea(c, cell = GC.image.cell) {
  switch (c.shape) {
    case 'ellipse':
      return (Math.PI / 4) * c.L * c.W;
    case 'box':
      return c.L * c.W;
    case 'disc':
      return Math.PI * c.r * c.r;
    case 'capsule':
      return 2 * c.r * Math.hypot(c.bx - c.ax, c.bz - c.az) + Math.PI * c.r * c.r;
    case 'points':
      return Math.max(1, c.np ?? (c.pts?.length ?? 0) / 2) * cell * cell * 0.5;
    default:
      return cell * cell;
  }
}
/** Its width across its motion (m): what Bekker's plate width is. */
export const contactWidth = (c) => (c.shape === 'disc' ? 2 * c.r : c.shape === 'capsule' ? 2 * c.r : c.shape === 'points' ? Math.max(0.05, c.W ?? 0.1) : c.W);
/** Its middle [x, z]. */
export const contactMid = (c) => (c.shape === 'capsule' ? [(c.ax + c.bx) / 2, (c.az + c.bz) / 2] : c.shape === 'points' ? [c.x ?? c.pts[0], c.z ?? c.pts[1]] : [c.x, c.z]);

const SCR = { t: new Int32Array(4096), w: new Float32Array(4096), n: 0 };
function cover(I, t, w) {
  if (t < 0 || !(w > 0)) return;
  if (SCR.n >= SCR.t.length) {
    const T = new Int32Array(SCR.t.length * 2), W = new Float32Array(SCR.t.length * 2);
    T.set(SCR.t);
    W.set(SCR.w);
    SCR.t = T;
    SCR.w = W;
  }
  SCR.t[SCR.n] = t;
  SCR.w[SCR.n++] = w;
}

/**
 * A part drawn into the image: the texels it covers (their middles inside its shape; at least the one
 * under its middle), each its pressure (its load over its area, more to its heel or toe by its bias) and
 * traction; the texel's part, slip and motion the hardest pressing one's. → the texels it covered.
 */
export function drawContact(I, c) {
  const { n, cell } = I;
  SCR.n = 0;
  const half = cell / 2;
  const idx = I.contacts.push(c);
  if (c.shape === 'points') {
    const P = c.pts, np = c.np ?? P.length / 2;
    for (let k = 0; k < np; k++) {
      const t = texelAt(I, P[2 * k], P[2 * k + 1]);
      if (t >= 0) cover(I, t, 1);
    }
  } else {
    let x0, x1, z0, z1;
    const fx = Math.sin(c.yaw ?? 0), fz = Math.cos(c.yaw ?? 0);
    if (c.shape === 'capsule') {
      x0 = Math.min(c.ax, c.bx) - c.r; x1 = Math.max(c.ax, c.bx) + c.r;
      z0 = Math.min(c.az, c.bz) - c.r; z1 = Math.max(c.az, c.bz) + c.r;
    } else {
      const R = c.shape === 'disc' ? c.r : Math.hypot(c.L, c.W) / 2;
      x0 = c.x - R; x1 = c.x + R; z0 = c.z - R; z1 = c.z + R;
    }
    const i0 = Math.max(0, Math.floor(x0 / cell) - I.ox), i1 = Math.min(n - 1, Math.floor(x1 / cell) - I.ox);
    const j0 = Math.max(0, Math.floor(z0 / cell) - I.oz), j1 = Math.min(n - 1, Math.floor(z1 / cell) - I.oz);
    const sx = c.bx - c.ax, sz = c.bz - c.az, L2 = sx * sx + sz * sz;
    const bias = clamp(c.bias ?? 0, -1, 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = (I.ox + i) * cell + half, pz = (I.oz + j) * cell + half;
        let w = 0;
        if (c.shape === 'disc') w = (px - c.x) ** 2 + (pz - c.z) ** 2 <= c.r * c.r ? 1 : 0;
        else if (c.shape === 'capsule') {
          const u = L2 > 1e-12 ? clamp(((px - c.ax) * sx + (pz - c.az) * sz) / L2, 0, 1) : 0;
          w = Math.hypot(px - (c.ax + sx * u), pz - (c.az + sz * u)) <= c.r ? 1 : 0;
        } else {
          const qx = px - c.x, qz = pz - c.z;
          const a = (qx * fx + qz * fz) / (c.L / 2), b = (qx * -fz + qz * fx) / (c.W / 2);
          const inside = c.shape === 'box' ? Math.abs(a) <= 1 && Math.abs(b) <= 1 : a * a + b * b <= 1;
          // (the load along it: to the toe (+) or the heel (−))
          if (inside) w = Math.max(0.15, 1 + bias * a);
        }
        if (w > 0) cover(I, i + n * j, w);
      }
    if (!SCR.n) {
      const [mx, mz] = contactMid(c);
      cover(I, texelAt(I, mx, mz), 1);
    }
  }
  if (!SCR.n) return 0;
  let sw = 0;
  for (let k = 0; k < SCR.n; k++) sw += SCR.w[k];
  const A = contactArea(c, cell);
  const mean = sw / SCR.n;
  // (a part that knows its own pressure: a tyre's patch swept over its run, FEAT-258)
  const p0 = c.pressure > 0 ? c.pressure : (c.load ?? 0) / A, t0 = (c.traction ?? 0) / A;
  const slip = c.slip ?? 0, vx = c.vx ?? 0, vz = c.vz ?? 0;
  for (let k = 0; k < SCR.n; k++) {
    const t = SCR.t[k], f = SCR.w[k] / mean;
    const p = p0 * f;
    if (!I.part[t]) I.list[I.count++] = t;
    if (!I.part[t] || p > I.p[t]) {
      I.part[t] = idx;
      I.slip[t] = slip;
      I.vx[t] = vx;
      I.vz[t] = vz;
    }
    I.p[t] += p;
    I.tr[t] += t0 * f;
  }
  c._texels = SCR.n;
  c._area = A;
  return SCR.n;
}

/** The parts drawn (framed round the first's middle unless o.keep). → the image. */
export function drawContacts(I, contacts, o = {}) {
  if (!o.keep) {
    const live = contacts.find((c) => c && (c.load ?? 0) > 0);
    if (live) {
      const [x, z] = o.at ?? contactMid(live);
      frameImage(I, x, z);
    } else clearImage(I);
  }
  for (const c of contacts) if (c && (c.load ?? 0) > 0) drawContact(I, c);
  return I;
}

/** What the image holds: { texels, load (N), peak (Pa), parts }. */
export function imageStats(I) {
  let load = 0, peak = 0;
  const a = I.cell * I.cell;
  for (let k = 0; k < I.count; k++) {
    const p = I.p[I.list[k]];
    load += p * a;
    if (p > peak) peak = p;
  }
  return { texels: I.count, load, peak, parts: I.contacts.length };
}

/* ------------------------------------------------------------------ the loads: weight shared, carried, pulled and pushed */

/** A part is on the ground (in touch) and how it moves on it: planted, rolling or sliding. */
export function slipState(c) {
  if (c.rolling) return 'rolling';
  return (c.slip ?? 0) > GC.image.planted ? 'sliding' : 'planted';
}

/**
 * The bodies' weights on their parts on the ground (FEAT-246). bodies: [{ id, mass (kg), load (N more on
 * it), contacts: [part] (part.touch false: in the air; part.share: its share, default even)}]; links:
 * [{ kind: 'carry' | 'hitch' | 'push' | 'pull', from, to, share }]:
 *   carry  from's weight (share, default all) onto to: a rider on his horse, a load on a man's back
 *   hitch  from's weight (share, default 0.1: a cart's tongue) onto to, and from's resistance pulled by to
 *   pull   from's resistance pulled by to (a rope)
 *   push   to's resistance pushed by from (a man pushing a crate)
 * A part's resistance: rolling, the surface's crr × its load; sliding, its friction (part.mu, else the
 * surface's muSlide, else 0.4) × its load. The one pulling or pushing takes it as traction through his
 * planted parts (by their load), his load shifted to his toes (toeShift); a sliding part's friction is
 * also the shear it puts into the ground under it (its own traction). Sets each part's load (N),
 * traction (N) and bias; → { ground: { id: N on the ground }, resist: { id: N } }.
 */
export function shareLoads(bodies, links = []) {
  const by = new Map(bodies.map((b) => [b.id, b]));
  const total = new Map(), handed = new Map();
  for (const b of bodies) {
    total.set(b.id, (b.mass ?? 0) * G + (b.load ?? 0));
    handed.set(b.id, 0);
  }
  const vert = links.filter((l) => (l.kind === 'carry' || l.kind === 'hitch') && by.has(l.from) && by.has(l.to));
  // (what is carried on what is carried: in order, from the top down)
  const order = [];
  const seen = new Set();
  const visit = (id, depth) => {
    if (seen.has(id) || depth > 8) return;
    for (const l of vert) if (l.to === id) visit(l.from, depth + 1);
    seen.add(id);
    order.push(id);
  };
  for (const b of bodies) visit(b.id, 0);
  for (const id of order)
    for (const l of vert)
      if (l.from === id) {
        const s = clamp(l.share ?? (l.kind === 'carry' ? 1 : 0.1), 0, 1);
        const W = total.get(id) * s;
        handed.set(id, handed.get(id) + W);
        total.set(l.to, total.get(l.to) + W);
      }
  const ground = {}, resist = {};
  for (const b of bodies) {
    const onG = Math.max(0, total.get(b.id) - handed.get(b.id));
    ground[b.id] = onG;
    const on = (b.contacts ?? []).filter((c) => c && c.touch !== false);
    let sw = 0;
    for (const c of on) sw += c.share ?? 1;
    let R = 0;
    for (const c of b.contacts ?? []) {
      c.load = 0;
      c.traction = 0;
    }
    for (const c of on) {
      c.load = sw > 0 ? (onG * (c.share ?? 1)) / sw : 0;
      const st = slipState(c);
      const kind = c.S?.kind ?? c.kind;
      if (st === 'rolling') R += rollingResistance(kind) * c.load;
      else if (st === 'sliding') {
        // (its friction is the shear it puts into the ground under it too)
        const f = (c.mu ?? c.S?.muSlide ?? 0.4) * c.load;
        c.traction = f;
        R += f;
      }
    }
    resist[b.id] = R;
  }
  // the pull and the push: the other's resistance through the feet of the one pulling or pushing
  for (const l of links) {
    if (!by.has(l.from) || !by.has(l.to)) continue;
    const mover = l.kind === 'push' ? by.get(l.from) : l.kind === 'hitch' || l.kind === 'pull' ? by.get(l.to) : null;
    const other = l.kind === 'push' ? l.to : l.from;
    if (!mover) continue;
    const T = resist[other] ?? 0;
    if (!(T > 0)) continue;
    const feet = (mover.contacts ?? []).filter((c) => c.touch !== false && c.load > 0 && slipState(c) === 'planted');
    let sl = 0;
    for (const c of feet) sl += c.load;
    for (const c of feet) {
      c.traction += (T * c.load) / sl;
      c.bias = Math.max(c.bias ?? 0, GC.load.toeShift);
    }
  }
  return { ground, resist };
}
