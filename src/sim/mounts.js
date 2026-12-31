import { SPECIES } from '../files/creatures.js';
import { emitSound } from '../ai/perception.js';
import { rideHorse, dismountHorse } from '../ai/riding.js';
import { fireNear } from './fear.js';
import { shoot } from './wounds.js';
import { loudNoise, playerNow, defendAgainst } from './animals.js';
import { simRandom } from './rng.js';
import { tuned } from '../rig/rigTuning.js';
import { rideSeats, seatPlace, astrideSeat } from './animalRide.js';

/**
 * Men on animals (PLAN3 Z, the user's knights and Hannibal's elephants; library/models/cavalry.json): knights
 * on barded horses, a king and his archers in a war elephant's howdah. Each step, every step (not by
 * the animals' level of detail: their riders must stay on them):
 *
 *  - Its riders are put on it: a knight in the saddle (his root 0.45 m under its seat, as on a
 *    bike's pegs: render/enemies.js draws him in his riding clip), the king and his men standing in
 *    the howdah at its four places, turned with it; their own AI (ai/enemies.js) leaves them be.
 *  - A group (the animals of one cavalry object, w.mounts) rides its route at a walk (a column of
 *    twos for knights, single file for elephants, each keeping its place behind the one ahead);
 *    a hostile one near (you, if the group is set against you; men of another side) and it charges:
 *    knights at a gallop, their lances couched (a hit: a man knocked down and badly hurt, you hit;
 *    the lance broken), then about and at him with the sword from the saddle; elephants at their
 *    amble, trampling whoever is in their way, the archers in the howdahs loosing at him.
 *  - A shot close, a fire near: a horse shies, rears and bolts a moment, and may throw its rider (a
 *    knight who has learnt to ride seldom; the throw hurts and stuns him): he fights on foot (his own
 *    AI: a knight with his sword). A noise again and again from one place (a catapult) it grows used
 *    to. A fire near an elephant panics it: it runs amok (its amble, swerving), trumpeting, trampling
 *    friend and foe, its riders clinging on in the howdah, till it calms down.
 *  - A rider killed falls off; a horse killed, its rider is down beside it.
 *  - An animal as a group's vehicle (FEAT-480, WP-ANIMALRIDE: models/groupExpand.js, ai/groupRide.js): an elephant with
 *    the kit's howdah (or saddled horses) of a 👥 group, its riders on its seats (sim/animalRide.js: the mahout astride its
 *    neck, the others seated on the howdah's benches, each where its bones carry the seat), the group's kind ride: they go
 *    along the group's route in its formation (file, or abreast for a line: src/files/rules/animalRide.json move) and
 *    never charge (cav.charge false).
 */
const TAU = Math.PI * 2;
const SEAT_DROP = 0.45;
const wrap = (d) => {
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
};
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The world point of a place on the animal (bind-space offset q, its size, its yaw). */
export function onAnimal(a, q) {
  const s = a.size ?? 1, y = a.yaw ?? 0;
  const c = Math.cos(y), sn = Math.sin(y);
  // (its +z is ahead: (sin yaw, cos yaw); its +x its left)
  return [a.p[0] + (q[0] * c + q[2] * sn) * s, a.p[1] + q[1] * s, a.p[2] + (-q[0] * sn + q[2] * c) * s];
}

/** The seats of an animal (bind space, size 1): a horse's saddle; an elephant's howdah's four places. */
export function seatsOf(a) {
  const S = SPECIES[a.species];
  const sh = S.shoulder;
  // (the kit's seats, FEAT-480: the howdah's anchors at rest, bind space at size 1 as these)
  const kit = rideSeats(a);
  if (kit?.some((q) => q.anchor)) return kit.map((q, k) => { const P = seatPlace({ ...a, p: [0, 0, 0], yaw: 0, size: 1, tackS: 1, tackLocal: null }, k); return P ? [P.hips[0], P.hips[1], P.hips[2]] : [0, sh, 0]; });
  if (a.species === 'horse') return [[0, sh * 1.03, 0.15 * sh]];
  // (the howdah's floor on the elephant's back: render/beasts.js puts it there)
  const y = sh * 1.06, hw = 0.19 * sh * 0.5, hl = 0.24 * sh * 0.5, z = -0.02 * sh;
  return [[hw, y, z + hl], [-hw, y, z + hl], [hw, y, z - hl], [-hw, y, z - hl]];
}

/**
 * A rider's seat astride (FEAT-321; the user: "rider on horse his legs and feet need to go either way around the
 * horse"), from the mount's rig (rigs/horse.rig.json tuning, group seat: hips, stirrup, knee, thigh; bind space at
 * size 1, its left +x, ahead +z; the stirrups' height m under his hips): his hip joints' middle over the saddle, his feet in
 * the stirrups either side by its girth, his knees' way (out round its barrel, a little ahead). In the world, turned with it: { hips, feet: { L,
 * R }, knee: { L, R } (directions), thigh (rad: the stand-ins' thighs forward), across (m: a stirrup out from the
 * middle) }, or null for a mount with no saddle in its rig (the elephant: its riders stand in its howdah).
 */
const SEAT_RIGS = { horse: 'horse#horse' };
const SEAT_T = new Map();
export function seatRig(species) {
  const ref = SEAT_RIGS[species];
  if (!ref) return null;
  if (!SEAT_T.has(species)) SEAT_T.set(species, tuned(ref, {}, { group: 'seat' }));
  const T = SEAT_T.get(species);
  return Array.isArray(T.hips) && Array.isArray(T.stirrup) ? T : null;
}
export function astrideOn(a, m = null) {
  // (a rider of the kit's seats, FEAT-480: the mahout astride its neck; one seated on a bench: none)
  if (a && rideSeats(a)?.some((q) => q.anchor)) return m ? astrideSeat(a, m.seat ?? 0) : null;
  const T = a ? seatRig(a.species) : null;
  if (!T) return null;
  const y = a.yaw ?? 0, c = Math.cos(y), s = Math.sin(y);
  const dir = (q) => {
    const v = [q[0] * c + q[2] * s, q[1], -q[0] * s + q[2] * c];
    const n = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / n, v[1] / n, v[2] / n];
  };
  // (the stirrups' leathers his: their height under his hips is his leg's, m whatever the horse's size; across and
  // ahead by its girth)
  const S = T.stirrup, K = T.knee ?? [1, 0, 0];
  const hips = onAnimal(a, T.hips);
  const foot = (x) => {
    const p = onAnimal(a, [x, 0, S[2]]);
    p[1] = hips[1] - S[1];
    return p;
  };
  return {
    hips,
    feet: { L: foot(S[0]), R: foot(-S[0]) },
    knee: { L: dir(K), R: dir([-K[0], K[1], K[2]]) },
    thigh: T.thigh ?? 0.5,
    across: S[0] * (a.size ?? 1),
  };
}

/** Each step: the mounted groups and their riders. */
export function stepMounts(sim, dt) {
  const w = sim.world;
  if (!w.mountsLinked) linkRiders(w);
  if (!w.mounts.length) return;
  const now = w.time ?? 0;
  for (const G of w.mounts ?? []) stepGroup(sim, G, dt, now);
  for (const G of w.mounts ?? []) for (const a of G.members) placeRiders(sim, a, now);
}

/**
 * Each rider put in his saddle or his howdah place as the world is made, before any step (FEAT-297:
 * Edit world, the sim paused, showed the knights and the king standing inside their mounts, at the
 * spots the object spawned them, till Play's first step seated them).
 */
export function seatRiders(sim) {
  const w = sim.world;
  if (!w.animals?.some((a) => a.mountId != null)) return;
  if (!w.mountsLinked) linkRiders(w);
  for (const a of w.animals) if (a.riders?.length) placeRiders(sim, a, w.time ?? 0);
}

/** Once: each rider to his animal (by its mountId), each group its animals in order. */
function linkRiders(w) {
  w.mountsLinked = true;
  const byId = new Map();
  for (const a of w.animals ?? []) if (a.mountId != null) byId.set(a.mountId, a);
  for (const e of w.enemies ?? []) {
    const a = e.rides != null ? byId.get(e.rides) : null;
    if (!a || e.dead) continue;
    e.mount = a;
    e.seat ??= 0;
    (a.riders ??= [])[e.seat] = e;
    if (!a.rider || e.seat === 0) a.rider = e;
    a.ride ??= { gear: 0, v: 0, spook: null, rearT: -9 };
  }
  const groups = new Map();
  for (const a of w.animals ?? []) {
    if (!a.cav) continue;
    if (!groups.has(a.cav.key)) groups.set(a.cav.key, { ...a.cav, members: [], leg: 0, mode: 'patrol', target: null, booms: [] });
    groups.get(a.cav.key).members.push(a);
  }
  w.mounts = [...groups.values()];
  for (const G of w.mounts) {
    G.members.sort((x, y) => x.cavIndex - y.cavIndex);
    // (its route in the world: offsets from where the object stands)
    const h = G.members[0].home ?? G.members[0].p;
    // (a group's ride, FEAT-480: its route in the group's own frame, turned as it was placed: its first animal's yaw as the world is made)
    const r = G.frame ? G.members[0].yaw ?? 0 : 0, c = Math.cos(r), sn = Math.sin(r);
    G.pts = (G.route?.length ? G.route : [[0, 0]]).map(([x, z]) => [h[0] + x * c + z * sn, h[1], h[2] - x * sn + z * c]);
  }
}

/** The men who are fair game to a group: you (if it is set against you), men of another side (not the neutral: the tavern's keeper and locals, civilians). */
function foes(sim, G) {
  const w = sim.world;
  const out = [];
  const pl = playerNow(sim);
  if (G.hostile && pl && !pl.dead) out.push(pl);
  for (const e of w.enemies ?? []) if (!e.dead && e.side && G.side && e.side !== G.side && e.side !== 'neutral' && !e.civilian) out.push(e);
  return out;
}

/** A noise again and again from one place (a catapult): after the third, past 10 m, only a start. */
function usedTo(G, boom, now) {
  let e = G.booms.find((b) => hd(b.p, boom.p) < 6);
  if (!e) G.booms.push((e = { p: boom.p.slice(), n: 0, last: -99 }));
  if (now - e.last > 1) e.n = now - e.last > 300 ? 1 : e.n + 1;
  e.last = now;
  if (G.booms.length > 8) G.booms.shift();
  return e.n > 2 && boom.d > 10;
}

function stepGroup(sim, G, dt, now) {
  const w = sim.world;
  if (G.drill) return; // (a formation's horses: sim/formations.js has the reins; its riders are put on them here)
  const alive = G.members.filter((a) => !a.dead);
  if (!alive.length) return;
  const elephants = G.kind === 'elephants';
  // a hostile one near: the charge (looked for twice a second; a group's ride never charges: FEAT-480)
  if (G.charge !== false && now >= (G.lookT ?? 0)) {
    G.lookT = now + 0.5;
    const lead = alive.find((a) => a.rider && !a.rider.dead) ?? alive[0];
    let best = null;
    for (const m of foes(sim, G)) {
      const d = hd(m.p, lead.p);
      if (d < (elephants ? 50 : 70) && (!best || d < best.d)) best = { m, d };
    }
    if (best && G.mode === 'patrol') {
      G.mode = 'charge';
      G.chargeT = now;
      (w.events ??= []).push({ type: 'cavalryCharge', pos: lead.p.slice(), time: now, name: G.kind });
      emitSound(w, { pos: lead.p.slice(), loudness_dB: elephants ? 100 : 90, kind: elephants ? 'trumpet' : 'shout', source: lead });
      if (elephants) w.events.push({ type: 'trumpet', pos: lead.p.slice(), time: now, name: 'elephant' });
    }
    G.target = best?.m ?? null;
    if (!best && G.mode !== 'patrol' && now - (G.chargeT ?? 0) > 4) G.mode = 'patrol';
  }
  alive.forEach((a, i) => stepMember(sim, G, a, i, alive, dt, now));
}

/** One animal of the group, a step: its orders (a gait, the reins), what it does to whoever it reaches. */
function stepMember(sim, G, a, i, alive, dt, now) {
  const w = sim.world;
  const S = SPECIES[a.species];
  const sz = a.size ?? 1;
  // (a group's ridden elephant as a war elephant here: a fire panics it, it goes on without its mahout; FEAT-480)
  const elephants = G.kind === 'elephants' || (G.kind === 'ride' && a.species === 'elephant');
  const R = (a.ride ??= { gear: 0, v: 0, spook: null, rearT: -9 });
  a.bodyH = S.shoulder * 0.72 * sz;
  a.bodyC = [a.p[0], a.p[1] + a.bodyH, a.p[2]];
  // a rider-less horse (thrown, killed) runs loose: its own day again (sim/herds.js)
  if (!a.rider || a.rider.dead || a.rider.mount !== a) {
    if (!elephants && a.rider) dropRider(sim, a, a.rider, now, a.rider.dead ? null : 'fell');
    if (!elephants) return;
  }
  // fear: fire near; a shot close (a horse may throw its rider); an elephant panics at fire
  const fire = fireNear(sim, a.p, elephants ? 14 : 8);
  const boom = loudNoise(sim, a);
  const spook = fire ? { from: fire.p } : boom && boom.d < 25 && !usedTo(G, boom, now) ? { from: boom.p } : null;
  if (elephants && fire && !a.amok) {
    const dx = a.p[0] - fire.p[0], dz = a.p[2] - fire.p[2];
    a.amok = { until: now + 20 + simRandom() * 10, dir: Math.atan2(dx, dz), swerveT: now };
    (w.events ??= []).push({ type: 'elephantAmok', pos: a.p.slice(), time: now, name: a.species }, { type: 'trumpet', pos: a.p.slice(), time: now, name: a.species });
    emitSound(w, { pos: a.p.slice(), loudness_dB: 104, kind: 'trumpet', source: a });
  }
  let goal = null, gear = 1;
  if (a.amok && now < a.amok.until) {
    // amok: away from the fire at its amble, swerving; whoever is in its way is trampled
    const M = a.amok;
    if (now >= M.swerveT) (M.swerveT = now + 2 + simRandom() * 2), (M.dir += (simRandom() - 0.5) * 1.6);
    const ahead = [a.p[0] + Math.sin(M.dir) * 10, a.p[1], a.p[2] + Math.cos(M.dir) * 10];
    if (ahead[0] < 3 || ahead[2] < 3 || ahead[0] > w.size[0] - 3 || ahead[2] > w.size[2] - 3) M.dir += Math.PI * 0.75;
    goal = ahead;
    gear = 4;
    trample(sim, a, now, true);
  } else {
    a.amok = null;
    const T = G.target;
    if (G.mode === 'charge' && T && !T.dead) {
      if (elephants) {
        goal = T.p;
        gear = hd(a.p, T.p) < 30 ? 4 : 2;
        trample(sim, a, now, false, G);
      } else knightCharge(sim, G, a, T, dt, now, (g, k) => ((goal = g), (gear = k)));
    } else {
      // the route: the first of them leads along it; the rest each keep their place behind
      a.lance = a.lance === false ? false : 'up';
      a.joust = null;
      if (i === 0) {
        const P = G.pts[G.leg % G.pts.length];
        if (hd(a.p, P) < 3) G.leg = (G.leg + 1) % G.pts.length;
        goal = G.pts[G.leg % G.pts.length];
        gear = G.pts.length > 1 ? 1 : hd(a.p, goal) > 3 ? 1 : 0;
      } else {
        const L = alive[0];
        const fwd = [Math.sin(L.yaw ?? 0), Math.cos(L.yaw ?? 0)];
        // (a group's ride, FEAT-480: its gap, and abreast in a line formation: G.gap, G.abreast)
        const line = G.abreast != null;
        const row = line ? 0 : elephants || G.kind === 'ride' ? i : Math.ceil(i / 2), col = line ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) : elephants || G.kind === 'ride' ? 0 : i % 2 ? 1 : -1;
        const gap = G.gap ?? (elephants ? 7.5 : 3.8), across = line ? G.abreast : 0.9;
        const slot = [L.p[0] - fwd[0] * row * gap - fwd[1] * col * across, L.p[1], L.p[2] - fwd[1] * row * gap + fwd[0] * col * across];
        const d = hd(a.p, slot);
        // (ahead of its place: it waits; behind: it hurries)
        const ahead = (slot[0] - a.p[0]) * fwd[0] + (slot[2] - a.p[2]) * fwd[1];
        goal = d < 0.8 ? [a.p[0] + fwd[0], a.p[1], a.p[2] + fwd[1]] : slot;
        gear = d < 0.8 ? (L.ride?.gear ?? 1) : ahead < 0 ? 0 : Math.min(4, (L.ride?.gear ?? 1) + (d > 6 ? 2 : 1));
        if (d < 0.8 && (L.speed ?? 0) < 0.1) gear = 0;
      }
    }
  }
  // the reins: towards the goal
  let turn = 0;
  if (goal) {
    const want = Math.atan2(goal[0] - a.p[0], goal[2] - a.p[2]);
    turn = Math.max(-1, Math.min(1, wrap(want - (a.yaw ?? 0)) * 2));
    if (Math.abs(wrap(want - (a.yaw ?? 0))) > 1.2 && gear > 2) gear = 2; // (round a sharp turn slower)
  }
  const r = rideHorse(sim, a, { gear, turn }, dt, elephants ? null : spook);
  if (r.thrown && a.rider && !a.rider.dead) dropRider(sim, a, a.rider, now, 'thrown');
}

/** A knight's charge: at a gallop, lance couched; the hit; then about and at him with the sword. */
function knightCharge(sim, G, a, T, dt, now, order) {
  const w = sim.world;
  const m = a.rider;
  const d = hd(a.p, T.p);
  const K = (a.joust ??= { phase: a.lance === false ? 'sword' : 'lance', t0: now });
  if (K.phase === 'lance') {
    a.lance = d < 45 ? 'couched' : 'up';
    order(T.p, 4);
    if (d < 2.4 && (a.speed ?? 0) > 4) {
      hit(sim, m, T, 70, 'lance', now, 2.5);
      a.lance = false; // (broken on him)
      K.phase = 'past';
      K.past = [a.p[0] + Math.sin(a.yaw) * 18, a.p[1], a.p[2] + Math.cos(a.yaw) * 18];
    }
    if (now - K.t0 > 25) K.phase = 'sword';
    return;
  }
  if (K.phase === 'past') {
    // on past him, then about
    order(K.past, 3);
    if (hd(a.p, K.past) < 4 || now - K.t0 > 30) K.phase = 'sword';
    return;
  }
  // the sword: alongside him (his right side to the man), slowly, cutting
  const side = [Math.cos(a.yaw ?? 0), -Math.sin(a.yaw ?? 0)];
  const g = [T.p[0] + side[0] * 1.2, T.p[1], T.p[2] + side[1] * 1.2];
  order(g, d > 8 ? 3 : d > 3 ? 2 : 1);
  m.swordT ??= 0;
  if (d < 2.8 && now >= m.swordT) {
    m.swordT = now + 1.3;
    m.anim = 'horseSword';
    m.swingT = now;
    hit(sim, m, T, 30, 'sword', now, 0.8);
  }
  defendAgainst(sim, a, T);
}

/** A blow from the saddle (or under an elephant): you hit; a man hurt and knocked off his feet a while. */
function hit(sim, by, T, dmg, weapon, now, stun) {
  const w = sim.world;
  if (T.isPlayer) (w.playerHits ??= []).push({ zone: weapon === 'trample' ? 'legs' : 'torso', time: now, from: by?.p?.slice() ?? null, weapon, down: weapon !== 'sword' });
  else {
    if (sim.ai?.damage) sim.ai.damage(T, dmg);
    else T.health = (T.health ?? 100) - dmg;
    T.stunnedUntil = Math.max(T.stunnedUntil ?? 0, now + stun);
  }
  (w.events ??= []).push({ type: weapon === 'trample' ? 'trampled' : 'mountedHit', pos: T.p.slice(), time: now, name: weapon });
}

/** An elephant's feet: whoever is under its front (a foe in a charge; anyone at all when it runs amok). */
function trample(sim, a, now, anyone, G = null) {
  const w = sim.world;
  if ((a.speed ?? 0) < 1) return;
  const sz = a.size ?? 1, sh = SPECIES[a.species].shoulder * sz;
  const front = onAnimal(a, [0, 0, 0.25 * SPECIES[a.species].shoulder]);
  const victims = anyone ? [...(w.enemies ?? []), ...(playerNow(sim) ? [playerNow(sim)] : [])] : G ? foes(sim, G) : [];
  for (const m of victims) {
    if (m.dead || m.mount === a || (m.trampledT ?? -9) > now - 1.5) continue;
    if (hd(m.p, front) < 0.4 * sh && Math.abs(m.p[1] - a.p[1]) < 1.5) {
      m.trampledT = now;
      hit(sim, a.rider ?? null, m, 85, 'trample', now, 3);
    }
  }
}

/** A rider off his horse: thrown (hurt, stunned: then on foot), fallen (his horse killed), killed. */
function dropRider(sim, a, m, now, why) {
  const w = sim.world;
  const at = a.rider === m ? dismountHorse(a) : onAnimal(a, [1.1, 0, 0]);
  if (a.riders) a.riders = a.riders.map((x) => (x === m ? null : x));
  a.rider = a.riders?.find((x) => x && !x.dead) ?? null;
  a.lance = false;
  m.mount = null;
  m.unmounted = true;
  m.p = [at[0], at[1], at[2]];
  m.anim = null;
  m.moving = false;
  if (why === 'thrown' || why === 'fell') {
    m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, now + 2.5);
    if (sim.ai?.damage) sim.ai.damage(m, 12);
    else m.health = (m.health ?? 100) - 12;
    m.state = 'patrol';
    (w.events ??= []).push({ type: 'thrownFromHorse', pos: m.p.slice(), time: now, name: m.name ?? 'knight' });
  }
}

/** Its riders, where they sit or stand on it, turned with it; their clips. */
function placeRiders(sim, a, now) {
  const seats = seatsOf(a);
  for (let k = 0; k < (a.riders?.length ?? 0); k++) {
    const m = a.riders[k];
    if (!m) continue;
    if (m.dead) {
      // killed in the saddle, the howdah: he falls
      dropRider(sim, a, m, now, null);
      continue;
    }
    if (m.mount !== a) continue;
    // (the kit's seats, FEAT-480: each where the animal's bones carry it, sim/animalRide.js)
    const P = seatPlace(a, k);
    if (P) {
      m.p = P.root;
      m.yaw = P.yaw;
      m.moving = false;
      m.speed = 0;
      m.state = 'mounted';
      m.anim = P.anim;
      m.animPhase = null;
      continue;
    }
    const q = seats[Math.min(k, seats.length - 1)];
    const p = onAnimal(a, q);
    const horse = a.species === 'horse';
    m.p = [p[0], p[1] - (horse ? SEAT_DROP : 0), p[2]];
    m.yaw = a.yaw ?? 0;
    m.moving = false;
    m.speed = 0;
    m.state = 'mounted';
    if (horse) {
      const swinging = (m.swingT ?? -9) > now - 0.9;
      // (a horse archer's draw as he passes, or back over the rump: sim/formations.js m.bowT)
      m.anim = swinging ? 'horseSword' : a.lance === 'couched' ? 'horseLance' : (m.bowT ?? -9) > now - 1.1 ? (m.bowBack ? 'horseBowBack' : 'horseBow') : 'horseRide';
      m.animPhase = null;
    } else m.anim = m.archer && (m.loosedT ?? -9) > now - 0.6 ? 'shoot' : m.archer && a.cavTarget ? 'aim' : 'idle';
  }
  // the archers in a howdah: at whoever the group charges, now and then
  if (a.species !== 'horse' && a.riders) {
    const G = (sim.world.mounts ?? []).find((g) => g.members.includes(a));
    const T = G?.mode === 'charge' ? G.target : null;
    a.cavTarget = T;
    for (const m of a.riders) {
      if (!m || m.dead || !m.archer || !T || T.dead) continue;
      const d = hd(m.p, T.p);
      if (d > 45 || now < (m.loosedT ?? -9) + 2.5) continue;
      m.loosedT = now + simRandom() * 0.5;
      m.yaw = Math.atan2(T.p[0] - m.p[0], T.p[2] - m.p[2]);
      const from = [m.p[0], m.p[1] + 1.5, m.p[2]];
      if (T.isPlayer) {
        if (simRandom() < 0.35) (sim.world.playerHits ??= []).push({ zone: 'torso', time: now, from, weapon: 'arrow' });
      // (over the others in the howdah, not through them: the king beside him was shot dead in it)
      } else shoot(sim, from, [T.p[0] - from[0], T.p[1] + 1.2 - from[1], T.p[2] - from[2]], { shooter: m, weapon: 'arrow', range: 50, ignore: (e) => e.mount === a || a.riders.includes(e) });
    }
  }
}
