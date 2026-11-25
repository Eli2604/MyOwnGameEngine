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
 *          startWalk({ p, yaw }), dialogueBox, onEnd }
 */
import { IntroDirector } from './introMovie.js';
import { INTRO_SCRIPT } from './introScript.js';
import { IntroSound } from '../audio/introSound.js';
import * as THREE from 'three';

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
    this.seenEv = new WeakMap();
    // a shot's own light (a lantern by the faces, a fill, the moon through the rack: introMovie.js shotLight);
    // one, made as the film starts, its intensity 0 between such shots
    this.light = new THREE.PointLight(0xffc98a, 0, 10, 1.6);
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
    return this;
  }

  /** Each frame, from the cinema director (src/cinema/director.js): the movie on by dt, the camera now. */
  frame(dt) {
    const I = this.I;
    if (this.done) return null;
    // (held while the scene loads behind the loading screen: main.js settleScene)
    if (this.ctx.held?.()) dt = 0;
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
   * played at once (the movie and the world stepped together, 0.2 s at a time).
   */
  jump(id, at = 0) {
    const I = this.I;
    I.jump(id);
    const st = I.stage;
    for (let t = 0; t < at && !I.done; t += 0.2) {
      I.update(0.2);
      const sim = st.sim(st.current());
      sim.step(Math.min(0.2, sim.dt));
    }
  }

  skip() {
    if (this.done) return;
    this.I.skip();
  }

  /** What the film hears this frame: its beat's ambience and the new events of the place it is filming (audio/introSound.js). */
  hear(dt) {
    if (!this.sound?.ctx) return;
    const st = this.I.stage;
    const w = st.sim?.(st.current(), false)?.world;
    let ev = [];
    if (w?.events) {
      const seen = this.seenEv.get(w) ?? w.events.length;
      ev = w.events.slice(Math.min(seen, w.events.length));
      this.seenEv.set(w, w.events.length);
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
