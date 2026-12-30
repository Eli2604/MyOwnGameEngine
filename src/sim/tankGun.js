import { MATERIALS, MAT } from './materials.js';
import { blast } from './blast.js';
import { stepProjectile, carryFlying } from './projectiles.js';
import { launchVoxel } from './vessels.js';
import { shockwave } from './impact.js';
import { addDecal } from './wounds.js';
import { battleCtx, firstHit, carHit, hurtMan, fragBlast, carRayHit } from './ordnance.js';
import { VEHICLE_WEAPONS } from '../models/vehicleZones.js';
import { emitSound, LOUDNESS } from '../ai/perception.js';
import { F_FALLING, F_ANCHOR } from './world.js';
import { stopEngine } from './carPhysics.js';
import { tuned } from '../rig/rigTuning.js';
import { munitionsOf, liveFlight } from '../rig/munitions.js';

/**
 * A tank gun's rounds (PLAN2 I; the 120 mm smoothbore of the Leopard 2 class, sim/tankDynamics.js),
 * flown as what they are: out of the muzzle at their muzzle velocity, gravity and the air's drag
 * on them (dv/dt = -k|v|v), each step's flight cut into short straight pieces that are tested
 * against what they can meet (sim/ordnance.js firstHit: a car, a man, you, the voxels, the ground):
 * at 1.7 km/s a round crosses 340 m in one 0.2 s step, and passes through nothing on the way.
 *
 *  - HE (high explosive, multi-purpose: ~1,050 m/s, ~2.2 kg of explosive, ~10 MJ): it bursts
 *    where it strikes. What it struck is broken out at the point of contact (concrete, brick,
 *    stone: the voxels there thrown off by the charge), then the blast (sim/blast.js
 *    blast: the fireball and what it sets alight, the voxels round it thrown or cracked, the
 *    crater in loose ground, the men, the cars, the rigid bodies, the AI's blast), the shell's
 *    fragments (sim/ordnance.js fragBlast), the dust ring (sim/impact.js shockwave), chips of the
 *    face (flakes, w.debris) and a scorch on it.
 *  - APFSDS (a tungsten long rod: 1,700 m/s): no charge; it punches through by its energy (a
 *    budget of ~0.65 m of steel armour, worth (7850/ρ)^1.3 times as much of a lighter material: ~3.2 m
 *    of concrete), the voxels on its way thrown on ahead, the back face spalled off behind it,
 *    and flies on (slower) to whatever stops it next: the ground, the berm behind the range.
 *
 * A structure it breaks (a wall, a bunker: what the round struck, its owner's voxels) stands by
 * how its load gets down to the ground (undermine): with half its foot shot away, or its weight
 * no longer over what is left of it, it comes down whole; else each voxel more than SPAN from the
 * foot along the structure (plain concrete does not carry a span) or cut off from it comes down
 * (sim/simulation.js: falling voxels, rigid bodies where the rigid-body physics is on). The
 * world's own support check (connected to the ground) does the rest.
 *
 * What the renderer draws (render/tankFx.js): w.tankShots (each round: its path, the tracer),
 * w.tankImpacts (where it struck and how), w.muzzleBlasts (the shot: flash, smoke, dust).
 *
 *   fireRound(sim, c, muzzle, dir, kind?)   a round out of tank c's gun
 *   stepTankRounds(sim, dt)                 fly them (sim/launchers.js, each step)
 *   ballisticEl(R, dy, v)                   the elevation that puts a round of speed v on a point
 *                                           R m off and dy m up (the flatter of the two arcs)
 *   ballisticSolution(R, dy, kind)          the same with the round's drag counted (what the fire
 *                                           control lays by): { el, tof }
 */
/**
 * Its rounds: the munitions of tank.rig.json (FEAT-206 WP-MUN), flown by rig/munitions.js flightSpec: { label, v0, k (1/m:
 * the lumped drag), he? (J: an HE round's burst), pen? (m of steel armour: its energy budget), life (s) }. Live (WP-MUN2):
 * each the same object, set again when the Rig workbench's Munitions edits it (the next round flies by the edit).
 */
export const ROUNDS = Object.fromEntries(Object.keys(munitionsOf('tank#tank')).map((k) => [k, liveFlight(`tank#tank/${k}`)]));
/** How far a broken structure's voxels can hang off the nearest intact one of its foot (m). */
export const SPAN = 1.6;
const G = 9.81;
const SEG = 30; // the longest straight piece of a flight tested at once (m)
const KEEP = 16; // shots and impacts kept for the renderer
const CHIPS = 240; // chips (flakes) of struck faces in the air at once, at most
const GROUND_M = new Set(['soil', 'quarrySand', 'grass', 'beachSand', 'sand', 'gravel', 'mud', 'tephra', 'whiteSand', 'blackSand', 'desertSand', 'pebbles'].map((n) => MAT[n]).filter((v) => v != null));
const BREAKS = new Set(['concrete', 'brick', 'stone', 'ashlar', 'sandstone', 'plaster', 'hillRock', 'basalt'].map((n) => MAT[n]).filter((v) => v != null));

const len = (a) => Math.hypot(a[0], a[1], a[2]);
const along = (p, d, t) => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];

/** The elevation (rad) for a round at v m/s onto a point R m away, dy m above the muzzle (no drag). */
export function ballisticEl(R, dy, v) {
  const v2 = v * v;
  const disc = v2 * v2 - G * (G * R * R + 2 * dy * v2);
  if (disc < 0 || R < 1e-3) return Math.atan2(dy, Math.max(R, 1e-3)) + 0.5 * Math.asin(Math.min(1, (G * R) / v2));
  return Math.atan2(v2 - Math.sqrt(disc), G * R);
}

/**
 * The height (m, relative to the muzzle) a round of kind fired at elevation el passes R m out, its
 * flight as flyRound has it (gravity, the drag -k|v|v, short steps), and its time of flight there
 * (s); null when it never gets there (it comes down short, or its life is over).
 */
export function dropAt(R, el, kind = 'he') {
  const S = ROUNDS[kind] ?? ROUNDS.he;
  let x = 0, y = 0, t = 0;
  const b = { p: [0, 0, 0], v: [S.v0 * Math.cos(el), S.v0 * Math.sin(el), 0] };
  const h = 1 / 240;
  while (t < S.life) {
    stepProjectile(b, h, { drag: { L: 1 / S.k } }); // (sim/projectiles.js, as it flies)
    const vx = b.v[0], vy = b.v[1];
    const x1 = b.p[0], y1 = b.p[1];
    t += h;
    if (x1 >= R) {
      const f = (R - x) / (x1 - x || 1);
      return { y: y + (y1 - y) * f, t: t - h + h * f, v: Math.hypot(vx, vy) };
    }
    x = x1;
    y = y1;
    if (vx < 1) return null;
  }
  return null;
}

/**
 * The elevation (rad) that puts a round of kind on a point R m off and dy m above the muzzle, its
 * drag counted (the flight as flown): from the drag-free arc (ballisticEl), corrected by the
 * secant on what the flight drops there; within a centimetre. At 70 m the two agree to a few
 * µrad; at 2 km the HE round's drag (it slows ~1,050 → ~850 m/s) wants ~1.5 mrad more.
 * { el, tof } (tof: its time of flight there).
 */
export function ballisticSolution(R, dy, kind = 'he') {
  const S = ROUNDS[kind] ?? ROUNDS.he;
  let e0 = ballisticEl(R, dy, S.v0);
  if (R < 5) return { el: e0, tof: R / S.v0 };
  const miss = (e) => {
    const q = dropAt(R, e, kind);
    return q ? { m: q.y - dy, t: q.t } : null;
  };
  let a = miss(e0);
  if (!a) return { el: e0, tof: R / S.v0 };
  let e1 = e0 - a.m / R, b = miss(e1);
  for (let i = 0; i < 8 && b && Math.abs(b.m) > 0.01; i++) {
    const e2 = e1 - (b.m * (e1 - e0)) / (b.m - a.m || 1e-9);
    e0 = e1;
    a = b;
    e1 = e2;
    b = miss(e1);
  }
  return b ? { el: e1, tof: b.t } : { el: e0, tof: a.t };
}

// (inside the grid the voxels are the ground, met by the voxel test; a column's top is no ground
// for a round: it is the top of whatever stands there. Outside the grid, the sea's level.)
const ctxOf = (sim) => {
  const w = sim.world;
  const inGrid = (x, z) => x >= 0 && z >= 0 && x < w.size[0] && z < w.size[2];
  return (w._tankCtx ??= battleCtx(w, sim, { ground: (x, z) => (inGrid(x, z) ? -Infinity : w.sea ? w.sea.level : 0) }));
};

/** A round out of tank c's gun at `muzzle` along unit `dir` (kind: 'he' | 'apfsds' | null: its next). */
export function fireRound(sim, c, muzzle, dir, kind = null) {
  const w = sim.world;
  const T = c.td;
  if (!kind) {
    const seq = T.ammo ?? ['he'];
    kind = seq[(T.fired ?? 0) % seq.length];
  }
  const S = ROUNDS[kind] ?? ROUNDS.he;
  const g = {
    id: (w.tankRoundN = (w.tankRoundN ?? 0) + 1), kind, owner: c, p: muzzle.slice(), v: dir.map((x) => x * S.v0), t: 0,
    budget: S.pen ?? 0, shot: null,
  };
  g.shot = { id: g.id, kind, from: muzzle.slice(), path: [muzzle.slice()], t0: w.time ?? 0, hitAt: null, tHit: null, inside: true };
  (w.tankRounds ??= []).push(g);
  push(w, 'tankShots', g.shot);
  push(w, 'muzzleBlasts', { p: muzzle.slice(), dir: dir.slice(), t: w.time ?? 0, ground: c.y, id: g.id });
  w.events?.push({ type: 'cannon', pos: muzzle.slice(), time: w.time ?? 0, name: `the tank fires (${S.label})` });
  emitSound(w, { pos: muzzle, loudness_dB: 140, kind: 'explosion' });
  // the muzzle blast: the dust on the ground in front of the gun kicked up, men near it knocked
  const under = [muzzle[0] + dir[0] * 2, c.y + 0.2, muzzle[2] + dir[2] * 2];
  shockwave(sim, w, under, 2e6, 6, { source: c });
  return g;
}

function push(w, key, o) {
  const a = (w[key] ??= []);
  a.push(o);
  if (a.length > KEEP) a.shift();
}

/** Fly the tanks' rounds (each step). */
export function stepTankRounds(sim, dt) {
  const w = sim.world;
  if (!w.tankRounds?.length) return;
  const ctx = ctxOf(sim);
  const keep = [];
  for (const g of w.tankRounds) {
    if (flyRound(sim, ctx, g, dt)) keep.push(g);
  }
  w.tankRounds = keep;
}

/** One step of a round's flight: false once it is spent. */
function flyRound(sim, ctx, g, dt) {
  const w = sim.world;
  const S = ROUNDS[g.kind];
  let left = dt;
  while (left > 1e-9) {
    const sp = len(g.v);
    const h = Math.min(left, SEG / Math.max(sp, 1));
    left -= h;
    g.t += h;
    // gravity and the drag over this piece (the drag on the speed, along the flight: sim/projectiles.js)
    const prev = stepProjectile(g, h, { drag: { L: 1 / S.k } });
    const seg = [g.p[0] - prev[0], g.p[1] - prev[1], g.p[2] - prev[2]];
    const L = len(seg);
    const d = seg.map((x) => x / (L || 1));
    const hit = hitOnWay(ctx, g, prev, d, L);
    if (!hit) {
      // out over the side or the end of the simulated ground (over the berm, off the range's arc):
      // it is gone beyond the range, the place it left by recorded (never dropped unseen)
      const out = leaves(w, prev, d, L);
      if (out) {
        g.shot.path.push(out);
        // (over an open edge: on into the area of the world beyond it, in its frame, its tracer a new
        // shot there from the edge; this one's ends at it: PLAN3 FU)
        const B = w.beyond?.(out[0] + d[0] * 0.05, out[2] + d[2] * 0.05);
        if (B?.world) {
          g.shot.hitAt = out.slice();
          g.shot.tHit = w.time ?? 0;
          g.shot.what = 'carried';
          g.p = out.slice();
          if (carryFlying(g, B, 'tankRounds')) {
            const W = B.world;
            g.shot = { id: g.id, kind: g.kind, from: g.p.slice(), path: [g.p.slice()], t0: W.time ?? 0, hitAt: null, tHit: null, inside: true };
            push(W, 'tankShots', g.shot);
            return false;
          }
        }
        return land(sim, g, out, d, { kind: 'beyond' });
      }
      g.shot.path.push(g.p.slice());
      if (g.t > S.life) return land(sim, g, g.p, d, { kind: 'air' });
      continue;
    }
    g.shot.path.push(hit.p.slice());
    const go = strike(sim, ctx, g, hit, d);
    if (!go) return false;
  }
  return true;
}

/**
 * The first thing on the way from  along d (L m): sim/ordnance.js firstHit, its own tank's
 * voxels passed over (the gun's barrel is in the grid where the tank stands: the round starts in it).
 */
function hitOnWay(ctx, g, from, d, L) {
  const w = ctx.world;
  const own = g.owner?.owner ?? -2;
  let t0 = 0;
  for (let k = 0; k < 8; k++) {
    const hit = firstHit(ctx, along(from, d, t0), d, L - t0, { owner: g.owner, type: 'round', spec: { he: g.kind === 'he' } });
    if (!hit || hit.kind !== 'wall' || w.owner[hit.wall.i] !== own) return hit;
    t0 += hit.t + w.h * 0.5;
    if (t0 >= L) return null;
  }
  return null;
}

/** Where the piece from p along d (L m) leaves the world's ground over its side or end (null: it does not). */
function leaves(w, p, d, L) {
  let t = Infinity;
  for (const k of [0, 2]) {
    if (d[k] > 1e-9) t = Math.min(t, (w.size[k] - p[k]) / d[k]);
    else if (d[k] < -1e-9) t = Math.min(t, -p[k] / d[k]);
  }
  return t >= 0 && t <= L ? along(p, d, t) : null;
}

/** Where a round's flight ends: the shot's record for the renderer. */
function land(sim, g, p, d, hit) {
  const w = sim.world;
  g.shot.hitAt = p.slice();
  g.shot.tHit = w.time ?? 0;
  g.shot.inside = hit.kind !== 'beyond' && p[0] >= 0 && p[2] >= 0 && p[0] <= w.size[0] && p[2] <= w.size[2];
  g.shot.what = hit.kind;
  if (!g.shot.inside) w.events?.push({ type: 'roundLost', pos: p.slice(), time: w.time ?? 0, name: `${ROUNDS[g.kind].label} beyond the range` });
  return false;
}

/** What a round does where it strikes: true if it flies on (a rod through a wall). */
function strike(sim, ctx, g, hit, d) {
  const w = sim.world;
  const p = hit.p;
  const i = hit.kind === 'wall' ? hit.wall.i : -1;
  const m = i >= 0 ? w.mat[i] : 0;
  const ground = hit.kind === 'ground' || hit.kind === 'water' || GROUND_M.has(m);
  const by = g.owner;
  // a vehicle, a man, you: hit by the round itself first
  if (hit.kind === 'car' && hit.car.spec?.tracked) armourHit(ctx, g, hit.car, p, d, hit.k);
  else if (hit.kind === 'car') carHit(ctx, hit.car, hit.k, VEHICLE_WEAPONS.shell * (g.kind === 'apfsds' ? 3 : 1.5), p, d, { he: g.kind === 'he', big: true, ap: g.kind === 'apfsds', by });
  else if (hit.kind === 'man') hurtMan(ctx, hit.man, hit.zone, g.kind === 'he' ? 'fragment' : 'mg', p, d, 150);
  else if (hit.kind === 'player') (w.playerHits ??= []).push({ zone: hit.zone, time: w.time ?? 0, from: g.shot.from.slice(), weapon: 'fragment' });
  else if (i >= 0 && carOwner(w, w.owner[i])) armourHit(ctx, g, w.cars.find((c) => c.owner === w.owner[i]), p, d);
  // a frigate's hull under way (src/vehicles/ship/frigateWorld.js shipRound): the rod through her, the shell bursting at her side
  if (hit.kind === 'ship') {
    const r = sim.shipRound ? sim.shipRound(g, hit, d) : { through: false };
    impactRec(w, { p, n: [-d[0], -d[1], -d[2]], kind: g.kind === 'he' ? 'he' : 'apfsds', mat: MAT.oak ?? 0, id: g.id });
    if (r.through && len(g.v) > 150) return true;
    return land(sim, g, p, d, hit);
  }
  const n = hit.wall?.n ?? [-d[0], -d[1], -d[2]];
  if (g.kind === 'he') {
    detonate(sim, ctx, g, p, d, n, i, ground);
    return land(sim, g, p, d, hit);
  }
  // the long rod: through what its energy takes it through
  if (i >= 0 && !ground) {
    const out = penetrate(sim, g, p, d);
    if (out) {
      g.p = out.p;
      g.v = g.v.map((x) => x * out.keep);
      g.shot.path.push(out.p.slice());
      impactRec(w, { p: out.p, n: d, kind: 'exit', mat: m, id: g.id });
      return len(g.v) > 150;
    }
    impactRec(w, { p, n, kind: 'apfsds', mat: m, id: g.id });
    return land(sim, g, p, d, hit);
  }
  // into the ground (the berm): it digs in, the dirt thrown up
  impactRec(w, { p, n, kind: 'apfsds', mat: m || MAT.soil, id: g.id, ground: true });
  shockwave(sim, w, p, 3e6, 4, {});
  if (w.mat) addDecal(w, p, n, 0.5, 'scorch');
  emitSound(w, { pos: p, loudness_dB: LOUDNESS.explosion - 20, kind: 'explosion' });
  return land(sim, g, p, d, hit);
}

/**
 * A round on a vehicle's own voxels (a tank's hull or turret, a truck's): the vehicle hit in the
 * part it struck (sim/ordnance.js carHit: its zones), by what the round does to it. A tank's
 * armour by the side it is struck on (ARMOUR: its front stops most of what the rod and the HE
 * do, its sides less, its back least); anything else takes it whole.
 */
// its numbers: public/examples/rigs/tank.rig.json, rig tank's tuning 'armour.*' (PLAN3 HH, FEAT-206 WP-3; live: the Rig workbench's Tuning)
export const ARMOUR = tuned('tank#tank', {}, { group: 'armour' });
function armourHit(ctx, g, car, p, d, zone = null) {
  if (!car) return;
  const k = zone ?? carRayHit(car, along(p, d, -3), d, 8)?.k ?? 'cabin';
  let f = 1;
  if (car.spec?.tracked) {
    // (the side struck: the round's way against the hull's forward)
    const c = -(d[0] * Math.cos(car.yaw) - d[2] * Math.sin(car.yaw));
    const A = ARMOUR[g.kind] ?? ARMOUR.he;
    f = c > 0.7 ? A.front : c < -0.7 ? A.rear : A.side;
  }
  const amount = VEHICLE_WEAPONS.shell * (g.kind === 'apfsds' ? 3 : 1.5) * f;
  carHit(ctx, car, k, amount, p, d, { he: g.kind === 'he', big: f >= 0.5, ap: g.kind === 'apfsds', by: g.owner });
  // a tank's fighting compartment or its engine gone: knocked out (its crew, its ammunition)
  const Z = car.zdmg ?? {};
  if (car.spec?.tracked && !car.armsWreck && ((Z.cabin ?? 0) >= 1 || (Z.engine ?? 0) >= 1)) {
    if (car.running) stopEngine(car, 'knocked out');
    car.dead = true;
    car.armsWreck = true;
    car.why = 'knocked out';
    ctx.world.events?.push({ type: 'tankKnockedOut', pos: p.slice(), time: ctx.world.time ?? 0, name: `${car.label ?? 'a tank'} knocked out` });
  }
}

function impactRec(w, o) {
  push(w, 'tankImpacts', { ...o, p: o.p.slice(), n: o.n.slice(), t: w.time ?? 0 });
}

/**
 * The HE round bursts at p (struck along d, the face's normal n, the voxel i): the face broken out
 * at the point of contact, the blast, the fragments, the dust, the chips of the face, the scorch;
 * then what it broke may come down.
 */
function detonate(sim, ctx, g, p, d, n, i, ground) {
  const w = sim.world;
  const S = ROUNDS.he;
  // (the charge goes off at the face, just in front of it)
  const at = along(p, n, 0.15);
  const m = i >= 0 ? w.mat[i] : 0;
  const owner = i >= 0 ? w.owner[i] : -1;
  const target = !ground && owner >= 0 && !carOwner(w, owner) ? structureOf(w, owner) : null;
  // (what each part costs, ms: the scene's cost table, test/armourRange.test.js)
  const cost = {};
  let t0 = performance.now();
  const tick = (k) => {
    const t1 = performance.now();
    cost[k] = t1 - t0;
    t0 = t1;
  };
  const broken = !ground && i >= 0 ? breakOut(sim, p, d, n, S.he) : 0;
  tick('breakOut');
  blast(sim, at, S.he, { name: S.label, owner: g.owner });
  // (its flash: the burst lights what is round it, not the whole range white: render/view.js)
  const ev = w.events?.findLast((e) => e.type === 'explosion');
  if (ev?.type === 'explosion') ev.flashPower = 0.1;
  tick('explode');
  fragBlast(ctx, at, 14, 60, { owner: g.owner });
  shockwave(sim, w, at, S.he, ground ? 9 : 6, {});
  chips(sim, at, n, m || MAT.soil, ground ? 30 : 40, ground ? 9 : 14);
  tick('fragments, dust, chips');
  impactRec(w, { p, n, kind: 'he', mat: m || MAT.soil, id: g.id, ground, broken });
  w.events?.push({ type: 'shellImpact', pos: p.slice(), time: w.time ?? 0, name: S.label, material: MATERIALS[m]?.name ?? 'ground', owner, broken });
  if (target) undermine(sim, target);
  tick('undermine');
  w.tankCost = cost;
}

/**
 * The face broken out where an HE round bursts on it: the concrete, brick or stone within ~1.2 m of
 * the point of contact (for 10 MJ; ∝ ∛E), at most 5 voxels (what is beyond it the blast cracks:
 * sim/explosions.js). Fine voxels are thrown off whole, back out of the hole and outwards; coarse
 * ones (over 0.3 m: a 1 m block of concrete is no fragment) shatter: their chips fly (flakes).
 * Returns how many it broke.
 */
function breakOut(sim, p, d, n, E) {
  const w = sim.world;
  const h = w.h;
  const r = Math.max(h * 0.75, 1.2 * Math.cbrt(E / 1e7));
  const out = [];
  const R = Math.ceil(r / h) + 1;
  const [cx, cy, cz] = [Math.floor(p[0] / h - n[0] * 0.5), Math.floor(p[1] / h - n[1] * 0.5), Math.floor(p[2] / h - n[2] * 0.5)];
  for (let dz = -R; dz <= R; dz++)
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const x = cx + dx, y = cy + dy, z = cz + dz;
        if (x < 0 || y < 1 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) continue;
        const j = w.idx(x, y, z);
        if (!w.mat[j] || !BREAKS.has(w.mat[j]) || w.flags[j] & F_ANCHOR) continue;
        const c = w.center(x, y, z);
        const dd = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
        if (dd > r) continue;
        out.push([j, c, dd]);
      }
  out.sort((a, b) => a[2] - b[2]);
  const list = out.slice(0, 5);
  list.forEach(([j, c, dd], k) => {
    // (back out of the crater and away from its middle; the nearer, the faster)
    const s = 6 + 8 * (1 - dd / r) + sim.rand() * 3;
    const a = [c[0] - p[0] + n[0] * 1.2, c[1] - p[1] + n[1] * 1.2 + 0.4, c[2] - p[2] + n[2] * 1.2];
    const l = len(a) || 1;
    if (h <= 0.3) return launchVoxel(w, j, a.map((x) => (x / l) * s));
    const m = w.mat[j];
    w.clearVoxel(j);
    chips(sim, c, a.map((x) => x / l), m, k ? 10 : 18, s * 1.3);
  });
  w.structureDirty = true;
  w.listDirty = true;
  return list.length;
}

/** penetrator's cellAt: nothing there (open), and the end of its way (out of the world, the ground it digs into). */
export const PEN_OPEN = -1;
export const PEN_STOP = -2;

/**
 * An energy-budget penetrator (public: the tank's long rod here, round shot in src/ship): from p
 * along the unit d in steps of `step` up to maxLen, each cell met (cellAt(q, t): its id ≥ 0, PEN_OPEN,
 * PEN_STOP) paid for out of the budget:
 *  - by the cell (default): cost(i) once on entering it (a voxel's breaking energy, J); not enough
 *    left: stopped in it; else it is broken (onBreak(i, left, q)) and the rest goes on;
 *  - perMetre: cost(i) per metre of the way through it (the rod's metres of steel); the cells it
 *    went all the way through listed as it leaves them; run dry: stopped in the cell it is in.
 * Open after what it broke (or as exit(q, t, broken) says): out the back. Returns { left (budget),
 * broken (cells, in order), out (through), stopped (the cell it stopped in, or -1), at (where it is) }.
 */
export function penetrator({ p, d, budget, step, maxLen = 40, t0 = 0, cellAt, cost, perMetre = false, onBreak = null, exit = null }) {
  let left = budget, cur = PEN_OPEN, inCur = 0;
  const broken = [];
  let q = along(p, d, t0);
  for (let t = t0; t < maxLen; t += step) {
    q = along(p, d, t);
    const i = cellAt(q, t);
    if (i === PEN_STOP) return { left, broken, out: false, stopped: -1, at: q };
    if (perMetre) {
      if (i !== cur) {
        if (cur >= 0 && inCur > 0) {
          broken.push(cur);
          onBreak?.(cur, left, q);
        }
        cur = i;
        inCur = 0;
      }
    } else if (i >= 0 && i === cur) continue;
    else cur = i;
    if (i < 0) {
      if (exit ? exit(q, t, broken) : broken.length) return { left, broken, out: true, stopped: -1, at: q };
      continue;
    }
    const c = cost(i);
    if (perMetre) {
      left -= c * step;
      inCur += step;
      if (left <= 0) return { left: 0, broken, out: false, stopped: i, at: q };
    } else {
      if (left < c) return { left, broken, out: false, stopped: i, at: q };
      left -= c;
      broken.push(i);
      onBreak?.(i, left, q);
    }
  }
  return { left, broken, out: false, stopped: -1, at: q };
}

/**
 * The rod through the solid from p along d: its budget spent voxel by voxel (its thickness on the
 * way times 7850/ρ for what is lighter than steel armour: penetrator, per metre); the voxels it
 * goes through thrown on ahead of it; through: the back face spalled off behind, { p (where it
 * came out), keep (the share of its speed it keeps) }; stopped in it: null (that voxel cracked).
 */
function penetrate(sim, g, p, d) {
  const w = sim.world;
  const h = w.h;
  const b0 = g.budget;
  const R = penetrator({
    p, d, budget: b0, step: h * 0.2, t0: 0.01, maxLen: 40.01, perMetre: true,
    cellAt: (q) => {
      if (q[0] < 0 || q[1] < 0 || q[2] < 0 || q[0] >= w.size[0] || q[1] >= w.size[1] || q[2] >= w.size[2]) return PEN_STOP;
      const i = w.voxelAt(q[0], q[1], q[2]);
      return i < 0 || !w.mat[i] ? PEN_OPEN : i;
    },
    // (a long rod goes ~its own length into steel armour, ~5 into concrete at 1.7 km/s: (7850/ρ)^1.3)
    cost: (i) => 1 / Math.max(1, (7850 / Math.max(50, MATERIALS[w.mat[i]].density * (w.dens[i] || 1))) ** 1.3),
  });
  const budget = R.left, through = R.broken, q = R.at;
  if (R.out) {
    // out the back: what it went through, and the back face spalled off round where it came out
    g.budget = budget;
    const keep = Math.sqrt(Math.max(0, budget / b0));
    const sp = len(g.v);
    through.slice(0, 6).forEach((j, k) => {
      if (!w.mat[j]) return;
      const jit = () => (sim.rand() - 0.5) * 0.5;
      const s = Math.min(60, 12 + 0.02 * sp * keep) * (0.6 + 0.4 * sim.rand());
      // (coarse voxels: the hole's edge shattered, chips on ahead; the last one, the back face, thrown off whole)
      if (h > 0.3 && k < through.length - 1) {
        chips(sim, w.center(...w.coords(j)), d, w.mat[j], 10, s);
        w.clearVoxel(j);
      } else launchVoxel(w, j, [(d[0] + jit()) * s * 0.4, (d[1] + jit() + 0.3) * s * 0.4, (d[2] + jit()) * s * 0.4]);
    });
    chips(sim, q, d, w.mat[through[0]] || MAT.concrete, 36, 22);
    w.structureDirty = true;
    w.listDirty = true;
    const owner = w.owner[through[0]];
    if (owner >= 0 && !carOwner(w, owner)) undermine(sim, structureOf(w, owner));
    return { p: q, keep };
  }
  const i = R.stopped;
  if (i >= 0) {
    const M = MATERIALS[w.mat[i]];
    // stopped in it: the voxel it stopped in cracked through; what it went through before, gone
    for (const j of through.slice(0, 6)) if (w.mat[j]) launchVoxel(w, j, [d[0] * 4, 1, d[2] * 4]);
    if (M.brittle) w.crack[i] = Math.max(w.crack[i], 0.8);
    g.budget = 0;
    w.structureDirty = true;
    w.listDirty = true;
    return null;
  }
  g.budget = budget;
  return null;
}

/** Chips of the struck face thrown out of it (flakes: they fly and settle; at most `n`). */
function chips(sim, p, n, m, count, speed) {
  const w = sim.world;
  if (!Array.isArray(w.debris)) return;
  const live = w.debris.reduce((s, q) => s + (q.chip ? 1 : 0), 0);
  count = Math.max(0, Math.min(count, CHIPS - live));
  const M = MATERIALS[m] ?? MATERIALS[MAT.concrete];
  const base = (M.color ?? [0.6, 0.6, 0.6]).map((c) => Math.round(Math.sqrt(c) * 255));
  for (let k = 0; k < count; k++) {
    const r = () => sim.rand() - 0.5;
    const v = [n[0] + r() * 1.4, n[1] + r() * 1.4 + 0.35, n[2] + r() * 1.4];
    const l = len(v) || 1;
    const s = speed * (0.35 + 0.65 * sim.rand());
    const t = 0.85 + 0.3 * sim.rand();
    w.debris.push({
      p: p.slice(), v: v.map((x) => (x / l) * s), mat: m, temp: 20, skin: 20, fuel: 0, moist: 0, melt: 0, char: 0, flags: 0, dens: 1, owner: -1,
      tint: base.map((c) => Math.min(255, c * t)), age: 0, flake: true, chip: true, silent: true,
    });
  }
}

/** Whether an owner's voxels are a vehicle's (not a structure that stands on its foot). */
const carOwner = (w, owner) => (w.cars ?? []).some((c) => c.owner === owner);

/** The structure an owner's voxels make: its box and its lowest row (found once, kept on the world). */
function structureOf(w, owner) {
  const S = (w.tankTargets ??= new Map());
  let T = S.get(owner);
  if (T) return T;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -1, y1 = -1, z1 = -1, n = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] !== owner || !w.mat[i]) continue;
    const [x, y, z] = w.coords(i);
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    n++;
  }
  T = { owner, box: [x0, y0, z0, x1, y1, z1], n0: n };
  S.set(owner, T);
  return T;
}

/** Standing voxels of a structure now. */
export function structureLeft(w, T) {
  const [x0, y0, z0, x1, y1, z1] = T.box;
  let n = 0;
  for (let z = z0; z <= z1; z++)
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = w.idx(x, y, z);
        if (w.mat[i] && w.owner[i] === T.owner && !(w.flags[i] & F_FALLING)) n++;
      }
  return n;
}

/**
 * What a broken structure can still carry (its owner's voxels in its box), by how the load gets
 * down to the ground:
 *  - its foot: the share of its lowest row still standing, a cracked voxel (w.crack, the shells'
 *    shock) counting for what is left of it; under FOOT_MIN of what it was, what is left cannot
 *    carry the rest and the whole of it comes down (shot away at its foot, a bunker goes);
 *  - its balance: what stands, its centre of mass over what is left of its foot (within half a
 *    voxel of the foot's extent): else it tips and comes down whole;
 *  - each voxel's way down to the foot: through the structure, up a column free, sideways or
 *    hanging down costing the distance (a 0–1 search over its voxels): one that is more than
 *    SPAN from it (plain concrete carries no span: a lintel over a breach, a roof's edge) or cut
 *    off from it altogether comes down.
 * What comes down falls (F_FALLING: sim/simulation.js, rigid bodies where they are on).
 */
export const FOOT_MIN = 0.5;
const TOPPLE = 400; // voxels of a structure coming down whole thrown over as rubble, at most
function undermine(sim, T) {
  const w = sim.world;
  if (!T || !(T.n0 > 0)) return;
  const h = w.h;
  const [x0, y0, z0, x1, y1, z1] = T.box;
  const X = x1 - x0 + 1, Y = y1 - y0 + 1, Z = z1 - z0 + 1;
  const N = X * Y * Z;
  const at = (x, y, z) => x - x0 + X * (y - y0 + Y * (z - z0));
  const cell = new Int32Array(N).fill(-1);
  const standing = (i) => w.mat[i] && w.owner[i] === T.owner && !(w.flags[i] & F_FALLING);
  let n = 0, mx = 0, mz = 0;
  for (let z = z0; z <= z1; z++)
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = w.idx(x, y, z);
        if (!standing(i)) continue;
        cell[at(x, y, z)] = i;
        n++;
        mx += x;
        mz += z;
      }
  if (!n) return;
  // its foot: what is left of it (sound), and its extent
  let foot = 0, fx0 = Infinity, fx1 = -Infinity, fz0 = Infinity, fz1 = -Infinity;
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++) {
      const i = cell[at(x, y0, z)];
      if (i < 0) continue;
      foot += 1 - Math.min(1, w.crack[i] ?? 0);
      fx0 = Math.min(fx0, x);
      fx1 = Math.max(fx1, x);
      fz0 = Math.min(fz0, z);
      fz1 = Math.max(fz1, z);
    }
  T.foot0 ??= foot;
  mx /= n;
  mz /= n;
  const tips = foot > 0 && (mx < fx0 - 0.5 || mx > fx1 + 0.5 || mz < fz0 - 0.5 || mz > fz1 + 0.5);
  const fall = new Uint8Array(N);
  let why = null;
  if (foot < FOOT_MIN * T.foot0 || tips) {
    // it cannot stand: the whole of it comes down
    why = tips ? 'it tips over' : 'its foot shot away';
    for (let k = 0; k < N; k++) if (cell[k] >= 0) fall[k] = 1;
  } else {
    // each voxel's way down to the foot (0–1 search: up free, sideways and down a voxel each)
    const INF = 0xffff;
    const cost = new Uint16Array(N).fill(INF);
    const dq = new Int32Array(2 * N + 2);
    let head = N, tail = N; // (a deque in one array: front pushes go below N)
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const k = at(x, y0, z);
        if (cell[k] < 0) continue;
        cost[k] = 0;
        dq[tail++] = k;
      }
    while (head < tail) {
      const k = dq[head++];
      const c = cost[k];
      const x = k % X, y = Math.floor(k / X) % Y, z = Math.floor(k / (X * Y));
      const nb = [[x, y + 1, z, 0], [x, y - 1, z, 1], [x + 1, y, z, 1], [x - 1, y, z, 1], [x, y, z + 1, 1], [x, y, z - 1, 1]];
      for (const [a, b, d, s] of nb) {
        if (a < 0 || b < 0 || d < 0 || a >= X || b >= Y || d >= Z) continue;
        const j = a + X * (b + Y * d);
        if (cell[j] < 0 || cost[j] <= c + s) continue;
        cost[j] = c + s;
        if (s) dq[tail++] = j;
        else dq[--head] = j;
      }
    }
    const reach = SPAN / h;
    for (let k = 0; k < N; k++) if (cell[k] >= 0 && cost[k] > reach) fall[k] = 1;
  }
  let fell = 0, thrown = 0;
  // (coming down whole it topples: the voxels over its foot go over, outwards from its middle and
  // towards where the foot was lost, the higher the further, rubble where they land; at most
  // TOPPLE of them, the rest drop where they are)
  const lx = (fx0 + fx1) / 2, lz = (fz0 + fz1) / 2;
  const bx = (x0 + x1) / 2, bz = (z0 + z1) / 2;
  const lean = [bx - lx, bz - lz];
  for (let k = 0; k < N; k++) {
    if (!fall[k]) continue;
    const i = cell[k];
    if (w.flags[i] & F_ANCHOR) continue;
    fell++;
    const x = x0 + (k % X), y = y0 + (Math.floor(k / X) % Y), z = z0 + Math.floor(k / (X * Y));
    if (why && y > y0 && thrown < TOPPLE) {
      const ox = x - bx + lean[0] * 2, oz = z - bz + lean[1] * 2;
      const l = Math.hypot(ox, oz) || 1;
      const s = (0.8 + 1.1 * (y - y0) * h) * (0.7 + 0.6 * sim.rand());
      if (w.crack) w.crack[i] = Math.max(w.crack[i], 0.6);
      launchVoxel(w, i, [(ox / l) * s + (sim.rand() - 0.5) * 0.6, 0.3 + sim.rand() * 0.5, (oz / l) * s + (sim.rand() - 0.5) * 0.6]);
      thrown++;
      continue;
    }
    w.flags[i] |= F_FALLING;
  }
  if (fell) {
    w.structureDirty = true;
    w.events?.push({ type: 'collapse', pos: w.center(Math.round((x0 + x1) / 2), y0, Math.round((z0 + z1) / 2)), time: w.time ?? 0, name: `${fell} voxels of it come down${why ? ` (${why})` : ''}`, whole: !!why });
  }
}

/**
 * What is in tank c's line of fire to p (a car, a man, you; a vehicle's voxels), or null: clear.
 * (Its fire control holds fire till it is: sim/launchers.js.)
 */
export function lineClear(sim, c, p) {
  const w = sim.world;
  const ctx = ctxOf(sim);
  const from = [c.x, c.y + (c.spec?.turretH ?? 2.18), c.z];
  const v = [p[0] - from[0], p[1] - from[1], p[2] - from[2]];
  const L = len(v);
  if (L < 6) return null;
  const d = v.map((x) => x / L);
  const hit = hitOnWay(ctx, { owner: c, kind: 'he' }, along(from, d, 4), d, L - 4.5);
  if (hit && (hit.kind === 'car' || hit.kind === 'man' || hit.kind === 'player' || hit.kind === 'heli' || hit.kind === 'boat')) return hit;
  if (hit?.kind === 'wall' && carOwner(w, w.owner[hit.wall.i])) return hit;
  // (and beyond it, where a round that goes through or over it flies on: a vehicle there)
  for (const o of w.cars ?? []) {
    if (o === c) continue;
    const r = carRayHit(o, along(from, d, 4), d, 400);
    if (r) return { kind: 'car', car: o, t: r.t, p: r.p };
  }
  return null;
}
