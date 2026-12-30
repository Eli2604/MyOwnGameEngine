/**
 * Cameras before they go in: a squad whose objective (its threat, or the place it is sent to look
 * at) is watched by the cameras of a hostile side (sim/surveil.js) deals with them first, out of
 * their view where it can:
 *
 *  - the power: if a cabinet feeds the cameras watching the way in (and, with them, the lights),
 *    one man goes to it and switches it off (a man with wire cutters cuts its main cable instead);
 *  - the cameras left: each plain or vandal-proof one shot from a spot outside its view (behind or
 *    beside it, in sight of it, a rifle's easy reach); an armoured one has its cable cut by the
 *    man with the cutters, where it reaches its cabinet;
 *  - meanwhile the others hold (the squad's threat stashed and given back when it is done; they
 *    come under fire or see the enemy: the drill is dropped and the fight is on).
 *
 *   entryPlan(w, side, goal, from)   what to do: [{ do: 'power' | 'shoot' | 'cable', at, cab?, cam? }]
 *   stepDarken(sim, sq, dt)          the drill, each step (sim/surveil.js calls it)
 */
import { hostile } from './sides.js';
import { sightLine } from './perception.js';
import { handKind } from './weapons.js';
import { cameraState, cabinetLive, inCameraSweep, switchCabinet, cutCable } from '../sim/surveil.js';

export const DARK = { near: 40, rings: [9, 13, 18], fireEvery: 0.5, maxRounds: 12, act: { power: 2.5, cable: 5 }, giveUp: 60, again: 45 };

const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const fit = (m) => !m.dead && !m.down && !m.crawling && m.canFire !== false;
const head = (p) => [p[0], p[1] + 1.6, p[2]];
const seenByAny = (cams, p) => cams.some((c) => inCameraSweep(c, head(p)));

/** A spot from which camera c can be shot and does not see the shooter (nearest `from`), or null. */
export function shootingSpot(w, c, from, cams, ground, free = null) {
  let best = null, bd = Infinity;
  for (const r of DARK.rings)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      let p = [c.p[0] + Math.cos(a) * r, ground, c.p[2] + Math.sin(a) * r];
      if (p[0] < 0.6 || p[2] < 0.6 || p[0] > w.size[0] - 0.6 || p[2] > w.size[2] - 0.6) continue;
      if (free) {
        p = free(p);
        if (!p) continue;
      }
      if (seenByAny(cams, p)) continue;
      if (!sightLine(w, head(p), c.p).clear) continue;
      const d = d2(p, from);
      if (d < bd) (bd = d), (best = p);
    }
  return best;
}

/**
 * What a squad of `side` going for `goal` from `from` does about the cameras there (null: none):
 * { cams, tasks }. o.free(p) → a reachable spot near p or null (the squad's grid).
 */
export function entryPlan(w, side, goal, from, o = {}) {
  const cams = (w.cctvs ?? []).filter((c) => hostile(side, c.side ?? 'red') && cameraState(c).up && d2(c.p, goal) < DARK.near);
  if (!cams.length) return null;
  const ground = o.ground ?? from[1];
  const tasks = [];
  let left = cams;
  // the power: the cabinet that feeds the most of them
  const byCab = new Map();
  for (const c of cams) if (c.cab && cabinetLive(c.cab)) byCab.set(c.cab, (byCab.get(c.cab) ?? 0) + 1);
  const cab = [...byCab].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (cab) {
    let at = [cab.p[0] + cab.front[0] * 0.8, ground, cab.p[2] + cab.front[2] * 0.8];
    if (o.free) at = o.free(at) ?? at;
    tasks.push({ do: 'power', cab, at, exposed: seenByAny(cams, at) });
    left = cams.filter((c) => c.cab !== cab);
  }
  for (const c of left) {
    if (c.hardening === 'armoured') {
      const L = c.cables?.power ?? c.cables?.data;
      if (!L) continue;
      let at = [L.b[0], ground, L.b[2]];
      if (o.free) at = o.free(at) ?? at;
      tasks.push({ do: 'cable', cam: c, at, cut: L.b.slice() });
      continue;
    }
    const at = shootingSpot(w, c, from, cams, ground, o.free);
    if (at) tasks.push({ do: 'shoot', cam: c, at });
  }
  return tasks.length ? { cams, tasks } : null;
}

const weaponOf = (m) => {
  const k = handKind(m);
  // (the compact 9 mm secondary in his hands: its own round, 'secondary'; WP-SIDEARM)
  if (k === 'carbine' && m.weapon === 'secondary') return 'secondary';
  return ['rifle', 'carbine', 'mg', 'marksman', 'shotgun', 'pistol'].includes(k) ? k : 'rifle';
};
function pickMan(sq, T) {
  let best = null, bd = Infinity;
  for (const m of sq.members()) {
    if (!fit(m)) continue;
    if (T.do === 'cable' && !m.kit?.cutters) continue;
    const d = d2(m.p, T.at);
    if (d < bd) (bd = d), (best = m);
  }
  return best;
}

function finish(sq, D, words) {
  for (const m of sq.members()) if (m.darkening) m.darkening = null;
  sq.darken = null;
  sq.darkenDone = (sq.darkenDone ?? 0) + 1;
  if (D.threat && !sq.threat) {
    sq.threat = D.threat;
    sq.navAge = Infinity;
  }
  if (words && D.who) sq.say?.(D.who, `${sq.unit}, ${words}`, 'order');
}

export function stepDarken(sim, sq, dt) {
  const H = sq.host;
  const w = sim.world;
  const side = H?.side;
  if (!side || !sq.members) return false;
  const al = sq.members().filter((m) => !m.dead);
  if (!al.length) return false;
  let D = sq.darken;
  if (!D) {
    if (sq.seen?.length) return false;
    if (sq.darkenT != null && sq.time - sq.darkenT < DARK.again) return false;
    const goal = sq.threat ?? sq.inv?.p;
    if (!goal) return false;
    sq.darkenT = sq.time;
    const from = al[0].p;
    const free = sq.nearestFree && sq.cellPos ? (p) => {
      const k = sq.nearestFree(p[0], p[2], p[1]);
      return k >= 0 ? sq.cellPos(k) : null;
    } : null;
    const plan = entryPlan(w, side, goal, from, { free });
    if (!plan) return false;
    D = sq.darken = { tasks: plan.tasks, k: 0, phase: 'go', t: 0, threat: sq.threat, who: null, rounds: 0, fireT: 0 };
    // (they hold meanwhile: the threat given back when it is done)
    sq.threat = null;
    sq.say?.(al[0], `${sq.unit}, cameras on the objective, ${plan.tasks[0].do === 'power' ? 'cutting the power first' : 'taking them out first'}`, 'order');
  }
  // contact: no more of this
  if (sq.seen?.length) {
    finish(sq, D, null);
    return false;
  }
  const T = D.tasks[D.k];
  if (!T) {
    finish(sq, D, "cameras are down, moving in");
    return false;
  }
  // (done by now: another task did it, or it is no longer up)
  const done = T.do === 'power' ? !cabinetLive(T.cab) : !cameraState(T.cam).up;
  if (done) {
    D.k++;
    D.phase = 'go';
    D.t = 0;
    D.who = null;
    return true;
  }
  let m = D.who;
  if (!m || !fit(m)) {
    m = D.who = pickMan(sq, T);
    if (!m) {
      D.k++;
      return true;
    }
    D.phase = 'go';
    D.t = 0;
    m.darkening = T;
    sq.follow(m, sq.route(m.p, T.at, m, { links: false }), 'run', (q) => (q.arrived = true));
  }
  D.t += dt;
  if (D.phase === 'go') {
    const end = m.path?.[m.path.length - 1];
    if (end && d2(end, T.at) > 0.8) sq.follow(m, sq.route(m.p, T.at, m, { links: false }), 'run', (q) => (q.arrived = true));
    if ((m.arrived && !m.path) || d2(m.p, T.at) < 0.7) {
      D.phase = 'act';
      D.t = 0;
      m.path = null;
    } else if (D.t > DARK.giveUp) {
      D.k++;
      D.who = null;
      m.darkening = null;
    }
    return true;
  }
  // at it
  if (T.do === 'shoot') {
    const c = T.cam;
    m.yaw = Math.atan2(c.p[0] - m.p[0], c.p[2] - m.p[2]);
    m.aimAt = c.p.slice();
    m.anim = 'crouchAim';
    if ((D.fireT -= dt) <= 0) {
      D.fireT = DARK.fireEvery;
      D.rounds++;
      H.fire?.(m, c.p, weaponOf(m));
    }
    if (D.rounds >= DARK.maxRounds) {
      D.k++;
      D.who = null;
      D.rounds = 0;
      m.darkening = null;
    }
    return true;
  }
  m.anim = 'laserCut';
  if (D.t < (T.do === 'power' ? DARK.act.power : DARK.act.cable)) return true;
  m.anim = 'idle';
  if (T.do === 'power') {
    if (m.kit?.cutters && T.cab.main) cutCable(sim, [(T.cab.main.a[0] + T.cab.main.b[0]) / 2, T.cab.main.a[1], (T.cab.main.a[2] + T.cab.main.b[2]) / 2], 0.3, m);
    else switchCabinet(sim, T.cab, false, m);
    sq.say?.(m, `${sq.unit}, power's off`, 'order');
  } else cutCable(sim, T.cut, 0.4, m);
  m.darkening = null;
  D.k++;
  D.who = null;
  D.phase = 'go';
  return true;
}
