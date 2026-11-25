/**
 * The intro movie (?scenario=intro): the game's opening, a scripted film played with the engine's
 * own systems (no video). Its world is the Fantasy world with Wreck Point added
 * (src/intro/introScene.js); its beats, their shots, lines and orders are data in
 * src/intro/introScript.js. This is the player of that script, without three.js (node runs it:
 * test/introMovie.test.js; the browser's glue is src/intro/introPlayer.js).
 *
 *   const I = new IntroDirector(stage, { script });
 *   I.update(dt)        each frame (s of the movie: the sim runs alongside at 1×)
 *   I.frame()           the camera now: { pos, target, params, black, caption, line }
 *   I.jump(beatId)      start at a beat (its own setup: teleports, weather, the cast where it should be)
 *   I.skip()            to the start of the game (the morning, control handed over)
 *   I.done, I.beat, I.t, I.log (the key events: [{ t, kind, ... }])
 *
 * The stage (what the director works the world through; node: makeNodeStage, browser: introPlayer):
 *   sim(place)          that place's simulation (built if it is not)
 *   current()           the place that runs; activate(place): make it the one that runs
 *   origin(place)       where it lies in the world
 *   weather(patch)      the running place's weather changed (the sky's clock, the wind, rain…)
 *   caption(text|null), line({ who, name, text } | null): the words on the screen
 *   handOver({ place, p, yaw })   the game begins: you walk from there
 *
 * Every beat sets itself up from whatever state it finds (`enter`): our ship carried into the
 * place it plays in and put where it plays, the weather, the passengers aboard or ashore; so a
 * beat can be jumped to (the skip, the stills of each beat) and the movie played straight through
 * cuts from one to the next behind a fade. Within a beat the world runs: the crews, the guns, the
 * captains, the kraken, the ships' hulls in the sea — given their orders at set times
 * (`F.captain.order`, `crew.order`, `K.attack`), so what happens is the script's, not chance's.
 */
import { MODELS } from '../models/index.js';
import { evalCamera, smoothTowards } from '../cinema/rig.js';
import { ease } from '../cinema/keyframes.js';
import { carryFrigate, getUnderWay } from '../ship/frigateWorld.js';
import { makeHullBody } from '../ship/hullDynamics.js';
import { Pilot } from '../ship/frigatePilot.js';
import { SHIP_SPOTS } from '../ship/shipyard.js';
import { cut, endBoarding } from '../ship/tactics.js';
import { damageOf, rigStruck, repair } from '../ship/shipDamage.js';
import { spawnKraken } from '../sim/kraken.js';
import { elevate } from '../ship/guns.js';
import { layFor, sideOf } from '../ship/battle.js';
import { DOCK_PLACE, SEA_PLACE } from './introScene.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const hdist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The camera model's parameters with every default (models/camera.js), for a shot's own. */
export function cameraDefaults() {
  const out = {};
  for (const [k, s] of Object.entries(MODELS.camera.params)) out[k] = s.value;
  return out;
}

/** A seeded random (mulberry32): the intro's Math.random while it runs headless (the same film each time). */
export function seeded(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A person of the film (a world agent the AI leaves alone: actTask 'intro'), dressed as `look` says. */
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

/** The ground's top (place frame y) at (x, z): the first solid voxel down from the top of the world. */
export function groundY(w, x, z, fallback = 0) {
  const ix = Math.floor(x / w.h), iz = Math.floor(z / w.h);
  if (!w.mat || ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return fallback;
  for (let iy = w.ny - 1; iy >= 0; iy--) if (w.mat[w.idx(ix, iy, iz)]) return (iy + 1) * w.h;
  return fallback;
}

/** A ship put at (x, z) heading `heading` (rad, as her yaw) at `speed` m/s ahead, upright, held by nothing. */
export function placeShip(F, x, z, heading, speed = 0) {
  const s = F.ship;
  const b = makeHullBody(s.H, { x, z, level: F.level ?? s.level, yaw: heading });
  Object.assign(s.body, { X: b.X, Y: b.Y, Z: b.Z, yaw: b.yaw, roll: 0, pitch: 0, R: b.R, wr: 0, wy: 0, wp: 0, vy: 0 });
  s.body.vx = Math.cos(heading) * speed;
  s.body.vz = -Math.sin(heading) * speed;
  s.hold = null;
  s.tow = null;
  for (const a of Object.values(s.anchors)) if (a.state === 'stowed' && a.p) a.p = s.toWorld(a.def?.cathead ?? [20, 6, 0]);
  return F;
}

/** A heading (rad) from a course in degrees as the wind's (0: +x, 90: +z). */
export const headingOfCourse = (deg) => -deg * DEG;
/** The figure's yaw (atan2 of its forward x, z) of a ship's heading. */
const figYaw = (heading) => Math.atan2(Math.cos(heading), -Math.sin(heading));

export class IntroDirector {
  constructor(stage, { script, seed = 1780 } = {}) {
    this.stage = stage;
    this.script = script;
    this.seed = seed;
    this.t = 0; // s of the movie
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
    this.seenEvents = new Map();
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
  /** The beat at a movie time. */
  beatAt(t) {
    let k = 0;
    while (k + 1 < this.beats.length && t >= this.start[k + 1]) k++;
    return k;
  }

  /** Do something dt s of the movie from now (a gun after the one before it). */
  later(dt, fn) {
    this.timers.push({ at: this.t + dt, fn });
  }

  mark(kind, more = {}) {
    if (this.log.some((e) => e.kind === kind && !more.again)) return;
    this.log.push({ t: +this.t.toFixed(2), beat: this.beat?.id ?? null, kind, ...more });
  }
  saw(kind) {
    return this.log.find((e) => e.kind === kind) ?? null;
  }
  /** Seconds of the movie since a key event (-Infinity: not yet). */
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
  /** Our ship (the Spanish frigate of the docks: wherever she is now). */
  ours() {
    if (this._ours && this.whereShip(this._ours)) return this._ours;
    for (const pl of [this.stage.current(), DOCK_PLACE, SEA_PLACE]) {
      const F = this.stage.sim(pl, pl === this.stage.current())?.world.frigates?.find((f) => f.nation === 'spain');
      if (F) return (this._ours = F);
    }
    return null;
  }
  pirates() {
    return this.stage.sim(SEA_PLACE, false)?.world.frigates?.find((f) => f.nation === 'pirates') ?? null;
  }
  /** The place whose world a ship is in. */
  whereShip(F) {
    for (const pl of [DOCK_PLACE, SEA_PLACE]) if (this.stage.sim(pl, false)?.world.frigates?.includes(F)) return pl;
    return null;
  }
  /** Our ship into the place that plays the beat (carried across the world, src/ship/frigateWorld.js), and it made the running one. */
  goTo(place) {
    const F = this.ours();
    const from = F ? this.whereShip(F) : null;
    if (F && from && from !== place) {
      const a = this.stage.origin(from), b = this.stage.origin(place);
      if (F.mode === 'berth') getUnderWay(this.stage.sim(from), F);
      carryFrigate(F, this.stage.sim(from), this.stage.sim(place), [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    }
    // (the cast go with the place: they are its world's people)
    const w = this.stage.sim(place).world;
    for (const c of this.cast.values()) {
      if (c.world === w) continue;
      if (c.world) c.world.enemies = c.world.enemies.filter((e) => e !== c.e);
      (w.enemies ??= []).push(c.e);
      c.world = w;
    }
    if (this.stage.current() !== place) this.stage.activate(place);
  }

  // ---------------------------------------------------------------- the cast

  /** A person of the cast (made the first time, in the running place's world). */
  person(id) {
    let c = this.cast.get(id);
    if (c) return c;
    const look = this.script.cast[id];
    const e = castMember(id, look);
    const w = this.w;
    (w.enemies ??= []).push(e);
    c = { id, e, world: w, path: [], at: null, face: null, anim: 'idle', speed: 1.3 };
    this.cast.set(id, c);
    return c;
  }
  /** A person out of the film (gone from his world). */
  drop(id) {
    const c = this.cast.get(id);
    if (!c) return;
    if (c.world) c.world.enemies = c.world.enemies.filter((e) => e !== c.e);
    this.cast.delete(id);
  }
  /** A spot: { f: 'w' (the place) | 's' (aboard our ship, her frame), q } → the place frame now. */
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
  /** Put a person at a spot, standing (anim) and facing a point (a spot) or a heading. */
  put(id, sp, { anim = 'idle', face = null } = {}) {
    const c = this.person(id);
    c.at = { f: sp.f, q: sp.q.slice() };
    c.path = [];
    c.anim = anim;
    c.face = face;
    this.placeOne(c, 0);
    return c;
  }
  /** Send a person along spots at a speed; then (anim, face) where he stops. */
  walk(id, pts, { speed = 1.3, anim = 'idle', face = null, delay = 0 } = {}) {
    const c = this.person(id);
    c.path = pts.map((p) => ({ f: p.f, q: p.q.slice() }));
    c.speed = speed;
    c.after = { anim, face };
    c.delay = delay;
    return c;
  }
  arrived(id) {
    const c = this.cast.get(id);
    return !!c && !c.path.length;
  }
  placeOne(c, dt) {
    const e = c.e;
    let moving = false;
    if (c.delay > 0) c.delay -= dt;
    else if (c.path.length && c.at) {
      // (in the frame of the point it walks to: aboard, her deck carries him)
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

  // ---------------------------------------------------------------- playing

  /** Start at a beat (by id or index): its setup; the movie's clock at its start. */
  jump(which) {
    const k = typeof which === 'number' ? which : this.beats.findIndex((B) => B.id === which);
    if (k < 0) throw new Error(`intro: no such beat: ${which}`);
    // (back to a beat played already, or the same one again: what was logged from it on is forgotten,
    // so its cues and its end wait for what happens now, not for what happened the last time)
    const again = new Set(this.beats.slice(k).map((B) => B.id));
    this.log = this.log.filter((e) => !again.has(e.beat));
    this.timers = [];
    // (rewound: back to this beat or one before it, the film having played on; its enter puts right what was left)
    this.rewound = this.bi >= k;
    this.enter(k);
    this.rewound = false;
    this.t = this.start[k];
    return this;
  }
  enter(k) {
    this.bi = k;
    this.bt = 0;
    this.cueDone = new Set();
    this.timers = [];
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
    B.enter?.(this);
    this.mark(`beat:${B.id}`, { again: true });
  }
  weather(patch) {
    this.weatherNow = { ...(this.weatherNow ?? {}), ...patch };
    this.stage.weather(patch);
  }
  caption(text) {
    this.captionNow = text;
    this.stage.caption?.(text);
  }
  line(L) {
    this.lineNow = L;
    this.stage.line?.(L);
    // (the captain's lips move with his line: the yard's man, drawn by render/frigateCrew.js; operator/faceAnim.js)
    if (L?.who === 'captain' && L.text) {
      const m = this.stage.sim(DOCK_PLACE, false)?.world.shipyard?.captains.get(this.ours());
      if (m) m.speech = { text: L.text, dur: L.dur ?? 3.4 };
    }
    if (L) this.mark('dialogue'), this.log.push({ t: +this.t.toFixed(2), beat: this.beat?.id, kind: 'line', who: L.who, text: L.text });
  }

  /** Advance the movie by dt s: the beat's cues and its own step, the cast, the world's events watched. */
  update(dt) {
    if (this.done) return;
    if (this.bi < 0) this.enter(0);
    this.t += dt;
    this.bt += dt;
    const B = this.beat;
    for (const [k, c] of (B.cues ?? []).entries()) {
      if (this.cueDone.has(k)) continue;
      const due = typeof c.at === 'function' ? c.at(this) : this.bt >= c.at;
      if (!due) continue;
      this.cueDone.add(k);
      c.do(this);
    }
    B.step?.(this, dt, this.bt / B.dur);
    if (this.timers.length) {
      const due = this.timers.filter((T) => T.at <= this.t);
      this.timers = this.timers.filter((T) => T.at > this.t);
      for (const T of due) T.fn(this);
    }
    for (const c of this.cast.values()) this.placeOne(c, dt);
    this.watch();
    // the beat over: the next (or, its end wanted, as soon as it says)
    const over = this.bt >= B.dur || (B.until && B.until(this));
    if (over) {
      if (this.bi + 1 < this.beats.length) {
        this.enter(this.bi + 1);
      } else this.finish();
    }
  }

  /** The world's events of the places that play (the guns, the grapnels, the kraken, aground). */
  watch() {
    for (const pl of [DOCK_PLACE, SEA_PLACE]) {
      const sim = this.stage.sim(pl, false);
      const ev = sim?.world?.events;
      if (!ev) continue;
      let k = this.seenEvents.get(ev) ?? 0;
      if (k > ev.length) k = 0;
      for (; k < ev.length; k++) this.script.onEvent?.(this, ev[k], pl);
      this.seenEvents.set(ev, k);
    }
  }

  /** The end: the game begins (control handed over). */
  finish() {
    if (this.done) return;
    this.done = true;
    for (const pl of [DOCK_PLACE, SEA_PLACE]) {
      const s = this.stage.sim(pl, false);
      if (s) s.thermoHold = false;
    }
    this.script.handOver?.(this);
    this.mark('control');
    this.line(null);
    this.caption(null);
    this.handed = true;
  }

  /** Straight to the start of the game: the last beat set up, its end. */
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

  /** The shot on now: { shot, local (s into it) }. */
  shotNow() {
    const B = this.beat;
    if (!B?.shots?.length) return null;
    let s = null;
    for (const S of B.shots) if (this.bt >= S.at) s = S;
    return s ? { shot: s, local: this.bt - s.at } : null;
  }

  /** What a camera can follow or look at, by name: { p, yaw (as a figure's), aim (m above p) }. */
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
    const c = this.cast.get(id) ?? (id === 'captain' ? this.captainMan() : null);
    if (c?.e) return { p: c.e.p.slice(), yaw: c.e.yaw ?? 0, aim: 1.55 };
    if (c?.p) return { p: c.p, yaw: c.yaw ?? 0, aim: 1.6 };
    return null;
  }
  /** The yard's captain of our ship (src/ship/shipyard.js: its own figure): { p (place), yaw }. */
  captainMan() {
    const Y = this.stage.sim(DOCK_PLACE, false)?.world.shipyard;
    const F = this.ours();
    const m = Y && F ? Y.captains.get(F) : null;
    if (!m) return null;
    const p = Y.toWorld(m.p ?? m.q);
    const f = Y.dirToWorld(m.f ?? [1, 0, 0]);
    return { p, yaw: Math.atan2(f[0], f[2]) };
  }
  /** A point given as a spot, a [x, y, z], a subject's name (its aim point) or a function of the director. */
  point(v) {
    if (typeof v === 'function') return this.point(v(this));
    if (typeof v === 'string') {
      const S = this.subject(v);
      return S ? add(S.p, [0, S.aim ?? 0, 0]) : null;
    }
    if (v?.f) return this.toW(v);
    return v ? v.slice() : null;
  }

  /**
   * The camera now: { pos, target, params (models/camera.js, every one), black, caption, line } or
   * { black: 1 } between shots. A shot (introScript.js):
   *   { at, cam: 'static', pos, look }                   standing, looking at a point / spot / subject
   *   { at, cam: 'ship', on: 'ours', pos, look }         on a ship (her frame), looking at a point of hers or a subject
   *   { at, cam: 'follow' | 'track' | 'orbit', subject, radius, height, side, speed, lag }   cinema/rig.js moves
   *   { at, cam: 'move', from, to, look, dur, ease }     from one point to another (a crane, a dolly, a push-in)
   * and its lens and look: focal, fstop, grade, grain, vignette, bloom, shake, roll, exposure, letterbox…
   */
  frame(dt = 1 / 30) {
    const black = this.black();
    const S = this.shotNow();
    const out = { black, caption: this.captionNow, line: this.lineNow, beat: this.beat?.id, t: this.t };
    if (!S) return { ...out, black: 1 };
    const { shot, local } = S;
    const key = `${this.bi}:${shot.at}`;
    if (this.shotState.key !== key) this.shotState = { key, pos: null, look: null, cut: true };
    else this.shotState.cut = false;
    let pos = null, target = null;
    const P = { ...cameraDefaults(), letterbox: '2.39:1', grain: 0.12, vignette: 0.35, bloom: 0.5, chromatic: 0.06, ...(this.script.look ?? {}), ...(this.beat?.look ?? {}), ...(shot.lens ?? {}) };
    if (shot.cam === 'static') {
      // (fix: where the point is when the shot starts, then it stands there)
      pos = shot.fix ? (this.shotState.fixed ??= this.point(shot.pos)) : this.point(shot.pos);
      target = this.point(shot.look);
    } else if (shot.cam === 'ship') {
      const F = shot.on === 'pirates' ? this.pirates() : this.ours();
      if (F) {
        pos = F.ship.toWorld(shot.pos);
        target = Array.isArray(shot.look) ? F.ship.toWorld(shot.look) : this.point(shot.look);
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
    if (!pos || !target) return { ...out, black: 1 };
    // (never under the sea: a point in a ship's frame swings with her roll, by metres when it is far off
    // her side: the kraken's 'it rises', 110 m off the pirate rolling in the gale, was 5 m under)
    const sea = this.w?.sea?.level;
    if (Number.isFinite(sea) && pos[1] < sea + 2) pos = [pos[0], sea + 2, pos[2]];
    if (shot.lookLag) target = this.shotState.look = smoothTowards(this.shotState.look, target, dt, shot.lookLag);
    if (Number.isFinite(shot.focus)) P.focus = shot.focus;
    else P.focus = Math.max(0.5, Math.hypot(...sub(target, pos)));
    P.move = 'static';
    P.look = 'point';
    P.focusMode = 'manual';
    return { ...out, pos, target, params: P, cut: this.shotState.cut, shot: shot.name ?? key, light: this.shotLight(shot) };
  }

  /**
   * A shot's own light (shot.light: a lantern held by the faces, a fill off the quay, the moon through
   * the storm's rack): { at, on, color, intensity, distance, decay } → { pos, color, intensity,
   * distance, decay } in the place frame, or null. at: a point of a ship's frame (on: 'ours' |
   * 'pirates'; a 'ship' shot's own ship by default) given as [x, y, z], or any point (a function, a subject).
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

// ------------------------------------------------------------------ the beats' helpers (introScript.js)

/** Our ship's sailing master: a Pilot of hers steering for marks (place frame), all plain sail drawing. */
export function sailOn(F, marks, { set = true } = {}) {
  const P = new Pilot(F.ship, { route: marks.map((m) => m.slice()), anchorAt: null, crew: F.crew, phase: 'sail' });
  F.voyage = P;
  F.demo = null;
  if (set) {
    F.ship.setAll(1);
    F.ship.trim(1);
  }
  return P;
}
/** Every fight of hers over: no enemy, her guns' crews stood down. */
export function standDown(sim, F) {
  for (const B of [...(sim.world.boardings ?? [])]) if (B.att === F || B.def === F) ((B.state = 'repelled'), endBoarding(sim, B));
  if (F.lashedTo) cut(sim.world, F, F.lashedTo), (F.lashedTo.lashedTo = null), (F.lashedTo = null);
  F.battle = null;
  F.fleeing = null;
  F.crew?.order('secure');
}
/** Her damage as a long fight and a night's gale leave it (if it is not already worse): her hull, the mizzen gone, sails torn, water in her. */
export function batter(sim, F, { hull = 0.42, water = 140, mast = 'mizzen', masts = [mast] } = {}) {
  const D = damageOf(F);
  D.hull = Math.min(D.hull, hull);
  D.water = Math.max(D.water, water);
  dismast(sim, F, masts);
  for (const q of Object.values(F.ship.sails)) if (!q.lost) q.torn = Math.max(q.torn ?? 0, 0.35);
  return D;
}
/** Her masts over the side (src/ship/shipDamage.js rigStruck: three strikes each; drawn as stumps, render/frigate.js setMastLost). */
export function dismast(sim, F, masts) {
  for (const id of masts) {
    const x = { fore: 15.5, main: 1, mizzen: -14 }[id];
    for (let k = 0; k < 3 && !F.ship.mastLost?.[id]; k++) rigStruck(sim, F, [x, 20, -6], [x, 20, 6]);
  }
}
/**
 * A ship made whole again (a beat jumped back to, after the film has wrecked or sunk her): afloat,
 * off the rocks, her hull, masts, sails and lines as new, the water out of her, no one holding her.
 * As berthAtOnce does for the dock: a jump finds the world as the beat wants it, not as it was left.
 */
export function refit(sim, F) {
  standDown(sim, F);
  const s = F.ship;
  const D = damageOf(F);
  repair(F, 'masts', true);
  repair(F, 'sails', 1);
  repair(F, 'lines', 1e3);
  Object.assign(D, { hull: 1, rig: 1, water: 0, leaks: [], marks: [], hits: 0, rigHits: 0, inflow: 0, sunk: false, sinkT: 0, down: 0 });
  for (const id of Object.keys(D.masts)) D.masts[id] = 0;
  repair(F, 'water', 0);
  s.loads = [];
  F.wreck = null;
  F.aground = null;
  F.lean = null;
  F.struck = false;
  F.prize = null;
  F.seizedBy = null;
  F.fleeing = null;
  s.hold = null;
  return F;
}
/** Whether the film has left her past what a beat before it wants: on the rocks, sunk, held, or (masts) a mast by the board. */
export function wrecked(F, masts = true) {
  const D = F.damage;
  return !!(F.wreck || F.aground || D?.sunk || F.seizedBy || (masts && F.ship.mastLost && (F.ship.mastLost.fore || F.ship.mastLost.main)));
}
/** The film's krakens gone from the sea (a jump back: the one it raises next is the only one). */
export function clearKrakens(I) {
  const w = I.stage.sim(SEA_PLACE).world;
  for (const K of w.krakens ?? []) K.letGo?.();
  if (w.krakens) w.krakens.length = 0;
  I.kraken = null;
}
/** The kraken of the film, risen near a ship (its far side from `from`), after it. */
export function raiseKraken(I, prey, from, { dist = 150, depth = 22, size = 30, seed = 7 } = {}) {
  const w = I.stage.sim(SEA_PLACE).world;
  const p = prey.ship.toWorld([0, 0, 0]);
  const q = from.ship.toWorld([0, 0, 0]);
  const d = [p[0] - q[0], p[2] - q[2]];
  const L = Math.hypot(d[0], d[1]) || 1;
  const at = [p[0] + (d[0] / L) * dist, p[2] + (d[1] / L) * dist];
  const K = spawnKraken(w, { at, depth, size, seed, roam: 40 });
  K.noAbandon = true;
  // (the film's kraken shrugs off the shot and the blasts: it does not let go before she is under)
  K.flinch = () => K;
  // (the side of her away from our ship: it takes her from the far side)
  const side = prey.ship.toShip([at[0], 0, at[1]])[2] >= 0 ? 'port' : 'starboard';
  K.attack(prey, { side, approach: 'surface' });
  I.kraken = K;
  return K;
}
/**
 * A broadside (the film's: on its cue, not when the drill has the guns ready): every gun of F's side that
 * faces G cleared away, laid for the range and fired, one after another down her side (gap s apart).
 */
export function broadside(I, F, G, { gap = 0.14 } = {}) {
  const s = F.ship;
  const side = sideOf(F, G);
  const p = s.toWorld([0, 0, 0]), q = G.ship.toWorld([0, 0, 0]);
  const lay = layFor(Math.hypot(q[0] - p[0], q[2] - p[2]));
  const ids = Object.keys(s.guns).filter((id) => id.includes(side)).sort((a, b) => s.guns[b].def.muzzle[0] - s.guns[a].def.muzzle[0]);
  ids.forEach((id, k) => {
    s.readyGun(id);
    elevate(s.guns[id], lay);
    I.later(k * gap, () => s.fire(id, { lit: true, by: 'gunner', at: s.vent(id) }));
  });
  I.mark('broadside', { again: true, by: F.nation, guns: ids.length });
  return ids;
}
export { SHIP_SPOTS, getUnderWay, cut };
