/**
 * The script track of a place's 🎬 Movie played (PLAN3 DO): a sequence's `script` (cinema/filmScript.js
 * data: beats, cues at a time or on an event or a condition, actions) over the place's running world,
 * while the director plays the sequence's camera clips. No three.js: node plays it too
 * (test/filmScript.test.js).
 *
 * It is the films' player, with the same step (filmScript.js stepBeat: the cues, the timers, the
 * waits) and the same actions; what the films' directors do with their own cast, it does with the
 * place's agents, taken by name (or id) the first time an action names them and held from their AI
 * while the film has them (actTask 'film'): put, walked or run along points, boarding and leaving a
 * vehicle (sim/cars.js), firing real rounds (sim/wounds.js shoot), a clip played; objects spawned and
 * removed (story/objectActions.js), a blast (sim/explosions.js), a fire (sim.ignite), a spell (a small
 * blast with a flash), the weather and the time of day, a sound or music cue (audio/cues.js's sink).
 *
 *   const P = new ScriptPlayer({ script, getSim: () => sim, say: (text) => …, line: (L) => …, weather: (patch) => … });
 *   P.update(dt)   (s of the movie)
 */
import { hydrateFilm, stepBeat, agentNamed } from './filmScript.js';
import { boardCar, leaveCar, placeAboard } from '../sim/cars.js';
import { shoot } from '../sim/wounds.js';
import { explode } from '../sim/explosions.js';
import { spawnObject, removeObject } from '../story/objectActions.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export class ScriptPlayer {
  constructor({ script, getSim, hooks = {}, say = null, line = null, caption = null, weather = null } = {}) {
    this.data = script;
    this.script = hydrateFilm(script ?? { beats: [] }, hooks);
    this.beats = this.script.beats;
    this.getSim = getSim;
    this.host = { say, line, caption, weather };
    this.t = 0;
    this.bi = -1;
    this.bt = 0;
    this.log = [];
    this.flags = {};
    this.cast = new Map();
    this.timers = [];
    this.waits = [];
    this.cueDone = new Set();
    this.beatEvents = [];
    this.seen = 0;
    this.world = null;
    this.done = !this.beats.length;
    this.lineNow = this.captionNow = null;
  }
  get beat() {
    return this.beats[this.bi] ?? null;
  }
  sim() {
    return this.getSim?.() ?? null;
  }
  get w() {
    return this.sim()?.world ?? null;
  }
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
  since(kind) {
    const e = this.saw(kind);
    return e ? this.t - e.t : -Infinity;
  }
  line(L) {
    this.lineNow = L;
    if (this.host.line) this.host.line(L);
    else if (L?.text) this.host.say?.(`${L.name ?? L.who ?? ''}: ${L.text}`);
    if (L) this.log.push({ t: +this.t.toFixed(2), beat: this.beat?.id, kind: 'line', who: L.who, text: L.text });
  }
  caption(text) {
    this.captionNow = text;
    if (this.host.caption) this.host.caption(text);
    else if (text) this.host.say?.(text);
  }
  weather(patch) {
    const sim = this.sim();
    if (this.host.weather) this.host.weather(patch);
    else if (sim?.weather) Object.assign(sim.weather, patch);
    this.mark('weather', { again: true, ...patch });
  }

  // ---------------------------------------------------------------- the cast: the place's agents

  /** The agent a script names, taken into the film (his AI held while it has him). */
  person(who) {
    if (!who) return null;
    let c = this.cast.get(who);
    if (c && !c.e) c = null;
    if (c) return c;
    const e = agentNamed(this.w, who);
    if (!e) return null;
    c = { id: who, e, path: [], speed: 1.4, after: null, delay: 0, anim: 'idle', face: null };
    e.filmId = who;
    e.actTask = 'film';
    e.path = null;
    this.cast.set(who, c);
    return c;
  }
  man(who) {
    return this.person(who)?.e ?? null;
  }
  point(v) {
    if (Array.isArray(v)) return v;
    const e = typeof v === 'string' ? this.man(v) : null;
    return e ? [e.p[0], e.p[1] + 1.4, e.p[2]] : null;
  }
  put(who, p, { anim = 'idle', face = null } = {}) {
    const c = this.person(who);
    if (!c) return null;
    Object.assign(c, { path: [], delay: 0, anim, face });
    Object.assign(c.e, { p: p.slice(), moving: false, speed: 0, anim, vel: [0, 0, 0] });
    this.facePoint(c);
    return c;
  }
  walk(who, pts, { speed = 1.4, anim = 'idle', face = null, delay = 0, gait = null } = {}) {
    const c = this.person(who);
    if (!c) return null;
    Object.assign(c, { path: pts.map((q) => q.slice()), speed, after: { anim, face }, delay, gait });
    return c;
  }
  arrived(who) {
    const c = this.cast.get(who);
    return !!c && !c.path.length;
  }
  facePoint(c) {
    const f = c.face ? this.point(c.face) : null;
    if (f && Math.hypot(f[0] - c.e.p[0], f[2] - c.e.p[2]) > 0.05) c.e.yaw = Math.atan2(f[0] - c.e.p[0], f[2] - c.e.p[2]);
  }
  placeOne(c, dt) {
    const e = c.e;
    if (e.dead || e.aboard != null || e.inCar || e.rope || e.act) return;
    if (c.delay > 0) return void (c.delay -= dt);
    let moving = false;
    if (c.path.length) {
      const d = sub(c.path[0], e.p);
      const L = Math.hypot(d[0], d[1], d[2]);
      const step = c.speed * dt;
      if (L <= step || L < 1e-3) {
        e.p = c.path.shift().slice();
        if (!c.path.length) (c.anim = c.after?.anim ?? 'idle'), (c.face = c.after?.face ?? null);
      } else e.p = e.p.map((v, i) => v + (d[i] / L) * step);
      moving = L > 1e-3;
      if (moving && Math.hypot(d[0], d[2]) > 0.05) e.yaw = Math.atan2(d[0], d[2]);
    }
    e.moving = moving;
    e.speed = moving ? c.speed : 0;
    e.vel = [0, 0, 0];
    if ((e.animUntil ?? 0) > (this.w?.time ?? 0) && !moving) return;
    if (moving) e.anim = c.gait ?? (c.speed > 2.2 ? 'run' : 'walk');
    else {
      e.anim = c.anim;
      this.facePoint(c);
    }
  }
  /** He gets into a vehicle (by its film name, its name or its number in the place: 'car 1'). */
  board(who, vehicle, seat = null) {
    const e = this.man(who), w = this.w;
    const low = String(vehicle ?? '').toLowerCase();
    const car = (w?.cars ?? []).find((c, i) => c.params?.film === vehicle || String(c.name ?? '').toLowerCase() === low || `car ${i + 1}` === low || String(i) === low) ?? null;
    if (!e || !car) return void this.mark('boardFailed', { again: true, who, vehicle });
    const k = boardCar(car, e, seat ?? null);
    placeAboard(car);
    this.mark('boarded', { again: true, who, vehicle, seat: k });
  }
  leave(who) {
    const e = this.man(who), w = this.w;
    const car = (w?.cars ?? []).find((c) => c.seats?.some((s) => s.who === e));
    if (!car) return;
    leaveCar(car, e);
    e.aboard = null;
    e.inCar = null;
    this.mark('left', { again: true, who });
  }
  /** He fires rounds at a point or a man (real rounds: sim/wounds.js shoot). */
  fire(who, at, { rounds = 3, gap = 0.12 } = {}) {
    const e = this.man(who);
    const sim = this.sim();
    if (!e || e.dead || !sim) return;
    e.anim = 'shoot';
    e.aiming = true;
    for (let k = 0; k < rounds; k++)
      this.later(k * gap, () => {
        const q = this.point(at);
        if (!q || e.dead) return;
        const yaw = Math.atan2(q[0] - e.p[0], q[2] - e.p[2]);
        e.yaw = yaw;
        const muzzle = [e.p[0] + Math.sin(yaw) * 0.55, e.p[1] + 1.42, e.p[2] + Math.cos(yaw) * 0.55];
        e.flashUntil = (sim.world.time ?? 0) + 0.06;
        shoot(sim, muzzle, sub(q, muzzle), { shooter: e, weapon: e.loadout === 'pistol' ? 'pistol' : 'rifle', ignore: (o) => o === e });
      });
    this.mark('fire', { again: true, who, rounds });
  }
  /** He plays a clip (a figure's animation by name) for dur s. */
  play(who, clip, dur = 2) {
    const c = this.person(who);
    if (!c) return;
    const now = this.w?.time ?? 0;
    Object.assign(c.e, { anim: clip, animT: now, animUntil: now + dur });
    this.mark('play', { again: true, who, clip });
  }
  /** An object of the 📦 Objects library spawned, or those of an id, name or tag removed. */
  objects(a) {
    const w = this.w;
    if (!w) return;
    if (a.act === 'spawn') spawnObject(w, { spawnObject: a.object, at: a.at, rot: a.rot, tag: a.tag });
    else removeObject(w, a.what);
  }
  /** An effect at a point: an explosion (power J), a fire (power: its radius, m), a spell (a small blast, its flash). */
  effect(a) {
    const sim = this.sim();
    const at = this.point(a.at) ?? a.at;
    if (!sim || !at) return;
    if (a.kind === 'fire') sim.ignite?.(at, a.power ?? 1.2);
    else explode(sim, at, a.power ?? (a.kind === 'spell' ? 6e5 : 4e6), { name: a.kind === 'spell' ? 'a spell' : 'explosion' });
    this.mark(`effect:${a.kind ?? 'explosion'}`, { again: true });
  }

  // ---------------------------------------------------------------- playing

  enter(k) {
    this.bi = k;
    this.bt = 0;
    this.cueDone = new Set();
    this.timers = [];
    this.waits = [];
    this.beatEvents = [];
    const B = this.beats[k];
    if (B.weather) this.weather(B.weather);
    B.enter?.(this);
    this.mark(`beat:${B.id}`, { again: true });
  }
  /** The world's new events (for the cues that wait on them). */
  watch() {
    const w = this.w;
    if (w !== this.world) (this.world = w), (this.seen = w?.events?.length ?? 0);
    const E = w?.events ?? [];
    if (this.seen > E.length) this.seen = 0;
    for (; this.seen < E.length; this.seen++) this.beatEvents.push(E[this.seen]);
  }
  update(dt) {
    if (this.done) return;
    if (this.bi < 0) {
      this.world = this.w;
      this.seen = this.world?.events?.length ?? 0;
      this.enter(0);
    }
    this.t += dt;
    this.bt += dt;
    this.watch();
    const B = this.beat;
    stepBeat(this, B, dt);
    for (const c of this.cast.values()) this.placeOne(c, dt);
    if (this.bt >= B.dur || (B.until && B.until(this))) {
      if (this.bi + 1 < this.beats.length) this.enter(this.bi + 1);
      else this.finish();
    }
  }
  /** Over: the agents given back to their AI. */
  finish() {
    if (this.done) return;
    this.done = true;
    for (const c of this.cast.values()) {
      if (c.e.actTask === 'film') c.e.actTask = null;
      c.e.filmId = null;
    }
    this.cast.clear();
    this.mark('end');
  }
}
