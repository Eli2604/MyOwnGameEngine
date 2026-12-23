import { proficiency } from './skills.js';
import { startFlung } from './thrown.js';

/**
 * The spell book's spells (the Magic branch, ai/skills.js: bookPull, forcePush, shield; cast
 * through ai/magic.js castSpell, so their cost, cooldown, cast clip and the look of the cast are
 * every spell's):
 *  - bookPull — the spell book opens before him: loose objects in range are pulled in to it,
 *    one after another, and vanish into it as they reach it (world.loose: o.gone; their rigid
 *    body, if they have one, is taken away). What is too heavy, held by someone or already
 *    gone stays. Clutter he takes into the book is gone for good.
 *  - forcePush — the opposite force: a blast away from him along his aim: loose objects are
 *    knocked flying (a rigid body with the velocity, simPhysics knockLoose), men in the way
 *    are flung along it (ai/thrown.js). Not a hold like telekinesis (ai/telekinesis.js): an
 *    instant push, gone as soon as it has pushed.
 *  - shield — a bubble of force round the caster for a while (m.shield: { t0, until, hp }):
 *    harm that comes at him is taken by the bubble first (sim/flung.js applyHarm, ai/enemies.js
 *    damage and player/walk.js hurt all ask shieldAbsorb); at none left the bubble breaks and
 *    the rest gets through. The player's bubble is on his playerMage (he is the caster) and
 *    read by player/walk.js hurt.
 *
 *   BOOK_SPELLS
 *   castBook(host, m, spell, o)   → { ok, why, ... }  (o: { dir, at })
 *   stepBookSpells(host, dt)      the pull, step by step; shields spent or broken
 *   shieldAbsorb(host, m, hp)     → hp left after the bubble takes its share (0: all taken)
 *   vanishLoose(host, o)          a loose object into the book (gone, its body away)
 *   shieldOf(host, m)             his shield record, or null (the player's on playerMage)
 *
 * host: { world, rigid (sim.rigid: knockLoose), playerMage() }; a host without rigid still
 * has bookPull work on a loose object's place, and forcePush on men.
 */

export const BOOK_SPELLS = {
  bookPull: { label: 'Spell book: pull objects in and vanish them (cost 25, 3 s)', cost: 25, cooldown: 3, range: 12, pull: 7 },
  forcePush: { label: 'Force push (cost 25, 4 s)', cost: 25, cooldown: 4, range: 10, speed: 13 },
  shield: { label: 'Shield around himself (cost 35, 12 s)', cost: 35, cooldown: 12, dur: 12, hp: 60 },
};
/** A pulled thing vanishes this close to his eyes (the book). */
export const BOOK_R = 1.1;
/** The most the book pulls at once (the nearest ones first). */
export const PULL_MAX = 6;

const eyeOf = (m) => [m.p[0], m.p[1] + 1.5, m.p[2]];
export const CHEST = 1.25;
const aimOf = (m, o = {}) => o.dir ?? m.aimDir ?? [Math.sin(m.yaw ?? 0) * Math.cos(m.pitch ?? 0), Math.sin(m.pitch ?? 0), Math.cos(m.yaw ?? 0) * Math.cos(m.pitch ?? 0)];
const skillOf = (m) => (m.magicSkill ?? proficiency(m, 'magic'));
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** His shield: on him; for the player caster, on playerMage (player/walk.js reads it there). */
export function shieldOf(host, m) {
  if (!m) return null;
  const S = m.shield;
  return S && (S.hp ?? 0) > 0 ? S : null;
}

/**
 * Harm coming at him: his bubble takes it first. → the hp getting through (less); the bubble
 * breaks at none left (its record gone, an event). No bubble: hp unchanged.
 */
export function shieldAbsorb(host, m, hp) {
  const w = host.world;
  const S = shieldOf(host, m);
  if (!S || !(hp > 0)) return hp;
  const took = Math.min(S.hp, hp);
  S.hp -= took;
  (w.events ??= []).push({ type: 'shieldHit', pos: (m.p ?? [0, 0, 0]).slice(), time: w.time ?? 0, name: 'a shield', hp: took, left: S.hp });
  if (S.hp <= 0) {
    m.shield = null;
    (w.events ??= []).push({ type: 'shieldBreak', pos: (m.p ?? [0, 0, 0]).slice(), time: w.time ?? 0, name: 'a shield' });
  }
  return hp - took;
}

/** A loose object into the book: gone (not drawn again), its rigid body away. True if it was there. */
export function vanishLoose(host, o) {
  if (!o || o.gone) return false;
  o.gone = true;
  o.vanished = true;
  o.held = false;
  const phys = host.rigid?.physics;
  const rig = host.rigid;
  const b = rig?.loose?.get?.(o);
  if (phys && b) {
    phys.removeBody(b);
    rig.loose.delete(o);
  }
  o.rigid = false;
  const w = host.world;
  (w.events ??= []).push({ type: 'vanished', pos: (o.p ?? [0, 0, 0]).slice(), time: w.time ?? 0, name: o.label ?? o.kind ?? 'a thing' });
  return true;
}

/** The loose things the book can take: in range of his eyes, not held, not gone. Nearest first. */
export function pullable(host, m, range) {
  const w = host.world;
  const e = eyeOf(m);
  const out = [];
  for (const o of w.loose ?? []) {
    if (!o.p || o.gone || o.held) continue;
    const d = dist3(o.p, e);
    if (d <= range) out.push({ o, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Start a book spell (ai/magic.js castSpell has checked he can, and takes its cost). */
export function castBook(host, m, spell, o = {}) {
  const S = BOOK_SPELLS[spell];
  const w = host.world;
  if (!S) return { ok: false, why: 'no such spell' };
  const now = w.time ?? 0;
  if (spell === 'shield') {
    const dur = S.dur * (0.7 + 0.6 * skillOf(m));
    const hp = S.hp * (0.7 + 0.6 * skillOf(m));
    m.shield = { t0: now, until: now + dur, hp, max: hp, by: m };
    (w.events ??= []).push({ type: 'shield', pos: m.p.slice(), time: now, name: 'a shield round him', dur });
    return { ok: true, at: m.p.slice() };
  }
  const e = eyeOf(m);
  const d = aimOf(m, o);
  const dl = Math.hypot(...d) || 1;
  const dir = d.map((x) => x / dl);
  if (spell === 'bookPull') {
    const range = S.range * (0.7 + 0.6 * skillOf(m));
    const found = pullable(host, m, range);
    if (!found.length) return { ok: false, why: 'nothing loose to pull in' };
    const list = found.slice(0, PULL_MAX).map(({ o }) => o);
    (w.bookPulls ??= []).push({ by: m, list, range, t0: now });
    (w.events ??= []).push({ type: 'bookPull', pos: e.slice(), time: now, n: list.length });
    return { ok: true, at: e.slice(), n: list.length };
  }
  // forcePush: away along his aim (an aimed point: away from him towards it)
  let pushDir = dir;
  const range = S.range;
  const speed = S.speed * (0.7 + 0.6 * skillOf(m));
  let pushed = 0;
  // loose things: knocked flying along the push, less as they are heavier
  for (const o of pullable(host, m, range).map((x) => x.o)) {
    const v = [o.p[0] - e[0], o.p[1] - e[1] + 0.4, o.p[2] - e[2]];
    const dl2 = Math.hypot(...v) || 1;
    const away = [(v[0] / dl2) * 0.55 + pushDir[0] * 0.45, (v[1] / dl2) * 0.35 + pushDir[1] * 0.45 + 0.35, (v[2] / dl2) * 0.55 + pushDir[2] * 0.45];
    const solid = Math.hypot(...away) || 1;
    const k = speed * Math.min(1, Math.sqrt(40 / Math.max(1, o.mass ?? 40)));
    const vel = away.map((c) => (c / solid) * k);
    if (host.rigid?.knockLoose) host.rigid.knockLoose(o, vel);
    else {
      o.v = vel.slice();
      o.flying = true;
    }
    pushed++;
  }
  // men in the way: flung along it (not himself, not the dead, not one already thrown/held)
  for (const t of w.enemies ?? []) {
    if (!t.p || t.dead || t === m || t.thrown || t.tkHeld) continue;
    const v = [t.p[0] - e[0], t.p[1] - e[1], t.p[2] - e[2]];
    const dist = Math.hypot(...v);
    if (dist > range || dist < 1e-6) continue;
    const along = (v[0] * pushDir[0] + v[1] * pushDir[1] + v[2] * pushDir[2]) / dist;
    if (along < 0.4) continue;
    const k = speed * (1 - dist / range) * 0.8 + 3;
    startFlung(t, { v: pushDir.map((c) => c * k), cause: 'forcePush', stun: 1.5, from: t.p[1] }, now);
    t.thrown.dir = [pushDir[0], pushDir[2]];
    pushed++;
  }
  if (!pushed) return { ok: false, why: 'nothing to push' };
  (w.events ??= []).push({ type: 'forcePush', pos: e.slice(), time: now, n: pushed });
  return { ok: true, at: e.slice(), n: pushed };
}

/** Every step: the book's pull (each drawn in, vanishing at BOOK_R), shields spent. */
export function stepBookSpells(host, dt) {
  const w = host.world;
  const now = w.time ?? 0;
  // shields: gone at their time (or broken in shieldAbsorb)
  for (const m of [...(w.enemies ?? []), ...(host.playerMage?.() ? [host.playerMage()] : [])]) {
    const S = m.shield;
    if (S && (now >= S.until || (S.hp ?? 0) <= 0 || m.dead)) m.shield = null;
  }
  if (!w.bookPulls?.length) return;
  const keep = [];
  for (const P of w.bookPulls) {
    const m = P.by;
    if (!m?.p || m.dead) continue;
    const book = [m.p[0], m.p[1] + CHEST, m.p[2]];
    const left = [];
    for (const o of P.list) {
      if (o.gone || o.held) continue;
      const d = dist3(o.p, book);
      if (d <= BOOK_R) {
        vanishLoose(host, o);
        continue;
      }
      // drawn in towards the book (its body is its own: the pull moves the thing, and its body)
      const k = Math.min(1, dt * (2.2 + 6 / Math.max(1, d)));
      const np = [o.p[0] + (book[0] - o.p[0]) * k, o.p[1] + (book[1] - o.p[1]) * k, o.p[2] + (book[2] - o.p[2]) * k];
      o.p = np;
      const rig = host.rigid;
      const b = rig?.loose?.get?.(o);
      if (b) {
        b.pos = np.slice();
        b.vel = [0, 0, 0];
        b.wake?.();
      }
      left.push(o);
    }
    if (left.length) keep.push({ ...P, list: left });
  }
  w.bookPulls = keep;
}
