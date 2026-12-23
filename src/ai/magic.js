import { knows, proficiency } from './skills.js';
import { throwCanister } from '../sim/gas.js';
import { WEATHER_SPELLS, castWeather, stepWeatherSpells } from './weatherMagic.js';
import { ZONE_SPELLS, castZone, stepZoneSpells, zoneRadius, REACH as ZONE_REACH } from './zoneMagic.js';
import { PASS, castPassThrough, stepPassThrough } from '../sim/passThrough.js';
import { BOOK_SPELLS, castBook, stepBookSpells } from './bookMagic.js';

/**
 * Magic (docs/plans/history/PLAN1.md 3b; decided: spells drive the world's physics, not hit points). Each spell is an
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
 *  - Invisibility (PLAN3 DF): he (o.self, the default) or those of his side in his circle are unseen
 *    for a while (e.invisible { k, until }): still, all but invisible; moving, a shimmer of bent
 *    light (ai/perception.js invisK; drawn: render/post.js's senses pass); heat sights and dogs' noses
 *    find them as ever; a shot of his own shows him a moment (its flash).
 *  - Pass-through (PLAN3 ER): where he aims at a wall (a door, a floor) a doorway of it turns fluid
 *    for a while (sim/passThrough.js: walked, thrown and shot through as water; it sets again); its
 *    cost by the doorway's area and the wall's thickness (castPassThrough's), its circle o.r its half width.
 * Aimed at a place with a radius (PLAN3 DF; `spellArea`, `spellAim`): every spell but telekinesis
 * and the global weather can be cast on a point within its range (o.at) over a circle of o.r m
 * (between its rMin and rMax; a wider circle costs more focus: × r / r0); the circle is drawn while
 * he aims (w.spellAim, render/spellAreas.js) and the area while it lasts (w.spellAreas: its fluid
 * edge). A fire bolt bursts over its circle, a gust reaches it, a ward is as wide, a local weather
 * zone, a gravity or time zone that big, an invisibility on everyone of his side in it.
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
  invisibility: { cost: 40, cooldown: 20, dur: 12 },
  passThrough: { cost: PASS.cost, cooldown: PASS.cooldown, dur: PASS.dur },
  ...Object.fromEntries(Object.entries(BOOK_SPELLS).map(([k, v]) => [k, { cost: v.cost, cooldown: v.cooldown, book: true }])),
};
/** Invisibility: s it comes on over, s it goes over; the share of it left while his own shot flashes. */
export const INVIS_FADE = { in: 0.6, out: 1, shot: 0.35 };
/**
 * Each spell's circle when aimed (m): r0 its usual radius, rMin..rMax what he can make it, range how
 * far off he can put it. The weather's local zones: as wide as the weather spell's zone (LOCAL_R/2).
 * law 'area': its cost grows with the circle's area, not its radius (invisibility: what it covers is
 * the people in it, as many as the ground holds: × (r / r0)², its r0 a man and the two beside him).
 * Whatever rMax says, no circle is wider than a full focus pays for (affordR: spellArea caps it).
 */
export const SPELL_AREA = {
  fireBolt: { r0: 0.6, rMin: 0.4, rMax: 3, range: 30 },
  gust: { r0: 1.5, rMin: 1, rMax: 4, range: 12 },
  ward: { r0: 2.5, rMin: 1.5, rMax: 6, range: 20 },
  blink: { r0: 0.5, rMin: 0.5, rMax: 0.5, range: BLINK_R },
  invisibility: { r0: 2.5, rMin: 0.6, rMax: 6, range: 25, law: 'area' },
  // (its doorway's half width; its real cost by the doorway and the wall: sim/passThrough.js planPass)
  passThrough: { r0: PASS.r0, rMin: PASS.rMin, rMax: PASS.rMax, range: PASS.range, law: 'area' },
  weather: { r0: 30, rMin: 8, rMax: 45, range: 60 },
};
/** What a circle of r costs over the spell's own (× r / r0, or its area's × (r / r0)²; at least 0.6). */
export const areaCost = (A, r) => (A && r ? Math.max(0.6, A.law === 'area' ? (r / A.r0) ** 2 : r / A.r0) : 1);
/** The widest circle of A a full focus (FOCUS_MAX) pays for, at the spell's cost. */
export const affordR = (A, cost) => {
  const k = FOCUS_MAX / Math.max(1e-6, cost);
  return A.r0 * (A.law === 'area' ? Math.sqrt(k) : k);
};
const capped = new Map();
/** A's rMax brought within what a full focus pays for (the circle can be drawn no wider than it can be cast). */
function capArea(A, cost) {
  const most = affordR(A, cost);
  if (A.rMax <= most) return A;
  const key = `${A.r0}:${A.rMax}:${cost}`;
  if (!capped.has(key)) capped.set(key, { ...A, rMax: Math.max(A.rMin, most * (1 - 1e-9)), capped: true });
  return capped.get(key);
}
/** The circle of a spell for him: { r0, rMin, rMax, range } (null: not aimed: telekinesis, the global weather). */
export function spellArea(m, spell) {
  const S = SPELLS[spell];
  if (!S) return null;
  if (SPELL_AREA[spell]) return capArea(SPELL_AREA[spell], S.cost);
  if (S.weather) return spell === 'windStorm' || spell === 'timeShift' ? null : capArea(SPELL_AREA.weather, S.cost);
  if (S.zone) {
    const r0 = zoneRadius(m, spell);
    const A = { r0, rMin: Math.max(1, r0 * 0.5), rMax: r0 * 1.6, range: ZONE_REACH };
    const most = affordR(A, S.cost);
    if (A.rMax > most) (A.rMax = Math.max(A.rMin, most * (1 - 1e-9))), (A.capped = true);
    return A;
  }
  return null;
}
/**
 * Where his aimed spell would go: the point `at` pulled in to its range from his eyes, the radius
 * clamped. → { at, r, cost, ok, why } (ok false: not his to cast now, whyNotSpell's reason).
 */
export function spellAim(m, spell, at, r = null, now = 0) {
  const A = spellArea(m, spell);
  if (!A || !at) return { at: null, r: 0, ok: false, why: 'not aimed' };
  const eye = [m.p[0], m.p[1] + 1.5, m.p[2]];
  const v = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
  const L = Math.hypot(...v);
  const k = L > A.range ? A.range / L : 1;
  const p = [eye[0] + v[0] * k, eye[1] + v[1] * k, eye[2] + v[2] * k];
  if (k < 1) p[1] = at[1];
  const rr = Math.max(A.rMin, Math.min(A.rMax, r ?? A.r0));
  const cost = Math.round(SPELLS[spell].cost * areaCost(A, rr));
  const why = whyNotSpell(m, spell, now) || (focusOf(m) < cost ? 'not enough focus' : '');
  return { at: p, r: rr, cost, ok: !why, why, clamped: k < 1 };
}

/** How long a spell's zone lasts from now (its fade out at its end). */
function zoneDurationOf(w, Z) {
  const q = (w.zoneSpells ?? []).find((s) => s.Z === Z);
  return q ? q.until - (w.time ?? 0) : 1;
}

/**
 * Invisibility on him (o.self or no circle) or on everyone of his side in the circle (o.at, o.r);
 * the player too (host.player(): you, when you cast it, or in the circle).
 */
export function castInvisibility(host, m, o = {}) {
  const w = host.world;
  const now = w.time ?? 0;
  const dur = SPELLS.invisibility.dur * (0.7 + 0.8 * (m.magicSkill ?? proficiency(m, 'magic')));
  const pl = host.player?.();
  const who = [];
  if (!o.at || o.self) who.push(m === host.playerMage?.() && pl ? pl : m);
  else {
    const side = m.side ?? null;
    for (const e of w.enemies ?? []) if (e.p && !e.dead && (e === m || (e.side ?? null) === side) && Math.hypot(e.p[0] - o.at[0], e.p[2] - o.at[2]) <= o.r && Math.abs(e.p[1] - o.at[1]) < 3) who.push(e);
    if (pl?.p && m === host.playerMage?.() && Math.hypot(pl.p[0] - o.at[0], pl.p[2] - o.at[2]) <= o.r) who.push(pl);
  }
  if (!who.length) return { ok: false, why: 'nobody of yours there' };
  const L = (w.invisible ??= []);
  for (const e of who) {
    e.invisible = { t0: now, until: now + dur, k: 0, by: m };
    if (!L.includes(e)) L.push(e);
  }
  (w.events ??= []).push({ type: 'invisible', pos: (o.at ?? m.p).slice(), time: now, name: `${who.length} unseen for ${Math.round(dur)} s`, n: who.length });
  return { ok: true, at: (o.at ?? [m.p[0], m.p[1], m.p[2]]).slice(), who };
}
/** The unseen: their spell fading in and out (a shot of his own shows him a moment), gone at its end. */
export function stepInvisibility(host, dt) {
  const w = host.world;
  const now = w.time ?? 0;
  w.invisible = w.invisible.filter((e) => {
    const I = e.invisible;
    if (!I) return false;
    if (now >= I.until + INVIS_FADE.out || e.dead) {
      e.invisible = null;
      (w.events ??= []).push({ type: 'visible', pos: e.p?.slice() ?? [0, 0, 0], time: now, name: e.name ?? 'someone' });
      return false;
    }
    let k = Math.min(1, (now - I.t0) / INVIS_FADE.in, (I.until + INVIS_FADE.out - now) / INVIS_FADE.out);
    if ((e.flashUntil ?? -1) > now - 0.25) k = Math.min(k, INVIS_FADE.shot);
    I.k = Math.max(0, k);
    return true;
  });
  void dt;
}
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
 * noon, dusk, night); the pass-through o.power (× its time).
 * host: { world, ignite(p, r), solid(x, y, z), time }. Returns { ok, why }.
 */
export function castSpell(host, m, spell, { dir, at, local = false, to = null, self = false, r = null, power = null } = {}) {
  const w = host.world;
  const now = w.time ?? 0;
  const why = whyNotSpell(m, spell, now);
  if (why) return { ok: false, why };
  const S = SPELLS[spell];
  // aimed with a circle (o.r): pulled in to its range, its radius clamped, its cost by its size
  const A = r != null && at ? spellArea(m, spell) : null;
  let cost = S.cost;
  if (A) {
    const aim = spellAim(m, spell, at, r, now);
    if (!aim.ok) return { ok: false, why: aim.why };
    at = aim.at;
    r = aim.r;
    cost = aim.cost;
    if (S.weather) local = true;
  } else r = null;
  const eye = [m.p[0], m.p[1] + 1.5, m.p[2]];
  let d = dir;
  if (!d && at) {
    const v = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
    const l = Math.hypot(...v) || 1;
    d = v.map((x) => x / l);
  }
  d ??= [Math.sin(m.yaw ?? 0), 0, Math.cos(m.yaw ?? 0)];
  let zoneAt = null;
  let areaDur = 1.2;
  if (S.weather) {
    const q = castWeather(host, m, spell, { dir: d, local, to, ...(r ? { at, r } : {}) });
    if (!q.ok) return q;
    areaDur = 12;
  } else if (S.zone) {
    const q = castZone(host, m, spell, { dir: d, at, self, ...(r ? { r } : {}) });
    if (!q.ok) return q;
    zoneAt = q.at;
    areaDur = q.zone ? zoneDurationOf(w, q.zone) : 1;
  } else if (spell === 'invisibility') {
    const q = castInvisibility(host, m, { at: r ? at : null, r, self });
    if (!q.ok) return q;
    zoneAt = q.at;
  } else if (S.book) {
    const q = castBook(host, m, spell, { dir: d, at });
    if (!q.ok) return q;
    zoneAt = q.at;
  } else if (spell === 'passThrough') {
    // (on the wall he aims at: its cost the doorway's, by its area and the wall's thickness)
    const q = castPassThrough(host, m, { at, dir: at ? null : d, r: r ?? undefined, power: power ?? host.passPower });
    if (!q.ok) return q;
    cost = q.cost;
    zoneAt = q.at;
  } else if (spell === 'fireBolt') {
    // (aimed: it flies to the point and bursts over the circle)
    const range = r ? Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) + 0.5 : S.range;
    (w.bolts ??= []).push({ p: eye.slice(), v: d.map((x) => x * S.speed), left: range, by: m, ...(r ? { burst: r, at: at.slice() } : {}) });
    areaDur = range / S.speed + 1;
  } else if (spell === 'gust') {
    const range = r ? Math.hypot(at[0] - eye[0], at[2] - eye[2]) + r : S.range;
    (w.stirrers ??= []).push({ kind: 'jet', p: [eye[0] + d[0] * 0.5, eye[1] - 0.3 + d[1] * 0.5, eye[2] + d[2] * 0.5], dir: d.slice(), speed: S.speed, nozzle: r ? Math.max(0.35, r * 0.4) : 0.35, spread: 14, range, until: now + S.duration, spell: true });
    areaDur = S.duration;
  } else if (spell === 'ward') {
    // across where he points, 4 m out (or on his circle, as wide as it): a wall of mist
    const c = at ?? [m.p[0] + d[0] * 4, m.p[1], m.p[2] + d[2] * 4];
    const width = r ? 2 * r : S.width;
    const side = [-d[2], 0, d[0]];
    const sl = Math.hypot(side[0], side[2]) || 1;
    const nk = r ? Math.max(2, Math.round(r)) : 2;
    areaDur = 10;
    for (let k = -nk; k <= nk; k++) {
      const q = [c[0] + (side[0] / sl) * k * (width / (2 * nk)), c[1] + 0.3, c[2] + (side[2] / sl) * k * (width / (2 * nk))];
      throwCanister(w, 'smoke', q, [0, 0, 0], m, { fuse: 0 });
    }
  } else if (spell === 'blink') {
    const to = blinkSpot(host, m, at ?? [m.p[0] + d[0] * BLINK_R, m.p[1], m.p[2] + d[2] * BLINK_R]);
    if (!to) return { ok: false, why: 'nowhere free there' };
    m.p = to;
    (w.events ??= []).push({ type: 'blink', pos: to.slice(), time: now });
  }
  m.focus = focusOf(m) - cost;
  // the area on the ground while it lasts (render/spellAreas.js: its circle, its fluid edge)
  if (r && at && spell !== 'passThrough') (w.spellAreas ??= []).push({ spell, c: (zoneAt ?? at).slice(), r, t0: now, until: now + areaDur, by: m });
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
  if (w.invisible?.length) stepInvisibility(host, dt);
  if (w.spellAreas?.length) w.spellAreas = w.spellAreas.filter((a) => a.until > now);
  stepWeatherSpells(host, dt);
  stepZoneSpells(host, dt); // (the gravity and time spells' zones: ai/zoneMagic.js)
  stepBookSpells(host, dt); // (the spell book's pull and the shields: ai/bookMagic.js)
  if (w.passAreas?.length) stepPassThrough(host, dt); // (the walls made fluid: sim/passThrough.js)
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
      let lit = host.ignite?.(at, 0.45) ?? 0;
      // (aimed with a circle: it bursts over it, fire lit round its edge too; the men in it caught alight: sim/bodyHarm.js)
      if (b.burst) {
        const n = Math.max(4, Math.ceil(b.burst * 3));
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          lit += host.ignite?.([at[0] + Math.cos(a) * b.burst * 0.8, at[1], at[2] + Math.sin(a) * b.burst * 0.8], 0.35) ?? 0;
        }
        for (const e of w.enemies ?? []) if (e.p && !e.dead && Math.hypot(e.p[0] - at[0], e.p[2] - at[2]) < b.burst && Math.abs(e.p[1] - at[1]) < 2) (e.fireFrom = 'bolt'), (e.onFire = Math.max(e.onFire ?? 0, 1));
      }
      (w.events ??= []).push({ type: 'boltStrike', pos: at, time: now, hit: !!hit, lit });
      continue;
    }
    for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt;
    keep.push(b);
  }
  w.bolts = keep;
}
