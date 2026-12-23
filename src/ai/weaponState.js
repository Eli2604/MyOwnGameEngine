/**
 * The weapon in a man's hands, as a thing with a state: the same rules for the AI (ai/soldier.js)
 * and for you (player/arms.js). Pure logic (no three.js; test/weaponState.test.js).
 *
 *  - Rounds: each shot takes one from the magazine and throws its spent case out of the ejection
 *    port (the caller makes the case a thing in the world: sim/brass.js ejectCase).
 *  - Spare magazines are counted one by one (spares: the rounds in each), so a part-used one put
 *    back in the pouch is still a part-used one.
 *  - The reload is an animation in phases (reloadPlan): the magazine released (it drops out and
 *    lies where it falls: sim/brass.js dropMag; on a tactical reload a part-used one goes back in
 *    the pouch instead), a new one drawn from the pouch, inserted, and, the gun empty, the bolt
 *    worked (the charging handle, the slide, the MG's cover and belt). Firing is held back until it
 *    is done. Its time is the weapon's (the base times the AI's clips have always had: operator/
 *    rig.js RELOAD_TIME, × the shotgun's, the pistol's, the MG's) × the man's experience
 *    (ai/experience.js reload) × what is fitted (ai/attachments.js handlingK).
 *  - A pump shotgun is loaded shell by shell from the loops: as many shells as it lacks.
 *  - The under-barrel launcher (ai/attachments.js GL) has its own round and its own reload.
 *  - A magazine on the ground can be picked up (pickUpMag): one more spare, with its rounds.
 */
import { attachEffects, handlingK, GL } from './attachments.js';

/**
 * Per gun: size (rounds), gap (s between rounds at its rate of fire), full (s: an empty reload, a
 * regular's), the phase shares of it (release, draw, insert, bolt), what the bolt is, the case
 * it ejects (sim/brass.js CASES) and its magazine (kg loaded, kg empty).
 */
export const GUN = {
  rifle: { size: 30, gap: 0.08, full: 2.8, phases: [0.14, 0.3, 0.28, 0.28], bolt: 'charging handle', case: 'c556', magKg: 0.49, emptyKg: 0.12 },
  carbine: { size: 30, gap: 0.075, full: 2.8, phases: [0.14, 0.3, 0.28, 0.28], bolt: 'charging handle', case: 'c556', magKg: 0.49, emptyKg: 0.12 },
  secondary: { size: 20, gap: 0.067, full: 2.8, phases: [0.15, 0.3, 0.27, 0.28], bolt: 'charging handle', case: 'c9', magKg: 0.3, emptyKg: 0.08 },
  pistol: { size: 15, gap: 0.2, full: 1.82, phases: [0.16, 0.34, 0.28, 0.22], bolt: 'slide', case: 'c9', magKg: 0.28, emptyKg: 0.07 },
  marksman: { size: 20, gap: 0.45, full: 2.8, phases: [0.14, 0.3, 0.28, 0.28], bolt: 'charging handle', case: 'c762', magKg: 0.72, emptyKg: 0.15 },
  mg: { size: 100, gap: 0.092, full: 4.48, phases: [0.2, 0.25, 0.35, 0.2], bolt: 'feed cover and belt', case: 'c762', magKg: 3.1, emptyKg: 0.35, belt: true },
  shotgun: { size: 7, gap: 0.9, full: 3.92, phases: [0, 0, 0.85, 0.15], bolt: 'pump', case: 'shell', magKg: 0.33, emptyKg: 0, tube: true, shell: 0.42 },
};
export const PHASES = ['release', 'draw', 'insert', 'bolt'];
/** What the AI's ARMS kinds are in GUN (ai/soldier.js ARMS: the secondary is the compact carbine). */
export const gunKey = (kind) => (GUN[kind] ? kind : kind === 'secondary' ? 'secondary' : 'rifle');

/**
 * The reload's phases for a gun: { phases: [{ name, at (s from the start) }], total (s), tactical }.
 * o.empty: the gun is dry (the bolt is worked at the end); o.tactical (not empty): a part-used
 * magazine goes back in the pouch; o.skillK: the man's experience (ai/experience.js reload, 1 a
 * regular's); o.attach: what is fitted (heavier, longer: a little slower); o.shells: a shotgun's
 * shells to load (default: what it lacks, o.have of its size).
 */
export function reloadPlan(kind, o = {}) {
  const G = GUN[gunKey(kind)];
  const k = (o.skillK ?? 1) * (o.attach ? handlingK(kind, o.attach) : 1);
  const empty = o.empty ?? true;
  if (G.tube) {
    // shell by shell (the AI's full reload took the old time: size shells and the pump)
    const n = Math.max(1, o.shells ?? G.size - (o.have ?? 0));
    const per = (G.full * G.phases[2]) / G.size;
    const phases = [];
    for (let i = 0; i < n; i++) phases.push({ name: 'insert', at: i * per * k, shell: i + 1 });
    let total = n * per * k;
    if (empty) {
      phases.push({ name: 'bolt', at: total });
      total += G.full * G.phases[3] * k;
    }
    return { phases, total, tactical: false, shells: n };
  }
  const [r, d, ins, b] = G.phases.map((f) => f * G.full * k);
  const phases = [
    { name: 'release', at: 0 },
    { name: 'draw', at: r },
    { name: 'insert', at: r + d },
  ];
  let total = r + d + ins;
  if (empty) {
    phases.push({ name: 'bolt', at: total });
    total += b;
  }
  return { phases, total, tactical: !empty && !!o.tactical };
}

/** The phases of a plan crossed after t0 up to t1 (s from its start; t0 < 0: from before it began), in order. */
export function phasesCrossed(plan, t0, t1) {
  return plan.phases.filter((p) => p.at > t0 && p.at <= t1);
}

/** The phase a reload is in at t (s from its start). */
export function phaseAt(plan, t) {
  let cur = plan.phases[0]?.name ?? 'release';
  for (const p of plan.phases) if (t >= p.at) cur = p.name;
  return t >= plan.total ? 'done' : cur;
}

/**
 * A gun in hand: { kind, size, mag (rounds in it), spares ([rounds] of each spare magazine),
 * reload (null | the plan under way), gl (the launcher: { rounds, loaded, reloadUntil } | null),
 * fx (attachEffects), shots }.
 */
export function newGun(kind, o = {}) {
  const key = gunKey(kind);
  const G = GUN[key];
  const fx = attachEffects(kind === 'secondary' ? 'secondary' : key, o.attach);
  const spares = Array.isArray(o.spares) ? o.spares.slice() : Array.from({ length: Math.max(0, o.mags ?? 4) }, () => G.size);
  return {
    kind: key,
    size: G.size,
    mag: Math.max(0, Math.min(G.size, o.mag ?? G.size)),
    spares,
    reload: null,
    gl: fx.gl ? { rounds: Math.max(0, fx.attach.glRounds - 1), loaded: fx.attach.glRounds > 0, reloadUntil: 0 } : null,
    attach: fx.attach,
    fx,
    shots: 0,
    skillK: o.skillK ?? 1,
  };
}

/** Rounds he has left for it (in it and the spares). */
export const roundsOf = (g) => g.mag + g.spares.reduce((s, r) => s + r, 0);
/** Can it fire now? '' if so, else why not: 'reloading' | 'empty'. */
export function whyNotFire(g) {
  if (g.reload) return 'reloading';
  if (g.mag <= 0) return 'empty';
  return '';
}

/** A round fired: { ok, why, case (its kind: sim/brass.js) }. Empty or reloading: nothing goes off. */
export function fireRound(g) {
  const why = whyNotFire(g);
  if (why) return { ok: false, why };
  g.mag--;
  g.shots++;
  return { ok: true, case: GUN[g.kind].case };
}

/**
 * Start a reload at time now: o.tactical keeps a part-used magazine (back in the pouch), else it
 * is dropped like an empty one (a speed reload). Returns the plan, or null: nothing to reload
 * (full, already reloading, no spare).
 */
export function beginReload(g, now, o = {}) {
  if (g.reload || g.mag >= g.size) return null;
  const G = GUN[g.kind];
  if (G.tube) {
    // shells from the loops: as many as it lacks, as many as there are
    const have = g.spares.reduce((s, r) => s + r, 0);
    if (have <= 0) return null;
    const plan = reloadPlan(g.kind, { empty: g.mag === 0, shells: Math.min(g.size - g.mag, have), skillK: o.skillK ?? g.skillK, attach: g.attach });
    g.reload = { start: now, plan, done: new Set(), tactical: false };
    return plan;
  }
  if (!g.spares.length) return null;
  const empty = g.mag === 0;
  const plan = reloadPlan(g.kind, { empty, tactical: o.tactical ?? true, skillK: o.skillK ?? g.skillK, attach: g.attach });
  // the fullest spare
  let idx = 0;
  for (let i = 1; i < g.spares.length; i++) if (g.spares[i] > g.spares[idx]) idx = i;
  g.reload = { start: now, plan, idx, done: new Set(), tactical: !empty && (o.tactical ?? true), old: null };
  return plan;
}

/**
 * The reload moved on to now: its phase events, in order. { type: 'magOut', rounds, kept } (kept:
 * back in the pouch; else it drops: the caller makes it a thing in the world), 'draw', 'magIn'
 * ({ rounds }), 'shell' (a shotgun's), 'bolt', 'done'.
 */
export function stepGun(g, now) {
  const ev = [];
  // the launcher's own reload
  if (g.gl?.reloadUntil && now >= g.gl.reloadUntil) {
    g.gl.reloadUntil = 0;
    g.gl.loaded = true;
    g.gl.rounds--;
    ev.push({ type: 'glLoaded' });
  }
  const R = g.reload;
  if (!R) return ev;
  const t = now - R.start;
  const G = GUN[g.kind];
  for (let i = 0; i < R.plan.phases.length; i++) {
    const p = R.plan.phases[i];
    if (R.done.has(i) || t < p.at) continue;
    R.done.add(i);
    if (p.name === 'release') {
      const rounds = g.mag;
      const kept = R.tactical && rounds > 0;
      R.old = { rounds, kept };
      g.mag = 0;
      ev.push({ type: 'magOut', rounds, kept });
    } else if (p.name === 'draw') ev.push({ type: 'draw' });
    else if (p.name === 'insert') {
      if (G.tube) {
        // one shell from the loops
        const j = g.spares.findIndex((r) => r > 0);
        if (j >= 0) {
          g.spares[j]--;
          if (g.spares[j] <= 0) g.spares.splice(j, 1);
          g.mag = Math.min(g.size, g.mag + 1);
          ev.push({ type: 'shell', rounds: g.mag });
        }
      } else {
        const idx = Math.min(R.idx, g.spares.length - 1);
        const rounds = idx >= 0 ? g.spares.splice(idx, 1)[0] : 0;
        g.mag = rounds;
        if (R.old?.kept) g.spares.push(R.old.rounds);
        ev.push({ type: 'magIn', rounds });
      }
    } else if (p.name === 'bolt') ev.push({ type: 'bolt', what: G.bolt });
  }
  if (t >= R.plan.total) {
    g.reload = null;
    ev.push({ type: 'done' });
  }
  return ev;
}

/** The reload broken off (a switch, a fall): what was drawn goes back; the old magazine is out if it was released. */
export function cancelReload(g) {
  const R = g.reload;
  if (!R) return;
  if (R.old?.kept && !GUN[g.kind].tube) {
    // (released, not yet in: the part-used one back in)
    if (g.mag === 0) g.mag = R.old.rounds;
  }
  g.reload = null;
}

/** A magazine picked up off the ground (its rounds): one more spare. A shotgun takes the shells. */
export function pickUpMag(g, rounds) {
  if (!(rounds > 0)) return false;
  if (GUN[g.kind].tube) g.spares.push(rounds);
  else g.spares.push(Math.min(g.size, rounds));
  return true;
}

/** The launcher fired: { ok, why }. Its round goes; the next must be loaded (reloadGL). */
export function fireGL(g) {
  if (!g.gl) return { ok: false, why: 'none' };
  if (g.gl.reloadUntil) return { ok: false, why: 'reloading' };
  if (!g.gl.loaded) return { ok: false, why: g.gl.rounds > 0 ? 'empty' : 'out' };
  g.gl.loaded = false;
  return { ok: true, v: GL.v, energy: GL.energy };
}
/** The launcher broken open and a round put in (its own time × experience). Returns the time, or 0. */
export function reloadGL(g, now, skillK = g.skillK ?? 1) {
  if (!g.gl || g.gl.loaded || g.gl.reloadUntil || g.gl.rounds <= 0) return 0;
  const T = GL.reload * skillK;
  g.gl.reloadUntil = now + T;
  return T;
}

/** The kg of the magazines he carries for it (loaded by their rounds, the one in it too). */
export function magsKg(g) {
  const G = GUN[g.kind];
  const per = (r) => G.emptyKg + ((G.magKg - G.emptyKg) * r) / G.size;
  return per(g.mag) + g.spares.reduce((s, r) => s + per(r), 0);
}
