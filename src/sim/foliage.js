import { gravityAt } from './gravity.js';
import { timeRateAt } from './timeZones.js';
import { TREE_KINDS } from '../models/treeKinds.js';
import { MAT } from './materials.js';
import { weatherAt } from './weatherZones.js';
import { F_LIQUID } from './world.js';
import { airAt as airCell } from './airAt.js';
import { shelterAt } from './windShelter.js';
import { airShakeAt } from './shake.js';
const GV = [0, -9.81, 0]; // (a gravity zone's pull: sim/gravity.js)

/**
 * The wind a thing low over the ground at p feels, into out [x, y, z]: the air's where it is stirred
 * (or the only wind there is), else the weather's near the ground (~0.75 of it at 2 m: its log profile
 * at a foot up) in the lee of what stands upwind (sim/windShelter.js: behind a wall, a kerb's step, in
 * a hollow it is slower; the air's grid near the ground is calmer than the weather's wind and
 * coarser than a wall, so its own lee is not there).
 */
function windLow(w, p, out, W) {
  airAt(w, p, out, W);
  const U = W?.windSpeed ?? 0;
  if (U < 0.5 || !w.nx || !w.colTop) return out;
  const d = ((W?.windDir ?? 0) * Math.PI) / 180;
  const ux = Math.cos(d), uz = Math.sin(d);
  let f = shelterAt(w, p[0], p[2], ux, uz);
  // (right in front of a wall, a kerb, a car: the wind there stalls, the eddy at its foot; what is
  // blown at it stays at its foot, in a corner most of all, and is not lifted up its face)
  const Y = w._shelter?.Y;
  if (Y) {
    const h = w.h;
    const c0 = Math.floor(p[0] / h) + w.nx * Math.floor(p[2] / h);
    for (const dd of [0.35, 0.8]) {
      const ax = Math.floor((p[0] + ux * dd) / h), az = Math.floor((p[2] + uz * dd) / h);
      if (ax < 0 || az < 0 || ax >= w.nx || az >= w.nz) continue;
      if (Y[ax + w.nx * az] - (Y[c0] ?? 0) > 0.3) {
        f *= dd < 0.5 ? 0.25 : 0.5;
        break;
      }
    }
  }
  const gx = U * 0.75 * f * ux, gz = U * 0.75 * f * uz;
  if (Math.hypot(gx, gz) >= Math.hypot(out[0], out[2]) * f) {
    out[0] = gx;
    out[2] = gz;
  }
  return out;
}

/** Is the voxel at p solid and not a tree's (a wall, a kerb, a rock: a leaf blown at it stops)? */
function solidAt(w, p) {
  const h = w.h;
  const ix = Math.floor(p[0] / h), iy = Math.floor(p[1] / h), iz = Math.floor(p[2] / h);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= w.nx || iy >= w.ny || iz >= w.nz) return false;
  const i = ix + w.nx * (iy + w.ny * iz);
  const m = w.mat[i];
  if (!m || m === MAT.leaves || m === MAT.needles || w.flags[i] & F_LIQUID) return false;
  const trees = (w._treeOwners ??= new Set((w.trees ?? []).map((t) => t.owner).filter((o) => o != null)));
  return !trees.has(w.owner[i]);
}

// the air's velocity at p into out [x, y, z] (the weather's wind where the air grid does not reach)
const cell = {};
function airAt(w, p, out, W) {
  airCell(w, p, cell);
  if (cell.inside) {
    out[0] = cell.vx; out[1] = cell.vy; out[2] = cell.vz;
  } else {
    const u = W?.windSpeed ?? 0, d = ((W?.windDir ?? 0) * Math.PI) / 180;
    out[0] = u * Math.cos(d); out[1] = 0; out[2] = u * Math.sin(d);
    if (w.shake) airShakeAt(w, p, out); // (a rotor's wash, a jet's wake, a blast: sim/shake.js; inside the grid airAt has it)
  }
  return out;
}

/**
 * Leaves and flowers through the year (PLAN2 B), per kind of tree (models/treeKinds.js):
 *  - growth: budburst, full leaf, the autumn colour coming in, the fall; evergreens keep their
 *    needles (a few drop all year, more in autumn); an oak keeps some dead brown leaves through
 *    the winter (marcescence); blossom (an apple's white-pink in spring, willow and birch
 *    catkins), its petals dropping after;
 *  - shedding: what the season lets go of comes down over days; a gust past what a leaf holds
 *    strips the loosest (autumn leaves let go easily, petals easier still), rain beats the petals
 *    off, a hard frost browns and drops the last of them;
 *  - each shed leaf or petal a particle (w.litter.flying): it flutters down as a flat thing does
 *    (a terminal speed, rocking side to side, carried by the air at it: sim/airAt.js), lies on
 *    the ground round the tree (w.litter.ground), and is whirled up again when the wind at the
 *    ground is strong enough (dry leaves; wet ones stick) and blown along.
 * t.foliage: { leaf (share on the tree), autumn (0 green … 1 its autumn colour), flower,
 * colour, flowerColour, crown: { c, r } }. The rustle of it: rustleOf (audio/sound.js).
 */

/** The calendar of each kind (days of the year, northern temperate). */
export const PHENOLOGY = {
  oak: { bud: 115, full: 140, colour: 280, fall: [295, 330], keep: 0.22, autumn: [0.55, 0.33, 0.12] },
  willow: { bud: 85, full: 115, colour: 285, fall: [298, 335], autumn: [0.74, 0.66, 0.22], flower: { at: [75, 100], colour: [0.88, 0.84, 0.3], petal: false } },
  birch: { bud: 105, full: 130, colour: 268, fall: [278, 315], autumn: [0.86, 0.72, 0.16], flower: { at: [100, 125], colour: [0.6, 0.52, 0.22], petal: false } },
  maple: { bud: 110, full: 135, colour: 272, fall: [284, 315], autumn: [0.78, 0.18, 0.07], flower: { at: [100, 120], colour: [0.72, 0.78, 0.3], petal: false } },
  plane: { bud: 120, full: 150, colour: 288, fall: [300, 340], autumn: [0.62, 0.46, 0.2] },
  poplar: { bud: 100, full: 128, colour: 278, fall: [288, 320], autumn: [0.86, 0.74, 0.2] },
  apple: { bud: 100, full: 132, colour: 285, fall: [295, 325], autumn: [0.72, 0.52, 0.16], flower: { at: [108, 135], colour: [0.98, 0.9, 0.92], petal: true } },
  pine: { evergreen: true, needleDrop: 0.004 },
  spruce: { evergreen: true, needleDrop: 0.003 },
  fir: { evergreen: true, needleDrop: 0.003 },
  palm: { evergreen: true, needleDrop: 0 },
  kapok: { evergreen: true, needleDrop: 0.001 }, fig: { evergreen: true, needleDrop: 0.001 }, treeFern: { evergreen: true, needleDrop: 0 },
  dwarfPine: { evergreen: true, needleDrop: 0.003 }, juniper: { evergreen: true, needleDrop: 0.002 },
  bamboo: { evergreen: true, needleDrop: 0.002 }, // (PLAN3 DE: evergreen, its old leaves dropping a few at a time)
  larch: { bud: 120, full: 150, colour: 268, fall: [282, 310], autumn: [0.85, 0.66, 0.16] },
  shrub: { bud: 100, full: 125, colour: 275, fall: [290, 320], autumn: [0.7, 0.35, 0.12] },
  // (a cherry flowers before its leaves: most of its crown pink; share: of its cards in flower, cover: shown)
  sakura: { bud: 100, full: 128, colour: 262, fall: [278, 312], autumn: [0.8, 0.3, 0.12], flower: { at: [84, 112], colour: [1.0, 0.8, 0.87], petal: true, share: 0.85, cover: 0.78 } },
};
/** A day of each season, when the weather gives no date. */
export const SEASON_DAY = { spring: 122, summer: 196, autumn: 296, winter: 20 };
/** m/s of wind a leaf holds before it is torn off (green; an autumn leaf lets go at less), a petal. */
export const HOLD = { green: 14, autumn: 6, petal: 4, needle: 18 };
/** Caps on the particles (the rest are counted, not drawn). */
export const MAX_FLYING = 1500, MAX_GROUND = 5000;

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** The day of the year the weather is at. */
export function dayOf(weather = {}) {
  return Number.isFinite(weather.day) ? weather.day : SEASON_DAY[weather.season] ?? 196;
}

/**
 * The foliage of a kind on a day: { leaf, autumn, flower, colour, flowerColour }.
 * leaf: the share of its leaves on it (1 full); autumn: how far they have turned.
 */
export function foliageAt(kindKey, day) {
  const K = TREE_KINDS[kindKey] ?? TREE_KINDS.oak;
  const P = PHENOLOGY[kindKey] ?? PHENOLOGY.oak;
  const green = K.leafColor ?? [0.22, 0.4, 0.13];
  if (P.evergreen) return { leaf: 1, autumn: 0, flower: 0, colour: green, flowerColour: null, evergreen: true };
  const d = ((day % 365) + 365) % 365;
  const grow = smooth((d - P.bud) / (P.full - P.bud));
  const fall = smooth((d - P.fall[0]) / (P.fall[1] - P.fall[0]));
  let leaf = grow * (1 - fall);
  // (an oak keeps some of its dead leaves till the new ones push them off)
  if (P.keep) leaf = Math.max(leaf, P.keep * (d >= P.fall[0] || d < P.bud + 10 ? (d >= P.fall[0] ? fall : 1) : 0));
  const autumn = d >= P.bud && d < P.colour ? 0 : smooth((d - P.colour) / (P.fall[0] + 12 - P.colour)) || (d < P.bud ? 1 : 0);
  // fresh in spring: lighter, yellower; summer: its own; autumn: its colour
  const fresh = 1 - smooth((d - P.bud) / (P.full + 15 - P.bud));
  let colour = mix(green, [green[0] * 1.5 + 0.08, green[1] * 1.3 + 0.08, green[2]], fresh * grow);
  colour = mix(colour, P.autumn ?? colour, autumn);
  let flower = 0;
  if (P.flower) {
    const [a, b] = P.flower.at;
    flower = d >= a && d <= b ? Math.sin((Math.PI * (d - a)) / (b - a)) : 0;
  }
  // (green: before it turns; turned: its autumn colour: the renderer turns each leaf at its own pace)
  return { leaf, autumn, flower, colour, green: mix(green, green, 0), turned: P.autumn ?? green, flowerColour: P.flower?.colour ?? null, petal: !!P.flower?.petal, ...(P.flower?.share ? { flowerShare: P.flower.share, flowerCover: P.flower.cover } : {}) };
}

/**
 * A tree held in bloom (t.bloom 0..1, models/tree.js: the castle's cherry avenue in flower whatever
 * the date): its kind's foliage that day, its blossom out at t.bloom, the leaves only breaking
 * (a cherry flowers before it leafs). Its petals keep drifting down (stepFoliage).
 */
export function heldBloom(target, bloom) {
  if (!(bloom >= 0) || !target.flowerColour) return target;
  return { ...target, flower: bloom, leaf: Math.min(target.leaf, 0.15 + 0.85 * (1 - bloom)), autumn: 0, held: true };
}

/** A tree's crown: its middle and radius, from its skeleton (world.trees[i].segs). */
export function crownOf(t) {
  if (t.crown) return t.crown;
  const pts = [];
  for (const s of t.segs ?? []) if (!s.trunk) pts.push(s.b);
  if (!pts.length) for (const s of t.segs ?? []) pts.push(s.b);
  const c = [0, 0, 0];
  for (const p of pts) for (let k = 0; k < 3; k++) c[k] += p[k] / pts.length;
  let r = 0.5;
  for (const p of pts) r = Math.max(r, Math.hypot(p[0] - c[0], p[2] - c[2]));
  return (t.crown = { c, r: Math.min(r, 6), base: Math.min(...pts.map((p) => p[1])) });
}

/** How many leaves a tree carries in full leaf (its crown's size: a mature oak ~200 000). */
export const leavesOf = (t) => Math.round(2000 * crownOf(t).r ** 3);

/** The world's litter (leaves, petals, needles): flying and on the ground. */
export const litterOf = (w) => (w.litter ??= { flying: [], ground: [], shed: 0, seed: 7 });
const rnd = (L) => ((L.seed = (L.seed * 16807) % 2147483647) / 2147483647);

/**
 * Where a falling leaf at p comes to rest: the top of the first solid under it that is not
 * part of a tree (it falls through the crowns, slips off the branches) nor a liquid.
 */
function restY(w, p) {
  const h = w.h;
  const trees = (w._treeOwners ??= new Set((w.trees ?? []).map((t) => t.owner).filter((o) => o != null)));
  const ix = Math.floor(p[0] / h), iz = Math.floor(p[2] / h);
  if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return 0;
  let y = Math.min(w.ny - 1, Math.floor(p[1] / h));
  for (; y >= 0; y--) {
    const i = ix + w.nx * (y + w.ny * iz);
    const m = w.mat[i];
    if (!m || m === MAT.leaves || m === MAT.needles || w.flags[i] & F_LIQUID || trees.has(w.owner[i])) continue;
    return (y + 1) * h;
  }
  return 0;
}

/** The count of leaves come to rest per voxel column (L.pile: the piles' heights), and q's column (−1 off the world). */
function pileOf(w, L, p) {
  const n = (L.pile ??= new Uint16Array(w.nx * w.nz));
  const cx = Math.floor(p[0] / w.h), cz = Math.floor(p[2] / w.h);
  const c = cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz ? -1 : cx + w.nx * cz;
  return { n, c };
}

/** Shed n leaves (or petals) from tree t: particles in its crown. */
function shed(w, t, n, kind, colour) {
  const L = litterOf(w);
  const C = crownOf(t);
  L.shed += n;
  const k = Math.min(n, 40); // (each one drawn stands for n / k)
  for (let i = 0; i < k; i++) {
    if (L.flying.length >= MAX_FLYING) L.flying.shift();
    const a = rnd(L) * Math.PI * 2, r = Math.sqrt(rnd(L)) * C.r;
    L.flying.push({
      p: [C.c[0] + Math.cos(a) * r, C.base + rnd(L) * Math.max(0.5, C.c[1] - C.base + C.r * 0.6), C.c[2] + Math.sin(a) * r],
      v: [0, 0, 0], kind, colour: colour.map((c) => Math.min(1, c * (0.85 + 0.3 * rnd(L)))), size: kind === 'petal' ? 0.035 : kind === 'needle' ? 0.04 : 0.1, // (a little over life size: each one drawn stands for many)
      spin: [rnd(L) * 6, rnd(L) * 6, rnd(L) * 6], ph: rnd(L) * 6.28, age: 0, wet: 0,
    });
  }
}

/** n petals (or leaves) lying round tree t already, under its crown and a little past it. */
function lay(w, t, n, colour) {
  const L = litterOf(w);
  const C = crownOf(t);
  for (let i = 0; i < n && L.ground.length < MAX_GROUND; i++) {
    const a = rnd(L) * Math.PI * 2, r = Math.sqrt(rnd(L)) * C.r * 1.35;
    const p = [C.c[0] + Math.cos(a) * r, 0, C.c[2] + Math.sin(a) * r];
    if (p[0] < 0 || p[2] < 0 || p[0] > w.size[0] || p[2] > w.size[2]) continue;
    p[1] = restY(w, [p[0], C.c[1] + C.r, p[2]]) + 0.03;
    L.ground.push({ p, v: [0, 0, 0], kind: 'petal', colour: colour.map((c) => Math.min(1, c * (0.82 + 0.3 * rnd(L)))), size: 0.035, spin: [0, 0, 0], ph: rnd(L) * 6.28, age: 0, wet: 0 });
  }
}

/** Every step: each tree's foliage (once a second), what it sheds, the litter flying and lying. */
export function stepFoliage(sim, dt) {
  const w = sim.world;
  if (!w.trees?.length && !w.litter) return;
  const W = sim.weather ?? {};
  const day = dayOf(W);
  const L = litterOf(w);
  L.t = (L.t ?? 0) + dt;
  if (L.t >= 1 || !L.started) {
    const dts = L.started ? L.t : 0;
    L.t = 0;
    L.started = true;
    const rain = W.rain ?? 0;
    const frost = (W.ambient ?? 15) < -4;
    for (const t of w.trees ?? []) {
      if (t.fall) continue;
      const kind = t.kind ?? t.species ?? 'oak';
      const target = heldBloom(foliageAt(kind, day), t.bloom);
      const F = (t.foliage ??= { ...target, leaf: target.leaf, flower: target.flower });
      F.flowerShare = target.flowerShare;
      F.flowerCover = target.flowerCover;
      // (a tree held in bloom: its petals already lying round it, on the grass and the path)
      if (target.held && !t.petalsLaid) {
        t.petalsLaid = true;
        lay(w, t, Math.round(260 * target.flower), target.flowerColour);
      }
      F.autumn = target.autumn;
      F.colour = target.colour;
      F.green = target.green;
      F.turned = target.turned;
      F.flowerColour = target.flowerColour;
      if (!dts) continue;
      const C = crownOf(t);
      // (the weather where it stands: a zone's shower or gust: sim/weatherZones.js)
      const Wt = w.weatherZones ? weatherAt(w, W, C.c[0], C.c[2]) : W;
      const a = airAt(w, C.c, [0, 0, 0], Wt);
      // (a crown stands up in the free wind: at least most of the weather's, more where the air runs faster)
      const U = Math.max(Math.hypot(a[0], a[2]), 0.8 * (Wt.windSpeed ?? 0));
      const N = leavesOf(t);
      // growth: up towards the season's share over a few days
      if (target.leaf > F.leaf) F.leaf = Math.min(target.leaf, F.leaf + dts / (3 * 86400) + (target.leaf - F.leaf) * 0.02 * dts);
      // the season's fall, the wind's stripping (looser the more they have turned), frost
      const hold = target.evergreen ? HOLD.needle : HOLD.green + (HOLD.autumn - HOLD.green) * target.autumn;
      let loss = Math.max(0, F.leaf - target.leaf) * Math.min(1, 0.02 * dts);
      loss += F.leaf * 0.0004 * Math.max(0, U - hold) ** 2 * dts;
      if (frost && !target.evergreen) loss += F.leaf * 0.01 * dts;
      // (rain beats the turned leaves off: a downpour in autumn strips a crown over hours)
      if (!target.evergreen) loss += F.leaf * 2e-5 * Math.min(40, Wt.rain ?? rain) * target.autumn * dts;
      if (target.evergreen) loss = (PHENOLOGY[kind]?.needleDrop ?? 0) * (1 + 3 * (day > 260 && day < 320)) * dts / 86400 * 50 + Math.max(0, U - hold) ** 2 * 0.001 * dts;
      if (!target.evergreen) F.leaf = Math.max(0, F.leaf - loss);
      const nLeaves = Math.round(loss * N * (target.evergreen ? 0.02 : 1));
      if (nLeaves > 0) shed(w, t, nLeaves, target.evergreen ? 'needle' : 'leaf', target.evergreen ? [0.5, 0.4, 0.22] : F.colour);
      // blossom: out with the calendar, its petals off as it goes over, and in wind and rain
      if (target.flowerColour) {
        const was = F.flower;
        let lose = target.held ? 0 : Math.max(0, was - target.flower) + was * (0.01 * Math.max(0, U - HOLD.petal) ** 2 + 0.004 * (Wt.rain ?? rain)) * dts;
        if (target.flower > was) F.flower = Math.min(target.flower, was + 0.05 * dts);
        else F.flower = Math.max(0, was - lose);
        if (target.petal && lose > 0) shed(w, t, Math.round(lose * N * 0.3), 'petal', target.flowerColour);
        // held in bloom: the petals keep coming down, a few a second (more in a gust)
        if (target.held) shed(w, t, Math.round(F.flower * dts * (3 + 0.6 * Math.max(0, U - 1.5) ** 2) * (0.7 + 0.6 * rnd(L))), 'petal', target.flowerColour);
      }
    }
  }
  // the litter: flying (a flat thing's fall, rocking, carried by the air), lying, whirled up
  const air = [0, 0, 0];
  const keep = [];
  const dtAll = dt;
  for (const q of L.flying) {
    // (in a time zone: its own step, sim/timeZones.js; hung in stasis)
    const dt = w.timeZones ? dtAll * timeRateAt(w, q.p) : dtAll;
    q.age += dt;
    // (low over the ground: the wind there, in the lee of what stands; higher up the air's)
    if (q.p[1] - (q.gy ?? 0) < 2) windLow(w, q.p, air, W);
    else airAt(w, q.p, air, W);
    const term = q.kind === 'petal' ? 0.55 : q.kind === 'needle' ? 1.6 : 1.1;
    const k = Math.min(1, dt * (q.kind === 'needle' ? 3 : 4));
    // (rocking from side to side as it falls)
    const rock = Math.sin(q.age * 5 + q.ph) * 0.6 * (q.kind === 'needle' ? 0.2 : 1);
    q.v[0] += (air[0] + rock * Math.cos(q.ph) - q.v[0]) * k;
    q.v[2] += (air[2] + rock * Math.sin(q.ph) - q.v[2]) * k;
    // (in a gravity zone: it falls as the pull there is, which way it is, or floats: sim/gravity.js)
    if (w.gravityZones) {
      gravityAt(w, q.p, GV);
      q.v[0] += (term * GV[0]) / 9.81 * k;
      q.v[2] += (term * GV[2]) / 9.81 * k;
      q.v[1] += (air[1] + (term * GV[1]) / 9.81 - q.v[1]) * k;
    } else q.v[1] += (air[1] - term - q.v[1]) * k;
    const ox = q.p[0], oz = q.p[2];
    for (let i = 0; i < 3; i++) q.p[i] += q.v[i] * dt;
    // (blown against a wall, a kerb, a parked car: it stops there and drops at its foot; they pile
    // up against it, not through it)
    // (along its way in steps under half a voxel: a gust's step jumped a thin wall)
    let hit = false;
    if (w.mat) {
      const dx = q.p[0] - ox, dz = q.p[2] - oz;
      const ns = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (w.h * 0.45)));
      const pp = [0, q.p[1], 0];
      for (let s = 1; s <= ns && !hit; s++) {
        pp[0] = ox + (dx * s) / ns;
        pp[2] = oz + (dz * s) / ns;
        hit = solidAt(w, pp);
      }
    }
    if (hit) {
      q.p[0] = ox;
      q.p[2] = oz;
      q.v[0] *= -0.1;
      q.v[2] *= -0.1;
      if (solidAt(w, q.p)) q.p[1] += w.h; // (it fell into the top of a step: onto it)
    }
    for (let i = 0; i < 3; i++) q.spin[i] += dt * (1 + Math.abs(q.v[1]));
    const gy = restY(w, q.p);
    q.gy = gy;
    if (q.p[1] <= gy + 0.01 || q.age > 120) {
      // (on the grass, not in it; on those already lying there: a pile grows where they come to rest)
      const pile = pileOf(w, L, q.p);
      q.p[1] = gy + 0.03 + 0.012 * Math.min(25, pile.n[pile.c] ?? 0);
      if (pile.c >= 0) pile.n[pile.c] = Math.min(65535, pile.n[pile.c] + 1);
      q.v = [0, 0, 0];
      if (L.ground.length >= MAX_GROUND) L.ground.shift();
      L.ground.push(q);
      continue;
    }
    if (q.p[0] < 0 || q.p[2] < 0 || q.p[0] > w.size[0] || q.p[2] > w.size[2]) continue;
    keep.push(q);
  }
  L.flying = keep;
  // what lies is whirled up by a wind at the ground strong enough (dry leaves; wet ones stick)
  L.lift = (L.lift ?? 0) + dt;
  if (L.lift >= 0.25 && L.ground.length) {
    const dl = L.lift;
    L.lift = 0;
    const wet = (W.rain ?? 0) > 0.2 ? 1 : 0;
    const stay = [];
    for (const q of L.ground) {
      q.wet = Math.max(0, (q.wet ?? 0) + (wet ? dl / 60 : -dl / 900));
      windLow(w, [q.p[0], q.p[1] + 0.3, q.p[2]], air, W);
      const U = Math.hypot(air[0], air[2]);
      // (the wind a foot up it takes to lift it: a leaf caught in the grass holds; a petal goes easily)
      const need = (q.kind === 'petal' ? 3.2 : q.kind === 'needle' ? 6.5 : 5) * (1 + 3 * Math.min(1, q.wet));
      if (U > need && rnd(L) < dl * 0.04 * (U - need) ** 1.5 && L.flying.length < MAX_FLYING) {
        q.v = [air[0] * 0.6, 0.6 + (U - need) * 0.5 * rnd(L), air[2] * 0.6];
        q.age = 0;
        const pile = pileOf(w, L, q.p);
        if (pile.c >= 0 && pile.n[pile.c] > 0) pile.n[pile.c]--;
        q.p[1] += 0.05;
        L.flying.push(q);
        L.whirled = (L.whirled ?? 0) + 1;
      } else stay.push(q);
    }
    L.ground = stay;
  }
}

/**
 * The rustle at p (0..1): the leaves within earshot by how much is on them and how hard the
 * wind blows (dry autumn leaves louder), the litter skittering along the ground.
 */
export function rustleOf(w, p, weather = {}) {
  let s = 0;
  const air = [0, 0, 0];
  for (const t of w.trees ?? []) {
    const F = t.foliage;
    if (!F) continue;
    const C = crownOf(t);
    const d = Math.hypot(C.c[0] - p[0], C.c[1] - p[1], C.c[2] - p[2]);
    if (d > 40) continue;
    airAt(w, C.c, air, weather);
    const U = Math.max(Math.hypot(air[0], air[2]), 0.8 * (weather.windSpeed ?? 0));
    s += (F.leaf * C.r * C.r * (1 + 0.8 * F.autumn) * Math.min(1, U / 8) ** 1.5) / (1 + (d / 6) ** 2);
  }
  const L = w.litter;
  const skitter = L ? Math.min(1, L.flying.filter((q) => Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < 15).length / 60) : 0;
  let au = 0, n = 0;
  for (const t of w.trees ?? []) if (t.foliage) (au += t.foliage.autumn), n++;
  return { leaves: Math.min(1, s / 12), skitter, autumn: n ? au / n : 0 };
}
