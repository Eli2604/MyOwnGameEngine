import { carRot, carToWorld } from './carPhysics.js';
import { hasMirrors, mirrorsOf, mirrorTorn } from './carMirrors.js';

/**
 * What a crash does to a vehicle's shape (sim/suvParts.js crashDamage calls recordCrush): its
 * front (or tail) stoved in, and the pieces it sheds.
 *
 *  - The crush. Each crash adds a blow to c.wreck.hits (the car's frame): the way it was pushed in
 *    (n, into the car: straight back from what it hit, or angled), where across it (lat: an offset
 *    blow crushes its own side most), how far the face went in (depth). The crush is the energy's:
 *    ~4 cm per m/s of Δv, and two blows add as their energies do (a second as hard as the first
 *    deepens it by √2, not 2×): c.wreck.crush the whole of it so far.
 *  - crushPoint moves a point of the body (the car's frame) by one blow: everything within the
 *    crumple zone (the front ~28 % of its length) pushed back, more the nearer the face, and what
 *    would still stand proud of the face flattened onto it (a flat wall leaves a flat face); the
 *    sheet metal folding as it goes (sine folds across the crushed length, a crinkle of noise); the
 *    bonnet buckled up in a tent across its middle; the wings bowed out; the grille dished in; past
 *    ~0.3 m the A-pillars' feet pushed back (the windscreen frame folding). The renderer
 *    (render/crashDamage.js) moves each vertex of the car's mesh so, once per crash, never per frame.
 *  - What comes off (tearOff): the bumper (≥ 8 m/s), the headlights (the hit side ≥ 6, both
 *    ≥ 9.5), a door mirror (≥ 10: the body's shock), the SUV's bonnet (≥ 16): each its own body
 *    in world.carParts (sim/suvParts.js stepCarParts: it flies, tumbles, falls, lies), flung off
 *    with the blow's momentum (what was at the face bounced back off what it hit and out to the
 *    sides; the mirror carried on with the car's speed), and hidden on the car (c.wreck.torn: the
 *    boxes of the car's frame whose meshes go).
 */
export const CRUSH_PER_DV = 0.04; // m per m/s of Δv
export const TEAR_DV = { headlight: 6, headlights: 9.5, bumper: 8, mirror: 10, bonnet: 16 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Its size (m): from its spec. */
export function dimsOf(c) {
  const S = c.spec ?? {};
  return { L: S.L ?? 4.5, W: S.W ?? 1.9, H: S.H ?? 1.5 };
}

/** The crumple zone's length (m): the front (or tail) this share of the car, back to the firewall. */
export const zoneOf = (dims) => Math.max(0.8, 0.28 * dims.L);
/** How far forward (along −n) its face stands, from its middle. */
export const faceOf = (n, dims) => Math.abs(n[0]) * (dims.L / 2) + Math.abs(n[2]) * (dims.W / 2);

/** A world direction in the car's frame. */
function localDir(c, d) {
  const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
}
function worldDir(c, l) {
  const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
  return [R[0] * l[0] + R[1] * l[1] + R[2] * l[2], R[3] * l[0] + R[4] * l[1] + R[5] * l[2], R[6] * l[0] + R[7] * l[1] + R[8] * l[2]];
}

/**
 * A crash's blow on c's shape (d: the Δv its structure takes, m/s; dir +1 its front, −1 its tail;
 * hit: c.lastHit, { p, n } world, n from the car to what it hit). Adds it to c.wreck.hits, the
 * crush to c.wreck.crush (or crushRear). Returns the blow.
 */
export function recordCrush(c, { d, dir = 1, hit = null }) {
  const W = c.wreck;
  const dims = dimsOf(c);
  const front = dir > 0;
  // into the car: straight back, or along what it hit's face (up to 45° off)
  let n = [front ? -1 : 1, 0, 0];
  if (hit?.n) {
    const l = localDir(c, hit.n.map((x) => -x));
    const h = Math.hypot(l[0], l[2]);
    if (h > 0.2 && Math.sign(l[0]) === Math.sign(n[0]) && Math.abs(l[0]) / h > 0.7) n = [l[0] / h, 0, l[2] / h];
  }
  // across it: the hit point's offset from its middle line (t: perpendicular to n, level)
  const t = [-n[2], 0, n[0]];
  let lat = 0;
  if (hit?.p) {
    const l = localDir(c, [hit.p[0] - c.x, 0, hit.p[2] - c.z]);
    lat = l[0] * t[0] + l[2] * t[2];
  }
  const off = Math.min(1, Math.abs(lat) / Math.max(0.3, dims.W / 2));
  // (the energies add: the crush so far and this blow's)
  const key = front ? 'crushE' : 'crushRearE';
  const was = Math.min(0.25 * dims.L, CRUSH_PER_DV * Math.sqrt(W[key] ?? 0));
  W[key] = (W[key] ?? 0) + d * d;
  const total = Math.min(0.25 * dims.L, CRUSH_PER_DV * Math.sqrt(W[key]));
  if (front) W.crush = total;
  else W.crushRear = total;
  const hits = (W.hits ??= []);
  const blow = { n, lat, off, face: faceOf(n, dims) + 0.02 - was, depth: total - was, total, dv: d, seed: (hits.length * 7.31 + d * 1.7) % 6.283, t: c.world?.time ?? 0 };
  if (blow.depth > 0.002) {
    hits.push(blow);
    W.ver = (W.ver ?? 0) + 1;
  }
  return blow;
}

/** A smooth noise in [−1, 1] (sums of sines: cheap, the same each time for the same seed). */
function crinkle(x, y, z, s) {
  return 0.5 * Math.sin(17.3 * x + 3.1 * s) * Math.sin(15.1 * y + 1.7 * s) + 0.5 * Math.sin(13.7 * z + 11.9 * x + 5.3 * s) * Math.sin(19.1 * y - 7.3 * z);
}

/**
 * A point p of its body (the car's frame; y up from the ground) moved by the blow h: into out
 * (or a new array). The same point, untouched, when it is clear of the zone.
 */
export function crushPoint(p, h, dims, out = [0, 0, 0]) {
  const [nx, , nz] = h.n;
  const x = p[0], y = p[1], z = p[2];
  const s = -(x * nx + z * nz); // (forwards, towards what it hit)
  const tt = -x * nz + z * nx; // (across)
  const Z = zoneOf(dims);
  const sb = h.face - Z; // (the zone's back edge: the firewall)
  const H = dims.H, Wd = dims.W;
  // the A-pillars' feet (a hard one: past ~0.3 m crushed): pushed back a little behind the zone
  const ap = 0.4 * (Math.max(0, h.total - 0.28) - Math.max(0, h.total - h.depth - 0.28));
  if (s < sb - (ap > 0 ? 1.4 : 0)) {
    out[0] = x;
    out[1] = y;
    out[2] = z;
    return out;
  }
  const u = clamp((s - sb) / Z, 0, 1);
  // an offset blow: its own side most (the far side less by up to half)
  const d = h.depth * (1 - 0.5 * h.off * sstep(0, Wd, Math.abs(tt - h.lat)));
  const k = Math.min(1, d / 0.3); // (how hard, for the folds)
  // pushed back, the most at the face; what stands proud of the face after flattened onto it
  let ds = -d * u * u * (1.8 - 0.8 * u);
  const sc = h.face - d;
  if (s + ds > sc) ds = sc - s - 0.006 * (1 + crinkle(y, z, x, h.seed));
  // the grille dished in: the middle of the face, below the bonnet
  const mid = 1 - sstep(0.1 * Wd, 0.3 * Wd, Math.abs(tt));
  const band = sstep(0.28 * H, 0.36 * H, y) * (1 - sstep(0.5 * H, 0.56 * H, y));
  ds -= 0.07 * k * mid * band * u ** 4;
  // the windscreen's frame: its foot pushed back (and up a little), less towards the roof
  const pil = sstep(0.5 * H, 0.62 * H, y) * (1 - 0.6 * sstep(0.62 * H, H, y));
  const q = s >= sb ? 1 : Math.exp(-(((sb - s) / 0.45) ** 2));
  ds -= ap * pil * q;
  let dy = 0.3 * ap * pil * q * (1 - u);
  let dt = 0;
  if (u > 0) {
    // the sheet folding: sine folds across the crushed length, outwards from the section's middle
    const oy = (y - 0.5 * H) / (0.5 * H), ot = tt / (0.5 * Wd);
    const ol = Math.hypot(oy, ot) || 1;
    const fold = Math.min(0.05, 0.2 * d) * u ** 1.2 * Math.sin((2 * Math.PI * s) / 0.17 + h.seed) + 0.012 * k * u ** 1.5 * crinkle(x, y, z, h.seed);
    dy += (fold * oy) / ol;
    dt += (fold * ot) / ol;
    // the bonnet (the top of the front): buckled up into a tent across its middle, crowned in the middle of its width
    const top = sstep(0.48 * H, 0.56 * H, y) * (1 - sstep(0.7 * H, 0.8 * H, y));
    const tent = Math.max(0, 1 - ((u - 0.5) / 0.32) ** 2) ** 2;
    const crown = Math.cos(clamp(tt / (0.5 * Wd), -1, 1) * Math.PI * 0.5) ** 2;
    dy += top * Math.min(0.2, 0.5 * d) * tent * (0.35 + 0.65 * crown) * (1 + 0.15 * crinkle(z, x, y, h.seed));
    // the wings: bowed out, folding
    const side = sstep(0.32 * Wd, 0.47 * Wd, Math.abs(tt)) * (1 - 0.3 * top);
    dt += Math.sign(tt) * side * Math.min(0.07, 0.18 * d) * u ** 1.3 * (0.6 + 0.4 * Math.sin((2 * Math.PI * s) / 0.23 + 1.7 * h.seed));
  }
  // back to x, z: s along −n, tt along (−nz, nx)
  out[0] = x - nx * ds - nz * dt;
  out[1] = y + dy;
  out[2] = z - nz * ds + nx * dt;
  return out;
}

/** p moved by every blow in turn (each on what the ones before left). */
export function crushAll(p, hits, dims, out = [0, 0, 0]) {
  out[0] = p[0];
  out[1] = p[1];
  out[2] = p[2];
  for (const h of hits) crushPoint(out, h, dims, out);
  return out;
}

/* ------------------------------------------------------------------ what comes off */

/** The pieces that come off, as boxes of the car's frame (their meshes hidden on it). */
export function pieceBox(id, dims) {
  const { L, W, H } = dims;
  const s = id.endsWith('L') ? -1 : 1;
  const zr = (a, b) => (s < 0 ? [-b, -a] : [a, b]);
  if (id === 'bumperF') return [[L / 2 - 0.16, 0.12, -W / 2 - 0.05], [L / 2 + 0.08, 0.66, W / 2 + 0.05]];
  if (id === 'bumperR') return [[-L / 2 - 0.08, 0.12, -W / 2 - 0.05], [-L / 2 + 0.16, 0.66, W / 2 + 0.05]];
  if (id.startsWith('headlight')) {
    const [a, b] = zr(W / 2 - 0.62, W / 2 + 0.05);
    return [[L / 2 - 0.22, 0.44 * H, a], [L / 2 + 0.1, 0.6 * H, b]];
  }
  if (id.startsWith('mirror')) {
    const [a, b] = zr(W / 2 - 0.12, W / 2 + 0.3);
    return [[0.1 * L, 0.56 * H, a], [0.2 * L, 0.72 * H, b]];
  }
  return null;
}
const PIECE = {
  bumper: { mass: 6, size: (d) => [0.14, 0.32, d.W * 0.9], colour: '#1e1f22' },
  headlight: { mass: 1.5, size: () => [0.1, 0.08, 0.3], colour: '#b9c2cc', lamp: true },
  mirror: { mass: 1.2, size: () => [0.16, 0.12, 0.24], colour: null },
};

/**
 * What a crash of Δv d (m/s, its structure's) tears off c: the pieces, flung off with the blow's
 * momentum (u0: its speed before, m/s; nOut: world, from the car to what it hit). Returns the
 * debris records (world.carParts) made.
 */
export function tearOff(c, { d, dir = 1, u0 = 0, lat = 0, nOut = null, detachPart = null }) {
  const W = c.wreck;
  const w = c.world;
  const dims = dimsOf(c);
  const T = TEAR_DV;
  const bike = !!c.bk || c.spec?.tracked;
  if (bike) return [];
  const torn = (W.torn ??= []);
  const out = [];
  const fwd = worldDir(c, [dir > 0 ? 1 : -1, 0, 0]);
  const n = nOut ?? fwd;
  const right = worldDir(c, [0, 0, 1]);
  const v0 = Math.abs(u0);
  let k = (W.tornN ?? 0) * 13 + Math.round(d * 10);
  const rnd = () => ((k = (k * 16807 + 11) % 2147483647) / 2147483647);
  const add = (id, kind) => {
    if (torn.includes(id)) return;
    const box = pieceBox(id, dims);
    torn.push(id);
    W.tornN = (W.tornN ?? 0) + 1;
    W.ver = (W.ver ?? 0) + 1;
    const mid = box[0].map((a, i) => (a + box[1][i]) / 2);
    const side = id.endsWith('L') ? -1 : id.endsWith('R') && !id.startsWith('bumper') ? 1 : rnd() < 0.5 ? -1 : 1;
    let v;
    if (kind === 'mirror') {
      // (beside the cabin: it carries on at the car's speed, out to its side)
      v = [0, 0, 0].map((_, i) => fwd[i] * v0 * (0.45 + 0.25 * rnd()) + right[i] * side * (1.5 + 0.12 * v0 * rnd()));
      v[1] = 1 + 1.5 * rnd();
    } else {
      // (at the face: bounced back off what it hit, sprayed out to the sides, up)
      v = [0, 0, 0].map((_, i) => -n[i] * v0 * (0.12 + 0.2 * rnd()) + right[i] * side * v0 * (0.15 + 0.25 * rnd()));
      v[1] = 1 + 0.18 * v0 * rnd();
    }
    v[0] += c.vx ?? 0;
    v[2] += c.vz ?? 0;
    const P = PIECE[kind];
    const rec = {
      car: c, id, kind, mass: P.mass, size: P.size(dims), colour: P.colour, lamp: !!P.lamp,
      p: carToWorld(c, mid), v, yaw: c.yaw ?? 0, pitch: 0, roll: 0,
      spin: [(rnd() - 0.5) * 12, (rnd() - 0.5) * 8, (rnd() - 0.5) * 12], ground: c.y ?? 0, rest: false, t: w?.time ?? 0,
    };
    if (c.spec) c.spec.mass = Math.max(1, (c.spec.mass ?? 1500) - P.mass);
    if (w) (w.carParts ??= []).push(rec);
    w?.events?.push({ type: 'carPartOff', pos: rec.p.slice(), time: w.time ?? 0, name: c.label ?? 'car', part: id });
    out.push(rec);
  };
  const front = dir > 0;
  const sideL = lat < -0.15 ? 'L' : lat > 0.15 ? 'R' : 'L';
  if (front && d >= T.headlight) add('headlight' + sideL, 'headlight');
  if (front && d >= T.headlights) add('headlight' + (sideL === 'L' ? 'R' : 'L'), 'headlight');
  if (d >= T.bumper) {
    const id = front ? 'bumperF' : 'bumperR';
    // (the SUV's bumper is one of its parts: torn off as one, sim/suvParts.js detach, then flung)
    if (detachPart) {
      const rec = detachPart(id);
      if (rec) {
        const v = [0, 0, 0].map((_, i) => -n[i] * v0 * (0.15 + 0.15 * rnd()) + right[i] * (rnd() - 0.5) * v0 * 0.4);
        rec.v = [v[0] + (c.vx ?? 0), 1.2 + 0.15 * v0, v[2] + (c.vz ?? 0)];
        out.push(rec);
      }
      if (!torn.includes(id)) torn.push(id);
    } else add(id, 'bumper');
  }
  // a door mirror (sim/carMirrors.js: the drawn one gone from the car, the piece flung on with it)
  if (d >= T.mirror && hasMirrors(c) && mirrorsOf(c)[sideL]?.housing !== 'off') {
    add('mirror' + sideL, 'mirror');
    mirrorTorn(c, sideL);
  }
  if (front && d >= T.bonnet && detachPart) {
    const rec = detachPart('bonnet');
    if (rec) {
      rec.v = [-n[0] * v0 * 0.15 + (c.vx ?? 0), 2.5 + 0.2 * v0, -n[2] * v0 * 0.15 + (c.vz ?? 0)];
      out.push(rec);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ fluids under it */

/**
 * Every step: what a holed radiator (green coolant) or a broken engine (oil) leaves on the ground
 * under the front: a puddle (c.wreck.puddles: { p world, litres, kind }) spreading as the litres
 * run out (a film ~3 mm deep: r = √(V / π·0.003)). A new one where the car stands if it has moved on.
 */
export function stepLeak(c, dt) {
  const W = c.wreck;
  if (!W || !(W.radiator || W.engine)) return;
  const dims = dimsOf(c);
  const at = carToWorld(c, [0.36 * dims.L, 0, 0]);
  at[1] = c.y ?? 0;
  const P = (W.puddles ??= []);
  let pd = P[P.length - 1];
  if (!pd || Math.hypot(pd.p[0] - at[0], pd.p[2] - at[2]) > 0.8) {
    // (the first gush as it holes: half a litre at once)
    pd = { p: at, litres: 0.5, kind: W.engine ? 'oil' : 'coolant', cap: (W.radiator ? 7 : 0) + (W.engine ? 3 : 0) };
    P.push(pd);
    if (P.length > 6) P.shift();
  }
  // ~5 l/min at first, slowing as it drains
  if (pd.litres < pd.cap) pd.litres = Math.min(pd.cap, pd.litres + dt * 0.09 * (1 - pd.litres / (pd.cap + 1)));
  pd.r = Math.sqrt(pd.litres / 1000 / (Math.PI * 0.003));
}
