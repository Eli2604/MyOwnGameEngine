import { rayVoxels } from './raycast.js';
import { tntOf, blastAt, blastRadius, BLAST_HOOK } from './blastLaw.js';
import { raySolid } from './wounds.js';
import { blastVoxels, blastWater } from './explosions.js';
import { emitSound, LOUDNESS } from '../ai/perception.js';
import { throwFragments } from './fragments.js';
import { blastSever } from './bodyHarm.js';
import { bangAt, dustCloud } from './senses.js';
import { markDamaged } from './collapse.js';
import { boatBlast } from './boats.js';
import { blastVehicles } from '../physics/vehicleCore.js';
import { shakeBlast } from './shake.js';
import { battleCtx, battleConsumers, carBlast, boatSeatsBlast } from './ordnance.js';
import { VEHICLE_WEAPONS } from '../models/vehicleZones.js';
import { blastLines } from './lines.js';
import { blastDustLayer } from './dustLayer.js';

/**
 * One blast (PLAN3 EF): every charge in the engine, a grenade, a shell, a rocket, C4, a mine, a gas
 * cylinder, a car's fuel tank, the tank's HE, a meteor, a spell, the volcano, lightning, goes off
 * through blast(): one law of overpressure and impulse with distance, one list of what it does.
 *
 * The law (blastAt): Kingery–Bulmash's for a hemispherical surface burst of TNT, in Swisdak's
 * polynomial fits (1994: ln y = Σ c_k (ln Z)^k by ranges of Z), in Hopkinson–Cranz scaled distance
 * Z = r / W^⅓ (W kg of TNT, 4.6 MJ a kg): the side-on overpressure (1.36 MPa at Z = 1, ~116 kPa at
 * 3, ~15 kPa at 10), its impulse, and from them (Rankine–Hugoniot, γ = 1.4) the dynamic pressure q,
 * the wind behind the front, the reflected pressure on a wall face-on (C_r = 2 + 6 ΔP / (ΔP + 7 P₀):
 * 2 for a weak shock, up to 8), and the load on a body in the way (the side-on impulse and its drag,
 * C_d·q: what pushes a man, tears a limb). Off the ground (more than ~2 W^⅓ up) it is a free-air
 * burst: half the charge's worth. Near a wall, a ceiling, in a corner, the charge's reflections add
 * to it (blastReflect: its image charges, up to ×4 in a closed room); behind a wall a target is in
 * its shadow (blastShadow: the walls crossed on the way, the wave bending round them: a quarter
 * behind a thin wall, less behind a thick one).
 *
 * What it does (blast): the voxels round it broken, thrown and cracked, the trees, the gas pipes,
 * the crater, the fireball and its scorch (sim/explosions.js blastVoxels), under water the dome and
 * the plume instead (sim/shake.js); a cased charge's fragments and everyone's push, wounds, throw
 * (sim/fragments.js throwFragments, sim/bodyHarm.js blastThrow), the limbs torn off (blastSever),
 * the ears (sim/senses.js bangAt), the dust (dustCloud), the walls' load (sim/collapse.js), the AIs
 * told, the boats holed and their men hit, a frigate's rigging, the rigid bodies, the vehicles
 * pushed (physics/vehicleCore.js blastVehicles) and their parts damaged (sim/ordnance.js carBlast,
 * the one), the helicopters off the grid, the ground's and the air's waves (sim/shake.js), the
 * event, the sound. Off the voxel grid (out over the sea, a bare test world) the same without voxels.
 *
 *   TNT_J, tntOf(E)                  J a kg of TNT; the kg of E J
 *   blastAt(W, r, o?)                { Z, dP, I, q, wind, dPr, Ir, Ib } (Pa, Pa·s, m/s) at r m of W kg
 *   blastRadius(E, h?)               the radius (m) the voxel effects reach (0.4 ∛(E / kJ))
 *   blastReflect(w, p, W)            the charge's worth (kg) with its reflections off what is round it
 *   blastShadow(w, p, q)             0..1: how much of the wave reaches q from p (walls between)
 *   blastLoad(w, b, q, o?)           the blast b's { dP, I, Ib, wind, shadow, d } at q
 *   blast(sim, p, E, o?)             the blast: o { name, owner, voxels (false: the caller breaks its
 *                                    own, a gas cylinder's shell), flash, water, cased (false: no
 *                                    fragments), skipCar, ctx (sim/ordnance.js battleCtx) } → its record
 */
BLAST_HOOK.blast = (sim, p, E, o) => blast(sim, p, E, o);
export { TNT_J, P0, tntOf, kbPressure, kbImpulse, shockWind, dynamicPressure, reflectK, blastAt, blastRadius, blastReach } from './blastLaw.js';

const REFLECT_DIRS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];
/**
 * The charge's worth (kg of TNT) at p with what is round it: each wall or ceiling within ~W^⅓ m
 * (the ground is in the law already) adds its image charge, the nearer the more (a charge against
 * a wall is a double charge that side), at most ×4 (a closed room).
 */
export function blastReflect(w, p, W) {
  if (!w?.mat || !w.size) return W;
  const Rr = Math.max(2 * w.h, 0.9 * Math.cbrt(W));
  let k = 0;
  for (const d of REFLECT_DIRS) {
    const s = raySolid(w, p, d, Rr);
    if (s && s.t > 0) k += 1 - s.t / Rr;
    else if (s) k += 1;
  }
  return W * (1 + Math.min(3, k));
}

/**
 * How much of a blast at p reaches q (0..1): the walls between (sim/raycast.js rayVoxels: the solid
 * crossed; glass does not shield, it breaks): a thin wall leaves a quarter (the wave bends round and
 * over it), each half metre more of it about a third of that again; at least 2 %.
 */
export function blastShadow(w, p, q) {
  if (!w?.mat || !w.size) return 1;
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  if (L < 0.5) return 1;
  const r = rayVoxels(w, p, d, L - 0.3, { glass: false, through: 3, skipFirst: true });
  if (!r.hit) return 1;
  return Math.max(0.02, 0.25 * Math.exp(-Math.max(0, r.thickness - w.h) / 0.45));
}

/**
 * The blast record b's load at q: { d, dP, I, Ib, wind, shadow } (b from blast(), or { p, W, free }).
 * o: { shadow (false: in the open), cache (a Map: the shadows by half metre, a man's limbs one ray) }.
 */
export function blastLoad(w, b, q, o = {}) {
  const d = Math.hypot(q[0] - b.p[0], q[1] - b.p[1], q[2] - b.p[2]);
  const A = blastAt(b.Weff ?? b.W, d, { free: b.free });
  let s = 1;
  if (o.shadow !== false) {
    const key = o.cache ? Math.floor(q[0] * 2) + ',' + Math.floor(q[1] * 2) + ',' + Math.floor(q[2] * 2) : null;
    s = key && o.cache.has(key) ? o.cache.get(key) : blastShadow(w, b.p, q);
    if (key) o.cache.set(key, s);
  }
  return { d, dP: A.dP * s, I: A.I * s, Ib: A.Ib * s, wind: A.wind * s, shadow: s };
}

/** Is p above the ground by more than ~2 W^⅓ (a free-air burst)? */
function freeAir(w, p, W) {
  if (!w?.colTop || !w.size) return false;
  const h = w.h;
  const x = Math.floor(p[0] / h), z = Math.floor(p[2] / h);
  if (x < 0 || z < 0 || x >= w.nx || z >= w.nz) return false;
  const top = w.colTop[x + w.nx * z];
  const g = top >= 0 ? (top + 1) * h : 0;
  return p[1] - g > 2 * Math.cbrt(W) + h;
}

const inGrid = (w, p, R) => !!w.size && p[0] > -R && p[2] > -R && p[1] > -R && p[0] < w.size[0] + R && p[2] < w.size[2] + R && p[1] < w.size[1] + R;

/**
 * The blast of E J at p: see the module's note. o: { name, owner, voxels, flash, water, cased,
 * skipCar, ctx }. Returns its record { p, E, W, Weff, free, R, under, name }.
 */
export function blast(sim, p, E, o = {}) {
  const w = sim.world ?? sim;
  if (!sim.world) sim = { world: w };
  const name = o.name ?? 'grenade';
  const W = tntOf(E);
  const grid = !!(w.mat && sim.ignite && inGrid(w, p, Math.max(1.5, blastRadius(E))));
  const T0 = typeof performance !== 'undefined' ? performance.now() : 0;
  // in the water: no fireball, no flash, nothing lit or scorched, no fragments (the water takes them)
  const under = grid && o.flash !== false && blastWater(w, p);
  const b = { p: p.slice(), E, W, Weff: grid ? blastReflect(w, p, W) : W, free: freeAir(w, p, W), R: blastRadius(E, grid ? w.h : 0), under, name, owner: o.owner ?? null };
  (w.blastLog ??= []).push(b);
  if (w.blastLog.length > 8) w.blastLog.shift();
  const flash = o.flash !== false && !under;
  const loud = name === 'grenade' ? LOUDNESS.grenade : LOUDNESS.explosion;
  const R = Math.max(1.5, b.R);
  const ctx = o.ctx ?? battleCtx(w, sim.ignite ? sim : null);
  if (grid) {
    // the voxels: broken, thrown, cracked; the trees, the gas pipes, the fireball, the scorch, the event,
    // the sound (voxels: false: the caller breaks its own and tells of it: a gas cylinder's shell)
    if (o.voxels !== false) {
      blastVoxels(sim, p, E, { ...o, name, flash, under });
      emitSound(w, { pos: p, loudness_dB: loud, kind: 'explosion' });
    }
    // the men: a cased charge's fragments and everyone's push, wounds, throw; the limbs; the ears; the dust
    if (!under) {
      const lo = { cache: new Map() };
      const load = (q) => blastLoad(w, b, q, lo);
      throwFragments(sim, p, E, { name: o.cased === false ? 'charge' : name, owner: o.owner, load });
      blastSever(sim, p, E, { rand: () => sim.rand(), load });
      bangAt(sim, p, loud);
      dustCloud(w, p, E);
    }
    // what it broke and cracked carries its load on what is left (sim/collapse.js)
    markDamaged(w, p, Math.max(0.18 * Math.cbrt(E / 1000) * 1.5, 2 * w.h));
    sim.ai?.blast?.(p, b.R);
    sim.dragonAI?.blast?.(p, b.R);
    sim.phoenixAI?.blast?.(p, b.R);
    sim.heliAI?.blast?.(p, b.R);
    if (w.floats?.length) boatBlast(sim, p, b.R * 1.5); // (fragments hole the boats: sim/boats.js)
    if (w.frigates?.length) sim.shipBlast?.(p, b.R, E, name); // (a frigate under way: src/vehicles/water/frigateWorld.js shipBlast)
    sim.rigid?.explosion?.(p, E, b.R * 1.5); // rigid bodies (physics/simPhysics.js): debris, loose things, ragdolls
  } else {
    w.events?.push({ type: 'explosion', pos: p.slice(), time: w.time ?? 0, energy: E, radius: R, name });
    // the helicopters, the boats, the men, you (sim/ordnance.js: the same effects without the voxels)
    battleConsumers(ctx, p, E, R, o);
  }
  blastVehicles(w, p, E, (grid ? b.R : R) * 1.5); // the vehicles' bodies pushed (physics/vehicleCore.js)
  if (w.lines?.length) blastLines(w, p, E, grid ? b.R : R); // ropes, chains, cloth: pushed, frayed, shredded (sim/lines.js)
  if (w.dustLayer) blastDustLayer(w, p, E); // the dust settled on things blown off (sim/dustLayer.js)
  // the boats' men in it, and the cars' parts (the one carBlast: sim/ordnance.js)
  boatSeatsBlast(ctx, p, R);
  if (w.cars?.length) carBlast(ctx, p, R * 1.2, VEHICLE_WEAPONS.rocket * Math.min(1, E / 2.5e5), { skip: o.skipCar, owner: o.owner });
  // its waves through the ground and the air; in the water its dome, plume, rings, the fish stunned (sim/shake.js)
  shakeBlast(sim, p, E, { water: o.water || under });
  if (T0) w.blastMs = (w.blastMs ?? 0) + performance.now() - T0;
  return b;
}
