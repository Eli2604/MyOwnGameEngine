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
 * A walk goes round what is in the way: each leg to its next point planned with the paths the AI
 * walks (ai/enemies.js EnemyAI.path: A* on the floors, round walls and furniture, through doors),
 * straight on only where no path is found.
 *
 * Previewed (preview: true; Edit world's playhead, cinema/director.js lookSequence): the world
 * stands still and only the cast moves: put and walked to where they are at the playhead (seek),
 * from where they stood before it took them (rewound when the playhead goes back); no rounds, no
 * blasts, no spawns, no weather. release() puts them back. A feel (WP-EMOKEYS: his face's emotion keyed, sim/emotionKeys.js)
 * runs on the preview's own clock there (e.feelTime: the world's stands still), taken off him when he is put back.
 *
 *   const P = new ScriptPlayer({ script, getSim: () => sim, say: (text) => …, line: (L) => …, weather: (patch) => … });
 *   P.update(dt)   (s of the movie)
 *   P.seek(t)      (a preview: the cast where they are at t)
 *   P.release()
 */
import { hydrateFilm, stepBeat, agentNamed } from './filmScript.js';
import { boardCar, leaveCar, placeAboard } from '../sim/cars.js';
import { shoot } from '../sim/wounds.js';
import { explode } from '../sim/explosions.js';
import { spawnObject, removeObject } from '../story/objectActions.js';
import { cursor, eventsOf } from '../sim/events.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const NO_HOOKS = new Proxy({}, { get: () => () => false });
/** The most nodes a leg's path searches (ai/enemies.js EnemyAI.path; 0.4 m cells). */
export const ROUTE_NODES = 2500;

export class ScriptPlayer {
  constructor({ script, getSim, hooks = {}, say = null, line = null, caption = null, weather = null, preview = false } = {}) {
    this.data = script;
    this.preview = preview;
    // (a preview runs no hook: they are code that acts on the world; a hook's condition never holds)
    this.script = hydrateFilm(script ?? { beats: [] }, preview ? NO_HOOKS : hooks);
    this.beats = this.script.beats;
    this.getSim = getSim;
    this.host = preview ? { say: null, line: null, caption: null, weather: null } : { say, line, caption, weather };
    this.home = new Map(); // (a preview: each agent as he stood before it took him)
    this.felt = new Set(); // (a preview: the men made to feel on its clock, WP-EMOKEYS)
    this.init();
  }
  /** Its clock, beats and cast's orders at the start. */
  init() {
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
    else if (sim?.weather && !this.preview) Object.assign(sim.weather, patch);
    this.mark('weather', { again: true, ...patch });
  }

  /**
   * (WP-EMOKEYS) The clock a feel action times e's face by (filmScript.js feelAction): his world's time; a preview's own t
   * (the world stands still), kept on him as e.feelTime while it plays (sim/emotionKeys.js agentFeelAt).
   */
  feelClock(e) {
    if (!this.preview) return this.w?.time ?? this.t;
    e.feelTime = this.t;
    this.felt.add(e);
    return this.t;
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
    c = { id: who, e, path: [], leg: null, speed: 1.4, after: null, delay: 0, anim: 'idle', face: null };
    // (a preview: as he stood, to be put back: rewound, released)
    if (this.preview && !this.home.has(e)) this.home.set(e, { p: e.p.slice(), yaw: e.yaw, anim: e.anim, actTask: e.actTask ?? null, filmId: e.filmId ?? null, path: e.path ?? null });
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
    Object.assign(c, { path: [], leg: null, delay: 0, anim, face });
    Object.assign(c.e, { p: p.slice(), moving: false, speed: 0, anim, vel: [0, 0, 0] });
    this.facePoint(c);
    return c;
  }
  walk(who, pts, { speed = 1.4, anim = 'idle', face = null, delay = 0, gait = null } = {}) {
    const c = this.person(who);
    if (!c) return null;
    Object.assign(c, { path: pts.map((q) => q.slice()), leg: null, speed, after: { anim, face }, delay, gait });
    return c;
  }
  /**
   * The way from p to the point q round what is in the way: the AI's path (ai/enemies.js
   * EnemyAI.path) with its runs of points on a line merged, ending at q; [q] (straight) where none
   * is found or the world has no AI.
   */
  route(p, q) {
    const ai = this.sim()?.ai;
    if (!ai?.path || Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.6) return [q.slice()];
    let pts = null;
    try {
      pts = ai.path(p, q, ROUTE_NODES);
    } catch {
      pts = null;
    }
    const last = pts?.[pts.length - 1];
    // (a path that ends short of it, by more than a step of its grid: none)
    if (!pts || pts.length < 2 || Math.hypot(last[0] - q[0], last[2] - q[2]) > 0.8 || Math.abs(last[1] - q[1]) > 0.6) return [q.slice()];
    const out = [];
    for (let k = 1; k < pts.length - 1; k++) {
      const a = out.length ? out[out.length - 1] : p, b = pts[k], c = pts[k + 1];
      // (a point on the line from the last kept to the next: dropped)
      const cr = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
      if (Math.abs(cr) > 1e-6 || Math.abs(b[1] - a[1]) > 0.05 || Math.abs(c[1] - b[1]) > 0.05) out.push(b.slice());
    }
    out.push(q.slice());
    return out;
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
      // (the leg to the next point planned round what is in the way when he sets off on it)
      if (!c.leg?.length) c.leg = this.route(e.p, c.path[0]);
      const d = sub(c.leg[0], e.p);
      const L = Math.hypot(d[0], d[1], d[2]);
      const step = c.speed * dt;
      if (L <= step || L < 1e-3) {
        e.p = c.leg.shift().slice();
        if (!c.leg.length) {
          c.path.shift();
          c.leg = null;
          if (!c.path.length) (c.anim = c.after?.anim ?? 'idle'), (c.face = c.after?.face ?? null);
        }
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
    if (this.preview) return void this.mark('boarded', { again: true, who, vehicle });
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
    if (!car || this.preview) return;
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
    if (this.preview) return void this.mark('fire', { again: true, who, rounds });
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
    if (!w || this.preview) return;
    if (a.act === 'spawn') spawnObject(w, { spawnObject: a.object, at: a.at, rot: a.rot, tag: a.tag });
    else removeObject(w, a.what);
  }
  /** An effect at a point: an explosion (power J), a fire (power: its radius, m), a spell (a small blast, its flash). */
  effect(a) {
    const sim = this.sim();
    const at = this.point(a.at) ?? a.at;
    if (!sim || !at) return;
    if (this.preview) return void this.mark(`effect:${a.kind ?? 'explosion'}`, { again: true });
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
  /**
   * Played from beat k on (the assistant's playScript from a step, PLAN3 FT): its own setup (enter) as it would be
   * reached, the film's time at its start; the world's events from now. false: no such beat.
   */
  jump(k) {
    if (!this.beats[k]) return false;
    if (this.bi < 0) (this.world = this.w), cursor(this, 'watch', { from: 'now' }).reset(eventsOf(this.world));
    this.done = false;
    this.t = this.beats.slice(0, k).reduce((s, B) => s + B.dur, 0);
    this.enter(k);
    return true;
  }
  /** The world's new events (for the cues that wait on them). */
  watch() {
    const w = this.w;
    if (w !== this.world) (this.world = w), cursor(this, 'watch', { from: 'now' }).reset(eventsOf(w));
    // (and the film's marks on them, script.marks: the intro's player did, the movie's did not; PLAN3 FT)
    for (const e of cursor(this, 'watch', { from: 'now' }).read(w)) this.beatEvents.push(e), this.script.onEvent?.(this, e);
  }
  update(dt) {
    if (this.done) return;
    if (this.bi < 0) {
      this.world = this.w;
      cursor(this, 'watch', { from: 'now' }).reset(eventsOf(this.world));
      this.enter(0);
    }
    this.t += dt;
    this.bt += dt;
    this.watch();
    const B = this.beat;
    stepBeat(this, B, dt);
    for (const c of this.cast.values()) this.placeOne(c, dt);
    for (const e of this.felt) e.feelTime = this.t;
    if (this.bt >= B.dur || (B.until && B.until(this))) {
      if (this.bi + 1 < this.beats.length) this.enter(this.bi + 1);
      else this.finish();
    }
  }
  /**
   * A preview at movie time t (Edit world's playhead): played on to it from where it is, or from
   * its start again (the cast put back where they stood) when t is before it. Each step at most dt.
   */
  seek(t, dt = 0.1) {
    if (t < this.t - 1e-6) this.rewind();
    while (!this.done && this.t < t - 1e-6) this.update(Math.min(dt, t - this.t));
    return this;
  }
  /** Back to its start: the cast where they stood before it took them. */
  rewind() {
    this.putBack();
    this.init();
  }
  /** A preview's cast put back where they stood, and given back to their AI. */
  release() {
    this.putBack();
    this.home.clear();
    this.cast.clear();
    this.done = true;
  }
  putBack() {
    for (const e of this.felt) (e.feel = null), (e.feelTime = undefined);
    this.felt.clear();
    for (const [e, h] of this.home) Object.assign(e, { p: h.p.slice(), yaw: h.yaw, anim: h.anim, actTask: h.actTask, filmId: h.filmId, path: h.path, moving: false, speed: 0, animUntil: 0 });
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
