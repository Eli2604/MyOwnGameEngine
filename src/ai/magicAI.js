import { castSpell, whyNotSpell } from './magic.js';
import { squadHostiles, sideOf } from './sides.js';
import { knows } from './skills.js';
import { grabPerson, release } from './telekinesis.js';
import { zoneTactics } from './zoneTactics.js';
import { simRandom } from '../sim/rng.js';
import { timeOf } from '../sim/clock.js';
import { planThrough, PASS } from '../sim/passThrough.js';
import { pathTo } from '../sim/nav.js';
import { shieldOf } from './bookMagic.js';

/**
 * The magician in a fight (the squad AI's men deployed as magicians: ai/archetypes.js magician;
 * before this he only fought with his staff). Every THINK s he looks at what is round him and casts
 * what fits, if he has learnt it and has the focus (ai/magic.js whyNotSpell):
 *  - fire burning by him or his own: rain called down on it (rainCall: the real rain puts it out);
 *  - hurt and the enemy close: unseen (invisibility, if they have no thermals on), else fog round
 *    him to get away in (fogCall, local), then a blink away from them;
 *  - hurt, or pressed hard with no bubble up: a shield round him (shield, the spell book's);
 *  - the enemy near and not yet onto him, by day: the day turned to night (timeShift) for the dark
 *    to hide him (once a fight);
 *  - fire or smoke by him and the enemy beyond it: a storm wind driving it at them (windStorm);
 *  - an enemy at arm's length: thrown off by telekinesis (telekinesisPerson: lifted and flung) or
 *    blown back by a gust; a force push (forcePush: loose things knocked flying, men flung) when
 *    he has the book's spell and telekinesis does not hold him;
 *  - loose things in reach to take into the book: a bookPull on them (the spell closes on a fight:
 *    nothing left to throw, nothing left to pull);
 *  - an enemy in sight within reach: a fire bolt at his feet (it lights what is there).
 * And the gravity and time spells (ai/zoneTactics.js, before all but the rain on a fire): stasis on
 * a grenade coming in, a dispel of the enemy's zone over his own, heavy on a charge, lift off a roof
 * or out of cover, a well into the open, weightless on a bunch, slow on men crossing open ground,
 * haste round his own team going in, stasis on a fire's spread.
 * And the pass-through spell (sim/passThrough.js, before all): a way to go (m.passGoal: an order, a
 * film's or a script's) with a wall in it whose way round is long or none: a doorway of it made fluid
 * and he walks through (his route, sim/nav.js, goes through it once it is open); a fluid doorway of the
 * enemy's in sight: dispelled (it sets at once, whoever is in it hurt).
 * Facing what he casts at; his clip and its glow are ai/magic.js's (m.casting).
 *
 *   stepMagicAI(sim, dt)
 *   fireNear(sim, p, r)   the strongest fire within r of p: { p, flame } or null
 */
export const THINK = 0.6;
export const REACH = { bolt: 26, close: 6, escape: 14, fire: 10, wind: 30, stealth: 45, sense: 12 };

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

/**
 * His way to m.passGoal: walked (his route), or, with a wall in it within his reach and the way round
 * long (over 1.6 × the straight line and 4 m) or none, a doorway of it made fluid first. True if he
 * cast this time. Reached: the order done.
 */
export function goThrough(sim, m) {
  const w = sim.world;
  const G = m.passGoal;
  const walk = () => {
    if (m.state !== 'investigate' || !m.goal || Math.hypot(m.goal[0] - G[0], m.goal[2] - G[2]) > 0.3) {
      m.state = 'investigate';
      m.goal = G.slice();
      m.repath = 0;
    }
  };
  if (Math.hypot(G[0] - m.p[0], G[2] - m.p[2]) < 0.8) {
    m.passGoal = null;
    return false;
  }
  if (!knows(m, 'passThrough')) return walk(), false;
  const P = planThrough(w, m.p, G);
  if (!P) return walk(), false;
  const straight = Math.hypot(G[0] - m.p[0], G[2] - m.p[2]);
  const way = pathTo(w, 'man', m.p, G, { maxNodes: 6000 });
  const round = way && !way.partial ? way.cost : Infinity;
  if (round < straight * 1.6 + 4) return walk(), false;
  face(m, P.at);
  const ok = cast(sim, m, 'passThrough', { at: P.at, r: PASS.r0 });
  walk();
  return ok;
}

export function stepMagicAI(sim, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  for (const m of w.enemies ?? []) {
    // (a film's man casts what the film has him cast: src/spellHall/, the films' directors; a sitter standing for his
    // portrait, library/models/portrait.json, casts nothing: the armoury's wizard turned the afternoon to night)
    if (!isMagician(m) || m.down || m.tkHeld || m.thrown || m.aboard != null || m.filmId || m.actor?.act === 'pose') continue;
    m.focus ??= 100;
    // holding a man up: flung away from him after a moment
    if (m.tk?.person) {
      if (now - (m.tk.t0 ?? now) > 0.8) release(m, { throw: 12 });
      continue;
    }
    if ((m.magicT = (m.magicT ?? simRandom() * THINK) - dt) > 0 || m.casting) continue;
    m.magicT = THINK;
    // 0. a way to go with a wall in it: through the wall
    if (m.passGoal && goThrough(sim, m)) continue;
    const side = sideOf(m);
    const foes = squadHostiles(w, side, sim.ai?.player && !sim.ai.player.dead ? sim.ai.player : null).filter((h) => h.p && !h.dead);
    const eye = [m.p[0], m.p[1] + 1.5, m.p[2]];
    const sees = (h) => !sim.ai?.sees || sim.ai.sees(eye, [h.p[0], h.p[1] + 1.4, h.p[2]], REACH.wind);
    const near = foes.map((h) => ({ h, d: d2(h.p, m.p) })).sort((a, b) => a.d - b.d);
    const seen = near.filter((x) => x.d < REACH.bolt && sees(x.h));
    // 1. fire by him or his own: rain on it
    const fire = fireNear(sim, m.p, REACH.fire);
    if (fire && knows(m, 'rainCall') && cast(sim, m, 'rainCall', { at: fire.p })) continue;
    // 1a. a wall made fluid by the enemy, near him: broken (he senses the spell)
    const theirs = (w.passAreas ?? []).find((A) => A.state === 'open' && !A.broken && A.by !== m && A.side !== side && Math.hypot(A.c[0] - m.p[0], A.c[2] - m.p[2]) < REACH.sense);
    if (theirs && knows(m, 'dispel')) {
      const at = [theirs.c[0] + theirs.v[0], theirs.c[1] + theirs.v[1], theirs.c[2] + theirs.v[2]];
      face(m, at);
      if (cast(sim, m, 'dispel', { at })) continue;
    }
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
    // (a shield up first when he is pressed: his bubble takes the harm while he works; the book's
    // spell, ai/bookMagic.js: only when he knows it and none is up)
    if ((m.health ?? 100) < 65 && close && close.d < REACH.escape && !shieldOf(sim.magicHost?.() ?? { world: w }, m) && knows(m, 'shield') && cast(sim, m, 'shield', {})) continue;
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
      // (the book's force push: an instant blast away from him, no hold; when he knows it and
      // telekinesis does not take the man, it knocks him and loose things about together)
      if (knows(m, 'forcePush') && cast(sim, m, 'forcePush', { at: close.h.p })) continue;
      if (cast(sim, m, 'gust', { at: [close.h.p[0], close.h.p[1] + 1.2, close.h.p[2]] })) continue;
    }
    // 5b. loose things to take into the book: pulled in and vanished (the spell book's; cheap,
    // and a fight with nothing left flying at him is calmer): only near ones, and only once his
    // bubble is up or no enemy presses close (it must not crowd out the fight above)
    if (knows(m, 'bookPull') && (!close || close.d >= REACH.close) && (w.loose ?? []).some((o) => o.p && !o.gone && !o.held && Math.hypot(o.p[0] - m.p[0], o.p[1] - m.p[1], o.p[2] - m.p[2]) <= 12)) {
      if (cast(sim, m, 'bookPull', {})) continue;
    }
    // 6. a fire bolt at his feet
    if (seen.length) {
      const h = seen[0].h;
      face(m, h.p);
      cast(sim, m, 'fireBolt', { at: [h.p[0], h.p[1] + 0.3, h.p[2]] });
    }
  }
}
