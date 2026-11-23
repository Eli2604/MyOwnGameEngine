import { hostile, sideOf } from '../ai/sides.js';
import { emitSound } from '../ai/perception.js';
import { waterAtFeet } from './wading.js';

/**
 * Dogs (PLAN3 U): a working dog (a shepherd's build) with its handler, its senses and its skills.
 *
 *  - Its senses: smell first: every person leaves scent (w.scent: a breadcrumb every ~0.6 m, fading
 *    over half an hour), and gives off scent in the air that the wind carries: downwind of a man a
 *    dog smells him from tens of metres, upwind only close (its tracking skill scales it); hearing
 *    better than a man's; sight poorer (~25 m, and it picks up movement).
 *  - Its gaits by speed: walk, trot, gallop (gaitOf); and its acts: sit, lie, sniff (nose down along
 *    a line), bark, bite and hold, shake, pant (render/dogs.js draws them).
 *  - Its skills (0..1 each): tracking (follows a man's scent trail to him, out of sight: over grass
 *    and stone alike), hunting (chases what it is set on, brings it down and holds it till called
 *    off), guarding (barks at what it hears or smells: the alarm), search (sweeps an area; finding
 *    someone it sits and barks: indicates).
 *  - Its orders (commandDog: heel, range, guard, search, track, hunt, hold, out): from its handler;
 *    in a squad (dog.unit: models/dog.js) its squad's state gives them: a lost man to track, a place
 *    being searched, a contact to go for; what it finds goes back to the squad (an investigation, the
 *    threat moved). With nothing going on it is back at heel, or (`range`: a patrol dog, its
 *    `patrol` order) ranging ahead of the file: quartering the ground a few metres in front of the
 *    point man, nose down, never further than RANGE_LEASH from its handler; it sits by its handler
 *    when the file stops.
 *  - Its handler (dog.handlerIndex: models/dog.js): which of its squad's men holds the lead (0 the
 *    first of them, the point man of their file; the next one if he is down).
 * w.dogs: [{ p, yaw, mode, state, skills, side, unit, speed, gait, anim, … }].
 */
export const GAITS = { walk: 1.4, trot: 3.6, gallop: 9 };
export const gaitOf = (v) => (v < 0.15 ? 'stand' : v < 2.2 ? 'walk' : v < 5.5 ? 'trot' : 'gallop');
const SCENT_EVERY = 0.6, SCENT_LIFE = 1800, NOSE = 2.2;
/** Ranging ahead of a file: how far in front of the point man (m), how wide it quarters, its leash from its handler. */
export const RANGE_AHEAD = 5, RANGE_SWEEP = 3, RANGE_LEASH = 15;
const BITE_DPS = 9;
/** The deepest water a dog casting round (search, a lost scent) goes into (m): a stream's edge, not a river. */
const WADE = 0.3;

/** Every step: the scent people leave; each dog's senses, orders, moves and acts. */
export function stepDogs(sim, dt) {
  const w = sim.world;
  if (!w.dogs?.length) return;
  layScent(sim);
  for (const d of w.dogs) {
    if (d.dead) continue;
    d.t = (d.t ?? 0) + dt;
    squadOrders(sim, d);
    think(sim, d, dt);
  }
}

/** The people who leave scent: the soldiers and guards, and you. */
function people(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar) out.push(e);
  const pl = sim.ai?.player;
  if (pl) out.push(pl.ref ?? Object.assign(pl, { isPlayer: true }));
  return out;
}

function layScent(sim) {
  const w = sim.world;
  const S = (w.scent ??= new Map());
  const now = w.time ?? 0;
  for (const m of people(sim)) {
    const key = m.isPlayer ? 'player' : m;
    let L = S.get(key);
    if (!L) S.set(key, (L = []));
    const last = L[L.length - 1];
    if (!last || Math.hypot(m.p[0] - last.p[0], m.p[2] - last.p[2]) >= SCENT_EVERY) L.push({ p: [m.p[0], m.p[1], m.p[2]], t: now });
    while (L.length && now - L[0].t > SCENT_LIFE) L.shift();
  }
}

/** How far a dog smells a man from, by where the wind blows (downwind: far) and its skill. */
export function smellRange(d, man, wind = [0, 0]) {
  const dx = d.p[0] - man.p[0], dz = d.p[2] - man.p[2];
  const L = Math.hypot(dx, dz) || 1;
  const U = Math.hypot(wind[0], wind[1]);
  // (the wind from him to the dog: cos of the angle between it and the line to the dog)
  const down = U > 0.3 ? (wind[0] * dx + wind[1] * dz) / (U * L) : 0;
  const k = 0.5 + 0.5 * (d.skills?.tracking ?? 0.5);
  return k * (down > 0 ? 10 + 45 * down * Math.min(1, U / 3) : 8 + 4 * down);
}
const windOf = (sim) => {
  const W = sim.weather ?? {};
  const u = W.windSpeed ?? 0, a = ((W.windDir ?? 0) * Math.PI) / 180;
  return [u * Math.cos(a), u * Math.sin(a)];
};

/** Who it is after (hostile to it): what it senses of them { man, d, how } (the nearest). */
function sense(sim, d) {
  const w = sim.world;
  const wind = windOf(sim);
  let best = null;
  for (const m of people(sim)) {
    if (m === d.handler || !hostile(d.side ?? 'red', sideOf(m))) continue;
    const dist = Math.hypot(m.p[0] - d.p[0], m.p[2] - d.p[2]);
    let how = null;
    if (dist < smellRange(d, m, wind)) how = 'smell';
    else if (dist < 25 && sim.ai?.sees?.([d.p[0], d.p[1] + 0.6, d.p[2]], [m.p[0], m.p[1] + 1.2, m.p[2]], 25)) how = 'sight';
    if (how && (!best || dist < best.d)) best = { man: m, d: dist, how };
  }
  // what it hears: hostile noises within 1.5 × their reach
  if (!best)
    for (const n of w.noises ?? []) {
      if ((w.time ?? 0) - n.time > 1 || !n.source || typeof n.source !== 'object' || n.source === d) continue;
      if (!hostile(d.side ?? 'red', sideOf(n.source))) continue;
      const dist = Math.hypot(n.p[0] - d.p[0], n.p[2] - d.p[2]);
      if (dist < (n.loud ?? 10) * 1.5) best = { man: n.source, d: dist, how: 'hearing', p: n.p };
    }
  return best;
}

/** An order: heel (to the handler's left), range (ahead of the file), guard (here: barks), search (round p), track (from p), hunt (man), hold, out (let go). */
export function commandDog(d, cmd, arg = null) {
  if (d.cmd === cmd && d.arg === arg) return;
  d.cmd = cmd;
  d.arg = arg;
  d.mode = cmd === 'out' ? (d.patrol === 'range' ? 'range' : 'heel') : cmd;
  d.state = null;
  d.goal = null;
  d.found = null;
  if (cmd === 'search') d.searchAt = Array.isArray(arg) ? arg.slice() : d.p.slice();
  if (cmd === 'track') d.trackFrom = Array.isArray(arg) ? arg.slice() : d.p.slice();
  if (cmd === 'hunt') d.target = arg;
  if (cmd === 'out' || cmd === 'heel') d.target = null;
}

/** In a squad: its orders from the squad's state; what it finds back to the squad. */
function squadOrders(sim, d) {
  if (!d.unit) return;
  const w = sim.world;
  if (!d.handler || d.handler.dead) {
    const men = (w.enemies ?? []).filter((e) => e.unit === d.unit && e.squad !== 'UAV');
    d.handler = men.slice(d.handlerIndex ?? 0).find((e) => !e.dead) ?? men.find((e) => !e.dead) ?? null;
  }
  const S = sim.squadMap?.get(d.unit);
  if (!S) return;
  if (d.found && (w.time ?? 0) - d.found.t < 1 && !d.found.told) {
    d.found.told = true;
    if (S.contacted && S.threat) S.setThreat(d.found.p);
    else S.investigate(d.found.p, 'the dog has found someone');
  }
  if (d.cmd === 'hunt' && d.target && !d.target.dead) return;
  if (S.threat && S.lastSeen > -Infinity && S.time - S.lastSeen > 3) commandDog(d, 'track', S.threat);
  else if (S.threat && S.time - S.lastSeen <= 3 && (d.skills?.hunting ?? 0) > 0.3) {
    const t = sense(sim, d);
    if (t && t.d < 30) commandDog(d, 'hunt', t.man);
  } else if (S.inv && !d.found) commandDog(d, 'search', S.inv.p);
  else if (!S.threat && !S.inv && d.mode !== 'guard') commandDog(d, d.patrol === 'range' ? 'range' : 'heel');
}

/**
 * The point man of the file its handler walks in (the guard AI's: ai/enemies.js, the one he
 * follows, and the one that one follows...), or the handler himself.
 */
function pointOf(h) {
  let p = h;
  for (let k = 0; k < 12 && p.follow && !p.follow.dead; k++) p = p.follow;
  return p;
}

function think(sim, d, dt) {
  const w = sim.world;
  d.speed = 0;
  d.anim = 'stand';
  const t = sense(sim, d);
  const barking = () => {
    if ((w.time ?? 0) >= (d.barkT ?? -9)) {
      d.barkT = (w.time ?? 0) + 0.7;
      d.anim = 'bark';
      emitSound(w, { pos: [d.p[0], d.p[1] + 0.6, d.p[2]], loudness_dB: 88, kind: 'bark', source: d });
      (w.dogEvents ??= []).push({ kind: 'bark', p: d.p.slice(), time: w.time ?? 0 });
    } else d.anim = 'bark';
  };
  switch (d.mode ?? 'heel') {
    case 'guard': {
      if (t) {
        d.yaw = Math.atan2(t.man.p[0] - d.p[0], t.man.p[2] - d.p[2]);
        if ((d.skills?.guarding ?? 0.5) > 0) {
          barking();
          d.found = d.found?.man === t.man ? d.found : { man: t.man, p: t.man.p.slice(), t: w.time ?? 0 };
        }
      } else d.anim = 'sit';
      return;
    }
    case 'search': {
      if (t && t.how !== 'hearing') return indicate(sim, d, t, barking);
      const c = d.searchAt ?? d.p;
      if (!d.goal || Math.hypot(d.goal[0] - d.p[0], d.goal[2] - d.p[2]) < 1) d.goal = castGoal(sim, d, c, 3, 15);
      if (d.goal) move(sim, d, d.goal, GAITS.trot, dt);
      d.anim = 'sniff';
      return;
    }
    case 'track': {
      // close enough to smell him in the air, or see him: found
      if (t && t.how !== 'hearing' && t.d < 9) return (d.skills?.hunting ?? 0) > 0.5 && d.cmd !== 'search' ? huntStep(sim, d, t.man, dt, barking) : indicate(sim, d, t, barking);
      const next = scentAhead(sim, d);
      if (next) {
        move(sim, d, next, GAITS.trot * (0.6 + 0.5 * (d.skills?.tracking ?? 0.5)), dt);
        d.anim = 'sniff';
      } else {
        // the scent lost: cast round where it was last
        const c = d.trackFrom ?? d.p;
        if (!d.goal || Math.hypot(d.goal[0] - d.p[0], d.goal[2] - d.p[2]) < 1) d.goal = castGoal(sim, d, c, 4, 4);
        if (d.goal) move(sim, d, d.goal, GAITS.walk, dt);
        d.anim = 'sniff';
      }
      return;
    }
    case 'hunt': {
      const m = d.target && !d.target.dead ? d.target : t?.man;
      if (!m) {
        d.mode = 'track';
        d.trackFrom = d.p.slice();
        return;
      }
      return huntStep(sim, d, m, dt, barking);
    }
    case 'hold':
      d.anim = 'sit';
      return;
    case 'range': {
      // a patrol dog ranging ahead of the file: what it scents or sees, it goes to and indicates
      // (the squad told: squadOrders); the file stopped, it comes back and sits by its handler
      const h = d.handler;
      if (t && t.how !== 'hearing') return indicate(sim, d, t, barking);
      if (!h) {
        d.anim = 'sit';
        return;
      }
      const pt = pointOf(h);
      if (!h.moving && !pt.moving) {
        d.mode = 'heel';
        think(sim, d, dt);
        d.mode = 'range';
        return;
      }
      const py = pt.yaw ?? 0;
      const sw = Math.sin((d.t ?? 0) * 0.7) * RANGE_SWEEP;
      let want = [pt.p[0] + Math.sin(py) * RANGE_AHEAD + Math.cos(py) * sw, pt.p[1], pt.p[2] + Math.cos(py) * RANGE_AHEAD - Math.sin(py) * sw];
      const lh = Math.hypot(want[0] - h.p[0], want[2] - h.p[2]);
      if (lh > RANGE_LEASH) want = [h.p[0] + ((want[0] - h.p[0]) * RANGE_LEASH) / lh, want[1], h.p[2] + ((want[2] - h.p[2]) * RANGE_LEASH) / lh];
      const dd = Math.hypot(want[0] - d.p[0], want[2] - d.p[2]);
      if (dd > 0.6) move(sim, d, want, dd > 8 ? GAITS.trot : GAITS.walk * 1.4, dt);
      d.anim = dd > 8 ? d.anim : 'sniff';
      if (t && t.d < 15 && (d.skills?.guarding ?? 0) > 0.3) barking();
      return;
    }
    case 'heel':
    default: {
      const h = d.handler;
      if (!h) {
        d.anim = t && (d.skills?.guarding ?? 0) > 0.3 ? (barking(), 'bark') : 'sit';
        return;
      }
      // at the handler's left, a metre and a bit; sits when he stops
      const hy = h.yaw ?? 0;
      const want = [h.p[0] + Math.cos(hy) * 0.9 - Math.sin(hy) * 0.3, h.p[1], h.p[2] - Math.sin(hy) * 0.9 - Math.cos(hy) * 0.3];
      const dd = Math.hypot(want[0] - d.p[0], want[2] - d.p[2]);
      if (dd > 0.5) move(sim, d, want, dd > 6 ? GAITS.gallop : dd > 2 ? GAITS.trot : GAITS.walk, dt);
      else {
        d.yaw = hy;
        d.anim = h.moving ? 'stand' : 'sit';
      }
      if (t && t.d < 15 && (d.skills?.guarding ?? 0) > 0.3) barking();
    }
  }
}

/**
 * Where to cast round next (searching round c, or round where a scent was lost): a spot r0..r1 m
 * from c on dry ground, the way to it dry too (a river by the place searched is not swum over
 * and back: the patrol dog on its own bank). None found in a few tries: it noses round where it is
 * for a moment (null; tried again in a second).
 */
function castGoal(sim, d, c, r0, r1) {
  const now = sim.world.time ?? 0;
  if (now < (d.castT ?? -Infinity)) return null;
  for (let k = 0; k < 8; k++) {
    const a = Math.random() * Math.PI * 2, r = r0 + Math.random() * (r1 - r0);
    const g = [c[0] + Math.cos(a) * r, d.p[1], c[2] + Math.sin(a) * r];
    if (dryWay(sim, d.p, g)) return g;
  }
  d.castT = now + 1;
  return null;
}

/** The ground from p to g (every metre) above water a dog would have to swim (sim/wading.js: a river, the sea, a flood). */
function dryWay(sim, p, g) {
  const w = sim.world, ai = sim.ai;
  const L = Math.hypot(g[0] - p[0], g[2] - p[2]);
  const n = Math.max(1, Math.ceil(L));
  let y = p[1];
  for (let i = 1; i <= n; i++) {
    const x = p[0] + ((g[0] - p[0]) * i) / n, z = p[2] + ((g[2] - p[2]) * i) / n;
    const fy = ai?.floorAt ? ai.floorAt(x, z, y + 1.5) : y;
    if (fy == null) return false;
    const W = waterAtFeet(w, x, z, fy);
    if (W && W.depth > WADE) return false;
    y = fy;
  }
  return true;
}

/** Found him (search, track): it sits facing him and barks (indicates); what it found goes to its squad. */
function indicate(sim, d, t, barking) {
  const w = sim.world;
  const dist = t.d;
  if (dist > 3) {
    move(sim, d, t.man.p, GAITS.trot, 1 / 30);
    return;
  }
  d.yaw = Math.atan2(t.man.p[0] - d.p[0], t.man.p[2] - d.p[2]);
  d.anim = 'sit';
  barking();
  if (!d.found || d.found.man !== t.man) {
    d.found = { man: t.man, p: t.man.p.slice(), t: w.time ?? 0 };
    w.events.push({ type: 'dogFound', pos: t.man.p.slice(), time: w.time, name: d.name ?? 'the dog' });
  }
}

/** Run him down, bite and hold: he is hurt and held (slowed) till the handler calls it out. */
function huntStep(sim, d, m, dt, barking) {
  const w = sim.world;
  const dist = Math.hypot(m.p[0] - d.p[0], m.p[2] - d.p[2]);
  if (dist > 1.1) {
    move(sim, d, m.p, dist > 3 ? GAITS.gallop : GAITS.trot, dt);
    if (dist < 12 && Math.random() < dt * 2) barking();
    return;
  }
  d.anim = 'bite';
  d.yaw = Math.atan2(m.p[0] - d.p[0], m.p[2] - d.p[2]);
  d.biting = m;
  if (m.isPlayer) {
    if ((w.time ?? 0) >= (d.biteT ?? -9)) {
      d.biteT = (w.time ?? 0) + 0.8;
      (w.playerHits ??= []).push({ zone: 'legs', time: w.time, from: d.p.slice(), weapon: 'bite' });
      w.playerBitten = (w.time ?? 0) + 1; // (held by the arm or the leg: walk/walk.js slows you; not w.playerHeld, a dragon's jaws)
    }
  } else {
    if (sim.ai?.damage) sim.ai.damage(m, BITE_DPS * dt);
    else m.health = (m.health ?? 100) - BITE_DPS * dt;
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, (w.time ?? 0) + 0.5);
    m.heldByDog = d;
  }
  if (!d.found || d.found.man !== m) d.found = { man: m, p: m.p.slice(), t: w.time ?? 0 };
}

/** The freshest scent a nose's reach ahead of it, of anyone it is after: the next step along the trail. */
function scentAhead(sim, d) {
  const w = sim.world;
  let best = null;
  for (const [key, L] of w.scent ?? []) {
    const who = key === 'player' ? sim.ai?.player : key;
    if (!who || who === d.handler || !hostile(d.side ?? 'red', key === 'player' ? 'blue' : sideOf(key))) continue;
    // the crumbs within its nose's reach; on to the freshest of them, a little past the one it is at
    for (let i = L.length - 1; i >= 0; i--) {
      const c = L[i];
      const dd = Math.hypot(c.p[0] - d.p[0], c.p[2] - d.p[2]);
      if (dd > NOSE) continue;
      if (!best || c.t > best.t) best = { ...c, i, L };
      break;
    }
  }
  if (!best) return null;
  // (the crumb after it: the way he went)
  const nx = best.L[Math.min(best.L.length - 1, best.i + 2)];
  return nx.p;
}

/** Towards goal at speed (round what is in the way, along a path when it has to). */
function move(sim, d, goal, speed, dt) {
  const dx = goal[0] - d.p[0], dz = goal[2] - d.p[2];
  const L = Math.hypot(dx, dz);
  if (L < 0.05) return;
  const s = Math.min(L, speed * dt);
  const nx = d.p[0] + (dx / L) * s, nz = d.p[2] + (dz / L) * s;
  const ai = sim.ai;
  const fy = ai?.floorAt ? ai.floorAt(nx, nz, d.p[1] + 0.6) : d.p[1];
  if (fy == null || fy - d.p[1] > 0.6 || (ai?.solidAt && ai.solidAt(nx, (fy ?? d.p[1]) + 0.45, nz))) {
    // in the way: along a path round it (planned now and then)
    if (ai?.path && (!d.route || (d.routeT ?? 0) < (sim.world.time ?? 0) - 2)) {
      d.route = ai.path(d.p, [goal[0], goal[1] ?? d.p[1], goal[2]], 1500) ?? null;
      d.routeT = sim.world.time ?? 0;
    }
    const nxt = d.route?.find((q) => Math.hypot(q[0] - d.p[0], q[2] - d.p[2]) > 0.4);
    if (nxt) {
      const ex = nxt[0] - d.p[0], ez = nxt[2] - d.p[2], E = Math.hypot(ex, ez) || 1;
      d.p = [d.p[0] + (ex / E) * Math.min(E, s), nxt[1], d.p[2] + (ez / E) * Math.min(E, s)];
      d.yaw = Math.atan2(ex, ez);
      d.speed = speed;
      d.anim = gaitOf(speed);
    }
    return;
  }
  d.p = [nx, fy ?? d.p[1], nz];
  d.yaw = Math.atan2(dx, dz);
  d.speed = s / Math.max(dt, 1e-6);
  d.anim = gaitOf(d.speed);
}
