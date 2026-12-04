import { castSpell, whyNotSpell } from './magic.js';
import { squadHostiles, sideOf } from './sides.js';
import { knows } from './skills.js';
import { grabPerson, release } from './telekinesis.js';
import { zoneTactics } from './zoneTactics.js';
import { simRandom } from '../sim/rng.js';
import { timeOf } from '../sim/clock.js';

/**
 * The magician in a fight (the squad AI's men deployed as magicians: ai/archetypes.js magician;
 * before this he only fought with his staff). Every THINK s he looks at what is round him and casts
 * what fits, if he has learnt it and has the focus (ai/magic.js whyNotSpell):
 *  - fire burning by him or his own: rain called down on it (rainCall: the real rain puts it out);
 *  - hurt and the enemy close: unseen (invisibility, if they have no thermals on), else fog round
 *    him to get away in (fogCall, local), then a blink away from them;
 *  - the enemy near and not yet onto him, by day: the day turned to night (timeShift) for the dark
 *    to hide him (once a fight);
 *  - fire or smoke by him and the enemy beyond it: a storm wind driving it at them (windStorm);
 *  - an enemy at arm's length: thrown off by telekinesis (telekinesisPerson: lifted and flung) or
 *    blown back by a gust;
 *  - an enemy in sight within reach: a fire bolt at his feet (it lights what is there).
 * And the gravity and time spells (ai/zoneTactics.js, before all but the rain on a fire): stasis on
 * a grenade coming in, a dispel of the enemy's zone over his own, heavy on a charge, lift off a roof
 * or out of cover, a well into the open, weightless on a bunch, slow on men crossing open ground,
 * haste round his own team going in, stasis on a fire's spread.
 * Facing what he casts at; his clip and its glow are ai/magic.js's (m.casting).
 *
 *   stepMagicAI(sim, dt)
 *   fireNear(sim, p, r)   the strongest fire within r of p: { p, flame } or null
 */
export const THINK = 0.6;
export const REACH = { bolt: 26, close: 6, escape: 14, fire: 10, wind: 30, stealth: 45 };

const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const isMagician = (m) => !!m && !m.dead && (m.archetype === 'magician' || m.mage === true);

export function fireNear(sim, p, r = REACH.fire) {
  const w = sim.world;
  if (!w.flame || !sim.airCellAt) return null;
  const ah = w.ah ?? 0.5, step = Math.max(ah, 1);
  let best = null;
  for (let dz = -r; dz <= r; dz += step)
    for (let dx = -r; dx <= r; dx += step) {
      if (dx * dx + dz * dz > r * r) continue;
      for (let dy = 0.3; dy <= 3; dy += step) {
        const a = sim.airCellAt(p[0] + dx, p[1] + dy, p[2] + dz);
        if (a < 0) continue;
        const f = w.flame[a];
        if (f > 0.02 && (!best || f > best.flame)) best = { p: [p[0] + dx, p[1] + dy, p[2] + dz], flame: f };
      }
    }
  return best;
}

function cast(sim, m, spell, o) {
  if (whyNotSpell(m, spell, sim.world.time ?? 0)) return false;
  const r = sim.castSpell ? sim.castSpell(m, spell, o) : castSpell(sim.magicHost(), m, spell, o);
  if (r?.ok) (sim.world.events ??= []).push({ type: 'magicAI', name: spell, pos: m.p.slice(), time: sim.world.time ?? 0, by: m.name ?? 'a magician' });
  return !!r?.ok;
}
const face = (m, at) => (m.yaw = Math.atan2(at[0] - m.p[0], at[2] - m.p[2]));

export function stepMagicAI(sim, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  for (const m of w.enemies ?? []) {
    // (a film's man casts what the film has him cast: src/spellHall/, the films' directors)
    if (!isMagician(m) || m.down || m.tkHeld || m.thrown || m.aboard != null || m.filmId) continue;
    m.focus ??= 100;
    // holding a man up: flung away from him after a moment
    if (m.tk?.person) {
      if (now - (m.tk.t0 ?? now) > 0.8) release(m, { throw: 12 });
      continue;
    }
    if ((m.magicT = (m.magicT ?? simRandom() * THINK) - dt) > 0 || m.casting) continue;
    m.magicT = THINK;
    const side = sideOf(m);
    const foes = squadHostiles(w, side, sim.ai?.player && !sim.ai.player.dead ? sim.ai.player : null).filter((h) => h.p && !h.dead);
    const eye = [m.p[0], m.p[1] + 1.5, m.p[2]];
    const sees = (h) => !sim.ai?.sees || sim.ai.sees(eye, [h.p[0], h.p[1] + 1.4, h.p[2]], REACH.wind);
    const near = foes.map((h) => ({ h, d: d2(h.p, m.p) })).sort((a, b) => a.d - b.d);
    const seen = near.filter((x) => x.d < REACH.bolt && sees(x.h));
    // 1. fire by him or his own: rain on it
    const fire = fireNear(sim, m.p, REACH.fire);
    if (fire && knows(m, 'rainCall') && cast(sim, m, 'rainCall', { at: fire.p })) continue;
    // 1b. the gravity and time spells, where they fit (ai/zoneTactics.js)
    const z = zoneTactics(sim, m, { foes, sees, fire, now });
    if (z) {
      if (z.face) face(m, z.face);
      if (cast(sim, m, z.spell, z.o)) {
        m.zoneTactic = z.why;
        continue;
      }
    }
    // 2. hurt, the enemy close: fog round him, then away
    const close = near[0];
    if ((m.health ?? 100) < 50 && close && close.d < REACH.escape) {
      // (unseen first, if he has it and they have no thermals on: then away, slowly, a shimmer at most)
      if (!m.invisible && knows(m, 'invisibility') && !close.h.thermal && cast(sim, m, 'invisibility', { self: true })) continue;
      if (!m.fogged && cast(sim, m, 'fogCall', { local: true })) {
        m.fogged = now;
        continue;
      }
      const away = [m.p[0] + (m.p[0] - close.h.p[0]) * 3, m.p[1], m.p[2] + (m.p[2] - close.h.p[2]) * 3];
      if (cast(sim, m, 'blink', { at: away })) continue;
    }
    // 3. by day, the enemy about and not onto him yet: night for the dark
    const W = sim.magicHost?.().weather?.();
    const T = W && timeOf(W);
    const day = T && T.known && T.sunUp;
    if (day && !w.nightCalled && near.length && near[0].d < REACH.stealth && !seen.some((x) => x.h.seen?.includes?.(m)) && knows(m, 'timeShift') && cast(sim, m, 'timeShift', { to: 'night' })) {
      w.nightCalled = true;
      continue;
    }
    // 4. fire or smoke near him, the enemy beyond it: a storm wind at them
    const target = seen[0]?.h ?? near[0]?.h;
    if (target && d2(target.p, m.p) < REACH.wind) {
      const blaze = fireNear(sim, m.p, 20);
      if (blaze && d2(blaze.p, target.p) < d2(m.p, target.p) + 4 && knows(m, 'windStorm')) {
        const dir = [target.p[0] - blaze.p[0], 0, target.p[2] - blaze.p[2]];
        const L = Math.hypot(dir[0], dir[2]) || 1;
        face(m, target.p);
        if (cast(sim, m, 'windStorm', { dir: [dir[0] / L, 0, dir[2] / L] })) continue;
      }
    }
    // 5. at arm's length: lifted and flung, or blown back
    if (close && close.d < REACH.close && sees(close.h)) {
      face(m, close.h.p);
      m.aimDir = (() => {
        const v = [close.h.p[0] - m.p[0], 0.25, close.h.p[2] - m.p[2]];
        const L = Math.hypot(...v) || 1;
        return v.map((x) => x / L);
      })();
      if (close.h.p && !close.h.isPlayer && knows(m, 'telekinesisPerson') && grabPerson(m, close.h, { now }).ok) {
        m.anim = 'castSpell';
        m.casting = { spell: 'telekinesis', t0: now, dur: 0.8, dir: m.aimDir.slice() };
        continue;
      }
      if (cast(sim, m, 'gust', { at: [close.h.p[0], close.h.p[1] + 1.2, close.h.p[2]] })) continue;
    }
    // 6. a fire bolt at his feet
    if (seen.length) {
      const h = seen[0].h;
      face(m, h.p);
      cast(sim, m, 'fireBolt', { at: [h.p[0], h.p[1] + 0.3, h.p[2]] });
    }
  }
}
