import { knows } from './skills.js';
import { throwCanister } from '../sim/gas.js';
import { WEATHER_SPELLS, castWeather, stepWeatherSpells } from './weatherMagic.js';
import { ZONE_SPELLS, castZone, stepZoneSpells } from './zoneMagic.js';

/**
 * Magic (docs/plans/PLAN1.md 3b; decided: spells drive the world's physics, not hit points). Each spell is an
 * act of the skill tree's Magic branch (ai/skills.js: gust, fireBolt, ward, blink, telekinesis),
 * with a cost from the caster's focus (m.focus, 0..FOCUS_MAX, back at FOCUS_REGEN a second) and a
 * cooldown:
 *  - Fire bolt: a bolt of fire flying where he aims; where it strikes (the first solid, or at its
 *    range) it lights what will burn there (sim.ignite) and nothing else.
 *  - Gust: a blast of air from his hands for a moment (a jet stirrer, sim/stirrers.js): through
 *    the air it blows candles out, pushes gas and smoke, sways webs.
 *  - Ward: a wall of mist across where he points (smoke canisters spent at once along it): what
 *    is behind it cannot be seen (the sight test's smoke).
 *  - Blink: he is at a free spot in sight up to BLINK_R m away, at once.
 *  - Telekinesis: ai/telekinesis.js (a body; a man too: its own node, telekinesisPerson).
 *  - The weather and the time of day: windStorm, rainCall, fogCall, hailCall, snowCall, clearSky,
 *    timeShift (ai/weatherMagic.js: the real weather eased to the spell's).
 *  - Gravity and time: weightless, light, heavy, lift, well, push; slow, haste, stasis; and dispel
 *    (ai/zoneMagic.js: a zone for a while on the point he aims at (o.at, o.dir) or round him (o.self)).
 * Casting: his clip (m.casting: { spell, t0, dur }: the castSpell clip, both arms up to the sky
 * for the weather, castSky) for CAST_T s; what is seen of it in w.spellFx (render/spellFx.js:
 * the glow on his staff, the bolt in flight, the swirling clouds over him, the flash of a blink).
 * A spell he has not learnt, without the focus for it or before its cooldown: not cast
 * (`whyNotSpell`). Both arms hurt: no spell (a magician falls back to his staff).
 */
export const FOCUS_MAX = 100;
export const FOCUS_REGEN = 6;
export const BLINK_R = 9;
export const SPELLS = {
  fireBolt: { cost: 20, cooldown: 1.2, speed: 28, range: 30 },
  gust: { cost: 18, cooldown: 2.5, duration: 1.4, speed: 16, range: 9 },
  ward: { cost: 30, cooldown: 8, width: 5 },
  blink: { cost: 25, cooldown: 5 },
  ...Object.fromEntries(Object.entries(WEATHER_SPELLS).map(([k, v]) => [k, { cost: v.cost, cooldown: v.cooldown, weather: true }])),
  ...Object.fromEntries(Object.entries(ZONE_SPELLS).map(([k, v]) => [k, { cost: v.cost, cooldown: v.cooldown, zone: v.kind }])),
};
/** s his cast clip is held (the weather's: longer, the arms up while the clouds gather). */
export const CAST_T = { spell: 0.7, weather: 2.2 };

const focusOf = (m) => (m.focus ??= FOCUS_MAX);

/** Why he cannot cast it now ('' if he can). */
export function whyNotSpell(m, spell, now = 0) {
  const S = SPELLS[spell];
  if (!S) return 'no such spell';
  if (!knows(m, spell)) return 'not learnt';
  if ((m.wounds?.armL && m.wounds?.armR) || m.dead || m.down) return 'cannot raise his hands';
  if (focusOf(m) < S.cost) return 'not enough focus';
  if ((m.spellReady?.[spell] ?? 0) > now) return 'not ready';
  return '';
}

/**
 * Cast a spell: m (p, his eyes about 1.6 m up), aim (a unit direction) or a target point; a
 * weather spell o.local (a zone round him, not the scene's weather), the time spell o.to (dawn,
 * noon, dusk, night).
 * host: { world, ignite(p, r), solid(x, y, z), time }. Returns { ok, why }.
 */
export function castSpell(host, m, spell, { dir, at, local = false, to = null, self = false } = {}) {
  const w = host.world;
  const now = w.time ?? 0;
  const why = whyNotSpell(m, spell, now);
  if (why) return { ok: false, why };
  const S = SPELLS[spell];
  const eye = [m.p[0], m.p[1] + 1.5, m.p[2]];
  let d = dir;
  if (!d && at) {
    const v = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
    const l = Math.hypot(...v) || 1;
    d = v.map((x) => x / l);
  }
  d ??= [Math.sin(m.yaw ?? 0), 0, Math.cos(m.yaw ?? 0)];
  let zoneAt = null;
  if (S.weather) {
    const r = castWeather(host, m, spell, { dir: d, local, to });
    if (!r.ok) return r;
  } else if (S.zone) {
    const r = castZone(host, m, spell, { dir: d, at, self });
    if (!r.ok) return r;
    zoneAt = r.at;
  } else if (spell === 'fireBolt') {
    (w.bolts ??= []).push({ p: eye.slice(), v: d.map((x) => x * S.speed), left: S.range, by: m });
  } else if (spell === 'gust') {
    (w.stirrers ??= []).push({ kind: 'jet', p: [eye[0] + d[0] * 0.5, eye[1] - 0.3 + d[1] * 0.5, eye[2] + d[2] * 0.5], dir: d.slice(), speed: S.speed, nozzle: 0.35, spread: 14, range: S.range, until: now + S.duration, spell: true });
  } else if (spell === 'ward') {
    // across where he points, 4 m out: a wall of mist
    const c = at ?? [m.p[0] + d[0] * 4, m.p[1], m.p[2] + d[2] * 4];
    const side = [-d[2], 0, d[0]];
    const sl = Math.hypot(side[0], side[2]) || 1;
    for (let k = -2; k <= 2; k++) {
      const q = [c[0] + (side[0] / sl) * k * (S.width / 4), c[1] + 0.3, c[2] + (side[2] / sl) * k * (S.width / 4)];
      throwCanister(w, 'smoke', q, [0, 0, 0], m, { fuse: 0 });
    }
  } else if (spell === 'blink') {
    const to = blinkSpot(host, m, at ?? [m.p[0] + d[0] * BLINK_R, m.p[1], m.p[2] + d[2] * BLINK_R]);
    if (!to) return { ok: false, why: 'nowhere free there' };
    m.p = to;
    (w.events ??= []).push({ type: 'blink', pos: to.slice(), time: now });
  }
  m.focus = focusOf(m) - S.cost;
  (m.spellReady ??= {})[spell] = now + S.cooldown;
  // his cast (the clip) and what is seen of it (render/spellFx.js)
  m.casting = { spell, t0: now, dur: S.weather ? CAST_T.weather : CAST_T.spell, dir: d.slice() };
  m.anim = S.weather ? 'castSky' : 'castSpell';
  if (!S.weather) (w.spellFx ??= []).push({ kind: spell, p: eye.slice(), dir: d.slice(), by: m, t0: now, dur: spell === 'blink' ? 0.5 : 0.8, to: spell === 'blink' ? m.p.slice() : zoneAt });
  (w.events ??= []).push({ type: 'spell', name: spell, pos: eye, time: now });
  return { ok: true };
}

/** The spot he blinks to: the furthest free one (room for him to stand) on the line to `at`, in sight, within BLINK_R. */
export function blinkSpot(host, m, at) {
  const solid = host.solid ?? (() => false);
  const v = [at[0] - m.p[0], 0, at[2] - m.p[2]];
  const L = Math.min(BLINK_R, Math.hypot(v[0], v[2]));
  if (L < 0.5) return null;
  const u = [v[0] / Math.hypot(v[0], v[2]), 0, v[2] / Math.hypot(v[0], v[2])];
  let best = null;
  for (let s = 0.5; s <= L + 1e-6; s += 0.25) {
    const q = [m.p[0] + u[0] * s, m.p[1], m.p[2] + u[2] * s];
    // (in sight: at his eyes' height nothing in the way)
    if (solid(q[0], q[1] + 1.5, q[2])) break;
    if (!solid(q[0], q[1] + 0.3, q[2]) && !solid(q[0], q[1] + 1.0, q[2])) best = q;
  }
  return best;
}

/** Every step: focus back, gusts spent, fire bolts flying (and where they strike, a fire). */
export function stepMagic(host, dt) {
  const w = host.world;
  const now = w.time ?? 0;
  stepWeatherSpells(host, dt);
  stepZoneSpells(host, dt); // (the gravity and time spells' zones: ai/zoneMagic.js)
  if (w.spellFx?.length) w.spellFx = w.spellFx.filter((f) => now - f.t0 < f.dur);
  for (const m of host.casters?.() ?? []) if (m.casting && now - m.casting.t0 > m.casting.dur) {
    m.casting = null;
    if (m.anim === 'castSpell' || m.anim === 'castSky') m.anim = 'idle';
  }
  if (w.stirrers?.some((s) => s.spell && s.until <= now)) w.stirrers = w.stirrers.filter((s) => !(s.spell && s.until <= now));
  for (const m of host.casters?.() ?? []) if (m.focus != null && m.focus < FOCUS_MAX) m.focus = Math.min(FOCUS_MAX, m.focus + FOCUS_REGEN * dt);
  if (!w.bolts?.length) return;
  const keep = [];
  for (const b of w.bolts) {
    const step = Math.hypot(...b.v) * dt;
    const n = Math.max(1, Math.ceil(step / 0.1));
    let hit = null;
    for (let k = 0; k < n && !hit; k++) {
      const q = b.p.map((x, i) => x + (b.v[i] * dt * (k + 1)) / n);
      if (host.solid?.(q[0], q[1], q[2])) hit = b.p.map((x, i) => x + (b.v[i] * dt * k) / n);
    }
    b.left -= step;
    if (hit || b.left <= 0) {
      const at = hit ?? b.p.map((x, i) => x + b.v[i] * dt);
      const lit = host.ignite?.(at, 0.45) ?? 0;
      (w.events ??= []).push({ type: 'boltStrike', pos: at, time: now, hit: !!hit, lit });
      continue;
    }
    for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt;
    keep.push(b);
  }
  w.bolts = keep;
}
