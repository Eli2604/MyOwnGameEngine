/**
 * A model split into parts and prepared for rigging (FEAT-181, PLAN3 GS `p0Objects`): the step between an
 * object of the 📦 library and a rigged item. Every rigged thing — a palm, a tank, a ship, a car, a pirate —
 * is taken the same way:
 *
 *   1. its parts separated (objects/pieces.js pieces: a region, or faces):
 *        separatePiece(mesh, pieces, ref)   a piece into its connected parts (the frigate's Guns: each gun;
 *                                           her Masts: each mast and the bowsprit; her Fore sails: each sail)
 *        separatePlant(mesh)                a merged plant (one mesh, a TRELLIS palm): its trunk by its axis,
 *                                           followed up from the ground until the crown, and its crown in fronds
 *   2. each part said what it is for its rig (a piece's `rig.use`, objects/partPhysics.js PART_USES; else from
 *      its name and role: useOfPart): rigid, on a pivot (a wheel, a cannon, a turret, a rudder), cloth (a sail),
 *      a line (a cord), bends (a trunk, a mast), flutters (leaves), hangs (fruit), worn (a garment) or carried
 *      (gear);
 *   3. prepareRig(entry, mesh, pieces, { lines }): the skeleton (rig/rigSkeleton.js: bones with their pivots,
 *      axes, limits and parts; IK chains up the bending ones) and the parts' rig (the cloth pinned to a bone, a
 *      line's two ends tied to bones, a garment skinned, gear held); standingRigging(prep) a ship's shrouds and
 *      stays as lines;
 *   4. rigFileOfObject(prep): a rig file (rig/rigFiles.js, PLAN3 GR's format: `fireSim.rigEvents` v2, the
 *      skeleton and its joints as the drivers read them, each pivot in its parent's frame), edited further in the
 *      Rig's Skeleton & IK;
 *   5. groupOfRig(prep, file): a group of it (ai/groups.js, its members objects of the library with that rig).
 *
 * Pure: no three.js, no DOM. The Objects editor's Pieces (objects/panel.js) and the node tests drive it.
 */
import { useOfPart, normalizePhys, PART_USES } from './partPhysics.js';
import { pieceFaces, normalizePieces } from './pieces.js';
import { normalizeSkeleton, setIK, jointsFromSkeleton, parentFrameOf, bonePlaces } from '../rig/rigSkeleton.js';
import { RIG_FILE_KIND, RIG_FILE_VERSION, readRigFile } from '../rig/rigFiles.js';
import { normalizeGroup } from '../ai/groups.js';

const r3 = (v) => Math.round(v * 1000) / 1000 + 0;
const R3 = (p) => p.map(r3);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist = (a, b) => len(sub(a, b));
const AX = ['x', 'y', 'z'];
const slug = (s) => String(s ?? '').replace(/^object \/ /, '').replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^./, (c) => c.toLowerCase()).slice(0, 32) || 'part';

/* ------------------------------------------------------------------ a part's shape */

/** The vertices of a set of triangles (unique). */
function vertsOf(mesh, faces) {
  const seen = new Set();
  for (const t of faces) for (let q = 0; q < 3; q++) seen.add(mesh.idx[t * 3 + q]);
  return seen;
}
/**
 * A part's shape: its bounds, centre, size, its long way (the principal axis of its points) and its two ends
 * along it (the lower first when it stands). faces: triangle numbers (a Set or an array).
 */
export function partShape(mesh, faces) {
  const V = vertsOf(mesh, faces);
  const P = mesh.pos;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], c = [0, 0, 0];
  for (const i of V) for (let k = 0; k < 3; k++) {
    const v = P[i * 3 + k];
    if (v < min[k]) min[k] = v;
    if (v > max[k]) max[k] = v;
    c[k] += v;
  }
  const n = V.size || 1;
  for (let k = 0; k < 3; k++) c[k] /= n;
  // (the covariance, its first eigenvector by power iteration)
  const C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const i of V) {
    const d = [P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a * 3 + b] += d[a] * d[b];
  }
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  let ax = size.map((s, k) => (k === size.indexOf(Math.max(...size)) ? 1 : 0.1));
  for (let it = 0; it < 32; it++) {
    const w = [0, 1, 2].map((a) => C[a * 3] * ax[0] + C[a * 3 + 1] * ax[1] + C[a * 3 + 2] * ax[2]);
    const l = len(w);
    if (!(l > 1e-12)) break;
    ax = w.map((x) => x / l);
  }
  if (!ax.every(Number.isFinite) || !(len(ax) > 0.5)) ax = [0, 1, 0];
  let lo = Infinity, hi = -Infinity;
  for (const i of V) {
    const t = (P[i * 3] - c[0]) * ax[0] + (P[i * 3 + 1] - c[1]) * ax[1] + (P[i * 3 + 2] - c[2]) * ax[2];
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  let ends = [[c[0] + ax[0] * lo, c[1] + ax[1] * lo, c[2] + ax[2] * lo], [c[0] + ax[0] * hi, c[1] + ax[1] * hi, c[2] + ax[2] * hi]];
  if (ends[0][1] > ends[1][1]) ends = [ends[1], ends[0]];
  return { verts: V.size, tris: faces.size ?? faces.length, min, max, center: c, size, axis: ax, ends, length: hi - lo };
}

/* ------------------------------------------------------------------ separating */

/** The connected parts of a set of triangles (vertices welded by place). → [faces arrays], the largest first. */
export function connectedOf(mesh, faces, q = 1e-4) {
  const list = [...faces];
  const key = new Map();
  const vid = (i) => {
    const k = `${Math.round(mesh.pos[i * 3] / q)},${Math.round(mesh.pos[i * 3 + 1] / q)},${Math.round(mesh.pos[i * 3 + 2] / q)}`;
    let v = key.get(k);
    if (v === undefined) key.set(k, (v = key.size));
    return v;
  };
  const tv = list.map((t) => [vid(mesh.idx[t * 3]), vid(mesh.idx[t * 3 + 1]), vid(mesh.idx[t * 3 + 2])]);
  const par = Int32Array.from({ length: key.size }, (_, i) => i);
  const f = (x) => {
    while (par[x] !== x) x = par[x] = par[par[x]];
    return x;
  };
  for (const [a, b, c] of tv) {
    const ra = f(a);
    par[f(b)] = ra;
    par[f(c)] = ra;
  }
  const groups = new Map();
  list.forEach((t, k) => {
    const r = f(tv[k][0]);
    (groups.get(r) ?? groups.set(r, []).get(r)).push(t);
  });
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

/**
 * A piece separated into its connected parts (FEAT-181: the frigate's Guns into her guns), each a piece of its
 * own (its faces; the piece's material, physics, rig use and tags), numbered along the piece's long way; parts
 * under minTris go to the nearest bigger one. ref: the piece's index, id or name. → { pieces, made: [names] }.
 */
export function separatePiece(mesh, pieces, ref, { minTris = 4, max = 128 } = {}) {
  const k = Number.isInteger(ref) ? ref : pieces.findIndex((p) => p.id === ref || p.name.toLowerCase() === String(ref).toLowerCase());
  const P = pieces[k];
  if (!P) throw new Error(`No piece “${ref}” (its pieces: ${pieces.map((p) => p.name).join(', ')}).`);
  const comps = connectedOf(mesh, pieceFaces(mesh, P));
  let big = comps.filter((c) => c.length >= minTris);
  if (big.length < 2) return { pieces, made: [] };
  if (big.length > max) big = big.slice(0, max);
  const centre = (fs) => partShape(mesh, fs).center;
  const cs = big.map(centre);
  for (const small of comps.filter((c) => !big.includes(c))) {
    const s = centre(small);
    let j = 0, bd = Infinity;
    cs.forEach((q, i) => {
      const d = dist(q, s);
      if (d < bd) (bd = d), (j = i);
    });
    big[j] = big[j].concat(small);
  }
  // (numbered the way they spread most: bow to stern, or bottom to top)
  const spread = [0, 1, 2].map((k) => Math.max(...cs.map((q) => q[k])) - Math.min(...cs.map((q) => q[k])));
  const a = spread.indexOf(Math.max(...spread));
  const order = big.map((fs, i) => [fs, cs[i]]).sort((x, y) => x[1][a] - y[1][a] || x[1][0] - y[1][0]);
  const base = P.name.replace(/s$/i, '') || P.name;
  const made = order.map(([fs], i) => ({ ...P, id: `${P.id}-${i + 1}`, name: `${base} ${i + 1}`.slice(0, 60), regions: [], faces: fs.slice().sort((x, y) => x - y) }));
  const out = pieces.slice(0, k).concat(made, pieces.slice(k + 1));
  return { pieces: normalizePieces(out), made: made.map((m) => m.name) };
}

/**
 * A plant of one merged mesh (a TRELLIS palm: no regions, one connected surface) separated by its shape: its
 * trunk followed up from the ground — each height's slice of points near the axis of the one below — until
 * the slice widens into the crown; the rest the crown, in `fronds` pieces by their direction round the trunk's
 * top (the sectors turned to cut where the fewest triangles are). faces: of these triangles only (null: all).
 * → { pieces: [Trunk, Frond 1 …], trunk: { base, top, radius }, crown: [x, y, z] }.
 */
export function separatePlant(mesh, { fronds = 6, faces = null, slices = 24, widen = 1.45 } = {}) {
  const P = mesh.pos, I = mesh.idx;
  const nt = I.length / 3;
  const F = faces ? [...faces] : Array.from({ length: nt }, (_, t) => t);
  const V = [...vertsOf(mesh, F)];
  let y0 = Infinity, y1 = -Infinity;
  for (const i of V) (y0 = Math.min(y0, P[i * 3 + 1])), (y1 = Math.max(y1, P[i * 3 + 1]));
  const H = y1 - y0 || 1, dy = H / slices;
  const S = Array.from({ length: slices }, () => []);
  for (const i of V) S[Math.min(slices - 1, Math.floor((P[i * 3 + 1] - y0) / dy))].push(i);
  const mean = (L) => [L.reduce((s, i) => s + P[i * 3], 0) / L.length, L.reduce((s, i) => s + P[i * 3 + 2], 0) / L.length];
  const pct = (a, q) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
  let c = mean(S[0]);
  const r0 = pct(S[0].map((i) => Math.hypot(P[i * 3] - c[0], P[i * 3 + 2] - c[1])), 0.9) || H * 0.03;
  const axis = [], rad = [];
  let crownK = -1;
  for (let k = 0; k < slices; k++) {
    let cc = c, near = [];
    for (let it = 0; it < 3; it++) {
      near = S[k].filter((i) => Math.hypot(P[i * 3] - cc[0], P[i * 3 + 2] - cc[1]) < Math.max(r0 * 2.2, H * 0.02));
      if (!near.length) break;
      cc = mean(near);
    }
    const r = near.length ? pct(near.map((i) => Math.hypot(P[i * 3] - cc[0], P[i * 3 + 2] - cc[1])), 0.9) : rad.at(-1) ?? r0;
    if (k >= 3 && crownK < 0) {
      const med = pct(rad, 0.5);
      if (r > med * widen || !near.length) crownK = k;
    }
    if (crownK >= 0) break;
    axis.push(cc);
    rad.push(r);
    c = cc;
  }
  if (crownK < 0) crownK = Math.max(3, Math.floor(slices / 2));
  const crownY = y0 + crownK * dy;
  const top = axis.at(-1);
  const trunk = [], leaves = [];
  for (const t of F) {
    let x = 0, y = 0, z = 0;
    for (let q = 0; q < 3; q++) (x += P[I[t * 3 + q] * 3]), (y += P[I[t * 3 + q] * 3 + 1]), (z += P[I[t * 3 + q] * 3 + 2]);
    (x /= 3), (y /= 3), (z /= 3);
    const k = Math.min(axis.length - 1, Math.max(0, Math.floor((y - y0) / dy)));
    if (y < crownY && Math.hypot(x - axis[k][0], z - axis[k][1]) < Math.max(rad[k] * 1.8, r0)) trunk.push(t);
    else leaves.push([t, Math.atan2(z - top[1], x - top[0])]);
  }
  // the crown's fronds: sectors round the trunk's top, turned to cut where the fewest are
  const n = Math.max(1, Math.min(16, fronds | 0));
  const W = (2 * Math.PI) / n;
  let best = 0, bc = Infinity;
  for (let o = 0; o < W; o += W / 12) {
    let cut = 0;
    for (const [, a] of leaves) {
      const u = ((((a - o) % W) + W) % W) / W;
      if (u < 0.06 || u > 0.94) cut++;
    }
    if (cut < bc) (bc = cut), (best = o);
  }
  const sect = Array.from({ length: n }, () => []);
  for (const [t, a] of leaves) sect[Math.floor(((((a - best) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / W) % n].push(t);
  const pieces = [{ id: 'piece-trunk', name: 'Trunk', regions: [], faces: trunk, material: 'wood', phys: { role: 'trunk' }, rig: { use: 'bend' }, tags: [] }];
  sect.filter((s) => s.length).forEach((s, i) => pieces.push({ id: `piece-frond-${i + 1}`, name: n === 1 ? 'Leaves' : `Frond ${i + 1}`, regions: [], faces: s, material: 'cotton', phys: { role: 'leaves' }, rig: { use: 'flutter' }, tags: [] }));
  return { pieces: normalizePieces(pieces), trunk: { base: R3([axis[0][0], y0, axis[0][1]]), top: R3([top[0], crownY, top[1]]), radius: r3(pct(rad, 0.5)) }, crown: R3([top[0], crownY, top[1]]) };
}

/* ------------------------------------------------------------------ the rig */

/** What each use makes (the panel's readout). */
export const USE_MAKES = {
  rigid: 'goes with the bone it is on',
  pivot: 'a bone at its pivot (its axis and limits)',
  cloth: 'cloth pinned to the nearest bone',
  line: 'a line, its ends tied to the nearest bones',
  bend: 'a chain of bones with an IK chain',
  flutter: 'a bone where it hangs, fluttering',
  hang: 'a bone where it hangs, it can drop',
  garment: 'skinned to the nearest bone',
  gear: 'held by the nearest bone',
};

/** A pivot's place, axis and limits by what it is (its role, its name), from its shape. */
function pivotOf(sh, piece, whole) {
  const role = normalizePhys(piece.phys)?.role ?? '';
  const name = piece.name.toLowerCase();
  const own = piece.rig?.axis;
  const flat = (v) => [v[0], 0, v[2]];
  const toCentre = (p) => Math.hypot(p[0] - whole.center[0], p[2] - whole.center[2]);
  const smallest = AX[sh.size.indexOf(Math.min(...sh.size))];
  if (role === 'wheel' || /wheel|tyre|tire/.test(name)) return { at: sh.center, axis: own ?? smallest, kind: 'wheel' };
  if (role === 'turret' || /turret/.test(name)) return { at: [sh.center[0], sh.min[1], sh.center[2]], axis: own ?? 'y', min: -Math.PI, max: Math.PI, kind: 'turret' };
  if (role === 'gun' || /gun|cannon|carronade/.test(name)) {
    // (the breech the end nearer the middle of the whole; it turns at its trunnions, a quarter along; elevates about the level line across it)
    const [a, b] = sh.ends;
    const [br, mz] = toCentre(a) <= toCentre(b) ? [a, b] : [b, a];
    const dir = flat(sub(mz, br));
    const across = [-dir[2], 0, dir[0]];
    return { at: lerp(br, mz, 0.25), axis: own ?? AX[across.map(Math.abs).indexOf(Math.max(...across.map(Math.abs)))], min: -0.15, max: 0.35, kind: 'gun' };
  }
  if (role === 'rudder' || /rudder|tiller/.test(name)) {
    const fwd = toCentre([sh.min[0], 0, sh.center[2]]) < toCentre([sh.max[0], 0, sh.center[2]]) ? sh.min[0] : sh.max[0];
    return { at: [fwd, sh.center[1], sh.center[2]], axis: own ?? 'y', min: -0.6, max: 0.6, kind: 'rudder' };
  }
  if (role === 'yard' || /yard|boom|gaff/.test(name)) return { at: sh.center, axis: own ?? 'y', min: -0.7, max: 0.7, kind: 'yard' };
  if (role === 'door' || /door|hatch|lid/.test(name)) return { at: [sh.min[0], sh.center[1], sh.center[2]], axis: own ?? 'y', min: 0, max: 1.5, kind: 'door' };
  return { at: sh.center, axis: own ?? 'y', kind: 'turn' };
}
const inBox = (p, sh, grow = 0.05) => [0, 1, 2].every((k) => p[k] >= sh.min[k] - sh.size[k] * grow - 1e-3 && p[k] <= sh.max[k] + sh.size[k] * grow + 1e-3);

/**
 * The rig prepared from an object's pieces (FEAT-181): its skeleton — a root (`body`) at its base; a bone for
 * each part on a pivot (at its pivot, on the part it stands on: a gun on its turret), a chain for each part
 * that bends (up its long way, with an IK chain), a bone for each part that flutters or hangs (where it hangs,
 * on the nearest bone) — and the parts' rig: [{ piece, name, use, bone | pin | ends | skinTo | holdBy }].
 * lines: [{ name, from, to }] more lines (an end a bone's name or a point). → prep.
 */
export function prepareRig(entry, mesh, pieces, { lines = [] } = {}) {
  const all = new Set(Array.from({ length: mesh.idx.length / 3 }, (_, t) => t));
  const whole = partShape(mesh, all);
  const items = pieces.map((p) => ({ piece: p, use: useOfPart(p), faces: pieceFaces(mesh, p) })).filter((q) => q.faces.size);
  for (const q of items) q.shape = partShape(mesh, q.faces);
  const bones = [{ name: 'body', label: entry?.name ?? 'Body', parent: null, pivot: R3([whole.center[0], whole.min[1], whole.center[2]]), axis: 'y', parts: [] }];
  const names = new Set(['body']);
  const unique = (s) => {
    let n = s, i = 2;
    while (names.has(n)) n = `${s}${i++}`;
    names.add(n);
    return n;
  };
  const owner = new Map(); // (a piece's bones, for its children: [[bone name, its shape]])
  const ik = [];
  const nearestBone = (p, among = bones) => {
    let b = 'body', bd = Infinity;
    for (const B of among) {
      const d = dist(B.pivot, p);
      if (d < bd) (bd = d), (b = B.name);
    }
    return b;
  };
  // the parent a point stands on: the smallest bending or pivoted part whose box holds it (its nearest bone), else the body
  // (or, its point in none, the smallest bigger one its own box overlaps: a gun whose trunnions stand out of its turret)
  const vol = (sh) => sh.size[0] * sh.size[1] * sh.size[2];
  const overlaps = (a, b) => [0, 1, 2].every((k) => a.min[k] <= b.max[k] && b.min[k] <= a.max[k]);
  const standsOn = (p, self, loose = false) => {
    let best = null, bv = Infinity;
    for (const q of items) {
      if (q === self || !owner.has(q)) continue;
      if (!inBox(p, q.shape) && !(loose && self && vol(q.shape) > vol(self.shape) && overlaps(q.shape, self.shape))) continue;
      const v = q.shape.size[0] * q.shape.size[1] * q.shape.size[2];
      if (v < bv) (bv = v), (best = q);
    }
    if (!best) return 'body';
    let b = owner.get(best)[0], bd = Infinity;
    for (const n of owner.get(best)) {
      const B = bones.find((x) => x.name === n);
      const d = dist(B.pivot, p);
      if (d < bd) (bd = d), (b = n);
    }
    return b;
  };
  // 1. what bends (a trunk, a mast): a chain up its long way, the tallest first (a mast before its yards)
  // (a small one — a mast's cap, a top — goes rigid on what it stands on)
  const big = Math.max(...whole.size);
  for (const q of items) if (q.use === 'bend' && q.shape.length < big * 0.06 && !q.piece.rig?.use) q.use = 'rigid';
  for (const q of items.filter((x) => x.use === 'bend').sort((a, b) => a.shape.min[1] - b.shape.min[1] || b.shape.length - a.shape.length)) {
    const nb = q.shape.length > whole.size[1] * 0.4 ? 4 : q.shape.length > whole.size[1] * 0.15 ? 3 : 2;
    const [lo, hi] = q.shape.ends;
    const base = slug(q.piece.name);
    const across = AX[q.shape.axis.map(Math.abs).indexOf(Math.min(...q.shape.axis.map(Math.abs)))];
    let parent = standsOn(lo, q);
    const chain = [];
    for (let k = 0; k < nb; k++) {
      const name = unique(`${base}_${k}`);
      bones.push({ name, label: `${q.piece.name} ${k + 1}`, parent, pivot: R3(lerp(lo, hi, k / nb)), axis: across, min: -0.35, max: 0.35, parts: k === 0 ? [q.piece.name] : [] });
      chain.push(name);
      parent = name;
    }
    owner.set(q, chain);
    if (chain.length > 1) ik.push({ id: `ik-${base}`, label: `${q.piece.name} (tip)`, end: chain.at(-1), chain: chain.slice(0, -1), target: R3(hi) });
  }
  // 2. what turns on a pivot: the larger first (a turret before its gun)
  for (const q of items.filter((x) => x.use === 'pivot').sort((a, b) => b.shape.size[0] * b.shape.size[1] * b.shape.size[2] - a.shape.size[0] * a.shape.size[1] * a.shape.size[2])) {
    const pv = pivotOf(q.shape, q.piece, whole);
    const name = unique(slug(q.piece.name));
    bones.push({ name, label: q.piece.name, parent: standsOn(pv.at, q, true), pivot: R3(pv.at), axis: pv.axis, ...(pv.min !== undefined ? { min: pv.min, max: pv.max } : {}), parts: [q.piece.name] });
    owner.set(q, [name]);
    q.pivot = pv.kind;
  }
  // 3. what flutters or hangs: a bone where it hangs (its end nearest a bone of what bends or turns), on that bone
  const holders = bones.slice();
  const pivotOfBone = (n) => holders.find((B) => B.name === n).pivot;
  for (const q of items.filter((x) => x.use === 'flutter' || x.use === 'hang')) {
    const [a, b] = q.shape.ends;
    // (leaves grow from the tips of what bends — a frond from the trunk's top, however it droops)
    const tips = [...owner.entries()].filter(([x]) => x.use === 'bend').map(([, ch]) => holders.find((B) => B.name === ch.at(-1)));
    const tip = q.use === 'flutter' && tips.length ? tips.reduce((s, B) => (dist(B.pivot, q.shape.center) < dist(s.pivot, q.shape.center) ? B : s)) : null;
    const hangAt = q.use === 'hang' ? [q.shape.center[0], q.shape.max[1], q.shape.center[2]] : tip ? (dist(tip.pivot, a) <= dist(tip.pivot, b) ? a : b) : dist(pivotOfBone(nearestBone(a, holders)), a) <= dist(pivotOfBone(nearestBone(b, holders)), b) ? a : b;
    const parent = tip ? tip.name : nearestBone(hangAt, holders);
    const d = sub(q.shape.center, hangAt);
    const across = AX[[Math.abs(d[2]), 0, Math.abs(d[0])].indexOf(Math.max(Math.abs(d[2]), Math.abs(d[0])))];
    const name = unique(slug(q.piece.name));
    bones.push({ name, label: q.piece.name, parent, pivot: R3(hangAt), axis: across, min: q.use === 'hang' ? -0.4 : -0.3, max: q.use === 'hang' ? 0.4 : 0.3, parts: [q.piece.name] });
    owner.set(q, [name]);
  }
  // the parts' rig
  const parts = [];
  for (const q of items) {
    const P = { piece: q.piece.id, name: q.piece.name, use: q.use };
    if (owner.has(q)) P.bone = owner.get(q)[0];
    if (q.use === 'bend') P.bones = owner.get(q);
    if (q.pivot) P.pivot = q.pivot;
    if (q.use === 'rigid') P.bone = standsOn(q.shape.center, q);
    if (q.use === 'cloth') {
      const pin = q.piece.rig?.pin ?? 'top';
      const at = pin === 'bottom' ? [q.shape.center[0], q.shape.min[1], q.shape.center[2]] : [q.shape.center[0], q.shape.max[1], q.shape.center[2]];
      Object.assign(P, { pin, at: R3(at), pinTo: nearestBone(at) });
    }
    if (q.use === 'line') Object.assign(P, { ends: q.shape.ends.map((e) => ({ at: R3(e), bone: nearestBone(e) })), length: r3(q.shape.length) });
    if (q.use === 'garment') P.skinTo = nearestBone(q.shape.center);
    if (q.use === 'gear') P.holdBy = nearestBone(q.shape.center);
    parts.push(P);
  }
  for (const B of bones) if (B.name !== 'body') for (const n of B.parts) bones[0].parts = bones[0].parts.filter((x) => x !== n);
  bones[0].parts = items.filter((q) => q.use === 'rigid' && parts.find((p) => p.piece === q.piece.id)?.bone === 'body').map((q) => q.piece.name);
  // (each bone driven by the item's pose: state.pose[bone], what the walk's rig objects and the Rig's transport set)
  for (const B of bones) if (B.name !== 'body') B.drive = `pose.${B.name}`;
  // (its bones were placed in the object's frame; the skeleton keeps each pivot in its parent's, as every skeleton does: rig/rigSkeleton.js)
  const PF = parentFrameOf({ bones });
  let skeleton = normalizeSkeleton({ bones: PF.bones.map((b) => ({ ...b, pivot: R3(b.pivot) })), ik: [] });
  for (const c of ik) skeleton = setIK(skeleton, c);
  const prep = { object: entry?.id ?? null, label: entry?.name ?? 'Object', size: R3(whole.size), bounds: { min: R3(whole.min), max: R3(whole.max) }, skeleton, parts };
  for (const L of lines) addLine(prep, L);
  return prep;
}

/** A line added to a prepared rig: { name, from, to, sag } (an end a bone's name or a point [x, y, z]). → the part. */
export function addLine(prep, { name = 'Line', from, to, sag = 0.02 } = {}) {
  // (the bones where they are in the object: a line's ends are points of it)
  const W = bonePlaces(prep.skeleton);
  const end = (e) => {
    if (typeof e === 'string') {
      if (!W[e]) throw new Error(`No bone “${e}” to tie a line to`);
      return { at: R3(W[e]), bone: e };
    }
    if (!Array.isArray(e) || e.length < 3) throw new Error('A line’s end: a bone’s name or a point [x, y, z]');
    let b = 'body', bd = Infinity;
    for (const B of prep.skeleton.bones) {
      const d = dist(W[B.name], e);
      if (d < bd) (bd = d), (b = B.name);
    }
    return { at: R3(e), bone: b };
  };
  const ends = [end(from), end(to)];
  const P = { piece: null, name: String(name).slice(0, 60), use: 'line', ends, length: r3(dist(ends[0].at, ends[1].at)), sag };
  prep.parts.push(P);
  return P;
}

/**
 * A ship's standing rigging as lines (FEAT-181: the cords as lines): for each mast (a bending part standing
 * over half the hull's height), two shrouds from high on it down to either side of the hull abreast of it, and
 * a stay from its top forward to the foot of the mast ahead (the foremost's to the bow). → the lines added.
 */
export function standingRigging(prep) {
  const { min, max } = prep.bounds;
  const along = max[0] - min[0] >= max[2] - min[2] ? 0 : 2, side = 2 - along;
  const bone = (n) => prep.skeleton.bones.find((b) => b.name === n);
  const W = bonePlaces(prep.skeleton);
  const bends = prep.parts.filter((p) => p.use === 'bend' && /mast|sprit/i.test(p.name));
  // (a mast in sections — the lower mast, its topmast, its topgallant —: one stack, from the deck up)
  const firstOf = new Map(bends.map((p) => [p.bones[0], p]));
  const onBend = (p) => bends.some((q) => q !== p && q.bones.includes(bone(p.bones[0]).parent));
  const masts = bends.filter((p) => !onBend(p)).map((p) => {
    const chain = p.bones.slice();
    for (let more = true; more;) {
      more = false;
      const up = prep.skeleton.bones.find((b) => b.parent === chain.at(-1) && firstOf.has(b.name));
      if (up) (chain.push(...firstOf.get(up.name).bones), (more = true));
    }
    return { name: p.name, foot: W[chain[0]].slice(), top: W[chain.at(-1)].slice(), bones: chain };
  });
  // (the bowsprit lies along the hull; the masts stand)
  const tall = masts.filter((m) => m.top[1] - m.foot[1] > (max[1] - min[1]) * 0.25);
  const sprit = masts.filter((m) => !tall.includes(m)).sort((a, b) => Math.abs(b.top[along] - b.foot[along]) - Math.abs(a.top[along] - a.foot[along]))[0];
  const bowSign = sprit ? Math.sign(sprit.top[along] - (min[along] + max[along]) / 2) || 1 : 1;
  tall.sort((a, b) => (b.foot[along] - a.foot[along]) * bowSign);
  const made = [];
  const deckY = min[1] + (max[1] - min[1]) * 0.12;
  tall.forEach((m, i) => {
    for (const s of [-1, 1]) {
      const to = m.foot.slice();
      to[1] = Math.max(deckY, m.foot[1]);
      to[side] = s < 0 ? min[side] + (max[side] - min[side]) * 0.12 : max[side] - (max[side] - min[side]) * 0.12;
      made.push(addLine(prep, { name: `${m.name}: shroud ${s < 0 ? 'port' : 'starboard'}`, from: m.bones.at(-1), to }));
    }
    const ahead = tall[i - 1];
    const to = ahead ? ahead.foot.slice() : sprit ? sprit.top.slice() : (() => { const p = m.foot.slice(); p[along] = bowSign > 0 ? max[along] : min[along]; return p; })();
    made.push(addLine(prep, { name: `${m.name}: stay`, from: m.bones.at(-1), to }));
  });
  return made;
}

/** The prepared rig's animations by what it has (rig/rigEvents.js animations: the Rig's Animations section plays them). */
export function prepAnimations(prep) {
  const has = (u, k = null) => prep.parts.some((p) => p.use === u && (!k || p.pivot === k));
  const A = [];
  const add = (id, name, target, clip, length) => A.push({ id, name, target, clip, length, loop: true, speed: 1 });
  if (has('bend') || has('flutter')) add('anim-sway', 'Sway in the wind', 'object', 'sway', 4);
  if (has('pivot', 'wheel')) add('anim-wheels', 'Wheels turn', 'object', 'spin', 2);
  if (has('pivot', 'turret')) add('anim-traverse', 'Turret traverse', prep.parts.find((p) => p.pivot === 'turret').bone, 'traverse', 6);
  if (has('pivot', 'gun')) add('anim-elevate', 'Guns elevate', 'object', 'elevate', 3);
  if (has('pivot', 'rudder')) add('anim-steer', 'Steer', prep.parts.find((p) => p.pivot === 'rudder').bone, 'steer', 6);
  if (has('pivot', 'yard')) add('anim-brace', 'Brace the yards', 'object', 'brace', 8);
  if (has('cloth')) add('anim-cloth', 'Cloth fills and flaps', 'object', 'cloth', 5);
  if (has('hang')) add('anim-drop', 'Drop what hangs', 'object', 'drop', 1.5);
  return A;
}

/**
 * The prepared rig as a rig file (rig/rigFiles.js, GR's format: `fireSim.rigEvents` v1): one rig of the object,
 * its skeleton and the joints the drivers read (rigSkeleton.js jointsFromSkeleton), its parts' rig, its
 * animations. → the file (checked by readRigFile).
 */
export function rigFileOfObject(prep, { id = null, label = null, note = null, animations = null } = {}) {
  const rid = id ?? slug(prep.label);
  const S = normalizeSkeleton(prep.skeleton);
  const uses = {};
  for (const p of prep.parts) uses[p.use] = (uses[p.use] ?? 0) + 1;
  const file = {
    kind: RIG_FILE_KIND,
    version: RIG_FILE_VERSION,
    note: note ?? `${prep.label}, prepared from its parts in the 📦 Objects editor (objects/rigPrep.js): ${Object.entries(uses).map(([u, n]) => `${n} ${u}`).join(', ')}; its skeleton edited in the Rig's Skeleton & IK.`,
    rigs: {
      [rid]: {
        id: rid,
        label: label ?? prep.label,
        object: prep.object,
        driver: 'objects/rigPrep.js',
        skeleton: S,
        joints: jointsFromSkeleton(S),
        parts: prep.parts,
        animations: animations ?? prepAnimations(prep),
        events: [],
      },
    },
  };
  return readRigFile(file);
}

/** What a prepared rig has, in a line (the panel's status). */
export function describePrep(prep) {
  const uses = {};
  for (const p of prep.parts) uses[p.use] = (uses[p.use] ?? 0) + 1;
  return `${prep.skeleton.bones.length} bones, ${prep.skeleton.ik.length} IK chains; ${Object.entries(uses).map(([u, n]) => `${n} ${PART_USES[u] ? u : u}`).join(', ')}`;
}

/**
 * A group of the rigged item (ai/groups.js, its members library objects with their rig: a grove of palms, a
 * platoon of tanks, a squadron of ships): { name, count, spacing, shape (a formation), file, rig }. → the group.
 */
export function groupOfRig(prep, { file = null, rig = null, name = null, count = 3, spacing = null, shape = 'line' } = {}) {
  const span = Math.max(prep.size?.[0] ?? 1, prep.size?.[2] ?? 1);
  return normalizeGroup({
    id: `grp-${slug(name ?? prep.label)}`,
    name: name ?? `${prep.label} group`,
    kind: 'objects',
    members: [{ object: prep.object, count, ...(file ? { rig: rig ? `${file}#${rig}` : file } : {}), label: prep.label }],
    formation: { shape, spacing: spacing ?? Math.max(1, Math.round(span * 1.5 * 10) / 10) },
  });
}
