/**
 * The 40 m ferry's voxels (FEAT-250, WP-FERRY2; no three.js, no DOM): while a ferry afloat is near the eye (the camera,
 * w.eye, else you: src/files/rules/ferryAboard.json voxels.near) its hull, decks, saloons and benches are voxels of the
 * world, as a boat's planking is (sim/buoyancy.js stampFloat, sim/movingBody.js): its float's own, a moving body
 * restamped where it is, their heat, fire and char going with it; they burn (its decks' and saloons' floors and its
 * benches wood: voxels.deck, voxels.bench), are shot through and blown away, and the sea comes in where its hull is
 * holed (sim/buoyancy.js checkPlanking: its hull's voxels its planking). Hidden (F_HIDDEN): the library's ferry is what is
 * drawn (render/transit.js); their fire and smoke are drawn where they burn.
 * Made from its plan as drawn (ferryPlan.js: the hull's sections, the decks' floors, the saloons' walls with their
 * windows' bands of glass, the roofs, the benches), each cell of the world's grid in its box classed by where its middle
 * is in the hull's frame at the float's pose now. Past near + hysteresis m they are taken out of the grid again (what
 * burnt or was shot away remembered by where it was in the hull, gone again when they are put back), and the holes it
 * had stay in its hull (it floods as it did).
 *
 *   ferryVoxelsWanted(w, f, eye)    near enough for its voxels (with the hysteresis: whether it has them now)
 *   putFerryVoxels(w, f, F, owner, lost?)   its voxels into the grid at its pose now: the number made
 *   dropFerryVoxels(w, f)           out of the grid again: → what of it was lost (keys in its frame), or null
 *   classify(F, q, h)               what a point of its hull's frame is: { mat, hull } | null (exported for the tests)
 */
import { MAT } from '../../../sim/materials.js';
import { makeMovingBody, syncBody, alive } from '../../../sim/movingBody.js';
import { ABOARD, hullHalf } from './ferryPlan.js';

const V = ABOARD.voxels;
const PLAN = ABOARD.plan;
const matOf = (name) => MAT[name] ?? MAT.steel;

/** ferryVoxelsWanted: see the head of the file. */
export function ferryVoxelsWanted(w, f, eye) {
  if (!eye || !f?.body?.pose || !w.mat) return false;
  const p = f.body.pose.p;
  const d = Math.hypot(p[0] - eye[0], p[2] - eye[2]);
  return d < V.near + (f.mb ? V.hysteresis : 0);
}

const inBox = (b, x, y, z) => x >= b[0][0] && x <= b[1][0] && y >= b[0][1] && y <= b[1][1] && z >= b[0][2] && z <= b[1][2];

/** classify: see the head of the file. q: [x, y, z] in the hull's frame; h the grid's cell. */
export function classify(F, q, h) {
  const [x, y, z] = q;
  // (a bench's seat: solid wood)
  const seat = ABOARD.bench.seat;
  for (const b of PLAN.benches) {
    const y0 = PLAN.decks[b.deck].y;
    const [x0, z0, x1, z1] = b.box;
    if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && y >= y0 && y < y0 + seat) return { mat: matOf(V.bench), hull: false };
  }
  // (a deck's floor: its top layer)
  for (const d of Object.values(PLAN.decks)) {
    if (y < d.y - h || y >= d.y) continue;
    for (const [x0, z0, x1, z1] of d.floors) {
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (d.y <= PLAN.hull.sections[PLAN.hull.sections.length - 1][0] + 1e-6 && Math.abs(z) > hullHalf(F, x, y)) continue;
      return { mat: matOf(V.deck), hull: false };
    }
  }
  // (a saloon's walls and roof, a cell thick; its windows' band glass)
  for (const B of PLAN.blocks) {
    if (!B.shell || !inBox(B.box, x, y, z)) continue;
    const [a, b] = B.box;
    const wall = x - a[0] < h || b[0] - x < h || z - a[2] < h || b[2] - z < h;
    const roof = b[1] - y < h;
    if (!wall && !roof) return null;
    if (wall && !roof && B.windows && y >= B.windows[0] && y <= B.windows[1]) return { mat: matOf(V.glass), hull: false };
    return { mat: matOf(V.house), hull: false };
  }
  // (its hull: its shell a cell thick, its bottom and its sides up to the main deck)
  const top = PLAN.decks.main.y;
  if (y < 0 || y >= top) return null;
  const inside = (px, py, pz) => py >= 0 && py < top && Math.abs(pz) <= hullHalf(F, px, py);
  if (!inside(x, y, z)) return null;
  if (y < h || !inside(x + h, y, z) || !inside(x - h, y, z) || !inside(x, y, z + h) || !inside(x, y, z - h)) return { mat: matOf(V.hull), hull: true };
  return null;
}

const keyOf = (h, x, y, z) => `${Math.round(x / h)},${Math.round(y / h)},${Math.round(z / h)}`;

/** putFerryVoxels: see the head of the file. */
export function putFerryVoxels(w, f, F, owner, lost = null) {
  const P = f.body?.pose;
  if (!P || !w.mat || f.mb) return 0;
  const h = w.h, R = P.R, p = P.p;
  const L = F.length / 2 + h, B = F.width / 2 + h;
  let yTop = 0;
  for (const b of PLAN.blocks) yTop = Math.max(yTop, b.box[1][1]);
  yTop += h;
  // (its box in the world: the hull frame's corners where it lies now)
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const cx of [-L, L]) for (const cy of [-h, yTop]) for (const cz of [-B, B]) {
    const q = [p[0] + R[0] * cx + R[1] * cy + R[2] * cz, p[1] + R[3] * cx + R[4] * cy + R[5] * cz, p[2] + R[6] * cx + R[7] * cy + R[8] * cz];
    for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], q[a])), (hi[a] = Math.max(hi[a], q[a]));
  }
  const i0 = Math.max(0, Math.floor(lo[0] / h)), i1 = Math.min(w.nx - 1, Math.floor(hi[0] / h));
  const j0 = Math.max(0, Math.floor(lo[1] / h)), j1 = Math.min(w.ny - 1, Math.floor(hi[1] / h));
  const k0 = Math.max(0, Math.floor(lo[2] / h)), k1 = Math.min(w.nz - 1, Math.floor(hi[2] / h));
  const cells = [], hull = new Set();
  const fluid = (m) => m === MAT.water || m === MAT.air;
  for (let k = k0; k <= k1; k++)
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * h - p[0], dy = (j + 0.5) * h - p[1], dz = (k + 0.5) * h - p[2];
        // (into its frame: the transpose of R)
        const q = [R[0] * dx + R[3] * dy + R[6] * dz, R[1] * dx + R[4] * dy + R[7] * dz, R[2] * dx + R[5] * dy + R[8] * dz];
        const c = classify(F, q, h);
        if (!c) continue;
        const idx = w.idx(i, j, k);
        // (not into what is there already: the quay, another boat; the sea's own cells it pushes aside)
        if (w.mat[idx] && !fluid(w.mat[idx])) continue;
        w.setVoxel(idx, c.mat, { owner, hidden: true, anchored: true });
        cells.push(idx);
        if (c.hull) hull.add(idx);
      }
  if (!cells.length) return 0;
  f.own = cells;
  f.voxels = [...hull];
  f.ownSet = null;
  f.mb = makeMovingBody(w, cells, null, { pose: { p: p.slice(), R: R.slice() }, owner, anchor: true, tags: (k, i) => (hull.has(i) ? 1 : 0), seal: (k, i) => hull.has(i) });
  f.n0 = hull.size;
  f.stampT = 0;
  f.check = 0;
  // (what it lost before, lost again: by where it was in its frame)
  if (lost?.size) {
    const mb = f.mb;
    for (let k = 0; k < mb.n; k++) {
      if (!lost.has(keyOf(h, mb.local[3 * k], mb.local[3 * k + 1], mb.local[3 * k + 2]))) continue;
      const c = mb.at[k];
      if (c >= 0 && w.owner[c] === owner) w.clearVoxel(c);
      mb.s.mat[k] = 0;
    }
  }
  return cells.length;
}

/** dropFerryVoxels: see the head of the file. */
export function dropFerryVoxels(w, f) {
  const mb = f?.mb;
  if (!mb) return null;
  syncBody(w, mb);
  const lost = new Set();
  for (let k = 0; k < mb.n; k++) if (!alive(mb, k)) lost.add(keyOf(mb.h, mb.local[3 * k], mb.local[3 * k + 1], mb.local[3 * k + 2]));
  for (const c of [...mb.cells]) if (w.owner[c] === mb.owner) w.clearVoxel(c);
  f.mb = null;
  f.own = [];
  f.voxels = [];
  f.ownSet = null;
  return lost;
}
