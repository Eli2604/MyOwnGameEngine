/**
 * The vehicles heard (Web Audio): one pool of voices for the cars, the boats and the helicopters
 * (PLAN3 EH; were three near-copies: audio/carVoices.js, boatVoices.js, heliVoices.js, each its own
 * pool and cap). A kind (audio/carVoices.js CAR_VOICE, boatVoices.js BOAT_VOICE, heliVoices.js
 * HELI_VOICE) gives its synthesis: its parameters from each vehicle's physical state (audio/carSound.js,
 * boatSound.js, heliSound.js: the same Doppler, propagation and occlusion), the layers of its voice and
 * how they follow them, its one-shots. The pool does the rest, the same for every kind:
 *
 *   - a voice per vehicle heard, the loudest at the listener: at most the kind's `max` of a kind and
 *     MAX_VEHICLE_VOICES across the kinds (one budget; the rest fade out over ~2 s and are let go);
 *   - each voice: its layers into a mix → its level (the distance's gain) → the air's low-pass → an HRTF
 *     panner (its position set here) → the SoundScape's master; every noise's playback rate × the
 *     Doppler factor (the kinds' frequencies are Doppler-shifted in their parameters);
 *   - the one-shots (a vehicle's `sfx` queue: shifts, slaps, a stall, a crash) through the SoundScape's
 *     place() / noiseTo() / impact();
 *   - the scene's (audio/sceneSound.js): every source it starts is on the SoundScape's context, which the
 *     scene's sound owner tracks and stops when the scene is left; the SoundScape's stop disposes the pool.
 *
 * The engine (cylinders, rpm, load, exhaust, intake) is one voice too, `engineVoice` / `setEngine`,
 * with per-vehicle parameters (ENGINES: a car's petrol four, a boat's outboard twin): a pulse train at
 * the firing frequency (rpm / 60 × cylinders / 2 for a four-stroke: `firingHz`) through the exhaust's
 * low-pass (opening with the load), the crank's order under it (the rumble), the intake's hiss.
 *
 * Needs a running SoundScape (audio/sound.js: its context, its noise buffer, its master).
 */
/** At most this many vehicle voices at once, every kind together. */
export const MAX_VEHICLE_VOICES = 8;

/** Firing frequency (Hz) of a four-stroke (or two-stroke) of `cyl` cylinders at rpm. */
export const firingHz = (rpm, cyl = 4, strokes = 4) => (rpm / 60) * (strokes === 2 ? cyl : cyl / 2);

/**
 * The engines' voices: the pulse's shape (its harmonics: n of them, falling as e^(−k/decay), the even
 * ones × even), the exhaust's resonance (Q), the idle's firing (Hz), the layers it has (rumble: the
 * crank's order; intake: its band [Hz, Q]), its gain, how fast it follows (s).
 */
export const ENGINES = {
  car: { wave: { n: 32, decay: 8, even: 0.7 }, Q: 1.4, idleHz: 27, rumble: true, intake: [1800, 0.8], gain: 0.6, tau: { fire: 0.03, lp: 0.06, on: 0.05, off: 0.35 } },
  outboard: { wave: { n: 24, decay: 6, even: 1 }, Q: 1.2, idleHz: 16, rumble: false, intake: null, gain: 0.7, tau: { fire: 0.06, lp: 0.1, on: 0.08, off: 0.4 } },
};

/** The engine's layers on voice V (B: the voice's builder). */
export function engineVoice(B, V, o) {
  V.fire = B.osc('pulse', o.idleHz, o.wave);
  V.fireLp = B.filter('lowpass', 400, o.Q);
  V.engineG = B.gain(0);
  V.fire.connect(V.fireLp).connect(V.engineG).connect(V.mix);
  if (o.rumble) {
    V.crank = B.osc('sine', o.idleHz / 2);
    V.rumbleG = B.gain(0);
    V.crank.connect(V.rumbleG).connect(V.mix);
  }
  if (o.intake) {
    V.intake = B.noise([['bandpass', o.intake[0], o.intake[1]]]);
    V.intakeG = B.gain(0);
    V.intake.out.connect(V.intakeG).connect(V.mix);
  }
  return V;
}

/** The engine's layers following E { on, fire, cutoff, gain, crank?, rumble?, intake? } (Doppler-shifted). */
export function setEngine(V, E, at, o) {
  const T = o.tau;
  at(V.fire.frequency, Math.max(2, E?.fire ?? 2), T.fire);
  at(V.fireLp.frequency, Math.min(9000, E?.cutoff ?? 200), T.lp);
  at(V.engineG.gain, (E?.gain ?? 0) * o.gain, E?.on ? T.on : T.off);
  if (V.crank) {
    at(V.crank.frequency, Math.max(2, E?.crank ?? 2), 0.03);
    at(V.rumbleG.gain, (E?.rumble ?? 0) * 0.5, 0.08);
  }
  if (V.intake) at(V.intakeG.gain, (E?.intake ?? 0) * 0.25);
}

export class VehicleVoices {
  constructor(scape, { max = MAX_VEHICLE_VOICES } = {}) {
    this.s = scape;
    this.max = max;
    this.kinds = new Map(); // name → kind
    this.voices = new Map(); // vehicle → voice (V.kind its kind's name)
    this.heard = new Map(); // kind name → { t, list: [{ x, P }] } its last update's, the loudest first
    this.seen = new WeakMap(); // vehicle → the last sfx event heard
    this.waves = new Map(); // a pulse's shape → its PeriodicWave
  }

  /** A kind of vehicle heard: { max, params(x, listener) → P (P.heard, P.level, P.cutoff, P.doppler, P.src?), alive?(x), make(B, V), set(V, P, at, x), pos?(x, P), tau?, sfx?(x, e) → sound, levelK? }. */
  kind(name, K) {
    this.kinds.set(name, K);
    return this;
  }

  /** A periodic wave of pulses (an impulse train, its harmonics tapered) of a shape. */
  wave({ n = 32, decay = 8, even = 1 } = {}) {
    const key = `${n}|${decay}|${even}`;
    let w = this.waves.get(key);
    if (w) return w;
    const re = new Float32Array(n + 1);
    const im = new Float32Array(n + 1);
    for (let k = 1; k <= n; k++) re[k] = Math.exp(-k / decay) * (k % 2 ? 1 : even);
    w = this.s.ctx.createPeriodicWave(re, im);
    this.waves.set(key, w);
    return w;
  }

  /** A new voice: its chain to the master, and a builder for its layers (each source kept to stop). */
  make(kindName, K) {
    const ctx = this.s.ctx;
    const V = { kind: kindName, oscs: [], noises: [] };
    const B = {
      ctx,
      gain: (v = 0) => {
        const g = ctx.createGain();
        g.gain.value = v;
        return g;
      },
      filter: (type, f, Q = 1, g) => {
        const b = ctx.createBiquadFilter();
        b.type = type;
        b.frequency.value = f;
        b.Q.value = Q;
        if (g !== undefined) b.gain.value = g;
        return b;
      },
      noise: (filters) => {
        const src = ctx.createBufferSource();
        src.buffer = this.s.noise;
        src.loop = true;
        src.loopStart = Math.random();
        let node = src;
        const fs = filters.map(([type, f, Q, g]) => {
          const b = B.filter(type, f, Q, g);
          node.connect(b);
          node = b;
          return b;
        });
        src.start();
        const N = { src, out: node, f: fs };
        V.noises.push(N);
        return N;
      },
      osc: (type, f, shape) => {
        const o = ctx.createOscillator();
        if (type === 'pulse') o.setPeriodicWave(this.wave(shape));
        else o.type = type;
        o.frequency.value = f;
        o.start();
        V.oscs.push(o);
        return o;
      },
    };
    V.pan = ctx.createPanner();
    V.pan.panningModel = 'HRTF';
    V.pan.distanceModel = 'linear';
    V.pan.rolloffFactor = 0;
    V.air = B.filter('lowpass', 12000, K.airQ ?? 1);
    V.level = B.gain(0);
    V.mix = B.gain(1);
    V.mix.connect(V.level).connect(V.air).connect(V.pan).connect(this.s.master);
    K.make(B, V);
    return V;
  }

  /** The vehicles of a kind heard by listener { pos, vel, occluded?, underwater? }; their one-shots played. */
  update(kindName, items, listener) {
    const s = this.s;
    const K = this.kinds.get(kindName);
    if (!s.running || !K) return;
    const t = s.ctx.currentTime;
    const all = (items ?? []).filter((x) => x && (!K.alive || K.alive(x))).map((x) => ({ x, P: K.params(x, listener) }));
    all.sort((a, b) => b.P.heard - a.P.heard);
    this.heard.set(kindName, { t, list: all.slice(0, K.max ?? this.max).filter((h) => h.P.heard > 1e-4) });
    // the budget across the kinds: the loudest of every kind's last heard (a kind not updated for a second: none)
    const every = [];
    for (const H of this.heard.values()) if (t - H.t < 1) every.push(...H.list);
    every.sort((a, b) => b.P.heard - a.P.heard);
    const keep = new Set(every.slice(0, this.max).map((h) => h.x));
    for (const [x, V] of this.voices) {
      if (keep.has(x)) continue;
      V.level.gain.setTargetAtTime(0, t, 0.3);
      V.fadeT ??= t;
      if (t - V.fadeT > 2) this.drop(x);
    }
    for (const { x, P } of all) {
      if (keep.has(x)) {
        let V = this.voices.get(x);
        if (!V) this.voices.set(x, (V = this.make(kindName, K)));
        V.fadeT = null;
        this.set(K, V, P, x, t);
      }
      if (K.sfx) this.oneShots(K, x, P);
    }
  }

  set(K, V, P, x, t) {
    const tau0 = K.tau ?? 0.08;
    const at = (param, v, tau = tau0) => param.setTargetAtTime(Number.isFinite(v) ? v : 0, t, tau);
    const p = K.pos ? K.pos(x, P) : P.src;
    if (V.pan.positionX) {
      at(V.pan.positionX, p[0], 0.05);
      at(V.pan.positionY, p[1], 0.05);
      at(V.pan.positionZ, p[2], 0.05);
    } else V.pan.setPosition(p[0], p[1], p[2]);
    at(V.level.gain, Math.min(2, P.level) * (K.levelK ?? 0.6), 0.1);
    at(V.air.frequency, P.cutoff, 0.2);
    K.set(V, P, at, x);
    for (const n of V.noises) at(n.src.playbackRate, P.doppler, 0.1);
  }

  /** Its new sfx events (since last heard), each played where it happened. */
  oneShots(K, x, P) {
    const q = x.sfx;
    if (!q?.length) return;
    const last = this.seen.get(x) ?? q[q.length - 1].n - 1; // (heard first: only from now on)
    this.seen.set(x, q[q.length - 1].n);
    if (P.dist > 250) return;
    for (const e of q) {
      if (e.n <= last) continue;
      const S = K.sfx(x, e);
      if (!S) continue;
      const pos = e.p ?? P.src;
      if (S.impact) {
        this.s.impact({ pos, ...S.impact });
        continue;
      }
      const dur = Math.max(...S.layers.map((l) => l.delay + l.dur));
      const pl = this.s.place(pos, S.gain, dur, { ref: 3 });
      if (!pl) continue;
      for (const l of S.layers) this.s.noiseTo(pl.out, pl.t0 + l.delay, l.dur, l.type, l.freq * P.doppler, l.Q, (l.gain / Math.max(1e-3, S.gain)) * pl.gain);
    }
  }

  /** The voices of a kind (null: every kind). */
  of(kindName = null) {
    return [...this.voices].filter(([, V]) => !kindName || V.kind === kindName);
  }

  drop(x) {
    const V = this.voices.get(x);
    if (!V) return;
    this.voices.delete(x);
    const t = this.s.ctx?.currentTime ?? 0;
    try {
      for (const o of V.oscs) o.stop(t + 0.1);
      for (const n of V.noises) n.src.stop(t + 0.1);
    } catch {
      // (its context closed already: the scene's sound let it go)
    }
    setTimeout(() => V.pan.disconnect(), 300);
  }

  /** Every voice let go (of a kind, or all). */
  clear(kindName = null) {
    for (const [x, V] of [...this.voices]) if (!kindName || V.kind === kindName) this.drop(x);
    if (kindName) this.heard.delete(kindName);
    else this.heard.clear();
  }

  dispose() {
    this.clear();
  }
}
