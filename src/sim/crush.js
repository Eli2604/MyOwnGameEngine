import { MATERIALS, mechanics } from './materials.js';
import { F_ANCHOR, F_FALLING } from './world.js';
import { launchVoxel } from './vessels.js';
import { markDamaged } from './collapseMarks.js';
import { raiseDust } from './groundDust.js';
import { simRandom } from './rng.js';
import { tiersOf } from '../render/quality.js';

/**
 * The debris of a ram by the quality tier (render/quality.js: the presets' `debris`): `chunks`
 * rigid lumps at once at most (past it what breaks falls as flying voxels, cheaper), `perRam`
 * voxels broken out by one blow at most (the rest of its energy cracks what is left).
 */
export const DEBRIS_TIERS = tiersOf('debris');
/** The quality tier's debris budget (render/view.js setQuality; node and the tests: high's, as it was). */
export function setDebrisTier(w, level) {
  if (w) w.debrisTier = DEBRIS_TIERS[level] ? level : 'high';
}
const debrisOf = (w) => DEBRIS_TIERS[w.debrisTier ?? 'high'] ?? DEBRIS_TIERS.high;

// (the ground itself does not give: a foot comes down on it, it does not stamp a hole in the island)
const GROUND = new Set(['soil', 'quarrySand', 'grass', 'beachSand', 'sand', 'gravel', 'hillRock', 'bedrock', 'basalt', 'mud', 'tephra', 'whiteSand', 'blackSand', 'desertSand', 'pebbles', 'coral', 'sinter']);

/**
 * A great weight coming down on what is built (a dragon stamping on a roof, slamming into a
 * wall): what is within `r` of p cracks, more the nearer and the harder (`force`, ~1 for a
 * dragon's foot). Glass breaks at once; tiles, boards and thin stuff go sooner than stone.
 * What is cracked through breaks off and is knocked away from `from` (it falls: what it held
 * up loses its support and comes down too, the next support check). Returns how many broke.
 */
export function crush(sim, p, r, force, from) {
  const w = sim.world;
  let broke = 0;
  sim.forSphere(p, r, (i) => {
    const m = w.mat[i];
    if (!m) return;
    const M = MATERIALS[m];
    // (steel plate, a deck, a hull does not give under a foot: it dents, nothing breaks off)
    if (M.fluidity >= 0.95 || GROUND.has(M.name) || M.density > 5000) return;
    const [x, y, z] = w.coords(i);
    if (y <= 1) return;
    const c = w.center(x, y, z);
    const d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
    if (d > r) return;
    if (M.shatterTemp !== Infinity) {
      w.flags[i] |= F_FALLING;
      broke++;
      return;
    }
    // how much it takes: heavy, dense stuff (stone, brick) more; tiles, boards, plaster less
    const toughness = Math.max(0.35, Math.min(2.2, (M.density * w.dens[i]) / 1100));
    w.crack[i] += (force * 1.4 * (1 - d / r)) / toughness;
    if (w.crack[i] < 1) return;
    w.flags[i] &= ~F_ANCHOR;
    const v = [c[0] - from[0], 0, c[2] - from[2]];
    const l = Math.hypot(v[0], v[2]) || 1;
    const s = Math.max(1, 1.5 * w.h) + 2.5 * sim.rand(); // (clear of its own cell on a coarse grid: else it fell back into it)
    launchVoxel(w, i, [(v[0] / l) * s, -1 - sim.rand() * 2, (v[2] / l) * s]);
    broke++;
  });
  if (broke) {
    w.structureDirty = true;
    w.listDirty = true;
    w.geomVersion++;
  }
  return broke;
}

/** Its tensile (bending) strength (Pa): masonry, concrete, stone a tenth of their crushing strength, wood half. */
export function tensileOf(M) {
  const s = mechanics(M.name).strength;
  return M.combustible ? 0.5 * s : 0.1 * s;
}
/**
 * The work that breaks a voxel out of what it is built into (J): its tensile strength over its
 * volume (its share of the cell: dens) × RAM_WORK (calibrated on the SUV's ram through the brick
 * wall of the test track, 14 m/s: the wall's course broken out over its bumper as before; a car at
 * 11 m/s into a concrete parapet's end breaks a corner off it). A cracked one (w.crack) takes less.
 */
export const RAM_WORK = 0.06;
export function breakWork(w, i) {
  const M = MATERIALS[w.mat[i]];
  return tensileOf(M) * w.h ** 3 * Math.min(1, w.dens[i] ?? 1) * RAM_WORK;
}
/** Of what a vehicle brings into a structure (½ m v_n²), the share the structure takes (the rest its own crumple zone). */
export const RAM_SHARE = { car: 0.4, tank: 0.85, dragon: 0.55 };
/** Can it be broken out by a ram at all (not the ground, liquids, steel plate, loose sand)? */
export const rammable = (M) => !!M && !(M.fluidity >= 0.95 || GROUND.has(M.name) || M.density > 5000 || M.granular);

/**
 * A vehicle (anything heavy) rams what is built at p, pushing along n (into it, horizontal), with
 * the energy E (J) the structure takes: the voxels of the patch it presses on (width across n,
 * height, up to depth into it) are broken out nearest first, each costing its breakWork, until
 * the energy is spent; what is left of it cracks the next one (w.crack: it breaks sooner the next
 * time). What breaks comes away as rigid debris where the world has rigid bodies (lumps of up to
 * four voxels: bricks, blocks of concrete, splinters of a plank; sim.rigid.knockChunk), else as
 * flying voxels, thrown on along n at up to the ram's speed; glass bursts. The place is marked for
 * the load check (sim/collapse.js markDamaged): what it carried (a lintel, the floor above, the
 * roof) sags and comes down when what is left cannot hold it. Not the ground, liquids, steel
 * plate, the vehicles' own voxels (opts.skip: owners). → { broke, cracked, used }
 * A push straight down (n mostly vertical: a dragon falling on a roof, PLAN3 FA): the patch lies
 * flat (width along x, height along z), depth down into it; what breaks is knocked down and in.
 */
export function ramStructure(sim, p, n, E, { width = 1.6, height = 0.7, depth = 0.8, speed = 3, skip = null } = {}) {
  const w = sim.world;
  const out = { broke: 0, cracked: 0, used: 0 };
  if (!w?.mat || !(E > 0)) return out;
  const h = w.h;
  const l0 = Math.hypot(n[0], n[2]), l = l0 || 1;
  const vert = Math.abs(n[1] ?? 0) > 2 * l0;
  const f = vert ? [0, Math.sign(n[1]), 0] : [n[0] / l, 0, n[2] / l], s = vert ? [1, 0, 0] : [-f[2], 0, f[0]];
  const u = vert ? [0, 0, 1] : [0, 1, 0];
  const R = Math.hypot(width / 2, height / 2, depth) + h;
  const cand = [];
  sim.forSphere(p, R, (i) => {
    const m = w.mat[i];
    if (!m || w.flags[i] & F_FALLING) return;
    const M = MATERIALS[m];
    if (!rammable(M)) return;
    if (skip?.has(w.owner[i])) return;
    const [x, y, z] = w.coords(i);
    if (y <= 1) return;
    const c = w.center(x, y, z);
    const d = [c[0] - p[0], c[1] - p[1], c[2] - p[2]];
    const a = d[0] * f[0] + d[1] * f[1] + d[2] * f[2], b = d[0] * s[0] + d[2] * s[2], e = d[1] * u[1] + d[2] * u[2];
    if (a < -h || a > depth || Math.abs(b) > width / 2 + h * 0.5 || Math.abs(e) > height / 2 + h * 0.5) return;
    cand.push([Math.max(0, a) + 0.5 * Math.abs(b) + 0.5 * Math.abs(e), i]);
  });
  if (!cand.length) return out;
  cand.sort((A, B) => A[0] - B[0]);
  const broke = [];
  let left = E;
  const most = debrisOf(w).perRam;
  for (const [, i] of cand) {
    if (broke.length >= most) break;
    const M = MATERIALS[w.mat[i]];
    const glass = M.shatterTemp !== Infinity;
    const full = breakWork(w, i) * (glass ? 0.05 : 1);
    // (what it has taken already counts: work done on it by earlier blows is not lost, a push
    // that cracks it a little each tick breaks it in the end)
    const need = full * Math.max(0, 1 - (w.crack[i] ?? 0));
    if (left >= need) {
      left -= need;
      if (glass) {
        w.flags[i] |= F_FALLING;
        out.broke++;
      } else broke.push(i);
      continue;
    }
    w.crack[i] = (w.crack[i] ?? 0) + left / full;
    out.cracked++;
    left = 0;
    break;
  }
  out.used = E - left;
  out.broke += broke.length;
  if (broke.length) {
    // the dust of it (mortar, brick and concrete dust, splinters' fines): a little of what broke,
    // its colour, into the shared dust volume (sim/groundDust.js)
    let kg = 0;
    const col = [0, 0, 0];
    for (const i of broke) {
      const M = MATERIALS[w.mat[i]];
      const m = M.density * h ** 3 * Math.min(1, w.dens[i] ?? 1);
      kg += m;
      for (let k = 0; k < 3; k++) col[k] += (M.color?.[k] ?? 0.5) * m;
    }
    if (kg > 0) raiseDust(w, [p[0] + f[0] * 0.3, p[1], p[2] + f[2] * 0.3], Math.min(3, kg * 0.004), { color: col.map((x) => x / kg), v: [f[0] * speed * 0.3, 0.8, f[2] * speed * 0.3], r: Math.max(0.5, width * 0.5) });
    throwOut(sim, broke, f, s, speed);
  }
  if (out.broke || out.cracked) {
    markDamaged(w, p.slice(), Math.max(width, height) / 2 + h);
    w.structureDirty = true;
    w.listDirty = true;
    w.geomVersion++;
  }
  return out;
}

/** The voxels broken out (cells) thrown on along f (s across it): lumps of rigid debris, or flying voxels. */
function throwOut(sim, cells, f, s, speed) {
  const w = sim.world;
  const rnd = () => sim.rand?.() ?? simRandom();
  // (at least far enough to clear the cell it came from: on a coarse grid (the armour range's 1 m)
  // a brick knocked out at a walking pace fell back into its own cell, the wall's piece gone for a
  // moment and back again)
  const vMin = 2 + 2.5 * w.h;
  const vel = () => {
    const k = Math.max(vMin, speed) * (0.45 + 0.5 * rnd()), q = (rnd() - 0.5) * speed * 0.35;
    // (knocked down and in, by a push from above: no hop up first)
    if (f[1]) return [s[0] * q, f[1] * k * 0.5, (rnd() - 0.5) * speed * 0.35];
    return [f[0] * k + s[0] * q, 0.4 + rnd() * 1.2, f[2] * k + s[2] * q];
  };
  for (const i of cells) w.flags[i] &= ~F_ANCHOR;
  const RB = sim.rigid;
  const cap = debrisOf(w).chunks;
  if (!RB?.knockChunk || (RB.chunks?.length ?? 0) > cap) {
    for (const i of cells) launchVoxel(w, i, vel());
    return;
  }
  // (lumps: up to four face neighbours broken together, as bricks and blocks come away)
  const set = new Set(cells);
  const { nx, ny } = w;
  const steps = [1, -1, nx, -nx, nx * ny, -nx * ny];
  for (const i of cells) {
    if (!set.has(i)) continue;
    set.delete(i);
    const lump = [i];
    for (let k = 0; k < lump.length && lump.length < 4; k++)
      for (const d of steps) {
        const j = lump[k] + d;
        if (lump.length < 4 && set.has(j)) {
          set.delete(j);
          lump.push(j);
        }
      }
    const v = vel();
    // (past the tier's lumps at once: the rest of this blow as flying voxels, PLAN3 FA)
    if ((RB.chunks?.length ?? 0) >= cap) {
      for (const j of lump) launchVoxel(w, j, v);
      continue;
    }
    RB.knockChunk(lump, v, [(rnd() - 0.5) * 3, (rnd() - 0.5) * 3, (rnd() - 0.5) * 3]);
  }
}
