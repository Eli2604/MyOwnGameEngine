import { MAT } from './materials.js';
import { F_LIQUID } from './world.js';
import { webBasis } from './webs.js';
import { lcg } from './rng.js';
import { groundAt as lookup } from './ground.js';
import { plantCrops } from './crops.js';

/**
 * The ground cover (PLAN3 BP): mushrooms, grass tufts and wildflowers placed by their ecology, and
 * the spider webs hung in a wood's trees, once a scene is built (models/voxelizer.js buildScene,
 * from the groundCover objects of models/vegetation.js). Nothing of it is voxels: they are drawn
 * (render/groundCover.js, render/flowers.js, render/webs.js); here they only wilt and burn.
 *
 *  - Shade (`shadeOf`): per column of the ground, how much crown is over it (its leaf and needle
 *    voxels, blurred over ~1.5 m; 1 − e^(−metres of crown / 1.2)), and how much of that is a
 *    conifer's (needles).
 *  - Mushrooms (`world.mushrooms`) where it is shady and damp: in the litter under the crowns
 *    (fly agaric and porcini under the conifers and birches, chanterelles under the broadleaves),
 *    on dead wood and by it (honey fungus in clusters on a log's top, brackets on its sides), and
 *    the fairy-ring champignon in rings out in the open. Each candidate kept is a cluster.
 *  - Grass tufts (`world.grassTufts`) on open ground: tussocks and seed heads in the sun, sedge
 *    where it is shadier, blue fescue; they thin out under the crowns.
 *  - Wildflowers (`world.flowers`, with a kind `k`) in the sun of clearings and meadows: daisies
 *    and clover in the short grass, poppies, cornflowers and buttercups in the open, foxgloves at
 *    the edges of the shade, bluebells under the broadleaves.
 *  `ecology` (0..1) is how strictly: 0 puts each where its candidate fell.
 *  - Corn (candidates of type 3, sown in rows: models/vegetation.js corn): each stalk on the ground's top where it is
 *    soil, grass or mud (a field takes no shade into account), all of them one field (`world.crops`: sim/crops.js
 *    plantCrops; drawn by render/cornField.js, broken by whatever goes through it).
 *  - Webs (`placeForestWebs`): orb webs between a tree's branches, between a trunk and a shrub, in
 *    the undergrowth near the ground, their hub where it is clear; anchored on the branches as they
 *    are drawn (the trees' skeletons: render/trees.js), the ground, logs and stones (rays in the
 *    web's plane, as sim/webs.js anchorWeb does on voxels). A spider sits in some.
 *  - Heat (`stepGroundCover`, each heat step): in hot air (> 55 °C) a plant or mushroom wilts
 *    (`wilt` 0..1), in a fire (> 200 °C) it burns (`gone`); `world.groundCoverVersion` counts the
 *    changes the renderers redraw for.
 */

export const MUSHROOM_KINDS = ['flyAgaric', 'porcini', 'chanterelle', 'honey', 'champignon', 'bracket'];
export const GRASS_KINDS = ['tussock', 'seedHeads', 'sedge', 'fescue'];
export const FLOWER_KINDS = ['daisy', 'poppy', 'cornflower', 'buttercup', 'bluebell', 'clover', 'foxglove'];
/** Each wildflower's colour (its head) and height range (m). */
export const FLOWER_SPECIES = {
  daisy: { c: [0.97, 0.97, 0.94], h: [0.06, 0.14] },
  poppy: { c: [0.86, 0.1, 0.06], h: [0.3, 0.55] },
  cornflower: { c: [0.22, 0.38, 0.92], h: [0.3, 0.5] },
  buttercup: { c: [0.98, 0.82, 0.1], h: [0.2, 0.4] },
  bluebell: { c: [0.42, 0.36, 0.86], h: [0.2, 0.32] },
  clover: { c: [0.9, 0.62, 0.78], h: [0.07, 0.14] },
  foxglove: { c: [0.78, 0.32, 0.62], h: [0.7, 1.2] },
};
// mushrooms in a cluster [min, max], and their size (× the drawn one)
const CLUSTER = { flyAgaric: [1, 3], porcini: [1, 2], chanterelle: [2, 5], honey: [4, 9], champignon: [1, 2], bracket: [2, 5] };
const WILT_T = 55;
const BURN_T = 200;

const GROUND_OK = new Set(['soil', 'grass', 'mud', 'deadWood'].map((n) => MAT[n]).filter(Boolean));
const LEAVES = MAT.leaves, NEEDLES = MAT.needles, DEAD = MAT.deadWood, GRASS = MAT.grass;

const rng = (seed) => lcg((Math.floor(seed) * 2654435761) >>> 0 || 1);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
function pick(r, weights) {
  let tot = 0;
  for (const k in weights) tot += weights[k];
  let x = r() * tot;
  for (const k in weights) if ((x -= weights[k]) <= 0) return k;
  return Object.keys(weights)[0];
}

function treeOwners(w) {
  const T = w.trees ?? [];
  return new Set(T.map((t) => t.owner));
}

/** Box blur of a column field (nx × nz) over R columns, twice. */
function blur(a, nx, nz, R) {
  const t = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let z = 0; z < nz; z++) {
      let s = 0;
      for (let x = -R; x <= R; x++) s += a[Math.max(0, Math.min(nx - 1, x)) + nx * z];
      for (let x = 0; x < nx; x++) {
        t[x + nx * z] = s / (2 * R + 1);
        s += a[Math.min(nx - 1, x + R + 1) + nx * z] - a[Math.max(0, x - R) + nx * z];
      }
    }
    for (let x = 0; x < nx; x++) {
      let s = 0;
      for (let z = -R; z <= R; z++) s += t[x + nx * Math.max(0, Math.min(nz - 1, z))];
      for (let z = 0; z < nz; z++) {
        a[x + nx * z] = s / (2 * R + 1);
        s += t[x + nx * Math.min(nz - 1, z + R + 1)] - t[x + nx * Math.max(0, z - R)];
      }
    }
  }
}

/** Per column: { cover 0..1 (crown overhead), needle 0..1 (its share of conifer) }. */
export function shadeOf(w) {
  const { nx, ny, nz, mat, h } = w;
  const leaf = new Float32Array(nx * nz), needle = new Float32Array(nx * nz);
  if (w.trees?.length)
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++) {
        let i = nx * (y + ny * z);
        for (let x = 0; x < nx; x++, i++) {
          const m = mat[i];
          if (m === LEAVES) leaf[x + nx * z] += h;
          else if (m === NEEDLES) needle[x + nx * z] += h;
        }
      }
  const R = Math.max(1, Math.round(1.5 / h));
  blur(leaf, nx, nz, R);
  blur(needle, nx, nz, R);
  const cover = new Float32Array(nx * nz), share = new Float32Array(nx * nz);
  for (let j = 0; j < cover.length; j++) {
    const m = leaf[j] + needle[j];
    cover[j] = 1 - Math.exp(-m / 1.2);
    share[j] = m > 1e-6 ? needle[j] / m : 0;
  }
  return { cover, needle: share };
}

/** The ground at column (cx, cz): the top voxel that is not a tree's, not water, not tall grass over the turf. → { k, m } or null. */
function groundAt(w, cx, cz, trees) {
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return null;
  // (sim/ground.js: past the trees and the tall grass; water: none)
  const g = lookup(w, (cx + 0.5) * w.h, (cz + 0.5) * w.h, { through: 'trees,plants,grass', owners: trees, liquid: true, sea: false, ice: false, bodies: false });
  if (!g || g.kind === 'water' || g.kind === 'liquid') return null;
  return { k: Math.round(g.y / w.h) - 1, m: g.mat, i: g.i };
}

/** Place the ground cover and the webs of the world's groundCover records (once, after the scene is built). */
export function placeGroundCover(w) {
  const recs = w.groundCoverRecs;
  if (!recs?.length) return;
  const trees = treeOwners(w);
  const shade = shadeOf(w);
  const h = w.h;
  const M = (w.mushrooms ??= []);
  const G = (w.grassTufts ??= []);
  const F = (w.flowers ??= []);
  const corn = [];
  // the dead wood's columns (its top), for mushrooms by and on it
  const col = (x, z) => [Math.floor(x / h), Math.floor(z / h)];
  const woodNear = (cx, cz) => {
    // 1: on it, 0.5..0.9: within ~0.6 m of it, 0: none
    const R = Math.max(1, Math.round(0.6 / h));
    let best = 0;
    for (let dz = -R; dz <= R; dz++)
      for (let dx = -R; dx <= R; dx++) {
        const g = groundAt(w, cx + dx, cz + dz, trees);
        if (g?.m === DEAD) best = Math.max(best, dx === 0 && dz === 0 ? 1 : 0.9 - 0.4 * (Math.hypot(dx, dz) / (R + 1)));
      }
    return best;
  };
  for (const rec of recs) {
    const e = clamp01(rec.ecology ?? 1);
    const r = rng(rec.seed * 7 + 13);
    const keep = (suit) => r() < 1 - e + e * suit;
    for (const [x, z, type, seed, yaw] of rec.points) {
      const [cx, cz] = col(x, z);
      const g = groundAt(w, cx, cz, trees);
      if (!g || !GROUND_OK.has(g.m)) continue;
      const j = cx + w.nx * cz;
      const sh = shade.cover[j], nd = shade.needle[j];
      const y = (g.k + 1) * h;
      const rs = rng(seed + 1);
      if (type === 3) {
        // a corn stalk (sim/crops.js): wherever the field was sown, on the ground
        if (g.m !== DEAD) corn.push({ x, y, z, seed, yaw });
        continue;
      }
      if (type === 0) {
        const wood = woodNear(cx, cz);
        const suit = Math.max(clamp01(0.12 + 1.15 * sh), wood > 0 ? 0.6 + 0.4 * wood : 0);
        if (!keep(suit)) continue;
        let kind = rec.mushroomKind;
        if (!kind || kind === 'mixed') {
          if (wood >= 1) kind = pick(rs, { honey: 0.55, bracket: 0.45 });
          else if (wood > 0) kind = pick(rs, { honey: 0.65, chanterelle: 0.35 });
          else if (sh < 0.25) kind = 'champignon';
          else kind = pick(rs, { flyAgaric: 0.2 + 0.25 * nd, porcini: 0.3 + 0.1 * nd, chanterelle: 0.45 - 0.35 * nd });
        }
        if (kind === 'bracket' && wood < 1) continue; // (brackets only on the wood itself)
        mushroomCluster(w, M, kind, x, z, y, g, rs, trees);
      } else if (type === 1) {
        if (g.m === DEAD) continue;
        if (!keep(clamp01(1.05 - 1.1 * sh))) continue;
        const kind = pick(rs, { tussock: 0.35 * (1 - sh), seedHeads: 0.3 * (1 - sh), sedge: 0.1 + 0.5 * sh, fescue: 0.2 });
        G.push({ p: [x, y, z], k: GRASS_KINDS.indexOf(kind), s: +(0.6 + rs() * 0.8).toFixed(2), yaw: rs() * Math.PI * 2, wilt: 0, gone: 0 });
      } else {
        if (g.m === DEAD) continue;
        // in the sun (and a few in the edge's half-shade: bluebells, foxgloves)
        const open = clamp01((1 - sh) ** 2.2);
        const edge = clamp01(1 - Math.abs(sh - 0.5) / 0.3) * (1 - nd);
        if (!keep(Math.max(open, 0.3 * edge))) continue;
        const kind =
          edge * 0.3 > open
            ? pick(rs, { bluebell: 0.7, foxglove: 0.3 })
            : pick(rs, { daisy: 0.22, clover: 0.14, buttercup: 0.2, poppy: 0.16, cornflower: 0.16, foxglove: 0.04, bluebell: 0.02 + 0.1 * sh });
        const S = FLOWER_SPECIES[kind];
        const k = FLOWER_KINDS.indexOf(kind);
        // (a few together: wildflowers grow in drifts)
        const n = kind === 'foxglove' ? 1 : 1 + Math.floor(rs() * 3);
        for (let q = 0; q < n; q++) {
          const px = x + (q ? (rs() - 0.5) * 0.35 : 0), pz = z + (q ? (rs() - 0.5) * 0.35 : 0);
          const gq = q ? groundAt(w, ...col(px, pz), trees) : g;
          if (!gq || !GROUND_OK.has(gq.m) || gq.m === DEAD) continue;
          F.push({ p: [px, (gq.k + 1) * h, pz], c: S.c, s: +(S.h[0] + rs() * (S.h[1] - S.h[0])).toFixed(3), k, yaw: rs() * Math.PI * 2, wilt: 0, gone: 0 });
        }
      }
    }
    // the fairy rings: out in the open
    for (const [x, z, R, seed] of rec.rings ?? []) {
      const [cx, cz] = col(x, z);
      const g = groundAt(w, cx, cz, trees);
      if (!g || !GROUND_OK.has(g.m) || g.m === DEAD) continue;
      if (e > 0 && shade.cover[cx + w.nx * cz] > 0.35) continue;
      const kind = rec.mushroomKind && rec.mushroomKind !== 'mixed' && rec.mushroomKind !== 'bracket' ? rec.mushroomKind : 'champignon';
      const rs = rng(seed + 5);
      const n = Math.round((2 * Math.PI * R) / 0.22);
      for (let q = 0; q < n; q++) {
        if (rs() < 0.15) continue; // (gaps)
        const a = (q / n) * Math.PI * 2 + (rs() - 0.5) * 0.1;
        const rr = R + (rs() - 0.5) * 0.12;
        const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
        const gq = groundAt(w, ...col(px, pz), trees);
        if (!gq || !GROUND_OK.has(gq.m) || gq.m === DEAD) continue;
        M.push(mushroom(kind, [px, (gq.k + 1) * h, pz], rs, 0.8 + rs() * 0.5));
      }
    }
    if (rec.webCount > 0) placeForestWebs(w, rec, trees);
  }
  if (corn.length) plantCrops(w, corn);
  w.groundCoverVersion = (w.groundCoverVersion ?? 0) + 1;
}

function mushroom(kind, p, r, s = 1) {
  return { p, k: MUSHROOM_KINDS.indexOf(kind), s: +s.toFixed(3), yaw: r() * Math.PI * 2, lean: [(r() - 0.5) * 0.25, (r() - 0.5) * 0.25], n: null, wilt: 0, gone: 0 };
}

/** A cluster of one kind round (x, z): on a log's top or sides (a bracket), or on the ground. */
function mushroomCluster(w, M, kind, x, z, y, g, r, trees) {
  const [a, b] = CLUSTER[kind];
  const n = a + Math.floor(r() * (b - a + 1));
  const h = w.h;
  if (kind === 'bracket') {
    // shelves on the log's side: the way out of the wood (towards the column whose top is lower)
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    let best = null;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = groundAt(w, cx + dx, cz + dz, trees);
      const drop = q ? g.k - q.k : 0;
      if (drop > 0 && (!best || drop > best.drop)) best = { dx, dz, drop, k: q.k };
    }
    if (!best) return;
    const top = (g.k + 1) * h, low = (best.k + 1) * h;
    for (let q = 0; q < n; q++) {
      const yy = low + (top - low) * (0.3 + 0.55 * r());
      const along = (r() - 0.5) * h * 1.6;
      const px = (cx + 0.5 + best.dx * 0.5) * h + (best.dz ? along : 0);
      const pz = (cz + 0.5 + best.dz * 0.5) * h + (best.dx ? along : 0);
      const m = mushroom('bracket', [px, yy, pz], r, 0.6 + 0.7 * r());
      m.n = [best.dx, 0, best.dz];
      m.yaw = Math.atan2(best.dx, best.dz);
      M.push(m);
    }
    return;
  }
  const spread = kind === 'honey' ? 0.12 : kind === 'chanterelle' ? 0.22 : 0.3;
  for (let q = 0; q < n; q++) {
    const px = x + (q ? (r() - 0.5) * spread * 2 : 0), pz = z + (q ? (r() - 0.5) * spread * 2 : 0);
    const gq = q ? groundAt(w, Math.floor(px / h), Math.floor(pz / h), trees) : g;
    if (!gq || !GROUND_OK.has(gq.m)) continue;
    // (young ones among the grown: a button, half the size)
    const s = r() < 0.25 ? 0.45 + 0.2 * r() : 0.75 + 0.55 * r();
    M.push(mushroom(kind, [px, (gq.k + 1) * h, pz], r, s));
  }
}

// ---- webs in the trees ---------------------------------------------------------------------

const RAY_DIRS = 16;

/** Distance from point p to the segment a–b. */
function segDist(p, a, b) {
  const ab0 = b[0] - a[0], ab1 = b[1] - a[1], ab2 = b[2] - a[2];
  const L = ab0 * ab0 + ab1 * ab1 + ab2 * ab2 || 1e-9;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab0 + (p[1] - a[1]) * ab1 + (p[2] - a[2]) * ab2) / L));
  return Math.hypot(p[0] - a[0] - ab0 * t, p[1] - a[1] - ab1 * t, p[2] - a[2] - ab2 * t);
}

/** Is p in something a web can be tied to that is not a tree (the ground, a log, a stone)? */
function solidNotTree(w, p, trees) {
  const x = Math.floor(p[0] / w.h), y = Math.floor(p[1] / w.h), z = Math.floor(p[2] / w.h);
  if (x < 0 || y < 0 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) return false;
  const i = w.idx(x, y, z);
  const m = w.mat[i];
  return m !== 0 && !(w.flags[i] & F_LIQUID) && !trees.has(w.owner[i]);
}

/**
 * Anchor a web on the branches near it (`segs`: [{ a, b, r }]) and on what is not a tree (the
 * voxels): rays in its plane from the hub, as sim/webs.js anchorWeb. Sets web.anchors, web.ok.
 */
export function anchorOnBranches(w, web, segs, trees) {
  const { u, v } = webBasis(web.n);
  web.basis = { u, v };
  const reach = web.radius * 2.4;
  const step = Math.min(0.02, web.radius * 0.08);
  const anchors = [];
  const hit = (q) => {
    for (const s of segs) if (segDist(q, s.a, s.b) < s.r + 0.004) return true;
    return solidNotTree(w, q, trees);
  };
  // the hub clear of everything by a fifth of the radius
  for (const s of segs) if (segDist(web.p, s.a, s.b) < s.r + web.radius * 0.2) return Object.assign(web, { anchors, ok: false });
  if (solidNotTree(w, web.p, trees)) return Object.assign(web, { anchors, ok: false });
  for (let k = 0; k < RAY_DIRS; k++) {
    const a = (k / RAY_DIRS) * Math.PI * 2;
    const dx = Math.cos(a) * u[0] + Math.sin(a) * v[0];
    const dy = Math.cos(a) * u[1] + Math.sin(a) * v[1];
    const dz = Math.cos(a) * u[2] + Math.sin(a) * v[2];
    for (let s = step; s <= reach; s += step) {
      const q = [web.p[0] + dx * s, web.p[1] + dy * s, web.p[2] + dz * s];
      if (hit(q)) {
        anchors.push({ a, r: s, p: q });
        break;
      }
    }
  }
  web.anchors = anchors;
  let gap = Math.PI * 2;
  if (anchors.length >= 2) {
    gap = 0;
    for (let k = 0; k < anchors.length; k++) {
      const a1 = k + 1 < anchors.length ? anchors[k + 1].a : anchors[0].a + Math.PI * 2;
      gap = Math.max(gap, a1 - anchors[k].a);
    }
  }
  web.ok = anchors.length >= 3 && gap <= Math.PI * 1.12;
  return web;
}

/**
 * Hang `rec.webCount` webs in the trees of rec.region: by a branch, a trunk or a shrub's stems,
 * their hub 0.2..2.8 m over the ground (where one walks into them and sees them close to), the
 * plane upright through the branch it hangs from. Appends to world.webs.
 */
export function placeForestWebs(w, rec, trees = treeOwners(w)) {
  const [x0, z0, x1, z1] = rec.region;
  const T = (w.trees ?? []).filter((t) => {
    const b = t.segs?.[0]?.a;
    return b && b[0] >= x0 && b[0] <= x1 && b[2] >= z0 && b[2] <= z1;
  });
  if (!T.length) return 0;
  const r = rng(rec.seed * 31 + 77);
  const W = (w.webs ??= []);
  const want = rec.webCount;
  let made = 0;
  // the segments near a point (of all trees within ~6 m)
  const near = (p, reach) => {
    const out = [];
    for (const t of T) {
      const b = t.segs[0].a;
      if (Math.abs(b[0] - p[0]) > 8 || Math.abs(b[2] - p[2]) > 8) continue;
      for (const s of t.segs) if (segDist(p, s.a, s.b) < reach + s.r) out.push(s);
    }
    return out;
  };
  for (let tries = 0; made < want && tries < want * 40; tries++) {
    const t = T[Math.floor(r() * T.length)];
    const base = (t._foot ??= Math.min(...t.segs.map((q) => Math.min(q.a[1], q.b[1]))));
    // a segment of it low enough
    const low = t.segs.filter((s) => Math.min(s.a[1], s.b[1]) - base < 2.6);
    if (!low.length) continue;
    const s = low[Math.floor(r() * low.length)];
    const f = r();
    const P = [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f, s.a[2] + (s.b[2] - s.a[2]) * f];
    // away from it, across its axis
    const ax = [s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]];
    const al = Math.hypot(...ax) || 1;
    ax[0] /= al; ax[1] /= al; ax[2] /= al;
    let d = [r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5];
    const dp = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2];
    d = [d[0] - dp * ax[0], d[1] - dp * ax[1], d[2] - dp * ax[2]];
    const dl = Math.hypot(...d);
    if (dl < 1e-3) continue;
    d = d.map((c) => c / dl);
    const lowDown = P[1] - base < 0.7;
    const R = lowDown ? 0.08 + r() * 0.14 : 0.14 + r() * 0.26;
    const hub = [P[0] + d[0] * (s.r + R * (0.75 + 0.5 * r())), P[1] + d[1] * (s.r + R * 0.9), P[2] + d[2] * (s.r + R * (0.75 + 0.5 * r()))];
    if (hub[1] - base < 0.15 || hub[1] - base > 2.9) continue;
    // its plane upright through the branch: the normal level, across d
    let n = [d[2], 0, -d[0]];
    let nl = Math.hypot(n[0], n[2]);
    if (nl < 0.3) {
      const a = r() * Math.PI * 2;
      n = [Math.cos(a), 0, Math.sin(a)];
      nl = 1;
    }
    const tilt = (r() - 0.5) * 0.5;
    n = [(n[0] / nl) * Math.cos(tilt), Math.sin(tilt), (n[2] / nl) * Math.cos(tilt)];
    const web = {
      p: hub, n, kind: lowDown && r() < 0.4 ? 'tangle' : 'orb', radius: +R.toFixed(3),
      radials: 14 + Math.floor(r() * 14), turns: 14 + Math.floor(r() * 18),
      dewMode: 'weather', dew: null, seed: Math.floor(r() * 9999) + 1, forest: true,
    };
    anchorOnBranches(w, web, near(hub, R * 2.4), trees);
    if (!web.ok) continue;
    // too close to another?
    if (W.some((o) => Math.hypot(o.p[0] - hub[0], o.p[1] - hub[1], o.p[2] - hub[2]) < (o.radius + R) * 1.1)) continue;
    web.spider = web.kind === 'orb' && r() < 0.4;
    W.push(web);
    made++;
  }
  return made;
}

/**
 * A big web of one's own (a giant spider's, say): its record for world.webs, anchored on the
 * voxels round it (sim/webs.js anchorWeb, on the first heat step) or given `anchors`. Drawn like
 * any other (render/webs.js; seen from further the bigger it is).
 *   bigWeb({ p, n, radius: 3, radials: 36, turns: 40, dew: 'weather', spider: false })
 */
export function bigWeb(o) {
  const n = o.n ?? [1, 0, 0];
  const l = Math.hypot(...n) || 1;
  return {
    p: o.p.slice(), n: n.map((c) => c / l), kind: o.kind ?? 'orb', radius: o.radius ?? 3,
    radials: o.radials ?? Math.round(24 + 4 * Math.min(4, o.radius ?? 3)), turns: o.turns ?? Math.round(26 + 6 * Math.min(4, o.radius ?? 3)),
    dewMode: o.dew ?? 'weather', dew: o.dew === 'heavy' ? 1 : o.dew === 'light' ? 0.35 : o.dew === 'none' ? 0 : null,
    seed: o.seed ?? 1, spider: !!o.spider, big: true, ...(o.anchors ? { anchors: o.anchors, ok: o.anchors.length >= 3, basis: webBasis(n.map((c) => c / l)) } : {}),
  };
}

// ---- heat ----------------------------------------------------------------------------------

/** Once per heat step: what stands in hot air wilts, what is in a fire burns. */
export function stepGroundCover(sim, dt) {
  const w = sim.world;
  const lists = [w.mushrooms, w.grassTufts, w.flowers];
  if (!lists.some((L) => L?.length)) return;
  const T = w.temp, h = w.h;
  let changed = false;
  // (a quarter of them a step, in turn: a fire takes seconds)
  const part = (w._gcPart = ((w._gcPart ?? 0) + 1) % 4);
  for (const L of lists) {
    if (!L) continue;
    for (let k = part; k < L.length; k += 4) {
      const o = L[k];
      if (o.gone) continue;
      if (o.vi == null) {
        const x = Math.floor(o.p[0] / h), y = Math.floor((o.p[1] + 0.02) / h), z = Math.floor(o.p[2] / h);
        o.vi = x >= 0 && y >= 0 && z >= 0 && x < w.nx && y < w.ny && z < w.nz ? w.idx(x, y, z) : -1;
      }
      if (o.vi < 0) continue;
      let t = T[o.vi];
      if (o.vi >= w.nx) t = Math.max(t, T[o.vi - w.nx]); // (the ground under it)
      if (t > BURN_T) {
        o.gone = 1;
        o.wilt = 1;
        changed = true;
      } else if (t > WILT_T && (o.wilt ?? 0) < 1) {
        const before = Math.floor((o.wilt ?? 0) * 4);
        o.wilt = Math.min(1, (o.wilt ?? 0) + (dt * 4 * (t - WILT_T)) / 60);
        if (Math.floor(o.wilt * 4) !== before) changed = true;
      }
    }
  }
  if (changed) w.groundCoverVersion = (w.groundCoverVersion ?? 0) + 1;
}
