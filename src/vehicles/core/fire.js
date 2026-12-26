import { damageOf } from './damage.js';

/**
 * Fire aboard a vehicle (FEAT-245: any vehicle's; was vehicles/ship/fire.js): started on her decks,
 * spreading, put out by her men.
 *
 *  - at a berth (V.mode 'berth') her voxels are her decks: the fire simulation's own (sim.ignite at
 *    the place, the planking catching, spreading, put out as any fire is);
 *  - under way (no voxels aboard): a fire of hers (V.fires: its place in her frame and its size, m
 *    across), growing with the wind over her deck, fought by a party of her men (the nearest able
 *    ones not at a gun, with buckets and wet swabs: each puts out T.douse m a second; her crew's
 *    fireParty order when she has one), burning her (her hull's soundness, src/vehicles/core/damage.js,
 *    a little a second as it grows); what it reaches as it grows is her kind's (o.grown: a ship's
 *    rigging and magazine, src/vehicles/ship/fire.js).
 *
 * T: her kind's fire numbers (start, max, maxSize, grow, wind, windMax, burn, party, reach, douse);
 * o: { event (her events' type), grown(sim, V, f, D) }. The vehicle's frame: V.ship (a ship's) or V.
 *
 *   startFire(sim, V, q, why, T, o)       a fire at q (her frame): the voxels' at her berth, else V.fires
 *   stepFires(sim, V, dt, T, o)           her fires under way and her men fighting them
 */
const hullOf = (V) => V.ship ?? V;

/** A fire at q (her frame): at her berth her voxels catch (the fire simulation's); under way, one of hers. */
export function startFire(sim, F, q, why, T, o = {}) {
  const w = sim.world;
  const s = hullOf(F);
  const type = o.event ?? 'vehicle';
  if (F.mode === 'berth' && sim.ignite && w.mat) {
    const p = s.toWorld(q);
    const n = sim.ignite(p, 0.6, null, true);
    w.events?.push({ type, time: w.time ?? 0, pos: p, name: `${why}: fire aboard (${n} voxels alight)` });
    return n > 0 ? { voxels: n, p } : null;
  }
  const f = { q: q.slice(), size: T.start, t: 0, why, party: [] };
  (F.fires ??= []).push(f);
  if (F.fires.length > T.max) F.fires.shift();
  w.events?.push({ type, time: w.time ?? 0, pos: s.toWorld(q), name: `${why}: fire aboard` });
  return f;
}

/** Her fires under way: growing, fought, burning her; out, or what it reaches as it grows (o.grown). */
export function stepFires(sim, F, dt, T, o = {}) {
  const L = F.fires;
  if (!L?.length || F.wreck) return;
  const w = sim.world;
  const D = damageOf(F);
  const wind = hullOf(F).trueWind?.(4) ?? [0, 0, 0];
  const U = Math.hypot(wind[0], wind[2]);
  const men = F.crew?.men ?? [];
  for (const f of L.slice()) {
    f.t += dt;
    // her men to it: a party of the nearest able, not at a gun (their buckets come after a few seconds)
    f.party = f.party.filter((m) => !m.dead && !m.hurt && !m.board && !m.overboard && !m.inBoat);
    // (its order: the crew's fireParty, src/ai/crews/crew.js CREW_ORDERS, ai/orders.js: how many, its
    // priority over the others and when it may take men off them; a crew without orders: as before)
    const P = F.crew?.orders?.fireParty;
    const want = P?.claim?.n ?? T.party;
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
      if (d > T.reach) {
        const k = Math.min(1, (2.4 * dt) / d);
        m.p = [m.p[0] + (f.q[0] - m.p[0]) * k, f.q[1] - 0.2, m.p[2] + (f.q[2] - m.p[2]) * k];
        m.pose = { kind: 'walk', clip: 'run', speed: 2.4, yaw, standIn: { speed: 2.4 } };
      } else {
        // (as well as her fire party knows the work: ai/crewSkills.js shipPosts, 1 unrated)
        if (f.t > 4) douse += (P?.drives?.ratePerMan ?? T.douse) * (F.crewK?.fire ?? 1);
        m.pose = { kind: 'work', clip: 'c_shipSwab', u: (f.t * 0.55 + (m.id ?? 0) * 0.3) % 1, yaw, standIn: { lean: 0.35 } };
      }
    }
    // it grows (the wind over her deck fans it), they put it out
    f.size = Math.min(T.maxSize, Math.max(0, f.size + (T.grow + T.wind * Math.min(U, T.windMax)) * f.size * dt - douse * dt));
    D.hull = Math.max(0, D.hull - T.burn * f.size * dt);
    // (what it reaches as it grows: her kind's)
    o.grown?.(sim, F, f, D);
    if (f.size <= 0.02) {
      for (const m of f.party) m.fire = null;
      if (F.crew?.release && f.task.men) F.crew.release(f.task);
      for (const m of f.party) if (m.task === f.task) m.task = null;
      f.task.done = true;
      L.splice(L.indexOf(f), 1);
      w.events?.push({ type: o.event ?? 'vehicle', time: w.time ?? 0, name: 'the fire aboard is put out' });
    }
  }
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
