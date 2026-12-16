import { damageOf } from './shipDamage.js';
import { DECK_Y } from './frigateLayout.js';

/**
 * A gun's wad set burning (src/ship/frigateWorld.js, as each gun goes off): now and then
 * (SHIPFIRE.chance a shot) a burning wad blown back aboard, or its sparks in the loose powder by the
 * gun, starts a fire on her deck by it; fired close aboard another ship (within SHIPFIRE.close m,
 * the way the gun points), a burning wad may lodge in his side (SHIPFIRE.closeChance).
 *
 *  - at her berth her voxels are her decks: the fire simulation's own (sim.ignite at the place, the
 *    planking catching, spreading, put out as any fire is);
 *  - at sea (no voxels aboard, src/ship/frigateWorld.js getUnderWay): a fire of hers (F.fires: its
 *    place in her frame and its size, m across), growing with the wind over her deck, fought by a
 *    party of her men (the nearest able ones not at a gun, with buckets and wet swabs: each puts out
 *    SHIPFIRE.douse m a second), burning her (her hull's soundness, a little a second as it grows);
 *    left to grow past SHIPFIRE.rig it is in her rigging (a sail burning, src/ship/shipDamage.js torn)
 *    and past SHIPFIRE.magazine with nobody at it, near her magazine, she blows up (F.exploded).
 *    Drawn by render/frigateSail.js (flames and smoke where it is).
 *
 *   wadFire(sim, F, e)        a gun fired (e: her 'muzzle' fx event): perhaps a fire, aboard her or him
 *   startFire(sim, F, q)      a fire at q (her frame): the voxels' at her berth, else F.fires
 *   stepShipFire(sim, F, dt)  her fires at sea and her men fighting them
 */
export const SHIPFIRE = {
  chance: 0.004, close: 45, closeChance: 0.05, start: 0.3,
  // its growth a second (a share of its size): a fire on a wet deck takes minutes to get away, the
  // wind over her deck fanning it up to windMax m/s (a gale does not make it explode in seconds)
  grow: 0.016, wind: 0.0022, windMax: 14,
  douse: 0.07, party: 4, reach: 2.2, burn: 0.0025, rig: 2.6,
  // her magazine: a fire this size, burning this long with nobody at it (it has to eat down to her powder)
  magazine: 4.5, magazineT: 75, powderMin: 200, // kg: less in her magazine, it burns, it does not blow her up
  max: 6, maxSize: 9,
};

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
  const w = sim.world;
  if (F.mode === 'berth' && sim.ignite && w.mat) {
    const p = F.ship.toWorld(q);
    const n = sim.ignite(p, 0.6, null, true);
    w.events?.push({ type: 'frigate', time: w.time ?? 0, pos: p, name: `${why}: fire aboard (${n} voxels alight)` });
    return n > 0 ? { voxels: n, p } : null;
  }
  const f = { q: q.slice(), size: SHIPFIRE.start, t: 0, why, party: [] };
  (F.fires ??= []).push(f);
  if (F.fires.length > SHIPFIRE.max) F.fires.shift();
  w.events?.push({ type: 'frigate', time: w.time ?? 0, pos: F.ship.toWorld(q), name: `${why}: fire aboard` });
  return f;
}

/** Her fires at sea: growing, fought, burning her; out, or in her rigging, or her magazine. */
export function stepShipFire(sim, F, dt) {
  const L = F.fires;
  if (!L?.length || F.wreck) return;
  const w = sim.world;
  const D = damageOf(F);
  const wind = F.ship.trueWind?.(4) ?? [0, 0, 0];
  const U = Math.hypot(wind[0], wind[2]);
  const men = F.crew?.men ?? [];
  for (const f of L.slice()) {
    f.t += dt;
    // her men to it: a party of the nearest able, not at a gun (their buckets come after a few seconds)
    f.party = f.party.filter((m) => !m.dead && !m.hurt && !m.board && !m.overboard && !m.inBoat);
    // (its order: the crew's fireParty, src/ship/crew.js CREW_ORDERS, ai/orders.js: how many, its
    // priority over the others and when it may take men off them; a crew without orders: as before)
    const P = F.crew?.orders?.fireParty;
    const want = P?.claim?.n ?? SHIPFIRE.party;
    if (f.party.length < want && (f.look = (f.look ?? 0) - dt) <= 0) {
      f.look = 1;
      const able = (m) => !m.dead && !m.hurt && !m.aloft && !m.board && !m.overboard && !m.inBoat && !m.fire;
      f.task ??= F.crew?.post ? F.crew.post('fireParty', { fire: f }) : { kind: 'fire', done: false, men: [] };
      f.task.t = f.t;
      let take;
      if (F.crew?.pick) {
        // (the free first; nobody idle, the sail trimmers called off to it after 3 s, then the guns' crews after 10: its preempt rules)
        take = F.crew.pick(f.task, { n: want - f.party.length, near: f.q, able, role: 'any' });
        F.crew.claim(f.task, take);
      } else {
        let free = men.filter((m) => able(m) && !m.task);
        if (!free.length && f.t > 3) free = men.filter((m) => able(m) && m.task?.kind !== 'beatToQuarters');
        if (!free.length && f.t > 10) free = men.filter((m) => able(m));
        free.sort((a, b) => dist(a.p, f.q) - dist(b.p, f.q));
        take = free.slice(0, want - f.party.length);
        for (const m of take) m.task = f.task;
      }
      for (const m of take) {
        m.fire = f;
        m.plan = [];
        m.cur = null;
        f.party.push(m);
      }
    }
    let douse = 0;
    for (const m of f.party) {
      const d = dist(m.p, f.q);
      const yaw = Math.atan2(f.q[0] - m.p[0], f.q[2] - m.p[2]);
      if (d > SHIPFIRE.reach) {
        const k = Math.min(1, (2.4 * dt) / d);
        m.p = [m.p[0] + (f.q[0] - m.p[0]) * k, f.q[1] - 0.2, m.p[2] + (f.q[2] - m.p[2]) * k];
        m.pose = { kind: 'walk', clip: 'run', speed: 2.4, yaw, standIn: { speed: 2.4 } };
      } else {
        // (as well as her fire party knows the work: ai/crewSkills.js shipPosts, 1 unrated)
        if (f.t > 4) douse += (P?.drives?.ratePerMan ?? SHIPFIRE.douse) * (F.crewK?.fire ?? 1);
        m.pose = { kind: 'work', clip: 'c_shipSwab', u: (f.t * 0.55 + (m.id ?? 0) * 0.3) % 1, yaw, standIn: { lean: 0.35 } };
      }
    }
    // it grows (the wind over her deck fans it), they put it out
    f.size = Math.min(SHIPFIRE.maxSize, Math.max(0, f.size + (SHIPFIRE.grow + SHIPFIRE.wind * Math.min(U, SHIPFIRE.windMax)) * f.size * dt - douse * dt));
    D.hull = Math.max(0, D.hull - SHIPFIRE.burn * f.size * dt);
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
    // (her magazine: only with powder in it, as hard as the powder in it, ~3 MJ/kg: F.load, src/ship/shipParts.js)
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
    if (f.size <= 0.02) {
      for (const m of f.party) m.fire = null;
      if (F.crew?.release && f.task.men) F.crew.release(f.task);
      for (const m of f.party) if (m.task === f.task) m.task = null;
      f.task.done = true;
      L.splice(L.indexOf(f), 1);
      w.events?.push({ type: 'frigate', time: w.time ?? 0, name: 'the fire aboard is put out' });
    }
  }
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
