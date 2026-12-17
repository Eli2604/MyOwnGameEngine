import { MATERIALS } from './materials.js';
import { tensileOf } from './crush.js';
import { TANK_CRUSH, landRam } from './vehicleForces.js';
import { fellTree } from './trees.js';
import { crashGlass, burstSideWindow } from './crashGlass.js';
import { waterAt } from './shake.js';
import { ring } from './wading.js';
import { bodySplash } from './hullSpray.js';
import { pushVehicle } from './reaction.js';

/**
 * A tank crushes what it drives over, by its weight against the thing's strength (PLAN3 DC;
 * sim/cars.js calls tankCrush for a tracked vehicle on the move, sim/tankDynamics.js reads what it
 * rides up on).
 *
 *  - Its push: what its tracks can put into a thing ahead (μ m g, the drive's force at a crawl:
 *    ~450 kN for 62 t), and its weight on what it climbs onto (~600 kN).
 *  - Voxel things ahead (a wall, a fence, a crate built of planks, a bunker): each probe across
 *    its bow finds the thickness t of what stands there (dens counted: a plank is thin) and its
 *    material; the thing is a cantilever from the ground, broken in bending by the tank's share of
 *    push F at the probe's height y when σ_t · b · t² / 6 < F · y (σ_t its tensile strength:
 *    masonry and concrete ~a tenth of their crushing strength, wood half). A brick garden wall
 *    (0.25–0.5 m) goes down, a fence, a crate; a 2 m concrete bunker does not: it stops the tank.
 *    Rock and steel (not a car's) stop it as before.
 *  - Cars (CAR_ROOF: a roof holds ~3× its car's weight): a car under its bow is shoved (an
 *    impulse: the tank's momentum shared), then climbed: its roof crushed down (c.crushed: the
 *    roof's height lost, drawn by render/cars.js), its glass bursting (sim/crashGlass.js), the men
 *    in it hurt; the tank rides up over what is left of it (c.td.over: the hull's pitch).
 *  - Loose things (world.loose: crates, drums, cylinders) under its tracks: flattened and broken
 *    (o.broken: drawn flat, render/loose.js).
 *  - Trees: a small one (trunk ≤ SNAP_R) snapped at its foot and felled forward (sim/trees.js);
 *    a big one stops it.
 *  - Water: wading a pond its hull drives a bow wave (rings and a splash at its bow, sim/wading.js
 *    ring, sim/hullSpray.js bodySplash) and the water's drag ½ ρ C_d (W·depth) u² holds it back.
 *
 *   tankCrush(c, ctx)            each crush tick (sim/cars.js crushAhead)
 *   rideHeight(c, x, z)          what it rides on at a point (a crushed car's top), or -Infinity
 *   breaksInBending(M, t, F, y)  does a thing of t m thick break under F N at y m
 */
export const TANK_PUSH = TANK_CRUSH.push; // N: its tracks' push, tank.rig.json crush (FEAT-201; 4.5e5)
export const SNAP_R = 0.22; // m: the thickest trunk it snaps
export const CAR_ROOF = 3; // a roof's strength over its car's weight
/** m: the highest step its tracks climb (a main battle tank's vertical obstacle: sim/tankDynamics.js rides over what is lower). */
export const CLIMB = 1.1;
const BLOCK_R = 0.4;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// (its tensile (bending) strength of a material: sim/crush.js, shared with what a car rams)
export { tensileOf };
/** A thing t m thick (over b m of the bow), its material M, under F N at y m over its foot: does it break? */
export function breaksInBending(M, t, F, y, b = 0.55) {
  return (tensileOf(M) * b * t * t) / 6 < F * Math.max(0.3, y);
}

const isGround = (M) => !M || /soil|sand|grass|gravel|mud|tephra|pebbles|snow/.test(M.name) || M.granular || M.fluidity >= 0.95;
const carOwners = (w, c) => new Set((w.cars ?? []).filter((q) => q !== c && !q.spec?.tracked && (q.mass ?? q.spec?.mass ?? 1500) < 20000).map((q) => q.owner));

/** Is point (x, z) inside car q's footprint (grown by g)? */
function inside(q, x, z, g = 0) {
  const cy = Math.cos(q.yaw), sy = Math.sin(q.yaw);
  const dx = x - q.x, dz = z - q.z;
  const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
  const S = q.spec ?? {};
  return Math.abs(lx) <= (S.L ?? 4.4) / 2 + g && Math.abs(lz) <= (S.W ?? 1.8) / 2 + g;
}

/** What it rides on at (x, z): a crushed car's top (m), or -Infinity. */
export function rideHeight(c, x, z) {
  let y = -Infinity;
  for (const o of c.td?.over ?? []) if (inside(o, x, z, 0.1)) y = Math.max(y, o.y + o.crushed.top);
  return y;
}

/** The tank's footprint and bow now. */
function frame(c) {
  const sgn = Math.sign(c.u || 1);
  const f = [Math.cos(c.yaw) * sgn, 0, -Math.sin(c.yaw) * sgn], r = [Math.sin(c.yaw), 0, Math.cos(c.yaw)];
  return { f, r, bow: c.spec.L / 2 + 0.35, W: c.spec.W, L: c.spec.L };
}

/** An object's mass (kg: its voxels', found once). */
function ownerMass(w, owner) {
  const S = (w.ownerMass ??= new Map());
  let m = S.get(owner);
  if (m != null) return m;
  m = 0;
  const V = w.h ** 3;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] === owner && w.mat[i]) m += (MATERIALS[w.mat[i]].density ?? 1000) * (w.dens[i] ?? 1) * V;
  }
  S.set(owner, m);
  return m;
}

/** Its speed scaled by k (its velocity: what sim/tankDynamics.js steps from). */
function slow(c, k) {
  c.vx *= k;
  c.vz *= k;
  c.u = (c.u ?? 0) * k;
}

/** A car crushed under it: the roof down, the glass out, the men in it hurt; shoved first. */
function crushCar(sim, c, q) {
  const w = sim.world;
  const S = q.spec ?? {};
  const H = S.H ?? 1.45;
  const m = q.mass ?? S.mass ?? 1400;
  if (!q.crushed) {
    // shoved: the tank's momentum shared (a plastic hit: v' = M u / (M + m)), it slows by as much
    const M = 62000;
    const u = Math.abs(c.u ?? 0);
    const v = (M * u) / (M + m);
    const { f } = frame(c);
    pushVehicle(q, [f[0] * m * v * 0.6, 0, f[2] * m * v * 0.6], [q.x, (q.y ?? 0) + 0.5, q.z]);
    slow(c, M / (M + m * 0.6));
    q.crushed = { top: H, t: w.time ?? 0, by: c.id ?? c.label ?? 'tank' };
    w.events?.push({ type: 'carCrushed', pos: [q.x, q.y ?? 0, q.z], time: w.time ?? 0, name: `${q.label ?? 'a car'} under the tank` });
  }
  // the roof down under its weight (its strength ~CAR_ROOF × its weight, the tank's ~600 kN on it):
  // to the sills (what is left: ~0.55 m of it)
  const roof = CAR_ROOF * m * 9.81;
  const load = 62000 * 9.81 * 0.4;
  if (load > roof && q.crushed.top > 0.56) {
    q.crushed.top = Math.max(0.55, q.crushed.top - 0.35);
    q.crushed.flat = 1 - q.crushed.top / H;
    q.damage = 1;
    q.dead = q.wrecked = true;
    q.why = 'crushed by a tank';
    q.glassVer = (q.glassVer ?? 0) + 1;
    crashGlass(sim, q, { dv: 20, u0: 0, dir: 1, hit: null });
    for (const k of ['FL', 'FR', 'RL', 'RR']) burstSideWindow(sim, q, k, 0);
    for (const s of q.seats ?? []) if (s.who && !s.who.dead) sim.ai?.damage(s.who, 45);
  }
  const over = (c.td.over ??= []);
  if (!over.includes(q)) over.push(q);
}

/** A loose thing under its tracks flattened. */
function crushLoose(sim, o) {
  const w = sim.world;
  if (o.broken || o.held) return;
  o.broken = true;
  o.crushed = true;
  const B = w.rigid?.loose?.get(o);
  if (B) {
    w.rigid.physics.removeBody?.(B);
    w.rigid.loose.delete(o);
    o.rigid = false;
  }
  o.flying = false;
  o.v = [0, 0, 0];
  o.p[1] -= (o.half ?? 0.3) * 0.65;
  w.events?.push({ type: 'crushed', pos: o.p.slice(), time: w.time ?? 0, name: `a ${o.kind} flattened under the tank` });
  w.events?.push({ type: 'impact', pos: o.p.slice(), materials: [o.kind === 'crate' ? 'wood' : 'steel', 'steel'], energy: 2000, mass: o.mass ?? 30, speed: 2, radius: 0.3, size: 0.6, time: w.time ?? 0, kind: 'crush' });
}

/** Each crush tick on the move: the cars, the loose things, the trees, the voxels ahead, the water. */
export function tankCrush(c, ctx) {
  const sim = ctx.sim, w = ctx.world;
  if (!sim || !w) return;
  const { f, r, bow, W, L } = frame(c);
  const u = Math.abs(c.u ?? 0);
  // cars under its bow or its tracks
  for (const q of w.cars ?? []) {
    if (q === c || q.spec?.tracked || (q.mass ?? q.spec?.mass ?? 1500) > 20000) continue;
    if (Math.hypot(q.x - c.x, q.z - c.z) > L / 2 + 4) continue;
    const pts = [];
    for (const a of [bow - 0.2, bow - 1.5, 0, -L / 3]) for (const b of [-W / 2 + 0.3, 0, W / 2 - 0.3]) pts.push([c.x + f[0] * a + r[0] * b, c.z + f[2] * a + r[2] * b]);
    if (pts.some(([x, z]) => inside(q, x, z, 0.15))) crushCar(sim, c, q);
  }
  if (c.td.over?.length) c.td.over = c.td.over.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) < L / 2 + 4);
  // loose things under it
  for (const o of w.loose ?? []) {
    if (o.broken || o.gone || o.held) continue;
    const dx = o.p[0] - c.x, dz = o.p[2] - c.z;
    const a = dx * f[0] + dz * f[2], b = dx * r[0] + dz * r[2];
    if (a > -L / 2 && a < bow + (o.r ?? 0.3) && Math.abs(b) < W / 2 + (o.r ?? 0.3) * 0.5 && o.p[1] < c.y + 1.6) crushLoose(sim, o);
  }
  // trees ahead: a small one snapped and felled forward; a big one stops it
  let blocked = false;
  for (const t of w.trees ?? []) {
    if (t.fall) continue;
    const s = t.segs?.find((q) => q.trunk) ?? t.segs?.[0];
    if (!s) continue;
    const dx = s.a[0] - c.x, dz = s.a[2] - c.z;
    const a = dx * f[0] + dz * f[2], b = dx * r[0] + dz * r[2];
    if (a < bow - 1 || a > bow + 0.5 || Math.abs(b) > W / 2 + s.r) continue;
    if (s.r <= SNAP_R) {
      fellTree(sim, t, Math.max(1, Math.floor((s.a[1] + 0.3) / w.h)), [c.x - f[0] * 3, s.a[1], c.z - f[2] * 3]);
      w.events?.push({ type: 'treeSnapped', pos: s.a.slice(), time: w.time ?? 0, name: 'a small tree snapped under the tank' });
    } else if (s.r >= BLOCK_R) blocked = true;
  }
  const trees = new Set((w.trees ?? []).map((t) => t.owner));
  // the voxels ahead: by their strength in bending against its push
  const cars = carOwners(w, c);
  const h = w.h;
  let weak = false;
  if (w.mat)
    for (let k = -W / 2 + 0.3; k <= W / 2 - 0.3 + 1e-6; k += 0.55)
      for (const y of [0.6, 1.2, 2.0]) {
        let t = 0, M0 = null, gap = 0, own = -1;
        for (let s = 0; s <= 3; s += h) {
          const x = c.x + f[0] * (bow + s) + r[0] * k, z = c.z + f[2] * (bow + s) + r[2] * k;
          const i = w.voxelAt(x, c.y + y, z);
          // (not its own, a car, a tree; nor rubble, what broke away and lies (F_BROKEN): it climbs that)
          const M = i >= 0 && w.mat[i] && w.owner[i] !== c.owner && !cars.has(w.owner[i]) && !trees.has(w.owner[i]) && !(w.flags[i] & 32) ? MATERIALS[w.mat[i]] : null;
          if (!M || isGround(M)) {
            if (t > 0 && ++gap > 1) break;
            if (!t && s > 0.6) break;
            continue;
          }
          gap = 0;
          if (!M0) {
            // (low enough for its tracks to climb, nothing over it past its climb: rubble, a
            // wall's stump, a kerb: it rides over it, sim/tankDynamics.js; not rammed)
            if (y < CLIMB) {
              const a = w.voxelAt(x, c.y + CLIMB + 0.5 * h, z);
              if (a < 0 || !w.mat[a] || isGround(MATERIALS[w.mat[a]])) break;
            }
            M0 = M;
            own = w.owner[i];
          }
          t += h * Math.min(1, w.dens[i] ?? 1);
        }
        if (!M0) continue;
        if (/rock|bedrock|basalt|steel/.test(M0.name) && t > 0.3) blocked = true;
        // (too strong to break, and too heavy to shove along: μ m g past its push; a crate, a barrel built of voxels is shoved and broken whatever its stuff)
        else if (!breaksInBending(M0, t, (TANK_PUSH * 0.55) / W, y) && (own < 0 || 0.6 * ownerMass(w, own) * 9.81 > TANK_PUSH)) blocked = true;
        else weak = true;
      }
  c.td.blocked = blocked;
  c.td.crushT = c.t;
  // what gives is broken out by the work its tracks do on it over the tick (push × the way it
  // goes), the same ram as a car's into a wall (sim/crush.js ramStructure: by each voxel's strength,
  // rubble thrown on ahead, the load check for what it held up); the tank slowed by the work done
  if (!blocked && weak) {
    const dt = clamp((c.t ?? 0) - (c.td.ramT ?? (c.t ?? 0) - 0.15), 0.05, 0.3);
    c.td.ramT = c.t ?? 0;
    const E = TANK_PUSH * Math.max(0.5, u) * dt * TANK_CRUSH.track.share;
    const skip = new Set([...(w.carOwners ?? []), ...trees]);
    // (its glacis and hull front, over what its tracks climb: the stump below is ridden over)
    const G = TANK_CRUSH.contact;
    const lo = CLIMB * G.loOfClimb, hi = Math.min(c.spec.H ?? 2.5, G.hi);
    const q = [c.x + f[0] * (bow - 0.2), c.y + (lo + hi) / 2, c.z + f[2] * (bow - 0.2)];
    const got = landRam(sim, G, q, f, E, { width: W, height: hi - lo, speed: u + 1.5, skip });
    c.td.rammed = (c.td.rammed ?? 0) + got.broke;
    // (the work done on it is the wall's resistance over the way it went: F = E / (u dt) against
    // its 62 t; its tracks drive it on again, so through a house it crawls)
    if (got.used > 0 && u > 0.1) slow(c, Math.max(0.4, 1 - got.used / (62000 * u * u)));
  }
  // wading: a bow wave, the water's drag
  if (w.colTop) {
    const bx = c.x + f[0] * (bow - 0.3), bz = c.z + f[2] * (bow - 0.3);
    // (under its own hull: the column's top over the water is the tank itself)
    const wa = waterAt(w, bx, bz, w.carOwners);
    if (wa && wa.depth > 0.15 && wa.y > c.y) {
      const d = Math.min(wa.depth, wa.y - c.y);
      c.td.wading = d;
      if (u > 0.5) {
        ring(w, [bx, wa.y, bz], Math.min(0.6, 0.12 * u * Math.sqrt(d)), [f[0], f[2]]);
        if (u > 1.5) bodySplash(w, [bx, wa.y, bz], { H: Math.min(1.2, 0.15 * u * u / 9.81 + d * 0.3), u, width: W * 0.5, h: d });
        // (½ ρ C_d A u², A its bow under the water)
        const F = 0.5 * 1000 * 1.0 * W * d * u * u;
        const dv = (F / 62000) * 0.15;
        slow(c, Math.max(0, u - dv) / u);
        c.td.waterDrag = F;
      }
    } else c.td.wading = 0;
  }
}
