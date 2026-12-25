import { DECK_Y } from './frigateLayout.js';
import { tuned } from '../../rig/rigTuning.js';
import { startFire as vehicleFire, stepFires } from '../core/fire.js';
import './damage.js'; // (her damage's kind registered: her record as a ship's, src/vehicles/core/damage.js damageKind)

/**
 * A ship's fires: any vehicle's fire aboard (src/vehicles/core/fire.js, FEAT-245: started on her
 * decks, spreading, fought by her men, burning her hull), with her own: the guns' burning wads, her
 * rigging and her magazine.
 *
 * A gun's wad set burning (src/vehicles/ship/frigateWorld.js, as each gun goes off): now and then
 * (SHIPFIRE.chance a shot) a burning wad blown back aboard, or its sparks in the loose powder by the
 * gun, starts a fire on her deck by it; fired close aboard another ship (within SHIPFIRE.close m,
 * the way the gun points), a burning wad may lodge in his side (SHIPFIRE.closeChance).
 *
 *  - at her berth her voxels are her decks: the fire simulation's own (sim.ignite at the place, the
 *    planking catching, spreading, put out as any fire is);
 *  - at sea (no voxels aboard, src/vehicles/ship/frigateWorld.js getUnderWay): a fire of hers (F.fires: its
 *    place in her frame and its size, m across), growing with the wind over her deck, fought by a
 *    party of her men (the nearest able ones not at a gun, with buckets and wet swabs: each puts out
 *    SHIPFIRE.douse m a second), burning her (her hull's soundness, a little a second as it grows);
 *    left to grow past SHIPFIRE.rig it is in her rigging (a sail burning, src/vehicles/ship/damage.js torn)
 *    and past SHIPFIRE.magazine with nobody at it, near her magazine, she blows up (F.exploded).
 *    Drawn by render/frigateSail.js (flames and smoke where it is).
 *
 *   wadFire(sim, F, e)        a gun fired (e: her 'muzzle' fx event): perhaps a fire, aboard her or him
 *   startFire(sim, F, q)      a fire at q (her frame): the voxels' at her berth, else F.fires
 *   stepShipFire(sim, F, dt)  her fires at sea and her men fighting them
 */
// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'fire.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const SHIPFIRE = tuned('frigate#frigate', {}, { group: 'fire' });

function rnd(F) {
  let s = (F._fs ??= 424242 + Math.floor((F.pr?.params?.seed ?? 1) * 6007)) >>> 0;
  s = (s + 0x6d2b79f5) >>> 0;
  F._fs = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A gun has fired (her fx event: p, dir world, gun): its wad perhaps starts a fire, on her deck or in his side close aboard. */
export function wadFire(sim, F, e, o = {}) {
  const w = sim.world;
  const chance = o.chance ?? SHIPFIRE.chance;
  // close aboard another ship, the way the gun points: his side
  for (const G of w.frigates ?? []) {
    if (G === F || G.wreck) continue;
    const c = G.ship.toWorld([0, 0, 0]);
    const dx = c[0] - e.p[0], dz = c[2] - e.p[2];
    const d = Math.hypot(dx, dz);
    if (d > SHIPFIRE.close + 25) continue;
    const along = (dx * e.dir[0] + dz * e.dir[2]) / (d || 1);
    if (along < 0.7) continue;
    if (rnd(F) < (o.closeChance ?? SHIPFIRE.closeChance)) {
      const q = G.ship.toShip(e.p);
      const sg = q[2] >= 0 ? 1 : -1;
      return startFire(sim, G, [Math.max(-18, Math.min(18, q[0])), DECK_Y.upper + 0.4, sg * 4.6], 'a burning wad lodged in her side');
    }
  }
  if (rnd(F) >= chance) return null;
  // on her own deck, inboard of the gun (its wad blown back, sparks in the spilt powder)
  const q = F.ship.toShip(e.p);
  const sg = q[2] >= 0 ? 1 : -1;
  const y = q[1] < DECK_Y.upper ? DECK_Y.gun + 0.2 : DECK_Y.upper + 0.2;
  return startFire(sim, F, [q[0], y, sg * 3.2], 'a burning wad aboard');
}

/** A fire at q (her frame): at her berth her voxels catch (the fire simulation's); at sea, one of hers. */
export function startFire(sim, F, q, why = 'fire') {
  return vehicleFire(sim, F, q, why, SHIPFIRE, SHIP);
}

/** Her fires at sea: growing, fought, burning her; out, or in her rigging, or her magazine. */
export function stepShipFire(sim, F, dt) {
  return stepFires(sim, F, dt, SHIPFIRE, SHIP);
}

/** What a fire of hers reaches as it grows: her rigging, her magazine. */
function grown(sim, F, f, D) {
  const w = sim.world;
  if (f.size > SHIPFIRE.rig && !f.inRig) {
    // (up her shrouds into the rig: the sail over it burning)
    f.inRig = true;
    let best = null, bd = 12;
    for (const q of Object.values(F.ship.sails)) {
      if (q.lost) continue;
      const mx = { fore: 15.5, main: 1, mizzen: -14 }[q.def.mast] ?? 0;
      const dd = Math.abs(mx - f.q[0]);
      if (dd < bd) (bd = dd), (best = q);
    }
    if (best) best.torn = Math.min(0.9, (best.torn ?? 0) + 0.5);
    w.events?.push({ type: 'frigate', time: w.time ?? 0, name: 'the fire is in her rigging' });
  }
  // (her magazine: only with powder in it, as hard as the powder in it, ~3 MJ/kg: F.load, src/vehicles/ship/parts.js)
  const powder = F.load?.powder;
  if (f.size > SHIPFIRE.magazine && f.t > SHIPFIRE.magazineT && !f.party.length && !F.exploded && !(powder != null && powder < SHIPFIRE.powderMin)) {
    F.exploded = { t: w.time ?? 0, at: f.q.slice() };
    D.hull = 0;
    D.sunk = true;
    D.sinkT = 0;
    D.water = Math.max(D.water, 520);
    const p = F.ship.toWorld([0, 0, 0]);
    const energy = powder != null ? powder * 3e6 : 4e9;
    if (F.load) F.load.powder = 0;
    w.events?.push({ type: 'explosion', time: w.time ?? 0, pos: p, energy, name: 'the fire reaches her magazine: she blows up' });
  }
}

const SHIP = { event: 'frigate', grown };
