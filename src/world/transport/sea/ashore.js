import { boardSeat, leaveSeat, seatWorld } from '../../../sim/boats.js';
import BLANK from '../../../files/rules/blankPerson.json' with { type: 'json' };
import { voiceOf } from '../../../audio/voice.js';
import { sit, stand } from '../../../sim/acts.js';
import { touchBar, leanOn } from '../../../sim/handContacts.js';
import { F_BURNING, F_SMOLDER } from '../../../sim/world.js';
import { newConversation, addLine } from '../../../story/dialogue.js';

/**
 * A voyage's crew ashore (src/world/transport/sea/voyages.js): what each man does at a stop, step by step, as a
 * person of the world he is in (world.enemies, a civilian: nobody's enemy). The guard AI leaves
 * him (actTask 'voyage'); he walks the world's voxels by its paths (ai/enemies.js path, move: the
 * floors, the steps, round what is hot), sits on its chairs (sim/acts.js sit), and:
 *
 *  - makes camp (a camp site: library/models/campSite.json; its woodpile in a ring of stones): one
 *    pitches the tent, one gathers wood (three armfuls from round about) and lights the fire (real
 *    fire: sim.ignite in its kindling; it burns as the logs do), one lays the bedrolls and, once it
 *    burns, cooks; they eat round it, sit and talk; at night they sleep in their bedrolls. Leaving,
 *    one douses the fire (sim.douse, again and again, until nothing in the pit burns or smoulders),
 *    one strikes the tent and rolls the bedrolls, and they go back to the boat;
 *  - or goes to the tavern (library/models/tavern.json: tables and chairs, a bar counter, its keeper
 *    and a few locals): the skipper stands at the bar with a drink and talks with the keeper, the
 *    others sit at a table and eat and drink; leaving they get up and walk back.
 *  Threats: heat or flames where he is (the hazard the guards' paths avoid) and he gets away from
 *  it; burning, he is hurt; a fight or a blast within earshot, the dragon close: the crew drops
 *  everything and runs for the boat, and it leaves (V.alarm).
 *
 * Off stage (the stop's place not the one running) the same as a clock (abstractAshore): the fire
 * lit a minute in, the meal, the stay; put back on stage at any moment (placeAshore) each man is
 * where his task has him, the fire burning or not as it should be.
 *
 * c.st (each crewman's): { task, ... } — 'land' (out of the boat onto the stage), 'walk' { to,
 * then, run }, 'work' { clip, dur, face, done, then }, 'sitFire' { k }, 'sleep' { k }, 'seat' /
 * 'dine' { seat }, 'bar' { k }, 'waitBoat', 'board', 'boarded'.
 */
// (a seaman's: the blank person's with his IFAK and water, FEAT-274 WP-REBASE stage 2: src/files/rules/blankPerson.json everyday)
export const CREW_KIT = { ...BLANK.everyday };
/**
 * The tavern's people dressed as villagers of the age ('period' outfit, operator/rig.js): the
 * keeper in shirt, waistcoat and a long apron; the locals a man in waistcoat and breeches under a
 * felt hat, a woman in a long skirt and a shawl with a linen cap, ...
 */
export const PERIOD = {
  keeper: { id: 'period', mix: 1, cloth: [0.86, 0.83, 0.76], waistcoat: [0.3, 0.2, 0.14], apron: [0.88, 0.86, 0.8], breeches: [0.32, 0.26, 0.2] },
  locals: [
    { id: 'period', mix: 1, cloth: [0.8, 0.76, 0.68], waistcoat: [0.22, 0.3, 0.24], breeches: [0.42, 0.34, 0.24], hat: 'felt' },
    { id: 'period', mix: 1, cloth: [0.85, 0.8, 0.72], dress: [0.36, 0.18, 0.16], shawl: [0.55, 0.45, 0.3], hat: 'cap' },
    { id: 'period', mix: 1, cloth: [0.7, 0.66, 0.6], waistcoat: [0.45, 0.12, 0.1], breeches: [0.2, 0.22, 0.3] },
    { id: 'period', mix: 1, cloth: [0.88, 0.86, 0.8], dress: [0.2, 0.26, 0.4], shawl: [0.75, 0.7, 0.6], hat: 'cap' },
  ],
};
export const ASHORE = { walk: 1.3, run: 2.8, ring: 1.75, wood: 2, pitch: 7, bed: 2.5, light: 3, cook: 22, eat: 18, douseEvery: 2.2, alarmDb: 95, dragon: 22, heat: 1.0 };

const LINES = {
  bar: ['Ale, and one for the lad.', 'Fair wind from the west today.', 'We came round the point this morning.', 'Any word of the dragon?', 'Your stew still the best on the coast?', 'Tide turns at dusk; we sail then.'],
  keeper: ['Coming up.', 'Dragon was over the church at dawn.', 'Two coppers a mug.', 'You lot again!', 'Stew is fresh today.', 'Mind the frigate men, they drink hard.'],
  fire: ['Pass the bread.', 'That fire wants another log.', 'Sleep early, we sail at first light.', 'Hear the gulls?', 'Smells like rain.'],
};
const pick = (L, n) => L[((n % L.length) + L.length) % L.length];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const faceYaw = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]);

/* ------------------------------------------------------------------ what is at a stop */

/** The camp site of a stop in this world (its id, else the nearest to where they land, within 45 m). */
export function campOf(w, svc, stop) {
  return spotOf(w, svc, stop, 'camp', stop.camp);
}
/** The tavern of a stop in this world. */
export function tavernOf(w, svc, stop) {
  return spotOf(w, svc, stop, 'tavern', stop.tavern);
}
function spotOf(w, svc, stop, kind, id) {
  const S = (w.voyageSpots ?? []).filter((s) => s.kind === kind);
  if (id) {
    const s = S.find((q) => q.id === id);
    if (s) return s;
  }
  const lp = [stop.land[0] - svc.origin[0], stop.land[2] - svc.origin[2]];
  let best = null, bd = 45;
  for (const s of S) {
    const d = Math.hypot(s.p[0] - lp[0], s.p[2] - lp[1]);
    if (d < bd) (bd = d), (best = s);
  }
  return best;
}

/**
 * Camp or tavern (the stop's own word for it, else): what is there; both: the tavern by day, a camp
 * in the evening and at night; a crew of soldiers camps; each second visit the other.
 */
export function planAshore(svc, V) {
  const at = V.route.stops[V.stop];
  if (at.ashore === 'camp' || at.ashore === 'tavern') return at.ashore;
  const w = svc.sim?.world;
  const here = w && svc.box && (at.place == null || at.place === svc.place);
  const hasCamp = at.camp != null || (here && !!campOf(w, svc, at));
  const hasTavern = at.tavern != null || (here && !!tavernOf(w, svc, at));
  if (!hasTavern) return 'camp';
  if (!hasCamp) return 'tavern';
  if (V.crew.some((c) => c.archetype === 'soldier')) return 'camp';
  const h = svc.tod ?? 12;
  const evening = h >= 18 || h < 6;
  return (evening ? 1 : 0) ^ (V.legs % 2 === 0 ? 0 : 1) ? 'camp' : 'tavern';
}

/* ------------------------------------------------------------------ on stage */

/** Each man of a voyage at a stop of the place that runs, one step. */
export function stepAshore(sim, svc, V, dt) {
  stepAshoreInner(sim, svc, V, dt);
  for (const c of V.crew) if (c.e) (c.e.atBar = c.st?.task === 'bar'), (c.e.handProp = handPropOf(c.e));
}
function stepAshoreInner(sim, svc, V, dt) {
  const w = sim.world;
  const at = V.route.stops[V.stop];
  const land = landLocal(sim, svc, at);
  if (V.plan === 'camp') ensureCamp(sim, svc, V, at);
  else if (V.plan === 'tavern') V.tav = tavernOf(w, svc, at);
  listen(sim, svc, V);
  const live = V.crew.filter((c) => c.e && !c.e.dead);
  live.forEach((c, j) => {
    const e = c.e;
    if (!e.act) e.actTask = 'voyage';
    react(sim, svc, V, c, dt, land);
    if (!c.st.task || c.st.task === 'idle') c.st = assign(sim, svc, V, c, j, live.length, land);
    // the muster: leave what they are at (once a visit; again if the alarm comes while they pack up)
    const key = `${V.legs}:${V.alarm ? 'alarm' : 'muster'}`;
    if ((V.phase === 'muster' || V.alarm) && c.leftFor !== key && !(V.alarm && c.leftFor === `${V.legs}:alarm`)) {
      c.leftFor = key;
      c.st = leave(sim, svc, V, c, j, land);
    }
    doTask(sim, svc, V, c, dt, land);
  });
  // the fire, looked after: lit with no fire left in the pit, out with none; doused till it is out
  if (V.camp) keepFire(sim, svc, V, dt);
}

/** Where they step ashore here (local [x, y, z]: on the stage, the pier, the beach). */
function landLocal(sim, svc, at) {
  const x = at.land[0] - svc.origin[0], z = at.land[2] - svc.origin[2];
  if (at.landLocal && at.landLocal.w === sim.world) return at.landLocal.p;
  const top = at.land[1] != null ? at.land[1] - svc.origin[1] : (sim.world.sea?.level ?? 0) + 2.5;
  const y = sim.ai.floorAt(x, z, top + 0.4) ?? top;
  at.landLocal = { w: sim.world, p: [x, y, z] };
  return at.landLocal.p;
}

/** The camp's state (V.camp: lasts while they are there, on stage or off) and its site in this world. */
function ensureCamp(sim, svc, V, at) {
  const site = campOf(sim.world, svc, at);
  if (!V.camp || V.camp.stop !== V.stop || V.camp.visit !== V.legs) V.camp = { stop: V.stop, visit: V.legs, wood: 0, pitched: false, beds: 0, lit: false, out: false, cooked: false, eaten: 0, douses: 0 };
  V.camp.site = site;
  if (site) {
    const W = sim.weather;
    site.wind = { speed: W?.windSpeed ?? 0, dir: ((W?.windDir ?? 0) * Math.PI) / 180 };
    site.state = V.camp; // (render/voyages.js draws the tent, the bedrolls, the pot by it)
    groundSite(sim, site);
  }
}

/**
 * A camp site's points on the ground as it is (its floor under each; once a world): the wood that
 * lies in the water or nowhere on the ground left out (gathered from the others), the bedrolls and
 * the tent where there is dry ground.
 */
function groundSite(sim, site) {
  if (site.grounded === sim.world) return;
  site.grounded = sim.world;
  const ai = sim.ai;
  const sea = sim.world.sea?.level ?? -Infinity;
  const on = (q) => {
    const y = ai.floorAt(q[0], q[2], (q[1] ?? 0) + 1.6);
    if (y == null || y < sea + 0.05 || Math.abs(y - site.fire[1]) > 2.5) return null;
    return [q[0], y, q[2], ...q.slice(3)];
  };
  const ok = (L) => L.map(on).filter(Boolean);
  const wood = ok(site.wood ?? []);
  site.wood = wood.length ? wood : [site.fire.slice()];
  const beds = ok(site.beds ?? []);
  if (beds.length) site.beds = beds;
  if (site.tent) site.tent = on(site.tent) ?? null;
}

/** What each man takes on when he is ashore (see the top). */
function assign(sim, svc, V, c, j, n, land) {
  if (V.plan === 'camp') {
    const C = V.camp;
    const s = C?.site;
    if (!s) return { task: 'waitBoat' };
    const role = n === 1 ? 'all' : n === 2 ? ['pitchBeds', 'woodCook'][j] : ['pitch', 'wood', 'beds'][j % 3];
    const q = [];
    if (role === 'pitch' || role === 'pitchBeds' || role === 'all') q.push('pitch');
    if (role === 'wood' || role === 'woodCook' || role === 'all') for (let k = 0; k < ASHORE.wood; k++) q.push(`wood${k}`);
    if (role === 'wood' || role === 'woodCook' || role === 'all') q.push('light');
    if (role === 'beds' || role === 'pitchBeds' || role === 'all') for (let k = 0; k < Math.min(s.beds.length, V.crew.length); k++) q.push(`bed${k}`);
    if (role === 'beds' || role === 'woodCook' || role === 'all') q.push('cook');
    return { task: 'queue', q: [...new Set(q)], k: 0 };
  }
  if (V.plan === 'tavern') {
    const T = V.tav;
    if (!T) return { task: 'waitBoat' };
    if (j === 0 && T.bar.length) return { task: 'walk', to: barSpot(T, 0), then: { task: 'bar', k: 0 } };
    const door = T.door ?? T.p;
    return { task: 'walk', to: door, then: { task: 'findSeat' } };
  }
  return { task: 'waitBoat' };
}

/** Leaving: the fire doused (the cook, else whoever is nearest), the tent struck, up from the table; back to the boat. */
function leave(sim, svc, V, c, j, land) {
  const e = c.e;
  if (e.seated) stand(sim, e);
  e.act = null;
  e.actTask = 'voyage';
  const run = !!V.alarm;
  // (near: the boat run up on the beach is in the way of a spot by its bow, its voxels solid: within reach of it will do)
  const back = { task: 'walk', to: waitSpot(V, c, land), run, near: 1.6, then: { task: 'waitBoat' } };
  if (run) return back;
  if (V.plan === 'camp' && V.camp?.site) {
    const C = V.camp;
    const live = V.crew.filter((q) => q.e && !q.e.dead);
    const k = live.indexOf(c);
    const jobs = [];
    if (k === 0 && C.lit && !C.out) jobs.push('douse');
    if ((k === 1 || live.length === 1) && (C.pitched || C.beds > 0)) jobs.push('strike');
    if (jobs.length) return { task: 'queue', q: jobs, k: 0, after: back };
  }
  return back;
}

/**
 * Where each man waits for the boat: side by side at the landing, along it (across the way from
 * the boat), a pace apart (they do not crowd one spot).
 */
function waitSpot(V, c, land) {
  const k = V.crew.indexOf(c), n = V.crew.length;
  const at = V.route.stops[V.stop];
  const fx = Math.cos(at.yaw), fz = -Math.sin(at.yaw);
  const u = (k - (n - 1) / 2) * 0.75;
  return [land[0] + fx * u, land[1], land[2] + fz * u];
}

/**
 * A spot round the fire (k of n), facing it: on its windward side (the smoke blows the other way;
 * the wind's dir is where it blows to, degrees: sim/weather.js).
 */
function ringSpot(site, k, n, wind = site.wind) {
  const up = wind && wind.speed > 0.3 ? Math.atan2(-Math.sin(wind.dir), -Math.cos(wind.dir)) : 0.6;
  const a = up + (k - (Math.max(1, n) - 1) / 2) * (Math.min(2.6, 0.8 * Math.max(1, n)) / Math.max(1, n - 1 || 1));
  return [site.fire[0] + Math.cos(a) * ASHORE.ring, site.fire[1], site.fire[2] + Math.sin(a) * ASHORE.ring];
}
function barSpot(T, k) {
  const b = T.bar[k % T.bar.length];
  return [b[0], b[1], b[2]];
}

/** What he holds for what he is at (render/enemies.js drawHandProps): his mug drinking, his plate eating; at the bar his mug. */
export function handPropOf(e) {
  if (!e || e.dead || e.moving) return null;
  switch (e.anim) {
    case 'drinkSit':
    case 'talkSit':
    case 'drinkBar':
      return 'mug';
    case 'eatSit':
      return 'both';
    case 'eatGround':
      return 'plate';
    case 'talk':
      return e.local || e.voyageCrew ? (e.atBar ? 'mug' : null) : null;
    default:
      return null;
  }
}

/** One step of what a man is at. */
function doTask(sim, svc, V, c, dt, land) {
  const e = c.e;
  const S = c.st;
  const w = sim.world;
  const t = svc.t;
  const C = V.camp, site = C?.site;
  switch (S.task) {
    case 'land': {
      // out of the boat onto the stage (the pier, the beach): a step up and across
      if (!S.from) {
        c.aboard = false;
        if (e.boat) leaveSeat(e.boat, e);
        e.boatSeated = false;
        e.frame = null;
        S.from = e.p.slice();
        S.t = 0;
        // (up out of the boat: a climb onto the stage or the pier, his hands on its edge (the mantle);
        // a step over the gunwale onto the beach; one after the other, the nearest first)
        S.clip = climbClip(S.from, land);
        S.dur = CLIMB[S.clip];
        S.wait = 0.6 * V.crew.indexOf(c);
      }
      S.t += dt;
      if (S.t < S.wait) return void (e.anim = 'idle');
      if (!S.started) {
        S.started = true;
        clipNow(sim, e, S.clip, S.dur);
      }
      const u = clamp((S.t - S.wait) / S.dur, 0, 1);
      e.p = climbPath(S.from, land, u, S.clip);
      e.yaw = faceYaw(S.from, land);
      e.moving = true;
      if (u >= 1) {
        e.moving = false;
        e.anim = 'idle';
        c.aboard = false;
        // (a few steps up the stage, out of the way of the next)
        c.st = { task: 'idle' };
      }
      return;
    }
    case 'queue': {
      const job = S.q[S.k];
      if (job == null) {
        c.st = S.after ?? { task: 'sitFire', k: V.crew.indexOf(c) };
        return;
      }
      const next = { ...S, k: S.k + 1 };
      c.st = jobOf(sim, svc, V, c, job, next) ?? next;
      return;
    }
    case 'walk': {
      // (near: anywhere within that of it will do: at the fire, from whichever side he comes)
      if ((S.near && Math.hypot(S.to[0] - e.p[0], S.to[2] - e.p[2]) < S.near) || goTo(sim, e, S.to, dt, S.run)) {
        e.moving = false;
        e.route = null;
        c.st = S.then ?? { task: 'idle' };
      }
      return;
    }
    case 'work': {
      S.t = (S.t ?? 0) + dt;
      e.moving = false;
      e.anim = S.clip;
      if (S.face) e.yaw = faceYaw(e.p, S.face);
      if (S.wait && !S.wait()) {
        S.t = Math.min(S.t, 0.5);
        return;
      }
      if (S.t >= S.dur) {
        S.done?.();
        c.st = S.then ?? { task: 'idle' };
      }
      return;
    }
    case 'sitFire': {
      if (!site) return (c.st = { task: 'waitBoat' });
      const n = V.crew.length;
      const spot = ringSpot(site, S.k ?? 0, n);
      if (!S.at) {
        if (!goTo(sim, e, spot, dt)) return;
        S.at = true;
        S.t = 0;
      }
      e.moving = false;
      e.yaw = faceYaw(e.p, site.fire);
      S.t += dt;
      // night: to his bedroll
      if (isNight(svc) && C.beds > 0 && !V.alarm) return (c.st = { task: 'walk', to: bedSpot(site, V.crew.indexOf(c)), then: { task: 'sleep', k: V.crew.indexOf(c) } });
      if (C.cooked && (C.ate ??= new Set()).has(c.name) === false) {
        e.anim = 'eatGround';
        if (S.t > ASHORE.eat) C.ate.add(c.name);
        return;
      }
      e.anim = C.lit && !C.out && Math.floor((t + 3 * V.crew.indexOf(c)) / 9) % 2 ? 'warmHands' : 'sitGround';
      // now and then a word to the others round the fire
      if (S.t > (S.say ?? 6 + 4 * V.crew.indexOf(c))) {
        S.say = S.t + 14 + 5 * V.crew.indexOf(c);
        V.fireChat ??= openChat(w, `${V.name}'s crew at their fire`, V.name, e.p);
        say(w, e, pick(LINES.fire, Math.floor(t / 7) + V.crew.indexOf(c)), V.fireChat);
      }
      return;
    }
    case 'sleep': {
      const b = site?.beds?.[(S.k ?? 0) % site.beds.length];
      if (!b) return (c.st = { task: 'sitFire', k: 0 });
      e.p = [b[0], b[1], b[2]];
      e.yaw = b[3] ?? 0;
      e.anim = 'sleep';
      e.moving = false;
      if (!isNight(svc)) c.st = { task: 'sitFire', k: V.crew.indexOf(c) };
      return;
    }
    case 'findSeat': {
      const T = V.tav;
      const seat = freeSeat(w, T, e);
      if (!seat) return (c.st = { task: 'walk', to: barSpot(T, 1 + V.crew.indexOf(c)), then: { task: 'bar', k: 1 + V.crew.indexOf(c) } });
      seat.by = 'reserved';
      const front = [seat.p[0] + seat.facing[0] * 0.6, seat.p[1] - 0.47, seat.p[2] + seat.facing[2] * 0.6];
      c.st = { task: 'walk', to: front, then: { task: 'seat', seat } };
      return;
    }
    case 'seat': {
      const seat = S.seat;
      if (!S.sat) {
        if (seat.by === 'reserved') seat.by = null;
        if (!sit(sim, e, seat)) return (c.st = { task: 'findSeat' });
        S.sat = true;
        S.t = 0;
        return;
      }
      if (e.seated !== seat) {
        if (e.act) return; // (still sitting down)
        return (c.st = { task: 'findSeat' });
      }
      S.t += dt;
      // eating, then drinking; a word now and then with whoever is at the table
      e.anim = S.t < 24 ? 'eatSit' : Math.floor(S.t / 11) % 3 === 2 ? 'talkSit' : 'drinkSit';
      if (S.t > (S.say ?? 9 + 3 * V.crew.indexOf(c))) {
        S.say = S.t + 16;
        V.tableChat ??= openChat(w, `${V.name}'s crew at their table`, V.name, e.p);
        say(w, e, pick(LINES.fire, Math.floor(t / 5) + V.crew.indexOf(c)), V.tableChat);
      }
      return;
    }
    case 'bar': {
      const T = V.tav;
      const b = T.bar[(S.k ?? 0) % T.bar.length];
      e.moving = false;
      e.yaw = Math.atan2(b[3], b[4]);
      S.t = (S.t ?? 0) + dt;
      // (his left forearm on the counter before him: his hand reaches it, sim/handContacts.js, AAA-23)
      touchBar(w, e);
      // drinking and talking with the keeper (he answers)
      const talk = Math.floor(S.t / 6) % 2 === 1;
      e.anim = talk ? 'talk' : 'drinkBar';
      if (talk && !S.said?.[Math.floor(S.t / 12)]) {
        (S.said ??= {})[Math.floor(S.t / 12)] = true;
        const n = Math.floor(S.t / 12) + V.legs;
        S.chat ??= openChat(w, `At ${T.name ?? 'the tavern'}`, T.name ?? 'the keeper', e.p);
        say(w, e, pick(LINES.bar, n), S.chat);
        const K = (w.voyageLocals ?? []).find((q) => q.keeper && q.tavern === T && !q.e.dead);
        if (K) K.answer = { at: svc.t + 2.5, text: pick(LINES.keeper, n), to: e, chat: S.chat };
      }
      return;
    }
    case 'waitBoat': {
      if (!goTo(sim, e, waitSpot(V, c, land), dt, !!V.alarm)) return;
      e.moving = false;
      e.anim = 'idle';
      if (V.f) e.yaw = faceYaw(e.p, [V.f.body.X, e.p[1], V.f.body.Z]);
      // (a hand on the quay's railing or a wall beside him while he waits, if there is one: sim/handContacts.js, AAA-23)
      leanOn(w, e);
      return;
    }
    case 'board': {
      const f = V.f;
      if (!f) {
        // (the boat not on this water: they are aboard as soon as they are at the stage)
        c.aboard = true;
        c.st = { task: 'boarded' };
        return;
      }
      if (!S.to) {
        const k = f.seats.findIndex((s) => !s.who && s.role !== 'floor');
        S.k = k;
        S.to = k >= 0 ? seatWorld(f, k).p : [f.body.X, f.body.Y, f.body.Z];
        S.from = e.p.slice();
        S.t = 0;
        // (down into the boat: off the stage's edge (dropping down, his hands on it), or over the gunwale off the beach)
        S.clip = climbClip(S.from, S.to);
        S.dur = CLIMB[S.clip];
        S.wait = 0.5 * V.crew.indexOf(c);
      }
      S.t += dt;
      if (S.t < S.wait) return;
      if (!S.started) {
        S.started = true;
        clipNow(sim, e, S.clip, S.dur);
      }
      const u = clamp((S.t - S.wait) / S.dur, 0, 1);
      e.p = climbPath(S.from, S.to, u, S.clip);
      e.yaw = faceYaw(S.from, S.to);
      e.moving = true;
      if (u >= 1) {
        e.moving = false;
        boardSeat(f, e, S.k >= 0 ? S.k : undefined);
        c.aboard = true;
        c.st = { task: 'boarded' };
      }
      return;
    }
    case 'boarded':
      return;
  }
}

/** The clips of getting in and out of a boat (operator/rig.js PARKOUR) and how long each takes here (s). */
export const CLIMB = { mantle: 1.5, dropDown: 1.1, vaultStep: 1.0 };
/** Which: up onto something over ~0.6 m a mantle, down off it a drop, else a step over the gunwale. */
export function climbClip(from, to) {
  const dy = to[1] - from[1];
  return dy > 0.6 ? 'mantle' : dy < -0.6 ? 'dropDown' : 'vaultStep';
}
/**
 * Where he is along the climb (u 0..1): a mantle rises first (pulled up on his hands, most of the
 * height in its first half) then over the edge; a drop goes across to the edge first, then down;
 * a step an arc over the gunwale.
 */
export function climbPath(a, b, u, clip) {
  const lerp = (x, y, t) => x + (y - x) * t;
  const s = (t) => t * t * (3 - 2 * t);
  if (clip === 'mantle') {
    const up = s(clamp(u / 0.6, 0, 1)), over = s(clamp((u - 0.35) / 0.65, 0, 1));
    return [lerp(a[0], b[0], over), lerp(a[1], b[1], up), lerp(a[2], b[2], over)];
  }
  if (clip === 'dropDown') {
    const over = s(clamp(u / 0.55, 0, 1)), down = s(clamp((u - 0.3) / 0.7, 0, 1));
    return [lerp(a[0], b[0], over), lerp(a[1], b[1], down), lerp(a[2], b[2], over)];
  }
  return [lerp(a[0], b[0], s(u)), lerp(a[1], b[1], u) + 0.3 * Math.sin(Math.PI * u), lerp(a[2], b[2], s(u))];
}
/** His clip played at its pace (render: operator/drive.js plays a parkour clip over e.animDur). */
function clipNow(sim, e, clip, dur) {
  e.anim = clip;
  e.animT = sim.world.time ?? 0;
  e.animDur = dur;
  e.animUntil = e.animT + dur;
}

/** A job of a camp's queue as a task (null: nothing to do for it, on to the next). */
function jobOf(sim, svc, V, c, job, next) {
  const C = V.camp, s = C?.site;
  const e = c.e;
  if (!s) return null;
  const kneel = (dur, face, done, then = next, wait = null) => ({ task: 'work', clip: 'kneelWork', dur, face, done, then, wait });
  if (job === 'pitch') {
    if (C.pitched || !s.tent) return null;
    return { task: 'walk', to: s.tent.slice(0, 3), then: kneel(ASHORE.pitch, s.fire, () => (C.pitched = true)) };
  }
  if (job.startsWith('wood')) {
    const k = +job.slice(4);
    if (C.wood >= ASHORE.wood) return null;
    const q = s.wood[(k + V.legs) % s.wood.length];
    // to where the wood lies, picked up, carried back to the pit, put down
    return { task: 'walk', to: q, then: { task: 'work', clip: 'pickup', dur: 1.3, face: q, then: { task: 'walk', to: ringSpot(s, k + 2, 6), then: kneel(1.2, s.fire, () => (C.wood += 1)) } } };
  }
  if (job === 'light') {
    if (C.lit) return null;
    return { task: 'walk', to: ringSpot(s, 0, 4), near: 2.1, then: kneel(ASHORE.light, s.fire, () => lightFire(sim, C), next, () => C.wood >= Math.min(ASHORE.wood, 1)) };
  }
  if (job.startsWith('bed')) {
    const k = +job.slice(3);
    if (C.beds > k) return null;
    return { task: 'walk', to: bedSpot(s, k), then: kneel(ASHORE.bed, null, () => (C.beds = Math.max(C.beds, k + 1))) };
  }
  if (job === 'cook') {
    if (C.cooked) return null;
    // (once the fire burns: the pot on it, stirred)
    return { task: 'walk', to: ringSpot(s, 1, 4), near: 2.1, then: { task: 'work', clip: 'warmHands', dur: ASHORE.cook, face: s.fire, wait: () => C.lit, done: () => (C.cooked = true, (C.potOn = true)), then: next } };
  }
  if (job === 'douse') {
    if (!C.lit || C.out) return null;
    return { task: 'walk', to: ringSpot(s, 0, 4), near: 2.1, then: { task: 'work', clip: 'kneelWork', dur: 600, face: s.fire, wait: null, douse: true, done: null, then: next, dousing: true } };
  }
  if (job === 'strike') {
    return { task: 'walk', to: (s.tent ?? s.fire).slice(0, 3), then: kneel(4, s.fire, () => {
      C.pitched = false;
      C.beds = 0;
      C.potOn = false;
    }) };
  }
  void e;
  return null;
}
function bedSpot(site, k) {
  const b = site.beds[k % site.beds.length];
  return [b[0], b[1], b[2]];
}

/** The fire lit in the pit's kindling (real fire: sim.ignite). */
function lightFire(sim, C) {
  const s = C.site;
  const n = sim.ignite([s.fire[0], s.fire[1] + 0.12, s.fire[2]], 0.35);
  sim.ignite([s.fire[0], s.fire[1] + 0.25, s.fire[2]], 0.3);
  C.lit = true;
  C.out = false;
  C.litAt = sim.world.time;
  sim.world.events.push({ type: 'campfire', pos: s.fire.slice(), time: sim.world.time, name: `the camp's fire lit (${n} voxels caught)` });
}

/**
 * A bucket of water poured on the fire (litres): on what burns, smoulders or is hot in the pit,
 * shared among them (sim.douse at each: the water boils off what is over 100 °C, wets the rest,
 * the flame goes out); the wetted surfaces as cool as their insides.
 */
export function pour(sim, p, litres = 10, r = 0.85) {
  const w = sim.world;
  const h = w.h;
  const hit = [];
  for (let y = p[1] - 0.2; y <= p[1] + r; y += h)
    for (let z = p[2] - r; z <= p[2] + r; z += h)
      for (let x = p[0] - r; x <= p[0] + r; x += h) {
        const i = w.voxelAt(x, y, z);
        if (i < 0 || !w.mat[i]) continue;
        if (w.flags[i] & (F_BURNING | F_SMOLDER) || w.temp[i] > 100 || w.skin[i] > 100) hit.push(i);
      }
  if (!hit.length) sim.douse([p[0], p[1] + 0.3, p[2]], 0.6, litres);
  for (const i of hit) {
    sim.douse(w.center(...w.coords(i)), h * 0.5, litres / hit.length);
    w.skin[i] = Math.min(w.skin[i], Math.max(w.temp[i], 20));
  }
  return hit.length;
}

/** What burns in the pit: { burning, smoulder, hot (°C, the hottest) }. */
export function fireAt(w, p, r = 0.8) {
  let burning = 0, smoulder = 0, hot = -Infinity;
  const h = w.h;
  for (let y = p[1] - 0.2; y <= p[1] + r; y += h)
    for (let z = p[2] - r; z <= p[2] + r; z += h)
      for (let x = p[0] - r; x <= p[0] + r; x += h) {
        const i = w.voxelAt(x, y, z);
        if (i < 0 || !w.mat[i]) continue;
        const f = w.flags[i];
        if (f & F_BURNING) burning++;
        else if (f & F_SMOLDER) smoulder++;
        if (w.temp[i] > hot) hot = w.temp[i];
      }
  return { burning, smoulder, hot };
}

/**
 * The fire looked after, every step on stage: dousing it (the man at it: water poured on every
 * couple of seconds, sim.douse) until nothing in the pit burns or smoulders; the camp's state put
 * right if the world's fire went out by itself (rain), or should burn and does not (back on stage).
 */
function keepFire(sim, svc, V, dt) {
  const C = V.camp, s = C.site;
  if (!s) return;
  const w = sim.world;
  C.check = (C.check ?? 0) - dt;
  if (C.check > 0) return;
  C.check = 0.5;
  const F = fireAt(w, s.fire);
  C.burning = F.burning;
  const douser = V.crew.find((c) => c.st.dousing && c.e && !c.e.dead && Math.hypot(c.e.p[0] - s.fire[0], c.e.p[2] - s.fire[2]) < 4.5);
  if (douser && C.lit && !C.out) {
    C.dousedAt ??= -Infinity;
    if (svc.t - C.dousedAt >= ASHORE.douseEvery) {
      C.dousedAt = svc.t;
      C.douses++;
      pour(sim, s.fire, 12);
      douser.e.anim = 'kneelWork';
    }
    if (!F.burning && !F.smoulder && F.hot < 120 && C.douses >= 2) {
      C.out = true;
      C.lit = false;
      C.outAt = svc.t;
      w.events.push({ type: 'campfire', pos: s.fire.slice(), time: w.time, name: "the camp's fire doused, out" });
      douser.st = douser.st.then ?? { task: 'idle' };
      douser.st.dousing = false;
    }
  }
}

/** Night by the sky's clock (21:00 to 06:00). */
function isNight(svc) {
  const h = svc.tod ?? 12;
  return h >= 21 || h < 6;
}

/** The free chair in the tavern nearest its middle (world.seats: its chairs). */
function freeSeat(w, T, e) {
  let best = null, bd = Infinity;
  for (const s of w.seats ?? []) {
    if (s.by || s.usable === false) continue;
    const d = Math.hypot(s.p[0] - T.p[0], s.p[2] - T.p[2]);
    if (d > (T.r ?? 6)) continue;
    const de = d + 0.2 * Math.hypot(s.p[0] - e.p[0], s.p[2] - e.p[2]);
    if (de < bd) (bd = de), (best = s);
  }
  return best;
}

/** Walk (or run) to p by the world's paths; → true there. (Also a group's men at their home camp: sim/homeCamp.js.) */
export function goTo(sim, e, p, dt, run = false) {
  const d = Math.hypot(p[0] - e.p[0], p[2] - e.p[2]);
  // (there; or near enough and held up a while: someone else stands on the spot)
  if (d < 0.45 || (d < 1.6 && (e.stuckT ?? 0) > 2.5)) {
    e.stuckT = 0;
    e.moving = false;
    e.route = null;
    e.goTo = null;
    return true;
  }
  const ai = sim.ai;
  e.repath = (e.repath ?? 0) - dt;
  // (planned again when the goal moves, the plan runs out or goes stale; at most every 1.5 s however
  // often the guards' mover asks for it: blocked, it asks every step)
  e.pathWait = (e.pathWait ?? 0) - dt;
  const moved = !e.goTo || Math.hypot(e.goTo[0] - p[0], e.goTo[2] - p[2]) > 0.3;
  if (moved || ((!e.route || e.repath <= 0) && e.pathWait <= 0)) {
    e.pathWait = 3;
    e.goTo = p.slice();
    // (the guards' A*, its search kept to what a walk this long needs: a search that finds no way
    // costs as much as its whole budget, so after one he goes straight on a while)
    const r = ai.path(e.p, [p[0], p[1] ?? e.p[1], p[2]], Math.max(300, Math.min(1400, Math.round(d * 70))));
    e.route = r && r.length ? r : [p.slice()];
    // (the last leg to the very spot)
    if (Math.hypot(e.route.at(-1)[0] - p[0], e.route.at(-1)[2] - p[2]) > 0.2) e.route.push([p[0], p[1] ?? e.route.at(-1)[1], p[2]]);
    e.repath = r ? 5 : 9;
  }
  const v = run ? ASHORE.run : ASHORE.walk;
  const before = e.p.slice();
  ai.move(e, dt, v);
  // (blocked, nowhere to go: straight on, as a man steps over what the grid does not show; and so
  // after a few seconds stuck anywhere)
  e.stuckT = e.moving ? 0 : (e.stuckT ?? 0) + dt;
  if (!e.moving && d > 1e-3 && (d < 1.2 || e.stuckT > 3.5)) {
    const s = Math.min(d, v * dt);
    const nx = e.p[0] + ((p[0] - e.p[0]) / d) * s, nz = e.p[2] + ((p[2] - e.p[2]) / d) * s;
    const fy = ai.floorAt(nx, nz, e.p[1] + 0.6);
    const y = fy != null && Math.abs(fy - e.p[1]) < 0.8 ? fy : e.p[1] + ((p[1] ?? e.p[1]) - e.p[1]) * Math.min(1, s / d);
    // (never through a wall: stuck there, a wider search for a way round)
    if (d >= 1.2 && ai.blocked(nx, nz, y)) {
      if (e.stuckT > 8) {
        e.stuckT = 0;
        e.repath = 6;
        e.route = ai.path(e.p, [p[0], p[1] ?? e.p[1], p[2]], 2500) ?? [p.slice()];
      }
    } else {
      e.p = [nx, y, nz];
      e.yaw = Math.atan2(p[0] - before[0], p[2] - before[2]);
      e.moving = true;
    }
  }
  e.speed = e.moving ? v : 0;
  e.anim = e.moving ? (run ? 'run' : 'walk') : 'idle';
  return false;
}

/** A word said (the event log; the people round him hear it). */
function say(w, e, text, chat = null) {
  w.events.push({ type: 'say', pos: [e.p[0], e.p[1] + 1.7, e.p[2]], time: w.time, name: `${e.name}: “${text}”`, who: e.name, text, voice: voiceOf(e) });
  e.said = { text, until: (w.time ?? 0) + 4 };
  if (chat) chatLine(w, chat, e, text);
}

/**
 * A talk ashore (the skipper and the keeper at the bar, the crew round the fire or at their table)
 * as a conversation of the story's dialogue system (story/dialogue.js: a chain of lines, each
 * going on to the next, its speaker on each), its lines as they are said; on w.voyageChats (the
 * last few) for the dialogue box when you stand by (src/story/yardTalk.js chatNear).
 */
export function openChat(w, title, withWhom, p) {
  const id = `chat-${(w.chatSeq = (w.chatSeq ?? 0) + 1)}`;
  const conv = newConversation(title, withWhom, { id, text: '…' });
  conv.nodes = [];
  conv.start = null;
  const C = { id, conv, lines: [], i: -1, p: p.slice(), t: w.time ?? 0, title };
  const L = (w.voyageChats ??= []);
  L.push(C);
  if (L.length > 8) L.shift();
  return C;
}
function chatLine(w, C, e, text) {
  const n = addLine(C.conv, { id: `${C.id}-${C.conv.nodes.length}`, who: e.keeper || e.local ? 'agent' : 'narrator', text });
  n.speaker = e.name;
  const prev = C.conv.nodes[C.conv.nodes.length - 2];
  if (prev) prev.next = n.id;
  C.lines.push({ who: e.name, name: e.name, text });
  C.i = C.lines.length - 1;
  C.p = e.p.slice();
  C.t = w.time ?? 0;
}

/* ------------------------------------------------------------------ threats */

const QUIET = new Set(['footstep', 'creak', 'rustle', 'snap', 'swish', 'chop', 'slosh', 'bark', 'campfire', 'crackle', 'door']);
/** A fight, a blast, the dragon: the crew runs for the boat (V.alarm). */
function listen(sim, svc, V) {
  const w = sim.world;
  const R = w.voyages;
  const men = V.crew.filter((c) => c.e && !c.e.dead).map((c) => c.e);
  if (!men.length || V.alarm) return;
  const from = R.heard ?? 0;
  for (const n of w.noises ?? []) {
    if (n.time < from || QUIET.has(n.kind)) continue;
    if (n.source && men.includes(n.source)) continue;
    const loud = (n.dB ?? 0) >= ASHORE.alarmDb || ['explosion', 'eruption', 'dragon', 'gunshot', 'shot', 'enemy', 'blast'].includes(n.kind);
    if (!loud) continue;
    if (men.some((e) => Math.hypot(n.p[0] - e.p[0], n.p[2] - e.p[2]) < Math.min(60, Math.max(25, n.loud ?? 30)))) {
      V.alarm = { t: svc.t, why: n.kind ?? 'a noise' };
      break;
    }
  }
  if (!V.alarm)
    for (const d of w.dragons ?? []) {
      if (d.dead || !d.p) continue;
      if (men.some((e) => Math.hypot(d.p[0] - e.p[0], d.p[2] - e.p[2]) < ASHORE.dragon)) {
        V.alarm = { t: svc.t, why: 'the dragon' };
        break;
      }
    }
}
/** After the step's noises have been heard (stepVoyages, once a step). */
export function heardUpTo(w) {
  if (w.voyages) w.voyages.heard = w.time ?? 0;
}

/** Heat and flames where he is: hurt, set alight, away from it (not his own campfire: he sits by it). */
function react(sim, svc, V, c, dt, land) {
  const e = c.e, w = sim.world;
  const a = sim.airCellAt(e.p[0], e.p[1] + 1, e.p[2]);
  if (a >= 0) {
    const T = w.airT[a];
    if (T > 60) sim.ai.damage(e, ((T - 60) / 12) * dt);
    if (w.flame[a] > 0.3 && !(e.onFire > 0) && sim.rand() < dt * 2) e.onFire = 10;
  }
  if (e.onFire > 0) {
    e.onFire -= dt;
    sim.ai.damage(e, 5 * dt);
  }
  if (c.leftFor === `${V.legs}:alarm`) return;
  const site = V.camp?.site;
  const byFire = site && Math.hypot(e.p[0] - site.fire[0], e.p[2] - site.fire[2]) < 2.3;
  const hz = sim.ai.hazard(e.p[0], e.p[1], e.p[2]);
  // (by their own fire: its smoke, its heat close to it; a step back to the windward side, no alarm)
  if (byFire && hz > ASHORE.heat && hz < 5 && !(e.onFire > 0)) {
    if (c.st.task === 'sitFire' && (c.st.moved ?? -1e9) < svc.t - 8) {
      c.st.moved = svc.t;
      c.st.at = false;
      c.st.k = (c.st.k ?? 0) + 1;
    }
    return;
  }
  if (hz > (byFire ? 5 : 2) || e.onFire > 0) {
    V.alarm ??= { t: svc.t, why: 'fire' };
    if (e.seated) stand(sim, e);
    e.act = null;
    const to = sim.ai.coolerSpot(e.p) ?? land;
    c.leftFor = `${V.legs}:alarm`;
    c.st = { task: 'walk', to, run: true, then: { task: 'walk', to: waitSpot(V, c, land), run: true, then: { task: 'waitBoat' } } };
  }
}

/* ------------------------------------------------------------------ off stage, back on */

/** The stay as a clock (the place not running): the fire lit a minute in, out when they muster. */
export function abstractAshore(svc, V, dt) {
  void dt;
  if (V.plan !== 'camp') return;
  if (!V.camp || V.camp.stop !== V.stop || V.camp.visit !== V.legs) V.camp = { stop: V.stop, visit: V.legs, wood: 0, pitched: false, beds: 0, lit: false, out: false, cooked: false, eaten: 0, douses: 0, site: null, t0: svc.t };
  const C = V.camp;
  C.t0 ??= svc.t;
  const k = svc.t - C.t0;
  if (V.phase === 'ashore') {
    if (k > 15) (C.pitched = true), (C.beds = V.crew.length);
    if (k > 60 && !C.lit && !C.out) (C.lit = true), (C.wood = ASHORE.wood);
    if (k > 90) C.cooked = true;
  }
  if (V.phase === 'muster' && C.lit) {
    C.mt ??= svc.t;
    if (svc.t - C.mt > 15) (C.lit = false), (C.out = true), (C.pitched = false), (C.beds = 0);
  }
}

/**
 * Back on stage mid-stay (the place made the one that runs): each man where his task has him (by
 * the fire, in his bedroll, at the bar, at a table), the fire burning in the pit or not as the camp
 * has it.
 */
export function placeAshore(sim, svc, V) {
  const w = sim.world;
  const at = V.route.stops[V.stop];
  if (V.plan === 'camp') {
    ensureCamp(sim, svc, V, at);
    const C = V.camp;
    if (C.site && C.placedIn !== w) {
      C.placedIn = w;
      const F = fireAt(w, C.site.fire);
      if (C.lit && !C.out && !F.burning) lightFire(sim, C);
      else if ((!C.lit || C.out) && (F.burning || F.smoulder)) for (let k = 0; k < 6; k++) pour(sim, C.site.fire, 15);
    }
  } else if (V.plan === 'tavern') V.tav = tavernOf(w, svc, at);
  const land = landLocal(sim, svc, at);
  V.crew.forEach((c, j) => {
    const e = c.e;
    if (!e || e.placedFor === V.legs) return;
    e.placedFor = V.legs;
    if (V.phase === 'landing' || c.aboard) return;
    // where he would be: at the stage mustering; else at his task's spot
    if (V.phase === 'muster' || V.phase === 'boarding') {
      e.p = land.slice();
      c.st = { task: 'waitBoat' };
      c.leftFor = `${V.legs}:muster`;
      return;
    }
    if (V.plan === 'camp' && V.camp?.site) {
      const s = V.camp.site;
      const night = isNight(svc) && V.camp.beds > 0;
      e.p = night ? bedSpot(s, j) : ringSpot(s, j, V.crew.length);
      c.st = night ? { task: 'sleep', k: j } : { task: 'sitFire', k: j, at: true, t: 0 };
    } else if (V.plan === 'tavern' && V.tav) {
      e.p = (V.tav.door ?? V.tav.p).slice();
      c.st = j === 0 && V.tav.bar.length ? { task: 'walk', to: barSpot(V.tav, 0), then: { task: 'bar', k: 0 } } : { task: 'findSeat' };
    }
  });
}

/* ------------------------------------------------------------------ the tavern's people */

/**
 * The keeper behind each tavern's bar and a few locals at its tables (once per world: civilians,
 * their own AI here): the keeper wipes the counter and answers who talks to him; the locals sit,
 * eat, drink and talk.
 */
export function stepLocals(sim, svc, dt) {
  const w = sim.world;
  const taverns = (w.voyageSpots ?? []).filter((s) => s.kind === 'tavern');
  if (!taverns.length) return;
  if (!w.voyageLocals) {
    w.voyageLocals = [];
    taverns.forEach((T, k) => {
      const mk = (name, p, outfit, keeper = false) => {
        const e = {
          p: p.slice(0, 3), yaw: 0, side: 'neutral', civilian: true, actTask: 'voyage', guardCtl: true, anim: 'idle', moving: false, speed: 0,
          health: 100, name, looks: { skin: ['light', 'tan', 'medium'][k % 3], hair: outfit.hat ? 'none' : keeper ? 'beard' : outfit.dress ? 'long' : 'short', hairColour: '#5a3a22' }, outfit, body: 'bare', kitGiven: true, kit: CREW_KIT, loadout: 'unarmed', armour: false, helmet: false, mass: 75, kitKg: 0, local: true, careful: true,
        };
        w.enemies.push(e);
        const L = { e, tavern: T, keeper, k: w.voyageLocals.length };
        w.voyageLocals.push(L);
        return L;
      };
      if (T.keeper) {
        const K = mk(`${T.name ?? 'Tavern'} keeper`, T.keeper, PERIOD.keeper, true);
        K.e.yaw = Math.atan2(T.keeper[3], T.keeper[4]);
      }
      for (let j = 0; j < (T.locals ?? 0); j++) mk(`Local ${j + 1}`, T.p, PERIOD.locals[(j + k) % PERIOD.locals.length]);
    });
  }
  for (const L of w.voyageLocals) {
    const e = L.e;
    if (e.dead) continue;
    if (!e.act) e.actTask = 'voyage';
    if (L.keeper) {
      e.moving = false;
      if (L.answer && svc.t >= L.answer.at) {
        say(w, e, L.answer.text, L.answer.chat);
        L.talkUntil = svc.t + 3;
        L.answer = null;
      }
      e.anim = (L.talkUntil ?? 0) > svc.t ? 'talk' : 'wipeBar';
      continue;
    }
    if (!e.seated && !e.act) {
      // (sat down at the start: the chair nearest; sitting from where he stands)
      const s = freeSeat(w, L.tavern, e);
      if (s) {
        e.p = [s.p[0] + s.facing[0] * 0.55, s.p[1] - 0.47, s.p[2] + s.facing[2] * 0.55];
        sit(sim, e, s);
      }
      continue;
    }
    if (e.seated) {
      L.t = (L.t ?? 3 * L.k) + dt;
      e.anim = Math.floor(L.t / 13) % 3 === 0 ? 'eatSit' : Math.floor(L.t / 7) % 2 ? 'talkSit' : 'drinkSit';
    }
    e.handProp = handPropOf(e);
  }
}
