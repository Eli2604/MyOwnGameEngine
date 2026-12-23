import { MATERIALS, mechanics } from './materials.js';
import { F_ANCHOR, F_FALLING } from './world.js';
import { raySolid, addDecal, wound, hitZone } from './wounds.js';
import { knockBack, KNOCK, PERSON_KG } from './impact.js';
import { blastThrow } from './bodyHarm.js';
import { stanceOf } from './anatomy.js';
import { markDamaged } from './collapse.js';
import { blastAt, tntOf } from './blastLaw.js';
import { stepProjectile } from './projectiles.js';

/**
 * Fragments that hit (PLAN3 DC): a cased charge's (a grenade's, a shell's, a rocket's) casing
 * bursts into pieces that fly out at its Gurney speed, slowed by the air, and wound, knock and
 * chip what they meet.
 *
 *  - The charge: C = E / 4.6 MJ kg of explosive in a casing of CASED[kind].k · C kg; its pieces
 *    of about m_f each (N = M_c / m_f: ~700 for a grenade, thousands for a 120 mm shell) leave at
 *    V0 = 2400 √(β / (1 + β/2)) m/s (β = C / M_c: ~1500 m/s a grenade, ~800 a thick shell) and
 *    lose speed to the air over L = 2 m_f / (ρ C_d A) m (v = V0 e^(−d/L): ~40 m a 0.4 g piece).
 *  - Tracked: a bounded number of them (FRAG.perBlast a blast, FRAG.max at once, the oldest
 *    dropped) fly as fast pieces with their mass and speed, a segment a step: what they meet
 *    first, a man (a capsule round him by his stance) or a voxel (sim/wounds.js raySolid), takes
 *    the hit: a man a wound where it went in (sim/wounds.js wound, by the anatomy: the segment,
 *    the vessels and organs on its way; its damage by the piece's energy over a rifle round's) and
 *    its momentum (a knock when it adds up: sim/impact.js knockBack); glass breaks; masonry is
 *    chipped (cracked, a scar) and a thin wall (a board, a sheet) holed when the piece carries
 *    its perforation energy (≈ π a t² σ / 2), the piece going on through with what is left.
 *  - The rest, statistically: each man in the open to the burst (a ray to his chest not stopped)
 *    takes a Poisson number of hits, λ = N_rest · A / (4π d²) (A his presented area by his
 *    stance), each still carrying more than FRAG.wound J, each a wound by the anatomy at a point
 *    on him; FRAG.marks more rays scar the walls round it.
 *  - The blast's push: the impulse on him (sim/blastLaw.js blastAt's Ib: Kingery–Bulmash's side-on
 *    impulse and its drag; through sim/blast.js blastLoad, his shadow behind a wall), over his area,
 *    plus his fragments' momentum, over his mass: staggered or knocked down by that Δv (sim/impact.js
 *    KNOCK).
 *
 *   throwFragments(sim, center, E, opts)   at the burst (sim/explosions.js explode)
 *   stepFragments(sim, dt)                 the tracked ones fly (sim/simulation.js)
 *   fragmentSpec(E, name)                  { cased, C, Mc, mf, N, V0, L } or null (not cased)
 */
export const FRAG = { perBlast: 24, max: 96, wound: 80, marks: 12, maxRange: 60, life: 2.5 };

/** The casings: k (casing mass over the charge's), mf (kg: a piece's mass, on average). */
export const CASED = [
  { re: /grenade/i, k: 2, mf: 0.0004 },
  { re: /mortar|shell|artillery|howitzer|bomb/i, k: 6, mf: 0.004 },
  { re: /HE\b|\bmm\b|cannon/, k: 9, mf: 0.005 },
  { re: /rocket|missile|warhead/i, k: 3, mf: 0.002 },
];
const RHO_AIR = 1.2, CD = 1.2, STEEL = 7800;

export function fragmentSpec(E, name = 'grenade') {
  const c = CASED.find((x) => x.re.test(name ?? 'grenade'));
  if (!c || !(E > 0)) return null;
  const C = E / 4.6e6;
  const Mc = c.k * C;
  const beta = C / Mc;
  const V0 = 2400 * Math.sqrt(beta / (1 + beta / 2));
  const s = Math.cbrt(c.mf / STEEL);
  const L = (2 * c.mf) / (RHO_AIR * CD * s * s);
  return { C, Mc, mf: c.mf, N: Math.max(1, Math.round(Mc / c.mf)), V0, L, size: s };
}

/** A man's height and presented area (m, m²) by his stance. */
function bodyOf(e) {
  const st = stanceOf(e);
  return st === 'lie' ? { H: 0.35, A: 0.15, r: 0.4 } : st === 'crouch' ? { H: 1.15, A: 0.4, r: 0.28 } : { H: 1.7, A: 0.7, r: 0.25 };
}
const alive = (e) => e && !e.dead && e.p && !(e.aboard != null) && !(e.submerged > 0.9);

/** The blast impulse on a body (Pa·s) at d m from E J in the open (sim/blastLaw.js blastAt's Ib). */
export function blastImpulse(E, d) {
  return blastAt(tntOf(E), d).Ib;
}

/** One hit on a man: the wound by the anatomy at p, its momentum added to his push. */
function hitMan(sim, e, p, dir, m, v, push) {
  const E = 0.5 * m * v * v;
  if (E < FRAG.wound * 0.25) return null;
  const zone = hitZone(e, p) ?? 'torso';
  // (its own speed and energy: a shield it meets reads them, ai/agentKit.js shieldStrike)
  const r = wound(sim, e, zone, 'fragment', p, dir, { dmgK: Math.min(3, Math.max(0.15, E / 1700)), v, E });
  if (push) for (let a = 0; a < 3; a++) push[a] += dir[a] * m * v;
  const w = sim.world;
  w.fragStats ??= { tracked: 0, hits: 0, statHits: 0, holes: 0, chips: 0, glass: 0, knocked: 0 };
  return r;
}

/** Δv (m/s) from an impulse on him: staggered, knocked down (sim/impact.js). */
function knock(w, e, J) {
  const dv = Math.hypot(J[0], J[2]) / PERSON_KG;
  if (dv < KNOCK.stagger) return false;
  const l = Math.hypot(J[0], J[2]) || 1;
  knockBack(w, e, { knock: dv >= KNOCK.knockdown ? 'knockdown' : 'stagger', dv, dir: [J[0] / l, 0.25, J[2] / l] }, w.time ?? 0);
  w.fragStats.knocked++;
  return true;
}

/** A piece meets a voxel: glass breaks; masonry chipped (cracked); a thin wall holed (returns the energy left), else 0. */
function hitVoxel(sim, hit, m, size, v, dir) {
  const w = sim.world, S = w.fragStats;
  const i = hit.i;
  const M = MATERIALS[w.mat[i]];
  const E = 0.5 * m * v * v;
  const anchored = w.flags[i] & F_ANCHOR;
  if (M.shatterTemp !== Infinity && !anchored) {
    w.flags[i] |= F_FALLING;
    w.structureDirty = true;
    S.glass++;
    sim.glassNoise?.(i);
    return E * 0.7;
  }
  const t = w.h * Math.min(1, w.dens[i]);
  const Eperf = 0.5 * Math.PI * Math.max(0.002, size) * t * t * mechanics(w.mat[i]).strength;
  if (E > Eperf && !anchored && Math.floor(i / w.nx) % w.ny > 0) {
    // holed: the plug goes with it (the voxel, a thin board or sheet at this grid) and it flies on
    S.holes++;
    w.flags[i] |= F_FALLING;
    w.crack[i] = Math.max(w.crack[i], 1);
    markDamaged(w, i);
    w.structureDirty = true;
    addDecal(w, hit.p, hit.n, Math.max(0.02, size * 2), 'hole');
    return E - Eperf;
  }
  // chipped: a scar; brittle stuff cracks by what it took (a burst's many: a breach in time)
  S.chips++;
  if (M.brittle && !anchored) {
    w.crack[i] += E / 2500;
    if (w.crack[i] >= 1) {
      w.flags[i] |= F_FALLING;
      w.structureDirty = true;
    }
    markDamaged(w, i);
  }
  if (S.chips % 3 === 0) addDecal(w, hit.p, hit.n, Math.max(0.015, size * 2.5), 'chip');
  return 0;
}

/**
 * A cased charge bursts at center (E J; opts.name its kind, opts.owner): tracked pieces, the
 * rest's hits on the men in the open, the walls scarred, the blast's push. Returns the spec, or
 * null (not cased: a gas cylinder, a meteor, lightning).
 */
export function throwFragments(sim, center, E, opts = {}) {
  const w = sim.world;
  const F = fragmentSpec(E, opts.name ?? 'grenade');
  const S = (w.fragStats ??= { tracked: 0, hits: 0, statHits: 0, holes: 0, chips: 0, glass: 0, knocked: 0 });
  const rand = () => sim.rand();
  const T0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const list = (w.blastFrags ??= []);
  const range = F ? Math.min(FRAG.maxRange, F.L * Math.log(F.V0 / Math.sqrt((2 * FRAG.wound) / F.mf))) : 0;
  // the tracked ones: out in all directions (a sphere, a little more sideways: the casing's barrel)
  const n = F ? Math.min(FRAG.perBlast, F.N) : 0;
  for (let k = 0; k < n; k++) {
    const u = 2 * rand() - 1, a = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const d = [s * Math.cos(a), u * 0.8 + 0.05, s * Math.sin(a)];
    const l = Math.hypot(...d);
    const m = F.mf * (0.3 + 1.4 * rand());
    list.push({ p: center.slice(), v: d.map((x) => (x / l) * F.V0 * (0.85 + 0.3 * rand())), m, size: Math.cbrt(m / STEEL), L: (F.L * Math.cbrt(m / F.mf)), age: 0, owner: opts.owner ?? null });
    S.tracked++;
  }
  if (list.length > FRAG.max) list.splice(0, list.length - FRAG.max);
  // the men round it: the rest's hits (in the open to it), the blast's push
  for (const e of w.enemies ?? []) {
    if (!alive(e)) continue;
    const B = bodyOf(e);
    const chest = [e.p[0], e.p[1] + B.H * 0.6, e.p[2]];
    const dx = chest[0] - center[0], dy = chest[1] - center[1], dz = chest[2] - center[2];
    const d = Math.hypot(dx, dy, dz);
    const R = Math.max(range, 0.6 * Math.cbrt(E / 1000));
    if (d > R) continue;
    const dir = [dx / (d || 1), dy / (d || 1), dz / (d || 1)];
    // (behind a wall: the wall takes them, and most of the push)
    const cover = d > 0.5 ? raySolid(w, center, dir, d - 0.3) : null;
    const J = [0, 0, 0];
    // (the blast's load there: its shadow behind a wall, its reflections round the charge: sim/blast.js)
    const i = (opts.load ? opts.load(chest).Ib : blastImpulse(E, Math.max(0.3, d)) * (cover ? 0.25 : 1)) * B.A;
    for (let a = 0; a < 3; a++) J[a] += dir[a] * i;
    if (F && !cover) {
      const v = F.V0 * Math.exp(-d / F.L);
      if (0.5 * F.mf * v * v >= FRAG.wound) {
        const lam = Math.max(0, F.N - n) * (B.A / (4 * Math.PI * d * d));
        const hits = Math.min(12, poisson(lam, rand));
        for (let h = 0; h < hits; h++) {
          // a point on him facing the burst: up his height, across his width
          const y = e.p[1] + 0.1 + rand() * (B.H - 0.1);
          const side = (rand() - 0.5) * 0.4;
          const p = [e.p[0] - dir[0] * 0.12 + dir[2] * side, y, e.p[2] - dir[2] * 0.12 - dir[0] * side];
          hitMan(sim, e, p, dir, F.mf, v, J);
          S.statHits++;
          if (e.dead) break;
        }
      }
    }
    // (hard enough: thrown as a body, the dead too: sim/bodyHarm.js blastThrow)
    const up = [J[0], Math.max(0, J[1] ?? 0), J[2]];
    if (!e.dead) {
      knock(w, e, J);
      blastThrow(sim, e, up);
    } else {
      e.blastV = J.map((x) => x / PERSON_KG); // (the dead thrown with it: the ragdolls)
      blastThrow(sim, e, up);
    }
  }
  // the walls round it scarred by the rest (a few rays)
  if (F && w.mat)
    for (let k = 0; k < FRAG.marks; k++) {
      const u = 2 * rand() - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const hit = raySolid(w, center, [s * Math.cos(a), u * 0.6, s * Math.sin(a)], Math.min(range, 15));
      if (hit && hit.t > 0.2) hitVoxel(sim, hit, F.mf, F.size, F.V0 * Math.exp(-hit.t / F.L), null);
    }
  if (T0) S.ms = (S.ms ?? 0) + performance.now() - T0;
  return F;
}

function poisson(lam, rand) {
  if (lam <= 0) return 0;
  if (lam > 30) return Math.max(0, Math.round(lam + Math.sqrt(lam) * (rand() + rand() + rand() - 1.5) * 2));
  let n = 0, p = Math.exp(-lam), s = p;
  const u = rand();
  while (u > s && n < 60) {
    n++;
    p *= lam / n;
    s += p;
  }
  return n;
}

/** The point on segment a–b nearest the segment p–q (parameters), for a man's axis against a piece's path. */
function segSegT(p, q, a, b) {
  const d1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], d2 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], r = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const A = d1[0] * d1[0] + d1[1] * d1[1] + d1[2] * d1[2], E = d2[0] * d2[0] + d2[1] * d2[1] + d2[2] * d2[2], f = d2[0] * r[0] + d2[1] * r[1] + d2[2] * r[2];
  const c = d1[0] * r[0] + d1[1] * r[1] + d1[2] * r[2], bb = d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2];
  const den = A * E - bb * bb;
  let s = den > 1e-12 ? Math.min(1, Math.max(0, (bb * f - c * E) / den)) : 0;
  let t = E > 1e-12 ? (bb * s + f) / E : 0;
  if (t < 0) (t = 0), (s = Math.min(1, Math.max(0, -c / A)));
  else if (t > 1) (t = 1), (s = Math.min(1, Math.max(0, (bb - c) / A)));
  const P = [p[0] + d1[0] * s, p[1] + d1[1] * s, p[2] + d1[2] * s], Q = [a[0] + d2[0] * t, a[1] + d2[1] * t, a[2] + d2[2] * t];
  return { s, t, d: Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]), P };
}

/** The tracked pieces fly a step: drag, gravity, the first man or voxel on their way. */
export function stepFragments(sim, dt) {
  const w = sim.world;
  const list = w.blastFrags;
  if (!list?.length) return;
  const S = w.fragStats;
  const keep = [];
  for (const f of list) {
    f.age += dt;
    let v = Math.hypot(...f.v);
    if (f.age > FRAG.life || v < 60) continue;
    // (the drag over this step: v' = v / (1 + v dt / L) from dv/dt = −v² / L, gravity, the step's
    // mean velocity: sim/projectiles.js; committed below if nothing is in the way)
    const nx = { p: f.p.slice(), v: f.v.slice() };
    stepProjectile(nx, dt, { drag: { L: f.L }, mid: true });
    const v1 = v / (1 + (v * dt) / f.L);
    const q = nx.p;
    const seg = Math.hypot(q[0] - f.p[0], q[1] - f.p[1], q[2] - f.p[2]);
    const dir = [(q[0] - f.p[0]) / (seg || 1), (q[1] - f.p[1]) / (seg || 1), (q[2] - f.p[2]) / (seg || 1)];
    // the first man on its way
    let man = null, best = Infinity, at = null;
    for (const e of w.enemies ?? []) {
      if (!alive(e) || e === f.owner) continue;
      if (Math.abs(e.p[0] - f.p[0]) > seg + 1 && Math.abs(e.p[0] - q[0]) > seg + 1) continue;
      const B = bodyOf(e);
      const r = segSegT(f.p, q, [e.p[0], e.p[1] + 0.1, e.p[2]], [e.p[0], e.p[1] + B.H, e.p[2]]);
      if (r.d < B.r && r.s * seg < best) {
        best = r.s * seg;
        man = e;
        at = r.P;
      }
    }
    const hit = w.mat ? raySolid(w, f.p, dir, Math.min(seg, man ? best : seg)) : null;
    if (hit && hit.t < best) {
      const vh = v + (v1 - v) * (hit.t / (seg || 1));
      const left = hitVoxel(sim, hit, f.m, f.size, vh, dir);
      S.hits++;
      if (left > 0) {
        // on through, with what it has left
        const vl = Math.sqrt((2 * left) / f.m);
        f.p = [hit.p[0] + dir[0] * w.h * 1.01, hit.p[1] + dir[1] * w.h * 1.01, hit.p[2] + dir[2] * w.h * 1.01];
        f.v = dir.map((x) => x * vl);
        keep.push(f);
      }
      continue;
    }
    if (man) {
      const vh = v + (v1 - v) * (best / (seg || 1));
      const J = [0, 0, 0];
      hitMan(sim, man, at, dir, f.m, vh, J);
      S.hits++;
      if (!man.dead) knock(w, man, J);
      continue;
    }
    f.p = q;
    f.v = nx.v;
    if (w.size && (q[0] < 0 || q[2] < 0 || q[1] < 0 || q[0] > w.size[0] || q[2] > w.size[2] || q[1] > w.size[1] + 20)) continue;
    keep.push(f);
  }
  w.blastFrags = keep;
}
