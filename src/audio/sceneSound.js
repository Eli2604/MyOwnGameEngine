/**
 * The scene's sound owner (PLAN3 DX, "one engine": the sound belongs to its scene). Every sound a
 * scene starts goes through one owner, which knows what is playing and ends all of it when the scene
 * is left:
 *
 *  - contexts (`context(ctx, name, { close })`): the walk-through's SoundScape (audio/sound.js, and
 *    everything over it: the car, boat and helicopter voices, the sea, the forest, the smithy, the
 *    cues), the radio's (audio/radio.js), the intro's (audio/introSound.js). Each source node one
 *    of them starts (a buffer source, an oscillator, a constant source) is kept while it plays (till
 *    its `ended`), so the owner can stop it;
 *  - things with an end of their own (`own(name, { dispose })`): the SoundScape itself (its loops,
 *    its voices, its context closed), the intro's sound;
 *  - speech (`speak(utterance)`: the radio voices and the shouts, the browser's speech synthesis,
 *    which no AudioContext holds): cancelled on leave.
 *
 * leave(why): the scene left (another scene loaded, the scene restarted, Play stopped, the page
 * gone): every source stopped and let go, every disposer called, the contexts that are the scene's
 * closed (`close`: the SoundScape's; the radio's is kept, silent, for the next scene), the speech
 * cancelled. hold(why) / release(): the page hidden or the world paused (the showcase's grid): the
 * contexts suspended and the speech cancelled; back as they were on release.
 * info(): { scene, live (sources playing), contexts, owned, held, last: the last leave's counts }
 * (window.fire.sceneSound.info(): the audio log of the checks).
 */
export class SceneSound {
  constructor() {
    this.scene = null;
    this.ctxs = new Map(); // ctx → { name, close }
    this.live = new Set(); // source nodes started and not ended
    this.owned = new Map(); // name → { dispose }
    this.held = null;
    this.last = null;
    this.speaking = 0;
  }

  /** A new scene is on (its name: the log). */
  begin(name) {
    this.scene = name ?? null;
  }

  /** A context whose sources are the scene's: each source it starts kept till it ends. */
  context(ctx, name = 'audio', { close = false } = {}) {
    if (!ctx || this.ctxs.has(ctx)) return ctx;
    this.ctxs.set(ctx, { name, close });
    for (const k of ['createBufferSource', 'createOscillator', 'createConstantSource']) {
      const make = ctx[k];
      if (typeof make !== 'function') continue;
      ctx[k] = (...a) => this.track(make.apply(ctx, a));
    }
    if (this.held && ctx.state === 'running') ctx.suspend?.();
    return ctx;
  }

  /** A source node: kept from its start to its end. */
  track(n) {
    if (!n || typeof n.start !== 'function') return n;
    const start = n.start;
    n.start = (...a) => {
      this.live.add(n);
      const end = () => this.live.delete(n);
      if (n.addEventListener) n.addEventListener('ended', end, { once: true });
      else n.onended = end;
      return start.apply(n, a);
    };
    return n;
  }

  /** Something that ends on its own call (dispose or stop): ended on leave. */
  own(name, thing) {
    if (thing) this.owned.set(name, thing);
    return thing;
  }
  /** It ended by itself (the SoundScape stopped): not the owner's any more. */
  disown(name, ctx = null) {
    this.owned.delete(name);
    if (ctx) this.forget(ctx);
  }
  forget(ctx) {
    this.ctxs.delete(ctx);
    for (const n of [...this.live]) if (n.context === ctx) this.live.delete(n);
  }

  /** Speech (the radio, the shouts): spoken, and cancelled when the scene is left. */
  speak(u) {
    const ss = globalThis.speechSynthesis;
    if (!ss || this.held) return false;
    this.speaking++;
    ss.speak(u);
    return true;
  }

  /** The sources playing now (in a context that is not closed). */
  playing() {
    let n = 0;
    for (const s of this.live) if (s.context?.state !== 'closed') n++;
    return n;
  }

  /** The scene left: everything it started stopped and let go. Returns the counts. */
  leave(why = 'leave') {
    let stopped = 0, disposed = 0, closed = 0;
    for (const n of [...this.live]) {
      try {
        if (n.context?.state !== 'closed') n.stop(0);
        stopped++;
      } catch {
        // (not started, or ended already)
      }
      try {
        n.disconnect();
      } catch {
        // (nothing connected)
      }
    }
    this.live.clear();
    for (const [name, t] of [...this.owned]) {
      try {
        (t.dispose ?? t.stop ?? t.close)?.call(t);
        disposed++;
      } catch {
        // (gone already)
      }
      this.owned.delete(name);
    }
    for (const [ctx, c] of [...this.ctxs]) {
      if (!c.close) continue;
      try {
        if (ctx.state !== 'closed') ctx.close();
        closed++;
      } catch {
        // (closed already)
      }
      this.ctxs.delete(ctx);
    }
    const speech = this.cancelSpeech();
    this.held = null;
    this.last = { why, scene: this.scene, stopped, disposed, closed, speech, left: this.playing() };
    return this.last;
  }

  cancelSpeech() {
    const ss = globalThis.speechSynthesis;
    const n = this.speaking;
    this.speaking = 0;
    try {
      if (ss && (ss.speaking || ss.pending || n)) ss.cancel();
    } catch {
      // (no speech here)
    }
    return n;
  }

  /** The page hidden, the world held still: the contexts suspended, the speech cancelled. */
  hold(why = 'hold') {
    if (this.held) return;
    this.held = why;
    for (const ctx of this.ctxs.keys()) if (ctx.state === 'running') ctx.suspend?.();
    this.cancelSpeech();
  }
  /** Back: the contexts going again. */
  release() {
    if (!this.held) return;
    this.held = null;
    for (const ctx of this.ctxs.keys()) if (ctx.state === 'suspended') ctx.resume?.();
  }

  info() {
    return { scene: this.scene, live: this.playing(), contexts: [...this.ctxs.values()].map((c) => c.name), owned: [...this.owned.keys()], held: this.held, last: this.last };
  }
}

/** The page's one owner (main.js leaves it with each scene; the audio modules register with it). */
export const sceneSound = new SceneSound();
