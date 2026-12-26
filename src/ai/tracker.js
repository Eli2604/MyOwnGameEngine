import RULES from '../files/rules/tracking.json' with { type: 'json' };
import { trackStep, readable, readSigns } from '../sim/tracking.js';

/**
 * A lone agent's own tracking order (FEAT-338, WP-TRACK2): a man outside a squad (a guard, a scout, a hunter; a squad's
 * men follow their team's tracker, ai/squad.js; the dogs have theirs, sim/dogs.js commandDog 'track') set on the signs
 * someone left, following them through the tracking core (sim/tracking.js trackStep: what he reads by his skill tree's
 * Tracking, casting round where they are lost if he has the node) to their end. Numbers: tracking.json `order`.
 *
 *   orderTrack(e, { target, from, sources, run }, now)   set him on: whom he is after (a man, 'player'; none: anyone not
 *                     his side), where to take up the signs (else where he stands), which sources (else all he reads),
 *                     at a run. false: he reads none of them.
 *   cancelTrack(e)    called off.
 *   trackOrderStep(host, e, dt, seesTarget)   each step (ai/enemies.js EnemyAI: host.path, host.move, host.world):
 *                     true while the order holds; ends with e.trackResult { why: 'found' | 'end' | 'lost' | 'none',
 *                     p, who, t } and a w.events 'trackEnd'. found: within `found` m of the one he was after (or the
 *                     last sign's maker), or seesTarget; end: the signs end and he cannot cast; lost: cast round
 *                     `giveUp` s without them; none: no signs where he took them up.
 *
 * e.trackOrder: { target, from, sources, run, t0, phase ('go' to from | 'on'), goal, lostT, who, nextT }.
 *
 * Ordered from outside (WP-TRACK2 follow-up): the scene (the Enemies object's Tracking fields: e.trackSpec, run by
 * sceneTrackStep), the assistant (trackOrder) and the editor's outliner (🐾 Track…) all through startTrack:
 *
 *   trackTarget(w, who, player)          whom 'player' / 'you' / a name means in the world: 'player', a man, a dog or a
 *                     beast by its name (case aside), or null.
 *   trackFrom(sim, e, target)            where he takes up the signs: the nearest of the target's he reads within
 *                     `seek` m (tracking.json order), or null: none.
 *   startTrack(sim, e, { target, run, from }) → { ok, why?, from }   set him on (from: trackFrom's else where he stands).
 *   sceneTrackStep(host, e)              the scene's order (e.trackSpec { who, after, run }): after `after` s, set on
 *                     the signs of whom it names; none yet, again every `retry` s.
 */
const O = RULES.order;

export function orderTrack(e, { target = null, from = null, sources = null, run = false } = {}, now = 0) {
  if (!e || !readable(e, sources ?? undefined).length) return false;
  e.trackOrder = { target, from: Array.isArray(from) ? from.slice() : null, sources, run: !!run, t0: now, phase: from ? 'go' : 'on', goal: null, lostT: null, who: null, nextT: now };
  e.track = { target: target ?? undefined };
  e.trackResult = null;
  return true;
}

export function trackTarget(w, who, player = null) {
  const s = String(who ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'player' || s === 'you' || s === 'me') return 'player';
  const named = (x) => !x.dead && String(x.name ?? x.id ?? '').trim().toLowerCase() === s;
  return (w?.enemies ?? []).find(named) ?? (w?.dogs ?? []).find(named) ?? (w?.animals ?? []).find(named) ?? (player && named(player) ? 'player' : null);
}

export function trackFrom(sim, e, target) {
  if (!target) return null;
  let best = null, bd = Infinity;
  for (const g of readSigns(sim, e, { r: O.seek, target })) {
    const d = flat(g.p, e.p);
    if (d < bd) (bd = d), (best = g);
  }
  return best ? best.p.slice() : null;
}

export function startTrack(sim, e, { target = null, run = false, from } = {}) {
  if (!e || e.dead) return { ok: false, why: 'no one' };
  if (!readable(e).length) return { ok: false, why: 'he reads no signs (his skill tree has no Tracking, nor his own tracking)' };
  const at = from !== undefined ? from : trackFrom(sim, e, target);
  orderTrack(e, { target, from: at, run }, sim.world.time ?? 0);
  return { ok: true, from: at };
}

export function sceneTrackStep(host, e) {
  const S = e.trackSpec;
  const w = host.world, now = w.time ?? 0;
  S.t0 ??= now;
  if (now - S.t0 < (S.after ?? 0) || now < (S.nextT ?? -Infinity)) return;
  const target = trackTarget(w, S.who, host.player);
  if (!target || target === e) return void (e.trackSpec = null); // (no one of that name: the order dropped)
  const from = trackFrom(host.sim, e, target);
  if (!from) return void (S.nextT = now + O.retry); // (none of his signs near yet)
  e.trackSpec = null;
  startTrack(host.sim, e, { target, run: !!S.run, from });
}

export function cancelTrack(e) {
  if (!e?.trackOrder) return;
  e.trackOrder = null;
  e.route = e.goal = null;
}

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Where the one he is after is now (a man; you: the host's player), or null. */
function targetAt(host, T) {
  if (!T) return null;
  if (T === 'player' || T.isPlayer) return host.player?.p ?? (T.p ?? null);
  return T.dead ? null : T.p ?? null;
}

function finish(host, e, why) {
  const w = host.world;
  const o = e.trackOrder;
  e.trackResult = { why, p: e.p.slice(), who: o.who ?? o.target ?? null, t: w.time ?? 0 };
  (w.events ??= []).push({ type: 'trackEnd', pos: e.p.slice(), time: w.time ?? 0, why, name: 'enemy' });
  e.trackOrder = null;
  e.route = e.goal = null;
  e.state = 'patrol';
  e.urgent = false;
  e.repath = 0;
  return false;
}

export function trackOrderStep(host, e, dt, seesTarget = false) {
  const w = host.world, sim = host.sim, now = w.time ?? 0;
  const o = e.trackOrder;
  if (!o) return false;
  e.state = 'investigate';
  e.urgent = o.run;
  // found: the one he was after in sight, or close
  const at = targetAt(host, o.target ?? o.who);
  if (seesTarget || (at && flat(at, e.p) < O.found)) return finish(host, e, 'found');
  if (o.phase === 'go') {
    if (flat(o.from, e.p) > O.arrive) {
      if (!o.goal || e.repath <= 0) {
        o.goal = o.from.slice();
        e.route = host.path(e.p, o.goal, 1500) ?? [o.goal.slice()];
        e.repath = 3;
      }
    } else {
      o.phase = 'on';
      o.goal = null;
    }
  }
  if (o.phase === 'on' && now >= o.nextT && (!o.goal || flat(o.goal, e.p) < O.arrive)) {
    o.nextT = now + O.think;
    const r = trackStep(sim, e, { target: o.target ?? undefined, sources: o.sources ?? undefined });
    if (r.state === 'on') {
      o.lostT = null;
      o.who = r.sign?.who ?? o.who;
      o.goal = r.goal.slice();
      e.route = [[r.goal[0], e.p[1], r.goal[2]]];
    } else if (r.state === 'lost') {
      o.lostT ??= now;
      if (now - o.lostT > O.giveUp) return finish(host, e, 'lost');
      if (r.goal) {
        o.goal = r.goal.slice();
        e.route = host.path(e.p, o.goal, 800) ?? [o.goal.slice()];
      } else o.goal = null;
    } else return finish(host, e, r.state === 'none' ? 'none' : 'end');
  }
  e.goal = o.goal;
  if (e.route?.length) host.move(e, dt, (o.run ? O.run : O.walk) * (e.speedFactor ?? 1));
  else e.moving = false;
  // (his way, for those who follow him in file: ai/enemies.js trailPoint)
  const tr = (e.trail ??= []);
  const last = tr[tr.length - 1];
  if (!last || flat(last, e.p) > 0.25) {
    tr.push(e.p.slice());
    if (tr.length > 120) tr.shift();
  }
  return true;
}
