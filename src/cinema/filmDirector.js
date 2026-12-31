/**
 * The one director of a film of places (PLAN3 HE, FEAT-205 (b)): it plays a film script (cinema/filmScript.js
 * hydrateFilm: beats, cues, shots) on a stage (cinema/filmStage.js headless, cinema/filmPlayer.js in the page), without
 * three.js. The intro, the office raid and the spell hall are this with their scene file's film; what differs between
 * them is the film's data (`film.director`, below), not code.
 *
 *   const I = new FilmDirector(stage, { script });
 *   I.update(dt)        each frame (s of the film: the world runs alongside at 1×)
 *   I.frame(dt)         the camera now: { pos, target, params, black, caption, line, cut, shot, light, feed }
 *   I.jump(beatId)      start at a beat (its own setup: a beat stands on its own); playTo(at, stepWorld)
 *   I.skip()            to the end (control handed over)
 *   I.done, I.beat, I.t, I.bt, I.log (the key events: [{ t, beat, kind, … }])
 *
 * The stage: sim(place, build?), current(), activate(place), origin(place), weather(patch), caption(text|null),
 * line({ who, name, text } | null), handOver({ place, p, yaw, … }), prepare?(place).
 *
 * Its cast, two kinds (both by id: put, walk, arrived, the actions of the script):
 *   made     a person of the film's own (the film's `cast`: name and clothes, operator/rig.js 'gentleman'), in the
 *            world of the place it plays in, carried with it; its spots { f: 'w' | 's', q } (the place, or aboard
 *            the film's ship, her frame: her deck carries him)
 *   adopted  a world agent taken into the film by name (adopt(id, e): the AI leaves him alone, a squad all of whose
 *            men are the film's has its own AI held); while a world system has him (a rope, an act, a throw, a seat;
 *            with director.magic a zone of magic, telekinesis) the film leaves him to it
 *
 * film.director (data, the film's scene file):
 *   places   [place …]: the places it watches all at once (the world's events of each, sim/events.js), else the
 *            running one's from now on
 *   ships    { ours: { nation }, pirates: { nation, place } }: the film's ship (carried with the film from place to
 *            place, src/vehicles/ship/frigateWorld.js) and her enemy; their subjects 'ours', 'pirates'
 *   clock    'after': a jump's setup marks at the clock it was at (the intro's, as its golden recordings have it)
 *   magic    the adopted cast are left to the zones of magic and telekinesis (afloat, pinned, held), walk at their time's
 *            rate and through a fluid wall slowed, a man casting plays his clip out, one left loose is the world's
 */
import { MODELS } from '../models/index.js';
import { evalCamera, smoothTowards } from './rig.js';
import { ease } from './keyframes.js';
import { lookOf } from './filmLook.js';
import { stepBeat, isSpot, spotPoint } from './filmScript.js';
import { carryFrigate, getUnderWay } from '../vehicles/ship/frigateWorld.js';
import { carToWorld } from '../sim/carPhysics.js';
import { leaveCar } from '../sim/cars.js';
import { shoot } from '../sim/wounds.js';
import { startMelee, resolveMelee, applyMelee, MELEE } from '../ai/melee.js';
import { stepOnBoard } from '../sim/boards.js';
import { MATERIALS } from '../sim/materials.js';
import { sideOf } from '../ai/sides.js';
import { worldCursor } from '../sim/events.js';
import { mulberry32 } from '../sim/rng.js';
import { groundAt } from '../sim/ground.js';
import { passDrag } from '../sim/passThrough.js';
import { giveWay, muzzleBlocked, AIM_LOWERED } from '../ai/giveWay.js';
import { seatNear } from '../sim/acts.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const hdist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Put to sit (these clips), he sits on the free chair within SIT_REACH m of where he is put (sim/acts.js seatNear). */
export const SITTING = { deskSit: 1, sitChair: 1 };
export const SIT_REACH = 1.0;
/** Up off the chair he sits on (he goes on standing where he is told). */
function unseat(e) {
  if (!e?.seated) return;
  e.seated.by = null;
  e.seated.at = null;
  e.seated = null;
}

/** The camera model's parameters with every default (library/models/camera.json), for a shot's own. */
export function cameraDefaults() {
  const out = {};
  for (const [k, s] of Object.entries(MODELS.camera.params)) out[k] = s.value;
  return out;
}

/** A seeded random (mulberry32): a film's Math.random while it runs headless (the same film each time). */
export const seeded = (seed = 1) => mulberry32(seed >>> 0 || 1);

/** A person of the film's own (a world agent the AI leaves alone: actTask 'intro'), dressed as `look` says. */
export function castMember(id, look) {
  return {
    id, name: look.name, p: [0, 0, 0], yaw: 0, side: 'neutral', civilian: true, actTask: 'intro', guardCtl: true, intro: true,
    anim: 'idle', moving: false, speed: 0, health: 100, mass: 75, kitKg: 0, careful: true,
    looks: { skin: look.skin ?? 'light', hair: look.hair ?? 'short', hairColour: look.hairColour ?? '#4a3020', seed: id },
    outfit: { id: look.outfit ?? 'gentleman', cloth: look.coat, mix: 1, waistcoat: look.waistcoat, breeches: look.breeches, hat: look.hat, trim: look.trim },
    // (the bare body: his own face and ears, no ear defenders, goggles or beard; bare hands, not gloves:
    // render/bareFigure.js, as a voyage's seamen and the feast's guests wear it)
    body: 'bare',
    kitGiven: true, kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false, medkit: 'none', water: 0 }, loadout: 'unarmed',
  };
}

/** The ground's top (place frame y) at (x, z): the first voxel down from the top of the world, water too (sim/ground.js). */
export function groundY(w, x, z, fallback = 0) {
  return groundAt(w, x, z, FIRST)?.y ?? fallback;
}
const FIRST = { through: 'none', liquid: true, sea: false, ice: false, bodies: false };

/** The figure's yaw (atan2 of its forward x, z) of a ship's heading. */
const figYaw = (heading) => Math.atan2(Math.cos(heading), -Math.sin(heading));

export class FilmDirector {
  constructor(stage, { script, seed = 1 } = {}) {
    this.stage = stage;
    this.script = script;
    this.seed = seed;
    const D = script.director ?? {};
    this.places = D.places ?? null;
    this.ships = D.ships ?? null;
    this.clockAfter = D.clock === 'after';
    this.magic = !!D.magic;
    this.t = 0; // s of the film
    this.bi = -1; // the beat now
    this.bt = 0; // s into it
    this.log = [];
    this.cast = new Map();
    this.done = false;
    this.handed = false;
    this.cueDone = new Set();
    this.shotState = { key: null, pos: null, look: null };
    this.lineNow = null;
    this.captionNow = null;
    this.weatherT = 0;
    this.timers = [];
    this.beats = script.beats;
    this.start = [];
    let t = 0;
    for (const B of this.beats) {
      this.start.push(t);
      t += B.dur;
    }
    this.duration = t;
  }

  get beat() {
    return this.beats[this.bi] ?? null;
  }
  /** The beat at a film time. */
  beatAt(t) {
    let k = 0;
    while (k + 1 < this.beats.length && t >= this.start[k + 1]) k++;
    return k;
  }
  /** Do something dt s of the film from now (a gun after the one before it). */
  later(dt, fn) {
    this.timers.push({ at: this.t + dt, fn });
  }
  mark(kind, more = {}) {
    if (!more.again && this.log.some((e) => e.kind === kind)) return;
    this.log.push({ t: +this.t.toFixed(2), beat: this.beat?.id ?? null, kind, ...more });
  }
  saw(kind) {
    return this.log.find((e) => e.kind === kind) ?? null;
  }
  /** Seconds of the film since a key event (-Infinity: not yet). */
  since(kind) {
    const e = this.saw(kind);
    return e ? this.t - e.t : -Infinity;
  }

  // ---------------------------------------------------------------- the world through the stage

  sim(place = this.stage.current()) {
    return this.stage.sim(place);
  }
  get w() {
    return this.sim().world;
  }
  /** The places the film plays in (its own list, else the scene's zones). */
  placeNames() {
    return this.places ?? Object.keys(this.stage.scene?.zones ?? {});
  }
  /** The film's ship (director.ships.ours: wherever she is now), or null. */
  ours() {
    const N = this.ships?.ours?.nation;
    if (!N) return null;
    if (this._ours && this.whereShip(this._ours) != null) return this._ours;
    for (const pl of [this.stage.current(), ...(this.places ?? [])]) {
      const F = this.stage.sim(pl, pl === this.stage.current())?.world.frigates?.find((f) => f.nation === N);
      if (F) return (this._ours = F);
    }
    return null;
  }
  /** Her enemy (director.ships.pirates: in its place, not built for it). */
  pirates() {
    const P = this.ships?.pirates;
    if (!P) return null;
    return this.stage.sim(P.place, false)?.world.frigates?.find((f) => f.nation === P.nation) ?? null;
  }
  /** The place whose world a ship is in (a film of one place, no places of its own: the running one's). */
  whereShip(F) {
    for (const pl of this.places ?? [this.stage.current()]) if (this.stage.sim(pl, false)?.world.frigates?.includes(F)) return pl;
    return null;
  }
  /** The place that plays the beat made the running one: the film's ship carried across the world to it, its made cast with it. */
  goTo(place) {
    const F = this.ours();
    const from = F ? this.whereShip(F) : null;
    if (F && from && from !== place) {
      const a = this.stage.origin(from), b = this.stage.origin(place);
      if (F.mode === 'berth') getUnderWay(this.stage.sim(from), F);
      carryFrigate(F, this.stage.sim(from), this.stage.sim(place), [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    }
    // (the made cast go with the place: they are its world's people; the adopted are their world's)
    let w = null;
    for (const c of this.cast.values()) {
      if (!c.made) continue;
      w ??= this.stage.sim(place).world;
      if (c.world === w) continue;
      if (c.world) c.world.enemies = c.world.enemies.filter((e) => e !== c.e);
      (w.enemies ??= []).push(c.e);
      c.world = w;
    }
    if (this.stage.current() !== place) this.stage.activate(place);
  }
  /** The car of the running place the scene marked (params.film: 'van', 'oncoming'). */
  car(film = 'van') {
    return (this.w.cars ?? []).find((c) => c.params?.film === film) ?? null;
  }
  /** A squad of the running place by its call sign. */
  squad(unit) {
    return this.sim().squadMap?.get(unit) ?? null;
  }
  /** The film's helicopter in the running place (its Helicopter, once it flies). */
  heli() {
    const s = (this.w.helis ?? []).find((h) => h.film);
    return s?.ai ?? null;
  }
  /** The yard's captain of the film's ship (src/world/transport/sea/shipyard.js: its own figure): { p (place), yaw }. */
  captainMan() {
    const F = this.ours();
    const pl = F ? this.whereShipyard() : null;
    const Y = pl ? this.stage.sim(pl, false)?.world.shipyard : null;
    const m = Y && F ? Y.captains.get(F) : null;
    if (!m) return null;
    const p = Y.toWorld(m.p ?? m.q);
    const f = Y.dirToWorld(m.f ?? [1, 0, 0]);
    return { p, yaw: Math.atan2(f[0], f[2]) };
  }
  /** The place with a shipyard (the film's first: its docks). */
  whereShipyard() {
    return this.places?.[0] ?? null;
  }

  // ---------------------------------------------------------------- the cast

  /** One of the cast: taken already, or made the first time from the film's cast (its look), in the running place's world. */
  person(id) {
    let c = this.cast.get(id);
    if (c) return c;
    const look = this.script.cast?.[id];
    if (!look) return null;
    const e = castMember(id, look);
    const w = this.w;
    (w.enemies ??= []).push(e);
    c = { id, e, made: true, world: w, path: [], at: null, face: null, anim: 'idle', speed: 1.3 };
    this.cast.set(id, c);
    return c;
  }
  man(id) {
    return this.cast.get(id)?.e ?? null;
  }
  /** A made person out of the film (gone from his world). */
  drop(id) {
    const c = this.cast.get(id);
    if (!c) return;
    if (c.world) c.world.enemies = c.world.enemies.filter((e) => e !== c.e);
    this.cast.delete(id);
  }
  /** e taken into the film as id (the AI leaves him alone; a squad all of whose men are the film's has its senses off). */
  adopt(id, e) {
    if (!e) return null;
    const old = this.cast.get(id);
    if (old && old.e !== e) this.release(id);
    let c = this.cast.get(id);
    if (!c) {
      c = { id, e, path: [], at: null, face: null, anim: 'idle', speed: 1.3, after: null, delay: 0, walked: 0 };
      this.cast.set(id, c);
    }
    e.filmId = id;
    e.actTask ??= 'film';
    e.path = null;
    e.moving = false;
    this.quiet();
    return c;
  }
  /** An adopted man back to his AI. */
  release(id) {
    const c = this.cast.get(id);
    if (!c) return;
    if (c.e.actTask === 'film') c.e.actTask = null;
    c.e.filmId = null;
    this.cast.delete(id);
    this.quiet();
  }
  /**
   * A squad with a man of the film's in it is the film's while he is: its own AI does not step (it
   * would order him about: a fall-back, a bound; it costs, and it talks). Its radio, its marks
   * (ai/blockedWay.js, ai/laserMark.js) still work for the film's calls.
   */
  quiet() {
    for (const sq of this.sim().squads ?? []) {
      const ms = sq.members?.() ?? [];
      const held = ms.some((m) => m.filmId && !m.dead);
      if (held && !sq.filmStep) {
        sq.filmStep = sq.step;
        sq.step = () => {};
      } else if (!held && sq.filmStep) {
        sq.step = sq.filmStep;
        sq.filmStep = null;
      }
      sq.filmHeld = held;
    }
  }
  /** A spot: { f: 'w' (the place) | 's' (aboard the film's ship, her frame), q } → the place frame now. */
  toW(sp) {
    if (sp.f === 's') {
      const F = this.ours();
      return F ? F.ship.toWorld(sp.q) : sp.q.slice();
    }
    return sp.q.slice();
  }
  fromW(f, p) {
    if (f === 's') return { f, q: this.ours().ship.toShip(p) };
    return { f, q: p.slice() };
  }
  /** Put one of the cast at a point or spot (standing as anim, facing a point or a yaw). */
  put(id, sp, { anim = 'idle', face = null, yaw = null } = {}) {
    const c = this.person(id);
    if (!c) return null;
    if (c.made) {
      c.at = sp.f ? { f: sp.f, q: sp.q.slice() } : { f: 'w', q: sp.slice() };
      c.path = [];
      c.anim = anim;
      c.face = face;
      this.placeOne(c, 0);
      return c;
    }
    const e = c.e;
    // (put: he is there now; getting into or out of a car he was in the middle of is over, out of it: a jump)
    if (e.alighting || e.boarding) {
      const car = (e.alighting ?? e.boarding).car;
      if (car?.seats?.some((s) => s.who === e)) leaveCar(car, e);
      for (const s of car?.seats ?? []) if (s.coming === e) s.coming = null;
      e.alighting = e.boarding = null;
      e.inCar = null;
      e.aboard = null;
    }
    // (and put out of a car's seat he was in)
    if (e.inCar && !e.inCar.bk) {
      if (e.inCar.seats?.some((s) => s.who === e)) leaveCar(e.inCar, e);
      e.inCar = null;
    }
    c.path = [];
    c.delay = 0;
    c.anim = anim;
    c.face = face;
    e.p = sp.f ? this.toW(sp) : sp.slice();
    if (yaw != null) e.yaw = yaw;
    e.moving = false;
    e.speed = 0;
    e.anim = anim;
    e.vel = [0, 0, 0];
    // (off the chair he sat on; put to sit, on the free chair by where he is put, facing its way: not in the
    // desk in front of it, FEAT-242 12)
    unseat(e);
    const seat = SITTING[anim] ? seatNear(this.w, e.p, SIT_REACH) : null;
    if (seat) {
      seat.by = e;
      seat.at = seat.p.slice();
      e.seated = seat;
      e.p = [seat.p[0], seat.p[1] - 0.47, seat.p[2]];
      e.yaw = Math.atan2(seat.facing[0], seat.facing[2]);
      c.face = null;
    }
    this.facePoint(c);
    return c;
  }
  /** Send him along points or spots at a speed; then anim, facing face, where he stops. */
  walk(id, pts, { speed = null, anim = 'idle', face = null, delay = 0, gait = null } = {}) {
    const c = this.person(id);
    if (!c) return null;
    if (c.made) {
      c.path = pts.map((p) => (p.f ? { f: p.f, q: p.q.slice() } : { f: 'w', q: p.slice() }));
      c.speed = speed ?? 1.3;
      c.after = { anim, face };
      c.delay = delay;
      return c;
    }
    c.path = pts.map((q) => (q.f ? this.toW(q) : q.slice()));
    if (c.path.length) unseat(c.e); // (up off his chair to go)
    c.speed = speed ?? 1.4;
    c.after = { anim, face };
    c.delay = delay;
    c.gait = gait;
    return c;
  }
  arrived(id) {
    const c = this.cast.get(id);
    return !!c && !c.path.length;
  }
  facePoint(c) {
    if (!c.face) return;
    const f = this.point(c.face);
    if (f && hdist(f, c.e.p) > 0.05) c.e.yaw = Math.atan2(f[0] - c.e.p[0], f[2] - c.e.p[2]);
  }
  /** Is a world system moving him now (a rope, an act, a throw, a seat, dead)? Then the film leaves him be. */
  busy(e) {
    return !!(e.dead || e.rope || e.act || e.thrown || e.aboard != null || e.inCar || e.alighting || e.boarding || (e.animUntil ?? 0) > (this.w.time ?? 0) && e.meleeAt != null);
  }
  /** Is he in a car's seat (sim/cars.js placeAboard has him)? */
  seated(e) {
    return (this.w.cars ?? []).some((c) => c.seats?.some((s) => s.who === e));
  }
  placeOne(c, dt) {
    if (c.made) return this.placeMade(c, dt);
    const e = c.e;
    if (e.dead) return;
    if (e.rope || e.act || e.thrown || e.aboard != null || e.inCar || e.alighting || e.boarding || this.seated(e)) return; // (getting out of a car: sim/occupants.js has him)
    if (this.magic) {
      // (a zone of magic has him: afloat, pinned; held by telekinesis)
      if (e.tkHeld || e.zoneFloat || e.pinned) return;
      if (!e.actTask) e.actTask = 'film';
      // (one left loose is the world's while he stands; one casting plays his clip out)
      if (c.loose && !c.path.length) return;
      if (e.casting && !c.path.length) return;
      // (his time's rate; wading through a wall made fluid: its drag, sim/passThrough.js)
      dt *= (e.timeRate ?? 1) * passDrag(this.w, e.p);
    }
    // (an act ended: sim/acts.js finished him and left his actTask empty; the film's again)
    if (!e.actTask) e.actTask = 'film';
    const now = this.w.time ?? 0;
    if (c.delay > 0) {
      c.delay -= dt;
      return;
    }
    let moving = false;
    if (c.path.length) {
      const to = c.path[0];
      const d = sub(to, e.p);
      const L = Math.hypot(d[0], d[1], d[2]);
      const step = c.speed * dt;
      if (L <= step || L < 1e-3) {
        e.p = to.slice();
        c.path.shift();
        if (!c.path.length) {
          c.anim = c.after?.anim ?? 'idle';
          c.face = c.after?.face ?? null;
        }
      } else {
        // (the people in his way: round them, not through them; ai/giveWay.js)
        const hl = Math.hypot(d[0], d[2]);
        const u = hl > 1e-3 ? giveWay(e, [d[0] / hl, d[2] / hl], this.w.enemies ?? [], hl, (v) => this.clearAt(e.p[0] + v[0] * 0.3, e.p[1], e.p[2] + v[1] * 0.3), c.speed) : null;
        const k = step * (u?.slow ?? 1);
        if (u) e.p = add(e.p, [u[0] * k * (hl / L), (d[1] / L) * k, u[1] * k * (hl / L)]);
        else e.p = add(e.p, d.map((v) => (v / L) * step));
      }
      moving = L > 1e-3;
      if (moving && Math.hypot(d[0], d[2]) > 0.05) e.yaw = Math.atan2(d[0], d[2]);
      // (on a wooden floor his steps may make it creak: sim/boards.js)
      c.walked += Math.min(L, step);
      if (c.walked > 0.75) {
        c.walked = 0;
        this.footstep(e, c.speed);
      }
    }
    e.moving = moving;
    e.speed = moving ? c.speed : 0;
    e.vel = [0, 0, 0];
    // (a clip of his own playing out: a blow, a signal, a reaction)
    if ((e.animUntil ?? 0) > now && !moving) return;
    if (moving) e.anim = c.gait ?? (c.speed > 2.2 ? 'run' : 'walk');
    else {
      e.anim = c.anim;
      this.facePoint(c);
    }
    // (aiming where he stands with a wall closer than his rifle reaches: he holds it lowered, not through the wall)
    const low = !moving && AIM_LOWERED[e.anim];
    if (low && muzzleBlocked(this.w, e.p, e.yaw, /crouch|kneel/i.test(e.anim))) e.anim = low;
  }
  /** Is there room for him to step at x, z (nothing solid at his knee and his chest)? */
  clearAt(x, y, z) {
    const w = this.w;
    if (!w?.mat || !w.voxelAt) return true;
    for (const dy of [0.5, 1.3]) {
      const i = w.voxelAt(x, y + dy, z);
      if (i >= 0 && w.mat[i]) return false;
    }
    return true;
  }
  /** A made person stepped along his way (in the frame of the point he walks to: aboard, her deck carries him). */
  placeMade(c, dt) {
    const e = c.e;
    let moving = false;
    if (c.delay > 0) c.delay -= dt;
    else if (c.path.length && c.at) {
      const nx = c.path[0];
      const here = this.toW(c.at), to = this.toW(nx);
      const d = sub(to, here);
      const L = Math.hypot(d[0], d[1], d[2]);
      const step = c.speed * dt;
      let p;
      if (L <= step || L < 1e-3) {
        p = to;
        c.path.shift();
        if (!c.path.length) {
          c.anim = c.after?.anim ?? 'idle';
          c.face = c.after?.face ?? null;
        }
      } else p = add(here, d.map((v) => (v / L) * step));
      c.at = this.fromW(nx.f, p);
      moving = L > 1e-3;
      if (moving && Math.hypot(d[0], d[2]) > 0.05) e.yaw = Math.atan2(d[0], d[2]);
    }
    if (!c.at) return;
    const p = this.toW(c.at);
    e.p = p;
    if (!moving && c.face) {
      const f = this.point(c.face);
      if (f && hdist(f, p) > 0.05) e.yaw = Math.atan2(f[0] - p[0], f[2] - p[2]);
    }
    e.moving = moving;
    e.speed = moving ? c.speed : 0;
    e.anim = moving ? (c.speed > 2 ? 'run' : 'walk') : c.anim;
    e.vel = [0, 0, 0];
  }
  /** A step on the floor under him: on wood it may creak (and be heard). */
  footstep(e, speed) {
    const w = this.w;
    const i = w.voxelAt?.(e.p[0], e.p[1] - 0.1, e.p[2]) ?? -1;
    if (i < 0 || !w.mat[i]) return;
    const name = MATERIALS[w.mat[i]]?.name;
    const r = stepOnBoard(w, e.p, name, { pace: speed > 2.2 ? 'run' : speed < 1 ? 'sneak' : 'walk', weight: 95, source: e, voxel: i });
    if (r) this.mark('creak', { again: true, who: e.filmId, dB: +r.dB.toFixed(0) });
  }

  // ---------------------------------------------------------------- the film's orders

  /** He fires `rounds` at a target (a cast id, a point): real rounds (sim/wounds.js shoot). miss: past him (a near miss). */
  fire(id, at, { rounds = 3, gap = 0.12, spread = 0.015, miss = false, anim = null, weapon = null } = {}) {
    const c = this.cast.get(id);
    if (!c || c.e.dead) return;
    const e = c.e;
    const tgt = typeof at === 'string' ? this.man(at) : null;
    const aimAt = () => (tgt ? [tgt.p[0], tgt.p[1] + (tgt.dead ? 0.3 : 1.25), tgt.p[2]] : this.point(at));
    const p0 = aimAt();
    if (!p0) return;
    e.yaw = Math.atan2(p0[0] - e.p[0], p0[2] - e.p[2]);
    c.anim = anim ?? (/crouch|kneel/i.test(c.anim) ? 'kneelShoot' : 'shoot');
    e.anim = c.anim;
    e.aiming = true;
    const side = sideOf(e);
    const kind = weapon ?? (e.loadout === 'pistol' ? 'pistol' : 'rifle');
    for (let k = 0; k < rounds; k++)
      this.later(k * gap, () => {
        if (e.dead || e.thrown) return;
        const w = this.w;
        const q = aimAt();
        if (!q) return;
        const yaw = Math.atan2(q[0] - e.p[0], q[2] - e.p[2]);
        e.yaw = yaw;
        const muzzle = [e.p[0] + Math.sin(yaw) * 0.55, e.p[1] + (/crouch|kneel/i.test(e.anim) ? 1.0 : 1.42), e.p[2] + Math.cos(yaw) * 0.55];
        let dir = sub(q, muzzle);
        const L = Math.hypot(...dir) || 1;
        const r = () => (Math.random() - 0.5) * 2 * spread * L;
        if (miss) dir = [dir[0] + Math.cos(yaw) * (0.6 + Math.random() * 0.5) * (k % 2 ? 1 : -1), dir[1] + 0.3 + Math.random() * 0.5, dir[2] - Math.sin(yaw) * (0.6 + Math.random() * 0.5) * (k % 2 ? 1 : -1)];
        dir = [dir[0] + r(), dir[1] + r(), dir[2] + r()];
        e.flashUntil = w.time + 0.06;
        // (the film's rounds: none into a man of his own side, nor into the man he misses nor the men beside him: a
        // burst thrown a metre wide of one man of a line found the next, FEAT-363's rounds through plaster changing the luck)
        shoot(this.sim(), muzzle, dir, { shooter: e, weapon: kind, ignore: (o) => o === e || sideOf(o) === side || (miss && (o === tgt || (tgt && sideOf(o) === sideOf(tgt)))) || !!o.filmSpare });
        this.shots = (this.shots ?? 0) + 1;
      });
    this.mark(`fire:${side}`, { again: true, who: id, at: typeof at === 'string' ? at : 'point', rounds });
  }
  /** He goes down, dead (the guards' AI's damage: his fall heard; the figure's death). */
  kill(id, how = 'shot') {
    const e = this.man(id);
    if (!e) return;
    if (e.dead) return void this.mark(`down:${id}`, { how });
    const ai = this.sim().ai;
    if (ai?.damage) ai.damage(e, 1000);
    else (e.dead = true), (e.health = 0);
    e.anim = 'die';
    e.animT = this.w.time ?? 0;
    this.mark(`down:${id}`, { how });
  }
  /** A blow or a throw of att's at def (ai/melee.js): it lands at its time (a throw as a body: sim/thrown.js). */
  strike(att, def, kind, { power = 1, damage = true } = {}) {
    const A = this.man(att), D = this.man(def);
    if (!A || !D || A.dead || D.dead) return;
    const now = this.w.time ?? 0;
    A.yaw = Math.atan2(D.p[0] - A.p[0], D.p[2] - A.p[2]);
    D.yaw = Math.atan2(A.p[0] - D.p[0], A.p[2] - D.p[2]);
    startMelee(A, kind, now);
    A.meleeAt = null; // (the film lands it: below)
    const M = MELEE[kind];
    this.later(M.hit, () => {
      const t = this.w.time ?? 0;
      if (A.dead || D.dead) return;
      const d = Math.min(hdist(A.p, D.p), (M.reach?.[1] ?? 1) - 0.05);
      const res = resolveMelee(A, D, kind, Math.max(d, M.reach?.[0] ?? 0.3), { now: t, rand: () => 0.05 });
      if (!damage) res.dmg = 0;
      applyMelee(D, res, t, A, { flight: M.kind === 'throw', power });
      this.mark(`melee:${kind}`, { again: true, att, def, hit: res.hit });
    });
  }
  /** A clip of his own played out (a signal, the radio, a reaction): the film leaves his clip to it that long. */
  play(id, clip, dur = 2) {
    const e = this.man(id);
    if (!e) return;
    e.anim = clip;
    e.animT = this.w.time;
    e.animUntil = this.w.time + dur;
  }
  /** Say a line: the dialogue box, his lips (operator/faceAnim.js: e.speech; the yard's captain's), on the log. */
  line(L) {
    this.lineNow = L;
    this.stage.line?.(L);
    if (L?.who) {
      const c = this.cast.get(L.who);
      if (c && !c.made) c.e.speech = { text: L.text, dur: L.dur ?? 3 };
      else if (L.who === 'captain' && L.text) {
        const pl = this.whereShipyard();
        const m = pl ? this.stage.sim(pl, false)?.world.shipyard?.captains.get(this.ours()) : null;
        if (m) m.speech = { text: L.text, dur: L.dur ?? 3.4 };
      }
    }
    if (L) this.mark('dialogue'), this.log.push({ t: +this.t.toFixed(2), beat: this.beat?.id, kind: 'line', who: L.who, text: L.text });
  }
  caption(text) {
    this.captionNow = text;
    this.stage.caption?.(text);
  }
  weather(patch) {
    this.weatherNow = { ...(this.weatherNow ?? {}), ...patch };
    this.stage.weather(patch);
  }

  // ---------------------------------------------------------------- playing

  /** Start at a beat (by id or index): its setup; the film's clock at its start. */
  jump(which, at = 0, stepWorld = null) {
    const k = typeof which === 'number' ? which : this.beats.findIndex((B) => B.id === which);
    if (k < 0) throw new Error(`film: no such beat: ${which}`);
    // (back to a beat played already, or the same one again: what was logged from it on is forgotten,
    // so its cues and its end wait for what happens now, not for what happened the last time)
    const again = new Set(this.beats.slice(k).map((B) => B.id));
    this.log = this.log.filter((e) => !again.has(e.beat));
    this.timers = [];
    // (rewound: back to this beat or one before it, the film having played on; its enter puts right what was left)
    this.rewound = this.bi >= k;
    this.jumped = true;
    // (the film's clock at the beat's start before its setup: what it marks is the beat's)
    if (!this.clockAfter) this.t = this.start[k];
    this.enter(k);
    this.jumped = false;
    this.rewound = false;
    this.t = this.start[k];
    if (at && stepWorld) this.playTo(at, stepWorld);
    return this;
  }
  /**
   * The beat played on at once to `at` (s into it, or a shot's key or name: till it has been on
   * for `lead` s), the world stepped alongside by stepWorld(dt) at dt. The beat is held meanwhile
   * (its early end, until, and its length wait): a jump lands in the beat it asked for, at its
   * moment, even where the beat would have ended on an event before then. Returns where it landed.
   */
  playTo(at, stepWorld, { dt = 0.2, lead = 1.2 } = {}) {
    const B = this.beat;
    if (!B) return null;
    const named = typeof at === 'string';
    if (named && !B.shots?.some((S) => S.key === at || S.name === at)) throw new Error(`film: no shot '${at}' in ${B.id}`);
    // (a shot asked for that never comes: no further than the beat's length)
    const cap = named ? B.dur : at;
    this.holdBeat = true;
    try {
      while (!this.done && this.beat === B && this.bt < cap - 1e-6) {
        if (named) {
          const S = this.shotNow();
          if (S && (S.shot.key === at || S.shot.name === at) && S.local >= lead) break;
        }
        this.update(dt);
        stepWorld(dt);
      }
    } finally {
      this.holdBeat = false;
    }
    const S = this.shotNow();
    return { beat: this.beat?.id, bt: +this.bt.toFixed(2), shot: S?.shot?.key ?? S?.shot?.name ?? null };
  }
  enter(k) {
    this.bi = k;
    this.bt = 0;
    this.cueDone = new Set();
    this.timers = [];
    this.waits = [];
    this.beatEvents = [];
    this.shotState = { key: null, pos: null, look: null };
    const B = this.beats[k];
    if (B.place) {
      this.goTo(B.place);
      // (holdPlace: the place's voxels' heat and air held while the film plays there, src/sim/simulation.js thermoHold)
      this.stage.sim(B.place).thermoHold = !!B.holdPlace;
    }
    // (the next beat's place built ahead, in the background)
    const N = this.beats[k + 1];
    if (N?.place && N.place !== B.place) this.stage.prepare?.(N.place);
    if (B.weather) this.weather(B.weather);
    this.script.setup?.(this, B);
    B.enter?.(this);
    this.quiet();
    this.mark(`beat:${B.id}`, { again: true });
  }
  /** Advance the film by dt s: the beat's cues and its own step, the cast, the world's events watched. */
  update(dt) {
    if (this.done) return;
    if (this.bi < 0) this.enter(0);
    this.t += dt;
    this.bt += dt;
    const B = this.beat;
    // (its cues, its step, the timers and waits: the one player of film scripts, cinema/filmScript.js)
    stepBeat(this, B, dt);
    for (const c of this.cast.values()) this.placeOne(c, dt);
    // (a squad made since: its man the film's, its AI held too)
    if ((this.sim().squads?.length ?? 0) !== this.squadsSeen) (this.squadsSeen = this.sim().squads?.length ?? 0), this.quiet();
    this.watch();
    // (held by a jump playing it on to its moment: playTo)
    const over = !this.holdBeat && (this.bt >= B.dur || (B.until && B.until(this)));
    if (over) {
      if (this.bi + 1 < this.beats.length) this.enter(this.bi + 1);
      else this.finish();
    }
  }
  /** The world's events to the script (onEvent): of each of its places (director.places), else of the running one. */
  watch() {
    if (this.places) {
      for (const pl of this.places) {
        const sim = this.stage.sim(pl, false);
        if (!sim?.world?.events) continue;
        for (const e of worldCursor(this, sim.world, `watch:${pl}`).read(sim.world)) (this.beatEvents ??= []).push(e), this.script.onEvent?.(this, e, pl);
      }
      return;
    }
    const sim = this.stage.sim(this.stage.current(), false);
    if (!sim?.world?.events) return;
    for (const e of worldCursor(this, sim.world, 'watch', { from: 'now' }).read(sim.world)) (this.beatEvents ??= []).push(e), this.script.onEvent?.(this, e);
  }
  /** The end: the game begins (control handed over). */
  finish() {
    if (this.done) return;
    this.done = true;
    for (const pl of this.placeNames()) {
      const s = this.stage.sim(pl, false);
      if (s) s.thermoHold = false;
    }
    this.script.handOver?.(this);
    for (const [id, c] of [...this.cast]) if (!c.made) this.release(id);
    this.mark('control');
    this.line(null);
    this.caption(null);
    this.handed = true;
  }
  /** Straight to the end: the last beat set up, its end. */
  skip() {
    if (this.done) return;
    this.line(null);
    this.jump(this.beats.length - 1);
    this.mark('skipped');
    this.finish();
  }

  // ---------------------------------------------------------------- the picture

  /** The black over the picture now (fades in and out of the beats, held blacks). */
  black() {
    const B = this.beat;
    if (!B) return 1;
    const u = this.bt, d = B.dur;
    let k = 0;
    if (B.fadeIn) k = Math.max(k, 1 - clamp((u - (B.blackIn ?? 0)) / B.fadeIn, 0, 1));
    if (B.fadeOut) k = Math.max(k, clamp((u - (d - B.fadeOut)) / B.fadeOut, 0, 1));
    if (B.black) for (const [a, b, f = 0.4] of B.black) if (u >= a - f && u <= b + f) k = Math.max(k, u < a ? 1 - (a - u) / f : u > b ? 1 - (u - b) / f : 1);
    return clamp(k, 0, 1);
  }
  /**
   * When a shot starts (s into the beat): its `at`, or for one cut on an event of the film's
   * (on: a kind it marks, off: s after it, before it if less than 0) no earlier than that; null
   * while the event has not come.
   */
  shotStart(S) {
    if (!S.on || S.cam === 'ship' || S.cam === 'car') return S.at;
    const e = this.log.find((x) => x.kind === S.on && x.beat === this.beat?.id);
    if (!e) return null;
    return Math.max(S.at ?? 0, e.t - (this.t - this.bt) + (S.off ?? 0));
  }
  /** The shot on now: of those started (and whose `when` holds), the one that started last. */
  shotNow() {
    const B = this.beat;
    if (!B?.shots?.length) return null;
    let s = null, s0 = -Infinity;
    for (const S of B.shots) {
      const a = this.shotStart(S);
      if (a == null || this.bt < a || (S.when && !S.when(this))) continue;
      if (a >= s0) (s = S), (s0 = a);
    }
    return s ? { shot: s, local: this.bt - s0, start: s0 } : null;
  }
  /** What a camera can follow or look at by name: { p, yaw, aim }: the film's ships, the kraken, a car, the helicopter, one of the cast. */
  subject(id) {
    if (!id) return null;
    if (id === 'ours' || id === 'pirates') {
      const F = id === 'ours' ? this.ours() : this.pirates();
      if (!F || this.whereShip(F) !== this.stage.current()) return null;
      return { p: F.ship.toWorld([0, 0, 0]), yaw: figYaw(F.ship.body.yaw), aim: 9 };
    }
    if (id === 'kraken') {
      const K = this.kraken;
      return K && K.world === this.w ? { p: K.p.slice(), yaw: 0, aim: 2 } : null;
    }
    if (id === 'heli') {
      const h = this.heli();
      return h ? { p: h.p.slice(), yaw: h.yaw, aim: 1.2 } : null;
    }
    const c = this.cast.get(id);
    if (c?.made) return { p: c.e.p.slice(), yaw: c.e.yaw ?? 0, aim: 1.55 };
    if (c?.e?.p) return { p: c.e.p.slice(), yaw: c.e.yaw ?? 0, aim: c.e.dead || c.e.thrown ? 0.35 : /crouch|kneel/i.test(c.e.anim ?? '') ? 1.0 : 1.45 };
    if (id === 'captain') {
      const m = this.captainMan();
      return m ? { p: m.p, yaw: m.yaw ?? 0, aim: 1.6 } : null;
    }
    // (a car the scene marked for the film: its middle, facing its way)
    const car = (this.w.cars ?? []).find((q) => q.params?.film === id);
    return car ? { p: [car.x, car.y, car.z], yaw: car.yaw + Math.PI / 2, aim: 1.3, car } : null;
  }
  /** A point: a spot, [x, y, z] (the place's frame), a subject's name (its aim point), a function of the director. */
  point(v) {
    if (typeof v === 'function') return this.point(v(this));
    if (typeof v === 'string') {
      const S = this.subject(v);
      return S ? add(S.p, [0, S.aim ?? 0, 0]) : null;
    }
    if (v?.f) return this.toW(v);
    if (isSpot(v)) return spotPoint(this, v);
    return v ? v.slice() : null;
  }
  /**
   * The camera now: { pos, target, params (library/models/camera.json, every one), black, caption, line, cut, shot, light, feed }
   * or { black: 1 } between shots. A shot:
   *   { at, cam: 'static', pos, look, fix }               standing (fix: where pos is when it starts)
   *   { at, cam: 'ship', on: 'ours', pos, look }          on a ship (her frame), looking at a point of hers or a subject
   *   { at, cam: 'car', on: 'van', pos: [ahead, up, across], look }   riding on a car (its frame)
   *   { at, cam: 'move', from, to, look, lookTo, dur, ease }   a crane, a dolly, a push-in, a pan to the sky
   *   { at, cam: 'follow' | 'track' | 'orbit', subject, radius, height, side, speed, lag }   cinema/rig.js moves
   * on / off (not a ship's nor a car's): cut on a mark of the film's; when: while it holds; feed: a security camera's
   * picture (black while it is dead). Its lens and look: shot.lens over the beat's over the film's (cinema/filmLook.js).
   */
  frame(dt = 1 / 30) {
    const black = this.black();
    const S = this.shotNow();
    const out = { black, caption: this.captionNow, line: this.lineNow, beat: this.beat?.id, t: this.t };
    if (!S) return { ...out, black: 1 };
    const { shot, local } = S;
    const key = `${this.bi}:${shot.key ?? shot.name ?? shot.at}`;
    if (this.shotState.key !== key) this.shotState = { key, pos: null, look: null, cut: true };
    else this.shotState.cut = false;
    let pos = null, target = null;
    const P = { ...cameraDefaults(), letterbox: '2.39:1', grain: 0.12, vignette: 0.35, bloom: 0.5, chromatic: 0.06, ...(lookOf(this.script.look, this.beat?.look, shot.lens) ?? {}) };
    if (shot.cam === 'static') {
      pos = shot.fix ? (this.shotState.fixed ??= this.point(shot.pos)) : this.point(shot.pos);
      target = this.point(shot.look);
    } else if (shot.cam === 'ship') {
      const F = shot.on === 'pirates' ? this.pirates() : this.ours();
      if (F) {
        pos = F.ship.toWorld(shot.pos);
        target = Array.isArray(shot.look) ? F.ship.toWorld(shot.look) : this.point(shot.look);
      }
    } else if (shot.cam === 'car') {
      const c = this.car(shot.on ?? 'van');
      if (c) {
        pos = carToWorld(c, shot.pos);
        target = Array.isArray(shot.look) ? carToWorld(c, shot.look) : this.point(shot.look);
      }
    } else if (shot.cam === 'move') {
      const u = ease(shot.ease ?? 'easeInOut', clamp(local / (shot.dur ?? 6), 0, 1));
      const a = this.point(shot.from), b = this.point(shot.to);
      if (a && b) pos = [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
      target = this.point(shot.look);
      if (shot.lookTo) {
        const l2 = this.point(shot.lookTo);
        if (target && l2) target = [lerp(target[0], l2[0], u), lerp(target[1], l2[1], u), lerp(target[2], l2[2], u)];
      }
    } else {
      // (the cinema rig's own moves: cinema/rig.js evalCamera, a subject to follow)
      const subj = this.subject(shot.subject);
      if (subj) {
        const cam = {
          params: { ...P, move: shot.cam, look: 'subject', radius: shot.radius ?? 30, height: shot.height ?? 8, side: shot.side ?? 0, speed: shot.speed ?? 6, lag: shot.lag ?? 0.8 },
          base: { origin: add(subj.p, [0, shot.height ?? 8, -(shot.radius ?? 30)]), yaw: shot.startYaw ?? 0, pitch: 0, roll: 0 },
          keys: [],
        };
        const E = evalCamera(cam, local, subj);
        pos = E.pos;
        target = shot.look ? this.point(shot.look) : E.target;
        if (E.smooth) pos = this.shotState.pos = smoothTowards(this.shotState.pos, pos, dt, shot.lag ?? 0.8);
      }
    }
    if (!pos || !target || !pos.every(Number.isFinite) || !target.every(Number.isFinite)) return { ...out, black: 1 };
    // (never under the sea: a point in a ship's frame swings with her roll, by metres when it is far off
    // her side: the kraken's 'it rises', 110 m off the pirate rolling in the gale, was 5 m under)
    const sea = this.ships ? this.w?.sea?.level : null;
    if (Number.isFinite(sea) && pos[1] < sea + 2) pos = [pos[0], sea + 2, pos[2]];
    if (shot.lookLag) target = this.shotState.look = smoothTowards(this.shotState.look, target, dt, shot.lookLag);
    P.focus = Number.isFinite(shot.focus) ? shot.focus : Math.max(0.5, Math.hypot(...sub(target, pos)));
    P.move = 'static';
    P.look = 'point';
    P.focusMode = 'manual';
    // (a security camera's picture: dead once its camera has no power)
    const dead = shot.feed && shot.feed(this) === false;
    return { ...out, black: dead ? 1 : black, pos, target, params: P, cut: this.shotState.cut, shot: shot.name ?? key, light: this.shotLight(shot), feed: !!shot.feed };
  }
  /**
   * A shot's own light (shot.light: a lantern held by the faces, a fill off the quay, the moon through the storm's rack,
   * a fill by the faces in a dark room): { at, on, color, intensity, distance, decay } → { pos, color, intensity,
   * distance, decay } in the place frame, or null. at: a point of a ship's frame (on: 'ours' | 'pirates'; a 'ship'
   * shot's own ship by default) given as [x, y, z], or any point (a spot, a subject).
   */
  shotLight(shot) {
    const L = shot.light;
    if (!L) return null;
    let p = null;
    const on = L.on ?? (shot.cam === 'ship' ? shot.on ?? 'ours' : null);
    if (on && Array.isArray(L.at)) {
      const F = on === 'pirates' ? this.pirates() : this.ours();
      p = F ? F.ship.toWorld(L.at) : null;
    } else p = this.point(L.at);
    if (!p || !p.every(Number.isFinite)) return null;
    return { pos: p, color: L.color ?? 0xffc98a, intensity: L.intensity ?? 1, distance: L.distance ?? 10, decay: L.decay ?? 1.6 };
  }
}
