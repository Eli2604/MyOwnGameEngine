/**
 * The intro movie in the browser (?scenario=intro, or ▶ Play intro): the glue between the
 * director of the script (src/intro/introMovie.js) and the app (main.js): its stage is the world
 * of places (the running place, the others built as the movie gets to them, our ship carried
 * between them), the picture is the cinema director's (src/cinema/director.js playScript: the
 * camera, its lens and look, the fades), the lines go in the dialogue box (story/dialogueBox.js),
 * the captions over the picture. Esc or the skip button: straight to the start of the game. At the
 * end you are put down where you woke, walking (the walk-through, in your own clothes).
 *
 *   const P = new IntroPlayer(ctx).start()
 *   ctx: { scene, view, zones (main.js zonesApi), activateZone, weatherHere, syncWeather, prebuild(name),
 *          startWalk({ p, yaw }), dialogueBox, onEnd, held() (the loading screen up), ready() (the scene all in:
 *          main.js sceneReady), skippable (false: no skip button, Esc does nothing: a story's movie node) }
 *   P.skipped: it was skipped (Esc, the button) rather than played to its end
 *
 * Held (src/intro/filmHold.js) while a place comes in: after a jump, and when the film moves to
 * another place, the film and the world wait (P.holding: main.js holds the world too) till the
 * scene is all in (its programs compiled, the full figures), so what a beat waits on is not missed
 * and nothing is filmed in its stand-ins.
 */
import { IntroDirector } from './introMovie.js';
import { INTRO_SCRIPT } from './introScript.js';
import { IntroSound } from '../audio/introSound.js';
import { FilmHold } from './filmHold.js';
import * as THREE from 'three';
import { worldCursor } from '../sim/events.js';
import { RigPointLight } from '../render/lightRig.js';

/** The places the intro keeps built while it plays (its docks while it is at sea): render/view.js keptPlaces. */
export const INTRO_KEEP = 1;

export class IntroPlayer {
  /**
   * film: another film played the same way (the office movie: src/office/officeMovie.js), { Director,
   * script, sound (IntroSound's options), skipLabel }; the intro's when none is given.
   */
  constructor(ctx, film = {}) {
    this.ctx = ctx;
    this.done = false;
    this.film = { Director: IntroDirector, script: INTRO_SCRIPT, sound: {}, skipLabel: 'Skip intro ▸▸ (Esc)', ...film };
    this.hold = new FilmHold();
    this.landed = null;
  }
  /** Held now (a place coming in after a jump or a move): the world waits with the film. */
  get holding() {
    return !this.done && this.hold.held;
  }
  /** A still held after jump(…, { still: true }) let go. */
  resume() {
    this.hold.release('resume');
  }

  stage() {
    const C = this.ctx;
    const Z = C.zones;
    const settled = new WeakSet();
    const st = {
      sim(name, build = true) {
        if (!build && !Z.built(name)) return null;
        const sim = Z.sim(name);
        // (a place not run yet: one step, its frigates and its yard made)
        if (sim && !settled.has(sim)) {
          settled.add(sim);
          if (!sim.world._frigateScan) sim.step(sim.dt);
        }
        return sim;
      },
      current: () => Z.current(),
      activate: (name) => C.activateZone(name),
      origin: (name) => Z.origin(name),
      prepare: (name) => C.prebuild?.(name),
      weather: (patch) => {
        Object.assign(C.weatherHere(), patch);
        C.syncWeather();
      },
      caption: (t) => this.caption(t),
      line: (L) => this.line(L),
      handOver: (h) => this.handOver(h),
    };
    return st;
  }

  start() {
    const C = this.ctx;
    this.I = new this.film.Director(this.stage(), { script: this.film.script });
    // its sound: each beat's ambience, the world's guns and the kraken, a voice under each line (audio/introSound.js)
    this.sound = new IntroSound(this.film.sound).start();
    // a shot's own light (a lantern by the faces, a fill, the moon through the rack: introMovie.js shotLight);
    // one, made as the film starts, its intensity 0 between such shots
    this.light = new RigPointLight(0xffc98a, 0, 10, 1.6);
    this.light.name = 'intro:shot light';
    (C.view?.root ?? C.scene)?.add(this.light);
    // its other place kept built while it plays, whatever the tier (render/view.js keptPlaces): the
    // docks' surface, props, crews and programs there when it jumps back to them, not built again
    C.view?.setKeepFloor?.(INTRO_KEEP);
    this.ui();
    const D = C.view.cinema;
    this.D = D;
    D.onStop = (kind) => {
      if (kind === 'script' && !this.done) this.skip();
    };
    D.playScript(this);
    // (a story's movie that cannot be skipped: Esc does nothing, cinema/director.js)
    D.locked = C.skippable === false;
    // (and held at its start till the scene is all in, the figures too (ctx.ready; at most 40 s, or 150 s while their
    // sculpt still moves on: ctx.busy): the loading screen gives up on the figures after its own 20 s, and the film
    // began with them still the stand-ins, and the spell hall's with its magicians in the outfit's cone)
    if (C.ready) this.hold.start('ready', { max: 40, busyMax: 150 });
    return this;
  }

  /** Each frame, from the cinema director (src/cinema/director.js): the movie on by dt, the camera now. */
  frame(dt) {
    const I = this.I;
    if (this.done) return null;
    // (held while the scene loads behind the loading screen: main.js settleScene)
    if (this.ctx.held?.()) {
      dt = 0;
      // (the start's hold counted from when the loading screen goes)
      if (this.hold.reason === 'ready') this.hold.t0 = this.hold.now();
    }
    // (held while a place comes in: after a jump, the film moved to another place)
    const place = I.stage.current?.();
    if (this.placeSeen != null && place !== this.placeSeen && !this.hold.held) this.hold.start('place', { max: 25 });
    this.placeSeen = place;
    if (this.hold.update(this.ctx.ready ? !!this.ctx.ready() : true, !!this.ctx.busy?.())) dt = 0;
    try {
      I.update(Math.min(0.1, dt));
    } catch (err) {
      console.error('intro:', err);
      this.skip();
      return null;
    }
    if (I.done) return null;
    this.hear(dt);
    // (at Wreck Point the isle far off is its green hill; the other places' stand-ins, a box or a slab each, not in the film)
    const PX = this.ctx.view.proxies;
    if (PX?.items && I.beat?.place === 'wreck') for (const [name, it] of PX.items) if (it.zone?.hint?.shape !== 'hill') PX.setVisible(name, false);
    const f = I.frame(dt);
    this.lightShot(f?.light ?? null);
    return f;
  }

  /** The shot's own light where it says (or off). */
  lightShot(L) {
    const l = this.light;
    if (!l) return;
    if (!L) {
      l.intensity = 0;
      return;
    }
    l.position.set(L.pos[0], L.pos[1], L.pos[2]);
    l.color.set(L.color);
    l.intensity = L.intensity;
    l.distance = L.distance;
    l.decay = L.decay;
  }

  /**
   * Jump to a beat (stills, the console: fire.intro.jump('kraken', 20)): its setup, then `at` s into it
   * played at once (the movie and the world stepped together, 0.2 s at a time; a film whose director
   * can (the office movie's playTo) holds the beat meanwhile and takes a shot's key for `at`:
   * fire.intro.jump('roof', 'breaker')). Then held (the film and the world) till the place is all in,
   * at most opts.max s; opts.still: held till resume() (a capture). Returns where it landed.
   */
  jump(id, at = 0, opts = {}) {
    const I = this.I;
    const st = I.stage;
    // (the world stepped by dt in its own steps: a place whose step is shorter than the film's)
    const stepWorld = (dt) => {
      const sim = st.sim(st.current());
      for (let left = dt; left > 1e-6; ) {
        const d = Math.min(left, sim.dt);
        sim.step(d);
        left -= d;
      }
    };
    I.jump(id);
    if (I.playTo) this.landed = at ? I.playTo(at, stepWorld) : { beat: I.beat?.id, bt: 0, shot: null };
    else {
      for (let t = 0; t < at && !I.done; t += 0.2) {
        I.update(0.2);
        stepWorld(0.2);
      }
      this.landed = { beat: I.beat?.id ?? null, bt: +(I.bt ?? 0).toFixed(2) };
    }
    this.placeSeen = st.current?.();
    this.hold.start('jump', { max: opts.max ?? 120, still: !!opts.still });
    return this.landed;
  }

  /**
   * The beat on screen played on at once to `at` (s into it, or a shot's key), as a jump does but
   * without starting it again (the stills of a beat one after the other: what it did stays done);
   * then held as a jump is.
   */
  playTo(at, opts = {}) {
    const I = this.I;
    if (!I.playTo) return null;
    const st = I.stage;
    this.landed = I.playTo(at, (dt) => {
      const sim = st.sim(st.current());
      for (let left = dt; left > 1e-6; ) {
        const d = Math.min(left, sim.dt);
        sim.step(d);
        left -= d;
      }
    });
    this.placeSeen = st.current?.();
    this.hold.start('jump', { max: opts.max ?? 120, still: !!opts.still });
    return this.landed;
  }

  skip() {
    if (this.done) return;
    this.skipped = true;
    this.hold.release('skip');
    this.I.skip();
  }

  /** What the film hears this frame: its beat's ambience and the new events of the place it is filming (audio/introSound.js). */
  hear(dt) {
    if (!this.sound?.ctx) return;
    const st = this.I.stage;
    const w = st.sim?.(st.current(), false)?.world;
    let ev = [];
    if (w?.events) {
      ev = worldCursor(this, w, 'hear', { from: 'now' }).read(w); // (each place's events from where the film left them)
    }
    this.sound.update(dt, this.I.beat?.id ?? null, ev);
  }

  /** The game begins: the movie's picture off, you walking where you woke. */
  handOver(h) {
    if (this.done) return;
    this.done = true;
    this.line(null);
    this.sound?.stop();
    if (this.light) this.light.intensity = 0;
    this.ctx.view?.setKeepFloor?.(0);
    this.captionEl?.remove();
    this.skipEl?.remove();
    const D = this.D;
    D.onStop = null;
    D.locked = false;
    if (D.active) D.stop();
    this.ctx.startWalk?.(h);
    this.ctx.onEnd?.(h);
  }

  // ---------------------------------------------------------------- what is on the screen

  ui() {
    if (!document.getElementById('intro-style')) {
      const st = document.createElement('style');
      st.id = 'intro-style';
      st.textContent = `
.intro-caption { position: fixed; left: 50%; top: 13%; transform: translateX(-50%); z-index: 56; max-width: min(820px, calc(100vw - 32px)); color: #f2ead8; font: italic 22px/1.4 Georgia, 'Times New Roman', serif; text-align: center; text-shadow: 0 2px 12px rgba(0,0,0,.85); opacity: 0; transition: opacity .9s; pointer-events: none; }
.intro-caption.on { opacity: 1; }
.intro-skip { position: fixed; right: 18px; bottom: 18px; z-index: 57; background: rgba(12,12,14,.6); color: #ddd; border: 1px solid rgba(255,255,255,.25); border-radius: 18px; padding: 6px 14px; font: 13px system-ui, sans-serif; cursor: pointer; }
.intro-skip:hover { border-color: #e8673a; color: #fff; }
body.cinema .dlg { bottom: 9%; }`;
      document.head.append(st);
    }
    this.captionEl = document.createElement('div');
    this.captionEl.className = 'intro-caption';
    document.body.append(this.captionEl);
    if (this.ctx.skippable === false) return;
    this.skipEl = document.createElement('button');
    this.skipEl.className = 'intro-skip';
    this.skipEl.textContent = this.film.skipLabel;
    this.skipEl.addEventListener('click', () => this.skip());
    document.body.append(this.skipEl);
  }

  caption(text) {
    const el = this.captionEl;
    if (!el) return;
    if (text) el.textContent = text;
    el.classList.toggle('on', !!text);
  }

  /** A line of the dialogue (the dialogue box, its replies none: the film says them). */
  line(L) {
    const box = this.ctx.dialogueBox;
    if (!box) return;
    if (!L) {
      if (box.isOpen && box.talk?.intro) box.close();
      return;
    }
    this.sound?.line(L); // (a voice under it: audio/introSound.js)
    const talk = {
      intro: true,
      state: { done: false },
      agent: { name: L.name },
      conv: { with: L.name },
      line: () => ({ who: L.who === 'you' ? 'you' : 'agent', text: L.text }),
      replies: () => [],
      leave: () => {},
    };
    if (box.isOpen && box.talk?.intro) {
      box.talk = talk;
      box.render();
    } else box.open(talk);
  }
}
