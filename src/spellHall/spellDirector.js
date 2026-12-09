/**
 * The spell hall's film played (?scenario=spellHall; PLAN3 DW): the office raid's director
 * (src/office/officeMovie.js: the cast taken from the world by name, put and walked; the beats,
 * their cues and waits, cinema/filmScript.js stepBeat; the shots and frame(); jump and playTo) over
 * the hall's one place, with what a spell hall needs:
 *
 *   hall()            the cast adopted (the magician, his apprentices, the brutes) and the hall
 *                     snapshot taken the first time (spellHall/hallReset.js)
 *   reset(spell)      the hall as it was (the weather, the zones, the voxels, the bodies, the men),
 *                     the cast on their marks, the magician's focus full and no cooldown
 *   castNow(spell)    the magician casts it at its target (spellHall/spellFilm.js SPELL_RULES:
 *                     sim.castSpell, or telekinesis: ai/telekinesis.js grab / grabPerson)
 *   throwHeld(at)     what he holds by telekinesis thrown at a point
 *   toss(kinds, v)    the hall's loose things thrown up (to show a gravity or a time zone on them)
 *
 * The men a zone acts on are left to it ("loose": the film does not set their clip or hold them
 * still: sim/zoneBodies.js floats, pins, drags them); a man walked by the film walks at his own
 * time's rate (sim/timeZones.js m.timeRate: slowed in a slow zone, quick in a haste).
 *
 *   const I = new SpellDirector(stage, { script }); I.update(dt); I.frame(); I.jump('spell:gust')
 */
import { OfficeDirector } from '../office/officeMovie.js';
import { grab, grabPerson, release } from '../ai/telekinesis.js';
import { snapshotHall, restoreHall } from './hallReset.js';
import { HALL, CAST } from './spellHallScene.js';
import { ruleOf, MAGIC_SKILL, TARGETS } from './spellRules.js';
import { groundAt } from '../sim/ground.js';
import { passDrag } from '../sim/passThrough.js';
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

export class SpellDirector extends OfficeDirector {
  constructor(stage, opts = {}) {
    super(stage, opts);
    this.snap = null;
    this.casts = [];
  }

  // ---------------------------------------------------------------- the hall

  /** A point of the hall (x, z) at a height over its ground. */
  at(xz, up = 0) {
    return [xz[0], floorAt(this.w, xz[0], xz[1]) + up, xz[1]];
  }
  /** A named target of the rules (spellRules.js TARGETS): a point now (a man: his chest; a body: its middle). */
  target(name) {
    if (Array.isArray(name)) return name.slice();
    if (typeof name === 'function') return name(this);
    const T = TARGETS[name];
    if (!T) return null;
    if (T.man) {
      const e = this.man(T.man);
      return e ? [e.p[0], e.p[1] + (T.up ?? 1.2), e.p[2]] : null;
    }
    if (T.body) {
      const b = this.body(T.body);
      return b ? b.pos.slice() : null;
    }
    if (T.men) {
      const ms = T.men.map((id) => this.man(id)).filter(Boolean);
      if (!ms.length) return null;
      const c = [0, 0, 0];
      for (const e of ms) for (let k = 0; k < 3; k++) c[k] += e.p[k] / ms.length;
      c[1] += T.up ?? 1;
      return c;
    }
    return this.at(T.at, T.up ?? 0);
  }
  /** A rigid body of the hall's furniture by its kind (the chair, the vase …). */
  body(kind) {
    const f = (this.w.furniture ?? []).find((x) => x.kind === kind);
    return f?.body ?? (this.sim().rigid?.physics?.bodies ?? []).find((b) => b.userData?.furniture?.kind === kind) ?? null;
  }
  /** The cast taken from the world (by their names), the snapshot the first time. */
  hall() {
    const w = this.w;
    // (another world than the one it took: the page's stand-in ground replaced by the scene's, an edit:
    // its cast and its snapshot taken again from this one)
    if (this.hallWorld !== w) {
      for (const id of [...this.cast.keys()]) this.release(id);
      this.snap = null;
      this.hallWorld = w;
    }
    for (const [id, name] of Object.entries(CAST)) {
      if (this.cast.get(id)?.e) continue;
      const e = (w.enemies ?? []).find((x) => x.name === name);
      if (!e) continue;
      const c = this.adopt(id, e);
      c.loose = id.startsWith('brute');
      // (all of the hall on your side: when the film hands it to you, a walk in it is peaceful)
      e.side = 'blue';
    }
    const m = this.man('magus');
    if (m) {
      m.focus = 100;
      // (a middling hand at it: his zones about 10 s, long enough to watch them work and end)
      m.magicSkill = MAGIC_SKILL;
    }
    if (!this.snap) this.snap = snapshotHall(this.sim(), this.sim().magicHost?.().weather?.() ?? this.sim().weather);
    return m;
  }
  /** The hall as it was before any spell, the cast on their marks. */
  reset(spell = null) {
    const m0 = this.hall();
    if (this.snap) restoreHall(this.sim(), this.snap, { weather: (patch) => this.weather(patch) });
    const m = this.man('magus') ?? m0;
    const R = spell ? ruleOf(spell) : {};
    const from = R.from ?? HALL.mark;
    this.put('magus', this.at(from), { yaw: HALL.markYaw, anim: 'idle' });
    for (const [id, xz] of Object.entries(HALL.apprentices)) this.put(id, this.at(xz), { anim: 'idle', face: this.at(HALL.mark, 1.5) });
    for (const [id, xz] of Object.entries(HALL.brutes)) this.put(id, this.at(xz), { anim: 'idle', face: this.at(HALL.mark, 1.5) });
    if (m) {
      m.focus = 100;
      m.spellReady = {};
      m.casting = null;
      m.magicSkill = MAGIC_SKILL;
    }
    this.mark(`reset:${spell ?? 'all'}`, { again: true });
  }
  /** He turns to a point (and his aim with it). */
  aimAt(m, p) {
    const d = norm(sub(p, [m.p[0], m.p[1] + 1.5, m.p[2]]));
    m.yaw = Math.atan2(d[0], d[2]);
    m.aimDir = d;
    const c = this.cast.get('magus');
    if (c) c.face = null;
    return d;
  }

  // ---------------------------------------------------------------- the spells

  /** He casts it at its target (its rule); the cast's event is the world's (type 'spell'). */
  castNow(spell, over = {}) {
    const R = { ...ruleOf(spell), ...over };
    const m = this.man('magus');
    const sim = this.sim();
    if (!m || !sim) return { ok: false, why: 'no magician' };
    m.focus = 100;
    const now = this.w.time ?? 0;
    let res;
    if (R.tk) {
      // telekinesis: what is named taken hold of (a man: Telekinesis on people)
      const isMan = !!TARGETS[R.tk]?.man;
      const p = this.target(R.tk);
      if (p) this.aimAt(m, p);
      if (isMan) res = grabPerson(m, this.man(TARGETS[R.tk].man), { now });
      else res = grab(m, this.body(TARGETS[R.tk]?.body ?? R.tk));
      if (res.ok) {
        // (a thing held up in front of him, over the heads; a man held where he is aimed at, his chest:
        // lifted off his feet by the hold itself, ai/telekinesis.js personHold)
        if (p && !isMan) this.aimAt(m, [p[0], p[1] + 1.4, p[2]]);
        m.anim = 'castSpell';
        m.casting = { spell, t0: now, dur: 0.8, dir: m.aimDir.slice() };
        (this.w.events ??= []).push({ type: 'spell', name: spell, pos: [m.p[0], m.p[1] + 1.5, m.p[2]], time: now, by: m.name });
      }
    } else {
      const o = {};
      if (R.self) o.self = true;
      if (R.to) o.to = R.to;
      if (R.power) o.power = R.power;
      if (R.dir) o.dir = R.dir.slice();
      const at = R.target ? this.target(R.target) : null;
      if (at) {
        o.at = at;
        if (R.r) o.r = R.r;
        this.aimAt(m, at);
      } else if (o.dir) m.yaw = Math.atan2(o.dir[0], o.dir[2]);
      res = sim.castSpell ? sim.castSpell(m, spell, o) : { ok: false, why: 'no castSpell' };
    }
    this.casts.push({ spell, beat: this.beat?.id ?? null, t: +this.t.toFixed(2), ok: !!res?.ok, why: res?.why ?? '' });
    this.mark(`cast:${spell}`, { again: true, ok: !!res?.ok, why: res?.why ?? '' });
    if (!res?.ok) console.warn(`spell hall: ${spell} not cast: ${res?.why}`);
    return res;
  }
  /** What he holds by telekinesis, thrown at a point (a name of TARGETS or [x, y, z]). */
  throwHeld(at, speed = 14) {
    const m = this.man('magus');
    if (!m?.tk) return null;
    const p = this.target(at);
    if (p) this.aimAt(m, p);
    m.anim = 'castSpell';
    m.casting = { spell: 'telekinesis', t0: this.w.time ?? 0, dur: 0.6, dir: m.aimDir.slice() };
    const out = release(m, { throw: speed });
    this.mark('thrown', { again: true });
    return out;
  }
/** A round fired from a point along dir (no shooter: the film's; sim/wounds.js shoot: through a fluid wall too). */
  shoot(from, dir, o = {}) {
    const sim = this.sim();
    if (!sim) return null;
    const out = shoot(sim, from, dir, { weapon: 'rifle', ...o });
    this.mark('shot', { again: true, through: !!out?.through });
    return out;
  }
  /** A stone thrown from p at v (sim/explosions.js: it lands with a knock; through a fluid wall, slowed). */
  throwStone(p, v) {
    (this.w.projectiles ??= []).push({ type: 'stone', p: p.slice(), v: v.slice(), age: 0 });
    this.mark('stone', { again: true });
  }
  /** The hall's loose things (furniture of these kinds) thrown up at v m/s, a little apart. */
  toss(kinds = ['vase', 'pot', 'sideTable'], v = 5) {
    kinds.forEach((k, j) => {
      const b = this.body(k);
      if (!b) return;
      b.wake?.();
      b.applyImpulse([(j - 1) * 0.4 * b.mass, v * b.mass, 0.3 * b.mass]);
    });
    this.mark('tossed', { again: true });
  }

  // ---------------------------------------------------------------- the cast

  /**
   * As the office's, but: a man a zone has (afloat, pinned) or one left loose is left to the world;
   * one walked walks at his time's rate; a clip of his cast (castSpell, castSky) plays out.
   */
  placeOne(c, dt) {
    const e = c.e;
    if (e.dead || e.thrown || e.tkHeld || e.zoneFloat || e.pinned) return;
    if (!e.actTask) e.actTask = 'film';
    if (c.loose && !c.path.length) return;
    if (e.casting && !c.path.length) return;
    // (his time's rate; wading through a wall made fluid: its drag, sim/passThrough.js)
    const k = (e.timeRate ?? 1) * passDrag(this.w, e.p);
    super.placeOne(c, dt * k);
  }
}

export { HALL };
