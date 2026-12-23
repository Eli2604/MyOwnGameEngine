/**
 * A tree felled (its trunk cut through by a blast): everything of it above the cut swings
 * over as one, about the cut, away from the blast, and lies along the ground (a voxel that
 * comes down where the ground or something else is lies on top of it). The voxels go there at
 * once (they settle from there); the drawn tree (render/trees.js) topples over a couple of
 * seconds, as a falling tree does, to where they are. `t.fall` tells it how:
 * { pivot, axis, angle, t0, cutY, map: old voxel index -> new }.
 *
 * Also here: a body that falls through a tree (stepFallingThroughTrees, called after a flung step,
 * sim/simulation.js): it pushes the leaves aside and sheds some, and a branch it comes down on
 * with enough of its fall behind it snaps: the voxels of that limb beyond the snap let go
 * (F_FALLING, like a blast's snapped branch: sim/explosions.js) and fall. A trunk does not snap
 * that way (a trunk cut through fells it, fellTree above): it only slows him.
 */
import { F_FALLING, F_BROKEN } from './world.js';
import { litterOf, crownOf, leavesOf } from './foliage.js';

// every per-voxel field of the world (world.js), so a felled tree's voxels carry their state with them
const FIELDS = ['mat', 'temp', 'skin', 'fuel', 'moist', 'melt', 'char', 'flags', 'dens', 'owner', 'paint', 'coat', 'crack', 'dE', 'tmax', 'wetSkin', 'skinMelt'];

export function fellTree(sim, t, cutRow, from) {
  const w = sim.world;
  if (t.fall) return false;
  const { h, nx, ny, nz } = w;
  // the trunk's axis at the cut
  const yc = (cutRow + 0.5) * h;
  const s = t.segs.find((q) => q.trunk && Math.min(q.a[1], q.b[1]) <= yc + h && Math.max(q.a[1], q.b[1]) >= yc - h) ?? t.segs[0];
  const f = Math.max(0, Math.min(1, (yc - s.a[1]) / (s.b[1] - s.a[1] || 1)));
  const pivot = [s.a[0] + (s.b[0] - s.a[0]) * f, (cutRow + 1) * h, s.a[2] + (s.b[2] - s.a[2]) * f];
  // it falls away from the blast
  let dx = pivot[0] - from[0];
  let dz = pivot[2] - from[2];
  const l = Math.hypot(dx, dz);
  if (l < 1e-3) {
    const a = sim.rand() * Math.PI * 2;
    dx = Math.cos(a);
    dz = Math.sin(a);
  } else {
    dx /= l;
    dz /= l;
  }
  // a rotation by `angle` about the horizontal axis across the fall (up turns towards dir)
  const axis = [dz, 0, -dx];
  let angle = Math.PI / 2 - 0.08;
  const rotBy = (p, ang) => {
    const v = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
    const c = Math.cos(ang);
    const sn = Math.sin(ang);
    const [kx, ky, kz] = axis;
    const dot = kx * v[0] + ky * v[1] + kz * v[2];
    const cr = [ky * v[2] - kz * v[1], kz * v[0] - kx * v[2], kx * v[1] - ky * v[0]];
    return [0, 1, 2].map((i) => pivot[i] + v[i] * c + cr[i] * sn + [kx, ky, kz][i] * dot * (1 - c));
  };
  const rot = (p) => rotBy(p, angle);
  // what of it is above the cut
  if (w.listDirty) w.rebuildLists();
  const src = [];
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] !== t.owner) continue;
    if (Math.floor(i / nx) % ny <= cutRow) continue;
    src.push(i);
  }
  if (!src.length) return false;
  // how far over it goes: until its wood would go into the ground (or a wall): there it rests
  const own = t.owner;
  const solidAt = (q) => {
    const j = w.voxelAt(q[0], q[1], q[2]);
    return j >= 0 && w.mat[j] && w.owner[j] !== own;
  };
  // (the trunk decides it: limbs and branches under it break on the ground, or it rests on them)
  const wood = [];
  for (const sg of t.segs) {
    if (!sg.trunk) continue;
    const L = Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1], sg.b[2] - sg.a[2]);
    for (let u = 0; u <= 1; u += Math.min(1, 0.3 / (L || 1))) {
      const q = [sg.a[0] + (sg.b[0] - sg.a[0]) * u, sg.a[1] + (sg.b[1] - sg.a[1]) * u, sg.a[2] + (sg.b[2] - sg.a[2]) * u];
      if (q[1] > pivot[1] + h) wood.push(q);
    }
  }
  for (let a = 0.15; a <= Math.PI / 2 - 0.08 + 1e-9; a += 0.05) {
    if (wood.some((p) => solidAt(rotBy(p, a)))) {
      angle = Math.max(0.15, a - 0.05);
      break;
    }
  }
  // take them up (their state), then lay them down where they come to
  const buf = src.map((i) => {
    const o = { i, tint: [w.tint[i * 3], w.tint[i * 3 + 1], w.tint[i * 3 + 2]] };
    for (const f of FIELDS) o[f] = w[f][i];
    return o;
  });
  for (const i of src) w.clearVoxel(i);
  const map = new Map();
  // (nearest the cut first: the trunk lies down before the crown comes onto it)
  buf.sort((a, b) => dist2(w.center(...w.coords(a.i)), pivot) - dist2(w.center(...w.coords(b.i)), pivot));
  for (const o of buf) {
    const q = rot(w.center(...w.coords(o.i)));
    let x = Math.floor(q[0] / h);
    let y = Math.max(0, Math.floor(q[1] / h));
    let z = Math.floor(q[2] / h);
    if (x < 0 || z < 0 || x >= nx || z >= nz || y >= ny) continue;
    // where the ground (or more of the tree) is, it lies on top
    let j = w.idx(x, y, z);
    let up = 0;
    while (w.mat[j] && up < Math.ceil(3 / h) && y + 1 < ny) {
      y++;
      up++;
      j = w.idx(x, y, z);
    }
    if (w.mat[j]) continue;
    for (const f of FIELDS) w[f][j] = o[f];
    // it lies where it came down (held there: the drawn tree follows its voxels by index)
    w.flags[j] = (w.flags[j] | 4) & ~2; // (F_ANCHOR, not F_FALLING)
    w.tint[j * 3] = o.tint[0];
    w.tint[j * 3 + 1] = o.tint[1];
    w.tint[j * 3 + 2] = o.tint[2];
    map.set(o.i, j);
  }
  w.listDirty = true;
  w.structureDirty = true;
  w.geomVersion++;
  t.fall = { pivot, axis, angle, t0: w.time, cutY: pivot[1], map };
  w.events.push({ type: 'treeFall', pos: pivot.slice(), time: w.time, name: 'a tree' });
  w.noises?.push({ p: pivot.slice(), loud: 50, time: w.time, kind: 'crash' });
  return true;
}

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/* ---------------- a body falling through a tree ----------------
 *
 * `stepFallingThroughTrees(sim, men?)` runs after the flung step (sim/simulation.js): each man
 * in the air (m.thrown, point tier) whose body — a ball round his middle `c` — is inside a
 * tree's crown and moving down (or any way fast) pushes through it:
 *   - his leaves part and some are shaken loose (t.foliage.leaf down, litter flying from the
 *     crown point he passes), a burst each step he is among them;
 *   - where he lands on a branch hard enough (his mass × the speed down into it past the
 *     branch's hold: a thin branch holds ~300 N·s of a fall, a thick limb more by its radius),
 *     the limb snaps at that place: its voxels from the snap outwards let go (F_FALLING), its
 *     leaves go with it, and he loses the speed that went into the break (and a little more to
 *     the foliage he tears through) — so he slows branch by branch on the way down, and reaches
 *     the ground slower than a free fall, as a man falling through a tree does;
 *   - a trunk he lands on does not snap (fellTree is for a cut trunk): he is slowed by it.
 * A man already on the ground (phase 'ground'/'lying': rolling through the undergrowth is
 * sim/undergrowth.js) is left alone. Returns how many branches snapped.
 */
const segDist2 = (p, a, b) => {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1)));
  return [dist2(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]), t];
};

/** What a branch of radius r breaks at (N·s of a fall into it): a thin twig little, a limb much. */
export const branchHold = (r = 0.05) => 120 + 9000 * Math.max(0.02, r) * Math.max(0.02, r);

/**
 * Loose leaves from a tree at a place (as its wind sheds them: sim/foliage.js shed, not exported):
 * particles in the crown round `at`, counted in the litter's shed. `n` leaves.
 */
function shakeLoose(w, t, at, n) {
  if (!(n > 0)) return;
  const L = litterOf(w);
  const C = crownOf(t);
  L.shed = (L.shed ?? 0) + n;
  const F = t.foliage;
  if (F) F.leaf = Math.max(0, (F.leaf ?? 1) - n / Math.max(1, leavesOf(t)));
  const k = Math.min(n, 30);
  for (let i = 0; i < k; i++) {
    const a = (L.seed = (L.seed * 16807) % 2147483647) / 2147483647, rr = Math.sqrt((L.seed = (L.seed * 16807) % 2147483647) / 2147483647);
    L.flying.push({
      p: [at[0] + Math.cos(a * 6.28) * rr * 0.6, at[1] + rr * 0.4, at[2] + Math.sin(a * 6.28) * rr * 0.6],
      v: [0, 0, 0], kind: 'leaf', colour: F?.colour ?? [0.3, 0.45, 0.15], size: 0.1,
      spin: [rr * 6, a * 6, rr * 6], ph: rr * 6.28, age: 0, wet: 0,
    });
  }
}

/**
 * Snap limb `seg` of tree `t` at the point `q` on it: its voxels from `q` outwards (further along
 * the limb from its trunk than `q`) let go and fall (F_FALLING), keeping their broken flag (they
 * do not break again). The trunk's side and the rest of the tree stay. → voxels let go.
 */
function snapLimb(w, t, seg, q) {
  if (!seg?.a || !seg?.b || seg.trunk) return 0;
  if (w.listDirty) w.rebuildLists();
  const ab = [seg.b[0] - seg.a[0], seg.b[1] - seg.a[1], seg.b[2] - seg.a[2]];
  const out = [];
  for (let kk = 0; kk < w.solidCount; kk++) {
    const i = w.solids[kk];
    if (w.owner[i] !== t.owner || !w.mat[i] || (w.flags[i] & (F_FALLING | F_BROKEN)) === (F_FALLING | F_BROKEN)) continue;
    const c = w.center(...w.coords(i));
    const [d2, u] = segDist2(c, seg.a, seg.b);
    if (d2 > ((seg.r ?? 0.1) + w.h * 0.9) ** 2) continue;
    const u0 = segDist2(q, seg.a, seg.b)[1];
    if (u < u0 - 1e-6) continue; // (the trunk's side of the snap stays)
    out.push(i);
  }
  for (const i of out) w.flags[i] |= F_FALLING | F_BROKEN;
  if (out.length) {
    w.structureDirty = true;
    w.listDirty = true;
  }
  return out.length;
}

/**
 * Every step (after sim/flung.js stepFlung): a man in the air falling through a tree pushes its
 * leaves aside, sheds some, and snaps the branches he lands on. `men`: the men to watch (default:
 * every flung man in the world); `dt` the step's (s): the way he came this step is swept, not only where he is now
 * (at 17 m/s a step of 0.2 s is 3.4 m: he went through a crown between two looks, no branch met). → branches
 * snapped this step.
 */
export function stepFallingThroughTrees(sim, men = null, dt = sim.dt ?? 0) {
  const w = sim.world;
  const trees = w.trees ?? [];
  if (!trees.length) return 0;
  const list = men ?? (w.enemies ?? []).filter((m) => m.thrown);
  let snapped = 0;
  for (const m of list) {
    const T = m.thrown;
    const c = T?.c ?? (m.plunge ? m.p : null);
    if (!c || !T?.v || T.v[1] > 0.5) continue; // (only falling, not rising: a jump up through a crown is undergrowth's)
    const speed = Math.hypot(T.v[0], T.v[1], T.v[2]);
    if (speed < 1.5) continue;
    // (where he was at the step's start: his way since, in pieces of 0.3 m at most)
    const c0 = [c[0] - T.v[0] * dt, c[1] - T.v[1] * dt, c[2] - T.v[2] * dt];
    const nPath = Math.max(1, Math.min(24, Math.ceil((speed * dt) / 0.3)));
    for (const t of trees) {
      if (t.fall || t.burnt || !t.segs?.length) continue;
      const C = crownOf(t);
      const dh = Math.min(Math.hypot(c[0] - C.c[0], c[2] - C.c[2]), Math.hypot(c0[0] - C.c[0], c0[2] - C.c[2]));
      if (dh > C.r + 1 || Math.max(c[1], c0[1]) < C.base - 1 || Math.min(c[1], c0[1]) > C.c[1] + C.r + 1) continue;
      // (among its leaves: shaken loose, every step he is in the crown)
      shakeLoose(w, t, c, Math.round(20 + speed * 12));
      // (the branch under him: the nearest limb segment within his body's reach, below his middle)
      let best = null, bd = Infinity, bq = null;
      for (let k = nPath; k >= 0; k--) {
        const f = k / nPath, p = [c0[0] + (c[0] - c0[0]) * f, c0[1] + (c[1] - c0[1]) * f, c0[2] + (c[2] - c0[2]) * f];
        for (const s of t.segs) {
          const [d2, u] = segDist2(p, s.a, s.b);
          const d = Math.sqrt(d2);
          if (d < bd) (bd = d), (best = s), (bq = [s.a[0] + (s.b[0] - s.a[0]) * u, s.a[1] + (s.b[1] - s.a[1]) * u, s.a[2] + (s.b[2] - s.a[2]) * u]);
        }
      }
      if (!best || bd > 0.65) continue; // (not on a branch: only the leaves, above)
      const mass = m.mass ?? 75;
      const into = -T.v[1]; // (m/s down into it; a branch met side-on counts less)
      const J = mass * Math.max(0, into);
      if (best.trunk || J <= branchHold(best.r ?? 0.05)) {
        // (it holds: the foliage and the bark take his speed off, a branch bends and throws him on)
        T.v[1] *= 1 - Math.min(0.25, 0.03 + speed * 0.004);
        continue;
      }
      const n = snapLimb(w, t, best, bq);
      if (n === 0) { // (already snapped: its grips are with the falling wood, he just slows a little)
        T.v[1] *= 0.95;
        continue;
      }
      snapped++;
      shakeLoose(w, t, bq, 220 + n * 30);
      // (the break takes the speed that snapped it, and the leaves he tears through a little more)
      const took = Math.min(0.85, branchHold(best.r ?? 0.05) / Math.max(1, J));
      T.v[1] *= 1 - took * 0.8;
      T.v[0] *= 0.85;
      T.v[2] *= 0.85;
      w.events?.push({ type: 'branchSnap', pos: bq.slice(), time: w.time ?? 0, name: 'a branch breaks under a falling man', man: m.name ?? 'a man', voxels: n });
      w.noises?.push({ p: bq.slice(), loud: 35, time: w.time ?? 0, kind: 'snap' });
    }
  }
  return snapped;
}