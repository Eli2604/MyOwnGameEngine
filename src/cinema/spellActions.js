/**
 * The spell hall's acts for the film director (cinema/filmDirector.js; PLAN3 DW, HE): what a film of a magician's
 * hall needs, done on the director I's place (the cast taken from the world by name, the hall's snapshot):
 *
 *   hall(I)            the cast adopted (the magician, his apprentices, the brutes: HALL.cast) and the hall
 *                      snapshot taken the first time (cinema/hallReset.js)
 *   reset(I, spell)    the hall as it was (the weather, the zones, the voxels, the bodies, the men),
 *                      the cast on their marks, the magician's focus full and no cooldown
 *   castNow(I, spell)  the magician casts it at its target (cinema/spellRules.js: sim.castSpell, or
 *                      telekinesis: ai/telekinesis.js grab / grabPerson); I.casts keeps each
 *   throwHeld(I, at)   what he holds by telekinesis thrown at a point
 *   toss(I, kinds, v)  the hall's loose things thrown up (to show a gravity or a time zone on them)
 *   shootFrom(I, from, dir), throwStone(I, p, v)   a round, a stone (through a fluid wall)
 *   at(I, xz, up), target(I, name), body(I, kind)   the hall's points, targets and bodies
 *
 * The men a zone acts on are left to it ("loose": the director does not set their clip or hold them
 * still: sim/zoneBodies.js floats, pins, drags them); a man walked by the film walks at his own time's rate.
 */
import { grab, grabPerson, release } from '../ai/telekinesis.js';
import { snapshotHall, restoreHall } from './hallReset.js';
import { HALL, ruleOf, MAGIC_SKILL, TARGETS } from './spellRules.js';
import { groundAt } from '../sim/ground.js';
import { shoot } from '../sim/wounds.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (v) => {
  const L = Math.hypot(...v) || 1;
  return v.map((x) => x / L);
};

/**
 * The top of the ground at x, z: down from a little over the court's paving (HALL.ground) to the
 * first solid (the pond's water too), the lowest of a few spots round it (not up a dummy's post).
 */
export function floorAt(w, x, z, from = HALL.ground + 0.6) {
  // (sim/ground.js: the first voxel down, the pond's water too)
  const o = { from, through: 'none', liquid: true, sea: false, ice: false, bodies: false };
  const col = (px, pz) => groundAt(w, px, pz, o)?.y ?? 0;
  let lo = col(x, z);
  for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) lo = Math.min(lo, col(x + dx, z + dz));
  return lo;
}

/** A point of the hall (x, z) at a height over its ground. */
export function at(I, xz, up = 0) {
  return [xz[0], floorAt(I.w, xz[0], xz[1]) + up, xz[1]];
}
/** A named target of the rules (spellRules.js TARGETS): a point now (a man: his chest; a body: its middle). */
export function target(I, name) {
  if (Array.isArray(name)) return name.slice();
  if (typeof name === 'function') return name(I);
  const T = TARGETS[name];
  if (!T) return null;
  if (T.man) {
    const e = I.man(T.man);
    return e ? [e.p[0], e.p[1] + (T.up ?? 1.2), e.p[2]] : null;
  }
  if (T.body) {
    const b = body(I, T.body);
    return b ? b.pos.slice() : null;
  }
  if (T.men) {
    const ms = T.men.map((id) => I.man(id)).filter(Boolean);
    if (!ms.length) return null;
    const c = [0, 0, 0];
    for (const e of ms) for (let k = 0; k < 3; k++) c[k] += e.p[k] / ms.length;
    c[1] += T.up ?? 1;
    return c;
  }
  return at(I, T.at, T.up ?? 0);
}
/** A rigid body of the hall's furniture by its kind (the chair, the vase …). */
export function body(I, kind) {
  const f = (I.w.furniture ?? []).find((x) => x.kind === kind);
  return f?.body ?? (I.sim().rigid?.physics?.bodies ?? []).find((b) => b.userData?.furniture?.kind === kind) ?? null;
}
/** The cast taken from the world (by their names), the snapshot the first time. */
export function hall(I) {
  const w = I.w;
  I.casts ??= [];
  // (another world than the one it took: the page's stand-in ground replaced by the scene's, an edit:
  // its cast and its snapshot taken again from this one)
  if (I.hallWorld !== w) {
    for (const id of [...I.cast.keys()]) I.release(id);
    I.snap = null;
    I.hallWorld = w;
  }
  for (const [id, name] of Object.entries(HALL.cast)) {
    if (I.cast.get(id)?.e) continue;
    const e = (w.enemies ?? []).find((x) => x.name === name);
    if (!e) continue;
    const c = I.adopt(id, e);
    c.loose = id.startsWith('brute');
    // (all of the hall on your side: when the film hands it to you, a walk in it is peaceful)
    e.side = 'blue';
  }
  const m = I.man('magus');
  if (m) {
    m.focus = 100;
    // (a middling hand at it: his zones about 10 s, long enough to watch them work and end)
    m.magicSkill = MAGIC_SKILL;
  }
  if (!I.snap) I.snap = snapshotHall(I.sim(), I.sim().magicHost?.().weather?.() ?? I.sim().weather);
  return m;
}
/** The hall as it was before any spell, the cast on their marks. */
export function reset(I, spell = null) {
  const m0 = hall(I);
  if (I.snap) restoreHall(I.sim(), I.snap, { weather: (patch) => I.weather(patch) });
  const m = I.man('magus') ?? m0;
  const R = spell ? ruleOf(spell) : {};
  const from = R.from ?? HALL.mark;
  I.put('magus', at(I, from), { yaw: HALL.markYaw, anim: 'idle' });
  for (const [id, xz] of Object.entries(HALL.apprentices)) I.put(id, at(I, xz), { anim: 'idle', face: at(I, HALL.mark, 1.5) });
  for (const [id, xz] of Object.entries(HALL.brutes)) I.put(id, at(I, xz), { anim: 'idle', face: at(I, HALL.mark, 1.5) });
  if (m) {
    m.focus = 100;
    m.spellReady = {};
    m.casting = null;
    m.magicSkill = MAGIC_SKILL;
  }
  I.mark(`reset:${spell ?? 'all'}`, { again: true });
}
/** He turns to a point (and his aim with it). */
export function aimAt(I, m, p) {
  const d = norm(sub(p, [m.p[0], m.p[1] + 1.5, m.p[2]]));
  m.yaw = Math.atan2(d[0], d[2]);
  m.aimDir = d;
  const c = I.cast.get('magus');
  if (c) c.face = null;
  return d;
}

/** He casts it at its target (its rule); the cast's event is the world's (type 'spell'). */
export function castNow(I, spell, over = {}) {
  const R = { ...ruleOf(spell), ...over };
  const m = I.man('magus');
  const sim = I.sim();
  if (!m || !sim) return { ok: false, why: 'no magician' };
  m.focus = 100;
  const now = I.w.time ?? 0;
  let res;
  if (R.tk) {
    // telekinesis: what is named taken hold of (a man: Telekinesis on people)
    const isMan = !!TARGETS[R.tk]?.man;
    const p = target(I, R.tk);
    if (p) aimAt(I, m, p);
    if (isMan) res = grabPerson(m, I.man(TARGETS[R.tk].man), { now });
    else res = grab(m, body(I, TARGETS[R.tk]?.body ?? R.tk));
    if (res.ok) {
      // (a thing held up in front of him, over the heads; a man held where he is aimed at, his chest:
      // lifted off his feet by the hold itself, ai/telekinesis.js personHold)
      if (p && !isMan) aimAt(I, m, [p[0], p[1] + 1.4, p[2]]);
      m.anim = 'castSpell';
      m.casting = { spell, t0: now, dur: 0.8, dir: m.aimDir.slice() };
      (I.w.events ??= []).push({ type: 'spell', name: spell, pos: [m.p[0], m.p[1] + 1.5, m.p[2]], time: now, by: m.name });
    }
  } else {
    const o = {};
    if (R.self) o.self = true;
    if (R.to) o.to = R.to;
    if (R.power) o.power = R.power;
    if (R.dir) o.dir = R.dir.slice();
    const p = R.target ? target(I, R.target) : null;
    if (p) {
      o.at = p;
      if (R.r) o.r = R.r;
      aimAt(I, m, p);
    } else if (o.dir) m.yaw = Math.atan2(o.dir[0], o.dir[2]);
    res = sim.castSpell ? sim.castSpell(m, spell, o) : { ok: false, why: 'no castSpell' };
  }
  (I.casts ??= []).push({ spell, beat: I.beat?.id ?? null, t: +I.t.toFixed(2), ok: !!res?.ok, why: res?.why ?? '' });
  I.mark(`cast:${spell}`, { again: true, ok: !!res?.ok, why: res?.why ?? '' });
  if (!res?.ok) console.warn(`spell hall: ${spell} not cast: ${res?.why}`);
  return res;
}
/** What he holds by telekinesis, thrown at a point (a name of TARGETS or [x, y, z]). */
export function throwHeld(I, to, speed = 14) {
  const m = I.man('magus');
  if (!m?.tk) return null;
  const p = target(I, to);
  if (p) aimAt(I, m, p);
  m.anim = 'castSpell';
  m.casting = { spell: 'telekinesis', t0: I.w.time ?? 0, dur: 0.6, dir: m.aimDir.slice() };
  const out = release(m, { throw: speed });
  I.mark('thrown', { again: true });
  return out;
}
/** A round fired from a point along dir (no shooter: the film's; sim/wounds.js shoot: through a fluid wall too). */
export function shootFrom(I, from, dir, o = {}) {
  const sim = I.sim();
  if (!sim) return null;
  const out = shoot(sim, from, dir, { weapon: 'rifle', ...o });
  I.mark('shot', { again: true, through: !!out?.through });
  return out;
}
/** A stone thrown from p at v (sim/explosions.js: it lands with a knock; through a fluid wall, slowed). */
export function throwStone(I, p, v) {
  (I.w.projectiles ??= []).push({ type: 'stone', p: p.slice(), v: v.slice(), age: 0 });
  I.mark('stone', { again: true });
}
/** The hall's loose things (furniture of these kinds) thrown up at v m/s, a little apart. */
export function toss(I, kinds = ['vase', 'pot', 'sideTable'], v = 5) {
  kinds.forEach((k, j) => {
    const b = body(I, k);
    if (!b) return;
    b.wake?.();
    b.applyImpulse([(j - 1) * 0.4 * b.mass, v * b.mass, 0.3 * b.mass]);
  });
  I.mark('tossed', { again: true });
}

export { HALL };
