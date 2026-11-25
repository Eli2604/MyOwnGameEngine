/**
 * The office movie (?scenario=officeMovie, the Movie panel's ▶ Play the office raid): the second
 * showcase film, played by the engine (no video). Its world: src/office/officeScene.js (a motorway
 * in the rain, an office building with a lab); its beats, shots, lines and orders: src/office/
 * officeScript.js. This is the player of that script, without three.js (node runs it:
 * test/officeMovie.test.js; in the browser it is the frigate intro's player, src/intro/introPlayer.js,
 * with this director and script).
 *
 * It works as the intro's director does (src/intro/introMovie.js: the same stage, the same picture,
 * the same frame() for the cinema director) but its cast are the world's own soldiers and guards:
 *
 *   adopt(id, e)        a world agent taken into the film (e.actTask 'film': the guard AI and the squad
 *                       AI leave him alone; his squad's senses off while all its men are the film's)
 *   put / walk          where he is, where he goes (spots in the place's frame, y the floor's)
 *   release(id)         back to his AI
 *
 * and while a world system has a man (a rope: ai/rope.js; an act: sim/acts.js, the C4 charge; a throw:
 * sim/thrown.js; a car's seat: sim/cars.js) the film leaves him to it. What it cannot leave to the AI
 * it orders at set times, through the systems themselves: rounds fired (sim/wounds.js shoot: real
 * tracers, holes, the sound), blows and throws (ai/melee.js), men killed (the guards' AI damage),
 * the glass broken (sim/windows.js breakPane), the charge (sim/acts.js c4Breach), the power cut
 * (sim/surveil.js), the laser mark and the call (ai/laserMark.js), the flare (sim/signalFlares.js),
 * the blocked way (ai/blockedWay.js), the gas (sim/gas.js: let in at the lab's ceiling vents, carried
 * by the air simulation). What the AI can be trusted with it leaves to it: the van's driver
 * (ai/carDriver.js), the helicopter's pilot and its fast-rope insert (ai/helicopter.js), the men on the
 * ropes (ai/rope.js), the masks (sim/gas.js: a man with one in his kit pulls it on).
 *
 *   const I = new OfficeDirector(stage, { script });
 *   I.update(dt); I.frame(); I.jump(beatId); I.skip(); I.done, I.beat, I.t, I.log
 */
import { cameraDefaults, seeded } from '../intro/introMovie.js';
import { evalCamera, smoothTowards } from '../cinema/rig.js';
import { ease } from '../cinema/keyframes.js';
import { carToWorld } from '../sim/carPhysics.js';
import { shoot } from '../sim/wounds.js';
import { startMelee, resolveMelee, applyMelee, MELEE } from '../ai/melee.js';
import { stepOnBoard } from '../sim/boards.js';
import { MATERIALS } from '../sim/materials.js';
import { sideOf } from '../ai/sides.js';

export { seeded };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const hdist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);


export class OfficeDirector {
  constructor(stage, { script, seed = 1990 } = {}) {
    this.stage = stage;
    this.script = script;
    this.seed = seed;
    this.t = 0;
    this.bi = -1;
    this.bt = 0;
    this.log = [];
    this.cast = new Map();
    this.done = false;
    this.handed = false;
    this.cueDone = new Set();
    this.shotState = { key: null, pos: null, look: null };
    this.lineNow = null;
    this.captionNow = null;
    this.seenEvents = new Map();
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

  // ---------------------------------------------------------------- the world through the stage

  sim(place = this.stage.current()) {
    return this.stage.sim(place);
  }
  get w() {
    return this.sim().world;
  }
  /** The place that plays the beat made the running one (its cast stays in its own world). */
  goTo(place) {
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

  // ---------------------------------------------------------------- the cast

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
  person(id) {
    return this.cast.get(id) ?? null;
  }
  man(id) {
    return this.cast.get(id)?.e ?? null;
  }
  /** Back to his AI. */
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
  /** A point: [x, y, z], a cast id or subject name (its chest), a function of the director. */
  point(v) {
    if (typeof v === 'function') return this.point(v(this));
    if (typeof v === 'string') {
      const S = this.subject(v);
      return S ? add(S.p, [0, S.aim ?? 0, 0]) : null;
    }
    return v ? v.slice() : null;
  }
  /** What a camera can follow or look at by name: { p, yaw, aim }. */
  subject(id) {
    if (!id) return null;
    if (id === 'van') {
      const c = this.car('van');
      return c ? { p: [c.x, c.y, c.z], yaw: c.yaw + Math.PI / 2, aim: 1.3, car: c } : null;
    }
    if (id === 'heli') {
      const h = this.heli();
      return h ? { p: h.p.slice(), yaw: h.yaw, aim: 1.2 } : null;
    }
    const c = this.cast.get(id);
    if (c?.e?.p) return { p: c.e.p.slice(), yaw: c.e.yaw ?? 0, aim: c.e.dead || c.e.thrown ? 0.35 : /crouch|kneel/i.test(c.e.anim ?? '') ? 1.0 : 1.45 };
    return null;
  }
  /** Put a man at p (standing as anim, facing a point or a yaw). */
  put(id, p, { anim = 'idle', face = null, yaw = null } = {}) {
    const c = this.cast.get(id);
    if (!c) return null;
    const e = c.e;
    c.path = [];
    c.delay = 0;
    c.anim = anim;
    c.face = face;
    e.p = p.slice();
    if (yaw != null) e.yaw = yaw;
    e.moving = false;
    e.speed = 0;
    e.anim = anim;
    e.vel = [0, 0, 0];
    this.facePoint(c);
    return c;
  }
  /** Send him along points (place frame, y the floor's) at a speed; then anim, facing face. */
  walk(id, pts, { speed = 1.4, anim = 'idle', face = null, delay = 0, gait = null } = {}) {
    const c = this.cast.get(id);
    if (!c) return null;
    c.path = pts.map((q) => q.slice());
    c.speed = speed;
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
    return !!(e.dead || e.rope || e.act || e.thrown || e.aboard != null || e.inCar || (e.animUntil ?? 0) > (this.w.time ?? 0) && e.meleeAt != null);
  }
  placeOne(c, dt) {
    const e = c.e;
    if (e.dead) return;
    if (e.rope || e.act || e.thrown || e.aboard != null || e.inCar || this.seated(e)) return;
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
      } else e.p = add(e.p, d.map((v) => (v / L) * step));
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
  }
  /** Is he in a car's seat (sim/cars.js placeAboard has him)? */
  seated(e) {
    return (this.w.cars ?? []).some((c) => c.seats?.some((s) => s.who === e));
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
        // (the film's rounds: none into a man of his own side, nor into the man he misses)
        shoot(this.sim(), muzzle, dir, { shooter: e, weapon: kind, ignore: (o) => o === e || sideOf(o) === side || (miss && o === tgt) || !!o.filmSpare });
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
  /** Say a line: the dialogue box, his lips (operator/faceAnim.js: e.speech), on the log. */
  line(L) {
    this.lineNow = L;
    this.stage.line?.(L);
    if (L?.who) {
      const e = this.man(L.who);
      if (e) e.speech = { text: L.text, dur: L.dur ?? 3 };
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

  // ---------------------------------------------------------------- playing (as the intro's director)

  jump(which, at = 0, stepWorld = null) {
    const k = typeof which === 'number' ? which : this.beats.findIndex((B) => B.id === which);
    if (k < 0) throw new Error(`office movie: no such beat: ${which}`);
    const again = new Set(this.beats.slice(k).map((B) => B.id));
    this.log = this.log.filter((e) => !again.has(e.beat));
    this.timers = [];
    this.jumped = true;
    // (the film's clock at the beat's start before its setup: what it marks is the beat's)
    this.t = this.start[k];
    this.enter(k);
    this.jumped = false;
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
    if (named && !B.shots?.some((S) => S.key === at || S.name === at)) throw new Error(`office movie: no shot '${at}' in ${B.id}`);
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
    this.shotState = { key: null, pos: null, look: null };
    const B = this.beats[k];
    if (B.place) {
      this.goTo(B.place);
      this.stage.sim(B.place).thermoHold = !!B.holdPlace;
    }
    const N = this.beats[k + 1];
    if (N?.place && N.place !== B.place) this.stage.prepare?.(N.place);
    if (B.weather) this.weather(B.weather);
    this.script.setup?.(this, B);
    B.enter?.(this);
    this.quiet();
    this.mark(`beat:${B.id}`, { again: true });
  }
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
  /** The world's events of the running place, to the script (onEvent). */
  watch() {
    const sim = this.stage.sim(this.stage.current(), false);
    const ev = sim?.world?.events;
    if (!ev) return;
    let k = this.seenEvents.get(ev) ?? ev.length;
    if (k > ev.length) k = 0;
    for (; k < ev.length; k++) this.script.onEvent?.(this, ev[k]);
    this.seenEvents.set(ev, k);
  }
  finish() {
    if (this.done) return;
    this.done = true;
    for (const pl of Object.keys(this.stage.scene?.zones ?? {})) {
      const s = this.stage.sim(pl, false);
      if (s) s.thermoHold = false;
    }
    this.script.handOver?.(this);
    for (const id of [...this.cast.keys()]) this.release(id);
    this.mark('control');
    this.line(null);
    this.caption(null);
    this.handed = true;
  }
  skip() {
    if (this.done) return;
    this.line(null);
    this.jump(this.beats.length - 1);
    this.mark('skipped');
    this.finish();
  }

  // ---------------------------------------------------------------- the picture

  black() {
    const B = this.beat;
    if (!B) return 1;
    const u = this.bt, d = B.dur;
    let k = 0;
    if (B.fadeIn) k = Math.max(k, 1 - clamp(u / B.fadeIn, 0, 1));
    if (B.fadeOut) k = Math.max(k, clamp((u - (d - B.fadeOut)) / B.fadeOut, 0, 1));
    return clamp(k, 0, 1);
  }
  /**
   * When a shot starts (s into the beat): its `at`, or for one cut on an event of the film's
   * (on: a kind it marks, off: s after it, before it if less than 0) no earlier than that; null
   * while the event has not come.
   */
  shotStart(S) {
    if (!S.on) return S.at;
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
  /**
   * The camera now (as the intro's: { pos, target, params, black, caption, line, cut, shot }). A shot:
   *   { at, cam: 'static', pos, look }                  standing (fix: where pos is when it starts)
   *   { at, cam: 'car', pos: [ahead, up, across], look } riding on the van (its frame: x ahead, z across)
   *   { at, cam: 'move', from, to, look, lookTo, dur }  a crane, a dolly, a push-in, a pan to the sky
   *   { at, cam: 'follow' | 'track' | 'orbit', subject, radius, height, side, speed, lag }  cinema/rig.js moves
   * Points: [x, y, z] (the place's frame), a cast id or 'van' / 'heli' (their chest), a function.
   * Its lens and look (models/camera.js): shot.lens over the beat's over the script's.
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
    const P = { ...cameraDefaults(), letterbox: '2.39:1', grain: 0.12, vignette: 0.35, bloom: 0.5, chromatic: 0.06, ...(this.script.look ?? {}), ...(this.beat?.look ?? {}), ...(shot.lens ?? {}) };
    if (shot.cam === 'static') {
      pos = shot.fix ? (this.shotState.fixed ??= this.point(shot.pos)) : this.point(shot.pos);
      target = this.point(shot.look);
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
      const subj = this.subject(shot.subject);
      if (subj) {
        const cam = {
          params: { ...P, move: shot.cam, look: 'subject', radius: shot.radius ?? 8, height: shot.height ?? 2, side: shot.side ?? 0, speed: shot.speed ?? 6, lag: shot.lag ?? 0.6 },
          base: { origin: add(subj.p, [0, shot.height ?? 2, -(shot.radius ?? 8)]), yaw: shot.startYaw ?? 0, pitch: 0, roll: 0 },
          keys: [],
        };
        const E = evalCamera(cam, local, subj);
        pos = E.pos;
        target = shot.look ? this.point(shot.look) : E.target;
        if (E.smooth) pos = this.shotState.pos = smoothTowards(this.shotState.pos, pos, dt, shot.lag ?? 0.6);
      }
    }
    if (!pos || !target || !pos.every(Number.isFinite) || !target.every(Number.isFinite)) return { ...out, black: 1 };
    if (shot.lookLag) target = this.shotState.look = smoothTowards(this.shotState.look, target, dt, shot.lookLag);
    P.focus = Number.isFinite(shot.focus) ? shot.focus : Math.max(0.5, Math.hypot(...sub(target, pos)));
    P.move = 'static';
    P.look = 'point';
    P.focusMode = 'manual';
    // (a security camera's picture: dead once its camera has no power, src/office/officeScript.js)
    const dead = shot.feed && shot.feed(this) === false;
    return { ...out, black: dead ? 1 : black, pos, target, params: P, cut: this.shotState.cut, shot: shot.name ?? key, light: this.shotLight(shot), feed: !!shot.feed };
  }
  /** A shot's own light (a fill by the faces in a dark room): { pos, color, intensity, distance, decay } or null. */
  shotLight(shot) {
    const L = shot.light;
    if (!L) return null;
    const p = this.point(L.at);
    if (!p || !p.every(Number.isFinite)) return null;
    return { pos: p, color: L.color ?? 0xdfe8ff, intensity: L.intensity ?? 1, distance: L.distance ?? 10, decay: L.decay ?? 1.6 };
  }
}
