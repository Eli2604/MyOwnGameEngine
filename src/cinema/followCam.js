/**
 * A camera that rides with something in flight (user, 2026-11-28: "A camera can follow a bullet,
 * a drone, ..."): a round (a visible one, sim/camRound.js), a grenade, a 40 mm grenade, a rocket,
 * an arrow (w.projectiles: sim/explosions.js), a drone (a soldier's, in the air: e.droneP, written
 * by render/enemies.js). Pure logic (test/followCam.test.js): the walker's view in Play (walk/
 * walk.js: F7 the next shot, F8 what is in the air), a film camera (cinema/rig.js subjectsOf lists
 * them as subjects: 'bullet', 'grenade', 'rocket', 'arrow', 'drone') and the Story (an action:
 * story/runner.js followCam) use it.
 *
 *  - It sits behind the thing along its way (back m, up m), looking ahead along it; a drone is
 *    followed from behind and above.
 *  - The world runs slowed while it rides (speed: FOLLOW_SPEEDS; a round by default at 0.03, the
 *    rest at 0.3; 1: real time), and comes back to real time when it lands or hits.
 *  - When it lands, hits or is gone the camera lingers a moment on the spot (linger s, real time),
 *    then it is done and the view goes back to where it was.
 */

export const FOLLOW_SPEEDS = { real: 1, half: 0.5, slow: 0.3, slower: 0.1, bullet: 0.03, crawl: 0.01 };
export const FOLLOW_KINDS = ['bullet', 'grenade', 'gl', 'rocket', 'arrow', 'drone'];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/** What a projectile of the world is to the follow cam. */
export function kindOfProjectile(g) {
  const t = g.type ?? 'grenade';
  if (t === 'rocket') return g.gl ? 'gl' : 'rocket';
  if (t === 'arrow') return 'arrow';
  if (t === 'grenade' || t === 'flash' || t === 'gas' || t === 'smoke' || t === 'stone') return 'grenade';
  return null;
}

/**
 * The things in flight a camera can follow, nearest first from `from` (if given): [{ kind, key,
 * label, p, v, get }] — get() gives { p, v, landed } now (null: gone).
 */
export function followables(w, from = null) {
  const out = [];
  if (!w) return out;
  for (const r of w.camRounds ?? []) {
    if (r.arrived) continue;
    out.push({ kind: 'bullet', key: 'r' + r.id, label: 'A round in flight', p: r.p, v: r.v, get: roundGetter(w, r) });
  }
  for (const g of w.projectiles ?? []) {
    const kind = kindOfProjectile(g);
    if (!kind || g.resting) continue;
    out.push({ kind, key: 'g' + w.projectiles.indexOf(g), label: { grenade: 'A grenade', gl: 'A 40 mm grenade', rocket: 'A rocket', arrow: 'An arrow' }[kind], p: g.p, v: g.v, get: projectileGetter(w, g) });
  }
  for (const e of w.enemies ?? []) {
    if (!e.droneP || e.dead) continue;
    out.push({ kind: 'drone', key: 'd' + (e.unit ?? '') + (e.squad ?? ''), label: 'A drone', p: e.droneP, v: [0, 0, 0], get: droneGetter(e) });
  }
  if (from) out.sort((a, b) => len([a.p[0] - from[0], a.p[1] - from[1], a.p[2] - from[2]]) - len([b.p[0] - from[0], b.p[1] - from[1], b.p[2] - from[2]]));
  return out;
}
function roundGetter(w, r) {
  return () => {
    if (!(w.camRounds ?? []).includes(r)) return null;
    return { p: r.p.slice(), v: r.v.slice(), landed: r.arrived };
  };
}
function projectileGetter(w, g) {
  return () => {
    if (!w.projectiles.includes(g) || g.gone) return null;
    return { p: g.p.slice(), v: (g.v ?? [0, 0, 0]).slice(), landed: !!g.resting };
  };
}
function droneGetter(e) {
  let last = null;
  return () => {
    if (!e.droneP || e.dead) return null;
    const p = e.droneP.slice();
    const v = last ? [(p[0] - last[0]) * 30, (p[1] - last[1]) * 30, (p[2] - last[2]) * 30] : [0, 0, 0];
    last = p;
    return { p, v, landed: false, drone: true };
  };
}

/** The first followable of a kind ('any': the nearest of all). */
export function pickFollowable(w, kind = 'any', from = null) {
  const all = followables(w, from);
  return (kind === 'any' ? all[0] : all.find((f) => f.kind === kind)) ?? null;
}

/**
 * Start riding with a target ({ kind, get }). o: { speed (× real time), back (m), up (m), linger (s) }.
 */
export function startFollow(target, o = {}) {
  const bullet = target.kind === 'bullet';
  return {
    target,
    kind: target.kind,
    speed: o.speed ?? (bullet ? FOLLOW_SPEEDS.bullet : target.kind === 'drone' ? FOLLOW_SPEEDS.real : FOLLOW_SPEEDS.slow),
    // (a round: close behind, a little up and to its right, so it is seen in three-quarter with its
    // trail across the picture; from 0.55 m straight behind it was a few pixels and its trail ran
    // under the camera as a thin vertical line)
    back: o.back ?? (bullet ? 0.16 : target.kind === 'drone' ? 3.5 : 1.6),
    up: o.up ?? (bullet ? 0.035 : target.kind === 'drone' ? 1.6 : 0.35),
    side: o.side ?? (bullet ? 0.055 : 0),
    ahead: bullet ? 1.2 : 4,
    linger: o.linger ?? 1.2,
    t: 0,
    endT: 0,
    dir: null,
    lastP: null,
    pos: null,
    look: null,
    ended: false,
    done: false,
  };
}

/** pos and look from the target at p along F.dir: behind it, up, to its right (across its way, level), looking ahead. */
function frame(F, p) {
  const d = F.dir;
  const hl = Math.hypot(d[0], d[2]) || 1;
  const rx = -d[2] / hl, rz = d[0] / hl, sd = F.side ?? 0;
  F.pos = [p[0] - d[0] * F.back + rx * sd, p[1] - d[1] * F.back + F.up, p[2] - d[2] * F.back + rz * sd];
  const A = F.ahead ?? 4;
  F.look = [p[0] + d[0] * A, p[1] + d[1] * A, p[2] + d[2] * A];
}
/**
 * The camera put again where the target is now, after the world has stepped (main.js, after
 * sim.advance): stepFollow runs before the step, and a round slowed to ×0.03 still goes 0.4 m a
 * frame at 60 fps (more at a lower rate), so from 0.2 m behind it was out of the picture ahead and
 * only its trail was seen. { pos, look } or null (nothing to follow, landed: as stepFollow left it).
 */
export function reframe(F) {
  if (!F || F.done || F.ended || !F.dir) return null;
  const s = F.target.get();
  if (!s || s.landed) return null;
  frame(F, s.p);
  return { pos: F.pos, look: F.look };
}

/**
 * The camera moved on by dt (real time): { pos, look, timeScale, done, ended }. pos sits behind the
 * target along its heading (smoothed so a tumbling grenade does not whip the view round), look ahead.
 */
export function stepFollow(F, dt) {
  F.t += dt;
  const s = F.done ? null : F.target.get();
  if (s && !s.landed) {
    const sp = len(s.v);
    let d = sp > 0.5 ? [s.v[0] / sp, s.v[1] / sp, s.v[2] / sp] : F.dir ?? [0, 0, -1];
    // (a drone: from behind and above, level; the rest along their way, eased)
    if (s.drone) {
      const h = Math.hypot(d[0], d[2]) || 1;
      d = sp > 0.5 ? [d[0] / h, 0, d[2] / h] : F.dir ?? [0, 0, -1];
    }
    if (F.dir) {
      const k = Math.min(1, dt * (F.kind === 'bullet' ? 30 : 6));
      d = [F.dir[0] + (d[0] - F.dir[0]) * k, F.dir[1] + (d[1] - F.dir[1]) * k, F.dir[2] + (d[2] - F.dir[2]) * k];
      const l = len(d) || 1;
      d = [d[0] / l, d[1] / l, d[2] / l];
    }
    F.dir = d;
    F.lastP = s.p;
    frame(F, s.p);
    return { pos: F.pos, look: F.look, timeScale: F.speed, done: false, ended: false };
  }
  // landed, hit or gone: the camera stays and looks at the spot, the world back to real time
  if (!F.ended) {
    F.ended = true;
    if (s?.p) F.lastP = s.p;
  }
  F.endT += dt;
  if (F.lastP && F.pos) F.look = F.lastP.slice();
  if (F.endT >= F.linger) F.done = true;
  const ease = Math.min(1, F.endT / Math.max(0.2, F.linger * 0.5));
  return { pos: F.pos, look: F.look, timeScale: F.speed + (1 - F.speed) * ease, done: F.done, ended: true };
}
