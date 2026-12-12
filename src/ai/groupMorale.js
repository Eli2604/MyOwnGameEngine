/**
 * A group's morale (the Groups module's Behaviour › Morale): a level 0..1 it starts at, brought down
 * by what happens to it and back up when it is quiet; below its break point it flees (a squad: the
 * retreat to its rally point, ai/strategy.js choose; the ▶ Preview: away from the threat, ai/
 * groupBehaviour.js), and it rallies once it is back above its rally point.
 *
 *   MORALE_CAUSES                 what brings it down, each with its weight's label
 *   normalizeMorale(m, units)     its settings: { on, start, breakAt, rallyAt, recover, k: { cause: weight } }
 *   newMorale(cfg)                its state: { level, state: 'steady' | 'shaken' | 'fleeing', why, t }
 *   stepMorale(S, cfg, ev, dt)    a step on: ev { lost, leaderDown, ratio, fire, blasts, quiet }
 *   moraleLabel(S)                "62% · shaken (under fire)"
 *
 * The weights: a man lost takes k.losses off at once (more when the group is small: a fifth of a
 * squad of five is more than a tenth of a platoon); the leader down k.leaderDown once; outnumbered
 * (ratio enemies to its fit men over 1) k.outnumbered a second per each ratio over; under fire (the
 * share of its men with rounds past them, 0..1) k.underFire a second; a blast near k.blasts each.
 * Quiet (none of these): it comes back recover a second, to its start at most.
 */
export const MORALE_CAUSES = {
  losses: 'A man lost (wounded or dead)',
  leaderDown: 'Its leader down',
  outnumbered: 'Outnumbered (each enemy over one to one)',
  underFire: 'Under fire (rounds past them)',
  blasts: 'A blast near them',
};
const DEFAULT_K = { losses: 0.6, leaderDown: 0.25, outnumbered: 0.03, underFire: 0.04, blasts: 0.08 };
const MAX_K = { losses: 2, leaderDown: 1, outnumbered: 0.2, underFire: 0.3, blasts: 0.5 };
const clamp = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(a, Math.min(b, +v)) : d);
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Its settings, kept in bounds (units: a cohort, a troop of horse: their drill has its own morale; off by default there). */
export function normalizeMorale(m = {}, units = false) {
  const o = m && typeof m === 'object' ? m : {};
  const breakAt = clamp(o.breakAt, 0, 0.9, 0.3);
  const k = {};
  for (const c of Object.keys(MORALE_CAUSES)) k[c] = r3(clamp(o.k?.[c], 0, MAX_K[c], DEFAULT_K[c]));
  return {
    on: typeof o.on === 'boolean' ? o.on : !units,
    start: r3(clamp(o.start, 0.05, 1, 0.8)),
    breakAt: r3(breakAt),
    // (above where it breaks: else it would rally the moment it broke)
    rallyAt: r3(Math.max(breakAt + 0.05, clamp(o.rallyAt, 0.05, 1, 0.55))),
    recover: r3(clamp(o.recover, 0, 0.2, 0.01)),
    k,
  };
}

/** Its state at the start. */
export function newMorale(cfg) {
  return { level: cfg.start, state: 'steady', why: null, t: 0 };
}

/**
 * A step on. ev: { lost: men lost since the last step, size: its men at the start (default 5),
 * leaderDown: the leader just went down, ratio: enemies to its fit men, fire: share under fire (0..1),
 * blasts: blasts near since the last step }. → S (changed).
 */
export function stepMorale(S, cfg, ev = {}, dt = 0) {
  if (!cfg?.on) return S;
  const k = cfg.k;
  const hits = [];
  let d = 0;
  if (ev.lost > 0) {
    // (a man of a small group is a larger part of it)
    d += (k.losses * ev.lost) / Math.max(2, ev.size ?? 5);
    hits.push('men lost');
  }
  if (ev.leaderDown) (d += k.leaderDown), hits.push('its leader down');
  if (ev.blasts > 0) (d += k.blasts * ev.blasts), hits.push('a blast near');
  const over = Math.max(0, (ev.ratio ?? 0) - 1);
  if (over > 0) (d += k.outnumbered * over * dt), hits.push('outnumbered');
  const fire = Math.max(0, Math.min(1, ev.fire ?? 0));
  if (fire > 0) (d += k.underFire * fire * dt), hits.push('under fire');
  S.t += dt;
  if (d > 0) {
    S.level = Math.max(0, S.level - d);
    S.why = hits[0];
    S.quietT = 0;
  } else {
    S.quietT = (S.quietT ?? 0) + dt;
    // (quiet a moment: it comes back, to its start at most; a broken group faster once it is away)
    if (S.quietT > 2) S.level = Math.min(cfg.start, S.level + cfg.recover * (S.state === 'fleeing' ? 2 : 1) * dt);
  }
  if (S.state !== 'fleeing' && S.level < cfg.breakAt) S.state = 'fleeing';
  else if (S.state === 'fleeing' && S.level >= cfg.rallyAt) (S.state = 'steady'), (S.why = 'rallied');
  else if (S.state !== 'fleeing') S.state = S.level < cfg.rallyAt ? 'shaken' : 'steady';
  return S;
}

/** What it reads as: its level and state, and why. */
export function moraleLabel(S) {
  if (!S) return '';
  return `${Math.round(S.level * 100)}% · ${S.state}${S.why && S.state !== 'steady' ? ` (${S.why})` : ''}`;
}
