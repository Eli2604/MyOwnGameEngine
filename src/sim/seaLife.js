import { SEA_SPECIES } from '../files/creatures.js';
import { MAT, MATERIALS } from './materials.js';
import { emitSound } from '../ai/perception.js';
import { predatorThreat, courageOf, hurtOf, splashNear, loudestAt } from './fear.js';
import { lodOf, defendAgainst, playerNow, preyKey } from './animals.js';
import { layoutCetaceans, stepCetaceans } from './cetaceans.js';
import { makeBoidSchool, stepBoidSchool, coastSchool, scatterSchool, BALLS, ballRadius } from './fishSchool.js';
import { simRandom, parkMiller } from './rng.js';
// (through sim/cetaceans.js: importing sim/waterBody.js here first changes the order the modules are
// set up in, and with it the sea life's own course in test/seaLife.test.js's school)
import { waterAt } from './cetaceans.js';
import { floodedAt } from './waterBody.js';

/**
 * Sea life (library/models/seaLife.json), laid out on the real bed and stepped; drawn by render/seaLife.js.
 * w.marine: { sharks, schools, fish (the single bigger ones), octopi, jellies, crabs, rays, inks,
 * plants: { kelp, wrack, seagrass, coral }, big (what a round can hit) }.
 *
 *  - Layout (layoutSea, once, when the world is ready): over each seaLife area the water column
 *    at every metre (waterColumn: the surface, the sea's or the water voxels', and the bed under
 *    it, rock or sand); each plant only where the water is deep enough for it and the bed is its
 *    own (kelp ≥ 1.6 m, in forests; wrack on rocks in the shallows; seagrass meadows on sand;
 *    coral in shallow water on a reef), each creature where it lives (a shark in the deepest
 *    water, schools ≥ 1.2 m, an octopus on rock, rays on sand, crabs in the shallows and on the
 *    strand).
 *  - Sharks: cruising round their deep water at mid depth (never into water shallower than
 *    minDepth: they feel ahead and turn). A man in the water within 45 m (a swimmer, a wader to
 *    the thigh) is circled, the fin breaking the surface, the circle closing (10 m to 3 m), then
 *    the rush and the bite (you hit and held a moment, an agent hurt: the damage path of the
 *    others), past and round again. Turned (sim/fear.js predatorThreat, under water: what comes
 *    from the air ~30 dB weaker) by a hard splash, a round into the water, a blast, fire held
 *    over it, a wound, men together: it veers off fast, keeps away round them, and comes back
 *    from another side when it has been quiet a while (three times, then it leaves him be).
 *  - Fish schools (sim/fishSchool.js): every fish a boid steering by its neighbours (separation,
 *    alignment, cohesion), so the school moves as one and turns together, about its home water in
 *    its own band of the depth, off the bottom and the surface. It splits and closes round what is
 *    in the water (schoolObstacles: a diver, a boat's hull, a frigate's, a submarine, a torpedo, a
 *    shark cruising by, a dolphin) and scatters from a fright (a splash, a round into the water, a
 *    blast, a shark's rush, a man right in among them): each fish darts off, and they find each
 *    other again. Far from the eye a school is carried along as it is (no fish steered).
 *  - Bigger fish near the rocks: hanging about their spot, darting off and back.
 *  - Octopus: on the bed among the rocks, its colour going to the bed's (camo 0..1) as it sits;
 *    crawling a little now and then. Disturbed (a man within 3.5 m, a splash, a round, a shark):
 *    a flash of dark red, a jet away (4.5 m/s, slowing) and a cloud of ink where it was
 *    (w.marine.inks: growing, fading over 8 s); it settles 5–8 m off and goes pale to the bed again.
 *  - Jellyfish drift with the current (w.sea.current), pulsing; crabs scuttle sideways about the
 *    bottom and the strand and run off from a man; rays glide over the sand, and burst away.
 *  - Far from the eye (you, the camera) they think less often, as the animals (sim/animals.js lodOf).
 *  - Dolphins in pods and humpback whales: sim/cetaceans.js (laid out and stepped from here).
 */
const TAU = Math.PI * 2;

/* ────────────────────────────── the water ────────────────────────────── */

/** Rock or sand (what a plant takes hold on, what an octopus sits on) for a bed material. */
// (a reef's coral too: hard, the octopus's and the wrack's as rock is, PLAN3 HG)
const ROCKY = new Set(['hillRock', 'basalt', 'concrete', 'granite', 'stone', 'brick', 'limestone', 'marble', 'coral']);
export const bedKind = (m) => (ROCKY.has(MATERIALS[m]?.name) ? 'rock' : 'sand');

/**
 * The water column at x, z in the world: { surface, bed, depth, mat (the bed's), i (the bed voxel) }
 * or null (no water there, or past the world's edge): the one water body's (sim/ground.js waterAt:
 * the voxels' water, else the sea's level over a bed lower than it; a boat's hull over it seen
 * through), standing water only (not the rain's puddles).
 */
const STILL = { flow: false, puddles: false };
export function waterColumn(w, x, z) {
  const h = w.h;
  if (!(x >= 0 && z >= 0 && x < w.nx * h && z < w.nz * h)) return null;
  // (and a flooded cave under the land: a cenote's passage, its water's top the roof)
  return waterAt(w, x, z, STILL) ?? (w.cenotes ? floodedAt(w, x, z) : null);
}

/** The men in the water now: [{ m, depth (of the water where he is), surface, swim }]; you as you are now. */
export function menInWater(sim) {
  const w = sim.world;
  const out = [];
  const list = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar && !e.aboard) list.push(e);
  const pl = playerNow(sim);
  if (pl) list.push(pl);
  for (const m of list) {
    const col = waterColumn(w, m.p[0], m.p[2]);
    if (!col || col.surface < m.p[1] + 0.25) continue;
    const swim = !!m.swimming || col.depth > 1.3 || (m.submerged ?? 0) > 0;
    out.push({ m, depth: col.depth, surface: col.surface, swim, col });
  }
  return out;
}

/* ────────────────────────────── the layout ────────────────────────────── */

const rng = (seed) => parkMiller(seed);
const hash2 = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x, z, s) {
  const i = Math.floor(x), k = Math.floor(z);
  const fx = x - i, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(i, k, s), b = hash2(i + 1, k, s), c = hash2(i, k + 1, s), d = hash2(i + 1, k + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Lay out the sea life of every seaLife area (w.seaSpawns) on the bed as it is now: w.marine. */
export function layoutSea(sim) {
  const w = sim.world;
  const M = (w.marine = { sharks: [], schools: [], fish: [], octopi: [], jellies: [], crabs: [], rays: [], inks: [], pods: [], whales: [], plants: { kelp: [], wrack: [], seagrass: [], coral: [] }, big: [], version: 1 });
  // (an area with `near` (a painted reef's, PLAN3 HG): laid out only when the eye comes within it of its box)
  M.lazy = [];
  (w.seaSpawns ?? []).forEach((sp, n) => (sp.near > 0 ? M.lazy.push({ sp, n, on: false }) : layoutArea(w, M, sp)));
  M.big = [...M.sharks, ...M.fish, ...M.octopi, ...M.rays];
  return M;
}

/** The lists of w.marine an area's layout puts its life into. */
const marineLists = (M) => [M.sharks, M.schools, M.fish, M.octopi, M.jellies, M.crabs, M.rays, M.pods, M.whales, ...Object.values(M.plants)];

/**
 * An owner's near-only areas (a terrain's reefs) taken again from w.seaSpawns, after its ground was
 * laid again in place (a Reef stroke on a taken-over ground, world/gen/terrain/terrainRebuild.js; FEAT-207): its
 * old ones out of w.marine (and their life, if laid), its areas now in w.seaSpawns in their place,
 * laid when an eye comes near (looked at on the next step). → changed (M.laid moved on).
 */
export function relaySeaSpawns(w, owner) {
  const M = w.marine;
  if (!M?.lazy) return false;
  const old = M.lazy.filter((L) => L.sp.owner === owner);
  const now = (w.seaSpawns ?? []).filter((sp) => sp.owner === owner && sp.near > 0);
  if (!old.length && !now.length) return false;
  const tags = new Set(old.filter((L) => L.on).map((L) => L.n));
  if (tags.size)
    for (const l of marineLists(M)) {
      let j = 0;
      for (let i = 0; i < l.length; i++) if (!tags.has(l[i].spawn)) l[j++] = l[i];
      l.length = j;
    }
  M.lazy = M.lazy.filter((L) => L.sp.owner !== owner);
  // (fresh tags: an area's index in w.seaSpawns has moved, and a laid one's life is tagged by it)
  M.lazyN ??= 1000 + (w.seaSpawns?.length ?? 0);
  for (const sp of now) M.lazy.push({ sp, n: M.lazyN++, on: false });
  M.big = [...M.sharks, ...M.fish, ...M.octopi, ...M.rays];
  M.laid = (M.laid ?? 0) + 1;
  M.lazyT = 1;
  return true;
}
/** How far (m, across the water) a point is from a box [x0, z0, x1, z1] (0 inside). */
export const boxDistance = (B, x, z) => Math.hypot(Math.max(B[0] - x, 0, x - B[2]), Math.max(B[1] - z, 0, z - B[3]));

/**
 * The near-only areas (M.lazy: a painted reef's life, PLAN3 HG) by the eyes: laid out when one comes
 * within its `near` of its box, taken away again past 1½ times that. → changed (M.laid moved on:
 * render/seaLife.js builds again).
 */
export function spawnNear(w, M, eyes) {
  if (!M.lazy?.length || !eyes.length) return false;
  let changed = false;
  for (const L of M.lazy) {
    let d = Infinity;
    for (const e of eyes) d = Math.min(d, boxDistance(L.sp.box, e[0], e[2]));
    if (!L.on && d <= L.sp.near) {
      const lists = marineLists(M);
      const before = lists.map((l) => l.length);
      layoutArea(w, M, L.sp);
      lists.forEach((l, k) => {
        for (let i = before[k]; i < l.length; i++) l[i].spawn = L.n;
      });
      L.on = changed = true;
    } else if (L.on && d > L.sp.near * 1.5) {
      for (const l of marineLists(M)) {
        let j = 0;
        for (let i = 0; i < l.length; i++) if (l[i].spawn !== L.n) l[j++] = l[i];
        l.length = j;
      }
      L.on = false;
      changed = true;
    }
  }
  if (changed) {
    M.big = [...M.sharks, ...M.fish, ...M.octopi, ...M.rays];
    M.laid = (M.laid ?? 0) + 1;
  }
  return changed;
}

function layoutArea(w, M, sp) {
  const R = rng(sp.seed ?? 1);
  const [x0, z0, x1, z1] = sp.box;
  const cells = []; // (every metre of water: its column)
  const strand = []; // (dry sand just over the water: the crabs' shore)
  const sea = w.sea && !w.sea.ship ? w.sea.level : null;
  for (let z = Math.max(0.5, z0 + 0.5); z < Math.min(w.size[2], z1); z += 1)
    for (let x = Math.max(0.5, x0 + 0.5); x < Math.min(w.size[0], x1); x += 1) {
      const c = waterColumn(w, x, z);
      if (c) cells.push({ x, z, c, kind: bedKind(c.mat) });
      else if (sea != null) {
        const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
        const top = (w.colTop[cx + w.nx * cz] + 1) * w.h;
        if (top > sea && top < sea + 0.4) strand.push({ x, z, y: top });
      }
    }
  if (!cells.length) return;
  const seed = sp.seed ?? 1;
  const at = (x, z) => waterColumn(w, x, z);
  // the plants: per m² of water deep enough, more in their patches (a kelp forest, a meadow, a reef)
  for (const { x, z, c, kind } of cells) {
    const patch = (s, sc) => vnoise(x / sc, z / sc, seed + s);
    const put = (list, n, make) => {
      let k = Math.floor(n) + (R() < n % 1 ? 1 : 0);
      while (k-- > 0) {
        const px = x - 0.5 + R(), pz = z - 0.5 + R();
        const q = at(px, pz);
        if (q) {
          const o = make(q, px, pz);
          if (o) list.push(o);
        }
      }
    };
    if (sp.kelp > 0 && c.depth >= 1.6) {
      const forest = patch(1, 11) > 0.5 ? 10 : 0.6;
      put(M.plants.kelp, (sp.kelp * forest) / 100, (q, px, pz) => (q.depth < 1.6 ? null : { p: [px, q.bed, pz], h: Math.min(q.depth - 0.25, q.depth * (0.75 + 0.2 * R())), ph: R() * TAU, yaw: R() * TAU }));
    }
    if (sp.wrack > 0 && kind === 'rock' && c.depth < 3) put(M.plants.wrack, sp.wrack * 0.6, (q, px, pz) => (q.depth > 3 || bedKind(q.mat) !== 'rock' ? null : { p: [px, q.bed, pz], h: Math.min(q.depth + 0.05, 0.25 + 0.35 * R()), ph: R() * TAU, yaw: R() * TAU }));
    if (sp.seagrass > 0 && kind === 'sand' && c.depth >= 0.3 && c.depth <= 5) {
      const meadow = patch(2, 8) > 0.52 ? 1 : 0.04;
      put(M.plants.seagrass, sp.seagrass * meadow, (q, px, pz) => (q.depth < 0.3 || bedKind(q.mat) !== 'sand' ? null : { p: [px, q.bed, pz], h: Math.min(q.depth - 0.1, 0.25 + 0.4 * R()), ph: R() * TAU, yaw: R() * TAU }));
    }
    if (sp.coral > 0 && c.depth >= 0.5 && c.depth <= 7) {
      const reef = (kind === 'rock' ? 1 : 0.25) * (patch(3, 5) > 0.45 ? 1 : 0.15);
      put(M.plants.coral, (sp.coral * reef * 12) / 100, (q, px, pz) => (q.depth < 0.5 ? null : { p: [px, q.bed, pz], h: Math.min(q.depth - 0.3, 0.25 + 0.6 * R()), ph: R() * TAU, yaw: R() * TAU, form: Math.floor(R() * 3), tone: Math.floor(R() * 8) }));
    }
  }
  const pickCell = (ok) => {
    const list = cells.filter(ok);
    return list.length ? list[Math.floor(R() * list.length)] : null;
  };
  const maxDepth = Math.max(...cells.map((q) => q.c.depth));
  // sharks: in the deepest water there is (at least their minDepth and a little)
  const S = SEA_SPECIES.shark;
  for (let k = 0; k < (sp.sharks ?? 0); k++) {
    if (maxDepth < S.minDepth + 0.3) break; // (no water deep enough for one)
    const q = pickCell((cc) => cc.c.depth >= Math.max(S.minDepth + 0.3, maxDepth * 0.7));
    if (!q) break;
    const y = q.c.bed + q.c.depth * 0.5;
    const a = { kind: 'shark', species: 'shark', p: [q.x, y, q.z], home: [q.x, y, q.z], yaw: R() * TAU, vel: [0, 0, 0], mode: 'cruise', hunts: sp.hunts !== false, hunger: (sp.hunger ?? 0.5) * (0.9 + 0.2 * R()), health: S.health, maxHealth: S.health, radius: S.radius, length: S.length * (0.85 + 0.3 * R()), seed: R(), range: Math.min(30, Math.max(10, Math.sqrt(cells.length) * 0.3)), minDepth: S.minDepth, cruiseDepth: Math.max(S.minDepth + 0.25, Math.min(2.2, maxDepth * 0.75)), box: sp.box };
    M.sharks.push(a);
  }
  // schools: their kinds by the water's
  const kinds = sp.schoolKinds?.length ? sp.schoolKinds : sp.kind === 'reef' ? ['sardine', 'snapper', 'damsel'] : sp.kind === 'coast' ? ['sardine', 'snapper'] : ['sardine'];
  // (a school that roams (schoolRoam): started in the inner part of its area, away from its edges and the world's,
  // so its wandering covers the area: FEAT-281, the reef's open-water school started in the scene's far corner)
  const inset = sp.schoolRoam > 0 ? Math.min(sp.schoolRoam / 2, (x1 - x0) / 4, (z1 - z0) / 4) : 0;
  const inner = (cc) => cc.x > Math.max(x0, 0) + inset && cc.x < Math.min(x1, w.size[0]) - inset && cc.z > Math.max(z0, 0) + inset && cc.z < Math.min(z1, w.size[2]) - inset;
  for (let k = 0; k < (sp.schools ?? 0); k++) {
    const q = (inset > 0 ? pickCell((cc) => cc.c.depth >= 1.2 && inner(cc)) : null) ?? pickCell((cc) => cc.c.depth >= 1.2);
    if (!q) break;
    const kind = kinds[k % kinds.length];
    const n = Math.max(5, Math.round((sp.fishPerSchool ?? 40) * (kind === 'damsel' ? 0.6 : kind === 'snapper' ? 0.7 : 1)));
    const sch = makeBoidSchool(kind, n, [q.x, q.c.depth > 14 ? q.c.surface - 7 : q.c.bed + q.c.depth * 0.5, q.z], R, sp.box);
    if (sp.schoolRoam > 0) sch.roam = sp.schoolRoam; // (a school that keeps to a small water: a cenote's pool, its passage)
    M.schools.push(sch);
  }
  // single bigger fish: by the rocks
  for (let k = 0; k < (sp.bigFish ?? 0); k++) {
    const q = pickCell((cc) => cc.c.depth >= 1.2 && cc.kind === 'rock') ?? pickCell((cc) => cc.c.depth >= 1.2);
    if (!q) break;
    const species = k % 2 ? 'wrasse' : 'grouper';
    const F = SEA_SPECIES[species];
    const y = q.c.bed + Math.min(1, q.c.depth * 0.4);
    M.fish.push({ kind: 'fish', species, p: [q.x, y, q.z], home: [q.x, y, q.z], yaw: R() * TAU, vel: [0, 0, 0], mode: 'idle', radius: F.radius, health: F.health, maxHealth: F.health, length: F.length * (0.85 + 0.3 * R()), seed: R() });
  }
  // octopuses: on rock
  for (let k = 0; k < (sp.octopi ?? 0); k++) {
    // (on rock a little deeper first: a reef's crest, a hand under the surface, is the surge's, PLAN3 HG)
    const q = pickCell((cc) => cc.c.depth >= 1.2 && cc.kind === 'rock') ?? pickCell((cc) => cc.c.depth >= 0.8 && cc.kind === 'rock') ?? pickCell((cc) => cc.c.depth >= 0.8);
    if (!q) break;
    const O = SEA_SPECIES.octopus;
    M.octopi.push({ kind: 'octopus', species: 'octopus', p: [q.x, q.c.bed, q.z], home: [q.x, q.c.bed, q.z], yaw: R() * TAU, vel: [0, 0, 0], mode: 'rest', camo: 1, flash: 0, color: O.base.slice(), radius: O.radius, health: O.health, maxHealth: O.health, size: 0.8 + 0.4 * R(), seed: R() });
  }
  // jellyfish: drifting in the deeper water
  for (let k = 0; k < (sp.jellies ?? 0); k++) {
    const q = pickCell((cc) => cc.c.depth >= 1.5);
    if (!q) break;
    M.jellies.push({ kind: 'jelly', species: 'jelly', p: [q.x, q.c.bed + q.c.depth * (0.3 + 0.5 * R()), q.z], vel: [0, 0, 0], ph: R() * TAU, size: 0.7 + 0.6 * R(), box: sp.box, seed: R() });
  }
  // crabs: half in the shallows, half on the strand
  for (let k = 0; k < (sp.crabs ?? 0); k++) {
    const onShore = k % 2 === 1 && strand.length;
    const q = onShore ? strand[Math.floor(R() * strand.length)] : pickCell((cc) => cc.c.depth < 1.6);
    if (!q) break;
    const y = onShore ? q.y : q.c.bed;
    M.crabs.push({ kind: 'crab', species: 'crab', p: [q.x, y, q.z], home: [q.x, y, q.z], yaw: R() * TAU, mode: 'idle', size: 0.8 + 0.5 * R(), seed: R() });
  }
  // rays: over the sand
  for (let k = 0; k < (sp.rays ?? 0); k++) {
    const q = pickCell((cc) => cc.c.depth >= 1 && cc.c.depth <= 6 && cc.kind === 'sand');
    if (!q) break;
    const Rr = SEA_SPECIES.ray;
    M.rays.push({ kind: 'ray', species: 'ray', p: [q.x, q.c.bed + 0.25, q.z], home: [q.x, q.c.bed, q.z], yaw: R() * TAU, vel: [0, 0, 0], mode: 'glide', radius: Rr.radius, health: Rr.health, maxHealth: Rr.health, size: 0.8 + 0.4 * R(), seed: R() });
  }
  // dolphins in pods, a whale further out (sim/cetaceans.js)
  if ((sp.dolphins ?? 0) > 0 || (sp.whales ?? 0) > 0) layoutCetaceans(w, M, sp, cells, rng((sp.seed ?? 1) + 77));
}

/* ────────────────────────────── each step ────────────────────────────── */

/** Every step: the sea life (laid out first, the first time), each by its distance from the eye. */
export function stepSea(sim, dt) {
  const w = sim.world;
  if (!w.marine) {
    if (!w.seaSpawns?.length) return;
    layoutSea(sim);
  }
  const M = w.marine;
  const now = w.time ?? 0;
  const eyes = [];
  const pl = sim.ai?.player;
  if (pl?.p) eyes.push(pl.p);
  if (w.eye) eyes.push(w.eye);
  // (the near-only areas, a painted reef's life: laid out and taken away by the eyes, about once a second)
  if (M.lazy?.length && (M.lazyT = (M.lazyT ?? 1) + dt) >= 1) {
    M.lazyT = 0;
    spawnNear(w, M, eyes);
  }
  const men = menInWater(sim);
  M.men = men;
  const turn = (a, p) => {
    a.lodDt = (a.lodDt ?? 0) + dt;
    if (eyes.length) {
      let d = Infinity;
      for (const e of eyes) d = Math.min(d, Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]));
      a.lod = lodOf(d);
      a.lodN = (a.lodN ?? 0) + 1;
      if (a.lodN < a.lod) return 0;
    }
    const s = Math.min(a.lodDt, 0.5);
    a.lodDt = 0;
    a.lodN = 0;
    a.t = (a.t ?? 0) + s;
    return s;
  };
  for (const a of M.sharks) {
    if (a.dead) {
      sinkDead(w, a, dt);
      continue;
    }
    // (a shark in a hunt thinks every step: its rush is quick)
    const s = a.mode === 'attack' || a.mode === 'circle' ? ((a.lodDt = 0), (a.t = (a.t ?? 0) + dt), dt) : turn(a, a.p);
    if (s) sharkThink(sim, a, s, men);
    else coast(w, a, dt);
    a.bodyC = a.p;
  }
  const obstacles = M.schools.length ? schoolObstacles(sim, M, men) : null;
  M.obstacles = obstacles;
  for (const s of M.schools) {
    const k = turn(s, s.c);
    if (k) schoolStep(sim, s, k, men, M, obstacles);
  }
  for (const f of M.fish) {
    if (f.dead) {
      sinkDead(w, f, dt);
      continue;
    }
    const k = turn(f, f.p);
    if (k) bigFishStep(sim, f, k, men, M);
    f.bodyC = f.p;
  }
  for (const o of M.octopi) {
    if (o.dead) continue;
    const k = turn(o, o.p);
    if (k) octopusStep(sim, o, k, men, M);
    o.bodyC = [o.p[0], o.p[1] + 0.1, o.p[2]];
  }
  for (const j of M.jellies) {
    const k = turn(j, j.p);
    if (k) jellyStep(w, j, k);
  }
  for (const c of M.crabs) {
    const k = turn(c, c.p);
    if (k) crabStep(sim, c, k);
  }
  for (const r of M.rays) {
    if (r.dead) {
      sinkDead(w, r, dt);
      continue;
    }
    const k = turn(r, r.p);
    if (k) rayStep(sim, r, k, men, M);
    r.bodyC = r.p;
  }
  // the ink: spreading, fading
  for (const ink of M.inks) {
    const age = now - ink.t0;
    ink.r = 0.25 + 1.6 * Math.sqrt(Math.max(0, age) / ink.life);
    ink.a = Math.max(0, 1 - age / ink.life);
    ink.p[1] += 0.03 * dt;
  }
  if (M.inks.length) M.inks = M.inks.filter((k) => now - k.t0 < k.life);
  // dolphins and whales (sim/cetaceans.js): a pod one record far off, its dolphins near the eye
  if (M.pods?.length || M.whales?.length || w.splashFx?.length) stepCetaceans(sim, dt, M, men, eyes);
}

/** Its velocity on (not its turn to think): a shark glides on. */
function coast(w, a, dt) {
  if (!a.vel) return;
  const nx = a.p[0] + a.vel[0] * dt, nz = a.p[2] + a.vel[2] * dt;
  const c = waterColumn(w, nx, nz);
  if (!c || c.depth < (a.minDepth ?? 0.5)) return;
  a.p[0] = nx;
  a.p[2] = nz;
  a.p[1] = Math.max(c.bed + 0.3, Math.min(c.surface - 0.2, a.p[1] + a.vel[1] * dt));
}

/** A dead one: down slowly to the bed and lying there. */
function sinkDead(w, a, dt) {
  const c = waterColumn(w, a.p[0], a.p[2]);
  const bed = c ? c.bed + 0.15 : a.p[1];
  a.p[1] = Math.max(bed, a.p[1] - 0.3 * dt);
  a.speed = 0;
  a.anim = 'dead';
}

/**
 * Swim towards goal at speed: the velocity turned to it (turn: how quickly), feeling ahead (look
 * m) for water deep enough (minDepth): a way round to the side if not. Keeps it in the water
 * (clear of the bed and the surface); its heading, pitch, roll and speed.
 */
function swim(w, a, goal, speed, dt, turn = 1.5, minDepth = 0.5, look = 2.5) {
  let dx = goal[0] - a.p[0], dy = goal[1] - a.p[1], dz = goal[2] - a.p[2];
  const L = Math.hypot(dx, dy, dz) || 1e-6;
  let hx = dx / L, hz = dz / L;
  const hl = Math.hypot(hx, hz);
  if (hl > 1e-3) {
    // (the water ahead deep enough? else the nearest way to the side that is)
    const ok = (ux, uz) => {
      const c = waterColumn(w, a.p[0] + ux * look, a.p[2] + uz * look);
      return c && c.depth >= minDepth;
    };
    const ux = hx / hl, uz = hz / hl;
    if (!ok(ux, uz)) {
      a.side ??= (a.seed ?? 0.5) > 0.5 ? 1 : -1;
      let found = false;
      for (const t of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, Math.PI]) {
        const g = Math.atan2(ux, uz) + t * a.side;
        if (ok(Math.sin(g), Math.cos(g))) {
          hx = Math.sin(g) * hl;
          hz = Math.cos(g) * hl;
          if (t < 0) a.side = -a.side;
          found = true;
          break;
        }
      }
      a.blocked = found ? 0 : (a.blocked ?? 0) + dt;
    }
  }
  const want = [hx * speed, (dy / L) * speed, hz * speed];
  const k = Math.min(1, turn * dt);
  const yaw0 = a.yaw ?? 0;
  for (let i = 0; i < 3; i++) a.vel[i] += (want[i] - a.vel[i]) * k;
  const v = Math.hypot(...a.vel);
  const s = Math.min(1, L / Math.max(1e-6, v * dt));
  const nx = a.p[0] + a.vel[0] * dt * s, nz = a.p[2] + a.vel[2] * dt * s;
  const c = waterColumn(w, nx, nz);
  if (c && c.depth >= Math.min(minDepth, 0.3)) {
    a.p[0] = nx;
    a.p[2] = nz;
    const r = a.radius ?? 0.1;
    a.p[1] = Math.max(c.bed + r, Math.min(c.surface - Math.min(0.15, c.depth * 0.3), a.p[1] + a.vel[1] * dt * s));
  } else {
    // (aground: back the way it came)
    a.vel[0] *= -0.3;
    a.vel[2] *= -0.3;
  }
  const vh = Math.hypot(a.vel[0], a.vel[2]);
  a.speed = v;
  if (vh > 0.05) {
    a.yaw = Math.atan2(a.vel[0], a.vel[2]);
    let dyaw = a.yaw - yaw0;
    while (dyaw > Math.PI) dyaw -= TAU;
    while (dyaw < -Math.PI) dyaw += TAU;
    a.roll = (a.roll ?? 0) + (Math.max(-0.6, Math.min(0.6, (-(dyaw / Math.max(dt, 1e-3)) * vh) / 6)) - (a.roll ?? 0)) * Math.min(1, dt * 3);
  }
  a.pitch = -Math.atan2(a.vel[1], Math.max(vh, 0.3)) * 0.7;
}

/* ────────────────────────────── the shark ────────────────────────────── */

/**
 * The shark: cruise, circle, attack, past; veer off when frightened (see the top of this file).
 * a.mode, a.prey (a man in the water), a.circ { r, ang }, a.scared { from, start, quiet, tries }.
 */
function sharkThink(sim, a, dt, men) {
  const w = sim.world;
  const now = w.time ?? 0;
  const S = SEA_SPECIES.shark;
  a.hunger = Math.min(1, (a.hunger ?? 0.5) + dt / 1500);
  // its prey: a man in the water within 45 m, where it can get at him (a man it gave up on aside)
  if (now - (a.preyT ?? -9) > 0.25) {
    a.preyT = now;
    const cur = a.prey ? men.find((q) => preyKey(q.m) === preyKey(a.prey)) : null;
    if (a.prey && !cur) {
      a.prey = null; // (out of the water)
      if (a.mode !== 'veer') a.mode = 'cruise';
    }
    if (cur) a.prey = cur.m;
    if (!a.prey && a.hunts) {
      let best = null;
      for (const q of men) {
        if (q.depth < 0.8 || q.col.depth < 0.9 || (a.spared?.get(preyKey(q.m)) ?? -1) > now) continue;
        const d = Math.hypot(q.m.p[0] - a.p[0], q.m.p[2] - a.p[2]);
        if (d < 45 && (!best || d < best.d)) best = { m: q.m, d };
      }
      if (best) {
        a.prey = best.m;
        if (a.mode === 'cruise') startCircle(a, best.m, now);
      }
    }
  }
  const m = a.prey;
  // its nerve: a splash, a round into the water, a blast, fire, a wound, men together
  if (now - (a.threatT ?? -9) >= 0.2 || (a.hurtT ?? -9) > (a.threatT ?? -9)) {
    a.threatT = now;
    const sp = splashNear(w, a.p, 18);
    const extra = sp ? { score: Math.min(2.5, Math.max(0, (sp.level - 60) / 20)), p: sp.p, kind: sp.kind === 'shotWater' ? 'shot' : 'splash' } : null;
    a.threat = predatorThreat(sim, a, m, men.map((q) => q.m), extra, { water: true });
  }
  const C = courageOf(a, S);
  const T = a.threat;
  if (T && T.score > C) {
    if (a.mode !== 'veer') {
      a.scared = { from: T.from.slice(), start: now, quiet: null, tries: (a.scared?.tries ?? a.tries ?? 0), kind: T.kind };
      a.mode = 'veer';
      (w.events ??= []).push({ type: 'animalScared', pos: a.p.slice(), time: now, name: 'shark', by: T.kind, run: true });
    } else a.scared.from = T.from.slice();
    a.scared.quiet = null;
    if (hurtOf(a) > 0.5 && m) (a.spared ??= new Map()).set(preyKey(m), now + 300);
  } else if (a.scared && (!T || T.score < C * 0.6)) a.scared.quiet ??= now;
  else if (a.scared) a.scared.quiet = null;
  if (m && (a.mode === 'circle' || a.mode === 'attack')) defendAgainst(sim, a, m);
  const mid = (c) => (c ? c.bed + c.depth * 0.5 : a.p[1]);
  switch (a.mode) {
    case 'veer': {
      // off fast from what scared it, then round at a distance; back (from where it is now) when it is quiet
      const K = a.scared;
      const fx = a.p[0] - K.from[0], fz = a.p[2] - K.from[2];
      const fd = Math.hypot(fx, fz) || 1e-3;
      const c = waterColumn(w, a.p[0], a.p[2]);
      if (fd < 22 && now - K.start < 8) {
        swim(w, a, [a.p[0] + (fx / fd) * 6, mid(c), a.p[2] + (fz / fd) * 6], S.dash * 0.8, dt, 3, a.minDepth);
        a.anim = 'dash';
      } else {
        const ctr = m?.p ?? a.home;
        const ang = Math.atan2(a.p[0] - ctr[0], a.p[2] - ctr[2]) + 0.25;
        swim(w, a, [ctr[0] + Math.sin(ang) * 24, mid(c), ctr[2] + Math.cos(ang) * 24], S.cruise * 1.3, dt, 1.2, a.minDepth);
        a.anim = 'swim';
      }
      if (K.quiet != null && now - K.quiet > 10 && now - K.start > 8) {
        K.tries++;
        a.tries = K.tries;
        a.scared = null;
        if (m && K.tries <= 3) startCircle(a, m, now, 14);
        else {
          if (m) (a.spared ??= new Map()).set(preyKey(m), now + 120);
          a.prey = null;
          a.mode = 'cruise';
          a.tries = 0;
        }
      }
      return;
    }
    case 'circle': {
      if (!m) return void (a.mode = 'cruise');
      // round him, closing in; the fin up through the surface
      const C2 = a.circ;
      C2.r = Math.max(3, C2.r - 0.35 * dt);
      const ang = Math.atan2(a.p[0] - m.p[0], a.p[2] - m.p[2]) + C2.dir * Math.min(0.9, (S.cruise * 2.2 * dt * 6) / Math.max(C2.r, 1));
      C2.turned += Math.abs(ang - Math.atan2(a.p[0] - m.p[0], a.p[2] - m.p[2])) / 6;
      const gx = m.p[0] + Math.sin(ang) * C2.r, gz = m.p[2] + Math.cos(ang) * C2.r;
      const c = waterColumn(w, gx, gz);
      const y = c ? Math.max(c.bed + 0.35, c.surface - 0.3) : a.p[1]; // (just under: the dorsal fin cuts the surface)
      swim(w, a, [gx, y, gz], S.cruise * 2.2, dt, 2.5, Math.min(a.minDepth, 1));
      a.anim = 'swim';
      a.fin = true;
      if (C2.r <= 3.6 && now - C2.start > 7 && now >= (a.biteReady ?? 0)) a.mode = 'attack';
      if ((a.blocked ?? 0) > 3) (a.mode = 'attack'), (a.blocked = 0); // (it cannot get round him: straight in)
      return;
    }
    case 'attack': {
      if (!m) return void (a.mode = 'cruise');
      a.fin = false;
      const c = waterColumn(w, m.p[0], m.p[2]);
      const ty = c ? Math.max(c.bed + 0.3, Math.min(c.surface - 0.25, m.p[1] + 0.4)) : m.p[1];
      swim(w, a, [m.p[0], ty, m.p[2]], S.dash, dt, 5, 0.8, 1.2);
      a.anim = 'dash';
      const d = Math.hypot(m.p[0] - a.p[0], m.p[2] - a.p[2], (ty - a.p[1]) * 0.5);
      if (d < 1.4) {
        sharkBite(sim, a, m, S);
        a.mode = 'pass';
        a.pass = { until: now + 1.2, dir: [Math.sin(a.yaw), Math.cos(a.yaw)] };
        a.biteReady = now + 6;
      } else if (now - (a.attackT ?? now) > 6) startCircle(a, m, now, 8);
      a.attackT ??= now;
      return;
    }
    case 'pass': {
      // on past him, then round again
      const P = a.pass;
      const c = waterColumn(w, a.p[0], a.p[2]);
      swim(w, a, [a.p[0] + P.dir[0] * 5, mid(c), a.p[2] + P.dir[1] * 5], S.dash * 0.7, dt, 2, a.minDepth);
      a.anim = 'dash';
      if (now > P.until) {
        a.attackT = null;
        if (m) startCircle(a, m, now, 8);
        else a.mode = 'cruise';
      }
      return;
    }
    default: {
      // cruising round its water, at mid depth, slow sweeps of the tail
      // (from one spot of deep water to the next, round its home: it keeps out of the shallows)
      a.fin = false;
      const deep = a.cruiseDepth ?? 2.2;
      if (!a.goal || Math.hypot(a.goal[0] - a.p[0], a.goal[2] - a.p[2]) < 3 || now > (a.goalT ?? 0)) {
        const H = a.home;
        const R = a.range ?? 20;
        for (let k = 0; k < 12; k++) {
          const ang = simRandom() * TAU, r = (0.4 + 0.6 * simRandom()) * R;
          const gx = H[0] + Math.sin(ang) * r, gz = H[2] + Math.cos(ang) * r;
          const c = waterColumn(w, gx, gz);
          if (c && c.depth >= deep) {
            a.goal = [gx, c.bed + c.depth * (0.35 + 0.3 * simRandom()), gz];
            break;
          }
        }
        if (!a.goal) a.goal = a.home.slice();
        a.goalT = now + 25;
      }
      swim(w, a, a.goal, S.cruise, dt, 0.8, deep, 3.5);
      a.anim = 'swim';
    }
  }
}

function startCircle(a, m, now, r = null) {
  a.mode = 'circle';
  a.attackT = null;
  const d = Math.hypot(a.p[0] - m.p[0], a.p[2] - m.p[2]);
  a.circ = { r: r ?? Math.max(6, Math.min(11, d)), start: now, turned: 0, dir: a.circ?.dir ?? ((a.seed ?? 0.5) > 0.5 ? 1 : -1) };
}

/** The bite: you hit (your legs) and held a moment; an agent hurt (the damage path); the thrashing in the water. */
function sharkBite(sim, a, m, S) {
  const w = sim.world;
  const now = w.time ?? 0;
  a.bites = (a.bites ?? 0) + 1;
  a.hunger = Math.max(0, (a.hunger ?? 0.5) - 0.15);
  if (m.isPlayer) {
    (w.playerHits ??= []).push({ zone: 'legs', time: now, from: a.p.slice(), weapon: 'bite', shark: true });
    w.playerBitten = now + 1;
  } else {
    if (sim.ai?.damage) sim.ai.damage(m, S.bite);
    else m.health = (m.health ?? 100) - S.bite;
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, now + 0.8);
  }
  (w.events ??= []).push({ type: 'sharkBite', pos: a.p.slice(), time: now, name: m.isPlayer ? 'you' : 'a man' });
  emitSound(w, { pos: [m.p[0], a.p[1], m.p[2]], loudness_dB: 85, kind: 'thrash', source: a });
}

/* ────────────────────────────── the schools ────────────────────────────── */

/** What frightens a fish (or a school, an octopus, a ray) at p within r: { p } or null: a man in the water close, a shark near, a splash, a round into the water, a blast. */
function fright(sim, p, r, men, M, self = null) {
  const w = sim.world;
  let best = null, bd = Infinity;
  for (const q of men) {
    const d = Math.hypot(q.m.p[0] - p[0], (q.m.p[1] + 0.5 - p[1]) * 0.7, q.m.p[2] - p[2]);
    if (d < r && d < bd) (best = q.m.p), (bd = d);
  }
  for (const s of M.sharks)
    if (s !== self && !s.dead) {
      const d = Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]);
      const R = r * (s.mode === 'attack' ? 2.2 : 1.4);
      if (d < R && d < bd) (best = s.p), (bd = d);
    }
  if (best) return { p: best.slice() };
  const sp = splashNear(w, p, r * 2);
  if (sp && (sp.kind !== 'slosh' || sp.d < r) && !(habitual(M, sp) && sp.d > r)) return { p: sp.p.slice() };
  const L = loudestAt(w, p, self, 0.3);
  if (L && (L.kind === 'explosion' || L.kind === 'grenade') && L.level > 120) return { p: L.p.slice() };
  return null;
}

/**
 * What is in the water for a school to split round (sim/fishSchool.js obstacleNear): each { a, b
 * (its axis' ends, or a point), r (m), reach (how far ahead of itself it is felt, by its speed),
 * kind }: the men in the water, the sharks, the dolphins and whales near the eye, the boats'
 * hulls and the frigates' (their wetted part), the submarines, the torpedoes.
 */
export function schoolObstacles(sim, M, men) {
  const w = sim.world;
  const out = [];
  const now = w.time ?? 0;
  for (const q of men) {
    const p = q.m.p;
    // (how fast he comes: a man hanging still in the water is only in their way; one swimming in among them frightens them)
    const K = MAN_SEEN.get(q.m);
    if (!K || now < K.t) MAN_SEEN.set(q.m, { p: p.slice(), t: now, v: 0 });
    else if (now - K.t > 0.2) {
      K.v = Math.hypot(p[0] - K.p[0], p[1] - K.p[1], p[2] - K.p[2]) / (now - K.t);
      K.p = p.slice();
      K.t = now;
    }
    // (a swimmer lies along his way; a wader stands)
    const yaw = q.m.yaw ?? 0;
    out.push(q.swim ? { a: [p[0] - Math.sin(yaw) * 0.6, p[1] + 0.3, p[2] - Math.cos(yaw) * 0.6], b: [p[0] + Math.sin(yaw) * 0.6, p[1] + 0.3, p[2] + Math.cos(yaw) * 0.6], r: 0.45, reach: 0.4, kind: 'man' } : { a: [p[0], p[1], p[2]], b: [p[0], p[1] + 1.2, p[2]], r: 0.4, reach: 0.2, kind: 'man' });
  }
  for (const s of M.sharks) {
    if (s.dead) continue;
    const L = (s.length ?? 1.7) * 0.5, sx = Math.sin(s.yaw ?? 0), sz = Math.cos(s.yaw ?? 0);
    out.push({ a: [s.p[0] - sx * L, s.p[1], s.p[2] - sz * L], b: [s.p[0] + sx * L, s.p[1], s.p[2] + sz * L], r: 0.5, reach: 0.8 + Math.min(2, Math.hypot(s.vel?.[0] ?? 0, s.vel?.[2] ?? 0) * 0.4), kind: 'shark' });
  }
  for (const pod of M.pods ?? []) for (const d of pod.members ?? []) if (d.p && d.mode === 'swim') out.push({ a: d.p, r: 0.6, reach: 0.8, kind: 'dolphin' });
  for (const W of M.whales ?? []) {
    const L = (W.length ?? 14) * 0.45, sx = Math.sin(W.yaw ?? 0), sz = Math.cos(W.yaw ?? 0);
    out.push({ a: [W.p[0] - sx * L, W.p[1], W.p[2] - sz * L], b: [W.p[0] + sx * L, W.p[1], W.p[2] + sz * L], r: 1.8, reach: 1, kind: 'whale' });
  }
  for (const f of w.floats ?? []) {
    const b = f.body;
    if (!b?.hull || !f.water || b.X == null) continue;
    const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
    const x0 = b.hull.x0 ?? -2, x1 = b.hull.x1 ?? 2;
    const r = Math.max(0.5, Math.min(3, (b.hull.half?.((x0 + x1) / 2, 0) ?? 0.8) + 0.2));
    const v = Math.hypot(b.vx ?? 0, b.vz ?? 0);
    out.push({ a: [b.X + c * x0, b.Y - r * 0.3, b.Z - s * x0], b: [b.X + c * x1, b.Y - r * 0.3, b.Z - s * x1], r, reach: Math.min(3, v * 0.5), kind: 'boat' });
  }
  for (const F of w.frigates ?? []) {
    const S = F.ship;
    if (!S?.toWorld) continue;
    out.push({ a: S.toWorld([0, -1.5, -18]), b: S.toWorld([0, -1.5, 18]), r: 4.5, reach: 2, kind: 'frigate' });
  }
  for (const S of w.subs ?? []) {
    if (!S.sub?.toWorld || S.sub.damage?.sunk) continue;
    out.push({ a: S.sub.toWorld([-33, 0, 0]), b: S.sub.toWorld([30, 0, 0]), r: 3.4, reach: 2, kind: 'submarine' });
  }
  for (const T of w.torpedoes ?? []) {
    if (T.state && T.state !== 'run') continue;
    const sp = Math.hypot(T.v[0], T.v[1], T.v[2]) || 1;
    const d = [T.v[0] / sp, T.v[1] / sp, T.v[2] / sp];
    // (it comes fast: felt half a second ahead of its nose)
    out.push({ a: [T.p[0] - d[0] * 3.6, T.p[1] - d[1] * 3.6, T.p[2] - d[2] * 3.6], b: [T.p[0] + d[0] * (3.6 + sp * 0.5), T.p[1] + d[1] * (3.6 + sp * 0.5), T.p[2] + d[2] * (3.6 + sp * 0.5)], r: 0.45, reach: 0.9, kind: 'torpedo' });
  }
  return out;
}

/** What scatters a school at c (its radius R0): a splash, a round into the water, a blast; a shark's rush; a man right in among them. { p } or null. */
function schoolFright(sim, s, men, M) {
  const w = sim.world;
  const c = s.c;
  const r = 4 + s.slotR * 2.5;
  for (const q of men) {
    const d = Math.hypot(q.m.p[0] - c[0], (q.m.p[1] + 0.5 - c[1]) * 0.7, q.m.p[2] - c[2]);
    if (d < s.R0 * 0.6 + 0.9 && (MAN_SEEN.get(q.m)?.v ?? 0) > 0.8) return { p: [q.m.p[0], q.m.p[1] + 0.5, q.m.p[2]] };
  }
  for (const a of M.sharks) {
    if (a.dead) continue;
    const d = Math.hypot(a.p[0] - c[0], a.p[1] - c[1], a.p[2] - c[2]);
    // (a kind that packs into a bait ball does that instead, till the shark strikes right into it)
    if (BALLS[s.species] && d > (s.ball ? s.ball.r : s.R0) * 0.8) continue;
    if (d < (a.mode === 'attack' ? r * 2.2 : s.R0 + 0.8)) return { p: a.p.slice() };
  }
  const sp = splashNear(w, c, r * 2);
  // (the dolphins' and the whale's own splashes as they surface and leap: the sea's everyday noise to a
  // school, only one right on top of it frightens it; a man's, a round's, a blast's, from the whole reach)
  if (sp && (sp.kind !== 'slosh' || sp.d < r) && !(habitual(M, sp) && sp.d > s.R0 + 2.5)) return { p: sp.p.slice() };
  const L = loudestAt(w, c, null, 0.3);
  if (L && (L.kind === 'explosion' || L.kind === 'grenade') && L.level > 120) return { p: L.p.slice() };
  return null;
}
/** A splash of the sea's own: a dolphin's leap or blow, a whale's breach or slap (sim/cetaceans.js splashAt's source). */
function habitual(M, sp) {
  const src = sp?.source;
  return !!src && ((M.pods ?? []).includes(src) || (M.whales ?? []).includes(src));
}

/**
 * A school's step (sim/fishSchool.js): where it is going (about its home water, or off from what
 * frightened it), what is in the water near it, and its fish steered; far from the eye it is
 * carried along as it is.
 */
function schoolStep(sim, s, dt, men, M, obstacles) {
  const w = sim.world;
  const now = w.time ?? 0;
  const F = SEA_SPECIES[s.species];
  if (now - (s.lookT ?? -9) > 0.2 || now < (s.lookT ?? 0)) {
    s.lookT = now;
    const f = schoolFright(sim, s, men, M);
    if (f) {
      const fresh = now - s.alarm > 1.5;
      s.from = f.p;
      if (fresh) scatterSchool(s, f.p, now);
      else s.alarm = now;
    }
    // a hunter working it: a bait ball (BALLS' kinds), kept up while it is about
    const H = BALLS[s.species] ? hunterNear(s, M) : null;
    if (H) {
      if (!s.ball) s.ball = { c: s.c.slice(), r: ballRadius(s), spin: s.seed > 0.5 ? 1 : -1, from: H.p.slice(), until: 0, since: now };
      s.ball.from = H.p.slice();
      s.ball.until = now + 6;
    } else if (s.ball && now > s.ball.until) s.ball = null;
    // what of the water's is near enough to matter to it
    const reach = s.slotR * Math.max(1, s.spread) * 2 + 4;
    s.obs = obstacles?.length ? obstacles.filter((O) => nearSeg(O, s.c) < reach + O.r + (O.reach ?? 0)) : NONE;
  }
  const alarmed = now - s.alarm < 3;
  let goal;
  let speed = F.speed;
  if (alarmed && s.from) {
    const fx = s.c[0] - s.from[0], fz = s.c[2] - s.from[2], fd = Math.hypot(fx, fz) || 1;
    goal = [s.c[0] + (fx / fd) * 5, s.band ? (s.band[0] + s.band[1]) / 2 : s.c[1], s.c[2] + (fz / fd) * 5];
    speed = F.burst * 0.6;
    s.goalT = 0;
  } else {
    // (shallows or the shore ahead of it: another goal, back in its home water)
    let turn = !s.goal || Math.hypot(s.goal[0] - s.c[0], s.goal[2] - s.c[2]) < 1.5 || now > (s.goalT ?? 0);
    if (!turn && now - (s.aheadT ?? -9) > 0.5) {
      s.aheadT = now;
      const vl = Math.hypot(s.vel[0], s.vel[2]) || 1;
      const ac = waterColumn(w, s.c[0] + (s.vel[0] / vl) * 3, s.c[2] + (s.vel[2] / vl) * 3);
      if (!ac || ac.depth < 1) turn = true;
    }
    if (turn) {
      const roam = s.roam ?? 12;
      const far = Math.hypot(s.c[0] - s.home[0], s.c[2] - s.home[2]) > roam + 10;
      const ang = simRandom() * TAU, r = far ? 0 : Math.sqrt(simRandom()) * roam;
      const gx = s.home[0] + Math.sin(ang) * r, gz = s.home[2] + Math.cos(ang) * r;
      const gc = waterColumn(w, gx, gz);
      s.goal = gc && gc.depth > 1 ? [gx, gc.bed + gc.depth * (0.3 + 0.4 * simRandom()), gz] : s.home.slice();
      s.goalT = now + 15 + simRandom() * 15;
    }
    goal = s.goal;
  }
  if (s.ball) {
    // the ball edging off from the hunter, in its band, its middle where its fish are
    const B = s.ball;
    const fx = B.c[0] - B.from[0], fz = B.c[2] - B.from[2], fd = Math.hypot(fx, fz) || 1;
    B.c[0] += ((s.c[0] - B.c[0]) * 0.3 + (fx / fd) * 0.12) * dt;
    B.c[2] += ((s.c[2] - B.c[2]) * 0.3 + (fz / fd) * 0.12) * dt;
    const yb = s.band ? Math.max(s.band[0] + B.r, Math.min(s.band[1] - B.r * 0.5, s.c[1])) : s.c[1];
    B.c[1] += (yb - B.c[1]) * Math.min(1, dt);
    const bc = waterColumn(w, B.c[0], B.c[2]);
    if (bc) B.c[1] = Math.max(bc.bed + B.r + 0.3, Math.min(bc.surface - B.r * 0.6 - 0.3, B.c[1]));
    goal = B.c;
    speed = F.speed * 0.9;
  }
  const env = { column: (x, z) => waterColumn(w, x, z), obstacles: s.obs ?? NONE, goal, speed, ball: s.ball && now > s.panicT ? s.ball : null };
  // (far off, on a long step: carried along)
  if ((s.lod ?? 1) > 4 && !alarmed && !s.ball && !env.obstacles.length) coastSchool(s, dt, env);
  else stepBoidSchool(w, s, dt, env);
}
const NONE = [];
const MAN_SEEN = new WeakMap();
/**
 * A hunter working a school (it packs into a bait ball): a shark attacking within a few of the
 * school's radii, or cruising close by it; a dolphin of a pod swimming round it. { p, d } or null.
 */
function hunterNear(s, M) {
  let best = null;
  const c = s.c, R = s.R0;
  const take = (p, d) => {
    if (!best || d < best.d) best = { p, d };
  };
  for (const a of M.sharks) {
    if (a.dead) continue;
    const d = Math.hypot(a.p[0] - c[0], a.p[1] - c[1], a.p[2] - c[2]);
    if (d < (a.mode === 'attack' ? R + 9 : R + 4)) take(a.p, d);
  }
  for (const pod of M.pods ?? [])
    if (pod.mode !== 'flee')
      for (const m of pod.members ?? []) {
        if (m.mode !== 'swim' && m.mode !== 'charge') continue;
        const d = Math.hypot(m.p[0] - c[0], m.p[1] - c[1], m.p[2] - c[2]);
        if (d < R + 3.5) take(m.p, d);
      }
  return best;
}
/** How far a point is from an obstacle's axis. */
function nearSeg(O, p) {
  const a = O.a, b = O.b ?? O.a;
  const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
  const L2 = ex * ex + ey * ey + ez * ez;
  let t = L2 > 1e-9 ? ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey + (p[2] - a[2]) * ez) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t, p[2] - a[2] - ez * t);
}
/** A bigger fish: hanging about its spot by the rocks, turning slowly; off in a dart when frightened, and back. */
function bigFishStep(sim, f, dt, men, M) {
  const w = sim.world;
  const now = w.time ?? 0;
  const F = SEA_SPECIES[f.species];
  if (now - (f.lookT ?? -9) > 0.2) {
    f.lookT = now;
    const fr = fright(sim, f.p, 3.5, men, M);
    if (fr || (f.hurtT ?? -9) > now - 1) (f.mode = 'flee'), (f.from = fr?.p ?? f.hurtFrom ?? f.p.slice()), (f.fleeT = now);
  }
  if (f.mode === 'flee' && now - f.fleeT < 2.5) {
    const fx = f.p[0] - f.from[0], fz = f.p[2] - f.from[2], fd = Math.hypot(fx, fz) || 1;
    swim(w, f, [f.p[0] + (fx / fd) * 4, f.p[1], f.p[2] + (fz / fd) * 4], F.burst, dt, 4, 0.5);
    f.anim = 'dash';
    return;
  }
  f.mode = 'idle';
  if (!f.goal || Math.hypot(f.goal[0] - f.p[0], f.goal[2] - f.p[2]) < 0.4 || now > (f.goalT ?? 0)) {
    const ang = simRandom() * TAU, r = simRandom() * 4;
    const gx = f.home[0] + Math.sin(ang) * r, gz = f.home[2] + Math.cos(ang) * r;
    const c = waterColumn(w, gx, gz);
    f.goal = c ? [gx, c.bed + Math.min(c.depth * 0.6, 0.3 + simRandom() * 1.2), gz] : f.home.slice();
    f.goalT = now + 6 + simRandom() * 8;
  }
  swim(w, f, f.goal, F.speed, dt, 0.8, 0.5, 1);
  f.anim = 'swim';
}

/* ────────────────────────────── the octopus ────────────────────────────── */

/** The bed's colour under p (its voxel's tint), or sand's. */
function bedColour(w, p) {
  const c = waterColumn(w, p[0], p[2]);
  if (!c || c.i < 0 || !w.tint) return [0.6, 0.55, 0.42];
  return [w.tint[c.i * 3] / 255, w.tint[c.i * 3 + 1] / 255, w.tint[c.i * 3 + 2] / 255];
}

/**
 * An octopus: resting on the bed, its colour going to the bed's; now and then a short crawl to
 * another spot near home. Disturbed: jet off in a cloud of ink, flushed dark red, and settle again.
 */
function octopusStep(sim, o, dt, men, M) {
  const w = sim.world;
  const now = w.time ?? 0;
  const O = SEA_SPECIES.octopus;
  if (o.mode !== 'jet' && now - (o.lookT ?? -9) > 0.2) {
    o.lookT = now;
    const fr = fright(sim, o.p, 3.5, men, M);
    if (fr || (o.hurtT ?? -9) > now - 0.5) {
      const from = fr?.p ?? o.hurtFrom ?? o.p;
      const fx = o.p[0] - from[0], fz = o.p[2] - from[2], fd = Math.hypot(fx, fz) || 1;
      o.mode = 'jet';
      o.jetT = now;
      o.vel = [(fx / fd) * O.jet, 0.8, (fz / fd) * O.jet];
      o.flash = 1;
      o.camo = 0;
      o.jets = (o.jets ?? 0) + 1;
      M.inks.push({ p: [o.p[0], o.p[1] + 0.25, o.p[2]], t0: now, life: 8, r: 0.25, a: 1 });
      M.version++;
      emitSound(w, { pos: o.p.slice(), loudness_dB: 50, kind: 'jet', source: o });
    }
  }
  if (o.mode === 'jet') {
    // the jet: mantle first, arms trailing, slowing in the water; then down to the bed
    const k = Math.exp(-dt * 1.6);
    o.vel[0] *= k;
    o.vel[2] *= k;
    o.vel[1] = o.vel[1] * k - 0.25 * dt;
    const nx = o.p[0] + o.vel[0] * dt, nz = o.p[2] + o.vel[2] * dt;
    const c = waterColumn(w, nx, nz);
    if (c && c.depth > 0.3) {
      o.p[0] = nx;
      o.p[2] = nz;
      o.p[1] = Math.max(c.bed, Math.min(c.surface - 0.2, o.p[1] + o.vel[1] * dt));
    } else o.vel[0] = o.vel[2] = 0;
    o.yaw = Math.atan2(-o.vel[0], -o.vel[2]); // (it goes mantle first: its arms trail behind)
    o.speed = Math.hypot(...o.vel);
    o.anim = 'jet';
    if (now - o.jetT > 1.6 && o.speed < 0.6) {
      o.mode = 'settle';
      o.home = [o.p[0], c?.bed ?? o.p[1], o.p[2]];
    }
  } else {
    // on the bed: down to it, the colour going to its own (a few seconds), now and then a crawl
    const c = waterColumn(w, o.p[0], o.p[2]);
    if (c) o.p[1] += (c.bed - o.p[1]) * Math.min(1, dt * 2);
    if (o.mode === 'settle' && Math.abs((c?.bed ?? o.p[1]) - o.p[1]) < 0.05) o.mode = 'rest';
    if (o.mode === 'rest' && now > (o.crawlT ?? now + 20 * (o.seed ?? 0.5))) {
      o.crawlT = now + 20 + simRandom() * 30;
      const ang = simRandom() * TAU;
      o.crawl = [o.home[0] + Math.sin(ang) * 1.5, 0, o.home[2] + Math.cos(ang) * 1.5];
    }
    if (o.crawl) {
      const dx = o.crawl[0] - o.p[0], dz = o.crawl[2] - o.p[2], L = Math.hypot(dx, dz);
      if (L < 0.05 || !waterColumn(w, o.crawl[0], o.crawl[2])) o.crawl = null;
      else {
        const s = Math.min(L, O.speed * dt);
        o.p[0] += (dx / L) * s;
        o.p[2] += (dz / L) * s;
        o.yaw = Math.atan2(dx, dz);
        o.anim = 'crawl';
        o.camo = Math.max(0.5, o.camo - dt * 0.2); // (moving it shows a little more)
      }
    } else o.anim = 'rest';
    o.speed = o.crawl ? O.speed : 0;
    o.camo = Math.min(1, o.camo + dt / 3);
  }
  o.flash = Math.max(0, o.flash - dt * 0.6);
  // its colour: its own (flushed dark red when alarmed) going to the bed's as it sits
  const bed = bedColour(w, o.p);
  const own = O.base;
  const fl = o.flash;
  for (let k = 0; k < 3; k++) {
    const base = own[k] * (1 - fl) + [0.35, 0.05, 0.04][k] * fl;
    o.color[k] = base + (bed[k] * 0.9 - base) * o.camo * 0.92;
  }
}

/* ────────────────────────────── jellyfish, crabs, rays ────────────────────────────── */

/** A jellyfish: carried by the current (and a little of the wind's drift near the surface), pulsing up and sinking. */
function jellyStep(w, j, dt) {
  const cur = w.sea?.current ?? [0.05, 0.02];
  j.ph += dt * 1.6;
  const pulse = Math.max(0, Math.sin(j.ph)) * 0.08 - 0.02;
  const nx = j.p[0] + cur[0] * dt + Math.sin(j.ph * 0.13 + (j.seed ?? 0) * 9) * 0.02 * dt;
  const nz = j.p[2] + (cur[1] ?? 0) * dt + Math.cos(j.ph * 0.11 + (j.seed ?? 0) * 7) * 0.02 * dt;
  const c = waterColumn(w, nx, nz);
  const [x0, z0, x1, z1] = j.box;
  if (c && c.depth > 0.8 && nx > x0 && nx < x1 && nz > z0 && nz < z1) {
    j.p[0] = nx;
    j.p[2] = nz;
  } else (j.ph += Math.PI * 0.5), (j.drift = !j.drift);
  const col = c ?? waterColumn(w, j.p[0], j.p[2]);
  if (col) j.p[1] = Math.max(col.bed + 0.4, Math.min(col.surface - 0.3, j.p[1] + pulse * dt));
}

/** The ground under a crab (the bed under water, the sand on the strand). */
function crabGround(w, x, z) {
  const c = waterColumn(w, x, z);
  if (c) return c.bed;
  const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return null;
  return (w.colTop[cx + w.nx * cz] + 1) * w.h;
}

/** A crab: scuttling sideways about its patch, still between; off sideways fast from a man close. */
function crabStep(sim, c, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (now - (c.lookT ?? -9) > 0.25) {
    c.lookT = now;
    let near = null;
    const pl = playerNow(sim);
    for (const m of [...(w.enemies ?? []), ...(pl ? [pl] : [])]) {
      if (m.dead) continue;
      const d = Math.hypot(m.p[0] - c.p[0], m.p[2] - c.p[2]);
      if (d < 3.5 && Math.abs(m.p[1] - c.p[1]) < 3 && (!near || d < near.d)) near = { p: m.p, d };
    }
    if (near) {
      const fx = c.p[0] - near.p[0], fz = c.p[2] - near.p[2], fd = Math.hypot(fx, fz) || 1;
      c.goal = [c.p[0] + (fx / fd) * 3, 0, c.p[2] + (fz / fd) * 3];
      c.run = true;
      c.goalT = now + 3;
    }
  }
  if (!c.goal || now > (c.goalT ?? 0)) {
    c.run = false;
    if (simRandom() < 0.5) c.goal = null;
    else {
      const ang = simRandom() * TAU, r = simRandom() * 2;
      c.goal = [c.home[0] + Math.sin(ang) * r, 0, c.home[2] + Math.cos(ang) * r];
    }
    c.goalT = now + 2 + simRandom() * 4;
  }
  c.speed = 0;
  c.anim = 'still';
  if (c.goal) {
    const dx = c.goal[0] - c.p[0], dz = c.goal[2] - c.p[2], L = Math.hypot(dx, dz);
    if (L > 0.05) {
      const sp = (c.run ? SEA_SPECIES.crab.run : SEA_SPECIES.crab.speed) * (c.size ?? 1);
      const s = Math.min(L, sp * dt);
      const nx = c.p[0] + (dx / L) * s, nz = c.p[2] + (dz / L) * s;
      const y = crabGround(w, nx, nz);
      if (y != null && Math.abs(y - c.p[1]) < 0.35) {
        c.p = [nx, y, nz];
        // (sideways: its body across the way it goes)
        c.yaw = Math.atan2(dx, dz) + Math.PI / 2;
        c.speed = s / Math.max(dt, 1e-6);
        c.anim = 'scuttle';
      } else c.goal = null;
    }
  }
}

/** A ray: gliding low over the sand round its home, its wings rippling; off in a burst when frightened, then down again. */
function rayStep(sim, r, dt, men, M) {
  const w = sim.world;
  const now = w.time ?? 0;
  const Rr = SEA_SPECIES.ray;
  if (now - (r.lookT ?? -9) > 0.25) {
    r.lookT = now;
    const fr = fright(sim, r.p, 3, men, M);
    if (fr || (r.hurtT ?? -9) > now - 1) (r.mode = 'flee'), (r.from = fr?.p ?? r.p.slice()), (r.fleeT = now);
  }
  const c = waterColumn(w, r.p[0], r.p[2]);
  const low = (cc) => (cc ? cc.bed + 0.25 : r.p[1]);
  if (r.mode === 'flee' && now - r.fleeT < 3) {
    const fx = r.p[0] - r.from[0], fz = r.p[2] - r.from[2], fd = Math.hypot(fx, fz) || 1;
    swim(w, r, [r.p[0] + (fx / fd) * 5, low(c) + 0.3, r.p[2] + (fz / fd) * 5], Rr.burst, dt, 3, 0.6);
    r.anim = 'flap';
    return;
  }
  r.mode = 'glide';
  const ang = Math.atan2(r.p[0] - r.home[0], r.p[2] - r.home[2]) + 0.25 * ((r.seed ?? 0.5) > 0.5 ? 1 : -1);
  const R = 5 + 3 * (r.seed ?? 0.5);
  const gx = r.home[0] + Math.sin(ang) * R, gz = r.home[2] + Math.cos(ang) * R;
  swim(w, r, [gx, low(waterColumn(w, gx, gz)), gz], Rr.speed, dt, 1, 0.6);
  r.anim = 'glide';
}
