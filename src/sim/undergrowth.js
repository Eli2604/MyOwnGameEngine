import { MAT, MATERIALS } from './materials.js';
import { plantAt, TWIG_DENS } from './ground.js';
import { emitSound } from '../ai/perception.js';
import { litterOf, MAX_FLYING } from './foliage.js';
import { leafRustle, twigSnap, branchSwish, macheteChop } from '../audio/physics.js';
import { tearWebs } from './webs.js';
import TRACKING from '../files/rules/tracking.json' with { type: 'json' };
import { cropAround, cropSlow, CORN } from './crops.js';

/**
 * People among the plants (PLAN3 O). A tree's or a shrub's foliage and its thin twigs do not
 * stop a walker (the player, a guard, a soldier): he pushes them aside. Its boughs and trunk do.
 *
 *  - Going through (brushThrough): the leaf and twig voxels in his body's column slow him by how
 *    many there are and how stiff (a leaf gives, a twig less); what he pushes is a spring
 *    (w.bends: the place, how far it is pushed aside, its swing) that the renderer bends the
 *    leaves and twigs round (render/trees.js); left behind, it springs back past its rest and
 *    settles (stepBends). The path finding pays for thick undergrowth (plantCost).
 *  - Cutting (cutPlants): a machete's stroke cuts the leaves and twigs (and a shrub's thin stems)
 *    where it lands; what was hanging on them loses its hold and falls (the structure pass drops
 *    unsupported voxels), and the cut stays cut: a path cut stays open.
 *  - Sound (audio/physics.js): the rustle by how many leaves move and how fast (∝ n v³), the snap
 *    of the twigs he breaks (a dry thin one a sharp crack, a green one a soft creak, by their size
 *    and speed), the swish of a branch springing back, the machete's chop. Each goes into the
 *    world's noises (ai/perception.js emitSound), so the guards hear a man pushing through and
 *    not one creeping; `out.sounds` for the listener's own ears (audio/sound.js).
 *  - A crop field (sim/crops.js, FEAT-473): the standing corn round him slows him too (cropSlow: a broken trail
 *    little), counts for the rustle (CORN.sound.leaves each) and pushes his bend aside (the stalks round him part:
 *    render/cornField.js); what breaks it is his way through the contact image (sim/crops.js cropContacts).
 */

const WOOD = new Set(['wood', 'bark', 'oak', 'willow', 'pine', 'deadWood', 'twigs'].map((n) => MAT[n]).filter(Boolean));
/** How hard each pushes back (a leaf 1), how fast it swings (Hz). */
export const PLANT = { leaf: { stiff: 1, hz: 1.3 }, twig: { stiff: 1.5, hz: 2.4 } };
const MAX_BENDS = 16;

// (what voxel i is to a walker: the one ground lookup's rule, sim/ground.js plantAt)
export { plantAt, TWIG_DENS };
/** Can a body go through voxel i (pushing it aside; or wading through a wall made fluid: sim/passThrough.js w.passCells)? */
export const passable = (w, i) => plantAt(w, i) > 0 || (!!w.passCells && w.passCells.has(i));

let seed = 1;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

/**
 * The plants in a body's column at its feet p: { leaves, twigs, cells, idx: [voxel, kind] },
 * radius r, height ht (a crawl ~0.6 m).
 */
export function plantsAround(w, p, r = 0.32, ht = 1.75) {
  const h = w.h;
  const out = { leaves: 0, twigs: 0, cells: 0, idx: [] };
  const n = Math.ceil(r / h);
  const cx = Math.floor(p[0] / h), cz = Math.floor(p[2] / h);
  const y0 = Math.max(0, Math.floor((p[1] + 0.1) / h)), y1 = Math.min(w.ny - 1, Math.floor((p[1] + ht) / h));
  for (let iz = cz - n; iz <= cz + n; iz++)
    for (let ix = cx - n; ix <= cx + n; ix++) {
      if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) continue;
      if (Math.hypot((ix + 0.5) * h - p[0], (iz + 0.5) * h - p[2]) > r + h * 0.5) continue;
      for (let iy = y0; iy <= y1; iy++) {
        out.cells++;
        const i = ix + w.nx * (iy + w.ny * iz);
        const k = plantAt(w, i);
        if (!k) continue;
        if (k === 1) out.leaves++;
        else out.twigs++;
        out.idx.push(i, k);
      }
    }
  return out;
}

/** How much a body is slowed (its speed × this) by `a` (plantsAround): the stiffer and thicker, the more. */
export function slowOf(a) {
  if (!a.cells) return 1;
  const s = (PLANT.leaf.stiff * a.leaves + PLANT.twig.stiff * a.twigs) / a.cells;
  return Math.max(0.3, 1 / (1 + 1.2 * s));
}

/** The extra cost of a step through (x, y, z) for the path finding (0: open ground). */
export function plantCost(w, x, y, z) {
  const a = plantsAround(w, [x, y, z], 0.25, 1.6);
  return a.cells ? (1 / slowOf(a) - 1) * 1.5 : 0;
}

/** A new bend (spring) at p, radius r, its frequency by what it is. */
function bend(w, p, r, hz, src) {
  const B = (w.bends ??= []);
  if (B.length >= MAX_BENDS) B.shift();
  const b = { p: p.slice(), r, x: 0, v: 0, target: 0, held: true, k: (2 * Math.PI * hz) ** 2, zeta: 0.18, src, leaves: 0, twig: 0.005, peak: 0, swished: false };
  B.push(b);
  return b;
}

/**
 * A body going through the plants this step (b: { p feet, speed m/s, crawl, id/source }):
 * pushes them aside (a spring in w.bends round him), snaps twigs, rustles. Returns
 * { slow (his speed ×), leaves, twigs, sounds: [{ kind, … }], state (b.brush: keep it for the next step) }. The noises go to the world.
 */
const TWIG_KEEP = TRACKING.brush.keep;
export function brushThrough(w, b, dt) {
  const ht = b.crawl ? 0.6 : 1.75;
  const a = plantsAround(w, b.p, b.r ?? 0.32, ht);
  const st = (b.brush ??= { bend: null, acc: 0, rustleT: 0 });
  // (the standing corn round him, sim/crops.js: slower, the rustle, his bend)
  const crop = w.crops ? cropAround(w, b.p, CORN.slow.r) : null;
  const nc = crop ? crop.standing : 0;
  const out = { slow: slowOf(a) * (nc ? cropSlow(crop) : 1), leaves: a.leaves, twigs: a.twigs, sounds: [], state: st, crop: nc };
  const n = a.leaves + a.twigs + nc * CORN.sound.leaves;
  const speed = Math.max(0, b.speed ?? 0);
  // the spider webs he walks into tear (sim/webs.js; out.websTorn: how many)
  if (speed > 0.05 && w.webs?.length) out.websTorn = tearWebs(w, [b.p[0], b.p[1] + ht / 2, b.p[2]], b.r ?? 0.32, ht / 2);
  // what he pushes aside: a spring where he is (a new one every ~0.6 m; the one behind let go)
  if (n > 0 && speed > 0.05) {
    if (!st.bend || !w.bends?.includes(st.bend) || Math.hypot(st.bend.p[0] - b.p[0], st.bend.p[2] - b.p[2]) > 0.6) {
      if (st.bend) st.bend.held = false;
      st.bend = bend(w, [b.p[0], b.p[1] + ht * 0.55, b.p[2]], 0.55 + ht * 0.25, a.twigs > a.leaves * 0.2 ? PLANT.twig.hz : PLANT.leaf.hz, b.source ?? b);
    }
    st.bend.target = Math.min(1, ((a.leaves + a.twigs) / Math.max(1, a.cells)) * 4 + nc / CORN.sound.bendFull) * st.bend.r * 0.45;
    st.bend.leaves = Math.max(st.bend.leaves, n);
  } else if (st.bend) {
    st.bend.held = false;
    st.bend = null;
  }
  if (!n || speed < 0.05) return out;
  // the rustle: a few times a second, by how many leaves move and how fast
  st.rustleT += dt;
  if (st.rustleT > 0.35) {
    const R = leafRustle({ n, speed });
    st.rustleT = 0;
    if (R.dB > 20) {
      emitSound(w, { pos: [b.p[0], b.p[1] + 1, b.p[2]], loudness_dB: R.dB, kind: 'rustle', source: b.source ?? null });
      out.sounds.push({ kind: 'rustle', ...R });
    }
  }
  // twigs bent past breaking: how many, by how many are in the way and how fast he goes
  if (a.twigs) {
    // (eased aside slowly a twig bends and slips past; pushed it is bent past breaking)
    st.acc += a.twigs * Math.max(0, speed - 0.45) ** 1.5 * dt * (b.crawl ? 0.015 : 0.05);
    while (st.acc >= 1) {
      st.acc -= 1;
      const k = Math.floor(rnd() * a.twigs);
      let i = -1;
      for (let j = 0, c = 0; j < a.idx.length; j += 2) if (a.idx[j + 1] === 2 && c++ === k) i = a.idx[j];
      if (i < 0 || !w.mat[i]) continue;
      const d = 2 * Math.sqrt((w.dens[i] * w.h * w.h) / Math.PI);
      const S = twigSnap({ d: Math.min(0.03, d), speed, moist: w.moist[i] });
      const q = w.coords ? w.coords(i) : null;
      const pos = q ? [(q[0] + 0.5) * w.h, (q[1] + 0.5) * w.h, (q[2] + 0.5) * w.h] : [b.p[0], b.p[1] + 0.5, b.p[2]];
      w.clearVoxel(i); // broken off: it lies on the ground (what hung on it falls)
      emitSound(w, { pos, loudness_dB: S.dB, kind: 'snap', source: b.source ?? null });
      out.sounds.push({ kind: 'snap', pos, ...S });
      (w.plantEvents ??= []).push({ kind: 'snap', pos, time: w.time ?? 0, ...S });
      // (a sign of his way for a tracker, sim/tracking.js brush: where, when, whose; the last few hundred)
      const TS = (w.twigSigns ??= []);
      TS.push({ p: [b.p[0], b.p[1], b.p[2]], t: w.time ?? 0, who: b.source ?? null });
      if (TS.length > TWIG_KEEP) TS.shift();
    }
  }
  return out;
}

/** Every step: the bends swing (a damped spring each); one let go swishes back and settles. */
export function stepBends(w, dt) {
  // (the events for the listener's ears: a second's worth)
  if (w.plantEvents?.length && w.plantEvents[0].time < (w.time ?? 0) - 1) w.plantEvents = w.plantEvents.filter((e) => e.time >= (w.time ?? 0) - 1);
  const B = w.bends;
  if (!B?.length) return;
  for (let s = 0; s < 4; s++) {
    const h = dt / 4;
    for (const b of B) {
      if (!b.held) b.target = 0;
      const om = Math.sqrt(b.k);
      // (held against his body it follows it, near critically damped; let go it swings free)
      const acc = -b.k * (b.x - b.target) - 2 * (b.held ? 0.85 : b.zeta) * om * b.v;
      b.v += acc * h;
      b.x += b.v * h;
    }
  }
  for (const b of B) {
    b.peak = Math.max(b.peak, b.x);
    // let go: it springs back past its rest, with the whoosh of its leaves through the air (its
    // fastest, through the rest: ω × how far it was out when let go)
    if (b.held) b.release = b.x;
    if (!b.held && !b.swished && (b.release ?? 0) > 0.06) {
      b.swished = true;
      const v = Math.sqrt(b.k) * b.release;
      const S = branchSwish({ v, d: b.twig, leaves: b.leaves });
      if (S.dB > 20) {
        emitSound(w, { pos: b.p.slice(), loudness_dB: S.dB, kind: 'swish', source: b.src ?? null });
        (w.plantEvents ??= []).push({ kind: 'swish', pos: b.p.slice(), time: w.time ?? 0, ...S });
      }
    }
  }
  w.bends = B.filter((b) => b.held || Math.abs(b.x) > 1e-3 || Math.abs(b.v) > 1e-2);
}

/**
 * A machete's stroke from `from` along dir (unit): the plants within `reach` m ahead and `radius`
 * m of its line are cut (leaves, twigs, a shrub's thin stems; not a bough). What hung on them falls
 * (the structure pass). Returns { cut, leaves, twigs, sound } (sound: the chop if it struck).
 */
export function cutPlants(w, from, dir, { reach = 1.2, radius = 0.4, source = null, speed = 12 } = {}) {
  const h = w.h;
  const out = { cut: 0, leaves: 0, twigs: 0, sound: null };
  let thick = 0;
  const lo = [from[0] - reach - radius, from[1] - reach - radius, from[2] - reach - radius];
  const n = Math.ceil((2 * (reach + radius)) / h);
  for (let a = 0; a <= n; a++)
    for (let c = 0; c <= n; c++)
      for (let e = 0; e <= n; e++) {
        const x = lo[0] + (a + 0.5) * h, y = lo[1] + (c + 0.5) * h, z = lo[2] + (e + 0.5) * h;
        const dx = x - from[0], dy = y - from[1], dz = z - from[2];
        const t = dx * dir[0] + dy * dir[1] + dz * dir[2];
        if (t < 0 || t > reach) continue;
        if (Math.hypot(dx - dir[0] * t, dy - dir[1] * t, dz - dir[2] * t) > radius) continue;
        const i = w.voxelAt(x, y, z);
        const k = plantAt(w, i);
        if (!k) continue;
        if (k === 2) thick = Math.max(thick, 2 * Math.sqrt((w.dens[i] * h * h) / Math.PI));
        w.clearVoxel(i);
        out.cut++;
        if (k === 1) out.leaves++;
        else out.twigs++;
      }
  if (out.cut) {
    const S = macheteChop({ d: Math.max(0.006, thick), v: speed, green: true });
    const pos = [from[0] + dir[0] * reach * 0.6, from[1] + dir[1] * reach * 0.6, from[2] + dir[2] * reach * 0.6];
    emitSound(w, { pos, loudness_dB: S.dB, kind: 'chop', source });
    out.sound = { kind: 'chop', pos, ...S };
    (w.plantEvents ??= []).push({ ...S, kind: 'chop', pos, time: w.time ?? 0, cut: out.cut });
    // the cut leaves flutter down (sim/foliage.js litter)
    {
      const L = litterOf(w);
      for (let k = 0; k < Math.min(24, out.leaves); k++) {
        if (L.flying.length >= MAX_FLYING) L.flying.shift();
        L.flying.push({ p: [pos[0] + (rnd() - 0.5) * 0.6, pos[1] + (rnd() - 0.3) * 0.6, pos[2] + (rnd() - 0.5) * 0.6], v: [dir[0] * 1.5, 0.5, dir[2] * 1.5], kind: 'leaf', colour: [0.25 + 0.1 * rnd(), 0.42 + 0.1 * rnd(), 0.16], size: 0.1, spin: [rnd() * 6, rnd() * 6, rnd() * 6], ph: rnd() * 6.28, age: 0, wet: 0 });
      }
    }
  }
  return out;
}

/** Is a MAT id wood? (for the editor and tests) */
export const isWood = (m) => WOOD.has(m) || MATERIALS[m]?.name === 'wood';
